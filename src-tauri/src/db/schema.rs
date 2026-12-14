use rusqlite::{Connection, Result};

pub fn init_schema(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS playlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            url TEXT NOT NULL,
            username TEXT,
            password TEXT,
            epgUrl TEXT,
            isEnabled INTEGER NOT NULL DEFAULT 1,
            lastUpdated INTEGER NOT NULL,
            channelCount INTEGER NOT NULL DEFAULT 0,
            movieCount INTEGER NOT NULL DEFAULT 0,
            seriesCount INTEGER NOT NULL DEFAULT 0,
            createdAt INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            name TEXT NOT NULL,
            avatarIndex INTEGER NOT NULL DEFAULT 0,
            avatarColor TEXT NOT NULL DEFAULT '#8B5CF6',
            playlistId INTEGER,
            isDefault INTEGER NOT NULL DEFAULT 0,
            isLastUsed INTEGER NOT NULL DEFAULT 0,
            selectedGenres TEXT,
            createdAt INTEGER NOT NULL,
            lastUsedAt INTEGER NOT NULL,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_profiles_playlistId ON profiles(playlistId);

        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            playlistId INTEGER NOT NULL,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            externalId TEXT,
            displayOrder INTEGER NOT NULL DEFAULT 0,
            isHidden INTEGER NOT NULL DEFAULT 0,
            isExpanded INTEGER NOT NULL DEFAULT 1,
            iconUrl TEXT,
            itemCount INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_categories_playlistId ON categories(playlistId);
        CREATE INDEX IF NOT EXISTS idx_categories_type ON categories(type);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_playlist_type_name ON categories(playlistId, type, name);

        CREATE TABLE IF NOT EXISTS channels (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            playlistId INTEGER NOT NULL,
            name TEXT NOT NULL,
            streamUrl TEXT NOT NULL,
            logoUrl TEXT,
            category TEXT,
            categoryId TEXT,
            xtreamStreamId INTEGER,
            xtreamEpgChannelId TEXT,
            streamType TEXT NOT NULL DEFAULT 'LIVE',
            containerExtension TEXT,
            hasCatchup INTEGER NOT NULL DEFAULT 0,
            catchupDays INTEGER NOT NULL DEFAULT 0,
            catchupSource TEXT,
            displayOrder INTEGER NOT NULL DEFAULT 0,
            isHidden INTEGER NOT NULL DEFAULT 0,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_channels_playlistId ON channels(playlistId);
        CREATE INDEX IF NOT EXISTS idx_channels_category ON channels(category);
        CREATE INDEX IF NOT EXISTS idx_channels_name ON channels(name);

        CREATE TABLE IF NOT EXISTS movies (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            playlistId INTEGER NOT NULL,
            name TEXT NOT NULL,
            cleanName TEXT,
            groupKey TEXT,
            streamCount INTEGER NOT NULL DEFAULT 1,
            streamUrl TEXT NOT NULL,
            logoUrl TEXT,
            category TEXT,
            categoryId TEXT,
            trendingCategory TEXT,
            xtreamStreamId INTEGER,
            xtreamPlot TEXT,
            xtreamBackdropUrl TEXT,
            xtreamCast TEXT,
            xtreamDirector TEXT,
            xtreamGenre TEXT,
            xtreamRating TEXT,
            xtreamYoutubeTrailer TEXT,
            containerExtension TEXT,
            tmdbId INTEGER,
            tmdbPosterPath TEXT,
            tmdbBackdropPath TEXT,
            tmdbTitle TEXT,
            tmdbOriginalTitle TEXT,
            tmdbOverview TEXT,
            tmdbReleaseDate TEXT,
            tmdbVoteAverage REAL,
            tmdbVoteCount INTEGER,
            tmdbPopularity REAL,
            tmdbGenres TEXT,
            tmdbRuntime INTEGER,
            tmdbCast TEXT,
            tmdbDirector TEXT,
            tmdbCastJson TEXT,
            tmdbCrewJson TEXT,
            tmdbImdbId TEXT,
            tmdbTrailerKey TEXT,
            tmdbAgeRating TEXT,
            tmdbAgeRatingCheckedAt INTEGER,
            tmdbLogoPath TEXT,
            tmdbLogoOptionsJson TEXT,
            duration INTEGER,
            videoCodec TEXT,
            audioCodec TEXT,
            resolution TEXT,
            year INTEGER,
            isHidden INTEGER NOT NULL DEFAULT 0,
            addedAt INTEGER NOT NULL,
            tmdbLastFetchAt INTEGER,
            playlistOrder INTEGER NOT NULL DEFAULT 0,
            omdbImdbRating TEXT,
            omdbRottenTomatoesScore INTEGER,
            omdbMetacriticScore INTEGER,
            omdbAudienceScore INTEGER,
            omdbLastFetchAt INTEGER,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_movies_playlistId ON movies(playlistId);
        CREATE INDEX IF NOT EXISTS idx_movies_category ON movies(category);
        CREATE INDEX IF NOT EXISTS idx_movies_name ON movies(name);
        CREATE INDEX IF NOT EXISTS idx_movies_tmdbId ON movies(tmdbId);
        CREATE INDEX IF NOT EXISTS idx_movies_trendingCategory ON movies(trendingCategory);
        CREATE INDEX IF NOT EXISTS idx_movies_isHidden ON movies(isHidden);
        CREATE INDEX IF NOT EXISTS idx_movies_addedAt ON movies(addedAt);
        CREATE INDEX IF NOT EXISTS idx_movies_playlistOrder ON movies(playlistOrder);
        CREATE INDEX IF NOT EXISTS idx_movies_groupKey ON movies(groupKey);
        CREATE INDEX IF NOT EXISTS idx_movies_playlist_groupKey ON movies(playlistId, groupKey);
        CREATE INDEX IF NOT EXISTS idx_movies_tmdbImdbId ON movies(tmdbImdbId);
        CREATE INDEX IF NOT EXISTS idx_movies_playlist_cat_hidden ON movies(playlistId, category, isHidden);
        CREATE INDEX IF NOT EXISTS idx_movies_trending_hidden ON movies(trendingCategory, isHidden);
        CREATE INDEX IF NOT EXISTS idx_movies_cat_hidden_name ON movies(category, isHidden, name);
        CREATE INDEX IF NOT EXISTS idx_movies_hidden_name ON movies(isHidden, name);

        CREATE TABLE IF NOT EXISTS movie_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            movieId INTEGER NOT NULL,
            playlistId INTEGER NOT NULL,
            category TEXT NOT NULL,
            categoryId TEXT,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (movieId) REFERENCES movies(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_movie_categories_movieId ON movie_categories(movieId);
        CREATE INDEX IF NOT EXISTS idx_movie_categories_category ON movie_categories(category);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_movie_categories_movie_cat ON movie_categories(movieId, category);
        CREATE INDEX IF NOT EXISTS idx_movie_categories_playlist_cat ON movie_categories(playlistId, category);

        CREATE TABLE IF NOT EXISTS series (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            playlistId INTEGER NOT NULL,
            name TEXT NOT NULL,
            logoUrl TEXT,
            category TEXT,
            categoryId TEXT,
            trendingCategory TEXT,
            xtreamSeriesId INTEGER,
            xtreamPlot TEXT,
            xtreamBackdropUrl TEXT,
            xtreamCast TEXT,
            xtreamDirector TEXT,
            xtreamGenre TEXT,
            xtreamRating TEXT,
            tmdbId INTEGER,
            tmdbImdbId TEXT,
            tmdbPosterPath TEXT,
            tmdbBackdropPath TEXT,
            tmdbName TEXT,
            tmdbOriginalName TEXT,
            tmdbOverview TEXT,
            tmdbFirstAirDate TEXT,
            tmdbVoteAverage REAL,
            tmdbVoteCount INTEGER,
            tmdbPopularity REAL,
            tmdbGenres TEXT,
            tmdbNumberOfSeasons INTEGER,
            tmdbNumberOfEpisodes INTEGER,
            tmdbCast TEXT,
            tmdbCastJson TEXT,
            tmdbCrewJson TEXT,
            tmdbStatus TEXT,
            tmdbTrailerKey TEXT,
            tmdbAgeRating TEXT,
            tmdbAgeRatingCheckedAt INTEGER,
            tmdbLogoPath TEXT,
            tmdbLogoOptionsJson TEXT,
            seasonCount INTEGER NOT NULL DEFAULT 0,
            episodeCount INTEGER NOT NULL DEFAULT 0,
            isHidden INTEGER NOT NULL DEFAULT 0,
            addedAt INTEGER NOT NULL,
            tmdbLastFetchAt INTEGER,
            playlistOrder INTEGER NOT NULL DEFAULT 0,
            year INTEGER,
            latestEpisodeAddedAt INTEGER,
            latestEpisodeSeason INTEGER,
            latestEpisodeNumber INTEGER,
            episodesLastFetchedAt INTEGER,
            omdbImdbRating TEXT,
            omdbRottenTomatoesScore INTEGER,
            omdbMetacriticScore INTEGER,
            omdbAudienceScore INTEGER,
            omdbLastFetchAt INTEGER,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_series_playlistId ON series(playlistId);
        CREATE INDEX IF NOT EXISTS idx_series_category ON series(category);
        CREATE INDEX IF NOT EXISTS idx_series_name ON series(name);
        CREATE INDEX IF NOT EXISTS idx_series_tmdbId ON series(tmdbId);
        CREATE INDEX IF NOT EXISTS idx_series_trendingCategory ON series(trendingCategory);
        CREATE INDEX IF NOT EXISTS idx_series_isHidden ON series(isHidden);
        CREATE INDEX IF NOT EXISTS idx_series_addedAt ON series(addedAt);
        CREATE INDEX IF NOT EXISTS idx_series_playlistOrder ON series(playlistOrder);
        CREATE INDEX IF NOT EXISTS idx_series_playlist_cat_hidden ON series(playlistId, category, isHidden);
        CREATE INDEX IF NOT EXISTS idx_series_trending_hidden ON series(trendingCategory, isHidden);
        CREATE INDEX IF NOT EXISTS idx_series_cat_hidden_name ON series(category, isHidden, name);
        CREATE INDEX IF NOT EXISTS idx_series_hidden_name ON series(isHidden, name);

        CREATE TABLE IF NOT EXISTS episodes (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            seriesId INTEGER NOT NULL,
            name TEXT NOT NULL,
            streamUrl TEXT NOT NULL,
            seasonNumber INTEGER NOT NULL,
            episodeNumber INTEGER NOT NULL,
            xtreamEpisodeId INTEGER,
            plot TEXT,
            thumbnailUrl TEXT,
            containerExtension TEXT,
            tmdbEpisodeId INTEGER,
            tmdbName TEXT,
            tmdbOverview TEXT,
            tmdbStillPath TEXT,
            tmdbAirDate TEXT,
            tmdbVoteAverage REAL,
            tmdbRuntime INTEGER,
            duration INTEGER,
            videoCodec TEXT,
            audioCodec TEXT,
            resolution TEXT,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (seriesId) REFERENCES series(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_episodes_seriesId ON episodes(seriesId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_episodes_series_season_ep ON episodes(seriesId, seasonNumber, episodeNumber);

        CREATE TABLE IF NOT EXISTS stream_providers (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            movieId INTEGER,
            seriesId INTEGER,
            tmdbId INTEGER,
            playlistId INTEGER NOT NULL,
            streamUrl TEXT NOT NULL,
            originalName TEXT NOT NULL,
            category TEXT,
            categoryId TEXT,
            xtreamStreamId INTEGER,
            containerExtension TEXT,
            logoUrl TEXT,
            year INTEGER,
            quality TEXT NOT NULL DEFAULT 'UNKNOWN',
            qualityRank INTEGER NOT NULL DEFAULT 0,
            resolution TEXT,
            language TEXT,
            isExtended INTEGER NOT NULL DEFAULT 0,
            isHdr INTEGER NOT NULL DEFAULT 0,
            is4K INTEGER NOT NULL DEFAULT 0,
            durationSeconds INTEGER,
            providerName TEXT,
            playlistOrder INTEGER NOT NULL DEFAULT 0,
            isPrimary INTEGER NOT NULL DEFAULT 0,
            addedAt INTEGER NOT NULL,
            lastUsedAt INTEGER,
            detectedHeight INTEGER,
            detectedAt INTEGER,
            FOREIGN KEY (movieId) REFERENCES movies(id) ON DELETE CASCADE,
            FOREIGN KEY (seriesId) REFERENCES series(id) ON DELETE CASCADE,
            FOREIGN KEY (playlistId) REFERENCES playlists(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_stream_providers_movieId ON stream_providers(movieId);
        CREATE INDEX IF NOT EXISTS idx_stream_providers_seriesId ON stream_providers(seriesId);
        CREATE INDEX IF NOT EXISTS idx_stream_providers_playlistId ON stream_providers(playlistId);
        CREATE INDEX IF NOT EXISTS idx_stream_providers_tmdbId ON stream_providers(tmdbId);
        CREATE INDEX IF NOT EXISTS idx_stream_providers_movie_rank ON stream_providers(movieId, qualityRank);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_stream_providers_playlist_xtream ON stream_providers(playlistId, xtreamStreamId);

        CREATE TABLE IF NOT EXISTS epg_programs (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            channelId INTEGER NOT NULL,
            epgChannelId TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            startTime INTEGER NOT NULL,
            endTime INTEGER NOT NULL,
            category TEXT,
            iconUrl TEXT,
            rating TEXT,
            episode TEXT,
            hasCatchup INTEGER NOT NULL DEFAULT 0,
            catchupUrl TEXT,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (channelId) REFERENCES channels(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_epg_programs_channelId ON epg_programs(channelId);
        CREATE INDEX IF NOT EXISTS idx_epg_programs_startTime ON epg_programs(startTime);
        CREATE INDEX IF NOT EXISTS idx_epg_programs_endTime ON epg_programs(endTime);
        CREATE INDEX IF NOT EXISTS idx_epg_programs_channel_start ON epg_programs(channelId, startTime);

        CREATE TABLE IF NOT EXISTS favorites (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            contentType TEXT NOT NULL,
            contentId INTEGER NOT NULL,
            title TEXT NOT NULL,
            posterUrl TEXT,
            category TEXT,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_favorites_profileId ON favorites(profileId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_favorites_profile_content ON favorites(profileId, contentType, contentId);
        CREATE INDEX IF NOT EXISTS idx_favorites_profile_addedAt ON favorites(profileId, addedAt);

        CREATE TABLE IF NOT EXISTS favorite_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            categoryType TEXT NOT NULL,
            categoryName TEXT NOT NULL,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_favorite_categories_profileId ON favorite_categories(profileId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_favorite_categories_unique ON favorite_categories(profileId, categoryType, categoryName);

        CREATE TABLE IF NOT EXISTS watch_progress (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            contentType TEXT NOT NULL,
            contentId INTEGER NOT NULL,
            seriesId INTEGER,
            season INTEGER,
            episode INTEGER,
            position INTEGER NOT NULL DEFAULT 0,
            duration INTEGER NOT NULL DEFAULT 0,
            isCompleted INTEGER NOT NULL DEFAULT 0,
            lastWatchedAt INTEGER NOT NULL,
            createdAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_watch_progress_profileId ON watch_progress(profileId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_watch_progress_unique ON watch_progress(profileId, contentType, contentId);
        CREATE INDEX IF NOT EXISTS idx_watch_progress_profile_last ON watch_progress(profileId, lastWatchedAt);
        CREATE INDEX IF NOT EXISTS idx_watch_progress_seriesId ON watch_progress(seriesId);

        CREATE TABLE IF NOT EXISTS watch_states (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            contentType TEXT NOT NULL,
            contentId INTEGER NOT NULL,
            position INTEGER NOT NULL DEFAULT 0,
            duration INTEGER NOT NULL DEFAULT 0,
            progress REAL NOT NULL DEFAULT 0,
            isCompleted INTEGER NOT NULL DEFAULT 0,
            seriesId INTEGER,
            seasonNumber INTEGER,
            episodeNumber INTEGER,
            title TEXT,
            thumbnailUrl TEXT,
            lastWatchedAt INTEGER NOT NULL,
            createdAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_watch_states_profileId ON watch_states(profileId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_watch_states_unique ON watch_states(profileId, contentType, contentId);

        CREATE TABLE IF NOT EXISTS recently_watched_channels (
            channelId INTEGER PRIMARY KEY NOT NULL,
            watchedAt INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS custom_groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            name TEXT NOT NULL,
            description TEXT,
            coverUrl TEXT,
            color TEXT NOT NULL DEFAULT '#8B5CF6',
            autoPlayNext INTEGER NOT NULL DEFAULT 1,
            loopPlayback INTEGER NOT NULL DEFAULT 0,
            displayOrder INTEGER NOT NULL DEFAULT 0,
            createdAt INTEGER NOT NULL,
            updatedAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_custom_groups_profileId ON custom_groups(profileId);

        CREATE TABLE IF NOT EXISTS group_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            groupId INTEGER NOT NULL,
            contentType TEXT NOT NULL,
            contentId INTEGER NOT NULL,
            displayOrder INTEGER NOT NULL DEFAULT 0,
            title TEXT NOT NULL,
            subtitle TEXT,
            posterUrl TEXT,
            streamUrl TEXT,
            isWatched INTEGER NOT NULL DEFAULT 0,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (groupId) REFERENCES custom_groups(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_group_items_groupId ON group_items(groupId);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_group_items_unique ON group_items(groupId, contentType, contentId);

        CREATE TABLE IF NOT EXISTS downloaded_content (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            contentType TEXT NOT NULL,
            contentId INTEGER NOT NULL,
            title TEXT NOT NULL,
            posterUrl TEXT,
            downloadedAt INTEGER NOT NULL,
            downloadSize INTEGER NOT NULL DEFAULT 0,
            cacheKey TEXT NOT NULL,
            streamUrl TEXT NOT NULL,
            seriesId INTEGER,
            seriesName TEXT,
            seasonNumber INTEGER,
            episodeNumber INTEGER,
            downloadProgress INTEGER NOT NULL DEFAULT 0,
            isComplete INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS tmdb_cache (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            searchQuery TEXT NOT NULL,
            mediaType TEXT NOT NULL,
            tmdbId INTEGER NOT NULL,
            title TEXT NOT NULL,
            originalTitle TEXT,
            posterPath TEXT,
            backdropPath TEXT,
            overview TEXT,
            releaseDate TEXT,
            voteAverage REAL,
            popularity REAL,
            confidence REAL NOT NULL DEFAULT 0,
            fetchedAt INTEGER NOT NULL,
            expiresAt INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tmdb_cache_searchQuery ON tmdb_cache(searchQuery);
        CREATE INDEX IF NOT EXISTS idx_tmdb_cache_tmdbId ON tmdb_cache(tmdbId);
        CREATE INDEX IF NOT EXISTS idx_tmdb_cache_mediaType ON tmdb_cache(mediaType);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_tmdb_cache_unique ON tmdb_cache(searchQuery, mediaType);

        CREATE TABLE IF NOT EXISTS user_taste (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            profileId INTEGER NOT NULL,
            contentType TEXT NOT NULL,
            tmdbId INTEGER NOT NULL,
            title TEXT NOT NULL,
            posterPath TEXT,
            year INTEGER,
            status TEXT NOT NULL,
            addedAt INTEGER NOT NULL,
            FOREIGN KEY (profileId) REFERENCES profiles(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_user_taste_profileId ON user_taste(profileId);
        CREATE INDEX IF NOT EXISTS idx_user_taste_profile_type_status ON user_taste(profileId, contentType, status);

        CREATE TABLE IF NOT EXISTS home_session_cache (
            key TEXT PRIMARY KEY NOT NULL,
            valueJson TEXT NOT NULL,
            updatedAt INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS media_segments (
            id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
            contentType TEXT NOT NULL,
            type TEXT NOT NULL,
            contentId INTEGER,
            seriesId INTEGER,
            seasonNumber INTEGER,
            episodeNumber INTEGER,
            tmdbId INTEGER,
            imdbId TEXT,
            startMs INTEGER NOT NULL,
            endMs INTEGER,
            durationMs INTEGER NOT NULL,
            source TEXT NOT NULL,
            confidence REAL NOT NULL,
            fingerprint BLOB,
            createdAt INTEGER NOT NULL,
            updatedAt INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_media_segments_content ON media_segments(contentType, contentId, type);
        CREATE INDEX IF NOT EXISTS idx_media_segments_tmdb ON media_segments(contentType, tmdbId, type);
        CREATE INDEX IF NOT EXISTS idx_media_segments_imdb ON media_segments(imdbId, type);
        CREATE INDEX IF NOT EXISTS idx_media_segments_episode ON media_segments(seriesId, seasonNumber, episodeNumber, type);

        CREATE TABLE IF NOT EXISTS serie_a_matches (
            id INTEGER PRIMARY KEY NOT NULL,
            utcDateMillis INTEGER NOT NULL,
            status TEXT NOT NULL,
            matchday INTEGER,
            homeName TEXT NOT NULL,
            homeShortName TEXT NOT NULL,
            homeTla TEXT NOT NULL,
            homeCrest TEXT,
            awayName TEXT NOT NULL,
            awayShortName TEXT NOT NULL,
            awayTla TEXT NOT NULL,
            awayCrest TEXT,
            homeScore INTEGER,
            awayScore INTEGER,
            lastUpdated INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_serie_a_matches_utcDateMillis ON serie_a_matches(utcDateMillis);

        CREATE TABLE IF NOT EXISTS serie_a_team_channels (
            teamTla TEXT NOT NULL,
            channelStreamUrl TEXT NOT NULL,
            teamShortName TEXT NOT NULL DEFAULT '',
            channelName TEXT NOT NULL DEFAULT '',
            savedAt INTEGER NOT NULL,
            PRIMARY KEY (teamTla, channelStreamUrl)
        );

        CREATE TABLE IF NOT EXISTS serie_a_team_scan (
            teamTla TEXT PRIMARY KEY NOT NULL,
            scannedAt INTEGER NOT NULL,
            channelsCount INTEGER NOT NULL,
            playlistFingerprint TEXT NOT NULL
        );

        -- FTS5 Virtual Tables
        CREATE VIRTUAL TABLE IF NOT EXISTS fts_channel USING fts5(name, category, logoUrl UNINDEXED);
        CREATE VIRTUAL TABLE IF NOT EXISTS fts_movie USING fts5(name, category, logoUrl UNINDEXED);
        CREATE VIRTUAL TABLE IF NOT EXISTS fts_series USING fts5(name, category, logoUrl UNINDEXED);

        -- FTS5 Triggers for channels
        CREATE TRIGGER IF NOT EXISTS fts_channel_insert AFTER INSERT ON channels
        BEGIN
            INSERT INTO fts_channel(rowid, name, category, logoUrl)
            VALUES (new.id, new.name, COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_channel_update AFTER UPDATE ON channels
        BEGIN
            DELETE FROM fts_channel WHERE rowid = old.id;
            INSERT INTO fts_channel(rowid, name, category, logoUrl)
            VALUES (new.id, new.name, COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_channel_delete AFTER DELETE ON channels
        BEGIN
            DELETE FROM fts_channel WHERE rowid = old.id;
        END;

        -- FTS5 Triggers for movies
        CREATE TRIGGER IF NOT EXISTS fts_movie_insert AFTER INSERT ON movies
        BEGIN
            INSERT INTO fts_movie(rowid, name, category, logoUrl)
            VALUES (new.id, COALESCE(new.cleanName, new.name), COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_movie_update AFTER UPDATE ON movies
        BEGIN
            DELETE FROM fts_movie WHERE rowid = old.id;
            INSERT INTO fts_movie(rowid, name, category, logoUrl)
            VALUES (new.id, COALESCE(new.cleanName, new.name), COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_movie_delete AFTER DELETE ON movies
        BEGIN
            DELETE FROM fts_movie WHERE rowid = old.id;
        END;

        -- FTS5 Triggers for series
        CREATE TRIGGER IF NOT EXISTS fts_series_insert AFTER INSERT ON series
        BEGIN
            INSERT INTO fts_series(rowid, name, category, logoUrl)
            VALUES (new.id, new.name, COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_series_update AFTER UPDATE ON series
        BEGIN
            DELETE FROM fts_series WHERE rowid = old.id;
            INSERT INTO fts_series(rowid, name, category, logoUrl)
            VALUES (new.id, new.name, COALESCE(new.category, ''), COALESCE(new.logoUrl, ''));
        END;

        CREATE TRIGGER IF NOT EXISTS fts_series_delete AFTER DELETE ON series
        BEGIN
            DELETE FROM fts_series WHERE rowid = old.id;
        END;
        "#,
    )?;
    Ok(())
}

pub fn rebuild_fts(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        r#"
        DELETE FROM fts_channel;
        INSERT INTO fts_channel(rowid, name, category, logoUrl)
        SELECT id, name, COALESCE(category, ''), COALESCE(logoUrl, '') FROM channels;

        DELETE FROM fts_movie;
        INSERT INTO fts_movie(rowid, name, category, logoUrl)
        SELECT id, COALESCE(cleanName, name), COALESCE(category, ''), COALESCE(logoUrl, '') FROM movies;

        DELETE FROM fts_series;
        INSERT INTO fts_series(rowid, name, category, logoUrl)
        SELECT id, name, COALESCE(category, ''), COALESCE(logoUrl, '') FROM series;
        "#,
    )?;
    Ok(())
}
