/*
 * rab-peta.js — menerjemahkan hasil survei satu lokasi menjadi isian kolom INPUT DATA
 * sheet REKAP KONSTRUKSI 1 FASE / 3 FASE format RAB UP2K Jateng (acuan: RAB 341 Batang Gombong 1).
 * Dipakai di browser (window.RabPeta) dan di Apps Script / Node (module.exports).
 */
(function (root, factory) {
  // Rules dicari saat dipakai (urutan file di Apps Script tidak dijamin)
  var api = factory(function () { return (typeof Rules !== 'undefined') ? Rules : (typeof require === 'function' ? require('./rules.js') : null); });
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RabPeta = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (cariRules) {
  'use strict';
  var R = null;
  function siap() { if (!R) R = cariRules(); }

  var TIANG = { '9-200': 'Tiang Beton 9M-200 daN+E', '12-200': 'Tiang Beton 12M-200 daN+E', '12-350': 'Tiang Beton 12M-350 daN+E', '14-350': 'Tiang Beton 14M-350 daN+E' };
  // kode aplikasi yang namanya berbeda di template rekap
  var ALIAS = { 'CM2-12A': 'CM2-12.A', 'SM2-12A': 'SM2-12.A', 'SA6-N': 'SA-N', 'CJ6-X': 'CJ6X', 'SJ6-X': 'SJ6X' };

  // baris "Upah Bongkar" di template (blok PEMBONGKARAN KONSTRUKSI); konstruksi JTM tidak punya baris upah bongkar
  var UPAH_BONGKAR = { 'CJ5-T': 'Upah Bongkar Konst. JTR J5-T', 'CJ6-T': 'Upah Bongkar Konst. JTR J6-T', 'CJ7-T': 'Upah Bongkar Konst. JTR J7-T',
    'MJ6-T': 'Upah Bongkar Konst. JTR MJ6-T', 'CE1-2': 'Upah Bongkar Acc.Jar E1-2', 'F1-2': 'Upah Bongkar Acc.Jar F1-2' };
  function infoTiang(t, idx) {
    siap();
    var adj = (idx.adj[t.id] || []).map(function (x) { return x.g.jenis; });
    var J = R.JENIS;
    return {
      jtm: adj.some(function (j) { return J[j] && J[j].jtm; }),
      jtr: adj.some(function (j) { return J[j] && J[j].jtr; }),
      jtm3: adj.some(function (j) { return j === 'JTM3' || j === 'UB3'; }),
      jtr3: adj.some(function (j) { return j === 'JTR3' || j === 'UB3'; }),
      trafo: Number(t.trafo_kva) > 0
    };
  }

  /* tempat satu item konstruksi di rekap: { lembar: '1F'|'3F', seksi, nama } */
  function tempat(k, why, ti, t) {
    var fasa3Jtm = ti.jtm3, fasa3Jtr = ti.jtr3;
    var m = /^([CS])(\d+)-(\d+)$/.exec(k);
    if (m) { // tiang
      var nm = TIANG[m[2] + '-' + m[3]];
      return { lembar: (fasa3Jtm || fasa3Jtr) ? '3F' : '1F', seksi: 'TIANG', nama: nm || ('Tiang ' + (m[1] === 'S' ? 'Besi ' : 'Beton ') + m[2] + 'M-' + m[3] + ' daN'), tambahan: !nm };
    }
    var nama = ALIAS[k] || k;
    if (/^(CA|SA)/.test(k)) return { lembar: '1F', seksi: 'JTM', nama: nama };
    if (/^(CC|SC)/.test(k)) return { lembar: '3F', seksi: 'JTM', nama: nama };
    if (/^(CB|SB)\d/.test(k)) return { lembar: '3F', seksi: 'JTM', nama: nama };
    if (/^(CJ|SJ|MJ)/.test(k)) return { lembar: fasa3Jtr ? '3F' : '1F', seksi: 'JTR', nama: nama };
    if (/^G1\d\d/.test(k)) {
      var kva = Number(t.trafo_kva) || 50;
      if (k === 'G107') return { lembar: '1F', seksi: 'GARDU', nama: 'Trafo 1 Fase 50 KVA Dengan Srandang (G107)', kva: kva };
      return { lembar: '1F', seksi: 'GARDU', nama: kva === 50 ? 'Trafo 1 Fase CSP 50 KVA (G105, G106, G136)' : 'Trafo 1 Fase CSP ' + kva + ' KVA (' + k + ')', kva: kva };
    }
    if (/^G312-A\/50$/.test(k)) return { lembar: '3F', seksi: 'GARDU', nama: 'Trafo 3 Fasa 50 KVA 1 Tiang (G312-A)' };
    if (/^G31/.test(k)) { var p = k.split('/'); return { lembar: '3F', seksi: 'GARDU', nama: 'Trafo 3 Fasa ' + p[1] + ' KVA ' + (/G313/.test(p[0]) ? '2 Tiang (G313)' : '1 Tiang (G312-A)') }; }
    if (k === 'M8-A1') return { lembar: '3F', seksi: 'GARDU', nama: 'LVCB 2 Jurusan Untuk 1 Tiang (M8-A1)' };
    if (k === 'M8-A2') return { lembar: '3F', seksi: 'GARDU', nama: 'LVCB 2 Jurusan Untuk 2 Tiang (M8-A2)' };
    var lem = (fasa3Jtm || (!ti.jtm && fasa3Jtr)) ? '3F' : '1F';
    if (/^(CM|SM)2-11M?$/.test(k)) {
      if (/trafo/i.test(why || '')) return { lembar: ti.jtm3 ? '3F' : '1F', seksi: 'GARDU', nama: nama };
      if (/FCO|arrester/i.test(why || '')) return { lembar: lem, seksi: 'JTM', nama: nama };
      return { lembar: lem, seksi: ti.jtr ? 'JTR' : 'JTM', nama: nama };
    }
    if (/^(CM|SM)5-/.test(k)) return { lembar: lem, seksi: 'JTM', nama: nama };
    // paket schoor, CM2-12, CE/SE lain, F1-2: ikut JTM bila tiang memikul JTM, selain itu JTR
    return { lembar: lem, seksi: ti.jtm ? 'JTM' : 'JTR', nama: nama };
  }

  /* hasil: { item: [{lembar, seksi, nama, kode, q}], penghantar: {...km}, ringkas } */
  function petaRekap(doc) {
    siap();
    var idx = R.indeks(doc), item = {}, kodeTanpaHarga = [];
    function tambah(tp, kode, q, pindah) {
      var kunci = tp.lembar + '|' + tp.seksi + '|' + tp.nama + (pindah ? '|P' : '');
      if (!item[kunci]) item[kunci] = { lembar: tp.lembar, seksi: tp.seksi, nama: tp.nama, kode: kode, q: 0, tambahan: !!tp.tambahan, kva: tp.kva, pindah: !!pindah };
      item[kunci].q += q;
    }
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id], ti = infoTiang(t, idx), lemT = (ti.jtm3 || ti.jtr3) ? '3F' : '1F';
      (t.kons || []).forEach(function (x) {
        var q = Number(x.q) || 0; if (!q || !x.k) return;
        if (x.k === 'CCO 70/70') { tambah({ lembar: ti.jtm3 ? '3F' : '1F', seksi: 'PENGHANTAR', nama: 'Compresion Conector G type 70 mm² / 70 mm²' }, x.k, q); return; }
        var bt = /^BT-(\d+)M$/.exec(x.k);
        if (bt) { // bongkar tiang eksisting yang diganti tiang sisip
          var tg = Number(bt[1]) <= 7 ? '7M-100' : (Number(bt[1]) <= 9 ? '9M-200' : '11M-200');
          tambah({ lembar: lemT, seksi: 'BONGKAR', nama: 'Upah Bongkar Tiang Beton ' + tg + ' daN+E' }, x.k, q); return;
        }
        tambah(tempat(x.k, x.why, ti, t), x.k, q, x.pindah);
        if (x.pindah) { // pindahan: upah bongkar dari tiang lama bila template punya barisnya
          var nb = UPAH_BONGKAR[x.k.replace(/^S/, 'C')];
          if (nb) tambah({ lembar: lemT, seksi: 'BONGKAR', nama: nb }, x.k, q);
        }
      });
    });
    // penghantar baru (gawang eksisting tidak dihitung), km
    var km = { a3c_1f_n: 0, a3c_1f: 0, a3c_3f_n: 0, a3c_3f: 0, lvtc_1f: 0, lvtc_3f: 0 };
    (doc.gawang || []).forEach(function (g) {
      if (g.dihapus || g.status_aset === 'EKSISTING' || !idx.tiang[g.dari] || !idx.tiang[g.ke]) return;
      var L = R.panjangPakai(g) / 1000;
      switch (g.jenis) {
        case 'JTM1': km.a3c_1f_n += L; break;            // fasa + netral A3C
        case 'UB1': km.a3c_1f += L; km.lvtc_1f += L; break; // netral bersama LVTC
        case 'JTM3': km.a3c_3f_n += L; break;
        case 'UB3': km.a3c_3f += L; km.lvtc_3f += L; break;
        case 'JTR1': km.lvtc_1f += L; break;
        case 'JTR3': km.lvtc_3f += L; break;
      }
    });
    Object.keys(km).forEach(function (k) { km[k] = Math.round(km[k] * 1000) / 1000; });
    var P = {
      '1F': [['A3C 1x70 + 1x70 mm', km.a3c_1f_n], ['A3C 1x70 mm', km.a3c_1f], ['LVTC 2x70 + N70 mm', km.lvtc_1f]],
      '3F': [['A3C 3x70 + 1x70 mm', km.a3c_3f_n], ['A3C 3x70 mm', km.a3c_3f], ['LVTC 3x70 + N70 mm', km.lvtc_3f]]
    };
    Object.keys(P).forEach(function (lem) { P[lem].forEach(function (p) { if (p[1] > 0) tambah({ lembar: lem, seksi: 'PENGHANTAR', nama: p[0] }, '', p[1]); }); });
    return { item: Object.keys(item).map(function (k) { return item[k]; }), km: km };
  }

  function tahunProgram(l) { siap(); return R && R.tahunProgram ? R.tahunProgram(l) : 0; }
  return { petaRekap: petaRekap, tempat: tempat, infoTiang: infoTiang, tahunProgram: tahunProgram };
});
