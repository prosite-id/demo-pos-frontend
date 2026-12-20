# demo-pos-frontend

Repositori ini diberi commit awal oleh Prosite karena masih kosong. Isinya diganti oleh paket kode yang disetujui arsitek.

## Aplikasi (`app/`)

Web statis tanpa dependensi: halaman login dan menu sesuai peran (Kasir, Kepala Toko, Owner). Layar-layar isinya masih placeholder.
Sajikan folder `app/` lewat server statis apa pun (modul ES tidak jalan lewat `file://`), dengan backend di origin yang sama.

Kerangka responsif (`style.css`): PC ≥1025px (menu samping 220px), tablet 721–1024px (menu 180px), HP ≤720px (menu geser di atas, tabel menjadi kartu); layar sentuh mendapat target ketuk ≥44px. Komponen dasar ada di `komponen.js` (`tombol`, `kolom`, `panel`, `stat`, `peringatan`, `tabel`, `tab`, `formatRupiah`): fungsi yang mengembalikan string HTML dengan teks ter-escape, kecuali parameter `isi` yang harus berupa HTML dari komponen lain.

Login memanggil `POST /api/auth/login` (`{username, password, cabang, terminal?}`) dan mengharapkan `{token, pengguna: {nama, peran}}` dengan `peran` = `kasir` | `kepala_toko` | `owner`. Hak akses tetap harus ditegakkan server.
