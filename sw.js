/*
 * sw.js — service worker: cangkang aplikasi tersedia tanpa sinyal, ubin peta yang pernah dilihat disimpan.
 * Ubah VERSI setiap kali berkas aplikasi diperbarui agar perangkat mengambil versi baru.
 */
var VERSI = 'lisdes-proto1-v27';
var CANGKANG = ['./', 'index.html', 'app.css', 'app.js', 'rules.js', 'lembar.js', 'latar.js', 'logo-pln.js', 'logo-danantara.js', 'xlsx-lembar.js', 'db.js', 'sync.js', 'config.js', 'master.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/qrcode/qrcode.js', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js'];
var UBIN = 'lisdes-ubin', MAKS_UBIN = 3000;

self.addEventListener('install', function (e) {
  // cache: 'reload' supaya tidak mengambil salinan lama dari cache HTTP browser (GitHub Pages menyimpan 10 menit)
  e.waitUntil(caches.open(VERSI).then(function (c) { return c.addAll(CANGKANG.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSI && k !== UBIN; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function ubin(url) { return /tile\.openstreetmap\.org|arcgisonline\.com/.test(url); }
function rapikan() {
  return caches.open(UBIN).then(function (c) {
    return c.keys().then(function (ks) { if (ks.length > MAKS_UBIN) return Promise.all(ks.slice(0, ks.length - MAKS_UBIN).map(function (k) { return c.delete(k); })); });
  });
}
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return; // API (POST) selalu ke jaringan
  if (/script\.google|googleusercontent|accounts\.google/.test(req.url)) return;
  if (ubin(req.url)) {
    e.respondWith(caches.open(UBIN).then(function (c) {
      return c.match(req).then(function (hit) {
        // ubin lama yang tersimpan tanpa izin CORS tidak bisa dipakai menyusun peta dasar: ambil ulang
        if (hit && !(hit.type === 'opaque' && req.mode === 'cors')) return hit;
        return fetch(req).then(function (r) { if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); rapikan(); } return r; }).catch(function (e) { if (hit) return hit; throw e; });
      });
    }));
    return;
  }
  // berkas aplikasi: jaringan dulu (selalu versi terbaru), cache hanya saat tidak ada sinyal
  var asal = new URL(req.url).origin === location.origin;
  if (asal) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(function (r) {
      if (r.ok) { var salin = r.clone(); caches.open(VERSI).then(function (c) { c.put(req, salin); }); }
      return r;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match('index.html'); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) { return hit || fetch(req); }));
});
