'use strict';
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const QRCode = require('qrcode');
const { db, tx, getSettings, saveSettings, UPLOAD_DIR } = require('./db');

const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const view = (name) => fs.readFileSync(path.join(__dirname, 'views', `${name}.html`), 'utf8');
const CATEGORIES = ['Kopi', 'Non-Kopi', 'Camilan'];
const STATUSES = ['baru', 'diproses', 'siap', 'selesai', 'batal'];
const DAY = 86400000;
const SESSION_MS = 14 * DAY;
const SCAN_MS = 4 * 3600000;
// Peran yang lebih tinggi boleh membuka semua milik peran di bawahnya.
const RANK = { barista: 0, kasir: 1, pemilik: 2 };

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg, status = 400) => { throw new HttpError(status, msg); };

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
function oneOf(v, label, list) { if (!list.includes(v)) bad(`${label} tidak valid.`); return v; }
function date(v, label) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) bad(`${label} tidak valid.`);
  return v;
}
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d.getTime(); };

/* ---------- gambar ---------- */
function saveImage(v) { // '' = kosong, '/uploads/..' atau foto bawaan '/images/menu/..' = tidak berubah, data URL = gambar baru
  if (!v) return '';
  if (typeof v !== 'string') bad('Gambar tidak valid.');
  if (/^\/(uploads\/[a-f0-9]{32}\.(png|jpg|webp)|images\/menu\/[a-z-]+\.jpg)$/.test(v)) return v;
  const m = /^data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) bad('Gambar tidak valid.');
  const buf = Buffer.from(m[1], 'base64');
  const ext = buf.subarray(0, 4).toString('hex') === '89504e47' ? 'png'
    : buf.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg'
    : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '';
  if (!ext) bad('Gambar harus PNG, JPG, atau WebP.');
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return `/uploads/${name}`;
}

/* ---------- login ---------- */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
async function hashPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 200) bad('Kata sandi minimal 8 karakter.');
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [salt, key] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(String(pw).slice(0, 200), Buffer.from(salt, 'hex'), 64), Buffer.from(key, 'hex'));
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
const cookieToken = (req) => /(?:^|;\s*)ngalir_sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
function currentUser(req) {
  // Selama belum ada akun, admin terbuka tanpa login, tetapi hanya dari komputer server.
  if (noAccounts()) return isLocal(req) ? { id: 0, name: 'Pemilik', username: '', role: 'pemilik' } : undefined;
  const t = cookieToken(req);
  return t ? db.prepare(`SELECT u.id, u.name, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.hash = ? AND s.expires > ?`).get(sha(t), Date.now()) : undefined;
}
function setCookie(req, res, value, age) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `ngalir_sid=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`);
}
function startSession(req, res, userId) {
  const t = crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sha(t), userId, Date.now() + SESSION_MS);
  setCookie(req, res, t, SESSION_MS / 1000);
}
// Host ikut dicek agar situs lain atau tunnel tidak bisa menyamar sebagai komputer server.
const isLocal = (req) => !req.headers['x-forwarded-for'] && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '') && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const noAccounts = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get();

const hits = new Map();
function limit(key, max, ms) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, h] of hits) if (h.until < now) hits.delete(k);
  let h = hits.get(key);
  if (!h || h.until < now) hits.set(key, h = { n: 0, until: now + ms });
  if (++h.n > max) bad('Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', 429);
}

/* ---------- QR meja ---------- */
const tableKey = (n) => crypto.createHmac('sha256', getSettings().qrSecret).update(`meja-${n}`).digest('hex').slice(0, 16);
const validScan = (table, key) => Number.isInteger(table) && table >= 1 && table <= getSettings().tableCount && key === tableKey(table);
const requireScan = (table, key) => validScan(Number(table), key) || bad('Scan QR di mejamu untuk memesan.', 403);
/** Website pelanggan hanya terbuka lewat link QR. Cookie membuatnya tetap bisa dimuat ulang sampai masa scan habis. */
function shopPage(req, res, query) {
  let table, key, until;
  if (query.has('meja')) [table, key, until] = [Number(query.get('meja')), query.get('k'), Date.now() + SCAN_MS];
  else {
    const m = /(?:^|;\s*)scan=(\d+)\.([a-f0-9]{16})\.(\d+)/.exec(req.headers.cookie || '');
    if (m) [table, key, until] = [Number(m[1]), m[2], Number(m[3])];
  }
  const left = Math.ceil((until - Date.now()) / 1000);
  if (!(left > 0) || !validScan(table, key)) { res.statusCode = 403; return page(res, view('tutup')); }
  res.setHeader('Set-Cookie', `scan=${table}.${key}.${until}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${left}`);
  page(res, view('shop').replace('{{table}}', table).replace('{{key}}', key).replace('{{left}}', left));
}

/* ---------- promo & pesanan ---------- */
function promoStatus(p) {
  const t = ymd();
  if (p.ends < t) return 'Berakhir';
  if (!p.active) return 'Nonaktif';
  return p.starts > t ? 'Terjadwal' : 'Aktif';
}
function discountFor(lines, p) {
  const ok = lines.filter((l) => !p.category || l.category === p.category);
  const sum = ok.reduce((a, l) => a + l.price * l.qty, 0);
  if (p.type === 'persen') return Math.round(sum * p.value / 100);
  if (p.type === 'potongan') return Math.min(p.value, sum);
  // beli 2 gratis 1: tiap 3 item, item termurah gratis
  const units = ok.flatMap((l) => Array(l.qty).fill(l.price)).sort((a, b) => a - b);
  return units.slice(0, Math.floor(units.length / 3)).reduce((a, b) => a + b, 0);
}
function quote(body) {
  if (!Array.isArray(body.items) || !body.items.length) bad('Keranjang masih kosong.');
  if (body.items.length > 50) bad('Terlalu banyak item.');
  const find = db.prepare('SELECT * FROM menu WHERE id = ? AND deleted = 0');
  const qty = new Map();
  for (const i of body.items) {
    const id = int(i?.id, 'Menu', 1, 1e9);
    qty.set(id, (qty.get(id) || 0) + int(i.qty, 'Jumlah', 1, 50));
  }
  const lines = [...qty].map(([id, n]) => {
    const m = find.get(id);
    if (!m) bad('Ada menu yang sudah tidak dijual. Muat ulang halaman.', 409);
    if (!m.available) bad(`${m.name} sedang habis. Hapus dari keranjang dulu.`, 409);
    if (n > 50) bad('Jumlah maksimal 50 per menu.');
    return { menu_id: id, name: m.name, category: m.category, price: m.price, qty: n };
  });
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
  let discount = 0, code = text(body.code, 'Kode voucher', 30, false);
  if (code) {
    const p = db.prepare('SELECT * FROM promos WHERE code = ?').get(code);
    if (!p || promoStatus(p) !== 'Aktif') bad('Kode voucher tidak berlaku.');
    discount = discountFor(lines, p);
    if (!discount) bad('Isi keranjang belum memenuhi syarat voucher ini.');
    code = p.code;
  }
  return { lines, subtotal, discount, total: subtotal - discount, code };
}
function createOrder(body, manual) {
  const s = getSettings();
  const table = manual && !body.table ? null : int(body.table, 'Nomor meja', 1, s.tableCount);
  const payment = oneOf(body.payment, 'Metode pembayaran', Object.keys(s.payments).filter((k) => s.payments[k]));
  const note = text(body.note, 'Catatan', 200, false);
  const token = crypto.randomBytes(16).toString('hex');
  return tx(() => {
    const q = quote(body);
    if (!manual && q.total !== body.total) bad('Harga baru saja berubah. Periksa totalnya, lalu kirim lagi.', 409);
    const { lastInsertRowid: id } = db.prepare(`INSERT INTO orders (token, table_no, note, payment, subtotal, discount, total, promo_code, created)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(token, table, note, payment, q.subtotal, q.discount, q.total, q.code, Date.now());
    const add = db.prepare('INSERT INTO order_items VALUES (?,?,?,?,?,?)');
    for (const l of q.lines) add.run(id, l.menu_id, l.name, l.category, l.price, l.qty);
    return { id: Number(id), token };
  });
}
function withItems(orders) {
  const get = db.prepare('SELECT menu_id, name, category, price, qty FROM order_items WHERE order_id = ?');
  return orders.map(({ created, ...o }) => ({ ...o, created_at: created, items: get.all(o.id) }));
}

/* ---------- statistik ---------- */
const revenue = (a, b) => db.prepare("SELECT COALESCE(SUM(total),0) v FROM orders WHERE paid = 1 AND status <> 'batal' AND created >= ? AND created < ?").get(a, b).v;
const growth = (now, prev) => (prev ? Math.round((now - prev) / prev * 100) : null);
const topMenu = (a, b, n) => db.prepare(`SELECT i.name, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id
  WHERE o.status <> 'batal' AND o.created >= ? AND o.created < ? GROUP BY i.menu_id ORDER BY qty DESC, i.name LIMIT ?`).all(a, b, n);
const dayLabel = (t, long) => new Date(t).toLocaleDateString('id-ID', long ? { day: 'numeric', month: 'short' } : { weekday: 'short' });
function daily(from, days, long) {
  return Array.from({ length: days }, (_, i) => {
    const a = startOfDay(from + i);
    return { label: dayLabel(a, long), value: revenue(a, startOfDay(from + i + 1)) };
  });
}
function summary() {
  const a = startOfDay(), b = startOfDay(1), w = startOfDay(-6);
  return {
    revenue: revenue(a, b),
    orders: db.prepare("SELECT COUNT(*) v FROM orders WHERE status <> 'batal' AND created >= ?").get(a).v,
    sold: db.prepare("SELECT COALESCE(SUM(i.qty),0) v FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status <> 'batal' AND o.created >= ?").get(a).v,
    activeTables: db.prepare("SELECT COUNT(DISTINCT table_no) v FROM orders WHERE status IN ('baru','diproses','siap')").get().v,
    tableCount: getSettings().tableCount,
    series: daily(-6, 7), growth: growth(revenue(w, b), revenue(startOfDay(-13), w)), top: topMenu(w, b, 5),
  };
}
function report(range) {
  const days = { harian: 1, mingguan: 7, bulanan: 30 }[range] || bad('Rentang tidak valid.');
  const from = startOfDay(1 - days), to = startOfDay(1), prevFrom = startOfDay(1 - 2 * days);
  let series, previous;
  if (days === 1) {
    const hours = (d) => Array.from({ length: 24 }, (_, h) => {
      const t = new Date(startOfDay(d)); const e = new Date(t); t.setHours(h); e.setHours(h + 1);
      return { label: `${String(h).padStart(2, '0')}.00`, value: revenue(t.getTime(), e.getTime()) };
    });
    series = hours(0); previous = hours(-1);
  } else { series = daily(1 - days, days, days > 7); previous = daily(1 - 2 * days, days, days > 7); }
  const total = revenue(from, to);
  return {
    range, total, growth: growth(total, revenue(prevFrom, from)), series, previous, top: topMenu(from, to, 5),
    categories: db.prepare(`SELECT i.category name, SUM(i.qty) qty FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.status <> 'batal' AND o.created >= ? AND o.created < ? GROUP BY i.category ORDER BY qty DESC`).all(from, to),
  };
}

/* ---------- alamat QR ---------- */
function lanUrl() {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => i.address);
  return `http://${ips.find((i) => i.startsWith('192.168.')) || ips[0] || 'localhost'}:${PORT}`;
}
const baseUrl = () => getSettings().baseUrl || lanUrl();

/* ---------- rute ---------- */
const routes = [];
// akses: 'umum' atau peran terendah yang boleh
const on = (method, pattern, access, fn) => routes.push({ method, access, fn, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[\\w-]+)')}$`) });

on('GET', '/api/shop', 'umum', ({ query }) => {
  requireScan(query.get('table'), query.get('key'));
  const s = getSettings();
  return {
    name: s.name, whatsapp: s.whatsapp, address: s.address, photo: s.photo, hours: s.hours, payments: s.payments, tableCount: s.tableCount,
    menu: db.prepare('SELECT id, name, description, category, price, photo, available, featured FROM menu WHERE deleted = 0 ORDER BY featured DESC, id').all(),
    promos: db.prepare('SELECT * FROM promos ORDER BY main DESC, id DESC').all().filter((p) => promoStatus(p) === 'Aktif')
      .map(({ title, detail, code, starts, ends }) => ({ title, detail, code, starts, ends })),
  };
});
on('POST', '/api/quote', 'umum', ({ body }) => { const { subtotal, discount, total, code } = quote(body); return { subtotal, discount, total, code }; });
on('POST', '/api/orders', 'umum', ({ body, req }) => { limit(`order:${req.socket.remoteAddress}`, 60, 600000); requireScan(body.table, body.key); return createOrder(body, false); });
on('GET', '/api/orders/:token', 'umum', ({ params }) => {
  const o = db.prepare('SELECT * FROM orders WHERE token = ?').get(params.token) || bad('Pesanan tidak ditemukan.', 404);
  const s = getSettings();
  return { ...withItems([o])[0], prepMinutes: s.prepMinutes, qrisImage: o.payment === 'qris' ? s.qrisImage : '', bankInfo: o.payment === 'transfer' ? s.bankInfo : '' };
});

on('GET', '/api/admin/me', 'umum', ({ req }) => ({ user: currentUser(req) || null, noAccounts: noAccounts() }));
on('POST', '/api/admin/login', 'umum', async ({ req, res, body }) => {
  const key = `login:${req.socket.remoteAddress}`;
  limit(key, 10, 900000);
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(body.username || '').trim());
  if (!(await checkPassword(body.password ?? '', u?.hash || DUMMY)) || !u) bad('Nama pengguna atau kata sandi salah.', 401);
  hits.delete(key);
  startSession(req, res, u.id);
  return { ok: true };
});
on('POST', '/api/admin/logout', 'barista', ({ req, res }) => {
  db.prepare('DELETE FROM sessions WHERE hash = ?').run(sha(cookieToken(req)));
  setCookie(req, res, '', 0);
  return { ok: true };
});

// Status tujuan => status yang harus dimiliki pesanan sebelumnya.
const FROM = { diproses: 'baru', siap: 'diproses', selesai: 'siap' };
on('GET', '/api/admin/barista', 'barista', () => withItems(db.prepare("SELECT id, table_no, note, status, created FROM orders WHERE status IN ('baru','diproses','siap') ORDER BY id").all()));
on('PATCH', '/api/admin/barista/:id', 'barista', ({ params, body }) => {
  const status = oneOf(body.status, 'Status', Object.keys(FROM));
  // Status lama ikut di query, supaya dua layar tidak saling menimpa dan pesanan batal tidak hidup lagi.
  if (!db.prepare('UPDATE orders SET status = ? WHERE id = ? AND status = ?').run(status, params.id, FROM[status]).changes) bad('Status pesanan ini sudah diubah di layar lain.', 409);
  return { ok: true };
});

on('GET', '/api/admin/summary', 'kasir', summary);
on('GET', '/api/admin/report', 'pemilik', ({ query }) => report(query.get('range') || 'mingguan'));

on('GET', '/api/admin/orders', 'kasir', () => withItems(db.prepare(`SELECT * FROM orders
  WHERE status IN ('baru','diproses','siap') OR (status = 'selesai' AND (created >= ? OR paid = 0)) ORDER BY created`).all(startOfDay())));
on('POST', '/api/admin/orders', 'kasir', ({ body }) => createOrder(body, true));
on('PATCH', '/api/admin/orders/:id', 'kasir', ({ params, body }) => {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(params.id) || bad('Pesanan tidak ditemukan.', 404);
  const status = body.status === undefined ? o.status : oneOf(body.status, 'Status', STATUSES);
  const paid = body.paid === undefined ? o.paid : Number(!!body.paid);
  db.prepare('UPDATE orders SET status = ?, paid = ? WHERE id = ?').run(status, paid, o.id);
  return { ok: true };
});

on('GET', '/api/admin/menu', 'kasir', () => db.prepare('SELECT * FROM menu WHERE deleted = 0 ORDER BY featured DESC, id').all());
function saveMenu(id, b) {
  const v = [text(b.name, 'Nama menu', 60), text(b.description, 'Deskripsi', 120, false), oneOf(b.category, 'Kategori', CATEGORIES),
    int(b.price, 'Harga', 1, 10000000), saveImage(b.photo), Number(!!b.available), Number(!!b.featured)];
  return tx(() => {
    if (b.featured) db.exec('UPDATE menu SET featured = 0');
    if (!id) db.prepare('INSERT INTO menu (name, description, category, price, photo, available, featured) VALUES (?,?,?,?,?,?,?)').run(...v);
    else if (!db.prepare('UPDATE menu SET name=?, description=?, category=?, price=?, photo=?, available=?, featured=?, sample=0 WHERE id=? AND deleted=0').run(...v, id).changes) bad('Menu tidak ditemukan.', 404);
    return { ok: true };
  });
}
on('POST', '/api/admin/menu', 'pemilik', ({ body }) => saveMenu(null, body));
on('PUT', '/api/admin/menu/:id', 'pemilik', ({ params, body }) => saveMenu(params.id, body));
on('PATCH', '/api/admin/menu/:id', 'kasir', ({ params, body }) => { db.prepare('UPDATE menu SET available = ? WHERE id = ?').run(Number(!!body.available), params.id); return { ok: true }; });
on('DELETE', '/api/admin/menu/:id', 'pemilik', ({ params }) => { db.prepare('UPDATE menu SET deleted = 1, featured = 0 WHERE id = ?').run(params.id); return { ok: true }; });

on('GET', '/api/admin/promos', 'pemilik', () => {
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const used = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(discount),0) v FROM orders WHERE promo_code <> '' AND status <> 'batal' AND created >= ?").get(month.getTime());
  const list = db.prepare('SELECT * FROM promos ORDER BY main DESC, id DESC').all().map((p) => ({ ...p, status: promoStatus(p) }));
  return { list, active: list.filter((p) => p.status === 'Aktif').length, used: used.n, discount: used.v };
});
function savePromo(id, b) {
  const type = oneOf(b.type, 'Jenis promo', ['persen', 'potongan', 'beli2gratis1']);
  const value = type === 'persen' ? int(b.value, 'Persen', 1, 100) : type === 'potongan' ? int(b.value, 'Potongan', 1, 10000000) : 0;
  const code = text(b.code, 'Kode', 30).toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(code)) bad('Kode hanya boleh huruf, angka, dan tanda hubung.');
  const starts = date(b.starts, 'Tanggal mulai'), ends = date(b.ends, 'Tanggal selesai');
  if (ends < starts) bad('Tanggal selesai harus setelah tanggal mulai.');
  if (db.prepare('SELECT 1 FROM promos WHERE code = ? AND id <> ?').get(code, id || 0)) bad('Kode itu sudah dipakai promo lain.', 409);
  const v = [text(b.title, 'Judul', 60), text(b.detail, 'Detail', 160, false), type, value, b.category ? oneOf(b.category, 'Kategori', CATEGORIES) : '', code, starts, ends, Number(!!b.active), Number(!!b.main)];
  return tx(() => {
    if (b.main) db.exec('UPDATE promos SET main = 0');
    if (!id) db.prepare('INSERT INTO promos (title, detail, type, value, category, code, starts, ends, active, main) VALUES (?,?,?,?,?,?,?,?,?,?)').run(...v);
    else if (!db.prepare('UPDATE promos SET title=?, detail=?, type=?, value=?, category=?, code=?, starts=?, ends=?, active=?, main=? WHERE id=?').run(...v, id).changes) bad('Promo tidak ditemukan.', 404);
    return { ok: true };
  });
}
on('POST', '/api/admin/promos', 'pemilik', ({ body }) => savePromo(null, body));
on('PUT', '/api/admin/promos/:id', 'pemilik', ({ params, body }) => savePromo(params.id, body));
on('PATCH', '/api/admin/promos/:id', 'pemilik', ({ params, body }) => { db.prepare('UPDATE promos SET active = ? WHERE id = ?').run(Number(!!body.active), params.id); return { ok: true }; });
on('DELETE', '/api/admin/promos/:id', 'pemilik', ({ params }) => { db.prepare('DELETE FROM promos WHERE id = ?').run(params.id); return { ok: true }; });

on('GET', '/api/admin/settings', 'kasir', ({ user }) => {
  const { qrSecret, seeded, ...s } = getSettings();
  return user.role === 'pemilik' ? { ...s, baseUrl: baseUrl() } : { payments: s.payments, tableCount: s.tableCount };
});
on('PUT', '/api/admin/settings', 'pemilik', ({ body: b }) => {
  const hours = {};
  for (const k of ['weekday', 'saturday', 'sunday']) {
    const h = b.hours?.[k];
    if (!Array.isArray(h) || h.length !== 2 || !h.every((x) => x === '' || /^\d{2}:\d{2}$/.test(x)) || !h[0] !== !h[1]) bad('Jam operasional harus diisi lengkap (buka dan tutup) atau dikosongkan.');
    hours[k] = h;
  }
  const payments = { kasir: !!b.payments?.kasir, qris: !!b.payments?.qris, transfer: !!b.payments?.transfer };
  if (!Object.values(payments).some(Boolean)) bad('Aktifkan minimal satu metode pembayaran.');
  saveSettings({
    name: text(b.name, 'Nama kedai', 80), whatsapp: text(b.whatsapp, 'No. WhatsApp', 20, false).replace(/[^\d+]/g, ''),
    address: text(b.address, 'Alamat', 200, false), photo: saveImage(b.photo), qrisImage: saveImage(b.qrisImage),
    bankInfo: text(b.bankInfo, 'Info rekening', 200, false), prepMinutes: int(b.prepMinutes || 0, 'Perkiraan waktu', 0, 240), hours, payments,
  });
  return { ok: true };
});
on('PUT', '/api/admin/qr', 'pemilik', ({ body }) => {
  let u;
  try { u = new URL(text(body.baseUrl, 'Alamat web', 200)); } catch { bad('Alamat web tidak valid. Contoh: http://192.168.1.10:3000'); }
  if (!/^https?:$/.test(u.protocol)) bad('Alamat web harus diawali http:// atau https://');
  saveSettings({ baseUrl: u.origin, tableCount: int(body.tableCount, 'Jumlah meja', 1, 200), qrSize: int(body.qrSize, 'Ukuran cetak', 3, 15) });
  return { ok: true };
});
on('GET', '/api/admin/qr/:no', 'pemilik', async ({ params, query, res }) => {
  const n = int(params.no, 'Nomor meja', 1, getSettings().tableCount);
  res.setHeader('Content-Type', 'image/svg+xml');
  res.end(await QRCode.toString(`${baseUrl()}/?meja=${n}&k=${tableKey(n)}`, { type: 'svg', width: 1000, margin: 4, color: { dark: '#061a52', light: '#ffffff' } }));
});

on('GET', '/api/admin/users', 'pemilik', () => db.prepare('SELECT id, name, username, role FROM users ORDER BY role DESC, id').all());
on('POST', '/api/admin/users', 'pemilik', async ({ body }) => {
  const name = text(body.name, 'Nama', 60), username = text(body.username, 'Nama pengguna', 40), role = oneOf(body.role, 'Peran', Object.keys(RANK));
  const hash = await hashPassword(body.password);
  if (noAccounts() && role !== 'pemilik') bad('Akun pertama harus Pemilik, supaya pengaturan tetap bisa dibuka.');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) bad('Nama pengguna sudah dipakai.', 409);
  db.prepare('INSERT INTO users (name, username, hash, role) VALUES (?,?,?,?)').run(name, username, hash, role);
  return { ok: true };
});
on('PUT', '/api/admin/users/:id/password', 'pemilik', async ({ params, body, req }) => {
  const hash = await hashPassword(body.password);
  if (!db.prepare('UPDATE users SET hash = ? WHERE id = ?').run(hash, params.id).changes) bad('Akun tidak ditemukan.', 404);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND hash <> ?').run(params.id, sha(cookieToken(req)));
  return { ok: true };
});
on('DELETE', '/api/admin/users/:id', 'pemilik', ({ params, user }) => {
  if (Number(params.id) === user.id) bad('Akun yang sedang dipakai tidak bisa dihapus.');
  db.prepare('DELETE FROM users WHERE id = ?').run(params.id);
  return { ok: true };
});

/* ---------- http ---------- */
async function readJson(req, max) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) bad('Format data harus JSON.', 415);
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > max) bad('Data terlalu besar.', 413); chunks.push(c); }
  let v;
  try { v = JSON.parse(Buffer.concat(chunks)); } catch { bad('Data tidak valid.'); }
  return v && typeof v === 'object' ? v : bad('Data tidak valid.');
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
function page(res, html) {
  res.setHeader('Content-Type', MIME['.html']);
  res.setHeader('Cache-Control', 'no-store');
  res.end(html);
}
function serveFile(req, res, pathname, query) {
  if (pathname === '/') return shopPage(req, res, query);
  if (['/admin', '/admin/', '/barista', '/barista/'].includes(pathname)) return page(res, view(pathname.split('/')[1]));
  let root = PUBLIC, rel = pathname;
  if (rel.startsWith('/uploads/')) { root = UPLOAD_DIR; rel = rel.slice(8); }
  const file = path.join(root, rel);
  if (!file.startsWith(root + path.sep) || !MIME[path.extname(file)]) bad('Halaman tidak ditemukan.', 404);
  let data;
  try { data = fs.readFileSync(file); } catch { bad('Halaman tidak ditemukan.', 404); }
  res.setHeader('Content-Type', MIME[path.extname(file)]);
  res.setHeader('Cache-Control', root === UPLOAD_DIR || rel.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : rel.startsWith('/images/') ? 'public, max-age=86400' : 'no-cache');
  res.end(data);
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://x');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { bad('Alamat tidak valid.'); }
    if (!pathname.startsWith('/api/')) return req.method === 'GET' ? serveFile(req, res, pathname, url.searchParams) : bad('Tidak diizinkan.', 405);
    res.setHeader('Cache-Control', 'no-store');
    for (const r of routes) {
      const m = r.method === req.method && r.re.exec(pathname);
      if (!m) continue;
      const user = r.access === 'umum' ? null : currentUser(req) || bad('Silakan masuk dulu.', 401);
      if (user && RANK[user.role] < RANK[r.access]) bad('Akunmu tidak punya akses ke halaman ini.', 403);
      const body = ['GET', 'DELETE'].includes(req.method) ? {} : await readJson(req, r.access === 'pemilik' ? 8e6 : 5e4);
      const out = await r.fn({ req, res, body, user, params: m.groups || {}, query: url.searchParams });
      if (!res.writableEnded) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out)); }
      return;
    }
    bad('Tidak ditemukan.', 404);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    res.statusCode = e.status || 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: e instanceof HttpError ? e.message : 'Terjadi kesalahan di server.' }));
  }
});

if (require.main === module) {
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} sudah dipakai. Mungkin NGALIR. sudah berjalan: buka http://localhost:${PORT}` : e);
    process.exit(1);
  });
  server.listen(PORT, () => console.log(`NGALIR. berjalan\n  Admin     : http://localhost:${PORT}/admin\n  Barista   : http://localhost:${PORT}/barista\n  Pelanggan : scan QR dari Admin > Barcode Meja`));
}
module.exports = { server, discountFor, tableKey };
