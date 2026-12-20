# Daftar QA Perangkat — POS Modern fase 1

Melengkapi uji otomatis `tests/e2e.test.mjs` (alur kasir, struk, CSS responsif) dengan pemeriksaan manual pada perangkat nyata: printer thermal, pemindai barcode, dan ukuran layar. Dikerjakan sebelum UAT (`docs/uat-pelatihan.md`) di toko utama.

## Persiapan

- Backend dengan data uji: minimal 10 produk berbarcode 8–14 digit, satu produk bernama panjang (lebih dari 40 karakter), satu produk nonaktif.
- Browser: Chrome atau Edge versi terbaru di PC kasir; Chrome Android dan Safari iOS di tablet/HP.
- Catat model perangkat, versi browser, dan driver printer di kolom Catatan tiap baris. Hasil: **Lulus**, **Gagal**, atau **Lulus dengan catatan**.

## Printer thermal

Dialog cetak browser dipakai (tanpa driver khusus); pilih printer thermal lalu atur ukuran kertas sesuai struk.

| No | Pemeriksaan | Hasil yang diharapkan |
|----|-------------|-----------------------|
| P-1 | Bayar tunai, pilih struk 58mm, tekan Cetak Struk di printer 58mm | Dialog cetak terbuka; kertas keluar tanpa margin, tidak terpotong di kanan |
| P-2 | Ulangi dengan struk 80mm di printer 80mm | Teks selebar kertas, 48 kolom, rata |
| P-3 | Transaksi dengan nama barang sangat panjang dan banyak baris | Nama dibungkus ke baris berikutnya; harga tetap rata kanan |
| P-4 | Bayar QRIS atau transfer dengan nomor referensi EDC | Struk memuat baris `EDC Ref` dan tanpa baris Kembalian |
| P-5 | Cetak ulang dari layar yang sama, dan dari Riwayat Transaksi | Isi struk sama; halaman kasir tidak ikut tercetak |
| P-6 | Matikan printer atau batalkan dialog cetak, lalu tekan Cetak Struk lagi | Tidak ada iframe menggantung; layar kasir tetap bisa dipakai dan pembayaran tidak tercatat ganda |

## Pemindai barcode

Pemindai berperilaku seperti papan ketik: mengetik digit lalu Enter.

| No | Pemeriksaan | Hasil yang diharapkan |
|----|-------------|-----------------------|
| P-7 | Scan barang saat kursor di kolom Scan barcode / ketik nama | Barang masuk keranjang; kolom kosong dan tetap terfokus |
| P-8 | Scan lima barang berturut-turut dengan cepat | Semua masuk; scan barang sama menggabung baris dan menambah jumlah |
| P-9 | Scan barcode tak dikenal dan barcode produk nonaktif | Pesan "Barcode … tidak ditemukan"; keranjang tidak berubah |
| P-10 | Isi Jumlah 3 lalu scan | Barang masuk 3 buah; Jumlah kembali ke 1 |
| P-11 | Scan saat panel pembayaran terbuka | Keranjang tidak berubah (terkunci) |
| P-12 | Cari dengan nama sebagian, pilih dari hasil | Barang tidak masuk otomatis; masuk setelah Tambah ditekan |

## Responsif

Periksa layar Kasir, Pembayaran & Struk, Riwayat Transaksi, Stok, dan Dashboard & Laporan Owner.

| No | Perangkat dan lebar | Hasil yang diharapkan |
|----|---------------------|-----------------------|
| P-13 | PC kasir, lebar 1025px ke atas | Area kerja dan ringkasan Total Belanja berdampingan; menu di kiri |
| P-14 | Tablet, 721–1024px (potret dan lanskap) | Menu lebih sempit (180px), konten menumpuk tanpa geser horizontal halaman |
| P-15 | HP, 720px ke bawah (mis. 360px dan 390px) | Menu menjadi baris geser di atas; tabel menjadi kartu berlabel; tombol aksi selebar layar |
| P-16 | Layar sentuh (tablet/HP Owner) | Tombol, kolom isian, dan menu setidaknya 44px tingginya dan mudah diketuk |
| P-17 | Pratinjau struk di HP | Pratinjau bisa digeser ke samping di dalam kotaknya; halaman tidak melebar |
| P-18 | Putar layar dan ubah zoom browser 100–150% | Tidak ada konten terpotong; isian yang sudah diketik tidak hilang |

## Cacat dan batasan

- Tingkat cacat sama dengan `docs/uat-pelatihan.md`: tinggi (menghalangi operasi toko atau salah angka uang), sedang (ada jalan memutar), rendah (tampilan/teks).
- Di luar ruang lingkup fase 1, jangan dicatat sebagai cacat: integrasi marketplace, e-Faktur pajak, aplikasi Android/iOS native, dan integrasi mesin EDC (nominal dan nomor referensi hanya dicatat manual).
- Pencetakan memakai dialog cetak browser; pengaturan ukuran kertas dan margin printer adalah konfigurasi perangkat, bukan cacat aplikasi.
- Pemeriksaan ini tidak menggantikan uji hak akses di server; hak akses sebenarnya ditegakkan backend.
