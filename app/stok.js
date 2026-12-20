import { buatKunci } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, kolom, panel, peringatan, tab, tabel, tombol } from "./komponen.js";
import {
  htmlMasuk, htmlOpname, idFisik, itemOpname, pesanMasuk, pesanOpname, pilihId, stateMasukAwal, stateOpnameAwal,
  tandaMasuk, tandaOpname, validasiMasuk, validasiOpname,
} from "./penyesuaian.js";
import { hariIni, validasiFilter } from "./riwayat.js";
import { formatTanggalJam } from "./struk.js";
import {
  htmlTransfer, pesanKirim, pesanTerima, stateTransferAwal, tandaKirim, tidakPasti, validasiKirim,
} from "./transfer.js";

export const JENIS_MUTASI = Object.freeze({
  masuk: "Stok masuk",
  penjualan: "Penjualan",
  void_refund: "Void/Refund",
  opname: "Opname",
  transfer_masuk: "Transfer masuk",
  transfer_keluar: "Transfer keluar",
});

const TAB_STOK = { id: "stok", judul: "Stok Cabang" };
const TAB_PENYESUAIAN = [{ id: "masuk", judul: "Stok Masuk" }, { id: "opname", judul: "Stok Opname" }];
const TAB_MUTASI = { id: "mutasi", judul: "Riwayat Mutasi" };
const TAB_TRANSFER = { id: "transfer", judul: "Transfer Stok" };
const daftarTab = (state) => [
  TAB_STOK,
  ...(state.penyesuaianAktif ? TAB_PENYESUAIAN : []),
  TAB_MUTASI,
  ...(state.transferAktif ? [TAB_TRANSFER] : []),
];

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

// state: {tab, stok: null|[], mutasi: null|[], cabang, galat, info, sibuk, form: {dari, sampai, jenis, cari},
//         terapan: filter mutasi yang sedang tampil, galatForm,
//         transferAktif: tab Transfer Stok tersedia, transfer: stateTransferAwal() (lihat transfer.js),
//         penyesuaianAktif: tab Stok Masuk dan Stok Opname tersedia, masuk: stateMasukAwal(), opname: stateOpnameAwal()
//         (lihat penyesuaian.js)}
// Id kolom tidak boleh bentrok dengan formulir login.
export function htmlStokLayar(state) {
  const blok = [tab({ item: daftarTab(state), aktif: state.tab })];
  if (state.galat) blok.push(peringatan({ judul: "Gagal", teks: state.galat }));
  if (state.info) blok.push(peringatan({ teks: state.info }));
  if (state.tab === "mutasi") blok.push(htmlMutasi(state));
  else if (state.tab === "transfer" && state.transferAktif) blok.push(htmlTransfer(state));
  else if (state.tab === "masuk" && state.penyesuaianAktif) blok.push(htmlMasuk(state));
  else if (state.tab === "opname" && state.penyesuaianAktif) blok.push(htmlOpname(state));
  else blok.push(htmlStok(state));
  return blok.join("");
}

export function stateAwal({ cabang = "", sekarang = Date.now(), transferAktif = false, penyesuaianAktif = false } = {}) {
  const hari = hariIni(sekarang);
  const form = { dari: hari, sampai: hari, jenis: "", cari: "" };
  return {
    tab: "stok", stok: null, mutasi: null, cabang, galat: "", info: "", sibuk: false, form, terapan: { ...form }, galatForm: {},
    transferAktif, transfer: stateTransferAwal(),
    penyesuaianAktif, masuk: stateMasukAwal(), opname: stateOpnameAwal(),
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
// `profil` ({cabang}) hanya untuk judul dan peringatan. `klienTransfer` (opsional, dari transfer.js)
// mengaktifkan tab Transfer Stok; kirim dan terima meminta `konfirmasi` karena mengubah stok.
// `klienPenyesuaian` (opsional, dari penyesuaian.js) mengaktifkan tab Stok Masuk dan Stok Opname; mencatatnya
// juga meminta `konfirmasi`.
export function pasangLayarStok({
  wadah, klien, klienTransfer, klienPenyesuaian, profil = {}, sekarang = Date.now, saatSesiBerakhir,
  konfirmasi = (t) => globalThis.confirm?.(t) ?? true,
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({
    cabang: profil.cabang ?? "", sekarang: sekarang(), transferAktif: Boolean(klienTransfer), penyesuaianAktif: Boolean(klienPenyesuaian),
  });

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  const bacaIsianBarang = (idBarang) => akar.querySelector(pilihId(idFisik(idBarang)))?.value;
  function kosongkanIsian(selektor) {
    for (const sel of selektor) {
      const el = akar.querySelector(sel);
      if (el) el.value = "";
    }
  }
  function simpanIsian() {
    const f = state.form;
    f.dari = bacaIsian("mutasi-dari") ?? f.dari;
    f.sampai = bacaIsian("mutasi-sampai") ?? f.sampai;
    f.jenis = bacaIsian("mutasi-jenis") ?? f.jenis;
    f.cari = bacaIsian("mutasi-cari") ?? f.cari;
    const t = state.transfer.form;
    t.tujuan = bacaIsian("transfer-tujuan") ?? t.tujuan;
    t.barang = bacaIsian("transfer-barang") ?? t.barang;
    t.jumlah = bacaIsian("transfer-jumlah") ?? t.jumlah;
    const m = state.masuk.form;
    m.barang = bacaIsian("masuk-barang") ?? m.barang;
    m.jumlah = bacaIsian("masuk-jumlah") ?? m.jumlah;
    m.keterangan = bacaIsian("masuk-keterangan") ?? m.keterangan;
    const o = state.opname;
    o.catatan = bacaIsian("opname-catatan") ?? o.catatan;
    for (const s of state.stok ?? []) {
      const nilai = bacaIsianBarang(s.id);
      if (nilai !== undefined) o.fisik[s.id] = nilai;
    }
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

  // Stok dimuat ulang bersama daftar transfer: kirim/terima mengubah stok, dan stok jadi pilihan barang.
  async function muatTransfer() {
    const [daftar, tujuan, stok] = await Promise.all([klienTransfer.daftar(), klienTransfer.daftarTujuan(), klien.daftarStok()]);
    if (!akar.isConnected) return;
    state.transfer.daftar = daftar;
    state.transfer.tujuan = tujuan;
    state.stok = stok;
  }

  // Satu `kunci` dipakai untuk semua percobaan kirim dengan isian yang sama, agar server tidak mencatat ganda.
  function kirimTransfer() {
    const tr = state.transfer;
    simpanIsian();
    tr.galatForm = validasiKirim(tr.form, { stok: state.stok ?? [], tujuanTersedia: tr.tujuan ?? [] });
    if (Object.keys(tr.galatForm).length) return gambar();
    const tanda = tandaKirim(tr.form);
    if (tr.tanda && tr.tanda !== tanda) {
      state.galat = "Pengiriman sebelumnya belum dipastikan. Kirim ulang dengan isian yang sama, atau tekan Muat Ulang dan periksa daftar transfer sebelum mengirim yang baru.";
      return gambar();
    }
    const barang = state.stok.find((s) => s.id === tr.form.barang);
    const tujuan = tr.tujuan.find((t) => t.id === tr.form.tujuan);
    const jumlah = tr.form.jumlah.trim();
    if (!konfirmasi(`Kirim ${Number(jumlah)} ${barang.nama} ke ${tujuan.nama}? Stok ${state.cabang || "cabang ini"} langsung berkurang.`)) return gambar();
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klienTransfer.kirim({ kunci: tr.kunci, tujuanId: tujuan.id, produkId: barang.id, jumlah });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) tr.tanda = tanda;
        else tr.kunci = buatKunci();
        await muatTransfer().catch(() => {});
        throw new GalatApi(pesanKirim(err), err.status);
      }
      tr.kunci = buatKunci();
      tr.tanda = "";
      tr.galatForm = {};
      tr.form.barang = "";
      tr.form.jumlah = "";
      for (const id of ["transfer-barang", "transfer-jumlah"]) {
        const el = akar.querySelector(`#${id}`);
        if (el) el.value = "";
      }
      state.mutasi = null;
      state.info = `Transfer ${hasil.nomor} dikirim ke ${tujuan.nama}.`;
      await muatTransfer();
    });
  }

  // Kunci berlaku seperti pada transfer: isian yang sama memakai kunci yang sama sampai hasilnya pasti.
  const PESAN_BELUM_PASTI = (apa) => `${apa} sebelumnya belum dipastikan. Kirim ulang dengan isian yang sama, atau periksa Riwayat Mutasi lalu tekan Muat Ulang sebelum mencatat yang baru.`;

  // Muat ulang stok setelah pencatatan berhasil: kegagalannya tidak boleh menutupi hasil yang sudah tercatat.
  async function muatStokSetelahCatat() {
    try {
      await muatStok();
    } catch (err) {
      if (err.status === 401) throw err;
      state.info += " Stok gagal dimuat ulang: tekan Muat Ulang.";
    }
  }

  function catatMasuk() {
    const m = state.masuk;
    simpanIsian();
    m.galatForm = validasiMasuk(m.form, { stok: state.stok ?? [] });
    if (Object.keys(m.galatForm).length) return gambar();
    const tanda = tandaMasuk(m.form);
    if (m.tanda && m.tanda !== tanda) {
      state.galat = PESAN_BELUM_PASTI("Pencatatan");
      return gambar();
    }
    const barang = state.stok.find((s) => s.id === m.form.barang);
    const jumlah = m.form.jumlah.trim();
    if (!konfirmasi(`Catat stok masuk ${Number(jumlah)} ${barang.nama}? Stok ${state.cabang || "cabang ini"} langsung bertambah.`)) return gambar();
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klienPenyesuaian.catatMasuk({ kunci: m.kunci, produkId: barang.id, jumlah, keterangan: m.form.keterangan });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) {
          m.tanda = tanda;
        } else {
          m.kunci = buatKunci();
          m.tanda = "";
        }
        await muatStok().catch(() => {});
        throw new GalatApi(pesanMasuk(err), err.status);
      }
      m.kunci = buatKunci();
      m.tanda = "";
      m.galatForm = {};
      m.form.barang = "";
      m.form.jumlah = "";
      m.form.keterangan = "";
      kosongkanIsian(["#masuk-barang", "#masuk-jumlah", "#masuk-keterangan"]);
      state.mutasi = null;
      state.info = `Stok masuk ${hasil.jumlah} ${hasil.nama} dicatat. Stok sekarang ${hasil.stokSetelah}.`;
      await muatStokSetelahCatat();
    });
  }

  function catatOpname() {
    const o = state.opname;
    simpanIsian();
    const stok = state.stok ?? [];
    o.galatForm = validasiOpname(o, { stok });
    if (Object.keys(o.galatForm).length) return gambar();
    const item = itemOpname(o.fisik, stok);
    const tanda = tandaOpname(item, o.catatan);
    if (o.tanda && o.tanda !== tanda) {
      state.galat = PESAN_BELUM_PASTI("Opname");
      return gambar();
    }
    const sistem = new Map(stok.map((s) => [s.id, s.stok]));
    const berselisih = item.filter((i) => i.stokFisik !== sistem.get(i.produkId)).length;
    if (!konfirmasi(`Catat opname ${item.length} barang (${berselisih} berbeda dari stok sistem)? Stok ${state.cabang || "cabang ini"} langsung disesuaikan ke stok fisik dan tidak dapat dibatalkan.`)) return gambar();
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klienPenyesuaian.catatOpname({ kunci: o.kunci, item, catatan: o.catatan });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) {
          o.tanda = tanda;
        } else {
          o.kunci = buatKunci();
          o.tanda = "";
        }
        await muatStok().catch(() => {});
        throw new GalatApi(pesanOpname(err), err.status);
      }
      o.kunci = buatKunci();
      o.tanda = "";
      o.galatForm = {};
      o.fisik = {};
      o.catatan = "";
      o.hasil = hasil;
      kosongkanIsian(["#opname-catatan", ...stok.map((s) => pilihId(idFisik(s.id)))]);
      state.mutasi = null;
      state.info = `Opname dicatat: ${hasil.item.length} barang, ${hasil.item.filter((i) => i.selisih !== 0).length} berselisih.`;
      await muatStokSetelahCatat();
    });
  }

  function terimaTransfer(id) {
    const transfer = state.transfer.daftar?.find((x) => x.id === id);
    if (state.sibuk || !transfer || transfer.arah !== "masuk" || transfer.status !== "dikirim") return;
    if (!konfirmasi(`Terima ${transfer.jumlah} ${transfer.nama} dari ${transfer.cabangLawan}? Stok ${state.cabang || "cabang ini"} bertambah dan tidak dapat dibatalkan.`)) return;
    jalankan(async () => {
      try {
        await klienTransfer.terima(transfer.id);
      } catch (err) {
        if (err.status === 401) throw err;
        await muatTransfer().catch(() => {});
        throw new GalatApi(pesanTerima(err), err.status);
      }
      state.mutasi = null;
      state.info = `Transfer ${transfer.nomor} diterima.`;
      await muatTransfer();
    });
  }

  akar.addEventListener("click", (e) => {
    const t = e.target.closest?.("button[data-tab]");
    if (t && akar.contains(t)) {
      if (!daftarTab(state).some((x) => x.id === t.dataset.tab) || t.dataset.tab === state.tab) return;
      state.tab = t.dataset.tab;
      gambar();
      if (state.tab === "mutasi" && !state.mutasi) jalankan(muatMutasi);
      if (state.tab === "transfer" && !state.transfer.daftar) jalankan(muatTransfer);
      return;
    }
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    if (aksi === "stok-muat") jalankan(muatStok);
    else if ((aksi === "masuk-muat" || aksi === "opname-muat") && state.penyesuaianAktif) {
      // Muat ulang yang berhasil berarti pengguna sudah memeriksa hasilnya: pencatatan baru boleh memakai kunci baru.
      const bagian = aksi === "masuk-muat" ? state.masuk : state.opname;
      jalankan(async () => {
        await muatStok();
        bagian.kunci = buatKunci();
        bagian.tanda = "";
      });
    } else if (!state.transferAktif) return;
    else if (aksi === "transfer-terima") terimaTransfer(id);
    else if (aksi === "transfer-muat") {
      // Muat ulang yang berhasil berarti pengguna sudah memeriksa daftar: pengiriman baru boleh memakai kunci baru.
      jalankan(async () => {
        await muatTransfer();
        state.transfer.kunci = buatKunci();
        state.transfer.tanda = "";
      });
    }
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.sibuk) return;
    if (e.target.id === "form-transfer" && state.transferAktif) return kirimTransfer();
    if (e.target.id === "form-masuk" && state.penyesuaianAktif) return catatMasuk();
    if (e.target.id === "form-opname" && state.penyesuaianAktif) return catatOpname();
    if (e.target.id !== "form-mutasi") return;
    simpanIsian();
    state.galatForm = validasiFilter(state.form);
    if (Object.keys(state.galatForm).length) return gambar();
    jalankan(muatMutasi);
  });

  jalankan(muatStok);
  return akar;
}
