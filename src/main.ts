import { invoke } from "@tauri-apps/api/core";
import { initGreeting } from "./features/greeting/greeting";
import { initHub } from "./features/hub/hub";
import { initLyrics, type LyricsController } from "./features/lyrics/lyrics";
import { initMusic } from "./features/music/music";
import { initPrayer, type PrayerController } from "./features/prayer/prayer";
import { initTimer, phaseLabel } from "./features/timer/timer";
import { initTodo } from "./features/todo/todo";
import { errorText, formatClock, formatTime } from "./shared/format";
import type { IslandView, MediaSnapshot, TimerSnapshot } from "./shared/types";

const island = document.querySelector<HTMLElement>("#island")!;
const toggleButton = document.querySelector<HTMLButtonElement>("#island-toggle")!;
const expandedPanel = document.querySelector<HTMLElement>("#expanded-panel")!;
const compactCopy = document.querySelector<HTMLElement>("#compact-copy")!;
const compactPhase = document.querySelector<HTMLElement>("#compact-phase")!;
const compactPhaseText = document.querySelector<HTMLElement>("#compact-phase-text")!;
const compactMusicDot = document.querySelector<HTMLElement>("#compact-music-dot")!;
const compactTime = document.querySelector<HTMLElement>("#compact-time")!;

const viewHub = document.querySelector<HTMLElement>("#view-hub")!;
const viewTimer = document.querySelector<HTMLElement>("#view-timer")!;
const viewMusic = document.querySelector<HTMLElement>("#view-music")!;
const viewLyrics = document.querySelector<HTMLElement>("#view-lyrics")!;
const viewTodo = document.querySelector<HTMLElement>("#view-todo")!;
const viewPrayer = document.querySelector<HTMLElement>("#view-prayer")!;
const viewDock = document.querySelector<HTMLElement>("#view-dock")!;
const dockHub = document.querySelector<HTMLButtonElement>("#dock-hub")!;
const dockTimer = document.querySelector<HTMLButtonElement>("#dock-timer")!;
const dockMusic = document.querySelector<HTMLButtonElement>("#dock-music")!;
const dockLyrics = document.querySelector<HTMLButtonElement>("#dock-lyrics")!;
const dockTodo = document.querySelector<HTMLButtonElement>("#dock-todo")!;
const dockPrayer = document.querySelector<HTMLButtonElement>("#dock-prayer")!;

let expanded = false;
let activeView: IslandView = "hub";
let lastView: IslandView = "hub";
let transitioning = false;
let clockTimeout: number | undefined;
let latestTimer: TimerSnapshot | undefined;
let latestMedia: MediaSnapshot | undefined;
let pendingTodos = 0;
let prayerController: PrayerController | undefined;
let lyricsController: LyricsController | undefined;

const greeting = initGreeting({ onEnd: () => updateCompactBar() });

function waitForHeightTransition(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      island.removeEventListener("transitionend", onTransitionEnd);
      window.clearTimeout(fallbackTimer);
      resolve();
    };

    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === island && event.propertyName === "height") {
        finish();
      }
    };

    const fallbackTimer = window.setTimeout(finish, 360);
    island.addEventListener("transitionend", onTransitionEnd);
  });
}

function applyViewDom(view: IslandView): void {
  activeView = view;
  island.classList.remove(
    "is-view-hub",
    "is-view-timer",
    "is-view-music",
    "is-view-lyrics",
    "is-view-todo",
    "is-view-prayer",
  );
  island.classList.add(`is-view-${view}`);

  viewHub.hidden = view !== "hub";
  viewTimer.hidden = view !== "timer";
  viewMusic.hidden = view !== "music";
  viewLyrics.hidden = view !== "lyrics";
  viewTodo.hidden = view !== "todo";
  viewPrayer.hidden = view !== "prayer";

  viewDock.hidden = view === "hub";
  dockHub.classList.toggle("is-active", view === "hub");
  dockTimer.classList.toggle("is-active", view === "timer");
  dockMusic.classList.toggle("is-active", view === "music");
  dockLyrics.classList.toggle("is-active", view === "lyrics");
  dockTodo.classList.toggle("is-active", view === "todo");
  dockPrayer.classList.toggle("is-active", view === "prayer");
}

let overflowMeasureFrame: number | undefined;
let karaokeFrame: number | undefined;
let currentCompactText = "";
let compactPhaseLyric = false;
let currentLyricProgress = "";
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function prefersReducedMotion(): boolean {
  return reducedMotionQuery.matches;
}

function writeLyricProgress(progress: number): void {
  const safe = Number.isFinite(progress) ? progress : 0;
  const value = Math.min(1, Math.max(0, safe)).toFixed(4);
  if (currentLyricProgress === value) {
    return;
  }
  currentLyricProgress = value;
  compactPhase.style.setProperty("--lyric-progress", value);
}

function applyLyricProgress(progress: number): void {
  writeLyricProgress(prefersReducedMotion() ? 1 : progress);
}

function clearLyricProgress(): void {
  currentLyricProgress = "";
  compactPhase.style.removeProperty("--lyric-progress");
}

function clearLyricOverflow(): void {
  if (overflowMeasureFrame !== undefined) {
    window.cancelAnimationFrame(overflowMeasureFrame);
    overflowMeasureFrame = undefined;
  }
  compactPhase.classList.remove("is-overflow");
  compactPhase.style.removeProperty("--lyric-shift");
  compactPhase.style.removeProperty("--lyric-duration");
}

function measureLyricOverflow(retry: boolean): void {
  overflowMeasureFrame = undefined;

  if (
    !compactPhase.classList.contains("is-lyric") ||
    !island.classList.contains("is-compact-music")
  ) {
    return;
  }

  const available = compactPhase.clientWidth;
  const content = compactPhaseText.scrollWidth;
  const notReady = available <= 0 || (content <= 0 && compactPhaseText.textContent !== "");

  if (notReady) {
    if (!retry) {
      // Layout can trail the class toggle by one frame; re-measure once instead of polling.
      overflowMeasureFrame = window.requestAnimationFrame(() => {
        measureLyricOverflow(true);
      });
      return;
    }
  }

  if (notReady || content <= available + 1) {
    compactPhase.classList.remove("is-overflow");
    compactPhase.style.removeProperty("--lyric-shift");
    compactPhase.style.removeProperty("--lyric-duration");
    return;
  }

  const shift = Math.ceil(content - available);
  const duration = Math.max(4, +(shift / 38 + 2.2).toFixed(2));
  compactPhase.style.setProperty("--lyric-shift", `-${shift}px`);
  compactPhase.style.setProperty("--lyric-duration", `${duration}s`);
  compactPhase.classList.add("is-overflow");
}

function stopKaraokeLoop(): void {
  if (karaokeFrame !== undefined) {
    window.cancelAnimationFrame(karaokeFrame);
    karaokeFrame = undefined;
  }
}

function isCompactLyricVisible(): boolean {
  const musicPlaying = Boolean(latestMedia?.available && latestMedia.status === "playing");
  if (
    expanded ||
    greeting.isActive() ||
    (latestTimer && latestTimer.phase !== "ready") ||
    !musicPlaying
  ) {
    return false;
  }
  return (
    compactPhaseLyric &&
    island.classList.contains("is-compact-music") &&
    island.classList.contains("is-compact-lyric") &&
    compactPhase.classList.contains("is-lyric")
  );
}

function tickKaraoke(): void {
  karaokeFrame = undefined;
  if (!isCompactLyricVisible()) {
    return;
  }
  if (prefersReducedMotion()) {
    writeLyricProgress(1);
    return;
  }

  const karaoke = lyricsController?.getCompactKaraoke() ?? null;
  if (!karaoke) {
    return;
  }
  if (!compactPhaseLyric || karaoke.text !== currentCompactText) {
    // Swap the line on the same animation frame the position crosses its start
    // timestamp; waiting for the ~1 s position ticker left the outgoing line
    // frozen and delayed the next line's reveal.
    setCompactPhase(karaoke.text, true, karaoke.progress);
    toggleButton.setAttribute("aria-label", `Buka Nadi, lirik: ${karaoke.text}`);
  } else {
    writeLyricProgress(karaoke.progress);
  }
  karaokeFrame = window.requestAnimationFrame(tickKaraoke);
}

function syncKaraokeLoop(): void {
  const visible = isCompactLyricVisible();
  if (!visible || prefersReducedMotion()) {
    stopKaraokeLoop();
    if (visible && prefersReducedMotion()) {
      writeLyricProgress(1);
    }
    return;
  }
  if (karaokeFrame === undefined) {
    karaokeFrame = window.requestAnimationFrame(tickKaraoke);
  }
}

function setCompactPhase(text: string, lyric: boolean, progress = 0): void {
  if (!lyric) {
    stopKaraokeLoop();
    if (
      compactPhaseLyric ||
      currentCompactText !== text ||
      compactPhaseText.childElementCount > 0
    ) {
      compactPhaseText.textContent = text;
    }
    currentCompactText = text;
    compactPhaseLyric = false;
    clearLyricOverflow();
    clearLyricProgress();
    compactPhase.classList.remove("is-lyric");
    return;
  }

  const textChanged = !compactPhaseLyric || currentCompactText !== text;
  if (!textChanged) {
    // Same line: keep layers, line-in animation, and marquee untouched; only advance the fill.
    applyLyricProgress(progress);
    return;
  }

  // New line: dark base in flow + absolute bright fill clipped by --lyric-progress.
  const base = document.createElement("span");
  base.className = "lyric-text-base";
  base.textContent = text;
  const fill = document.createElement("span");
  fill.className = "lyric-text-fill";
  fill.setAttribute("aria-hidden", "true");
  fill.textContent = text;
  compactPhaseText.replaceChildren(base, fill);

  currentCompactText = text;
  compactPhaseLyric = true;

  clearLyricOverflow();
  applyLyricProgress(progress);

  if (compactPhase.classList.contains("is-lyric")) {
    // Restart both the line-in and marquee animations on a new line.
    compactPhase.classList.remove("is-lyric");
    void compactPhase.offsetWidth;
  }
  compactPhase.classList.add("is-lyric");
  measureLyricOverflow(false);
}

reducedMotionQuery.addEventListener("change", () => {
  if (!compactPhaseLyric) {
    return;
  }
  if (prefersReducedMotion()) {
    stopKaraokeLoop();
    writeLyricProgress(1);
    return;
  }
  const karaoke = lyricsController?.getCompactKaraoke() ?? null;
  if (karaoke && karaoke.text === currentCompactText) {
    applyLyricProgress(karaoke.progress);
  }
  syncKaraokeLoop();
});

function updateCompactBar(): void {
  const now = new Date();
  const musicPlaying = Boolean(latestMedia?.available && latestMedia.status === "playing");
  lyricsController?.setCompactMode(!expanded && musicPlaying);

  const timerActive = Boolean(latestTimer && latestTimer.phase !== "ready");
  const greetingActive = !expanded && greeting.isActive();
  const compactMusic = !expanded && !greetingActive && !timerActive && musicPlaying;

  island.classList.toggle("is-compact-music", compactMusic);
  if (!compactMusic) {
    island.classList.remove("is-compact-lyric");
  }

  if (greetingActive) {
    const message = greeting.getMessage();
    compactCopy.hidden = false;
    compactTime.hidden = true;
    compactMusicDot.hidden = true;
    setCompactPhase(message, false);
    toggleButton.setAttribute("aria-label", `Buka Nadi, ${message}`);
    return;
  }

  if (timerActive && latestTimer) {
    const label = phaseLabel(latestTimer);
    compactCopy.hidden = false;
    compactTime.hidden = false;
    compactMusicDot.hidden = !musicPlaying;
    compactTime.textContent =
      latestTimer.phase === "completed" ? "00:00" : formatTime(latestTimer.remaining_seconds);
    setCompactPhase(label, false);
    toggleButton.setAttribute("aria-label", `Buka Nadi, ${label.toLowerCase()}`);
    return;
  }

  if (musicPlaying && latestMedia) {
    const title = latestMedia.title || "Spotify";

    if (compactMusic) {
      compactCopy.hidden = false;
      compactTime.hidden = true;
      compactMusicDot.hidden = true;
      const karaoke = lyricsController?.getCompactKaraoke() ?? null;
      if (karaoke) {
        island.classList.add("is-compact-lyric");
        setCompactPhase(karaoke.text, true, karaoke.progress);
        toggleButton.setAttribute("aria-label", `Buka Nadi, lirik: ${karaoke.text}`);
        syncKaraokeLoop();
      } else {
        island.classList.remove("is-compact-lyric");
        setCompactPhase(title, false);
        toggleButton.setAttribute("aria-label", `Buka Nadi, memutar ${title}`);
      }
      return;
    }

    island.classList.remove("is-compact-lyric");
    compactCopy.hidden = false;
    compactTime.hidden = false;
    compactTime.textContent = formatClock(now);
    compactMusicDot.hidden = false;
    setCompactPhase(title, false);
    toggleButton.setAttribute("aria-label", `Buka Nadi, memutar ${title}`);
    return;
  }

  compactCopy.hidden = true;
  compactTime.hidden = false;
  compactTime.textContent = formatClock(now);
  compactMusicDot.hidden = true;
  setCompactPhase("", false);
  toggleButton.setAttribute("aria-label", "Buka Nadi Hub");
}

const hubController = initHub({
  onOpenView: (view) => {
    void switchView(view);
  },
  onClose: () => {
    void setExpanded(false);
  },
});

function updateHubStatus(): void {
  hubController.updateStatus(
    latestTimer,
    latestMedia,
    pendingTodos,
    prayerController?.getNextPrayerSummary() ?? null,
  );
}

const timerController = initTimer({
  onBack: () => {
    void switchView("hub");
  },
  onStateChange: (snapshot) => {
    latestTimer = snapshot;
    updateCompactBar();
    updateHubStatus();
  },
});

lyricsController = initLyrics({
  onBack: () => {
    void switchView("music");
  },
});

const musicController = initMusic({
  onBack: () => {
    void switchView("hub");
  },
  onOpenLyrics: () => {
    void switchView("lyrics");
  },
  onStateChange: (snapshot) => {
    latestMedia = snapshot;
    updateCompactBar();
    updateHubStatus();
    lyricsController?.setMediaSnapshot(snapshot);
  },
  onPositionChange: (positionMs) => {
    lyricsController?.setPositionMs(positionMs);
    updateCompactBar();
  },
});

const todoController = initTodo({
  onBack: () => {
    void switchView("hub");
  },
  onStateChange: (pending) => {
    pendingTodos = pending;
    updateHubStatus();
  },
});

prayerController = initPrayer({
  onBack: () => {
    void switchView("hub");
  },
  onAdhanTrigger: () => {
    if (expanded) {
      void switchView("prayer");
    }
  },
  onStateChange: () => {
    updateHubStatus();
  },
});

pendingTodos = todoController.getPendingCount();
updateHubStatus();

function updateClock(): void {
  const now = new Date();
  updateCompactBar();
  hubController.updateClock(now);
  updateHubStatus();

  const millisecondsToNextMinute = 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds());
  clockTimeout = window.setTimeout(updateClock, millisecondsToNextMinute + 20);
}

async function switchView(nextView: IslandView): Promise<void> {
  if (!expanded || transitioning || nextView === activeView) {
    return;
  }

  lastView = nextView;
  applyViewDom(nextView);
  musicController.setViewActive(nextView === "music");
  lyricsController?.setViewActive(nextView === "lyrics");
  if (nextView === "todo") {
    todoController.focusInput();
  }

  try {
    await invoke("set_island_view", { expanded: true, view: nextView });
  } catch (error) {
    timerController.setError(errorText(error, "Ukuran tampilan tidak dapat diubah."));
  }
}

async function setExpanded(next: boolean): Promise<void> {
  if (next === expanded || transitioning) {
    return;
  }

  transitioning = true;
  timerController.setError();

  if (next) {
    const initialView: IslandView =
      latestTimer?.phase === "completed"
        ? "timer"
        : prayerController?.isAdhanPlaying()
          ? "prayer"
          : lastView;
    applyViewDom(initialView);
    musicController.setViewActive(initialView === "music");
    lyricsController?.setViewActive(initialView === "lyrics");

    try {
      await invoke("set_island_view", { expanded: true, view: initialView });
      expandedPanel.hidden = false;
      expandedPanel.setAttribute("aria-hidden", "false");
      const transitionFinished = waitForHeightTransition();
      window.requestAnimationFrame(() => {
        island.classList.add("is-expanded");
        toggleButton.setAttribute("aria-expanded", "true");
        expanded = true;
        lyricsController?.setCompactMode(false);
        updateCompactBar();
      });
      await transitionFinished;
      if (initialView === "todo") {
        todoController.focusInput();
      }
    } catch (error) {
      timerController.setError(errorText(error, "Island tidak dapat dibuka."));
    } finally {
      transitioning = false;
    }

    return;
  }

  musicController.setViewActive(false);
  lyricsController?.setViewActive(false);
  island.classList.remove("is-expanded");
  toggleButton.setAttribute("aria-expanded", "false");
  expandedPanel.setAttribute("aria-hidden", "true");
  expanded = false;
  const musicPlaying = Boolean(latestMedia?.available && latestMedia.status === "playing");
  lyricsController?.setCompactMode(!expanded && musicPlaying);
  updateCompactBar();

  try {
    await waitForHeightTransition();
    expandedPanel.hidden = true;
    island.classList.remove(
      "is-view-hub",
      "is-view-timer",
      "is-view-music",
      "is-view-lyrics",
      "is-view-todo",
      "is-view-prayer",
    );
    await invoke("set_island_view", { expanded: false, view: activeView });
  } catch (error) {
    timerController.setError(errorText(error, "Ukuran island tidak dapat dipulihkan."));
  } finally {
    transitioning = false;
  }
}

toggleButton.addEventListener("click", () => {
  greeting.dismiss();
  void setExpanded(!expanded);
});

dockHub.addEventListener("click", () => {
  void switchView("hub");
});

dockTimer.addEventListener("click", () => {
  void switchView("timer");
});

dockMusic.addEventListener("click", () => {
  void switchView("music");
});

dockLyrics.addEventListener("click", () => {
  void switchView("lyrics");
});

dockTodo.addEventListener("click", () => {
  void switchView("todo");
});

dockPrayer.addEventListener("click", () => {
  void switchView("prayer");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    greeting.dismiss();
    if (expanded) {
      void setExpanded(false);
    }
  }
});

document.documentElement.dataset.inputModality = "pointer";
document.addEventListener(
  "pointerdown",
  () => {
    document.documentElement.dataset.inputModality = "pointer";
  },
  true,
);
document.addEventListener(
  "keydown",
  () => {
    document.documentElement.dataset.inputModality = "keyboard";
  },
  true,
);

if (clockTimeout !== undefined) {
  window.clearTimeout(clockTimeout);
}
updateClock();
void timerController.refresh();
void musicController.refresh();
