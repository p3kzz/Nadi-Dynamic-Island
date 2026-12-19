import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, sendNotification } from "@tauri-apps/plugin-notification";
import adhanAudioUrl from "../../assets/adhan.ogg";
import { errorText } from "../../shared/format";
import type { PrayerTimeEntry, PrayerTimesSnapshot } from "../../shared/types";

const CITY_STORAGE_KEY = "nadi.prayer.city.v1";
const ADHAN_ENABLED_STORAGE_KEY = "nadi.prayer.adhan_enabled.v1";
const CACHE_STORAGE_KEY = "nadi.prayer.cache.v1";
const LAST_TRIGGERED_STORAGE_KEY = "nadi.prayer.last_triggered.v1";
const DEFAULT_CITY = "Jakarta";

export interface PrayerController {
  isAdhanPlaying: () => boolean;
  getNextPrayerSummary: () => string | null;
}

interface PrayerOptions {
  onBack: () => void;
  onAdhanTrigger?: () => void;
  onStateChange?: () => void;
}

function localDateKey(now: Date): string {
  const year = now.getFullYear().toString().padStart(4, "0");
  const month = (now.getMonth() + 1).toString().padStart(2, "0");
  const day = now.getDate().toString().padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localHHMM(now: Date): string {
  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

function parseTimeToSeconds(hhmm: string): number | null {
  const parts = hhmm.split(":");
  if (parts.length !== 2) {
    return null;
  }
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) {
    return null;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 3600 + minutes * 60;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, "0")).join(":");
}

function loadStoredCity(): string {
  try {
    const raw = window.localStorage.getItem(CITY_STORAGE_KEY)?.trim();
    return raw && raw.length > 0 ? raw : DEFAULT_CITY;
  } catch {
    return DEFAULT_CITY;
  }
}

function saveStoredCity(city: string): void {
  try {
    window.localStorage.setItem(CITY_STORAGE_KEY, city);
  } catch {
    // Ignore storage errors
  }
}

function loadAdhanEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(ADHAN_ENABLED_STORAGE_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

function saveAdhanEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ADHAN_ENABLED_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

function loadCachedSnapshot(): PrayerTimesSnapshot | null {
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const candidate = parsed as Partial<PrayerTimesSnapshot>;
    if (
      typeof candidate.city !== "string" ||
      typeof candidate.date_key !== "string" ||
      !Array.isArray(candidate.timings)
    ) {
      return null;
    }
    const timings = candidate.timings.filter(
      (item): item is PrayerTimeEntry =>
        Boolean(item) &&
        typeof item.key === "string" &&
        typeof item.label === "string" &&
        typeof item.time === "string",
    );
    if (timings.length === 0) {
      return null;
    }
    return {
      city: candidate.city,
      date_key: candidate.date_key,
      timings,
    };
  } catch {
    return null;
  }
}

function saveCachedSnapshot(snapshot: PrayerTimesSnapshot): void {
  try {
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage errors
  }
}

function loadLastTriggeredKey(): string {
  try {
    return window.localStorage.getItem(LAST_TRIGGERED_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveLastTriggeredKey(key: string): void {
  try {
    window.localStorage.setItem(LAST_TRIGGERED_STORAGE_KEY, key);
  } catch {
    // Ignore storage errors
  }
}

export function initPrayer(options: PrayerOptions): PrayerController {
  const backButton = document.querySelector<HTMLButtonElement>("#prayer-back")!;
  const adhanToggleButton = document.querySelector<HTMLButtonElement>("#prayer-adhan-toggle")!;
  const cityForm = document.querySelector<HTMLFormElement>("#prayer-city-form")!;
  const cityInput = document.querySelector<HTMLInputElement>("#prayer-city-input")!;
  const citySaveButton = document.querySelector<HTMLButtonElement>("#prayer-city-save")!;
  const nextNameEl = document.querySelector<HTMLElement>("#prayer-next-name")!;
  const nextCountdownEl = document.querySelector<HTMLElement>("#prayer-next-countdown")!;
  const prayerListEl = document.querySelector<HTMLUListElement>("#prayer-list")!;
  const prayerActionsEl = document.querySelector<HTMLElement>("#prayer-actions")!;
  const stopAdhanButton = document.querySelector<HTMLButtonElement>("#prayer-stop-adhan")!;
  const noteEl = document.querySelector<HTMLElement>("#prayer-note")!;
  const errorEl = document.querySelector<HTMLElement>("#prayer-error")!;

  let activeCity = loadStoredCity();
  let adhanEnabled = loadAdhanEnabled();
  let snapshot: PrayerTimesSnapshot | null = loadCachedSnapshot();
  let lastTriggeredKey = loadLastTriggeredKey();
  let lastFetchedDateKey = snapshot?.date_key ?? "";
  let isFetching = false;
  let adhanPlaying = false;

  let audio: HTMLAudioElement | null = null;

  cityInput.value = activeCity;
  syncAdhanToggleUi();
  syncAdhanButtonsUi();

  function setError(message?: string): void {
    if (!message) {
      errorEl.textContent = "";
      errorEl.hidden = true;
      return;
    }
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  function setNote(message?: string): void {
    if (!message) {
      noteEl.textContent = "";
      noteEl.hidden = true;
      return;
    }
    noteEl.textContent = message;
    noteEl.hidden = false;
  }

  function syncAdhanToggleUi(): void {
    adhanToggleButton.setAttribute("aria-pressed", adhanEnabled ? "true" : "false");
  }

  function syncAdhanButtonsUi(): void {
    prayerActionsEl.hidden = !adhanPlaying;
    stopAdhanButton.hidden = !adhanPlaying;
  }

  function releaseAdhanAudio(): void {
    if (!audio) {
      return;
    }
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    audio = null;
  }

  function ensureAdhanAudio(): HTMLAudioElement {
    if (audio) {
      return audio;
    }
    const element = new Audio();
    element.preload = "none";
    element.src = adhanAudioUrl;
    element.addEventListener("ended", () => {
      adhanPlaying = false;
      releaseAdhanAudio();
      syncAdhanButtonsUi();
      setNote();
    });
    audio = element;
    return element;
  }

  function stopAdhanAudio(): void {
    releaseAdhanAudio();
    adhanPlaying = false;
    syncAdhanButtonsUi();
    setNote();
  }

  async function startAdhanAudio(noteMessage: string): Promise<boolean> {
    try {
      setError();
      const element = ensureAdhanAudio();
      element.currentTime = 0;
      await element.play();
      adhanPlaying = true;
      syncAdhanButtonsUi();
      setNote(noteMessage);
      return true;
    } catch (error) {
      releaseAdhanAudio();
      adhanPlaying = false;
      syncAdhanButtonsUi();
      setError(errorText(error, "Audio adzan tidak dapat diputar."));
      return false;
    }
  }

  async function sendPrayerNotification(label: string): Promise<void> {
    try {
      const granted = await isPermissionGranted();
      if (granted) {
        sendNotification({
          title: "Nadi",
          body: `Waktu ${label} telah tiba`,
        });
      }
    } catch {
      // Ignore notification errors
    }
  }

  function computeNextPrayer(now: Date): {
    nextEntry: PrayerTimeEntry | null;
    countdownSeconds: number;
    nextIsTomorrow: boolean;
  } {
    if (!snapshot || snapshot.timings.length === 0) {
      return { nextEntry: null, countdownSeconds: 0, nextIsTomorrow: false };
    }

    const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    for (const entry of snapshot.timings) {
      const entrySeconds = parseTimeToSeconds(entry.time);
      if (entrySeconds !== null && entrySeconds > nowSeconds) {
        return {
          nextEntry: entry,
          countdownSeconds: entrySeconds - nowSeconds,
          nextIsTomorrow: false,
        };
      }
    }

    const firstEntry = snapshot.timings[0];
    const firstSeconds = parseTimeToSeconds(firstEntry.time) ?? 0;
    return {
      nextEntry: firstEntry,
      countdownSeconds: 86_400 - nowSeconds + firstSeconds,
      nextIsTomorrow: true,
    };
  }

  function renderSchedule(now: Date): void {
    if (!snapshot || snapshot.timings.length === 0) {
      nextNameEl.textContent = isFetching ? "Memuat..." : "Belum tersedia";
      nextCountdownEl.textContent = "--:--:--";
      prayerListEl.innerHTML = "";
      return;
    }

    const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const { nextEntry, countdownSeconds, nextIsTomorrow } = computeNextPrayer(now);

    if (nextEntry) {
      nextNameEl.textContent = nextIsTomorrow ? `${nextEntry.label} (Besok)` : nextEntry.label;
      nextCountdownEl.textContent = formatCountdown(countdownSeconds);
    } else {
      nextNameEl.textContent = "Belum tersedia";
      nextCountdownEl.textContent = "--:--:--";
    }

    prayerListEl.innerHTML = "";
    for (const entry of snapshot.timings) {
      const entrySeconds = parseTimeToSeconds(entry.time);
      const isPassed = entrySeconds !== null && entrySeconds <= nowSeconds;
      const isNext = !nextIsTomorrow && nextEntry?.key === entry.key;

      const row = document.createElement("li");
      row.className = "prayer-row";
      if (isNext) {
        row.classList.add("is-next");
      } else if (isPassed) {
        row.classList.add("is-passed");
      }

      const nameSpan = document.createElement("span");
      nameSpan.className = "prayer-name";
      nameSpan.textContent = entry.label;

      const timeSpan = document.createElement("span");
      timeSpan.className = "prayer-time";
      timeSpan.textContent = entry.time;

      row.append(nameSpan, timeSpan);
      prayerListEl.append(row);
    }
  }

  function checkAdhanTrigger(now: Date): void {
    if (!snapshot || snapshot.timings.length === 0) {
      return;
    }

    const todayKey = localDateKey(now);
    const currentHHMM = localHHMM(now);

    for (const entry of snapshot.timings) {
      if (entry.time !== currentHHMM) {
        continue;
      }

      const triggerKey = `${todayKey}:${entry.key}`;
      if (lastTriggeredKey === triggerKey) {
        continue;
      }

      lastTriggeredKey = triggerKey;
      saveLastTriggeredKey(triggerKey);

      void sendPrayerNotification(entry.label);
      if (adhanEnabled) {
        void startAdhanAudio(`Adzan ${entry.label} sedang berkumandang`).then((started) => {
          if (started) {
            options.onAdhanTrigger?.();
          }
        });
      }
      break;
    }
  }

  async function fetchPrayerTimes(city: string): Promise<void> {
    const trimmed = city.trim();
    if (!trimmed) {
      setError("Nama kota tidak boleh kosong.");
      return;
    }

    isFetching = true;
    citySaveButton.disabled = true;
    setError();

    try {
      const nextSnapshot = await invoke<PrayerTimesSnapshot>("get_prayer_times", {
        city: trimmed,
      });
      activeCity = nextSnapshot.city || trimmed;
      cityInput.value = activeCity;
      saveStoredCity(activeCity);
      snapshot = nextSnapshot;
      lastFetchedDateKey = nextSnapshot.date_key || localDateKey(new Date());
      saveCachedSnapshot(nextSnapshot);
      renderSchedule(new Date());
      options.onStateChange?.();
    } catch (error) {
      setError(errorText(error, "Gagal memuat jadwal sholat."));
      renderSchedule(new Date());
    } finally {
      isFetching = false;
      citySaveButton.disabled = false;
    }
  }

  backButton.addEventListener("click", () => {
    options.onBack();
  });

  adhanToggleButton.addEventListener("click", () => {
    adhanEnabled = !adhanEnabled;
    saveAdhanEnabled(adhanEnabled);
    syncAdhanToggleUi();
    if (!adhanEnabled && adhanPlaying) {
      stopAdhanAudio();
    }
  });

  cityForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void fetchPrayerTimes(cityInput.value);
  });

  stopAdhanButton.addEventListener("click", () => {
    stopAdhanAudio();
  });

  function tick(): void {
    const now = new Date();
    const todayKey = localDateKey(now);
    if (!isFetching && lastFetchedDateKey !== todayKey) {
      lastFetchedDateKey = todayKey;
      void fetchPrayerTimes(activeCity);
    }

    renderSchedule(now);
    checkAdhanTrigger(now);
  }

  // Render cached schedule immediately if same day & city, then refresh cleanly
  const todayKey = localDateKey(new Date());
  if (
    snapshot &&
    snapshot.date_key === todayKey &&
    snapshot.city.toLowerCase() === activeCity.toLowerCase()
  ) {
    renderSchedule(new Date());
  } else {
    if (snapshot && snapshot.city.toLowerCase() !== activeCity.toLowerCase()) {
      snapshot = null;
    }
    renderSchedule(new Date());
  }
  void fetchPrayerTimes(activeCity);

  window.setInterval(tick, 1000);

  return {
    isAdhanPlaying: () => adhanPlaying,
    getNextPrayerSummary: () => {
      const { nextEntry } = computeNextPrayer(new Date());
      return nextEntry ? `${nextEntry.label} ${nextEntry.time}` : null;
    },
  };
}
