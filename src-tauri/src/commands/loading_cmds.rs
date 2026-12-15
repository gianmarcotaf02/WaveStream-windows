use std::collections::HashMap;
use std::time::Duration;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};
use tokio::task::JoinSet;

use crate::commands::{AppState, SyncProgressEvent};
use crate::db::models::{Movie, Playlist, SerieAMatch as DbSerieAMatch, Series};
use crate::db::now_millis;
use crate::enrichment::tmdb::TmdbItem;
use crate::iptv::content_filters;
use crate::iptv::name_parser::ContentNameParser;

const WEEK_MS: i64 = 7 * 24 * 60 * 60 * 1000;
const SERIE_A_TTL_MS: i64 = 4 * 60 * 60 * 1000;
const EPG_PLAYLIST_TIMEOUT: Duration = Duration::from_secs(30);
const SERIE_A_WAIT_TIMEOUT: Duration = Duration::from_secs(8);
const MAX_ENRICH_TRENDING: usize = 40;
const MAX_LOGO_PREFETCH: usize = 40;
const ENRICH_BATCH_SIZE: usize = 5;
const LOGO_BATCH_SIZE: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoadingPipelineResult {
    pub has_playlists: bool,
    pub refreshed_playlists: usize,
    pub epg_updated: bool,
    pub trending_movies_matched: usize,
    pub trending_series_matched: usize,
    pub enriched_movies: usize,
    pub enriched_series: usize,
    pub logos_prefetched: usize,
    pub serie_a_matches: usize,
}

fn emit_loading(app: &AppHandle, playlist_id: i64, name: &str, stage: &str, percent: u8, msg: &str) {
    let _ = app.emit(
        "sync-progress",
        SyncProgressEvent {
            playlist_id,
            playlist_name: name.to_string(),
            stage: stage.to_string(),
            percent,
            message: msg.to_string(),
        },
    );
}

pub fn should_update_playlist(
    last_updated_ms: i64,
    auto_update: bool,
    interval_hours: i32,
    now_ms: i64,
    force: bool,
) -> bool {
    if force || last_updated_ms <= 0 {
        return true;
    }
    if !auto_update {
        return false;
    }
    let hours = interval_hours.max(1) as i64;
    let interval_ms = hours * 60 * 60 * 1000;
    now_ms - last_updated_ms > interval_ms
}

pub fn should_update_epg(
    mode: &str,
    interval: &str,
    epg_auto_update: bool,
    epg_interval_hours: i32,
    last_update_ms: i64,
    now_ms: i64,
    force: bool,
) -> bool {
    if force || last_update_ms <= 0 {
        return true;
    }
    if !epg_auto_update {
        return false;
    }
    if mode.eq_ignore_ascii_case("manual") && epg_interval_hours <= 0 {
        return false;
    }
    let interval_ms: i64 = if !mode.eq_ignore_ascii_case("manual") {
        match interval.trim().to_ascii_lowercase().as_str() {
            "startup" => return true,
            "3h" => 3 * 60 * 60 * 1000,
            "6h" => 6 * 60 * 60 * 1000,
            "12h" => 12 * 60 * 60 * 1000,
            "24h" => 24 * 60 * 60 * 1000,
            "48h" => 48 * 60 * 60 * 1000,
            "3d" => 3 * 24 * 60 * 60 * 1000,
            "weekly" => 7 * 24 * 60 * 60 * 1000,
            _ => (epg_interval_hours.max(1) as i64) * 60 * 60 * 1000,
        }
    } else {
        (epg_interval_hours.max(1) as i64) * 60 * 60 * 1000
    };
    now_ms - last_update_ms > interval_ms
}

pub fn normalize_match_title(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut prev_space = true;
    for ch in input.chars() {
        let mapped = match ch.to_ascii_lowercase() {
            'à' | 'á' | 'â' | 'ä' => 'a',
            'è' | 'é' | 'ê' | 'ë' => 'e',
            'ì' | 'í' | 'î' | 'ï' => 'i',
            'ò' | 'ó' | 'ô' | 'ö' => 'o',
            'ù' | 'ú' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c if c.is_ascii_alphanumeric() => c,
            _ => ' ',
        };
        if mapped == ' ' {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(mapped);
            prev_space = false;
        }
    }
    out.trim().to_string()
}

pub fn extract_year_from_date(date_str: Option<&str>) -> Option<i32> {
    date_str
        .and_then(|s| s.trim().get(0..4))
        .and_then(|y| y.parse::<i32>().ok())
}

fn should_exclude_tmdb_trending(item: &TmdbItem) -> bool {
    let t = item.title.trim();
    t.is_empty()
}

fn match_local_movie<'a>(
    item: &TmdbItem,
    by_tmdb: &HashMap<i64, Vec<&'a Movie>>,
    by_title: &HashMap<String, Vec<&'a Movie>>,
) -> Option<&'a Movie> {
    let item_year = extract_year_from_date(item.release_date.as_deref());
    if let Some(cands) = by_tmdb.get(&item.id) {
        for m in cands {
            if let (Some(my), Some(iy)) = (m.year, item_year) {
                if (my - iy).abs() <= 2 {
                    return Some(*m);
                }
            } else {
                return Some(*m);
            }
        }
    }
    for key in [
        normalize_match_title(&item.title),
        normalize_match_title(&item.original_title),
    ] {
        if key.is_empty() {
            continue;
        }
        if let Some(cands) = by_title.get(&key) {
            if let Some(iy) = item_year {
                if let Some(found) = cands
                    .iter()
                    .find(|m| m.year.map(|my| (my - iy).abs() <= 1).unwrap_or(true))
                {
                    return Some(*found);
                }
            } else if let Some(first) = cands.first() {
                return Some(*first);
            }
        }
    }
    None
}

fn match_local_series<'a>(
    item: &TmdbItem,
    by_tmdb: &HashMap<i64, Vec<&'a Series>>,
    by_title: &HashMap<String, Vec<&'a Series>>,
) -> Option<&'a Series> {
    let item_year = extract_year_from_date(item.release_date.as_deref());
    if let Some(cands) = by_tmdb.get(&item.id) {
        for s in cands {
            if let (Some(sy), Some(iy)) = (s.year, item_year) {
                if (sy - iy).abs() <= 2 {
                    return Some(*s);
                }
            } else {
                return Some(*s);
            }
        }
    }
    for key in [
        normalize_match_title(&item.title),
        normalize_match_title(&item.original_title),
    ] {
        if key.is_empty() {
            continue;
        }
        if let Some(cands) = by_title.get(&key) {
            if let Some(iy) = item_year {
                if let Some(found) = cands
                    .iter()
                    .find(|s| s.year.map(|sy| (sy - iy).abs() <= 1).unwrap_or(false))
                {
                    return Some(*found);
                }
                if let Some(found) = cands
                    .iter()
                    .find(|s| s.year.map(|sy| sy >= iy && sy - iy <= 5).unwrap_or(true))
                {
                    return Some(*found);
                }
            }
            if let Some(first) = cands.first() {
                return Some(*first);
            }
        }
    }
    None
}

#[tauri::command]
pub async fn run_loading_pipeline(
    app: AppHandle,
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> Result<LoadingPipelineResult, String> {
    let force = force_refresh.unwrap_or(false);
    let mut result = LoadingPipelineResult::default();
    let now = now_millis();

    emit_loading(&app, 0, "", "checking", 5, "Verifica playlist configurate...");

    let playlists: Vec<Playlist> = state
        .db
        .get_all_playlists()
        .map_err(|e| e.to_string())?
        .into_iter()
        .filter(|p| p.is_enabled)
        .collect();

    if playlists.is_empty() {
        return Ok(result);
    }
    result.has_playlists = true;

    let prefs = state.prefs.snapshot();

    // Step A: Playlist Sync con TTL
    let total_pl = playlists.len().max(1);
    for (idx, pl) in playlists.iter().enumerate() {
        let pct = 8 + ((idx * 22) / total_pl) as u8;
        if should_update_playlist(
            pl.last_updated,
            prefs.playlist_auto_update,
            prefs.playlist_update_interval_hours,
            now,
            force,
        ) {
            emit_loading(
                &app,
                pl.id,
                &pl.name,
                "playlists",
                pct,
                &format!("Aggiornamento catalogo {}...", pl.name),
            );
            if let Err(err) = state.playlist_repo.refresh_playlist(pl.id).await {
                log::warn!("Refresh playlist {} fallito: {}", pl.id, err);
            } else {
                result.refreshed_playlists += 1;
            }
        } else {
            emit_loading(
                &app,
                pl.id,
                &pl.name,
                "playlists",
                pct,
                &format!("Catalogo {} aggiornato di recente", pl.name),
            );
        }
    }
    if result.refreshed_playlists > 0 {
        let _ = state.db.rebuild_fts();
    }

    // Step B: EPG multi-playlist con TTL e timeout 30s per playlist
    if should_update_epg(
        &prefs.epg_update_mode,
        &prefs.epg_update_interval,
        prefs.epg_auto_update,
        prefs.epg_update_interval_hours,
        prefs.epg_last_update,
        now,
        force,
    ) {
        emit_loading(&app, 0, "", "epg", 34, "Aggiornamento guida TV (EPG)...");
        let mut any_epg_ok = false;
        for pl in &playlists {
            let res = if pl.playlist_type.eq_ignore_ascii_case("xtream") {
                if let (Some(ref u), Some(ref p)) = (pl.username.as_ref(), pl.password.as_ref()) {
                    tokio::time::timeout(
                        EPG_PLAYLIST_TIMEOUT,
                        state.epg_repo.load_epg_from_xtream(&pl.url, u, p, true),
                    )
                    .await
                    .ok()
                } else {
                    None
                }
            } else if let Some(ref epg_url) = prefs.epg_url.as_ref().or(pl.epg_url.as_ref()) {
                tokio::time::timeout(
                    EPG_PLAYLIST_TIMEOUT,
                    state.epg_repo.load_epg_from_url(epg_url, true),
                )
                .await
                .ok()
            } else {
                None
            };
            if matches!(res, Some(Ok(()))) {
                any_epg_ok = true;
            }
        }
        if any_epg_ok {
            result.epg_updated = true;
            let ts = now_millis();
            let _ = state.prefs.update(|p| p.epg_last_update = ts);
        }
    }

    // Step C: TMDB Weekly Trending (3 pagine) con TTL 7 giorni
    let is_allowed_movie = |m: &Movie| -> bool {
        !content_filters::should_exclude_movie_category(m.category.as_deref())
            && !content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
    };
    let is_allowed_series = |s: &Series| -> bool {
        !content_filters::should_exclude_series_category(s.category.as_deref())
            && !content_filters::is_hidden_series_name(&s.name)
            && !content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
    };

    let total_movies_count: usize = playlists
        .iter()
        .map(|pl| state.db.count_movies_by_playlist(pl.id).unwrap_or(0))
        .sum();
    let total_series_count: usize = playlists
        .iter()
        .map(|pl| state.db.count_series_by_playlist(pl.id).unwrap_or(0))
        .sum();
    let allowed_trending_m_count = state
        .db
        .get_trending_movies(20)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_movie)
        .count();
    let allowed_trending_s_count = state
        .db
        .get_trending_series(20)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_series)
        .count();
    let need_trending = force
        || prefs.tmdb_popular_last_update <= 0
        || (now - prefs.tmdb_popular_last_update > WEEK_MS)
        || (allowed_trending_m_count < 5 && total_movies_count > 50)
        || (allowed_trending_s_count < 5 && total_series_count > 50);

    let tmdb = state.effective_tmdb();

    if need_trending {
        emit_loading(&app, 0, "", "trending", 48, "Aggiornamento tendenze TMDB...");
        let all_movies: Vec<Movie> = playlists
            .iter()
            .flat_map(|pl| state.db.get_movies_by_playlist(pl.id, false).unwrap_or_default())
            .filter(|m| is_allowed_movie(m))
            .collect();
        let all_series: Vec<Series> = playlists
            .iter()
            .flat_map(|pl| state.db.get_series_by_playlist(pl.id, false).unwrap_or_default())
            .filter(|s| is_allowed_series(s))
            .collect();
        let name_parser = ContentNameParser::new();
        let (tr_movies_res, tr_series_res) = tokio::join!(
            tmdb.get_trending_movies_3_pages(),
            tmdb.get_trending_series_3_pages()
        );

        if let Ok(items) = tr_movies_res {
            if !items.is_empty() {
                let mut by_tmdb: HashMap<i64, Vec<&Movie>> = HashMap::new();
                let mut by_title: HashMap<String, Vec<&Movie>> = HashMap::new();
                for m in &all_movies {
                    if let Some(tid) = m.tmdb_id {
                        by_tmdb.entry(tid as i64).or_default().push(m);
                    }
                    let cleaned = name_parser.clean_title(m.clean_name.as_deref().unwrap_or(&m.name));
                    let k_clean = normalize_match_title(&cleaned);
                    if !k_clean.is_empty() {
                        by_title.entry(k_clean.clone()).or_default().push(m);
                    }
                    let k_raw = normalize_match_title(&m.name);
                    if !k_raw.is_empty() && k_raw != k_clean {
                        by_title.entry(k_raw).or_default().push(m);
                    }
                    if let Some(ref tt) = m.tmdb_title {
                        let k2 = normalize_match_title(tt);
                        if !k2.is_empty() {
                            by_title.entry(k2).or_default().push(m);
                        }
                    }
                }
                let _ = state.db.clear_movie_trending();
                let mut matched_ids = std::collections::HashSet::new();
                for (idx, item) in items.iter().enumerate() {
                    if should_exclude_tmdb_trending(item) {
                        continue;
                    }
                    if let Some(m) = match_local_movie(item, &by_tmdb, &by_title) {
                        if matched_ids.insert(m.id) {
                            let _ = state.db.update_movie_trending(
                                m.id,
                                "Film Popolari",
                                (1000 - idx as i32) as f32,
                                Some(item.id as i32),
                                item.poster_path.as_deref(),
                                item.backdrop_path.as_deref(),
                                Some(item.vote_average),
                                item.overview.as_deref(),
                                item.release_date.as_deref(),
                            );
                            result.trending_movies_matched += 1;
                        }
                    }
                }
            }
        }

        if let Ok(items) = tr_series_res {
            if !items.is_empty() {
                let mut by_tmdb: HashMap<i64, Vec<&Series>> = HashMap::new();
                let mut by_title: HashMap<String, Vec<&Series>> = HashMap::new();
                for s in &all_series {
                    if let Some(tid) = s.tmdb_id {
                        by_tmdb.entry(tid as i64).or_default().push(s);
                    }
                    let cleaned = name_parser.clean_title(&s.name);
                    let k_clean = normalize_match_title(&cleaned);
                    if !k_clean.is_empty() {
                        by_title.entry(k_clean.clone()).or_default().push(s);
                    }
                    let k_raw = normalize_match_title(&s.name);
                    if !k_raw.is_empty() && k_raw != k_clean {
                        by_title.entry(k_raw).or_default().push(s);
                    }
                    if let Some(ref tn) = s.tmdb_name {
                        let k2 = normalize_match_title(tn);
                        if !k2.is_empty() {
                            by_title.entry(k2).or_default().push(s);
                        }
                    }
                }
                let _ = state.db.clear_series_trending();
                let mut matched_ids = std::collections::HashSet::new();
                for (idx, item) in items.iter().enumerate() {
                    if should_exclude_tmdb_trending(item) {
                        continue;
                    }
                    if let Some(s) = match_local_series(item, &by_tmdb, &by_title) {
                        if matched_ids.insert(s.id) {
                            let _ = state.db.update_series_trending(
                                s.id,
                                "Serie Popolari",
                                (1000 - idx as i32) as f32,
                                Some(item.id as i32),
                                item.poster_path.as_deref(),
                                item.backdrop_path.as_deref(),
                                Some(item.vote_average),
                                item.overview.as_deref(),
                                item.release_date.as_deref(),
                            );
                            result.trending_series_matched += 1;
                        }
                    }
                }
            }
        }

        let ts = now_millis();
        let _ = state.prefs.update(|p| p.tmdb_popular_last_update = ts);
    }

    // Step D: Enrichment Batch Parallelo (batch da 5) per Trending Movies & Series
    let trending_movies: Vec<Movie> = state
        .db
        .get_trending_movies(MAX_ENRICH_TRENDING)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_movie)
        .collect();
    let trending_series: Vec<Series> = state
        .db
        .get_trending_series(MAX_ENRICH_TRENDING)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_series)
        .collect();

    let movies_to_enrich: Vec<Movie> = trending_movies
        .iter()
        .filter(|m| {
            let need_tmdb = m.tmdb_last_fetch_at.map(|ts| now - ts > WEEK_MS).unwrap_or(true)
                || m.tmdb_age_rating_checked_at.is_none()
                || m.tmdb_backdrop_path.is_none();
            let need_omdb = m.omdb_last_fetch_at.map(|ts| now - ts > WEEK_MS).unwrap_or(true);
            need_tmdb || need_omdb
        })
        .cloned()
        .collect();

    let ratings_repo = state.effective_ratings();

    if !movies_to_enrich.is_empty() {
        let total = movies_to_enrich.len().max(1);
        for (chunk_idx, chunk) in movies_to_enrich.chunks(ENRICH_BATCH_SIZE).enumerate() {
            let pct = 58 + ((chunk_idx * ENRICH_BATCH_SIZE * 14) / total).min(14) as u8;
            emit_loading(
                &app,
                0,
                "",
                "enrichment",
                pct,
                "Arricchimento metadati e voti film...",
            );

            let mut set = JoinSet::new();
            for mut m in chunk.iter().cloned() {
                let tmdb_c = tmdb.clone();
                let ratings_c = ratings_repo.clone();
                let db_c = state.db.clone();
                set.spawn(async move {
                    let ts_now = now_millis();
                    let need_tmdb = m
                        .tmdb_last_fetch_at
                        .map(|ts| ts_now - ts > WEEK_MS)
                        .unwrap_or(true)
                        || m.tmdb_age_rating_checked_at.is_none()
                        || m.tmdb_backdrop_path.is_none();

                    if need_tmdb {
                        let mut tid = m.tmdb_id.map(|id| id as i64);
                        if tid.is_none() {
                            let q = m.clean_name.as_deref().unwrap_or(&m.name);
                            if let Ok(found) = tmdb_c.search_movie(q, m.year).await {
                                tid = found.first().map(|x| x.id);
                            }
                        }
                        if let Some(id) = tid {
                            if let Ok(td) = tmdb_c.get_movie_details(id, true).await {
                                m.tmdb_id = Some(td.tmdb_id as i32);
                                m.tmdb_imdb_id = td.imdb_id.clone();
                                m.tmdb_title = Some(td.title.clone());
                                m.tmdb_original_title = Some(td.original_title.clone());
                                m.tmdb_overview = td.overview.clone();
                                m.tmdb_poster_path = td.poster_path.clone();
                                m.tmdb_backdrop_path = td.backdrop_path.clone();
                                m.tmdb_logo_path = td.logo_path.clone();
                                m.tmdb_vote_average = Some(td.vote_average);
                                m.tmdb_release_date = td.release_date.clone();
                                m.tmdb_runtime = td.runtime;
                                m.tmdb_director = td.director.clone();
                                m.tmdb_trailer_key = td.trailer_key.clone();
                                m.tmdb_age_rating = td.certification.clone();
                                m.tmdb_age_rating_checked_at = Some(ts_now);
                                m.tmdb_last_fetch_at = Some(ts_now);
                                m.tmdb_genres = Some(td.genres.join(", "));
                                let cast_names: Vec<&str> =
                                    td.cast.iter().take(8).map(|c| c.name.as_str()).collect();
                                if !cast_names.is_empty() {
                                    m.tmdb_cast = Some(cast_names.join(", "));
                                }
                                m.tmdb_cast_json = serde_json::to_string(&td.cast).ok();
                                m.tmdb_crew_json = serde_json::to_string(&td.crew).ok();
                                m.tmdb_logo_options_json =
                                    serde_json::to_string(&td.logo_options).ok();
                                let _ = db_c.update_movie_tmdb(&m);
                            }
                        }
                    }

                    let need_omdb = m
                        .omdb_last_fetch_at
                        .map(|ts| ts_now - ts > WEEK_MS)
                        .unwrap_or(true);
                    if need_omdb {
                        let eng = m
                            .tmdb_original_title
                            .as_deref()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(m.clean_name.as_deref().unwrap_or(&m.name));
                        if let Some(r) = ratings_c
                            .get_ratings_with_fallbacks(
                                m.tmdb_imdb_id.as_deref(),
                                m.clean_name.as_deref().unwrap_or(&m.name),
                                Some(eng),
                                m.year,
                                false,
                            )
                            .await
                        {
                            let imdb_str = r.imdb_rating.map(|v| format!("{v:.1}"));
                            let _ = db_c.update_movie_omdb(
                                m.id,
                                imdb_str.as_deref(),
                                r.rotten_tomatoes_score,
                                r.metacritic_score,
                                r.audience_score,
                            );
                        } else {
                            let _ = db_c.update_movie_omdb(m.id, None, None, None, None);
                        }
                    }
                });
            }
            while set.join_next().await.is_some() {
                result.enriched_movies += 1;
            }
        }
    }

    let series_to_enrich: Vec<Series> = trending_series
        .iter()
        .filter(|s| {
            let need_tmdb = s.tmdb_last_fetch_at.map(|ts| now - ts > WEEK_MS).unwrap_or(true)
                || s.tmdb_age_rating_checked_at.is_none()
                || s.tmdb_backdrop_path.is_none();
            let need_omdb = s.omdb_last_fetch_at.map(|ts| now - ts > WEEK_MS).unwrap_or(true);
            need_tmdb || need_omdb
        })
        .cloned()
        .collect();

    if !series_to_enrich.is_empty() {
        let total = series_to_enrich.len().max(1);
        for (chunk_idx, chunk) in series_to_enrich.chunks(ENRICH_BATCH_SIZE).enumerate() {
            let pct = 72 + ((chunk_idx * ENRICH_BATCH_SIZE * 14) / total).min(14) as u8;
            emit_loading(
                &app,
                0,
                "",
                "enrichment",
                pct,
                "Arricchimento metadati e voti serie...",
            );

            let mut set = JoinSet::new();
            for mut s in chunk.iter().cloned() {
                let tmdb_c = tmdb.clone();
                let ratings_c = ratings_repo.clone();
                let db_c = state.db.clone();
                set.spawn(async move {
                    let ts_now = now_millis();
                    let need_tmdb = s
                        .tmdb_last_fetch_at
                        .map(|ts| ts_now - ts > WEEK_MS)
                        .unwrap_or(true)
                        || s.tmdb_age_rating_checked_at.is_none()
                        || s.tmdb_backdrop_path.is_none();

                    if need_tmdb {
                        let mut tid = s.tmdb_id.map(|id| id as i64);
                        if tid.is_none() {
                            if let Ok(found) = tmdb_c.search_tv(&s.name, s.year).await {
                                tid = found.first().map(|x| x.id);
                            }
                        }
                        if let Some(id) = tid {
                            if let Ok(td) = tmdb_c.get_series_details(id, true).await {
                                s.tmdb_id = Some(td.tmdb_id as i32);
                                s.tmdb_imdb_id = td.imdb_id.clone();
                                s.tmdb_name = Some(td.name.clone());
                                s.tmdb_original_name = Some(td.original_name.clone());
                                s.tmdb_overview = td.overview.clone();
                                s.tmdb_first_air_date = td.first_air_date.clone();
                                s.tmdb_poster_path = td.poster_path.clone();
                                s.tmdb_backdrop_path = td.backdrop_path.clone();
                                s.tmdb_logo_path = td.logo_path.clone();
                                s.tmdb_vote_average = Some(td.vote_average);
                                s.tmdb_number_of_seasons = Some(td.number_of_seasons);
                                s.tmdb_number_of_episodes = Some(td.number_of_episodes);
                                s.tmdb_status = td.status.clone();
                                s.tmdb_trailer_key = td.trailer_key.clone();
                                s.tmdb_age_rating = td.certification.clone();
                                s.tmdb_age_rating_checked_at = Some(ts_now);
                                s.tmdb_last_fetch_at = Some(ts_now);
                                s.tmdb_genres = Some(td.genres.join(", "));
                                let cast_names: Vec<&str> =
                                    td.cast.iter().take(8).map(|c| c.name.as_str()).collect();
                                if !cast_names.is_empty() {
                                    s.tmdb_cast = Some(cast_names.join(", "));
                                }
                                s.tmdb_cast_json = serde_json::to_string(&td.cast).ok();
                                s.tmdb_crew_json = serde_json::to_string(&td.crew).ok();
                                s.tmdb_logo_options_json =
                                    serde_json::to_string(&td.logo_options).ok();
                                let _ = db_c.update_series_tmdb(&s);
                            }
                        }
                    }

                    let need_omdb = s
                        .omdb_last_fetch_at
                        .map(|ts| ts_now - ts > WEEK_MS)
                        .unwrap_or(true);
                    if need_omdb {
                        let eng = s
                            .tmdb_original_name
                            .as_deref()
                            .filter(|x| !x.trim().is_empty())
                            .unwrap_or(&s.name);
                        if let Some(r) = ratings_c
                            .get_ratings_with_fallbacks(
                                s.tmdb_imdb_id.as_deref(),
                                &s.name,
                                Some(eng),
                                s.year,
                                true,
                            )
                            .await
                        {
                            let imdb_str = r.imdb_rating.map(|v| format!("{v:.1}"));
                            let _ = db_c.update_series_omdb(
                                s.id,
                                imdb_str.as_deref(),
                                r.rotten_tomatoes_score,
                                r.metacritic_score,
                                r.audience_score,
                            );
                        } else {
                            let _ = db_c.update_series_omdb(s.id, None, None, None, None);
                        }
                    }
                });
            }
            while set.join_next().await.is_some() {
                result.enriched_series += 1;
            }
        }
    }

    // Step E: Prefetch Clear Logo mancanti (batch da 8)
    let logo_movies: Vec<(i64, i64)> = state
        .db
        .get_trending_movies(MAX_LOGO_PREFETCH)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|m| {
            if m.tmdb_logo_path.is_none() && m.tmdb_logo_options_json.is_none() {
                m.tmdb_id.map(|tid| (m.id, tid as i64))
            } else {
                None
            }
        })
        .collect();
    let logo_series: Vec<(i64, i64)> = state
        .db
        .get_trending_series(MAX_LOGO_PREFETCH)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|s| {
            if s.tmdb_logo_path.is_none() && s.tmdb_logo_options_json.is_none() {
                s.tmdb_id.map(|tid| (s.id, tid as i64))
            } else {
                None
            }
        })
        .collect();

    if !logo_movies.is_empty() || !logo_series.is_empty() {
        emit_loading(&app, 0, "", "logos", 88, "Scaricamento loghi titoli...");
        for chunk in logo_movies.chunks(LOGO_BATCH_SIZE) {
            let mut set = JoinSet::new();
            for &(mid, tid) in chunk {
                let tmdb_c = tmdb.clone();
                let db_c = state.db.clone();
                set.spawn(async move {
                    if let Ok((best, opts)) = tmdb_c.prefetch_logo("movie", tid).await {
                        let opts_json = serde_json::to_string(&opts).ok();
                        let _ = db_c.update_movie_logo(mid, best.as_deref(), opts_json.as_deref());
                        return true;
                    }
                    false
                });
            }
            while let Some(res) = set.join_next().await {
                if matches!(res, Ok(true)) {
                    result.logos_prefetched += 1;
                }
            }
        }
        for chunk in logo_series.chunks(LOGO_BATCH_SIZE) {
            let mut set = JoinSet::new();
            for &(sid, tid) in chunk {
                let tmdb_c = tmdb.clone();
                let db_c = state.db.clone();
                set.spawn(async move {
                    if let Ok((best, opts)) = tmdb_c.prefetch_logo("tv", tid).await {
                        let opts_json = serde_json::to_string(&opts).ok();
                        let _ = db_c.update_series_logo(sid, best.as_deref(), opts_json.as_deref());
                        return true;
                    }
                    false
                });
            }
            while let Some(res) = set.join_next().await {
                if matches!(res, Ok(true)) {
                    result.logos_prefetched += 1;
                }
            }
        }
    }

    // Step F: Sync Serie A (TTL 4h) + ESPN Live Scores (timeout 8s)
    emit_loading(&app, 0, "", "serie_a", 94, "Aggiornamento calendario Serie A...");
    let _ = tokio::time::timeout(SERIE_A_WAIT_TIMEOUT, async {
        let existing_matches = state.db.get_serie_a_matches().unwrap_or_default();
        let newest_update = existing_matches.iter().map(|m| m.last_updated).max().unwrap_or(0);
        if force || existing_matches.is_empty() || (now - newest_update > SERIE_A_TTL_MS) {
            let today = Utc::now().date_naive();
            let from = (today - chrono::Duration::days(1))
                .format("%Y-%m-%d")
                .to_string();
            let to = (today + chrono::Duration::days(14))
                .format("%Y-%m-%d")
                .to_string();
            if let Ok(remote) = state.serie_a.get_matches(&from, &to).await {
                let ts = now_millis();
                let db_rows: Vec<DbSerieAMatch> = remote
                    .into_iter()
                    .map(|m| {
                        let home_name = m.home_team.name.unwrap_or_default();
                        let away_name = m.away_team.name.unwrap_or_default();
                        DbSerieAMatch {
                            id: m.id,
                            utc_date_millis: m.utc_date_millis,
                            status: m.status,
                            matchday: m.matchday,
                            home_short_name: m
                                .home_team
                                .short_name
                                .unwrap_or_else(|| home_name.clone()),
                            home_name,
                            home_tla: m.home_team.tla.unwrap_or_default(),
                            home_crest: m.home_team.crest,
                            away_short_name: m
                                .away_team
                                .short_name
                                .unwrap_or_else(|| away_name.clone()),
                            away_name,
                            away_tla: m.away_team.tla.unwrap_or_default(),
                            away_crest: m.away_team.crest,
                            home_score: m.home_score,
                            away_score: m.away_score,
                            last_updated: ts,
                        }
                    })
                    .collect();
                let prune_before = ts - 2 * 24 * 60 * 60 * 1000;
                let _ = state.db.delete_old_serie_a_matches(prune_before);
                let _ = state.db.upsert_serie_a_matches_batch(&db_rows);
            }
        }

        // Refresh live scores da ESPN (ieri + oggi)
        let today = Utc::now().date_naive();
        let yest = (today - chrono::Duration::days(1)).format("%Y%m%d").to_string();
        let tod = today.format("%Y%m%d").to_string();
        let (s1, s2) = tokio::join!(
            state.serie_a.get_espn_scoreboard(&yest),
            state.serie_a.get_espn_scoreboard(&tod)
        );
        let mut live_scores = s1.unwrap_or_default();
        live_scores.extend(s2.unwrap_or_default());
        if !live_scores.is_empty() {
            if let Ok(mut db_matches) = state.db.get_serie_a_matches() {
                let mut changed = Vec::new();
                let ts = now_millis();
                for m in &mut db_matches {
                    let h_norm = normalize_match_title(&m.home_short_name);
                    let a_norm = normalize_match_title(&m.away_short_name);
                    if let Some(ev) = live_scores.iter().find(|e| {
                        let eh = normalize_match_title(&e.home_team);
                        let ea = normalize_match_title(&e.away_team);
                        (eh.contains(&h_norm) || h_norm.contains(&eh))
                            && (ea.contains(&a_norm) || a_norm.contains(&ea))
                    }) {
                        m.status = ev.status.clone();
                        if ev.home_score.is_some() {
                            m.home_score = ev.home_score;
                        }
                        if ev.away_score.is_some() {
                            m.away_score = ev.away_score;
                        }
                        m.last_updated = ts;
                        changed.push(m.clone());
                    }
                }
                if !changed.is_empty() {
                    let _ = state.db.upsert_serie_a_matches_batch(&changed);
                }
            }
        }
    })
    .await;

    result.serie_a_matches = state
        .db
        .get_serie_a_matches()
        .map(|v| v.len())
        .unwrap_or(0);

    // Step G: Invalidazione cache sessione se i dati sono cambiati
    if force
        || result.refreshed_playlists > 0
        || result.trending_movies_matched > 0
        || result.trending_series_matched > 0
        || result.enriched_movies > 0
        || result.enriched_series > 0
        || result.logos_prefetched > 0
    {
        state.content_cache.clear_home_session_data();
    }

    emit_loading(&app, 0, "", "completed", 100, "Catalogo pronto!");
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_should_update_playlist_ttl() {
        let now = 10_000_000_000;
        assert!(should_update_playlist(0, false, 24, now, false));
        assert!(should_update_playlist(now - 1000, false, 24, now, true));
        assert!(!should_update_playlist(now - 1000, false, 24, now, false));
        assert!(!should_update_playlist(
            now - 2 * 3_600_000,
            true,
            24,
            now,
            false
        ));
        assert!(should_update_playlist(
            now - 25 * 3_600_000,
            true,
            24,
            now,
            false
        ));
    }

    #[test]
    fn test_should_update_epg_modes_and_intervals() {
        let now = 10_000_000_000;
        assert!(should_update_epg("manual", "12h", false, 12, 0, now, false));
        assert!(!should_update_epg("manual", "startup", false, 12, now - 1000, now, false));
        assert!(should_update_epg("manual", "12h", false, 12, now - 1000, now, true));
        assert!(should_update_epg("auto", "startup", true, 12, now - 1000, now, false));
        assert!(!should_update_epg(
            "auto",
            "6h",
            true,
            6,
            now - 2 * 3_600_000,
            now,
            false
        ));
        assert!(should_update_epg(
            "auto",
            "6h",
            true,
            6,
            now - 7 * 3_600_000,
            now,
            false
        ));
        assert!(should_update_epg(
            "manual",
            "startup",
            true,
            6,
            now - 7 * 3_600_000,
            now,
            false
        ));
    }

    #[test]
    fn test_normalize_match_title_and_year() {
        assert_eq!(
            normalize_match_title("L'Isola dei Ricordi: 2026!"),
            "l isola dei ricordi 2026"
        );
        assert_eq!(extract_year_from_date(Some("2026-05-14")), Some(2026));
        assert_eq!(extract_year_from_date(None), None);
    }

    fn make_test_series(id: i64, name: &str, year: Option<i32>) -> Series {
        Series {
            id,
            playlist_id: 1,
            name: name.to_string(),
            logo_url: None,
            category: Some("Serie TV".to_string()),
            category_id: None,
            trending_category: None,
            xtream_series_id: None,
            xtream_plot: None,
            xtream_backdrop_url: None,
            xtream_cast: None,
            xtream_director: None,
            xtream_genre: None,
            xtream_rating: None,
            tmdb_id: None,
            tmdb_imdb_id: None,
            tmdb_poster_path: None,
            tmdb_backdrop_path: None,
            tmdb_name: None,
            tmdb_original_name: None,
            tmdb_overview: None,
            tmdb_first_air_date: None,
            tmdb_vote_average: None,
            tmdb_vote_count: None,
            tmdb_popularity: None,
            tmdb_genres: None,
            tmdb_number_of_seasons: None,
            tmdb_number_of_episodes: None,
            tmdb_cast: None,
            tmdb_cast_json: None,
            tmdb_crew_json: None,
            tmdb_status: None,
            tmdb_trailer_key: None,
            tmdb_age_rating: None,
            tmdb_age_rating_checked_at: None,
            tmdb_logo_path: None,
            tmdb_logo_options_json: None,
            season_count: 1,
            episode_count: 10,
            is_hidden: false,
            added_at: 0,
            tmdb_last_fetch_at: None,
            playlist_order: 0,
            year,
            latest_episode_added_at: None,
            latest_episode_season: None,
            latest_episode_number: None,
            episodes_last_fetched_at: None,
            omdb_imdb_rating: None,
            omdb_rotten_tomatoes_score: None,
            omdb_metacritic_score: None,
            omdb_audience_score: None,
            omdb_last_fetch_at: None,
        }
    }

    fn make_test_tmdb_item(id: i64, title: &str, release_date: Option<&str>) -> TmdbItem {
        TmdbItem {
            id,
            title: title.to_string(),
            original_title: title.to_string(),
            poster_path: None,
            backdrop_path: None,
            overview: None,
            vote_average: 8.0,
            release_date: release_date.map(|s| s.to_string()),
            genre_ids: vec![],
            media_type: "tv".to_string(),
        }
    }

    #[test]
    fn test_match_local_series_with_year_and_sub_ita_suffixes() {
        let name_parser = ContentNameParser::new();
        let series_list = vec![
            make_test_series(1, "House of the Dragon (2022)", Some(2022)),
            make_test_series(2, "Fallout (2024)", Some(2024)),
            make_test_series(3, "Girl from Nowhere (2018) SUB ITA", Some(2018)),
            make_test_series(4, "Tulsa King (2024)", Some(2024)),
        ];

        let by_tmdb: HashMap<i64, Vec<&Series>> = HashMap::new();
        let mut by_title: HashMap<String, Vec<&Series>> = HashMap::new();
        for s in &series_list {
            let cleaned = name_parser.clean_title(&s.name);
            let k_clean = normalize_match_title(&cleaned);
            if !k_clean.is_empty() {
                by_title.entry(k_clean.clone()).or_default().push(s);
            }
            let k_raw = normalize_match_title(&s.name);
            if !k_raw.is_empty() && k_raw != k_clean {
                by_title.entry(k_raw).or_default().push(s);
            }
        }

        let tmdb_items = vec![
            (make_test_tmdb_item(94997, "House of the Dragon", Some("2022-08-21")), 1),
            (make_test_tmdb_item(106379, "Fallout", Some("2024-04-10")), 2),
            (make_test_tmdb_item(82596, "Girl from Nowhere", Some("2018-08-08")), 3),
            (make_test_tmdb_item(153312, "Tulsa King", Some("2022-11-13")), 4),
        ];

        for (item, expected_id) in tmdb_items {
            let matched = match_local_series(&item, &by_tmdb, &by_title)
                .unwrap_or_else(|| panic!("Expected match for {}", item.title));
            assert_eq!(matched.id, expected_id);
        }
    }
}
