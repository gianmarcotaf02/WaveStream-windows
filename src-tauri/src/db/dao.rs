use rusqlite::{params, OptionalExtension, Result, Row};

use super::models::*;
use super::{now_millis, Database};

const CHANNEL_COLS: &str = "id, playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt";

const MOVIE_COLS: &str = "id, playlistId, name, cleanName, groupKey, streamCount, streamUrl, logoUrl, category, categoryId, trendingCategory, xtreamStreamId, xtreamPlot, xtreamBackdropUrl, xtreamCast, xtreamDirector, xtreamGenre, xtreamRating, xtreamYoutubeTrailer, containerExtension, tmdbId, tmdbPosterPath, tmdbBackdropPath, tmdbTitle, tmdbOriginalTitle, tmdbOverview, tmdbReleaseDate, tmdbVoteAverage, tmdbVoteCount, tmdbPopularity, tmdbGenres, tmdbRuntime, tmdbCast, tmdbDirector, tmdbCastJson, tmdbCrewJson, tmdbImdbId, tmdbTrailerKey, tmdbAgeRating, tmdbAgeRatingCheckedAt, tmdbLogoPath, tmdbLogoOptionsJson, duration, videoCodec, audioCodec, resolution, year, isHidden, addedAt, tmdbLastFetchAt, playlistOrder, omdbImdbRating, omdbRottenTomatoesScore, omdbMetacriticScore, omdbAudienceScore, omdbLastFetchAt";

const SERIES_COLS: &str = "id, playlistId, name, logoUrl, category, categoryId, trendingCategory, xtreamSeriesId, xtreamPlot, xtreamBackdropUrl, xtreamCast, xtreamDirector, xtreamGenre, xtreamRating, tmdbId, tmdbImdbId, tmdbPosterPath, tmdbBackdropPath, tmdbName, tmdbOriginalName, tmdbOverview, tmdbFirstAirDate, tmdbVoteAverage, tmdbVoteCount, tmdbPopularity, tmdbGenres, tmdbNumberOfSeasons, tmdbNumberOfEpisodes, tmdbCast, tmdbCastJson, tmdbCrewJson, tmdbStatus, tmdbTrailerKey, tmdbAgeRating, tmdbAgeRatingCheckedAt, tmdbLogoPath, tmdbLogoOptionsJson, seasonCount, episodeCount, isHidden, addedAt, tmdbLastFetchAt, playlistOrder, year, latestEpisodeAddedAt, latestEpisodeSeason, latestEpisodeNumber, episodesLastFetchedAt, omdbImdbRating, omdbRottenTomatoesScore, omdbMetacriticScore, omdbAudienceScore, omdbLastFetchAt";

fn row_to_profile(row: &Row) -> Result<Profile> {
    Ok(Profile {
        id: row.get(0)?,
        name: row.get(1)?,
        avatar_index: row.get(2)?,
        avatar_color: row.get(3)?,
        playlist_id: row.get(4)?,
        is_default: row.get::<_, i64>(5)? != 0,
        is_last_used: row.get::<_, i64>(6)? != 0,
        selected_genres: row.get(7)?,
        created_at: row.get(8)?,
        last_used_at: row.get(9)?,
    })
}

fn row_to_playlist(row: &Row) -> Result<Playlist> {
    Ok(Playlist {
        id: row.get(0)?,
        name: row.get(1)?,
        playlist_type: row.get(2)?,
        url: row.get(3)?,
        username: row.get(4)?,
        password: row.get(5)?,
        epg_url: row.get(6)?,
        is_enabled: row.get::<_, i64>(7)? != 0,
        last_updated: row.get(8)?,
        channel_count: row.get(9)?,
        movie_count: row.get(10)?,
        series_count: row.get(11)?,
        created_at: row.get(12)?,
    })
}

fn row_to_category(row: &Row) -> Result<Category> {
    let cat_type: String = row.get(3)?;
    Ok(Category {
        id: row.get(0)?,
        playlist_id: row.get(1)?,
        name: row.get(2)?,
        category_type: CategoryType::from_str_lossy(&cat_type),
        external_id: row.get(4)?,
        display_order: row.get(5)?,
        is_hidden: row.get::<_, i64>(6)? != 0,
        is_expanded: row.get::<_, i64>(7)? != 0,
        icon_url: row.get(8)?,
        item_count: row.get(9)?,
    })
}

fn row_to_channel(row: &Row) -> Result<Channel> {
    let stream_type: String = row.get(9)?;
    Ok(Channel {
        id: row.get(0)?,
        playlist_id: row.get(1)?,
        name: row.get(2)?,
        stream_url: row.get(3)?,
        logo_url: row.get(4)?,
        category: row.get(5)?,
        category_id: row.get(6)?,
        xtream_stream_id: row.get(7)?,
        xtream_epg_channel_id: row.get(8)?,
        stream_type: StreamType::from_str_lossy(&stream_type),
        container_extension: row.get(10)?,
        has_catchup: row.get::<_, i64>(11)? != 0,
        catchup_days: row.get(12)?,
        catchup_source: row.get(13)?,
        display_order: row.get(14)?,
        is_hidden: row.get::<_, i64>(15)? != 0,
        added_at: row.get(16)?,
    })
}

fn row_to_movie(row: &Row) -> Result<Movie> {
    Ok(Movie {
        id: row.get(0)?,
        playlist_id: row.get(1)?,
        name: row.get(2)?,
        clean_name: row.get(3)?,
        group_key: row.get(4)?,
        stream_count: row.get(5)?,
        stream_url: row.get(6)?,
        logo_url: row.get(7)?,
        category: row.get(8)?,
        category_id: row.get(9)?,
        trending_category: row.get(10)?,
        xtream_stream_id: row.get(11)?,
        xtream_plot: row.get(12)?,
        xtream_backdrop_url: row.get(13)?,
        xtream_cast: row.get(14)?,
        xtream_director: row.get(15)?,
        xtream_genre: row.get(16)?,
        xtream_rating: row.get(17)?,
        xtream_youtube_trailer: row.get(18)?,
        container_extension: row.get(19)?,
        tmdb_id: row.get(20)?,
        tmdb_poster_path: row.get(21)?,
        tmdb_backdrop_path: row.get(22)?,
        tmdb_title: row.get(23)?,
        tmdb_original_title: row.get(24)?,
        tmdb_overview: row.get(25)?,
        tmdb_release_date: row.get(26)?,
        tmdb_vote_average: row.get::<_, Option<f64>>(27)?.map(|v| v as f32),
        tmdb_vote_count: row.get(28)?,
        tmdb_popularity: row.get::<_, Option<f64>>(29)?.map(|v| v as f32),
        tmdb_genres: row.get(30)?,
        tmdb_runtime: row.get(31)?,
        tmdb_cast: row.get(32)?,
        tmdb_director: row.get(33)?,
        tmdb_cast_json: row.get(34)?,
        tmdb_crew_json: row.get(35)?,
        tmdb_imdb_id: row.get(36)?,
        tmdb_trailer_key: row.get(37)?,
        tmdb_age_rating: row.get(38)?,
        tmdb_age_rating_checked_at: row.get(39)?,
        tmdb_logo_path: row.get(40)?,
        tmdb_logo_options_json: row.get(41)?,
        duration: row.get(42)?,
        video_codec: row.get(43)?,
        audio_codec: row.get(44)?,
        resolution: row.get(45)?,
        year: row.get(46)?,
        is_hidden: row.get::<_, i64>(47)? != 0,
        added_at: row.get(48)?,
        tmdb_last_fetch_at: row.get(49)?,
        playlist_order: row.get(50)?,
        omdb_imdb_rating: row.get(51)?,
        omdb_rotten_tomatoes_score: row.get(52)?,
        omdb_metacritic_score: row.get(53)?,
        omdb_audience_score: row.get(54)?,
        omdb_last_fetch_at: row.get(55)?,
    })
}

fn row_to_series(row: &Row) -> Result<Series> {
    Ok(Series {
        id: row.get(0)?,
        playlist_id: row.get(1)?,
        name: row.get(2)?,
        logo_url: row.get(3)?,
        category: row.get(4)?,
        category_id: row.get(5)?,
        trending_category: row.get(6)?,
        xtream_series_id: row.get(7)?,
        xtream_plot: row.get(8)?,
        xtream_backdrop_url: row.get(9)?,
        xtream_cast: row.get(10)?,
        xtream_director: row.get(11)?,
        xtream_genre: row.get(12)?,
        xtream_rating: row.get(13)?,
        tmdb_id: row.get(14)?,
        tmdb_imdb_id: row.get(15)?,
        tmdb_poster_path: row.get(16)?,
        tmdb_backdrop_path: row.get(17)?,
        tmdb_name: row.get(18)?,
        tmdb_original_name: row.get(19)?,
        tmdb_overview: row.get(20)?,
        tmdb_first_air_date: row.get(21)?,
        tmdb_vote_average: row.get::<_, Option<f64>>(22)?.map(|v| v as f32),
        tmdb_vote_count: row.get(23)?,
        tmdb_popularity: row.get::<_, Option<f64>>(24)?.map(|v| v as f32),
        tmdb_genres: row.get(25)?,
        tmdb_number_of_seasons: row.get(26)?,
        tmdb_number_of_episodes: row.get(27)?,
        tmdb_cast: row.get(28)?,
        tmdb_cast_json: row.get(29)?,
        tmdb_crew_json: row.get(30)?,
        tmdb_status: row.get(31)?,
        tmdb_trailer_key: row.get(32)?,
        tmdb_age_rating: row.get(33)?,
        tmdb_age_rating_checked_at: row.get(34)?,
        tmdb_logo_path: row.get(35)?,
        tmdb_logo_options_json: row.get(36)?,
        season_count: row.get(37)?,
        episode_count: row.get(38)?,
        is_hidden: row.get::<_, i64>(39)? != 0,
        added_at: row.get(40)?,
        tmdb_last_fetch_at: row.get(41)?,
        playlist_order: row.get(42)?,
        year: row.get(43)?,
        latest_episode_added_at: row.get(44)?,
        latest_episode_season: row.get(45)?,
        latest_episode_number: row.get(46)?,
        episodes_last_fetched_at: row.get(47)?,
        omdb_imdb_rating: row.get(48)?,
        omdb_rotten_tomatoes_score: row.get(49)?,
        omdb_metacritic_score: row.get(50)?,
        omdb_audience_score: row.get(51)?,
        omdb_last_fetch_at: row.get(52)?,
    })
}

fn row_to_episode(row: &Row) -> Result<Episode> {
    Ok(Episode {
        id: row.get(0)?,
        series_id: row.get(1)?,
        name: row.get(2)?,
        stream_url: row.get(3)?,
        season_number: row.get(4)?,
        episode_number: row.get(5)?,
        xtream_episode_id: row.get(6)?,
        plot: row.get(7)?,
        thumbnail_url: row.get(8)?,
        container_extension: row.get(9)?,
        tmdb_episode_id: row.get(10)?,
        tmdb_name: row.get(11)?,
        tmdb_overview: row.get(12)?,
        tmdb_still_path: row.get(13)?,
        tmdb_air_date: row.get(14)?,
        tmdb_vote_average: row.get::<_, Option<f64>>(15)?.map(|v| v as f32),
        tmdb_runtime: row.get(16)?,
        duration: row.get(17)?,
        video_codec: row.get(18)?,
        audio_codec: row.get(19)?,
        resolution: row.get(20)?,
        added_at: row.get(21)?,
    })
}

fn row_to_stream_provider(row: &Row) -> Result<StreamProvider> {
    let quality: String = row.get(13)?;
    Ok(StreamProvider {
        id: row.get(0)?,
        movie_id: row.get(1)?,
        series_id: row.get(2)?,
        tmdb_id: row.get(3)?,
        playlist_id: row.get(4)?,
        stream_url: row.get(5)?,
        original_name: row.get(6)?,
        category: row.get(7)?,
        category_id: row.get(8)?,
        xtream_stream_id: row.get(9)?,
        container_extension: row.get(10)?,
        logo_url: row.get(11)?,
        year: row.get(12)?,
        quality: StreamQuality::from_str_lossy(&quality),
        quality_rank: row.get(14)?,
        resolution: row.get(15)?,
        language: row.get(16)?,
        is_extended: row.get::<_, i64>(17)? != 0,
        is_hdr: row.get::<_, i64>(18)? != 0,
        is_4k: row.get::<_, i64>(19)? != 0,
        duration_seconds: row.get(20)?,
        provider_name: row.get(21)?,
        playlist_order: row.get(22)?,
        is_primary: row.get::<_, i64>(23)? != 0,
        added_at: row.get(24)?,
        last_used_at: row.get(25)?,
        detected_height: row.get(26)?,
        detected_at: row.get(27)?,
    })
}

fn row_to_favorite(row: &Row) -> Result<Favorite> {
    let ct: String = row.get(2)?;
    Ok(Favorite {
        id: row.get(0)?,
        profile_id: row.get(1)?,
        content_type: ContentType::from_str_lossy(&ct),
        content_id: row.get(3)?,
        title: row.get(4)?,
        poster_url: row.get(5)?,
        category: row.get(6)?,
        added_at: row.get(7)?,
    })
}

fn row_to_watch_progress(row: &Row) -> Result<WatchProgress> {
    let ct: String = row.get(2)?;
    Ok(WatchProgress {
        id: row.get(0)?,
        profile_id: row.get(1)?,
        content_type: ContentType::from_str_lossy(&ct),
        content_id: row.get(3)?,
        series_id: row.get(4)?,
        season: row.get(5)?,
        episode: row.get(6)?,
        position: row.get(7)?,
        duration: row.get(8)?,
        is_completed: row.get::<_, i64>(9)? != 0,
        last_watched_at: row.get(10)?,
        created_at: row.get(11)?,
    })
}

fn row_to_custom_group(row: &Row) -> Result<CustomGroup> {
    Ok(CustomGroup {
        id: row.get(0)?,
        profile_id: row.get(1)?,
        name: row.get(2)?,
        description: row.get(3)?,
        cover_url: row.get(4)?,
        color: row.get(5)?,
        auto_play_next: row.get::<_, i64>(6)? != 0,
        loop_playback: row.get::<_, i64>(7)? != 0,
        display_order: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn build_fts_match_query(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_alphanumeric() || c == ' ' { c } else { ' ' })
        .collect();
    let tokens: Vec<String> = cleaned
        .split_whitespace()
        .filter(|s| !s.is_empty())
        .map(|s| format!("{s}*"))
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" "))
    }
}

impl Database {
    // =========================================================================
    // Profiles
    // =========================================================================

    pub fn insert_profile(&self, profile: &Profile) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO profiles (name, avatarIndex, avatarColor, playlistId, isDefault, isLastUsed, selectedGenres, createdAt, lastUsedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    profile.name,
                    profile.avatar_index,
                    profile.avatar_color,
                    profile.playlist_id,
                    profile.is_default as i64,
                    profile.is_last_used as i64,
                    profile.selected_genres,
                    profile.created_at,
                    profile.last_used_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_all_profiles(&self) -> Result<Vec<Profile>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, avatarIndex, avatarColor, playlistId, isDefault, isLastUsed, selectedGenres, createdAt, lastUsedAt
                 FROM profiles ORDER BY id ASC",
            )?;
            let rows = stmt.query_map([], row_to_profile)?;
            rows.collect()
        })
    }

    pub fn get_profile_by_id(&self, id: i64) -> Result<Option<Profile>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, avatarIndex, avatarColor, playlistId, isDefault, isLastUsed, selectedGenres, createdAt, lastUsedAt
                 FROM profiles WHERE id = ?1",
                params![id],
                row_to_profile,
            )
            .optional()
        })
    }

    pub fn get_profile_by_name(&self, name: &str) -> Result<Option<Profile>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, avatarIndex, avatarColor, playlistId, isDefault, isLastUsed, selectedGenres, createdAt, lastUsedAt
                 FROM profiles WHERE name = ?1 LIMIT 1",
                params![name],
                row_to_profile,
            )
            .optional()
        })
    }

    pub fn update_profile(&self, profile: &Profile) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE profiles SET name = ?1, avatarIndex = ?2, avatarColor = ?3, playlistId = ?4,
                 isDefault = ?5, isLastUsed = ?6, selectedGenres = ?7, lastUsedAt = ?8 WHERE id = ?9",
                params![
                    profile.name,
                    profile.avatar_index,
                    profile.avatar_color,
                    profile.playlist_id,
                    profile.is_default as i64,
                    profile.is_last_used as i64,
                    profile.selected_genres,
                    profile.last_used_at,
                    profile.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn set_last_used_profile(&self, profile_id: i64) -> Result<()> {
        let now = now_millis();
        self.with_tx(|tx| {
            tx.execute("UPDATE profiles SET isLastUsed = 0", [])?;
            tx.execute(
                "UPDATE profiles SET isLastUsed = 1, lastUsedAt = ?1 WHERE id = ?2",
                params![now, profile_id],
            )?;
            Ok(())
        })
    }

    pub fn set_default_profile(&self, profile_id: i64) -> Result<()> {
        self.with_tx(|tx| {
            tx.execute("UPDATE profiles SET isDefault = 0", [])?;
            tx.execute(
                "UPDATE profiles SET isDefault = 1 WHERE id = ?1",
                params![profile_id],
            )?;
            Ok(())
        })
    }

    pub fn delete_profile(&self, id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM profiles WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    // =========================================================================
    // Playlists
    // =========================================================================

    pub fn insert_playlist(&self, playlist: &Playlist) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO playlists (name, type, url, username, password, epgUrl, isEnabled, lastUpdated, channelCount, movieCount, seriesCount, createdAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    playlist.name,
                    playlist.playlist_type,
                    playlist.url,
                    playlist.username,
                    playlist.password,
                    playlist.epg_url,
                    playlist.is_enabled as i64,
                    playlist.last_updated,
                    playlist.channel_count,
                    playlist.movie_count,
                    playlist.series_count,
                    playlist.created_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_all_playlists(&self) -> Result<Vec<Playlist>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, type, url, username, password, epgUrl, isEnabled, lastUpdated, channelCount, movieCount, seriesCount, createdAt
                 FROM playlists ORDER BY id ASC",
            )?;
            let rows = stmt.query_map([], row_to_playlist)?;
            rows.collect()
        })
    }

    pub fn get_playlist_by_id(&self, id: i64) -> Result<Option<Playlist>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, type, url, username, password, epgUrl, isEnabled, lastUpdated, channelCount, movieCount, seriesCount, createdAt
                 FROM playlists WHERE id = ?1",
                params![id],
                row_to_playlist,
            )
            .optional()
        })
    }

    pub fn get_playlist_by_url(&self, url: &str) -> Result<Option<Playlist>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, name, type, url, username, password, epgUrl, isEnabled, lastUpdated, channelCount, movieCount, seriesCount, createdAt
                 FROM playlists WHERE url = ?1 LIMIT 1",
                params![url],
                row_to_playlist,
            )
            .optional()
        })
    }

    pub fn update_playlist(&self, playlist: &Playlist) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE playlists SET name = ?1, type = ?2, url = ?3, username = ?4, password = ?5,
                 epgUrl = ?6, isEnabled = ?7, lastUpdated = ?8, channelCount = ?9, movieCount = ?10, seriesCount = ?11
                 WHERE id = ?12",
                params![
                    playlist.name,
                    playlist.playlist_type,
                    playlist.url,
                    playlist.username,
                    playlist.password,
                    playlist.epg_url,
                    playlist.is_enabled as i64,
                    playlist.last_updated,
                    playlist.channel_count,
                    playlist.movie_count,
                    playlist.series_count,
                    playlist.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_playlist_counts(
        &self,
        playlist_id: i64,
        channel_count: i32,
        movie_count: i32,
        series_count: i32,
    ) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE playlists SET channelCount = ?1, movieCount = ?2, seriesCount = ?3, lastUpdated = ?4 WHERE id = ?5",
                params![channel_count, movie_count, series_count, now, playlist_id],
            )?;
            Ok(())
        })
    }

    pub fn delete_playlist(&self, id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM playlists WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    // =========================================================================
    // Categories
    // =========================================================================

    pub fn upsert_category(&self, cat: &Category) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO categories (playlistId, name, type, externalId, displayOrder, isHidden, isExpanded, iconUrl, itemCount)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(playlistId, type, name) DO UPDATE SET
                   externalId = COALESCE(excluded.externalId, categories.externalId),
                   itemCount = excluded.itemCount,
                   iconUrl = COALESCE(excluded.iconUrl, categories.iconUrl)",
                params![
                    cat.playlist_id,
                    cat.name,
                    cat.category_type.as_str(),
                    cat.external_id,
                    cat.display_order,
                    cat.is_hidden as i64,
                    cat.is_expanded as i64,
                    cat.icon_url,
                    cat.item_count,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn upsert_categories_batch(&self, categories: &[Category]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO categories (playlistId, name, type, externalId, displayOrder, isHidden, isExpanded, iconUrl, itemCount)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(playlistId, type, name) DO UPDATE SET
                   externalId = COALESCE(excluded.externalId, categories.externalId),
                   itemCount = excluded.itemCount,
                   iconUrl = COALESCE(excluded.iconUrl, categories.iconUrl)",
            )?;
            for cat in categories {
                stmt.execute(params![
                    cat.playlist_id,
                    cat.name,
                    cat.category_type.as_str(),
                    cat.external_id,
                    cat.display_order,
                    cat.is_hidden as i64,
                    cat.is_expanded as i64,
                    cat.icon_url,
                    cat.item_count,
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_categories_by_type(
        &self,
        playlist_id: i64,
        category_type: CategoryType,
        include_hidden: bool,
    ) -> Result<Vec<Category>> {
        self.with_conn(|conn| {
            let counts_subquery = match category_type {
                CategoryType::Movie => {
                    "SELECT category, COUNT(DISTINCT movie_id) AS cnt
                     FROM (
                         SELECT id AS movie_id, category
                         FROM movies
                         WHERE playlistId = ?1 AND isHidden = 0 AND category IS NOT NULL
                         UNION
                         SELECT mc.movieId AS movie_id, mc.category
                         FROM movie_categories mc
                         JOIN movies m ON m.id = mc.movieId
                         WHERE mc.playlistId = ?1 AND m.isHidden = 0
                     )
                     GROUP BY category"
                }
                CategoryType::Series => {
                    "SELECT category, COUNT(*) AS cnt
                     FROM series
                     WHERE playlistId = ?1 AND isHidden = 0
                     GROUP BY category"
                }
                CategoryType::LiveTv => {
                    "SELECT category, COUNT(*) AS cnt
                     FROM channels
                     WHERE playlistId = ?1 AND isHidden = 0
                     GROUP BY category"
                }
            };
            let hidden_clause = if include_hidden { "" } else { "AND c.isHidden = 0 " };
            let sql = format!(
                "SELECT c.id, c.playlistId, c.name, c.type, c.externalId, c.displayOrder, c.isHidden, c.isExpanded, c.iconUrl,
                        COALESCE(counts.cnt, c.itemCount) AS itemCount
                 FROM categories c
                 LEFT JOIN (
                     {counts_subquery}
                 ) counts ON counts.category = c.name
                 WHERE c.playlistId = ?1 AND c.type = ?2 {hidden_clause}
                 ORDER BY c.displayOrder ASC, c.name ASC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(
                params![playlist_id, category_type.as_str()],
                row_to_category,
            )?;
            rows.collect()
        })
    }

    pub fn refresh_category_item_counts(&self, playlist_id: i64) -> Result<()> {
        self.with_tx(|tx| {
            tx.execute(
                "UPDATE categories
                 SET itemCount = COALESCE(
                     (SELECT COUNT(*) FROM channels ch
                      WHERE ch.playlistId = ?1 AND ch.isHidden = 0 AND ch.category = categories.name),
                     0
                 )
                 WHERE playlistId = ?1 AND type = 'LIVE_TV'",
                params![playlist_id],
            )?;
            tx.execute(
                "UPDATE categories
                 SET itemCount = COALESCE(
                     (SELECT COUNT(*) FROM series s
                      WHERE s.playlistId = ?1 AND s.isHidden = 0 AND s.category = categories.name),
                     0
                 )
                 WHERE playlistId = ?1 AND type = 'SERIES'",
                params![playlist_id],
            )?;
            tx.execute(
                "UPDATE categories
                 SET itemCount = COALESCE(
                     (SELECT COUNT(DISTINCT movie_id) FROM (
                         SELECT id AS movie_id
                         FROM movies
                         WHERE playlistId = ?1 AND isHidden = 0 AND category = categories.name
                         UNION
                         SELECT mc.movieId AS movie_id
                         FROM movie_categories mc
                         JOIN movies m ON m.id = mc.movieId
                         WHERE mc.playlistId = ?1 AND m.isHidden = 0 AND mc.category = categories.name
                     )),
                     0
                 )
                 WHERE playlistId = ?1 AND type = 'MOVIE'",
                params![playlist_id],
            )?;
            Ok(())
        })
    }

    pub fn set_category_hidden(&self, id: i64, is_hidden: bool) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE categories SET isHidden = ?1 WHERE id = ?2",
                params![is_hidden as i64, id],
            )?;
            Ok(())
        })
    }

    pub fn update_category_order(&self, id: i64, display_order: i32) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE categories SET displayOrder = ?1 WHERE id = ?2",
                params![display_order, id],
            )?;
            Ok(())
        })
    }

    pub fn delete_categories_by_playlist(&self, playlist_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM categories WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            Ok(())
        })
    }

    // =========================================================================
    // Channels
    // =========================================================================

    pub fn insert_channel(&self, ch: &Channel) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO channels (playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                params![
                    ch.playlist_id,
                    ch.name,
                    ch.stream_url,
                    ch.logo_url,
                    ch.category,
                    ch.category_id,
                    ch.xtream_stream_id,
                    ch.xtream_epg_channel_id,
                    ch.stream_type.as_str(),
                    ch.container_extension,
                    ch.has_catchup as i64,
                    ch.catchup_days,
                    ch.catchup_source,
                    ch.display_order,
                    ch.is_hidden as i64,
                    ch.added_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn insert_channels_batch(&self, channels: &[Channel]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO channels (playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            )?;
            for ch in channels {
                stmt.execute(params![
                    ch.playlist_id,
                    ch.name,
                    ch.stream_url,
                    ch.logo_url,
                    ch.category,
                    ch.category_id,
                    ch.xtream_stream_id,
                    ch.xtream_epg_channel_id,
                    ch.stream_type.as_str(),
                    ch.container_extension,
                    ch.has_catchup as i64,
                    ch.catchup_days,
                    ch.catchup_source,
                    ch.display_order,
                    ch.is_hidden as i64,
                    ch.added_at,
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_channel_by_id(&self, id: i64) -> Result<Option<Channel>> {
        self.with_conn(|conn| {
            let sql = format!("SELECT {CHANNEL_COLS} FROM channels WHERE id = ?1");
            conn.query_row(&sql, params![id], row_to_channel).optional()
        })
    }

    pub fn get_channels_by_playlist(
        &self,
        playlist_id: i64,
        include_hidden: bool,
    ) -> Result<Vec<Channel>> {
        self.with_conn(|conn| {
            let sql = if include_hidden {
                format!("SELECT {CHANNEL_COLS} FROM channels WHERE playlistId = ?1 ORDER BY displayOrder ASC, name ASC")
            } else {
                format!("SELECT {CHANNEL_COLS} FROM channels WHERE playlistId = ?1 AND isHidden = 0 ORDER BY displayOrder ASC, name ASC")
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id], row_to_channel)?;
            rows.collect()
        })
    }

    pub fn get_channels_by_category(
        &self,
        playlist_id: i64,
        category: &str,
    ) -> Result<Vec<Channel>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {CHANNEL_COLS} FROM channels WHERE playlistId = ?1 AND category = ?2 AND isHidden = 0 ORDER BY displayOrder ASC, name ASC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id, category], row_to_channel)?;
            rows.collect()
        })
    }

    pub fn set_channel_hidden(&self, id: i64, is_hidden: bool) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE channels SET isHidden = ?1 WHERE id = ?2",
                params![is_hidden as i64, id],
            )?;
            Ok(())
        })
    }

    pub fn delete_channels_by_playlist(&self, playlist_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM channels WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            Ok(())
        })
    }

    // =========================================================================
    // Movies + MovieCategories + StreamProviders
    // =========================================================================

    pub fn insert_movie(&self, m: &Movie) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                &format!("INSERT INTO movies ({}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38, ?39, ?40, ?41, ?42, ?43, ?44, ?45, ?46, ?47, ?48, ?49, ?50, ?51, ?52, ?53, ?54, ?55)",
                    MOVIE_COLS.strip_prefix("id, ").unwrap_or(MOVIE_COLS)),
                params![
                    m.playlist_id,
                    m.name,
                    m.clean_name,
                    m.group_key,
                    m.stream_count,
                    m.stream_url,
                    m.logo_url,
                    m.category,
                    m.category_id,
                    m.trending_category,
                    m.xtream_stream_id,
                    m.xtream_plot,
                    m.xtream_backdrop_url,
                    m.xtream_cast,
                    m.xtream_director,
                    m.xtream_genre,
                    m.xtream_rating,
                    m.xtream_youtube_trailer,
                    m.container_extension,
                    m.tmdb_id,
                    m.tmdb_poster_path,
                    m.tmdb_backdrop_path,
                    m.tmdb_title,
                    m.tmdb_original_title,
                    m.tmdb_overview,
                    m.tmdb_release_date,
                    m.tmdb_vote_average.map(|v| v as f64),
                    m.tmdb_vote_count,
                    m.tmdb_popularity.map(|v| v as f64),
                    m.tmdb_genres,
                    m.tmdb_runtime,
                    m.tmdb_cast,
                    m.tmdb_director,
                    m.tmdb_cast_json,
                    m.tmdb_crew_json,
                    m.tmdb_imdb_id,
                    m.tmdb_trailer_key,
                    m.tmdb_age_rating,
                    m.tmdb_age_rating_checked_at,
                    m.tmdb_logo_path,
                    m.tmdb_logo_options_json,
                    m.duration,
                    m.video_codec,
                    m.audio_codec,
                    m.resolution,
                    m.year,
                    m.is_hidden as i64,
                    m.added_at,
                    m.tmdb_last_fetch_at,
                    m.playlist_order,
                    m.omdb_imdb_rating,
                    m.omdb_rotten_tomatoes_score,
                    m.omdb_metacritic_score,
                    m.omdb_audience_score,
                    m.omdb_last_fetch_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn insert_movies_batch(&self, movies: &[Movie]) -> Result<Vec<i64>> {
        let cols_no_id = MOVIE_COLS.strip_prefix("id, ").unwrap_or(MOVIE_COLS);
        let sql = format!(
            "INSERT INTO movies ({cols_no_id}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38, ?39, ?40, ?41, ?42, ?43, ?44, ?45, ?46, ?47, ?48, ?49, ?50, ?51, ?52, ?53, ?54, ?55)"
        );
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(&sql)?;
            let mut ids = Vec::with_capacity(movies.len());
            for m in movies {
                stmt.execute(params![
                    m.playlist_id,
                    m.name,
                    m.clean_name,
                    m.group_key,
                    m.stream_count,
                    m.stream_url,
                    m.logo_url,
                    m.category,
                    m.category_id,
                    m.trending_category,
                    m.xtream_stream_id,
                    m.xtream_plot,
                    m.xtream_backdrop_url,
                    m.xtream_cast,
                    m.xtream_director,
                    m.xtream_genre,
                    m.xtream_rating,
                    m.xtream_youtube_trailer,
                    m.container_extension,
                    m.tmdb_id,
                    m.tmdb_poster_path,
                    m.tmdb_backdrop_path,
                    m.tmdb_title,
                    m.tmdb_original_title,
                    m.tmdb_overview,
                    m.tmdb_release_date,
                    m.tmdb_vote_average.map(|v| v as f64),
                    m.tmdb_vote_count,
                    m.tmdb_popularity.map(|v| v as f64),
                    m.tmdb_genres,
                    m.tmdb_runtime,
                    m.tmdb_cast,
                    m.tmdb_director,
                    m.tmdb_cast_json,
                    m.tmdb_crew_json,
                    m.tmdb_imdb_id,
                    m.tmdb_trailer_key,
                    m.tmdb_age_rating,
                    m.tmdb_age_rating_checked_at,
                    m.tmdb_logo_path,
                    m.tmdb_logo_options_json,
                    m.duration,
                    m.video_codec,
                    m.audio_codec,
                    m.resolution,
                    m.year,
                    m.is_hidden as i64,
                    m.added_at,
                    m.tmdb_last_fetch_at,
                    m.playlist_order,
                    m.omdb_imdb_rating,
                    m.omdb_rotten_tomatoes_score,
                    m.omdb_metacritic_score,
                    m.omdb_audience_score,
                    m.omdb_last_fetch_at,
                ])?;
                ids.push(tx.last_insert_rowid());
            }
            Ok(ids)
        })
    }

    pub fn get_movie_by_id(&self, id: i64) -> Result<Option<Movie>> {
        self.with_conn(|conn| {
            let sql = format!("SELECT {MOVIE_COLS} FROM movies WHERE id = ?1");
            conn.query_row(&sql, params![id], row_to_movie).optional()
        })
    }

    pub fn get_movie_by_group_key(
        &self,
        playlist_id: i64,
        group_key: &str,
    ) -> Result<Option<Movie>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {MOVIE_COLS} FROM movies WHERE playlistId = ?1 AND groupKey = ?2 LIMIT 1"
            );
            conn.query_row(&sql, params![playlist_id, group_key], row_to_movie)
                .optional()
        })
    }

    pub fn count_movies_by_playlist(&self, playlist_id: i64) -> Result<usize> {
        self.with_conn(|conn| {
            let count: i64 = conn.query_row(
                "SELECT COUNT(*) FROM movies WHERE playlistId = ?1 AND isHidden = 0",
                params![playlist_id],
                |row| row.get(0),
            )?;
            Ok(count.max(0) as usize)
        })
    }

    pub fn get_movies_by_playlist(
        &self,
        playlist_id: i64,
        include_hidden: bool,
    ) -> Result<Vec<Movie>> {
        self.with_conn(|conn| {
            let sql = if include_hidden {
                format!("SELECT {MOVIE_COLS} FROM movies WHERE playlistId = ?1 ORDER BY name ASC")
            } else {
                format!("SELECT {MOVIE_COLS} FROM movies WHERE playlistId = ?1 AND isHidden = 0 ORDER BY name ASC")
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id], row_to_movie)?;
            rows.collect()
        })
    }

    pub fn get_movies_by_category(&self, playlist_id: i64, category: &str) -> Result<Vec<Movie>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT DISTINCT m.id, m.playlistId, m.name, m.cleanName, m.groupKey, m.streamCount, m.streamUrl, m.logoUrl, m.category, m.categoryId, m.trendingCategory, m.xtreamStreamId, m.xtreamPlot, m.xtreamBackdropUrl, m.xtreamCast, m.xtreamDirector, m.xtreamGenre, m.xtreamRating, m.xtreamYoutubeTrailer, m.containerExtension, m.tmdbId, m.tmdbPosterPath, m.tmdbBackdropPath, m.tmdbTitle, m.tmdbOriginalTitle, m.tmdbOverview, m.tmdbReleaseDate, m.tmdbVoteAverage, m.tmdbVoteCount, m.tmdbPopularity, m.tmdbGenres, m.tmdbRuntime, m.tmdbCast, m.tmdbDirector, m.tmdbCastJson, m.tmdbCrewJson, m.tmdbImdbId, m.tmdbTrailerKey, m.tmdbAgeRating, m.tmdbAgeRatingCheckedAt, m.tmdbLogoPath, m.tmdbLogoOptionsJson, m.duration, m.videoCodec, m.audioCodec, m.resolution, m.year, m.isHidden, m.addedAt, m.tmdbLastFetchAt, m.playlistOrder, m.omdbImdbRating, m.omdbRottenTomatoesScore, m.omdbMetacriticScore, m.omdbAudienceScore, m.omdbLastFetchAt
                 FROM movies m
                 LEFT JOIN movie_categories mc ON mc.movieId = m.id
                 WHERE m.playlistId = ?1 AND m.isHidden = 0 AND (m.category = ?2 OR mc.category = ?2)
                 ORDER BY COALESCE(m.cleanName, m.name) ASC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id, category], row_to_movie)?;
            rows.collect()
        })
    }

    pub fn update_movie_tmdb(&self, m: &Movie) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET tmdbId = ?1, tmdbPosterPath = ?2, tmdbBackdropPath = ?3, tmdbTitle = ?4,
                 tmdbOriginalTitle = ?5, tmdbOverview = ?6, tmdbReleaseDate = ?7, tmdbVoteAverage = ?8,
                 tmdbVoteCount = ?9, tmdbPopularity = ?10, tmdbGenres = ?11, tmdbRuntime = ?12,
                 tmdbCast = ?13, tmdbDirector = ?14, tmdbCastJson = ?15, tmdbCrewJson = ?16,
                 tmdbImdbId = ?17, tmdbTrailerKey = ?18, tmdbAgeRating = ?19, tmdbAgeRatingCheckedAt = ?20,
                 tmdbLogoPath = ?21, tmdbLogoOptionsJson = ?22, tmdbLastFetchAt = ?23
                 WHERE id = ?24",
                params![
                    m.tmdb_id,
                    m.tmdb_poster_path,
                    m.tmdb_backdrop_path,
                    m.tmdb_title,
                    m.tmdb_original_title,
                    m.tmdb_overview,
                    m.tmdb_release_date,
                    m.tmdb_vote_average.map(|v| v as f64),
                    m.tmdb_vote_count,
                    m.tmdb_popularity.map(|v| v as f64),
                    m.tmdb_genres,
                    m.tmdb_runtime,
                    m.tmdb_cast,
                    m.tmdb_director,
                    m.tmdb_cast_json,
                    m.tmdb_crew_json,
                    m.tmdb_imdb_id,
                    m.tmdb_trailer_key,
                    m.tmdb_age_rating,
                    m.tmdb_age_rating_checked_at,
                    m.tmdb_logo_path,
                    m.tmdb_logo_options_json,
                    m.tmdb_last_fetch_at.unwrap_or(now),
                    m.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_movie_omdb(
        &self,
        movie_id: i64,
        imdb_rating: Option<&str>,
        rotten_tomatoes: Option<i32>,
        metacritic: Option<i32>,
        audience_score: Option<i32>,
    ) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET omdbImdbRating = ?1, omdbRottenTomatoesScore = ?2,
                 omdbMetacriticScore = ?3, omdbAudienceScore = ?4, omdbLastFetchAt = ?5 WHERE id = ?6",
                params![
                    imdb_rating,
                    rotten_tomatoes,
                    metacritic,
                    audience_score,
                    now,
                    movie_id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_movie_logo(
        &self,
        movie_id: i64,
        logo_path: Option<&str>,
        logo_options_json: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET tmdbLogoPath = ?1, tmdbLogoOptionsJson = ?2 WHERE id = ?3",
                params![logo_path, logo_options_json, movie_id],
            )?;
            Ok(())
        })
    }

    pub fn clear_movie_trending(&self) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET trendingCategory = NULL, tmdbPopularity = NULL WHERE trendingCategory IS NOT NULL",
                [],
            )?;
            Ok(())
        })
    }

    pub fn update_movie_trending(
        &self,
        movie_id: i64,
        trending_category: &str,
        popularity: f32,
        tmdb_id: Option<i32>,
        poster_path: Option<&str>,
        backdrop_path: Option<&str>,
        vote_average: Option<f32>,
        overview: Option<&str>,
        release_date: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET
                 trendingCategory = ?1,
                 tmdbPopularity = ?2,
                 tmdbId = COALESCE(?3, tmdbId),
                 tmdbPosterPath = COALESCE(?4, tmdbPosterPath),
                 tmdbBackdropPath = COALESCE(?5, tmdbBackdropPath),
                 tmdbVoteAverage = COALESCE(?6, tmdbVoteAverage),
                 tmdbOverview = COALESCE(?7, tmdbOverview),
                 tmdbReleaseDate = COALESCE(?8, tmdbReleaseDate)
                 WHERE id = ?9",
                params![
                    trending_category,
                    popularity as f64,
                    tmdb_id,
                    poster_path,
                    backdrop_path,
                    vote_average.map(|v| v as f64),
                    overview,
                    release_date,
                    movie_id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_trending_movies(&self, limit: usize) -> Result<Vec<Movie>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {MOVIE_COLS} FROM movies
                 WHERE isHidden = 0 AND trendingCategory IS NOT NULL
                 ORDER BY COALESCE(tmdbPopularity, 0) DESC, addedAt DESC LIMIT ?1"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![limit as i64], row_to_movie)?;
            rows.collect()
        })
    }

    pub fn get_fully_enriched_movies(&self, limit: usize) -> Result<Vec<Movie>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {MOVIE_COLS} FROM movies
                 WHERE isHidden = 0 AND tmdbBackdropPath IS NOT NULL AND tmdbOverview IS NOT NULL
                 ORDER BY COALESCE(tmdbPopularity, 0) DESC, COALESCE(tmdbVoteAverage, 0) DESC LIMIT ?1"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![limit as i64], row_to_movie)?;
            rows.collect()
        })
    }

    pub fn set_movie_hidden(&self, id: i64, is_hidden: bool) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE movies SET isHidden = ?1 WHERE id = ?2",
                params![is_hidden as i64, id],
            )?;
            Ok(())
        })
    }

    pub fn delete_movies_by_playlist(&self, playlist_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM movies WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            Ok(())
        })
    }

    // MovieCategories
    pub fn insert_movie_category(&self, mc: &MovieCategory) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO movie_categories (movieId, playlistId, category, categoryId, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![mc.movie_id, mc.playlist_id, mc.category, mc.category_id, mc.added_at],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn insert_movie_categories_batch(&self, items: &[MovieCategory]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT OR IGNORE INTO movie_categories (movieId, playlistId, category, categoryId, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )?;
            for mc in items {
                stmt.execute(params![
                    mc.movie_id,
                    mc.playlist_id,
                    mc.category,
                    mc.category_id,
                    mc.added_at
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_categories_for_movie(&self, movie_id: i64) -> Result<Vec<MovieCategory>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, movieId, playlistId, category, categoryId, addedAt FROM movie_categories WHERE movieId = ?1",
            )?;
            let rows = stmt.query_map(params![movie_id], |row| {
                Ok(MovieCategory {
                    id: row.get(0)?,
                    movie_id: row.get(1)?,
                    playlist_id: row.get(2)?,
                    category: row.get(3)?,
                    category_id: row.get(4)?,
                    added_at: row.get(5)?,
                })
            })?;
            rows.collect()
        })
    }

    // StreamProviders
    pub fn upsert_stream_provider(&self, sp: &StreamProvider) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO stream_providers (movieId, seriesId, tmdbId, playlistId, streamUrl, originalName, category, categoryId, xtreamStreamId, containerExtension, logoUrl, year, quality, qualityRank, resolution, language, isExtended, isHdr, is4K, durationSeconds, providerName, playlistOrder, isPrimary, addedAt, lastUsedAt, detectedHeight, detectedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27)
                 ON CONFLICT(playlistId, xtreamStreamId) DO UPDATE SET
                   movieId = COALESCE(excluded.movieId, stream_providers.movieId),
                   seriesId = COALESCE(excluded.seriesId, stream_providers.seriesId),
                   streamUrl = excluded.streamUrl,
                   originalName = excluded.originalName,
                   quality = excluded.quality,
                   qualityRank = excluded.qualityRank,
                   isPrimary = excluded.isPrimary",
                params![
                    sp.movie_id,
                    sp.series_id,
                    sp.tmdb_id,
                    sp.playlist_id,
                    sp.stream_url,
                    sp.original_name,
                    sp.category,
                    sp.category_id,
                    sp.xtream_stream_id,
                    sp.container_extension,
                    sp.logo_url,
                    sp.year,
                    sp.quality.as_str(),
                    sp.quality_rank,
                    sp.resolution,
                    sp.language,
                    sp.is_extended as i64,
                    sp.is_hdr as i64,
                    sp.is_4k as i64,
                    sp.duration_seconds,
                    sp.provider_name,
                    sp.playlist_order,
                    sp.is_primary as i64,
                    sp.added_at,
                    sp.last_used_at,
                    sp.detected_height,
                    sp.detected_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_stream_provider_by_id(&self, provider_id: i64) -> Result<Option<StreamProvider>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, movieId, seriesId, tmdbId, playlistId, streamUrl, originalName, category, categoryId, xtreamStreamId, containerExtension, logoUrl, year, quality, qualityRank, resolution, language, isExtended, isHdr, is4K, durationSeconds, providerName, playlistOrder, isPrimary, addedAt, lastUsedAt, detectedHeight, detectedAt
                 FROM stream_providers WHERE id = ?1",
                params![provider_id],
                row_to_stream_provider,
            )
            .optional()
        })
    }

    pub fn get_stream_providers_for_movie(&self, movie_id: i64) -> Result<Vec<StreamProvider>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, movieId, seriesId, tmdbId, playlistId, streamUrl, originalName, category, categoryId, xtreamStreamId, containerExtension, logoUrl, year, quality, qualityRank, resolution, language, isExtended, isHdr, is4K, durationSeconds, providerName, playlistOrder, isPrimary, addedAt, lastUsedAt, detectedHeight, detectedAt
                 FROM stream_providers WHERE movieId = ?1 ORDER BY qualityRank DESC, isPrimary DESC",
            )?;
            let rows = stmt.query_map(params![movie_id], row_to_stream_provider)?;
            rows.collect()
        })
    }

    pub fn get_stream_providers_for_series(&self, series_id: i64) -> Result<Vec<StreamProvider>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, movieId, seriesId, tmdbId, playlistId, streamUrl, originalName, category, categoryId, xtreamStreamId, containerExtension, logoUrl, year, quality, qualityRank, resolution, language, isExtended, isHdr, is4K, durationSeconds, providerName, playlistOrder, isPrimary, addedAt, lastUsedAt, detectedHeight, detectedAt
                 FROM stream_providers WHERE seriesId = ?1 ORDER BY qualityRank DESC, isPrimary DESC",
            )?;
            let rows = stmt.query_map(params![series_id], row_to_stream_provider)?;
            rows.collect()
        })
    }

    pub fn update_stream_provider_detected_height(
        &self,
        provider_id: i64,
        height: i32,
    ) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE stream_providers SET detectedHeight = ?1, detectedAt = ?2 WHERE id = ?3",
                params![height, now, provider_id],
            )?;
            Ok(())
        })
    }

    pub fn update_stream_provider_category(
        &self,
        provider_id: i64,
        category: &str,
        category_id: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE stream_providers SET category = ?1, categoryId = COALESCE(?2, categoryId) WHERE id = ?3",
                params![category, category_id, provider_id],
            )?;
            Ok(())
        })
    }

    pub fn get_category_name_by_external_id(
        &self,
        playlist_id: i64,
        category_type: &str,
        external_id: &str,
    ) -> Result<Option<String>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT name FROM categories WHERE playlistId = ?1 AND type = ?2 AND externalId = ?3 LIMIT 1",
                params![playlist_id, category_type, external_id],
                |row| row.get(0),
            )
            .optional()
        })
    }

    // =========================================================================
    // Series & Episodes
    // =========================================================================

    pub fn insert_series(&self, s: &Series) -> Result<i64> {
        let cols_no_id = SERIES_COLS.strip_prefix("id, ").unwrap_or(SERIES_COLS);
        let sql = format!(
            "INSERT INTO series ({cols_no_id}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38, ?39, ?40, ?41, ?42, ?43, ?44, ?45, ?46, ?47, ?48, ?49, ?50, ?51, ?52)"
        );
        self.with_conn(|conn| {
            conn.execute(
                &sql,
                params![
                    s.playlist_id,
                    s.name,
                    s.logo_url,
                    s.category,
                    s.category_id,
                    s.trending_category,
                    s.xtream_series_id,
                    s.xtream_plot,
                    s.xtream_backdrop_url,
                    s.xtream_cast,
                    s.xtream_director,
                    s.xtream_genre,
                    s.xtream_rating,
                    s.tmdb_id,
                    s.tmdb_imdb_id,
                    s.tmdb_poster_path,
                    s.tmdb_backdrop_path,
                    s.tmdb_name,
                    s.tmdb_original_name,
                    s.tmdb_overview,
                    s.tmdb_first_air_date,
                    s.tmdb_vote_average.map(|v| v as f64),
                    s.tmdb_vote_count,
                    s.tmdb_popularity.map(|v| v as f64),
                    s.tmdb_genres,
                    s.tmdb_number_of_seasons,
                    s.tmdb_number_of_episodes,
                    s.tmdb_cast,
                    s.tmdb_cast_json,
                    s.tmdb_crew_json,
                    s.tmdb_status,
                    s.tmdb_trailer_key,
                    s.tmdb_age_rating,
                    s.tmdb_age_rating_checked_at,
                    s.tmdb_logo_path,
                    s.tmdb_logo_options_json,
                    s.season_count,
                    s.episode_count,
                    s.is_hidden as i64,
                    s.added_at,
                    s.tmdb_last_fetch_at,
                    s.playlist_order,
                    s.year,
                    s.latest_episode_added_at,
                    s.latest_episode_season,
                    s.latest_episode_number,
                    s.episodes_last_fetched_at,
                    s.omdb_imdb_rating,
                    s.omdb_rotten_tomatoes_score,
                    s.omdb_metacritic_score,
                    s.omdb_audience_score,
                    s.omdb_last_fetch_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn insert_series_batch(&self, list: &[Series]) -> Result<Vec<i64>> {
        let cols_no_id = SERIES_COLS.strip_prefix("id, ").unwrap_or(SERIES_COLS);
        let sql = format!(
            "INSERT INTO series ({cols_no_id}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30, ?31, ?32, ?33, ?34, ?35, ?36, ?37, ?38, ?39, ?40, ?41, ?42, ?43, ?44, ?45, ?46, ?47, ?48, ?49, ?50, ?51, ?52)"
        );
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(&sql)?;
            let mut ids = Vec::with_capacity(list.len());
            for s in list {
                stmt.execute(params![
                    s.playlist_id,
                    s.name,
                    s.logo_url,
                    s.category,
                    s.category_id,
                    s.trending_category,
                    s.xtream_series_id,
                    s.xtream_plot,
                    s.xtream_backdrop_url,
                    s.xtream_cast,
                    s.xtream_director,
                    s.xtream_genre,
                    s.xtream_rating,
                    s.tmdb_id,
                    s.tmdb_imdb_id,
                    s.tmdb_poster_path,
                    s.tmdb_backdrop_path,
                    s.tmdb_name,
                    s.tmdb_original_name,
                    s.tmdb_overview,
                    s.tmdb_first_air_date,
                    s.tmdb_vote_average.map(|v| v as f64),
                    s.tmdb_vote_count,
                    s.tmdb_popularity.map(|v| v as f64),
                    s.tmdb_genres,
                    s.tmdb_number_of_seasons,
                    s.tmdb_number_of_episodes,
                    s.tmdb_cast,
                    s.tmdb_cast_json,
                    s.tmdb_crew_json,
                    s.tmdb_status,
                    s.tmdb_trailer_key,
                    s.tmdb_age_rating,
                    s.tmdb_age_rating_checked_at,
                    s.tmdb_logo_path,
                    s.tmdb_logo_options_json,
                    s.season_count,
                    s.episode_count,
                    s.is_hidden as i64,
                    s.added_at,
                    s.tmdb_last_fetch_at,
                    s.playlist_order,
                    s.year,
                    s.latest_episode_added_at,
                    s.latest_episode_season,
                    s.latest_episode_number,
                    s.episodes_last_fetched_at,
                    s.omdb_imdb_rating,
                    s.omdb_rotten_tomatoes_score,
                    s.omdb_metacritic_score,
                    s.omdb_audience_score,
                    s.omdb_last_fetch_at,
                ])?;
                ids.push(tx.last_insert_rowid());
            }
            Ok(ids)
        })
    }

    pub fn get_series_by_id(&self, id: i64) -> Result<Option<Series>> {
        self.with_conn(|conn| {
            let sql = format!("SELECT {SERIES_COLS} FROM series WHERE id = ?1");
            conn.query_row(&sql, params![id], row_to_series).optional()
        })
    }

    pub fn update_series_tmdb(&self, s: &Series) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET tmdbId = ?1, tmdbImdbId = ?2, tmdbPosterPath = ?3, tmdbBackdropPath = ?4,
                 tmdbName = ?5, tmdbOriginalName = ?6, tmdbOverview = ?7, tmdbFirstAirDate = ?8,
                 tmdbVoteAverage = ?9, tmdbVoteCount = ?10, tmdbPopularity = ?11, tmdbGenres = ?12,
                 tmdbNumberOfSeasons = ?13, tmdbNumberOfEpisodes = ?14, tmdbCast = ?15,
                 tmdbCastJson = ?16, tmdbCrewJson = ?17, tmdbStatus = ?18, tmdbTrailerKey = ?19,
                 tmdbAgeRating = ?20, tmdbAgeRatingCheckedAt = ?21, tmdbLogoPath = ?22,
                 tmdbLogoOptionsJson = ?23, tmdbLastFetchAt = ?24
                 WHERE id = ?25",
                params![
                    s.tmdb_id,
                    s.tmdb_imdb_id,
                    s.tmdb_poster_path,
                    s.tmdb_backdrop_path,
                    s.tmdb_name,
                    s.tmdb_original_name,
                    s.tmdb_overview,
                    s.tmdb_first_air_date,
                    s.tmdb_vote_average.map(|v| v as f64),
                    s.tmdb_vote_count,
                    s.tmdb_popularity.map(|v| v as f64),
                    s.tmdb_genres,
                    s.tmdb_number_of_seasons,
                    s.tmdb_number_of_episodes,
                    s.tmdb_cast,
                    s.tmdb_cast_json,
                    s.tmdb_crew_json,
                    s.tmdb_status,
                    s.tmdb_trailer_key,
                    s.tmdb_age_rating,
                    s.tmdb_age_rating_checked_at,
                    s.tmdb_logo_path,
                    s.tmdb_logo_options_json,
                    s.tmdb_last_fetch_at.unwrap_or(now),
                    s.id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_series_omdb(
        &self,
        series_id: i64,
        imdb_rating: Option<&str>,
        rotten_tomatoes: Option<i32>,
        metacritic: Option<i32>,
        audience_score: Option<i32>,
    ) -> Result<()> {
        let now = now_millis();
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET omdbImdbRating = ?1, omdbRottenTomatoesScore = ?2,
                 omdbMetacriticScore = ?3, omdbAudienceScore = ?4, omdbLastFetchAt = ?5 WHERE id = ?6",
                params![
                    imdb_rating,
                    rotten_tomatoes,
                    metacritic,
                    audience_score,
                    now,
                    series_id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn update_series_logo(
        &self,
        series_id: i64,
        logo_path: Option<&str>,
        logo_options_json: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET tmdbLogoPath = ?1, tmdbLogoOptionsJson = ?2 WHERE id = ?3",
                params![logo_path, logo_options_json, series_id],
            )?;
            Ok(())
        })
    }

    pub fn clear_series_trending(&self) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET trendingCategory = NULL, tmdbPopularity = NULL WHERE trendingCategory IS NOT NULL",
                [],
            )?;
            Ok(())
        })
    }

    pub fn update_series_trending(
        &self,
        series_id: i64,
        trending_category: &str,
        popularity: f32,
        tmdb_id: Option<i32>,
        poster_path: Option<&str>,
        backdrop_path: Option<&str>,
        vote_average: Option<f32>,
        overview: Option<&str>,
        first_air_date: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET
                 trendingCategory = ?1,
                 tmdbPopularity = ?2,
                 tmdbId = COALESCE(?3, tmdbId),
                 tmdbPosterPath = COALESCE(?4, tmdbPosterPath),
                 tmdbBackdropPath = COALESCE(?5, tmdbBackdropPath),
                 tmdbVoteAverage = COALESCE(?6, tmdbVoteAverage),
                 tmdbOverview = COALESCE(?7, tmdbOverview),
                 tmdbFirstAirDate = COALESCE(?8, tmdbFirstAirDate)
                 WHERE id = ?9",
                params![
                    trending_category,
                    popularity as f64,
                    tmdb_id,
                    poster_path,
                    backdrop_path,
                    vote_average.map(|v| v as f64),
                    overview,
                    first_air_date,
                    series_id,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_trending_series(&self, limit: usize) -> Result<Vec<Series>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {SERIES_COLS} FROM series
                 WHERE isHidden = 0 AND trendingCategory IS NOT NULL
                 ORDER BY COALESCE(tmdbPopularity, 0) DESC, addedAt DESC LIMIT ?1"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![limit as i64], row_to_series)?;
            rows.collect()
        })
    }

    pub fn get_fully_enriched_series(&self, limit: usize) -> Result<Vec<Series>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {SERIES_COLS} FROM series
                 WHERE isHidden = 0 AND tmdbBackdropPath IS NOT NULL AND tmdbOverview IS NOT NULL
                 ORDER BY COALESCE(tmdbPopularity, 0) DESC, COALESCE(tmdbVoteAverage, 0) DESC LIMIT ?1"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![limit as i64], row_to_series)?;
            rows.collect()
        })
    }

    pub fn count_series_by_playlist(&self, playlist_id: i64) -> Result<usize> {
        self.with_conn(|conn| {
            let count: i64 = conn.query_row(
                "SELECT COUNT(*) FROM series WHERE playlistId = ?1 AND isHidden = 0",
                params![playlist_id],
                |row| row.get(0),
            )?;
            Ok(count.max(0) as usize)
        })
    }

    pub fn get_series_by_playlist(
        &self,
        playlist_id: i64,
        include_hidden: bool,
    ) -> Result<Vec<Series>> {
        self.with_conn(|conn| {
            let sql = if include_hidden {
                format!("SELECT {SERIES_COLS} FROM series WHERE playlistId = ?1 ORDER BY name ASC")
            } else {
                format!("SELECT {SERIES_COLS} FROM series WHERE playlistId = ?1 AND isHidden = 0 ORDER BY name ASC")
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id], row_to_series)?;
            rows.collect()
        })
    }

    pub fn get_series_by_category(&self, playlist_id: i64, category: &str) -> Result<Vec<Series>> {
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT {SERIES_COLS} FROM series WHERE playlistId = ?1 AND category = ?2 AND isHidden = 0 ORDER BY name ASC"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![playlist_id, category], row_to_series)?;
            rows.collect()
        })
    }

    pub fn delete_series_by_playlist(&self, playlist_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM series WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            Ok(())
        })
    }

    // Episodes
    pub fn upsert_episode(&self, ep: &Episode) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO episodes (seriesId, name, streamUrl, seasonNumber, episodeNumber, xtreamEpisodeId, plot, thumbnailUrl, containerExtension, tmdbEpisodeId, tmdbName, tmdbOverview, tmdbStillPath, tmdbAirDate, tmdbVoteAverage, tmdbRuntime, duration, videoCodec, audioCodec, resolution, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)
                 ON CONFLICT(seriesId, seasonNumber, episodeNumber) DO UPDATE SET
                   name = excluded.name,
                   streamUrl = excluded.streamUrl,
                   xtreamEpisodeId = COALESCE(excluded.xtreamEpisodeId, episodes.xtreamEpisodeId),
                   plot = COALESCE(excluded.plot, episodes.plot),
                   thumbnailUrl = COALESCE(excluded.thumbnailUrl, episodes.thumbnailUrl),
                   containerExtension = COALESCE(excluded.containerExtension, episodes.containerExtension)",
                params![
                    ep.series_id,
                    ep.name,
                    ep.stream_url,
                    ep.season_number,
                    ep.episode_number,
                    ep.xtream_episode_id,
                    ep.plot,
                    ep.thumbnail_url,
                    ep.container_extension,
                    ep.tmdb_episode_id,
                    ep.tmdb_name,
                    ep.tmdb_overview,
                    ep.tmdb_still_path,
                    ep.tmdb_air_date,
                    ep.tmdb_vote_average.map(|v| v as f64),
                    ep.tmdb_runtime,
                    ep.duration,
                    ep.video_codec,
                    ep.audio_codec,
                    ep.resolution,
                    ep.added_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn upsert_episodes_batch(&self, episodes: &[Episode]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO episodes (seriesId, name, streamUrl, seasonNumber, episodeNumber, xtreamEpisodeId, plot, thumbnailUrl, containerExtension, tmdbEpisodeId, tmdbName, tmdbOverview, tmdbStillPath, tmdbAirDate, tmdbVoteAverage, tmdbRuntime, duration, videoCodec, audioCodec, resolution, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)
                 ON CONFLICT(seriesId, seasonNumber, episodeNumber) DO UPDATE SET
                   name = excluded.name,
                   streamUrl = excluded.streamUrl,
                   xtreamEpisodeId = COALESCE(excluded.xtreamEpisodeId, episodes.xtreamEpisodeId),
                   plot = COALESCE(excluded.plot, episodes.plot),
                   thumbnailUrl = COALESCE(excluded.thumbnailUrl, episodes.thumbnailUrl),
                   containerExtension = COALESCE(excluded.containerExtension, episodes.containerExtension)",
            )?;
            for ep in episodes {
                stmt.execute(params![
                    ep.series_id,
                    ep.name,
                    ep.stream_url,
                    ep.season_number,
                    ep.episode_number,
                    ep.xtream_episode_id,
                    ep.plot,
                    ep.thumbnail_url,
                    ep.container_extension,
                    ep.tmdb_episode_id,
                    ep.tmdb_name,
                    ep.tmdb_overview,
                    ep.tmdb_still_path,
                    ep.tmdb_air_date,
                    ep.tmdb_vote_average.map(|v| v as f64),
                    ep.tmdb_runtime,
                    ep.duration,
                    ep.video_codec,
                    ep.audio_codec,
                    ep.resolution,
                    ep.added_at,
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_episodes_by_series(&self, series_id: i64) -> Result<Vec<Episode>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, seriesId, name, streamUrl, seasonNumber, episodeNumber, xtreamEpisodeId, plot, thumbnailUrl, containerExtension, tmdbEpisodeId, tmdbName, tmdbOverview, tmdbStillPath, tmdbAirDate, tmdbVoteAverage, tmdbRuntime, duration, videoCodec, audioCodec, resolution, addedAt
                 FROM episodes WHERE seriesId = ?1 ORDER BY seasonNumber ASC, episodeNumber ASC",
            )?;
            let rows = stmt.query_map(params![series_id], row_to_episode)?;
            rows.collect()
        })
    }

    pub fn get_episodes_by_season(&self, series_id: i64, season: i32) -> Result<Vec<Episode>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, seriesId, name, streamUrl, seasonNumber, episodeNumber, xtreamEpisodeId, plot, thumbnailUrl, containerExtension, tmdbEpisodeId, tmdbName, tmdbOverview, tmdbStillPath, tmdbAirDate, tmdbVoteAverage, tmdbRuntime, duration, videoCodec, audioCodec, resolution, addedAt
                 FROM episodes WHERE seriesId = ?1 AND seasonNumber = ?2 ORDER BY episodeNumber ASC",
            )?;
            let rows = stmt.query_map(params![series_id, season], row_to_episode)?;
            rows.collect()
        })
    }

    // =========================================================================
    // EPG Programs
    // =========================================================================

    pub fn insert_epg_programs_batch(&self, programs: &[EpgProgram]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO epg_programs (channelId, epgChannelId, title, description, startTime, endTime, category, iconUrl, rating, episode, hasCatchup, catchupUrl, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            )?;
            for p in programs {
                stmt.execute(params![
                    p.channel_id,
                    p.epg_channel_id,
                    p.title,
                    p.description,
                    p.start_time,
                    p.end_time,
                    p.category,
                    p.icon_url,
                    p.rating,
                    p.episode,
                    p.has_catchup as i64,
                    p.catchup_url,
                    p.added_at,
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_current_epg_program(&self, channel_id: i64, now_ms: i64) -> Result<Option<EpgProgram>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, channelId, epgChannelId, title, description, startTime, endTime, category, iconUrl, rating, episode, hasCatchup, catchupUrl, addedAt
                 FROM epg_programs WHERE channelId = ?1 AND startTime <= ?2 AND endTime > ?2
                 ORDER BY startTime DESC LIMIT 1",
                params![channel_id, now_ms],
                |row| {
                    Ok(EpgProgram {
                        id: row.get(0)?,
                        channel_id: row.get(1)?,
                        epg_channel_id: row.get(2)?,
                        title: row.get(3)?,
                        description: row.get(4)?,
                        start_time: row.get(5)?,
                        end_time: row.get(6)?,
                        category: row.get(7)?,
                        icon_url: row.get(8)?,
                        rating: row.get(9)?,
                        episode: row.get(10)?,
                        has_catchup: row.get::<_, i64>(11)? != 0,
                        catchup_url: row.get(12)?,
                        added_at: row.get(13)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn get_epg_for_channel_range(
        &self,
        channel_id: i64,
        from_ms: i64,
        to_ms: i64,
    ) -> Result<Vec<EpgProgram>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, channelId, epgChannelId, title, description, startTime, endTime, category, iconUrl, rating, episode, hasCatchup, catchupUrl, addedAt
                 FROM epg_programs WHERE channelId = ?1 AND endTime > ?2 AND startTime < ?3
                 ORDER BY startTime ASC",
            )?;
            let rows = stmt.query_map(params![channel_id, from_ms, to_ms], |row| {
                Ok(EpgProgram {
                    id: row.get(0)?,
                    channel_id: row.get(1)?,
                    epg_channel_id: row.get(2)?,
                    title: row.get(3)?,
                    description: row.get(4)?,
                    start_time: row.get(5)?,
                    end_time: row.get(6)?,
                    category: row.get(7)?,
                    icon_url: row.get(8)?,
                    rating: row.get(9)?,
                    episode: row.get(10)?,
                    has_catchup: row.get::<_, i64>(11)? != 0,
                    catchup_url: row.get(12)?,
                    added_at: row.get(13)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn delete_epg_older_than(&self, cutoff_ms: i64) -> Result<usize> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM epg_programs WHERE endTime < ?1",
                params![cutoff_ms],
            )
        })
    }

    // =========================================================================
    // Favorites & FavoriteCategories
    // =========================================================================

    pub fn add_favorite(&self, fav: &Favorite) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO favorites (profileId, contentType, contentId, title, posterUrl, category, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(profileId, contentType, contentId) DO UPDATE SET
                   title = excluded.title,
                   posterUrl = excluded.posterUrl,
                   category = excluded.category",
                params![
                    fav.profile_id,
                    fav.content_type.as_str(),
                    fav.content_id,
                    fav.title,
                    fav.poster_url,
                    fav.category,
                    fav.added_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn remove_favorite(
        &self,
        profile_id: i64,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM favorites WHERE profileId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![profile_id, content_type.as_str(), content_id],
            )?;
            Ok(())
        })
    }

    pub fn get_favorite(
        &self,
        profile_id: i64,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<Option<Favorite>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, profileId, contentType, contentId, title, posterUrl, category, addedAt
                 FROM favorites WHERE profileId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![profile_id, content_type.as_str(), content_id],
                row_to_favorite,
            )
            .optional()
        })
    }

    pub fn get_favorites_by_profile(&self, profile_id: i64) -> Result<Vec<Favorite>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, contentType, contentId, title, posterUrl, category, addedAt
                 FROM favorites WHERE profileId = ?1 ORDER BY addedAt DESC",
            )?;
            let rows = stmt.query_map(params![profile_id], row_to_favorite)?;
            rows.collect()
        })
    }

    pub fn get_all_favorites(&self) -> Result<Vec<Favorite>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, contentType, contentId, title, posterUrl, category, addedAt
                 FROM favorites ORDER BY addedAt DESC",
            )?;
            let rows = stmt.query_map([], row_to_favorite)?;
            rows.collect()
        })
    }

    pub fn add_favorite_category(&self, fc: &FavoriteCategory) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO favorite_categories (profileId, categoryType, categoryName, addedAt)
                 VALUES (?1, ?2, ?3, ?4)",
                params![fc.profile_id, fc.category_type, fc.category_name, fc.added_at],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn remove_favorite_category(
        &self,
        profile_id: i64,
        category_type: &str,
        category_name: &str,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM favorite_categories WHERE profileId = ?1 AND categoryType = ?2 AND categoryName = ?3",
                params![profile_id, category_type, category_name],
            )?;
            Ok(())
        })
    }

    pub fn get_favorite_categories(
        &self,
        profile_id: i64,
        category_type: Option<&str>,
    ) -> Result<Vec<FavoriteCategory>> {
        self.with_conn(|conn| {
            if let Some(ct) = category_type {
                let mut stmt = conn.prepare(
                    "SELECT id, profileId, categoryType, categoryName, addedAt FROM favorite_categories
                     WHERE profileId = ?1 AND categoryType = ?2 ORDER BY addedAt DESC",
                )?;
                let rows = stmt.query_map(params![profile_id, ct], |row| {
                    Ok(FavoriteCategory {
                        id: row.get(0)?,
                        profile_id: row.get(1)?,
                        category_type: row.get(2)?,
                        category_name: row.get(3)?,
                        added_at: row.get(4)?,
                    })
                })?;
                rows.collect()
            } else {
                let mut stmt = conn.prepare(
                    "SELECT id, profileId, categoryType, categoryName, addedAt FROM favorite_categories
                     WHERE profileId = ?1 ORDER BY addedAt DESC",
                )?;
                let rows = stmt.query_map(params![profile_id], |row| {
                    Ok(FavoriteCategory {
                        id: row.get(0)?,
                        profile_id: row.get(1)?,
                        category_type: row.get(2)?,
                        category_name: row.get(3)?,
                        added_at: row.get(4)?,
                    })
                })?;
                rows.collect()
            }
        })
    }

    // =========================================================================
    // WatchProgress & WatchState
    // =========================================================================

    pub fn upsert_watch_progress(&self, wp: &WatchProgress) -> Result<i64> {
        let is_completed =
            wp.is_completed || WatchProgress::compute_is_completed(wp.position, wp.duration);
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO watch_progress (profileId, contentType, contentId, seriesId, season, episode, position, duration, isCompleted, lastWatchedAt, createdAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT(profileId, contentType, contentId) DO UPDATE SET
                   seriesId = COALESCE(excluded.seriesId, watch_progress.seriesId),
                   season = COALESCE(excluded.season, watch_progress.season),
                   episode = COALESCE(excluded.episode, watch_progress.episode),
                   position = excluded.position,
                   duration = excluded.duration,
                   isCompleted = excluded.isCompleted,
                   lastWatchedAt = excluded.lastWatchedAt",
                params![
                    wp.profile_id,
                    wp.content_type.as_str(),
                    wp.content_id,
                    wp.series_id,
                    wp.season,
                    wp.episode,
                    wp.position,
                    wp.duration,
                    is_completed as i64,
                    wp.last_watched_at,
                    wp.created_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_watch_progress(
        &self,
        profile_id: i64,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<Option<WatchProgress>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, profileId, contentType, contentId, seriesId, season, episode, position, duration, isCompleted, lastWatchedAt, createdAt
                 FROM watch_progress WHERE profileId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![profile_id, content_type.as_str(), content_id],
                row_to_watch_progress,
            )
            .optional()
        })
    }

    pub fn get_resumable_watch_progress(&self, profile_id: i64) -> Result<Vec<WatchProgress>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, contentType, contentId, seriesId, season, episode, position, duration, isCompleted, lastWatchedAt, createdAt
                 FROM watch_progress
                 WHERE profileId = ?1 AND isCompleted = 0 AND duration > 0
                   AND ((duration <= ?2 AND position > 0) OR (duration > ?2 AND position >= ?3))
                 ORDER BY lastWatchedAt DESC",
            )?;
            let rows = stmt.query_map(
                params![profile_id, SHORT_CONTENT_MS, MIN_RESUME_MS],
                row_to_watch_progress,
            )?;
            rows.collect()
        })
    }

    pub fn get_all_watch_progress(&self) -> Result<Vec<WatchProgress>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, contentType, contentId, seriesId, season, episode, position, duration, isCompleted, lastWatchedAt, createdAt
                 FROM watch_progress ORDER BY lastWatchedAt DESC",
            )?;
            let rows = stmt.query_map([], row_to_watch_progress)?;
            rows.collect()
        })
    }

    pub fn delete_watch_progress(
        &self,
        profile_id: i64,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM watch_progress WHERE profileId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![profile_id, content_type.as_str(), content_id],
            )?;
            Ok(())
        })
    }

    pub fn delete_watch_progress_for_series(&self, profile_id: i64, series_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM watch_progress
                 WHERE profileId = ?1
                   AND ((contentType = 'SERIES' AND contentId = ?2)
                     OR (contentType = 'EPISODE' AND seriesId = ?2))",
                params![profile_id, series_id],
            )?;
            Ok(())
        })
    }

    pub fn upsert_watch_state(&self, ws: &WatchState) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO watch_states (profileId, contentType, contentId, position, duration, progress, isCompleted, seriesId, seasonNumber, episodeNumber, title, thumbnailUrl, lastWatchedAt, createdAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                 ON CONFLICT(profileId, contentType, contentId) DO UPDATE SET
                   position = excluded.position,
                   duration = excluded.duration,
                   progress = excluded.progress,
                   isCompleted = excluded.isCompleted,
                   seriesId = COALESCE(excluded.seriesId, watch_states.seriesId),
                   seasonNumber = COALESCE(excluded.seasonNumber, watch_states.seasonNumber),
                   episodeNumber = COALESCE(excluded.episodeNumber, watch_states.episodeNumber),
                   title = COALESCE(excluded.title, watch_states.title),
                   thumbnailUrl = COALESCE(excluded.thumbnailUrl, watch_states.thumbnailUrl),
                   lastWatchedAt = excluded.lastWatchedAt",
                params![
                    ws.profile_id,
                    ws.content_type.as_str(),
                    ws.content_id,
                    ws.position,
                    ws.duration,
                    ws.progress as f64,
                    ws.is_completed as i64,
                    ws.series_id,
                    ws.season_number,
                    ws.episode_number,
                    ws.title,
                    ws.thumbnail_url,
                    ws.last_watched_at,
                    ws.created_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_watch_state(
        &self,
        profile_id: i64,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<Option<WatchState>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, profileId, contentType, contentId, position, duration, progress, isCompleted, seriesId, seasonNumber, episodeNumber, title, thumbnailUrl, lastWatchedAt, createdAt
                 FROM watch_states WHERE profileId = ?1 AND contentType = ?2 AND contentId = ?3",
                params![profile_id, content_type.as_str(), content_id],
                |row| {
                    let ct: String = row.get(2)?;
                    Ok(WatchState {
                        id: row.get(0)?,
                        profile_id: row.get(1)?,
                        content_type: ContentType::from_str_lossy(&ct),
                        content_id: row.get(3)?,
                        position: row.get(4)?,
                        duration: row.get(5)?,
                        progress: row.get::<_, f64>(6)? as f32,
                        is_completed: row.get::<_, i64>(7)? != 0,
                        series_id: row.get(8)?,
                        season_number: row.get(9)?,
                        episode_number: row.get(10)?,
                        title: row.get(11)?,
                        thumbnail_url: row.get(12)?,
                        last_watched_at: row.get(13)?,
                        created_at: row.get(14)?,
                    })
                },
            )
            .optional()
        })
    }

    // =========================================================================
    // Recently Watched Channels
    // =========================================================================

    pub fn record_recently_watched_channel(&self, channel_id: i64, watched_at: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO recently_watched_channels (channelId, watchedAt) VALUES (?1, ?2)
                 ON CONFLICT(channelId) DO UPDATE SET watchedAt = excluded.watchedAt",
                params![channel_id, watched_at],
            )?;
            Ok(())
        })
    }

    pub fn get_recently_watched_channels(
        &self,
        since_ms: i64,
        limit: usize,
    ) -> Result<Vec<RecentlyWatchedChannel>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT channelId, watchedAt FROM recently_watched_channels
                 WHERE watchedAt >= ?1 ORDER BY watchedAt DESC LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![since_ms, limit as i64], |row| {
                Ok(RecentlyWatchedChannel {
                    channel_id: row.get(0)?,
                    watched_at: row.get(1)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn prune_recently_watched_channels(&self, older_than_ms: i64) -> Result<usize> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM recently_watched_channels WHERE watchedAt < ?1",
                params![older_than_ms],
            )
        })
    }

    // =========================================================================
    // CustomGroups & GroupItems
    // =========================================================================

    pub fn insert_custom_group(&self, g: &CustomGroup) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO custom_groups (profileId, name, description, coverUrl, color, autoPlayNext, loopPlayback, displayOrder, createdAt, updatedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    g.profile_id,
                    g.name,
                    g.description,
                    g.cover_url,
                    g.color,
                    g.auto_play_next as i64,
                    g.loop_playback as i64,
                    g.display_order,
                    g.created_at,
                    g.updated_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_custom_groups_by_profile(&self, profile_id: i64) -> Result<Vec<CustomGroup>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, name, description, coverUrl, color, autoPlayNext, loopPlayback, displayOrder, createdAt, updatedAt
                 FROM custom_groups WHERE profileId = ?1 ORDER BY displayOrder ASC, name ASC",
            )?;
            let rows = stmt.query_map(params![profile_id], row_to_custom_group)?;
            rows.collect()
        })
    }

    pub fn get_all_custom_groups(&self) -> Result<Vec<CustomGroup>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, name, description, coverUrl, color, autoPlayNext, loopPlayback, displayOrder, createdAt, updatedAt
                 FROM custom_groups ORDER BY displayOrder ASC, name ASC",
            )?;
            let rows = stmt.query_map([], row_to_custom_group)?;
            rows.collect()
        })
    }

    pub fn get_custom_group_by_name(
        &self,
        profile_id: i64,
        name: &str,
    ) -> Result<Option<CustomGroup>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, profileId, name, description, coverUrl, color, autoPlayNext, loopPlayback, displayOrder, createdAt, updatedAt
                 FROM custom_groups WHERE profileId = ?1 AND name = ?2 LIMIT 1",
                params![profile_id, name],
                row_to_custom_group,
            )
            .optional()
        })
    }

    pub fn delete_custom_group(&self, id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM custom_groups WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    pub fn upsert_group_item(&self, item: &GroupItem) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO group_items (groupId, contentType, contentId, displayOrder, title, subtitle, posterUrl, streamUrl, isWatched, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(groupId, contentType, contentId) DO UPDATE SET
                   displayOrder = excluded.displayOrder,
                   title = excluded.title,
                   subtitle = excluded.subtitle,
                   posterUrl = excluded.posterUrl,
                   streamUrl = excluded.streamUrl,
                   isWatched = excluded.isWatched",
                params![
                    item.group_id,
                    item.content_type.as_str(),
                    item.content_id,
                    item.display_order,
                    item.title,
                    item.subtitle,
                    item.poster_url,
                    item.stream_url,
                    item.is_watched as i64,
                    item.added_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_group_items(&self, group_id: i64) -> Result<Vec<GroupItem>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, groupId, contentType, contentId, displayOrder, title, subtitle, posterUrl, streamUrl, isWatched, addedAt
                 FROM group_items WHERE groupId = ?1 ORDER BY displayOrder ASC, id ASC",
            )?;
            let rows = stmt.query_map(params![group_id], |row| {
                let ct: String = row.get(2)?;
                Ok(GroupItem {
                    id: row.get(0)?,
                    group_id: row.get(1)?,
                    content_type: ContentType::from_str_lossy(&ct),
                    content_id: row.get(3)?,
                    display_order: row.get(4)?,
                    title: row.get(5)?,
                    subtitle: row.get(6)?,
                    poster_url: row.get(7)?,
                    stream_url: row.get(8)?,
                    is_watched: row.get::<_, i64>(9)? != 0,
                    added_at: row.get(10)?,
                })
            })?;
            rows.collect()
        })
    }

    // =========================================================================
    // DownloadedContent
    // =========================================================================

    pub fn insert_downloaded_content(&self, d: &DownloadedContent) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO downloaded_content (contentType, contentId, title, posterUrl, downloadedAt, downloadSize, cacheKey, streamUrl, seriesId, seriesName, seasonNumber, episodeNumber, downloadProgress, isComplete)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    d.content_type.as_str(),
                    d.content_id,
                    d.title,
                    d.poster_url,
                    d.downloaded_at,
                    d.download_size,
                    d.cache_key,
                    d.stream_url,
                    d.series_id,
                    d.series_name,
                    d.season_number,
                    d.episode_number,
                    d.download_progress,
                    d.is_complete as i64,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_all_downloaded_content(&self) -> Result<Vec<DownloadedContent>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, contentType, contentId, title, posterUrl, downloadedAt, downloadSize, cacheKey, streamUrl, seriesId, seriesName, seasonNumber, episodeNumber, downloadProgress, isComplete
                 FROM downloaded_content ORDER BY downloadedAt DESC",
            )?;
            let rows = stmt.query_map([], |row| {
                let ct: String = row.get(1)?;
                Ok(DownloadedContent {
                    id: row.get(0)?,
                    content_type: ContentType::from_str_lossy(&ct),
                    content_id: row.get(2)?,
                    title: row.get(3)?,
                    poster_url: row.get(4)?,
                    downloaded_at: row.get(5)?,
                    download_size: row.get(6)?,
                    cache_key: row.get(7)?,
                    stream_url: row.get(8)?,
                    series_id: row.get(9)?,
                    series_name: row.get(10)?,
                    season_number: row.get(11)?,
                    episode_number: row.get(12)?,
                    download_progress: row.get(13)?,
                    is_complete: row.get::<_, i64>(14)? != 0,
                })
            })?;
            rows.collect()
        })
    }

    pub fn update_download_progress(
        &self,
        id: i64,
        progress: i32,
        download_size: i64,
        is_complete: bool,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE downloaded_content SET downloadProgress = ?1, downloadSize = ?2, isComplete = ?3 WHERE id = ?4",
                params![progress, download_size, is_complete as i64, id],
            )?;
            Ok(())
        })
    }

    pub fn delete_downloaded_content(&self, id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM downloaded_content WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    // =========================================================================
    // TMDBCache
    // =========================================================================

    pub fn upsert_tmdb_cache(&self, c: &TmdbCache) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO tmdb_cache (searchQuery, mediaType, tmdbId, title, originalTitle, posterPath, backdropPath, overview, releaseDate, voteAverage, popularity, confidence, fetchedAt, expiresAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                 ON CONFLICT(searchQuery, mediaType) DO UPDATE SET
                   tmdbId = excluded.tmdbId,
                   title = excluded.title,
                   originalTitle = excluded.originalTitle,
                   posterPath = excluded.posterPath,
                   backdropPath = excluded.backdropPath,
                   overview = excluded.overview,
                   releaseDate = excluded.releaseDate,
                   voteAverage = excluded.voteAverage,
                   popularity = excluded.popularity,
                   confidence = excluded.confidence,
                   fetchedAt = excluded.fetchedAt,
                   expiresAt = excluded.expiresAt",
                params![
                    c.search_query,
                    c.media_type.as_str(),
                    c.tmdb_id,
                    c.title,
                    c.original_title,
                    c.poster_path,
                    c.backdrop_path,
                    c.overview,
                    c.release_date,
                    c.vote_average.map(|v| v as f64),
                    c.popularity.map(|v| v as f64),
                    c.confidence as f64,
                    c.fetched_at,
                    c.expires_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_tmdb_cache(
        &self,
        search_query: &str,
        media_type: TmdbMediaType,
        now_ms: i64,
    ) -> Result<Option<TmdbCache>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, searchQuery, mediaType, tmdbId, title, originalTitle, posterPath, backdropPath, overview, releaseDate, voteAverage, popularity, confidence, fetchedAt, expiresAt
                 FROM tmdb_cache WHERE searchQuery = ?1 AND mediaType = ?2 AND expiresAt > ?3 LIMIT 1",
                params![search_query, media_type.as_str(), now_ms],
                |row| {
                    let mt: String = row.get(2)?;
                    Ok(TmdbCache {
                        id: row.get(0)?,
                        search_query: row.get(1)?,
                        media_type: TmdbMediaType::from_str_lossy(&mt),
                        tmdb_id: row.get(3)?,
                        title: row.get(4)?,
                        original_title: row.get(5)?,
                        poster_path: row.get(6)?,
                        backdrop_path: row.get(7)?,
                        overview: row.get(8)?,
                        release_date: row.get(9)?,
                        vote_average: row.get::<_, Option<f64>>(10)?.map(|v| v as f32),
                        popularity: row.get::<_, Option<f64>>(11)?.map(|v| v as f32),
                        confidence: row.get::<_, f64>(12)? as f32,
                        fetched_at: row.get(13)?,
                        expires_at: row.get(14)?,
                    })
                },
            )
            .optional()
        })
    }

    // =========================================================================
    // UserTaste
    // =========================================================================

    pub fn insert_user_taste(&self, ut: &UserTaste) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO user_taste (profileId, contentType, tmdbId, title, posterPath, year, status, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    ut.profile_id,
                    ut.content_type.as_str(),
                    ut.tmdb_id,
                    ut.title,
                    ut.poster_path,
                    ut.year,
                    ut.status.as_str(),
                    ut.added_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_user_taste_by_profile(&self, profile_id: i64) -> Result<Vec<UserTaste>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, profileId, contentType, tmdbId, title, posterPath, year, status, addedAt
                 FROM user_taste WHERE profileId = ?1 ORDER BY addedAt DESC",
            )?;
            let rows = stmt.query_map(params![profile_id], |row| {
                let ct: String = row.get(2)?;
                let st: String = row.get(7)?;
                Ok(UserTaste {
                    id: row.get(0)?,
                    profile_id: row.get(1)?,
                    content_type: ContentType::from_str_lossy(&ct),
                    tmdb_id: row.get(3)?,
                    title: row.get(4)?,
                    poster_path: row.get(5)?,
                    year: row.get(6)?,
                    status: TasteStatus::from_str_lossy(&st),
                    added_at: row.get(8)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn delete_user_taste(&self, id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM user_taste WHERE id = ?1", params![id])?;
            Ok(())
        })
    }

    // =========================================================================
    // HomeSessionCache
    // =========================================================================

    pub fn set_home_session_cache(&self, key: &str, value_json: &str, updated_at: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO home_session_cache (key, valueJson, updatedAt) VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET valueJson = excluded.valueJson, updatedAt = excluded.updatedAt",
                params![key, value_json, updated_at],
            )?;
            Ok(())
        })
    }

    pub fn get_home_session_cache(&self, key: &str) -> Result<Option<HomeSessionCache>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT key, valueJson, updatedAt FROM home_session_cache WHERE key = ?1",
                params![key],
                |row| {
                    Ok(HomeSessionCache {
                        key: row.get(0)?,
                        value_json: row.get(1)?,
                        updated_at: row.get(2)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn clear_home_session_cache(&self) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM home_session_cache", [])?;
            Ok(())
        })
    }

    // =========================================================================
    // MediaSegments
    // =========================================================================

    pub fn insert_media_segment(&self, seg: &MediaSegment) -> Result<i64> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO media_segments (contentType, type, contentId, seriesId, seasonNumber, episodeNumber, tmdbId, imdbId, startMs, endMs, durationMs, source, confidence, fingerprint, createdAt, updatedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
                params![
                    seg.content_type.as_str(),
                    seg.segment_type.as_str(),
                    seg.content_id,
                    seg.series_id,
                    seg.season_number,
                    seg.episode_number,
                    seg.tmdb_id,
                    seg.imdb_id,
                    seg.start_ms,
                    seg.end_ms,
                    seg.duration_ms,
                    seg.source.as_str(),
                    seg.confidence as f64,
                    seg.fingerprint,
                    seg.created_at,
                    seg.updated_at,
                ],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    pub fn get_media_segments_for_content(
        &self,
        content_type: ContentType,
        content_id: i64,
    ) -> Result<Vec<MediaSegment>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, contentType, type, contentId, seriesId, seasonNumber, episodeNumber, tmdbId, imdbId, startMs, endMs, durationMs, source, confidence, fingerprint, createdAt, updatedAt
                 FROM media_segments WHERE contentType = ?1 AND contentId = ?2 ORDER BY startMs ASC",
            )?;
            let rows = stmt.query_map(params![content_type.as_str(), content_id], |row| {
                let ct: String = row.get(1)?;
                let st: String = row.get(2)?;
                let src: String = row.get(12)?;
                Ok(MediaSegment {
                    id: row.get(0)?,
                    content_type: ContentType::from_str_lossy(&ct),
                    segment_type: SegmentType::from_str_lossy(&st),
                    content_id: row.get(3)?,
                    series_id: row.get(4)?,
                    season_number: row.get(5)?,
                    episode_number: row.get(6)?,
                    tmdb_id: row.get(7)?,
                    imdb_id: row.get(8)?,
                    start_ms: row.get(9)?,
                    end_ms: row.get(10)?,
                    duration_ms: row.get(11)?,
                    source: SegmentSource::from_str_lossy(&src),
                    confidence: row.get::<_, f64>(13)? as f32,
                    fingerprint: row.get(14)?,
                    created_at: row.get(15)?,
                    updated_at: row.get(16)?,
                })
            })?;
            rows.collect()
        })
    }

    // =========================================================================
    // Serie A
    // =========================================================================

    pub fn upsert_serie_a_matches_batch(&self, matches: &[SerieAMatch]) -> Result<()> {
        self.with_tx(|tx| {
            let mut stmt = tx.prepare_cached(
                "INSERT INTO serie_a_matches (id, utcDateMillis, status, matchday, homeName, homeShortName, homeTla, homeCrest, awayName, awayShortName, awayTla, awayCrest, homeScore, awayScore, lastUpdated)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
                 ON CONFLICT(id) DO UPDATE SET
                   utcDateMillis = excluded.utcDateMillis,
                   status = excluded.status,
                   matchday = excluded.matchday,
                   homeName = excluded.homeName,
                   homeShortName = excluded.homeShortName,
                   homeTla = excluded.homeTla,
                   homeCrest = excluded.homeCrest,
                   awayName = excluded.awayName,
                   awayShortName = excluded.awayShortName,
                   awayTla = excluded.awayTla,
                   awayCrest = excluded.awayCrest,
                   homeScore = excluded.homeScore,
                   awayScore = excluded.awayScore,
                   lastUpdated = excluded.lastUpdated",
            )?;
            for m in matches {
                stmt.execute(params![
                    m.id,
                    m.utc_date_millis,
                    m.status,
                    m.matchday,
                    m.home_name,
                    m.home_short_name,
                    m.home_tla,
                    m.home_crest,
                    m.away_name,
                    m.away_short_name,
                    m.away_tla,
                    m.away_crest,
                    m.home_score,
                    m.away_score,
                    m.last_updated,
                ])?;
            }
            Ok(())
        })
    }

    pub fn get_serie_a_matches(&self) -> Result<Vec<SerieAMatch>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, utcDateMillis, status, matchday, homeName, homeShortName, homeTla, homeCrest, awayName, awayShortName, awayTla, awayCrest, homeScore, awayScore, lastUpdated
                 FROM serie_a_matches ORDER BY utcDateMillis ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                Ok(SerieAMatch {
                    id: row.get(0)?,
                    utc_date_millis: row.get(1)?,
                    status: row.get(2)?,
                    matchday: row.get(3)?,
                    home_name: row.get(4)?,
                    home_short_name: row.get(5)?,
                    home_tla: row.get(6)?,
                    home_crest: row.get(7)?,
                    away_name: row.get(8)?,
                    away_short_name: row.get(9)?,
                    away_tla: row.get(10)?,
                    away_crest: row.get(11)?,
                    home_score: row.get(12)?,
                    away_score: row.get(13)?,
                    last_updated: row.get(14)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn upsert_serie_a_team_channel(&self, tc: &SerieATeamChannel) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO serie_a_team_channels (teamTla, channelStreamUrl, teamShortName, channelName, savedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(teamTla, channelStreamUrl) DO UPDATE SET
                   teamShortName = excluded.teamShortName,
                   channelName = excluded.channelName,
                   savedAt = excluded.savedAt",
                params![
                    tc.team_tla,
                    tc.channel_stream_url,
                    tc.team_short_name,
                    tc.channel_name,
                    tc.saved_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_serie_a_team_channels(&self, team_tla: &str) -> Result<Vec<SerieATeamChannel>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT teamTla, channelStreamUrl, teamShortName, channelName, savedAt
                 FROM serie_a_team_channels WHERE teamTla = ?1 ORDER BY channelName ASC",
            )?;
            let rows = stmt.query_map(params![team_tla], |row| {
                Ok(SerieATeamChannel {
                    team_tla: row.get(0)?,
                    channel_stream_url: row.get(1)?,
                    team_short_name: row.get(2)?,
                    channel_name: row.get(3)?,
                    saved_at: row.get(4)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn upsert_serie_a_team_scan(&self, scan: &SerieATeamScan) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO serie_a_team_scan (teamTla, scannedAt, channelsCount, playlistFingerprint)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(teamTla) DO UPDATE SET
                   scannedAt = excluded.scannedAt,
                   channelsCount = excluded.channelsCount,
                   playlistFingerprint = excluded.playlistFingerprint",
                params![
                    scan.team_tla,
                    scan.scanned_at,
                    scan.channels_count,
                    scan.playlist_fingerprint,
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_serie_a_team_scan(&self, team_tla: &str) -> Result<Option<SerieATeamScan>> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT teamTla, scannedAt, channelsCount, playlistFingerprint
                 FROM serie_a_team_scan WHERE teamTla = ?1",
                params![team_tla],
                |row| {
                    Ok(SerieATeamScan {
                        team_tla: row.get(0)?,
                        scanned_at: row.get(1)?,
                        channels_count: row.get(2)?,
                        playlist_fingerprint: row.get(3)?,
                    })
                },
            )
            .optional()
        })
    }

    pub fn clear_serie_a_team_channels(&self, team_tla: &str) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM serie_a_team_channels WHERE teamTla = ?1",
                params![team_tla],
            )?;
            Ok(())
        })
    }

    pub fn delete_old_serie_a_matches(&self, before_ms: i64) -> Result<usize> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM serie_a_matches WHERE utcDateMillis < ?1",
                params![before_ms],
            )
        })
    }

    pub fn get_serie_a_matches_window(&self, from_ms: i64, to_ms: i64) -> Result<Vec<SerieAMatch>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, utcDateMillis, status, matchday, homeName, homeShortName, homeTla, homeCrest, awayName, awayShortName, awayTla, awayCrest, homeScore, awayScore, lastUpdated
                 FROM serie_a_matches
                 WHERE utcDateMillis BETWEEN ?1 AND ?2
                 ORDER BY utcDateMillis ASC",
            )?;
            let rows = stmt.query_map(params![from_ms, to_ms], |row| {
                Ok(SerieAMatch {
                    id: row.get(0)?,
                    utc_date_millis: row.get(1)?,
                    status: row.get(2)?,
                    matchday: row.get(3)?,
                    home_name: row.get(4)?,
                    home_short_name: row.get(5)?,
                    home_tla: row.get(6)?,
                    home_crest: row.get(7)?,
                    away_name: row.get(8)?,
                    away_short_name: row.get(9)?,
                    away_tla: row.get(10)?,
                    away_crest: row.get(11)?,
                    home_score: row.get(12)?,
                    away_score: row.get(13)?,
                    last_updated: row.get(14)?,
                })
            })?;
            rows.collect()
        })
    }

    pub fn get_dazn_event_channels(&self) -> Result<Vec<Channel>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt
                 FROM channels
                 WHERE isHidden = 0
                   AND LOWER(name) LIKE '%dazn 1%'
                   AND LOWER(name) NOT GLOB '*dazn 1[0-9]*'
                   AND (LOWER(category) LIKE '%dazn hermes%' OR LOWER(category) LIKE '%dazn kali%')
                 ORDER BY name ASC",
            )?;
            let rows = stmt.query_map([], row_to_channel)?;
            rows.collect()
        })
    }

    pub fn get_channels_fingerprint(&self) -> Result<String> {
        self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*), COALESCE(MAX(id), 0), COALESCE(SUM(LENGTH(name)), 0) FROM channels WHERE isHidden = 0",
                [],
                |row| {
                    let count: i64 = row.get(0)?;
                    let max_id: i64 = row.get(1)?;
                    let len_sum: i64 = row.get(2)?;
                    Ok(format!("{count}|{max_id}|{len_sum}"))
                },
            )
        })
    }

    pub fn get_channels_by_stream_urls(&self, urls: &[String]) -> Result<Vec<Channel>> {
        if urls.is_empty() {
            return Ok(Vec::new());
        }
        self.with_conn(|conn| {
            let mut result = Vec::new();
            for chunk in urls.chunks(400) {
                let placeholders: Vec<String> =
                    (1..=chunk.len()).map(|i| format!("?{i}")).collect();
                let sql = format!(
                    "SELECT id, playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt
                     FROM channels WHERE isHidden = 0 AND streamUrl IN ({})",
                    placeholders.join(",")
                );
                let mut stmt = conn.prepare(&sql)?;
                let mut rows = stmt.query(rusqlite::params_from_iter(chunk.iter()))?;
                while let Some(row) = rows.next()? {
                    result.push(row_to_channel(row)?);
                }
            }
            Ok(result)
        })
    }

    // =========================================================================
    // Global FTS5 Search
    // =========================================================================

    pub fn search_channels_fts(&self, query: &str, limit: usize) -> Result<Vec<Channel>> {
        let Some(match_expr) = build_fts_match_query(query) else {
            return Ok(Vec::new());
        };
        self.with_conn(|conn| {
            let sql = format!(
                "SELECT c.id, c.playlistId, c.name, c.streamUrl, c.logoUrl, c.category, c.categoryId, c.xtreamStreamId, c.xtreamEpgChannelId, c.streamType, c.containerExtension, c.hasCatchup, c.catchupDays, c.catchupSource, c.displayOrder, c.isHidden, c.addedAt
                 FROM channels c
                 JOIN fts_channel f ON f.rowid = c.id
                 WHERE fts_channel MATCH ?1 AND c.isHidden = 0
                 ORDER BY f.rank LIMIT ?2"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![match_expr, limit as i64], row_to_channel)?;
            let results: Vec<Channel> = rows.collect::<Result<Vec<_>>>()?;
            if !results.is_empty() {
                return Ok(results);
            }
            let like = format!("%{}%", query.trim());
            let fallback_sql = format!(
                "SELECT {CHANNEL_COLS} FROM channels WHERE isHidden = 0 AND (name LIKE ?1 OR category LIKE ?1) ORDER BY name ASC LIMIT ?2"
            );
            let mut fb_stmt = conn.prepare(&fallback_sql)?;
            let fb_rows = fb_stmt.query_map(params![like, limit as i64], row_to_channel)?;
            fb_rows.collect()
        })
    }

    pub fn search_movies_fts(&self, query: &str, limit: usize) -> Result<Vec<Movie>> {
        let Some(match_expr) = build_fts_match_query(query) else {
            return Ok(Vec::new());
        };
        self.with_conn(|conn| {
            let sql =
                "SELECT m.id, m.playlistId, m.name, m.cleanName, m.groupKey, m.streamCount, m.streamUrl, m.logoUrl, m.category, m.categoryId, m.trendingCategory, m.xtreamStreamId, m.xtreamPlot, m.xtreamBackdropUrl, m.xtreamCast, m.xtreamDirector, m.xtreamGenre, m.xtreamRating, m.xtreamYoutubeTrailer, m.containerExtension, m.tmdbId, m.tmdbPosterPath, m.tmdbBackdropPath, m.tmdbTitle, m.tmdbOriginalTitle, m.tmdbOverview, m.tmdbReleaseDate, m.tmdbVoteAverage, m.tmdbVoteCount, m.tmdbPopularity, m.tmdbGenres, m.tmdbRuntime, m.tmdbCast, m.tmdbDirector, m.tmdbCastJson, m.tmdbCrewJson, m.tmdbImdbId, m.tmdbTrailerKey, m.tmdbAgeRating, m.tmdbAgeRatingCheckedAt, m.tmdbLogoPath, m.tmdbLogoOptionsJson, m.duration, m.videoCodec, m.audioCodec, m.resolution, m.year, m.isHidden, m.addedAt, m.tmdbLastFetchAt, m.playlistOrder, m.omdbImdbRating, m.omdbRottenTomatoesScore, m.omdbMetacriticScore, m.omdbAudienceScore, m.omdbLastFetchAt
                 FROM movies m
                 JOIN fts_movie f ON f.rowid = m.id
                 WHERE fts_movie MATCH ?1 AND m.isHidden = 0
                 ORDER BY f.rank LIMIT ?2";
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map(params![match_expr, limit as i64], row_to_movie)?;
            let results: Vec<Movie> = rows.collect::<Result<Vec<_>>>()?;
            if !results.is_empty() {
                return Ok(results);
            }
            let like = format!("%{}%", query.trim());
            let fallback_sql = format!(
                "SELECT {MOVIE_COLS} FROM movies WHERE isHidden = 0 AND (name LIKE ?1 OR cleanName LIKE ?1 OR category LIKE ?1) ORDER BY name ASC LIMIT ?2"
            );
            let mut fb_stmt = conn.prepare(&fallback_sql)?;
            let fb_rows = fb_stmt.query_map(params![like, limit as i64], row_to_movie)?;
            fb_rows.collect()
        })
    }

    pub fn search_series_fts(&self, query: &str, limit: usize) -> Result<Vec<Series>> {
        let Some(match_expr) = build_fts_match_query(query) else {
            return Ok(Vec::new());
        };
        self.with_conn(|conn| {
            let sql =
                "SELECT s.id, s.playlistId, s.name, s.logoUrl, s.category, s.categoryId, s.trendingCategory, s.xtreamSeriesId, s.xtreamPlot, s.xtreamBackdropUrl, s.xtreamCast, s.xtreamDirector, s.xtreamGenre, s.xtreamRating, s.tmdbId, s.tmdbImdbId, s.tmdbPosterPath, s.tmdbBackdropPath, s.tmdbName, s.tmdbOriginalName, s.tmdbOverview, s.tmdbFirstAirDate, s.tmdbVoteAverage, s.tmdbVoteCount, s.tmdbPopularity, s.tmdbGenres, s.tmdbNumberOfSeasons, s.tmdbNumberOfEpisodes, s.tmdbCast, s.tmdbCastJson, s.tmdbCrewJson, s.tmdbStatus, s.tmdbTrailerKey, s.tmdbAgeRating, s.tmdbAgeRatingCheckedAt, s.tmdbLogoPath, s.tmdbLogoOptionsJson, s.seasonCount, s.episodeCount, s.isHidden, s.addedAt, s.tmdbLastFetchAt, s.playlistOrder, s.year, s.latestEpisodeAddedAt, s.latestEpisodeSeason, s.latestEpisodeNumber, s.episodesLastFetchedAt, s.omdbImdbRating, s.omdbRottenTomatoesScore, s.omdbMetacriticScore, s.omdbAudienceScore, s.omdbLastFetchAt
                 FROM series s
                 JOIN fts_series f ON f.rowid = s.id
                 WHERE fts_series MATCH ?1 AND s.isHidden = 0
                 ORDER BY f.rank LIMIT ?2";
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map(params![match_expr, limit as i64], row_to_series)?;
            let results: Vec<Series> = rows.collect::<Result<Vec<_>>>()?;
            if !results.is_empty() {
                return Ok(results);
            }
            let like = format!("%{}%", query.trim());
            let fallback_sql = format!(
                "SELECT {SERIES_COLS} FROM series WHERE isHidden = 0 AND (name LIKE ?1 OR category LIKE ?1) ORDER BY name ASC LIMIT ?2"
            );
            let mut fb_stmt = conn.prepare(&fallback_sql)?;
            let fb_rows = fb_stmt.query_map(params![like, limit as i64], row_to_series)?;
            fb_rows.collect()
        })
    }

    pub fn search_fts(&self, query: &str, limit_per_type: usize) -> Result<FtsSearchResults> {
        Ok(FtsSearchResults {
            channels: self.search_channels_fts(query, limit_per_type)?,
            movies: self.search_movies_fts(query, limit_per_type)?,
            series: self.search_series_fts(query, limit_per_type)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_playlist() -> Playlist {
        Playlist {
            id: 0,
            name: "Test IPTV".to_string(),
            playlist_type: "xtream".to_string(),
            url: "http://example.com".to_string(),
            username: Some("user".to_string()),
            password: Some("pass".to_string()),
            epg_url: None,
            is_enabled: true,
            last_updated: 1000,
            channel_count: 0,
            movie_count: 0,
            series_count: 0,
            created_at: 1000,
        }
    }

    #[test]
    fn schema_creates_all_25_tables_and_fts5() {
        let db = Database::open_in_memory().expect("open_in_memory");
        let expected_tables = [
            "playlists",
            "profiles",
            "categories",
            "channels",
            "movies",
            "movie_categories",
            "series",
            "episodes",
            "stream_providers",
            "epg_programs",
            "favorites",
            "favorite_categories",
            "watch_progress",
            "watch_states",
            "recently_watched_channels",
            "custom_groups",
            "group_items",
            "downloaded_content",
            "tmdb_cache",
            "user_taste",
            "home_session_cache",
            "media_segments",
            "serie_a_matches",
            "serie_a_team_channels",
            "serie_a_team_scan",
            "fts_channel",
            "fts_movie",
            "fts_series",
        ];

        db.with_conn(|conn| {
            for table in expected_tables {
                let count: i64 = conn.query_row(
                    "SELECT count(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    params![table],
                    |r| r.get(0),
                )?;
                assert_eq!(count, 1, "missing table: {table}");
            }
            Ok(())
        })
        .unwrap();
    }

    #[test]
    fn fts5_triggers_and_global_search_work() {
        let db = Database::open_in_memory().unwrap();
        let pid = db.insert_playlist(&sample_playlist()).unwrap();

        let ch = Channel {
            id: 0,
            playlist_id: pid,
            name: "Sky Sport Uno HD".to_string(),
            stream_url: "http://stream/1".to_string(),
            logo_url: None,
            category: Some("Sport".to_string()),
            category_id: None,
            xtream_stream_id: Some(10),
            xtream_epg_channel_id: None,
            stream_type: StreamType::Live,
            container_extension: None,
            has_catchup: false,
            catchup_days: 0,
            catchup_source: None,
            display_order: 0,
            is_hidden: false,
            added_at: 1000,
        };
        let ch_id = db.insert_channel(&ch).unwrap();
        assert!(ch_id > 0);

        let movie = Movie {
            id: 0,
            playlist_id: pid,
            name: "Inception (2010) 4K".to_string(),
            clean_name: Some("Inception".to_string()),
            group_key: Some("inception_2010".to_string()),
            stream_count: 1,
            stream_url: "http://stream/m1".to_string(),
            logo_url: None,
            category: Some("Sci-Fi".to_string()),
            category_id: None,
            trending_category: None,
            xtream_stream_id: Some(20),
            xtream_plot: None,
            xtream_backdrop_url: None,
            xtream_cast: None,
            xtream_director: None,
            xtream_genre: None,
            xtream_rating: None,
            xtream_youtube_trailer: None,
            container_extension: Some("mkv".to_string()),
            tmdb_id: None,
            tmdb_poster_path: None,
            tmdb_backdrop_path: None,
            tmdb_title: None,
            tmdb_original_title: None,
            tmdb_overview: None,
            tmdb_release_date: None,
            tmdb_vote_average: None,
            tmdb_vote_count: None,
            tmdb_popularity: None,
            tmdb_genres: None,
            tmdb_runtime: None,
            tmdb_cast: None,
            tmdb_director: None,
            tmdb_cast_json: None,
            tmdb_crew_json: None,
            tmdb_imdb_id: None,
            tmdb_trailer_key: None,
            tmdb_age_rating: None,
            tmdb_age_rating_checked_at: None,
            tmdb_logo_path: None,
            tmdb_logo_options_json: None,
            duration: None,
            video_codec: None,
            audio_codec: None,
            resolution: None,
            year: Some(2010),
            is_hidden: false,
            added_at: 1000,
            tmdb_last_fetch_at: None,
            playlist_order: 1,
            omdb_imdb_rating: None,
            omdb_rotten_tomatoes_score: None,
            omdb_metacritic_score: None,
            omdb_audience_score: None,
            omdb_last_fetch_at: None,
        };
        db.insert_movie(&movie).unwrap();

        let res = db.search_fts("Sky", 10).unwrap();
        assert_eq!(res.channels.len(), 1);
        assert_eq!(res.channels[0].name, "Sky Sport Uno HD");

        let res_m = db.search_fts("Incep", 10).unwrap();
        assert_eq!(res_m.movies.len(), 1);
        assert_eq!(res_m.movies[0].clean_name.as_deref(), Some("Inception"));

        db.rebuild_fts().unwrap();
        let res_m2 = db.search_fts("Incep", 10).unwrap();
        assert_eq!(res_m2.movies.len(), 1);
    }

    #[test]
    fn watch_progress_resumable_and_completed_rules() {
        let db = Database::open_in_memory().unwrap();
        let pid = db
            .insert_profile(&Profile {
                id: 0,
                name: "Gianmarco".to_string(),
                avatar_index: 0,
                avatar_color: "#8B5CF6".to_string(),
                playlist_id: None,
                is_default: true,
                is_last_used: true,
                selected_genres: None,
                created_at: 1000,
                last_used_at: 1000,
            })
            .unwrap();

        // Below 15s threshold -> not resumable
        db.upsert_watch_progress(&WatchProgress {
            id: 0,
            profile_id: pid,
            content_type: ContentType::Movie,
            content_id: 1,
            series_id: None,
            season: None,
            episode: None,
            position: 10_000,
            duration: 3_600_000,
            is_completed: false,
            last_watched_at: 1000,
            created_at: 1000,
        })
        .unwrap();
        assert!(db.get_resumable_watch_progress(pid).unwrap().is_empty());

        // Above 15s -> resumable
        db.upsert_watch_progress(&WatchProgress {
            id: 0,
            profile_id: pid,
            content_type: ContentType::Movie,
            content_id: 2,
            series_id: None,
            season: None,
            episode: None,
            position: 60_000,
            duration: 3_600_000,
            is_completed: false,
            last_watched_at: 2000,
            created_at: 1000,
        })
        .unwrap();
        let resumable = db.get_resumable_watch_progress(pid).unwrap();
        assert_eq!(resumable.len(), 1);
        assert_eq!(resumable[0].content_id, 2);

        // > 95% -> auto completed
        assert!(WatchProgress::compute_is_completed(960_000, 1_000_000));
        // <= 6 min remaining -> auto completed
        assert!(WatchProgress::compute_is_completed(6_900_000, 7_200_000));

        // Series + Episode progress removed together by delete_watch_progress_for_series
        db.upsert_watch_progress(&WatchProgress {
            id: 0,
            profile_id: pid,
            content_type: ContentType::Episode,
            content_id: 101,
            series_id: Some(77),
            season: Some(1),
            episode: Some(2),
            position: 45_000,
            duration: 1_800_000,
            is_completed: false,
            last_watched_at: 3000,
            created_at: 3000,
        })
        .unwrap();
        assert_eq!(db.get_resumable_watch_progress(pid).unwrap().len(), 2);
        db.delete_watch_progress_for_series(pid, 77).unwrap();
        let after = db.get_resumable_watch_progress(pid).unwrap();
        assert_eq!(after.len(), 1);
        assert_eq!(after[0].content_id, 2);
    }

    #[test]
    fn series_tmdb_omdb_trending_and_serie_a_channels_dao() {
        let db = Database::open_in_memory().unwrap();
        let pl_id = db
            .insert_playlist(&Playlist {
                id: 0,
                name: "Test".to_string(),
                playlist_type: "xtream".to_string(),
                url: "http://example.com".to_string(),
                username: None,
                password: None,
                epg_url: None,
                is_enabled: true,
                last_updated: 0,
                channel_count: 0,
                movie_count: 0,
                series_count: 0,
                created_at: 1000,
            })
            .unwrap();

        let s_ids = db
            .insert_series_batch(&[Series {
                id: 0,
                playlist_id: pl_id,
                name: "Breaking Bad".to_string(),
                logo_url: None,
                category: Some("Drama".to_string()),
                category_id: None,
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
                season_count: 5,
                episode_count: 62,
                is_hidden: false,
                added_at: 1000,
                tmdb_last_fetch_at: None,
                playlist_order: 0,
                year: Some(2008),
                latest_episode_added_at: None,
                latest_episode_season: None,
                latest_episode_number: None,
                episodes_last_fetched_at: None,
                omdb_imdb_rating: None,
                omdb_rotten_tomatoes_score: None,
                omdb_metacritic_score: None,
                omdb_audience_score: None,
                omdb_last_fetch_at: None,
                trending_category: None,
            }])
            .unwrap();

        let mut s = db.get_series_by_id(s_ids[0]).unwrap().unwrap();
        s.tmdb_id = Some(1396);
        s.tmdb_imdb_id = Some("tt0903747".to_string());
        s.tmdb_original_name = Some("Breaking Bad".to_string());
        s.tmdb_logo_path = Some("/bb_logo.png".to_string());
        db.update_series_tmdb(&s).unwrap();
        db.update_series_omdb(s.id, Some("9.5"), Some(96), Some(87), Some(98))
            .unwrap();
        db.update_series_trending(
            s.id,
            "Serie Popolari",
            999.0,
            Some(1396),
            Some("/p.jpg"),
            Some("/b.jpg"),
            Some(8.9),
            Some("Overview"),
            Some("2008-01-20"),
        )
        .unwrap();

        let loaded = db.get_series_by_id(s.id).unwrap().unwrap();
        assert_eq!(loaded.tmdb_id, Some(1396));
        assert_eq!(loaded.omdb_imdb_rating.as_deref(), Some("9.5"));
        assert_eq!(loaded.omdb_audience_score, Some(98));
        assert_eq!(db.get_trending_series(10).unwrap().len(), 1);

        db.insert_channels_batch(&[
            Channel {
                id: 0,
                playlist_id: pl_id,
                name: "DAZN 1 HD".to_string(),
                stream_url: "http://stream/dazn1".to_string(),
                logo_url: None,
                category: Some("DAZN Hermes".to_string()),
                category_id: None,
                xtream_stream_id: None,
                xtream_epg_channel_id: None,
                stream_type: StreamType::Live,
                container_extension: None,
                has_catchup: false,
                catchup_days: 0,
                catchup_source: None,
                display_order: 0,
                is_hidden: false,
                added_at: 1000,
            },
            Channel {
                id: 0,
                playlist_id: pl_id,
                name: "DAZN 10".to_string(),
                stream_url: "http://stream/dazn10".to_string(),
                logo_url: None,
                category: Some("DAZN Hermes".to_string()),
                category_id: None,
                xtream_stream_id: None,
                xtream_epg_channel_id: None,
                stream_type: StreamType::Live,
                container_extension: None,
                has_catchup: false,
                catchup_days: 0,
                catchup_source: None,
                display_order: 1,
                is_hidden: false,
                added_at: 1000,
            },
        ])
        .unwrap();
        let dazn1 = db.get_dazn_event_channels().unwrap();
        assert_eq!(dazn1.len(), 1);
        assert_eq!(dazn1[0].name, "DAZN 1 HD");
        assert!(db.get_channels_fingerprint().unwrap().starts_with("2|"));
    }

    #[test]
    fn movie_categories_union_counts_and_refresh() {
        let db = Database::open_in_memory().unwrap();
        let pid = db.insert_playlist(&sample_playlist()).unwrap();

        db.upsert_categories_batch(&[
            Category {
                id: 0,
                playlist_id: pid,
                name: "Azione".to_string(),
                category_type: CategoryType::Movie,
                external_id: Some("1".to_string()),
                display_order: 0,
                is_hidden: false,
                is_expanded: true,
                icon_url: None,
                item_count: 0,
            },
            Category {
                id: 0,
                playlist_id: pid,
                name: "Saga Matrix".to_string(),
                category_type: CategoryType::Movie,
                external_id: Some("2".to_string()),
                display_order: 1,
                is_hidden: false,
                is_expanded: true,
                icon_url: None,
                item_count: 0,
            },
        ])
        .unwrap();

        let movie = Movie {
            id: 0,
            playlist_id: pid,
            name: "The Matrix (1999)".to_string(),
            clean_name: Some("The Matrix".to_string()),
            group_key: Some("the_matrix_1999".to_string()),
            stream_count: 1,
            stream_url: "http://stream/matrix".to_string(),
            logo_url: None,
            category: Some("Azione".to_string()),
            category_id: Some("1".to_string()),
            trending_category: None,
            xtream_stream_id: Some(100),
            xtream_plot: None,
            xtream_backdrop_url: None,
            xtream_cast: None,
            xtream_director: None,
            xtream_genre: None,
            xtream_rating: None,
            xtream_youtube_trailer: None,
            container_extension: Some("mkv".to_string()),
            tmdb_id: None,
            tmdb_poster_path: None,
            tmdb_backdrop_path: None,
            tmdb_title: None,
            tmdb_original_title: None,
            tmdb_overview: None,
            tmdb_release_date: None,
            tmdb_vote_average: None,
            tmdb_vote_count: None,
            tmdb_popularity: None,
            tmdb_genres: None,
            tmdb_runtime: None,
            tmdb_cast: None,
            tmdb_director: None,
            tmdb_cast_json: None,
            tmdb_crew_json: None,
            tmdb_imdb_id: None,
            tmdb_trailer_key: None,
            tmdb_age_rating: None,
            tmdb_age_rating_checked_at: None,
            tmdb_logo_path: None,
            tmdb_logo_options_json: None,
            duration: None,
            video_codec: None,
            audio_codec: None,
            resolution: None,
            year: Some(1999),
            is_hidden: false,
            added_at: 1000,
            tmdb_last_fetch_at: None,
            playlist_order: 0,
            omdb_imdb_rating: None,
            omdb_rotten_tomatoes_score: None,
            omdb_metacritic_score: None,
            omdb_audience_score: None,
            omdb_last_fetch_at: None,
        };
        let movie_id = db.insert_movie(&movie).unwrap();

        db.insert_movie_category(&MovieCategory {
            id: 0,
            movie_id,
            playlist_id: pid,
            category: "Saga Matrix".to_string(),
            category_id: Some("2".to_string()),
            added_at: 1000,
        })
        .unwrap();

        let cats = db
            .get_categories_by_type(pid, CategoryType::Movie, false)
            .unwrap();
        let azione = cats.iter().find(|c| c.name == "Azione").unwrap();
        let saga = cats.iter().find(|c| c.name == "Saga Matrix").unwrap();
        assert_eq!(azione.item_count, 1);
        assert_eq!(saga.item_count, 1);

        db.refresh_category_item_counts(pid).unwrap();

        db.with_conn(|conn| {
            let saga_count: i32 = conn.query_row(
                "SELECT itemCount FROM categories WHERE playlistId = ?1 AND type = 'MOVIE' AND name = 'Saga Matrix'",
                params![pid],
                |r| r.get(0),
            )?;
            let azione_count: i32 = conn.query_row(
                "SELECT itemCount FROM categories WHERE playlistId = ?1 AND type = 'MOVIE' AND name = 'Azione'",
                params![pid],
                |r| r.get(0),
            )?;
            assert_eq!(saga_count, 1);
            assert_eq!(azione_count, 1);
            Ok(())
        })
        .unwrap();
    }
}
