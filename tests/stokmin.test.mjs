import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import { htmlStokMin, klienStokMin, pasangPeringatanStokMin, teksStokMin } from "../app/stokmin.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const bimoli = { id: 2, cabang: "Toko A", nama: "Minyak Bimoli 2L", stok: 8, stokMin: 15 };
const beras = { id: 3, cabang: "Toko A", nama: "Beras <b>Rojolele</b>", stok: 4, stokMin: 10 };
const gula = { id: 4, cabang: "Toko B", nama: "Gula 1kg", stok: 0, stokMin: 5 };
const normal = (s) => ({ ...s, id: String(s.id) });

test("klien: rute, token, normalisasi; entri yang stoknya tidak di bawah minimum disaring", async () => {
  const f = fetchPalsu(200, [{ ...bimoli, stok: "8" }, { ...beras, stok: 10 }]);
  const hasil = await klienStokMin({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftar();
  assert.equal(f.panggilan[0].url, "http://api/api/stok/minimum");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [normal(bimoli)]);
});

test("klien: satu entri tidak valid atau bukan larik menolak seluruh daftar", async () => {
  const rusak = [
    { ...bimoli, nama: undefined },
    { ...bimoli, id: null },
    { ...bimoli, cabang: undefined },
    { ...bimoli, stok: "banyak" },
    { ...bimoli, stok: 1.5 },
    { ...bimoli, stok: null },
    { ...bimoli, stokMin: -1 },
    { ...bimoli, stokMin: "" },
  ];
  for (const entri of rusak) {
    await assert.rejects(klienStokMin({ token: "t", fetchImpl: fetchPalsu(200, [gula, entri]) }).daftar(), /tidak valid/);
  }
  await assert.rejects(klienStokMin({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftar(), /tidak valid/);
});

test("klien: galat status menjadi GalatApi dengan status", async () => {
  await assert.rejects(
    klienStokMin({ token: "t", fetchImpl: fetchPalsu(403, {}) }).daftar(),
    (err) => err instanceof GalatApi && err.status === 403 && /hak akses/.test(err.message),
  );
});

test("teksStokMin: kosong bila aman; satu cabang menyebut barang; beberapa cabang menyebut jumlah per cabang", () => {
  assert.equal(teksStokMin([]), "");
  assert.equal(teksStokMin([normal(bimoli), normal(beras)]), "2 barang di Toko A perlu segera diisi ulang: Minyak Bimoli 2L, Beras <b>Rojolele</b>.");
  assert.equal(
    teksStokMin([normal(bimoli), normal(beras), normal(gula)]),
    "3 barang di bawah batas minimum di 2 cabang: Toko A (2), Toko B (1).",
  );
});

test("teksStokMin: daftar nama dipangkas bila panjang", () => {
  const banyak = Array.from({ length: 8 }, (_, i) => ({ id: String(i), cabang: "Toko A", nama: `Barang ${i}`, stok: 0, stokMin: 1 }));
  assert.match(teksStokMin(banyak), /^8 barang di Toko A .*: Barang 0, Barang 1, Barang 2, Barang 3, Barang 4, dan 3 lainnya\.$/);
});

test("htmlStokMin: kosong bila aman atau belum dimuat, teks di-escape, galat ditampilkan", () => {
  assert.equal(htmlStokMin({ daftar: [] }), "");
  assert.equal(htmlStokMin({ daftar: null }), "");
  const html = htmlStokMin({ daftar: [normal(beras)] });
  assert.match(html, /Stok di bawah minimum/);
  assert.match(html, /Beras &lt;b&gt;Rojolele&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Rojolele/);
  assert.match(htmlStokMin({ galat: "Gagal koneksi" }), /Gagal koneksi/);
});

function wadahPalsu() {
  const akar = { isConnected: true, innerHTML: "" };
  return { akar, wadah: { ownerDocument: { createElement: () => akar }, replaceChildren() {} } };
}
const giliran = () => new Promise((r) => setImmediate(r));

test("pasang: peringatan tampil setelah dimuat; kosong bila semua stok aman", async () => {
  const { akar, wadah } = wadahPalsu();
  pasangPeringatanStokMin({ wadah, klien: { daftar: async () => [normal(bimoli)] }, saatSesiBerakhir() {} });
  assert.equal(akar.innerHTML, "");
  await giliran();
  assert.match(akar.innerHTML, /1 barang di Toko A perlu segera diisi ulang: Minyak Bimoli 2L/);

  const aman = wadahPalsu();
  pasangPeringatanStokMin({ wadah: aman.wadah, klien: { daftar: async () => [] }, saatSesiBerakhir() {} });
  await giliran();
  assert.equal(aman.akar.innerHTML, "");
});

test("pasang: galat ditampilkan, 401 mengakhiri sesi, respons terlambat diabaikan", async () => {
  const gagal = wadahPalsu();
  pasangPeringatanStokMin({
    wadah: gagal.wadah, klien: { daftar: async () => { throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0); } }, saatSesiBerakhir() {},
  });
  await giliran();
  assert.match(gagal.akar.innerHTML, /Peringatan stok minimum gagal dimuat: Tidak dapat terhubung/);

  let berakhir = 0;
  const kedaluwarsa = wadahPalsu();
  pasangPeringatanStokMin({
    wadah: kedaluwarsa.wadah, klien: { daftar: async () => { throw new GalatApi("Sesi berakhir.", 401); } }, saatSesiBerakhir: () => { berakhir += 1; },
  });
  await giliran();
  assert.equal(berakhir, 1);
  assert.equal(kedaluwarsa.akar.innerHTML, "");

  const lepas = wadahPalsu();
  pasangPeringatanStokMin({ wadah: lepas.wadah, klien: { daftar: async () => [normal(bimoli)] }, saatSesiBerakhir() {} });
  lepas.akar.isConnected = false;
  await giliran();
  assert.equal(lepas.akar.innerHTML, "");
});
