pub mod bridge;
pub mod catalog_cmds;
pub mod home_cmds;
pub mod loading_cmds;
pub mod player_cmds;
pub mod settings_cmds;

use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::sync::{Mutex, RwLock};

use crate::ai::MovieEndingRepository;
use crate::cache::{ContentCache, DiskCache};
use crate::db::models::{
    Category, Channel, ContentType, Episode, Movie, Series, StreamProvider, WatchProgress,
};
use crate::db::Database;
use crate::enrichment::introdb::IntroDbClient;
use crate::enrichment::ratings::{RatingInfo, RatingsRepository};
use crate::enrichment::serie_a::SerieAClient;
use crate::enrichment::tmdb::{TmdbClient, TmdbMovieDetails, TmdbSeriesDetails};
use crate::epg::EpgRepository;
use crate::iptv::PlaylistRepository;
use crate::paths::AppPaths;
use crate::player::download::DownloadManager;
use crate::player::hwnd::ChildVideoHwnd;
use crate::player::mpv::{MediaTrack, MpvEngine, PlayerSnapshot, SleepTimer};
use crate::prefs::UserPreferences;
use crate::subtitles::OpenSubtitlesClient;
use crate::update::WindowsUpdateManager;

pub struct PlayerSlot {
    // Field order matters: mpv_terminate_destroy must finish before hwnd posts WM_APP_DESTROY.
    pub engine: MpvEngine,
    pub hwnd: ChildVideoHwnd,
    pub url: String,
    pub title: String,
    pub is_live: bool,
    pub content_type: Option<ContentType>,
    pub content_id: Option<i64>,
    pub series_id: Option<i64>,
    pub season_number: Option<i32>,
    pub episode_number: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct OpenSubtitlesStatus {
    pub logged_in: bool,
    pub username: Option<String>,
    pub remaining_downloads: i32,
    pub vip: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncProgressEvent {
    pub playlist_id: i64,
    pub playlist_name: String,
    pub stage: String,
    pub percent: u8,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStateEvent {
    pub active: bool,
    pub title: String,
    pub url: String,
    pub is_live: bool,
    pub snapshot: PlayerSnapshot,
    pub tracks: Vec<MediaTrack>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiKeysStatus {
    pub tmdb_configured: bool,
    pub omdb_configured: bool,
    pub openrouter_configured: bool,
    pub gemini_configured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeData {
    pub profile_id: Option<i64>,
    pub playlist_id: Option<i64>,
    pub continue_watching: Vec<WatchProgress>,
    pub recent_movies: Vec<Movie>,
    pub recent_series: Vec<Series>,
    pub favorite_channels: Vec<Channel>,
    pub categories_movies: Vec<Category>,
    pub categories_series: Vec<Category>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub channels: Vec<Channel>,
    pub movies: Vec<Movie>,
    pub series: Vec<Series>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovieDetailsResponse {
    pub movie: Movie,
    pub providers: Vec<StreamProvider>,
    pub tmdb: Option<TmdbMovieDetails>,
    pub ratings: Option<RatingInfo>,
    pub watch_progress: Option<WatchProgress>,
    pub is_favorite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeriesDetailsResponse {
    pub series: Series,
    pub episodes: Vec<Episode>,
    pub tmdb: Option<TmdbSeriesDetails>,
    pub ratings: Option<RatingInfo>,
    pub is_favorite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageStats {
    pub db_size_bytes: u64,
    pub api_cache_size_bytes: u64,
    pub subtitles_size_bytes: u64,
    pub downloads_size_bytes: u64,
    pub backups_size_bytes: u64,
    pub total_size_bytes: u64,
}

pub struct AppState {
    pub paths: AppPaths,
    pub db: Arc<Database>,
    pub prefs: Arc<UserPreferences>,
    pub disk_cache: DiskCache,
    pub content_cache: Arc<ContentCache>,
    pub playlist_repo: Arc<PlaylistRepository>,
    pub epg_repo: Arc<EpgRepository>,
    pub tmdb: TmdbClient,
    pub ratings: RatingsRepository,
    pub opensubtitles: OpenSubtitlesClient,
    pub os_status: Arc<RwLock<OpenSubtitlesStatus>>,
    pub movie_ending: MovieEndingRepository,
    pub introdb: IntroDbClient,
    pub serie_a: SerieAClient,
    pub updater: WindowsUpdateManager,
    pub downloads: DownloadManager,
    pub sleep_timer: SleepTimer,
    pub main_player: Arc<Mutex<Option<PlayerSlot>>>,
    pub main_player_poll_active: Arc<AtomicBool>,
    pub multiscreen_slots: Arc<Mutex<[Option<PlayerSlot>; 3]>>,
    pub multiscreen_audio_slot: Arc<Mutex<usize>>,
}

impl AppState {
    pub fn init(paths: AppPaths) -> anyhow::Result<Self> {
        paths.ensure_all()?;
        let db = Arc::new(Database::open(&paths.db_file)?);
        let prefs = Arc::new(UserPreferences::load(&paths.prefs_file, &paths.secrets_file)?);
        let disk_cache = DiskCache::new(paths.api_cache_dir.clone());
        let l2_store: Arc<dyn crate::cache::SessionCacheStore> = db.clone();
        let content_cache = Arc::new(ContentCache::new(Some(l2_store)));
        content_cache.load_session_data_from_db();

        let playlist_store: Arc<dyn crate::iptv::PlaylistStore> = db.clone();
        let playlist_repo = Arc::new(PlaylistRepository::new(
            playlist_store,
            content_cache.clone(),
        ));

        let epg_store: Arc<dyn crate::epg::EpgStore> = db.clone();
        let epg_repo = Arc::new(EpgRepository::new(Some(epg_store)));

        let tmdb = TmdbClient::new();
        let ratings = RatingsRepository::new();
        let opensubtitles = OpenSubtitlesClient::new(paths.subtitles_dir.clone());
        let mut initial_os_status = OpenSubtitlesStatus::default();
        if let Some(raw_os) = prefs.get_secret("opensubtitles_auth") {
            if let Ok(auth) = serde_json::from_str::<crate::subtitles::AuthState>(&raw_os) {
                if auth.token.is_some() || auth.username.is_some() {
                    initial_os_status = OpenSubtitlesStatus {
                        logged_in: auth.token.is_some(),
                        username: auth.username.clone(),
                        remaining_downloads: auth.remaining_downloads,
                        vip: auth.vip,
                    };
                    opensubtitles.restore_auth_sync(auth);
                }
            }
        }
        let movie_ending = MovieEndingRepository::new(paths.api_cache_dir.clone());
        let introdb = IntroDbClient::new();
        let serie_a = SerieAClient::new();
        let updater = WindowsUpdateManager::new(paths.updates_dir.clone());
        let downloads = DownloadManager::new_with_db(paths.downloads_dir.clone(), Some(db.clone()));
        downloads.hydrate_from_db();
        let sleep_timer = SleepTimer::new();

        Ok(Self {
            paths,
            db,
            prefs,
            disk_cache,
            content_cache,
            playlist_repo,
            epg_repo,
            tmdb,
            ratings,
            opensubtitles,
            os_status: Arc::new(RwLock::new(initial_os_status)),
            movie_ending,
            introdb,
            serie_a,
            updater,
            downloads,
            sleep_timer,
            main_player: Arc::new(Mutex::new(None)),
            main_player_poll_active: Arc::new(AtomicBool::new(false)),
            multiscreen_slots: Arc::new(Mutex::new([None, None, None])),
            multiscreen_audio_slot: Arc::new(Mutex::new(0)),
        })
    }

    pub fn effective_tmdb(&self) -> TmdbClient {
        match self.prefs.get_tmdb_api_key() {
            Some(k) if !k.trim().is_empty() => self.tmdb.clone().with_api_key(k),
            _ => self.tmdb.clone(),
        }
    }

    pub fn effective_ratings(&self) -> RatingsRepository {
        match self.prefs.get_omdb_api_key() {
            Some(k) if !k.trim().is_empty() => self.ratings.clone().with_omdb_key(k),
            _ => self.ratings.clone(),
        }
    }
}

pub fn active_profile_id(state: &AppState) -> Result<i64, String> {
    if let Some(pid) = state.prefs.snapshot().current_profile_id {
        return Ok(pid);
    }
    let profiles = state.db.get_all_profiles().map_err(|e| e.to_string())?;
    if let Some(p) = profiles.iter().find(|p| p.is_last_used).or_else(|| profiles.first()) {
        return Ok(p.id);
    }
    Err("Nessun profilo attivo".to_string())
}

pub fn active_playlist_id(state: &AppState) -> Result<Option<i64>, String> {
    if let Ok(pid) = active_profile_id(state) {
        if let Ok(Some(prof)) = state.db.get_profile_by_id(pid) {
            if prof.playlist_id.is_some() {
                return Ok(prof.playlist_id);
            }
        }
    }
    let playlists = state.db.get_all_playlists().map_err(|e| e.to_string())?;
    Ok(playlists.into_iter().find(|p| p.is_enabled).map(|p| p.id))
}
