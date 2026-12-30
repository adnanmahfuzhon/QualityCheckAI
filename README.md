# QualityCheckAI

Platform pemantauan kerja secara live. Kamera tetap di area job, AI menilai setiap langkah kerja (OK, NG, atau Perlu dicek), dan GL memutuskan langkah yang diragukan.

Job uji coba pertama: **Prepare Glass**, untuk Avanza dan Yaris Cross. Urutan kerjanya ada di `src/work.js`.

Demo: https://adnanmahfuzhon.github.io/QualityCheckAI/ (berjalan di browser tanpa server, data tersimpan di browser masing-masing).

## Status versi ini

**Sudah bekerja:** server dan database, login dengan kata sandi, hak akses per peran yang dijaga server, pemantauan live yang sama di semua layar, rekam dan simpan video master, impor urutan kerja per model, anotasi langkah dan area kerja, anotasi kotak objek dengan bantuan YOLO, unduh data latih, pasang model hasil latihan, persetujuan master, keputusan GL, penutupan NG, pengingat GL dan SH, operator mengikuti data Henkaten Board, riwayat, dan unduh Excel.

**Belum ada:** sambungan ke Henkaten Board yang asli, sambungan kamera RTSP, program AI yang membaca gambar kamera live (penilaian OK/NG masih simulasi dan belum memakai YOLO), klip video per langkah, jadwal produksi, deteksi kamera bergeser, dan pengiriman ke SW Observation. Gambar di layar live masih gambar contoh.

## Menjalankan

Butuh Node.js 22.13 atau lebih baru.

```bash
npm install
npm run demo     # data contoh dan AI simulasi, buka http://localhost:8080
```

Kata sandi awal muncul di terminal saat pertama dijalankan. Untuk data asli:

```bash
npm run build
npm start        # hanya ada pengguna "admin", kata sandinya wajib diganti saat pertama masuk
```

| Pengaturan | Isi |
|---|---|
| `PORT` | Port server, bawaan 8080 |
| `DATA_DIR` | Folder database dan video, bawaan `data/`. Folder ini yang perlu dicadangkan. |
| `INITIAL_PASSWORD` | Kata sandi awal. Kalau kosong, dibuat acak. |
| `AI_KEY` | Kunci untuk program AI. Kalau kosong, pintu AI tertutup. |
| `HENKATEN_KEY` | Kunci untuk kiriman data Henkaten Board. Kalau kosong, pintunya tertutup. |
| `HTTPS=1` | Pakai kalau server ada di belakang alamat https |

Browser hanya membuka kamera (rekam master) lewat `https` atau `localhost`. Jangan simpan kata sandi, kunci, nama asli, atau video pabrik di repo ini.

Pengembangan: jalankan `npm run server` dan `npm run dev` di dua terminal. `npm run build:pages` membuat demo tanpa server di `dist-pages/`, dan `npm test` menguji aturan, inti, dan server.

## Susunan kode

| Berkas | Isi |
|---|---|
| `src/logic.js` | Aturan penilaian dan hak akses |
| `src/core.js` | Data, siklus live, dan semua tindakan. Dipakai server dan pratinjau. |
| `server/` | HTTP, login, SQLite, video |
| `src/store.js` | Penghubung layar dengan server |
| `src/screens/` | Layar |
| `src/work.js` | Urutan kerja job pilot per model |
| `src/sequence.js` | Pembaca file CSV urutan kerja |
| `src/yolo/`, `src/dataset.js` | YOLOX di browser dan pembuat data latih |
| `training/` | Program dan panduan melatih model |

## YOLO dan data latih

Model bawaan `public/models/yolox_tiny.onnx` adalah YOLOX-Tiny dari Megvii, lisensi Apache 2.0 (`public/models/LICENSE-YOLOX.txt`), dan berjalan di browser lewat onnxruntime-web (MIT). Dari objek di job ini, model bawaan hanya mengenal operator, badan mobil, dan botol. Objek lain perlu dikotakkan di **Anotasi dan master, Kotak objek**, lalu dilatih mengikuti [training/README.md](training/README.md). Model hasil latihan dipasang di menu Model AI dan disimpan server di `DATA_DIR/model.onnx`.

## Menyambungkan program AI

Program AI berdiri sendiri, jadi modelnya bisa diganti tanpa mengubah aplikasi. Ia mengirim **pengamatan** ke `POST /api/ai` dengan header `Authorization: Bearer <AI_KEY>`. Penilaian OK, NG, atau Perlu dicek dihitung server.

```json
{"type":"start","jobId":"panoramic"}
{"type":"step","jobId":"panoramic","step":1,"conf":92}
{"type":"step-end","jobId":"panoramic","step":1,"dur":7.8,"obs":{"left":3.1,"right":4.0,"hiddenLeft":0,"hiddenRight":0}}
{"type":"end","jobId":"panoramic"}
{"type":"camera","jobId":"panoramic","on":false}
```

Jawaban `start` berisi area kerja dan aturan tiap langkah dari master. `obs` adalah detik tangan berada di area kerja dan detik tangan tidak terlihat. Langkah yang dilompati dinilai NG. Siklus tanpa kabar selama 5 menit dibuang.

## Menyambungkan Henkaten Board

Nama operator tidak diisi di aplikasi ini. Henkaten Board, atau program kecil yang membacanya, mengirim penugasan ke `POST /api/henkaten` dengan header `Authorization: Bearer <HENKATEN_KEY>` setiap ada pergantian.

```json
{"assignments":[{"jobId":"panoramic","nik":"100260","name":"Fajar Nugraha","shift":"Malam"}]}
```

`nik` kosong berarti tidak ada operator. Job yang tidak disebut tidak berubah. Bentuk ini usulan, dan bisa disesuaikan setelah format data Henkaten diketahui.

## Aturan bisnis

Semua aturan ada di `src/logic.js` dan diuji di `test/`.

| Aturan | Isi |
|---|---|
| Master | Satu master aktif per job dan model kendaraan. Master baru menggantikan yang lama setelah disetujui GL atau SH. |
| OK | Tangan yang wajib berada di area kerja minimal 0,5 detik. |
| Perlu dicek | Tangan tidak terlihat. Tidak pernah otomatis jadi OK. |
| NG | Tangan tidak cukup lama di area, atau langkah terlewat. Line tidak berhenti otomatis. |
| Setelah NG | GL mengisi penyebab dan tindakan untuk menutupnya. |
| GL terlambat | Diingatkan setelah 15 menit, naik ke SH setelah 30 menit. |
| Lewat target waktu | Dicatat, bukan NG. |
| Model kendaraan | Selama uji coba dipilih manual. Model tanpa master tidak dinilai. |
| Koreksi GL | Menambah data latih, tidak mengubah master. |
| Operator | Mengikuti Henkaten Board. Pergantian berlaku mulai siklus berikutnya. |
