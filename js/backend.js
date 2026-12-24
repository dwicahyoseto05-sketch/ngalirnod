// Pengganti server untuk demo di GitHub Pages, yang tidak bisa menjalankan Node.js.
// Setiap perubahan menjadi satu kejadian di ntfy.sh. Tiap perangkat memutar ulang kejadian yang sama, jadi isinya ikut sama.
// Semua orang bisa membaca topik ini. Jangan dipakai untuk data sungguhan.
import { TOPIC, RELAY, KEYS, USERS, BASE } from './config.js';
import QRCode from './qrcode.js';

const DAY = 86400000, KEEP = 12 * 3600000;
const CATEGORIES = ['Kopi', 'Non-Kopi', 'Camilan'], RANK = { barista: 0, kasir: 1, pemilik: 2 };
const FROM = { diproses: 'baru', siap: 'diproses', selesai: 'siap' };
const bad = (msg, status = 400) => { throw Object.assign(new Error(msg), { status }); };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan penuh atau dimatikan */ } };

/* ---------- validasi ---------- */
function text(v, label, max, required = true) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) bad(`${label} wajib diisi.`);
  if (s.length > max) bad(`${label} maksimal ${max} karakter.`);
  return s;
}
function int(v, label, min, max) {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  if (!Number.isInteger(n) || n < min || n > max) bad(`${label} harus angka ${min}–${max}.`);
  return n;
}
const oneOf = (v, label, list) => list.includes(v) ? v : bad(`${label} tidak valid.`);
const date = (v, label) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : bad(`${label} tidak valid.`);
const image = (v) => !v ? '' : typeof v === 'string' && MENU_PHOTO.test(v) ? v : bad('Di versi demo, gambar baru tidak bisa diunggah.');
const MENU_PHOTO = new RegExp(`^${BASE}images/menu/[a-z-]+\\.jpg$`);
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d.getTime(); };

/* ---------- data awal ---------- */
const opened = Date.now();
function seed() {
  const m = (id, name, description, category, price, photo = '', featured = 0) => ({ id, name, description, category, price, photo: photo && `${BASE}images/menu/${photo}.jpg`, available: 1, featured, sample: 0 });
  const s = {
    menu: [m(1, 'Kopi Susu Ngalir', 'Espresso, susu, gula aren', 'Kopi', 18000, 'kopi-susu-ngalir', 1), m(2, 'Americano', 'Panas atau es', 'Kopi', 15000, 'americano'), m(3, 'Cafe Latte', 'Susu lembut', 'Kopi', 20000, 'cafe-latte'),
      m(4, 'Coklat Dingin', 'Coklat dan susu dingin', 'Non-Kopi', 18000, 'coklat-dingin'), m(5, 'Roti Bakar Coklat', 'Roti panggang, coklat leleh', 'Camilan', 16000), m(6, 'Pisang Goreng Keju', 'Pisang goreng, keju parut', 'Camilan', 17000)],
    promos: [{ id: 1, title: 'Diskon Kopi 10%', detail: 'Berlaku untuk semua menu kopi', type: 'persen', value: 10, category: 'Kopi', code: 'KOPI10', starts: ymd(new Date(opened - 7 * DAY)), ends: ymd(new Date(opened + 30 * DAY)), active: 1, main: 1 },
      { id: 2, title: 'Beli 2 Gratis 1', detail: 'Item termurah gratis', type: 'beli2gratis1', value: 0, category: 'Non-Kopi', code: 'COKLAT3', starts: ymd(new Date(opened - 7 * DAY)), ends: ymd(new Date(opened + 30 * DAY)), active: 1, main: 0 }],
    settings: { name: 'NGALIR. Coffee and Journey', whatsapp: '', address: 'Yogyakarta (alamat contoh)', photo: '', hours: { weekday: ['08:00', '22:00'], saturday: ['08:00', '23:00'], sunday: ['09:00', '22:00'] },
      payments: { kasir: true, qris: true, transfer: false }, qrisImage: '', bankInfo: '', prepMinutes: 10, tableCount: 12, qrSize: 6 },
    orders: [], menuId: 6, promoId: 2,
  };
  const add = (table, lines, created, status, paid, payment, note = '') => {
    const items = lines.map(([i, qty]) => ({ menu_id: s.menu[i].id, name: s.menu[i].name, category: s.menu[i].category, price: s.menu[i].price, qty }));
    const total = items.reduce((a, l) => a + l.price * l.qty, 0), id = s.orders.length + 1;
    s.orders.push({ id, token: `contoh-${id}`, table_no: table, note, payment, paid, status, subtotal: total, discount: 0, total, promo_code: '', created_at: created, items });
  };
  [3, 4, 3, 5, 4, 6, 5, 4, 5, 6, 5, 7, 8, 6].forEach((n, d) => {
    for (let k = 0; k < n; k++) add((d * 3 + k) % 12 + 1, [[0, 1 + k % 2], [(d + k) % 6, 1]].filter(([i], x) => !x || i), startOfDay(d - 14) + 10 * 3600000 + k * 1500000, 'selesai', 1, k % 2 ? 'qris' : 'kasir');
  });
  add(2, [[0, 2]], opened - 58 * 60000, 'selesai', 1, 'kasir');
  add(7, [[2, 1], [4, 1]], opened - 41 * 60000, 'selesai', 1, 'qris');
  add(9, [[1, 2]], opened - 12 * 60000, 'diproses', 1, 'kasir', 'es, tanpa gula');
  add(4, [[3, 1], [5, 1]], opened - 6 * 60000, 'baru', 0, 'kasir', 'kurang manis');
  return s;
}

/* ---------- aturan pesanan ---------- */
function promoStatus(p) {
  const t = ymd();
  if (p.ends < t) return 'Berakhir';
  if (!p.active) return 'Nonaktif';
  return p.starts > t ? 'Terjadwal' : 'Aktif';
}
function discountFor(lines, p) {
  const ok = lines.filter((l) => !p.category || l.category === p.category), sum = ok.reduce((a, l) => a + l.price * l.qty, 0);
  if (p.type === 'persen') return Math.round(sum * p.value / 100);
  if (p.type === 'potongan') return Math.min(p.value, sum);
  const units = ok.flatMap((l) => Array(l.qty).fill(l.price)).sort((a, b) => a - b);
  return units.slice(0, Math.floor(units.length / 3)).reduce((a, b) => a + b, 0);
}
function quote(s, body) {
  if (!Array.isArray(body.items) || !body.items.length) bad('Keranjang masih kosong.');
  if (body.items.length > 50) bad('Terlalu banyak item.');
  const qty = new Map();
  for (const i of body.items) { const id = int(i?.id, 'Menu', 1, 1e9); qty.set(id, (qty.get(id) || 0) + int(i.qty, 'Jumlah', 1, 50)); }
  const items = [...qty].map(([id, n]) => {
    const m = s.menu.find((x) => x.id === id) || bad('Ada menu yang sudah tidak dijual. Muat ulang halaman.', 409);
    if (!m.available) bad(`${m.name} sedang habis. Hapus dari keranjang dulu.`, 409);
    if (n > 50) bad('Jumlah maksimal 50 per menu.');
    return { menu_id: id, name: m.name, category: m.category, price: m.price, qty: n };
  });
  const subtotal = items.reduce((a, l) => a + l.price * l.qty, 0);
  let discount = 0, code = text(body.code, 'Kode voucher', 30, false);
  if (code) {
    const p = s.promos.find((x) => x.code === code.toUpperCase());
    if (!p || promoStatus(p) !== 'Aktif') bad('Kode voucher tidak berlaku.');
    discount = discountFor(items, p) || bad('Isi keranjang belum memenuhi syarat voucher ini.');
    code = p.code;
  }
  return { items, subtotal, discount, total: subtotal - discount, code };
}

/* ---------- kejadian: satu-satunya cara mengubah data, isinya selalu divalidasi ulang ---------- */
const find = (list, id, label) => list.find((x) => x.id === Number(id)) || bad(`${label} tidak ditemukan.`, 404);
const APPLY = {
  order(s, e, at) {
    if (!/^[a-f0-9]{32}$/.test(e.token) || s.orders.some((o) => o.token === e.token)) bad('Pesanan tidak valid.');
    const table = e.table ? int(e.table, 'Nomor meja', 1, s.settings.tableCount) : null;
    const payment = oneOf(e.payment, 'Metode pembayaran', Object.keys(s.settings.payments).filter((k) => s.settings.payments[k]));
    const note = text(e.note, 'Catatan', 200, false), q = quote(s, e);
    s.orders.push({ id: s.orders.length + 1, token: e.token, table_no: table, note, payment, paid: 0, status: 'baru', subtotal: q.subtotal, discount: q.discount, total: q.total, promo_code: q.code, created_at: at, items: q.items });
  },
  status(s, e) {
    const o = s.orders.find((x) => x.token === e.token) || bad('Pesanan tidak ditemukan.', 404);
    if (e.to === 'batal' ? o.status !== 'baru' : !FROM[e.to] || o.status !== FROM[e.to]) bad('Status pesanan ini sudah diubah di layar lain.', 409);
    o.status = e.to;
  },
  paid(s, e) { (s.orders.find((x) => x.token === e.token) || bad('Pesanan tidak ditemukan.', 404)).paid = Number(!!e.paid); },
  menu(s, e) {
    const b = e.v || {}, v = { name: text(b.name, 'Nama menu', 60), description: text(b.description, 'Deskripsi', 120, false), category: oneOf(b.category, 'Kategori', CATEGORIES), price: int(b.price, 'Harga', 1, 10000000), photo: image(b.photo), available: Number(!!b.available), featured: Number(!!b.featured), sample: 0 };
    const m = e.id && find(s.menu, e.id, 'Menu');
    if (v.featured) s.menu.forEach((x) => { x.featured = 0; });
    if (m) Object.assign(m, v); else s.menu.push({ id: ++s.menuId, ...v });
  },
  available(s, e) { find(s.menu, e.id, 'Menu').available = Number(!!e.on); },
  menuDel(s, e) { s.menu.splice(s.menu.indexOf(find(s.menu, e.id, 'Menu')), 1); },
  promo(s, e) {
    const b = e.v || {}, type = oneOf(b.type, 'Jenis promo', ['persen', 'potongan', 'beli2gratis1']);
    const value = type === 'persen' ? int(b.value, 'Persen', 1, 100) : type === 'potongan' ? int(b.value, 'Potongan', 1, 10000000) : 0;
    const code = text(b.code, 'Kode', 30).toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(code)) bad('Kode hanya boleh huruf, angka, dan tanda hubung.');
    const starts = date(b.starts, 'Tanggal mulai'), ends = date(b.ends, 'Tanggal selesai');
    if (ends < starts) bad('Tanggal selesai harus setelah tanggal mulai.');
    if (s.promos.some((p) => p.code === code && p.id !== Number(e.id))) bad('Kode itu sudah dipakai promo lain.', 409);
    const v = { title: text(b.title, 'Judul', 60), detail: text(b.detail, 'Detail', 160, false), type, value, category: b.category ? oneOf(b.category, 'Kategori', CATEGORIES) : '', code, starts, ends, active: Number(!!b.active), main: Number(!!b.main) };
    const p = e.id && find(s.promos, e.id, 'Promo');
    if (v.main) s.promos.forEach((x) => { x.main = 0; });
    if (p) Object.assign(p, v); else s.promos.push({ id: ++s.promoId, ...v });
  },
  promoOn(s, e) { find(s.promos, e.id, 'Promo').active = Number(!!e.on); },
  promoDel(s, e) { s.promos.splice(s.promos.indexOf(find(s.promos, e.id, 'Promo')), 1); },
  settings(s, e) {
    const b = e.v || {}, hours = {};
    for (const k of ['weekday', 'saturday', 'sunday']) {
      const h = b.hours?.[k];
      if (!Array.isArray(h) || h.length !== 2 || !h.every((x) => x === '' || /^\d{2}:\d{2}$/.test(x)) || !h[0] !== !h[1]) bad('Jam operasional harus diisi lengkap (buka dan tutup) atau dikosongkan.');
      hours[k] = h;
    }
    const payments = { kasir: !!b.payments?.kasir, qris: !!b.payments?.qris, transfer: !!b.payments?.transfer };
    if (!Object.values(payments).some(Boolean)) bad('Aktifkan minimal satu metode pembayaran.');
    Object.assign(s.settings, { name: text(b.name, 'Nama kedai', 80), whatsapp: text(b.whatsapp, 'No. WhatsApp', 20, false).replace(/[^\d+]/g, ''), address: text(b.address, 'Alamat', 200, false), photo: image(b.photo), qrisImage: image(b.qrisImage), bankInfo: text(b.bankInfo, 'Info rekening', 200, false), prepMinutes: int(b.prepMinutes || 0, 'Perkiraan waktu', 0, 240), hours, payments });
  },
  qr(s, e) { Object.assign(s.settings, { tableCount: int(e.tableCount, 'Jumlah meja', 1, KEYS.length), qrSize: int(e.qrSize, 'Ukuran cetak', 3, 15) }); },
};

let events = load('ngalir-kejadian', []), state;
function rebuild() {
  events = events.filter((m) => m.time * 1000 > Date.now() - KEEP).sort((a, b) => a.time - b.time || (a.id < b.id ? -1 : 1));
  state = seed();
  for (const m of events) try { APPLY[m.e.t](state, m.e, m.time * 1000); } catch { /* kejadian tidak sah dilewati */ }
}
function ingest(list) {
  const known = new Set(events.map((m) => m.id));
  let added = false;
  for (const m of list) {
    if (m.event !== 'message' || known.has(m.id)) continue;
    try { const e = JSON.parse(m.message); if (e && Object.hasOwn(APPLY, e.t)) { events.push({ id: m.id, time: m.time, e }); known.add(m.id); added = true; } } catch { /* bukan pesan kita */ }
  }
  if (added) { rebuild(); store('ngalir-kejadian', events); }
}
rebuild();

/* ---------- sambungan antar perangkat ---------- */
async function catchUp() {
  const r = await fetch(`${RELAY}/${TOPIC}/json?poll=1&since=12h`);
  if (r.ok) ingest((await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)));
}
let stream;
function connect() {
  stream?.close();
  stream = new EventSource(`${RELAY}/${TOPIC}/sse?since=${events.at(-1)?.id || '12h'}`);
  stream.onmessage = (m) => { try { ingest([JSON.parse(m.data)]); } catch { /* abaikan */ } };
  stream.onerror = () => { if (stream.readyState === EventSource.CLOSED) setTimeout(connect, 5000); };
}
const ready = Promise.race([catchUp().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]).then(connect);
// Android memutus sambungan saat layar mati. Kejar yang terlewat begitu halaman dibuka lagi.
document.addEventListener('visibilitychange', () => { if (!document.hidden) catchUp().catch(() => {}).then(connect); });

async function commit(e) {
  APPLY[e.t](structuredClone(state), e, Date.now()); // tolak dulu di sini kalau tidak sah
  const body = JSON.stringify(e);
  if (new Blob([body]).size > 3800) bad('Datanya terlalu panjang.');
  let r;
  try { r = await fetch(`${RELAY}/${TOPIC}`, { method: 'POST', body }); } catch { bad('Tidak bisa terhubung. Periksa koneksi internet lalu coba lagi.', 503); }
  if (r.status === 429) bad('Terlalu banyak permintaan. Coba lagi sebentar lagi.', 429);
  if (!r.ok) bad('Pesan gagal dikirim. Coba lagi.', 502);
  ingest([await r.json()]);
  return { ok: true };
}

/* ---------- login (hanya untuk tampilan demo, bukan pengaman sungguhan) ---------- */
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const currentUser = () => { const u = USERS.find((x) => x.username === load('ngalir-akun', '')); return u && { id: u.id, name: u.name, username: u.username, role: u.role }; };

/* ---------- statistik ---------- */
const between = (a, b) => state.orders.filter((o) => o.status !== 'batal' && o.created_at >= a && o.created_at < b);
const revenue = (a, b) => between(a, b).reduce((v, o) => v + (o.paid ? o.total : 0), 0);
const growth = (now, prev) => prev ? Math.round((now - prev) / prev * 100) : null;
function group(a, b, key) {
  const m = new Map();
  for (const o of between(a, b)) for (const i of o.items) m.set(i[key], (m.get(i[key]) || 0) + i.qty);
  return [...m].map(([name, qty]) => ({ name, qty })).sort((x, y) => y.qty - x.qty || x.name.localeCompare(y.name));
}
const daily = (from, days, long) => Array.from({ length: days }, (_, i) => ({ label: new Date(startOfDay(from + i)).toLocaleDateString('id-ID', long ? { day: 'numeric', month: 'short' } : { weekday: 'short' }), value: revenue(startOfDay(from + i), startOfDay(from + i + 1)) }));
function summary() {
  const a = startOfDay(), b = startOfDay(1), w = startOfDay(-6), today = between(a, b);
  return { revenue: revenue(a, b), orders: today.length, sold: today.reduce((v, o) => v + o.items.reduce((n, i) => n + i.qty, 0), 0),
    activeTables: new Set(state.orders.filter((o) => o.table_no && ['baru', 'diproses', 'siap'].includes(o.status)).map((o) => o.table_no)).size,
    tableCount: state.settings.tableCount, series: daily(-6, 7), growth: growth(revenue(w, b), revenue(startOfDay(-13), w)), top: group(w, b, 'name').slice(0, 5) };
}
function report(range) {
  const days = { harian: 1, mingguan: 7, bulanan: 30 }[range] || bad('Rentang tidak valid.');
  const from = startOfDay(1 - days), to = startOfDay(1), total = revenue(from, to);
  const hours = (d) => Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, '0')}.00`, value: revenue(startOfDay(d) + h * 3600000, startOfDay(d) + (h + 1) * 3600000) }));
  return { total, growth: growth(total, revenue(startOfDay(1 - 2 * days), from)), series: days === 1 ? hours(0) : daily(1 - days, days, days > 7), previous: days === 1 ? hours(-1) : daily(1 - 2 * days, days, days > 7), top: group(from, to, 'name').slice(0, 5), categories: group(from, to, 'category') };
}

/* ---------- rute: sama dengan server.js ---------- */
export const validScan = (table, key) => Number.isInteger(table) && table >= 1 && table <= state.settings.tableCount && key === KEYS[table - 1];
export const tableLink = (n) => `${location.origin}${BASE}pesan/?meja=${n}&k=${KEYS[n - 1]}`;
export function qrSrc(n) {
  const { size, data } = QRCode.create(tableLink(n)).modules;
  let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 ${size + 8} ${size + 8}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size + 8}v${size + 8}H0z"/><path fill="#061a52" d="${d}"/></svg>`)}`;
}
const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const byFeatured = () => [...state.menu].sort((a, b) => b.featured - a.featured || a.id - b.id);
const promos = () => [...state.promos].sort((a, b) => b.main - a.main || b.id - a.id);
const orderById = (id) => find(state.orders, id, 'Pesanan');
async function newOrder(b, table) {
  const t = token();
  await commit({ t: 'order', token: t, table, note: b.note, payment: b.payment, code: b.code, items: b.items });
  return { id: state.orders.find((o) => o.token === t)?.id, token: t };
}
const NO_USERS = 'Di versi demo, akun tidak bisa diubah.';
const routes = [
  ['GET shop', null, (b, q) => {
    if (!validScan(Number(q.get('table')), q.get('key'))) bad('Scan QR di mejamu untuk memesan.', 403);
    return { ...state.settings, menu: byFeatured(), promos: promos().filter((p) => promoStatus(p) === 'Aktif') };
  }],
  ['POST quote', null, (b) => { const { subtotal, discount, total, code } = quote(state, b); return { subtotal, discount, total, code }; }],
  ['POST orders', null, (b) => {
    if (!validScan(Number(b.table), b.key)) bad('Scan QR di mejamu untuk memesan.', 403);
    if (quote(state, b).total !== b.total) bad('Harga baru saja berubah. Periksa totalnya, lalu kirim lagi.', 409);
    return newOrder(b, Number(b.table));
  }],
  ['GET orders/:id', null, (b, q, id) => { const o = state.orders.find((x) => x.token === id) || bad('Pesanan tidak ditemukan.', 404), s = state.settings; return { ...o, prepMinutes: s.prepMinutes, qrisImage: o.payment === 'qris' ? s.qrisImage : '', bankInfo: o.payment === 'transfer' ? s.bankInfo : '' }; }],
  ['GET admin/me', null, () => ({ user: currentUser() || null, noAccounts: false })],
  ['POST admin/login', null, async (b) => {
    const name = String(b.username || '').trim().toLowerCase(), hash = await sha(`ngalir:${name}:${b.password ?? ''}`);
    if (!USERS.some((u) => u.username === name && u.hash === hash)) bad('Nama pengguna atau kata sandi salah.', 401);
    store('ngalir-akun', name); return { ok: true };
  }],
  ['POST admin/logout', 'barista', () => { store('ngalir-akun', ''); return { ok: true }; }],
  ['GET admin/barista', 'barista', () => state.orders.filter((o) => ['baru', 'diproses', 'siap'].includes(o.status))],
  ['PATCH admin/barista/:id', 'barista', (b, q, id) => commit({ t: 'status', token: orderById(id).token, to: b.status })],
  ['GET admin/summary', 'kasir', summary],
  ['GET admin/report', 'pemilik', (b, q) => report(q.get('range') || 'mingguan')],
  ['GET admin/orders', 'kasir', () => state.orders.filter((o) => ['baru', 'diproses', 'siap'].includes(o.status) || (o.status === 'selesai' && (o.created_at >= startOfDay() || !o.paid)))],
  ['POST admin/orders', 'kasir', (b) => newOrder(b, b.table ? Number(b.table) : null)],
  ['PATCH admin/orders/:id', 'kasir', (b, q, id) => commit(b.status === undefined ? { t: 'paid', token: orderById(id).token, paid: !!b.paid } : { t: 'status', token: orderById(id).token, to: b.status })],
  ['GET admin/menu', 'kasir', byFeatured],
  ['POST admin/menu', 'pemilik', (v) => commit({ t: 'menu', v })],
  ['PUT admin/menu/:id', 'pemilik', (v, q, id) => commit({ t: 'menu', id: Number(id), v })],
  ['PATCH admin/menu/:id', 'kasir', (b, q, id) => commit({ t: 'available', id: Number(id), on: !!b.available })],
  ['DELETE admin/menu/:id', 'pemilik', (b, q, id) => commit({ t: 'menuDel', id: Number(id) })],
  ['GET admin/promos', 'pemilik', () => {
    const m = new Date(); m.setDate(1); m.setHours(0, 0, 0, 0);
    const used = state.orders.filter((o) => o.promo_code && o.status !== 'batal' && o.created_at >= m.getTime()), list = promos().map((p) => ({ ...p, status: promoStatus(p) }));
    return { list, active: list.filter((p) => p.status === 'Aktif').length, used: used.length, discount: used.reduce((v, o) => v + o.discount, 0) };
  }],
  ['POST admin/promos', 'pemilik', (v) => commit({ t: 'promo', v })],
  ['PUT admin/promos/:id', 'pemilik', (v, q, id) => commit({ t: 'promo', id: Number(id), v })],
  ['PATCH admin/promos/:id', 'pemilik', (b, q, id) => commit({ t: 'promoOn', id: Number(id), on: !!b.active })],
  ['DELETE admin/promos/:id', 'pemilik', (b, q, id) => commit({ t: 'promoDel', id: Number(id) })],
  ['GET admin/settings', 'kasir', () => ({ ...state.settings, baseUrl: `${location.origin}${BASE}` })],
  ['PUT admin/settings', 'pemilik', (v) => commit({ t: 'settings', v })],
  ['PUT admin/qr', 'pemilik', (b) => commit({ t: 'qr', tableCount: Number(b.tableCount), qrSize: Number(b.qrSize) })],
  ['GET admin/users', 'pemilik', () => USERS.map(({ hash, ...u }) => u)],
  ['POST admin/users', 'pemilik', () => bad(NO_USERS)],
  ['PUT admin/users/:id/password', 'pemilik', () => bad(NO_USERS)],
  ['DELETE admin/users/:id', 'pemilik', () => bad(NO_USERS)],
].map(([sig, access, fn]) => ({ access, fn, re: new RegExp(`^${sig.replace(':id', '([\\w-]+)')}$`) }));

export async function api(path, method = 'GET', body = {}) {
  await ready;
  const [name, query] = path.split('?');
  for (const r of routes) {
    const m = r.re.exec(`${method} ${name}`);
    if (!m) continue;
    if (r.access) {
      const u = currentUser() || bad('Silakan masuk dulu.', 401);
      if (RANK[u.role] < RANK[r.access]) bad('Akunmu tidak punya akses ke halaman ini.', 403);
    }
    return structuredClone(await r.fn(body, new URLSearchParams(query), m[1]));
  }
  bad('Tidak ditemukan.', 404);
}
