'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'ngalir.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('pemilik','kasir','barista')));
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS menu (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL, price INTEGER NOT NULL, photo TEXT NOT NULL DEFAULT '',
  available INTEGER NOT NULL DEFAULT 1, featured INTEGER NOT NULL DEFAULT 0,
  sample INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS promos (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('persen','potongan','beli2gratis1')),
  value INTEGER NOT NULL DEFAULT 0, category TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL UNIQUE COLLATE NOCASE, starts TEXT NOT NULL, ends TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, main INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, table_no INTEGER,
  note TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'baru', subtotal INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL, promo_code TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created);
CREATE TABLE IF NOT EXISTS order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, menu_id INTEGER NOT NULL,
  name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS items_order ON order_items(order_id);
`);

const DEFAULTS = {
  name: 'NGALIR. Coffee and Journey', whatsapp: '', address: '', photo: '',
  hours: { weekday: ['', ''], saturday: ['', ''], sunday: ['', ''] },
  payments: { kasir: true, qris: true, transfer: false },
  qrisImage: '', bankInfo: '', prepMinutes: 0,
  baseUrl: '', tableCount: 12, qrSize: 6,
};

function getSettings() {
  const out = structuredClone(DEFAULTS);
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = JSON.parse(r.value);
  return out;
}
function saveSettings(patch) {
  const st = db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  tx(() => { for (const [k, v] of Object.entries(patch)) st.run(k, JSON.stringify(v)); });
}
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Menu awal dari desain. Harganya hanya contoh (sample = 1) sampai pemilik menyimpannya sendiri.
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'seeded'").get()) {
  const add = db.prepare('INSERT INTO menu (name, description, category, price, featured, photo, sample) VALUES (?,?,?,?,?,?,1)');
  add.run('Kopi Susu Ngalir', 'Espresso, susu, gula aren', 'Kopi', 18000, 1, '/images/menu/kopi-susu-ngalir.jpg');
  add.run('Americano', 'Panas atau es', 'Kopi', 15000, 0, '/images/menu/americano.jpg');
  add.run('Cafe Latte', 'Susu lembut', 'Kopi', 20000, 0, '/images/menu/cafe-latte.jpg');
  add.run('Coklat Dingin', 'Coklat dan susu dingin', 'Non-Kopi', 18000, 0, '/images/menu/coklat-dingin.jpg');
  // qrSecret mengunci nomor meja di QR. Jika database diganti, semua QR harus dicetak ulang.
  saveSettings({ seeded: true, qrSecret: crypto.randomBytes(32).toString('hex') });
}

module.exports = { db, tx, getSettings, saveSettings, UPLOAD_DIR };
