import { invoke } from "@tauri-apps/api/core";
import { errorText } from "../../shared/format";
import type { LyricsLine, LyricsSnapshot, MediaSnapshot } from "../../shared/types";

export interface LyricsController {
  setViewActive: (active: boolean) => void;
  setMediaSnapshot: (snapshot: MediaSnapshot) => void;
  setPositionMs: (positionMs: number) => void;
  setCompactMode: (active: boolean) => void;
  getCompactLine: () => string | null;
  getCompactKaraoke: () => { text: string; progress: number } | null;
}

interface LyricsOptions {
  onBack: () => void;
}

// LRC timestamps only mark line starts. Estimate how long the line takes to sing
// at a natural lyric pace (~5-6 characters/s including spaces), clamped so short
// lines stay readable and long lines do not trail into instrumental gaps.
const LINE_ESTIMATE_MS_PER_CHAR = 180;
const LINE_ESTIMATE_MIN_MS = 1200;
const LINE_ESTIMATE_MAX_MS = 6500;
// If the next line follows before that estimate ends, finish the reveal at 90%
// of the line interval so the full bright line is visible briefly before swapping.
const LINE_REVEAL_FINISH_FRACTION = 0.9;
const LINE_END_DURATION_MARGIN_MS = 300;
const LINE_END_MIN_SPAN_MS = 500;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  let compactMode = false;
  let latestMedia: MediaSnapshot | undefined;
  let currentPositionMs = 0;
  let positionAnchorMs = 0;
  let positionAnchorAt = performance.now();
  let cachedKey = "";
  let cachedLyrics: LyricsSnapshot | undefined;
  let failedKey = "";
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
      if (active) {
        showState("Putar lagu di Spotify untuk melihat lirik.");
      }
      return;
    }

    if (key === cachedKey && cachedLyrics) {
      if (active) {
        renderLyricsResult(cachedLyrics);
      }
      return;
    }

    // Background (compact bar) fetches never retry a track that already failed;
    // opening the full lyrics view explicitly retries and surfaces the error there.
    if (!active && failedKey === key) {
      return;
    }
    if (active && failedKey === key) {
      failedKey = "";
    }

    if (key === inFlightKey) {
      if (active) {
        showState("Mencari lirik...");
      }
      return;
    }

    inFlightKey = key;
    const seq = ++requestSeq;
    if (active) {
      showState("Mencari lirik...");
    }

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
      if (failedKey === key) {
        failedKey = "";
      }
      if (active) {
        renderLyricsResult(result);
      }
    } catch (error) {
      if (seq !== requestSeq || trackKeyFor(latestMedia) !== key) {
        return;
      }
      failedKey = key;
      if (active) {
        showState(errorText(error, "Lirik tidak dapat dimuat."));
      }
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

  function setCompactMode(nextActive: boolean): void {
    if (compactMode === nextActive) {
      return;
    }

    compactMode = nextActive;
    if (compactMode) {
      void ensureLyricsLoaded();
    }
  }

  function getSmoothPositionMs(): number {
    const playing = Boolean(latestMedia?.available && latestMedia.status === "playing");
    let positionMs =
      positionAnchorMs + (playing ? Math.max(0, performance.now() - positionAnchorAt) : 0);
    if (latestMedia?.timeline_available && latestMedia.duration_seconds > 0) {
      positionMs = Math.min(positionMs, latestMedia.duration_seconds * 1000);
    }
    return Math.max(0, positionMs);
  }

  function getActiveCompactLyric(
    positionMs: number,
  ): { line: LyricsLine; text: string } | null {
    if (
      !cachedLyrics ||
      !cachedLyrics.found ||
      !cachedLyrics.synced ||
      cachedLyrics.instrumental ||
      cachedLyrics.lines.length === 0
    ) {
      return null;
    }

    const key = trackKeyFor(latestMedia);
    if (!key || !cachedKey || cachedKey !== key) {
      return null;
    }

    let activeLine: LyricsLine | undefined;
    for (const line of cachedLyrics.lines) {
      if (line.time_ms !== null && line.time_ms <= positionMs) {
        activeLine = line;
      }
    }

    const text = activeLine?.text.trim() ?? "";
    if (!activeLine || text.length === 0) {
      return null;
    }
    return { line: activeLine, text };
  }

  function getCompactLine(): string | null {
    return getActiveCompactLyric(currentPositionMs)?.text ?? null;
  }

  function getCompactKaraoke(): { text: string; progress: number } | null {
    if (!cachedLyrics || cachedLyrics.lines.length === 0) {
      return null;
    }

    const smoothPositionMs = getSmoothPositionMs();
    const active = getActiveCompactLyric(smoothPositionMs);
    if (!active || active.line.time_ms === null) {
      return null;
    }

    const charCount = Array.from(active.text).length;
    if (charCount === 0) {
      return null;
    }

    const lineStart = active.line.time_ms;
    let nextTimeMs: number | null = null;
    for (const line of cachedLyrics.lines) {
      if (line.time_ms === null || line.time_ms <= lineStart) {
        continue;
      }
      if (nextTimeMs === null || line.time_ms < nextTimeMs) {
        nextTimeMs = line.time_ms;
      }
    }

    const estimatedDurationMs = clamp(
      charCount * LINE_ESTIMATE_MS_PER_CHAR,
      LINE_ESTIMATE_MIN_MS,
      LINE_ESTIMATE_MAX_MS,
    );
    const estimatedEndMs = lineStart + estimatedDurationMs;
    let lineEndMs = estimatedEndMs;
    if (nextTimeMs !== null) {
      const nextLineFractionEndMs =
        lineStart + (nextTimeMs - lineStart) * LINE_REVEAL_FINISH_FRACTION;
      lineEndMs = Math.min(lineEndMs, nextLineFractionEndMs);
    }

    if (latestMedia?.timeline_available && latestMedia.duration_seconds > 0) {
      const cappedEndMs = latestMedia.duration_seconds * 1000 - LINE_END_DURATION_MARGIN_MS;
      if (cappedEndMs > lineStart + LINE_END_MIN_SPAN_MS) {
        lineEndMs = Math.min(lineEndMs, cappedEndMs);
      }
    }

    const span = lineEndMs - lineStart;
    const raw = span > 0 ? clamp((smoothPositionMs - lineStart) / span, 0, 1) : 1;
    const revealedChars = raw >= 1 ? charCount : Math.floor(raw * charCount);
    const progress = revealedChars / charCount;

    return { text: active.text, progress };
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
      if (active || compactMode) {
        void ensureLyricsLoaded();
      }
    } else if (compactMode && !active) {
      void ensureLyricsLoaded();
    }
  }

  function setPositionMs(positionMs: number): void {
    positionAnchorMs = positionMs;
    positionAnchorAt = performance.now();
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
    setCompactMode,
    getCompactLine,
    getCompactKaraoke,
  };
}
