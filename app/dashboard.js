import { GalatApi, pemanggilApi } from "./cabang.js";
import {
  deretanStat, esc, formatRupiah, kolom, panel, peringatan, tabel, tombol,
} from "./komponen.js";
import { buatBerkas, FORMAT_EKSPOR, namaBerkas, unduhDiPeramban } from "./ekspor.js";
import { hariIni, msTanggal } from "./riwayat.js";

const bulat = (v) => (v === null || v === "" || v === undefined || typeof v === "boolean" ? null : (Number.isInteger(Number(v)) ? Number(v) : null));

// Omzet, HPP, dan jumlah transaksi tidak negatif; laba kotor = omzet - HPP (boleh negatif bila dijual rugi).
function normalisasiAngka(d) {
  if (!d) return null;
  const omzet = bulat(d.omzet);
  const hpp = bulat(d.hpp);
  const labaKotor = bulat(d.labaKotor);
  const transaksi = bulat(d.transaksi);
  if (omzet === null || hpp === null || labaKotor === null || transaksi === null) return null;
  if (omzet < 0 || hpp < 0 || transaksi < 0 || labaKotor !== omzet - hpp) return null;
  return { omzet, hpp, labaKotor, transaksi };
}

function normalisasiCabang(d) {
  if (!d || d.id === undefined || d.id === null || typeof d.nama !== "string" || !d.nama.trim()) return null;
  const angka = normalisasiAngka(d);
  return angka ? { id: String(d.id), nama: d.nama, ...angka } : null;
}

// Kontrak API (dikerjakan task backend); hanya-baca dan khusus Owner (hak akses ditegakkan server), dengan
// `Authorization: Bearer <token>`. Nilai rupiah bulat.
//   GET /api/dashboard?dari=YYYY-MM-DD&sampai=YYYY-MM-DD&cabang=<id>
//       -> 200 {ringkasan: {omzet, hpp, labaKotor, transaksi}, cabang: [{id, nama, omzet, hpp, labaKotor, transaksi}]}
//       Tanggal adalah tanggal kalender WIB, kedua ujung termasuk; `cabang` dihilangkan untuk semua cabang. `ringkasan`
//       adalah total untuk filter itu dan `cabang` rinciannya (satu entri bila satu cabang dipilih). Cabang tanpa
//       penjualan boleh bernilai 0. `labaKotor` harus sama dengan `omzet - hpp`.
// Satu entri tidak valid menolak seluruh respons: angka keuangan tidak boleh tampil sebagian atau keliru.
export function klienDashboard({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  return {
    async ringkasan({ dari, sampai, cabang = "" }) {
      const query = new URLSearchParams({ dari, sampai });
      if (cabang) query.set("cabang", cabang);
      const data = await panggil("GET", `/api/dashboard?${query}`);
      const ringkasan = normalisasiAngka(data?.ringkasan);
      if (!ringkasan || !Array.isArray(data.cabang)) throw new GalatApi("Respons server tidak valid.", 200);
      const rincian = data.cabang.map((c) => {
        const n = normalisasiCabang(c);
        if (!n) throw new GalatApi("Respons server tidak valid.", 200);
        return n;
      });
      return { ringkasan, cabang: rincian };
    },
  };
}

export function validasiFilter({ dari, sampai }) {
  const galat = {};
  const a = msTanggal(dari);
  const b = msTanggal(sampai);
  if (Number.isNaN(a)) galat.dari = "Tanggal awal wajib diisi dengan tanggal yang valid.";
  if (Number.isNaN(b)) galat.sampai = "Tanggal akhir wajib diisi dengan tanggal yang valid.";
  if (!galat.dari && !galat.sampai && a > b) galat.sampai = "Tanggal akhir tidak boleh sebelum tanggal awal.";
  return galat;
}

// "2025-05-12" -> "12/05/2025"
const tanggalTampil = (v) => v.split("-").reverse().join("/");

const KOLOM = [
  { kunci: "nama", judul: "Cabang" },
  { kunci: "omzet", judul: "Omzet" },
  { kunci: "hpp", judul: "HPP" },
  { kunci: "labaKotor", judul: "Laba Kotor" },
  { kunci: "transaksi", judul: "Transaksi" },
];

// state: {data: null|{ringkasan, cabang}, terapan: {dari, sampai, cabang, namaCabang} (filter yang sedang tampil),
//         form: {dari, sampai, cabang}, opsiCabang: [{id, nama, aktif}], galatCabang, galatForm, galat, sibuk}
// Id kolom tidak boleh bentrok dengan formulir login.
export function htmlDashboard(state) {
  const {
    data, form, terapan, opsiCabang = [], galatCabang = "", galatForm = {}, galat = "", sibuk = false,
  } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (galatCabang) blok.push(peringatan({ judul: "Daftar cabang", teks: `${galatCabang} Hanya "Semua cabang" yang tersedia di filter.` }));

  if (data) {
    const { ringkasan } = data;
    blok.push(deretanStat([
      { nilai: formatRupiah(ringkasan.omzet), label: "Omzet" },
      { nilai: formatRupiah(ringkasan.hpp), label: "HPP" },
      { nilai: formatRupiah(ringkasan.labaKotor), label: "Laba kotor" },
      { nilai: ringkasan.transaksi, label: "Transaksi" },
    ]));
  }

  const opsi = [
    { nilai: "", teks: "Semua cabang" },
    ...opsiCabang.map((c) => ({ nilai: c.id, teks: c.aktif ? c.nama : `${c.nama} (nonaktif)` })),
  ];
  blok.push(panel({
    judul: "Filter Laporan",
    isi: `<form id="form-dashboard" novalidate><div class="fields">${
      kolom({ id: "dashboard-cabang", label: "Cabang", opsi, nilai: form.cabang })
    }${
      kolom({ id: "dashboard-dari", label: "Dari tanggal", tipe: "date", nilai: form.dari, galat: galatForm.dari })
    }${
      kolom({ id: "dashboard-sampai", label: "Sampai tanggal", tipe: "date", nilai: form.sampai, galat: galatForm.sampai })
    }</div><div class="actions">${tombol({ teks: "Tampilkan", varian: "primary", tipe: "submit", disabled: sibuk })}</div></form>`,
  }));

  if (!data) {
    blok.push(panel({ isi: peringatan({ teks: sibuk ? "Memuat dashboard…" : "Dashboard belum dimuat. Tekan Tampilkan untuk mencoba lagi." }) }));
    return blok.join("");
  }
  // Keterangan memakai filter yang benar-benar dimuat, bukan isian formulir yang mungkin sudah diubah.
  const keterangan = `<p class="muted">${
    esc(`${terapan.cabang ? terapan.namaCabang : "Semua cabang"} · ${tanggalTampil(terapan.dari)} – ${tanggalTampil(terapan.sampai)}`)
  }</p>`;
  const baris = data.cabang.map((c) => ({
    nama: c.nama,
    omzet: formatRupiah(c.omzet),
    hpp: formatRupiah(c.hpp),
    labaKotor: formatRupiah(c.labaKotor),
    transaksi: c.transaksi,
  }));
  blok.push(panel({
    judul: "Laporan per Cabang",
    isi: keterangan + tabel({ kolom: KOLOM, baris, kosong: "Tidak ada data cabang pada filter ini." }),
  }));
  // Ekspor memakai data yang sedang tampil (filter yang dimuat), bukan isian formulir.
  blok.push(`<div class="actions">${Object.entries(FORMAT_EKSPOR).map(([format, { teks }]) => tombol({
    teks, varian: format === "xlsx" ? "primary" : "", disabled: sibuk, data: { aksi: "ekspor", format },
  })).join("")}</div>`);
  return blok.join("");
}

export function stateAwal({ sekarang = Date.now() } = {}) {
  const hari = hariIni(sekarang);
  const form = { dari: `${hari.slice(0, 8)}01`, sampai: hari, cabang: "" };
  return {
    data: null, terapan: { ...form, namaCabang: "" }, form: { ...form }, opsiCabang: [], galatCabang: "", galatForm: {}, galat: "", sibuk: false,
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
// `klienCabang` hanya mengisi pilihan cabang; kegagalannya tidak menghalangi dashboard semua cabang.
// `unduh({nama, isi, mime})` menyimpan berkas ekspor; bawaannya unduhan peramban.
export function pasangLayarDashboard({
  wadah, klien, klienCabang, sekarang = Date.now, saatSesiBerakhir, unduh = (berkas) => unduhDiPeramban(wadah.ownerDocument, berkas),
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({ sekarang: sekarang() });
  let dimuatCabang = false;

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const f = state.form;
    f.cabang = bacaIsian("dashboard-cabang") ?? f.cabang;
    f.dari = bacaIsian("dashboard-dari") ?? f.dari;
    f.sampai = bacaIsian("dashboard-sampai") ?? f.sampai;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlDashboard(state);
  }

  async function jalankan(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    state.sibuk = true;
    state.galat = "";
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

  async function muatCabang() {
    if (dimuatCabang) return;
    try {
      const daftar = await klienCabang.daftarCabang();
      if (!akar.isConnected) return;
      state.opsiCabang = daftar;
      state.galatCabang = "";
      dimuatCabang = true;
    } catch (err) {
      if (err.status === 401) throw err;
      state.galatCabang = `Daftar cabang gagal dimuat: ${err.message}`;
    }
  }

  async function muat() {
    await muatCabang();
    if (!akar.isConnected) return;
    // Cabang yang tidak ada di daftar (mis. daftar gagal dimuat) dikembalikan ke semua cabang.
    const cabang = state.opsiCabang.find((c) => c.id === state.form.cabang);
    const filter = { dari: state.form.dari, sampai: state.form.sampai, cabang: cabang?.id ?? "" };
    const data = await klien.ringkasan(filter);
    if (!akar.isConnected) return;
    state.data = data;
    state.terapan = { ...filter, namaCabang: cabang?.nama ?? "" };
    state.form.cabang = filter.cabang;
  }

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi='ekspor']");
    const format = el?.dataset.format;
    if (!el || !akar.contains(el) || !Object.hasOwn(FORMAT_EKSPOR, format) || state.sibuk || !state.data) return;
    try {
      unduh({ nama: namaBerkas(state.terapan, format), isi: buatBerkas(format, state.data), mime: FORMAT_EKSPOR[format].mime });
    } catch {
      state.galat = "Berkas gagal dibuat. Coba lagi.";
      gambar();
    }
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id !== "form-dashboard" || state.sibuk) return;
    simpanIsian();
    state.galatForm = validasiFilter(state.form);
    if (Object.keys(state.galatForm).length) return gambar();
    jalankan(muat);
  });

  jalankan(muat);
  return akar;
}
