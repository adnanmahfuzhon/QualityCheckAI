"""Melatih YOLOX-Tiny dengan data dari QualityCheckAI, lalu membuat model .onnx untuk dipasang di aplikasi.

    python latih.py data-latih-qualitycheckai.zip --epoch 100

Berjalan di GPU kalau ada. Tanpa GPU tetap bisa, tetapi lambat.
"""
import argparse
import contextlib
import io
import json
import math
import os
import random
import tempfile
import zipfile

import cv2
import numpy as np
import torch
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval
from yolox.data.data_augment import TrainTransform, ValTransform
from yolox.exp import Exp
from yolox.utils import ModelEMA, load_ckpt, postprocess, replace_module
from yolox.models.network_blocks import SiLU

SIZE = 416
WEIGHTS = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.pth"


def buka(src, tmp):
    """Menerima ZIP atau folder dataset."""
    if os.path.isdir(src):
        root = src
    else:
        with zipfile.ZipFile(src) as z:
            z.extractall(tmp)
        root = tmp
    return root if os.path.exists(os.path.join(root, "kelas.txt")) else os.path.join(root, "dataset")


class Data(torch.utils.data.Dataset):
    def __init__(self, root, part, train):
        self.dir = os.path.join(root, part)
        with contextlib.redirect_stdout(io.StringIO()):
            self.coco = COCO(os.path.join(root, "annotations", f"instances_{part}.json"))
        self.ids = sorted(self.coco.getImgIds())
        self.train = train
        # tangan kiri dan kanan tidak boleh tertukar, jadi gambar tidak pernah dibalik
        self.tf = TrainTransform(max_labels=100, flip_prob=0.0, hsv_prob=1.0) if train else ValTransform()

    def __len__(self):
        return len(self.ids)

    def __getitem__(self, i):
        info = self.coco.loadImgs(self.ids[i])[0]
        img = cv2.imdecode(np.fromfile(os.path.join(self.dir, info["file_name"]), np.uint8), cv2.IMREAD_COLOR)
        if not self.train:
            return self.tf(img, None, (SIZE, SIZE))[0], info["height"], info["width"], self.ids[i]
        ann = self.coco.loadAnns(self.coco.getAnnIds(imgIds=self.ids[i]))
        box = np.array([[*a["bbox"], a["category_id"] - 1] for a in ann], dtype=np.float64).reshape(-1, 5)
        box[:, 2:4] += box[:, :2]
        img, box = potong(img, box)
        img, target = self.tf(img, box, (SIZE, SIZE))
        return img, target


def potong(img, box):
    """Perbesar, perkecil, dan geser gambar secara acak supaya model tidak menghafal posisi."""
    h, w = img.shape[:2]
    s = random.uniform(0.7, 1.4)
    dx, dy = random.uniform(-0.15, 0.15) * w, random.uniform(-0.15, 0.15) * h
    m = np.array([[s, 0, (1 - s) * w / 2 + dx], [0, s, (1 - s) * h / 2 + dy]], dtype=np.float64)
    out = cv2.warpAffine(img, m, (w, h), borderValue=(114, 114, 114))
    b = box.copy()
    b[:, [0, 2]] = b[:, [0, 2]] * s + m[0, 2]
    b[:, [1, 3]] = b[:, [1, 3]] * s + m[1, 2]
    area = (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])
    b[:, [0, 2]] = b[:, [0, 2]].clip(0, w)
    b[:, [1, 3]] = b[:, [1, 3]].clip(0, h)
    left = (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])
    return out, b[left > 0.3 * np.maximum(area, 1)]


@torch.no_grad()
def nilai(model, data, dev, n):
    """AP50 dari gambar uji."""
    model.eval()
    found = []
    for img, h, w, i in torch.utils.data.DataLoader(data, batch_size=8):
        for det, hh, ww, ii in zip(postprocess(model(img.float().to(dev)), n, 0.01, 0.65), h, w, i):
            if det is None:
                continue
            r = min(SIZE / int(hh), SIZE / int(ww))
            for x0, y0, x1, y1, obj, cls, c in det.cpu().tolist():
                found.append({"image_id": int(ii), "category_id": int(c) + 1, "bbox": [x0 / r, y0 / r, (x1 - x0) / r, (y1 - y0) / r], "score": obj * cls})
    if not found:
        return 0.0
    with contextlib.redirect_stdout(io.StringIO()):
        e = COCOeval(data.coco, data.coco.loadRes(found), "bbox")
        e.evaluate()
        e.accumulate()
        e.summarize()
    return max(0.0, float(e.stats[1]))


def ekspor(model, file):
    model = model.cpu().eval()
    model = replace_module(model, torch.nn.SiLU, SiLU)
    model.head.decode_in_inference = False
    torch.onnx.export(model, torch.zeros(1, 3, SIZE, SIZE), file, input_names=["images"], output_names=["output"], opset_version=11, dynamo=False)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("data", help="ZIP data latih dari menu Model AI")
    p.add_argument("--epoch", type=int, default=100)
    p.add_argument("--batch", type=int, default=16)
    p.add_argument("--keluar", default="hasil")
    p.add_argument("--awal", default=None, help="berkas yolox_tiny.pth, diunduh sendiri kalau kosong")
    a = p.parse_args()
    dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    os.makedirs(a.keluar, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        root = buka(a.data, tmp)
        with open(os.path.join(root, "kelas.txt"), encoding="utf-8") as f:
            names = [x.strip() for x in f if x.strip()]
        train, val = Data(root, "train2017", True), Data(root, "val2017", False)
        print(f"{len(train)} gambar latih, {len(val)} gambar uji, {len(names)} kelas, memakai {dev.type.upper()}")
        # data yang sedikit diulang supaya tiap epoch punya cukup langkah
        rep = max(1, math.ceil(a.batch * 8 / len(train)))
        loader = torch.utils.data.DataLoader(torch.utils.data.ConcatDataset([train] * rep), batch_size=a.batch, shuffle=True, num_workers=min(4, os.cpu_count() or 1), drop_last=False)

        exp = Exp()
        exp.depth, exp.width, exp.num_classes = 0.33, 0.375, len(names)
        model = exp.get_model()
        ckpt = torch.load(a.awal, map_location="cpu") if a.awal else torch.hub.load_state_dict_from_url(WEIGHTS, map_location="cpu")
        load_ckpt(model, ckpt["model"])
        model.to(dev)
        opt = exp.get_optimizer(a.batch)
        lr, total = 0.01 * a.batch / 64, a.epoch * len(loader)
        warm, step, best = min(200, max(1, total // 10)), 0, -1.0
        ema = ModelEMA(model, 0.998)
        for ep in range(1, a.epoch + 1):
            model.train()
            model.head.use_l1 = ep > a.epoch * 0.85
            jumlah = 0.0
            for img, target in loader:
                k = step / warm if step < warm else 0.05 + 0.475 * (1 + math.cos(math.pi * (step - warm) / max(1, total - warm)))
                for g in opt.param_groups:
                    g["lr"] = lr * k
                loss = model(img.float().to(dev), target.float().to(dev))["total_loss"]
                opt.zero_grad()
                loss.backward()
                opt.step()
                ema.update(model)
                step += 1
                jumlah += float(loss.detach())
            teks = f"epoch {ep}/{a.epoch}, loss {jumlah / len(loader):.2f}"
            if ep % 5 == 0 or ep == a.epoch:
                ap = nilai(ema.ema, val, dev, len(names))
                teks += f", AP50 {ap * 100:.1f}%"
                if ap >= best:
                    best = ap
                    torch.save({"model": ema.ema.state_dict()}, os.path.join(a.keluar, "terbaik.pth"))
            print(teks, flush=True)
        model.load_state_dict(torch.load(os.path.join(a.keluar, "terbaik.pth"), map_location=dev)["model"])
        file = os.path.join(a.keluar, "qualitycheckai.onnx")
        ekspor(model, file)
        with open(os.path.join(a.keluar, "kelas.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(names) + "\n")
        with open(os.path.join(a.keluar, "ringkasan.json"), "w", encoding="utf-8") as f:
            json.dump({"kelas": names, "gambar_latih": len(train), "gambar_uji": len(val), "epoch": a.epoch, "ap50": best}, f, indent=2, ensure_ascii=False)
    print(f"Selesai. AP50 terbaik {best * 100:.1f}%. Pasang {file} di menu Model AI.")


if __name__ == "__main__":
    main()
