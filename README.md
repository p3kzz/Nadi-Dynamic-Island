<p align="center">
  <img src="src/assets/nadi-logo.png" alt="Nadi — Dynamic Island Desktop" width="96" />
</p>

# Nadi V.1.0.0

**NADI adalah pusat aktivitas digital yang menghubungkan informasi, notifikasi, aplikasi, dan kecerdasan buatan dalam satu pengalaman yang dinamis, intuitif, dan terintegrasi.**

Dibangun dengan **Tauri 2, Rust, TypeScript, CSS, dan Vite**, Nadi hadir sebagai _Dynamic Island_ melayang yang ringkas, transparan, dan selalu di atas (_always-on-top_) di bagian atas-tengah layar Windows. Dari satu pill kecil, Anda dapat memantau jam, lirik lagu secara _real-time_, fokus dengan **Pomodoro**, mengelola **Daftar Tugas**, mengontrol **Spotify**, hingga memantau **Jadwal Sholat & Adzan**.

---

## Menjalankan & Mengakses Aplikasi

Dua hasil build siap pakai tersedia setelah proses build selesai:

- **`src-tauri/target/release/bundle/nsis/Nadi_0.1.0_x64-setup.exe`** — Installer NSIS Windows (`x64`). Memasang Nadi ke sistem dengan shortcut **Start Menu** dan **Desktop**. _(Direkomendasikan untuk penggunaan harian.)_
- **`src-tauri/target/release/tauri-app.exe`** — Binary executable langsung tanpa proses instalasi.

> **Catatan:** Jika Windows SmartScreen muncul saat pertama kali menjalankan file yang belum di-_code-sign_, klik **More info → Run anyway**. Aplikasi membutuhkan **Microsoft Edge WebView2 Runtime** (umumnya sudah terpasang bawaan di Windows 11).

Saat dijalankan, Nadi muncul sebagai pill melayang di bagian atas-tengah layar utama (tanpa memenuhi taskbar) dan menyapa dengan animasi **"Halo"** selama ±4 detik.

---

## Menggunakan Island

| Aksi                                      | Hasil                                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Klik pill saat ringkas (_compact_)        | Membuka **Launcher Hub** (jam, tanggal, status aktif, dan 4 menu utama: **Pomodoro**, **Musik**, **Tugas**, **Sholat**) |
| Klik pill saat sapaan **"Halo"** tampil   | Langsung menutup sapaan dan membuka Hub                                                                                 |
| Seret handle di bagian atas-tengah        | Memindahkan posisi Nadi di layar                                                                                        |
| Tekan tombol **Escape**                   | Meringkas kembali island ke mode _compact_                                                                              |
| Klik ikon di **Quick Dock** (bawah panel) | Berpindah langsung antar tampilan (`Hub`, `Pomodoro`, `Musik`, `Lirik`, `Tugas`, `Sholat`)                              |
| Klik luar / tombol **Tutup (`X`)** di Hub | Mengecilkan kembali island ke bar ringkas                                                                               |

---

## Fitur Utama

### Compact Bar Dinamis & Lirik Karaoke

Bar ringkas (`272×56 px`) otomatis menyesuaikan informasi yang paling relevan dengan urutan prioritas:

1. **Sapaan pembuka ("Halo")** — tampil ±4 detik sekali per sesi peluncuran dengan font display **Sora**.
2. **Pomodoro aktif** — menampilkan fase (`Fokus` / `Istirahat` / `Jeda` / `Selesai`) dan sisa waktu.
3. **Lirik sinkron karaoke / Judul lagu** — saat Spotify memutar lagu dalam keadaan ringkas, baris lirik aktif tampil dengan efek pengisian warna bertahap mengikuti vokal (estimasi ~180 ms/karakter, selesai sebelum jeda antar-baris) dan _marquee_ otomatis untuk baris panjang. Jika lirik belum tersedia/instrumental, menampilkan judul lagu.
4. **Jam lokal** — tampil saat idle bersama logo Nadi.

### Pomodoro

- Atur durasi **Fokus** (`1–120` menit, default `25`) dan **Istirahat** (`1–30` menit, default `5`).
- Kontrol **Mulai**, **Jeda**, **Lanjutkan**, dan **Reset**, dilengkapi _progress bar_ serta suara pengingat lokal saat sesi selesai (dapat dimatikan).

### Kontrol Spotify (SMTC) & Lirik

- Terhubung langsung ke **Spotify Desktop** di Windows melalui **Windows Media Session (SMTC)** tanpa login atau Client ID.
- Menampilkan _cover art_, judul lagu, artis, status (`MEMUTAR` / `DIJEDA` / `TIDAK AKTIF`), _progress bar_ lagu, tombol **Previous / Play-Pause / Next**, serta **Buka Spotify**.
- Halaman **Lirik** mengambil lirik sinkron (LRC) maupun polos dari **LRCLIB** dan menyorot baris aktif secara otomatis.

### Daftar Tugas (Todolist)

- Tambah tugas baru (maks. 120 karakter), tandai selesai, hapus item, lihat penghitung progres (`selesai/total`), dan bersihkan semua tugas selesai sekaligus.
- Tersimpan otomatis secara lokal di `localStorage`.

### Jadwal Sholat & Suara Adzan

- Mengambil jadwal 5 waktu sholat wajib (**Subuh**, **Dzuhur**, **Ashar**, **Maghrib**, **Isya**) dari **Aladhan API** (`method=20`, standar Kemenag RI) berdasarkan kota di Indonesia (default: `Jakarta`) dengan cache harian lokal.
- Menampilkan kartu **Sholat Berikutnya** lengkap dengan hitung mundur _real-time_ dan grid 5 jadwal.
- Saat masuk waktu sholat (dan toggle **Adzan** aktif), Nadi memutar suara adzan offline (`src/assets/adhan.ogg`), mengirim notifikasi Windows, dan menampilkan tombol **Hentikan Adzan**.

---

## Pengembangan (Develop)

### Prasyarat

- **Node.js** & **npm**
- **Rust & Cargo** (`%USERPROFILE%\.cargo\bin`)
- **Visual Studio C++ Build Tools** dengan toolchain **MSVC x64**
- **WebView2 Runtime**

### Menjalankan Mode Development & Pengujian

```powershell
npm install
npm run tauri:dev      # Menjalankan Vite + Tauri dev window
```

Validasi kode frontend & backend:

```powershell
npx tsc --noEmit      # Cek tipe TypeScript
npm run build         # Build frontend Vite ke dist/
cd src-tauri
cargo fmt --check     # Cek format kode Rust
cargo test            # Menjalankan unit test Rust (12 tests)
```

> Script `scripts/tauri.ps1` secara otomatis mendeteksi linker MSVC x64 melalui `vswhere.exe` dan menambahkan `.cargo\bin` hanya untuk sesi perintah yang sedang berjalan tanpa mengubah `PATH` sistem Windows.

---

## Build `.exe` & Installer

```powershell
npm run tauri:build
```

Hasil build akan dibuat di:

- **Installer NSIS:** `src-tauri/target/release/bundle/nsis/Nadi_0.1.0_x64-setup.exe`
- **Executable:** `src-tauri/target/release/tauri-app.exe`

---

## Struktur Proyek

```text
dynamic-island-desktop/
├── index.html                  # Markup compact bar, Hub, semua view, dan Quick Dock
├── package.json                # Script Vite & Tauri
├── scripts/
│   └── tauri.ps1               # Wrapper build/dev dengan deteksi MSVC x64 & Cargo
├── src/
│   ├── main.ts                 # Orkestrasi island, view switching, & loop karaoke rAF
│   ├── styles.css              # Entry stylesheet
│   ├── assets/                 # Logo Nadi, font Sora, dan audio adhan.ogg
│   ├── features/
│   │   ├── greeting/           # Logika sapaan pembuka "Halo"
│   │   ├── hub/                # Launcher Hub & ringkasan status
│   │   ├── lyrics/             # Pengambilan lirik LRCLIB & interpolasi karaoke
│   │   ├── music/              # Kontrol & polling Spotify SMTC
│   │   ├── prayer/             # Jadwal sholat, hitung mundur, & pemutar adzan
│   │   ├── timer/              # Kontrol state Pomodoro
│   │   └── todo/               # Daftar tugas lokal
│   ├── shared/                 # Formatter & tipe TypeScript bersama
│   └── styles/                 # CSS per modul (base, hub, timer, music, lyrics, todo, prayer)
└── src-tauri/
    ├── tauri.conf.json         # Konfigurasi jendela transparent/always-on-top & bundle NSIS
    ├── icons/                  # Ikon aplikasi Nadi (.ico, .png, .icns)
    └── src/
        ├── lib.rs              # Ukuran jendela per view, optimasi memori WebView2, & command Tauri
        ├── media.rs            # Integrasi SMTC Windows & klien LRCLIB
        ├── prayer.rs           # Klien & parser Aladhan API
        └── timer.rs            # Engine state & durasi Pomodoro
```
