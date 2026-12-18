use serde::Serialize;
use serde_json::Value;
use std::time::{SystemTime, UNIX_EPOCH};

const ALADHAN_USER_AGENT: &str = "Nadi/0.1.0 (https://github.com/personal/nadi)";
const ALADHAN_ENDPOINT: &str = "https://api.aladhan.com/v1/timingsByCity";

const PRAYER_MAPPING: [(&str, &str); 5] = [
    ("Fajr", "Subuh"),
    ("Dhuhr", "Dzuhur"),
    ("Asr", "Ashar"),
    ("Maghrib", "Maghrib"),
    ("Isha", "Isya"),
];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PrayerTimeEntry {
    pub key: String,
    pub label: String,
    pub time: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PrayerTimesSnapshot {
    pub city: String,
    pub date_key: String,
    pub timings: Vec<PrayerTimeEntry>,
}

pub(crate) fn clean_prayer_time(raw: &str) -> Option<String> {
    let token = raw.split_whitespace().next()?.trim();
    let (hh_str, mm_str) = token.split_once(':')?;

    if hh_str.is_empty()
        || hh_str.len() > 2
        || mm_str.len() != 2
        || !hh_str.bytes().all(|b| b.is_ascii_digit())
        || !mm_str.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }

    let hh: u8 = hh_str.parse().ok()?;
    let mm: u8 = mm_str.parse().ok()?;
    if hh > 23 || mm > 59 {
        return None;
    }

    Some(format!("{hh:02}:{mm:02}"))
}

fn extract_gregorian_date_key(root: &Value) -> Option<String> {
    let raw = root
        .get("data")?
        .get("date")?
        .get("gregorian")?
        .get("date")?
        .as_str()?
        .trim();

    let mut parts = raw.split('-');
    let day = parts.next()?;
    let month = parts.next()?;
    let year = parts.next()?;
    if parts.next().is_some()
        || year.len() != 4
        || month.len() != 2
        || day.len() != 2
        || !year.bytes().all(|b| b.is_ascii_digit())
        || !month.bytes().all(|b| b.is_ascii_digit())
        || !day.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }

    Some(format!("{year}-{month}-{day}"))
}

fn fallback_utc_date_key() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let days = (secs / 86_400) as i64;
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    format!("{year:04}-{m:02}-{d:02}")
}

pub(crate) fn parse_aladhan_timings(
    city: &str,
    date_key: &str,
    body: &str,
) -> Result<PrayerTimesSnapshot, String> {
    let root: Value = serde_json::from_str(body)
        .map_err(|error| format!("Format jadwal tidak valid: {error}"))?;

    let timings_obj = root
        .get("data")
        .and_then(|data| data.get("timings"))
        .ok_or_else(|| "Data jadwal sholat tidak ditemukan.".to_string())?;

    let mut timings = Vec::with_capacity(PRAYER_MAPPING.len());
    for (api_key, label) in PRAYER_MAPPING {
        let raw_time = timings_obj
            .get(api_key)
            .and_then(Value::as_str)
            .ok_or_else(|| format!("Waktu {label} tidak tersedia."))?;

        let cleaned = clean_prayer_time(raw_time)
            .ok_or_else(|| format!("Format waktu {label} tidak valid."))?;

        timings.push(PrayerTimeEntry {
            key: api_key.to_string(),
            label: label.to_string(),
            time: cleaned,
        });
    }

    let resolved_date_key = if date_key.trim().is_empty() {
        extract_gregorian_date_key(&root).unwrap_or_else(fallback_utc_date_key)
    } else {
        date_key.trim().to_string()
    };

    Ok(PrayerTimesSnapshot {
        city: city.trim().to_string(),
        date_key: resolved_date_key,
        timings,
    })
}

#[tauri::command]
pub async fn get_prayer_times(city: String) -> Result<PrayerTimesSnapshot, String> {
    let trimmed_city = city.trim().to_string();
    if trimmed_city.is_empty() {
        return Err("Nama kota tidak boleh kosong.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut response = ureq::get(ALADHAN_ENDPOINT)
            .header("User-Agent", ALADHAN_USER_AGENT)
            .query("city", &trimmed_city)
            .query("country", "Indonesia")
            .query("method", "20")
            .call()
            .map_err(|error| format!("Gagal mengambil jadwal sholat: {error}"))?;

        let body = response
            .body_mut()
            .read_to_string()
            .map_err(|error| format!("Gagal membaca respons jadwal sholat: {error}"))?;

        parse_aladhan_timings(&trimmed_city, "", &body)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{PrayerTimeEntry, clean_prayer_time, parse_aladhan_timings};

    #[test]
    fn cleans_and_validates_prayer_times() {
        assert_eq!(clean_prayer_time("04:32"), Some("04:32".to_string()));
        assert_eq!(clean_prayer_time("04:32 (WIB)"), Some("04:32".to_string()));
        assert_eq!(
            clean_prayer_time(" 4:05 (WITA) "),
            Some("04:05".to_string())
        );
        assert_eq!(clean_prayer_time("23:59"), Some("23:59".to_string()));
        assert_eq!(clean_prayer_time("00:00"), Some("00:00".to_string()));

        assert_eq!(clean_prayer_time("24:00"), None);
        assert_eq!(clean_prayer_time("12:60"), None);
        assert_eq!(clean_prayer_time("12:5"), None);
        assert_eq!(clean_prayer_time("ab:cd"), None);
        assert_eq!(clean_prayer_time(""), None);
    }

    #[test]
    fn parses_aladhan_timings_snapshot() {
        let body = r#"{
            "code": 200,
            "data": {
                "timings": {
                    "Fajr": "04:18 (WIB)",
                    "Sunrise": "05:36 (WIB)",
                    "Dhuhr": "11:49 (WIB)",
                    "Asr": "15:11 (WIB)",
                    "Maghrib": "17:58 (WIB)",
                    "Isha": "19:11 (WIB)"
                },
                "date": {
                    "gregorian": {
                        "date": "18-12-2026"
                    }
                }
            }
        }"#;

        let snapshot = parse_aladhan_timings("Jakarta", "2026-12-18", body).unwrap();
        assert_eq!(snapshot.city, "Jakarta");
        assert_eq!(snapshot.date_key, "2026-12-18");
        assert_eq!(
            snapshot.timings,
            vec![
                PrayerTimeEntry {
                    key: "Fajr".to_string(),
                    label: "Subuh".to_string(),
                    time: "04:18".to_string(),
                },
                PrayerTimeEntry {
                    key: "Dhuhr".to_string(),
                    label: "Dzuhur".to_string(),
                    time: "11:49".to_string(),
                },
                PrayerTimeEntry {
                    key: "Asr".to_string(),
                    label: "Ashar".to_string(),
                    time: "15:11".to_string(),
                },
                PrayerTimeEntry {
                    key: "Maghrib".to_string(),
                    label: "Maghrib".to_string(),
                    time: "17:58".to_string(),
                },
                PrayerTimeEntry {
                    key: "Isha".to_string(),
                    label: "Isya".to_string(),
                    time: "19:11".to_string(),
                },
            ]
        );
    }

    #[test]
    fn extracts_date_key_when_omitted_and_rejects_missing_timings() {
        let body = r#"{
            "data": {
                "timings": {
                    "Fajr": "04:18",
                    "Dhuhr": "11:49",
                    "Asr": "15:11",
                    "Maghrib": "17:58",
                    "Isha": "19:11"
                },
                "date": {
                    "gregorian": {
                        "date": "18-12-2026"
                    }
                }
            }
        }"#;
        let snapshot = parse_aladhan_timings(" Bandung ", "", body).unwrap();
        assert_eq!(snapshot.city, "Bandung");
        assert_eq!(snapshot.date_key, "2026-12-18");

        let incomplete = r#"{"data":{"timings":{"Fajr":"04:18"}}}"#;
        assert!(parse_aladhan_timings("Jakarta", "2026-12-18", incomplete).is_err());
        assert!(parse_aladhan_timings("Jakarta", "2026-12-18", "not-json").is_err());
    }
}
