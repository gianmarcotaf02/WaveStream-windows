import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Calendar, MapPin, User } from "lucide-react";
import { Movie, Series, TmdbPersonDetails, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  CarouselItemData,
  GlassSurface,
  TvCarouselRow,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface PersonScreenProps extends NavProps {
  personId: number;
  personName: string;
}

function tmdbImage(path?: string | null, size = "w342", fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/${size}${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const PersonScreen: React.FC<PersonScreenProps> = ({
  personId,
  personName,
  navigate,
  goBack,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [person, setPerson] = useState<TmdbPersonDetails | null>(null);
  const [localMovies, setLocalMovies] = useState<Movie[]>([]);
  const [localSeries, setLocalSeries] = useState<Series[]>([]);
  const [bioExpanded, setBioExpanded] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [personRes, allMovies, allSeries] = await Promise.all([
        tauriApi.getPersonDetails(personId),
        tauriApi.getMovies(undefined, undefined, 2000, 0).catch(() => []),
        tauriApi.getSeries(undefined, undefined, 2000, 0).catch(() => []),
      ]);
      setPerson(personRes);

      const movieCreditIds = new Set<number>();
      const movieCreditTitles = new Set<string>();
      const tvCreditIds = new Set<number>();
      const tvCreditTitles = new Set<string>();

      for (const c of personRes.credits || []) {
        if (c.media_type === "tv") {
          tvCreditIds.add(c.id);
          movieCreditTitles.add(normalizeTitle(c.title));
          tvCreditTitles.add(normalizeTitle(c.title));
        } else {
          movieCreditIds.add(c.id);
          movieCreditTitles.add(normalizeTitle(c.title));
        }
      }

      const matchedMovies = allMovies.filter(
        (m) =>
          (m.tmdbId != null && movieCreditIds.has(m.tmdbId)) ||
          movieCreditTitles.has(normalizeTitle(m.tmdbTitle || m.cleanName || m.name))
      );

      const matchedSeries = allSeries.filter(
        (s) =>
          (s.tmdbId != null && tvCreditIds.has(s.tmdbId)) ||
          tvCreditTitles.has(normalizeTitle(s.tmdbName || s.name))
      );

      setLocalMovies(matchedMovies);
      setLocalSeries(matchedSeries);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Errore nel caricamento della scheda persona"
      );
    } finally {
      setLoading(false);
    }
  }, [personId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") goBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack]);

  const movieCarouselItems = useMemo<CarouselItemData[]>(
    () =>
      localMovies.map((m) => ({
        id: m.id,
        title: m.tmdbTitle || m.cleanName || m.name,
        contentType: "MOVIE",
        posterUrl: tmdbImage(m.tmdbPosterPath, "w342", m.logoUrl),
        rating: m.tmdbVoteAverage,
        year: m.year,
      })),
    [localMovies]
  );

  const seriesCarouselItems = useMemo<CarouselItemData[]>(
    () =>
      localSeries.map((s) => ({
        id: s.id,
        title: s.tmdbName || s.name,
        contentType: "SERIES",
        posterUrl: tmdbImage(s.tmdbPosterPath, "w342", s.logoUrl),
        rating: s.tmdbVoteAverage,
        year: s.year,
      })),
    [localSeries]
  );

  const displayName = person?.name || personName;
  const profilePhoto = tmdbImage(person?.profile_path, "w342");

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <AuroraBackground />
      <WindowTitleBar title={displayName} />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          overflowY: "auto",
          padding: "24px 44px 40px",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            marginBottom: 24,
          }}
        >
          <button
            type="button"
            onClick={goBack}
            aria-label="Indietro"
            className="glass-surface tv-focus-pill"
            style={{
              width: 42,
              height: 42,
              borderRadius: "50%",
              border: "none",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={20} />
          </button>

          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 28,
                fontWeight: 700,
                color: "var(--text-primary)",
              }}
            >
              {displayName}
            </h1>
            {person?.known_for_department && (
              <div
                style={{
                  fontSize: 13,
                  color: "var(--accent-light)",
                  fontWeight: 600,
                  marginTop: 2,
                }}
              >
                {person.known_for_department}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div style={{ display: "flex", gap: 28 }}>
            <div
              className="skeleton-shimmer"
              style={{ width: 200, height: 280, borderRadius: 16, flexShrink: 0 }}
            />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="skeleton-shimmer" style={{ width: 240, height: 24, borderRadius: 8 }} />
              <div className="skeleton-shimmer" style={{ width: "100%", height: 140, borderRadius: 12 }} />
            </div>
          </div>
        ) : error ? (
          <GlassSurface style={{ padding: 24, borderRadius: 14, maxWidth: 520 }}>
            <div style={{ color: "var(--error)", fontWeight: 600, marginBottom: 10 }}>
              {error}
            </div>
            <button
              type="button"
              onClick={loadData}
              className="glass-surface tv-focus-pill"
              style={{
                padding: "8px 16px",
                borderRadius: 8,
                border: "none",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              Riprova
            </button>
          </GlassSurface>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            {/* Bio Section */}
            <div
              style={{
                display: "flex",
                gap: 28,
                alignItems: "flex-start",
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  width: 196,
                  height: 276,
                  borderRadius: 16,
                  overflow: "hidden",
                  border: "1px solid var(--surface-border)",
                  background: "var(--surface-2)",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {profilePhoto ? (
                  <img
                    src={profilePhoto}
                    alt={displayName}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <User size={56} color="var(--text-tertiary)" />
                )}
              </div>

              <div style={{ flex: 1, minWidth: 280 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 14,
                    marginBottom: 14,
                  }}
                >
                  {person?.birthday && (
                    <GlassSurface
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 12px",
                        borderRadius: 9999,
                        fontSize: 13,
                        color: "var(--text-secondary)",
                      }}
                    >
                      <Calendar size={14} color="var(--accent)" />
                      <span>
                        {person.birthday}
                        {person.deathday ? ` — ${person.deathday}` : ""}
                      </span>
                    </GlassSurface>
                  )}

                  {person?.place_of_birth && (
                    <GlassSurface
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 12px",
                        borderRadius: 9999,
                        fontSize: 13,
                        color: "var(--text-secondary)",
                      }}
                    >
                      <MapPin size={14} color="var(--accent)" />
                      <span>{person.place_of_birth}</span>
                    </GlassSurface>
                  )}
                </div>

                {person?.biography ? (
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 14,
                        lineHeight: "22px",
                        color: "var(--text-secondary)",
                        display: bioExpanded ? "block" : "-webkit-box",
                        WebkitLineClamp: bioExpanded ? undefined : 7,
                        WebkitBoxOrient: "vertical",
                        overflow: bioExpanded ? "visible" : "hidden",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {person.biography}
                    </p>
                    {person.biography.length > 420 && (
                      <button
                        type="button"
                        onClick={() => setBioExpanded((v) => !v)}
                        style={{
                          marginTop: 8,
                          background: "transparent",
                          border: "none",
                          color: "var(--accent-light)",
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: 0,
                        }}
                      >
                        {bioExpanded ? "Mostra meno" : "Leggi biografia completa"}
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 14, color: "var(--text-tertiary)" }}>
                    Nessuna biografia disponibile in italiano.
                  </div>
                )}
              </div>
            </div>

            {/* Local Movies Carousel */}
            {movieCarouselItems.length > 0 && (
              <TvCarouselRow
                row={{
                  id: "person-movies",
                  title: `Film nella tua libreria (${movieCarouselItems.length})`,
                  items: movieCarouselItems,
                }}
                onItemClick={(item) =>
                  navigate({
                    name: "details",
                    contentType: "MOVIE",
                    contentId: Number(item.id),
                  })
                }
              />
            )}

            {/* Local Series Carousel */}
            {seriesCarouselItems.length > 0 && (
              <TvCarouselRow
                row={{
                  id: "person-series",
                  title: `Serie TV nella tua libreria (${seriesCarouselItems.length})`,
                  items: seriesCarouselItems,
                }}
                onItemClick={(item) =>
                  navigate({
                    name: "details",
                    contentType: "SERIES",
                    contentId: Number(item.id),
                  })
                }
              />
            )}

            {movieCarouselItems.length === 0 && seriesCarouselItems.length === 0 && (
              <GlassSurface
                style={{
                  padding: 20,
                  borderRadius: 14,
                  color: "var(--text-tertiary)",
                  fontSize: 14,
                }}
              >
                Nessun titolo di {displayName} trovato nella tua playlist attuale.
              </GlassSurface>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
