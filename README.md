# Sistem Parkir

Web statis (HTML/CSS/JS) untuk mengelola parkir berdasarkan `data/parking.csv`.

## Fitur
- 33 area parkir dari CSV (kolom `id`, `image`, `mask`)
- Slot dan statusnya mengikuti gambar `boxes/*.png`: garis biru = kosong, oranye = terisi mobil, kuning = lainnya. Hasil ekstraksi disimpan di `data/slots.json` (dibuat dengan `tools/extract_slots.py`)
- Slot yang sudah terisi mobil di gambar tidak bisa dipakai check-in, hanya slot kosong
- Check-in (plat, jenis kendaraan) dan check-out dengan hitung biaya otomatis
- Dashboard: total slot, terisi, kosong, pendapatan hari ini
- Riwayat transaksi + unduh CSV, tarif bisa diubah
- Tarif dinamis dengan Fuzzy Mamdani (`fuzzy.js`): input okupansi area dan durasi parkir, output tarif per jam. Tab "Fuzzy Mamdani" menampilkan tiap tahap (fuzzifikasi, inferensi, agregasi, defuzzifikasi centroid)
- Data tersimpan di browser (localStorage)

## Struktur folder
```
index.html
style.css
app.js
data/parking.csv
images/0.png ... 32.png   <- taruh gambar di sini
boxes/0.png  ... 32.png   <- taruh mask di sini
```

## Deploy ke GitHub Pages
1. Buat repo baru di GitHub, lalu push isi folder ini.
2. Repo **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`.
3. Tunggu satu-dua menit, web bisa dibuka di `https://USERNAME.github.io/NAMA-REPO/`.
