use std::sync::atomic::Ordering;
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::{AppState, PlayerSlot, PlayerStateEvent};
use crate::db::models::{ContentType, MediaSegment, SegmentSource, SegmentType};
use crate::db::now_millis;
use crate::enrichment::introdb::SegmentType as IntroSegmentType;
use crate::player::hwnd::{ChildVideoHwnd, VideoLayoutMode, VideoRect};
use crate::player::mpv::{MpvEngine, PlayerSnapshot, SleepTimerState};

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

fn main_window_hwnd(app: &AppHandle) -> Result<(isize, i32, i32), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Finestra principale non trovata".to_string())?;
    let hwnd = win.hwnd().map_err(|e| e.to_string())?;
    let size = win.inner_size().map_err(|e| e.to_string())?;
    Ok((hwnd.0 as isize, size.width as i32, size.height as i32))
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
        let mut interval = tokio::time::interval(Duration::from_millis(500));
        loop {
            interval.tick().await;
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
                    let _ = slot.engine.poll_event(0.0);
                    let snapshot = slot.engine.snapshot();
                    let tracks = slot.engine.get_tracks();
                    Some(PlayerStateEvent {
                        active: true,
                        title: slot.title.clone(),
                        url: slot.url.clone(),
                        is_live: slot.is_live,
                        snapshot,
                        tracks,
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
    let (parent_hwnd, w, h) = main_window_hwnd(&app)?;
    let rect = layout
        .unwrap_or(VideoLayoutMode::Fullscreen)
        .compute_rect(w, h);

    // Close existing main player before opening a new one
    {
        let mut guard = state.main_player.lock().await;
        *guard = None;
    }

    let hwnd = ChildVideoHwnd::create(parent_hwnd, rect).map_err(|e| e.to_string())?;
    let mut engine = MpvEngine::create(Some(hwnd.as_isize()), is_live).map_err(|e| e.to_string())?;
    let vol = state.prefs.snapshot().player_volume_level as i64;
    let _ = engine.set_volume(vol);
    engine.load_url(&url).map_err(|e| e.to_string())?;
    if let Some(pos) = start_position_sec.filter(|&p| p > 1.0 && !is_live) {
        let _ = engine.seek_absolute(pos);
    }

    let snapshot = engine.snapshot();
    {
        let mut guard = state.main_player.lock().await;
        *guard = Some(PlayerSlot {
            hwnd,
            engine,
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
    let guard = state.main_player.lock().await;
    let Some(slot) = guard.as_ref() else {
        return Ok(());
    };
    if let Some(visible) = bounds.visible {
        slot.hwnd.set_visible(visible);
    }
    if let Some(mode) = bounds.layout {
        let (_, w, h) = main_window_hwnd(&app).unwrap_or((0, bounds.width, bounds.height));
        slot.hwnd
            .apply_layout(mode, w.max(bounds.width), h.max(bounds.height));
    } else {
        slot.hwnd.set_bounds(VideoRect {
            x: bounds.x.unwrap_or(0),
            y: bounds.y.unwrap_or(0),
            width: bounds.width.max(1),
            height: bounds.height.max(1),
        });
    }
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
    {
        let mut guard = state.main_player.lock().await;
        *guard = None;
    }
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
    let (parent_hwnd, w, h) = main_window_hwnd(&app)?;
    let count = slots.len().min(3) as u8;
    if count == 0 {
        return Err("Almeno uno stream richiesto per Multiscreen".to_string());
    }

    {
        let mut guard = state.multiscreen_slots.lock().await;
        for s in guard.iter_mut() {
            *s = None;
        }
    }

    let vol = state.prefs.snapshot().player_volume_level as i64;
    let audio_slot = *state.multiscreen_audio_slot.lock().await;
    let mut new_slots: [Option<PlayerSlot>; 3] = [None, None, None];

    for (idx, input) in slots.into_iter().take(3).enumerate() {
        let mode = VideoLayoutMode::Multiscreen {
            slot: idx as u8,
            total_slots: count,
        };
        let rect = mode.compute_rect(w, h);
        let hwnd = ChildVideoHwnd::create(parent_hwnd, rect).map_err(|e| e.to_string())?;
        let is_live = input.is_live.unwrap_or(true);
        let mut engine =
            MpvEngine::create(Some(hwnd.as_isize()), is_live).map_err(|e| e.to_string())?;
        let _ = engine.set_volume(if idx == audio_slot { vol } else { 0 });
        engine.load_url(&input.url).map_err(|e| e.to_string())?;

        new_slots[idx] = Some(PlayerSlot {
            hwnd,
            engine,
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
    let (_, win_w, win_h) = main_window_hwnd(&app).unwrap_or((0, 1280, 720));
    let w = width.unwrap_or(win_w);
    let h = height.unwrap_or(win_h);

    let guard = state.multiscreen_slots.lock().await;
    let total = guard.iter().filter(|s| s.is_some()).count() as u8;
    for (idx, slot_opt) in guard.iter().enumerate() {
        if let Some(slot) = slot_opt.as_ref() {
            slot.hwnd.apply_layout(
                VideoLayoutMode::Multiscreen {
                    slot: idx as u8,
                    total_slots: total.max(1),
                },
                w,
                h,
            );
        }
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
    let mut guard = state.multiscreen_slots.lock().await;
    for s in guard.iter_mut() {
        *s = None;
    }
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
