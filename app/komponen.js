// Komponen dasar UI. Setiap fungsi mengembalikan string HTML; semua teks
// dari pemanggil di-escape, kecuali parameter `isi` yang harus berupa HTML
// hasil komponen lain.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(nilai) {
  return String(nilai ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
}

// 43400 -> "Rp43.400"
export function formatRupiah(angka) {
  const n = Math.round(Number(angka));
  if (!Number.isFinite(n)) return "Rp0";
  const digit = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}Rp${digit}`;
}

function atribut(pasangan) {
  return pasangan
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
    .join("");
}

// data: {aksi: "x"} -> data-aksi="x" (nilai di-escape).
// label: nama untuk pembaca layar bila teks tombol kurang jelas (mis. "+", "Hapus").
export function tombol({ teks, varian = "", tipe = "button", id, disabled = false, label, data = {} }) {
  const kelas = ["btn", varian].filter(Boolean).join(" ");
  const dataAttr = Object.entries(data).map(([k, v]) => [`data-${k}`, v]);
  return `<button${atribut([["type", tipe], ["id", id], ["class", kelas], ["aria-label", label], ["disabled", disabled], ...dataAttr])}>${esc(teks)}</button>`;
}

// opsi: daftar string atau {nilai, teks}; bila ada, kolom berupa <select>.
export function kolom({ id, label, tipe = "text", opsi, nilai = "", galat = "", lebar = false }) {
  const kelas = lebar ? "field wide" : "field";
  let kontrol;
  if (opsi) {
    const item = opsi.map((o) => {
      const { nilai: v, teks } = typeof o === "object" ? o : { nilai: o, teks: o };
      return `<option${atribut([["value", v], ["selected", v === nilai]])}>${esc(teks)}</option>`;
    });
    kontrol = `<select${atribut([["id", id], ["name", id], ["aria-describedby", `galat-${id}`]])}>${item.join("")}</select>`;
  } else {
    kontrol = `<input${atribut([["id", id], ["name", id], ["type", tipe], ["value", nilai], ["aria-describedby", `galat-${id}`]])}>`;
  }
  return `<div class="${kelas}"><label for="${esc(id)}">${esc(label)}</label>${kontrol}<span class="galat" id="galat-${esc(id)}" role="alert">${esc(galat)}</span></div>`;
}

export function panel({ judul, isi = "" }) {
  return `<section class="panel">${judul ? `<h3 class="block-title">${esc(judul)}</h3>` : ""}${isi}</section>`;
}

export function stat({ nilai, label }) {
  return `<div class="stat"><b>${esc(nilai)}</b><span>${esc(label)}</span></div>`;
}

export function deretanStat(daftar) {
  return `<div class="stats">${daftar.map(stat).join("")}</div>`;
}

export function peringatan({ judul, teks }) {
  return `<div class="alert" role="status">${judul ? `<b>${esc(judul)}</b>` : ""}${esc(teks)}</div>`;
}

// kolomTabel: [{kunci, judul}]; baris: [{[kunci]: nilai}].
// `data-label` dipakai CSS untuk menumpuk baris menjadi kartu di layar HP.
export function tabel({ kolom: kolomTabel, baris, kosong = "Belum ada data." }) {
  const kepala = kolomTabel.map((k) => `<th scope="col">${esc(k.judul)}</th>`).join("");
  const isi = baris.length
    ? baris
      .map((b) => `<tr>${kolomTabel.map((k) => `<td data-label="${esc(k.judul)}">${esc(b[k.kunci])}</td>`).join("")}</tr>`)
      .join("")
    : `<tr><td colspan="${kolomTabel.length}">${esc(kosong)}</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table></div>`;
}

export function tab({ item, aktif }) {
  const daftar = item.map((t) => {
    const pilih = t.id === aktif;
    return `<button${atribut([["type", "button"], ["role", "tab"], ["data-tab", t.id], ["aria-selected", String(pilih)]])}>${esc(t.judul)}</button>`;
  });
  return `<div class="tabs" role="tablist">${daftar.join("")}</div>`;
}
