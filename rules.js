/*
 * rules.js — logika bersama PWA dan Apps Script (salin apa adanya ke Rules.gs).
 * Geometri gawang, saran konstruksi (acuan Buku Saku Lisdes), rekap Bongkar Pasang,
 * Keterangan Tambahan (rumus as-built UP2K Jateng), validasi, RAB indikatif, GeoJSON.
 * Tidak memakai API browser maupun Apps Script, supaya hasil di ponsel dan server sama.
 */
var Rules = (function () {
  'use strict';

  var JENIS = {
    JTM1: { nama: 'JTM 1 fasa', jtm: true, jtr: false },
    JTM3: { nama: 'JTM 3 fasa', jtm: true, jtr: false },
    JTR1: { nama: 'JTR 1 fasa (LVTC)', jtm: false, jtr: true },
    JTR3: { nama: 'JTR 3 fasa (LVTC)', jtm: false, jtr: true },
    UB1: { nama: 'JTM 1F + JTR (UB)', jtm: true, jtr: true },
    UB3: { nama: 'JTM 3F + JTR (UB)', jtm: true, jtr: true }
  };
  var SPLIT = ['CM2-12', 'CM2-12A', 'CE1-2', 'F1-2', 'CM2-11M', 'CM2-11'];

  /* ---------- geometri ---------- */
  var RAD = Math.PI / 180;
  function jarak(a, b) {
    var R = 6371008.8, dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function arah(a, b) {
    var y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
    var x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
      Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  /* sudut belok di tiang p antara tetangga a dan b: 0 = lurus */
  function sudutBelok(p, a, b) {
    var d = Math.abs(arah(p, a) - arah(p, b));
    if (d > 180) d = 360 - d;
    return Math.round((180 - d) * 10) / 10;
  }
  function panjangPakai(g) {
    var u = Number(g.panjang_ukur);
    if (u > 0) return u;
    return Math.round(Number(g.panjang_gps) || 0);
  }

  /* ---------- topologi ---------- */
  function indeks(data) {
    var tiang = {}, adj = {};
    (data.tiang || []).forEach(function (t) { if (!t.dihapus) { tiang[t.id] = t; adj[t.id] = []; } });
    (data.gawang || []).forEach(function (g) {
      if (g.dihapus || !tiang[g.dari] || !tiang[g.ke]) return;
      adj[g.dari].push({ g: g, lain: tiang[g.ke] });
      adj[g.ke].push({ g: g, lain: tiang[g.dari] });
    });
    return { tiang: tiang, adj: adj };
  }

  /* analisis satu sirkuit (JTM atau JTR) di satu tiang */
  function sirkuit(p, daftar) {
    var n = daftar.length;
    if (n === 0) return null;
    if (n === 1) return { d: 1, sudut: null };
    if (n === 2) return { d: 2, sudut: sudutBelok(p, daftar[0].lain, daftar[1].lain) };
    // n >= 3: jalur utama = pasangan paling lurus
    var best = 999;
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var s = sudutBelok(p, daftar[i].lain, daftar[j].lain);
      if (s < best) best = s;
    }
    return { d: n, sudut: best };
  }

  function analisisTiang(t, idx) {
    var a = idx.adj[t.id] || [];
    var jtm = a.filter(function (x) { return JENIS[x.g.jenis] && JENIS[x.g.jenis].jtm; });
    var jtr = a.filter(function (x) { return JENIS[x.g.jenis] && JENIS[x.g.jenis].jtr; });
    var ub = a.some(function (x) { return x.g.jenis === 'UB1' || x.g.jenis === 'UB3'; });
    var fasa3 = a.some(function (x) { return x.g.jenis === 'JTM3' || x.g.jenis === 'UB3'; });
    return {
      jtm: sirkuit(t, jtm), jtr: sirkuit(t, jtr), ub: ub, fasa3: fasa3,
      grup: jtm.length ? 'JTM' : (jtr.length ? 'JTR' : '-'),
      derajat: a.length
    };
  }

  /* ---------- saran konstruksi (Buku Saku Lisdes) ---------- */
  function pre(kode, besi) { return besi ? kode.replace(/^C/, 'S') : kode; }

  function kodeJTM(sudut, varian) {
    // varian: '' netral di tiang, "'" tanpa netral (UB), 'N' netral di atas
    if (varian === 'N') {
      if (sudut <= 10) return ['CA1-N', 'lurus 0 sampai 10°', 12];
      if (sudut <= 20) return ['CA-IPN', 'belok 10 sampai 20°', 13];
      if (sudut <= 30) return ['CA2-N', 'belok 20 sampai 30°', 15];
      if (sudut <= 60) return ['A3-N', 'belok 30 sampai 60°', 17];
      if (sudut <= 90) return ['A4-N', 'belok 60 sampai 90°', 19];
      return ['A6-N', 'di atas 90°, double dead end', 25];
    }
    var k, w, h;
    if (sudut <= 10) { k = 'CA1'; w = 'lurus 0 sampai 10°'; h = 11; }
    else if (sudut <= 25) { k = 'CA2'; w = 'belok 10 sampai 25°'; h = 14; }
    else if (sudut <= 60) { k = 'CA3'; w = 'belok 25 sampai 60°'; h = 16; }
    else if (sudut <= 90) { k = 'CA4'; w = 'belok 60 sampai 90°'; h = 18; }
    else { k = 'CA6'; w = 'di atas 90°, double dead end'; h = 24; }
    return [k + varian, w, h];
  }

  /* pilihan konstruksi gardu trafo (Buku Saku hal. 67 sampai 76) */
  var TRAFO = {
    G105: { nama: 'G105 trafo 1F pada JTM 1F', fasa: 1, hal: 67 },
    G106: { nama: 'G106 trafo 1F pada JTM 1F dead end', fasa: 1, hal: 69 },
    G107: { nama: 'G107 trafo 1F dengan serandang', fasa: 1, hal: 71 },
    G136: { nama: 'G136 trafo 1F pada JTM 3F', fasa: 1, hal: 72 },
    'G312-A': { nama: 'G312-A trafo 3F, 1 tiang', fasa: 3, hal: 74 },
    G313: { nama: 'G313 trafo 3F, 2 tiang', fasa: 3, hal: 75 }
  };
  var KVA = { 1: [25, 50], 3: [50, 100, 160, 200] };
  function konstruksiTrafo(t, an) {
    var pilih = t.trafo_kons && TRAFO[t.trafo_kons] ? t.trafo_kons : '';
    var j = an.jtm;
    if (!pilih) pilih = an.fasa3 ? (Number(t.trafo_kva) > 100 ? 'G313' : 'G312-A') : (j && j.d === 1 ? 'G106' : 'G105');
    var kva = Number(t.trafo_kva) || 50, kode = pilih;
    if (pilih === 'G312-A') kode = 'G312-A/' + (kva <= 50 ? 50 : 100);
    if (pilih === 'G313') kode = 'G313/' + (kva <= 100 ? 100 : (kva <= 160 ? 160 : (kva <= 200 ? 200 : 250)));
    return { pilih: pilih, kode: kode, kva: kva, info: TRAFO[pilih], otomatis: !t.trafo_kons };
  }

  function saran(t, idx, opsi) {
    opsi = opsi || {};
    var an = analisisTiang(t, idx);
    var besi = t.material === 'BESI';
    var out = [];
    function add(k, q, why, hal) {
      for (var i = 0; i < out.length; i++) if (out[i].k === k) { out[i].q += q; return; }
      out.push({ k: k, q: q, src: 'SARAN', why: why || '', bs: hal || null });
    }
    var baru = t.status_aset !== 'EKSISTING';
    var trafo = Number(t.trafo_kva) > 0;
    var butuhSchoor = 0, ujung = false;

    if (baru) {
      var kt = t.kode_tiang || (trafo ? 'C12-350' : (an.jtm ? 'C12-200' : 'C9-200'));
      add(kt, 1, 'tiang baru');
    }

    if (an.jtm) {
      var varian = an.ub ? "'" : (opsi.netral === 'atas' ? 'N' : '');
      var j = an.jtm;
      if (j.d === 1 && !baru) {
        // tiang eksisting di ujung rute baru = titik sambung (tapping) dari jaringan lama
        add(pre('CA5-2' + (varian === "'" ? "'" : ''), besi), 1, 'tapping dari jaringan eksisting', 22);
      } else if (j.d === 1) {
        var k5 = varian === 'N' ? 'CA5-N' : 'CA5' + varian;
        add(pre(k5, besi), 1, 'ujung JTM, single dead end', varian === 'N' ? 21 : 20);
        butuhSchoor++; ujung = true;
      } else {
        var kk = kodeJTM(j.sudut, varian);
        if (t.fco) kk = [varian === 'N' ? 'A6-N' : 'CA6' + varian, 'tarikan diputus untuk FCO', varian === 'N' ? 25 : 24];
        add(pre(kk[0], besi), 1, 'sudut ' + j.sudut + '° (' + kk[1] + ')', kk[2]);
        if (j.sudut > 25 || t.fco) butuhSchoor++;
        if (j.d >= 3) {
          add(pre('CA5-1' + (varian === "'" ? "'" : ''), besi), j.d - 2, 'percabangan JTM', 22);
          butuhSchoor += j.d - 2;
        }
      }
      if (t.fco) {
        add(pre('CM5-3', besi), 1, 'pole band FCO'); add(pre('CM5-9', besi), 1, 'FCO', 140);
        add(pre('CM5-6', besi), 1, 'arrester', 139); add(pre('CM2-11M', besi), 1, 'grounding FCO', 135);
      }
    }

    if (trafo) {
      var tr = konstruksiTrafo(t, an);
      add(tr.kode, 1, tr.info.nama + ', ' + tr.kva + ' kVA' + (tr.otomatis ? ' (dipilih otomatis)' : ''), tr.info.hal);
      if (tr.pilih === 'G313') add(t.kode_tiang || 'C12-350', 1, 'tiang kedua gardu 2 tiang');
      if (tr.info.fasa === 3) add(tr.pilih === 'G313' ? 'M8-A2' : 'M8-A1', 1, 'kabel TR dan PHB-TR gardu, 2 jurusan', tr.pilih === 'G313' ? 86 : 84);
      add(pre('CM2-11M', besi), 1, 'grounding trafo (integrated earthing)', 135);
      add('CCO 70/70', 3, 'konektor jumper trafo');
      butuhSchoor++;
      if (!an.jtr) out.push({ k: '', q: 0, src: 'INFO', why: 'Trafo belum punya ruas JTR keluar. Tambahkan gawang JTR atau UB dari tiang ini.' });
    }

    if (an.jtr) {
      var r = an.jtr;
      if (r.d === 1 && !baru) {
        add(pre('CJ6-T', besi), 1, 'sambungan dari JTR eksisting', 100);
      } else if (r.d === 1 && trafo) {
        add(pre('CJ6-T', besi), 1, 'awal JTR dari trafo (dead end)', 100);
      } else if (r.d === 1) {
        add(pre('CJ6-T', besi), 1, 'ujung JTR LVTC', 100); add('MJ6-T', 1, 'pelindung ujung kabel', 100);
        butuhSchoor++; ujung = true;
      } else {
        if (r.sudut <= 5) add(pre('CJ5-T', besi), 1, 'JTR lurus ' + r.sudut + '° (0 sampai 5°)', 99);
        else if (r.sudut <= 60) add(pre('CJ7-T', besi), 1, 'JTR belok ' + r.sudut + '° (5 sampai 60°)', 101);
        else add(pre('CJ6-T', besi), 2, 'JTR belok ' + r.sudut + '°: 2 x dead end (sementara, belum ada di buku saku)', 100);
        if (r.sudut > 30) butuhSchoor++;
        if (r.d >= 3) { add(pre('CJ6-T', besi), r.d - 2, 'percabangan JTR', 100); add('MJ6-T', 0, ''); }
      }
    }

    if (baru && !trafo && (an.jtm || an.jtr)) add(pre('CM2-12', besi), 1, 'grounding netral ke tiang (aturan sementara: tiap tiang baru)');
    if (ujung && !(t.fco || trafo)) add(pre('CM2-11M', besi), 1, 'grounding ujung jaringan', 135);

    var schoor = t.schoor === 'ya' ? Math.max(1, butuhSchoor) : (t.schoor === 'tidak' ? 0 : Math.min(butuhSchoor, 2));
    if (schoor > 0) {
      add(besi ? 'SE1-2' : 'CE1-2', schoor, 'schoor (ujung, belok tajam, atau cabang)', 107);
      add('F1-2', schoor, 'anchor schoor', 115);
      add(pre('CM2-12A', besi), schoor, 'grounding schoor ke tiang');
    }
    return out.filter(function (x) { return x.q > 0 || x.src === 'INFO'; });
  }

  /* gabungkan saran dengan pilihan surveyor: kons_off = saran yang ditolak, manual tetap */
  function gabung(t, idx, opsi) {
    var off = t.kons_off || [];
    var manual = (t.kons || []).filter(function (x) { return x.src === 'MANUAL'; });
    var s = saran(t, idx, opsi).filter(function (x) { return x.src !== 'INFO' && off.indexOf(x.k) < 0; });
    var mk = manual.map(function (x) { return x.k; });
    s = s.filter(function (x) { return mk.indexOf(x.k) < 0; });
    return s.concat(manual);
  }

  function perbaruiSemua(data, opsi) {
    var idx = indeks(data);
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id];
      t.kons = gabung(t, idx, opsi);
      var an = analisisTiang(t, idx);
      t._grup = an.grup;
      t._sudut = an.jtm && an.jtm.d === 2 ? an.jtm.sudut : (an.jtr && an.jtr.d === 2 ? an.jtr.sudut : null);
      t._peran = !an.derajat ? 'LEPAS' : (an.derajat === 1 ? 'UJUNG' : (an.derajat >= 3 ? 'CABANG' : ((t._sudut || 0) > 10 ? 'BELOK' : 'LURUS')));
    });
    return idx;
  }

  /* ---------- rekap Bongkar Pasang ---------- */
  function rekap(data, master, baris) {
    baris = baris || 17;
    var idx = indeks(data), urut = {}, tlabel = {};
    (master.kode || []).forEach(function (k) { urut[k.k] = k.u; });
    (master.tiang || []).forEach(function (k) { tlabel[k.k] = k.lbl; });
    var tot = {};
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id], g = analisisTiang(t, idx).grup;
      (t.kons || []).forEach(function (it) {
        var kode = String(it.k).trim(), key = kode;
        if (SPLIT.indexOf(kode.replace(/^S/, 'C')) >= 0 && g !== '-') key = kode + ' (' + g + ')';
        tot[key] = (tot[key] || 0) + (Number(it.q) || 0);
      });
    });
    var isTiang = function (k) { return /^[CS]\d+-\d+/.test(k); };
    var isJTR = function (k) { return /^(CJ|SJ|MJ)/.test(k) || /\(JTR\)$/.test(k); };
    var base = function (k) { return k.replace(/ \((JTM|JTR)\)$/, ''); };
    var keys = Object.keys(tot).filter(function (k) { return tot[k] > 0; });
    var sortU = function (a, b) {
      var ua = urut[base(a)], ub = urut[base(b)];
      ua = ua === undefined ? 9999 : ua; ub = ub === undefined ? 9999 : ub;
      return ua - ub || a.localeCompare(b);
    };
    var tiang = keys.filter(isTiang).sort(function (a, b) { return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || a.localeCompare(b); });
    var jtm = keys.filter(function (k) { return !isTiang(k) && !isJTR(k); }).sort(sortU);
    var jtr = keys.filter(function (k) { return !isTiang(k) && isJTR(k); }).sort(sortU);
    var list = tiang.map(function (k) { return { n: tlabel[k] || k.replace('-', '.') + ' daN+E', s: 'Btg', q: tot[k], k: k }; })
      .concat(jtm.concat(jtr).map(function (k) { return { n: k, s: 'Unit', q: tot[k], k: k }; }));
    var kiri = list.slice(0, baris), kanan = list.slice(baris);
    var tidakDikenal = keys.filter(function (k) { return !isTiang(k) && urut[base(k)] === undefined; });
    return { daftar: list, kiri: kiri, kanan: kanan, tidakDikenal: tidakDikenal };
  }

  /* ---------- Keterangan Tambahan ---------- */
  function rounddown(x) { return Math.floor(x + 1e-9); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function keterangan(data, master) {
    var K = master.konstanta || {};
    var aA = K.andongan_aaac === undefined ? 0.015 : K.andongan_aaac;
    var aN = K.andongan_nfa === undefined ? 0.04 : K.andongan_nfa;
    var rute = { JTM1: 0, JTM3: 0, JTR1: 0, JTR3: 0, UB1: 0, UB3: 0 };
    (data.gawang || []).forEach(function (g) {
      if (g.dihapus || g.status_aset === 'EKSISTING' || !(g.jenis in rute)) return;
      rute[g.jenis] += panjangPakai(g);
    });
    var trafo = (data.tiang || []).filter(function (t) { return !t.dihapus && Number(t.trafo_kva) > 0 && t.status_aset !== 'EKSISTING'; });
    var nT = trafo.length;
    var jarakJTM = rute.JTM1 + rute.JTM3 + rute.UB1 + rute.UB3;
    var jarakJTR = rute.JTR1 + rute.JTR3 + rute.UB1 + rute.UB3;
    var a1 = r2(rute.UB1 * 1 * (1 + aA));
    var a2 = r2(rute.JTM1 * 2 * (1 + aA));
    var a3 = r2((rute.JTM3 + rute.UB3) * 3 * (1 + aA));
    var jA = jarakJTM > 0 ? (K.jumper_a3c === undefined ? 3 : K.jumper_a3c) : 0;
    var subA = r2(a1 + a2 + a3 + jA);
    var n2 = rounddown((rute.JTR1 + rute.UB1) * (1 + aN));
    var n3 = rounddown((rute.JTR3 + rute.UB3) * (1 + aN));
    var jtA = nT * (K.jumper_trafo_a3c === undefined ? 2 : K.jumper_trafo_a3c);
    var jtN = nT * (K.jumper_trafo_nfa === undefined ? 2 : K.jumper_trafo_nfa);
    var totA = rounddown(subA + jtA);
    var kva = trafo.map(function (t) { return Number(t.trafo_kva); });
    var baris = [
      ['Total Jarak JTM', jarakJTM, 'ms', jarakJTM / 1000, 'kms'],
      ['Panjang AAAC 1 x 70 mm2', a1, 'm'],
      ['Panjang AAAC 2 x 70 mm2', a2, 'm'],
      ['Panjang AAAC 3 x 70 mm2', a3, 'm'],
      ['Jumper A3C', jA, 'm'],
      ['Subtotal Panjang A3C', subA, 'm'],
      ['Total Jarak JTR', jarakJTR, 'ms', jarakJTR / 1000, 'kms'],
      ['Panjang NFA2X-T 2x70+N.70mm2', n2, 'm'],
      ['Panjang NFA2X-T 3x70+N.70mm2', n3, 'm'],
      ['Trafo : ' + nT + ' Unit' + (nT ? ' x ' + kva.join('/') + ' kVA' : ''), null, ''],
      ['Jumper A3C (trafo)', jtA, 'm'],
      ['Jumper NFA2X-T (trafo)', jtN, 'm'],
      ['Total Panjang A3C', totA, 'm'],
      ['Total Panjang NFA2X-T 2x70+N.70mm2', n2 > 0 ? n2 + jtN : 0, 'm']
    ];
    if (n3 > 0) baris.push(['Total Panjang NFA2X-T 3x70+N.70mm2', n3, 'm']);
    var calon = (data.rumah || []).filter(function (r) { return !r.dihapus && r.status === 'CALON'; });
    if (calon.length) {
      var va = calon.reduce(function (a, r) { return a + (Number(r.daya_va) || 0); }, 0);
      baris.splice(10, 0, ['Calon pelanggan : ' + calon.length + ' rumah, ' + va.toLocaleString('id-ID') + ' VA', null, '']);
    }
    return {
      rute: rute, jarakJTM: jarakJTM, jarakJTR: jarakJTR, aaac1: a1, aaac2: a2, aaac3: a3,
      subtotalA3C: subA, totalA3C: totA, nfa2: n2, nfa3: n3, totalNFA2: n2 > 0 ? n2 + jtN : 0,
      trafo: nT, baris: baris
    };
  }

  /* ---------- validasi ---------- */
  function validasi(data, master) {
    var K = master.konstanta || {}, idx = indeks(data), out = [];
    var dikenal = {};
    (master.kode || []).forEach(function (k) { dikenal[k.k] = 1; });
    (master.tiang || []).forEach(function (k) { dikenal[k.k] = 1; });
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id], an = analisisTiang(t, idx), nama = t.no || id;
      if (!an.derajat) out.push({ lv: 'warn', id: id, msg: nama + ': tiang belum terhubung ke gawang' });
      if (t.status_aset !== 'EKSISTING' && !(t.kons || []).some(function (x) { return /^[CS]\d+-\d+/.test(x.k); }))
        out.push({ lv: 'err', id: id, msg: nama + ': jenis tiang belum ada di konstruksi' });
      if (Number(t.akurasi) > (K.gps_akurasi_maks || 15))
        out.push({ lv: 'warn', id: id, msg: nama + ': akurasi GPS ' + Math.round(t.akurasi) + ' m melebihi batas ' + (K.gps_akurasi_maks || 15) + ' m' });
      if (an.jtm && an.jtm.d === 1 && !(t.kons || []).some(function (x) { return /^(C|S)A5|^A6-N|^(C|S)A6/.test(x.k); }) && t.status_aset !== 'EKSISTING')
        out.push({ lv: 'err', id: id, msg: nama + ': ujung JTM tanpa konstruksi dead end' });
      var ks = (t.kons || []).map(function (x) { return x.k; });
      if (ks.some(function (k) { return /^(CE|SE)\d/.test(k); }) && ks.indexOf('F1-2') < 0)
        out.push({ lv: 'warn', id: id, msg: nama + ': schoor tanpa anchor F1-2' });
      if (Number(t.trafo_kva) > 0 && !an.jtr) out.push({ lv: 'warn', id: id, msg: nama + ': trafo belum punya ruas JTR keluar' });
      if (Number(t.trafo_kva) > 0 && !an.jtm) out.push({ lv: 'err', id: id, msg: nama + ': trafo tidak terhubung ke JTM' });
      if (Number(t.trafo_kva) > 0 && !ks.some(function (k) { return /M2-11M/.test(k); }))
        out.push({ lv: 'err', id: id, msg: nama + ': trafo tanpa grounding CM2-11M' });
      ks.forEach(function (k) { if (!dikenal[k]) out.push({ lv: 'err', id: id, msg: nama + ': kode ' + k + ' tidak ada di master' }); });
    });
    (data.gawang || []).forEach(function (g) {
      if (g.dihapus) return;
      var L = panjangPakai(g), a = idx.tiang[g.dari], b = idx.tiang[g.ke];
      var nm = (a ? a.no : '?') + '-' + (b ? b.no : '?');
      if (L > (K.gawang_maks || 60)) out.push({ lv: 'warn', id: g.id, msg: 'Gawang ' + nm + ': ' + L + ' m melebihi ' + (K.gawang_maks || 60) + ' m' });
      if (Number(g.panjang_ukur) > 0 && Number(g.panjang_gps) > 0) {
        var s = Math.abs(g.panjang_ukur - g.panjang_gps) / g.panjang_ukur;
        if (s > (K.selisih_ukur_maks || 0.1)) out.push({ lv: 'warn', id: g.id, msg: 'Gawang ' + nm + ': ukur ' + g.panjang_ukur + ' m dan GPS ' + Math.round(g.panjang_gps) + ' m berbeda ' + Math.round(s * 100) + '%' });
      }
    });
    return out;
  }

  /* ---------- RAB indikatif ---------- */
  function rab(data, master) {
    var harga = {};
    (master.kode || []).forEach(function (k) { if (k.h) harga[k.k] = k.h; });
    (master.tiang || []).forEach(function (k) { harga[k.k] = k.h; });
    var rk = rekap(data, master, 9999), kt = keterangan(data, master);
    var grup = { Tiang: [0, 0, 0], Konstruksi: [0, 0, 0], Penghantar: [0, 0, 0] }, tanpaHarga = [];
    rk.daftar.forEach(function (it) {
      var b = it.k.replace(/ \((JTM|JTR)\)$/, ''), h = harga[b];
      if (!h) { tanpaHarga.push(b); return; }
      var gname = /^[CS]\d+-\d+/.test(b) ? 'Tiang' : 'Konstruksi';
      for (var i = 0; i < 3; i++) grup[gname][i] += h[i] * it.q;
    });
    var P = master.penghantar || {}, up = P.upah_kms || {};
    var mA = (P['AAAC 70 mm2'] || {}).mat || 0, mN = (P['NFA2X-T 2x70+N.70mm2'] || {}).mat || 0;
    grup.Penghantar[0] = kt.totalA3C * mA + kt.totalNFA2 * mN;
    grup.Penghantar[2] = (kt.rute.JTM1 * (up.JTM1 || 0) + kt.rute.UB1 * (up.UB1_A3C || 0) +
      (kt.rute.JTR1 + kt.rute.UB1) * (up.JTR1 || 0) + kt.rute.JTM3 * (up.JTM3 || 0)) / 1000;
    var total = 0;
    Object.keys(grup).forEach(function (k) { grup[k] = grup[k].map(Math.round); total += grup[k][0] + grup[k][1] + grup[k][2]; });
    return { grup: grup, total: total, tanpaHarga: tanpaHarga };
  }

  /* ---------- GeoJSON ---------- */
  function geojson(data, lokasi) {
    var idx = indeks(data), f = [];
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id];
      f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lon, t.lat] },
        properties: { id: t.id, no: t.no, status: t.status_aset, material: t.material, trafo_kva: t.trafo_kva || 0,
          akurasi_m: t.akurasi, konstruksi: (t.kons || []).map(function (x) { return x.q + ' ' + x.k; }).join('; '), lokasi: lokasi && lokasi.nama } });
    });
    (data.gawang || []).forEach(function (g) {
      var a = idx.tiang[g.dari], b = idx.tiang[g.ke];
      if (g.dihapus || !a || !b) return;
      f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
        properties: { id: g.id, jenis: g.jenis, status: g.status_aset, panjang_m: panjangPakai(g), dari: a.no, ke: b.no } });
    });
    (data.rumah || []).forEach(function (r) {
      if (r.dihapus) return;
      f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
        properties: { id: r.id, no: r.no, jenis: 'RUMAH', nama: r.nama, status: r.status, daya_va: r.daya_va, jiwa: r.jiwa, lokasi: lokasi && lokasi.nama } });
    });
    return { type: 'FeatureCollection', features: f };
  }

  return {
    JENIS: JENIS, TRAFO: TRAFO, KVA: KVA, konstruksiTrafo: konstruksiTrafo, jarak: jarak, arah: arah, sudutBelok: sudutBelok, panjangPakai: panjangPakai,
    indeks: indeks, analisisTiang: analisisTiang, saran: saran, gabung: gabung, perbaruiSemua: perbaruiSemua,
    rekap: rekap, keterangan: keterangan, validasi: validasi, rab: rab, geojson: geojson
  };
})();
if (typeof module !== 'undefined') module.exports = Rules;
