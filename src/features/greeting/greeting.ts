export interface GreetingOptions {
  durationMs?: number;
  onEnd?: () => void;
}

export interface GreetingController {
  isActive: () => boolean;
  getMessage: () => string;
  dismiss: () => void;
}

const GREETING_MESSAGE = "Halo";
const DEFAULT_DURATION_MS = 4000;

export function initGreeting(options: GreetingOptions = {}): GreetingController {
  const island = document.querySelector<HTMLElement>("#island")!;
  const durationMs = Math.max(0, options.durationMs ?? DEFAULT_DURATION_MS);

  let active = true;
  let timeoutId: number | undefined;

  function end(): void {
    if (!active) {
      return;
    }

    active = false;
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
      timeoutId = undefined;
    }
    island.classList.remove("is-greeting");
    options.onEnd?.();
  }

  island.classList.add("is-greeting");
  timeoutId = window.setTimeout(end, durationMs);

  return {
    isActive: () => active,
    getMessage: () => GREETING_MESSAGE,
    dismiss: () => {
      end();
    },
  };
}
