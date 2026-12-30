/*
 * sync.js — login Google, panggilan API Apps Script, antrean kirim saat sinyal kembali.
 * Antrean disimpan di meta 'antrean': daftar id lokasi yang berubah, dan meta 'antreanFoto'.
 * Server menerima seluruh isi lokasi (idempoten), jadi kirim ulang tidak menggandakan data.
 */
var Sync = (function () {
  'use strict';
  var sesi = null, sedang = false, pendengar = [];

  // versi final: mode demo hanya ada di localhost untuk pengembangan
  function modeDemo() { return !!CONFIG.MODE_PENGEMBANG && (!CONFIG.API_URL || !!(sesi && sesi.demo)); }
  function onStatus(fn) { pendengar.push(fn); }
  function kabar(s) { pendengar.forEach(function (fn) { try { fn(s); } catch (e) {} }); }

  // sinyal lemah: permintaan yang menggantung dihentikan supaya aplikasi tidak menunggu selamanya
  var BATAS_WAKTU = { unggahFoto: 90000, simpanLokasi: 45000 };
  /* kompresi gzip (v1.7): kiriman besar dikompres bila browser mendukung dan server sudah menyatakan siap (pengaturan.kompres);
     balasan besar diminta terkompresi. Hemat data dan waktu di sinyal lemah. */
  var BISA_GZ = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined';
  var serverGz = false;
  try { serverGz = localStorage.getItem('lisdes_server_gz') === '1'; } catch (e) { /* abaikan */ }
  function keB64(u8) { var s = '', k = 0x8000; for (var i = 0; i < u8.length; i += k) s += String.fromCharCode.apply(null, u8.subarray(i, i + k)); return btoa(s); }
  function dariB64(b64) { var bin = atob(b64), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; }
  function gzip(teks) { return new Response(new Blob([teks]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer().then(function (b) { return keB64(new Uint8Array(b)); }); }
  function gunzip(b64) { return new Response(new Blob([dariB64(b64)]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  function susunBadan(action, payload) {
    var dasar = { action: action, token: sesi && sesi.token };
    if (BISA_GZ) dasar.terimaGz = 1;
    var isi = JSON.stringify(payload || {});
    if (!BISA_GZ || !serverGz || isi.length < 2048) { dasar.payload = payload || {}; return Promise.resolve(JSON.stringify(dasar)); }
    return gzip(isi).then(function (gz) { dasar.gz = gz; return JSON.stringify(dasar); }, function () { dasar.payload = payload || {}; return JSON.stringify(dasar); });
  }
  function api(action, payload) {
    if (!CONFIG.API_URL) return Promise.reject(new Error('API belum diatur'));
    if (!navigator.onLine) return Promise.reject(new Error('Tidak ada sinyal'));
    var ab = typeof AbortController !== 'undefined' ? new AbortController() : null, tm;
    return susunBadan(action, payload).then(function (badan) {
      tm = setTimeout(function () { if (ab) ab.abort(); }, BATAS_WAKTU[action] || 25000);
      return fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // permintaan sederhana: tanpa preflight CORS
        body: badan, redirect: 'follow', signal: ab ? ab.signal : undefined
      }).then(function (r) { return r.json(); }).then(function (j) { return j && j.gz ? gunzip(j.gz).then(JSON.parse) : j; });
    }).then(function (j) {
      clearTimeout(tm);
      if (!j.ok) {
        var e = new Error((j.error && j.error.message) || 'Permintaan ditolak');
        e.code = j.error && j.error.code;
        if (e.code === 'SESI' && sesi && !sesi.demo) { sesi.kedaluwarsa = true; DB.put('meta', 'sesi', sesi); }
        throw e;
      }
      if (action === 'pengaturan' && j.data) { serverGz = !!j.data.kompres; try { localStorage.setItem('lisdes_server_gz', serverGz ? '1' : '0'); } catch (e2) { /* abaikan */ } }
      return j.data;
    }, function (e) {
      clearTimeout(tm);
      var ej = new Error(e && e.name === 'AbortError' ? 'Sinyal terlalu lemah (waktu habis). Data tetap aman di perangkat.' : 'Tidak bisa menghubungi server. Data tetap aman di perangkat.');
      ej.jaringan = true; throw ej;
    });
  }

  function muatSesi() {
    return DB.get('meta', 'sesi').then(function (s) {
      // sesi yang habis masa berlakunya tetap dipakai untuk bekerja tanpa sinyal; kirim data menunggu login ulang
      // sesi mode demo lama (dari uji coba) tidak berlaku di situs publik: hapus, wajib login Google
      if (s && s.demo && !CONFIG.MODE_PENGEMBANG) { sesi = null; return DB.del('meta', 'sesi').then(function () { return null; }); }
      if (s && s.exp && s.exp < Date.now() && !s.demo) s.kedaluwarsa = true;
      sesi = s || null; return sesi;
    });
  }
  function simpanSesi(s) { sesi = s; return DB.put('meta', 'sesi', s); }
  function keluar() { sesi = null; return DB.del('meta', 'sesi'); }

  function loginDemo() {
    if (!CONFIG.MODE_PENGEMBANG) return Promise.reject(new Error('Mode demo tidak tersedia.'));
    return simpanSesi({ demo: true, email: 'demo@perangkat', nama: 'Mode demo', peran: 'ADMIN', exp: 0 });
  }
  function loginGoogle(idToken) {
    return api('login', { idToken: idToken }).then(function (d) {
      return simpanSesi({ token: d.token, email: d.email, nama: d.nama, peran: d.peran, exp: d.exp });
    });
  }
  function pasangTombolGoogle(el, sukses, gagal) {
    if (!CONFIG.GOOGLE_CLIENT_ID || !CONFIG.API_URL) { el.textContent = ''; return; }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = function () {
      google.accounts.id.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: function (r) { loginGoogle(r.credential).then(sukses).catch(gagal); }
      });
      google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'id' });
    };
    s.onerror = function () { el.textContent = 'Tidak bisa memuat login Google. Periksa sinyal.'; };
    document.head.appendChild(s);
  }

  /* ---------- antrean ---------- */
  function antre(lokasiId, segera) {
    return DB.get('meta', 'antrean').then(function (q) {
      q = q || [];
      if (q.indexOf(lokasiId) < 0) q.push(lokasiId);
      return DB.put('meta', 'antrean', q);
    }).then(hitungAntrean).then(function () { kabar(status()); jadwalkan(segera ? 1500 : JEDA_UBAH); });
  }
  function antreFoto(fotoId) {
    return DB.get('meta', 'antreanFoto').then(function (q) {
      q = q || []; if (q.indexOf(fotoId) < 0) q.push(fotoId);
      return DB.put('meta', 'antreanFoto', q);
    });
  }
  var _jml = 0, _err = '';
  function status() {
    return { demo: modeDemo(), online: navigator.onLine, menunggu: _jml, sedang: sedang, error: _err, kedaluwarsa: !!(sesi && sesi.kedaluwarsa),
      terakhir: terakhir, berikut: jadwalAt, gagalKe: gagalKe };
  }
  function hitungAntrean() {
    return Promise.all([DB.get('meta', 'antrean'), DB.get('meta', 'antreanFoto')]).then(function (r) {
      _jml = (r[0] || []).length + (r[1] || []).length; return _jml;
    });
  }
  /* Jadwal kirim (v1.7): perubahan dikumpulkan dulu supaya tidak setiap ketukan mengirim seluruh lokasi lewat sinyal lemah.
     - perubahan biasa: dikirim paling cepat JEDA_UBAH setelah perubahan pertama yang belum terkirim;
     - keluar dari lokasi, aplikasi ditutup/diganti, tandai survei selesai, sinyal kembali: segera;
     - gagal: dicoba lagi otomatis dengan jeda bertambah (30 dtk, 1, 2, 5 menit) selama antrean belum kosong. */
  var JEDA_UBAH = 20000, JEDA_ULANG = [30000, 60000, 120000, 300000];
  var tmr = null, jadwalAt = 0, gagalKe = 0, terakhir = 0;
  function jadwalkan(ms) {
    if (ms === undefined) ms = 1500;
    var at = Date.now() + ms;
    if (tmr && jadwalAt <= at) return; // sudah ada jadwal lebih awal
    clearTimeout(tmr); jadwalAt = at;
    tmr = setTimeout(function () { tmr = null; jadwalAt = 0; kirim(); }, ms);
  }
  function kirimSegera() { jadwalkan(0); }

  function kirim() {
    if (modeDemo() || sedang || !navigator.onLine || !sesi || sesi.kedaluwarsa) return hitungAntrean().then(function () { kabar(status()); });
    sedang = true; _err = ''; kabar(status());
    return DB.get('meta', 'antrean').then(function (q) {
      q = q || [];
      return q.reduce(function (p, id) {
        return p.then(function () {
          return DB.get('docs', id).then(function (doc) {
            if (!doc) return;
            var kirimDoc = { lokasi: doc.lokasi, tiang: doc.tiang, gawang: doc.gawang, rumah: doc.rumah || [] };
            return api('simpanLokasi', kirimDoc).catch(function (e) {
              // lokasi sudah dihapus di server: buang salinan perangkat dan lanjutkan antrean berikutnya
              if (e && e.code === 'DIHAPUS') return { _dihapus: true };
              // lokasi arsip tahun program lalu: server menolak perubahan; salinan perangkat diganti salinan server saat dibuka lagi
              if (e && e.code === 'ARSIP') { _err = e.message; return { _arsip: true }; }
              // ditolak karena aturan (bukan sinyal): lewati lokasi ini agar antrean lokasi lain tetap terkirim
              if (e && ['TERKUNCI', 'AKSES', 'VALIDASI'].indexOf(e.code) >= 0) { _err = (doc.lokasi.dusun || doc.lokasi.nama || id) + ': ' + e.message; return { _tolak: true }; }
              throw e;
            }).then(function (hasil) {
              if (hasil && hasil._dihapus) return pub.padaLokasiDihapus ? pub.padaLokasiDihapus(id) : null;
              if (hasil && hasil._tolak) return DB.get('meta', 'antrean').then(function (q2) { return DB.put('meta', 'antrean', (q2 || []).filter(function (x) { return x !== id; })); });
              if (hasil && hasil._arsip) return DB.del('docs', id).then(function () { return DB.get('meta', 'antrean'); }).then(function (q2) { return DB.put('meta', 'antrean', (q2 || []).filter(function (x) { return x !== id; })); });
              // jangan tulis ulang salinan lama: gabungkan hasil server ke data perangkat yang terbaru
              var lanjut = hasil.doc && pub.padaDocServer ? pub.padaDocServer(id, hasil.doc, true) : DB.get('docs', id).then(function (d) {
                if (!d) return; d.lokasi.server_rev = hasil.rev; d.lokasi.disinkron_at = Date.now(); return DB.put('docs', id, d);
              });
              return lanjut.then(function () {
                return DB.get('meta', 'antrean').then(function (q2) {
                  return DB.put('meta', 'antrean', (q2 || []).filter(function (x) { return x !== id; }));
                });
              });
            });
          });
        });
      }, Promise.resolve());
    }).then(function () { return kirimFoto(); })
      .then(function () { if (!_err) { terakhir = Date.now(); gagalKe = 0; } })
      .catch(function (e) { _err = e.message; })
      .then(function () { sedang = false; return hitungAntrean(); })
      .then(function () {
        if (_jml > 0) {
          // masih ada antrean: perubahan baru selama mengirim, atau gagal (ulang bertahap)
          if (_err) { jadwalkan(JEDA_ULANG[Math.min(gagalKe, JEDA_ULANG.length - 1)]); gagalKe++; }
          else jadwalkan(JEDA_UBAH);
        }
        kabar(status());
        return rapikanFotoTerkirim();
      });
  }

  function blobKeBase64(b) {
    return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(b); });
  }
  /* Antrean foto (v1.7): foto yang gagal karena isinya (bukan karena sinyal) dilewati dan dicoba lagi belakangan,
     jadi satu foto bermasalah tidak menahan foto lain. Gagal karena sinyal: berhenti, dicoba lagi sesuai jadwal. */
  function kirimFoto() {
    return DB.get('meta', 'antreanFoto').then(function (q) {
      q = q || [];
      var adaGagal = '';
      return q.reduce(function (p, fid) {
        return p.then(function () {
          return DB.get('foto', fid).then(function (f) {
            if (!f || !f.blob) return buangDariAntreanFoto(fid);
            return blobKeBase64(f.blob).then(function (b64) {
              return api('unggahFoto', { id: fid, tiang_id: f.tiang_id || '', rumah_id: f.rumah_id || '', jenis: f.jenis || '', lokasi_id: f.lokasi_id, mime: f.blob.type, data: b64, meta: f.meta || {} })
                .catch(function (e) {
                  if (e && e.code === 'DIHAPUS') return { _dihapus: true };
                  if (e && (e.jaringan || e.code === 'SESI' || e.code === 'SIBUK')) throw e; // sinyal/sesi/server sibuk: hentikan putaran ini
                  return { _gagal: (e && e.message) || 'gagal' };
                });
            }).then(function (r) {
              if (r && r._dihapus) return DB.del('foto', fid).then(function () { return buangDariAntreanFoto(fid); });
              if (r && r._gagal) {
                // tandai dan pindahkan ke belakang antrean; foto berikutnya tetap dikirim
                f.gagal = (f.gagal || 0) + 1; f.galat = r._gagal;
                // sudah 3 kali ditolak server: berhenti mencoba otomatis (hemat kuota data); bisa dikirim ulang dari beranda
                if (f.gagal >= 3) return DB.put('foto', fid, f).then(function () { return buangDariAntreanFoto(fid); });
                adaGagal = 'Ada foto yang belum bisa dikirim: ' + r._gagal;
                return DB.put('foto', fid, f).then(function () {
                  return DB.get('meta', 'antreanFoto').then(function (q2) { q2 = (q2 || []).filter(function (x) { return x !== fid; }); q2.push(fid); return DB.put('meta', 'antreanFoto', q2); });
                });
              }
              f.drive_id = r.drive_id; f.url = r.url; delete f.gagal; delete f.galat;
              // sudah aman di Drive: simpan versi kecil saja di perangkat supaya memori HP tidak penuh
              return perkecilFoto(f.blob).then(function (kecil) {
                if (kecil) { f.blob = kecil; f.kecil = true; }
                return DB.put('foto', fid, f);
              }).then(function () { return buangDariAntreanFoto(fid); });
            });
          });
        });
      }, Promise.resolve()).then(function () { if (adaGagal) _err = adaGagal; });
    });
  }
  /* foto yang berhenti dicoba (ditolak 3 kali): masukkan lagi ke antrean atas permintaan petugas */
  function kirimUlangFotoGagal() {
    return DB.cari('foto', function (f) { return f && f.gagal && !f.drive_id; }).then(function (daftar) {
      return Promise.all(daftar.map(function (x) { x.v.gagal = 0; return DB.put('foto', x.k, x.v).then(function () { return antreFoto(x.k); }); })).then(function () { kirimSegera(); return daftar.length; });
    });
  }
  function buangDariAntreanFoto(fid) {
    return DB.get('meta', 'antreanFoto').then(function (q2) { return DB.put('meta', 'antreanFoto', (q2 || []).filter(function (x) { return x !== fid; })); });
  }
  /* perkecil foto ke sisi terpanjang 640 px (cukup untuk laporan dan pratinjau; foto asli ada di Drive) */
  var SISI_KECIL = 640;
  function perkecilFoto(blob) {
    if (!blob || typeof document === 'undefined' || blob.size < 120 * 1024) return Promise.resolve(null);
    return new Promise(function (ok) {
      var img = new Image(), url = URL.createObjectURL(blob);
      img.onload = function () {
        var sk = Math.min(1, SISI_KECIL / Math.max(img.width, img.height));
        if (sk >= 1) { URL.revokeObjectURL(url); return ok(null); }
        var c = document.createElement('canvas'); c.width = Math.round(img.width * sk); c.height = Math.round(img.height * sk);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        c.toBlob(function (b) { ok(b && b.size < blob.size ? b : null); }, 'image/jpeg', 0.75);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ok(null); };
      img.src = url;
    });
  }
  /* foto lama (sebelum v1.7) yang sudah di Drive tetapi masih ukuran penuh di perangkat: diperkecil sedikit demi sedikit */
  var rapikanJalan = false;
  function rapikanFotoTerkirim() {
    if (rapikanJalan || !DB.cari) return Promise.resolve(0);
    rapikanJalan = true; var n = 0;
    return DB.cari('foto', function (f) { return f && f.drive_id && !f.kecil && f.blob && f.blob.size > 120 * 1024; }, 15).then(function (calon) {
      return calon.reduce(function (p, x) {
        var f = x.v;
        return p.then(function () { return perkecilFoto(f.blob).then(function (k) { f.kecil = true; if (k) { f.blob = k; n++; } return DB.put('foto', x.k, f); }); });
      }, Promise.resolve());
    }).catch(function () {}).then(function () { rapikanJalan = false; return n; });
  }
  /* pemakaian ruang penyimpanan aplikasi di perangkat */
  function ruang() {
    if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.estimate) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (e) { return { pakai: e.usage || 0, kuota: e.quota || 0 }; }).catch(function () { return null; });
  }

  function ambilDaftar() { return modeDemo() ? Promise.resolve(null) : api('daftarLokasi', {}); }
  function ambilLokasi(id, rev) { return api('ambilLokasi', rev ? { id: id, rev: rev } : { id: id }); }

  window.addEventListener('online', function () { gagalKe = 0; kabar(status()); jadwalkan(1500); });
  window.addEventListener('offline', function () { kabar(status()); });

  var pub = {
    api: api, muatSesi: muatSesi, keluar: keluar, loginDemo: loginDemo, pasangTombolGoogle: pasangTombolGoogle,
    sesi: function () { return sesi; }, modeDemo: modeDemo, antre: antre, antreFoto: antreFoto, kirim: kirim, kirimSegera: kirimSegera,
    perkecilFoto: perkecilFoto, ruang: ruang, kirimUlangFotoGagal: kirimUlangFotoGagal,
    status: status, hitungAntrean: hitungAntrean, onStatus: onStatus, ambilDaftar: ambilDaftar, ambilLokasi: ambilLokasi,
    padaDocServer: null, padaLokasiDihapus: null
  };
  return pub;
})();
