/*
 * app.js — tampilan dan alur kerja PWA Survei Lisdes (versi 1.0).
 * Bergantung pada: Leaflet, CONFIG, MASTER, Rules, DB, Sync.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { doc: null, induk: null, jenis: 'JTM1', mode: 'gps', objek: 'tiang', geser: null, peta: null, lapis: null, tab: 'tPeta', gpsBatal: null };
  var JENIS = Rules.JENIS;
  var WARNA = { JTM1: '#e4002b', JTM3: '#7a0010', JTR1: '#1d6fd6', JTR3: '#16337a', UB1: '#7b2cbf', UB3: '#3c096c' };
  var STATUS = { DRAF: 'Draf survei', SURVEI_SELESAI: 'Survei selesai', DIGAMBAR: 'Digambar', DIPERIKSA: 'Diperiksa', DIKEMBALIKAN: 'Dikembalikan', DISETUJUI: 'Disetujui' };

  /* ---------- util ---------- */
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== undefined && attrs[k] !== null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function fmt(n, d) { return Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: d === undefined ? 2 : d, minimumFractionDigits: d === undefined ? 0 : d }); }
  function fmtHarga(v) { return Number(v || 0).toLocaleString('id-ID', { maximumFractionDigits: 3 }); }
  function rp(n) { return 'Rp' + fmt(n, 0); }
  var tTmr;
  function toast(t, aksi) {
    var e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(tTmr);
    if (aksi) e.appendChild(el('button', { class: 'toast-aksi', type: 'button', text: aksi.label, onclick: function () { e.hidden = true; clearTimeout(tTmr); aksi.fn(); } }));
    tTmr = setTimeout(function () { e.hidden = true; }, aksi ? (aksi.lama || 7000) : 3500);
  }
  function unduh(nama, isi, tipe) {
    if (dalamPratinjau()) { toast('Unduhan tidak tersedia di pratinjau ini. Di aplikasi terpasang tombol ini menyimpan berkas.'); return; }
    var b = isi instanceof Blob ? isi : new Blob([isi], { type: tipe || 'application/json' });
    var a = el('a', { href: URL.createObjectURL(b), download: nama }); document.body.appendChild(a); a.click(); a.remove();
  }
  /* dialog konfirmasi di dalam halaman (confirm() bawaan diblokir di beberapa tampilan) */
  function tanya(pesan, ya) {
    return new Promise(function (ok) {
      var latar = el('div', { class: 'tanya', role: 'alertdialog', 'aria-modal': 'true' });
      function tutup(v) { latar.remove(); ok(v); }
      latar.appendChild(el('div', { class: 'tanya-isi' }, [el('p', { text: pesan }), el('div', { class: 'aksi' }, [
        el('button', { class: 'btn', type: 'button', text: ya || 'Ya, lanjutkan', onclick: function () { tutup(true); } }),
        el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: function () { tutup(false); } })])]));
      document.body.appendChild(latar);
      latar.querySelector('button').focus();
    });
  }
  /* dialog dengan beberapa pilihan; hasil = nilai pilihan, atau null bila batal */
  function pilihan(pesan, daftar) {
    return new Promise(function (ok) {
      var latar = el('div', { class: 'tanya', role: 'alertdialog', 'aria-modal': 'true' });
      function tutup(v) { latar.remove(); ok(v); }
      latar.appendChild(el('div', { class: 'tanya-isi' }, [el('p', { text: pesan }), el('div', { class: 'aksi kolom' },
        daftar.map(function (d, i) { return el('button', { class: i ? 'btn sek' : 'btn', type: 'button', text: d[1], onclick: function () { tutup(d[0]); } }); })
          .concat([el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: function () { tutup(null); } })]))]));
      document.body.appendChild(latar);
      latar.querySelector('button').focus();
    });
  }
  var tanyaPilihan = pilihan; // dipakai di tempat yang punya variabel lokal bernama 'pilihan'
  function dalamPratinjau() { try { return window.self !== window.top; } catch (e) { return true; } }
  function show(v) {
    if (v !== 'vLok' && !$('vLok').hidden) Sync.kirimSegera(); // keluar dari lokasi: kirim perubahan yang belum terkirim
    ['vLogin', 'vHome', 'vLok', 'vRekap', 'vLaporan', 'vDjk', 'vRab', 'vHss'].forEach(function (x) { $(x).hidden = x !== v; });
    $('bBack').hidden = ['vLok', 'vRekap', 'vLaporan', 'vDjk', 'vRab', 'vHss'].indexOf(v) < 0;
    $('bInfoLok').hidden = v !== 'vLok';
    document.body.dataset.view = v;
    document.body.classList.toggle('masuk', v !== 'vLogin');
    document.querySelector('.bar').hidden = v === 'vLogin';
    navSamping({ vHome: 'home', vRekap: 'rekap', vLaporan: 'laporan', vDjk: 'djk', vRab: 'rab', vHss: 'hss' }[v] || S.tab);
    aturHakMenu(); navHp(v === 'vHome' ? 'home' : (v === 'vLaporan' || v === 'vDjk' ? 'laporan' : (v === 'vLok' ? S.tab : '')));
  }
  /* ---------- hak akses menu per peran ----------
   * ADMIN, VERIFIKATOR, MANAGER: semua menu. DRAFTER: semua kecuali Rekap Lokasi.
   * SURVEYOR: seperti drafter, dan menu Laporan hanya menampilkan lokasi hasil surveinya sendiri. */
  function peranSaya() { return String((Sync.sesi() || {}).peran || '').toUpperCase(); }
  function bolehMenu(m) { return m === 'rekap' ? ['ADMIN', 'VERIFIKATOR', 'MANAGER'].indexOf(peranSaya()) >= 0 : true; }
  function hanyaMilikSendiri() { return peranSaya() === 'SURVEYOR'; }
  function milikSaya(r) {
    var ses = Sync.sesi() || {}, e = String(ses.email || '').toLowerCase(), n = String(ses.nama || '').toLowerCase().trim();
    var pembuat = String(r.dibuat_oleh || '').toLowerCase(), sv = String(r.surveyor || '').toLowerCase().trim();
    if (!r._lokal && !pembuat) return true; // baris dari server sudah disaring server untuk surveyor
    return (e && (pembuat === e || sv === e)) || (n && sv === n);
  }
  function aturHakMenu() {
    var ok = bolehMenu('rekap');
    document.querySelectorAll('.side-nav [data-nav=rekap], #bKeRekap').forEach(function (b) { b.hidden = !ok; });
  }
  /* ---------- navigasi bawah versi HP ---------- */
  function navHp(aktif) {
    document.querySelectorAll('#navHp button').forEach(function (b) { b.classList.toggle('on', b.dataset.h === aktif); });
  }
  function lokasiTerakhir() { try { return localStorage.getItem('lisdes_lokasi_terakhir') || ''; } catch (e) { return ''; } }
  function keTabLokasi(tab) {
    if (S.doc) { if ($('vLok').hidden) show('vLok'); pilihTab(tab); return; }
    var id = lokasiTerakhir();
    if (id) { DB.get('docs', id).then(function (d) { if (d) bukaLokasi(id, tab); else { toast('Pilih lokasi survei dulu dari daftar.'); beranda(); } }); return; }
    toast('Pilih atau tambah lokasi survei dulu.'); beranda();
  }
  document.querySelectorAll('#navHp button').forEach(function (b) {
    b.addEventListener('click', function () {
      tutupSheet();
      var h = b.dataset.h;
      if (h === 'home') beranda();
      else if (h === 'tambah') { beranda(); setTimeout(function () { $('bBaru').click(); }, 60); }
      else if (h === 'laporan') halamanLaporan();
      else keTabLokasi(h);
    });
  });
  /* sidebar versi web */
  function inisial(n) { return String(n || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(function (x) { return x[0].toUpperCase(); }).join(''); }
  function navSamping(aktif) {
    document.querySelectorAll('.side-nav button').forEach(function (b) {
      var t = b.dataset.nav;
      b.disabled = ['home', 'rekap', 'laporan', 'djk', 'rab', 'hss'].indexOf(t) < 0 && !S.doc; // menu dasbor selalu aktif
      b.classList.toggle('on', t === aktif);
    });
    var ses = Sync.sesi(), u = $('sideUser'); u.innerHTML = '';
    if (ses) {
      u.appendChild(el('span', { class: 'ava', text: inisial(ses.nama) }));
      u.appendChild(el('span', { text: ses.nama }));
      u.appendChild(el('a', { href: '#', style: 'color:#ffd1e8', text: 'Keluar', onclick: function (e) { e.preventDefault(); Sync.keluar().then(halamanLogin); } }));
    }
  }
  document.querySelectorAll('.side-nav button').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.nav === 'rekap' && !bolehMenu('rekap')) { toast('Menu Rekap Lokasi hanya untuk admin dan verifikator.'); return; }
      if (b.dataset.nav === 'home') { tutupSheet(); beranda(); }
      else if (b.dataset.nav === 'rekap') { tutupSheet(); halamanRekap(); }
      else if (b.dataset.nav === 'laporan') { tutupSheet(); halamanLaporan(); }
      else if (b.dataset.nav === 'djk') { tutupSheet(); halamanDjk(); }
      else if (b.dataset.nav === 'rab') { tutupSheet(); halamanRab(); }
      else if (b.dataset.nav === 'hss') { tutupSheet(); halamanHss(); }
      else if (S.doc) pilihTab(b.dataset.nav);
    });
  });
  function tutupSheet() { $('sheet').hidden = true; $('sheetIsi').innerHTML = ''; $('sheetIsi').classList.remove('lebar'); }
  function bukaSheet(isi, lebar) { var s = $('sheetIsi'); s.innerHTML = ''; s.classList.toggle('lebar', !!lebar); s.appendChild(isi); $('sheet').hidden = false; s.scrollTop = 0; }
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) tutupSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') tutupSheet(); });

  /* ---------- status sinkron ---------- */
  function tampilStatus(s) {
    var b = $('bSync');
    b.classList.remove('warn');
    if (s.demo) { b.textContent = 'Mode demo'; return; }
    if (!s.online) { b.textContent = 'Luring' + (s.menunggu ? ' · ' + s.menunggu + ' antre' : ''); b.classList.add('warn'); return; }
    if (s.kedaluwarsa) { b.textContent = 'Login ulang' + (s.menunggu ? ' · ' + s.menunggu + ' antre' : ''); b.classList.add('warn'); return; }
    if (s.sedang) { b.textContent = 'Mengirim...'; return; }
    if (s.error) { b.textContent = 'Gagal kirim' + (s.menunggu ? ' · ' + s.menunggu + ' antre' : ''); b.classList.add('warn'); return; }
    b.textContent = s.menunggu ? s.menunggu + ' menunggu' : 'Tersinkron';
    b.title = s.terakhir ? 'Terakhir terkirim ' + new Date(s.terakhir).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
    if (s.menunggu) b.classList.add('warn');
  }
  Sync.onStatus(tampilStatus);
  $('bSync').addEventListener('click', function () {
    var s = Sync.status();
    if (s.demo) { toast('Mode demo: data hanya tersimpan di perangkat ini.'); return; }
    if (s.kedaluwarsa) {
      if (!s.online) { toast('Masa login habis, tetapi Anda tetap bisa bekerja. Data dikirim setelah login ulang saat ada sinyal.'); return; }
      tanya('Masa login sudah habis. Login ulang dengan akun Google untuk mengirim data. Data di perangkat ini tidak hilang.', 'Login ulang').then(function (ok) { if (ok) halamanLogin(); });
      return;
    }
    if (!s.online) { toast('Tidak ada sinyal. ' + (s.menunggu ? s.menunggu + ' data tersimpan aman dan dikirim otomatis saat sinyal kembali.' : 'Semua data tersimpan di perangkat.')); return; }
    if (s.error) toast('Kesalahan terakhir: ' + s.error + (s.berikut ? ' Dicoba lagi otomatis pukul ' + new Date(s.berikut).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + '.' : ''));
    Sync.kirim();
  });

  /* ---------- login ---------- */
  function halamanLogin() {
    show('vLogin'); $('hJudul').textContent = CONFIG.APP_NAME; $('hSub').textContent = 'PLN UP2K Jateng';
    var bt = $('belumTerhubung');
    if (!CONFIG.TERHUBUNG) {
      bt.hidden = false; bt.textContent = '';
      bt.appendChild(el('b', { text: 'Aplikasi belum terhubung ke server.' }));
      bt.appendChild(el('p', { text: 'Admin: isi API_URL dan GOOGLE_CLIENT_ID di file config.js pada repositori GitHub Pages, lalu buka ulang aplikasi. ' +
        'Kosong saat ini: ' + [!CONFIG.API_URL ? 'API_URL' : '', !CONFIG.GOOGLE_CLIENT_ID ? 'GOOGLE_CLIENT_ID' : ''].filter(Boolean).join(' dan ') + '.' }));
    } else bt.hidden = true;
    $('bDemo').hidden = !CONFIG.MODE_PENGEMBANG;
    Sync.pasangTombolGoogle($('gBtn'), function () { beranda(); Sync.kirim(); tawarkanDataUji(); }, function (e) { toast('Login gagal: ' + e.message); });
    var lama = Sync.sesi && Sync.sesi();
    if (lama && lama.kedaluwarsa) {
      // sudah pernah login: boleh lanjut bekerja tanpa sinyal, login ulang hanya untuk mengirim data
      var lanjut = $('bLanjutLuring') || el('button', { id: 'bLanjutLuring', class: 'btn besar', type: 'button' });
      lanjut.textContent = 'Lanjut kerja tanpa login (' + (lama.nama || lama.email) + ')';
      lanjut.onclick = function () { beranda(); };
      if (!lanjut.parentNode) $('gBtn').parentNode.insertBefore(lanjut, $('gBtn').nextSibling);
    }
    if (!navigator.onLine) toast(lama ? 'Tidak ada sinyal. Login ulang perlu internet; Anda tetap bisa lanjut bekerja.' : 'Tidak ada sinyal. Login pertama kali perlu internet sekali, setelah itu aplikasi bisa dipakai tanpa sinyal.');
  }
  $('bDemo').addEventListener('click', function () { Sync.loginDemo().then(beranda, function (e) { toast(e.message); }); });
  $('bContoh').hidden = !CONFIG.MODE_PENGEMBANG;

  /* lokasi yang dibuat saat uji coba mode demo belum pernah terkirim: tawarkan kirim ke server atas nama akun ini */
  function tawarkanDataUji() {
    var ses = Sync.sesi(); if (!ses || ses.demo) return;
    semuaDoc().then(function (dd) {
      var uji = dd.filter(function (d) { var l = d.lokasi; return !l.server_rev && (!l.dibuat_oleh || l.dibuat_oleh === 'demo@perangkat') && l.perihal !== 'Contoh data rekaan untuk mencoba aplikasi'; });
      var contohSaja = dd.filter(function (d) { return d.lokasi.perihal === 'Contoh data rekaan untuk mencoba aplikasi' && !d.lokasi.server_rev; });
      var tugas = Promise.all(contohSaja.map(function (d) { return DB.del('docs', d.lokasi.id); }));
      if (!uji.length) return tugas.then(function () { if (contohSaja.length) beranda(); });
      var nama = uji.map(function (d) { return d.lokasi.nama || d.lokasi.dusun || d.lokasi.id; }).slice(0, 5).join(', ') + (uji.length > 5 ? ', ...' : '');
      return tugas.then(function () {
        if (confirm('Ada ' + uji.length + ' lokasi dari masa uji coba yang hanya tersimpan di perangkat ini:\n' + nama +
          '\n\nKirim ke server atas nama ' + ses.email + '?\nOK = kirim, Batal = biarkan di perangkat (bisa dihapus manual).')) {
          return Promise.all(uji.map(function (d) {
            d.lokasi.dibuat_oleh = ses.email;
            if (!d.lokasi.surveyor || d.lokasi.surveyor === 'Mode demo') d.lokasi.surveyor = ses.nama;
            d.lokasi.updated_at = Date.now();
            return simpan(d);
          })).then(function () { Sync.kirim(); toast(uji.length + ' lokasi masuk antrean kirim.'); beranda(); });
        }
      });
    });
  }

  /* ---------- hapus lokasi ----------
   * Lokasi yang sudah ada di server dihapus di server (semua tab terkait, foto Drive ke Sampah) lalu di perangkat.
   * Lokasi yang belum pernah terkirim cukup dihapus dari perangkat. Perangkat lain menghapus salinannya
   * saat membuka beranda (daftar lokasiTerhapus). */
  function bolehHapusLokasi(r) {
    var p = peranSaya();
    if (adalahArsip(Number(r.tahun_program || Rules.tahunProgram(r))) && p !== 'ADMIN' && !Sync.modeDemo()) return false;
    if (['ADMIN', 'VERIFIKATOR', 'MANAGER'].indexOf(p) >= 0 || Sync.modeDemo()) return true;
    var e = String((Sync.sesi() || {}).email || '').toLowerCase();
    var milik = !r.dibuat_oleh || String(r.dibuat_oleh).toLowerCase() === e;
    return milik && ['DRAF', 'DIKEMBALIKAN'].indexOf(r.status_survei || 'DRAF') >= 0;
  }
  function bersihkanLokal(id) {
    return Promise.all([
      DB.del('docs', id),
      DB.hapusJika('foto', function (f) { return f && f.lokasi_id === id; }),
      DB.get('meta', 'antrean').then(function (q) { return DB.put('meta', 'antrean', (q || []).filter(function (x) { return x !== id; })); }),
      DB.get('meta', 'rabIdentitas').then(function (m) { if (m && m[id]) { delete m[id]; return DB.put('meta', 'rabIdentitas', m); } })
    ]).then(function () {
      // antrean foto: buang id foto yang berkasnya sudah tidak ada
      return DB.get('meta', 'antreanFoto').then(function (q) {
        return Promise.all((q || []).map(function (fid) { return DB.get('foto', fid).then(function (f) { return f ? fid : null; }); }))
          .then(function (ada) { return DB.put('meta', 'antreanFoto', ada.filter(Boolean)); });
      });
    }).then(function () {
      if (RAB.idn) delete RAB.idn[id];
      try { if (localStorage.getItem('lisdes_lokasi_terakhir') === id) localStorage.removeItem('lisdes_lokasi_terakhir'); } catch (e) {}
      if (S.doc && S.doc.lokasi.id === id) S.doc = null;
      return Sync.hitungAntrean().then(function () { tampilStatus(Sync.status()); });
    });
  }
  Sync.padaLokasiDihapus = function (id) { return bersihkanLokal(id); };
  function hapusLokasi(r) {
    var nama = r.nama || r.dusun || 'lokasi ini', diServer = Number(r.server_rev) > 0 || Number(r._revLokal) > 0 || r._lokal === false;
    if (diServer && !Sync.modeDemo() && (!navigator.onLine || !Sync.sesi() || Sync.sesi().kedaluwarsa)) {
      toast('Menghapus lokasi yang sudah ada di server butuh sinyal dan login aktif.'); return;
    }
    var rinci = [r.n_tiang ? r.n_tiang + ' tiang' : '', r.n_rumah ? r.n_rumah + ' rumah' : ''].filter(Boolean).join(', ');
    var pesan = 'Hapus permanen "' + nama + '"' + (r.desa ? ' (' + r.desa + ')' : '') + '?\n\n' +
      'Ikut terhapus: data lokasi, tiang, gawang, rumah' + (rinci ? ' (' + rinci + ')' : '') + ', konstruksi, foto, Gambar ABD, rekap biaya, dan isian RAB' +
      (diServer && !Sync.modeDemo() ? ', di server dan di semua perangkat. Foto di Google Drive dipindah ke Sampah.' : ' di perangkat ini (belum pernah terkirim ke server).') +
      '\n\nTindakan ini tidak bisa dibatalkan dari aplikasi.';
    tanya(pesan, 'Hapus permanen').then(function (ok) {
      if (!ok) return;
      var jalan = (diServer && !Sync.modeDemo()) ? Sync.api('hapusLokasi', { id: r.lokasi_id }) : Promise.resolve({ ok: true, lokal: true });
      toast('Menghapus ' + nama + '...');
      return jalan.then(function (h) {
        return bersihkanLokal(r.lokasi_id).then(function () {
          var n = h && h.hapus ? Object.keys(h.hapus).reduce(function (s, k) { return s + (Number(h.hapus[k]) || 0); }, 0) : 0;
          toast(nama + ' dihapus' + (n ? ' (' + n + ' baris di database' + (h.foto_drive ? ', ' + h.foto_drive + ' foto ke Sampah Drive' : '') + ')' : '') + '.');
          tutupSheet(); beranda();
        });
      });
    }).catch(function (e) { toast('Gagal menghapus: ' + e.message); });
  }
  /* Pencocokan perangkat dengan server (sumber kebenaran: tab Lokasi di server).
     - lokasi yang pernah tersimpan di server (server_rev > 0) tetapi sudah tidak ada di sana: dihapus dari perangkat,
       termasuk bila dihapus langsung di spreadsheet atau lewat pembersihan database (tanpa tanda hapus);
     - data contoh rekaan dibuang saat memakai akun sungguhan;
     - lokasi yang belum pernah terkirim (server_rev 0) tetap disimpan dan dikirim lewat antrean.
     Dijalankan saat membuka beranda, saat sinyal kembali, dan saat aplikasi dibuka lagi (paling sering tiap 20 detik). */
  var cocokTerakhir = 0, cocokJalan = null;
  function sinkronHapusan(paksa) {
    if (Sync.modeDemo() || !navigator.onLine || !Sync.sesi() || Sync.sesi().kedaluwarsa) return Promise.resolve(0);
    if (cocokJalan) return cocokJalan;
    if (!paksa && Date.now() - cocokTerakhir < 20000) return Promise.resolve(0);
    cocokTerakhir = Date.now();
    cocokJalan = semuaDoc().then(function (dd) {
      var contohRekaan = dd.filter(function (d) { return d.lokasi.perihal === 'Contoh data rekaan untuk mencoba aplikasi' || /^Contoh Dusun Sukamaju/.test(d.lokasi.nama || ''); });
      var periksa = dd.filter(function (d) { return Number(d.lokasi.server_rev) > 0 && contohRekaan.indexOf(d) < 0; });
      var tanya = periksa.length ? Sync.api('cekLokasi', { ids: periksa.map(function (d) { return d.lokasi.id; }) }) : Promise.resolve({ hilang: [] });
      return tanya.then(function (h) {
        var hilang = (h && h.hilang) || [];
        var buang = contohRekaan.map(function (d) { return d.lokasi.id; }).concat(hilang);
        if (!buang.length) return 0;
        return Promise.all(buang.map(bersihkanLokal)).then(function () {
          if (hilang.length) toast(hilang.length + ' lokasi yang sudah dihapus di server dibersihkan dari perangkat ini.');
          else if (Sync.sesi() && !Sync.sesi().demo) toast('Data contoh rekaan dibersihkan dari perangkat ini.');
          return buang.length;
        });
      });
    }, function () { return 0; }).catch(function () {
      // server lama tanpa cekLokasi: pakai daftar tanda hapus seperti sebelumnya
      return Sync.api('lokasiTerhapus', {}).then(function (daftar) {
        var ids = (daftar || []).map(function (x) { return x.lokasi_id; });
        return semuaDoc().then(function (dd) {
          var kena = dd.filter(function (d) { return ids.indexOf(d.lokasi.id) >= 0; });
          return Promise.all(kena.map(function (d) { return bersihkanLokal(d.lokasi.id); })).then(function () { return kena.length; });
        });
      }, function () { return 0; });
    }).then(function (n) { cocokJalan = null; return n; }, function () { cocokJalan = null; return 0; });
    return cocokJalan;
  }
  function segarkanSetelahCocok(n) {
    if (!n) return;
    if (!$('vHome').hidden) beranda(); else if (!$('vLaporan').hidden) halamanLaporan(); else if (!$('vDjk').hidden) halamanDjk();
  }
  window.addEventListener('online', function () { sinkronHapusan(true).then(segarkanSetelahCocok); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sinkronHapusan().then(segarkanSetelahCocok); });

  /* ---------- beranda ---------- */
  function semuaDoc() { return DB.all('docs').then(function (d) { return (d || []).sort(function (a, b) { return (b.lokasi.updated_at || 0) - (a.lokasi.updated_at || 0); }); }); }
  /* data rekap semua lokasi: hitungan perangkat + baris server (tab RekapLokasi), yang terbaru dipakai */
  /* baris lokasi tahun program terpilih (S.semuaTahun: tahun-tahun yang ada di data) */
  function muatBaris() {
    return muatBarisSemua().then(function (h) {
      var t = {}; h.baris.forEach(function (r) { t[Number(r.tahun_program || Rules.tahunProgram(r))] = 1; });
      S.semuaTahun = Object.keys(t).map(Number); isiPilihTahun();
      return { baris: h.baris.filter(sesuaiTahun), semua: h.baris, lokal: h.lokal, server: h.server };
    });
  }
  /* v1.8: ringkasan + biaya RAB tiap lokasi di perangkat diingat selama isinya dan harga tidak berubah,
     jadi membuka Beranda/Rekap/Laporan berulang kali tidak menghitung ulang semua lokasi */
  var CACHE_RINGKAS = {};
  function kunciRingkas(d) {
    var m = 0, n = 0;
    ['tiang', 'gawang', 'rumah'].forEach(function (k) { (d[k] || []).forEach(function (o) { n++; var w = Rules.waktu(o.updated_at); if (w > m) m = w; }); });
    return [d.lokasi.updated_at, d.lokasi.server_rev, d.lokasi.status, m, n, JSON.stringify(RAB.hss && RAB.hss.hss_tahun), JSON.stringify(RAB.idn[d.lokasi.id] || null), Object.keys(RAB.itemVersi).join(','), !!RAB.harga].join('|');
  }
  function ringkasDoc(d) {
    var k = kunciRingkas(d), c = CACHE_RINGKAS[d.lokasi.id];
    if (!c || c.k !== k) { c = CACHE_RINGKAS[d.lokasi.id] = { k: k, r: Rules.ringkasLokasi(d, MASTER) }; }
    return Object.assign({}, c.r);
  }
  /* baris server (rekapLokasi) dipakai ulang 60 detik saat berpindah menu; tombol Muat ulang dan kiriman baru memaksa ambil lagi */
  var CACHE_SERVER = { t: 0, sv: null };
  function muatBarisSemua() {
    return semuaDoc().then(function (lokal) {
      var baris = [], peta = {};
      lokal.forEach(function (d) {
        var r = ringkasDoc(d);
        r._lokal = true; r._revLokal = Number(d.lokasi.server_rev) || 0; r.updated_at = d.lokasi.updated_at;
        if (r.termasuk_ppn) { r._biaya = {}; KUNCI_BIAYA.forEach(function (k) { r._biaya[k] = r[k]; }); }
        baris.push(r); peta[r.lokasi_id] = r;
      });
      var hasil = { baris: baris, lokal: lokal, server: false };
      if (Sync.modeDemo() || !navigator.onLine || !Sync.sesi() || Sync.sesi().kedaluwarsa) return hasil;
      // sinyal lemah: tampilkan data perangkat dulu (maks. 5 detik menunggu), data server menyusul
      var terlambat = false;
      var st = Sync.status(), segar = CACHE_SERVER.sv && !S.paksaMuat && Date.now() - CACHE_SERVER.t < 60000 && (st.terakhir || 0) < CACHE_SERVER.t;
      S.paksaMuat = false;
      var minta = segar ? Promise.resolve(JSON.parse(JSON.stringify(CACHE_SERVER.sv))) : Sync.api('rekapLokasi', {}).then(function (sv) { CACHE_SERVER = { t: Date.now(), sv: sv }; return JSON.parse(JSON.stringify(sv || [])); });
      var dariServer = minta.then(function (sv) {
        hasil.server = true;
        (sv || []).forEach(function (x) {
          var l = peta[x.lokasi_id];
          if (!l) { x._lokal = false; baris.push(x); peta[x.lokasi_id] = x; return; }
          l.server_rev = x.server_rev;
          if (Rules.waktu(x.updated_at) > Rules.waktu(l.updated_at)) {
            var bLok = l._biaya; Object.keys(x).forEach(function (k) { l[k] = x[k]; }); l._lokal = true;
            // biaya tetap dari mesin RAB perangkat ini, sama dengan menu RAB
            if (bLok) Object.keys(bLok).forEach(function (k) { l[k] = bLok[k]; });
          }
        });
        return hasil;
      }, function (e) { // server versi lama tanpa rekapLokasi: pakai daftar ringkas
        if (!e || !e.code) return hasil; // jaringan putus/lemah: jangan menunggu permintaan kedua
        return Sync.ambilDaftar().then(function (list) {
          hasil.server = true;
          (list || []).forEach(function (x) {
            if (peta[x.id]) { peta[x.id].server_rev = x.server_rev; return; }
            baris.push({ lokasi_id: x.id, nama: x.nama, desa: x.desa, kecamatan: x.kecamatan, kabupaten: x.kabupaten, status_survei: x.status, n_tiang: x.jml_tiang, server_rev: x.server_rev, updated_at: x.updated_at, _lokal: false });
          });
          return hasil;
        }).catch(function () { return hasil; });
      });
      dariServer.then(function (h) {
        if (!terlambat || !h.server) return;
        S.baris = h.baris.filter(sesuaiTahun); // data server datang setelah tampilan awal: segarkan tampilan yang sedang terbuka
        h = { baris: S.baris };
        if (!$('vHome').hidden) { ringkasan(h.baris); tabelLokasi(); heroHp(h.baris); }
        else if (!$('vLaporan').hidden) isiLaporan();
      });
      return Promise.race([dariServer, new Promise(function (ok) { setTimeout(function () { terlambat = true; ok(hasil); }, 5000); })]);
    });
  }
  function beranda() {
    hentikanGpsHidup();
    S.doc = null; tutupSheet(); show('vHome');
    $('hJudul').textContent = 'Lokasi survei'; $('hSub').textContent = 'Program ' + tahunDipilih() + (adalahArsip(tahunDipilih()) ? ' (arsip)' : '') + ' · PLN UP2K Jateng';
    var ses = Sync.sesi();
    $('infoAkun').textContent = '';
    if (ses) $('infoAkun').appendChild(el('span', {}, [ses.nama + ' (' + ses.email + ') · ', el('a', { href: '#', onclick: function (e) { e.preventDefault(); Sync.keluar().then(halamanLogin); }, text: 'Keluar' })]));
    var sp = $('sapa'); sp.innerHTML = '';
    if (ses) sp.appendChild(el('span', { class: 'ava', text: inisial(ses.nama) }));
    if (ses) sp.appendChild(el('div', {}, [el('b', { text: 'Halo, ' + ses.nama }), el('span', { class: 'kecil', text: (ses.peran || '') + ' · ' + (ses.email || '') })]));
    muatBaris().then(function (h) {
      S.baris = h.baris;
      ringkasan(h.baris); tabelLokasi(); heroHp(h.baris); tugasBeranda(h.baris);
      // lokasi yang sudah diubah perangkat lain: ambil dan gabungkan, lalu segarkan
      var basi = h.baris.filter(function (r) { return r._lokal && (Number(r.server_rev) || 0) > (r._revLokal || 0); });
      if (basi.length) basi.reduce(function (p, r) { return p.then(function () { return tarikServer(r.lokasi_id, true); }); }, Promise.resolve())
        .then(function () { if (!S.doc && !$('vHome').hidden) beranda(); });
      // harga satuan atau isian RAB berubah di server: hitung ulang biaya
      Promise.all([segarkanRabLatar(), sinkronHapusan()]).then(function (x) {
        if ((x[0] || x[1]) && !S.doc && !$('vHome').hidden) beranda();
      });
    });
    Sync.hitungAntrean().then(function () { tampilStatus(Sync.status()); });
  }
  function panduanSurvei() {
    var langkah = [
      ['Tambah lokasi', 'Ketik nama dusun lalu pilih dari daftar usulan; desa, kecamatan, kabupaten, ULP, UP3 terisi otomatis. Bila muncul peringatan lokasi sudah ada, buka lokasi itu, jangan membuat baru.'],
      ['Simpan peta sebelum ke lapangan', 'Saat masih ada sinyal, buka lokasi lalu tekan tombol panah bawah di peta. Peta jalan dan citra satelit di sekitar lokasi tersimpan untuk dipakai tanpa sinyal.'],
      ['Tandai tiang', 'Pilih jenis ruas (JTM, JTR, atau UB), berdiri di titik tiang, tekan "Tandai tiang di sini" dan tunggu GPS terkunci. Di bawah pohon/atap rapat bisa memakai mode Plot lalu mengetuk peta.'],
      ['Gawang dan cabang', 'Tiang baru tersambung ke tiang induk (tertulis di "Induk"). Untuk mulai cabang, ketuk tiang asal lalu "Jadikan induk".'],
      ['Periksa tiang', 'Ketuk tiang untuk melihat saran konstruksi, mengambil foto, dan menulis catatan. Saran yang diganti wajib diberi alasan.'],
      ['Rumah calon pelanggan', 'Pilih "Rumah" di atas peta lalu tandai seperti tiang. Jarak ke tiang terdekat dihitung otomatis.'],
      ['Tanpa sinyal', 'Tetap bekerja seperti biasa. Data dan foto tersimpan di HP dan dikirim otomatis saat sinyal ada. Tombol di kanan atas menunjukkan berapa yang masih menunggu.'],
      ['Selesai', 'Buka Info lokasi lalu "Tandai survei selesai". Bila lokasi dikembalikan pemeriksa, catatan perbaikannya muncul di beranda.']
    ];
    var isi = el('div', { class: 'form panduan' }, [el('h2', { text: 'Panduan singkat survei' })]);
    var ol = el('ol'); langkah.forEach(function (x) { ol.appendChild(el('li', {}, [el('b', { text: x[0] }), el('span', { text: x[1] })])); });
    isi.appendChild(ol);
    isi.appendChild(el('p', { class: 'kecil', text: 'Simbol peta: merah = baru, hitam = eksisting, bersilang = dibongkar, kotak = tiang gardu. Angka di garis = panjang gawang (m), tampil saat peta diperbesar.' }));
    isi.appendChild(el('div', { class: 'aksi' }, [el('button', { class: 'btn', type: 'button', text: 'Tutup', onclick: tutupSheet })]));
    bukaSheet(isi);
  }
  /* ---------- kartu tugas per peran + kegiatan hari ini di perangkat (v1.8) ---------- */
  function tugasBeranda(baris) {
    var box = $('tugas'); if (!box) return; box.innerHTML = '';
    var per = Sync.modeDemo() ? 'ADMIN' : peranSaya(), daftar = [], judul = '', kosong = '';
    if (per === 'SURVEYOR') { judul = 'Perlu diperbaiki'; kosong = 'Tidak ada lokasi yang dikembalikan.'; daftar = baris.filter(function (r) { return r.status_survei === 'DIKEMBALIKAN' && milikSaya(r); }); }
    else if (per === 'DRAFTER') { judul = 'Menunggu digambar'; kosong = 'Tidak ada lokasi survei selesai yang menunggu digambar.'; daftar = baris.filter(function (r) { return r.status_survei === 'SURVEI_SELESAI'; }); }
    else if (per) { judul = 'Menunggu pemeriksaan'; kosong = 'Tidak ada lokasi yang menunggu diperiksa.'; daftar = baris.filter(function (r) { return r.status_survei === 'DIGAMBAR' || r.status_survei === 'DIPERIKSA'; }); }
    var kartu = el('div', { class: 'tugas-kartu' + (daftar.length ? ' ada' : '') }, [el('div', { class: 'tugas-judul' }, [el('b', { text: judul }), el('span', { class: 'badge', text: String(daftar.length) })])]);
    if (!daftar.length) kartu.appendChild(el('span', { class: 'kecil', text: kosong }));
    daftar.slice(0, 5).forEach(function (r) {
      kartu.appendChild(el('button', { class: 'tugas-item', type: 'button', onclick: function () { bukaLokasi(r.lokasi_id, 'tInfo'); } }, [
        el('b', { text: (r.nama || r.dusun || r.lokasi_id) + (r.desa ? ' · ' + r.desa : '') }),
        el('span', { class: 'kecil', text: [STATUS[r.status_survei] || r.status_survei, r.up3, r.status_oleh ? 'oleh ' + r.status_oleh : ''].filter(Boolean).join(' · ') }),
        r.status_survei === 'DIKEMBALIKAN' && r.catatan_status ? el('span', { class: 'tugas-catatan', text: r.catatan_status }) : null]));
    });
    if (daftar.length > 5) kartu.appendChild(el('span', { class: 'kecil', text: 'dan ' + (daftar.length - 5) + ' lokasi lain (lihat tabel Data lokasi).' }));
    box.appendChild(kartu);
    // kegiatan hari ini dan keadaan perangkat
    var hari = el('div', { class: 'tugas-kartu' }, [el('div', { class: 'tugas-judul' }, [el('b', { text: 'Hari ini di perangkat ini' })])]), isi = el('div', { class: 'tugas-angka' });
    hari.appendChild(isi); box.appendChild(hari);
    hari.appendChild(el('button', { class: 'btn sek kecil-btn', type: 'button', text: 'Panduan singkat survei', onclick: panduanSurvei }));
    var awalHari = new Date(); awalHari.setHours(0, 0, 0, 0); var t0 = awalHari.getTime();
    Promise.all([DB.all('docs'), DB.get('meta', 'antreanFoto'), DB.cari ? DB.cari('foto', function (f) { return f && f.gagal && !f.drive_id; }) : Promise.resolve([]), Sync.ruang()]).then(function (x) {
      var tg = 0, rm = 0;
      (x[0] || []).forEach(function (d) {
        (d.tiang || []).forEach(function (t) { if (!t.dihapus && Rules.waktu(t.created_at) >= t0) tg++; });
        (d.rumah || []).forEach(function (r) { if (!r.dihapus && Rules.waktu(r.created_at) >= t0) rm++; });
      });
      var antre = (x[1] || []).length, gagal = (x[2] || []).length, rg = x[3];
      [['Tiang ditandai', tg], ['Rumah ditandai', rm], ['Foto belum terkirim', antre]].forEach(function (a) {
        isi.appendChild(el('div', {}, [el('b', { text: fmt(a[1], 0) }), el('span', { text: a[0] })]));
      });
      if (gagal) hari.appendChild(el('div', { class: 'kecil peringatan-djk' }, [el('span', { text: gagal + ' foto ditolak server saat dikirim (' + ((x[2][0] || {}).v || {}).galat + '). Foto tetap aman di perangkat. ' }),
        el('button', { class: 'btn sek kecil-btn', type: 'button', text: 'Coba kirim lagi', onclick: function () { Sync.kirimUlangFotoGagal().then(function (n) { toast(n + ' foto dimasukkan lagi ke antrean kirim.'); beranda(); }); } })]));
      if (rg && rg.kuota) {
        var sisa = rg.kuota - rg.pakai, penuh = rg.pakai / rg.kuota > 0.8 || sisa < 300 * 1048576;
        hari.appendChild(el('span', { class: 'kecil' + (penuh ? ' peringatan-djk' : ''), text: 'Penyimpanan aplikasi: ' + fmt(rg.pakai / 1048576, 0) + ' MB terpakai' + (penuh ? '. Ruang hampir penuh: kirim data saat ada sinyal agar foto yang sudah di Drive diperkecil, dan kosongkan galeri/aplikasi lain.' : ', sisa cukup.') }));
      }
    });
  }
  /* kartu sapaan versi HP: donat progres survei + ringkasan singkat */
  function heroHp(baris) {
    var ses = Sync.sesi() || {}, box = $('hero'); box.innerHTML = '';
    var milik = hanyaMilikSendiri() ? baris.filter(milikSaya) : baris;
    var n = milik.length, selesai = milik.filter(function (r) { return SELESAI.indexOf(r.status_survei) >= 0; }).length, pct = n ? Math.round(selesai / n * 100) : 0;
    var draf = milik.filter(function (r) { return (r.status_survei || 'DRAF') === 'DRAF'; }).length;
    box.appendChild(el('div', { class: 'hero-atas' }, [el('div', {}, [el('span', { class: 'kecil', text: 'Halo,' }), el('b', { text: ses.nama || 'Petugas' })]), el('span', { class: 'chip-peran', text: (ses.peran || '').toLowerCase() || 'tamu' })]));
    var donat = el('div', { class: 'donat', style: '--p:' + pct }, [el('div', {}, [el('b', { text: pct + '%' }), el('span', { text: 'selesai' })])]);
    box.appendChild(el('div', { class: 'hero-isi' }, [donat, el('div', { class: 'hero-angka' }, [
      el('b', { text: n + ' lokasi survei' }), el('span', { class: 'kecil', text: selesai + ' selesai · ' + draf + ' masih draf' }),
      el('span', { class: 'kecil', text: fmt(jumlah(milik, 'n_tiang'), 0) + ' tiang · ' + fmt(jumlah(milik, 'capel'), 0) + ' calon pelanggan' })])]));
    box.appendChild(el('button', { class: 'btn-gradasi', type: 'button', text: '+ Tambah lokasi survei', onclick: function () { $('bBaru').click(); } }));
  }
  document.querySelectorAll('.menu-grid button').forEach(function (b) {
    b.addEventListener('click', function () {
      var m = b.dataset.hm;
      if (m === 'tambah') $('bBaru').click(); else if (m === 'laporan') halamanLaporan(); else keTabLokasi(m);
    });
  });
  $('bInfoLok').addEventListener('click', function () { if (S.doc) pilihTab('tInfo'); });
  function jumlah(baris, k) { return baris.reduce(function (s, r) { return s + (Number(r[k]) || 0); }, 0); }
  function rupiahSingkat(v) {
    if (v >= 1e9) return 'Rp ' + fmt(v / 1e9, 2) + ' M';
    if (v >= 1e6) return 'Rp ' + fmt(v / 1e6, 1) + ' jt';
    return 'Rp ' + fmt(v, 0);
  }
  var SELESAI = ['SURVEI_SELESAI', 'DIGAMBAR', 'DIPERIKSA', 'DISETUJUI'];
  function ringkasan(baris) {
    var n = baris.length, selesai = baris.filter(function (r) { return SELESAI.indexOf(r.status_survei) >= 0; }).length;
    var trafo = jumlah(baris, 'trafo1') + jumlah(baris, 'trafo3');
    var box = $('ringkas'); box.innerHTML = '';
    [['Lokasi', n, baris.filter(function (r) { return r._lokal; }).length + ' di perangkat ini'],
     ['Survei selesai', selesai + ' / ' + n, n ? Math.round(selesai / n * 100) + '% lokasi' : 'belum ada lokasi'],
     ['Tiang', fmt(jumlah(baris, 'n_tiang'), 0), 'tersurvei'],
     ['JTM', fmt(jumlah(baris, 'jtm_kms'), 3), 'kms'],
     ['JTR', fmt(jumlah(baris, 'jtr_kms'), 3), 'kms'],
     ['Gardu', fmt(jumlah(baris, 'gardu_kva'), 0) + ' kVA', trafo + ' trafo'],
     ['Calon pelanggan', fmt(jumlah(baris, 'capel'), 0), 'rumah'],
     ['RAB + PPN 11%', rupiahSingkat(jumlah(baris, 'b_total')), 'sama dengan menu RAB · ' + ((RAB.harga && RAB.harga.versi) || 'HSS')]
    ].forEach(function (x) {
      box.appendChild(el('div', { class: 'stat' }, [el('span', { text: x[0] }), el('b', { text: String(x[1]) }), el('i', { text: x[2] })]));
    });
  }
  /* ---------- Laporan hasil survei ---------- */
  S.lap = { q: '', up3: '', surveyor: '', status: '', hal: 1, per: 10, periode: '', dari: '', sampai: '' };
  /* tanggal survei sebuah baris laporan sebagai YYYY-MM-DD (waktu setempat): tgl_survei, atau perubahan terakhir bila kosong */
  function tglIso(ms) { var d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function tglSurveiBaris(r) {
    var v = r.tgl_survei || r.updated_at; if (!v) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v);
    var t = Rules.waktu(v); return t ? tglIso(t) : '';
  }
  /* rentang tanggal dari pilihan cepat */
  function rentangPeriode(p) {
    var k = new Date(), hari = tglIso(k.getTime());
    if (p === 'hari') return [hari, hari];
    if (p === '7') return [tglIso(k.getTime() - 6 * 864e5), hari];
    if (p === '30') return [tglIso(k.getTime() - 29 * 864e5), hari];
    if (p === 'bulan') return [tglIso(new Date(k.getFullYear(), k.getMonth(), 1).getTime()), hari];
    if (p === 'bulanlalu') return [tglIso(new Date(k.getFullYear(), k.getMonth() - 1, 1).getTime()), tglIso(new Date(k.getFullYear(), k.getMonth(), 0).getTime())];
    return null;
  }
  function teksPeriode(f) {
    if (!f.dari && !f.sampai) return '';
    if (f.dari && f.sampai) return f.dari === f.sampai ? 'tanggal survei ' + tglPanjang(f.dari) : 'tanggal survei ' + tglPanjang(f.dari) + ' s.d. ' + tglPanjang(f.sampai);
    return f.dari ? 'tanggal survei sejak ' + tglPanjang(f.dari) : 'tanggal survei sampai ' + tglPanjang(f.sampai);
  }
  function tglPendek(v) { var t = Rules.waktu(v); return t ? new Date(t).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'; }
  function tglPanjang(v) { var t = /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? new Date(v + 'T00:00:00').getTime() : Rules.waktu(v); return t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'; }
  function namaOrang(v) { v = String(v || ''); return v.indexOf('@') > 0 ? v.split('@')[0].replace(/[._]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }) : v; }
  function halamanLaporan() {
    S.doc = null; tutupSheet(); show('vLaporan');
    $('hJudul').textContent = 'Laporan'; $('hSub').textContent = 'Program ' + tahunDipilih() + (adalahArsip(tahunDipilih()) ? ' (arsip)' : '') + ' · laporan hasil survei per lokasi';
    $('isiLap').innerHTML = '<p class="kecil" style="padding:14px">Memuat data laporan...</p>';
    muatBaris().then(function (h) {
      S.baris = h.baris;
      var n = hanyaMilikSendiri() ? h.baris.filter(milikSaya).length : h.baris.length;
      $('infoLap').textContent = (hanyaMilikSendiri() ? 'Hanya lokasi hasil survei Anda · ' : '') + (h.server ? 'Data server dan perangkat ini' : 'Data di perangkat ini saja') + ' · ' + n + ' lokasi';
      saringLaporan(); isiLaporan();
    });
  }
  $('bLapMuat').addEventListener('click', function () { S.paksaMuat = true; halamanLaporan(); });
  $('bLapRekap').addEventListener('click', function () { cetakRekapDaftar(barisLaporan()); });
  function barisLaporan() {
    var dasar = (S.baris || []).filter(function (r) { return !hanyaMilikSendiri() || milikSaya(r); });
    var f = S.lap;
    if (f.dari || f.sampai) dasar = dasar.filter(function (r) { var t = tglSurveiBaris(r); return t && (!f.dari || t >= f.dari) && (!f.sampai || t <= f.sampai); });
    return saringBaris(dasar, S.lap).sort(function (a, b) {
      return String(a.up3 || '').localeCompare(String(b.up3 || '')) || String(a.desa || '').localeCompare(String(b.desa || '')) || String(a.nama || '').localeCompare(String(b.nama || ''));
    });
  }
  function saringLaporan() {
    var f = S.lap, sr = $('saringLap'), semua = S.baris || []; sr.innerHTML = '';
    var cari = el('input', { type: 'search', placeholder: 'Cari lokasi, desa, surveyor...', value: f.q, 'aria-label': 'Cari laporan' });
    cari.addEventListener('input', function () { f.q = this.value; f.hal = 1; isiLaporan(); });
    sr.appendChild(cari);
    sr.appendChild(pilihSaring('UP3', f.up3, Rules.UP3_JATENG.concat(nilaiUnik(semua, 'up3')).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).map(function (u) { return [u, u]; }), function (v) { f.up3 = v; f.hal = 1; isiLaporan(); }));
    if (!hanyaMilikSendiri()) sr.appendChild(pilihSaring('Surveyor', f.surveyor, nilaiUnik(semua, 'surveyor').map(function (u) { return [u, namaOrang(u)]; }), function (v) { f.surveyor = v; f.hal = 1; isiLaporan(); }));
    sr.appendChild(pilihSaring('Status', f.status, Object.keys(STATUS).map(function (k) { return [k, STATUS[k]]; }), function (v) { f.status = v; f.hal = 1; isiLaporan(); }));
    // saringan tanggal survei: pilihan cepat atau rentang bebas
    var inDari = el('input', { type: 'date', value: f.dari, 'aria-label': 'Tanggal survei dari', title: 'Tanggal survei dari', class: 'saring-tgl' });
    var inSampai = el('input', { type: 'date', value: f.sampai, 'aria-label': 'Tanggal survei sampai', title: 'Tanggal survei sampai', class: 'saring-tgl' });
    var rentang = el('span', { class: 'saring-rentang', hidden: f.periode !== 'pilih' }, [inDari, el('span', { class: 'kecil', text: 's.d.' }), inSampai]);
    var per = el('select', { 'aria-label': 'Periode tanggal survei', onchange: function () {
      f.periode = this.value; f.hal = 1;
      var rg = rentangPeriode(f.periode);
      if (rg) { f.dari = rg[0]; f.sampai = rg[1]; } else if (f.periode === '') { f.dari = ''; f.sampai = ''; }
      inDari.value = f.dari; inSampai.value = f.sampai; rentang.hidden = f.periode !== 'pilih';
      if (f.periode === 'pilih') inDari.focus();
      isiLaporan();
    } });
    [['', 'Tgl survei: semua'], ['hari', 'Hari ini'], ['7', '7 hari terakhir'], ['30', '30 hari terakhir'], ['bulan', 'Bulan ini'], ['bulanlalu', 'Bulan lalu'], ['pilih', 'Pilih rentang tanggal...']].forEach(function (o) { per.appendChild(el('option', { value: o[0], text: o[1], selected: o[0] === f.periode })); });
    function ubahRentang() {
      f.dari = inDari.value; f.sampai = inSampai.value;
      if (f.dari && f.sampai && f.dari > f.sampai) { var x = f.dari; f.dari = f.sampai; f.sampai = x; inDari.value = f.dari; inSampai.value = f.sampai; }
      f.hal = 1; isiLaporan();
    }
    inDari.addEventListener('change', ubahRentang); inSampai.addEventListener('change', ubahRentang);
    sr.appendChild(per); sr.appendChild(rentang);
  }
  function isiLaporan() {
    var f = S.lap, rows = barisLaporan(), box = $('isiLap'); box.innerHTML = '';
    var rk = $('ringkasLap'); rk.innerHTML = '';
    var selesaiLap = rows.filter(function (r) { return SELESAI.indexOf(r.status_survei) >= 0; }).length, per = teksPeriode(f);
    $('periodeLap').textContent = per ? 'Periode: ' + per.charAt(0).toUpperCase() + per.slice(1) + ' · ' + rows.length + ' lokasi' : '';
    [['Lokasi', rows.length, per ? 'pada periode terpilih' : 'sesuai saringan'], ['Survei selesai', selesaiLap + ' / ' + rows.length, 'status survei selesai ke atas'], ['Surveyor', nilaiUnik(rows, 'surveyor').length, 'petugas'], ['JTM', fmt(jumlah(rows, 'jtm_kms'), 3), 'kms'], ['JTR', fmt(jumlah(rows, 'jtr_kms'), 3), 'kms'],
     ['Trafo', fmt(jumlah(rows, 'gardu_kva'), 0) + ' kVA', fmt(jumlah(rows, 'trafo1') + jumlah(rows, 'trafo3'), 0) + ' unit'], ['Calon pelanggan', fmt(jumlah(rows, 'capel'), 0), 'rumah'],
     ['RAB + PPN 11%', rupiahSingkat(jumlah(rows, 'b_total')), 'termasuk PPN 11%']].forEach(function (x) {
      rk.appendChild(el('div', { class: 'stat' }, [el('span', { text: x[0] }), el('b', { text: String(x[1]) }), el('i', { text: x[2] })]));
    });
    if (!rows.length) { box.appendChild(el('div', { class: 'kosong', text: (S.baris || []).length ? 'Tidak ada lokasi yang cocok dengan saringan.' : 'Belum ada lokasi hasil survei.' })); $('halLap').innerHTML = ''; return; }
    var nHal = Math.max(1, Math.ceil(rows.length / f.per)); if (f.hal > nHal) f.hal = nHal;
    var awal = (f.hal - 1) * f.per, tampil = rows.slice(awal, awal + f.per);
    var tb = el('table', { class: 'tabel-lok tabel-lap' }), th = el('tr');
    ['No', 'Lokasi', 'UP3 / ULP', 'Surveyor', 'Status', 'Tgl survei', 'JTM (kms)', 'JTR (kms)', 'Trafo', 'Capel', 'RAB + PPN', ''].forEach(function (k, i) { th.appendChild(el('th', { scope: 'col', class: i >= 6 && i <= 10 ? 'angka' : '', text: k })); });
    tb.appendChild(el('thead', {}, [th]));
    var body = el('tbody');
    tampil.forEach(function (r, i) {
      var st = r.status_survei || 'DRAF', trf = (Number(r.trafo1) || 0) + (Number(r.trafo3) || 0);
      body.appendChild(el('tr', { class: r._lokal ? '' : 'jauh' }, [
        el('td', { 'data-label': 'No', class: 'kecil', text: String(awal + i + 1) }),
        el('td', { 'data-label': 'Lokasi' }, [el('b', { text: r.nama || r.dusun || 'Tanpa nama' }), el('span', { class: 'sub', text: [r.desa, r.kecamatan, r.kabupaten].filter(Boolean).join(' · ') || '-' })]),
        el('td', { 'data-label': 'UP3 / ULP' }, [el('b', { text: r.up3 || '-' }), el('span', { class: 'sub', text: r.ulp || '' })]),
        el('td', { 'data-label': 'Surveyor' }, [el('b', { text: namaOrang(r.surveyor) || '-' }), el('span', { class: 'sub', text: r.drafter ? 'Drafter: ' + r.drafter : '' })]),
        el('td', { 'data-label': 'Status' }, [el('span', { class: 'pil-status', style: '--w:' + (WARNA_STATUS[st] || '#999') }, [el('i'), STATUS[st] || st])]),
        el('td', { 'data-label': 'Tgl survei', class: 'kecil', text: tglPendek(r.tgl_survei || r.updated_at) }),
        el('td', { 'data-label': 'JTM (kms)', class: 'angka', text: fmt(Number(r.jtm_kms) || 0, 3) }),
        el('td', { 'data-label': 'JTR (kms)', class: 'angka', text: fmt(Number(r.jtr_kms) || 0, 3) }),
        el('td', { 'data-label': 'Trafo', class: 'angka', text: trf ? trf + ' / ' + fmt(Number(r.gardu_kva) || 0, 0) + ' kVA' : '-' }),
        el('td', { 'data-label': 'Capel', class: 'angka', text: fmt(Number(r.capel) || 0, 0) }),
        el('td', { 'data-label': 'RAB + PPN', class: 'angka', text: rp(Number(r.b_total) || 0) }),
        el('td', { class: 'aksi-baris' }, [el('button', { class: 'btn btn-cetak', type: 'button', 'aria-label': 'Cetak laporan ' + (r.nama || ''), onclick: function (e) { e.stopPropagation(); cetakLaporan(r.lokasi_id, e.currentTarget); } }, [ikon('M6 2h12v5H6zM4 8h16a2 2 0 012 2v7h-4v5H6v-5H2v-7a2 2 0 012-2zm4 9v3h8v-3z'), 'Cetak'])])
      ]));
    });
    tb.appendChild(body); box.appendChild(tb);
    var hl = $('halLap'); hl.innerHTML = '';
    hl.appendChild(el('span', { class: 'kecil', text: 'Menampilkan ' + (awal + 1) + '–' + (awal + tampil.length) + ' dari ' + rows.length }));
    if (nHal > 1) {
      var g = el('div', { class: 'hal-tombol' });
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal <= 1, text: '‹ Sebelumnya', onclick: function () { f.hal--; isiLaporan(); } }));
      g.appendChild(el('span', { class: 'kecil', text: 'Hal. ' + f.hal + ' / ' + nHal }));
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal >= nHal, text: 'Berikutnya ›', onclick: function () { f.hal++; isiLaporan(); } }));
      hl.appendChild(g);
    }
  }
  /* dokumen lengkap untuk laporan: dari perangkat, atau diambil dari server bila belum ada */
  function docLaporan(id) {
    return DB.get('docs', id).then(function (d) {
      if (d) return d;
      return tarikServer(id, false).then(function () { return DB.get('docs', id); });
    });
  }
  function cetakLaporan(id, tombol) {
    if (tombol) { tombol.disabled = true; }
    docLaporan(id).then(function (d) {
      if (tombol) tombol.disabled = false;
      if (!d) { toast('Data lengkap lokasi ini belum bisa diambil. Periksa koneksi lalu coba lagi.'); return; }
      Rules.perbaruiSemua(d, { netral: d.lokasi.netral });
      toast('Menyiapkan laporan dan gambar rencana...');
      return bahanLaporan(d).then(function (ek) {
        cetakHTML(laporanHTML(d, ek), 'Laporan Survei ' + (d.lokasi.dusun || d.lokasi.nama || ''));
      });
    }).catch(function (e) { if (tombol) tombol.disabled = false; toast('Gagal menyiapkan laporan: ' + e.message); });
  }
  /* foto selfie petugas, foto tiang awal, dan lembar gambar rencana untuk laporan */
  function fotoTerbaru(ids) {
    var urut = (ids || []).slice().reverse();
    return (function coba(i) { return i >= urut.length ? Promise.resolve(null) : fotoKecil(urut[i]).then(function (fx) { return fx || coba(i + 1); }); })(0);
  }
  function bahanLaporan(d) {
    var l = d.lokasi, tA = tiangAwalJaringan(d);
    return Promise.all([l.selfie ? fotoKecil(l.selfie).catch(function () { return null; }) : null, tA ? fotoTerbaru(tA.foto).catch(function () { return null; }) : null]).then(function (x) {
      var fa = null;
      if (tA) {
        fa = { id: tA.id, no: tA.no, lat: tA.lat, lon: tA.lon, akurasi: tA.akurasi };
        if (x[1]) { var m = x[1].meta || {}; fa.dataUrl = x[1].dataUrl; fa.lat = m.lat || tA.lat; fa.lon = m.lon || tA.lon; fa.waktu = [m.tanggal, m.jam].filter(Boolean).join(' ').replace(/^\w+, /, ''); }
      }
      var svg = [];
      try { svg = Lembar.halaman(docUntukLembar(d), MASTER, { judul: 'GAMBAR RENCANA', baris: CONFIG.BARIS_KOLOM_REKAP, noGambar: l.no_gambar || '1/1', fotoAwal: fa, halaman: 'auto', orientasi: 'auto', latar: null }); } catch (e) { svg = []; }
      return { selfie: x[0], lembar: svg };
    });
  }
  function cetakHTML(html, judul, mendatar) {
    var area = $('lapCetak'); area.innerHTML = html;
    var gaya = document.createElement('style'); gaya.id = 'gayaLapCetak'; gaya.textContent = '@page{size:A4 ' + (mendatar ? 'landscape' : 'portrait') + ';margin:12mm 12mm 14mm 12mm}@page mendatar{size:A4 landscape;margin:8mm}';
    document.head.appendChild(gaya);
    var judulLama = document.title; document.title = judul;
    document.body.classList.add('cetak-lap');
    var selesai = function () { document.body.classList.remove('cetak-lap'); document.title = judulLama; var g = $('gayaLapCetak'); if (g) g.remove(); window.removeEventListener('afterprint', selesai); };
    window.addEventListener('afterprint', selesai);
    var gb = area.querySelectorAll('img'), tunggu = [].map.call(gb, function (im) { return im.complete ? null : new Promise(function (ok) { im.onload = im.onerror = ok; }); }).filter(Boolean);
    Promise.all(tunggu).then(function () { setTimeout(function () { window.print(); if (dalamPratinjau()) setTimeout(selesai, 500); }, 60); });
  }
  function h(v) { return String(v === null || v === undefined ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* kop laporan: logo Danantara | nama unit pada pita biru miring | logo PLN, lalu pita lokasi */
  function kopLaporan(pita) {
    var K = CONFIG.KOP || {};
    // baris besar: PT PLN (PERSERO) + unit; baris kecil: nama panjang unit
    var u1 = ((K.baris1 || 'PT PLN (PERSERO)') + ' ' + (K.baris3 || 'UP2K PROVINSI JAWA TENGAH')).trim();
    var u2 = K.baris2 || 'Unit Pelaksana Proyek Ketenagalistrikan';
    u2 = u2.toLowerCase().replace(/(^|\s)(\w)/g, function (m, a, c) { return a + c.toUpperCase(); });
    var logo = function (L, kls) { return typeof L !== 'undefined' && L ? '<img class="' + kls + '" src="' + L.url + '" alt="">' : ''; };
    return '<header class="lp-kop2">' +
      '<div class="lp-kop2-atas">' + logo(typeof LOGO_DANANTARA !== 'undefined' ? LOGO_DANANTARA : null, 'lg-dan') + '<i class="lp-garis"></i>' +
      '<div class="lp-pita"><b>' + h(u1.trim()) + '</b><span>' + h(u2) + '</span></div><i class="lp-miring"></i><i class="lp-miring b"></i>' +
      '<i class="lp-garis"></i>' + logo(typeof LOGO_PLN !== 'undefined' ? LOGO_PLN : null, 'lg-pln') + '</div>' +
      (pita ? '<div class="lp-kop2-bawah"><i></i><span>' + h(pita) + '</span><i></i></div>' : '') +
      (K.alamat || K.kontak ? '<p class="lp-alamat">' + h([K.alamat, K.kontak].filter(Boolean).join(' · ')) + '</p>' : '') + '</header>';
  }
  function tbl(kepala, baris, kelas) {
    return '<table class="lp-t ' + (kelas || '') + '"><thead><tr>' + kepala.map(function (k) { return '<th' + (k.n ? ' class="n"' : '') + '>' + h(k.t || k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      baris.map(function (r) { var ci = 0; return '<tr' + (r.kls ? ' class="' + r.kls + '"' : '') + '>' + (r.sel || r).map(function (c) { var i = ci; ci += c && c.span ? c.span : 1; return '<td' + (kepala[i] && kepala[i].n ? ' class="n"' : '') + (c && c.span ? ' colspan="' + c.span + '"' : '') + '>' + h(c && c.v !== undefined ? c.v : c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  function laporanHTML(d, ek) {
    ek = ek || {};
    var l = d.lokasi, r = Rules.ringkasLokasi(d, MASTER), kt = Rules.keterangan(d, MASTER), rk = Rules.rekap(d, MASTER, 9999), val = Rules.validasi(d, MASTER);
    var info = {}; (MASTER.kode || []).forEach(function (k) { info[k.k] = k; });
    var pf = parafTampil(l);
    var aktif = (d.tiang || []).filter(function (t) { return !t.dihapus; }), baru = aktif.filter(function (t) { return t.status_aset !== 'EKSISTING'; });
    var rumah = (d.rumah || []).filter(function (x) { return !x.dihapus; }), calon = rumah.filter(function (x) { return x.status === 'CALON'; });
    var va = calon.reduce(function (a, x) { return a + (Number(x.daya_va) || 0); }, 0);
    var trafo = baru.filter(function (t) { return Number(t.trafo_kva) > 0; });
    var gw = (d.gawang || []).filter(function (g) { return !g.dihapus; });
    var awal = aktif.slice().sort(function (a, b) { return String(a.no).localeCompare(String(b.no), 'id', { numeric: true }); })[0];
    var no = 0, sec = function (t) { no++; return '<h2>' + String.fromCharCode(64 + no) + '. ' + h(t) + '</h2>'; };
    var o = kopLaporan('Lokasi: ' + ['Dusun ' + String(l.dusun || l.nama || '-').replace(/^(dusun|dukuh)\s+/i, ''), l.desa ? 'Desa ' + String(l.desa).replace(/^desa\s+/i, '') : ''].filter(Boolean).join(', '));
    o += '<div class="lp-judul"><h1>LAPORAN HASIL SURVEI LISTRIK PERDESAAN</h1></div>';
    // A. data lokasi
    var dua = function (pasang) { return '<table class="lp-kv">' + pasang.map(function (p) { return '<tr><th>' + h(p[0]) + '</th><td>' + h(p[1] || '-') + '</td><th>' + h(p[2]) + '</th><td>' + h(p[3] || '-') + '</td></tr>'; }).join('') + '</table>'; };
    o += sec('Data lokasi dan petugas') + dua([
      ['Dusun/Dukuh', l.dusun || l.nama, 'UP3', r.up3], ['Desa', l.desa, 'ULP', l.ulp], ['Kecamatan', l.kecamatan, 'Penyulang / GI', [l.penyulang, l.gi].filter(Boolean).join(' / ')],
      ['Kabupaten', l.kabupaten, 'Jarak dari jaringan eksisting', l.jarak_eks_kms ? fmt(l.jarak_eks_kms, 3) + ' kms' : ''], ['Provinsi', r.provinsi, 'Tahap / tahun', [l.tahap, l.tahun].filter(Boolean).join(' / ')],
      ['Kode desa', l.kode_desa, 'Sumber anggaran', l.anggaran], ['Koordinat tiang awal', awal ? fmt(awal.lat, 6) + ', ' + fmt(awal.lon, 6) : '', 'Status survei', STATUS[l.status] || l.status],
      ['Nama surveyor', namaOrang(r.surveyor), 'Tanggal survei', tglPanjang(r.tgl_survei)], ['Drafter (digambar)', namaDrafter(pf), 'Pemeriksa', (pf.diperiksa && pf.diperiksa.nama) || ''],
      ['No. gambar', l.no_gambar || '', 'Terakhir diubah', tglPendek(l.updated_at) + (l.diubah_oleh ? ' oleh ' + namaOrang(l.diubah_oleh) : '')]
    ]);
    // selfie petugas di sebelah tabel data lokasi
    var sf = ek.selfie, sm = (sf && sf.meta) || {};
    var kartu = '<figure class="lp-selfie">' + (sf ? '<img src="' + sf.dataUrl + '" alt="Selfie petugas">' : '<div class="lp-kosong">Belum ada foto selfie petugas</div>') +
      '<figcaption><b>Selfie petugas survei</b><span>' + h(namaOrang(r.surveyor) || '-') + '</span>' +
      (sf ? '<span>' + h([sm.tanggal, sm.jam].filter(Boolean).join(', ')) + '</span><span>' + h(sm.koordinat || '') + '</span>' : '') + '</figcaption></figure>';
    o = o.replace(/(<h2>A\. [^<]*<\/h2>)(<table class="lp-kv">[\s\S]*?<\/table>)$/, '$1<div class="lp-a">$2' + kartu + '</div>');
    if (l.perihal) o += '<p class="lp-cat"><b>Perihal:</b> ' + h(l.perihal) + '</p>';
    // B. rekap volume
    var rute = kt.rute || {};
    var vol = [
      ['Jaringan Tegangan Menengah (JTM)', fmt(kt.jarakJTM, 0), 'ms', fmt(kt.jarakJTM / 1000, 3) + ' kms'],
      ['   JTM 1 fasa / 3 fasa / UB', [rute.JTM1 || 0, rute.JTM3 || 0, (rute.UB1 || 0) + (rute.UB3 || 0)].map(function (x) { return fmt(x, 0); }).join(' / '), 'ms', ''],
      ['Jaringan Tegangan Rendah (JTR)', fmt(kt.jarakJTR, 0), 'ms', fmt(kt.jarakJTR / 1000, 3) + ' kms'],
      ['Trafo distribusi (baru)', trafo.length, 'unit', trafo.length ? trafo.map(function (t) { return t.no + ' ' + t.trafo_kva + ' kVA'; }).join(', ') : '-'],
      ['Kapasitas gardu', fmt(r.gardu_kva, 0), 'kVA', ''],
      ['Calon pelanggan', fmt(r.capel, 0), 'rumah', va ? 'daya ' + fmt(va, 0) + ' VA' : ''],
      ['Rumah tercatat (calon + sudah berlistrik)', rumah.length, 'rumah', ''],
      ['Tiang baru / eksisting', baru.length + ' / ' + (aktif.length - baru.length), 'batang', ''],
      ['Jumlah gawang', gw.length, 'gawang', '']
    ];
    o += sec('Rekap hasil survei') + tbl(['Uraian', { t: 'Volume', n: 1 }, 'Satuan', 'Keterangan'], vol.map(function (x) { return [x[0], x[1], x[2], x[3]]; }));
    // C. gambar rencana (halaman A4 mendatar)
    var lb = ek.lembar || [];
    o += '<section class="lp-gbr">' + sec('Gambar rencana') + (lb.length ? lb.map(function (sv, i) { return '<div class="lp-lembar' + (i ? ' lanjut' : '') + '">' + sv + '</div>'; }).join('') : '<p class="lp-cat">Gambar belum bisa dibuat: belum ada tiang.</p>') + '</section>';
    // D. rincian MDU
    var mdu = [['Tiang beton C14-350 daN + E', r.t14_350, 'btg'], ['Tiang beton C12-350 daN + E', r.t12_350, 'btg'], ['Tiang beton C12-200 daN + E', r.t12_200, 'btg'], ['Tiang beton C9-200 daN + E', r.t9_200, 'btg'],
      ['Tiang ukuran lain', r.t_lain, 'btg'], ['Trafo 1 fasa CSP 50 kVA', r.trafo1, 'bh'], ['Trafo 3 fasa 50 kVA YNyn0 OD', r.trafo3, 'bh'], ['LVSB distribusi 3P 400 V 250 A 2 line', r.lvsb, 'unit'],
      ['FCO polimer', r.fco, 'bh'], ['Lightning arrester polimer 21 kV 10 kA', r.la, 'bh'], ['Isolator tumpu 24 kV', r.tumpu, 'bh'], ['Isolator tarik 20 kV + dead end clamp 70–150 mm²', r.tarik, 'set'],
      ['Penghantar AAAC 70 mm²', r.aaac_m, 'm'], ['Kabel NFA2X-T 3x70 + N70 mm² (LVTC)', r.nfa3_m, 'm'], ['Kabel NFA2X-T 2x70 + N70 mm² (LVTC)', r.nfa2_m, 'm'], ['Kabel NYY 1x70 mm² 0,6/1 kV', r.nyy_m, 'm']]
      .filter(function (x) { return Number(x[1]) > 0; }).map(function (x, i) { return [i + 1, x[0], x[2], fmt(x[1], 0)]; });
    o += sec('Rincian Material Distribusi Utama (MDU)') + (mdu.length ? tbl(['No', 'Material', 'Satuan', { t: 'Volume', n: 1 }], mdu) : '<p class="lp-cat">Belum ada MDU yang terhitung.</p>');
    // E. RAB
    var sg = r.seg || { JTM: [0, 0, 0], JTR: [0, 0, 0], GARDU: [0, 0, 0] }, nmSeg = { JTM: 'Jaringan Tegangan Menengah (JTM)', JTR: 'Jaringan Tegangan Rendah (JTR)', GARDU: 'Gardu distribusi' };
    var persenSlo = r.slo_persen || 2.5, jml = [0, 0, 0, 0];
    var rab = ['JTM', 'JTR', 'GARDU'].map(function (k) {
      var x = sg[k], kk = k.toLowerCase(), sl = r['rab_slo_' + kk] !== undefined && r['rab_slo_' + kk] !== '' ? Number(r['rab_slo_' + kk]) : Math.round((x[0] + x[1] + x[2]) * persenSlo / 100);
      jml[0] += x[0]; jml[1] += x[1]; jml[2] += x[2]; jml[3] += sl;
      return [nmSeg[k], rp(x[0]), rp(x[1]), rp(x[2]), rp(sl), rp(x[0] + x[1] + x[2] + sl)];
    });
    var sub = jml[0] + jml[1] + jml[2], slo = jml[3], dpp = Number(r.rab_jumlah) || (sub + slo), ppn = r.rab_ppn !== undefined && r.rab_ppn !== '' ? Number(r.rab_ppn) : Math.round(dpp * 0.11);
    rab.push({ kls: 'jml', sel: ['Jumlah', rp(jml[0]), rp(jml[1]), rp(jml[2]), rp(slo), rp(dpp)] });
    rab.push({ kls: 'sub', sel: [{ v: 'PPN 11%', span: 5 }, rp(ppn)] });
    rab.push({ kls: 'tot', sel: [{ v: 'TOTAL ESTIMASI RAB (termasuk PPN)', span: 5 }, rp(Number(r.rab_total) || (dpp + ppn))] });
    o += sec('Kebutuhan biaya (RAB indikatif)') + '<table class="lp-t lp-rab"><thead><tr><th>Uraian</th><th class="n">MDU</th><th class="n">Hardware</th><th class="n">Jasa</th><th class="n">SLO ' + h(fmt(persenSlo, 1)) + '%</th><th class="n">Jumlah</th></tr></thead><tbody>' +
      rab.map(function (x) { var sel = x.sel || x; return '<tr' + (x.kls ? ' class="' + x.kls + '"' : '') + '>' + sel.map(function (c, i) { return '<td' + (c && c.span ? ' colspan="' + c.span + '"' : '') + (i > 0 || (c && c.span) ? ' class="n"' : '') + '>' + h(c && c.v !== undefined ? c.v : c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' +
      (r.termasuk_ppn ? '<p class="lp-cat">Dihitung dengan format RAB UP2K Jateng (sama dengan menu RAB) dan Harga Satuan ' + h(r.hss_versi || '') + '. Pengelompokan: tiang bergardu masuk Gardu, tiang JTM (termasuk JTM + JTR underbuilt) masuk JTM, tiang TR saja masuk JTR; SLO dibagi sebanding biaya tiap bagian. Ringkasan di bawah sheet RAB Excel tetap mengikuti blok template.</p>'
        : '<p class="lp-cat">Harga satuan dari Standar Konstruksi PRK 2019 (paket MDU, hardware, jasa). Angka ini estimasi dari data survei dan belum menggantikan RAB resmi.</p>');
    // F. catatan
    var err = val.filter(function (v) { return v.lv === 'err'; }), warn = val.filter(function (v) { return v.lv === 'warn'; });
    o += sec('Catatan pemeriksaan data') + (val.length ? '<p class="lp-cat">' + err.length + ' perlu diperbaiki, ' + warn.length + ' perlu diperiksa, ' + (val.length - err.length - warn.length) + ' catatan.</p><ul class="lp-ul">' +
      err.concat(warn).slice(0, 12).map(function (v) { return '<li class="' + v.lv + '">' + h(v.msg) + '</li>'; }).join('') + (err.length + warn.length > 12 ? '<li>... dan ' + (err.length + warn.length - 12) + ' lainnya</li>' : '') + '</ul>' : '<p class="lp-cat">Tidak ada catatan. Data lengkap.</p>') +
      (l.keterangan ? '<p class="lp-cat"><b>Keterangan:</b> ' + h(l.keterangan) + '</p>' : '');
    // tanda tangan
    var ttd = [['Surveyor', namaOrang(r.surveyor), ''], ['Diperiksa', (pf.diperiksa && pf.diperiksa.nama) || '', (pf.diperiksa && pf.diperiksa.jabatan) || 'TL Konstruksi Lisdes'], ['Mengetahui', (pf.disetujui && pf.disetujui.nama) || '', (pf.disetujui && pf.disetujui.jabatan) || 'Manager UP2K']];
    o += '<div class="lp-ttd"><p>' + h(l.kabupaten || '') + (l.kabupaten ? ', ' : '') + h(tglPanjang(new Date().toISOString().slice(0, 10))) + '</p><div>' +
      ttd.map(function (t) { return '<section><span>' + h(t[0]) + ',</span><i>' + h(t[2]) + '</i><b>' + h(t[1] || '(.................................)') + '</b></section>'; }).join('') + '</div></div>';
    o += '<footer class="lp-kaki">Dicetak dari Aplikasi Survei Lisdes UP2K Jateng · ' + h(new Date().toLocaleString('id-ID')) + '</footer>';
    return '<article class="lp">' + o + '</article>';
  }
  function cetakRekapDaftar(rows) {
    if (!rows.length) { toast('Tidak ada lokasi untuk dicetak.'); return; }
    var t = [0, 0, 0, 0, 0];
    var isi = rows.map(function (r, i) {
      t[0] += Number(r.jtm_kms) || 0; t[1] += Number(r.jtr_kms) || 0; t[2] += Number(r.gardu_kva) || 0; t[3] += Number(r.capel) || 0; t[4] += Number(r.b_total) || 0;
      return [i + 1, (r.nama || r.dusun || '') + (r.desa ? ', ' + r.desa : ''), r.kecamatan || '', r.up3 || '', namaOrang(r.surveyor), STATUS[r.status_survei] || r.status_survei || '', tglPendek(r.tgl_survei || r.updated_at), fmt(r.jtm_kms, 3), fmt(r.jtr_kms, 3), fmt(r.gardu_kva, 0), fmt(r.capel, 0), rp(r.b_total)];
    });
    var nSelesai = rows.filter(function (r) { return SELESAI.indexOf(r.status_survei) >= 0; }).length;
    isi.push({ kls: 'tot', sel: [{ v: 'TOTAL ' + rows.length + ' LOKASI (' + nSelesai + ' SURVEI SELESAI)', span: 7 }, fmt(t[0], 3), fmt(t[1], 3), fmt(t[2], 0), fmt(t[3], 0), rp(t[4])] });
    var f = S.lap, sar = [teksPeriode(f) && teksPeriode(f).charAt(0).toUpperCase() + teksPeriode(f).slice(1), f.up3 && 'UP3 ' + f.up3, f.surveyor && 'Surveyor ' + namaOrang(f.surveyor), f.status && STATUS[f.status], f.q && '"' + f.q + '"'].filter(Boolean).join(' · ');
    var html = '<article class="lp">' + kopLaporan('Rekap laporan hasil survei Lisdes') + '<div class="lp-judul"><h1>REKAP LAPORAN HASIL SURVEI LISDES</h1><p>' + h(sar || 'Semua lokasi') + ' · per ' + h(tglPanjang(new Date().toISOString().slice(0, 10))) + '</p></div>' +
      tbl(['No', 'Lokasi', 'Kecamatan', 'UP3', 'Surveyor', 'Status', 'Tgl survei', { t: 'JTM (kms)', n: 1 }, { t: 'JTR (kms)', n: 1 }, { t: 'Gardu (kVA)', n: 1 }, { t: 'Capel', n: 1 }, { t: 'RAB + PPN', n: 1 }], isi, 'lp-kecil') +
      '<p class="lp-cat">RAB termasuk PPN 11% (MDU + hardware + jasa + SLO + PPN), dihitung dengan format RAB UP2K Jateng dan Harga Satuan ' + h((RAB.harga && RAB.harga.versi) || '') + '.</p><footer class="lp-kaki">Dicetak dari Aplikasi Survei Lisdes UP2K Jateng · ' + h(new Date().toLocaleString('id-ID')) + '</footer></article>';
    cetakHTML(html, 'Rekap Laporan Survei Lisdes', true);
  }
  var WARNA_STATUS = { DRAF: '#e9b949', SURVEI_SELESAI: '#2bb3a0', DIGAMBAR: '#3f8fd2', DIPERIKSA: '#7a6fd6', DIKEMBALIKAN: '#e46a5e', DISETUJUI: '#1e7f4f' };
  /* ---------- Rekap Lokasi: Data Lokasi dan Rekap Material UP3 ---------- */
  S.rk = { tab: 'lokasi', tahap: '', up3: '', q: '' };
  var KOL_MAT = [ // kolom sheet Rekap Material UP3: [kunci, judul bawah, kelompok tengah]
    ['t14_350', '14M-350', 'TIANG'], ['t12_350', '12M-350', 'TIANG'], ['t12_200', '12M-200', 'TIANG'], ['t9_200', '9M-200', 'TIANG'],
    ['aaac_m', 'A3C 70 (m)'], ['fco', 'FCO'], ['la', 'Arrester'], ['tumpu', 'Isolator Tumpu 20kv'], ['tarik', 'Isolator Tarik 20kv'],
    ['trafo1', 'TRAFO 1 PH 50 KVA'], ['trafo3', 'TRAFO 3 PH 50 KVA'], ['lvsb', 'LVSB;DIST;3P;400V;250A;2LINE'],
    ['nfa3_m', 'LVTC 3x70+N70 mm² (m)', 'KONDUKTOR TR'], ['nfa2_m', 'LVTC 2x70+N70 mm² (m)', 'KONDUKTOR TR'], ['nyy_m', 'CABLE PWR;NYY;1X70mm2', 'KONDUKTOR TR']];
  var KOL_RAB = [['b_mdu', 'Biaya MDU'], ['b_jtm', 'Biaya Jasa + Hdw JTM'], ['b_jtr', 'Biaya Jasa + Hdw JTR'], ['b_gardu', 'Biaya Jasa + Hdw Gardu'],
    ['b_slo_jtm', 'Biaya SLO JTM'], ['b_slo_jtr', 'Biaya SLO JTR'], ['b_slo_gardu', 'Biaya SLO Gardu'], ['b_total', 'TOTAL (termasuk PPN 11%)'],
    ['biaya_jtm', 'Total JTM'], ['biaya_jtr', 'Total JTR'], ['biaya_gardu', 'Total Gardu']];
  function halamanRekap() {
    if (!bolehMenu('rekap')) { toast('Menu Rekap Lokasi hanya untuk admin dan verifikator.'); beranda(); return; }
    S.doc = null; tutupSheet(); show('vRekap');
    $('hJudul').textContent = 'Rekap Lokasi'; $('hSub').textContent = 'Program ' + tahunDipilih() + (adalahArsip(tahunDipilih()) ? ' (arsip)' : '') + ' · Data Lokasi · Rekap Material UP3';
    $('isiRekap').innerHTML = '<p class="kecil">Memuat rekap...</p>';
    muatBaris().then(function (h) {
      S.baris = h.baris;
      $('infoRekap').textContent = (h.server ? 'Gabungan data server dan perangkat ini' : 'Data di perangkat ini saja (server tidak terhubung)') + ' · dihitung dari konstruksi hasil survei dan harga PRK.';
      tampilRekap();
    });
  }
  document.querySelectorAll('#segRekap button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.rk.tab = b.dataset.r;
      document.querySelectorAll('#segRekap button').forEach(function (x) { x.classList.toggle('on', x === b); });
      tampilRekap();
    });
  });
  $('bRekapMuat').addEventListener('click', function () { S.paksaMuat = true; halamanRekap(); });
  $('bRekapXlsx').addEventListener('click', function () {
    if (dalamPratinjau()) { toast('Unduhan tidak tersedia di pratinjau ini. Di aplikasi terpasang tombol ini menyimpan berkas .xlsx.'); return; }
    var b = barisRekap();
    unduh('Rekap Lokasi Lisdes' + (S.rk.tahap ? ' ' + S.rk.tahap : '') + '.xlsx', ExcelLembar.tabel([sheetDataLokasi(b), sheetMaterialUP3(b)], 'Rekap Lokasi Lisdes'));
  });
  function barisRekap() {
    return saringBaris(S.baris || [], { q: S.rk.q, up3: S.rk.up3, tahap: S.rk.tahap })
      .sort(function (a, b) { return String(a.up3 || '').localeCompare(String(b.up3 || '')) || String(a.tahap || '').localeCompare(String(b.tahap || ''), 'id', { numeric: true }) || String(a.desa || '').localeCompare(String(b.desa || '')) || String(a.nama || '').localeCompare(String(b.nama || '')); });
  }
  function tampilRekap() {
    var semua = S.baris || [], f = S.rk, sr = $('saringRekap'); sr.innerHTML = '';
    if (f.tab === 'lokasi') {
      var cari = el('input', { type: 'search', placeholder: 'Cari lokasi...', value: f.q, 'aria-label': 'Cari lokasi' });
      cari.addEventListener('input', function () { f.q = this.value; isiRekap(); });
      sr.appendChild(cari);
      sr.appendChild(pilihSaring('UP3', f.up3, Rules.UP3_JATENG.concat(nilaiUnik(semua, 'up3')).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).map(function (u) { return [u, u]; }), function (v) { f.up3 = v; isiRekap(); }));
    }
    sr.appendChild(pilihSaring('Tahap', f.tahap, nilaiUnik(semua, 'tahap').map(function (u) { return [u, u]; }), function (v) { f.tahap = v; isiRekap(); }));
    isiRekap();
  }
  function tampilNilai(v, fm) {
    if (v === '' || v === null || v === undefined) return '';
    if (fm === 't') return String(v);
    if (fm === 'k') return Number(v).toFixed(6);
    if (fm === 'd3') return fmt(Number(v) || 0, 3);
    return fmt(Number(v) || 0, 0);
  }
  function isiRekap() {
    var box = $('isiRekap'); box.innerHTML = '';
    var b = barisRekap();
    if (S.rk.tab === 'lokasi') box.appendChild(tabelDataLokasi(b)); else box.appendChild(tabelMaterial(b));
  }
  function tabelDataLokasi(baris) {
    var K = Rules.KOLOM_REKAP, tb = el('table', { class: 'tabel-rekap' });
    var r1 = el('tr', {}, [el('th', { rowspan: '2', class: 'beku0', text: 'No' }), el('th', { rowspan: '2', class: 'beku1', text: 'Lokasi (dusun)' })]), r2 = el('tr');
    var grup = []; K.forEach(function (k) { var g = grup[grup.length - 1]; if (g && g[0] === k[2]) g[1]++; else grup.push([k[2], 1]); });
    grup.forEach(function (g) { r1.appendChild(el('th', { colspan: String(g[1]), class: 'grup', text: g[0] })); });
    K.forEach(function (k) { r2.appendChild(el('th', { text: k[1] })); });
    tb.appendChild(el('thead', {}, [r1, r2]));
    var body = el('tbody');
    baris.forEach(function (r, i) {
      var tr = el('tr', {}, [el('td', { class: 'beku0 angka', text: String(i + 1) }), el('td', { class: 'beku1' }, [el('button', { class: 'tautan', type: 'button', text: r.nama || r.dusun || 'Tanpa nama', onclick: function () { bukaLokasi(r.lokasi_id, 'tRekap'); } })])]);
      K.forEach(function (k) {
        var v = k[0] === 'status_survei' ? (STATUS[r[k[0]]] || r[k[0]]) : r[k[0]];
        tr.appendChild(el('td', { class: k[3] === 't' ? '' : 'angka', text: tampilNilai(v, k[3]) }));
      });
      body.appendChild(tr);
    });
    if (!baris.length) body.appendChild(el('tr', {}, [el('td', { colspan: String(K.length + 2), class: 'kosong', text: 'Belum ada lokasi untuk saringan ini.' })]));
    tb.appendChild(body);
    if (baris.length) {
      var tot = el('tr', { class: 'total' }, [el('td', { class: 'beku0' }), el('td', { class: 'beku1', text: 'Jumlah (' + baris.length + ' lokasi)' })]);
      K.forEach(function (k) {
        var bisa = ['n', 'd3', 'rp'].indexOf(k[3]) >= 0 && ['progres', 'tahun'].indexOf(k[0]) < 0;
        tot.appendChild(el('td', { class: 'angka', text: bisa ? tampilNilai(jumlah(baris, k[0]), k[3]) : '' }));
      });
      tb.appendChild(el('tfoot', {}, [tot]));
    }
    return tb;
  }
  function tabelMaterial(baris) {
    var u = Rules.rekapUP3(baris), tb = el('table', { class: 'tabel-rekap material' });
    var r1 = el('tr'), r2 = el('tr'), r3 = el('tr');
    [['No.'], ['Nama UP3'], ['Target Lokasi'], ['Volume JTM (kms)'], ['Volume JTR (kms)'], ['Volume Gardu (kVA)']].forEach(function (x) { r1.appendChild(el('th', { rowspan: '3', text: x[0] })); });
    r1.appendChild(el('th', { colspan: String(KOL_RAB.length), class: 'grup', text: 'RAB (termasuk PPN 11%)' }));
    r1.appendChild(el('th', { colspan: String(KOL_MAT.length), class: 'grup', text: 'MATERIAL' }));
    KOL_RAB.forEach(function (k) { r2.appendChild(el('th', { text: k[1] })); r3.appendChild(el('th', { text: 'Rp.' })); });
    var i = 0;
    while (i < KOL_MAT.length) {
      var k = KOL_MAT[i];
      if (k[2]) { var n = KOL_MAT.filter(function (x) { return x[2] === k[2]; }).length; r2.appendChild(el('th', { colspan: String(n), text: k[2] })); KOL_MAT.slice(i, i + n).forEach(function (x) { r3.appendChild(el('th', { text: x[1] })); }); i += n; }
      else { r2.appendChild(el('th', { rowspan: '2', text: k[1] })); i++; }
    }
    tb.appendChild(el('thead', {}, [r1, r2, r3]));
    var body = el('tbody');
    function baris1(o, no, kelas) {
      var tr = el('tr', { class: kelas || '' }, [el('td', { class: 'angka', text: no }), el('td', { text: o.up3 }), el('td', { class: 'angka', text: fmt(o.lokasi, 0) }),
        el('td', { class: 'angka', text: fmt(o.jtm_kms, 3) }), el('td', { class: 'angka', text: fmt(o.jtr_kms, 3) }), el('td', { class: 'angka', text: fmt(o.gardu_kva, 0) })]);
      KOL_RAB.concat(KOL_MAT).forEach(function (k) { tr.appendChild(el('td', { class: 'angka', text: fmt(o[k[0]], 0) })); });
      return tr;
    }
    u.baris.forEach(function (o, j) { body.appendChild(baris1(o, String(j + 1))); });
    tb.appendChild(body);
    tb.appendChild(el('tfoot', {}, [baris1(u.total, '', 'total')]));
    var tl = u.total.t_lain;
    var wadah = el('div', {}, [tb]);
    if (tl) wadah.appendChild(el('p', { class: 'kecil', text: tl + ' batang tiang berukuran lain (mis. C11-200, C13-350) tidak masuk kolom TIANG; lihat kolom "Tiang ukuran lain" di Data Lokasi.' }));
    return wadah;
  }
  /* ---------- Excel rekap ---------- */
  function sel(v, s) { return { v: v, s: s }; }
  function gayaAngka(fm, total) { return fm === 'd3' ? (total ? 9 : 5) : (fm === 'k' ? 10 : (fm === 't' ? (total ? 7 : 3) : (total ? 8 : 4))); }
  function sheetDataLokasi(baris) {
    var K = Rules.KOLOM_REKAP, KN = ExcelLembar.namaKol, rows = [], gabung = [];
    rows.push([sel('DATA LOKASI LISTRIK DESA - PT PLN (PERSERO) UP2K PROVINSI JATENG', 1)]);
    rows.push([sel('Dibuat dari aplikasi Survei Lisdes, ' + new Date().toLocaleString('id-ID') + (S.rk.tahap ? ' · ' + S.rk.tahap : '') + (S.rk.up3 ? ' · UP3 ' + S.rk.up3 : ''), 0)]);
    rows.push(null);
    var h1 = [sel('NO', 2), sel('LOKASI (DUSUN)', 2)], h2 = [sel('', 2), sel('', 2)];
    gabung.push('A4:A5', 'B4:B5');
    var col = 2, grup = [];
    K.forEach(function (k) { var g = grup[grup.length - 1]; if (g && g[0] === k[2]) g[1]++; else grup.push([k[2], 1]); });
    grup.forEach(function (g) {
      h1.push(sel(g[0].toUpperCase(), 2)); for (var i = 1; i < g[1]; i++) h1.push(sel('', 2));
      if (g[1] > 1) gabung.push(KN(col) + '4:' + KN(col + g[1] - 1) + '4');
      col += g[1];
    });
    K.forEach(function (k) { h2.push(sel(k[1], 2)); });
    rows.push(h1, h2);
    baris.forEach(function (r, i) {
      var row = [sel(i + 1, 4), sel(r.nama || r.dusun || '', 3)];
      K.forEach(function (k) {
        var v = k[0] === 'status_survei' ? (STATUS[r[k[0]]] || r[k[0]]) : r[k[0]];
        if (k[3] !== 't' && v !== '' && v !== null && v !== undefined) v = Number(v);
        row.push(sel(v === undefined || v === null ? '' : v, gayaAngka(k[3])));
      });
      rows.push(row);
    });
    var tot = [sel('', 7), sel('JUMLAH ' + baris.length + ' LOKASI', 7)];
    K.forEach(function (k) { var bisa = ['n', 'd3', 'rp'].indexOf(k[3]) >= 0 && ['progres', 'tahun'].indexOf(k[0]) < 0; tot.push(sel(bisa ? jumlah(baris, k[0]) : '', bisa ? gayaAngka(k[3], true) : 7)); });
    rows.push(tot);
    var lebar = [5, 28].concat(K.map(function (k) { return k[3] === 'rp' ? 15 : (k[3] === 't' ? (k[0] === 'keterangan' ? 40 : 14) : (k[3] === 'k' ? 12 : 10)); }));
    return { nama: 'Data Lokasi', baris: rows, gabung: gabung, lebar: lebar, beku: { kol: 2, bar: 5 }, tinggi: { 4: 54 } };
  }
  function sheetMaterialUP3(baris) {
    var u = Rules.rekapUP3(baris), KN = ExcelLembar.namaKol, rows = [], gabung = ['A2:A4', 'B2:B4', 'C2:C4', 'D2:D4', 'E2:E4', 'F2:F4'];
    rows.push([sel('REKAP MATERIAL PER UP3' + (S.rk.tahap ? ' - ' + S.rk.tahap.toUpperCase() : ' - SEMUA TAHAP'), 1)]);
    var h1 = ['No.', 'Nama UP3', 'Target Lokasi', 'Volume JTM (kms)', 'Volume JTR (kms)', 'Volume Gardu (kVA)'].map(function (t) { return sel(t, 2); });
    var h2 = h1.map(function () { return sel('', 2); }), h3 = h1.map(function () { return sel('', 2); });
    var c0 = 6;
    h1.push(sel('RAB (termasuk PPN 11%)', 2)); KOL_RAB.forEach(function (k, i) { if (i) h1.push(sel('', 2)); h2.push(sel(k[1], 2)); h3.push(sel('Rp.', 2)); });
    gabung.push(KN(c0) + '2:' + KN(c0 + KOL_RAB.length - 1) + '2');
    var cm = c0 + KOL_RAB.length;
    h1.push(sel('MATERIAL', 2)); KOL_MAT.forEach(function (k, i) { if (i) h1.push(sel('', 2)); });
    gabung.push(KN(cm) + '2:' + KN(cm + KOL_MAT.length - 1) + '2');
    var i = 0;
    while (i < KOL_MAT.length) {
      var k = KOL_MAT[i], c = cm + i;
      if (k[2]) {
        var n = KOL_MAT.filter(function (x) { return x[2] === k[2]; }).length;
        KOL_MAT.slice(i, i + n).forEach(function (x, j) { h2.push(sel(j ? '' : k[2], 2)); h3.push(sel(x[1], 2)); });
        gabung.push(KN(c) + '3:' + KN(c + n - 1) + '3'); i += n;
      } else { h2.push(sel(k[1], 2)); h3.push(sel('', 2)); gabung.push(KN(c) + '3:' + KN(c) + '4'); i++; }
    }
    rows.push(h1, h2, h3);
    function baris1(o, no, total) {
      var a = total ? 8 : 4, d = total ? 9 : 5, row = [sel(no, a), sel(o.up3, total ? 7 : 3), sel(o.lokasi, a), sel(o.jtm_kms, d), sel(o.jtr_kms, d), sel(o.gardu_kva, a)];
      KOL_RAB.concat(KOL_MAT).forEach(function (k) { row.push(sel(o[k[0]] || 0, a)); });
      return row;
    }
    u.baris.forEach(function (o, j) { rows.push(baris1(o, j + 1)); });
    rows.push(baris1(u.total, '', true));
    var lebar = [5, 22, 9, 10, 10, 10].concat(KOL_RAB.map(function () { return 16; })).concat(KOL_MAT.map(function () { return 11; }));
    return { nama: 'Rekap Material UP3', baris: rows, gabung: gabung, lebar: lebar, beku: { kol: 2, bar: 4 }, tinggi: { 3: 40 } };
  }


  /* ---------- menu Rekap DJK (format RAB Gambar Review DJK APBN) ---------- */
  S.djk = { q: '', up3: '', status: '', hal: 1, per: 25 };
  function halamanDjk() {
    S.doc = null; tutupSheet(); show('vDjk');
    $('hJudul').textContent = 'Rekap DJK'; $('hSub').textContent = 'Program ' + tahunDipilih() + ' · rekap biaya JTM, JTR, Gardu dan SLO per lokasi';
    $('isiDjk').innerHTML = '<p class="kecil" style="padding:14px">Memuat data...</p>';
    muatBaris().then(function (h) {
      S.baris = h.baris;
      $('infoDjk').textContent = (hanyaMilikSendiri() ? 'Hanya lokasi hasil survei Anda · ' : '') + (h.server ? 'Data server dan perangkat ini' : 'Data di perangkat ini saja');
      saringDjk(); isiDjk();
    });
  }
  $('bDjkMuat').addEventListener('click', function () { S.paksaMuat = true; halamanDjk(); });
  $('bKeDjk').addEventListener('click', halamanDjk);
  function barisDjk() {
    var dasar = (S.baris || []).filter(function (r) { return !hanyaMilikSendiri() || milikSaya(r); });
    return saringBaris(dasar, S.djk).sort(function (a, b) {
      return String(a.up3 || '').localeCompare(String(b.up3 || '')) || String(a.kabupaten || '').localeCompare(String(b.kabupaten || '')) || String(a.desa || '').localeCompare(String(b.desa || '')) || String(a.dusun || a.nama || '').localeCompare(String(b.dusun || b.nama || ''));
    });
  }
  function saringDjk() {
    var f = S.djk, sr = $('saringDjk'), semua = S.baris || []; sr.innerHTML = '';
    var cari = el('input', { type: 'search', placeholder: 'Cari lokasi, desa, kabupaten...', value: f.q, 'aria-label': 'Cari rekap DJK' });
    cari.addEventListener('input', function () { f.q = this.value; f.hal = 1; isiDjk(); });
    sr.appendChild(cari);
    sr.appendChild(pilihSaring('UP3', f.up3, Rules.UP3_JATENG.concat(nilaiUnik(semua, 'up3')).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).map(function (u) { return [u, u]; }), function (v) { f.up3 = v; f.hal = 1; isiDjk(); }));
    sr.appendChild(pilihSaring('Status', f.status, Object.keys(STATUS).map(function (k) { return [k, STATUS[k]]; }), function (v) { f.status = v; f.hal = 1; isiDjk(); }));
  }
  function isiDjk() {
    var f = S.djk, rows = barisDjk(), data = RekapDjk.susun(rows), box = $('isiDjk'), rk = $('ringkasDjk');
    box.innerHTML = ''; rk.innerHTML = '';
    var J = function (k) { return data.reduce(function (s, o) { return s + (Number(o[k]) || 0); }, 0); };
    [['Lokasi', rows.length, 'sesuai saringan'], ['RAB JTM', rupiahSingkat(J('AB')), 'SLO ' + rupiahSingkat(J('AG'))], ['RAB JTR', rupiahSingkat(J('AC')), 'SLO ' + rupiahSingkat(J('AH'))],
     ['RAB Gardu', rupiahSingkat(J('AD')), 'SLO ' + rupiahSingkat(J('AI'))], ['Total RAB', rupiahSingkat(J('AF')), 'sebelum PPN'], ['Total Biaya Fisik', rupiahSingkat(J('Y')), 'termasuk PPN 11%']].forEach(function (x) {
      rk.appendChild(el('div', { class: 'stat' }, [el('span', { text: x[0] }), el('b', { text: String(x[1]) }), el('i', { text: x[2] })]));
    });
    var kurang = rows.filter(function (r) { return (Number(r.b_total) || 0) > 0 && (r.rab_jtm === undefined || r.rab_jtm === ''); }).length;
    $('bDjkUnduh').disabled = !rows.length;
    if (!rows.length) { box.appendChild(el('div', { class: 'kosong', text: (S.baris || []).length ? 'Tidak ada lokasi yang cocok dengan saringan.' : 'Belum ada lokasi hasil survei.' })); $('halDjk').innerHTML = ''; return; }
    if (kurang) box.appendChild(el('p', { class: 'kecil peringatan-djk', text: kurang + ' lokasi dari server belum punya pemisahan biaya per bagian. Admin: jalankan menu "Hitung ulang Rekap Lokasi" di spreadsheet.' }));
    var nHal = Math.max(1, Math.ceil(rows.length / f.per)); if (f.hal > nHal) f.hal = nHal;
    var awal = (f.hal - 1) * f.per, tampil = data.slice(awal, awal + f.per);
    var KOL = [['B', 'No'], ['K', 'Nama lokasi'], ['L', 'Kode desa'], ['O', 'Tahap'], ['Q', 'JTM (kms)', 3], ['R', 'JTR (kms)', 3], ['S', 'Gardu (kVA)', 0], ['T', 'Capel', 0],
      ['AB', 'RAB JTM', 'rp'], ['AC', 'RAB JTR', 'rp'], ['AD', 'RAB Gardu', 'rp'], ['AG', 'SLO JTM', 'rp'], ['AH', 'SLO JTR', 'rp'], ['AI', 'SLO Gardu', 'rp'], ['AF', 'Total RAB', 'rp'],
      ['V', 'Fisik JTM', 'rp'], ['W', 'Fisik JTR', 'rp'], ['X', 'Fisik Gardu', 'rp'], ['Y', 'Total Biaya Fisik', 'rp']];
    var tb = el('table', { class: 'tabel-lok tabel-djk' }), th = el('tr');
    KOL.forEach(function (k) { th.appendChild(el('th', { scope: 'col', class: k[2] !== undefined ? 'angka' : '', text: k[1] })); });
    tb.appendChild(el('thead', {}, [th]));
    var body = el('tbody');
    tampil.forEach(function (o, i) {
      var tr = el('tr', { class: rows[awal + i]._lokal ? '' : 'jauh' });
      KOL.forEach(function (k) {
        var v = o[k[0]], t = k[2] === 'rp' ? rp(Number(v) || 0) : (typeof k[2] === 'number' ? fmt(Number(v) || 0, k[2]) : String(v === '' || v === undefined ? '-' : v));
        tr.appendChild(el('td', { 'data-label': k[1], class: k[2] !== undefined ? 'angka' : (k[0] === 'K' ? '' : 'kecil'), text: t }));
      });
      body.appendChild(tr);
    });
    var tf = el('tr', { class: 'jml' });
    KOL.forEach(function (k, i) {
      var t = i === 1 ? 'Jumlah ' + rows.length + ' lokasi' : (k[2] === 'rp' ? rp(J(k[0])) : (typeof k[2] === 'number' ? fmt(J(k[0]), k[2]) : ''));
      tf.appendChild(el('td', { 'data-label': k[1], class: k[2] !== undefined ? 'angka' : '', text: t }));
    });
    tb.appendChild(body); tb.appendChild(el('tfoot', {}, [tf])); box.appendChild(tb);
    var hl = $('halDjk'); hl.innerHTML = '';
    hl.appendChild(el('span', { class: 'kecil', text: 'Menampilkan ' + (awal + 1) + '–' + (awal + tampil.length) + ' dari ' + rows.length }));
    if (nHal > 1) {
      var g = el('div', { class: 'hal-tombol' });
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal <= 1, text: '‹ Sebelumnya', onclick: function () { f.hal--; isiDjk(); } }));
      g.appendChild(el('span', { class: 'kecil', text: 'Hal. ' + f.hal + ' / ' + nHal }));
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal >= nHal, text: 'Berikutnya ›', onclick: function () { f.hal++; isiDjk(); } }));
      hl.appendChild(g);
    }
  }
  $('bDjkUnduh').addEventListener('click', function () {
    var b = this, rows = barisDjk(); if (!rows.length) return;
    b.disabled = true; b.textContent = 'Menyiapkan berkas...';
    var selesai = function () { b.disabled = false; b.textContent = 'Unduh Rekap DJK (.xlsx)'; };
    fetch('djk-induk.xlsx').then(function (res) { if (!res.ok) throw new Error('template DJK tidak tersedia (' + res.status + ')'); return res.arrayBuffer(); })
      .then(function (tpl) { return RekapDjk.buatXlsx(tpl, rows); })
      .then(function (u8) {
        var up = S.djk.up3 ? ' ' + S.djk.up3 : '';
        unduh('Rekap DJK Lisdes UP2K Jateng ' + tahunDipilih() + up + '.xlsx', new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        selesai(); toast('Rekap DJK diunduh (' + rows.length + ' lokasi).');
      }).catch(function (e) { selesai(); toast('Gagal membuat Rekap DJK: ' + e.message); });
  });

  /* ---------- tabel lokasi di beranda ---------- */
  S.tbl = { q: '', up3: '', tahap: '', status: '', urut: 'updated_at', arah: -1, hal: 1, per: 10 };
  function nilaiUnik(baris, k) { var o = {}; baris.forEach(function (r) { if (r[k]) o[r[k]] = 1; }); return Object.keys(o).sort(); }
  function pilihSaring(label, nilai, daftar, ubah) {
    var sel = el('select', { 'aria-label': label, onchange: function () { ubah(this.value); } });
    sel.appendChild(el('option', { value: '', text: label + ': semua' }));
    daftar.forEach(function (d) { sel.appendChild(el('option', { value: d[0], text: d[1], selected: d[0] === nilai })); });
    return sel;
  }
  function saringBaris(baris, f) {
    var q = (f.q || '').toLowerCase();
    return baris.filter(function (r) {
      if (f.up3 && String(r.up3 || '').toUpperCase() !== f.up3) return false;
      if (f.tahap && r.tahap !== f.tahap) return false;
      if (f.status && (r.status_survei || 'DRAF') !== f.status) return false;
      if (f.surveyor && (r.surveyor || '') !== f.surveyor) return false;
      if (q && [r.nama, r.dusun, r.desa, r.kecamatan, r.kabupaten, r.up3, r.ulp, r.penyulang, r.surveyor, r.drafter].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function tabelLokasi() {
    var f = S.tbl, semua = S.baris || [];
    var sr = $('saringLok'); sr.innerHTML = '';
    var cari = el('input', { type: 'search', placeholder: 'Cari dusun, desa, kecamatan...', value: f.q, 'aria-label': 'Cari lokasi' });
    cari.addEventListener('input', function () { f.q = this.value; f.hal = 1; isiTabel(); });
    sr.appendChild(cari);
    sr.appendChild(pilihSaring('UP3', f.up3, Rules.UP3_JATENG.concat(nilaiUnik(semua, 'up3')).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).map(function (u) { return [u, u]; }), function (v) { f.up3 = v; f.hal = 1; isiTabel(); }));
    sr.appendChild(pilihSaring('Tahap', f.tahap, nilaiUnik(semua, 'tahap').map(function (u) { return [u, u]; }), function (v) { f.tahap = v; f.hal = 1; isiTabel(); }));
    sr.appendChild(pilihSaring('Status', f.status, Object.keys(STATUS).map(function (k) { return [k, STATUS[k]]; }), function (v) { f.status = v; f.hal = 1; isiTabel(); }));
    isiTabel();
  }
  var KOL_LOK = [['nama', 'Lokasi'], ['status_survei', 'Status'], ['up3', 'UP3'], ['tahap', 'Tahap'], ['n_tiang', 'Tiang'], ['jtm_kms', 'JTM / JTR (kms)'], ['capel', 'Capel'], ['progres', 'Kelengkapan'], ['updated_at', 'Diubah'], ['', '']];
  function isiTabel() {
    var f = S.tbl, semua = S.baris || [], rows = saringBaris(semua, f);
    rows.sort(function (a, b) {
      var x = a[f.urut], y = b[f.urut];
      if (f.urut === 'updated_at') { x = Rules.waktu(x); y = Rules.waktu(y); }
      if (typeof x === 'number' || typeof y === 'number') return ((Number(x) || 0) - (Number(y) || 0)) * f.arah;
      return String(x || '').localeCompare(String(y || ''), 'id', { numeric: true }) * f.arah;
    });
    var nHal = Math.max(1, Math.ceil(rows.length / f.per)); if (f.hal > nHal) f.hal = nHal;
    var tampil = rows.slice((f.hal - 1) * f.per, f.hal * f.per);
    $('infoTabel').textContent = rows.length + ' dari ' + semua.length + ' lokasi';
    var box = $('daftar'); box.innerHTML = '';
    if (!semua.length) { box.appendChild(el('div', { class: 'kosong', text: 'Belum ada lokasi. Tekan "+ Lokasi baru", atau "Muat contoh" untuk mencoba.' })); $('halLok').innerHTML = ''; return; }
    var tb = el('table', { class: 'tabel-lok' }), th = el('tr');
    KOL_LOK.forEach(function (k) {
      var c = el('th', { scope: 'col', text: k[1] });
      if (k[0]) {
        c.classList.add('urut'); if (f.urut === k[0]) c.classList.add(f.arah > 0 ? 'naik' : 'turun');
        c.setAttribute('aria-sort', f.urut === k[0] ? (f.arah > 0 ? 'ascending' : 'descending') : 'none');
        c.tabIndex = 0;
        var klik = function () { if (f.urut === k[0]) f.arah = -f.arah; else { f.urut = k[0]; f.arah = k[0] === 'nama' || k[0] === 'up3' || k[0] === 'tahap' ? 1 : -1; } isiTabel(); };
        c.addEventListener('click', klik); c.addEventListener('keydown', function (e) { if (e.key === 'Enter') klik(); });
      }
      th.appendChild(c);
    });
    tb.appendChild(el('thead', {}, [th]));
    var body = el('tbody');
    tampil.forEach(function (r) {
      var st = r.status_survei || 'DRAF', p = Number(r.progres) || 0;
      var tr = el('tr', { class: r._lokal ? '' : 'jauh' }, [
        el('td', { 'data-label': 'Lokasi' }, [el('b', { text: r.nama || r.dusun || 'Tanpa nama' }), el('span', { class: 'sub', text: [r.desa, r.kecamatan, r.kabupaten].filter(Boolean).join(' · ') || '-' })]),
        el('td', { 'data-label': 'Status' }, [el('span', { class: 'pil-status', style: '--w:' + (WARNA_STATUS[st] || '#999') }, [el('i'), STATUS[st] || st])]),
        el('td', { 'data-label': 'UP3', text: r.up3 || '-' }),
        el('td', { 'data-label': 'Tahap' }, [r.tahap ? el('span', { class: 'tag', text: r.tahap }) : document.createTextNode('-')]),
        el('td', { 'data-label': 'Tiang', class: 'angka', text: fmt(Number(r.n_tiang) || 0, 0) }),
        el('td', { 'data-label': 'JTM / JTR', class: 'angka', text: fmt(Number(r.jtm_kms) || 0, 3) + ' / ' + fmt(Number(r.jtr_kms) || 0, 3) }),
        el('td', { 'data-label': 'Capel', class: 'angka', text: fmt(Number(r.capel) || 0, 0) }),
        el('td', { 'data-label': 'Kelengkapan' }, [el('span', { class: 'mini-bar' }, [el('i', { style: 'width:' + p + '%' })]), el('span', { class: 'kecil', text: p + '%' })]),
        el('td', { 'data-label': 'Diubah', class: 'kecil', text: r.updated_at ? new Date(Rules.waktu(r.updated_at)).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-' }),
        el('td', { class: 'aksi-baris' }, [
          el('button', { class: 'ikon-btn', type: 'button', title: 'Buka peta', 'aria-label': 'Buka peta ' + (r.nama || ''), onclick: function (e) { e.stopPropagation(); bukaLokasi(r.lokasi_id); } }, [ikon('M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z')]),
          el('button', { class: 'ikon-btn', type: 'button', title: 'Gambar ABD', 'aria-label': 'Gambar ABD ' + (r.nama || ''), onclick: function (e) { e.stopPropagation(); bukaLokasi(r.lokasi_id, 'tRekap'); } }, [ikon('M5 3h14v18H5zM8 7h8v2H8zm0 4h8v2H8zm0 4h5v2H8z')]),
          bolehHapusLokasi(r) ? el('button', { class: 'ikon-btn bahaya', type: 'button', title: 'Hapus lokasi', 'aria-label': 'Hapus lokasi ' + (r.nama || ''), onclick: function (e) {
            e.stopPropagation(); hapusLokasi(r);
          } }, [ikon('M6 7h12l-1 14H7zM9 4h6l1 2H8z')]) : null
        ])
      ]);
      tr.addEventListener('click', function () { bukaLokasi(r.lokasi_id); });
      body.appendChild(tr);
    });
    if (!tampil.length) body.appendChild(el('tr', {}, [el('td', { colspan: String(KOL_LOK.length), class: 'kosong', text: 'Tidak ada lokasi yang cocok dengan saringan.' })]));
    tb.appendChild(body);
    box.appendChild(tb);
    // halaman
    var hl = $('halLok'); hl.innerHTML = '';
    function ke(n) { f.hal = n; isiTabel(); $('daftar').scrollIntoView({ block: 'nearest' }); }
    hl.appendChild(el('button', { class: 'btn sek kecilbtn', type: 'button', text: '← Sebelumnya', disabled: f.hal <= 1, onclick: function () { ke(f.hal - 1); } }));
    var nomor = el('div', { class: 'nomor-hal' }), daftarN = [];
    for (var i = 1; i <= nHal; i++) if (i === 1 || i === nHal || Math.abs(i - f.hal) <= 1) daftarN.push(i);
    daftarN.forEach(function (n, j) {
      if (j && n - daftarN[j - 1] > 1) nomor.appendChild(el('span', { text: '...' }));
      nomor.appendChild(el('button', { type: 'button', class: n === f.hal ? 'on' : '', text: String(n), 'aria-current': n === f.hal ? 'page' : null, onclick: function () { ke(n); } }));
    });
    hl.appendChild(nomor);
    hl.appendChild(el('button', { class: 'btn sek kecilbtn', type: 'button', text: 'Berikutnya →', disabled: f.hal >= nHal, onclick: function () { ke(f.hal + 1); } }));
  }
  function ikon(d) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.appendChild(p); return s; }
  $('bKeRekap').addEventListener('click', function () { halamanRekap(); });
  $('bKeLaporan').addEventListener('click', function () { halamanLaporan(); });
  function lokasiKosong(isi) {
    var now = Date.now(), ses = Sync.sesi() || {};
    return {
      lokasi: Object.assign({ id: uid('LOK'), nama: '', dusun: '', desa: '', kecamatan: '', kabupaten: '', ulp: '', up3: '', perihal: '',
        status: 'DRAF', netral: 'tiang', material_default: 'BETON', dibuat_oleh: ses.email || '', surveyor: ses.nama || '', tgl_survei: new Date().toISOString().slice(0, 10), created_at: now, updated_at: now }, isi || {}),
      tiang: [], gawang: []
    };
  }
  /* ---------- usulan lokasi (spreadsheet REKAP USULAN LISDES 2027 tab TOTAL KMS ≥ 400 M, lewat server; lihat Usulan.gs) ---------- */
  var USULAN = { data: null, sedang: null };
  function muatUsulan(paksa) {
    if (USULAN.sedang) return USULAN.sedang;
    USULAN.sedang = DB.get('meta', 'usulan').then(function (c) {
      if (c && !(c.versi >= 3)) c = null; // daftar dari sumber usulan lama dibuang, diganti rekap usulan 2027
      if (c) USULAN.data = c;
      var basi = !c || Date.now() - (c.disimpan || 0) > 10 * 60 * 1000;
      if (!(paksa || basi) || !bisaKeServer()) return USULAN.data;
      return Sync.api('usulanLokasi', { segar: !!paksa }).then(function (d) {
        d.disimpan = Date.now(); USULAN.data = d;
        return DB.put('meta', 'usulan', d).then(function () { return d; });
      }, function (e) { USULAN.galat = e.message; return USULAN.data; });
    }).then(function (d) { USULAN.sedang = null; return d; }, function (e) { USULAN.sedang = null; throw e; });
    return USULAN.sedang;
  }
  function normCari(s) { return String(s || '').toUpperCase().replace(/\b(RT|RW)\s*0*(\d+)/g, '$1 $2').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function cariUsulan(q, n) {
    var d = USULAN.data; if (!d || !d.baris) return [];
    var kata = normCari(q).split(' ').filter(Boolean); if (!kata.length) return [];
    var hasil = [];
    d.baris.forEach(function (b) {
      var dusun = normCari(b.dusun), lain = normCari([b.desa, b.kecamatan, b.kabupaten, b.up3, b.ulp, b.kode_desa].join(' '));
      var skor = 0, cocok = kata.every(function (k) {
        if (dusun.indexOf(k) === 0) { skor += 3; return true; }
        if ((' ' + dusun).indexOf(' ' + k) >= 0) { skor += 2; return true; }
        if (dusun.indexOf(k) >= 0) { skor += 1.5; return true; }
        if (lain.indexOf(k) >= 0) { skor += 1; return true; }
        return false;
      });
      if (cocok) hasil.push({ b: b, skor: skor - (b.lokasi ? 0.5 : 0) });
    });
    return hasil.sort(function (a, c) { return c.skor - a.skor; }).slice(0, n || 8).map(function (x) { return x.b; });
  }
  // perkiraan volume dari daftar usulan (bukan hasil survei)
  function perkiraanUsulan(b) {
    var x = [];
    if (Number(b.jtm) > 0) x.push('JTM ' + fmt(Number(b.jtm), 3)); if (Number(b.jtr) > 0) x.push('JTR ' + fmt(Number(b.jtr), 3));
    var t = x.length ? 'perkiraan ' + x.join(' + ') + ' kms' : '';
    if (Number(b.gardu) > 0) t += (t ? ', ' : 'perkiraan ') + fmt(Number(b.gardu), 0) + ' gardu';
    return t;
  }
  function up3Baku(u) { u = String(u || '').toUpperCase().trim(); return Rules.UP3_JATENG.filter(function (x) { return u === x || u.indexOf(x) >= 0; })[0] || u; }

  $('bBaru').addEventListener('click', function () {
    var thBaru = tahunDipilih();
    if (adalahArsip(thBaru) && peranSaya() !== 'ADMIN' && !Sync.modeDemo()) { toast('Program ' + thBaru + ' sudah diarsipkan. Pilih program ' + PROG.berjalan + ' di kepala halaman untuk menambah lokasi.'); return; }
    var f = el('form', { class: 'form form-lokasi-baru', autocomplete: 'off' }), pilihan = null;
    f.appendChild(el('h2', { text: 'Lokasi baru · program ' + thBaru }));
    var info = el('p', { class: 'kecil info-usulan', text: 'Memuat daftar usulan lokasi...' });
    var inp = {};
    [['dusun', 'Dusun/Dukuh (misal Kaliori RT14 RW 03)'], ['desa', 'Desa'], ['kecamatan', 'Kecamatan'], ['kabupaten', 'Kabupaten'], ['ulp', 'ULP'], ['up3', 'UP3']].forEach(function (x) {
      inp[x[0]] = el('input', { name: x[0], required: x[0] === 'dusun', autocomplete: 'off' });
      if (x[0] === 'dusun') {
        inp.dusun.setAttribute('role', 'combobox'); inp.dusun.setAttribute('aria-autocomplete', 'list'); inp.dusun.setAttribute('aria-controls', 'daftarUsulan'); inp.dusun.setAttribute('aria-expanded', 'false');
        var daftar = el('div', { class: 'daftar-usulan', id: 'daftarUsulan', role: 'listbox', hidden: true });
        f.appendChild(el('div', { class: 'kolom-usulan' }, [el('label', { for: 'inpDusunBaru' }, [x[1]]), inp.dusun, daftar]));
        inp.dusun.id = 'inpDusunBaru';
        f.appendChild(info);
      } else f.appendChild(el('label', {}, [x[1], inp[x[0]]]));
    });
    var kotakPilih = el('div', { class: 'kotak-usulan', hidden: true });
    f.insertBefore(kotakPilih, info.nextSibling);
    var daftarEl = f.querySelector('#daftarUsulan'), aktifIdx = -1, hasilCari = [];
    function tampilDaftar() {
      var q = inp.dusun.value.trim();
      hasilCari = q.length >= 2 ? cariUsulan(q, 8) : [];
      daftarEl.innerHTML = ''; aktifIdx = -1;
      hasilCari.forEach(function (b, i) {
        var opsi = el('button', { type: 'button', class: 'opsi-usulan', role: 'option', id: 'usl' + i, onmousedown: function (e) { e.preventDefault(); }, onclick: function () { pakaiUsulan(b); } }, [
          el('b', { text: b.dusun }),
          el('span', { text: [b.desa && 'Ds. ' + b.desa, b.kecamatan && 'Kec. ' + b.kecamatan, b.kabupaten, b.up3 && 'UP3 ' + b.up3].filter(Boolean).join(' · ') }),
          el('span', { class: 'ket-usulan', text: [b.tahun && 'Usulan ' + b.tahun, perkiraanUsulan(b), [b.sumber, b.asal].filter(function (x) { return x && x !== '-'; })[0], b.klaster, b.prioritas && (/^\d+$/.test(b.prioritas) ? 'Prioritas ' + b.prioritas : b.prioritas), b.status].filter(Boolean).join(' · ') }),
          b.lokasi ? el('span', { class: 'pil-rab kuning', text: 'Sudah jadi lokasi (program ' + b.lokasi.tahun_program + ')' }) : null]);
        daftarEl.appendChild(opsi);
      });
      if (q.length >= 2 && !hasilCari.length && USULAN.data) daftarEl.appendChild(el('div', { class: 'kecil kosong-usulan', text: 'Tidak ada di daftar usulan. Isi manual tetap bisa.' }));
      daftarEl.hidden = !daftarEl.children.length;
      inp.dusun.setAttribute('aria-expanded', String(!daftarEl.hidden));
    }
    function pakaiUsulan(b) {
      pilihan = b;
      inp.dusun.value = b.dusun; inp.desa.value = b.desa; inp.kecamatan.value = b.kecamatan; inp.kabupaten.value = b.kabupaten; inp.up3.value = up3Baku(b.up3);
      if (b.ulp) inp.ulp.value = String(b.ulp).replace(/^ULP\s+/i, '');
      daftarEl.hidden = true; inp.dusun.setAttribute('aria-expanded', 'false');
      kotakPilih.innerHTML = ''; kotakPilih.hidden = false;
      kotakPilih.appendChild(el('b', { text: 'Dari usulan No. ' + (b.no || '-') }));
      kotakPilih.appendChild(el('span', { text: ['Kode desa ' + (b.kode_desa || '-'), b.provinsi, b.tahun && 'usulan ' + b.tahun, perkiraanUsulan(b), b.capel && b.capel + ' calon pelanggan usulan', [b.asal, b.sumber].some(function (x) { return x && x !== '-'; }) && 'sumber: ' + [b.asal, b.sumber].filter(function (x) { return x && x !== '-'; }).join(' / '), b.lat !== '' && b.lon !== '' ? 'koordinat desa ' + fmt(b.lat, 5) + ', ' + fmt(b.lon, 5) + ' (pusat peta awal)' : 'tanpa koordinat'].filter(Boolean).join(' · ') }));
      if (b.catatan) kotakPilih.appendChild(el('div', { class: 'peringatan-usulan' }, [el('span', { text: b.catatan + '. Periksa dan lengkapi nama dusun/desa sebelum menyimpan.' })]));
      if (b.lokasi) kotakPilih.appendChild(el('div', { class: 'peringatan-usulan' }, [el('span', { text: 'Usulan ini sudah dibuat menjadi lokasi "' + b.lokasi.nama + '" (program ' + b.lokasi.tahun_program + '). Buat lagi hanya bila memang lokasi berbeda.' }),
        el('button', { type: 'button', class: 'btn sek kecil-btn', text: 'Buka lokasi itu', onclick: function () { tutupSheet(); docLaporan(b.lokasi.id).then(function (dd) { if (dd) bukaLokasi(dd.lokasi.id); else toast('Lokasi itu belum bisa diambil dari server.'); }); } })]));
      kotakPilih.appendChild(el('button', { type: 'button', class: 'tautan-kecil', text: 'Lepas pilihan', onclick: function () { pilihan = null; kotakPilih.hidden = true; } }));
      inp.ulp.focus();
    }
    inp.dusun.addEventListener('input', function () { if (pilihan && this.value !== pilihan.dusun) { pilihan = null; kotakPilih.hidden = true; } tampilDaftar(); });
    inp.dusun.addEventListener('focus', tampilDaftar);
    inp.dusun.addEventListener('blur', function () { setTimeout(function () { daftarEl.hidden = true; inp.dusun.setAttribute('aria-expanded', 'false'); }, 150); });
    inp.dusun.addEventListener('keydown', function (e) {
      var o = daftarEl.querySelectorAll('.opsi-usulan'); if (daftarEl.hidden || !o.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); aktifIdx = (aktifIdx + (e.key === 'ArrowDown' ? 1 : -1) + o.length) % o.length; o.forEach(function (x, i) { x.classList.toggle('aktif', i === aktifIdx); }); inp.dusun.setAttribute('aria-activedescendant', o[aktifIdx].id); }
      else if (e.key === 'Enter' && aktifIdx >= 0) { e.preventDefault(); pakaiUsulan(hasilCari[aktifIdx]); }
      else if (e.key === 'Escape') { daftarEl.hidden = true; }
    });
    muatUsulan(false).then(function (d) {
      if (!d || !d.baris) { info.textContent = USULAN.galat ? 'Daftar usulan belum bisa dimuat: ' + USULAN.galat : 'Daftar usulan belum tersedia di perangkat ini (perlu sinyal sekali). Isi manual tetap bisa.'; return; }
      var sisa = d.baris.filter(function (b) { return !b.lokasi; }).length;
      info.textContent = 'Ketik nama dusun atau desa untuk memilih dari ' + fmt(d.baris.length, 0) + ' usulan (' + fmt(sisa, 0) + ' belum jadi lokasi) · ' + d.sumber + (d.tab ? ', tab ' + d.tab : '') + '. ';
      info.appendChild(el('button', { type: 'button', class: 'tautan-kecil', text: 'Muat ulang daftar', onclick: function () {
        info.textContent = 'Memuat ulang daftar usulan...'; USULAN.sedang = null;
        muatUsulan(true).then(function (d2) { info.textContent = d2 && d2.baris ? 'Daftar usulan diperbarui: ' + fmt(d2.baris.length, 0) + ' usulan.' : 'Daftar usulan belum bisa dimuat.'; if (document.activeElement === inp.dusun) tampilDaftar(); });
      } }));
      if (document.activeElement === inp.dusun) tampilDaftar();
    }).catch(function (e) { info.textContent = 'Daftar usulan belum bisa dimuat: ' + e.message; });
    f.appendChild(el('div', { class: 'aksi' }, [el('button', { class: 'btn', type: 'submit', text: 'Buat' }), el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: tutupSheet })]));
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = {}; new FormData(f).forEach(function (val, k) { v[k] = String(val).trim(); });
      v.nama = v.dusun; v.perihal = 'Pekerjaan Pembangunan Listrik Perdesaan Dusun ' + v.dusun; v.tahun_program = thBaru;
      if (pilihan) {
        v.usulan_ref = pilihan.ref; v.kode_desa = pilihan.kode_desa; v.provinsi = pilihan.provinsi;
        if (pilihan.tahun) v.tahun = pilihan.tahun;
        if (pilihan.lat !== '' && pilihan.lon !== '') { v.lat_usulan = pilihan.lat; v.lon_usulan = pilihan.lon; }
      }
      // v1.8: cegah lokasi ganda (dua petugas membuat dusun yang sama): cocokkan kode desa/desa + dusun dengan data yang ada
      var norm = function (x) { return String(x || '').toUpperCase().replace(/\b(DUSUN|DUKUH|DSN\.?|DK\.?)\b/g, '').replace(/[^A-Z0-9]/g, ''); };
      var kembar = (S.baris || []).filter(function (r) {
        var thR = Number(r.tahun_program || Rules.tahunProgram(r)); if (thR && thR !== Number(thBaru)) return false;
        var samaDusun = norm(r.dusun || r.nama) === norm(v.dusun) && norm(v.dusun) !== '';
        var samaDesa = v.kode_desa && r.kode_desa ? String(r.kode_desa) === String(v.kode_desa) : norm(r.desa) === norm(v.desa);
        return samaDusun && samaDesa;
      })[0];
      (kembar ? tanyaPilihan('Lokasi ' + (kembar.nama || kembar.dusun) + ', Desa ' + (kembar.desa || '-') + ' sudah ada' + (kembar.dibuat_oleh ? ' (dibuat ' + kembar.dibuat_oleh + ')' : '') + ', status ' + (STATUS[kembar.status_survei] || 'draf') + '. Buat lokasi baru yang sama bisa menggandakan pekerjaan.',
        [['buka', 'Buka lokasi yang ada'], ['buat', 'Tetap buat baru']]) : Promise.resolve('buat')).then(function (pil) {
        if (pil === 'buka') { tutupSheet(); bukaLokasi(kembar.lokasi_id); return; }
        if (pil !== 'buat') return;
      var d = lokasiKosong(v);
      simpan(d).then(function () {
        if (pilihan && USULAN.data) { pilihan.lokasi = { id: d.lokasi.id, nama: d.lokasi.nama, tahun_program: thBaru }; DB.put('meta', 'usulan', USULAN.data); }
        tutupSheet(); bukaLokasi(d.lokasi.id);
      });
      });
    });
    bukaSheet(f);
    setTimeout(function () { inp.dusun.focus(); }, 50);
  });
  $('bContoh').addEventListener('click', function () { var d = contoh(); simpan(d).then(function () { bukaLokasi(d.lokasi.id); toast('Lokasi contoh dimuat. Data rekaan untuk mencoba alur.'); }); });

  /* ---------- lokasi ---------- */
  /* jejak: tanda tangan tiap data saat terakhir disimpan, supaya hanya yang benar-benar berubah diberi waktu ubah baru */
  function bangunJejak(d) {
    S.jejakId = d.lokasi.id; S.jejak = { L: Rules.tandaTangan(d.lokasi) };
    ['tiang', 'gawang', 'rumah'].forEach(function (k) { (d[k] || []).forEach(function (o) { S.jejak[o.id] = Rules.tandaTangan(o); }); });
  }
  function tandaiUbah(d) {
    var now = Date.now(), j = S.jejakId === d.lokasi.id ? S.jejak : null;
    ['tiang', 'gawang', 'rumah'].forEach(function (k) {
      (d[k] || []).forEach(function (o) {
        var tt = Rules.tandaTangan(o);
        if (j ? j[o.id] !== tt : !o.updated_at) o.updated_at = Math.max(now, Rules.waktu(o.updated_at) + 1);
        if (j) j[o.id] = tt;
      });
    });
    var tl = Rules.tandaTangan(d.lokasi);
    if (!j || j.L !== tl || !d.lokasi.updated_at) d.lokasi.updated_at = now;
    if (j) j.L = tl;
  }
  /* ---------- paraf "Digambar": otomatis nama akun pengguna aplikasi, bisa dikunci manual ----------
     Mode otomatis: nama akun (misal petugas survei) diisikan ke kolom JABATAN, kolom nama dikosongkan,
     sehingga kotak Digambar di lembar hanya berisi satu baris nama akun.
     paraf.digambar.manual = true  -> jabatan dan nama ketikan pengguna dipakai apa adanya
     paraf.digambar.otomatis = true -> nama akun yang terakhir mengubah lokasi (disimpan, agar perangkat lain dan Rekap ikut)
     selain itu (data lama atau kosong) -> nama akun yang sedang memakai aplikasi */
  function namaAkun() { var s = Sync.sesi() || {}; return s.nama && s.nama !== 'Mode demo' ? s.nama : (s.email || ''); }
  function bacaParaf(l) { var pf = l.paraf || {}; if (typeof pf === 'string') { try { pf = JSON.parse(pf); } catch (e) { pf = {}; } } return pf; }
  function digambarOto(nm, dg) { return Object.assign({}, dg || {}, { jabatan: nm, nama: '', otomatis: true, manual: false }); }
  function parafTampil(l) {
    var pf = Object.assign({}, bacaParaf(l)), dg = pf.digambar || {};
    if (!dg.manual && !(dg.otomatis && dg.jabatan)) { var nm = namaAkun(); if (nm) pf.digambar = digambarOto(nm, dg); }
    return pf;
  }
  function namaDrafter(pf) { var dg = (pf || {}).digambar || {}; return dg.nama || (dg.otomatis ? dg.jabatan : '') || ''; }
  function docUntukLembar(d) { return Object.assign({}, d, { lokasi: Object.assign({}, d.lokasi, { paraf: parafTampil(d.lokasi) }) }); }
  function isiDigambarOtomatis(l) {
    var pf = bacaParaf(l), dg = pf.digambar || {}, nm = namaAkun(), peran = peranSaya();
    if (dg.manual || !nm) return;
    if ((peran === 'VERIFIKATOR' || peran === 'MANAGER') && dg.otomatis && dg.jabatan) return; // pemeriksa tidak menggantikan nama drafter
    if (dg.otomatis && dg.jabatan === nm && !dg.nama) return;
    pf.digambar = digambarOto(nm, dg); l.paraf = pf;
  }
  function simpan(d, tanpaAntre) {
    if (arsipTerkunci(d.lokasi) && d.lokasi.server_rev) {
      // arsip: perubahan tidak disimpan; kembalikan tampilan ke data tersimpan
      toast('Lokasi program ' + Rules.tahunProgram(d.lokasi) + ' sudah diarsipkan. Hanya admin yang bisa mengubah.');
      return DB.get('docs', d.lokasi.id).then(function (x) { if (x && S.doc && S.doc.lokasi.id === x.lokasi.id) { S.doc = x; bangunJejak(x); try { gambar(); } catch (e) {} } });
    }
    isiDigambarOtomatis(d.lokasi);
    Rules.perbaruiSemua(d, { netral: d.lokasi.netral });
    tandaiUbah(d);
    return DB.put('docs', d.lokasi.id, d).then(function () { if (!tanpaAntre && !Sync.modeDemo()) return Sync.antre(d.lokasi.id); });
  }
  /* ambil versi server lalu gabungkan dengan data di perangkat (per tiang/gawang/rumah, yang terbaru menang) */
  function tarikServer(id, diam) {
    if (Sync.modeDemo() || !navigator.onLine || !Sync.sesi()) return Promise.resolve(null);
    // tarik diam (berkala): kirim revisi yang dipegang; server menjawab singkat bila tidak ada perubahan
    var rev = diam && S.doc && S.doc.lokasi.id === id ? Number(S.doc.lokasi.server_rev) || 0 : 0;
    return Sync.ambilLokasi(id, rev).then(function (sv) { return sv && sv.sama ? null : terimaDocServer(id, sv, diam); })
      .catch(function (e) { if (!diam) toast('Belum bisa mengambil data server: ' + e.message); return null; });
  }
  function terimaDocServer(id, sv, diam) {
    if (!sv || !sv.lokasi) return Promise.resolve(null);
    var aktif = S.doc && S.doc.lokasi.id === id;
    return (aktif ? Promise.resolve(S.doc) : DB.get('docs', id)).then(function (d) {
      if (!d) { d = sv; var h0 = { masuk: 1, lebih: 0 }; return DB.put('docs', id, d).then(function () { return h0; }); }
      var h = Rules.gabungData(d, sv);
      d.lokasi.server_rev = Math.max(Number(d.lokasi.server_rev) || 0, Number(sv.lokasi.server_rev) || 0);
      Rules.perbaruiSemua(d, { netral: d.lokasi.netral });
      if (aktif && S.doc === d) bangunJejak(d);
      return DB.put('docs', id, d).then(function () {
        if (h.lebih) Sync.antre(id); // perangkat ini punya data yang belum ada di server
        if (aktif && S.doc === d && h.masuk) {
          gambar(); if (S.tab !== 'tPeta' && $('sheet').hidden) pilihTab(S.tab);
          if (!diam) toast(h.masuk + ' perubahan dari perangkat lain dimuat.');
        }
        return h;
      });
    });
  }
  Sync.padaDocServer = terimaDocServer;
  function tarikBerkala() { if (S.doc && document.visibilityState === 'visible') tarikServer(S.doc.lokasi.id, true); }
  setInterval(tarikBerkala, 90000);
  document.addEventListener('visibilitychange', tarikBerkala);
  // aplikasi ditinggal (pindah aplikasi, layar mati, ditutup): kirim yang belum terkirim selagi masih bisa
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') Sync.kirimSegera(); });
  window.addEventListener('pagehide', function () { Sync.kirimSegera(); });
  function bukaLokasi(id, tabAwal) {
    DB.get('docs', id).then(function (d) {
      if (d) return d;
      return Sync.ambilLokasi(id).then(function (s) { return DB.put('docs', id, s).then(function () { return s; }); });
    }).then(function (d) {
      // hitung ulang di memori saja (tidak disimpan/disinkron) agar lembar tiang sama dengan rekap, mis. kode JTR lama CJ menjadi SJ
      try { Rules.perbaruiSemua(d, { netral: d.lokasi.netral }); } catch (e) { /* abaikan */ }
      S.doc = d; S.induk = null; bangunJejak(d);
      try { localStorage.setItem('lisdes_lokasi_terakhir', id); } catch (e) { /* abaikan */ }
      tarikServer(id);
      var akhir = d.tiang.filter(function (t) { return !t.dihapus; }).slice(-1)[0];
      var cabang = d.tiang.filter(function (t) { return !t.dihapus && (t.posisi === 'CABANG' || t.posisi === 'AWAL'); }).slice(-1)[0];
      if (akhir && akhir.posisi !== 'AKHIR') S.induk = akhir.id; else if (cabang) S.induk = cabang.id;
      show('vLok'); judulLokasi(); pilihTab('tPeta'); S.infoUbin = false;
      tandaPetaLuring().then(function (r) {
        var kTip = 'lisdes_tip_luring_' + id, hariIni = new Date().toISOString().slice(0, 10), sudahTip = false;
        try { sudahTip = localStorage.getItem(kTip) === hariIni; localStorage.setItem(kTip, hariIni); } catch (e) { /* abaikan */ }
        if (!r && !sudahTip && navigator.onLine && d.tiang.some(function (t) { return !t.dihapus; })) setTimeout(function () { toast('Simpan peta area ini agar tetap tampil tanpa sinyal?', { label: 'Simpan peta', fn: function () { $('bPetaLuring').click(); }, lama: 9000 }); }, 1500);
      });
      setTimeout(function () { siapkanPeta(); gambar(true); if (tabAwal) pilihTab(tabAwal); }, 30);
    }).catch(function (e) { toast('Tidak bisa membuka lokasi: ' + e.message); });
  }
  function judulLokasi() {
    if (!S.doc) return;
    var l = S.doc.lokasi;
    $('hJudul').textContent = l.nama || l.dusun || 'Lokasi';
    $('hSub').textContent = [l.desa, STATUS[l.status], 'Program ' + Rules.tahunProgram(l) + (adalahArsip(Rules.tahunProgram(l)) ? ' (arsip' + (arsipTerkunci(l) ? ', hanya lihat)' : ')') : '')].filter(Boolean).join(' · ');
  }
  $('bBack').addEventListener('click', function () { tutupSheet(); beranda(); });
  function kunci() { return S.doc && ['DRAF', 'DIKEMBALIKAN'].indexOf(S.doc.lokasi.status) < 0; }

  document.querySelectorAll('.tabs button').forEach(function (b) { b.addEventListener('click', function () { pilihTab(b.dataset.t); }); });
  function pilihTab(t) {
    S.tab = t;
    document.querySelectorAll('.tabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
    navSamping(t); navHp(t);
    if (t === 'tPeta') mulaiGpsHidup(); else hentikanGpsHidup();
    ['tPeta', 'tTiang', 'tRekap', 'tInfo'].forEach(function (x) { $(x).hidden = x !== t; });
    if (t === 'tPeta' && S.peta) setTimeout(function () { S.peta.invalidateSize(); }, 30);
    if (t === 'tTiang') daftarTiang();
    if (t === 'tRekap') rekap();
    if (t === 'tInfo') info();
  }

  /* ---------- peta ---------- */
  Object.keys(JENIS).forEach(function (k) { $('selJenis').appendChild(el('option', { value: k, text: JENIS[k].nama })); });
  $('selJenis').addEventListener('change', function () { S.jenis = this.value; });
  function labelTandai() {
    var t = $('bTandai'), o = S.objek === 'rumah' ? 'rumah' : 'tiang';
    t.classList.toggle('plot', S.mode === 'plot');
    t.classList.toggle('rumah', S.objek === 'rumah');
    t.textContent = S.mode === 'plot' ? 'Ketuk peta untuk menaruh ' + o : 'Tandai ' + o + ' di sini';
  }
  document.querySelectorAll('#segCara button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.mode = b.dataset.m;
      document.querySelectorAll('#segCara button').forEach(function (x) { x.classList.toggle('on', x === b); });
      labelTandai();
    });
  });
  document.querySelectorAll('#segObjek button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.objek = b.dataset.o;
      document.querySelectorAll('#segObjek button').forEach(function (x) { x.classList.toggle('on', x === b); });
      labelTandai();
      if (S.objek === 'rumah') toast('Mode rumah: tandai rumah calon pelanggan. Gawang tidak dibuat untuk rumah.');
    });
  });
  function siapkanPeta() {
    if (S.peta) { S.peta.invalidateSize(); return; }
    if (typeof L === 'undefined') { $('peta').textContent = 'Pustaka peta belum termuat. Buka sekali saat ada sinyal agar tersimpan untuk luring.'; return; }
    S.peta = L.map('peta', { zoomControl: false, attributionControl: true }).setView(CONFIG.PETA_AWAL, 16);
    // label jarak gawang hanya pada perbesaran dekat supaya tidak menimpa nomor tiang (v1.8)
    var aturLabel = function () { $('peta').classList.toggle('peta-jauh', S.peta.getZoom() < 18); };
    S.peta.on('zoomend', aturLabel); aturLabel();
    // crossOrigin: ubin yang tersimpan saat survei bisa dipakai lagi untuk peta dasar lembar gambar tanpa sinyal
    // maxNativeZoom 18: zoom lebih dekat memakai ubin zoom 18 yang diperbesar, sehingga peta luring tetap tampil
    var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 18, crossOrigin: true, attribution: '&copy; OpenStreetMap' });
    var citra = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 18, crossOrigin: true, attribution: 'Citra &copy; Esri' });
    [osm, citra].forEach(function (ly) {
      ly.on('tileerror', function () {
        if (S.infoUbin) return; S.infoUbin = true;
        toast(navigator.onLine ? 'Sebagian peta dasar gagal dimuat. Tiang tetap bisa ditandai.' : 'Tanpa sinyal: area ini belum tersimpan sebagai peta luring. Kotak grid dipakai sebagai latar; GPS dan penandaan tiang tetap jalan.');
      });
    });
    osm.addTo(S.peta);
    L.control.layers({ 'Peta jalan': osm, 'Citra satelit': citra }, null, { position: 'bottomleft' }).addTo(S.peta);
    L.control.zoom({ position: 'bottomright' }).addTo(S.peta);
    S.lapis = L.layerGroup().addTo(S.peta);
    S.peta.on('click', function (e) {
      if (S.sambung || S.pindah) { S.sambung = null; S.pindah = null; gambar(); toast('Dibatalkan.'); return; }
      if (S.mode !== 'plot' || !S.doc) return;
      if (S.objek === 'rumah') tambahRumah(e.latlng.lat, e.latlng.lng, 'PLOT', null);
      else tambahTiang(e.latlng.lat, e.latlng.lng, 'PLOT', null);
    });
  }
  function rumahAktif() { return (S.doc.rumah || []).filter(function (r) { return !r.dihapus; }); }
  function bolehKoreksi() { var p = (Sync.sesi() || {}).peran; return ['DRAFTER', 'ADMIN', 'VERIFIKATOR'].indexOf(p) >= 0; }
  function bolehUbah() { if (S.doc && arsipTerkunci(S.doc.lokasi)) return false; return !kunci() || bolehKoreksi(); }
  function catatKoreksi(o, apa) {
    if (!kunci()) return;
    var ses = Sync.sesi() || {};
    o.koreksi = { oleh: ses.email || ses.nama || '', at: Date.now(), apa: apa };
  }
  function perbaruiPanjang(t) {
    S.doc.gawang.forEach(function (g) {
      if (g.dari === t.id || g.ke === t.id) { var a = cariTiang(g.dari), b = cariTiang(g.ke); if (a && b) g.panjang_gps = Math.round(Rules.jarak(a, b) * 10) / 10; }
    });
  }
  function tiangAktif() { return S.doc.tiang.filter(function (t) { return !t.dihapus && !t.dibongkar; }); }
  function tiangBongkar() { return S.doc.tiang.filter(function (t) { return !t.dihapus && t.dibongkar; }); }
  /* ---------- tiang sisip pengganti ----------
     Tiang eksisting diganti tiang baru di sebelahnya: gawang eksisting dipindah ke tiang baru (konstruksinya dihitung jasa
     pasang saja), tiang lama ditandai dibongkar (upah bongkar), lalu jaringan baru disambung dari tiang sisip. */
  function gantiTiang(lama) {
    if (!bolehUbah()) { toast('Lokasi sudah dikunci.'); return; }
    var c = cuplik(), now = Date.now();
    // 1 m ke timur laut dari tiang lama; posisi tepat bisa diseret atau pakai "Pindah ke GPS saya"
    var lat = lama.lat + 0.7 / 110574, lon = lama.lon + 0.7 / (111320 * Math.cos(lama.lat * Math.PI / 180));
    var n = { id: uid('TG'), lokasi_id: S.doc.lokasi.id, no: nomorBerikut(), lat: lat, lon: lon, akurasi: lama.akurasi || null, sumber_koordinat: 'SISIP',
      status_aset: 'BARU', material: S.doc.lokasi.material_default || 'BETON', kode_tiang: '', trafo_kva: 0, trafo_kons: '', fco: false, schoor: 'auto',
      catatan: 'Tiang sisip pengganti ' + lama.no, foto: [], kons: [], kons_off: [], posisi: 'CABANG', ganti_id: lama.id,
      bongkar_tinggi: lama.material === 'BESI' ? '9' : '11', created_at: now, updated_at: now };
    S.doc.tiang.push(n);
    lama.dibongkar = true; lama.diganti_oleh = n.id; lama.updated_at = now; catatKoreksi(lama, 'dibongkar, diganti ' + n.no);
    var nG = 0;
    S.doc.gawang.forEach(function (g) {
      if (g.dihapus || (g.dari !== lama.id && g.ke !== lama.id)) return;
      if (g.dari === lama.id) g.dari = n.id; else g.ke = n.id;
      g.pindah_dari = lama.id; g.updated_at = now; nG++;
      var a = cariTiang(g.dari), b = cariTiang(g.ke); if (a && b) g.panjang_gps = Math.round(Rules.jarak(a, b) * 10) / 10;
    });
    S.induk = n.id;
    return simpan(S.doc).then(function () {
      gambar(); tutupSheet();
      toast(lama.no + ' diganti tiang sisip ' + n.no + ' (' + nG + ' gawang dipindah, konstruksi eksisting dihitung jasa). Tiang berikutnya menyambung dari ' + n.no + '.',
        { label: 'Urungkan', fn: function () { urungkan(c, 'Penggantian ' + lama.no + ' dibatalkan.'); } });
    });
  }
  function batalGanti(n) {
    var lama = cariTiang(n.ganti_id), now = Date.now();
    S.doc.gawang.forEach(function (g) {
      if (g.dihapus || g.pindah_dari !== n.ganti_id) return;
      if (g.dari === n.id) g.dari = n.ganti_id; else if (g.ke === n.id) g.ke = n.ganti_id;
      delete g.pindah_dari; g.updated_at = now;
      var a = cariTiang(g.dari), b = cariTiang(g.ke); if (a && b) g.panjang_gps = Math.round(Rules.jarak(a, b) * 10) / 10;
    });
    if (lama) { lama.dibongkar = false; lama.diganti_oleh = ''; lama.updated_at = now; catatKoreksi(lama, 'batal dibongkar'); }
    n.ganti_id = ''; n.updated_at = now;
    n.kons = (n.kons || []).filter(function (x) { return !x.pindah; });
  }
  /* cuplikan tiang + gawang sebelum perubahan, supaya geser atau hapus yang keliru bisa diurungkan */
  function cuplik() { return JSON.stringify({ tiang: S.doc.tiang, gawang: S.doc.gawang, induk: S.induk }); }
  function urungkan(c, pesan) {
    var o = JSON.parse(c), now = Date.now();
    o.tiang.forEach(function (t) { t.updated_at = now; }); o.gawang.forEach(function (g) { g.updated_at = now; });
    // gawang yang dibuat setelah cuplikan ditandai hapus (bukan dibuang) agar ikut tersinkron ke server
    S.doc.gawang.forEach(function (g) { if (!o.gawang.some(function (x) { return x.id === g.id; })) { g.dihapus = true; g.updated_at = now; o.gawang.push(g); } });
    S.doc.tiang = o.tiang; S.doc.gawang = o.gawang; S.induk = o.induk;
    simpan(S.doc).then(function () { gambar(); toast(pesan || 'Perubahan diurungkan.'); });
  }
  /* hapus tiang tanpa memutus jaringan: tiang sebelum dan sesudahnya disambung langsung */
  function rencanaHapus(t) {
    var gw = S.doc.gawang.filter(function (g) { return !g.dihapus && (g.dari === t.id || g.ke === t.id); });
    var ortu = gw.filter(function (g) { return g.ke === t.id; }).map(function (g) { return { tg: cariTiang(g.dari), g: g }; }).filter(function (x) { return x.tg && !x.tg.dihapus; });
    var anak = gw.filter(function (g) { return g.dari === t.id; }).map(function (g) { return { tg: cariTiang(g.ke), g: g }; }).filter(function (x) { return x.tg && !x.tg.dihapus; });
    var pusat = ortu[0] || anak[0] || null, sambung = [];
    ortu.concat(anak).forEach(function (x) { if (pusat && x.tg.id !== pusat.tg.id) sambung.push({ dari: pusat.tg, ke: x.tg, contoh: x.g }); });
    return { gawang: gw, pusat: pusat, sambung: sambung };
  }
  function hapusTiang(t) {
    if (t.ganti_id) { // tiang sisip: kembalikan sambungan ke tiang eksisting lalu hapus
      var c0 = cuplik(), lm = cariTiang(t.ganti_id);
      return tanya('Hapus tiang sisip ' + t.no + '? Sambungan dikembalikan ke ' + (lm ? lm.no : 'tiang eksisting') + ' dan tiang itu batal dibongkar. Gawang baru dari ' + t.no + ' ikut dihapus.', 'Hapus').then(function (v) {
        if (!v) return false;
        batalGanti(t);
        var now = Date.now();
        t.dihapus = true; t.updated_at = now; catatKoreksi(t, 'tiang sisip dihapus');
        S.doc.gawang.forEach(function (g) { if (!g.dihapus && (g.dari === t.id || g.ke === t.id)) { g.dihapus = true; g.updated_at = now; } });
        if (S.induk === t.id) S.induk = lm ? lm.id : null;
        return simpan(S.doc).then(function () { gambar(); toast(t.no + ' dihapus, ' + (lm ? lm.no : 'tiang eksisting') + ' kembali tersambung.', { label: 'Urungkan', fn: function () { urungkan(c0, t.no + ' dikembalikan.'); } }); return true; });
      });
    }
    var r = rencanaHapus(t), c = cuplik();
    var teks = 'Hapus ' + t.no + '?' + (r.sambung.length ? ' ' + r.sambung.map(function (x) { return x.dari.no + '-' + x.ke.no; }).join(', ') + ' akan disambung langsung agar jaringan tidak terputus.' : '');
    return tanya(teks, 'Hapus').then(function (v) {
      if (!v) return false;
      var now = Date.now();
      t.dihapus = true; t.updated_at = now; catatKoreksi(t, 'tiang dihapus');
      r.gawang.forEach(function (g) { g.dihapus = true; g.updated_at = now; });
      r.sambung.forEach(function (x) {
        var g = gawangBaru(x.dari, x.ke, x.contoh.jenis);
        g.status_aset = x.contoh.status_aset;
      });
      // tiang berikutnya tetap tersambung: induk pindah ke tiang sebelumnya
      if (S.induk === t.id || !S.induk || !cariTiang(S.induk) || cariTiang(S.induk).dihapus) S.induk = r.pusat ? r.pusat.tg.id : null;
      return simpan(S.doc).then(function () {
        gambar();
        toast(t.no + ' dihapus' + (r.sambung.length ? ', jaringan disambung ulang' : '') + (S.induk ? '. Tiang berikutnya menyambung dari ' + cariTiang(S.induk).no : ''), { label: 'Urungkan', fn: function () { urungkan(c, t.no + ' dikembalikan.'); } });
        return true;
      });
    });
  }
  /* lepas gawang masuk ke tiang t, lalu sambungkan dari sumber baru (mis. T14 dipindah dari T13 ke T07) */
  function pindahSambungan(t, sumber) {
    var c = cuplik(), now = Date.now();
    var masuk = S.doc.gawang.filter(function (g) { return !g.dihapus && g.ke === t.id; });
    var jenis = (masuk[0] || {}).jenis || S.jenis, lama = [];
    masuk.forEach(function (g) { g.dihapus = true; g.updated_at = now; var a = cariTiang(g.dari); if (a) lama.push(a); });
    var sudah = S.doc.gawang.some(function (g) { return !g.dihapus && ((g.dari === sumber.id && g.ke === t.id) || (g.dari === t.id && g.ke === sumber.id)); });
    var g = sudah ? null : gawangBaru(sumber, t, jenis);
    catatKoreksi(t, 'sambungan dipindah ke ' + sumber.no);
    S.induk = t.id;
    simpan(S.doc).then(function () {
      var ujung = lama.filter(function (a) { return S.doc.gawang.filter(function (x) { return !x.dihapus && (x.dari === a.id || x.ke === a.id); }).length === 1; }).map(function (a) { return a.no; });
      gambar();
      toast((lama.length ? 'Gawang ' + lama.map(function (a) { return a.no; }).join(', ') + '-' + t.no + ' dilepas. ' : '') + (g ? 'Gawang ' + sumber.no + '-' + t.no + ' ' + Rules.panjangPakai(g) + ' m dibuat.' : '') +
        (ujung.length ? ' ' + ujung.join(', ') + ' kini menjadi ujung (dead end).' : ''), { label: 'Urungkan', fn: function () { urungkan(c, 'Sambungan dikembalikan.'); } });
    });
  }
  function sambungkan(a, b) {
    var ada = S.doc.gawang.some(function (g) { return !g.dihapus && ((g.dari === a.id && g.ke === b.id) || (g.dari === b.id && g.ke === a.id)); });
    if (ada) { toast('Gawang ' + a.no + '-' + b.no + ' sudah ada.'); return; }
    var derajat = function (x) { return S.doc.gawang.filter(function (g) { return !g.dihapus && (g.dari === x.id || g.ke === x.id); }).length; };
    var dari = derajat(a) || !derajat(b) ? a : b, ke = dari === a ? b : a; // arah dari jaringan yang sudah ada
    var jenis = (S.doc.gawang.filter(function (g) { return !g.dihapus && (g.dari === dari.id || g.ke === dari.id); })[0] || {}).jenis || S.jenis;
    var g = gawangBaru(dari, ke, jenis); catatKoreksi(ke, 'disambung ke ' + dari.no);
    S.induk = ke.id;
    simpan(S.doc).then(function () { gambar(); toast('Gawang ' + dari.no + '-' + ke.no + ' ' + Rules.panjangPakai(g) + ' m dibuat.'); });
  }
  function cariTiang(id) { return S.doc.tiang.filter(function (t) { return t.id === id; })[0]; }
  function gambar(pusatkan) {
    if (!S.peta || !S.doc) return;
    S.lapis.clearLayers();
    var idx = Rules.indeks(S.doc);
    S.doc.gawang.forEach(function (g) {
      var a = idx.tiang[g.dari], b = idx.tiang[g.ke];
      if (g.dihapus || !a || !b) return;
      var eks = g.status_aset === 'EKSISTING';
      var ln = L.polyline([[a.lat, a.lon], [b.lat, b.lon]], {
        color: eks ? '#111' : WARNA[g.jenis], weight: 4, opacity: .9,
        dashArray: (g.jenis === 'JTM1' || g.jenis === 'UB1') ? '8 6' : null
      }).addTo(S.lapis);
      ln.on('click', function (e) { L.DomEvent.stopPropagation(e); bukaGawang(g); });
      if (g.vangnet) L.polyline([[a.lat, a.lon], [b.lat, b.lon]], { color: '#0070C0', weight: 2, opacity: .95, interactive: false }).addTo(S.lapis);
      L.tooltip({ permanent: true, direction: 'center', className: 'lbl-gawang' })
        .setLatLng([(a.lat + b.lat) / 2, (a.lon + b.lon) / 2]).setContent(String(Rules.panjangPakai(g))).addTo(S.lapis);
    });
    var titik = [];
    tiangBongkar().forEach(function (t) { // tiang eksisting yang dibongkar: abu-abu bersilang, ketuk untuk info atau batal
      var n = cariTiang(t.diganti_oleh);
      if (n) L.polyline([[t.lat, t.lon], [n.lat, n.lon]], { color: '#5b6b78', weight: 1.5, dashArray: '3 3', interactive: false }).addTo(S.lapis);
      // tiang lama hanya 1-2 m dari tiang sisip: simbolnya digeser 16 px ke kiri atas (garis tipis ke titik aslinya) supaya bisa diketuk
      L.marker([t.lat, t.lon], { icon: L.divIcon({ className: '', html: '<div class="tiang-ikon eks bongkar geser-bongkar"></div>', iconSize: [22, 22], iconAnchor: [27, 27] }), title: t.no + ' (dibongkar)', zIndexOffset: 200 })
        .addTo(S.lapis).on('click', function (e) { L.DomEvent.stopPropagation(e); bukaTiang(t); });
    });
    tiangAktif().forEach(function (t) {
      titik.push([t.lat, t.lon]);
      var cls = 'tiang-ikon' + (t.status_aset === 'EKSISTING' ? ' eks' : '') + (t.id === S.induk ? ' induk' : '') + (Number(t.trafo_kva) > 0 ? ' trafo' : '');
      var geser = S.geser === t.id;
      if (geser) cls += ' geser';
      if (S.sambung === t.id || S.pindah === t.id) cls += ' geser';
      var m = L.marker([t.lat, t.lon], { icon: L.divIcon({ className: '', html: '<div class="' + cls + '"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: true, title: t.no, draggable: bolehUbah(), autoPan: true })
        .addTo(S.lapis);
      var baruDiseret = false, garisIkut = [];
      m.on('click', function (e) {
        L.DomEvent.stopPropagation(e);
        if (baruDiseret) return;
        if (S.sambung) { var a = cariTiang(S.sambung); S.sambung = null; if (a && a.id !== t.id) sambungkan(a, t); else gambar(); return; }
        if (S.pindah) { var tj = cariTiang(S.pindah); S.pindah = null; if (tj && tj.id !== t.id) pindahSambungan(tj, t); else gambar(); return; }
        bukaTiang(t);
      });
      m.on('dragstart', function () { // gawang terkait ikut bergerak selama diseret
        baruDiseret = true;
        S.doc.gawang.forEach(function (g) {
          if (g.dihapus || (g.dari !== t.id && g.ke !== t.id)) return;
          var lain = cariTiang(g.dari === t.id ? g.ke : g.dari);
          if (lain && !lain.dihapus) garisIkut.push(L.polyline([[lain.lat, lain.lon], [t.lat, t.lon]], { color: '#f7941d', weight: 3, dashArray: '4 4' }).addTo(S.lapis));
        });
      });
      m.on('drag', function () { var ll = m.getLatLng(); garisIkut.forEach(function (p) { var a = p.getLatLngs()[0]; p.setLatLngs([a, ll]); }); });
      m.on('dragend', function () {
        var ll = m.getLatLng(), c = cuplik(), geserM = Rules.jarak(t, { lat: ll.lat, lon: ll.lng });
        setTimeout(function () { baruDiseret = false; }, 300);
        if (geserM < 0.3) { gambar(); return; }
        t.lat = ll.lat; t.lon = ll.lng; t.sumber_koordinat = 'KOREKSI'; t.updated_at = Date.now(); catatKoreksi(t, 'posisi digeser');
        perbaruiPanjang(t); S.geser = null;
        simpan(S.doc).then(function () {
          gambar();
          toast(t.no + ' digeser ' + Math.round(geserM) + ' m. Gawang terkait dihitung ulang.', { label: 'Urungkan', fn: function () { urungkan(c, t.no + ' kembali ke posisi semula.'); } });
        });
      });
      m.bindTooltip(t.no, { permanent: true, direction: 'top', offset: [0, -11], className: 'lbl-tiang' });
    });
    rumahAktif().forEach(function (r) {
      titik.push([r.lat, r.lon]);
      var geser = S.geser === r.id;
      var m = L.marker([r.lat, r.lon], { icon: L.divIcon({ className: '', html: '<div class="rumah-ikon' + (r.status === 'SUDAH' ? ' sudah' : '') + (geser ? ' geser' : '') + '"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }), title: r.no, draggable: bolehUbah(), autoPan: true }).addTo(S.lapis);
      var rDiseret = false;
      m.on('click', function (e) { L.DomEvent.stopPropagation(e); if (!rDiseret) bukaRumah(r); });
      m.on('dragstart', function () { rDiseret = true; });
      m.bindTooltip(r.no, { permanent: true, direction: 'top', offset: [0, -8], className: 'lbl-rumah' });
      m.on('dragend', function () {
        var ll = m.getLatLng(), lama = { lat: r.lat, lon: r.lon };
        setTimeout(function () { rDiseret = false; }, 300);
        r.lat = ll.lat; r.lon = ll.lng; r.sumber_koordinat = 'KOREKSI'; S.geser = null; r.updated_at = Date.now(); catatKoreksi(r, 'posisi digeser');
        simpan(S.doc).then(function () { gambar(); toast(r.no + ' dipindah.', { label: 'Urungkan', fn: function () { r.lat = lama.lat; r.lon = lama.lon; r.updated_at = Date.now(); simpan(S.doc).then(function () { gambar(); }); } }); });
      });
    });
    var ind = S.induk && cariTiang(S.induk);
    $('bInduk').textContent = 'Induk: ' + (ind && !ind.dihapus ? ind.no : '-');
    if (pusatkan && titik.length) S.peta.fitBounds(titik, { padding: [60, 60], maxZoom: 18 });
    else if (pusatkan && !titik.length && S.doc.lokasi.lat_usulan !== undefined && S.doc.lokasi.lat_usulan !== '' && Number(S.doc.lokasi.lat_usulan)) S.peta.setView([Number(S.doc.lokasi.lat_usulan), Number(S.doc.lokasi.lon_usulan)], 16); // koordinat desa dari usulan
  }
  $('bInduk').addEventListener('click', function () {
    if (!S.induk) { toast('Belum ada induk. Ketuk sebuah tiang lalu pilih "Jadikan induk".'); return; }
    S.induk = null; S.lepasManual = true; gambar(); toast('Induk dilepas. Tiang berikutnya berdiri sendiri (titik awal baru).');
  });
  $('bLokasiSaya').addEventListener('click', function () {
    if (!navigator.geolocation) { toast('GPS tidak tersedia di perangkat ini.'); return; }
    var b = S.gpsAkhir;
    if (b && Date.now() - b.t < 15000) { S.peta.setView([b.lat, b.lon], Math.max(S.peta.getZoom(), 18)); return; }
    toast('Mencari posisi GPS...');
    navigator.geolocation.getCurrentPosition(function (p) { catatBacaan(p); titikSaya(); chipGps(); S.peta.setView([p.coords.latitude, p.coords.longitude], 18); },
      function (e) { toast('Posisi belum didapat: ' + (e.code === 1 ? 'izin lokasi ditolak.' : 'tunggu sebentar di tempat terbuka.')); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 });
  });

  /* ---------- peta tanpa sinyal ----------
   * Ubin peta jalan dan citra satelit di sekitar lokasi disimpan ke perangkat (zoom 13 sampai 18) sebelum berangkat.
   * Di lapangan, zoom 19 ke atas memakai ubin zoom 18 yang diperbesar, jadi peta tetap tampil. */
  var SUMBER_UBIN = {
    jalan: { nama: 'peta jalan', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', batas: 1500 },
    citra: { nama: 'citra satelit', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', batas: 2500 }
  };
  function ubinXY(lat, lon, z) {
    var n = Math.pow(2, z), r = lat * Math.PI / 180;
    return { x: Math.floor((lon + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) };
  }
  function areaPetaLuring() {
    var titik = S.doc ? tiangAktif().concat(rumahAktif()) : [];
    var s, w, n, e;
    if (titik.length) {
      s = Math.min.apply(null, titik.map(function (t) { return t.lat; })); n = Math.max.apply(null, titik.map(function (t) { return t.lat; }));
      w = Math.min.apply(null, titik.map(function (t) { return t.lon; })); e = Math.max.apply(null, titik.map(function (t) { return t.lon; }));
    } else if (S.peta) {
      var c = S.peta.getCenter(); s = n = c.lat; w = e = c.lng;
    } else return null;
    var pad = 600 / 111320, padLon = pad / Math.cos((s + n) / 2 * Math.PI / 180); // ±600 m di sekeliling jaringan
    return { s: s - pad, n: n + pad, w: w - padLon, e: e + padLon };
  }
  function daftarUbin(area, sumber) {
    var semua = [], zMaks = 12;
    for (var z = 13; z <= 18; z++) {
      var a = ubinXY(area.n, area.w, z), b = ubinXY(area.s, area.e, z), lapis = [];
      for (var x = a.x; x <= b.x; x++) for (var y = a.y; y <= b.y; y++) lapis.push(sumber.url.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      if (semua.length + lapis.length > sumber.batas) break;
      semua = semua.concat(lapis); zMaks = z;
    }
    return { url: semua, zMaks: zMaks };
  }
  function unduhPetaLuring() {
    if (!navigator.onLine) { toast('Simpan peta perlu sinyal. Lakukan sebelum berangkat ke lokasi.'); return; }
    if (!navigator.serviceWorker || !navigator.serviceWorker.controller) { toast('Penyimpanan peta belum aktif. Buka ulang aplikasi sekali saat ada sinyal.'); return; }
    var area = areaPetaLuring(); if (!area) return;
    var paket = Object.keys(SUMBER_UBIN).map(function (k) { var d = daftarUbin(area, SUMBER_UBIN[k]); d.k = k; return d; });
    var total = paket.reduce(function (a, p) { return a + p.url.length; }, 0), urut = [];
    paket.forEach(function (p) { p.url.forEach(function (u) { urut.push(u); }); });
    var selesai = 0, gagal = 0, i = 0, batal = false;
    var panel = el('div', { class: 'unduh-peta' }, [el('b', { text: 'Menyimpan peta untuk luring' }), el('span', { id: 'unduhTxt', text: '0 / ' + total + ' ubin' }), el('div', { class: 'bar-unduh' }, [el('i', { id: 'unduhBar' })]),
      el('button', { class: 'btn sek kecilbtn', type: 'button', text: 'Hentikan', onclick: function () { batal = true; } })]);
    $('tPeta').appendChild(panel);
    function satu() {
      if (batal || i >= urut.length) return Promise.resolve();
      var u = urut[i++];
      return fetch(u, { mode: 'cors' }).then(function (r) { if (!r.ok) gagal++; }, function () { gagal++; }).then(function () {
        selesai++;
        var t = $('unduhTxt'); if (t) t.textContent = selesai + ' / ' + total + ' ubin' + (gagal ? ' · ' + gagal + ' gagal' : '');
        var br = $('unduhBar'); if (br) br.style.width = Math.round(selesai / total * 100) + '%';
        return satu();
      });
    }
    Promise.all([satu(), satu(), satu(), satu()]).then(function () {
      panel.remove();
      var rek = { at: Date.now(), ubin: selesai - gagal, area: area, z: paket.map(function (p) { return p.k + ' z13–' + p.zMaks; }).join(', ') };
      return DB.get('meta', 'petaLuring').then(function (m) { m = m || {}; if (S.doc) m[S.doc.lokasi.id] = rek; return DB.put('meta', 'petaLuring', m); }).then(function () {
        tandaPetaLuring();
        toast(batal ? 'Dihentikan: ' + (selesai - gagal) + ' ubin tersimpan.' : 'Peta tersimpan untuk luring: ' + (selesai - gagal) + ' ubin (' + rek.z + '), radius 600 m dari jaringan.' + (gagal ? ' ' + gagal + ' ubin gagal, ulangi bila perlu.' : ''));
      });
    });
  }
  function tandaPetaLuring() {
    var b = $('bPetaLuring'); if (!b || !S.doc) return Promise.resolve(null);
    return DB.get('meta', 'petaLuring').then(function (m) {
      var r = m && m[S.doc.lokasi.id];
      b.classList.toggle('tersimpan', !!r);
      b.title = r ? 'Peta luring tersimpan ' + new Date(r.at).toLocaleDateString('id-ID') + ' (' + r.ubin + ' ubin). Ketuk untuk memperbarui.' : 'Simpan peta area ini untuk dipakai tanpa sinyal';
      return r || null;
    });
  }
  $('bPetaLuring').addEventListener('click', function () {
    tandaPetaLuring().then(function (r) {
      var area = areaPetaLuring(); if (!area) return;
      var n = Object.keys(SUMBER_UBIN).reduce(function (a, k) { return a + daftarUbin(area, SUMBER_UBIN[k]).url.length; }, 0);
      tanya((r ? 'Peta luring sudah tersimpan ' + new Date(r.at).toLocaleDateString('id-ID') + '. Perbarui? ' : '') + 'Akan disimpan peta jalan dan citra satelit radius 600 m di sekitar ' + (tiangAktif().length ? 'jaringan' : 'tengah layar') + ' (± ' + n + ' ubin, ± ' + Math.round(n * 15 / 1024) + ' MB). Lakukan saat ada sinyal, sebaiknya Wi-Fi.', 'Simpan peta').then(function (ok) { if (ok) unduhPetaLuring(); });
    });
  });

  /* ---------- GPS ----------
   * GPS satelit tetap bekerja tanpa sinyal seluler, tetapi tanpa bantuan internet (A-GPS) penguncian pertama lebih lama.
   * Karena itu GPS dibiarkan menyala selama tab Peta terbuka (GPS "hangat"), layar dijaga tetap menyala,
   * dan posisi tiang diambil dari rata-rata berbobot banyak bacaan dengan membuang bacaan yang menyimpang. */
  var TARGET_GPS = 5; // meter: akurasi yang dikejar sebelum berhenti lebih awal
  S.gpsBuf = []; S.gpsHidup = null; S.kunciLayar = null;
  function catatBacaan(p) {
    var b = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp || Date.now() };
    if (!isFinite(b.lat) || !isFinite(b.acc)) return null;
    S.gpsBuf.push(b); var batas = Date.now() - 60000;
    S.gpsBuf = S.gpsBuf.filter(function (x) { return x.t >= batas; }).slice(-60);
    S.gpsAkhir = b; return b;
  }
  function chipGps() {
    var c = $('gpsChip'); if (!c) return;
    var b = S.gpsAkhir, umur = b ? (Date.now() - b.t) / 1000 : 1e9;
    c.className = 'gps-chip ' + (!b || umur > 20 ? 'mati' : b.acc <= TARGET_GPS ? 'baik' : b.acc <= (MASTER.konstanta.gps_akurasi_maks || 15) ? 'sedang' : 'buruk');
    c.textContent = !b ? 'GPS: mencari satelit...' : umur > 20 ? 'GPS: sinyal hilang ' + Math.round(umur) + ' dtk' : 'GPS ±' + (b.acc < 10 ? b.acc.toFixed(1) : Math.round(b.acc)) + ' m';
  }
  function titikSaya() {
    if (!S.peta || !S.gpsAkhir || typeof L === 'undefined') return;
    var ll = [S.gpsAkhir.lat, S.gpsAkhir.lon];
    if (!S.penandaSaya) {
      S.lingkarSaya = L.circle(ll, { radius: S.gpsAkhir.acc, color: '#3d7bff', weight: 1, fillColor: '#3d7bff', fillOpacity: 0.12, interactive: false }).addTo(S.peta);
      S.penandaSaya = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 3, fillColor: '#3d7bff', fillOpacity: 1, interactive: false }).addTo(S.peta);
    } else { S.penandaSaya.setLatLng(ll); S.lingkarSaya.setLatLng(ll).setRadius(S.gpsAkhir.acc); }
  }
  function mulaiGpsHidup() {
    if (S.gpsHidup !== null || !navigator.geolocation || document.hidden) return;
    S.gpsHidup = navigator.geolocation.watchPosition(function (p) { if (catatBacaan(p)) { chipGps(); titikSaya(); } },
      function () { chipGps(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 });
    if (!S.tikGps) S.tikGps = setInterval(chipGps, 5000);
    // jaga layar tetap menyala: di banyak HP, GPS berhenti saat layar mati
    if (navigator.wakeLock && !S.kunciLayar) navigator.wakeLock.request('screen').then(function (k) { S.kunciLayar = k; k.addEventListener('release', function () { S.kunciLayar = null; }); }).catch(function () {});
    chipGps();
  }
  function hentikanGpsHidup() {
    if (S.gpsHidup !== null) { navigator.geolocation.clearWatch(S.gpsHidup); S.gpsHidup = null; }
    if (S.tikGps) { clearInterval(S.tikGps); S.tikGps = null; }
    if (S.kunciLayar) { S.kunciLayar.release().catch(function () {}); S.kunciLayar = null; }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) hentikanGpsHidup();
    else if (S.doc && S.tab === 'tPeta' && !$('vLok').hidden) mulaiGpsHidup();
  });
  /* gabungkan bacaan: buang yang menyimpang dari median, lalu rata-rata berbobot 1/akurasi^2 */
  function olahBacaan(bacaan) {
    var pakai = bacaan.filter(function (b) { return b.acc <= 100; });
    if (!pakai.length) pakai = bacaan.slice();
    pakai.sort(function (a, b) { return a.acc - b.acc; });
    pakai = pakai.slice(0, Math.max(3, Math.ceil(pakai.length * 0.6)));
    var med = function (k) { var v = pakai.map(function (b) { return b[k]; }).sort(function (a, b) { return a - b; }); return v[Math.floor(v.length / 2)]; };
    var m = { lat: med('lat'), lon: med('lon') };
    var bersih = pakai.filter(function (b) { return Rules.jarak(b, m) <= Math.max(2 * b.acc, 3); });
    if (!bersih.length) bersih = pakai.slice(0, 1);
    var sw = 0, la = 0, lo = 0;
    bersih.forEach(function (b) { var w = 1 / (b.acc * b.acc); sw += w; la += b.lat * w; lo += b.lon * w; });
    var hasil = { lat: la / sw, lon: lo / sw, acc: bersih[0].acc, n: bacaan.length, dipakai: bersih.length };
    hasil.sebaran = Math.sqrt(bersih.reduce(function (s, b) { var d = Rules.jarak(b, hasil); return s + d * d; }, 0) / bersih.length);
    // akurasi dilaporkan konservatif: tidak lebih baik dari bacaan terbaik maupun sebaran titik
    hasil.acc = Math.max(hasil.acc, hasil.sebaran);
    return hasil;
  }
  function kunciGPS() {
    return new Promise(function (ok, gagal) {
      if (!navigator.geolocation) return gagal(new Error('GPS tidak tersedia. Pakai mode Plot.'));
      var mulai = Date.now(), selesai = false, maks = MASTER.konstanta.gps_akurasi_maks || 15;
      // bacaan GPS hangat 5 detik terakhir ikut dipakai supaya penguncian lebih cepat
      var bacaan = S.gpsBuf.filter(function (b) { return Date.now() - b.t <= 5000; }).slice();
      $('gpsOverlay').hidden = false; $('gpsTxt').textContent = bacaan.length ? 'GPS hangat · ' + bacaan.length + ' bacaan' : 'menunggu sinyal satelit... (tanpa internet bisa 30–60 detik di awal)';
      function akhir(err) {
        if (selesai) return; selesai = true;
        navigator.geolocation.clearWatch(w); clearInterval(tik); $('gpsOverlay').hidden = true;
        if (err) return gagal(err);
        if (!bacaan.length) return gagal(new Error('GPS belum mendapat posisi. Pindah ke tempat terbuka, tunggu sebentar, atau pakai mode Plot.'));
        ok(olahBacaan(bacaan));
      }
      function cek() {
        var dt = Date.now() - mulai, baik = bacaan.filter(function (b) { return b.acc <= TARGET_GPS; }).length;
        var best = bacaan.length ? Math.min.apply(null, bacaan.map(function (b) { return b.acc; })) : null;
        $('gpsTxt').textContent = bacaan.length ? bacaan.length + ' bacaan · terbaik ±' + (best < 10 ? best.toFixed(1) : Math.round(best)) + ' m · target ±' + TARGET_GPS + ' m · ' + Math.round(dt / 1000) + ' dtk' : 'menunggu sinyal satelit... ' + Math.round(dt / 1000) + ' dtk';
        if (baik >= 5 && dt >= 4000) return akhir();          // cukup banyak bacaan bagus
        if (bacaan.length >= 25) return akhir();
        if (dt >= 15000 && best !== null && best <= maks) return akhir();
        if (dt >= 30000 && bacaan.length) return akhir();      // waktu habis: pakai yang ada, nanti ditanya
        if (dt >= 90000) return akhir(new Error('GPS tidak mendapat sinyal satelit. Coba di tempat terbuka, jauh dari atap/pohon rapat, atau pakai mode Plot.'));
      }
      S.gpsBatal = function () { akhir(new Error('dibatalkan')); };
      var w = navigator.geolocation.watchPosition(function (p) {
        var b = catatBacaan(p); if (b && b.t >= mulai - 5000) bacaan.push(b); chipGps(); titikSaya(); cek();
      }, function (e) { if (e.code === 1) akhir(new Error('Izin lokasi ditolak. Aktifkan izin lokasi untuk aplikasi ini, atau pakai mode Plot.')); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 90000 });
      var tik = setInterval(cek, 1000);
    });
  }
  $('bGpsBatal').addEventListener('click', function () { if (S.gpsBatal) S.gpsBatal(); });
  $('bTandai').addEventListener('click', function () {
    if (S.mode === 'plot') { toast('Mode Plot: ketuk lokasi ' + S.objek + ' di peta.'); return; }
    if (!bolehUbah()) { toast('Lokasi sudah dikunci (status ' + STATUS[S.doc.lokasi.status] + ').'); return; }
    kunciGPS().then(function (p) {
      var maks = MASTER.konstanta.gps_akurasi_maks || 15;
      var lanjut = p.acc > maks ? pilihan('Akurasi GPS ±' + Math.round(p.acc) + ' m (' + p.n + ' bacaan) melebihi batas ' + maks + ' m. Di bawah atap atau pohon rapat akurasi turun.', [['simpan', 'Tetap simpan ±' + Math.round(p.acc) + ' m'], ['ulang', 'Ulangi penguncian GPS'], ['plot', 'Pindah ke mode Plot']]) : Promise.resolve('simpan');
      return lanjut.then(function (v) {
        if (v === 'ulang') { $('bTandai').click(); return; }
        if (v === 'plot') { $('segCara').querySelector('[data-m=plot]').click(); return; }
        if (v !== 'simpan') return;
        if (S.objek === 'rumah') tambahRumah(p.lat, p.lon, 'GPS', Math.round(p.acc * 10) / 10);
        else tambahTiang(p.lat, p.lon, 'GPS', Math.round(p.acc * 10) / 10);
      });
    }).catch(function (e) { if (e.message !== 'dibatalkan') toast(e.message); });
  });

  function nomorBerikut() {
    var n = 0;
    S.doc.tiang.filter(function (t) { return !t.dihapus; }).forEach(function (t) { var m = String(t.no || '').match(/(\d+)/); if (m) n = Math.max(n, +m[1]); });
    return 'T' + String(n + 1).padStart(2, '0');
  }
  function terdekat(lat, lon, kecuali) {
    var best = null, dm = 1e12;
    tiangAktif().forEach(function (t) { if (t.id === kecuali) return; var d = Rules.jarak(t, { lat: lat, lon: lon }); if (d < dm) { dm = d; best = t; } });
    return best ? { t: best, d: dm } : null;
  }
  function tambahTiang(lat, lon, sumber, akurasi) {
    if (!bolehUbah()) { toast('Lokasi sudah dikunci.'); return; }
    if (perluSelfie()) { mintaSelfie({ lat: lat, lon: lon }).then(function (ok) { if (ok) tambahTiang(lat, lon, sumber, akurasi); }); return; }
    var ind = S.induk && cariTiang(S.induk);
    if (ind && (ind.dihapus || ind.posisi === 'AKHIR')) ind = null;
    var titik = { lat: lat, lon: lon }, dekat = terdekat(lat, lon);
    if (ind && Rules.jarak(ind, titik) < 3) { toast('Terlalu dekat dengan ' + ind.no + ' (kurang dari 3 m). Untuk memindah tiang, seret simbolnya.'); return; }
    var maks = (MASTER.konstanta && MASTER.konstanta.gawang_maks) || 60, jauh = Math.max(maks * 1.5, 80);
    var keputusan;
    if (ind && Rules.jarak(ind, titik) > jauh) {
      // gawang dari induk terlalu panjang: kemungkinan surveyor memulai cabang baru
      var opsiS = [];
      if (dekat && dekat.t.id !== ind.id && dekat.t.posisi !== 'AKHIR') opsiS.push(['dekat', 'Sambung ke ' + dekat.t.no + ' (terdekat, ' + Math.round(dekat.d) + ' m)']);
      opsiS.push(['induk', 'Sambung ke ' + ind.no + ' (' + Math.round(Rules.jarak(ind, titik)) + ' m)']);
      opsiS.push(['lepas', 'Tanpa sambungan (tiang awal baru)']);
      keputusan = pilihan('Jarak dari tiang induk ' + ind.no + ' ' + Math.round(Rules.jarak(ind, titik)) + ' m, melebihi ' + jauh + ' m. Tiang ini disambung ke mana?', opsiS);
    } else keputusan = Promise.resolve(ind ? 'induk' : (dekat && !S.induk && S.lepasManual ? 'lepas' : 'induk'));
    keputusan.then(function (k) {
      if (!k) return;
      var dari = k === 'dekat' ? dekat.t : (k === 'induk' ? ind : null);
      var now = Date.now();
      var t = { id: uid('TG'), lokasi_id: S.doc.lokasi.id, no: nomorBerikut(), lat: lat, lon: lon, akurasi: akurasi, sumber_koordinat: sumber,
        status_aset: 'BARU', material: S.doc.lokasi.material_default || 'BETON', kode_tiang: '', trafo_kva: 0, trafo_kons: '', fco: false, schoor: 'auto',
        catatan: '', foto: [], kons: [], kons_off: [], posisi: dari ? '' : 'AWAL', created_at: now, updated_at: now };
      S.doc.tiang.push(t);
      var pesan = t.no + ' ditambahkan';
      if (dari) {
        var g = gawangBaru(dari, t, S.jenis);
        pesan += ', gawang ' + dari.no + '-' + t.no + ' ' + Rules.panjangPakai(g) + ' m';
      } else pesan += ' sebagai tiang awal (belum tersambung)';
      S.induk = t.id; S.lepasManual = false;
      simpan(S.doc).then(function () { gambar(); toast(pesan); });
    });
  }
  function gawangBaru(a, b, jenis) {
    var g = { id: uid('GW'), lokasi_id: S.doc.lokasi.id, dari: a.id, ke: b.id, jenis: jenis, status_aset: 'BARU',
      panjang_gps: Math.round(Rules.jarak(a, b) * 10) / 10, panjang_ukur: null, created_at: Date.now(), updated_at: Date.now() };
    S.doc.gawang.push(g); return g;
  }

  /* ---------- form tiang ---------- */
  function opsi(sel, nilai, daftar) {
    daftar.forEach(function (o) { sel.appendChild(el('option', { value: o[0], text: o[1], selected: String(o[0]) === String(nilai) })); });
    return sel;
  }
  function bukaTiang(t) {
    var idx = Rules.indeks(S.doc), an = Rules.analisisTiang(t, idx), dis = !bolehUbah();
    var f = el('div', { class: 'form' });
    if (t.dibongkar) { // tiang eksisting yang sudah diganti tiang sisip
      var pengganti = cariTiang(t.diganti_oleh);
      f.appendChild(el('h2', { text: 'Tiang ' + t.no + ' (dibongkar)' }));
      f.appendChild(el('div', { class: 'kons-info', text: 'Tiang eksisting ini diganti tiang sisip ' + (pengganti ? pengganti.no : '-') + '. Gawang eksisting sudah dipindah ke ' + (pengganti ? pengganti.no : 'tiang baru') + ', konstruksinya dihitung jasa pasang saja, dan tiang ini masuk upah bongkar tiang.' }));
      f.appendChild(el('div', { class: 'aksi' }, [
        pengganti ? el('button', { class: 'btn', type: 'button', text: 'Buka tiang sisip ' + pengganti.no, onclick: function () { bukaTiang(pengganti); } }) : null,
        dis || !pengganti ? null : el('button', { class: 'btn sek', type: 'button', text: 'Batalkan penggantian', onclick: function () {
          var c = cuplik(); batalGanti(pengganti);
          simpan(S.doc).then(function () { gambar(); tutupSheet(); toast('Penggantian dibatalkan. ' + t.no + ' kembali tersambung; ' + pengganti.no + ' tetap ada sebagai tiang baru tanpa sambungan eksisting.', { label: 'Urungkan', fn: function () { urungkan(c, 'Penggantian dikembalikan.'); } }); });
        } }),
        el('button', { class: 'btn sek', type: 'button', text: 'Tutup', onclick: tutupSheet })
      ]));
      bukaSheet(f); return;
    }
    f.appendChild(el('h2', { text: 'Tiang ' + t.no + (t.ganti_id ? ' (tiang sisip)' : '') }));
    if (t.ganti_id) {
      var lamaT = cariTiang(t.ganti_id);
      var tinggiB = opsi(el('select', { disabled: dis, onchange: function () { ubah('bongkar_tinggi', this.value, true); } }), t.bongkar_tinggi || '11', [['11', 'Tiang beton 11 m (11M-200)'], ['9', 'Tiang beton 9 m (9M-200)'], ['7', 'Tiang beton 7 m (7M-100)']]);
      f.appendChild(el('div', { class: 'sisip-info' }, [
        el('b', { text: 'Tiang sisip pengganti ' + (lamaT ? lamaT.no : '') }),
        el('span', { class: 'kecil', text: 'Konstruksi jaringan eksisting yang dipindah ke tiang ini ditulis hitam di gambar dan dihitung jasa pasang saja. Konstruksi jaringan baru dihitung material dan jasa.' }),
        el('label', {}, ['Tiang lama yang dibongkar', tinggiB]),
        dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Batalkan penggantian', onclick: function () {
          var c = cuplik(); batalGanti(t);
          simpan(S.doc).then(function () { gambar(); bukaTiang(t); toast('Penggantian dibatalkan.', { label: 'Urungkan', fn: function () { urungkan(c, 'Penggantian dikembalikan.'); } }); });
        } })
      ]));
    }
    if (t.status_aset === 'EKSISTING' && !dis && an.derajat > 0)
      f.appendChild(el('div', { class: 'sisip-info' }, [
        el('span', { class: 'kecil', text: 'Tiang eksisting ini akan dibongkar dan diganti tiang baru? Gawang eksisting dipindah ke tiang baru (jasa), tiang ini masuk upah bongkar, lalu jaringan baru bisa disambung dari tiang baru.' }),
        el('button', { class: 'btn', type: 'button', text: 'Ganti dengan tiang sisip baru', onclick: function () { gantiTiang(t); } })
      ]));
    if (kunci() && bolehKoreksi()) f.appendChild(el('div', { class: 'koreksi', text: 'Survei sudah dikunci. Anda mengedit sebagai ' + (Sync.sesi() || {}).peran + ': setiap perubahan dicatat sebagai koreksi gambar.' }));
    if (t.koreksi) f.appendChild(el('div', { class: 'kecil', text: 'Koreksi terakhir: ' + t.koreksi.apa + ' oleh ' + t.koreksi.oleh + ', ' + new Date(t.koreksi.at).toLocaleString('id-ID') }));
    var info = [an.grup !== '-' ? 'Grup ' + an.grup : 'Belum terhubung', t._peran ? 'peran ' + t._peran.toLowerCase() : null,
      t._sudut !== null && t._sudut !== undefined ? 'sudut ' + t._sudut + '°' : null, t.akurasi ? 'GPS ±' + t.akurasi + ' m' : (t.sumber_koordinat === 'PLOT' ? 'diplot di peta' : null)].filter(Boolean).join(' · ');
    f.appendChild(el('div', { class: 'kecil', text: info }));
    if (an.grup === '-' && tiangAktif().length > 1 && !dis) f.appendChild(el('div', { class: 'kons-info', text: t.no + ' belum tersambung ke jaringan. Pakai "Sambungkan ke tiang lain" lalu ketuk tiang tujuannya.' }));
    /* posisi tiang dalam jaringan: menentukan dari mana tarikan berikutnya dimulai */
    var POSISI = [['', 'Otomatis (lanjut dari tiang ini)'], ['AWAL', 'Tiang awal'], ['CABANG', 'Tiang percabangan'], ['AKHIR', 'Tiang akhir (jaringan berhenti)']];
    f.appendChild(el('label', {}, ['Posisi tiang', opsi(el('select', { disabled: dis, onchange: function () {
      var v = this.value; t.posisi = v; t.updated_at = Date.now(); catatKoreksi(t, 'posisi tiang');
      var pesan;
      if (v === 'AKHIR') {
        if (S.induk === t.id) S.induk = null;
        var cab = tiangAktif().filter(function (x) { return x.posisi === 'CABANG' && x.id !== t.id; }).slice(-1)[0];
        if (cab && !S.induk) S.induk = cab.id;
        pesan = 'Jaringan berhenti di ' + t.no + '. ' + (S.induk ? 'Tiang berikutnya menyambung dari ' + cariTiang(S.induk).no + '.' : 'Pilih tiang percabangan untuk tarikan berikutnya.');
      } else if (v === 'CABANG' || v === 'AWAL') { S.induk = t.id; pesan = 'Tiang berikutnya yang diplot langsung menyambung dari ' + t.no + '.'; }
      else pesan = 'Posisi ' + t.no + ' otomatis.';
      simpan(S.doc).then(function () { gambar(); bukaTiang(t); toast(pesan); });
    } }), t.posisi || '', POSISI)]));
    function ubah(k, v, hitungUlang) { t[k] = v; t.updated_at = Date.now(); catatKoreksi(t, k); simpan(S.doc).then(function () { gambar(); if (hitungUlang) bukaTiang(t); }); }
    var no = el('input', { value: t.no, disabled: dis, onchange: function () { ubah('no', this.value.trim() || t.no); } });
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Nomor', no]),
      el('label', {}, ['Status', opsi(el('select', { disabled: dis, onchange: function () { ubah('status_aset', this.value, true); } }), t.status_aset, [['BARU', 'Baru'], ['EKSISTING', 'Eksisting']])])
    ]));
    if (t.status_aset === 'EKSISTING') {
      // menentukan konstruksi tapping: JTM eksisting 1 fasa = CA5-2, 3 fasa = CA5-3 (SM29-2)
      f.appendChild(el('label', {}, ['JTM eksisting di tiang ini', opsi(el('select', { disabled: dis, onchange: function () { ubah('fasa_eksisting', Number(this.value), true); } }),
        String(Number(t.fasa_eksisting) === 3 ? 3 : 1), [['1', '1 fasa (tapping CA5-2)'], ['3', '3 fasa (tapping CA5-3, SM29-2)']])]));
    }
    /* ukuran tiang: tinggi (m) dan kekuatan (daN), bisa dikoreksi drafter */
    var mKode = String(t.kode_tiang || '').match(/^[CS](\d+)-(\d+)$/);
    var efektif = ((t.kons || []).filter(function (k) { return /^[CS]\d+-\d+$/.test(k.k); })[0] || {}).k || '';
    var tinggiSel = opsi(el('select', { disabled: dis, 'aria-label': 'Tinggi tiang' }), mKode ? mKode[1] : '', [['', 'Otomatis' + (efektif ? ' (' + efektif + ')' : '')], ['9', '9 m'], ['11', '11 m'], ['12', '12 m'], ['13', '13 m'], ['14', '14 m']]);
    var kuatSel = opsi(el('select', { disabled: dis || !mKode, 'aria-label': 'Kekuatan tiang' }), mKode ? mKode[2] : '200', [['100', '100 daN'], ['200', '200 daN'], ['350', '350 daN'], ['500', '500 daN']]);
    function setUkuran() { ubah('kode_tiang', tinggiSel.value ? 'C' + tinggiSel.value + '-' + (kuatSel.value || '200') : '', true); }
    tinggiSel.addEventListener('change', setUkuran); kuatSel.addEventListener('change', setUkuran);
    f.appendChild(el('label', {}, ['Material', opsi(el('select', { disabled: dis, onchange: function () { ubah('material', this.value, true); } }), t.material, [['BETON', 'Beton'], ['BESI', 'Besi']])]));
    f.appendChild(el('div', { class: 'baris2' }, [el('label', {}, ['Tinggi tiang', tinggiSel]), el('label', {}, ['Kekuatan', kuatSel])]));
    if (t.kode_tiang && !MASTER.tiang.some(function (x) { return x.k === t.kode_tiang; }))
      f.appendChild(el('div', { class: 'kons-info', text: t.kode_tiang + ' tidak ada di daftar tiang standar (' + MASTER.tiang.map(function (x) { return x.k; }).join(', ') + '), sehingga belum berharga di RAB.' }));
    var fco = el('input', { type: 'checkbox', disabled: dis, onchange: function () { ubah('fco', this.checked, true); } }); fco.checked = !!t.fco;
    var absw = el('input', { type: 'checkbox', disabled: dis, onchange: function () { ubah('absw', this.checked, true); } }); absw.checked = !!t.absw;
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Schoor', opsi(el('select', { disabled: dis, onchange: function () { ubah('schoor', this.value, true); } }), t.schoor || 'auto', [['auto', 'Otomatis'], ['ya', 'Ya'], ['tidak', 'Tidak']])]),
      el('div', { style: 'display:flex;gap:14px;align-items:end;flex-wrap:wrap' }, [el('label', { class: 'cek', style: 'min-height:44px' }, [fco, 'Pasang FCO']), el('label', { class: 'cek', style: 'min-height:44px' }, [absw, 'Pasang ABSW'])])
    ]));

    /* gardu trafo: tiang TM yang memikul JTM, trafo, dan awal JTR */
    var adaTrafo = Number(t.trafo_kva) > 0;
    f.appendChild(el('h3', { text: 'Gardu trafo' }));
    var konsTr = adaTrafo ? (t.trafo_kons || 'auto') : '';
    var pilihTr = [['', 'Tidak ada trafo'], ['auto', 'Ada, pilih otomatis sesuai posisi']].concat(Object.keys(Rules.TRAFO).map(function (k) { return [k, Rules.TRAFO[k].nama]; }));
    var trSel = opsi(el('select', { disabled: dis }), konsTr, pilihTr);
    trSel.addEventListener('change', function () {
      var v = this.value;
      if (!v) { t.trafo_kva = 0; t.trafo_kons = ''; }
      else {
        t.trafo_kons = v === 'auto' ? '' : v;
        var fasa = v === 'auto' ? (an.fasa3 ? 3 : 1) : Rules.TRAFO[v].fasa;
        if (Rules.KVA[fasa].indexOf(Number(t.trafo_kva)) < 0) t.trafo_kva = 50;
      }
      ubah('updated_at', Date.now(), true);
    });
    var kvaFasa = adaTrafo ? Rules.konstruksiTrafo(t, an).info.fasa : 1;
    var kvaSel = opsi(el('select', { disabled: dis || !adaTrafo, onchange: function () { ubah('trafo_kva', Number(this.value), true); } }),
      adaTrafo ? Number(t.trafo_kva) : '', adaTrafo ? Rules.KVA[kvaFasa].map(function (k) { return [k, k + ' kVA']; }) : [['', '-']]);
    f.appendChild(el('div', { class: 'baris2' }, [el('label', {}, ['Konstruksi gardu', trSel]), el('label', {}, ['Kapasitas', kvaSel])]));
    if (adaTrafo) {
      var tr = Rules.konstruksiTrafo(t, an);
      var bagian = ['JTM: ' + (an.jtm ? (an.jtm.d === 1 ? 'ujung (dead end)' : 'lewat, sudut ' + an.jtm.sudut + '°') : 'belum terhubung'),
        'Trafo: ' + tr.kode + ' ' + tr.kva + ' kVA' + (tr.otomatis ? ' (otomatis)' : ''),
        'JTR: ' + (an.jtr ? an.jtr.d + ' ruas keluar' : 'belum ada ruas keluar')];
      f.appendChild(el('div', { class: 'gardu' }, bagian.map(function (b) { return el('span', { text: b }); })));
    }

    f.appendChild(el('h3', { text: 'Konstruksi' }));
    var kons = el('div', { class: 'kons' });
    var saranSemua = Rules.saran(t, idx, { netral: S.doc.lokasi.netral });
    var tampil = (t.kons || []).slice();
    // saran yang ditolak ditampilkan (bisa dicentang lagi), kecuali kodenya sudah diganti versi manual
    (t.kons_off || []).forEach(function (k) { if (tampil.some(function (x) { return Rules.kunciKons(x) === k; })) return; var s = saranSemua.filter(function (x) { return Rules.kunciKons(x) === k; })[0]; if (s) tampil.push(Object.assign({}, s, { off: true })); });
    if (!tampil.length) kons.appendChild(el('div', { class: 'kons-item' }, [el('span'), el('span', { class: 'kecil', text: 'Hubungkan tiang dengan gawang agar muncul saran.' }), el('span')]));
    saranSemua.filter(function (x) { return x.src === 'INFO'; }).forEach(function (x) { kons.appendChild(el('div', { class: 'kons-info', text: x.why })); });
    // paket schoor: CE1-2/SE1-2 + F1-2 + CM2-12A/SM2-12A selalu berjumlah sama
    function namaPaket() { var besi = t.material === 'BESI'; return (besi ? 'SE1-2' : 'CE1-2') + ', F1-2, dan ' + (besi ? 'SM2-12A' : 'CM2-12A'); }
    function jmlSchoor() { return Math.max.apply(null, [0].concat((t.kons || []).filter(function (x) { return /^(CE|SE)\d/.test(x.k) && !x.pindah; }).map(function (x) { return Number(x.q) || 0; }))); }
    function paketBaru(x) { return Rules.paketSchoor(x.k) && !x.pindah; } // schoor pindahan diatur per baris, bukan sebagai paket baru
    function aturPaketSchoor(n) {
      var besi = t.material === 'BESI', guyAda = (t.kons || []).filter(function (x) { return /^(CE|SE)\d/.test(x.k); })[0];
      var kode = [guyAda ? guyAda.k : (besi ? 'SE1-2' : 'CE1-2'), 'F1-2', besi ? 'SM2-12A' : 'CM2-12A'];
      var saranK = saranSemua.filter(paketBaru).map(function (x) { return x.k; });
      t.kons = (t.kons || []).filter(function (x) { return !paketBaru(x); });
      t.kons_off = (t.kons_off || []).filter(function (k) { return !Rules.paketSchoor(k); }).concat(saranK);
      if (n > 0) kode.forEach(function (k, i) { t.kons.push({ k: k, q: n, src: 'MANUAL', why: ['paket schoor (guy)', 'paket schoor (anchor)', 'paket schoor (grounding schoor)'][i] + ', diubah manual' }); });
    }
    function konfirmasiPaket(n) {
      return confirm('Schoor adalah satu paket: ' + namaPaket() + '.\n\n' + (n > 0 ? 'Jumlah ketiganya akan disamakan menjadi ' + n + ' set.' : 'Ketiganya akan dihapus dari tiang ini.') + '\nGambar ABD menampilkan ' + n + ' simbol schoor.\n\nLanjutkan?');
    }
    tampil.forEach(function (it) {
      var cb = el('input', { type: 'checkbox', disabled: dis, 'aria-label': 'Pakai ' + it.k });
      cb.checked = !it.off;
      cb.addEventListener('change', function () {
        if (paketBaru(it)) {
          var nCb = cb.checked ? Math.max(1, Number(it.q) || 1) : 0;
          if (!konfirmasiPaket(nCb)) { cb.checked = !cb.checked; return; }
          if (nCb) { t.kons_off = (t.kons_off || []).filter(function (k) { return !Rules.paketSchoor(k); }); t.kons = (t.kons || []).filter(function (x) { return !(x.src === 'MANUAL' && paketBaru(x)); }); }
          else aturPaketSchoor(0);
          ubah('updated_at', Date.now(), true); return;
        }
        var kk = Rules.kunciKons(it);
        if (it.src === 'MANUAL') { t.kons = t.kons.filter(function (x) { return !(x.src === 'MANUAL' && Rules.kunciKons(x) === kk); }); }
        else { t.kons_off = t.kons_off || []; if (cb.checked) t.kons_off = t.kons_off.filter(function (k) { return k !== kk; }); else t.kons_off.push(kk); }
        ubah('updated_at', Date.now(), true);
      });
      var q = el('input', { type: 'number', min: 0, step: 1, value: it.q, disabled: dis || it.off, 'aria-label': 'Jumlah ' + it.k });
      q.addEventListener('change', function () {
        var v = Math.max(0, Number(q.value) || 0);
        if (paketBaru(it)) {
          if (!konfirmasiPaket(v)) { q.value = it.q; return; }
          aturPaketSchoor(v); ubah('updated_at', Date.now(), true); return;
        }
        var kq = Rules.kunciKons(it);
        t.kons = t.kons.filter(function (x) { return Rules.kunciKons(x) !== kq; });
        if (it.src !== 'MANUAL') { t.kons_off = (t.kons_off || []).concat([kq]); }
        if (v > 0) { var mq = { k: it.k, q: v, src: 'MANUAL', why: 'diubah manual' }; if (it.pindah) mq.pindah = true; t.kons.push(mq); }
        ubah('updated_at', Date.now(), true);
      });
      var hal = it.bs || bukuSaku(it.k);
      var judulK = /^BT-\d+M$/.test(it.k) ? 'Bongkar tiang ' + it.k.slice(3) : it.k;
      kons.appendChild(el('div', { class: 'kons-item' + (it.off ? ' off' : '') + (it.pindah ? ' pindah' : '') }, [cb,
        el('span', {}, [el('b', { text: judulK }), it.pindah ? el('i', { class: 'lencana-pindah', text: 'pindah · jasa saja' }) : null,
          el('span', { class: 'why', text: (it.src === 'MANUAL' ? 'manual' + (it.pindah ? ', dipindah dari tiang eksisting' : '') : it.why) + (hal ? ' · Buku saku hal. ' + hal : '') })]), q]));
    });
    f.appendChild(kons);
    if (!dis) {
      var dl = el('datalist', { id: 'dlKode' });
      MASTER.kode.forEach(function (k) { dl.appendChild(el('option', { value: k.k, label: k.d || k.g || '' })); });
      var inp = el('input', { list: 'dlKode', placeholder: 'Tambah kode, misal CA2 atau SE1-2', autocomplete: 'off' });
      var tambah = el('button', { class: 'btn sek', type: 'button', text: 'Tambah', onclick: function () {
        var k = inp.value.trim().toUpperCase().replace(/’/g, "'");
        var ada = MASTER.kode.some(function (x) { return x.k.toUpperCase() === k; }) || MASTER.tiang.some(function (x) { return x.k === k; });
        if (!ada) { toast('Kode ' + k + ' tidak ada di master. Pilih dari daftar.'); return; }
        var asli = (MASTER.kode.filter(function (x) { return x.k.toUpperCase() === k; })[0] || {}).k || k;
        if (Rules.paketSchoor(asli)) {
          var nBaru = jmlSchoor() + 1;
          if (!konfirmasiPaket(nBaru)) return;
          aturPaketSchoor(nBaru); inp.value = ''; ubah('updated_at', Date.now(), true); return;
        }
        var sbgPindah = !!(cekPindah && cekPindah.checked);
        if (!sbgPindah && Rules.jtrLama(asli)) { toast('Konstruksi JTR memakai kode tiang besi: ' + asli + ' menjadi ' + Rules.jtrS(asli)); asli = Rules.jtrS(asli); }
        var baruK = { k: asli, q: 1, src: 'MANUAL', why: 'ditambah manual' };
        if (sbgPindah) baruK.pindah = true;
        t.kons = (t.kons || []).filter(function (x) { return Rules.kunciKons(x) !== Rules.kunciKons(baruK); }).concat([baruK]);
        ubah('updated_at', Date.now(), true);
      } });
      var cekPindah = t.ganti_id ? el('input', { type: 'checkbox', 'aria-label': 'Konstruksi eksisting yang dipindah' }) : null;
      f.appendChild(dl);
      f.appendChild(el('div', { class: 'baris2' }, [inp, tambah]));
      if (cekPindah) f.appendChild(el('label', { class: 'cek' }, [cekPindah, ' Kode yang ditambah adalah konstruksi eksisting yang dipindah (jasa saja)']));
    }

    f.appendChild(el('h3', { text: 'Posisi' }));
    var latIn = el('input', { type: 'number', step: '0.000001', value: Number(t.lat).toFixed(6), disabled: dis, 'aria-label': 'Lintang' });
    var lonIn = el('input', { type: 'number', step: '0.000001', value: Number(t.lon).toFixed(6), disabled: dis, 'aria-label': 'Bujur' });
    function setKoord() {
      var la = Number(latIn.value), lo = Number(lonIn.value);
      if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180)) { toast('Koordinat tidak valid.'); return; }
      t.lat = la; t.lon = lo; t.sumber_koordinat = 'KOREKSI'; perbaruiPanjang(t); ubah('updated_at', Date.now(), true);
    }
    latIn.addEventListener('change', setKoord); lonIn.addEventListener('change', setKoord);
    f.appendChild(el('div', { class: 'baris2' }, [el('label', {}, ['Lintang (lat)', latIn]), el('label', {}, ['Bujur (lon)', lonIn])]));
    if (!dis) f.appendChild(el('div', { class: 'aksi' }, [el('button', { class: 'btn sek', type: 'button', text: 'Geser di peta', onclick: function () {
      S.geser = t.id; tutupSheet(); pilihTab('tPeta'); gambar();
      var tg = cariTiang(t.id); if (S.peta && tg) S.peta.setView([tg.lat, tg.lon], Math.max(S.peta.getZoom(), 18));
      toast('Tekan dan seret simbol ' + t.no + ' (bersorot oranye) ke posisi yang benar.');
    } })]));

    f.appendChild(el('h3', { text: 'Foto dan catatan' }));
    var foto = el('div', { class: 'foto' });
    (t.foto || []).forEach(function (fid) {
      DB.get('foto', fid).then(function (x) {
        if (!x || !x.blob) return;
        var src = URL.createObjectURL(x.blob), m = x.meta || {};
        foto.appendChild(el('a', { href: x.kecil && x.url ? x.url : src, target: '_blank', rel: 'noopener', class: 'foto-item', title: x.kecil && x.url ? 'Buka foto ukuran penuh di Drive' : 'Buka foto' }, [
          el('img', { src: src, alt: 'Foto ' + t.no }),
          el('span', { text: (m.jam || '') + (x.drive_id ? ' · di Drive' : (Sync.modeDemo() ? '' : ' · antre')) })
        ]));
      });
    });
    f.appendChild(foto);
    var fin = el('input', { type: 'file', accept: 'image/*', capture: 'environment', disabled: dis });
    fin.addEventListener('change', function () { if (fin.files[0]) simpanFoto(t, fin.files[0], 'tiang').then(function () { bukaTiang(t); }); });
    f.appendChild(el('label', {}, ['Ambil foto', fin]));
    f.appendChild(el('label', {}, ['Catatan', el('textarea', { rows: 2, disabled: dis, onchange: function () { ubah('catatan', this.value); } }, [t.catatan || ''])]));

    f.appendChild(el('div', { class: 'aksi' }, [
      el('button', { class: 'btn', type: 'button', text: 'Jadikan induk', onclick: function () { S.induk = t.id; gambar(); tutupSheet(); toast(t.no + ' menjadi induk gawang berikutnya.'); } }),
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Pindahkan sambungan', title: 'Lepas gawang masuk dari tiang sebelumnya lalu sambungkan ke tiang lain', onclick: function () {
        S.pindah = t.id; S.sambung = null; tutupSheet(); pilihTab('tPeta'); gambar();
        var lama = S.doc.gawang.filter(function (g) { return !g.dihapus && g.ke === t.id; }).map(function (g) { var a = cariTiang(g.dari); return a ? a.no : ''; }).filter(Boolean);
        toast('Ketuk tiang yang menjadi sumber ' + t.no + (lama.length ? ' (gawang dari ' + lama.join(', ') + ' akan dilepas)' : '') + '. Ketuk peta kosong untuk batal.');
      } }),
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Sambungkan ke tiang lain', onclick: function () {
        S.sambung = t.id; tutupSheet(); pilihTab('tPeta'); gambar();
        toast('Ketuk tiang yang akan disambung dengan ' + t.no + '. Ketuk peta kosong untuk batal.');
      } }),
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Hubungkan dari induk', onclick: function () {
        var ind = S.induk && cariTiang(S.induk);
        if (!ind || ind.id === t.id) { toast('Pilih induk lain dulu.'); return; }
        var g = gawangBaru(ind, t, S.jenis); simpan(S.doc).then(function () { gambar(); tutupSheet(); toast('Gawang ' + ind.no + '-' + t.no + ' ' + Rules.panjangPakai(g) + ' m'); });
      } }),
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Pindah ke GPS saya', onclick: function () {
        kunciGPS().then(function (p) {
          t.lat = p.lat; t.lon = p.lon; t.akurasi = Math.round(p.acc * 10) / 10; t.sumber_koordinat = t.sumber_koordinat === 'PLOT' ? 'KOREKSI' : 'GPS';
          perbaruiPanjang(t); catatKoreksi(t, 'posisi GPS');
          ubah('updated_at', Date.now(), true);
        }).catch(function (e) { toast(e.message); });
      } }),
      dis ? null : el('button', { class: 'btn bahaya', type: 'button', text: 'Hapus tiang', onclick: function () {
        hapusTiang(t).then(function (v) { if (v) tutupSheet(); });
      } }),
      el('button', { class: 'btn sek', type: 'button', text: 'Tutup', onclick: tutupSheet })
    ]));
    bukaSheet(f);
  }
  function bukuSaku(k) { var m = MASTER.kode.filter(function (x) { return x.k === k; })[0]; return m && m.bs; }

  /* ---------- foto bercap waktu dan lokasi ---------- */
  function waktuWIB(ms) {
    var d = new Date(ms), f = function (o) { return new Intl.DateTimeFormat('id-ID', Object.assign({ timeZone: 'Asia/Jakarta' }, o)).format(d); };
    try {
      return { tanggal: f({ weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }), jam: f({ hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).replace(/\./g, ':') + ' WIB',
        iso: new Date(ms + 7 * 3600e3).toISOString().replace('Z', '+07:00') };
    } catch (e) { return { tanggal: d.toLocaleDateString(), jam: d.toLocaleTimeString(), iso: d.toISOString() }; }
  }
  function posisiCepat(t) {
    // posisi ponsel saat memotret (maks 8 detik); bila gagal pakai koordinat tiang
    return new Promise(function (ok) {
      var cadangan = { lat: t.lat, lon: t.lon, acc: t.akurasi || null, sumber: 'koordinat tiang' };
      if (!navigator.geolocation) return ok(cadangan);
      var h = S.gpsAkhir; // GPS hangat dari tab Peta: langsung pakai bila masih segar
      if (h && Date.now() - h.t < 15000 && h.acc <= 50) return ok({ lat: h.lat, lon: h.lon, acc: h.acc, sumber: 'GPS saat foto' });
      var selesai = false, tm = setTimeout(function () { if (!selesai) { selesai = true; ok(cadangan); } }, 8000);
      navigator.geolocation.getCurrentPosition(function (p) {
        if (selesai) return; selesai = true; clearTimeout(tm);
        ok({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, sumber: 'GPS saat foto' });
      }, function () { if (!selesai) { selesai = true; clearTimeout(tm); ok(cadangan); } }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 7500 });
    });
  }
  function bungkus(g, teks, lebarMaks) {
    var kata = String(teks).split(' '), baris = [], kini = '';
    kata.forEach(function (k) { var c = kini ? kini + ' ' + k : k; if (g.measureText(c).width > lebarMaks && kini) { baris.push(kini); kini = k; } else kini = c; });
    if (kini) baris.push(kini);
    return baris;
  }
  function cap(c, meta) {
    var g = c.getContext('2d'), W = c.width, H = c.height, u = Math.max(14, Math.round(Math.min(W, H) / 32)), pad = Math.round(u * 0.8);
    var isi = [
      { t: meta.tanggal + '  ' + meta.jam, b: true, s: 1.25 },
      { t: meta.tiang, b: true, s: 1 },
      { t: meta.wilayah, s: 0.9 },
      { t: meta.koordinat, s: 0.9 },
      { t: meta.unit, s: 0.9 },
      { t: 'Survei Lisdes · PLN UP2K Provinsi Jateng', s: 0.75, warna: '#7fe0cf' }
    ];
    var baris = [];
    isi.forEach(function (x) {
      if (!x.t) return;
      g.font = (x.b ? '700 ' : '400 ') + Math.round(u * x.s) + 'px system-ui, Arial, sans-serif';
      bungkus(g, x.t, W - pad * 2 - u * 0.6).forEach(function (bt) { baris.push({ t: bt, f: g.font, h: Math.round(u * x.s * 1.32), w: x.warna }); });
    });
    var tinggi = baris.reduce(function (a, x) { return a + x.h; }, 0) + pad * 1.6;
    g.fillStyle = 'rgba(11,58,67,0.72)'; g.fillRect(0, H - tinggi, W, tinggi);
    g.fillStyle = '#2bb5a0'; g.fillRect(0, H - tinggi, Math.round(u * 0.35), tinggi);
    var y = H - tinggi + pad * 0.8;
    g.textBaseline = 'top';
    baris.forEach(function (x) { g.font = x.f; g.fillStyle = x.w || '#ffffff'; g.fillText(x.t, pad + u * 0.3, y); y += x.h; });
  }
  // tambahkan awalan wilayah hanya bila nilainya belum diawali kata itu (hindari "Desa Desa ...")
  function awalan(pre, v, panjang) {
    v = String(v || '').trim(); if (!v) return '';
    var re = new RegExp('^(' + pre.replace('.', '\\.') + (panjang ? '|' + panjang : '') + ')\\b', 'i');
    return re.test(v) ? v : pre + ' ' + v;
  }
  /* perkecil foto lalu tempel cap waktu dan lokasi */
  function olahFoto(file, meta) {
    return new Promise(function (ok) {
      var img = new Image();
      img.onload = function () {
        var sk = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = el('canvas'); c.width = Math.round(img.width * sk); c.height = Math.round(img.height * sk);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        cap(c, meta);
        c.toBlob(function (b) { ok({ blob: b, meta: meta }); }, 'image/jpeg', 0.78);
      };
      img.onerror = function () { ok({ blob: file, meta: meta }); };
      img.src = URL.createObjectURL(file);
    });
  }

  /* ---------- foto selfie petugas: ditawarkan sebelum tiang awal ditandai, boleh dilewati dan ditambahkan belakangan ----------
     Sumber foto: kamera depan atau file/galeri. Untuk foto dari file, koordinat cap diambil dari tiang awal (bila sudah ada)
     supaya upload belakangan dari kantor tidak tercap koordinat kantor. */
  function perluSelfie() { return S.doc && !S.doc.lokasi.selfie && !S.doc.lokasi.selfie_lewati && !tiangAktif().length; }
  function mintaSelfie(titik, mode) { // mode: undefined (sebelum tiang awal), 'ulang', 'tambah'
    return new Promise(function (selesai) {
      var l = S.doc.lokasi, ses = Sync.sesi() || {}, ulang = mode === 'ulang', awal = !mode;
      var finKamera = el('input', { type: 'file', accept: 'image/*', capture: 'user', style: 'display:none' });
      var finFile = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      var status = el('p', { class: 'kecil' });
      var tKamera = el('button', { class: 'btn btn-besar', type: 'button', text: 'Ambil foto selfie', onclick: function () { finKamera.click(); } });
      var tFile = el('button', { class: 'btn sek', type: 'button', text: 'Pilih dari file / galeri', onclick: function () { finFile.click(); } });
      function proses(file, dariFile) {
        if (!file) return;
        tKamera.disabled = tFile.disabled = true; status.textContent = 'Memproses foto' + (dariFile ? '...' : ' dan mengambil posisi GPS...');
        var waktu = file.lastModified && Math.abs(Date.now() - file.lastModified) < 864e5 * 60 ? file.lastModified : Date.now();
        var lama = Date.now() - waktu > 30 * 60000;
        var t0 = tiangAktif()[0], cari;
        if (dariFile && t0 && isFinite(t0.lat)) cari = Promise.resolve({ lat: t0.lat, lon: t0.lon, acc: t0.akurasi, sumber: 'tiang awal ' + t0.no });
        else if (dariFile && titik && isFinite(titik.lat)) cari = Promise.resolve({ lat: titik.lat, lon: titik.lon, acc: '', sumber: 'titik tiang awal' });
        else cari = posisiCepat({ lat: titik ? titik.lat : NaN, lon: titik ? titik.lon : NaN });
        cari.then(function (pos) {
          var w = waktuWIB(waktu), adaPos = isFinite(pos.lat) && isFinite(pos.lon);
          var meta = {
            tanggal: w.tanggal, jam: w.jam, waktu_iso: w.iso,
            tiang: 'Selfie petugas survei · ' + (l.surveyor || ses.nama || ses.email || ''),
            wilayah: [awalan('Dusun', l.dusun || l.nama || '-'), awalan('Desa', l.desa), awalan('Kec.', l.kecamatan, 'Kecamatan'), awalan('Kab.', l.kabupaten, 'Kabupaten')].filter(Boolean).join(', '),
            koordinat: adaPos ? Number(pos.lat).toFixed(6) + ', ' + Number(pos.lon).toFixed(6) + (pos.acc ? ' · ±' + Math.round(pos.acc) + ' m' : '') + ' (' + pos.sumber + ')' : 'koordinat belum tersedia',
            unit: [l.ulp ? 'ULP ' + l.ulp : '', l.up3 ? 'UP3 ' + l.up3 : '', dariFile ? 'Diunggah dari file' : 'Mulai survei'].filter(Boolean).join(' · '),
            lat: adaPos ? pos.lat : '', lon: adaPos ? pos.lon : '', akurasi: pos.acc || '', sumber_koordinat: pos.sumber, tiang_no: 'SELFIE',
            dusun: l.dusun || l.nama || '', desa: l.desa || '', surveyor: ses.email || '', sumber_foto: dariFile ? 'FILE' : 'KAMERA'
          };
          return olahFoto(file, meta);
        }).then(function (h) {
          var fid = uid('FS');
          return DB.put('foto', fid, { blob: h.blob, meta: h.meta, tiang_id: '', rumah_id: '', jenis: 'SELFIE', lokasi_id: l.id, created_at: Date.now() })
            .then(function () { return Sync.modeDemo() ? null : Sync.antreFoto(fid); })
            .then(function () { l.selfie = fid; l.selfie_at = h.meta.waktu_iso; l.selfie_lewati = false; l.updated_at = Date.now(); return simpan(S.doc); })
            .then(function () {
              tutupSheet();
              toast((lama ? 'Selfie tersimpan. Cap waktu memakai waktu foto asli (' + h.meta.tanggal + ' ' + h.meta.jam + ').' : 'Selfie petugas bercap waktu tersimpan.') + (awal ? ' Silakan tandai tiang awal.' : ''));
              selesai(true);
            });
        }).catch(function (e) { tKamera.disabled = tFile.disabled = false; status.textContent = 'Gagal memproses foto: ' + e.message; });
      }
      finKamera.addEventListener('change', function () { proses(finKamera.files && finKamera.files[0], false); });
      finFile.addEventListener('change', function () { proses(finFile.files && finFile.files[0], true); });
      var isi = el('div', { class: 'selfie-minta' }, [
        el('div', { class: 'selfie-ikon' }, [ikon('M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-4.4 0-8 2.2-8 5v1h16v-1c0-2.8-3.6-5-8-5z')]),
        el('h2', { text: ulang ? 'Ganti selfie petugas' : (awal ? 'Foto selfie petugas' : 'Tambah selfie petugas') }),
        el('p', { text: (awal ? 'Ambil foto selfie Anda di lokasi survei, atau lewati dulu dan tambahkan belakangan dari tab Info. ' : '') + 'Foto diberi cap tanggal, jam, koordinat, dan nama lokasi, lalu dipakai di laporan hasil survei.' }),
        tKamera, tFile, finKamera, finFile, status,
        awal ? el('button', { class: 'btn sek', type: 'button', text: 'Lewati, tambahkan nanti', onclick: function () {
          // tidak ditanya lagi untuk lokasi ini; laporan menandai selfie belum ada
          l.selfie_lewati = true; l.updated_at = Date.now(); simpan(S.doc); tutupSheet();
          toast('Selfie dilewati. Tambahkan kapan saja dari tab Info.'); selesai(true);
        } }) : el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: function () { tutupSheet(); selesai(false); } })
      ]);
      bukaSheet(isi);
    });
  }
  function simpanFoto(t, file, jenis) {
    jenis = jenis || 'tiang';
    var l = S.doc.lokasi, ses = Sync.sesi() || {}, waktu = file.lastModified && Math.abs(Date.now() - file.lastModified) < 864e5 * 30 ? file.lastModified : Date.now();
    toast('Memproses foto dan mengambil posisi...');
    return posisiCepat(t).then(function (pos) {
      var w = waktuWIB(waktu), kons = (t.kons || []).filter(function (k) { return /^[CS]\d+-\d+/.test(k.k); })[0];
      var meta = {
        waktu_iso: w.iso, tanggal: w.tanggal, jam: w.jam,
        tiang: jenis === 'rumah'
          ? 'Rumah ' + t.no + (t.nama ? ' · ' + t.nama : '') + ' · ' + (STATUS_RUMAH[t.status] || '') + (t.daya_va ? ' · ' + t.daya_va + ' VA' : '')
          : 'Tiang ' + t.no + (kons ? ' · ' + kons.k : '') + ' · ' + (t.status_aset === 'EKSISTING' ? 'Eksisting' : 'Baru') + (Number(t.trafo_kva) > 0 ? ' · Trafo ' + t.trafo_kva + ' kVA' : ''),
        wilayah: [awalan('Dusun', l.dusun || l.nama || '-'), awalan('Desa', l.desa), awalan('Kec.', l.kecamatan, 'Kecamatan'), awalan('Kab.', l.kabupaten, 'Kabupaten')].filter(Boolean).join(', '),
        koordinat: Number(pos.lat).toFixed(6) + ', ' + Number(pos.lon).toFixed(6) + (pos.acc ? ' · ±' + Math.round(pos.acc) + ' m' : '') + ' (' + pos.sumber + ')',
        unit: [l.ulp ? 'ULP ' + l.ulp : '', l.up3 ? 'UP3 ' + l.up3 : '', ses.nama && ses.nama !== 'Mode demo' ? 'Surveyor: ' + ses.nama : ''].filter(Boolean).join(' · '),
        lat: pos.lat, lon: pos.lon, akurasi: pos.acc, sumber_koordinat: pos.sumber, tiang_no: t.no,
        dusun: l.dusun || l.nama || '', desa: l.desa || '', surveyor: ses.email || ''
      };
      return olahFoto(file, meta);
    }).then(function (h) {
      var fid = uid('FT');
      t.foto = (t.foto || []).concat([fid]); t.updated_at = Date.now();
      return DB.put('foto', fid, { blob: h.blob, meta: h.meta, tiang_id: jenis === 'tiang' ? t.id : '', rumah_id: jenis === 'rumah' ? t.id : '', lokasi_id: l.id, created_at: Date.now() })
        .then(function () { return Sync.modeDemo() ? null : Sync.antreFoto(fid); })
        .then(function () { return simpan(S.doc); })
        .then(function () { toast('Foto bercap waktu dan lokasi tersimpan (' + Math.round(h.blob.size / 1024) + ' KB).'); });
    });
  }

  /* ---------- rumah tangga ---------- */
  var STATUS_RUMAH = { CALON: 'Calon pelanggan', BELUM: 'Belum berlistrik', SUDAH: 'Sudah berlistrik' };
  function nomorRumah() {
    var n = 0;
    (S.doc.rumah || []).forEach(function (r) { var m = String(r.no || '').match(/(\d+)/); if (m) n = Math.max(n, +m[1]); });
    return 'R' + String(n + 1).padStart(2, '0');
  }
  function tiangTerdekat(r) {
    var best = null, d = 1e9;
    tiangAktif().forEach(function (t) { var x = Rules.jarak(r, t); if (x < d) { d = x; best = t; } });
    return best ? { t: best, m: Math.round(d) } : null;
  }
  function tambahRumah(lat, lon, sumber, akurasi) {
    if (!bolehUbah()) { toast('Lokasi sudah dikunci.'); return; }
    var now = Date.now(), r = { id: uid('RM'), lokasi_id: S.doc.lokasi.id, no: nomorRumah(), lat: lat, lon: lon, akurasi: akurasi, sumber_koordinat: sumber,
      nama: '', alamat: '', status: 'CALON', daya_va: 900, jiwa: '', catatan: '', foto: [], created_at: now, updated_at: now };
    S.doc.rumah = (S.doc.rumah || []).concat([r]);
    simpan(S.doc).then(function () { gambar(); bukaRumah(r); });
  }
  function bukaRumah(r) {
    var dis = !bolehUbah(), f = el('div', { class: 'form' }), dekat = tiangTerdekat(r);
    f.appendChild(el('h2', { text: 'Rumah ' + r.no }));
    f.appendChild(el('div', { class: 'kecil', text: [dekat ? 'Tiang terdekat ' + dekat.t.no + ' (' + dekat.m + ' m, perkiraan panjang SR)' : 'Belum ada tiang', r.akurasi ? 'GPS ±' + r.akurasi + ' m' : (r.sumber_koordinat === 'PLOT' ? 'diplot di peta' : '')].filter(Boolean).join(' · ') }));
    function ubah(k, v, ulang) { r[k] = v; r.updated_at = Date.now(); catatKoreksi(r, k); simpan(S.doc).then(function () { gambar(); if (ulang) bukaRumah(r); }); }
    f.appendChild(el('label', {}, ['Nama kepala keluarga', el('input', { value: r.nama || '', disabled: dis, autocomplete: 'off', onchange: function () { ubah('nama', this.value.trim()); } })]));
    f.appendChild(el('label', {}, ['Alamat / RT-RW', el('input', { value: r.alamat || '', disabled: dis, onchange: function () { ubah('alamat', this.value.trim()); } })]));
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Status', opsi(el('select', { disabled: dis, onchange: function () { ubah('status', this.value, true); } }), r.status, Object.keys(STATUS_RUMAH).map(function (k) { return [k, STATUS_RUMAH[k]]; }))]),
      el('label', {}, ['Daya diusulkan', opsi(el('select', { disabled: dis, onchange: function () { ubah('daya_va', Number(this.value)); } }), r.daya_va || 900, [[450, '450 VA'], [900, '900 VA'], [1300, '1.300 VA'], [2200, '2.200 VA']])])
    ]));
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Jumlah jiwa', el('input', { type: 'number', min: 0, step: 1, inputmode: 'numeric', value: r.jiwa || '', disabled: dis, onchange: function () { ubah('jiwa', Number(this.value) || ''); } })]),
      el('label', {}, ['Nomor', el('input', { value: r.no, disabled: dis, onchange: function () { ubah('no', this.value.trim() || r.no, true); } })])
    ]));
    f.appendChild(el('h3', { text: 'Foto rumah' }));
    var foto = el('div', { class: 'foto' });
    (r.foto || []).forEach(function (fid) {
      DB.get('foto', fid).then(function (x) {
        if (!x || !x.blob) return;
        var src = URL.createObjectURL(x.blob), m = x.meta || {};
        foto.appendChild(el('a', { href: x.kecil && x.url ? x.url : src, target: '_blank', rel: 'noopener', class: 'foto-item' }, [el('img', { src: src, alt: 'Foto rumah ' + r.no }), el('span', { text: (m.jam || '') + (x.drive_id ? ' · di Drive' : (Sync.modeDemo() ? '' : ' · antre')) })]));
      });
    });
    f.appendChild(foto);
    var fin = el('input', { type: 'file', accept: 'image/*', capture: 'environment', disabled: dis });
    fin.addEventListener('change', function () { if (fin.files[0]) simpanFoto(r, fin.files[0], 'rumah').then(function () { bukaRumah(r); }); });
    f.appendChild(el('label', {}, ['Ambil foto rumah', fin]));
    f.appendChild(el('label', {}, ['Catatan', el('textarea', { rows: 2, disabled: dis, onchange: function () { ubah('catatan', this.value); } }, [r.catatan || ''])]));
    f.appendChild(el('div', { class: 'aksi' }, [
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Geser di peta', onclick: function () { S.geser = r.id; tutupSheet(); pilihTab('tPeta'); gambar(); toast('Seret simbol ' + r.no + ' ke posisi yang benar.'); } }),
      dis ? null : el('button', { class: 'btn sek', type: 'button', text: 'Pindah ke GPS saya', onclick: function () {
        kunciGPS().then(function (p) { r.lat = p.lat; r.lon = p.lon; r.akurasi = Math.round(p.acc * 10) / 10; r.sumber_koordinat = 'GPS'; ubah('updated_at', Date.now(), true); }).catch(function (e) { toast(e.message); });
      } }),
      dis ? null : el('button', { class: 'btn bahaya', type: 'button', text: 'Hapus rumah', onclick: function () {
        tanya('Hapus rumah ' + r.no + '?', 'Hapus').then(function (v) { if (v) { r.dihapus = true; simpan(S.doc).then(function () { gambar(); tutupSheet(); }); } });
      } }),
      el('button', { class: 'btn sek', type: 'button', text: 'Tutup', onclick: tutupSheet })
    ]));
    bukaSheet(f);
  }

  /* ---------- form gawang ---------- */
  function bukaGawang(g) {
    var a = cariTiang(g.dari), b = cariTiang(g.ke), dis = !bolehUbah();
    var f = el('div', { class: 'form' });
    f.appendChild(el('h2', { text: 'Gawang ' + a.no + ' - ' + b.no }));
    f.appendChild(el('div', { class: 'kecil', text: 'Panjang GPS ' + fmt(g.panjang_gps, 1) + ' m · dipakai ' + Rules.panjangPakai(g) + ' m' }));
    function ubah(k, v) { g[k] = v; g.updated_at = Date.now(); catatKoreksi(g, k); simpan(S.doc).then(function () { gambar(); }); }
    f.appendChild(el('label', {}, ['Jenis ruas', opsi(el('select', { disabled: dis, onchange: function () { ubah('jenis', this.value); } }), g.jenis, Object.keys(JENIS).map(function (k) { return [k, JENIS[k].nama]; }))]));
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Status', opsi(el('select', { disabled: dis, onchange: function () { ubah('status_aset', this.value); } }), g.status_aset, [['BARU', 'Baru'], ['EKSISTING', 'Eksisting']])]),
      el('label', {}, ['Panjang ukur meteran (m)', el('input', { type: 'number', min: 0, step: 0.5, inputmode: 'decimal', value: g.panjang_ukur || '', disabled: dis, placeholder: 'kosong = pakai GPS',
        onchange: function () { ubah('panjang_ukur', Number(this.value) > 0 ? Number(this.value) : null); } })])
    ]));
    var vang = el('input', { type: 'checkbox', disabled: dis, onchange: function () { ubah('vangnet', this.checked); } }); vang.checked = !!g.vangnet;
    f.appendChild(el('label', { class: 'cek', style: 'min-height:44px' }, [vang, 'Pasang vang net (garis biru di gambar ABD)']));
    f.appendChild(el('div', { class: 'aksi' }, [
      dis ? null : el('button', { class: 'btn bahaya', type: 'button', text: 'Hapus gawang', onclick: function () { g.dihapus = true; simpan(S.doc).then(function () { gambar(); tutupSheet(); }); } }),
      el('button', { class: 'btn sek', type: 'button', text: 'Tutup', onclick: tutupSheet })
    ]));
    bukaSheet(f);
  }

  /* ---------- daftar tiang ---------- */
  function daftarTiang() {
    var box = $('listTiang'); box.innerHTML = '';
    var val = Rules.validasi(S.doc, MASTER), per = {};
    val.forEach(function (v) { (per[v.id] = per[v.id] || []).push(v); });
    var ts = tiangAktif();
    if (!ts.length) { box.appendChild(el('div', { class: 'kosong', text: 'Belum ada tiang.' })); return; }
    box.appendChild(el('div', { style: 'height:12px' }));
    ts.forEach(function (t) {
      var v = per[t.id] || [];
      box.appendChild(el('button', { class: 'kartu', onclick: function () { pilihTab('tPeta'); S.peta.setView([t.lat, t.lon], 19); bukaTiang(t); } }, [
        el('b', { text: t.no + (t.status_aset === 'EKSISTING' ? ' (eksisting)' : '') }),
        el('div', { class: 'kecil', text: (t.kons || []).map(function (x) { return x.q + ' ' + x.k; }).join(', ') || 'tanpa konstruksi' }),
        el('div', { class: 'meta' }, [
          el('span', { text: (t._peran || '').toLowerCase() + (t._sudut ? ' ' + t._sudut + '°' : '') }),
          v.length ? el('span', { class: 'badge ' + (v.some(function (x) { return x.lv === 'err'; }) ? 'err' : 'warn'), text: v.length + ' catatan' }) : el('span', { class: 'badge ok', text: 'lengkap' })
        ])
      ]));
    });
    var rs = rumahAktif();
    if (rs.length) {
      box.appendChild(el('h3', { text: 'Rumah tangga (' + rs.length + ')', style: 'margin:14px 4px 4px' }));
      rs.forEach(function (r) {
        var dk = tiangTerdekat(r);
        box.appendChild(el('button', { class: 'kartu', onclick: function () { pilihTab('tPeta'); S.peta.setView([r.lat, r.lon], 19); bukaRumah(r); } }, [
          el('b', { text: r.no + (r.nama ? ' · ' + r.nama : '') }),
          el('div', { class: 'meta' }, [el('span', { class: 'kotak-oranye' }), el('span', { text: (STATUS_RUMAH[r.status] || '') + ' · ' + (r.daya_va || '-') + ' VA' }),
            dk ? el('span', { text: dk.t.no + ' ' + dk.m + ' m' }) : null, (r.foto || []).length ? el('span', { class: 'badge ok', text: (r.foto || []).length + ' foto' }) : el('span', { class: 'badge warn', text: 'belum ada foto' })])
        ]));
      });
    }
  }

  /* ---------- rekap ---------- */
  function rekap() {
    var box = $('rekapIsi'); box.innerHTML = '';
    var d = S.doc, kt = Rules.keterangan(d, MASTER), rk = Rules.rekap(d, MASTER, CONFIG.BARIS_KOLOM_REKAP), val = Rules.validasi(d, MASTER), rb = Rules.rab(d, MASTER);

    /* lembar gambar as-built */
    S.judulLembar = S.judulLembar || 'AS-BUILT DRAWING';
    S.halLembar = S.halLembar || 'auto'; S.arahLembar = S.arahLembar || 'auto';
    if (S.latarLembar === undefined) S.latarLembar = 'osm';
    var wadah = el('div', { class: 'lembar-tumpuk' }), daftarSvg = [], fotoTerakhir = null, lencana = el('span', { id: 'infoLembar', class: 'badge' });
    Latar.padaSiap = function () { if (wadah.isConnected) gambarLembar(fotoTerakhir); };
    function tungguLatar() { if (Latar.sedangMemuat()) { toast('Peta dasar masih dimuat. Tunggu sebentar lalu coba lagi.'); return true; } return false; }
    function gambarLembar(fotoAwal) {
      fotoTerakhir = fotoAwal;
      daftarSvg = Lembar.halaman(docUntukLembar(d), MASTER, { judul: S.judulLembar, baris: CONFIG.BARIS_KOLOM_REKAP, noGambar: '1/1', fotoAwal: fotoAwal, halaman: S.halLembar, orientasi: S.arahLembar,
        latar: S.latarLembar ? function (pr, area) { return Latar.minta(S.latarLembar, pr, area); } : null });
      wadah.innerHTML = ''; // SVG disusun sendiri dan seluruh teksnya sudah di-escape di lembar.js
      daftarSvg.forEach(function (sv) { var k = el('div', { class: 'lembar' + (S.zoomLembar ? ' zoom' : '') }); k.innerHTML = sv; wadah.appendChild(k); });
      lencana.textContent = daftarSvg.length + ' lembar';
    }
    var tAwal = tiangAwalJaringan();
    var dasarAwal = tAwal ? { id: tAwal.id, no: tAwal.no, lat: tAwal.lat, lon: tAwal.lon, akurasi: tAwal.akurasi, memuat: (tAwal.foto || []).length > 0 } : null;
    gambarLembar(dasarAwal);
    if (tAwal && (tAwal.foto || []).length) {
      // coba foto terbaru dulu; bila belum bisa dibuka, pakai foto lain dari tiang yang sama
      var urut = tAwal.foto.slice().reverse();
      (function coba(i) {
        if (i >= urut.length) { gambarLembar(Object.assign({}, dasarAwal, { memuat: false, belumUnggah: true })); return; }
        fotoKecil(urut[i]).then(function (fx) {
          if (!fx) return coba(i + 1);
          var m = fx.meta || {}, wkt = [m.tanggal, m.jam].filter(Boolean).join(' ').replace(/^\w+, /, '');
          if (!wkt && m.waktu_iso) { var dt = new Date(m.waktu_iso); if (!isNaN(dt)) wkt = dt.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
          gambarLembar(Object.assign({}, dasarAwal, { memuat: false, dataUrl: fx.dataUrl, lat: m.lat || tAwal.lat, lon: m.lon || tAwal.lon, akurasi: m.akurasi || tAwal.akurasi, waktu: wkt }));
        });
      })(0);
    }
    var nama0 = (d.lokasi.nama || 'lokasi').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_');
    box.appendChild(el('div', { class: 'lembar-kepala' }, [
      el('h3', {}, ['Lembar gambar ', lencana]),
      el('div', { class: 'aksi' }, [
        opsi(el('select', { 'aria-label': 'Judul lembar', onchange: function () { S.judulLembar = this.value; rekap(); } }), S.judulLembar, [['AS-BUILT DRAWING', 'As-Built Drawing'], ['GAMBAR RENCANA', 'Gambar Rencana']]),
        opsi(el('select', { class: 'web-saja', 'aria-label': 'Jumlah lembar', onchange: function () { S.halLembar = this.value; gambarLembar(fotoTerakhir); } }), S.halLembar, [['auto', 'Lembar: otomatis'], ['1', '1 lembar'], ['2', '2 lembar'], ['3', '3 lembar'], ['4', '4 lembar']]),
        opsi(el('select', { class: 'web-saja', 'aria-label': 'Arah peta', onchange: function () { S.arahLembar = this.value; gambarLembar(fotoTerakhir); } }), S.arahLembar, [['auto', 'Peta: putar agar penuh'], ['utara', 'Peta: utara ke atas']]),
        opsi(el('select', { 'aria-label': 'Peta dasar', onchange: function () { S.latarLembar = this.value; gambarLembar(fotoTerakhir); } }), S.latarLembar, [['osm', 'Latar: peta jalan'], ['citra', 'Latar: citra satelit'], ['', 'Latar: tanpa peta']]),
        el('button', { class: 'btn sek', type: 'button', text: S.zoomLembar ? 'Pas layar' : 'Perbesar', onclick: function () { S.zoomLembar = !S.zoomLembar; rekap(); } }),
        el('button', { class: 'btn sek web-saja', type: 'button', text: 'Excel (bisa diedit)', onclick: function () {
          if (dalamPratinjau()) { toast('Unduhan tidak tersedia di pratinjau ini. Di aplikasi terpasang tombol ini menyimpan berkas .xlsx.'); return; }
          if (tungguLatar()) return;
          ExcelLembar.buat(daftarSvg, { doc: d, rekap: rk, keterangan: kt })
            .then(function (b) { unduh(nama0 + '_asbuilt.xlsx', b); }, function (e) { toast('Gagal membuat Excel: ' + e.message); });
        } }),
        el('button', { class: 'btn sek', type: 'button', text: 'PNG', onclick: function () { if (tungguLatar()) return; daftarSvg.forEach(function (sv, i) { kePNG(sv, function (b) { unduh(nama0 + '_asbuilt' + (daftarSvg.length > 1 ? '_lbr' + (i + 1) : '') + '.png', b); }); }); } }),
        el('button', { class: 'btn sek web-saja', type: 'button', text: 'SVG', onclick: function () { daftarSvg.forEach(function (sv, i) { unduh(nama0 + '_asbuilt' + (daftarSvg.length > 1 ? '_lbr' + (i + 1) : '') + '.svg', sv, 'image/svg+xml'); }); } }),
        el('button', { class: 'btn sek web-saja', type: 'button', text: 'Edit data lembar', onclick: function () { editLembar(); } }),
        el('button', { class: 'btn', type: 'button', text: 'Cetak / PDF', onclick: function () { if (!tungguLatar()) cetak(daftarSvg); } })
      ])
    ]));
    wadah.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-edit]')) editLembar(); });
    box.appendChild(wadah);
    box.appendChild(el('p', { class: 'kecil', text: 'Lembar disusun otomatis dari data tiang dan gawang. Peta mengisi bingkai, dan bila jaringan terlalu padat dibagi menjadi beberapa lembar dengan penanda sambungan. Unduhan Excel berisi gambar sebagai objek yang bisa digeser dan diedit, plus lembar Material.' }));

    box.appendChild(el('h3', { text: 'Pemeriksaan data' }));
    if (!val.length) box.appendChild(el('p', { class: 'badge ok', text: 'Tidak ada catatan' }));
    else box.appendChild(el('ul', { class: 'val' }, val.map(function (v) { return el('li', { class: v.lv, text: (v.lv === 'err' ? 'Perlu diperbaiki: ' : (v.lv === 'info' ? 'Catatan: ' : 'Periksa: ')) + v.msg }); })));

    box.appendChild(el('h3', { text: 'Bongkar Pasang Konstruksi' }));
    var tb = el('tbody'), n = Math.max(rk.kiri.length, rk.kanan.length);
    for (var i = 0; i < n; i++) {
      var a = rk.kiri[i], b = rk.kanan[i];
      tb.appendChild(el('tr', {}, [el('td', { text: a ? a.n : '' }), el('td', { class: 'u', text: a ? a.s : '' }), el('td', { class: 'q', text: a ? a.q : '' }),
        el('td', { text: b ? b.n : '' }), el('td', { class: 'u', text: b ? b.s : '' }), el('td', { class: 'q', text: b ? b.q : '' })]));
    }
    box.appendChild(el('div', { class: 'ab scroll-x' }, [el('div', { class: 'hd', text: 'Bongkar Pasang Konstruksi :' }),
      el('table', {}, [el('thead', {}, [el('tr', {}, [el('th', { colspan: 3, text: 'Pasang' }), el('th', { colspan: 3, text: 'Pasang' })])]), tb])]));

    box.appendChild(el('h3', { text: 'Keterangan Tambahan' }));
    var ktBox = el('div', { class: 'kt' });
    kt.baris.forEach(function (r) {
      ktBox.appendChild(el('span', { text: r[0] })); ktBox.appendChild(el('span', { text: r[1] === null ? '' : '=' }));
      ktBox.appendChild(el('span', { text: r[1] === null ? '' : fmt(r[1]) + ' ' + r[2] }));
      ktBox.appendChild(el('span', { text: r[3] !== undefined ? fmt(r[3], 3) + ' ' + r[4] : '' }));
    });
    box.appendChild(el('div', { class: 'ab' }, [el('div', { class: 'hd', text: 'Keterangan Tambahan :' }), ktBox]));

    var rs = rumahAktif();
    if (rs.length) {
      var per = {}; rs.forEach(function (r) { per[r.status] = (per[r.status] || 0) + 1; });
      var calon = rs.filter(function (r) { return r.status === 'CALON'; }), daya = calon.reduce(function (a, r) { return a + (Number(r.daya_va) || 0); }, 0);
      box.appendChild(el('h3', { text: 'Rumah tangga' }));
      box.appendChild(el('p', { class: 'kecil', text: rs.length + ' rumah: ' + Object.keys(per).map(function (k) { return per[k] + ' ' + (STATUS_RUMAH[k] || k).toLowerCase(); }).join(', ') + '. Total daya calon pelanggan ' + fmt(daya, 0) + ' VA.' }));
      var trs = rs.map(function (r) { var dk = tiangTerdekat(r); return el('tr', {}, [el('td', { text: r.no }), el('td', { text: r.nama || '-' }), el('td', { text: STATUS_RUMAH[r.status] || '' }), el('td', { class: 'n', text: r.daya_va || '' }), el('td', { text: dk ? dk.t.no : '-' }), el('td', { class: 'n', text: dk ? dk.m : '' })]); });
      box.appendChild(el('div', { class: 'scroll-x' }, [el('table', { class: 'tbl' }, [el('thead', {}, [el('tr', {}, ['No', 'Nama', 'Status', 'VA', 'Tiang', 'Jarak (m)'].map(function (h, i) { return el('th', { class: i === 3 || i === 5 ? 'n' : '', text: h }); }))]), el('tbody', {}, trs)])]));
    }

    var bR = hookBiaya(d);
    if (bR) {
      box.appendChild(el('h3', { text: 'RAB (' + bR.hss_versi + ', sama dengan menu RAB)' }));
      var nmS = { JTM: 'JTM', JTR: 'JTR', GARDU: 'Gardu' }, rowsR = Object.keys(nmS).map(function (k) {
        var g = bR.seg[k], sl = Number(bR['rab_slo_' + k.toLowerCase()]) || 0;
        return el('tr', {}, [el('td', {}, [nmS[k], el('span', { class: 'rab-sub', text: 'MDU ' + rp(g[0]) + ' · HDW ' + rp(g[1]) + ' · Jasa ' + rp(g[2]) + ' · SLO ' + rp(sl) })]), el('td', { class: 'n', text: rp(g[0] + g[1] + g[2] + sl) })]);
      });
      [['Jumlah sebelum PPN (SLO ' + fmt(bR.slo_persen, 1) + '% ' + rp(bR.rab_slo) + ')', bR.rab_jumlah, 1], ['PPN 11%', bR.rab_ppn], ['Total termasuk PPN', bR.rab_total, 1]].forEach(function (x) {
        rowsR.push(el('tr', {}, [el('td', {}, [x[2] ? el('b', { text: x[0] }) : x[0]]), el('td', { class: 'n' }, [x[2] ? el('b', { text: rp(x[1]) }) : rp(x[1])])]));
      });
      box.appendChild(el('table', { class: 'tbl' }, [el('thead', {}, [el('tr', {}, [el('th', { text: 'Kelompok' }), el('th', { class: 'n', text: 'Jumlah' })])]), el('tbody', {}, rowsR)]));
      if (bR.rab_tanpa_harga) box.appendChild(el('p', { class: 'kecil', text: bR.rab_tanpa_harga + ' item belum punya harga di menu Harga Satuan.' }));
    } else {
    box.appendChild(el('h3', { text: 'RAB indikatif (HSS 2018, belum PPN)' }));
    var rows = Object.keys(rb.grup).map(function (k) {
      var g = rb.grup[k];
      return el('tr', {}, [el('td', {}, [k, el('span', { class: 'rab-sub', text: 'MDU ' + rp(g[0]) + ' · HDW ' + rp(g[1]) + ' · Jasa ' + rp(g[2]) })]), el('td', { class: 'n', text: rp(g[0] + g[1] + g[2]) })]);
    });
    rows.push(el('tr', {}, [el('td', {}, [el('b', { text: 'Total' })]), el('td', { class: 'n' }, [el('b', { text: rp(rb.total) })])]));
    box.appendChild(el('table', { class: 'tbl' }, [el('thead', {}, [el('tr', {}, [el('th', { text: 'Kelompok' }), el('th', { class: 'n', text: 'Jumlah' })])]), el('tbody', {}, rows)]));
    if (rb.tanpaHarga.length) box.appendChild(el('p', { class: 'kecil', text: 'Belum berharga: ' + rb.tanpaHarga.join(', ') }));
    }
    box.appendChild(el('p', { class: 'kecil', text: 'Harga dari Standar Konstruksi PRK 2019 (HSS 2018). Hanya untuk menguji alur, bukan RAB resmi.' }));

    box.appendChild(el('h3', { text: 'Unduh' }));
    var nama = (d.lokasi.nama || 'lokasi').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_');
    box.appendChild(el('div', { class: 'aksi' }, [
      el('button', { class: 'btn sek', text: 'GeoJSON (QGIS)', onclick: function () { unduh(nama + '.geojson', JSON.stringify(Rules.geojson(d, d.lokasi), null, 1), 'application/geo+json'); } }),
      el('button', { class: 'btn sek', text: 'Rekap CSV', onclick: function () { unduh(nama + '_rekap.csv', csvRekap(rk, kt), 'text/csv'); } }),
      el('button', { class: 'btn sek', text: 'Cadangan JSON', onclick: function () { unduh(nama + '_cadangan.json', JSON.stringify(d, null, 1)); } }),
      el('button', { class: 'btn sek web-saja', text: 'Export KML', title: 'Tiang TM/TR dan jaringan JTM/JTR untuk Google Earth, My Maps, atau QGIS', onclick: function () {
        if (!tiangAktif().length) { toast('Belum ada tiang untuk diekspor.'); return; }
        unduh(nama + '_jaringan.kml', Rules.kml(d, d.lokasi), 'application/vnd.google-earth.kml+xml');
      } })
    ]));
  }
  /* formulir data lembar: identitas lokasi dan paraf */
  var PERAN_PARAF = [['digambar', 'Digambar', 'TL. konc. Lisdes'], ['diperiksa', 'Diperiksa', 'TL. konc. Lisdes'], ['disetujui', 'Disetujui', 'Manager UP2K']];
  function editLembar() {
    var l = S.doc.lokasi, f = el('form', { class: 'form' });
    f.appendChild(el('h2', { text: 'Data lembar gambar' }));
    f.appendChild(el('p', { class: 'kecil', text: 'Perubahan identitas lokasi juga mengubah judul lokasi dan tab Info.' }));
    function isian(nama, label, nilai, attr) { return el('label', {}, [label, el('input', Object.assign({ name: nama, value: nilai || '' }, attr || {}))]); }
    f.appendChild(el('h3', { text: 'Lokasi' }));
    f.appendChild(el('div', { class: 'baris2' }, [isian('dusun', 'Dusun/Dukuh', l.dusun || l.nama, { required: true }), isian('desa', 'Desa', l.desa)]));
    f.appendChild(el('div', { class: 'baris2' }, [isian('kecamatan', 'Kecamatan', l.kecamatan), isian('kabupaten', 'Kabupaten', l.kabupaten)]));
    f.appendChild(el('div', { class: 'baris2' }, [isian('ulp', 'ULP', l.ulp), isian('up3', 'UP3', l.up3)]));
    f.appendChild(isian('perihal', 'Perihal', l.perihal));
    f.appendChild(el('div', { class: 'baris2' }, [isian('no_gambar', 'No. Gambar', l.no_gambar || '1/1', { placeholder: '1/1' }), el('span')]));
    var ses = Sync.sesi() || {};
    var pfNow = bacaParaf(l), cekOto = null;
    PERAN_PARAF.forEach(function (p) {
      var d = pfNow[p[0]] || {};
      f.appendChild(el('h3', { text: p[1] }));
      var namaInp = el('input', { name: p[0] + '.nama', value: d.nama || '', placeholder: 'Nama' });
      var jabLbl = isian(p[0] + '.jabatan', p[0] === 'digambar' ? 'Jabatan / petugas' : 'Jabatan', d.jabatan || p[2]), jabInp = jabLbl.querySelector('input');
      if (p[0] === 'digambar') {
        // bawaan: otomatis, nama akun mengisi kolom jabatan dan kolom nama kosong; hilangkan centang untuk mengetik sendiri
        var kunci = function (on) { [namaInp, jabInp].forEach(function (x) { x.readOnly = on; x.classList.toggle('terkunci', on); }); };
        var oto = !d.manual;
        cekOto = el('input', { type: 'checkbox', name: 'digambar.otomatis' }); cekOto.checked = oto;
        cekOto.addEventListener('change', function () {
          if (cekOto.checked) { jabInp.value = (d.otomatis && d.jabatan) ? d.jabatan : namaAkun(); namaInp.value = ''; kunci(true); }
          else { if (d.manual) { jabInp.value = d.jabatan || p[2]; namaInp.value = d.nama || ''; } kunci(false); jabInp.focus(); }
        });
        f.appendChild(el('label', { class: 'cek' }, [cekOto, ' Otomatis: nama akun pengguna aplikasi (' + (namaAkun() || 'belum masuk') + ') di kolom jabatan']));
        if (oto) { jabInp.value = (d.otomatis && d.jabatan) ? d.jabatan : namaAkun(); namaInp.value = ''; kunci(true); }
      }
      f.appendChild(el('div', { class: 'baris2' }, [jabLbl, el('label', {}, ['Nama', namaInp])]));
      f.appendChild(el('div', { class: 'baris2' }, [
        isian(p[0] + '.tanggal', 'Tanggal', d.tanggal || '', { type: 'date' }),
        p[0] === 'digambar' ? el('span') : el('button', { class: 'btn sek', type: 'button', text: 'Isi nama saya', style: 'align-self:end', onclick: function () { namaInp.value = namaAkun(); } })
      ]));
    });
    f.appendChild(el('div', { class: 'aksi' }, [el('button', { class: 'btn', type: 'submit', text: 'Simpan' }), el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: tutupSheet })]));
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = {}; new FormData(f).forEach(function (val, k) { v[k] = String(val).trim(); });
      ['dusun', 'desa', 'kecamatan', 'kabupaten', 'ulp', 'up3', 'perihal', 'no_gambar'].forEach(function (k) { l[k] = v[k] || ''; });
      l.nama = l.dusun;
      var pfBaru = bacaParaf(l);
      PERAN_PARAF.forEach(function (p) { pfBaru[p[0]] = { nama: v[p[0] + '.nama'], jabatan: v[p[0] + '.jabatan'] || p[2], tanggal: v[p[0] + '.tanggal'] }; });
      if (cekOto && cekOto.checked) { var nmA = namaAkun(); if (nmA) pfBaru.digambar = digambarOto(nmA, { tanggal: pfBaru.digambar.tanggal }); else pfBaru.digambar.otomatis = true; }
      else pfBaru.digambar.manual = true;
      l.paraf = pfBaru;
      simpan(S.doc).then(function () { tutupSheet(); judulLokasi(); rekap(); toast('Data lembar disimpan.'); });
    });
    bukaSheet(f);
  }
  /* foto diperkecil menjadi data URL agar bisa disisipkan ke lembar SVG dan ikut ke PNG/PDF */
  /** Tiang awal jaringan: yang ditandai AWAL, lalu tiang tanpa gawang masuk, lalu nomor terkecil. */
  function tiangAwalJaringan(d) {
    d = d || S.doc;
    var ts = (d.tiang || []).filter(function (t) { return !t.dihapus; }).sort(function (a, b) { return String(a.no).localeCompare(String(b.no), 'id', { numeric: true }); });
    var masuk = {}; (d.gawang || []).forEach(function (g) { if (!g.dihapus) masuk[g.ke] = 1; });
    return ts.filter(function (t) { return t.posisi === 'AWAL'; })[0] || ts.filter(function (t) { return !masuk[t.id]; })[0] || ts[0] || null;
  }
  // foto yang diambil di perangkat lain hanya ada di Drive: unduh sekali lalu simpan di perangkat ini
  function fotoDariServer(fid, x) {
    if (!navigator.onLine || !Sync.sesi() || Sync.modeDemo()) return Promise.resolve(x || null);
    return Sync.api('ambilFoto', { id: fid }).then(function (r) {
      var bin = atob(r.data), buf = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      var rec = Object.assign({}, x || {}, { id: fid, blob: new Blob([buf], { type: r.mime || 'image/jpeg' }), meta: Object.assign({}, r.meta || {}, (x && x.meta) || {}), dariServer: true });
      // foto dari server disimpan versi kecil saja (ukuran penuh tetap di Drive)
      return Sync.perkecilFoto(rec.blob).then(function (k) { if (k) rec.blob = k; rec.kecil = true; rec.drive_id = rec.drive_id || r.drive_id || 'server'; return DB.put('foto', fid, rec); }).then(function () { return rec; });
    }, function () { return x || null; });
  }
  function fotoKecil(fid) {
    return DB.get('foto', fid).then(function (x) { return x && x.blob ? x : fotoDariServer(fid, x); }).then(function (x) {
      if (!x || !x.blob) return null;
      return new Promise(function (ok) {
        var img = new Image(), url = URL.createObjectURL(x.blob);
        img.onload = function () {
          var s = Math.min(1, 520 / Math.max(img.width, img.height)), c = el('canvas');
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
          ok({ dataUrl: c.toDataURL('image/jpeg', 0.8), meta: x.meta || {} });
        };
        img.onerror = function () { ok(null); };
        img.src = url;
      });
    });
  }
  function kePNG(svgStr, cb) {
    var img = new Image(), url = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml' }));
    img.onload = function () {
      var c = el('canvas'); c.width = Lembar.LEBAR * 2; c.height = Lembar.TINGGI * 2;
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); c.toBlob(cb, 'image/png');
    };
    img.src = url;
  }
  function cetak(daftar) {
    if (dalamPratinjau()) { toast('Cetak tidak tersedia di pratinjau ini. Di aplikasi terpasang, tombol ini membuka dialog cetak (pilih Simpan sebagai PDF, A4 landscape).'); return; }
    var area = $('cetakArea') || document.body.appendChild(el('div', { id: 'cetakArea' }));
    area.innerHTML = [].concat(daftar).map(function (sv) { return '<div class="hal-cetak">' + sv + '</div>'; }).join('');
    document.body.classList.add('cetak');
    setTimeout(function () { window.print(); document.body.classList.remove('cetak'); }, 50);
  }
  function csvRekap(rk, kt) {
    var q = function (v) { v = String(v === null || v === undefined ? '' : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var out = [['Material', 'Satuan', 'Jumlah']].concat(rk.daftar.map(function (x) { return [x.n, x.s, x.q]; }));
    out.push([]); out.push(['Keterangan Tambahan', 'Nilai', 'Satuan']);
    kt.baris.forEach(function (r) { out.push([r[0], r[1] === null ? '' : r[1], r[2]]); });
    return '﻿' + out.map(function (r) { return r.map(q).join(';'); }).join('\r\n');
  }

  /* ---------- alur pemeriksaan (v1.8): drafter menandai sudah digambar, verifikator memeriksa/menyetujui atau
     mengembalikan dengan catatan wajib. Riwayat perubahan status dicatat server di tab RiwayatStatus. ---------- */
  var BOLEH_STATUS = {
    DIGAMBAR: { dari: ['SURVEI_SELESAI'], peran: ['ADMIN', 'DRAFTER', 'VERIFIKATOR', 'MANAGER'], label: 'Tandai sudah digambar' },
    DIPERIKSA: { dari: ['DIGAMBAR'], peran: ['ADMIN', 'VERIFIKATOR', 'MANAGER'], label: 'Tandai sudah diperiksa' },
    DISETUJUI: { dari: ['DIPERIKSA'], peran: ['ADMIN', 'VERIFIKATOR', 'MANAGER'], label: 'Setujui' },
    DIKEMBALIKAN: { dari: ['SURVEI_SELESAI', 'DIGAMBAR', 'DIPERIKSA'], peran: ['ADMIN', 'DRAFTER', 'VERIFIKATOR', 'MANAGER'], label: 'Kembalikan ke surveyor' }
  };
  function gantiStatus(l, ke, catatan) {
    var ses = Sync.sesi() || {};
    l.status = ke; l.status_oleh = ses.nama || ses.email || ''; l.status_at = Date.now();
    if (ke === 'DIKEMBALIKAN') l.catatan_status = catatan;
    return simpan(S.doc).then(function () { judulLokasi(); info(); Sync.kirimSegera(); toast('Status: ' + STATUS[ke] + '.'); });
  }
  function panelPemeriksaan(f, l) {
    var per = Sync.modeDemo() ? 'ADMIN' : peranSaya();
    var tombol = Object.keys(BOLEH_STATUS).filter(function (ke) { var a = BOLEH_STATUS[ke]; return a.dari.indexOf(l.status) >= 0 && a.peran.indexOf(per) >= 0; });
    if (!tombol.length) return;
    f.appendChild(el('h3', { text: 'Pemeriksaan' }));
    f.appendChild(el('div', { class: 'aksi' }, tombol.map(function (ke) {
      return el('button', { class: ke === 'DIKEMBALIKAN' ? 'btn bahaya' : 'btn', type: 'button', text: BOLEH_STATUS[ke].label, onclick: function () {
        if (ke !== 'DIKEMBALIKAN') { gantiStatus(l, ke); return; }
        mintaCatatan('Kembalikan lokasi ' + (l.dusun || l.nama || '') + ' ke surveyor. Tuliskan apa yang harus diperbaiki (wajib), misal tiang yang perlu dicek ulang.').then(function (c) {
          if (c === null) return;
          if (c.length < 5) { toast('Catatan pengembalian wajib diisi (minimal 5 huruf).'); return; }
          gantiStatus(l, 'DIKEMBALIKAN', c);
        });
      } });
    })));
  }
  function mintaCatatan(judul) {
    return new Promise(function (ok) {
      var inp = el('textarea', { rows: 4, maxlength: 500 }), latar;
      function tutup(v) { latar.remove(); ok(v); }
      latar = el('div', { class: 'tanya', role: 'dialog', 'aria-modal': 'true' }, [el('div', { class: 'tanya-isi form' }, [
        el('p', { text: judul }), el('label', {}, ['Catatan', inp]),
        el('div', { class: 'aksi' }, [el('button', { class: 'btn', type: 'button', text: 'Kirim', onclick: function () { tutup(inp.value.trim()); } }), el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: function () { tutup(null); } })])])]);
      document.body.appendChild(latar); inp.focus();
    });
  }

  /* ---------- info lokasi ---------- */
  function info() {
    var f = $('fInfo'); f.innerHTML = ''; var l = S.doc.lokasi, dis = kunci();
    f.appendChild(el('h2', { text: 'Info lokasi' }));
    function ubah(k, v) { l[k] = v; simpan(S.doc).then(judulLokasi); }
    [['dusun', 'Dusun/Dukuh'], ['desa', 'Desa'], ['kecamatan', 'Kecamatan'], ['kabupaten', 'Kabupaten'], ['ulp', 'ULP'], ['up3', 'UP3'], ['perihal', 'Perihal']].forEach(function (x) {
      f.appendChild(el('label', {}, [x[1], el('input', { value: l[x[0]] || '', disabled: dis, list: x[0] === 'up3' ? 'dlUP3' : null, onchange: function () { var v = this.value.trim(); if (x[0] === 'up3') v = v.toUpperCase(); ubah(x[0], v); if (x[0] === 'dusun') ubah('nama', v); } })]));
    });
    f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Posisi netral JTM', opsi(el('select', { disabled: dis, onchange: function () { ubah('netral', this.value); } }), l.netral, [['tiang', 'Di tiang (CA1, CA2, ...)'], ['atas', 'Di atas (CA1-N, CA1-PN/CA-IPN, ...)']])]),
      el('label', {}, ['Material tiang baru', opsi(el('select', { disabled: dis, onchange: function () { ubah('material_default', this.value); } }), l.material_default, [['BETON', 'Beton'], ['BESI', 'Besi']])])
    ]));
    /* data administrasi untuk Rekap Lokasi (format Data Lokasi UP2K); drafter/admin tetap bisa mengisi saat terkunci */
    var disA = kunci() && !bolehKoreksi();
    // surveyor: isian kantor (status realisasi, anggaran, vendor, penyedia, No. KR/PK) tidak ditampilkan
    var lapangan = peranSaya() === 'SURVEYOR' && !Sync.modeDemo();
    f.appendChild(el('h3', { text: 'Data administrasi (Rekap Lokasi)' }));
    var dl = el('datalist', { id: 'dlUP3' }); Rules.UP3_JATENG.forEach(function (u) { dl.appendChild(el('option', { value: u })); }); f.appendChild(dl);
    var dlT = el('datalist', { id: 'dlTahap' }); ['TAHAP 1', 'TAHAP 2', 'TAHAP 3-1', 'TAHAP 3-2', 'TAHAP 3-3', 'TAHAP 3 Replacement', 'TAHAP 4', 'TAHAP 4 Replacement'].forEach(function (u) { dlT.appendChild(el('option', { value: u })); }); f.appendChild(dlT);
    function isian(k, label, o) {
      o = o || {};
      var inp = el(o.area ? 'textarea' : 'input', Object.assign({ disabled: disA, onchange: function () { var v = this.value.trim(); if (o.angka) v = v === '' ? '' : Number(v); if (o.besar) v = String(v).toUpperCase(); ubah(k, v); } }, o.attr || {}), o.area ? [l[k] || ''] : null);
      if (!o.area) inp.value = l[k] === undefined || l[k] === null ? '' : l[k];
      return el('label', {}, [label, inp]);
    }
    f.appendChild(el('div', { class: 'baris2' }, [isian('surveyor', 'Nama surveyor', { attr: { placeholder: 'Nama petugas survei' } }), isian('tgl_survei', 'Tanggal survei', { attr: { type: 'date' } })]));
    var kotakSelfie = el('div', { class: 'selfie-info' });
    if (!l.selfie) {
      kotakSelfie.appendChild(el('div', {}, [el('b', { text: 'Selfie petugas survei' }), el('span', { class: 'kecil', text: 'Belum ada. Bisa ditambahkan kapan saja dari kamera atau file; laporan hasil survei memakai foto ini.' }),
        bolehUbah() ? el('button', { class: 'btn sek', type: 'button', text: 'Tambah selfie', onclick: function () { mintaSelfie(null, 'tambah').then(function (ok) { if (ok) info(); }); } }) : null]));
    } else kotakSelfie.appendChild(el('span', { class: 'kecil', text: 'Memuat selfie petugas...' }));
    f.appendChild(kotakSelfie);
    if (l.selfie) fotoKecil(l.selfie).then(function (fx) {
      kotakSelfie.innerHTML = '';
      if (fx) kotakSelfie.appendChild(el('img', { src: fx.dataUrl, alt: 'Selfie petugas survei' }));
      kotakSelfie.appendChild(el('div', {}, [el('b', { text: 'Selfie petugas survei' }), el('span', { class: 'kecil', text: fx ? [fx.meta.tanggal, fx.meta.jam].filter(Boolean).join(' ') + (fx.meta.sumber_foto === 'FILE' ? ' · dari file' : '') : 'Foto belum bisa dibuka di perangkat ini.' }),
        bolehUbah() ? el('button', { class: 'btn sek', type: 'button', text: 'Ganti selfie', onclick: function () { mintaSelfie(null, 'ulang').then(function (ok) { if (ok) info(); }); } }) : null]));
    });
    f.appendChild(el('div', { class: 'baris2' }, [isian('tahap', 'Tahap', { attr: { list: 'dlTahap', placeholder: 'TAHAP 4' } }), isian('tahun', 'Tahun roadmap', { angka: true, attr: { type: 'number', placeholder: '2026' } })]));
    // tahun program: menentukan menu tahun mana yang memuat lokasi ini dan harga satuan yang dipakai
    var thL = Rules.tahunProgram(l), selTh = el('select', { disabled: disA || arsipTerkunci(l), onchange: function () {
      var t = Number(this.value);
      if (adalahArsip(t) && peranSaya() !== 'ADMIN' && !Sync.modeDemo()) { toast('Program ' + t + ' sudah diarsipkan.'); this.value = String(thL); return; }
      ubah('tahun_program', t); toast('Lokasi dipindah ke program ' + t + '. Biaya dihitung dengan harga program itu.');
    } });
    daftarTahun().slice().sort().forEach(function (t) { selTh.appendChild(el('option', { value: String(t), text: 'Program ' + t + (adalahArsip(t) ? ' (arsip)' : ''), selected: t === thL })); });
    f.appendChild(el('label', {}, ['Tahun program', selTh]));
    if (arsipTerkunci(l)) f.appendChild(el('p', { class: 'pita-arsip', text: 'Lokasi program ' + thL + ' sudah diarsipkan. Data bisa dilihat, dicetak, dan diunduh; perubahan hanya oleh admin.' }));
    if (!lapangan) f.appendChild(el('div', { class: 'baris2' }, [
      el('label', {}, ['Status realisasi', opsi(el('select', { disabled: disA, onchange: function () { ubah('status_realisasi', this.value); } }), l.status_realisasi || '', [['', '-'], ['Belum Realisasi', 'Belum Realisasi'], ['Proses Konstruksi', 'Proses Konstruksi'], ['Sudah Realisasi', 'Sudah Realisasi'], ['Batal', 'Batal']])]),
      el('label', {}, ['Sumber anggaran', opsi(el('select', { disabled: disA, onchange: function () { ubah('anggaran', this.value); } }), l.anggaran || '', [['', '-'], ['APBN', 'APBN'], ['PMN', 'PMN'], ['APLN', 'APLN'], ['Lainnya', 'Lainnya']])])
    ]));
    f.appendChild(el('div', { class: 'baris2' }, [isian('kode_desa', 'Kode desa', { attr: { placeholder: '33.25.05.2012' } }), isian('provinsi', 'Provinsi', { attr: { placeholder: 'Jawa Tengah' } })]));
    f.appendChild(el('div', { class: 'baris2' }, [isian('penyulang', 'Nama penyulang'), isian('gi', 'Dari GI/KIT')]));
    f.appendChild(el('div', { class: 'baris2' }, [isian('jarak_eks_kms', 'Jarak dari jaringan eksisting (kms)', { angka: true, attr: { type: 'number', step: '0.001' } }), isian('capel_manual', 'Calon pelanggan (bila beda dari rumah tercatat)', { angka: true, attr: { type: 'number', min: '0' } })]));
    if (!lapangan) { f.appendChild(el('div', { class: 'baris2' }, [isian('vendor', 'Vendor TIBET'), isian('penyedia', 'Penyedia jasa')])); f.appendChild(isian('no_kr', 'No. KR/PK')); }
    f.appendChild(isian('keterangan', 'Keterangan', { area: true, attr: { rows: 2 } }));
    f.appendChild(el('p', { class: 'kecil', text: 'Status: ' + (STATUS[l.status] || l.status) + (l.status_oleh ? ' · oleh ' + l.status_oleh : '') + (l.status_at ? ' · ' + new Date(l.status_at).toLocaleString('id-ID') : '') + (l.disinkron_at ? ' · terakhir dikirim ' + new Date(l.disinkron_at).toLocaleString('id-ID') : '') }));
    if (l.status === 'DIKEMBALIKAN' && l.catatan_status) f.appendChild(el('div', { class: 'kotak-kembali' }, [el('b', { text: 'Perlu diperbaiki' + (l.status_oleh ? ' (dari ' + l.status_oleh + ')' : '') }), el('span', { text: l.catatan_status })]));
    panelPemeriksaan(f, l);
    f.appendChild(el('div', { class: 'aksi' }, [
      l.status === 'DRAF' || l.status === 'DIKEMBALIKAN'
        ? el('button', { class: 'btn', type: 'button', text: 'Tandai survei selesai', onclick: function () {
          var err = Rules.validasi(S.doc, MASTER).filter(function (v) { return v.lv === 'err'; });
          (err.length ? tanya(err.length + ' catatan wajib belum beres. Tetap kunci survei?', 'Kunci') : Promise.resolve(true)).then(function (v) {
            if (v) { ubah('status', 'SURVEI_SELESAI'); info(); setTimeout(Sync.kirimSegera, 500); }
          });
        } })
        : (peranSaya() !== 'SURVEYOR' || Sync.modeDemo() ? el('button', { class: 'btn sek', type: 'button', text: 'Buka kunci (kembali ke draf)', onclick: function () { ubah('status', 'DRAF'); info(); } }) : null),
      bolehHapusLokasi({ lokasi_id: l.id, dibuat_oleh: l.dibuat_oleh, status_survei: l.status, server_rev: l.server_rev, _lokal: true }) ? el('button', { class: 'btn bahaya', type: 'button', text: 'Hapus lokasi', onclick: function () {
        hapusLokasi({ lokasi_id: l.id, nama: l.nama || l.dusun, desa: l.desa, n_tiang: (S.doc.tiang || []).filter(function (t) { return !t.dihapus; }).length, n_rumah: (S.doc.rumah || []).filter(function (x) { return !x.dihapus; }).length, server_rev: l.server_rev, _lokal: true, dibuat_oleh: l.dibuat_oleh, status_survei: l.status });
      } }) : null
    ]));
  }

  /* ---------- data contoh ---------- */
  function contoh() {
    var d = lokasiKosong({ nama: 'Contoh Dusun Sukamaju RT02', dusun: 'Contoh Dusun Sukamaju RT02', desa: 'Desa Contoh', kecamatan: 'Kecamatan Contoh', kabupaten: 'Purbalingga', ulp: 'Purbalingga', up3: 'Purwokerto', perihal: 'Contoh data rekaan untuk mencoba aplikasi' });
    var o = { lat: CONFIG.PETA_AWAL[0], lon: CONFIG.PETA_AWAL[1] }, k = 0, prev = null;
    function pos(x, y) { return { lat: o.lat + y / 110574, lon: o.lon + x / (111320 * Math.cos(o.lat * Math.PI / 180)) }; }
    function tiang(x, y, extra) {
      var p = pos(x, y); k++;
      var t = Object.assign({ id: 'TG-contoh-' + k, lokasi_id: d.lokasi.id, no: 'T' + String(k).padStart(2, '0'), lat: p.lat, lon: p.lon, akurasi: 4 + (k % 5), sumber_koordinat: 'GPS',
        status_aset: 'BARU', material: 'BETON', kode_tiang: '', trafo_kva: 0, trafo_kons: '', fco: false, schoor: 'auto', catatan: '', foto: [], kons: [], kons_off: [] }, extra || {});
      d.tiang.push(t); return t;
    }
    function gw(a, b, j) { d.gawang.push({ id: 'GW-contoh-' + d.gawang.length, lokasi_id: d.lokasi.id, dari: a.id, ke: b.id, jenis: j, status_aset: 'BARU', panjang_gps: Math.round(Rules.jarak(a, b) * 10) / 10, panjang_ukur: null }); }
    var jalur = [[0, 0, { status_aset: 'EKSISTING', material: 'BESI' }], [45, 6], [92, 10], [138, 12], [181, 30], [214, 62], [248, 95, { fco: true }], [292, 104], [338, 110], [383, 112, { trafo_kva: 50 }], [428, 115], [470, 118]];
    jalur.forEach(function (p, i) { var t = tiang(p[0], p[1], p[2]); if (prev) gw(prev, t, i <= 8 ? 'JTM1' : 'UB1'); prev = t; });
    var cab = d.tiang[9];
    [[392, 70], [400, 28], [409, -14]].forEach(function (p) { var t = tiang(p[0], p[1]); gw(cab, t, 'JTR1'); cab = t; });
    d.rumah = [[365, 140, 'Sutrisno', 'CALON', 900], [420, 92, 'Wagiman', 'CALON', 900], [430, 40, 'Rusmini', 'CALON', 450], [385, -10, 'Darsono', 'CALON', 1300], [455, 140, 'Suparjo', 'SUDAH', 900]].map(function (x, i) {
      var q = pos(x[0], x[1]);
      return { id: 'RM-contoh-' + (i + 1), lokasi_id: d.lokasi.id, no: 'R' + String(i + 1).padStart(2, '0'), lat: q.lat, lon: q.lon, akurasi: 5, sumber_koordinat: 'GPS',
        nama: x[2] + ' (contoh)', alamat: 'RT 02', status: x[3], daya_va: x[4], jiwa: 4, catatan: '', foto: [] };
    });
    return d;
  }

  /* ---------- RAB per lokasi dan master Harga Satuan ----------
   * Berkas RAB dibuat di perangkat dari template induk (rab-induk.xlsx) dengan rab.js.
   * Harga: versi HSS aktif dari server (tab HargaSatuan), atau RAB HSS 2024 bawaan template.
   * Isian DETAIL USULAN per lokasi disimpan di server (tab RabIdentitas) dan di perangkat. */
  var RAB = { siap: null, hss: { aktif: '', versi: [], hss_tahun: {} }, itemVersi: {}, memo: {}, idn: {}, f: { q: '', up3: '', hal: 1, per: 10 }, hf: { q: '', gol: '', hal: 1, per: 50 }, lihat: null };
  var SUMBER_DANA = (window.RabExcel && RabExcel.SUMBER_DANA) || ['APBN', 'APLN', 'PMN', 'ADB LOAN'];
  /* nilai biaya di Lokasi, Rekap Lokasi, Laporan dihitung dengan mesin RAB yang sama dengan menu RAB */
  var KUNCI_BIAYA = ['b_mdu', 'b_jtm', 'b_jtr', 'b_gardu', 'b_slo', 'b_slo_jtm', 'b_slo_jtr', 'b_slo_gardu', 'biaya_jtm', 'biaya_jtr', 'biaya_gardu', 'b_total', 'b_hdw', 'b_jasa', 'slo_persen', 'seg',
    'rab_jtm', 'rab_jtr', 'rab_gardu', 'rab_slo_jtm', 'rab_slo_jtr', 'rab_slo_gardu',
    'rab_mdu', 'rab_hdw', 'rab_jasa', 'rab_slo', 'rab_jumlah', 'rab_ppn', 'rab_total', 'rab_tanpa_harga', 'hss_versi', 'termasuk_ppn'];
  function hookBiaya(d) {
    if (!window.RabExcel || !window.RAB_MODEL || !window.RabPeta) return null;
    return RabExcel.biayaRekap(d, RAB.idn[d.lokasi && d.lokasi.id], hargaTahun(Rules.tahunProgram(d.lokasi)));
  }
  function muatCacheRab() {
    return Promise.all([DB.get('meta', 'hss'), DB.get('meta', 'rabIdentitas')]).then(function (a) {
      RAB.hss = a[0] && a[0].hss_tahun ? a[0] : { aktif: '', versi: [], hss_tahun: {} }; RAB.idn = a[1] || {}; RAB.memo = {};
      var vs = Object.keys(RAB.hss.hss_tahun || {}).map(function (t) { return RAB.hss.hss_tahun[t]; }).filter(Boolean);
      return Promise.all(vs.map(function (v) { return DB.get('meta', 'hssItem:' + v).then(function (x) { if (x) RAB.itemVersi[v] = x; }); }));
    }).then(function () {
      try { RAB.harga = hargaAktif(); } catch (e) { RAB.harga = null; }
      Rules.aturBiaya(hookBiaya);
      return DB.get('meta', 'pengaturan').then(function (c) { if (c) { PROG.berjalan = Number(c.tahun_berjalan) || PROG.berjalan; PROG.tahunData = c.tahun_data || {}; } isiPilihTahun(); });
    });
  }
  /* segarkan harga dan isian RAB dari server di belakang layar; true bila ada yang berubah */
  function segarkanRabLatar() {
    if (!bisaKeServer() || RAB.segarSedang) return Promise.resolve(false);
    var sebelum = JSON.stringify([RAB.hss && RAB.hss.versi, RAB.hss && RAB.hss.hss_tahun, RAB.idn, PROG]);
    RAB.segarSedang = true;
    return Promise.all([muatHss(), muatIdentitas(), muatPengaturan()]).then(function () {
      RAB.segarSedang = false;
      return JSON.stringify([RAB.hss && RAB.hss.versi, RAB.hss && RAB.hss.hss_tahun, RAB.idn, PROG]) !== sebelum;
    }, function () { RAB.segarSedang = false; return false; });
  }
  function bolehIsiRab(l) { if (l && arsipTerkunci(l)) return false; return ['ADMIN', 'VERIFIKATOR', 'MANAGER', 'DRAFTER'].indexOf(peranSaya()) >= 0; }
  function adminHss() { return peranSaya() === 'ADMIN'; }
  function muatSkrip(src) {
    return new Promise(function (ok, gagal) {
      var s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = function () { gagal(new Error('Berkas ' + src + ' belum tersimpan di perangkat. Buka menu ini sekali saat ada sinyal.')); };
      document.head.appendChild(s);
    });
  }
  function siapRab() {
    if (window.RabExcel && window.RAB_MODEL && window.RabPeta) return Promise.resolve();
    if (RAB.siap) return RAB.siap;
    RAB.siap = (window.RabPeta ? Promise.resolve() : muatSkrip('rab-peta.js'))
      .then(function () { return window.RAB_MODEL ? null : muatSkrip('rab-model.js'); })
      .then(function () { return window.RabExcel ? null : muatSkrip('rab.js'); })
      .catch(function (e) { RAB.siap = null; throw e; });
    return RAB.siap;
  }
  function bisaKeServer() { return !Sync.modeDemo() && navigator.onLine && Sync.sesi() && !Sync.sesi().kedaluwarsa; }
  /* versi HSS aktif: server dulu, salinan perangkat bila tanpa sinyal */
  /* daftar versi + peta HSS per tahun program; daftar harga tiap versi yang dipakai disimpan terpisah di perangkat */
  function muatHss() {
    return DB.get('meta', 'hss').then(function (cache) {
      if (cache && cache.hss_tahun) RAB.hss = cache;
      if (!bisaKeServer()) return RAB.hss;
      return Sync.api('hssAmbil', { daftarSaja: true }).then(function (d) {
        RAB.hss = { aktif: d.aktif, versi: d.versi || [], hss_tahun: d.hss_tahun || {}, tahun_berjalan: d.tahun_berjalan };
        var dipakai = {};
        Object.keys(RAB.hss.hss_tahun).forEach(function (t) { if (RAB.hss.hss_tahun[t]) dipakai[RAB.hss.hss_tahun[t]] = 1; });
        return Promise.all(Object.keys(dipakai).map(muatItemVersi)).then(function () {
          RAB.memo = {}; RAB.harga = hargaAktif();
          return DB.put('meta', 'hss', RAB.hss).then(function () { return RAB.hss; });
        });
      }, function () { return RAB.hss; });
    });
  }
  function infoVersi(v) { return (RAB.hss.versi || []).filter(function (x) { return x.versi === v; })[0] || null; }
  /* daftar harga satu versi: salinan perangkat bila belum berubah di server */
  function muatItemVersi(v) {
    var info = infoVersi(v), ada = RAB.itemVersi[v];
    return (ada ? Promise.resolve(ada) : DB.get('meta', 'hssItem:' + v)).then(function (x) {
      if (x && (!info || String(x.diubah_at) === String(info.diubah_at))) { RAB.itemVersi[v] = x; return x; }
      if (!bisaKeServer()) { if (x) RAB.itemVersi[v] = x; return x; }
      return Sync.api('hssAmbil', { versi: v }).then(function (d) {
        var o = { diubah_at: info ? info.diubah_at : '', item: d.item || [] };
        RAB.itemVersi[v] = o; delete RAB.memo[v];
        return DB.put('meta', 'hssItem:' + v, o).then(function () { return o; });
      });
    });
  }
  function versiTahun(th) { var m = (RAB.hss && RAB.hss.hss_tahun) || {}; return m[String(th)] || ''; }
  /* harga untuk satu tahun program (tanpa peta: RAB HSS 2024 bawaan template) */
  function hargaTahun(th) {
    var v = versiTahun(th), x = v ? RAB.itemVersi[v] : null, k = v + '|' + (x ? x.diubah_at : '');
    RAB.memo = RAB.memo || {};
    if (!RAB.memo[k]) RAB.memo[k] = RabExcel.susunHarga(v && x ? { versi: v, item: x.item } : null);
    return RAB.memo[k];
  }
  function hargaAktif() { return hargaTahun(tahunDipilih()); }

  /* ---------- tahun program ----------
   * Semua menu menampilkan lokasi satu tahun program (pemilih di kepala halaman). Tahun sebelum tahun berjalan
   * adalah arsip: bisa dilihat dan diunduh; mengubah dan menghapus hanya admin. */
  var PROG = { berjalan: Math.max(2027, new Date().getFullYear()), tahunData: {} }; // tahun berjalan bawaan sebelum pengaturan server termuat
  function tahunDipilih() {
    var t = 0; try { t = Number(localStorage.getItem('lisdes_tahun_program')); } catch (e) {}
    return t >= 2000 && t <= 2100 ? t : PROG.berjalan;
  }
  function pilihTahunProgram(t) { try { localStorage.setItem('lisdes_tahun_program', String(t)); } catch (e) {} isiPilihTahun(); }
  function adalahArsip(th) { return Number(th) < PROG.berjalan; }
  function arsipTerkunci(l) { return adalahArsip(Rules.tahunProgram(l)) && peranSaya() !== 'ADMIN' && !Sync.modeDemo(); }
  function sesuaiTahun(r) { return Number(r.tahun_program || Rules.tahunProgram(r)) === tahunDipilih(); }
  function muatPengaturan() {
    return DB.get('meta', 'pengaturan').then(function (c) {
      if (c) { PROG.berjalan = Number(c.tahun_berjalan) || PROG.berjalan; PROG.tahunData = c.tahun_data || {}; }
      if (!bisaKeServer()) { isiPilihTahun(); return PROG; }
      return Sync.api('pengaturan', {}).then(function (d) {
        PROG.berjalan = Number(d.tahun_berjalan) || PROG.berjalan; PROG.tahunData = d.tahun_data || {};
        if (d.hss_tahun && RAB.hss) RAB.hss.hss_tahun = d.hss_tahun;
        isiPilihTahun();
        return DB.put('meta', 'pengaturan', d).then(function () { return PROG; });
      }, function () { isiPilihTahun(); return PROG; });
    });
  }
  var TAHUN_RENCANA_AKHIR = 2029;
  function daftarTahun() {
    // tahun rencana: sampai 2029 (roadmap Lisdes), dan selalu minimal 3 tahun setelah tahun berjalan
    var t = {}, akhir = Math.max(TAHUN_RENCANA_AKHIR, PROG.berjalan + 3);
    for (var y = PROG.berjalan; y <= akhir; y++) t[y] = 1;
    [tahunDipilih()].concat(Object.keys(PROG.tahunData).map(Number)).forEach(function (x) { if (x >= 2000 && x <= 2100) t[x] = 1; });
    (S.semuaTahun || []).forEach(function (x) { t[x] = 1; });
    return Object.keys(t).map(Number).sort(function (a, b) { return b - a; });
  }
  function isiPilihTahun() {
    var sel = $('pilihTahun'); if (!sel) return;
    var dip = tahunDipilih(); sel.innerHTML = '';
    daftarTahun().forEach(function (t) {
      var ket = t === PROG.berjalan ? ' (berjalan)' : (t < PROG.berjalan ? ' (arsip)' : ' (rencana)');
      sel.appendChild(el('option', { value: String(t), text: 'Program ' + t + ket, selected: t === dip }));
    });
    document.body.classList.toggle('mode-arsip', adalahArsip(dip));
  }
  $('pilihTahun').addEventListener('change', function () {
    pilihTahunProgram(Number(this.value)); tutupSheet();
    var v = document.body.dataset.view;
    if (v === 'vRekap') halamanRekap(); else if (v === 'vLaporan') halamanLaporan(); else if (v === 'vRab') halamanRab(); else if (v === 'vHss') halamanHss(); else beranda();
    toast('Menampilkan program ' + this.value + (adalahArsip(Number(this.value)) ? ' (arsip, hanya lihat).' : '.'));
  });

  function muatIdentitas() {
    return DB.get('meta', 'rabIdentitas').then(function (cache) {
      RAB.idn = cache || {};
      if (!bisaKeServer()) return RAB.idn;
      return Sync.api('rabIdentitas', {}).then(function (list) {
        (list || []).forEach(function (r) {
          var lama = RAB.idn[r.lokasi_id];
          if (!lama || !lama._lokal || (Number(r.diubah_at) || 0) >= (Number(lama.diubah_at) || 0)) RAB.idn[r.lokasi_id] = r;
        });
        return DB.put('meta', 'rabIdentitas', RAB.idn).then(function () { return RAB.idn; });
      }, function () { return RAB.idn; });
    });
  }
  /* isian bawaan untuk lokasi yang belum pernah diisi */
  function identitasLokasi(doc) { return RabExcel.identitas(doc, RAB.idn[doc.lokasi.id]); }
  function hitungRab(doc, idn, harga) {
    var isi = RabExcel.siapkanIsian(doc, idn), h = RabExcel.hitung(isi.isian, harga);
    return { isi: isi, h: h, tambahan: RabExcel.blokTambahanTerpakai(isi.isian), idn: idn };
  }
  function namaBerkasRab(r) {
    var n = ['RAB', String(r.tahun_program || Rules.tahunProgram(r)), r.nama || r.dusun || 'lokasi', r.desa].filter(Boolean).join(' ');
    return n.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.xlsx';
  }

  function halamanRab() {
    S.doc = null; tutupSheet(); show('vRab');
    $('hJudul').textContent = 'RAB'; $('hSub').textContent = 'Program ' + tahunDipilih() + (adalahArsip(tahunDipilih()) ? ' (arsip)' : '') + ' · rencana anggaran biaya per lokasi';
    $('isiRab').innerHTML = '<p class="kecil" style="padding:14px">Menyiapkan data RAB...</p>';
    Promise.all([siapRab(), muatBaris(), muatHss(), muatIdentitas(), semuaDoc()]).then(function (a) {
      var h = a[1], docs = {}, harga = hargaAktif();
      a[4].forEach(function (d) { docs[d.lokasi.id] = d; });
      RAB.harga = harga;
      RAB.baris = h.baris.filter(function (r) { return !hanyaMilikSendiri() || milikSaya(r); });
      RAB.baris.forEach(function (r) {
        var d = docs[r.lokasi_id]; r._rab = null;
        if (!d) return;
        try { r._rab = hitungRab(d, identitasLokasi(d), harga); } catch (e) { r._rab = { galat: e.message }; }
      });
      $('infoRab').textContent = (hanyaMilikSendiri() ? 'Hanya lokasi hasil survei Anda · ' : '') + RAB.baris.length + ' lokasi';
      var chip = $('chipHss'); chip.innerHTML = '';
      chip.appendChild(el('span', { text: 'Harga dipakai: ' }));
      chip.appendChild(el('b', { text: harga.versi }));
      chip.appendChild(el('a', { href: '#', text: 'Lihat', onclick: function (e) { e.preventDefault(); halamanHss(); } }));
      saringRab(); isiRab();
    }).catch(function (e) { $('isiRab').innerHTML = ''; $('isiRab').appendChild(el('div', { class: 'kosong', text: 'RAB belum bisa disiapkan: ' + e.message })); });
  }
  $('bRabMuat').addEventListener('click', function () { S.paksaMuat = true; halamanRab(); });
  function saringRab() {
    var f = RAB.f, sr = $('saringRab'); sr.innerHTML = '';
    var cari = el('input', { type: 'search', placeholder: 'Cari dusun, desa, UP3...', value: f.q, 'aria-label': 'Cari lokasi RAB' });
    cari.addEventListener('input', function () { f.q = this.value; f.hal = 1; isiRab(); });
    sr.appendChild(cari);
    sr.appendChild(pilihSaring('UP3', f.up3, Rules.UP3_JATENG.concat(nilaiUnik(RAB.baris, 'up3')).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).map(function (u) { return [u, u]; }), function (v) { f.up3 = v; f.hal = 1; isiRab(); }));
  }
  function statusRab(r) {
    var x = r._rab;
    if (!x) return r.rab_total ? (Number(r.rab_tanpa_harga) ? ['merah', 'Item tanpa harga', 'Hitungan server: ada item yang belum punya harga.'] : ['hijau', 'Siap (server)', 'Dihitung server. Data lengkap diambil saat RAB dibuka.']) : ['abu', 'Data di server', 'Data lengkap lokasi ini belum ada di perangkat. Buka untuk mengambilnya.'];
    if (x.galat) return ['merah', 'Gagal dihitung', x.galat];
    if (!x.h.total) return ['abu', 'Belum ada konstruksi', 'Tambahkan tiang dan ruas jaringan di survei.'];
    if (x.h.tanpaHarga.length) return ['merah', x.h.tanpaHarga.length + ' item tanpa harga', x.h.tanpaHarga.map(function (t) { return t.nama; }).join(', ')];
    if (x.tambahan.length) return ['kuning', x.tambahan.length + ' blok tambahan', x.tambahan.map(function (t) { return t.nama; }).join(', ')];
    return ['hijau', 'Siap', 'Semua konstruksi ada di template dan semua item punya harga.'];
  }
  /* angka RAB satu baris: dari hitungan perangkat (_rab) atau dari server (rab_*) */
  function angkaRab(r) {
    var x = r._rab;
    if (x && x.h) return { mdu: x.h.mdu, hdw: x.h.hdw, jasa: x.h.jasa, slo: x.h.slo, jumlah: x.h.jumlah, ppn: x.h.ppn, total: x.h.total, lengkap: !x.h.tanpaHarga.length, sumber: 'perangkat' };
    if (r.rab_total !== undefined && r.rab_total !== '' && Number(r.rab_total) > 0) return { mdu: Number(r.rab_mdu) || 0, hdw: Number(r.rab_hdw) || 0, jasa: Number(r.rab_jasa) || 0, slo: Number(r.rab_slo) || 0, jumlah: Number(r.rab_jumlah) || 0, ppn: Number(r.rab_ppn) || 0, total: Number(r.rab_total) || 0, lengkap: !Number(r.rab_tanpa_harga), sumber: 'server' };
    return null;
  }
  function monitorRab(rows) {
    var box = $('monitorRab'); box.innerHTML = '';
    var ada = rows.map(function (r) { return { r: r, a: angkaRab(r) }; }).filter(function (o) { return o.a && o.a.total; });
    var t = { mdu: 0, hdw: 0, jasa: 0, slo: 0, ppn: 0, total: 0 };
    ada.forEach(function (o) { Object.keys(t).forEach(function (k) { t[k] += o.a[k]; }); });
    var jasaTanpaSlo = t.jasa - t.slo, sebelum = t.mdu + t.hdw + t.jasa;
    box.appendChild(el('div', { class: 'judul-monitor' }, [el('h2', { text: 'Monitoring biaya RAB' }), el('span', { class: 'kecil', text: ada.length + ' dari ' + rows.length + ' lokasi sudah dihitung · ' + RAB.harga.versi })]));
    var kartu = el('div', { class: 'kartu-monitor' });
    [['MDU', t.mdu, 'k-mdu'], ['Hardware', t.hdw, 'k-hdw'], ['Jasa', jasaTanpaSlo, 'k-jasa'], ['SLO 2,5%', t.slo, 'k-slo'], ['PPN 11%', t.ppn, 'k-ppn'], ['Total + PPN', t.total, 'k-total']].forEach(function (x) {
      kartu.appendChild(el('div', { class: 'kartu-biaya ' + x[2] }, [el('span', { text: x[0] }), el('b', { text: rupiahSingkat(x[1]) }), el('i', { text: x[2] === 'k-total' ? 'MDU + HDW + Jasa + SLO + PPN' : (sebelum ? fmt(x[1] / (x[2] === 'k-ppn' ? t.total : sebelum) * 100, 1) + '% dari ' + (x[2] === 'k-ppn' ? 'total' : 'jumlah sebelum PPN') : '-') })]));
    });
    box.appendChild(kartu);
    if (!sebelum) return;
    // komposisi keseluruhan dan per UP3
    function batang(mdu, hdw, jasa, slo, maks) {
      var tot = mdu + hdw + jasa + slo, w = function (v) { return (maks ? v / maks * 100 : 0) + '%'; };
      return el('div', { class: 'batang', role: 'img', 'aria-label': 'MDU ' + rp(mdu) + ', hardware ' + rp(hdw) + ', jasa ' + rp(jasa) + ', SLO ' + rp(slo) }, [
        el('i', { class: 'k-mdu', style: 'width:' + w(mdu) }), el('i', { class: 'k-hdw', style: 'width:' + w(hdw) }), el('i', { class: 'k-jasa', style: 'width:' + w(jasa) }), el('i', { class: 'k-slo', style: 'width:' + w(slo) })]);
    }
    var per = {};
    ada.forEach(function (o) { var u = String(o.r.up3 || '-').toUpperCase(), p = per[u] = per[u] || { mdu: 0, hdw: 0, jasa: 0, slo: 0, n: 0 }; p.mdu += o.a.mdu; p.hdw += o.a.hdw; p.jasa += o.a.jasa - o.a.slo; p.slo += o.a.slo; p.n++; });
    var maks = Math.max.apply(null, Object.keys(per).map(function (u) { var p = per[u]; return p.mdu + p.hdw + p.jasa + p.slo; }));
    var daftar = el('div', { class: 'komposisi' });
    daftar.appendChild(el('div', { class: 'baris-komp total' }, [el('b', { text: 'Semua lokasi' }), batang(t.mdu, t.hdw, jasaTanpaSlo, t.slo, sebelum), el('span', { class: 'angka', text: rp(sebelum) })]));
    Object.keys(per).sort(function (a, b) { var A = per[a], B = per[b]; return (B.mdu + B.hdw + B.jasa + B.slo) - (A.mdu + A.hdw + A.jasa + A.slo); }).forEach(function (u) {
      var p = per[u];
      daftar.appendChild(el('div', { class: 'baris-komp' }, [el('span', { text: u + ' (' + p.n + ')' }), batang(p.mdu, p.hdw, p.jasa, p.slo, maks), el('span', { class: 'angka', text: rp(p.mdu + p.hdw + p.jasa + p.slo) })]));
    });
    box.appendChild(daftar);
    box.appendChild(el('div', { class: 'legenda-komp' }, [['k-mdu', 'MDU'], ['k-hdw', 'Hardware'], ['k-jasa', 'Jasa'], ['k-slo', 'SLO']].map(function (x) { return el('span', {}, [el('i', { class: x[0] }), x[1]]); }).concat([el('span', { class: 'kecil', text: 'Batang: jumlah sebelum PPN.' })])));
  }
  function isiRab() {
    var f = RAB.f, rows = saringBaris(RAB.baris || [], f).sort(function (a, b) {
      return String(a.up3 || '').localeCompare(String(b.up3 || '')) || String(a.desa || '').localeCompare(String(b.desa || '')) || String(a.nama || '').localeCompare(String(b.nama || ''));
    }), box = $('isiRab'); box.innerHTML = '';
    var dihitung = rows.filter(function (r) { var a = angkaRab(r); return a && a.total; });
    var siap = dihitung.filter(function (r) { return angkaRab(r).lengkap; });
    var rk = $('ringkasRab'); rk.innerHTML = '';
    [['Lokasi', rows.length, dihitung.length + ' sudah dihitung'],
     ['Siap diunduh', siap.length, (dihitung.length - siap.length) + ' perlu harga satuan'],
     ['Total RAB + PPN', rupiahSingkat(dihitung.reduce(function (s, r) { return s + angkaRab(r).total; }, 0)), 'termasuk PPN 11%'],
     ['Harga satuan', RAB.harga.versi, 'dipakai program ' + tahunDipilih() + (versiTahun(tahunDipilih()) ? '' : ' (bawaan template)')]].forEach(function (x) {
      rk.appendChild(el('div', { class: 'stat' }, [el('span', { text: x[0] }), el('b', { text: String(x[1]) }), el('i', { text: x[2] })]));
    });
    monitorRab(rows);
    if (!rows.length) { box.appendChild(el('div', { class: 'kosong', text: (RAB.baris || []).length ? 'Tidak ada lokasi yang cocok dengan saringan.' : 'Belum ada lokasi hasil survei.' })); $('halRab').innerHTML = ''; return; }
    var nHal = Math.max(1, Math.ceil(rows.length / f.per)); if (f.hal > nHal) f.hal = nHal;
    var awal = (f.hal - 1) * f.per, tampil = rows.slice(awal, awal + f.per);
    var tb = el('table', { class: 'tabel-lok tabel-rab' }), th = el('tr');
    var JUDUL = ['No', 'Lokasi', 'UP3', 'Volume', 'Pemeriksaan', 'MDU', 'Hardware', 'Jasa + SLO', 'RAB + PPN 11%', ''];
    JUDUL.forEach(function (k, i) { th.appendChild(el('th', { scope: 'col', class: i >= 5 && i <= 8 ? 'angka' : '', text: k })); });
    tb.appendChild(el('thead', {}, [th]));
    var body = el('tbody'), jml = { mdu: 0, hdw: 0, jasa: 0, total: 0 };
    tampil.forEach(function (r, i) {
      var st = statusRab(r), trf = (Number(r.trafo1) || 0) + (Number(r.trafo3) || 0), a = angkaRab(r), x = r._rab;
      if (a) { jml.mdu += a.mdu; jml.hdw += a.hdw; jml.jasa += a.jasa; jml.total += a.total; }
      var angka = function (v) { return a ? rp(v) : '-'; };
      body.appendChild(el('tr', {}, [
        el('td', { 'data-label': 'No', class: 'kecil', text: String(awal + i + 1) }),
        el('td', { 'data-label': 'Lokasi' }, [el('b', { text: r.nama || r.dusun || 'Tanpa nama' }), el('span', { class: 'sub', text: [r.desa, r.kecamatan, r.kabupaten].filter(Boolean).join(' · ') || '-' }), el('span', { class: 'sub', text: namaOrang(r.surveyor) ? 'Surveyor: ' + namaOrang(r.surveyor) : '' })]),
        el('td', { 'data-label': 'UP3', text: r.up3 || '-' }),
        el('td', { 'data-label': 'Volume' }, [el('span', { text: 'JTM ' + fmt(Number(r.jtm_kms) || 0, 3) + ' · JTR ' + fmt(Number(r.jtr_kms) || 0, 3) + ' kms' }), el('span', { class: 'sub', text: trf ? 'Trafo ' + trf + ' × ' + fmt(Number(r.gardu_kva) / trf || 0, 0) + ' kVA' : 'Tanpa trafo' })]),
        el('td', { 'data-label': 'Pemeriksaan' }, [el('span', { class: 'pil-rab ' + st[0], title: st[2], text: st[1] })]),
        el('td', { 'data-label': 'MDU', class: 'angka', text: angka(a && a.mdu) }),
        el('td', { 'data-label': 'Hardware', class: 'angka', text: angka(a && a.hdw) }),
        el('td', { 'data-label': 'Jasa + SLO', class: 'angka', text: angka(a && a.jasa) }),
        el('td', { 'data-label': 'RAB + PPN 11%', class: 'angka tebal', text: a ? (a.lengkap ? rp(a.total) : rp(a.total) + ' *') : '-' }),
        el('td', { class: 'aksi-baris' }, [el('button', { class: 'btn', type: 'button', 'aria-label': 'Siapkan RAB ' + (r.nama || ''), text: a && a.total ? 'Unduh RAB' : 'Buka', onclick: function (e) { bukaRab(r, e.currentTarget); } })])
      ]));
    });
    tb.appendChild(body);
    tb.appendChild(el('tfoot', {}, [el('tr', {}, [el('td'), el('td', { text: 'Jumlah halaman ini' }), el('td'), el('td'), el('td'),
      el('td', { class: 'angka', text: rp(jml.mdu) }), el('td', { class: 'angka', text: rp(jml.hdw) }), el('td', { class: 'angka', text: rp(jml.jasa) }), el('td', { class: 'angka', text: rp(jml.total) }), el('td')])]));
    box.appendChild(tb);
    var hl = $('halRab'); hl.innerHTML = '';
    hl.appendChild(el('span', { class: 'kecil', text: 'Menampilkan ' + (awal + 1) + '–' + (awal + tampil.length) + ' dari ' + rows.length + '. MDU, Hardware, Jasa + SLO sebelum PPN; RAB + PPN termasuk PPN 11%. Tanda * berarti ada item yang belum punya harga.' }));
    if (nHal > 1) {
      var g = el('div', { class: 'hal-tombol' });
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal <= 1, text: '‹ Sebelumnya', onclick: function () { f.hal--; isiRab(); } }));
      g.appendChild(el('span', { class: 'kecil', text: 'Hal. ' + f.hal + ' / ' + nHal }));
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal >= nHal, text: 'Berikutnya ›', onclick: function () { f.hal++; isiRab(); } }));
      hl.appendChild(g);
    }
  }

  /* panel Siapkan RAB satu lokasi */
  function bukaRab(r, tombol) {
    if (tombol) tombol.disabled = true;
    docLaporan(r.lokasi_id).then(function (d) {
      if (tombol) tombol.disabled = false;
      if (!d) { toast('Data lokasi belum bisa diambil. Coba lagi saat ada sinyal.'); return; }
      panelRab(r, d);
    }).catch(function (e) { if (tombol) tombol.disabled = false; toast('Gagal membuka lokasi: ' + e.message); });
  }
  function panelRab(r, d) {
    var l = d.lokasi, hargaL = hargaTahun(Rules.tahunProgram(l)), idn = identitasLokasi(d), x = hitungRab(d, idn, hargaL);
    var wadah = el('div', { class: 'panel-rab' });
    wadah.appendChild(el('div', { class: 'judul-sheet' }, [el('h2', { text: 'RAB: ' + (l.nama || l.dusun || 'lokasi') }), el('button', { class: 'tutup', type: 'button', 'aria-label': 'Tutup', text: '×', onclick: tutupSheet })]));
    wadah.appendChild(el('p', { class: 'kecil', text: [l.desa && 'Ds. ' + l.desa, l.kecamatan && 'Kec. ' + l.kecamatan, l.kabupaten, l.up3 && 'UP3 ' + l.up3].filter(Boolean).join(' · ') }));
    var boleh = bolehIsiRab(l);
    // --- isian DETAIL USULAN ---
    var form = el('form', { class: 'form grid-rab', onsubmit: function (e) { e.preventDefault(); } });
    function isian(label, nama, nilai, attr) {
      var inp = el('input', Object.assign({ name: nama, value: nilai === null || nilai === undefined ? '' : String(nilai), disabled: !boleh }, attr || {}));
      inp.addEventListener('input', segarkan);
      return el('label', {}, [label, inp]);
    }
    var selDana = el('select', { name: 'sumber_dana', disabled: !boleh });
    SUMBER_DANA.concat(SUMBER_DANA.indexOf(idn.sumber_dana) < 0 ? [idn.sumber_dana] : []).forEach(function (v) { selDana.appendChild(el('option', { value: v, text: v, selected: v === idn.sumber_dana })); });
    selDana.addEventListener('change', segarkan);
    [isian('Nomor PRK (urut)', 'no_prk', idn.no_prk, { placeholder: 'mis. 001', maxlength: 30 }),
     isian('Tahun investasi', 'tahun', idn.tahun, { type: 'number', min: 2000, max: 2100, inputmode: 'numeric' }),
     isian('Tanggal pengesahan UP3', 'tgl_up3', idn.tgl_up3, { placeholder: 'mis. 31 MARET 2026', maxlength: 40 }),
     isian('Tanggal pengesahan UID', 'tgl_uid', idn.tgl_uid, { placeholder: 'mis. 31 MARET 2026', maxlength: 40 }),
     el('label', {}, ['Sumber dana', selDana]),
     isian('Transportasi material (rit)', 'transport_rit', idn.transport_rit, { type: 'number', min: 0, step: 1, inputmode: 'numeric' }),
     isian('Jumlah calon pelanggan', 'capel', idn.capel, { type: 'number', min: 0, step: 1, inputmode: 'numeric' })
    ].forEach(function (n) { form.appendChild(n); });
    var noPrk = el('p', { class: 'kecil' });
    wadah.appendChild(el('h3', { text: 'Data usulan (sheet DETAIL USULAN)' }));
    wadah.appendChild(form); wadah.appendChild(noPrk);
    if (!boleh) wadah.appendChild(el('p', { class: 'kecil', text: arsipTerkunci(l) ? 'Program ' + Rules.tahunProgram(l) + ' sudah diarsipkan: isian hanya bisa diubah admin. RAB tetap bisa diunduh.' : 'Isian ini diatur drafter, verifikator, atau admin. Anda tetap bisa mengunduh RAB.' }));
    // --- ringkasan biaya, pemeriksaan, volume ---
    var biaya = el('div'), periksa = el('div', { class: 'periksa-rab' }), volume = el('div');
    wadah.appendChild(el('h3', { text: 'Ringkasan biaya (' + hargaL.versi + ')' })); wadah.appendChild(biaya);
    wadah.appendChild(el('h3', { text: 'Pemeriksaan sebelum unduh' })); wadah.appendChild(periksa);
    wadah.appendChild(el('h3', { text: 'Volume dari gambar (kolom INPUT DATA sheet REKAP KONSTRUKSI)' })); wadah.appendChild(volume);
    var bSimpan = el('button', { class: 'btn sek', type: 'button', text: 'Simpan isian', hidden: !boleh, onclick: function () { simpanIdentitas(true); } });
    var bUnduh = el('button', { class: 'btn', type: 'button', text: 'Unduh RAB (.xlsx)', onclick: function () { unduhRab(); } });
    wadah.appendChild(el('div', { class: 'aksi-bawah' }, [bSimpan, bUnduh]));

    function bacaForm() {
      var o = {}; ['no_prk', 'tahun', 'tgl_up3', 'tgl_uid', 'sumber_dana', 'transport_rit', 'capel'].forEach(function (k) { o[k] = form.elements[k].value.trim(); });
      o.tahun = Number(o.tahun) || idn.tahun; o.transport_rit = o.transport_rit === '' ? 0 : Number(o.transport_rit); o.capel = o.capel === '' ? '' : Number(o.capel);
      o.tgl_up3 = o.tgl_up3.toUpperCase(); o.tgl_uid = o.tgl_uid.toUpperCase();
      o.jml_trafo = idn.jml_trafo; o.daya_trafo = idn.daya_trafo;
      return o;
    }
    function segarkan() {
      var o = bacaForm(); x = hitungRab(d, o, hargaL);
      noPrk.textContent = 'Nomor PRK di RAB: ' + o.tahun + '.DJTY.36.' + (o.no_prk || '...') + '. UID dan Lokasi di RAB: JAWA TENGAH; Anggaran mengikuti sumber dana; nama lokasi ada di nama berkas.';
      var h = x.h;
      biaya.innerHTML = '';
      var tb = el('table', { class: 'tabel-lok tabel-biaya' }), tbody = el('tbody');
      tb.appendChild(el('thead', {}, [el('tr', {}, [el('th', { scope: 'col', text: 'Uraian' }), el('th', { scope: 'col', class: 'angka', text: 'Rupiah' })])]));
      [['MDU', h.mdu], ['Hardware', h.hdw], ['Jasa (termasuk SLO ' + fmt(h.tarifSlo * 100, 1) + '% = ' + fmt(h.slo, 0) + ')', h.jasa], ['Jumlah', h.jumlah, 1], ['PPN 11%', h.ppn], ['Jumlah total', h.total, 2]].forEach(function (b) {
        tbody.appendChild(el('tr', { class: b[2] === 2 ? 'total' : (b[2] ? 'tebal' : '') }, [el('td', { text: b[0] }), el('td', { class: 'angka', text: fmt(b[1], 0) })]));
      });
      tb.appendChild(tbody); biaya.appendChild(tb);
      periksa.innerHTML = '';
      function kotak(kelas, judul, isi) { periksa.appendChild(el('div', { class: 'kotak-periksa ' + kelas }, [el('b', { text: judul }), el('span', { text: isi })])); }
      if (h.tanpaHarga.length) kotak('merah', h.tanpaHarga.length + ' item belum punya harga', h.tanpaHarga.map(function (t) { return t.nama + ' (blok ' + t.blok.join(', ') + ')'; }).join('; ') + '. Lengkapi di menu Harga Satuan; sampai saat itu item ini bernilai 0 di RAB.');
      if (x.tambahan.length) kotak('kuning', x.tambahan.length + ' blok ditambahkan dari Standar PRK', x.tambahan.map(function (t) { return t.nama + ' (' + fmt(t.vol, 0) + ')'; }).join(', ') + ' tidak punya blok di template RAB. Komposisinya dari Standar Konstruksi PRK 2019 dan ditandai kuning di sheet RAB.');
      if (x.isi.tanpaBaris.length) kotak('merah', 'Konstruksi tidak terbaca', x.isi.tanpaBaris.map(function (t) { return t.nama; }).join(', ') + ' belum punya baris di rekap. Laporkan ke admin.');
      kotak('biru', 'Penghalang panjat tidak digandakan', 'Baris "Penghalang Panjat Tambahan" di template 1 fasa dikosongkan karena penghalang panjat sudah dihitung per tiang.');
      if (!o.no_prk || !o.tgl_up3) kotak('kuning', 'Isian usulan belum lengkap', 'Nomor PRK dan tanggal pengesahan masih kosong. RAB tetap bisa diunduh dan diisi di Excel.');
      if (!h.tanpaHarga.length && !x.isi.tanpaBaris.length) kotak('hijau', 'Semua item punya harga', 'Rumus asli template tetap utuh; Excel menghitung ulang saat berkas dibuka.');
      volume.innerHTML = '';
      var tv = el('table', { class: 'tabel-lok tabel-volume' }), bv = el('tbody');
      tv.appendChild(el('thead', {}, [el('tr', {}, ['Konstruksi', 'Sheet', 'Kelompok', 'Volume'].map(function (k, i) { return el('th', { scope: 'col', class: i === 3 ? 'angka' : '', text: k }); }))]));
      var URUT = { TIANG: 0, JTM: 1, GARDU: 2, JTR: 3, PENGHANTAR: 4 };
      x.isi.item.slice().sort(function (a, b) { return a.lembar.localeCompare(b.lembar) || (URUT[a.seksi] - URUT[b.seksi]) || a.nama.localeCompare(b.nama); }).forEach(function (it) {
        bv.appendChild(el('tr', {}, [el('td', { text: it.nama }), el('td', { text: it.lembar === '3F' ? '3 fase' : '1 fase' }), el('td', { text: it.seksi === 'PENGHANTAR' ? 'Penghantar (kms)' : it.seksi }), el('td', { class: 'angka', text: fmt(it.q, it.seksi === 'PENGHANTAR' ? 3 : 0) })]));
      });
      if (o.transport_rit) bv.appendChild(el('tr', {}, [el('td', { text: 'Transportasi' }), el('td', { text: '1 fase' }), el('td', { text: 'Lain-lain' }), el('td', { class: 'angka', text: fmt(o.transport_rit, 0) + ' rit' })]));
      tv.appendChild(bv); volume.appendChild(tv);
      bUnduh.disabled = !h.total;
    }
    function simpanIdentitas(beriTahu) {
      var o = bacaForm(), id = l.id;
      var simpan = Object.assign({ lokasi_id: id }, o, { diubah_at: Date.now(), _lokal: true });
      delete simpan.jml_trafo; delete simpan.daya_trafo;
      RAB.idn[id] = simpan;
      return DB.put('meta', 'rabIdentitas', RAB.idn).then(function () {
        if (!boleh || !bisaKeServer()) { if (beriTahu) toast(boleh ? 'Isian disimpan di perangkat. Dikirim ke server saat ada sinyal dan Anda membuka menu ini lagi.' : 'Isian disimpan di perangkat ini.'); return; }
        var kirim = Object.assign({}, simpan); delete kirim._lokal; delete kirim.diubah_at;
        return Sync.api('rabSimpanIdentitas', kirim).then(function (sv) {
          RAB.idn[id] = sv; return DB.put('meta', 'rabIdentitas', RAB.idn).then(function () { if (beriTahu) toast('Isian RAB tersimpan.'); });
        }, function (e) { if (beriTahu) toast('Isian disimpan di perangkat; server menolak: ' + e.message); });
      });
    }
    function unduhRab() {
      var o = bacaForm(), isi = x.isi;
      bUnduh.disabled = true; bUnduh.textContent = 'Menyiapkan berkas...';
      var selesai = function () { bUnduh.disabled = false; bUnduh.textContent = 'Unduh RAB (.xlsx)'; };
      (boleh ? simpanIdentitas(false) : Promise.resolve()).then(function () {
        return fetch('rab-induk.xlsx').then(function (res) { if (!res.ok) throw new Error('template RAB tidak tersedia (' + res.status + ')'); return res.arrayBuffer(); });
      }).then(function (tpl) {
        return RabExcel.buatXlsx(tpl, { isian: isi.isian, idn: o, harga: hargaL, km: isi.km });
      }).then(function (u8) {
        unduh(namaBerkasRab(r), new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        selesai(); toast('RAB diunduh. Buka di Excel: angka dihitung ulang otomatis.');
        r._rab = x; isiRab();
      }).catch(function (e) { selesai(); toast('Gagal membuat RAB: ' + e.message); });
    }
    segarkan();
    bukaSheet(wadah, true);
  }

  /* ---------- menu Harga Satuan ---------- */
  function halamanHss() {
    S.doc = null; tutupSheet(); show('vHss');
    $('hJudul').textContent = 'Harga Satuan'; $('hSub').textContent = 'Dasar harga RAB per tahun program';
    $('isiHss').innerHTML = '<p class="kecil" style="padding:14px">Memuat harga satuan...</p>';
    Promise.all([siapRab(), muatHss(), muatPengaturan()]).then(function () {
      RAB.harga = hargaAktif();
      tampilVersi(versiTahun(tahunDipilih()));
    }).catch(function (e) { $('isiHss').innerHTML = ''; $('isiHss').appendChild(el('div', { class: 'kosong', text: 'Harga satuan belum bisa dimuat: ' + e.message })); });
  }
  /* versi yang sedang dilihat (tidak harus yang aktif) */
  function tampilVersi(versi) {
    var muat = !versi ? Promise.resolve(null)
      : muatItemVersi(versi).then(function (x) { if (!x) throw new Error('perlu sinyal untuk memuat versi ini'); return { versi: versi, item: x.item }; });
    return muat.then(function (v) {
      RAB.lihat = { versi: versi, harga: RabExcel.susunHarga(v), bawaan: !versi };
      RAB.hf.hal = 1; tabelProgram(); aksiHss(); daftarVersi(); saringHss(); isiHss();
    }).catch(function (e) { toast('Versi ' + versi + ' belum bisa dimuat: ' + e.message); });
  }
  function daftarVersi() {
    var box = $('versiHss'); box.innerHTML = '';
    var semua = [{ versi: '', judul: RabExcel.model.hss.versiDasar + ' (bawaan template)', ket: 'Dari sheet HARGA SATUAN RAB 341 Batang Gombong 1' }]
      .concat((RAB.hss.versi || []).map(function (v) { return { versi: v.versi, judul: v.versi, ket: (v.jumlah_item ? v.jumlah_item + ' item' : '') + (v.sumber ? ' · ' + v.sumber : '') + (v.diubah_oleh ? ' · diubah ' + namaOrang(v.diubah_oleh) : '') }; }));
    semua.forEach(function (v) {
      var th = tahunPemakai(v.versi), pakai = th.indexOf(tahunDipilih()) >= 0;
      box.appendChild(el('button', { type: 'button', class: 'kartu-versi' + (v.versi === RAB.lihat.versi ? ' dipilih' : '') + (pakai ? ' aktif' : ''), 'aria-pressed': String(v.versi === RAB.lihat.versi), onclick: function () { tampilVersi(v.versi); } }, [
        el('b', { text: v.judul }), el('span', { class: 'kecil', text: (th.length ? 'Dipakai program ' + th.join(', ') + ' · ' : '') + v.ket })]));
    });
  }
  function aksiHss() {
    var box = $('aksiHss'); box.innerHTML = '';
    var lihat = RAB.lihat, admin = adminHss() && bisaKeServer();
    box.appendChild(el('button', { class: 'btn sek', type: 'button', text: 'Unduh daftar (CSV)', onclick: function () { eksporHss(); } }));
    if (!admin) {
      $('infoHss').textContent = adminHss() ? 'Perlu sinyal untuk mengubah harga.' : 'Hanya admin yang bisa mengubah atau mengimpor harga.';
      return;
    }
    var th = tahunDipilih(), pakaiDi = tahunPemakai(lihat.versi);
    $('infoHss').textContent = (lihat.bawaan ? 'Harga bawaan tidak diubah langsung. Impor HSS baru atau buat salinan untuk mengubahnya. ' : '') + (pakaiDi.length ? 'Dipakai program ' + pakaiDi.join(', ') + '.' : 'Belum dipakai program mana pun.');
    box.appendChild(el('button', { class: 'btn sek', type: 'button', text: 'Salin jadi versi baru', onclick: salinVersi }));
    if (versiTahun(th) !== lihat.versi) box.appendChild(el('button', { class: 'btn sek', type: 'button', text: 'Pakai untuk program ' + th, onclick: function () { aktifkanVersi(lihat.versi, th); } }));
    if (!lihat.bawaan && !pakaiDi.length) box.appendChild(el('button', { class: 'btn sek bahaya', type: 'button', text: 'Hapus versi', onclick: function () { hapusVersi(lihat.versi); } }));
    box.appendChild(el('button', { class: 'btn', type: 'button', text: 'Impor HSS baru dari Excel', onclick: function () { $('fImporHss').value = ''; $('fImporHss').click(); } }));
  }
  function saringHss() {
    var f = RAB.hf, sr = $('saringHss'), H = RAB.lihat.harga; sr.innerHTML = '';
    var hitungGol = function (g) { return H.baris.filter(function (o) { return o.gol && (!g || golSama(o.gol, g)); }).length; };
    var tab = el('div', { class: 'seg seg-hss', role: 'group', 'aria-label': 'Golongan' });
    [['', 'Semua'], ['MDU', 'MDU-KD'], ['HDW', 'HDW'], ['JASA', 'JASA']].forEach(function (g) {
      tab.appendChild(el('button', { type: 'button', class: f.gol === g[0] ? 'on' : '', 'aria-pressed': String(f.gol === g[0]), text: g[1] + ' ' + fmt(hitungGol(g[0]), 0), onclick: function () { f.gol = g[0]; f.hal = 1; saringHss(); isiHss(); } }));
    });
    sr.appendChild(tab);
    var cari = el('input', { type: 'search', placeholder: 'Cari nama material atau upah...', value: f.q, 'aria-label': 'Cari harga satuan' });
    cari.addEventListener('input', function () { f.q = this.value; f.hal = 1; isiHss(); });
    sr.appendChild(cari);
    var kurang = itemTanpaHarga(H);
    var rk = $('ringkasHss'); rk.innerHTML = '';
    [['Versi dilihat', RAB.lihat.bawaan ? RabExcel.model.hss.versiDasar : RAB.lihat.versi, tahunPemakai(RAB.lihat.versi).length ? 'dipakai program ' + tahunPemakai(RAB.lihat.versi).join(', ') : 'tidak dipakai program mana pun'],
     ['Item', fmt(hitungGol(''), 0), fmt(hitungGol('MDU'), 0) + ' MDU · ' + fmt(hitungGol('HDW'), 0) + ' HDW · ' + fmt(hitungGol('JASA'), 0) + ' JASA'],
     ['Diubah dari bawaan', fmt(H.baris.filter(function (o) { return o.diubah && o.harga !== o.dasar; }).length, 0), fmt(H.baris.filter(function (o) { return o.baru; }).length, 0) + ' item baru'],
     ['Belum ada harga', fmt(kurang.length, 0), kurang.length ? 'dipakai di blok RAB' : 'semua item RAB punya harga']].forEach(function (x) {
      rk.appendChild(el('div', { class: 'stat' + (x[0] === 'Belum ada harga' && kurang.length ? ' stat-merah' : '') }, [el('span', { text: x[0] }), el('b', { text: String(x[1]) }), el('i', { text: x[2] })]));
    });
  }
  function golSama(a, g) { a = String(a || '').toUpperCase(); return g === 'MDU' ? (a === 'MDU' || a === 'MDU-KD') : a === g; }
  /* nama item di blok RAB (bukan judul blok) yang tidak punya harga pada daftar ini */
  function itemTanpaHarga(H) {
    var ada = {}, out = [];
    RabExcel.model.rab.baris.forEach(function (b) {
      if (b[1] === '+' || !b[2] || ada[b[2].toLowerCase()]) return;
      ada[b[2].toLowerCase()] = 1;
      var o = H.peta[b[2].toLowerCase()];
      if ((!o || o.harga === null || o.harga === undefined || o.harga === '') && !/^jumper wire/i.test(b[2])) out.push(b[2]);
    });
    return out;
  }
  function isiHss() {
    var f = RAB.hf, H = RAB.lihat.harga, q = f.q.toLowerCase(), box = $('isiHss'); box.innerHTML = '';
    var kurang = itemTanpaHarga(H);
    if (kurang.length && !f.q && !f.gol) {
      box.appendChild(el('div', { class: 'kotak-periksa merah' }, [el('b', { text: 'Belum ada di daftar harga ini' }), el('span', { text: kurang.join(', ') + '. Tambahkan lewat impor HSS atau Tambah item agar RAB tidak bernilai 0 untuk item ini.' })]));
    }
    var rows = H.baris.filter(function (o) { return o.gol && (!f.gol || golSama(o.gol, f.gol)) && (!q || o.nama.toLowerCase().indexOf(q) >= 0); });
    if (!rows.length) { box.appendChild(el('div', { class: 'kosong', text: 'Tidak ada item yang cocok.' })); $('halHss').innerHTML = ''; return; }
    var nHal = Math.max(1, Math.ceil(rows.length / f.per)); if (f.hal > nHal) f.hal = nHal;
    var awal = (f.hal - 1) * f.per, tampil = rows.slice(awal, awal + f.per), ubah = adminHss() && bisaKeServer() && !RAB.lihat.bawaan;
    var tb = el('table', { class: 'tabel-lok tabel-hss' }), th = el('tr');
    ['Material + size', 'Gol', 'Sat', 'RAB SKK 2021', (RAB.lihat.bawaan ? RabExcel.model.hss.versiDasar : RAB.lihat.versi), ''].forEach(function (k, i) { th.appendChild(el('th', { scope: 'col', class: i === 3 || i === 4 ? 'angka' : '', text: k })); });
    tb.appendChild(el('thead', {}, [th]));
    var body = el('tbody');
    tampil.forEach(function (o) {
      var beda = o.diubah && o.harga !== o.dasar;
      body.appendChild(el('tr', { class: o.baru ? 'baru' : '' }, [
        el('td', { 'data-label': 'Material' }, [el('span', { text: o.nama }), o.baru ? el('span', { class: 'sub', text: 'item baru' }) : (beda ? el('span', { class: 'sub', text: 'bawaan ' + fmtHarga(o.dasar) }) : null)]),
        el('td', { 'data-label': 'Gol', text: o.gol }), el('td', { 'data-label': 'Sat', text: o.sat }),
        el('td', { 'data-label': 'RAB SKK 2021', class: 'angka', text: o.skk2021 === null || o.skk2021 === undefined ? '-' : fmtHarga(o.skk2021) }),
        el('td', { 'data-label': 'Harga', class: 'angka' + (beda ? ' berubah' : ''), text: o.harga === null || o.harga === undefined || o.harga === '' ? 'belum ada' : fmtHarga(o.harga) }),
        el('td', { class: 'aksi-baris' }, [ubah ? el('button', { class: 'btn sek kecil-btn', type: 'button', 'aria-label': 'Ubah harga ' + o.nama, text: 'Ubah', onclick: function () { ubahItemHss(o); } }) : null])
      ]));
    });
    tb.appendChild(body); box.appendChild(tb);
    var hl = $('halHss'); hl.innerHTML = '';
    hl.appendChild(el('span', { class: 'kecil', text: 'Menampilkan ' + (awal + 1) + '–' + (awal + tampil.length) + ' dari ' + rows.length + ' item. Nama item harus sama persis dengan nama di blok RAB agar harganya terbaca.' }));
    var g = el('div', { class: 'hal-tombol' });
    if (ubah) g.appendChild(el('button', { class: 'btn sek', type: 'button', text: '+ Tambah item', onclick: function () { ubahItemHss(null); } }));
    if (nHal > 1) {
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal <= 1, text: '‹ Sebelumnya', onclick: function () { f.hal--; isiHss(); } }));
      g.appendChild(el('span', { class: 'kecil', text: 'Hal. ' + f.hal + ' / ' + nHal }));
      g.appendChild(el('button', { class: 'btn sek', disabled: f.hal >= nHal, text: 'Berikutnya ›', onclick: function () { f.hal++; isiHss(); } }));
    }
    hl.appendChild(g);
  }
  /* daftar lengkap versi yang dilihat sebagai item untuk server */
  function itemDariHarga(H) { return H.baris.filter(function (o) { return o.gol; }).map(function (o) { return { nama: o.nama, gol: String(o.gol).toUpperCase(), sat: o.sat || '', harga: o.harga === null || o.harga === undefined ? '' : o.harga, ket: o.ket || '' }; }); }
  function setelahServer(d, pesan, lihat) {
    // daftar versi dan peta tahun terbaru; daftar harga versi yang berubah dimuat ulang
    (d.versi || []).forEach(function (v) { var x = RAB.itemVersi[v.versi]; if (x && String(x.diubah_at) !== String(v.diubah_at)) { delete RAB.itemVersi[v.versi]; } });
    return muatHss().then(function () { if (pesan) toast(pesan); return tampilVersi(lihat !== undefined ? lihat : (d.dimuat || '')); });
  }
  /* tahun program yang memakai satu versi ('' = bawaan: tahun tanpa peta) */
  function tahunPemakai(v) {
    var m = (RAB.hss && RAB.hss.hss_tahun) || {}, out = [];
    daftarTahun().forEach(function (t) { if ((m[String(t)] || '') === (v || '')) out.push(t); });
    return out.sort();
  }
  /* tabel program: tahun, status, versi harga; admin menetapkan tahun berjalan dan versi per tahun */
  function tabelProgram() {
    var box = $('programHss'); box.innerHTML = '';
    var admin = adminHss() && bisaKeServer();
    var tb = el('table', { class: 'tabel-lok tabel-program' }), tr = el('tr');
    ['Tahun program', 'Status', 'Lokasi', 'Harga satuan dipakai', ''].forEach(function (k) { tr.appendChild(el('th', { scope: 'col', text: k })); });
    tb.appendChild(el('thead', {}, [tr]));
    var body = el('tbody');
    daftarTahun().slice().sort().forEach(function (t) {
      var st = t === PROG.berjalan ? ['hijau', 'Berjalan'] : (t < PROG.berjalan ? ['abu', 'Arsip'] : ['kuning', 'Rencana']);
      var v = versiTahun(t), aksi = [];
      if (admin) {
        var sel = el('select', { 'aria-label': 'Harga satuan program ' + t, onchange: function () { aktifkanVersi(this.value, t); } });
        [''].concat((RAB.hss.versi || []).map(function (x) { return x.versi; })).forEach(function (x) { sel.appendChild(el('option', { value: x, text: x || RabExcel.model.hss.versiDasar + ' (bawaan)', selected: x === v })); });
        aksi.push(sel);
        if (t !== PROG.berjalan) aksi.push(el('button', { class: 'btn sek kecil-btn', type: 'button', text: 'Jadikan tahun berjalan', onclick: function () { aturTahunBerjalan(t); } }));
      }
      body.appendChild(el('tr', { class: t === tahunDipilih() ? 'dipilih' : '' }, [
        el('td', { 'data-label': 'Tahun' }, [el('b', { text: 'Program ' + t })]),
        el('td', { 'data-label': 'Status' }, [el('span', { class: 'pil-rab ' + st[0], text: st[1] })]),
        el('td', { 'data-label': 'Lokasi', text: fmt(Number(PROG.tahunData[t]) || 0, 0) }),
        el('td', { 'data-label': 'Harga satuan', text: admin ? '' : (v || RabExcel.model.hss.versiDasar + ' (bawaan)') }, admin ? [aksi[0]] : []),
        el('td', { class: 'aksi-baris' }, admin ? aksi.slice(1) : [])
      ]));
    });
    tb.appendChild(body);
    box.appendChild(el('div', { class: 'judul-monitor' }, [el('h2', { text: 'Program dan harga satuan' }), el('span', { class: 'kecil', text: 'Tahun sebelum program berjalan menjadi arsip: bisa dilihat dan diunduh, perubahan hanya oleh admin.' })]));
    box.appendChild(tb);
  }
  function aturTahunBerjalan(t) {
    tanya('Jadikan ' + t + ' tahun program berjalan?\n\nLokasi program sebelum ' + t + ' menjadi arsip (hanya admin yang bisa mengubah). Bila harga satuan ' + t + ' belum diatur, dipakai harga program ' + PROG.berjalan + '.', 'Ya, jadikan berjalan').then(function (ok) {
      if (!ok) return;
      return Sync.api('aturTahunBerjalan', { tahun: t }).then(function (d) {
        PROG.berjalan = Number(d.tahun_berjalan); PROG.tahunData = d.tahun_data || {};
        return DB.put('meta', 'pengaturan', d).then(function () { pilihTahunProgram(t); return setelahServer({ versi: RAB.hss.versi }, 'Program ' + t + ' sekarang tahun berjalan.', versiTahun(t)); });
      });
    }).catch(function (e) { toast('Gagal: ' + e.message); });
  }
  function mintaTeks(judul, label, nilai) {
    return new Promise(function (ok) {
      var inp = el('input', { value: nilai || '', maxlength: 60 }), latar;
      function tutup(v) { latar.remove(); ok(v); }
      latar = el('div', { class: 'tanya', role: 'dialog', 'aria-modal': 'true' }, [el('div', { class: 'tanya-isi form' }, [
        el('p', { text: judul }), el('label', {}, [label, inp]),
        el('div', { class: 'aksi' }, [el('button', { class: 'btn', type: 'button', text: 'Lanjut', onclick: function () { tutup(inp.value.trim()); } }), el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: function () { tutup(null); } })])])]);
      document.body.appendChild(latar); inp.focus(); inp.select();
    });
  }
  function salinVersi() {
    var dasar = RAB.lihat;
    mintaTeks('Salin "' + (dasar.bawaan ? RabExcel.model.hss.versiDasar : dasar.versi) + '" menjadi versi baru yang bisa diubah per item.', 'Nama versi baru', 'RAB HSS ' + new Date().getFullYear()).then(function (nama) {
      if (!nama) return;
      if (nama === RabExcel.model.hss.versiDasar || (RAB.hss.versi || []).some(function (v) { return v.versi === nama; })) { toast('Nama versi ' + nama + ' sudah ada.'); return; }
      return Sync.api('hssSimpanVersi', { versi: nama, sumber: 'salinan ' + (dasar.bawaan ? RabExcel.model.hss.versiDasar : dasar.versi), item: itemDariHarga(dasar.harga), aktifkan: false })
        .then(function (d) { return setelahServer(d, 'Versi ' + nama + ' dibuat. Pilih "Pakai untuk program ' + tahunDipilih() + '" bila sudah siap.'); });
    }).catch(function (e) { toast('Gagal membuat versi: ' + e.message); });
  }
  function aktifkanVersi(v, th) {
    th = th || tahunDipilih();
    tanya('Pakai ' + (v || RabExcel.model.hss.versiDasar + ' (bawaan)') + ' untuk RAB program ' + th + '?\n\nBiaya semua lokasi program ' + th + ' dihitung ulang. Program lain dan RAB yang sudah diunduh tidak berubah.', 'Ya, pakai').then(function (ok) {
      if (!ok) { tabelProgram(); return; }
      return Sync.api('hssAktifkan', { versi: v, tahun: th }).then(function (d) { return setelahServer(d, 'Harga program ' + th + ': ' + (v || RabExcel.model.hss.versiDasar), v); });
    }).catch(function (e) { toast('Gagal: ' + e.message); });
  }
  function hapusVersi(v) {
    tanya('Hapus versi harga ' + v + '? Data harganya hilang dari server dan tidak bisa dikembalikan.', 'Hapus').then(function (ok) {
      if (!ok) return;
      return Sync.api('hssHapusVersi', { versi: v }).then(function (d) { d.dimuat = d.aktif; return setelahServer(d, 'Versi ' + v + ' dihapus.'); });
    }).catch(function (e) { toast('Gagal menghapus: ' + e.message); });
  }
  function ubahItemHss(o) {
    var baru = !o, f = el('form', { class: 'form' });
    var nm = el('input', { name: 'nama', value: o ? o.nama : '', disabled: !baru, required: true, maxlength: 300 });
    var gol = el('select', { name: 'gol' }); ['MDU-KD', 'MDU', 'HDW', 'JASA'].forEach(function (g) { gol.appendChild(el('option', { value: g, text: g, selected: o && String(o.gol).toUpperCase() === g })); });
    var sat = el('input', { name: 'sat', value: o ? o.sat : '', maxlength: 30 });
    var hr = el('input', { name: 'harga', type: 'number', min: 0, step: 'any', value: o && o.harga !== null && o.harga !== undefined ? o.harga : '', inputmode: 'decimal', required: true });
    f.appendChild(el('h2', { text: baru ? 'Tambah item harga' : 'Ubah harga' }));
    f.appendChild(el('p', { class: 'kecil', text: 'Versi ' + RAB.lihat.versi + '. ' + (baru ? 'Nama harus sama persis dengan nama item di blok RAB.' : (o.dasar !== null && o.dasar !== undefined ? 'Harga bawaan template: ' + fmtHarga(o.dasar) : '')) }));
    [['Material + size', nm], ['Golongan', gol], ['Satuan', sat], ['Harga (Rp)', hr]].forEach(function (x) { f.appendChild(el('label', {}, [x[0], x[1]])); });
    f.appendChild(el('div', { class: 'aksi-bawah' }, [el('button', { class: 'btn', type: 'submit', text: 'Simpan' }), el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: tutupSheet })]));
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var it = { nama: nm.value.trim(), gol: gol.value, sat: sat.value.trim(), harga: Number(hr.value), ket: o ? o.ket || '' : '' };
      if (!it.nama || !(it.harga >= 0)) { toast('Nama dan harga wajib diisi.'); return; }
      Sync.api('hssUbahItem', { versi: RAB.lihat.versi, item: it }).then(function () {
        tutupSheet();
        var v = RAB.lihat.versi;
        return Sync.api('hssAmbil', { versi: v }).then(function (d) { return setelahServer(d, 'Harga ' + it.nama + ' disimpan.'); });
      }).catch(function (er) { toast('Gagal menyimpan: ' + er.message); });
    });
    bukaSheet(f);
  }
  function eksporHss() {
    var H = RAB.lihat.harga, v = RAB.lihat.bawaan ? RabExcel.model.hss.versiDasar : RAB.lihat.versi;
    var sel = function (s) { s = String(s === null || s === undefined ? '' : s); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var baris = [['MATERIAL + SIZE', 'GOL', 'SAT', 'RAB SKK 2021', v, 'KETERANGAN'].join(';')];
    H.baris.filter(function (o) { return o.gol; }).forEach(function (o) { baris.push([o.nama, o.gol, o.sat, o.skk2021 === null || o.skk2021 === undefined ? '' : String(o.skk2021).replace('.', ','), o.harga === null || o.harga === undefined ? '' : String(o.harga).replace('.', ','), o.ket].map(sel).join(';')); });
    unduh('Harga Satuan ' + v.replace(/[^\p{L}\p{N} ._-]+/gu, ' ') + '.csv', new Blob(['\ufeff' + baris.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  }
  /* impor HSS baru: baca sheet HARGA SATUAN dari Excel, pilih kolom harga, tampilkan perbedaan, simpan sebagai versi */
  $('fImporHss').addEventListener('change', function () {
    var file = this.files && this.files[0]; if (!file) return;
    if (file.size > 40 * 1024 * 1024) { toast('Berkas terlalu besar (maks. 40 MB).'); return; }
    toast('Membaca ' + file.name + '...');
    file.arrayBuffer().then(function (buf) { return RabExcel.bacaHssExcel(buf); }).then(function (hasil) {
      if (!hasil.baris.length) throw new Error('tidak ada item harga yang terbaca di sheet ' + hasil.lembar + '.');
      if (!hasil.kolomHarga.length) throw new Error('kolom harga tidak ditemukan.');
      var pilih = hasil.kolomHarga.length === 1 ? Promise.resolve(hasil.kolomHarga[0].kol)
        : pilihan('Sheet ' + hasil.lembar + ' punya beberapa kolom harga. Kolom mana yang menjadi HSS baru?', hasil.kolomHarga.slice().reverse().map(function (k) { return [k.kol, k.judul + ' (kolom ' + k.kol + ')']; }));
      return pilih.then(function (kol) {
        if (!kol) return;
        var judul = (hasil.kolomHarga.filter(function (k) { return k.kol === kol; })[0] || {}).judul || '';
        var item = hasil.baris.filter(function (b) { return kol in b.harga; }).map(function (b) { return { nama: b.nama, gol: b.gol === 'MDU' ? 'MDU' : b.gol, sat: b.sat, harga: b.harga[kol], ket: b.ket }; });
        var acuan = hargaAktif(), beda = RabExcel.bandingkan(acuan, item);
        return tinjauImpor(file.name, hasil.lembar, judul, item, beda, acuan.versi);
      });
    }).catch(function (e) { toast('Impor gagal: ' + e.message); });
  });
  function tinjauImpor(berkas, lembar, judul, item, beda, acuan) {
    var w = el('div', { class: 'form' });
    w.appendChild(el('h2', { text: 'Tinjau HSS baru' }));
    w.appendChild(el('p', { class: 'kecil', text: berkas + ' · sheet ' + lembar + ' · kolom ' + judul + ' · ' + fmt(item.length, 0) + ' item. Dibandingkan dengan harga yang sekarang dipakai (' + acuan + ').' }));
    var rk = el('div', { class: 'ringkas ringkas-impor' });
    [['Naik', beda.naik.length], ['Turun', beda.turun.length], ['Item baru', beda.baru.length], ['Tetap', beda.tetap]].forEach(function (x) { rk.appendChild(el('div', { class: 'stat' }, [el('span', { text: x[0] }), el('b', { text: fmt(x[1], 0) })])); });
    w.appendChild(rk);
    function contoh(judulDaftar, daftar, fn) {
      if (!daftar.length) return;
      var ul = el('ul', { class: 'daftar-beda' });
      daftar.slice(0, 8).forEach(function (o) { ul.appendChild(el('li', { text: fn(o) })); });
      if (daftar.length > 8) ul.appendChild(el('li', { class: 'kecil', text: 'dan ' + (daftar.length - 8) + ' lainnya' }));
      w.appendChild(el('h3', { text: judulDaftar })); w.appendChild(ul);
    }
    var pct = function (o) { return o.lama ? ' (' + (o.baru > o.lama ? '+' : '') + fmt((o.baru - o.lama) / o.lama * 100, 1) + '%)' : ''; };
    contoh('Harga naik', beda.naik.slice().sort(function (a, b) { return (b.baru - b.lama) / (b.lama || 1) - (a.baru - a.lama) / (a.lama || 1); }), function (o) { return o.nama + ': ' + fmtHarga(o.lama) + ' → ' + fmtHarga(o.baru) + pct(o); });
    contoh('Harga turun', beda.turun, function (o) { return o.nama + ': ' + fmtHarga(o.lama) + ' → ' + fmtHarga(o.baru) + pct(o); });
    contoh('Item baru', beda.baru, function (o) { return o.nama + ' (' + o.gol + '): ' + fmtHarga(o.harga); });
    if (beda.hilang.length) w.appendChild(el('p', { class: 'kecil', text: fmt(beda.hilang.length, 0) + ' item bawaan tidak ada di berkas ini dan tetap memakai harga bawaan template.' }));
    var nama = el('input', { value: 'RAB ' + (judul && !/RAB/i.test(judul) ? judul : (judul || 'HSS ' + new Date().getFullYear())).replace(/^RAB\s+RAB/i, 'RAB'), maxlength: 60, required: true });
    if (/^RAB/i.test(judul)) nama.value = judul;
    var aktif = el('input', { type: 'checkbox', checked: true });
    w.appendChild(el('label', {}, ['Nama versi', nama]));
    w.appendChild(el('label', { class: 'cek' }, [aktif, 'Langsung pakai untuk RAB program ' + tahunDipilih()]));
    var bSimpan = el('button', { class: 'btn', type: 'button', text: 'Simpan versi', onclick: function () {
      var v = nama.value.trim();
      if (!v) { toast('Isi nama versi.'); return; }
      if (v === RabExcel.model.hss.versiDasar) { toast('Nama itu dipakai harga bawaan. Pakai nama lain.'); return; }
      var ganti = (RAB.hss.versi || []).some(function (x) { return x.versi === v; });
      (ganti ? tanya('Versi ' + v + ' sudah ada. Ganti seluruh isinya dengan berkas ini?', 'Ganti') : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        bSimpan.disabled = true; bSimpan.textContent = 'Menyimpan...';
        return Sync.api('hssSimpanVersi', { versi: v, sumber: berkas + ' / ' + lembar + ' / ' + judul, item: item, aktifkan: aktif.checked, tahun: tahunDipilih() }).then(function (d) {
          tutupSheet(); return setelahServer(d, 'Versi ' + v + ' disimpan (' + fmt(item.length, 0) + ' item)' + (aktif.checked ? ' dan dipakai untuk RAB.' : '.'));
        });
      }).catch(function (e) { bSimpan.disabled = false; bSimpan.textContent = 'Simpan versi'; toast('Gagal menyimpan: ' + e.message); });
    } });
    w.appendChild(el('div', { class: 'aksi-bawah' }, [bSimpan, el('button', { class: 'btn sek', type: 'button', text: 'Batal', onclick: tutupSheet })]));
    bukaSheet(w, true);
  }

  /* ---------- mulai ---------- */
  function mulai() {
    DB.buka().then(function () {
      if (DB.pakaiMemori()) toast('Penyimpanan perangkat tidak tersedia di tampilan ini; data hilang bila halaman ditutup.');
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      return muatCacheRab().catch(function () {}).then(Sync.muatSesi);
    }).then(function (s) {
      tampilStatus(Sync.status());
      if (s) { beranda(); Sync.kirim(); if (!s.demo) tawarkanDataUji(); } else halamanLogin();
    });
  }
  mulai();
})();
