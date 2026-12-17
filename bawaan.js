/*
 * bawaan.js — nilai bawaan konfigurasi. Dimuat sesudah config.js.
 * config.js milik instansi (berisi API_URL dan GOOGLE_CLIENT_ID) TIDAK ikut paket pembaruan, supaya tidak tertimpa.
 */
var CONFIG = (typeof CONFIG === 'object' && CONFIG) ? CONFIG : {};
(function (c) {
  c.APP_NAME = c.APP_NAME || 'Survei Lisdes UP2K Jateng';
  c.API_URL = String(c.API_URL || '').trim();
  c.GOOGLE_CLIENT_ID = String(c.GOOGLE_CLIENT_ID || '').trim();
  c.PETA_AWAL = c.PETA_AWAL || [-7.39, 109.36];
  c.BARIS_KOLOM_REKAP = c.BARIS_KOLOM_REKAP || 17;
  // mode demo hanya untuk pengembangan di komputer sendiri (localhost), tidak pernah di situs publik
  c.MODE_PENGEMBANG = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  c.TERHUBUNG = !!(c.API_URL && c.GOOGLE_CLIENT_ID);
})(CONFIG);
