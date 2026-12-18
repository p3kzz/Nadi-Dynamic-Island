import { invoke } from "@tauri-apps/api/core";
import { initHub } from "./features/hub/hub";
import { initLyrics } from "./features/lyrics/lyrics";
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

function updateCompactBar(): void {
  const now = new Date();
  const musicPlaying = Boolean(latestMedia?.available && latestMedia.status === "playing");

  if (latestTimer && latestTimer.phase !== "ready") {
    const label = phaseLabel(latestTimer);
    compactCopy.hidden = false;
    compactPhase.textContent = label;
    compactMusicDot.hidden = !musicPlaying;
    compactTime.textContent =
      latestTimer.phase === "completed" ? "00:00" : formatTime(latestTimer.remaining_seconds);
    toggleButton.setAttribute("aria-label", `Buka Nadi, ${label.toLowerCase()}`);
    return;
  }

  if (musicPlaying && latestMedia) {
    compactCopy.hidden = false;
    compactPhase.textContent = latestMedia.title || "Spotify";
    compactMusicDot.hidden = false;
    compactTime.textContent = formatClock(now);
    toggleButton.setAttribute(
      "aria-label",
      `Buka Nadi, memutar ${latestMedia.title || "Spotify"}`,
    );
    return;
  }

  compactCopy.hidden = true;
  compactMusicDot.hidden = true;
  compactTime.textContent = formatClock(now);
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

const lyricsController = initLyrics({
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
    lyricsController.setMediaSnapshot(snapshot);
  },
  onPositionChange: (positionMs) => {
    lyricsController.setPositionMs(positionMs);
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
  lyricsController.setViewActive(nextView === "lyrics");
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
    lyricsController.setViewActive(initialView === "lyrics");

    try {
      await invoke("set_island_view", { expanded: true, view: initialView });
      expandedPanel.hidden = false;
      expandedPanel.setAttribute("aria-hidden", "false");
      const transitionFinished = waitForHeightTransition();
      window.requestAnimationFrame(() => {
        island.classList.add("is-expanded");
        toggleButton.setAttribute("aria-expanded", "true");
        expanded = true;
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
  lyricsController.setViewActive(false);
  island.classList.remove("is-expanded");
  toggleButton.setAttribute("aria-expanded", "false");
  expandedPanel.setAttribute("aria-hidden", "true");
  expanded = false;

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
  if (event.key === "Escape" && expanded) {
    void setExpanded(false);
  }
});

if (clockTimeout !== undefined) {
  window.clearTimeout(clockTimeout);
}
updateClock();
void timerController.refresh();
void musicController.refresh();
