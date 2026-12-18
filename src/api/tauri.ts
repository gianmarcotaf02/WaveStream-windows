import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type CategoryType = "LIVE_TV" | "MOVIE" | "SERIES";
export type ContentType = "CHANNEL" | "MOVIE" | "SERIES" | "EPISODE";
export type StreamType = "LIVE" | "MOVIE" | "SERIES";
export type StreamQuality = "UNKNOWN" | "AUTO" | "SD" | "HD" | "FHD" | "UHD" | "UHD_4K";
export type TasteStatus = "WATCHED" | "WANT_TO_WATCH" | "WATCHING";
export type SegmentType = "INTRO" | "RECAP" | "CREDITS" | "PREVIEW";
export type SegmentSource = "USER_MARK" | "EXTERNAL_DB" | "SERIES_ESTIMATE" | "DETECTOR";

export interface Profile {
  id: number;
  name: string;
  avatarIndex: number;
  avatarColor: string;
  playlistId: number | null;
  isDefault: boolean;
  isLastUsed: boolean;
  selectedGenres: string | null;
  createdAt: number;
  lastUsedAt: number;
}

export interface CreateProfileInput {
  name: string;
  avatarIndex?: number;
  avatarColor?: string;
  playlistId?: number | null;
  isDefault?: boolean;
  selectedGenres?: string | null;
}

export interface Playlist {
  id: number;
  name: string;
  type: "m3u" | "xtream" | string;
  url: string;
  username: string | null;
  password: string | null;
  epgUrl: string | null;
  isEnabled: boolean;
  lastUpdated: number;
  channelCount: number;
  movieCount: number;
  seriesCount: number;
  createdAt: number;
}

export interface XtreamAuthResponse {
  status: string | null;
  exp_date: string | null;
  max_connections: string | null;
  active_cons: string | null;
}

export interface Category {
  id: number;
  playlistId: number;
  name: string;
  type: CategoryType;
  externalId: string | null;
  displayOrder: number;
  isHidden: boolean;
  isExpanded: boolean;
  iconUrl: string | null;
  itemCount: number;
}

export interface Channel {
  id: number;
  playlistId: number;
  name: string;
  streamUrl: string;
  logoUrl: string | null;
  category: string | null;
  categoryId: string | null;
  xtreamStreamId: number | null;
  xtreamEpgChannelId: string | null;
  streamType: StreamType;
  containerExtension: string | null;
  hasCatchup: boolean;
  catchupDays: number;
  catchupSource: string | null;
  displayOrder: number;
  isHidden: boolean;
  addedAt: number;
}

export interface Movie {
  id: number;
  playlistId: number;
  name: string;
  cleanName: string | null;
  groupKey: string | null;
  streamCount: number;
  streamUrl: string;
  logoUrl: string | null;
  category: string | null;
  categoryId: string | null;
  trendingCategory: string | null;
  xtreamStreamId: number | null;
  xtreamPlot: string | null;
  xtreamBackdropUrl: string | null;
  xtreamCast: string | null;
  xtreamDirector: string | null;
  xtreamGenre: string | null;
  xtreamRating: string | null;
  xtreamYoutubeTrailer: string | null;
  containerExtension: string | null;
  tmdbId: number | null;
  tmdbPosterPath: string | null;
  tmdbBackdropPath: string | null;
  tmdbTitle: string | null;
  tmdbOriginalTitle: string | null;
  tmdbOverview: string | null;
  tmdbReleaseDate: string | null;
  tmdbVoteAverage: number | null;
  tmdbVoteCount: number | null;
  tmdbPopularity: number | null;
  tmdbGenres: string | null;
  tmdbRuntime: number | null;
  tmdbCast: string | null;
  tmdbDirector: string | null;
  tmdbCastJson: string | null;
  tmdbCrewJson: string | null;
  tmdbImdbId: string | null;
  tmdbTrailerKey: string | null;
  tmdbAgeRating: string | null;
  tmdbAgeRatingCheckedAt: number | null;
  tmdbLogoPath: string | null;
  tmdbLogoOptionsJson: string | null;
  duration: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  resolution: string | null;
  year: number | null;
  isHidden: boolean;
  addedAt: number;
  tmdbLastFetchAt: number | null;
  playlistOrder: number;
  omdbImdbRating: string | null;
  omdbRottenTomatoesScore: number | null;
  omdbMetacriticScore: number | null;
  omdbAudienceScore: number | null;
  omdbLastFetchAt: number | null;
}

export interface Series {
  id: number;
  playlistId: number;
  name: string;
  logoUrl: string | null;
  category: string | null;
  categoryId: string | null;
  trendingCategory: string | null;
  xtreamSeriesId: number | null;
  xtreamPlot: string | null;
  xtreamBackdropUrl: string | null;
  xtreamCast: string | null;
  xtreamDirector: string | null;
  xtreamGenre: string | null;
  xtreamRating: string | null;
  tmdbId: number | null;
  tmdbImdbId: string | null;
  tmdbPosterPath: string | null;
  tmdbBackdropPath: string | null;
  tmdbName: string | null;
  tmdbOriginalName: string | null;
  tmdbOverview: string | null;
  tmdbFirstAirDate: string | null;
  tmdbVoteAverage: number | null;
  tmdbVoteCount: number | null;
  tmdbPopularity: number | null;
  tmdbGenres: string | null;
  tmdbNumberOfSeasons: number | null;
  tmdbNumberOfEpisodes: number | null;
  tmdbCast: string | null;
  tmdbCastJson: string | null;
  tmdbCrewJson: string | null;
  tmdbStatus: string | null;
  tmdbTrailerKey: string | null;
  tmdbAgeRating: string | null;
  tmdbAgeRatingCheckedAt: number | null;
  tmdbLogoPath: string | null;
  tmdbLogoOptionsJson: string | null;
  seasonCount: number;
  episodeCount: number;
  isHidden: boolean;
  addedAt: number;
  tmdbLastFetchAt: number | null;
  playlistOrder: number;
  year: number | null;
  latestEpisodeAddedAt: number | null;
  latestEpisodeSeason: number | null;
  latestEpisodeNumber: number | null;
  episodesLastFetchedAt: number | null;
  omdbImdbRating: string | null;
  omdbRottenTomatoesScore: number | null;
  omdbMetacriticScore: number | null;
  omdbAudienceScore: number | null;
  omdbLastFetchAt: number | null;
}

export interface Episode {
  id: number;
  seriesId: number;
  name: string;
  streamUrl: string;
  seasonNumber: number;
  episodeNumber: number;
  xtreamEpisodeId: number | null;
  plot: string | null;
  thumbnailUrl: string | null;
  containerExtension: string | null;
  tmdbEpisodeId: number | null;
  tmdbName: string | null;
  tmdbOverview: string | null;
  tmdbStillPath: string | null;
  tmdbAirDate: string | null;
  tmdbVoteAverage: number | null;
  tmdbRuntime: number | null;
  duration: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  resolution: string | null;
  addedAt: number;
}

export interface StreamProvider {
  id: number;
  movieId: number | null;
  seriesId: number | null;
  tmdbId: number | null;
  playlistId: number;
  streamUrl: string;
  originalName: string;
  category: string | null;
  categoryId: string | null;
  xtreamStreamId: number | null;
  containerExtension: string | null;
  logoUrl: string | null;
  year: number | null;
  quality: StreamQuality;
  qualityRank: number;
  resolution: string | null;
  language: string | null;
  isExtended: boolean;
  isHdr: boolean;
  is4K: boolean;
  durationSeconds: number | null;
  providerName: string | null;
  playlistOrder: number;
  isPrimary: boolean;
  addedAt: number;
  lastUsedAt: number | null;
  detectedHeight: number | null;
  detectedAt: number | null;
}

export interface EpgProgram {
  id: number;
  channelId: number;
  epgChannelId: string;
  title: string;
  description: string | null;
  startTime: number;
  endTime: number;
  category: string | null;
  iconUrl: string | null;
  rating: string | null;
  episode: string | null;
  hasCatchup: boolean;
  catchupUrl: string | null;
  addedAt: number;
}

export interface Favorite {
  id: number;
  profileId: number;
  contentType: ContentType;
  contentId: number;
  title: string;
  posterUrl: string | null;
  category: string | null;
  addedAt: number;
}

export interface FavoriteCategory {
  id: number;
  profileId: number;
  categoryType: string;
  categoryName: string;
  addedAt: number;
}

export interface CustomGroup {
  id: number;
  profileId: number;
  name: string;
  description: string | null;
  coverUrl: string | null;
  color: string;
  autoPlayNext: boolean;
  loopPlayback: boolean;
  displayOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface GroupItem {
  id: number;
  groupId: number;
  contentType: ContentType;
  contentId: number;
  displayOrder: number;
  title: string;
  subtitle: string | null;
  posterUrl: string | null;
  streamUrl: string | null;
  isWatched: boolean;
  addedAt: number;
}

export interface WatchProgress {
  id: number;
  profileId: number;
  contentType: ContentType;
  contentId: number;
  seriesId: number | null;
  season: number | null;
  episode: number | null;
  position: number;
  duration: number;
  isCompleted: boolean;
  lastWatchedAt: number;
  createdAt: number;
}

export interface UserTaste {
  id: number;
  profileId: number;
  contentType: ContentType;
  tmdbId: number;
  title: string;
  posterPath: string | null;
  year: number | null;
  status: TasteStatus;
  addedAt: number;
}

export interface DownloadedContent {
  id: number;
  contentType: ContentType;
  contentId: number;
  title: string;
  posterUrl: string | null;
  downloadedAt: number;
  downloadSize: number;
  cacheKey: string;
  streamUrl: string;
  seriesId: number | null;
  seriesName: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  downloadProgress: number;
  isComplete: boolean;
}

export interface DownloadTaskInfo {
  id: string;
  title: string;
  url: string;
  output_path: string;
  state: "queued" | "downloading" | "completed" | "failed" | "cancelled";
  progress_percent: number;
  downloaded_bytes: number;
  total_bytes: number | null;
  error: string | null;
}

export interface MediaSegment {
  id: number;
  contentType: ContentType;
  type: SegmentType;
  contentId: number | null;
  seriesId: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  tmdbId: number | null;
  imdbId: string | null;
  startMs: number;
  endMs: number | null;
  durationMs: number;
  source: SegmentSource;
  confidence: number;
  fingerprint: number[] | null;
  createdAt: number;
  updatedAt: number;
}

export interface SerieATeam {
  id: number | null;
  name: string | null;
  short_name: string | null;
  tla: string | null;
  crest: string | null;
}

export interface SerieAMatch {
  id: number;
  utc_date: string;
  utc_date_millis: number;
  status: string;
  matchday: number | null;
  home_team: SerieATeam;
  away_team: SerieATeam;
  home_score: number | null;
  away_score: number | null;
}

export interface MatchIncident {
  incident_type: string;
  time: number | null;
  is_home: boolean;
  player: string | null;
  player_in: string | null;
  player_out: string | null;
  assist: string | null;
  card_type: string | null;
  text: string | null;
}

export interface LineupPlayer {
  name: string;
  shirt_number: number | null;
  substitute: boolean;
}

export interface SerieATabellino {
  incidents: MatchIncident[];
  home_formation: string | null;
  away_formation: string | null;
  home_players: LineupPlayer[];
  away_players: LineupPlayer[];
  lineups_confirmed: boolean;
  home_score?: number | null;
  away_score?: number | null;
  status?: string | null;
  display_clock?: string | null;
}

export interface PlayerSnapshot {
  paused: boolean;
  position_sec: number;
  duration_sec: number;
  speed: number;
  volume: number;
  video_width: number;
  video_height: number;
  quality_label: string | null;
  demuxer_cache_duration: number;
  buffering: boolean;
}

export interface MediaTrack {
  id: number;
  track_type: string;
  title: string | null;
  lang: string | null;
  codec: string | null;
  selected: boolean;
}

export interface PlayerState {
  active: boolean;
  title: string;
  url: string;
  isLive: boolean;
  snapshot: PlayerSnapshot;
  tracks: MediaTrack[];
}

export interface SleepTimerState {
  minutes: number;
  remaining_seconds: number;
  active: boolean;
}

export type VideoLayoutMode =
  | { mode: "fullscreen" }
  | { mode: "live_mini_panel" }
  | { mode: "multiscreen"; slot: number; total_slots: number };

export interface HomeData {
  profileId: number | null;
  playlistId: number | null;
  continueWatching: WatchProgress[];
  recentMovies: Movie[];
  recentSeries: Series[];
  favoriteChannels: Channel[];
  categoriesMovies: Category[];
  categoriesSeries: Category[];
}

export interface HeroSlideDto {
  kind: "movie" | "series" | "serie_a";
  movie: Movie | null;
  series: Series | null;
  serieAMatch: SerieAMatch | null;
  watchProgress: WatchProgress | null;
  resumeSeason: number | null;
  resumeEpisode: number | null;
  isCwDerived: boolean;
}

export interface GenreCarousel {
  genre: string;
  movies: Movie[];
  series: Series[];
}

export interface ContinueWatchingItemDto {
  watchProgressId: number;
  contentType: ContentType;
  contentId: number;
  seriesId: number | null;
  title: string;
  posterUrl: string | null;
  backdropUrl: string | null;
  streamUrl: string | null;
  tmdbId: number | null;
  imdbId: string | null;
  position: number;
  duration: number;
  progressPercent: number;
  remainingMinutes: number;
  season: number | null;
  episode: number | null;
  lastWatchedAt: number;
  isUpNext: boolean;
}

export interface TabDataResponse {
  tab: string;
  profileId: number | null;
  playlistId: number | null;
  heroItems: HeroSlideDto[];
  trendingMovies: Movie[];
  trendingSeries: Series[];
  recommendedMovies: Movie[];
  recommendedSeries: Series[];
  continueWatching: WatchProgress[];
  continueWatchingItems?: ContinueWatchingItemDto[];
  recentMovies: Movie[];
  recentSeries: Series[];
  favoriteChannels: Channel[];
  categoriesMovies: Category[];
  categoriesSeries: Category[];
  watchedMovieIds: number[];
  watchedSeriesIds: number[];
  genreRows: GenreCarousel[];
}

export interface SearchResults {
  channels: Channel[];
  movies: Movie[];
  series: Series[];
}

export interface TmdbLogoOption {
  path: string;
  lang: string;
  ar: number;
  vote: number;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
  order: number;
}

export interface TmdbCrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path: string | null;
}

export interface TmdbMovieDetails {
  tmdb_id: number;
  imdb_id: string | null;
  title: string;
  original_title: string;
  overview: string | null;
  runtime: number | null;
  poster_path: string | null;
  backdrop_path: string | null;
  logo_path: string | null;
  logo_options: TmdbLogoOption[];
  vote_average: number;
  release_date: string | null;
  year: number | null;
  genres: string[];
  cast: TmdbCastMember[];
  crew: TmdbCrewMember[];
  director: string | null;
  trailer_key: string | null;
  certification: string | null;
}

export interface TmdbSeasonInfo {
  season_number: number;
  episode_count: number;
  name: string | null;
  poster_path: string | null;
  air_date: string | null;
}

export interface TmdbSeriesDetails {
  tmdb_id: number;
  imdb_id: string | null;
  name: string;
  original_name: string;
  overview: string | null;
  first_air_date: string | null;
  year: number | null;
  poster_path: string | null;
  backdrop_path: string | null;
  logo_path: string | null;
  logo_options: TmdbLogoOption[];
  vote_average: number;
  number_of_seasons: number;
  number_of_episodes: number;
  status: string | null;
  genres: string[];
  cast: TmdbCastMember[];
  crew: TmdbCrewMember[];
  trailer_key: string | null;
  certification: string | null;
  seasons: TmdbSeasonInfo[];
}

export interface TmdbPersonCredit {
  id: number;
  title: string;
  media_type: string;
  character: string | null;
  job: string | null;
  poster_path: string | null;
  release_date: string | null;
  vote_average: number;
}

export interface TmdbPersonDetails {
  id: number;
  name: string;
  biography: string | null;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  profile_path: string | null;
  known_for_department: string | null;
  credits: TmdbPersonCredit[];
}

export interface RatingInfo {
  imdb_rating: number | null;
  imdb_votes: string | null;
  imdb_id: string | null;
  rotten_tomatoes_score: number | null;
  audience_score: number | null;
  metacritic_score: number | null;
  rated: string | null;
  awards: string | null;
  box_office: string | null;
}

export interface MovieDetailsResponse {
  movie: Movie;
  providers: StreamProvider[];
  tmdb: TmdbMovieDetails | null;
  ratings: RatingInfo | null;
  watchProgress: WatchProgress | null;
  isFavorite: boolean;
}

export interface SeriesDetailsResponse {
  series: Series;
  episodes: Episode[];
  tmdb: TmdbSeriesDetails | null;
  ratings: RatingInfo | null;
  isFavorite: boolean;
}

export interface MovieEnding {
  explanation: string;
  source: "WIKIPEDIA_AND_AI" | "WIKIPEDIA" | "AI";
  wikipedia_url: string | null;
  wikipedia_title: string | null;
  confidence: string;
  warning: string | null;
}

export interface OpenSubtitlesStatus {
  loggedIn: boolean;
  username: string | null;
  remainingDownloads: number;
  vip: boolean;
}

export interface SubtitleResult {
  id: string;
  file_id: number;
  language: string;
  language_code: string;
  rating: number;
  download_count: number;
  release: string | null;
  file_name: string | null;
  is_hearing_impaired: boolean;
  is_hd: boolean;
  uploader_name: string | null;
  fps: number | null;
}

export interface StorageStats {
  dbSizeBytes: number;
  apiCacheSizeBytes: number;
  subtitlesSizeBytes: number;
  downloadsSizeBytes: number;
  backupsSizeBytes: number;
  totalSizeBytes: number;
}

export interface UpdateInfo {
  version_code: number;
  version_name: string;
  changelog: string;
  force_update: boolean;
  download_url: string;
}

export type UpdateCheckResult =
  | { status: "no_update_available" }
  | { status: "update_available"; info: UpdateInfo };

export interface BackupImportResult {
  profileCount: number;
  playlistCount: number;
  favoriteCount: number;
  watchProgressCount: number;
  customGroupCount: number;
}

export interface ApiKeysStatus {
  tmdbConfigured: boolean;
  omdbConfigured: boolean;
  openrouterConfigured: boolean;
  geminiConfigured: boolean;
}

export interface SetApiKeysInput {
  tmdbApiKey?: string;
  omdbApiKey?: string;
  openrouterApiKey?: string;
  geminiApiKey?: string;
}

export interface UserPreferencesData {
  currentProfileId: number | null;
  autoStartMode: string;
  autoStartProfileId: number | null;
  themeMode: string;
  accentColor: string;
  defaultAudioLanguage: string;
  defaultSubtitleLanguage: string;
  subtitlesEnabled: boolean;
  skipIntroEnabled: boolean;
  autoPlayNext: boolean;
  creditsDetectionEnabled: boolean;
  creditsDetectionDebug: boolean;
  creditsAudioEnabled: boolean;
  introdbEnabled: boolean;
  seekForwardSeconds: number;
  seekBackwardSeconds: number;
  resumeThresholdPercent: number;
  playerVolumeLevel: number;
  epgUrl: string | null;
  epgAutoUpdate: boolean;
  epgUpdateIntervalHours: number;
  epgUpdateMode: string;
  epgUpdateInterval: string;
  epgLastUpdate: number;
  epgTimezone: string;
  playlistAutoUpdate: boolean;
  playlistUpdateIntervalHours: number;
  downloadWifiOnly: boolean;
  maxConcurrentDownloads: number;
  updateBannerDismissedVersion: number;
  startupScreen: string;
  liveLayoutMode: string;
  setupComplete: boolean;
  welcomeShown: boolean;
  termsAccepted: boolean;
  tmdbLastUpdate: number;
  tmdbPopularLastUpdate: number;
  assistantTtsEnabled: boolean;
  assistantTtsVoice: string | null;
  assistantTtsLanguage: string;
  assistantTtsRate: number;
  assistantTtsPitch: number;
  assistantTtsVolume: number;
}

export interface SyncProgressEvent {
  playlistId: number;
  playlistName: string;
  stage: string;
  percent: number;
  message: string;
}

export interface LoadingPipelineResult {
  hasPlaylists: boolean;
  refreshedPlaylists: number;
  epgUpdated: boolean;
  trendingMoviesMatched: number;
  trendingSeriesMatched: number;
  enrichedMovies: number;
  enrichedSeries: number;
  logosPrefetched: number;
  serieAMatches: number;
}

// =========================================================================
// Typed Tauri API Wrapper
// =========================================================================

export const tauriApi = {
  // Profiles & Preferences
  getProfiles: () => invoke<Profile[]>("get_profiles"),
  createProfile: (input: CreateProfileInput) => invoke<Profile>("create_profile", { input }),
  updateProfile: (profile: Profile) => invoke<Profile>("update_profile", { profile }),
  deleteProfile: (profileId: number) => invoke<void>("delete_profile", { profileId }),
  selectProfile: (profileId: number) => invoke<Profile>("select_profile", { profileId }),
  getPrefs: () => invoke<UserPreferencesData>("get_prefs"),
  updatePrefs: (prefs: UserPreferencesData) => invoke<UserPreferencesData>("update_prefs", { prefs }),
  getApiKeysStatus: () => invoke<ApiKeysStatus>("get_api_keys_status"),
  setApiKeys: (input: SetApiKeysInput) => invoke<ApiKeysStatus>("set_api_keys", { input }),

  // Playlists & Sync
  getPlaylists: () => invoke<Playlist[]>("get_playlists"),
  addM3uPlaylist: (name: string, url: string) =>
    invoke<Playlist>("add_m3u_playlist", { name, url }),
  addXtreamPlaylist: (name: string, server: string, username: string, password: string) =>
    invoke<Playlist>("add_xtream_playlist", { name, server, username, password }),
  refreshAllPlaylists: () => invoke<Playlist[]>("refresh_all_playlists"),
  runLoadingPipeline: (forceRefresh?: boolean) =>
    invoke<LoadingPipelineResult>("run_loading_pipeline", {
      forceRefresh: forceRefresh ?? false,
    }),
  updatePlaylist: (playlist: Playlist) => invoke<Playlist>("update_playlist", { playlist }),
  deletePlaylist: (playlistId: number) => invoke<void>("delete_playlist", { playlistId }),
  getXtreamAccountInfo: (playlistId: number) =>
    invoke<XtreamAuthResponse>("get_xtream_account_info", { playlistId }),

  // Home & Catalog
  getHomeData: () => invoke<HomeData>("get_home_data"),
  getTabData: (tab: "HOME" | "MOVIES" | "SERIES", forceRefresh?: boolean) =>
    invoke<TabDataResponse>("get_tab_data", {
      tab,
      forceRefresh: forceRefresh ?? false,
    }),
  getCategories: (
    categoryType: CategoryType,
    playlistId?: number,
    includeHidden?: boolean
  ) => invoke<Category[]>("get_categories", { playlistId, categoryType, includeHidden }),
  getMovies: (playlistId?: number, category?: string, limit?: number, offset?: number) =>
    invoke<Movie[]>("get_movies", { playlistId, category, limit, offset }),
  getSeries: (playlistId?: number, category?: string, limit?: number, offset?: number) =>
    invoke<Series[]>("get_series", { playlistId, category, limit, offset }),
  getChannels: (playlistId?: number, category?: string, limit?: number, offset?: number) =>
    invoke<Channel[]>("get_channels", { playlistId, category, limit, offset }),
  getMovieDetails: (movieId: number) => invoke<MovieDetailsResponse>("get_movie_details", { movieId }),
  probeStreamProviderQuality: (providerId: number) =>
    invoke<{ height: number | null; category: string | null }>(
      "probe_stream_provider_quality",
      { providerId }
    ),
  getSeriesDetails: (seriesId: number) =>
    invoke<SeriesDetailsResponse>("get_series_details", { seriesId }),
  getSeriesEpisodes: (seriesId: number, forceRefresh?: boolean) =>
    invoke<Episode[]>("get_series_episodes", { seriesId, forceRefresh }),
  getPersonDetails: (personId: number) =>
    invoke<TmdbPersonDetails>("get_person_details", { personId }),
  searchGlobal: (query: string, limitPerType?: number) =>
    invoke<SearchResults>("search_global", { query, limitPerType }),
  getSerieAMatches: (dateFrom?: string, dateTo?: string) =>
    invoke<SerieAMatch[]>("get_serie_a_matches", { dateFrom, dateTo }),
  getSerieAMatchChannels: (params: {
    homeName: string;
    homeShortName: string;
    awayName: string;
    awayShortName: string;
  }) =>
    invoke<Channel[]>("get_serie_a_match_channels", {
      homeName: params.homeName,
      homeShortName: params.homeShortName,
      awayName: params.awayName,
      awayShortName: params.awayShortName,
    }),
  getSerieATabellino: (params: {
    homeShortName: string;
    awayShortName: string;
    utcDateMillis: number;
  }) =>
    invoke<SerieATabellino | null>("get_serie_a_tabellino", {
      homeShortName: params.homeShortName,
      awayShortName: params.awayShortName,
      utcDateMillis: params.utcDateMillis,
    }),

  // User Actions
  toggleFavorite: (
    contentType: ContentType,
    contentId: number,
    title: string,
    posterUrl?: string | null,
    category?: string | null
  ) => invoke<boolean>("toggle_favorite", { contentType, contentId, title, posterUrl, category }),
  toggleCategoryFavorite: (categoryType: string, categoryName: string) =>
    invoke<boolean>("toggle_category_favorite", { categoryType, categoryName }),
  getFavoriteCategories: (categoryType?: string) =>
    invoke<FavoriteCategory[]>("get_favorite_categories", { categoryType }),
  getFavorites: () => invoke<Favorite[]>("get_favorites"),
  getCustomGroups: () => invoke<CustomGroup[]>("get_custom_groups"),
  createCustomGroup: (name: string, description?: string, color?: string) =>
    invoke<CustomGroup>("create_custom_group", { name, description, color }),
  renameCustomGroup: (groupId: number, name: string) =>
    invoke<void>("rename_custom_group", { groupId, name }),
  deleteCustomGroup: (groupId: number) => invoke<void>("delete_custom_group", { groupId }),
  addToCustomGroup: (
    groupId: number,
    contentType: ContentType,
    contentId: number,
    title: string,
    subtitle?: string | null,
    posterUrl?: string | null,
    streamUrl?: string | null
  ) =>
    invoke<number>("add_to_custom_group", {
      groupId,
      contentType,
      contentId,
      title,
      subtitle,
      posterUrl,
      streamUrl,
    }),
  removeFromCustomGroup: (groupId: number, contentType: ContentType, contentId: number) =>
    invoke<void>("remove_from_custom_group", { groupId, contentType, contentId }),
  getGroupItems: (groupId: number) => invoke<GroupItem[]>("get_group_items", { groupId }),
  getHistory: () => invoke<WatchProgress[]>("get_history"),
  deleteHistoryItems: (ids: number[]) => invoke<void>("delete_history_items", { ids }),
  clearHistory: () => invoke<void>("clear_history"),
  removeFromContinueWatching: (contentType: ContentType, contentId: number) =>
    invoke<void>("remove_from_continue_watching", { contentType, contentId }),
  markWatched: (
    contentType: ContentType,
    contentId: number,
    watched: boolean,
    seriesId?: number | null,
    season?: number | null,
    episode?: number | null
  ) =>
    invoke<void>("mark_watched", {
      contentType,
      contentId,
      seriesId,
      season,
      episode,
      watched,
    }),
  saveWatchProgress: (
    contentType: ContentType,
    contentId: number,
    position: number,
    duration: number,
    seriesId?: number | null,
    season?: number | null,
    episode?: number | null
  ) =>
    invoke<WatchProgress>("save_watch_progress", {
      contentType,
      contentId,
      seriesId,
      season,
      episode,
      position,
      duration,
    }),
  getWatchProgress: (contentType: ContentType, contentId: number) =>
    invoke<WatchProgress | null>("get_watch_progress", { contentType, contentId }),
  setTasteStatus: (
    contentType: ContentType,
    tmdbId: number,
    title: string,
    status: TasteStatus | null,
    posterPath?: string | null,
    year?: number | null
  ) =>
    invoke<void>("set_taste_status", {
      contentType,
      tmdbId,
      title,
      posterPath,
      year,
      status,
    }),
  getUserTastes: () => invoke<UserTaste[]>("get_user_tastes"),

  // AI, Subtitles, EPG, Downloads, Backup, Storage, Update
  getMovieEnding: (
    title: string,
    year: string,
    originalTitle?: string | null,
    director?: string | null
  ) => invoke<MovieEnding>("get_movie_ending", { title, originalTitle, year, director }),
  osLogin: (username: string, password: string) =>
    invoke<OpenSubtitlesStatus>("os_login", { username, password }),
  osLogout: () => invoke<void>("os_logout"),
  osStatus: () => invoke<OpenSubtitlesStatus>("os_status"),
  osSearchSubtitles: (params: {
    query?: string;
    imdbId?: string;
    tmdbId?: number;
    languages: string;
    mediaType?: string;
    season?: number;
    episode?: number;
  }) => invoke<SubtitleResult[]>("os_search_subtitles", params),
  osDownloadSubtitle: (fileId: number, contentTitle: string) =>
    invoke<string>("os_download_subtitle", { fileId, contentTitle }),
  refreshEpg: (playlistId?: number, force?: boolean) =>
    invoke<void>("refresh_epg", { playlistId, force }),
  getEpgPrograms: (channelId: number, fromMs?: number, toMs?: number) =>
    invoke<EpgProgram[]>("get_epg_programs", { channelId, fromMs, toMs }),
  enqueueDownload: (params: {
    id: string;
    title: string;
    url: string;
    contentType?: ContentType;
    contentId?: number;
    posterUrl?: string;
    seriesId?: number;
    seriesName?: string;
    seasonNumber?: number;
    episodeNumber?: number;
  }) => invoke<DownloadTaskInfo>("enqueue_download", params),
  getDownloads: () => invoke<DownloadTaskInfo[]>("get_downloads"),
  cancelDownload: (id: string) => invoke<void>("cancel_download", { id }),
  deleteDownload: (id: string) => invoke<void>("delete_download", { id }),
  exportBackup: (destPath?: string) => invoke<string>("export_backup", { destPath }),
  importBackup: (srcPath: string) => invoke<BackupImportResult>("import_backup", { srcPath }),
  getStorageStats: () => invoke<StorageStats>("get_storage_stats"),
  clearCache: () => invoke<void>("clear_cache"),
  checkUpdate: () => invoke<UpdateCheckResult>("check_update"),
  downloadAndInstallUpdate: (downloadUrl: string) =>
    invoke<void>("download_and_install_update", { downloadUrl }),

  // Player & Multiscreen
  playerOpen: (params: {
    url: string;
    title: string;
    isLive: boolean;
    startPositionSec?: number;
    layout?: VideoLayoutMode;
    contentType?: ContentType;
    contentId?: number;
    seriesId?: number;
    seasonNumber?: number;
    episodeNumber?: number;
  }) => invoke<PlayerSnapshot>("player_open", params),
  playerSetBounds: (bounds: {
    x?: number;
    y?: number;
    width: number;
    height: number;
    layout?: VideoLayoutMode;
    visible?: boolean;
  }) => invoke<void>("player_set_bounds", { bounds }),
  playerCommand: (action: string, arg?: unknown) =>
    invoke<PlayerSnapshot>("player_command", { action, arg }),
  playerClose: () => invoke<void>("player_close"),
  multiscreenOpen: (slots: Array<{ url: string; title: string; isLive?: boolean }>) =>
    invoke<void>("multiscreen_open", { slots }),
  multiscreenSetBounds: (width?: number, height?: number) =>
    invoke<void>("multiscreen_set_bounds", { width, height }),
  multiscreenSetAudioSlot: (slot: number) =>
    invoke<void>("multiscreen_set_audio_slot", { slot }),
  multiscreenClose: () => invoke<void>("multiscreen_close"),
  sleepTimerSet: (minutes: number) => invoke<SleepTimerState>("sleep_timer_set", { minutes }),
  sleepTimerStatus: () => invoke<SleepTimerState>("sleep_timer_status"),
  saveManualSegment: (params: {
    contentType: ContentType;
    segmentType: SegmentType;
    contentId?: number;
    seriesId?: number;
    seasonNumber?: number;
    episodeNumber?: number;
    tmdbId?: number;
    imdbId?: string;
    startMs: number;
    endMs?: number;
    durationMs: number;
  }) => invoke<MediaSegment>("save_manual_segment", params),
  getMediaSegments: (params: {
    contentType: ContentType;
    contentId: number;
    imdbId?: string;
    seasonNumber?: number;
    episodeNumber?: number;
    durationMs?: number;
  }) => invoke<MediaSegment[]>("get_media_segments", params),

  // Event Listeners
  onSyncProgress: (cb: (event: SyncProgressEvent) => void): Promise<UnlistenFn> =>
    listen<SyncProgressEvent>("sync-progress", (e) => cb(e.payload)),
  onPlayerState: (cb: (event: PlayerState) => void): Promise<UnlistenFn> =>
    listen<PlayerState>("player-state", (e) => cb(e.payload)),
  onSleepTimerExpired: (cb: (state: SleepTimerState) => void): Promise<UnlistenFn> =>
    listen<SleepTimerState>("sleep-timer-expired", (e) => cb(e.payload)),
};
