/*
 * latar.js — peta dasar (OpenStreetMap atau citra satelit) di bawah lembar as-built.
 * Ubin peta diambil, disusun di kanvas mengikuti proyeksi lembar (termasuk bila peta diputar),
 * dipudarkan agar jaringan tetap menonjol, lalu disimpan sebagai satu gambar JPEG untuk bidang peta.
 * Satu gambar utuh ini ikut ke PNG, PDF, dan Excel tanpa perlu internet lagi.
 */
var Latar = (function () {
  'use strict';
  var SUMBER = {
    osm: { nama: 'Peta jalan', url: function (z, x, y) { return 'https://tile.openstreetmap.org/' + z + '/' + x + '/' + y + '.png'; }, maks: 19, pudar: 0.62,
      atribusi: 'Peta dasar © kontributor OpenStreetMap' },
    citra: { nama: 'Citra satelit', url: function (z, x, y) { return 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x; }, maks: 18, pudar: 0.78,
      atribusi: 'Citra © Esri, Maxar, Earthstar Geographics' }
  };
  var RESOLUSI = 1.6;          // piksel kanvas per satuan lembar (cukup tajam untuk cetak A4)
  var hasil = {}, berjalan = {}, ubinMemori = {}, padaSiap = null;

  function kunci(jenis, pr, area) {
    var a = pr.f({ lat: pr.lat0, lon: 0 }), b = pr.f({ lat: pr.lat0 + 0.001, lon: 0.001 });
    return [jenis, area.w, area.h, pr.q.toFixed(4), pr.skala.toFixed(5), a.x.toFixed(1), a.y.toFixed(1), b.x.toFixed(1), b.y.toFixed(1)].join('|');
  }
  /* Web Mercator */
  function keUbin(lat, lon, z) {
    var n = Math.pow(2, z), r = lat * Math.PI / 180;
    return { x: (lon + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n };
  }
  function dariUbin(x, y, z) {
    var n = Math.pow(2, z);
    return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, lon: x / n * 360 - 180 };
  }
  function ambilUbin(jenis, z, x, y) { // bisa diganti saat pengujian
    var k = jenis + z + '/' + x + '/' + y;
    if (!ubinMemori[k]) ubinMemori[k] = fetch(SUMBER[jenis].url(z, x, y), { mode: 'cors' })
      .then(function (r) { if (!r.ok) throw new Error('ubin ' + r.status); return r.blob(); })
      .then(function (b) { return createImageBitmap(b); })
      .catch(function (e) { delete ubinMemori[k]; throw e; });
    return ubinMemori[k];
  }
  function susun(jenis, pr, area) {
    var src = SUMBER[jenis], W = Math.round(area.w * RESOLUSI), H = Math.round(area.h * RESOLUSI);
    var sudut = [[area.x, area.y], [area.x + area.w, area.y], [area.x, area.y + area.h], [area.x + area.w, area.y + area.h]].map(function (p) { return pr.inv(p[0], p[1]); });
    var latT = sudut.reduce(function (s, p) { return s + p.lat; }, 0) / 4;
    // zoom: piksel ubin per meter setara (atau sedikit di atas) piksel kanvas per meter
    var mpp0 = 156543.03392 * Math.cos(latT * Math.PI / 180), ingin = pr.skala * RESOLUSI;
    var z = Math.max(12, Math.min(src.maks, Math.ceil(Math.log(ingin * mpp0 * 0.85) / Math.LN2)));
    var t = sudut.map(function (p) { return keUbin(p.lat, p.lon, z); });
    var x0 = Math.floor(Math.min.apply(null, t.map(function (p) { return p.x; }))), x1 = Math.floor(Math.max.apply(null, t.map(function (p) { return p.x; })));
    var y0 = Math.floor(Math.min.apply(null, t.map(function (p) { return p.y; }))), y1 = Math.floor(Math.max.apply(null, t.map(function (p) { return p.y; })));
    var daftar = [];
    for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) daftar.push({ x: x, y: y });
    if (daftar.length > 260) return Promise.reject(new Error('area peta terlalu luas untuk peta dasar'));
    var kv = document.createElement('canvas'); kv.width = W; kv.height = H;
    var ctx = kv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    var gagal = 0, i = 0;
    function gambarUbin(u, bmp) {
      var c = pr.f(dariUbin(u.x + 0.5, u.y + 0.5, z)), nw = pr.f(dariUbin(u.x, u.y, z)), ne = pr.f(dariUbin(u.x + 1, u.y, z)), sw = pr.f(dariUbin(u.x, u.y + 1, z));
      var w = Math.hypot(ne.x - nw.x, ne.y - nw.y) * RESOLUSI, h = Math.hypot(sw.x - nw.x, sw.y - nw.y) * RESOLUSI;
      ctx.save();
      ctx.translate((c.x - area.x) * RESOLUSI, (c.y - area.y) * RESOLUSI); ctx.rotate(pr.q);
      ctx.drawImage(bmp, -w / 2 - 0.6, -h / 2 - 0.6, w + 1.2, h + 1.2); // sedikit tumpang agar tidak ada garis celah
      ctx.restore();
    }
    function pekerja() { // maksimal 6 unduhan bersamaan
      if (i >= daftar.length) return Promise.resolve();
      var u = daftar[i++];
      return ambilUbin(jenis, z, u.x, u.y).then(function (b) { gambarUbin(u, b); }, function () { gagal++; }).then(pekerja);
    }
    var kerja = []; for (var k = 0; k < Math.min(6, daftar.length); k++) kerja.push(pekerja());
    return Promise.all(kerja).then(function () {
      if (gagal > daftar.length * 0.5) throw new Error('ubin peta tidak terunduh (perangkat luring?)');
      ctx.globalAlpha = src.pudar; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H); // pudarkan agar jaringan tetap jelas
      return { url: kv.toDataURL('image/jpeg', 0.85), atribusi: src.atribusi + ' · zoom ' + z, z: z };
    });
  }
  /* dipanggil lembar.js saat menggambar: kembalikan gambar bila sudah siap, atau mulai menyusun */
  function minta(jenis, pr, area) {
    if (!jenis || !SUMBER[jenis] || typeof document === 'undefined') return null;
    var k = kunci(jenis, pr, area);
    if (hasil[k]) return hasil[k];
    if (!berjalan[k]) {
      berjalan[k] = susun(jenis, pr, area).then(function (r) { hasil[k] = r; }, function (e) { hasil[k] = { gagal: e.message }; })
        .then(function () { delete berjalan[k]; if (padaSiap) padaSiap(); });
    }
    return { memuat: true };
  }
  function sedangMemuat() { return Object.keys(berjalan).length > 0; }
  return { minta: minta, SUMBER: SUMBER, sedangMemuat: sedangMemuat, set padaSiap(f) { padaSiap = f; }, _ganti: function (f) { ambilUbin = f; }, _keUbin: keUbin };
})();
if (typeof module !== 'undefined') module.exports = Latar;
