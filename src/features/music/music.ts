import { invoke } from "@tauri-apps/api/core";
import { errorText, formatTime } from "../../shared/format";
import type { MediaSnapshot } from "../../shared/types";

const ACTIVE_POLL_MS = 2000;
const BACKGROUND_POLL_MS = 5000;

const PLAY_ICON =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3.5 12.5 8 5 12.5V3.5Z" /></svg>';
const PAUSE_ICON =
  '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.2 3.5h2.5v9H4.2v-9Zm5.1 0h2.5v9H9.3v-9Z" /></svg>';

export interface MusicController {
  refresh: () => Promise<void>;
  setViewActive: (active: boolean) => void;
  getSnapshot: () => MediaSnapshot | undefined;
}

interface MusicOptions {
  onBack: () => void;
  onOpenLyrics: () => void;
  onStateChange: (snapshot: MediaSnapshot) => void;
  onPositionChange?: (positionMs: number) => void;
}

export function initMusic(options: MusicOptions): MusicController {
  const backButton = document.querySelector<HTMLButtonElement>("#music-back")!;
  const statusBadge = document.querySelector<HTMLElement>("#music-status")!;
  const contentBox = document.querySelector<HTMLElement>("#music-content")!;
  const coverImage = document.querySelector<HTMLImageElement>("#music-cover")!;
  const coverFallback = document.querySelector<HTMLElement>("#music-cover-fallback")!;
  const titleEl = document.querySelector<HTMLElement>("#music-title")!;
  const artistEl = document.querySelector<HTMLElement>("#music-artist")!;
  const openLyricsButton = document.querySelector<HTMLButtonElement>("#music-open-lyrics")!;
  const progressWrap = document.querySelector<HTMLElement>("#music-progress-wrap")!;
  const progressTrack = progressWrap.querySelector<HTMLElement>(".music-progress-track");
  const progressValue = document.querySelector<HTMLElement>("#music-progress-value")!;
  const elapsedEl = document.querySelector<HTMLElement>("#music-elapsed")!;
  const durationEl = document.querySelector<HTMLElement>("#music-duration")!;
  const emptyMessage = document.querySelector<HTMLElement>("#music-empty")!;
  const openSpotifyButton = document.querySelector<HTMLButtonElement>("#music-open-spotify")!;
  const prevButton = document.querySelector<HTMLButtonElement>("#music-prev")!;
  const playPauseButton = document.querySelector<HTMLButtonElement>("#music-play-pause")!;
  const nextButton = document.querySelector<HTMLButtonElement>("#music-next")!;
  const noteEl = document.querySelector<HTMLElement>("#music-note")!;
  const errorEl = document.querySelector<HTMLElement>("#music-error")!;

  let active = false;
  let busy = false;
  let launchingSpotify = false;
  let polling = false;
  let pollTimeout: number | undefined;
  let timelineInterval: number | undefined;
  let currentSnapshot: MediaSnapshot | undefined;
  let livePositionSeconds = 0;
  let lastThumbnailUrl: string | null = null;

  function setError(message = ""): void {
    errorEl.textContent = message;
    errorEl.hidden = message.length === 0;
  }

  function setNote(message = ""): void {
    noteEl.textContent = message;
    noteEl.hidden = message.length === 0;
  }

  function stopTimelineTick(): void {
    if (timelineInterval !== undefined) {
      window.clearInterval(timelineInterval);
      timelineInterval = undefined;
    }
  }

  function renderTimeline(hasTrack: boolean): void {
    if (
      !hasTrack ||
      !currentSnapshot?.timeline_available ||
      currentSnapshot.duration_seconds <= 0
    ) {
      progressWrap.hidden = true;
      progressValue.style.width = "0%";
      progressTrack?.setAttribute("aria-valuenow", "0");
      elapsedEl.textContent = "00:00";
      durationEl.textContent = "00:00";
      options.onPositionChange?.(0);
      return;
    }

    const duration = currentSnapshot.duration_seconds;
    const clamped = Math.max(0, Math.min(livePositionSeconds, duration));
    const percent = Math.min(100, Math.max(0, (clamped / duration) * 100));

    progressWrap.hidden = false;
    progressValue.style.width = `${percent.toFixed(2)}%`;
    progressTrack?.setAttribute("aria-valuenow", Math.round(percent).toString());
    elapsedEl.textContent = formatTime(clamped);
    durationEl.textContent = formatTime(duration);
    options.onPositionChange?.(clamped * 1000);
  }

  function syncTimelineTimer(hasTrack: boolean): void {
    stopTimelineTimerIfNeeded: {
      if (
        !hasTrack ||
        !currentSnapshot?.timeline_available ||
        currentSnapshot.status !== "playing" ||
        currentSnapshot.duration_seconds <= 0
      ) {
        stopTimelineTick();
        break stopTimelineTimerIfNeeded;
      }

      if (timelineInterval === undefined) {
        timelineInterval = window.setInterval(() => {
          if (!currentSnapshot || currentSnapshot.status !== "playing") {
            stopTimelineTick();
            return;
          }
          if (livePositionSeconds < currentSnapshot.duration_seconds) {
            livePositionSeconds += 1;
          }
          renderTimeline(true);
        }, 1000);
      }
    }
  }

  function updateControlsState(snapshot?: MediaSnapshot): void {
    const disabled = busy || !snapshot?.available;
    prevButton.disabled = disabled;
    playPauseButton.disabled = disabled;
    nextButton.disabled = disabled;
  }

  function renderMusic(snapshot: MediaSnapshot): void {
    currentSnapshot = snapshot;

    statusBadge.classList.remove("is-paused", "is-idle");
    if (!snapshot.available || snapshot.status === "idle") {
      statusBadge.textContent = "TIDAK AKTIF";
      statusBadge.classList.add("is-idle");
    } else if (snapshot.status === "paused") {
      statusBadge.textContent = "DIJEDA";
      statusBadge.classList.add("is-paused");
    } else {
      statusBadge.textContent = "MEMUTAR";
    }

    const hasTrack =
      snapshot.available &&
      (snapshot.title.length > 0 || snapshot.artist.length > 0 || snapshot.status !== "idle");

    contentBox.hidden = !hasTrack;
    emptyMessage.hidden = hasTrack;
    openLyricsButton.disabled = !hasTrack;
    livePositionSeconds = hasTrack && snapshot.timeline_available ? snapshot.position_seconds : 0;
    renderTimeline(hasTrack);
    syncTimelineTimer(hasTrack);

    if (hasTrack) {
      titleEl.textContent = snapshot.title || "Tidak ada judul";
      artistEl.textContent = snapshot.artist || "Spotify";

      if (snapshot.thumbnail_data_url) {
        if (lastThumbnailUrl !== snapshot.thumbnail_data_url) {
          coverImage.src = snapshot.thumbnail_data_url;
          lastThumbnailUrl = snapshot.thumbnail_data_url;
        }
        coverImage.hidden = false;
        coverFallback.hidden = true;
      } else {
        lastThumbnailUrl = null;
        coverImage.hidden = true;
        coverImage.removeAttribute("src");
        coverFallback.hidden = false;
      }
    } else {
      lastThumbnailUrl = null;
      coverImage.hidden = true;
      coverImage.removeAttribute("src");
      coverFallback.hidden = false;
    }

    if (snapshot.status === "playing") {
      playPauseButton.innerHTML = PAUSE_ICON;
      playPauseButton.setAttribute("aria-label", "Jeda lagu");
    } else {
      playPauseButton.innerHTML = PLAY_ICON;
      playPauseButton.setAttribute("aria-label", "Putar lagu");
    }

    updateControlsState(snapshot);
    options.onStateChange(snapshot);
  }

  function scheduleNextPoll(): void {
    if (pollTimeout !== undefined) {
      window.clearTimeout(pollTimeout);
    }

    const interval = active ? ACTIVE_POLL_MS : BACKGROUND_POLL_MS;
    pollTimeout = window.setTimeout(() => {
      void refresh();
    }, interval);
  }

  async function refresh(): Promise<void> {
    if (polling) {
      return;
    }

    polling = true;
    try {
      const snapshot = await invoke<MediaSnapshot>("get_media_state");
      renderMusic(snapshot);
      setError();
      if (!launchingSpotify) {
        setNote();
      }
    } catch (error) {
      if (active) {
        setError(errorText(error, "Status Spotify tidak dapat dibaca."));
      }
    } finally {
      polling = false;
      scheduleNextPoll();
    }
  }

  async function runMediaCommand(
    command: "media_play_pause" | "media_next" | "media_previous",
  ): Promise<void> {
    if (busy) {
      return;
    }

    busy = true;
    setError();
    updateControlsState(currentSnapshot);

    try {
      const snapshot = await invoke<MediaSnapshot>(command);
      busy = false;
      renderMusic(snapshot);
    } catch (error) {
      busy = false;
      updateControlsState(currentSnapshot);
      setError(errorText(error, "Perintah pemutar musik gagal."));
    }
  }

  function setViewActive(nextActive: boolean): void {
    if (active === nextActive) {
      return;
    }

    active = nextActive;
    if (active) {
      setError();
      void refresh();
    } else {
      scheduleNextPoll();
    }
  }

  async function openSpotify(): Promise<void> {
    if (launchingSpotify) {
      return;
    }

    launchingSpotify = true;
    openSpotifyButton.disabled = true;
    setError();
    setNote("Membuka Spotify di background...");

    try {
      await invoke("open_and_minimize_spotify");
      window.setTimeout(() => {
        void refresh();
      }, 1000);
    } catch (error) {
      setNote();
      setError(errorText(error, "Spotify tidak dapat dibuka."));
    } finally {
      launchingSpotify = false;
      openSpotifyButton.disabled = false;
    }
  }

  backButton.addEventListener("click", () => {
    options.onBack();
  });

  openLyricsButton.addEventListener("click", () => {
    options.onOpenLyrics();
  });

  openSpotifyButton.addEventListener("click", () => {
    void openSpotify();
  });

  prevButton.addEventListener("click", () => {
    void runMediaCommand("media_previous");
  });

  playPauseButton.addEventListener("click", () => {
    void runMediaCommand("media_play_pause");
  });

  nextButton.addEventListener("click", () => {
    void runMediaCommand("media_next");
  });

  coverImage.addEventListener("error", () => {
    coverImage.hidden = true;
    coverFallback.hidden = false;
  });

  return {
    refresh,
    setViewActive,
    getSnapshot: () => currentSnapshot,
  };
}
