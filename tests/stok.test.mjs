import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  JENIS_MUTASI, dibawahMinimum, filterBarang, htmlStokLayar, klienStok, pasangLayarStok, stateAwal,
} from "../app/stok.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const indomie = { id: 1, barcode: "8991002101234", nama: "Indomie Goreng 85g", stok: 120, stokMin: 50 };
const bimoli = { id: 2, barcode: "8993675011112", nama: "Minyak Bimoli 2L", stok: 8, stokMin: 15 };
const beras = { id: 3, barcode: "8998866200011", nama: "Beras <b>Rojolele</b>", stok: 4, stokMin: 10 };

const jual = {
  id: 11, waktu: "2025-05-12T03:21:00Z", barcode: "8991002101234", nama: "Indomie Goreng 85g", jenis: "penjualan", jumlah: -5, stokSetelah: 115, oleh: "Rina",
};
const masuk = {
  id: 12, waktu: "2025-05-12T05:00:00Z", barcode: "8993675011112", nama: "Minyak Bimoli 2L", jenis: "masuk", jumlah: 24, stokSetelah: 32, keterangan: "PO-2505-007",
};
const normalMutasi = (m) => ({ ...m, id: String(m.id), barcode: String(m.barcode), keterangan: m.keterangan ?? "", oleh: m.oleh ?? "" });

test("dibawahMinimum: hanya bila stok kurang dari minimum", () => {
  assert.equal(dibawahMinimum({ stok: 8, stokMin: 15 }), true);
  assert.equal(dibawahMinimum({ stok: 15, stokMin: 15 }), false);
  assert.equal(dibawahMinimum({ stok: 0, stokMin: 0 }), false);
});

test("klien stok: rute, token, normalisasi; stok di bawah minimum diurutkan lebih dulu", async () => {
  const f = fetchPalsu(200, [{ ...indomie, stok: "120" }, bimoli, { ...beras, nama: "Beras" }]);
  const hasil = await klienStok({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftarStok();
  assert.equal(f.panggilan[0].url, "http://api/api/stok");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil.map((s) => s.nama), ["Beras", "Minyak Bimoli 2L", "Indomie Goreng 85g"]);
  assert.equal(hasil[2].stok, 120);
  assert.equal(hasil[2].id, "1");
});

test("klien stok: satu entri tidak valid atau bukan larik menolak seluruh daftar", async () => {
  const rusak = [
    { ...indomie, nama: undefined },
    { ...indomie, id: undefined },
    { ...indomie, barcode: null },
    { ...indomie, stok: "banyak" },
    { ...indomie, stok: 1.5 },
    { ...indomie, stok: null },
    { ...indomie, stokMin: -1 },
    { ...indomie, stokMin: "" },
  ];
  for (const entri of rusak) {
    await assert.rejects(klienStok({ token: "t", fetchImpl: fetchPalsu(200, [bimoli, entri]) }).daftarStok(), /tidak valid/);
  }
  await assert.rejects(klienStok({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftarStok(), /tidak valid/);
});

test("klien mutasi: query, jenis kosong tidak dikirim, diurutkan terbaru dulu", async () => {
  const f = fetchPalsu(200, [jual, masuk]);
  const klien = klienStok({ token: "t", fetchImpl: f });
  const hasil = await klien.daftarMutasi({ dari: "2025-05-01", sampai: "2025-05-12", jenis: "masuk" });
  assert.equal(f.panggilan[0].url, "/api/stok/mutasi?dari=2025-05-01&sampai=2025-05-12&jenis=masuk");
  assert.deepEqual(hasil.map((m) => m.id), ["12", "11"]);
  await klien.daftarMutasi({ dari: "2025-05-01", sampai: "2025-05-12" });
  assert.equal(f.panggilan[1].url, "/api/stok/mutasi?dari=2025-05-01&sampai=2025-05-12");
});

test("klien mutasi: satu entri tidak valid menolak seluruh daftar", async () => {
  const rusak = [
    { ...jual, jenis: "hilang" },
    { ...jual, waktu: "kemarin" },
    { ...jual, waktu: undefined },
    { ...jual, jumlah: 1.5 },
    { ...jual, jumlah: "" },
    { ...jual, stokSetelah: "x" },
    { ...jual, nama: 5 },
    { ...jual, id: null },
  ];
  for (const entri of rusak) {
    await assert.rejects(
      klienStok({ token: "t", fetchImpl: fetchPalsu(200, [masuk, entri]) }).daftarMutasi({ dari: "2025-05-12", sampai: "2025-05-12" }),
      /tidak valid/,
    );
  }
});

test("klien: galat status menjadi GalatApi dengan status", async () => {
  await assert.rejects(
    klienStok({ token: "t", fetchImpl: fetchPalsu(403, {}) }).daftarStok(),
    (err) => err instanceof GalatApi && err.status === 403 && /hak akses/.test(err.message),
  );
});

test("filterBarang mencocokkan nama atau barcode tanpa membedakan huruf besar/kecil", () => {
  const daftar = [normalMutasi(jual), normalMutasi(masuk)];
  assert.deepEqual(filterBarang(daftar, " bimoli ").map((m) => m.id), ["12"]);
  assert.deepEqual(filterBarang(daftar, "8991002").map((m) => m.id), ["11"]);
  assert.equal(filterBarang(daftar, "").length, 2);
  assert.equal(filterBarang(daftar, "zzz").length, 0);
});

const stokNormal = [indomie, bimoli, beras].map((s) => ({ ...s, id: String(s.id) }));

test("htmlStokLayar: memuat, belum dimuat, dan stok dengan peringatan di bawah minimum", () => {
  const awal = { ...stateAwal({ cabang: "Toko A" }), sibuk: true };
  assert.match(htmlStokLayar(awal), /Memuat stok/);
  assert.match(htmlStokLayar({ ...awal, sibuk: false, galat: "Gagal koneksi" }), /Stok belum dimuat/);
  assert.match(htmlStokLayar({ ...awal, sibuk: false, galat: "Gagal koneksi" }), /Gagal koneksi/);

  const html = htmlStokLayar({ ...awal, sibuk: false, stok: stokNormal });
  assert.match(html, /Stok Toko A/);
  assert.match(html, /2 barang di Toko A perlu segera diisi ulang/);
  assert.match(html, /Di bawah minimum/);
  assert.match(html, /Aman/);
  assert.match(html, /8991002101234/);
  assert.match(html, /&lt;b&gt;Rojolele&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Rojolele<\/b>/);
  assert.match(html, /data-tab="stok" aria-selected="true"/);
});

test("htmlStokLayar: semua stok aman tanpa peringatan, dan stok kosong", () => {
  const aman = htmlStokLayar({ ...stateAwal(), stok: [stokNormal[0]] });
  assert.doesNotMatch(aman, /perlu segera diisi ulang/);
  assert.match(htmlStokLayar({ ...stateAwal(), stok: [] }), /Belum ada data stok/);
});

test("htmlStokLayar: tab mutasi menampilkan filter, tanda jumlah, dan filter barang", () => {
  const dasar = { ...stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") }), tab: "mutasi" };
  assert.match(htmlStokLayar({ ...dasar, sibuk: true }), /Memuat riwayat mutasi/);
  assert.match(htmlStokLayar(dasar), /Riwayat mutasi belum dimuat/);
  assert.match(htmlStokLayar(dasar), /value="2025-05-12"/);
  assert.match(htmlStokLayar(dasar), /data-tab="mutasi" aria-selected="true"/);
  for (const teks of Object.values(JENIS_MUTASI)) assert.match(htmlStokLayar(dasar), new RegExp(teks));

  const daftar = [normalMutasi(masuk), normalMutasi(jual)];
  const html = htmlStokLayar({ ...dasar, mutasi: daftar });
  assert.match(html, /12\/05\/2025 10:21/);
  assert.match(html, /<td data-label="Jumlah">-5<\/td>/);
  assert.match(html, /<td data-label="Jumlah">\+24<\/td>/);
  assert.match(html, /Penjualan/);
  assert.match(html, /oleh Rina/);
  assert.match(html, /PO-2505-007/);

  const terfilter = htmlStokLayar({ ...dasar, mutasi: daftar, terapan: { cari: "bimoli" } });
  assert.match(terfilter, /Minyak Bimoli 2L/);
  assert.doesNotMatch(terfilter, /Indomie/);
  assert.match(htmlStokLayar({ ...dasar, mutasi: [] }), /Tidak ada mutasi pada filter ini/);
});

// DOM minimal: hanya yang dipakai layar stok.
function layarPalsu({ klien, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const kolom = {
    "#mutasi-dari": { value: "2025-05-12" },
    "#mutasi-sampai": { value: "2025-05-12" },
    "#mutasi-jenis": { value: "" },
    "#mutasi-cari": { value: "" },
  };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
    contains: () => true,
  };
  const wadah = { ownerDocument: { createElement: () => akar }, replaceChildren() {} };
  pasangLayarStok({ wadah, klien, profil: { cabang: "Toko A" }, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir });
  const klikTab = (id) => pendengar.click({ target: { closest: (s) => (s === "button[data-tab]" ? { dataset: { tab: id } } : null) } });
  const klikAksi = (aksi) => pendengar.click({ target: { closest: (s) => (s === "button[data-aksi]" ? { dataset: { aksi } } : null) } });
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-mutasi" } });
  return { akar, kolom, klikTab, klikAksi, kirim };
}

const giliran = () => new Promise((r) => setImmediate(r));

test("layar: memuat stok saat dibuka; mutasi dimuat saat tab dibuka pertama kali", async () => {
  const diminta = [];
  const klien = {
    daftarStok: async () => stokNormal,
    daftarMutasi: async (f) => { diminta.push(f); return [normalMutasi(jual)]; },
  };
  const l = layarPalsu({ klien });
  assert.match(l.akar.innerHTML, /Memuat stok/);
  await giliran();
  assert.match(l.akar.innerHTML, /Stok Toko A/);
  assert.equal(diminta.length, 0);

  l.klikTab("mutasi");
  await giliran();
  assert.deepEqual(diminta, [{ dari: "2025-05-12", sampai: "2025-05-12", jenis: "", cari: "" }]);
  assert.match(l.akar.innerHTML, /Riwayat Mutasi Stok/);

  l.klikTab("stok");
  l.klikTab("mutasi");
  await giliran();
  assert.equal(diminta.length, 1);

  l.klikTab("tidak-ada");
  assert.match(l.akar.innerHTML, /data-tab="mutasi" aria-selected="true"/);
});

test("layar: filter mutasi divalidasi sebelum memanggil server, jenis di luar daftar tidak dikirim", async () => {
  const diminta = [];
  const klien = { daftarStok: async () => [], daftarMutasi: async (f) => { diminta.push(f); return []; } };
  const l = layarPalsu({ klien });
  await giliran();
  l.klikTab("mutasi");
  await giliran();

  l.kolom["#mutasi-dari"].value = "2025-05-12";
  l.kolom["#mutasi-sampai"].value = "2025-05-01";
  l.kirim();
  await giliran();
  assert.equal(diminta.length, 1);
  assert.match(l.akar.innerHTML, /tidak boleh sebelum/);

  l.kolom["#mutasi-dari"].value = "2025-05-01";
  l.kolom["#mutasi-sampai"].value = "2025-05-12";
  l.kolom["#mutasi-jenis"].value = "opname";
  l.kolom["#mutasi-cari"].value = " bimoli ";
  l.kirim();
  await giliran();
  assert.deepEqual(diminta[1], { dari: "2025-05-01", sampai: "2025-05-12", jenis: "opname", cari: "bimoli" });

  l.kolom["#mutasi-jenis"].value = "hilang";
  l.kirim();
  await giliran();
  assert.equal(diminta[2].jenis, "");
});

test("layar: galat ditampilkan, data lama dipertahankan; Muat Ulang mencoba lagi; 401 mengakhiri sesi", async () => {
  let panggilan = 0;
  const klien = {
    daftarStok: async () => {
      panggilan += 1;
      if (panggilan === 2) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      if (panggilan === 3) throw new GalatApi("Sesi berakhir. Silakan masuk lagi.", 401);
      return stokNormal;
    },
  };
  let sesiBerakhir = 0;
  const l = layarPalsu({ klien, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.klikAksi("stok-muat");
  await giliran();
  assert.match(l.akar.innerHTML, /Tidak dapat terhubung/);
  assert.match(l.akar.innerHTML, /Minyak Bimoli 2L/);
  assert.equal(sesiBerakhir, 0);
  l.klikAksi("stok-muat");
  await giliran();
  assert.equal(sesiBerakhir, 1);
});

test("layar: gagal memuat pertama kali tetap menyediakan tombol Muat Ulang", async () => {
  const l = layarPalsu({ klien: { daftarStok: async () => { throw new GalatApi("Permintaan gagal.", 500); } } });
  await giliran();
  assert.match(l.akar.innerHTML, /Permintaan gagal/);
  assert.match(l.akar.innerHTML, /Stok belum dimuat/);
  assert.match(l.akar.innerHTML, /data-aksi="stok-muat"/);
});
