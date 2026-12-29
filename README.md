# QualityCheckAI

Platform pemantauan kerja secara live. Kamera tetap di area job, AI menilai setiap langkah kerja (OK, NG, atau Perlu dicek), dan GL memutuskan langkah yang diragukan.

Job uji coba pertama: pemasangan kaca panoramic di mobil.

## Status versi ini

Versi pertama berjalan di browser saja. Yang **sudah bekerja**: seluruh alur layar, aturan penilaian, rekam video dari kamera perangkat, anotasi, persetujuan master, keputusan GL, penutupan NG, riwayat, dan unduh Excel.

Yang **masih contoh atau belum ada**:

- Gambar live dan hasil AI adalah simulasi (`src/store.js`, bagian "Siklus live").
- Nama orang, langkah kerja, dan target waktu adalah contoh (`src/data.js`).
- Data disimpan di browser masing-masing. Belum ada server, kata sandi, sambungan kamera RTSP, pemindai QR, atau pengiriman ke SW Observation.
- Pergeseran kamera belum dideteksi otomatis.

## Menjalankan

```bash
npm install
npm run dev      # buka alamat yang muncul
npm test         # uji aturan penilaian
npm run build    # hasil di dist/
```

## Aturan bisnis

Semua aturan ada di `src/logic.js` dan diuji di `test/logic.test.js`.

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
