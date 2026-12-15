import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Heart,
  ListPlus,
  Play,
  Plus,
  Sparkles,
  User,
  Youtube,
} from "lucide-react";
import {
  CustomGroup,
  Episode,
  Movie,
  MovieDetailsResponse,
  MovieEnding,
  Series,
  SeriesDetailsResponse,
  StreamProvider,
  TmdbCastMember,
  TmdbCrewMember,
  WatchProgress,
  tauriApi,
} from "../../api/tauri";
import {
  AgeRatingBadge,
  AuroraBackground,
  CarouselItemData,
  GlassDialog,
  GlassSurface,
  RatingsBadges,
  TvCarouselRow,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface DetailsScreenProps extends NavProps {
  contentType: "MOVIE" | "SERIES";
  contentId: number;
  tmdbId?: number | null;
}

interface PersonEntry {
  id: number;
  name: string;
  role: string;
  profilePath: string | null;
}

function tmdbImage(path?: string | null, size = "w500", fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/${size}${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

function formatDuration(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m} min`;
}

function safeParseJson<T>(raw?: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const DetailsScreen: React.FC<DetailsScreenProps> = ({
  contentType,
  contentId,
  navigate,
  goBack,
}) => {
  const isMovie = contentType === "MOVIE";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [movieData, setMovieData] = useState<MovieDetailsResponse | null>(null);
  const [seriesData, setSeriesData] = useState<SeriesDetailsResponse | null>(null);
  const [history, setHistory] = useState<WatchProgress[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [isMovieWatched, setIsMovieWatched] = useState(false);

  // Series seasons & episodes
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [episodes, setEpisodes] = useState<Episode[]>([]);

  // Related suggestions
  const [relatedItems, setRelatedItems] = useState<CarouselItemData[]>([]);

  // Dialogs
  const [showQualityDialog, setShowQualityDialog] = useState(false);
  const [probedHeights, setProbedHeights] = useState<Record<number, number>>({});
  const [probedCategories, setProbedCategories] = useState<Record<number, string>>({});
  const [probingProviderId, setProbingProviderId] = useState<number | null>(null);
  const attemptedProbeIdsRef = useRef<Set<number>>(new Set());
  const [showListsDialog, setShowListsDialog] = useState(false);
  const [customGroups, setCustomGroups] = useState<CustomGroup[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<number>>(new Set());
  const [newListName, setNewListName] = useState("");
  const [creatingList, setCreatingList] = useState(false);

  // Movie Ending AI dialog
  const [showEndingDialog, setShowEndingDialog] = useState(false);
  const [endingLoading, setEndingLoading] = useState(false);
  const [endingData, setEndingData] = useState<MovieEnding | null>(null);
  const [endingError, setEndingError] = useState<string | null>(null);

  // Series Watched dialog
  const [showWatchedDialog, setShowWatchedDialog] = useState(false);
  const [watchedDialogSeason, setWatchedDialogSeason] = useState<number>(1);

  // Download feedback
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [plotExpanded, setPlotExpanded] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [backdropLoaded, setBackdropLoaded] = useState(false);

  const castRowRef = useRef<HTMLDivElement | null>(null);
  const episodesRowRef = useRef<HTMLDivElement | null>(null);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [hist, groups, tastes] = await Promise.all([
        tauriApi.getHistory().catch(() => []),
        tauriApi.getCustomGroups().catch(() => []),
        tauriApi.getUserTastes().catch(() => []),
      ]);
      setHistory(hist);
      setCustomGroups(groups);

      if (isMovie) {
        const res = await tauriApi.getMovieDetails(contentId);
        setMovieData(res);
        setSeriesData(null);
        setIsFavorite(res.isFavorite);
        setIsMovieWatched(Boolean(res.watchProgress?.isCompleted));

        const tid = res.tmdb?.tmdb_id ?? res.movie.tmdbId;
        setInWatchlist(
          Boolean(
            tid &&
              tastes.some(
                (t) =>
                  t.tmdbId === tid &&
                  t.contentType === "MOVIE" &&
                  t.status === "WANT_TO_WATCH"
              )
          )
        );

        // Related movies
        const cat = res.movie.category;
        tauriApi
          .getMovies(undefined, cat ?? undefined, 24, 0)
          .then((list: Movie[]) => {
            setRelatedItems(
              list
                .filter((m) => m.id !== res.movie.id)
                .slice(0, 16)
                .map((m) => ({
                  id: m.id,
                  title: m.tmdbTitle || m.cleanName || m.name,
                  contentType: "MOVIE",
                  posterUrl: tmdbImage(m.tmdbPosterPath, "w342", m.logoUrl),
                  rating: m.tmdbVoteAverage,
                  year: m.year,
                }))
            );
          })
          .catch(() => {});
      } else {
        const res = await tauriApi.getSeriesDetails(contentId);
        setSeriesData(res);
        setMovieData(null);
        setIsFavorite(res.isFavorite);

        let eps = res.episodes || [];
        if (eps.length === 0) {
          eps = await tauriApi.getSeriesEpisodes(contentId).catch(() => []);
        }
        setEpisodes(eps);

        const seasonNums = Array.from(new Set(eps.map((e) => e.seasonNumber))).sort(
          (a, b) => a - b
        );
        if (seasonNums.length > 0) {
          setSelectedSeason(seasonNums[0]);
          setWatchedDialogSeason(seasonNums[0]);
        }

        const tid = res.tmdb?.tmdb_id ?? res.series.tmdbId;
        setInWatchlist(
          Boolean(
            tid &&
              tastes.some(
                (t) =>
                  t.tmdbId === tid &&
                  t.contentType === "SERIES" &&
                  t.status === "WANT_TO_WATCH"
              )
          )
        );

        // Related series
        const cat = res.series.category;
        tauriApi
          .getSeries(undefined, cat ?? undefined, 24, 0)
          .then((list: Series[]) => {
            setRelatedItems(
              list
                .filter((s) => s.id !== res.series.id)
                .slice(0, 16)
                .map((s) => ({
                  id: s.id,
                  title: s.tmdbName || s.name,
                  contentType: "SERIES",
                  posterUrl: tmdbImage(s.tmdbPosterPath, "w342", s.logoUrl),
                  rating: s.tmdbVoteAverage,
                  year: s.year,
                }))
            );
          })
          .catch(() => {});
      }

      // Check which custom groups contain this item
      const membership = new Set<number>();
      await Promise.all(
        groups.map(async (g) => {
          const items = await tauriApi.getGroupItems(g.id).catch(() => []);
          if (
            items.some(
              (it) => it.contentType === contentType && it.contentId === contentId
            )
          ) {
            membership.add(g.id);
          }
        })
      );
      setSelectedGroupIds(membership);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore nel caricamento dei dettagli");
    } finally {
      setLoading(false);
    }
  }, [contentId, contentType, isMovie]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !showQualityDialog &&
        !showListsDialog &&
        !showEndingDialog &&
        !showWatchedDialog
      ) {
        goBack();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    goBack,
    showQualityDialog,
    showListsDialog,
    showEndingDialog,
    showWatchedDialog,
  ]);

  // Derived metadata
  const title = useMemo(() => {
    if (isMovie && movieData) {
      return (
        movieData.tmdb?.title ||
        movieData.movie.tmdbTitle ||
        movieData.movie.cleanName ||
        movieData.movie.name
      );
    }
    if (!isMovie && seriesData) {
      return seriesData.tmdb?.name || seriesData.series.tmdbName || seriesData.series.name;
    }
    return "";
  }, [isMovie, movieData, seriesData]);

  const originalTitle = isMovie
    ? movieData?.tmdb?.original_title || movieData?.movie.tmdbOriginalTitle
    : seriesData?.tmdb?.original_name || seriesData?.series.tmdbOriginalName;

  const year = useMemo(() => {
    if (isMovie && movieData) {
      return (
        movieData.tmdb?.year ??
        movieData.movie.year ??
        (movieData.movie.tmdbReleaseDate
          ? Number.parseInt(movieData.movie.tmdbReleaseDate.slice(0, 4), 10) || null
          : null)
      );
    }
    if (!isMovie && seriesData) {
      return (
        seriesData.tmdb?.year ??
        seriesData.series.year ??
        (seriesData.series.tmdbFirstAirDate
          ? Number.parseInt(seriesData.series.tmdbFirstAirDate.slice(0, 4), 10) || null
          : null)
      );
    }
    return null;
  }, [isMovie, movieData, seriesData]);

  const genresList = useMemo(() => {
    if (isMovie && movieData) {
      if (movieData.tmdb?.genres?.length) return movieData.tmdb.genres.slice(0, 3);
      const raw = movieData.movie.tmdbGenres || movieData.movie.xtreamGenre || "";
      return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
    }
    if (!isMovie && seriesData) {
      if (seriesData.tmdb?.genres?.length) return seriesData.tmdb.genres.slice(0, 3);
      const raw = seriesData.series.tmdbGenres || seriesData.series.xtreamGenre || "";
      return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3);
    }
    return [];
  }, [isMovie, movieData, seriesData]);

  const plot = isMovie
    ? movieData?.tmdb?.overview ||
      movieData?.movie.tmdbOverview ||
      movieData?.movie.xtreamPlot ||
      ""
    : seriesData?.tmdb?.overview ||
      seriesData?.series.tmdbOverview ||
      seriesData?.series.xtreamPlot ||
      "";

  const posterUrl = isMovie
    ? tmdbImage(
        movieData?.tmdb?.poster_path || movieData?.movie.tmdbPosterPath,
        "w500",
        movieData?.movie.logoUrl
      )
    : tmdbImage(
        seriesData?.tmdb?.poster_path || seriesData?.series.tmdbPosterPath,
        "w500",
        seriesData?.series.logoUrl
      );

  const backdropUrl = isMovie
    ? tmdbImage(
        movieData?.tmdb?.backdrop_path || movieData?.movie.tmdbBackdropPath,
        "w1280",
        movieData?.movie.xtreamBackdropUrl || posterUrl
      )
    : tmdbImage(
        seriesData?.tmdb?.backdrop_path || seriesData?.series.tmdbBackdropPath,
        "w1280",
        seriesData?.series.xtreamBackdropUrl || posterUrl
      );

  const logoUrl = isMovie
    ? tmdbImage(movieData?.tmdb?.logo_path || movieData?.movie.tmdbLogoPath, "w500")
    : tmdbImage(seriesData?.tmdb?.logo_path || seriesData?.series.tmdbLogoPath, "w500");

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  useEffect(() => {
    setBackdropLoaded(false);
  }, [backdropUrl]);

  const certification = isMovie
    ? movieData?.tmdb?.certification || movieData?.movie.tmdbAgeRating
    : seriesData?.tmdb?.certification || seriesData?.series.tmdbAgeRating;

  const trailerKey = isMovie
    ? movieData?.tmdb?.trailer_key ||
      movieData?.movie.tmdbTrailerKey ||
      movieData?.movie.xtreamYoutubeTrailer
    : seriesData?.tmdb?.trailer_key || seriesData?.series.tmdbTrailerKey;

  const durationText = useMemo(() => {
    if (isMovie && movieData) {
      const mins =
        movieData.tmdb?.runtime ??
        movieData.movie.tmdbRuntime ??
        (movieData.movie.duration ? Math.round(movieData.movie.duration / 60) : null);
      return formatDuration(mins);
    }
    if (!isMovie && seriesData) {
      const sCount =
        seriesData.tmdb?.number_of_seasons || seriesData.series.seasonCount || 0;
      const eCount =
        seriesData.tmdb?.number_of_episodes ||
        episodes.length ||
        seriesData.series.episodeCount ||
        0;
      if (sCount > 0 && eCount > 0) return `${sCount} stagioni · ${eCount} episodi`;
      if (sCount > 0) return `${sCount} stagioni`;
      if (eCount > 0) return `${eCount} episodi`;
    }
    return null;
  }, [episodes.length, isMovie, movieData, seriesData]);

  // Cast & Regia
  const people = useMemo<PersonEntry[]>(() => {
    const result: PersonEntry[] = [];
    const seen = new Set<number>();

    const crewList: TmdbCrewMember[] = isMovie
      ? movieData?.tmdb?.crew ||
        safeParseJson<TmdbCrewMember[]>(movieData?.movie.tmdbCrewJson) ||
        []
      : seriesData?.tmdb?.crew ||
        safeParseJson<TmdbCrewMember[]>(seriesData?.series.tmdbCrewJson) ||
        [];

    const directors = crewList.filter(
      (c) => c.job === "Director" || c.job === "Creator" || c.job === "Executive Producer"
    );
    for (const d of directors.slice(0, 3)) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      result.push({
        id: d.id,
        name: d.name,
        role: d.job === "Director" ? "Regia" : d.job,
        profilePath: d.profile_path,
      });
    }

    const castList: TmdbCastMember[] = isMovie
      ? movieData?.tmdb?.cast ||
        safeParseJson<TmdbCastMember[]>(movieData?.movie.tmdbCastJson) ||
        []
      : seriesData?.tmdb?.cast ||
        safeParseJson<TmdbCastMember[]>(seriesData?.series.tmdbCastJson) ||
        [];

    for (const c of castList.slice(0, 18)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      result.push({
        id: c.id,
        name: c.name,
        role: c.character || "Cast",
        profilePath: c.profile_path,
      });
    }
    return result;
  }, [isMovie, movieData, seriesData]);

  // Episode progress map
  const episodeProgressMap = useMemo(() => {
    const map = new Map<number, WatchProgress>();
    for (const h of history) {
      if (h.contentType === "EPISODE" || h.contentType === "SERIES") {
        map.set(h.contentId, h);
      }
    }
    return map;
  }, [history]);

  const seasons = useMemo(() => {
    const nums = Array.from(new Set(episodes.map((e) => e.seasonNumber))).sort(
      (a, b) => a - b
    );
    return nums;
  }, [episodes]);

  const seasonEpisodes = useMemo(
    () =>
      episodes
        .filter((e) => e.seasonNumber === selectedSeason)
        .sort((a, b) => a.episodeNumber - b.episodeNumber),
    [episodes, selectedSeason]
  );

  const watchedDialogEpisodes = useMemo(
    () =>
      episodes
        .filter((e) => e.seasonNumber === watchedDialogSeason)
        .sort((a, b) => a.episodeNumber - b.episodeNumber),
    [episodes, watchedDialogSeason]
  );

  // Resume / Play CTA info
  const playCta = useMemo(() => {
    if (isMovie && movieData) {
      const wp = movieData.watchProgress;
      if (wp && !wp.isCompleted && wp.position > 15000 && wp.duration > 0) {
        const rem = Math.max(1, Math.round((wp.duration - wp.position) / 60000));
        return {
          label: `Riprendi · ${rem}m rimasti`,
          episode: null as Episode | null,
        };
      }
      return {
        label: isMovieWatched ? "Riproduci di nuovo" : "Riproduci",
        episode: null as Episode | null,
      };
    }

    if (!isMovie && episodes.length > 0) {
      // Find most recently watched episode for this series
      const seriesHist = history
        .filter(
          (h) =>
            (h.seriesId === contentId || h.contentId === contentId) &&
            (h.contentType === "EPISODE" || h.contentType === "SERIES")
        )
        .sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);

      if (seriesHist.length > 0) {
        const latest = seriesHist[0];
        const ep = episodes.find((e) => e.id === latest.contentId);
        if (ep) {
          if (!latest.isCompleted && latest.position > 15000) {
            return {
              label: `Riprendi S${ep.seasonNumber} E${ep.episodeNumber}`,
              episode: ep,
            };
          }
          // Next episode
          const sorted = [...episodes].sort((a, b) =>
            a.seasonNumber !== b.seasonNumber
              ? a.seasonNumber - b.seasonNumber
              : a.episodeNumber - b.episodeNumber
          );
          const idx = sorted.findIndex((e) => e.id === ep.id);
          if (idx >= 0 && idx + 1 < sorted.length) {
            const nextEp = sorted[idx + 1];
            return {
              label: `Prossimo S${nextEp.seasonNumber} E${nextEp.episodeNumber}`,
              episode: nextEp,
            };
          }
        }
      }
      const firstEp = [...episodes].sort((a, b) =>
        a.seasonNumber !== b.seasonNumber
          ? a.seasonNumber - b.seasonNumber
          : a.episodeNumber - b.episodeNumber
      )[0];
      return {
        label: `Riproduci S${firstEp.seasonNumber} E${firstEp.episodeNumber}`,
        episode: firstEp,
      };
    }

    return { label: "Riproduci", episode: null as Episode | null };
  }, [contentId, episodes, history, isMovie, isMovieWatched, movieData]);

  // Play handlers
  const playMovieWithUrl = (streamUrl: string) => {
    if (!movieData) return;
    navigate({
      name: "player",
      contentType: "MOVIE",
      contentId: movieData.movie.id,
      streamUrl,
      title,
      posterUrl,
      backdropUrl,
      logoUrl,
      year,
      durationMinutes:
        movieData.tmdb?.runtime ?? movieData.movie.tmdbRuntime ?? null,
      genres: genresList.join(", "),
      plot,
      imdbId: movieData.tmdb?.imdb_id ?? movieData.movie.tmdbImdbId,
      tmdbId: movieData.tmdb?.tmdb_id ?? movieData.movie.tmdbId,
    });
  };

  const playEpisode = (ep: Episode) => {
    if (!seriesData) return;
    const epTitle = ep.tmdbName || ep.name;
    navigate({
      name: "player",
      contentType: "EPISODE",
      contentId: ep.id,
      streamUrl: ep.streamUrl,
      title,
      subtitle: `S${ep.seasonNumber} E${ep.episodeNumber} - ${epTitle}`,
      seriesId: seriesData.series.id,
      season: ep.seasonNumber,
      episode: ep.episodeNumber,
      posterUrl,
      backdropUrl,
      logoUrl,
      year,
      durationMinutes: ep.tmdbRuntime ?? null,
      genres: genresList.join(", "),
      plot: ep.tmdbOverview || ep.plot || plot,
      imdbId: seriesData.tmdb?.imdb_id ?? seriesData.series.tmdbImdbId,
      tmdbId: seriesData.tmdb?.tmdb_id ?? seriesData.series.tmdbId,
    });
  };

  const handlePrimaryPlay = () => {
    if (isMovie && movieData) {
      if (movieData.providers.length > 1) {
        setShowQualityDialog(true);
      } else {
        const url = movieData.providers[0]?.streamUrl || movieData.movie.streamUrl;
        playMovieWithUrl(url);
      }
      return;
    }
    if (!isMovie && playCta.episode) {
      playEpisode(playCta.episode);
    }
  };

  // Action handlers
  const handleOpenTrailer = async () => {
    if (!trailerKey) return;
    const url = trailerKey.startsWith("http")
      ? trailerKey
      : `https://www.youtube.com/watch?v=${trailerKey}`;
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank");
    }
  };

  const handleToggleFavorite = async () => {
    try {
      const next = await tauriApi.toggleFavorite(
        contentType,
        contentId,
        title,
        posterUrl,
        isMovie ? movieData?.movie.category : seriesData?.series.category
      );
      setIsFavorite(next);
    } catch {
      // ignore
    }
  };

  const handleToggleWatchlist = async () => {
    const tid = isMovie
      ? movieData?.tmdb?.tmdb_id ?? movieData?.movie.tmdbId
      : seriesData?.tmdb?.tmdb_id ?? seriesData?.series.tmdbId;
    if (!tid) return;
    const next = !inWatchlist;
    setInWatchlist(next);
    try {
      await tauriApi.setTasteStatus(
        contentType,
        tid,
        title,
        next ? "WANT_TO_WATCH" : null,
        posterUrl,
        year
      );
    } catch {
      setInWatchlist(!next);
    }
  };

  const handleToggleWatched = async () => {
    if (!isMovie) {
      setShowWatchedDialog(true);
      return;
    }
    const next = !isMovieWatched;
    setIsMovieWatched(next);
    try {
      await tauriApi.markWatched("MOVIE", contentId, next);
    } catch {
      setIsMovieWatched(!next);
    }
  };

  const handleToggleEpisodeWatched = async (ep: Episode) => {
    const existing = episodeProgressMap.get(ep.id);
    const next = !existing?.isCompleted;
    try {
      await tauriApi.markWatched(
        "EPISODE",
        ep.id,
        next,
        contentId,
        ep.seasonNumber,
        ep.episodeNumber
      );
      const hist = await tauriApi.getHistory().catch(() => []);
      setHistory(hist);
    } catch {
      // ignore
    }
  };

  const handleOpenEnding = async () => {
    setShowEndingDialog(true);
    if (endingData) return;
    setEndingLoading(true);
    setEndingError(null);
    try {
      const director = isMovie
        ? movieData?.tmdb?.director || movieData?.movie.tmdbDirector || movieData?.movie.xtreamDirector
        : null;
      const res = await tauriApi.getMovieEnding(
        title,
        year ? String(year) : "",
        originalTitle,
        director
      );
      setEndingData(res);
    } catch (err) {
      setEndingError(
        err instanceof Error
          ? err.message
          : "Impossibile recuperare il finale al momento."
      );
    } finally {
      setEndingLoading(false);
    }
  };

  const handleDownload = async () => {
    try {
      if (isMovie && movieData) {
        const url = movieData.providers[0]?.streamUrl || movieData.movie.streamUrl;
        await tauriApi.enqueueDownload({
          id: `movie_${movieData.movie.id}`,
          title,
          url,
          contentType: "MOVIE",
          contentId: movieData.movie.id,
          posterUrl: posterUrl || undefined,
        });
      } else if (!isMovie && playCta.episode && seriesData) {
        const ep = playCta.episode;
        await tauriApi.enqueueDownload({
          id: `episode_${ep.id}`,
          title: `${title} - S${ep.seasonNumber} E${ep.episodeNumber}`,
          url: ep.streamUrl,
          contentType: "EPISODE",
          contentId: ep.id,
          posterUrl: posterUrl || undefined,
          seriesId: seriesData.series.id,
          seriesName: title,
          seasonNumber: ep.seasonNumber,
          episodeNumber: ep.episodeNumber,
        });
      }
      setDownloadStatus("Aggiunto ai download");
      setTimeout(() => setDownloadStatus(null), 3000);
    } catch {
      setDownloadStatus("Errore download");
      setTimeout(() => setDownloadStatus(null), 3000);
    }
  };

  const handleToggleGroup = async (group: CustomGroup) => {
    const isIn = selectedGroupIds.has(group.id);
    try {
      if (isIn) {
        await tauriApi.removeFromCustomGroup(group.id, contentType, contentId);
        setSelectedGroupIds((prev) => {
          const next = new Set(prev);
          next.delete(group.id);
          return next;
        });
      } else {
        const streamUrl = isMovie ? movieData?.movie.streamUrl : null;
        await tauriApi.addToCustomGroup(
          group.id,
          contentType,
          contentId,
          title,
          year ? String(year) : null,
          posterUrl,
          streamUrl
        );
        setSelectedGroupIds((prev) => new Set(prev).add(group.id));
      }
    } catch {
      // ignore
    }
  };

  const handleCreateGroup = async () => {
    const trimmed = newListName.trim();
    if (!trimmed || creatingList) return;
    setCreatingList(true);
    try {
      const created = await tauriApi.createCustomGroup(trimmed);
      setCustomGroups((prev) => [...prev, created]);
      setNewListName("");
      await handleToggleGroup(created);
    } finally {
      setCreatingList(false);
    }
  };

  const scrollHorizontal = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    ref.current?.scrollBy({ left: dir * 420, behavior: "smooth" });
  };

  const ratings = isMovie ? movieData?.ratings : seriesData?.ratings;
  const tmdbVote = isMovie
    ? movieData?.tmdb?.vote_average ?? movieData?.movie.tmdbVoteAverage
    : seriesData?.tmdb?.vote_average ?? seriesData?.series.tmdbVoteAverage;
  const imdbRating =
    ratings?.imdb_rating != null
      ? ratings.imdb_rating.toFixed(1)
      : isMovie
        ? movieData?.movie.omdbImdbRating
        : seriesData?.series.omdbImdbRating;
  const rtScore =
    ratings?.rotten_tomatoes_score ??
    (isMovie
      ? movieData?.movie.omdbRottenTomatoesScore
      : seriesData?.series.omdbRottenTomatoesScore);
  const audienceScore =
    ratings?.audience_score ??
    (isMovie ? movieData?.movie.omdbAudienceScore : seriesData?.series.omdbAudienceScore);
  const metacriticScore =
    ratings?.metacritic_score ??
    (isMovie ? movieData?.movie.omdbMetacriticScore : seriesData?.series.omdbMetacriticScore);

  const providers: StreamProvider[] = movieData?.providers || [];

  useEffect(() => {
    attemptedProbeIdsRef.current.clear();
    setProbedHeights({});
    setProbedCategories({});
  }, [contentId]);

  useEffect(() => {
    if (!showQualityDialog) return;
    const list = movieData?.providers || [];
    if (list.length === 0) return;
    let cancelled = false;
    const pending = list.filter(
      (p) =>
        p.id > 0 &&
        !attemptedProbeIdsRef.current.has(p.id) &&
        ((p.detectedHeight ?? 0) <= 0 || !p.category)
    );
    if (pending.length === 0) return;

    const runProbes = async () => {
      for (const p of pending) {
        if (cancelled) break;
        setProbingProviderId(p.id);
        try {
          const res = await tauriApi.probeStreamProviderQuality(p.id);
          if (cancelled) break;
          attemptedProbeIdsRef.current.add(p.id);
          if (res?.height && res.height > 0) {
            setProbedHeights((prev) => ({ ...prev, [p.id]: res.height! }));
          }
          if (res?.category) {
            setProbedCategories((prev) => ({ ...prev, [p.id]: res.category! }));
          }
        } catch {
          if (cancelled) break;
          attemptedProbeIdsRef.current.add(p.id);
        } finally {
          if (!cancelled) {
            setProbingProviderId((cur) => (cur === p.id ? null : cur));
          }
        }
        await new Promise((r) => setTimeout(r, 120));
      }
    };

    runProbes();
    return () => {
      cancelled = true;
      setProbingProviderId(null);
    };
  }, [showQualityDialog, movieData?.movie.id]);

  return (
    <div
      className="details-screen-enter"
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        background: "var(--surface-0)",
      }}
    >
      <AuroraBackground />
      <WindowTitleBar title={title || "Dettagli"} />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        {/* Full-bleed Backdrop + Ocean Scrim */}
        {backdropUrl && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 620,
              pointerEvents: "none",
              overflow: "hidden",
            }}
          >
            <img
              src={backdropUrl}
              alt=""
              decoding="async"
              onLoad={() => setBackdropLoaded(true)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 22%",
                filter: "saturate(1.08)",
                opacity: backdropLoaded ? 1 : 0,
                transform: backdropLoaded ? "scale(1)" : "scale(1.03)",
                transition:
                  "opacity 520ms cubic-bezier(0.22, 1, 0.36, 1), transform 620ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(180deg, rgba(4, 7, 12, 0.35) 0%, rgba(4, 7, 12, 0.20) 18%, rgba(4, 7, 12, 0.45) 38%, rgba(4, 7, 12, 0.78) 58%, rgba(4, 7, 12, 0.93) 74%, rgba(4, 7, 12, 1) 88%, rgba(4, 7, 12, 1) 100%)",
              }}
            />
          </div>
        )}

        {/* Top-left circular Back button */}
        <div
          style={{
            position: "relative",
            zIndex: 10,
            padding: "20px 36px 0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <button
            type="button"
            onClick={goBack}
            aria-label="Indietro"
            className="glass-surface tv-focus-pill"
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              border: "none",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-primary)",
              background: "rgba(4, 7, 12, 0.62)",
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={20} />
          </button>

          {downloadStatus && (
            <GlassSurface
              accentBorder
              style={{
                padding: "8px 16px",
                borderRadius: 9999,
                fontSize: 13,
                fontWeight: 600,
                color: "var(--text-primary)",
              }}
            >
              {downloadStatus}
            </GlassSurface>
          )}
        </div>

        {loading ? (
          <div
            style={{
              position: "relative",
              zIndex: 2,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: "80px 40px",
              gap: 18,
            }}
          >
            <div
              className="skeleton-shimmer"
              style={{ width: 320, height: 72, borderRadius: 14 }}
            />
            <div
              className="skeleton-shimmer"
              style={{ width: 260, height: 28, borderRadius: 9999 }}
            />
            <div
              className="skeleton-shimmer"
              style={{ width: 520, height: 80, borderRadius: 14 }}
            />
          </div>
        ) : error ? (
          <div style={{ position: "relative", zIndex: 2, padding: "48px 40px" }}>
            <GlassSurface style={{ padding: 24, borderRadius: 16, maxWidth: 520, margin: "0 auto" }}>
              <div style={{ color: "var(--error)", fontWeight: 700, marginBottom: 10 }}>
                {error}
              </div>
              <button
                type="button"
                onClick={loadDetails}
                className="glass-surface tv-focus-pill"
                style={{
                  padding: "8px 18px",
                  borderRadius: 9999,
                  border: "none",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                }}
              >
                Riprova
              </button>
            </GlassSurface>
          </div>
        ) : (
          <div
            className="details-content-enter"
            style={{
              position: "relative",
              zIndex: 2,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              padding: "28px 48px 48px",
            }}
          >
            {/* Centered Logo or Title */}
            {logoUrl && !logoFailed ? (
              <img
                src={logoUrl}
                alt={title}
                onError={() => setLogoFailed(true)}
                style={{
                  maxHeight: 64,
                  maxWidth: 340,
                  objectFit: "contain",
                  marginBottom: 18,
                  filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.6))",
                }}
              />
            ) : (
              <h1
                style={{
                  margin: "0 0 16px",
                  fontFamily: "var(--font-display)",
                  fontSize: 40,
                  fontWeight: 800,
                  color: "var(--text-primary)",
                  textAlign: "center",
                  maxWidth: 780,
                  lineHeight: 1.15,
                  textShadow: "0 4px 20px rgba(0,0,0,0.6)",
                }}
              >
                {title}
              </h1>
            )}

            {/* Metadata Pills */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                marginBottom: 14,
              }}
            >
              {year && <MetaPill text={String(year)} />}
              {durationText && <MetaPill text={durationText} />}
              {genresList.map((g) => (
                <MetaPill key={g} text={g} />
              ))}
              <AgeRatingBadge rating={certification} />
            </div>

            {/* 5 Rating Pills */}
            <div style={{ marginBottom: 24 }}>
              <RatingsBadges
                variant="compact"
                imdbRating={imdbRating}
                rottenTomatoesScore={rtScore}
                audienceScore={audienceScore}
                metacriticScore={metacriticScore}
                tmdbRating={tmdbVote}
              />
            </div>

            {/* Primary Play / Resume CTA + 7 Circular Action Buttons */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "center",
                gap: 14,
                marginBottom: 28,
              }}
            >
              <button
                type="button"
                onClick={handlePrimaryPlay}
                className="tv-focus-pill"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "13px 28px",
                  borderRadius: 9999,
                  border: "1px solid rgba(var(--accent-rgb), 0.7)",
                  background: "var(--accent)",
                  color: "#FFFFFF",
                  fontFamily: "var(--font-display)",
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 0 28px rgba(var(--accent-rgb), 0.45)",
                }}
              >
                <Play size={18} fill="#FFFFFF" />
                <span>{playCta.label}</span>
              </button>

              {/* 1. Trailer YouTube */}
              <ActionCircleButton
                icon={<Youtube size={19} />}
                label="Trailer"
                disabled={!trailerKey}
                onClick={handleOpenTrailer}
              />

              {/* 2. Preferiti */}
              <ActionCircleButton
                icon={
                  <Heart
                    size={19}
                    fill={isFavorite ? "#E8112D" : "none"}
                    color={isFavorite ? "#E8112D" : "currentColor"}
                  />
                }
                label={isFavorite ? "Nei preferiti" : "Preferiti"}
                active={isFavorite}
                onClick={handleToggleFavorite}
              />

              {/* 3. Aggiungi a lista */}
              <ActionCircleButton
                icon={<ListPlus size={19} />}
                label="Liste"
                active={selectedGroupIds.size > 0}
                onClick={() => setShowListsDialog(true)}
              />

              {/* 4. Finale dei film (AI) */}
              {isMovie && (
                <ActionCircleButton
                  icon={<Sparkles size={19} />}
                  label="Finale AI"
                  onClick={handleOpenEnding}
                />
              )}

              {/* 5. Segna visto */}
              <ActionCircleButton
                icon={<CheckCircle2 size={19} />}
                label={isMovieWatched ? "Visto" : "Segna visto"}
                active={isMovieWatched}
                onClick={handleToggleWatched}
              />

              {/* 6. Watchlist */}
              <ActionCircleButton
                icon={
                  <Bookmark
                    size={19}
                    fill={inWatchlist ? "var(--accent)" : "none"}
                    color={inWatchlist ? "var(--accent)" : "currentColor"}
                  />
                }
                label="Watchlist"
                active={inWatchlist}
                onClick={handleToggleWatchlist}
              />

              {/* 7. Download */}
              <ActionCircleButton
                icon={<Download size={19} />}
                label="Download"
                onClick={handleDownload}
              />
            </div>

            {/* Centered Plot */}
            {plot && (
              <div
                style={{
                  maxWidth: 760,
                  textAlign: "center",
                  marginBottom: 34,
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-body)",
                    fontSize: 15,
                    lineHeight: "23px",
                    color: "var(--text-secondary)",
                    display: plotExpanded ? "block" : "-webkit-box",
                    WebkitLineClamp: plotExpanded ? undefined : 4,
                    WebkitBoxOrient: "vertical",
                    overflow: plotExpanded ? "visible" : "hidden",
                  }}
                >
                  {plot}
                </p>
                {plot.length > 260 && (
                  <button
                    type="button"
                    onClick={() => setPlotExpanded((v) => !v)}
                    style={{
                      marginTop: 6,
                      background: "transparent",
                      border: "none",
                      color: "var(--accent-light)",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {plotExpanded ? "Mostra meno" : "Leggi tutto"}
                  </button>
                )}
              </div>
            )}

            {/* Cast & Regia */}
            {people.length > 0 && (
              <section style={{ width: "100%", maxWidth: 1240, marginBottom: 36 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 14,
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 18,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Cast & Regia
                  </h2>
                  <div style={{ display: "flex", gap: 8 }}>
                    <ScrollArrowButton
                      dir="left"
                      onClick={() => scrollHorizontal(castRowRef, -1)}
                    />
                    <ScrollArrowButton
                      dir="right"
                      onClick={() => scrollHorizontal(castRowRef, 1)}
                    />
                  </div>
                </div>

                <div
                  ref={castRowRef}
                  style={{
                    display: "flex",
                    gap: 18,
                    overflowX: "auto",
                    paddingBottom: 8,
                  }}
                >
                  {people.map((p) => {
                    const avatar = tmdbImage(p.profilePath, "w185");
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          navigate({
                            name: "person",
                            personId: p.id,
                            personName: p.name,
                          })
                        }
                        className="tv-focus-pill"
                        style={{
                          width: 96,
                          flexShrink: 0,
                          background: "transparent",
                          border: "none",
                          padding: 4,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 8,
                          cursor: "pointer",
                          textAlign: "center",
                        }}
                      >
                        <div
                          style={{
                            width: 74,
                            height: 74,
                            borderRadius: "50%",
                            overflow: "hidden",
                            border: "1px solid var(--surface-border)",
                            background: "var(--surface-2)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {avatar ? (
                            <img
                              src={avatar}
                              alt={p.name}
                              loading="lazy"
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                              }}
                            />
                          ) : (
                            <User size={28} color="var(--text-tertiary)" />
                          )}
                        </div>
                        <div>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: "var(--text-primary)",
                              lineHeight: "15px",
                            }}
                          >
                            {p.name}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--text-tertiary)",
                              marginTop: 2,
                              display: "-webkit-box",
                              WebkitLineClamp: 1,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {p.role}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Series Seasons & Episodes */}
            {!isMovie && seasons.length > 0 && (
              <section style={{ width: "100%", maxWidth: 1240, marginBottom: 36 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {seasons.map((s) => {
                      const active = s === selectedSeason;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSelectedSeason(s)}
                          className={`glass-surface tv-focus-pill ${
                            active ? "glass-accent-border" : ""
                          }`}
                          style={{
                            padding: "8px 16px",
                            borderRadius: 9999,
                            border: "none",
                            background: active
                              ? "rgba(var(--accent-rgb), 0.24)"
                              : "var(--glass-fill)",
                            color: active
                              ? "var(--text-primary)"
                              : "var(--text-secondary)",
                            fontSize: 13,
                            fontWeight: active ? 700 : 500,
                            cursor: "pointer",
                          }}
                        >
                          {s === 0 ? "Speciali" : `Stagione ${s}`}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <ScrollArrowButton
                      dir="left"
                      onClick={() => scrollHorizontal(episodesRowRef, -1)}
                    />
                    <ScrollArrowButton
                      dir="right"
                      onClick={() => scrollHorizontal(episodesRowRef, 1)}
                    />
                  </div>
                </div>

                <div
                  ref={episodesRowRef}
                  style={{
                    display: "flex",
                    gap: 16,
                    overflowX: "auto",
                    paddingBottom: 10,
                  }}
                >
                  {seasonEpisodes.map((ep) => {
                    const still = tmdbImage(ep.tmdbStillPath, "w500", ep.thumbnailUrl || backdropUrl);
                    const prog = episodeProgressMap.get(ep.id);
                    const pct =
                      prog && prog.duration > 0
                        ? Math.min(100, Math.max(0, (prog.position / prog.duration) * 100))
                        : 0;
                    const epTitle = ep.tmdbName || ep.name;

                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => playEpisode(ep)}
                        className="tv-focus"
                        style={{
                          width: 260,
                          flexShrink: 0,
                          borderRadius: 12,
                          overflow: "hidden",
                          border: "1px solid var(--surface-border)",
                          background: "var(--surface-1)",
                          padding: 0,
                          textAlign: "left",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                        }}
                      >
                        <div
                          style={{
                            position: "relative",
                            width: "100%",
                            height: 146,
                            background: "var(--surface-2)",
                          }}
                        >
                          {still && (
                            <img
                              src={still}
                              alt={epTitle}
                              loading="lazy"
                              style={{
                                width: "100%",
                                height: "100%",
                                objectFit: "cover",
                              }}
                            />
                          )}
                          <div
                            style={{
                              position: "absolute",
                              top: 8,
                              left: 8,
                              padding: "3px 8px",
                              borderRadius: 6,
                              background: "rgba(4,7,12,0.75)",
                              color: "var(--text-primary)",
                              fontSize: 11,
                              fontWeight: 700,
                            }}
                          >
                            E{ep.episodeNumber}
                          </div>
                          {prog?.isCompleted && (
                            <div
                              style={{
                                position: "absolute",
                                top: 8,
                                right: 8,
                                width: 22,
                                height: 22,
                                borderRadius: "50%",
                                background: "var(--accent)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Check size={13} color="#FFFFFF" />
                            </div>
                          )}
                          {pct > 0 && !prog?.isCompleted && (
                            <div
                              style={{
                                position: "absolute",
                                left: 0,
                                right: 0,
                                bottom: 0,
                                height: 3,
                                background: "rgba(255,255,255,0.2)",
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: "100%",
                                  background: "var(--accent)",
                                }}
                              />
                            </div>
                          )}
                        </div>
                        <div style={{ padding: 12 }}>
                          <div
                            style={{
                              fontFamily: "var(--font-display)",
                              fontSize: 13,
                              fontWeight: 700,
                              color: "var(--text-primary)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {epTitle}
                          </div>
                          {(ep.tmdbOverview || ep.plot) && (
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 12,
                                color: "var(--text-tertiary)",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                                lineHeight: "16px",
                              }}
                            >
                              {ep.tmdbOverview || ep.plot}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Suggestions */}
            {relatedItems.length > 0 && (
              <section style={{ width: "100%", maxWidth: 1320 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-tertiary)",
                    textAlign: "center",
                    marginBottom: 8,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                  }}
                >
                  Scorri per i suggerimenti
                </div>
                <TvCarouselRow
                  row={{
                    id: "related",
                    title: isMovie ? "Film correlati" : "Serie correlate",
                    items: relatedItems,
                  }}
                  onItemClick={(item) =>
                    navigate({
                      name: "details",
                      contentType: isMovie ? "MOVIE" : "SERIES",
                      contentId: Number(item.id),
                    })
                  }
                />
              </section>
            )}
          </div>
        )}
      </div>

      {/* Quality / StreamProvider Dialog */}
      <GlassDialog
        open={showQualityDialog}
        onDismissRequest={() => setShowQualityDialog(false)}
        maxWidth={500}
      >
        <h2
          style={{
            margin: "0 0 14px",
            fontFamily: "var(--font-display)",
            fontSize: 19,
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Scegli sorgente e qualita
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {providers.map((p) => {
            const measuredHeight = probedHeights[p.id] ?? p.detectedHeight ?? null;
            const resolvedCategory = probedCategories[p.id] ?? p.category;
            const isProbing = probingProviderId === p.id;
            const detectedLabel =
              measuredHeight && measuredHeight > 0
                ? measuredHeight >= 2160
                  ? "4K"
                  : measuredHeight >= 1440
                    ? "1440p"
                    : measuredHeight >= 1080
                      ? "1080p"
                      : measuredHeight >= 720
                        ? "720p"
                        : measuredHeight >= 576
                          ? "576p"
                          : measuredHeight >= 480
                            ? "480p"
                            : `${measuredHeight}p`
                : null;
            const declaredLabel =
              p.is4K || p.quality === "UHD_4K" || p.quality === "UHD"
                ? "4K"
                : p.quality === "FHD"
                  ? "FHD"
                  : p.quality === "HD"
                    ? "HD"
                    : p.quality === "SD"
                      ? "SD"
                      : p.quality === "AUTO"
                        ? "AUTO"
                        : p.resolution || null;
            const badgeText = isProbing
              ? "Verifica..."
              : detectedLabel || declaredLabel;
            const metaParts = [
              p.language,
              p.isHdr ? "HDR" : null,
              p.isExtended ? "Extended" : null,
              p.containerExtension ? p.containerExtension.toUpperCase() : null,
            ].filter(Boolean);

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setShowQualityDialog(false);
                  playMovieWithUrl(p.streamUrl);
                }}
                className="glass-surface tv-focus-pill"
                style={{
                  width: "100%",
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  cursor: "pointer",
                  textAlign: "left",
                  color: "var(--text-primary)",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 14,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.originalName || p.providerName}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 6,
                      fontSize: 12,
                      color: "var(--text-tertiary)",
                      marginTop: 4,
                    }}
                  >
                    {resolvedCategory && (
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 6,
                          background: "rgba(255, 255, 255, 0.08)",
                          color: "var(--text-secondary)",
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {resolvedCategory}
                      </span>
                    )}
                    {metaParts.length > 0 && (
                      <span>{metaParts.join(" · ")}</span>
                    )}
                    {!resolvedCategory && metaParts.length === 0 && (
                      <span>Stream VOD</span>
                    )}
                  </div>
                </div>
                {badgeText && (
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 9999,
                      background: detectedLabel
                        ? "rgba(var(--accent-rgb), 0.28)"
                        : "rgba(255, 255, 255, 0.10)",
                      border: detectedLabel
                        ? "1px solid rgba(var(--accent-rgb), 0.55)"
                        : "1px solid rgba(255, 255, 255, 0.14)",
                      color: detectedLabel
                        ? "var(--accent-light)"
                        : "var(--text-secondary)",
                      fontSize: 12,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {badgeText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </GlassDialog>

      {/* CustomGroup Lists Dialog */}
      <GlassDialog
        open={showListsDialog}
        onDismissRequest={() => setShowListsDialog(false)}
        maxWidth={460}
      >
        <h2
          style={{
            margin: "0 0 14px",
            fontFamily: "var(--font-display)",
            fontSize: 19,
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Aggiungi a lista
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {customGroups.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-tertiary)" }}>
              Nessuna lista personale. Creane una qui sotto.
            </div>
          ) : (
            customGroups.map((g) => {
              const checked = selectedGroupIds.has(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleToggleGroup(g)}
                  className="glass-surface tv-focus-pill"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{g.name}</span>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      border: `1px solid ${
                        checked ? "var(--accent)" : "var(--surface-border-strong)"
                      }`,
                      background: checked ? "var(--accent)" : "transparent",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {checked && <Check size={14} color="#FFFFFF" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateGroup();
            }}
            placeholder="Nuova lista..."
            style={{
              flex: 1,
              padding: "9px 12px",
              borderRadius: 10,
              border: "1px solid var(--surface-border)",
              background: "var(--glass-fill-dark)",
              color: "var(--text-primary)",
              outline: "none",
              fontSize: 13,
            }}
          />
          <button
            type="button"
            onClick={handleCreateGroup}
            disabled={!newListName.trim() || creatingList}
            className="tv-focus-pill"
            style={{
              padding: "9px 14px",
              borderRadius: 10,
              border: "none",
              background: "var(--accent)",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: 13,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              cursor: "pointer",
            }}
          >
            <Plus size={15} />
            <span>Crea</span>
          </button>
        </div>
      </GlassDialog>

      {/* Movie Ending AI Dialog */}
      <GlassDialog
        open={showEndingDialog}
        onDismissRequest={() => setShowEndingDialog(false)}
        maxWidth={620}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 14,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sparkles size={20} color="var(--accent)" />
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 19,
                fontWeight: 700,
                color: "var(--text-primary)",
              }}
            >
              Finale di {title}
            </h2>
          </div>

          {endingData && (
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 9999,
                background: "rgba(var(--accent-rgb), 0.2)",
                color: "var(--accent-light)",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {endingData.source === "WIKIPEDIA_AND_AI"
                ? "Wikipedia + AI"
                : endingData.source === "WIKIPEDIA"
                  ? "Wikipedia"
                  : "Solo AI"}
            </span>
          )}
        </div>

        {endingLoading ? (
          <div style={{ padding: "32px 0", textAlign: "center", color: "var(--text-secondary)" }}>
            Analisi del finale in corso...
          </div>
        ) : endingError ? (
          <div style={{ color: "var(--error)", fontSize: 14 }}>{endingError}</div>
        ) : endingData ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {endingData.warning && (
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "rgba(255, 183, 77, 0.14)",
                  border: "1px solid rgba(255, 183, 77, 0.35)",
                  color: "var(--warning)",
                  fontSize: 12,
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{endingData.warning}</span>
              </div>
            )}

            <div
              style={{
                fontSize: 14,
                lineHeight: "22px",
                color: "var(--text-primary)",
                whiteSpace: "pre-line",
              }}
            >
              {endingData.explanation}
            </div>

            {endingData.wikipedia_url && (
              <button
                type="button"
                onClick={() => openUrl(endingData.wikipedia_url!)}
                style={{
                  alignSelf: "flex-start",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  background: "transparent",
                  border: "none",
                  color: "var(--accent-light)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                <span>Apri su Wikipedia</span>
                <ExternalLink size={14} />
              </button>
            )}
          </div>
        ) : null}
      </GlassDialog>

      {/* Series Watched Dialog */}
      <GlassDialog
        open={showWatchedDialog}
        onDismissRequest={() => setShowWatchedDialog(false)}
        maxWidth={560}
      >
        <h2
          style={{
            margin: "0 0 12px",
            fontFamily: "var(--font-display)",
            fontSize: 19,
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Segna episodi visti
        </h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {seasons.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setWatchedDialogSeason(s)}
              className="glass-surface tv-focus-pill"
              style={{
                padding: "6px 12px",
                borderRadius: 9999,
                border: "none",
                background:
                  watchedDialogSeason === s
                    ? "rgba(var(--accent-rgb), 0.25)"
                    : "var(--glass-fill)",
                color: "var(--text-primary)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {s === 0 ? "Speciali" : `Stagione ${s}`}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          <button
            type="button"
            onClick={async () => {
              await Promise.all(
                watchedDialogEpisodes.map((ep) =>
                  tauriApi.markWatched(
                    "EPISODE",
                    ep.id,
                    true,
                    contentId,
                    ep.seasonNumber,
                    ep.episodeNumber
                  )
                )
              );
              const hist = await tauriApi.getHistory().catch(() => []);
              setHistory(hist);
            }}
            className="glass-surface tv-focus-pill"
            style={{
              padding: "7px 12px",
              borderRadius: 10,
              border: "1px solid var(--surface-border-strong)",
              background: "rgba(var(--accent-rgb), 0.16)",
              color: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Segna stagione vista
          </button>
          <button
            type="button"
            onClick={async () => {
              const allEps = seriesData?.episodes ?? [];
              await Promise.all(
                allEps.map((ep) =>
                  tauriApi.markWatched(
                    "EPISODE",
                    ep.id,
                    true,
                    contentId,
                    ep.seasonNumber,
                    ep.episodeNumber
                  )
                )
              );
              const hist = await tauriApi.getHistory().catch(() => []);
              setHistory(hist);
            }}
            className="glass-surface tv-focus-pill"
            style={{
              padding: "7px 12px",
              borderRadius: 10,
              border: "1px solid var(--surface-border-strong)",
              background: "rgba(255, 255, 255, 0.08)",
              color: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Segna tutta la serie vista
          </button>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            maxHeight: 340,
            overflowY: "auto",
          }}
        >
          {watchedDialogEpisodes.map((ep) => {
            const done = Boolean(episodeProgressMap.get(ep.id)?.isCompleted);
            return (
              <button
                key={ep.id}
                type="button"
                onClick={() => handleToggleEpisodeWatched(ep)}
                className="glass-surface tv-focus-pill"
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 500 }}>
                  E{ep.episodeNumber} · {ep.tmdbName || ep.name}
                </span>
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    border: `1px solid ${
                      done ? "var(--accent)" : "var(--surface-border-strong)"
                    }`,
                    background: done ? "var(--accent)" : "transparent",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {done && <Check size={14} color="#FFFFFF" />}
                </div>
              </button>
            );
          })}
        </div>
      </GlassDialog>
    </div>
  );
};

// ============================================================================
// Subcomponents
// ============================================================================

const MetaPill: React.FC<{ text: string }> = ({ text }) => (
  <span
    style={{
      padding: "4px 12px",
      borderRadius: 9999,
      fontSize: 13,
      fontWeight: 600,
      background: "rgba(4, 7, 12, 0.72)",
      border: "1px solid rgba(255, 255, 255, 0.22)",
      backdropFilter: "blur(10px)",
      WebkitBackdropFilter: "blur(10px)",
      boxShadow: "0 2px 10px rgba(0, 0, 0, 0.35)",
      color: "#FFFFFF",
      textShadow: "0 1px 2px rgba(0, 0, 0, 0.55)",
    }}
  >
    {text}
  </span>
);

const ActionCircleButton: React.FC<{
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}> = ({ icon, label, active = false, disabled = false, onClick }) => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 6,
    }}
  >
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`glass-surface tv-focus-pill ${active ? "glass-accent-border" : ""}`}
      style={{
        width: 46,
        height: 46,
        borderRadius: "50%",
        border: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--text-primary)",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.35 : 1,
        background: active ? "rgba(var(--accent-rgb), 0.22)" : "var(--glass-fill)",
      }}
    >
      {icon}
    </button>
    <span
      style={{
        fontSize: 11,
        color: "rgba(255, 255, 255, 0.88)",
        fontWeight: 500,
        textShadow: "0 1px 4px rgba(0, 0, 0, 0.85)",
      }}
    >
      {label}
    </span>
  </div>
);

const ScrollArrowButton: React.FC<{
  dir: "left" | "right";
  onClick: () => void;
}> = ({ dir, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={dir === "left" ? "Scorri a sinistra" : "Scorri a destra"}
    className="glass-surface tv-focus-pill"
    style={{
      width: 34,
      height: 34,
      borderRadius: "50%",
      border: "none",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      color: "var(--text-primary)",
      cursor: "pointer",
    }}
  >
    {dir === "left" ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
  </button>
);
