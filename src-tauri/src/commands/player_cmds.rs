use std::sync::atomic::Ordering;
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::{AppState, PlayerSlot, PlayerStateEvent};
use crate::db::models::{ContentType, MediaSegment, SegmentSource, SegmentType};
use crate::db::now_millis;
use crate::enrichment::introdb::SegmentType as IntroSegmentType;
use crate::player::hwnd::{ChildVideoHwnd, VideoLayoutMode, VideoRect};
use crate::player::mpv::{
    MediaTrack, MpvEngine, PlayerSnapshot, SleepTimerState, MPV_END_FILE_REASON_ERROR,
    MPV_EVENT_END_FILE, MPV_EVENT_FILE_LOADED, MPV_EVENT_PLAYBACK_RESTART,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerBoundsInput {
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub width: i32,
    pub height: i32,
    pub layout: Option<VideoLayoutMode>,
    pub visible: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MultiscreenSlotInput {
    pub url: String,
    pub title: String,
    pub is_live: Option<bool>,
}

fn main_window_hwnd(app: &AppHandle) -> Result<(isize, i32, i32, f64), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Finestra principale non trovata".to_string())?;
    let hwnd = win.hwnd().map_err(|e| e.to_string())?;
    let size = win.inner_size().map_err(|e| e.to_string())?;
    let scale = win.scale_factor().unwrap_or(1.0);
    Ok((hwnd.0 as isize, size.width as i32, size.height as i32, scale))
}

async fn create_hwnd_on_main(
    app: &AppHandle,
    parent_hwnd: isize,
    rect: VideoRect,
    layout: Option<VideoLayoutMode>,
) -> Result<ChildVideoHwnd, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let res = ChildVideoHwnd::create(parent_hwnd, rect, layout).map_err(|e| e.to_string());
        let _ = tx.send(res);
    })
    .map_err(|e| e.to_string())?;
    rx.await.map_err(|e| e.to_string())?
}

fn set_bounds_on_main(
    app: &AppHandle,
    raw_hwnd: isize,
    parent_hwnd: isize,
    rect: VideoRect,
    layout: Option<VideoLayoutMode>,
    visible: Option<bool>,
) {
    let _ = app.run_on_main_thread(move || {
        if let Some(vis) = visible {
            ChildVideoHwnd::set_visible_raw(raw_hwnd, vis);
        }
        ChildVideoHwnd::set_bounds_raw(raw_hwnd, parent_hwnd, rect, layout);
    });
}

async fn drop_slot_blocking(slot: Option<PlayerSlot>) {
    if let Some(s) = slot {
        let _ = tokio::task::spawn_blocking(move || drop(s)).await;
    }
}

async fn drop_slots_blocking(slots: Vec<PlayerSlot>) {
    if !slots.is_empty() {
        let _ = tokio::task::spawn_blocking(move || drop(slots)).await;
    }
}

fn spawn_player_state_loop(app: AppHandle) {
    let state = app.state::<AppState>();
    if state
        .main_player_poll_active
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }

    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_millis(400));
        let mut tick_count: u64 = 0;
        let mut cached_tracks: Vec<MediaTrack> = Vec::new();
        loop {
            interval.tick().await;
            tick_count = tick_count.wrapping_add(1);
            let state = app.state::<AppState>();
            if !state.main_player_poll_active.load(Ordering::SeqCst) {
                break;
            }

            let (sleep_state, expired) = state.sleep_timer.tick().await;
            if expired {
                let guard = state.main_player.lock().await;
                if let Some(slot) = guard.as_ref() {
                    let _ = slot.engine.pause();
                }
                let _ = app.emit("sleep-timer-expired", sleep_state);
            }

            let event = {
                let mut guard = state.main_player.lock().await;
                if let Some(slot) = guard.as_mut() {
                    let mut tracks_dirty = false;
                    while let Some((ev, reason)) = slot.engine.poll_event_detail(0.0) {
                        if ev == 0 {
                            break;
                        }
                        if ev == MPV_EVENT_FILE_LOADED || ev == MPV_EVENT_PLAYBACK_RESTART {
                            slot.engine.mark_ready();
                            tracks_dirty = true;
                        } else if ev == MPV_EVENT_END_FILE && reason == MPV_END_FILE_REASON_ERROR {
                            slot.engine.handle_stream_error();
                        }
                    }
                    let snapshot = slot.engine.snapshot();
                    slot.engine.check_watchdog(&snapshot);
                    if tracks_dirty || cached_tracks.is_empty() || tick_count % 4 == 0 {
                        cached_tracks = slot.engine.get_tracks();
                    }
                    Some(PlayerStateEvent {
                        active: true,
                        title: slot.title.clone(),
                        url: slot.url.clone(),
                        is_live: slot.is_live,
                        snapshot,
                        tracks: cached_tracks.clone(),
                    })
                } else {
                    None
                }
            };

            match event {
                Some(ev) => {
                    let _ = app.emit("player-state", ev);
                }
                None => {
                    state.main_player_poll_active.store(false, Ordering::SeqCst);
                    break;
                }
            }
        }
    });
}

#[tauri::command]
pub async fn player_open(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    title: String,
    is_live: bool,
    start_position_sec: Option<f64>,
    layout: Option<VideoLayoutMode>,
    content_type: Option<ContentType>,
    content_id: Option<i64>,
    series_id: Option<i64>,
    season_number: Option<i32>,
    episode_number: Option<i32>,
) -> Result<PlayerSnapshot, String> {
    let (parent_hwnd, w, h, _) = main_window_hwnd(&app)?;
    let effective_layout = layout.unwrap_or(VideoLayoutMode::Fullscreen);
    let rect = effective_layout.compute_rect(w, h);
    let prefs_snap = state.prefs.snapshot();
    let vol = prefs_snap.player_volume_level as i64;
    let alang = prefs_snap.default_audio_language;
    let slang = prefs_snap.default_subtitle_language;
    let subs_enabled = prefs_snap.subtitles_enabled;
    let effective_url = if !is_live {
        state
            .downloads
            .find_completed_path_for_url(&url)
            .await
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_else(|| url.clone())
    } else {
        url.clone()
    };

    // Reuse warm engine & HWND when already active for instant zapping
    let existing_slot = {
        let mut guard = state.main_player.lock().await;
        guard.take()
    };

    if let Some(mut slot) = existing_slot {
        set_bounds_on_main(
            &app,
            slot.hwnd.as_isize(),
            parent_hwnd,
            rect,
            Some(effective_layout),
            Some(true),
        );
        let url_for_load = effective_url.clone();
        let alang_reuse = alang.clone();
        let slang_reuse = slang.clone();
        let reuse_res = tokio::task::spawn_blocking(move || -> Result<(PlayerSlot, PlayerSnapshot), (PlayerSlot, String)> {
            slot.engine.reconfigure_mode(is_live);
            slot.engine.apply_user_prefs(&alang_reuse, &slang_reuse, subs_enabled);
            let _ = slot.engine.set_volume(vol);
            if let Err(err) = slot.engine.load_url_with_start(&url_for_load, start_position_sec) {
                return Err((slot, err.to_string()));
            }
            let _ = slot.engine.play();
            let snapshot = slot.engine.snapshot();
            Ok((slot, snapshot))
        })
        .await
        .map_err(|e| e.to_string())?;

        match reuse_res {
            Ok((mut reused_slot, snapshot)) => {
                reused_slot.url = url;
                reused_slot.title = title;
                reused_slot.is_live = is_live;
                reused_slot.content_type = content_type;
                reused_slot.content_id = content_id;
                reused_slot.series_id = series_id;
                reused_slot.season_number = season_number;
                reused_slot.episode_number = episode_number;

                let mut guard = state.main_player.lock().await;
                *guard = Some(reused_slot);
                drop(guard);
                spawn_player_state_loop(app);
                return Ok(snapshot);
            }
            Err((failed_slot, err)) => {
                log::warn!("Warm player reuse failed ({err}); recreating engine");
                drop_slot_blocking(Some(failed_slot)).await;
            }
        }
    }

    let hwnd = create_hwnd_on_main(&app, parent_hwnd, rect, Some(effective_layout)).await?;
    let wid = hwnd.as_isize();
    let url_for_init = effective_url;

    let init_res = tokio::task::spawn_blocking(move || -> Result<(MpvEngine, PlayerSnapshot), String> {
        let mut engine = MpvEngine::create(Some(wid), is_live).map_err(|e| e.to_string())?;
        engine.apply_user_prefs(&alang, &slang, subs_enabled);
        let _ = engine.set_volume(vol);
        engine
            .load_url_with_start(&url_for_init, start_position_sec)
            .map_err(|e| e.to_string())?;
        let snapshot = engine.snapshot();
        Ok((engine, snapshot))
    })
    .await
    .map_err(|e| e.to_string())?;

    let (engine, snapshot) = match init_res {
        Ok(res) => res,
        Err(err) => {
            drop(hwnd);
            return Err(err);
        }
    };

    {
        let mut guard = state.main_player.lock().await;
        *guard = Some(PlayerSlot {
            engine,
            hwnd,
            url,
            title,
            is_live,
            content_type,
            content_id,
            series_id,
            season_number,
            episode_number,
        });
    }

    spawn_player_state_loop(app);
    Ok(snapshot)
}

#[tauri::command]
pub async fn player_set_bounds(
    app: AppHandle,
    state: State<'_, AppState>,
    bounds: PlayerBoundsInput,
) -> Result<(), String> {
    let raw_hwnd = {
        let guard = state.main_player.lock().await;
        let Some(slot) = guard.as_ref() else {
            return Ok(());
        };
        slot.hwnd.as_isize()
    };

    let (parent_hwnd, win_w, win_h, scale) =
        main_window_hwnd(&app).unwrap_or((0, bounds.width, bounds.height, 1.0));
    let rect = if let Some(mode) = bounds.layout {
        mode.compute_rect(win_w.max(1), win_h.max(1))
    } else {
        VideoRect {
            x: ((bounds.x.unwrap_or(0) as f64) * scale).round() as i32,
            y: ((bounds.y.unwrap_or(0) as f64) * scale).round() as i32,
            width: ((bounds.width as f64) * scale).round().max(1.0) as i32,
            height: ((bounds.height as f64) * scale).round().max(1.0) as i32,
        }
    };
    set_bounds_on_main(&app, raw_hwnd, parent_hwnd, rect, bounds.layout, bounds.visible);
    Ok(())
}

#[tauri::command]
pub async fn player_command(
    state: State<'_, AppState>,
    action: String,
    arg: Option<serde_json::Value>,
) -> Result<PlayerSnapshot, String> {
    let mut guard = state.main_player.lock().await;
    let slot = guard
        .as_mut()
        .ok_or_else(|| "Nessun player attivo".to_string())?;

    match action.as_str() {
        "play" => slot.engine.play().map_err(|e| e.to_string())?,
        "pause" => slot.engine.pause().map_err(|e| e.to_string())?,
        "toggle_pause" => {
            let snap = slot.engine.snapshot();
            if snap.paused {
                slot.engine.play().map_err(|e| e.to_string())?;
            } else {
                slot.engine.pause().map_err(|e| e.to_string())?;
            }
        }
        "seek_absolute" => {
            let sec = arg.as_ref().and_then(|v| v.as_f64()).unwrap_or(0.0);
            slot.engine.seek_absolute(sec).map_err(|e| e.to_string())?;
        }
        "seek_relative" => {
            let delta = arg.as_ref().and_then(|v| v.as_f64()).unwrap_or(0.0);
            slot.engine.seek_relative(delta).map_err(|e| e.to_string())?;
        }
        "timeshift_live" => {
            let fwd = arg.as_ref().and_then(|v| v.as_bool()).unwrap_or(false);
            slot.engine.timeshift_live(fwd).map_err(|e| e.to_string())?;
        }
        "jump_to_live_edge" => {
            slot.engine.jump_to_live_edge().map_err(|e| e.to_string())?;
        }
        "set_speed" => {
            let spd = arg.as_ref().and_then(|v| v.as_f64()).unwrap_or(1.0);
            slot.engine.set_speed(spd).map_err(|e| e.to_string())?;
        }
        "set_volume" => {
            let vol = arg.as_ref().and_then(|v| v.as_i64()).unwrap_or(100);
            slot.engine.set_volume(vol).map_err(|e| e.to_string())?;
            let _ = state
                .prefs
                .update(|p| p.player_volume_level = vol.clamp(0, 150) as i32);
        }
        "set_audio_track" => {
            let aid = arg.as_ref().and_then(|v| v.as_i64()).unwrap_or(1);
            slot.engine.set_audio_track(aid).map_err(|e| e.to_string())?;
        }
        "set_subtitle_track" => {
            let sid = arg.as_ref().and_then(|v| v.as_i64());
            slot.engine
                .set_subtitle_track(sid)
                .map_err(|e| e.to_string())?;
        }
        "sub_add" => {
            let path = arg
                .as_ref()
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Percorso sottotitolo mancante".to_string())?;
            slot.engine.sub_add(path).map_err(|e| e.to_string())?;
        }
        "switch_variant" => {
            let _ = slot
                .engine
                .try_switch_stream_variant()
                .map_err(|e| e.to_string())?;
        }
        "snapshot" => {}
        other => return Err(format!("Comando player non supportato: {other}")),
    }

    Ok(slot.engine.snapshot())
}

#[tauri::command]
pub async fn player_close(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.main_player_poll_active.store(false, Ordering::SeqCst);
    let old_slot = {
        let mut guard = state.main_player.lock().await;
        guard.take()
    };
    drop_slot_blocking(old_slot).await;
    let _ = app.emit(
        "player-state",
        PlayerStateEvent {
            active: false,
            title: String::new(),
            url: String::new(),
            is_live: false,
            snapshot: PlayerSnapshot {
                paused: true,
                position_sec: 0.0,
                duration_sec: 0.0,
                speed: 1.0,
                volume: 0,
                video_width: 0,
                video_height: 0,
                quality_label: None,
                demuxer_cache_duration: 0.0,
                buffering: false,
            },
            tracks: Vec::new(),
        },
    );
    Ok(())
}

#[tauri::command]
pub async fn multiscreen_open(
    app: AppHandle,
    state: State<'_, AppState>,
    slots: Vec<MultiscreenSlotInput>,
) -> Result<(), String> {
    let (parent_hwnd, w, h, _) = main_window_hwnd(&app)?;
    let count = slots.len().min(3) as u8;
    if count == 0 {
        return Err("Almeno uno stream richiesto per Multiscreen".to_string());
    }

    let old_slots: Vec<PlayerSlot> = {
        let mut guard = state.multiscreen_slots.lock().await;
        guard.iter_mut().filter_map(|s| s.take()).collect()
    };
    drop_slots_blocking(old_slots).await;

    let vol = state.prefs.snapshot().player_volume_level as i64;
    let audio_slot = *state.multiscreen_audio_slot.lock().await;
    let mut new_slots: [Option<PlayerSlot>; 3] = [None, None, None];

    for (idx, input) in slots.into_iter().take(3).enumerate() {
        let mode = VideoLayoutMode::Multiscreen {
            slot: idx as u8,
            total_slots: count,
        };
        let rect = mode.compute_rect(w, h);
        let hwnd = create_hwnd_on_main(&app, parent_hwnd, rect, Some(mode)).await?;
        let wid = hwnd.as_isize();
        let is_live = input.is_live.unwrap_or(true);
        let target_vol = if idx == audio_slot { vol } else { 0 };
        let url_for_init = input.url.clone();

        let engine_res = tokio::task::spawn_blocking(move || -> Result<MpvEngine, String> {
            let mut engine = MpvEngine::create(Some(wid), is_live).map_err(|e| e.to_string())?;
            engine.apply_multiscreen_profile();
            let _ = engine.set_volume(target_vol);
            engine.load_url(&url_for_init).map_err(|e| e.to_string())?;
            Ok(engine)
        })
        .await
        .map_err(|e| e.to_string())?;

        let engine = match engine_res {
            Ok(e) => e,
            Err(err) => {
                drop(hwnd);
                return Err(err);
            }
        };

        new_slots[idx] = Some(PlayerSlot {
            engine,
            hwnd,
            url: input.url,
            title: input.title,
            is_live,
            content_type: None,
            content_id: None,
            series_id: None,
            season_number: None,
            episode_number: None,
        });
    }

    let mut guard = state.multiscreen_slots.lock().await;
    *guard = new_slots;
    Ok(())
}

#[tauri::command]
pub async fn multiscreen_set_bounds(
    app: AppHandle,
    state: State<'_, AppState>,
    width: Option<i32>,
    height: Option<i32>,
) -> Result<(), String> {
    let (parent_hwnd, win_w, win_h, scale) = main_window_hwnd(&app).unwrap_or((0, 1280, 720, 1.0));
    let w = width
        .map(|v| ((v as f64) * scale).round().max(1.0) as i32)
        .unwrap_or(win_w);
    let h = height
        .map(|v| ((v as f64) * scale).round().max(1.0) as i32)
        .unwrap_or(win_h);

    let targets: Vec<(usize, isize)> = {
        let guard = state.multiscreen_slots.lock().await;
        guard
            .iter()
            .enumerate()
            .filter_map(|(idx, s)| s.as_ref().map(|slot| (idx, slot.hwnd.as_isize())))
            .collect()
    };
    let total = (targets.len() as u8).max(1);
    for (idx, raw_hwnd) in targets {
        let mode = VideoLayoutMode::Multiscreen {
            slot: idx as u8,
            total_slots: total,
        };
        let rect = mode.compute_rect(w, h);
        set_bounds_on_main(&app, raw_hwnd, parent_hwnd, rect, Some(mode), None);
    }
    Ok(())
}

#[tauri::command]
pub async fn multiscreen_set_audio_slot(
    state: State<'_, AppState>,
    slot: usize,
) -> Result<(), String> {
    let clamped = slot.min(2);
    *state.multiscreen_audio_slot.lock().await = clamped;
    let vol = state.prefs.snapshot().player_volume_level as i64;
    let guard = state.multiscreen_slots.lock().await;
    for (idx, s_opt) in guard.iter().enumerate() {
        if let Some(s) = s_opt.as_ref() {
            let _ = s.engine.set_volume(if idx == clamped { vol } else { 0 });
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn multiscreen_close(state: State<'_, AppState>) -> Result<(), String> {
    let old_slots: Vec<PlayerSlot> = {
        let mut guard = state.multiscreen_slots.lock().await;
        guard.iter_mut().filter_map(|s| s.take()).collect()
    };
    drop_slots_blocking(old_slots).await;
    Ok(())
}

#[tauri::command]
pub async fn sleep_timer_set(
    state: State<'_, AppState>,
    minutes: u32,
) -> Result<SleepTimerState, String> {
    state.sleep_timer.set_minutes(minutes).await;
    let (st, _) = state.sleep_timer.tick().await;
    Ok(st)
}

#[tauri::command]
pub async fn sleep_timer_status(state: State<'_, AppState>) -> Result<SleepTimerState, String> {
    let (st, _) = state.sleep_timer.tick().await;
    Ok(st)
}

#[tauri::command]
pub fn save_manual_segment(
    state: State<'_, AppState>,
    content_type: ContentType,
    segment_type: SegmentType,
    content_id: Option<i64>,
    series_id: Option<i64>,
    season_number: Option<i32>,
    episode_number: Option<i32>,
    tmdb_id: Option<i32>,
    imdb_id: Option<String>,
    start_ms: i64,
    end_ms: Option<i64>,
    duration_ms: i64,
) -> Result<MediaSegment, String> {
    let now = now_millis();
    let seg = MediaSegment {
        id: 0,
        content_type,
        segment_type,
        content_id,
        series_id,
        season_number,
        episode_number,
        tmdb_id,
        imdb_id,
        start_ms,
        end_ms,
        duration_ms,
        source: SegmentSource::UserMark,
        confidence: 1.0,
        fingerprint: None,
        created_at: now,
        updated_at: now,
    };
    let id = state
        .db
        .insert_media_segment(&seg)
        .map_err(|e| e.to_string())?;
    Ok(MediaSegment { id, ..seg })
}

#[tauri::command]
pub async fn get_media_segments(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
    imdb_id: Option<String>,
    season_number: Option<i32>,
    episode_number: Option<i32>,
    duration_ms: Option<i64>,
) -> Result<Vec<MediaSegment>, String> {
    let mut segments = state
        .db
        .get_media_segments_for_content(content_type, content_id)
        .map_err(|e| e.to_string())?;

    if segments.is_empty() && state.prefs.snapshot().introdb_enabled {
        if let Some(ref imdb) = imdb_id {
            let is_movie = content_type == ContentType::Movie;
            let dur = duration_ms.unwrap_or(0);
            for (st_intro, st_db) in [
                (IntroSegmentType::Intro, SegmentType::Intro),
                (IntroSegmentType::Recap, SegmentType::Recap),
                (IntroSegmentType::Credits, SegmentType::Credits),
                (IntroSegmentType::Preview, SegmentType::Preview),
            ] {
                if let Some(resolved) = state
                    .introdb
                    .get_fitted_segment(
                        imdb,
                        season_number,
                        episode_number,
                        is_movie,
                        st_intro,
                        dur,
                    )
                    .await
                {
                    let now = now_millis();
                    let seg = MediaSegment {
                        id: 0,
                        content_type,
                        segment_type: st_db,
                        content_id: Some(content_id),
                        series_id: None,
                        season_number,
                        episode_number,
                        tmdb_id: None,
                        imdb_id: Some(imdb.clone()),
                        start_ms: resolved.start_ms,
                        end_ms: resolved.end_ms,
                        duration_ms: dur,
                        source: SegmentSource::ExternalDb,
                        confidence: resolved.confidence,
                        fingerprint: None,
                        created_at: now,
                        updated_at: now,
                    };
                    if let Ok(id) = state.db.insert_media_segment(&seg) {
                        segments.push(MediaSegment { id, ..seg });
                    } else {
                        segments.push(seg);
                    }
                }
            }
        }
    }

    Ok(segments)
}
