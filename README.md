# demo-pos-frontend

Repositori ini diberi commit awal oleh Prosite karena masih kosong. Isinya diganti oleh paket kode yang disetujui arsitek.

## Aplikasi (`app/`)

Web statis tanpa dependensi: halaman login dan menu sesuai peran (Kasir, Kepala Toko, Owner). Layar-layar isinya masih placeholder.
Sajikan folder `app/` lewat server statis apa pun (modul ES tidak jalan lewat `file://`), dengan backend di origin yang sama.

Kerangka responsif (`style.css`): PC ≥1025px (menu samping 220px), tablet 721–1024px (menu 180px), HP ≤720px (menu geser di atas, tabel menjadi kartu); layar sentuh mendapat target ketuk ≥44px. Komponen dasar ada di `komponen.js` (`tombol`, `kolom`, `panel`, `stat`, `peringatan`, `tabel`, `tab`, `formatRupiah`): fungsi yang mengembalikan string HTML dengan teks ter-escape, kecuali parameter `isi` yang harus berupa HTML dari komponen lain.

Layar **Cabang & Terminal Kasir** (khusus Owner, `cabang.js`) mengelola cabang dan terminal kasir: daftar, tambah, aktif/nonaktif. Layar ini belum ada di prototipe. Kontrak API yang diharapkan dari backend (semua dengan `Authorization: Bearer <token>`, tanggapan galat 401/403/409 ditampilkan sebagai pesan):

- `GET /api/cabang` → `[{id, nama, alamat, aktif}]`; `POST /api/cabang` `{nama, alamat}` → cabang; `PATCH /api/cabang/:id` `{nama?, alamat?, aktif?}` → cabang
- `GET /api/cabang/:id/terminal` → `[{id, nama, aktif}]`; `POST /api/cabang/:id/terminal` `{nama}` → terminal; `PATCH /api/terminal/:id` `{nama?, aktif?}` → terminal

Layar **Pengguna & PIN Supervisor** (khusus Owner, `pengguna.js`, belum ada di prototipe) mengelola pengguna: daftar, tambah, ubah peran (Kasir / Kepala Toko / Owner), aktif/nonaktif, dan mengatur PIN supervisor Kepala Toko (4–6 digit, dipakai untuk approval void/refund). PIN dan kata sandi hanya dikirim ke server dan tidak disimpan di klien selain di isian formulir. Kontrak API yang diharapkan dari backend (dengan `Authorization: Bearer <token>`; galat 401/403/409/422 ditampilkan sebagai pesan):

- `GET /api/pengguna` → `[{id, nama, username, peran, aktif, punyaPin}]`; `POST /api/pengguna` `{nama, username, password, peran, pin?}` → pengguna (`pin` wajib bila `peran` = `kepala_toko`); `PATCH /api/pengguna/:id` `{peran?, aktif?}` → pengguna
- `PUT /api/pengguna/:id/pin` `{pin}` → pengguna (hanya Kepala Toko). Server tidak boleh mengembalikan PIN maupun kata sandi.

Layar **Master Produk & Harga** (khusus Owner, `produk.js`, tab "Produk & Harga" di prototipe layar 7) mengelola produk: daftar (barcode, nama, harga beli, harga jual, stok minimum, status), tambah produk, ubah harga jual dan stok minimum, serta aktif/nonaktif. Harga beli hanya tampil: server memperbaruinya saat penerimaan barang (PO). Harga dalam rupiah bulat; harga jual di bawah harga beli ditandai dan perlu konfirmasi saat diubah. Tab Promo & Diskon belum dikerjakan. Kontrak API yang diharapkan dari backend (dengan `Authorization: Bearer <token>`; galat 401/403/409/422 ditampilkan sebagai pesan):

- `GET /api/produk` → `[{id, barcode, nama, hargaBeli, hargaJual, stokMin, aktif}]`; `POST /api/produk` `{barcode, nama, hargaJual, stokMin}` → produk (barcode unik, 8–14 digit); `PATCH /api/produk/:id` `{hargaJual?, stokMin?, aktif?}` → produk

Layar **Layar Kasir** (khusus Kasir, layar 2 di prototipe) berisi buka/tutup shift (`shift.js`) serta pencarian barang dan keranjang (`keranjang.js`). Pencarian dan keranjang hanya tampil selama ada shift terbuka dan dikosongkan saat shift ditutup (konfirmasi tutup shift memperingatkan bila keranjang belum kosong). Kasir memindai barcode (pemindai bekerja seperti papan ketik + Enter; barcode 8–14 digit harus cocok persis, lalu barang langsung masuk keranjang) atau mengetik nama barang (hasil ditampilkan lalu dipilih dengan "Tambah"); jumlah 1–999 per baris, barang yang sama digabung, qty bisa diubah atau baris dihapus, dan total dihitung dari harga jual server (Kasir tidak bisa mengubah harga). Pembayaran dan void belum dikerjakan. Kasir bisa menahan transaksi (`tahan.js`): tombol "Tahan Transaksi" menyimpan isi keranjang ke server lalu mengosongkan keranjang, dan panel "Transaksi Ditahan" mendaftar transaksi shift terbuka (waktu, jumlah item, total) dengan tombol "Lanjutkan" yang memuat item-nya kembali ke keranjang (hanya bila keranjang kosong; harga dari server). Kasir tidak bisa menghapus transaksi ditahan. Keranjang terkunci selama permintaan tahan/lanjut berjalan, dan tahan ditolak selama ada scan yang belum dijawab server. Hitungan "Ditahan" pada layar shift dan konfirmasi tutup shift mengikuti daftar ini. Kasir mencatat modal awal kas (rupiah bulat, boleh 0) saat membuka shift di terminal yang dipilih saat login, dan kas akhir laci saat menutupnya; ringkasan (kas dihitung, kas seharusnya, selisih) tampil setelah shift ditutup. Penutupan perlu konfirmasi dan memperingatkan bila masih ada transaksi ditahan. Kontrak API yang diharapkan dari backend (dengan `Authorization: Bearer <token>`; galat 401/403/409/422 ditampilkan sebagai pesan):

- `GET /api/shift/aktif` → shift terbuka milik kasir, atau `404` bila tidak ada
- `POST /api/shift/buka` `{terminal, modalAwal}` → shift (`409` bila sudah ada shift terbuka); `POST /api/shift/:id/tutup` `{kasAkhir}` → shift tertutup (`404`/`409` bila tidak ada atau sudah ditutup)
- shift: `{id, kasir, terminal, dibukaPada (ISO), modalAwal, jumlahTransaksi, ditahan, ditutupPada?, kasAkhir?, kasDiharapkan?, selisih?}`. Server yang menghitung `kasDiharapkan` dan `selisih`.
- Pencarian barang (Kasir): `GET /api/produk/cari?q=<teks>` → `[{id, barcode, nama, hargaJual, aktif}]`; mencocokkan barcode persis atau sebagian nama. `GET /api/produk` tetap khusus Owner. Produk nonaktif atau berharga ≤ 0 diabaikan klien.
- Transaksi ditahan (Kasir): `GET /api/transaksi/tahan` → daftar milik shift terbuka; `POST /api/transaksi/tahan` `{item: [{produkId, qty}]}` → transaksi ditahan (`409` bila tidak ada shift terbuka, `422` bila item tidak valid); `POST /api/transaksi/tahan/:id/lanjut` → transaksi ditahan dengan harga terkini, dan server mengeluarkannya dari daftar ditahan (`404`/`409` bila sudah dilanjutkan). Tidak ada rute hapus untuk Kasir.
- transaksi ditahan: `{id, ditahanPada (ISO), item: [{id (produk), barcode, nama, harga, qty}]}`. Satu entri tidak valid membuat seluruh daftar ditolak sebagai "Respons server tidak valid".

Pilihan cabang/terminal di halaman login masih daftar tetap (`CABANG`, `TERMINAL` di `auth.js`).

Login memanggil `POST /api/auth/login` (`{username, password, cabang, terminal?}`) dan mengharapkan `{token, pengguna: {nama, peran}}` dengan `peran` = `kasir` | `kepala_toko` | `owner`. Hak akses tetap harus ditegakkan server.
