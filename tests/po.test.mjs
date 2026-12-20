import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import { LAYAR, bolehAkses } from "../app/auth.js";
import {
  htmlPoLayar, klienPo, pasangLayarPo, pesanPo, pesanSupplier, pesanTerima, stateAwal, tandaPo, tandaSupplier,
  validasiPo, validasiSupplier,
} from "../app/po.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const supplier = [
  { id: "1", nama: "CV Sumber Rejeki", kontak: "0812-111", alamat: "Sidoarjo", aktif: true },
  { id: "2", nama: "UD Makmur", kontak: "", alamat: "", aktif: false },
  { id: "3", nama: "PT Distribusi Jaya <i>", aktif: true },
];
const barang = [
  { id: "7", barcode: "8993675011112", nama: "Minyak Bimoli 2L", hargaBeli: 36500 },
  { id: "8", barcode: "8991002101234", nama: "Indomie Goreng 85g", hargaBeli: 2900 },
];
const poMenunggu = {
  id: 7, nomor: "PO-2505-007", supplier: "CV Sumber Rejeki", tanggal: "2025-05-12", status: "menunggu", total: 876000,
  item: [{ produkId: 7, nama: "Minyak Bimoli 2L", jumlah: 24, hargaBeli: 36500 }],
};
const poDiterima = {
  id: 6, nomor: "PO-2505-006", supplier: "PT Distribusi <b>Jaya</b>", tanggal: "2025-05-10", status: "diterima", total: 2340000,
  item: [{ produkId: 8, nama: "Indomie Goreng 85g", jumlah: 100, hargaBeli: 23400 }],
};
const normalSupplier = (s) => ({ id: s.id, nama: s.nama, kontak: s.kontak ?? "", alamat: s.alamat ?? "", aktif: s.aktif });
const normalPo = (p) => ({
  ...p, id: String(p.id), item: p.item.map((i) => ({ ...i, produkId: String(i.produkId) })),
});

test("layar PO tersedia untuk Kepala Toko dan Owner, bukan Kasir", () => {
  assert.ok(LAYAR.some((l) => l.id === "po"));
  assert.equal(bolehAkses("kepala_toko", "po"), true);
  assert.equal(bolehAkses("owner", "po"), true);
  assert.equal(bolehAkses("kasir", "po"), false);
});

test("validasiSupplier: nama wajib, unik, dan batas panjang", () => {
  assert.deepEqual(validasiSupplier({ nama: "CV Baru", kontak: "", alamat: "" }, { supplier }), {});
  assert.match(validasiSupplier({ nama: "  ", kontak: "", alamat: "" }).nama, /wajib diisi/);
  assert.match(validasiSupplier({ nama: "x".repeat(101) }).nama, /maksimal 100/);
  assert.match(validasiSupplier({ nama: " cv sumber rejeki " }, { supplier }).nama, /sudah ada/);
  assert.match(validasiSupplier({ nama: "A", kontak: "x".repeat(51) }).kontak, /maksimal 50/);
  assert.match(validasiSupplier({ nama: "A", alamat: "x".repeat(201) }).alamat, /maksimal 200/);
});

test("validasiPo: supplier aktif, tanggal nyata, barang, jumlah, dan harga beli", () => {
  const konteks = { supplier, barang };
  const ok = { supplier: "1", tanggal: "2025-05-12", barang: "7", jumlah: "24", harga: "36500" };
  assert.deepEqual(validasiPo(ok, konteks), {});
  assert.deepEqual(validasiPo({ ...ok, jumlah: " 24 ", harga: " 36500 " }, konteks), {});
  assert.match(validasiPo({ ...ok, supplier: "" }, konteks).supplier, /Pilih supplier/);
  assert.match(validasiPo({ ...ok, supplier: "99" }, konteks).supplier, /tidak ditemukan/);
  assert.match(validasiPo({ ...ok, supplier: "2" }, konteks).supplier, /nonaktif/);
  for (const tanggal of ["", "12/05/2025", "2025-02-30", "2025-13-01"]) {
    assert.match(validasiPo({ ...ok, tanggal }, konteks).tanggal, /tanggal yang valid/, tanggal);
  }
  assert.match(validasiPo({ ...ok, barang: "" }, konteks).barang, /Pilih barang/);
  assert.match(validasiPo({ ...ok, barang: "99" }, konteks).barang, /tidak ditemukan/);
  assert.match(validasiPo({ ...ok, jumlah: "" }, konteks).jumlah, /wajib diisi/);
  for (const jumlah of ["0", "-1", "1.5", "1e2", "abc", "٣"]) {
    assert.match(validasiPo({ ...ok, jumlah }, konteks).jumlah, /bilangan bulat lebih dari 0/, jumlah);
    assert.match(validasiPo({ ...ok, harga: jumlah }, konteks).harga, /bilangan bulat lebih dari 0/, jumlah);
  }
  assert.match(validasiPo({ ...ok, jumlah: "1000000" }, konteks).jumlah, /maksimal 999999/);
  assert.match(validasiPo({ ...ok, harga: "100000001" }, konteks).harga, /maksimal 100000000/);
});

test("klien PO: rute, token, urutan, dan normalisasi", async () => {
  const f = fetchPalsu(200, [poDiterima, poMenunggu]);
  const hasil = await klienPo({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftarPo();
  assert.equal(f.panggilan[0].url, "http://api/api/po");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil.map((p) => p.id), ["7", "6"], "yang menunggu lebih dulu");
  assert.deepEqual(hasil[0], normalPo(poMenunggu));

  const g = fetchPalsu(200, [supplier[1], supplier[2], supplier[0]]);
  const daftar = await klienPo({ token: "t", fetchImpl: g }).daftarSupplier();
  assert.equal(g.panggilan[0].url, "/api/supplier");
  assert.deepEqual(daftar.map((s) => s.nama), ["CV Sumber Rejeki", "PT Distribusi Jaya <i>", "UD Makmur"]);
  assert.deepEqual(daftar[0], normalSupplier(supplier[0]));

  const h = fetchPalsu(200, [barang[1], barang[0]]);
  const brg = await klienPo({ token: "t", fetchImpl: h }).daftarBarang();
  assert.equal(h.panggilan[0].url, "/api/po/barang");
  assert.deepEqual(brg.map((b) => b.id), ["8", "7"]);
});

test("klien PO: satu entri tidak valid atau bukan larik menolak seluruh daftar", async () => {
  const rusak = [
    { ...poMenunggu, id: null }, { ...poMenunggu, nomor: " " }, { ...poMenunggu, supplier: "" },
    { ...poMenunggu, tanggal: "kemarin" }, { ...poMenunggu, tanggal: "2025-02-30" }, { ...poMenunggu, status: "batal" },
    { ...poMenunggu, item: [] }, { ...poMenunggu, item: "x" },
    { ...poMenunggu, item: [{ ...poMenunggu.item[0], jumlah: 0 }] },
    { ...poMenunggu, item: [{ ...poMenunggu.item[0], hargaBeli: -1 }] },
    { ...poMenunggu, item: [{ ...poMenunggu.item[0], nama: 5 }] },
    { ...poMenunggu, total: 1 }, { ...poMenunggu, total: "" },
  ];
  for (const entri of rusak) {
    await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(200, [poDiterima, entri]) }).daftarPo(), /tidak valid/);
  }
  await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftarPo(), /tidak valid/);
  await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(200, [{ id: 1, nama: " " }]) }).daftarSupplier(), /tidak valid/);
  await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(200, [{ ...barang[0], hargaBeli: "x" }]) }).daftarBarang(), /tidak valid/);
});

test("klien PO: buat supplier, buat PO, dan terima memakai rute serta badan yang benar", async () => {
  const f = fetchPalsu(201, supplier[0]);
  await klienPo({ token: "t", fetchImpl: f }).buatSupplier({ kunci: "k-1", nama: " CV Sumber Rejeki ", kontak: " ", alamat: "Sidoarjo" });
  assert.equal(f.panggilan[0].url, "/api/supplier");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), { kunci: "k-1", nama: "CV Sumber Rejeki", alamat: "Sidoarjo" });

  const g = fetchPalsu(201, poMenunggu);
  const po = await klienPo({ token: "t", fetchImpl: g }).buatPo({
    kunci: "k-2", supplierId: "1", tanggal: " 2025-05-12 ", produkId: "7", jumlah: "24", hargaBeli: "36500",
  });
  assert.equal(g.panggilan[0].url, "/api/po");
  assert.deepEqual(JSON.parse(g.panggilan[0].opsi.body), {
    kunci: "k-2", supplierId: "1", tanggal: "2025-05-12", item: [{ produkId: "7", jumlah: 24, hargaBeli: 36500 }],
  });
  assert.equal(po.nomor, "PO-2505-007");

  const h = fetchPalsu(200, { ...poMenunggu, status: "diterima" });
  await klienPo({ token: "t", fetchImpl: h }).terima("a/b");
  assert.equal(h.panggilan[0].url, "/api/po/a%2Fb/terima");
  assert.equal(h.panggilan[0].opsi.method, "POST");
  assert.equal(h.panggilan[0].opsi.body, undefined);

  await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(201, { id: 1 }) }).buatPo({
    kunci: "k", supplierId: "1", tanggal: "2025-05-12", produkId: "7", jumlah: "1", hargaBeli: "1",
  }), /tidak valid/);
  await assert.rejects(klienPo({ token: "t", fetchImpl: fetchPalsu(200, {}) }).terima("7"), /tidak valid/);
  await assert.rejects(
    klienPo({ token: "t", fetchImpl: fetchPalsu(403, {}) }).terima("7"),
    (err) => err instanceof GalatApi && err.status === 403,
  );
});

test("pesan galat dan penanda isi", () => {
  assert.match(pesanSupplier(new GalatApi("x", 409)), /sudah ada/);
  assert.match(pesanSupplier(new GalatApi("Tidak dapat terhubung.", 0)), /mungkin sudah tercatat.*tidak akan tercatat dua kali/);
  assert.equal(pesanSupplier(new GalatApi("Data tidak valid.", 422)), "Data tidak valid.");
  assert.match(pesanPo(new GalatApi("x", 409)), /tidak tersedia lagi/);
  assert.match(pesanPo(new GalatApi("Gagal.", 502)), /PO mungkin sudah tercatat/);
  assert.equal(pesanPo(new GalatApi("Tidak berhak.", 403)), "Tidak berhak.");
  assert.match(pesanTerima(new GalatApi("x", 404)), /sudah diterima/);
  assert.match(pesanTerima(new GalatApi("x", 409)), /sudah diterima/);
  assert.match(pesanTerima(new GalatApi("Gagal.", 500)), /Periksa daftar PO/);
  assert.equal(pesanTerima(new GalatApi("Tidak berhak.", 403)), "Tidak berhak.");
  const isi = { supplier: "1", tanggal: "2025-05-12", barang: "7", jumlah: "24", harga: "36500" };
  assert.notEqual(tandaPo(isi), tandaPo({ ...isi, jumlah: "25" }));
  assert.equal(tandaPo(isi), tandaPo({ ...isi, jumlah: " 24 " }));
  assert.equal(tandaSupplier({ nama: " A ", kontak: "", alamat: "" }), tandaSupplier({ nama: "A", kontak: " ", alamat: "" }));
});

const termuat = (ubah = {}) => ({
  ...stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") }),
  supplier: supplier.map(normalSupplier), po: [poMenunggu, poDiterima].map(normalPo), barang, ...ubah,
});

test("htmlPoLayar: memuat, belum dimuat, form PO, dan tabel PO", () => {
  const baru = stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") });
  assert.match(htmlPoLayar({ ...baru, sibuk: true }), /Memuat data pembelian/);
  assert.match(htmlPoLayar(baru), /Data pembelian belum dimuat/);
  assert.match(htmlPoLayar(baru), /data-aksi="po-muat"/);
  assert.match(htmlPoLayar(baru), /data-tab="po" aria-selected="true"/);

  const html = htmlPoLayar(termuat());
  assert.match(html, /Buat PO/);
  assert.match(html, /value="2025-05-12"/, "tanggal awal hari ini (WIB)");
  assert.match(html, /<option value="1">CV Sumber Rejeki<\/option>/);
  assert.doesNotMatch(html, /<option value="2">/, "supplier nonaktif tidak bisa dipilih");
  assert.match(html, /<option value="7">Minyak Bimoli 2L \(harga beli Rp36\.500\)<\/option>/);
  assert.match(html, /<td data-label="No\. PO">PO-2505-007<\/td>/);
  assert.match(html, /<td data-label="Tanggal">12\/05\/2025<\/td>/);
  assert.match(html, /24 × Minyak Bimoli 2L/);
  assert.match(html, /Rp876\.000/);
  assert.match(html, /<td data-label="Status">Menunggu<\/td>/);
  assert.match(html, /<td data-label="Status">Diterima<\/td>/);
  assert.match(html, /&lt;b&gt;Jaya&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Jaya<\/b>/);
  assert.match(html, /PT Distribusi Jaya &lt;i&gt;/);
  // Tombol Terima Barang hanya untuk PO yang masih menunggu.
  assert.equal(html.match(/data-aksi="po-terima"/g).length, 1);
  assert.match(html, /data-aksi="po-terima" data-id="7"/);
});

test("htmlPoLayar: isian dipertahankan, galat tampil, tanpa PO atau supplier aktif", () => {
  const html = htmlPoLayar(termuat({
    po: [], formPo: { supplier: "3", tanggal: "2025-05-12", barang: "8", jumlah: "<9>", harga: "1" },
    galatPo: { jumlah: "Jumlah maksimal 999999." },
  }));
  assert.match(html, /<option value="3" selected>/);
  assert.match(html, /<option value="8" selected>/);
  assert.match(html, /value="&lt;9&gt;"/);
  assert.match(html, /Jumlah maksimal 999999\./);
  assert.match(html, /Belum ada PO/);

  const kosong = htmlPoLayar(termuat({ supplier: [normalSupplier(supplier[1])] }));
  assert.match(kosong, /Belum ada supplier aktif/);
  assert.match(kosong, /<button type="submit" class="btn primary" disabled>Simpan PO<\/button>/);
});

test("htmlPoLayar: tab Data Supplier menampilkan daftar dan formulir", () => {
  const html = htmlPoLayar(termuat({ tab: "supplier" }));
  assert.match(html, /data-tab="supplier" aria-selected="true"/);
  assert.match(html, /id="form-supplier"/);
  assert.doesNotMatch(html, /id="form-po"/);
  assert.match(html, /<td data-label="Nama">CV Sumber Rejeki<\/td>/);
  assert.match(html, /<td data-label="Status">Nonaktif<\/td>/);
  assert.match(html, /<td data-label="Kontak">–<\/td>/);
  assert.match(html, /PT Distribusi Jaya &lt;i&gt;/);
});

// DOM minimal: hanya yang dipakai layar PO. Hanya kolom milik tab aktif yang ada di HTML.
function layarPalsu({ klien, konfirmasi = () => true, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const nilai = {
    "#po-supplier": { value: "" }, "#po-tanggal": { value: "" }, "#po-barang": { value: "" },
    "#po-jumlah": { value: "" }, "#po-harga": { value: "" },
    "#supplier-nama": { value: "" }, "#supplier-kontak": { value: "" }, "#supplier-alamat": { value: "" },
  };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => (nilai[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? nilai[sel] : null),
    contains: () => true,
  };
  const wadah = { ownerDocument: { createElement: () => akar }, replaceChildren() {} };
  pasangLayarPo({ wadah, klien, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir, konfirmasi });
  return {
    akar,
    nilai,
    klikTab: (id) => pendengar.click({ target: { closest: (s) => (s === "button[data-tab]" ? { dataset: { tab: id } } : null) } }),
    klikAksi: (aksi, id) => pendengar.click({ target: { closest: (s) => (s === "button[data-aksi]" ? { dataset: { aksi, id } } : null) } }),
    kirimPo: () => pendengar.submit({ preventDefault() {}, target: { id: "form-po" } }),
    kirimSupplier: () => pendengar.submit({ preventDefault() {}, target: { id: "form-supplier" } }),
    isiPo: ({ supplier: s, barang: b, jumlah, harga }) => {
      nilai["#po-supplier"].value = s;
      nilai["#po-tanggal"].value = "2025-05-12";
      nilai["#po-barang"].value = b;
      nilai["#po-jumlah"].value = jumlah;
      nilai["#po-harga"].value = harga;
    },
  };
}

const giliran = () => new Promise((r) => setImmediate(r));

// Klien palsu dengan daftar PO yang berubah mengikuti pencatatan.
function klienPalsu({ buatPo, terima, buatSupplier } = {}) {
  const log = { po: [], terima: [], supplier: [], muat: 0 };
  let daftarPo = [normalPo(poMenunggu)];
  let daftarSupplier = supplier.map(normalSupplier);
  const klien = {
    daftarSupplier: async () => { log.muat += 1; return daftarSupplier; },
    daftarPo: async () => daftarPo,
    daftarBarang: async () => barang,
    buatPo: async (arg) => {
      log.po.push(arg);
      if (buatPo) return buatPo(arg, log.po.length);
      return normalPo({ ...poMenunggu, id: 8, nomor: "PO-2505-008" });
    },
    terima: async (id) => {
      log.terima.push(id);
      if (terima) return terima(id);
      daftarPo = [{ ...daftarPo[0], status: "diterima" }];
      return daftarPo[0];
    },
    buatSupplier: async (arg) => {
      log.supplier.push(arg);
      if (buatSupplier) return buatSupplier(arg, log.supplier.length);
      const baru = { id: "9", nama: arg.nama, kontak: arg.kontak, alamat: arg.alamat, aktif: true };
      daftarSupplier = [...daftarSupplier, baru];
      return baru;
    },
  };
  return { klien, log };
}

test("layar: data dimuat saat dipasang", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien });
  await giliran();
  assert.equal(p.log.muat, 1);
  assert.match(l.akar.innerHTML, /Buat PO/);
  assert.match(l.akar.innerHTML, /PO-2505-007/);
});

test("layar: PO divalidasi, dikonfirmasi, lalu mereset isian barang dan memuat ulang", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();

  l.isiPo({ supplier: "1", barang: "7", jumlah: "0", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 0);
  assert.match(l.akar.innerHTML, /bilangan bulat lebih dari 0/);

  l.isiPo({ supplier: "1", barang: "7", jumlah: " 24 ", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.equal(pertanyaan.length, 1);
  assert.match(pertanyaan[0], /Simpan PO 24 Minyak Bimoli 2L dari CV Sumber Rejeki, total Rp876\.000\?/);
  assert.equal(p.log.po.length, 0, "ditolak di konfirmasi");

  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 1);
  assert.deepEqual({ ...p.log.po[0], kunci: "x" }, {
    kunci: "x", supplierId: "1", tanggal: "2025-05-12", produkId: "7", jumlah: "24", hargaBeli: "36500",
  });
  assert.match(l.akar.innerHTML, /PO PO-2505-008 disimpan/);
  assert.equal(p.log.muat, 2);
  assert.equal(l.nilai["#po-barang"].value, "");
  assert.equal(l.nilai["#po-jumlah"].value, "");
  assert.equal(l.nilai["#po-harga"].value, "");
  assert.equal(l.nilai["#po-supplier"].value, "1");
});

test("layar: hasil simpan PO belum pasti memakai kunci yang sama dan menolak isian yang berubah", async () => {
  const p = klienPalsu({
    buatPo: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return normalPo(poMenunggu);
    },
  });
  const l = layarPalsu({ klien: p.klien });
  await giliran();

  l.isiPo({ supplier: "1", barang: "7", jumlah: "24", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.match(l.akar.innerHTML, /PO mungkin sudah tercatat/);
  assert.equal(p.log.muat, 2, "daftar dimuat ulang setelah galat");

  l.isiPo({ supplier: "1", barang: "7", jumlah: "25", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 1);
  assert.match(l.akar.innerHTML, /Penyimpanan PO sebelumnya belum dipastikan/);

  l.isiPo({ supplier: "1", barang: "7", jumlah: "24", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 2);
  assert.equal(p.log.po[1].kunci, p.log.po[0].kunci);

  // Setelah berhasil, PO berikutnya memakai kunci baru.
  l.isiPo({ supplier: "1", barang: "7", jumlah: "1", harga: "1" });
  l.kirimPo();
  await giliran();
  assert.notEqual(p.log.po[2].kunci, p.log.po[0].kunci);
});

test("layar: penolakan pasti (409) membuat kunci baru; Muat Ulang melepas kunci yang belum pasti", async () => {
  const p = klienPalsu({
    buatPo: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Data bentrok.", 409);
      if (ke === 2) throw new GalatApi("Server error.", 500);
      return normalPo(poMenunggu);
    },
  });
  const l = layarPalsu({ klien: p.klien });
  await giliran();

  l.isiPo({ supplier: "1", barang: "7", jumlah: "24", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.match(l.akar.innerHTML, /tidak tersedia lagi/);
  l.kirimPo();
  await giliran();
  assert.notEqual(p.log.po[1].kunci, p.log.po[0].kunci);

  l.isiPo({ supplier: "1", barang: "7", jumlah: "10", harga: "36500" });
  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 2, "isian berbeda diblokir sampai dipastikan");
  l.klikAksi("po-muat");
  await giliran();
  l.kirimPo();
  await giliran();
  assert.equal(p.log.po.length, 3);
  assert.notEqual(p.log.po[2].kunci, p.log.po[1].kunci);
});

test("layar: terima barang dikonfirmasi, memuat ulang, dan hanya untuk PO yang menunggu", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();

  l.klikAksi("po-terima", "999");
  assert.equal(pertanyaan.length, 0, "id tidak dikenal diabaikan");
  l.klikAksi("po-terima", "7");
  await giliran();
  assert.match(pertanyaan[0], /Terima barang PO PO-2505-007 dari CV Sumber Rejeki \(24 Minyak Bimoli 2L @ Rp36\.500\)\? Stok bertambah dan harga beli diperbarui/);
  assert.equal(p.log.terima.length, 0);

  l.klikAksi("po-terima", "7");
  await giliran();
  assert.deepEqual(p.log.terima, ["7"]);
  assert.match(l.akar.innerHTML, /PO PO-2505-007 diterima\. Stok dan harga beli diperbarui\./);
  assert.doesNotMatch(l.akar.innerHTML, /data-aksi="po-terima"/);

  l.klikAksi("po-terima", "7");
  await giliran();
  assert.equal(p.log.terima.length, 1, "sudah diterima tidak dikirim lagi");
});

test("layar: galat terima ditampilkan setelah daftar dimuat ulang; 401 mengakhiri sesi", async () => {
  const p = klienPalsu({ terima: () => { throw new GalatApi("Data bentrok.", 409); } });
  let sesiBerakhir = 0;
  const l = layarPalsu({ klien: p.klien, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.klikAksi("po-terima", "7");
  await giliran();
  assert.match(l.akar.innerHTML, /sudah diterima\. Daftar dimuat ulang/);
  assert.equal(p.log.muat, 2);
  assert.equal(sesiBerakhir, 0);

  const q = klienPalsu({ terima: () => { throw new GalatApi("Sesi berakhir.", 401); } });
  const m = layarPalsu({ klien: q.klien, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  m.klikAksi("po-terima", "7");
  await giliran();
  assert.equal(sesiBerakhir, 1);
  assert.equal(q.log.muat, 1, "401 tidak memuat ulang");
});

test("layar: gagal memuat menampilkan galat dan Muat Ulang bisa dicoba lagi", async () => {
  let gagal = true;
  const p = klienPalsu();
  const klien = { ...p.klien, daftarPo: async () => { if (gagal) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0); return []; } };
  const l = layarPalsu({ klien });
  await giliran();
  assert.match(l.akar.innerHTML, /Tidak dapat terhubung ke server/);
  assert.match(l.akar.innerHTML, /Data pembelian belum dimuat/);
  gagal = false;
  l.klikAksi("po-muat");
  await giliran();
  assert.match(l.akar.innerHTML, /Belum ada PO/);
});

test("layar: supplier divalidasi lalu disimpan, dan daftar dimuat ulang", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien });
  await giliran();
  l.klikTab("supplier");
  assert.match(l.akar.innerHTML, /id="form-supplier"/);

  l.nilai["#supplier-nama"].value = "cv sumber rejeki";
  l.kirimSupplier();
  await giliran();
  assert.equal(p.log.supplier.length, 0);
  assert.match(l.akar.innerHTML, /sudah ada/);

  l.nilai["#supplier-nama"].value = "CV Baru";
  l.nilai["#supplier-kontak"].value = "0812";
  l.kirimSupplier();
  await giliran();
  assert.equal(p.log.supplier.length, 1);
  assert.equal(p.log.supplier[0].nama, "CV Baru");
  assert.match(l.akar.innerHTML, /Supplier CV Baru disimpan/);
  assert.match(l.akar.innerHTML, /<td data-label="Nama">CV Baru<\/td>/);
  assert.equal(l.nilai["#supplier-nama"].value, "");
  assert.equal(p.log.muat, 2);
});

test("layar: simpan supplier belum pasti memakai kunci yang sama dan menolak isian yang berubah", async () => {
  const p = klienPalsu({
    buatSupplier: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Server error.", 500);
      return { id: "9", nama: arg.nama, kontak: "", alamat: "", aktif: true };
    },
  });
  const l = layarPalsu({ klien: p.klien });
  await giliran();
  l.klikTab("supplier");

  l.nilai["#supplier-nama"].value = "CV Baru";
  l.kirimSupplier();
  await giliran();
  assert.match(l.akar.innerHTML, /Supplier mungkin sudah tercatat/);

  l.nilai["#supplier-nama"].value = "CV Lain";
  l.kirimSupplier();
  await giliran();
  assert.equal(p.log.supplier.length, 1);
  assert.match(l.akar.innerHTML, /Penyimpanan supplier sebelumnya belum dipastikan/);

  l.nilai["#supplier-nama"].value = "CV Baru";
  l.kirimSupplier();
  await giliran();
  assert.equal(p.log.supplier.length, 2);
  assert.equal(p.log.supplier[1].kunci, p.log.supplier[0].kunci);
});
