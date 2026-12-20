import assert from "node:assert/strict";
import test from "node:test";
import { GalatApi } from "../app/cabang.js";
import {
  formatWaktu, htmlShift, klienShift, stateAwal, validasiBuka, validasiTutup,
} from "../app/shift.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

const buka = {
  id: 7, kasir: "Rina", terminal: "Kasir 1", dibukaPada: "2025-05-12T01:00:00Z", modalAwal: 200000, jumlahTransaksi: 37, ditahan: 2,
};

test("validasiBuka dan validasiTutup: wajib, angka bulat >= 0, ada batas atas", () => {
  assert.deepEqual(validasiBuka({ modalAwal: "0" }), {});
  assert.deepEqual(validasiBuka({ modalAwal: " 200000 " }), {});
  assert.match(validasiBuka({ modalAwal: "" }).modalAwal, /wajib/);
  for (const v of ["abc", "-1", "1.5", "2.000", "1,5", "1e3"]) assert.match(validasiBuka({ modalAwal: v }).modalAwal, /angka bulat/, v);
  assert.match(validasiBuka({ modalAwal: "100000001" }).modalAwal, /maksimal/);
  assert.deepEqual(validasiTutup({ kasAkhir: "1500000" }), {});
  assert.match(validasiTutup({ kasAkhir: " " }).kasAkhir, /Kas akhir wajib/);
  assert.match(validasiTutup({ kasAkhir: "-5" }).kasAkhir, /angka bulat/);
});

test("formatWaktu: WIB, format Indonesia, dan nilai tidak valid", () => {
  assert.equal(formatWaktu("2025-05-12T01:00:00Z"), "12 Mei 2025, 08:00 WIB");
  assert.equal(formatWaktu("2025-12-31T20:05:00Z"), "1 Januari 2026, 03:05 WIB");
  assert.equal(formatWaktu("bukan tanggal"), "–");
  assert.equal(formatWaktu(undefined), "–");
});

test("klien: shiftAktif memetakan data dan 404 berarti tidak ada shift", async () => {
  const f = fetchPalsu(200, { ...buka, modalAwal: "200000" });
  const hasil = await klienShift({ token: "tkn", fetchImpl: f }).shiftAktif();
  assert.equal(f.panggilan[0].url, "/api/shift/aktif");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, {
    id: "7", kasir: "Rina", terminal: "Kasir 1", dibukaPada: "2025-05-12T01:00:00Z", modalAwal: 200000, jumlahTransaksi: 37, ditahan: 2,
    ditutupPada: null, kasAkhir: null, kasDiharapkan: null, selisih: null,
  });
  assert.equal(await klienShift({ token: "t", fetchImpl: fetchPalsu(404, {}) }).shiftAktif(), null);
  assert.equal(await klienShift({ token: "t", fetchImpl: fetchPalsu(200, { ...buka, ditutupPada: "2025-05-12T10:00:00Z" }) }).shiftAktif(), null);
  await assert.rejects(klienShift({ token: "t", fetchImpl: fetchPalsu(500, {}) }).shiftAktif(), /Permintaan gagal/);
  await assert.rejects(klienShift({ token: "t", fetchImpl: fetchPalsu(401, {}) }).shiftAktif(), (e) => e instanceof GalatApi && e.status === 401);
});

test("klien: buka dan tutup memakai rute dan body yang benar", async () => {
  const f = fetchPalsu(200, { ...buka, ditutupPada: "2025-05-12T10:00:00Z", kasAkhir: 1500000, kasDiharapkan: 1510000, selisih: -10000 });
  const k = klienShift({ token: "t", fetchImpl: f, baseUrl: "http://api" });
  await k.bukaShift({ terminal: "Kasir 1", modalAwal: "200000" });
  const tutup = await k.tutupShift("a/b", { kasAkhir: "1500000" });
  const [a, b] = f.panggilan;
  assert.equal(a.url, "http://api/api/shift/buka");
  assert.equal(a.opsi.method, "POST");
  assert.deepEqual(JSON.parse(a.opsi.body), { terminal: "Kasir 1", modalAwal: 200000 });
  assert.equal(b.url, "http://api/api/shift/a%2Fb/tutup");
  assert.deepEqual(JSON.parse(b.opsi.body), { kasAkhir: 1500000 });
  assert.equal(tutup.selisih, -10000);
  assert.equal(tutup.kasDiharapkan, 1510000);
});

test("klien: galat 403/409/422, jaringan, dan respons tidak valid", async () => {
  const k = (fetchImpl) => klienShift({ token: "t", fetchImpl });
  const data = { terminal: "Kasir 1", modalAwal: "0" };
  await assert.rejects(k(fetchPalsu(403, {})).bukaShift(data), /hak akses/);
  await assert.rejects(k(fetchPalsu(409, {})).bukaShift(data), (e) => e.status === 409 && /bentrok/.test(e.message));
  await assert.rejects(k(fetchPalsu(422, {})).tutupShift("1", { kasAkhir: "1" }), /tidak valid/);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).bukaShift(data), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { id: 1 })).bukaShift(data), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, { ...buka, modalAwal: -1 })).bukaShift(data), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, { ...buka, dibukaPada: "x" })).bukaShift(data), /tidak valid/);
});

test("htmlShift: memuat, formulir buka shift, dan galat ter-escape", () => {
  assert.match(htmlShift(stateAwal("Kasir 1")), /Memuat status shift/);

  const state = { ...stateAwal("Kasir 1"), shift: null, galat: "Gagal <x>" };
  state.form.buka.galat = { modalAwal: "Modal awal kas wajib diisi." };
  state.form.buka.nilai.modalAwal = '"5"';
  const html = htmlShift(state);
  assert.match(html, /id="form-shift-buka"/);
  assert.doesNotMatch(html, /form-shift-tutup/);
  assert.match(html, /Gagal &lt;x&gt;/);
  assert.match(html, /Modal awal kas wajib diisi\./);
  assert.match(html, /value="&quot;5&quot;"/);
  assert.doesNotMatch(html, /Shift Ditutup/);
  // Id kolom tidak boleh bentrok dengan formulir login (#username, #password, #cabang, #terminal).
  assert.doesNotMatch(html, /id="(username|password|cabang|terminal)"/);
});

test("htmlShift: shift terbuka menampilkan ringkasan dan formulir tutup", () => {
  const shift = { ...buka, id: "7", kasir: "<i>Rina</i>", ditutupPada: null, kasAkhir: null, kasDiharapkan: null, selisih: null };
  const html = htmlShift({ ...stateAwal("Kasir 1"), shift });
  assert.match(html, /id="form-shift-tutup"/);
  assert.doesNotMatch(html, /form-shift-buka/);
  assert.doesNotMatch(html, /<i>Rina/);
  assert.match(html, /&lt;i&gt;Rina&lt;\/i&gt; – Kasir 1/);
  assert.match(html, /12 Mei 2025, 08:00 WIB/);
  assert.match(html, /Rp200\.000/);
  assert.match(html, /2 transaksi masih ditahan/);
  assert.doesNotMatch(htmlShift({ ...stateAwal(), shift: { ...shift, ditahan: 0 } }), /masih ditahan/);
});

test("htmlShift: setelah tutup menampilkan ringkasan kas dan selisih", () => {
  const ditutup = {
    ...buka, id: "7", ditutupPada: "2025-05-12T10:00:00Z", kasAkhir: 1500000, kasDiharapkan: 1510000, selisih: -10000,
  };
  const html = htmlShift({ ...stateAwal(), shift: null, ditutup });
  assert.match(html, /Shift Ditutup/);
  assert.match(html, /ditutup 12 Mei 2025, 17:00 WIB/);
  assert.match(html, /Rp1\.500\.000/);
  assert.match(html, /Rp1\.510\.000/);
  assert.match(html, /-Rp10\.000/);
  assert.match(html, /Selisih \(kurang\)/);
  assert.match(html, /id="form-shift-buka"/);

  const tanpaSelisih = htmlShift({ ...stateAwal(), shift: null, ditutup: { ...ditutup, kasDiharapkan: null, selisih: null } });
  assert.doesNotMatch(tanpaSelisih, /Selisih|Kas seharusnya/);
});

test("htmlShift: tombol dinonaktifkan saat sibuk", () => {
  assert.match(htmlShift({ ...stateAwal(), shift: null, sibuk: true }), /<button type="submit" class="btn primary" disabled>Buka Shift/);
});
