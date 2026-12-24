// Klien MQTT 5 kecil lewat WebSocket. Pesan disimpan broker (retained) selama 12 jam, jadi perangkat yang baru dibuka tetap dapat semua kejadian.
const enc = new TextEncoder(), dec = new TextDecoder();
const u16 = (n) => [n >> 8, n & 255];
const str = (s) => { const b = enc.encode(s); return [...u16(b.length), ...b]; };
const varint = (n) => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; };
const packet = (head, body) => new Uint8Array([head, ...varint(body.length), ...body]);
/** Membaca angka panjang-berubah di posisi i. Hasil [nilai, posisi berikutnya], atau null jika datanya belum lengkap. */
function readVar(b, i) {
  let n = 0;
  for (let k = 0; k < 4; k++) { if (i >= b.length) return null; n += (b[i] & 127) * 128 ** k; if (!(b[i++] & 128)) return [n, i]; }
  throw new Error('Paket rusak');
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('Waktu habis')), ms))]);

class Link {
  constructor(url, topic, onMessage) { Object.assign(this, { url, topic, onMessage, acks: new Map(), pid: 1, delay: 1000 }); this.connect(); }
  connect() {
    clearTimeout(this.retry); clearInterval(this.ping);
    if (this.ws) { this.ws.onclose = null; this.ws.close(); }
    this.reset();
    let buf = new Uint8Array(0);
    const ws = this.ws = new WebSocket(this.url, 'mqtt');
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 5, 2, ...u16(60), 0, ...str(`ngalir${Math.random().toString(36).slice(2, 14)}`)]));
    ws.onmessage = ({ data }) => {
      const more = new Uint8Array(data), all = new Uint8Array(buf.length + more.length);
      all.set(buf); all.set(more, buf.length); buf = all;
      try {
        while (buf.length > 1) {
          const len = readVar(buf, 1);
          if (!len || buf.length < len[1] + len[0]) return;
          this.handle(buf[0], buf.subarray(len[1], len[1] + len[0]));
          buf = buf.slice(len[1] + len[0]);
        }
      } catch { ws.close(); }
    };
    ws.onclose = () => { clearInterval(this.ping); this.reset(); this.retry = setTimeout(() => this.connect(), this.delay); this.delay = Math.min(this.delay * 2, 10000); };
  }
  reset() { if (this.live !== false) { this.live = false; this.up = new Promise((r) => { this.ready = r; }); } }
  handle(head, b) {
    const type = head >> 4;
    if (type === 2) { // CONNACK
      if (b[1]) throw new Error('Ditolak');
      this.ping = setInterval(() => this.ws.send(new Uint8Array([0xc0, 0])), 30000);
      this.ws.send(packet(0x82, [...u16(this.next()), 0, ...str(`${this.topic}/#`), 1]));
    } else if (type === 9) { this.live = true; this.delay = 1000; this.ready(); // SUBACK
    } else if (type === 4) { // PUBACK. Kode 0x10 berarti diterima walau tidak ada pelanggan.
      const id = b[0] << 8 | b[1], a = this.acks.get(id); this.acks.delete(id);
      if (a) (b[2] || 0) < 0x80 ? a.ok() : a.no(new Error('Ditolak'));
    } else if (type === 3) { // PUBLISH
      const qos = head >> 1 & 3; let i = 2 + (b[0] << 8 | b[1]);
      if (qos) { this.ws.send(packet(0x40, [b[i], b[i + 1]])); i += 2; }
      const props = readVar(b, i);
      this.onMessage(dec.decode(b.subarray(props[1] + props[0])));
    }
  }
  next() { this.pid = this.pid % 65535 + 1; return this.pid; }
  publish(key, text, ttl) {
    return this.up.then(() => new Promise((ok, no) => {
      const id = this.next(); this.acks.set(id, { ok, no });
      this.ws.send(packet(0x33, [...str(`${this.topic}/${key}`), ...u16(id), 5, 2, ttl >>> 24, ttl >> 16 & 255, ttl >> 8 & 255, ttl & 255, ...enc.encode(text)]));
    }));
  }
}

/** Tersambung ke semua broker sekaligus. Satu yang berhasil sudah cukup. */
export function relay(urls, topic, onMessage) {
  const links = urls.map((u) => new Link(u, topic, onMessage));
  let hidden = 0;
  // Android memutus sambungan saat layar mati, kadang tanpa memberi tahu.
  document.addEventListener('visibilitychange', () => { if (document.hidden) hidden = Date.now(); else if (Date.now() - hidden > 15000) links.forEach((l) => l.connect()); });
  addEventListener('online', () => links.forEach((l) => l.live || l.connect()));
  return {
    ready: withTimeout(Promise.any(links.map((l) => l.up)), 5000).catch(() => {}),
    publish: (key, text, ttl) => withTimeout(Promise.any(links.map((l) => l.publish(key, text, ttl))), 8000),
  };
}
