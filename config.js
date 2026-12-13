/*
 * Konfigurasi PWA. Isi setelah API Apps Script di-deploy (lihat README.md).
 * Bila API_URL kosong, aplikasi hanya berjalan dalam mode demo (data di perangkat saja).
 */
var CONFIG = {
  APP_NAME: 'Survei Lisdes UP2K Jateng',
  API_URL: '',            // contoh: 'https://script.google.com/macros/s/AKfy.../exec'
  GOOGLE_CLIENT_ID: '',   // contoh: '1234567890-abc.apps.googleusercontent.com'
  PETA_AWAL: [-7.39, 109.36], // titik awal peta bila belum ada tiang
  BARIS_KOLOM_REKAP: 17
};
