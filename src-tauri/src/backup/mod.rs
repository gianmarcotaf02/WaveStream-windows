use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use chrono::Local;
use serde::{Deserialize, Serialize};

use crate::db::models::{CustomGroup, Favorite, Playlist, Profile, WatchProgress};
use crate::db::{now_millis, Database};
use crate::prefs::UserPreferences;

pub const BACKUP_VERSION: i32 = 1;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupData {
    pub version: i32,
    pub created_at: i64,
    #[serde(default)]
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub playlists: Vec<PlaylistBackup>,
    #[serde(default)]
    pub favorites: Vec<Favorite>,
    #[serde(default)]
    pub watch_progress: Vec<WatchProgress>,
    #[serde(default)]
    pub custom_groups: Vec<CustomGroup>,
    pub preferences: Option<PreferencesBackup>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistBackup {
    pub name: String,
    pub url: String,
    #[serde(rename = "type")]
    pub playlist_type: String,
    pub username: Option<String>,
    pub password: Option<String>,
    pub epg_url: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PreferencesBackup {
    pub omdb_api_key: Option<String>,
    pub auto_play_next: Option<bool>,
    pub subtitle_language: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupImportResult {
    pub profile_count: usize,
    pub playlist_count: usize,
    pub favorite_count: usize,
    pub watch_progress_count: usize,
    pub custom_group_count: usize,
}

pub struct BackupRepository;

impl BackupRepository {
    pub fn create_backup(db: &Database, prefs: &UserPreferences) -> Result<BackupData> {
        let profiles = db.get_all_profiles()?;
        let playlists = db
            .get_all_playlists()?
            .into_iter()
            .map(|p| PlaylistBackup {
                name: p.name,
                url: p.url,
                playlist_type: p.playlist_type,
                username: p.username,
                password: p.password,
                epg_url: p.epg_url,
            })
            .collect();
        let favorites = db.get_all_favorites()?;
        let watch_progress = db.get_all_watch_progress()?;
        let custom_groups = db.get_all_custom_groups()?;
        let snap = prefs.snapshot();

        Ok(BackupData {
            version: BACKUP_VERSION,
            created_at: now_millis(),
            profiles,
            playlists,
            favorites,
            watch_progress,
            custom_groups,
            preferences: Some(PreferencesBackup {
                omdb_api_key: prefs.get_omdb_api_key(),
                auto_play_next: Some(snap.auto_play_next),
                subtitle_language: Some(snap.default_subtitle_language),
            }),
        })
    }

    pub fn export_backup(
        db: &Database,
        prefs: &UserPreferences,
        dest_path: impl AsRef<Path>,
    ) -> Result<()> {
        let dest_path = dest_path.as_ref();
        if let Some(parent) = dest_path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        let backup = Self::create_backup(db, prefs)?;
        let json = serde_json::to_string_pretty(&backup)?;
        let tmp_path = dest_path.with_extension("json.tmp");
        fs::write(&tmp_path, json.as_bytes())?;
        if dest_path.exists() {
            let _ = fs::remove_file(dest_path);
        }
        fs::rename(&tmp_path, dest_path)?;
        Ok(())
    }

    pub fn export_backup_to_dir(
        db: &Database,
        prefs: &UserPreferences,
        backups_dir: impl AsRef<Path>,
    ) -> Result<PathBuf> {
        let dir = backups_dir.as_ref();
        fs::create_dir_all(dir)?;
        let stamp = Local::now().format("%Y%m%d_%H%M%S");
        let file_path = dir.join(format!("wavestream_backup_{stamp}.json"));
        Self::export_backup(db, prefs, &file_path)?;
        Ok(file_path)
    }

    pub fn import_backup(
        db: &Database,
        prefs: &UserPreferences,
        src_path: impl AsRef<Path>,
    ) -> Result<BackupImportResult> {
        let raw = fs::read_to_string(src_path.as_ref()).context("failed to read backup file")?;
        let backup: BackupData =
            serde_json::from_str(&raw).context("failed to parse backup JSON")?;
        Self::apply_backup(db, prefs, &backup)
    }

    pub fn apply_backup(
        db: &Database,
        prefs: &UserPreferences,
        backup: &BackupData,
    ) -> Result<BackupImportResult> {
        let now = now_millis();

        // Restore playlists first so profile playlistId references can be resolved if needed
        let mut playlist_ids: Vec<i64> = Vec::new();
        for pb in &backup.playlists {
            if let Some(existing) = db.get_playlist_by_url(&pb.url)? {
                playlist_ids.push(existing.id);
            } else {
                let id = db.insert_playlist(&Playlist {
                    id: 0,
                    name: pb.name.clone(),
                    playlist_type: pb.playlist_type.clone(),
                    url: pb.url.clone(),
                    username: pb.username.clone(),
                    password: pb.password.clone(),
                    epg_url: pb.epg_url.clone(),
                    is_enabled: true,
                    last_updated: now,
                    channel_count: 0,
                    movie_count: 0,
                    series_count: 0,
                    created_at: now,
                })?;
                playlist_ids.push(id);
            }
        }

        // Restore profiles and track old_id -> new_id mapping
        let mut profile_id_map: HashMap<i64, i64> = HashMap::new();
        for profile in &backup.profiles {
            let new_id = if let Some(existing) = db.get_profile_by_name(&profile.name)? {
                existing.id
            } else {
                let valid_playlist_id = match profile.playlist_id {
                    Some(pid) if db.get_playlist_by_id(pid)?.is_some() => Some(pid),
                    _ => playlist_ids.first().copied(),
                };
                let mut to_insert = profile.clone();
                to_insert.id = 0;
                to_insert.playlist_id = valid_playlist_id;
                db.insert_profile(&to_insert)?
            };
            profile_id_map.insert(profile.id, new_id);
        }

        // Restore favorites
        for fav in &backup.favorites {
            let mapped_profile = profile_id_map
                .get(&fav.profile_id)
                .copied()
                .unwrap_or(fav.profile_id);
            if db
                .get_favorite(mapped_profile, fav.content_type, fav.content_id)?
                .is_none()
            {
                let mut to_insert = fav.clone();
                to_insert.id = 0;
                to_insert.profile_id = mapped_profile;
                db.add_favorite(&to_insert)?;
            }
        }

        // Restore watch progress
        for wp in &backup.watch_progress {
            let mapped_profile = profile_id_map
                .get(&wp.profile_id)
                .copied()
                .unwrap_or(wp.profile_id);
            let mut to_upsert = wp.clone();
            to_upsert.id = 0;
            to_upsert.profile_id = mapped_profile;
            db.upsert_watch_progress(&to_upsert)?;
        }

        // Restore custom groups
        for cg in &backup.custom_groups {
            let mapped_profile = profile_id_map
                .get(&cg.profile_id)
                .copied()
                .unwrap_or(cg.profile_id);
            if db
                .get_custom_group_by_name(mapped_profile, &cg.name)?
                .is_none()
            {
                let mut to_insert = cg.clone();
                to_insert.id = 0;
                to_insert.profile_id = mapped_profile;
                db.insert_custom_group(&to_insert)?;
            }
        }

        // Restore preferences
        if let Some(p) = &backup.preferences {
            if let Some(key) = p.omdb_api_key.as_deref() {
                prefs.set_omdb_api_key(Some(key))?;
            }
            prefs.update(|data| {
                if let Some(auto_play) = p.auto_play_next {
                    data.auto_play_next = auto_play;
                }
                if let Some(sub_lang) = &p.subtitle_language {
                    data.default_subtitle_language = sub_lang.clone();
                }
            })?;
        }

        Ok(BackupImportResult {
            profile_count: backup.profiles.len(),
            playlist_count: backup.playlists.len(),
            favorite_count: backup.favorites.len(),
            watch_progress_count: backup.watch_progress.len(),
            custom_group_count: backup.custom_groups.len(),
        })
    }

    pub fn list_local_backups(backups_dir: impl AsRef<Path>) -> Result<Vec<PathBuf>> {
        let dir = backups_dir.as_ref();
        if !dir.exists() {
            return Ok(Vec::new());
        }
        let mut files: Vec<(PathBuf, std::time::SystemTime)> = Vec::new();
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("json") {
                let modified = entry
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::UNIX_EPOCH);
                files.push((path, modified));
            }
        }
        files.sort_by(|a, b| b.1.cmp(&a.1));
        Ok(files.into_iter().map(|(p, _)| p).collect())
    }

    pub fn delete_backup(path: impl AsRef<Path>) -> Result<()> {
        let path = path.as_ref();
        if path.exists() {
            fs::remove_file(path)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::models::ContentType;

    #[test]
    fn backup_export_import_roundtrip() {
        let dir = std::env::temp_dir().join(format!("ws_backup_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);

        let db1 = Database::open_in_memory().unwrap();
        let prefs1 =
            UserPreferences::load(dir.join("p1.json"), dir.join("s1.bin")).unwrap();

        let pl_id = db1
            .insert_playlist(&Playlist {
                id: 0,
                name: "Main".to_string(),
                playlist_type: "xtream".to_string(),
                url: "http://iptv.local:8080".to_string(),
                username: Some("u".to_string()),
                password: Some("p".to_string()),
                epg_url: Some("http://iptv.local/epg.xml".to_string()),
                is_enabled: true,
                last_updated: 1000,
                channel_count: 10,
                movie_count: 20,
                series_count: 5,
                created_at: 1000,
            })
            .unwrap();

        let prof_id = db1
            .insert_profile(&Profile {
                id: 0,
                name: "Gianmarco".to_string(),
                avatar_index: 2,
                avatar_color: "#8B5CF6".to_string(),
                playlist_id: Some(pl_id),
                is_default: true,
                is_last_used: true,
                selected_genres: Some("28,12".to_string()),
                created_at: 1000,
                last_used_at: 1000,
            })
            .unwrap();

        db1.add_favorite(&Favorite {
            id: 0,
            profile_id: prof_id,
            content_type: ContentType::Movie,
            content_id: 99,
            title: "Inception".to_string(),
            poster_url: None,
            category: Some("Sci-Fi".to_string()),
            added_at: 1000,
        })
        .unwrap();

        db1.upsert_watch_progress(&WatchProgress {
            id: 0,
            profile_id: prof_id,
            content_type: ContentType::Movie,
            content_id: 99,
            series_id: None,
            season: None,
            episode: None,
            position: 45_000,
            duration: 1_000_000,
            is_completed: false,
            last_watched_at: 2000,
            created_at: 1000,
        })
        .unwrap();

        db1.insert_custom_group(&CustomGroup {
            id: 0,
            profile_id: prof_id,
            name: "Nolan".to_string(),
            description: None,
            cover_url: None,
            color: "#8B5CF6".to_string(),
            auto_play_next: true,
            loop_playback: false,
            display_order: 0,
            created_at: 1000,
            updated_at: 1000,
        })
        .unwrap();

        prefs1.set_omdb_api_key(Some("omdb_123")).unwrap();
        prefs1
            .update(|p| {
                p.auto_play_next = false;
                p.default_subtitle_language = "en".to_string();
            })
            .unwrap();

        let backup_file = dir.join("backup.json");
        BackupRepository::export_backup(&db1, &prefs1, &backup_file).unwrap();

        // Import into fresh DB & prefs
        let db2 = Database::open_in_memory().unwrap();
        let prefs2 =
            UserPreferences::load(dir.join("p2.json"), dir.join("s2.bin")).unwrap();

        let result = BackupRepository::import_backup(&db2, &prefs2, &backup_file).unwrap();
        assert_eq!(result.profile_count, 1);
        assert_eq!(result.playlist_count, 1);
        assert_eq!(result.favorite_count, 1);
        assert_eq!(result.watch_progress_count, 1);
        assert_eq!(result.custom_group_count, 1);

        let profiles2 = db2.get_all_profiles().unwrap();
        assert_eq!(profiles2.len(), 1);
        assert_eq!(profiles2[0].name, "Gianmarco");
        assert_eq!(db2.get_all_favorites().unwrap().len(), 1);
        assert_eq!(db2.get_all_watch_progress().unwrap().len(), 1);
        assert_eq!(db2.get_all_custom_groups().unwrap().len(), 1);
        assert_eq!(prefs2.get_omdb_api_key().as_deref(), Some("omdb_123"));
        assert!(!prefs2.snapshot().auto_play_next);
        assert_eq!(prefs2.snapshot().default_subtitle_language, "en");

        let _ = fs::remove_dir_all(&dir);
    }
}
