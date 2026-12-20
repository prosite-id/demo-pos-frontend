import { esc, formatRupiah, kolom, panel, tombol } from "./komponen.js";

export const NAMA_TOKO = "POS Modern";
// Lebar dalam karakter huruf monospasi: 58mm ≈ 32 kolom, 80mm ≈ 48 kolom.
export const UKURAN_STRUK = [
  { id: "58", judul: "58mm", lebar: 32 },
  { id: "80", judul: "80mm", lebar: 48 },
];
export const UKURAN_AWAL = "58";
const WIB_MS = 7 * 60 * 60 * 1000;
const NAMA_METODE = { tunai: "Tunai", qris: "QRIS", transfer: "Transfer" };

export const adalahUkuran = (id) => UKURAN_STRUK.some((u) => u.id === id);
const lebarUkuran = (id) => (UKURAN_STRUK.find((u) => u.id === id) ?? UKURAN_STRUK[0]).lebar;

// "2025-05-12T03:21:00Z" -> "12/05/2025 10:21" (WIB)
export function formatTanggalJam(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "–";
  const d = new Date(ms + WIB_MS);
  const dua = (n) => String(n).padStart(2, "0");
  return `${dua(d.getUTCDate())}/${dua(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${dua(d.getUTCHours())}:${dua(d.getUTCMinutes())}`;
}

// Printer thermal hanya mencetak teks polos: karakter kontrol dibuang, spasi berurutan dirapatkan.
const bersih = (teks) => String(teks ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

// Memecah teks menjadi baris selebar `lebar`; kata yang lebih panjang dari baris dipotong.
function bungkus(teks, lebar) {
  const baris = [];
  let sekarang = "";
  for (const kata of bersih(teks).split(" ").filter(Boolean)) {
    let sisa = kata;
    while (sisa.length > lebar) {
      if (sekarang) baris.push(sekarang);
      baris.push(sisa.slice(0, lebar));
      sisa = sisa.slice(lebar);
      sekarang = "";
    }
    if (!sekarang) sekarang = sisa;
    else if (sekarang.length + 1 + sisa.length <= lebar) sekarang += ` ${sisa}`;
    else {
      baris.push(sekarang);
      sekarang = sisa;
    }
  }
  if (sekarang) baris.push(sekarang);
  return baris;
}

const tengah = (teks, lebar) => bungkus(teks, lebar).map((b) => " ".repeat(Math.floor((lebar - b.length) / 2)) + b);

// Kiri dan kanan di satu baris; bila tidak muat, kiri dibungkus dan kanan ada di baris terakhir.
function kiriKanan(kiri, kanan, lebar) {
  const k = bersih(kiri);
  const r = bersih(kanan);
  if (k.length + 1 + r.length <= lebar) return [k + " ".repeat(lebar - k.length - r.length) + r];
  const baris = bungkus(k, Math.max(1, lebar - r.length - 1));
  const akhir = baris.pop() ?? "";
  return [...baris, akhir + " ".repeat(Math.max(1, lebar - akhir.length - r.length)) + r];
}

// profil: {toko?, cabang, kasir}; hasil: keluaran klienBayar().bayar; item: keranjang saat dibayar
// [{nama, harga, qty}]. Mengembalikan teks polos satu string, tiap baris maksimal selebar ukuran struk.
export function susunStruk({ profil, hasil, item, ukuran = UKURAN_AWAL }) {
  const lebar = lebarUkuran(ukuran);
  const garis = "-".repeat(lebar);
  const baris = [
    ...tengah(profil.toko || NAMA_TOKO, lebar),
    ...tengah(profil.cabang, lebar),
    garis,
    ...kiriKanan("Waktu", formatTanggalJam(hasil.dibayarPada), lebar),
    ...kiriKanan("No.", hasil.nomor, lebar),
    ...kiriKanan("Kasir", profil.kasir, lebar),
    garis,
  ];
  let jumlahBarang = 0;
  let subtotal = 0;
  for (const i of item) {
    jumlahBarang += i.qty;
    subtotal += i.harga * i.qty;
    baris.push(...bungkus(i.nama, lebar), ...kiriKanan(`  ${i.qty} x ${formatRupiah(i.harga)}`, formatRupiah(i.harga * i.qty), lebar));
  }
  baris.push(garis);
  // Server menghitung ulang total dari harga terkini; bila beda dari keranjang, struk tetap harus menjumlah.
  if (subtotal !== hasil.total) baris.push(...kiriKanan("Penyesuaian harga", formatRupiah(hasil.total - subtotal), lebar));
  baris.push(...kiriKanan(`TOTAL (${jumlahBarang} item)`, formatRupiah(hasil.total), lebar));
  baris.push(...kiriKanan(`Bayar ${NAMA_METODE[hasil.metode] ?? hasil.metode}`, formatRupiah(hasil.nominal), lebar));
  if (hasil.metode === "tunai") baris.push(...kiriKanan("Kembalian", formatRupiah(hasil.kembalian), lebar));
  if (hasil.referensi) baris.push(...kiriKanan("EDC Ref", hasil.referensi, lebar));
  baris.push(garis, ...tengah("Terima kasih", lebar));
  return baris.join("\n");
}

// Pratinjau di layar memakai lebar kolom yang sama dengan hasil cetak.
export function panelStruk({ teks, ukuran }) {
  const pilihan = UKURAN_STRUK.map((u) => ({ nilai: u.id, teks: u.judul }));
  return panel({
    judul: "Pratinjau Struk",
    isi: `<div class="fields">${kolom({ id: "struk-ukuran", label: "Ukuran struk", opsi: pilihan, nilai: ukuran })}</div><pre class="struk struk-${esc(ukuran)}" tabindex="0" aria-label="Pratinjau struk ${esc(ukuran)}mm">${esc(teks)}</pre><div class="actions">${
      tombol({ teks: "Cetak Struk", varian: "primary", data: { aksi: "struk-cetak" } })
    }</div>`,
  });
}

// Dokumen cetak mandiri: @page mengatur lebar kertas thermal dan tanpa margin; teks sudah dibungkus per kolom.
export function dokumenCetak({ teks, ukuran }) {
  const lebar = lebarUkuran(ukuran);
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Struk</title><style>@page{size:${esc(ukuran)}mm auto;margin:0}html,body{margin:0;padding:0}pre{margin:0;padding:2mm 3mm;width:${lebar}ch;font:9px/1.35 monospace;white-space:pre;color:#000}</style></head><body><pre>${esc(teks)}</pre></body></html>`;
}

// Mencetak lewat iframe tersembunyi agar halaman kasir tidak ikut tercetak. Melempar Error bila tidak bisa.
export function cetakStruk({ dokumen, teks, ukuran }) {
  const bingkai = dokumen.createElement("iframe");
  bingkai.setAttribute("aria-hidden", "true");
  bingkai.setAttribute("tabindex", "-1");
  bingkai.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  const lepas = () => bingkai.remove();
  bingkai.addEventListener("load", () => {
    const jendela = bingkai.contentWindow;
    try {
      jendela.addEventListener("afterprint", lepas);
      jendela.focus();
      jendela.print();
    } catch {
      lepas();
    }
    setTimeout(lepas, 120000); // cadangan bila afterprint tidak pernah terpanggil
  });
  bingkai.srcdoc = dokumenCetak({ teks, ukuran });
  if (!dokumen.body) throw new Error("Dokumen belum siap untuk mencetak.");
  dokumen.body.append(bingkai);
}
