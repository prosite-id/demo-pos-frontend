# demo-pos-frontend

Repositori ini diberi commit awal oleh Prosite karena masih kosong. Isinya diganti oleh paket kode yang disetujui arsitek.

## Aplikasi (`app/`)

Web statis tanpa dependensi: halaman login dan menu sesuai peran (Kasir, Kepala Toko, Owner). Layar-layar isinya masih placeholder.
Sajikan folder `app/` lewat server statis apa pun (modul ES tidak jalan lewat `file://`), dengan backend di origin yang sama.

Login memanggil `POST /api/auth/login` (`{username, password, cabang, terminal?}`) dan mengharapkan `{token, pengguna: {nama, peran}}` dengan `peran` = `kasir` | `kepala_toko` | `owner`. Hak akses tetap harus ditegakkan server.
