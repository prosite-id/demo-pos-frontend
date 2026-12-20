import assert from "node:assert/strict";
import test from "node:test";
import { crc32 as crcNode } from "node:zlib";
import {
  barisLaporan, buatBerkas, buatCsv, buatXlsx, crc32, namaBerkas,
} from "../app/ekspor.js";

const laporan = {
  ringkasan: { omzet: 1000, hpp: 1500, labaKotor: -500, transaksi: 3 },
  cabang: [
    { id: "1", nama: "Toko Utama", omzet: 1000, hpp: 1500, labaKotor: -500, transaksi: 3 },
    { id: "2", nama: 'Cabang "2", Sidoarjo', omzet: 0, hpp: 0, labaKotor: 0, transaksi: 0 },
  ],
};

// Pembaca ZIP minimal (hanya metode 0) lewat direktori pusat.
function bacaZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const akhir = bytes.length - 22;
  assert.equal(v.getUint32(akhir, true), 0x06054B50);
  const jumlah = v.getUint16(akhir + 10, true);
  let pos = v.getUint32(akhir + 16, true);
  const hasil = {};
  for (let i = 0; i < jumlah; i += 1) {
    assert.equal(v.getUint32(pos, true), 0x02014B50);
    const crc = v.getUint32(pos + 16, true);
    const ukuran = v.getUint32(pos + 24, true);
    const panjangNama = v.getUint16(pos + 28, true);
    const offset = v.getUint32(pos + 42, true);
    const nama = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + panjangNama));
    assert.equal(v.getUint32(offset, true), 0x04034B50);
    const awal = offset + 30 + v.getUint16(offset + 26, true);
    const isi = bytes.subarray(awal, awal + ukuran);
    assert.equal(crcNode(isi), crc);
    hasil[nama] = new TextDecoder().decode(isi);
    pos += 46 + panjangNama;
  }
  return hasil;
}

test("barisLaporan: judul, satu baris per cabang, lalu total; angka tetap bilangan", () => {
  assert.deepEqual(barisLaporan(laporan), [
    ["Cabang", "Omzet", "HPP", "Laba Kotor", "Transaksi"],
    ["Toko Utama", 1000, 1500, -500, 3],
    ['Cabang "2", Sidoarjo', 0, 0, 0, 0],
    ["Total", 1000, 1500, -500, 3],
  ]);
});

test("namaBerkas: memuat cabang dan periode yang diekspor", () => {
  const f = { dari: "2025-05-01", sampai: "2025-05-12" };
  assert.equal(namaBerkas({ ...f, cabang: "", namaCabang: "" }, "csv"), "laporan-laba-kotor_semua-cabang_2025-05-01_2025-05-12.csv");
  assert.equal(namaBerkas({ ...f, cabang: "1", namaCabang: "Toko Utama/Sidoarjo!" }, "xlsx"), "laporan-laba-kotor_toko-utama-sidoarjo_2025-05-01_2025-05-12.xlsx");
  assert.match(namaBerkas({ ...f, cabang: "7", namaCabang: "!!!" }, "csv"), /_cabang-7_/);
});

test("buatCsv: BOM UTF-8, CRLF, kutip sel yang perlu, dan sel berawalan rumus dinetralkan", () => {
  const csv = buatCsv(barisLaporan(laporan));
  assert.ok(csv.startsWith("﻿Cabang,Omzet,HPP,Laba Kotor,Transaksi\r\n"));
  assert.match(csv, /\r\nToko Utama,1000,1500,-500,3\r\n/);
  assert.match(csv, /\r\n"Cabang ""2"", Sidoarjo",0,0,0,0\r\n/);
  assert.ok(csv.endsWith("Total,1000,1500,-500,3\r\n"));

  const rumus = buatCsv([["=HYPERLINK(\"x\")"], ["+1"], ["-1"], ["@SUM(A1)"], ["\tX"], ["Aman"], [-5]]);
  assert.match(rumus, /^﻿"'=HYPERLINK\(""x""\)"\r\n/);
  assert.match(rumus, /\r\n'\+1\r\n'-1\r\n'@SUM\(A1\)\r\n/);
  assert.match(rumus, /\r\nAman\r\n-5\r\n$/);
});

test("crc32 sama dengan implementasi node", () => {
  const data = new TextEncoder().encode("POS Modern – laporan");
  assert.equal(crc32(data), crcNode(data));
  assert.equal(crc32(new Uint8Array()), 0);
});

test("buatXlsx: paket OOXML valid dengan angka numerik, teks ter-escape, dan tanpa rumus", () => {
  const berkas = bacaZip(buatXlsx(barisLaporan({
    ...laporan,
    cabang: [{ ...laporan.cabang[0], nama: "<b>=A&B</b>" }],
  })));
  assert.deepEqual(Object.keys(berkas), [
    "[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml",
  ]);
  const sheet = berkas["xl/worksheets/sheet1.xml"];
  assert.match(sheet, /<c r="A1" t="inlineStr"><is><t xml:space="preserve">Cabang<\/t><\/is><\/c>/);
  assert.match(sheet, /<c r="A2" t="inlineStr"><is><t xml:space="preserve">&lt;b&gt;=A&amp;B&lt;\/b&gt;<\/t><\/is><\/c><c r="B2"><v>1000<\/v><\/c><c r="C2"><v>1500<\/v><\/c><c r="D2"><v>-500<\/v><\/c><c r="E2"><v>3<\/v><\/c>/);
  assert.match(sheet, /<row r="3">.*Total/);
  assert.doesNotMatch(sheet, /<f>/);
  assert.match(berkas["xl/workbook.xml"], /<sheet name="Laporan"/);
});

test("buatXlsx: karakter kontrol dibuang dan teks non-ASCII tetap utuh", () => {
  const berkas = bacaZip(buatXlsx([["Kafé\u0001 Ibu"]]));
  assert.match(berkas["xl/worksheets/sheet1.xml"], />Kafé Ibu</);
});

test("buatBerkas memilih format", () => {
  assert.equal(typeof buatBerkas("csv", laporan), "string");
  assert.ok(buatBerkas("xlsx", laporan) instanceof Uint8Array);
});
