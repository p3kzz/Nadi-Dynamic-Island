mod media;
mod prayer;
mod timer;

use std::sync::Mutex;
use tauri::{LogicalSize, Manager, PhysicalPosition, WebviewWindow};

const WINDOW_WIDTH: f64 = 356.0;
const COMPACT_HEIGHT: f64 = 72.0;
const HUB_HEIGHT: f64 = 178.0;
const TIMER_HEIGHT: f64 = 450.0;
const MUSIC_HEIGHT: f64 = 302.0;
const LYRICS_HEIGHT: f64 = 348.0;
const TODO_HEIGHT: f64 = 356.0;
const PRAYER_HEIGHT: f64 = 322.0;
const TOP_MARGIN: f64 = 12.0;

fn island_size(expanded: bool, view: &str) -> (f64, f64) {
    if !expanded {
        return (WINDOW_WIDTH, COMPACT_HEIGHT);
    }

    match view {
        "timer" => (WINDOW_WIDTH, TIMER_HEIGHT),
        "music" => (WINDOW_WIDTH, MUSIC_HEIGHT),
        "lyrics" => (WINDOW_WIDTH, LYRICS_HEIGHT),
        "todo" => (WINDOW_WIDTH, TODO_HEIGHT),
        "prayer" => (WINDOW_WIDTH, PRAYER_HEIGHT),
        _ => (WINDOW_WIDTH, HUB_HEIGHT),
    }
}

fn resize_island(window: &WebviewWindow, expanded: bool, view: &str) -> Result<(), tauri::Error> {
    let (width, height) = island_size(expanded, view);
    window.set_size(LogicalSize::new(width, height))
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
fn set_island_view(window: WebviewWindow, expanded: bool, view: String) -> Result<(), String> {
    resize_island(&window, expanded, &view).map_err(|error| error.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(Mutex::new(timer::FocusTimer::default()))
        .invoke_handler(tauri::generate_handler![
            timer::get_timer_state,
            timer::set_timer_durations,
            timer::start_focus_timer,
            timer::start_break_timer,
            timer::pause_timer,
            timer::resume_timer,
            timer::reset_timer,
            media::get_media_state,
            media::media_play_pause,
            media::media_next,
            media::media_previous,
            media::open_spotify,
            media::get_lyrics,
            prayer::get_prayer_times,
            set_island_view
        ])
        .setup(|app| {
            let window = app.get_webview_window("main").ok_or_else(|| {
                std::io::Error::new(std::io::ErrorKind::NotFound, "main window not found")
            })?;
            window.set_size(LogicalSize::new(WINDOW_WIDTH, COMPACT_HEIGHT))?;
            position_island(&window)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
