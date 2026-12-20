import {
  adalahMetode, buatKunci, butuhReferensi, hitungKembalian, panelBayar, panelBerhasil, validasiBayar,
} from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { esc, formatRupiah, kolom, panel, peringatan, tombol } from "./komponen.js";
import { UKURAN_AWAL, adalahUkuran, cetakStruk, susunStruk } from "./struk.js";
import { MAKS_QTY, panelTahan } from "./tahan.js";

export { MAKS_QTY };
export const MAKS_KUERI = 100;
const POLA_BARCODE = /^\d{8,14}$/;
const POLA_ANGKA = /^\d+$/;

// Pemindai barcode bekerja seperti papan ketik: mengetik digit lalu Enter.
export const adalahBarcode = (kueri) => POLA_BARCODE.test(String(kueri ?? "").trim());

export function validasiJumlah(jumlah) {
  const j = String(jumlah ?? "").trim();
  if (!j) return "Jumlah wajib diisi.";
  if (!POLA_ANGKA.test(j) || Number(j) < 1) return "Jumlah harus angka bulat 1 atau lebih.";
  if (Number(j) > MAKS_QTY) return `Jumlah maksimal ${MAKS_QTY}.`;
  return "";
}

export function validasiCari({ kueri, jumlah }) {
  const galat = {};
  const k = String(kueri ?? "").trim();
  if (!k) galat.kueri = "Scan barcode atau ketik nama barang.";
  else if (k.length > MAKS_KUERI) galat.kueri = `Maksimal ${MAKS_KUERI} karakter.`;
  const gj = validasiJumlah(jumlah);
  if (gj) galat.jumlah = gj;
  return galat;
}

// Keranjang: [{id, barcode, nama, harga, qty}]. Fungsi di bawah tidak mengubah argumennya.
// Harga selalu dari server (Kasir tidak boleh mengubah harga manual); bila produk
// yang sama ditambahkan lagi, qty digabung dan harga terbaru dari server dipakai.
export function tambahItem(keranjang, produk, jumlah) {
  const ada = keranjang.find((i) => i.id === produk.id);
  const qty = (ada?.qty ?? 0) + jumlah;
  if (qty > MAKS_QTY) return { keranjang, galat: `Jumlah ${produk.nama} maksimal ${MAKS_QTY} per transaksi.` };
  const baris = { id: produk.id, barcode: produk.barcode, nama: produk.nama, harga: produk.hargaJual, qty };
  return { keranjang: ada ? keranjang.map((i) => (i.id === produk.id ? baris : i)) : [...keranjang, baris], galat: "" };
}

export function ubahQty(keranjang, id, selisih) {
  return keranjang.map((i) => (i.id === id ? { ...i, qty: Math.min(MAKS_QTY, Math.max(1, i.qty + selisih)) } : i));
}

export const hapusItem = (keranjang, id) => keranjang.filter((i) => i.id !== id);

export function ringkasan(keranjang) {
  return {
    total: keranjang.reduce((s, i) => s + i.harga * i.qty, 0),
    jumlahItem: keranjang.reduce((s, i) => s + i.qty, 0),
  };
}

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  if (typeof item.nama !== "string" || item.barcode === undefined || item.barcode === null) return null;
  const hargaJual = item.hargaJual === null || item.hargaJual === "" ? NaN : Number(item.hargaJual);
  if (!Number.isFinite(hargaJual) || hargaJual <= 0) return null;
  return { id: String(item.id), barcode: String(item.barcode), nama: item.nama, hargaJual, aktif: item.aktif !== false };
}

// Kontrak API (dikerjakan task backend); dipakai Kasir. Hak akses tetap ditegakkan
// server, yang juga menghitung ulang harga dan total saat transaksi dibayar.
// Semua permintaan membawa `Authorization: Bearer <token>`. Harga rupiah bulat.
//   GET /api/produk/cari?q=<teks>   200 [{id, barcode, nama, hargaJual, aktif}]
//       Mencocokkan barcode persis atau sebagian nama barang (maks. sekitar 20 hasil).
export function klienKatalog({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  return {
    async cari(kueri) {
      const data = await panggil("GET", `/api/produk/cari?q=${encodeURIComponent(kueri)}`);
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      return data.map(normalisasi).filter((p) => p && p.aktif);
    },
  };
}

// Hasil: {jenis: "item", produk} (barcode cocok persis), {jenis: "daftar", hasil} (pencarian nama,
// kasir memilih sendiri agar tidak salah barang), atau {jenis: "kosong"}.
export async function cariBarang(klien, kueri) {
  const k = String(kueri).trim();
  const hasil = await klien.cari(k);
  if (adalahBarcode(k)) {
    const cocok = hasil.find((p) => p.barcode === k);
    return cocok ? { jenis: "item", produk: cocok } : { jenis: "kosong" };
  }
  return hasil.length ? { jenis: "daftar", hasil } : { jenis: "kosong" };
}

function daftarHasil(hasil) {
  const isi = hasil.map((p) => `<li><span>${esc(p.nama)} · ${esc(p.barcode)} · ${esc(formatRupiah(p.hargaJual))}</span>${
    tombol({ teks: "Tambah", varian: "kecil", label: `Tambah ${p.nama}`, data: { aksi: "pilih", id: p.id } })
  }</li>`).join("");
  return panel({ judul: "Hasil Pencarian", isi: `<ul class="list">${isi}</ul>` });
}

function tabelKeranjang(keranjang, sibuk) {
  if (!keranjang.length) return peringatan({ teks: "Keranjang masih kosong. Scan barcode atau cari nama barang." });
  const judul = ["Barang", "Harga", "Qty", "Subtotal", "Aksi"];
  const kepala = judul.map((k) => `<th scope="col">${esc(k)}</th>`).join("");
  const baris = keranjang.map((b) => {
    const sel = [
      esc(b.nama),
      esc(formatRupiah(b.harga)),
      `<span class="qty">${tombol({ teks: "−", varian: "kecil", label: `Kurangi ${b.nama}`, disabled: sibuk || b.qty <= 1, data: { aksi: "kurang", id: b.id } })}<b>${esc(b.qty)}</b>${
        tombol({ teks: "+", varian: "kecil", label: `Tambah ${b.nama}`, disabled: sibuk || b.qty >= MAKS_QTY, data: { aksi: "tambah", id: b.id } })
      }</span>`,
      esc(formatRupiah(b.harga * b.qty)),
      tombol({ teks: "Hapus", varian: "kecil", label: `Hapus ${b.nama}`, disabled: sibuk, data: { aksi: "hapus", id: b.id } }),
    ];
    return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${baris}</tbody></table></div>`;
}

// state: {keranjang, hasil: null|[produk], galat, info, form: {nilai: {kueri, jumlah}, galat: {kueri?, jumlah?}},
//         tahanAktif, tahan: null|[transaksi ditahan], tahanGagal, bayarAktif, bayar: null|{metode, nilai, galat, kunci},
//         struk: null|{...hasil pembayaran, item: keranjang saat dibayar}, profil: null|{toko?, cabang, kasir},
//         ukuranStruk: "58"|"80", sibuk}
// Pratinjau dan tombol cetak struk hanya tampil bila `profil` terisi (data kepala struk).
const rakitStruk = ({ struk, profil, ukuranStruk }) => (
  profil && struk?.item ? { ukuran: ukuranStruk, teks: susunStruk({ profil, hasil: struk, item: struk.item, ukuran: ukuranStruk }) } : null
);

// Tombol dan daftar transaksi ditahan hanya tampil bila `tahanAktif`; `sibuk` = permintaan tahan/lanjut/bayar berjalan.
// Tombol Bayar hanya tampil bila `bayarAktif`; selama `bayar` terisi (panel pembayaran terbuka) keranjang terkunci.
// Id kolom tidak boleh bentrok dengan formulir login maupun layar shift.
export function htmlKasir(state) {
  const {
    keranjang, hasil = null, galat = "", info = "", form, tahanAktif = false, tahan = null, tahanGagal = false,
    bayarAktif = false, bayar = null, struk = null, profil = null, ukuranStruk = UKURAN_AWAL, sibuk = false,
  } = state;
  const { total, jumlahItem } = ringkasan(keranjang);
  const terkunci = sibuk || Boolean(bayar);
  const utama = [];
  if (galat) utama.push(peringatan({ judul: "Gagal", teks: galat }));
  else if (info) utama.push(peringatan({ teks: info }));
  if (struk) utama.push(panelBerhasil({ hasil: struk, struk: rakitStruk({ struk, profil, ukuranStruk }) }));
  if (bayar) {
    utama.push(panelBayar({ bayar, total, sibuk }));
  } else {
    utama.push(panel({
      judul: "Cari Barang",
      isi: `<form id="form-kasir-cari" novalidate><div class="fields">${
        kolom({ id: "kasir-cari", label: "Scan barcode / ketik nama", nilai: form.nilai.kueri, galat: form.galat.kueri })
      }${
        kolom({ id: "kasir-jumlah", label: "Jumlah", nilai: form.nilai.jumlah, galat: form.galat.jumlah })
      }</div><div class="actions">${tombol({ teks: "Tambah", varian: "primary", tipe: "submit" })}</div></form>`,
    }));
    if (hasil?.length) utama.push(daftarHasil(hasil));
  }
  utama.push(panel({ judul: "Keranjang", isi: tabelKeranjang(keranjang, terkunci) }));
  const aksi = [
    bayarAktif ? tombol({ teks: "Bayar", varian: "primary", disabled: terkunci || !keranjang.length, data: { aksi: "bayar" } }) : "",
    tahanAktif ? tombol({ teks: "Tahan", label: "Tahan transaksi", disabled: terkunci || !keranjang.length, data: { aksi: "tahan" } }) : "",
  ].join("");
  const samping = [panel({
    judul: "Total Belanja",
    isi: `<p class="total">${esc(formatRupiah(total))}</p><p class="muted">${esc(jumlahItem)} item</p>${aksi ? `<div class="actions">${aksi}</div>` : ""}`,
  })];
  if (tahanAktif) samping.push(panelTahan({ daftar: tahan, gagal: tahanGagal, bisaLanjut: !keranjang.length, sibuk }));
  return `<div class="dua-kolom"><div class="blocks">${utama.join("")}</div><div class="blocks">${samping.join("")}</div></div>`;
}

export function stateAwal(tahanAktif = false, bayarAktif = false, profil = null) {
  return {
    keranjang: [],
    hasil: null,
    galat: "",
    info: "",
    form: { nilai: { kueri: "", jumlah: "1" }, galat: {} },
    tahanAktif,
    tahan: null,
    tahanGagal: false,
    bayarAktif,
    bayar: null,
    struk: null,
    profil,
    ukuranStruk: UKURAN_AWAL,
    sibuk: false,
  };
}

// Selektor untuk mengembalikan fokus ke kontrol yang sama setelah layar digambar ulang.
function selektorFokus(el) {
  if (!el) return null;
  if (el.id) return `#${el.id}`;
  const { aksi, id } = el.dataset ?? {};
  return aksi ? `[data-aksi="${aksi}"][data-id="${globalThis.CSS?.escape ? CSS.escape(id) : id}"]` : null;
}

// Memasang layar ke `wadah`. Mengembalikan {akar, kosongkan, kosong}; layar dianggap tidak
// aktif lagi (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
// `klienTahan` (opsional, dari tahan.js) mengaktifkan tombol tahan transaksi dan daftar transaksi ditahan;
// daftar itu baru dimuat lewat `muatTahan()` (dipanggil saat shift terbuka). `saatTahanBerubah(jumlah)`
// dipanggil setiap jumlah transaksi ditahan berubah.
// `klienBayar` (opsional, dari bayar.js) mengaktifkan tombol Bayar dan panel pembayaran tunai/QRIS/transfer.
// `profil` (opsional, {toko?, cabang, kasir}) mengaktifkan pratinjau dan cetak struk 58mm/80mm (struk.js) setelah
// pembayaran berhasil; `cetak` mengganti pencetak bawaan (iframe + dialog cetak browser), mis. untuk uji.
export function pasangLayarKasir({
  wadah, klien, klienTahan, klienBayar, profil = null, cetak = cetakStruk, saatSesiBerakhir, saatTahanBerubah,
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const tahanAktif = Boolean(klienTahan);
  const bayarAktif = Boolean(klienBayar);
  let state = stateAwal(tahanAktif, bayarAktif, profil);
  let urutan = 0; // naik tiap pencarian baru: hanya daftar dari pencarian terakhir yang ditampilkan
  let generasi = 0; // naik hanya saat keranjang dikosongkan: respons scan sebelum itu harus dibuang
  let urutanTahan = 0; // naik tiap daftar ditahan berubah: hanya pemuatan terbaru yang boleh menimpa daftar
  let menunggu = 0; // jumlah scan yang belum dijawab server: transaksi tidak boleh ditahan selama itu

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const { nilai } = state.form;
    nilai.kueri = bacaIsian("kasir-cari") ?? nilai.kueri;
    nilai.jumlah = bacaIsian("kasir-jumlah") ?? nilai.jumlah;
    if (state.bayar) {
      state.bayar.nilai.nominal = bacaIsian("bayar-nominal") ?? state.bayar.nilai.nominal;
      state.bayar.nilai.referensi = bacaIsian("bayar-referensi") ?? state.bayar.nilai.referensi;
    }
  }
  // Ubah state sekaligus isian di DOM, kalau tidak `simpanIsian` menimpa state dengan teks lama.
  function setIsian(kunci, id, nilai) {
    state.form.nilai[kunci] = nilai;
    const el = akar.querySelector(`#${id}`);
    if (el) el.value = nilai;
  }
  function gambar(fokusKe = null) {
    if (!akar.isConnected) return;
    simpanIsian();
    const aktif = wadah.ownerDocument.activeElement;
    const sel = fokusKe ?? (aktif && akar.contains(aktif) ? selektorFokus(aktif) : null);
    akar.innerHTML = htmlKasir(state);
    const el = sel ? akar.querySelector(sel) : null;
    if (el) {
      el.focus();
      if (el.setSelectionRange && el.type === "text") el.setSelectionRange(el.value.length, el.value.length);
    }
  }

  function masukkan(produk, jumlah) {
    const hasil = tambahItem(state.keranjang, produk, jumlah);
    state.keranjang = hasil.keranjang;
    state.galat = hasil.galat;
    state.info = hasil.galat ? "" : `${produk.nama} ditambahkan (${jumlah}).`;
    state.struk = null;
  }

  async function proses(kueri, jumlah, giliran) {
    const asal = generasi;
    menunggu += 1;
    // Layar kasir hanya disembunyikan (tidak dilepas dari DOM) saat shift ditutup, jadi `isConnected` saja tidak cukup.
    const basi = () => !akar.isConnected || asal !== generasi;
    try {
      const hasil = await cariBarang(klien, kueri);
      if (basi()) return;
      if (hasil.jenis === "item") {
        masukkan(hasil.produk, jumlah);
      } else if (hasil.jenis === "daftar") {
        if (giliran === urutan) state.hasil = hasil.hasil;
      } else {
        state.galat = adalahBarcode(kueri) ? `Barcode ${kueri} tidak ditemukan.` : `Barang "${kueri}" tidak ditemukan.`;
      }
    } catch (err) {
      if (basi()) return;
      if (err.status === 401) {
        saatSesiBerakhir();
        return;
      }
      state.galat = err.message;
    } finally {
      menunggu -= 1;
    }
    gambar();
  }

  const laporkanTahan = () => {
    if (Array.isArray(state.tahan)) saatTahanBerubah?.(state.tahan.length);
  };

  async function muatTahan() {
    if (!tahanAktif) return;
    const asal = generasi;
    urutanTahan += 1;
    const giliran = urutanTahan;
    const basi = () => !akar.isConnected || asal !== generasi || giliran !== urutanTahan;
    state.tahanGagal = false;
    try {
      const daftar = await klienTahan.daftar();
      if (basi()) return;
      state.tahan = daftar;
      laporkanTahan();
    } catch (err) {
      if (basi()) return;
      if (err.status === 401) {
        saatSesiBerakhir();
        return;
      }
      state.tahan = null;
      state.tahanGagal = true;
      state.galat = err.message;
    }
    gambar();
  }

  // Menjalankan permintaan tahan/lanjut: keranjang terkunci selama berjalan (agar barang yang
  // ditambah tidak ikut hilang) dan respons yang terlambat dibuang bila keranjang dikosongkan.
  // `kerja(basi)` mengembalikan true bila berhasil; sesudah tiap `await` ia harus memeriksa `basi()`.
  async function denganServer(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    const asal = generasi;
    const basi = () => !akar.isConnected || asal !== generasi;
    state.sibuk = true;
    state.galat = "";
    state.info = "";
    gambar();
    let berhasil = false;
    try {
      berhasil = await kerja(basi);
    } catch (err) {
      if (basi()) return;
      if (err.status === 401) {
        saatSesiBerakhir();
        return;
      }
      state.galat = err.message;
    }
    if (basi()) return;
    state.sibuk = false;
    gambar(berhasil ? "#kasir-cari" : null);
  }

  // Setelah permintaan tahan/lanjut gagal selain 401, daftar selalu dimuat ulang: server mungkin sudah
  // mengubahnya sebelum respons hilang/rusak (tahan sudah tersimpan, atau lanjut sudah mengeluarkan transaksi),
  // dan tanpa itu daftar di layar menyesatkan. Hasil yang tidak pasti (bukan galat 4xx) diberi petunjuk.
  async function sinkronSetelahGagal(err, petunjuk) {
    if (err.status !== 401) await muatTahan();
    const pasti = err.status >= 400 && err.status < 500;
    return pasti ? err : new GalatApi(`${err.message} ${petunjuk}`, err.status);
  }

  function tahanKeranjang() {
    if (!tahanAktif || !state.keranjang.length) return;
    if (menunggu > 0) {
      state.galat = "Tunggu pemindaian selesai sebelum menahan transaksi.";
      return gambar();
    }
    return denganServer(async (basi) => {
      let ditahan;
      try {
        ditahan = await klienTahan.tahan(state.keranjang);
      } catch (err) {
        throw await sinkronSetelahGagal(err, "Periksa daftar transaksi ditahan sebelum mencoba lagi agar tidak ganda.");
      }
      if (basi()) return false;
      state.keranjang = [];
      state.hasil = null;
      state.info = "Transaksi ditahan. Keranjang siap untuk pelanggan berikutnya.";
      if (Array.isArray(state.tahan)) {
        urutanTahan += 1;
        state.tahan = [...state.tahan, ditahan];
        laporkanTahan();
      } else {
        muatTahan();
      }
      return true;
    });
  }

  function lanjutkan(id) {
    if (!tahanAktif) return;
    if (state.keranjang.length || menunggu > 0) {
      state.galat = "Tahan transaksi saat ini atau hapus semua barang di keranjang dulu.";
      return gambar();
    }
    return denganServer(async (basi) => {
      let dilanjutkan;
      try {
        dilanjutkan = await klienTahan.lanjutkan(id);
      } catch (err) {
        const galat = await sinkronSetelahGagal(err, "Daftar sudah dimuat ulang; bila transaksi ini tidak ada lagi di daftar, hubungi Kepala Toko.");
        if (err.status === 404 || err.status === 409) {
          throw new GalatApi("Transaksi ditahan ini sudah tidak ada di daftar (mungkin sudah dilanjutkan). Daftar sudah dimuat ulang.", err.status);
        }
        throw galat;
      }
      if (basi()) return false;
      state.keranjang = dilanjutkan.item;
      state.hasil = null;
      state.struk = null;
      state.info = "Transaksi ditahan dilanjutkan.";
      if (Array.isArray(state.tahan)) {
        urutanTahan += 1;
        state.tahan = state.tahan.filter((t) => t.id !== id);
        laporkanTahan();
      } else {
        muatTahan();
      }
      return true;
    });
  }

  const totalSaatIni = () => ringkasan(state.keranjang).total;
  const tandaBayar = ({ metode, nilai }) => `${metode}|${Number(nilai.nominal)}|${butuhReferensi(metode) ? nilai.referensi.trim() : ""}`;

  function mulaiBayar() {
    if (!bayarAktif || state.bayar || !state.keranjang.length) return;
    if (menunggu > 0) {
      state.galat = "Tunggu pemindaian selesai sebelum membayar.";
      return gambar();
    }
    state.galat = "";
    state.info = "";
    state.struk = null;
    state.hasil = null;
    state.bayar = { metode: "tunai", nilai: { nominal: String(totalSaatIni()), referensi: "" }, galat: {}, kunci: buatKunci(), tanda: "" };
    gambar("#bayar-nominal");
  }

  function pilihMetode(metode) {
    if (!state.bayar || !adalahMetode(metode)) return;
    state.bayar.metode = metode;
    state.bayar.galat = {};
    // QRIS/transfer dicatat pas sesuai total; tunai tetap boleh berbeda (kembalian).
    if (metode !== "tunai") {
      state.bayar.nilai.nominal = String(totalSaatIni());
      const el = akar.querySelector("#bayar-nominal");
      if (el) el.value = state.bayar.nilai.nominal; // kalau tidak, `gambar` menimpa state dengan isian lama
    }
    gambar();
  }

  // Satu `kunci` dipakai untuk semua percobaan bayar pada panel yang sama, agar server tidak mencatat ganda.
  function bayarKeranjang() {
    if (!bayarAktif || !state.bayar || !state.keranjang.length) return;
    simpanIsian();
    const { metode, nilai, kunci, tanda } = state.bayar;
    state.bayar.galat = validasiBayar({ metode, total: totalSaatIni(), nominal: nilai.nominal, referensi: nilai.referensi });
    if (Object.keys(state.bayar.galat).length) return gambar();
    if (tanda && tanda !== tandaBayar(state.bayar)) {
      state.galat = "Pembayaran sebelumnya belum dipastikan. Kirim ulang dengan data yang sama, atau batalkan dan periksa riwayat transaksi sebelum membayar lagi.";
      return gambar();
    }
    return denganServer(async (basi) => {
      let hasil;
      try {
        hasil = await klienBayar.bayar({ kunci, keranjang: state.keranjang, metode, nominal: nilai.nominal, referensi: nilai.referensi });
      } catch (err) {
        const pasti = err.status >= 400 && err.status < 500;
        if (!basi() && !pasti) state.bayar.tanda = tandaBayar(state.bayar);
        throw pasti ? err : new GalatApi(`${err.message} Pembayaran mungkin sudah tercatat: tekan Konfirmasi Pembayaran lagi untuk memastikan (tidak akan tercatat dua kali).`, err.status);
      }
      if (basi()) return false;
      state.struk = { ...hasil, item: state.keranjang };
      state.keranjang = [];
      state.hasil = null;
      state.bayar = null;
      return true;
    });
  }

  // Cetak hanya memakai data struk yang sudah ada di layar; tidak menghubungi server dan boleh diulang.
  function cetakUlang() {
    const struk = rakitStruk(state);
    if (!struk) return;
    state.galat = "";
    state.info = "";
    try {
      cetak({ dokumen: wadah.ownerDocument, ...struk });
      state.info = `Struk ${struk.ukuran}mm dikirim ke dialog cetak.`;
    } catch {
      state.galat = "Struk tidak dapat dicetak dari browser ini. Coba tekan Cetak Struk lagi.";
    }
    gambar("[data-aksi=\"struk-cetak\"]");
  }

  akar.addEventListener("change", (e) => {
    if (e.target.id !== "struk-ukuran" || !state.struk || !adalahUkuran(e.target.value)) return;
    state.ukuranStruk = e.target.value;
    gambar("#struk-ukuran");
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.sibuk) return;
    if (e.target.id === "form-bayar") return bayarKeranjang();
    if (e.target.id !== "form-kasir-cari" || state.bayar) return;
    simpanIsian();
    state.form.galat = validasiCari(state.form.nilai);
    if (Object.keys(state.form.galat).length) return gambar();
    const kueri = state.form.nilai.kueri.trim();
    const jumlah = Number(state.form.nilai.jumlah);
    state.galat = "";
    state.info = "";
    state.hasil = null;
    // Kolom dikosongkan segera agar pemindai bisa langsung memindai barang berikutnya;
    // untuk barcode, jumlah dipakai sekali lalu kembali ke 1 supaya tidak terbawa ke barang lain.
    setIsian("kueri", "kasir-cari", "");
    if (adalahBarcode(kueri)) setIsian("jumlah", "kasir-jumlah", "1");
    urutan += 1;
    proses(kueri, jumlah, urutan);
    gambar("#kasir-cari");
  });

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("[data-aksi]");
    if (!el) return;
    const { aksi, id } = el.dataset;
    if (state.sibuk) return;
    simpanIsian();
    // Selama panel pembayaran terbuka keranjang terkunci: hanya aksi bayar-* yang berlaku.
    if (state.bayar && !aksi.startsWith("bayar-")) return;
    if (aksi === "bayar") return mulaiBayar();
    if (aksi === "bayar-metode") return pilihMetode(id);
    if (aksi === "bayar-batal" || aksi === "bayar-selesai") {
      if (aksi === "bayar-batal") state.bayar = null;
      else state.struk = null;
      state.galat = "";
      return gambar("#kasir-cari");
    }
    if (aksi === "struk-cetak") return cetakUlang();
    if (aksi === "tahan") return tahanKeranjang();
    if (aksi === "lanjut") return lanjutkan(id);
    if (aksi === "muat-tahan") return muatTahan();
    if (aksi === "pilih") {
      const produk = state.hasil?.find((p) => p.id === id);
      const galat = validasiJumlah(state.form.nilai.jumlah);
      state.form.galat = galat ? { jumlah: galat } : {};
      if (!produk || galat) return gambar();
      state.galat = "";
      masukkan(produk, Number(state.form.nilai.jumlah));
      state.hasil = null;
      setIsian("jumlah", "kasir-jumlah", "1");
      gambar("#kasir-cari");
      return;
    }
    state.galat = "";
    state.info = "";
    if (aksi === "tambah") state.keranjang = ubahQty(state.keranjang, id, 1);
    else if (aksi === "kurang") state.keranjang = ubahQty(state.keranjang, id, -1);
    else if (aksi === "hapus") state.keranjang = hapusItem(state.keranjang, id);
    gambar();
  });

  // Kembalian tunai dihitung langsung saat mengetik tanpa menggambar ulang (fokus dan kursor tetap).
  akar.addEventListener("input", (e) => {
    if (!state.bayar || state.bayar.metode !== "tunai" || e.target.id !== "bayar-nominal") return;
    simpanIsian();
    const el = akar.querySelector("#bayar-kembalian");
    if (el) el.textContent = formatRupiah(hitungKembalian({ metode: "tunai", total: totalSaatIni(), nominal: state.bayar.nilai.nominal }));
  });

  gambar();
  return {
    akar,
    kosong: () => state.keranjang.length === 0,
    muatTahan,
    kosongkan() {
      urutan += 1;
      generasi += 1;
      const { ukuranStruk } = state; // pilihan ukuran kertas printer tetap berlaku di transaksi berikutnya
      state = { ...stateAwal(tahanAktif, bayarAktif, profil), ukuranStruk };
      // Tanpa `gambar()`: simpanIsian akan menyalin isian lama dari DOM ke state yang baru.
      if (akar.isConnected) akar.innerHTML = htmlKasir(state);
    },
  };
}
