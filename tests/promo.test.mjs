import assert from "node:assert/strict";
import test from "node:test";
import { bolehAkses } from "../app/auth.js";
import { GalatApi } from "../app/cabang.js";
import {
  besarPromo, htmlPromo, klienPromo, labelPromo, pasangLayarMaster, pasangLayarPromo, periode, pesanPromo, pesanStatus,
  stateAwal, statusPromo, tandaPromo, validasiPromo,
} from "../app/promo.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const HARI = "2025-05-12";
const SEKARANG = () => Date.parse("2025-05-12T03:00:00Z");
const produk = [
  { id: "7", barcode: "8993675011112", nama: "Minyak Bimoli 2L", hargaBeli: 36500, hargaJual: 41000, stokMin: 15, aktif: true },
  { id: "8", barcode: "8998866200011", nama: "Beras Rojolele 5kg", hargaBeli: 68000, hargaJual: 76000, stokMin: 10, aktif: true },
  { id: "9", barcode: "8991002101234", nama: "Indomie <b>Goreng</b>", hargaBeli: 2900, hargaJual: 3500, stokMin: 50, aktif: false },
];
const promoBimoli = { id: "1", produkId: "7", produk: "Minyak Bimoli 2L", jenis: "persen", nilai: 10, mulai: "2025-05-10", selesai: "2025-05-20", aktif: true };
const promoBeras = { id: "2", produkId: "8", produk: "Beras Rojolele 5kg", jenis: "nominal", nilai: 5000, mulai: "2025-05-01", selesai: "2025-05-31", aktif: true };

test("layar master (promo) hanya untuk Owner", () => {
  assert.equal(bolehAkses("owner", "master"), true);
  assert.equal(bolehAkses("kepala_toko", "master"), false);
  assert.equal(bolehAkses("kasir", "master"), false);
});

test("periode dan label mengikuti format prototipe", () => {
  assert.equal(periode("2025-05-10", "2025-05-20"), "10–20 Mei 2025");
  assert.equal(periode("2025-05-01", "2025-05-31"), "1–31 Mei 2025");
  assert.equal(periode("2025-05-10", "2025-05-10"), "10 Mei 2025");
  assert.equal(periode("2025-04-28", "2025-05-03"), "28 April 2025 – 3 Mei 2025");
  assert.equal(periode("2024-12-20", "2025-01-05"), "20 Desember 2024 – 5 Januari 2025");
  assert.equal(periode("rusak", "2025-05-03"), "–");
  assert.equal(labelPromo(promoBimoli), "Diskon 10% Minyak Bimoli 2L • 10–20 Mei 2025");
  assert.equal(labelPromo(promoBeras), "Potongan Rp5.000 Beras Rojolele 5kg • 1–31 Mei 2025");
  assert.equal(besarPromo(promoBeras), "Potongan Rp5.000");
});

test("statusPromo: berjalan, terjadwal, berakhir, nonaktif (batas tanggal termasuk)", () => {
  assert.equal(statusPromo(promoBimoli, "2025-05-09"), "terjadwal");
  assert.equal(statusPromo(promoBimoli, "2025-05-10"), "berjalan");
  assert.equal(statusPromo(promoBimoli, "2025-05-20"), "berjalan");
  assert.equal(statusPromo(promoBimoli, "2025-05-21"), "berakhir");
  assert.equal(statusPromo({ ...promoBimoli, aktif: false }, "2025-05-12"), "nonaktif");
});

test("validasiPromo: isian wajib, batas persen, potongan di bawah harga jual, tanggal", () => {
  const ok = { produk: "7", jenis: "persen", nilai: "10", mulai: HARI, selesai: "2025-05-20" };
  const konteks = { produk, hari: HARI };
  assert.deepEqual(validasiPromo(ok, konteks), {});
  assert.deepEqual(
    Object.keys(validasiPromo({ produk: "", jenis: "", nilai: "", mulai: "", selesai: "" }, konteks)).sort(),
    ["jenis", "mulai", "nilai", "produk", "selesai"],
  );
  assert.match(validasiPromo({ ...ok, produk: "99" }, konteks).produk, /tidak ditemukan/);
  assert.match(validasiPromo({ ...ok, produk: "9" }, konteks).produk, /tidak ditemukan/);

  for (const nilai of ["0", "-1", "1.5", "abc", "1e2"]) assert.match(validasiPromo({ ...ok, nilai }, konteks).nilai, /bilangan bulat/, nilai);
  assert.match(validasiPromo({ ...ok, nilai: "100" }, konteks).nilai, /maksimal 99%/);
  assert.equal(validasiPromo({ ...ok, nilai: "99" }, konteks).nilai, undefined);

  const nominal = { ...ok, jenis: "nominal" };
  assert.equal(validasiPromo({ ...nominal, nilai: "40999" }, konteks).nilai, undefined);
  assert.match(validasiPromo({ ...nominal, nilai: "41000" }, konteks).nilai, /lebih kecil dari harga jual Rp41\.000/);
  assert.match(validasiPromo({ ...nominal, nilai: "x" }, konteks).nilai, /Potongan harus bilangan bulat/);

  assert.match(validasiPromo({ ...ok, mulai: "2025-02-30" }, konteks).mulai, /tanggal yang valid/);
  assert.match(validasiPromo({ ...ok, selesai: "2025-05-11" }, konteks).selesai, /sebelum tanggal mulai/);
  assert.match(validasiPromo({ ...ok, mulai: "2025-05-01", selesai: "2025-05-11" }, konteks).selesai, /sebelum hari ini/);
  assert.equal(validasiPromo({ ...ok, selesai: HARI }, konteks).selesai, undefined);
});

test("validasiPromo: promo aktif yang beririsan pada barang yang sama ditolak", () => {
  const konteks = { produk, hari: HARI, promo: [promoBimoli, { ...promoBeras, aktif: false }] };
  const dasar = { produk: "7", jenis: "persen", nilai: "5", mulai: "2025-05-20", selesai: "2025-05-25" };
  assert.match(validasiPromo(dasar, konteks).produk, /sudah punya promo aktif/);
  assert.match(validasiPromo({ ...dasar, mulai: "2025-05-05", selesai: "2025-05-10" }, { ...konteks, hari: "2025-05-01" }).produk, /sudah punya promo aktif/);
  assert.equal(validasiPromo({ ...dasar, mulai: "2025-05-21" }, konteks).produk, undefined);
  assert.equal(validasiPromo({ ...dasar, produk: "8", mulai: "2025-05-12" }, konteks).produk, undefined, "promo nonaktif tidak dihitung");
  assert.equal(validasiPromo({ ...dasar, produk: "8", mulai: "2025-05-12" }, { ...konteks, promo: [promoBeras] }).produk, "Barang ini sudah punya promo aktif pada rentang tanggal tersebut.");
});

test("klien: daftar dipetakan dan satu entri tidak valid menolak seluruh daftar", async () => {
  const f = fetchPalsu(200, [{ ...promoBimoli, id: 1, produkId: 7, nilai: "10" }, { ...promoBeras, aktif: undefined }]);
  const hasil = await klienPromo({ token: "tkn", fetchImpl: f }).daftarPromo();
  assert.equal(f.panggilan[0].url, "/api/promo");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [promoBimoli, promoBeras]);

  const rusak = [
    { ...promoBimoli, produk: " " }, { ...promoBimoli, jenis: "bogo" }, { ...promoBimoli, nilai: 0 }, { ...promoBimoli, nilai: 10.5 },
    { ...promoBimoli, nilai: 100 }, { ...promoBimoli, mulai: "2025-13-01" }, { ...promoBimoli, selesai: "2025-05-09" },
    { ...promoBimoli, produkId: null }, { ...promoBimoli, id: undefined }, null,
  ];
  for (const entri of rusak) {
    await assert.rejects(
      klienPromo({ token: "t", fetchImpl: fetchPalsu(200, [promoBimoli, entri]) }).daftarPromo(),
      { message: "Respons server tidak valid." },
      JSON.stringify(entri),
    );
  }
  await assert.rejects(klienPromo({ token: "t", fetchImpl: fetchPalsu(200, { a: 1 }) }).daftarPromo(), { message: "Respons server tidak valid." });
  await assert.rejects(klienPromo({ token: "t", fetchImpl: fetchPalsu(403, {}) }).daftarPromo(), (e) => e.status === 403);
});

test("klien: buat dan ubah status memakai rute dan body yang benar", async () => {
  const f = fetchPalsu(200, promoBimoli);
  const k = klienPromo({ token: "t", fetchImpl: f, baseUrl: "http://api" });
  const baru = await k.buatPromo({ kunci: "k-1", produkId: "7", jenis: "persen", nilai: "10", mulai: " 2025-05-10 ", selesai: "2025-05-20" });
  await k.ubahStatus("a/b", false);
  const [a, b] = f.panggilan;
  assert.equal(a.url, "http://api/api/promo");
  assert.equal(a.opsi.method, "POST");
  assert.deepEqual(JSON.parse(a.opsi.body), { kunci: "k-1", produkId: "7", jenis: "persen", nilai: 10, mulai: "2025-05-10", selesai: "2025-05-20" });
  assert.equal(a.opsi.headers["Content-Type"], "application/json");
  assert.equal(b.url, "http://api/api/promo/a%2Fb");
  assert.equal(b.opsi.method, "PATCH");
  assert.deepEqual(JSON.parse(b.opsi.body), { aktif: false });
  assert.deepEqual(baru, promoBimoli);
  await assert.rejects(
    klienPromo({ token: "t", fetchImpl: fetchPalsu(201, { id: 1 }) }).buatPromo({ kunci: "k", produkId: "7", jenis: "persen", nilai: "1", mulai: HARI, selesai: HARI }),
    { message: "Respons server tidak valid." },
  );
});

test("pesan galat: bentrok pasti, hasil tidak pasti, dan galat lain apa adanya", () => {
  assert.match(pesanPromo(new GalatApi("x", 409)), /sudah punya promo aktif/);
  assert.match(pesanPromo(new GalatApi("Tidak dapat terhubung.", 0)), /Tidak dapat terhubung\. Promo mungkin sudah tercatat/);
  assert.match(pesanPromo(new GalatApi("Gagal", 503)), /Promo mungkin sudah tercatat/);
  assert.equal(pesanPromo(new GalatApi("Data tidak valid.", 422)), "Data tidak valid.");
  assert.match(pesanStatus(new GalatApi("x", 404)), /tidak ditemukan atau bentrok/);
  assert.match(pesanStatus(new GalatApi("Gagal", 500)), /Periksa daftar promo/);
  assert.equal(pesanStatus(new GalatApi("Ditolak.", 403)), "Ditolak.");
});

const termuat = (ubah = {}) => ({ ...stateAwal({ sekarang: SEKARANG() }), promo: [promoBimoli, promoBeras], produk, ...ubah });

test("htmlPromo: ringkasan, Promo Aktif berformat prototipe, tabel, dan formulir", () => {
  const html = htmlPromo(termuat({
    promo: [promoBimoli, promoBeras, { ...promoBimoli, id: "3", mulai: "2025-06-01", selesai: "2025-06-30" }, { ...promoBimoli, id: "4", mulai: "2025-04-01", selesai: "2025-04-30" }, { ...promoBeras, id: "5", aktif: false }],
  }));
  assert.match(html, /<b>2<\/b><span>Promo berjalan<\/span>/);
  assert.match(html, /<b>1<\/b><span>Promo terjadwal<\/span>/);
  assert.match(html, /<li>Diskon 10% Minyak Bimoli 2L • 10–20 Mei 2025<\/li>/);
  assert.match(html, /<li>Potongan Rp5\.000 Beras Rojolele 5kg • 1–31 Mei 2025<\/li>/);
  assert.match(html, /<td data-label="Status">Terjadwal<\/td>/);
  assert.match(html, /<td data-label="Status">Berakhir<\/td>/);
  assert.match(html, /<td data-label="Status">Nonaktif<\/td>/);
  // Promo berakhir tidak punya tombol; yang lain punya.
  assert.equal((html.match(/data-aksi="promo-status"/g) ?? []).length, 4);
  assert.match(html, /data-aksi="promo-status" data-id="1" data-aktif="true">Nonaktifkan</);
  assert.match(html, /data-aksi="promo-status" data-id="5" data-aktif="false">Aktifkan</);
  assert.match(html, /id="form-promo"/);
  assert.match(html, /<label for="promo-nilai">Diskon \(%\)<\/label>/);
  assert.match(html, /<input id="promo-mulai" name="promo-mulai" type="date" value="2025-05-12"/);
  // Barang nonaktif tidak bisa dipromosikan.
  assert.match(html, /Minyak Bimoli 2L \(Rp41\.000\)/);
  assert.doesNotMatch(html, /Indomie/);
});

test("htmlPromo: isian dipertahankan, teks di-escape, label mengikuti jenis, keadaan kosong dan belum dimuat", () => {
  const html = htmlPromo(termuat({
    promo: [{ ...promoBimoli, produk: "<img src=x>" }],
    form: { produk: "8", jenis: "nominal", nilai: "<5>", mulai: HARI, selesai: "2025-05-20" },
    galatForm: { nilai: "Potongan harus bilangan bulat lebih dari 0.", produk: "Pilih barang." },
    galat: "Gagal <b>x</b>", info: "Tersimpan.",
  }));
  assert.match(html, /<option value="8" selected>/);
  assert.match(html, /<option value="nominal" selected>/);
  assert.match(html, /<label for="promo-nilai">Potongan \(Rp\)<\/label>/);
  assert.match(html, /value="&lt;5&gt;"/);
  assert.match(html, /Potongan harus bilangan bulat lebih dari 0\./);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /Gagal<\/b>Gagal &lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /Tersimpan\./);

  const kosong = htmlPromo(termuat({ promo: [] }));
  assert.match(kosong, /Tidak ada promo yang sedang berjalan\./);
  assert.match(kosong, /Belum ada promo\./);
  const tanpaBarang = htmlPromo(termuat({ produk: [produk[2]] }));
  assert.match(tanpaBarang, /<button type="submit" class="btn primary" disabled>Simpan Promo<\/button>/);

  const belum = htmlPromo({ ...stateAwal({ sekarang: SEKARANG() }), sibuk: true });
  assert.match(belum, /Memuat data promo/);
  assert.doesNotMatch(belum, /id="form-promo"/);
  assert.match(htmlPromo({ ...stateAwal({ sekarang: SEKARANG() }) }), /Tekan Muat Ulang/);
});

test("tandaPromo: sama untuk isian sama (spasi diabaikan), beda bila isian berubah", () => {
  const a = { produk: "7", jenis: "persen", nilai: "10", mulai: HARI, selesai: "2025-05-20" };
  assert.equal(tandaPromo(a), tandaPromo({ ...a, nilai: " 10 " }));
  assert.notEqual(tandaPromo(a), tandaPromo({ ...a, nilai: "11" }));
  assert.notEqual(tandaPromo(a), tandaPromo({ ...a, jenis: "nominal" }));
});

// DOM minimal: hanya yang dipakai layar promo. Kolom hanya ada bila ada di HTML terakhir.
function layarPalsu({ klien, klienProduk, konfirmasi = () => true, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const nilai = {
    "#promo-produk": { value: "" }, "#promo-jenis": { value: "persen" }, "#promo-nilai": { value: "" },
    "#promo-mulai": { value: HARI }, "#promo-selesai": { value: "" },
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
  const layar = pasangLayarPromo({ wadah, klien, klienProduk, sekarang: SEKARANG, saatSesiBerakhir: sesiBerakhir, konfirmasi });
  return {
    akar,
    nilai,
    layar,
    klikAksi: (aksi, id) => pendengar.click({ target: { closest: (s) => (s === "button[data-aksi]" ? { dataset: { aksi, id } } : null) } }),
    kirim: () => pendengar.submit({ preventDefault() {}, target: { id: "form-promo" } }),
    ubahJenis: (v) => { nilai["#promo-jenis"].value = v; pendengar.change({ target: { id: "promo-jenis" } }); },
    isi: ({ produk: p, jenis, nilai: n, mulai, selesai }) => {
      nilai["#promo-produk"].value = p;
      nilai["#promo-jenis"].value = jenis;
      nilai["#promo-nilai"].value = n;
      nilai["#promo-mulai"].value = mulai;
      nilai["#promo-selesai"].value = selesai;
    },
  };
}

const giliran = () => new Promise((r) => setImmediate(r));

// Klien palsu dengan daftar promo yang berubah mengikuti pencatatan.
function klienPalsu({ buatPromo, ubahStatus, daftarPromo } = {}) {
  const log = { buat: [], status: [], muat: 0 };
  let daftar = [promoBimoli, promoBeras];
  const klien = {
    daftarPromo: async () => {
      log.muat += 1;
      if (daftarPromo) return daftarPromo(log.muat);
      return daftar;
    },
    buatPromo: async (arg) => {
      log.buat.push(arg);
      if (buatPromo) return buatPromo(arg, log.buat.length);
      const baru = { id: "9", produkId: arg.produkId, produk: "Minyak Bimoli 2L", jenis: arg.jenis, nilai: Number(arg.nilai), mulai: arg.mulai, selesai: arg.selesai, aktif: true };
      daftar = [...daftar, baru];
      return baru;
    },
    ubahStatus: async (id, aktif) => {
      log.status.push([id, aktif]);
      if (ubahStatus) return ubahStatus(id, aktif, log.status.length);
      daftar = daftar.map((p) => (p.id === id ? { ...p, aktif } : p));
      return daftar.find((p) => p.id === id);
    },
  };
  return { klien, log };
}
const klienProdukPalsu = () => ({ daftarProduk: async () => produk });

const isianValid = { produk: "7", jenis: "persen", nilai: "15", mulai: "2025-05-21", selesai: "2025-05-25" };

test("layar: data dimuat saat dipasang dan Muat Ulang memuat lagi", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  assert.match(l.akar.innerHTML, /Memuat data promo/);
  await giliran();
  assert.equal(p.log.muat, 1);
  assert.match(l.akar.innerHTML, /Promo Aktif/);
  l.klikAksi("promo-muat");
  await giliran();
  assert.equal(p.log.muat, 2);
});

test("layar: kegagalan muat tampil sebagai pesan dan 401 mengakhiri sesi", async () => {
  const p = klienPalsu({ daftarPromo: async () => { throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0); } });
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  assert.match(l.akar.innerHTML, /Tidak dapat terhubung ke server/);
  assert.match(l.akar.innerHTML, /Tekan Muat Ulang/);

  let berakhir = 0;
  const q = klienPalsu({ daftarPromo: async () => { throw new GalatApi("Sesi berakhir.", 401); } });
  layarPalsu({ klien: q.klien, klienProduk: klienProdukPalsu(), sesiBerakhir: () => { berakhir += 1; } });
  await giliran();
  assert.equal(berakhir, 1);
});

test("layar: simpan promo meminta konfirmasi, mengirim kunci, lalu mengosongkan isian dan memuat ulang", async () => {
  const p = klienPalsu();
  const tanya = [];
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu(), konfirmasi: (t) => { tanya.push(t); return true; } });
  await giliran();
  l.isi(isianValid);
  l.kirim();
  await giliran();
  assert.equal(tanya.length, 1);
  assert.match(tanya[0], /Diskon 15% Minyak Bimoli 2L • 21–25 Mei 2025/);
  assert.equal(p.log.buat.length, 1);
  const { kunci, ...isi } = p.log.buat[0];
  assert.ok(kunci);
  assert.deepEqual(isi, { produkId: "7", jenis: "persen", nilai: "15", mulai: "2025-05-21", selesai: "2025-05-25" });
  assert.equal(p.log.muat, 2);
  assert.match(l.akar.innerHTML, /Promo Diskon 15% Minyak Bimoli 2L • 21–25 Mei 2025 disimpan\./);
  assert.equal(l.nilai["#promo-nilai"].value, "");
  assert.equal(l.nilai["#promo-produk"].value, "");
  assert.equal(l.nilai["#promo-mulai"].value, HARI);
});

test("layar: isian tidak valid tidak dikirim, konfirmasi ditolak tidak mengirim", async () => {
  const p = klienPalsu();
  let setuju = false;
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu(), konfirmasi: () => setuju });
  await giliran();
  l.isi({ ...isianValid, nilai: "150" });
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 0);
  assert.match(l.akar.innerHTML, /Diskon persen maksimal 99%/);

  l.isi({ ...isianValid, produk: "7", mulai: "2025-05-15", selesai: "2025-05-25" });
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 0);
  assert.match(l.akar.innerHTML, /sudah punya promo aktif/);

  l.isi(isianValid);
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 0, "konfirmasi ditolak");
  assert.equal(l.nilai["#promo-nilai"].value, "15", "isian tetap");
});

test("layar: hasil tidak pasti memakai kunci sama dan menolak isian berbeda; Muat Ulang melepas kunci", async () => {
  const p = klienPalsu({
    buatPromo: async (arg, ke) => {
      if (ke === 1) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return { id: "9", produkId: arg.produkId, produk: "Minyak Bimoli 2L", jenis: arg.jenis, nilai: Number(arg.nilai), mulai: arg.mulai, selesai: arg.selesai, aktif: true };
    },
  });
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  l.isi(isianValid);
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /Promo mungkin sudah tercatat/);

  l.isi({ ...isianValid, nilai: "20" });
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 1, "isian berbeda ditolak");
  assert.match(l.akar.innerHTML, /belum dipastikan/);

  l.isi(isianValid);
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 2);
  assert.equal(p.log.buat[1].kunci, p.log.buat[0].kunci);

  // Setelah tercatat, percobaan berikutnya memakai kunci baru.
  l.isi({ ...isianValid, mulai: "2025-05-26", selesai: "2025-05-27" });
  l.kirim();
  await giliran();
  assert.notEqual(p.log.buat[2].kunci, p.log.buat[1].kunci);
});

test("layar: penolakan pasti (409) membuat kunci baru dan memuat ulang daftar", async () => {
  const p = klienPalsu({ buatPromo: async () => { throw new GalatApi("x", 409); } });
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  l.isi(isianValid);
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /sudah punya promo aktif pada rentang tanggal itu/);
  assert.equal(p.log.muat, 2);
  l.kirim();
  await giliran();
  assert.equal(p.log.buat.length, 2);
  assert.notEqual(p.log.buat[1].kunci, p.log.buat[0].kunci);
});

test("layar: nonaktifkan dan aktifkan promo meminta konfirmasi; promo berakhir diabaikan", async () => {
  const p = klienPalsu({
    daftarPromo: async () => [promoBimoli, promoBeras, { ...promoBeras, id: "3", mulai: "2025-04-01", selesai: "2025-04-30" }],
  });
  let setuju = false;
  const tanya = [];
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu(), konfirmasi: (t) => { tanya.push(t); return setuju; } });
  await giliran();

  l.klikAksi("promo-status", "1");
  await giliran();
  assert.equal(p.log.status.length, 0, "konfirmasi ditolak");
  assert.match(tanya[0], /Nonaktifkan promo Diskon 10% Minyak Bimoli 2L/);

  setuju = true;
  l.klikAksi("promo-status", "1");
  await giliran();
  assert.deepEqual(p.log.status, [["1", false]]);
  assert.match(l.akar.innerHTML, /dinonaktifkan\./);

  l.klikAksi("promo-status", "3");
  await giliran();
  assert.equal(p.log.status.length, 1, "promo berakhir tidak diubah");
});

test("layar: gagal ubah status memuat ulang daftar dan menampilkan pesan", async () => {
  const p = klienPalsu({ ubahStatus: async () => { throw new GalatApi("x", 409); } });
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  l.klikAksi("promo-status", "1");
  await giliran();
  assert.match(l.akar.innerHTML, /bentrok dengan promo lain/);
  assert.equal(p.log.muat, 2);
});

test("layar: mengganti jenis promo menggambar ulang label dan mempertahankan isian", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  l.nilai["#promo-nilai"].value = "5000";
  l.ubahJenis("nominal");
  assert.match(l.akar.innerHTML, /<label for="promo-nilai">Potongan \(Rp\)<\/label>/);
  assert.match(l.akar.innerHTML, /value="5000"/);
});

test("layar: muatUlang memuat tanpa melepas kunci", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien, klienProduk: klienProdukPalsu() });
  await giliran();
  l.layar.muatUlang();
  await giliran();
  assert.equal(p.log.muat, 2);
});

// DOM minimal untuk layar Master: tiap elemen anak dibuat lewat createElement.
function masterPalsu({ klienPromoImpl, klienProdukImpl }) {
  const elemen = [];
  const dok = {
    createElement: () => {
      const el = { className: "", hidden: false, isConnected: true, innerHTML: "", pendengar: {} };
      el.addEventListener = (jenis, fn) => { el.pendengar[jenis] = fn; };
      el.ownerDocument = dok;
      el.contains = () => true;
      el.querySelector = () => null;
      el.replaceChildren = () => {};
      elemen.push(el);
      return el;
    },
  };
  const wadah = { ownerDocument: dok, replaceChildren() {} };
  pasangLayarMaster({ wadah, klienProduk: klienProdukImpl, klien: klienPromoImpl, sekarang: SEKARANG, saatSesiBerakhir() {} });
  const [bar, paneProduk, panePromo] = elemen;
  return {
    bar, paneProduk, panePromo, akarPromo: () => elemen[4],
    klikTab: (id) => bar.pendengar.click({ target: { closest: (s) => (s === "button[data-tab]" ? { dataset: { tab: id } } : null) } }),
  };
}

test("master: tab Produk & Harga bawaan, tab Promo dipasang saat dibuka dan dimuat ulang saat dibuka lagi", async () => {
  const p = klienPalsu();
  const dipanggil = { produk: 0 };
  const m = masterPalsu({
    klienPromoImpl: p.klien,
    klienProdukImpl: { daftarProduk: async () => { dipanggil.produk += 1; return produk; } },
  });
  await giliran();
  assert.match(m.bar.innerHTML, /data-tab="produk" aria-selected="true">Produk &amp; Harga/);
  assert.match(m.bar.innerHTML, /data-tab="promo" aria-selected="false">Promo &amp; Diskon/);
  assert.equal(m.paneProduk.hidden, false);
  assert.equal(m.panePromo.hidden, true);
  assert.equal(p.log.muat, 0, "promo belum dimuat sebelum tab dibuka");
  assert.equal(dipanggil.produk, 1);

  m.klikTab("promo");
  await giliran();
  assert.equal(m.paneProduk.hidden, true);
  assert.equal(m.panePromo.hidden, false);
  assert.match(m.bar.innerHTML, /data-tab="promo" aria-selected="true"/);
  assert.equal(p.log.muat, 1);
  assert.match(m.akarPromo().innerHTML, /Promo Aktif/);

  m.klikTab("promo");
  await giliran();
  assert.equal(p.log.muat, 1, "tab yang sama tidak memuat ulang");

  m.klikTab("produk");
  m.klikTab("promo");
  await giliran();
  assert.equal(p.log.muat, 2);
  assert.equal(m.paneProduk.hidden, true);

  m.klikTab("tidak-ada");
  assert.equal(m.panePromo.hidden, false);
});
