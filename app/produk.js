import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, peringatan, tombol } from "./komponen.js";

export const MAKS_NAMA = 100;
export const MAKS_HARGA = 100_000_000;
export const MAKS_STOK_MIN = 1_000_000;
const POLA_BARCODE = /^\d{8,14}$/;
const POLA_ANGKA = /^\d+$/;

const sama = (a, b) => String(a).trim() === String(b).trim();

function galatHarga(nilai) {
  const v = String(nilai ?? "").trim();
  if (!v) return "Harga jual wajib diisi.";
  if (!POLA_ANGKA.test(v)) return "Harga jual harus angka bulat rupiah, tanpa titik atau koma.";
  if (Number(v) === 0) return "Harga jual harus lebih dari 0.";
  if (Number(v) > MAKS_HARGA) return `Harga jual maksimal ${formatRupiah(MAKS_HARGA)}.`;
  return "";
}

function galatStokMin(nilai) {
  const v = String(nilai ?? "").trim();
  if (!v) return "Stok minimum wajib diisi.";
  if (!POLA_ANGKA.test(v)) return "Stok minimum harus angka bulat 0 atau lebih.";
  if (Number(v) > MAKS_STOK_MIN) return `Stok minimum maksimal ${MAKS_STOK_MIN}.`;
  return "";
}

export function validasiProduk({ barcode, nama, hargaJual, stokMin }, ada = []) {
  const galat = {};
  const b = String(barcode ?? "").trim();
  if (!b) galat.barcode = "Barcode wajib diisi.";
  else if (!POLA_BARCODE.test(b)) galat.barcode = "Barcode harus 8–14 digit angka.";
  else if (ada.some((p) => sama(p.barcode, b))) galat.barcode = "Barcode sudah dipakai produk lain.";

  const n = String(nama ?? "").trim();
  if (!n) galat.nama = "Nama barang wajib diisi.";
  else if (n.length > MAKS_NAMA) galat.nama = `Nama barang maksimal ${MAKS_NAMA} karakter.`;

  const gh = galatHarga(hargaJual);
  if (gh) galat.hargaJual = gh;
  const gs = galatStokMin(stokMin);
  if (gs) galat.stokMin = gs;
  return galat;
}

export function validasiUbah({ id, hargaJual, stokMin }) {
  const galat = {};
  if (!String(id ?? "").trim()) galat.id = "Pilih produk.";
  const gh = galatHarga(hargaJual);
  if (gh) galat.hargaJual = gh;
  const gs = galatStokMin(stokMin);
  if (gs) galat.stokMin = gs;
  return galat;
}

const angkaNonNegatif = (v) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  if (typeof item.nama !== "string" || item.barcode === undefined || item.barcode === null) return null;
  const hargaJual = angkaNonNegatif(item.hargaJual);
  const stokMin = angkaNonNegatif(item.stokMin);
  // Produk yang belum pernah diterima lewat PO boleh belum punya harga beli.
  const hargaBeli = item.hargaBeli === undefined || item.hargaBeli === null ? 0 : angkaNonNegatif(item.hargaBeli);
  if (hargaJual === null || stokMin === null || hargaBeli === null) return null;
  return { id: String(item.id), barcode: String(item.barcode), nama: item.nama, hargaBeli, hargaJual, stokMin, aktif: item.aktif !== false };
}

// Kontrak API (dikerjakan task backend); hanya Owner yang boleh memakainya, dan
// server tetap yang menegakkan hak akses. Semua permintaan membawa
// `Authorization: Bearer <token>`. Harga dalam rupiah bulat. Harga beli tidak
// diubah dari layar ini: server memperbaruinya saat penerimaan barang (PO).
//   GET   /api/produk        200 [{id, barcode, nama, hargaBeli, hargaJual, stokMin, aktif}]
//   POST  /api/produk        {barcode, nama, hargaJual, stokMin} -> 201 produk
//   PATCH /api/produk/:id    {hargaJual?, stokMin?, aktif?} -> 200 produk
export function klienProduk({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  async function satu(metode, path, body) {
    const item = normalisasi(await panggil(metode, path, body));
    if (!item) throw new GalatApi("Respons server tidak valid.", 200);
    return item;
  }

  return {
    async daftarProduk() {
      const data = await panggil("GET", "/api/produk");
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      return data.map(normalisasi).filter(Boolean);
    },
    buatProduk: ({ barcode, nama, hargaJual, stokMin }) => satu("POST", "/api/produk", {
      barcode: String(barcode).trim(),
      nama: nama.trim(),
      hargaJual: Number(hargaJual),
      stokMin: Number(stokMin),
    }),
    ubahProduk: (id, perubahan) => satu("PATCH", `/api/produk/${encodeURIComponent(id)}`, perubahan),
  };
}

function tabelProduk(daftar, sibuk) {
  const judul = ["Barcode", "Nama", "Harga Beli", "Harga Jual", "Stok Min", "Status", "Aksi"];
  const kepala = judul.map((k) => `<th scope="col">${esc(k)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((p) => {
      const sel = [
        esc(p.barcode),
        esc(p.nama),
        p.hargaBeli > 0 ? formatRupiah(p.hargaBeli) : "–",
        formatRupiah(p.hargaJual),
        esc(p.stokMin),
        p.aktif ? "Aktif" : "Nonaktif",
        tombol({ teks: p.aktif ? "Nonaktifkan" : "Aktifkan", disabled: sibuk, data: { aksi: "status-produk", id: p.id, aktif: String(p.aktif) } }),
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada produk.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

const hargaDiBawahModal = (p) => p.aktif && p.hargaBeli > 0 && p.hargaJual < p.hargaBeli;

// state: {produk: []|null, galat, sibuk, form: {baru, ubah}}
// form.*: {nilai, galat}. Id kolom tidak boleh bentrok dengan formulir login.
export function htmlProduk(state) {
  const { produk, galat = "", sibuk = false, form } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (!produk) {
    blok.push(panel({ isi: peringatan({ teks: "Memuat data produk…" }) }));
    return blok.join("");
  }

  const rugi = produk.filter(hargaDiBawahModal);
  blok.push(deretanStat([
    { nilai: produk.filter((p) => p.aktif).length, label: "Produk aktif" },
    { nilai: rugi.length, label: "Harga jual di bawah harga beli" },
  ]));
  if (rugi.length) {
    blok.push(peringatan({ judul: "Periksa harga jual", teks: `Harga jual lebih rendah dari harga beli: ${rugi.map((p) => p.nama).join(", ")}.` }));
  }
  blok.push(panel({ judul: "Produk", isi: tabelProduk(produk, sibuk) }));

  const tombolSimpan = (teks, disabled) => `<div class="actions">${tombol({ teks, varian: "primary", tipe: "submit", disabled })}</div>`;
  const fb = form.baru;
  blok.push(panel({
    judul: "Tambah Produk",
    isi: `<form id="form-produk-baru" novalidate><div class="fields">${
      kolom({ id: "produk-barcode", label: "Barcode", nilai: fb.nilai.barcode, galat: fb.galat.barcode })
    }${
      kolom({ id: "produk-nama", label: "Nama barang", nilai: fb.nilai.nama, galat: fb.galat.nama })
    }${
      kolom({ id: "produk-harga", label: "Harga jual (Rp)", nilai: fb.nilai.hargaJual, galat: fb.galat.hargaJual })
    }${
      kolom({ id: "produk-stokmin", label: "Stok minimum", nilai: fb.nilai.stokMin, galat: fb.galat.stokMin })
    }</div>${tombolSimpan("Simpan Produk", sibuk)}</form>`,
  }));

  const fu = form.ubah;
  blok.push(panel({
    judul: "Ubah Harga & Stok Minimum",
    isi: produk.length
      ? `<form id="form-produk-ubah" novalidate><div class="fields">${
        kolom({ id: "ubah-produk", label: "Produk", opsi: produk.map((p) => ({ nilai: p.id, teks: `${p.nama} (${p.barcode})` })), nilai: fu.nilai.id, galat: fu.galat.id, lebar: true })
      }${
        kolom({ id: "ubah-harga", label: "Harga jual (Rp)", nilai: fu.nilai.hargaJual, galat: fu.galat.hargaJual })
      }${
        kolom({ id: "ubah-stokmin", label: "Stok minimum", nilai: fu.nilai.stokMin, galat: fu.galat.stokMin })
      }</div>${tombolSimpan("Simpan Perubahan", sibuk)}</form>`
      : peringatan({ teks: "Belum ada produk. Tambahkan produk terlebih dahulu." }),
  }));
  return blok.join("");
}

export function stateAwal() {
  return {
    produk: null,
    galat: "",
    sibuk: false,
    form: {
      baru: { nilai: { barcode: "", nama: "", hargaJual: "", stokMin: "" }, galat: {} },
      ubah: { nilai: { id: "", hargaJual: "", stokMin: "" }, galat: {} },
    },
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak
// aktif lagi (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
export function pasangLayarProduk({ wadah, klien, saatSesiBerakhir, konfirmasi = (t) => globalThis.confirm?.(t) ?? true }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal();

  const elemen = (id) => akar.querySelector(`#${id}`);
  const bacaIsian = (id) => elemen(id)?.value;
  function simpanIsian() {
    const { baru, ubah } = state.form;
    baru.nilai.barcode = bacaIsian("produk-barcode") ?? baru.nilai.barcode;
    baru.nilai.nama = bacaIsian("produk-nama") ?? baru.nilai.nama;
    baru.nilai.hargaJual = bacaIsian("produk-harga") ?? baru.nilai.hargaJual;
    baru.nilai.stokMin = bacaIsian("produk-stokmin") ?? baru.nilai.stokMin;
    ubah.nilai.id = bacaIsian("ubah-produk") ?? ubah.nilai.id;
    ubah.nilai.hargaJual = bacaIsian("ubah-harga") ?? ubah.nilai.hargaJual;
    ubah.nilai.stokMin = bacaIsian("ubah-stokmin") ?? ubah.nilai.stokMin;
  }
  // Ubah juga isian di DOM, kalau tidak `simpanIsian` akan menimpa state dengan teks lama.
  function isi(id, nilai) {
    const el = elemen(id);
    if (el) el.value = nilai;
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlProduk(state);
  }

  // Isi formulir ubah dengan data produk terpilih (atau kosong bila tidak ada produk).
  function isiUbah(p) {
    const nilai = { id: p?.id ?? "", hargaJual: p ? String(p.hargaJual) : "", stokMin: p ? String(p.stokMin) : "" };
    state.form.ubah = { nilai, galat: {} };
    isi("ubah-produk", nilai.id);
    isi("ubah-harga", nilai.hargaJual);
    isi("ubah-stokmin", nilai.stokMin);
  }
  async function muat() {
    state.produk = await klien.daftarProduk();
    if (!state.produk.some((p) => p.id === state.form.ubah.nilai.id)) isiUbah(state.produk[0]);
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

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el) || el.dataset.aksi !== "status-produk") return;
    const { id } = el.dataset;
    const aktif = el.dataset.aktif === "true";
    if (aktif && !konfirmasi("Nonaktifkan produk ini? Produk tidak bisa dijual sampai diaktifkan lagi.")) return;
    jalankan(async () => {
      await klien.ubahProduk(id, { aktif: !aktif });
      await muat();
    });
  });

  akar.addEventListener("change", (e) => {
    if (e.target.id !== "ubah-produk") return;
    isiUbah(state.produk?.find((p) => p.id === e.target.value));
    gambar();
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    simpanIsian();
    if (e.target.id === "form-produk-baru") {
      const fb = state.form.baru;
      fb.galat = validasiProduk(fb.nilai, state.produk ?? []);
      if (Object.keys(fb.galat).length) return gambar();
      jalankan(async () => {
        await klien.buatProduk(fb.nilai);
        fb.nilai = { barcode: "", nama: "", hargaJual: "", stokMin: "" };
        for (const id of ["produk-barcode", "produk-nama", "produk-harga", "produk-stokmin"]) isi(id, "");
        await muat();
      });
    } else if (e.target.id === "form-produk-ubah") {
      const fu = state.form.ubah;
      fu.galat = validasiUbah(fu.nilai);
      if (Object.keys(fu.galat).length) return gambar();
      const p = state.produk?.find((x) => x.id === fu.nilai.id);
      if (!p) {
        fu.galat = { id: "Pilih produk." };
        return gambar();
      }
      const hargaJual = Number(fu.nilai.hargaJual);
      if (p.hargaBeli > 0 && hargaJual < p.hargaBeli
        && !konfirmasi(`Harga jual ${formatRupiah(hargaJual)} lebih rendah dari harga beli ${formatRupiah(p.hargaBeli)}. Tetap simpan?`)) return;
      jalankan(async () => {
        await klien.ubahProduk(p.id, { hargaJual, stokMin: Number(fu.nilai.stokMin) });
        await muat();
        isiUbah(state.produk.find((x) => x.id === p.id));
      });
    }
  });

  jalankan(muat);
  return akar;
}
