export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const rp = (n) => `Rp ${Number(n).toLocaleString('id-ID')}`;
export const PAY = { kasir: 'Bayar di kasir', qris: 'QRIS', transfer: 'Transfer' };
export const CATS = ['Kopi', 'Non-Kopi', 'Camilan'];
export const tanggal = (s) => new Date(`${s}T00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export const jam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
export const photo = (src, alt, empty = 'Foto') => src ? `<img class="photo" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : `<div class="photo" aria-hidden="true">${empty}</div>`;

const wave = (y) => `M0 ${y} C60 ${y - 18} 95 ${y - 62} 150 ${y - 56} S235 ${y - 8} 290 ${y - 16} S360 ${y - 48} 400 ${y - 66}`;
export const waves = `<svg class="waves" viewBox="0 0 400 150" aria-hidden="true"><path d="${wave(82)}" stroke-width="3"/>${[96, 109, 122, 135].map((y) => `<path d="${wave(y)}" opacity=".4"/>`).join('')}</svg>`;
export const mark = `<svg class="mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="4" fill="#0a39b8"/><g fill="none" stroke="#fff"><path d="M0 47c12-2 16-19 27-18s12 13 21 11 10-9 16-13" stroke-width="4"/><path d="M0 55c12-2 16-17 27-16s12 13 21 11 10-8 16-11" stroke-width="1.5"/></g><text x="6" y="14" font-size="10" font-weight="800" fill="#fff" font-family="Inter,sans-serif">NGA<tspan x="6" dy="9">LIR.</tspan></text></svg>`;

export async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch { throw new Error('Tidak bisa terhubung ke server. Periksa koneksi lalu coba lagi.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Terjadi kesalahan.'), { status: res.status });
  return data;
}
let timer;
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); }
  ($('dialog[open]') || document.body).append(t);
  t.textContent = msg; t.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 3500);
}
