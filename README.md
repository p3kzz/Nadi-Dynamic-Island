# Nadi

Aplikasi desktop Windows bergaya **Dynamic Island** yang ringkas, selalu di atas (*always-on-top*), dan ringan—dibangun dengan **Tauri 2, Rust, TypeScript, CSS, dan Vite**.

Nadi menampilkan jam lokal pada tampilan ringkas dan membuka **Launcher Hub** berisi akses cepat ke **Pomodoro Timer**, **Kontrol Spotify & Lirik**, **Daftar Tugas (Todolist)**, serta **Jadwal Sholat & Suara Adzan**.

---

## Fitur Utama

- **Compact Bar, Launcher Hub & Quick Dock**
  - Jendela melayang tanpa bingkai (*frameless*), transparan, dan selalu di atas layar tanpa memenuhi taskbar.
  - Saat idle, bar ringkas menampilkan jam lokal (format 2 digit `01.00`/`01:05`) dan simbol Nadi; saat aktif, menampilkan status Pomodoro atau judul lagu Spotify yang sedang diputar.
  - **Launcher Hub** menampilkan jam, tanggal, ringkasan status aktif, dan 4 ikon utama (**Timer**, **Musik**, **Tugas**, **Sholat**).
  - **Quick Dock** di bagian bawah halaman detail memungkinkan perpindahan langsung antar tampilan (`Hub`, `Timer`, `Musik`, `Lirik`, `Tugas`, `Sholat`).
  - Handle seret di bagian atas-tengah untuk memindahkan posisi island, dan tombol `Escape` untuk meringkas kembali.

- **Pomodoro Timer**
  - Durasi fokus (`1–120` menit, default `25`) dan istirahat (`1–30` menit, default `5`) dapat diatur per menit.
  - Kontrol mulai, jeda, lanjutkan, reset, serta transisi manual antar fase fokus/istirahat.
  - Judul panel menyesuaikan mode aktif (`Pomodoro`, `Fokus`, `Istirahat`), dilengkapi progress bar, notifikasi Windows, serta suara selesai yang disintesis secara lokal (berulang sampai pengguna memilih aksi berikutnya, dan dapat dinonaktifkan).

- **Kontrol Spotify (SMTC), Progress Bar & Lirik**
  - Terhubung langsung ke **Spotify Desktop** di Windows melalui **Windows Media Session (SMTC)** tanpa login atau Client ID.
  - Menampilkan cover art, judul lagu, nama artis, status (`MEMUTAR` / `DIJEDA` / `TIDAK AKTIF`), progress bar lagu real-time, serta tombol **Previous**, **Play/Pause**, dan **Next**.
  - Tombol **Buka Spotify** tersedia saat sesi Spotify belum aktif.
  - Halaman **Lirik** mengambil lirik sinkron (LRC) maupun polos dari **LRCLIB**, menyorot baris lirik aktif secara otomatis saat lagu diputar, serta menangani lagu instrumental atau lirik yang belum tersedia.

- **Daftar Tugas (Todolist)**
  - Tambah tugas baru (maksimal 120 karakter), tandai selesai (*strikethrough*), hapus per item, lihat penghitung progres (`selesai/total`), dan bersihkan semua tugas selesai sekaligus.
  - Daftar tugas tersimpan otomatis secara lokal (`localStorage`).

- **Jam Sholat & Suara Adzan**
  - Mengambil jadwal 5 waktu sholat wajib (**Subuh**, **Dzuhur**, **Ashar**, **Maghrib**, **Isya**) dari **Aladhan API** (`method=20`, standar Kemenag RI) berdasarkan kota di Indonesia (default: `Jakarta`) dengan cache harian lokal.
  - Menampilkan hero card waktu sholat berikutnya beserta hitung mundur real-time dan grid 5 jadwal sholat.
  - Saat masuk waktu sholat (dan toggle **Adzan** aktif), Nadi memutar suara orang adzan offline (`src/assets/adhan.ogg`), mengirim notifikasi Windows, serta memunculkan tombol **Hentikan Adzan**.

---

## Instalasi (Pengguna Windows)

### Prasyarat Sistem
- **Windows 10 / Windows 11 (x64)**
- **Microsoft Edge WebView2 Runtime** (umumnya sudah terpasang bawaan di Windows 11)

### Cara Memasang dari Installer NSIS
1. Buka folder hasil build installer:
   ```text
   src-tauri/target/release/bundle/nsis/Nadi_0.1.0_x64-setup.exe
   ```
2. Jalankan `Nadi_0.1.0_x64-setup.exe` dan ikuti panduan instalasi hingga selesai.
3. Jalankan **Nadi** dari Start Menu atau shortcut Desktop.

---

## Pengembangan (Development)

### Prasyarat Developer
- **Node.js** dan **npm**
- **Rust & Cargo** (terpasang di `%USERPROFILE%\.cargo\bin`)
- **Visual Studio C++ Build Tools** dengan toolchain **MSVC x64** (dideteksi otomatis oleh `vswhere.exe`)
- **WebView2 Runtime**

### Menjalankan Mode Development
```powershell
npm install
npm run tauri:dev
```
Script `scripts/tauri.ps1` secara otomatis memilih linker MSVC x64 dan menambahkan `.cargo\bin` hanya untuk proses yang sedang berjalan, tanpa mengubah `PATH` sistem Windows.

---

## Pengujian & Build Installer

### Validasi Frontend & Rust
```powershell
# Type-check dan build frontend
npm run build

# Cek format dan jalankan seluruh unit test Rust
cd src-tauri
$env:PATH = (Join-Path $env:USERPROFILE '.cargo\bin') + ';' + $env:PATH
$env:CARGO_BUILD_JOBS = '2'
cargo fmt --check
cargo test --lib
```

### Build Installer NSIS
```powershell
$env:CARGO_BUILD_JOBS = '2'
npm run tauri:build
```
Hasil installer berada di:
```text
src-tauri/target/release/bundle/nsis/Nadi_0.1.0_x64-setup.exe
```
*(Catatan: `$env:CARGO_BUILD_JOBS = '2'` disarankan pada perangkat dengan RAM 8 GB agar proses kompilasi tetap ringan).*

---

## Struktur Proyek Modular

```text
dynamic-island-desktop/
├── index.html                  # Markup shell island, view panel, dan quick dock
├── package.json                # Script Vite & Tauri CLI
├── scripts/
│   └── tauri.ps1               # Helper linker MSVC & PATH Cargo untuk Windows
├── src/
│   ├── main.ts                 # Orchestrator utama island, navigasi view, & compact bar
│   ├── styles.css              # Entry stylesheet (mengimpor modul CSS di src/styles/)
│   ├── assets/
│   │   └── adhan.ogg           # Audio adzan offline (CC0 1.0)
│   ├── features/
│   │   ├── hub/hub.ts          # Launcher Hub (jam, tanggal, status ringkas)
│   │   ├── timer/timer.ts      # Logika UI Pomodoro, notifikasi, & loop chime
│   │   ├── music/music.ts      # Polling Spotify SMTC, progress bar, & Open Spotify
│   │   ├── lyrics/lyrics.ts    # Ambil & sinkronisasi lirik dari LRCLIB
│   │   ├── todo/todo.ts        # CRUD Todolist & persistensi localStorage
│   │   └── prayer/prayer.ts    # Jadwal sholat, hitung mundur, & pemutar adzan
│   ├── shared/
│   │   ├── format.ts           # Helper format jam, tanggal, durasi, & pesan error
│   │   └── types.ts            # Definisi tipe TypeScript bersama
│   └── styles/                 # CSS terpisah (base, hub, timer, music, lyrics, todo, prayer)
└── src-tauri/
    ├── Cargo.toml              # Konfigurasi crate Rust (tauri-app / tauri_app_lib)
    ├── tauri.conf.json         # Konfigurasi jendela Tauri 2 & bundler NSIS
    ├── capabilities/
    │   └── default.json        # Izin Tauri 2 (window drag & notification)
    └── src/
        ├── main.rs             # Entry point binary Windows
        ├── lib.rs              # Setup Tauri, ukuran jendela dinamis, & registrasi command
        ├── timer.rs            # State machine Pomodoro & unit test
        ├── media.rs            # Integrasi Windows SMTC, open_spotify, & klien LRCLIB
        └── prayer.rs           # Klien Aladhan API (method=20 Kemenag RI) & unit test
```

---

## Catatan Platform Windows

- **Notifikasi Windows:** Izin notifikasi diminta saat timer pertama kali dijalankan. Pada Windows, notifikasi Tauri membutuhkan aplikasi yang terpasang melalui installer (notifikasi pada mode development menampilkan identitas PowerShell). Plugin notifikasi Tauri belum mendukung aksi klik notifikasi di Windows.
- **Posisi Jendela & Timer:** Posisi island yang dipindahkan melalui handle seret maupun sesi timer yang berjalan tidak dipulihkan setelah aplikasi ditutup. Daftar tugas (`Todolist`), kota jadwal sholat, dan cache jadwal harian tetap tersimpan secara lokal.

---

## Kredit & Lisensi Aset

- **Audio Adzan Offline (`src/assets/adhan.ogg`):** Wikimedia Commons [`File:Beautiful adhan.ogg`](https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg) — Lisensi **CC0 1.0 Universal (Public Domain Dedication)**.
- **Jadwal Sholat:** [Aladhan Prayer Times API](https://aladhan.com/prayer-times-api) (`method=20`, Kemenag RI).
- **Lirik Lagu:** [LRCLIB](https://lrclib.net/).
