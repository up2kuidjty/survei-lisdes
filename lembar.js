/*
 * lembar.js — menyusun lembar gambar As-Built / Gambar Rencana A4 landscape sebagai SVG,
 * meniru tata letak lembar UP2K Jateng (peta di kiri, panel keterangan di kanan, tabel kode di bawah).
 * Semua isi dihitung dari data tiang dan gawang lewat Rules, jadi gambar dan rekap selalu sama.
 */
var Lembar = (function () {
  'use strict';
  var W = 1400, H = 990;               // rasio A4 landscape (297 x 210)
  var PETA = { x: 12, y: 80, w: 948, h: 806 };
  var BAWAH = { y: 892, h: 90 }; // pita bawah: keterangan kode + blok paraf (format ABD Kaliori)
  var KANAN = { x: 972, w: 416 };
  var MERAH = '#e4002b';

  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function t(x, y, s, o) {
    o = o || {};
    return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + (o.size || 10) + '"' + (o.bold ? ' font-weight="700"' : '') +
      (o.anchor ? ' text-anchor="' + o.anchor + '"' : '') + ' fill="' + (o.fill || '#13202b') + '"' + (o.italic ? ' font-style="italic"' : '') + '>' + esc(s) + '</text>';
  }
  function r(x, y, w, h, o) {
    o = o || {};
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + (o.fill || 'none') + '" stroke="' + (o.stroke || '#13202b') + '" stroke-width="' + (o.sw || 1) + '"' + (o.rx ? ' rx="' + o.rx + '"' : '') + '/>';
  }
  function l(x1, y1, x2, y2, o) {
    o = o || {};
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + (o.stroke || '#13202b') + '" stroke-width="' + (o.sw || 1) + '"' + (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + '/>';
  }
  function kalimat(s) { s = String(s || ''); return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s; }
  function potong(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /* ---------- simbol jaringan ---------- */
  var BIRU_VANG = '#0070C0';
  function garisTunggal(a, b, jenis, warna) {
    var out = '', putus = jenis === 'JTM1';
    out += l(a.x, a.y, b.x, b.y, { stroke: warna, sw: 2.2, dash: putus ? '9 6' : null });
    var arsir = jenis === 'JTR1' ? 3 : (jenis === 'JTR3' ? 4 : 0);
    if (arsir) {
      var dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      for (var i = 0; i < arsir; i++) {
        var o = (i - (arsir - 1) / 2) * 4.5, cx = mx + ux * o, cy = my + uy * o;
        // garis miring pendek bentuk "/" seperti legenda Kaliori
        var px = -uy, py = ux;
        out += l(cx - ux * 2.5 + px * 4.5, cy - uy * 2.5 + py * 4.5, cx + ux * 2.5 - px * 4.5, cy + uy * 2.5 - py * 4.5, { stroke: warna, sw: 1.3 });
      }
    }
    return out;
  }
  var GESER_UB = 4; // jarak tiap garis UB dari sumbu ruas (px)
  function normalRuas(a, b) { // normal satuan dengan arah baku, supaya garis JTM dan JTR tidak bertukar sisi antar ruas
    var dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    if (ny > 1e-6 || (Math.abs(ny) <= 1e-6 && nx > 0)) { nx = -nx; ny = -ny; }
    return { x: nx, y: ny };
  }
  /* UB (JTM + JTR satu tiang): dua garis sejajar, masing-masing memakai simbol legendanya
     UB1 = JTM 1 fasa (putus-putus) + JTR 1 fasa (3 arsir), UB3 = JTM 3 fasa (utuh) + JTR 3 fasa (4 arsir) */
  function garisRuas(a, b, jenis, eks) {
    var warna = eks ? '#111' : MERAH;
    if (jenis !== 'UB1' && jenis !== 'UB3') return garisTunggal(a, b, jenis, warna);
    var n = normalRuas(a, b), d = GESER_UB, tm = jenis === 'UB1' ? 'JTM1' : 'JTM3', tr = jenis === 'UB1' ? 'JTR1' : 'JTR3';
    return garisTunggal({ x: a.x + n.x * d, y: a.y + n.y * d }, { x: b.x + n.x * d, y: b.y + n.y * d }, tm, warna) +
      garisTunggal({ x: a.x - n.x * d, y: a.y - n.y * d }, { x: b.x - n.x * d, y: b.y - n.y * d }, tr, warna);
  }
  /* simbol mengikuti legenda ABD Kaliori */
  function segitiga(cx, cy, w, h, warna) {
    return '<path d="M' + (cx - w / 2).toFixed(1) + ' ' + (cy + h / 2).toFixed(1) + 'L' + cx.toFixed(1) + ' ' + (cy - h / 2).toFixed(1) + 'L' + (cx + w / 2).toFixed(1) + ' ' + (cy + h / 2).toFixed(1) + 'Z" fill="' + warna + '" stroke="' + warna + '" stroke-width="0.6"/>';
  }
  function simbolTrafo(cx, cy, fasa3, warna, sk) {
    sk = sk || 1;
    if (!fasa3) return segitiga(cx, cy, 13 * sk, 9 * sk, warna);
    return segitiga(cx - 6 * sk, cy + 1.5 * sk, 9 * sk, 6 * sk, warna) + segitiga(cx + 6 * sk, cy + 1.5 * sk, 9 * sk, 6 * sk, warna) + segitiga(cx, cy, 12 * sk, 9 * sk, warna);
  }
  function simbolFCO(x, y, warna) { // huruf s dengan garis miring
    return t(x, y + 4, 's', { size: 12, italic: true, anchor: 'middle', fill: warna }) + l(x - 4, y + 5, x + 5, y - 6, { stroke: warna, sw: 1 });
  }
  function simbolABSW(x, y, ux, uy, warna) { // ---| |--- searah ruas
    var px = -uy, py = ux, out = '';
    out += l(x - ux * 11, y - uy * 11, x - ux * 3, y - uy * 3, { stroke: warna, sw: 1.6 }) + l(x + ux * 3, y + uy * 3, x + ux * 11, y + uy * 11, { stroke: warna, sw: 1.6 });
    [-3, 3].forEach(function (o) { out += l(x + ux * o - px * 5, y + uy * o - py * 5, x + ux * o + px * 5, y + uy * o + py * 5, { stroke: warna, sw: 1.6 }); });
    return out;
  }
  function trafo3Fasa(tg) {
    return /^G31/.test(String(tg.trafo_kons || '')) || (tg.kons || []).some(function (k) { return /^G31[23]/.test(k.k); });
  }
  function simbolTiang(p, tg) {
    var eks = tg.status_aset === 'EKSISTING', warna = eks ? '#111' : MERAH, out = '';
    if (Number(tg.trafo_kva) > 0) {
      out += simbolTrafo(p.x, p.y - 1, trafo3Fasa(tg), warna, 1.15);
    } else if (tg.material === 'BESI') {
      out += eks ? '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="#111"/>' : '<ellipse cx="' + p.x + '" cy="' + p.y + '" rx="7" ry="5" fill="' + warna + '" stroke="#8b0000" stroke-width="0.6"/>';
    } else {
      out += '<circle cx="' + p.x + '" cy="' + p.y + '" r="5.5" fill="#fff" stroke="' + warna + '" stroke-width="2.2"/>';
    }
    // FCO di pojok kiri bawah tiang, dengan latar putih tipis agar tidak tertutup garis jaringan
    if (tg.fco) out += '<rect x="' + (p.x - 21).toFixed(1) + '" y="' + (p.y + 5).toFixed(1) + '" width="13" height="13" rx="2" fill="#fff" fill-opacity="0.85"/>' + simbolFCO(p.x - 14.5, p.y + 11.5, warna);
    return out;
  }
  function panahSchoor(p, arahX, arahY, warna) {
    var L = Math.hypot(arahX, arahY) || 1, ux = arahX / L, uy = arahY / L;
    var x2 = p.x + ux * 26, y2 = p.y + uy * 26, px = -uy, py = ux;
    return l(p.x + ux * 7, p.y + uy * 7, x2, y2, { stroke: warna, sw: 1.4 }) +
      '<path class="sch" d="M' + x2.toFixed(1) + ' ' + y2.toFixed(1) + 'L' + (x2 - ux * 7 + px * 3.5).toFixed(1) + ' ' + (y2 - uy * 7 + py * 3.5).toFixed(1) + 'L' + (x2 - ux * 7 - px * 3.5).toFixed(1) + ' ' + (y2 - uy * 7 - py * 3.5).toFixed(1) + 'Z" fill="' + warna + '"/>';
  }

  /* ---------- proyeksi dan penempatan kotak konstruksi ---------- */
  function rotasi(x, y, q) { var c = Math.cos(q), s = Math.sin(q); return { x: x * c - y * s, y: x * s + y * c }; }
  function proyeksi(titik, area, pad, q) {
    var lat0 = 0, n = titik.length;
    titik.forEach(function (x) { lat0 += x.lat / n; });
    var kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
    function m(tg) { return rotasi(tg.lon * kx, -tg.lat * ky, q || 0); }
    var ps = titik.map(m), xs = ps.map(function (p) { return p.x; }), ys = ps.map(function (p) { return p.y; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var dx = Math.max(maxX - minX, 30), dy = Math.max(maxY - minY, 30);
    var s = Math.min((area.w - 2 * pad.x) / dx, (area.h - 2 * pad.y) / dy);
    var ox = area.x + (area.w - dx * s) / 2 - minX * s, oy = area.y + (area.h - dy * s) / 2 - minY * s;
    if (dx === 30) ox += (30 - (maxX - minX)) / 2 * s;
    if (dy === 30) oy += (30 - (maxY - minY)) / 2 * s;
    return { f: function (tg) { var p = m(tg); return { x: p.x * s + ox, y: p.y * s + oy }; }, skala: s, q: q || 0, lat0: lat0,
      inv: function (X, Y) { var p = rotasi((X - ox) / s, (Y - oy) / s, -(q || 0)); return { lat: -p.y / ky, lon: p.x / kx }; } };
  }
  /* pilih sudut putar peta yang membuat jaringan paling besar mengisi bingkai (utara ikut diputar) */
  function proyeksiTerbaik(titik, area, pad, orientasi) {
    var p0 = proyeksi(titik, area, pad, 0);
    if (orientasi === 'utara' || titik.length < 3) return p0;
    var best = p0;
    for (var d = -85; d <= 90; d += 5) {
      if (!d) continue;
      var p = proyeksi(titik, area, pad, d * Math.PI / 180);
      if (p.skala > best.skala * (1 + Math.abs(d) / 900)) best = p; // sedikit lebih suka sudut kecil
    }
    return best.skala > p0.skala * 1.12 ? best : p0;
  }
  function tumpang(a, b, jarak) {
    jarak = jarak || 0;
    return a.x < b.x + b.w + jarak && a.x + a.w + jarak > b.x && a.y < b.y + b.h + jarak && a.y + a.h + jarak > b.y;
  }
  function potongGaris(bx, s) { // kotak memotong ruas garis?
    var steps = 12;
    for (var i = 0; i <= steps; i++) {
      var x = s.a.x + (s.b.x - s.a.x) * i / steps, y = s.a.y + (s.b.y - s.a.y) * i / steps;
      if (x > bx.x - 4 && x < bx.x + bx.w + 4 && y > bx.y - 4 && y < bx.y + bx.h + 4) return true;
    }
    return false;
  }
  /* Penempatan kotak konstruksi. Larangan keras (skor >= KERAS): menimpa kotak konstruksi lain, menutup simbol tiang,
     keluar bingkai, atau menutup panel/arah utara/skala. Larangan lunak: menimpa angka panjang, rumah, panah schoor, memotong garis. */
  var KERAS = 1000;
  function skorKotak(bx, item, terpakai, titik, ruas, area, batas) {
    var skor = 0, keras = false;
    batas = batas === undefined ? Infinity : batas;
    if (bx.x < area.x + 4 || bx.y < area.y + 4 || bx.x + bx.w > area.x + area.w - 4 || bx.y + bx.h > area.y + area.h - 4) { skor += KERAS; keras = true; }
    for (var m = 0; m < terpakai.length; m++) {
      var o = terpakai[m];
      if (o.kotak || o.hambat) { if (tumpang(bx, o, 6)) { skor += KERAS; keras = true; } }
      else if (tumpang(bx, o, 3)) skor += o.rumah ? 90 : 200;
    }
    if (skor > batas) return { skor: skor, keras: keras }; // sudah lebih buruk dari calon terbaik
    for (var q = 0; q < titik.length; q++) if (tumpang(bx, { x: titik[q].x - 10, y: titik[q].y - 10, w: 20, h: 20 })) { skor += KERAS; keras = true; }
    if (skor > batas) return { skor: skor, keras: keras };
    for (var g = 0; g < ruas.length; g++) {
      var sg = ruas[g]; // lewati ruas yang jelas jauh dari kotak
      if (Math.max(sg.a.x, sg.b.x) < bx.x - 4 || Math.min(sg.a.x, sg.b.x) > bx.x + bx.w + 4 || Math.max(sg.a.y, sg.b.y) < bx.y - 4 || Math.min(sg.a.y, sg.b.y) > bx.y + bx.h + 4) continue;
      if (potongGaris(bx, sg)) skor += 60;
    }
    if (item.sch && item.sch.length) { // garis penunjuk kotak jangan berimpit dengan panah schoor
      var tpk = titikTepi(bx, item.p), aL = Math.atan2(tpk.y - item.p.y, tpk.x - item.p.x);
      item.sch.forEach(function (dv) { var dA = Math.abs(Math.atan2(Math.sin(aL - Math.atan2(dv.y, dv.x)), Math.cos(aL - Math.atan2(dv.y, dv.x)))); if (dA < 20 * Math.PI / 180) skor += 80; });
    }
    return { skor: skor, keras: keras };
  }
  function tempatkanKotak(item, terpakai, titik, ruas, area) {
    var best = null, skorBest = 1e12, kerasBest = true;
    function uji(bx, tambahan) {
      var h = skorKotak(bx, item, terpakai, titik, ruas, area, skorBest - tambahan), sk = h.skor + tambahan;
      if (sk < skorBest) { skorBest = sk; best = bx; kerasBest = h.keras; }
      return sk;
    }
    // 1) di sekitar tiang, mulai dari arah menjauhi jaringan
    var sudut = []; for (var u = 0; u <= 180; u += 15) { sudut.push(u); if (u && u < 180) sudut.push(-u); }
    var dasar = Math.max(item.w, item.h) / 2 + 14, jarak = [0, 20, 44, 70, 100, 134, 172, 214].map(function (x) { return dasar + x; });
    cari: for (var j = 0; j < jarak.length; j++) for (var k = 0; k < sudut.length; k++) {
      var a = item.arah + sudut[k] * Math.PI / 180, d = jarak[j];
      var cx = item.p.x + Math.cos(a) * d, cy = item.p.y + Math.sin(a) * d;
      if (uji({ x: cx - item.w / 2, y: cy - item.h / 2, w: item.w, h: item.h }, j * 3 + Math.abs(sudut[k]) / 30) < 6) break cari;
    }
    // 2) masih menabrak: cari tempat kosong di seluruh peta, sedekat mungkin dengan tiang (garis penunjuk lebih panjang)
    if (kerasBest) {
      for (var y = area.y + 6; y + item.h <= area.y + area.h - 6; y += 10) for (var x = area.x + 6; x + item.w <= area.x + area.w - 6; x += 10) {
        var bx = { x: x, y: y, w: item.w, h: item.h }, tp = titikTepi(bx, item.p), tb = 40 + Math.hypot(tp.x - item.p.x, tp.y - item.p.y) / 6;
        if (tb < skorBest) uji(bx, tb);
      }
    }
    best.skor = skorBest; best.keras = kerasBest;
    return best;
  }
  function titikTepi(bx, p) { // titik tepi kotak terdekat ke tiang
    var x = Math.max(bx.x, Math.min(p.x, bx.x + bx.w)), y = Math.max(bx.y, Math.min(p.y, bx.y + bx.h));
    if (x > bx.x && x < bx.x + bx.w && y > bx.y && y < bx.y + bx.h) y = bx.y;
    return { x: x, y: y };
  }
  function arahUtara(cx, cy, q) {
    function P(x, y) { var p = rotasi(x, y, q); return (cx + p.x).toFixed(1) + ' ' + (cy + p.y).toFixed(1); }
    var u = rotasi(0, -31, q);
    return '<circle cx="' + cx + '" cy="' + cy + '" r="15" fill="#fff" stroke="#2c4b5a" stroke-width="1.2"/>' +
      '<path d="M' + P(0, -22) + 'L' + P(6, 0) + 'L' + P(0, -4) + 'L' + P(-6, 0) + 'Z" fill="#2c4b5a"/>' +
      '<path d="M' + P(0, 22) + 'L' + P(6, 0) + 'L' + P(0, 4) + 'L' + P(-6, 0) + 'Z" fill="#9fb3bd"/>' +
      t(cx + u.x, cy + u.y + 4, 'U', { size: 12, bold: true, anchor: 'middle' });
  }
  function median(a) { if (!a.length) return 0; a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }

  /* ---------- peta (satu halaman) ---------- */
  var SUDUT = ['KA', 'KI', 'BKA', 'BKI']; // kanan atas, kiri atas, kanan bawah, kiri bawah
  function kotakSudut(kode, w, h) {
    var x = /KA$/.test(kode) ? PETA.x + PETA.w - w - 10 : PETA.x + 10, y = /^B/.test(kode) ? PETA.y + PETA.h - h - 10 : PETA.y + 10;
    return { x: x, y: y, w: w, h: h };
  }
  function peta(doc, hal) {
    hal = hal || {};
    var idx = Rules.indeks(doc), semua = Object.keys(idx.tiang).map(function (k) { return idx.tiang[k]; });
    var out = '<clipPath id="klipPeta"><rect x="' + PETA.x + '" y="' + PETA.y + '" width="' + PETA.w + '" height="' + PETA.h + '"/></clipPath>';
    out += r(PETA.x, PETA.y, PETA.w, PETA.h, { fill: '#eef6ee', stroke: '#9aa7b2' });
    if (!semua.length) return { svg: out + arahUtara(PETA.x + 40, PETA.y + 50, 0) + t(PETA.x + PETA.w / 2, PETA.y + PETA.h / 2, 'Belum ada tiang untuk digambar', { size: 16, anchor: 'middle', fill: '#5b6b78' }), tabrak: 0, median: 99 };

    var diHal = function (tg) { return !hal.ids || hal.ids[tg.id]; };
    var ts = semua.filter(diHal), hantu = {};
    (doc.gawang || []).forEach(function (gw) { // tiang tetangga di lembar lain digambar samar sebagai sambungan
      if (gw.dihapus || !idx.tiang[gw.dari] || !idx.tiang[gw.ke]) return;
      var a = diHal(idx.tiang[gw.dari]), b = diHal(idx.tiang[gw.ke]);
      if (a && !b) hantu[gw.ke] = idx.tiang[gw.ke];
      if (b && !a) hantu[gw.dari] = idx.tiang[gw.dari];
    });
    var hs = Object.keys(hantu).map(function (k) { return hantu[k]; });
    // tiang eksisting yang dibongkar (diganti tiang sisip): digambar hitam bertanda silang merah di lembar tiang penggantinya
    var bongkar = (doc.tiang || []).filter(function (tb) { return tb.dibongkar && !tb.dihapus && isFinite(tb.lat) && (!hal.ids || hal.ids[tb.diganti_oleh]); });
    var rumah = (doc.rumah || []).filter(function (rm) { return !rm.dihapus && (!hal.rumahDi || hal.rumahDi[rm.id]); });

    // proyeksi: mula-mula pakai seluruh bingkai, panel foto mencari sudut yang kosong
    var pad = { x: 78, y: 70 }, fa = hal.fotoAwal, PH = 214, PW = PANEL_FOTO.w;
    var titikP = ts.concat(hs, rumah, bongkar), pr = proyeksiTerbaik(titikP, PETA, pad, hal.orientasi), sudutFoto = null;
    function bebas(pr, bx) {
      return !titikP.some(function (x) { var p = pr.f(x); return p.x > bx.x - 24 && p.x < bx.x + bx.w + 24 && p.y > bx.y - 24 && p.y < bx.y + bx.h + 24; });
    }
    if (fa) {
      for (var i = 0; i < SUDUT.length && !sudutFoto; i++) if (bebas(pr, kotakSudut(SUDUT[i], PW, PH))) sudutFoto = SUDUT[i];
      if (!sudutFoto) { // tidak ada sudut kosong: sisihkan kolom kanan untuk panel
        sudutFoto = 'KA';
        pr = proyeksiTerbaik(titikP, { x: PETA.x, y: PETA.y, w: PETA.w - PW - 14, h: PETA.h }, pad, hal.orientasi);
      }
    }
    // peta dasar (jalan atau citra) di bawah jaringan, mengikuti proyeksi lembar ini
    if (hal.latar) {
      var lt = hal.latar(pr, PETA);
      if (lt && lt.url) out += '<image data-latar="1" href="' + lt.url + '" x="' + PETA.x + '" y="' + PETA.y + '" width="' + PETA.w + '" height="' + PETA.h + '" preserveAspectRatio="none"/>' +
        t(PETA.x + 6, PETA.y + PETA.h - 5, lt.atribusi, { size: 8, fill: '#3d4b55' });
      else if (lt && lt.memuat) out += t(PETA.x + PETA.w / 2, PETA.y + PETA.h - 8, 'Memuat peta dasar...', { size: 10, italic: true, anchor: 'middle', fill: '#5b6b78' });
      else if (lt && lt.gagal) out += t(PETA.x + PETA.w / 2, PETA.y + PETA.h - 8, 'Peta dasar tidak tersedia: ' + lt.gagal, { size: 10, italic: true, anchor: 'middle', fill: '#b3261e' });
    }
    var P = {};
    ts.concat(hs, bongkar).forEach(function (tg) { P[tg.id] = pr.f(tg); });
    // tiang lama biasanya hanya 1-3 m dari tiang sisipnya: simbolnya digeser ke sisi luar jaringan supaya keduanya terbaca
    var labelBongkar = [];
    bongkar.forEach(function (tb) {
      var q = P[tb.diganti_oleh], p = P[tb.id]; if (!q) return;
      var adj = idx.adj[tb.diganti_oleh] || [], sx = 0, sy = 0;
      adj.forEach(function (x) { var r2 = P[x.lain.id]; if (!r2) return; var d = Math.hypot(r2.x - q.x, r2.y - q.y) || 1; sx += (r2.x - q.x) / d; sy += (r2.y - q.y) / d; });
      // menyerong 55° dari arah luar: tidak menimpa nomor tiang sisip maupun panah schoor-nya
      var a = (Math.hypot(sx, sy) > 0.2 ? Math.atan2(-sy, -sx) : Math.atan2(p.y - q.y, p.x - q.x)) + 55 * Math.PI / 180;
      if (Math.hypot(p.x - q.x, p.y - q.y) < 26) P[tb.id] = p = { x: q.x + Math.cos(a) * 28, y: q.y + Math.sin(a) * 28 };
      var tx = p.x + Math.cos(a) * 16, ty = p.y + Math.sin(a) * 16 + 4, w = (tb.no.length + 10) * 6.2;
      labelBongkar.push({ tb: tb, x: tx, y: ty, anchor: Math.cos(a) > 0.3 ? 'start' : (Math.cos(a) < -0.3 ? 'end' : 'middle'), w: w });
    });
    var hambat = [];
    var sUtara = sudutFoto === 'KI' ? 'KA' : 'KI', bU = kotakSudut(sUtara, 60, 70);
    var sSkala = sudutFoto === 'BKA' ? 'BKI' : 'BKA', bS = kotakSudut(sSkala, 230, 50);
    hambat.push(bU, bS);
    if (fa) hambat.push(kotakSudut(sudutFoto, PW, PH));
    out += arahUtara(bU.x + 30, bU.y + 42, pr.q);

    // ruas jaringan
    var ruas = [], g = '<g clip-path="url(#klipPeta)">', panjangPx = [];
    (doc.gawang || []).forEach(function (gw) {
      var a = P[gw.dari], b = P[gw.ke];
      if (gw.dihapus || !a || !b) return;
      if (hantu[gw.dari] && hantu[gw.ke]) return;
      ruas.push({ a: a, b: b, gw: gw, sambung: !!(hantu[gw.dari] || hantu[gw.ke]) });
      panjangPx.push(Math.hypot(b.x - a.x, b.y - a.y));
      g += garisRuas(a, b, gw.jenis, gw.status_aset === 'EKSISTING');
      if (gw.vangnet) { // vang net: garis biru sejajar ruas
        var vx = b.x - a.x, vy = b.y - a.y, vL = Math.hypot(vx, vy) || 1, gv = /^UB/.test(gw.jenis) ? 10 : 5, ox = -vy / vL * gv, oy = vx / vL * gv;
        g += l(a.x + ox, a.y + oy, b.x + ox, b.y + oy, { stroke: BIRU_VANG, sw: 2 });
      }
    });
    var med = median(panjangPx);
    // ukuran teks ikut membesar bila ruang longgar, supaya tetap terbaca saat dicetak A4
    var ft = Math.max(1, Math.min(1.3, med / 70));
    var fKons = 10.5 * ft, bKons = fKons * 1.2, fNo = 10.5 * ft, fPj = 13 * ft;
    // label panjang gawang (ruas sambungan hanya diberi angka di lembar tempat tiang ujungnya berada)
    var label = [], teksPj = '';
    ruas.forEach(function (s) {
      var dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      if (ny > 0) { nx = -nx; ny = -ny; }
      var jauh = fPj + 1 + (/^UB/.test(s.gw.jenis) ? GESER_UB + 2 : 0);
      var x = (s.a.x + s.b.x) / 2 + nx * jauh, y = (s.a.y + s.b.y) / 2 + ny * jauh + fPj * 0.35;
      label.push({ x: x - fPj, y: y - fPj, w: fPj * 2, h: fPj * 1.1 });
      if (s.gw.status_aset !== 'EKSISTING' && !hantu[s.gw.ke]) teksPj += t(x, y, Rules.panjangPakai(s.gw), { size: +fPj.toFixed(1), bold: true, anchor: 'middle', fill: MERAH });
    });
    // schoor dan simbol tiang
    var arahSch = {};
    ts.forEach(function (tg) {
      var p = P[tg.id], adj = idx.adj[tg.id] || [], sx = 0, sy = 0;
      adj.forEach(function (x) { var q = P[x.lain.id]; if (!q) return; var d = Math.hypot(q.x - p.x, q.y - p.y) || 1; sx += (q.x - p.x) / d; sy += (q.y - p.y) / d; });
      // jumlah simbol schoor = jumlah set schoor di volume konstruksi (saran aturan atau tambahan manual surveyor)
      // satu set schoor = guy (CE/SE) + anchor (F1-2); bila volume hasil edit tidak sama, gambar mengikuti yang terbanyak
      function jml(re, pindah) { return (tg.kons || []).reduce(function (n, k) { return n + (re.test(k.k) && !!k.pindah === !!pindah ? (Number(k.q) || 0) : 0); }, 0); }
      var nSchBaru = Math.max(jml(/^(CE|SE)\d/), jml(/^F1-/)), nSch = nSchBaru + Math.max(jml(/^(CE|SE)\d/, true), jml(/^F1-/, true)); // schoor pindahan digambar hitam
      var arahK = adj.map(function (x) { var q = P[x.lain.id]; if (!q) return null; var d = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { x: (q.x - p.x) / d, y: (q.y - p.y) / d }; }).filter(Boolean);
      if (nSch > 0 && arahK.length) {
        var wS = tg.status_aset === 'EKSISTING' ? '#111' : MERAH;
        if (Math.hypot(sx, sy) < 0.2) { sx = -arahK[0].y; sy = arahK[0].x; } // tarikan seimbang: tegak lurus
        var dirs = [];
        if (nSch === 1) dirs.push({ x: -sx, y: -sy });
        else if (arahK.length >= nSch) {
          // tiap schoor segaris dengan satu penghantar, menahan tarikannya (berlawanan arah penghantar)
          // pilih penghantar yang paling searah dengan tarikan total (cabang atau sisi belokan), bukan pasangan lurus yang saling meniadakan
          var urutK = arahK.slice().sort(function (u, v) { return (v.x * sx + v.y * sy) - (u.x * sx + u.y * sy); });
          for (var iS = 0; iS < nSch; iS++) dirs.push({ x: -urutK[iS].x, y: -urutK[iS].y });
        } else {
          // lebih banyak schoor daripada penghantar (ujung atau tambahan manual): disebar di sekitar arah resultan
          var aB = Math.atan2(-sy, -sx), sebar = 28 * Math.PI / 180;
          for (var jS = 0; jS < nSch; jS++) { var aS = aB + (jS - (nSch - 1) / 2) * sebar; dirs.push({ x: Math.cos(aS), y: Math.sin(aS) }); }
        }
        arahSch[tg.id] = dirs;
        dirs.forEach(function (dv, iD) {
          g += panahSchoor(p, dv.x, dv.y, iD < nSchBaru ? wS : '#111');
          // area panah menjadi penghalang: kotak konstruksi tidak boleh menutupinya
          var L = Math.hypot(dv.x, dv.y) || 1, ux = dv.x / L, uy = dv.y / L;
          for (var tS = 10; tS <= 26; tS += 8) label.push({ x: p.x + ux * tS - 5, y: p.y + uy * tS - 5, w: 10, h: 10, schoor: true });
          ruas.push({ a: { x: p.x + ux * 7, y: p.y + uy * 7 }, b: { x: p.x + ux * 28, y: p.y + uy * 28 }, bantu: true });
        });
      }
    });
    labelBongkar.forEach(function (lb) { // label tiang dibongkar jadi penghalang kotak konstruksi
      var x0 = lb.anchor === 'start' ? lb.x : (lb.anchor === 'end' ? lb.x - lb.w : lb.x - lb.w / 2);
      label.push({ x: x0 - 2, y: lb.y - 11, w: lb.w + 4, h: 15 });
    });
    rumah.forEach(function (rm) { // rumah tangga: kotak oranye berbingkai kuning
      var q = pr.f(rm);
      // ukuran di peta 18 px (legenda tetap 10 px): jelas saat dicetak tanpa menghabiskan ruang gambar
      g += '<rect x="' + (q.x - 9).toFixed(1) + '" y="' + (q.y - 9).toFixed(1) + '" width="18" height="18" fill="' + (rm.status === 'SUDAH' ? '#9aa7b2' : '#f7941d') + '" stroke="#ffd400" stroke-width="2.5"/>';
      label.push({ x: q.x - 11, y: q.y - 11, w: 22, h: 22, rumah: true });
    });
    g += teksPj; // angka panjang gawang di atas simbol rumah agar tetap terbaca
    // garis bantu: tiang awal -> panel foto, supaya pelaksana tahu foto itu milik tiang yang mana
    if (fa && fa.id && P[fa.id] && !hantu[fa.id]) {
      var pA = P[fa.id], bxF = kotakSudut(sudutFoto, PW, tinggiPanel(fa)), tpF = titikTepi(bxF, pA);
      ruas.push({ a: pA, b: tpF, bantu: true }); // kotak konstruksi menghindari garis bantu ini
      g += l(pA.x, pA.y, tpF.x, tpF.y, { stroke: '#2c5aa0', sw: 1.6, dash: '6 4' }) +
        '<circle cx="' + tpF.x.toFixed(1) + '" cy="' + tpF.y.toFixed(1) + '" r="3" fill="#2c5aa0"/>' +
        '<circle cx="' + pA.x.toFixed(1) + '" cy="' + pA.y.toFixed(1) + '" r="12" fill="none" stroke="#2c5aa0" stroke-width="2"/>';
    }
    ts.forEach(function (tg) {
      g += simbolTiang(P[tg.id], tg);
      if (tg.absw) { // ABSW dipasang di ruas pertama dari tiang ini
        var adj = (idx.adj[tg.id] || []).filter(function (x) { return P[x.lain.id]; })[0], p = P[tg.id];
        if (adj) { var q = P[adj.lain.id], dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1; g += simbolABSW(p.x + dx / L * 22, p.y + dy / L * 22, dx / L, dy / L, tg.status_aset === 'EKSISTING' ? '#111' : MERAH); }
      }
    });
    bongkar.forEach(function (tb) { // tiang eksisting dibongkar: lingkaran hitam + silang merah
      var p = P[tb.id], d = 8, q = P[tb.diganti_oleh];
      if (q) g += l(p.x, p.y, q.x, q.y, { stroke: '#5b6b78', sw: 0.9, dash: '2 2' });
      g += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5.5" fill="#fff" stroke="#111" stroke-width="2.2"/>' +
        l(p.x - d, p.y - d, p.x + d, p.y + d, { stroke: MERAH, sw: 2.2 }) + l(p.x - d, p.y + d, p.x + d, p.y - d, { stroke: MERAH, sw: 2.2 });
    });
    hs.forEach(function (tg) { // tiang di lembar lain
      var p = P[tg.id];
      g += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5.5" fill="#fff" stroke="#9aa7b2" stroke-width="2" stroke-dasharray="3 2"/>';
    });
    g += '</g>';

    // kotak konstruksi: tidak boleh saling menimpa atau menutup tiang. Bila tidak muat, huruf kotak dikecilkan bertahap;
    // bila tetap tidak muat, tabrak > 0 dan rencanaHalaman menambah lembar.
    var titik = ts.concat(hs, bongkar).map(function (x) { return P[x.id]; }), kotak = '', tabrak = 0;
    hambat.forEach(function (h) { h.hambat = true; });
    var urut = ts.slice().sort(function (a, b) { return (b.kons || []).length - (a.kons || []).length; });
    function arahLuar(tg) {
      var p = P[tg.id], adj = idx.adj[tg.id] || [], sx = 0, sy = 0, ada = adj.filter(function (x) { return P[x.lain.id]; });
      ada.forEach(function (x) { var q = P[x.lain.id]; var d = Math.hypot(q.x - p.x, q.y - p.y) || 1; sx += (q.x - p.x) / d; sy += (q.y - p.y) / d; });
      return Math.hypot(sx, sy) > 0.2 ? Math.atan2(-sy, -sx) : (ada.length ? Math.atan2(P[ada[0].lain.id].x - p.x, -(P[ada[0].lain.id].y - p.y)) : -Math.PI / 2);
    }
    function pasangKotak(sk) {
      var fK = fKons * sk, bK = fK * 1.2, terpakai = label.concat(hambat), penunjuk = '', isi = '', nTabrak = 0;
      urut.forEach(function (tg) {
        // konstruksi pindahan dari tiang eksisting ditulis hitam; bongkar tiang tidak ditulis (ditandai silang di tiang lamanya)
        var item = (tg.kons || []).filter(function (k) { return !/^BT-\d+M$/.test(k.k); });
        var baris = item.map(function (k) { return k.q + ' ' + k.k; });
        if (!baris.length) return;
        var p = P[tg.id];
        var lebar = Math.max.apply(null, baris.map(function (s) { return s.length; })) * fK * 0.6 + 12, tinggi = baris.length * bK + 8;
        var bx = tempatkanKotak({ p: p, w: lebar, h: tinggi, arah: arahLuar(tg), sch: arahSch[tg.id] }, terpakai, titik, ruas, PETA);
        if (bx.keras) nTabrak++;
        terpakai.push({ x: bx.x, y: bx.y, w: bx.w, h: bx.h, kotak: true });
        var tp = titikTepi(bx, p);
        penunjuk += l(p.x, p.y, tp.x, tp.y, { stroke: '#6b7b86', sw: 0.8 });
        isi += '<g data-kotak="1" data-tiang="' + esc(tg.no) + '">' + r(bx.x.toFixed(1), bx.y.toFixed(1), lebar.toFixed(1), tinggi.toFixed(1), { fill: '#fff', stroke: '#13202b', sw: 1 });
        baris.forEach(function (s, i) { isi += t(bx.x + 6, bx.y + 4 + bK * 0.82 + i * bK, s, { size: +fK.toFixed(1), fill: item[i].pindah ? '#111' : MERAH }); });
        isi += '</g>';
      });
      return { svg: penunjuk + isi, tabrak: nTabrak }; // semua garis penunjuk di bawah kotak
    }
    var hasilK = null;
    [1, 0.88, 0.78].some(function (sk) { var h = pasangKotak(sk); if (!hasilK || h.tabrak < hasilK.tabrak) hasilK = h; return h.tabrak === 0; });
    kotak = hasilK.svg; tabrak = hasilK.tabrak;
    // nomor tiang tepat di atas simbol, dan penanda sambungan ke lembar lain
    var nomor = '';
    ts.forEach(function (tg) { var p = P[tg.id]; nomor += t(p.x, p.y - 9, tg.no, { size: +fNo.toFixed(1), bold: true, anchor: 'middle', fill: '#2c4b5a' }); });
    labelBongkar.forEach(function (lb) { nomor += t(lb.x, lb.y, lb.tb.no + ' (bongkar)', { size: +(fNo * 0.85).toFixed(1), bold: true, anchor: lb.anchor, fill: '#5b6b78' }); });
    hs.forEach(function (tg) {
      var p = P[tg.id], ke = hal.halKe ? hal.halKe[tg.id] : '';
      nomor += t(p.x, p.y - 9, tg.no, { size: +fNo.toFixed(1), bold: true, anchor: 'middle', fill: '#7d8b96' }) +
        t(p.x, p.y + 10 + fNo, 'Bersambung ke Lembar ' + ke, { size: +(fNo * 0.9).toFixed(1), italic: true, bold: true, anchor: 'middle', fill: '#2c5aa0' });
    });
    // skala garis
    var m100 = 100 * pr.skala, sk = m100 > 220 ? 50 : (m100 < 50 ? 200 : 100), px = sk * pr.skala;
    var sxk = sSkala === 'BKA' ? PETA.x + PETA.w - px - 30 : PETA.x + 30, syk = PETA.y + PETA.h - 24;
    var skala = l(sxk, syk, sxk + px, syk, { sw: 2 }) + l(sxk, syk - 5, sxk, syk + 5) + l(sxk + px, syk - 5, sxk + px, syk + 5) + t(sxk + px / 2, syk - 8, sk + ' m', { size: 11, anchor: 'middle' });
    if (pr.q) skala += t(sxk + px / 2, syk - 24, 'Peta diputar ' + Math.round(Math.abs(pr.q) * 180 / Math.PI) + '°, ikuti arah U', { size: 9, anchor: 'middle', fill: '#5b6b78' });
    out += g + '<g clip-path="url(#klipPeta)">' + kotak + nomor + '</g>' + skala;
    if (fa) out += panelFoto(fa, kotakSudut(sudutFoto, PW, PH));
    if (hal.total > 1) out += t(PETA.x + PETA.w / 2, PETA.y + 18, 'Lembar ' + hal.no + ' dari ' + hal.total, { size: 12, bold: true, anchor: 'middle', fill: '#2c5aa0' });
    return { svg: out, tabrak: tabrak, median: med };
  }

  /* ---------- foto tiang awal + kode QR Google Maps ---------- */
  var PANEL_FOTO = { w: 168 };
  function urlMaps(lat, lon) { return 'https://www.google.com/maps/search/?api=1&query=' + Number(lat).toFixed(6) + ',' + Number(lon).toFixed(6); }
  function qrSvg(teks, x, y, ukuran) {
    if (typeof qrcode === 'undefined') return r(x, y, ukuran, ukuran, { stroke: '#9aa7b2' }) + t(x + ukuran / 2, y + ukuran / 2, 'QR', { size: 12, anchor: 'middle', fill: '#9aa7b2' });
    var q = qrcode(0, 'M'); q.addData(teks); q.make();
    var n = q.getModuleCount(), tepi = 2, s = ukuran / (n + tepi * 2), d = '';
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) if (q.isDark(i, j)) d += 'M' + (x + (j + tepi) * s).toFixed(2) + ' ' + (y + (i + tepi) * s).toFixed(2) + 'h' + s.toFixed(2) + 'v' + s.toFixed(2) + 'h-' + s.toFixed(2) + 'z';
    return '<rect x="' + x + '" y="' + y + '" width="' + ukuran + '" height="' + ukuran + '" fill="#fff"/><path d="' + d + '" fill="#000" shape-rendering="crispEdges"/>';
  }
  function tinggiPanel() { return 20 + 112 + 6 + 66 + 8; }
  function panelFoto(fa, bx) {
    var w = PANEL_FOTO.w, x = bx.x, y = bx.y, out = '';
    var fh = 112, qr = 66, h = tinggiPanel(fa);
    out += r(x, y, w, h, { fill: '#fff', stroke: '#13202b', sw: 1 });
    out += r(x, y, w, 17, { fill: '#2c5aa0', stroke: '#2c5aa0' }) + t(x + w / 2, y + 12.5, 'Tiang awal ' + (fa.no || ''), { size: 10, bold: true, anchor: 'middle', fill: '#fff' });
    var fy = y + 20;
    if (fa.dataUrl) {
      out += r(x + 6, fy, w - 12, fh, { fill: '#e9eef1', stroke: '#e9eef1' });
      out += '<clipPath id="klipFoto"><rect x="' + (x + 6) + '" y="' + fy + '" width="' + (w - 12) + '" height="' + fh + '"/></clipPath>' +
        '<image href="' + fa.dataUrl + '" x="' + (x + 6) + '" y="' + fy + '" width="' + (w - 12) + '" height="' + fh + '" preserveAspectRatio="xMidYMid meet" clip-path="url(#klipFoto)"/>';
    } else {
      var ket = fa.memuat ? 'Memuat foto tiang...' : (fa.belumUnggah ? 'Foto belum terkirim ke server' : 'Belum ada foto tiang');
      out += r(x + 6, fy, w - 12, fh, { fill: '#f1f4f6', stroke: '#c9d3da' }) + t(x + w / 2, fy + fh / 2, ket, { size: 10, anchor: 'middle', fill: '#5b6b78' });
      if (fa.belumUnggah) out += t(x + w / 2, fy + fh / 2 + 14, 'buka & sinkronkan di HP survei', { size: 8, anchor: 'middle', fill: '#5b6b78' });
    }
    var qy = fy + fh + 6;
    out += '<a href="' + esc(urlMaps(fa.lat, fa.lon)) + '" target="_blank">' + qrSvg(urlMaps(fa.lat, fa.lon), x + 6, qy, qr) + '</a>';
    var tx = x + qr + 10;
    out += t(tx, qy + 11, 'Pindai: Google Maps', { size: 8, bold: true });
    out += t(tx, qy + 24, Number(fa.lat).toFixed(6) + ',', { size: 8 }) + t(tx, qy + 34, Number(fa.lon).toFixed(6), { size: 8 });
    if (fa.waktu) out += t(tx, qy + 48, potong(fa.waktu, 18), { size: 7.5, fill: '#5b6b78' });
    if (fa.akurasi) out += t(tx, qy + 59, 'Akurasi \u00b1' + Math.round(fa.akurasi) + ' m', { size: 7.5, fill: '#5b6b78' });
    return out;
  }

  /* ---------- panel kanan ---------- */
  function legenda(y, adaBongkar) {
    var x = KANAN.x, w = KANAN.w, out = '', h = 13.6;
    out += r(x, y, w, 14, { fill: '#dce6f1', stroke: '#13202b', sw: 0.4 }) + t(x + 4, y + 10.5, 'Keterangan Gambar :', { size: 10, bold: true });
    y += 14;
    var cNo = 22, cNama = 196, cB = 99, cE = w - cNo - cNama - cB; // lebar kolom
    out += r(x, y, w, h, { fill: '#fff', stroke: '#13202b', sw: 0.6 });
    [['No', x + cNo / 2], ['Nama Material', x + cNo + cNama / 2], ['Baru', x + cNo + cNama + cB / 2], ['Eksisting', x + cNo + cNama + cB + cE / 2]].forEach(function (c) { out += t(c[1], y + 10.5, c[0], { size: 9.5, anchor: 'middle' }); });
    y += h;
    var item = ['Tiang Beton', 'Tiang Besi', 'JTM 3 Fasa', 'JTM 1 Fasa', 'JTR 1 Fasa Only / UB', 'JTR 3 Fasa Only / UB', 'Trafo 1 Fasa', 'Trafo 3 Fasa',
      'Fuse Cut Out', 'ABSW', 'Vang Net', 'Schoor', 'Rumah calon pelanggan'];
    if (adaBongkar) item.push('Tiang dibongkar (diganti tiang sisip)');
    item.forEach(function (nm, i) {
      out += r(x, y, w, h, { stroke: '#13202b', sw: 0.4 });
      out += t(x + cNo / 2, y + 10, i + 1, { size: 9, anchor: 'middle' }) + t(x + cNo + cNama / 2, y + 10, nm, { size: 9, anchor: 'middle' });
      [[x + cNo + cNama + cB / 2, MERAH, false], [x + cNo + cNama + cB + cE / 2, '#111', true]].forEach(function (k) {
        var cx = k[0], cy = y + h / 2, wa = k[1], eks = k[2];
        if (i === 0) out += '<circle cx="' + cx + '" cy="' + cy + '" r="4.2" fill="#fff" stroke="' + wa + '" stroke-width="1.6"/>';
        if (i === 1) out += eks ? '<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#111"/>' : '<ellipse cx="' + cx + '" cy="' + cy + '" rx="6.5" ry="4.3" fill="' + wa + '" stroke="#8b0000" stroke-width="0.6"/>';
        if (i >= 2 && i <= 5) out += garisRuas({ x: cx - 33, y: cy }, { x: cx + 33, y: cy }, ['JTM3', 'JTM1', 'JTR1', 'JTR3'][i - 2], eks);
        if (i === 6) out += simbolTrafo(cx, cy, false, wa, 0.85);
        if (i === 7) out += simbolTrafo(cx, cy, true, wa, 0.85);
        if (i === 8) out += simbolFCO(cx, cy, wa);
        if (i === 9) out += simbolABSW(cx, cy, 1, 0, wa) + l(cx - 22, cy, cx - 11, cy, { stroke: wa, sw: 1.6 }) + l(cx + 11, cy, cx + 22, cy, { stroke: wa, sw: 1.6 });
        if (i === 10) out += l(cx - 33, cy, cx + 33, cy, { stroke: BIRU_VANG, sw: 2 });
        if (i === 11) out += panahSchoorMiring(cx - 14, cy + 3.5, cx + 14, cy - 3.5, wa);
        if (i === 12) out += '<rect x="' + (cx - 5) + '" y="' + (cy - 5) + '" width="10" height="10" fill="' + (eks ? '#9aa7b2' : '#f7941d') + '" stroke="#ffd400" stroke-width="1.6"/>';
        if (i === 13 && eks) out += '<circle cx="' + cx + '" cy="' + cy + '" r="4.2" fill="#fff" stroke="#111" stroke-width="1.6"/>' + l(cx - 6, cy - 6, cx + 6, cy + 6, { stroke: MERAH, sw: 1.6 }) + l(cx - 6, cy + 6, cx + 6, cy - 6, { stroke: MERAH, sw: 1.6 });
      });
      y += h;
    });
    var n = item.length + 1;
    out += l(x + cNo, y - h * n, x + cNo, y, { sw: 0.4 }) + l(x + cNo + cNama, y - h * n, x + cNo + cNama, y, { sw: 0.4 }) + l(x + cNo + cNama + cB, y - h * n, x + cNo + cNama + cB, y, { sw: 0.4 });
    return { svg: out, y: y };
  }
  function panahSchoorMiring(x1, y1, x2, y2, warna) {
    var dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux;
    return l(x1, y1, x2 - ux * 5, y2 - uy * 5, { stroke: warna, sw: 1.4 }) +
      '<path d="M' + x2.toFixed(1) + ' ' + y2.toFixed(1) + 'L' + (x2 - ux * 7 + px * 3.2).toFixed(1) + ' ' + (y2 - uy * 7 + py * 3.2).toFixed(1) + 'L' + (x2 - ux * 7 - px * 3.2).toFixed(1) + ' ' + (y2 - uy * 7 - py * 3.2).toFixed(1) + 'Z" fill="' + warna + '"/>';
  }
  /* ---------- tabel sel: digambar sebagai SVG dan dibawa apa adanya ke Excel sebagai sel ----------
   * sel: { x0, x1, y0, y1 (relatif KANAN.x untuk x), v: isi, g: gaya, id?: nama sel, f?: rumus dgn {id} } */
  var NAVY = '#203864';
  var GAYA_SEL = {
    judul: { size: 10, bold: true },
    kp: { size: 9.5, bold: true, fill: MERAH, al: 'c', bingkai: '#ff5a5a' },
    kn: { size: 9, fill: MERAH, bingkai: '#ff8a8a' }, ks: { size: 9, fill: MERAH, bingkai: '#ff8a8a' }, kq: { size: 9, fill: MERAH, al: 'r', bingkai: '#ff8a8a' },
    cat: { size: 8.5, italic: true, fill: '#5b6b78' },
    tl: { size: 9 }, tlb: { size: 9, bold: true }, te: { size: 9, al: 'c' },
    tv: { size: 9, al: 'r', angka: 2 }, tvb: { size: 9, bold: true, al: 'r', angka: 2 }, tu: { size: 9 }, tub: { size: 9, bold: true },
    tk: { size: 9, al: 'r', angka: 3 }, tku: { size: 9 },
    // pita bawah dan blok judul
    nav: { size: 9, bold: true, fill: '#fff', latar: NAVY, bingkai: NAVY }, navc: { size: 9, bold: true, fill: '#fff', latar: NAVY, bingkai: NAVY, al: 'c' },
    navj: { size: 12, bold: true, fill: '#fff', latar: NAVY, bingkai: NAVY, al: 'c' },
    kh: { size: 8.5, bold: true, al: 'c', bingkai: '#9fb0c0' }, gk: { size: 8, al: 'c', bingkai: '#c9d3da' }, gu: { size: 8, bingkai: '#c9d3da' },
    lbl: { size: 9, bold: true, al: 'c', latar: '#dce6f1', bingkai: '#13202b' }, nm: { size: 8.5, al: 'c', bingkai: '#13202b' }, kos: { size: 8.5, al: 'c', bingkai: '#13202b' },
    jl: { size: 8, bold: true, bingkai: '#13202b' }, jv: { size: 8, al: 'c', bingkai: '#13202b' },
    jp: { size: 9, bold: true, al: 'c' }, jpt: { size: 9, bold: true, al: 'c' }
  };
  function tampilSel(c) {
    var g = GAYA_SEL[c.g] || {}, v = c.v;
    if (typeof v === 'number') v = g.angka === 3 ? v.toLocaleString('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
    return v === null || v === undefined ? '' : String(v);
  }
  function tabelSel(nama, sel, dx) {
    var x = dx === undefined ? KANAN.x : dx, out = '';
    sel.forEach(function (c) {
      var g = GAYA_SEL[c.g] || {}, x0 = x + c.x0, x1 = x + c.x1, teks = tampilSel(c);
      if (g.bingkai || g.latar) out += r(x0, c.y0, x1 - x0, c.y1 - c.y0, { fill: g.latar || '#fff', stroke: g.bingkai || 'none', sw: g.bold ? 0.6 : 0.4 });
      if (!teks) return;
      var tx = g.al === 'c' ? (x0 + x1) / 2 : (g.al === 'r' ? x1 - 3 : x0 + 3), baris = teks.split('\n'), lh = g.size * 1.15;
      var ty0 = c.y0 + (c.y1 - c.y0) / 2 - (baris.length - 1) * lh / 2 + g.size * 0.35;
      baris.forEach(function (b, i) {
        out += t(tx, ty0 + i * lh, c.lebarTeks ? potong(b, c.lebarTeks) : b, { size: g.size, bold: g.bold, italic: g.italic, fill: g.fill, anchor: g.al === 'c' ? 'middle' : (g.al === 'r' ? 'end' : null) });
      });
    });
    var data = sel.map(function (c) { var o = { x0: x + c.x0, x1: x + c.x1, y0: +c.y0.toFixed(2), y1: +c.y1.toFixed(2), v: c.v, g: c.g }; if (c.id) o.id = c.id; if (c.f) o.f = c.f; return o; });
    return '<g data-sel="' + esc(JSON.stringify({ nama: nama, sel: data })) + '">' + out + '</g>';
  }
  // kedua tabel memakai batas kolom yang sama (0,152,184,208,234,314,360,392,416) supaya di Excel jatuh di kolom yang sama
  function bongkarPasang(y, rk, baris) {
    var h = 12.5, sel = [];
    sel.push({ x0: 0, x1: 416, y0: y, y1: y + 15, v: 'Bongkar Pasang Konstruksi :', g: 'judul' }); y += 15;
    sel.push({ x0: 0, x1: 208, y0: y, y1: y + h, v: 'Pasang', g: 'kp' }, { x0: 208, x1: 416, y0: y, y1: y + h, v: 'Pasang', g: 'kp' }); y += h;
    for (var i = 0; i < baris; i++) {
      [rk.kiri[i], rk.kanan[i]].forEach(function (it, c) {
        var o = c * 208;
        sel.push({ x0: o, x1: o + 152, y0: y, y1: y + h, v: it ? it.n : '', g: 'kn', lebarTeks: 26 },
          { x0: o + 152, x1: o + 184, y0: y, y1: y + h, v: it ? it.s : '', g: 'ks' },
          { x0: o + 184, x1: o + 208, y0: y, y1: y + h, v: it ? Number(it.q) : '', g: 'kq' });
      });
      y += h;
    }
    if (rk.daftar.length > baris * 2) { sel.push({ x0: 0, x1: 416, y0: y, y1: y + 12, v: '+ ' + (rk.daftar.length - baris * 2) + ' baris lagi di rekap', g: 'cat' }); y += 12; }
    return { svg: tabelSel('bongkar', sel), y: y };
  }
  function keterangan(y, kt) {
    var h = 11.5, sel = [], id = {};
    sel.push({ x0: 0, x1: 416, y0: y, y1: y + 16, v: 'Keterangan Tambahan :', g: 'judul' }); y += 16;
    kt.baris.forEach(function (b, i) {
      var tebal = /^Total|^Subtotal|^Trafo/.test(b[0]);
      if (/^Total Jarak JTR|^Trafo|^Total Panjang A3C/.test(b[0])) y += 4;
      var k = 'b' + i; id[b[0]] = k;
      if (b[1] === null) { sel.push({ x0: 0, x1: 416, y0: y, y1: y + h, v: b[0], g: tebal ? 'tlb' : 'tl' }); y += h; return; }
      sel.push({ x0: 0, x1: 208, y0: y, y1: y + h, v: b[0], g: tebal ? 'tlb' : 'tl' }, { x0: 208, x1: 234, y0: y, y1: y + h, v: '=', g: 'te' },
        { x0: 234, x1: 314, y0: y, y1: y + h, v: Number(b[1]), g: tebal ? 'tvb' : 'tv', id: k },
        { x0: 314, x1: 360, y0: y, y1: y + h, v: b[2], g: tebal ? 'tub' : 'tu' });
      if (b[3] !== undefined) sel.push({ x0: 360, x1: 392, y0: y, y1: y + h, v: Number(b[3]), g: 'tk', f: '{' + k + '}/1000' }, { x0: 392, x1: 416, y0: y, y1: y + h, v: b[4], g: 'tku' });
      y += h;
    });
    // rumus Excel: angka total ikut berubah bila panjang atau jumper diedit
    function rumus(label, f) { var k = id[label]; if (!k) return; sel.forEach(function (c) { if (c.id === k) c.f = f; }); }
    var ref = function (lbl) { return id[lbl] ? '{' + id[lbl] + '}' : '0'; };
    // panjang kabel sudah bulat (rundown setelah andongan), jadi total cukup dijumlah
    rumus('Subtotal Panjang A3C', ['Panjang AAAC 1 x 70 mm2', 'Panjang AAAC 2 x 70 mm2', 'Panjang AAAC 3 x 70 mm2', 'Panjang AAAC 3 x 70 + N 70 mm2', 'Jumper A3C'].map(ref).join('+'));
    rumus('Total Panjang A3C', ref('Subtotal Panjang A3C') + '+' + ref('Jumper A3C (trafo)'));
    rumus('Total Panjang NFA2X-T 2x70+N.70mm2', 'IF(' + ref('Panjang NFA2X-T 2x70+N.70mm2') + '>0,' + ref('Panjang NFA2X-T 2x70+N.70mm2') + '+' + ref('Jumper NFA2X-T (trafo)') + ',0)');
    rumus('Total Panjang NFA2X-T 3x70+N.70mm2', ref('Panjang NFA2X-T 3x70+N.70mm2'));
    return { svg: tabelSel('keterangan', sel), y: y };
  }
  var TINGGI_JUDUL = 20 + 3 * 14 + 14 + 28;
  function blokJudul(y, lok, judul) {
    var h = 14, sel = [];
    sel.push({ x0: 0, x1: 416, y0: y, y1: y + 20, v: judul, g: 'navj' }); y += 20;
    var kiri = [['DUSUN/DUKUH', lok.dusun || lok.nama], ['DESA', lok.desa], ['ULP', lok.ulp]], kanan = [['KECAMATAN', lok.kecamatan], ['KABUPATEN', lok.kabupaten], ['UP3', lok.up3]];
    for (var i = 0; i < 3; i++) {
      sel.push({ x0: 0, x1: 84, y0: y, y1: y + h, v: kiri[i][0], g: 'jl' }, { x0: 84, x1: 208, y0: y, y1: y + h, v: kiri[i][1] || '', g: 'jv', lebarTeks: 26 },
        { x0: 208, x1: 292, y0: y, y1: y + h, v: kanan[i][0], g: 'jl' }, { x0: 292, x1: 416, y0: y, y1: y + h, v: kanan[i][1] || '', g: 'jv', lebarTeks: 26 });
      y += h;
    }
    sel.push({ x0: 0, x1: 416, y0: y, y1: y + 14, v: 'Perihal :', g: 'jp' }); y += 14;
    sel.push({ x0: 0, x1: 416, y0: y, y1: y + 28, v: lok.perihal || ('Pekerjaan Pembangunan Listrik Perdesaan Dusun ' + (lok.dusun || lok.nama || '')), g: 'jpt', lebarTeks: 80 }); y += 28;
    return { svg: '<g data-edit="judul" style="cursor:pointer">' + tabelSel('judul', sel) + '</g>', y: y };
  }
  var PARAF_BAKU = { digambar: 'TL. konc. Lisdes', diperiksa: 'TL. konc. Lisdes', disetujui: 'Manager UP2K' };
  function tglIndo(v) {
    if (!v) return '';
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(v);
  }
  /* blok paraf di pita bawah kanan: No. Gambar | paraf | tanggal, lalu Digambar / Diperiksa / Disetujui */
  function blokParaf(noGambar, paraf) {
    var y = BAWAH.y, hh = 15, h = (BAWAH.h - hh) / 3, sel = [];
    paraf = paraf || {};
    sel.push({ x0: 0, x1: 236, y0: y, y1: y + hh, v: 'No. Gambar : ' + noGambar, g: 'navc' }, { x0: 236, x1: 334, y0: y, y1: y + hh, v: 'paraf', g: 'navc' }, { x0: 334, x1: 416, y0: y, y1: y + hh, v: 'tanggal', g: 'navc' });
    y += hh;
    [['digambar', 'Digambar'], ['diperiksa', 'Diperiksa'], ['disetujui', 'Disetujui']].forEach(function (p) {
      var d = paraf[p[0]] || {}, jab = d.jabatan || PARAF_BAKU[p[0]], nama = d.nama || '';
      sel.push({ x0: 0, x1: 92, y0: y, y1: y + h, v: p[1], g: 'lbl' }, { x0: 92, x1: 236, y0: y, y1: y + h, v: nama ? jab + '\n' + nama : jab, g: 'nm', lebarTeks: 34 },
        { x0: 236, x1: 334, y0: y, y1: y + h, v: '', g: 'kos' }, { x0: 334, x1: 416, y0: y, y1: y + h, v: tglIndo(d.tanggal), g: 'kos' });
      y += h;
    });
    return '<g data-edit="paraf" style="cursor:pointer">' + tabelSel('paraf', sel) + '</g>';
  }
  /* keterangan kode di pita bawah kiri: 4 kelompok Kode | Uraian */
  function tabelKode(rk, master) {
    var x = PETA.x, w = PETA.w, y = BAWAH.y, hh = 15, sel = [], urai = {};
    (master.kode || []).forEach(function (k) { urai[k.k] = k.d || k.g || ''; });
    var kode = rk.daftar.filter(function (it) { return !/^[CS]\d+-\d+/.test(it.k); }).map(function (it) { return it.k.replace(/ \((JTM|JTR)\)$/, ''); })
      .filter(function (k, i, a) { return a.indexOf(k) === i; });
    var kol = 4, per = Math.max(5, Math.ceil(kode.length / kol)), lebar = w / kol, wk = 62, hk = 12, h = (BAWAH.h - hh - hk) / per;
    sel.push({ x0: 0, x1: w, y0: y, y1: y + hh, v: 'Keterangan Kode Konstruksi :', g: 'nav' }); y += hh;
    for (var c = 0; c < kol; c++) {
      var cx = Math.round(c * lebar), cx2 = Math.round((c + 1) * lebar);
      sel.push({ x0: cx, x1: cx + wk, y0: y, y1: y + hk, v: 'Kode', g: 'kh' }, { x0: cx + wk, x1: cx2, y0: y, y1: y + hk, v: 'Uraian', g: 'kh' });
      for (var i = 0; i < per; i++) {
        var k = kode[c * per + i] || '', y0 = y + hk + i * h;
        sel.push({ x0: cx, x1: cx + wk, y0: y0, y1: y0 + h, v: k, g: 'gk' }, { x0: cx + wk, x1: cx2, y0: y0, y1: y0 + h, v: k ? kalimat(urai[k] || '') : '', g: 'gu', lebarTeks: 42 });
      }
    }
    return tabelSel('kode', sel, x);
  }

  /* ---------- pembagian halaman ---------- */
  function urutTiang(doc) { // urutan telusur jaringan dari tiang awal, supaya tiap lembar berisi ruas yang bersambung
    var idx = Rules.indeks(doc), ids = Object.keys(idx.tiang), sudah = {}, urut = [];
    function noAngka(tg) { var m = String(tg.no || '').match(/\d+/); return m ? +m[0] : 1e6; }
    ids.sort(function (a, b) { return noAngka(idx.tiang[a]) - noAngka(idx.tiang[b]); });
    function ukuranCabang(akar) { // jumlah tiang tiap cabang, supaya cabang pendek dihabiskan dulu dan tidak terbelah
      var uk = {}, ortu = {}, urutan = [], tum = [akar], lihat = {};
      lihat[akar] = 1;
      while (tum.length) { var id = tum.pop(); urutan.push(id); (idx.adj[id] || []).forEach(function (x) { var k = x.lain.id; if (!lihat[k]) { lihat[k] = 1; ortu[k] = id; tum.push(k); } }); }
      urutan.reverse().forEach(function (id) { uk[id] = (uk[id] || 0) + 1; if (ortu[id]) uk[ortu[id]] = (uk[ortu[id]] || 0) + uk[id]; });
      return uk;
    }
    ids.forEach(function (awal) {
      if (sudah[awal]) return;
      var uk = ukuranCabang(awal), tumpuk = [awal];
      while (tumpuk.length) {
        var id = tumpuk.pop();
        if (sudah[id]) continue;
        sudah[id] = 1; urut.push(id);
        (idx.adj[id] || []).map(function (x) { return x.lain.id; }).filter(function (k) { return !sudah[k]; })
          .sort(function (a, b) { return (uk[b] - uk[a]) || (noAngka(idx.tiang[b]) - noAngka(idx.tiang[a])); }).forEach(function (k) { tumpuk.push(k); });
      }
    });
    return { urut: urut, idx: idx };
  }
  function bagiHalaman(doc, k) {
    var u = urutTiang(doc), n = u.urut.length, per = Math.ceil(n / k), hal = [], halKe = {};
    for (var i = 0; i < k; i++) {
      var ids = {};
      u.urut.slice(i * per, (i + 1) * per).forEach(function (id) { ids[id] = 1; halKe[id] = i + 1; });
      hal.push({ ids: ids, no: i + 1, total: k });
    }
    hal = hal.filter(function (h) { return Object.keys(h.ids).length; });
    var rumahDi = hal.map(function () { return {}; });
    (doc.rumah || []).forEach(function (rm) { // rumah ikut lembar tiang terdekatnya
      var best = null, dm = 1e12;
      u.urut.forEach(function (id) { var tg = u.idx.tiang[id], d = Math.pow(tg.lat - rm.lat, 2) + Math.pow(tg.lon - rm.lon, 2); if (d < dm) { dm = d; best = id; } });
      if (best) rumahDi[halKe[best] - 1][rm.id] = 1;
    });
    hal.forEach(function (h, i) { h.halKe = halKe; h.rumahDi = rumahDi[i]; h.total = hal.length; });
    return hal;
  }
  /* jumlah lembar otomatis: tambah lembar bila kotak konstruksi bertumpuk atau ruas terlalu rapat */
  function rencanaHalaman(doc, opsi) {
    var minta = opsi.halaman && opsi.halaman !== 'auto' ? Math.max(1, Math.min(4, +opsi.halaman)) : 0;
    var n = Object.keys(Rules.indeks(doc).tiang).length;
    function coba(k) {
      var hal = k === 1 ? [{ ids: null, no: 1, total: 1 }] : bagiHalaman(doc, k);
      var hasil = hal.map(function (h, i) { h.orientasi = opsi.orientasi; var fa = opsi.fotoAwal, iFoto = 0; if (fa && fa.id) hal.forEach(function (x, j) { if (x.ids && x.ids[fa.id]) iFoto = j; }); h.fotoAwal = i === iFoto ? fa : null; return { h: h, p: peta(doc, h) }; });
      return hasil;
    }
    if (minta) return coba(Math.min(minta, Math.max(1, n)));
    var terbaik = null;
    for (var k = 1; k <= 4 && k <= Math.max(1, Math.floor(n / 6)); k++) {
      var h = coba(k), tabrak = h.reduce(function (s, x) { return s + x.p.tabrak; }, 0), med = Math.min.apply(null, h.map(function (x) { return x.p.median || 99; }));
      if (!terbaik || tabrak < terbaik.tabrak) terbaik = { h: h, tabrak: tabrak };
      if (tabrak === 0 && med >= 42) return h;
    }
    return terbaik ? terbaik.h : coba(1);
  }

  function halaman(doc, master, opsi) {
    opsi = opsi || {};
    var lok = doc.lokasi || {}, judul = opsi.judul || 'AS-BUILT DRAWING', baris = opsi.baris || 17;
    var rk = Rules.rekap(doc, master, baris), kt = Rules.keterangan(doc, master);
    var rencana = rencanaHalaman(doc, opsi);
    if (opsi.latar) rencana.forEach(function (x) { x.h.latar = opsi.latar; x.p = peta(doc, x.h); }); // peta dasar hanya untuk susunan terpilih
    return rencana.map(function (x, i) {
      var total = rencana.length, out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" font-family="Arial, Helvetica, sans-serif" role="img" aria-label="' + esc(judul + ' ' + (lok.nama || '') + (total > 1 ? ' lembar ' + (i + 1) : '')) + '">';
      out += '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' + r(4, 4, W - 8, H - 8, { stroke: '#13202b', sw: 1.4 });
      // kop (format ABD Kaliori): logo | nama unit | judul dalam kotak biru
      var kx = PETA.x, ky = 8, kw = PETA.w, kh = 66, lx = kx + 14;
      out += r(kx, ky, kw, kh, { stroke: '#13202b', sw: 0.8 });
      if (typeof LOGO_PLN !== 'undefined') {
        var lh = 40, lw = lh * LOGO_PLN.lebar / LOGO_PLN.tinggi;
        out += '<image data-logo="1" href="' + LOGO_PLN.url + '" x="' + lx + '" y="' + (ky + (kh - lh) / 2) + '" width="' + lw.toFixed(1) + '" height="' + lh + '"/>';
        lx += lw + 16;
      }
      var kotakX = kx + kw - 14 - 290;
      out += l(lx, ky + 12, lx, ky + kh - 12, { stroke: '#7f93b5', sw: 1.4 }) + l(kotakX - 16, ky + 12, kotakX - 16, ky + kh - 12, { stroke: '#7f93b5', sw: 1.4 });
      out += t(lx + 16, ky + 33, 'PT. PLN (PERSERO) UP2K PROVINSI JATENG', { size: 19, bold: true, fill: '#2f5597' }) + t(lx + 16, ky + 50, 'Unit Pelaksana Proyek Ketenagalistrikan', { size: 10.5, bold: true, fill: '#2f5597' });
      out += '<rect x="' + kotakX + '" y="' + (ky + 9) + '" width="290" height="' + (kh - 18) + '" rx="7" fill="#2f5597"/>' + t(kotakX + 145, ky + kh / 2 + 10, judul, { size: 27, bold: true, anchor: 'middle', fill: '#fff' });
      out += l(KANAN.x - 6, 4, KANAN.x - 6, H - 4, { sw: 1.2 });
      out += x.p.svg;
      // panel kanan
      var y = 10;
      out += r(KANAN.x, y, KANAN.w, 20, { fill: '#2c5aa0', stroke: '#2c5aa0' }) + t(KANAN.x + KANAN.w / 2, y + 15, 'PT. PLN (PERSERO) UP2K PROVINSI JATENG', { size: 11.5, bold: true, anchor: 'middle', fill: '#fff' });
      y += 24;
      var a = legenda(y, (doc.tiang || []).some(function (tb) { return tb.dibongkar && !tb.dihapus; })); out += a.svg; y = a.y + 6;
      var b = bongkarPasang(y, rk, baris); out += b.svg; y = b.y + 6;
      var c = keterangan(y, kt); out += c.svg; y = c.y + 4;
      var d = blokJudul(Math.max(y, BAWAH.y - 6 - TINGGI_JUDUL), lok, judul); out += d.svg; // blok judul menempel di atas pita bawah
      var no = lok.no_gambar || opsi.noGambar || '';
      if (total > 1) no = no && no !== '1/1' ? no + ' (' + (i + 1) + '/' + total + ')' : (i + 1) + '/' + total;
      out += blokParaf(no || '1/1', lok.paraf);
      out += tabelKode(rk, master);
      out += t(PETA.x + PETA.w - 6, PETA.y + PETA.h - 6, 'Dibuat otomatis dari data survei · ' + new Date().toLocaleDateString('id-ID'), { size: 8, anchor: 'end', fill: '#5b6b78' });
      return out + '</svg>';
    });
  }
  function svg(doc, master, opsi) { return halaman(doc, master, opsi)[0]; }

  return { svg: svg, halaman: halaman, LEBAR: W, TINGGI: H, PETA: PETA };
})();
if (typeof module !== 'undefined') module.exports = Lembar;
