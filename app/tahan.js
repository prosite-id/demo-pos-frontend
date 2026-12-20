import { GalatApi, pemanggilApi } from "./cabang.js";
import { esc, formatRupiah, panel, peringatan, tombol } from "./komponen.js";
import { formatJam } from "./shift.js";

// Batas qty per baris keranjang; keranjang.js mengekspor ulang agar tidak ada impor melingkar.
export const MAKS_QTY = 999;
const MAKS_NAMA_RINGKAS = 3;

function normalisasiItem(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  if (typeof item.nama !== "string" || item.barcode === undefined || item.barcode === null) return null;
  const harga = item.harga === null || item.harga === "" ? NaN : Number(item.harga);
  const qty = Number(item.qty);
  if (!Number.isFinite(harga) || harga <= 0 || !Number.isInteger(qty) || qty < 1 || qty > MAKS_QTY) return null;
  return { id: String(item.id), barcode: String(item.barcode), nama: item.nama, harga, qty };
}

// Hasilnya dipakai langsung sebagai keranjang, jadi harus memenuhi aturan keranjang: `item` berbentuk
// sama dengan baris keranjang, qty 1–MAKS_QTY, dan satu baris per produk (id tidak kembar).
// `kode` (mis. "HOLD-01") dari server; bila tidak ada dipakai "HOLD-<id>".
function normalisasi(data) {
  if (!data || data.id === undefined || data.id === null || !Array.isArray(data.item)) return null;
  const item = data.item.map(normalisasiItem);
  if (!item.length || item.includes(null) || new Set(item.map((i) => i.id)).size !== item.length) return null;
  const id = String(data.id);
  const kode = typeof data.kode === "string" && data.kode.trim() ? data.kode.trim() : `HOLD-${id.padStart(2, "0")}`;
  return { id, kode, ditahanPada: typeof data.ditahanPada === "string" ? data.ditahanPada : "", item };
}

// Kontrak API (dikerjakan task backend); dipakai Kasir, dan server tetap yang menegakkan hak
// akses. Semua permintaan membawa `Authorization: Bearer <token>`. Harga rupiah bulat.
// Kasir hanya boleh menahan dan melanjutkan: tidak ada penghapusan transaksi ditahan.
//   GET  /api/transaksi/tahan             200 [transaksi ditahan] milik shift terbuka kasir
//   POST /api/transaksi/tahan             {item: [{produkId, qty}]} -> 201 transaksi ditahan;
//                                         409 bila tidak ada shift terbuka, 422 bila item tidak valid
//   POST /api/transaksi/tahan/:id/lanjut  -> 200 transaksi ditahan dengan harga terkini; server
//                                         mengeluarkannya dari daftar ditahan; 404/409 bila sudah dilanjutkan
//   transaksi ditahan: {id, kode?, ditahanPada (ISO), item: [{id (produk), barcode, nama, harga, qty}]}
// Diharapkan dari server: `lanjut` aman diulang oleh kasir yang sama selama transaksi belum dibayar
// (mengembalikan transaksi yang sama), karena respons yang hilang di jalan tidak bisa dipulihkan klien.
export function klienTahan({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const satu = (data) => {
    const t = normalisasi(data);
    if (!t) throw new GalatApi("Respons server tidak valid.", 200);
    return t;
  };

  return {
    async daftar() {
      const data = await panggil("GET", "/api/transaksi/tahan");
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      // Satu entri rusak membatalkan seluruh daftar: transaksi ditahan tidak boleh hilang diam-diam.
      return data.map(satu);
    },
    async tahan(keranjang) {
      return satu(await panggil("POST", "/api/transaksi/tahan", { item: keranjang.map((i) => ({ produkId: i.id, qty: i.qty })) }));
    },
    async lanjutkan(id) {
      return satu(await panggil("POST", `/api/transaksi/tahan/${encodeURIComponent(id)}/lanjut`));
    },
  };
}

export const jumlahItemTahan = (t) => t.item.reduce((s, i) => s + i.qty, 0);
export const totalTahan = (t) => t.item.reduce((s, i) => s + i.harga * i.qty, 0);

function ringkasNama(t) {
  const nama = t.item.slice(0, MAKS_NAMA_RINGKAS).map((i) => i.nama).join(", ");
  return t.item.length > MAKS_NAMA_RINGKAS ? `${nama}, dst.` : nama;
}

// daftar: null (belum dimuat) | [transaksi ditahan]; gagal: pemuatan terakhir gagal.
// bisaLanjut: keranjang saat ini kosong (transaksi ditahan tidak digabung ke keranjang yang berisi).
export function panelTahan({ daftar, gagal = false, bisaLanjut, sibuk = false }) {
  let isi;
  if (gagal) {
    isi = `${peringatan({ teks: "Daftar transaksi ditahan gagal dimuat." })}<div class="actions">${
      tombol({ teks: "Muat ulang", disabled: sibuk, data: { aksi: "muat-tahan" } })
    }</div>`;
  } else if (!daftar) {
    isi = peringatan({ teks: "Memuat transaksi ditahan…" });
  } else if (!daftar.length) {
    isi = peringatan({ teks: "Tidak ada transaksi ditahan." });
  } else {
    const baris = daftar.map((t) => {
      // Mengikuti prototipe: "HOLD-01 • 3 item • Rp56.000 • 09:42"; nama barang sebagai penanda tambahan.
      return `<li><span>${esc(t.kode)} • ${esc(jumlahItemTahan(t))} item • ${esc(formatRupiah(totalTahan(t)))} • ${esc(formatJam(t.ditahanPada))}<br><span class="muted">${esc(ringkasNama(t))}</span></span>${
        tombol({ teks: "Lanjutkan", varian: "kecil", label: `Lanjutkan ${t.kode}`, disabled: !bisaLanjut || sibuk, data: { aksi: "lanjut", id: t.id } })
      }</li>`;
    }).join("");
    const catatan = bisaLanjut ? "" : peringatan({ teks: "Tahan transaksi saat ini atau hapus semua barang di keranjang dulu sebelum melanjutkan transaksi ditahan." });
    isi = `${catatan}<ul class="list">${baris}</ul>`;
  }
  return panel({ judul: "Transaksi Ditahan", isi });
}
