import { buatKunci } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, peringatan, tab, tombol } from "./komponen.js";
import { MAKS_HARGA, pasangLayarProduk } from "./produk.js";
import { hariIni } from "./riwayat.js";
import { tidakPasti } from "./transfer.js";

export const MAKS_PERSEN = 99;
export const JENIS = Object.freeze({ persen: "Diskon persen (%)", nominal: "Potongan rupiah (Rp)" });
export const STATUS = Object.freeze({ berjalan: "Berjalan", terjadwal: "Terjadwal", berakhir: "Berakhir", nonaktif: "Nonaktif" });

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const POLA_ANGKA = /^\d+$/;
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const bulat = (v) => ((typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isInteger(Number(v)) ? Number(v) : null);

function tanggalNyata(nilai) {
  const v = String(nilai ?? "").trim();
  if (!POLA_TANGGAL.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

// "2025-05-10" -> "10 Mei 2025"
function tanggalPanjang(v) {
  const [t, b, h] = v.split("-");
  return `${Number(h)} ${BULAN[Number(b) - 1]} ${t}`;
}

// ("2025-05-10", "2025-05-20") -> "10–20 Mei 2025", seperti prototipe.
export function periode(mulai, selesai) {
  if (!tanggalNyata(mulai) || !tanggalNyata(selesai)) return "–";
  if (mulai === selesai) return tanggalPanjang(mulai);
  const [tm, bm, hm] = mulai.split("-");
  const [ts, bs] = selesai.split("-");
  if (tm === ts && bm === bs) return `${Number(hm)}–${tanggalPanjang(selesai)}`;
  return `${tanggalPanjang(mulai)} – ${tanggalPanjang(selesai)}`;
}

export const besarPromo = (p) => (p.jenis === "persen" ? `Diskon ${p.nilai}%` : `Potongan ${formatRupiah(p.nilai)}`);
// "Diskon 10% Minyak Bimoli 2L • 10–20 Mei 2025"
export const labelPromo = (p) => `${besarPromo(p)} ${p.produk} • ${periode(p.mulai, p.selesai)}`;

// `hari` = tanggal WIB hari ini (YYYY-MM-DD), dibandingkan sebagai teks.
export function statusPromo(p, hari) {
  if (!p.aktif) return "nonaktif";
  if (hari < p.mulai) return "terjadwal";
  if (hari > p.selesai) return "berakhir";
  return "berjalan";
}

export function validasiPromo({ produk, jenis, nilai, mulai, selesai }, { produk: daftarProduk = [], promo = [], hari = hariIni() } = {}) {
  const galat = {};
  const barang = daftarProduk.find((p) => p.id === produk);
  if (!String(produk ?? "").trim()) galat.produk = "Pilih barang.";
  else if (!barang?.aktif) galat.produk = "Barang tidak ditemukan atau nonaktif. Muat ulang daftar.";

  if (!Object.hasOwn(JENIS, jenis)) galat.jenis = "Pilih jenis promo.";
  const n = String(nilai ?? "").trim();
  const label = jenis === "nominal" ? "Potongan" : "Diskon";
  if (!n) galat.nilai = `${label} wajib diisi.`;
  else if (!POLA_ANGKA.test(n) || Number(n) < 1) galat.nilai = `${label} harus bilangan bulat lebih dari 0.`;
  else if (jenis === "persen" && Number(n) > MAKS_PERSEN) galat.nilai = `Diskon persen maksimal ${MAKS_PERSEN}%.`;
  else if (jenis === "nominal" && Number(n) > MAKS_HARGA) galat.nilai = `Potongan maksimal ${formatRupiah(MAKS_HARGA)}.`;
  else if (jenis === "nominal" && barang && Number(n) >= barang.hargaJual) galat.nilai = `Potongan harus lebih kecil dari harga jual ${formatRupiah(barang.hargaJual)}.`;

  const adaMulai = tanggalNyata(mulai);
  const adaSelesai = tanggalNyata(selesai);
  if (!adaMulai) galat.mulai = "Tanggal mulai wajib diisi dengan tanggal yang valid.";
  if (!adaSelesai) galat.selesai = "Tanggal selesai wajib diisi dengan tanggal yang valid.";
  else if (adaMulai && selesai < mulai) galat.selesai = "Tanggal selesai tidak boleh sebelum tanggal mulai.";
  else if (selesai < hari) galat.selesai = "Tanggal selesai tidak boleh sebelum hari ini.";

  if (!galat.produk && adaMulai && adaSelesai && !galat.selesai
    && promo.some((p) => p.aktif && p.produkId === produk && p.mulai <= selesai && mulai <= p.selesai)) {
    galat.produk = "Barang ini sudah punya promo aktif pada rentang tanggal tersebut.";
  }
  return galat;
}

// Penanda isi pencatatan: percobaan ulang memakai `kunci` yang sama hanya bila isinya tidak berubah.
export const tandaPromo = ({ produk, jenis, nilai, mulai, selesai }) => JSON.stringify([produk, jenis, String(nilai).trim(), String(mulai).trim(), String(selesai).trim()]);

export function pesanPromo(err) {
  if (err.status === 404 || err.status === 409) {
    return "Barang tidak tersedia atau sudah punya promo aktif pada rentang tanggal itu. Daftar dimuat ulang; periksa isian lalu simpan lagi.";
  }
  if (tidakPasti(err.status)) {
    return `${err.message} Promo mungkin sudah tercatat: tekan Simpan Promo lagi dengan data yang sama untuk memastikan (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

export function pesanStatus(err) {
  if (err.status === 404 || err.status === 409) return "Promo tidak ditemukan atau bentrok dengan promo lain. Daftar dimuat ulang.";
  if (tidakPasti(err.status)) return `${err.message} Periksa daftar promo sebelum mencoba lagi.`;
  return err.message;
}

function normalisasiPromo(item) {
  if (!item || item.id === undefined || item.id === null || item.produkId === undefined || item.produkId === null) return null;
  const produk = typeof item.produk === "string" ? item.produk.trim() : "";
  const nilai = bulat(item.nilai);
  if (!produk || !Object.hasOwn(JENIS, item.jenis) || nilai === null || nilai < 1) return null;
  if (item.jenis === "persen" && nilai > MAKS_PERSEN) return null;
  if (!tanggalNyata(item.mulai) || !tanggalNyata(item.selesai) || item.selesai < item.mulai) return null;
  return {
    id: String(item.id), produkId: String(item.produkId), produk, jenis: item.jenis, nilai,
    mulai: item.mulai, selesai: item.selesai, aktif: item.aktif !== false,
  };
}

// Kontrak API (dikerjakan task backend); hanya Owner yang boleh memakainya, dan server yang menegakkan hak
// akses. Semua permintaan membawa `Authorization: Bearer <token>`. Harga dan diskon dalam rupiah bulat; server
// yang menerapkan promo ke harga transaksi. POST dengan `kunci` yang sama mengembalikan hasil yang sama dan
// tidak mencatat dua kali; isian tidak valid -> 422; barang tidak ada atau bentrok dengan promo aktif lain -> 404/409.
//   GET   /api/promo -> 200 [{id, produkId, produk (nama), jenis: "persen"|"nominal", nilai, mulai, selesai (YYYY-MM-DD), aktif}]
//   POST  /api/promo {kunci, produkId, jenis, nilai, mulai, selesai} -> 201 promo
//   PATCH /api/promo/:id {aktif} -> 200 promo
// Satu entri tidak valid membuat seluruh daftar ditolak: promo memengaruhi harga jual, jadi tidak boleh hilang diam-diam.
export function klienPromo({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const tidakValid = () => new GalatApi("Respons server tidak valid.", 200);
  async function satu(metode, path, body) {
    const hasil = normalisasiPromo(await panggil(metode, path, body));
    if (!hasil) throw tidakValid();
    return hasil;
  }

  return {
    async daftarPromo() {
      const data = await panggil("GET", "/api/promo");
      if (!Array.isArray(data)) throw tidakValid();
      return data.map((d) => {
        const n = normalisasiPromo(d);
        if (!n) throw tidakValid();
        return n;
      });
    },
    buatPromo({ kunci, produkId, jenis, nilai, mulai, selesai }) {
      return satu("POST", "/api/promo", {
        kunci, produkId, jenis, nilai: Number(nilai), mulai: String(mulai).trim(), selesai: String(selesai).trim(),
      });
    },
    ubahStatus(id, aktif) {
      return satu("PATCH", `/api/promo/${encodeURIComponent(id)}`, { aktif });
    },
  };
}

const URUTAN_STATUS = ["berjalan", "terjadwal", "berakhir", "nonaktif"];
const urutan = (hari) => (a, b) => URUTAN_STATUS.indexOf(statusPromo(a, hari)) - URUTAN_STATUS.indexOf(statusPromo(b, hari))
  || b.mulai.localeCompare(a.mulai) || Number(b.id) - Number(a.id) || b.id.localeCompare(a.id);

// state: {promo: null|[], produk: null|[], hari, galat, info, sibuk, form: {produk, jenis, nilai, mulai, selesai},
//         galatForm, kunci, tanda}
export function stateAwal({ sekarang = Date.now() } = {}) {
  const hari = hariIni(sekarang);
  return {
    promo: null, produk: null, hari, galat: "", info: "", sibuk: false,
    form: { produk: "", jenis: "persen", nilai: "", mulai: hari, selesai: "" },
    galatForm: {}, kunci: buatKunci(), tanda: "",
  };
}

const muatUlang = (sibuk) => `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "promo-muat" }, disabled: sibuk })}</div>`;

function tabelPromo(daftar, hari, sibuk) {
  const judul = ["Promo", "Barang", "Periode", "Status", "Aksi"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const isi = daftar.length
    ? [...daftar].sort(urutan(hari)).map((p) => {
      const status = statusPromo(p, hari);
      const sel = [
        esc(besarPromo(p)),
        esc(p.produk),
        esc(periode(p.mulai, p.selesai)),
        esc(STATUS[status]),
        status === "berakhir"
          ? "–"
          : tombol({
            teks: p.aktif ? "Nonaktifkan" : "Aktifkan", varian: "kecil", label: `${p.aktif ? "Nonaktifkan" : "Aktifkan"} ${labelPromo(p)}`,
            disabled: sibuk, data: { aksi: "promo-status", id: p.id, aktif: String(p.aktif) },
          }),
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada promo.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

// Id kolom tidak boleh bentrok dengan formulir login maupun layar Produk.
export function htmlPromo(state) {
  const { promo, produk, hari, galat = "", info = "", sibuk = false, form, galatForm: g = {} } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (info) blok.push(peringatan({ teks: info }));
  if (!promo || !produk) {
    blok.push(panel({ isi: peringatan({ teks: sibuk ? "Memuat data promo…" : "Data promo belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }) }));
    blok.push(muatUlang(sibuk));
    return blok.join("");
  }

  const berjalan = promo.filter((p) => statusPromo(p, hari) === "berjalan");
  const terjadwal = promo.filter((p) => statusPromo(p, hari) === "terjadwal");
  blok.push(deretanStat([
    { nilai: berjalan.length, label: "Promo berjalan" },
    { nilai: terjadwal.length, label: "Promo terjadwal" },
  ]));
  blok.push(panel({
    judul: "Promo Aktif",
    isi: berjalan.length
      ? `<ul class="list">${[...berjalan].sort(urutan(hari)).map((p) => `<li>${esc(labelPromo(p))}</li>`).join("")}</ul>`
      : peringatan({ teks: "Tidak ada promo yang sedang berjalan." }),
  }));
  blok.push(panel({ judul: "Daftar Promo", isi: tabelPromo(promo, hari, sibuk) + muatUlang(sibuk) }));

  const barang = produk.filter((p) => p.aktif && p.hargaJual > 0);
  const opsiBarang = [{ nilai: "", teks: "Pilih barang" }, ...barang.map((p) => ({ nilai: p.id, teks: `${p.nama} (${formatRupiah(p.hargaJual)})` }))];
  const opsiJenis = Object.entries(JENIS).map(([nilai, teks]) => ({ nilai, teks }));
  blok.push(panel({
    judul: "Tambah Promo",
    isi: `<form id="form-promo" novalidate><div class="fields">${
      kolom({ id: "promo-produk", label: "Barang", opsi: opsiBarang, nilai: form.produk, galat: g.produk, lebar: true })
    }${
      kolom({ id: "promo-jenis", label: "Jenis promo", opsi: opsiJenis, nilai: form.jenis, galat: g.jenis })
    }${
      kolom({ id: "promo-nilai", label: form.jenis === "nominal" ? "Potongan (Rp)" : "Diskon (%)", nilai: form.nilai, galat: g.nilai })
    }${
      kolom({ id: "promo-mulai", label: "Mulai", tipe: "date", nilai: form.mulai, galat: g.mulai })
    }${
      kolom({ id: "promo-selesai", label: "Selesai", tipe: "date", nilai: form.selesai, galat: g.selesai })
    }</div><div class="actions">${tombol({ teks: "Simpan Promo", varian: "primary", tipe: "submit", disabled: sibuk || !barang.length })}</div></form>`,
  }));
  return blok.join("");
}

// Memasang layar ke `wadah`. Mengembalikan {akar, muatUlang}; layar dianggap tidak aktif lagi (respons yang
// terlambat diabaikan) begitu `akar` lepas dari DOM. Menyimpan promo dan mengubah status promo meminta
// `konfirmasi` karena memengaruhi harga jual. `klienProduk` (dari produk.js) memasok daftar barang.
export function pasangLayarPromo({
  wadah, klien, klienProduk, sekarang = Date.now, saatSesiBerakhir, konfirmasi = (t) => globalThis.confirm?.(t) ?? true,
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal({ sekarang: sekarang() });

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const f = state.form;
    f.produk = bacaIsian("promo-produk") ?? f.produk;
    f.jenis = bacaIsian("promo-jenis") ?? f.jenis;
    f.nilai = bacaIsian("promo-nilai") ?? f.nilai;
    f.mulai = bacaIsian("promo-mulai") ?? f.mulai;
    f.selesai = bacaIsian("promo-selesai") ?? f.selesai;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    state.hari = hariIni(sekarang());
    akar.innerHTML = htmlPromo(state);
  }
  // Ubah juga isian di DOM, kalau tidak `simpanIsian` akan menimpa state dengan nilai lama.
  function isi(id, nilai) {
    const el = akar.querySelector(`#${id}`);
    if (el) el.value = nilai;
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
    const [promo, produk] = await Promise.all([klien.daftarPromo(), klienProduk.daftarProduk()]);
    if (!akar.isConnected) return;
    state.promo = promo;
    state.produk = produk;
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

  function simpanPromo() {
    simpanIsian();
    const f = state.form;
    state.hari = hariIni(sekarang());
    state.galatForm = validasiPromo(f, { produk: state.produk ?? [], promo: state.promo ?? [], hari: state.hari });
    if (Object.keys(state.galatForm).length) return gambar();
    const tanda = tandaPromo(f);
    if (state.tanda && state.tanda !== tanda) {
      state.galat = "Penyimpanan promo sebelumnya belum dipastikan. Simpan ulang dengan isian yang sama, atau tekan Muat Ulang dan periksa daftar promo sebelum membuat yang baru.";
      return gambar();
    }
    const barang = state.produk.find((p) => p.id === f.produk);
    const rancangan = { produk: barang.nama, jenis: f.jenis, nilai: Number(f.nilai), mulai: f.mulai, selesai: f.selesai };
    if (!konfirmasi(`Simpan promo ${labelPromo(rancangan)}? Harga jual barang ini berubah selama promo berjalan.`)) return gambar();
    jalankan(async () => {
      let hasil;
      try {
        hasil = await klien.buatPromo({ kunci: state.kunci, produkId: barang.id, jenis: f.jenis, nilai: f.nilai, mulai: f.mulai, selesai: f.selesai });
      } catch (err) {
        if (err.status === 401) throw err;
        if (tidakPasti(err.status)) state.tanda = tanda;
        else {
          state.kunci = buatKunci();
          state.tanda = "";
        }
        await muat().catch(() => {});
        throw new GalatApi(pesanPromo(err), err.status);
      }
      state.kunci = buatKunci();
      state.tanda = "";
      state.galatForm = {};
      Object.assign(f, { produk: "", nilai: "", mulai: state.hari, selesai: "" });
      isi("promo-produk", "");
      isi("promo-nilai", "");
      isi("promo-mulai", state.hari);
      isi("promo-selesai", "");
      state.info = `Promo ${labelPromo(hasil)} disimpan.`;
      await muatSetelahCatat();
    });
  }

  function ubahStatus(id) {
    const p = state.promo?.find((x) => x.id === id);
    if (state.sibuk || !p || statusPromo(p, state.hari) === "berakhir") return;
    const aktifkan = !p.aktif;
    if (!konfirmasi(`${aktifkan ? "Aktifkan" : "Nonaktifkan"} promo ${labelPromo(p)}? Harga jual barang ini ${aktifkan ? "berubah" : "kembali normal"} selama periode promo.`)) return;
    jalankan(async () => {
      try {
        await klien.ubahStatus(p.id, aktifkan);
      } catch (err) {
        if (err.status === 401) throw err;
        await muat().catch(() => {});
        throw new GalatApi(pesanStatus(err), err.status);
      }
      state.info = `Promo ${labelPromo(p)} ${aktifkan ? "diaktifkan" : "dinonaktifkan"}.`;
      await muatSetelahCatat();
    });
  }

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    if (aksi === "promo-status") ubahStatus(id);
    else if (aksi === "promo-muat") {
      // Muat ulang yang berhasil berarti pengguna sudah memeriksa daftar: pencatatan baru boleh memakai kunci baru.
      jalankan(async () => {
        await muat();
        state.kunci = buatKunci();
        state.tanda = "";
      });
    }
  });

  // Label isian berubah mengikuti jenis promo.
  akar.addEventListener("change", (e) => {
    if (e.target.id === "promo-jenis") gambar();
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.sibuk || e.target.id !== "form-promo") return;
    simpanPromo();
  });

  jalankan(muat);
  return { akar, muatUlang: () => jalankan(muat) };
}

const TAB_MASTER = [{ id: "produk", judul: "Produk & Harga" }, { id: "promo", judul: "Promo & Diskon" }];

// Layar Master Produk & Promo (Owner): tab "Produk & Harga" (produk.js) dan "Promo & Diskon". Tab promo dipasang
// saat pertama dibuka dan dimuat ulang setiap kali dibuka lagi (harga jual bisa berubah di tab produk).
export function pasangLayarMaster({ wadah, klienProduk, klien, sekarang, saatSesiBerakhir, konfirmasi }) {
  const dok = wadah.ownerDocument;
  const bar = dok.createElement("div");
  const paneProduk = dok.createElement("div");
  const panePromo = dok.createElement("div");
  wadah.replaceChildren(bar, paneProduk, panePromo);
  let aktif = "produk";
  let promo = null;

  function gambar() {
    bar.innerHTML = tab({ item: TAB_MASTER, aktif });
    paneProduk.hidden = aktif !== "produk";
    panePromo.hidden = aktif !== "promo";
  }
  bar.addEventListener("click", (e) => {
    const t = e.target.closest?.("button[data-tab]");
    if (!t || !bar.contains(t) || !TAB_MASTER.some((x) => x.id === t.dataset.tab) || t.dataset.tab === aktif) return;
    aktif = t.dataset.tab;
    gambar();
    if (aktif !== "promo") return;
    if (promo) promo.muatUlang();
    else promo = pasangLayarPromo({ wadah: panePromo, klien, klienProduk, sekarang, saatSesiBerakhir, konfirmasi });
  });

  pasangLayarProduk({ wadah: paneProduk, klien: klienProduk, saatSesiBerakhir, konfirmasi });
  gambar();
}
