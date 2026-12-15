/*
 * xlsx-lembar.js — mengubah lembar gambar SVG menjadi berkas Excel (.xlsx) yang bisa diedit.
 * Setiap garis, simbol, kotak konstruksi, dan tulisan menjadi objek gambar Excel (shape) asli,
 * jadi bisa digeser, diubah teksnya, atau dihapus di Excel. Satu lembar gambar = satu sheet,
 * ditambah sheet Material, Tiang, dan Rumah berisi angka sebagai sel biasa.
 * Tanpa pustaka luar: XML OOXML disusun langsung lalu dibungkus zip (metode simpan).
 */
var ExcelLembar = (function () {
  'use strict';
  var EMU = 9525;               // 1 satuan SVG = 1 piksel layar = 9525 EMU
  var KOL = 64, BAR = 20;       // lebar kolom 64 px, tinggi baris 20 px (15 pt)
  var NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  function x(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function warna(v) {
    if (!v || v === 'none' || v === 'transparent') return null;
    v = String(v).trim().toLowerCase();
    if (v === 'white') return 'FFFFFF';
    if (v === 'black') return '000000';
    var m = v.match(/^#([0-9a-f]{3})$/);
    if (m) return m[1].split('').map(function (c) { return c + c; }).join('').toUpperCase();
    m = v.match(/^#([0-9a-f]{6})$/);
    return m ? m[1].toUpperCase() : null;
  }
  function E(v) { return Math.round(v * EMU); }
  function num(el, a, d) { var v = parseFloat(el.getAttribute(a)); return isNaN(v) ? d : v; }

  /* ---------- kisi kolom/baris ----------
   * Kisi baku 64 x 20 px, tetapi batas tabel (Bongkar Pasang, Keterangan Tambahan) dijadikan batas kolom/baris
   * supaya tabel itu bisa ditulis sebagai sel Excel biasa tepat di posisinya pada gambar. */
  var KISI = null;
  function susunBatas(wajib, ujung, langkah, minimal) {
    var w = wajib.map(Math.round).filter(function (v) { return v > 0 && v < ujung; }).sort(function (a, b) { return a - b; });
    w = w.filter(function (v, i) { return i === 0 || v - w[i - 1] >= 1; });
    var out = [0], i = 0;
    while (out[out.length - 1] < ujung) {
      var akhir = out[out.length - 1], berikut = i < w.length ? w[i] : ujung;
      if (berikut <= akhir) { i++; continue; }
      var dalamTabel = w.length && akhir >= w[0] && berikut <= w[w.length - 1] && berikut - akhir <= langkah * 4; // di dalam tabel: jangan dipecah
      if (berikut - akhir <= langkah || dalamTabel) { out.push(berikut); i++; continue; }
      var cand = akhir + langkah;
      out.push(berikut - cand < minimal ? Math.round((akhir + berikut) / 2) : cand);
    }
    return out;
  }
  function kisiBaku() { return { kol: susunBatas([], 1400, KOL, 12), bar: susunBatas([], 990, BAR, 6) }; }
  function sel(px, batas) {
    var i = 0;
    while (i < batas.length - 2 && px >= batas[i + 1]) i++;
    if (px < 0) px = 0;
    return { i: i, off: E(Math.max(0, px - batas[i])) };
  }
  function jangkar(x0, y0, w, h, isi) {
    w = Math.max(w, 0.01); h = Math.max(h, 0.01);
    var K = KISI || kisiBaku();
    var c1 = sel(x0, K.kol), r1 = sel(y0, K.bar), c2 = sel(x0 + w, K.kol), r2 = sel(y0 + h, K.bar);
    return '<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>' + c1.i + '</xdr:col><xdr:colOff>' + c1.off + '</xdr:colOff><xdr:row>' + r1.i + '</xdr:row><xdr:rowOff>' + r1.off + '</xdr:rowOff></xdr:from>' +
      '<xdr:to><xdr:col>' + c2.i + '</xdr:col><xdr:colOff>' + c2.off + '</xdr:colOff><xdr:row>' + r2.i + '</xdr:row><xdr:rowOff>' + r2.off + '</xdr:rowOff></xdr:to>' + isi + '<xdr:clientData/></xdr:twoCellAnchor>';
  }
  function xfrm(x0, y0, w, h, flip) {
    return '<a:xfrm' + (flip || '') + '><a:off x="' + E(x0) + '" y="' + E(y0) + '"/><a:ext cx="' + E(Math.max(w, 0)) + '" cy="' + E(Math.max(h, 0)) + '"/></a:xfrm>';
  }
  function isian(f) { return f ? '<a:solidFill><a:srgbClr val="' + f + '"/></a:solidFill>' : '<a:noFill/>'; }
  function garis(s, sw, putus) {
    if (!s) return '<a:ln><a:noFill/></a:ln>';
    return '<a:ln w="' + E(sw) + '"><a:solidFill><a:srgbClr val="' + s + '"/></a:solidFill>' + (putus ? '<a:prstDash val="dash"/>' : '') + '</a:ln>';
  }

  /* ---------- penyusun objek ---------- */
  function Gambar() { this.id = 1; this.isi = []; this.media = []; this.sel = []; }
  Gambar.prototype.j = function (x0, y0, w, h, isi) { KISI = this.kisi; return jangkar(x0, y0, w, h, isi); };
  Gambar.prototype.nv = function (nama, tx) { this.id++; return '<xdr:nvSpPr><xdr:cNvPr id="' + this.id + '" name="' + x(nama) + ' ' + this.id + '"/><xdr:cNvSpPr' + (tx ? ' txBox="1"' : '') + '/></xdr:nvSpPr>'; };
  Gambar.prototype.bentuk = function (prst, x0, y0, w, h, fill, stroke, sw, putus, teks) {
    this.isi.push(this.j(x0, y0, w, h, '<xdr:sp macro="" textlink="">' + this.nv(prst === 'ellipse' ? 'Lingkaran' : 'Kotak', !!teks) +
      '<xdr:spPr>' + xfrm(x0, y0, w, h) + '<a:prstGeom prst="' + prst + '"><a:avLst/></a:prstGeom>' + isian(fill) + garis(stroke, sw, putus) + '</xdr:spPr>' + (teks || '') + '</xdr:sp>'));
  };
  Gambar.prototype.garis = function (x1, y1, x2, y2, stroke, sw, putus) {
    var flip = ((x2 - x1) >= 0) === ((y2 - y1) >= 0) ? '' : ' flipV="1"';
    var x0 = Math.min(x1, x2), y0 = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    this.id++;
    this.isi.push(this.j(x0, y0, w, h, '<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="' + this.id + '" name="Garis ' + this.id + '"/><xdr:cNvCxnSpPr/></xdr:nvCxnSpPr>' +
      '<xdr:spPr>' + xfrm(x0, y0, w, h, flip) + '<a:prstGeom prst="line"><a:avLst/></a:prstGeom>' + garis(stroke, sw, putus) + '</xdr:spPr></xdr:cxnSp>'));
  };
  Gambar.prototype.jalur = function (sub, fill, stroke, sw) { // sub: [[{x,y},...,tutup], ...]
    var xs = [], ys = [];
    sub.forEach(function (p) { p.titik.forEach(function (q) { xs.push(q.x); ys.push(q.y); }); });
    if (!xs.length) return;
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), w = Math.max(Math.max.apply(null, xs) - x0, 0.1), h = Math.max(Math.max.apply(null, ys) - y0, 0.1);
    var W = E(w), H = E(h), d = '';
    sub.forEach(function (p) {
      p.titik.forEach(function (q, i) { d += (i ? '<a:lnTo>' : '<a:moveTo>') + '<a:pt x="' + E(q.x - x0) + '" y="' + E(q.y - y0) + '"/>' + (i ? '</a:lnTo>' : '</a:moveTo>'); });
      if (p.tutup) d += '<a:close/>';
    });
    this.isi.push(this.j(x0, y0, w, h, '<xdr:sp macro="" textlink="">' + this.nv('Bentuk') + '<xdr:spPr>' + xfrm(x0, y0, w, h) +
      '<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="' + W + '" h="' + H + '">' + d + '</a:path></a:pathLst></a:custGeom>' +
      isian(fill) + garis(stroke, sw) + '</xdr:spPr></xdr:sp>'));
  };
  function lari(teks, o) {
    return '<a:r><a:rPr lang="id-ID" sz="' + Math.max(100, Math.round(o.size * 75)) + '" b="' + (o.bold ? 1 : 0) + '" i="' + (o.italic ? 1 : 0) + '" dirty="0">' + isian(o.fill || '000000') +
      '<a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>' + x(teks) + '</a:t></a:r>';
  }
  function badanTeks(paragraf, opsi) {
    return '<xdr:txBody><a:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="none" lIns="' + E(opsi.kiri || 0) + '" tIns="' + E(opsi.atas || 0) + '" rIns="0" bIns="0" anchor="t" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>' +
      paragraf.map(function (p) {
        return '<a:p><a:pPr algn="' + (p.algn || 'l') + '">' + (opsi.spasi ? '<a:lnSpc><a:spcPts val="' + Math.round(opsi.spasi * 75) + '"/></a:lnSpc>' : '') + '</a:pPr>' + lari(p.teks, p) + '</a:p>';
      }).join('') + '</xdr:txBody>';
  }
  Gambar.prototype.teks = function (el) {
    var s = el.textContent, size = num(el, 'font-size', 10);
    if (!s || !s.trim()) return;
    var anchor = el.getAttribute('text-anchor') || 'start', bx = num(el, 'x', 0), by = num(el, 'y', 0);
    var w = s.length * size * 0.62 + 6, h = size * 1.3, x0 = anchor === 'middle' ? bx - w / 2 : (anchor === 'end' ? bx - w : bx);
    var o = { teks: s, size: size, bold: el.getAttribute('font-weight') === '700', italic: el.getAttribute('font-style') === 'italic', fill: warna(el.getAttribute('fill')) || '000000', algn: { start: 'l', middle: 'ctr', end: 'r' }[anchor] };
    this.id++;
    this.isi.push(this.j(x0, by - size * 1.02, w, h, '<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="' + this.id + '" name="Teks ' + this.id + '"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr>' +
      '<xdr:spPr>' + xfrm(x0, by - size * 1.02, w, h) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></xdr:spPr>' + badanTeks([o], {}) + '</xdr:sp>'));
  };
  Gambar.prototype.kotakKonstruksi = function (g) { // kotak + beberapa baris teks menjadi satu kotak teks Excel
    var rc = g.querySelector('rect'), tx = [].slice.call(g.querySelectorAll('text'));
    if (!rc) return;
    var x0 = num(rc, 'x', 0), y0 = num(rc, 'y', 0), w = num(rc, 'width', 10), h = num(rc, 'height', 10);
    var size = tx.length ? num(tx[0], 'font-size', 10) : 10, spasi = tx.length > 1 ? num(tx[1], 'y', 0) - num(tx[0], 'y', 0) : size * 1.2;
    var atas = tx.length ? Math.max(0, num(tx[0], 'y', 0) - y0 - spasi * 0.8) : 2;
    var par = tx.map(function (t) { return { teks: t.textContent, size: size, fill: warna(t.getAttribute('fill')) || '000000' }; });
    this.bentuk('rect', x0, y0, w + 4, h + 3, warna(rc.getAttribute('fill')), warna(rc.getAttribute('stroke')), num(rc, 'stroke-width', 1), false, badanTeks(par, { kiri: tx.length ? num(tx[0], 'x', 0) - x0 : 4, atas: atas, spasi: spasi }));
  };
  Gambar.prototype.citra = function (url, x0, y0, w, h, nama) {
    var m = String(url).match(/^data:image\/(png|jpe?g);base64,(.*)$/);
    if (!m) return;
    var ext = m[1] === 'png' ? 'png' : 'jpeg', rid = 'rId' + (this.media.length + 1);
    this.media.push({ rid: rid, ext: ext, data: m[2] });
    this.id++;
    this.isi.push(this.j(x0, y0, w, h, '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="' + this.id + '" name="' + x(nama) + '"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>' +
      '<xdr:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr>' + xfrm(x0, y0, w, h) + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>'));
  };
  Gambar.prototype.xml = function () {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '">' + this.isi.join('') + '</xdr:wsDr>';
  };

  /* ---------- SVG -> objek ---------- */
  function uraiJalur(d) {
    var tok = String(d).match(/[MmLlHhVvZz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [], i = 0, cx = 0, cy = 0, perintah = 'M', sub = [], cur = null;
    function angka() { return parseFloat(tok[i++]); }
    while (i < tok.length) {
      if (/[A-Za-z]/.test(tok[i])) perintah = tok[i++];
      var rel = perintah === perintah.toLowerCase(), P = perintah.toUpperCase();
      if (P === 'Z') { if (cur) { cur.tutup = true; cx = cur.titik[0].x; cy = cur.titik[0].y; } cur = null; continue; }
      if (P === 'M') { var mx = angka(), my = angka(); cx = rel ? cx + mx : mx; cy = rel ? cy + my : my; cur = { titik: [{ x: cx, y: cy }], tutup: false }; sub.push(cur); perintah = rel ? 'l' : 'L'; continue; }
      if (P === 'L') { var lx = angka(), ly = angka(); cx = rel ? cx + lx : lx; cy = rel ? cy + ly : ly; }
      else if (P === 'H') { var hx = angka(); cx = rel ? cx + hx : hx; }
      else if (P === 'V') { var vy = angka(); cy = rel ? cy + vy : vy; }
      else { i++; continue; }
      if (!cur) { cur = { titik: [{ x: cx, y: cy }], tutup: false }; sub.push(cur); } else cur.titik.push({ x: cx, y: cy });
    }
    return sub;
  }
  function ukurCitra(url) {
    return new Promise(function (ok) {
      if (typeof Image === 'undefined') return ok(null);
      var im = new Image(); im.onload = function () { ok({ w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { ok(null); }; im.src = url;
    });
  }
  function dariSvg(svgStr) {
    var dom = new DOMParser().parseFromString(svgStr, 'image/svg+xml'), gb = new Gambar(), tunda = [];
    var akar = dom.documentElement, LEBAR = num(akar, 'width', 0) || (akar.getAttribute('viewBox') || '0 0 1400 990').split(/\s+/).map(Number)[2];
    // tabel sel lebih dulu: batasnya menentukan kisi kolom/baris sheet
    [].slice.call(akar.querySelectorAll('g[data-sel]')).forEach(function (g) {
      try { var d = JSON.parse(g.getAttribute('data-sel')); d.sel.forEach(function (c) { gb.sel.push(c); }); } catch (e) { /* abaikan tabel rusak */ }
    });
    var bx = [], by = [];
    gb.sel.forEach(function (c) { bx.push(c.x0, c.x1); by.push(c.y0, c.y1); });
    gb.kisi = { kol: susunBatas(bx, 1400, KOL, 12), bar: susunBatas(by, 990, BAR, 6) };
    function jalan(el) {
      [].slice.call(el.children).forEach(function (c) {
        var tag = c.tagName.replace(/^.*:/, '').toLowerCase();
        if (tag === 'clippath' || tag === 'defs' || tag === 'title') return;
        if (tag === 'g' && c.getAttribute('data-sel')) return; // sudah menjadi sel
        if (tag === 'g' && c.getAttribute('data-kotak')) return gb.kotakKonstruksi(c);
        if (tag === 'g' || tag === 'a') return jalan(c);
        var fill = c.getAttribute('fill'), stroke = warna(c.getAttribute('stroke')), sw = num(c, 'stroke-width', 1), putus = !!c.getAttribute('stroke-dasharray');
        if (tag === 'rect') {
          var w = num(c, 'width', 0), h = num(c, 'height', 0);
          if (fill === 'transparent' && !stroke) return;
          if (!stroke && w >= LEBAR) return; // latar putih halaman
          gb.bentuk(c.getAttribute('rx') ? 'roundRect' : 'rect', num(c, 'x', 0), num(c, 'y', 0), w, h, warna(fill || '#000'), stroke, sw, putus);
        } else if (tag === 'circle') {
          var rr = num(c, 'r', 1);
          gb.bentuk('ellipse', num(c, 'cx', 0) - rr, num(c, 'cy', 0) - rr, 2 * rr, 2 * rr, warna(fill || '#000'), stroke, sw, putus);
        } else if (tag === 'ellipse') {
          var rx = num(c, 'rx', 1), ry = num(c, 'ry', 1);
          gb.bentuk('ellipse', num(c, 'cx', 0) - rx, num(c, 'cy', 0) - ry, 2 * rx, 2 * ry, warna(fill || '#000'), stroke, sw, putus);
        } else if (tag === 'line') {
          gb.garis(num(c, 'x1', 0), num(c, 'y1', 0), num(c, 'x2', 0), num(c, 'y2', 0), stroke || '000000', sw, putus);
        } else if (tag === 'path') {
          gb.jalur(uraiJalur(c.getAttribute('d')), warna(fill || '#000'), stroke, sw);
        } else if (tag === 'text') {
          gb.teks(c);
        } else if (tag === 'image') {
          var url = c.getAttribute('href') || c.getAttribute('xlink:href'), ix = num(c, 'x', 0), iy = num(c, 'y', 0), iw = num(c, 'width', 0), ih = num(c, 'height', 0);
          var tempat = gb.isi.length; gb.isi.push(''); // simpan urutan tumpukan, ukuran asli dihitung belakangan
          tunda.push(ukurCitra(url).then(function (uk) {
            var w = iw, h = ih, x0 = ix, y0 = iy;
            if (uk && uk.w && uk.h && c.getAttribute('preserveAspectRatio') !== 'none') { // meniru "meet": pas di dalam kotak, di tengah
              var s = Math.min(iw / uk.w, ih / uk.h); w = uk.w * s; h = uk.h * s; x0 = ix + (iw - w) / 2; y0 = iy + (ih - h) / 2;
            }
            var simpan = gb.isi; gb.isi = [];
            gb.citra(url, x0, y0, w, h, c.getAttribute('data-logo') ? 'Logo PLN' : 'Foto tiang');
            simpan[tempat] = gb.isi[0] || ''; gb.isi = simpan;
          }));
        }
      });
    }
    jalan(akar);
    return Promise.all(tunda).then(function () { return gb; });
  }

  /* ---------- sheet data sebagai sel ---------- */
  function namaKol(i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetData(baris, lebar) {
    var rows = baris.map(function (r, ri) {
      if (!r) return '';
      return '<row r="' + (ri + 1) + '">' + r.c.map(function (v, ci) {
        if (v === null || v === undefined || v === '') return '';
        var ref = namaKol(ci) + (ri + 1), st = r.s ? ' s="' + r.s + '"' : '';
        return typeof v === 'number' && isFinite(v) ? '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>' : '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS_R + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>' +
      lebar.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + rows + '</sheetData>' +
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait"/></worksheet>';
  }
  /* gaya sel tabel gambar: nama sama dengan GAYA_SEL di lembar.js */
  var SPEK_GAYA = {
    judul: { sz: 7.5, b: 1 },
    kp: { sz: 7, b: 1, c: 'E4002B', bd: 'FF5A5A', al: 'center' }, kn: { sz: 7, c: 'E4002B', bd: 'FF8A8A' }, ks: { sz: 7, c: 'E4002B', bd: 'FF8A8A' }, kq: { sz: 7, c: 'E4002B', bd: 'FF8A8A', al: 'right' },
    cat: { sz: 6.5, i: 1, c: '5B6B78' },
    tl: { sz: 7 }, tlb: { sz: 7, b: 1 }, te: { sz: 7, al: 'center' }, tv: { sz: 7, al: 'right' }, tvb: { sz: 7, b: 1, al: 'right' }, tu: { sz: 7 }, tub: { sz: 7, b: 1 },
    tk: { sz: 7, al: 'right', fmt: 164 }, tku: { sz: 7 },
    nav: { sz: 7, b: 1, c: 'FFFFFF', fill: '203864', bd: '203864' }, navc: { sz: 7, b: 1, c: 'FFFFFF', fill: '203864', bd: '203864', al: 'center' },
    navj: { sz: 9, b: 1, c: 'FFFFFF', fill: '203864', bd: '203864', al: 'center' },
    kh: { sz: 6.5, b: 1, al: 'center', bd: '9FB0C0' }, gk: { sz: 6, al: 'center', bd: 'C9D3DA' }, gu: { sz: 6, bd: 'C9D3DA' },
    lbl: { sz: 7, b: 1, al: 'center', fill: 'DCE6F1', bd: '13202B' }, nm: { sz: 6.5, al: 'center', bd: '13202B', wrap: 1 }, kos: { sz: 6.5, al: 'center', bd: '13202B' },
    jl: { sz: 6, b: 1, bd: '13202B' }, jv: { sz: 6, al: 'center', bd: '13202B' },
    jp: { sz: 7, b: 1, al: 'center' }, jpt: { sz: 7, b: 1, al: 'center', wrap: 1 }
  };
  var GAYA_GB = {}, GAYA_GAMBAR = (function () {
    var fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>', '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>'],
      fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/><bgColor indexed="64"/></patternFill></fill>'],
      borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'],
      xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>', '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'];
    function id(arr, v) { var i = arr.indexOf(v); if (i < 0) { arr.push(v); i = arr.length - 1; } return i; }
    Object.keys(SPEK_GAYA).forEach(function (k) {
      var g = SPEK_GAYA[k];
      var f = id(fonts, '<font>' + (g.b ? '<b/>' : '') + (g.i ? '<i/>' : '') + '<sz val="' + g.sz + '"/><color rgb="FF' + (g.c || '13202B') + '"/><name val="Arial"/><family val="2"/></font>');
      var fl = g.fill ? id(fills, '<fill><patternFill patternType="solid"><fgColor rgb="FF' + g.fill + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
      var c = g.bd ? '<color rgb="FF' + g.bd + '"/>' : '';
      var bd = g.bd ? id(borders, '<border><left style="thin">' + c + '</left><right style="thin">' + c + '</right><top style="thin">' + c + '</top><bottom style="thin">' + c + '</bottom><diagonal/></border>') : 0;
      GAYA_GB[k] = id(xfs, '<xf numFmtId="' + (g.fmt || 0) + '" fontId="' + f + '" fillId="' + fl + '" borderId="' + bd + '" xfId="0" applyFont="1"' + (fl ? ' applyFill="1"' : '') + (bd ? ' applyBorder="1"' : '') + (g.fmt ? ' applyNumberFormat="1"' : '') +
        ' applyAlignment="1"><alignment horizontal="' + (g.al || 'left') + '" vertical="center"' + (g.wrap ? ' wrapText="1"' : '') + '/></xf>');
    });
    return '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.000"/></numFmts><fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') +
      '</fills><borders count="' + borders.length + '">' + borders.join('') + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>';
  })();
  function sheetGambar(n, gb) {
    var K = gb.kisi || kisiBaku(), kolom = K.kol.length - 1, baris = K.bar.length - 1;
    function idx(batas, v) { var r = Math.round(v), best = 0; for (var i = 0; i < batas.length; i++) if (Math.abs(batas[i] - r) < Math.abs(batas[best] - r)) best = i; return best; }
    var isi = {}, gabung = [], ref = {};
    gb.sel.forEach(function (c) {
      c._c0 = idx(K.kol, c.x0); c._c1 = Math.max(c._c0, idx(K.kol, c.x1) - 1);
      c._r0 = idx(K.bar, c.y0); c._r1 = Math.max(c._r0, idx(K.bar, c.y1) - 1);
      if (c.id) ref[c.id] = namaKol(c._c0) + (c._r0 + 1);
    });
    gb.sel.forEach(function (c) {
      var st = GAYA_GB[c.g] || 0, sa = st ? ' s="' + st + '"' : '';
      for (var rr = c._r0; rr <= c._r1; rr++) for (var cc = c._c0; cc <= c._c1; cc++) {
        var r0 = namaKol(cc) + (rr + 1), v = rr === c._r0 && cc === c._c0 ? c.v : null, xml;
        if (v !== null && c.f) {
          var f = String(c.f).replace(/\{(\w+)\}/g, function (m, k) { return ref[k] || '0'; });
          xml = '<c r="' + r0 + '"' + sa + '><f>' + x(f) + '</f>' + (typeof v === 'number' && isFinite(v) ? '<v>' + v + '</v>' : '') + '</c>';
        } else if (v === null || v === undefined || v === '') xml = st ? '<c r="' + r0 + '"' + sa + '/>' : '';
        else if (typeof v === 'number' && isFinite(v)) xml = '<c r="' + r0 + '"' + sa + '><v>' + v + '</v></c>';
        else xml = '<c r="' + r0 + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
        if (xml) (isi[rr] = isi[rr] || {})[cc] = xml;
      }
      if (c._c1 > c._c0 || c._r1 > c._r0) gabung.push(namaKol(c._c0) + (c._r0 + 1) + ':' + namaKol(c._c1) + (c._r1 + 1));
    });
    var rows = '';
    for (var r = 0; r < baris; r++) {
      var h = K.bar[r + 1] - K.bar[r], sel2 = isi[r] || {};
      rows += '<row r="' + (r + 1) + '" ht="' + (h * 0.75) + '" customHeight="1">' + Object.keys(sel2).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return sel2[k]; }).join('') + '</row>';
    }
    var cols = '';
    for (var c2 = 0; c2 < kolom; c2++) cols += '<col min="' + (c2 + 1) + '" max="' + (c2 + 1) + '" width="' + ((K.kol[c2 + 1] - K.kol[c2]) / 7).toFixed(6) + '" customWidth="1"/>';
    return { xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS_R + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:' + namaKol(kolom - 1) + baris + '"/>' +
      '<sheetViews><sheetView showGridLines="0" zoomScale="80" zoomScaleNormal="80" workbookViewId="0"' + (n === 0 ? ' tabSelected="1"' : '') + '/></sheetViews><sheetFormatPr defaultRowHeight="15" customHeight="1"/>' +
      '<cols>' + cols + '</cols><sheetData>' + rows + '</sheetData>' +
      (gabung.length ? '<mergeCells count="' + gabung.length + '">' + gabung.map(function (g) { return '<mergeCell ref="' + g + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.2" right="0.2" top="0.2" bottom="0.2" header="0" footer="0"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/><drawing r:id="rId1"/></worksheet>',
      area: '$A$1:$' + namaKol(kolom - 1) + '$' + baris };
  }

  /* ---------- zip (metode simpan, tanpa kompresi) ---------- */
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function b64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function zip(berkas) {
    var bag = [], pusat = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    berkas.forEach(function (f) {
      var nama = utf8(f.nama), data = typeof f.data === 'string' ? utf8(f.data) : f.data, c = crc32(data);
      var lok = new Uint8Array([].concat([0x50, 0x4b, 3, 4], u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(data.length), u32(data.length), u16(nama.length), u16(0)));
      bag.push(lok, nama, data);
      pusat.push(new Uint8Array([].concat([0x50, 0x4b, 1, 2], u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(data.length), u32(data.length), u16(nama.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nama);
      off += lok.length + nama.length + data.length;
    });
    var ukPusat = pusat.reduce(function (s, b) { return s + b.length; }, 0);
    var akhir = new Uint8Array([].concat([0x50, 0x4b, 5, 6], u16(0), u16(0), u16(berkas.length), u16(berkas.length), u32(ukPusat), u32(off), u16(0)));
    return new Blob(bag.concat(pusat, [akhir]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  /* ---------- isi sheet data ---------- */
  function fmtKons(tg) { return (tg.kons || []).map(function (k) { return k.q + ' ' + k.k; }).join(', '); }
  function dataSheets(o) {
    var nama = (o.doc && o.doc.lokasi && o.doc.lokasi.nama) || '', out = [];
    var mat = [{ c: ['Rekap Material ' + nama], s: 1 }, { c: ['No', 'Kode', 'Material', 'Satuan', 'Jumlah'], s: 2 }];
    (o.rekap ? o.rekap.daftar : []).forEach(function (it, i) { mat.push({ c: [i + 1, it.k, it.n, it.s, Number(it.q)] }); });
    mat.push(null, { c: ['Keterangan Tambahan'], s: 1 });
    (o.keterangan ? o.keterangan.baris : []).forEach(function (b) { mat.push({ c: [b[0], '', b[1] === null ? '' : Number(b[1]), b[2] || '', b[3] === undefined ? '' : Number(b[3]), b[4] || ''], s: /^Total|^Subtotal|^Trafo/.test(b[0]) ? 1 : 0 }); });
    out.push({ nama: 'Material', xml: sheetData(mat, [6, 18, 44, 9, 11, 8]) });
    if (o.doc && typeof Rules !== 'undefined') {
      var idx = Rules.indeks(o.doc), ts = Object.keys(idx.tiang).map(function (k) { return idx.tiang[k]; });
      var tb = [{ c: ['Data Tiang ' + nama], s: 1 }, { c: ['No', 'Status', 'Material', 'Kode tiang', 'Lintang', 'Bujur', 'Akurasi (m)', 'Trafo (kVA)', 'Konstruksi'], s: 2 }];
      ts.forEach(function (tg) { tb.push({ c: [tg.no, tg.status_aset, tg.material, tg.kode_tiang || tg.kode_efektif || '', Number(tg.lat), Number(tg.lon), tg.akurasi ? Number(tg.akurasi) : '', tg.trafo_kva ? Number(tg.trafo_kva) : '', fmtKons(tg)] }); });
      out.push({ nama: 'Tiang', xml: sheetData(tb, [7, 11, 10, 11, 12, 12, 10, 10, 60]) });
      var rm = (o.doc.rumah || []).filter(function (r) { return !r.dihapus; });
      if (rm.length) {
        var st = { CALON: 'Calon pelanggan', BELUM: 'Belum berlistrik', SUDAH: 'Sudah berlistrik' };
        var rb = [{ c: ['Rumah Tangga ' + nama], s: 1 }, { c: ['No', 'Nama kepala keluarga', 'Alamat', 'Status', 'Daya (VA)', 'Jiwa', 'Lintang', 'Bujur', 'Catatan'], s: 2 }];
        rm.forEach(function (r) { rb.push({ c: [r.no, r.nama, r.alamat, st[r.status] || r.status, r.daya_va ? Number(r.daya_va) : '', r.jiwa ? Number(r.jiwa) : '', Number(r.lat), Number(r.lon), r.catatan] }); });
        out.push({ nama: 'Rumah', xml: sheetData(rb, [7, 26, 18, 16, 10, 7, 12, 12, 30]) });
      }
    }
    return out;
  }

  /* ---------- buku kerja ---------- */
  function buat(daftarSvg, o) {
    o = o || {};
    return Promise.all([].concat(daftarSvg).map(dariSvg)).then(function (gambar) {
      var f = [], sheets = [], ct = [], nm = [];
      gambar.forEach(function (gb, i) {
        var n = i + 1, sg = sheetGambar(i, gb);
        sheets.push({ nama: gambar.length > 1 ? 'Gambar ' + n : 'Gambar', xml: sg.xml, gambar: n, area: sg.area });
        f.push({ nama: 'xl/drawings/drawing' + n + '.xml', data: gb.xml() });
        ct.push('<Override PartName="/xl/drawings/drawing' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>');
        f.push({ nama: 'xl/drawings/_rels/drawing' + n + '.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          gb.media.map(function (m, k) {
            var file = 'image' + n + '_' + (k + 1) + '.' + m.ext;
            f.push({ nama: 'xl/media/' + file, data: b64(m.data) });
            return '<Relationship Id="' + m.rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + file + '"/>';
          }).join('') + '</Relationships>' });
      });
      dataSheets(o).forEach(function (s) { sheets.push(s); });
      sheets.forEach(function (s, i) {
        var n = i + 1;
        f.push({ nama: 'xl/worksheets/sheet' + n + '.xml', data: s.xml });
        ct.push('<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
        if (s.gambar) {
          f.push({ nama: 'xl/worksheets/_rels/sheet' + n + '.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing' + s.gambar + '.xml"/></Relationships>' });
          nm.push('<definedName name="_xlnm.Print_Area" localSheetId="' + i + '">\'' + s.nama + '\'!' + s.area + '</definedName>');
        }
      });
      f.unshift({ nama: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' + ct.join('') + '</Types>' });
      f.push({ nama: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' });
      f.push({ nama: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + x('As-Built Drawing ' + ((o.doc && o.doc.lokasi && o.doc.lokasi.nama) || '')) + '</dc:title><dc:creator>Survei Lisdes UP2K Jateng</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</dcterms:created></cp:coreProperties>' });
      f.push({ nama: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS_R + '"><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + x(s.nama) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' + (nm.length ? '<definedNames>' + nm.join('') + '</definedNames>' : '') + '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>' });
      f.push({ nama: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
      f.push({ nama: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + GAYA_GAMBAR + '</styleSheet>' });
      return zip(f);
    });
  }

  /* ---------- tabel bergaya (Rekap Lokasi, Rekap Material UP3) ----------
   * sheet: { nama, baris: [[sel, ...], ...], gabung: ['A1:C1', ...], lebar: [..], beku: {kol, bar} }
   * sel: nilai biasa, atau { v: nilai, s: gaya }. Gaya: 0 biasa, 1 judul, 2 kepala, 3 teks, 4 bulat, 5 desimal 3,
   * 6 rupiah, 7 total teks, 8 total bulat, 9 total desimal 3, 10 koordinat */
  var GAYA_XML = '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.000"/><numFmt numFmtId="165" formatCode="0.000000"/></numFmts>' +
    '<fonts count="3"><font><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="10"/><name val="Arial"/><family val="2"/></font><font><b/><sz val="13"/><name val="Arial"/><family val="2"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF9AA7B2"/></left><right style="thin"><color rgb="FF9AA7B2"/></right><top style="thin"><color rgb="FF9AA7B2"/></top><bottom style="thin"><color rgb="FF9AA7B2"/></bottom><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>' +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>';
  function sheetTabel(sh) {
    var rows = sh.baris.map(function (r, ri) {
      if (!r) return '';
      return '<row r="' + (ri + 1) + '"' + (sh.tinggi && sh.tinggi[ri] ? ' ht="' + sh.tinggi[ri] + '" customHeight="1"' : '') + '>' + r.map(function (c, ci) {
        var v = c && typeof c === 'object' ? c.v : c, st = c && typeof c === 'object' ? c.s || 0 : 0, ref = namaKol(ci) + (ri + 1), sa = st ? ' s="' + st + '"' : '';
        if (v === null || v === undefined || v === '') return st ? '<c r="' + ref + '"' + sa + '/>' : '';
        return typeof v === 'number' && isFinite(v) ? '<c r="' + ref + '"' + sa + '><v>' + v + '</v></c>' : '<c r="' + ref + '"' + sa + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var b = sh.beku || {}, pane = '';
    if (b.kol || b.bar) pane = '<pane' + (b.kol ? ' xSplit="' + b.kol + '"' : '') + (b.bar ? ' ySplit="' + b.bar + '"' : '') + ' topLeftCell="' + namaKol(b.kol || 0) + ((b.bar || 0) + 1) + '" activePane="bottomRight" state="frozen"/>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS_R + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView zoomScale="90" workbookViewId="0">' + pane + '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="13.5"/><cols>' +
      (sh.lebar || []).map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + rows + '</sheetData>' +
      ((sh.gabung || []).length ? '<mergeCells count="' + sh.gabung.length + '">' + sh.gabung.map(function (g) { return '<mergeCell ref="' + g + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  function tabel(sheets, judul) {
    var f = [], ct = [];
    sheets.forEach(function (s, i) {
      f.push({ nama: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetTabel(s) });
      ct.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    });
    f.unshift({ nama: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' + ct.join('') + '</Types>' });
    f.push({ nama: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' });
    f.push({ nama: 'docProps/core.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + x(judul || 'Rekap Lokasi') + '</dc:title><dc:creator>Survei Lisdes UP2K Jateng</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + '</dcterms:created></cp:coreProperties>' });
    f.push({ nama: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + NS_R + '"><bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
      sheets.map(function (s, i) { return '<sheet name="' + x(s.nama) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' });
    f.push({ nama: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' });
    f.push({ nama: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + GAYA_XML + '</styleSheet>' });
    return zip(f);
  }

  return { buat: buat, tabel: tabel, namaKol: namaKol, _uraiJalur: uraiJalur };
})();
if (typeof module !== 'undefined') module.exports = ExcelLembar;
