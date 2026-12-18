import { invoke } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

type TimerPhase = "ready" | "running" | "paused" | "completed";
type TimerMode = "focus" | "break";
type TimerAction =
  | "start_focus_timer"
  | "start_break_timer"
  | "pause_timer"
  | "resume_timer"
  | "reset_timer";
type NotificationPermission = "unknown" | "granted" | "denied" | "unavailable";

interface TimerSnapshot {
  phase: TimerPhase;
  mode: TimerMode;
  remaining_seconds: number;
  total_seconds: number;
  focus_minutes: number;
  break_minutes: number;
  completion_event: TimerMode | null;
}

const island = document.querySelector<HTMLElement>("#island")!;
const toggleButton = document.querySelector<HTMLButtonElement>("#island-toggle")!;
const expandedPanel = document.querySelector<HTMLElement>("#expanded-panel")!;
const compactCopy = document.querySelector<HTMLElement>("#compact-copy")!;
const compactPhase = document.querySelector<HTMLElement>("#compact-phase")!;
const compactTime = document.querySelector<HTMLElement>("#compact-time")!;
const panelTitle = document.querySelector<HTMLElement>("#panel-title")!;
const timerTime = document.querySelector<HTMLElement>("#timer-time")!;
const phaseBadge = document.querySelector<HTMLElement>("#phase-badge")!;
const timerMessage = document.querySelector<HTMLElement>("#timer-message")!;
const progressTrack = document.querySelector<HTMLElement>(".progress-track")!;
const progressValue = document.querySelector<HTMLElement>("#progress-value")!;
const primaryButton = document.querySelector<HTMLButtonElement>("#timer-primary")!;
const secondaryButton = document.querySelector<HTMLButtonElement>("#timer-secondary")!;
const focusDuration = document.querySelector<HTMLInputElement>("#focus-duration")!;
const breakDuration = document.querySelector<HTMLInputElement>("#break-duration")!;
const soundEnabledInput = document.querySelector<HTMLInputElement>("#sound-enabled")!;
const timerNote = document.querySelector<HTMLElement>("#timer-note")!;
const appError = document.querySelector<HTMLElement>("#app-error")!;

let expanded = false;
let transitioning = false;
let busy = false;
let refreshTimeout: number | undefined;
let clockTimeout: number | undefined;
let timerSnapshot: TimerSnapshot | undefined;
let notificationPermission: NotificationPermission = "unknown";
let soundEnabled = soundEnabledInput.checked;
let audioContext: AudioContext | undefined;
let completionLoopTimeout: number | undefined;
let completionLoopActive = false;
const activeChimeNodes = new Set<{ oscillator: OscillatorNode; gain: GainNode }>();

function waitForHeightTransition(): Promise<void> {
  return new Promise((resolve) => {
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target !== island || event.propertyName !== "height") {
        return;
      }

      island.removeEventListener("transitionend", onTransitionEnd);
      resolve();
    };

    island.addEventListener("transitionend", onTransitionEnd);
  });
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return `${minutes.toString().padStart(2, "0")}:${remainder.toString().padStart(2, "0")}`;
}

function formatClock(date: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function phaseLabel(snapshot: TimerSnapshot): string {
  if (snapshot.phase === "running" && snapshot.mode === "break") {
    return "ISTIRAHAT";
  }

  return {
    ready: "SIAP",
    running: "FOKUS",
    paused: "DIJEDA",
    completed: "SELESAI",
  }[snapshot.phase];
}

function sessionTitle(snapshot: TimerSnapshot): string {
  if (snapshot.phase === "ready") {
    return "Pomodoro";
  }

  return snapshot.mode === "break" ? "Istirahat" : "Fokus";
}

function errorText(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.length > 0) {
    return error;
  }
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  return fallback;
}

function setError(message = ""): void {
  appError.textContent = message;
  appError.hidden = message.length === 0;
}

function setNote(message = ""): void {
  timerNote.textContent = message;
  timerNote.hidden = message.length === 0;
}

function updateClock(): void {
  const now = new Date();
  if (!timerSnapshot || timerSnapshot.phase === "ready") {
    compactTime.textContent = formatClock(now);
  }

  const millisecondsToNextMinute = 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds());
  clockTimeout = window.setTimeout(updateClock, millisecondsToNextMinute + 20);
}

function updateDurationInputs(snapshot: TimerSnapshot): void {
  if (document.activeElement !== focusDuration) {
    focusDuration.value = snapshot.focus_minutes.toString();
  }
  if (document.activeElement !== breakDuration) {
    breakDuration.value = snapshot.break_minutes.toString();
  }

  const locked = snapshot.phase === "running" || snapshot.phase === "paused";
  focusDuration.disabled = locked || busy;
  breakDuration.disabled = locked || busy;
}

function renderTimer(snapshot: TimerSnapshot): void {
  timerSnapshot = snapshot;
  const time = formatTime(snapshot.remaining_seconds);
  const percentage = Math.min(
    100,
    Math.max(
      0,
      ((snapshot.total_seconds - snapshot.remaining_seconds) / snapshot.total_seconds) * 100,
    ),
  );
  const label = phaseLabel(snapshot);

  compactCopy.hidden = snapshot.phase === "ready";
  compactTime.textContent =
    snapshot.phase === "ready"
      ? formatClock(new Date())
      : snapshot.phase === "completed"
        ? "00:00"
        : time;
  compactPhase.textContent = label;
  panelTitle.textContent = sessionTitle(snapshot);
  timerTime.textContent = time;
  timerTime.setAttribute("aria-label", `Sisa waktu ${time}`);
  phaseBadge.textContent = label;
  progressValue.style.setProperty("--progress", `${percentage}%`);
  progressTrack.setAttribute("aria-valuenow", Math.round(percentage).toString());
  updateDurationInputs(snapshot);

  switch (snapshot.phase) {
    case "ready":
      timerMessage.textContent = `Fokus ${snapshot.focus_minutes} menit, istirahat ${snapshot.break_minutes} menit.`;
      primaryButton.textContent = "Mulai fokus";
      secondaryButton.hidden = true;
      break;
    case "running":
      timerMessage.textContent =
        snapshot.mode === "focus"
          ? "Tetap fokus. Kamu bisa jeda kapan saja."
          : "Istirahat berjalan. Kamu bisa jeda kapan saja.";
      primaryButton.textContent = "Jeda";
      secondaryButton.textContent = "Reset";
      secondaryButton.hidden = false;
      break;
    case "paused":
      timerMessage.textContent =
        snapshot.mode === "break"
          ? "Istirahat dijeda. Lanjutkan saat siap."
          : "Sesi fokus dijeda. Lanjutkan saat siap.";
      primaryButton.textContent = "Lanjutkan";
      secondaryButton.textContent = "Reset";
      secondaryButton.hidden = false;
      break;
    case "completed":
      timerMessage.textContent =
        snapshot.mode === "focus" ? "Sesi fokus selesai." : "Waktu istirahat selesai.";
      primaryButton.textContent =
        snapshot.mode === "focus" ? "Mulai istirahat" : "Mulai fokus lagi";
      secondaryButton.textContent =
        snapshot.mode === "focus" ? "Sesi fokus baru" : "Selesai";
      secondaryButton.hidden = false;
      break;
  }

  primaryButton.disabled = busy;
  secondaryButton.disabled = busy;
  toggleButton.setAttribute(
    "aria-label",
    snapshot.phase === "ready" ? "Buka Pomodoro" : `Buka Pomodoro, ${label.toLowerCase()}`,
  );

  if (snapshot.phase !== "completed") {
    stopCompletionLoop();
  }

  if (snapshot.completion_event) {
    void handleCompletion(snapshot.completion_event);
  }
}

async function requestNotificationAccess(): Promise<void> {
  if (notificationPermission !== "unknown") {
    return;
  }

  try {
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === "granted";
    }

    notificationPermission = granted ? "granted" : "denied";
    if (!granted) {
      setNote("Notifikasi dinonaktifkan; status selesai tetap terlihat di Nadi.");
    }
  } catch {
    notificationPermission = "unavailable";
    setNote("Notifikasi Windows belum tersedia; status selesai tetap terlihat di Nadi.");
  }
}

async function prepareSound(): Promise<void> {
  if (!soundEnabled) {
    return;
  }

  audioContext ??= new AudioContext();
  await audioContext.resume();
}

function stopActiveChimeNodes(): void {
  const now = audioContext?.currentTime ?? 0;
  for (const node of activeChimeNodes) {
    try {
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setTargetAtTime(0.0001, now, 0.015);
      node.oscillator.stop(now + 0.05);
    } catch {
      try {
        node.oscillator.disconnect();
        node.gain.disconnect();
      } catch {
        // Ignore already-disconnected audio nodes.
      }
    }
  }
  activeChimeNodes.clear();
}

function stopCompletionLoop(): void {
  completionLoopActive = false;
  if (completionLoopTimeout !== undefined) {
    window.clearTimeout(completionLoopTimeout);
    completionLoopTimeout = undefined;
  }
  stopActiveChimeNodes();
}

async function playCompletionSound(): Promise<void> {
  if (!soundEnabled) {
    return;
  }

  await prepareSound();
  const context = audioContext!;
  const start = context.currentTime;

  // Longer two-phrase chime (~1.7s) so completion is unmistakable.
  const notes = [
    { frequency: 587.33, offset: 0, duration: 0.34 },
    { frequency: 783.99, offset: 0.16, duration: 0.34 },
    { frequency: 987.77, offset: 0.32, duration: 0.42 },
    { frequency: 783.99, offset: 0.72, duration: 0.3 },
    { frequency: 987.77, offset: 0.88, duration: 0.34 },
    { frequency: 1174.66, offset: 1.06, duration: 0.62 },
  ];

  notes.forEach(({ frequency, offset, duration }) => {
    const noteStart = start + offset;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const entry = { oscillator, gain };

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(0.12, noteStart + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);

    activeChimeNodes.add(entry);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + duration + 0.02);
    oscillator.addEventListener(
      "ended",
      () => {
        activeChimeNodes.delete(entry);
        oscillator.disconnect();
        gain.disconnect();
      },
      { once: true },
    );
  });
}

function scheduleNextCompletionChime(): void {
  if (!completionLoopActive || !soundEnabled || timerSnapshot?.phase !== "completed") {
    stopCompletionLoop();
    return;
  }

  completionLoopTimeout = window.setTimeout(() => {
    if (!completionLoopActive || !soundEnabled || timerSnapshot?.phase !== "completed") {
      stopCompletionLoop();
      return;
    }

    void playCompletionSound()
      .then(() => {
        scheduleNextCompletionChime();
      })
      .catch((error) => {
        stopCompletionLoop();
        setNote(errorText(error, "Suara selesai tidak dapat diputar."));
      });
  }, 2600);
}

async function startCompletionLoop(): Promise<void> {
  if (!soundEnabled || completionLoopActive) {
    return;
  }

  completionLoopActive = true;
  try {
    await playCompletionSound();
    scheduleNextCompletionChime();
  } catch (error) {
    stopCompletionLoop();
    setNote(errorText(error, "Suara selesai tidak dapat diputar."));
  }
}

async function handleCompletion(mode: TimerMode): Promise<void> {
  const title = mode === "focus" ? "Sesi fokus selesai" : "Waktu istirahat selesai";
  const body =
    mode === "focus"
      ? "Pilih untuk mulai istirahat atau sesi fokus baru."
      : "Pilih untuk mulai sesi fokus berikutnya.";

  if (notificationPermission === "granted") {
    try {
      sendNotification({ title: "Nadi", body: `${title}. ${body}` });
    } catch (error) {
      setNote(errorText(error, "Notifikasi Windows gagal dikirim."));
    }
  } else if (notificationPermission !== "unknown") {
    setNote("Notifikasi tidak tersedia; status selesai tetap terlihat di Nadi.");
  }

  await startCompletionLoop();
}

async function refreshTimer(): Promise<void> {
  try {
    const snapshot = await invoke<TimerSnapshot>("get_timer_state");
    renderTimer(snapshot);
    setError();

    if (snapshot.phase === "running") {
      refreshTimeout = window.setTimeout(() => {
        void refreshTimer();
      }, 1000);
    } else {
      refreshTimeout = undefined;
    }
  } catch (error) {
    setError(errorText(error, "Status timer tidak dapat dibaca."));
    refreshTimeout = undefined;
  }
}

function restartRefresh(snapshot: TimerSnapshot): void {
  if (refreshTimeout !== undefined) {
    window.clearTimeout(refreshTimeout);
    refreshTimeout = undefined;
  }

  renderTimer(snapshot);
  if (snapshot.phase === "running") {
    refreshTimeout = window.setTimeout(() => {
      void refreshTimer();
    }, 1000);
  }
}

async function runTimerAction(action: TimerAction, starting = false): Promise<void> {
  if (busy) {
    return;
  }

  busy = true;
  if (starting) {
    try {
      await prepareSound();
    } catch {
      setNote("Suara belum siap; timer tetap dapat digunakan.");
    }
    await requestNotificationAccess();
  }

  if (timerSnapshot) {
    updateDurationInputs(timerSnapshot);
  }
  primaryButton.disabled = true;
  secondaryButton.disabled = true;

  try {
    const snapshot = await invoke<TimerSnapshot>(action);
    busy = false;
    restartRefresh(snapshot);
    setError();
  } catch (error) {
    busy = false;
    if (timerSnapshot) {
      updateDurationInputs(timerSnapshot);
    }
    primaryButton.disabled = false;
    secondaryButton.disabled = false;
    setError(errorText(error, "Aksi timer gagal. Coba lagi."));
  }
}

async function saveDurations(): Promise<void> {
  const focusMinutes = Number(focusDuration.value);
  const breakMinutes = Number(breakDuration.value);

  if (
    !Number.isInteger(focusMinutes) ||
    focusMinutes < 1 ||
    focusMinutes > 120 ||
    !Number.isInteger(breakMinutes) ||
    breakMinutes < 1 ||
    breakMinutes > 30
  ) {
    setError("Fokus harus 1–120 menit dan istirahat 1–30 menit.");
    if (timerSnapshot) {
      updateDurationInputs(timerSnapshot);
    }
    return;
  }

  if (busy) {
    return;
  }

  busy = true;
  primaryButton.disabled = true;
  secondaryButton.disabled = true;
  try {
    const snapshot = await invoke<TimerSnapshot>("set_timer_durations", {
      focusMinutes,
      breakMinutes,
    });
    busy = false;
    restartRefresh(snapshot);
    setError();
  } catch (error) {
    busy = false;
    if (timerSnapshot) {
      updateDurationInputs(timerSnapshot);
    }
    primaryButton.disabled = false;
    secondaryButton.disabled = false;
    setError(errorText(error, "Durasi tidak dapat disimpan."));
  }
}

async function handlePrimaryAction(): Promise<void> {
  if (!timerSnapshot) {
    return;
  }

  switch (timerSnapshot.phase) {
    case "ready":
      await runTimerAction("start_focus_timer", true);
      break;
    case "running":
      await runTimerAction("pause_timer");
      break;
    case "paused":
      await runTimerAction("resume_timer", true);
      break;
    case "completed":
      stopCompletionLoop();
      await runTimerAction(
        timerSnapshot.mode === "focus" ? "start_break_timer" : "start_focus_timer",
        true,
      );
      break;
  }
}

async function handleSecondaryAction(): Promise<void> {
  if (!timerSnapshot) {
    return;
  }

  if (timerSnapshot.phase === "completed" && timerSnapshot.mode === "focus") {
    stopCompletionLoop();
    await runTimerAction("start_focus_timer", true);
    return;
  }

  stopCompletionLoop();
  await runTimerAction("reset_timer");
}

async function setExpanded(next: boolean): Promise<void> {
  if (next === expanded || transitioning) {
    return;
  }

  transitioning = true;
  setError();

  if (next) {
    try {
      await invoke("set_island_expanded", { expanded: true });
      expandedPanel.hidden = false;
      expandedPanel.setAttribute("aria-hidden", "false");
      const transitionFinished = waitForHeightTransition();
      window.requestAnimationFrame(() => {
        island.classList.add("is-expanded");
        toggleButton.setAttribute("aria-expanded", "true");
        expanded = true;
      });
      await transitionFinished;
      transitioning = false;
    } catch (error) {
      setError(errorText(error, "Island tidak dapat dibuka."));
      transitioning = false;
    }

    return;
  }

  island.classList.remove("is-expanded");
  toggleButton.setAttribute("aria-expanded", "false");
  expandedPanel.setAttribute("aria-hidden", "true");
  expanded = false;

  try {
    await waitForHeightTransition();
    expandedPanel.hidden = true;
    await invoke("set_island_expanded", { expanded: false });
  } catch (error) {
    setError(errorText(error, "Ukuran island tidak dapat dipulihkan."));
  } finally {
    transitioning = false;
  }
}

toggleButton.addEventListener("click", () => {
  void setExpanded(!expanded);
});

primaryButton.addEventListener("click", () => {
  void handlePrimaryAction();
});

secondaryButton.addEventListener("click", () => {
  void handleSecondaryAction();
});

focusDuration.addEventListener("change", () => {
  void saveDurations();
});

breakDuration.addEventListener("change", () => {
  void saveDurations();
});

soundEnabledInput.addEventListener("change", () => {
  soundEnabled = soundEnabledInput.checked;
  if (!soundEnabled) {
    stopCompletionLoop();
    return;
  }

  void prepareSound().catch(() => {
    setNote("Suara belum siap; timer tetap dapat digunakan.");
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && expanded) {
    void setExpanded(false);
  }
});

if (clockTimeout !== undefined) {
  window.clearTimeout(clockTimeout);
}
updateClock();
void refreshTimer();
