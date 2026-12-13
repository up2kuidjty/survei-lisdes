/*
 * Konfigurasi PWA. Isi setelah API Apps Script di-deploy (lihat README.md).
 * Bila API_URL kosong, aplikasi hanya berjalan dalam mode demo (data di perangkat saja).
 */
var CONFIG = {
  APP_NAME: 'Survei Lisdes UP2K Jateng',
  API_URL: 'https://script.google.com/macros/s/AKfycbxaUH93rO6I9e75Nf213DAzl81OcS3-cpIJc-8CaQ2DvdyfbZ-xqDkogRSqKiMJR8e5/exec',            // contoh: 'https://script.googleusercontent.com/macros/echo?user_content_key=AUkAhnQ_ieb-RVAIcXChyzODZtF0y_PMCZzv2s3F8QNrnD1sm_UcZXp8Sc9W9QisB9c9LA-120n15NrmwZqD9C8awahzPWDlT5tMBUXtQcEdJ3nl_aUg3-x1iV2nUJPtKNev5zJCklu6lzT8MNz9Pi3JlzN8YmeneZUMi49MClvJVZ_e7Ur39UnoxJIZPIM4UxFuIr8lmzvA9l8QQlh5SasE7bkJ9IbG3C17Bx6Z3M33OFJ_nNTeBOXFh1BsQR2L-FGLXdirjRlRoSA-Iv5pfgGXMIqL2OxUow&lib=M11w7UPT96j_5wDiK2pjrXYaJ-zFb6PIO'
  GOOGLE_CLIENT_ID: '946156916680-or5gnuf4cl7i8ktm14qsv6kfsgbdegi3.apps.googleusercontent.com',   // contoh: '946156916680-or5gnuf4cl7i8ktm14qsv6kfsgbdegi3.apps.googleusercontent.com'
  PETA_AWAL: [-7.39, 109.36], // titik awal peta bila belum ada tiang
  BARIS_KOLOM_REKAP: 17
};
