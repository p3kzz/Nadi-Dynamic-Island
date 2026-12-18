export type IslandView = "hub" | "timer" | "music" | "lyrics" | "todo" | "prayer";

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export type TimerPhase = "ready" | "running" | "paused" | "completed";
export type TimerMode = "focus" | "break";
export type TimerAction =
  | "start_focus_timer"
  | "start_break_timer"
  | "pause_timer"
  | "resume_timer"
  | "reset_timer";

export type NotificationPermission = "unknown" | "granted" | "denied" | "unavailable";

export interface TimerSnapshot {
  phase: TimerPhase;
  mode: TimerMode;
  remaining_seconds: number;
  total_seconds: number;
  focus_minutes: number;
  break_minutes: number;
  completion_event: TimerMode | null;
}

export type MediaPlaybackStatus = "playing" | "paused" | "idle";

export interface MediaSnapshot {
  available: boolean;
  status: MediaPlaybackStatus;
  title: string;
  artist: string;
  thumbnail_data_url: string | null;
  position_seconds: number;
  duration_seconds: number;
  timeline_available: boolean;
}

export interface LyricsLine {
  time_ms: number | null;
  text: string;
}

export interface LyricsSnapshot {
  found: boolean;
  instrumental: boolean;
  synced: boolean;
  track_name: string;
  artist_name: string;
  lines: LyricsLine[];
  message: string | null;
}

export interface PrayerTimeEntry {
  key: string;
  label: string;
  time: string;
}

export interface PrayerTimesSnapshot {
  city: string;
  date_key: string;
  timings: PrayerTimeEntry[];
}
