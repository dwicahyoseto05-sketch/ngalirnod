import { $, esc, rp, PAY, CATS, tanggal, jam, photo, waves, mark, api, toast } from './util.js?v=c519a361';

const app = $('#app'), nav = $('#nav');
// Diisi server dari QR yang discan.
const table = Number(document.body.dataset.table), key = document.body.dataset.key;
const until = Date.now() + document.body.dataset.left * 1000;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let shop, cat = 'Semua', poll;
const total = () => applied ? applied.total : items().reduce((a, i) => a + item(i.id).price * i.qty, 0);
let cart = load('cart', {}), last = load('last', null);
let form = { note: '', payment: '', code: '' }, applied = null;

const meja = () => `<span class="pill">Meja ${table}</span>`;
const count = () => Object.values(cart).reduce((a, b) => a + b, 0);
const items = () => Object.entries(cart).map(([id, qty]) => ({ id: Number(id), qty }));
const item = (id) => shop.menu.find((m) => m.id === Number(id));
function setQty(id, n) {
  if (n > 0) cart[id] = Math.min(n, 50); else delete cart[id];
  applied = null; store('cart', cart);
}

function menu() {
  const list = shop.menu.filter((m) => cat === 'Semua' || m.category === cat);
  const top = shop.menu.find((m) => m.featured && m.available);
  return `<div class="row"><div class="brand">${mark}NGALIR.</div>${meja()}</div>
    <h1>Mau ngopi apa hari ini?</h1>
    ${last ? '<a class="btn alt" href="#/pesanan">Lihat status pesananmu</a>' : ''}
    ${top ? `<section class="hero feature">${waves}<span class="pill glass">Menu andalan</span><h2>${esc(top.name)}</h2><p>${esc(top.description)}</p>
      <div class="row"><b class="num">${rp(top.price)}</b><button class="btn" data-add="${top.id}">Tambah</button></div></section>` : ''}
    <div class="chips">${['Semua', ...CATS].map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${c === cat}">${c}</button>`).join('')}</div>
    <section class="menu">${list.map((m) => `<article class="card ${m.available ? '' : 'out'}">${photo(m.photo, m.name)}<h3>${esc(m.name)}</h3><p class="muted">${esc(m.description)}</p>
      <div class="row"><span class="price num">${rp(m.price)}</span>${m.available ? `<button class="sq" data-add="${m.id}" aria-label="Tambah ${esc(m.name)}">+</button>` : '<span class="pill dark">Habis</span>'}</div></article>`).join('')}</section>
    ${list.length ? '' : '<p class="muted">Belum ada menu di kategori ini.</p>'}`;
}
function keranjang() {
  for (const id of Object.keys(cart)) if (!item(id)) setQty(id, 0);
  if (!count()) return '<h1>Keranjang Pesanan</h1><p>Keranjangmu masih kosong.</p><a class="btn" href="#/menu">Lihat Menu</a>';
  const sub = items().reduce((a, i) => a + item(i.id).price * i.qty, 0);
  const pays = Object.keys(PAY).filter((k) => shop.payments[k]);
  if (!pays.includes(form.payment)) form.payment = pays[0];
  return `<h1>Keranjang Pesanan</h1>
    <p class="sent">Dikirim ke meja ${table}</p>
    <section class="card">${items().map(({ id, qty }) => { const m = item(id); return `<div class="row line"><div><h3>${esc(m.name)}</h3><span class="muted num">${m.available ? rp(m.price) : 'Sedang habis'}</span></div>
      <div class="qty"><button class="sq alt" data-qty="${id},-1" aria-label="Kurangi ${esc(m.name)}">−</button><b class="num">${qty}</b><button class="sq" data-qty="${id},1" aria-label="Tambah ${esc(m.name)}">+</button></div></div>`; }).join('')}</section>
    <label>Nama & catatan<input id="note" maxlength="200" placeholder="Contoh: Rani, kurang manis" value="${esc(form.note)}"></label><p class="muted">Demo publik: jangan tulis data pribadi.</p>
    <form id="voucher" class="row" style="align-items:end"><label class="grow">Kode voucher<input id="code" maxlength="30" autocapitalize="characters" value="${esc(form.code)}"></label><button class="btn alt">Pakai</button></form>
    <div class="stack" style="gap:8px"><h2>Metode pembayaran</h2><div class="chips">${pays.map((k) => `<button class="chip" data-pay="${k}" aria-pressed="${k === form.payment}">${PAY[k]}</button>`).join('')}</div></div>
    <div class="grow"></div>
    <section class="card stack" style="gap:6px">${applied ? `<div class="row"><span>Subtotal</span><span class="num">${rp(sub)}</span></div><div class="row"><span>Voucher ${esc(applied.code)}</span><span class="num">−${rp(applied.discount)}</span></div>` : ''}
      <div class="row total"><span>Total</span><span class="num">${rp(total())}</span></div></section>
    <button class="btn wide" id="send">Kirim Pesanan</button><a class="btn alt wide" href="#/menu">Tambah Menu Lain</a>`;
}
const STEPS = [['baru', 'Pesanan diterima', 'Menunggu barista'], ['diproses', 'Sedang diproses', 'Barista sedang meracik'], ['siap', 'Siap diantar', 'Menuju mejamu'], ['selesai', 'Selesai', 'Selamat menikmati']];
const HEAD = { baru: 'Pesananmu sudah diterima', diproses: 'Kopimu sedang disiapkan', siap: 'Pesananmu siap diantar', selesai: 'Selamat menikmati', batal: 'Pesanan dibatalkan' };
let seen = {};
async function pesanan() {
  if (!last) return '<h1>Belum ada pesanan</h1><a class="btn" href="#/menu">Lihat Menu</a>';
  let o;
  try { o = await api(`orders/${last}`); } catch (e) {
    if (e.status === 404) { last = null; store('last', null); }
    throw e;
  }
  const at = STEPS.findIndex((s) => s[0] === o.status), open = !['selesai', 'batal'].includes(o.status);
  if (open) poll = setTimeout(route, 2000);
  if (seen.id === o.id && seen.status !== o.status) { toast(HEAD[o.status]); navigator.vibrate?.(200); }
  seen = o;
  const payInfo = !o.paid && o.status !== 'batal' && (o.payment === 'qris'
    ? (o.qrisImage ? `<p>Pindai QRIS ini dan bayar ${rp(o.total)}, lalu tunjukkan buktinya ke kasir.</p><img class="qris" src="${esc(o.qrisImage)}" alt="Kode QRIS kedai">` : `<p>Total ${rp(o.total)}. QRIS ini hanya contoh dan belum bisa dipakai membayar. Silakan bayar di kasir.</p><img class="qris" src="/ngalirnod/images/qris-contoh.svg" alt="QRIS contoh, bukan untuk membayar">`)
    : o.payment === 'transfer' ? `<p>${o.bankInfo ? `Transfer ${rp(o.total)} ke:<br><b>${esc(o.bankInfo).replace(/\n/g, '<br>')}</b>` : 'Tanyakan nomor rekening ke kasir.'}</p>` : `<p>Bayar ${rp(o.total)} di kasir.</p>`);
  return `<section class="hero status">${waves}<div class="row"><span class="pill glass">Pesanan #${o.id}</span>${o.table_no ? `<span class="pill">Meja ${o.table_no}</span>` : ''}</div><h1>${HEAD[o.status]}</h1>
      ${open && o.prepMinutes ? `<p>Perkiraan siap ± ${o.prepMinutes} menit</p>` : ''}${open ? '<p class="live">Status diperbarui langsung</p>' : ''}</section>
    ${o.status === 'batal' ? '<p>Tanyakan ke kasir jika ini tidak sesuai.</p>' : `<section class="card"><ol class="steps">${STEPS.map(([k, t, d], i) => { const done = i < at || i === 0 || o.status === 'selesai'; const now = i === at && !done; return `<li class="${done ? 'done' : now ? 'now' : ''}" ${i === at ? 'aria-current="step"' : ''}><i aria-hidden="true">${done ? '✓' : now ? '●' : ''}</i><div><b>${t}</b><br><span class="muted">${i ? d : jam(o.created_at)}</span></div></li>`; }).join('')}</ol></section>`}
    <section class="card stack" style="gap:8px"><h2>Ringkasan</h2>${o.items.map((i) => `<div class="row"><span>${esc(i.name)} x${i.qty}</span><span class="num">${rp(i.price * i.qty)}</span></div>`).join('')}
      ${o.discount ? `<div class="row"><span>Voucher ${esc(o.promo_code)}</span><span class="num">−${rp(o.discount)}</span></div>` : ''}<div class="row total"><span>Total</span><span class="num">${rp(o.total)}</span></div></section>
    ${o.paid ? '<p><span class="pill">Lunas</span></p>' : payInfo ? `<section class="card stack"><h2>Pembayaran</h2>${payInfo}</section>` : ''}
    <div class="grow"></div><a class="btn alt wide" href="#/menu">Pesan Lagi</a>`;
}
function info() {
  const h = shop.hours, days = [['Senin – Jumat', h.weekday], ['Sabtu', h.saturday], ['Minggu', h.sunday]].filter((d) => d[1][0]);
  const wa = shop.whatsapp.replace(/\D/g, '').replace(/^0/, '62');
  return `<h1>Kunjungi NGALIR.</h1>${photo(shop.photo, 'Suasana kedai', 'Foto kedai')}
    ${shop.address ? `<section class="card"><h2>Lokasi</h2><p>${esc(shop.address)}</p></section>` : ''}
    ${days.length ? `<section class="card"><h2>Jam operasional</h2>${days.map(([d, t]) => `<div class="row"><span>${d}</span><span class="num">${t[0]} – ${t[1]}</span></div>`).join('')}</section>` : ''}
    ${wa ? `<a class="btn alt" href="https://wa.me/${wa}" rel="noopener">Hubungi lewat WhatsApp</a>` : ''}
    ${shop.promos.map((p) => `<section class="promo"><span class="pill glass">Promo</span><h2>${esc(p.title)}</h2><p>${esc(p.detail)}</p><p>${tanggal(p.starts)} – ${tanggal(p.ends)}</p><button class="btn alt" data-code="${esc(p.code)}">Pakai kode ${esc(p.code)}</button></section>`).join('')}
    <a class="btn wide" href="#/menu">Lihat Menu</a>`;
}

const pages = { menu, keranjang, pesanan, info };
let shown, shownHtml;
async function route() {
  if (Date.now() > until) return location.reload(); // masa scan habis: server menutup halaman
  if (!shop) return;
  clearTimeout(poll);
  const name = location.hash.slice(2), page = pages[name] || menu;
  let html;
  try { html = await page(); } catch (e) { html = `<h1>Belum bisa dibuka</h1><p>${esc(e.message)}</p><button class="btn" data-retry>Coba Lagi</button>`; if (last) poll = setTimeout(route, 3000); }
  if (name !== location.hash.slice(2)) return clearTimeout(poll);
  app.className = page === pesanan || page === keranjang ? 'plain' : '';
  // Status dicek terus; gambar ulang hanya jika isinya berubah.
  if (shown !== name || page !== pesanan || html !== shownHtml) app.innerHTML = html;
  shownHtml = html;
  nav.hidden = !!app.className;
  nav.innerHTML = [['menu', 'Menu'], ['keranjang', `Keranjang${count() ? ` (${count()})` : ''}`], ['info', 'Info']].map(([k, t]) => `<a href="#/${k}" ${k === name ? 'aria-current="page"' : ''}>${t}</a>`).join('');
  if (shown !== name) scrollTo(0, 0);
  shown = name;
}

document.addEventListener('input', (e) => { if (e.target.id === 'note') form.note = e.target.value; if (e.target.id === 'code') form.code = e.target.value; });
async function useCode(code) {
  form.code = code; applied = null;
  if (code.trim()) try { applied = await api('quote', 'POST', { items: items(), code }); } catch (e) { toast(e.message); }
  route();
}
document.addEventListener('submit', (e) => { e.preventDefault(); useCode(form.code); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.add) { setQty(d.add, (cart[d.add] || 0) + 1); toast(`${item(d.add).name} masuk keranjang`); route(); }
  if (d.cat) { cat = d.cat; route(); }
  if (d.qty) { const [id, n] = d.qty.split(','); setQty(id, cart[id] + Number(n)); route(); }
  if (d.pay) { form.payment = d.pay; route(); }
  if (d.code) { location.hash = '#/keranjang'; if (count()) useCode(d.code); else form.code = d.code; }
  if ('retry' in d) start();
  if (b.id === 'send') {
    // Voucher yang diketik tapi belum diterapkan: tampilkan total barunya dulu, jangan langsung kirim.
    if (form.code.trim().toUpperCase() !== (applied?.code || '')) return useCode(form.code);
    b.disabled = true;
    try {
      const r = await api('orders', 'POST', { items: items(), table, key, note: form.note, payment: form.payment, code: applied?.code || '', total: total() });
      last = r.token; store('last', last); cart = {}; store('cart', cart);
      form = { note: '', payment: '', code: '' }; applied = null;
      location.hash = '#/pesanan';
    } catch (err) {
      applied = null; toast(err.message);
      if ([403, 409].includes(err.status)) start(); else route();
    }
  }
});
addEventListener('hashchange', route);
// Saat HP dibuka lagi, langsung tampilkan status terbaru.
document.addEventListener('visibilitychange', () => { if (!document.hidden && shown === 'pesanan') route(); });

async function start() {
  if (location.search || !location.hash) history.replaceState(null, '', '/ngalirnod/pesan/#/menu');
  try { shop = await api(`shop?table=${table}&key=${key}`); } catch (e) {
    if (e.status === 403) return location.reload();
    app.innerHTML = `<h1>Menu belum bisa dibuka</h1><p>${esc(e.message)}</p><button class="btn" data-retry>Coba Lagi</button>`; return;
  }
  route();
}
start();
