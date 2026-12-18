# PRD — Nadi v0.2 (Launcher Hub & Integrasi Spotify SMTC)

**Status:** Draft siap implementasi  
**Target rilis:** MVP v0.2  
**Platform:** Windows 11  
**Distribusi:** NSIS installer  
**Teknologi:** Tauri 2, Rust, TypeScript, CSS, Vite

---

## 1. Ringkasan & Tujuan

Iterasi v0.2 memperluas **Nadi** dari aplikasi single-view Pomodoro menjadi **Dynamic Island Hub** yang ringkas dan modular. Saat dibuka, island tidak lagi langsung menampilkan panel Pomodoro, melainkan menampilkan **Launcher / Hub** berisi jam, tanggal, dan **2 ikon fitur utama**: **Timer** (Pomodoro) dan **Musik** (Spotify).

Integrasi Spotify pada MVP ini menggunakan **Windows Media Session (SMTC / `GlobalSystemMediaTransportControls`)** sehingga berjalan lokal tanpa login OAuth, tanpa Client ID, dan mendukung akun Spotify Free maupun Premium di Windows.

Dari sisi kode, seluruh fitur (Hub, Timer, Musik) harus dipisahkan ke modul masing-masing agar reusable, mudah dirawat, dan tidak menumpuk dalam satu file.

---

## 2. Alur Utama Pengguna

1. **Mode Compact (Tertutup, `320 × 72` px):**
   - **Idle:** Menampilkan ikon Nadi di kiri dan jam lokal sistem.
   - **Timer aktif:** Menampilkan fase (`FOKUS` / `ISTIRAHAT` / `DIJEDA` / `SELESAI`) dan sisa waktu (ditambah indikator kecil bila musik juga sedang berjalan).
   - **Musik aktif (Timer idle):** Menampilkan ikon musik dan judul lagu singkat.
2. **Mode Expanded — Launcher / Hub (`~340 × 175` px):**
   - Saat pengguna mengklik island dari mode compact, tampilan pertama yang terbuka adalah **Launcher / Hub**.
   - Hub menampilkan jam besar, tanggal, indikator status aktif ringkas di pojok kanan atas, tombol tutup, serta **2 ikon bulat**: **Timer** dan **Musik**.
   - *Pengecualian:* Jika timer Pomodoro baru saja **selesai** (alarm berbunyi), membuka island akan langsung mengarahkan ke halaman **Timer** agar tombol **Mulai istirahat** / **Mulai fokus lagi** langsung terlihat.
3. **Halaman Detail:**
   - Mengklik ikon **Timer** membuka halaman Pomodoro (`~320 × 374` px).
   - Mengklik ikon **Musik** membuka halaman Pemutar Lagu / Spotify (`~340 × 220` px).
   - Setiap halaman detail memiliki tombol **Kembali (`←`)** di kiri atas untuk kembali ke **Launcher / Hub**.

---

## 3. Kebutuhan Fungsional

### 3.1 Launcher / Hub
- Ukuran window ringkas (`~340 × 175` px) dengan animasi tinggi/lebar yang halus dan menghormati `prefers-reduced-motion`.
- **Header atas:**
  - Kiri: Jam lokal berukuran besar + tanggal di bawahnya (format lokal sistem/Indonesia).
  - Kanan: Indikator status sesi aktif (jika Timer atau Musik sedang berjalan) + tombol perkecil/tutup.
- **Menu Ikon (MVP = 2 ikon):**
  - **Timer:** Ikon stopwatch/timer dengan label `Timer`.
  - **Musik:** Ikon not musik dengan label `Musik`.

### 3.2 Integrasi Musik / Spotify (Opsi B — Windows Media Session / SMTC)
- Backend Rust membaca sesi media Windows melalui `GlobalSystemMediaTransportControlsSessionManager` dan memprioritaskan sesi aplikasi **Spotify** (`Spotify.exe`).
- **Informasi yang ditampilkan di halaman Musik:**
  - Cover art / thumbnail lagu (jika dikirim oleh SMTC; jika tidak tersedia, tampilkan placeholder ikon musik yang rapi).
  - **Judul lagu** dan **nama artis** (dengan pemotongan teks / ellipsis yang rapi jika panjang).
  - Badge status playback: `MEMUTAR` atau `DIJEDA`.
- **Kontrol playback:**
  - **Previous (`⏮`)**
  - **Play / Pause (`▶` / `⏸`)**
  - **Next (`⏭`)**
- **Kondisi kosong & error:**
  - Jika Spotify belum dibuka atau belum ada lagu aktif, tampilkan pesan yang jelas (mis. *"Buka dan putar lagu di Spotify untuk mengontrol dari sini."*).
  - Kegagalan membaca atau mengirim perintah playback harus menampilkan pesan status yang jujur di UI, tidak diam atau berpura-pura berhasil.

### 3.3 Pomodoro (Dipertahankan dari v0.1 + Pembaruan Terakhir)
- Seluruh fitur Pomodoro v0.1 tetap berjalan tanpa regresi:
  - Pengaturan durasi fokus (`1–120` menit) dan istirahat (`1–30` menit) dengan fokus input yang bersih (`:focus-within` pada pembungkus input).
  - Judul panel dinamis: `Pomodoro` saat `ready`, `Fokus` saat mode `focus`, dan `Istirahat` saat mode `break`.
  - Notifikasi Windows (sekali saat selesai) + suara alarm lokal panjang yang melakukan **looping** sampai pengguna menekan tombol aksi (**Mulai istirahat**, **Sesi fokus baru**, **Mulai fokus lagi**, **Selesai**, atau **Reset**).

---

## 4. Arsitektur Kode Modular (Wajib Dipisah per Fitur)

Untuk menjaga keterbacaan dan reusabilitas, kode tidak boleh digabung dalam satu file besar:

### Backend Rust (`src-tauri/src/`)
- `lib.rs` — Entry point Tauri: inisialisasi state, pengaturan window/resize dinamis, dan registrasi command.
- `timer.rs` — State, logika waktu monoton Pomodoro, Tauri commands timer, dan unit test.
- `media.rs` — Integrasi Windows Media Session (SMTC) untuk Spotify serta Tauri commands playback (`get_media_state`, `media_play_pause`, `media_next`, `media_previous`).

### Frontend (`src/`)
- `src/main.ts` — Shell utama island: mengatur state `compact`/`expanded`, ukuran window per halaman, serta navigasi antar tampilan (`hub` | `timer` | `music`).
- `src/features/hub/` — Modul tampilan **Launcher / Hub** (jam, tanggal, 2 ikon menu).
- `src/features/timer/` — Modul **Pomodoro** (state UI, kontrol, durasi, notifikasi, loop suara).
- `src/features/music/` — Modul **Musik / Spotify** (polling SMTC, render metadata, kontrol playback).
- `src/shared/` — Utilitas & tipe data bersama (format waktu, error text helper, tipe state).
- `src/styles/` — CSS terpisah per modul (`base.css`, `hub.css`, `timer.css`, `music.css`) dan diimpor melalui `src/styles.css`.

---

## 5. Batasan MVP v0.2

- Hanya menampilkan **2 ikon** di Hub (**Timer** dan **Musik**); fitur tambahan seperti Clipboard, Alerts, atau Settings belum termasuk MVP ini.
- Kontrol Spotify hanya berlaku untuk aplikasi **Spotify Desktop** yang berjalan lokal di PC Windows yang sama (tidak mendukung Spotify Connect dari perangkat lain/HP).
- Tidak memerlukan login akun Spotify, Client ID, atau koneksi jaringan dari Nadi.
- Tidak ada scrub/seek bar interaktif maupun lirik pada MVP ini.

---

## 6. Persyaratan Nonfungsional

- Ringan untuk perangkat dengan RAM 8 GB (polling SMTC dilakukan secara efisien, misalnya hanya aktif saat halaman Musik terbuka atau saat sesi media terdeteksi).
- Ukuran jendela island berubah mulus sesuai halaman aktif (`compact`, `hub`, `timer`, `music`) tanpa menggeser posisi anchor island yang sudah dipindah pengguna.
- Navigasi keyboard dan focus state tetap rapi di seluruh tombol dan ikon.

---

## 7. Kriteria Penerimaan

1. Saat island dibuka dari kondisi normal, tampilan pertama yang muncul adalah **Launcher / Hub** (jam, tanggal, dan 2 ikon: **Timer** dan **Musik**), bukan langsung panel Pomodoro.
2. Mengklik ikon **Timer** membuka halaman Pomodoro; mengklik `← Kembali` mengembalikan tampilan ke Hub.
3. Mengklik ikon **Musik** membuka halaman Spotify/Musik; mengklik `← Kembali` mengembalikan tampilan ke Hub.
4. Ketika Spotify memutar lagu di Windows, halaman Musik menampilkan judul lagu, artis, status `MEMUTAR`/`DIJEDA`, serta thumbnail jika tersedia, dan tombol `⏮`, `▶/⏸`, `⏭` berfungsi mengontrol Spotify.
5. Ketika Spotify belum aktif/kosong, halaman Musik menampilkan pesan state kosong yang jelas tanpa error crash.
6. Seluruh fitur Pomodoro (termasuk durasi, judul `Istirahat`/`Fokus`, dan alarm loop sampai tombol ditekan) tetap berfungsi normal dan semua unit test Rust lulus.
7. Kode frontend dan backend terpisah rapi sesuai struktur modular (`timer`, `media`/`music`, `hub`, `shared`).
8. Aplikasi lulus `npm run build`, `cargo fmt --check`, `cargo test --lib`, dan dapat dibuild menjadi installer NSIS.
