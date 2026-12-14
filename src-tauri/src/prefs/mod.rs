pub mod dpapi;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use self::dpapi::SecretsStore;

const SECRET_TMDB_API_KEY: &str = "tmdb_api_key";
const SECRET_OMDB_API_KEY: &str = "omdb_api_key";
const SECRET_OPENROUTER_API_KEY: &str = "openrouter_api_key";
const SECRET_GEMINI_API_KEY: &str = "gemini_api_key";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct UserPreferencesData {
    pub current_profile_id: Option<i64>,
    pub auto_start_mode: String,
    pub auto_start_profile_id: Option<i64>,
    pub theme_mode: String,
    pub accent_color: String,
    pub default_audio_language: String,
    pub default_subtitle_language: String,
    pub subtitles_enabled: bool,
    pub skip_intro_enabled: bool,
    pub auto_play_next: bool,
    pub credits_detection_enabled: bool,
    pub credits_detection_debug: bool,
    pub credits_audio_enabled: bool,
    pub introdb_enabled: bool,
    pub seek_forward_seconds: i32,
    pub seek_backward_seconds: i32,
    pub resume_threshold_percent: i32,
    pub player_volume_level: i32,
    pub epg_url: Option<String>,
    pub epg_auto_update: bool,
    pub epg_update_interval_hours: i32,
    pub epg_update_mode: String,
    pub epg_update_interval: String,
    pub epg_last_update: i64,
    pub epg_timezone: String,
    pub playlist_auto_update: bool,
    pub playlist_update_interval_hours: i32,
    pub download_wifi_only: bool,
    pub max_concurrent_downloads: i32,
    pub update_banner_dismissed_version: i32,
    pub startup_screen: String,
    pub live_layout_mode: String,
    pub setup_complete: bool,
    pub welcome_shown: bool,
    pub terms_accepted: bool,
    pub tmdb_last_update: i64,
    pub tmdb_popular_last_update: i64,
    pub assistant_tts_enabled: bool,
    pub assistant_tts_voice: Option<String>,
    pub assistant_tts_language: String,
    pub assistant_tts_rate: f32,
    pub assistant_tts_pitch: f32,
    pub assistant_tts_volume: f32,
}

impl Default for UserPreferencesData {
    fn default() -> Self {
        Self {
            current_profile_id: None,
            auto_start_mode: "none".to_string(),
            auto_start_profile_id: None,
            theme_mode: "dark".to_string(),
            accent_color: "violet".to_string(),
            default_audio_language: "ita".to_string(),
            default_subtitle_language: "it".to_string(),
            subtitles_enabled: false,
            skip_intro_enabled: true,
            auto_play_next: true,
            credits_detection_enabled: true,
            credits_detection_debug: false,
            credits_audio_enabled: true,
            introdb_enabled: true,
            seek_forward_seconds: 10,
            seek_backward_seconds: 10,
            resume_threshold_percent: 5,
            player_volume_level: 70,
            epg_url: None,
            epg_auto_update: true,
            epg_update_interval_hours: 12,
            epg_update_mode: "manual".to_string(),
            epg_update_interval: "startup".to_string(),
            epg_last_update: 0,
            epg_timezone: "auto".to_string(),
            playlist_auto_update: false,
            playlist_update_interval_hours: 24,
            download_wifi_only: false,
            max_concurrent_downloads: 2,
            update_banner_dismissed_version: 0,
            startup_screen: "movies".to_string(),
            live_layout_mode: "grid".to_string(),
            setup_complete: false,
            welcome_shown: false,
            terms_accepted: false,
            tmdb_last_update: 0,
            tmdb_popular_last_update: 0,
            assistant_tts_enabled: true,
            assistant_tts_voice: None,
            assistant_tts_language: "it-IT".to_string(),
            assistant_tts_rate: 1.0,
            assistant_tts_pitch: 1.0,
            assistant_tts_volume: 2.5,
        }
    }
}

#[derive(Clone)]
pub struct UserPreferences {
    prefs_path: PathBuf,
    data: Arc<RwLock<UserPreferencesData>>,
    secrets: Arc<Mutex<SecretsStore>>,
}

impl UserPreferences {
    pub fn load(prefs_path: impl AsRef<Path>, secrets_path: impl AsRef<Path>) -> Result<Self> {
        let prefs_path = prefs_path.as_ref().to_path_buf();
        let data = if prefs_path.exists() {
            let raw = fs::read_to_string(&prefs_path).context("failed to read prefs.json")?;
            if raw.trim().is_empty() {
                UserPreferencesData::default()
            } else {
                serde_json::from_str(&raw).context("failed to parse prefs.json")?
            }
        } else {
            UserPreferencesData::default()
        };

        let secrets = SecretsStore::load(secrets_path)?;

        Ok(Self {
            prefs_path,
            data: Arc::new(RwLock::new(data)),
            secrets: Arc::new(Mutex::new(secrets)),
        })
    }

    pub fn snapshot(&self) -> UserPreferencesData {
        self.data.read().expect("prefs lock poisoned").clone()
    }

    pub fn update<F>(&self, f: F) -> Result<UserPreferencesData>
    where
        F: FnOnce(&mut UserPreferencesData),
    {
        let updated = {
            let mut guard = self.data.write().expect("prefs lock poisoned");
            f(&mut guard);
            guard.clone()
        };
        self.save_data(&updated)?;
        Ok(updated)
    }

    pub fn replace(&self, new_data: UserPreferencesData) -> Result<()> {
        {
            let mut guard = self.data.write().expect("prefs lock poisoned");
            *guard = new_data.clone();
        }
        self.save_data(&new_data)
    }

    fn save_data(&self, data: &UserPreferencesData) -> Result<()> {
        if let Some(parent) = self.prefs_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        let json = serde_json::to_string_pretty(data)?;
        let tmp_path = self.prefs_path.with_extension("json.tmp");
        fs::write(&tmp_path, json.as_bytes())?;
        if self.prefs_path.exists() {
            let _ = fs::remove_file(&self.prefs_path);
        }
        fs::rename(&tmp_path, &self.prefs_path)?;
        Ok(())
    }

    pub fn get_secret(&self, key: &str) -> Option<String> {
        self.secrets.lock().expect("secrets lock poisoned").get(key)
    }

    pub fn set_secret(&self, key: &str, value: Option<&str>) -> Result<()> {
        self.secrets
            .lock()
            .expect("secrets lock poisoned")
            .set(key, value)
    }

    pub fn get_tmdb_api_key(&self) -> Option<String> {
        self.get_secret(SECRET_TMDB_API_KEY)
    }

    pub fn set_tmdb_api_key(&self, key: Option<&str>) -> Result<()> {
        self.set_secret(SECRET_TMDB_API_KEY, key)
    }

    pub fn get_omdb_api_key(&self) -> Option<String> {
        self.get_secret(SECRET_OMDB_API_KEY)
    }

    pub fn set_omdb_api_key(&self, key: Option<&str>) -> Result<()> {
        self.set_secret(SECRET_OMDB_API_KEY, key)
    }

    pub fn get_openrouter_api_key(&self) -> Option<String> {
        self.get_secret(SECRET_OPENROUTER_API_KEY)
    }

    pub fn set_openrouter_api_key(&self, key: Option<&str>) -> Result<()> {
        self.set_secret(SECRET_OPENROUTER_API_KEY, key)
    }

    pub fn get_gemini_api_key(&self) -> Option<String> {
        self.get_secret(SECRET_GEMINI_API_KEY)
    }

    pub fn set_gemini_api_key(&self, key: Option<&str>) -> Result<()> {
        self.set_secret(SECRET_GEMINI_API_KEY, key)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preferences_atomic_persistence_and_encrypted_keys() {
        let dir = std::env::temp_dir().join(format!("ws_prefs_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let prefs_path = dir.join("prefs.json");
        let secrets_path = dir.join("secrets.bin");

        let prefs = UserPreferences::load(&prefs_path, &secrets_path).unwrap();
        assert_eq!(prefs.snapshot().theme_mode, "dark");
        assert_eq!(prefs.snapshot().player_volume_level, 70);

        prefs
            .update(|p| {
                p.current_profile_id = Some(42);
                p.accent_color = "emerald".to_string();
                p.subtitles_enabled = true;
                p.setup_complete = true;
            })
            .unwrap();

        prefs.set_tmdb_api_key(Some("tmdb_key_test")).unwrap();
        prefs.set_omdb_api_key(Some("omdb_key_test")).unwrap();
        prefs.set_openrouter_api_key(Some("or_key_test")).unwrap();

        let reloaded = UserPreferences::load(&prefs_path, &secrets_path).unwrap();
        let snap = reloaded.snapshot();
        assert_eq!(snap.current_profile_id, Some(42));
        assert_eq!(snap.accent_color, "emerald");
        assert!(snap.subtitles_enabled);
        assert!(snap.setup_complete);
        assert_eq!(
            reloaded.get_tmdb_api_key().as_deref(),
            Some("tmdb_key_test")
        );
        assert_eq!(
            reloaded.get_omdb_api_key().as_deref(),
            Some("omdb_key_test")
        );
        assert_eq!(
            reloaded.get_openrouter_api_key().as_deref(),
            Some("or_key_test")
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
