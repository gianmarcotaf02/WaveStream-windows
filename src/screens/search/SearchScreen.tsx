import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, Search, Trash2, X } from "lucide-react";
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

export const SearchScreen: React.FC<NavProps & { isOverlay?: boolean }> = ({
  navigate,
  goBack,
  isOverlay = false,
}) => {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<SearchFilterTab>("ALL");
  const [searchHistory, setSearchHistory] = useState<string[]>(() => loadSearchHistory());
  const [closing, setClosing] = useState(false);

  const [movies, setMovies] = useState<Movie[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const closingRef = useRef(false);

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.setTimeout(() => {
      goBack();
    }, 160);
  }, [goBack]);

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
        e.preventDefault();
        e.stopPropagation();
        if (query) {
          setQuery("");
          inputRef.current?.focus();
        } else {
          handleClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [handleClose, query]);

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

  const hasQuery = Boolean(query.trim());

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 900,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {!isOverlay && <AuroraBackground />}
      <WindowTitleBar title="Ricerca" />

      {/* Spotlight frosted backdrop */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
        className={closing ? "spotlight-backdrop-out" : "spotlight-backdrop-in"}
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          display: "flex",
          justifyContent: "center",
          alignItems: "flex-start",
          overflow: "hidden",
          background: isOverlay ? "rgba(4, 7, 12, 0.56)" : "transparent",
          backdropFilter: isOverlay ? "blur(18px) saturate(1.25)" : undefined,
          WebkitBackdropFilter: isOverlay ? "blur(18px) saturate(1.25)" : undefined,
          padding: "0 24px",
        }}
      >
        {/* Spotlight Glass Panel */}
        <div
          className={closing ? "spotlight-panel-out" : "spotlight-panel-in"}
          style={{
            width: "min(920px, calc(100vw - 48px))",
            marginTop: hasQuery ? "4.5vh" : "12vh",
            maxHeight: "calc(100vh - 104px)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            borderRadius: 22,
            background: "rgba(10, 17, 28, 0.82)",
            backdropFilter: "blur(32px) saturate(1.4)",
            WebkitBackdropFilter: "blur(32px) saturate(1.4)",
            border: "1px solid rgba(255, 255, 255, 0.16)",
            boxShadow:
              "0 32px 80px rgba(0, 0, 0, 0.68), 0 0 0 1px rgba(var(--accent-rgb), 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
            transition: "margin-top 280ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          {/* Spotlight Input Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              padding: "16px 22px",
              flexShrink: 0,
            }}
          >
            <Search size={22} color="var(--accent)" style={{ flexShrink: 0 }} />
            <input
              ref={inputRef}
              type="text"
              className="spotlight-input"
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
                minWidth: 0,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 18,
                fontWeight: 500,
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
                  background: "rgba(255, 255, 255, 0.08)",
                  border: "none",
                  borderRadius: "50%",
                  width: 28,
                  height: 28,
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <X size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Chiudi ricerca"
              style={{
                padding: "4px 9px",
                borderRadius: 8,
                border: "1px solid rgba(255, 255, 255, 0.16)",
                background: "rgba(255, 255, 255, 0.06)",
                color: "var(--text-tertiary)",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.05em",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              ESC
            </button>
          </div>

          <div
            style={{
              height: 1,
              background: "rgba(255, 255, 255, 0.09)",
              flexShrink: 0,
            }}
          />

          {/* Filter Tabs (when searching) */}
          {hasQuery && (
            <div
              className="spotlight-results-fade"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                flexShrink: 0,
                padding: "12px 22px 4px",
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
                      padding: "7px 13px",
                      borderRadius: 9999,
                      border: "none",
                      background: selected
                        ? "rgba(var(--accent-rgb), 0.24)"
                        : "var(--glass-fill)",
                      color: selected ? "var(--text-primary)" : "var(--text-secondary)",
                      fontSize: 12.5,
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
          <div
            className="spotlight-results-fade"
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              padding: "14px 22px 22px",
            }}
          >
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
