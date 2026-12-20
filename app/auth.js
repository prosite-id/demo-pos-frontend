export const PERAN = Object.freeze({
  kasir: "Kasir",
  kepala_toko: "Kepala Toko",
  owner: "Owner",
});

export const CABANG = ["Toko Utama Sidoarjo"];
export const TERMINAL = ["Kasir 1"];

// Layar mengikuti prototipe/index.html (layar 2–8); layar 1 adalah Login.
// Layar "cabang" (T-249), "pengguna" (T-250), dan "riwayat" (T-259) belum ada di prototipe.
// Layar "void-refund" (T-261) hanya untuk persetujuan Kepala Toko; Kasir tidak punya layar ini.
export const LAYAR = Object.freeze([
  { id: "kasir", judul: "Layar Kasir", tujuan: "Kasir membuka shift, scan barcode atau cari nama barang, dan menyusun keranjang belanja.", peran: ["kasir"] },
  { id: "pembayaran", judul: "Pembayaran & Struk", tujuan: "Kasir memilih cara bayar, mencatat nominal dan nomor referensi EDC, lalu mencetak struk.", peran: ["kasir"] },
  { id: "void-refund", judul: "Persetujuan Void/Refund", tujuan: "Kepala Toko menyetujui atau menolak permintaan pembatalan dan pengembalian dari kasir.", peran: ["kepala_toko"] },
  { id: "stok", judul: "Stok & Transfer Antar Cabang", tujuan: "Kepala Toko memantau stok per cabang, mencatat stok masuk, opname, dan transfer stok.", peran: ["kepala_toko"] },
  { id: "po", judul: "PO & Penerimaan Barang", tujuan: "Mencatat pesanan ke supplier dan penerimaan barang yang otomatis menambah stok dan harga beli.", peran: ["kepala_toko", "owner"] },
  { id: "master", judul: "Master Produk & Promo", tujuan: "Owner mengatur data produk, harga jual, stok minimum, serta promo dan diskon.", peran: ["owner"] },
  { id: "cabang", judul: "Cabang & Terminal Kasir", tujuan: "Owner menambah cabang dan terminal kasir, serta mengaktifkan atau menonaktifkannya.", peran: ["owner"] },
  { id: "pengguna", judul: "Pengguna & PIN Supervisor", tujuan: "Owner menambah pengguna, mengatur peran (Kasir, Kepala Toko, Owner), mengaktifkan atau menonaktifkan akun, dan mengatur PIN supervisor Kepala Toko.", peran: ["owner"] },
  { id: "dashboard", judul: "Dashboard & Laporan Owner", tujuan: "Owner melihat ringkasan semua cabang serta laporan omzet, HPP, dan laba kotor yang bisa diunduh.", peran: ["owner"] },
  { id: "riwayat", judul: "Riwayat Transaksi", tujuan: "Melihat transaksi yang sudah dibayar menurut tanggal dan metode bayar, melihat rinciannya, dan mencetak ulang struk.", peran: ["kasir", "kepala_toko", "owner"] },
]);

export const KUNCI_SESI = "pos-modern:sesi";

export function peranValid(peran) {
  return Object.hasOwn(PERAN, peran);
}

export function menuUntukPeran(peran) {
  return LAYAR.filter((l) => l.peran.includes(peran));
}

export function bolehAkses(peran, idLayar) {
  return menuUntukPeran(peran).some((l) => l.id === idLayar);
}

// Layar yang dibuka: yang diminta bila diizinkan, selain itu layar pertama peran tsb.
export function layarAktif(peran, idDiminta) {
  const menu = menuUntukPeran(peran);
  return menu.find((l) => l.id === idDiminta) ?? menu[0] ?? null;
}

export function validasiLogin({ username, password, cabang, terminal }) {
  const galat = {};
  if (!String(username ?? "").trim()) galat.username = "Nama pengguna wajib diisi.";
  if (!String(password ?? "")) galat.password = "Kata sandi wajib diisi.";
  if (!String(cabang ?? "").trim()) galat.cabang = "Cabang wajib dipilih.";
  if (terminal !== undefined && !String(terminal).trim()) galat.terminal = "Terminal kasir wajib dipilih.";
  return galat;
}

// Kontrak API (dikerjakan task backend): POST /api/auth/login
//   body   {username, password, cabang, terminal?}
//   200    {token, pengguna: {nama, peran}}   peran: kasir | kepala_toko | owner
// Hak akses sebenarnya tetap ditegakkan server; menu di sini hanya tampilan.
export async function login(data, { fetchImpl = globalThis.fetch, baseUrl = "" } = {}) {
  let res;
  try {
    res = await fetchImpl(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error("Tidak dapat terhubung ke server. Coba lagi.");
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error("Nama pengguna atau kata sandi salah.");
  }
  if (!res.ok) throw new Error("Login gagal. Coba lagi beberapa saat lagi.");
  const body = await res.json().catch(() => null);
  const pengguna = body?.pengguna;
  if (!body?.token || !pengguna || !peranValid(pengguna.peran)) {
    throw new Error("Respons server tidak valid.");
  }
  return { token: body.token, nama: pengguna.nama, peran: pengguna.peran, cabang: data.cabang, terminal: data.terminal };
}

export function simpanSesi(storage, sesi) {
  storage.setItem(KUNCI_SESI, JSON.stringify(sesi));
}

export function bacaSesi(storage) {
  try {
    const sesi = JSON.parse(storage.getItem(KUNCI_SESI));
    return sesi?.token && peranValid(sesi.peran) ? sesi : null;
  } catch {
    return null;
  }
}

export function hapusSesi(storage) {
  storage.removeItem(KUNCI_SESI);
}
