# Nadi

Windows-first floating clock and Pomodoro app built with Tauri 2, Rust, TypeScript,
CSS, and Vite.

## Development

Install the project dependencies, then run:

```powershell
npm install
npm run tauri:dev
```

The PowerShell helper selects the installed Visual Studio MSVC linker for this
process only. It does not modify the Windows PATH.

## Features

- Idle island displays the local system clock and Nadi mark, or live timer/Spotify status.
- **Launcher Hub**: Expand the island to view live date/clock, active status, and switch between Timer, Spotify Music, Lyrics, Todolist, and Prayer Times via the Hub or quick navigation dock.
- **Pomodoro Timer**: Configure a 1–120 minute focus session and 1–30 minute break; start, pause, resume, reset, and choose the next focus/break phase manually.
- **Spotify SMTC**: Read currently playing track metadata and album art via Windows SMTC, control play/pause/previous/next, or click **Buka Spotify** to launch Spotify (`open_spotify`).
- **Song Progress Bar**: Displays live elapsed time, total duration, and progress bar synced with Spotify SMTC timeline properties.
- **Synced & Plain Lyrics View**: Fetches synced (LRC) or plain lyrics from LRCLIB, highlights the active line in real time during playback, and handles instrumental or not-found states.
- **Tugas / Todolist**: Manage daily tasks directly inside the island with local persistence (`localStorage`), completion checkboxes, single-item delete, and bulk clear for completed tasks.
- **Jam Sholat & Suara Adzan**: Fetches daily 5-time prayer schedules from Aladhan API (`method=20`, Kemenag RI) by Indonesian city with local caching, live countdown to the next prayer, Windows notifications, and offline bundled adhan playback with test/stop controls and toggleable auto-play.
  - Bundled adhan audio source: Wikimedia Commons [`File:Beautiful adhan.ogg`](https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg), License: **CC0 1.0 Universal (Public Domain Dedication)**.
- Optional short completion chime is synthesized locally; no audio is downloaded.
- Windows notifications are requested when a timer is first started. On Windows,
  Tauri notifications require an installed app; development-mode notifications
  may show PowerShell branding and are not representative of the installer.
- The notification plugin does not expose click actions on Windows; open the
  island manually to choose the next phase.
- Drag the top-center handle to reposition the island. Its position and timer
  state are not restored after the app exits.

## Build

```powershell
npm run tauri:build
```

This builds the NSIS installer. The PowerShell helper selects the installed
Visual Studio MSVC linker without changing the Windows PATH.
