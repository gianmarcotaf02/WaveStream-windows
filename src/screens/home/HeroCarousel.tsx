import React, { useEffect, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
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
} from "../../api/tauri";
import { AgeRatingBadge, RatingsBadges } from "../../components";
import { NavProps } from "../../navigation/routes";

export type HeroSlide =
  | { kind: "movie"; movie: Movie }
  | { kind: "series"; series: Series }
  | { kind: "serieA"; match: SerieAMatch };

export interface HeroCarouselProps {
  slides: HeroSlide[];
  favoriteKeys: Set<string>;
  watchedKeys: Set<string>;
  progressMap: Map<string, WatchProgress>;
  nav: NavProps;
  onToggleFavorite: (slide: HeroSlide) => void;
  onToggleWatched: (slide: HeroSlide) => void;
  onOpenListsDialog: (slide: HeroSlide) => void;
}

function tmdbImage(path: string | null | undefined, size = "w1280"): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

function formatRuntime(mins?: number | null): string | null {
  if (!mins || mins <= 0) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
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
  favoriteKeys,
  watchedKeys,
  progressMap,
  nav,
  onToggleFavorite,
  onToggleWatched,
  onOpenListsDialog,
}) => {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [plotExpanded, setPlotExpanded] = useState(false);

  useEffect(() => {
    setIndex(0);
    setPlotExpanded(false);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || hovered) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
      setPlotExpanded(false);
    }, 8500);
    return () => window.clearInterval(timer);
  }, [slides.length, hovered]);

  if (slides.length === 0) return null;

  const current = slides[index % slides.length];

  const goPrev = () => {
    setPlotExpanded(false);
    setIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    setPlotExpanded(false);
    setIndex((prev) => (prev + 1) % slides.length);
  };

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

  if (current.kind === "serieA") {
    const { match } = current;
    const isLive =
      match.status === "IN_PLAY" ||
      match.status === "LIVE" ||
      match.status === "PAUSED";
    const hasScore =
      match.home_score != null && match.away_score != null;

    return (
      <section
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: "relative",
          width: "100%",
          minHeight: 450,
          padding: "76px 48px 36px",
          display: "flex",
          alignItems: "flex-end",
          overflow: "hidden",
          boxSizing: "border-box",
        }}
      >
        {/* Ambient Stadium Backdrop */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 70% 35%, rgba(var(--accent-rgb), 0.25) 0%, rgba(12, 51, 72, 0.45) 45%, rgba(4, 7, 12, 0.96) 100%)",
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(4,7,12,0.55) 0%, transparent 30%, rgba(4,7,12,0.92) 100%)",
          }}
        />

        <div
          style={{
            position: "relative",
            zIndex: 4,
            width: "100%",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 24,
          }}
        >
          <div style={{ maxWidth: 680 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "6px 14px",
                borderRadius: 9999,
                background: isLive
                  ? "rgba(232, 17, 45, 0.22)"
                  : "rgba(255, 255, 255, 0.10)",
                border: isLive
                  ? "1px solid rgba(232, 17, 45, 0.65)"
                  : "1px solid var(--surface-border)",
                marginBottom: 18,
              }}
            >
              <img
                src="/images/ic_serie_a_logo.png"
                alt="Serie A"
                draggable={false}
                style={{ width: 18, height: 18, objectFit: "contain" }}
              />
              <span
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: 12,
                  fontWeight: 700,
                  color: isLive ? "#FF6B7F" : "var(--text-primary)",
                }}
              >
                SERIE A • {match.matchday ? `Giornata ${match.matchday} • ` : ""}
                {formatMatchKickoff(match)}
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 24,
                marginBottom: 22,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {match.home_team.crest && (
                  <img
                    src={match.home_team.crest}
                    alt={match.home_team.name || "Casa"}
                    draggable={false}
                    style={{ width: 52, height: 52, objectFit: "contain" }}
                  />
                )}
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 28,
                    fontWeight: 800,
                    color: "var(--text-primary)",
                  }}
                >
                  {match.home_team.short_name || match.home_team.name || "Casa"}
                </span>
              </div>

              <div
                style={{
                  padding: "6px 16px",
                  borderRadius: 12,
                  background: "rgba(255, 255, 255, 0.08)",
                  border: "1px solid var(--surface-border-strong)",
                  fontFamily: "var(--font-display)",
                  fontSize: 24,
                  fontWeight: 800,
                  color: "var(--text-primary)",
                }}
              >
                {hasScore
                  ? `${match.home_score} - ${match.away_score}`
                  : "VS"}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {match.away_team.crest && (
                  <img
                    src={match.away_team.crest}
                    alt={match.away_team.name || "Ospite"}
                    draggable={false}
                    style={{ width: 52, height: 52, objectFit: "contain" }}
                  />
                )}
                <span
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 28,
                    fontWeight: 800,
                    color: "var(--text-primary)",
                  }}
                >
                  {match.away_team.short_name ||
                    match.away_team.name ||
                    "Trasferta"}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => nav.navigate({ name: "live" })}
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
              <span>Guarda su Live TV</span>
            </button>
          </div>

          <SlideIndicators
            count={slides.length}
            currentIndex={index}
            onSelect={(i) => {
              setPlotExpanded(false);
              setIndex(i);
            }}
            onPrev={goPrev}
            onNext={goNext}
          />
        </div>
      </section>
    );
  }

  // Movie or Series Hero
  const isMovie = current.kind === "movie";
  const movie = current.kind === "movie" ? current.movie : null;
  const series = current.kind === "series" ? current.series : null;
  const item = movie ?? series!;
  const contentType = isMovie ? "MOVIE" : "SERIES";
  const key = `${contentType}_${item.id}`;
  const isFav = favoriteKeys.has(key);
  const isWatched = watchedKeys.has(key);
  const progress = progressMap.get(key);
  const hasResume = Boolean(
    progress && !progress.isCompleted && progress.position > 10
  );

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

  const handlePlay = () => {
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
      nav.navigate({
        name: "details",
        contentType: "SERIES",
        contentId: item.id,
        tmdbId: item.tmdbId,
      });
    }
  };

  const handleTrailer = async () => {
    if (!trailerKey) return;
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
    nav.navigate({
      name: "details",
      contentType,
      contentId: item.id,
      tmdbId: item.tmdbId,
    });
  };

  return (
    <section
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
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
      {/* HeroAmbientBackdrop with Ken Burns */}
      {backdropUrl && (
        <img
          key={backdropUrl}
          src={backdropUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 22%",
            animation: "kenBurns 28s ease-in-out infinite",
            willChange: "transform",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Horizontal Scrim */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(90deg, rgba(4, 7, 12, 0.94) 0%, rgba(4, 7, 12, 0.72) 45%, rgba(4, 7, 12, 0.18) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Vertical Scrim */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(4, 7, 12, 0.55) 0%, transparent 28%, rgba(4, 7, 12, 0.45) 75%, var(--gradient-bottom) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Content */}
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
        <div style={{ maxWidth: 660 }}>
          {/* Logo or Sora Title */}
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={title}
              draggable={false}
              style={{
                maxWidth: 340,
                maxHeight: 110,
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

          {/* Metadata Row */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
              fontFamily: "var(--font-body)",
              fontSize: 13.5,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            {year && <span>{year}</span>}
            {movie && formatRuntime(movie.tmdbRuntime || movie.duration) && (
              <>
                <span>•</span>
                <span>{formatRuntime(movie.tmdbRuntime || movie.duration)}</span>
              </>
            )}
            {series && (series.tmdbNumberOfSeasons || series.seasonCount) > 0 && (
              <>
                <span>•</span>
                <span>
                  {series.tmdbNumberOfSeasons || series.seasonCount} stagioni
                </span>
              </>
            )}
            {genresList.length > 0 && (
              <>
                <span>•</span>
                <span>{genresList.join(", ")}</span>
              </>
            )}
            <AgeRatingBadge rating={item.tmdbAgeRating} />
          </div>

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
                  display: plotExpanded ? "block" : "-webkit-box",
                  WebkitLineClamp: plotExpanded ? undefined : 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {overview}
              </p>
              {overview.length > 130 && (
                <button
                  type="button"
                  onClick={() => setPlotExpanded((v) => !v)}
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
                  {plotExpanded ? "Mostra meno" : "Leggi di piu..."}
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
              onClick={handlePlay}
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
                boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
              }}
            >
              <Play size={16} fill="#04070C" />
              <span>{hasResume ? "Riprendi" : "Riproduci"}</span>
            </button>

            {trailerKey && (
              <button
                type="button"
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
              title={isFav ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
              aria-label="Preferiti"
              onClick={() => onToggleFavorite(current)}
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
              title="Aggiungi a una lista"
              aria-label="Aggiungi a una lista"
              onClick={() => onOpenListsDialog(current)}
              className="tv-focus-pill"
              style={circularBtnStyle(false)}
            >
              <Bookmark size={17} />
            </button>

            <button
              type="button"
              title="Dettagli"
              aria-label="Dettagli"
              onClick={handleDetails}
              className="tv-focus-pill"
              style={circularBtnStyle(false)}
            >
              <Info size={17} />
            </button>

            <button
              type="button"
              title={isWatched ? "Segnato come visto" : "Segna come visto"}
              aria-label="Segna visto"
              onClick={() => onToggleWatched(current)}
              className="tv-focus-pill"
              style={circularBtnStyle(isWatched)}
            >
              <Check size={17} />
            </button>
          </div>
        </div>

        {/* Slide Indicators (Right) */}
        <SlideIndicators
          count={slides.length}
          currentIndex={index}
          onSelect={(i) => {
            setPlotExpanded(false);
            setIndex(i);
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
                transition: "width 200ms ease, background 200ms ease",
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
