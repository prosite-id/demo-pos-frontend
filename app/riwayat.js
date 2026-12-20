import { adalahMetode, METODE } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, peringatan, tombol } from "./komponen.js";
import { MAKS_QTY } from "./tahan.js";
import {
  UKURAN_AWAL, adalahUkuran, cetakStruk, formatTanggalJam, panelStruk, susunStruk,
} from "./struk.js";

export const MAKS_HARI = 31;
const WIB_MS = 7 * 3600 * 1000;
const HARI_MS = 24 * 3600 * 1000;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const NAMA_METODE = Object.fromEntries(METODE.map((m) => [m.id, m.judul]));

// "2025-05-12" (tanggal kalender WIB) -> ms UTC tengah malam, atau NaN bila bukan tanggal nyata.
export function msTanggal(nilai) {
  const v = String(nilai ?? "").trim();
  if (!POLA_TANGGAL.test(v)) return NaN;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? NaN : d.getTime();
}

// Tanggal hari ini menurut WIB, format "YYYY-MM-DD".
export function hariIni(sekarangMs = Date.now()) {
  return new Date(sekarangMs + WIB_MS).toISOString().slice(0, 10);
}

export function validasiFilter({ dari, sampai }) {
  const galat = {};
  const a = msTanggal(dari);
  const b = msTanggal(sampai);
  if (Number.isNaN(a)) galat.dari = "Tanggal awal wajib diisi dengan tanggal yang valid.";
  if (Number.isNaN(b)) galat.sampai = "Tanggal akhir wajib diisi dengan tanggal yang valid.";
  if (!galat.dari && !galat.sampai) {
    if (a > b) galat.sampai = "Tanggal akhir tidak boleh sebelum tanggal awal.";
    else if ((b - a) / HARI_MS + 1 > MAKS_HARI) galat.sampai = `Rentang tanggal maksimal ${MAKS_HARI} hari.`;
  }
  return galat;
}

function normalisasiItem(item) {
  if (!item || typeof item.nama !== "string") return null;
  const harga = item.harga === null || item.harga === "" ? NaN : Number(item.harga);
  const qty = Number(item.qty);
  if (!Number.isFinite(harga) || harga <= 0 || !Number.isInteger(qty) || qty < 1 || qty > MAKS_QTY) return null;
  return { nama: item.nama, harga, qty };
}

function normalisasi(data) {
  if (!data || data.id === undefined || data.id === null || !adalahMetode(data.metode) || !Array.isArray(data.item)) return null;
  const nomor = typeof data.nomor === "string" ? data.nomor.trim() : "";
  const total = Number(data.total);
  const nominal = Number(data.nominal);
  const kembalian = data.kembalian === undefined || data.kembalian === null ? Math.max(0, nominal - total) : Number(data.kembalian);
  if (!nomor || !(total > 0) || !Number.isFinite(nominal) || !Number.isFinite(kembalian) || kembalian < 0) return null;
  if (typeof data.dibayarPada !== "string" || Number.isNaN(Date.parse(data.dibayarPada))) return null;
  const item = data.item.map(normalisasiItem);
  if (!item.length || item.includes(null)) return null;
  return {
    id: String(data.id),
    nomor,
    total,
    nominal,
    kembalian,
    metode: data.metode,
    referensi: typeof data.referensi === "string" ? data.referensi : "",
    dibayarPada: data.dibayarPada,
    kasir: typeof data.kasir === "string" ? data.kasir : "",
    cabang: typeof data.cabang === "string" ? data.cabang : "",
    item,
  };
}

// Kontrak API (dikerjakan task backend); hanya-baca. Server yang menegakkan hak akses dan
// cakupan data (Kasir: transaksinya sendiri; Kepala Toko/Owner: sesuai cabangnya). Semua
// permintaan membawa `Authorization: Bearer <token>`. Harga rupiah bulat.
//   GET /api/transaksi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD&metode=tunai|qris|transfer
//       -> 200 [{id, nomor, dibayarPada (ISO), kasir?, cabang?, metode, total, nominal, kembalian,
//                referensi?, item: [{nama, harga, qty}]}]
//       Tanggal adalah tanggal kalender WIB, kedua ujung termasuk; `metode` dihilangkan untuk semua metode.
// Satu entri tidak valid membuat seluruh daftar ditolak: transaksi tidak boleh hilang diam-diam dari riwayat.
export function klienRiwayat({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  return {
    async daftar({ dari, sampai, metode = "" }) {
      const query = new URLSearchParams({ dari, sampai });
      if (metode) query.set("metode", metode);
      const data = await panggil("GET", `/api/transaksi?${query}`);
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      const daftar = data.map((d) => {
        const t = normalisasi(d);
        if (!t) throw new GalatApi("Respons server tidak valid.", 200);
        return t;
      });
      return daftar.sort((a, b) => Date.parse(b.dibayarPada) - Date.parse(a.dibayarPada));
    },
  };
}

export const filterNomor = (daftar, cari) => {
  const kata = String(cari ?? "").trim().toLowerCase();
  return kata ? daftar.filter((t) => t.nomor.toLowerCase().includes(kata)) : daftar;
};

const rakitStruk = (state) => {
  const t = state.daftar?.find((x) => x.id === state.terpilih);
  if (!t) return null;
  const profil = { cabang: t.cabang || state.cabang, kasir: t.kasir };
  return { ukuran: state.ukuran, teks: susunStruk({ profil, hasil: t, item: t.item, ukuran: state.ukuran }) };
};

function tabelRiwayat(daftar, terpilih) {
  const judul = ["No. Transaksi", "Waktu", "Kasir", "Metode", "Total", "Aksi"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((t) => {
      const sel = [
        esc(t.nomor),
        esc(formatTanggalJam(t.dibayarPada)),
        esc(t.kasir || "–"),
        esc(NAMA_METODE[t.metode]),
        esc(formatRupiah(t.total)),
        t.id === terpilih
          ? "Dilihat"
          : tombol({ teks: "Lihat", varian: "kecil", label: `Lihat ${t.nomor}`, data: { aksi: "riwayat-lihat", id: t.id } }),
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Tidak ada transaksi pada filter ini.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

function panelDetail(t, struk) {
  const baris = (label, nilai) => `<li><span>${esc(label)}</span><b>${esc(nilai)}</b></li>`;
  const rincian = [
    baris("No. transaksi", t.nomor),
    baris("Waktu", formatTanggalJam(t.dibayarPada)),
    baris("Kasir", t.kasir || "–"),
    baris("Metode", NAMA_METODE[t.metode]),
    baris("Total", formatRupiah(t.total)),
    baris("Nominal bayar", formatRupiah(t.nominal)),
    t.metode === "tunai" ? baris("Kembalian", formatRupiah(t.kembalian)) : "",
    t.referensi ? baris("No. referensi EDC", t.referensi) : "",
  ].join("");
  const item = t.item.map((i) => `<li><span>${esc(i.nama)}<br><span class="muted">${esc(i.qty)} x ${esc(formatRupiah(i.harga))}</span></span><b>${esc(formatRupiah(i.harga * i.qty))}</b></li>`).join("");
  return panel({
    judul: `Detail ${t.nomor}`,
    isi: `<ul class="list">${rincian}</ul><h4>Barang</h4><ul class="list">${item}</ul><div class="actions">${
      tombol({ teks: "Tutup Detail", data: { aksi: "riwayat-tutup" } })
    }</div>`,
  }) + panelStruk(struk);
}

// state: {daftar: null|[transaksi], terapan: filter yang sedang tampil, form: {dari, sampai, metode, cari},
//         galatForm, galat, info, sibuk, terpilih: id|null, ukuran, cabang}
// Id kolom tidak boleh bentrok dengan formulir login.
export function htmlRiwayat(state) {
  const { daftar, form, galatForm = {}, galat = "", info = "", sibuk = false, terpilih = null, terapan } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (info) blok.push(peringatan({ teks: info }));

  const opsiMetode = [{ nilai: "", teks: "Semua metode" }, ...METODE.map((m) => ({ nilai: m.id, teks: m.judul }))];
  blok.push(panel({
    judul: "Filter Transaksi",
    isi: `<form id="form-riwayat" novalidate><div class="fields">${
      kolom({ id: "riwayat-dari", label: "Dari tanggal", tipe: "date", nilai: form.dari, galat: galatForm.dari })
    }${
      kolom({ id: "riwayat-sampai", label: "Sampai tanggal", tipe: "date", nilai: form.sampai, galat: galatForm.sampai })
    }${
      kolom({ id: "riwayat-metode", label: "Metode bayar", opsi: opsiMetode, nilai: form.metode })
    }${
      kolom({ id: "riwayat-cari", label: "No. transaksi", nilai: form.cari })
    }</div><div class="actions">${tombol({ teks: "Tampilkan", varian: "primary", tipe: "submit", disabled: sibuk })}</div></form>`,
  }));

  if (!daftar) {
    blok.push(panel({ isi: peringatan({ teks: sibuk ? "Memuat riwayat transaksi…" : "Riwayat belum dimuat. Tekan Tampilkan untuk mencoba lagi." }) }));
    return blok.join("");
  }
  const tampil = filterNomor(daftar, terapan.cari);
  blok.push(deretanStat([
    { nilai: tampil.length, label: "Transaksi" },
    { nilai: formatRupiah(tampil.reduce((s, t) => s + t.total, 0)), label: "Total penjualan" },
  ]));
  blok.push(panel({ judul: "Riwayat Transaksi", isi: tabelRiwayat(tampil, terpilih) }));
  const struk = rakitStruk(state);
  if (struk) blok.push(panelDetail(daftar.find((t) => t.id === terpilih), struk));
  return blok.join("");
}

export function stateAwal({ cabang = "", sekarang = Date.now() } = {}) {
  const hari = hariIni(sekarang);
  const form = { dari: hari, sampai: hari, metode: "", cari: "" };
  return {
    daftar: null, terapan: form, form: { ...form }, galatForm: {}, galat: "", info: "", sibuk: false, terpilih: null, ukuran: UKURAN_AWAL, cabang,
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
// `profil` ({cabang}) melengkapi kepala struk untuk transaksi yang tidak membawa nama cabang.
export function pasangLayarRiwayat({ wadah, klien, profil = {}, cetak = cetakStruk, sekarang = Date.now, saatSesiBerakhir }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({ cabang: profil.cabang ?? "", sekarang: sekarang() });

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const f = state.form;
    f.dari = bacaIsian("riwayat-dari") ?? f.dari;
    f.sampai = bacaIsian("riwayat-sampai") ?? f.sampai;
    f.metode = bacaIsian("riwayat-metode") ?? f.metode;
    f.cari = bacaIsian("riwayat-cari") ?? f.cari;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlRiwayat(state);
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
    const filter = { ...state.form, metode: adalahMetode(state.form.metode) ? state.form.metode : "", cari: state.form.cari.trim() };
    const daftar = await klien.daftar(filter);
    if (!akar.isConnected) return;
    state.daftar = daftar;
    state.terapan = filter;
    if (!daftar.some((t) => t.id === state.terpilih)) state.terpilih = null;
  }

  // Cetak hanya memakai data transaksi yang sudah ada di layar; tidak menghubungi server dan boleh diulang.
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
    gambar();
  }

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    if (aksi === "riwayat-lihat") {
      state.terpilih = id;
      state.info = "";
      gambar();
    } else if (aksi === "riwayat-tutup") {
      state.terpilih = null;
      state.info = "";
      gambar();
    } else if (aksi === "struk-cetak") {
      cetakUlang();
    }
  });

  akar.addEventListener("change", (e) => {
    if (e.target.id !== "struk-ukuran" || !adalahUkuran(e.target.value)) return;
    state.ukuran = e.target.value;
    state.info = "";
    gambar();
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id !== "form-riwayat" || state.sibuk) return;
    simpanIsian();
    state.galatForm = validasiFilter(state.form);
    if (Object.keys(state.galatForm).length) return gambar();
    jalankan(muat);
  });

  jalankan(muat);
  return akar;
}
