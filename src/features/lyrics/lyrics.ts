import { invoke } from "@tauri-apps/api/core";
import { errorText } from "../../shared/format";
import type { LyricsSnapshot, MediaSnapshot } from "../../shared/types";

export interface LyricsController {
  setViewActive: (active: boolean) => void;
  setMediaSnapshot: (snapshot: MediaSnapshot) => void;
  setPositionMs: (positionMs: number) => void;
}

interface LyricsOptions {
  onBack: () => void;
}

function trackKeyFor(snapshot?: MediaSnapshot): string {
  if (!snapshot?.available) {
    return "";
  }
  const title = snapshot.title.trim();
  const artist = snapshot.artist.trim();
  if (!title && !artist) {
    return "";
  }
  return `${artist}\u0000${title}`;
}

export function initLyrics(options: LyricsOptions): LyricsController {
  const backButton = document.querySelector<HTMLButtonElement>("#lyrics-back")!;
  const trackEl = document.querySelector<HTMLElement>("#lyrics-track")!;
  const bodyEl = document.querySelector<HTMLElement>("#lyrics-body")!;
  const linesEl = document.querySelector<HTMLElement>("#lyrics-lines")!;
  const stateEl = document.querySelector<HTMLElement>("#lyrics-state")!;

  let active = false;
  let latestMedia: MediaSnapshot | undefined;
  let currentPositionMs = 0;
  let cachedKey = "";
  let cachedLyrics: LyricsSnapshot | undefined;
  let inFlightKey = "";
  let requestSeq = 0;
  let lineElements: HTMLElement[] = [];
  let activeLineIndex = -1;

  function showState(message: string): void {
    linesEl.innerHTML = "";
    lineElements = [];
    activeLineIndex = -1;
    stateEl.textContent = message;
    stateEl.hidden = false;
    bodyEl.scrollTop = 0;
  }

  function renderLines(snapshot: LyricsSnapshot): void {
    stateEl.hidden = true;
    stateEl.textContent = "";
    linesEl.innerHTML = "";
    lineElements = [];
    activeLineIndex = -1;

    const fragment = document.createDocumentFragment();
    for (const line of snapshot.lines) {
      const p = document.createElement("p");
      p.className = "lyric-line";
      p.textContent = line.text;
      fragment.appendChild(p);
      lineElements.push(p);
    }

    linesEl.appendChild(fragment);
    bodyEl.scrollTop = 0;
    syncActiveLine(true);
  }

  function syncActiveLine(instant = false): void {
    if (!active || !cachedLyrics?.synced || cachedLyrics.lines.length === 0) {
      return;
    }

    let nextIndex = -1;
    for (let i = 0; i < cachedLyrics.lines.length; i += 1) {
      const timeMs = cachedLyrics.lines[i].time_ms;
      if (timeMs !== null && timeMs <= currentPositionMs) {
        nextIndex = i;
      } else if (timeMs !== null && timeMs > currentPositionMs) {
        break;
      }
    }

    if (nextIndex === activeLineIndex) {
      return;
    }

    if (activeLineIndex >= 0 && lineElements[activeLineIndex]) {
      lineElements[activeLineIndex].classList.remove("is-active");
    }

    activeLineIndex = nextIndex;
    if (activeLineIndex >= 0 && lineElements[activeLineIndex]) {
      const activeEl = lineElements[activeLineIndex];
      activeEl.classList.add("is-active");
      activeEl.scrollIntoView({
        block: "center",
        behavior: instant ? "auto" : "smooth",
      });
    }
  }

  function renderLyricsResult(snapshot: LyricsSnapshot): void {
    if (snapshot.instrumental) {
      showState(snapshot.message || "Lagu ini instrumental.");
      return;
    }

    if (!snapshot.found || snapshot.lines.length === 0) {
      showState(snapshot.message || "Lirik tidak ditemukan untuk lagu ini.");
      return;
    }

    renderLines(snapshot);
  }

  function updateTrackHeader(snapshot?: MediaSnapshot): void {
    const title = snapshot?.title.trim() || "";
    const artist = snapshot?.artist.trim() || "";
    if (!snapshot?.available || (!title && !artist)) {
      trackEl.textContent = "";
      return;
    }
    trackEl.textContent = artist ? `${title} — ${artist}` : title;
  }

  async function ensureLyricsLoaded(): Promise<void> {
    const key = trackKeyFor(latestMedia);
    if (!key || !latestMedia) {
      cachedKey = "";
      cachedLyrics = undefined;
      showState("Putar lagu di Spotify untuk melihat lirik.");
      return;
    }

    if (key === cachedKey && cachedLyrics) {
      renderLyricsResult(cachedLyrics);
      return;
    }

    if (key === inFlightKey) {
      return;
    }

    inFlightKey = key;
    const seq = ++requestSeq;
    showState("Mencari lirik...");

    try {
      const result = await invoke<LyricsSnapshot>("get_lyrics", {
        artist: latestMedia.artist.trim(),
        title: latestMedia.title.trim(),
        durationSeconds:
          latestMedia.timeline_available && latestMedia.duration_seconds > 0
            ? latestMedia.duration_seconds
            : null,
      });

      if (seq !== requestSeq || trackKeyFor(latestMedia) !== key) {
        return;
      }

      cachedKey = key;
      cachedLyrics = result;
      renderLyricsResult(result);
    } catch (error) {
      if (seq !== requestSeq || trackKeyFor(latestMedia) !== key) {
        return;
      }
      showState(errorText(error, "Lirik tidak dapat dimuat."));
    } finally {
      if (seq === requestSeq) {
        inFlightKey = "";
      }
    }
  }

  function setViewActive(nextActive: boolean): void {
    if (active === nextActive) {
      return;
    }

    active = nextActive;
    if (active) {
      updateTrackHeader(latestMedia);
      void ensureLyricsLoaded();
    }
  }

  function setMediaSnapshot(snapshot: MediaSnapshot): void {
    const prevKey = trackKeyFor(latestMedia);
    const nextKey = trackKeyFor(snapshot);
    latestMedia = snapshot;
    updateTrackHeader(snapshot);

    if (nextKey !== prevKey) {
      cachedKey = "";
      cachedLyrics = undefined;
      inFlightKey = "";
      if (active) {
        void ensureLyricsLoaded();
      }
    }
  }

  function setPositionMs(positionMs: number): void {
    currentPositionMs = positionMs;
    syncActiveLine(false);
  }

  backButton.addEventListener("click", () => {
    options.onBack();
  });

  return {
    setViewActive,
    setMediaSnapshot,
    setPositionMs,
  };
}
