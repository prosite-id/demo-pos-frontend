import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  MAKS_CATATAN, htmlVoidRefund, klienVoidRefund, pasangLayarVoidRefund, stateAwal, validasiPersetujuan,
} from "../app/voidrefund.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const void1 = { id: 31, nomor: "TRX-SDA-0512-031", jenis: "void", nominal: 25000, kasir: "Rina", alasan: "Salah scan" };
const refund1 = { id: 32, nomor: "TRX-SDA-0511-112", jenis: "refund", nominal: 17900, kasir: "Dedi", alasan: "Barang rusak" };
const normal = (p) => ({ ...p, id: String(p.id) });

test("validasiPersetujuan: permintaan, akun, PIN 4–6 digit, dan catatan dibatasi", () => {
  const ok = { id: "31", username: "budi.kepalatoko", pin: "123456", catatan: "" };
  assert.deepEqual(validasiPersetujuan(ok), {});
  assert.deepEqual(Object.keys(validasiPersetujuan({ id: "", username: " ", pin: "" })).sort(), ["id", "pin", "username"]);
  assert.match(validasiPersetujuan({ ...ok, pin: "12ab" }).pin, /4–6 digit/);
  assert.match(validasiPersetujuan({ ...ok, pin: "123" }).pin, /4–6 digit/);
  assert.ok(validasiPersetujuan({ ...ok, catatan: "x".repeat(MAKS_CATATAN + 1) }).catatan);
  assert.deepEqual(validasiPersetujuan({ ...ok, catatan: "x".repeat(MAKS_CATATAN) }), {});
});

test("klien daftar: rute, token, dan normalisasi", async () => {
  const f = fetchPalsu(200, [{ ...void1, nominal: "25000" }, refund1]);
  const hasil = await klienVoidRefund({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftar();
  assert.equal(f.panggilan[0].url, "http://api/api/void-refund?status=menunggu");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil[0], normal(void1));
  assert.equal(hasil[1].jenis, "refund");
});

test("klien daftar: satu entri tidak valid menolak seluruh daftar", async () => {
  const rusak = [
    { ...void1, id: undefined },
    { ...void1, nomor: " " },
    { ...void1, jenis: "batal" },
    { ...void1, nominal: 0 },
    { ...void1, nominal: null },
    { ...void1, nominal: "abc" },
  ];
  for (const entri of rusak) {
    await assert.rejects(klienVoidRefund({ token: "t", fetchImpl: fetchPalsu(200, [refund1, entri]) }).daftar(), /tidak valid/);
  }
  await assert.rejects(klienVoidRefund({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftar(), /tidak valid/);
});

test("klien setujui/tolak: rute, isian dirapikan, catatan kosong tidak dikirim", async () => {
  const f = fetchPalsu(200, { id: "31" });
  const k = klienVoidRefund({ token: "t", fetchImpl: f });
  await k.setujui({ id: "31", username: " budi ", pin: "1234", catatan: " ok " });
  await k.tolak({ id: "a/b", username: "budi", pin: "1234", catatan: "  " });
  assert.equal(f.panggilan[0].url, "/api/void-refund/31/setujui");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), { username: "budi", pin: "1234", catatan: "ok" });
  assert.equal(f.panggilan[1].url, "/api/void-refund/a%2Fb/tolak");
  assert.deepEqual(JSON.parse(f.panggilan[1].opsi.body), { username: "budi", pin: "1234" });
});

test("klien: galat status menjadi GalatApi dengan status", async () => {
  await assert.rejects(
    klienVoidRefund({ token: "t", fetchImpl: fetchPalsu(403, {}) }).setujui({ id: "1", username: "b", pin: "1234", catatan: "" }),
    (err) => err instanceof GalatApi && err.status === 403,
  );
});

test("htmlVoidRefund: memuat, kosong, daftar ber-escape, dan ringkasan", () => {
  assert.match(htmlVoidRefund({ ...stateAwal(), sibuk: true }), /Memuat permintaan/);
  assert.match(htmlVoidRefund({ ...stateAwal(), galat: "Sesi" }), /Permintaan belum dimuat/);

  const kosong = htmlVoidRefund({ ...stateAwal(), daftar: [] });
  assert.match(kosong, /Tidak ada permintaan yang menunggu persetujuan/);
  assert.doesNotMatch(kosong, /Persetujuan Supervisor/);

  const daftar = [normal({ ...void1, kasir: "<b>Rina</b>" }), normal(refund1)];
  const html = htmlVoidRefund({ ...stateAwal(), daftar });
  assert.match(html, /TRX-SDA-0512-031/);
  assert.match(html, /&lt;b&gt;Rina&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Rina<\/b>/);
  assert.match(html, /<td data-label="Jenis">Void<\/td>/);
  assert.match(html, /Rp25\.000/);
  assert.match(html, /Rp42\.900/);
  assert.match(html, /Persetujuan Supervisor/);
  assert.match(html, /type="password"/);
  assert.doesNotMatch(html, /Permintaan dipilih/);

  const dipilih = htmlVoidRefund({ ...stateAwal(), daftar, terpilih: "32" });
  assert.match(dipilih, /Permintaan dipilih/);
  assert.match(dipilih, /Barang rusak/);
});

// DOM minimal: hanya yang dipakai layar void/refund.
function layarPalsu({ klien, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const kolom = {
    "#vr-username": { value: "budi.kepalatoko" },
    "#vr-pin": { value: "123456" },
    "#vr-catatan": { value: "Disetujui" },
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
  pasangLayarVoidRefund({ wadah, klien, saatSesiBerakhir: sesiBerakhir });
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  let dicegah = 0;
  const kirimForm = () => pendengar.submit({ preventDefault() { dicegah += 1; } });
  return { akar, kolom, klik, kirimForm, dicegah: () => dicegah };
}

const giliran = () => new Promise((r) => setImmediate(r));

function klienPalsu(awal, perilaku = {}) {
  const panggilan = [];
  let daftar = awal;
  return {
    panggilan,
    isi: (d) => { daftar = d; },
    daftar: async () => { panggilan.push(["daftar"]); return daftar; },
    setujui: async (p) => {
      panggilan.push(["setujui", p]);
      if (perilaku.setujui) return perilaku.setujui(p);
      daftar = daftar.filter((x) => x.id !== p.id);
      return {};
    },
    tolak: async (p) => {
      panggilan.push(["tolak", p]);
      if (perilaku.tolak) return perilaku.tolak(p);
      daftar = daftar.filter((x) => x.id !== p.id);
      return {};
    },
  };
}

test("layar: memuat daftar, memilih, menyetujui dengan akun+PIN, lalu daftar dimuat ulang dan PIN dikosongkan", async () => {
  const klien = klienPalsu([normal(void1), normal(refund1)]);
  const l = layarPalsu({ klien });
  assert.match(l.akar.innerHTML, /Memuat permintaan/);
  await giliran();
  assert.match(l.akar.innerHTML, /TRX-SDA-0511-112/);

  l.klik("vr-pilih", "31");
  assert.match(l.akar.innerHTML, /Permintaan dipilih/);
  l.klik("vr-setujui");
  await giliran();
  assert.deepEqual(klien.panggilan[1], ["setujui", { id: "31", username: "budi.kepalatoko", pin: "123456", catatan: "Disetujui" }]);
  assert.deepEqual(klien.panggilan[2], ["daftar"]);
  assert.match(l.akar.innerHTML, /Permintaan TRX-SDA-0512-031 disetujui/);
  assert.doesNotMatch(l.akar.innerHTML, /<td data-label="No. Transaksi">TRX-SDA-0512-031/);
  assert.doesNotMatch(l.akar.innerHTML, /Permintaan dipilih/);
  assert.equal(l.kolom["#vr-pin"].value, "");
  assert.equal(l.kolom["#vr-catatan"].value, "");
});

test("layar: tolak memakai rute tolak", async () => {
  const klien = klienPalsu([normal(refund1)]);
  const l = layarPalsu({ klien });
  await giliran();
  l.klik("vr-pilih", "32");
  l.klik("vr-tolak");
  await giliran();
  assert.equal(klien.panggilan[1][0], "tolak");
  assert.equal(klien.panggilan[1][1].id, "32");
  assert.match(l.akar.innerHTML, /Permintaan TRX-SDA-0511-112 ditolak/);
});

test("layar: isian divalidasi sebelum memanggil server dan PIN tidak dikosongkan", async () => {
  const klien = klienPalsu([normal(void1)]);
  const l = layarPalsu({ klien });
  await giliran();

  l.klik("vr-setujui"); // belum memilih permintaan
  assert.match(l.akar.innerHTML, /Pilih permintaan yang akan diputuskan/);

  l.klik("vr-pilih", "31");
  l.kolom["#vr-pin"].value = "12";
  l.kolom["#vr-username"].value = " ";
  l.klik("vr-setujui");
  assert.match(l.akar.innerHTML, /Akun supervisor wajib diisi/);
  assert.match(l.akar.innerHTML, /PIN harus 4–6 digit angka/);
  assert.equal(klien.panggilan.length, 1);
  assert.equal(l.kolom["#vr-pin"].value, "12");
});

test("layar: akun/PIN salah (403) menampilkan pesan jelas, mengosongkan PIN, dan permintaan tetap terpilih", async () => {
  const klien = klienPalsu([normal(void1)], { setujui: async () => { throw new GalatApi("Anda tidak memiliki hak akses untuk tindakan ini.", 403); } });
  const l = layarPalsu({ klien });
  await giliran();
  l.klik("vr-pilih", "31");
  l.klik("vr-setujui");
  await giliran();
  assert.match(l.akar.innerHTML, /Akun atau PIN supervisor salah/);
  assert.match(l.akar.innerHTML, /Permintaan dipilih/);
  assert.equal(l.kolom["#vr-pin"].value, "");
  assert.equal(l.kolom["#vr-username"].value, "budi.kepalatoko");
});

test("layar: permintaan sudah diputuskan (409) memuat ulang daftar dan melepas pilihan", async () => {
  const klien = klienPalsu([normal(void1), normal(refund1)], {
    setujui: async () => { klien.isi([normal(refund1)]); throw new GalatApi("Data bentrok.", 409); },
  });
  const l = layarPalsu({ klien });
  await giliran();
  l.klik("vr-pilih", "31");
  l.klik("vr-setujui");
  await giliran();
  assert.match(l.akar.innerHTML, /sudah diputuskan/);
  assert.doesNotMatch(l.akar.innerHTML, /TRX-SDA-0512-031/);
  assert.doesNotMatch(l.akar.innerHTML, /Permintaan dipilih/);
});

test("layar: hasil tak pasti (jaringan/5xx/respons rusak) meminta memeriksa daftar dan memuat ulang", async () => {
  for (const err of [new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0), new GalatApi("Permintaan gagal.", 503), new GalatApi("Respons server tidak valid.", 200)]) {
    const klien = klienPalsu([normal(void1)], { setujui: async () => { throw err; } });
    const l = layarPalsu({ klien });
    await giliran();
    l.klik("vr-pilih", "31");
    l.klik("vr-setujui");
    await giliran();
    assert.match(l.akar.innerHTML, /Periksa daftar permintaan/);
    assert.equal(klien.panggilan.filter((p) => p[0] === "daftar").length, 2);
  }
});

test("layar: 401 saat memutuskan mengakhiri sesi tanpa memuat ulang", async () => {
  let berakhir = 0;
  const klien = klienPalsu([normal(void1)], { setujui: async () => { throw new GalatApi("Sesi berakhir.", 401); } });
  const l = layarPalsu({ klien, sesiBerakhir: () => { berakhir += 1; } });
  await giliran();
  l.klik("vr-pilih", "31");
  l.klik("vr-setujui");
  await giliran();
  assert.equal(berakhir, 1);
  assert.equal(klien.panggilan.filter((p) => p[0] === "daftar").length, 1);
});

test("layar: klik ganda hanya mengirim satu keputusan; Enter pada isian tidak memutuskan", async () => {
  let selesai;
  const klien = klienPalsu([normal(void1)], { setujui: () => new Promise((r) => { selesai = () => r({}); }) });
  const l = layarPalsu({ klien });
  await giliran();
  l.klik("vr-pilih", "31");
  l.klik("vr-setujui");
  l.klik("vr-setujui");
  l.klik("vr-tolak");
  assert.equal(klien.panggilan.filter((p) => p[0] !== "daftar").length, 1);
  selesai();
  await giliran();

  const lain = layarPalsu({ klien: klienPalsu([normal(void1)]) });
  await giliran();
  lain.klik("vr-pilih", "31");
  lain.kirimForm();
  assert.equal(lain.dicegah(), 1);
  assert.doesNotMatch(lain.akar.innerHTML, /disetujui|ditolak/);
});

test("layar: gagal memuat awal menyediakan Muat Ulang; 401 saat memuat mengakhiri sesi", async () => {
  let gagal = true;
  const klien = { daftar: async () => { if (gagal) throw new GalatApi("Permintaan gagal.", 500); return [normal(void1)]; } };
  const l = layarPalsu({ klien });
  await giliran();
  assert.match(l.akar.innerHTML, /Permintaan belum dimuat/);
  gagal = false;
  l.klik("vr-muat");
  await giliran();
  assert.match(l.akar.innerHTML, /TRX-SDA-0512-031/);

  let berakhir = 0;
  layarPalsu({ klien: { daftar: async () => { throw new GalatApi("Sesi berakhir.", 401); } }, sesiBerakhir: () => { berakhir += 1; } });
  await giliran();
  assert.equal(berakhir, 1);
});
