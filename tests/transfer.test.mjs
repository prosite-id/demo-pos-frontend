import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import { htmlStokLayar, pasangLayarStok, stateAwal } from "../app/stok.js";
import {
  htmlTransfer, klienTransfer, pesanKirim, pesanTerima, stateTransferAwal, tandaKirim, tidakPasti, validasiKirim,
} from "../app/transfer.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const keluar = {
  id: 1, nomor: "TRF-0512-001", arah: "keluar", cabangLawan: "Toko Cabang B", barcode: "8992761111111", nama: "Aqua 600ml",
  jumlah: 48, status: "dikirim", waktuKirim: "2025-05-12T03:21:00Z",
};
const masuk = {
  id: 2, nomor: "TRF-0512-002", arah: "masuk", cabangLawan: "Toko Cabang B", barcode: "8991002101234", nama: "Indomie <b>Goreng</b>",
  jumlah: 10, status: "dikirim", waktuKirim: "2025-05-12T05:00:00Z",
};
const selesai = {
  id: 3, nomor: "TRF-0510-009", arah: "masuk", cabangLawan: "Toko Cabang B", barcode: "8993675011112", nama: "Minyak Bimoli 2L",
  jumlah: 6, status: "diterima", waktuKirim: "2025-05-10T03:00:00Z", waktuTerima: "2025-05-10T08:00:00Z",
};
const normal = (t) => ({ ...t, id: String(t.id), barcode: String(t.barcode), waktuTerima: t.waktuTerima ?? null });

const stok = [
  { id: "1", barcode: "8991002101234", nama: "Indomie Goreng 85g", stok: 120, stokMin: 50 },
  { id: "4", barcode: "8992761111111", nama: "Aqua 600ml", stok: 240, stokMin: 100 },
  { id: "5", barcode: "8998866200011", nama: "Beras Rojolele 5kg", stok: 4, stokMin: 10 },
];
const tujuan = [{ id: "20", nama: "Toko Cabang B" }, { id: "30", nama: "Toko Cabang C" }];

test("validasiKirim: tujuan, barang, dan jumlah divalidasi terhadap daftar dan stok", () => {
  const konteks = { stok, tujuanTersedia: tujuan };
  assert.deepEqual(validasiKirim({ tujuan: "20", barang: "4", jumlah: "48" }, konteks), {});
  assert.deepEqual(validasiKirim({ tujuan: "20", barang: "4", jumlah: " 240 " }, konteks), {});
  assert.match(validasiKirim({ tujuan: "", barang: "4", jumlah: "1" }, konteks).tujuan, /Pilih cabang tujuan/);
  assert.match(validasiKirim({ tujuan: "99", barang: "4", jumlah: "1" }, konteks).tujuan, /tidak tersedia/);
  assert.match(validasiKirim({ tujuan: "20", barang: "", jumlah: "1" }, konteks).barang, /Pilih barang/);
  assert.match(validasiKirim({ tujuan: "20", barang: "99", jumlah: "1" }, konteks).barang, /tidak ditemukan/);
  assert.match(validasiKirim({ tujuan: "20", barang: "4", jumlah: "" }, konteks).jumlah, /wajib diisi/);
  for (const jumlah of ["0", "-3", "1.5", "1e2", "abc", "٣"]) {
    assert.match(validasiKirim({ tujuan: "20", barang: "4", jumlah }, konteks).jumlah, /bilangan bulat lebih dari 0/, jumlah);
  }
  assert.match(validasiKirim({ tujuan: "20", barang: "5", jumlah: "5" }, konteks).jumlah, /melebihi stok tersedia \(4\)/);
  assert.match(validasiKirim({ tujuan: "20", barang: "4", jumlah: "9999999" }, konteks).jumlah, /maksimal/);
});

test("klien transfer: rute, token, dan transfer dalam perjalanan diurutkan lebih dulu", async () => {
  const f = fetchPalsu(200, [selesai, keluar, masuk]);
  const hasil = await klienTransfer({ token: "tkn", fetchImpl: f, baseUrl: "http://api" }).daftar();
  assert.equal(f.panggilan[0].url, "http://api/api/transfer");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil.map((t) => t.id), ["2", "1", "3"]);
  assert.deepEqual(hasil[2], normal(selesai));

  const g = fetchPalsu(200, [tujuan[1], tujuan[0]]);
  const daftarTujuan = await klienTransfer({ token: "t", fetchImpl: g }).daftarTujuan();
  assert.equal(g.panggilan[0].url, "/api/transfer/tujuan");
  assert.deepEqual(daftarTujuan.map((t) => t.nama), ["Toko Cabang B", "Toko Cabang C"]);
});

test("klien transfer: satu entri tidak valid atau bukan larik menolak seluruh daftar", async () => {
  const rusak = [
    { ...keluar, id: null }, { ...keluar, nomor: " " }, { ...keluar, cabangLawan: "" }, { ...keluar, nama: 5 },
    { ...keluar, barcode: null }, { ...keluar, arah: "samping" }, { ...keluar, status: "batal" },
    { ...keluar, jumlah: 0 }, { ...keluar, jumlah: 1.5 }, { ...keluar, jumlah: "" },
    { ...keluar, waktuKirim: "kemarin" }, { ...selesai, waktuTerima: "besok" }, { ...selesai, waktuTerima: null },
  ];
  for (const entri of rusak) {
    await assert.rejects(klienTransfer({ token: "t", fetchImpl: fetchPalsu(200, [masuk, entri]) }).daftar(), /tidak valid/);
  }
  await assert.rejects(klienTransfer({ token: "t", fetchImpl: fetchPalsu(200, {}) }).daftar(), /tidak valid/);
  await assert.rejects(klienTransfer({ token: "t", fetchImpl: fetchPalsu(200, [{ id: 1, nama: " " }]) }).daftarTujuan(), /tidak valid/);
});

test("klien transfer: kirim dan terima memakai rute, badan, dan memvalidasi respons", async () => {
  const f = fetchPalsu(201, keluar);
  const klien = klienTransfer({ token: "t", fetchImpl: f });
  const hasil = await klien.kirim({ kunci: "k-1", tujuanId: "20", produkId: "4", jumlah: "48" });
  assert.equal(f.panggilan[0].url, "/api/transfer");
  assert.equal(f.panggilan[0].opsi.method, "POST");
  assert.deepEqual(JSON.parse(f.panggilan[0].opsi.body), { kunci: "k-1", tujuanId: "20", produkId: "4", jumlah: 48 });
  assert.equal(hasil.nomor, "TRF-0512-001");

  const g = fetchPalsu(200, masuk);
  await klienTransfer({ token: "t", fetchImpl: g }).terima("a/b");
  assert.equal(g.panggilan[0].url, "/api/transfer/a%2Fb/terima");
  assert.equal(g.panggilan[0].opsi.method, "POST");
  assert.equal(g.panggilan[0].opsi.body, undefined);

  await assert.rejects(klienTransfer({ token: "t", fetchImpl: fetchPalsu(201, { id: 1 }) }).kirim({ kunci: "k", tujuanId: "20", produkId: "4", jumlah: "1" }), /tidak valid/);
  await assert.rejects(klienTransfer({ token: "t", fetchImpl: fetchPalsu(200, {}) }).terima("2"), /tidak valid/);
  await assert.rejects(
    klienTransfer({ token: "t", fetchImpl: fetchPalsu(403, {}) }).kirim({ kunci: "k", tujuanId: "20", produkId: "4", jumlah: "1" }),
    (err) => err instanceof GalatApi && err.status === 403,
  );
});

test("pesan galat: hasil pasti dibedakan dari yang belum pasti", () => {
  assert.equal(tidakPasti(0), true);
  assert.equal(tidakPasti(500), true);
  assert.equal(tidakPasti(200), true);
  assert.equal(tidakPasti(409), false);
  assert.match(pesanKirim(new GalatApi("x", 409)), /Stok tidak cukup/);
  assert.equal(pesanKirim(new GalatApi("Data tidak valid.", 422)), "Data tidak valid.");
  assert.match(pesanKirim(new GalatApi("Tidak dapat terhubung.", 0)), /mungkin sudah tercatat.*tidak akan tercatat dua kali/);
  assert.match(pesanTerima(new GalatApi("x", 409)), /sudah diterima/);
  assert.match(pesanTerima(new GalatApi("x", 404)), /sudah diterima/);
  assert.match(pesanTerima(new GalatApi("Gagal.", 502)), /Periksa daftar transfer/);
  assert.equal(pesanTerima(new GalatApi("Tidak berhak.", 403)), "Tidak berhak.");
  assert.notEqual(tandaKirim({ tujuan: "20", barang: "4", jumlah: "48" }), tandaKirim({ tujuan: "20", barang: "4", jumlah: "49" }));
  assert.equal(tandaKirim({ tujuan: "20", barang: "4", jumlah: " 48 " }), tandaKirim({ tujuan: "20", barang: "4", jumlah: "48" }));
});

const dasar = (ubah = {}) => ({
  ...stateAwal({ cabang: "Toko A", transferAktif: true }), tab: "transfer", stok, ...ubah,
});
const termuat = (daftar, ubah = {}) => dasar({ transfer: { ...stateTransferAwal(), daftar: daftar.map(normal), tujuan, ...ubah } });

test("htmlTransfer: memuat, belum dimuat, dan formulir dengan tabel transfer", () => {
  assert.match(htmlStokLayar(dasar({ sibuk: true })), /Memuat transfer stok/);
  assert.match(htmlStokLayar(dasar()), /Transfer stok belum dimuat/);
  assert.match(htmlStokLayar(dasar()), /data-aksi="transfer-muat"/);
  assert.match(htmlStokLayar(dasar()), /data-tab="transfer" aria-selected="true"/);

  const html = htmlStokLayar(termuat([keluar, masuk, selesai]));
  assert.match(html, /Kirim Transfer Stok dari Toko A/);
  assert.match(html, /<option value="20">Toko Cabang B<\/option>/);
  assert.match(html, /<option value="4">Aqua 600ml \(stok 240\)<\/option>/);
  assert.match(html, /1 transfer ke Toko A perlu dikonfirmasi saat barang tiba: TRF-0512-002/);
  assert.match(html, /<td data-label="Cabang">Ke Toko Cabang B<\/td>/);
  assert.match(html, /<td data-label="Cabang">Dari Toko Cabang B<\/td>/);
  assert.match(html, /Diterima 10\/05\/2025 15:00/);
  assert.match(html, /Dalam perjalanan/);
  assert.match(html, /&lt;b&gt;Goreng&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Goreng<\/b>/);
  // Tombol Terima hanya untuk transfer masuk yang masih dalam perjalanan.
  assert.equal(html.match(/data-aksi="transfer-terima"/g).length, 1);
  assert.match(html, /data-aksi="transfer-terima" data-id="2"/);
});

test("htmlTransfer: isian dipertahankan, galat tampil, tanpa transfer atau tujuan", () => {
  const html = htmlStokLayar(termuat([], {
    form: { tujuan: "30", barang: "5", jumlah: "<9>" }, galatForm: { jumlah: "Jumlah melebihi stok tersedia (4)." },
  }));
  assert.match(html, /<option value="30" selected>/);
  assert.match(html, /<option value="5" selected>/);
  assert.match(html, /value="&lt;9&gt;"/);
  assert.match(html, /Jumlah melebihi stok tersedia \(4\)\./);
  assert.match(html, /Belum ada transfer stok/);
  assert.doesNotMatch(html, /perlu dikonfirmasi/);

  const kosong = htmlStokLayar(termuat([], { tujuan: [] }));
  assert.match(kosong, /Tidak ada cabang tujuan lain yang aktif/);
  assert.match(kosong, /<button type="submit" class="btn primary" disabled>Kirim<\/button>/);
});

test("tab Transfer Stok hanya ada bila klien transfer diberikan", () => {
  assert.doesNotMatch(htmlStokLayar(stateAwal()), /Transfer Stok/);
  assert.match(htmlStokLayar(stateAwal({ transferAktif: true })), /data-tab="transfer"/);
  // Tab transfer tanpa klien jatuh kembali ke tab stok.
  assert.match(htmlStokLayar({ ...stateAwal(), tab: "transfer", stok: [] }), /Belum ada data stok/);
  assert.match(htmlTransfer(dasar({ sibuk: true })), /disabled/);
});

// DOM minimal: hanya yang dipakai layar stok.
function layarPalsu({ klien, klienTransfer: kt, konfirmasi = () => true, sesiBerakhir = () => {} }) {
  const pendengar = {};
  const kolom = {
    "#transfer-tujuan": { value: "" },
    "#transfer-barang": { value: "" },
    "#transfer-jumlah": { value: "" },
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
  pasangLayarStok({
    wadah, klien, klienTransfer: kt, profil: { cabang: "Toko A" }, sekarang: () => Date.parse("2025-05-12T03:00:00Z"), saatSesiBerakhir: sesiBerakhir, konfirmasi,
  });
  const klikTab = (id) => pendengar.click({ target: { closest: (s) => (s === "button[data-tab]" ? { dataset: { tab: id } } : null) } });
  const klikAksi = (aksi, id) => pendengar.click({ target: { closest: (s) => (s === "button[data-aksi]" ? { dataset: { aksi, id } } : null) } });
  const kirim = () => pendengar.submit({ preventDefault() {}, target: { id: "form-transfer" } });
  const isi = ({ tujuan: t, barang, jumlah }) => {
    kolom["#transfer-tujuan"].value = t;
    kolom["#transfer-barang"].value = barang;
    kolom["#transfer-jumlah"].value = jumlah;
  };
  return { akar, kolom, klikTab, klikAksi, kirim, isi };
}

const giliran = () => new Promise((r) => setImmediate(r));

// Klien palsu dengan stok yang berubah mengikuti transfer.
function klienPalsu({ kirim, terima } = {}) {
  const log = { kirim: [], terima: [], muat: 0 };
  let daftar = [normal(masuk)];
  const klien = { daftarStok: async () => stok, daftarMutasi: async () => [] };
  const kt = {
    daftar: async () => { log.muat += 1; return daftar; },
    daftarTujuan: async () => tujuan,
    kirim: async (arg) => {
      log.kirim.push(arg);
      if (kirim) return kirim(arg, log.kirim.length);
      return normal(keluar);
    },
    terima: async (id) => {
      log.terima.push(id);
      if (terima) return terima(id);
      daftar = [{ ...normal(masuk), status: "diterima", waktuTerima: "2025-05-12T08:00:00Z" }];
      return daftar[0];
    },
  };
  return { klien, kt, log, setDaftar: (d) => { daftar = d; } };
}

test("layar: transfer dimuat saat tab dibuka pertama kali, bersama stok", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt });
  await giliran();
  assert.equal(p.log.muat, 0);
  l.klikTab("transfer");
  await giliran();
  assert.equal(p.log.muat, 1);
  assert.match(l.akar.innerHTML, /Kirim Transfer Stok dari Toko A/);
  assert.match(l.akar.innerHTML, /TRF-0512-002/);
  l.klikTab("stok");
  l.klikTab("transfer");
  await giliran();
  assert.equal(p.log.muat, 1);
});

test("layar: kirim divalidasi, dikonfirmasi, lalu mereset isian dan memuat ulang", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();
  l.klikTab("transfer");
  await giliran();

  l.isi({ tujuan: "20", barang: "5", jumlah: "50" });
  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 0);
  assert.match(l.akar.innerHTML, /melebihi stok tersedia \(4\)/);

  l.isi({ tujuan: "20", barang: "4", jumlah: " 48 " });
  l.kirim();
  await giliran();
  assert.equal(pertanyaan.length, 1);
  assert.match(pertanyaan[0], /Kirim 48 Aqua 600ml ke Toko Cabang B\? Stok Toko A langsung berkurang/);
  assert.equal(p.log.kirim.length, 0, "ditolak di konfirmasi");

  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 1);
  assert.deepEqual({ ...p.log.kirim[0], kunci: "x" }, { kunci: "x", tujuanId: "20", produkId: "4", jumlah: "48" });
  assert.match(l.akar.innerHTML, /Transfer TRF-0512-001 dikirim ke Toko Cabang B\./);
  assert.equal(p.log.muat, 2);
  assert.equal(l.kolom["#transfer-barang"].value, "");
  assert.equal(l.kolom["#transfer-jumlah"].value, "");
  assert.equal(l.kolom["#transfer-tujuan"].value, "20");
});

test("layar: hasil kirim belum pasti memakai kunci yang sama dan menolak isian yang berubah", async () => {
  const p = klienPalsu({
    kirim: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
      return normal(keluar);
    },
  });
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt });
  await giliran();
  l.klikTab("transfer");
  await giliran();

  l.isi({ tujuan: "20", barang: "4", jumlah: "48" });
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /mungkin sudah tercatat/);
  assert.equal(p.log.muat, 2, "daftar dimuat ulang setelah galat");

  l.isi({ tujuan: "20", barang: "4", jumlah: "49" });
  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 1);
  assert.match(l.akar.innerHTML, /Pengiriman sebelumnya belum dipastikan/);

  l.isi({ tujuan: "20", barang: "4", jumlah: "48" });
  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 2);
  assert.equal(p.log.kirim[1].kunci, p.log.kirim[0].kunci);
  assert.match(l.akar.innerHTML, /dikirim ke Toko Cabang B/);

  // Setelah berhasil, pengiriman berikutnya memakai kunci baru.
  l.isi({ tujuan: "20", barang: "4", jumlah: "1" });
  l.kirim();
  await giliran();
  assert.notEqual(p.log.kirim[2].kunci, p.log.kirim[0].kunci);
});

test("layar: penolakan pasti (409) membuat kunci baru; Muat Ulang melepas kunci yang belum pasti", async () => {
  const p = klienPalsu({
    kirim: (arg, ke) => {
      if (ke === 1) throw new GalatApi("Data bentrok.", 409);
      if (ke === 2) throw new GalatApi("Server error.", 500);
      return normal(keluar);
    },
  });
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt });
  await giliran();
  l.klikTab("transfer");
  await giliran();

  l.isi({ tujuan: "20", barang: "4", jumlah: "48" });
  l.kirim();
  await giliran();
  assert.match(l.akar.innerHTML, /Stok tidak cukup atau data sudah berubah/);
  l.kirim();
  await giliran();
  assert.notEqual(p.log.kirim[1].kunci, p.log.kirim[0].kunci);

  l.isi({ tujuan: "20", barang: "4", jumlah: "10" });
  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 2, "isian berbeda diblokir sampai dipastikan");
  l.klikAksi("transfer-muat");
  await giliran();
  l.kirim();
  await giliran();
  assert.equal(p.log.kirim.length, 3);
  assert.notEqual(p.log.kirim[2].kunci, p.log.kirim[1].kunci);
});

test("layar: terima transfer masuk dikonfirmasi, memuat ulang, dan hanya untuk transfer yang menunggu", async () => {
  const p = klienPalsu();
  const pertanyaan = [];
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt, konfirmasi: (t) => { pertanyaan.push(t); return pertanyaan.length > 1; } });
  await giliran();
  l.klikTab("transfer");
  await giliran();

  l.klikAksi("transfer-terima", "999");
  assert.equal(pertanyaan.length, 0, "id tidak dikenal diabaikan");
  l.klikAksi("transfer-terima", "2");
  await giliran();
  assert.match(pertanyaan[0], /Terima 10 Indomie <b>Goreng<\/b> dari Toko Cabang B\? Stok Toko A bertambah/);
  assert.equal(p.log.terima.length, 0);

  l.klikAksi("transfer-terima", "2");
  await giliran();
  assert.deepEqual(p.log.terima, ["2"]);
  assert.match(l.akar.innerHTML, /Transfer TRF-0512-002 diterima\./);
  assert.doesNotMatch(l.akar.innerHTML, /data-aksi="transfer-terima"/);

  l.klikAksi("transfer-terima", "2");
  await giliran();
  assert.equal(p.log.terima.length, 1, "sudah diterima tidak dikirim lagi");
});

test("layar: galat terima ditampilkan setelah daftar dimuat ulang; 401 mengakhiri sesi", async () => {
  const p = klienPalsu({ terima: () => { throw new GalatApi("Data bentrok.", 409); } });
  let sesiBerakhir = 0;
  const l = layarPalsu({ klien: p.klien, klienTransfer: p.kt, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  l.klikTab("transfer");
  await giliran();
  l.klikAksi("transfer-terima", "2");
  await giliran();
  assert.match(l.akar.innerHTML, /sudah diterima\. Daftar dimuat ulang/);
  assert.equal(p.log.muat, 2);
  assert.equal(sesiBerakhir, 0);

  const q = klienPalsu({ terima: () => { throw new GalatApi("Sesi berakhir.", 401); } });
  const m = layarPalsu({ klien: q.klien, klienTransfer: q.kt, sesiBerakhir: () => { sesiBerakhir += 1; } });
  await giliran();
  m.klikTab("transfer");
  await giliran();
  m.klikAksi("transfer-terima", "2");
  await giliran();
  assert.equal(sesiBerakhir, 1);
  assert.equal(q.log.muat, 1, "401 tidak memuat ulang");
});

test("layar: tanpa klien transfer, tab dan aksi transfer diabaikan", async () => {
  const p = klienPalsu();
  const l = layarPalsu({ klien: p.klien });
  await giliran();
  l.klikTab("transfer");
  l.klikAksi("transfer-terima", "2");
  l.klikAksi("transfer-muat");
  await giliran();
  assert.match(l.akar.innerHTML, /data-tab="stok" aria-selected="true"/);
  assert.equal(p.log.muat, 0);
});
