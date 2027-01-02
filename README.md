# QualityCheckAI

Platform pemantauan kerja secara live. Kamera tetap di area job, AI menilai setiap langkah kerja (OK, NG, atau Perlu dicek), dan GL memutuskan langkah yang diragukan.

Job uji coba pertama: **Prepare Glass**, untuk Avanza dan Yaris Cross. Urutan kerjanya ada di `src/work.js`.

Aplikasi: https://adnanmahfuzhon.github.io/QualityCheckAI/ . AI berjalan langsung dari kamera laptop atau tablet yang membuka alamat ini, tanpa server. Data, video, dan klip hanya tersimpan di browser perangkat itu. Data contoh dengan simulasi masih ada, lewat tautan di halaman masuk.

## Percobaan di satu line

Pakai satu laptop atau tablet dengan Chrome atau Edge terbaru, pada dudukan yang tidak bergerak.

1. Masuk sebagai **Admin**, buka **Posisi kamera**, lalu tekan **Pakai kamera perangkat ini**. Pilih kamera depan atau belakang, arahkan ke area kerja, lalu simpan foto acuan. Jarak ke operator paling jauh sekitar 4 meter. Kepala, badan, dan kedua tangan harus terlihat.
2. Masuk sebagai **Group Leader**, buka **Anotasi dan master**, lalu rekam 1 siklus yang benar untuk setiap model mobil.
3. Di layar anotasi, putar video dan tekan **Selesai, lanjut** setiap satu langkah selesai. Tekan **Sarankan area**, periksa kotaknya, lalu kirim ke GL dan setujui.
4. Isi nama operator di menu **Operator**, lalu pilih model mobil di **Live**. Penilaian mulai saat tangan operator masuk area langkah 1.
5. Langkah NG dan perlu dicek muncul di **Keputusan**, dengan klip aslinya.

Biarkan halaman tetap terbuka. Kalau layar terkunci atau tab ditutup, kamera berhenti dan aplikasi menulis bahwa kamera mati.

## Status versi ini

**Sudah bekerja:** penilaian OK, NG, atau perlu dicek dari gambar kamera perangkat, klip langkah yang bermasalah, deteksi kamera bergeser, rekam master, saran area kerja dari gerakan tangan, anotasi langkah dan kotak objek, unduh data latih, pasang model YOLO hasil latihan, persetujuan master, keputusan GL, penutupan NG, pengingat GL dan SH, operator dan model mobil diisi manual, takt time per plant, versi urutan kerja, mapping kamera, akses per peran dan area, riwayat, unduh Excel, serta versi server dengan kata sandi dan layar pemantauan di perangkat lain.

**Batasnya:** AI menilai apakah tangan yang benar berada cukup lama di area kerja yang benar dan urutannya sesuai. AI belum menilai mutu hasil, misalnya kaca benar-benar bersih. Objek seperti kaca dan alat baru dikenali setelah model YOLO dilatih dengan gambar dari line. Pengujian baru memakai video uji, belum di line asli.

**Belum ada:** sambungan ke Henkaten Board dan manifest produksi, login lewat akun Henkaten, kamera RTSP, dan pengiriman ke SW Observation.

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

### Tablet sebagai kamera, layar lain memantau

Browser hanya membuka kamera lewat `https` atau `localhost`. Di jaringan pabrik, jalankan server dengan:

```bash
npm run build
npm run tablet   # https di jaringan lokal, alamatnya ditulis di terminal
```

Buka alamat itu di tablet. Sertifikatnya dibuat sendiri oleh server, jadi browser menampilkan peringatan sekali. Setelah kamera dinyalakan di tablet, layar lain melihat gambar dan hasilnya di **Live**. Satu kamera hanya bisa dikirim dari satu perangkat.

| Pengaturan | Isi |
|---|---|
| `PORT` | Port server, bawaan 8080 |
| `DATA_DIR` | Folder database dan video, bawaan `data/`. Folder ini yang perlu dicadangkan. |
| `INITIAL_PASSWORD` | Kata sandi awal. Kalau kosong, dibuat acak. |
| `AI_KEY` | Kunci untuk program AI. Kalau kosong, pintu AI tertutup. |
| `HENKATEN_KEY` | Kunci untuk kiriman data Henkaten Board. Kalau kosong, pintunya tertutup. |
| `MANIFEST_KEY` | Kunci untuk kiriman manifest produksi. Kalau kosong, pintunya tertutup. |
| `HTTPS=1` | Pakai kalau server ada di belakang alamat https |

Jangan simpan kata sandi, kunci, nama asli, atau video pabrik di repo ini.

Pengembangan: jalankan `npm run server` dan `npm run dev` di dua terminal. `npm run build:pages` membuat demo tanpa server di `dist-pages/`, dan `npm test` menguji aturan, inti, dan server.

## Susunan kode

| Berkas | Isi |
|---|---|
| `src/logic.js` | Aturan penilaian dan hak akses |
| `src/core.js` | Data, siklus live, dan semua tindakan. Dipakai server dan pratinjau. |
| `src/tracker.js` | Menentukan langkah mulai dan selesai dari posisi tangan dan objek |
| `src/camera.js`, `src/pose/` | Kamera perangkat, pengenal tangan, dan saran area kerja |
| `src/clip.js` | Klip langkah yang NG atau perlu dicek |
| `src/editor.jsx` | Bagian bersama layar anotasi |
| `src/migrate.js` | Menyesuaikan data versi lama |
| `server/` | HTTP, login, SQLite, video |
| `src/store.js` | Penghubung layar dengan server |
| `src/screens/` | Layar |
| `src/work.js` | Urutan kerja job pilot per model |
| `src/sequence.js` | Pembaca file CSV urutan kerja |
| `src/yolo/`, `src/dataset.js` | YOLOX di browser dan pembuat data latih |
| `training/` | Program dan panduan melatih model |

## Pengenal tangan

Tangan dikenali dengan MediaPipe Pose Landmarker dari Google (Apache 2.0, `public/models/LICENSE-MEDIAPIPE.txt`). Model berjalan di browser perangkat kamera, jadi gambarnya tidak dikirim ke layanan luar. Aplikasi memakai model yang teliti, lalu pindah ke model ringan kalau perangkatnya lambat.

[Kartu modelnya](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf) menyebut batas ini: orang dalam jarak sekitar 4 meter, kepala terlihat, dan bukan untuk keputusan yang menyangkut keselamatan jiwa. Kartu itu juga menyebut pengawasan (surveillance) dan pengenalan identitas di luar tujuan modelnya. Aplikasi ini tidak mengenali wajah atau identitas. Bahas poin pengawasan dengan pelanggan sebelum dipakai tetap.

Di versi server, perangkat kamera mengirim titik tangan ke `POST /api/frames`, gambar terakhir ke `/api/picture/<kamera>` (hanya di memori), foto acuan ke `/api/ref/<kamera>`, dan klip ke `/api/clip/<siklus>/<langkah>`. Klip dihapus setelah 30 hari.

## YOLO dan data latih

Model bawaan `public/models/yolox_tiny.onnx` adalah YOLOX-Tiny dari Megvii, lisensi Apache 2.0 (`public/models/LICENSE-YOLOX.txt`), dan berjalan di browser lewat onnxruntime-web (MIT). Dari objek di job ini, model bawaan hanya mengenal operator, badan mobil, dan botol. Objek lain perlu dikotakkan di **Anotasi dan master, Data latih**, lalu dilatih mengikuti [training/README.md](training/README.md). Model hasil latihan dipasang di **Model AI, Model YOLO**, disimpan server sebagai `DATA_DIR/model-<id>.onnx`, lalu dipilih per kamera di tab Mapping.

## Menyambungkan program AI

Program AI berdiri sendiri, jadi modelnya bisa diganti tanpa mengubah aplikasi. Ia mengirim **pengamatan** ke `POST /api/ai` dengan header `Authorization: Bearer <AI_KEY>`. Penilaian OK, NG, atau Perlu dicek dihitung server. `GET /api/ai` dengan kunci yang sama memberi daftar kamera, job, dan model AI dari menu Mapping.

Cara termudah adalah mengirim posisi tangan dan objek setiap gambar. Server yang menentukan kapan langkah mulai dan selesai:

```json
{"type":"frame","jobId":"panoramic","left":{"x":0.42,"y":0.51},"right":null,"objects":[{"label":"Panoramic roof","x":0.2,"y":0.3,"w":0.6,"h":0.3}]}
```

Posisi memakai skala 0 sampai 1. Tangan yang tidak terlihat diisi `null`. Aturan mulai per langkah (tangan, objek, atau langsung) diatur di master standar. Aturan ini sudah diuji dengan titik buatan, dan video uji, belum dengan video dari line.

Kalau program AI menentukan sendiri batas langkahnya, kirim kejadian berikut:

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

## Menyambungkan manifest produksi

Sistem manifest, atau program kecil yang membacanya, mengirim urutan unit ke `POST /api/manifest` dengan header `Authorization: Bearer <MANIFEST_KEY>`.

```json
{"units":[{"seq":"0143","suffix":"B2","vin":"CONTOH100143","model":"Yaris Cross"}]}
```

Unit dinilai sesuai urutan kiriman. `seq`, `suffix`, dan `vin` boleh kosong, asal ada satu penanda (`id`, `vin`, atau `seq`). Kalau kamera atau pembaca di line tahu unit yang sebenarnya, kirim `unitId` pada `start` untuk membetulkan urutan. Bentuk ini usulan, dan bisa disesuaikan setelah format manifest diketahui.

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
| Lewat target langkah | Dicatat, bukan NG. |
| Takt time | Satu nilai per plant, bisa diubah GL, SH, atau Admin. Cycle time di atas takt mendapat CT Judgement NG, tanpa mengubah hasil kualitas. Nilainya disimpan di setiap siklus. |
| Model kendaraan | Mengikuti manifest, atau dipilih manual di Live. Model tanpa master tidak dinilai. |
| Koreksi GL | Menambah data latih, tidak mengubah master. |
| Akses | Peran menentukan menu, area menentukan job yang terlihat. Admin melihat semua area. |
| Operator | Mengikuti Henkaten Board. Pergantian berlaku mulai siklus berikutnya. |
