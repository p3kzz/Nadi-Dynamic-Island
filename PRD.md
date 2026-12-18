# PRD — Nadi

**Status:** Implementasi MVP; verifikasi notifikasi Windows terpasang masih tertunda  
**Nama produk:** Nadi (nama kerja terpilih)  
**Platform MVP:** Windows 11  
**Distribusi utama:** NSIS installer  
**Teknologi:** Tauri 2, Rust, TypeScript, CSS, Vite

## 1. Ringkasan Produk

Nadi adalah aplikasi desktop Windows berbentuk island kecil yang selalu terlihat dan memberi akses cepat ke jam serta sesi Pomodoro. Tampilan ringkas mengutamakan informasi waktu; pengguna membuka island untuk memilih dan mengatur Pomodoro.

Nama Nadi dipilih karena singkat, mudah diucapkan dalam bahasa Indonesia maupun Inggris, dan menyiratkan ritme yang konsisten. Ketersediaan merek dan domain belum diperiksa.

## 2. Masalah dan Tujuan

Pengguna ingin melihat waktu tanpa membuka aplikasi besar dan memulai sesi fokus dengan cepat. Nadi harus:

- Menampilkan jam dengan ringkas saat idle.
- Menyediakan Pomodoro yang mudah dimulai, dijeda, dan diatur.
- Memberi umpan balik saat sesi berakhir tanpa mengganggu pekerjaan.
- Menggunakan resource ringan dan berjalan lokal di Windows.

## 3. Pengguna Sasaran

Pengguna Windows yang ingin memakai timer fokus sederhana dari desktop tanpa perlu membuka aplikasi produktivitas penuh.

## 4. Alur Utama

1. Saat idle, island menampilkan jam lokal dan simbol Nadi kecil di sebelah kiri.
2. Pengguna membuka island untuk melihat pilihan **Pomodoro**.
3. Pengguna memilih durasi fokus dan, bila perlu, durasi istirahat.
4. Pengguna memulai sesi. Saat island diringkas, sesi berjalan tetap terlihat sebagai hitung mundur.
5. Saat sesi fokus atau istirahat selesai, Nadi memberi notifikasi dan suara singkat, lalu menunggu pilihan pengguna untuk melanjutkan.
6. Setelah sesi ditutup atau aplikasi keluar, sesi timer tidak dipulihkan. Posisi island kembali ke atas-tengah saat aplikasi dibuka lagi.

## 5. Kebutuhan Fungsional MVP

### 5.1 Island dan Jam

- Jendela tanpa dekorasi, transparan, selalu di atas, dan tidak tampil di taskbar.
- Island dapat dibuka dan diringkas dengan transisi yang halus.
- Saat idle, tampilan ringkas menunjukkan jam lokal dalam format waktu sistem serta simbol Nadi di kiri; tidak menampilkan timer fokus yang belum dimulai.
- Simbol Nadi menjadi penanda visual, bukan tombol terpisah.
- Pengguna dapat memindahkan island melalui handle seret.
- Posisi awal berada di atas-tengah layar utama. Posisi yang dipindahkan tidak disimpan setelah aplikasi ditutup.
- Perubahan ukuran saat island dibuka atau diringkas tidak boleh mengembalikan posisi selama aplikasi masih berjalan.

### 5.2 Pomodoro

- Pomodoro muncul sebagai pilihan di tampilan expanded; timer bukan lagi konten utama tampilan idle.
- Durasi fokus awal yang disarankan: **25 menit**.
- Pengguna dapat mengatur durasi fokus dalam langkah satu menit, dari **1–120 menit**. Default: **25 menit**.
- Durasi istirahat singkat default **5 menit**; dapat diatur dalam langkah satu menit, dari **1–30 menit**.
- Kontrol mencakup mulai, jeda, lanjutkan, reset sesi, mulai istirahat, dan mulai sesi fokus baru sesuai state.
- Saat Pomodoro berjalan, island ringkas menampilkan hitung mundur. Saat dijeda, indikator jeda tetap terlihat.
- Timer menggunakan waktu monoton agar tidak terpengaruh perubahan jam sistem.
- Status timer hanya hidup selama aplikasi berjalan; tidak ada pemulihan sesi setelah aplikasi ditutup.

### 5.3 Perilaku Saat Timer Selesai

- Timer berhenti tepat pada `00:00` dan berpindah ke state selesai.
- Timer **tidak otomatis** memulai istirahat atau sesi fokus berikutnya.
- Tampilan expanded menunjukkan pesan selesai dan pilihan, misalnya:
  - Setelah fokus: **Mulai istirahat** atau **Sesi fokus baru**.
  - Setelah istirahat: **Mulai fokus lagi** atau **Selesai**.
- Tampilkan notifikasi Windows saat fokus atau istirahat selesai. Jika pengguna menekan notifikasi, buka island pada tampilan status selesai.
- Mainkan satu suara singkat saat selesai, tanpa mengulang atau memulai fase berikutnya secara otomatis.
- Sediakan kontrol untuk menonaktifkan suara. Status selesai di island tetap terlihat meskipun notifikasi Windows tidak tersedia atau suara dinonaktifkan.
- Jika island sedang ringkas, tampilkan penanda visual selesai; jangan membuka island secara otomatis.
- Gunakan suara singkat yang dihasilkan secara lokal, bukan file audio yang diunduh. Jika pada iterasi berikutnya dipilih aset audio dari internet, PRD dan dokumentasi rilis harus mencantumkan URL sumber, lisensi, dan atribusi yang diwajibkan.
- Hormati pengaturan reduced motion pada sistem.
- Catatan Windows: plugin notifikasi Tauri mendokumentasikan API aksi notifikasi hanya untuk platform mobile; klik-to-expand Windows belum tersedia pada implementasi ini.

## 6. Batasan MVP

- Satu alur fokus dan istirahat singkat; siklus istirahat panjang otomatis setelah beberapa sesi tidak termasuk MVP.
- Tidak ada sinkronisasi cloud, akun, atau koneksi jaringan.
- Tidak ada global hotkey, integrasi startup Windows, atau system tray.
- Tidak ada pengunduhan aset suara atau layanan audio eksternal.
- Tidak ada penyimpanan posisi island atau sesi timer setelah aplikasi ditutup.
- Ikon Nadi orisinal telah dibuat; lisensi dan kemiripan merek masih perlu diperiksa sebelum rilis publik.

## 7. Persyaratan Nonfungsional

- Berjalan native di Windows menggunakan WebView2 dan Rust.
- Animasi island terasa stabil dan menghormati reduced motion.
- Kontrol dapat digunakan dengan keyboard, memiliki label yang jelas, dan menampilkan focus state.
- Perubahan ukuran/posisi tidak menyebabkan teks atau kontrol terpotong pada skala layar yang didukung.
- Kegagalan membaca atau mengubah timer harus memberi pesan yang terlihat dan tidak berpura-pura berhasil.

## 8. Kriteria Penerimaan

1. Ketika aplikasi baru dibuka dan belum ada sesi aktif, island menampilkan jam lokal dan simbol Nadi di sebelah kiri.
2. Membuka island menampilkan pilihan Pomodoro dan kontrol pengaturan durasi.
3. Durasi fokus dapat diatur dari 1–120 menit dan istirahat dari 1–30 menit, dalam langkah satu menit.
4. Mulai, jeda, lanjutkan, dan reset menghasilkan state serta hitung mundur yang benar.
5. Timer yang mencapai nol berhenti dan menampilkan state selesai; tidak otomatis memulai fase lain.
6. Ketika fokus atau istirahat berakhir, timer berhenti, satu notifikasi Windows dan satu suara singkat dikirim, kecuali suara dinonaktifkan.
7. Menekan notifikasi membuka tampilan selesai; fase berikutnya tidak dimulai otomatis.
8. Drag handle memindahkan jendela, dan expand/collapse tidak mengubah posisi selama aplikasi berjalan.
9. Setelah aplikasi ditutup lalu dibuka kembali, posisi kembali ke atas-tengah dan timer kembali idle.
10. Paket distribusi Windows utama dibuat sebagai NSIS installer.

## 9. Status Prototipe Saat Ini

- Jam idle, panel Pomodoro, pengaturan durasi, kontrol fase fokus/istirahat, dan state selesai telah diimplementasikan.
- Timer Rust memakai waktu monoton dan mengirim event selesai satu kali; state tidak dipulihkan setelah aplikasi ditutup.
- Bunyi selesai dihasilkan secara lokal dan dapat dinonaktifkan. Integrasi toast Windows memakai plugin notifikasi Tauri.
- Notifikasi plugin Tauri di Windows hanya didukung untuk aplikasi terpasang; toast belum diuji melalui installer.
- API aksi/klik notifikasi plugin Tauri hanya tersedia di platform mobile. Perilaku klik-to-expand Windows masih menjadi gap teknis.
- Ikon orisinal Nadi telah dibuat. Konfigurasi bundler hanya menghasilkan installer NSIS.
- Build saat ini menghasilkan `src-tauri/target/release/bundle/nsis/Nadi_0.1.0_x64-setup.exe`.

## 10. Keputusan dan Hal yang Masih Terbuka

- Durasi fokus **1–120 menit** dan istirahat **1–30 menit**, dengan default **25/5 menit**, telah disetujui.
- Durasi istirahat singkat dapat diedit; istirahat panjang dan penghitung siklus tetap di luar MVP.
- Saat timer selesai, Nadi memberi notifikasi Windows dan suara lokal singkat, lalu menunggu pilihan pengguna; tanpa auto-start.
- Suara lokal tidak membutuhkan sumber internet. Jika nanti digunakan file audio eksternal, sumber dan lisensinya harus dicantumkan.
- Dukungan Windows 10 belum diputuskan; MVP ditargetkan ke Windows 11.
- Nama produk **Nadi** telah dipilih untuk draft. Pemeriksaan merek/domain masih terbuka; ikon orisinal telah dibuat.
- Verifikasi toast membutuhkan pemasangan installer. Klik-to-expand belum didukung oleh API aksi notifikasi Tauri untuk Windows; perlu evaluasi mekanisme Windows-native jika kriteria ini tetap diwajibkan.
