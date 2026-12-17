use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use tauri::State;
use tokio::task::JoinSet;

use crate::commands::{active_playlist_id, active_profile_id, AppState};
use crate::db::models::{
    Category, CategoryType, Channel, ContentType, Movie, SerieAMatch as DbSerieAMatch, Series,
    WatchProgress,
};
use crate::db::now_millis;
use crate::enrichment::serie_a::{SerieAMatch as ApiSerieAMatch, SerieATeam as ApiSerieATeam};
use crate::iptv::content_filters;

const SERIE_A_HERO_BEFORE_MS: i64 = 30 * 60 * 1000;
const SERIE_A_HERO_AFTER_MS: i64 = 2 * 60 * 60 * 1000;
const TAB_CACHE_TTL_MS: i64 = 10 * 24 * 60 * 60 * 1000;
const MAX_HERO_VOD_SLIDES: usize = 10;
const MIN_HERO_BEFORE_FALLBACK: usize = 5;
const MAX_INLINE_HERO_ENRICH: usize = 6;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroSlideDto {
    pub kind: String,
    pub movie: Option<Movie>,
    pub series: Option<Series>,
    pub serie_a_match: Option<ApiSerieAMatch>,
    pub watch_progress: Option<WatchProgress>,
    pub resume_season: Option<i32>,
    pub resume_episode: Option<i32>,
    pub is_cw_derived: bool,
}

fn db_match_to_api(m: DbSerieAMatch) -> ApiSerieAMatch {
    let utc_date = chrono::DateTime::from_timestamp_millis(m.utc_date_millis)
        .map(|dt| dt.to_rfc3339())
        .unwrap_or_default();
    ApiSerieAMatch {
        id: m.id,
        utc_date,
        utc_date_millis: m.utc_date_millis,
        status: m.status,
        matchday: m.matchday,
        home_team: ApiSerieATeam {
            id: None,
            name: Some(m.home_name),
            short_name: Some(m.home_short_name),
            tla: Some(m.home_tla),
            crest: m.home_crest,
        },
        away_team: ApiSerieATeam {
            id: None,
            name: Some(m.away_name),
            short_name: Some(m.away_short_name),
            tla: Some(m.away_tla),
            crest: m.away_crest,
        },
        home_score: m.home_score,
        away_score: m.away_score,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenreCarouselDto {
    pub genre: String,
    pub movies: Vec<Movie>,
    pub series: Vec<Series>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinueWatchingItemDto {
    pub watch_progress_id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub series_id: Option<i64>,
    pub title: String,
    pub poster_url: Option<String>,
    pub backdrop_url: Option<String>,
    pub stream_url: Option<String>,
    pub tmdb_id: Option<i32>,
    pub imdb_id: Option<String>,
    pub position: i64,
    pub duration: i64,
    pub progress_percent: i32,
    pub remaining_minutes: i32,
    pub season: Option<i32>,
    pub episode: Option<i32>,
    pub last_watched_at: i64,
    pub is_up_next: bool,
}

fn tmdb_img_url(path: Option<&str>, size: &str) -> Option<String> {
    let raw = path?.trim();
    if raw.is_empty() {
        return None;
    }
    if raw.starts_with("http") {
        return Some(raw.to_string());
    }
    let normalized = if raw.starts_with('/') {
        raw.to_string()
    } else {
        format!("/{raw}")
    };
    Some(format!("https://image.tmdb.org/t/p/{size}{normalized}"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabDataResponse {
    pub tab: String,
    pub profile_id: Option<i64>,
    pub playlist_id: Option<i64>,
    pub hero_items: Vec<HeroSlideDto>,
    pub trending_movies: Vec<Movie>,
    pub trending_series: Vec<Series>,
    pub recommended_movies: Vec<Movie>,
    pub recommended_series: Vec<Series>,
    pub continue_watching: Vec<WatchProgress>,
    #[serde(default)]
    pub continue_watching_items: Vec<ContinueWatchingItemDto>,
    pub recent_movies: Vec<Movie>,
    pub recent_series: Vec<Series>,
    pub favorite_channels: Vec<Channel>,
    pub categories_movies: Vec<Category>,
    pub categories_series: Vec<Category>,
    pub watched_movie_ids: Vec<i64>,
    pub watched_series_ids: Vec<i64>,
    pub genre_rows: Vec<GenreCarouselDto>,
}

pub fn is_serie_a_live(status: &str) -> bool {
    matches!(
        status.trim().to_ascii_uppercase().as_str(),
        "LIVE" | "IN_PLAY" | "PAUSED" | "SUSPENDED"
    )
}

pub fn is_serie_a_in_hero_window(m: &DbSerieAMatch, now_ms: i64) -> bool {
    let st = m.status.trim().to_ascii_uppercase();
    if st == "POSTPONED" || st == "CANCELLED" || st == "CANCELED" {
        return false;
    }
    let start = m.utc_date_millis - SERIE_A_HERO_BEFORE_MS;
    let end = m.utc_date_millis + SERIE_A_HERO_AFTER_MS;
    now_ms >= start && now_ms <= end
}

pub fn sort_serie_a_hero_matches(matches: &mut [DbSerieAMatch]) {
    matches.sort_by(|a, b| {
        let a_live = is_serie_a_live(&a.status);
        let b_live = is_serie_a_live(&b.status);
        b_live
            .cmp(&a_live)
            .then_with(|| a.utc_date_millis.cmp(&b.utc_date_millis))
    });
}

fn should_exclude_from_hero(name: &str, category: Option<&str>) -> bool {
    content_filters::should_exclude_movie_from_hero(Some(name), category)
        || content_filters::should_exclude_series_from_hero(Some(name), category)
}

pub fn genre_match_tokens(genre: &str) -> Vec<String> {
    let g = genre.trim().to_ascii_lowercase();
    match g.as_str() {
        "azione" => vec!["azione".into(), "action".into()],
        "avventura" => vec!["avventura".into(), "adventure".into()],
        "animazione" => vec!["animazione".into(), "animation".into(), "anime".into()],
        "commedia" => vec!["commedia".into(), "commedie".into(), "comedy".into()],
        "crime" => vec!["crime".into(), "poliziesco".into()],
        "documentario" => vec!["documentario".into(), "documentari".into(), "documentary".into()],
        "dramma" => vec!["dramma".into(), "drammatico".into(), "drammatici".into(), "drama".into()],
        "famiglia" => vec!["famiglia".into(), "family".into()],
        "fantasy" => vec!["fantasy".into()],
        "horror" => vec!["horror".into()],
        "mistero" => vec!["mistero".into(), "mystery".into()],
        "romantico" | "romance" => vec!["romantico".into(), "romantici".into(), "romance".into(), "sentimentale".into()],
        "fantascienza" => vec!["fantascienza".into(), "sci-fi".into(), "scifi".into(), "science fiction".into()],
        "storia" => vec!["storia".into(), "storico".into(), "storici".into(), "history".into()],
        "musica" => vec!["musica".into(), "musicale".into(), "musical".into(), "music".into()],
        "thriller" => vec!["thriller".into()],
        "guerra" => vec!["guerra".into(), "war".into()],
        "western" => vec!["western".into()],
        _ if !g.is_empty() => vec![g],
        _ => Vec::new(),
    }
}

fn has_poster_movie(m: &Movie) -> bool {
    m.logo_url.as_deref().is_some_and(|s| !s.trim().is_empty())
        || m.tmdb_poster_path.as_deref().is_some_and(|s| !s.trim().is_empty())
}

fn has_poster_series(s: &Series) -> bool {
    s.logo_url.as_deref().is_some_and(|s| !s.trim().is_empty())
        || s.tmdb_poster_path.as_deref().is_some_and(|s| !s.trim().is_empty())
}

fn sort_movies_recent_playlist_order(movies: &mut [Movie]) {
    movies.sort_by(|a, b| {
        b.playlist_order
            .cmp(&a.playlist_order)
            .then_with(|| b.added_at.cmp(&a.added_at))
    });
}

fn sort_series_recent_playlist_order(series: &mut [Series]) {
    series.sort_by(|a, b| {
        b.playlist_order
            .cmp(&a.playlist_order)
            .then_with(|| b.added_at.cmp(&a.added_at))
    });
}

fn find_next_episode(episodes: &[crate::db::models::Episode], season: i32, episode: i32) -> Option<(i32, i32)> {
    let mut sorted: Vec<_> = episodes
        .iter()
        .filter(|e| e.season_number > 0 && e.episode_number > 0)
        .collect();
    sorted.sort_by_key(|e| (e.season_number, e.episode_number));
    for ep in sorted {
        if (ep.season_number, ep.episode_number) > (season, episode) {
            return Some((ep.season_number, ep.episode_number));
        }
    }
    None
}

async fn enrich_hero_slides_inline(state: &AppState, slides: Vec<HeroSlideDto>) -> Vec<HeroSlideDto> {
    let tmdb = state.effective_tmdb();
    let ratings_repo = state.effective_ratings();

    let mut to_process: Vec<(usize, HeroSlideDto)> = Vec::new();
    for (idx, s) in slides.iter().enumerate() {
        if to_process.len() >= MAX_INLINE_HERO_ENRICH {
            break;
        }
        match s.kind.as_str() {
            "movie" => {
                if let Some(ref m) = s.movie {
                    let need_tmdb = m.tmdb_backdrop_path.is_none() || m.tmdb_last_fetch_at.is_none();
                    let need_logo = m.tmdb_id.is_some()
                        && m.tmdb_logo_path.is_none()
                        && m.tmdb_logo_options_json.is_none();
                    let need_omdb = m.omdb_last_fetch_at.is_none();
                    if need_tmdb || need_logo || need_omdb {
                        to_process.push((idx, s.clone()));
                    }
                }
            }
            "series" => {
                if let Some(ref sr) = s.series {
                    let need_tmdb = sr.tmdb_backdrop_path.is_none() || sr.tmdb_last_fetch_at.is_none();
                    let need_logo = sr.tmdb_id.is_some()
                        && sr.tmdb_logo_path.is_none()
                        && sr.tmdb_logo_options_json.is_none();
                    let need_omdb = sr.omdb_last_fetch_at.is_none();
                    if need_tmdb || need_logo || need_omdb {
                        to_process.push((idx, s.clone()));
                    }
                }
            }
            _ => {}
        }
    }

    if to_process.is_empty() {
        return slides;
    }

    let mut out = slides;
    let mut set = JoinSet::new();
    for (idx, mut slide) in to_process {
        let tmdb_c = tmdb.clone();
        let ratings_c = ratings_repo.clone();
        let db_c = state.db.clone();
        set.spawn(async move {
            let now = now_millis();
            if slide.kind == "movie" {
                if let Some(mut m) = slide.movie.take() {
                    if m.tmdb_backdrop_path.is_none() || m.tmdb_last_fetch_at.is_none() {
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
                                m.tmdb_age_rating_checked_at = Some(now);
                                m.tmdb_last_fetch_at = Some(now);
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
                    } else if m.tmdb_logo_path.is_none() && m.tmdb_logo_options_json.is_none() {
                        if let Some(tid) = m.tmdb_id {
                            if let Ok((best, opts)) = tmdb_c.prefetch_logo("movie", tid as i64).await {
                                let opts_json = serde_json::to_string(&opts).ok();
                                m.tmdb_logo_path = best.clone();
                                m.tmdb_logo_options_json = opts_json.clone();
                                let _ = db_c.update_movie_logo(
                                    m.id,
                                    best.as_deref(),
                                    opts_json.as_deref(),
                                );
                            }
                        }
                    }

                    if m.omdb_last_fetch_at.is_none() {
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
                            m.omdb_imdb_rating = imdb_str.clone();
                            m.omdb_rotten_tomatoes_score = r.rotten_tomatoes_score;
                            m.omdb_metacritic_score = r.metacritic_score;
                            m.omdb_audience_score = r.audience_score;
                            m.omdb_last_fetch_at = Some(now);
                            let _ = db_c.update_movie_omdb(
                                m.id,
                                imdb_str.as_deref(),
                                r.rotten_tomatoes_score,
                                r.metacritic_score,
                                r.audience_score,
                            );
                        } else {
                            m.omdb_last_fetch_at = Some(now);
                            let _ = db_c.update_movie_omdb(m.id, None, None, None, None);
                        }
                    }
                    slide.movie = Some(m);
                }
            } else if slide.kind == "series" {
                if let Some(mut sr) = slide.series.take() {
                    if sr.tmdb_backdrop_path.is_none() || sr.tmdb_last_fetch_at.is_none() {
                        let mut tid = sr.tmdb_id.map(|id| id as i64);
                        if tid.is_none() {
                            if let Ok(found) = tmdb_c.search_tv(&sr.name, sr.year).await {
                                tid = found.first().map(|x| x.id);
                            }
                        }
                        if let Some(id) = tid {
                            if let Ok(td) = tmdb_c.get_series_details(id, true).await {
                                sr.tmdb_id = Some(td.tmdb_id as i32);
                                sr.tmdb_imdb_id = td.imdb_id.clone();
                                sr.tmdb_name = Some(td.name.clone());
                                sr.tmdb_original_name = Some(td.original_name.clone());
                                sr.tmdb_overview = td.overview.clone();
                                sr.tmdb_first_air_date = td.first_air_date.clone();
                                sr.tmdb_poster_path = td.poster_path.clone();
                                sr.tmdb_backdrop_path = td.backdrop_path.clone();
                                sr.tmdb_logo_path = td.logo_path.clone();
                                sr.tmdb_vote_average = Some(td.vote_average);
                                sr.tmdb_number_of_seasons = Some(td.number_of_seasons);
                                sr.tmdb_number_of_episodes = Some(td.number_of_episodes);
                                sr.tmdb_status = td.status.clone();
                                sr.tmdb_trailer_key = td.trailer_key.clone();
                                sr.tmdb_age_rating = td.certification.clone();
                                sr.tmdb_age_rating_checked_at = Some(now);
                                sr.tmdb_last_fetch_at = Some(now);
                                sr.tmdb_genres = Some(td.genres.join(", "));
                                let cast_names: Vec<&str> =
                                    td.cast.iter().take(8).map(|c| c.name.as_str()).collect();
                                if !cast_names.is_empty() {
                                    sr.tmdb_cast = Some(cast_names.join(", "));
                                }
                                sr.tmdb_cast_json = serde_json::to_string(&td.cast).ok();
                                sr.tmdb_crew_json = serde_json::to_string(&td.crew).ok();
                                sr.tmdb_logo_options_json =
                                    serde_json::to_string(&td.logo_options).ok();
                                let _ = db_c.update_series_tmdb(&sr);
                            }
                        }
                    } else if sr.tmdb_logo_path.is_none() && sr.tmdb_logo_options_json.is_none() {
                        if let Some(tid) = sr.tmdb_id {
                            if let Ok((best, opts)) = tmdb_c.prefetch_logo("tv", tid as i64).await {
                                let opts_json = serde_json::to_string(&opts).ok();
                                sr.tmdb_logo_path = best.clone();
                                sr.tmdb_logo_options_json = opts_json.clone();
                                let _ = db_c.update_series_logo(
                                    sr.id,
                                    best.as_deref(),
                                    opts_json.as_deref(),
                                );
                            }
                        }
                    }

                    if sr.omdb_last_fetch_at.is_none() {
                        let eng = sr
                            .tmdb_original_name
                            .as_deref()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(&sr.name);
                        if let Some(r) = ratings_c
                            .get_ratings_with_fallbacks(
                                sr.tmdb_imdb_id.as_deref(),
                                &sr.name,
                                Some(eng),
                                sr.year,
                                true,
                            )
                            .await
                        {
                            let imdb_str = r.imdb_rating.map(|v| format!("{v:.1}"));
                            sr.omdb_imdb_rating = imdb_str.clone();
                            sr.omdb_rotten_tomatoes_score = r.rotten_tomatoes_score;
                            sr.omdb_metacritic_score = r.metacritic_score;
                            sr.omdb_audience_score = r.audience_score;
                            sr.omdb_last_fetch_at = Some(now);
                            let _ = db_c.update_series_omdb(
                                sr.id,
                                imdb_str.as_deref(),
                                r.rotten_tomatoes_score,
                                r.metacritic_score,
                                r.audience_score,
                            );
                        } else {
                            sr.omdb_last_fetch_at = Some(now);
                            let _ = db_c.update_series_omdb(sr.id, None, None, None, None);
                        }
                    }
                    slide.series = Some(sr);
                }
            }
            (idx, slide)
        });
    }

    while let Some(res) = set.join_next().await {
        if let Ok((idx, updated)) = res {
            if idx < out.len() {
                out[idx] = updated;
            }
        }
    }
    out
}

#[tauri::command]
pub async fn get_tab_data(
    state: State<'_, AppState>,
    tab: String,
    force_refresh: Option<bool>,
) -> Result<TabDataResponse, String> {
    let norm_tab = match tab.trim().to_ascii_uppercase().as_str() {
        "MOVIES" => "MOVIES",
        "SERIES" => "SERIES",
        _ => "HOME",
    }
    .to_string();
    let force = force_refresh.unwrap_or(false);
    let now = now_millis();

    let profile_id = active_profile_id(&state).ok();
    let playlist_id = active_playlist_id(&state)?;

    let cache_key = format!("tab_data_v2_{norm_tab}_{}", profile_id.unwrap_or(0));
    if !force && !state.content_cache.is_session_data_stale(&cache_key, TAB_CACHE_TTL_MS) {
        if let Some(cached_val) = state.content_cache.get_home_session_data(&cache_key) {
            if let Ok(mut cached_resp) = serde_json::from_value::<TabDataResponse>(cached_val) {
                let cw_fresh = if let Some(pid) = profile_id {
                    state
                        .db
                        .get_resumable_watch_progress(pid)
                        .unwrap_or_default()
                } else {
                    Vec::new()
                };
                let cw_sig = |list: &[WatchProgress]| -> Vec<(i64, ContentType, i64, i64, bool)> {
                    list.iter()
                        .map(|w| (w.id, w.content_type, w.content_id, w.position, w.is_completed))
                        .collect()
                };
                let cache_cw_stale = cw_sig(&cw_fresh) != cw_sig(&cached_resp.continue_watching)
                    || (!cw_fresh.is_empty() && cached_resp.continue_watching_items.is_empty());

                if !cache_cw_stale {
                    if norm_tab == "HOME" {
                        let mut matches = state.db.get_serie_a_matches().unwrap_or_default();
                        matches.retain(|m| is_serie_a_in_hero_window(m, now));
                        sort_serie_a_hero_matches(&mut matches);
                        let mut vod_only: Vec<HeroSlideDto> = cached_resp
                            .hero_items
                            .into_iter()
                            .filter(|s| s.kind != "serie_a")
                            .collect();
                        let mut merged: Vec<HeroSlideDto> = matches
                            .into_iter()
                            .map(|m| HeroSlideDto {
                                kind: "serie_a".to_string(),
                                movie: None,
                                series: None,
                                serie_a_match: Some(db_match_to_api(m)),
                                watch_progress: None,
                                resume_season: None,
                                resume_episode: None,
                                is_cw_derived: false,
                            })
                            .collect();
                        merged.append(&mut vod_only);
                        cached_resp.hero_items = merged;
                    }
                    return Ok(cached_resp);
                }
            }
        }
    }

    let raw_continue_watching = if let Some(pid) = profile_id {
        state
            .db
            .get_resumable_watch_progress(pid)
            .map_err(|e| e.to_string())?
    } else {
        Vec::new()
    };

    // Deduplicate per series (keep most recently watched episode)
    let mut seen_cw_series_dedup: HashSet<i64> = HashSet::new();
    let mut continue_watching: Vec<WatchProgress> = Vec::with_capacity(raw_continue_watching.len());
    for wp in raw_continue_watching {
        if wp.content_type == ContentType::Series || wp.content_type == ContentType::Episode {
            let sid = wp.series_id.unwrap_or(wp.content_id);
            if !seen_cw_series_dedup.insert(sid) {
                continue;
            }
        }
        continue_watching.push(wp);
    }

    let all_progress: Vec<WatchProgress> = if let Some(pid) = profile_id {
        state
            .db
            .get_all_watch_progress()
            .unwrap_or_default()
            .into_iter()
            .filter(|w| w.profile_id == pid)
            .collect()
    } else {
        Vec::new()
    };

    let mut watched_movie_ids: Vec<i64> = Vec::new();
    let mut watched_series_set: HashSet<i64> = HashSet::new();
    let mut progress_by_movie: HashMap<i64, WatchProgress> = HashMap::new();
    let mut progress_by_series: HashMap<i64, WatchProgress> = HashMap::new();

    for wp in &all_progress {
        if wp.content_type == ContentType::Movie {
            if wp.is_completed {
                watched_movie_ids.push(wp.content_id);
            }
            progress_by_movie.insert(wp.content_id, wp.clone());
        } else if wp.content_type == ContentType::Series || wp.content_type == ContentType::Episode {
            let sid = wp.series_id.unwrap_or(wp.content_id);
            progress_by_series
                .entry(sid)
                .and_modify(|cur| {
                    if wp.last_watched_at > cur.last_watched_at {
                        *cur = wp.clone();
                    }
                })
                .or_insert_with(|| wp.clone());
        }
    }
    let watched_movie_set: HashSet<i64> = watched_movie_ids.iter().copied().collect();

    let (all_movies, all_series, categories_movies, categories_series) =
        if let Some(pl_id) = playlist_id {
            let movies = state
                .db
                .get_movies_by_playlist(pl_id, false)
                .map_err(|e| e.to_string())?;
            let series = state
                .db
                .get_series_by_playlist(pl_id, false)
                .map_err(|e| e.to_string())?;
            let mut cat_m = state
                .db
                .get_categories_by_type(pl_id, CategoryType::Movie, false)
                .map_err(|e| e.to_string())?;
            cat_m.retain(|c| !content_filters::should_exclude_movie_category(Some(&c.name)));
            let mut cat_s = state
                .db
                .get_categories_by_type(pl_id, CategoryType::Series, false)
                .map_err(|e| e.to_string())?;
            cat_s.retain(|c| !content_filters::should_exclude_series_category(Some(&c.name)));
            (movies, series, cat_m, cat_s)
        } else {
            (Vec::new(), Vec::new(), Vec::new(), Vec::new())
        };

    let movie_map: HashMap<i64, &Movie> = all_movies.iter().map(|m| (m.id, m)).collect();
    let series_map: HashMap<i64, &Series> = all_series.iter().map(|s| (s.id, s)).collect();

    let mut recent_movies_refs: Vec<&Movie> = all_movies
        .iter()
        .filter(|m| {
            has_poster_movie(m)
                && !content_filters::should_exclude_movie_category(m.category.as_deref())
                && !content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
        })
        .collect();
    recent_movies_refs.sort_by(|a, b| {
        b.playlist_order
            .cmp(&a.playlist_order)
            .then_with(|| b.added_at.cmp(&a.added_at))
    });
    let recent_movies: Vec<Movie> = recent_movies_refs
        .into_iter()
        .take(25)
        .cloned()
        .collect();

    let mut recent_series_refs: Vec<&Series> = all_series
        .iter()
        .filter(|s| {
            has_poster_series(s)
                && !content_filters::should_exclude_series_category(s.category.as_deref())
                && !content_filters::is_hidden_series_name(&s.name)
                && !content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
        })
        .collect();
    recent_series_refs.sort_by(|a, b| {
        b.playlist_order
            .cmp(&a.playlist_order)
            .then_with(|| b.added_at.cmp(&a.added_at))
    });
    let recent_series: Vec<Series> = recent_series_refs
        .into_iter()
        .take(25)
        .cloned()
        .collect();

    let selected_genres: Vec<String> = if let Some(pid) = profile_id {
        state
            .db
            .get_profile_by_id(pid)
            .ok()
            .flatten()
            .and_then(|p| p.selected_genres)
            .map(|raw| parse_selected_genres(&raw))
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let mut genre_rows: Vec<GenreCarouselDto> = Vec::new();
    for genre in selected_genres {
        let tokens = genre_match_tokens(&genre);
        if tokens.is_empty() {
            continue;
        }
        let matches_tokens = |a: Option<&str>, b: Option<&str>, c: Option<&str>| -> bool {
            let combined = format!(
                "{} {} {}",
                a.unwrap_or(""),
                b.unwrap_or(""),
                c.unwrap_or("")
            )
            .to_ascii_lowercase();
            tokens.iter().any(|tok| combined.contains(tok))
        };

        let mut g_movies: Vec<Movie> = if norm_tab == "HOME" || norm_tab == "MOVIES" {
            let mut list: Vec<Movie> = all_movies
                .iter()
                .filter(|m| {
                    has_poster_movie(m)
                        && !content_filters::should_exclude_movie_category(m.category.as_deref())
                        && !content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
                        && matches_tokens(
                            m.tmdb_genres.as_deref(),
                            m.xtream_genre.as_deref(),
                            m.category.as_deref(),
                        )
                })
                .cloned()
                .collect();
            sort_movies_recent_playlist_order(&mut list);
            list.truncate(20);
            list
        } else {
            Vec::new()
        };

        let mut g_series: Vec<Series> = if norm_tab == "HOME" || norm_tab == "SERIES" {
            let mut list: Vec<Series> = all_series
                .iter()
                .filter(|s| {
                    has_poster_series(s)
                        && !content_filters::should_exclude_series_category(s.category.as_deref())
                        && !content_filters::is_hidden_series_name(&s.name)
                        && !content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
                        && matches_tokens(
                            s.tmdb_genres.as_deref(),
                            s.xtream_genre.as_deref(),
                            s.category.as_deref(),
                        )
                })
                .cloned()
                .collect();
            sort_series_recent_playlist_order(&mut list);
            list.truncate(20);
            list
        } else {
            Vec::new()
        };

        if !g_movies.is_empty() || !g_series.is_empty() {
            genre_rows.push(GenreCarouselDto {
                genre,
                movies: std::mem::take(&mut g_movies),
                series: std::mem::take(&mut g_series),
            });
        }
    }

    let is_allowed_movie = |m: &Movie| -> bool {
        !content_filters::should_exclude_movie_category(m.category.as_deref())
            && !content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
    };
    let is_allowed_series = |s: &Series| -> bool {
        !content_filters::should_exclude_series_category(s.category.as_deref())
            && !content_filters::is_hidden_series_name(&s.name)
            && !content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
    };

    let mut trending_movies: Vec<Movie> = state
        .db
        .get_trending_movies(40)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_movie)
        .take(20)
        .collect();
    if trending_movies.is_empty() {
        trending_movies = state
            .db
            .get_fully_enriched_movies(40)
            .unwrap_or_default()
            .into_iter()
            .filter(&is_allowed_movie)
            .take(20)
            .collect();
    }
    if trending_movies.is_empty() && norm_tab != "HOME" {
        trending_movies = recent_movies.iter().take(20).cloned().collect();
    }

    let mut trending_series: Vec<Series> = state
        .db
        .get_trending_series(40)
        .unwrap_or_default()
        .into_iter()
        .filter(&is_allowed_series)
        .take(20)
        .collect();
    if trending_series.is_empty() {
        trending_series = state
            .db
            .get_fully_enriched_series(40)
            .unwrap_or_default()
            .into_iter()
            .filter(&is_allowed_series)
            .take(20)
            .collect();
    }
    if trending_series.is_empty() && norm_tab != "HOME" {
        trending_series = recent_series.iter().take(20).cloned().collect();
    }

    let recommended_movies: Vec<Movie> = trending_movies
        .iter()
        .filter(|m| !watched_movie_set.contains(&m.id))
        .take(20)
        .cloned()
        .collect();
    let recommended_series: Vec<Series> = trending_series
        .iter()
        .filter(|s| !watched_series_set.contains(&s.id))
        .take(20)
        .cloned()
        .collect();

    // Costruzione pool Hero VOD secondo le priorita di Android TV
    let mut vod_slides: Vec<HeroSlideDto> = Vec::new();
    let mut seen_vod: HashSet<(&'static str, i64)> = HashSet::new();

    // Priorita 1: Continua a guardare (max 5)
    let mut cw_added = 0usize;
    for wp in &continue_watching {
        if cw_added >= 5 || vod_slides.len() >= MAX_HERO_VOD_SLIDES {
            break;
        }
        if wp.content_type == ContentType::Movie && (norm_tab == "HOME" || norm_tab == "MOVIES") {
            if let Some(&m) = movie_map.get(&wp.content_id) {
                if !should_exclude_from_hero(&m.name, m.category.as_deref())
                    && seen_vod.insert(("movie", m.id))
                {
                    vod_slides.push(HeroSlideDto {
                        kind: "movie".to_string(),
                        movie: Some(m.clone()),
                        series: None,
                        serie_a_match: None,
                        watch_progress: Some(wp.clone()),
                        resume_season: None,
                        resume_episode: None,
                        is_cw_derived: true,
                    });
                    cw_added += 1;
                }
            }
        } else if (wp.content_type == ContentType::Series || wp.content_type == ContentType::Episode)
            && (norm_tab == "HOME" || norm_tab == "SERIES")
        {
            let sid = wp.series_id.unwrap_or(wp.content_id);
            if let Some(&sr) = series_map.get(&sid) {
                if !should_exclude_from_hero(&sr.name, sr.category.as_deref())
                    && seen_vod.insert(("series", sr.id))
                {
                    vod_slides.push(HeroSlideDto {
                        kind: "series".to_string(),
                        movie: None,
                        series: Some(sr.clone()),
                        serie_a_match: None,
                        watch_progress: Some(wp.clone()),
                        resume_season: wp.season,
                        resume_episode: wp.episode,
                        is_cw_derived: true,
                    });
                    cw_added += 1;
                }
            }
        }
    }

    // Priorita 2 (HOME e SERIES): Prossimo episodio (max 5)
    if norm_tab == "HOME" || norm_tab == "SERIES" {
        let mut up_next_candidates: Vec<&WatchProgress> = progress_by_series
            .values()
            .filter(|wp| wp.is_completed)
            .collect();
        up_next_candidates.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at));

        let mut up_added = 0usize;
        for wp in up_next_candidates {
            if up_added >= 5 || vod_slides.len() >= MAX_HERO_VOD_SLIDES {
                break;
            }
            let sid = wp.series_id.unwrap_or(wp.content_id);
            if seen_vod.contains(&("series", sid)) {
                continue;
            }
            if let Some(&sr) = series_map.get(&sid) {
                let eps = state.db.get_episodes_by_series(sid).unwrap_or_default();
                if let Some((next_s, next_e)) =
                    find_next_episode(&eps, wp.season.unwrap_or(1), wp.episode.unwrap_or(1))
                {
                    if !should_exclude_from_hero(&sr.name, sr.category.as_deref())
                        && seen_vod.insert(("series", sid))
                    {
                        vod_slides.push(HeroSlideDto {
                            kind: "series".to_string(),
                            movie: None,
                            series: Some(sr.clone()),
                            serie_a_match: None,
                            watch_progress: None,
                            resume_season: Some(next_s),
                            resume_episode: Some(next_e),
                            is_cw_derived: true,
                        });
                        up_added += 1;
                    }
                } else {
                    watched_series_set.insert(sid);
                }
            }
        }
    }

    // Priorita 3: Trending / Raccomandati fino a 10 slide
    if norm_tab == "MOVIES" {
        for m in trending_movies.iter().chain(recent_movies.iter()) {
            if vod_slides.len() >= MAX_HERO_VOD_SLIDES {
                break;
            }
            if watched_movie_set.contains(&m.id)
                || should_exclude_from_hero(&m.name, m.category.as_deref())
                || !seen_vod.insert(("movie", m.id))
            {
                continue;
            }
            vod_slides.push(HeroSlideDto {
                kind: "movie".to_string(),
                movie: Some(m.clone()),
                series: None,
                serie_a_match: None,
                watch_progress: progress_by_movie.get(&m.id).cloned(),
                resume_season: None,
                resume_episode: None,
                is_cw_derived: false,
            });
        }
    } else if norm_tab == "SERIES" {
        for sr in trending_series.iter().chain(recent_series.iter()) {
            if vod_slides.len() >= MAX_HERO_VOD_SLIDES {
                break;
            }
            if watched_series_set.contains(&sr.id)
                || should_exclude_from_hero(&sr.name, sr.category.as_deref())
                || !seen_vod.insert(("series", sr.id))
            {
                continue;
            }
            vod_slides.push(HeroSlideDto {
                kind: "series".to_string(),
                movie: None,
                series: Some(sr.clone()),
                serie_a_match: None,
                watch_progress: progress_by_series.get(&sr.id).cloned(),
                resume_season: None,
                resume_episode: None,
                is_cw_derived: false,
            });
        }
    } else {
        // HOME: intercala trending/recent Film + Serie
        let max_len = trending_movies.len().max(trending_series.len());
        for i in 0..max_len {
            if vod_slides.len() >= MAX_HERO_VOD_SLIDES {
                break;
            }
            if let Some(m) = trending_movies.get(i) {
                if !watched_movie_set.contains(&m.id)
                    && !should_exclude_from_hero(&m.name, m.category.as_deref())
                    && seen_vod.insert(("movie", m.id))
                {
                    vod_slides.push(HeroSlideDto {
                        kind: "movie".to_string(),
                        movie: Some(m.clone()),
                        series: None,
                        serie_a_match: None,
                        watch_progress: progress_by_movie.get(&m.id).cloned(),
                        resume_season: None,
                        resume_episode: None,
                        is_cw_derived: false,
                    });
                }
            }
            if vod_slides.len() >= MAX_HERO_VOD_SLIDES {
                break;
            }
            if let Some(sr) = trending_series.get(i) {
                if !watched_series_set.contains(&sr.id)
                    && !should_exclude_from_hero(&sr.name, sr.category.as_deref())
                    && seen_vod.insert(("series", sr.id))
                {
                    vod_slides.push(HeroSlideDto {
                        kind: "series".to_string(),
                        movie: None,
                        series: Some(sr.clone()),
                        serie_a_match: None,
                        watch_progress: progress_by_series.get(&sr.id).cloned(),
                        resume_season: None,
                        resume_episode: None,
                        is_cw_derived: false,
                    });
                }
            }
        }
        if vod_slides.len() < MIN_HERO_BEFORE_FALLBACK {
            for g in &genre_rows {
                for m in &g.movies {
                    if vod_slides.len() >= MIN_HERO_BEFORE_FALLBACK {
                        break;
                    }
                    if !watched_movie_set.contains(&m.id)
                        && !should_exclude_from_hero(&m.name, m.category.as_deref())
                        && seen_vod.insert(("movie", m.id))
                    {
                        vod_slides.push(HeroSlideDto {
                            kind: "movie".to_string(),
                            movie: Some(m.clone()),
                            series: None,
                            serie_a_match: None,
                            watch_progress: progress_by_movie.get(&m.id).cloned(),
                            resume_season: None,
                            resume_episode: None,
                            is_cw_derived: false,
                        });
                    }
                }
                if vod_slides.len() >= MIN_HERO_BEFORE_FALLBACK {
                    break;
                }
                for sr in &g.series {
                    if vod_slides.len() >= MIN_HERO_BEFORE_FALLBACK {
                        break;
                    }
                    if !watched_series_set.contains(&sr.id)
                        && !should_exclude_from_hero(&sr.name, sr.category.as_deref())
                        && seen_vod.insert(("series", sr.id))
                    {
                        vod_slides.push(HeroSlideDto {
                            kind: "series".to_string(),
                            movie: None,
                            series: Some(sr.clone()),
                            serie_a_match: None,
                            watch_progress: progress_by_series.get(&sr.id).cloned(),
                            resume_season: None,
                            resume_episode: None,
                            is_cw_derived: false,
                        });
                    }
                }
                if vod_slides.len() >= MIN_HERO_BEFORE_FALLBACK {
                    break;
                }
            }
        }
    }

    // Enrichment inline parallelo delle slide Hero prive di backdrop/logo/ratings
    let mut vod_slides = enrich_hero_slides_inline(&state, vod_slides).await;

    // Su HOME: Serie A in finestra sempre IN TESTA
    let hero_items = if norm_tab == "HOME" {
        let mut matches = state.db.get_serie_a_matches().unwrap_or_default();
        matches.retain(|m| is_serie_a_in_hero_window(m, now));
        sort_serie_a_hero_matches(&mut matches);
        let mut combined: Vec<HeroSlideDto> = matches
            .into_iter()
            .map(|m| HeroSlideDto {
                kind: "serie_a".to_string(),
                movie: None,
                series: None,
                serie_a_match: Some(db_match_to_api(m)),
                watch_progress: None,
                resume_season: None,
                resume_episode: None,
                is_cw_derived: false,
            })
            .collect();
        combined.append(&mut vod_slides);
        combined
    } else {
        vod_slides
    };

    let mut favorite_channels = Vec::new();
    if let Some(pid) = profile_id {
        if let Ok(favs) = state.db.get_favorites_by_profile(pid) {
            for f in favs {
                if f.content_type == ContentType::Channel {
                    if let Ok(Some(ch)) = state.db.get_channel_by_id(f.content_id) {
                        favorite_channels.push(ch);
                    }
                }
            }
        }
    }

    // Costruzione continue_watching_items arricchiti (Film, Serie in corso + Prossimo episodio)
    let mut continue_watching_items: Vec<ContinueWatchingItemDto> = Vec::new();
    let mut cw_series_seen: HashSet<i64> = HashSet::new();
    for wp in &continue_watching {
        if wp.duration <= 0 {
            continue;
        }
        let pct = ((wp.position as f64 / wp.duration as f64) * 100.0)
            .round()
            .clamp(2.0, 99.0) as i32;
        let rem_mins = ((wp.duration - wp.position).max(0) as f64 / 60_000.0).round() as i32;

        if wp.content_type == ContentType::Movie {
            let owned_movie;
            let m_opt = if let Some(&m) = movie_map.get(&wp.content_id) {
                Some(m)
            } else {
                owned_movie = state.db.get_movie_by_id(wp.content_id).ok().flatten();
                owned_movie.as_ref()
            };
            if let Some(m) = m_opt {
                continue_watching_items.push(ContinueWatchingItemDto {
                    watch_progress_id: wp.id,
                    content_type: ContentType::Movie,
                    content_id: m.id,
                    series_id: None,
                    title: m
                        .tmdb_title
                        .clone()
                        .or_else(|| m.clean_name.clone())
                        .unwrap_or_else(|| m.name.clone()),
                    poster_url: tmdb_img_url(m.tmdb_poster_path.as_deref(), "w500")
                        .or_else(|| m.logo_url.clone()),
                    backdrop_url: tmdb_img_url(m.tmdb_backdrop_path.as_deref(), "w780")
                        .or_else(|| m.xtream_backdrop_url.clone()),
                    stream_url: Some(m.stream_url.clone()),
                    tmdb_id: m.tmdb_id,
                    imdb_id: m.tmdb_imdb_id.clone(),
                    position: wp.position,
                    duration: wp.duration,
                    progress_percent: pct,
                    remaining_minutes: rem_mins.max(1),
                    season: None,
                    episode: None,
                    last_watched_at: wp.last_watched_at,
                    is_up_next: false,
                });
            }
        } else if wp.content_type == ContentType::Series || wp.content_type == ContentType::Episode {
            let sid = wp.series_id.unwrap_or(wp.content_id);
            cw_series_seen.insert(sid);
            let owned_series;
            let s_opt = if let Some(&sr) = series_map.get(&sid) {
                Some(sr)
            } else {
                owned_series = state.db.get_series_by_id(sid).ok().flatten();
                owned_series.as_ref()
            };
            if let Some(sr) = s_opt {
                continue_watching_items.push(ContinueWatchingItemDto {
                    watch_progress_id: wp.id,
                    content_type: ContentType::Series,
                    content_id: sid,
                    series_id: Some(sid),
                    title: sr
                        .tmdb_name
                        .clone()
                        .unwrap_or_else(|| sr.name.clone()),
                    poster_url: tmdb_img_url(sr.tmdb_poster_path.as_deref(), "w500")
                        .or_else(|| sr.logo_url.clone()),
                    backdrop_url: tmdb_img_url(sr.tmdb_backdrop_path.as_deref(), "w780")
                        .or_else(|| sr.xtream_backdrop_url.clone()),
                    stream_url: None,
                    tmdb_id: sr.tmdb_id,
                    imdb_id: sr.tmdb_imdb_id.clone(),
                    position: wp.position,
                    duration: wp.duration,
                    progress_percent: pct,
                    remaining_minutes: rem_mins.max(1),
                    season: wp.season,
                    episode: wp.episode,
                    last_watched_at: wp.last_watched_at,
                    is_up_next: false,
                });
            }
        }
    }

    // Aggiungi anche serie con ultimo episodio completato e prossimo episodio disponibile (Up Next)
    let mut up_next_candidates: Vec<&WatchProgress> = progress_by_series
        .values()
        .filter(|wp| wp.is_completed)
        .collect();
    up_next_candidates.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at));
    for wp in up_next_candidates {
        let sid = wp.series_id.unwrap_or(wp.content_id);
        if cw_series_seen.contains(&sid) {
            continue;
        }
        let owned_series;
        let s_opt = if let Some(&sr) = series_map.get(&sid) {
            Some(sr)
        } else {
            owned_series = state.db.get_series_by_id(sid).ok().flatten();
            owned_series.as_ref()
        };
        if let Some(sr) = s_opt {
            let eps = state.db.get_episodes_by_series(sid).unwrap_or_default();
            if let Some((next_s, next_e)) =
                find_next_episode(&eps, wp.season.unwrap_or(1), wp.episode.unwrap_or(1))
            {
                cw_series_seen.insert(sid);
                continue_watching_items.push(ContinueWatchingItemDto {
                    watch_progress_id: -sid,
                    content_type: ContentType::Series,
                    content_id: sid,
                    series_id: Some(sid),
                    title: sr
                        .tmdb_name
                        .clone()
                        .unwrap_or_else(|| sr.name.clone()),
                    poster_url: tmdb_img_url(sr.tmdb_poster_path.as_deref(), "w500")
                        .or_else(|| sr.logo_url.clone()),
                    backdrop_url: tmdb_img_url(sr.tmdb_backdrop_path.as_deref(), "w780")
                        .or_else(|| sr.xtream_backdrop_url.clone()),
                    stream_url: None,
                    tmdb_id: sr.tmdb_id,
                    imdb_id: sr.tmdb_imdb_id.clone(),
                    position: 0,
                    duration: 0,
                    progress_percent: 0,
                    remaining_minutes: 0,
                    season: Some(next_s),
                    episode: Some(next_e),
                    last_watched_at: wp.last_watched_at,
                    is_up_next: true,
                });
            }
        }
    }
    continue_watching_items.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at));

    let watched_series_ids: Vec<i64> = watched_series_set.into_iter().collect();
    let resp = TabDataResponse {
        tab: norm_tab,
        profile_id,
        playlist_id,
        hero_items,
        trending_movies,
        trending_series,
        recommended_movies,
        recommended_series,
        continue_watching,
        continue_watching_items,
        recent_movies,
        recent_series,
        favorite_channels,
        categories_movies,
        categories_series,
        watched_movie_ids,
        watched_series_ids,
        genre_rows,
    };

    if let Ok(val) = serde_json::to_value(&resp) {
        state.content_cache.put_home_session_data(&cache_key, val);
    }

    Ok(resp)
}

fn map_tmdb_genre_id_to_italian(id: &str) -> Option<&'static str> {
    match id.trim() {
        "28" => Some("Azione"),
        "12" => Some("Avventura"),
        "16" => Some("Animazione"),
        "35" => Some("Commedia"),
        "80" => Some("Crime"),
        "99" => Some("Documentario"),
        "18" => Some("Dramma"),
        "10751" => Some("Famiglia"),
        "14" => Some("Fantasy"),
        "36" => Some("Storia"),
        "27" => Some("Horror"),
        "10402" => Some("Musica"),
        "9648" => Some("Mistero"),
        "10749" => Some("Romance"),
        "878" => Some("Fantascienza"),
        "53" => Some("Thriller"),
        "10752" => Some("Guerra"),
        "37" => Some("Western"),
        _ => None,
    }
}

pub fn parse_selected_genres(raw: &str) -> Vec<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    if let Ok(list) = serde_json::from_str::<Vec<String>>(trimmed) {
        return list
            .into_iter()
            .filter_map(|s| {
                let t = s.trim();
                if t.is_empty() {
                    None
                } else if let Some(mapped) = map_tmdb_genre_id_to_italian(t) {
                    Some(mapped.to_string())
                } else {
                    Some(t.to_string())
                }
            })
            .collect();
    }
    trimmed
        .split(',')
        .filter_map(|part| {
            let t = part.trim();
            if t.is_empty() {
                None
            } else if let Some(mapped) = map_tmdb_genre_id_to_italian(t) {
                Some(mapped.to_string())
            } else {
                Some(t.to_string())
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_match(id: i64, utc_ms: i64, status: &str) -> DbSerieAMatch {
        DbSerieAMatch {
            id,
            utc_date_millis: utc_ms,
            status: status.to_string(),
            matchday: Some(15),
            home_name: "Inter".to_string(),
            home_short_name: "Inter".to_string(),
            home_tla: "INT".to_string(),
            home_crest: None,
            away_name: "Milan".to_string(),
            away_short_name: "Milan".to_string(),
            away_tla: "MIL".to_string(),
            away_crest: None,
            home_score: None,
            away_score: None,
            last_updated: 0,
        }
    }

    #[test]
    fn test_serie_a_hero_window_and_sorting() {
        let now = 1_700_000_000_000i64;
        // 20 min nel futuro -> dentro (-30m..+2h)
        let m_soon = dummy_match(1, now + 20 * 60 * 1000, "TIMED");
        // 45 min nel futuro -> fuori
        let m_far = dummy_match(2, now + 45 * 60 * 1000, "TIMED");
        // 60 min fa in corso -> dentro e live
        let m_live = dummy_match(3, now - 60 * 60 * 1000, "IN_PLAY");
        // Posticipata -> esclusa
        let m_postponed = dummy_match(4, now, "POSTPONED");
        // Finita 3h fa -> fuori
        let m_old = dummy_match(5, now - 3 * 60 * 60 * 1000, "FINISHED");

        assert!(is_serie_a_in_hero_window(&m_soon, now));
        assert!(!is_serie_a_in_hero_window(&m_far, now));
        assert!(is_serie_a_in_hero_window(&m_live, now));
        assert!(!is_serie_a_in_hero_window(&m_postponed, now));
        assert!(!is_serie_a_in_hero_window(&m_old, now));

        let mut list = vec![m_soon.clone(), m_live.clone()];
        sort_serie_a_hero_matches(&mut list);
        assert_eq!(list[0].id, 3);
        assert_eq!(list[1].id, 1);
    }

    #[test]
    fn test_genre_tokens_and_playlist_order_sorting() {
        let tokens = genre_match_tokens("Fantascienza");
        assert!(tokens.contains(&"fantascienza".to_string()));
        assert!(tokens.contains(&"sci-fi".to_string()));
        assert_eq!(
            parse_selected_genres("28,12,878"),
            vec!["Azione", "Avventura", "Fantascienza"]
        );
        assert_eq!(
            parse_selected_genres(r#"["Azione","Commedia"]"#),
            vec!["Azione", "Commedia"]
        );
    }

    #[test]
    fn test_db_match_to_api_serialization() {
        let api = db_match_to_api(dummy_match(7, 1_700_000_000_000, "TIMED"));
        let val = serde_json::to_value(&api).expect("serialize");
        assert_eq!(val["home_team"]["tla"], "INT");
        assert_eq!(val["away_team"]["tla"], "MIL");
        assert_eq!(val["home_team"]["short_name"], "Inter");
    }
}
