// Ekspor laporan ke CSV dan Excel (.xlsx) langsung di klien, dari data yang sedang tampil di layar.
// Tanpa dependensi: .xlsx dirakit sebagai arsip ZIP tanpa kompresi.

export const FORMAT_EKSPOR = Object.freeze({
  csv: { teks: "Unduh CSV", mime: "text/csv;charset=utf-8" },
  xlsx: { teks: "Unduh Excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
});

const JUDUL = ["Cabang", "Omzet", "HPP", "Laba Kotor", "Transaksi"];

// Baris tabel: judul, satu baris per cabang, lalu total. Angka tetap bilangan (bukan teks berformat rupiah).
export function barisLaporan({ ringkasan, cabang }) {
  const angka = (d) => [d.omzet, d.hpp, d.labaKotor, d.transaksi];
  return [JUDUL, ...cabang.map((c) => [c.nama, ...angka(c)]), ["Total", ...angka(ringkasan)]];
}

// "laporan-laba-kotor_toko-utama_2025-05-01_2025-05-12.csv"
export function namaBerkas({ dari, sampai, cabang, namaCabang }, format) {
  const bagian = cabang ? (namaCabang.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `cabang-${cabang}`) : "semua-cabang";
  return `laporan-laba-kotor_${bagian}_${dari}_${sampai}.${format}`;
}

// Sel teks berawalan = + - @ (atau tab/CR) dibaca Excel sebagai rumus; diberi awalan ' agar tetap teks.
const aman = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
const sel = (v) => {
  const s = String(aman(v));
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export const buatCsv = (baris) => `﻿${baris.map((b) => b.map(sel).join(",")).join("\r\n")}\r\n`;

// --- .xlsx ---

const xml = (s) => String(s)
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
  .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const HURUF = "ABCDE";
function xmlSheet(baris) {
  const rows = baris.map((b, r) => {
    const cells = b.map((v, k) => {
      const ref = `${HURUF[k]}${r + 1}`;
      return typeof v === "number"
        ? `<c r="${ref}"><v>${v}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    });
    return `<row r="${r + 1}">${cells.join("")}</row>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join("")}</sheetData></worksheet>`;
}

const TABEL_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = TABEL_CRC[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// Arsip ZIP tanpa kompresi (metode 0); berkas: [[nama, string]].
export function buatZip(berkas) {
  const enc = new TextEncoder();
  const potongan = [];
  const pusat = [];
  let offset = 0;
  const tulis = (panjang, isi) => {
    const buf = new Uint8Array(panjang);
    isi(new DataView(buf.buffer));
    return buf;
  };
  for (const [nama, isi] of berkas) {
    const namaB = enc.encode(nama);
    const data = enc.encode(isi);
    const crc = crc32(data);
    // Versi 20, flag UTF-8 (0x0800), tanggal DOS tetap 1980-01-01.
    const lokal = tulis(30, (v) => {
      v.setUint32(0, 0x04034B50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
      v.setUint16(10, 0, true); v.setUint16(12, 33, true); v.setUint32(14, crc, true);
      v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, namaB.length, true);
    });
    const dir = tulis(46, (v) => {
      v.setUint32(0, 0x02014B50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true);
      v.setUint16(12, 0, true); v.setUint16(14, 33, true); v.setUint32(16, crc, true);
      v.setUint32(20, data.length, true); v.setUint32(24, data.length, true); v.setUint16(28, namaB.length, true);
      v.setUint32(42, offset, true);
    });
    potongan.push(lokal, namaB, data);
    pusat.push(dir, namaB);
    offset += lokal.length + namaB.length + data.length;
  }
  const ukuranPusat = pusat.reduce((n, p) => n + p.length, 0);
  const akhir = tulis(22, (v) => {
    v.setUint32(0, 0x06054B50, true); v.setUint16(8, berkas.length, true); v.setUint16(10, berkas.length, true);
    v.setUint32(12, ukuranPusat, true); v.setUint32(16, offset, true);
  });
  const semua = [...potongan, ...pusat, akhir];
  const hasil = new Uint8Array(semua.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of semua) { hasil.set(p, pos); pos += p.length; }
  return hasil;
}

export function buatXlsx(baris) {
  const R = "http://schemas.openxmlformats.org/package/2006/relationships";
  const O = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return buatZip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${R}"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${O}"><sheets><sheet name="Laporan" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${R}"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", xmlSheet(baris)],
  ]);
}

export function buatBerkas(format, laporan) {
  const baris = barisLaporan(laporan);
  return format === "xlsx" ? buatXlsx(baris) : buatCsv(baris);
}

// Mengunduh lewat tautan sementara; hanya dipakai di peramban (diganti di test).
export function unduhDiPeramban(dokumen, { nama, isi, mime }) {
  const url = URL.createObjectURL(new Blob([isi], { type: mime }));
  const a = dokumen.createElement("a");
  a.href = url;
  a.download = nama;
  dokumen.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
