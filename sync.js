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
  function api(action, payload) {
    if (!CONFIG.API_URL) return Promise.reject(new Error('API belum diatur'));
    if (!navigator.onLine) return Promise.reject(new Error('Tidak ada sinyal'));
    var ab = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var tm = setTimeout(function () { if (ab) ab.abort(); }, BATAS_WAKTU[action] || 25000);
    return fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // permintaan sederhana: tanpa preflight CORS
      body: JSON.stringify({ action: action, token: sesi && sesi.token, payload: payload || {} }),
      redirect: 'follow', signal: ab ? ab.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(tm);
      if (!j.ok) {
        var e = new Error((j.error && j.error.message) || 'Permintaan ditolak');
        e.code = j.error && j.error.code;
        if (e.code === 'SESI' && sesi && !sesi.demo) { sesi.kedaluwarsa = true; DB.put('meta', 'sesi', sesi); }
        throw e;
      }
      return j.data;
    }, function (e) {
      clearTimeout(tm);
      throw new Error(e && e.name === 'AbortError' ? 'Sinyal terlalu lemah (waktu habis). Data tetap aman di perangkat.' : 'Tidak bisa menghubungi server. Data tetap aman di perangkat.');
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
  function antre(lokasiId) {
    return DB.get('meta', 'antrean').then(function (q) {
      q = q || [];
      if (q.indexOf(lokasiId) < 0) q.push(lokasiId);
      return DB.put('meta', 'antrean', q);
    }).then(function () { kabar(status()); jadwalkan(); });
  }
  function antreFoto(fotoId) {
    return DB.get('meta', 'antreanFoto').then(function (q) {
      q = q || []; if (q.indexOf(fotoId) < 0) q.push(fotoId);
      return DB.put('meta', 'antreanFoto', q);
    });
  }
  var _jml = 0, _err = '';
  function status() {
    return { demo: modeDemo(), online: navigator.onLine, menunggu: _jml, sedang: sedang, error: _err, kedaluwarsa: !!(sesi && sesi.kedaluwarsa) };
  }
  function hitungAntrean() {
    return Promise.all([DB.get('meta', 'antrean'), DB.get('meta', 'antreanFoto')]).then(function (r) {
      _jml = (r[0] || []).length + (r[1] || []).length; return _jml;
    });
  }
  var tmr = null;
  function jadwalkan() { clearTimeout(tmr); tmr = setTimeout(kirim, 1500); }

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
              throw e;
            }).then(function (hasil) {
              if (hasil && hasil._dihapus) return pub.padaLokasiDihapus ? pub.padaLokasiDihapus(id) : null;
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
      .catch(function (e) { _err = e.message; })
      .then(function () { sedang = false; return hitungAntrean(); })
      .then(function () { kabar(status()); });
  }

  function blobKeBase64(b) {
    return new Promise(function (ok) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.readAsDataURL(b); });
  }
  function kirimFoto() {
    return DB.get('meta', 'antreanFoto').then(function (q) {
      q = q || [];
      return q.reduce(function (p, fid) {
        return p.then(function () {
          return DB.get('foto', fid).then(function (f) {
            if (!f) return;
            return blobKeBase64(f.blob).then(function (b64) {
              return api('unggahFoto', { id: fid, tiang_id: f.tiang_id || '', rumah_id: f.rumah_id || '', jenis: f.jenis || '', lokasi_id: f.lokasi_id, mime: f.blob.type, data: b64, meta: f.meta || {} })
                .catch(function (e) { if (e && e.code === 'DIHAPUS') return { _dihapus: true }; throw e; });
            }).then(function (r) {
              if (r && r._dihapus) return DB.del('foto', fid);
              f.drive_id = r.drive_id; f.url = r.url; return DB.put('foto', fid, f);
            }).then(function () {
              return DB.get('meta', 'antreanFoto').then(function (q2) {
                return DB.put('meta', 'antreanFoto', (q2 || []).filter(function (x) { return x !== fid; }));
              });
            });
          });
        });
      }, Promise.resolve());
    });
  }

  function ambilDaftar() { return modeDemo() ? Promise.resolve(null) : api('daftarLokasi', {}); }
  function ambilLokasi(id) { return api('ambilLokasi', { id: id }); }

  window.addEventListener('online', function () { kabar(status()); jadwalkan(); });
  window.addEventListener('offline', function () { kabar(status()); });

  var pub = {
    api: api, muatSesi: muatSesi, keluar: keluar, loginDemo: loginDemo, pasangTombolGoogle: pasangTombolGoogle,
    sesi: function () { return sesi; }, modeDemo: modeDemo, antre: antre, antreFoto: antreFoto, kirim: kirim,
    status: status, hitungAntrean: hitungAntrean, onStatus: onStatus, ambilDaftar: ambilDaftar, ambilLokasi: ambilLokasi,
    padaDocServer: null, padaLokasiDihapus: null
  };
  return pub;
})();
