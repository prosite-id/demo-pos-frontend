import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, tombol } from "./komponen.js";
import { panelStruk } from "./struk.js";

export const MAKS_NOMINAL = 999999999;
export const METODE = [
  { id: "tunai", judul: "Tunai" },
  { id: "qris", judul: "QRIS" },
  { id: "transfer", judul: "Transfer" },
];
const NAMA_METODE = Object.fromEntries(METODE.map((m) => [m.id, m.judul]));
const POLA_ANGKA = /^\d+$/;
const POLA_REFERENSI = /^[A-Za-z0-9][A-Za-z0-9 ./-]{3,29}$/;

export const adalahMetode = (metode) => Object.hasOwn(NAMA_METODE, metode);
export const butuhReferensi = (metode) => metode !== "tunai";

// Kunci unik per percobaan bayar: server memakainya agar kirim ulang setelah respons hilang tidak mencatat dua transaksi.
export function buatKunci() {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

const nominalAngka = (nominal) => {
  const n = String(nominal ?? "").trim();
  return POLA_ANGKA.test(n) ? Number(n) : NaN;
};

// Tunai boleh lebih besar dari total (ada kembalian); QRIS/transfer harus pas karena dicatat dari EDC/bank.
export function validasiBayar({ metode, total, nominal, referensi }) {
  const galat = {};
  if (!adalahMetode(metode)) {
    galat.metode = "Pilih metode pembayaran.";
    return galat;
  }
  const n = String(nominal ?? "").trim();
  if (!n) galat.nominal = "Nominal wajib diisi.";
  else if (!POLA_ANGKA.test(n) || Number(n) < 1) galat.nominal = "Nominal harus angka bulat rupiah 1 atau lebih, tanpa titik atau koma.";
  else if (Number(n) > MAKS_NOMINAL) galat.nominal = `Nominal maksimal ${formatRupiah(MAKS_NOMINAL)}.`;
  else if (metode === "tunai" && Number(n) < total) galat.nominal = `Nominal kurang dari total ${formatRupiah(total)}.`;
  else if (metode !== "tunai" && Number(n) !== total) galat.nominal = `Nominal ${NAMA_METODE[metode]} harus sama dengan total ${formatRupiah(total)}.`;
  if (butuhReferensi(metode)) {
    const r = String(referensi ?? "").trim();
    if (!r) galat.referensi = "No. referensi EDC wajib diisi.";
    else if (!POLA_REFERENSI.test(r)) galat.referensi = "No. referensi 4–30 karakter: huruf, angka, spasi, titik, garis miring, atau tanda hubung.";
  }
  return galat;
}

export function hitungKembalian({ metode, total, nominal }) {
  const n = nominalAngka(nominal);
  return metode === "tunai" && Number.isFinite(n) ? Math.max(0, n - total) : 0;
}

function normalisasi(data, diminta) {
  if (!data || data.id === undefined || data.id === null || !adalahMetode(data.metode)) return null;
  const nomor = typeof data.nomor === "string" ? data.nomor.trim() : "";
  const total = Number(data.total);
  const nominal = Number(data.nominal);
  const kembalian = data.kembalian === undefined || data.kembalian === null ? Math.max(0, nominal - total) : Number(data.kembalian);
  if (!nomor || !(total > 0) || !Number.isFinite(nominal) || !Number.isFinite(kembalian) || kembalian < 0) return null;
  // Respons untuk metode lain berarti server membaca permintaan yang berbeda dari yang dikirim.
  if (data.metode !== diminta) return null;
  return {
    id: String(data.id),
    nomor,
    total,
    nominal,
    kembalian,
    metode: data.metode,
    referensi: typeof data.referensi === "string" ? data.referensi : "",
    dibayarPada: typeof data.dibayarPada === "string" ? data.dibayarPada : "",
  };
}

// Kontrak API (dikerjakan task backend); dipakai Kasir, dan server tetap yang menegakkan hak
// akses. Semua permintaan membawa `Authorization: Bearer <token>`. Harga rupiah bulat.
//   POST /api/transaksi/bayar  {kunci, item: [{produkId, qty}], metode: "tunai"|"qris"|"transfer",
//                               nominal, referensi?}
//        -> 201 {id, nomor, total, nominal, kembalian, metode, referensi?, dibayarPada (ISO)}
//        Server menghitung ulang total dari harga terkini dan menolak (422) nominal yang tidak
//        sah; 409 bila tidak ada shift terbuka. `referensi` (nomor EDC) wajib untuk qris/transfer
//        dan tidak dikirim untuk tunai.
// Diharapkan dari server: permintaan dengan `kunci` yang sama mengembalikan transaksi yang sama
// (tidak mencatat dua kali), karena respons yang hilang di jalan tidak bisa dipulihkan klien.
export function klienBayar({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  return {
    async bayar({ kunci, keranjang, metode, nominal, referensi }) {
      const body = {
        kunci,
        item: keranjang.map((i) => ({ produkId: i.id, qty: i.qty })),
        metode,
        nominal: Number(nominal),
        ...(butuhReferensi(metode) ? { referensi: String(referensi).trim() } : {}),
      };
      const hasil = normalisasi(await panggil("POST", "/api/transaksi/bayar", body), metode);
      if (!hasil) throw new GalatApi("Respons server tidak valid.", 200);
      return hasil;
    },
  };
}

// bayar: {metode, nilai: {nominal, referensi}, galat: {nominal?, referensi?}}
export function panelBayar({ bayar, total, sibuk = false }) {
  const { metode, nilai, galat } = bayar;
  const tab = METODE.map((m) => {
    const pilih = m.id === metode;
    return `<button type="button" role="tab" aria-selected="${pilih}"${sibuk ? " disabled" : ""} data-aksi="bayar-metode" data-id="${esc(m.id)}">${esc(m.judul)}</button>`;
  }).join("");
  const kembalian = metode === "tunai"
    ? `<p>Kembalian: <b id="bayar-kembalian">${esc(formatRupiah(hitungKembalian({ metode, total, nominal: nilai.nominal })))}</b></p>`
    : "";
  const isi = `<div class="tabs" role="tablist" aria-label="Metode pembayaran">${tab}</div>
<form id="form-bayar" novalidate><p class="muted">Total tagihan</p><p class="total">${esc(formatRupiah(total))}</p><div class="fields">${
    kolom({ id: "bayar-nominal", label: "Nominal (Rp)", nilai: nilai.nominal, galat: galat.nominal })
  }${
    butuhReferensi(metode) ? kolom({ id: "bayar-referensi", label: "No. referensi EDC", nilai: nilai.referensi, galat: galat.referensi }) : ""
  }</div>${kembalian}<div class="actions">${
    tombol({ teks: "Konfirmasi Pembayaran", varian: "primary", tipe: "submit", disabled: sibuk })
  }${
    tombol({ teks: "Batal", disabled: sibuk, data: { aksi: "bayar-batal" } })
  }</div></form>`;
  return panel({ judul: "Pembayaran", isi });
}

// hasil: keluaran klienBayar().bayar; struk (opsional): {teks, ukuran} dari struk.js untuk pratinjau dan cetak.
export function panelBerhasil({ hasil, struk = null }) {
  const stat = [
    { nilai: hasil.nomor, label: "No. Transaksi" },
    { nilai: formatRupiah(hasil.total), label: "Total" },
    { nilai: formatRupiah(hasil.nominal), label: `Dibayar (${NAMA_METODE[hasil.metode]})` },
  ];
  if (hasil.metode === "tunai") stat.push({ nilai: formatRupiah(hasil.kembalian), label: "Kembalian" });
  const referensi = hasil.referensi ? `<p class="muted">No. referensi EDC: ${esc(hasil.referensi)}</p>` : "";
  const berhasil = panel({
    judul: "Pembayaran Berhasil",
    isi: `${deretanStat(stat)}${referensi}<div class="actions">${tombol({ teks: "Transaksi Baru", varian: "primary", data: { aksi: "bayar-selesai" } })}</div>`,
  });
  return struk ? berhasil + panelStruk(struk) : berhasil;
}
