import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PERAN, menuUntukPeran } from "../app/auth.js";

const dokumen = readFileSync("docs/uat-pelatihan.md", "utf8");
const AWALAN = { kasir: "K", kepala_toko: "H", owner: "O" };

function bagian(judul) {
  const mulai = dokumen.indexOf(`## ${judul}`);
  assert.notEqual(mulai, -1, `bagian "${judul}" tidak ada`);
  const akhir = dokumen.indexOf("\n## ", mulai + 1);
  return dokumen.slice(mulai, akhir === -1 ? undefined : akhir);
}

function nomorSkenario(teks, awalan) {
  return [...teks.matchAll(new RegExp(`^\\| (${awalan}-\\d+) \\|`, "gm"))].map((m) => Number(m[1].split("-")[1]));
}

for (const [peran, nama] of Object.entries(PERAN)) {
  test(`UAT ${nama}: menyebut semua menu perannya dan skenario berurutan`, () => {
    const isi = bagian(`Skenario ${nama}`);
    for (const layar of menuUntukPeran(peran)) {
      assert.ok(isi.includes(layar.judul), `menu "${layar.judul}" tidak disebut di skenario ${nama}`);
    }
    const nomor = nomorSkenario(isi, AWALAN[peran]);
    assert.ok(nomor.length > 0, "skenario kosong");
    assert.deepEqual(nomor, nomor.map((_, i) => i + 1), "nomor skenario harus berurutan dari 1");
  });
}

test("rencana pelatihan merujuk skenario yang ada", () => {
  const latihan = bagian("Rencana pelatihan");
  for (const [peran, nama] of Object.entries(PERAN)) {
    const jumlah = nomorSkenario(bagian(`Skenario ${nama}`), AWALAN[peran]).length;
    const rujukan = [...latihan.matchAll(new RegExp(`${AWALAN[peran]}-1 s\\.d\\. ${AWALAN[peran]}-(\\d+)`, "g"))];
    assert.equal(rujukan.length, 1, `rencana pelatihan harus merujuk rentang skenario ${nama}`);
    assert.ok(Number(rujukan[0][1]) <= jumlah, `rujukan ${AWALAN[peran]}-${rujukan[0][1]} melebihi skenario ${nama}`);
  }
});

test("panduan memuat batas fase 1 dan lembar persetujuan untuk tiap peran", () => {
  assert.match(bagian("Persiapan"), /marketplace/);
  assert.match(bagian("Persiapan"), /e-Faktur/);
  assert.match(bagian("Persiapan"), /EDC/);
  const lembar = bagian("Lembar persetujuan UAT");
  for (const nama of Object.values(PERAN)) assert.ok(lembar.includes(`| ${nama} |`), `lembar tanpa baris ${nama}`);
});
