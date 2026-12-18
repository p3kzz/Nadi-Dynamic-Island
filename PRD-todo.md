# PRD — Nadi v0.3 (Pembersihan Shortcut/Auto-Minimize & Fitur Todolist)

**Status:** Draft siap implementasi  
**Target rilis:** MVP v0.3  
**Platform:** Windows 11  
**Distribusi:** NSIS installer  
**Teknologi:** Tauri 2, Rust, TypeScript, CSS, Vite

---

## 1. Ringkasan & Tujuan

Iterasi v0.3 melakukan dua hal utama:
1. **Penyederhanaan aplikasi:** Menghapus fitur global keyboard shortcut (`Ctrl+Shift+N` / `Ctrl+Shift+Q`) serta mekanisme auto-minimize Spotify agar aplikasi lebih ringan, dependensi lebih ramping, dan perilaku jendela lebih natural.
2. **Fitur baru Todolist (Tugas):** Menambahkan manajemen daftar tugas harian yang ringkas langsung di dalam Dynamic Island Nadi, tetap terpisah secara modular dan serasi dengan desain gelap/aksen mint Nadi.

---

## 2. Perubahan & Penghapusan dari v0.2

### 2.1 Penghapusan Global Shortcut
- Menghapus plugin `tauri-plugin-global-shortcut` dari `Cargo.toml`, izin `global-shortcut:default` dari `capabilities/default.json`, serta seluruh registrasi dan handler shortcut di `src-tauri/src/lib.rs`.
- Menghapus bagian `## Keyboard Shortcuts` dari `README.md`.

### 2.2 Penghapusan Auto-Minimize Spotify
- Menghapus feature Win32 windowing (`Win32_Foundation`, `Win32_System_Threading`, `Win32_UI_WindowsAndMessaging`) dari crate `windows` di `Cargo.toml`.
- Menghapus logika `EnumWindows` / `ShowWindow(SW_MINIMIZE)` di `src-tauri/src/media.rs`.
- Tombol **Buka Spotify** pada state kosong halaman Musik tetap dipertahankan untuk meluncurkan aplikasi Spotify secara normal (`open_spotify`), tanpa memaksa minimize jendela.

---

## 3. Kebutuhan Fungsional Fitur Todolist (`#view-todo`)

### 3.1 Akses & Navigasi
- **Launcher Hub (`#view-hub`, `340 × 162` px):**
  - Menambahkan ikon ke-3 bernama **Tugas** (`#hub-open-todo`) sejajar dengan **Timer** dan **Musik**.
  - Jika tidak ada timer/musik yang aktif dan masih ada tugas yang belum selesai, badge `#hub-status` dapat menampilkan ringkasan singkat (mis. `2 tugas`).
- **Bar Navigasi Bawah (`#view-dock`):**
  - Menambahkan tombol ikon **Tugas** (`#dock-todo`) pada dock bawah sehingga pengguna dapat berpindah langsung antara **Hub**, **Timer**, **Musik**, **Lirik**, dan **Tugas**.
- **Halaman Todolist (`#view-todo`, `340 × 340` px):**
  - Memiliki tombol `← Kembali` untuk kembali ke Hub dan mempertahankan perilaku `lastView` (jika island ditutup dari halaman Tugas, membukanya kembali langsung menampilkan halaman Tugas).

### 3.2 Komponen & Interaksi Halaman Tugas
1. **Header:**
   - Judul **Tugas**.
   - Penghitung progres ringkas (mis. `2/5`) yang menunjukkan jumlah tugas selesai dibanding total tugas.
   - Tombol **Bersihkan** (muncul saat ada minimal 1 tugas yang sudah selesai) untuk menghapus semua tugas berstatus selesai sekaligus.
2. **Input Tugas Baru:**
   - Input teks 1 baris (`placeholder="Tambah tugas baru..."`) + tombol **Tambah (`+`)**.
   - Mendukung penambahan dengan menekan tombol `Enter` maupun klik tombol `+`.
   - Input kosong/hanya spasi diabaikan; setelah tugas ditambahkan, kolom input otomatis dikosongkan dan tetap fokus untuk input cepat.
   - Memakai gaya fokus `:focus-within` yang konsisten dengan input durasi Pomodoro.
3. **Daftar Tugas (Scrollable):**
   - Area daftar dapat digulir vertikal (`max-height ~165px`) dengan scrollbar halus agar ukuran island tetap konstan.
   - Setiap item menampilkan:
     - **Checkbox** untuk menandai selesai / belum selesai.
     - **Judul tugas** (tugas yang selesai ditampilkan redup dengan coretan *strikethrough*).
     - **Tombol hapus (`×`)** untuk menghapus item tertentu.
   - Jika belum ada tugas, tampilkan pesan state kosong yang rapi (*"Belum ada tugas. Tulis tugas pertamamu di atas."*).

### 3.3 Penyimpanan Data
- Daftar tugas **tersimpan otomatis secara lokal** (menggunakan `localStorage` pada WebView dengan key khusus Nadi) agar tugas tidak hilang ketika aplikasi ditutup dan dibuka kembali.
- Data yang rusak/tidak valid di storage harus ditangani aman (fallback ke daftar kosong tanpa membuat aplikasi crash).

---

## 4. Arsitektur Kode Modular

- **Backend Rust (`src-tauri/src/`):**
  - `lib.rs` — Menambah ukuran jendela untuk `"todo"` (`356 × 356` px), membersihkan plugin global shortcut.
  - `media.rs` — Membersihkan logika auto-minimize Win32 dan menyederhanakan command peluncuran Spotify (`open_spotify`).
- **Frontend (`src/`):**
  - `index.html` — Menambah `#hub-open-todo`, `#dock-todo`, dan section `#view-todo`.
  - `src/styles/todo.css` — Styling khusus halaman Todolist (diimpor melalui `src/styles.css`).
  - `src/shared/types.ts` — Menambah `"todo"` pada `IslandView` dan interface `TodoItem`.
  - `src/features/todo/todo.ts` — Modul mandiri untuk state, persistensi lokal, event handler, dan rendering Todolist.
  - `src/main.ts` — Menghubungkan `initTodo` ke navigasi view, `lastView`, `#view-dock`, dan status Hub.

---

## 5. Batasan MVP v0.3

- Tidak ada kategori/folder tugas, prioritas bertingkat, tenggat waktu (due date), pengingat alarm khusus tugas, maupun sinkronisasi cloud.
- Pengurutan tugas mengikuti urutan penambahan (tugas baru di atas atau di bawah secara konsisten) tanpa drag-and-drop.

---

## 6. Kriteria Penerimaan

1. Global shortcut (`Ctrl+Shift+N` / `Ctrl+Shift+Q`) dan plugin `tauri-plugin-global-shortcut` sudah tidak ada di kode maupun konfigurasi.
2. Auto-minimize jendela Spotify sudah dihapus; tombol **Buka Spotify** tetap dapat membuka Spotify secara normal.
3. Hub menampilkan 3 ikon (**Timer**, **Musik**, **Tugas**) secara sejajar dan rapi.
4. Pengguna dapat menambah tugas (via `Enter` atau klik `+`), menandai selesai/batal selesai, menghapus satu tugas, dan membersihkan semua tugas yang selesai.
5. Daftar tugas tetap tersimpan setelah aplikasi ditutup dan dibuka kembali.
6. Navigasi lewat `#view-dock` berfungsi ke seluruh halaman (`Hub`, `Timer`, `Musik`, `Lirik`, `Tugas`) dan `lastView` bekerja untuk halaman `Tugas`.
7. `npm run build`, `cargo fmt --check`, `cargo test --lib`, dan `npm run tauri:build` (NSIS) lulus seluruhnya tanpa error.
