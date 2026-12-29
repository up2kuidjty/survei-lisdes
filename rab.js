/*
 * rab.js — RAB per lokasi dalam format RAB UP2K Jateng (acuan RAB 341 Batang Gombong 1).
 *
 * Template induk (rab-induk.xlsx) sudah memuat semua blok konstruksi yang bisa muncul dari aplikasi:
 * 112 blok template asli + blok tambahan dari Standar Konstruksi PRK 2019 (ditandai kuning).
 * Karena itu pembuatan RAB tidak mengubah struktur workbook; cukup mengisi sel:
 *   - kolom INPUT DATA (E) sheet REKAP KONSTRUKSI 1 FASE / 3 FASE,
 *   - identitas di sheet DETAIL USULAN,
 *   - kolom harga (G) sheet HARGA SATUAN dengan versi HSS yang aktif.
 * Semua rumus asli tetap bekerja dan dihitung ulang oleh Excel saat berkas dibuka.
 * Blok tambahan yang volumenya nol disembunyikan agar RAB tetap ringkas.
 *
 * Berjalan di browser (window.RabExcel) dan di Node untuk pengujian (module.exports).
 */
(function (root, factory) {
  // model dan peta dicari saat dipakai, bukan saat berkas dimuat (urutan file di Apps Script tidak dijamin)
  function cari() {
    return {
      M: (typeof RAB_MODEL !== 'undefined') ? RAB_MODEL : (typeof require === 'function' ? require('./rab-model.js') : null),
      P: (typeof RabPeta !== 'undefined') ? RabPeta : (typeof require === 'function' ? require('./rab-peta.js') : null)
    };
  }
  var api = factory(cari);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RabExcel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (cari) {
  'use strict';
  var M = null, P = null;
  function siap() { if (!M || !P) { var c = cari(); M = c.M; P = c.P; } if (!M) throw new Error('Model RAB belum dimuat.'); }
  var LEMBAR = { '1F': 'REKAP KONSTRUKSI 1 FASE', '3F': 'REKAP KONSTRUKSI 3 FASE' };
  var NODE = typeof window === 'undefined' && typeof require === 'function';

  /* ================= kompresi ================= */
  function salurkan(data, Stream) {
    var s = new Blob([data]).stream().pipeThrough(new Stream('deflate-raw'));
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function inflate(data) {
    if (NODE) return Promise.resolve(new Uint8Array(require('zlib').inflateRawSync(data)));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Peramban ini belum mendukung pembuatan RAB. Gunakan Chrome, Edge, Firefox, atau Safari versi terbaru.'));
    return salurkan(data, DecompressionStream);
  }
  function deflate(data) {
    if (NODE) return Promise.resolve(new Uint8Array(require('zlib').deflateRawSync(data, { level: 6 })));
    if (typeof CompressionStream === 'undefined') return Promise.resolve(null); // simpan tanpa kompresi
    return salurkan(data, CompressionStream);
  }
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(d) { var c = 0xFFFFFFFF; for (var i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  var enc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, dec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

  /* ================= zip ================= */
  function bacaZip(buf) {
    var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    var e = u.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Berkas template RAB rusak (bukan zip).');
    var n = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true), out = [];
    for (var i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Direktori zip rusak.');
      var metode = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csz = dv.getUint32(p + 20, true), usz = dv.getUint32(p + 24, true);
      var ln = dv.getUint16(p + 28, true), lx = dv.getUint16(p + 30, true), lk = dv.getUint16(p + 32, true), lh = dv.getUint32(p + 42, true);
      var nama = dec.decode(u.subarray(p + 46, p + 46 + ln));
      var d0 = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
      out.push({ nama: nama, metode: metode, crc: crc, csz: csz, usz: usz, data: u.subarray(d0, d0 + csz) });
      p += 46 + ln + lx + lk;
    }
    return out;
  }
  function isiEntri(en) { return en.metode === 0 ? Promise.resolve(en.data) : inflate(en.data); }
  function tulisZip(entri) {
    var bag = [], pusat = [], off = 0;
    entri.forEach(function (en) {
      var nm = enc.encode(en.nama), h = new Uint8Array(30 + nm.length), dv = new DataView(h.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(8, en.metode, true);
      dv.setUint32(14, en.crc, true); dv.setUint32(18, en.data.length, true); dv.setUint32(22, en.usz, true); dv.setUint16(26, nm.length, true);
      h.set(nm, 30);
      var c = new Uint8Array(46 + nm.length), cv = new DataView(c.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, en.metode, true);
      cv.setUint32(16, en.crc, true); cv.setUint32(20, en.data.length, true); cv.setUint32(24, en.usz, true); cv.setUint16(28, nm.length, true);
      cv.setUint32(42, off, true); c.set(nm, 46);
      bag.push(h, en.data); pusat.push(c); off += h.length + en.data.length;
    });
    var szp = pusat.reduce(function (s, c) { return s + c.length; }, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entri.length, true); ev.setUint16(10, entri.length, true); ev.setUint32(12, szp, true); ev.setUint32(16, off, true);
    var semua = bag.concat(pusat, [end]), total = semua.reduce(function (s, a) { return s + a.length; }, 0), o = new Uint8Array(total), q = 0;
    semua.forEach(function (a) { o.set(a, q); q += a.length; });
    return o;
  }
  function entriBaru(nama, teks) {
    var raw = enc.encode(teks), crc = crc32(raw);
    return deflate(raw).then(function (d) {
      return d ? { nama: nama, metode: 8, crc: crc, usz: raw.length, data: d } : { nama: nama, metode: 0, crc: crc, usz: raw.length, data: raw };
    });
  }

  /* ================= penyunting XML sheet ================= */
  function x(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function kolNo(k) { var n = 0; for (var i = 0; i < k.length; i++) n = n * 26 + k.charCodeAt(i) - 64; return n; }
  function pecahRef(ref) { var m = /^([A-Z]+)(\d+)$/.exec(ref); return { kol: m[1], baris: +m[2] }; }
  /* Cari elemen <row r="n"> dalam xml. Hasil: {a, b, isi:[a2,b2]} atau null. */
  function cariBaris(xml, n, dari) {
    var tag = '<row r="' + n + '"', i = xml.indexOf(tag, dari || 0);
    while (i >= 0) {
      var ch = xml.charAt(i + tag.length);
      if (ch === ' ' || ch === '>' || ch === '/') break;
      i = xml.indexOf(tag, i + 1);
    }
    if (i < 0) return null;
    var tutupBuka = xml.indexOf('>', i);
    if (xml.charAt(tutupBuka - 1) === '/') return { a: i, b: tutupBuka + 1, kosong: true, buka: tutupBuka };
    var akhir = xml.indexOf('</row>', tutupBuka);
    return { a: i, b: akhir + 6, buka: tutupBuka, isiA: tutupBuka + 1, isiB: akhir };
  }
  function selXml(ref, s, v) {
    var at = ' r="' + ref + '"' + (s ? ' s="' + s + '"' : '');
    if (v === null || v === undefined || v === '') return '<c' + at + '/>';
    if (typeof v === 'number' && isFinite(v)) return '<c' + at + '><v>' + v + '</v></c>';
    if (v && typeof v === 'object' && v.f) return '<c' + at + '><f>' + x(v.f) + '</f></c>'; // rumus (dihitung ulang Excel saat dibuka)
    return '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
  }
  /* Tulis banyak sel sekaligus. nilai: {ref: v}. Sel yang sudah ada diganti (gaya s dipertahankan). */
  function tulisSel(xml, nilai) {
    var perBaris = {};
    Object.keys(nilai).forEach(function (ref) { var p = pecahRef(ref); (perBaris[p.baris] = perBaris[p.baris] || []).push(ref); });
    var nomor = Object.keys(perBaris).map(Number).sort(function (a, b) { return b - a; }); // dari bawah: indeks di atas tetap sah
    nomor.forEach(function (n) {
      var rb = cariBaris(xml, n), isi;
      if (!rb) { // baris belum ada: sisipkan sebelum baris berikutnya
        var sd = xml.indexOf('<sheetData'), sdTutup = xml.indexOf('>', sd), ujung = xml.indexOf('</sheetData>');
        if (xml.charAt(sdTutup - 1) === '/') { xml = xml.slice(0, sdTutup - 1) + '></sheetData>' + xml.slice(sdTutup + 1); ujung = xml.indexOf('</sheetData>'); }
        var posisi = ujung, re = /<row r="(\d+)"/g, m;
        re.lastIndex = sd;
        while ((m = re.exec(xml)) && m.index < ujung) { if (+m[1] > n) { posisi = m.index; break; } }
        xml = xml.slice(0, posisi) + '<row r="' + n + '"></row>' + xml.slice(posisi);
        rb = cariBaris(xml, n, posisi);
      }
      if (rb.kosong) { xml = xml.slice(0, rb.buka - 1) + '></row>' + xml.slice(rb.buka + 1); rb = cariBaris(xml, n, rb.a); }
      isi = xml.slice(rb.isiA, rb.isiB);
      perBaris[n].forEach(function (ref) {
        var tag = '<c r="' + ref + '"', i = isi.indexOf(tag);
        while (i >= 0 && !/[ >\/]/.test(isi.charAt(i + tag.length))) i = isi.indexOf(tag, i + 1);
        if (i >= 0) {
          var t = isi.indexOf('>', i), selesai;
          if (isi.charAt(t - 1) === '/') selesai = t + 1; else selesai = isi.indexOf('</c>', t) + 4;
          var s = (/ s="(\d+)"/.exec(isi.slice(i, t)) || [])[1];
          isi = isi.slice(0, i) + selXml(ref, s, nilai[ref]) + isi.slice(selesai);
        } else { // sisipkan pada urutan kolom
          var k = kolNo(pecahRef(ref).kol), re2 = /<c r="([A-Z]+)\d+"/g, m2, pos = isi.length;
          while ((m2 = re2.exec(isi))) { if (kolNo(m2[1]) > k) { pos = m2.index; break; } }
          isi = isi.slice(0, pos) + selXml(ref, null, nilai[ref]) + isi.slice(pos);
        }
      });
      xml = xml.slice(0, rb.isiA) + isi + xml.slice(rb.isiB);
    });
    return xml;
  }
  /* Sembunyikan baris a..b (inklusif). */
  function sembunyikan(xml, a, b) {
    for (var n = b; n >= a; n--) {
      var rb = cariBaris(xml, n);
      if (!rb) { var o = {}; o['A' + n] = null; xml = tulisSel(xml, o); rb = cariBaris(xml, n); }
      var kepala = xml.slice(rb.a, rb.buka);
      if (/ hidden="/.test(kepala)) kepala = kepala.replace(/ hidden="[^"]*"/, ' hidden="1"'); else kepala += ' hidden="1"';
      xml = xml.slice(0, rb.a) + kepala + xml.slice(rb.buka);
    }
    return xml;
  }

  /* ================= harga satuan ================= */
  /* Daftar harga dasar dari template (RAB HSS 2024), bisa ditimpa versi HSS aktif dari server.
   * hss: { versi, item: [{nama, gol, sat, harga, ket}] } atau null. Hasil: { versi, baris: [{baris,nama,gol,sat,harga,skk2021,ket,baru}], peta, galat } */
  function susunHarga(hss) {
    siap();
    var K = M.hss, peta = {}, longgar = {}, baris = [], galat = [];
    K.item.forEach(function (r) {
      var o = { baris: r[0], no: r[1], nama: r[2], gol: r[3], sat: r[4], skk2021: r[5], harga: r[6], ket: r[7], dasar: r[6] };
      baris.push(o);
      var k = kunci(o.nama); if (!(k in peta)) peta[k] = o;
      var kl = kunciLonggar(o.nama); if (kl && !(kl in longgar)) longgar[kl] = o;
    });
    var versi = K.versiDasar;
    if (hss && hss.item && hss.item.length) {
      versi = hss.versi || versi;
      var kosong = K.barisKosong.slice();
      hss.item.forEach(function (it) {
        var k = kunciLonggar(it.nama); if (!k) return;
        var o = longgar[k];
        if (o) { if (it.harga !== '' && it.harga !== null && it.harga !== undefined) o.harga = Number(it.harga); if (it.gol) o.gol = it.gol; if (it.sat) o.sat = it.sat; if (it.ket !== undefined) o.ket = it.ket; o.diubah = true; return; }
        if (!kosong.length) { galat.push('Item baru "' + it.nama + '" tidak muat di sheet HARGA SATUAN (baris kosong habis).'); return; }
        o = { baris: kosong.shift(), no: '', nama: String(it.nama).trim(), gol: it.gol || '', sat: it.sat || '', skk2021: null, harga: Number(it.harga) || 0, ket: it.ket || '', baru: true };
        baris.push(o); longgar[k] = o; if (!(kunci(o.nama) in peta)) peta[kunci(o.nama)] = o;
      });
    }
    return { versi: versi, baris: baris, peta: peta, longgar: longgar, galat: galat };
  }
  // MATCH di Excel tidak membedakan huruf besar/kecil
  function kunci(n) { return String(n === null || n === undefined ? '' : n).toLowerCase(); }
  // pencocokan impor HSS: spasi di awal/akhir dan spasi ganda diabaikan (nama di template sering berakhiran spasi)
  function kunciLonggar(n) { return kunci(n).replace(/\s+/g, ' ').trim(); }

  /* ================= isian dari data survei ================= */
  /* doc: dokumen lokasi aplikasi; idn: isian menu RAB. Hasil: { isian:{'1F':{baris:q},'3F':{...}}, item, km, tanpaBaris:[] } */
  /* baris rekap "Upah Bongkar ..." (blok PEMBONGKARAN): nama -> {1F: baris, 3F: baris}, dibaca dari rumus RAB 'R1:x+R3:y' */
  var _bongkar = null;
  function barisBongkar() {
    if (_bongkar) return _bongkar;
    _bongkar = {};
    M.rab.baris.forEach(function (b) { var m = /^R1:(\d+)\+R3:(\d+)$/.exec(b[3]); if (m && /^Upah Bongkar/i.test(b[2])) _bongkar[kunci(b[2])] = { '1F': +m[1], '3F': +m[2] }; });
    return _bongkar;
  }
  /* isian.P = volume konstruksi pindahan (tiang sisip pengganti): hanya baris "Upah Pasang" di blok konstruksinya yang dihitung */
  function isianTotal(isian) {
    var t = { '1F': Object.assign({}, isian['1F']), '3F': Object.assign({}, isian['3F']) }, p = isian.P || {};
    ['1F', '3F'].forEach(function (l) { Object.keys(p[l] || {}).forEach(function (r) { t[l][r] = bulat((t[l][r] || 0) + p[l][r]); }); });
    return t;
  }
  function adaPindah(isian) { var p = isian && isian.P; return !!p && ['1F', '3F'].some(function (l) { return Object.keys(p[l] || {}).length > 0; }); }
  function siapkanIsian(doc, idn) {
    siap();
    idn = idn || {};
    var pr = P.petaRekap(doc), tanpaBaris = [];
    function kosong() { return { '1F': {}, '3F': {}, P: { '1F': {}, '3F': {} } }; }
    // isian: seluruh lokasi (dipakai Excel RAB); bagian: isian terpisah JTM / JTR / GARDU untuk rekap biaya per bagian
    var isian = kosong(), bagian = { JTM: kosong(), JTR: kosong(), GARDU: kosong() };
    function isi(target, lem, r, q, pindah) { var tuju = pindah ? target.P[lem] : target[lem]; tuju[r] = bulat((tuju[r] || 0) + q); }
    pr.item.forEach(function (it) {
      var bg = bagian[it.bagian] || bagian.JTM;
      if (it.seksi === 'BONGKAR') {
        var bb = barisBongkar()[kunci(it.nama)];
        if (!bb) { tanpaBaris.push(it); return; }
        isi(isian, it.lembar, bb[it.lembar], it.q); isi(bg, it.lembar, bb[it.lembar], it.q);
        return;
      }
      var lok = M.peta[it.lembar + '|' + it.seksi + '|' + it.nama];
      if (!lok) { tanpaBaris.push(it); return; }
      var lem = lok[0] === LEMBAR['3F'] ? '3F' : '1F';
      isi(isian, lem, lok[1], it.q, it.pindah); isi(bg, lem, lok[1], it.q, it.pindah);
    });
    var rit = Number(idn.transport_rit);
    if (rit > 0) isian['1F'][M.transport['1F']] = rit; // transportasi dibagi ke bagian sebanding biayanya (lihat hitungBagian)
    return { isian: isian, bagian: bagian, item: pr.item, km: pr.km, tanpaBaris: tanpaBaris };
  }
  function bulat(v) { return Math.round(v * 1e6) / 1e6; }

  /* ================= kalkulator (meniru rumus workbook) ================= */
  function nilaiRumus(t, isian, F) {
    var i = 0;
    function lihat() { return t.charAt(i); }
    function angka() { var m = /^[0-9.]+/.exec(t.slice(i)); i += m[0].length; return parseFloat(m[0]); }
    function faktor() {
      var c = lihat();
      if (c === '(') { i++; var v = jumlah(); i++; return v; }
      if (c === '-') { i++; return -faktor(); }
      if (c === '+') { i++; return faktor(); }
      if (t.substr(i, 9) === 'ROUNDDOWN') { i += 10; var a = jumlah(); i++; var d = jumlah(); i++; var p = Math.pow(10, d); return (a < 0 ? Math.ceil(a * p) : Math.floor(a * p + 1e-9)) / p; }
      // ROUND Excel: setengah dibulatkan menjauhi nol; dipakai untuk membuang galat pecahan sebelum ROUNDDOWN
      if (t.substr(i, 6) === 'ROUND(') { i += 6; var a2 = jumlah(); i++; var d2 = jumlah(); i++; var p2 = Math.pow(10, d2); return (a2 < 0 ? -1 : 1) * Math.round(Math.abs(a2) * p2) / p2; }
      if (c === 'R') { var m = /^R([13]):(\d+)/.exec(t.slice(i)); i += m[0].length; return Number((isian[m[1] + 'F'] || {})[m[2]]) || 0; }
      if (c === 'F') { var m2 = /^F:(\d+)/.exec(t.slice(i)); i += m2[0].length; return F(+m2[1]); }
      return angka();
    }
    function kali() { var v = faktor(); while (lihat() === '*' || lihat() === '/') { var o = t.charAt(i++), w = faktor(); v = o === '*' ? v * w : v / w; } return v; }
    function jumlah() { var v = kali(); while (lihat() === '+' || lihat() === '-') { var o = t.charAt(i++), w = kali(); v = o === '+' ? v + w : v - w; } return v; }
    if (/^[0-9.]+$/.test(t)) return parseFloat(t);
    return jumlah();
  }
  /* Hasil: { mdu, hdw, jasa, slo, jumlah, ppn, total, baris:[{r,nama,kode,vol,harga,gol,biaya}], tanpaHarga:[] } */
  function hitung(isian, harga) {
    siap();
    harga = harga || susunHarga(null);
    var R = M.rab, rumus = {}, memo = {}, memo2 = {}, tot = adaPindah(isian) ? isianTotal(isian) : isian;
    R.baris.forEach(function (b) { rumus[b[0]] = b; });
    function F(r) {
      if (r in memo) return memo[r];
      var b = rumus[r]; memo[r] = 0;
      return (memo[r] = b ? nilaiRumus(b[3], isian, F) : 0);
    }
    function F2(r) { // volume termasuk konstruksi pindahan
      if (tot === isian) return F(r);
      if (r in memo2) return memo2[r];
      var b = rumus[r]; memo2[r] = 0;
      return (memo2[r] = b ? nilaiRumus(b[3], tot, F2) : 0);
    }
    var h = { mdu: 0, hdw: 0, jasa: 0 }, rinci = [], tanpa = {}, kepala = '';
    var seg = { JTM: { mdu: 0, hdw: 0, jasa: 0 }, JTR: { mdu: 0, hdw: 0, jasa: 0 }, GARDU: { mdu: 0, hdw: 0, jasa: 0 } };
    function segOf(r) { for (var i = 0; i < R.segmen.length; i++) { var s = R.segmen[i]; if (r >= s[1] && r <= s[2]) return seg[s[0]]; } return null; }
    R.baris.forEach(function (b) {
      var vol = (b[1] !== '+' && /^Upah Pasang/i.test(b[2])) ? F2(b[0]) : F(b[0]);
      if (b[1] === '+') kepala = b[2];
      var o = harga.peta[kunci(b[2])];
      if (!vol) return;
      if (!o || o.harga === null || o.harga === undefined || o.harga === '') {
        if (b[1] !== '+') (tanpa[b[2]] = tanpa[b[2]] || []).push(kepala);
        if (b[1] !== '+') rinci.push({ r: b[0], nama: b[2], blok: kepala, vol: vol, harga: null, gol: '', biaya: 0 });
        return;
      }
      var biaya = vol * Number(o.harga), g = String(o.gol || '').toUpperCase();
      var sg = segOf(b[0]), kol = (g === 'MDU' || g === 'MDU-KD') ? 'mdu' : (g === 'HDW' ? 'hdw' : (g === 'JASA' ? 'jasa' : null));
      if (kol) { h[kol] += biaya; if (sg) sg[kol] += biaya; } else biaya = 0;
      if (b[1] !== '+') rinci.push({ r: b[0], nama: b[2], blok: kepala, vol: vol, harga: Number(o.harga), gol: g, biaya: biaya });
    });
    var slo = harga.peta[kunci('Sertifikasi Laik Operasi')], tarif = slo ? Number(slo.harga) || 0 : 0;
    var sebelum = h.mdu + h.hdw + h.jasa, nslo = tarif * sebelum;
    var jumlahTotal = sebelum + nslo, ppn = jumlahTotal * 0.11;
    var ss = segOf(R.slo); if (ss) ss.jasa += nslo; // baris SLO masuk ringkasan JTR di template
    return {
      seg: seg, mduSaja: h.mdu, hdwSaja: h.hdw, jasaSaja: h.jasa,
      mdu: h.mdu, hdw: h.hdw, jasa: h.jasa + nslo, slo: nslo, tarifSlo: tarif, jumlah: jumlahTotal, ppn: ppn, total: jumlahTotal + ppn,
      baris: rinci, tanpaHarga: Object.keys(tanpa).map(function (n) { return { nama: n, blok: tanpa[n].filter(function (v, i, a) { return a.indexOf(v) === i; }) }; })
    };
  }

  /* ================= pembuat berkas ================= */
  /* tpl: ArrayBuffer rab-induk.xlsx; data: { isian, idn, harga (hasil susunHarga) } -> Promise<Uint8Array> */
  function buatXlsx(tpl, data) {
    siap();
    var ent = bacaZip(tpl), idn = data.idn || {}, harga = data.harga || susunHarga(null), isian = data.isian;
    var ubah = {};
    var L = M.lembar;
    // --- HARGA SATUAN: kolom G (versi aktif), kepala versi di G5 dan pilihan di I6 ---
    var nilaiHs = { G5: harga.versi, I6: harga.versi };
    harga.baris.forEach(function (o) {
      // hanya harga yang berbeda dari template yang ditulis, rumus harga bawaan template tetap utuh
      var h = (o.harga === null || o.harga === undefined || o.harga === '') ? null : Number(o.harga);
      if (o.baru || h !== o.dasar) nilaiHs['G' + o.baris] = h;
      if (o.baru) { nilaiHs['C' + o.baris] = o.nama; nilaiHs['D' + o.baris] = o.gol; nilaiHs['E' + o.baris] = o.sat; nilaiHs['H' + o.baris] = o.ket || null; }
    });
    ubah[L['HARGA SATUAN']] = function (s) { return tulisSel(s, nilaiHs); };
    // --- DETAIL USULAN ---
    var km = data.km || {}, th = Number(idn.tahun) || new Date().getFullYear();
    var nilaiDu = {
      D4: idn.uid || 'JAWA TENGAH', D6: idn.program || 'Program Listrik Pedesaan', D8: idn.no_prk || '', B9: idn.prefix_prk || (th + '.DJTY.36.'),
      D20: idn.kegiatan || ('PEMBANGUNAN JARINGAN LISTRIK PEDESAAN TERSEBAR PROVINSI JAWA TENGAH TAHUN ' + th),
      D56: th, D57: idn.tgl_up3 || '', D58: idn.tgl_uid || '', D59: idn.sumber_dana || 'APBN', D60: th, D61: String(th),
      J42: bulat3((km.a3c_3f_n || 0) + (km.a3c_3f || 0)), J43: bulat3((km.a3c_1f_n || 0) + (km.a3c_1f || 0)),
      J44: Number(idn.jml_trafo) || null, J45: Number(idn.daya_trafo) || null, J46: bulat3((km.lvtc_1f || 0) + (km.lvtc_3f || 0)),
      J52: Number(idn.capel) || null, I55: harga.versi
    };
    ubah[L['DETAIL USULAN']] = function (s) { return tulisSel(s, nilaiDu); };
    // --- REKAP KONSTRUKSI: kolom INPUT DATA; baris tambahan kosong disembunyikan ---
    var pin = isian.P || {}, tot = adaPindah(isian) ? isianTotal(isian) : isian;
    ['1F', '3F'].forEach(function (lem) {
      var o = {}, isi = isian[lem] || {}, ip = pin[lem] || {}, it = tot[lem] || {};
      Object.keys(isi).forEach(function (r) { if (isi[r]) o['E' + r] = isi[r]; });
      // kolom H: volume konstruksi pindahan dari tiang eksisting (dihitung jasa pasangnya saja di lembar RAB)
      if (Object.keys(ip).length) { o.H5 = 'PINDAH (JASA SAJA)'; Object.keys(ip).forEach(function (r) { if (ip[r]) o['H' + r] = ip[r]; }); }
      ubah[L[LEMBAR[lem]]] = function (s) {
        s = tulisSel(s, o);
        (M.rekap[lem].tambahan || []).forEach(function (r) { if (!it[r]) s = sembunyikan(s, r, r); });
        return s;
      };
    });
    // --- RAB: sembunyikan blok tambahan bervolume nol; baris Upah Pasang ikut menghitung kolom PINDAH ---
    var F = hitungVolumeBlok(tot), rumusUpah = rumusUpahPindah(pin);
    ubah[L['RAB']] = function (s) {
      if (Object.keys(rumusUpah).length) s = tulisSel(s, rumusUpah);
      M.rab.blokTambahan.slice().reverse().forEach(function (b) { if (!F(b[0])) s = sembunyikan(s, b[0], b[1]); });
      return s;
    };
    return Promise.all(ent.map(function (en) {
      if (en.nama === 'docProps/core.xml') {
        return isiEntri(en).then(function (raw) {
          var s = dec.decode(raw), t = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          s = s.replace(/(<dcterms:modified[^>]*>)[^<]*/, '$1' + t);
          return entriBaru(en.nama, s);
        });
      }
      if (!ubah[en.nama]) return Promise.resolve(en);
      return isiEntri(en).then(function (raw) { return entriBaru(en.nama, ubah[en.nama](dec.decode(raw))); });
    })).then(tulisZip);
  }
  function bulat3(v) { v = Math.round(v * 1000) / 1000; return v || null; }
  /* rumus baru kolom F (volume) untuk baris "Upah Pasang" di blok konstruksi yang punya volume pindahan:
     F{upah} = (F{kepala} + 'REKAP ...'!H{baris}) * koefisien */
  function rumusUpahPindah(pin) {
    var o = {}, kepala = null, ref = null;
    if (!pin) return o;
    M.rab.baris.forEach(function (b) {
      if (b[1] === '+') {
        kepala = b[0]; ref = null;
        // kepala blok bisa merujuk satu atau dua lembar rekap, misal R1:140+R3:138
        var acu = [], re = /R([13]):(\d+)/g, m;
        while ((m = re.exec(String(b[3] || '')))) if (pin[m[1] + 'F'] && pin[m[1] + 'F'][m[2]]) acu.push("'" + LEMBAR[m[1] + 'F'] + "'!H" + m[2]);
        if (acu.length) ref = acu.join('+');
        return;
      }
      if (!ref || !/^Upah Pasang/i.test(b[2])) return;
      var k = /^F:(\d+)\*([0-9.]+)$/.exec(b[3]) || /^([0-9.]+)\*F:(\d+)$/.exec(b[3]);
      if (!k) return;
      var hdr = /^F:/.test(b[3]) ? k[1] : k[2], ko = /^F:/.test(b[3]) ? k[2] : k[1];
      if (+hdr !== kepala) return;
      o['F' + b[0]] = { f: '(F' + hdr + '+' + ref + ')*' + ko };
    });
    return o;
  }
  function hitungVolumeBlok(isian) {
    var rumus = {}, memo = {};
    M.rab.baris.forEach(function (b) { rumus[b[0]] = b; });
    return function F(r) { if (r in memo) return memo[r]; memo[r] = 0; var b = rumus[r]; return (memo[r] = b ? nilaiRumus(b[3], isian, F) : 0); };
  }

  /* ================= pembaca HSS dari Excel (untuk impor versi baru) ================= */
  /* Hasil: Promise<{ lembar, kolomHarga:[{kol, judul}], baris:[{nama, gol, sat, harga:{kol:v}, ket}] }> */
  function bacaHssExcel(buf) {
    var ent = bacaZip(buf), cari = function (n) { return ent.filter(function (e) { return e.nama === n; })[0]; };
    var wbE = cari('xl/workbook.xml'), relE = cari('xl/_rels/workbook.xml.rels'), ssE = cari('xl/sharedStrings.xml');
    if (!wbE || !relE) return Promise.reject(new Error('Berkas bukan Excel (.xlsx).'));
    return Promise.all([isiEntri(wbE), isiEntri(relE), ssE ? isiEntri(ssE) : Promise.resolve(null)]).then(function (a) {
      var wbx = dec.decode(a[0]), rel = dec.decode(a[1]), ss = a[2] ? dec.decode(a[2]) : '';
      var strs = [];
      (ss.match(/<si>[\s\S]*?<\/si>/g) || []).forEach(function (si) {
        strs.push((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(function (t) { return unx(t.replace(/<[^>]+>/g, '')); }).join(''));
      });
      var sheets = [], re = /<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"/g, m;
      while ((m = re.exec(wbx))) sheets.push({ nama: unx(m[1]), rid: m[2] });
      var pilih = sheets.filter(function (s) { return /harga\s*satuan|hss/i.test(s.nama); })[0] || sheets[0];
      if (!pilih) throw new Error('Tidak ada sheet di berkas.');
      var tg = new RegExp('<Relationship [^>]*Id="' + pilih.rid + '"[^>]*>').exec(rel) || [];
      var target = (/Target="([^"]+)"/.exec(tg[0] || '') || [])[1];
      if (!target) throw new Error('Sheet ' + pilih.nama + ' tidak ditemukan.');
      var path = target.charAt(0) === '/' ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      var se = cari(path);
      return isiEntri(se).then(function (raw) {
        var xml = dec.decode(raw), sel = {}, maxR = 0;
        var rc = /<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, k;
        while ((k = rc.exec(xml))) {
          var at = k[3] || '', isi = k[4] || '', t = (/ t="([^"]+)"/.exec(at) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(isi) || [])[1], val = null;
          if (t === 's') val = strs[+v]; else if (t === 'inlineStr') val = unx((/<t[^>]*>([\s\S]*?)<\/t>/.exec(isi) || [])[1] || ''); else if (t === 'str') val = v !== undefined ? unx(v) : null; else if (v !== undefined) val = Number(v);
          if (val === null || val === undefined || val === '') continue;
          (sel[+k[2]] = sel[+k[2]] || {})[k[1]] = val; maxR = Math.max(maxR, +k[2]);
        }
        // baris judul: yang memuat MATERIAL dan GOL
        var hdr = 0, kNama, kGol, kSat, kKet, kolHarga = [];
        for (var r = 1; r <= Math.min(maxR, 40) && !hdr; r++) {
          var row = sel[r] || {};
          Object.keys(row).forEach(function (c) {
            var s = String(row[c]).toUpperCase();
            if (/MATERIAL|URAIAN/.test(s) && !kNama) kNama = c;
            if (/^GOL/.test(s)) kGol = c;
            if (/^SAT/.test(s)) kSat = c;
            if (/^KET/.test(s)) kKet = c;
          });
          if (kNama && kGol) hdr = r; else { kNama = kGol = kSat = kKet = null; }
        }
        if (!hdr) throw new Error('Judul kolom (MATERIAL + SIZE, GOL, SAT) tidak ditemukan di sheet ' + pilih.nama + '.');
        Object.keys(sel[hdr]).forEach(function (c) {
          if ([kNama, kGol, kSat, kKet].indexOf(c) >= 0) return;
          var s = String(sel[hdr][c]);
          if (/NO\.?$|^NO\b|COLUMN/i.test(s)) return;
          kolHarga.push({ kol: c, judul: s.replace(/\s+/g, ' ').trim() });
        });
        kolHarga.sort(function (a, b) { return kolNo(a.kol) - kolNo(b.kol); });
        var baris = [];
        for (var r2 = hdr + 1; r2 <= maxR; r2++) {
          var w = sel[r2]; if (!w || typeof w[kNama] !== 'string' || !w[kNama].trim()) continue;
          var g = String(w[kGol] || '').trim().toUpperCase(); if (!g) continue;
          var hrg = {}; kolHarga.forEach(function (kh) { if (typeof w[kh.kol] === 'number') hrg[kh.kol] = w[kh.kol]; });
          baris.push({ nama: String(w[kNama]).trim(), gol: g, sat: String(w[kSat] || '').trim(), harga: hrg, ket: kKet ? String(w[kKet] || '') : '' });
        }
        return { lembar: pilih.nama, kolomHarga: kolHarga.filter(function (kh) { return baris.some(function (b) { return kh.kol in b.harga; }); }), baris: baris };
      });
    });
  }
  function unx(s) { return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&'); }

  /* Bandingkan daftar impor dengan harga yang berlaku: naik/turun/baru/tetap/hilang */
  function bandingkan(harga, impor) {
    var out = { naik: [], turun: [], baru: [], tetap: 0, hilang: [] }, ada = {};
    impor.forEach(function (it) {
      var k = kunciLonggar(it.nama); ada[k] = 1;
      var o = harga.longgar[k];
      if (!o) { out.baru.push(it); return; }
      var a = Number(o.harga) || 0, b = Number(it.harga) || 0;
      if (Math.abs(a - b) < 1e-9) out.tetap++; else (b > a ? out.naik : out.turun).push({ nama: it.nama, lama: a, baru: b, gol: o.gol });
    });
    harga.baris.forEach(function (o) { if (o.gol && !ada[kunciLonggar(o.nama)]) out.hilang.push(o.nama); });
    return out;
  }

  /* Isian DETAIL USULAN satu lokasi: simpanan server/perangkat (sv) dilengkapi nilai bawaan.
   * Dipakai sama persis di perangkat dan di server supaya nilai RAB di semua menu sama. */
  var SUMBER_DANA = ['APBN', 'APLN', 'PMN', 'ADB LOAN'];
  function identitas(doc, sv) {
    siap();
    sv = sv || {}; var l = doc.lokasi || {};
    var aktif = (doc.tiang || []).filter(function (t) { return !t.dihapus && t.status_aset !== 'EKSISTING'; });
    var trafo = aktif.filter(function (t) { return Number(t.trafo_kva) > 0; });
    var rumah = (doc.rumah || []).filter(function (x) { return !x.dihapus; });
    var capel = Number(l.capel_manual) > 0 ? Number(l.capel_manual) : rumah.filter(function (x) { return x.status === 'CALON'; }).length;
    var kosong = function (v) { return v === '' || v === null || v === undefined; };
    return {
      no_prk: sv.no_prk || '', tahun: Number(sv.tahun) || (P && P.tahunProgram ? P.tahunProgram(l) : 0) || Number(l.tahun_program) || new Date().getFullYear(), tgl_up3: sv.tgl_up3 || '', tgl_uid: sv.tgl_uid || '',
      sumber_dana: sv.sumber_dana || 'APBN', transport_rit: kosong(sv.transport_rit) ? 1 : Number(sv.transport_rit),
      capel: kosong(sv.capel) ? capel : Number(sv.capel), catatan: sv.catatan || '',
      jml_trafo: trafo.length, daya_trafo: trafo.reduce(function (s, t) { return s + (Number(t.trafo_kva) || 0); }, 0)
    };
  }
  /* Kebutuhan biaya untuk Rekap Lokasi / Rekap Material UP3 / dasbor, persis seperti ringkasan
   * "Biaya MDU ... Biaya Gardu" di bawah sheet RAB (template): semua angka TERMASUK PPN 11%.
   * Juga rincian RAB sebelum PPN (rab_*). */
  /*
   * Biaya per bagian JTM / JTR / GARDU menurut fungsi tiang (lihat RabPeta.bagianTiang): tiap bagian dihitung dengan mesin
   * yang sama dari isiannya sendiri. Selisih kecil dengan total lokasi (transportasi dan pembulatan yang tidak linear)
   * dibagi sebanding biaya tiap bagian, sehingga jumlah ketiga bagian selalu sama dengan total RAB. SLO tiap bagian =
   * tarif SLO x biaya bagian itu. Hasil per bagian: { mdu, hdw, jasa, sebelum, slo, jumlah, ppn, total } (rupiah, belum dibulatkan).
   */
  function hitungBagian(isi, harga, h) {
    siap();
    harga = harga || susunHarga(null); h = h || hitung(isi.isian, harga);
    var B = ['JTM', 'JTR', 'GARDU'], o = {}, jml = { mdu: 0, hdw: 0, jasa: 0 };
    B.forEach(function (k) { var x = hitung(isi.bagian[k], harga); o[k] = { mdu: x.mduSaja, hdw: x.hdwSaja, jasa: x.jasaSaja }; jml.mdu += x.mduSaja; jml.hdw += x.hdwSaja; jml.jasa += x.jasaSaja; });
    var target = { mdu: h.mduSaja, hdw: h.hdwSaja, jasa: h.jasaSaja }, residu = 0;
    ['mdu', 'hdw', 'jasa'].forEach(function (kol) {
      var sisa = target[kol] - jml[kol]; residu += sisa;
      if (Math.abs(sisa) < 1e-6) return;
      var dasar = B.reduce(function (a, k) { return a + o[k].mdu + o[k].hdw + o[k].jasa; }, 0);
      B.forEach(function (k) { var w = dasar > 0 ? (o[k].mdu + o[k].hdw + o[k].jasa) / dasar : (k === 'JTM' ? 1 : 0); o[k][kol] += sisa * w; });
    });
    B.forEach(function (k) {
      var x = o[k]; x.sebelum = x.mdu + x.hdw + x.jasa; x.slo = x.sebelum * h.tarifSlo; x.jumlah = x.sebelum + x.slo; x.ppn = x.jumlah * 0.11; x.total = x.jumlah + x.ppn;
    });
    o.residu = residu;
    return o;
  }
  function biayaRekap(doc, sv, harga) {
    siap();
    harga = harga || susunHarga(null);
    var idn = identitas(doc, sv), isi = siapkanIsian(doc, idn), h = hitung(isi.isian, harga), p = 1.11, bg = hitungBagian(isi, harga, h);
    var bulat = Math.round, J = bg.JTM, T = bg.JTR, G = bg.GARDU;
    var o = {
      b_mdu: bulat(h.mduSaja * p),
      b_jtm: bulat((J.hdw + J.jasa) * p),
      b_jtr: bulat((T.hdw + T.jasa) * p),
      b_gardu: bulat((G.hdw + G.jasa) * p),
      b_slo: bulat(h.slo * p),
      b_slo_jtm: bulat(J.slo * p), b_slo_jtr: bulat(T.slo * p), b_slo_gardu: bulat(G.slo * p),
      // biaya fisik per bagian: material + hardware + jasa + SLO bagian itu, termasuk PPN 11%
      biaya_jtm: bulat(J.total), biaya_jtr: bulat(T.total), biaya_gardu: bulat(G.total),
      b_total: bulat(h.total),
      b_hdw: bulat(h.hdw * p), b_jasa: bulat(h.jasa * p), slo_persen: h.tarifSlo * 100,
      // rincian sebelum PPN per bagian, tanpa SLO (laporan menambahkan SLO dan PPN sendiri)
      seg: { JTM: [J.mdu, J.hdw, J.jasa].map(bulat), JTR: [T.mdu, T.hdw, T.jasa].map(bulat), GARDU: [G.mdu, G.hdw, G.jasa].map(bulat) },
      // format DJK: RAB per bagian sebelum PPN tanpa SLO, SLO per bagian
      rab_jtm: bulat(J.sebelum), rab_jtr: bulat(T.sebelum), rab_gardu: bulat(G.sebelum),
      rab_slo_jtm: bulat(J.slo), rab_slo_jtr: bulat(T.slo), rab_slo_gardu: bulat(G.slo),
      rab_mdu: bulat(h.mdu), rab_hdw: bulat(h.hdw), rab_jasa: bulat(h.jasa), rab_slo: bulat(h.slo), rab_jumlah: bulat(h.jumlah), rab_ppn: bulat(h.ppn), rab_total: bulat(h.total),
      rab_tanpa_harga: h.tanpaHarga.length, hss_versi: harga.versi || M.hss.versiDasar, termasuk_ppn: true
    };
    return o;
  }

  /* Blok tambahan (komposisi Standar PRK, kuning di RAB) yang terpakai: [{nama, vol}] */
  function blokTambahanTerpakai(isian) {
    siap();
    var F = hitungVolumeBlok(adaPindah(isian) ? isianTotal(isian) : isian), nama = {};
    M.rab.baris.forEach(function (b) { nama[b[0]] = b[2]; });
    return M.rab.blokTambahan.filter(function (b) { return F(b[0]) > 0; }).map(function (b) { return { nama: nama[b[0]], vol: F(b[0]) }; });
  }

  var api = {
    identitas: identitas, biayaRekap: biayaRekap, hitungBagian: hitungBagian, SUMBER_DANA: SUMBER_DANA, blokTambahanTerpakai: blokTambahanTerpakai, susunHarga: susunHarga, siapkanIsian: siapkanIsian, hitung: hitung, buatXlsx: buatXlsx,
    bacaHssExcel: bacaHssExcel, bandingkan: bandingkan, zip: { baca: bacaZip, isi: isiEntri, entri: entriBaru, tulis: tulisZip }, _uji: { tulisSel: tulisSel, sembunyikan: sembunyikan, bacaZip: bacaZip, nilaiRumus: nilaiRumus }
  };
  Object.defineProperty(api, 'model', { enumerable: true, get: function () { siap(); return M; } });
  return api;
});
