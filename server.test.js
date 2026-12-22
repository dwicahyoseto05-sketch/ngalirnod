'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ngalir-'));
const { server, discountFor, tableKey } = require('./server');
const { db } = require('./db');
after(() => { server.close(); db.close(); });

test('diskon', () => {
  const l = [{ category: 'Kopi', price: 10000, qty: 2 }, { category: 'Kopi', price: 8000, qty: 1 }, { category: 'Camilan', price: 5000, qty: 1 }];
  assert.equal(discountFor(l, { type: 'persen', value: 10, category: '' }), 3300);
  assert.equal(discountFor(l, { type: 'potongan', value: 99999, category: 'Camilan' }), 5000);
  assert.equal(discountFor(l, { type: 'beli2gratis1', category: 'Kopi' }), 8000);
});

test('alur pesanan, hak akses, dan laporan', async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, cookie = '') => {
    const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0], data: await r.json().catch(() => null) };
  };
  assert.equal((await call('GET', '/api/admin/orders')).status, 200, 'komputer server, belum ada akun');
  const luar = await fetch(`${base}/api/admin/orders`, { headers: { 'x-forwarded-for': '1.2.3.4' } });
  assert.equal(luar.status, 401, 'perangkat lain');
  const akun = { name: 'Uji', username: 'uji', password: 'sandi-uji-1', role: 'pemilik' };
  assert.equal((await call('POST', '/api/admin/users', { ...akun, role: 'kasir' })).status, 400);
  assert.equal((await call('POST', '/api/admin/users', akun)).status, 200);
  assert.equal((await call('GET', '/api/admin/orders')).status, 401, 'setelah ada akun wajib login');
  const own = (await call('POST', '/api/admin/login', akun)).cookie;
  assert.equal((await call('POST', '/api/admin/login', { username: 'uji', password: 'salah' })).status, 401);
  await call('POST', '/api/admin/users', { name: 'K', username: 'kasir', password: 'sandi-kasir', role: 'kasir' }, own);
  const kasir = (await call('POST', '/api/admin/login', { username: 'kasir', password: 'sandi-kasir' })).cookie;
  assert.equal((await call('GET', '/api/admin/report', null, kasir)).status, 403);
  assert.equal((await call('PUT', '/api/admin/settings', {}, kasir)).status, 403);

  // Website pelanggan hanya terbuka lewat QR.
  const key = tableKey(3), open = (p, cookie = '') => fetch(base + p, { headers: { cookie } });
  for (const p of ['/', '/?meja=3', `/?meja=4&k=${key}`, `/?meja=99&k=${tableKey(99)}`]) assert.equal((await open(p)).status, 403, p);
  assert.ok(!(await (await open('/')).text()).includes('app.js'));
  const masuk = await open(`/?meja=3&k=${key}`), scan = masuk.headers.get('set-cookie').split(';')[0];
  assert.match(await masuk.text(), /data-table="3"/);
  assert.equal((await open('/', scan)).status, 200);
  assert.equal((await open('/', scan.replace(/\d+$/, Date.now() - 1))).status, 403, 'masa scan habis');
  assert.equal((await call('GET', '/api/shop')).status, 403);
  assert.equal((await open('/barista')).status, 200);
  const { menu } = (await call('GET', `/api/shop?table=3&key=${key}`)).data, m = menu[0];
  for (const x of menu) assert.equal((await fetch(base + x.photo)).status, 200, x.photo);
  assert.equal((await call('PUT', `/api/admin/menu/${m.id}`, { ...m, price: 19000 }, own)).status, 200, 'foto bawaan tetap');
  assert.equal((await call('PUT', `/api/admin/menu/${m.id}`, { ...m, photo: '/images/menu/../../db.js' }, own)).status, 400);
  m.price = 19000;
  assert.equal((await call('GET', '/api/admin/settings', null, own)).data.qrSecret, undefined);
  const good = { table: 3, key, payment: 'kasir', items: [{ id: m.id, qty: 2, price: 1 }] };
  assert.equal((await call('POST', '/api/orders', { ...good, table: 99 })).status, 403);
  assert.equal((await call('POST', '/api/orders', { ...good, payment: 'transfer' })).status, 400);
  assert.equal((await call('POST', '/api/orders', { ...good, items: [{ id: m.id, qty: -1 }] })).status, 400);
  assert.equal((await call('POST', '/api/orders', { ...good, code: 'NGAWUR' })).status, 400);
  await call('PATCH', `/api/admin/menu/${m.id}`, { available: false }, kasir);
  assert.equal((await call('POST', '/api/orders', good)).status, 409);
  await call('PATCH', `/api/admin/menu/${m.id}`, { available: true }, kasir);

  assert.equal((await call('POST', '/api/orders', { ...good, total: 1 })).status, 409, 'total di layar pelanggan sudah usang');

  await call('POST', '/api/admin/promos', { title: 'T', type: 'persen', value: 10, code: 'uji10', starts: '2020-01-01', ends: '2999-01-01', active: true }, own);
  const { token, id } = (await call('POST', '/api/orders', { ...good, code: 'UJI10', total: m.price * 2 * 0.9 })).data;
  const o = (await call('GET', `/api/orders/${token}`)).data;
  assert.equal(o.total, m.price * 2 * 0.9, 'harga dari server, bukan dari klien');
  assert.equal((await call('GET', '/api/admin/summary', null, own)).data.revenue, 0);
  await call('PATCH', `/api/admin/orders/${id}`, { paid: true, status: 'diproses' }, kasir);
  const s = (await call('GET', '/api/admin/summary', null, own)).data;
  assert.deepEqual([s.revenue, s.orders, s.sold, s.activeTables], [o.total, 1, 2, 1]);
  assert.equal((await call('GET', '/api/admin/report?range=harian', null, own)).data.total, o.total);
  await call('POST', '/api/admin/users', { name: 'B', username: 'barista', password: 'sandi-barista', role: 'barista' }, own);
  const barista = (await call('POST', '/api/admin/login', { username: 'barista', password: 'sandi-barista' })).cookie;
  assert.equal((await call('GET', '/api/admin/orders', null, barista)).status, 403);
  const antre = async () => (await call('GET', '/api/admin/barista', null, barista)).data.length;
  const ubah = async (status) => (await call('PATCH', `/api/admin/barista/${id}`, { status }, barista)).status;
  assert.deepEqual([await antre(), await ubah('selesai'), await ubah('siap'), await antre(), await ubah('selesai'), await antre()], [1, 409, 200, 1, 200, 0]);
  await call('PATCH', `/api/admin/orders/${id}`, { status: 'batal' }, kasir);
  assert.equal(await ubah('diproses'), 409, 'pesanan batal tidak hidup lagi');
  assert.equal((await fetch(`${base}/..%2fserver.js`)).status, 404);
  assert.equal((await fetch(`${base}/uploads/..%2fngalir.db`)).status, 404);
});
