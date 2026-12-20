import assert from "node:assert/strict";
import test from "node:test";
import {
  KUNCI_SESI, LAYAR, bacaSesi, bolehAkses, hapusSesi, layarAktif, login, menuUntukPeran, simpanSesi, validasiLogin,
} from "../app/auth.js";

const judul = (peran) => menuUntukPeran(peran).map((l) => l.judul);

function storagePalsu() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

test("menu Kasir hanya layar kasir dan pembayaran", () => {
  assert.deepEqual(judul("kasir"), ["Layar Kasir", "Pembayaran & Struk", "Riwayat Transaksi"]);
});

test("menu Kepala Toko: approval void/refund, stok, PO, riwayat", () => {
  assert.deepEqual(judul("kepala_toko"), ["Persetujuan Void/Refund", "Stok & Transfer Antar Cabang", "PO & Penerimaan Barang", "Riwayat Transaksi"]);
});

test("menu Owner: PO, master produk, cabang & terminal, pengguna & PIN, dashboard, riwayat", () => {
  assert.deepEqual(judul("owner"), ["PO & Penerimaan Barang", "Master Produk & Promo", "Cabang & Terminal Kasir", "Pengguna & PIN Supervisor", "Dashboard & Laporan Owner", "Riwayat Transaksi"]);
});

test("riwayat transaksi bukan layar awal peran mana pun", () => {
  for (const p of ["kasir", "kepala_toko", "owner"]) {
    assert.equal(bolehAkses(p, "riwayat"), true);
    assert.notEqual(layarAktif(p, "").id, "riwayat");
  }
});

test("peran tidak dikenal tidak mendapat menu", () => {
  assert.deepEqual(menuUntukPeran("admin"), []);
  assert.equal(layarAktif("admin", "kasir"), null);
});

test("kasir tidak boleh mengakses layar owner/kepala toko", () => {
  for (const id of ["void-refund", "stok", "master", "cabang", "pengguna", "dashboard"]) assert.equal(bolehAkses("kasir", id), false);
  assert.equal(bolehAkses("kepala_toko", "cabang"), false);
  assert.equal(bolehAkses("kepala_toko", "pengguna"), false);
  assert.equal(bolehAkses("owner", "pengguna"), true);
  assert.equal(bolehAkses("owner", "cabang"), true);
  assert.equal(bolehAkses("kasir", "kasir"), true);
});

test("setiap layar dapat diakses minimal satu peran", () => {
  for (const l of LAYAR) assert.ok(["kasir", "kepala_toko", "owner"].some((p) => bolehAkses(p, l.id)), l.id);
});

test("layarAktif jatuh ke layar pertama bila yang diminta tidak diizinkan", () => {
  assert.equal(layarAktif("kasir", "dashboard").id, "kasir");
  assert.equal(layarAktif("kasir", "").id, "kasir");
  assert.equal(layarAktif("owner", "master").id, "master");
});

test("validasiLogin menolak isian kosong", () => {
  const galat = validasiLogin({ username: " ", password: "", cabang: "", terminal: "" });
  assert.deepEqual(Object.keys(galat).sort(), ["cabang", "password", "terminal", "username"]);
  assert.deepEqual(validasiLogin({ username: "rina", password: "x", cabang: "A", terminal: "Kasir 1" }), {});
});

test("login sukses mengirim kredensial dan mengembalikan sesi", async () => {
  const f = fetchPalsu(200, { token: "tkn", pengguna: { nama: "Rina", peran: "kasir" } });
  const data = { username: "rina", password: "rahasia", cabang: "Toko Utama Sidoarjo", terminal: "Kasir 1" };
  const sesi = await login(data, { fetchImpl: f });
  assert.equal(f.panggilan[0].url, "/api/auth/login");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), data);
  assert.deepEqual(sesi, { token: "tkn", nama: "Rina", peran: "kasir", cabang: data.cabang, terminal: "Kasir 1" });
});

test("login gagal: 401, galat server, jaringan, dan respons tidak valid", async () => {
  const data = { username: "a", password: "b", cabang: "c" };
  await assert.rejects(login(data, { fetchImpl: fetchPalsu(401, {}) }), /salah/);
  await assert.rejects(login(data, { fetchImpl: fetchPalsu(500, {}) }), /Login gagal/);
  await assert.rejects(login(data, { fetchImpl: async () => { throw new TypeError("x"); } }), /terhubung/);
  await assert.rejects(login(data, { fetchImpl: fetchPalsu(200, { token: "t", pengguna: { nama: "A", peran: "admin" } }) }), /tidak valid/);
  await assert.rejects(login(data, { fetchImpl: fetchPalsu(200, {}) }), /tidak valid/);
});

test("sesi disimpan, dibaca, dan dihapus", () => {
  const s = storageDenganSesi();
  assert.equal(bacaSesi(s).peran, "owner");
  hapusSesi(s);
  assert.equal(bacaSesi(s), null);
});

test("bacaSesi menolak data rusak atau peran tidak valid", () => {
  const s = storagePalsu();
  assert.equal(bacaSesi(s), null);
  s.setItem(KUNCI_SESI, "{bukan json");
  assert.equal(bacaSesi(s), null);
  s.setItem(KUNCI_SESI, JSON.stringify({ token: "t", peran: "admin" }));
  assert.equal(bacaSesi(s), null);
});

function storageDenganSesi() {
  const s = storagePalsu();
  simpanSesi(s, { token: "t", nama: "Dewi", peran: "owner", cabang: "A" });
  return s;
}
