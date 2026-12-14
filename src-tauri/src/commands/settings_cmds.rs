use std::fs;
use std::path::Path;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, State};

use crate::backup::{BackupImportResult, BackupRepository};
use crate::commands::{ApiKeysStatus, AppState, StorageStats};
use crate::db::models::Profile;
use crate::db::now_millis;
use crate::prefs::UserPreferencesData;
use crate::update::{UpdateCheckResult, WindowsUpdateManager};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProfileInput {
    pub name: String,
    pub avatar_index: Option<i32>,
    pub avatar_color: Option<String>,
    pub playlist_id: Option<i64>,
    pub is_default: Option<bool>,
    pub selected_genres: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetApiKeysInput {
    pub tmdb_api_key: Option<String>,
    pub omdb_api_key: Option<String>,
    pub openrouter_api_key: Option<String>,
    pub gemini_api_key: Option<String>,
}

#[tauri::command]
pub fn get_profiles(state: State<'_, AppState>) -> Result<Vec<Profile>, String> {
    state.db.get_all_profiles().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_profile(
    state: State<'_, AppState>,
    input: CreateProfileInput,
) -> Result<Profile, String> {
    let now = now_millis();
    let existing = state.db.get_all_profiles().map_err(|e| e.to_string())?;
    let is_first = existing.is_empty();
    let profile = Profile {
        id: 0,
        name: input.name.trim().to_string(),
        avatar_index: input.avatar_index.unwrap_or(0),
        avatar_color: input
            .avatar_color
            .unwrap_or_else(|| "#8B5CF6".to_string()),
        playlist_id: input.playlist_id,
        is_default: input.is_default.unwrap_or(is_first),
        is_last_used: is_first,
        selected_genres: input.selected_genres,
        created_at: now,
        last_used_at: now,
    };
    let id = state.db.insert_profile(&profile).map_err(|e| e.to_string())?;
    if profile.is_default {
        state
            .db
            .set_default_profile(id)
            .map_err(|e| e.to_string())?;
    }
    if is_first {
        state
            .prefs
            .update(|p| p.current_profile_id = Some(id))
            .map_err(|e| e.to_string())?;
    }
    state
        .db
        .get_profile_by_id(id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Profilo creato non trovato".to_string())
}

#[tauri::command]
pub fn update_profile(state: State<'_, AppState>, profile: Profile) -> Result<Profile, String> {
    state
        .db
        .update_profile(&profile)
        .map_err(|e| e.to_string())?;
    if profile.is_default {
        state
            .db
            .set_default_profile(profile.id)
            .map_err(|e| e.to_string())?;
    }
    state.content_cache.invalidate_all();
    state
        .db
        .get_profile_by_id(profile.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Profilo non trovato".to_string())
}

#[tauri::command]
pub fn delete_profile(state: State<'_, AppState>, profile_id: i64) -> Result<(), String> {
    state
        .db
        .delete_profile(profile_id)
        .map_err(|e| e.to_string())?;
    if state.prefs.snapshot().current_profile_id == Some(profile_id) {
        let next = state
            .db
            .get_all_profiles()
            .map_err(|e| e.to_string())?
            .into_iter()
            .next()
            .map(|p| p.id);
        state
            .prefs
            .update(|p| p.current_profile_id = next)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn select_profile(state: State<'_, AppState>, profile_id: i64) -> Result<Profile, String> {
    state
        .db
        .set_last_used_profile(profile_id)
        .map_err(|e| e.to_string())?;
    state
        .prefs
        .update(|p| p.current_profile_id = Some(profile_id))
        .map_err(|e| e.to_string())?;
    state.content_cache.clear_home_session_data();
    state
        .db
        .get_profile_by_id(profile_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Profilo non trovato".to_string())
}

#[tauri::command]
pub fn get_prefs(state: State<'_, AppState>) -> UserPreferencesData {
    state.prefs.snapshot()
}

#[tauri::command]
pub fn update_prefs(
    state: State<'_, AppState>,
    prefs: UserPreferencesData,
) -> Result<UserPreferencesData, String> {
    state
        .prefs
        .replace(prefs.clone())
        .map_err(|e| e.to_string())?;
    Ok(state.prefs.snapshot())
}

#[tauri::command]
pub fn get_api_keys_status(state: State<'_, AppState>) -> ApiKeysStatus {
    ApiKeysStatus {
        tmdb_configured: state
            .prefs
            .get_tmdb_api_key()
            .is_some_and(|k| !k.trim().is_empty()),
        omdb_configured: state
            .prefs
            .get_omdb_api_key()
            .is_some_and(|k| !k.trim().is_empty()),
        openrouter_configured: state
            .prefs
            .get_openrouter_api_key()
            .is_some_and(|k| !k.trim().is_empty())
            || !crate::config::OPENROUTER_API_KEY.trim().is_empty(),
        gemini_configured: state
            .prefs
            .get_gemini_api_key()
            .is_some_and(|k| !k.trim().is_empty()),
    }
}

#[tauri::command]
pub fn set_api_keys(state: State<'_, AppState>, input: SetApiKeysInput) -> Result<ApiKeysStatus, String> {
    if let Some(k) = input.tmdb_api_key {
        let opt = (!k.trim().is_empty()).then_some(k);
        state
            .prefs
            .set_tmdb_api_key(opt.as_deref())
            .map_err(|e| e.to_string())?;
    }
    if let Some(k) = input.omdb_api_key {
        let opt = (!k.trim().is_empty()).then_some(k);
        state
            .prefs
            .set_omdb_api_key(opt.as_deref())
            .map_err(|e| e.to_string())?;
    }
    if let Some(k) = input.openrouter_api_key {
        let opt = (!k.trim().is_empty()).then_some(k);
        state
            .prefs
            .set_openrouter_api_key(opt.as_deref())
            .map_err(|e| e.to_string())?;
    }
    if let Some(k) = input.gemini_api_key {
        let opt = (!k.trim().is_empty()).then_some(k);
        state
            .prefs
            .set_gemini_api_key(opt.as_deref())
            .map_err(|e| e.to_string())?;
    }
    Ok(get_api_keys_status(state))
}

#[tauri::command]
pub fn export_backup(
    state: State<'_, AppState>,
    dest_path: Option<String>,
) -> Result<String, String> {
    if let Some(path) = dest_path.filter(|s| !s.trim().is_empty()) {
        BackupRepository::export_backup(&state.db, &state.prefs, &path)
            .map_err(|e| e.to_string())?;
        Ok(path)
    } else {
        let p = BackupRepository::export_backup_to_dir(
            &state.db,
            &state.prefs,
            &state.paths.backups_dir,
        )
        .map_err(|e| e.to_string())?;
        Ok(p.to_string_lossy().into_owned())
    }
}

#[tauri::command]
pub fn import_backup(
    state: State<'_, AppState>,
    src_path: String,
) -> Result<BackupImportResult, String> {
    let res = BackupRepository::import_backup(&state.db, &state.prefs, &src_path)
        .map_err(|e| e.to_string())?;
    state.content_cache.invalidate_all();
    state.content_cache.clear_home_session_data();
    Ok(res)
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let p = entry.path();
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                total += meta.len();
            } else if meta.is_dir() {
                total += dir_size(&p);
            }
        }
    }
    total
}

#[tauri::command]
pub fn get_storage_stats(state: State<'_, AppState>) -> StorageStats {
    let db_size_bytes = fs::metadata(&state.paths.db_file)
        .map(|m| m.len())
        .unwrap_or(0);
    let api_cache_size_bytes = state.disk_cache.get_cache_size();
    let subtitles_size_bytes = dir_size(&state.paths.subtitles_dir);
    let downloads_size_bytes = dir_size(&state.paths.downloads_dir);
    let backups_size_bytes = dir_size(&state.paths.backups_dir);
    let total_size_bytes = db_size_bytes
        + api_cache_size_bytes
        + subtitles_size_bytes
        + downloads_size_bytes
        + backups_size_bytes;

    StorageStats {
        db_size_bytes,
        api_cache_size_bytes,
        subtitles_size_bytes,
        downloads_size_bytes,
        backups_size_bytes,
        total_size_bytes,
    }
}

#[tauri::command]
pub async fn clear_cache(state: State<'_, AppState>) -> Result<(), String> {
    state.disk_cache.clear_all().map_err(|e| e.to_string())?;
    state.content_cache.invalidate_all();
    state.content_cache.clear_home_session_data();
    state.epg_repo.clear_cache();
    state.ratings.clear_cache().await;
    Ok(())
}

#[tauri::command]
pub async fn check_update(state: State<'_, AppState>) -> Result<UpdateCheckResult, String> {
    state
        .updater
        .check_for_update()
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn download_and_install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
) -> Result<(), String> {
    let path = state
        .updater
        .download_installer(&download_url, |prog| {
            let _ = app.emit("update-download-progress", prog);
        })
        .await
        .map_err(|e| e.to_string())?;
    WindowsUpdateManager::launch_installer(&path).map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}
