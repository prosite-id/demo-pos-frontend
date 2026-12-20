import {
  CABANG, PERAN, TERMINAL, bacaSesi, hapusSesi, layarAktif, login, menuUntukPeran, simpanSesi, validasiLogin,
} from "./auth.js";
import { klienBayar } from "./bayar.js";
import { klienCabang, pasangLayarCabang } from "./cabang.js";
import { klienDashboard, pasangLayarDashboard } from "./dashboard.js";
import { klienKatalog, pasangLayarKasir } from "./keranjang.js";
import { panel, peringatan } from "./komponen.js";
import { klienPengguna, pasangLayarPengguna } from "./pengguna.js";
import { klienPenyesuaian } from "./penyesuaian.js";
import { klienPo, pasangLayarPo } from "./po.js";
import { klienProduk } from "./produk.js";
import { klienPromo, pasangLayarMaster } from "./promo.js";
import { klienRiwayat, pasangLayarRiwayat } from "./riwayat.js";
import { klienShift, pasangLayarShift } from "./shift.js";
import { klienStok, pasangLayarStok } from "./stok.js";
import { klienStokMin, pasangPeringatanStokMin } from "./stokmin.js";
import { klienTahan } from "./tahan.js";
import { klienTransfer } from "./transfer.js";
import { klienVoidRefund, pasangLayarVoidRefund } from "./voidrefund.js";

const $ = (id) => document.getElementById(id);
const store = window.sessionStorage;
const PERAN_PERINGATAN_STOK = ["kepala_toko", "owner"];

function isiPilihan(select, opsi) {
  select.replaceChildren(...opsi.map((o) => new Option(o, o)));
}

function tampilkanGalat(galat) {
  for (const f of ["username", "password", "cabang", "terminal"]) {
    $(`galat-${f}`).textContent = galat[f] ?? "";
  }
}

function layarDariHash() {
  return location.hash.replace(/^#/, "");
}

function renderApp(sesi) {
  const aktif = layarAktif(sesi.peran, layarDariHash());
  $("halaman-login").hidden = true;
  $("halaman-app").hidden = false;
  $("info-pengguna").textContent = `${sesi.nama} · ${PERAN[sesi.peran]}${sesi.terminal ? ` · ${sesi.terminal}` : ""} · ${sesi.cabang}`;

  const nav = $("menu");
  nav.replaceChildren(
    ...menuUntukPeran(sesi.peran).map((l) => {
      const a = document.createElement("a");
      a.href = `#${l.id}`;
      a.textContent = l.judul;
      if (l.id === aktif?.id) a.setAttribute("aria-current", "page");
      return a;
    }),
  );

  $("judul-layar").textContent = aktif?.judul ?? "Tidak ada menu";
  $("tujuan-layar").textContent = aktif?.tujuan ?? "Peran ini belum memiliki layar.";
  const saatSesiBerakhir = () => {
    hapusSesi(store);
    location.hash = "";
    render();
  };
  // Kepala Toko dan Owner diperingatkan di layar mana pun; layar Stok sudah menampilkannya sendiri.
  if (PERAN_PERINGATAN_STOK.includes(sesi.peran) && aktif && aktif.id !== "stok") {
    pasangPeringatanStokMin({ wadah: $("peringatan-stok"), klien: klienStokMin({ token: sesi.token }), saatSesiBerakhir });
  } else {
    $("peringatan-stok").replaceChildren();
  }
  if (aktif?.id === "cabang") {
    pasangLayarCabang({ wadah: $("isi-layar"), klien: klienCabang({ token: sesi.token }), saatSesiBerakhir });
  } else if (aktif?.id === "dashboard") {
    pasangLayarDashboard({
      wadah: $("isi-layar"),
      klien: klienDashboard({ token: sesi.token }),
      klienCabang: klienCabang({ token: sesi.token }),
      saatSesiBerakhir,
    });
  } else if (aktif?.id === "pengguna") {
    pasangLayarPengguna({ wadah: $("isi-layar"), klien: klienPengguna({ token: sesi.token }), saatSesiBerakhir });
  } else if (aktif?.id === "master") {
    pasangLayarMaster({
      wadah: $("isi-layar"),
      klienProduk: klienProduk({ token: sesi.token }),
      klien: klienPromo({ token: sesi.token }),
      saatSesiBerakhir,
    });
  } else if (aktif?.id === "riwayat") {
    pasangLayarRiwayat({
      wadah: $("isi-layar"), klien: klienRiwayat({ token: sesi.token }), profil: { cabang: sesi.cabang }, saatSesiBerakhir,
    });
  } else if (aktif?.id === "stok") {
    pasangLayarStok({
      wadah: $("isi-layar"),
      klien: klienStok({ token: sesi.token }),
      klienTransfer: klienTransfer({ token: sesi.token }),
      klienPenyesuaian: klienPenyesuaian({ token: sesi.token }),
      profil: { cabang: sesi.cabang },
      saatSesiBerakhir,
    });
  } else if (aktif?.id === "po") {
    pasangLayarPo({ wadah: $("isi-layar"), klien: klienPo({ token: sesi.token }), saatSesiBerakhir });
  } else if (aktif?.id === "void-refund") {
    pasangLayarVoidRefund({ wadah: $("isi-layar"), klien: klienVoidRefund({ token: sesi.token }), saatSesiBerakhir });
  } else if (aktif?.id === "kasir") {
    // Keranjang hanya tampil selama ada shift terbuka; shift ditutup berarti keranjang dikosongkan.
    const wadahKasir = document.createElement("div");
    const wadahShift = document.createElement("div");
    wadahKasir.hidden = true;
    $("isi-layar").replaceChildren(wadahKasir, wadahShift);
    let layarShift;
    const kasir = pasangLayarKasir({
      wadah: wadahKasir,
      klien: klienKatalog({ token: sesi.token }),
      klienTahan: klienTahan({ token: sesi.token }),
      klienBayar: klienBayar({ token: sesi.token }),
      profil: { cabang: sesi.cabang, kasir: sesi.nama },
      saatSesiBerakhir,
      saatTahanBerubah: (jumlah) => layarShift?.setDitahan(jumlah),
    });
    layarShift = pasangLayarShift({
      wadah: wadahShift,
      klien: klienShift({ token: sesi.token }),
      terminal: sesi.terminal,
      saatSesiBerakhir,
      // Keranjang dikunci selama permintaan shift berjalan agar barang yang ditambah tidak ikut terhapus.
      saatSibuk: (sibuk) => { wadahKasir.inert = sibuk; },
      saatShiftBerubah: (shift) => {
        wadahKasir.hidden = !shift;
        if (shift) kasir.muatTahan();
        else kasir.kosongkan();
      },
      peringatanTutup: () => (kasir.kosong() ? "" : " Keranjang yang belum dibayar akan dikosongkan."),
    });
  } else {
    // Isi layar lain dikerjakan task berikutnya dengan komponen dari komponen.js.
    $("isi-layar").innerHTML = aktif ? panel({ isi: peringatan({ teks: "Isi layar ini belum tersedia." }) }) : "";
  }
  if (aktif && layarDariHash() !== aktif.id) history.replaceState(null, "", `#${aktif.id}`);
}

function renderLogin() {
  $("halaman-app").hidden = true;
  $("halaman-login").hidden = false;
  $("form-login").reset();
  tampilkanGalat({});
  $("galat-form").textContent = "";
}

function render() {
  const sesi = bacaSesi(store);
  if (sesi) renderApp(sesi);
  else renderLogin();
}

isiPilihan($("cabang"), CABANG);
isiPilihan($("terminal"), TERMINAL);

$("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = {
    username: $("username").value.trim(),
    password: $("password").value,
    cabang: $("cabang").value,
    terminal: $("terminal").value,
  };
  const galat = validasiLogin(data);
  tampilkanGalat(galat);
  $("galat-form").textContent = "";
  if (Object.keys(galat).length) return;

  const tombol = $("tombol-masuk");
  tombol.disabled = true;
  try {
    const sesi = await login(data);
    // Terminal kasir hanya relevan untuk peran Kasir.
    if (sesi.peran !== "kasir") delete sesi.terminal;
    simpanSesi(store, sesi);
    location.hash = "";
    render();
  } catch (err) {
    $("galat-form").textContent = err.message;
  } finally {
    tombol.disabled = false;
  }
});

$("tombol-keluar").addEventListener("click", () => {
  hapusSesi(store);
  location.hash = "";
  render();
});

window.addEventListener("hashchange", render);
render();
