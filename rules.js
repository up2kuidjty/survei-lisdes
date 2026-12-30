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
    // tiang eksisting yang dibongkar (diganti tiang sisip) tidak ikut topologi; sambungannya sudah dipindah ke tiang pengganti
    (data.tiang || []).forEach(function (t) { if (!t.dihapus && !t.dibongkar) { tiang[t.id] = t; adj[t.id] = []; } });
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
    var jtm3 = jtm.filter(function (x) { return x.g.jenis === 'JTM3' || x.g.jenis === 'UB3'; }), jtm1 = jtm.filter(function (x) { return jtm3.indexOf(x) < 0; });
    return {
      jtm: sirkuit(t, jtm), jtr: sirkuit(t, jtr), ub: ub, fasa3: fasa3,
      jtr3: jtr.some(function (x) { return x.g.jenis === 'JTR3' || x.g.jenis === 'UB3'; }), adaJTR: jtr.length > 0,
      jtm3: sirkuit(t, jtm3), jtm1: sirkuit(t, jtm1), jtm3Daftar: jtm3, jtm1Daftar: jtm1,
      grup: jtm.length ? 'JTM' : (jtr.length ? 'JTR' : '-'),
      derajat: a.length
    };
  }

  /* ---------- saran konstruksi (Buku Saku Lisdes) ---------- */
  function pre(kode, besi) { return besi ? kode.replace(/^C/, 'S') : kode; }
  /* keputusan tim (22 & 28 Des 2026): semua konstruksi JTR baru memakai kode tiang besi tanpa akhiran T
     (SJ5, SJ6, SJ7, SJ10, SJ6X), tiangnya tetap beton. MJ6-T tetap. Konstruksi JTR eksisting yang dipindah
     (jasa saja) tetap memakai kode aslinya. jtrS() menerjemahkan kode lama (CJ.., SJ..-T) ke kode baru. */
  function jtrS(kode) {
    kode = String(kode);
    if (kode === 'CJ6-X' || kode === 'SJ6-X') return 'SJ6X';
    return kode.replace(/^[CS]J(\d+)-T$/, 'SJ$1').replace(/^CJ/, 'SJ');
  }
  function jtrLama(k) { return /^CJ/.test(k) || /^SJ\d+-T$/.test(k) || k === 'SJ6-X'; }


  function kodeJTM(sudut, varian) {
    // varian: '' netral di tiang, "'" tanpa netral (UB), 'N' netral di atas
    if (varian === 'N') {
      // nama di buku standar: CA1-N, CA-IPN, CA2-N, A3-N, A4-N, A6-N; kode harga PRK: CA1-N, CA1-PN, CA2-N, CA3-N, CA4-N, CA6-N
      if (sudut <= 10) return ['CA1-N', 'lurus 0 sampai 10°', 12];
      if (sudut <= 20) return ['CA1-PN', 'belok 10 sampai 20°, buku: CA-IPN', 13];
      if (sudut <= 30) return ['CA2-N', 'belok 20 sampai 30°', 15];
      if (sudut <= 60) return ['CA3-N', 'belok 30 sampai 60°, buku: A3-N', 17];
      if (sudut <= 90) return ['CA4-N', 'belok 60 sampai 90°, double dead end, buku: A4-N', 19];
      return ['CA6-N', 'di atas 90°, double dead end, buku: A6-N', 25];
    }
    var k, w, h;
    if (sudut <= 10) { k = 'CA1'; w = 'lurus 0 sampai 10°'; h = 11; }
    else if (sudut <= 25) { k = 'CA2'; w = 'belok 10 sampai 25°'; h = 14; }
    else if (sudut <= 60) { k = 'CA3'; w = 'belok 25 sampai 60°'; h = 16; }
    else if (sudut <= 90) { k = 'CA4'; w = 'belok 60 sampai 90°, double dead end'; h = 18; }
    else { k = 'CA6'; w = 'di atas 90°, double dead end'; h = 24; }
    return [k + varian, w, h];
  }

  /* JTM 3 fasa (Buku Saku hal. 35 sampai 65, Standar Konstruksi Jateng & DIY 2008):
   * CC-1A 0-10, CC2-A 10-25 span panjang, CC2-1 10-30 span panjang, CC3 vertikal 30-60, CC4-1 vertikal 60-90,
   * CC-7 dead end crossarm, CC8 double dead end. Varian netral di atas: CC-1N, CC-2N, CC2-1N, CC-3VN, CC-8AN, CC-7N. */
  var PRIMA3 = { 'CC1-A': 1, 'CC2-A': 1, 'CC2-1': 1, CC3: 1, CC7: 1, CC8: 1 };
  function kodeJTM3(sudut, varian) {
    if (varian === 'N') {
      if (sudut <= 5) return ['CC1-N', 'lurus 0 sampai 5°', 36];
      if (sudut <= 10) return ['CC2-N', 'lurus 0 sampai 10°', 41];
      if (sudut <= 25) return ['CC2-1N', 'belok 10 sampai 25°', 44];
      if (sudut <= 60) return ['CC3-VN', 'belok 25 sampai 60°, vertikal (buku CC-3VN 30-60°, 25-30° dibulatkan ke atas)', 46];
      return ['CC8-AN', 'di atas 60°, double dead end', 54];
    }
    var k, w, h;
    if (sudut <= 10) { k = 'CC1-A'; w = 'lurus 0 sampai 10°, crossarm'; h = 37; }
    else if (sudut <= 25) { k = 'CC2-A'; w = 'belok 10 sampai 25°, double crossarm'; h = 42; }
    else if (sudut <= 30) { k = 'CC2-1'; w = 'belok 10 sampai 30°, span panjang'; h = 43; }
    else if (sudut <= 60) { k = 'CC3'; w = 'belok 30 sampai 60°, vertikal'; h = 45; }
    else if (sudut <= 90) { k = 'CC4-1'; w = 'belok 60 sampai 90°, vertikal'; h = 47; }
    else { k = 'CC8'; w = 'di atas 90°, double dead end'; h = 52; }
    return [k + (varian === "'" && PRIMA3[k] ? "'" : ''), w, h];
  }
  /* jenis tapping 1 fasa menurut konstruksi utama di tiang itu (catatan gambar CA5-3/CA5-4 dan SM29-2) */
  function kodeCabang1(utama, prima) {
    var u = String(utama || '').replace(/^S/, 'C').replace(/'$/, '');
    var k = /^(CA3|CA3-N|CC3|CC3-VN|CC5-1)$/.test(u) ? 'CA5-4' : (/^(CA1|CA1-N|CA1-PN|CA2|CA2-N)$/.test(u) ? 'CA5-1' : 'CA5-3');
    return k + (prima ? "'" : '');
  }
  function ujungJTM3(varian) { return varian === 'N' ? ['CC7-N', 50] : ['CC7' + (varian === "'" ? "'" : ''), 49]; }

  /* pilihan konstruksi gardu trafo (Buku Saku hal. 67 sampai 76) */
  var TRAFO = {
    G105: { nama: 'G105 trafo 1F pada JTM 1F, ke JTR LVTC', fasa: 1, hal: 68 },
    G106: { nama: 'G106 trafo 1F pada JTM 1F dead end, ke JTR LVTC', fasa: 1, hal: 70 },
    G107: { nama: 'G107 trafo 1F dengan serandang', fasa: 1, hal: 71 },
    G136: { nama: 'G136 trafo 1F pada JTM 3F', fasa: 1, hal: 72 },
    'G312-A': { nama: 'G312-A trafo 3F, 1 tiang (50 sampai 200 kVA)', fasa: 3, hal: 74 },
    G313: { nama: 'G313 trafo 3F, 2 tiang', fasa: 3, hal: 75 }
  };
  var KVA = { 1: [25, 50], 3: [50, 100, 160, 200] };
  function konstruksiTrafo(t, an) {
    var pilih = t.trafo_kons && TRAFO[t.trafo_kons] ? t.trafo_kons : '';
    var j = an.jtm;
    // di JTM 3 fasa: JTR keluar hanya 1 fasa atau kVA 25 = trafo 1 fasa CG-136; selain itu trafo 3 fasa
    var tr1Di3 = an.fasa3 && ((an.adaJTR && !an.jtr3) || Number(t.trafo_kva) === 25);
    if (!pilih) pilih = an.fasa3 ? (tr1Di3 ? 'G136' : (Number(t.trafo_kva) > 200 ? 'G313' : 'G312-A')) : (j && j.d === 1 ? 'G106' : 'G105');
    var kva = Number(t.trafo_kva) || 50, kode = pilih;
    if (TRAFO[pilih].fasa === 1 && KVA[1].indexOf(kva) < 0) kva = 50;
    if (pilih === 'G312-A') kode = 'G312-A/' + (kva <= 50 ? 50 : (kva <= 100 ? 100 : (kva <= 160 ? 160 : 200)));
    if (pilih === 'G313') kode = 'G313/' + (kva <= 100 ? 100 : (kva <= 160 ? 160 : (kva <= 200 ? 200 : 250)));
    return { pilih: pilih, kode: kode, kva: kva, info: TRAFO[pilih], otomatis: !t.trafo_kons };
  }

  function saran(t, idx, opsi) {
    opsi = opsi || {};
    // tiang eksisting: hanya gawang baru yang menentukan pekerjaan di tiang itu (gawang eksisting yang lewat bukan pekerjaan)
    if (t.status_aset === 'EKSISTING') {
      var adjB = {}; adjB[t.id] = (idx.adj[t.id] || []).filter(function (x) { return x.g.status_aset !== 'EKSISTING'; });
      idx = { tiang: idx.tiang, adj: adjB };
    }
    var an = analisisTiang(t, idx);
    var besi = t.material === 'BESI';
    var out = [];
    /* tiang sisip pengganti: konstruksi dari jaringan eksisting yang lewat dipindah dari tiang lama (pindah: jasa saja);
       konstruksi untuk jaringan baru (cabang, ujung, trafo, FCO) dihitung lengkap material dan jasa */
    var ganti = !!t.ganti_id && t.status_aset !== 'EKSISTING';
    function semuaEks(daftar) { return ganti && daftar.length > 0 && daftar.every(function (x) { return x.g.status_aset === 'EKSISTING'; }); }
    var adjT = idx.adj[t.id] || [];
    var eks3 = semuaEks(an.jtm3Daftar || []), eks1 = semuaEks(an.jtm1Daftar || []);
    function add(k, q, why, hal, pindah) {
      for (var i = 0; i < out.length; i++) if (out[i].k === k && !!out[i].pindah === !!pindah) { out[i].q += q; return; }
      var o = { k: k, q: q, src: 'SARAN', why: pindah ? (why || '') + ', dipindah dari tiang eksisting (jasa saja)' : (why || ''), bs: hal || null };
      if (pindah) o.pindah = true;
      out.push(o);
    }
    var baru = t.status_aset !== 'EKSISTING';
    var schoorPindah = 0; // schoor belokan jaringan eksisting yang ikut dipindah
    var trafo = Number(t.trafo_kva) > 0;
    var butuhSchoor = 0, ujung = false, schoorBelok = 0; // schoor belokan diambil yang terbesar antar sirkuit (UB tidak dihitung dobel)
    /* paket trafo PRK/buku: G107 sudah memuat FCO; G312-A dan G313 sudah memuat 3 FCO dan 3 LA; semua paket G sudah memuat 3 CCO */
    var paketTr = trafo ? konstruksiTrafo(t, an).pilih : '';
    var fcoPaket = /^(G107|G312-A|G313)$/.test(paketTr), laPaket = /^(G312-A|G313)$/.test(paketTr);
    // keputusan tim 16 Des 2026: schoor untuk belokan di atas 25°, 2 schoor untuk sudut mendekati 90° (60° ke atas)
    function schoorSudut(sd) { return sd >= 60 ? 2 : (sd > 25 ? 1 : 0); }
    function pasangFCO(n) {
      add(pre('CM5-3', besi), 1, 'pole band FCO');
      if (fcoPaket) out.push({ k: '', q: 0, src: 'INFO', why: 'FCO sudah termasuk paket ' + paketTr + ', tidak dihitung lagi.' });
      else add(pre('CM5-9', besi), n, n > 1 ? 'FCO 3 fasa (buku M5-9)' : 'FCO (buku M5-9, M3-1A)', 140);
      if (!laPaket) add(pre('CM5-6', besi), n, n > 1 ? 'arrester 3 fasa (buku M5-6)' : 'arrester (buku M5-6)', 139);
      add(pre('CM2-11M', besi), 1, 'grounding FCO dan arrester', 135);
    }

    if (baru) {
      var kt = t.kode_tiang || (trafo ? 'C12-350' : (an.jtm ? 'C12-200' : 'C9-200'));
      add(kt, 1, 'tiang baru');
    }

    if (an.jtm && an.jtm3) {
      // ---- JTM 3 fasa (dan transisi 3 fasa ke 1 fasa) ----
      var v3 = an.ub ? "'" : (opsi.netral === 'atas' ? 'N' : '');
      var j3 = an.jtm3, n1 = an.jtm1 ? an.jtm1.d : 0, u3 = ujungJTM3(v3);
      var k3 = null;
      if (j3.d === 1 && n1 === 1) {
        var sT = sudutBelok(t, an.jtm3Daftar[0].lain, an.jtm1Daftar[0].lain);
        // Standar Konstruksi Jateng: CB-1 0-10°, CB-2 10-30°, CB-3 30-60°, CB-4 double dead end
        var kB = sT <= 10 ? ['CB1', '0 sampai 10°', 61] : sT <= 30 ? ['CB2', '10 sampai 30°', 62] : sT <= 60 ? ['CB3', '30 sampai 60°', 63] : ['CB4', 'double dead end', 64];
        add(pre(kB[0], besi), 1, 'transisi 3 fasa ke 1 fasa, sudut ' + sT + '° (' + kB[1] + ')', kB[2]);
        schoorBelok = Math.max(schoorBelok, schoorSudut(sT));
      } else if (j3.d === 1) {
        add(pre(u3[0], besi), 1, baru ? 'ujung JTM 3 fasa, single dead end' : 'tapping 3 fasa dari jaringan eksisting (SM29-3)', u3[1]);
        if (baru) { butuhSchoor++; ujung = true; }
        if (n1 >= 2) { var kk1 = kodeJTM(an.jtm1.sudut, v3 === 'N' ? 'N' : (v3 === "'" ? "'" : '')); add(pre(kk1[0], besi), 1, 'JTM 1 fasa lewat, sudut ' + an.jtm1.sudut + '°', kk1[2]); }
      } else {
        k3 = kodeJTM3(j3.sudut, v3);
        if (t.fco) k3 = [v3 === 'N' ? 'CC8-AN' : 'CC8' + (v3 === "'" ? "'" : ''), 'tarikan diputus untuk FCO', v3 === 'N' ? 54 : 52];
        add(pre(k3[0], besi), 1, 'JTM 3 fasa, sudut ' + j3.sudut + '° (' + k3[1] + ')', k3[2], eks3 && !t.fco);
        if (eks3) schoorPindah = Math.max(schoorPindah, schoorSudut(j3.sudut)); else schoorBelok = Math.max(schoorBelok, schoorSudut(j3.sudut));
        if (j3.d >= 3) { add(pre(u3[0], besi), j3.d - 2, 'percabangan JTM 3 fasa', u3[1], eks3); if (eks3) schoorPindah += j3.d - 2; else butuhSchoor += j3.d - 2; }
      }
      if (j3.d >= 2 && n1 > 0) {
        var kc3 = kodeCabang1(k3 && k3[0], v3 === "'");
        add(pre(kc3, besi), n1, 'percabangan 1 fasa dari JTM 3 fasa (SM29-2, ' + kc3.replace("'", '') + ' dipasang bersama ' + (k3 ? k3[0] : '-') + ')', 23, eks1);
        if (eks1) schoorPindah += n1; else butuhSchoor += n1;
      }
      if (t.fco) pasangFCO(3);
    } else if (an.jtm) {
      var varian = an.ub ? "'" : (opsi.netral === 'atas' ? 'N' : '');
      var j = an.jtm;
      if (j.d === 1 && !baru) {
        // tiang eksisting di ujung rute baru = titik sambung (tapping) dari jaringan lama
        // buku: tap 1 fasa dari jaringan 1 fasa CA5-1/CA5-2; dari jaringan 3 fasa CA5-3 (SM29-2)
        if (Number(t.fasa_eksisting) === 3) add(pre('CA5-3' + (varian === "'" ? "'" : ''), besi), 1, 'tapping 1 fasa dari JTM eksisting 3 fasa (SM29-2)', 23);
        else add(pre('CA5-2' + (varian === "'" ? "'" : ''), besi), 1, 'tapping dari JTM eksisting 1 fasa', 22);
      } else if (j.d === 1) {
        var k5 = varian === 'N' ? 'CA5-N' : 'CA5' + varian;
        add(pre(k5, besi), 1, 'ujung JTM, single dead end', varian === 'N' ? 21 : 20);
        butuhSchoor++; ujung = true;
      } else {
        var kk = kodeJTM(j.sudut, varian);
        if (t.fco) kk = [varian === 'N' ? 'CA6-N' : 'CA6' + varian, 'tarikan diputus untuk FCO', varian === 'N' ? 25 : 24];
        var lewat1 = ganti && semuaEks(pasanganLurus(t, an.jtm1Daftar || []));
        add(pre(kk[0], besi), 1, 'sudut ' + j.sudut + '° (' + kk[1] + ')', kk[2], lewat1 && !t.fco);
        if (lewat1) schoorPindah = Math.max(schoorPindah, schoorSudut(j.sudut)); else schoorBelok = Math.max(schoorBelok, schoorSudut(j.sudut));
        if (j.d >= 3) {
          var kc1 = kodeCabang1(kk[0], varian === "'");
          add(pre(kc1, besi), j.d - 2, 'percabangan JTM 1 fasa (' + kc1.replace("'", '') + ' dipasang bersama ' + kk[0] + ')', kc1.indexOf('CA5-1') === 0 ? 22 : 23);
          butuhSchoor += j.d - 2;
        }
      }
      if (t.fco) pasangFCO(1);
    }

    if (trafo) {
      var tr = konstruksiTrafo(t, an);
      add(tr.kode, 1, tr.info.nama + ', ' + tr.kva + ' kVA' + (tr.otomatis ? ' (dipilih otomatis)' : ''), tr.info.hal);
      if (tr.pilih === 'G313') add(t.kode_tiang || 'C12-350', 1, 'tiang kedua gardu 2 tiang');
      if (tr.info.fasa === 3) add(tr.pilih === 'G313' ? 'M8-A2' : 'M8-A1', 1, 'kabel TR dan PHB-TR gardu, 2 jurusan', tr.pilih === 'G313' ? 86 : 84);
      add(pre('CM2-11M', besi), 1, 'grounding trafo (integrated earthing)', 135);
      butuhSchoor++;
      if (!an.jtr) out.push({ k: '', q: 0, src: 'INFO', why: 'Trafo belum punya ruas JTR keluar. Tambahkan gawang JTR atau UB dari tiang ini.' });
    }

    if (an.jtr) {
      var r = an.jtr;
      if (r.d === 1 && !baru) {
        add('SJ6', 1, 'sambungan dari JTR eksisting (dead end)', 94);
      } else if (r.d === 1 && trafo) {
        add('SJ6', 1, 'awal JTR dari trafo (dead end)', 94);
      } else if (r.d === 1) {
        add('SJ6', 1, 'ujung JTR (dead end)', 94); add('MJ6-T', 1, 'pelindung ujung kabel LVTC', 104);
        butuhSchoor++; ujung = true;
      } else {
        var lewatR = ganti && semuaEks(pasanganLurus(t, adjT.filter(function (x) { return JENIS[x.g.jenis] && JENIS[x.g.jenis].jtr; })));
        if (lewatR) {
          // JTR eksisting dipindah ke tiang sisip: kode asli (LVTC) tetap, jasa saja
          if (r.sudut <= 5) add(pre('CJ5-T', besi), 1, 'JTR eksisting lurus ' + r.sudut + '° (dipindah)', 99, true);
          else if (r.sudut <= 60) add(pre('CJ7-T', besi), 1, 'JTR eksisting belok ' + r.sudut + '° (dipindah)', 101, true);
          else add(pre('CJ6-T', besi), 2, 'JTR eksisting belok ' + r.sudut + '°: 2 x J6-T (dipindah)', 100, true);
        } else if (r.sudut <= 5) add('SJ5', 1, 'JTR lurus ' + r.sudut + '° (0 sampai 5°)', 93);
        else if (r.sudut <= 30) add('SJ10', 1, 'JTR belok ' + r.sudut + '° (5 sampai 30°; buku: belokan 10-30°)', 98);
        else if (r.sudut <= 60) add('SJ7', 1, 'JTR belok ' + r.sudut + '° (30 sampai 60°)', 96);
        else add('SJ6', 2, 'JTR belok ' + r.sudut + '°: 2 x SJ6 dead end', 94);
        if (lewatR) schoorPindah = Math.max(schoorPindah, schoorSudut(r.sudut)); else schoorBelok = Math.max(schoorBelok, schoorSudut(r.sudut));
        if (r.d >= 3) { add('SJ6', r.d - 2, 'percabangan JTR (dead end SJ6)', 94); butuhSchoor += r.d - 2; }
      }
    }

    if (baru && (an.jtm || an.jtr || trafo)) add(pre('CM2-12', besi), trafo && konstruksiTrafo(t, an).pilih === 'G313' ? 2 : 1, 'grounding netral ke tiang (keputusan tim: semua tiang baru)');
    if (ujung && !(t.fco || trafo)) add(pre('CM2-11M', besi), 1, 'grounding ujung jaringan', 135);

    butuhSchoor += schoorBelok;
    var schoor = t.schoor === 'ya' ? Math.max(1, butuhSchoor) : (t.schoor === 'tidak' ? 0 : Math.min(butuhSchoor, 2));
    if (schoor > 0) {
      add(besi ? 'SE1-2' : 'CE1-2', schoor, 'schoor (ujung, cabang, belok di atas 25°; 2 schoor untuk 60° ke atas)', 107);
      add('F1-2', schoor, 'anchor schoor', 115);
      add(pre('CM2-12A', besi), schoor, 'grounding schoor ke tiang');
    }
    if (ganti && schoorPindah > 0 && t.schoor !== 'tidak') {
      var sp = Math.min(schoorPindah, 2);
      add(besi ? 'SE1-2' : 'CE1-2', sp, 'schoor jaringan eksisting', 107, true);
      add('F1-2', sp, 'anchor schoor jaringan eksisting', 115, true);
      add(pre('CM2-12A', besi), sp, 'grounding schoor jaringan eksisting', null, true);
    }
    if (ganti) add('BT-' + (t.bongkar_tinggi || '11') + 'M', 1, 'bongkar tiang eksisting yang diganti (upah bongkar tiang beton ' + (t.bongkar_tinggi || '11') + 'M)');
    return out.filter(function (x) { return x.q > 0 || x.src === 'INFO'; });
  }

  /* dua ruas paling lurus di satu tiang (jalur yang lewat), dipakai untuk menilai apakah jalur itu jaringan eksisting */
  function pasanganLurus(p, daftar) {
    if (daftar.length < 2) return daftar.slice();
    var best = 999, pas = [daftar[0], daftar[1]];
    for (var i = 0; i < daftar.length; i++) for (var j = i + 1; j < daftar.length; j++) {
      var s = sudutBelok(p, daftar[i].lain, daftar[j].lain);
      if (s < best) { best = s; pas = [daftar[i], daftar[j]]; }
    }
    return pas;
  }
  /* kunci item konstruksi: kode yang sama bisa muncul sebagai konstruksi baru dan sebagai konstruksi pindahan */
  function kunciKons(x) { return x.k + (x.pindah ? '@P' : ''); }
  function adalahBongkarTiang(k) { return /^BT-\d+M$/.test(String(k)); }
  /* gabungkan saran dengan pilihan surveyor: kons_off = saran yang ditolak, manual tetap */
  /* data lama: kode JTR beton (CJ..) baru diganti kode besi (SJ..); pindahan tidak diubah */
  function seragamkanJtr(t) {
    var hasil = [], kunci = {};
    (t.kons || []).forEach(function (x) {
      if (!x.pindah && jtrLama(x.k)) x = Object.assign({}, x, { k: jtrS(x.k) });
      var kk = x.src + '|' + kunciKons(x);
      if (kunci[kk]) { kunci[kk].q = Math.max(Number(kunci[kk].q) || 0, Number(x.q) || 0); return; }
      kunci[kk] = x; hasil.push(x);
    });
    t.kons = hasil;
    if (t.kons_off) t.kons_off = t.kons_off.map(function (k) { return k.indexOf('@') < 0 && jtrLama(k) ? jtrS(k) : k; })
      .filter(function (k, i, a) { return a.indexOf(k) === i; });
  }
  function gabung(t, idx, opsi) {
    seragamkanJtr(t);
    var off = t.kons_off || [];
    var manual = (t.kons || []).filter(function (x) { return x.src === 'MANUAL'; });
    var s = saran(t, idx, opsi).filter(function (x) { return x.src !== 'INFO' && off.indexOf(kunciKons(x)) < 0; });
    var mk = manual.map(kunciKons);
    s = s.filter(function (x) { return mk.indexOf(kunciKons(x)) < 0; });
    var semua = s.concat(manual), pindah = semua.filter(function (x) { return x.pindah; });
    return seragamkanSchoor(semua.filter(function (x) { return !x.pindah; }), t).concat(pindah);
  }
  /* satu paket schoor = guy (CE1-2/SE1-2) + anchor F1-2 + grounding CM2-12A/SM2-12A: jumlah ketiganya selalu sama */
  var RE_GUY = /^(CE|SE)\d/, RE_ANCHOR = /^F1-2$/, RE_GND = /^(CM|SM)2-12A$/;
  function paketSchoor(k) { return RE_GUY.test(k) || RE_ANCHOR.test(k) || RE_GND.test(k); }
  function seragamkanSchoor(kons, t) {
    var guy = kons.filter(function (x) { return RE_GUY.test(x.k); }), anc = kons.filter(function (x) { return RE_ANCHOR.test(x.k); }), gnd = kons.filter(function (x) { return RE_GND.test(x.k); });
    function jml(a) { return a.reduce(function (n, x) { return n + (Number(x.q) || 0); }, 0); }
    var n = Math.max(jml(guy), jml(anc), jml(gnd));
    if (!n || (jml(guy) === n && jml(anc) === n && jml(gnd) === n)) return kons;
    var besi = t && t.material === 'BESI', src = kons.filter(function (x) { return paketSchoor(x.k); }).some(function (x) { return x.src === 'MANUAL'; }) ? 'MANUAL' : 'SARAN';
    var kGuy = guy.length ? guy[0].k : (besi ? 'SE1-2' : 'CE1-2'), kGnd = gnd.length ? gnd[0].k : (besi ? 'SM2-12A' : 'CM2-12A');
    var sisa = kons.filter(function (x) { return !paketSchoor(x.k); });
    return sisa.concat([
      { k: kGuy, q: n, src: src, why: 'paket schoor (guy)', bs: 107 },
      { k: 'F1-2', q: n, src: src, why: 'paket schoor (anchor)', bs: 115 },
      { k: kGnd, q: n, src: src, why: 'paket schoor (grounding schoor)' }]);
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
        if (it.pindah) key = kode + ' (pindah)';
        tot[key] = (tot[key] || 0) + (Number(it.q) || 0);
      });
    });
    var isTiang = function (k) { return /^[CS]\d+-\d+/.test(k); };
    var isJTR = function (k) { return /^(CJ|SJ|MJ)/.test(k) || /\(JTR\)$/.test(k); };
    var base = function (k) { return k.replace(/ \((JTM|JTR|pindah)\)$/, ''); };
    var keys = Object.keys(tot).filter(function (k) { return tot[k] > 0; });
    var sortU = function (a, b) {
      var ua = urut[base(a)], ub = urut[base(b)];
      ua = ua === undefined ? 9999 : ua; ub = ub === undefined ? 9999 : ub;
      return ua - ub || a.localeCompare(b);
    };
    var tiang = keys.filter(isTiang).sort(function (a, b) { return parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10) || a.localeCompare(b); });
    var jtm = keys.filter(function (k) { return !isTiang(k) && !isJTR(k); }).sort(sortU);
    var jtr = keys.filter(function (k) { return !isTiang(k) && isJTR(k); }).sort(sortU);
    var bongkar = keys.filter(adalahBongkarTiang); jtm = jtm.filter(function (k) { return !adalahBongkarTiang(k); });
    var list = tiang.map(function (k) { return { n: tlabel[k] || k.replace('-', '.') + ' daN+E', s: 'Btg', q: tot[k], k: k }; })
      .concat(jtm.concat(jtr).map(function (k) { return { n: k, s: 'Unit', q: tot[k], k: k }; }))
      .concat(bongkar.map(function (k) { return { n: 'Bongkar tiang ' + k.slice(3), s: 'Btg', q: tot[k], k: k }; }));
    var kiri = list.slice(0, baris), kanan = list.slice(baris);
    var tidakDikenal = keys.filter(function (k) { return !isTiang(k) && !adalahBongkarTiang(k) && urut[base(k)] === undefined; });
    return { daftar: list, kiri: kiri, kanan: kanan, tidakDikenal: tidakDikenal };
  }

  /* ---------- Keterangan Tambahan ---------- */
  function rounddown(x) { return Math.floor(x + 1e-9); }
  function r2(x) { return Math.round(x * 100) / 100; }
  /* Panjang rute penghantar baru per jenis gawang, dibulatkan ke bawah ke meter penuh (rundown).
     kms selalu = meter bulat / 1000, jadi kms x 1000 tidak pernah menyisakan pecahan di Excel. */
  function ruteBulat(data) {
    var idx = indeks(data), rute = { JTM1: 0, JTM3: 0, JTR1: 0, JTR3: 0, UB1: 0, UB3: 0 };
    (data.gawang || []).forEach(function (g) {
      if (g.dihapus || g.status_aset === 'EKSISTING' || !(g.jenis in rute) || !idx.tiang[g.dari] || !idx.tiang[g.ke]) return;
      rute[g.jenis] += panjangPakai(g);
    });
    Object.keys(rute).forEach(function (k) { rute[k] = rounddown(rute[k]); });
    return rute;
  }
  /* Panjang kabel = rundown(meter rute x jumlah kawat x (1 + andongan)), sama persis dengan rumus RAB:
     ROUNDDOWN(ROUND(kms x kawat x 1000 x (1 + andongan), 6), 0). ROUND 6 desimal membuang galat pecahan
     (misal 200 x 1,015 = 202,99999999999997) sehingga aplikasi dan Excel selalu menghasilkan angka yang sama. */
  function kabel(meter, kawat, andongan) { return rounddown(Math.round(meter * kawat * (1 + andongan) * 1e6) / 1e6); }
  function keterangan(data, master) {
    var K = master.konstanta || {};
    var aA = K.andongan_aaac === undefined ? 0.015 : K.andongan_aaac;
    var aN = K.andongan_nfa === undefined ? 0.04 : K.andongan_nfa;
    var rute = ruteBulat(data);
    var trafo = (data.tiang || []).filter(function (t) { return !t.dihapus && Number(t.trafo_kva) > 0 && t.status_aset !== 'EKSISTING'; });
    var nT = trafo.length;
    var jarakJTM = rute.JTM1 + rute.JTM3 + rute.UB1 + rute.UB3;
    var jarakJTR = rute.JTR1 + rute.JTR3 + rute.UB1 + rute.UB3;
    // A3C: UB 1F = 1 kawat (netral bersama LVTC), JTM 1F = 2 kawat (fasa + netral), UB 3F = 3 kawat, JTM 3F = 4 kawat (3 fasa + netral)
    var a1 = kabel(rute.UB1, 1, aA);
    var a2 = kabel(rute.JTM1, 2, aA);
    var a3 = kabel(rute.UB3, 3, aA);
    var a4 = kabel(rute.JTM3, 4, aA);
    var jA = jarakJTM > 0 ? (K.jumper_a3c === undefined ? 3 : K.jumper_a3c) : 0;
    var subA = a1 + a2 + a3 + a4 + jA;
    var n2 = kabel(rute.JTR1 + rute.UB1, 1, aN);
    var n3 = kabel(rute.JTR3 + rute.UB3, 1, aN);
    var jtA = nT * (K.jumper_trafo_a3c === undefined ? 2 : K.jumper_trafo_a3c);
    var jtN = nT * (K.jumper_trafo_nfa === undefined ? 2 : K.jumper_trafo_nfa);
    var totA = subA + jtA;
    var kva = trafo.map(function (t) { return Number(t.trafo_kva); });
    var baris = [
      ['Total Jarak JTM', jarakJTM, 'ms', jarakJTM / 1000, 'kms'],
      ['Panjang AAAC 1 x 70 mm2', a1, 'm'],
      ['Panjang AAAC 2 x 70 mm2', a2, 'm'],
      ['Panjang AAAC 3 x 70 mm2', a3, 'm']
    ];
    if (a4 > 0) baris.push(['Panjang AAAC 3 x 70 + N 70 mm2', a4, 'm']);
    baris = baris.concat([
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
    ]);
    if (n3 > 0) baris.push(['Total Panjang NFA2X-T 3x70+N.70mm2', n3, 'm']);
    var calon = (data.rumah || []).filter(function (r) { return !r.dihapus && r.status === 'CALON'; });
    if (calon.length) {
      var va = calon.reduce(function (a, r) { return a + (Number(r.daya_va) || 0); }, 0);
      var iTrafo = baris.findIndex(function (b) { return /^Trafo :/.test(b[0]); });
      baris.splice(iTrafo + 1, 0, ['Calon pelanggan : ' + calon.length + ' rumah, ' + va.toLocaleString('id-ID') + ' VA', null, '']);
    }
    return {
      rute: rute, jarakJTM: jarakJTM, jarakJTR: jarakJTR, aaac1: a1, aaac2: a2, aaac3: a3, aaac4: a4,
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
      // satu set schoor = CE1-2/SE1-2 + F1-2 + CM2-12A/SM2-12A; jumlahnya harus sama supaya gambar dan RAB cocok
      var nSG = 0, nSF = 0, nSA = 0;
      (t.kons || []).forEach(function (x) { var q = Number(x.q) || 0; if (/^(CE|SE)\d/.test(x.k)) nSG += q; else if (/^F1-/.test(x.k)) nSF += q; else if (/^(CM|SM)2-12A/.test(x.k)) nSA += q; });
      if ((nSG || nSF || nSA) && !(nSG === nSF && nSF === nSA))
        out.push({ lv: 'warn', id: id, msg: nama + ': jumlah schoor tidak seragam (guy ' + nSG + ', anchor F1-2 ' + nSF + ', CM2-12A ' + nSA + '); gambar memakai ' + Math.max(nSG, nSF) + ' schoor' });
      if (Number(t.akurasi) > (K.gps_akurasi_maks || 15))
        out.push({ lv: 'warn', id: id, msg: nama + ': akurasi GPS ' + Math.round(t.akurasi) + ' m melebihi batas ' + (K.gps_akurasi_maks || 15) + ' m' });
      if (an.jtm && an.jtm.d === 1 && !(t.kons || []).some(function (x) { return /^(C|S)A5|^A6-N|^(C|S)A6|^(C|S)C[578]|^(C|S)B/.test(x.k); }) && t.status_aset !== 'EKSISTING')
        out.push({ lv: 'err', id: id, msg: nama + ': ujung JTM tanpa konstruksi dead end' });
      var ks = (t.kons || []).map(function (x) { return x.k; });
      if (ks.some(function (k) { return /^(CE|SE)\d/.test(k); }) && ks.indexOf('F1-2') < 0)
        out.push({ lv: 'warn', id: id, msg: nama + ': schoor tanpa anchor F1-2' });
      if (Number(t.trafo_kva) > 0 && !an.jtr) out.push({ lv: 'warn', id: id, msg: nama + ': trafo belum punya ruas JTR keluar' });
      if (Number(t.trafo_kva) > 0 && !an.jtm) out.push({ lv: 'err', id: id, msg: nama + ': trafo tidak terhubung ke JTM' });
      if (Number(t.trafo_kva) > 0 && !ks.some(function (k) { return /M2-11M/.test(k); }))
        out.push({ lv: 'err', id: id, msg: nama + ': trafo tanpa grounding CM2-11M' });
      ks.forEach(function (k) { if (!dikenal[k] && !adalahBongkarTiang(k)) out.push({ lv: 'err', id: id, msg: nama + ': kode ' + k + ' tidak ada di master' }); });
      if (t.ganti_id && !(data.tiang || []).some(function (x) { return x.id === t.ganti_id && x.dibongkar && !x.dihapus; }))
        out.push({ lv: 'warn', id: id, msg: nama + ': tiang eksisting yang diganti tidak ditemukan' });
    });
    // sambungan rumah (Standar Konstruksi Jateng & DIY, MA 24-2): SLP twisted maks 30 m per bentang,
    // tiang ke rumah terakhir maks 150 m, 1 tiang maks 5 SLP x 5 pelanggan seri
    var tiangTR = Object.keys(idx.tiang).map(function (k) { return idx.tiang[k]; }).filter(function (t) { return analisisTiang(t, idx).jtr; });
    var perTiang = {};
    (data.rumah || []).forEach(function (r) {
      if (r.dihapus || !(r.lat && r.lon) || !tiangTR.length) return;
      var best = null, dm = 1e12;
      tiangTR.forEach(function (t) { var d = jarak(t, r); if (d < dm) { dm = d; best = t; } });
      dm = Math.round(dm);
      perTiang[best.id] = (perTiang[best.id] || 0) + 1;
      var nm = 'Rumah ' + (r.no || r.nama || r.id);
      if (dm > (K.sr_maks || 150)) out.push({ lv: 'warn', id: r.id, msg: nm + ': ' + dm + ' m dari tiang JTR terdekat (' + best.no + '), melebihi batas SR ' + (K.sr_maks || 150) + ' m' });
      else if (dm > (K.slp_maks || 30)) out.push({ lv: 'info', id: r.id, msg: nm + ': ' + dm + ' m dari ' + best.no + ', lebih dari ' + (K.slp_maks || 30) + ' m: perlu SR seri lewat rumah lain atau tiang atap' });
    });
    Object.keys(perTiang).forEach(function (id) {
      if (perTiang[id] > 25) out.push({ lv: 'warn', id: id, msg: idx.tiang[id].no + ': ' + perTiang[id] + ' rumah terdekat, melebihi 5 SLP x 5 pelanggan seri per tiang' });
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
      if (adalahBongkarTiang(it.k)) return;
      var pindah = / \(pindah\)$/.test(it.k), b = it.k.replace(/ \((JTM|JTR|pindah)\)$/, ''), h = harga[b];
      if (!h) { tanpaHarga.push(b); return; }
      var gname = /^[CS]\d+-\d+/.test(b) ? 'Tiang' : 'Konstruksi';
      for (var i = pindah ? 2 : 0; i < 3; i++) grup[gname][i] += h[i] * it.q; // pindahan: jasa saja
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

  /* ---------- ekspor KML: tiang TM/TR dan jaringan JTM/JTR, untuk Google Earth / My Maps / QGIS ---------- */
  var KONDUKTOR = {
    JTM1: 'AAAC 70 mm² (A3C) 2 kawat', JTM3: 'AAAC 70 mm² (A3C) 3 kawat',
    JTR1: 'NFA2X-T 2x70+N.70 mm² (LVTC)', JTR3: 'NFA2X-T 3x70+N.70 mm² (LVTC)',
    UB1: 'AAAC 70 mm² 2 kawat + NFA2X-T 2x70+N.70 mm²', UB3: 'AAAC 70 mm² 3 kawat + NFA2X-T 3x70+N.70 mm²'
  };
  function ukuranTiang(t) {
    if (t.kode_tiang) return t.kode_tiang;
    var k = (t.kons || []).filter(function (x) { return /^[CS]\d+-\d+$/.test(x.k); })[0];
    return k ? k.k : '';
  }
  function fungsiTiang(adj) {
    var tm = adj.some(function (x) { return (JENIS[x.g.jenis] || {}).jtm; }), tr = adj.some(function (x) { return (JENIS[x.g.jenis] || {}).jtr; });
    return tm && tr ? 'TM+TR' : tm ? 'TM' : tr ? 'TR' : '-';
  }
  function kml(data, lokasi) {
    lokasi = lokasi || {};
    var idx = indeks(data);
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function ed(rows) { return '<ExtendedData>' + rows.map(function (r) { return '<Data name="' + esc(r[0]) + '"><value>' + esc(r[1]) + '</value></Data>'; }).join('') + '</ExtendedData>'; }
    function html(rows) { return '<description>' + esc('<table>' + rows.map(function (r) { return '<tr><td><b>' + esc(r[0]) + '</b></td><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>') + '</description>'; }
    function kord(t) { return Number(t.lon).toFixed(7) + ',' + Number(t.lat).toFixed(7) + ',0'; }
    // warna KML = aabbggrr
    var gaya = [['t_TM', 'ff0000ff'], ['t_TMTR', 'ff00a5ff'], ['t_TR', 'ff00b400'], ['t_EKS', 'ff808080']].map(function (g) {
      return '<Style id="' + g[0] + '"><IconStyle><color>' + g[1] + '</color><scale>0.9</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>';
    }).concat([['g_JTM', 'ff0000ff', 3], ['g_UB', 'ff00a5ff', 3], ['g_JTR', 'ff00b400', 2], ['g_EKS', 'ff808080', 2]].map(function (g) {
      return '<Style id="' + g[0] + '"><LineStyle><color>' + g[1] + '</color><width>' + g[2] + '</width></LineStyle></Style>';
    }));
    var tTM = [], tTR = [], gJTM = [], gJTR = [];
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id], f = fungsiTiang(idx.adj[id]), eks = t.status_aset === 'EKSISTING';
      var uk = ukuranTiang(t) || (eks ? 'Eksisting' : '-');
      var kons = (t.kons || []).filter(function (x) { return !/^[CS]\d+-\d+$/.test(x.k); }).map(function (x) { return (x.q > 1 ? x.q + ' ' : '') + x.k; }).join(', ');
      var rows = [['No tiang', t.no], ['Fungsi', f], ['Status', eks ? 'Eksisting' : 'Baru'], ['Ukuran tiang', uk], ['Material', t.material === 'BESI' ? 'Besi' : 'Beton'],
        ['Trafo', Number(t.trafo_kva) > 0 ? t.trafo_kva + ' kVA' : '-'], ['Konstruksi', kons || '-'],
        ['Latitude', Number(t.lat).toFixed(7)], ['Longitude', Number(t.lon).toFixed(7)]];
      var p = '<Placemark><name>' + esc(t.no) + '</name><styleUrl>#' + (eks ? 't_EKS' : f === 'TM+TR' ? 't_TMTR' : f === 'TR' ? 't_TR' : 't_TM') + '</styleUrl>' +
        html(rows) + ed(rows) + '<Point><coordinates>' + kord(t) + '</coordinates></Point></Placemark>';
      (f === 'TR' ? tTR : tTM).push([t.no, p]);
    });
    (data.gawang || []).forEach(function (g) {
      var a = idx.tiang[g.dari], b = idx.tiang[g.ke], j = JENIS[g.jenis];
      if (g.dihapus || !a || !b || !j) return;
      var pj = Math.round(panjangPakai(g) * 10) / 10, eks = g.status_aset === 'EKSISTING';
      var rows = [['Gawang', a.no + ' - ' + b.no], ['Jenis', j.nama], ['Konduktor', KONDUKTOR[g.jenis] || '-'], ['Status', eks ? 'Eksisting' : 'Baru'], ['Panjang (m)', pj]];
      var p = '<Placemark><name>' + esc(a.no + '-' + b.no + ' (' + pj + ' m)') + '</name><styleUrl>#' + (eks ? 'g_EKS' : j.jtm && j.jtr ? 'g_UB' : j.jtm ? 'g_JTM' : 'g_JTR') + '</styleUrl>' +
        html(rows) + ed(rows) + '<LineString><tessellate>1</tessellate><coordinates>' + kord(a) + ' ' + kord(b) + '</coordinates></LineString></Placemark>';
      (j.jtm ? gJTM : gJTR).push([a.no, p]);
    });
    function urut(x) { return x.sort(function (p, q) { return String(p[0]).localeCompare(String(q[0]), 'id', { numeric: true }); }).map(function (x) { return x[1]; }).join('\n'); }
    function folder(n, isi) { return isi.length ? '<Folder><name>' + esc(n) + ' (' + isi.length + ')</name>\n' + urut(isi) + '\n</Folder>' : ''; }
    var judul = [lokasi.dusun || lokasi.nama, lokasi.desa, lokasi.kecamatan, lokasi.kabupaten].filter(Boolean).join(', ') || 'Lokasi survei';
    return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>\n<name>' + esc(judul) + '</name>\n' +
      '<description>' + esc('Ekspor Aplikasi Survei Lisdes UP2K Jateng, ' + new Date().toLocaleString('id-ID')) + '</description>\n' + gaya.join('\n') + '\n' +
      [folder('Tiang TM', tTM), folder('Tiang TR', tTR), folder('Gawang JTM', gJTM), folder('Gawang JTR', gJTR)].filter(Boolean).join('\n') + '\n</Document></kml>\n';
  }

  /* ---------- rekap lokasi (format Data Lokasi / Rekap Material UP3 UP2K Jateng) ----------
   * Kebutuhan biaya mengikuti ringkasan di bawah sheet RAB template (Biaya MDU ... Biaya Gardu), termasuk PPN 11%.
   * Nilainya dihitung oleh mesin RAB (rab.js) lewat aturBiaya(); tanpa mesin RAB dipakai taksiran harga paket PRK. */
  var KB = 'Kebutuhan biaya (Rp, termasuk PPN 11%)';
  var hookBiaya = null;
  function aturBiaya(fn) { hookBiaya = typeof fn === 'function' ? fn : null; }
  var KOLOM_REKAP = [
    // [kunci, judul, kelompok, format]  format: t=teks, n=bilangan bulat, d3=3 desimal, rp=rupiah, k=koordinat
    ['tahap', 'Tahap', 'Identitas', 't'], ['tahun', 'Tahun roadmap', 'Identitas', 't'], ['up3', 'UP3', 'Identitas', 't'], ['ulp', 'ULP', 'Identitas', 't'],
    ['status_realisasi', 'Status', 'Identitas', 't'], ['anggaran', 'Rencana sumber anggaran', 'Identitas', 't'], ['kode_desa', 'Kode desa', 'Identitas', 't'],
    ['provinsi', 'Provinsi', 'Identitas', 't'], ['kabupaten', 'Kabupaten', 'Identitas', 't'], ['kecamatan', 'Kecamatan', 'Identitas', 't'], ['desa', 'Desa', 'Identitas', 't'],
    ['dusun', 'Dusun', 'Identitas', 't'], ['lon', 'X (bujur)', 'Koordinat lokasi', 'k'], ['lat', 'Y (lintang)', 'Koordinat lokasi', 'k'],
    ['jtm_kms', 'JTM (kms)', 'Volume', 'd3'], ['jtr_kms', 'JTR (kms)', 'Volume', 'd3'], ['gardu_kva', 'Gardu (kVA)', 'Volume', 'n'], ['capel', 'Jumlah calon pelanggan', 'Volume', 'n'],
    ['t14_350', 'Tiang Beton C14-350 daN + E (Btg)', 'Material', 'n'], ['t12_350', 'Tiang Beton C12-350 daN + E (Btg)', 'Material', 'n'],
    ['t12_200', 'Tiang Beton C12-200 daN + E (Btg)', 'Material', 'n'], ['t9_200', 'Tiang Beton C9-200 daN + E (Btg)', 'Material', 'n'],
    ['t_lain', 'Tiang ukuran lain (Btg)', 'Material', 'n'],
    ['trafo1', 'Trafo 1 Fase CSP 50 kVA (Bh)', 'Material', 'n'], ['trafo3', 'Trafo 3 Fase 50 kVA YNyn0 OD (Bh)', 'Material', 'n'],
    ['lvsb', 'LVSB;DIST;3P;400V;250A;2LINE;OD (unit)', 'Material', 'n'], ['fco', 'FCO Polimer (Bh)', 'Material', 'n'], ['la', 'LA Polimer 21 kV, 10 kA (Bh)', 'Material', 'n'],
    ['tumpu', 'Isolator tumpu 24 kV (Bh)', 'Material', 'n'], ['tarik', 'Isolator tarik 20 kV + dead end clamp 70-150 mm2 (Set)', 'Material', 'n'],
    ['aaac_m', 'AAAC 70 mm2 (Meter)', 'Material', 'n'], ['nfa3_m', 'NFA2X-T 3x70 + N 70 mm2 (Meter)', 'Material', 'n'], ['nfa2_m', 'NFA2X-T 2x70 + N 70 mm2 (Meter)', 'Material', 'n'],
    ['nyy_m', 'Cable NYY 1x70 mm2 0.6/1 kV (Meter)', 'Material', 'n'],
    ['penyulang', 'Nama penyulang', 'Sumber', 't'], ['jarak_eks_kms', 'Jarak dari jaringan eksisting (kms)', 'Sumber', 'd3'], ['gi', 'Dari GI/KIT', 'Sumber', 't'],
    ['b_mdu', 'Biaya MDU', KB, 'rp'], ['b_jtm', 'Biaya Jasa + Hdw JTM', KB, 'rp'], ['b_jtr', 'Biaya Jasa + Hdw JTR', KB, 'rp'],
    ['b_gardu', 'Biaya Jasa + Hdw Gardu', KB, 'rp'], ['b_slo_jtm', 'Biaya SLO JTM', KB, 'rp'], ['b_slo_gardu', 'Biaya SLO Gardu', KB, 'rp'], ['b_slo_jtr', 'Biaya SLO JTR', KB, 'rp'], ['b_slo', 'Biaya SLO total', KB, 'rp'],
    ['biaya_jtm', 'Biaya JTM (termasuk SLO JTM)', KB, 'rp'], ['biaya_jtr', 'Biaya JTR (termasuk SLO JTR)', KB, 'rp'], ['biaya_gardu', 'Biaya Gardu (termasuk SLO Gardu)', KB, 'rp'],
    ['b_total', 'Total (termasuk PPN 11%)', KB, 'rp'],
    ['status_survei', 'Status survei', 'Progres aplikasi', 't'], ['n_tiang', 'Jumlah tiang', 'Progres aplikasi', 'n'], ['n_rumah', 'Rumah tercatat', 'Progres aplikasi', 'n'],
    ['progres', 'Kelengkapan data (%)', 'Progres aplikasi', 'n'], ['n_catatan', 'Catatan wajib terbuka', 'Progres aplikasi', 'n'],
    ['vendor', 'Vendor TIBET', 'Pelaksanaan', 't'], ['penyedia', 'Penyedia jasa', 'Pelaksanaan', 't'], ['no_kr', 'No. KR/PK', 'Pelaksanaan', 't'], ['keterangan', 'Keterangan', 'Pelaksanaan', 't']
  ];
  var UP3_JATENG = ['KUDUS', 'SURAKARTA', 'YOGYAKARTA', 'MAGELANG', 'PURWOKERTO', 'TEGAL', 'SEMARANG', 'SALATIGA', 'KLATEN', 'PEKALONGAN', 'CILACAP', 'GROBOGAN', 'SUKOHARJO'];
  function ringkasLokasi(data, master) {
    var l = data.lokasi || {}, idx = indeks(data), kt = keterangan(data, master), K = master.konstanta || {};
    var info = {}; (master.kode || []).forEach(function (k) { info[k.k] = k; });
    var hargaT = {}; (master.tiang || []).forEach(function (k) { hargaT[k.k] = k.h; });
    var r = { lokasi_id: l.id, nama: l.nama || l.dusun || '', updated_at: l.updated_at || '', diubah_oleh: l.diubah_oleh || '' };
    ['tahap', 'tahun', 'up3', 'ulp', 'status_realisasi', 'anggaran', 'kode_desa', 'provinsi', 'kabupaten', 'kecamatan', 'desa', 'dusun', 'penyulang', 'jarak_eks_kms', 'gi', 'vendor', 'penyedia', 'no_kr', 'keterangan']
      .forEach(function (k) { r[k] = l[k] === undefined || l[k] === null ? '' : l[k]; });
    r.up3 = String(r.up3 || '').trim().toUpperCase();
    r.provinsi = r.provinsi || 'Jawa Tengah';
    var aktif = (data.tiang || []).filter(function (t) { return !t.dihapus && !t.dibongkar; });
    var awal = aktif.slice().sort(function (a, b) { return String(a.no).localeCompare(String(b.no), 'id', { numeric: true }); })[0];
    r.lat = awal ? Math.round(awal.lat * 1e6) / 1e6 : ''; r.lon = awal ? Math.round(awal.lon * 1e6) / 1e6 : '';
    r.jtm_kms = kt.jarakJTM / 1000; r.jtr_kms = kt.jarakJTR / 1000; // meter sudah bulat (rundown)
    r.gardu_kva = aktif.filter(function (t) { return t.status_aset !== 'EKSISTING'; }).reduce(function (s, t) { return s + (Number(t.trafo_kva) || 0); }, 0);
    var rumah = (data.rumah || []).filter(function (x) { return !x.dihapus; });
    r.capel = Number(l.capel_manual) > 0 ? Number(l.capel_manual) : rumah.filter(function (x) { return x.status === 'CALON'; }).length;
    ['t14_350', 't12_350', 't12_200', 't9_200', 't_lain', 'trafo1', 'trafo3', 'lvsb', 'fco', 'la', 'tumpu', 'tarik', 'nyy_m'].forEach(function (k) { r[k] = 0; });
    var PETA_T = { '14-350': 't14_350', '12-350': 't12_350', '12-200': 't12_200', '9-200': 't9_200' };
    var PETA_M = { tr1: 'trafo1', tr3: 'trafo3', lvsb: 'lvsb', fco: 'fco', la: 'la', tumpu: 'tumpu', tarik: 'tarik', nyy70: 'nyy_m' };
    var seg = { JTM: [0, 0, 0], JTR: [0, 0, 0], GARDU: [0, 0, 0] }; // [MDU, hardware, jasa]
    Object.keys(idx.tiang).forEach(function (id) {
      var t = idx.tiang[id], g = analisisTiang(t, idx).grup;
      (t.kons || []).forEach(function (it) {
        var kode = String(it.k).trim(), q = Number(it.q) || 0, mt = kode.match(/^[CS](\d+-\d+)/);
        if (adalahBongkarTiang(kode)) return;
        var sg = /^(G\d|M8)/.test(kode) ? 'GARDU' : ((/^(CJ|SJ|MJ)/.test(kode) || g === 'JTR') ? 'JTR' : 'JTM');
        if (mt) sg = Number(t.trafo_kva) > 0 ? 'GARDU' : (g === 'JTR' ? 'JTR' : 'JTM'); // tiang: bergardu → Gardu, memikul JTM → JTM, TR saja → JTR
        if (it.pindah) { var ep = info[kode]; if (ep && ep.h) seg[sg][2] += ep.h[2] * q; return; } // pindahan: jasa saja, tanpa material
        if (mt) {
          r[PETA_T[mt[1]] || 't_lain'] += q;
          var hT = hargaT['C' + mt[1]] || [0, 0, 0];
          seg[sg][0] += (hT[0] + hT[1]) * q; seg[sg][2] += hT[2] * q; // tiang beton dihitung sebagai MDU
          return;
        }
        var e = info[kode] || info[kode.replace(/ \((JTM|JTR)\)$/, '')];
        if (!e) return;
        if (e.m) Object.keys(e.m).forEach(function (k) { if (PETA_M[k]) r[PETA_M[k]] += e.m[k] * q; });
        if (e.h) { seg[sg][0] += e.h[0] * q; seg[sg][1] += e.h[1] * q; seg[sg][2] += e.h[2] * q; }
      });
    });
    r.aaac_m = kt.totalA3C; r.nfa2_m = kt.totalNFA2; r.nfa3_m = kt.nfa3 || 0;
    var P = master.penghantar || {}, up = P.upah_kms || {};
    seg.JTM[0] += kt.totalA3C * ((P['AAAC 70 mm2'] || {}).mat || 0);
    seg.JTR[0] += (kt.totalNFA2 + (kt.nfa3 || 0)) * ((P['NFA2X-T 2x70+N.70mm2'] || {}).mat || 0);
    seg.JTM[2] += (kt.rute.JTM1 * (up.JTM1 || 0) + kt.rute.UB1 * (up.UB1_A3C || 0) + kt.rute.JTM3 * (up.JTM3 || 0)) / 1000;
    seg.JTR[2] += ((kt.rute.JTR1 + kt.rute.UB1) * (up.JTR1 || 0) + (kt.rute.JTR3 + kt.rute.UB3) * (up.JTR3 || 0)) / 1000;
    var slo = (K.slo_persen === undefined ? 2.5 : K.slo_persen) / 100;
    r.b_mdu = Math.round(seg.JTM[0] + seg.JTR[0] + seg.GARDU[0]);
    r.b_jtm = Math.round(seg.JTM[1] + seg.JTM[2]); r.b_jtr = Math.round(seg.JTR[1] + seg.JTR[2]); r.b_gardu = Math.round(seg.GARDU[1] + seg.GARDU[2]);
    r.b_slo = Math.round((r.b_mdu + r.b_jtm + r.b_jtr + r.b_gardu) * slo);
    ['JTM', 'JTR', 'GARDU'].forEach(function (k) { var sb = seg[k][0] + seg[k][1] + seg[k][2], kk = k.toLowerCase(); r['rab_' + kk] = Math.round(sb); r['rab_slo_' + kk] = Math.round(sb * slo); r['b_slo_' + kk] = r['rab_slo_' + kk]; });
    r.biaya_jtm = Math.round((seg.JTM[0] + seg.JTM[1] + seg.JTM[2]) * (1 + slo));
    r.biaya_jtr = Math.round((seg.JTR[0] + seg.JTR[1] + seg.JTR[2]) * (1 + slo));
    r.biaya_gardu = Math.round((seg.GARDU[0] + seg.GARDU[1] + seg.GARDU[2]) * (1 + slo));
    // rincian untuk laporan: MDU, hardware, jasa per segmen (tidak ditulis ke sheet)
    r.b_hdw = Math.round(seg.JTM[1] + seg.JTR[1] + seg.GARDU[1]); r.b_jasa = Math.round(seg.JTM[2] + seg.JTR[2] + seg.GARDU[2]);
    r.seg = { JTM: seg.JTM.map(Math.round), JTR: seg.JTR.map(Math.round), GARDU: seg.GARDU.map(Math.round) }; r.slo_persen = slo * 100;
    r.b_total = r.b_mdu + r.b_jtm + r.b_jtr + r.b_gardu + r.b_slo;
    r.termasuk_ppn = false;
    if (hookBiaya) {
      try { var bR = hookBiaya(data); if (bR) Object.keys(bR).forEach(function (k) { r[k] = bR[k]; }); } catch (e) { r.galat_rab = String(e && e.message || e); }
    }
    var val = validasi(data, master), salah = {};
    val.forEach(function (v) { if (v.lv === 'err') salah[v.id] = 1; });
    r.status_survei = l.status || 'DRAF';
    r.tahun_program = tahunProgram(l);
    var pf = l.paraf || {}; if (typeof pf === 'string') { try { pf = JSON.parse(pf); } catch (e) { pf = {}; } }
    r.surveyor = l.surveyor || l.dibuat_oleh || ''; r.dibuat_oleh = l.dibuat_oleh || ''; r.catatan_status = l.catatan_status || ''; r.status_oleh = l.status_oleh || ''; var dg = pf.digambar || {}; r.drafter = dg.nama || (dg.otomatis ? dg.jabatan : '') || ''; // mode otomatis: nama akun ada di kolom jabatan
    r.tgl_survei = l.tgl_survei || l.created_at || '';
    r.n_tiang = aktif.length; r.n_rumah = rumah.length;
    r.n_catatan = val.filter(function (v) { return v.lv === 'err'; }).length;
    r.progres = aktif.length ? Math.round(aktif.filter(function (t) { return !salah[t.id]; }).length / aktif.length * 100) : 0;
    return r;
  }
  /* tahun program lokasi: isian tahun_program; data lama: tahun dibuat, lalu tahun roadmap, lalu tahun ini */
  function tahunProgram(l) {
    l = l || {};
    var t = Number(l.tahun_program); if (t >= 2000 && t <= 2100) return t;
    var c = waktu(l.created_at); if (c) return new Date(c).getFullYear();
    t = Number(l.tahun); if (t >= 2000 && t <= 2100) return t;
    return new Date().getFullYear();
  }
  /* rekap per UP3 seperti sheet Rekap Material UP3 */
  function rekapUP3(baris, saring) {
    var KEY = ['jtm_kms', 'jtr_kms', 'gardu_kva', 'capel', 'b_mdu', 'b_jtm', 'b_jtr', 'b_gardu', 'b_slo', 'b_slo_jtm', 'b_slo_jtr', 'b_slo_gardu', 'b_total', 'biaya_jtm', 'biaya_jtr', 'biaya_gardu',
      'rab_jtm', 'rab_jtr', 'rab_gardu', 'rab_slo_jtm', 'rab_slo_jtr', 'rab_slo_gardu',
      'rab_mdu', 'rab_hdw', 'rab_jasa', 'rab_slo', 'rab_jumlah', 'rab_ppn', 'rab_total', 't14_350', 't12_350', 't12_200', 't9_200', 't_lain',
      'aaac_m', 'fco', 'la', 'tumpu', 'tarik', 'trafo1', 'trafo3', 'lvsb', 'nfa3_m', 'nfa2_m', 'nyy_m'];
    var daftar = UP3_JATENG.slice(), per = {};
    baris.forEach(function (b) { var u = String(b.up3 || '').toUpperCase() || '(TANPA UP3)'; if (daftar.indexOf(u) < 0) daftar.push(u); });
    daftar.forEach(function (u) { per[u] = { up3: u, lokasi: 0 }; KEY.forEach(function (k) { per[u][k] = 0; }); });
    var total = { up3: 'TOTAL UID JATENG & DIY', lokasi: 0 }; KEY.forEach(function (k) { total[k] = 0; });
    baris.forEach(function (b) {
      if (saring && !saring(b)) return;
      var u = String(b.up3 || '').toUpperCase() || '(TANPA UP3)', o = per[u];
      o.lokasi++; total.lokasi++;
      KEY.forEach(function (k) { var v = Number(b[k]) || 0; o[k] += v; total[k] += v; });
    });
    var hasil = daftar.map(function (u) { return per[u]; }).filter(function (o) { return UP3_JATENG.indexOf(o.up3) >= 0 || o.lokasi; });
    [hasil, [total]].forEach(function (arr) { arr.forEach(function (o) { o.jtm_kms = Math.round(o.jtm_kms * 1000) / 1000; o.jtr_kms = Math.round(o.jtr_kms * 1000) / 1000; }); });
    return { baris: hasil, total: total };
  }

  /* ---------- penggabungan data antarperangkat ----------
   * Tiap tiang, gawang, dan rumah digabung per id: versi dengan updated_at terbaru menang.
   * Data yang dihapus tetap disimpan dengan tanda dihapus, jadi penghapusan ikut tersebar.
   * Dipakai di perangkat (saat membuka lokasi dan setelah kirim) dan di server (saat menyimpan). */
  function waktu(v) {
    if (v instanceof Date) return v.getTime();
    var n = Number(v);
    if (isFinite(n) && n > 0) return n;
    var d = Date.parse(v); return isNaN(d) ? 0 : d;
  }
  var ABAI_TT = { updated_at: 1, created_at: 1, kons: 1, foto_link: 1, tiang_terdekat: 1, jarak_tiang_m: 1, lokasi_id: 1, server_rev: 1, disinkron_at: 1, diubah_oleh: 1, diubah_at: 1 };
  function tandaTangan(o) {
    return JSON.stringify(Object.keys(o || {}).filter(function (k) { return !ABAI_TT[k] && k.charAt(0) !== '_'; }).sort().map(function (k) { return [k, o[k]]; }));
  }
  function gabungFoto(a, b) { var o = (a || []).slice(); (b || []).forEach(function (x) { if (o.indexOf(x) < 0) o.push(x); }); return o; }
  function gabungData(tujuan, sumber) {
    var hasil = { masuk: 0, lebih: 0 };
    if (!sumber) return hasil;
    ['tiang', 'gawang', 'rumah'].forEach(function (k) {
      tujuan[k] = tujuan[k] || [];
      var peta = {}, diSumber = {};
      tujuan[k].forEach(function (o) { peta[o.id] = o; });
      (sumber[k] || []).forEach(function (s) {
        if (!s || !s.id) return;
        diSumber[s.id] = 1;
        var t = peta[s.id];
        if (!t) { tujuan[k].push(s); peta[s.id] = s; hasil.masuk++; return; }
        var ws = waktu(s.updated_at), wt = waktu(t.updated_at);
        if (ws > wt) {
          var foto = t.foto;
          Object.keys(s).forEach(function (x) { t[x] = s[x]; }); // tetap objek yang sama agar formulir yang terbuka tidak basi
          if (Array.isArray(foto) || Array.isArray(s.foto)) t.foto = gabungFoto(s.foto, foto);
          hasil.masuk++;
        } else {
          if (wt > ws && tandaTangan(t) !== tandaTangan(s)) hasil.lebih++;
          if (Array.isArray(s.foto) && Array.isArray(t.foto)) t.foto = gabungFoto(t.foto, s.foto);
        }
      });
      tujuan[k].forEach(function (o) { if (!diSumber[o.id]) hasil.lebih++; });
    });
    if (sumber.lokasi && tujuan.lokasi) {
      var ls = waktu(sumber.lokasi.updated_at), lt = waktu(tujuan.lokasi.updated_at);
      if (ls > lt) { Object.keys(sumber.lokasi).forEach(function (x) { tujuan.lokasi[x] = sumber.lokasi[x]; }); hasil.masuk++; }
      else if (lt > ls && tandaTangan(tujuan.lokasi) !== tandaTangan(sumber.lokasi)) hasil.lebih++;
    }
    return hasil;
  }

  return {
    JENIS: JENIS, KONDUKTOR: KONDUKTOR, paketSchoor: paketSchoor, kunciKons: kunciKons, jtrS: jtrS, jtrLama: jtrLama, adalahBongkarTiang: adalahBongkarTiang, kml: kml, ukuranTiang: ukuranTiang, TRAFO: TRAFO, KVA: KVA, konstruksiTrafo: konstruksiTrafo, jarak: jarak, arah: arah, sudutBelok: sudutBelok, panjangPakai: panjangPakai, ruteBulat: ruteBulat, kabel: kabel,
    indeks: indeks, analisisTiang: analisisTiang, saran: saran, gabung: gabung, perbaruiSemua: perbaruiSemua,
    rekap: rekap, keterangan: keterangan, validasi: validasi, rab: rab, geojson: geojson,
    gabungData: gabungData, tandaTangan: tandaTangan, waktu: waktu,
    ringkasLokasi: ringkasLokasi, rekapUP3: rekapUP3, aturBiaya: aturBiaya, tahunProgram: tahunProgram, KOLOM_REKAP: KOLOM_REKAP, UP3_JATENG: UP3_JATENG
  };
})();
if (typeof module !== 'undefined') module.exports = Rules;
