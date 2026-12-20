import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  deretanStat, esc, formatRupiah, kolom, panel, peringatan, tab, tabel, tombol,
} from "../app/komponen.js";

test("esc menetralkan karakter HTML", () => {
  assert.equal(esc(`<img src=x onerror="a()">&'`), "&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;");
  assert.equal(esc(null), "");
});

test("formatRupiah memakai pemisah titik", () => {
  assert.equal(formatRupiah(43400), "Rp43.400");
  assert.equal(formatRupiah(0), "Rp0");
  assert.equal(formatRupiah(186200000), "Rp186.200.000");
  assert.equal(formatRupiah(-1500), "-Rp1.500");
  assert.equal(formatRupiah("abc"), "Rp0");
});

test("tombol meng-escape teks dan mendukung varian serta disabled", () => {
  const html = tombol({ teks: "<b>Bayar</b>", varian: "primary", id: "bayar", disabled: true });
  assert.match(html, /class="btn primary"/);
  assert.match(html, /type="button"/);
  assert.match(html, / disabled/);
  assert.match(html, />&lt;b&gt;Bayar&lt;\/b&gt;<\/button>/);
  assert.doesNotMatch(tombol({ teks: "x" }), /disabled/);
  assert.match(tombol({ teks: "+", label: 'Tambah "Aqua"' }), / aria-label="Tambah &quot;Aqua&quot;"/);
  assert.doesNotMatch(tombol({ teks: "x" }), /aria-label/);
  assert.match(tombol({ teks: "x", data: { aksi: "pilih", id: '1"2' } }), / data-aksi="pilih" data-id="1&quot;2"/);
});

test("kolom: input, select, dan pesan galat terhubung ke kontrol", () => {
  const input = kolom({ id: "jumlah", label: "Jumlah", nilai: '1"2', galat: "Wajib." });
  assert.match(input, /<label for="jumlah">Jumlah<\/label>/);
  assert.match(input, /value="1&quot;2"/);
  assert.match(input, /aria-describedby="galat-jumlah"/);
  assert.match(input, /id="galat-jumlah" role="alert">Wajib\.</);

  const pilih = kolom({ id: "metode", label: "Metode", opsi: ["Tunai", { nilai: "qris", teks: "QRIS" }], nilai: "qris", lebar: true });
  assert.match(pilih, /class="field wide"/);
  assert.match(pilih, /<option value="Tunai">Tunai<\/option>/);
  assert.match(pilih, /<option value="qris" selected>QRIS<\/option>/);
});

test("panel, stat, dan peringatan", () => {
  assert.match(panel({ judul: "Keranjang", isi: "<p>x</p>" }), /<h3 class="block-title">Keranjang<\/h3><p>x<\/p>/);
  assert.doesNotMatch(panel({ isi: "x" }), /<h3/);
  const stats = deretanStat([{ nilai: "37", label: "Transaksi" }, { nilai: "<2>", label: "Ditahan" }]);
  assert.equal(stats.match(/class="stat"/g).length, 2);
  assert.match(stats, /&lt;2&gt;/);
  assert.match(peringatan({ judul: "Stok", teks: "<3 barang" }), /<b>Stok<\/b>&lt;3 barang/);
});

test("tabel memberi data-label per sel dan menangani data kosong", () => {
  const k = [{ kunci: "nama", judul: "Barang" }, { kunci: "qty", judul: "Qty" }];
  const html = tabel({ kolom: k, baris: [{ nama: "Aqua <600ml>", qty: 2 }] });
  assert.match(html, /<th scope="col">Barang<\/th>/);
  assert.match(html, /<td data-label="Barang">Aqua &lt;600ml&gt;<\/td><td data-label="Qty">2<\/td>/);
  assert.match(tabel({ kolom: k, baris: [] }), /<td colspan="2">Belum ada data\.<\/td>/);
});

test("tab menandai item aktif", () => {
  const html = tab({ item: [{ id: "a", judul: "A" }, { id: "b", judul: "B" }], aktif: "b" });
  assert.match(html, /data-tab="a" aria-selected="false"/);
  assert.match(html, /data-tab="b" aria-selected="true"/);
});

test("CSS dan HTML mendukung PC, tablet, dan HP", () => {
  const css = readFileSync("app/style.css", "utf8");
  assert.match(css, /@media \(min-width:1025px\)/);
  assert.match(css, /@media \(max-width:1024px\)/);
  assert.match(css, /@media \(max-width:720px\)/);
  assert.match(css, /@media \(pointer:coarse\)/);
  assert.match(readFileSync("app/index.html", "utf8"), /name="viewport" content="width=device-width, initial-scale=1"/);
});
