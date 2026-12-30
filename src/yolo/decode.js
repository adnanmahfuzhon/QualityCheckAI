// Hitungan YOLOX tanpa bergantung pada browser, supaya bisa diuji.
export const COCO = 'person bicycle car motorcycle airplane bus train truck boat traffic_light fire_hydrant stop_sign parking_meter bench bird cat dog horse sheep cow elephant bear zebra giraffe backpack umbrella handbag tie suitcase frisbee skis snowboard sports_ball kite baseball_bat baseball_glove skateboard surfboard tennis_racket bottle wine_glass cup fork knife spoon bowl banana apple sandwich orange broccoli carrot hot_dog pizza donut cake chair couch potted_plant bed dining_table toilet tv laptop mouse remote keyboard cell_phone microwave oven toaster sink refrigerator book clock vase scissors teddy_bear hair_drier toothbrush'.split(' ')

/** Piksel RGBA (sudah pas di ukuran masuk, sisa bidang abu 114) menjadi masukan YOLOX: BGR, 0..255. */
export function toInput(rgba, size) {
  const n = size * size, out = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { out[i] = rgba[i * 4 + 2]; out[n + i] = rgba[i * 4 + 1]; out[2 * n + i] = rgba[i * 4] }
  return out
}
const iou = (a, b) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / (a.w * a.h + b.w * b.h - w * h)
}
/** Keluaran YOLOX [N, 5 + kelas] menjadi kotak 0..1 terhadap gambar asli. sx, sy: bagian bidang masuk yang terisi gambar. */
export function decode(data, dims, size, { sx = 1, sy = 1, min = 0.35, nms = 0.45 } = {}) {
  const width = dims.at(-1), out = []
  let row = 0
  for (const stride of [8, 16, 32]) {
    const g = size / stride
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++, row++) {
      const o = row * width, obj = data[o + 4]
      if (obj < min) continue
      let c = 0
      for (let k = 1; k < width - 5; k++) if (data[o + 5 + k] > data[o + 5 + c]) c = k
      const score = obj * data[o + 5 + c]
      if (score < min) continue
      const cx = (data[o] + x) * stride, cy = (data[o + 1] + y) * stride, w = Math.exp(data[o + 2]) * stride, h = Math.exp(data[o + 3]) * stride
      const cl = (v) => Math.max(0, Math.min(1, v))
      const x0 = cl((cx - w / 2) / size / sx), y0 = cl((cy - h / 2) / size / sy), x1 = cl((cx + w / 2) / size / sx), y1 = cl((cy + h / 2) / size / sy)
      if (x1 > x0 && y1 > y0) out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, score, c })
    }
  }
  out.sort((a, b) => b.score - a.score)
  const keep = []
  for (const b of out) if (keep.length < 100 && !keep.some((k) => k.c === b.c && iou(k, b) > nms)) keep.push(b)
  return keep
}
