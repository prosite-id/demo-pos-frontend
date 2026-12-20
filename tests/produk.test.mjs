import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  htmlProduk, klienProduk, stateAwal, validasiProduk, validasiUbah,
} from "../app/produk.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const valid = { barcode: "8992761111111", nama: "Aqua 600ml", hargaJual: "4000", stokMin: "100" };
const contoh = { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", hargaBeli: 2900, hargaJual: 3500, stokMin: 50, aktif: true };

test("validasiProduk: isian wajib, format barcode, dan barcode unik", () => {
  assert.deepEqual(validasiProduk(valid, [contoh]), {});
  assert.deepEqual(Object.keys(validasiProduk({ barcode: " ", nama: "", hargaJual: "", stokMin: "" })).sort(), ["barcode", "hargaJual", "nama", "stokMin"]);
  assert.match(validasiProduk({ ...valid, barcode: "123" }).barcode, /8–14 digit/);
  assert.match(validasiProduk({ ...valid, barcode: "89927611111ab" }).barcode, /8–14 digit/);
  assert.match(validasiProduk({ ...valid, barcode: ` ${contoh.barcode} ` }, [contoh]).barcode, /sudah dipakai/);
  assert.match(validasiProduk({ ...valid, nama: "x".repeat(101) }).nama, /maksimal 100/);
});

test("validasiProduk: harga jual angka bulat > 0 dan stok minimum angka bulat >= 0", () => {
  for (const hargaJual of ["abc", "4.000", "4000,5", "-1", "1e3"]) assert.match(validasiProduk({ ...valid, hargaJual }).hargaJual, /angka bulat/, hargaJual);
  assert.match(validasiProduk({ ...valid, hargaJual: "0" }).hargaJual, /lebih dari 0/);
  assert.match(validasiProduk({ ...valid, hargaJual: "100000001" }).hargaJual, /maksimal/);
  assert.equal(validasiProduk({ ...valid, hargaJual: "100000000" }).hargaJual, undefined);
  assert.equal(validasiProduk({ ...valid, stokMin: "0" }).stokMin, undefined);
  for (const stokMin of ["-5", "1.5", "x"]) assert.match(validasiProduk({ ...valid, stokMin }).stokMin, /angka bulat/, stokMin);
  assert.match(validasiProduk({ ...valid, stokMin: "1000001" }).stokMin, /maksimal/);
});

test("validasiUbah: produk, harga jual, dan stok minimum wajib", () => {
  assert.deepEqual(validasiUbah({ id: "1", hargaJual: "3600", stokMin: "0" }), {});
  assert.deepEqual(Object.keys(validasiUbah({ id: "", hargaJual: "", stokMin: "" })).sort(), ["hargaJual", "id", "stokMin"]);
  assert.match(validasiUbah({ id: "1", hargaJual: "0", stokMin: "1" }).hargaJual, /lebih dari 0/);
});

test("klien memetakan daftar dan membuang data tidak valid", async () => {
  const f = fetchPalsu(200, [
    { id: 1, barcode: 8991002101234, nama: "Indomie", hargaBeli: "2900", hargaJual: 3500, stokMin: 50, aktif: true },
    { id: 2, barcode: "899", nama: "Baru", hargaJual: 1000, stokMin: 0, aktif: false },
    { id: 3, barcode: "1", nama: "Harga rusak", hargaJual: "abc", stokMin: 0 },
    { id: 4, barcode: "2", nama: "Negatif", hargaJual: 100, stokMin: -1 },
    { id: 5, nama: "Tanpa barcode", hargaJual: 100, stokMin: 1 },
    { barcode: "3", nama: "Tanpa id", hargaJual: 100, stokMin: 1 },
  ]);
  const hasil = await klienProduk({ token: "tkn", fetchImpl: f }).daftarProduk();
  assert.equal(f.panggilan[0].url, "/api/produk");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [
    { id: "1", barcode: "8991002101234", nama: "Indomie", hargaBeli: 2900, hargaJual: 3500, stokMin: 50, aktif: true },
    { id: "2", barcode: "899", nama: "Baru", hargaBeli: 0, hargaJual: 1000, stokMin: 0, aktif: false },
  ]);
});

test("klien: buat dan ubah memakai rute dan body yang benar", async () => {
  const f = fetchPalsu(200, contoh);
  const k = klienProduk({ token: "t", fetchImpl: f, baseUrl: "http://api" });
  await k.buatProduk({ ...valid, barcode: " 8992761111111 ", nama: " Aqua 600ml " });
  await k.ubahProduk("a/b", { hargaJual: 4500, stokMin: 20 });
  await k.ubahProduk("1", { aktif: false });
  const [a, b, c] = f.panggilan;
  assert.equal(a.url, "http://api/api/produk");
  assert.equal(a.opsi.method, "POST");
  assert.deepEqual(JSON.parse(a.opsi.body), { barcode: "8992761111111", nama: "Aqua 600ml", hargaJual: 4000, stokMin: 100 });
  assert.equal(a.opsi.headers["Content-Type"], "application/json");
  assert.equal(b.url, "http://api/api/produk/a%2Fb");
  assert.equal(b.opsi.method, "PATCH");
  assert.deepEqual(JSON.parse(b.opsi.body), { hargaJual: 4500, stokMin: 20 });
  assert.deepEqual(JSON.parse(c.opsi.body), { aktif: false });
});

test("klien: galat 401/403/409/422, server, jaringan, dan respons tidak valid", async () => {
  const k = (fetchImpl) => klienProduk({ token: "t", fetchImpl });
  await assert.rejects(k(fetchPalsu(401, {})).daftarProduk(), (e) => e instanceof GalatApi && e.status === 401 && /Sesi berakhir/.test(e.message));
  await assert.rejects(k(fetchPalsu(403, {})).daftarProduk(), /hak akses/);
  await assert.rejects(k(fetchPalsu(409, {})).buatProduk(valid), /bentrok/);
  await assert.rejects(k(fetchPalsu(422, {})).ubahProduk("1", { hargaJual: 1 }), /tidak valid/);
  await assert.rejects(k(fetchPalsu(500, {})).daftarProduk(), /Permintaan gagal/);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).daftarProduk(), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { bukan: "array" })).daftarProduk(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, {})).buatProduk(valid), /tidak valid/);
});

test("htmlProduk: memuat, daftar, harga rupiah, status, dan teks produk ter-escape", () => {
  assert.match(htmlProduk(stateAwal()), /Memuat data produk/);

  const state = {
    ...stateAwal(),
    produk: [
      contoh,
      { id: "2", barcode: "8993675011112", nama: "<b>Bimoli</b>", hargaBeli: 0, hargaJual: 41000, stokMin: 15, aktif: false },
    ],
    galat: "Gagal <x>",
  };
  const html = htmlProduk(state);
  assert.doesNotMatch(html, /<b>Bimoli/);
  assert.match(html, /&lt;b&gt;Bimoli&lt;\/b&gt;/);
  assert.match(html, /Gagal &lt;x&gt;/);
  assert.match(html, /Rp2\.900/);
  assert.match(html, /Rp41\.000/);
  assert.match(html, /data-aksi="status-produk" data-id="2" data-aktif="false">Aktifkan</);
  assert.match(html, /data-aksi="status-produk" data-id="1" data-aktif="true">Nonaktifkan</);
  assert.match(html, /id="form-produk-baru"/);
  assert.match(html, /id="form-produk-ubah"/);
  assert.doesNotMatch(html, /Periksa harga jual/);
  // Id kolom tidak boleh bentrok dengan formulir login (#username, #password, #cabang, #terminal).
  assert.doesNotMatch(html, /id="(username|password|cabang|terminal)"/);
});

test("htmlProduk: peringatan harga jual di bawah harga beli hanya untuk produk aktif", () => {
  const rugi = { ...contoh, id: "7", nama: "Rugi", hargaJual: 2000 };
  const html = htmlProduk({ ...stateAwal(), produk: [contoh, rugi, { ...rugi, id: "8", nama: "Nonaktif", aktif: false }] });
  assert.match(html, /Periksa harga jual/);
  assert.match(html, /: Rugi\./);
  assert.doesNotMatch(html, /Nonaktif\./);
});

test("htmlProduk: tanpa produk, formulir ubah tidak tampil; galat dan isian formulir tampil", () => {
  const state = { ...stateAwal(), produk: [] };
  state.form.baru.galat = { barcode: "Barcode wajib diisi." };
  state.form.baru.nilai.nama = 'Aqua "600"';
  const html = htmlProduk(state);
  assert.match(html, /Belum ada produk\./);
  assert.match(html, /Barcode wajib diisi\./);
  assert.match(html, /value="Aqua &quot;600&quot;"/);
  assert.doesNotMatch(html, /form-produk-ubah/);
});

test("htmlProduk: formulir ubah memilih produk dan menampilkan nilainya", () => {
  const state = { ...stateAwal(), produk: [contoh, { ...contoh, id: "2", barcode: "8993675011112", nama: "Bimoli" }] };
  state.form.ubah.nilai = { id: "2", hargaJual: "4100", stokMin: "15" };
  const html = htmlProduk(state);
  assert.match(html, /<option value="2" selected>Bimoli \(8993675011112\)<\/option>/);
  assert.match(html, /id="ubah-harga" name="ubah-harga" type="text" value="4100"/);
  assert.match(html, /id="ubah-stokmin" name="ubah-stokmin" type="text" value="15"/);
});
