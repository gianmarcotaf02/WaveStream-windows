use crate::cache::ContentCache;
use crate::iptv::m3u::M3UParser;
use crate::iptv::name_parser::{ContentNameParser, StreamQuality};
use crate::iptv::unification::{MovieSourceInput, MovieUnificationService, UnifiedMovieGroup};
use crate::iptv::xtream::{XtreamCatalog, XtreamClient};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

pub const EPISODES_REFRESH_TTL_MS: i64 = 3 * 60 * 60 * 1000; // 3 hours

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CategoryType {
    LIVE_TV,
    MOVIE,
    SERIES,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaylistDto {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub playlist_type: String, // "m3u" | "xtream"
    pub username: Option<String>,
    pub password: Option<String>,
    pub epg_url: Option<String>,
    pub enabled: bool,
    pub last_updated: i64,
    pub channel_count: usize,
    pub movie_count: usize,
    pub series_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelDto {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: String,
    pub category_id: Option<String>,
    pub xtream_stream_id: Option<i64>,
    pub xtream_epg_channel_id: Option<String>,
    pub has_catchup: bool,
    pub quality: StreamQuality,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SeriesDto {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub clean_name: String,
    pub logo_url: Option<String>,
    pub backdrop_url: Option<String>,
    pub category: String,
    pub category_id: Option<String>,
    pub xtream_series_id: Option<i64>,
    pub rating: Option<String>,
    pub plot: Option<String>,
    pub cast: Option<String>,
    pub director: Option<String>,
    pub genre: Option<String>,
    pub year: Option<i32>,
    pub playlist_order: i32,
    pub tmdb_id: Option<i64>,
    pub episodes_last_fetched_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpisodeDto {
    pub id: i64,
    pub series_id: i64,
    pub name: String,
    pub stream_url: String,
    pub season_number: i32,
    pub episode_number: i32,
    pub xtream_episode_id: Option<i64>,
    pub container_extension: Option<String>,
    pub thumbnail_url: Option<String>,
    pub plot: Option<String>,
    pub duration_secs: Option<i64>,
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategoryDto {
    pub playlist_id: i64,
    pub name: String,
    pub category_type: CategoryType,
    pub external_id: Option<String>,
}

/// Persistence abstraction for `PlaylistRepository` (implemented by `db::Database` in Phase 2A).
pub trait PlaylistStore: Send + Sync {
    fn insert_playlist(&self, playlist: &PlaylistDto) -> anyhow::Result<i64>;
    fn get_playlist_by_id(&self, playlist_id: i64) -> anyhow::Result<Option<PlaylistDto>>;
    fn update_playlist(&self, playlist: &PlaylistDto) -> anyhow::Result<()>;
    fn delete_playlist_all(&self, playlist_id: i64) -> anyhow::Result<()>;
    fn update_playlist_counts(
        &self,
        playlist_id: i64,
        channels: usize,
        movies: usize,
        series: usize,
    ) -> anyhow::Result<()>;
    fn update_playlist_last_updated(&self, playlist_id: i64, ts_ms: i64) -> anyhow::Result<()>;

    fn has_any_content(&self, playlist_id: i64) -> anyhow::Result<bool>;
    fn count_channels(&self, playlist_id: i64) -> anyhow::Result<usize>;
    fn count_movies(&self, playlist_id: i64) -> anyhow::Result<usize>;
    fn count_series(&self, playlist_id: i64) -> anyhow::Result<usize>;

    fn replace_m3u_content(
        &self,
        playlist_id: i64,
        categories: &[CategoryDto],
        channels: &[ChannelDto],
        movie_groups: &[UnifiedMovieGroup],
        series: &[SeriesDto],
    ) -> anyhow::Result<()>;

    fn replace_categories_for_type(
        &self,
        playlist_id: i64,
        category_type: CategoryType,
        categories: &[CategoryDto],
    ) -> anyhow::Result<()>;
    fn sync_xtream_channels(
        &self,
        playlist_id: i64,
        channels: &[ChannelDto],
        preserve_if_empty: bool,
    ) -> anyhow::Result<usize>;
    fn sync_xtream_movies(
        &self,
        playlist_id: i64,
        groups: &[UnifiedMovieGroup],
        preserve_if_empty: bool,
    ) -> anyhow::Result<usize>;
    fn sync_xtream_series(
        &self,
        playlist_id: i64,
        series: &[SeriesDto],
        preserve_if_empty: bool,
    ) -> anyhow::Result<usize>;

    fn refresh_stream_urls_in_place(
        &self,
        playlist_id: i64,
        base_url: &str,
        username: &str,
        password: &str,
    ) -> anyhow::Result<()>;

    fn get_series_by_id(&self, series_id: i64) -> anyhow::Result<Option<SeriesDto>>;
    fn count_episodes_by_series(&self, series_id: i64) -> anyhow::Result<usize>;
    fn get_existing_episode_keys(&self, series_id: i64) -> anyhow::Result<HashSet<(i32, i32)>>;
    fn insert_episodes(&self, episodes: &[EpisodeDto]) -> anyhow::Result<()>;
    fn delete_episodes_by_series(&self, series_id: i64) -> anyhow::Result<()>;
    fn update_series_episodes_meta(
        &self,
        series_id: i64,
        fetched_at_ms: i64,
        plot: Option<&str>,
        cast: Option<&str>,
        director: Option<&str>,
        genre: Option<&str>,
        rating: Option<&str>,
    ) -> anyhow::Result<()>;
}

/// Manages playlist import, refresh (with anti-wipe safety guard), in-place credential updates, and episode loading.
pub struct PlaylistRepository {
    store: Arc<dyn PlaylistStore>,
    pub xtream: XtreamClient,
    m3u_parser: M3UParser,
    name_parser: ContentNameParser,
    unification: MovieUnificationService,
    content_cache: Arc<ContentCache>,
}

impl PlaylistRepository {
    pub fn new(
        store: Arc<dyn PlaylistStore>,
        content_cache: Arc<ContentCache>,
    ) -> Self {
        let name_parser = ContentNameParser::new();
        Self {
            store,
            xtream: XtreamClient::new(),
            m3u_parser: M3UParser::new(name_parser.clone()),
            unification: MovieUnificationService::new(name_parser.clone(), None),
            name_parser,
            content_cache,
        }
    }

    pub async fn add_m3u_playlist(&self, name: &str, url: &str) -> anyhow::Result<i64> {
        let playlist = PlaylistDto {
            id: 0,
            name: name.trim().to_string(),
            url: url.trim().to_string(),
            playlist_type: "m3u".to_string(),
            username: None,
            password: None,
            epg_url: None,
            enabled: true,
            last_updated: now_ms(),
            channel_count: 0,
            movie_count: 0,
            series_count: 0,
        };
        let playlist_id = self.store.insert_playlist(&playlist)?;
        let content = self.xtream.download_text(url).await?;
        self.apply_m3u_content(playlist_id, &content, false)?;
        self.content_cache.clear_home_session_data();
        Ok(playlist_id)
    }

    pub async fn add_xtream_playlist(
        &self,
        name: &str,
        server: &str,
        username: &str,
        password: &str,
    ) -> anyhow::Result<i64> {
        let base_url = XtreamClient::normalize_base_url(server);
        self.xtream
            .authenticate(&base_url, username, password)
            .await?;

        let playlist = PlaylistDto {
            id: 0,
            name: name.trim().to_string(),
            url: base_url.clone(),
            playlist_type: "xtream".to_string(),
            username: Some(username.to_string()),
            password: Some(password.to_string()),
            epg_url: None,
            enabled: true,
            last_updated: now_ms(),
            channel_count: 0,
            movie_count: 0,
            series_count: 0,
        };
        let playlist_id = self.store.insert_playlist(&playlist)?;
        let catalog = self
            .xtream
            .fetch_all_catalog(&base_url, username, password)
            .await?;
        self.apply_xtream_catalog(playlist_id, &base_url, username, password, catalog, false)?;
        self.content_cache.clear_home_session_data();
        Ok(playlist_id)
    }

    pub async fn refresh_playlist(&self, playlist_id: i64) -> anyhow::Result<()> {
        let Some(playlist) = self.store.get_playlist_by_id(playlist_id)? else {
            return Ok(());
        };

        match playlist.playlist_type.as_str() {
            "m3u" => {
                let content = self.xtream.download_text(&playlist.url).await?;
                self.apply_m3u_content(playlist_id, &content, true)?;
            }
            "xtream" => {
                let base_url = XtreamClient::normalize_base_url(&playlist.url);
                let username = playlist.username.as_deref().unwrap_or("");
                let password = playlist.password.as_deref().unwrap_or("");
                let catalog = self
                    .xtream
                    .fetch_all_catalog(&base_url, username, password)
                    .await?;
                self.apply_xtream_catalog(
                    playlist_id,
                    &base_url,
                    username,
                    password,
                    catalog,
                    true,
                )?;
            }
            other => anyhow::bail!("Unsupported playlist type: {}", other),
        }

        self.store
            .update_playlist_last_updated(playlist_id, now_ms())?;
        self.content_cache.clear_home_session_data();
        Ok(())
    }

    /// Updates playlist connection credentials in-place without wiping IDs/watch progress,
    /// then refreshes the catalog if connection details changed.
    pub async fn update_playlist_and_resync(&self, mut updated: PlaylistDto) -> anyhow::Result<bool> {
        let existing = self.store.get_playlist_by_id(updated.id)?;
        if updated.playlist_type == "xtream" {
            updated.url = XtreamClient::normalize_base_url(&updated.url);
        }

        let connection_changed = existing
            .as_ref()
            .map(|e| {
                e.url != updated.url
                    || e.username != updated.username
                    || e.password != updated.password
                    || e.playlist_type != updated.playlist_type
            })
            .unwrap_or(false);

        if connection_changed && updated.playlist_type == "xtream" {
            self.xtream
                .authenticate(
                    &updated.url,
                    updated.username.as_deref().unwrap_or(""),
                    updated.password.as_deref().unwrap_or(""),
                )
                .await?;
        }

        self.store.update_playlist(&updated)?;

        if connection_changed {
            if updated.playlist_type == "xtream" {
                self.store.refresh_stream_urls_in_place(
                    updated.id,
                    &updated.url,
                    updated.username.as_deref().unwrap_or(""),
                    updated.password.as_deref().unwrap_or(""),
                )?;
            }
            self.refresh_playlist(updated.id).await?;
        }

        Ok(connection_changed)
    }

    /// Loads episodes for a series with a 3-hour TTL, merging only new episodes unless `force_refresh` is true.
    pub async fn load_series_episodes(
        &self,
        series_id: i64,
        force_refresh: bool,
    ) -> anyhow::Result<bool> {
        let Some(series) = self.store.get_series_by_id(series_id)? else {
            return Ok(false);
        };
        let existing_count = self.store.count_episodes_by_series(series_id)?;
        let stale = now_ms() - series.episodes_last_fetched_at.unwrap_or(0) > EPISODES_REFRESH_TTL_MS;
        if !force_refresh && existing_count > 0 && !stale {
            return Ok(true);
        }
        self.fetch_series_episodes(&series, existing_count, force_refresh)
            .await
    }

    pub async fn refresh_series_episodes(&self, series_id: i64) -> anyhow::Result<bool> {
        let Some(series) = self.store.get_series_by_id(series_id)? else {
            return Ok(false);
        };
        let existing_count = self.store.count_episodes_by_series(series_id)?;
        self.fetch_series_episodes(&series, existing_count, false)
            .await
    }

    pub fn delete_playlist(&self, playlist_id: i64) -> anyhow::Result<()> {
        self.store.delete_playlist_all(playlist_id)?;
        self.content_cache.clear_home_session_data();
        Ok(())
    }

    async fn fetch_series_episodes(
        &self,
        series: &SeriesDto,
        existing_count: usize,
        replace_all: bool,
    ) -> anyhow::Result<bool> {
        let Some(xtream_series_id) = series.xtream_series_id else {
            return Ok(false);
        };
        let Some(playlist) = self.store.get_playlist_by_id(series.playlist_id)? else {
            return Ok(false);
        };
        if playlist.playlist_type != "xtream" {
            return Ok(false);
        }
        let Some(username) = playlist.username.as_deref() else {
            return Ok(false);
        };
        let Some(password) = playlist.password.as_deref() else {
            return Ok(false);
        };

        let base_url = XtreamClient::normalize_base_url(&playlist.url);
        let Some(info_res) = self
            .xtream
            .get_series_info(&base_url, username, password, xtream_series_id)
            .await?
        else {
            return Ok(false);
        };

        if replace_all && existing_count > 0 {
            self.store.delete_episodes_by_series(series.id)?;
        }

        let mut episode_dtos = Vec::new();
        if let Some(episodes_map) = &info_res.episodes {
            for (season_key, ep_list) in episodes_map {
                let season_num = season_key.parse::<i32>().unwrap_or(1);
                for ep in ep_list {
                    if ep.episode_num <= 0 {
                        continue;
                    }
                    let Ok(ep_id) = ep.id.parse::<i64>() else {
                        continue;
                    };
                    let ext = ep.extension.as_deref().unwrap_or("mp4");
                    let stream_url =
                        format!("{}/series/{}/{}/{}.{}", base_url, username, password, ep_id, ext);
                    episode_dtos.push(EpisodeDto {
                        id: 0,
                        series_id: series.id,
                        name: ep
                            .title
                            .clone()
                            .unwrap_or_else(|| format!("Episode {}", ep.episode_num)),
                        stream_url,
                        season_number: season_num,
                        episode_number: ep.episode_num,
                        xtream_episode_id: Some(ep_id),
                        container_extension: Some(ext.to_string()),
                        thumbnail_url: ep.info.as_ref().and_then(|i| i.image.clone()),
                        plot: ep.info.as_ref().and_then(|i| i.plot.clone()),
                        duration_secs: ep.info.as_ref().and_then(|i| i.duration_secs),
                        added_at: ep.added.map(|s| s * 1000).unwrap_or_else(now_ms),
                    });
                }
            }
        }

        let to_insert: Vec<EpisodeDto> = if replace_all || existing_count == 0 {
            episode_dtos
        } else {
            let existing_keys = self.store.get_existing_episode_keys(series.id)?;
            episode_dtos
                .into_iter()
                .filter(|e| !existing_keys.contains(&(e.season_number, e.episode_number)))
                .collect()
        };

        if !to_insert.is_empty() {
            self.store.insert_episodes(&to_insert)?;
        }

        let info = info_res.info.as_ref();
        self.store.update_series_episodes_meta(
            series.id,
            now_ms(),
            info.and_then(|i| i.plot.as_deref()),
            info.and_then(|i| i.cast.as_deref()),
            info.and_then(|i| i.director.as_deref()),
            info.and_then(|i| i.genre.as_deref()),
            info.and_then(|i| i.rating.as_deref()),
        )?;

        Ok(true)
    }

    fn apply_m3u_content(
        &self,
        playlist_id: i64,
        content: &str,
        safety_guard: bool,
    ) -> anyhow::Result<()> {
        let parsed = self.m3u_parser.parse_content(content, playlist_id);

        if safety_guard
            && parsed.channels.is_empty()
            && parsed.movies.is_empty()
            && parsed.series.is_empty()
            && self.store.has_any_content(playlist_id)?
        {
            anyhow::bail!("M3U vuota o non valida: refresh annullato per non perdere i contenuti");
        }

        let mut categories = Vec::new();
        for (kind, names) in &parsed.categories {
            let ctype = match kind.as_str() {
                "channels" => CategoryType::LIVE_TV,
                "movies" => CategoryType::MOVIE,
                "series" => CategoryType::SERIES,
                _ => continue,
            };
            for name in names {
                categories.push(CategoryDto {
                    playlist_id,
                    name: name.clone(),
                    category_type: ctype,
                    external_id: None,
                });
            }
        }

        let channels: Vec<ChannelDto> = parsed
            .channels
            .into_iter()
            .map(|c| ChannelDto {
                id: 0,
                playlist_id,
                name: c.name,
                stream_url: c.stream_url,
                logo_url: c.logo_url,
                category: c.category,
                category_id: None,
                xtream_stream_id: None,
                xtream_epg_channel_id: c.epg_id,
                has_catchup: false,
                quality: c.quality,
            })
            .collect();

        let movie_inputs: Vec<MovieSourceInput> = parsed
            .movies
            .into_iter()
            .map(|m| MovieSourceInput {
                raw_name: m.original_name,
                stream_url: m.stream_url,
                poster: m.logo_url,
                backdrop: None,
                category: Some(m.category),
                category_id: None,
                xtream_stream_id: None,
                container_extension: None,
                rating: None,
                year: m.year,
                playlist_order: m.playlist_order,
                provider_name: None,
            })
            .collect();
        let movie_groups = self.unification.group_movies(playlist_id, movie_inputs);

        let series: Vec<SeriesDto> = parsed
            .series
            .into_iter()
            .map(|s| SeriesDto {
                id: 0,
                playlist_id,
                name: s.original_name,
                clean_name: s.clean_name,
                logo_url: s.logo_url,
                backdrop_url: None,
                category: s.category,
                category_id: None,
                xtream_series_id: None,
                rating: None,
                plot: None,
                cast: None,
                director: None,
                genre: None,
                year: None,
                playlist_order: s.playlist_order,
                tmdb_id: None,
                episodes_last_fetched_at: None,
            })
            .collect();

        let ch_count = channels.len();
        let mv_count = movie_groups.len();
        let sr_count = series.len();

        self.store.replace_m3u_content(
            playlist_id,
            &categories,
            &channels,
            &movie_groups,
            &series,
        )?;
        self.store
            .update_playlist_counts(playlist_id, ch_count, mv_count, sr_count)?;
        Ok(())
    }

    fn apply_xtream_catalog(
        &self,
        playlist_id: i64,
        base_url: &str,
        username: &str,
        password: &str,
        catalog: XtreamCatalog,
        safety_guard: bool,
    ) -> anyhow::Result<()> {
        if safety_guard
            && catalog.live_streams.is_empty()
            && catalog.vod_streams.is_empty()
            && catalog.series_list.is_empty()
            && self.store.has_any_content(playlist_id)?
        {
            anyhow::bail!("API Xtream ha risposto vuota: refresh annullato per non perdere i contenuti");
        }

        // Live TV
        let live_cat_map: HashMap<String, String> = catalog
            .live_categories
            .iter()
            .map(|c| (c.id.clone(), c.name.clone()))
            .collect();
        let live_cats: Vec<CategoryDto> = catalog
            .live_categories
            .into_iter()
            .map(|c| CategoryDto {
                playlist_id,
                name: c.name,
                category_type: CategoryType::LIVE_TV,
                external_id: Some(c.id),
            })
            .collect();
        self.store
            .replace_categories_for_type(playlist_id, CategoryType::LIVE_TV, &live_cats)?;

        let channels: Vec<ChannelDto> = catalog
            .live_streams
            .into_iter()
            .map(|s| {
                let category = s
                    .category_id
                    .as_ref()
                    .and_then(|id| live_cat_map.get(id))
                    .cloned()
                    .unwrap_or_else(|| "Uncategorized".to_string());
                let quality = self.name_parser.detect_quality(&s.name);
                ChannelDto {
                    id: 0,
                    playlist_id,
                    name: s.name,
                    stream_url: format!("{}/live/{}/{}/{}.ts", base_url, username, password, s.id),
                    logo_url: s.logo,
                    category,
                    category_id: s.category_id,
                    xtream_stream_id: Some(s.id),
                    xtream_epg_channel_id: s.epg_id,
                    has_catchup: s.has_archive > 0,
                    quality,
                }
            })
            .collect();
        let preserve_channels = safety_guard && channels.is_empty();
        let ch_count = self
            .store
            .sync_xtream_channels(playlist_id, &channels, preserve_channels)?;

        // VOD / Movies
        let vod_cat_map: HashMap<String, String> = catalog
            .vod_categories
            .iter()
            .map(|c| {
                (
                    c.id.clone(),
                    self.name_parser.normalize_movie_category(Some(&c.name)),
                )
            })
            .collect();
        let vod_cats: Vec<CategoryDto> = catalog
            .vod_categories
            .into_iter()
            .map(|c| CategoryDto {
                playlist_id,
                name: self.name_parser.normalize_movie_category(Some(&c.name)),
                category_type: CategoryType::MOVIE,
                external_id: Some(c.id),
            })
            .collect();
        self.store
            .replace_categories_for_type(playlist_id, CategoryType::MOVIE, &vod_cats)?;

        let preserve_movies = safety_guard && catalog.vod_streams.is_empty();
        let movie_inputs: Vec<MovieSourceInput> = catalog
            .vod_streams
            .into_iter()
            .enumerate()
            .map(|(idx, v)| {
                let ext = v.extension.as_deref().unwrap_or("mp4");
                let category = v
                    .category_id
                    .as_ref()
                    .and_then(|id| vod_cat_map.get(id))
                    .cloned()
                    .unwrap_or_else(|| "Uncategorized".to_string());
                let year = v
                    .year
                    .as_deref()
                    .and_then(|y| y.parse::<i32>().ok())
                    .or_else(|| self.name_parser.extract_release_year(&v.name));
                MovieSourceInput {
                    raw_name: v.name.clone(),
                    stream_url: format!(
                        "{}/movie/{}/{}/{}.{}",
                        base_url, username, password, v.id, ext
                    ),
                    poster: v.poster,
                    backdrop: v.backdrop,
                    category: Some(category),
                    category_id: v.category_id,
                    xtream_stream_id: Some(v.id),
                    container_extension: v.extension,
                    rating: v.rating,
                    year,
                    playlist_order: v.added.unwrap_or(idx as i64) as i32,
                    provider_name: None,
                }
            })
            .collect();
        let movie_groups = self.unification.group_movies(playlist_id, movie_inputs);
        let mv_count =
            self.store
                .sync_xtream_movies(playlist_id, &movie_groups, preserve_movies)?;

        // Series
        let series_cat_map: HashMap<String, String> = catalog
            .series_categories
            .iter()
            .map(|c| {
                (
                    c.id.clone(),
                    self.name_parser.normalize_series_category(Some(&c.name)),
                )
            })
            .collect();
        let series_cats: Vec<CategoryDto> = catalog
            .series_categories
            .into_iter()
            .map(|c| CategoryDto {
                playlist_id,
                name: self.name_parser.normalize_series_category(Some(&c.name)),
                category_type: CategoryType::SERIES,
                external_id: Some(c.id),
            })
            .collect();
        self.store
            .replace_categories_for_type(playlist_id, CategoryType::SERIES, &series_cats)?;

        let series_dtos: Vec<SeriesDto> = catalog
            .series_list
            .into_iter()
            .filter(|s| {
                !s.name.eq_ignore_ascii_case("Test Serie")
                    && !s.name.eq_ignore_ascii_case("Test Series")
            })
            .enumerate()
            .map(|(idx, s)| {
                let category = s
                    .category_id
                    .as_ref()
                    .and_then(|id| series_cat_map.get(id))
                    .cloned()
                    .unwrap_or_else(|| "Uncategorized".to_string());
                let clean_name = self.name_parser.clean_title(&s.name);
                let year = self.name_parser.extract_release_year(&s.name);
                SeriesDto {
                    id: 0,
                    playlist_id,
                    name: s.name,
                    clean_name,
                    logo_url: s.poster,
                    backdrop_url: s.backdrop,
                    category,
                    category_id: s.category_id,
                    xtream_series_id: Some(s.id),
                    rating: s.rating,
                    plot: s.plot,
                    cast: s.cast,
                    director: s.director,
                    genre: s.genre,
                    year,
                    playlist_order: s.added.unwrap_or(idx as i64) as i32,
                    tmdb_id: s.tmdb_id,
                    episodes_last_fetched_at: None,
                }
            })
            .collect();
        let preserve_series = safety_guard && series_dtos.is_empty();
        let sr_count =
            self.store
                .sync_xtream_series(playlist_id, &series_dtos, preserve_series)?;

        self.store
            .update_playlist_counts(playlist_id, ch_count, mv_count, sr_count)?;
        Ok(())
    }
}
