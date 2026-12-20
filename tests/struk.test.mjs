import assert from "node:assert/strict";
import test from "node:test";
import { panelBerhasil } from "../app/bayar.js";
import { htmlKasir, pasangLayarKasir, stateAwal } from "../app/keranjang.js";
import {
  UKURAN_STRUK, cetakStruk, dokumenCetak, formatTanggalJam, panelStruk, susunStruk,
} from "../app/struk.js";

const profil = { cabang: "Toko Utama Sidoarjo", kasir: "Rina" };
const item = [
  { id: "1", nama: "Indomie Goreng 85g", harga: 3500, qty: 2 },
  { id: "2", nama: "Aqua 600ml", harga: 4000, qty: 1 },
];
const hasil = {
  id: "77", nomor: "TRX-SDA-0512-038", total: 11000, nominal: 20000, kembalian: 9000, metode: "tunai", referensi: "", dibayarPada: "2025-05-12T03:21:00Z",
};
const lebarDari = (id) => UKURAN_STRUK.find((u) => u.id === id).lebar;

test("formatTanggalJam: UTC ke WIB, tanggal tidak valid jadi tanda strip", () => {
  assert.equal(formatTanggalJam("2025-05-12T03:21:00Z"), "12/05/2025 10:21");
  assert.equal(formatTanggalJam("2025-05-12T20:05:00Z"), "13/05/2025 03:05");
  assert.equal(formatTanggalJam(""), "–");
});

test("susunStruk: isi lengkap dan tiap baris muat di lebar 58mm (32 kolom) dan 80mm (48 kolom)", () => {
  for (const ukuran of ["58", "80"]) {
    const teks = susunStruk({ profil, hasil, item, ukuran });
    const baris = teks.split("\n");
    for (const b of baris) assert.ok(b.length <= lebarDari(ukuran), `${ukuran}: "${b}" (${b.length})`);
    assert.match(teks, /POS Modern/);
    assert.match(teks, /Toko Utama Sidoarjo/);
    assert.match(teks, /Waktu +12\/05\/2025 10:21/);
    assert.match(teks, /No\. +TRX-SDA-0512-038/);
    assert.match(teks, /Kasir +Rina/);
    assert.match(teks, /Indomie Goreng 85g/);
    assert.match(teks, /2 x Rp3\.500 +Rp7\.000/);
    assert.match(teks, /1 x Rp4\.000 +Rp4\.000/);
    assert.match(teks, /TOTAL \(3 item\) +Rp11\.000/);
    assert.match(teks, /Bayar Tunai +Rp20\.000/);
    assert.match(teks, /Kembalian +Rp9\.000/);
    assert.match(teks, /Terima kasih/);
    assert.doesNotMatch(teks, /EDC Ref/);
  }
  const sempit = susunStruk({ profil, hasil, item, ukuran: "58" }).split("\n");
  const lebar = susunStruk({ profil, hasil, item, ukuran: "80" }).split("\n");
  assert.ok(Math.max(...lebar.map((b) => b.length)) > 32);
  assert.ok(sempit.every((b) => b.length <= 32));
});

test("susunStruk: QRIS/transfer menampilkan referensi EDC tanpa kembalian", () => {
  const teks = susunStruk({ profil, hasil: { ...hasil, metode: "qris", nominal: 11000, kembalian: 0, referensi: "REF 204518" }, item });
  assert.match(teks, /Bayar QRIS +Rp11\.000/);
  assert.match(teks, /EDC Ref +REF 204518/);
  assert.doesNotMatch(teks, /Kembalian/);
});

test("susunStruk: nama panjang dibungkus, kata terlalu panjang dipotong, karakter kontrol dibuang", () => {
  const nama = "Susu Ultra Milk Full Cream Cokelat Kemasan Besar 1000ml\tPromo\nBaru";
  const panjang = [{ id: "9", nama: `${nama} ${"X".repeat(70)}`, harga: 11000, qty: 1 }];
  const teks = susunStruk({ profil, hasil, item: panjang, ukuran: "58" });
  for (const b of teks.split("\n")) assert.ok(b.length <= 32, b);
  assert.doesNotMatch(teks, /[\t\r]/);
  assert.match(teks, /Susu Ultra Milk Full Cream/);
  assert.match(teks, /Promo Baru/);
});

test("susunStruk: baris harga panjang tetap muat; selisih dengan total server ditulis sebagai penyesuaian", () => {
  const mahal = [{ id: "5", nama: "Barang", harga: 123456789, qty: 999 }];
  const teks = susunStruk({ profil, hasil: { ...hasil, total: 123456789 * 999 }, item: mahal, ukuran: "58" });
  for (const b of teks.split("\n")) assert.ok(b.length <= 32, b);
  assert.doesNotMatch(teks, /Penyesuaian/);

  const beda = susunStruk({ profil, hasil: { ...hasil, total: 11500 }, item, ukuran: "58" });
  assert.match(beda, /Penyesuaian harga +Rp500/);
  assert.match(beda, /TOTAL \(3 item\) +Rp11\.500/);
});

test("susunStruk: ukuran tidak dikenal memakai 58mm", () => {
  const teks = susunStruk({ profil, hasil, item, ukuran: "99" });
  assert.ok(teks.split("\n").every((b) => b.length <= 32));
});

test("panelStruk: pilihan ukuran, pratinjau ter-escape, tombol cetak", () => {
  const html = panelStruk({ teks: "<script>x</script>\nBaris 2", ukuran: "80" });
  assert.match(html, /Pratinjau Struk/);
  assert.match(html, /id="struk-ukuran"/);
  assert.match(html, /<option value="58">58mm<\/option>/);
  assert.match(html, /<option value="80" selected>80mm<\/option>/);
  assert.match(html, /class="struk struk-80"/);
  assert.match(html, /&lt;script&gt;x&lt;\/script&gt;\nBaris 2/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /data-aksi="struk-cetak"/);
});

test("panelBerhasil: pratinjau struk hanya bila diberi struk", () => {
  assert.doesNotMatch(panelBerhasil({ hasil }), /Pratinjau Struk/);
  assert.match(panelBerhasil({ hasil, struk: { teks: "a", ukuran: "58" } }), /Pratinjau Struk/);
});

test("dokumenCetak: lebar kertas lewat @page, teks ter-escape", () => {
  const d58 = dokumenCetak({ teks: "A <b>", ukuran: "58" });
  assert.match(d58, /@page\{size:58mm auto;margin:0\}/);
  assert.match(d58, /width:32ch/);
  assert.match(d58, /<pre>A &lt;b&gt;<\/pre>/);
  const d80 = dokumenCetak({ teks: "A", ukuran: "80" });
  assert.match(d80, /@page\{size:80mm auto;margin:0\}/);
  assert.match(d80, /width:48ch/);
});

// Dokumen & iframe palsu: iframe "memuat" dokumen begitu dipasang ke body.
function dokumenPalsu({ gagalCetak = false, tanpaBody = false } = {}) {
  const log = { cetak: 0, dilepas: 0, fokus: 0 };
  const pendengarJendela = {};
  const jendela = {
    addEventListener: (j, fn) => { pendengarJendela[j] = fn; },
    focus() { log.fokus += 1; },
    print() {
      if (gagalCetak) throw new Error("tidak ada printer");
      log.cetak += 1;
    },
  };
  const bingkai = {
    atribut: {},
    style: {},
    contentWindow: jendela,
    pendengar: {},
    setAttribute(k, v) { this.atribut[k] = v; },
    addEventListener(j, fn) { this.pendengar[j] = fn; },
    remove() { log.dilepas += 1; },
  };
  const dokumen = {
    createElement: () => bingkai,
    body: tanpaBody ? null : { append: (el) => el.pendengar.load() },
  };
  return { dokumen, bingkai, log, selesaiCetak: () => pendengarJendela.afterprint() };
}

test("cetakStruk: iframe tersembunyi memuat dokumen cetak lalu memanggil print dan dilepas setelah selesai", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { dokumen, bingkai, log, selesaiCetak } = dokumenPalsu();
  cetakStruk({ dokumen, teks: "Halo", ukuran: "80" });
  assert.equal(bingkai.atribut["aria-hidden"], "true");
  assert.match(bingkai.srcdoc, /size:80mm auto/);
  assert.match(bingkai.srcdoc, /<pre>Halo<\/pre>/);
  assert.equal(log.cetak, 1);
  assert.equal(log.dilepas, 0);
  selesaiCetak();
  assert.equal(log.dilepas, 1);
});

test("cetakStruk: iframe dilepas lewat batas waktu cadangan; gagal print melepas iframe", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const a = dokumenPalsu();
  cetakStruk({ dokumen: a.dokumen, teks: "x", ukuran: "58" });
  t.mock.timers.tick(120000);
  assert.equal(a.log.dilepas, 1);

  const b = dokumenPalsu({ gagalCetak: true });
  cetakStruk({ dokumen: b.dokumen, teks: "x", ukuran: "58" });
  assert.equal(b.log.dilepas, 1);
});

test("cetakStruk: tanpa body dokumen melempar galat", () => {
  assert.throws(() => cetakStruk({ dokumen: dokumenPalsu({ tanpaBody: true }).dokumen, teks: "x", ukuran: "58" }), /belum siap/);
});

test("htmlKasir: struk tampil hanya bila ada profil dan item; ukuran mengikuti state", () => {
  const struk = { ...hasil, item };
  assert.doesNotMatch(htmlKasir({ ...stateAwal(true, true), struk }), /Pratinjau Struk/);
  assert.doesNotMatch(htmlKasir({ ...stateAwal(true, true, profil), struk: hasil }), /Pratinjau Struk/);
  const html = htmlKasir({ ...stateAwal(true, true, profil), struk });
  assert.match(html, /Pembayaran Berhasil/);
  assert.match(html, /Pratinjau Struk/);
  assert.match(html, /Indomie Goreng 85g/);
  assert.match(html, /class="struk struk-58"/);
  assert.match(htmlKasir({ ...stateAwal(true, true, profil), struk, ukuranStruk: "80" }), /class="struk struk-80"/);
});

// DOM minimal seperti di bayar.test.mjs, ditambah pendengar "change" untuk pilihan ukuran struk.
function layarPalsu({ cetak, profilKasir = profil }) {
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
    querySelector: (sel) => (kolom[sel] && akar.innerHTML.includes(`id="${sel.slice(1)}"`) ? kolom[sel] : null),
    contains: () => false,
  };
  const dokumen = { createElement: () => akar, activeElement: null };
  const wadah = { ownerDocument: dokumen, replaceChildren() {} };
  const produk = [
    { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", hargaJual: 3500, aktif: true },
    { id: "2", barcode: "8992761111111", nama: "Aqua 600ml", hargaJual: 4000, aktif: true },
  ];
  const klien = { cari: async (q) => produk.filter((p) => p.barcode === q) };
  const bayar = { bayar: async () => ({ ...hasil, total: 7500, nominal: 10000, kembalian: 2500 }) };
  const layar = pasangLayarKasir({ wadah, klien, klienBayar: bayar, profil: profilKasir, cetak, saatSesiBerakhir() {} });
  const pindai = (barcode) => {
    kolom["#kasir-cari"].value = barcode;
    pendengar.submit({ preventDefault() {}, target: { id: "form-kasir-cari" } });
  };
  const klik = (aksi, id) => pendengar.click({ target: { closest: () => ({ dataset: { aksi, id } }) } });
  const ubahUkuran = (nilai) => pendengar.change({ target: { id: "struk-ukuran", value: nilai } });
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-bayar" } });
  return { layar, akar, kolom, dokumen, pindai, klik, ubahUkuran, kirim };
}

const giliran = () => new Promise((r) => setImmediate(r));

async function sampaiBerhasil(opsi) {
  const l = layarPalsu(opsi);
  l.pindai("8991002101234");
  await giliran();
  l.pindai("8992761111111");
  await giliran();
  l.klik("bayar");
  l.kolom["#bayar-nominal"].value = "10000";
  l.kirim();
  await giliran();
  return l;
}

test("layar kasir: setelah bayar tampil pratinjau struk dari isi keranjang saat dibayar, lalu cetak memanggil pencetak", async () => {
  const dicetak = [];
  const l = await sampaiBerhasil({ cetak: (p) => dicetak.push(p) });
  assert.equal(l.layar.kosong(), true);
  assert.match(l.akar.innerHTML, /Pratinjau Struk/);
  assert.match(l.akar.innerHTML, /Indomie Goreng 85g/);
  assert.match(l.akar.innerHTML, /Aqua 600ml/);
  assert.match(l.akar.innerHTML, /Kasir +Rina/);
  assert.match(l.akar.innerHTML, /TOTAL \(2 item\) +Rp7\.500/);
  assert.match(l.akar.innerHTML, /class="struk struk-58"/);

  l.klik("struk-cetak");
  assert.equal(dicetak.length, 1);
  assert.equal(dicetak[0].ukuran, "58");
  assert.equal(dicetak[0].dokumen, l.dokumen);
  assert.match(dicetak[0].teks, /TRX-SDA-0512-038/);
  assert.match(l.akar.innerHTML, /Struk 58mm dikirim ke dialog cetak\./);
  assert.match(l.akar.innerHTML, /Pratinjau Struk/); // tetap tampil agar bisa dicetak ulang
  l.klik("struk-cetak");
  assert.equal(dicetak.length, 2);
});

test("layar kasir: ganti ukuran ke 80mm mengubah pratinjau dan hasil cetak; ukuran tidak dikenal diabaikan", async () => {
  const dicetak = [];
  const l = await sampaiBerhasil({ cetak: (p) => dicetak.push(p) });
  l.ubahUkuran("80");
  assert.match(l.akar.innerHTML, /class="struk struk-80"/);
  assert.match(l.akar.innerHTML, /<option value="80" selected>/);
  l.ubahUkuran("100");
  assert.match(l.akar.innerHTML, /class="struk struk-80"/);
  l.klik("struk-cetak");
  assert.equal(dicetak[0].ukuran, "80");
  assert.ok(dicetak[0].teks.split("\n").every((b) => b.length <= 48));
  assert.ok(dicetak[0].teks.split("\n").some((b) => b.length > 32));
  assert.match(l.akar.innerHTML, /Struk 80mm dikirim/);
});

test("layar kasir: gagal mencetak menampilkan pesan dan struk tetap bisa dicoba lagi; Transaksi Baru menutup struk", async () => {
  let panggilan = 0;
  const l = await sampaiBerhasil({ cetak: () => { panggilan += 1; throw new Error("tidak ada printer"); } });
  l.klik("struk-cetak");
  assert.equal(panggilan, 1);
  assert.match(l.akar.innerHTML, /Struk tidak dapat dicetak/);
  assert.match(l.akar.innerHTML, /data-aksi="struk-cetak"/);
  assert.doesNotMatch(l.akar.innerHTML, /dikirim ke dialog cetak/);

  l.klik("bayar-selesai");
  assert.doesNotMatch(l.akar.innerHTML, /Pratinjau Struk/);
  l.klik("struk-cetak");
  assert.equal(panggilan, 1); // tidak ada struk lagi: tidak mencetak apa pun
});

test("layar kasir: tanpa profil tidak ada pratinjau maupun cetak", async () => {
  let panggilan = 0;
  const l = await sampaiBerhasil({ profilKasir: null, cetak: () => { panggilan += 1; } });
  assert.match(l.akar.innerHTML, /Pembayaran Berhasil/);
  assert.doesNotMatch(l.akar.innerHTML, /Pratinjau Struk/);
  l.klik("struk-cetak");
  assert.equal(panggilan, 0);
});

test("layar kasir: ukuran struk yang dipilih bertahan setelah layar dikosongkan", async () => {
  const l = await sampaiBerhasil({ cetak() {} });
  l.ubahUkuran("80");
  l.layar.kosongkan();
  assert.doesNotMatch(l.akar.innerHTML, /Pratinjau Struk/);
  l.pindai("8991002101234");
  await giliran();
  l.klik("bayar");
  l.kolom["#bayar-nominal"].value = "10000";
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /class="struk struk-80"/);
});
