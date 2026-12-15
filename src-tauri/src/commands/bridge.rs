use std::collections::HashSet;

use anyhow::Result;
use rusqlite::params;

use crate::cache::SessionCacheStore;
use crate::db::models::{
    CategoryType as DbCategoryType, Episode, Playlist, Series, StreamQuality as DbStreamQuality,
};
use crate::db::{now_millis, Database};
use crate::epg::{EpgChannelRef, EpgProgramDto, EpgStore};
use crate::iptv::name_parser::StreamQuality as ParserStreamQuality;
use crate::iptv::playlist_repo::{
    CategoryDto, CategoryType as RepoCategoryType, ChannelDto, EpisodeDto, PlaylistDto,
    PlaylistStore, SeriesDto,
};
use crate::iptv::unification::{MovieUnificationStore, UnifiedMovieGroup};

fn map_category_type(ct: RepoCategoryType) -> DbCategoryType {
    match ct {
        RepoCategoryType::LIVE_TV => DbCategoryType::LiveTv,
        RepoCategoryType::MOVIE => DbCategoryType::Movie,
        RepoCategoryType::SERIES => DbCategoryType::Series,
    }
}

fn map_quality(q: ParserStreamQuality) -> DbStreamQuality {
    match q {
        ParserStreamQuality::UHD_4K => DbStreamQuality::Uhd4k,
        ParserStreamQuality::UHD => DbStreamQuality::Uhd,
        ParserStreamQuality::FHD => DbStreamQuality::Fhd,
        ParserStreamQuality::HD => DbStreamQuality::Hd,
        ParserStreamQuality::SD => DbStreamQuality::Sd,
        ParserStreamQuality::AUTO => DbStreamQuality::Auto,
        ParserStreamQuality::UNKNOWN => DbStreamQuality::Unknown,
    }
}

fn playlist_to_dto(p: Playlist) -> PlaylistDto {
    PlaylistDto {
        id: p.id,
        name: p.name,
        url: p.url,
        playlist_type: p.playlist_type,
        username: p.username,
        password: p.password,
        epg_url: p.epg_url,
        enabled: p.is_enabled,
        last_updated: p.last_updated,
        channel_count: p.channel_count.max(0) as usize,
        movie_count: p.movie_count.max(0) as usize,
        series_count: p.series_count.max(0) as usize,
    }
}

fn series_to_dto(s: Series) -> SeriesDto {
    SeriesDto {
        id: s.id,
        playlist_id: s.playlist_id,
        name: s.name.clone(),
        clean_name: s.tmdb_name.unwrap_or(s.name),
        logo_url: s.logo_url,
        backdrop_url: s.xtream_backdrop_url,
        category: s.category.unwrap_or_else(|| "Uncategorized".to_string()),
        category_id: s.category_id,
        xtream_series_id: s.xtream_series_id.map(|id| id as i64),
        rating: s.xtream_rating,
        plot: s.xtream_plot,
        cast: s.xtream_cast,
        director: s.xtream_director,
        genre: s.xtream_genre,
        year: s.year,
        playlist_order: s.playlist_order,
        tmdb_id: s.tmdb_id.map(|id| id as i64),
        episodes_last_fetched_at: s.episodes_last_fetched_at,
    }
}

impl SessionCacheStore for Database {
    fn get_session_entry(&self, key: &str) -> Result<Option<(String, i64)>> {
        Ok(self
            .get_home_session_cache(key)?
            .map(|c| (c.value_json, c.updated_at)))
    }

    fn get_all_session_entries(&self) -> Result<Vec<(String, String, i64)>> {
        let rows = self.with_conn(|conn| {
            let mut stmt =
                conn.prepare("SELECT key, valueJson, updatedAt FROM home_session_cache")?;
            let mapped = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
            mapped.collect::<rusqlite::Result<Vec<_>>>()
        })?;
        Ok(rows)
    }

    fn put_session_entry(&self, key: &str, value_json: &str, updated_at: i64) -> Result<()> {
        self.set_home_session_cache(key, value_json, updated_at)?;
        Ok(())
    }

    fn remove_session_entry(&self, key: &str) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute("DELETE FROM home_session_cache WHERE key = ?1", params![key])?;
            Ok(())
        })?;
        Ok(())
    }

    fn clear_session_entries(&self) -> Result<()> {
        self.clear_home_session_cache()?;
        Ok(())
    }

    fn prune_older_than(&self, threshold_ms: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM home_session_cache WHERE updatedAt < ?1",
                params![threshold_ms],
            )?;
            Ok(())
        })?;
        Ok(())
    }
}

impl EpgStore for Database {
    fn get_all_channels(&self) -> Result<Vec<EpgChannelRef>> {
        let rows = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, xtreamStreamId, xtreamEpgChannelId FROM channels WHERE isHidden = 0",
            )?;
            let mapped = stmt.query_map([], |row| {
                let xid: Option<i32> = row.get(2)?;
                Ok(EpgChannelRef {
                    db_id: row.get(0)?,
                    name: row.get(1)?,
                    xtream_stream_id: xid.map(|v| v as i64),
                    xtream_epg_channel_id: row.get(3)?,
                })
            })?;
            mapped.collect::<rusqlite::Result<Vec<_>>>()
        })?;
        Ok(rows)
    }

    fn load_all_programs(&self) -> Result<Vec<EpgProgramDto>> {
        let rows = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT epgChannelId, title, description, startTime, endTime, category, iconUrl, episode
                 FROM epg_programs ORDER BY startTime ASC",
            )?;
            let mapped = stmt.query_map([], |row| {
                Ok(EpgProgramDto {
                    channel_id: row.get(0)?,
                    title: row.get(1)?,
                    description: row.get(2)?,
                    start_time: row.get(3)?,
                    end_time: row.get(4)?,
                    category: row.get(5)?,
                    icon_url: row.get(6)?,
                    episode: row.get(7)?,
                })
            })?;
            mapped.collect::<rusqlite::Result<Vec<_>>>()
        })?;
        Ok(rows)
    }

    fn replace_channel_programs(
        &self,
        db_channel_id: i64,
        epg_channel_id: &str,
        programs: &[EpgProgramDto],
    ) -> Result<()> {
        let now = now_millis();
        self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM epg_programs WHERE channelId = ?1",
                params![db_channel_id],
            )?;
            let mut stmt = tx.prepare_cached(
                "INSERT INTO epg_programs (channelId, epgChannelId, title, description, startTime, endTime, category, iconUrl, rating, episode, hasCatchup, catchupUrl, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, 0, NULL, ?10)",
            )?;
            for p in programs {
                stmt.execute(params![
                    db_channel_id,
                    epg_channel_id,
                    p.title,
                    p.description,
                    p.start_time,
                    p.end_time,
                    p.category,
                    p.icon_url,
                    p.episode,
                    now,
                ])?;
            }
            Ok(())
        })?;
        Ok(())
    }
}

fn persist_unified_movies_tx(
    tx: &rusqlite::Transaction<'_>,
    playlist_id: i64,
    groups: &[UnifiedMovieGroup],
) -> rusqlite::Result<usize> {
    let now = now_millis();
    let mut insert_movie_stmt = tx.prepare_cached(
        "INSERT INTO movies (playlistId, name, cleanName, groupKey, streamCount, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamBackdropUrl, xtreamRating, containerExtension, year, isHidden, addedAt, playlistOrder)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 0, ?15, ?16)",
    )?;
    let mut insert_cat_stmt = tx.prepare_cached(
        "INSERT OR IGNORE INTO movie_categories (movieId, playlistId, category, categoryId, addedAt)
         VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    let mut insert_sp_stmt = tx.prepare_cached(
        "INSERT INTO stream_providers (movieId, seriesId, tmdbId, playlistId, streamUrl, originalName, category, categoryId, xtreamStreamId, containerExtension, logoUrl, year, quality, qualityRank, resolution, language, isExtended, isHdr, is4K, durationSeconds, providerName, playlistOrder, isPrimary, addedAt, lastUsedAt, detectedHeight, detectedAt)
         VALUES (?1, NULL, NULL, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, NULL, ?18, ?19, ?20, ?21, NULL, NULL, NULL)
         ON CONFLICT(playlistId, xtreamStreamId) DO UPDATE SET
           movieId = excluded.movieId,
           streamUrl = excluded.streamUrl,
           originalName = excluded.originalName,
           category = excluded.category,
           categoryId = excluded.categoryId,
           quality = excluded.quality,
           qualityRank = excluded.qualityRank,
           isPrimary = excluded.isPrimary",
    )?;

    for g in groups {
        let m = &g.movie;
        insert_movie_stmt.execute(params![
            playlist_id,
            m.name,
            m.clean_name,
            m.group_key,
            m.stream_count as i32,
            m.stream_url,
            m.logo_url,
            m.category,
            m.category_id,
            m.xtream_stream_id.map(|id| id as i32),
            m.backdrop_url,
            m.rating,
            m.container_extension,
            m.year,
            now,
            m.playlist_order,
        ])?;
        let movie_id = tx.last_insert_rowid();

        for cat in &g.categories {
            insert_cat_stmt.execute(params![
                movie_id,
                playlist_id,
                cat.category,
                cat.category_id,
                now,
            ])?;
        }

        for sp in &g.providers {
            let db_q = map_quality(sp.quality);
            insert_sp_stmt.execute(params![
                movie_id,
                playlist_id,
                sp.stream_url,
                sp.original_name,
                sp.category.as_deref().unwrap_or(&m.category),
                sp.category_id.as_deref().or(m.category_id.as_deref()),
                sp.xtream_stream_id.map(|id| id as i32),
                sp.container_extension,
                m.logo_url,
                m.year,
                db_q.as_str(),
                sp.priority,
                sp.resolution,
                sp.language,
                sp.is_extended as i64,
                sp.is_hdr as i64,
                (sp.quality == ParserStreamQuality::UHD || sp.quality == ParserStreamQuality::UHD_4K) as i64,
                sp.provider_name,
                sp.playlist_order,
                sp.is_primary as i64,
                now,
            ])?;
        }
    }

    Ok(groups.len())
}

impl MovieUnificationStore for Database {
    fn replace_playlist_unified_movies(
        &self,
        playlist_id: i64,
        groups: &[UnifiedMovieGroup],
    ) -> Result<usize> {
        let count = self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM stream_providers WHERE playlistId = ?1 AND movieId IS NOT NULL",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM movie_categories WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM movies WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            persist_unified_movies_tx(tx, playlist_id, groups)
        })?;
        Ok(count)
    }

    fn count_movies_by_playlist(&self, playlist_id: i64) -> Result<usize> {
        let count: i64 = self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM movies WHERE playlistId = ?1",
                params![playlist_id],
                |row| row.get(0),
            )
        })?;
        Ok(count.max(0) as usize)
    }
}

impl PlaylistStore for Database {
    fn insert_playlist(&self, playlist: &PlaylistDto) -> Result<i64> {
        let now = now_millis();
        let id = Database::insert_playlist(
            self,
            &Playlist {
                id: 0,
                name: playlist.name.clone(),
                playlist_type: playlist.playlist_type.clone(),
                url: playlist.url.clone(),
                username: playlist.username.clone(),
                password: playlist.password.clone(),
                epg_url: playlist.epg_url.clone(),
                is_enabled: playlist.enabled,
                last_updated: playlist.last_updated,
                channel_count: playlist.channel_count as i32,
                movie_count: playlist.movie_count as i32,
                series_count: playlist.series_count as i32,
                created_at: now,
            },
        )?;
        Ok(id)
    }

    fn get_playlist_by_id(&self, playlist_id: i64) -> Result<Option<PlaylistDto>> {
        Ok(Database::get_playlist_by_id(self, playlist_id)?.map(playlist_to_dto))
    }

    fn update_playlist(&self, playlist: &PlaylistDto) -> Result<()> {
        let existing = Database::get_playlist_by_id(self, playlist.id)?;
        let created_at = existing.map(|e| e.created_at).unwrap_or_else(now_millis);
        Database::update_playlist(
            self,
            &Playlist {
                id: playlist.id,
                name: playlist.name.clone(),
                playlist_type: playlist.playlist_type.clone(),
                url: playlist.url.clone(),
                username: playlist.username.clone(),
                password: playlist.password.clone(),
                epg_url: playlist.epg_url.clone(),
                is_enabled: playlist.enabled,
                last_updated: playlist.last_updated,
                channel_count: playlist.channel_count as i32,
                movie_count: playlist.movie_count as i32,
                series_count: playlist.series_count as i32,
                created_at,
            },
        )?;
        Ok(())
    }

    fn delete_playlist_all(&self, playlist_id: i64) -> Result<()> {
        Database::delete_playlist(self, playlist_id)?;
        Ok(())
    }

    fn update_playlist_counts(
        &self,
        playlist_id: i64,
        channels: usize,
        movies: usize,
        series: usize,
    ) -> Result<()> {
        Database::update_playlist_counts(
            self,
            playlist_id,
            channels as i32,
            movies as i32,
            series as i32,
        )?;
        self.refresh_category_item_counts(playlist_id)?;
        Ok(())
    }

    fn update_playlist_last_updated(&self, playlist_id: i64, ts_ms: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE playlists SET lastUpdated = ?1 WHERE id = ?2",
                params![ts_ms, playlist_id],
            )?;
            Ok(())
        })?;
        Ok(())
    }

    fn has_any_content(&self, playlist_id: i64) -> Result<bool> {
        Ok(self.count_channels(playlist_id)? > 0
            || self.count_movies(playlist_id)? > 0
            || self.count_series(playlist_id)? > 0)
    }

    fn count_channels(&self, playlist_id: i64) -> Result<usize> {
        let c: i64 = self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM channels WHERE playlistId = ?1",
                params![playlist_id],
                |r| r.get(0),
            )
        })?;
        Ok(c.max(0) as usize)
    }

    fn count_movies(&self, playlist_id: i64) -> Result<usize> {
        let c: i64 = self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM movies WHERE playlistId = ?1",
                params![playlist_id],
                |r| r.get(0),
            )
        })?;
        Ok(c.max(0) as usize)
    }

    fn count_series(&self, playlist_id: i64) -> Result<usize> {
        let c: i64 = self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM series WHERE playlistId = ?1",
                params![playlist_id],
                |r| r.get(0),
            )
        })?;
        Ok(c.max(0) as usize)
    }

    fn replace_m3u_content(
        &self,
        playlist_id: i64,
        categories: &[CategoryDto],
        channels: &[ChannelDto],
        movie_groups: &[UnifiedMovieGroup],
        series: &[SeriesDto],
    ) -> Result<()> {
        let now = now_millis();
        self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM categories WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM channels WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM stream_providers WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM movie_categories WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM movies WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            tx.execute(
                "DELETE FROM series WHERE playlistId = ?1",
                params![playlist_id],
            )?;

            {
                let mut cat_stmt = tx.prepare_cached(
                    "INSERT INTO categories (playlistId, name, type, externalId, displayOrder, isHidden, isExpanded, iconUrl, itemCount)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0, 1, NULL, 0)
                     ON CONFLICT(playlistId, type, name) DO UPDATE SET
                       externalId = COALESCE(excluded.externalId, categories.externalId)",
                )?;
                for (idx, c) in categories.iter().enumerate() {
                    cat_stmt.execute(params![
                        playlist_id,
                        c.name,
                        map_category_type(c.category_type).as_str(),
                        c.external_id,
                        idx as i32,
                    ])?;
                }
            }

            {
                let mut ch_stmt = tx.prepare_cached(
                    "INSERT INTO channels (playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'LIVE', NULL, ?9, 0, NULL, ?10, 0, ?11)",
                )?;
                for (idx, ch) in channels.iter().enumerate() {
                    ch_stmt.execute(params![
                        playlist_id,
                        ch.name,
                        ch.stream_url,
                        ch.logo_url,
                        ch.category,
                        ch.category_id,
                        ch.xtream_stream_id.map(|v| v as i32),
                        ch.xtream_epg_channel_id,
                        ch.has_catchup as i64,
                        idx as i32,
                        now,
                    ])?;
                }
            }

            persist_unified_movies_tx(tx, playlist_id, movie_groups)?;

            {
                let mut sr_stmt = tx.prepare_cached(
                    "INSERT INTO series (playlistId, name, logoUrl, category, categoryId, xtreamSeriesId, xtreamPlot, xtreamBackdropUrl, xtreamCast, xtreamDirector, xtreamGenre, xtreamRating, tmdbId, seasonCount, episodeCount, isHidden, addedAt, playlistOrder, year)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, 0, 0, ?14, ?15, ?16)",
                )?;
                for s in series {
                    sr_stmt.execute(params![
                        playlist_id,
                        s.name,
                        s.logo_url,
                        s.category,
                        s.category_id,
                        s.xtream_series_id.map(|v| v as i32),
                        s.plot,
                        s.backdrop_url,
                        s.cast,
                        s.director,
                        s.genre,
                        s.rating,
                        s.tmdb_id.map(|v| v as i32),
                        now,
                        s.playlist_order,
                        s.year,
                    ])?;
                }
            }

            Ok(())
        })?;
        Ok(())
    }

    fn replace_categories_for_type(
        &self,
        playlist_id: i64,
        category_type: RepoCategoryType,
        categories: &[CategoryDto],
    ) -> Result<()> {
        let db_type = map_category_type(category_type);
        self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM categories WHERE playlistId = ?1 AND type = ?2",
                params![playlist_id, db_type.as_str()],
            )?;
            let mut stmt = tx.prepare_cached(
                "INSERT INTO categories (playlistId, name, type, externalId, displayOrder, isHidden, isExpanded, iconUrl, itemCount)
                 VALUES (?1, ?2, ?3, ?4, ?5, 0, 1, NULL, 0)
                 ON CONFLICT(playlistId, type, name) DO UPDATE SET
                   externalId = COALESCE(excluded.externalId, categories.externalId)",
            )?;
            for (idx, c) in categories.iter().enumerate() {
                stmt.execute(params![
                    playlist_id,
                    c.name,
                    db_type.as_str(),
                    c.external_id,
                    idx as i32,
                ])?;
            }
            Ok(())
        })?;
        Ok(())
    }

    fn sync_xtream_channels(
        &self,
        playlist_id: i64,
        channels: &[ChannelDto],
        preserve_if_empty: bool,
    ) -> Result<usize> {
        if preserve_if_empty && channels.is_empty() {
            return self.count_channels(playlist_id);
        }
        let now = now_millis();
        self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM channels WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            let mut stmt = tx.prepare_cached(
                "INSERT INTO channels (playlistId, name, streamUrl, logoUrl, category, categoryId, xtreamStreamId, xtreamEpgChannelId, streamType, containerExtension, hasCatchup, catchupDays, catchupSource, displayOrder, isHidden, addedAt)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'LIVE', NULL, ?9, 0, NULL, ?10, 0, ?11)",
            )?;
            for (idx, ch) in channels.iter().enumerate() {
                stmt.execute(params![
                    playlist_id,
                    ch.name,
                    ch.stream_url,
                    ch.logo_url,
                    ch.category,
                    ch.category_id,
                    ch.xtream_stream_id.map(|v| v as i32),
                    ch.xtream_epg_channel_id,
                    ch.has_catchup as i64,
                    idx as i32,
                    now,
                ])?;
            }
            Ok(())
        })?;
        Ok(channels.len())
    }

    fn sync_xtream_movies(
        &self,
        playlist_id: i64,
        groups: &[UnifiedMovieGroup],
        preserve_if_empty: bool,
    ) -> Result<usize> {
        if preserve_if_empty && groups.is_empty() {
            return self.count_movies(playlist_id);
        }
        self.replace_playlist_unified_movies(playlist_id, groups)
    }

    fn sync_xtream_series(
        &self,
        playlist_id: i64,
        series: &[SeriesDto],
        preserve_if_empty: bool,
    ) -> Result<usize> {
        if preserve_if_empty && series.is_empty() {
            return self.count_series(playlist_id);
        }
        let now = now_millis();
        self.with_tx(|tx| {
            tx.execute(
                "DELETE FROM series WHERE playlistId = ?1",
                params![playlist_id],
            )?;
            let mut stmt = tx.prepare_cached(
                "INSERT INTO series (playlistId, name, logoUrl, category, categoryId, xtreamSeriesId, xtreamPlot, xtreamBackdropUrl, xtreamCast, xtreamDirector, xtreamGenre, xtreamRating, tmdbId, seasonCount, episodeCount, isHidden, addedAt, playlistOrder, year)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, 0, 0, ?14, ?15, ?16)",
            )?;
            for s in series {
                stmt.execute(params![
                    playlist_id,
                    s.name,
                    s.logo_url,
                    s.category,
                    s.category_id,
                    s.xtream_series_id.map(|v| v as i32),
                    s.plot,
                    s.backdrop_url,
                    s.cast,
                    s.director,
                    s.genre,
                    s.rating,
                    s.tmdb_id.map(|v| v as i32),
                    now,
                    s.playlist_order,
                    s.year,
                ])?;
            }
            Ok(())
        })?;
        Ok(series.len())
    }

    fn refresh_stream_urls_in_place(
        &self,
        playlist_id: i64,
        base_url: &str,
        username: &str,
        password: &str,
    ) -> Result<()> {
        let base = base_url.trim_end_matches('/');
        self.with_tx(|tx| {
            {
                let mut ch_stmt = tx.prepare(
                    "SELECT id, xtreamStreamId FROM channels WHERE playlistId = ?1 AND xtreamStreamId IS NOT NULL",
                )?;
                let updates: Vec<(i64, i32)> = ch_stmt
                    .query_map(params![playlist_id], |r| Ok((r.get(0)?, r.get(1)?)))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                let mut upd = tx.prepare_cached("UPDATE channels SET streamUrl = ?1 WHERE id = ?2")?;
                for (id, xid) in updates {
                    let url = format!("{base}/live/{username}/{password}/{xid}.ts");
                    upd.execute(params![url, id])?;
                }
            }

            {
                let mut mv_stmt = tx.prepare(
                    "SELECT id, xtreamStreamId, containerExtension FROM movies WHERE playlistId = ?1 AND xtreamStreamId IS NOT NULL",
                )?;
                let updates: Vec<(i64, i32, Option<String>)> = mv_stmt
                    .query_map(params![playlist_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                let mut upd = tx.prepare_cached("UPDATE movies SET streamUrl = ?1 WHERE id = ?2")?;
                for (id, xid, ext) in updates {
                    let ext = ext.as_deref().unwrap_or("mp4");
                    let url = format!("{base}/movie/{username}/{password}/{xid}.{ext}");
                    upd.execute(params![url, id])?;
                }
            }

            {
                let mut sp_stmt = tx.prepare(
                    "SELECT id, xtreamStreamId, containerExtension FROM stream_providers WHERE playlistId = ?1 AND xtreamStreamId IS NOT NULL",
                )?;
                let updates: Vec<(i64, i32, Option<String>)> = sp_stmt
                    .query_map(params![playlist_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                let mut upd =
                    tx.prepare_cached("UPDATE stream_providers SET streamUrl = ?1 WHERE id = ?2")?;
                for (id, xid, ext) in updates {
                    let ext = ext.as_deref().unwrap_or("mp4");
                    let url = format!("{base}/movie/{username}/{password}/{xid}.{ext}");
                    upd.execute(params![url, id])?;
                }
            }

            {
                let mut ep_stmt = tx.prepare(
                    "SELECT e.id, e.xtreamEpisodeId, e.containerExtension
                     FROM episodes e INNER JOIN series s ON s.id = e.seriesId
                     WHERE s.playlistId = ?1 AND e.xtreamEpisodeId IS NOT NULL",
                )?;
                let updates: Vec<(i64, i32, Option<String>)> = ep_stmt
                    .query_map(params![playlist_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                let mut upd = tx.prepare_cached("UPDATE episodes SET streamUrl = ?1 WHERE id = ?2")?;
                for (id, xid, ext) in updates {
                    let ext = ext.as_deref().unwrap_or("mp4");
                    let url = format!("{base}/series/{username}/{password}/{xid}.{ext}");
                    upd.execute(params![url, id])?;
                }
            }

            Ok(())
        })?;
        Ok(())
    }

    fn get_series_by_id(&self, series_id: i64) -> Result<Option<SeriesDto>> {
        Ok(Database::get_series_by_id(self, series_id)?.map(series_to_dto))
    }

    fn count_episodes_by_series(&self, series_id: i64) -> Result<usize> {
        let c: i64 = self.with_conn(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM episodes WHERE seriesId = ?1",
                params![series_id],
                |r| r.get(0),
            )
        })?;
        Ok(c.max(0) as usize)
    }

    fn get_existing_episode_keys(&self, series_id: i64) -> Result<HashSet<(i32, i32)>> {
        let keys = self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT seasonNumber, episodeNumber FROM episodes WHERE seriesId = ?1",
            )?;
            let rows = stmt.query_map(params![series_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<rusqlite::Result<HashSet<(i32, i32)>>>()
        })?;
        Ok(keys)
    }

    fn insert_episodes(&self, episodes: &[EpisodeDto]) -> Result<()> {
        let db_eps: Vec<Episode> = episodes
            .iter()
            .map(|e| Episode {
                id: 0,
                series_id: e.series_id,
                name: e.name.clone(),
                stream_url: e.stream_url.clone(),
                season_number: e.season_number,
                episode_number: e.episode_number,
                xtream_episode_id: e.xtream_episode_id.map(|v| v as i32),
                plot: e.plot.clone(),
                thumbnail_url: e.thumbnail_url.clone(),
                container_extension: e.container_extension.clone(),
                tmdb_episode_id: None,
                tmdb_name: None,
                tmdb_overview: None,
                tmdb_still_path: None,
                tmdb_air_date: None,
                tmdb_vote_average: None,
                tmdb_runtime: None,
                duration: e.duration_secs.map(|s| s * 1000),
                video_codec: None,
                audio_codec: None,
                resolution: None,
                added_at: e.added_at,
            })
            .collect();
        self.upsert_episodes_batch(&db_eps)?;
        Ok(())
    }

    fn delete_episodes_by_series(&self, series_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "DELETE FROM episodes WHERE seriesId = ?1",
                params![series_id],
            )?;
            Ok(())
        })?;
        Ok(())
    }

    fn update_series_episodes_meta(
        &self,
        series_id: i64,
        fetched_at_ms: i64,
        plot: Option<&str>,
        cast: Option<&str>,
        director: Option<&str>,
        genre: Option<&str>,
        rating: Option<&str>,
    ) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE series SET
                   episodesLastFetchedAt = ?1,
                   xtreamPlot = COALESCE(?2, xtreamPlot),
                   xtreamCast = COALESCE(?3, xtreamCast),
                   xtreamDirector = COALESCE(?4, xtreamDirector),
                   xtreamGenre = COALESCE(?5, xtreamGenre),
                   xtreamRating = COALESCE(?6, xtreamRating)
                 WHERE id = ?7",
                params![
                    fetched_at_ms,
                    plot,
                    cast,
                    director,
                    genre,
                    rating,
                    series_id
                ],
            )?;
            Ok(())
        })?;
        Ok(())
    }
}
