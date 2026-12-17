use chrono::{Duration, Utc};
use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::ai::{MovieEnding, MovieEndingRequest};
use crate::commands::{
    active_playlist_id, active_profile_id, AppState, HomeData, MovieDetailsResponse,
    OpenSubtitlesStatus, SearchResults, SeriesDetailsResponse, SyncProgressEvent,
};
use crate::db::models::{
    Category, CategoryType, Channel, ContentType, CustomGroup, DownloadedContent, Episode,
    EpgProgram, Favorite, FavoriteCategory, GroupItem, Movie, Playlist,
    SerieAMatch as DbSerieAMatch, Series, TasteStatus, UserTaste, WatchProgress,
};
use crate::db::now_millis;
use crate::enrichment::serie_a::SerieAMatch;
use crate::enrichment::tmdb::TmdbPersonDetails;
use crate::epg::EpgProgramDto;
use crate::iptv::playlist_repo::PlaylistDto;
use crate::iptv::xtream::{XtreamAuthResponse, XtreamClient};
use crate::player::download::DownloadTaskInfo;
use crate::subtitles::SubtitleInfo;

fn emit_sync(app: &AppHandle, playlist_id: i64, name: &str, stage: &str, percent: u8, msg: &str) {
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

// =========================================================================
// Playlist & Sync
// =========================================================================

#[tauri::command]
pub fn get_playlists(state: State<'_, AppState>) -> Result<Vec<Playlist>, String> {
    state.db.get_all_playlists().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn add_m3u_playlist(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    url: String,
) -> Result<Playlist, String> {
    emit_sync(&app, 0, &name, "downloading", 15, "Scaricamento playlist M3U...");
    let id = state
        .playlist_repo
        .add_m3u_playlist(&name, &url)
        .await
        .map_err(|e| e.to_string())?;
    let _ = state.db.rebuild_fts();
    emit_sync(&app, id, &name, "completed", 100, "Playlist M3U importata");
    state
        .db
        .get_playlist_by_id(id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Playlist non trovata".to_string())
}

#[tauri::command]
pub async fn add_xtream_playlist(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    server: String,
    username: String,
    password: String,
) -> Result<Playlist, String> {
    emit_sync(&app, 0, &name, "authenticating", 10, "Autenticazione Xtream...");
    let id = state
        .playlist_repo
        .add_xtream_playlist(&name, &server, &username, &password)
        .await
        .map_err(|e| e.to_string())?;
    let _ = state.db.rebuild_fts();
    emit_sync(&app, id, &name, "completed", 100, "Playlist Xtream importata");
    state
        .db
        .get_playlist_by_id(id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Playlist non trovata".to_string())
}

#[tauri::command]
pub async fn refresh_all_playlists(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<Playlist>, String> {
    let playlists = state.db.get_all_playlists().map_err(|e| e.to_string())?;
    let enabled: Vec<Playlist> = playlists.into_iter().filter(|p| p.is_enabled).collect();
    let total = enabled.len().max(1);
    for (idx, pl) in enabled.iter().enumerate() {
        let pct = (((idx * 100) / total) as u8).clamp(5, 95);
        emit_sync(
            &app,
            pl.id,
            &pl.name,
            "syncing",
            pct,
            &format!("Aggiornamento {}...", pl.name),
        );
        state
            .playlist_repo
            .refresh_playlist(pl.id)
            .await
            .map_err(|e| e.to_string())?;
        emit_sync(&app, pl.id, &pl.name, "completed", 100, "Aggiornata");
    }
    let _ = state.db.rebuild_fts();
    state.db.get_all_playlists().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_playlist(
    app: AppHandle,
    state: State<'_, AppState>,
    playlist: Playlist,
) -> Result<Playlist, String> {
    let dto = PlaylistDto {
        id: playlist.id,
        name: playlist.name.clone(),
        url: playlist.url.clone(),
        playlist_type: playlist.playlist_type.clone(),
        username: playlist.username.clone(),
        password: playlist.password.clone(),
        epg_url: playlist.epg_url.clone(),
        enabled: playlist.is_enabled,
        last_updated: playlist.last_updated,
        channel_count: playlist.channel_count.max(0) as usize,
        movie_count: playlist.movie_count.max(0) as usize,
        series_count: playlist.series_count.max(0) as usize,
    };
    emit_sync(&app, playlist.id, &playlist.name, "updating", 25, "Aggiornamento playlist...");
    let resynced = state
        .playlist_repo
        .update_playlist_and_resync(dto)
        .await
        .map_err(|e| e.to_string())?;
    if resynced {
        let _ = state.db.rebuild_fts();
    }
    emit_sync(&app, playlist.id, &playlist.name, "completed", 100, "Playlist aggiornata");
    state
        .db
        .get_playlist_by_id(playlist.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Playlist non trovata".to_string())
}

#[tauri::command]
pub fn delete_playlist(state: State<'_, AppState>, playlist_id: i64) -> Result<(), String> {
    state
        .playlist_repo
        .delete_playlist(playlist_id)
        .map_err(|e| e.to_string())?;
    let _ = state.db.rebuild_fts();
    Ok(())
}

#[tauri::command]
pub async fn get_xtream_account_info(
    state: State<'_, AppState>,
    playlist_id: i64,
) -> Result<XtreamAuthResponse, String> {
    let pl = state
        .db
        .get_playlist_by_id(playlist_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Playlist non trovata".to_string())?;
    if pl.playlist_type != "xtream" {
        return Err("La playlist selezionata non è di tipo Xtream".to_string());
    }
    let user = pl.username.as_deref().unwrap_or("");
    let pass = pl.password.as_deref().unwrap_or("");
    XtreamClient::new()
        .authenticate(&pl.url, user, pass)
        .await
        .map_err(|e| e.to_string())
}

// =========================================================================
// Home & Catalog
// =========================================================================

#[tauri::command]
pub fn get_home_data(state: State<'_, AppState>) -> Result<HomeData, String> {
    let profile_id = active_profile_id(&state).ok();
    let playlist_id = active_playlist_id(&state)?;

    let continue_watching = if let Some(pid) = profile_id {
        state
            .db
            .get_resumable_watch_progress(pid)
            .map_err(|e| e.to_string())?
    } else {
        Vec::new()
    };

    let (recent_movies, recent_series, categories_movies, categories_series) =
        if let Some(pl_id) = playlist_id {
            let mut movies = state
                .db
                .get_movies_by_playlist(pl_id, false)
                .map_err(|e| e.to_string())?;
            movies.sort_by(|a, b| b.added_at.cmp(&a.added_at));
            movies.truncate(25);

            let mut series = state
                .db
                .get_series_by_playlist(pl_id, false)
                .map_err(|e| e.to_string())?;
            series.sort_by(|a, b| b.added_at.cmp(&a.added_at));
            series.truncate(25);

            let cat_m = state
                .db
                .get_categories_by_type(pl_id, CategoryType::Movie, false)
                .map_err(|e| e.to_string())?;
            let cat_s = state
                .db
                .get_categories_by_type(pl_id, CategoryType::Series, false)
                .map_err(|e| e.to_string())?;
            (movies, series, cat_m, cat_s)
        } else {
            (Vec::new(), Vec::new(), Vec::new(), Vec::new())
        };

    let mut favorite_channels = Vec::new();
    if let Some(pid) = profile_id {
        let favs = state
            .db
            .get_favorites_by_profile(pid)
            .map_err(|e| e.to_string())?;
        for f in favs {
            if f.content_type == ContentType::Channel {
                if let Ok(Some(ch)) = state.db.get_channel_by_id(f.content_id) {
                    favorite_channels.push(ch);
                }
            }
        }
    }

    Ok(HomeData {
        profile_id,
        playlist_id,
        continue_watching,
        recent_movies,
        recent_series,
        favorite_channels,
        categories_movies,
        categories_series,
    })
}

#[tauri::command]
pub fn get_categories(
    state: State<'_, AppState>,
    playlist_id: Option<i64>,
    category_type: CategoryType,
    include_hidden: Option<bool>,
) -> Result<Vec<Category>, String> {
    let pl_id = match playlist_id {
        Some(id) => id,
        None => match active_playlist_id(&state)? {
            Some(id) => id,
            None => return Ok(Vec::new()),
        },
    };
    let mut cats = state
        .db
        .get_categories_by_type(pl_id, category_type, include_hidden.unwrap_or(false))
        .map_err(|e| e.to_string())?;
    cats.retain(|c| {
        if crate::iptv::content_filters::is_adult_content(None, Some(&c.name)) {
            return false;
        }
        match category_type {
            CategoryType::Movie => {
                !crate::iptv::content_filters::should_exclude_movie_category(Some(&c.name))
            }
            CategoryType::Series => {
                !crate::iptv::content_filters::should_exclude_series_category(Some(&c.name))
            }
            CategoryType::LiveTv => true,
        }
    });
    Ok(cats)
}

#[tauri::command]
pub fn get_movies(
    state: State<'_, AppState>,
    playlist_id: Option<i64>,
    category: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<Vec<Movie>, String> {
    let pl_id = match playlist_id {
        Some(id) => id,
        None => match active_playlist_id(&state)? {
            Some(id) => id,
            None => return Ok(Vec::new()),
        },
    };
    let mut all = match category.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(cat) => state
            .db
            .get_movies_by_category(pl_id, cat)
            .map_err(|e| e.to_string())?,
        None => state
            .db
            .get_movies_by_playlist(pl_id, false)
            .map_err(|e| e.to_string())?,
    };
    all.retain(|m| {
        !crate::iptv::content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
            && !crate::iptv::content_filters::should_exclude_movie_category(m.category.as_deref())
    });
    let start = offset.unwrap_or(0);
    let len = limit.unwrap_or(usize::MAX);
    Ok(all.into_iter().skip(start).take(len).collect())
}

#[tauri::command]
pub fn get_series(
    state: State<'_, AppState>,
    playlist_id: Option<i64>,
    category: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<Vec<Series>, String> {
    let pl_id = match playlist_id {
        Some(id) => id,
        None => match active_playlist_id(&state)? {
            Some(id) => id,
            None => return Ok(Vec::new()),
        },
    };
    let mut all = match category.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(cat) => state
            .db
            .get_series_by_category(pl_id, cat)
            .map_err(|e| e.to_string())?,
        None => state
            .db
            .get_series_by_playlist(pl_id, false)
            .map_err(|e| e.to_string())?,
    };
    all.retain(|s| {
        !crate::iptv::content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
            && !crate::iptv::content_filters::should_exclude_series_category(
                s.category.as_deref(),
            )
            && !crate::iptv::content_filters::is_hidden_series_name(&s.name)
    });
    let start = offset.unwrap_or(0);
    let len = limit.unwrap_or(usize::MAX);
    Ok(all.into_iter().skip(start).take(len).collect())
}

#[tauri::command]
pub fn get_channels(
    state: State<'_, AppState>,
    playlist_id: Option<i64>,
    category: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<Vec<Channel>, String> {
    let pl_id = match playlist_id {
        Some(id) => id,
        None => match active_playlist_id(&state)? {
            Some(id) => id,
            None => return Ok(Vec::new()),
        },
    };
    let all = match category.as_deref().filter(|s| !s.trim().is_empty()) {
        Some(cat) => state
            .db
            .get_channels_by_category(pl_id, cat)
            .map_err(|e| e.to_string())?,
        None => state
            .db
            .get_channels_by_playlist(pl_id, false)
            .map_err(|e| e.to_string())?,
    };
    let start = offset.unwrap_or(0);
    let len = limit.unwrap_or(usize::MAX);
    Ok(all.into_iter().skip(start).take(len).collect())
}

const ENRICH_CACHE_TTL_MS: i64 = 7 * 24 * 60 * 60 * 1000;

fn rating_info_from_movie(movie: &Movie) -> Option<crate::enrichment::ratings::RatingInfo> {
    let imdb_rating = movie
        .omdb_imdb_rating
        .as_deref()
        .and_then(|s| s.replace(',', ".").parse::<f32>().ok());
    let info = crate::enrichment::ratings::RatingInfo {
        imdb_rating,
        imdb_votes: None,
        imdb_id: movie.tmdb_imdb_id.clone(),
        rotten_tomatoes_score: movie.omdb_rotten_tomatoes_score,
        audience_score: movie.omdb_audience_score,
        metacritic_score: movie.omdb_metacritic_score,
        rated: None,
        awards: None,
        box_office: None,
    };
    if info.has_ratings() {
        Some(info)
    } else {
        None
    }
}

fn rating_info_from_series(series: &Series) -> Option<crate::enrichment::ratings::RatingInfo> {
    let imdb_rating = series
        .omdb_imdb_rating
        .as_deref()
        .and_then(|s| s.replace(',', ".").parse::<f32>().ok());
    let info = crate::enrichment::ratings::RatingInfo {
        imdb_rating,
        imdb_votes: None,
        imdb_id: series.tmdb_imdb_id.clone(),
        rotten_tomatoes_score: series.omdb_rotten_tomatoes_score,
        audience_score: series.omdb_audience_score,
        metacritic_score: series.omdb_metacritic_score,
        rated: None,
        awards: None,
        box_office: None,
    };
    if info.has_ratings() {
        Some(info)
    } else {
        None
    }
}

fn cached_tmdb_from_movie(movie: &Movie) -> Option<crate::enrichment::tmdb::TmdbMovieDetails> {
    let tid = movie.tmdb_id? as i64;
    let cast: Vec<crate::enrichment::tmdb::TmdbCastMember> = movie
        .tmdb_cast_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let crew: Vec<crate::enrichment::tmdb::TmdbCrewMember> = movie
        .tmdb_crew_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let logo_options: Vec<crate::enrichment::tmdb::TmdbLogoOption> = movie
        .tmdb_logo_options_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let genres: Vec<String> = movie
        .tmdb_genres
        .as_deref()
        .map(|g| {
            g.split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    Some(crate::enrichment::tmdb::TmdbMovieDetails {
        tmdb_id: tid,
        imdb_id: movie.tmdb_imdb_id.clone(),
        title: movie.tmdb_title.clone().unwrap_or_else(|| movie.name.clone()),
        original_title: movie
            .tmdb_original_title
            .clone()
            .unwrap_or_else(|| movie.name.clone()),
        overview: movie.tmdb_overview.clone(),
        runtime: movie.tmdb_runtime,
        poster_path: movie.tmdb_poster_path.clone(),
        backdrop_path: movie.tmdb_backdrop_path.clone(),
        logo_path: movie.tmdb_logo_path.clone(),
        logo_options,
        vote_average: movie.tmdb_vote_average.unwrap_or(0.0),
        release_date: movie.tmdb_release_date.clone(),
        year: movie.year,
        genres,
        cast,
        crew,
        director: movie.tmdb_director.clone(),
        trailer_key: movie.tmdb_trailer_key.clone(),
        certification: movie.tmdb_age_rating.clone(),
    })
}

fn cached_tmdb_from_series(series: &Series) -> Option<crate::enrichment::tmdb::TmdbSeriesDetails> {
    let tid = series.tmdb_id? as i64;
    let cast: Vec<crate::enrichment::tmdb::TmdbCastMember> = series
        .tmdb_cast_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let crew: Vec<crate::enrichment::tmdb::TmdbCrewMember> = series
        .tmdb_crew_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let logo_options: Vec<crate::enrichment::tmdb::TmdbLogoOption> = series
        .tmdb_logo_options_json
        .as_deref()
        .and_then(|j| serde_json::from_str(j).ok())
        .unwrap_or_default();
    let genres: Vec<String> = series
        .tmdb_genres
        .as_deref()
        .map(|g| {
            g.split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    Some(crate::enrichment::tmdb::TmdbSeriesDetails {
        tmdb_id: tid,
        imdb_id: series.tmdb_imdb_id.clone(),
        name: series.tmdb_name.clone().unwrap_or_else(|| series.name.clone()),
        original_name: series
            .tmdb_original_name
            .clone()
            .unwrap_or_else(|| series.name.clone()),
        overview: series.tmdb_overview.clone(),
        first_air_date: series.tmdb_first_air_date.clone(),
        year: series.year,
        poster_path: series.tmdb_poster_path.clone(),
        backdrop_path: series.tmdb_backdrop_path.clone(),
        logo_path: series.tmdb_logo_path.clone(),
        logo_options,
        vote_average: series.tmdb_vote_average.unwrap_or(0.0),
        number_of_seasons: series.tmdb_number_of_seasons.unwrap_or(series.season_count),
        number_of_episodes: series.tmdb_number_of_episodes.unwrap_or(series.episode_count),
        status: series.tmdb_status.clone(),
        genres,
        cast,
        crew,
        trailer_key: series.tmdb_trailer_key.clone(),
        certification: series.tmdb_age_rating.clone(),
        seasons: Vec::new(),
    })
}

#[tauri::command]
pub async fn get_movie_details(
    state: State<'_, AppState>,
    movie_id: i64,
) -> Result<MovieDetailsResponse, String> {
    let mut movie = state
        .db
        .get_movie_by_id(movie_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Film non trovato".to_string())?;
    let providers = state
        .db
        .get_stream_providers_for_movie(movie_id)
        .map_err(|e| e.to_string())?;

    let now = now_millis();
    let tmdb_fresh = movie.tmdb_id.is_some()
        && movie
            .tmdb_last_fetch_at
            .map(|ts| now - ts < ENRICH_CACHE_TTL_MS)
            .unwrap_or(false)
        && movie.tmdb_logo_options_json.is_some()
        && movie.tmdb_age_rating_checked_at.is_some();

    let tmdb_details = if tmdb_fresh {
        cached_tmdb_from_movie(&movie)
    } else {
        let tmdb_client = state.effective_tmdb();
        let mut tmdb_id = movie.tmdb_id.map(|id| id as i64);
        if tmdb_id.is_none() {
            let query = movie.clean_name.as_deref().unwrap_or(&movie.name);
            if let Ok(items) = tmdb_client.search_movie(query, movie.year).await {
                if let Some(first) = items.first() {
                    tmdb_id = Some(first.id);
                }
            }
        }
        let fetched = if let Some(tid) = tmdb_id {
            tmdb_client.get_movie_details(tid, true).await.ok()
        } else {
            None
        };
        if let Some(ref td) = fetched {
            movie.tmdb_id = Some(td.tmdb_id as i32);
            movie.tmdb_imdb_id = td.imdb_id.clone();
            movie.tmdb_title = Some(td.title.clone());
            movie.tmdb_original_title = Some(td.original_title.clone());
            movie.tmdb_overview = td.overview.clone();
            movie.tmdb_poster_path = td.poster_path.clone();
            movie.tmdb_backdrop_path = td.backdrop_path.clone();
            movie.tmdb_logo_path = td.logo_path.clone();
            movie.tmdb_vote_average = Some(td.vote_average);
            movie.tmdb_release_date = td.release_date.clone();
            movie.tmdb_runtime = td.runtime;
            movie.tmdb_director = td.director.clone();
            movie.tmdb_trailer_key = td.trailer_key.clone();
            movie.tmdb_age_rating = td.certification.clone();
            movie.tmdb_age_rating_checked_at = Some(now);
            movie.tmdb_last_fetch_at = Some(now);
            movie.tmdb_genres = Some(td.genres.join(", "));
            let cast_names: Vec<&str> = td.cast.iter().take(8).map(|c| c.name.as_str()).collect();
            if !cast_names.is_empty() {
                movie.tmdb_cast = Some(cast_names.join(", "));
            }
            movie.tmdb_cast_json = serde_json::to_string(&td.cast).ok();
            movie.tmdb_crew_json = serde_json::to_string(&td.crew).ok();
            movie.tmdb_logo_options_json = serde_json::to_string(&td.logo_options).ok();
            let _ = state.db.update_movie_tmdb(&movie);
        }
        fetched
    };

    let omdb_fresh = movie
        .omdb_last_fetch_at
        .map(|ts| now - ts < ENRICH_CACHE_TTL_MS)
        .unwrap_or(false);
    let english_title = movie
        .tmdb_original_title
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| tmdb_details.as_ref().map(|t| t.original_title.as_str()))
        .unwrap_or(movie.clean_name.as_deref().unwrap_or(&movie.name));

    let ratings = if omdb_fresh && movie.omdb_imdb_rating.is_some() {
        let mut cached = rating_info_from_movie(&movie);
        if movie.omdb_audience_score.is_none() || movie.omdb_rotten_tomatoes_score.is_none() {
            if let Some((critics, audience)) = state
                .effective_ratings()
                .fetch_rt_scores(english_title, movie.year, false)
                .await
            {
                let new_rt = movie.omdb_rotten_tomatoes_score.or(critics);
                let new_aud = movie.omdb_audience_score.or(audience);
                if new_rt != movie.omdb_rotten_tomatoes_score || new_aud != movie.omdb_audience_score {
                    movie.omdb_rotten_tomatoes_score = new_rt;
                    movie.omdb_audience_score = new_aud;
                    let _ = state.db.update_movie_omdb(
                        movie.id,
                        movie.omdb_imdb_rating.as_deref(),
                        new_rt,
                        movie.omdb_metacritic_score,
                        new_aud,
                    );
                    cached = rating_info_from_movie(&movie);
                }
            }
        }
        cached
    } else {
        let fetched = state
            .effective_ratings()
            .get_ratings_with_fallbacks(
                movie.tmdb_imdb_id.as_deref(),
                movie.clean_name.as_deref().unwrap_or(&movie.name),
                Some(english_title),
                movie.year,
                false,
            )
            .await;
        if let Some(ref r) = fetched {
            let imdb_str = r.imdb_rating.map(|v| format!("{v:.1}"));
            movie.omdb_imdb_rating = imdb_str.clone();
            movie.omdb_rotten_tomatoes_score = r.rotten_tomatoes_score;
            movie.omdb_metacritic_score = r.metacritic_score;
            movie.omdb_audience_score = r.audience_score;
            movie.omdb_last_fetch_at = Some(now);
            let _ = state.db.update_movie_omdb(
                movie.id,
                imdb_str.as_deref(),
                r.rotten_tomatoes_score,
                r.metacritic_score,
                r.audience_score,
            );
        } else {
            let _ = state.db.update_movie_omdb(movie.id, None, None, None, None);
        }
        fetched
    };

    let pid = active_profile_id(&state).ok();
    let watch_progress = if let Some(p) = pid {
        state
            .db
            .get_watch_progress(p, ContentType::Movie, movie_id)
            .map_err(|e| e.to_string())?
    } else {
        None
    };
    let is_favorite = if let Some(p) = pid {
        state
            .db
            .get_favorite(p, ContentType::Movie, movie_id)
            .map_err(|e| e.to_string())?
            .is_some()
    } else {
        false
    };

    Ok(MovieDetailsResponse {
        movie,
        providers,
        tmdb: tmdb_details,
        ratings,
        watch_progress,
        is_favorite,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeProviderResult {
    pub height: Option<i32>,
    pub category: Option<String>,
}

#[tauri::command]
pub async fn probe_stream_provider_quality(
    state: State<'_, AppState>,
    provider_id: i64,
) -> Result<ProbeProviderResult, String> {
    let Some(provider) = state
        .db
        .get_stream_provider_by_id(provider_id)
        .map_err(|e| e.to_string())?
    else {
        return Ok(ProbeProviderResult {
            height: None,
            category: None,
        });
    };

    let mut height = provider.detected_height.filter(|&h| h > 0);
    let mut category = provider.category.clone();

    // 1. Fast path: Xtream get_vod_info (video height + true category_id)
    if let Some(sid) = provider.xtream_stream_id {
        if let Ok(Some(pl)) = state.db.get_playlist_by_id(provider.playlist_id) {
            if pl.playlist_type.eq_ignore_ascii_case("xtream") {
                if let (Some(u), Some(p)) = (pl.username.as_deref(), pl.password.as_deref()) {
                    if let Ok(Ok(Some(info))) = tokio::time::timeout(
                        std::time::Duration::from_secs(4),
                        state.playlist_repo.xtream.get_vod_info(&pl.url, u, p, sid as i64),
                    )
                    .await
                    {
                        if let Some(cid) = info.category_id.as_deref() {
                            if let Ok(Some(cat_name)) = state
                                .db
                                .get_category_name_by_external_id(provider.playlist_id, "MOVIE", cid)
                            {
                                let _ = state.db.update_stream_provider_category(
                                    provider_id,
                                    &cat_name,
                                    Some(cid),
                                );
                                category = Some(cat_name);
                            }
                        }
                        if height.is_none() {
                            if let Some(h) = crate::player::mpv::normalize_video_resolution_height(
                                info.video_width.unwrap_or(0) as i64,
                                info.video_height.unwrap_or(0) as i64,
                            ) {
                                let _ = state
                                    .db
                                    .update_stream_provider_detected_height(provider_id, h);
                                height = Some(h);
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Fallback: headless libmpv probe on stream URL (demux-w / demux-h)
    if height.is_none() {
        let url = provider.stream_url.clone();
        let probed = tokio::time::timeout(
            std::time::Duration::from_secs(6),
            tokio::task::spawn_blocking(move || {
                crate::player::mpv::MpvEngine::probe_video_height(
                    &url,
                    std::time::Duration::from_millis(4500),
                )
            }),
        )
        .await
        .ok()
        .and_then(|res| res.ok())
        .flatten()
        .filter(|&h| h > 0);

        if let Some(h) = probed {
            let _ = state
                .db
                .update_stream_provider_detected_height(provider_id, h);
            height = Some(h);
        }
    }

    Ok(ProbeProviderResult { height, category })
}

#[tauri::command]
pub async fn get_series_details(
    state: State<'_, AppState>,
    series_id: i64,
) -> Result<SeriesDetailsResponse, String> {
    let mut series = state
        .db
        .get_series_by_id(series_id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Serie non trovata".to_string())?;
    let _ = state
        .playlist_repo
        .load_series_episodes(series_id, false)
        .await;
    let episodes = state
        .db
        .get_episodes_by_series(series_id)
        .map_err(|e| e.to_string())?;

    let now = now_millis();
    let tmdb_fresh = series.tmdb_id.is_some()
        && series
            .tmdb_last_fetch_at
            .map(|ts| now - ts < ENRICH_CACHE_TTL_MS)
            .unwrap_or(false)
        && series.tmdb_logo_options_json.is_some()
        && series.tmdb_age_rating_checked_at.is_some();

    let tmdb_details = if tmdb_fresh {
        cached_tmdb_from_series(&series)
    } else {
        let tmdb_client = state.effective_tmdb();
        let mut tmdb_id = series.tmdb_id.map(|id| id as i64);
        if tmdb_id.is_none() {
            if let Ok(items) = tmdb_client.search_tv(&series.name, series.year).await {
                if let Some(first) = items.first() {
                    tmdb_id = Some(first.id);
                }
            }
        }
        let fetched = if let Some(tid) = tmdb_id {
            tmdb_client.get_series_details(tid, true).await.ok()
        } else {
            None
        };
        if let Some(ref td) = fetched {
            series.tmdb_id = Some(td.tmdb_id as i32);
            series.tmdb_imdb_id = td.imdb_id.clone();
            series.tmdb_name = Some(td.name.clone());
            series.tmdb_original_name = Some(td.original_name.clone());
            series.tmdb_overview = td.overview.clone();
            series.tmdb_first_air_date = td.first_air_date.clone();
            series.tmdb_poster_path = td.poster_path.clone();
            series.tmdb_backdrop_path = td.backdrop_path.clone();
            series.tmdb_logo_path = td.logo_path.clone();
            series.tmdb_vote_average = Some(td.vote_average);
            series.tmdb_number_of_seasons = Some(td.number_of_seasons);
            series.tmdb_number_of_episodes = Some(td.number_of_episodes);
            series.tmdb_status = td.status.clone();
            series.tmdb_trailer_key = td.trailer_key.clone();
            series.tmdb_age_rating = td.certification.clone();
            series.tmdb_age_rating_checked_at = Some(now);
            series.tmdb_last_fetch_at = Some(now);
            series.tmdb_genres = Some(td.genres.join(", "));
            let cast_names: Vec<&str> = td.cast.iter().take(8).map(|c| c.name.as_str()).collect();
            if !cast_names.is_empty() {
                series.tmdb_cast = Some(cast_names.join(", "));
            }
            series.tmdb_cast_json = serde_json::to_string(&td.cast).ok();
            series.tmdb_crew_json = serde_json::to_string(&td.crew).ok();
            series.tmdb_logo_options_json = serde_json::to_string(&td.logo_options).ok();
            let _ = state.db.update_series_tmdb(&series);
        }
        fetched
    };

    let omdb_fresh = series
        .omdb_last_fetch_at
        .map(|ts| now - ts < ENRICH_CACHE_TTL_MS)
        .unwrap_or(false);
    let english_title = series
        .tmdb_original_name
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| tmdb_details.as_ref().map(|t| t.original_name.as_str()))
        .unwrap_or(&series.name);

    let ratings = if omdb_fresh && series.omdb_imdb_rating.is_some() {
        let mut cached = rating_info_from_series(&series);
        if series.omdb_audience_score.is_none() || series.omdb_rotten_tomatoes_score.is_none() {
            if let Some((critics, audience)) = state
                .effective_ratings()
                .fetch_rt_scores(english_title, series.year, true)
                .await
            {
                let new_rt = series.omdb_rotten_tomatoes_score.or(critics);
                let new_aud = series.omdb_audience_score.or(audience);
                if new_rt != series.omdb_rotten_tomatoes_score || new_aud != series.omdb_audience_score {
                    series.omdb_rotten_tomatoes_score = new_rt;
                    series.omdb_audience_score = new_aud;
                    let _ = state.db.update_series_omdb(
                        series.id,
                        series.omdb_imdb_rating.as_deref(),
                        new_rt,
                        series.omdb_metacritic_score,
                        new_aud,
                    );
                    cached = rating_info_from_series(&series);
                }
            }
        }
        cached
    } else {
        let fetched = state
            .effective_ratings()
            .get_ratings_with_fallbacks(
                series.tmdb_imdb_id.as_deref(),
                &series.name,
                Some(english_title),
                series.year,
                true,
            )
            .await;
        if let Some(ref r) = fetched {
            let imdb_str = r.imdb_rating.map(|v| format!("{v:.1}"));
            series.omdb_imdb_rating = imdb_str.clone();
            series.omdb_rotten_tomatoes_score = r.rotten_tomatoes_score;
            series.omdb_metacritic_score = r.metacritic_score;
            series.omdb_audience_score = r.audience_score;
            series.omdb_last_fetch_at = Some(now);
            let _ = state.db.update_series_omdb(
                series.id,
                imdb_str.as_deref(),
                r.rotten_tomatoes_score,
                r.metacritic_score,
                r.audience_score,
            );
        } else {
            let _ = state.db.update_series_omdb(series.id, None, None, None, None);
        }
        fetched
    };

    let is_favorite = if let Ok(p) = active_profile_id(&state) {
        state
            .db
            .get_favorite(p, ContentType::Series, series_id)
            .map_err(|e| e.to_string())?
            .is_some()
    } else {
        false
    };

    Ok(SeriesDetailsResponse {
        series,
        episodes,
        tmdb: tmdb_details,
        ratings,
        is_favorite,
    })
}

#[tauri::command]
pub async fn get_series_episodes(
    state: State<'_, AppState>,
    series_id: i64,
    force_refresh: Option<bool>,
) -> Result<Vec<Episode>, String> {
    let _ = state
        .playlist_repo
        .load_series_episodes(series_id, force_refresh.unwrap_or(false))
        .await;
    state
        .db
        .get_episodes_by_series(series_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_person_details(
    state: State<'_, AppState>,
    person_id: i64,
) -> Result<TmdbPersonDetails, String> {
    state
        .effective_tmdb()
        .get_person_details(person_id)
        .await
        .map_err(|e| e.to_string())
}

fn damerau_levenshtein(a: &str, b: &str) -> usize {
    let sa: Vec<char> = a.chars().collect();
    let sb: Vec<char> = b.chars().collect();
    let la = sa.len();
    let lb = sb.len();
    if la == 0 {
        return lb;
    }
    if lb == 0 {
        return la;
    }
    let mut d = vec![vec![0usize; lb + 1]; la + 1];
    for (i, row) in d.iter_mut().enumerate().take(la + 1) {
        row[0] = i;
    }
    for (j, cell) in d[0].iter_mut().enumerate().take(lb + 1) {
        *cell = j;
    }
    for i in 1..=la {
        for j in 1..=lb {
            let cost = usize::from(sa[i - 1] != sb[j - 1]);
            let mut best = (d[i - 1][j] + 1)
                .min(d[i][j - 1] + 1)
                .min(d[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && sa[i - 1] == sb[j - 2] && sa[i - 2] == sb[j - 1] {
                best = best.min(d[i - 2][j - 2] + 1);
            }
            d[i][j] = best;
        }
    }
    d[la][lb]
}

fn fuzzy_title_score(query_norm: &str, candidate: &str) -> Option<usize> {
    let cand_norm = candidate.to_ascii_lowercase();
    if cand_norm.contains(query_norm) {
        return Some(0);
    }
    let max_dist = if query_norm.chars().count() >= 6 { 2 } else { 1 };
    let full_dist = damerau_levenshtein(query_norm, &cand_norm);
    if full_dist <= max_dist {
        return Some(full_dist);
    }
    let mut best: Option<usize> = None;
    for word in cand_norm.split(|c: char| !c.is_alphanumeric()) {
        if word.len() < 3 {
            continue;
        }
        let d = damerau_levenshtein(query_norm, word);
        if d <= max_dist {
            best = Some(best.map_or(d, |b| b.min(d)));
        }
    }
    best
}

#[tauri::command]
pub fn search_global(
    state: State<'_, AppState>,
    query: String,
    limit_per_type: Option<usize>,
) -> Result<SearchResults, String> {
    let limit = limit_per_type.unwrap_or(20);
    let mut res = state
        .db
        .search_fts(&query, limit)
        .map_err(|e| e.to_string())?;
    res.channels.retain(|c| {
        !crate::iptv::content_filters::is_adult_content(Some(&c.name), c.category.as_deref())
    });
    res.movies.retain(|m| {
        !crate::iptv::content_filters::is_adult_content(Some(&m.name), m.category.as_deref())
            && !crate::iptv::content_filters::should_exclude_movie_category(m.category.as_deref())
    });
    res.series.retain(|s| {
        !crate::iptv::content_filters::is_adult_content(Some(&s.name), s.category.as_deref())
            && !crate::iptv::content_filters::should_exclude_series_category(
                s.category.as_deref(),
            )
            && !crate::iptv::content_filters::is_hidden_series_name(&s.name)
    });

    let query_norm = query.trim().to_ascii_lowercase();
    let total_hits = res.channels.len() + res.movies.len() + res.series.len();
    if query_norm.chars().count() >= 4 && total_hits < 3 {
        if let Ok(Some(pl_id)) = active_playlist_id(&state) {
            if res.movies.is_empty() {
                if let Ok(all_movies) = state.db.get_movies_by_playlist(pl_id, false) {
                    let mut scored: Vec<(usize, Movie)> = all_movies
                        .into_iter()
                        .filter(|m| {
                            !crate::iptv::content_filters::is_adult_content(
                                Some(&m.name),
                                m.category.as_deref(),
                            ) && !crate::iptv::content_filters::should_exclude_movie_category(
                                m.category.as_deref(),
                            )
                        })
                        .filter_map(|m| {
                            let title = m.tmdb_title.as_deref().unwrap_or(&m.name);
                            fuzzy_title_score(&query_norm, title).map(|s| (s, m))
                        })
                        .collect();
                    scored.sort_by_key(|(s, _)| *s);
                    res.movies = scored.into_iter().take(limit).map(|(_, m)| m).collect();
                }
            }
            if res.series.is_empty() {
                if let Ok(all_series) = state.db.get_series_by_playlist(pl_id, false) {
                    let mut scored: Vec<(usize, Series)> = all_series
                        .into_iter()
                        .filter(|s| {
                            !crate::iptv::content_filters::is_adult_content(
                                Some(&s.name),
                                s.category.as_deref(),
                            ) && !crate::iptv::content_filters::should_exclude_series_category(
                                s.category.as_deref(),
                            ) && !crate::iptv::content_filters::is_hidden_series_name(&s.name)
                        })
                        .filter_map(|s| {
                            let title = s.tmdb_name.as_deref().unwrap_or(&s.name);
                            fuzzy_title_score(&query_norm, title).map(|sc| (sc, s))
                        })
                        .collect();
                    scored.sort_by_key(|(sc, _)| *sc);
                    res.series = scored.into_iter().take(limit).map(|(_, s)| s).collect();
                }
            }
            if res.channels.is_empty() {
                if let Ok(all_ch) = state.db.get_channels_by_playlist(pl_id, false) {
                    let mut scored: Vec<(usize, Channel)> = all_ch
                        .into_iter()
                        .filter(|c| {
                            !crate::iptv::content_filters::is_adult_content(
                                Some(&c.name),
                                c.category.as_deref(),
                            )
                        })
                        .filter_map(|c| fuzzy_title_score(&query_norm, &c.name).map(|sc| (sc, c)))
                        .collect();
                    scored.sort_by_key(|(sc, _)| *sc);
                    res.channels = scored.into_iter().take(limit).map(|(_, c)| c).collect();
                }
            }
        }
    }

    Ok(SearchResults {
        channels: res.channels,
        movies: res.movies,
        series: res.series,
    })
}

#[tauri::command]
pub async fn get_serie_a_matches(
    state: State<'_, AppState>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<Vec<SerieAMatch>, String> {
    let today = Utc::now().date_naive();
    let from = date_from.unwrap_or_else(|| (today - Duration::days(3)).format("%Y-%m-%d").to_string());
    let to = date_to.unwrap_or_else(|| (today + Duration::days(10)).format("%Y-%m-%d").to_string());

    match state.serie_a.get_matches(&from, &to).await {
        Ok(matches) => {
            let now = now_millis();
            let db_rows: Vec<DbSerieAMatch> = matches
                .iter()
                .map(|m| DbSerieAMatch {
                    id: m.id,
                    utc_date_millis: m.utc_date_millis,
                    status: m.status.clone(),
                    matchday: m.matchday,
                    home_name: m.home_team.name.clone().unwrap_or_default(),
                    home_short_name: m.home_team.short_name.clone().unwrap_or_default(),
                    home_tla: m.home_team.tla.clone().unwrap_or_default(),
                    home_crest: m.home_team.crest.clone(),
                    away_name: m.away_team.name.clone().unwrap_or_default(),
                    away_short_name: m.away_team.short_name.clone().unwrap_or_default(),
                    away_tla: m.away_team.tla.clone().unwrap_or_default(),
                    away_crest: m.away_team.crest.clone(),
                    home_score: m.home_score,
                    away_score: m.away_score,
                    last_updated: now,
                })
                .collect();
            let _ = state.db.upsert_serie_a_matches_batch(&db_rows);
            Ok(matches)
        }
        Err(err) => {
            let cached = state.db.get_serie_a_matches().map_err(|e| e.to_string())?;
            if cached.is_empty() {
                return Err(err.to_string());
            }
            Ok(cached
                .into_iter()
                .map(|m| SerieAMatch {
                    id: m.id,
                    utc_date: String::new(),
                    utc_date_millis: m.utc_date_millis,
                    status: m.status,
                    matchday: m.matchday,
                    home_team: crate::enrichment::serie_a::SerieATeam {
                        id: None,
                        name: Some(m.home_name),
                        short_name: Some(m.home_short_name),
                        tla: Some(m.home_tla),
                        crest: m.home_crest,
                    },
                    away_team: crate::enrichment::serie_a::SerieATeam {
                        id: None,
                        name: Some(m.away_name),
                        short_name: Some(m.away_short_name),
                        tla: Some(m.away_tla),
                        crest: m.away_crest,
                    },
                    home_score: m.home_score,
                    away_score: m.away_score,
                })
                .collect())
        }
    }
}

// =========================================================================
// User Actions: Favorites, Custom Groups, History, Watch Progress, Tastes
// =========================================================================

#[tauri::command]
pub fn toggle_favorite(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
    title: String,
    poster_url: Option<String>,
    category: Option<String>,
) -> Result<bool, String> {
    let profile_id = active_profile_id(&state)?;
    let existing = state
        .db
        .get_favorite(profile_id, content_type, content_id)
        .map_err(|e| e.to_string())?;
    if existing.is_some() {
        state
            .db
            .remove_favorite(profile_id, content_type, content_id)
            .map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        state
            .db
            .add_favorite(&Favorite {
                id: 0,
                profile_id,
                content_type,
                content_id,
                title,
                poster_url,
                category,
                added_at: now_millis(),
            })
            .map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
pub fn toggle_category_favorite(
    state: State<'_, AppState>,
    category_type: String,
    category_name: String,
) -> Result<bool, String> {
    let profile_id = active_profile_id(&state)?;
    let existing = state
        .db
        .get_favorite_categories(profile_id, Some(&category_type))
        .map_err(|e| e.to_string())?;
    if existing.iter().any(|c| c.category_name == category_name) {
        state
            .db
            .remove_favorite_category(profile_id, &category_type, &category_name)
            .map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        state
            .db
            .add_favorite_category(&FavoriteCategory {
                id: 0,
                profile_id,
                category_type,
                category_name,
                added_at: now_millis(),
            })
            .map_err(|e| e.to_string())?;
        Ok(true)
    }
}

#[tauri::command]
pub fn get_favorite_categories(
    state: State<'_, AppState>,
    category_type: Option<String>,
) -> Result<Vec<FavoriteCategory>, String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .get_favorite_categories(profile_id, category_type.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_favorites(state: State<'_, AppState>) -> Result<Vec<Favorite>, String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .get_favorites_by_profile(profile_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_custom_groups(state: State<'_, AppState>) -> Result<Vec<CustomGroup>, String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .get_custom_groups_by_profile(profile_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_custom_group(
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
    color: Option<String>,
) -> Result<CustomGroup, String> {
    let profile_id = active_profile_id(&state)?;
    let now = now_millis();
    let group = CustomGroup {
        id: 0,
        profile_id,
        name: name.trim().to_string(),
        description,
        cover_url: None,
        color: color.unwrap_or_else(|| "#8B5CF6".to_string()),
        auto_play_next: true,
        loop_playback: false,
        display_order: 0,
        created_at: now,
        updated_at: now,
    };
    let id = state
        .db
        .insert_custom_group(&group)
        .map_err(|e| e.to_string())?;
    Ok(CustomGroup { id, ..group })
}

#[tauri::command]
pub fn rename_custom_group(
    state: State<'_, AppState>,
    group_id: i64,
    name: String,
) -> Result<(), String> {
    let now = now_millis();
    state
        .db
        .with_conn(|conn| {
            conn.execute(
                "UPDATE custom_groups SET name = ?1, updatedAt = ?2 WHERE id = ?3",
                params![name.trim(), now, group_id],
            )?;
            Ok(())
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_custom_group(state: State<'_, AppState>, group_id: i64) -> Result<(), String> {
    state
        .db
        .delete_custom_group(group_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_to_custom_group(
    state: State<'_, AppState>,
    group_id: i64,
    content_type: ContentType,
    content_id: i64,
    title: String,
    subtitle: Option<String>,
    poster_url: Option<String>,
    stream_url: Option<String>,
) -> Result<i64, String> {
    state
        .db
        .upsert_group_item(&GroupItem {
            id: 0,
            group_id,
            content_type,
            content_id,
            display_order: 0,
            title,
            subtitle,
            poster_url,
            stream_url,
            is_watched: false,
            added_at: now_millis(),
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_from_custom_group(
    state: State<'_, AppState>,
    group_id: i64,
    content_type: ContentType,
    content_id: i64,
) -> Result<(), String> {
    state
        .db
        .with_conn(|conn| {
            conn.execute(
                "DELETE FROM group_items WHERE groupId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![group_id, content_type.as_str(), content_id],
            )?;
            Ok(())
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_group_items(state: State<'_, AppState>, group_id: i64) -> Result<Vec<GroupItem>, String> {
    state
        .db
        .get_group_items(group_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_history(state: State<'_, AppState>) -> Result<Vec<WatchProgress>, String> {
    let profile_id = active_profile_id(&state)?;
    let all = state
        .db
        .get_all_watch_progress()
        .map_err(|e| e.to_string())?;
    let mut filtered: Vec<WatchProgress> = all
        .into_iter()
        .filter(|w| w.profile_id == profile_id)
        .collect();
    filtered.sort_by(|a, b| b.last_watched_at.cmp(&a.last_watched_at));
    Ok(filtered)
}

pub(crate) fn invalidate_home_tab_caches(state: &AppState, profile_id: i64) {
    for tab in ["HOME", "MOVIES", "SERIES"] {
        state
            .content_cache
            .remove_home_session_data(&format!("tab_data_v2_{tab}_{profile_id}"));
    }
}

#[tauri::command]
pub fn delete_history_items(state: State<'_, AppState>, ids: Vec<i64>) -> Result<(), String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "DELETE FROM watch_progress WHERE id = ?1 AND profileId = ?2",
            )?;
            for id in ids {
                stmt.execute(params![id, profile_id])?;
            }
            Ok(())
        })
        .map_err(|e| e.to_string())?;
    invalidate_home_tab_caches(&state, profile_id);
    Ok(())
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .with_conn(|conn| {
            conn.execute(
                "DELETE FROM watch_progress WHERE profileId = ?1",
                params![profile_id],
            )?;
            Ok(())
        })
        .map_err(|e| e.to_string())?;
    invalidate_home_tab_caches(&state, profile_id);
    Ok(())
}

#[tauri::command]
pub fn remove_from_continue_watching(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
) -> Result<(), String> {
    let profile_id = active_profile_id(&state)?;
    match content_type {
        ContentType::Movie => {
            state
                .db
                .delete_watch_progress(profile_id, ContentType::Movie, content_id)
                .map_err(|e| e.to_string())?;
        }
        ContentType::Series | ContentType::Episode => {
            state
                .db
                .delete_watch_progress_for_series(profile_id, content_id)
                .map_err(|e| e.to_string())?;
        }
        ContentType::Channel => {
            state
                .db
                .delete_watch_progress(profile_id, ContentType::Channel, content_id)
                .map_err(|e| e.to_string())?;
        }
    }
    invalidate_home_tab_caches(&state, profile_id);
    Ok(())
}

#[tauri::command]
pub fn mark_watched(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
    series_id: Option<i64>,
    season: Option<i32>,
    episode: Option<i32>,
    watched: bool,
) -> Result<(), String> {
    let profile_id = active_profile_id(&state)?;
    let now = now_millis();
    if watched {
        state
            .db
            .upsert_watch_progress(&WatchProgress {
                id: 0,
                profile_id,
                content_type,
                content_id,
                series_id,
                season,
                episode,
                position: 100,
                duration: 100,
                is_completed: true,
                last_watched_at: now,
                created_at: now,
            })
            .map_err(|e| e.to_string())?;
    } else {
        state
            .db
            .delete_watch_progress(profile_id, content_type, content_id)
            .map_err(|e| e.to_string())?;
    }
    invalidate_home_tab_caches(&state, profile_id);
    Ok(())
}

#[tauri::command]
pub fn save_watch_progress(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
    series_id: Option<i64>,
    season: Option<i32>,
    episode: Option<i32>,
    position: i64,
    duration: i64,
) -> Result<WatchProgress, String> {
    let profile_id = active_profile_id(&state)?;
    let now = now_millis();
    let is_completed = WatchProgress::compute_is_completed(position, duration);
    let wp = WatchProgress {
        id: 0,
        profile_id,
        content_type,
        content_id,
        series_id,
        season,
        episode,
        position,
        duration,
        is_completed,
        last_watched_at: now,
        created_at: now,
    };
    let id = state
        .db
        .upsert_watch_progress(&wp)
        .map_err(|e| e.to_string())?;
    if content_type != ContentType::Channel {
        invalidate_home_tab_caches(&state, profile_id);
    }
    Ok(WatchProgress { id, ..wp })
}

#[tauri::command]
pub fn get_watch_progress(
    state: State<'_, AppState>,
    content_type: ContentType,
    content_id: i64,
) -> Result<Option<WatchProgress>, String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .get_watch_progress(profile_id, content_type, content_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_taste_status(
    state: State<'_, AppState>,
    content_type: ContentType,
    tmdb_id: i32,
    title: String,
    poster_path: Option<String>,
    year: Option<i32>,
    status: Option<TasteStatus>,
) -> Result<(), String> {
    let profile_id = active_profile_id(&state)?;
    match status {
        Some(st) => {
            state
                .db
                .insert_user_taste(&UserTaste {
                    id: 0,
                    profile_id,
                    content_type,
                    tmdb_id,
                    title,
                    poster_path,
                    year,
                    status: st,
                    added_at: now_millis(),
                })
                .map_err(|e| e.to_string())?;
        }
        None => {
            state
                .db
                .with_conn(|conn| {
                    conn.execute(
                        "DELETE FROM user_taste WHERE profileId = ?1 AND contentType = ?2 AND tmdbId = ?3",
                        params![profile_id, content_type.as_str(), tmdb_id],
                    )?;
                    Ok(())
                })
                .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_user_tastes(state: State<'_, AppState>) -> Result<Vec<UserTaste>, String> {
    let profile_id = active_profile_id(&state)?;
    state
        .db
        .get_user_taste_by_profile(profile_id)
        .map_err(|e| e.to_string())
}

// =========================================================================
// AI, Subtitles, EPG, Downloads
// =========================================================================

#[tauri::command]
pub async fn get_movie_ending(
    state: State<'_, AppState>,
    title: String,
    original_title: Option<String>,
    year: String,
    director: Option<String>,
) -> Result<MovieEnding, String> {
    let user_key = state.prefs.get_openrouter_api_key();
    let req = MovieEndingRequest {
        title,
        original_title,
        year,
        director,
    };
    state
        .movie_ending
        .get_ending(&req, user_key.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn os_login(
    state: State<'_, AppState>,
    username: String,
    password: String,
) -> Result<OpenSubtitlesStatus, String> {
    let auth = state
        .opensubtitles
        .login(&username, &password)
        .await
        .map_err(|e| e.to_string())?;
    let status = OpenSubtitlesStatus {
        logged_in: true,
        username: Some(auth.username),
        remaining_downloads: auth.remaining_downloads,
        vip: auth.vip,
    };
    let auth_snap = state.opensubtitles.auth_snapshot().await;
    if let Ok(json) = serde_json::to_string(&auth_snap) {
        let _ = state.prefs.set_secret("opensubtitles_auth", Some(&json));
    }
    *state.os_status.write().await = status.clone();
    Ok(status)
}

#[tauri::command]
pub async fn os_logout(state: State<'_, AppState>) -> Result<(), String> {
    state.opensubtitles.logout().await;
    let _ = state.prefs.set_secret("opensubtitles_auth", None);
    *state.os_status.write().await = OpenSubtitlesStatus::default();
    Ok(())
}

#[tauri::command]
pub async fn os_status(state: State<'_, AppState>) -> Result<OpenSubtitlesStatus, String> {
    Ok(state.os_status.read().await.clone())
}

#[tauri::command]
pub async fn os_search_subtitles(
    state: State<'_, AppState>,
    query: Option<String>,
    imdb_id: Option<String>,
    tmdb_id: Option<i64>,
    languages: String,
    media_type: Option<String>,
    season: Option<i32>,
    episode: Option<i32>,
) -> Result<Vec<SubtitleInfo>, String> {
    state
        .opensubtitles
        .search_subtitles(
            query.as_deref(),
            imdb_id.as_deref(),
            tmdb_id,
            &languages,
            media_type.as_deref(),
            season,
            episode,
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn os_download_subtitle(
    state: State<'_, AppState>,
    file_id: i64,
    content_title: String,
) -> Result<String, String> {
    let path = state
        .opensubtitles
        .download_subtitle(file_id, &content_title)
        .await
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn refresh_epg(
    state: State<'_, AppState>,
    playlist_id: Option<i64>,
    force: Option<bool>,
) -> Result<(), String> {
    let force = force.unwrap_or(false);
    let pl_id = match playlist_id {
        Some(id) => Some(id),
        None => active_playlist_id(&state)?,
    };
    if let Some(id) = pl_id {
        if let Some(pl) = state.db.get_playlist_by_id(id).map_err(|e| e.to_string())? {
            if let Some(epg_url) = pl.epg_url.as_deref().filter(|s| !s.trim().is_empty()) {
                state
                    .epg_repo
                    .load_epg_from_url(epg_url, force)
                    .await
                    .map_err(|e| e.to_string())?;
                return Ok(());
            }
            if pl.playlist_type == "xtream" {
                state
                    .epg_repo
                    .load_epg_from_xtream(
                        &pl.url,
                        pl.username.as_deref().unwrap_or(""),
                        pl.password.as_deref().unwrap_or(""),
                        force,
                    )
                    .await
                    .map_err(|e| e.to_string())?;
                return Ok(());
            }
        }
    }
    if let Some(custom_epg) = state.prefs.snapshot().epg_url.filter(|s| !s.trim().is_empty()) {
        state
            .epg_repo
            .load_epg_from_url(&custom_epg, force)
            .await
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_epg_programs(
    state: State<'_, AppState>,
    channel_id: i64,
    from_ms: Option<i64>,
    to_ms: Option<i64>,
) -> Result<Vec<EpgProgram>, String> {
    let now = now_millis();
    let from = from_ms.unwrap_or(now - 2 * 60 * 60 * 1000);
    let to = to_ms.unwrap_or(now + 24 * 60 * 60 * 1000);
    let db_progs = state
        .db
        .get_epg_for_channel_range(channel_id, from, to)
        .map_err(|e| e.to_string())?;
    if !db_progs.is_empty() {
        return Ok(db_progs);
    }

    if let Some(ch) = state.db.get_channel_by_id(channel_id).map_err(|e| e.to_string())? {
        let mut keys = Vec::new();
        if let Some(ref eid) = ch.xtream_epg_channel_id {
            keys.push(eid.clone());
        }
        keys.push(ch.name.clone());
        let dtos: Vec<EpgProgramDto> = state.epg_repo.get_programs_for_channel_with_fallback(&keys);
        let mapped = dtos
            .into_iter()
            .filter(|p| p.end_time > from && p.start_time < to)
            .map(|p| EpgProgram {
                id: 0,
                channel_id,
                epg_channel_id: p.channel_id,
                title: p.title,
                description: p.description,
                start_time: p.start_time,
                end_time: p.end_time,
                category: p.category,
                icon_url: p.icon_url,
                rating: None,
                episode: p.episode,
                has_catchup: ch.has_catchup,
                catchup_url: None,
                added_at: now,
            })
            .collect();
        return Ok(mapped);
    }
    Ok(Vec::new())
}

#[tauri::command]
pub async fn enqueue_download(
    state: State<'_, AppState>,
    id: String,
    title: String,
    url: String,
    content_type: Option<ContentType>,
    content_id: Option<i64>,
    poster_url: Option<String>,
    series_id: Option<i64>,
    series_name: Option<String>,
    season_number: Option<i32>,
    episode_number: Option<i32>,
) -> Result<DownloadTaskInfo, String> {
    let task = state
        .downloads
        .enqueue_download(id.clone(), title.clone(), url.clone())
        .await
        .map_err(|e| e.to_string())?;

    if let (Some(ct), Some(cid)) = (content_type, content_id) {
        let _ = state.db.insert_downloaded_content(&DownloadedContent {
            id: 0,
            content_type: ct,
            content_id: cid,
            title,
            poster_url,
            downloaded_at: now_millis(),
            download_size: 0,
            cache_key: id,
            stream_url: url,
            series_id,
            series_name,
            season_number,
            episode_number,
            download_progress: 0,
            is_complete: false,
        });
    }
    Ok(task)
}

#[tauri::command]
pub async fn get_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadTaskInfo>, String> {
    Ok(state.downloads.list_tasks().await)
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.downloads.cancel_download(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn delete_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.downloads.remove_download(&id).await;
    let _ = state.db.with_conn(|conn| {
        conn.execute("DELETE FROM downloaded_content WHERE cacheKey = ?1", params![id])?;
        Ok(())
    });
    Ok(())
}

// =========================================================================
// Serie A Match Center: Filtered Channels & ESPN Tabellino
// =========================================================================

const SERIE_A_COUNTRY_BLOCKLIST: &[&str] = &[
    "germania", "spagna", "francia", "inghilterra", "england", "portogallo",
    "olanda", "belgio", "turchia", "grecia", "svizzera", "austria",
    "danimarca", "svezia", "norvegia", "finlandia", "polonia", "croazia",
    "serbia", "romania", "bulgaria", "ungheria", "usa", "argentina",
    "brasile", "giappone", "cina", "india", "marocco", "algeria", "tunisia",
    "egitto", "albania", "world", "mundial", "champions", "prime",
];

pub fn is_allowed_serie_a_category(category: &str) -> bool {
    let c = category.to_ascii_lowercase();
    c.contains("dazn") && !SERIE_A_COUNTRY_BLOCKLIST.iter().any(|w| c.contains(w))
}

fn norm_serie_a_token(input: &str) -> String {
    input
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect::<String>()
        .to_ascii_lowercase()
        .trim()
        .to_string()
}

#[tauri::command]
pub fn get_serie_a_match_channels(
    state: State<'_, AppState>,
    home_name: String,
    home_short_name: String,
    away_name: String,
    away_short_name: String,
) -> Result<Vec<Channel>, String> {
    let pl_id = match active_playlist_id(&state)? {
        Some(id) => id,
        None => return Ok(Vec::new()),
    };

    let all = state
        .db
        .get_channels_by_playlist(pl_id, false)
        .map_err(|e| e.to_string())?;

    let mut team_tokens: Vec<String> = Vec::new();
    for raw in [home_name, home_short_name, away_name, away_short_name] {
        let full = norm_serie_a_token(&raw);
        if full.len() >= 3 && !team_tokens.contains(&full) {
            team_tokens.push(full.clone());
        }
        for part in full.split_whitespace() {
            if part.len() >= 3 && !matches!(part, "calcio" | "football" | "club" | "athletic") {
                let s = part.to_string();
                if !team_tokens.contains(&s) {
                    team_tokens.push(s);
                }
            }
        }
    }

    let mut team_matched: Vec<Channel> = Vec::new();
    let mut event_matched: Vec<Channel> = Vec::new();
    let mut seen_ids = std::collections::HashSet::new();

    for ch in all {
        let cat = ch.category.as_deref().unwrap_or("");
        if !is_allowed_serie_a_category(cat) {
            continue;
        }
        let ch_name = norm_serie_a_token(&ch.name);
        if team_tokens.iter().any(|t| ch_name.contains(t)) {
            if seen_ids.insert(ch.id) {
                team_matched.push(ch);
            }
        } else if ch_name.contains("dazn 1")
            || ch_name.contains("dazn 2")
            || ch_name.contains("zona dazn")
            || ch_name.contains("serie a")
        {
            if seen_ids.insert(ch.id) {
                event_matched.push(ch);
            }
        }
    }

    team_matched.extend(event_matched);
    Ok(team_matched)
}

#[tauri::command]
pub async fn get_serie_a_tabellino(
    state: State<'_, AppState>,
    home_short_name: String,
    away_short_name: String,
    utc_date_millis: i64,
) -> Result<Option<crate::enrichment::serie_a::SerieATabellino>, String> {
    let dt = chrono::DateTime::from_timestamp_millis(utc_date_millis)
        .unwrap_or_else(chrono::Utc::now);
    let primary_date = dt.format("%Y%m%d").to_string();
    let prev_date = (dt - Duration::days(1)).format("%Y%m%d").to_string();

    let home_norm = norm_serie_a_token(&home_short_name).replace(' ', "");
    let away_norm = norm_serie_a_token(&away_short_name).replace(' ', "");

    let matches_team = |a: &str, b: &str| -> bool {
        let na = norm_serie_a_token(a).replace(' ', "");
        let nb = norm_serie_a_token(b).replace(' ', "");
        !na.is_empty() && !nb.is_empty() && (na.contains(&nb) || nb.contains(&na))
    };

    for date_str in [primary_date, prev_date] {
        if let Ok(events) = state.serie_a.get_espn_scoreboard(&date_str).await {
            if let Some(ev) = events.into_iter().find(|e| {
                matches_team(&e.home_team, &home_norm) && matches_team(&e.away_team, &away_norm)
            }) {
                let tabellino = state
                    .serie_a
                    .get_espn_tabellino(ev.event_id)
                    .await
                    .map_err(|e| e.to_string())?;
                return Ok(Some(tabellino));
            }
        }
    }

    Ok(None)
}

#[cfg(test)]
mod serie_a_tests {
    use super::{damerau_levenshtein, fuzzy_title_score, is_allowed_serie_a_category};

    #[test]
    fn filters_dazn_italy_categories_correctly() {
        assert!(is_allowed_serie_a_category("IT | DAZN Serie A"));
        assert!(is_allowed_serie_a_category("DAZN ITALIA"));
        assert!(!is_allowed_serie_a_category("DE | DAZN Germania"));
        assert!(!is_allowed_serie_a_category("Sky Sport Calcio"));
        assert!(!is_allowed_serie_a_category("DAZN Champions"));
        assert!(!is_allowed_serie_a_category(""));
    }

    #[test]
    fn fuzzy_search_handles_typos() {
        assert_eq!(damerau_levenshtein("matrix", "matirx"), 1);
        assert_eq!(fuzzy_title_score("matirx", "The Matrix Reloaded"), Some(1));
        assert_eq!(fuzzy_title_score("matrix", "The Matrix"), Some(0));
        assert_eq!(fuzzy_title_score("zzzzzz", "The Matrix"), None);
    }
}
