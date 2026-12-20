import { GalatApi, pemanggilApi } from "./cabang.js";
import { peringatan } from "./komponen.js";
import { dibawahMinimum } from "./stok.js";

const MAKS_NAMA_TAMPIL = 5;

const bulat = (v) => (v === null || v === "" || v === undefined ? null : (Number.isInteger(Number(v)) ? Number(v) : null));

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string" || typeof item.cabang !== "string") return null;
  const stok = bulat(item.stok);
  const stokMin = bulat(item.stokMin);
  if (stok === null || stokMin === null || stokMin < 0) return null;
  return { id: String(item.id), cabang: item.cabang, nama: item.nama, stok, stokMin };
}

// Kontrak API (dikerjakan task backend); hanya-baca, dengan `Authorization: Bearer <token>`.
//   GET /api/stok/minimum -> 200 [{id, cabang, nama, stok, stokMin}]
//       Barang yang stoknya di bawah minimum. Kepala Toko hanya mendapat cabang sesinya; Owner mendapat semua
//       cabang (hak akses ditegakkan server). Satu entri tidak valid menolak seluruh daftar, agar barang yang
//       perlu diisi ulang tidak hilang diam-diam. Klien tetap menyaring entri yang stoknya tidak di bawah minimum.
export function klienStokMin({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  return {
    async daftar() {
      const data = await panggil("GET", "/api/stok/minimum");
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      return data
        .map((d) => {
          const n = normalisasi(d);
          if (!n) throw new GalatApi("Respons server tidak valid.", 200);
          return n;
        })
        .filter(dibawahMinimum);
    },
  };
}

const daftarNama = (nama) => (nama.length > MAKS_NAMA_TAMPIL
  ? `${nama.slice(0, MAKS_NAMA_TAMPIL).join(", ")}, dan ${nama.length - MAKS_NAMA_TAMPIL} lainnya`
  : nama.join(", "));

// Kosong bila tidak ada barang di bawah minimum. Satu cabang: sebut nama barangnya; beberapa cabang: sebut jumlah per cabang.
export function teksStokMin(daftar) {
  if (!daftar.length) return "";
  const perCabang = new Map();
  for (const s of daftar) perCabang.set(s.cabang, [...(perCabang.get(s.cabang) ?? []), s.nama]);
  if (perCabang.size === 1) {
    const [[cabang, nama]] = perCabang;
    return `${nama.length} barang di ${cabang} perlu segera diisi ulang: ${daftarNama(nama)}.`;
  }
  const rincian = [...perCabang].map(([cabang, nama]) => `${cabang} (${nama.length})`).join(", ");
  return `${daftar.length} barang di bawah batas minimum di ${perCabang.size} cabang: ${rincian}.`;
}

// state: {daftar: null|[], galat}
export function htmlStokMin({ daftar, galat = "" }) {
  if (galat) return peringatan({ judul: "Stok minimum", teks: galat });
  const teks = daftar ? teksStokMin(daftar) : "";
  return teks ? peringatan({ judul: "Stok di bawah minimum", teks }) : "";
}

// Memasang peringatan ke `wadah` (kosong selama memuat dan bila semua stok aman). Mengembalikan elemen akar;
// respons yang terlambat diabaikan begitu akar itu lepas dari DOM. Kegagalan memuat ditampilkan, bukan disembunyikan.
export function pasangPeringatanStokMin({ wadah, klien, saatSesiBerakhir }) {
  const akar = wadah.ownerDocument.createElement("div");
  wadah.replaceChildren(akar);
  klien.daftar().then(
    (daftar) => {
      if (akar.isConnected) akar.innerHTML = htmlStokMin({ daftar });
    },
    (err) => {
      if (!akar.isConnected) return;
      if (err.status === 401) saatSesiBerakhir();
      else akar.innerHTML = htmlStokMin({ galat: `Peringatan stok minimum gagal dimuat: ${err.message}` });
    },
  );
  return akar;
}
