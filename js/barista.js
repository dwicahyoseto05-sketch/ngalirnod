import { $, esc, jam, mark, api, toast } from './util.js?v=0c2664fd';

const app = $('#app');
const COLS = [['baru', 'Pesanan baru', 'diproses', 'Proses'], ['diproses', 'Sedang diproses', 'siap', 'Pesanan Siap'], ['siap', 'Siap diantar', 'selesai', 'Selesai']];
let timer, shown, turn = 0;

const card = (o, to, label) => `<article class="card order ${o.status === 'baru' ? 'new' : ''}"><div class="row"><h3>${o.table_no ? `Meja ${o.table_no}` : 'Tanpa meja'}</h3><span class="muted num">#${o.id}, ${jam(o.created_at)}</span></div>
  <ul>${o.items.map((i) => `<li><b class="num">${i.qty}</b><span>${esc(i.name)}</span></li>`).join('')}</ul>${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}
  <button class="btn wide" data-id="${o.id}" data-to="${to}" aria-label="${label}, pesanan ${o.id}">${label}</button></article>`;

async function load() {
  clearTimeout(timer);
  const mine = ++turn;
  let html;
  try {
    const orders = await api('admin/barista');
    if (mine !== turn) return;
    html = `<div class="board">${COLS.map(([st, title, to, label]) => { const l = orders.filter((o) => o.status === st); return `<section class="col"><div class="row"><h2>${title}</h2><span class="pill">${l.length}</span></div>${l.map((o) => card(o, to, label)).join('') || '<p class="card muted">Tidak ada pesanan.</p>'}</section>`; }).join('')}</div>`;
    const baru = orders.filter((o) => o.status === 'baru').length;
    document.title = `${baru ? `(${baru}) ` : ''}Barista | NGALIR.`;
  } catch (e) {
    if (e.status === 401) return location.replace('/ngalirnod/admin/');
    if (mine !== turn) return;
    html = `<p class="error" role="alert">${esc(e.message)} Mencoba lagi otomatis.</p>`;
  }
  if (html !== shown) app.innerHTML = shown = html;
  timer = setTimeout(load, 3000);
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'logout') { try { await api('admin/logout', 'POST', {}); location.href = '/ngalirnod/admin/'; } catch (err) { toast(err.message); } return; }
  b.disabled = true;
  try { await api(`admin/barista/${b.dataset.id}`, 'PATCH', { status: b.dataset.to }); } catch (err) { toast(err.message); b.disabled = false; }
  load();
});

const { user } = await api('admin/me').catch(() => ({}));
$('#top').innerHTML = `${mark}<h1>Barista</h1>${user && user.role !== 'barista' ? '<a href="/ngalirnod/admin/">Admin</a>' : ''}${user?.id ? '<button id="logout">Keluar</button>' : ''}`;
load();
