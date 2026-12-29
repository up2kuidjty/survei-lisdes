/*
 * djk.js — Rekap data DJK (format "RAB GAMBAR REVIEW DJK APBN").
 * Satu baris per lokasi; biaya dipisah JTM, JTR, Gardu dan SLO per bagian.
 * Template djk-induk.xlsx hanya berisi kepala kolom dan gaya sel dari berkas DJK; data ditulis di perangkat.
 * Berjalan di browser (window.RekapDjk) dan di Node untuk pengujian.
 */
(function (root, factory) {
  var api = factory(function () { return typeof RabExcel !== 'undefined' ? RabExcel : (typeof require === 'function' ? require('./rab.js') : null); });
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RekapDjk = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (cariRab) {
  'use strict';
  /* [kolom Excel, judul, kunci/fungsi, jenis, gaya sel template] jenis: t teks, n angka, k koordinat, rp rupiah, f rumus */
  function nomor(v) { if (v === '' || v === null || v === undefined) return ''; var n = Number(v); return isFinite(n) ? n : ''; }
  function angkaTahap(v) { var m = /(\d+)/.exec(String(v || '')); return m ? Number(m[1]) : (v || ''); }
  function namaLokasi(r) { return [r.kabupaten || '', ' / ', r.desa || '', ' - ', r.dusun || r.nama || ''].join('').replace(/^ \/ | - $/g, ''); }
  var KOLOM = [
    ['B', 'NO', function (r, i) { return i + 1; }, 'n', 15],
    ['C', 'KODE TAHAP', 'kode_tahap', 't', 16],
    ['D', 'UID / UIW', function () { return 'UID JATENG'; }, 't', 16],
    ['E', 'UP2K', function () { return 'JATENG'; }, 't', 16],
    ['F', 'PROVINSI', function (r) { return r.provinsi || 'Jawa Tengah'; }, 't', 16],
    ['G', 'KABUPATEN', 'kabupaten', 't', 16],
    ['H', 'KECAMATAN', 'kecamatan', 't', 16],
    ['I', 'DESA', 'desa', 't', 16],
    ['J', 'DUSUN', function (r) { return r.dusun || r.nama || ''; }, 't', 16],
    ['K', 'NAMA LOKASI', namaLokasi, 't', 16],
    ['L', 'KODE DESA', 'kode_desa', 't', 16],
    ['M', 'Lat', function (r) { return nomor(r.lat); }, 'k', 17],
    ['N', 'Long', function (r) { return nomor(r.lon); }, 'k', 18],
    ['O', 'Tahap', function (r) { return angkaTahap(r.tahap); }, 'n', 19],
    ['P', 'KIT (kWp)', function () { return ''; }, 'n', 20],
    ['Q', 'JTM (kms)', function (r) { return nomor(r.jtm_kms); }, 'd3', 21],
    ['R', 'JTR (kms)', function (r) { return nomor(r.jtr_kms); }, 'd3', 21],
    ['S', 'Gardu (kVA)', function (r) { return nomor(r.gardu_kva); }, 'n', 22],
    ['T', 'Capel', function (r) { return nomor(r.capel); }, 'n', 23],
    ['U', 'Biaya KIT', function () { return ''; }, 'rp', 20],
    ['V', 'Biaya Fisik JTM', 'biaya_jtm', 'rp', 23],
    ['W', 'Biaya Fisik JTR', 'biaya_jtr', 'rp', 23],
    ['X', 'Biaya Fisik GD', 'biaya_gardu', 'rp', 23],
    ['Y', 'Total Biaya Fisik', function (r, i, n) { return { f: 'SUM(V' + n + ':X' + n + ')', v: tot(r, ['biaya_jtm', 'biaya_jtr', 'biaya_gardu']) }; }, 'rp', 23],
    ['Z', 'LINK GAMBAR', 'link_gambar', 't', 24],
    ['AA', 'LINK RAB', 'link_rab', 't', 25],
    ['AB', 'RAB JTM', 'rab_jtm', 'rp', 27],
    ['AC', 'RAB JTR', 'rab_jtr', 'rp', 28],
    ['AD', 'RAB GARDU', 'rab_gardu', 'rp', 28],
    ['AE', 'RAB SLO', 'rab_slo', 'rp', 26],
    ['AF', 'TOTAL RAB', function (r, i, n) { return { f: 'SUM(AB' + n + ':AE' + n + ')', v: tot(r, ['rab_jtm', 'rab_jtr', 'rab_gardu', 'rab_slo']) }; }, 'rp', 26],
    ['AG', 'SLO JTM', 'rab_slo_jtm', 'rp', 26],
    ['AH', 'SLO JTR', 'rab_slo_jtr', 'rp', 26],
    ['AI', 'SLO GARDU', 'rab_slo_gardu', 'rp', 26]
  ];
  function tot(r, ks) { return ks.reduce(function (s, k) { return s + (Number(r[k]) || 0); }, 0); }
  /* nilai satu sel untuk baris lokasi r (indeks i, baris Excel n) */
  function nilai(k, r, i, n) {
    var v = typeof k[2] === 'function' ? k[2](r, i, n) : r[k[2]];
    if (v && typeof v === 'object') return v;
    if (k[3] === 'rp' && v !== '' && v !== null && v !== undefined) return Math.round(Number(v) || 0);
    return v === null || v === undefined ? '' : v;
  }
  /* baris tampilan: [{kolom, judul, nilai}] tanpa rumus */
  function susun(rows) {
    return rows.map(function (r, i) {
      var o = {}; KOLOM.forEach(function (k) { var v = nilai(k, r, i, i + 3); o[k[0]] = v && typeof v === 'object' ? v.v : v; }); return o;
    });
  }
  function x(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function sel(ref, s, v) {
    if (v && typeof v === 'object') return '<c r="' + ref + '" s="' + s + '"><f>' + x(v.f) + '</f><v>' + (Number(v.v) || 0) + '</v></c>';
    if (v === '' || v === null || v === undefined) return '<c r="' + ref + '" s="' + s + '"/>';
    if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>';
    return '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + x(v) + '</t></is></c>';
  }
  function xmlBaris(rows) {
    var out = [];
    rows.forEach(function (r, i) {
      var n = i + 3, c = ['<c r="A' + n + '" s="2"/>'];
      KOLOM.forEach(function (k) { c.push(sel(k[0] + n, k[4], nilai(k, r, i, n))); });
      out.push('<row r="' + n + '" spans="1:35" ht="15">' + c.join('') + '</row>');
    });
    if (rows.length) { // baris jumlah
      var n = rows.length + 3, a = 3, b = n - 1, c = ['<c r="A' + n + '" s="2"/>'];
      var jml = { Q: 1, R: 1, S: 1, T: 1, V: 1, W: 1, X: 1, Y: 1, AB: 1, AC: 1, AD: 1, AE: 1, AF: 1, AG: 1, AH: 1, AI: 1 };
      KOLOM.forEach(function (k) {
        var v = '';
        if (k[0] === 'K') v = 'JUMLAH ' + rows.length + ' LOKASI';
        else if (jml[k[0]]) {
          var s = 0; susun(rows).forEach(function (o) { s += Number(o[k[0]]) || 0; });
          v = { f: 'SUBTOTAL(9,' + k[0] + a + ':' + k[0] + b + ')', v: Math.round(s * 1000) / 1000 };
        }
        c.push(sel(k[0] + n, k[0] === 'K' ? 25 : (k[3] === 'rp' ? 27 : k[4]), v));
      });
      out.push('<row r="' + n + '" spans="1:35" ht="18" customHeight="1">' + c.join('') + '</row>');
    }
    return out.join('');
  }
  /* tpl: ArrayBuffer djk-induk.xlsx; rows: baris rekap lokasi -> Promise<Uint8Array> */
  function buatXlsx(tpl, rows) {
    var Z = cariRab().zip, ent = Z.baca(tpl), dec = new TextDecoder();
    var akhir = rows.length + 2;
    return Promise.all(ent.map(function (en) {
      if (en.nama !== 'xl/worksheets/sheet1.xml' && en.nama !== 'docProps/core.xml') return en;
      return Z.isi(en).then(function (raw) {
        var s = dec.decode(raw);
        if (en.nama === 'docProps/core.xml') {
          var t = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
          return Z.entri(en.nama, s.replace(/(<dcterms:modified[^>]*>)[^<]*/, '$1' + t).replace(/(<dcterms:created[^>]*>)[^<]*/, '$1' + t));
        }
        s = s.replace('</sheetData>', xmlBaris(rows) + '</sheetData>')
          .replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:AI' + (akhir + (rows.length ? 1 : 0)) + '"/>')
          .replace(/<autoFilter ref="[^"]*"\/>/, '<autoFilter ref="A2:AI' + Math.max(akhir, 2) + '"/>');
        return Z.entri(en.nama, s);
      });
    })).then(function (hasil) {
      // rentang filter di workbook ikut panjang data
      var wb = hasil.filter(function (e) { return e.nama === 'xl/workbook.xml'; })[0];
      return Z.isi(wb).then(function (raw) {
        var s = dec.decode(raw).replace(/\$A\$2:\$AI\$\d+/, '$A$2:$AI$' + Math.max(akhir, 2));
        return Z.entri(wb.nama, s);
      }).then(function (baru) { return Z.tulis(hasil.map(function (e) { return e.nama === baru.nama ? baru : e; })); });
    });
  }
  return { KOLOM: KOLOM, susun: susun, namaLokasi: namaLokasi, buatXlsx: buatXlsx, _xmlBaris: xmlBaris };
});
