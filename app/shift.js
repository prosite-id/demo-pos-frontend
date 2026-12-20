import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, formatRupiah, kolom, panel, peringatan, tombol } from "./komponen.js";

export const MAKS_KAS = 100_000_000;
const POLA_ANGKA = /^\d+$/;
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const WIB_MS = 7 * 3600 * 1000;

function galatKas(nilai, nama) {
  const v = String(nilai ?? "").trim();
  if (!v) return `${nama} wajib diisi.`;
  if (!POLA_ANGKA.test(v)) return `${nama} harus angka bulat rupiah (0 atau lebih), tanpa titik atau koma.`;
  if (Number(v) > MAKS_KAS) return `${nama} maksimal ${formatRupiah(MAKS_KAS)}.`;
  return "";
}

export function validasiBuka({ modalAwal }) {
  const g = galatKas(modalAwal, "Modal awal kas");
  return g ? { modalAwal: g } : {};
}

export function validasiTutup({ kasAkhir }) {
  const g = galatKas(kasAkhir, "Kas akhir");
  return g ? { kasAkhir: g } : {};
}

// "2025-05-12T01:00:00Z" -> "12 Mei 2025, 08:00 WIB"
export function formatWaktu(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "–";
  const d = new Date(ms + WIB_MS);
  const dua = (n) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${dua(d.getUTCHours())}:${dua(d.getUTCMinutes())} WIB`;
}

// "2025-05-12T02:42:00Z" -> "09:42" (WIB)
export function formatJam(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "–";
  const d = new Date(ms + WIB_MS);
  const dua = (n) => String(n).padStart(2, "0");
  return `${dua(d.getUTCHours())}:${dua(d.getUTCMinutes())}`;
}

const angkaNonNegatif = (v) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  const modalAwal = angkaNonNegatif(item.modalAwal);
  if (modalAwal === null || typeof item.dibukaPada !== "string" || Number.isNaN(Date.parse(item.dibukaPada))) return null;
  const selisih = item.selisih === null || item.selisih === undefined || item.selisih === "" ? NaN : Number(item.selisih);
  return {
    id: String(item.id),
    kasir: String(item.kasir ?? ""),
    terminal: String(item.terminal ?? ""),
    dibukaPada: item.dibukaPada,
    modalAwal,
    jumlahTransaksi: angkaNonNegatif(item.jumlahTransaksi) ?? 0,
    ditahan: angkaNonNegatif(item.ditahan) ?? 0,
    ditutupPada: typeof item.ditutupPada === "string" && item.ditutupPada ? item.ditutupPada : null,
    kasAkhir: angkaNonNegatif(item.kasAkhir),
    kasDiharapkan: angkaNonNegatif(item.kasDiharapkan),
    selisih: Number.isFinite(selisih) ? selisih : null,
  };
}

// Kontrak API (dikerjakan task backend); dipakai Kasir, dan server tetap yang
// menegakkan hak akses serta aturan satu shift terbuka per kasir. Semua
// permintaan membawa `Authorization: Bearer <token>`. Nominal rupiah bulat.
//   GET  /api/shift/aktif       200 shift terbuka milik kasir; 404 bila tidak ada
//   POST /api/shift/buka        {terminal, modalAwal} -> 201 shift; 409 bila sudah ada shift terbuka
//   POST /api/shift/:id/tutup   {kasAkhir} -> 200 shift tertutup; 404/409 bila shift tidak ada/sudah ditutup
//   shift: {id, kasir, terminal, dibukaPada (ISO), modalAwal, jumlahTransaksi, ditahan,
//           ditutupPada?, kasAkhir?, kasDiharapkan?, selisih?}
export function klienShift({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  async function satu(metode, path, body) {
    const item = normalisasi(await panggil(metode, path, body));
    if (!item) throw new GalatApi("Respons server tidak valid.", 200);
    return item;
  }

  return {
    async shiftAktif() {
      try {
        const shift = await satu("GET", "/api/shift/aktif");
        return shift.ditutupPada ? null : shift;
      } catch (err) {
        if (err.status === 404) return null;
        throw err;
      }
    },
    bukaShift: ({ terminal, modalAwal }) => satu("POST", "/api/shift/buka", { terminal, modalAwal: Number(modalAwal) }),
    tutupShift: (id, { kasAkhir }) => satu("POST", `/api/shift/${encodeURIComponent(id)}/tutup`, { kasAkhir: Number(kasAkhir) }),
  };
}

function ringkasanTutup(s) {
  const stat = [
    { nilai: formatRupiah(s.modalAwal), label: "Modal awal" },
    { nilai: formatRupiah(s.kasAkhir ?? 0), label: "Kas akhir (dihitung)" },
  ];
  if (s.kasDiharapkan !== null) stat.push({ nilai: formatRupiah(s.kasDiharapkan), label: "Kas seharusnya" });
  if (s.selisih !== null) stat.push({ nilai: formatRupiah(s.selisih), label: s.selisih < 0 ? "Selisih (kurang)" : s.selisih > 0 ? "Selisih (lebih)" : "Selisih" });
  return panel({
    judul: "Shift Ditutup",
    isi: `${peringatan({ teks: `Shift ${s.terminal ? `${s.terminal} ` : ""}dibuka ${formatWaktu(s.dibukaPada)}, ditutup ${formatWaktu(s.ditutupPada)}.` })}${deretanStat(stat)}`,
  });
}

// state: {shift: undefined|null|shift, ditutup: shift|null, terminal, galat, sibuk, form: {buka, tutup}}
// shift undefined = sedang dimuat; null = tidak ada shift terbuka.
// form.*: {nilai, galat}. Id kolom tidak boleh bentrok dengan formulir login.
export function htmlShift(state) {
  const { shift, ditutup = null, galat = "", sibuk = false, form } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (shift === undefined) {
    blok.push(panel({ isi: peringatan({ teks: "Memuat status shift…" }) }));
    return blok.join("");
  }

  const tombolSimpan = (teks, disabled) => `<div class="actions">${tombol({ teks, varian: "primary", tipe: "submit", disabled })}</div>`;
  if (!shift) {
    if (ditutup) blok.push(ringkasanTutup(ditutup));
    const fb = form.buka;
    blok.push(panel({
      judul: "Buka Shift",
      isi: `${peringatan({ teks: "Belum ada shift terbuka. Buka shift dan catat modal awal kas laci sebelum mulai berjualan." })}<form id="form-shift-buka" novalidate><div class="fields">${
        kolom({ id: "shift-modal", label: "Modal awal kas (Rp)", nilai: fb.nilai.modalAwal, galat: fb.galat.modalAwal })
      }</div>${tombolSimpan("Buka Shift", sibuk)}</form>`,
    }));
    return blok.join("");
  }

  blok.push(deretanStat([
    { nilai: `${shift.kasir || "–"}${shift.terminal ? ` – ${shift.terminal}` : ""}`, label: "Kasir" },
    { nilai: formatWaktu(shift.dibukaPada), label: "Shift dibuka" },
    { nilai: formatRupiah(shift.modalAwal), label: "Modal awal" },
    { nilai: shift.jumlahTransaksi, label: "Transaksi" },
    { nilai: shift.ditahan, label: "Ditahan" },
  ]));
  const ft = form.tutup;
  blok.push(panel({
    judul: "Tutup Shift",
    isi: `${shift.ditahan > 0 ? peringatan({ judul: "Ada transaksi ditahan", teks: `${shift.ditahan} transaksi masih ditahan. Periksa kembali sebelum menutup shift.` }) : ""}<form id="form-shift-tutup" novalidate><div class="fields">${
      kolom({ id: "shift-kas-akhir", label: "Kas akhir di laci (Rp)", nilai: ft.nilai.kasAkhir, galat: ft.galat.kasAkhir })
    }</div>${tombolSimpan("Tutup Shift", sibuk)}</form>`,
  }));
  return blok.join("");
}

export function stateAwal(terminal = "") {
  return {
    shift: undefined,
    ditutup: null,
    terminal,
    galat: "",
    sibuk: false,
    form: {
      buka: { nilai: { modalAwal: "" }, galat: {} },
      tutup: { nilai: { kasAkhir: "" }, galat: {} },
    },
  };
}

// Memasang layar ke `wadah`. Mengembalikan {akar, setDitahan}; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM. `setDitahan(jumlah)` memperbarui
// hitungan transaksi ditahan pada shift terbuka (tampilan dan konfirmasi tutup shift) saat berubah di layar kasir.
// `saatShiftBerubah(shift)` dipanggil setiap shift terbuka/tertutup (shift: objek, atau null bila tidak ada
// shift terbuka); `saatSibuk(bool)` dipanggil saat permintaan ke server mulai/selesai; `peringatanTutup()` mengembalikan kalimat tambahan untuk konfirmasi tutup shift (atau "").
export function pasangLayarShift({
  wadah, klien, terminal, saatSesiBerakhir, saatShiftBerubah, saatSibuk, peringatanTutup = () => "",
  konfirmasi = (t) => globalThis.confirm?.(t) ?? true,
}) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal(terminal);
  let dilaporkan;

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const { buka, tutup } = state.form;
    buka.nilai.modalAwal = bacaIsian("shift-modal") ?? buka.nilai.modalAwal;
    tutup.nilai.kasAkhir = bacaIsian("shift-kas-akhir") ?? tutup.nilai.kasAkhir;
  }
  // Kosongkan juga isian di DOM, kalau tidak `simpanIsian` akan menimpa state dengan teks lama.
  function kosongkan(...id) {
    for (const i of id) {
      const el = akar.querySelector(`#${i}`);
      if (el) el.value = "";
    }
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlShift(state);
    const idTerbuka = state.shift ? state.shift.id : null;
    if (state.shift !== undefined && idTerbuka !== dilaporkan) {
      dilaporkan = idTerbuka;
      saatShiftBerubah?.(state.shift);
    }
  }

  async function muat() {
    state.shift = await klien.shiftAktif();
  }

  async function jalankan(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    state.sibuk = true;
    state.galat = "";
    saatSibuk?.(true);
    gambar();
    try {
      await kerja();
    } catch (err) {
      if (!akar.isConnected) return;
      if (err.status === 401) {
        saatSesiBerakhir();
        return;
      }
      state.galat = err.message;
    } finally {
      state.sibuk = false;
      saatSibuk?.(false);
      gambar();
    }
  }

  // Bila server menolak karena status shift berbeda dari yang ditampilkan
  // (sudah terbuka / sudah ditutup di tempat lain), sinkronkan tampilan lalu teruskan galatnya.
  async function sinkronBilaBentrok(err) {
    if (err.status !== 404 && err.status !== 409) return;
    try {
      await muat();
    } catch { /* galat asli yang ditampilkan */ }
  }

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    simpanIsian();
    if (e.target.id === "form-shift-buka") {
      const fb = state.form.buka;
      fb.galat = validasiBuka(fb.nilai);
      if (Object.keys(fb.galat).length) return gambar();
      jalankan(async () => {
        try {
          state.shift = await klien.bukaShift({ terminal: state.terminal, modalAwal: fb.nilai.modalAwal });
        } catch (err) {
          await sinkronBilaBentrok(err);
          throw err;
        }
        state.ditutup = null;
        fb.nilai = { modalAwal: "" };
        kosongkan("shift-modal");
      });
    } else if (e.target.id === "form-shift-tutup") {
      const ft = state.form.tutup;
      ft.galat = validasiTutup(ft.nilai);
      if (Object.keys(ft.galat).length || !state.shift) return gambar();
      const { id, ditahan } = state.shift;
      const catatan = ditahan > 0 ? ` Masih ada ${ditahan} transaksi ditahan.` : "";
      if (!konfirmasi(`Tutup shift dengan kas akhir ${formatRupiah(Number(ft.nilai.kasAkhir))}? Shift yang sudah ditutup tidak bisa dibuka lagi.${catatan}${peringatanTutup()}`)) return;
      jalankan(async () => {
        let hasil;
        try {
          hasil = await klien.tutupShift(id, ft.nilai);
        } catch (err) {
          await sinkronBilaBentrok(err);
          throw err;
        }
        state.ditutup = { ...hasil, kasAkhir: hasil.kasAkhir ?? Number(ft.nilai.kasAkhir) };
        state.shift = null;
        ft.nilai = { kasAkhir: "" };
        kosongkan("shift-kas-akhir");
      });
    }
  });

  jalankan(muat);
  return {
    akar,
    setDitahan(jumlah) {
      if (!state.shift || state.shift.ditahan === jumlah) return;
      state.shift = { ...state.shift, ditahan: jumlah };
      gambar();
    },
  };
}
