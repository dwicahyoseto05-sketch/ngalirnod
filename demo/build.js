'use strict';
// Membuat website demo statis untuk branch gh-pages: npm run demo
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, 'dist'));
const BASE = process.env.BASE || '/ngalirnod/', BROKERS = (process.env.BROKERS || 'wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt').split(',');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), s); };
// Penggantian yang tidak ketemu harus gagal, supaya demo tidak diam-diam rusak saat kode utama berubah.
const swap = (s, pairs) => pairs.reduce((a, [from, to]) => { if (!a.includes(from)) throw new Error(`Tidak ditemukan: ${from}`); return a.replaceAll(from, () => to); }, s);

for (const d of ['css', 'fonts', 'images', 'js']) fs.rmSync(path.join(out, d), { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
write('css/base.css', swap(read('public/css/base.css'), [['url(/fonts/', 'url(../fonts/']]));

// Data demo ini terlihat publik di browser, jadi jangan pakai kunci atau kata sandi sungguhan.
const key = (n) => crypto.createHmac('sha256', 'ngalir-demo-2026').update(`meja-${n}`).digest('hex').slice(0, 16);
const user = (id, name, role, password) => ({ id, name, username: role, role, hash: crypto.createHash('sha256').update(`ngalir:${role}:${password}`).digest('hex') });
write('js/config.js', `export const BASE = ${JSON.stringify(BASE)}, BROKERS = ${JSON.stringify(BROKERS)}, TOPIC = 'ngalir-demo-7c1e94b2a6';
export const KEYS = ${JSON.stringify(Array.from({ length: 50 }, (_, i) => key(i + 1)))};
export const USERS = ${JSON.stringify([user(1, 'Pemilik', 'pemilik', 'ngalir2026'), user(2, 'Kasir', 'kasir', 'kasir2026'), user(3, 'Barista', 'barista', 'barista2026')])};\n`);
for (const f of ['backend.js', 'relay.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, 'js', f));
execFileSync('npx', ['-y', 'esbuild@0.25', path.join(root, 'node_modules/qrcode/lib/core/qrcode.js'), '--bundle', '--minify', '--format=esm', `--outfile=${path.join(out, 'js/qrcode.js')}`], { stdio: 'inherit', shell: process.platform === 'win32' });

const util = read('public/js/util.js'), a = util.indexOf('export async function api('), b = util.indexOf('let timer;');
if (a < 0 || b < a) throw new Error('api() di util.js berubah');
write('js/util.js', `export { api } from './backend.js';\n${util.slice(0, a)}${util.slice(b)}`);
write('js/app.js', swap(read('public/js/app.js'), [["'/#/menu'", `'${BASE}pesan/#/menu'`], ['"/images/', `"${BASE}images/`], ['value="${esc(form.note)}"></label>', 'value="${esc(form.note)}"></label><p class="muted">Demo publik: jangan tulis data pribadi.</p>']]));
write('js/barista.js', swap(read('public/js/barista.js'), [["'/admin'", `'${BASE}admin/'`], ['"/admin"', `"${BASE}admin/"`]]));
write('js/admin.js', swap(read('public/js/admin.js'), [["'/barista'", `'${BASE}barista/'`], ['"/barista"', `"${BASE}barista/"`],
  ['/api/admin/qr/${i + 1}?u=${encodeURIComponent(s.baseUrl)}', '${qrSrc(i + 1)}'], ["from './util.js';", "from './util.js';\nimport { qrSrc } from './backend.js';"],
  ['HP pelanggan harus bisa membuka alamat ini. Untuk alamat berupa angka (IP lokal), HP harus memakai Wi-Fi yang sama dengan komputer ini.', 'Di versi demo, alamat web tidak bisa diubah. QR bisa dipindai dari jaringan mana pun.']]));

const html = (s) => s.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}`).replace(/from '\//g, `from '${BASE}`);
write('index.html', html(fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')));
write('admin/index.html', html(read('views/admin.html')));
write('barista/index.html', html(read('views/barista.html')));
write('pesan/index.html', html(swap(read('views/shop.html'), [['src="/js/app.js"', 'src="/js/pesan.js"'], [' data-table="{{table}}" data-key="{{key}}" data-left="{{left}}"', '']])));
// Tugas shopPage() di server.js: hanya terbuka lewat QR, lalu berlaku empat jam.
write('js/pesan.js', `import { validScan } from './backend.js';
const q = new URLSearchParams(location.search);
let scan = null;
if (q.has('meja')) scan = { table: Number(q.get('meja')), key: q.get('k'), until: Date.now() + 4 * 3600000 };
else try { scan = JSON.parse(localStorage.getItem('ngalir-scan')); } catch { /* belum pernah scan */ }
if (scan && scan.until > Date.now() && validScan(scan.table, scan.key)) {
  try { localStorage.setItem('ngalir-scan', JSON.stringify(scan)); } catch { /* mode privat */ }
  Object.assign(document.body.dataset, { table: scan.table, key: scan.key, left: Math.ceil((scan.until - Date.now()) / 1000) });
  import('./app.js');
} else document.querySelector('#app').innerHTML = '<h1>Halaman ini belum bisa dibuka</h1><p>Pindai kode QR di meja.</p><a class="btn" href="${BASE}">Lihat QR demo</a>';\n`);
// Nomor versi dari isi berkas, supaya browser tidak mencampur versi lama dari cache dengan versi baru.
const scripts = fs.readdirSync(path.join(out, 'js')), css = fs.readdirSync(path.join(out, 'css'));
const files = [...scripts.map((f) => `js/${f}`), ...css.map((f) => `css/${f}`)], pages = ['index.html', 'admin/index.html', 'barista/index.html', 'pesan/index.html'];
const text = (f) => fs.readFileSync(path.join(out, f), 'utf8');
const version = crypto.createHash('sha256').update(files.map(text).join('')).digest('hex').slice(0, 8);
for (const f of [...files.filter((x) => x.endsWith('.js') && x !== 'js/qrcode.js'), ...pages]) write(f, text(f).replace(/((?:\.|\/js|\/css)\/[\w-]+\.(?:js|css))(['"])/g, `$1?v=${version}$2`));
write('.nojekyll', '');
console.log(`Demo siap di ${out}`);
