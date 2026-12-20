import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, kolom, panel, peringatan, tab, tabel, tombol } from "./komponen.js";
import { hariIni, validasiFilter } from "./riwayat.js";
import { formatTanggalJam } from "./struk.js";

export const JENIS_MUTASI = Object.freeze({
  masuk: "Stok masuk",
  penjualan: "Penjualan",
  void_refund: "Void/Refund",
  opname: "Opname",
  transfer_masuk: "Transfer masuk",
  transfer_keluar: "Transfer keluar",
});

const TAB = [{ id: "stok", judul: "Stok Cabang" }, { id: "mutasi", judul: "Riwayat Mutasi" }];

export const adalahJenis = (nilai) => Object.hasOwn(JENIS_MUTASI, nilai);
export const dibawahMinimum = (s) => s.stok < s.stokMin;

const bulat = (v) => (v === null || v === "" || v === undefined ? null : (Number.isInteger(Number(v)) ? Number(v) : null));

function normalisasiStok(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string") return null;
  if (item.barcode === undefined || item.barcode === null) return null;
  const stok = bulat(item.stok);
  const stokMin = bulat(item.stokMin);
  if (stok === null || stokMin === null || stokMin < 0) return null;
  return { id: String(item.id), barcode: String(item.barcode), nama: item.nama, stok, stokMin };
}

function normalisasiMutasi(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string") return null;
  if (item.barcode === undefined || item.barcode === null || !adalahJenis(item.jenis)) return null;
  if (typeof item.waktu !== "string" || Number.isNaN(Date.parse(item.waktu))) return null;
  const jumlah = bulat(item.jumlah);
  const stokSetelah = bulat(item.stokSetelah);
  if (jumlah === null || stokSetelah === null) return null;
  return {
    id: String(item.id),
    waktu: item.waktu,
    barcode: String(item.barcode),
    nama: item.nama,
    jenis: item.jenis,
    jumlah,
    stokSetelah,
    keterangan: typeof item.keterangan === "string" ? item.keterangan : "",
    oleh: typeof item.oleh === "string" ? item.oleh : "",
  };
}

// Kontrak API (dikerjakan task backend); hanya-baca. Server yang menegakkan hak akses (Kepala Toko)
// dan membatasi data ke cabang sesi. Semua permintaan membawa `Authorization: Bearer <token>`.
//   GET /api/stok -> 200 [{id, barcode, nama, stok, stokMin}]
//   GET /api/stok/mutasi?dari=YYYY-MM-DD&sampai=YYYY-MM-DD&jenis=masuk|penjualan|void_refund|opname|transfer_masuk|transfer_keluar
//       -> 200 [{id, waktu (ISO), barcode, nama, jenis, jumlah (bulat bertanda: + masuk, - keluar),
//                stokSetelah, keterangan?, oleh?}]
//       Tanggal adalah tanggal kalender WIB, kedua ujung termasuk; `jenis` dihilangkan untuk semua jenis.
// Satu entri tidak valid membuat seluruh daftar ditolak: stok dan mutasi tidak boleh hilang diam-diam.
export function klienStok({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  async function daftar(path, normalisasi) {
    const data = await panggil("GET", path);
    if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
    return data.map((d) => {
      const n = normalisasi(d);
      if (!n) throw new GalatApi("Respons server tidak valid.", 200);
      return n;
    });
  }

  return {
    async daftarStok() {
      const hasil = await daftar("/api/stok", normalisasiStok);
      return hasil.sort((a, b) => Number(dibawahMinimum(b)) - Number(dibawahMinimum(a)) || a.nama.localeCompare(b.nama, "id"));
    },
    async daftarMutasi({ dari, sampai, jenis = "" }) {
      const query = new URLSearchParams({ dari, sampai });
      if (jenis) query.set("jenis", jenis);
      const hasil = await daftar(`/api/stok/mutasi?${query}`, normalisasiMutasi);
      return hasil.sort((a, b) => Date.parse(b.waktu) - Date.parse(a.waktu));
    },
  };
}

export const filterBarang = (daftar, cari) => {
  const kata = String(cari ?? "").trim().toLowerCase();
  return kata ? daftar.filter((x) => x.nama.toLowerCase().includes(kata) || x.barcode.toLowerCase().includes(kata)) : daftar;
};

const tandaJumlah = (n) => (n > 0 ? `+${n}` : String(n));

function panelStok(daftar, cabang) {
  const baris = daftar.map((s) => ({
    barcode: s.barcode, nama: s.nama, stok: s.stok, stokMin: s.stokMin, status: dibawahMinimum(s) ? "Di bawah minimum" : "Aman",
  }));
  return panel({
    judul: cabang ? `Stok ${cabang}` : "Stok Cabang",
    isi: tabel({
      kolom: [
        { kunci: "barcode", judul: "Barcode" }, { kunci: "nama", judul: "Barang" }, { kunci: "stok", judul: "Stok" },
        { kunci: "stokMin", judul: "Minimum" }, { kunci: "status", judul: "Status" },
      ],
      baris,
      kosong: "Belum ada data stok.",
    }),
  });
}

function htmlStok(state) {
  const { stok, cabang, sibuk } = state;
  if (!stok) return panel({ isi: peringatan({ teks: sibuk ? "Memuat stok…" : "Stok belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }) })
    + `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "stok-muat" }, disabled: sibuk })}</div>`;
  const kurang = stok.filter(dibawahMinimum);
  const blok = [deretanStat([
    { nilai: stok.length, label: "Barang" },
    { nilai: kurang.length, label: "Di bawah minimum" },
  ])];
  if (kurang.length) {
    blok.push(peringatan({
      judul: "Stok di bawah minimum",
      teks: `${kurang.length} barang${cabang ? ` di ${cabang}` : ""} perlu segera diisi ulang: ${kurang.map((s) => s.nama).join(", ")}.`,
    }));
  }
  blok.push(panelStok(stok, cabang));
  blok.push(`<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "stok-muat" }, disabled: sibuk })}</div>`);
  return blok.join("");
}

function htmlMutasi(state) {
  const { mutasi, form, galatForm = {}, sibuk, terapan } = state;
  const opsiJenis = [{ nilai: "", teks: "Semua jenis" }, ...Object.entries(JENIS_MUTASI).map(([nilai, teks]) => ({ nilai, teks }))];
  const blok = [panel({
    judul: "Filter Mutasi",
    isi: `<form id="form-mutasi" novalidate><div class="fields">${
      kolom({ id: "mutasi-dari", label: "Dari tanggal", tipe: "date", nilai: form.dari, galat: galatForm.dari })
    }${
      kolom({ id: "mutasi-sampai", label: "Sampai tanggal", tipe: "date", nilai: form.sampai, galat: galatForm.sampai })
    }${
      kolom({ id: "mutasi-jenis", label: "Jenis mutasi", opsi: opsiJenis, nilai: form.jenis })
    }${
      kolom({ id: "mutasi-cari", label: "Barang / barcode", nilai: form.cari })
    }</div><div class="actions">${tombol({ teks: "Tampilkan", varian: "primary", tipe: "submit", disabled: sibuk })}</div></form>`,
  })];
  if (!mutasi) {
    blok.push(panel({ isi: peringatan({ teks: sibuk ? "Memuat riwayat mutasi…" : "Riwayat mutasi belum dimuat. Tekan Tampilkan untuk mencoba lagi." }) }));
    return blok.join("");
  }
  const tampil = filterBarang(mutasi, terapan.cari);
  blok.push(deretanStat([{ nilai: tampil.length, label: "Mutasi" }]));
  blok.push(panel({
    judul: "Riwayat Mutasi Stok",
    isi: tabel({
      kolom: [
        { kunci: "waktu", judul: "Waktu" }, { kunci: "nama", judul: "Barang" }, { kunci: "jenis", judul: "Jenis" },
        { kunci: "jumlah", judul: "Jumlah" }, { kunci: "stokSetelah", judul: "Stok Akhir" }, { kunci: "keterangan", judul: "Keterangan" },
      ],
      baris: tampil.map((m) => ({
        waktu: formatTanggalJam(m.waktu),
        nama: m.nama,
        jenis: JENIS_MUTASI[m.jenis],
        jumlah: tandaJumlah(m.jumlah),
        stokSetelah: m.stokSetelah,
        keterangan: [m.keterangan, m.oleh && `oleh ${m.oleh}`].filter(Boolean).join(" · ") || "–",
      })),
      kosong: "Tidak ada mutasi pada filter ini.",
    }),
  }));
  return blok.join("");
}

// state: {tab, stok: null|[], mutasi: null|[], cabang, galat, sibuk, form: {dari, sampai, jenis, cari},
//         terapan: filter mutasi yang sedang tampil, galatForm}
// Id kolom tidak boleh bentrok dengan formulir login.
export function htmlStokLayar(state) {
  const blok = [tab({ item: TAB, aktif: state.tab })];
  if (state.galat) blok.push(peringatan({ judul: "Gagal", teks: state.galat }));
  blok.push(state.tab === "mutasi" ? htmlMutasi(state) : htmlStok(state));
  return blok.join("");
}

export function stateAwal({ cabang = "", sekarang = Date.now() } = {}) {
  const hari = hariIni(sekarang);
  const form = { dari: hari, sampai: hari, jenis: "", cari: "" };
  return {
    tab: "stok", stok: null, mutasi: null, cabang, galat: "", sibuk: false, form, terapan: { ...form }, galatForm: {},
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
// `profil` ({cabang}) hanya untuk judul dan peringatan.
export function pasangLayarStok({ wadah, klien, profil = {}, sekarang = Date.now, saatSesiBerakhir }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({ cabang: profil.cabang ?? "", sekarang: sekarang() });

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const f = state.form;
    f.dari = bacaIsian("mutasi-dari") ?? f.dari;
    f.sampai = bacaIsian("mutasi-sampai") ?? f.sampai;
    f.jenis = bacaIsian("mutasi-jenis") ?? f.jenis;
    f.cari = bacaIsian("mutasi-cari") ?? f.cari;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlStokLayar(state);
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

  async function muatStok() {
    const stok = await klien.daftarStok();
    if (akar.isConnected) state.stok = stok;
  }
  async function muatMutasi() {
    const filter = { ...state.form, jenis: adalahJenis(state.form.jenis) ? state.form.jenis : "", cari: state.form.cari.trim() };
    const mutasi = await klien.daftarMutasi(filter);
    if (!akar.isConnected) return;
    state.mutasi = mutasi;
    state.terapan = filter;
  }

  akar.addEventListener("click", (e) => {
    const t = e.target.closest?.("button[data-tab]");
    if (t && akar.contains(t)) {
      if (!TAB.some((x) => x.id === t.dataset.tab) || t.dataset.tab === state.tab) return;
      state.tab = t.dataset.tab;
      gambar();
      if (state.tab === "mutasi" && !state.mutasi) jalankan(muatMutasi);
      return;
    }
    const el = e.target.closest?.("button[data-aksi]");
    if (el && akar.contains(el) && el.dataset.aksi === "stok-muat") jalankan(muatStok);
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id !== "form-mutasi" || state.sibuk) return;
    simpanIsian();
    state.galatForm = validasiFilter(state.form);
    if (Object.keys(state.galatForm).length) return gambar();
    jalankan(muatMutasi);
  });

  jalankan(muatStok);
  return akar;
}
