# Melatih model YOLO

Pelatihan dijalankan di komputer dengan GPU NVIDIA, bukan di browser. Tanpa GPU tetap bisa, tetapi lambat dan hanya cocok untuk mencoba.

## 1. Siapkan data

1. Buka **Anotasi dan master**, pilih **Kotak objek**, lalu beri kotak pada bagian yang ingin dikenali.
2. Buka **Model AI**, bagian **Data latih dan training**, lalu unduh data latih. Hasilnya satu file ZIP.

Sebagai titik awal, usahakan minimal 100 sampai 200 gambar dari kamera di area kerja, dengan operator, model kendaraan, dan pencahayaan yang berbeda. Gambar yang hampir sama tidak banyak membantu.

## 2. Pasang program (sekali saja)

Butuh Python 3.10 atau 3.11, Git, dan PyTorch. Ambil perintah PyTorch yang cocok dengan GPU di https://pytorch.org/get-started/locally/, lalu:

```
git clone --branch 0.3.0 https://github.com/Megvii-BaseDetection/YOLOX
pip install numpy opencv-python pycocotools loguru tqdm ninja tabulate psutil tensorboard thop onnx
```

Agar program menemukan YOLOX:

```
set PYTHONPATH=YOLOX          (Windows, Command Prompt)
export PYTHONPATH=YOLOX       (Linux)
```

## 3. Latih

```
python latih.py data-latih-qualitycheckai.zip --epoch 100
```

Kalau memori GPU tidak cukup, tambahkan `--batch 8`. Bobot awal YOLOX-Tiny diunduh sendiri dari rilis resmi YOLOX. Hasilnya di folder `hasil`:

- `qualitycheckai.onnx`, model untuk dipasang di aplikasi
- `kelas.txt`, urutan nama kelas
- `ringkasan.json`, jumlah gambar dan nilai AP50 dari gambar uji

AP50 mendekati 100% baru berarti kalau gambar ujinya cukup banyak dan berbeda dari gambar latih.

## 4. Pasang

Masuk sebagai Admin, buka **Model AI**, lalu pasang `qualitycheckai.onnx` dan nama kelas dari `kelas.txt`.

YOLOX berlisensi Apache 2.0, jadi boleh dipakai di produk komersial. Sertakan pemberitahuan lisensinya (`public/models/LICENSE-YOLOX.txt`).
