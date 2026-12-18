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
- **Launcher Hub**: Expand the island to view live date/clock, active status, and switch between Timer, Spotify Music, and Lyrics via the Hub or quick navigation dock.
- **Pomodoro Timer**: Configure a 1–120 minute focus session and 1–30 minute break; start, pause, resume, reset, and choose the next focus/break phase manually.
- **Spotify SMTC & Auto-Minimize**: Read currently playing track metadata and album art via Windows SMTC, control play/pause/previous/next, or click **Buka Spotify** to launch and automatically minimize the Spotify window.
- **Song Progress Bar**: Displays live elapsed time, total duration, and progress bar synced with Spotify SMTC timeline properties.
- **Synced & Plain Lyrics View**: Fetches synced (LRC) or plain lyrics from LRCLIB, highlights the active line in real time during playback, and handles instrumental or not-found states.
- Optional short completion chime is synthesized locally; no audio is downloaded.
- Windows notifications are requested when a timer is first started. On Windows,
  Tauri notifications require an installed app; development-mode notifications
  may show PowerShell branding and are not representative of the installer.
- The notification plugin does not expose click actions on Windows; open the
  island manually to choose the next phase.
- Drag the top-center handle to reposition the island. Its position and timer
  state are not restored after the app exits.

## Keyboard Shortcuts

Global shortcuts work while Nadi is running (use the NSIS Start Menu or Desktop shortcut to launch Nadi):

- `Ctrl+Shift+N`: Tampilkan/Sembunyikan Nadi.
- `Ctrl+Shift+Q`: Matikan Nadi.

## Build

```powershell
npm run tauri:build
```

This builds the NSIS installer. The PowerShell helper selects the installed
Visual Studio MSVC linker without changing the Windows PATH.
