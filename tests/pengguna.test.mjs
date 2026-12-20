import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  htmlPengguna, klienPengguna, stateAwal, validasiPengguna, validasiPin,
} from "../app/pengguna.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const valid = { nama: "Budi", username: "budi.kepalatoko", sandi: "rahasia123", peran: "kepala_toko", pin: "1234" };

test("validasiPengguna: isian wajib, format, dan username unik (tanpa beda huruf)", () => {
  assert.deepEqual(validasiPengguna(valid, [{ username: "rina.kasir" }]), {});
  assert.deepEqual(Object.keys(validasiPengguna({ nama: " ", username: "", sandi: "", peran: "", pin: "" })).sort(), ["nama", "peran", "sandi", "username"]);
  assert.match(validasiPengguna({ ...valid, username: " BUDI.kepalatoko " }, [{ username: "budi.kepalatoko" }]).username, /sudah dipakai/);
  assert.match(validasiPengguna({ ...valid, username: "ab" }).username, /3–32/);
  assert.match(validasiPengguna({ ...valid, username: "budi santoso" }).username, /hanya boleh/);
  assert.match(validasiPengguna({ ...valid, nama: "x".repeat(61) }).nama, /maksimal/);
  assert.match(validasiPengguna({ ...valid, sandi: "pendek" }).sandi, /minimal 8/);
  assert.match(validasiPengguna({ ...valid, peran: "admin" }).peran, /wajib dipilih/);
});

test("validasiPengguna: PIN wajib 4–6 digit untuk Kepala Toko, diabaikan untuk peran lain", () => {
  assert.match(validasiPengguna({ ...valid, pin: "" }).pin, /wajib/);
  for (const pin of ["123", "1234567", "12a4", "12 34"]) assert.match(validasiPengguna({ ...valid, pin }).pin, /4–6 digit/, pin);
  for (const pin of ["1234", "123456"]) assert.equal(validasiPengguna({ ...valid, pin }).pin, undefined, pin);
  assert.deepEqual(validasiPengguna({ ...valid, peran: "kasir", pin: "" }), {});
  assert.match(validasiPengguna({ ...valid, peran: "kasir", pin: "abc" }).pin, /4–6 digit/);
});

test("validasiPin: Kepala Toko dan PIN wajib", () => {
  assert.deepEqual(Object.keys(validasiPin({ id: "", pin: "" })).sort(), ["id", "pin"]);
  assert.match(validasiPin({ id: "1", pin: "12" }).pin, /4–6 digit/);
  assert.deepEqual(validasiPin({ id: "1", pin: "0123" }), {});
});

test("klien memetakan daftar dan membuang data tidak valid; PIN tidak ikut dikembalikan", async () => {
  const f = fetchPalsu(200, [
    { id: 1, nama: "Budi", username: "budi", peran: "kepala_toko", aktif: true, punyaPin: true, pin: "1234", password: "x" },
    { id: 2, nama: "Rina", username: "rina", peran: "kasir", aktif: false },
    { id: 3, nama: "Aneh", username: "aneh", peran: "admin" },
    { nama: "tanpa id", username: "x", peran: "kasir" },
  ]);
  const hasil = await klienPengguna({ token: "tkn", fetchImpl: f }).daftarPengguna();
  assert.equal(f.panggilan[0].url, "/api/pengguna");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [
    { id: "1", nama: "Budi", username: "budi", peran: "kepala_toko", aktif: true, punyaPin: true },
    { id: "2", nama: "Rina", username: "rina", peran: "kasir", aktif: false, punyaPin: false },
  ]);
});

test("klien: buat, ubah, dan atur PIN memakai rute dan body yang benar", async () => {
  const f = fetchPalsu(200, { id: "9", nama: "Budi", username: "budi", peran: "kepala_toko", aktif: true, punyaPin: true });
  const k = klienPengguna({ token: "t", fetchImpl: f, baseUrl: "http://api" });
  await k.buatPengguna({ ...valid, nama: " Budi ", username: " budi " });
  await k.buatPengguna({ ...valid, peran: "kasir", pin: "9999" });
  await k.ubahPengguna("a/b", { peran: "owner" });
  await k.aturPin("9", "4321");
  const [a, b, c, d] = f.panggilan;
  assert.equal(a.url, "http://api/api/pengguna");
  assert.equal(a.opsi.method, "POST");
  assert.deepEqual(JSON.parse(a.opsi.body), { nama: "Budi", username: "budi", password: "rahasia123", peran: "kepala_toko", pin: "1234" });
  assert.equal(a.opsi.headers["Content-Type"], "application/json");
  assert.equal("pin" in JSON.parse(b.opsi.body), false);
  assert.equal(c.url, "http://api/api/pengguna/a%2Fb");
  assert.equal(c.opsi.method, "PATCH");
  assert.deepEqual(JSON.parse(c.opsi.body), { peran: "owner" });
  assert.equal(d.url, "http://api/api/pengguna/9/pin");
  assert.equal(d.opsi.method, "PUT");
  assert.deepEqual(JSON.parse(d.opsi.body), { pin: "4321" });
});

test("klien: galat 401/403/409/422, server, jaringan, dan respons tidak valid", async () => {
  const k = (fetchImpl) => klienPengguna({ token: "t", fetchImpl });
  await assert.rejects(k(fetchPalsu(401, {})).daftarPengguna(), (e) => e instanceof GalatApi && e.status === 401 && /Sesi berakhir/.test(e.message));
  await assert.rejects(k(fetchPalsu(403, {})).daftarPengguna(), /hak akses/);
  await assert.rejects(k(fetchPalsu(409, {})).buatPengguna(valid), /bentrok/);
  await assert.rejects(k(fetchPalsu(422, {})).aturPin("1", "1234"), /tidak valid/);
  await assert.rejects(k(fetchPalsu(500, {})).daftarPengguna(), /Permintaan gagal/);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).daftarPengguna(), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { bukan: "array" })).daftarPengguna(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, {})).buatPengguna(valid), /tidak valid/);
});

test("htmlPengguna: memuat, daftar, peran, status PIN, dan teks pengguna ter-escape", () => {
  assert.match(htmlPengguna(stateAwal()), /Memuat data pengguna/);

  const state = {
    ...stateAwal(),
    pengguna: [
      { id: "1", nama: "<b>Budi</b>", username: "budi", peran: "kepala_toko", aktif: true, punyaPin: false },
      { id: "2", nama: "Rina", username: "rina", peran: "kasir", aktif: false, punyaPin: false },
    ],
    galat: "Gagal <x>",
  };
  const html = htmlPengguna(state);
  assert.doesNotMatch(html, /<b>Budi/);
  assert.match(html, /&lt;b&gt;Budi&lt;\/b&gt;/);
  assert.match(html, /Gagal &lt;x&gt;/);
  assert.match(html, /Belum diatur/);
  assert.match(html, /data-aksi="status-pengguna" data-id="2" data-aktif="false">Aktifkan</);
  assert.match(html, /data-aksi="status-pengguna" data-id="1" data-aktif="true">Nonaktifkan</);
  assert.match(html, /data-aksi="peran" data-id="1"><option value="kasir">Kasir<\/option><option value="kepala_toko" selected>/);
  assert.match(html, /id="form-pengguna-baru"/);
  assert.match(html, /id="form-pin"/);
  assert.match(html, /<option value="1" selected>/);
  assert.match(html, /type="password"/);
  // Id kolom tidak boleh bentrok dengan formulir login (#username, #password, #cabang, #terminal).
  assert.doesNotMatch(html, /id="(username|password|cabang|terminal)"/);
});

test("htmlPengguna: tanpa Kepala Toko aktif, formulir PIN tidak tampil; galat formulir tampil", () => {
  const state = {
    ...stateAwal(),
    pengguna: [{ id: "1", nama: "Budi", username: "budi", peran: "kepala_toko", aktif: false, punyaPin: true }],
  };
  state.form.baru.galat = { nama: "Nama wajib diisi." };
  const html = htmlPengguna(state);
  assert.match(html, /Nama wajib diisi\./);
  assert.match(html, /Belum ada Kepala Toko aktif/);
  assert.doesNotMatch(html, /form-pin/);
  assert.match(htmlPengguna({ ...stateAwal(), pengguna: [] }), /Belum ada pengguna\./);
});

test("htmlPengguna: isian PIN tidak muncul di HTML setelah dikosongkan dan nilai di-escape", () => {
  const state = { ...stateAwal(), pengguna: [{ id: "1", nama: "Budi", username: "budi", peran: "kepala_toko", aktif: true, punyaPin: true }] };
  state.form.pin.nilai.pin = '12"34';
  assert.match(htmlPengguna(state), /value="12&quot;34"/);
  state.form.pin.nilai.pin = "";
  assert.doesNotMatch(htmlPengguna(state), /value="12/);
});
