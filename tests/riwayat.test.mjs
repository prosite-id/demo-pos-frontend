import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  MAKS_HARI, filterNomor, hariIni, htmlRiwayat, klienRiwayat, pasangLayarRiwayat, stateAwal, validasiFilter,
} from "../app/riwayat.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const tunai = {
  id: 7,
  nomor: "TRX-0007",
  dibayarPada: "2025-05-12T03:21:00Z",
  kasir: "Rina",
  metode: "tunai",
  total: 11000,
  nominal: 20000,
  kembalian: 9000,
  item: [{ nama: "Indomie Goreng 85g", harga: 3500, qty: 2 }, { nama: "Aqua 600ml", harga: 4000, qty: 1 }],
};
const qris = {
  id: 8,
  nomor: "TRX-0008",
  dibayarPada: "2025-05-12T05:00:00Z",
  kasir: "Rina",
  cabang: "Toko Utama Sidoarjo",
  metode: "qris",
  total: 4000,
  nominal: 4000,
  referensi: "EDC-99812",
  item: [{ nama: "Aqua 600ml", harga: 4000, qty: 1 }],
};

test("hariIni memakai tanggal kalender WIB", () => {
  assert.equal(hariIni(Date.parse("2025-05-12T16:59:00Z")), "2025-05-12");
  assert.equal(hariIni(Date.parse("2025-05-12T17:00:00Z")), "2025-05-13");
});

test("validasiFilter: tanggal wajib nyata, urutan benar, rentang dibatasi", () => {
  assert.deepEqual(validasiFilter({ dari: "2025-05-01", sampai: "2025-05-31" }), {});
  assert.deepEqual(validasiFilter({ dari: "2025-05-12", sampai: "2025-05-12" }), {});
  assert.deepEqual(Object.keys(validasiFilter({ dari: "", sampai: "" })).sort(), ["dari", "sampai"]);
  assert.ok(validasiFilter({ dari: "2025-02-30", sampai: "2025-03-01" }).dari);
  assert.ok(validasiFilter({ dari: "12/05/2025", sampai: "2025-05-12" }).dari);
  assert.match(validasiFilter({ dari: "2025-05-12", sampai: "2025-05-11" }).sampai, /sebelum/);
  assert.equal(MAKS_HARI, 31);
  assert.match(validasiFilter({ dari: "2025-05-01", sampai: "2025-06-01" }).sampai, /maksimal 31 hari/);
});

test("klien: rute, query, token; hasil dinormalisasi dan diurutkan terbaru dulu", async () => {
  const f = fetchPalsu(200, [{ ...tunai, total: "11000", item: [{ nama: "Indomie", harga: "3500", qty: "2" }] }, qris]);
  const hasil = await klienRiwayat({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftar({ dari: "2025-05-12", sampai: "2025-05-13", metode: "qris" });
  assert.equal(f.panggilan[0].url, "http://api/api/transaksi?dari=2025-05-12&sampai=2025-05-13&metode=qris");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil.map((t) => t.nomor), ["TRX-0008", "TRX-0007"]);
  assert.equal(hasil[1].id, "7");
  assert.equal(hasil[1].total, 11000);
  assert.deepEqual(hasil[1].item, [{ nama: "Indomie", harga: 3500, qty: 2 }]);
  assert.equal(hasil[0].referensi, "EDC-99812");
});

test("klien: metode kosong tidak dikirim", async () => {
  const f = fetchPalsu(200, []);
  assert.deepEqual(await klienRiwayat({ token: "t", fetchImpl: f }).daftar({ dari: "2025-05-12", sampai: "2025-05-12", metode: "" }), []);
  assert.equal(f.panggilan[0].url, "/api/transaksi?dari=2025-05-12&sampai=2025-05-12");
});

test("klien: satu entri tidak valid menolak seluruh daftar", async () => {
  const rusak = [
    { ...tunai, nomor: "" },
    { ...tunai, metode: "kartu" },
    { ...tunai, total: 0 },
    { ...tunai, dibayarPada: "kemarin" },
    { ...tunai, item: [] },
    { ...tunai, item: [{ nama: "X", harga: 0, qty: 1 }] },
    { ...tunai, item: [{ nama: "X", harga: 100, qty: 1000 }] },
    { ...tunai, id: undefined },
  ];
  for (const entri of rusak) {
    await assert.rejects(
      klienRiwayat({ token: "t", fetchImpl: fetchPalsu(200, [qris, entri]) }).daftar({ dari: "2025-05-12", sampai: "2025-05-12" }),
      /tidak valid/,
    );
  }
  await assert.rejects(klienRiwayat({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftar({ dari: "a", sampai: "b" }), /tidak valid/);
});

test("klien: galat status menjadi GalatApi dengan status", async () => {
  await assert.rejects(
    klienRiwayat({ token: "t", fetchImpl: fetchPalsu(403, {}) }).daftar({ dari: "a", sampai: "b" }),
    (err) => err instanceof GalatApi && err.status === 403 && /hak akses/.test(err.message),
  );
});

test("filterNomor mencocokkan sebagian nomor tanpa membedakan huruf besar/kecil", () => {
  const daftar = [{ nomor: "TRX-0007" }, { nomor: "TRX-0008" }];
  assert.deepEqual(filterNomor(daftar, " trx-0008 "), [{ nomor: "TRX-0008" }]);
  assert.equal(filterNomor(daftar, "").length, 2);
  assert.equal(filterNomor(daftar, "zzz").length, 0);
});

const normal = (t) => ({ ...t, id: String(t.id), referensi: t.referensi ?? "", cabang: t.cabang ?? "", kembalian: t.kembalian ?? 0 });

test("htmlRiwayat: memuat, kosong, daftar ber-escape, dan galat", () => {
  const awal = { ...stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") }), sibuk: true };
  assert.match(htmlRiwayat(awal), /Memuat riwayat/);
  assert.match(htmlRiwayat(awal), /value="2025-05-12"/);
  assert.match(htmlRiwayat({ ...awal, sibuk: false, galat: "Sesi" }), /Riwayat belum dimuat/);
  assert.match(htmlRiwayat({ ...awal, sibuk: false, galat: "Sesi" }), /Gagal/);

  const kosong = htmlRiwayat({ ...awal, sibuk: false, daftar: [] });
  assert.match(kosong, /Tidak ada transaksi pada filter ini/);
  assert.match(kosong, /Rp0/);

  const daftar = [normal({ ...tunai, kasir: "<b>Rina</b>" }), normal(qris)];
  const html = htmlRiwayat({ ...awal, sibuk: false, daftar });
  assert.match(html, /TRX-0007/);
  assert.match(html, /12\/05\/2025 10:21/);
  assert.match(html, /&lt;b&gt;Rina&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Rina<\/b>/);
  assert.match(html, /Rp15\.000/);
  assert.doesNotMatch(html, /Pratinjau Struk/);
});

test("htmlRiwayat: filter nomor diterapkan ke tabel dan ringkasan", () => {
  const daftar = [normal(tunai), normal(qris)];
  const html = htmlRiwayat({ ...stateAwal(), daftar, terapan: { cari: "0008" } });
  assert.match(html, /TRX-0008/);
  assert.doesNotMatch(html, /TRX-0007/);
  assert.match(html, /<b>Rp4\.000<\/b>/);
});

test("htmlRiwayat: detail menampilkan barang, referensi EDC, dan pratinjau struk sesuai ukuran", () => {
  const daftar = [normal(tunai), normal(qris)];
  const tunaiHtml = htmlRiwayat({ ...stateAwal({ cabang: "Toko A" }), daftar, terpilih: "7" });
  assert.match(tunaiHtml, /Detail TRX-0007/);
  assert.match(tunaiHtml, /Kembalian/);
  assert.match(tunaiHtml, /Pratinjau Struk/);
  assert.match(tunaiHtml, /class="struk struk-58"/);
  assert.match(tunaiHtml, /Toko A/);
  assert.match(tunaiHtml, /Indomie Goreng 85g/);
  const qrisHtml = htmlRiwayat({ ...stateAwal({ cabang: "Toko A" }), daftar, terpilih: "8", ukuran: "80" });
  assert.match(qrisHtml, /class="struk struk-80"/);
  assert.match(qrisHtml, /EDC-99812/);
  assert.match(qrisHtml, /Toko Utama Sidoarjo/);
  assert.doesNotMatch(qrisHtml, /Kembalian/);
});

// DOM minimal: hanya yang dipakai layar riwayat.
function layarPalsu({ klien, cetak = () => {}, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const kolom = {
    "#riwayat-dari": { value: "2025-05-12" },
    "#riwayat-sampai": { value: "2025-05-12" },
    "#riwayat-metode": { value: "" },
    "#riwayat-cari": { value: "" },
  };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
    contains: () => true,
  };
  const dokumen = { createElement: () => akar };
  const wadah = { ownerDocument: dokumen, replaceChildren() {} };
  pasangLayarRiwayat({
    wadah, klien, profil: { cabang: "Toko A" }, cetak, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir,
  });
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-riwayat" } });
  const ubahUkuran = (nilai) => pendengar.change({ target: { id: "struk-ukuran", value: nilai } });
  return { akar, kolom, klik, kirim, ubahUkuran };
}

const giliran = () => new Promise((r) => setImmediate(r));

test("layar: memuat hari ini saat dibuka, lalu detail dan cetak ulang struk tanpa memanggil server", async () => {
  const filterDiminta = [];
  const dicetak = [];
  const klien = { daftar: async (f) => { filterDiminta.push(f); return [normal(tunai), normal(qris)]; } };
  const l = layarPalsu({ klien, cetak: (p) => dicetak.push(p) });
  assert.match(l.akar.innerHTML, /Memuat riwayat/);
  await giliran();
  assert.deepEqual(filterDiminta, [{ dari: "2025-05-12", sampai: "2025-05-12", metode: "", cari: "" }]);
  assert.match(l.akar.innerHTML, /TRX-0008/);

  l.klik("riwayat-lihat", "7");
  assert.match(l.akar.innerHTML, /Detail TRX-0007/);
  l.klik("struk-cetak");
  assert.equal(dicetak.length, 1);
  assert.equal(dicetak[0].ukuran, "58");
  assert.match(dicetak[0].teks, /TRX-0007/);
  assert.match(dicetak[0].teks, /Toko A/);
  assert.match(l.akar.innerHTML, /dikirim ke dialog cetak/);

  l.ubahUkuran("80");
  l.klik("struk-cetak");
  assert.equal(dicetak[1].ukuran, "80");
  assert.equal(filterDiminta.length, 1);

  l.klik("riwayat-tutup");
  assert.doesNotMatch(l.akar.innerHTML, /Detail TRX-0007/);
  l.klik("struk-cetak");
  assert.equal(dicetak.length, 2);
});

test("layar: cetak gagal menampilkan galat dan struk tetap bisa dicoba lagi", async () => {
  const l = layarPalsu({
    klien: { daftar: async () => [normal(tunai)] },
    cetak: () => { throw new Error("tidak ada printer"); },
  });
  await giliran();
  l.klik("riwayat-lihat", "7");
  l.klik("struk-cetak");
  assert.match(l.akar.innerHTML, /tidak dapat dicetak/);
  assert.match(l.akar.innerHTML, /Detail TRX-0007/);
});

test("layar: filter divalidasi sebelum memanggil server, lalu dikirim dan detail yang hilang ditutup", async () => {
  const diminta = [];
  let isi = [normal(tunai), normal(qris)];
  const klien = { daftar: async (f) => { diminta.push(f); return isi; } };
  const l = layarPalsu({ klien });
  await giliran();
  l.klik("riwayat-lihat", "7");

  l.kolom["#riwayat-dari"].value = "2025-05-12";
  l.kolom["#riwayat-sampai"].value = "2025-05-01";
  l.kirim();
  await giliran();
  assert.equal(diminta.length, 1);
  assert.match(l.akar.innerHTML, /tidak boleh sebelum/);

  l.kolom["#riwayat-dari"].value = "2025-05-01";
  l.kolom["#riwayat-sampai"].value = "2025-05-12";
  l.kolom["#riwayat-metode"].value = "qris";
  l.kolom["#riwayat-cari"].value = " 0008 ";
  isi = [normal(qris)];
  l.kirim();
  await giliran();
  assert.deepEqual(diminta[1], { dari: "2025-05-01", sampai: "2025-05-12", metode: "qris", cari: "0008" });
  assert.doesNotMatch(l.akar.innerHTML, /Detail TRX-0007/);
  assert.doesNotMatch(l.akar.innerHTML, /TRX-0007/);
});

test("layar: metode di luar daftar tidak dikirim", async () => {
  const diminta = [];
  const l = layarPalsu({ klien: { daftar: async (f) => { diminta.push(f); return []; } } });
  await giliran();
  l.kolom["#riwayat-metode"].value = "kartu";
  l.kirim();
  await giliran();
  assert.equal(diminta[1].metode, "");
});

test("layar: galat ditampilkan, daftar lama dipertahankan; 401 mengakhiri sesi", async () => {
  let panggilan = 0;
  const klien = {
    daftar: async () => {
      panggilan += 1;
      if (panggilan === 2) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      if (panggilan === 3) throw new GalatApi("Sesi berakhir. Silakan masuk lagi.", 401);
      return [normal(tunai)];
    },
  };
  let sesiBerakhir = 0;
  const l = layarPalsu({ klien, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /Tidak dapat terhubung/);
  assert.match(l.akar.innerHTML, /TRX-0007/);
  assert.equal(sesiBerakhir, 0);
  l.kirim();
  await giliran();
  assert.equal(sesiBerakhir, 1);
});

test("layar: gagal memuat pertama kali tetap menyediakan formulir untuk mencoba lagi", async () => {
  const l = layarPalsu({ klien: { daftar: async () => { throw new GalatApi("Permintaan gagal.", 500); } } });
  await giliran();
  assert.match(l.akar.innerHTML, /Permintaan gagal/);
  assert.match(l.akar.innerHTML, /Riwayat belum dimuat/);
  assert.match(l.akar.innerHTML, /id="form-riwayat"/);
});
