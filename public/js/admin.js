import { $, esc, rp, PAY, CATS, tanggal, jam, photo, waves, mark, api, toast } from './util.js';

const app = $('#app'), side = $('#side'), dlg = $('#dlg');
let me, poll, data, range = 'mingguan', cat = 'Semua', search = '';
const owner = () => me.role === 'pemilik';
const pct = (g) => g === null ? '' : `<span class="pill">${g >= 0 ? '+' : ''}${g}% dari periode lalu</span>`;
const head = (title, right = '', sub = '') => `<div class="head"><div><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>${right}</div>`;
const field = (label, name, value = '', attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (label, name, opts, value) => `<label>${label}<select name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const check = (label, name, on) => `<label class="row"><span>${label}</span><input class="switch" type="checkbox" name="${name}" ${on ? 'checked' : ''}></label>`;
const picture = (label, name, src) => `<div><label>${label}<input type="file" accept="image/png,image/jpeg,image/webp" data-img="${name}"></label><input type="hidden" name="${name}" value="${esc(src)}">
  <div class="row" data-preview="${name}" style="margin-top:8px" ${src ? '' : 'hidden'}><img src="${esc(src)}" alt="Pratinjau" style="height:80px;border-radius:10px"><button type="button" class="btn alt small" data-clear="${name}">Hapus gambar</button></div></div>`;

/* ---------- grafik ---------- */
function chart(series, previous) {
  const max = Math.max(1, ...series.map((s) => s.value), ...(previous || []).map((s) => s.value));
  const X = (i) => i / (series.length - 1) * 100, Y = (v) => 96 - v / max * 88;
  const path = (s) => s.map((p, i) => { if (!i) return `M0 ${Y(p.value)}`; const mid = (X(i - 1) + X(i)) / 2; return `C${mid} ${Y(s[i - 1].value)} ${mid} ${Y(p.value)} ${X(i)} ${Y(p.value)}`; }).join('');
  const every = Math.ceil(series.length / 8), dark = !!previous, stroke = dark ? '#8fabff' : '#0a39b8';
  return `<div class="chart"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${stroke}" stop-opacity=".35"/><stop offset="1" stop-color="${stroke}" stop-opacity="0"/></linearGradient></defs>
    ${[8, 37, 67, 96].map((y) => `<path d="M0 ${y}H100" stroke="${dark ? '#1c3d94' : '#e6ecfc'}" vector-effect="non-scaling-stroke"/>`).join('')}
    <path d="${path(series)}V100H0Z" fill="url(#g)"/>${previous ? `<path d="${path(previous)}" fill="none" stroke="#8fabff" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>` : ''}
    <path d="${path(series)}" fill="none" stroke="${stroke}" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>
    ${series.map((p, i) => `<i tabindex="0" role="img" style="left:${X(i)}%;top:${Y(p.value)}%" data-t="${p.label}: ${rp(p.value)}" aria-label="${p.label}: ${rp(p.value)}"></i>`).join('')}</div>
    <div class="axis" aria-hidden="true">${series.filter((_, i) => i % every === 0).map((p) => `<span>${p.label}</span>`).join('')}</div>`;
}
const topList = (top) => `<h2>Menu terlaris</h2>${top.map((t) => `<div><div class="row"><span>${esc(t.name)}</span><b class="num">${t.qty}</b></div><div class="bar"><i style="width:${t.qty / top[0].qty * 100}%"></i></div></div>`).join('') || '<p class="muted">Muncul setelah ada pesanan.</p>'}`;

/* ---------- halaman ---------- */
async function ringkasan() {
  const s = await api('admin/summary'), h = new Date().getHours();
  poll = 15000;
  return `${head(`Selamat ${h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'}, ${esc(me.name)}`, `<div class="chips"><form id="search"><input type="search" name="q" placeholder="Cari pesanan…" aria-label="Cari pesanan"></form><button class="btn" data-act="manual">+ Pesanan Manual</button></div>`, new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}
    <div class="g4"><div class="card stat hero"><p>Pendapatan hari ini</p><b>${rp(s.revenue)}</b></div>
      ${[['Pesanan', s.orders], ['Menu terjual', s.sold], ['Meja aktif', `${s.activeTables} / ${s.tableCount}`]].map(([l, v]) => `<div class="card stat"><p class="muted">${l}</p><b>${v}</b></div>`).join('')}</div>
    <div class="g2"><section class="card"><div class="row"><h2>Penjualan 7 hari terakhir</h2>${pct(s.growth)}</div>${chart(s.series)}</section><section class="card stack">${topList(s.top)}</section></div>
    <p class="muted">Pendapatan dihitung dari pesanan yang sudah ditandai lunas.</p>`;
}
async function pesanan() {
  data = await api('admin/orders');
  poll = 5000;
  const q = search.toLowerCase(), list = data.filter((o) => !q || `#${o.id} meja ${o.table_no} ${o.note} ${o.items.map((i) => i.name).join(' ')}`.toLowerCase().includes(q));
  const next = { baru: ['diproses', 'Proses'], diproses: ['siap', 'Siap Diantar'], siap: ['selesai', 'Selesaikan'] };
  const card = (o) => `<article class="card"><div class="row"><h3>${o.table_no ? `Meja ${o.table_no}` : 'Tanpa meja'} <span class="muted">#${o.id}</span></h3><span class="muted num">${jam(o.created_at)}</span></div>
    <p>${o.items.map((i) => `${esc(i.name)} x${i.qty}`).join(', ')}</p>${o.note ? `<p class="muted">Catatan: ${esc(o.note)}</p>` : ''}
    <div class="row"><span class="num"><b>${rp(o.total)}</b> <span class="muted">${PAY[o.payment]}</span></span><button class="pill ${o.paid ? 'dark' : ''}" data-paid="${o.id},${o.paid ? 0 : 1}" aria-pressed="${!!o.paid}">${o.paid ? 'Lunas' : 'Tandai lunas'}</button></div>
    ${next[o.status] ? `<button class="btn wide ${o.status === 'baru' ? '' : 'alt'}" data-status="${o.id},${next[o.status][0]}">${next[o.status][1]}</button>` : ''}
    ${o.status === 'baru' ? `<button class="btn alt small danger" data-status="${o.id},batal">Batalkan</button>` : ''}</article>`;
  const cols = [['Baru', ['baru']], ['Diproses', ['diproses', 'siap']], ['Selesai', ['selesai']]];
  return `${head('Pesanan Masuk', '<button class="btn" data-act="manual">+ Pesanan Manual</button>', 'Diperbarui otomatis tiap 5 detik')}
    ${search ? `<div><button class="chip" data-act="clearsearch">Hasil untuk “${esc(search)}”: hapus pencarian</button></div>` : ''}
    <div class="board">${cols.map(([t, st]) => { const l = list.filter((o) => st.includes(o.status)); if (t === 'Selesai') l.reverse(); return `<section class="col"><div class="row"><h2>${t}</h2><span class="pill">${l.length}</span></div>${l.map(card).join('') || '<p class="muted">Belum ada pesanan.</p>'}</section>`; }).join('')}</div>`;
}
async function menu() {
  data = await api('admin/menu');
  const list = data.filter((m) => cat === 'Semua' || m.category === cat);
  return `${head('Kelola Menu', owner() ? '<button class="btn" data-act="menu">+ Tambah Menu</button>' : '')}
    ${data.some((m) => m.sample) ? '<p class="card">Harga bertanda <b>contoh</b> bukan harga asli kedaimu. Buka Edit, isi harga yang benar, lalu simpan.</p>' : ''}
    <div class="chips">${['Semua', ...CATS].map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${c === cat}">${c}</button>`).join('')}</div>
    <div class="items">${list.map((m) => `<article class="card">${photo(m.photo, m.name, 'Foto menu')}<h3>${esc(m.name)}</h3><p class="muted num">${rp(m.price)}${m.sample ? ' (contoh)' : ''}</p>
      <div class="row"><button class="pill ${m.available ? '' : 'dark'}" data-avail="${m.id},${m.available ? 0 : 1}" title="Klik untuk mengubah">${m.available ? 'Tersedia' : 'Habis'}</button>${owner() ? `<button class="btn alt small" data-menu="${m.id}" aria-label="Edit ${esc(m.name)}">Edit</button>` : ''}</div></article>`).join('')}</div>
    ${list.length ? '' : '<p class="muted">Belum ada menu di kategori ini.</p>'}`;
}
async function barcode() {
  const s = data = await api('admin/settings');
  return `${head('Barcode Meja', '', 'Satu QR untuk setiap meja')}
    <div class="g2" style="grid-template-columns:minmax(0,1fr)"><form id="qr" class="card noprint"><div class="g4" style="align-items:end">
      ${field('Alamat web', 'baseUrl', s.baseUrl, 'required')}${field('Jumlah meja', 'tableCount', s.tableCount, 'type="number" min="1" max="200" required')}
      ${select('Ukuran cetak', 'qrSize', [[4, 'Kecil (4 cm)'], [6, 'Sedang (6 cm)'], [8, 'Besar (8 cm)']], s.qrSize)}
      <div class="chips"><button class="btn">Buat QR</button><button type="button" class="btn alt" data-act="print">Cetak Semua</button></div></div>
      <p class="muted" style="margin-top:12px">HP pelanggan harus bisa membuka alamat ini. Untuk alamat berupa angka (IP lokal), HP harus memakai Wi-Fi yang sama dengan komputer ini.</p></form>
    <div class="qrs" style="--cm:${s.qrSize}cm">${Array.from({ length: s.tableCount }, (_, i) => `<div class="card"><img src="/api/admin/qr/${i + 1}?u=${encodeURIComponent(s.baseUrl)}" alt="QR meja ${i + 1}"><b>Meja ${i + 1}</b><button class="btn alt small noprint" data-qr="${i + 1}">Unduh QR</button></div>`).join('')}</div></div>`;
}
async function promo() {
  const p = await api('admin/promos'); data = p.list;
  const main = data.find((x) => x.main), rest = data.filter((x) => x !== main);
  const period = (x) => `${tanggal(x.starts)} – ${tanggal(x.ends)}`;
  return `${head('Promo & Voucher', '<button class="btn" data-act="promo">+ Buat Promo</button>', 'Atur promo yang tampil di halaman pelanggan')}
    <div class="g4">${[['Promo aktif', p.active], ['Voucher terpakai bulan ini', p.used], ['Potongan bulan ini', rp(p.discount)]].map(([l, v]) => `<div class="card stat"><p class="muted">${l}</p><b>${v}</b></div>`).join('')}</div>
    ${data.length ? '' : '<p class="card">Belum ada promo. Buat yang pertama, lalu pelanggan bisa memakai kodenya di keranjang.</p>'}
    <div class="g2">${main ? `<section class="hero main-promo">${waves}<span class="pill glass">Promo utama, ${main.status.toLowerCase()}</span><h2>${esc(main.title)}</h2><p>${esc(main.detail)}</p><p>${period(main)}</p><div style="flex:1"></div><div class="chips"><button class="btn alt" data-promo="${main.id}">Edit Promo</button><span class="pill glass" style="align-self:center">Kode: ${esc(main.code)}</span></div></section>` : ''}
    <div class="stack">${rest.map((x) => `<section class="card stack" style="gap:6px"><div class="row"><span class="pill">${x.status}</span><input class="switch" type="checkbox" data-toggle="${x.id}" aria-label="Aktifkan ${esc(x.title)}" ${x.active ? 'checked' : ''}></div><h2>${esc(x.title)}</h2><p class="muted">${esc(x.detail)}</p><div class="row"><span class="muted">${period(x)}<br>Kode ${esc(x.code)}</span><button class="btn alt small" data-promo="${x.id}">Edit</button></div></section>`).join('')}</div></div>`;
}
async function laporan() {
  const r = await api(`admin/report?range=${range}`), all = r.categories.reduce((a, c) => a + c.qty, 0);
  const colors = ['#8fabff', '#dbe5ff', '#4a6fd8'], word = { harian: 'hari ini', mingguan: '7 hari terakhir', bulanan: '30 hari terakhir' }[range];
  let at = 0;
  const cats = r.categories.map((c, i) => { const p = c.qty / all * 100, o = { ...c, p, at, color: colors[i % 3] }; at += p; return o; });
  return `${head('Laporan Penjualan', `<div class="chips">${['harian', 'mingguan', 'bulanan'].map((k) => `<button class="chip" data-range="${k}" aria-pressed="${k === range}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}<button class="btn alt" data-act="print">Unduh PDF</button></div>`)}
    <div class="g2"><section class="card"><p class="muted">Total pendapatan ${word}</p><p class="big num">${rp(r.total)}</p>${pct(r.growth)}${chart(r.series, r.previous)}<p class="muted" style="margin-top:14px">Garis penuh: ${word}. Garis putus-putus: periode sebelumnya. Hanya pesanan lunas.</p></section>
    <div class="stack"><section class="card"><h2>Penjualan per kategori</h2>${all ? `<div class="row" style="justify-content:flex-start;gap:20px;margin-top:12px"><svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Porsi kategori">${cats.map((c) => `<circle cx="21" cy="21" r="15.915" fill="none" stroke="${c.color}" stroke-width="8" stroke-dasharray="${c.p} ${100 - c.p}" stroke-dashoffset="${25 - c.at}"/>`).join('')}</svg><div>${cats.map((c) => `<p><span class="key" style="background:${c.color}"></span>${esc(c.name)} ${Math.round(c.p)}%</p>`).join('')}</div></div>` : '<p class="muted">Muncul setelah ada pesanan.</p>'}</section><section class="card stack">${topList(r.top)}</section></div></div>`;
}
const ROLES = { barista: 'Barista', kasir: 'Kasir', pemilik: 'Pemilik' };
const userList = (users) => users.length ? users.map((u) => `<div class="row"><div><b>${esc(u.name)}</b> <span class="pill">${ROLES[u.role]}</span><br><span class="muted">${esc(u.username)}</span></div><button type="button" class="btn alt small" data-user="${u.id}">Kelola</button></div>`).join('') : '<p class="muted">Tidak wajib. Tanpa akun, admin terbuka langsung di komputer ini saja. Setelah akun dibuat, admin meminta login.</p>';
async function pengaturan() {
  const [s, users] = await Promise.all([api('admin/settings'), api('admin/users')]);
  data = users;
  const hour = (label, k) => `<div class="row"><span>${label}</span><span class="row" style="flex:none"><input type="time" name="${k}0" value="${s.hours[k][0]}" aria-label="${label} buka"><span>–</span><input type="time" name="${k}1" value="${s.hours[k][1]}" aria-label="${label} tutup"></span></div>`;
  return `${head('Pengaturan Kedai', '<button class="btn" form="settings">Simpan Perubahan</button>', 'Info yang tampil di website pelanggan')}
    <form id="settings" class="g2"><section class="card stack"><h2>Info kedai</h2><div class="g4">${field('Nama kedai', 'name', s.name, 'required maxlength="80"')}${field('No. WhatsApp', 'whatsapp', s.whatsapp, 'type="tel" maxlength="20" placeholder="08…"')}</div>
      <label>Alamat<textarea name="address" maxlength="200">${esc(s.address)}</textarea></label>${picture('Foto kedai', 'photo', s.photo)}
      ${field('Perkiraan waktu siap (menit, 0 = tidak ditampilkan)', 'prepMinutes', s.prepMinutes, 'type="number" min="0" max="240"')}
      <h2>Jam operasional</h2>${hour('Senin – Jumat', 'weekday')}${hour('Sabtu', 'saturday')}${hour('Minggu', 'sunday')}<p class="muted">Kosongkan jam untuk hari libur.</p></section>
    <div class="stack"><section class="card stack" style="gap:8px"><h2>Metode pembayaran</h2>${check('Bayar di kasir', 'kasir', s.payments.kasir)}${check('QRIS', 'qris', s.payments.qris)}${picture('Gambar QRIS', 'qrisImage', s.qrisImage)}${s.qrisImage ? '' : '<p class="muted">Selama kosong, pelanggan melihat QRIS contoh yang tidak bisa dipakai membayar.</p>'}${check('Transfer bank', 'transfer', s.payments.transfer)}<label>Info rekening<textarea name="bankInfo" maxlength="200" placeholder="Bank, nomor rekening, nama pemilik">${esc(s.bankInfo)}</textarea></label></section>
      <section class="card stack"><div class="row"><h2>Akun karyawan</h2><button type="button" class="btn alt small" data-act="user">+ Tambah</button></div><div id="users" class="stack">${userList(users)}</div></section></div></form>`;
}

/* ---------- formulir dialog ---------- */
function openForm(title, html, submit, { label = 'Simpan', remove } = {}) {
  dlg.innerHTML = `<form class="stack"><h2>${title}</h2>${html}<p class="error" role="alert"></p><div class="row"><button type="button" class="btn alt" data-act="close">Tutup</button><span class="chips">${remove ? '<button type="button" class="btn alt danger" id="remove">Hapus</button>' : ''}<button class="btn">${label}</button></span></div></form>`;
  const form = $('form', dlg), run = async (fn, msg) => { try { await fn(); dlg.close(); toast(msg); if ($('#users')) { if (!me.id) return start(); $('#users').innerHTML = userList(data = await api('admin/users')); } else route(); } catch (e) { $('.error', dlg).textContent = e.message; } };
  form.onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); run(() => submit(values(form)), 'Tersimpan'); };
  if (remove) $('#remove').onclick = () => confirm('Hapus permanen? Ini tidak bisa dibatalkan.') && run(remove, 'Terhapus');
  dlg.showModal();
}
function values(form) {
  const o = Object.fromEntries(new FormData(form));
  form.querySelectorAll('[type=checkbox][name]').forEach((c) => { o[c.name] = c.checked; });
  return o;
}
const save = (path, id) => (v) => api(id ? `${path}/${id}` : path, id ? 'PUT' : 'POST', v);
function menuForm(m) {
  openForm(m ? 'Edit menu' : 'Tambah menu', `${field('Nama menu', 'name', m?.name, 'required maxlength="60"')}${field('Deskripsi', 'description', m?.description, 'maxlength="120"')}
    <div class="two">${select('Kategori', 'category', CATS.map((c) => [c, c]), m?.category)}${field('Harga (Rp)', 'price', m?.price, 'type="number" min="1" required')}</div>${picture('Foto', 'photo', m?.photo || '')}
    ${check('Tersedia', 'available', m ? m.available : true)}${check('Jadikan menu andalan', 'featured', m?.featured)}`, save('admin/menu', m?.id), { remove: m && (() => api(`admin/menu/${m.id}`, 'DELETE')) });
}
function promoForm(p) {
  openForm(p ? 'Edit promo' : 'Buat promo', `${field('Judul', 'title', p?.title, 'required maxlength="60"')}${field('Detail', 'detail', p?.detail, 'maxlength="160"')}
    <div class="two">${select('Jenis', 'type', [['persen', 'Diskon persen'], ['potongan', 'Potongan rupiah'], ['beli2gratis1', 'Beli 2 gratis 1']], p?.type)}${field('Nilai (% atau Rp)', 'value', p?.value || '', 'type="number" min="0"')}
    ${select('Berlaku untuk', 'category', [['', 'Semua menu'], ...CATS.map((c) => [c, c])], p?.category)}${field('Kode', 'code', p?.code, 'required maxlength="30"')}
    ${field('Mulai', 'starts', p?.starts, 'type="date" required')}${field('Selesai', 'ends', p?.ends, 'type="date" required')}</div><p class="muted">Untuk beli 2 gratis 1, nilai boleh dikosongkan. Yang gratis adalah item termurah.</p>
    ${check('Aktif', 'active', p ? p.active : true)}${check('Jadikan promo utama', 'main', p?.main)}`, save('admin/promos', p?.id), { remove: p && (() => api(`admin/promos/${p.id}`, 'DELETE')) });
}
function userForm(u) {
  const pw = field(u ? 'Kata sandi baru' : 'Kata sandi', 'password', '', 'type="password" minlength="8" required autocomplete="new-password"');
  if (u) openForm(esc(u.name), pw, (v) => api(`admin/users/${u.id}/password`, 'PUT', v), { label: 'Ganti Sandi', remove: u.id !== me.id && (() => api(`admin/users/${u.id}`, 'DELETE')) });
  else openForm('Tambah karyawan', `${field('Nama', 'name', '', 'required maxlength="60"')}${field('Nama pengguna', 'username', '', 'required maxlength="40" autocomplete="off"')}${pw}${select('Peran', 'role', Object.entries(ROLES), data.length ? 'kasir' : 'pemilik')}<p class="muted">Barista hanya bisa membuka layar barista. Kasir juga bisa membuka ringkasan, pesanan, dan status menu.</p>`, save('admin/users'));
}
async function manualForm() {
  const [list, s] = await Promise.all([api('admin/menu'), api('admin/settings')]);
  openForm('Pesanan manual', `<div class="two">${select('Meja', 'table', [['', 'Tanpa meja'], ...Array.from({ length: s.tableCount }, (_, i) => [i + 1, `Meja ${i + 1}`])])}${select('Pembayaran', 'payment', Object.keys(PAY).filter((k) => s.payments[k]).map((k) => [k, PAY[k]]))}</div>
    ${list.filter((m) => m.available).map((m) => `<label class="row"><span>${esc(m.name)} <span class="muted num">${rp(m.price)}</span></span><input type="number" name="q${m.id}" min="0" max="50" placeholder="0" style="width:84px;margin:0"></label>`).join('')}
    ${field('Nama & catatan', 'note', '', 'maxlength="200"')}${field('Kode voucher', 'code', '', 'maxlength="30"')}`,
  (v) => api('admin/orders', 'POST', { table: v.table, payment: v.payment, note: v.note, code: v.code, items: list.map((m) => ({ id: m.id, qty: Number(v[`q${m.id}`] || 0) })).filter((i) => i.qty) }), { label: 'Buat Pesanan' });
}

/* ---------- navigasi ---------- */
const PAGES = { ringkasan: ['Ringkasan', ringkasan], pesanan: ['Pesanan Masuk', pesanan], menu: ['Kelola Menu', menu], barcode: ['Barcode Meja', barcode, 1], promo: ['Promo', promo, 1], laporan: ['Laporan', laporan, 1], pengaturan: ['Pengaturan', pengaturan, 1] };
let timer, turn = 0, shown;
async function route(auto) {
  clearTimeout(timer); poll = 0;
  const mine = ++turn;
  let key = location.hash.slice(2);
  if (!PAGES[key] || (PAGES[key][2] && !owner())) key = 'ringkasan';
  let html;
  try { html = await PAGES[key][1](); } catch (e) {
    if (e.status === 401) return start();
    html = `${head(PAGES[key][0])}<p class="error">${esc(e.message)}</p><div><button class="btn" data-act="reload">Coba Lagi</button></div>`; poll = 10000;
  }
  if (mine !== turn) return;
  document.body.className = key === 'laporan' ? 'in dark' : 'in';
  document.title = `${PAGES[key][0]} | NGALIR.`;
  side.innerHTML = `<div class="brand">${mark}<span>NGALIR.<small>Coffee and Journey</small></span></div>${Object.entries(PAGES).filter(([, p]) => !p[2] || owner()).map(([k, p]) => `<a href="#/${k}" ${k === key ? 'aria-current="page"' : ''}>${p[0]}</a>`).join('')}<a href="/barista">Layar Barista</a><p class="who">${esc(me.name)}</p>${me.id ? '<button data-act="logout">Keluar</button>' : ''}`;
  side.hidden = false;
  // Pembaruan otomatis tanpa perubahan tidak menggambar ulang, supaya fokus dan tooltip tidak hilang.
  if (auto !== 'auto' || html !== shown) app.innerHTML = shown = html;
  if (poll) timer = setTimeout(refresh, poll);
}
// Jangan gambar ulang saat dialog terbuka atau kolom sedang diketik.
function refresh() { if (dlg.open || document.activeElement?.matches('#app input')) timer = setTimeout(refresh, 2000); else route('auto'); }

async function start() {
  clearTimeout(timer); turn++;
  let s;
  try { s = await api('admin/me'); } catch (e) { app.innerHTML = `<p class="error">${esc(e.message)}</p><button class="btn" data-act="restart">Coba Lagi</button>`; return; }
  me = s.user;
  if (me?.role === 'barista') return location.replace('/barista');
  if (me) return route();
  side.hidden = true; document.body.className = '';
  if (s.noAccounts) { app.innerHTML = `<div class="card login stack">${mark}<h1>Buka dari komputer kasir</h1><p>Admin hanya terbuka di komputer tempat website ini berjalan. Untuk membukanya dari perangkat lain, tambahkan akun di Pengaturan pada komputer itu.</p></div>`; return; }
  app.innerHTML = `<form id="login" class="card login stack">${mark}<h1>Masuk ke admin</h1>${field('Nama pengguna', 'username', '', 'required autocomplete="username"')}${field('Kata sandi', 'password', '', 'type="password" required autocomplete="current-password"')}
    <p class="error" role="alert"></p><button class="btn">Masuk</button></form>`;
}

/* ---------- aksi ---------- */
const ACT = {
  manual: manualForm, menu: () => menuForm(), promo: () => promoForm(), user: () => userForm(), close: () => dlg.close(), print: () => print(), reload: route, restart: start,
  clearsearch: () => { search = ''; route(); }, logout: async () => { await api('admin/logout', 'POST', {}); start(); },
};
function downloadQr(no, img) {
  const c = document.createElement('canvas'), a = document.createElement('a');
  c.width = c.height = 1000;
  c.getContext('2d').drawImage(img, 0, 0, 1000, 1000);
  a.href = c.toDataURL('image/png'); a.download = `qr-meja-${no}.png`; a.click();
}
const byId = (id) => data.find((x) => x.id === Number(id));
async function patch(path, body) { try { await api(path, 'PATCH', body); } catch (e) { toast(e.message); } route(); }
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.act) try { await ACT[d.act](); } catch (err) { toast(err.message); }
  if (d.cat) { cat = d.cat; route(); }
  if (d.range) { range = d.range; route(); }
  if (d.qr) downloadQr(d.qr, $('img', b.parentElement));
  if (d.menu) menuForm(byId(d.menu));
  if (d.promo) promoForm(byId(d.promo));
  if (d.user) userForm(byId(d.user));
  if (d.paid) { const [id, v] = d.paid.split(','); patch(`admin/orders/${id}`, { paid: v === '1' }); }
  if (d.avail) { const [id, v] = d.avail.split(','); patch(`admin/menu/${id}`, { available: v === '1' }); }
  if (d.status) { const [id, v] = d.status.split(','); if (v !== 'batal' || confirm(`Batalkan pesanan #${id}?`)) patch(`admin/orders/${id}`, { status: v }); }
  if (d.clear) { $(`input[name=${d.clear}]`).value = ''; $(`[data-preview=${d.clear}]`).hidden = true; }
});
document.addEventListener('change', async (e) => {
  const { toggle, img } = e.target.dataset;
  if (toggle) patch(`admin/promos/${toggle}`, { active: e.target.checked });
  if (img && e.target.files[0]) try {
    const bmp = await createImageBitmap(e.target.files[0]), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = bmp.width * k; c.height = bmp.height * k;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', .88), box = $(`[data-preview=${img}]`);
    $(`input[name=${img}]`).value = url; $('img', box).src = url; box.hidden = false;
  } catch { toast('Gambar tidak bisa dibaca. Pakai PNG, JPG, atau WebP.'); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, v = values(f);
  try {
    if (f.id === 'login') { await api('admin/login', 'POST', v); start(); }
    if (f.id === 'search') { search = v.q.trim(); location.hash = '#/pesanan'; }
    if (f.id === 'qr') { await api('admin/qr', 'PUT', v); toast('QR diperbarui'); route(); }
    if (f.id === 'settings') {
      const hours = Object.fromEntries(['weekday', 'saturday', 'sunday'].map((k) => [k, [v[`${k}0`], v[`${k}1`]]]));
      await api('admin/settings', 'PUT', { ...v, hours, payments: { kasir: v.kasir, qris: v.qris, transfer: v.transfer } });
      toast('Tersimpan'); route();
    }
  } catch (err) { const p = $('.error', f); if (p) p.textContent = err.message; else toast(err.message); }
});
addEventListener('hashchange', route);
start();
