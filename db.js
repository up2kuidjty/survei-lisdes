/*
 * db.js — penyimpanan di perangkat (IndexedDB), dengan cadangan memori bila IndexedDB tidak tersedia.
 * Toko: docs (satu dokumen per lokasi: lokasi + tiang + gawang), foto (blob), meta (sesi, antrean, setelan).
 */
var DB = (function () {
  'use strict';
  var NAMA = 'survei-lisdes', VERSI = 1, db = null, mem = { docs: {}, foto: {}, meta: {} };

  function buka() {
    return new Promise(function (ok) {
      try {
        if (!window.indexedDB) return ok(null);
        var r = indexedDB.open(NAMA, VERSI);
        r.onupgradeneeded = function () {
          var d = r.result;
          ['docs', 'foto', 'meta'].forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); });
        };
        r.onsuccess = function () { db = r.result; ok(db); };
        r.onerror = function () { ok(null); };
      } catch (e) { ok(null); }
    });
  }
  function tx(store, mode, fn) {
    if (!db) return Promise.resolve(fn(null, store));
    return new Promise(function (ok, gagal) {
      var t = db.transaction(store, mode), s = t.objectStore(store), hasil;
      var req = fn(s);
      if (req) req.onsuccess = function () { hasil = req.result; };
      t.oncomplete = function () { ok(hasil); };
      t.onerror = function () { gagal(t.error); };
    });
  }
  function get(store, key) {
    if (!db) return Promise.resolve(clone(mem[store][key]));
    return tx(store, 'readonly', function (s) { return s.get(key); });
  }
  function put(store, key, val) {
    if (!db) { mem[store][key] = clone(val); return Promise.resolve(); }
    return tx(store, 'readwrite', function (s) { return s.put(val, key); });
  }
  function del(store, key) {
    if (!db) { delete mem[store][key]; return Promise.resolve(); }
    return tx(store, 'readwrite', function (s) { return s.delete(key); });
  }
  function all(store) {
    if (!db) return Promise.resolve(Object.keys(mem[store]).map(function (k) { return clone(mem[store][k]); }));
    return tx(store, 'readonly', function (s) { return s.getAll(); });
  }
  /* hapus semua isi toko yang memenuhi syarat (dipakai saat lokasi dihapus: foto-fotonya ikut dibuang) */
  function hapusJika(store, syarat) {
    if (!db) { var n = 0; Object.keys(mem[store]).forEach(function (k) { if (syarat(mem[store][k], k)) { delete mem[store][k]; n++; } }); return Promise.resolve(n); }
    return new Promise(function (ok, gagal) {
      var t = db.transaction(store, 'readwrite'), s = t.objectStore(store), n = 0, c = s.openCursor();
      c.onsuccess = function () { var cur = c.result; if (!cur) return; if (syarat(cur.value, cur.key)) { cur.delete(); n++; } cur.continue(); };
      t.oncomplete = function () { ok(n); }; t.onerror = function () { gagal(t.error); };
    });
  }
  /* cari isi yang memenuhi syarat lewat kursor, paling banyak 'batas' butir: [{ k, v }] (tidak memuat seluruh toko ke memori) */
  function cari(store, syarat, batas) {
    batas = batas || 1e9;
    if (!db) { var o = []; Object.keys(mem[store]).some(function (k) { if (syarat(mem[store][k], k)) o.push({ k: k, v: mem[store][k] }); return o.length >= batas; }); return Promise.resolve(o); }
    return new Promise(function (ok, gagal) {
      var t = db.transaction(store, 'readonly'), c = t.objectStore(store).openCursor(), o = [];
      c.onsuccess = function () { var cur = c.result; if (!cur || o.length >= batas) return; if (syarat(cur.value, cur.key)) o.push({ k: cur.key, v: cur.value }); cur.continue(); };
      t.oncomplete = function () { ok(o); }; t.onerror = function () { gagal(t.error); };
    });
  }
  function clone(v) { return v === undefined ? undefined : (v instanceof Blob ? v : JSON.parse(JSON.stringify(v))); }

  return { buka: buka, get: get, put: put, del: del, all: all, hapusJika: hapusJika, cari: cari, pakaiMemori: function () { return !db; } };
})();
