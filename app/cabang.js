import { deretanStat, esc, kolom, panel, peringatan, tombol } from "./komponen.js";

export const MAKS_NAMA = 60;
export const MAKS_ALAMAT = 200;

const namaSama = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export function validasiCabang({ nama, alamat }, ada = []) {
  const galat = {};
  const n = String(nama ?? "").trim();
  if (!n) galat.nama = "Nama cabang wajib diisi.";
  else if (n.length > MAKS_NAMA) galat.nama = `Nama cabang maksimal ${MAKS_NAMA} karakter.`;
  else if (ada.some((c) => namaSama(c.nama, n))) galat.nama = "Nama cabang sudah dipakai.";
  if (String(alamat ?? "").trim().length > MAKS_ALAMAT) galat.alamat = `Alamat maksimal ${MAKS_ALAMAT} karakter.`;
  return galat;
}

export function validasiTerminal({ nama }, ada = []) {
  const galat = {};
  const n = String(nama ?? "").trim();
  if (!n) galat.nama = "Nama terminal wajib diisi.";
  else if (n.length > MAKS_NAMA) galat.nama = `Nama terminal maksimal ${MAKS_NAMA} karakter.`;
  else if (ada.some((t) => namaSama(t.nama, n))) galat.nama = "Nama terminal sudah dipakai di cabang ini.";
  return galat;
}

export class GalatApi extends Error {
  constructor(pesan, status) {
    super(pesan);
    this.status = status;
  }
}

const PESAN_STATUS = {
  401: "Sesi berakhir. Silakan masuk lagi.",
  403: "Anda tidak memiliki hak akses untuk tindakan ini.",
  404: "Data tidak ditemukan. Muat ulang halaman.",
  409: "Data bentrok dengan data yang sudah ada (mis. nama sudah dipakai).",
  422: "Data yang dikirim tidak valid. Periksa isian lalu coba lagi.",
};

// Pemanggil API bersama (dipakai juga oleh pengguna.js): menyertakan token dan
// mengubah galat jaringan/status menjadi `GalatApi` berpesan bahasa Indonesia.
export function pemanggilApi({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  return async function panggil(metode, path, body) {
    let res;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method: metode,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GalatApi("Tidak dapat terhubung ke server. Coba lagi.", 0);
    }
    if (!res.ok) throw new GalatApi(PESAN_STATUS[res.status] ?? "Permintaan gagal. Coba lagi beberapa saat lagi.", res.status);
    const data = await res.json().catch(() => null);
    if (data === null) throw new GalatApi("Respons server tidak valid.", res.status);
    return data;
  };
}

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null || typeof item.nama !== "string") return null;
  return { id: String(item.id), nama: item.nama, alamat: String(item.alamat ?? ""), aktif: item.aktif !== false };
}

// Kontrak API (dikerjakan task backend); hanya Owner yang boleh memakainya, dan
// server tetap yang menegakkan hak akses. Semua permintaan membawa
// `Authorization: Bearer <token>`.
//   GET   /api/cabang                 200 [{id, nama, alamat, aktif}]
//   POST  /api/cabang                 {nama, alamat}  -> 201 {id, nama, alamat, aktif}
//   PATCH /api/cabang/:id             {nama?, alamat?, aktif?} -> 200 cabang
//   GET   /api/cabang/:id/terminal    200 [{id, nama, aktif}]
//   POST  /api/cabang/:id/terminal    {nama} -> 201 {id, nama, aktif}
//   PATCH /api/terminal/:id           {nama?, aktif?} -> 200 terminal
export function klienCabang({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });

  async function daftar(path) {
    const data = await panggil("GET", path);
    if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
    return data.map(normalisasi).filter(Boolean);
  }

  async function satu(metode, path, body) {
    const item = normalisasi(await panggil(metode, path, body));
    if (!item) throw new GalatApi("Respons server tidak valid.", 200);
    return item;
  }

  const idUrl = (id) => encodeURIComponent(id);
  return {
    daftarCabang: () => daftar("/api/cabang"),
    buatCabang: ({ nama, alamat }) => satu("POST", "/api/cabang", { nama: nama.trim(), alamat: alamat.trim() }),
    ubahCabang: (id, perubahan) => satu("PATCH", `/api/cabang/${idUrl(id)}`, perubahan),
    daftarTerminal: (idCabang) => daftar(`/api/cabang/${idUrl(idCabang)}/terminal`),
    buatTerminal: (idCabang, { nama }) => satu("POST", `/api/cabang/${idUrl(idCabang)}/terminal`, { nama: nama.trim() }),
    ubahTerminal: (id, perubahan) => satu("PATCH", `/api/terminal/${idUrl(id)}`, perubahan),
  };
}

function tabelAksi({ kolom: kolomTabel, baris, kosong }) {
  const kepala = kolomTabel.map((k) => `<th scope="col">${esc(k)}</th>`).join("");
  const isi = baris.length
    ? baris.map((b) => `<tr>${b.map((sel, i) => `<td data-label="${esc(kolomTabel[i])}">${sel}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${kolomTabel.length}">${esc(kosong)}</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

const status = (aktif) => (aktif ? "Aktif" : "Nonaktif");

function tombolStatus(aksi, item, sibuk) {
  return tombol({
    teks: item.aktif ? "Nonaktifkan" : "Aktifkan",
    disabled: sibuk,
    data: { aksi, id: item.id, aktif: String(item.aktif) },
  });
}

// state: {cabang: []|null, terminal: []|null, dipilih, galat, sibuk, form: {cabang, terminal}}
// form.*: {nilai: {nama, alamat?}, galat: {nama?, alamat?}}
export function htmlCabang(state) {
  const { cabang, terminal, dipilih, galat = "", sibuk = false, form } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (!cabang) {
    blok.push(panel({ isi: peringatan({ teks: "Memuat data cabang…" }) }));
    return blok.join("");
  }

  const terpilih = cabang.find((c) => c.id === dipilih);
  blok.push(deretanStat([
    { nilai: cabang.filter((c) => c.aktif).length, label: "Cabang aktif" },
    { nilai: terminal ? terminal.filter((t) => t.aktif).length : "–", label: `Terminal aktif${terpilih ? ` (${terpilih.nama})` : ""}` },
  ]));

  blok.push(panel({
    judul: "Daftar Cabang",
    isi: tabelAksi({
      kolom: ["Cabang", "Alamat", "Status", "Aksi"],
      kosong: "Belum ada cabang.",
      baris: cabang.map((c) => [
        esc(c.nama),
        esc(c.alamat || "–"),
        status(c.aktif),
        tombol({ teks: "Lihat terminal", disabled: sibuk, data: { aksi: "pilih", id: c.id } }) + tombolStatus("status-cabang", c, sibuk),
      ]),
    }),
  }));

  const fc = form.cabang;
  blok.push(panel({
    judul: "Tambah Cabang",
    isi: `<form id="form-cabang-baru" novalidate><div class="fields">${
      kolom({ id: "cabang-nama", label: "Nama cabang", nilai: fc.nilai.nama, galat: fc.galat.nama })
    }${
      kolom({ id: "cabang-alamat", label: "Alamat", nilai: fc.nilai.alamat, galat: fc.galat.alamat })
    }</div><div class="actions">${tombol({ teks: "Simpan Cabang", varian: "primary", tipe: "submit", disabled: sibuk })}</div></form>`,
  }));

  if (!terpilih) {
    blok.push(panel({ judul: "Terminal Kasir", isi: peringatan({ teks: "Tambahkan cabang terlebih dahulu untuk mengatur terminal kasir." }) }));
    return blok.join("");
  }

  const ft = form.terminal;
  blok.push(panel({
    judul: "Terminal Kasir",
    isi: `${kolom({ id: "pilih-cabang", label: "Cabang", opsi: cabang.map((c) => ({ nilai: c.id, teks: c.nama })), nilai: terpilih.id })}${
      terminal
        ? tabelAksi({
          kolom: ["Terminal", "Status", "Aksi"],
          kosong: "Cabang ini belum punya terminal kasir.",
          baris: terminal.map((t) => [esc(t.nama), status(t.aktif), tombolStatus("status-terminal", t, sibuk)]),
        })
        : peringatan({ teks: "Memuat terminal…" })
    }`,
  }));
  blok.push(panel({
    judul: `Tambah Terminal di ${terpilih.nama}`,
    isi: `<form id="form-terminal-baru" novalidate><div class="fields">${
      kolom({ id: "terminal-nama", label: "Nama terminal", nilai: ft.nilai.nama, galat: ft.galat.nama })
    }</div><div class="actions">${tombol({ teks: "Simpan Terminal", varian: "primary", tipe: "submit", disabled: sibuk || !terminal })}</div></form>`,
  }));
  return blok.join("");
}

export function stateAwal() {
  return {
    cabang: null,
    terminal: null,
    dipilih: null,
    galat: "",
    sibuk: false,
    form: {
      cabang: { nilai: { nama: "", alamat: "" }, galat: {} },
      terminal: { nilai: { nama: "" }, galat: {} },
    },
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak
// aktif lagi (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
export function pasangLayarCabang({ wadah, klien, saatSesiBerakhir, konfirmasi = (t) => globalThis.confirm?.(t) ?? true }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal();

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const { cabang, terminal } = state.form;
    cabang.nilai.nama = bacaIsian("cabang-nama") ?? cabang.nilai.nama;
    cabang.nilai.alamat = bacaIsian("cabang-alamat") ?? cabang.nilai.alamat;
    terminal.nilai.nama = bacaIsian("terminal-nama") ?? terminal.nilai.nama;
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
    akar.innerHTML = htmlCabang(state);
  }

  async function muatTerminal() {
    state.terminal = null;
    if (state.dipilih) {
      const id = state.dipilih;
      const daftar = await klien.daftarTerminal(id);
      if (state.dipilih === id) state.terminal = daftar;
    } else {
      state.terminal = [];
    }
  }
  async function muat() {
    state.cabang = await klien.daftarCabang();
    if (!state.cabang.some((c) => c.id === state.dipilih)) state.dipilih = state.cabang[0]?.id ?? null;
    await muatTerminal();
  }

  async function jalankan(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    state.sibuk = true;
    state.galat = "";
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
      gambar();
    }
  }

  function pilihCabang(id) {
    if (!id || id === state.dipilih) return;
    state.dipilih = id;
    state.form.terminal = { nilai: { nama: "" }, galat: {} };
    kosongkan("terminal-nama");
    jalankan(muatTerminal);
  }

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    const aktif = el.dataset.aktif === "true";
    if (aksi === "pilih") {
      pilihCabang(id);
    } else if (aksi === "status-cabang" || aksi === "status-terminal") {
      const objek = aksi === "status-cabang" ? "cabang" : "terminal";
      if (aktif && !konfirmasi(`Nonaktifkan ${objek} ini?`)) return;
      jalankan(async () => {
        if (objek === "cabang") await klien.ubahCabang(id, { aktif: !aktif });
        else await klien.ubahTerminal(id, { aktif: !aktif });
        await muat();
      });
    }
  });

  akar.addEventListener("change", (e) => {
    if (e.target.id === "pilih-cabang") pilihCabang(e.target.value);
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    simpanIsian();
    if (e.target.id === "form-cabang-baru") {
      const fc = state.form.cabang;
      fc.galat = validasiCabang(fc.nilai, state.cabang);
      if (Object.keys(fc.galat).length) return gambar();
      jalankan(async () => {
        await klien.buatCabang(fc.nilai);
        fc.nilai = { nama: "", alamat: "" };
        kosongkan("cabang-nama", "cabang-alamat");
        await muat();
      });
    } else if (e.target.id === "form-terminal-baru") {
      const ft = state.form.terminal;
      ft.galat = validasiTerminal(ft.nilai, state.terminal ?? []);
      if (Object.keys(ft.galat).length) return gambar();
      jalankan(async () => {
        await klien.buatTerminal(state.dipilih, ft.nilai);
        ft.nilai = { nama: "" };
        kosongkan("terminal-nama");
        await muatTerminal();
      });
    }
  });

  jalankan(muat);
  return akar;
}
