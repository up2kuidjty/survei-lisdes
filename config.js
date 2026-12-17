/*
 * Konfigurasi PWA. Isi setelah API Apps Script di-deploy (lihat README.md).
 * Bila API_URL kosong, aplikasi hanya berjalan dalam mode demo (data di perangkat saja).
 */
var CONFIG = {
  APP_NAME: 'Survei Lisdes UP2K Jateng',
  API_URL: 'https://script.google.com/macros/s/AKfycbxaUH93rO6I9e75Nf213DAzl81OcS3-cpIJc-8CaQ2DvdyfbZ-xqDkogRSqKiMJR8e5/exec',            // contoh: 'https://script.google.com/macros/s/AKfy.../exec'
  GOOGLE_CLIENT_ID: '946156916680-or5gnuf4cl7i8ktm14qsv6kfsgbdegi3.apps.googleusercontent.com',   // contoh: '1234567890-abc.apps.googleusercontent.com'
  PETA_AWAL: [-7.39, 109.36], // titik awal peta bila belum ada tiang
  BARIS_KOLOM_REKAP: 17,
  // kop laporan hasil survei (opsional; bila dihapus, dipakai tiga baris pertama ini)
  KOP: {
    baris1: 'PT PLN (PERSERO)',
    baris2: 'UNIT PELAKSANA PROYEK KETENAGALISTRIKAN',
    baris3: 'UP2K PROVINSI JAWA TENGAH',
    alamat: '',   // contoh: 'Jl. ... No. ..., Semarang 50xxx'
    kontak: ''    // contoh: 'Telp. (024) ... · email@pln.co.id'
  }
};
