import assert from "node:assert/strict";
import test from "node:test";
import {
  MAKS_NOMINAL, buatKunci, hitungKembalian, klienBayar, panelBayar, panelBerhasil, validasiBayar,
} from "../app/bayar.js";
import { GalatApi } from "../app/cabang.js";
import { htmlKasir, pasangLayarKasir, stateAwal, tambahItem } from "../app/keranjang.js";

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

const lunas = {
  id: 77, nomor: "TRX-SDA-0512-038", total: 3500, nominal: 5000, kembalian: 1500, metode: "tunai", dibayarPada: "2025-05-12T03:21:00Z",
};

test("validasiBayar: nominal wajib, bulat, dalam batas", () => {
  const v = (nominal) => validasiBayar({ metode: "tunai", total: 3500, nominal, referensi: "" });
  assert.deepEqual(v("3500"), {});
  assert.match(v("").nominal, /wajib/);
  assert.match(v("  ").nominal, /wajib/);
  for (const salah of ["abc", "3.500", "3,5", "-5", "0", "1e3"]) assert.match(v(salah).nominal, /angka bulat/, salah);
  assert.match(v(String(MAKS_NOMINAL + 1)).nominal, /maksimal/);
});

test("validasiBayar: tunai boleh lebih besar dari total tapi tidak kurang; referensi tidak diminta", () => {
  const v = (nominal) => validasiBayar({ metode: "tunai", total: 3500, nominal, referensi: "" });
  assert.deepEqual(v("5000"), {});
  assert.deepEqual(v("3500"), {});
  assert.match(v("3499").nominal, /kurang dari total Rp3\.500/);
});

test("validasiBayar: QRIS/transfer harus pas dan wajib bernomor referensi EDC", () => {
  for (const metode of ["qris", "transfer"]) {
    const v = (nominal, referensi) => validasiBayar({ metode, total: 3500, nominal, referensi });
    assert.deepEqual(v("3500", "REF 204518"), {});
    assert.match(v("5000", "REF 204518").nominal, /harus sama dengan total Rp3\.500/);
    assert.match(v("3000", "REF 204518").nominal, /harus sama dengan total/);
    assert.match(v("3500", "").referensi, /wajib/);
    assert.match(v("3500", "   ").referensi, /wajib/);
    assert.match(v("3500", "ab").referensi, /4–30 karakter/);
    assert.match(v("3500", "x".repeat(31)).referensi, /4–30 karakter/);
    assert.match(v("3500", "<b>1234</b>").referensi, /4–30 karakter/);
    assert.deepEqual(v("3500", "  204518  "), {});
  }
  assert.match(validasiBayar({ metode: "kartu", total: 1, nominal: "1" }).metode, /Pilih metode/);
});

test("hitungKembalian: hanya tunai, tidak pernah negatif", () => {
  assert.equal(hitungKembalian({ metode: "tunai", total: 3500, nominal: "5000" }), 1500);
  assert.equal(hitungKembalian({ metode: "tunai", total: 3500, nominal: "1000" }), 0);
  assert.equal(hitungKembalian({ metode: "tunai", total: 3500, nominal: "abc" }), 0);
  assert.equal(hitungKembalian({ metode: "qris", total: 3500, nominal: "5000" }), 0);
});

test("buatKunci: unik setiap panggilan", () => {
  assert.notEqual(buatKunci(), buatKunci());
  assert.ok(buatKunci().length >= 16);
});

test("klienBayar: rute, token, badan permintaan tanpa harga; referensi hanya untuk non-tunai", async () => {
  const keranjang = [baris(indomie, 2), baris(aqua, 1)];
  const f = fetchPalsu(201, { ...lunas, total: 11000, nominal: 20000, kembalian: 9000 });
  const hasil = await klienBayar({ token: "tkn", fetchImpl: f, baseUrl: "http://api" })
    .bayar({ kunci: "k-1", keranjang, metode: "tunai", nominal: "20000", referensi: "abaikan" });
  assert.equal(f.panggilan[0].url, "http://api/api/transaksi/bayar");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), {
    kunci: "k-1", item: [{ produkId: "1", qty: 2 }, { produkId: "2", qty: 1 }], metode: "tunai", nominal: 20000,
  });
  assert.deepEqual(hasil, {
    id: "77", nomor: "TRX-SDA-0512-038", total: 11000, nominal: 20000, kembalian: 9000, metode: "tunai", referensi: "", dibayarPada: lunas.dibayarPada,
  });

  const f2 = fetchPalsu(201, { ...lunas, metode: "qris", total: 3500, nominal: 3500, kembalian: 0, referensi: "REF 204518" });
  const qris = await klienBayar({ token: "t", fetchImpl: f2 })
    .bayar({ kunci: "k-2", keranjang: [baris(indomie, 1)], metode: "qris", nominal: "3500", referensi: " REF 204518 " });
  assert.deepEqual(JSON.parse(f2.panggilan[0].opsi.body), {
    kunci: "k-2", item: [{ produkId: "1", qty: 1 }], metode: "qris", nominal: 3500, referensi: "REF 204518",
  });
  assert.equal(qris.referensi, "REF 204518");
});

test("klienBayar: respons tidak valid atau metode berbeda dari yang dikirim ditolak; galat status diteruskan", async () => {
  const kirim = (fetchImpl, metode = "tunai") => klienBayar({ token: "t", fetchImpl })
    .bayar({ kunci: "k", keranjang: [baris(indomie, 1)], metode, nominal: "5000", referensi: "REF 1234" });
  for (const rusak of [{ id: 1 }, { ...lunas, nomor: "" }, { ...lunas, total: 0 }, { ...lunas, kembalian: -1 }, { ...lunas, metode: "kartu" }, { ...lunas, nominal: "x" }]) {
    await assert.rejects(kirim(fetchPalsu(201, rusak)), /tidak valid/);
  }
  await assert.rejects(kirim(fetchPalsu(201, lunas), "qris"), /tidak valid/);
  await assert.rejects(kirim(fetchPalsu(401, {})), (e) => e instanceof GalatApi && e.status === 401);
  await assert.rejects(kirim(fetchPalsu(422, {})), (e) => e.status === 422);
  await assert.rejects(kirim(async () => { throw new TypeError("x"); }), /terhubung/);
});

test("klienBayar: kembalian dihitung klien bila server tidak mengirimnya", async () => {
  const { kembalian: _, ...tanpa } = lunas;
  const hasil = await klienBayar({ token: "t", fetchImpl: fetchPalsu(201, tanpa) })
    .bayar({ kunci: "k", keranjang: [baris(indomie, 1)], metode: "tunai", nominal: "5000" });
  assert.equal(hasil.kembalian, 1500);
});

test("panelBayar: tab metode, kolom referensi hanya non-tunai, kembalian hanya tunai, galat dan sibuk", () => {
  const nilai = { nominal: "5000", referensi: "" };
  const tunai = panelBayar({ bayar: { metode: "tunai", nilai, galat: {} }, total: 3500 });
  assert.match(tunai, /role="tab" aria-selected="true" data-aksi="bayar-metode" data-id="tunai">Tunai</);
  assert.match(tunai, /aria-selected="false" data-aksi="bayar-metode" data-id="qris">QRIS</);
  assert.match(tunai, /id="bayar-nominal"[^>]*value="5000"/);
  assert.match(tunai, /<b id="bayar-kembalian">Rp1\.500<\/b>/);
  assert.doesNotMatch(tunai, /bayar-referensi/);
  assert.match(tunai, /Rp3\.500/);

  const transfer = panelBayar({
    bayar: { metode: "transfer", nilai: { nominal: "3500", referensi: "<i>x</i>" }, galat: { referensi: "No. referensi EDC wajib diisi." } },
    total: 3500,
  });
  assert.match(transfer, /id="bayar-referensi"[^>]*value="&lt;i&gt;x&lt;\/i&gt;"/);
  assert.match(transfer, /No\. referensi EDC wajib diisi\./);
  assert.doesNotMatch(transfer, /bayar-kembalian/);

  const sibuk = panelBayar({ bayar: { metode: "tunai", nilai, galat: {} }, total: 3500, sibuk: true });
  assert.match(sibuk, /<button type="submit" class="btn primary" disabled>Konfirmasi Pembayaran/);
  assert.match(sibuk, /disabled data-aksi="bayar-batal"/);
});

test("panelBerhasil: ringkasan, kembalian tunai, referensi ter-escape", () => {
  const tunai = panelBerhasil({ hasil: { ...lunas, id: "77", referensi: "" } });
  assert.match(tunai, /TRX-SDA-0512-038/);
  assert.match(tunai, /Rp1\.500/);
  assert.match(tunai, /data-aksi="bayar-selesai"/);
  assert.doesNotMatch(tunai, /No\. referensi/);
  const qris = panelBerhasil({ hasil: { ...lunas, metode: "qris", nominal: 3500, kembalian: 0, referensi: "<b>1</b>" } });
  assert.match(qris, /Dibayar \(QRIS\)/);
  assert.doesNotMatch(qris, />Kembalian</);
  assert.match(qris, /No\. referensi EDC: &lt;b&gt;1&lt;\/b&gt;/);
});

test("htmlKasir: tombol Bayar hanya bila fitur aktif, nonaktif bila keranjang kosong; panel bayar mengunci keranjang", () => {
  const keranjang = tambahItem([], aqua, 1).keranjang;
  assert.doesNotMatch(htmlKasir({ ...stateAwal(), keranjang }), /data-aksi="bayar"/);
  assert.match(htmlKasir(stateAwal(false, true)), /class="btn primary" disabled data-aksi="bayar">Bayar</);
  assert.match(htmlKasir({ ...stateAwal(false, true), keranjang }), /class="btn primary" data-aksi="bayar">Bayar</);

  const bayar = { metode: "tunai", nilai: { nominal: "4000", referensi: "" }, galat: {}, kunci: "k" };
  const html = htmlKasir({ ...stateAwal(true, true), keranjang, bayar });
  assert.match(html, /form-bayar/);
  assert.doesNotMatch(html, /form-kasir-cari/);
  assert.match(html, /aria-label="Hapus Aqua 600ml" disabled/);
  assert.match(html, /class="btn primary" disabled data-aksi="bayar">Bayar</);
  assert.match(html, /disabled data-aksi="tahan"/);
});

// DOM minimal: kolom bisa ditambah sesuai panel yang tampil; klik memakai data-aksi.
function layarPalsu({ klien, bayar, tahan, saatSesiBerakhir }) {
  const pendengar = {};
  const kolom = {
    "#kasir-cari": { value: "", focus() {} },
    "#kasir-jumlah": { value: "1", focus() {} },
    "#bayar-nominal": { value: "", focus() {} },
    "#bayar-referensi": { value: "", focus() {} },
    "#bayar-kembalian": { textContent: "" },
  };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    // Kolom hanya ada di DOM bila html terakhir memuat id-nya.
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
    contains: () => false,
  };
  const wadah = { ownerDocument: { createElement: () => akar, activeElement: null }, replaceChildren() {} };
  let sesiBerakhir = 0;
  const layar = pasangLayarKasir({ wadah, klien, klienTahan: tahan, klienBayar: bayar, saatSesiBerakhir: () => { sesiBerakhir += 1; } });
  const pindai = (barcode) => {
    kolom["#kasir-cari"].value = barcode;
    pendengar.submit({ preventDefault() {}, target: { id: "form-kasir-cari" } });
  };
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  const isi = (nominal, referensi = "") => {
    kolom["#bayar-nominal"].value = nominal;
    kolom["#bayar-referensi"].value = referensi;
  };
  const ketik = (nominal) => {
    kolom["#bayar-nominal"].value = nominal;
    pendengar.input({ target: { id: "bayar-nominal" } });
  };
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-bayar" } });
  return { layar, akar, kolom, pindai, klik, isi, ketik, kirim, sesiBerakhir: () => sesiBerakhir };
}

const giliran = () => new Promise((r) => setImmediate(r));
const katalog = { cari: async () => [indomie] };

async function denganBarang(opsi) {
  const l = layarPalsu({ klien: katalog, ...opsi });
  l.pindai(indomie.barcode);
  await giliran();
  return l;
}

test("layar kasir: bayar tunai mengirim kunci+item+nominal, mengosongkan keranjang, dan menampilkan kembalian", async () => {
  const dikirim = [];
  const bayar = { bayar: async (p) => { dikirim.push(p); return { ...lunas, id: "77" }; } };
  const { layar, akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  assert.match(akar.innerHTML, /form-bayar/);
  assert.match(akar.innerHTML, /id="bayar-nominal"[^>]*value="3500"/); // diisi total sebagai nominal awal
  isi("5000");
  kirim();
  await giliran();
  assert.equal(dikirim.length, 1);
  assert.deepEqual(
    { ...dikirim[0], kunci: typeof dikirim[0].kunci },
    { kunci: "string", keranjang: [baris(indomie, 1)], metode: "tunai", nominal: "5000", referensi: "" },
  );
  assert.equal(layar.kosong(), true);
  assert.match(akar.innerHTML, /Pembayaran Berhasil/);
  assert.match(akar.innerHTML, /Rp1\.500/);
  assert.doesNotMatch(akar.innerHTML, /form-bayar/);
  assert.match(akar.innerHTML, /form-kasir-cari/);

  klik("bayar-selesai");
  assert.doesNotMatch(akar.innerHTML, /Pembayaran Berhasil/);
});

test("layar kasir: QRIS/transfer perlu nomor referensi dan nominal pas; ganti metode mengisi nominal = total", async () => {
  const dikirim = [];
  const bayar = { bayar: async (p) => { dikirim.push(p); return { ...lunas, metode: p.metode, nominal: 3500, kembalian: 0, referensi: p.referensi }; } };
  const { akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("5000");
  klik("bayar-metode", "qris");
  assert.match(akar.innerHTML, /id="bayar-nominal"[^>]*value="3500"/);
  assert.match(akar.innerHTML, /id="bayar-referensi"/);

  isi("3500", "");
  kirim();
  await giliran();
  assert.equal(dikirim.length, 0);
  assert.match(akar.innerHTML, /No\. referensi EDC wajib diisi\./);

  isi("3500", "REF 204518");
  kirim();
  await giliran();
  assert.equal(dikirim.length, 1);
  assert.equal(dikirim[0].metode, "qris");
  assert.equal(dikirim[0].referensi, "REF 204518");
  assert.match(akar.innerHTML, /No\. referensi EDC: REF 204518/);
});

test("layar kasir: nominal tunai kurang dari total ditolak tanpa memanggil server", async () => {
  let dipanggil = 0;
  const bayar = { bayar: async () => { dipanggil += 1; return lunas; } };
  const { layar, akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("3000");
  kirim();
  await giliran();
  assert.equal(dipanggil, 0);
  assert.equal(layar.kosong(), false);
  assert.match(akar.innerHTML, /Nominal kurang dari total Rp3\.500/);
});

test("layar kasir: kembalian tunai ikut berubah saat mengetik", async () => {
  const { kolom, klik, ketik } = await denganBarang({ bayar: { bayar: async () => lunas } });
  klik("bayar");
  ketik("10000");
  assert.equal(kolom["#bayar-kembalian"].textContent, "Rp6.500");
  ketik("1000");
  assert.equal(kolom["#bayar-kembalian"].textContent, "Rp0");
});

test("layar kasir: selama panel bayar terbuka keranjang, scan, dan tahan terkunci; Batal membukanya lagi", async () => {
  const tahan = { daftar: async () => [], tahan: async () => { throw new Error("tidak boleh"); } };
  const { layar, akar, klik, pindai } = await denganBarang({ bayar: { bayar: async () => lunas }, tahan });
  klik("bayar");
  klik("hapus", "1");
  klik("tambah", "1");
  klik("tahan");
  pindai(aqua.barcode);
  await giliran();
  assert.match(akar.innerHTML, /<b>1<\/b>/);
  assert.equal(layar.kosong(), false);

  klik("bayar-batal");
  assert.doesNotMatch(akar.innerHTML, /form-bayar/);
  assert.match(akar.innerHTML, /form-kasir-cari/);
  klik("tambah", "1");
  assert.match(akar.innerHTML, /<b>2<\/b>/);
});

test("layar kasir: Bayar ditolak bila keranjang kosong atau scan belum dijawab", async () => {
  const bayar = { bayar: async () => lunas };
  const kosong = layarPalsu({ klien: katalog, bayar });
  kosong.klik("bayar");
  assert.doesNotMatch(kosong.akar.innerHTML, /form-bayar/);

  let selesai;
  const l = layarPalsu({ klien: { cari: () => new Promise((r) => { selesai = () => r([indomie]); }) }, bayar });
  l.pindai(indomie.barcode);
  await giliran();
  l.klik("bayar");
  assert.doesNotMatch(l.akar.innerHTML, /form-bayar/);
  selesai();
  await giliran();
  l.klik("bayar");
  assert.match(l.akar.innerHTML, /form-bayar/);
});

test("layar kasir: tanpa klienBayar tidak ada tombol Bayar", async () => {
  const { akar } = await denganBarang({});
  assert.doesNotMatch(akar.innerHTML, /data-aksi="bayar"/);
});

test("layar kasir: bayar ditolak server (4xx) membiarkan panel dan keranjang, kunci tetap, boleh diperbaiki", async () => {
  const kunciDipakai = [];
  let balasan = new GalatApi("Data tidak valid.", 422);
  const bayar = { bayar: async (p) => { kunciDipakai.push(p.kunci); if (balasan) throw balasan; return lunas; } };
  const { layar, akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("5000");
  kirim();
  await giliran();
  assert.equal(layar.kosong(), false);
  assert.match(akar.innerHTML, /Data tidak valid\./);
  assert.match(akar.innerHTML, /form-bayar/);
  assert.doesNotMatch(akar.innerHTML, /disabled>Konfirmasi/);

  balasan = null;
  isi("6000"); // 4xx berarti belum tercatat: nominal boleh diubah
  kirim();
  await giliran();
  assert.equal(kunciDipakai.length, 2);
  assert.equal(kunciDipakai[0], kunciDipakai[1]);
  assert.equal(layar.kosong(), true);
});

test("layar kasir: hasil tak pasti (jaringan/5xx) memberi petunjuk, kirim ulang memakai kunci sama, data harus sama", async () => {
  const kunciDipakai = [];
  let gagal = true;
  const bayar = { bayar: async (p) => { kunciDipakai.push(p.kunci); if (gagal) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0); return lunas; } };
  const { layar, akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("5000");
  kirim();
  await giliran();
  assert.equal(layar.kosong(), false);
  assert.match(akar.innerHTML, /Tidak dapat terhubung ke server\. Coba lagi\. Pembayaran mungkin sudah tercatat/);

  // Mengubah data sebelum kepastian didapat ditolak: bisa menggandakan pembayaran.
  isi("6000");
  kirim();
  await giliran();
  assert.equal(kunciDipakai.length, 1);
  assert.match(akar.innerHTML, /belum dipastikan/);

  gagal = false;
  isi("5000");
  kirim();
  await giliran();
  assert.equal(kunciDipakai.length, 2);
  assert.equal(kunciDipakai[0], kunciDipakai[1]);
  assert.equal(layar.kosong(), true);
  assert.match(akar.innerHTML, /Pembayaran Berhasil/);
});

test("layar kasir: Batal lalu Bayar lagi memakai kunci baru", async () => {
  const kunciDipakai = [];
  const bayar = { bayar: async (p) => { kunciDipakai.push(p.kunci); throw new GalatApi("Permintaan gagal.", 500); } };
  const { klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("3500");
  kirim();
  await giliran();
  klik("bayar-batal");
  klik("bayar");
  isi("3500");
  kirim();
  await giliran();
  assert.equal(kunciDipakai.length, 2);
  assert.notEqual(kunciDipakai[0], kunciDipakai[1]);
});

test("layar kasir: klik ganda saat bayar berjalan hanya mengirim satu permintaan; 401 mengakhiri sesi", async () => {
  let selesai;
  let dipanggil = 0;
  const bayar = { bayar: () => { dipanggil += 1; return new Promise((r) => { selesai = () => r(lunas); }); } };
  const l = await denganBarang({ bayar });
  l.klik("bayar");
  l.isi("5000");
  l.kirim();
  l.kirim();
  assert.match(l.akar.innerHTML, /disabled>Konfirmasi Pembayaran/);
  assert.equal(dipanggil, 1);
  selesai();
  await giliran();
  assert.equal(l.layar.kosong(), true);

  const habis = await denganBarang({ bayar: { bayar: async () => { throw new GalatApi("Sesi berakhir.", 401); } } });
  habis.klik("bayar");
  habis.isi("5000");
  habis.kirim();
  await giliran();
  assert.equal(habis.sesiBerakhir(), 1);
});

test("layar kasir: respons bayar yang datang setelah keranjang dikosongkan dibuang", async () => {
  let selesai;
  const bayar = { bayar: () => new Promise((r) => { selesai = () => r(lunas); }) };
  const { layar, akar, klik, isi, kirim } = await denganBarang({ bayar });
  klik("bayar");
  isi("5000");
  kirim();
  layar.kosongkan(); // shift ditutup selagi pembayaran berjalan
  selesai();
  await giliran();
  assert.doesNotMatch(akar.innerHTML, /Pembayaran Berhasil|form-bayar/);
});

test("layar kasir: menambah barang setelah bayar menghapus panel berhasil", async () => {
  const { akar, klik, isi, kirim, pindai } = await denganBarang({ bayar: { bayar: async () => lunas } });
  klik("bayar");
  isi("5000");
  kirim();
  await giliran();
  assert.match(akar.innerHTML, /Pembayaran Berhasil/);
  pindai(indomie.barcode);
  await giliran();
  assert.doesNotMatch(akar.innerHTML, /Pembayaran Berhasil/);
});
