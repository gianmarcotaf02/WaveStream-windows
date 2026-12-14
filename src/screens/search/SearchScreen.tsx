import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, History, Search, Trash2, X } from "lucide-react";
import { Category, Channel, Movie, Series, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  CarouselItemData,
  CategoryCard,
  GlassSurface,
  TvContentCard,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

type SearchFilterTab = "ALL" | "MOVIE" | "SERIES" | "CHANNEL" | "CATEGORY";

const HISTORY_STORAGE_KEY = "wavestream_search_history";
const MAX_HISTORY_ITEMS = 12;

function loadSearchHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function saveSearchHistory(list: string[]) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function tmdbPoster(path?: string | null, fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/w342${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

export const SearchScreen: React.FC<NavProps> = ({ navigate, goBack }) => {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<SearchFilterTab>("ALL");
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());

  const [movies, setMovies] = useState<Movie[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    Promise.all([
      tauriApi.getCategories("MOVIE").catch(() => []),
      tauriApi.getCategories("SERIES").catch(() => []),
      tauriApi.getCategories("LIVE_TV").catch(() => []),
    ]).then(([mCats, sCats, lCats]) => {
      setAllCategories(
        [...mCats, ...sCats, ...lCats].filter((c) => !c.isHidden)
      );
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (query) {
          setQuery("");
        } else {
          goBack();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack, query]);

  const recordHistory = useCallback((term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        MAX_HISTORY_ITEMS
      );
      saveSearchHistory(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setMovies([]);
      setSeries([]);
      setChannels([]);
      setHasSearched(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await tauriApi.searchGlobal(trimmed, 40);
        setMovies(res.movies || []);
        setSeries(res.series || []);
        setChannels(res.channels || []);
        setHasSearched(true);
      } catch {
        setMovies([]);
        setSeries([]);
        setChannels([]);
        setHasSearched(true);
      } finally {
        setLoading(false);
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [query]);

  const matchingCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return allCategories.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 24);
  }, [allCategories, query]);

  const totalCount =
    movies.length + series.length + channels.length + matchingCategories.length;

  const tabs: Array<{ id: SearchFilterTab; label: string; count: number }> = [
    { id: "ALL", label: "Tutti", count: totalCount },
    { id: "MOVIE", label: "Film", count: movies.length },
    { id: "SERIES", label: "Serie TV", count: series.length },
    { id: "CHANNEL", label: "Canali", count: channels.length },
    { id: "CATEGORY", label: "Categorie", count: matchingCategories.length },
  ];

  const handleOpenMovie = (m: Movie) => {
    recordHistory(query);
    navigate({
      name: "details",
      contentType: "MOVIE",
      contentId: m.id,
      tmdbId: m.tmdbId,
    });
  };

  const handleOpenSeries = (s: Series) => {
    recordHistory(query);
    navigate({
      name: "details",
      contentType: "SERIES",
      contentId: s.id,
      tmdbId: s.tmdbId,
    });
  };

  const handleOpenChannel = (c: Channel) => {
    recordHistory(query);
    navigate({
      name: "player",
      contentType: "CHANNEL",
      contentId: c.id,
      streamUrl: c.streamUrl,
      title: c.name,
      logoUrl: c.logoUrl,
    });
  };

  const handleOpenCategory = (cat: Category) => {
    recordHistory(query);
    navigate({
      name: "category",
      categoryType:
        cat.type === "MOVIE" ? "movie" : cat.type === "SERIES" ? "series" : "live",
      categoryName: cat.name,
      title: cat.name,
    });
  };

  const removeHistoryItem = (term: string) => {
    setSearchHistory((prev) => {
      const next = prev.filter((x) => x !== term);
      saveSearchHistory(next);
      return next;
    });
  };

  const clearHistory = () => {
    setSearchHistory([]);
    saveSearchHistory([]);
  };

  const showMovies = activeTab === "ALL" || activeTab === "MOVIE";
  const showSeries = activeTab === "ALL" || activeTab === "SERIES";
  const showChannels = activeTab === "ALL" || activeTab === "CHANNEL";
  const showCategories = activeTab === "ALL" || activeTab === "CATEGORY";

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
      <WindowTitleBar title="Ricerca" />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: "22px 40px 24px",
          gap: 18,
        }}
      >
        {/* Top Search Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            flexShrink: 0,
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
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={20} />
          </button>

          <GlassSurface
            accentBorder={Boolean(query)}
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 18px",
              borderRadius: 14,
              background: "var(--glass-fill-dark)",
            }}
          >
            <Search size={20} color="var(--accent)" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  recordHistory(query);
                  return;
                }
                if (e.key === "ArrowDown" && query.trim()) {
                  const firstResult = resultsRef.current?.querySelector<HTMLElement>(
                    'button:not([disabled]), [role="button"]'
                  );
                  if (firstResult) {
                    e.preventDefault();
                    e.stopPropagation();
                    document.body.classList.add("keyboard-nav");
                    firstResult.focus();
                    firstResult.scrollIntoView({
                      block: "nearest",
                      inline: "nearest",
                      behavior: "auto",
                    });
                  }
                }
              }}
              placeholder="Cerca film, serie TV, canali live o categorie..."
              aria-label="Cerca nel catalogo"
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 16,
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label="Cancella testo"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-tertiary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 4,
                }}
              >
                <X size={18} />
              </button>
            )}
          </GlassSurface>
        </div>

        {/* Filter Tabs (when searching) */}
        {query.trim() && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              flexShrink: 0,
            }}
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`glass-surface tv-focus-pill ${
                    selected ? "glass-accent-border" : ""
                  }`}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 9999,
                    border: "none",
                    background: selected
                      ? "rgba(var(--accent-rgb), 0.24)"
                      : "var(--glass-fill)",
                    color: selected ? "var(--text-primary)" : "var(--text-secondary)",
                    fontSize: 13,
                    fontWeight: selected ? 700 : 500,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>{tab.label}</span>
                  <span style={{ fontSize: 11, color: "var(--text-tertiary)" }}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Main Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px 28px" }}>
          {!query.trim() ? (
            /* Search History */
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <History size={18} color="var(--accent)" />
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 17,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Ricerche recenti
                  </h2>
                </div>

                {searchHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={clearHistory}
                    className="glass-surface tv-focus-pill"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "6px 12px",
                      borderRadius: 9999,
                      border: "none",
                      color: "var(--text-secondary)",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Cancella cronologia</span>
                  </button>
                )}
              </div>

              {searchHistory.length === 0 ? (
                <div
                  style={{
                    padding: "48px 0",
                    textAlign: "center",
                    color: "var(--text-tertiary)",
                    fontSize: 14,
                  }}
                >
                  Inizia a digitare per cercare tra film, serie TV, canali e categorie.
                </div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {searchHistory.map((term) => (
                    <GlassSurface
                      key={term}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px 6px 14px",
                        borderRadius: 9999,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setQuery(term)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--text-primary)",
                          fontSize: 13,
                          fontWeight: 500,
                          cursor: "pointer",
                          padding: 0,
                        }}
                      >
                        {term}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHistoryItem(term)}
                        aria-label={`Rimuovi ${term}`}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: "var(--text-tertiary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          padding: 2,
                        }}
                      >
                        <X size={14} />
                      </button>
                    </GlassSurface>
                  ))}
                </div>
              )}
            </div>
          ) : loading ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                gap: 18,
              }}
            >
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer"
                  style={{
                    width: "100%",
                    aspectRatio: "122 / 183",
                    borderRadius: 12,
                  }}
                />
              ))}
            </div>
          ) : hasSearched && totalCount === 0 ? (
            <div
              style={{
                padding: "64px 0",
                textAlign: "center",
                color: "var(--text-tertiary)",
                fontSize: 15,
              }}
            >
              Nessun risultato trovato per "{query}".
            </div>
          ) : (
            <div
              ref={resultsRef}
              style={{ display: "flex", flexDirection: "column", gap: 28, paddingBottom: 28 }}
            >
              {/* Categories */}
              {showCategories && matchingCategories.length > 0 && (
                <section>
                  <SectionHeading title="Categorie" count={matchingCategories.length} />
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                      gap: 14,
                    }}
                  >
                    {matchingCategories.map((cat) => (
                      <CategoryCard
                        key={`${cat.type}_${cat.id}`}
                        item={{
                          id: cat.id,
                          title: cat.name,
                          contentType:
                            cat.type === "MOVIE"
                              ? "CATEGORY_MOVIE"
                              : cat.type === "SERIES"
                                ? "CATEGORY_SERIES"
                                : "CATEGORY_LIVE",
                          contentCount: cat.itemCount,
                        }}
                        onClick={() => handleOpenCategory(cat)}
                        style={{ width: "100%", height: 100 }}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Movies */}
              {showMovies && movies.length > 0 && (
                <section>
                  <SectionHeading title="Film" count={movies.length} />
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                      gap: 18,
                    }}
                  >
                    {movies.map((m) => {
                      const item: CarouselItemData = {
                        id: m.id,
                        title: m.tmdbTitle || m.cleanName || m.name,
                        contentType: "MOVIE",
                        posterUrl: tmdbPoster(m.tmdbPosterPath, m.logoUrl),
                        rating: m.tmdbVoteAverage,
                        year: m.year,
                      };
                      return (
                        <TvContentCard
                          key={`movie_${m.id}`}
                          item={item}
                          fillWidth
                          onClick={() => handleOpenMovie(m)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Series */}
              {showSeries && series.length > 0 && (
                <section>
                  <SectionHeading title="Serie TV" count={series.length} />
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                      gap: 18,
                    }}
                  >
                    {series.map((s) => {
                      const item: CarouselItemData = {
                        id: s.id,
                        title: s.tmdbName || s.name,
                        contentType: "SERIES",
                        posterUrl: tmdbPoster(s.tmdbPosterPath, s.logoUrl),
                        rating: s.tmdbVoteAverage,
                        year: s.year,
                      };
                      return (
                        <TvContentCard
                          key={`series_${s.id}`}
                          item={item}
                          fillWidth
                          onClick={() => handleOpenSeries(s)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Channels */}
              {showChannels && channels.length > 0 && (
                <section>
                  <SectionHeading title="Canali Live" count={channels.length} />
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
                      gap: 14,
                    }}
                  >
                    {channels.map((c) => {
                      const item: CarouselItemData = {
                        id: c.id,
                        title: c.name,
                        contentType: "CHANNEL",
                        posterUrl: c.logoUrl,
                      };
                      return (
                        <TvContentCard
                          key={`channel_${c.id}`}
                          item={item}
                          fillWidth
                          onClick={() => handleOpenChannel(c)}
                        />
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SectionHeading: React.FC<{ title: string; count: number }> = ({ title, count }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      marginBottom: 12,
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
      {title}
    </h2>
    <span
      style={{
        padding: "2px 9px",
        borderRadius: 9999,
        background: "rgba(var(--accent-rgb), 0.18)",
        color: "var(--accent-light)",
        fontSize: 12,
        fontWeight: 700,
      }}
    >
      {count}
    </span>
  </div>
);
