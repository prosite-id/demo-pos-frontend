import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  htmlDashboard, klienDashboard, pasangLayarDashboard, stateAwal, validasiFilter,
} from "../app/dashboard.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const utama = { id: 1, nama: "Toko Utama Sidoarjo", omzet: 18450000, hpp: 14760000, labaKotor: 3690000, transaksi: 412 };
const kedua = { id: 2, nama: "Cabang 2", omzet: 0, hpp: 0, labaKotor: 0, transaksi: 0 };
const semua = {
  ringkasan: { omzet: 18450000, hpp: 14760000, labaKotor: 3690000, transaksi: 412 },
  cabang: [utama, kedua],
};
const normal = (c) => ({ ...c, id: String(c.id) });
const opsiCabang = [
  { id: "1", nama: "Toko Utama Sidoarjo", alamat: "", aktif: true },
  { id: "2", nama: "Cabang 2", alamat: "", aktif: false },
];

test("validasiFilter: tanggal wajib nyata dan urutan benar; rentang panjang diizinkan", () => {
  assert.deepEqual(validasiFilter({ dari: "2025-01-01", sampai: "2025-12-31" }), {});
  assert.deepEqual(validasiFilter({ dari: "2025-05-12", sampai: "2025-05-12" }), {});
  assert.deepEqual(Object.keys(validasiFilter({ dari: "", sampai: "" })).sort(), ["dari", "sampai"]);
  assert.ok(validasiFilter({ dari: "2025-02-30", sampai: "2025-03-01" }).dari);
  assert.match(validasiFilter({ dari: "2025-05-12", sampai: "2025-05-11" }).sampai, /sebelum/);
});

test("klien: rute, query, token; hasil dinormalisasi", async () => {
  const f = fetchPalsu(200, {
    ringkasan: { omzet: "18450000", hpp: 14760000, labaKotor: 3690000, transaksi: "412" },
    cabang: [{ ...utama, omzet: "18450000" }, kedua],
  });
  const hasil = await klienDashboard({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).ringkasan({ dari: "2025-05-01", sampai: "2025-05-12", cabang: "1" });
  assert.equal(f.panggilan[0].url, "http://api/api/dashboard?dari=2025-05-01&sampai=2025-05-12&cabang=1");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, { ringkasan: semua.ringkasan, cabang: [normal(utama), normal(kedua)] });
});

test("klien: cabang kosong tidak dikirim (semua cabang)", async () => {
  const f = fetchPalsu(200, semua);
  await klienDashboard({ token: "t", fetchImpl: f }).ringkasan({ dari: "2025-05-01", sampai: "2025-05-12", cabang: "" });
  assert.equal(f.panggilan[0].url, "/api/dashboard?dari=2025-05-01&sampai=2025-05-12");
});

test("klien: laba kotor boleh negatif bila HPP melebihi omzet", async () => {
  const rugi = { id: 3, nama: "Cabang 3", omzet: 1000, hpp: 1500, labaKotor: -500, transaksi: 2 };
  const hasil = await klienDashboard({
    token: "t", fetchImpl: fetchPalsu(200, { ringkasan: { omzet: 1000, hpp: 1500, labaKotor: -500, transaksi: 2 }, cabang: [rugi] }),
  }).ringkasan({ dari: "2025-05-01", sampai: "2025-05-12" });
  assert.equal(hasil.ringkasan.labaKotor, -500);
});

test("klien: respons tidak valid menolak seluruh hasil", async () => {
  const minta = (body) => klienDashboard({ token: "t", fetchImpl: fetchPalsu(200, body) }).ringkasan({ dari: "2025-05-01", sampai: "2025-05-12" });
  const rusakAngka = [
    { omzet: -1, hpp: 0, labaKotor: -1, transaksi: 1 },
    { omzet: 100, hpp: -5, labaKotor: 105, transaksi: 1 },
    { omzet: 100, hpp: 60, labaKotor: 50, transaksi: 1 },
    { omzet: 100.5, hpp: 0, labaKotor: 100.5, transaksi: 1 },
    { omzet: 100, hpp: 60, labaKotor: 40, transaksi: -1 },
    { omzet: 100, hpp: 60, labaKotor: 40, transaksi: 1.5 },
    { omzet: null, hpp: 0, labaKotor: 0, transaksi: 0 },
    { omzet: "", hpp: 0, labaKotor: 0, transaksi: 0 },
    { omzet: true, hpp: 0, labaKotor: 1, transaksi: 0 },
    { omzet: "banyak", hpp: 0, labaKotor: 0, transaksi: 0 },
    { hpp: 0, labaKotor: 0, transaksi: 0 },
  ];
  for (const ringkasan of rusakAngka) await assert.rejects(minta({ ringkasan, cabang: [] }), /tidak valid/);
  for (const entri of rusakAngka.map((a) => ({ id: 1, nama: "X", ...a }))) {
    await assert.rejects(minta({ ringkasan: semua.ringkasan, cabang: [utama, entri] }), /tidak valid/);
  }
  const rusakCabang = [{ ...utama, id: null }, { ...utama, id: undefined }, { ...utama, nama: "" }, { ...utama, nama: undefined }];
  for (const entri of rusakCabang) await assert.rejects(minta({ ringkasan: semua.ringkasan, cabang: [entri] }), /tidak valid/);
  await assert.rejects(minta({ cabang: [] }), /tidak valid/);
  await assert.rejects(minta({ ringkasan: semua.ringkasan }), /tidak valid/);
  await assert.rejects(minta([]), /tidak valid/);
});

test("klien: galat status menjadi GalatApi dengan status", async () => {
  await assert.rejects(
    klienDashboard({ token: "t", fetchImpl: fetchPalsu(403, {}) }).ringkasan({ dari: "a", sampai: "b" }),
    (err) => err instanceof GalatApi && err.status === 403 && /hak akses/.test(err.message),
  );
});

test("stateAwal: bawaan awal bulan sampai hari ini menurut WIB", () => {
  const s = stateAwal({ sekarang: Date.parse("2025-05-31T18:00:00Z") });
  assert.deepEqual(s.form, { dari: "2025-06-01", sampai: "2025-06-01", cabang: "" });
  const t = stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") });
  assert.deepEqual(t.form, { dari: "2025-05-01", sampai: "2025-05-12", cabang: "" });
});

test("htmlDashboard: memuat, ringkasan, tabel per cabang, escape, dan galat", () => {
  const awal = { ...stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") }), sibuk: true };
  assert.match(htmlDashboard(awal), /Memuat dashboard/);
  assert.match(htmlDashboard(awal), /value="2025-05-01"/);
  const gagal = htmlDashboard({ ...awal, sibuk: false, galat: "Sesi" });
  assert.match(gagal, /Dashboard belum dimuat/);
  assert.match(gagal, /Gagal/);
  assert.match(gagal, /id="form-dashboard"/);

  const html = htmlDashboard({
    ...awal, sibuk: false, opsiCabang, data: { ringkasan: semua.ringkasan, cabang: [normal({ ...utama, nama: "<b>Toko</b>" }), normal(kedua)] },
  });
  assert.match(html, /<b>Rp18\.450\.000<\/b><span>Omzet<\/span>/);
  assert.match(html, /<b>Rp14\.760\.000<\/b><span>HPP<\/span>/);
  assert.match(html, /<b>Rp3\.690\.000<\/b><span>Laba kotor<\/span>/);
  assert.match(html, /<b>412<\/b><span>Transaksi<\/span>/);
  assert.match(html, /Laporan per Cabang/);
  assert.match(html, /&lt;b&gt;Toko&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Toko<\/b>/);
  assert.match(html, /Semua cabang · 01\/05\/2025 – 12\/05\/2025/);
  assert.match(html, /<option value="2">Cabang 2 \(nonaktif\)<\/option>/);

  const kosong = htmlDashboard({ ...awal, sibuk: false, data: { ringkasan: semua.ringkasan, cabang: [] } });
  assert.match(kosong, /Tidak ada data cabang/);
  assert.match(htmlDashboard({ ...awal, sibuk: false, galatCabang: "Daftar cabang gagal dimuat: x" }), /Hanya &quot;Semua cabang&quot;/);
});

// DOM minimal: hanya yang dipakai layar dashboard.
function layarPalsu({ klien, klienCabang, sesiBerakhir = () => {}, unduh }) {
  const pendengar = {};
  const kolom = {
    "#dashboard-cabang": { value: "" },
    "#dashboard-dari": { value: "2025-05-01" },
    "#dashboard-sampai": { value: "2025-05-12" },
  };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    contains: () => true,
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
  };
  const wadah = { ownerDocument: { createElement: () => akar }, replaceChildren() {} };
  const unduhan = [];
  pasangLayarDashboard({
    wadah, klien, klienCabang, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir,
    unduh: unduh ?? ((berkas) => unduhan.push(berkas)),
  });
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-dashboard" } });
  const klik = (format) => {
    const el = { dataset: { aksi: "ekspor", format } };
    pendengar.click({ target: { closest: () => el } });
  };
  return { akar, kolom, kirim, klik, unduhan };
}

const giliran = () => new Promise((r) => setImmediate(r));
const klienCabangPalsu = { daftarCabang: async () => opsiCabang };

test("layar: memuat semua cabang bulan ini saat dibuka, lalu per cabang setelah dipilih", async () => {
  const diminta = [];
  const klien = {
    ringkasan: async (f) => {
      diminta.push(f);
      return f.cabang ? { ringkasan: semua.ringkasan, cabang: [normal(utama)] } : { ringkasan: semua.ringkasan, cabang: [normal(utama), normal(kedua)] };
    },
  };
  const l = layarPalsu({ klien, klienCabang: klienCabangPalsu });
  assert.match(l.akar.innerHTML, /Memuat dashboard/);
  await giliran();
  assert.deepEqual(diminta, [{ dari: "2025-05-01", sampai: "2025-05-12", cabang: "" }]);
  assert.match(l.akar.innerHTML, /Cabang 2/);
  assert.match(l.akar.innerHTML, /<option value="1">Toko Utama Sidoarjo<\/option>/);

  l.kolom["#dashboard-cabang"].value = "1";
  l.kirim();
  await giliran();
  assert.deepEqual(diminta[1], { dari: "2025-05-01", sampai: "2025-05-12", cabang: "1" });
  assert.match(l.akar.innerHTML, /Toko Utama Sidoarjo · 01\/05\/2025 – 12\/05\/2025/);
  assert.doesNotMatch(l.akar.innerHTML, /<td data-label="Cabang">Cabang 2/);
});

test("layar: filter divalidasi sebelum memanggil server", async () => {
  const diminta = [];
  const l = layarPalsu({ klien: { ringkasan: async (f) => { diminta.push(f); return { ringkasan: semua.ringkasan, cabang: [] }; } }, klienCabang: klienCabangPalsu });
  await giliran();
  l.kolom["#dashboard-dari"].value = "2025-05-12";
  l.kolom["#dashboard-sampai"].value = "2025-05-01";
  l.kirim();
  await giliran();
  assert.equal(diminta.length, 1);
  assert.match(l.akar.innerHTML, /tidak boleh sebelum/);
});

test("layar: cabang di luar daftar dikembalikan ke semua cabang", async () => {
  const diminta = [];
  const l = layarPalsu({ klien: { ringkasan: async (f) => { diminta.push(f); return { ringkasan: semua.ringkasan, cabang: [] }; } }, klienCabang: klienCabangPalsu });
  await giliran();
  l.kolom["#dashboard-cabang"].value = "99";
  l.kirim();
  await giliran();
  assert.equal(diminta[1].cabang, "");
});

test("layar: daftar cabang gagal tidak menghalangi dashboard dan dicoba lagi saat Tampilkan", async () => {
  let percobaan = 0;
  const klienCabang = {
    daftarCabang: async () => {
      percobaan += 1;
      if (percobaan === 1) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return opsiCabang;
    },
  };
  const l = layarPalsu({ klien: { ringkasan: async () => ({ ringkasan: semua.ringkasan, cabang: [normal(utama)] }) }, klienCabang });
  await giliran();
  assert.match(l.akar.innerHTML, /Daftar cabang gagal dimuat: Tidak dapat terhubung/);
  assert.match(l.akar.innerHTML, /Rp18\.450\.000/);
  assert.doesNotMatch(l.akar.innerHTML, /<option value="1">/);
  l.kirim();
  await giliran();
  assert.doesNotMatch(l.akar.innerHTML, /Daftar cabang gagal/);
  assert.match(l.akar.innerHTML, /<option value="1">/);
  assert.equal(percobaan, 2);
});

test("layar: galat ditampilkan dengan data lama dipertahankan; 401 mengakhiri sesi", async () => {
  let panggilan = 0;
  const klien = {
    ringkasan: async () => {
      panggilan += 1;
      if (panggilan === 2) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      if (panggilan === 3) throw new GalatApi("Sesi berakhir. Silakan masuk lagi.", 401);
      return { ringkasan: semua.ringkasan, cabang: [normal(utama)] };
    },
  };
  let sesiBerakhir = 0;
  const l = layarPalsu({ klien, klienCabang: klienCabangPalsu, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.kolom["#dashboard-cabang"].value = "2";
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /Tidak dapat terhubung/);
  assert.match(l.akar.innerHTML, /Rp18\.450\.000/);
  // Keterangan tetap memakai filter yang sedang tampil, bukan isian yang gagal dimuat.
  assert.match(l.akar.innerHTML, /Semua cabang · 01\/05\/2025/);
  assert.equal(sesiBerakhir, 0);
  l.kirim();
  await giliran();
  assert.equal(sesiBerakhir, 1);
});

test("layar: 401 saat memuat daftar cabang mengakhiri sesi", async () => {
  let sesiBerakhir = 0;
  layarPalsu({
    klien: { ringkasan: async () => semua },
    klienCabang: { daftarCabang: async () => { throw new GalatApi("Sesi berakhir.", 401); } },
    sesiBerakhir: () => { sesiBerakhir += 1; },
  });
  await giliran();
  assert.equal(sesiBerakhir, 1);
});

test("layar: gagal memuat pertama kali tetap menyediakan formulir untuk mencoba lagi", async () => {
  const l = layarPalsu({ klien: { ringkasan: async () => { throw new GalatApi("Permintaan gagal.", 500); } }, klienCabang: klienCabangPalsu });
  await giliran();
  assert.match(l.akar.innerHTML, /Permintaan gagal/);
  assert.match(l.akar.innerHTML, /Dashboard belum dimuat/);
  assert.match(l.akar.innerHTML, /id="form-dashboard"/);
});

test("htmlDashboard: tombol ekspor hanya ada setelah data dimuat dan nonaktif saat sibuk", () => {
  const awal = stateAwal({ sekarang: Date.parse("2025-05-12T03:00:00Z") });
  assert.doesNotMatch(htmlDashboard(awal), /data-aksi="ekspor"/);
  const data = { ringkasan: semua.ringkasan, cabang: [normal(utama)] };
  const html = htmlDashboard({ ...awal, data });
  assert.match(html, /<button type="button" class="btn primary" data-aksi="ekspor" data-format="xlsx">Unduh Excel<\/button>/);
  assert.match(html, /<button type="button" class="btn" data-aksi="ekspor" data-format="csv">Unduh CSV<\/button>/);
  assert.match(htmlDashboard({ ...awal, data, sibuk: true }), /disabled data-aksi="ekspor" data-format="csv"/);
});

test("layar: ekspor memakai data dan filter yang sedang tampil, bukan isian formulir", async () => {
  const klien = { ringkasan: async () => ({ ringkasan: semua.ringkasan, cabang: [normal(utama)] }) };
  const l = layarPalsu({ klien, klienCabang: klienCabangPalsu });
  l.klik("csv");
  assert.equal(l.unduhan.length, 0, "belum ada data");
  await giliran();
  // Isian diubah tetapi belum ditampilkan: nama berkas tetap sesuai filter yang dimuat.
  l.kolom["#dashboard-dari"].value = "2024-01-01";
  l.klik("csv");
  l.klik("xlsx");
  l.klik("pdf");
  assert.equal(l.unduhan.length, 2);
  assert.equal(l.unduhan[0].nama, "laporan-laba-kotor_semua-cabang_2025-05-01_2025-05-12.csv");
  assert.match(l.unduhan[0].isi, /Toko Utama Sidoarjo,18450000,14760000,3690000,412/);
  assert.equal(l.unduhan[0].mime, "text/csv;charset=utf-8");
  assert.equal(l.unduhan[1].nama, "laporan-laba-kotor_semua-cabang_2025-05-01_2025-05-12.xlsx");
  assert.ok(l.unduhan[1].isi instanceof Uint8Array);
});

test("layar: ekspor per cabang memuat nama cabang pada berkas; kegagalan membuat berkas ditampilkan", async () => {
  const klien = { ringkasan: async () => ({ ringkasan: semua.ringkasan, cabang: [normal(utama)] }) };
  const l = layarPalsu({ klien, klienCabang: klienCabangPalsu });
  await giliran();
  l.kolom["#dashboard-cabang"].value = "1";
  l.kirim();
  await giliran();
  l.klik("csv");
  assert.equal(l.unduhan[0].nama, "laporan-laba-kotor_toko-utama-sidoarjo_2025-05-01_2025-05-12.csv");

  const gagal = layarPalsu({ klien, klienCabang: klienCabangPalsu, unduh: () => { throw new Error("x"); } });
  await giliran();
  gagal.klik("csv");
  assert.match(gagal.akar.innerHTML, /Berkas gagal dibuat/);
});

test("layar: respons terlambat diabaikan setelah layar lepas dari DOM", async () => {
  const l = layarPalsu({ klien: { ringkasan: async () => semua }, klienCabang: klienCabangPalsu });
  l.akar.isConnected = false;
  const sebelum = l.akar.innerHTML;
  await giliran();
  assert.equal(l.akar.innerHTML, sebelum);
});
