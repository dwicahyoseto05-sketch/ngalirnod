# NGALIR. Coffee and Journey

Website pemesanan kedai kopi lewat QR meja, dengan layar barista dan admin. Dibuat dengan Node.js dan SQLite.

**Demo:** https://dwicahyoseto05-sketch.github.io/ngalirnod/

## Jalankan versi lengkap

Butuh Node.js 24 ke atas.

```
npm install
npm start
```

Buka http://localhost:3000/admin, lalu cetak QR dari menu Barcode Meja.

## Tentang versi demo

GitHub Pages tidak menjalankan server, jadi `demo/backend.js` menggantikan `server.js` dan SQLite di browser. HP dan layar barista disambungkan lewat broker MQTT publik milik [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) dan [HiveMQ](https://www.hivemq.com/mqtt/public-mqtt-broker/).

- Data, akun, dan pesanan demo bersifat publik. Jangan dipakai untuk data sungguhan.
- Data kembali ke awal setelah 12 jam.
- Gambar baru dan akun baru tidak bisa ditambahkan.

Membuat ulang demo: `npm run demo`, lalu terbitkan isi folder `dist` ke branch `gh-pages`.

## Desain

Lihat [docs/figma](docs/figma).
