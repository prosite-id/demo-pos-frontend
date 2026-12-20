import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LAYAR, PERAN, bolehAkses, menuUntukPeran } from "../app/auth.js";
import { klienBayar as buatKlienBayar } from "../app/bayar.js";
import { klienKatalog, pasangLayarKasir } from "../app/keranjang.js";
import { UKURAN_STRUK, cetakStruk, dokumenCetak, susunStruk } from "../app/struk.js";

// Uji e2e alur kasir: layar sungguhan (keranjang, bayar, struk) + klien API sungguhan,
// hanya DOM dan server yang ditiru. Perangkat fisik diuji manual lewat docs/qa-perangkat.md.

const css = readFileSync("app/style.css", "utf8");
const html = readFileSync("app/index.html", "utf8");
const panduan = readFileSync("docs/qa-perangkat.md", "utf8");

const PRODUK = [
  { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", hargaJual: 3500, aktif: true },
  { id: "2", barcode: "8992761111111", nama: "Aqua 600ml", hargaJual: 4000, aktif: true },
  { id: "3", barcode: "8999909000001", nama: "Aqua Galon Isi Ulang 19 Liter Merek Lokal Premium", hargaJual: 21000, aktif: true },
  { id: "4", barcode: "8990000000004", nama: "Barang Nonaktif", hargaJual: 1000, aktif: false },
];
const profil = { cabang: "Toko Utama Sidoarjo", kasir: "Rina" };
const giliran = () => new Promise((r) => setImmediate(r));

// Server tiruan: pencarian barcode/nama dan pembayaran yang menghitung ulang total dari harga server.
function serverPalsu() {
  const permintaan = [];
  const jawab = (status, data) => ({ ok: status < 400, status, json: async () => data });
  const fetchImpl = async (url, opsi = {}) => {
    permintaan.push({ url, opsi, body: opsi.body ? JSON.parse(opsi.body) : null });
    const u = new URL(url, "http://toko.test");
    if (u.pathname === "/api/produk/cari") {
      const q = u.searchParams.get("q").toLowerCase();
      return jawab(200, PRODUK.filter((p) => p.barcode === q || p.nama.toLowerCase().includes(q)));
    }
    if (u.pathname === "/api/transaksi/bayar") {
      const { item, metode, nominal, referensi } = JSON.parse(opsi.body);
      const total = item.reduce((s, i) => s + PRODUK.find((p) => p.id === i.produkId).hargaJual * i.qty, 0);
      return jawab(201, {
        id: String(permintaan.length), nomor: "TRX-SDA-1220-001", total, nominal, kembalian: metode === "tunai" ? nominal - total : 0, metode, referensi, dibayarPada: "2026-12-20T03:21:00Z",
      });
    }
    return jawab(404, {});
  };
  return { fetchImpl, permintaan, bayar: () => permintaan.filter((p) => p.url.endsWith("/api/transaksi/bayar")) };
}

// DOM minimal: kolom yang ada di innerHTML bisa dibaca/diisi; `fokus` mencatat kolom yang diberi fokus.
function kasirPalsu({ cetak = () => {} } = {}) {
  const pendengar = {};
  const fokus = [];
  const kolom = Object.fromEntries(["kasir-cari", "kasir-jumlah", "bayar-nominal", "bayar-referensi"].map((id) => [
    `#${id}`, { value: id === "kasir-jumlah" ? "1" : "", focus: () => fokus.push(id) },
  ]));
  kolom["#bayar-kembalian"] = { textContent: "" };
  const akar = {
    className: "",
    isConnected: true,
    innerHTML: "",
    addEventListener: (jenis, fn) => { pendengar[jenis] = fn; },
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
    contains: () => false,
  };
  const wadah = { ownerDocument: { createElement: () => akar, activeElement: null }, replaceChildren() {} };
  const server = serverPalsu();
  const layar = pasangLayarKasir({
    wadah,
    klien: klienKatalog({ token: "tkn", fetchImpl: server.fetchImpl }),
    klienBayar: buatKlienBayar({ token: "tkn", fetchImpl: server.fetchImpl }),
    profil,
    cetak,
    saatSesiBerakhir() {},
  });
  // Pemindai barcode = mengetik digit lalu Enter (submit formulir).
  const kirimCari = (nilai, jumlah = "1") => {
    kolom["#kasir-cari"].value = nilai;
    kolom["#kasir-jumlah"].value = jumlah;
    pendengar.submit({ preventDefault() {}, target: { id: "form-kasir-cari" } });
  };
  const pindai = async (barcode) => { kirimCari(barcode); await giliran(); };
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  const bayar = async ({ metode = "tunai", nominal, referensi = "" }) => {
    klik("bayar");
    if (metode !== "tunai") klik("bayar-metode", metode);
    if (nominal !== undefined) kolom["#bayar-nominal"].value = String(nominal);
    kolom["#bayar-referensi"].value = referensi;
    pendengar.submit({ preventDefault() {}, target: { id: "form-bayar" } });
    await giliran();
  };
  const ubahUkuran = (nilai) => pendengar.change({ target: { id: "struk-ukuran", value: nilai } });
  return { layar, akar, kolom, fokus, server, kirimCari, pindai, klik, bayar, ubahUkuran };
}

test("hak akses: tiap peran hanya melihat layar miliknya", () => {
  const ids = (peran) => menuUntukPeran(peran).map((l) => l.id);
  assert.deepEqual(ids("kasir"), ["kasir", "pembayaran", "riwayat"]);
  assert.ok(ids("kepala_toko").includes("void-refund") && ids("kepala_toko").includes("stok"));
  assert.ok(ids("owner").includes("dashboard") && ids("owner").includes("master"));
  for (const layar of ["void-refund", "stok", "master", "dashboard", "pengguna", "cabang"]) {
    assert.equal(bolehAkses("kasir", layar), false, `Kasir tidak boleh membuka ${layar}`);
  }
  assert.equal(bolehAkses("kepala_toko", "master"), false);
  assert.equal(bolehAkses("kepala_toko", "dashboard"), false);
  assert.equal(bolehAkses("owner", "kasir"), false);
  for (const peran of Object.keys(PERAN)) assert.ok(bolehAkses(peran, "riwayat"));
  assert.equal(new Set(LAYAR.map((l) => l.id)).size, LAYAR.length);
});

test("pemindai: scan barcode langsung masuk keranjang, kolom kosong dan terfokus untuk scan berikutnya", async () => {
  const k = kasirPalsu();
  k.kirimCari("8991002101234", "3");
  assert.equal(k.kolom["#kasir-cari"].value, "", "kolom dikosongkan segera agar pemindai bisa lanjut");
  assert.equal(k.kolom["#kasir-jumlah"].value, "1", "jumlah kembali ke 1 setelah scan barcode");
  await giliran();
  assert.match(k.akar.innerHTML, /Indomie Goreng 85g/);
  assert.match(k.akar.innerHTML, /Rp10\.500/);
  assert.equal(k.fokus.at(-1), "kasir-cari");
  assert.deepEqual(k.server.permintaan.map((p) => p.url), ["/api/produk/cari?q=8991002101234"]);
  assert.equal(k.server.permintaan[0].opsi.headers.Authorization, "Bearer tkn");
});

test("pemindai: scan ulang menggabung baris dan scan beruntun cepat tanpa menunggu tidak ada yang hilang", async () => {
  const k = kasirPalsu();
  k.kirimCari("8991002101234");
  k.kirimCari("8992761111111");
  k.kirimCari("8991002101234");
  await giliran();
  await giliran();
  assert.match(k.akar.innerHTML, /Rp11\.000/); // 2 x 3.500 + 4.000
  assert.match(k.akar.innerHTML, /3 item/);
  assert.equal((k.akar.innerHTML.match(/data-aksi="hapus"/g) ?? []).length, 2, "dua baris barang (bukan tiga)");
});

test("pemindai: barcode tak dikenal, barang nonaktif, dan kolom kosong ditolak tanpa mengubah keranjang", async () => {
  const k = kasirPalsu();
  await k.pindai("8990000000099");
  assert.match(k.akar.innerHTML, /Barcode 8990000000099 tidak ditemukan/);
  await k.pindai("8990000000004");
  assert.match(k.akar.innerHTML, /Barcode 8990000000004 tidak ditemukan/);
  const sebelum = k.server.permintaan.length;
  k.kirimCari("   ");
  assert.match(k.akar.innerHTML, /Scan barcode atau ketik nama barang/);
  assert.equal(k.server.permintaan.length, sebelum, "kueri kosong tidak dikirim ke server");
  assert.equal(k.layar.kosong(), true);
});

test("cari nama: hasil dipilih kasir sendiri lalu masuk keranjang dengan jumlah yang diisi", async () => {
  const k = kasirPalsu();
  await k.pindai("aqua");
  assert.match(k.akar.innerHTML, /Hasil Pencarian/);
  assert.equal(k.layar.kosong(), true, "pencarian nama tidak menambah barang otomatis");
  k.kolom["#kasir-jumlah"].value = "2";
  k.klik("pilih", "2");
  assert.match(k.akar.innerHTML, /Aqua 600ml ditambahkan \(2\)/);
  assert.match(k.akar.innerHTML, /Rp8\.000/);
  assert.doesNotMatch(k.akar.innerHTML, /Hasil Pencarian/);
});

test("alur tunai: scan, bayar, kembalian dihitung server, struk 58mm lalu 80mm dicetak", async () => {
  const dicetak = [];
  const k = kasirPalsu({ cetak: (p) => dicetak.push(p) });
  await k.pindai("8991002101234");
  await k.pindai("8992761111111");
  await k.bayar({ nominal: 20000 });

  const [permintaan] = k.server.bayar();
  assert.equal(permintaan.body.metode, "tunai");
  assert.equal(permintaan.body.nominal, 20000);
  assert.equal(permintaan.body.referensi, undefined, "tunai tidak mengirim nomor referensi");
  assert.deepEqual(permintaan.body.item, [{ produkId: "1", qty: 1 }, { produkId: "2", qty: 1 }]);
  assert.ok(permintaan.body.kunci, "kunci anti-ganda selalu dikirim");
  assert.equal(k.layar.kosong(), true, "keranjang kosong setelah dibayar");
  assert.match(k.akar.innerHTML, /Pembayaran Berhasil/);
  assert.match(k.akar.innerHTML, /Kembalian +Rp12\.500/);

  k.klik("struk-cetak");
  k.ubahUkuran("80");
  k.klik("struk-cetak");
  assert.deepEqual(dicetak.map((d) => d.ukuran), ["58", "80"]);
  assert.ok(dicetak[0].teks.split("\n").every((b) => b.length <= 32));
  assert.ok(dicetak[1].teks.split("\n").every((b) => b.length <= 48));
  assert.match(dicetak[1].teks, /TOTAL \(2 item\) +Rp7\.500/);

  k.klik("bayar-selesai");
  assert.doesNotMatch(k.akar.innerHTML, /Pratinjau Struk/);
});

test("alur QRIS/transfer lewat EDC: nominal harus pas dan nomor referensi wajib, dicatat di struk", async () => {
  for (const [metode, nama] of [["qris", "QRIS"], ["transfer", "Transfer"]]) {
    const dicetak = [];
    const k = kasirPalsu({ cetak: (p) => dicetak.push(p) });
    await k.pindai("8992761111111");

    await k.bayar({ metode, nominal: 4000, referensi: "" });
    assert.match(k.akar.innerHTML, /No\. referensi EDC wajib diisi/);
    assert.equal(k.server.bayar().length, 0, "tanpa referensi tidak ada permintaan bayar");

    await k.bayar({ metode, nominal: 5000, referensi: "EDC-778812" });
    assert.match(k.akar.innerHTML, new RegExp(`Nominal ${nama} harus sama dengan total`));
    assert.equal(k.server.bayar().length, 0, "nominal tidak pas tidak dikirim");

    await k.bayar({ metode, nominal: 4000, referensi: "EDC-778812" });
    const kirim = k.server.bayar();
    assert.equal(kirim.length, 1);
    assert.equal(kirim[0].body.metode, metode);
    assert.equal(kirim[0].body.referensi, "EDC-778812");
    assert.match(k.akar.innerHTML, /Pembayaran Berhasil/);
    k.klik("struk-cetak");
    assert.match(dicetak[0].teks, new RegExp(`Bayar ${nama} +Rp4\\.000`));
    assert.match(dicetak[0].teks, /EDC Ref +EDC-778812/);
    assert.doesNotMatch(dicetak[0].teks, /Kembalian/);
  }
});

test("pembayaran tunai kurang dari total ditolak dan keranjang tidak berubah", async () => {
  const k = kasirPalsu();
  await k.pindai("8991002101234");
  await k.bayar({ nominal: 1000 });
  assert.match(k.akar.innerHTML, /Nominal kurang dari total Rp3\.500/);
  assert.equal(k.server.bayar().length, 0);
  assert.equal(k.layar.kosong(), false);
});

test("printer thermal: struk 58mm dan 80mm muat di lebar kolom, juga untuk nama panjang dan karakter kontrol", () => {
  const item = [
    { id: "3", nama: PRODUK[2].nama, harga: 21000, qty: 12 },
    { id: "x", nama: "Barang\u0007\tdengan\u0000kontrol", harga: 999999, qty: 999 },
    { id: "y", nama: "SUPERCALIFRAGILISTICEXPIALIDOCIOUSTANPASPASI", harga: 1, qty: 1 },
  ];
  const total = item.reduce((s, i) => s + i.harga * i.qty, 0);
  const hasil = { nomor: "TRX-SDA-1220-001", total, nominal: total, kembalian: 0, metode: "qris", referensi: "EDC-778812", dibayarPada: "2026-12-20T03:21:00Z" };
  for (const { id, lebar } of UKURAN_STRUK) {
    const teks = susunStruk({ profil, hasil, item, ukuran: id });
    for (const b of teks.split("\n")) assert.ok(b.length <= lebar, `${id}mm: "${b}" melebihi ${lebar} kolom`);
    assert.doesNotMatch(teks, /[\u0000-\u0009\u000b-\u001f\u007f]/);
    assert.match(teks, /Terima kasih/);
    const dok = dokumenCetak({ teks, ukuran: id });
    assert.match(dok, new RegExp(`@page\\{size:${id}mm auto;margin:0\\}`));
    assert.match(dok, new RegExp(`width:${lebar}ch`));
  }
});

test("printer: dialog cetak dibuka lewat iframe tersembunyi dan dilepas; gagal cetak tidak meninggalkan iframe", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const gagal of [false, true]) {
    let cetak = 0;
    let dilepas = 0;
    const bingkai = {
      atribut: {},
      style: {},
      pendengar: {},
      setAttribute(k, v) { this.atribut[k] = v; },
      addEventListener(j, fn) { this.pendengar[j] = fn; },
      remove() { dilepas += 1; },
      contentWindow: {
        addEventListener() {},
        focus() {},
        print() { if (gagal) throw new Error("printer mati"); cetak += 1; },
      },
    };
    cetakStruk({ dokumen: { createElement: () => bingkai, body: { append: (el) => el.pendengar.load() } }, teks: "x", ukuran: "80" });
    assert.equal(bingkai.atribut["aria-hidden"], "true");
    assert.equal(cetak, gagal ? 0 : 1);
    assert.equal(dilepas, gagal ? 1 : 0);
  }
});

test("responsif: viewport, tiga titik putus (PC, tablet, HP), tabel jadi kartu, dan target sentuh 44px", () => {
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(css, /@media \(min-width:1025px\)\{\s*\.dua-kolom\{grid-template-columns:minmax\(0,2fr\) minmax\(280px,1fr\)/);
  assert.match(css, /@media \(max-width:1024px\)\{\s*\.shell\{grid-template-columns:180px 1fr\}/);
  const hp = css.slice(css.indexOf("@media (max-width:720px)"));
  assert.match(hp, /\.shell\{grid-template-columns:1fr\}/);
  assert.match(hp, /nav\.menu\{flex-direction:row;overflow-x:auto/);
  assert.match(hp, /table,thead,tbody,tr,td\{display:block\}/);
  assert.match(hp, /td\[data-label\]::before\{content:attr\(data-label\)/);
  assert.match(css, /@media \(pointer:coarse\)\{\s*\.btn,input,select,nav\.menu a,\.tabs button\{min-height:44px\}/);
  assert.match(css, /\.struk\{[^}]*max-width:100%[^}]*overflow-x:auto/);
  assert.match(css, /\.struk-58\{width:32ch\}/);
  assert.match(css, /\.struk-80\{width:48ch\}/);
});

test("responsif: tabel keranjang memberi data-label tiap sel agar terbaca sebagai kartu di HP", async () => {
  const k = kasirPalsu();
  await k.pindai("8991002101234");
  for (const label of ["Barang", "Harga", "Qty", "Subtotal", "Aksi"]) {
    assert.match(k.akar.innerHTML, new RegExp(`<td data-label="${label}">`));
  }
  assert.match(k.akar.innerHTML, /<th scope="col">Barang<\/th>/);
});

test("daftar QA perangkat memuat printer, pemindai, responsif, dan batas fase 1", () => {
  for (const judul of ["Persiapan", "Printer thermal", "Pemindai barcode", "Responsif", "Cacat dan batasan"]) {
    assert.ok(panduan.includes(`## ${judul}`), `bagian "${judul}" tidak ada`);
  }
  for (const kata of ["58mm", "80mm", "EDC", "1025", "720", "44px", "marketplace", "e-Faktur"]) {
    assert.ok(panduan.includes(kata), `daftar QA tidak menyebut ${kata}`);
  }
  const nomor = [...panduan.matchAll(/^\| (P-\d+) \|/gm)].map((m) => Number(m[1].split("-")[1]));
  assert.ok(nomor.length >= 5);
  assert.deepEqual(nomor, nomor.map((_, i) => i + 1), "nomor P- harus berurutan dari 1");
});
