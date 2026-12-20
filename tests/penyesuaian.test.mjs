import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  htmlMasuk, htmlOpname, idFisik, itemOpname, klienPenyesuaian, pesanMasuk, pesanOpname, pilihId, stateMasukAwal, stateOpnameAwal,
  tandaMasuk, tandaOpname, validasiMasuk, validasiOpname,
} from "../app/penyesuaian.js";
import { htmlStokLayar, pasangLayarStok, stateAwal } from "../app/stok.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const stok = [
  { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", stok: 120, stokMin: 50 },
  { id: "4", barcode: "8992761111111", nama: "Aqua <b>600ml</b>", stok: 240, stokMin: 100 },
  { id: "5", barcode: "8998866200011", nama: "Beras Rojolele 5kg", stok: 4, stokMin: 10 },
];

const hasilMasuk = { id: 31, nama: "Aqua <b>600ml</b>", jumlah: 24, stokSetelah: 264 };
const hasilOpname = {
  id: 7,
  waktu: "2025-05-12T05:00:00Z",
  item: [
    { produkId: 1, barcode: "8991002101234", nama: "Indomie Goreng 85g", stokSistem: 120, stokFisik: 118, selisih: -2 },
    { produkId: 5, barcode: "8998866200011", nama: "Beras Rojolele 5kg", stokSistem: 4, stokFisik: 4, selisih: 0 },
  ],
};

test("validasiMasuk: barang, jumlah bulat positif, dan panjang keterangan", () => {
  const ok = { barang: "4", jumlah: " 24 ", keterangan: "SJ-001" };
  assert.deepEqual(validasiMasuk(ok, { stok }), {});
  assert.match(validasiMasuk({ ...ok, barang: "" }, { stok }).barang, /Pilih barang/);
  assert.match(validasiMasuk({ ...ok, barang: "99" }, { stok }).barang, /tidak ditemukan/);
  assert.match(validasiMasuk({ ...ok, jumlah: "" }, { stok }).jumlah, /wajib diisi/);
  for (const salah of ["0", "-3", "1.5", "1,5", "abc", "1e3"]) {
    assert.match(validasiMasuk({ ...ok, jumlah: salah }, { stok }).jumlah, /bilangan bulat lebih dari 0/, salah);
  }
  assert.match(validasiMasuk({ ...ok, jumlah: "1000000" }, { stok }).jumlah, /maksimal 999999/);
  assert.deepEqual(validasiMasuk({ ...ok, jumlah: "999999" }, { stok }), {});
  assert.deepEqual(validasiMasuk({ ...ok, keterangan: "x".repeat(200) }, { stok }), {});
  assert.match(validasiMasuk({ ...ok, keterangan: "x".repeat(201) }, { stok }).keterangan, /maksimal 200/);
});

test("validasiOpname: baris kosong dilewati, stok fisik 0 sah, sedikitnya satu baris terisi", () => {
  assert.deepEqual(validasiOpname({ fisik: { 1: "118", 4: "", 5: "0" }, catatan: "" }, { stok }), {});
  assert.match(validasiOpname({ fisik: { 1: "", 4: "  " } }, { stok }).umum, /sedikitnya satu barang/);
  assert.match(validasiOpname({ fisik: {} }, { stok }).umum, /sedikitnya satu barang/);
  const salah = validasiOpname({ fisik: { 1: "-1", 4: "2.5", 5: "7" } }, { stok });
  assert.deepEqual(Object.keys(salah.fisik), ["1", "4"]);
  assert.match(salah.fisik["1"], /bilangan bulat 0 atau lebih/);
  assert.equal(salah.umum, undefined);
  assert.match(validasiOpname({ fisik: { 1: "1000000" } }, { stok }).fisik["1"], /maksimal 999999/);
  assert.match(validasiOpname({ fisik: { 1: "1" }, catatan: "x".repeat(201) }, { stok }).catatan, /maksimal 200/);
  // Id yang tidak lagi ada di stok diabaikan.
  assert.match(validasiOpname({ fisik: { 99: "5" } }, { stok }).umum, /sedikitnya satu barang/);
});

test("itemOpname dan tanda: hanya baris terisi, urutan mengikuti stok, tanda berubah bila isian berubah", () => {
  const item = itemOpname({ 5: " 4 ", 1: "118", 4: "" }, stok);
  assert.deepEqual(item, [{ produkId: "1", stokFisik: 118 }, { produkId: "5", stokFisik: 4 }]);
  assert.equal(tandaOpname(item, " a "), tandaOpname(item, "a"));
  assert.notEqual(tandaOpname(item, "a"), tandaOpname([{ produkId: "1", stokFisik: 117 }, item[1]], "a"));
  assert.equal(tandaMasuk({ barang: "4", jumlah: " 24 ", keterangan: " x " }), tandaMasuk({ barang: "4", jumlah: "24", keterangan: "x" }));
  assert.notEqual(tandaMasuk({ barang: "4", jumlah: "24" }), tandaMasuk({ barang: "4", jumlah: "25" }));
});

test("pesan galat: hasil pasti dibedakan dari yang belum pasti", () => {
  assert.match(pesanMasuk(new GalatApi("x", 409)), /Stok dimuat ulang/);
  assert.match(pesanMasuk(new GalatApi("Server error.", 500)), /Server error\. Stok masuk mungkin sudah tercatat/);
  assert.match(pesanMasuk(new GalatApi("Tidak dapat terhubung.", 0)), /mungkin sudah tercatat/);
  assert.equal(pesanMasuk(new GalatApi("Isian tidak valid.", 422)), "Isian tidak valid.");
  assert.match(pesanOpname(new GalatApi("x", 409)), /hitung ulang/);
  assert.match(pesanOpname(new GalatApi("Server error.", 502)), /Opname mungkin sudah tercatat/);
  assert.equal(pesanOpname(new GalatApi("Tidak punya hak akses.", 403)), "Tidak punya hak akses.");
});

test("klien penyesuaian: rute, token, badan, dan normalisasi respons", async () => {
  const fm = fetchPalsu(201, hasilMasuk);
  const klien = klienPenyesuaian({ token: "tkn", fetchImpl: fm, baseUrl: "http://api" });
  const masuk = await klien.catatMasuk({ kunci: "k1", produkId: "4", jumlah: " 24 ", keterangan: " SJ-001 " });
  assert.equal(fm.panggilan[0].url, "http://api/api/stok/masuk");
  assert.equal(fm.panggilan[0].opsi.method, "POST");
  assert.equal(fm.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(JSON.parse(fm.panggilan[0].opsi.body), { kunci: "k1", produkId: "4", jumlah: 24, keterangan: "SJ-001" });
  assert.deepEqual(masuk, { id: "31", nama: "Aqua <b>600ml</b>", jumlah: 24, stokSetelah: 264 });
  await klien.catatMasuk({ kunci: "k2", produkId: "4", jumlah: "1", keterangan: "  " });
  assert.deepEqual(JSON.parse(fm.panggilan[1].opsi.body), { kunci: "k2", produkId: "4", jumlah: 1 });

  const fo = fetchPalsu(201, hasilOpname);
  const kl = klienPenyesuaian({ token: "tkn", fetchImpl: fo });
  const item = [{ produkId: "1", stokFisik: 118 }, { produkId: "5", stokFisik: 4 }];
  const opname = await kl.catatOpname({ kunci: "k3", item, catatan: " akhir bulan " });
  assert.equal(fo.panggilan[0].url, "/api/stok/opname");
  assert.equal(fo.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(fo.panggilan[0].opsi.body), { kunci: "k3", item, catatan: "akhir bulan" });
  assert.equal(opname.id, "7");
  assert.deepEqual(opname.item[0], { produkId: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", stokSistem: 120, stokFisik: 118, selisih: -2 });
  await kl.catatOpname({ kunci: "k4", item });
  assert.deepEqual(JSON.parse(fo.panggilan[1].opsi.body), { kunci: "k4", item });
});

test("klien penyesuaian: respons tidak valid ditolak, galat status diteruskan", async () => {
  const rusakMasuk = [
    null, {}, { ...hasilMasuk, id: null }, { ...hasilMasuk, nama: 5 }, { ...hasilMasuk, jumlah: 0 }, { ...hasilMasuk, jumlah: 1.5 },
    { ...hasilMasuk, jumlah: true }, { ...hasilMasuk, stokSetelah: "x" }, { ...hasilMasuk, stokSetelah: null },
  ];
  for (const badan of rusakMasuk) {
    await assert.rejects(
      klienPenyesuaian({ token: "t", fetchImpl: fetchPalsu(201, badan) }).catatMasuk({ kunci: "k", produkId: "4", jumlah: "24" }),
      (err) => err instanceof GalatApi && /tidak valid/.test(err.message),
      JSON.stringify(badan),
    );
  }
  const baris = hasilOpname.item[0];
  const rusakOpname = [
    null, {}, { ...hasilOpname, id: undefined }, { ...hasilOpname, waktu: "kemarin" }, { ...hasilOpname, item: [] }, { ...hasilOpname, item: "x" },
    { ...hasilOpname, item: [baris, null] },
    { ...hasilOpname, item: [{ ...baris, produkId: null }] },
    { ...hasilOpname, item: [{ ...baris, nama: undefined }] },
    { ...hasilOpname, item: [{ ...baris, barcode: null }] },
    { ...hasilOpname, item: [{ ...baris, stokSistem: "x" }] },
    { ...hasilOpname, item: [{ ...baris, stokFisik: 1.5, selisih: -118.5 }] },
    { ...hasilOpname, item: [{ ...baris, stokFisik: -1, selisih: -121 }] },
    { ...hasilOpname, item: [{ ...baris, selisih: -3 }] },
    { ...hasilOpname, item: [{ ...baris, selisih: "" }] },
  ];
  for (const badan of rusakOpname) {
    await assert.rejects(
      klienPenyesuaian({ token: "t", fetchImpl: fetchPalsu(201, badan) }).catatOpname({ kunci: "k", item: [{ produkId: "1", stokFisik: 118 }] }),
      (err) => err instanceof GalatApi && /tidak valid/.test(err.message),
      JSON.stringify(badan),
    );
  }
  await assert.rejects(
    klienPenyesuaian({ token: "t", fetchImpl: fetchPalsu(403, {}) }).catatMasuk({ kunci: "k", produkId: "4", jumlah: "1" }),
    (err) => err.status === 403 && /hak akses/.test(err.message),
  );
  await assert.rejects(
    klienPenyesuaian({ token: "t", fetchImpl: fetchPalsu(422, {}) }).catatOpname({ kunci: "k", item: [] }),
    (err) => err.status === 422,
  );
});

test("pilihId: id dari server di-escape untuk selektor atribut", () => {
  assert.equal(pilihId(idFisik("4")), '[id="opname-fisik-4"]');
  assert.equal(pilihId('a"b\\c'), '[id="a\\"b\\\\c"]');
  assert.equal(pilihId("a\nb\tc\u007f"), '[id="a\\a b\\9 c\\7f "]');
});

const dasarMasuk = (lebih = {}) => ({ masuk: stateMasukAwal(), stok, cabang: "Toko A", sibuk: false, ...lebih });
const dasarOpname = (lebih = {}) => ({ opname: stateOpnameAwal(), stok, cabang: "Toko A", sibuk: false, ...lebih });

test("htmlMasuk: memuat, belum dimuat, formulir dengan isian dan galat, tanpa barang", () => {
  assert.match(htmlMasuk(dasarMasuk({ stok: null, sibuk: true })), /Memuat stok/);
  const belum = htmlMasuk(dasarMasuk({ stok: null }));
  assert.match(belum, /Stok belum dimuat/);
  assert.match(belum, /data-aksi="masuk-muat"/);

  const html = htmlMasuk(dasarMasuk());
  assert.match(html, /Catat Stok Masuk ke Toko A/);
  assert.match(html, /id="form-masuk"/);
  assert.match(html, /id="masuk-barang"/);
  assert.match(html, /id="masuk-jumlah"/);
  assert.match(html, /id="masuk-keterangan"/);
  assert.match(html, /Aqua &lt;b&gt;600ml&lt;\/b&gt; \(stok 240\)/);
  assert.doesNotMatch(html, /<b>600ml<\/b>/);
  assert.match(html, /<button type="submit" class="btn primary">Catat Stok Masuk<\/button>/);
  assert.match(html, /<button type="button" class="btn" data-aksi="masuk-muat">Muat Ulang<\/button>/);
  assert.match(htmlMasuk(dasarMasuk({ sibuk: true })), /class="btn" disabled data-aksi="masuk-muat">/);

  const m = stateMasukAwal();
  m.form = { barang: "4", jumlah: "24", keterangan: "SJ <1>" };
  m.galatForm = { jumlah: "Jumlah salah." };
  const terisi = htmlMasuk(dasarMasuk({ masuk: m }));
  assert.match(terisi, /<option value="4" selected>/);
  assert.match(terisi, /value="24"/);
  assert.match(terisi, /value="SJ &lt;1&gt;"/);
  assert.match(terisi, />Jumlah salah\.</);

  assert.match(htmlMasuk(dasarMasuk({ sibuk: true })), /<button type="submit" class="btn primary" disabled>/);
  const kosong = htmlMasuk(dasarMasuk({ stok: [] }));
  assert.match(kosong, /Belum ada barang di cabang ini/);
  assert.match(kosong, /<button type="submit" class="btn primary" disabled>/);
});

test("htmlOpname: tabel isian per barang, galat per baris dan umum, hasil dengan selisih", () => {
  assert.match(htmlOpname(dasarOpname({ stok: null })), /data-aksi="opname-muat"/);

  const html = htmlOpname(dasarOpname());
  assert.match(html, /Stok Opname Toko A/);
  assert.match(html, /id="form-opname"/);
  assert.match(html, /id="opname-fisik-1"/);
  assert.match(html, /id="opname-fisik-4"[^>]*aria-label="Stok fisik Aqua &lt;b&gt;600ml&lt;\/b&gt;"/);
  assert.match(html, /<td data-label="Stok Sistem">240<\/td>/);
  assert.match(html, /id="opname-catatan"/);
  assert.doesNotMatch(html, /Hasil Opname Terakhir/);
  assert.doesNotMatch(html, /<b>600ml<\/b>/);

  const o = stateOpnameAwal();
  o.fisik = { 1: "118", 4: "abc" };
  o.catatan = "akhir <bulan>";
  o.galatForm = { fisik: { 4: "Stok fisik harus bilangan bulat." }, umum: "Isi stok fisik sedikitnya satu barang." };
  const salah = htmlOpname(dasarOpname({ opname: o }));
  assert.match(salah, /id="opname-fisik-1"[^>]*value="118"/);
  assert.match(salah, /id="galat-opname-fisik-4" role="alert">Stok fisik harus bilangan bulat\./);
  assert.match(salah, /id="galat-opname-fisik-1" role="alert"><\/span>/);
  assert.match(salah, /Opname belum bisa dicatat/);
  assert.match(salah, /value="akhir &lt;bulan&gt;"/);

  const hasil = { id: "7", waktu: hasilOpname.waktu, item: hasilOpname.item.map((i) => ({ ...i, produkId: String(i.produkId) })) };
  const selesai = htmlOpname(dasarOpname({ opname: { ...stateOpnameAwal(), hasil } }));
  assert.match(selesai, /Hasil Opname Terakhir · 12\/05\/2025 12:00/);
  assert.match(selesai, /<td data-label="Selisih">-2<\/td>/);
  assert.match(selesai, /<td data-label="Selisih">0<\/td>/);
  assert.match(selesai, /<b>2<\/b><span>Barang dihitung<\/span>/);
  assert.match(selesai, /<b>1<\/b><span>Barang berselisih<\/span>/);
  assert.match(selesai, /<b>-2<\/b><span>Total selisih<\/span>/);

  assert.match(htmlOpname(dasarOpname({ sibuk: true })), /id="opname-fisik-1"[^>]* disabled>/);
  assert.match(htmlOpname(dasarOpname({ stok: [] })), /<button type="submit" class="btn primary" disabled>Catat Opname<\/button>/);
});

test("tab Stok Masuk dan Stok Opname hanya ada bila klien penyesuaian diberikan", () => {
  assert.doesNotMatch(htmlStokLayar(stateAwal()), /data-tab="masuk"/);
  assert.doesNotMatch(htmlStokLayar(stateAwal()), /data-tab="opname"/);
  const aktif = htmlStokLayar(stateAwal({ penyesuaianAktif: true }));
  assert.match(aktif, /data-tab="masuk"[^>]*>Stok Masuk</);
  assert.match(aktif, /data-tab="opname"[^>]*>Stok Opname</);
  // Tanpa klien, tab masuk/opname jatuh kembali ke tab stok.
  assert.match(htmlStokLayar({ ...stateAwal(), tab: "masuk", stok: [] }), /Belum ada data stok/);
  assert.match(htmlStokLayar({ ...stateAwal(), tab: "opname", stok: [] }), /Belum ada data stok/);
  assert.match(htmlStokLayar({ ...stateAwal({ penyesuaianAktif: true }), tab: "masuk", stok }), /id="form-masuk"/);
  assert.match(htmlStokLayar({ ...stateAwal({ penyesuaianAktif: true }), tab: "opname", stok }), /id="form-opname"/);
});

// DOM minimal: hanya yang dipakai layar stok; mendukung selektor `#id` dan `[id="id"]`.
function layarPalsu({ klien, klienPenyesuaian: kp, konfirmasi = () => true, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const kolom = {};
  const el = (id) => (kolom[id] ??= { value: "" });
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => {
      const id = sel.startsWith("#") ? sel.slice(1) : sel.match(/^\[id="(.*)"\]$/)?.[1];
      return id && akar.innerHTML.includes(`id="${id}"`) ? el(id) : null;
    },
    contains: () => true,
  };
  const wadah = { ownerDocument: { createElement: () => akar }, replaceChildren() {} };
  pasangLayarStok({
    wadah, klien, klienPenyesuaian: kp, profil: { cabang: "Toko A" }, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir, konfirmasi,
  });
  const klikTab = (id) => pendengar.click({ target: { closest: (s) => (s === "button[data-tab]" ? { dataset: { tab: id } } : null) } });
  const klikAksi = (aksi) => pendengar.click({ target: { closest: (s) => (s === "button[data-aksi]" ? { dataset: { aksi } } : null) } });
  const kirim = (id) => pendengar.submit({ preventDefault() {}, target: { id } });
  const isiMasuk = ({ barang, jumlah, keterangan = "" }) => {
    el("masuk-barang").value = barang;
    el("masuk-jumlah").value = jumlah;
    el("masuk-keterangan").value = keterangan;
  };
  const isiOpname = (fisik, catatan = "") => {
    for (const [id, nilai] of Object.entries(fisik)) el(idFisik(id)).value = nilai;
    el("opname-catatan").value = catatan;
  };
  return { akar, el, klikTab, klikAksi, isiMasuk, isiOpname, kirimMasuk: () => kirim("form-masuk"), kirimOpname: () => kirim("form-opname") };
}

const giliran = () => new Promise((r) => setImmediate(r));

const normalHasilOpname = { id: "7", waktu: hasilOpname.waktu, item: hasilOpname.item.map((i) => ({ ...i, produkId: String(i.produkId) })) };

// Klien palsu dengan stok yang berubah mengikuti pencatatan.
function klienPalsu({ masuk, opname } = {}) {
  const log = { masuk: [], opname: [], muatStok: 0 };
  let daftar = stok;
  const klien = { daftarStok: async () => { log.muatStok += 1; return daftar; }, daftarMutasi: async () => [] };
  const kp = {
    catatMasuk: async (arg) => {
      log.masuk.push(arg);
      if (masuk) return masuk(arg, log.masuk.length);
      daftar = daftar.map((s) => (s.id === arg.produkId ? { ...s, stok: s.stok + Number(arg.jumlah) } : s));
      return { id: "31", nama: "Aqua <b>600ml</b>", jumlah: Number(arg.jumlah), stokSetelah: 264 };
    },
    catatOpname: async (arg) => {
      log.opname.push(arg);
      if (opname) return opname(arg, log.opname.length);
      return normalHasilOpname;
    },
  };
  return { klien, kp, log };
}

async function bukaTab(tab, opsi) {
  const p = klienPalsu(opsi);
  const pertanyaan = [];
  const l = layarPalsu({
    klien: p.klien,
    klienPenyesuaian: p.kp,
    konfirmasi: (t) => { pertanyaan.push(t); return opsi?.setuju ?? true; },
  });
  await giliran();
  l.klikTab(tab);
  return { p, l, pertanyaan };
}

test("layar: stok masuk divalidasi, dikonfirmasi, dicatat, lalu isian direset dan stok dimuat ulang", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, klienPenyesuaian: p.kp, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();
  l.klikTab("masuk");
  assert.match(l.akar.innerHTML, /id="form-masuk"/);

  l.isiMasuk({ barang: "4", jumlah: "0" });
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 0);
  assert.equal(pertanyaan.length, 0);
  assert.match(l.akar.innerHTML, /bilangan bulat lebih dari 0/);

  l.isiMasuk({ barang: "4", jumlah: " 24 ", keterangan: " SJ-001 " });
  l.kirimMasuk();
  await giliran();
  assert.equal(pertanyaan.length, 1);
  assert.match(pertanyaan[0], /Catat stok masuk 24 Aqua <b>600ml<\/b>\? Stok Toko A langsung bertambah/);
  assert.equal(p.log.masuk.length, 0, "ditolak di konfirmasi");

  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 1);
  assert.deepEqual({ ...p.log.masuk[0], kunci: "x" }, { kunci: "x", produkId: "4", jumlah: "24", keterangan: " SJ-001 " });
  assert.match(l.akar.innerHTML, /Stok masuk 24 Aqua &lt;b&gt;600ml&lt;\/b&gt; dicatat\. Stok sekarang 264\./);
  assert.equal(p.log.muatStok, 2);
  assert.equal(l.el("masuk-barang").value, "");
  assert.equal(l.el("masuk-jumlah").value, "");
  assert.equal(l.el("masuk-keterangan").value, "");
});

test("layar: stok masuk belum pasti memakai kunci yang sama dan menolak isian yang berubah", async () => {
  const { p, l } = await bukaTab("masuk", {
    masuk: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return { id: "31", nama: "Aqua", jumlah: 24, stokSetelah: 264 };
    },
  });
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  assert.match(l.akar.innerHTML, /Stok masuk mungkin sudah tercatat/);
  assert.match(l.akar.innerHTML, /data-aksi="masuk-muat"/, "tombol Muat Ulang tersedia untuk melepas kunci");
  assert.equal(p.log.muatStok, 2, "stok dimuat ulang setelah galat");

  l.isiMasuk({ barang: "4", jumlah: "25" });
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 1);
  assert.match(l.akar.innerHTML, /Pencatatan sebelumnya belum dipastikan/);

  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 2);
  assert.equal(p.log.masuk[1].kunci, p.log.masuk[0].kunci);
  assert.match(l.akar.innerHTML, /dicatat\. Stok sekarang 264/);

  l.isiMasuk({ barang: "4", jumlah: "1" });
  l.kirimMasuk();
  await giliran();
  assert.notEqual(p.log.masuk[2].kunci, p.log.masuk[0].kunci);
});

test("layar: stok masuk ditolak pasti membuat kunci baru; Muat Ulang melepas kunci yang belum pasti", async () => {
  const { p, l } = await bukaTab("masuk", {
    masuk: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Data bentrok.", 409);
      if (ke === 2) throw new GalatApi("Server error.", 500);
      return { id: "31", nama: "Aqua", jumlah: 1, stokSetelah: 2 };
    },
  });
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  assert.match(l.akar.innerHTML, /Barang tidak ditemukan atau data sudah berubah/);
  l.kirimMasuk();
  await giliran();
  assert.notEqual(p.log.masuk[1].kunci, p.log.masuk[0].kunci);

  l.isiMasuk({ barang: "4", jumlah: "10" });
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 2, "isian berbeda diblokir sampai dipastikan");
  l.klikAksi("masuk-muat");
  await giliran();
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 3);
  assert.notEqual(p.log.masuk[2].kunci, p.log.masuk[1].kunci);
});

test("layar: penolakan pasti setelah percobaan belum pasti melepas penanda sehingga isian lain boleh dikirim", async () => {
  const { p, l } = await bukaTab("masuk", {
    masuk: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Server error.", 500);
      if (ke === 2) throw new GalatApi("Isian tidak valid.", 422);
      return { id: "31", nama: "Aqua", jumlah: 1, stokSetelah: 2 };
    },
  });
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk[1].kunci, p.log.masuk[0].kunci);
  assert.match(l.akar.innerHTML, /Isian tidak valid\./);
  l.isiMasuk({ barang: "4", jumlah: "10" });
  l.kirimMasuk();
  await giliran();
  assert.equal(p.log.masuk.length, 3);
  assert.notEqual(p.log.masuk[2].kunci, p.log.masuk[1].kunci);
});

test("layar: gagal memuat ulang stok setelah stok masuk tercatat tidak menutupi hasilnya", async () => {
  let muat = 0;
  const klien = {
    daftarStok: async () => {
      muat += 1;
      if (muat === 2) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return stok;
    },
  };
  const kp = { catatMasuk: async () => ({ id: "31", nama: "Aqua", jumlah: 24, stokSetelah: 264 }) };
  const l = layarPalsu({ klien, klienPenyesuaian: kp });
  await giliran();
  l.klikTab("masuk");
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  assert.match(l.akar.innerHTML, /Stok masuk 24 Aqua dicatat/);
  assert.match(l.akar.innerHTML, /Stok gagal dimuat ulang/);
  assert.doesNotMatch(l.akar.innerHTML, /Tidak dapat terhubung/);
});

test("layar: opname divalidasi, dikonfirmasi, dicatat dengan baris terisi saja, lalu hasil selisih tampil", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, klienPenyesuaian: p.kp, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();
  l.klikTab("opname");
  assert.match(l.akar.innerHTML, /id="opname-fisik-5"/);

  l.kirimOpname();
  await giliran();
  assert.match(l.akar.innerHTML, /Isi stok fisik sedikitnya satu barang/);

  l.isiOpname({ 1: "-1", 5: "4" });
  l.kirimOpname();
  await giliran();
  assert.equal(pertanyaan.length, 0);
  assert.equal(p.log.opname.length, 0);
  assert.match(l.akar.innerHTML, /bilangan bulat 0 atau lebih/);
  assert.match(l.akar.innerHTML, /id="opname-fisik-5"[^>]*value="4"/, "isian dipertahankan setelah galat");

  l.isiOpname({ 1: " 118 ", 5: "4" }, " akhir bulan ");
  l.kirimOpname();
  await giliran();
  assert.equal(pertanyaan.length, 1);
  assert.match(pertanyaan[0], /Catat opname 2 barang \(1 berbeda dari stok sistem\)\? Stok Toko A langsung disesuaikan ke stok fisik/);
  assert.equal(p.log.opname.length, 0, "ditolak di konfirmasi");

  l.kirimOpname();
  await giliran();
  assert.equal(p.log.opname.length, 1);
  assert.deepEqual({ ...p.log.opname[0], kunci: "x" }, {
    kunci: "x", item: [{ produkId: "1", stokFisik: 118 }, { produkId: "5", stokFisik: 4 }], catatan: " akhir bulan ",
  });
  assert.match(l.akar.innerHTML, /Opname dicatat: 2 barang, 1 berselisih\./);
  assert.match(l.akar.innerHTML, /Hasil Opname Terakhir/);
  assert.match(l.akar.innerHTML, /<td data-label="Selisih">-2<\/td>/);
  assert.equal(p.log.muatStok, 2);
  assert.equal(l.el(idFisik("1")).value, "");
  assert.equal(l.el(idFisik("5")).value, "");
  assert.equal(l.el("opname-catatan").value, "");
  assert.doesNotMatch(l.akar.innerHTML, /value="118"/);
});

test("layar: opname belum pasti memakai kunci yang sama dan menolak isian yang berubah; Muat Ulang melepasnya", async () => {
  const { p, l } = await bukaTab("opname", {
    opname: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Server error.", 500);
      if (ke === 2) throw new GalatApi("Server error.", 500);
      return normalHasilOpname;
    },
  });
  l.isiOpname({ 1: "118" });
  l.kirimOpname();
  await giliran();
  assert.match(l.akar.innerHTML, /Opname mungkin sudah tercatat/);
  assert.equal(p.log.muatStok, 2);

  l.isiOpname({ 1: "117" });
  l.kirimOpname();
  await giliran();
  assert.equal(p.log.opname.length, 1);
  assert.match(l.akar.innerHTML, /Opname sebelumnya belum dipastikan/);

  l.isiOpname({ 1: "118" });
  l.kirimOpname();
  await giliran();
  assert.equal(p.log.opname.length, 2);
  assert.equal(p.log.opname[1].kunci, p.log.opname[0].kunci);

  l.isiOpname({ 1: "117" });
  l.klikAksi("opname-muat");
  await giliran();
  l.kirimOpname();
  await giliran();
  assert.equal(p.log.opname.length, 3);
  assert.notEqual(p.log.opname[2].kunci, p.log.opname[0].kunci);
  assert.match(l.akar.innerHTML, /Hasil Opname Terakhir/);
});

test("layar: opname ditolak pasti menampilkan pesan dan mempertahankan isian", async () => {
  const { p, l } = await bukaTab("opname", { opname: () => { throw new GalatApi("Data bentrok.", 409); } });
  l.isiOpname({ 1: "118" });
  l.kirimOpname();
  await giliran();
  assert.match(l.akar.innerHTML, /Data sudah berubah saat opname dicatat/);
  assert.match(l.akar.innerHTML, /id="opname-fisik-1"[^>]*value="118"/);
  assert.equal(p.log.muatStok, 2);
  assert.doesNotMatch(l.akar.innerHTML, /Hasil Opname Terakhir/);
});

test("layar: 401 saat mencatat mengakhiri sesi", async () => {
  let sesiBerakhir = 0;
  const p = klienPalsu({ masuk: () => { throw new GalatApi("Sesi berakhir. Silakan masuk lagi.", 401); } });
  const l = layarPalsu({ klien: p.klien, klienPenyesuaian: p.kp, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.klikTab("masuk");
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  assert.equal(sesiBerakhir, 1);
  assert.equal(p.log.muatStok, 1, "tidak memuat ulang setelah 401");
});

test("layar: tanpa klien penyesuaian, tab dan aksi masuk/opname diabaikan", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien });
  await giliran();
  l.klikTab("masuk");
  assert.match(l.akar.innerHTML, /data-tab="stok" aria-selected="true"/);
  l.klikAksi("masuk-muat");
  l.klikAksi("opname-muat");
  l.kirimMasuk();
  l.kirimOpname();
  await giliran();
  assert.equal(p.log.muatStok, 1);
  assert.equal(p.log.masuk.length, 0);
  assert.equal(p.log.opname.length, 0);
});

test("layar: pencatatan menyegarkan Riwayat Mutasi saat dibuka lagi", async () => {
  const diminta = [];
  const p = klienPalsu();
  p.klien.daftarMutasi = async (f) => { diminta.push(f); return []; };
  const l = layarPalsu({ klien: p.klien, klienPenyesuaian: p.kp });
  await giliran();
  l.klikTab("mutasi");
  await giliran();
  assert.equal(diminta.length, 1);
  l.klikTab("masuk");
  l.isiMasuk({ barang: "4", jumlah: "24" });
  l.kirimMasuk();
  await giliran();
  l.klikTab("mutasi");
  await giliran();
  assert.equal(diminta.length, 2);
});
