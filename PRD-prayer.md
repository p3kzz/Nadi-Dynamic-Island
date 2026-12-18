# PRD — Nadi v0.4 (Jam Sholat & Suara Adzan)

**Status:** Draft siap implementasi  
**Target rilis:** MVP v0.4  
**Platform:** Windows 11  
**Distribusi:** NSIS installer  
**Teknologi:** Tauri 2, Rust, TypeScript, CSS, Vite

---

## 1. Ringkasan & Tujuan

Iterasi v0.4 menambahkan fitur **Jam Sholat & Adzan** ke dalam **Nadi** agar pengguna dapat memantau 5 waktu sholat wajib harian langsung dari Dynamic Island serta mendapatkan pengingat otomatis berupa **suara orang adzan** dan notifikasi Windows saat waktu sholat tiba.

Seluruh fitur baru tetap mengikuti arsitektur modular Nadi (`prayer.rs` di Rust, `src/features/prayer/prayer.ts` & `src/styles/prayer.css` di frontend).

---

## 2. Alur Utama Pengguna

1. **Launcher Hub (`#view-hub`, `340 × 162` px):**
   - Menambahkan ikon ke-4 **Sholat** (`#hub-open-prayer`) sejajar dengan **Timer**, **Musik**, dan **Tugas**.
   - Jika timer dan musik sedang idle, badge `#hub-status` dapat menampilkan nama & jam sholat berikutnya secara ringkas (mis. `Maghrib 18:05`).
2. **Halaman Jadwal Sholat (`#view-prayer`, `340 × 364` px):**
   - Mengklik ikon **Sholat** di Hub atau ikon **Sholat** (`#dock-prayer`) di bar navigasi bawah membuka halaman jadwal sholat.
   - Menampilkan kota aktif, kartu waktu sholat berikutnya beserta hitung mundur (`hh:mm:ss`), serta daftar 5 waktu wajib (`Subuh`, `Dzuhur`, `Ashar`, `Maghrib`, `Isya`).
3. **Masuk Waktu Sholat (Adzan Otomatis):**
   - Ketika jam lokal sistem tepat memasuki salah satu dari 5 waktu sholat wajib dan toggle suara adzan aktif:
     - Nadi memutar **suara orang adzan** yang dibundel offline di dalam aplikasi.
     - Mengirim notifikasi Windows (*"Waktu [Nama Sholat] telah tiba"*).
     - Memunculkan status adzan aktif beserta tombol **Hentikan Adzan**.
     - Jika island dibuka saat adzan berbunyi, pengguna langsung diarahkan ke halaman Sholat agar tombol **Hentikan Adzan** langsung terlihat.

---

## 3. Kebutuhan Fungsional

### 3.1 Jadwal Sholat & Sumber Data
- **API Jadwal:** Backend Rust mengambil jadwal harian dari **Aladhan API** (`https://api.aladhan.com/v1/timingsByCity`, parameter `method=20` untuk standar **Kemenag RI**, default negara `Indonesia`, kota `Jakarta`) melalui `ureq = "3"`.
- **Pengaturan Kota:** Pengguna dapat mengubah nama kota langsung dari kolom ringkas di halaman Sholat dan menyimpannya; pilihan kota & jadwal hari tersebut disimpan di `localStorage` agar cepat dimuat dan tetap tampil bila offline sementara.
- **5 Waktu Wajib:** Menampilkan `Subuh` (`Fajr`), `Dzuhur` (`Dhuhr`), `Ashar` (`Asr`), `Maghrib`, dan `Isya` (`Isha`), menandai waktu yang sudah lewat dan menyorot waktu berikutnya.

### 3.2 Suara Orang Adzan & Sumber Audio
- **Audio Bundled Offline:** Menyertakan file audio rekaman suara orang adzan berlisensi bebas di dalam aset aplikasi sehingga **tetap dapat berbunyi tanpa bergantung pada koneksi internet** saat waktu sholat tiba.
- **Sumber & Lisensi Audio (Wajib Tercantum Sesuai Aturan PRD):**
  - Sumber: Wikimedia Commons — `File:Beautiful adhan.ogg` (`https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg`)
  - Lisensi: **CC0 1.0 Universal (Public Domain Dedication)**
  - *(Jika saat pengunduhan file tersebut tidak dapat diakses atau terlalu besar, alternatif Public Domain dari Internet Archive `https://archive.org/details/adhan.notifications` dapat digunakan dan URL tepatnya akan diperbarui di dokumen ini serta `README.md`).*
- **Kontrol Audio:**
  - Toggle aktif/nonaktif suara adzan (tersimpan lokal, default: aktif).
  - Tombol **Tes Adzan** saat normal untuk menguji audio kapan saja.
  - Tombol **Hentikan Adzan** saat audio adzan sedang berputar.
  - Pemicu otomatis dibatasi **1 kali per waktu sholat per hari** (melacak tanggal + nama sholat) agar tidak berulang pada menit yang sama.

### 3.3 Navigasi & Compact Bar
- Penambahan `#hub-open-prayer` di Hub dan `#dock-prayer` di `#view-dock`.
- `lastView` mendukung `"prayer"` (jika island ditutup dari halaman Sholat, dibuka lagi langsung ke Sholat; kecuali jika alarm Pomodoro sedang selesai atau adzan sedang berbunyi).

---

## 4. Arsitektur Kode Modular

- **Backend Rust (`src-tauri/src/`):**
  - `prayer.rs` — Struct `PrayerTimesSnapshot`, fetch jadwal Aladhan (`method=20`) via `ureq` di `spawn_blocking`, parsing format `HH:MM`, dan unit test.
  - `lib.rs` — Menambah `mod prayer;`, ukuran jendela `"prayer"` (`356 × 380` px), dan registrasi command `get_prayer_times`.
- **Frontend (`src/`):**
  - `src/assets/adhan.ogg` (atau `.mp3`) — Aset audio adzan lokal.
  - `index.html` — Menambah `#hub-open-prayer`, `#dock-prayer`, dan `#view-prayer`.
  - `src/styles/prayer.css` — Styling khusus halaman Jadwal Sholat (diimpor lewat `src/styles.css`).
  - `src/shared/types.ts` — Menambah `"prayer"` pada `IslandView` dan tipe `PrayerTimesSnapshot`.
  - `src/features/prayer/prayer.ts` — Cache lokal, hitung mundur waktu berikutnya, deteksi masuk waktu sholat, notifikasi Windows, serta pemutaran & penghentian audio adzan.
  - `src/main.ts` — Menghubungkan `initPrayer` ke navigasi, `lastView`, `#view-dock`, dan status Hub.

---

## 5. Batasan MVP v0.4

- Fokus pada 5 waktu sholat wajib (`Subuh`, `Dzuhur`, `Ashar`, `Maghrib`, `Isya`) dengan metode Kemenag RI (`method=20`) berdasarkan kota.
- Tidak termasuk penentuan arah kiblat, kalender hijriah lengkap, pengingat sebelum adzan (iqamah/imsak), atau pilihan multi-muadzin.

---

## 6. Kriteria Penerimaan

1. Hub menampilkan 4 ikon (**Timer**, **Musik**, **Tugas**, **Sholat**) dengan rapi dan `#view-dock` memiliki tombol navigasi ke halaman Sholat.
2. Halaman Sholat menampilkan jadwal 5 waktu sholat sesuai kota yang dipilih serta hitung mundur waktu berikutnya.
3. Mengganti kota memperbarui jadwal sholat dan tersimpan lokal setelah aplikasi ditutup/dibuka ulang.
4. Tombol **Tes Adzan** memutar suara orang adzan dan dapat dihentikan lewat **Hentikan Adzan**.
5. Saat jam sistem memasuki waktu sholat (dan adzan aktif), suara orang adzan berputar sekali untuk waktu tersebut disertai notifikasi Windows, dan dapat dihentikan dari UI.
6. Sumber & lisensi audio adzan tercatat jelas di `PRD-prayer.md` dan `README.md`.
7. `npm run build`, `cargo fmt --check`, `cargo test --lib`, dan `npm run tauri:build` (NSIS) lulus seluruhnya.
