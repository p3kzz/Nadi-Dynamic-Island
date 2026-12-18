use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{LogicalSize, Manager, PhysicalPosition, WebviewWindow};

const DEFAULT_FOCUS_MINUTES: u32 = 25;
const DEFAULT_BREAK_MINUTES: u32 = 5;
const MIN_FOCUS_MINUTES: u32 = 1;
const MAX_FOCUS_MINUTES: u32 = 120;
const MIN_BREAK_MINUTES: u32 = 1;
const MAX_BREAK_MINUTES: u32 = 30;
const WINDOW_WIDTH: f64 = 320.0;
const COLLAPSED_HEIGHT: f64 = 72.0;
const EXPANDED_HEIGHT: f64 = 390.0;
const TOP_MARGIN: f64 = 12.0;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum TimerMode {
    Focus,
    Break,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
enum TimerPhase {
    Ready,
    Running,
    Paused,
    Completed,
}

#[derive(Serialize)]
struct TimerSnapshot {
    phase: TimerPhase,
    mode: TimerMode,
    remaining_seconds: u64,
    total_seconds: u64,
    focus_minutes: u32,
    break_minutes: u32,
    completion_event: Option<TimerMode>,
}

struct FocusTimer {
    phase: TimerPhase,
    mode: TimerMode,
    focus_minutes: u32,
    break_minutes: u32,
    remaining: Duration,
    total: Duration,
    deadline: Instant,
    completion_event: Option<TimerMode>,
}

impl Default for FocusTimer {
    fn default() -> Self {
        let duration = Duration::from_secs(u64::from(DEFAULT_FOCUS_MINUTES) * 60);

        Self {
            phase: TimerPhase::Ready,
            mode: TimerMode::Focus,
            focus_minutes: DEFAULT_FOCUS_MINUTES,
            break_minutes: DEFAULT_BREAK_MINUTES,
            remaining: duration,
            total: duration,
            deadline: Instant::now(),
            completion_event: None,
        }
    }
}

impl FocusTimer {
    fn duration_for(&self, mode: TimerMode) -> Duration {
        let minutes = match mode {
            TimerMode::Focus => self.focus_minutes,
            TimerMode::Break => self.break_minutes,
        };

        Duration::from_secs(u64::from(minutes) * 60)
    }

    fn update(&mut self) {
        if self.phase != TimerPhase::Running {
            return;
        }

        let remaining = self.deadline.saturating_duration_since(Instant::now());

        self.remaining = remaining;
        if remaining.is_zero() {
            self.phase = TimerPhase::Completed;
            self.deadline = Instant::now();
            self.completion_event = Some(self.mode);
        }
    }

    fn snapshot(&mut self) -> TimerSnapshot {
        self.update();

        let remaining_seconds =
            self.remaining.as_secs() + u64::from(self.remaining.subsec_nanos() > 0);

        TimerSnapshot {
            phase: self.phase,
            mode: self.mode,
            remaining_seconds,
            total_seconds: self.total.as_secs(),
            focus_minutes: self.focus_minutes,
            break_minutes: self.break_minutes,
            completion_event: self.completion_event.take(),
        }
    }

    fn start(&mut self, mode: TimerMode) {
        self.mode = mode;
        self.total = self.duration_for(mode);
        self.remaining = self.total;
        self.deadline = Instant::now() + self.remaining;
        self.completion_event = None;
        self.phase = TimerPhase::Running;
    }

    fn pause(&mut self) {
        self.update();
        if self.phase == TimerPhase::Running {
            self.phase = TimerPhase::Paused;
        }
    }

    fn resume(&mut self) {
        if self.phase == TimerPhase::Paused && !self.remaining.is_zero() {
            self.deadline = Instant::now() + self.remaining;
            self.phase = TimerPhase::Running;
        }
    }

    fn reset(&mut self) {
        self.phase = TimerPhase::Ready;
        self.mode = TimerMode::Focus;
        self.total = self.duration_for(TimerMode::Focus);
        self.remaining = self.total;
        self.deadline = Instant::now();
        self.completion_event = None;
    }

    fn set_durations(&mut self, focus_minutes: u32, break_minutes: u32) -> Result<(), String> {
        self.update();

        if !(MIN_FOCUS_MINUTES..=MAX_FOCUS_MINUTES).contains(&focus_minutes) {
            return Err("Durasi fokus harus antara 1 dan 120 menit.".to_string());
        }
        if !(MIN_BREAK_MINUTES..=MAX_BREAK_MINUTES).contains(&break_minutes) {
            return Err("Durasi istirahat harus antara 1 dan 30 menit.".to_string());
        }
        if matches!(self.phase, TimerPhase::Running | TimerPhase::Paused) {
            return Err("Jeda atau reset timer sebelum mengubah durasi.".to_string());
        }

        self.focus_minutes = focus_minutes;
        self.break_minutes = break_minutes;
        self.reset();
        Ok(())
    }
}

#[tauri::command]
fn get_timer_state(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;

    Ok(timer.snapshot())
}

#[tauri::command]
fn set_timer_durations(
    focus_minutes: u32,
    break_minutes: u32,
    state: tauri::State<'_, Mutex<FocusTimer>>,
) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.set_durations(focus_minutes, break_minutes)?;

    Ok(timer.snapshot())
}

#[tauri::command]
fn start_focus_timer(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.start(TimerMode::Focus);

    Ok(timer.snapshot())
}

#[tauri::command]
fn start_break_timer(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.start(TimerMode::Break);

    Ok(timer.snapshot())
}

#[tauri::command]
fn pause_timer(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.pause();

    Ok(timer.snapshot())
}

#[tauri::command]
fn resume_timer(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.resume();

    Ok(timer.snapshot())
}

#[tauri::command]
fn reset_timer(state: tauri::State<'_, Mutex<FocusTimer>>) -> Result<TimerSnapshot, String> {
    let mut timer = state.lock().map_err(|error| error.to_string())?;
    timer.reset();

    Ok(timer.snapshot())
}

fn resize_island(window: &WebviewWindow, expanded: bool) -> Result<(), tauri::Error> {
    let height = if expanded {
        EXPANDED_HEIGHT
    } else {
        COLLAPSED_HEIGHT
    };

    window.set_size(LogicalSize::new(WINDOW_WIDTH, height))
}

fn position_island(window: &WebviewWindow) -> Result<(), tauri::Error> {
    if let Some(monitor) = window.primary_monitor()? {
        let scale = monitor.scale_factor();
        let monitor_size = monitor.size();
        let monitor_position = monitor.position();
        let width_pixels = (WINDOW_WIDTH * scale).round() as i32;
        let top_margin_pixels = (TOP_MARGIN * scale).round() as i32;
        let x = monitor_position.x + (monitor_size.width as i32 - width_pixels) / 2;
        let y = monitor_position.y + top_margin_pixels;

        window.set_position(PhysicalPosition::new(x, y))?;
    }

    Ok(())
}

#[tauri::command]
fn set_island_expanded(window: WebviewWindow, expanded: bool) -> Result<(), String> {
    resize_island(&window, expanded).map_err(|error| error.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(Mutex::new(FocusTimer::default()))
        .invoke_handler(tauri::generate_handler![
            get_timer_state,
            set_timer_durations,
            start_focus_timer,
            start_break_timer,
            pause_timer,
            resume_timer,
            reset_timer,
            set_island_expanded
        ])
        .setup(|app| {
            let window = app.get_webview_window("main").ok_or_else(|| {
                std::io::Error::new(std::io::ErrorKind::NotFound, "main window not found")
            })?;
            resize_island(&window, false)?;
            position_island(&window)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::{FocusTimer, TimerMode, TimerPhase};
    use std::time::{Duration, Instant};

    #[test]
    fn timer_starts_with_default_focus_and_break_durations() {
        let mut timer = FocusTimer::default();
        let snapshot = timer.snapshot();

        assert_eq!(snapshot.phase, TimerPhase::Ready);
        assert_eq!(snapshot.mode, TimerMode::Focus);
        assert_eq!(snapshot.remaining_seconds, 25 * 60);
        assert_eq!(snapshot.focus_minutes, 25);
        assert_eq!(snapshot.break_minutes, 5);
    }

    #[test]
    fn duration_settings_validate_boundaries_and_reset_to_focus() {
        let mut timer = FocusTimer::default();

        assert!(timer.set_durations(1, 1).is_ok());
        assert_eq!(timer.snapshot().remaining_seconds, 60);
        assert!(timer.set_durations(120, 30).is_ok());
        assert!(timer.set_durations(0, 5).is_err());
        assert!(timer.set_durations(25, 31).is_err());
    }

    #[test]
    fn break_uses_its_configured_duration() {
        let mut timer = FocusTimer::default();
        timer.set_durations(45, 12).unwrap();
        timer.start(TimerMode::Break);
        let snapshot = timer.snapshot();

        assert_eq!(snapshot.mode, TimerMode::Break);
        assert_eq!(snapshot.remaining_seconds, 12 * 60);
    }

    #[test]
    fn paused_timer_can_resume_with_remaining_time() {
        let mut timer = FocusTimer::default();
        timer.start(TimerMode::Focus);
        timer.remaining = Duration::from_secs(17);
        timer.deadline = Instant::now() + Duration::from_secs(17);
        timer.pause();
        let paused = timer.snapshot();

        assert_eq!(paused.phase, TimerPhase::Paused);
        assert!(paused.remaining_seconds <= 17);
        timer.resume();

        assert_eq!(timer.snapshot().phase, TimerPhase::Running);
    }

    #[test]
    fn completion_event_is_emitted_once() {
        let mut timer = FocusTimer::default();
        timer.phase = TimerPhase::Running;
        timer.deadline = Instant::now() - Duration::from_secs(1);

        let completed = timer.snapshot();
        let subsequent = timer.snapshot();

        assert_eq!(completed.phase, TimerPhase::Completed);
        assert_eq!(completed.remaining_seconds, 0);
        assert_eq!(completed.completion_event, Some(TimerMode::Focus));
        assert_eq!(subsequent.completion_event, None);
    }
}
