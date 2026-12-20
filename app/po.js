import { buatKunci } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, peringatan, tab, tabel, tombol } from "./komponen.js";
import { MAKS_HARGA } from "./produk.js";
import { hariIni } from "./riwayat.js";
import { tidakPasti } from "./transfer.js";

export const MAKS_JUMLAH = 999999;
export const MAKS_NAMA = 100;
export const MAKS_KONTAK = 50;
export const MAKS_ALAMAT = 200;
export const STATUS = Object.freeze({ menunggu: "Menunggu", diterima: "Diterima" });

const POLA_ANGKA = /^\d+$/;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const bulat = (v) => ((typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isInteger(Number(v)) ? Number(v) : null);
const teks = (v) => (typeof v === "string" ? v : "");

function tanggalNyata(nilai) {
  const v = String(nilai ?? "").trim();
  if (!POLA_TANGGAL.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

// "2025-05-12" -> "12/05/2025"
const formatTanggal = (v) => (tanggalNyata(v) ? v.split("-").reverse().join("/") : "–");

const galatAngka = (nilai, { label, maks }) => {
  const n = String(nilai ?? "").trim();
  if (!n) return `${label} wajib diisi.`;
  if (!POLA_ANGKA.test(n) || Number(n) < 1) return `${label} harus bilangan bulat lebih dari 0.`;
  if (Number(n) > maks) return `${label} maksimal ${maks}.`;
  return "";
};

export function validasiSupplier({ nama, kontak, alamat }, { supplier = [] } = {}) {
  const galat = {};
  const n = String(nama ?? "").trim();
  if (!n) galat.nama = "Nama supplier wajib diisi.";
  else if (n.length > MAKS_NAMA) galat.nama = `Nama supplier maksimal ${MAKS_NAMA} karakter.`;
  else if (supplier.some((s) => s.nama.trim().toLowerCase() === n.toLowerCase())) galat.nama = "Supplier dengan nama ini sudah ada.";
  if (String(kontak ?? "").trim().length > MAKS_KONTAK) galat.kontak = `Kontak maksimal ${MAKS_KONTAK} karakter.`;
  if (String(alamat ?? "").trim().length > MAKS_ALAMAT) galat.alamat = `Alamat maksimal ${MAKS_ALAMAT} karakter.`;
  return galat;
}

export function validasiPo({ supplier, tanggal, barang, jumlah, harga }, { supplier: daftarSupplier = [], barang: daftarBarang = [] } = {}) {
  const galat = {};
  const sup = daftarSupplier.find((s) => s.id === supplier);
  if (!String(supplier ?? "").trim()) galat.supplier = "Pilih supplier.";
  else if (!sup) galat.supplier = "Supplier tidak ditemukan. Muat ulang daftar.";
  else if (!sup.aktif) galat.supplier = "Supplier nonaktif tidak dapat dipesan.";
  if (!tanggalNyata(tanggal)) galat.tanggal = "Tanggal PO wajib diisi dengan tanggal yang valid.";
  if (!String(barang ?? "").trim()) galat.barang = "Pilih barang yang dipesan.";
  else if (!daftarBarang.some((b) => b.id === barang)) galat.barang = "Barang tidak ditemukan. Muat ulang daftar.";
  const gJumlah = galatAngka(jumlah, { label: "Jumlah", maks: MAKS_JUMLAH });
  if (gJumlah) galat.jumlah = gJumlah;
  const gHarga = galatAngka(harga, { label: "Harga beli", maks: MAKS_HARGA });
  if (gHarga) galat.harga = gHarga;
  return galat;
}

// Penanda isi pencatatan: percobaan ulang memakai `kunci` yang sama hanya bila isinya tidak berubah.
export const tandaSupplier = ({ nama, kontak, alamat }) => JSON.stringify([nama, kontak, alamat].map((v) => String(v ?? "").trim()));
export const tandaPo = ({ supplier, tanggal, barang, jumlah, harga }) => JSON.stringify([supplier, String(tanggal).trim(), barang, String(jumlah).trim(), String(harga).trim()]);

export function pesanSupplier(err) {
  if (err.status === 409) return "Supplier dengan nama ini sudah ada. Daftar dimuat ulang.";
  if (tidakPasti(err.status)) {
    return `${err.message} Supplier mungkin sudah tercatat: tekan Simpan Supplier lagi dengan data yang sama untuk memastikan (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

export function pesanPo(err) {
  if (err.status === 404 || err.status === 409) return "Supplier atau barang tidak tersedia lagi. Daftar dimuat ulang; periksa isian lalu simpan lagi.";
  if (tidakPasti(err.status)) {
    return `${err.message} PO mungkin sudah tercatat: tekan Simpan PO lagi dengan data yang sama untuk memastikan (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

export function pesanTerima(err) {
  if (err.status === 404 || err.status === 409) return "PO tidak ditemukan atau sudah diterima. Daftar dimuat ulang.";
  if (tidakPasti(err.status)) return `${err.message} Periksa daftar PO sebelum mencoba lagi.`;
  return err.message;
}

function normalisasiSupplier(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string" || !item.nama.trim()) return null;
  return { id: String(item.id), nama: item.nama, kontak: teks(item.kontak), alamat: teks(item.alamat), aktif: item.aktif !== false };
}

function normalisasiBarang(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string") return null;
  if (item.barcode === undefined || item.barcode === null) return null;
  const hargaBeli = bulat(item.hargaBeli);
  if (hargaBeli === null || hargaBeli < 0) return null;
  return { id: String(item.id), barcode: String(item.barcode), nama: item.nama, hargaBeli };
}

function normalisasiBaris(item) {
  if (!item || item.produkId === undefined || item.produkId === null || typeof item.nama !== "string") return null;
  const jumlah = bulat(item.jumlah);
  const hargaBeli = bulat(item.hargaBeli);
  if (jumlah === null || jumlah < 1 || hargaBeli === null || hargaBeli < 0) return null;
  return { produkId: String(item.produkId), nama: item.nama, jumlah, hargaBeli };
}

function normalisasiPo(data) {
  if (!data || data.id === undefined || data.id === null) return null;
  const nomor = typeof data.nomor === "string" ? data.nomor.trim() : "";
  const supplier = typeof data.supplier === "string" ? data.supplier.trim() : "";
  if (!nomor || !supplier || !tanggalNyata(data.tanggal) || !Object.hasOwn(STATUS, data.status)) return null;
  if (!Array.isArray(data.item) || !data.item.length) return null;
  const item = data.item.map(normalisasiBaris);
  if (item.includes(null)) return null;
  const total = bulat(data.total);
  if (total === null || total !== item.reduce((jml, i) => jml + i.jumlah * i.hargaBeli, 0)) return null;
  return { id: String(data.id), nomor, supplier, tanggal: data.tanggal, status: data.status, total, item };
}

const urutan = (a, b) => Number(b.status === "menunggu") - Number(a.status === "menunggu")
  || b.tanggal.localeCompare(a.tanggal) || b.nomor.localeCompare(a.nomor, "id", { numeric: true });

// Kontrak API (dikerjakan task backend); hanya Kepala Toko dan Owner yang boleh memakainya, dan server yang
// menegakkan hak akses. Semua permintaan membawa `Authorization: Bearer <token>`. Permintaan POST dengan `kunci`
// yang sama mengembalikan hasil yang sama dan tidak mencatat dua kali; isian tidak valid -> 422.
//   GET  /api/supplier -> 200 [{id, nama, kontak?, alamat?, aktif}]
//   POST /api/supplier {kunci, nama, kontak?, alamat?} -> 201 supplier. Nama sudah ada -> 409.
//   GET  /api/po/barang -> 200 [{id, barcode, nama, hargaBeli}]   barang yang dapat dipesan, dengan harga beli terakhir
//   GET  /api/po -> 200 [{id, nomor, supplier (nama), tanggal (YYYY-MM-DD), status: "menunggu"|"diterima", total,
//                         item: [{produkId, nama, jumlah, hargaBeli}]}]   `total` = jumlah x hargaBeli seluruh item
//   POST /api/po {kunci, supplierId, tanggal, item: [{produkId, jumlah, hargaBeli}]} -> 201 po (status "menunggu")
//        Supplier nonaktif/tidak ada atau barang tidak ada -> 404/409.
//   POST /api/po/:id/terima -> 200 po (status "diterima")
//        Stok cabang sesi bertambah sesuai jumlah (mutasi `masuk`) dan harga beli barang diperbarui ke harga di PO.
//        Tidak ada/sudah diterima -> 404/409.
// Satu entri tidak valid membuat seluruh daftar ditolak: data pembelian tidak boleh hilang diam-diam.
export function klienPo({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const tidakValid = () => new GalatApi("Respons server tidak valid.", 200);
  async function daftar(path, normalisasi) {
    const data = await panggil("GET", path);
    if (!Array.isArray(data)) throw tidakValid();
    return data.map((d) => {
      const n = normalisasi(d);
      if (!n) throw tidakValid();
      return n;
    });
  }
  async function satu(metode, path, body, normalisasi) {
    const hasil = normalisasi(await panggil(metode, path, body));
    if (!hasil) throw tidakValid();
    return hasil;
  }

  return {
    async daftarSupplier() {
      return (await daftar("/api/supplier", normalisasiSupplier)).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    },
    async daftarBarang() {
      return (await daftar("/api/po/barang", normalisasiBarang)).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    },
    async daftarPo() {
      return (await daftar("/api/po", normalisasiPo)).sort(urutan);
    },
    buatSupplier({ kunci, nama, kontak = "", alamat = "" }) {
      const badan = { kunci, nama: nama.trim() };
      if (kontak.trim()) badan.kontak = kontak.trim();
      if (alamat.trim()) badan.alamat = alamat.trim();
      return satu("POST", "/api/supplier", badan, normalisasiSupplier);
    },
    buatPo({ kunci, supplierId, tanggal, produkId, jumlah, hargaBeli }) {
      const item = [{ produkId, jumlah: Number(jumlah), hargaBeli: Number(hargaBeli) }];
      return satu("POST", "/api/po", { kunci, supplierId, tanggal: String(tanggal).trim(), item }, normalisasiPo);
    },
    terima(id) {
      return satu("POST", `/api/po/${encodeURIComponent(id)}/terima`, undefined, normalisasiPo);
    },
  };
}

const TAB_PO = { id: "po", judul: "Purchase Order" };
const TAB_SUPPLIER = { id: "supplier", judul: "Data Supplier" };
const TAB = [TAB_PO, TAB_SUPPLIER];

export function stateAwal({ sekarang = Date.now() } = {}) {
  return {
    tab: "po", supplier: null, po: null, barang: null, galat: "", info: "", sibuk: false,
    formPo: { supplier: "", tanggal: hariIni(sekarang), barang: "", jumlah: "", harga: "" },
    galatPo: {}, kunciPo: buatKunci(), tandaPo: "",
    formSupplier: { nama: "", kontak: "", alamat: "" },
    galatSupplier: {}, kunciSupplier: buatKunci(), tandaSupplier: "",
  };
}

const muatUlang = (sibuk) => `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "po-muat" }, disabled: sibuk })}</div>`;

function tabelPo(daftar, sibuk) {
  const judul = ["No. PO", "Supplier", "Tanggal", "Barang", "Total", "Status", "Aksi"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((p) => {
      const sel = [
        esc(p.nomor),
        esc(p.supplier),
        esc(formatTanggal(p.tanggal)),
        esc(p.item.map((i) => `${i.jumlah} × ${i.nama}`).join("; ")),
        esc(formatRupiah(p.total)),
        esc(STATUS[p.status]),
        p.status === "menunggu"
          ? tombol({ teks: "Terima Barang", varian: "kecil", label: `Terima barang ${p.nomor}`, disabled: sibuk, data: { aksi: "po-terima", id: p.id } })
          : "–",
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada PO.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

function htmlPo({ supplier, po, barang, formPo: form, galatPo: galat = {}, sibuk }) {
  const menunggu = po.filter((p) => p.status === "menunggu");
  const aktif = supplier.filter((s) => s.aktif);
  const opsiSupplier = [{ nilai: "", teks: "Pilih supplier" }, ...aktif.map((s) => ({ nilai: s.id, teks: s.nama }))];
  const opsiBarang = [{ nilai: "", teks: "Pilih barang" }, ...barang.map((b) => ({ nilai: b.id, teks: `${b.nama} (harga beli ${formatRupiah(b.hargaBeli)})` }))];
  const tanpaSupplier = aktif.length ? "" : peringatan({ teks: "Belum ada supplier aktif. Tambahkan di tab Data Supplier." });
  return deretanStat([
    { nilai: menunggu.length, label: "PO menunggu barang" },
    { nilai: formatRupiah(menunggu.reduce((jml, p) => jml + p.total, 0)), label: "Nilai PO menunggu" },
  ]) + panel({
    judul: "Buat PO",
    isi: `${tanpaSupplier}<form id="form-po" novalidate><div class="fields">${
      kolom({ id: "po-supplier", label: "Supplier", opsi: opsiSupplier, nilai: form.supplier, galat: galat.supplier })
    }${
      kolom({ id: "po-tanggal", label: "Tanggal PO", tipe: "date", nilai: form.tanggal, galat: galat.tanggal })
    }${
      kolom({ id: "po-barang", label: "Barang", opsi: opsiBarang, nilai: form.barang, galat: galat.barang })
    }${
      kolom({ id: "po-jumlah", label: "Jumlah", nilai: form.jumlah, galat: galat.jumlah })
    }${
      kolom({ id: "po-harga", label: "Harga beli", nilai: form.harga, galat: galat.harga })
    }</div><div class="actions">${tombol({ teks: "Simpan PO", varian: "primary", tipe: "submit", disabled: sibuk || !aktif.length })}</div></form>`,
  }) + panel({ judul: "Daftar PO", isi: tabelPo(po, sibuk) + muatUlang(sibuk) });
}

function htmlSupplier({ supplier, formSupplier: form, galatSupplier: galat = {}, sibuk }) {
  return deretanStat([
    { nilai: supplier.filter((s) => s.aktif).length, label: "Supplier aktif" },
  ]) + panel({
    judul: "Tambah Supplier",
    isi: `<form id="form-supplier" novalidate><div class="fields">${
      kolom({ id: "supplier-nama", label: "Nama supplier", nilai: form.nama, galat: galat.nama })
    }${
      kolom({ id: "supplier-kontak", label: "Kontak", nilai: form.kontak, galat: galat.kontak })
    }${
      kolom({ id: "supplier-alamat", label: "Alamat", nilai: form.alamat, galat: galat.alamat, lebar: true })
    }</div><div class="actions">${tombol({ teks: "Simpan Supplier", varian: "primary", tipe: "submit", disabled: sibuk })}</div></form>`,
  }) + panel({
    judul: "Data Supplier",
    isi: tabel({
      kolom: [
        { kunci: "nama", judul: "Nama" }, { kunci: "kontak", judul: "Kontak" },
        { kunci: "alamat", judul: "Alamat" }, { kunci: "status", judul: "Status" },
      ],
      baris: supplier.map((s) => ({ nama: s.nama, kontak: s.kontak || "–", alamat: s.alamat || "–", status: s.aktif ? "Aktif" : "Nonaktif" })),
      kosong: "Belum ada supplier.",
    }) + muatUlang(sibuk),
  });
}

// state: lihat stateAwal(). Id kolom tidak boleh bentrok dengan formulir login.
export function htmlPoLayar(state) {
  const blok = [tab({ item: TAB, aktif: state.tab })];
  if (state.galat) blok.push(peringatan({ judul: "Gagal", teks: state.galat }));
  if (state.info) blok.push(peringatan({ teks: state.info }));
  if (!state.supplier || !state.po || !state.barang) {
    blok.push(panel({ isi: peringatan({ teks: state.sibuk ? "Memuat data pembelian…" : "Data pembelian belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }) }));
    blok.push(muatUlang(state.sibuk));
  } else {
    blok.push(state.tab === "supplier" ? htmlSupplier(state) : htmlPo(state));
  }
  return blok.join("");
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM. Menyimpan PO dan menerima barang
// meminta `konfirmasi` karena penerimaan mengubah stok dan harga beli.
export function pasangLayarPo({
  wadah, klien, sekarang = Date.now, saatSesiBerakhir, konfirmasi = (t) => globalThis.confirm?.(t) ?? true,
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({ sekarang: sekarang() });

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const p = state.formPo;
    p.supplier = bacaIsian("po-supplier") ?? p.supplier;
    p.tanggal = bacaIsian("po-tanggal") ?? p.tanggal;
    p.barang = bacaIsian("po-barang") ?? p.barang;
    p.jumlah = bacaIsian("po-jumlah") ?? p.jumlah;
    p.harga = bacaIsian("po-harga") ?? p.harga;
    const s = state.formSupplier;
    s.nama = bacaIsian("supplier-nama") ?? s.nama;
    s.kontak = bacaIsian("supplier-kontak") ?? s.kontak;
    s.alamat = bacaIsian("supplier-alamat") ?? s.alamat;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlPoLayar(state);
  }
  function kosongkanIsian(selektor) {
    for (const sel of selektor) {
      const el = akar.querySelector(sel);
      if (el) el.value = "";
    }
  }

  async function jalankan(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    state.sibuk = true;
    state.galat = "";
    state.info = "";
    gambar();
    try {
      await kerja();
    } catch (err) {
      if (!akar.isConnected) return;
      if (err.status === 401) {
        saatSesiBerakhir();
        return;
      }
      state.galat = err.message;
    } finally {
      state.sibuk = false;
      gambar();
    }
  }

  async function muat() {
    const [supplier, po, barang] = await Promise.all([klien.daftarSupplier(), klien.daftarPo(), klien.daftarBarang()]);
    if (!akar.isConnected) return;
    state.supplier = supplier;
    state.po = po;
    state.barang = barang;
  }

  // Muat ulang setelah pencatatan berhasil: kegagalannya tidak boleh menutupi hasil yang sudah tercatat.
  async function muatSetelahCatat() {
    try {
      await muat();
    } catch (err) {
      if (err.status === 401) throw err;
      state.info += " Daftar gagal dimuat ulang: tekan Muat Ulang.";
    }
  }

  function simpanSupplier() {
    simpanIsian();
    const f = state.formSupplier;
    state.galatSupplier = validasiSupplier(f, { supplier: state.supplier ?? [] });
    if (Object.keys(state.galatSupplier).length) return gambar();
    const tanda = tandaSupplier(f);
    if (state.tandaSupplier && state.tandaSupplier !== tanda) {
      state.galat = "Penyimpanan supplier sebelumnya belum dipastikan. Simpan ulang dengan isian yang sama, atau tekan Muat Ulang dan periksa daftar sebelum menyimpan yang baru.";
      return gambar();
    }
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klien.buatSupplier({ kunci: state.kunciSupplier, nama: f.nama, kontak: f.kontak, alamat: f.alamat });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) state.tandaSupplier = tanda;
        else {
          state.kunciSupplier = buatKunci();
          state.tandaSupplier = "";
        }
        await muat().catch(() => {});
        throw new GalatApi(pesanSupplier(err), err.status);
      }
      state.kunciSupplier = buatKunci();
      state.tandaSupplier = "";
      state.galatSupplier = {};
      Object.assign(f, { nama: "", kontak: "", alamat: "" });
      kosongkanIsian(["#supplier-nama", "#supplier-kontak", "#supplier-alamat"]);
      state.info = `Supplier ${hasil.nama} disimpan.`;
      await muatSetelahCatat();
    });
  }

  function simpanPo() {
    simpanIsian();
    const f = state.formPo;
    state.galatPo = validasiPo(f, { supplier: state.supplier ?? [], barang: state.barang ?? [] });
    if (Object.keys(state.galatPo).length) return gambar();
    const tanda = tandaPo(f);
    if (state.tandaPo && state.tandaPo !== tanda) {
      state.galat = "Penyimpanan PO sebelumnya belum dipastikan. Simpan ulang dengan isian yang sama, atau tekan Muat Ulang dan periksa daftar PO sebelum membuat yang baru.";
      return gambar();
    }
    const supplier = state.supplier.find((s) => s.id === f.supplier);
    const barang = state.barang.find((b) => b.id === f.barang);
    const jumlah = f.jumlah.trim();
    const harga = f.harga.trim();
    if (!konfirmasi(`Simpan PO ${Number(jumlah)} ${barang.nama} dari ${supplier.nama}, total ${formatRupiah(Number(jumlah) * Number(harga))}?`)) return gambar();
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klien.buatPo({
          kunci: state.kunciPo, supplierId: supplier.id, tanggal: f.tanggal, produkId: barang.id, jumlah, hargaBeli: harga,
        });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) state.tandaPo = tanda;
        else {
          state.kunciPo = buatKunci();
          state.tandaPo = "";
        }
        await muat().catch(() => {});
        throw new GalatApi(pesanPo(err), err.status);
      }
      state.kunciPo = buatKunci();
      state.tandaPo = "";
      state.galatPo = {};
      Object.assign(f, { barang: "", jumlah: "", harga: "" });
      kosongkanIsian(["#po-barang", "#po-jumlah", "#po-harga"]);
      state.info = `PO ${hasil.nomor} disimpan dengan status menunggu barang.`;
      await muatSetelahCatat();
    });
  }

  function terimaPo(id) {
    const po = state.po?.find((x) => x.id === id);
    if (state.sibuk || !po || po.status !== "menunggu") return;
    const rincian = po.item.map((i) => `${i.jumlah} ${i.nama} @ ${formatRupiah(i.hargaBeli)}`).join(", ");
    if (!konfirmasi(`Terima barang PO ${po.nomor} dari ${po.supplier} (${rincian})? Stok bertambah dan harga beli diperbarui, dan tidak dapat dibatalkan.`)) return;
    jalankan(async () => {
      try {
        await klien.terima(po.id);
      } catch (err) {
        if (err.status === 401) throw err;
        await muat().catch(() => {});
        throw new GalatApi(pesanTerima(err), err.status);
      }
      state.info = `PO ${po.nomor} diterima. Stok dan harga beli diperbarui.`;
      await muatSetelahCatat();
    });
  }

  akar.addEventListener("click", (e) => {
    const t = e.target.closest?.("button[data-tab]");
    if (t && akar.contains(t)) {
      if (!TAB.some((x) => x.id === t.dataset.tab) || t.dataset.tab === state.tab) return;
      state.tab = t.dataset.tab;
      gambar();
      return;
    }
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    if (aksi === "po-terima") terimaPo(id);
    else if (aksi === "po-muat") {
      // Muat ulang yang berhasil berarti pengguna sudah memeriksa daftar: pencatatan baru boleh memakai kunci baru.
      jalankan(async () => {
        await muat();
        state.kunciPo = buatKunci();
        state.tandaPo = "";
        state.kunciSupplier = buatKunci();
        state.tandaSupplier = "";
      });
    }
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.sibuk) return;
    if (e.target.id === "form-po") simpanPo();
    else if (e.target.id === "form-supplier") simpanSupplier();
  });

  jalankan(muat);
  return akar;
}
