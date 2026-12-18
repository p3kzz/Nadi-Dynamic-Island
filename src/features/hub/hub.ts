import { formatClock, formatDate, formatTime } from "../../shared/format";
import type { IslandView, MediaSnapshot, TimerSnapshot } from "../../shared/types";
import { phaseLabel } from "../timer/timer";

export interface HubController {
  updateClock: (now: Date) => void;
  updateStatus: (timer?: TimerSnapshot, media?: MediaSnapshot) => void;
}

interface HubOptions {
  onOpenView: (view: IslandView) => void;
  onClose: () => void;
}

export function initHub(options: HubOptions): HubController {
  const hubClock = document.querySelector<HTMLElement>("#hub-clock")!;
  const hubDate = document.querySelector<HTMLElement>("#hub-date")!;
  const hubStatus = document.querySelector<HTMLElement>("#hub-status")!;
  const hubClose = document.querySelector<HTMLButtonElement>("#hub-close")!;
  const openTimerButton = document.querySelector<HTMLButtonElement>("#hub-open-timer")!;
  const openMusicButton = document.querySelector<HTMLButtonElement>("#hub-open-music")!;

  openTimerButton.addEventListener("click", () => {
    options.onOpenView("timer");
  });

  openMusicButton.addEventListener("click", () => {
    options.onOpenView("music");
  });

  hubClose.addEventListener("click", () => {
    options.onClose();
  });

  function updateClock(now: Date): void {
    hubClock.textContent = formatClock(now);
    hubDate.textContent = formatDate(now);
  }

  function updateStatus(timer?: TimerSnapshot, media?: MediaSnapshot): void {
    if (timer && timer.phase !== "ready") {
      const label = phaseLabel(timer);
      const time = timer.phase === "completed" ? "00:00" : formatTime(timer.remaining_seconds);
      hubStatus.textContent = `${label} ${time}`;
      hubStatus.hidden = false;
      return;
    }

    if (media && media.available && media.status === "playing") {
      hubStatus.textContent = media.title ? `♪ ${media.title}` : "♪ Spotify";
      hubStatus.hidden = false;
      return;
    }

    hubStatus.textContent = "";
    hubStatus.hidden = true;
  }

  return {
    updateClock,
    updateStatus,
  };
}
