import assert from "node:assert/strict";
import test from "node:test";
import {
  GalatApi, htmlCabang, klienCabang, stateAwal, validasiCabang, validasiTerminal,
} from "../app/cabang.js";

function fetchPalsu(status, body) {
  const panggilan = [];
  const fn = async (url, opsi) => {
    panggilan.push({ url, opsi });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  fn.panggilan = panggilan;
  return fn;
}

test("validasiCabang: wajib, panjang maksimal, dan nama unik (tanpa beda huruf)", () => {
  assert.deepEqual(Object.keys(validasiCabang({ nama: "  ", alamat: "" })), ["nama"]);
  assert.deepEqual(Object.keys(validasiCabang({ nama: "x".repeat(61), alamat: "y".repeat(201) })).sort(), ["alamat", "nama"]);
  assert.match(validasiCabang({ nama: " toko utama ", alamat: "" }, [{ nama: "Toko Utama" }]).nama, /sudah dipakai/);
  assert.deepEqual(validasiCabang({ nama: "Cabang 2", alamat: "Jl. Mawar 1" }, [{ nama: "Toko Utama" }]), {});
});

test("validasiTerminal: wajib dan unik per cabang", () => {
  assert.deepEqual(Object.keys(validasiTerminal({ nama: "" })), ["nama"]);
  assert.match(validasiTerminal({ nama: "kasir 1" }, [{ nama: "Kasir 1" }]).nama, /sudah dipakai/);
  assert.deepEqual(validasiTerminal({ nama: "Kasir 2" }, [{ nama: "Kasir 1" }]), {});
});

test("klien mengirim token dan memetakan daftar cabang", async () => {
  const f = fetchPalsu(200, [{ id: 1, nama: "Toko Utama", alamat: "Sidoarjo", aktif: true }, { id: 2, nama: "Cabang 2", aktif: false }, { nama: "tanpa id" }]);
  const hasil = await klienCabang({ token: "tkn", fetchImpl: f }).daftarCabang();
  assert.equal(f.panggilan[0].url, "/api/cabang");
  assert.equal(f.panggilan[0].opsi.method, "GET");
  assert.equal(f.panggilan[0].opsi.headers.Authorization, "Bearer tkn");
  assert.deepEqual(hasil, [
    { id: "1", nama: "Toko Utama", alamat: "Sidoarjo", aktif: true },
    { id: "2", nama: "Cabang 2", alamat: "", aktif: false },
  ]);
});

test("klien: buat, ubah, dan terminal memakai rute dan body yang benar", async () => {
  const f = fetchPalsu(200, { id: "9", nama: "Kasir 2", aktif: true });
  const k = klienCabang({ token: "t", fetchImpl: f, baseUrl: "http://api" });
  await k.buatCabang({ nama: " Cabang 2 ", alamat: " Jl. A " });
  await k.ubahCabang("a/b", { aktif: false });
  await k.daftarTerminal("7").catch(() => {});
  await k.buatTerminal("7", { nama: " Kasir 2 " });
  await k.ubahTerminal("9", { aktif: false });
  const [a, b, c, d, e] = f.panggilan;
  assert.equal(a.url, "http://api/api/cabang");
  assert.equal(a.opsi.method, "POST");
  assert.deepEqual(JSON.parse(a.opsi.body), { nama: "Cabang 2", alamat: "Jl. A" });
  assert.equal(a.opsi.headers["Content-Type"], "application/json");
  assert.equal(b.url, "http://api/api/cabang/a%2Fb");
  assert.equal(b.opsi.method, "PATCH");
  assert.deepEqual(JSON.parse(b.opsi.body), { aktif: false });
  assert.equal(c.url, "http://api/api/cabang/7/terminal");
  assert.equal(d.url, "http://api/api/cabang/7/terminal");
  assert.deepEqual(JSON.parse(d.opsi.body), { nama: "Kasir 2" });
  assert.equal(e.url, "http://api/api/terminal/9");
  assert.equal(e.opsi.method, "PATCH");
});

test("klien: galat 401/403/409, server, jaringan, dan respons tidak valid", async () => {
  const k = (fetchImpl) => klienCabang({ token: "t", fetchImpl });
  await assert.rejects(k(fetchPalsu(401, {})).daftarCabang(), (e) => e instanceof GalatApi && e.status === 401 && /Sesi berakhir/.test(e.message));
  await assert.rejects(k(fetchPalsu(403, {})).daftarCabang(), /hak akses/);
  await assert.rejects(k(fetchPalsu(409, {})).buatCabang({ nama: "A", alamat: "" }), /bentrok/);
  await assert.rejects(k(fetchPalsu(500, {})).daftarCabang(), /Permintaan gagal/);
  await assert.rejects(k(async () => { throw new TypeError("x"); }).daftarCabang(), /terhubung/);
  await assert.rejects(k(fetchPalsu(200, { bukan: "array" })).daftarCabang(), /tidak valid/);
  await assert.rejects(k(fetchPalsu(200, {})).buatCabang({ nama: "A", alamat: "" }), /tidak valid/);
});

test("htmlCabang: memuat, daftar, dan teks pengguna ter-escape", () => {
  const awal = stateAwal();
  assert.match(htmlCabang(awal), /Memuat data cabang/);

  const state = {
    ...stateAwal(),
    cabang: [{ id: "1", nama: "<b>Utama</b>", alamat: "", aktif: true }, { id: "2", nama: "Cabang 2", alamat: "Jl. A", aktif: false }],
    terminal: [{ id: "5", nama: "Kasir 1", aktif: true }],
    dipilih: "1",
    galat: "Gagal <x>",
  };
  const html = htmlCabang(state);
  assert.doesNotMatch(html, /<b>Utama/);
  assert.match(html, /&lt;b&gt;Utama&lt;\/b&gt;/);
  assert.match(html, /Gagal &lt;x&gt;/);
  assert.match(html, /data-aksi="status-cabang" data-id="2" data-aktif="false">Aktifkan</);
  assert.match(html, /data-aksi="status-cabang" data-id="1" data-aktif="true">Nonaktifkan</);
  assert.match(html, /data-aksi="status-terminal" data-id="5" data-aktif="true">Nonaktifkan</);
  assert.match(html, /<option value="1" selected>/);
  assert.match(html, /id="form-cabang-baru"/);
  assert.match(html, /id="form-terminal-baru"/);
  // Id kolom tidak boleh bentrok dengan formulir login (#cabang, #terminal).
  assert.doesNotMatch(html, /id="(cabang|terminal)"/);
});

test("htmlCabang: tanpa cabang, terminal tidak bisa ditambah; galat formulir tampil", () => {
  const state = { ...stateAwal(), cabang: [], terminal: [] };
  state.form.cabang.galat = { nama: "Nama cabang wajib diisi." };
  const html = htmlCabang(state);
  assert.match(html, /Belum ada cabang\./);
  assert.match(html, /Nama cabang wajib diisi\./);
  assert.match(html, /Tambahkan cabang terlebih dahulu/);
  assert.doesNotMatch(html, /form-terminal-baru/);
});
