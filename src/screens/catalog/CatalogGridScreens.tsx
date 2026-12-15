import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Film,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Tv,
  X,
} from "lucide-react";
import {
  Category,
  Channel,
  Movie,
  Series,
  WatchProgress,
  tauriApi,
} from "../../api/tauri";
import {
  AuroraBackground,
  CarouselItemData,
  ContentSortFilterBar,
  DEFAULT_SORT_FILTER_STATE,
  GlassSurface,
  SortFilterState,
  TvContentCard,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

// ============================================================================
// Shared Helpers
// ============================================================================

function tmdbPoster(path?: string | null, fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/w342${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

function tmdbBackdrop(path?: string | null, fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/w780${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

interface CatalogGridItem extends CarouselItemData {
  categoryName?: string | null;
  releaseTs: number;
  tmdbId?: number | null;
  streamUrl?: string;
}

function parseYearFromDate(dateStr?: string | null): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const y = Number.parseInt(dateStr.slice(0, 4), 10);
  return Number.isNaN(y) ? null : y;
}

function parseReleaseTs(dateStr?: string | null, year?: number | null, addedAt?: number): number {
  if (dateStr) {
    const parsed = Date.parse(dateStr);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (year && year > 1900) {
    return Date.UTC(year, 0, 1);
  }
  return addedAt ?? 0;
}

function movieToGridItem(m: Movie, watchedIds: Set<number>): CatalogGridItem {
  const title = m.tmdbTitle || m.cleanName || m.name;
  const year = m.year ?? parseYearFromDate(m.tmdbReleaseDate);
  const rating =
    m.tmdbVoteAverage && m.tmdbVoteAverage > 0
      ? m.tmdbVoteAverage
      : m.xtreamRating
        ? Number.parseFloat(m.xtreamRating) || null
        : null;

  return {
    id: m.id,
    title,
    contentType: "MOVIE",
    posterUrl: tmdbPoster(m.tmdbPosterPath, m.logoUrl),
    backdropUrl: tmdbBackdrop(m.tmdbBackdropPath, m.xtreamBackdropUrl),
    rating,
    year,
    isWatched: watchedIds.has(m.id),
    categoryName: m.category,
    releaseTs: parseReleaseTs(m.tmdbReleaseDate, year, m.addedAt),
    tmdbId: m.tmdbId,
    streamUrl: m.streamUrl,
  };
}

function seriesToGridItem(s: Series, watchedIds: Set<number>): CatalogGridItem {
  const title = s.tmdbName || s.name;
  const year = s.year ?? parseYearFromDate(s.tmdbFirstAirDate);
  const rating =
    s.tmdbVoteAverage && s.tmdbVoteAverage > 0
      ? s.tmdbVoteAverage
      : s.xtreamRating
        ? Number.parseFloat(s.xtreamRating) || null
        : null;

  return {
    id: s.id,
    title,
    contentType: "SERIES",
    posterUrl: tmdbPoster(s.tmdbPosterPath, s.logoUrl),
    backdropUrl: tmdbBackdrop(s.tmdbBackdropPath, s.xtreamBackdropUrl),
    rating,
    year,
    isWatched: watchedIds.has(s.id),
    categoryName: s.category,
    releaseTs: parseReleaseTs(s.tmdbFirstAirDate, year, s.addedAt),
    tmdbId: s.tmdbId,
  };
}

function channelToGridItem(c: Channel): CatalogGridItem {
  return {
    id: c.id,
    title: c.name,
    contentType: "CHANNEL",
    posterUrl: c.logoUrl,
    categoryName: c.category,
    releaseTs: c.addedAt,
    streamUrl: c.streamUrl,
  };
}

function applySortAndFilter(
  items: CatalogGridItem[],
  state: SortFilterState,
  searchQuery: string
): CatalogGridItem[] {
  const q = searchQuery.trim().toLowerCase();
  const { yearFrom, yearTo, minRating, categories } = state.filter;

  const filtered = items.filter((item) => {
    if (q && !item.title.toLowerCase().includes(q)) return false;
    if (yearFrom != null && (item.year == null || item.year < yearFrom)) return false;
    if (yearTo != null && (item.year == null || item.year > yearTo)) return false;
    if (minRating != null && (item.rating == null || item.rating < minRating)) return false;
    if (categories.length > 0) {
      if (!item.categoryName || !categories.includes(item.categoryName)) return false;
    }
    return true;
  });

  const dir = state.direction === "ASC" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    switch (state.sortField) {
      case "ALPHABETICAL":
        return a.title.localeCompare(b.title, "it") * dir;
      case "TMDB_RATING": {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        if (ra !== rb) return (ra - rb) * dir;
        return a.title.localeCompare(b.title, "it");
      }
      case "RELEASE_DATE":
      default: {
        if (a.releaseTs !== b.releaseTs) return (a.releaseTs - b.releaseTs) * dir;
        return a.title.localeCompare(b.title, "it");
      }
    }
  });
}

function extractWatchedSets(history: WatchProgress[]): {
  movies: Set<number>;
  series: Set<number>;
} {
  const movies = new Set<number>();
  const series = new Set<number>();
  for (const h of history) {
    if (!h.isCompleted) continue;
    if (h.contentType === "MOVIE") movies.add(h.contentId);
    if (h.contentType === "SERIES") series.add(h.seriesId ?? h.contentId);
  }
  return { movies, series };
}

const PAGE_SIZE = 60;

// ============================================================================
// CategoryScreen
// ============================================================================

export interface CategoryScreenProps extends NavProps {
  categoryType: "movie" | "series" | "live";
  categoryName: string;
  title: string;
}

export const CategoryScreen: React.FC<CategoryScreenProps> = ({
  categoryType,
  categoryName,
  title,
  navigate,
  goBack,
}) => {
  const [items, setItems] = useState<CatalogGridItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortState, setSortState] = useState<SortFilterState>(DEFAULT_SORT_FILTER_STATE);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setVisibleCount(PAGE_SIZE);
    try {
      const history = await tauriApi.getHistory().catch(() => []);
      const watched = extractWatchedSets(history);

      if (categoryType === "movie") {
        const movies = await tauriApi.getMovies(undefined, categoryName, undefined, 0);
        setItems(movies.map((m) => movieToGridItem(m, watched.movies)));
      } else if (categoryType === "series") {
        const series = await tauriApi.getSeries(undefined, categoryName, undefined, 0);
        setItems(series.map((s) => seriesToGridItem(s, watched.series)));
      } else {
        const channels = await tauriApi.getChannels(undefined, categoryName, undefined, 0);
        setItems(channels.map(channelToGridItem));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore nel caricamento della categoria");
    } finally {
      setLoading(false);
    }
  }, [categoryName, categoryType]);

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

  const processed = useMemo(
    () => applySortAndFilter(items, sortState, searchQuery),
    [items, sortState, searchQuery]
  );

  const visibleItems = useMemo(
    () => processed.slice(0, visibleCount),
    [processed, visibleCount]
  );

  const handleItemClick = (item: CatalogGridItem) => {
    if (item.contentType === "CHANNEL") {
      navigate({
        name: "player",
        contentType: "CHANNEL",
        contentId: Number(item.id),
        streamUrl: item.streamUrl || "",
        title: item.title,
        logoUrl: item.posterUrl,
      });
      return;
    }
    navigate({
      name: "details",
      contentType: item.contentType === "SERIES" ? "SERIES" : "MOVIE",
      contentId: Number(item.id),
      tmdbId: item.tmdbId,
    });
  };

  return (
    <CatalogShell
      title={title || categoryName}
      subtitle={`${processed.length} contenuti`}
      icon={
        categoryType === "live" ? (
          <Radio size={20} />
        ) : categoryType === "series" ? (
          <Tv size={20} />
        ) : (
          <Film size={20} />
        )
      }
      goBack={goBack}
      loading={loading}
      error={error}
      onRetry={loadData}
      sortState={sortState}
      onSortStateChange={(next) => {
        setSortState(next);
        setVisibleCount(PAGE_SIZE);
      }}
      showSortBar={categoryType !== "live"}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      items={visibleItems}
      totalFiltered={processed.length}
      hasMore={visibleItems.length < processed.length}
      onLoadMore={() => setVisibleCount((c) => c + PAGE_SIZE)}
      onItemClick={handleItemClick}
    />
  );
};

// ============================================================================
// FilmScreen & SeriesScreen
// ============================================================================

export const FilmScreen: React.FC<NavProps> = ({ navigate, goBack }) => (
  <CatalogWithSidebarScreen mode="movies" navigate={navigate} goBack={goBack} />
);

export const SeriesScreen: React.FC<NavProps> = ({ navigate, goBack }) => (
  <CatalogWithSidebarScreen mode="series" navigate={navigate} goBack={goBack} />
);

interface CatalogWithSidebarScreenProps {
  mode: "movies" | "series";
  navigate: NavProps["navigate"];
  goBack: NavProps["goBack"];
}

const DB_CHUNK_SIZE = 1000;

const CatalogWithSidebarScreen: React.FC<CatalogWithSidebarScreenProps> = ({
  mode,
  navigate,
  goBack,
}) => {
  const isMovies = mode === "movies";
  const [items, setItems] = useState<CatalogGridItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showSidebar, setShowSidebar] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreFromDb, setHasMoreFromDb] = useState(false);
  const [dbOffset, setDbOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sortState, setSortState] = useState<SortFilterState>(DEFAULT_SORT_FILTER_STATE);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<CatalogGridItem[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const watchedRef = useRef<{ movies: Set<number>; series: Set<number> }>({
    movies: new Set(),
    series: new Set(),
  });
  const loadSeqRef = useRef(0);

  const trimmedSearch = searchQuery.trim();
  const isGlobalSearch = selectedCategory === null && trimmedSearch.length >= 2;

  useEffect(() => {
    const catType = isMovies ? "MOVIE" : "SERIES";
    tauriApi
      .getCategories(catType)
      .then((cats) => setCategories(cats.filter((c) => !c.isHidden)))
      .catch(() => setCategories([]));
  }, [isMovies]);

  const loadContent = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setVisibleCount(PAGE_SIZE);
    setDbOffset(0);
    setHasMoreFromDb(false);
    try {
      const history = await tauriApi.getHistory().catch(() => []);
      if (seq !== loadSeqRef.current) return;
      const watched = extractWatchedSets(history);
      watchedRef.current = watched;

      const limit = selectedCategory !== null ? undefined : DB_CHUNK_SIZE;
      if (isMovies) {
        const movies = await tauriApi.getMovies(
          undefined,
          selectedCategory ?? undefined,
          limit,
          0
        );
        if (seq !== loadSeqRef.current) return;
        setItems(movies.map((m) => movieToGridItem(m, watched.movies)));
        const hasMore = selectedCategory === null && movies.length === DB_CHUNK_SIZE;
        setHasMoreFromDb(hasMore);
        setDbOffset(movies.length);
      } else {
        const series = await tauriApi.getSeries(
          undefined,
          selectedCategory ?? undefined,
          limit,
          0
        );
        if (seq !== loadSeqRef.current) return;
        setItems(series.map((s) => seriesToGridItem(s, watched.series)));
        const hasMore = selectedCategory === null && series.length === DB_CHUNK_SIZE;
        setHasMoreFromDb(hasMore);
        setDbOffset(series.length);
      }
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Errore nel caricamento del catalogo");
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [isMovies, selectedCategory]);

  const loadMoreFromDb = useCallback(async () => {
    if (loadingMore || !hasMoreFromDb || selectedCategory !== null) return;
    const seq = loadSeqRef.current;
    setLoadingMore(true);
    try {
      const watched = watchedRef.current;
      if (isMovies) {
        const movies = await tauriApi.getMovies(
          undefined,
          undefined,
          DB_CHUNK_SIZE,
          dbOffset
        );
        if (seq !== loadSeqRef.current) return;
        const mapped = movies.map((m) => movieToGridItem(m, watched.movies));
        setItems((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const unique = mapped.filter((item) => !seen.has(item.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
        setDbOffset((prev) => prev + movies.length);
        setHasMoreFromDb(movies.length === DB_CHUNK_SIZE);
      } else {
        const series = await tauriApi.getSeries(
          undefined,
          undefined,
          DB_CHUNK_SIZE,
          dbOffset
        );
        if (seq !== loadSeqRef.current) return;
        const mapped = series.map((s) => seriesToGridItem(s, watched.series));
        setItems((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const unique = mapped.filter((item) => !seen.has(item.id));
          return unique.length > 0 ? [...prev, ...unique] : prev;
        });
        setDbOffset((prev) => prev + series.length);
        setHasMoreFromDb(series.length === DB_CHUNK_SIZE);
      }
    } catch (err) {
      if (seq === loadSeqRef.current) {
        setError(err instanceof Error ? err.message : "Errore nel caricamento del catalogo");
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingMore(false);
      }
    }
  }, [loadingMore, hasMoreFromDb, selectedCategory, isMovies, dbOffset]);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  useEffect(() => {
    if (!isGlobalSearch) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    setSearchLoading(true);
    setError(null);
    setVisibleCount(PAGE_SIZE);

    const timer = window.setTimeout(async () => {
      try {
        const res = await tauriApi.searchGlobal(trimmedSearch);
        if (cancelled) return;
        const watched = watchedRef.current;
        const mapped = isMovies
          ? res.movies.map((m) => movieToGridItem(m, watched.movies))
          : res.series.map((s) => seriesToGridItem(s, watched.series));
        setSearchResults(mapped);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Errore nella ricerca");
        }
      } finally {
        if (!cancelled) {
          setSearchLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isGlobalSearch, trimmedSearch, isMovies]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") goBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack]);

  const availableCategoryNames = useMemo(
    () => categories.map((c) => c.name),
    [categories]
  );

  const activeItems = isGlobalSearch ? (searchResults ?? []) : items;

  const processed = useMemo(
    () => applySortAndFilter(activeItems, sortState, searchQuery),
    [activeItems, sortState, searchQuery]
  );

  const visibleItems = useMemo(
    () => processed.slice(0, visibleCount),
    [processed, visibleCount]
  );

  const canLoadMoreFromDb = selectedCategory === null && !isGlobalSearch && hasMoreFromDb;
  const hasMore = visibleItems.length < processed.length || canLoadMoreFromDb;

  const handleLoadMore = useCallback(() => {
    if (visibleCount < processed.length) {
      const nextVisible = visibleCount + PAGE_SIZE;
      setVisibleCount(nextVisible);
      if (nextVisible >= processed.length && canLoadMoreFromDb && !loadingMore) {
        void loadMoreFromDb();
      }
    } else if (canLoadMoreFromDb && !loadingMore) {
      setVisibleCount((c) => Math.max(c, processed.length) + PAGE_SIZE);
      void loadMoreFromDb();
    }
  }, [visibleCount, processed.length, canLoadMoreFromDb, loadingMore, loadMoreFromDb]);

  const handleItemClick = (item: CatalogGridItem) => {
    navigate({
      name: "details",
      contentType: isMovies ? "MOVIE" : "SERIES",
      contentId: Number(item.id),
      tmdbId: item.tmdbId,
    });
  };

  const sidebarNode = showSidebar ? (
    <GlassSurface
      style={{
        width: 240,
        flexShrink: 0,
        borderRadius: 16,
        padding: 12,
        display: "flex",
        flexDirection: "column",
        gap: 4,
        overflowY: "auto",
        background: "var(--glass-fill-dark)",
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "var(--text-tertiary)",
          padding: "4px 10px 8px",
        }}
      >
        Categorie
      </div>

      <SidebarCategoryButton
        label={isMovies ? "Tutti i film" : "Tutte le serie"}
        active={selectedCategory === null}
        onClick={() => setSelectedCategory(null)}
      />

      {categories.map((cat) => (
        <SidebarCategoryButton
          key={cat.id}
          label={cat.name}
          count={cat.itemCount}
          active={selectedCategory === cat.name}
          onClick={() => setSelectedCategory(cat.name)}
        />
      ))}
    </GlassSurface>
  ) : null;

  const headerActions = (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <button
        type="button"
        onClick={() => setShowSidebar((v) => !v)}
        className="glass-surface tv-focus-pill"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 14px",
          borderRadius: 9999,
          border: "none",
          color: "var(--text-primary)",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        {showSidebar ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
        <span>{showSidebar ? "Nascondi categorie" : "Mostra categorie"}</span>
      </button>

      <button
        type="button"
        onClick={() =>
          navigate({
            name: "allCategories",
            contentType: isMovies ? "movies" : "series",
          })
        }
        className="glass-surface tv-focus-pill"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 14px",
          borderRadius: 9999,
          border: "none",
          color: "var(--text-primary)",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <LayoutGrid size={16} color="var(--accent)" />
        <span>Tutte le categorie</span>
      </button>
    </div>
  );

  return (
    <CatalogShell
      title={selectedCategory || (isMovies ? "Film" : "Serie TV")}
      subtitle={`${processed.length}${canLoadMoreFromDb ? "+" : ""} titoli`}
      icon={isMovies ? <Film size={20} /> : <Tv size={20} />}
      goBack={goBack}
      headerExtra={headerActions}
      sidebar={sidebarNode}
      loading={isGlobalSearch ? searchLoading : loading}
      loadingMore={loadingMore}
      error={error}
      onRetry={loadContent}
      sortState={sortState}
      onSortStateChange={(next) => {
        setSortState(next);
        setVisibleCount(PAGE_SIZE);
      }}
      showSortBar
      availableCategories={availableCategoryNames}
      showCategoryFilter={!showSidebar}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      items={visibleItems}
      totalFiltered={processed.length}
      hasMore={hasMore}
      onLoadMore={handleLoadMore}
      onItemClick={handleItemClick}
    />
  );
};

const SidebarCategoryButton: React.FC<{
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}> = ({ label, count, active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="tv-focus-sidebar"
    style={{
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      padding: "9px 12px",
      borderRadius: 10,
      border: active ? "1px solid rgba(var(--accent-rgb), 0.45)" : "1px solid transparent",
      background: active ? "rgba(var(--accent-rgb), 0.2)" : "transparent",
      color: active ? "var(--text-primary)" : "var(--text-secondary)",
      fontFamily: "var(--font-body)",
      fontSize: 13,
      fontWeight: active ? 700 : 500,
      textAlign: "left",
      cursor: "pointer",
    }}
  >
    <span
      style={{
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
    {count != null && (
      <span
        style={{
          fontSize: 11,
          color: active ? "var(--accent-light)" : "var(--text-tertiary)",
          flexShrink: 0,
        }}
      >
        {count}
      </span>
    )}
  </button>
);

// ============================================================================
// Shared Catalog Shell (Header + Sort/Filter + Responsive 5-col Grid)
// ============================================================================

interface CatalogShellProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  goBack: () => void;
  headerExtra?: React.ReactNode;
  sidebar?: React.ReactNode;
  loading: boolean;
  loadingMore?: boolean;
  error: string | null;
  onRetry: () => void;
  sortState: SortFilterState;
  onSortStateChange: (next: SortFilterState) => void;
  showSortBar: boolean;
  availableCategories?: string[];
  showCategoryFilter?: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  items: CatalogGridItem[];
  totalFiltered: number;
  hasMore: boolean;
  onLoadMore: () => void;
  onItemClick: (item: CatalogGridItem) => void;
}

const CatalogShell: React.FC<CatalogShellProps> = ({
  title,
  subtitle,
  icon,
  goBack,
  headerExtra,
  sidebar,
  loading,
  loadingMore = false,
  error,
  onRetry,
  sortState,
  onSortStateChange,
  showSortBar,
  availableCategories,
  showCategoryFilter,
  searchQuery,
  onSearchChange,
  items,
  totalFiltered,
  hasMore,
  onLoadMore,
  onItemClick,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !hasMore || loadingMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 360) {
      onLoadMore();
    }
  };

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
      <WindowTitleBar title={title} />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: "20px 36px 24px",
          gap: 16,
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 14,
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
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

            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(var(--accent-rgb), 0.16)",
                border: "1px solid rgba(var(--accent-rgb), 0.35)",
                color: "var(--accent)",
              }}
            >
              {icon}
            </div>

            <div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-display)",
                  fontSize: 24,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  lineHeight: "28px",
                }}
              >
                {title}
              </h1>
              <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginTop: 2 }}>
                {subtitle}
              </div>
            </div>
          </div>

          {headerExtra}
        </div>

        {/* Sort/Filter & Quick Search */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ flex: 1, minWidth: 320 }}>
            {showSortBar && (
              <ContentSortFilterBar
                state={sortState}
                onStateChange={onSortStateChange}
                availableCategories={availableCategories}
                showCategoryFilter={showCategoryFilter}
              />
            )}
          </div>

          <GlassSurface
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 12px",
              borderRadius: 9999,
              width: 240,
              background: "var(--glass-fill-dark)",
            }}
          >
            <Search size={15} color="var(--text-tertiary)" />
            <input
              type="text"
              className="search-input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filtra per titolo..."
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 13,
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Pulisci filtro"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-tertiary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 0,
                }}
              >
                <X size={14} />
              </button>
            )}
          </GlassSurface>
        </div>

        {/* Body (optional sidebar + 5-column grid) */}
        <div
          style={{
            flex: 1,
            display: "flex",
            gap: 20,
            overflow: "hidden",
          }}
        >
          {sidebar}

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              padding: "8px 10px 24px 10px",
              margin: "-8px -10px 0 -10px",
            }}
          >
            {loading ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                  gap: 18,
                }}
              >
                {Array.from({ length: 15 }).map((_, i) => (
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
            ) : error ? (
              <GlassSurface style={{ padding: 24, borderRadius: 14 }}>
                <div style={{ color: "var(--error)", fontWeight: 600, marginBottom: 10 }}>
                  {error}
                </div>
                <button
                  type="button"
                  onClick={onRetry}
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
            ) : totalFiltered === 0 ? (
              <div
                style={{
                  padding: "64px 0",
                  textAlign: "center",
                  color: "var(--text-tertiary)",
                  fontSize: 15,
                }}
              >
                Nessun contenuto trovato con i filtri selezionati.
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                    gap: 18,
                    padding: "10px 12px 28px",
                  }}
                >
                  {items.map((item) => (
                    <TvContentCard
                      key={`${item.contentType}_${item.id}`}
                      item={item}
                      fillWidth
                      className="perf-grid-card"
                      onClick={() => onItemClick(item)}
                    />
                  ))}
                </div>

                {hasMore && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      paddingBottom: 28,
                    }}
                  >
                    <button
                      type="button"
                      onClick={onLoadMore}
                      disabled={loadingMore}
                      className="glass-surface tv-focus-pill"
                      style={{
                        padding: "10px 22px",
                        borderRadius: 9999,
                        border: "none",
                        color: "var(--text-primary)",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: loadingMore ? "default" : "pointer",
                        opacity: loadingMore ? 0.7 : 1,
                      }}
                    >
                      {loadingMore
                        ? "Caricamento..."
                        : totalFiltered > items.length
                          ? `Carica altri (${totalFiltered - items.length} rimanenti)`
                          : "Carica altri"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
