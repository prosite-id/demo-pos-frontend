import { GalatApi, pemanggilApi } from "./cabang.js";
import { deretanStat, esc, formatRupiah, kolom, panel, peringatan, tombol } from "./komponen.js";
import { galatPin } from "./pengguna.js";

export const MAKS_CATATAN = 200;
export const JENIS = Object.freeze({ void: "Void", refund: "Refund" });

export function validasiPersetujuan({ id, username, pin, catatan }) {
  const galat = {};
  if (!String(id ?? "").trim()) galat.id = "Pilih permintaan yang akan diputuskan.";
  if (!String(username ?? "").trim()) galat.username = "Akun supervisor wajib diisi.";
  const gp = galatPin(pin, true);
  if (gp) galat.pin = gp;
  if (String(catatan ?? "").trim().length > MAKS_CATATAN) galat.catatan = `Catatan maksimal ${MAKS_CATATAN} karakter.`;
  return galat;
}

function normalisasi(item) {
  if (!item || item.id === undefined || item.id === null || !Object.hasOwn(JENIS, item.jenis)) return null;
  const nomor = typeof item.nomor === "string" ? item.nomor.trim() : "";
  const nominal = item.nominal === null || item.nominal === "" ? NaN : Number(item.nominal);
  if (!nomor || !Number.isFinite(nominal) || nominal <= 0) return null;
  return {
    id: String(item.id),
    nomor,
    jenis: item.jenis,
    nominal,
    kasir: typeof item.kasir === "string" ? item.kasir : "",
    alasan: typeof item.alasan === "string" ? item.alasan : "",
  };
}

// Kontrak API (dikerjakan task backend); hanya Kepala Toko yang boleh memakainya, dan server
// yang menegakkan hak akses, cakupan cabang, serta pemeriksaan akun/PIN supervisor. Semua
// permintaan membawa `Authorization: Bearer <token>`. Harga rupiah bulat.
//   GET  /api/void-refund?status=menunggu
//        -> 200 [{id, nomor, jenis: "void"|"refund", nominal, kasir?, alasan?}]
//   POST /api/void-refund/:id/setujui  {username, pin, catatan?} -> 200 permintaan
//   POST /api/void-refund/:id/tolak    {username, pin, catatan?} -> 200 permintaan
//        Akun/PIN supervisor salah atau tidak berhak -> 403 (401 hanya untuk sesi berakhir);
//        permintaan tidak ada atau sudah diputuskan -> 404/409.
// Satu entri tidak valid membuat seluruh daftar ditolak: permintaan tidak boleh hilang diam-diam.
export function klienVoidRefund({ token, fetchImpl = globalThis.fetch, baseUrl = "" }) {
  const panggil = pemanggilApi({ token, fetchImpl, baseUrl });
  const putuskan = (aksi) => ({ id, username, pin, catatan }) => {
    const isi = { username: username.trim(), pin };
    if (catatan.trim()) isi.catatan = catatan.trim();
    return panggil("POST", `/api/void-refund/${encodeURIComponent(id)}/${aksi}`, isi);
  };
  return {
    async daftar() {
      const data = await panggil("GET", "/api/void-refund?status=menunggu");
      if (!Array.isArray(data)) throw new GalatApi("Respons server tidak valid.", 200);
      return data.map((d) => {
        const p = normalisasi(d);
        if (!p) throw new GalatApi("Respons server tidak valid.", 200);
        return p;
      });
    },
    setujui: putuskan("setujui"),
    tolak: putuskan("tolak"),
  };
}

function tabelPermintaan(daftar, terpilih, sibuk) {
  const judul = ["No. Transaksi", "Jenis", "Nominal", "Kasir", "Alasan", "Aksi"];
  const kepala = judul.map((j) => `<th scope="col">${esc(j)}</th>`).join("");
  const isi = daftar.length
    ? daftar.map((p) => {
      const sel = [
        esc(p.nomor),
        esc(JENIS[p.jenis]),
        esc(formatRupiah(p.nominal)),
        esc(p.kasir || "–"),
        esc(p.alasan || "–"),
        p.id === terpilih
          ? "Dipilih"
          : tombol({ teks: "Pilih", varian: "kecil", label: `Pilih ${p.nomor}`, disabled: sibuk, data: { aksi: "vr-pilih", id: p.id } }),
      ];
      return `<tr>${sel.map((s, i) => `<td data-label="${esc(judul[i])}">${s}</td>`).join("")}</tr>`;
    }).join("")
    : `<tr><td colspan="${judul.length}">Tidak ada permintaan yang menunggu persetujuan.</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

// state: {daftar: null|[permintaan], galat, info, sibuk, terpilih: id|null, form: {username, pin, catatan}, galatForm}
// Id kolom tidak boleh bentrok dengan formulir login.
export function htmlVoidRefund(state) {
  const { daftar, form, galatForm = {}, galat = "", info = "", sibuk = false, terpilih = null } = state;
  const blok = [];
  if (galat) blok.push(peringatan({ judul: "Gagal", teks: galat }));
  if (info) blok.push(peringatan({ teks: info }));

  if (!daftar) {
    blok.push(panel({
      isi: peringatan({ teks: sibuk ? "Memuat permintaan void/refund…" : "Permintaan belum dimuat." })
        + `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "vr-muat" }, disabled: sibuk })}</div>`,
    }));
    return blok.join("");
  }

  blok.push(deretanStat([
    { nilai: daftar.length, label: "Menunggu persetujuan" },
    { nilai: formatRupiah(daftar.reduce((s, p) => s + p.nominal, 0)), label: "Total nominal" },
  ]));
  blok.push(panel({
    judul: "Menunggu Persetujuan",
    isi: tabelPermintaan(daftar, terpilih, sibuk)
      + `<div class="actions">${tombol({ teks: "Muat Ulang", data: { aksi: "vr-muat" }, disabled: sibuk })}</div>`,
  }));

  const dipilih = daftar.find((p) => p.id === terpilih);
  if (daftar.length) {
    const ringkas = dipilih
      ? peringatan({ judul: "Permintaan dipilih", teks: `${dipilih.nomor} · ${JENIS[dipilih.jenis]} · ${formatRupiah(dipilih.nominal)} · ${dipilih.alasan || "tanpa alasan"}` })
      : `<span class="galat" id="galat-vr-id" role="alert">${esc(galatForm.id ?? "")}</span>`;
    blok.push(panel({
      judul: "Persetujuan Supervisor",
      isi: `<form id="form-void-refund" novalidate>${ringkas}<div class="fields">${
        kolom({ id: "vr-username", label: "Akun supervisor", nilai: form.username, galat: galatForm.username })
      }${
        kolom({ id: "vr-pin", label: "PIN supervisor", tipe: "password", nilai: form.pin, galat: galatForm.pin })
      }${
        kolom({ id: "vr-catatan", label: "Catatan", nilai: form.catatan, galat: galatForm.catatan, lebar: true })
      }</div><div class="actions">${
        tombol({ teks: "Setujui", varian: "primary", disabled: sibuk, data: { aksi: "vr-setujui" } })
      }${
        tombol({ teks: "Tolak", disabled: sibuk, data: { aksi: "vr-tolak" } })
      }</div></form>`,
    }));
  }
  return blok.join("");
}

export function stateAwal() {
  return {
    daftar: null, galat: "", info: "", sibuk: false, terpilih: null, form: { username: "", pin: "", catatan: "" }, galatForm: {},
  };
}

const tidakPasti = (err) => err.status === 0 || err.status === 200 || err.status >= 500;

function pesanGalat(err) {
  if (err.status === 403) return "Akun atau PIN supervisor salah, atau akun itu tidak berhak menyetujui.";
  if (err.status === 404 || err.status === 409) return "Permintaan tidak ditemukan atau sudah diputuskan. Daftar dimuat ulang.";
  if (tidakPasti(err)) return `${err.message} Periksa daftar permintaan sebelum mencoba lagi.`;
  return err.message;
}

// Memasang layar ke `wadah`. Mengembalikan elemen akar; layar dianggap tidak aktif lagi
// (respons yang terlambat diabaikan) begitu akar itu lepas dari DOM.
export function pasangLayarVoidRefund({ wadah, klien, saatSesiBerakhir }) {
  const akar = wadah.ownerDocument.createElement("div");
  akar.className = "blocks";
  wadah.replaceChildren(akar);
  const state = stateAwal();

  const bacaIsian = (id) => akar.querySelector(`#${id}`)?.value;
  function simpanIsian() {
    const f = state.form;
    f.username = bacaIsian("vr-username") ?? f.username;
    f.pin = bacaIsian("vr-pin") ?? f.pin;
    f.catatan = bacaIsian("vr-catatan") ?? f.catatan;
  }
  // PIN tidak dibiarkan di layar setelah dicoba; kosongkan juga isian di DOM, kalau tidak
  // `simpanIsian` akan menimpa state dengan PIN lama.
  function kosongkanPin() {
    state.form.pin = "";
    const el = akar.querySelector("#vr-pin");
    if (el) el.value = "";
  }
  function gambar() {
    if (!akar.isConnected) return;
    simpanIsian();
    akar.innerHTML = htmlVoidRefund(state);
  }

  async function muat() {
    const daftar = await klien.daftar();
    if (!akar.isConnected) return;
    state.daftar = daftar;
    if (!daftar.some((p) => p.id === state.terpilih)) state.terpilih = null;
  }

  async function jalankan(kerja) {
    if (state.sibuk || !akar.isConnected) return;
    state.sibuk = true;
    state.galat = "";
    state.info = "";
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

  function putuskan(aksi, kataKerja) {
    if (state.sibuk) return;
    simpanIsian();
    state.galatForm = validasiPersetujuan({ ...state.form, id: state.terpilih });
    if (Object.keys(state.galatForm).length) return gambar();
    const p = state.daftar?.find((x) => x.id === state.terpilih);
    if (!p) return gambar();
    jalankan(async () => {
      try {
        await klien[aksi]({ id: p.id, ...state.form });
      } catch (err) {
        if (err.status === 401) throw err;
        kosongkanPin();
        // Server mungkin sudah memutuskan sebelum respons hilang, jadi daftar selalu dimuat ulang.
        await muat().catch(() => {});
        throw new GalatApi(pesanGalat(err), err.status);
      }
      state.terpilih = null;
      state.galatForm = {};
      state.form.catatan = "";
      kosongkanPin();
      const catatan = akar.querySelector("#vr-catatan");
      if (catatan) catatan.value = "";
      state.info = `Permintaan ${p.nomor} ${kataKerja}.`;
      await muat();
    });
  }

  akar.addEventListener("click", (e) => {
    const el = e.target.closest?.("button[data-aksi]");
    if (!el || !akar.contains(el)) return;
    const { aksi, id } = el.dataset;
    if (aksi === "vr-pilih") {
      if (state.sibuk) return;
      state.terpilih = id;
      state.galatForm = {};
      state.info = "";
      gambar();
    } else if (aksi === "vr-setujui") {
      putuskan("setujui", "disetujui");
    } else if (aksi === "vr-tolak") {
      putuskan("tolak", "ditolak");
    } else if (aksi === "vr-muat") {
      jalankan(muat);
    }
  });

  // Enter di isian tidak boleh memutuskan permintaan; hanya tombol Setujui/Tolak yang boleh.
  akar.addEventListener("submit", (e) => e.preventDefault());

  jalankan(muat);
  return akar;
}
