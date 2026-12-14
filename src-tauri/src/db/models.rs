use serde::{Deserialize, Serialize};

pub const MIN_RESUME_MS: i64 = 15_000;
pub const SHORT_CONTENT_MS: i64 = 60_000;
pub const COMPLETED_REMAINING_MS: i64 = 6 * 60 * 1_000;
pub const COMPLETED_PERCENT_THRESHOLD: f64 = 95.0;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ContentType {
    Channel,
    Movie,
    Series,
    Episode,
}

impl ContentType {
    pub fn as_str(&self) -> &'static str {
        match self {
            ContentType::Channel => "CHANNEL",
            ContentType::Movie => "MOVIE",
            ContentType::Series => "SERIES",
            ContentType::Episode => "EPISODE",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "CHANNEL" => ContentType::Channel,
            "MOVIE" => ContentType::Movie,
            "SERIES" => ContentType::Series,
            "EPISODE" => ContentType::Episode,
            _ => ContentType::Movie,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum CategoryType {
    LiveTv,
    Movie,
    Series,
}

impl CategoryType {
    pub fn as_str(&self) -> &'static str {
        match self {
            CategoryType::LiveTv => "LIVE_TV",
            CategoryType::Movie => "MOVIE",
            CategoryType::Series => "SERIES",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "LIVE_TV" | "LIVE" => CategoryType::LiveTv,
            "SERIES" => CategoryType::Series,
            _ => CategoryType::Movie,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum FavoriteType {
    Channel,
    Movie,
    Series,
}

impl FavoriteType {
    pub fn as_str(&self) -> &'static str {
        match self {
            FavoriteType::Channel => "CHANNEL",
            FavoriteType::Movie => "MOVIE",
            FavoriteType::Series => "SERIES",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StreamType {
    Live,
    Movie,
    Series,
}

impl StreamType {
    pub fn as_str(&self) -> &'static str {
        match self {
            StreamType::Live => "LIVE",
            StreamType::Movie => "MOVIE",
            StreamType::Series => "SERIES",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "MOVIE" => StreamType::Movie,
            "SERIES" => StreamType::Series,
            _ => StreamType::Live,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StreamQuality {
    Unknown,
    Auto,
    Sd,
    Hd,
    Fhd,
    Uhd,
    #[serde(rename = "UHD_4K")]
    Uhd4k,
}

impl StreamQuality {
    pub fn as_str(&self) -> &'static str {
        match self {
            StreamQuality::Unknown => "UNKNOWN",
            StreamQuality::Auto => "AUTO",
            StreamQuality::Sd => "SD",
            StreamQuality::Hd => "HD",
            StreamQuality::Fhd => "FHD",
            StreamQuality::Uhd => "UHD",
            StreamQuality::Uhd4k => "UHD_4K",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "AUTO" => StreamQuality::Auto,
            "SD" => StreamQuality::Sd,
            "HD" => StreamQuality::Hd,
            "FHD" => StreamQuality::Fhd,
            "UHD" => StreamQuality::Uhd,
            "UHD_4K" => StreamQuality::Uhd4k,
            _ => StreamQuality::Unknown,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TmdbMediaType {
    Movie,
    Tv,
}

impl TmdbMediaType {
    pub fn as_str(&self) -> &'static str {
        match self {
            TmdbMediaType::Movie => "MOVIE",
            TmdbMediaType::Tv => "TV",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "TV" => TmdbMediaType::Tv,
            _ => TmdbMediaType::Movie,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TasteStatus {
    Watched,
    WantToWatch,
    Watching,
}

impl TasteStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            TasteStatus::Watched => "WATCHED",
            TasteStatus::WantToWatch => "WANT_TO_WATCH",
            TasteStatus::Watching => "WATCHING",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "WANT_TO_WATCH" => TasteStatus::WantToWatch,
            "WATCHING" => TasteStatus::Watching,
            _ => TasteStatus::Watched,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SegmentType {
    Intro,
    Recap,
    Credits,
    Preview,
}

impl SegmentType {
    pub fn as_str(&self) -> &'static str {
        match self {
            SegmentType::Intro => "INTRO",
            SegmentType::Recap => "RECAP",
            SegmentType::Credits => "CREDITS",
            SegmentType::Preview => "PREVIEW",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "RECAP" => SegmentType::Recap,
            "CREDITS" => SegmentType::Credits,
            "PREVIEW" => SegmentType::Preview,
            _ => SegmentType::Intro,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SegmentSource {
    UserMark,
    ExternalDb,
    SeriesEstimate,
    Detector,
}

impl SegmentSource {
    pub fn as_str(&self) -> &'static str {
        match self {
            SegmentSource::UserMark => "USER_MARK",
            SegmentSource::ExternalDb => "EXTERNAL_DB",
            SegmentSource::SeriesEstimate => "SERIES_ESTIMATE",
            SegmentSource::Detector => "DETECTOR",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "USER_MARK" => SegmentSource::UserMark,
            "EXTERNAL_DB" => SegmentSource::ExternalDb,
            "SERIES_ESTIMATE" => SegmentSource::SeriesEstimate,
            _ => SegmentSource::Detector,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: i64,
    pub name: String,
    pub avatar_index: i32,
    pub avatar_color: String,
    pub playlist_id: Option<i64>,
    pub is_default: bool,
    pub is_last_used: bool,
    pub selected_genres: Option<String>,
    pub created_at: i64,
    pub last_used_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: i64,
    pub name: String,
    #[serde(rename = "type")]
    pub playlist_type: String,
    pub url: String,
    pub username: Option<String>,
    pub password: Option<String>,
    pub epg_url: Option<String>,
    pub is_enabled: bool,
    pub last_updated: i64,
    pub channel_count: i32,
    pub movie_count: i32,
    pub series_count: i32,
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    #[serde(rename = "type")]
    pub category_type: CategoryType,
    pub external_id: Option<String>,
    pub display_order: i32,
    pub is_hidden: bool,
    pub is_expanded: bool,
    pub icon_url: Option<String>,
    pub item_count: i32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Channel {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub xtream_stream_id: Option<i32>,
    pub xtream_epg_channel_id: Option<String>,
    pub stream_type: StreamType,
    pub container_extension: Option<String>,
    pub has_catchup: bool,
    pub catchup_days: i32,
    pub catchup_source: Option<String>,
    pub display_order: i32,
    pub is_hidden: bool,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Movie {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub clean_name: Option<String>,
    pub group_key: Option<String>,
    pub stream_count: i32,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub trending_category: Option<String>,
    pub xtream_stream_id: Option<i32>,
    pub xtream_plot: Option<String>,
    pub xtream_backdrop_url: Option<String>,
    pub xtream_cast: Option<String>,
    pub xtream_director: Option<String>,
    pub xtream_genre: Option<String>,
    pub xtream_rating: Option<String>,
    pub xtream_youtube_trailer: Option<String>,
    pub container_extension: Option<String>,
    pub tmdb_id: Option<i32>,
    pub tmdb_poster_path: Option<String>,
    pub tmdb_backdrop_path: Option<String>,
    pub tmdb_title: Option<String>,
    pub tmdb_original_title: Option<String>,
    pub tmdb_overview: Option<String>,
    pub tmdb_release_date: Option<String>,
    pub tmdb_vote_average: Option<f32>,
    pub tmdb_vote_count: Option<i32>,
    pub tmdb_popularity: Option<f32>,
    pub tmdb_genres: Option<String>,
    pub tmdb_runtime: Option<i32>,
    pub tmdb_cast: Option<String>,
    pub tmdb_director: Option<String>,
    pub tmdb_cast_json: Option<String>,
    pub tmdb_crew_json: Option<String>,
    pub tmdb_imdb_id: Option<String>,
    pub tmdb_trailer_key: Option<String>,
    pub tmdb_age_rating: Option<String>,
    pub tmdb_age_rating_checked_at: Option<i64>,
    pub tmdb_logo_path: Option<String>,
    pub tmdb_logo_options_json: Option<String>,
    pub duration: Option<i64>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub resolution: Option<String>,
    pub year: Option<i32>,
    pub is_hidden: bool,
    pub added_at: i64,
    pub tmdb_last_fetch_at: Option<i64>,
    pub playlist_order: i32,
    pub omdb_imdb_rating: Option<String>,
    pub omdb_rotten_tomatoes_score: Option<i32>,
    pub omdb_metacritic_score: Option<i32>,
    pub omdb_audience_score: Option<i32>,
    pub omdb_last_fetch_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MovieCategory {
    pub id: i64,
    pub movie_id: i64,
    pub playlist_id: i64,
    pub category: String,
    pub category_id: Option<String>,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Series {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub logo_url: Option<String>,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub trending_category: Option<String>,
    pub xtream_series_id: Option<i32>,
    pub xtream_plot: Option<String>,
    pub xtream_backdrop_url: Option<String>,
    pub xtream_cast: Option<String>,
    pub xtream_director: Option<String>,
    pub xtream_genre: Option<String>,
    pub xtream_rating: Option<String>,
    pub tmdb_id: Option<i32>,
    pub tmdb_imdb_id: Option<String>,
    pub tmdb_poster_path: Option<String>,
    pub tmdb_backdrop_path: Option<String>,
    pub tmdb_name: Option<String>,
    pub tmdb_original_name: Option<String>,
    pub tmdb_overview: Option<String>,
    pub tmdb_first_air_date: Option<String>,
    pub tmdb_vote_average: Option<f32>,
    pub tmdb_vote_count: Option<i32>,
    pub tmdb_popularity: Option<f32>,
    pub tmdb_genres: Option<String>,
    pub tmdb_number_of_seasons: Option<i32>,
    pub tmdb_number_of_episodes: Option<i32>,
    pub tmdb_cast: Option<String>,
    pub tmdb_cast_json: Option<String>,
    pub tmdb_crew_json: Option<String>,
    pub tmdb_status: Option<String>,
    pub tmdb_trailer_key: Option<String>,
    pub tmdb_age_rating: Option<String>,
    pub tmdb_age_rating_checked_at: Option<i64>,
    pub tmdb_logo_path: Option<String>,
    pub tmdb_logo_options_json: Option<String>,
    pub season_count: i32,
    pub episode_count: i32,
    pub is_hidden: bool,
    pub added_at: i64,
    pub tmdb_last_fetch_at: Option<i64>,
    pub playlist_order: i32,
    pub year: Option<i32>,
    pub latest_episode_added_at: Option<i64>,
    pub latest_episode_season: Option<i32>,
    pub latest_episode_number: Option<i32>,
    pub episodes_last_fetched_at: Option<i64>,
    pub omdb_imdb_rating: Option<String>,
    pub omdb_rotten_tomatoes_score: Option<i32>,
    pub omdb_metacritic_score: Option<i32>,
    pub omdb_audience_score: Option<i32>,
    pub omdb_last_fetch_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Episode {
    pub id: i64,
    pub series_id: i64,
    pub name: String,
    pub stream_url: String,
    pub season_number: i32,
    pub episode_number: i32,
    pub xtream_episode_id: Option<i32>,
    pub plot: Option<String>,
    pub thumbnail_url: Option<String>,
    pub container_extension: Option<String>,
    pub tmdb_episode_id: Option<i32>,
    pub tmdb_name: Option<String>,
    pub tmdb_overview: Option<String>,
    pub tmdb_still_path: Option<String>,
    pub tmdb_air_date: Option<String>,
    pub tmdb_vote_average: Option<f32>,
    pub tmdb_runtime: Option<i32>,
    pub duration: Option<i64>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub resolution: Option<String>,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StreamProvider {
    pub id: i64,
    pub movie_id: Option<i64>,
    pub series_id: Option<i64>,
    pub tmdb_id: Option<i32>,
    pub playlist_id: i64,
    pub stream_url: String,
    pub original_name: String,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub xtream_stream_id: Option<i32>,
    pub container_extension: Option<String>,
    pub logo_url: Option<String>,
    pub year: Option<i32>,
    pub quality: StreamQuality,
    pub quality_rank: i32,
    pub resolution: Option<String>,
    pub language: Option<String>,
    pub is_extended: bool,
    pub is_hdr: bool,
    #[serde(rename = "is4K")]
    pub is_4k: bool,
    pub duration_seconds: Option<i64>,
    pub provider_name: Option<String>,
    pub playlist_order: i32,
    pub is_primary: bool,
    pub added_at: i64,
    pub last_used_at: Option<i64>,
    pub detected_height: Option<i32>,
    pub detected_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EpgProgram {
    pub id: i64,
    pub channel_id: i64,
    pub epg_channel_id: String,
    pub title: String,
    pub description: Option<String>,
    pub start_time: i64,
    pub end_time: i64,
    pub category: Option<String>,
    pub icon_url: Option<String>,
    pub rating: Option<String>,
    pub episode: Option<String>,
    pub has_catchup: bool,
    pub catchup_url: Option<String>,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Favorite {
    pub id: i64,
    pub profile_id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub title: String,
    pub poster_url: Option<String>,
    pub category: Option<String>,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteCategory {
    pub id: i64,
    pub profile_id: i64,
    pub category_type: String,
    pub category_name: String,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WatchProgress {
    pub id: i64,
    pub profile_id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub series_id: Option<i64>,
    pub season: Option<i32>,
    pub episode: Option<i32>,
    pub position: i64,
    pub duration: i64,
    pub is_completed: bool,
    pub last_watched_at: i64,
    pub created_at: i64,
}

impl WatchProgress {
    pub fn progress_percent(&self) -> f64 {
        if self.duration > 0 {
            (self.position as f64 / self.duration as f64) * 100.0
        } else {
            0.0
        }
    }

    pub fn is_resumable(&self) -> bool {
        if self.is_completed || self.duration <= 0 {
            return false;
        }
        if self.duration <= SHORT_CONTENT_MS {
            self.position > 0
        } else {
            self.position >= MIN_RESUME_MS
        }
    }

    pub fn compute_is_completed(position_ms: i64, duration_ms: i64) -> bool {
        if duration_ms <= 0 {
            return false;
        }
        let percent = (position_ms as f64 / duration_ms as f64) * 100.0;
        let remaining = duration_ms - position_ms;
        percent > COMPLETED_PERCENT_THRESHOLD || remaining <= COMPLETED_REMAINING_MS
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WatchState {
    pub id: i64,
    pub profile_id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub position: i64,
    pub duration: i64,
    pub progress: f32,
    pub is_completed: bool,
    pub series_id: Option<i64>,
    pub season_number: Option<i32>,
    pub episode_number: Option<i32>,
    pub title: Option<String>,
    pub thumbnail_url: Option<String>,
    pub last_watched_at: i64,
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentlyWatchedChannel {
    pub channel_id: i64,
    pub watched_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomGroup {
    pub id: i64,
    pub profile_id: i64,
    pub name: String,
    pub description: Option<String>,
    pub cover_url: Option<String>,
    pub color: String,
    pub auto_play_next: bool,
    pub loop_playback: bool,
    pub display_order: i32,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GroupItem {
    pub id: i64,
    pub group_id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub display_order: i32,
    pub title: String,
    pub subtitle: Option<String>,
    pub poster_url: Option<String>,
    pub stream_url: Option<String>,
    pub is_watched: bool,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedContent {
    pub id: i64,
    pub content_type: ContentType,
    pub content_id: i64,
    pub title: String,
    pub poster_url: Option<String>,
    pub downloaded_at: i64,
    pub download_size: i64,
    pub cache_key: String,
    pub stream_url: String,
    pub series_id: Option<i64>,
    pub series_name: Option<String>,
    pub season_number: Option<i32>,
    pub episode_number: Option<i32>,
    pub download_progress: i32,
    pub is_complete: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TmdbCache {
    pub id: i64,
    pub search_query: String,
    pub media_type: TmdbMediaType,
    pub tmdb_id: i32,
    pub title: String,
    pub original_title: Option<String>,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub overview: Option<String>,
    pub release_date: Option<String>,
    pub vote_average: Option<f32>,
    pub popularity: Option<f32>,
    pub confidence: f32,
    pub fetched_at: i64,
    pub expires_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UserTaste {
    pub id: i64,
    pub profile_id: i64,
    pub content_type: ContentType,
    pub tmdb_id: i32,
    pub title: String,
    pub poster_path: Option<String>,
    pub year: Option<i32>,
    pub status: TasteStatus,
    pub added_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HomeSessionCache {
    pub key: String,
    pub value_json: String,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaSegment {
    pub id: i64,
    pub content_type: ContentType,
    #[serde(rename = "type")]
    pub segment_type: SegmentType,
    pub content_id: Option<i64>,
    pub series_id: Option<i64>,
    pub season_number: Option<i32>,
    pub episode_number: Option<i32>,
    pub tmdb_id: Option<i32>,
    pub imdb_id: Option<String>,
    pub start_ms: i64,
    pub end_ms: Option<i64>,
    pub duration_ms: i64,
    pub source: SegmentSource,
    pub confidence: f32,
    pub fingerprint: Option<Vec<u8>>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SerieAMatch {
    pub id: i64,
    pub utc_date_millis: i64,
    pub status: String,
    pub matchday: Option<i32>,
    pub home_name: String,
    pub home_short_name: String,
    pub home_tla: String,
    pub home_crest: Option<String>,
    pub away_name: String,
    pub away_short_name: String,
    pub away_tla: String,
    pub away_crest: Option<String>,
    pub home_score: Option<i32>,
    pub away_score: Option<i32>,
    pub last_updated: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SerieATeamChannel {
    pub team_tla: String,
    pub channel_stream_url: String,
    pub team_short_name: String,
    pub channel_name: String,
    pub saved_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SerieATeamScan {
    pub team_tla: String,
    pub scanned_at: i64,
    pub channels_count: i32,
    pub playlist_fingerprint: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FtsSearchResults {
    pub channels: Vec<Channel>,
    pub movies: Vec<Movie>,
    pub series: Vec<Series>,
}
