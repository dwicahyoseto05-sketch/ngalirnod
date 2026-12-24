import { validScan } from './backend.js?v=c519a361';
const q = new URLSearchParams(location.search);
let scan = null;
if (q.has('meja')) scan = { table: Number(q.get('meja')), key: q.get('k'), until: Date.now() + 4 * 3600000 };
else try { scan = JSON.parse(localStorage.getItem('ngalir-scan')); } catch { /* belum pernah scan */ }
if (scan && scan.until > Date.now() && validScan(scan.table, scan.key)) {
  try { localStorage.setItem('ngalir-scan', JSON.stringify(scan)); } catch { /* mode privat */ }
  Object.assign(document.body.dataset, { table: scan.table, key: scan.key, left: Math.ceil((scan.until - Date.now()) / 1000) });
  import('./app.js?v=c519a361');
} else document.querySelector('#app').innerHTML = '<h1>Halaman ini belum bisa dibuka</h1><p>Pindai kode QR di meja.</p><a class="btn" href="/ngalirnod/">Lihat QR demo</a>';
