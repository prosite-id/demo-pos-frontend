import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import { htmlKasir, pasangLayarKasir, stateAwal, tambahItem } from "../app/keranjang.js";
import { formatJam, pasangLayarShift } from "../app/shift.js";
import { klienTahan, panelTahan } from "../app/tahan.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const indomie = { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", hargaJual: 3500, aktif: true };
const aqua = { id: "2", barcode: "8992761111111", nama: "Aqua 600ml", hargaJual: 4000, aktif: true };
const baris = (p, qty) => ({ id: p.id, barcode: p.barcode, nama: p.nama, harga: p.hargaJual, qty });

const tahanA = { id: "10", kode: "HOLD-01", ditahanPada: "2025-05-12T01:00:00Z", item: [baris(indomie, 2), baris(aqua, 1)] };
const tahanB = { id: "11", kode: "HOLD-02", ditahanPada: "2025-05-12T02:30:00Z", item: [baris(aqua, 3)] };

test("klienTahan: daftar memakai rute, token, dan memetakan item", async () => {
  const f = fetchPalsu(200, [{ ...tahanA, id: 10, item: [{ ...baris(indomie, 2), id: 1, harga: "3500", qty: "2" }] }]);
  const hasil = await klienTahan({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftar();
  assert.equal(f.panggilan[0].url, "http://api/api/transaksi/tahan");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [{ id: "10", kode: "HOLD-01", ditahanPada: tahanA.ditahanPada, item: [baris(indomie, 2)] }]);
});

test("klienTahan: kode dari server dipakai; bila tidak ada, dibuat dari id", async () => {
  const { kode: _, ...tanpaKode } = tahanB;
  const k = (data) => klienTahan({ token: "t", fetchImpl: fetchPalsu(200, data) }).daftar();
  assert.equal((await k([tanpaKode]))[0].kode, "HOLD-11");
  assert.equal((await k([{ ...tanpaKode, id: "7" }]))[0].kode, "HOLD-07");
  assert.equal((await k([{ ...tahanB, kode: "  " }]))[0].kode, "HOLD-11");
});

test("klienTahan: item dari server harus memenuhi aturan keranjang (qty maks 999, id tidak kembar)", async () => {
  const k = (item) => klienTahan({ token: "t", fetchImpl: fetchPalsu(200, [{ ...tahanB, item }]) });
  assert.equal((await k([baris(aqua, 999)]).daftar())[0].item[0].qty, 999);
  await assert.rejects(k([baris(aqua, 1000)]).daftar(), /tidak valid/);
  await assert.rejects(k([baris(aqua, 1), baris(indomie, 1), baris(aqua, 2)]).daftar(), /tidak valid/);
  // Aturan yang sama berlaku untuk respons tahan dan lanjutkan, yang langsung menjadi keranjang.
  const satu = (item) => klienTahan({ token: "t", fetchImpl: fetchPalsu(200, { ...tahanB, item }) });
  await assert.rejects(satu([baris(aqua, 1000)]).lanjutkan("11"), /tidak valid/);
  await assert.rejects(satu([baris(aqua, 1), baris(aqua, 2)]).lanjutkan("11"), /tidak valid/);
  await assert.rejects(satu([baris(aqua, 1), baris(aqua, 2)]).tahan([baris(aqua, 3)]), /tidak valid/);
});

test("formatJam: jam WIB dua digit dan nilai tidak valid", () => {
  assert.equal(formatJam("2025-05-12T02:42:00Z"), "09:42");
  assert.equal(formatJam("2025-05-12T17:05:00Z"), "00:05");
  assert.equal(formatJam("bukan tanggal"), "–");
});

test("klienTahan: tahan hanya mengirim produkId dan qty (harga tidak dikirim)", async () => {
  const f = fetchPalsu(201, tahanA);
  const hasil = await klienTahan({ token: "t", fetchImpl: f }).tahan([baris(indomie, 2), baris(aqua, 1)]);
  assert.equal(f.panggilan[0].url, "/api/transaksi/tahan");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), { item: [{ produkId: "1", qty: 2 }, { produkId: "2", qty: 1 }] });
  assert.equal(hasil.id, "10");
});

test("klienTahan: lanjutkan memakai id ter-encode", async () => {
  const f = fetchPalsu(200, tahanA);
  await klienTahan({ token: "t", fetchImpl: f }).lanjutkan("a/b");
  assert.equal(f.panggilan[0].url, "/api/transaksi/tahan/a%2Fb/lanjut");
  assert.equal(f.panggilan[0].opsi.method, "POST");
});

test("klienTahan: galat status, jaringan, dan respons tidak valid", async () => {
  const k = (fetchImpl) => klienTahan({ token: "t", fetchImpl });
  await assert.rejects(k(fetchPalsu(401, {})).daftar(), (e) => e instanceof GalatApi && e.status === 401);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).daftar(), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { id: 1 })).daftar(), /tidak valid/);
  // Satu entri rusak membatalkan seluruh daftar, bukan hilang diam-diam.
  await assert.rejects(k(fetchPalsu(200, [tahanA, { id: "9", item: [] }])).daftar(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, [{ ...tahanA, item: [{ ...baris(aqua, 1), harga: 0 }] }])).daftar(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, [{ ...tahanA, item: [{ ...baris(aqua, 1), qty: 1.5 }] }])).daftar(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, { nama: "x" })).tahan([baris(aqua, 1)]), /tidak valid/);
  await assert.rejects(k(fetchPalsu(409, {})).lanjutkan("10"), (e) => e.status === 409);
});

test("panelTahan: memuat, gagal, kosong, dan daftar", () => {
  assert.match(panelTahan({ daftar: null, bisaLanjut: true }), /Memuat transaksi ditahan/);
  const gagal = panelTahan({ daftar: null, gagal: true, bisaLanjut: true });
  assert.match(gagal, /gagal dimuat/);
  assert.match(gagal, /data-aksi="muat-tahan"/);
  assert.match(panelTahan({ daftar: [], bisaLanjut: true }), /Tidak ada transaksi ditahan/);

  const html = panelTahan({ daftar: [tahanA, tahanB], bisaLanjut: true });
  // Format baris mengikuti prototipe layar 2: "HOLD-01 • 3 item • Rp56.000 • 09:42".
  assert.match(html, /HOLD-01 • 3 item • Rp11\.000 • 08:00/);
  assert.match(html, /HOLD-02 • 3 item • Rp12\.000 • 09:30/);
  assert.match(html, /aria-label="Lanjutkan HOLD-01"/);
  assert.match(html, /Indomie Goreng 85g, Aqua 600ml/);
  assert.match(html, /data-aksi="lanjut" data-id="10"/);
  assert.doesNotMatch(html, /disabled/);
  assert.doesNotMatch(html, /Tahan transaksi saat ini/);
});

test("panelTahan: lanjut dinonaktifkan bila keranjang berisi atau sibuk, nama ter-escape dan diringkas", () => {
  const terisi = panelTahan({ daftar: [tahanA], bisaLanjut: false });
  assert.match(terisi, /aria-label="Lanjutkan HOLD-01" disabled/);
  assert.match(terisi, /Tahan transaksi saat ini atau hapus semua barang/);
  assert.match(panelTahan({ daftar: [tahanA], bisaLanjut: true, sibuk: true }), /disabled/);

  const jahat = { id: "12", kode: "HOLD-03", ditahanPada: "", item: ["<b>a</b>", "b", "c", "d"].map((nama, i) => ({ ...baris(aqua, 1), id: String(i), nama })) };
  const html = panelTahan({ daftar: [jahat], bisaLanjut: true });
  assert.doesNotMatch(html, /<b>a<\/b>/);
  assert.match(html, /&lt;b&gt;a&lt;\/b&gt;, b, c, dst\./);
  assert.doesNotMatch(html, /, d(?!st)/);
});

test("htmlKasir: tombol dan daftar ditahan hanya tampil bila fitur aktif", () => {
  const keranjang = tambahItem([], aqua, 1).keranjang;
  const mati = htmlKasir({ ...stateAwal(), keranjang });
  assert.doesNotMatch(mati, /data-aksi="tahan"|Transaksi Ditahan/);

  const kosong = htmlKasir(stateAwal(true));
  assert.match(kosong, /<button type="button" class="btn" aria-label="Tahan transaksi" disabled data-aksi="tahan">Tahan<\/button>/);
  assert.match(kosong, /Transaksi Ditahan/);

  const aktif = htmlKasir({ ...stateAwal(true), keranjang, tahan: [tahanA] });
  assert.match(aktif, /<button type="button" class="btn" aria-label="Tahan transaksi" data-aksi="tahan">Tahan<\/button>/);
  assert.match(aktif, /Tahan transaksi saat ini atau hapus semua barang/);

  const sibuk = htmlKasir({ ...stateAwal(true), keranjang, sibuk: true });
  assert.match(sibuk, /disabled data-aksi="tahan"/);
  assert.match(sibuk, /aria-label="Hapus Aqua 600ml" disabled/);
});

// DOM minimal: memasang layar, memicu submit pencarian, dan klik tombol berdata-aksi.
function layarPalsu({ klien, tahan, saatTahanBerubah }) {
  const pendengar = {};
  const kolom = { "#kasir-cari": { value: "", focus() {} }, "#kasir-jumlah": { value: "1", focus() {} } };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => kolom[sel] ?? null,
    contains: () => false,
  };
  const wadah = { ownerDocument: { createElement: () => akar, activeElement: null }, replaceChildren() {} };
  let sesiBerakhir = 0;
  const layar = pasangLayarKasir({ wadah, klien, klienTahan: tahan, saatSesiBerakhir: () => { sesiBerakhir += 1; }, saatTahanBerubah });
  const pindai = (barcode) => {
    kolom["#kasir-cari"].value = barcode;
    pendengar.submit({ preventDefault() {}, target: { id: "form-kasir-cari" } });
  };
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  return { layar, akar, pindai, klik, sesiBerakhir: () => sesiBerakhir };
}

const giliran = () => new Promise((r) => setImmediate(r));
const tertunda = () => {
  let selesai, gagal;
  const janji = new Promise((resolve, tolak) => { selesai = resolve; gagal = tolak; });
  return { janji, selesai, gagal };
};
const katalog = { cari: async () => [indomie] };

test("layar kasir: tahan mengosongkan keranjang, menambah daftar, dan melaporkan jumlah", async () => {
  const dikirim = [];
  const laporan = [];
  const tahan = {
    daftar: async () => [tahanB],
    tahan: async (keranjang) => { dikirim.push(keranjang); return tahanA; },
  };
  const { layar, akar, pindai, klik } = layarPalsu({ klien: katalog, tahan, saatTahanBerubah: (n) => laporan.push(n) });
  await layar.muatTahan();
  assert.deepEqual(laporan, [1]);
  pindai(indomie.barcode);
  await giliran();
  assert.equal(layar.kosong(), false);

  klik("tahan");
  await giliran();
  assert.equal(layar.kosong(), true);
  assert.deepEqual(dikirim, [[baris(indomie, 1)]]);
  assert.deepEqual(laporan, [1, 2]);
  assert.match(akar.innerHTML, /Transaksi ditahan\./);
  assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="10"/);
  assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="11"/);
});

test("layar kasir: tahan dengan keranjang kosong tidak memanggil server", async () => {
  let dipanggil = 0;
  const tahan = { daftar: async () => [], tahan: async () => { dipanggil += 1; return tahanA; } };
  const { layar, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  klik("tahan");
  await giliran();
  assert.equal(dipanggil, 0);
});

test("layar kasir: tahan gagal membiarkan keranjang utuh dan menampilkan galat", async () => {
  const tahan = { daftar: async () => [], tahan: async () => { throw new GalatApi("Permintaan gagal. Coba lagi beberapa saat lagi.", 500); } };
  const { layar, akar, pindai, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  pindai(indomie.barcode);
  await giliran();
  klik("tahan");
  await giliran();
  assert.equal(layar.kosong(), false);
  assert.match(akar.innerHTML, /Permintaan gagal/);
  assert.doesNotMatch(akar.innerHTML, /Transaksi ditahan\./);
  // Tombol aktif lagi supaya kasir bisa mencoba ulang.
  assert.doesNotMatch(akar.innerHTML, /disabled data-aksi="tahan"/);
});

test("layar kasir: tahan ditolak selama scan belum dijawab server", async () => {
  let dipanggil = 0;
  const tahan = { daftar: async () => [], tahan: async () => { dipanggil += 1; return tahanA; } };
  const scan = tertunda();
  let panggilanCari = 0;
  const klien = { cari: () => (++panggilanCari === 1 ? Promise.resolve([indomie]) : scan.janji) };
  const { layar, akar, pindai, klik } = layarPalsu({ klien, tahan });
  await layar.muatTahan();
  pindai(indomie.barcode);
  await giliran();
  pindai(aqua.barcode); // scan kedua masih menunggu server
  klik("tahan");
  await giliran();
  assert.equal(dipanggil, 0);
  assert.match(akar.innerHTML, /Tunggu pemindaian selesai/);
  scan.selesai([aqua]);
  await giliran();
  klik("tahan");
  await giliran();
  assert.equal(dipanggil, 1);
});

test("layar kasir: selama permintaan tahan berjalan, klik dan scan diabaikan; respons setelah dikosongkan dibuang", async () => {
  const permintaan = tertunda();
  let dipanggil = 0;
  const tahan = { daftar: async () => [], tahan: () => { dipanggil += 1; return permintaan.janji; } };
  const { layar, akar, pindai, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  pindai(indomie.barcode);
  await giliran();
  klik("tahan");
  klik("tahan"); // klik ganda tidak boleh menahan dua kali
  assert.equal(dipanggil, 1);
  assert.match(akar.innerHTML, /disabled data-aksi="tahan"/);
  klik("hapus", "1"); // keranjang terkunci
  pindai(aqua.barcode);
  assert.equal(layar.kosong(), false);

  layar.kosongkan(); // shift ditutup selagi permintaan berjalan
  permintaan.selesai(tahanA);
  await giliran();
  assert.equal(layar.kosong(), true);
  assert.doesNotMatch(akar.innerHTML, /Transaksi ditahan\./);
});

test("layar kasir: lanjutkan memuat item ke keranjang dan mengeluarkannya dari daftar", async () => {
  const laporan = [];
  const dilanjutkan = [];
  const tahan = {
    daftar: async () => [tahanA, tahanB],
    lanjutkan: async (id) => { dilanjutkan.push(id); return tahanA; },
  };
  const { layar, akar, klik } = layarPalsu({ klien: katalog, tahan, saatTahanBerubah: (n) => laporan.push(n) });
  await layar.muatTahan();
  klik("lanjut", "10");
  await giliran();
  assert.deepEqual(dilanjutkan, ["10"]);
  assert.equal(layar.kosong(), false);
  assert.deepEqual(laporan, [2, 1]);
  assert.match(akar.innerHTML, /Transaksi ditahan dilanjutkan\./);
  assert.match(akar.innerHTML, /<p class="total">Rp11\.000<\/p><p class="muted">3 item<\/p>/);
  assert.doesNotMatch(akar.innerHTML, /data-aksi="lanjut" data-id="10"/);
  assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="11"/);
});

test("layar kasir: lanjutkan ditolak bila keranjang masih berisi", async () => {
  let dipanggil = 0;
  const tahan = { daftar: async () => [tahanA], lanjutkan: async () => { dipanggil += 1; return tahanA; } };
  const { layar, akar, pindai, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  pindai(indomie.barcode);
  await giliran();
  klik("lanjut", "10");
  await giliran();
  assert.equal(dipanggil, 0);
  assert.match(akar.innerHTML, /Tahan transaksi saat ini atau hapus semua barang/);
});

test("layar kasir: lanjutkan yang sudah diambil di tempat lain memuat ulang daftar dan keranjang tetap kosong", async () => {
  let muat = 0;
  const tahan = {
    daftar: async () => (++muat === 1 ? [tahanA, tahanB] : [tahanB]),
    lanjutkan: async () => { throw new GalatApi("Data bentrok.", 409); },
  };
  const { layar, akar, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  klik("lanjut", "10");
  await giliran();
  assert.equal(muat, 2);
  assert.equal(layar.kosong(), true);
  assert.match(akar.innerHTML, /sudah tidak ada di daftar/);
  assert.doesNotMatch(akar.innerHTML, /Data bentrok/);
  assert.doesNotMatch(akar.innerHTML, /data-aksi="lanjut" data-id="10"/);
  assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="11"/);
});

test("layar kasir: lanjutkan gagal tak pasti (jaringan/respons rusak/5xx) memuat ulang daftar dengan petunjuk", async () => {
  for (const galat of [
    new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0),
    new GalatApi("Respons server tidak valid.", 200),
    new GalatApi("Permintaan gagal. Coba lagi beberapa saat lagi.", 500),
  ]) {
    let muat = 0;
    const tahan = {
      // Server sudah mengeluarkan HOLD-01 sebelum respons hilang: daftar kedua tidak memuatnya lagi.
      daftar: async () => (++muat === 1 ? [tahanA, tahanB] : [tahanB]),
      lanjutkan: async () => { throw galat; },
    };
    const { layar, akar, klik } = layarPalsu({ klien: katalog, tahan });
    await layar.muatTahan();
    klik("lanjut", "10");
    await giliran();
    assert.equal(muat, 2, galat.message);
    assert.equal(layar.kosong(), true);
    assert.match(akar.innerHTML, new RegExp(`${galat.message.replace(/[.]/g, "\\.")} Daftar sudah dimuat ulang; bila transaksi ini tidak ada lagi di daftar, hubungi Kepala Toko\\.`));
    assert.doesNotMatch(akar.innerHTML, /data-aksi="lanjut" data-id="10"/);
    assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="11"/);
  }
});

test("layar kasir: lanjutkan ditolak 4xx lain memuat ulang daftar tanpa petunjuk tambahan", async () => {
  let muat = 0;
  const tahan = { daftar: async () => { muat += 1; return [tahanA]; }, lanjutkan: async () => { throw new GalatApi("Anda tidak memiliki hak akses.", 403); } };
  const { layar, akar, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  klik("lanjut", "10");
  await giliran();
  assert.equal(muat, 2);
  assert.match(akar.innerHTML, /Anda tidak memiliki hak akses\./);
  assert.doesNotMatch(akar.innerHTML, /hubungi Kepala Toko/);
});

test("layar kasir: tahan gagal tak pasti memuat ulang daftar dan meminta memeriksa agar tidak ganda", async () => {
  let muat = 0;
  const tahan = {
    // Server sudah menyimpan tahanan, tetapi respons tahan rusak: daftar muat ulang menampilkannya.
    daftar: async () => (++muat === 1 ? [] : [tahanA]),
    tahan: async () => { throw new GalatApi("Respons server tidak valid.", 200); },
  };
  const { layar, akar, pindai, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  pindai(indomie.barcode);
  await giliran();
  klik("tahan");
  await giliran();
  assert.equal(muat, 2);
  assert.equal(layar.kosong(), false, "keranjang tidak dikosongkan bila hasil tidak pasti");
  assert.match(akar.innerHTML, /Respons server tidak valid\. Periksa daftar transaksi ditahan sebelum mencoba lagi agar tidak ganda\./);
  assert.match(akar.innerHTML, /HOLD-01/);

  // Galat 4xx (mis. tidak ada shift terbuka) tetap ditampilkan apa adanya.
  const ditolak = layarPalsu({ klien: katalog, tahan: { daftar: async () => [], tahan: async () => { throw new GalatApi("Data bentrok.", 409); } } });
  await ditolak.layar.muatTahan();
  ditolak.pindai(indomie.barcode);
  await giliran();
  ditolak.klik("tahan");
  await giliran();
  assert.match(ditolak.akar.innerHTML, /Data bentrok\./);
  assert.doesNotMatch(ditolak.akar.innerHTML, /tidak ganda/);
});

test("layar kasir: pemuatan daftar gagal bisa diulang; 401 mengakhiri sesi", async () => {
  let gagal = true;
  const tahan = { daftar: async () => { if (gagal) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0); return [tahanB]; } };
  const { layar, akar, klik } = layarPalsu({ klien: katalog, tahan });
  await layar.muatTahan();
  assert.match(akar.innerHTML, /gagal dimuat/);
  assert.doesNotMatch(akar.innerHTML, /Tidak ada transaksi ditahan/);
  gagal = false;
  klik("muat-tahan");
  await giliran();
  assert.doesNotMatch(akar.innerHTML, /gagal dimuat/);
  assert.match(akar.innerHTML, /data-aksi="lanjut" data-id="11"/);

  const habis = layarPalsu({ klien: katalog, tahan: { daftar: async () => { throw new GalatApi("Sesi berakhir.", 401); } } });
  await habis.layar.muatTahan();
  assert.equal(habis.sesiBerakhir(), 1);
});

test("layar kasir: pemuatan daftar yang lebih lama tidak menimpa hasil yang lebih baru", async () => {
  const pertama = tertunda();
  let n = 0;
  const tahan = { daftar: () => (++n === 1 ? pertama.janji : Promise.resolve([tahanB])) };
  const { layar, akar } = layarPalsu({ klien: katalog, tahan });
  const lama = layar.muatTahan();
  await layar.muatTahan();
  pertama.selesai([tahanA]);
  await lama;
  assert.match(akar.innerHTML, /data-id="11"/);
  assert.doesNotMatch(akar.innerHTML, /data-id="10"/);
});

test("layar kasir: kosongkan membuang daftar ditahan dan pemuatan yang belum selesai", async () => {
  const muat = tertunda();
  const laporan = [];
  const { layar, akar } = layarPalsu({ klien: katalog, tahan: { daftar: () => muat.janji }, saatTahanBerubah: (n) => laporan.push(n) });
  const proses = layar.muatTahan();
  layar.kosongkan(); // shift ditutup
  muat.selesai([tahanA]);
  await proses;
  assert.deepEqual(laporan, []);
  assert.match(akar.innerHTML, /Memuat transaksi ditahan/);
});

test("layar shift: setDitahan memperbarui hitungan Ditahan pada shift terbuka", async () => {
  const shift = { id: "7", kasir: "Rina", terminal: "Kasir 1", dibukaPada: "2025-05-12T01:00:00Z", modalAwal: 200000, jumlahTransaksi: 3, ditahan: 0 };
  const akar = { isConnected: true, innerHTML: "", addEventListener() {}, querySelector: () => null };
  const wadah = { ownerDocument: { createElement: () => akar }, replaceChildren() {} };
  const layar = pasangLayarShift({ wadah, klien: { shiftAktif: async () => shift }, terminal: "Kasir 1", saatSesiBerakhir() {} });
  layar.setDitahan(5); // sebelum shift dimuat: diabaikan
  await giliran();
  assert.doesNotMatch(akar.innerHTML, /masih ditahan/);
  layar.setDitahan(2);
  assert.match(akar.innerHTML, /2 transaksi masih ditahan/);
  layar.setDitahan(0);
  assert.doesNotMatch(akar.innerHTML, /masih ditahan/);
  assert.equal(layar.akar, akar);
});

test("layar kasir tanpa klienTahan: tidak ada fitur tahan", async () => {
  const { layar, akar, klik } = layarPalsu({ klien: katalog });
  await layar.muatTahan();
  klik("tahan");
  klik("lanjut", "10");
  assert.doesNotMatch(akar.innerHTML, /data-aksi="tahan"|Transaksi Ditahan/);
});
