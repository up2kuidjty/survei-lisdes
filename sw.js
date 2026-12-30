/*
 * sw.js — service worker: cangkang aplikasi tersedia tanpa sinyal, ubin peta yang pernah dilihat disimpan.
 * Ubah VERSI setiap kali berkas aplikasi diperbarui agar perangkat mengambil versi baru.
 */
var VERSI = 'lisdes-v1.8.0';
var CANGKANG = ['./', 'index.html', 'app.css', 'app.js', 'rules.js', 'lembar.js', 'latar.js', 'logo-pln.js', 'logo-danantara.js', 'xlsx-lembar.js', 'db.js', 'sync.js', 'config.js', 'bawaan.js', 'master.js', 'rab-peta.js', 'rab-model.js', 'rab.js', 'djk.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/qrcode/qrcode.js', 'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png', 'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png'];
var UBIN = 'lisdes-ubin', MAKS_UBIN = 12000; // ± 150 MB ubin peta (jalan + satelit) untuk beberapa lokasi survei
var TUNGGU_JARINGAN = 3000; // sinyal lemah: setelah 3 detik pakai salinan tersimpan, versi baru disimpan di belakang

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
        var ambil = fetch(req).then(function (r) { if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); rapikan(); } return r; });
        // sinyal lemah: jangan biarkan ubin menggantung lebih dari 8 detik
        var batas = new Promise(function (_, tolak) { setTimeout(function () { tolak(new Error('waktu habis')); }, 8000); });
        return Promise.race([ambil, batas]).catch(function (e) { if (hit) return hit; throw e; });
      });
    }));
    return;
  }
  // berkas aplikasi: jaringan dulu (versi terbaru) tetapi paling lama 3 detik; tanpa sinyal langsung dari cache
  var asal = new URL(req.url).origin === location.origin;
  if (asal) {
    e.respondWith(new Promise(function (ok) {
      var selesai = false;
      function dariCache() {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || (req.mode === 'navigate' ? caches.match('index.html') : null); });
      }
      var jar = fetch(req, { cache: 'no-cache' }).then(function (r) {
        if (r.ok) { var salin = r.clone(); caches.open(VERSI).then(function (c) { c.put(req, salin); }); }
        return r;
      });
      var tm = setTimeout(function () { dariCache().then(function (hit) { if (hit && !selesai) { selesai = true; ok(hit); } }); }, TUNGGU_JARINGAN);
      jar.then(function (r) { if (!selesai) { selesai = true; clearTimeout(tm); ok(r); } }, function () {
        clearTimeout(tm);
        dariCache().then(function (hit) { if (!selesai) { selesai = true; ok(hit || new Response('Luring', { status: 503, statusText: 'Luring' })); } });
      });
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) { return hit || fetch(req); }));
});
