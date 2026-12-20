import { PERAN, peranValid } from "./auth.js";
import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, kolom, panel, peringatan, tombol } from "./komponen.js";

export const MAKS_NAMA = 60;
export const MIN_USERNAME = 3;
export const MAKS_USERNAME = 32;
export const MIN_SANDI = 8;
export const MAKS_SANDI = 72;
const POLA_USERNAME = /^[a-z0-9._-]+$/i;
const POLA_PIN = /^\d{4,6}$/;

const sama = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export function galatPin(pin, wajib) {
  const p = String(pin ?? "");
  if (!p) return wajib ? "PIN supervisor wajib diisi." : "";
  return POLA_PIN.test(p) ? "" : "PIN harus 4–6 digit angka.";
}

// PIN hanya relevan untuk Kepala Toko (approval void/refund); untuk peran lain diabaikan.
export function validasiPengguna({ nama, username, sandi, peran, pin }, ada = []) {
  const galat = {};
  const n = String(nama ?? "").trim();
  if (!n) galat.nama = "Nama wajib diisi.";
  else if (n.length > MAKS_NAMA) galat.nama = `Nama maksimal ${MAKS_NAMA} karakter.`;

  const u = String(username ?? "").trim();
  if (!u) galat.username = "Nama pengguna wajib diisi.";
  else if (u.length < MIN_USERNAME || u.length > MAKS_USERNAME) galat.username = `Nama pengguna ${MIN_USERNAME}–${MAKS_USERNAME} karakter.`;
  else if (!POLA_USERNAME.test(u)) galat.username = "Nama pengguna hanya boleh huruf, angka, titik, garis bawah, dan strip.";
  else if (ada.some((p) => sama(p.username, u))) galat.username = "Nama pengguna sudah dipakai.";

  const s = String(sandi ?? "");
  if (!s) galat.sandi = "Kata sandi wajib diisi.";
  else if (s.length < MIN_SANDI) galat.sandi = `Kata sandi minimal ${MIN_SANDI} karakter.`;
  else if (s.length > MAKS_SANDI) galat.sandi = `Kata sandi maksimal ${MAKS_SANDI} karakter.`;

  if (!peranValid(peran)) galat.peran = "Peran wajib dipilih.";
  const gp = galatPin(pin, peran === "kepala_toko");
  if (gp) galat.pin = gp;
  return galat;
}

export function validasiPin({ id, pin }) {
  const galat = {};
  if (!String(id ?? "").trim()) galat.id = "Pilih Kepala Toko.";
  const gp = galatPin(pin, true);
  if (gp) galat.pin = gp;
  return galat;
}

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null) return null;
  if (typeof item.nama !== "string" || typeof item.username !== "string" || !peranValid(item.peran)) return null;
  return { id: String(item.id), nama: item.nama, username: item.username, peran: item.peran, aktif: item.aktif !== false, punyaPin: item.punyaPin === true };
}

// Kontrak API (dikerjakan task backend); hanya Owner yang boleh memakainya, dan
// server tetap yang menegakkan hak akses. Semua permintaan membawa
// `Authorization: Bearer <token>`. PIN dan kata sandi hanya dikirim, tidak pernah
// dikembalikan: server cukup memberi `punyaPin` (sudah/belum ada PIN).
//   GET   /api/pengguna              200 [{id, nama, username, peran, aktif, punyaPin}]
//   POST  /api/pengguna              {nama, username, password, peran, pin?} -> 201 pengguna
//   PATCH /api/pengguna/:id          {peran?, aktif?} -> 200 pengguna
//   PUT   /api/pengguna/:id/pin      {pin} -> 200 pengguna   (hanya untuk Kepala Toko)
export function klienPengguna({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  async function satu(metode, path, body) {
    const item = normalisasi(await panggil(metode, path, body));
    if (!item) throw new GalatApi("Respons server tidak valid.", 200);
    return item;
  }

  const idUrl = (id) => encodeURIComponent(id);
  return {
    async daftarPengguna() {
      const data = await panggil("GET", "/api/pengguna");
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      return data.map(normalisasi).filter(Boolean);
    },
    buatPengguna: ({ nama, username, sandi, peran, pin }) => satu("POST", "/api/pengguna", {
      nama: nama.trim(),
      username: username.trim(),
      password: sandi,
      peran,
      ...(peran === "kepala_toko" ? { pin } : {}),
    }),
    ubahPengguna: (id, perubahan) => satu("PATCH", `/api/pengguna/${idUrl(id)}`, perubahan),
    aturPin: (id, pin) => satu("PUT", `/api/pengguna/${idUrl(id)}/pin`, { pin }),
  };
}

const opsiPeran = (terpilih) => Object.entries(PERAN)
  .map(([nilai, teks]) => `<option value="${esc(nilai)}"${nilai === terpilih ? " selected" : ""}>${esc(teks)}</option>`)
  .join("");

function pilihanPeranBaris(p, sibuk) {
  return `<select aria-label="Peran ${esc(p.nama)}" data-aksi="peran" data-id="${esc(p.id)}"${sibuk ? " disabled" : ""}>${opsiPeran(p.peran)}</select>`;
}

function statusPin(p) {
  if (p.peran !== "kepala_toko") return "–";
  return p.punyaPin ? "Sudah diatur" : "Belum diatur";
}

function tabelPengguna(daftar, sibuk) {
  const judul = ["Nama", "Nama pengguna", "Peran", "PIN supervisor", "Status", "Aksi"];
  const kepala = judul.map((k) => `<th scope="col">${esc(k)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((p) => {
      const sel = [
        esc(p.nama),
        esc(p.username),
        pilihanPeranBaris(p, sibuk),
        statusPin(p),
        p.aktif ? "Aktif" : "Nonaktif",
        tombol({ teks: p.aktif ? "Nonaktifkan" : "Aktifkan", disabled: sibuk, data: { aksi: "status-pengguna", id: p.id, aktif: String(p.aktif) } }),
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Belum ada pengguna.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

// Kepala Toko aktif yang bisa diberi PIN; target PIN bawaan = yang pertama.
const kandidatPin = (pengguna) => pengguna.filter((p) => p.peran === "kepala_toko" && p.aktif);

// state: {pengguna: []|null, galat, sibuk, form: {baru, pin}}
// form.*: {nilai, galat}. Id kolom tidak boleh bentrok dengan formulir login.
export function htmlPengguna(state) {
  const { pengguna, galat = "", sibuk = false, form } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (!pengguna) {
    blok.push(panel({ isi: peringatan({ teks: "Memuat data pengguna…" }) }));
    return blok.join("");
  }

  const aktif = pengguna.filter((p) => p.aktif);
  blok.push(deretanStat([
    { nilai: aktif.length, label: "Pengguna aktif" },
    { nilai: aktif.filter((p) => p.peran === "kepala_toko" && !p.punyaPin).length, label: "Kepala Toko tanpa PIN" },
  ]));
  blok.push(panel({ judul: "Daftar Pengguna", isi: tabelPengguna(pengguna, sibuk) }));

  const fb = form.baru;
  const tombolSimpan = (teks, disabled) => `<div class="actions">${tombol({ teks, varian: "primary", tipe: "submit", disabled })}</div>`;
  blok.push(panel({
    judul: "Tambah Pengguna",
    isi: `<form id="form-pengguna-baru" novalidate><div class="fields">${
      kolom({ id: "pengguna-nama", label: "Nama", nilai: fb.nilai.nama, galat: fb.galat.nama })
    }${
      kolom({ id: "pengguna-username", label: "Nama pengguna", nilai: fb.nilai.username, galat: fb.galat.username })
    }${
      kolom({ id: "pengguna-sandi", label: "Kata sandi", tipe: "password", nilai: fb.nilai.sandi, galat: fb.galat.sandi })
    }${
      kolom({ id: "pengguna-peran", label: "Peran", opsi: Object.entries(PERAN).map(([nilai, teks]) => ({ nilai, teks })), nilai: fb.nilai.peran, galat: fb.galat.peran })
    }${
      kolom({ id: "pengguna-pin", label: "PIN supervisor (khusus Kepala Toko)", tipe: "password", nilai: fb.nilai.pin, galat: fb.galat.pin })
    }</div>${tombolSimpan("Simpan Pengguna", sibuk)}</form>`,
  }));

  const kandidat = kandidatPin(pengguna);
  const fp = form.pin;
  const target = kandidat.find((p) => p.id === fp.nilai.id)?.id ?? kandidat[0]?.id ?? "";
  blok.push(panel({
    judul: "PIN Supervisor",
    isi: kandidat.length
      ? `<form id="form-pin" novalidate><div class="fields">${
        kolom({ id: "pin-target", label: "Kepala Toko", opsi: kandidat.map((p) => ({ nilai: p.id, teks: `${p.nama} (${p.username})` })), nilai: target, galat: fp.galat.id })
      }${
        kolom({ id: "pin-baru", label: "PIN baru (4–6 digit)", tipe: "password", nilai: fp.nilai.pin, galat: fp.galat.pin })
      }</div>${tombolSimpan("Simpan PIN", sibuk)}</form>`
      : peringatan({ teks: "Belum ada Kepala Toko aktif. Tambahkan pengguna dengan peran Kepala Toko untuk mengatur PIN supervisor." }),
  }));
  return blok.join("");
}

export function stateAwal() {
  return {
    pengguna: null,
    galat: "",
    sibuk: false,
    form: {
      baru: { nilai: { nama: "", username: "", sandi: "", peran: "kasir", pin: "" }, galat: {} },
      pin: { nilai: { id: "", pin: "" }, galat: {} },
    },
  };
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak
// aktif lagi (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
export function pasangLayarPengguna({ wadah, klien, saatSesiBerakhir, konfirmasi = (t) => globalThis.confirm?.(t) ?? true }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal();

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const { baru, pin } = state.form;
    baru.nilai.nama = bacaIsian("pengguna-nama") ?? baru.nilai.nama;
    baru.nilai.username = bacaIsian("pengguna-username") ?? baru.nilai.username;
    baru.nilai.sandi = bacaIsian("pengguna-sandi") ?? baru.nilai.sandi;
    baru.nilai.peran = bacaIsian("pengguna-peran") ?? baru.nilai.peran;
    baru.nilai.pin = bacaIsian("pengguna-pin") ?? baru.nilai.pin;
    pin.nilai.id = bacaIsian("pin-target") ?? pin.nilai.id;
    pin.nilai.pin = bacaIsian("pin-baru") ?? pin.nilai.pin;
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
    akar.innerHTML = htmlPengguna(state);
  }

  const muat = async () => { state.pengguna = await klien.daftarPengguna(); };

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

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el) || el.dataset.aksi !== "status-pengguna") return;
    const { id } = el.dataset;
    const aktif = el.dataset.aktif === "true";
    if (aktif && !konfirmasi("Nonaktifkan pengguna ini? Pengguna tidak akan bisa masuk lagi.")) return;
    jalankan(async () => {
      await klien.ubahPengguna(id, { aktif: !aktif });
      await muat();
    });
  });

  akar.addEventListener("change", (e) => {
    const el = e.target;
    if (el.dataset?.aksi !== "peran") return;
    const p = state.pengguna?.find((x) => x.id === el.dataset.id);
    if (!p || p.peran === el.value) return;
    if (!konfirmasi(`Ubah peran ${p.nama} dari ${PERAN[p.peran]} menjadi ${PERAN[el.value]}?`)) {
      el.value = p.peran;
      return;
    }
    jalankan(async () => {
      await klien.ubahPengguna(p.id, { peran: el.value });
      await muat();
    });
  });

  akar.addEventListener("submit", (e) => {
    e.preventDefault();
    simpanIsian();
    if (e.target.id === "form-pengguna-baru") {
      const fb = state.form.baru;
      fb.galat = validasiPengguna(fb.nilai, state.pengguna ?? []);
      if (Object.keys(fb.galat).length) return gambar();
      jalankan(async () => {
        await klien.buatPengguna(fb.nilai);
        fb.nilai = { nama: "", username: "", sandi: "", peran: "kasir", pin: "" };
        kosongkan("pengguna-nama", "pengguna-username", "pengguna-sandi", "pengguna-pin");
        const peran = akar.querySelector("#pengguna-peran");
        if (peran) peran.value = "kasir";
        await muat();
      });
    } else if (e.target.id === "form-pin") {
      const fp = state.form.pin;
      fp.galat = validasiPin(fp.nilai);
      if (Object.keys(fp.galat).length) return gambar();
      jalankan(async () => {
        await klien.aturPin(fp.nilai.id, fp.nilai.pin);
        fp.nilai.pin = "";
        kosongkan("pin-baru");
        await muat();
      });
    }
  });

  jalankan(muat);
  return akar;
}
