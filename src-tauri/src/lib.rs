pub mod ai;
pub mod backup;
pub mod cache;
pub mod commands;
pub mod config;
pub mod db;
pub mod enrichment;
pub mod epg;
pub mod iptv;
pub mod paths;
pub mod player;
pub mod prefs;
pub mod subtitles;
pub mod update;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_paths = paths::AppPaths::new();
    let _ = app_paths.ensure_all();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .setup(|app| {
            let paths = paths::AppPaths::new();
            let state = commands::AppState::init(paths.clone())
                .map_err(|e| Box::<dyn std::error::Error>::from(e.to_string()))?;
            app.manage(paths);
            app.manage(state);
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_always_on_top(true);
                let _ = window.set_focus();
                let win_clone = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(250));
                    let _ = win_clone.unminimize();
                    let _ = win_clone.set_focus();
                    let _ = win_clone.set_always_on_top(false);
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Moved(_)
                    | tauri::WindowEvent::Resized(_)
                    | tauri::WindowEvent::ScaleFactorChanged { .. }
                    | tauri::WindowEvent::Focused(true) => {
                        if let Ok(hwnd) = window.hwnd() {
                            player::hwnd::sync_to_parent(hwnd.0 as isize);
                        }
                    }
                    tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed => {
                        if let Ok(hwnd) = window.hwnd() {
                            player::hwnd::hide_all_for_parent(hwnd.0 as isize);
                        }
                        if let Some(st) = window.try_state::<commands::AppState>() {
                            let _ = st.db.checkpoint();
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            // Profiles & Prefs
            commands::settings_cmds::get_profiles,
            commands::settings_cmds::create_profile,
            commands::settings_cmds::update_profile,
            commands::settings_cmds::delete_profile,
            commands::settings_cmds::select_profile,
            commands::settings_cmds::get_prefs,
            commands::settings_cmds::update_prefs,
            commands::settings_cmds::get_api_keys_status,
            commands::settings_cmds::set_api_keys,
            // Backup, Storage & Update
            commands::settings_cmds::export_backup,
            commands::settings_cmds::import_backup,
            commands::settings_cmds::get_storage_stats,
            commands::settings_cmds::clear_cache,
            commands::settings_cmds::check_update,
            commands::settings_cmds::download_and_install_update,
            // Playlist & Sync
            commands::catalog_cmds::get_playlists,
            commands::catalog_cmds::add_m3u_playlist,
            commands::catalog_cmds::add_xtream_playlist,
            commands::catalog_cmds::refresh_all_playlists,
            commands::catalog_cmds::update_playlist,
            commands::catalog_cmds::delete_playlist,
            commands::catalog_cmds::get_xtream_account_info,
            // Home & Catalog
            commands::catalog_cmds::get_home_data,
            commands::catalog_cmds::get_categories,
            commands::catalog_cmds::get_movies,
            commands::catalog_cmds::get_series,
            commands::catalog_cmds::get_channels,
            commands::catalog_cmds::get_movie_details,
            commands::catalog_cmds::probe_stream_provider_quality,
            commands::catalog_cmds::get_series_details,
            commands::catalog_cmds::get_series_episodes,
            commands::catalog_cmds::get_person_details,
            commands::catalog_cmds::search_global,
            commands::catalog_cmds::get_serie_a_matches,
            commands::catalog_cmds::get_serie_a_match_channels,
            commands::catalog_cmds::get_serie_a_tabellino,
            // User Actions
            commands::catalog_cmds::toggle_favorite,
            commands::catalog_cmds::toggle_category_favorite,
            commands::catalog_cmds::get_favorite_categories,
            commands::catalog_cmds::get_favorites,
            commands::catalog_cmds::get_custom_groups,
            commands::catalog_cmds::create_custom_group,
            commands::catalog_cmds::rename_custom_group,
            commands::catalog_cmds::delete_custom_group,
            commands::catalog_cmds::add_to_custom_group,
            commands::catalog_cmds::remove_from_custom_group,
            commands::catalog_cmds::get_group_items,
            commands::catalog_cmds::get_history,
            commands::catalog_cmds::delete_history_items,
            commands::catalog_cmds::clear_history,
            commands::catalog_cmds::remove_from_continue_watching,
            commands::catalog_cmds::mark_watched,
            commands::catalog_cmds::save_watch_progress,
            commands::catalog_cmds::get_watch_progress,
            commands::catalog_cmds::set_taste_status,
            commands::catalog_cmds::get_user_tastes,
            // AI, Subtitles, EPG & Downloads
            commands::catalog_cmds::get_movie_ending,
            commands::catalog_cmds::os_login,
            commands::catalog_cmds::os_logout,
            commands::catalog_cmds::os_status,
            commands::catalog_cmds::os_search_subtitles,
            commands::catalog_cmds::os_download_subtitle,
            commands::catalog_cmds::refresh_epg,
            commands::catalog_cmds::get_epg_programs,
            commands::loading_cmds::run_loading_pipeline,
            commands::home_cmds::get_tab_data,
            commands::catalog_cmds::enqueue_download,
            commands::catalog_cmds::get_downloads,
            commands::catalog_cmds::cancel_download,
            commands::catalog_cmds::delete_download,
            // Player & Multiscreen
            commands::player_cmds::player_open,
            commands::player_cmds::player_set_bounds,
            commands::player_cmds::player_command,
            commands::player_cmds::player_close,
            commands::player_cmds::multiscreen_open,
            commands::player_cmds::multiscreen_set_bounds,
            commands::player_cmds::multiscreen_set_audio_slot,
            commands::player_cmds::multiscreen_close,
            commands::player_cmds::sleep_timer_set,
            commands::player_cmds::sleep_timer_status,
            commands::player_cmds::save_manual_segment,
            commands::player_cmds::get_media_segments,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WaveStream");
}
