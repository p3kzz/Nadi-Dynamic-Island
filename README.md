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

- Idle island displays the local system clock and Nadi mark.
- Expand the island to configure a 1–120 minute focus session and 1–30 minute break.
- Start, pause, resume, reset, and choose the next focus/break phase manually.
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
