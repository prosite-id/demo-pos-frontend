import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  MAKS_QTY, adalahBarcode, cariBarang, hapusItem, htmlKasir, klienKatalog, ringkasan, stateAwal, tambahItem, ubahQty, validasiCari,
  pasangLayarKasir, validasiJumlah,
} from "../app/keranjang.js";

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
const gula = { id: "3", barcode: "8998866200011", nama: "Gula Pasir Gulaku 1kg", hargaJual: 17900, aktif: true };

test("adalahBarcode: 8–14 digit saja", () => {
  assert.equal(adalahBarcode("8991002101234"), true);
  assert.equal(adalahBarcode(" 8991002101234 "), true);
  assert.equal(adalahBarcode("1234567"), false);
  assert.equal(adalahBarcode("123456789012345"), false);
  assert.equal(adalahBarcode("Indomie 85"), false);
});

test("validasiJumlah dan validasiCari: wajib, bulat >= 1, ada batas atas", () => {
  assert.equal(validasiJumlah("1"), "");
  assert.equal(validasiJumlah(` ${MAKS_QTY} `), "");
  assert.match(validasiJumlah(""), /wajib/);
  for (const v of ["0", "-1", "1.5", "abc", "1e2"]) assert.match(validasiJumlah(v), /angka bulat/, v);
  assert.match(validasiJumlah(String(MAKS_QTY + 1)), /maksimal/);

  assert.deepEqual(validasiCari({ kueri: "Aqua", jumlah: "2" }), {});
  assert.match(validasiCari({ kueri: "  ", jumlah: "1" }).kueri, /Scan barcode/);
  assert.match(validasiCari({ kueri: "x".repeat(101), jumlah: "1" }).kueri, /Maksimal/);
  assert.match(validasiCari({ kueri: "Aqua", jumlah: "0" }).jumlah, /angka bulat/);
});

test("keranjang: tambah, gabung qty, ubah, hapus, dan total", () => {
  let { keranjang, galat } = tambahItem([], indomie, 5);
  assert.equal(galat, "");
  ({ keranjang } = tambahItem(keranjang, aqua, 2));
  ({ keranjang } = tambahItem(keranjang, gula, 1));
  assert.deepEqual(ringkasan(keranjang), { total: 43400, jumlahItem: 8 });

  // Produk yang sama digabung dalam satu baris, harga terbaru dari server dipakai.
  ({ keranjang } = tambahItem(keranjang, { ...indomie, hargaJual: 3600 }, 1));
  assert.equal(keranjang.length, 3);
  assert.deepEqual(keranjang[0], { id: "1", barcode: indomie.barcode, nama: indomie.nama, harga: 3600, qty: 6 });

  const awal = keranjang;
  keranjang = ubahQty(keranjang, "2", 1);
  assert.equal(keranjang.find((i) => i.id === "2").qty, 3);
  assert.equal(awal.find((i) => i.id === "2").qty, 2, "tidak mengubah argumen");
  assert.equal(ubahQty(keranjang, "3", -1).find((i) => i.id === "3").qty, 1, "qty tidak turun di bawah 1");
  assert.equal(ubahQty(keranjang, "3", MAKS_QTY + 5).find((i) => i.id === "3").qty, MAKS_QTY);
  assert.deepEqual(hapusItem(keranjang, "2").map((i) => i.id), ["1", "3"]);
  assert.deepEqual(ringkasan([]), { total: 0, jumlahItem: 0 });
});

test("tambahItem menolak qty melebihi batas dan keranjang tidak berubah", () => {
  const { keranjang } = tambahItem([], aqua, MAKS_QTY);
  const hasil = tambahItem(keranjang, aqua, 1);
  assert.match(hasil.galat, /maksimal 999/);
  assert.equal(hasil.keranjang, keranjang);
});

test("klienKatalog: rute, token, pemetaan, dan produk tidak valid/nonaktif disaring", async () => {
  const f = fetchPalsu(200, [
    { ...indomie, hargaJual: "3500", id: 1 },
    { ...aqua, aktif: false },
    { ...gula, hargaJual: 0 },
    { id: 9, nama: "Tanpa barcode", hargaJual: 1000 },
    null,
  ]);
  const hasil = await klienKatalog({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).cari("Indomie & Mie");
  assert.equal(f.panggilan[0].url, "http://api/api/produk/cari?q=Indomie%20%26%20Mie");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [{ id: "1", barcode: indomie.barcode, nama: indomie.nama, hargaJual: 3500, aktif: true }]);
});

test("klienKatalog: galat 401, jaringan, dan respons bukan daftar", async () => {
  const k = (fetchImpl) => klienKatalog({ token: "t", fetchImpl });
  await assert.rejects(k(fetchPalsu(401, {})).cari("a"), (e) => e instanceof GalatApi && e.status === 401);
  await assert.rejects(k(fetchPalsu(500, {})).cari("a"), /Permintaan gagal/);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).cari("a"), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { id: 1 })).cari("a"), /tidak valid/);
});

test("cariBarang: barcode harus cocok persis; nama menghasilkan daftar untuk dipilih", async () => {
  const klien = (daftar) => ({ cari: async () => daftar });
  assert.deepEqual(await cariBarang(klien([aqua, indomie]), "8991002101234"), { jenis: "item", produk: indomie });
  // Barcode yang hanya mirip tidak boleh menambahkan barang lain.
  assert.deepEqual(await cariBarang(klien([aqua]), "8991002101234"), { jenis: "kosong" });
  assert.deepEqual(await cariBarang(klien([indomie]), "Indomie"), { jenis: "daftar", hasil: [indomie] });
  assert.deepEqual(await cariBarang(klien([]), "Indomie"), { jenis: "kosong" });
  let dikirim;
  await cariBarang({ cari: async (q) => { dikirim = q; return []; } }, "  Aqua  ");
  assert.equal(dikirim, "Aqua");
});

test("htmlKasir: keranjang kosong, formulir cari, dan total", () => {
  const html = htmlKasir(stateAwal());
  assert.match(html, /id="form-kasir-cari"/);
  assert.match(html, /Scan barcode \/ ketik nama/);
  assert.match(html, /id="kasir-jumlah"[^>]*value="1"/);
  assert.match(html, /Keranjang masih kosong/);
  assert.match(html, /<p class="total">Rp0<\/p><p class="muted">0 item<\/p>/);
  assert.doesNotMatch(html, /Hasil Pencarian/);
  // Id kolom tidak boleh bentrok dengan formulir login (#username, #password, #cabang, #terminal).
  assert.doesNotMatch(html, /id="(username|password|cabang|terminal)"/);
});

test("htmlKasir: baris keranjang, aksi ber-label, dan total", () => {
  let keranjang = tambahItem([], indomie, 5).keranjang;
  keranjang = tambahItem(keranjang, aqua, 2).keranjang;
  keranjang = tambahItem(keranjang, gula, 1).keranjang;
  const html = htmlKasir({ ...stateAwal(), keranjang });
  assert.match(html, /Indomie Goreng 85g/);
  assert.match(html, /Rp3\.500/);
  assert.match(html, /Rp17\.500/);
  assert.match(html, /<p class="total">Rp43\.400<\/p><p class="muted">8 item<\/p>/);
  assert.match(html, /aria-label="Hapus Aqua 600ml"[^>]* data-aksi="hapus" data-id="2"/);
  assert.match(html, /data-aksi="tambah" data-id="1"/);
  assert.doesNotMatch(html, /Keranjang masih kosong/);

  const satu = htmlKasir({ ...stateAwal(), keranjang: tambahItem([], aqua, 1).keranjang });
  assert.match(satu, /aria-label="Kurangi Aqua 600ml" disabled/);
});

test("htmlKasir: hasil pencarian, galat, info, dan nama ter-escape", () => {
  const jahat = { ...aqua, id: '2"x', nama: "<img src=x onerror=a()>" };
  const state = stateAwal();
  state.hasil = [jahat];
  state.galat = "Barang <b>x</b> tidak ditemukan.";
  state.form.nilai.kueri = '"Aqua"';
  state.form.galat = { jumlah: "Jumlah wajib diisi." };
  state.keranjang = tambahItem([], jahat, 1).keranjang;
  const html = htmlKasir(state);
  assert.match(html, /Hasil Pencarian/);
  assert.match(html, /data-aksi="pilih" data-id="2&quot;x"/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /<b>x<\/b>/);
  assert.match(html, /Barang &lt;b&gt;x&lt;\/b&gt; tidak ditemukan\./);
  assert.match(html, /value="&quot;Aqua&quot;"/);
  assert.match(html, /Jumlah wajib diisi\./);

  const info = htmlKasir({ ...stateAwal(), info: "Aqua 600ml ditambahkan (2)." });
  assert.match(info, /Aqua 600ml ditambahkan \(2\)\./);
  assert.doesNotMatch(info, /Gagal/);
});

// DOM minimal: cukup untuk memasang layar dan memicu submit pencarian.
function layarPalsu(klien) {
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
  const layar = pasangLayarKasir({ wadah, klien, saatSesiBerakhir() {} });
  const pindai = (barcode) => {
    kolom["#kasir-cari"].value = barcode;
    pendengar.submit({ preventDefault() {}, target: { id: "form-kasir-cari" } });
  };
  return { layar, akar, pindai };
}

const giliranBerikutnya = () => new Promise((r) => setImmediate(r));

test("pasangLayarKasir: scan menambah barang ke keranjang", async () => {
  const { layar, akar, pindai } = layarPalsu({ cari: async () => [indomie] });
  pindai(indomie.barcode);
  await giliranBerikutnya();
  assert.equal(layar.kosong(), false);
  assert.match(akar.innerHTML, /Indomie Goreng 85g/);
});

test("pasangLayarKasir: respons scan yang terlambat dibuang setelah keranjang dikosongkan", async () => {
  for (const hasil of [[indomie], [], new GalatApi("Permintaan gagal.", 500)]) {
    let selesai;
    const tertunda = new Promise((resolve, tolak) => { selesai = () => (hasil instanceof Error ? tolak(hasil) : resolve(hasil)); });
    const { layar, akar, pindai } = layarPalsu({ cari: () => tertunda });
    pindai(indomie.barcode);
    layar.kosongkan(); // shift ditutup selagi scan berjalan
    selesai();
    await giliranBerikutnya();
    assert.equal(layar.kosong(), true);
    assert.doesNotMatch(akar.innerHTML, /Indomie Goreng|tidak ditemukan|Permintaan gagal/);
  }
});
