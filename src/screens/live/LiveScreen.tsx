import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns3,
  GripVertical,
  Heart,
  LayoutGrid,
  Radio,
  RotateCcw,
  Search,
  Tv,
  X,
} from "lucide-react";
import { AuroraBackground, GlassCard, GlassSurface, WaveForm, WindowTitleBar } from "../../components";
import { Category, Channel, EpgProgram, tauriApi } from "../../api/tauri";
import { NavProps } from "../../navigation/routes";
import { EPGScreen } from "./EPGScreen";

const RECENT_CATEGORY = "Visti di recente";
const ALL_CATEGORY = "Tutti i canali";
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const ALL_CHANNELS_PAGE_SIZE = 400;
const FAV_CAT_STORAGE_KEY = "wavestream_fav_live_categories";
const CAT_SORT_STORAGE_KEY = "wavestream_live_cat_sort_mode";
const CAT_ORDER_STORAGE_KEY = "wavestream_live_cat_custom_order";

type CategorySortMode = "default" | "alpha_asc" | "alpha_desc" | "count_desc" | "custom";

function loadCategorySortMode(): CategorySortMode {
  try {
    const raw = localStorage.getItem(CAT_SORT_STORAGE_KEY);
    if (
      raw === "default" ||
      raw === "alpha_asc" ||
      raw === "alpha_desc" ||
      raw === "count_desc" ||
      raw === "custom"
    ) {
      return raw;
    }
    return "default";
  } catch {
    return "default";
  }
}

function saveCategorySortMode(mode: CategorySortMode) {
  try {
    localStorage.setItem(CAT_SORT_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function loadCustomCategoryOrder(): string[] {
  try {
    const raw = localStorage.getItem(CAT_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveCustomCategoryOrder(order: string[]) {
  try {
    localStorage.setItem(CAT_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Ignore storage errors
  }
}

function stripLeadingSymbols(name: string): string {
  return name.replace(/^[^\p{L}\p{N}]+/u, "").trim() || name;
}

const CATEGORY_SORT_LABELS: Record<CategorySortMode, string> = {
  default: "Ordine: Playlist",
  alpha_asc: "Ordine: A-Z",
  alpha_desc: "Ordine: Z-A",
  count_desc: "Ordine: Canali",
  custom: "Ordine: Custom",
};

interface LiveReturnState {
  category: string;
  channelId: number;
  viewMode: "grid" | "epg";
  searchQuery: string;
  loadedCount: number;
}

let lastLiveReturnState: LiveReturnState | null = null;

export function updateLastLiveReturnChannel(
  channelId: number,
  category?: string | null
): void {
  if (!lastLiveReturnState) return;
  lastLiveReturnState.channelId = channelId;
  if (
    category &&
    lastLiveReturnState.category !== ALL_CATEGORY &&
    lastLiveReturnState.category !== RECENT_CATEGORY
  ) {
    lastLiveReturnState.category = category;
  }
}

function loadStoredFavoriteCategories(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_CAT_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveStoredFavoriteCategories(set: Set<string>) {
  try {
    localStorage.setItem(FAV_CAT_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore storage errors
  }
}

function formatHm(ms: number): string {
  return new Date(ms).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const LiveScreen: React.FC<NavProps & { initialCategory?: string | null }> = ({
  navigate,
  goBack,
  initialCategory,
}) => {
  const initialReturnRef = useRef<LiveReturnState | null>(lastLiveReturnState);
  const pendingFocusChannelIdRef = useRef<number | null>(
    lastLiveReturnState?.channelId ?? null
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(
    () => initialReturnRef.current?.category ?? initialCategory ?? ALL_CATEGORY
  );
  const [channels, setChannels] = useState<Channel[]>([]);
  const [recentChannelIds, setRecentChannelIds] = useState<number[]>([]);
  const [favoriteCategories, setFavoriteCategories] = useState<Set<string>>(() =>
    loadStoredFavoriteCategories()
  );
  const [favoriteChannelIds, setFavoriteChannelIds] = useState<Set<number>>(new Set());
  const [currentPrograms, setCurrentPrograms] = useState<Record<number, EpgProgram | null>>({});
  const [searchQuery, setSearchQuery] = useState<string>(
    () => initialReturnRef.current?.searchQuery ?? ""
  );
  const [categorySearch, setCategorySearch] = useState<string>("");
  const [categorySortMode, setCategorySortMode] = useState<CategorySortMode>(() =>
    loadCategorySortMode()
  );
  const [customCategoryOrder, setCustomCategoryOrder] = useState<string[]>(() =>
    loadCustomCategoryOrder()
  );
  const [isReorderingCategories, setIsReorderingCategories] = useState<boolean>(false);
  const [draggedCatName, setDraggedCatName] = useState<string | null>(null);
  const [dragOverCatName, setDragOverCatName] = useState<string | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState<string>(
    () => initialReturnRef.current?.searchQuery ?? ""
  );
  const [viewMode, setViewMode] = useState<"grid" | "epg">(
    () => initialReturnRef.current?.viewMode ?? "grid"
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [allOffset, setAllOffset] = useState<number>(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Debounce search query (250ms)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  // Initial load: categories, 24h recent channel history, layout pref, favorite categories
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      tauriApi.getCategories("LIVE_TV"),
      tauriApi.getHistory().catch(() => []),
      tauriApi.getPrefs().catch(() => null),
      tauriApi.getFavoriteCategories("LIVE_TV").catch(() => null),
      tauriApi.getFavorites().catch(() => []),
    ])
      .then(([cats, history, prefs, dbFavCats, favs]) => {
        if (cancelled) return;
        if (dbFavCats !== null) {
          const next = new Set(dbFavCats.map((c) => c.categoryName));
          setFavoriteCategories(next);
          saveStoredFavoriteCategories(next);
        }
        setFavoriteChannelIds(
          new Set(
            favs.filter((f) => f.contentType === "CHANNEL").map((f) => f.contentId)
          )
        );
        setCategories(cats.filter((c) => !c.isHidden));

        const cutoff = Date.now() - RECENT_WINDOW_MS;
        const recentIds = history
          .filter((h) => h.contentType === "CHANNEL" && h.lastWatchedAt >= cutoff)
          .sort((a, b) => b.lastWatchedAt - a.lastWatchedAt)
          .map((h) => h.contentId);
        setRecentChannelIds(Array.from(new Set(recentIds)));

        if (
          !initialReturnRef.current &&
          (prefs?.liveLayoutMode === "timeline" || prefs?.liveLayoutMode === "epg")
        ) {
          setViewMode("epg");
        }
      })
      .catch((err) => {
        console.error("LiveScreen initial load error:", err);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load channels whenever selectedCategory or debouncedSearch changes
  useEffect(() => {
    let cancelled = false;
    const q = debouncedSearch.trim();

    setLoading(true);
    setHasMore(false);
    setAllOffset(0);

    const load = async () => {
      try {
        if (q.length >= 2) {
          const res = await tauriApi.searchGlobal(q);
          if (cancelled) return;
          let matched = res.channels.filter((c) => !c.isHidden);
          if (selectedCategory === RECENT_CATEGORY) {
            const recentSet = new Set(recentChannelIds);
            matched = matched.filter((c) => recentSet.has(c.id));
          } else if (selectedCategory !== ALL_CATEGORY) {
            matched = matched.filter((c) => (c.category ?? "") === selectedCategory);
          }
          setChannels(matched);
          setHasMore(false);
          return;
        }

        if (selectedCategory === RECENT_CATEGORY) {
          if (recentChannelIds.length === 0) {
            if (!cancelled) {
              setChannels([]);
              setHasMore(false);
            }
            return;
          }
          const allList = await tauriApi.getChannels(undefined, undefined, undefined, 0);
          if (cancelled) return;
          const mapById = new Map(
            allList.filter((c) => !c.isHidden).map((c) => [c.id, c])
          );
          const recents = recentChannelIds
            .map((id) => mapById.get(id))
            .filter((c): c is Channel => Boolean(c));
          setChannels(recents);
          setHasMore(false);
          return;
        }

        if (selectedCategory === ALL_CATEGORY) {
          const initialLimit = Math.max(
            ALL_CHANNELS_PAGE_SIZE,
            initialReturnRef.current?.loadedCount ?? ALL_CHANNELS_PAGE_SIZE
          );
          const chunk = await tauriApi.getChannels(
            undefined,
            undefined,
            initialLimit,
            0
          );
          if (cancelled) return;
          setChannels(chunk.filter((c) => !c.isHidden));
          setAllOffset(chunk.length);
          setHasMore(chunk.length === initialLimit);
          return;
        }

        const catChannels = await tauriApi.getChannels(
          undefined,
          selectedCategory,
          undefined,
          0
        );
        if (cancelled) return;
        setChannels(catChannels.filter((c) => !c.isHidden));
        setHasMore(false);
      } catch (err) {
        console.error("LiveScreen loadChannels error:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [selectedCategory, debouncedSearch, recentChannelIds]);

  const handleLoadMoreChannels = useCallback(async () => {
    if (
      loadingMore ||
      !hasMore ||
      selectedCategory !== ALL_CATEGORY ||
      debouncedSearch.trim().length >= 2
    ) {
      return;
    }
    setLoadingMore(true);
    try {
      const chunk = await tauriApi.getChannels(
        undefined,
        undefined,
        ALL_CHANNELS_PAGE_SIZE,
        allOffset
      );
      const visible = chunk.filter((c) => !c.isHidden);
      setChannels((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const next = [...prev];
        for (const ch of visible) {
          if (!seen.has(ch.id)) {
            seen.add(ch.id);
            next.push(ch);
          }
        }
        return next;
      });
      setAllOffset((prev) => prev + chunk.length);
      setHasMore(chunk.length === ALL_CHANNELS_PAGE_SIZE);
    } catch (err) {
      console.error("LiveScreen loadMore error:", err);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, selectedCategory, debouncedSearch, allOffset]);

  const handleToggleFavoriteCategory = useCallback(
    async (e: React.MouseEvent, categoryName: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (categoryName === RECENT_CATEGORY || categoryName === ALL_CATEGORY) return;

      try {
        const isFavNow = await tauriApi.toggleCategoryFavorite("LIVE_TV", categoryName);
        setFavoriteCategories((prev) => {
          const next = new Set(prev);
          if (isFavNow) {
            next.add(categoryName);
          } else {
            next.delete(categoryName);
          }
          saveStoredFavoriteCategories(next);
          return next;
        });
        if (!isFavNow && customCategoryOrder.length > 0 && customCategoryOrder.includes(categoryName)) {
          const catMap = new Map<string, Category>();
          for (const c of categories) catMap.set(c.name, c);
          const targetCat = catMap.get(categoryName);
          const remaining = customCategoryOrder.filter((n) => n !== categoryName);
          if (targetCat) {
            const insertIdx = remaining.findIndex((n) => {
              const other = catMap.get(n);
              return other !== undefined && other.displayOrder > targetCat.displayOrder;
            });
            if (insertIdx === -1) {
              remaining.push(categoryName);
            } else {
              remaining.splice(insertIdx, 0, categoryName);
            }
          } else {
            remaining.push(categoryName);
          }
          const defaultOrder = [...categories]
            .sort((a, b) => a.displayOrder - b.displayOrder)
            .map((c) => c.name);
          const remainingKnown = remaining.filter((n) => catMap.has(n));
          const isBackToDefault =
            remainingKnown.length === defaultOrder.length &&
            remainingKnown.every((n, idx) => n === defaultOrder[idx]);
          if (isBackToDefault) {
            setCustomCategoryOrder([]);
            saveCustomCategoryOrder([]);
            if (categorySortMode === "custom") {
              setCategorySortMode("default");
              saveCategorySortMode("default");
            }
          } else {
            setCustomCategoryOrder(remaining);
            saveCustomCategoryOrder(remaining);
          }
        }
        setToastMsg(
          isFavNow
            ? `"${categoryName}" aggiunta ai preferiti`
            : `"${categoryName}" rimossa dai preferiti`
        );
      } catch (err) {
        console.error("toggleCategoryFavorite error:", err);
      }
    },
    [categories, categorySortMode, customCategoryOrder]
  );

  const handleToggleFavoriteChannel = useCallback(
    async (e: React.MouseEvent, ch: Channel) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const isFavNow = await tauriApi.toggleFavorite(
          "CHANNEL",
          ch.id,
          ch.name,
          ch.logoUrl,
          ch.category
        );
        setFavoriteChannelIds((prev) => {
          const next = new Set(prev);
          if (isFavNow) {
            next.add(ch.id);
          } else {
            next.delete(ch.id);
          }
          return next;
        });
        setToastMsg(
          isFavNow
            ? `"${ch.name}" aggiunto ai preferiti`
            : `"${ch.name}" rimosso dai preferiti`
        );
      } catch (err) {
        console.error("toggleFavorite channel error:", err);
      }
    },
    []
  );

  // Ordered sidebar categories: respects sort mode (playlist, A-Z, Z-A, count, custom) and search filter
  const sidebarItems = useMemo(() => {
    const sortedCats = [...categories];
    const indexMap = new Map<string, number>();
    if (categorySortMode === "custom" && customCategoryOrder.length > 0) {
      customCategoryOrder.forEach((name, idx) => indexMap.set(name, idx));
    }
    const compareBase = (a: Category, b: Category): number => {
      if (categorySortMode === "custom" && customCategoryOrder.length > 0) {
        const ai = indexMap.get(a.name);
        const bi = indexMap.get(b.name);
        if (ai !== undefined && bi !== undefined) return ai - bi;
        if (ai !== undefined) return -1;
        if (bi !== undefined) return 1;
        return a.displayOrder - b.displayOrder;
      }
      switch (categorySortMode) {
        case "alpha_asc":
          return stripLeadingSymbols(a.name).localeCompare(
            stripLeadingSymbols(b.name),
            "it",
            { sensitivity: "base" }
          );
        case "alpha_desc":
          return stripLeadingSymbols(b.name).localeCompare(
            stripLeadingSymbols(a.name),
            "it",
            { sensitivity: "base" }
          );
        case "count_desc":
          return b.itemCount - a.itemCount || a.displayOrder - b.displayOrder;
        default:
          return a.displayOrder - b.displayOrder;
      }
    };
    sortedCats.sort((a, b) => {
      if (!isReorderingCategories) {
        const aFav = favoriteCategories.has(a.name) ? 0 : 1;
        const bFav = favoriteCategories.has(b.name) ? 0 : 1;
        if (aFav !== bFav) return aFav - bFav;
      }
      return compareBase(a, b);
    });
    if (isReorderingCategories) return sortedCats;
    const q = categorySearch.trim().toLowerCase();
    if (!q) return sortedCats;
    return sortedCats.filter((c) => c.name.toLowerCase().includes(q));
  }, [
    categories,
    favoriteCategories,
    categorySearch,
    categorySortMode,
    customCategoryOrder,
    isReorderingCategories,
  ]);

  const cycleSortMode = useCallback(() => {
    const order: CategorySortMode[] =
      customCategoryOrder.length > 0
        ? ["default", "alpha_asc", "alpha_desc", "count_desc", "custom"]
        : ["default", "alpha_asc", "alpha_desc", "count_desc"];
    const next = order[(order.indexOf(categorySortMode) + 1) % order.length];
    setCategorySortMode(next);
    saveCategorySortMode(next);
  }, [categorySortMode, customCategoryOrder.length]);

  const buildCompleteOrder = useCallback(
    (baseOrder: string[]) => {
      const existingSet = new Set(baseOrder);
      const missing = sidebarItems
        .map((c) => c.name)
        .filter((name) => !existingSet.has(name));
      return [...baseOrder, ...missing];
    },
    [sidebarItems]
  );

  const startReordering = useCallback(() => {
    setCategorySearch("");
    const baseNames = [...categories]
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => c.name);
    if (customCategoryOrder.length > 0) {
      const filtered = customCategoryOrder.filter((name) =>
        categories.some((c) => c.name === name)
      );
      const existingSet = new Set(filtered);
      const missing = baseNames.filter((name) => !existingSet.has(name));
      setCustomCategoryOrder([...filtered, ...missing]);
    } else {
      setCustomCategoryOrder(baseNames);
    }
    setIsReorderingCategories(true);
  }, [categories, customCategoryOrder]);

  const finishReordering = useCallback(() => {
    if (customCategoryOrder.length > 0 && categorySortMode === "custom") {
      saveCustomCategoryOrder(customCategoryOrder);
      saveCategorySortMode("custom");
    }
    setIsReorderingCategories(false);
    setDraggedCatName(null);
    setDragOverCatName(null);
    setToastMsg("Ordine categorie salvato");
  }, [categorySortMode, customCategoryOrder]);

  const resetCategoryOrder = useCallback(() => {
    setCustomCategoryOrder([]);
    saveCustomCategoryOrder([]);
    setCategorySortMode("default");
    saveCategorySortMode("default");
    setIsReorderingCategories(false);
    setDraggedCatName(null);
    setDragOverCatName(null);
    setToastMsg("Ordine categorie ripristinato");
  }, []);

  const moveCategory = useCallback(
    (fromName: string, toName: string) => {
      if (fromName === toName) return;
      setCustomCategoryOrder((prev) => {
        const list =
          prev.length > 0
            ? [...prev]
            : [...categories]
                .sort((a, b) => a.displayOrder - b.displayOrder)
                .map((c) => c.name);
        const fromIdx = list.indexOf(fromName);
        const toIdx = list.indexOf(toName);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        saveCustomCategoryOrder(list);
        return list;
      });
      setCategorySortMode("custom");
      saveCategorySortMode("custom");
    },
    [categories]
  );

  const nudgeCategory = useCallback(
    (catName: string, delta: -1 | 1) => {
      setCustomCategoryOrder((prev) => {
        const list =
          prev.length > 0
            ? [...prev]
            : [...categories]
                .sort((a, b) => a.displayOrder - b.displayOrder)
                .map((c) => c.name);
        const idx = list.indexOf(catName);
        const nextIdx = idx + delta;
        if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return prev;
        const [moved] = list.splice(idx, 1);
        list.splice(nextIdx, 0, moved);
        saveCustomCategoryOrder(list);
        return list;
      });
      setCategorySortMode("custom");
      saveCategorySortMode("custom");
    },
    [categories]
  );

  const totalChannelCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.itemCount, 0),
    [categories]
  );

  // Filtered channels (for 1-char search before searchGlobal kicks in at >=2 chars)
  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || debouncedSearch.trim().length >= 2) {
      return channels;
    }
    return channels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.category ?? "").toLowerCase().includes(q)
    );
  }, [channels, searchQuery, debouncedSearch]);

  // Load current EPG program for visible channels in Grid mode (first 60)
  useEffect(() => {
    if (viewMode !== "grid" || filteredChannels.length === 0) return;
    let cancelled = false;
    const now = Date.now();
    const target = filteredChannels.slice(0, 60);

    const fetchCurrent = async () => {
      const updates: Record<number, EpgProgram | null> = {};
      const batchSize = 10;
      for (let i = 0; i < target.length; i += batchSize) {
        if (cancelled) return;
        const batch = target.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (ch) => {
            try {
              const progs = await tauriApi.getEpgPrograms(
                ch.id,
                now - 2 * 60 * 60 * 1000,
                now + 2 * 60 * 60 * 1000
              );
              const active =
                progs.find((p) => p.startTime <= now && p.endTime > now) ?? null;
              updates[ch.id] = active;
            } catch {
              updates[ch.id] = null;
            }
          })
        );
      }
      if (!cancelled) {
        setCurrentPrograms((prev) => ({ ...prev, ...updates }));
      }
    };

    fetchCurrent();
    return () => {
      cancelled = true;
    };
  }, [filteredChannels, viewMode]);

  const handleGoBack = useCallback(() => {
    lastLiveReturnState = null;
    goBack();
  }, [goBack]);

  useEffect(() => {
    const targetId = pendingFocusChannelIdRef.current;
    if (targetId === null || loading || viewMode !== "grid") return;
    if (filteredChannels.length === 0) return;

    const rafId = window.requestAnimationFrame(() => {
      const selectedCatEl = document.querySelector<HTMLElement>(
        '[data-live-category-selected="true"]'
      );
      selectedCatEl?.scrollIntoView({ block: "nearest", behavior: "instant" });

      const el = document.querySelector<HTMLElement>(
        `[data-live-channel-id="${targetId}"]`
      );
      if (el) {
        el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        document.body.classList.add("keyboard-nav");
        el.focus({ preventScroll: true });
      }
      pendingFocusChannelIdRef.current = null;
      initialReturnRef.current = null;
      lastLiveReturnState = null;
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [loading, filteredChannels, viewMode, categories]);

  const openChannel = (channel: Channel, prog?: EpgProgram | null) => {
    const activeProg = prog ?? currentPrograms[channel.id] ?? null;
    lastLiveReturnState = {
      category: selectedCategory,
      channelId: channel.id,
      viewMode,
      searchQuery,
      loadedCount: Math.max(ALL_CHANNELS_PAGE_SIZE, channels.length),
    };
    navigate({
      name: "player",
      contentType: "CHANNEL",
      contentId: channel.id,
      streamUrl: channel.streamUrl,
      title: channel.name,
      subtitle: activeProg?.title ?? channel.category ?? null,
      logoUrl: channel.logoUrl,
      category: channel.category ?? null,
    });
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        color: "var(--text-primary)",
      }}
    >
      <AuroraBackground />
      <WindowTitleBar title="TV Live" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          flex: 1,
          minHeight: 0,
          display: "flex",
          overflow: "hidden",
        }}
      >

      {/* Left Categories Sidebar */}
      <aside
        style={{
          position: "relative",
          zIndex: 10,
          width: 270,
          minWidth: 270,
          height: "100%",
          background: "rgba(6, 14, 22, 0.78)",
          backdropFilter: "blur(18px)",
          borderRight: "1px solid var(--surface-border)",
          display: "flex",
          flexDirection: "column",
          padding: "16px 8px",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 8px 8px 8px",
          }}
        >
          <button
            type="button"
            onClick={handleGoBack}
            className="glass-card tv-focus-pill"
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-primary)",
              flexShrink: 0,
            }}
            aria-label="Indietro"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              Live TV
            </h1>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              Click destro per preferiti
            </span>
          </div>
        </div>

        {/* Category search bar */}
        <div style={{ padding: "0 6px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "7px 10px",
              borderRadius: 11,
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid var(--surface-border)",
            }}
          >
            <Search size={14} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
            <input
              type="text"
              className="search-input"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="Cerca categoria..."
              aria-label="Cerca categoria"
              style={{
                flex: 1,
                minWidth: 0,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontSize: 12.5,
              }}
            />
            {categorySearch && (
              <button
                type="button"
                onClick={() => setCategorySearch("")}
                aria-label="Pulisci ricerca categoria"
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-tertiary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Category sort & custom reorder controls */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "0 6px",
          }}
        >
          {!isReorderingCategories ? (
            <>
              <button
                type="button"
                onClick={cycleSortMode}
                className="tv-focus-sidebar"
                title="Cambia ordinamento categorie"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "6px 9px",
                  borderRadius: 9,
                  border: "1px solid var(--surface-border)",
                  background: "rgba(255, 255, 255, 0.04)",
                  color: "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                <ArrowUpDown size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {CATEGORY_SORT_LABELS[categorySortMode]}
                </span>
              </button>
              <button
                type="button"
                onClick={startReordering}
                className="tv-focus-sidebar"
                title="Modifica e trascina ordine categorie"
                style={{
                  padding: "6px 9px",
                  borderRadius: 9,
                  border: "1px solid var(--surface-border)",
                  background: "rgba(255, 255, 255, 0.04)",
                  color: "var(--text-primary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <GripVertical size={13} style={{ color: "var(--accent)" }} />
                Ordina
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={finishReordering}
                className="tv-focus-sidebar"
                style={{
                  flex: 1,
                  padding: "6px 10px",
                  borderRadius: 9,
                  border: "1px solid rgba(var(--accent-rgb), 0.75)",
                  background: "rgba(var(--accent-rgb), 0.24)",
                  color: "var(--text-primary)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Check size={13} />
                Fatto
              </button>
              <button
                type="button"
                onClick={resetCategoryOrder}
                className="tv-focus-sidebar"
                title="Ripristina ordine originale"
                style={{
                  padding: "6px 9px",
                  borderRadius: 9,
                  border: "1px solid var(--surface-border)",
                  background: "rgba(255, 255, 255, 0.04)",
                  color: "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <RotateCcw size={12} />
                Ripristina
              </button>
            </>
          )}
        </div>

        {/* Fixed special categories */}
        <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "2px 6px" }}>
          <button
            type="button"
            onClick={() => setSelectedCategory(RECENT_CATEGORY)}
            data-live-category-selected={
              selectedCategory === RECENT_CATEGORY ? "true" : undefined
            }
            className="tv-focus-sidebar"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 12,
              border:
                selectedCategory === RECENT_CATEGORY
                  ? "1px solid rgba(var(--accent-rgb), 0.7)"
                  : "1px solid transparent",
              background:
                selectedCategory === RECENT_CATEGORY
                  ? "rgba(var(--accent-rgb), 0.22)"
                  : "rgba(255, 255, 255, 0.04)",
              color: "var(--text-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Clock size={15} style={{ color: "var(--accent)" }} />
              {RECENT_CATEGORY}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {recentChannelIds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedCategory(ALL_CATEGORY)}
            data-live-category-selected={
              selectedCategory === ALL_CATEGORY ? "true" : undefined
            }
            className="tv-focus-sidebar"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 12,
              border:
                selectedCategory === ALL_CATEGORY
                  ? "1px solid rgba(var(--accent-rgb), 0.7)"
                  : "1px solid transparent",
              background:
                selectedCategory === ALL_CATEGORY
                  ? "rgba(var(--accent-rgb), 0.22)"
                  : "rgba(255, 255, 255, 0.04)",
              color: "var(--text-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Tv size={15} style={{ color: "var(--text-secondary)" }} />
              {ALL_CATEGORY}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {totalChannelCount}
            </span>
          </button>
        </div>

        <div
          style={{
            height: 1,
            background: "var(--surface-border)",
            margin: "2px 8px",
          }}
        />

        {/* Scrollable playlist categories */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            overflowX: "hidden",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            padding: "4px 6px",
          }}
        >
          {sidebarItems.map((cat, idx) => {
            const isSelected = selectedCategory === cat.name;
            const isFav = favoriteCategories.has(cat.name);
            if (isReorderingCategories) {
              const isDragging = draggedCatName === cat.name;
              const isDragOver = dragOverCatName === cat.name && draggedCatName !== cat.name;
              return (
                <div
                  key={cat.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedCatName(cat.name);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", cat.name);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverCatName !== cat.name) {
                      setDragOverCatName(cat.name);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = draggedCatName || e.dataTransfer.getData("text/plain");
                    if (from) {
                      moveCategory(from, cat.name);
                    }
                    setDraggedCatName(null);
                    setDragOverCatName(null);
                  }}
                  onDragEnd={() => {
                    setDraggedCatName(null);
                    setDragOverCatName(null);
                  }}
                  style={{
                    width: "100%",
                    padding: "7px 8px",
                    borderRadius: 11,
                    border: isDragOver
                      ? "1px solid var(--accent)"
                      : "1px solid rgba(255, 255, 255, 0.08)",
                    background: isDragOver
                      ? "rgba(var(--accent-rgb), 0.22)"
                      : "rgba(255, 255, 255, 0.04)",
                    opacity: isDragging ? 0.45 : 1,
                    color: "var(--text-primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 500,
                    cursor: "grab",
                  }}
                >
                  <GripVertical
                    size={14}
                    style={{ color: "var(--accent)", flexShrink: 0 }}
                  />
                  <span
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1,
                    }}
                  >
                    {cat.name}
                  </span>
                  <span style={{ display: "inline-flex", gap: 2, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => nudgeCategory(cat.name, -1)}
                      disabled={idx === 0}
                      aria-label={`Sposta su ${cat.name}`}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        border: "1px solid var(--surface-border)",
                        background: "rgba(255, 255, 255, 0.05)",
                        color: "var(--text-primary)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: idx === 0 ? "not-allowed" : "pointer",
                        opacity: idx === 0 ? 0.35 : 1,
                        padding: 0,
                      }}
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeCategory(cat.name, 1)}
                      disabled={idx === sidebarItems.length - 1}
                      aria-label={`Sposta giu ${cat.name}`}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        border: "1px solid var(--surface-border)",
                        background: "rgba(255, 255, 255, 0.05)",
                        color: "var(--text-primary)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor:
                          idx === sidebarItems.length - 1 ? "not-allowed" : "pointer",
                        opacity: idx === sidebarItems.length - 1 ? 0.35 : 1,
                        padding: 0,
                      }}
                    >
                      <ChevronDown size={13} />
                    </button>
                  </span>
                </div>
              );
            }
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                onContextMenu={(e) => handleToggleFavoriteCategory(e, cat.name)}
                data-live-category-selected={isSelected ? "true" : undefined}
                className="tv-focus-sidebar"
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 11,
                  border: isSelected
                    ? "1px solid rgba(var(--accent-rgb), 0.7)"
                    : "1px solid transparent",
                  background: isSelected
                    ? "rgba(var(--accent-rgb), 0.20)"
                    : "transparent",
                  color: isSelected
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: isSelected ? 600 : 500,
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flex: 1,
                  }}
                >
                  {cat.name}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  {isFav && (
                    <Heart
                      size={13}
                      fill="var(--accent)"
                      style={{ color: "var(--accent)" }}
                    />
                  )}
                  <span style={{ fontSize: 11, opacity: 0.75 }}>
                    {cat.itemCount}
                  </span>
                </span>
              </button>
            );
          })}
          {sidebarItems.length === 0 && categorySearch.trim().length > 0 && (
            <div
              style={{
                padding: "14px 10px",
                textAlign: "center",
                fontSize: 12,
                color: "var(--text-tertiary)",
              }}
            >
              Nessuna categoria trovata
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        style={{
          position: "relative",
          zIndex: 5,
          flex: 1,
          minWidth: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "16px 24px",
          gap: 16,
          overflow: "hidden",
        }}
      >
        {/* Top Action Bar: Search + Grid/EPG Toggle + Multiscreen */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            flexShrink: 0,
            flexWrap: "wrap",
          }}
        >
          {/* Search Bar */}
          <GlassSurface
            style={{
              flex: "1 1 280px",
              maxWidth: 460,
              height: 42,
              borderRadius: 14,
              display: "flex",
              alignItems: "center",
              padding: "0 14px",
              gap: 10,
            }}
          >
            <Search size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
            <input
              type="text"
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca canale..."
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontFamily: "var(--font-body)",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 2,
                }}
                aria-label="Pulisci ricerca"
              >
                <X size={15} />
              </button>
            )}
          </GlassSurface>

          {/* Right Controls: View Mode Toggle + Multiscreen */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <GlassSurface
              style={{
                padding: 4,
                borderRadius: 14,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: "none",
                  background:
                    viewMode === "grid"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "transparent",
                  color:
                    viewMode === "grid"
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <LayoutGrid size={15} />
                Griglia
              </button>
              <button
                type="button"
                onClick={() => setViewMode("epg")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: "none",
                  background:
                    viewMode === "epg"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "transparent",
                  color:
                    viewMode === "epg"
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <CalendarRange size={15} />
                Timeline EPG
              </button>
            </GlassSurface>

            <button
              type="button"
              onClick={() => navigate({ name: "multiscreen" })}
              className="glass-card tv-focus-pill"
              accent-border="true"
              style={{
                padding: "10px 16px",
                borderRadius: 14,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 700,
                color: "var(--text-primary)",
                border: "1px solid rgba(var(--accent-rgb), 0.45)",
              }}
            >
              <Columns3 size={16} style={{ color: "var(--accent)" }} />
              Multiscreen
            </button>
          </div>
        </div>

        {/* Category Title */}
        {viewMode === "grid" && (
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              flexShrink: 0,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {selectedCategory}
            </h2>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {filteredChannels.length} canali
            </span>
          </div>
        )}

        {/* Content Body */}
        {loading ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <WaveForm />
            <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Caricamento canali Live TV...
            </span>
          </div>
        ) : viewMode === "epg" ? (
          <div style={{ flex: 1, minHeight: 0 }}>
            <EPGScreen
              embedded
              channels={filteredChannels}
              navigate={navigate}
              onChannelClick={(ch, prog) => openChannel(ch, prog)}
            />
          </div>
        ) : filteredChannels.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              color: "var(--text-secondary)",
            }}
          >
            <Tv size={40} style={{ opacity: 0.45 }} />
            <span style={{ fontSize: 14 }}>
              {selectedCategory === RECENT_CATEGORY
                ? "Nessun canale guardato nelle ultime 24 ore"
                : "Nessun canale trovato"}
            </span>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 14,
              alignContent: "start",
              padding: "8px 10px 24px 10px",
              margin: "-8px -10px 0 -10px",
            }}
          >
            {filteredChannels.map((ch) => {
              const prog = currentPrograms[ch.id] ?? null;
              let progressPct = 0;
              if (prog && prog.endTime > prog.startTime) {
                progressPct = Math.max(
                  0,
                  Math.min(
                    100,
                    ((nowMs - prog.startTime) / (prog.endTime - prog.startTime)) * 100
                  )
                );
              }

              return (
                <GlassCard
                  key={ch.id}
                  data-live-channel-id={ch.id}
                  className="perf-channel-card"
                  onClick={() => openChannel(ch, prog)}
                  onContextMenu={(e) => handleToggleFavoriteChannel(e, ch)}
                  style={{
                    padding: 14,
                    borderRadius: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    minHeight: 122,
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 12,
                        background: "rgba(255, 255, 255, 0.06)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        flexShrink: 0,
                      }}
                    >
                      {ch.logoUrl ? (
                        <img
                          src={ch.logoUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            padding: 4,
                          }}
                        />
                      ) : (
                        <Radio size={20} style={{ color: "var(--text-tertiary)" }} />
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 700,
                            color: "var(--text-primary)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          {ch.name}
                        </div>
                        {favoriteChannelIds.has(ch.id) && (
                          <Heart
                            size={13}
                            fill="var(--accent)"
                            style={{ color: "var(--accent)", flexShrink: 0 }}
                          />
                        )}
                      </div>
                      {ch.category && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--text-tertiary)",
                            marginTop: 2,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ch.category}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Current EPG Program */}
                  <div>
                    {prog ? (
                      <>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 12,
                            color: "var(--text-secondary)",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 600,
                              color: "var(--text-primary)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {prog.title}
                          </span>
                          <span style={{ fontSize: 11, flexShrink: 0 }}>
                            {formatHm(prog.startTime)}
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 6,
                            height: 3,
                            borderRadius: 999,
                            background: "rgba(255, 255, 255, 0.12)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${progressPct}%`,
                              height: "100%",
                              background: "var(--accent)",
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 11,
                          color: "var(--text-hint)",
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: "var(--live-red)",
                          }}
                        />
                        Diretta Live
                      </div>
                    )}
                  </div>
                </GlassCard>
              );
            })}
            {hasMore &&
              selectedCategory === ALL_CATEGORY &&
              debouncedSearch.trim().length < 2 && (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    display: "flex",
                    justifyContent: "center",
                    paddingTop: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={handleLoadMoreChannels}
                    disabled={loadingMore}
                    className="glass-card tv-focus-pill"
                    style={{
                      padding: "10px 24px",
                      borderRadius: 12,
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--text-primary)",
                      cursor: loadingMore ? "default" : "pointer",
                      opacity: loadingMore ? 0.65 : 1,
                    }}
                  >
                    {loadingMore ? "Caricamento..." : "Carica altri canali"}
                  </button>
                </div>
              )}
          </div>
        )}
      </main>
      </div>

      {/* Subtle Toast */}
      {toastMsg && (
        <GlassSurface
          accentBorder
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            zIndex: 60,
            padding: "10px 18px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 600,
            background: "var(--glass-fill-opaque)",
          }}
        >
          {toastMsg}
        </GlassSurface>
      )}
    </div>
  );
};
