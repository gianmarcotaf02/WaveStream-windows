import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Film,
  Heart,
  Info,
  Play,
  Radio,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Movie,
  SerieAMatch,
  Series,
  WatchProgress,
  tauriApi,
} from "../../api/tauri";
import { AgeRatingBadge, RatingsBadges } from "../../components";
import { NavProps } from "../../navigation/routes";
import {
  getSerieAKickoffLabel,
  isSerieALive,
  SerieACompetitionChip,
  SerieAKickoffChip,
  SerieAMatchLiveBadge,
  SerieAScoreChip,
} from "./SerieAMatchHeroBackdrop";
import { getStadiumForTla } from "./serieATeamColors";

export type HeroSlide =
  | {
      kind: "movie";
      movie: Movie;
      watchProgress?: WatchProgress | null;
      isCwDerived?: boolean;
    }
  | {
      kind: "series";
      series: Series;
      watchProgress?: WatchProgress | null;
      resumeSeason?: number | null;
      resumeEpisode?: number | null;
      isCwDerived?: boolean;
    }
  | { kind: "serieA"; match: SerieAMatch };

export function getHeroSlideKey(slide: HeroSlide): string {
  if (slide.kind === "serieA") return `serieA-${slide.match.id}`;
  if (slide.kind === "movie") return `movie-${slide.movie.id}`;
  return `series-${slide.series.id}`;
}

function resolveSlidePreloadUrl(slide: HeroSlide | undefined): string | null {
  if (!slide || slide.kind === "serieA") return null;
  const item = slide.kind === "movie" ? slide.movie : slide.series;
  return (
    tmdbImage(item.tmdbBackdropPath, "w1280") ||
    item.xtreamBackdropUrl ||
    tmdbImage(item.tmdbPosterPath, "w780") ||
    null
  );
}

export interface HeroCarouselProps {
  slides: HeroSlide[];
  tabKey?: string;
  favoriteKeys: Set<string>;
  watchedKeys: Set<string>;
  progressMap: Map<string, WatchProgress>;
  nav: NavProps;
  onToggleFavorite: (slide: HeroSlide) => void;
  onToggleWatched: (slide: HeroSlide) => void;
  onRemoveFromContinueWatching?: (slide: HeroSlide) => void;
  onOpenListsDialog: (slide: HeroSlide) => void;
  onActiveSlideChange?: (index: number) => void;
  onOpenSerieAMatchCenter?: (match: SerieAMatch) => void;
}

function tmdbImage(path: string | null | undefined, size = "w1280"): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${normalized}`;
}

function formatRuntime(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatRemainingMinutes(mins: number): string {
  if (mins <= 0) return "Pochi minuti";
  if (mins === 1) return "1 min rimasto";
  if (mins < 60) return `${mins} min rimasti`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}min rimasti` : `${h}h rimaste`;
}

function formatMatchKickoff(match: SerieAMatch): string {
  if (match.status === "IN_PLAY" || match.status === "LIVE" || match.status === "PAUSED") {
    return "IN DIRETTA";
  }
  if (match.status === "FINISHED") {
    return "TERMINATA";
  }
  try {
    const d = new Date(match.utc_date_millis || match.utc_date);
    const day = d.toLocaleDateString("it-IT", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    const time = d.toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${day} • ${time}`;
  } catch {
    return "Serie A";
  }
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({
  slides,
  tabKey,
  favoriteKeys,
  watchedKeys,
  progressMap,
  nav,
  onToggleFavorite,
  onToggleWatched,
  onRemoveFromContinueWatching,
  onOpenListsDialog,
  onActiveSlideChange,
  onOpenSerieAMatchCenter,
}) => {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focusedWithin, setFocusedWithin] = useState(false);
  const [plotExpanded, setPlotExpanded] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [direction, setDirection] = useState<1 | -1>(1);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [exiting, setExiting] = useState<{
    slide: HeroSlide;
    key: string;
    direction: 1 | -1;
  } | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setIndex(0);
    setPlotExpanded(false);
    setLogoFailed(false);
    setHasInteracted(false);
    setExiting(null);
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, [tabKey, slides.length]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setLogoFailed(false);
    if (slides.length > 0) {
      onActiveSlideChange?.(index % slides.length);
    }
  }, [index, slides.length, onActiveSlideChange]);

  // Preload adjacent slides' backdrop images so transitions have zero decode delay
  useEffect(() => {
    if (slides.length <= 1) return;
    const len = slides.length;
    const nextUrl = resolveSlidePreloadUrl(slides[(index + 1) % len]);
    const prevUrl = resolveSlidePreloadUrl(slides[(index - 1 + len) % len]);
    [nextUrl, prevUrl].forEach((url) => {
      if (url) {
        const img = new Image();
        img.src = url;
      }
    });
  }, [index, slides]);

  const activeSlideKind =
    slides.length > 0 ? slides[index % slides.length]?.kind : null;

  useEffect(() => {
    if (activeSlideKind !== "serieA") return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [activeSlideKind]);

  const transitionTo = useCallback(
    (nextIndex: number, dir: 1 | -1) => {
      if (slides.length === 0) return;
      const len = slides.length;
      const currentIdx = ((index % len) + len) % len;
      const normalizedNext = ((nextIndex % len) + len) % len;
      if (normalizedNext === currentIdx) return;

      const outgoing = slides[currentIdx];
      if (outgoing) {
        if (exitTimerRef.current !== null) {
          window.clearTimeout(exitTimerRef.current);
        }
        setExiting({
          slide: outgoing,
          key: getHeroSlideKey(outgoing),
          direction: dir,
        });
        exitTimerRef.current = window.setTimeout(() => {
          setExiting(null);
          exitTimerRef.current = null;
        }, 260);
      }

      setDirection(dir);
      setHasInteracted(true);
      setPlotExpanded(false);
      setIndex(normalizedNext);
    },
    [index, slides]
  );

  useEffect(() => {
    if (slides.length <= 1 || hovered || focusedWithin) return;
    const timer = window.setInterval(() => {
      transitionTo(index + 1, 1);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [slides.length, hovered, focusedWithin, index, transitionTo]);

  if (slides.length === 0) return null;

  const current = slides[index % slides.length];
  const currentKey = getHeroSlideKey(current);

  const goPrev = () => transitionTo(index - 1, -1);
  const goNext = () => transitionTo(index + 1, 1);

  const circularBtnStyle = (active = false): React.CSSProperties => ({
    width: 42,
    height: 42,
    borderRadius: "50%",
    border: active
      ? "1px solid var(--accent-light)"
      : "1px solid rgba(255, 255, 255, 0.22)",
    background: active
      ? "rgba(var(--accent-rgb), 0.30)"
      : "rgba(12, 26, 40, 0.58)",
    backdropFilter: "blur(14px)",
    color: active ? "#FFFFFF" : "var(--text-primary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    transition: "transform 160ms ease, background 160ms ease",
  });

  const renderSlideForeground = (slide: HeroSlide, isExiting: boolean) => {
    if (slide.kind === "serieA") {
      const { match } = slide;
      const isLive = isSerieALive(match.status);
      const hasScore =
        match.home_score != null && match.away_score != null;
      const kickoffLabel = !isLive ? getSerieAKickoffLabel(match, nowMs) : null;
      const homeShort =
        match.home_team?.short_name || match.home_team?.name || "Casa";
      const awayShort =
        match.away_team?.short_name || match.away_team?.name || "Trasferta";
      const stadium = getStadiumForTla(match.home_team?.tla);

      return (
        <div style={{ maxWidth: 680 }}>
          {/* Reserved 36px slot for LIVE pill or countdown chip */}
          <div
            style={{
              height: 36,
              display: "flex",
              alignItems: "center",
              marginBottom: 6,
            }}
          >
            {isLive ? (
              <SerieAMatchLiveBadge />
            ) : (
              kickoffLabel && <SerieAKickoffChip label={kickoffLabel} />
            )}
          </div>

          <div style={{ marginBottom: 10 }}>
            <SerieACompetitionChip matchday={match.matchday} />
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 16,
              marginBottom: 10,
            }}
          >
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 38,
                fontWeight: 900,
                lineHeight: 1.1,
                color: "var(--text-primary)",
                textShadow: "0 6px 24px rgba(0, 0, 0, 0.65)",
              }}
            >
              {homeShort.toUpperCase()} - {awayShort.toUpperCase()}
            </h1>
            {hasScore && (
              <SerieAScoreChip
                homeScore={match.home_score!}
                awayScore={match.away_score!}
                isLive={isLive}
              />
            )}
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
              marginBottom: 22,
              fontFamily: "var(--font-body)",
              fontSize: 13.5,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            <span>{formatMatchKickoff(match)}</span>
            {stadium && (
              <>
                <span>•</span>
                <span>{stadium}</span>
              </>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              type="button"
              tabIndex={isExiting ? -1 : undefined}
              onClick={() => !isExiting && onOpenSerieAMatchCenter?.(match)}
              className="tv-focus-pill"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "11px 24px",
                borderRadius: 9999,
                border: "none",
                background: "#FFFFFF",
                color: "#04070C",
                fontFamily: "var(--font-display)",
                fontSize: 14,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <Radio size={16} />
              <span>Match Center</span>
            </button>

            <button
              type="button"
              tabIndex={isExiting ? -1 : undefined}
              onClick={() => !isExiting && nav.navigate({ name: "live" })}
              className="tv-focus-pill"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "11px 22px",
                borderRadius: 9999,
                border: "1px solid var(--surface-border-strong)",
                background: "var(--glass-fill)",
                color: "var(--text-primary)",
                fontFamily: "var(--font-display)",
                fontSize: 14,
                fontWeight: 700,
                backdropFilter: "blur(12px)",
                cursor: "pointer",
              }}
            >
              <span>Live TV</span>
            </button>
          </div>
        </div>
      );
    }

    const isMovie = slide.kind === "movie";
    const movie = slide.kind === "movie" ? slide.movie : null;
    const series = slide.kind === "series" ? slide.series : null;
    const item = movie ?? series!;
    const contentType = isMovie ? "MOVIE" : "SERIES";
    const key = `${contentType}_${item.id}`;
    const isFav = favoriteKeys.has(key);
    const isWatched = watchedKeys.has(key);
    const slideProgress =
      slide.watchProgress ?? (isMovie ? progressMap.get(key) : undefined);
    const resumeThresholdMs =
      slideProgress && slideProgress.duration <= 60_000 ? 1 : 15_000;
    const isInProgress = Boolean(
      slideProgress &&
        !slideProgress.isCompleted &&
        slideProgress.duration > 0 &&
        slideProgress.position >= resumeThresholdMs
    );
    const resumeSeason = !isMovie
      ? (slide.resumeSeason ?? slideProgress?.season ?? null)
      : null;
    const resumeEpisode = !isMovie
      ? (slide.resumeEpisode ?? slideProgress?.episode ?? null)
      : null;
    const isNextEpisode =
      !isInProgress && !isMovie && resumeSeason != null && resumeEpisode != null;
    const isCWItem = isInProgress || isNextEpisode;
    const progressRatio =
      isInProgress && slideProgress
        ? Math.max(0.05, Math.min(1, slideProgress.position / slideProgress.duration))
        : 0;
    const remainingMinutes =
      isInProgress && slideProgress
        ? Math.max(
            0,
            Math.round((slideProgress.duration - slideProgress.position) / 60_000)
          )
        : null;
    const buttonLabel = isInProgress
      ? "Riprendi"
      : isNextEpisode
        ? "Guarda il successivo"
        : "Riproduci";
    const buttonBadge =
      (isInProgress || isNextEpisode) && resumeSeason != null && resumeEpisode != null
        ? `S${resumeSeason}E${resumeEpisode}`
        : !isMovie
          ? "S1E1"
          : isInProgress && remainingMinutes != null
            ? formatRemainingMinutes(remainingMinutes)
            : null;

    const title = movie
      ? movie.tmdbTitle || movie.cleanName || movie.name
      : series!.tmdbName || series!.name;
    const backdropUrl =
      tmdbImage(item.tmdbBackdropPath, "w1280") ||
      item.xtreamBackdropUrl ||
      tmdbImage(item.tmdbPosterPath, "w780") ||
      item.logoUrl;
    const logoUrl = tmdbImage(item.tmdbLogoPath, "w500");
    const overview = item.tmdbOverview || item.xtreamPlot || "";
    const year =
      item.year ||
      (movie
        ? movie.tmdbReleaseDate?.slice(0, 4)
        : series!.tmdbFirstAirDate?.slice(0, 4));
    const genresRaw = item.tmdbGenres || item.xtreamGenre || "";
    const genresList = genresRaw
      .split(",")
      .map((g) => g.trim())
      .filter(Boolean)
      .slice(0, 3);
    const castText = (item.tmdbCast || item.xtreamCast || "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 4)
      .join(", ");
    const trailerKey =
      item.tmdbTrailerKey || (movie ? movie.xtreamYoutubeTrailer : null);

    const handlePlay = async () => {
      if (isExiting) return;
      if (movie) {
        nav.navigate({
          name: "player",
          contentType: "MOVIE",
          contentId: movie.id,
          streamUrl: movie.streamUrl,
          title,
          posterUrl: tmdbImage(movie.tmdbPosterPath, "w500") || movie.logoUrl,
          backdropUrl,
          logoUrl,
          year: year ? Number(year) : null,
          durationMinutes: movie.tmdbRuntime || movie.duration || null,
          genres: genresRaw || null,
          plot: overview || null,
          imdbId: movie.tmdbImdbId,
          tmdbId: movie.tmdbId,
        });
      } else {
        try {
          const eps = await tauriApi.getSeriesEpisodes(item.id);
          const sorted = [...eps].sort(
            (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
          );
          const targetEp =
            (resumeSeason != null && resumeEpisode != null
              ? sorted.find(
                  (e) =>
                    e.seasonNumber === resumeSeason &&
                    e.episodeNumber === resumeEpisode
                )
              : undefined) ?? sorted[0];
          if (targetEp) {
            nav.navigate({
              name: "player",
              contentType: "EPISODE",
              contentId: targetEp.id,
              streamUrl: targetEp.streamUrl,
              title,
              subtitle: targetEp.tmdbName || targetEp.name,
              seriesId: item.id,
              season: targetEp.seasonNumber,
              episode: targetEp.episodeNumber,
              posterUrl: tmdbImage(series!.tmdbPosterPath, "w500") || series!.logoUrl,
              backdropUrl,
              logoUrl,
              year: year ? Number(year) : null,
              durationMinutes: targetEp.tmdbRuntime || null,
              genres: genresRaw || null,
              plot: targetEp.tmdbOverview || targetEp.plot || overview || null,
              imdbId: series!.tmdbImdbId,
              tmdbId: item.tmdbId,
            });
            return;
          }
        } catch {
          // Fall back to details screen
        }
        nav.navigate({
          name: "details",
          contentType: "SERIES",
          contentId: item.id,
          tmdbId: item.tmdbId,
        });
      }
    };

    const handleTrailer = async () => {
      if (isExiting || !trailerKey) return;
      const url = trailerKey.startsWith("http")
        ? trailerKey
        : `https://www.youtube.com/watch?v=${trailerKey}`;
      try {
        await openUrl(url);
      } catch {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    };

    const handleDetails = () => {
      if (isExiting) return;
      nav.navigate({
        name: "details",
        contentType,
        contentId: item.id,
        tmdbId: item.tmdbId,
      });
    };

    return (
      <div style={{ maxWidth: 660 }}>
        {/* Logo or Sora Title */}
        {logoUrl && (isExiting || !logoFailed) ? (
          <img
            src={logoUrl}
            alt={title}
            draggable={false}
            onError={() => {
              if (!isExiting) setLogoFailed(true);
            }}
            style={{
              maxWidth: 560,
              maxHeight: 88,
              objectFit: "contain",
              objectPosition: "left bottom",
              marginBottom: 14,
              display: "block",
              filter: "drop-shadow(0 8px 24px rgba(0,0,0,0.6))",
            }}
          />
        ) : (
          <h1
            style={{
              margin: "0 0 12px",
              fontFamily: "var(--font-display)",
              fontSize: 40,
              fontWeight: 800,
              lineHeight: 1.1,
              color: "var(--text-primary)",
              textShadow: "0 6px 24px rgba(0, 0, 0, 0.65)",
            }}
          >
            {title}
          </h1>
        )}

        {/* Metadata Line 1: Year + Runtime / Seasons */}
        {(year ||
          (movie && formatRuntime(movie.tmdbRuntime || movie.duration)) ||
          (series && (series.tmdbNumberOfSeasons || series.seasonCount) > 0)) && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
              marginBottom: 6,
              fontFamily: "var(--font-body)",
              fontSize: 13.5,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            {year && <span>{year}</span>}
            {movie && formatRuntime(movie.tmdbRuntime || movie.duration) && (
              <>
                {year && <span>•</span>}
                <span>{formatRuntime(movie.tmdbRuntime || movie.duration)}</span>
              </>
            )}
            {series && (series.tmdbNumberOfSeasons || series.seasonCount) > 0 && (
              <>
                {year && <span>•</span>}
                <span>
                  {series.tmdbNumberOfSeasons || series.seasonCount} stagioni
                </span>
              </>
            )}
          </div>
        )}

        {/* Metadata Line 2: Genres + Age Rating Badge */}
        {(genresList.length > 0 || item.tmdbAgeRating) && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
              fontFamily: "var(--font-body)",
              fontSize: 13,
              fontWeight: 500,
              color: "var(--text-secondary)",
            }}
          >
            {genresList.length > 0 && <span>{genresList.join(", ")}</span>}
            <AgeRatingBadge rating={item.tmdbAgeRating} />
          </div>
        )}

        {/* 5 Ratings Badges (Hero Mode) */}
        <div style={{ marginBottom: 12 }}>
          <RatingsBadges
            variant="hero"
            imdbRating={item.omdbImdbRating}
            rottenTomatoesScore={item.omdbRottenTomatoesScore}
            audienceScore={item.omdbAudienceScore}
            metacriticScore={item.omdbMetacriticScore}
            tmdbRating={item.tmdbVoteAverage}
          />
        </div>

        {/* Plot + Leggi di piu */}
        {overview && (
          <div style={{ marginBottom: 10 }}>
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-body)",
                fontSize: 14,
                lineHeight: 1.55,
                color: "rgba(244, 248, 252, 0.88)",
                display: !isExiting && plotExpanded ? "block" : "-webkit-box",
                WebkitLineClamp: !isExiting && plotExpanded ? undefined : 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {overview}
            </p>
            {overview.length > 130 && (
              <button
                type="button"
                tabIndex={isExiting ? -1 : undefined}
                onClick={() => !isExiting && setPlotExpanded((v) => !v)}
                style={{
                  marginTop: 4,
                  padding: 0,
                  border: "none",
                  background: "transparent",
                  color: "var(--accent-light)",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {!isExiting && plotExpanded ? "Mostra meno" : "Leggi di piu..."}
              </button>
            )}
          </div>
        )}

        {/* Cast */}
        {castText && (
          <div
            style={{
              marginBottom: 18,
              fontFamily: "var(--font-body)",
              fontSize: 12.5,
              color: "var(--text-tertiary)",
            }}
          >
            <span style={{ color: "var(--text-secondary)", fontWeight: 600 }}>
              Cast:{" "}
            </span>
            {castText}
          </div>
        )}

        {/* Action Buttons */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 10,
          }}
        >
          <button
            type="button"
            tabIndex={isExiting ? -1 : undefined}
            onClick={handlePlay}
            className="tv-focus-pill"
            style={{
              position: "relative",
              overflow: "hidden",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minWidth: 148,
              height: 54,
              padding: buttonBadge ? "6px 22px" : "0 24px",
              borderRadius: 12,
              border: "none",
              background: isCWItem
                ? "linear-gradient(90deg, #FFFFFF 0%, rgba(255, 255, 255, 0.92) 100%)"
                : "linear-gradient(90deg, var(--accent) 0%, var(--accent-dark) 100%)",
              color: isCWItem ? "#04070C" : "#FFFFFF",
              fontFamily: "var(--font-display)",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: isCWItem
                ? "0 8px 24px rgba(0, 0, 0, 0.35)"
                : "0 8px 24px rgba(var(--accent-rgb), 0.35)",
            }}
          >
            {isInProgress && progressRatio > 0 && (
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${Math.round(progressRatio * 100)}%`,
                  background: "rgba(var(--accent-rgb), 0.38)",
                  pointerEvents: "none",
                }}
              />
            )}
            {buttonBadge ? (
              <span
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  lineHeight: 1.15,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Play size={16} fill={isCWItem ? "#04070C" : "#FFFFFF"} />
                  <span>{buttonLabel}</span>
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    opacity: 0.9,
                    marginTop: 2,
                  }}
                >
                  {buttonBadge}
                </span>
              </span>
            ) : (
              <span
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Play size={16} fill={isCWItem ? "#04070C" : "#FFFFFF"} />
                <span>{buttonLabel}</span>
              </span>
            )}
          </button>

          {trailerKey && (
            <button
              type="button"
              tabIndex={isExiting ? -1 : undefined}
              title="Guarda Trailer"
              aria-label="Guarda Trailer"
              onClick={handleTrailer}
              className="tv-focus-pill"
              style={circularBtnStyle(false)}
            >
              <Film size={17} />
            </button>
          )}

          <button
            type="button"
            tabIndex={isExiting ? -1 : undefined}
            title={isFav ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
            aria-label="Preferiti"
            onClick={() => !isExiting && onToggleFavorite(slide)}
            className="tv-focus-pill"
            style={circularBtnStyle(isFav)}
          >
            <Heart
              size={17}
              fill={isFav ? "#E8112D" : "none"}
              color={isFav ? "#E8112D" : "currentColor"}
            />
          </button>

          <button
            type="button"
            tabIndex={isExiting ? -1 : undefined}
            title="Aggiungi a una lista"
            aria-label="Aggiungi a una lista"
            onClick={() => !isExiting && onOpenListsDialog(slide)}
            className="tv-focus-pill"
            style={circularBtnStyle(false)}
          >
            <Bookmark size={17} />
          </button>

          <button
            type="button"
            tabIndex={isExiting ? -1 : undefined}
            title="Dettagli"
            aria-label="Dettagli"
            onClick={handleDetails}
            className="tv-focus-pill"
            style={circularBtnStyle(false)}
          >
            <Info size={17} />
          </button>

          {isCWItem && onRemoveFromContinueWatching && (
            <button
              type="button"
              tabIndex={isExiting ? -1 : undefined}
              title="Rimuovi da Continua a guardare"
              aria-label="Rimuovi da Continua a guardare"
              onClick={() => !isExiting && onRemoveFromContinueWatching(slide)}
              className="tv-focus-pill"
              style={circularBtnStyle(false)}
            >
              <EyeOff size={17} />
            </button>
          )}

          <button
            type="button"
            tabIndex={isExiting ? -1 : undefined}
            title={isWatched ? "Segnato come visto" : "Segna come visto"}
            aria-label="Segna visto"
            onClick={() => !isExiting && onToggleWatched(slide)}
            className="tv-focus-pill"
            style={circularBtnStyle(isWatched)}
          >
            <Check size={17} />
          </button>
        </div>
      </div>
    );
  };

  const enterClass = !hasInteracted
    ? undefined
    : direction > 0
      ? "hero-enter-next"
      : "hero-enter-prev";

  const exitClass = exiting
    ? exiting.direction > 0
      ? "hero-exit-next"
      : "hero-exit-prev"
    : undefined;

  return (
    <section
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusedWithin(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocusedWithin(false);
        }
      }}
      style={{
        position: "relative",
        width: "100%",
        minHeight: 500,
        padding: "88px 48px 34px",
        display: "flex",
        alignItems: "flex-end",
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {/* Content + Slide Indicators */}
      <div
        style={{
          position: "relative",
          zIndex: 4,
          width: "100%",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 32,
        }}
      >
        <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
          {exiting && exiting.key !== currentKey && (
            <div
              key={`exit-${exiting.key}`}
              aria-hidden="true"
              className={exitClass}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                pointerEvents: "none",
              }}
            >
              {renderSlideForeground(exiting.slide, true)}
            </div>
          )}

          <div key={currentKey} className={enterClass}>
            {renderSlideForeground(current, false)}
          </div>
        </div>

        {/* Slide Indicators (Right) */}
        <SlideIndicators
          count={slides.length}
          currentIndex={index}
          onSelect={(i) => {
            const currentIdx = index % slides.length;
            transitionTo(i, i >= currentIdx ? 1 : -1);
          }}
          onPrev={goPrev}
          onNext={goNext}
        />
      </div>
    </section>
  );
};

interface SlideIndicatorsProps {
  count: number;
  currentIndex: number;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

const SlideIndicators: React.FC<SlideIndicatorsProps> = ({
  count,
  currentIndex,
  onSelect,
  onPrev,
  onNext,
}) => {
  if (count <= 1) return null;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexShrink: 0,
      }}
    >
      <button
        type="button"
        aria-label="Slide precedente"
        onClick={onPrev}
        className="tv-focus-pill"
        style={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          border: "1px solid var(--surface-border)",
          background: "rgba(4, 7, 12, 0.52)",
          color: "var(--text-primary)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <ChevronLeft size={16} />
      </button>

      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        {Array.from({ length: count }).map((_, idx) => {
          const active = idx === currentIndex % count;
          return (
            <button
              key={idx}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => onSelect(idx)}
              style={{
                width: active ? 22 : 7,
                height: 7,
                borderRadius: 9999,
                border: "none",
                background: active
                  ? "#FFFFFF"
                  : "rgba(255, 255, 255, 0.32)",
                cursor: "pointer",
                padding: 0,
                transition: "width 320ms cubic-bezier(0.22, 1, 0.36, 1), background 240ms ease",
              }}
            />
          );
        })}
      </div>

      <button
        type="button"
        aria-label="Slide successiva"
        onClick={onNext}
        className="tv-focus-pill"
        style={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          border: "1px solid var(--surface-border)",
          background: "rgba(4, 7, 12, 0.52)",
          color: "var(--text-primary)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
};
