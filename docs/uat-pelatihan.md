# UAT dan Pelatihan Pengguna — Toko Utama Sidoarjo

Panduan ini dipakai tim bersama staf toko utama untuk uji penerimaan pengguna (UAT) dan pelatihan POS Modern fase 1 (web responsif: PC kasir, tablet/HP owner). Acuan layar adalah `prototipe/index.html`; perilaku lengkap tiap layar ada di `README.md`.

## Persiapan

- Backend berjalan di origin yang sama dengan frontend, berisi data uji (bukan data produksi): satu akun tiap peran (Kasir, Kepala Toko, Owner), minimal 10 produk berbarcode, satu supplier, dan satu produk dengan stok tepat di bawah minimum.
- Perangkat: PC kasir dengan pemindai barcode (bekerja seperti papan ketik + Enter) dan printer thermal 58mm atau 80mm, serta satu tablet atau HP untuk Owner.
- Peserta: kasir, kepala toko, dan owner yang benar-benar akan memakai sistem. Pencatat dari tim mengisi kolom hasil.
- Pembayaran QRIS/kartu lewat mesin EDC hanya dicatat manual (nominal dan nomor referensi); tidak ada integrasi mesin EDC.
- Di luar ruang lingkup fase 1: integrasi marketplace, e-Faktur pajak, dan aplikasi Android/iOS native. Jangan dicatat sebagai cacat.

## Cara mencatat hasil

Tiap skenario diberi hasil **Lulus**, **Gagal**, atau **Lulus dengan catatan**. Cacat dicatat dengan langkah, hasil yang diharapkan, hasil yang terjadi, dan tingkat (tinggi: menghalangi operasi toko / salah angka uang; sedang: ada jalan memutar; rendah: tampilan/teks). UAT dinyatakan selesai bila tidak ada cacat tinggi yang terbuka dan penanggung jawab toko menandatangani lembar persetujuan di bawah.

## Skenario Kasir

Menu: Layar Kasir, Pembayaran & Struk, Riwayat Transaksi.

| No | Skenario | Hasil yang diharapkan |
|----|----------|-----------------------|
| K-1 | Login sebagai Kasir, pilih cabang dan terminal | Menu hanya Layar Kasir, Pembayaran & Struk, dan Riwayat Transaksi |
| K-2 | Buka shift dengan modal awal (termasuk 0) | Shift terbuka; pencarian barang dan keranjang tampil |
| K-3 | Scan barcode 8–14 digit | Barang langsung masuk keranjang; scan ulang menggabung baris dan menambah jumlah |
| K-4 | Cari barang dengan mengetik nama lalu "Tambah" | Barang masuk keranjang; jumlah bisa diubah (1–999) atau baris dihapus |
| K-5 | Coba mengubah harga barang di keranjang | Tidak bisa; total memakai harga server |
| K-6 | Bayar tunai dengan nominal lebih besar dari total | Kembalian tampil saat mengetik; panel "Pembayaran Berhasil" memuat nomor transaksi |
| K-7 | Bayar QRIS dan transfer dengan nominal pas dan nomor referensi EDC | Nominal berbeda atau referensi kosong ditolak; hasil memuat referensi |
| K-8 | Pratinjau dan cetak struk 58mm lalu 80mm | Struk terbungkus 32 kolom (58mm) atau 48 kolom (80mm); dialog cetak terbuka; cetak bisa diulang |
| K-9 | Tahan transaksi, lalu lanjutkan | Muncul di "Transaksi Ditahan" (mis. `HOLD-01`); Lanjutkan memuat item kembali hanya bila keranjang kosong |
| K-10 | Coba menghapus transaksi ditahan atau transaksi yang sudah dibayar | Tidak ada tombol hapus untuk Kasir |
| K-11 | Putuskan jaringan saat konfirmasi bayar, lalu konfirmasi lagi | Tidak tercatat dua kali; data berbeda ditolak |
| K-12 | Tutup shift dengan kas akhir laci | Ada konfirmasi (peringatan bila masih ada transaksi ditahan atau keranjang terisi); ringkasan kas dihitung, kas seharusnya, dan selisih tampil |
| K-13 | Riwayat Transaksi: filter tanggal dan metode, buka rincian, cetak ulang struk | Hanya transaksi milik Kasir; struk tercetak ulang |
| K-14 | Buka menu Owner atau Kepala Toko lewat alamat `#...` | Kembali ke layar pertama Kasir |

## Skenario Kepala Toko

Menu: Persetujuan Void/Refund, Stok & Transfer Antar Cabang, PO & Penerimaan Barang, Riwayat Transaksi.

| No | Skenario | Hasil yang diharapkan |
|----|----------|-----------------------|
| H-1 | Login sebagai Kepala Toko | Kotak "Stok di bawah minimum" tampil di layar selain Stok, memuat nama barang cabang sesi |
| H-2 | Stok Cabang: lihat barang di bawah minimum | Barang di bawah minimum di urutan atas dengan status "Di bawah minimum" |
| H-3 | Stok Masuk dengan jumlah dan keterangan (mis. nomor surat jalan) | Ada konfirmasi; stok bertambah; mutasi `masuk` ada di Riwayat Mutasi |
| H-4 | Stok Opname dengan mengisi sebagian barang (0 sah) | Selisih dihitung server dan tampil di "Hasil Opname Terakhir"; mutasi `opname` tercatat |
| H-5 | Kirim transfer stok ke cabang lain | Ada konfirmasi; stok berkurang; status "Dalam perjalanan" (butuh cabang tujuan aktif di data uji) |
| H-6 | Terima transfer masuk (dari akun cabang tujuan) | Ada konfirmasi; stok cabang tujuan bertambah |
| H-7 | Persetujuan Void/Refund: pilih permintaan, isi akun supervisor dan PIN 4–6 digit, Setujui atau Tolak | PIN dikosongkan setelah dikirim; akun atau PIN salah ditolak tanpa mengakhiri sesi |
| H-8 | Buat PO ke supplier, lalu catat penerimaan barang | Stok bertambah dan harga beli diperbarui sesuai penerimaan |
| H-9 | Riwayat Transaksi | Rincian dan cetak ulang struk berfungsi |
| H-10 | Buka Master Produk, Dashboard, atau Pengguna lewat alamat `#...` | Kembali ke layar pertama Kepala Toko |

## Skenario Owner

Menu: PO & Penerimaan Barang, Master Produk & Promo, Cabang & Terminal Kasir, Pengguna & PIN Supervisor, Dashboard & Laporan Owner, Riwayat Transaksi.

| No | Skenario | Hasil yang diharapkan |
|----|----------|-----------------------|
| O-1 | Login sebagai Owner di PC dan di tablet/HP | Tata letak menyesuaikan lebar layar; tabel berubah jadi kartu di HP; tombol mudah diketuk |
| O-2 | Dashboard: semua cabang, lalu satu cabang, dengan rentang tanggal | Omzet, HPP, laba kotor, dan transaksi sesuai transaksi uji; laba kotor = omzet − HPP |
| O-3 | Unduh Excel dan CSV dari laporan | Berkas terbuka di Excel dan memuat angka yang sama dengan layar |
| O-4 | Master Produk: tambah produk, ubah harga jual dan stok minimum, nonaktifkan | Harga jual di bawah harga beli ditandai dan meminta konfirmasi; harga beli tidak bisa diubah manual |
| O-5 | Promo: tambah diskon persen dan potongan rupiah dengan periode | Promo bentrok ditolak; promo aktif memengaruhi harga di Layar Kasir |
| O-6 | Pengguna: tambah Kepala Toko dengan PIN, ubah peran, nonaktifkan akun | PIN wajib untuk Kepala Toko; PIN dan kata sandi tidak pernah tampil lagi |
| O-7 | Cabang & Terminal: tambah cabang dan terminal, nonaktifkan | Perubahan tampil di daftar |
| O-8 | Peringatan stok minimum | Kotak tampil dengan jumlah per cabang |

## Rencana pelatihan

Pelatihan dilakukan di toko utama dengan data uji sebelum data asli dimasukkan. Tiap sesi berakhir dengan peserta menjalankan skenario perannya sendiri tanpa dibantu.

| Sesi | Peserta | Materi | Skenario latihan |
|------|---------|--------|------------------|
| 1 (±2 jam) | Kasir | Login, buka/tutup shift, scan dan cari barang, bayar tunai/QRIS/transfer, cetak struk, tahan transaksi, kas akhir | K-1 s.d. K-13 |
| 2 (±2 jam) | Kepala Toko | Stok masuk, opname, transfer, PO dan penerimaan, persetujuan void/refund dengan PIN | H-1 s.d. H-9 |
| 3 (±1,5 jam) | Owner | Dashboard dan ekspor, produk dan harga, promo, pengguna dan PIN, cabang | O-1 s.d. O-8 |
| 4 (±1 jam) | Semua | Simulasi sehari penuh: buka shift, penjualan, void, penerimaan barang, tutup shift, laporan | Gabungan |

Hal yang ditekankan: Kasir tidak menghapus transaksi dan tidak mengubah harga manual; void/refund selalu lewat persetujuan Kepala Toko; PIN supervisor tidak dibagikan; bila bayar gagal karena jaringan, tekan konfirmasi lagi dengan data yang sama dan periksa Riwayat Transaksi, jangan membuat transaksi baru.

## Catatan batasan saat UAT

- Tombol "Ajukan Void" untuk Kasir belum tersedia; layar Persetujuan Void/Refund hanya menangani keputusan Kepala Toko. Status void/refund belum tampil di Riwayat Transaksi.
- Menu "Pembayaran & Struk" milik Kasir masih menampilkan "Isi layar ini belum tersedia": pembayaran dan struk dikerjakan di dalam Layar Kasir (tombol Bayar), bukan di menu terpisah.
- Pilihan cabang dan terminal di halaman login masih daftar tetap (Toko Utama Sidoarjo, Kasir 1).
- Ukuran struk dipilih di panel pratinjau setelah pembayaran, dan tab "Kartu/QRIS EDC" prototipe dilebur ke QRIS/Transfer.

## Lembar persetujuan UAT

| Peran | Nama | Skenario lulus / total | Cacat tinggi terbuka | Tanda tangan dan tanggal |
|-------|------|------------------------|----------------------|--------------------------|
| Kasir | | | | |
| Kepala Toko | | | | |
| Owner | | | | |
