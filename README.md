# demo-pos-frontend

Repositori ini diberi commit awal oleh Prosite karena masih kosong. Isinya diganti oleh paket kode yang disetujui arsitek.

## Aplikasi (`app/`)

Web statis tanpa dependensi: halaman login dan menu sesuai peran (Kasir, Kepala Toko, Owner). Layar-layar isinya masih placeholder.
Sajikan folder `app/` lewat server statis apa pun (modul ES tidak jalan lewat `file://`), dengan backend di origin yang sama.

Kerangka responsif (`style.css`): PC ≥1025px (menu samping 220px), tablet 721–1024px (menu 180px), HP ≤720px (menu geser di atas, tabel menjadi kartu); layar sentuh mendapat target ketuk ≥44px. Komponen dasar ada di `komponen.js` (`tombol`, `kolom`, `panel`, `stat`, `peringatan`, `tabel`, `tab`, `formatRupiah`): fungsi yang mengembalikan string HTML dengan teks ter-escape, kecuali parameter `isi` yang harus berupa HTML dari komponen lain.

Layar **Cabang & Terminal Kasir** (khusus Owner, `cabang.js`) mengelola cabang dan terminal kasir: daftar, tambah, aktif/nonaktif. Layar ini belum ada di prototipe. Kontrak API yang diharapkan dari backend (semua dengan `Authorization: Bearer <token>`, tanggapan galat 401/403/409 ditampilkan sebagai pesan):

- `GET /api/cabang` → `[{id, nama, alamat, aktif}]`; `POST /api/cabang` `{nama, alamat}` → cabang; `PATCH /api/cabang/:id` `{nama?, alamat?, aktif?}` → cabang
- `GET /api/cabang/:id/terminal` → `[{id, nama, aktif}]`; `POST /api/cabang/:id/terminal` `{nama}` → terminal; `PATCH /api/terminal/:id` `{nama?, aktif?}` → terminal

Pilihan cabang/terminal di halaman login masih daftar tetap (`CABANG`, `TERMINAL` di `auth.js`).

Login memanggil `POST /api/auth/login` (`{username, password, cabang, terminal?}`) dan mengharapkan `{token, pengguna: {nama, peran}}` dengan `peran` = `kasir` | `kepala_toko` | `owner`. Hak akses tetap harus ditegakkan server.
