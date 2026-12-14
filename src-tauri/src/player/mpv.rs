use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_int, c_void};
use std::path::PathBuf;
use std::ptr::null;
use std::sync::Arc;
use std::time::{Duration, Instant};

use libloading::Library;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::sync::Mutex;

pub const MAX_BUFFERING_RETRIES: u32 = 8;
pub const FIRST_RETRY_DELAY_MS: u64 = 3_000;
pub const MAX_RETRY_DELAY_MS: u64 = 30_000;
pub const INITIAL_BUFFERING_TIMEOUT_MS: u64 = 6_000;
pub const REBUFFER_TIMEOUT_MS: u64 = 3_000;
pub const LIVE_TIMESHIFT_STEP_MS: i64 = 10_000;
pub const LIVE_EDGE_THRESHOLD_MS: i64 = 5_000;

const MPV_FORMAT_INT64: c_int = 4;
const MPV_FORMAT_DOUBLE: c_int = 5;

#[repr(C)]
pub struct MpvHandle {
    _private: [u8; 0],
}

#[repr(C)]
pub struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

#[derive(Debug, Error)]
pub enum MpvError {
    #[error("libmpv-2.dll non trovata")]
    LibraryNotFound,
    #[error("Errore caricamento libmpv-2.dll: {0}")]
    Load(#[from] libloading::Error),
    #[error("mpv_create ha restituito null")]
    CreateFailed,
    #[error("Errore mpv ({code}): {message}")]
    MpvCode { code: i32, message: String },
    #[error("Stringa non valida (NUL byte)")]
    InvalidString,
}

pub struct MpvLib {
    _lib: Library,
    mpv_create: unsafe extern "C" fn() -> *mut MpvHandle,
    mpv_initialize: unsafe extern "C" fn(*mut MpvHandle) -> c_int,
    mpv_terminate_destroy: unsafe extern "C" fn(*mut MpvHandle),
    mpv_command: unsafe extern "C" fn(*mut MpvHandle, *const *const c_char) -> c_int,
    mpv_set_option_string:
        unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int,
    mpv_set_property_string:
        unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int,
    mpv_get_property_string: unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> *mut c_char,
    mpv_get_property:
        unsafe extern "C" fn(*mut MpvHandle, *const c_char, c_int, *mut c_void) -> c_int,
    mpv_set_property:
        unsafe extern "C" fn(*mut MpvHandle, *const c_char, c_int, *mut c_void) -> c_int,
    mpv_free: unsafe extern "C" fn(*mut c_void),
    mpv_wait_event: unsafe extern "C" fn(*mut MpvHandle, f64) -> *mut MpvEvent,
    mpv_error_string: unsafe extern "C" fn(c_int) -> *const c_char,
}

unsafe impl Send for MpvLib {}
unsafe impl Sync for MpvLib {}

impl MpvLib {
    pub fn find_dll_path() -> Option<PathBuf> {
        let mut candidates = Vec::new();
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                candidates.push(dir.join("libmpv-2.dll"));
                candidates.push(dir.join("resources").join("libmpv-2.dll"));
            }
        }
        candidates.push(PathBuf::from("resources/libmpv-2.dll"));
        candidates.push(PathBuf::from("src-tauri/resources/libmpv-2.dll"));
        if let Ok(manifest) = std::env::var("CARGO_MANIFEST_DIR") {
            candidates.push(PathBuf::from(manifest).join("resources").join("libmpv-2.dll"));
        }
        candidates.into_iter().find(|p| p.exists())
    }

    pub fn load() -> Result<Self, MpvError> {
        let path = Self::find_dll_path().ok_or(MpvError::LibraryNotFound)?;
        unsafe {
            let lib = Library::new(path)?;
            let mpv_create = *lib.get(b"mpv_create\0")?;
            let mpv_initialize = *lib.get(b"mpv_initialize\0")?;
            let mpv_terminate_destroy = *lib.get(b"mpv_terminate_destroy\0")?;
            let mpv_command = *lib.get(b"mpv_command\0")?;
            let mpv_set_option_string = *lib.get(b"mpv_set_option_string\0")?;
            let mpv_set_property_string = *lib.get(b"mpv_set_property_string\0")?;
            let mpv_get_property_string = *lib.get(b"mpv_get_property_string\0")?;
            let mpv_get_property = *lib.get(b"mpv_get_property\0")?;
            let mpv_set_property = *lib.get(b"mpv_set_property\0")?;
            let mpv_free = *lib.get(b"mpv_free\0")?;
            let mpv_wait_event = *lib.get(b"mpv_wait_event\0")?;
            let mpv_error_string = *lib.get(b"mpv_error_string\0")?;
            Ok(Self {
                _lib: lib,
                mpv_create,
                mpv_initialize,
                mpv_terminate_destroy,
                mpv_command,
                mpv_set_option_string,
                mpv_set_property_string,
                mpv_get_property_string,
                mpv_get_property,
                mpv_set_property,
                mpv_free,
                mpv_wait_event,
                mpv_error_string,
            })
        }
    }

    pub fn error_str(&self, code: i32) -> String {
        unsafe {
            let ptr = (self.mpv_error_string)(code);
            if ptr.is_null() {
                format!("mpv error {code}")
            } else {
                CStr::from_ptr(ptr).to_string_lossy().into_owned()
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MediaTrack {
    pub id: i64,
    pub track_type: String,
    pub title: Option<String>,
    pub lang: Option<String>,
    pub codec: Option<String>,
    pub selected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayerSnapshot {
    pub paused: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub speed: f64,
    pub volume: i64,
    pub video_width: i64,
    pub video_height: i64,
    pub quality_label: Option<String>,
    pub demuxer_cache_duration: f64,
    pub buffering: bool,
}

pub fn calculate_retry_delay_ms(attempt: u32) -> u64 {
    let a = attempt as u64;
    (FIRST_RETRY_DELAY_MS + a * a * 500).min(MAX_RETRY_DELAY_MS)
}

pub fn build_stream_variants(url: &str) -> Vec<String> {
    let mut variants = vec![url.to_string()];
    if let Some(stripped) = url.strip_suffix(".m3u8") {
        variants.push(format!("{stripped}.ts"));
    } else if let Some(stripped) = url.strip_suffix(".ts") {
        variants.push(format!("{stripped}.m3u8"));
    } else if url.contains(".m3u8?") {
        variants.push(url.replacen(".m3u8?", ".ts?", 1));
    } else if url.contains(".ts?") {
        variants.push(url.replacen(".ts?", ".m3u8?", 1));
    }
    variants
}

pub fn video_quality_label(height: i64) -> Option<String> {
    if height >= 2160 {
        Some("4K".to_string())
    } else if height >= 1440 {
        Some("1440p".to_string())
    } else if height >= 1080 {
        Some("1080p".to_string())
    } else if height >= 720 {
        Some("720p".to_string())
    } else if height >= 576 {
        Some("576p".to_string())
    } else if height >= 480 {
        Some("480p".to_string())
    } else if height >= 360 {
        Some("360p".to_string())
    } else if height > 0 {
        Some(format!("{height}p"))
    } else {
        None
    }
}

pub struct MpvEngine {
    lib: Arc<MpvLib>,
    handle: *mut MpvHandle,
    is_live: bool,
    stream_variants: Vec<String>,
    variant_index: usize,
    buffering_retry_count: u32,
    has_reached_ready: bool,
}

unsafe impl Send for MpvEngine {}
unsafe impl Sync for MpvEngine {}

impl MpvEngine {
    pub fn create(wid: Option<isize>, is_live: bool) -> Result<Self, MpvError> {
        let lib = Arc::new(MpvLib::load()?);
        let handle = unsafe { (lib.mpv_create)() };
        if handle.is_null() {
            return Err(MpvError::CreateFailed);
        }

        let engine = Self {
            lib,
            handle,
            is_live,
            stream_variants: Vec::new(),
            variant_index: 0,
            buffering_retry_count: 0,
            has_reached_ready: false,
        };

        engine.set_option("vo", "gpu")?;
        engine.set_option("gpu-api", "d3d11")?;
        engine.set_option("hwdec", "d3d11va")?;
        engine.set_option("user-agent", "WaveStream/1.0")?;
        engine.set_option("cache", "yes")?;
        engine.set_option("network-timeout", "15")?;
        engine.set_option("ytdl", "no")?;
        engine.set_option("keep-open", "yes")?;
        if is_live {
            engine.set_option("demuxer-max-bytes", "67108864")?;
            engine.set_option("demuxer-max-back-bytes", "67108864")?;
        }
        if let Some(w) = wid {
            engine.set_option("wid", &w.to_string())?;
        }

        let init_code = unsafe { (engine.lib.mpv_initialize)(engine.handle) };
        if init_code < 0 {
            return Err(MpvError::MpvCode {
                code: init_code,
                message: engine.lib.error_str(init_code),
            });
        }

        Ok(engine)
    }

    pub fn set_option(&self, name: &str, value: &str) -> Result<(), MpvError> {
        let c_name = CString::new(name).map_err(|_| MpvError::InvalidString)?;
        let c_val = CString::new(value).map_err(|_| MpvError::InvalidString)?;
        let code = unsafe {
            (self.lib.mpv_set_option_string)(self.handle, c_name.as_ptr(), c_val.as_ptr())
        };
        if code < 0 {
            return Err(MpvError::MpvCode {
                code,
                message: self.lib.error_str(code),
            });
        }
        Ok(())
    }

    pub fn set_property_string(&self, name: &str, value: &str) -> Result<(), MpvError> {
        let c_name = CString::new(name).map_err(|_| MpvError::InvalidString)?;
        let c_val = CString::new(value).map_err(|_| MpvError::InvalidString)?;
        let code = unsafe {
            (self.lib.mpv_set_property_string)(self.handle, c_name.as_ptr(), c_val.as_ptr())
        };
        if code < 0 {
            return Err(MpvError::MpvCode {
                code,
                message: self.lib.error_str(code),
            });
        }
        Ok(())
    }

    pub fn get_property_string(&self, name: &str) -> Option<String> {
        let c_name = CString::new(name).ok()?;
        unsafe {
            let ptr = (self.lib.mpv_get_property_string)(self.handle, c_name.as_ptr());
            if ptr.is_null() {
                return None;
            }
            let s = CStr::from_ptr(ptr).to_string_lossy().into_owned();
            (self.lib.mpv_free)(ptr as *mut c_void);
            Some(s)
        }
    }

    pub fn get_property_f64(&self, name: &str) -> Option<f64> {
        let c_name = CString::new(name).ok()?;
        let mut val: f64 = 0.0;
        let code = unsafe {
            (self.lib.mpv_get_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast::<c_void>(),
            )
        };
        if code >= 0 {
            Some(val)
        } else {
            None
        }
    }

    pub fn get_property_i64(&self, name: &str) -> Option<i64> {
        let c_name = CString::new(name).ok()?;
        let mut val: i64 = 0;
        let code = unsafe {
            (self.lib.mpv_get_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast::<c_void>(),
            )
        };
        if code >= 0 {
            Some(val)
        } else {
            None
        }
    }

    pub fn set_property_f64(&self, name: &str, mut val: f64) -> Result<(), MpvError> {
        let c_name = CString::new(name).map_err(|_| MpvError::InvalidString)?;
        let code = unsafe {
            (self.lib.mpv_set_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast::<c_void>(),
            )
        };
        if code < 0 {
            return Err(MpvError::MpvCode {
                code,
                message: self.lib.error_str(code),
            });
        }
        Ok(())
    }

    pub fn set_property_i64(&self, name: &str, mut val: i64) -> Result<(), MpvError> {
        let c_name = CString::new(name).map_err(|_| MpvError::InvalidString)?;
        let code = unsafe {
            (self.lib.mpv_set_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast::<c_void>(),
            )
        };
        if code < 0 {
            return Err(MpvError::MpvCode {
                code,
                message: self.lib.error_str(code),
            });
        }
        Ok(())
    }

    pub fn command(&self, args: &[&str]) -> Result<(), MpvError> {
        let c_args: Vec<CString> = args
            .iter()
            .map(|a| CString::new(*a).map_err(|_| MpvError::InvalidString))
            .collect::<Result<_, _>>()?;
        let mut ptrs: Vec<*const c_char> = c_args.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(null());
        let code = unsafe { (self.lib.mpv_command)(self.handle, ptrs.as_ptr()) };
        if code < 0 {
            return Err(MpvError::MpvCode {
                code,
                message: self.lib.error_str(code),
            });
        }
        Ok(())
    }

    pub fn load_url(&mut self, url: &str) -> Result<(), MpvError> {
        self.stream_variants = build_stream_variants(url);
        self.variant_index = 0;
        self.buffering_retry_count = 0;
        self.has_reached_ready = false;
        self.command(&["loadfile", url, "replace"])
    }

    pub fn try_switch_stream_variant(&mut self) -> Result<bool, MpvError> {
        if self.has_reached_ready || self.variant_index + 1 >= self.stream_variants.len() {
            return Ok(false);
        }
        self.variant_index += 1;
        let next_url = self.stream_variants[self.variant_index].clone();
        self.command(&["loadfile", &next_url, "replace"])?;
        Ok(true)
    }

    pub fn on_buffering_timeout(&mut self) -> Result<Option<u64>, MpvError> {
        if !self.is_live {
            return Ok(None);
        }
        if self.try_switch_stream_variant()? {
            return Ok(Some(INITIAL_BUFFERING_TIMEOUT_MS));
        }
        self.buffering_retry_count += 1;
        if self.buffering_retry_count > MAX_BUFFERING_RETRIES {
            return Ok(None);
        }
        let current_url = self
            .stream_variants
            .get(self.variant_index)
            .cloned()
            .unwrap_or_default();
        if !current_url.is_empty() {
            self.command(&["loadfile", &current_url, "replace"])?;
        }
        Ok(Some(calculate_retry_delay_ms(self.buffering_retry_count)))
    }

    pub fn mark_ready(&mut self) {
        self.has_reached_ready = true;
        self.buffering_retry_count = 0;
    }

    pub fn buffering_timeout_ms(&self) -> u64 {
        if self.has_reached_ready {
            REBUFFER_TIMEOUT_MS
        } else {
            INITIAL_BUFFERING_TIMEOUT_MS
        }
    }

    pub fn play(&self) -> Result<(), MpvError> {
        self.set_property_string("pause", "no")
    }

    pub fn pause(&self) -> Result<(), MpvError> {
        self.set_property_string("pause", "yes")
    }

    pub fn seek_absolute(&self, seconds: f64) -> Result<(), MpvError> {
        self.command(&["seek", &format!("{seconds:.3}"), "absolute"])
    }

    pub fn seek_relative(&self, delta_seconds: f64) -> Result<(), MpvError> {
        self.command(&["seek", &format!("{delta_seconds:.3}"), "relative"])
    }

    pub fn timeshift_live(&self, forward: bool) -> Result<(), MpvError> {
        let step_sec = (LIVE_TIMESHIFT_STEP_MS as f64) / 1000.0;
        self.seek_relative(if forward { step_sec } else { -step_sec })
    }

    pub fn jump_to_live_edge(&self) -> Result<(), MpvError> {
        if let Some(dur) = self.get_property_f64("duration") {
            let target = (dur - (LIVE_EDGE_THRESHOLD_MS as f64 / 1000.0)).max(0.0);
            return self.seek_absolute(target);
        }
        Ok(())
    }

    pub fn set_speed(&self, speed: f64) -> Result<(), MpvError> {
        let clamped = speed.clamp(0.5, 2.0);
        self.set_property_f64("speed", clamped)
    }

    pub fn set_volume(&self, volume: i64) -> Result<(), MpvError> {
        self.set_property_i64("volume", volume.clamp(0, 150))
    }

    pub fn set_audio_track(&self, aid: i64) -> Result<(), MpvError> {
        self.set_property_i64("aid", aid)
    }

    pub fn set_subtitle_track(&self, sid: Option<i64>) -> Result<(), MpvError> {
        match sid {
            Some(id) => self.set_property_i64("sid", id),
            None => self.set_property_string("sid", "no"),
        }
    }

    pub fn sub_add(&self, path: &str) -> Result<(), MpvError> {
        self.command(&["sub-add", path, "select"])
    }

    pub fn get_tracks(&self) -> Vec<MediaTrack> {
        let Some(raw) = self.get_property_string("track-list") else {
            return Vec::new();
        };
        let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(&raw) else {
            return Vec::new();
        };
        arr.into_iter()
            .filter_map(|v| {
                let id = v.get("id").and_then(|x| x.as_i64())?;
                let track_type = v.get("type").and_then(|x| x.as_str())?.to_string();
                Some(MediaTrack {
                    id,
                    track_type,
                    title: v.get("title").and_then(|x| x.as_str()).map(|s| s.to_string()),
                    lang: v.get("lang").and_then(|x| x.as_str()).map(|s| s.to_string()),
                    codec: v.get("codec").and_then(|x| x.as_str()).map(|s| s.to_string()),
                    selected: v.get("selected").and_then(|x| x.as_bool()).unwrap_or(false),
                })
            })
            .collect()
    }

    pub fn snapshot(&self) -> PlayerSnapshot {
        let paused = self
            .get_property_string("pause")
            .is_some_and(|s| s == "yes");
        let position_sec = self.get_property_f64("time-pos").unwrap_or(0.0);
        let duration_sec = self.get_property_f64("duration").unwrap_or(0.0);
        let speed = self.get_property_f64("speed").unwrap_or(1.0);
        let volume = self.get_property_i64("volume").unwrap_or(100);
        let video_width = self.get_property_i64("width").unwrap_or(0);
        let video_height = self.get_property_i64("height").unwrap_or(0);
        let demuxer_cache_duration = self.get_property_f64("demuxer-cache-duration").unwrap_or(0.0);
        let buffering = self
            .get_property_string("paused-for-cache")
            .is_some_and(|s| s == "yes");

        PlayerSnapshot {
            paused,
            position_sec,
            duration_sec,
            speed,
            volume,
            video_width,
            video_height,
            quality_label: video_quality_label(video_height),
            demuxer_cache_duration,
            buffering,
        }
    }

    pub fn poll_event(&self, timeout_sec: f64) -> Option<i32> {
        let ev = unsafe { (self.lib.mpv_wait_event)(self.handle, timeout_sec) };
        if ev.is_null() {
            None
        } else {
            Some(unsafe { (*ev).event_id })
        }
    }
}

impl Drop for MpvEngine {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            unsafe {
                (self.lib.mpv_terminate_destroy)(self.handle);
            }
            self.handle = std::ptr::null_mut();
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SleepTimerState {
    pub minutes: u32,
    pub remaining_seconds: u64,
    pub active: bool,
}

#[derive(Clone)]
pub struct SleepTimer {
    inner: Arc<Mutex<SleepTimerInner>>,
}

struct SleepTimerInner {
    minutes: u32,
    deadline: Option<Instant>,
}

impl Default for SleepTimer {
    fn default() -> Self {
        Self::new()
    }
}

impl SleepTimer {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(SleepTimerInner {
                minutes: 0,
                deadline: None,
            })),
        }
    }

    pub async fn set_minutes(&self, minutes: u32) {
        let mut guard = self.inner.lock().await;
        if minutes == 0 {
            guard.minutes = 0;
            guard.deadline = None;
        } else {
            guard.minutes = minutes;
            guard.deadline = Some(Instant::now() + Duration::from_secs(minutes as u64 * 60));
        }
    }

    pub async fn cancel(&self) {
        self.set_minutes(0).await;
    }

    /// Returns `(state, just_expired)`.
    pub async fn tick(&self) -> (SleepTimerState, bool) {
        let mut guard = self.inner.lock().await;
        let Some(deadline) = guard.deadline else {
            return (SleepTimerState::default(), false);
        };
        let now = Instant::now();
        if now >= deadline {
            guard.minutes = 0;
            guard.deadline = None;
            return (SleepTimerState::default(), true);
        }
        let left_ms = deadline.duration_since(now).as_millis() as u64;
        let remaining_seconds = (left_ms + 999) / 1000;
        (
            SleepTimerState {
                minutes: guard.minutes,
                remaining_seconds,
                active: true,
            },
            false,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_libmpv_load_create_initialize_destroy() {
        let lib = MpvLib::load().expect("libmpv-2.dll must be present and loadable");
        unsafe {
            let handle = (lib.mpv_create)();
            assert!(!handle.is_null(), "mpv_create returned null");
            let rc = (lib.mpv_initialize)(handle);
            assert!(rc >= 0, "mpv_initialize failed with code {rc}: {}", lib.error_str(rc));
            (lib.mpv_terminate_destroy)(handle);
        }
    }

    #[test]
    fn test_retry_backoff_and_variants() {
        assert_eq!(calculate_retry_delay_ms(0), 3_000);
        assert_eq!(calculate_retry_delay_ms(1), 3_500);
        assert_eq!(calculate_retry_delay_ms(8), 30_000);
        assert_eq!(
            build_stream_variants("http://host/live/123.ts"),
            vec!["http://host/live/123.ts", "http://host/live/123.m3u8"]
        );
        assert_eq!(video_quality_label(1080).as_deref(), Some("1080p"));
    }
}
