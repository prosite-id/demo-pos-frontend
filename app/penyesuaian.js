import { buatKunci } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, kolom, panel, peringatan, tabel, tombol } from "./komponen.js";
import { formatTanggalJam } from "./struk.js";
import { tidakPasti } from "./transfer.js";

export const MAKS_JUMLAH = 999999;
export const MAKS_CATATAN = 200;

const POLA_ANGKA = /^\d+$/;
const bulat = (v) => ((typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isInteger(Number(v)) ? Number(v) : null);
const tanggalValid = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));
const tandaJumlah = (n) => (n > 0 ? `+${n}` : String(n));

const galatJumlah = (nilai, { min, label }) => {
  const n = String(nilai ?? "").trim();
  if (!n) return `${label} wajib diisi.`;
  if (!POLA_ANGKA.test(n) || Number(n) < min) return `${label} harus bilangan bulat ${min === 0 ? "0 atau lebih" : "lebih dari 0"}.`;
  if (Number(n) > MAKS_JUMLAH) return `${label} maksimal ${MAKS_JUMLAH}.`;
  return "";
};

const galatCatatan = (nilai, label) => (String(nilai ?? "").trim().length > MAKS_CATATAN ? `${label} maksimal ${MAKS_CATATAN} karakter.` : "");

// --- Stok masuk ---------------------------------------------------------------------------

export function validasiMasuk({ barang, jumlah, keterangan }, { stok = [] } = {}) {
  const galat = {};
  if (!String(barang ?? "").trim()) galat.barang = "Pilih barang yang masuk.";
  else if (!stok.some((s) => s.id === barang)) galat.barang = "Barang tidak ditemukan di stok cabang ini.";
  const gJumlah = galatJumlah(jumlah, { min: 1, label: "Jumlah" });
  if (gJumlah) galat.jumlah = gJumlah;
  const gKet = galatCatatan(keterangan, "Keterangan");
  if (gKet) galat.keterangan = gKet;
  return galat;
}

// Penanda isi pencatatan: percobaan ulang memakai `kunci` yang sama hanya bila isinya tidak berubah.
export const tandaMasuk = ({ barang, jumlah, keterangan }) => JSON.stringify([barang, String(jumlah).trim(), String(keterangan ?? "").trim()]);

export function pesanMasuk(err) {
  if (err.status === 404 || err.status === 409) return "Barang tidak ditemukan atau data sudah berubah. Stok dimuat ulang.";
  if (tidakPasti(err.status)) {
    return `${err.message} Stok masuk mungkin sudah tercatat: periksa Riwayat Mutasi, atau tekan Catat Stok Masuk lagi dengan data yang sama (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

function normalisasiMasuk(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string") return null;
  const jumlah = bulat(item.jumlah);
  const stokSetelah = bulat(item.stokSetelah);
  if (jumlah === null || jumlah < 1 || stokSetelah === null) return null;
  return { id: String(item.id), nama: item.nama, jumlah, stokSetelah };
}

// --- Stok opname --------------------------------------------------------------------------

// Hanya baris yang stok fisiknya diisi yang dihitung; baris kosong dilewati. `fisik` = {[idBarang]: teks}.
export function validasiOpname({ fisik = {}, catatan = "" }, { stok = [] } = {}) {
  const galat = {};
  const baris = {};
  let terisi = 0;
  for (const s of stok) {
    if (String(fisik[s.id] ?? "").trim() === "") continue;
    terisi += 1;
    const g = galatJumlah(fisik[s.id], { min: 0, label: "Stok fisik" });
    if (g) baris[s.id] = g;
  }
  if (Object.keys(baris).length) galat.fisik = baris;
  else if (!terisi) galat.umum = "Isi stok fisik sedikitnya satu barang.";
  const gCatatan = galatCatatan(catatan, "Catatan");
  if (gCatatan) galat.catatan = gCatatan;
  return galat;
}

export function itemOpname(fisik, stok) {
  return stok
    .filter((s) => String(fisik[s.id] ?? "").trim() !== "")
    .map((s) => ({ produkId: s.id, stokFisik: Number(String(fisik[s.id]).trim()) }));
}

export const tandaOpname = (item, catatan) => JSON.stringify([item.map((i) => [i.produkId, i.stokFisik]), String(catatan ?? "").trim()]);

export function pesanOpname(err) {
  if (err.status === 404 || err.status === 409) return "Data sudah berubah saat opname dicatat. Stok dimuat ulang; periksa stok sistem lalu hitung ulang bila perlu.";
  if (tidakPasti(err.status)) {
    return `${err.message} Opname mungkin sudah tercatat: periksa Riwayat Mutasi, atau tekan Catat Opname lagi dengan data yang sama (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

function normalisasiBarisOpname(item) {
  if (!item || item.produkId === undefined || item.produkId === null || typeof item.nama !== "string") return null;
  if (item.barcode === undefined || item.barcode === null) return null;
  const stokSistem = bulat(item.stokSistem);
  const stokFisik = bulat(item.stokFisik);
  const selisih = bulat(item.selisih);
  if (stokSistem === null || stokFisik === null || selisih === null || stokFisik < 0) return null;
  if (selisih !== stokFisik - stokSistem) return null;
  return { produkId: String(item.produkId), barcode: String(item.barcode), nama: item.nama, stokSistem, stokFisik, selisih };
}

function normalisasiOpname(data) {
  if (!data || data.id === undefined || data.id === null || !tanggalValid(data.waktu)) return null;
  if (!Array.isArray(data.item) || !data.item.length) return null;
  const item = data.item.map(normalisasiBarisOpname);
  if (item.some((i) => !i)) return null;
  return { id: String(data.id), waktu: data.waktu, item };
}

// Kontrak API (dikerjakan task backend); hanya Kepala Toko yang boleh memakainya, dan server yang
// menegakkan hak akses serta cakupan cabang (selalu cabang sesi). Semua permintaan membawa
// `Authorization: Bearer <token>`. Permintaan dengan `kunci` yang sama mengembalikan hasil yang sama
// dan tidak mencatat dua kali; isian tidak valid -> 422; barang tidak ada/data berubah -> 404/409.
//   POST /api/stok/masuk  {kunci, produkId, jumlah, keterangan?} -> 201 {id, nama, jumlah, stokSetelah}
//        Stok bertambah `jumlah` (mutasi `masuk`, dengan keterangan).
//   POST /api/stok/opname {kunci, item: [{produkId, stokFisik}], catatan?}
//        -> 201 {id, waktu (ISO), item: [{produkId, barcode, nama, stokSistem, stokFisik, selisih}]}
//        Server membandingkan `stokFisik` dengan stok sistem saat itu, menghitung `selisih` (= stokFisik - stokSistem),
//        menyesuaikan stok ke stok fisik, dan mencatat selisih tiap barang sebagai mutasi `opname`.
// Respons yang tidak sesuai (mis. `selisih` tidak sama dengan stokFisik - stokSistem) ditolak sebagai "Respons server tidak valid".
export function klienPenyesuaian({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const tidakValid = () => new GalatApi("Respons server tidak valid.", 200);

  return {
    async catatMasuk({ kunci, produkId, jumlah, keterangan = "" }) {
      const badan = { kunci, produkId, jumlah: Number(jumlah) };
      if (String(keterangan).trim()) badan.keterangan = String(keterangan).trim();
      const hasil = normalisasiMasuk(await panggil("POST", "/api/stok/masuk", badan));
      if (!hasil) throw tidakValid();
      return hasil;
    },
    async catatOpname({ kunci, item, catatan = "" }) {
      const badan = { kunci, item };
      if (String(catatan).trim()) badan.catatan = String(catatan).trim();
      const hasil = normalisasiOpname(await panggil("POST", "/api/stok/opname", badan));
      if (!hasil) throw tidakValid();
      return hasil;
    },
  };
}

export const stateMasukAwal = () => ({ form: { barang: "", jumlah: "", keterangan: "" }, galatForm: {}, kunci: buatKunci(), tanda: "" });
export const stateOpnameAwal = () => ({ fisik: {}, catatan: "", galatForm: {}, hasil: null, kunci: buatKunci(), tanda: "" });

// Id isian stok fisik per barang; id dari server bisa berisi karakter apa saja, jadi dicari lewat atribut.
// Kutip dan backslash di-escape dengan backslash, karakter kontrol (mis. baris baru) dengan kode heksadesimal.
export const idFisik = (idBarang) => `opname-fisik-${idBarang}`;
export const pilihId = (id) => `[id="${String(id).replace(/["\\\u0000-\u001f\u007f]/g, (c) => (c === '"' || c === "\\" ? `\\${c}` : `\\${c.charCodeAt(0).toString(16)} `))}"]`;

const mulaiMuat = (teks, sibuk, aksi) => panel({ isi: peringatan({ teks: sibuk ? teks.memuat : teks.belum }) })
  + `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi }, disabled: sibuk })}</div>`;

// state: state layar stok (`stok`, `cabang`, `sibuk`) dengan `masuk` = stateMasukAwal().
// Id kolom tidak boleh bentrok dengan formulir login, filter mutasi, maupun transfer.
export function htmlMasuk({ masuk, stok, cabang, sibuk }) {
  if (!stok) return mulaiMuat({ memuat: "Memuat stok…", belum: "Stok belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }, sibuk, "masuk-muat");
  const { form, galatForm = {} } = masuk;
  const opsiBarang = [{ nilai: "", teks: "Pilih barang" }, ...stok.map((s) => ({ nilai: s.id, teks: `${s.nama} (stok ${s.stok})` }))];
  const tanpaBarang = stok.length ? "" : peringatan({ teks: "Belum ada barang di cabang ini." });
  const formulir = panel({
    judul: cabang ? `Catat Stok Masuk ke ${cabang}` : "Catat Stok Masuk",
    isi: `${tanpaBarang}<form id="form-masuk" novalidate><div class="fields">${
      kolom({ id: "masuk-barang", label: "Barang", opsi: opsiBarang, nilai: form.barang, galat: galatForm.barang })
    }${
      kolom({ id: "masuk-jumlah", label: "Jumlah masuk", nilai: form.jumlah, galat: galatForm.jumlah })
    }${
      kolom({ id: "masuk-keterangan", label: "Keterangan (opsional, mis. no. surat jalan)", nilai: form.keterangan, galat: galatForm.keterangan, lebar: true })
    }</div><div class="actions">${tombol({ teks: "Catat Stok Masuk", varian: "primary", tipe: "submit", disabled: sibuk || !stok.length })}</div></form>`,
  });
  return formulir + `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "masuk-muat" }, disabled: sibuk })}</div>`;
}

function tabelHasilOpname(hasil) {
  return tabel({
    kolom: [
      { kunci: "barcode", judul: "Barcode" }, { kunci: "nama", judul: "Barang" }, { kunci: "stokSistem", judul: "Stok Sistem" },
      { kunci: "stokFisik", judul: "Stok Fisik" }, { kunci: "selisih", judul: "Selisih" },
    ],
    baris: hasil.item.map((i) => ({ ...i, selisih: tandaJumlah(i.selisih) })),
  });
}

function panelHasilOpname(hasil) {
  const berselisih = hasil.item.filter((i) => i.selisih !== 0);
  const total = hasil.item.reduce((jumlah, i) => jumlah + i.selisih, 0);
  return deretanStat([
    { nilai: hasil.item.length, label: "Barang dihitung" },
    { nilai: berselisih.length, label: "Barang berselisih" },
    { nilai: tandaJumlah(total), label: "Total selisih" },
  ]) + panel({ judul: `Hasil Opname Terakhir · ${formatTanggalJam(hasil.waktu)}`, isi: tabelHasilOpname(hasil) });
}

function tabelIsianOpname(stok, { fisik, galatForm = {} }, sibuk) {
  const judul = ["Barcode", "Barang", "Stok Sistem", "Stok Fisik"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const galatBaris = galatForm.fisik ?? {};
  const isi = stok.length
    ? stok.map((s) => {
      const id = idFisik(s.id);
      const input = `<input id="${esc(id)}" name="${esc(id)}" type="text" inputmode="numeric" value="${esc(fisik[s.id] ?? "")}" aria-label="${esc(`Stok fisik ${s.nama}`)}" aria-describedby="galat-${esc(id)}"${sibuk ? " disabled" : ""}>`
        + `<span class="galat" id="galat-${esc(id)}" role="alert">${esc(galatBaris[s.id] ?? "")}</span>`;
      const sel = [esc(s.barcode), esc(s.nama), esc(s.stok), input];
      return `<tr>${sel.map((c, i) => `<td data-label="${esc(judul[i])}">${c}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada barang di cabang ini.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

// state: state layar stok (`stok`, `cabang`, `sibuk`) dengan `opname` = stateOpnameAwal().
export function htmlOpname({ opname, stok, cabang, sibuk }) {
  if (!stok) return mulaiMuat({ memuat: "Memuat stok…", belum: "Stok belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }, sibuk, "opname-muat");
  const { galatForm = {}, hasil } = opname;
  const blok = [];
  if (galatForm.umum) blok.push(peringatan({ judul: "Opname belum bisa dicatat", teks: galatForm.umum }));
  blok.push(panel({
    judul: cabang ? `Stok Opname ${cabang}` : "Stok Opname",
    isi: `${peringatan({
      teks: "Isi stok fisik hasil hitungan; baris yang dikosongkan tidak dihitung. Setelah dicatat, stok sistem disesuaikan ke stok fisik dan selisihnya tersimpan di Riwayat Mutasi sebagai Opname.",
    })}<form id="form-opname" novalidate>${tabelIsianOpname(stok, opname, sibuk)}<div class="fields">${
      kolom({ id: "opname-catatan", label: "Catatan opname (opsional)", nilai: opname.catatan, galat: galatForm.catatan, lebar: true })
    }</div><div class="actions">${tombol({ teks: "Catat Opname", varian: "primary", tipe: "submit", disabled: sibuk || !stok.length })}</div></form>`,
  }));
  if (hasil) blok.push(panelHasilOpname(hasil));
  blok.push(`<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "opname-muat" }, disabled: sibuk })}</div>`);
  return blok.join("");
}
