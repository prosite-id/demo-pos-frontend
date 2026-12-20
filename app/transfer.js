import { buatKunci } from "./bayar.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, kolom, panel, peringatan, tombol } from "./komponen.js";
import { formatTanggalJam } from "./struk.js";

export const MAKS_JUMLAH = 999999;
export const ARAH = Object.freeze({ keluar: "Keluar", masuk: "Masuk" });
export const STATUS = Object.freeze({ dikirim: "Dalam perjalanan", diterima: "Diterima" });

const POLA_ANGKA = /^\d+$/;
const bulatPositif = (v) => (v === null || v === "" || v === undefined || !Number.isInteger(Number(v)) || Number(v) < 1 ? null : Number(v));
const tanggalValid = (v) => typeof v === "string" && !Number.isNaN(Date.parse(v));

// Status 4xx berarti server pasti menolak; selain itu (jaringan, 5xx, respons rusak) hasilnya belum pasti.
export const tidakPasti = (status) => status < 400 || status >= 500;

export function validasiKirim({ tujuan, barang, jumlah }, { stok = [], tujuanTersedia = [] } = {}) {
  const galat = {};
  if (!String(tujuan ?? "").trim()) galat.tujuan = "Pilih cabang tujuan.";
  else if (!tujuanTersedia.some((t) => t.id === tujuan)) galat.tujuan = "Cabang tujuan tidak tersedia. Muat ulang daftar.";
  const item = stok.find((s) => s.id === barang);
  if (!String(barang ?? "").trim()) galat.barang = "Pilih barang yang dikirim.";
  else if (!item) galat.barang = "Barang tidak ditemukan di stok cabang ini.";
  const n = String(jumlah ?? "").trim();
  if (!n) galat.jumlah = "Jumlah wajib diisi.";
  else if (!POLA_ANGKA.test(n) || Number(n) < 1) galat.jumlah = "Jumlah harus bilangan bulat lebih dari 0.";
  else if (Number(n) > MAKS_JUMLAH) galat.jumlah = `Jumlah maksimal ${MAKS_JUMLAH}.`;
  else if (item && Number(n) > item.stok) galat.jumlah = `Jumlah melebihi stok tersedia (${item.stok}).`;
  return galat;
}

export function pesanKirim(err) {
  if (err.status === 409) return "Stok tidak cukup atau data sudah berubah. Stok dan daftar transfer dimuat ulang.";
  if (tidakPasti(err.status)) {
    return `${err.message} Transfer mungkin sudah tercatat: tekan Kirim lagi dengan data yang sama untuk memastikan (tidak akan tercatat dua kali).`;
  }
  return err.message;
}

export function pesanTerima(err) {
  if (err.status === 404 || err.status === 409) return "Transfer tidak ditemukan atau sudah diterima. Daftar dimuat ulang.";
  if (tidakPasti(err.status)) return `${err.message} Periksa daftar transfer sebelum mencoba lagi.`;
  return err.message;
}

// Penanda isi pengiriman: percobaan ulang memakai `kunci` yang sama hanya bila isinya tidak berubah.
export const tandaKirim = ({ tujuan, barang, jumlah }) => JSON.stringify([tujuan, barang, String(jumlah).trim()]);

function normalisasiTransfer(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  const nomor = typeof item.nomor === "string" ? item.nomor.trim() : "";
  const lawan = typeof item.cabangLawan === "string" ? item.cabangLawan.trim() : "";
  if (!nomor || !lawan || typeof item.nama !== "string") return null;
  if (item.barcode === undefined || item.barcode === null) return null;
  if (!Object.hasOwn(ARAH, item.arah) || !Object.hasOwn(STATUS, item.status)) return null;
  const jumlah = bulatPositif(item.jumlah);
  if (jumlah === null || !tanggalValid(item.waktuKirim)) return null;
  const terima = item.waktuTerima ?? null;
  if (terima !== null && !tanggalValid(terima)) return null;
  if (item.status === "diterima" && terima === null) return null;
  return {
    id: String(item.id),
    nomor,
    arah: item.arah,
    cabangLawan: lawan,
    barcode: String(item.barcode),
    nama: item.nama,
    jumlah,
    status: item.status,
    waktuKirim: item.waktuKirim,
    waktuTerima: terima,
  };
}

function normalisasiTujuan(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string" || !item.nama.trim()) return null;
  return { id: String(item.id), nama: item.nama };
}

const urutan = (a, b) => Number(b.status === "dikirim") - Number(a.status === "dikirim") || Date.parse(b.waktuKirim) - Date.parse(a.waktuKirim);

// Kontrak API (dikerjakan task backend); hanya Kepala Toko yang boleh memakainya, dan server yang
// menegakkan hak akses serta cakupan cabang (cabang asal/tujuan selalu cabang sesi). Semua
// permintaan membawa `Authorization: Bearer <token>`.
//   GET  /api/transfer/tujuan -> 200 [{id, nama}]   cabang aktif lain yang boleh menerima transfer
//   GET  /api/transfer        -> 200 [{id, nomor, arah: "keluar"|"masuk", cabangLawan, barcode, nama, jumlah,
//                                      status: "dikirim"|"diterima", waktuKirim (ISO), waktuTerima? (ISO)}]
//        Transfer cabang sesi, keluar maupun masuk; `cabangLawan` = cabang tujuan (keluar) atau asal (masuk).
//   POST /api/transfer        {kunci, tujuanId, produkId, jumlah} -> 201 transfer
//        Stok cabang asal berkurang saat dikirim (mutasi transfer_keluar). Permintaan dengan `kunci` yang
//        sama mengembalikan transfer yang sama. Stok tidak cukup -> 409; isian tidak valid -> 422.
//   POST /api/transfer/:id/terima -> 200 transfer
//        Hanya cabang tujuan; stok cabang tujuan bertambah (mutasi transfer_masuk). Tidak ada/sudah diterima -> 404/409.
// Satu entri tidak valid membuat seluruh daftar ditolak: transfer tidak boleh hilang diam-diam.
export function klienTransfer({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const tidakValid = () => new GalatApi("Respons server tidak valid.", 200);
  async function daftar(path, normalisasi) {
    const data = await panggil("GET", path);
    if (!Array.isArray(data)) throw tidakValid();
    return data.map((d) => {
      const n = normalisasi(d);
      if (!n) throw tidakValid();
      return n;
    });
  }

  return {
    async daftar() {
      return (await daftar("/api/transfer", normalisasiTransfer)).sort(urutan);
    },
    async daftarTujuan() {
      return (await daftar("/api/transfer/tujuan", normalisasiTujuan)).sort((a, b) => a.nama.localeCompare(b.nama, "id"));
    },
    async kirim({ kunci, tujuanId, produkId, jumlah }) {
      const data = await panggil("POST", "/api/transfer", { kunci, tujuanId, produkId, jumlah: Number(jumlah) });
      const transfer = normalisasiTransfer(data);
      if (!transfer) throw tidakValid();
      return transfer;
    },
    async terima(id) {
      const data = await panggil("POST", `/api/transfer/${encodeURIComponent(id)}/terima`);
      const transfer = normalisasiTransfer(data);
      if (!transfer) throw tidakValid();
      return transfer;
    },
  };
}

export function stateTransferAwal() {
  return { daftar: null, tujuan: null, form: { tujuan: "", barang: "", jumlah: "" }, galatForm: {}, kunci: buatKunci(), tanda: "" };
}

const menungguTerima = (t) => t.arah === "masuk" && t.status === "dikirim";

function tabelTransfer(daftar, sibuk) {
  const judul = ["No. Transfer", "Arah", "Cabang", "Barang", "Jumlah", "Status", "Dikirim", "Aksi"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((t) => {
      const sel = [
        esc(t.nomor),
        esc(ARAH[t.arah]),
        esc(`${t.arah === "keluar" ? "Ke" : "Dari"} ${t.cabangLawan}`),
        esc(t.nama),
        esc(t.jumlah),
        esc(t.waktuTerima ? `${STATUS[t.status]} ${formatTanggalJam(t.waktuTerima)}` : STATUS[t.status]),
        esc(formatTanggalJam(t.waktuKirim)),
        menungguTerima(t)
          ? tombol({ teks: "Terima", varian: "kecil", label: `Terima ${t.nomor}`, disabled: sibuk, data: { aksi: "transfer-terima", id: t.id } })
          : "–",
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada transfer stok.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

// state: state layar stok (`stok`, `cabang`, `sibuk`) dengan `transfer` = stateTransferAwal().
// Id kolom tidak boleh bentrok dengan formulir login maupun filter mutasi.
export function htmlTransfer({ transfer, stok, cabang, sibuk }) {
  const { daftar, tujuan, form, galatForm = {} } = transfer;
  const muat = `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "transfer-muat" }, disabled: sibuk })}</div>`;
  if (!daftar || !tujuan) {
    return panel({ isi: peringatan({ teks: sibuk ? "Memuat transfer stok…" : "Transfer stok belum dimuat. Tekan Muat Ulang untuk mencoba lagi." }) }) + muat;
  }
  const menunggu = daftar.filter(menungguTerima);
  const blok = [deretanStat([
    { nilai: menunggu.length, label: "Menunggu diterima" },
    { nilai: daftar.filter((t) => t.arah === "keluar" && t.status === "dikirim").length, label: "Dikirim, belum diterima" },
  ])];
  if (menunggu.length) {
    blok.push(peringatan({
      judul: "Transfer menunggu diterima",
      teks: `${menunggu.length} transfer ke ${cabang || "cabang ini"} perlu dikonfirmasi saat barang tiba: ${menunggu.map((t) => t.nomor).join(", ")}.`,
    }));
  }

  const opsiTujuan = [{ nilai: "", teks: "Pilih cabang tujuan" }, ...tujuan.map((t) => ({ nilai: t.id, teks: t.nama }))];
  const opsiBarang = [{ nilai: "", teks: "Pilih barang" }, ...(stok ?? []).map((s) => ({ nilai: s.id, teks: `${s.nama} (stok ${s.stok})` }))];
  const tanpaTujuan = tujuan.length ? "" : peringatan({ teks: "Tidak ada cabang tujuan lain yang aktif." });
  blok.push(panel({
    judul: cabang ? `Kirim Transfer Stok dari ${cabang}` : "Kirim Transfer Stok",
    isi: `${tanpaTujuan}<form id="form-transfer" novalidate><div class="fields">${
      kolom({ id: "transfer-tujuan", label: "Ke cabang", opsi: opsiTujuan, nilai: form.tujuan, galat: galatForm.tujuan })
    }${
      kolom({ id: "transfer-barang", label: "Barang", opsi: opsiBarang, nilai: form.barang, galat: galatForm.barang })
    }${
      kolom({ id: "transfer-jumlah", label: "Jumlah", nilai: form.jumlah, galat: galatForm.jumlah })
    }</div><div class="actions">${tombol({ teks: "Kirim", varian: "primary", tipe: "submit", disabled: sibuk || !tujuan.length })}</div></form>`,
  }));
  blok.push(panel({ judul: "Transfer Stok", isi: tabelTransfer(daftar, sibuk) + muat }));
  return blok.join("");
}
