use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession, GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, IsWindowVisible, SW_MINIMIZE, ShowWindow,
};
use windows::core::{BOOL, PWSTR};

const MAX_THUMBNAIL_BYTES: usize = 2 * 1024 * 1024;
const TICKS_PER_SECOND: i64 = 10_000_000;
const UNIX_TO_WIN32_TICKS: i64 = 116_444_736_000_000_000;
const LRCLIB_USER_AGENT: &str = "Nadi/0.1.0 (https://github.com/personal/nadi)";
const BASE64_ALPHABET: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaPlaybackStatus {
    Playing,
    Paused,
    Idle,
}

#[derive(Debug, Serialize)]
pub struct MediaSnapshot {
    pub available: bool,
    pub status: MediaPlaybackStatus,
    pub title: String,
    pub artist: String,
    pub thumbnail_data_url: Option<String>,
    pub position_seconds: u64,
    pub duration_seconds: u64,
    pub timeline_available: bool,
}

impl MediaSnapshot {
    fn unavailable() -> Self {
        Self {
            available: false,
            status: MediaPlaybackStatus::Idle,
            title: String::new(),
            artist: String::new(),
            thumbnail_data_url: None,
            position_seconds: 0,
            duration_seconds: 0,
            timeline_available: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LyricsLine {
    pub time_ms: Option<u64>,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct LyricsSnapshot {
    pub found: bool,
    pub instrumental: bool,
    pub synced: bool,
    pub track_name: String,
    pub artist_name: String,
    pub lines: Vec<LyricsLine>,
    pub message: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLibResponse {
    instrumental: Option<bool>,
    track_name: Option<String>,
    artist_name: Option<String>,
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
}

fn now_universal_time() -> i64 {
    let elapsed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let unix_ticks = (elapsed.as_nanos() / 100) as i64;
    unix_ticks.saturating_add(UNIX_TO_WIN32_TICKS)
}

pub(crate) fn compute_timeline_seconds(
    start_ticks: i64,
    position_ticks: i64,
    end_ticks: i64,
    last_updated_universal_time: i64,
    now_universal_time: i64,
    is_playing: bool,
) -> (u64, u64, bool) {
    if end_ticks <= start_ticks {
        return (0, 0, false);
    }

    let duration_ticks = end_ticks - start_ticks;
    let duration_seconds = (duration_ticks / TICKS_PER_SECOND) as u64;
    if duration_seconds == 0 {
        return (0, 0, false);
    }

    let mut effective_pos_ticks = position_ticks;
    if is_playing
        && last_updated_universal_time > 0
        && now_universal_time > last_updated_universal_time
    {
        effective_pos_ticks =
            effective_pos_ticks.saturating_add(now_universal_time - last_updated_universal_time);
    }

    let clamped_pos_ticks = effective_pos_ticks.clamp(start_ticks, end_ticks);
    let position_seconds = ((clamped_pos_ticks - start_ticks) / TICKS_PER_SECOND) as u64;
    (position_seconds, duration_seconds, true)
}

fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let (minutes_str, rest) = tag.split_once(':')?;
    let minutes: u64 = minutes_str.trim().parse().ok()?;

    let (seconds_str, millis) = if let Some((sec, frac)) = rest.split_once('.') {
        let frac = frac.trim();
        let ms = match frac.len() {
            0 => 0,
            1 => frac.parse::<u64>().ok()? * 100,
            2 => frac.parse::<u64>().ok()? * 10,
            _ => frac[..3].parse::<u64>().ok()?,
        };
        (sec, ms)
    } else {
        (rest, 0)
    };

    let seconds: u64 = seconds_str.trim().parse().ok()?;
    Some(minutes * 60_000 + seconds * 1_000 + millis)
}

pub(crate) fn parse_lrc_lines(raw: &str) -> Vec<LyricsLine> {
    let mut lines = Vec::new();

    for raw_line in raw.lines() {
        let mut rest = raw_line.trim();
        let mut timestamps = Vec::new();

        while let Some(after_open) = rest.strip_prefix('[') {
            let Some((tag, after_close)) = after_open.split_once(']') else {
                break;
            };
            if let Some(ms) = parse_lrc_timestamp(tag) {
                timestamps.push(ms);
            }
            rest = after_close.trim_start();
        }

        let text = rest.trim();
        if timestamps.is_empty() || text.is_empty() {
            continue;
        }

        for ts in timestamps {
            lines.push(LyricsLine {
                time_ms: Some(ts),
                text: text.to_string(),
            });
        }
    }

    lines.sort_by_key(|line| line.time_ms.unwrap_or(0));
    lines
}

pub(crate) fn parse_plain_lines(raw: &str) -> Vec<LyricsLine> {
    raw.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| LyricsLine {
            time_ms: None,
            text: line.to_string(),
        })
        .collect()
}

pub(crate) fn is_spotify_aumid(aumid: &str) -> bool {
    let lower = aumid.to_ascii_lowercase();
    lower.contains("spotify.exe") || lower.contains("spotifyab.spotifymusic")
}

pub(crate) fn is_spotify_process_path(path: &str) -> bool {
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case("spotify.exe"))
}

unsafe extern "system" fn minimize_spotify_window_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let is_visible = unsafe { IsWindowVisible(hwnd).as_bool() };
    if !is_visible {
        return BOOL(1);
    }

    let mut pid: u32 = 0;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pid == 0 {
        return BOOL(1);
    }

    let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }) else {
        return BOOL(1);
    };

    let mut buffer = [0u16; 260];
    let mut len = buffer.len() as u32;
    let queried = unsafe {
        QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buffer.as_mut_ptr()),
            &mut len,
        )
    };
    let _ = unsafe { CloseHandle(handle) };

    if queried.is_ok() {
        let image_path = String::from_utf16_lossy(&buffer[..len as usize]);
        if is_spotify_process_path(&image_path) {
            let _ = unsafe { ShowWindow(hwnd, SW_MINIMIZE) };
            let minimized = unsafe { &mut *(lparam.0 as *mut bool) };
            *minimized = true;
        }
    }

    BOOL(1)
}

fn minimize_visible_spotify_windows() -> bool {
    let mut minimized = false;
    let lparam = LPARAM((&mut minimized as *mut bool) as isize);
    let _ = unsafe { EnumWindows(Some(minimize_spotify_window_proc), lparam) };
    minimized
}

pub(crate) fn encode_base64(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = u32::from(*chunk.get(1).unwrap_or(&0));
        let b2 = u32::from(*chunk.get(2).unwrap_or(&0));
        let combined = (b0 << 16) | (b1 << 8) | b2;

        output.push(BASE64_ALPHABET[((combined >> 18) & 0x3f) as usize] as char);
        output.push(BASE64_ALPHABET[((combined >> 12) & 0x3f) as usize] as char);

        if chunk.len() > 1 {
            output.push(BASE64_ALPHABET[((combined >> 6) & 0x3f) as usize] as char);
        } else {
            output.push('=');
        }

        if chunk.len() > 2 {
            output.push(BASE64_ALPHABET[(combined & 0x3f) as usize] as char);
        } else {
            output.push('=');
        }
    }
    output
}

pub(crate) fn to_data_url(content_type: &str, bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() || bytes.len() > MAX_THUMBNAIL_BYTES {
        return None;
    }

    let mime = if content_type.trim().is_empty() {
        "image/png"
    } else {
        content_type.trim()
    };

    Some(format!("data:{mime};base64,{}", encode_base64(bytes)))
}

async fn find_spotify_session() -> Result<Option<GlobalSystemMediaTransportControlsSession>, String>
{
    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|error| error.to_string())?
        .await
        .map_err(|error| error.to_string())?;

    let sessions = manager.GetSessions().map_err(|error| error.to_string())?;
    let count = sessions.Size().map_err(|error| error.to_string())?;

    for index in 0..count {
        let session = sessions.GetAt(index).map_err(|error| error.to_string())?;
        let aumid = session
            .SourceAppUserModelId()
            .map(|id| id.to_string_lossy())
            .unwrap_or_default();
        if is_spotify_aumid(&aumid) {
            return Ok(Some(session));
        }
    }

    Ok(None)
}

async fn read_spotify_snapshot() -> Result<MediaSnapshot, String> {
    let Some(session) = find_spotify_session().await? else {
        return Ok(MediaSnapshot::unavailable());
    };

    let playback_info = session
        .GetPlaybackInfo()
        .map_err(|error| error.to_string())?;
    let raw_status = playback_info
        .PlaybackStatus()
        .map_err(|error| error.to_string())?;

    let status = match raw_status {
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing => {
            MediaPlaybackStatus::Playing
        }
        GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused => {
            MediaPlaybackStatus::Paused
        }
        _ => MediaPlaybackStatus::Idle,
    };

    let (position_seconds, duration_seconds, timeline_available) =
        if let Ok(timeline) = session.GetTimelineProperties() {
            let start_ticks = timeline.StartTime().map(|t| t.Duration).unwrap_or(0);
            let position_ticks = timeline.Position().map(|t| t.Duration).unwrap_or(0);
            let end_ticks = timeline.EndTime().map(|t| t.Duration).unwrap_or(0);
            let last_updated = timeline
                .LastUpdatedTime()
                .map(|t| t.UniversalTime)
                .unwrap_or(0);
            compute_timeline_seconds(
                start_ticks,
                position_ticks,
                end_ticks,
                last_updated,
                now_universal_time(),
                status == MediaPlaybackStatus::Playing,
            )
        } else {
            (0, 0, false)
        };

    let props_op = session
        .TryGetMediaPropertiesAsync()
        .map_err(|error| error.to_string())?;
    drop(session);

    let props = props_op.await.map_err(|error| error.to_string())?;

    let title = props
        .Title()
        .map(|value| value.to_string_lossy())
        .unwrap_or_default();
    let artist = props
        .Artist()
        .map(|value| value.to_string_lossy())
        .unwrap_or_default();
    let thumb_open_op = props
        .Thumbnail()
        .ok()
        .and_then(|thumb_ref| thumb_ref.OpenReadAsync().ok());
    drop(props);

    let thumbnail_data_url = if let Some(open_op) = thumb_open_op {
        let prep = match open_op.await {
            Ok(stream) => {
                let size_u64 = stream.Size().ok().unwrap_or(0);
                if size_u64 > 0 && size_u64 <= MAX_THUMBNAIL_BYTES as u64 {
                    let reader = stream
                        .GetInputStreamAt(0)
                        .ok()
                        .and_then(|input_stream| DataReader::CreateDataReader(&input_stream).ok());
                    let content_type = stream
                        .ContentType()
                        .map(|value| value.to_string_lossy())
                        .unwrap_or_else(|_| "image/png".to_string());
                    reader.map(|r| (r, size_u64 as u32, content_type))
                } else {
                    None
                }
            }
            Err(_) => None,
        };

        if let Some((reader, size, content_type)) = prep {
            let load_op = reader.LoadAsync(size).ok();
            if let Some(op) = load_op {
                if let Ok(loaded) = op.await {
                    let loaded = loaded as usize;
                    if loaded > 0 && loaded <= MAX_THUMBNAIL_BYTES {
                        let mut buffer = vec![0u8; loaded];
                        if reader.ReadBytes(&mut buffer).is_ok() {
                            to_data_url(&content_type, &buffer)
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        }
    } else {
        None
    };

    Ok(MediaSnapshot {
        available: true,
        status,
        title,
        artist,
        thumbnail_data_url,
        position_seconds,
        duration_seconds,
        timeline_available,
    })
}

#[tauri::command]
pub async fn get_media_state() -> Result<MediaSnapshot, String> {
    read_spotify_snapshot().await
}

#[tauri::command]
pub async fn media_play_pause() -> Result<MediaSnapshot, String> {
    let session = find_spotify_session()
        .await?
        .ok_or_else(|| "Spotify tidak ditemukan. Buka Spotify terlebih dahulu.".to_string())?;

    let toggle_op = session
        .TryTogglePlayPauseAsync()
        .map_err(|error| error.to_string())?;
    drop(session);
    toggle_op.await.map_err(|error| error.to_string())?;

    read_spotify_snapshot().await
}

#[tauri::command]
pub async fn media_next() -> Result<MediaSnapshot, String> {
    let session = find_spotify_session()
        .await?
        .ok_or_else(|| "Spotify tidak ditemukan. Buka Spotify terlebih dahulu.".to_string())?;

    let next_op = session
        .TrySkipNextAsync()
        .map_err(|error| error.to_string())?;
    drop(session);
    next_op.await.map_err(|error| error.to_string())?;

    read_spotify_snapshot().await
}

#[tauri::command]
pub async fn media_previous() -> Result<MediaSnapshot, String> {
    let session = find_spotify_session()
        .await?
        .ok_or_else(|| "Spotify tidak ditemukan. Buka Spotify terlebih dahulu.".to_string())?;

    let prev_op = session
        .TrySkipPreviousAsync()
        .map_err(|error| error.to_string())?;
    drop(session);
    prev_op.await.map_err(|error| error.to_string())?;

    read_spotify_snapshot().await
}

#[tauri::command]
pub async fn open_and_minimize_spotify() -> Result<(), String> {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    Command::new("cmd")
        .args(["/C", "start", "", "spotify:"])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|error| format!("Gagal membuka Spotify: {error}"))?;

    tauri::async_runtime::spawn_blocking(|| {
        for _ in 0..20 {
            std::thread::sleep(Duration::from_millis(250));
            if minimize_visible_spotify_windows() {
                break;
            }
        }
    })
    .await
    .map_err(|error| error.to_string())?;

    Ok(())
}

#[tauri::command]
pub async fn get_lyrics(
    artist: String,
    title: String,
    duration_seconds: Option<u64>,
) -> Result<LyricsSnapshot, String> {
    let artist_trimmed = artist.trim().to_string();
    let title_trimmed = title.trim().to_string();

    if title_trimmed.is_empty() {
        return Ok(LyricsSnapshot {
            found: false,
            instrumental: false,
            synced: false,
            track_name: title_trimmed,
            artist_name: artist_trimmed,
            lines: Vec::new(),
            message: Some("Judul lagu tidak tersedia.".to_string()),
        });
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut request = ureq::get("https://lrclib.net/api/get")
            .header("User-Agent", LRCLIB_USER_AGENT)
            .query("artist_name", &artist_trimmed)
            .query("track_name", &title_trimmed);

        if let Some(duration) = duration_seconds.filter(|&d| d > 0) {
            request = request.query("duration", &duration.to_string());
        }

        let response = match request.call() {
            Ok(resp) => resp,
            Err(ureq::Error::StatusCode(404)) => {
                return Ok(LyricsSnapshot {
                    found: false,
                    instrumental: false,
                    synced: false,
                    track_name: title_trimmed,
                    artist_name: artist_trimmed,
                    lines: Vec::new(),
                    message: Some("Lirik tidak ditemukan untuk lagu ini.".to_string()),
                });
            }
            Err(error) => return Err(format!("Gagal mengambil lirik: {error}")),
        };

        let mut response = response;
        let body = response
            .body_mut()
            .read_to_string()
            .map_err(|error| format!("Gagal membaca respons lirik: {error}"))?;
        let payload: LrcLibResponse = serde_json::from_str(&body)
            .map_err(|error| format!("Format lirik tidak valid: {error}"))?;

        let resolved_title = payload.track_name.unwrap_or(title_trimmed);
        let resolved_artist = payload.artist_name.unwrap_or(artist_trimmed);

        if payload.instrumental.unwrap_or(false) {
            return Ok(LyricsSnapshot {
                found: true,
                instrumental: true,
                synced: false,
                track_name: resolved_title,
                artist_name: resolved_artist,
                lines: Vec::new(),
                message: Some("Lagu ini instrumental.".to_string()),
            });
        }

        if let Some(synced_raw) = payload.synced_lyrics {
            let synced_lines = parse_lrc_lines(&synced_raw);
            if !synced_lines.is_empty() {
                return Ok(LyricsSnapshot {
                    found: true,
                    instrumental: false,
                    synced: true,
                    track_name: resolved_title,
                    artist_name: resolved_artist,
                    lines: synced_lines,
                    message: None,
                });
            }
        }

        if let Some(plain_raw) = payload.plain_lyrics {
            let plain_lines = parse_plain_lines(&plain_raw);
            if !plain_lines.is_empty() {
                return Ok(LyricsSnapshot {
                    found: true,
                    instrumental: false,
                    synced: false,
                    track_name: resolved_title,
                    artist_name: resolved_artist,
                    lines: plain_lines,
                    message: None,
                });
            }
        }

        Ok(LyricsSnapshot {
            found: false,
            instrumental: false,
            synced: false,
            track_name: resolved_title,
            artist_name: resolved_artist,
            lines: Vec::new(),
            message: Some("Lirik tidak ditemukan untuk lagu ini.".to_string()),
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{
        LyricsLine, TICKS_PER_SECOND, compute_timeline_seconds, encode_base64, is_spotify_aumid,
        is_spotify_process_path, parse_lrc_lines, parse_plain_lines, to_data_url,
    };

    #[test]
    fn matches_spotify_desktop_and_store_aumids() {
        assert!(is_spotify_aumid("Spotify.exe"));
        assert!(is_spotify_aumid(
            "C:\\Users\\User\\AppData\\Roaming\\Spotify\\Spotify.exe"
        ));
        assert!(is_spotify_aumid(
            "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"
        ));
        assert!(!is_spotify_aumid("msedge.exe"));
        assert!(!is_spotify_aumid(""));
    }

    #[test]
    fn encodes_base64_and_builds_data_url() {
        assert_eq!(encode_base64(b"Man"), "TWFu");
        assert_eq!(encode_base64(b"Ma"), "TWE=");
        assert_eq!(encode_base64(b"M"), "TQ==");
        assert_eq!(to_data_url("image/png", &[]), None);
        assert_eq!(
            to_data_url("image/jpeg", b"abc"),
            Some("data:image/jpeg;base64,YWJj".to_string())
        );
    }

    #[test]
    fn matches_spotify_executable_paths() {
        assert!(is_spotify_process_path(
            "C:\\Users\\User\\AppData\\Roaming\\Spotify\\Spotify.exe"
        ));
        assert!(is_spotify_process_path("spotify.exe"));
        assert!(!is_spotify_process_path("C:\\Windows\\System32\\cmd.exe"));
    }

    #[test]
    fn interpolates_and_clamps_timeline_seconds() {
        let start = 0;
        let end = 200 * TICKS_PER_SECOND;
        let last_updated = 1_000 * TICKS_PER_SECOND;

        // Playing: 45s + 10s elapsed = 55s
        assert_eq!(
            compute_timeline_seconds(
                start,
                45 * TICKS_PER_SECOND,
                end,
                last_updated,
                last_updated + 10 * TICKS_PER_SECOND,
                true,
            ),
            (55, 200, true)
        );

        // Paused: does not advance past reported position
        assert_eq!(
            compute_timeline_seconds(
                start,
                45 * TICKS_PER_SECOND,
                end,
                last_updated,
                last_updated + 10 * TICKS_PER_SECOND,
                false,
            ),
            (45, 200, true)
        );

        // Clamped to [start, end]
        assert_eq!(
            compute_timeline_seconds(
                10 * TICKS_PER_SECOND,
                5 * TICKS_PER_SECOND,
                end,
                last_updated,
                last_updated,
                false,
            ),
            (0, 190, true)
        );
        assert_eq!(
            compute_timeline_seconds(
                start,
                195 * TICKS_PER_SECOND,
                end,
                last_updated,
                last_updated + 30 * TICKS_PER_SECOND,
                true,
            ),
            (200, 200, true)
        );

        // Invalid range
        assert_eq!(
            compute_timeline_seconds(100, 50, 100, 0, 0, true),
            (0, 0, false)
        );
    }

    #[test]
    fn parses_lrc_and_plain_lyrics() {
        let lrc = "\
[ar:Nadi]
[00:05.50] Baris pertama
[00:12.345] Baris kedua
[00:18.00]
[01:02.05][01:30.00] Refrain
";
        let parsed = parse_lrc_lines(lrc);
        assert_eq!(
            parsed,
            vec![
                LyricsLine {
                    time_ms: Some(5_500),
                    text: "Baris pertama".to_string(),
                },
                LyricsLine {
                    time_ms: Some(12_345),
                    text: "Baris kedua".to_string(),
                },
                LyricsLine {
                    time_ms: Some(62_050),
                    text: "Refrain".to_string(),
                },
                LyricsLine {
                    time_ms: Some(90_000),
                    text: "Refrain".to_string(),
                },
            ]
        );

        let plain = parse_plain_lines("Line one\n\n  Line two  \r\n");
        assert_eq!(
            plain,
            vec![
                LyricsLine {
                    time_ms: None,
                    text: "Line one".to_string(),
                },
                LyricsLine {
                    time_ms: None,
                    text: "Line two".to_string(),
                },
            ]
        );
    }
}
