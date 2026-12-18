import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  Edit3,
  Film,
  Heart,
  Plus,
  Trash2,
  Tv,
} from "lucide-react";
import {
  Category,
  Channel,
  ContentType,
  CustomGroup,
  Favorite,
  FavoriteCategory,
  GroupItem,
  Movie,
  Profile,
  SerieAMatch,
  Series,
  TabDataResponse,
  WatchProgress,
  tauriApi,
} from "../../api/tauri";
import {
  AuroraBackground,
  CarouselItemData,
  ContinueWatchingCarousel,
  ContinueWatchingItemData,
  GlassDialog,
  GlassSurface,
  SkeletonLoader,
  TvCarouselRow,
  TvContentCard,
  WindowTitleBar,
} from "../../components";
import { MainTab, NavProps } from "../../navigation/routes";
import { HeroAmbientBackdrop } from "./HeroAmbientBackdrop";
import { HeroCarousel, HeroSlide } from "./HeroCarousel";
import { MiniTopBar } from "./MiniTopBar";
import { SerieAMatchCenterDialog } from "./SerieAMatchCenterDialog";

export interface MainScreenProps {
  nav: NavProps;
  initialTab?: MainTab;
}

function normalizeFavCatType(t: string): "LIVE_TV" | "MOVIE" | "SERIES" {
  const u = t.trim().toUpperCase();
  if (u === "LIVE_TV" || u === "LIVE" || u === "CHANNEL") return "LIVE_TV";
  if (u === "MOVIE" || u === "MOVIES") return "MOVIE";
  return "SERIES";
}

function tmdbPoster(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/w342${normalized}`;
}

function tmdbBackdrop(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/w780${normalized}`;
}

function movieToCard(m: Movie, favSet: Set<string>, watchedSet: Set<string>): CarouselItemData {
  return {
    id: m.id,
    title: m.tmdbTitle || m.cleanName || m.name,
    contentType: "MOVIE",
    posterUrl: tmdbPoster(m.tmdbPosterPath) || m.logoUrl,
    backdropUrl: tmdbBackdrop(m.tmdbBackdropPath) || m.xtreamBackdropUrl,
    rating: m.tmdbVoteAverage,
    isWatched: watchedSet.has(`MOVIE_${m.id}`),
    isFavorite: favSet.has(`MOVIE_${m.id}`),
    year: m.year,
  };
}

function seriesToCard(s: Series, favSet: Set<string>, watchedSet: Set<string>): CarouselItemData {
  return {
    id: s.id,
    title: s.tmdbName || s.name,
    contentType: "SERIES",
    posterUrl: tmdbPoster(s.tmdbPosterPath) || s.logoUrl,
    backdropUrl: tmdbBackdrop(s.tmdbBackdropPath) || s.xtreamBackdropUrl,
    rating: s.tmdbVoteAverage,
    isWatched: watchedSet.has(`SERIES_${s.id}`),
    isFavorite: favSet.has(`SERIES_${s.id}`),
    year: s.year,
  };
}

function channelToCard(c: Channel, favSet: Set<string>): CarouselItemData {
  return {
    id: c.id,
    title: c.name,
    contentType: "CHANNEL",
    posterUrl: c.logoUrl,
    isFavorite: favSet.has(`CHANNEL_${c.id}`),
  };
}

function categoryToCard(cat: Category): CarouselItemData {
  return {
    id: cat.name,
    title: cat.name,
    contentType:
      cat.type === "MOVIE"
        ? "CATEGORY_MOVIE"
        : cat.type === "SERIES"
          ? "CATEGORY_SERIES"
          : "CATEGORY_LIVE",
    contentCount: cat.itemCount,
  };
}

export const MainScreen: React.FC<MainScreenProps> = ({
  nav,
  initialTab = "HOME",
}) => {
  const [selectedTab, setSelectedTab] = useState<MainTab>(initialTab);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [scrollFade, setScrollFade] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tabCache, setTabCache] = useState<Partial<Record<"HOME" | "MOVIES" | "SERIES", TabDataResponse>>>({});
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [favoriteCategories, setFavoriteCategories] = useState<FavoriteCategory[]>([]);
  const [history, setHistory] = useState<WatchProgress[]>([]);
  const [groups, setGroups] = useState<CustomGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [groupItems, setGroupItems] = useState<GroupItem[]>([]);

  // Favorites sub-filter
  const [favFilter, setFavFilter] = useState<"ALL" | ContentType | "CATEGORY">("ALL");

  // Lists CRUD dialogs
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CustomGroup | null>(null);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [groupDescInput, setGroupDescInput] = useState("");

  // Add-to-list dialog from Hero
  const [addToListTarget, setAddToListTarget] = useState<HeroSlide | null>(
    null
  );
  const [selectedSerieAMatch, setSelectedSerieAMatch] =
    useState<SerieAMatch | null>(null);

  useEffect(() => {
    setSelectedTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setScrollFade(0);
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [selectedTab]);

  const activeBackendTab: "HOME" | "MOVIES" | "SERIES" =
    selectedTab === "MOVIES"
      ? "MOVIES"
      : selectedTab === "SERIES"
        ? "SERIES"
        : "HOME";

  const homeData = tabCache[activeBackendTab] ?? tabCache.HOME ?? null;

  const loadAllData = useCallback(async (force = false) => {
    try {
      const [
        prefs,
        profiles,
        tabResp,
        favs,
        favCats,
        hist,
        customGroups,
      ] = await Promise.all([
        tauriApi.getPrefs(),
        tauriApi.getProfiles(),
        tauriApi.getTabData(activeBackendTab, force),
        tauriApi.getFavorites(),
        tauriApi.getFavoriteCategories().catch(() => [] as FavoriteCategory[]),
        tauriApi.getHistory(),
        tauriApi.getCustomGroups(),
      ]);

      const activeProf =
        profiles.find((p) => p.id === (tabResp.profileId ?? prefs.currentProfileId)) ??
        profiles.find((p) => p.isLastUsed) ??
        profiles[0] ??
        null;

      setProfile(activeProf);
      setTabCache((prev) => ({ ...prev, [activeBackendTab]: tabResp }));
      setFavorites(favs);
      setFavoriteCategories(favCats);
      setHistory(hist);
      setGroups(customGroups);

      if (customGroups.length > 0 && selectedGroupId === null) {
        setSelectedGroupId(customGroups[0].id);
      }
    } catch (err) {
      console.error("Errore caricamento MainScreen:", err);
    } finally {
      setLoading(false);
    }
  }, [activeBackendTab, selectedGroupId]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Poll live Serie A scores every 60s when a live match is in the Hero
  useEffect(() => {
    const hasLiveMatch = (homeData?.heroItems ?? []).some(
      (h) =>
        h.kind === "serie_a" &&
        h.serieAMatch &&
        (h.serieAMatch.status === "IN_PLAY" ||
          h.serieAMatch.status === "LIVE" ||
          h.serieAMatch.status === "PAUSED")
    );
    if (!hasLiveMatch) return;
    const id = window.setInterval(() => {
      tauriApi
        .getSerieAMatches()
        .then((matches) => {
          const byId = new Map(matches.map((m) => [m.id, m]));
          setTabCache((prev) => {
            const cur = prev[activeBackendTab];
            if (!cur) return prev;
            return {
              ...prev,
              [activeBackendTab]: {
                ...cur,
                heroItems: cur.heroItems.map((h) =>
                  h.kind === "serie_a" && h.serieAMatch && byId.has(h.serieAMatch.id)
                    ? { ...h, serieAMatch: byId.get(h.serieAMatch.id)! }
                    : h
                ),
              },
            };
          });
        })
        .catch(() => {});
    }, 60_000);
    return () => window.clearInterval(id);
  }, [homeData?.heroItems, activeBackendTab]);

  useEffect(() => {
    if (selectedGroupId == null) {
      setGroupItems([]);
      return;
    }
    tauriApi
      .getGroupItems(selectedGroupId)
      .then(setGroupItems)
      .catch(() => setGroupItems([]));
  }, [selectedGroupId]);

  const favoriteKeys = useMemo(() => {
    const s = new Set<string>();
    for (const f of favorites) {
      s.add(`${f.contentType}_${f.contentId}`);
    }
    return s;
  }, [favorites]);

  const watchedKeys = useMemo(() => {
    const s = new Set<string>();
    for (const h of history) {
      if (h.isCompleted) {
        s.add(`${h.contentType}_${h.contentId}`);
      }
    }
    return s;
  }, [history]);

  const progressMap = useMemo(() => {
    const map = new Map<string, WatchProgress>();
    for (const h of history) {
      map.set(`${h.contentType}_${h.contentId}`, h);
    }
    return map;
  }, [history]);

  const movieMap = useMemo(() => {
    const m = new Map<number, Movie>();
    for (const tabVal of Object.values(tabCache)) {
      if (!tabVal) continue;
      for (const item of [
        ...tabVal.recentMovies,
        ...tabVal.trendingMovies,
        ...tabVal.recommendedMovies,
      ]) {
        m.set(item.id, item);
      }
      for (const slide of tabVal.heroItems) {
        if (slide.movie) m.set(slide.movie.id, slide.movie);
      }
    }
    return m;
  }, [tabCache]);

  const seriesMap = useMemo(() => {
    const m = new Map<number, Series>();
    for (const tabVal of Object.values(tabCache)) {
      if (!tabVal) continue;
      for (const item of [
        ...tabVal.recentSeries,
        ...tabVal.trendingSeries,
        ...tabVal.recommendedSeries,
      ]) {
        m.set(item.id, item);
      }
      for (const slide of tabVal.heroItems) {
        if (slide.series) m.set(slide.series.id, slide.series);
      }
    }
    return m;
  }, [tabCache]);

  // Hero slides per tab direttamente dal backend get_tab_data
  const heroSlides: HeroSlide[] = useMemo(() => {
    const items = homeData?.heroItems ?? [];
    const slides: HeroSlide[] = [];
    for (const s of items) {
      if (s.kind === "serie_a" && s.serieAMatch) {
        slides.push({ kind: "serieA", match: s.serieAMatch });
      } else if (s.kind === "movie" && s.movie) {
        slides.push({
          kind: "movie",
          movie: s.movie,
          watchProgress: s.watchProgress,
          isCwDerived: s.isCwDerived,
        });
      } else if (s.kind === "series" && s.series) {
        slides.push({
          kind: "series",
          series: s.series,
          watchProgress: s.watchProgress,
          resumeSeason: s.resumeSeason,
          resumeEpisode: s.resumeEpisode,
          isCwDerived: s.isCwDerived,
        });
      }
    }
    return slides;
  }, [homeData?.heroItems]);

  // Continue Watching items (dal backend arricchito, con fallback su mappe locali)
  const continueWatchingItems: ContinueWatchingItemData[] = useMemo(() => {
    const enriched = homeData?.continueWatchingItems;
    if (enriched && enriched.length > 0) {
      return enriched.map((dto) => ({
        watchProgressId: dto.watchProgressId,
        contentType: dto.contentType,
        contentId: dto.contentId,
        seriesId: dto.seriesId,
        streamUrl: dto.streamUrl,
        tmdbId: dto.tmdbId,
        imdbId: dto.imdbId,
        title: dto.title,
        posterUrl: dto.posterUrl,
        backdropUrl: dto.backdropUrl,
        progressPercent: dto.progressPercent,
        remainingMinutes: dto.remainingMinutes,
        isSeries:
          dto.contentType === "SERIES" || dto.contentType === "EPISODE",
        seasonNumber: dto.season,
        episodeNumber: dto.episode,
        isUpNext: dto.isUpNext,
      }));
    }
    const list = homeData?.continueWatching ?? [];
    return list
      .filter((wp) => !wp.isCompleted && wp.duration > 0)
      .map((wp) => {
        const pct = Math.max(
          2,
          Math.min(99, Math.round((wp.position / wp.duration) * 100))
        );
        const remMins = Math.max(
          1,
          Math.round((wp.duration - wp.position) / 60_000)
        );
        if (wp.contentType === "MOVIE") {
          const m = movieMap.get(wp.contentId);
          return {
            watchProgressId: wp.id,
            contentType: "MOVIE",
            contentId: wp.contentId,
            streamUrl: m?.streamUrl ?? null,
            tmdbId: m?.tmdbId ?? null,
            imdbId: m?.tmdbImdbId ?? null,
            title: m ? m.tmdbTitle || m.cleanName || m.name : `Film #${wp.contentId}`,
            posterUrl: m ? tmdbPoster(m.tmdbPosterPath) || m.logoUrl : null,
            backdropUrl: m ? tmdbBackdrop(m.tmdbBackdropPath) : null,
            progressPercent: pct,
            remainingMinutes: remMins,
            isSeries: false,
          };
        }
        const sId = wp.seriesId ?? wp.contentId;
        const s = seriesMap.get(sId);
        return {
          watchProgressId: wp.id,
          contentType: "SERIES",
          contentId: sId,
          seriesId: sId,
          tmdbId: s?.tmdbId ?? null,
          imdbId: s?.tmdbImdbId ?? null,
          title: s ? s.tmdbName || s.name : `Serie #${sId}`,
          posterUrl: s ? tmdbPoster(s.tmdbPosterPath) || s.logoUrl : null,
          backdropUrl: s ? tmdbBackdrop(s.tmdbBackdropPath) : null,
          progressPercent: pct,
          remainingMinutes: remMins,
          isSeries: true,
          seasonNumber: wp.season,
          episodeNumber: wp.episode,
        };
      });
  }, [homeData?.continueWatchingItems, homeData?.continueWatching, movieMap, seriesMap]);

  // Top 10 Movies & Series reali da trendingMovies / trendingSeries
  const top10Movies = useMemo(() => {
    return (homeData?.trendingMovies ?? [])
      .slice(0, 10)
      .map((m) => movieToCard(m, favoriteKeys, watchedKeys));
  }, [homeData?.trendingMovies, favoriteKeys, watchedKeys]);

  const top10Series = useMemo(() => {
    return (homeData?.trendingSeries ?? [])
      .slice(0, 10)
      .map((s) => seriesToCard(s, favoriteKeys, watchedKeys));
  }, [homeData?.trendingSeries, favoriteKeys, watchedKeys]);

  // Handlers
  const handleCarouselItemClick = (item: CarouselItemData) => {
    if (item.contentType === "MOVIE") {
      const m = movieMap.get(Number(item.id));
      nav.navigate({
        name: "details",
        contentType: "MOVIE",
        contentId: Number(item.id),
        tmdbId: m?.tmdbId,
      });
    } else if (item.contentType === "SERIES") {
      const s = seriesMap.get(Number(item.id));
      nav.navigate({
        name: "details",
        contentType: "SERIES",
        contentId: Number(item.id),
        tmdbId: s?.tmdbId,
      });
    } else if (item.contentType === "CHANNEL") {
      const ch = homeData?.favoriteChannels.find(
        (c) => c.id === Number(item.id)
      );
      if (ch) {
        nav.navigate({
          name: "player",
          contentType: "CHANNEL",
          contentId: ch.id,
          streamUrl: ch.streamUrl,
          title: ch.name,
          logoUrl: ch.logoUrl,
          category: ch.category ?? null,
        });
      } else {
        nav.navigate({ name: "live" });
      }
    } else if (item.contentType === "CATEGORY_MOVIE") {
      nav.navigate({
        name: "category",
        categoryType: "movie",
        categoryName: String(item.id),
        title: item.title,
      });
    } else if (item.contentType === "CATEGORY_SERIES") {
      nav.navigate({
        name: "category",
        categoryType: "series",
        categoryName: String(item.id),
        title: item.title,
      });
    } else if (item.contentType === "CATEGORY_LIVE") {
      nav.navigate({
        name: "category",
        categoryType: "live",
        categoryName: String(item.id),
        title: item.title,
      });
    }
  };

  const handleContinueClick = async (cw: ContinueWatchingItemData) => {
    const wp = (homeData?.continueWatching ?? []).find(
      (w) => w.id === cw.watchProgressId
    );
    const isMovieItem =
      cw.contentType === "MOVIE" || (!cw.isSeries && wp?.contentType === "MOVIE");
    if (isMovieItem) {
      const mId = cw.contentId ?? wp?.contentId;
      if (!mId) return;
      const m = movieMap.get(mId);
      const streamUrl = cw.streamUrl ?? m?.streamUrl;
      if (streamUrl) {
        nav.navigate({
          name: "player",
          contentType: "MOVIE",
          contentId: mId,
          streamUrl,
          title: cw.title,
          posterUrl: cw.posterUrl ?? (m ? tmdbPoster(m.tmdbPosterPath) || m.logoUrl : null),
          backdropUrl: cw.backdropUrl ?? (m ? tmdbBackdrop(m.tmdbBackdropPath) : null),
          tmdbId: cw.tmdbId ?? m?.tmdbId,
          imdbId: cw.imdbId ?? m?.tmdbImdbId,
        });
      } else {
        nav.navigate({
          name: "details",
          contentType: "MOVIE",
          contentId: mId,
          tmdbId: cw.tmdbId ?? undefined,
        });
      }
      return;
    }

    const sId = cw.seriesId ?? cw.contentId ?? wp?.seriesId ?? wp?.contentId;
    if (!sId) return;
    const season = cw.seasonNumber ?? wp?.season ?? null;
    const episode = cw.episodeNumber ?? wp?.episode ?? null;
    try {
      const eps = await tauriApi.getSeriesEpisodes(sId);
      const sorted = [...eps].sort(
        (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
      );
      const targetEp =
        (season != null && episode != null
          ? sorted.find(
              (e) => e.seasonNumber === season && e.episodeNumber === episode
            )
          : undefined) ?? sorted[0];
      if (targetEp) {
        const s = seriesMap.get(sId);
        nav.navigate({
          name: "player",
          contentType: "EPISODE",
          contentId: targetEp.id,
          streamUrl: targetEp.streamUrl,
          title: cw.title,
          subtitle: targetEp.tmdbName || targetEp.name,
          seriesId: sId,
          season: targetEp.seasonNumber,
          episode: targetEp.episodeNumber,
          posterUrl: cw.posterUrl ?? (s ? tmdbPoster(s.tmdbPosterPath) || s.logoUrl : null),
          backdropUrl: cw.backdropUrl ?? (s ? tmdbBackdrop(s.tmdbBackdropPath) : null),
          tmdbId: cw.tmdbId ?? s?.tmdbId,
          imdbId: cw.imdbId ?? s?.tmdbImdbId,
        });
        return;
      }
    } catch {
      // Fallback to details
    }
    nav.navigate({
      name: "details",
      contentType: "SERIES",
      contentId: sId,
      tmdbId: cw.tmdbId ?? undefined,
    });
  };

  const handleRemoveContinueItem = async (cw: ContinueWatchingItemData) => {
    const isMovieItem = cw.contentType === "MOVIE" || !cw.isSeries;
    const cType = isMovieItem ? "MOVIE" : "SERIES";
    const cId = isMovieItem
      ? (cw.contentId ?? 0)
      : (cw.seriesId ?? cw.contentId ?? 0);
    if (!cId) return;
    await tauriApi.removeFromContinueWatching(cType, cId);
    await loadAllData(true);
  };

  const handleRemoveFromContinueWatchingHero = async (slide: HeroSlide) => {
    if (slide.kind === "serieA") return;
    if (slide.kind === "movie") {
      await tauriApi.removeFromContinueWatching("MOVIE", slide.movie.id);
    } else {
      await tauriApi.removeFromContinueWatching("SERIES", slide.series.id);
    }
    await loadAllData(true);
  };

  const handleToggleFavoriteHero = async (slide: HeroSlide) => {
    if (slide.kind === "serieA") return;
    if (slide.kind === "movie") {
      const m = slide.movie;
      await tauriApi.toggleFavorite(
        "MOVIE",
        m.id,
        m.tmdbTitle || m.cleanName || m.name,
        tmdbPoster(m.tmdbPosterPath) || m.logoUrl,
        m.category
      );
    } else {
      const s = slide.series;
      await tauriApi.toggleFavorite(
        "SERIES",
        s.id,
        s.tmdbName || s.name,
        tmdbPoster(s.tmdbPosterPath) || s.logoUrl,
        s.category
      );
    }
    const favs = await tauriApi.getFavorites();
    setFavorites(favs);
  };

  const handleToggleWatchedHero = async (slide: HeroSlide) => {
    if (slide.kind === "serieA") return;
    const isMovie = slide.kind === "movie";
    const item = isMovie ? slide.movie : slide.series;
    const contentType = isMovie ? "MOVIE" : "SERIES";
    const key = `${contentType}_${item.id}`;
    const nextWatched = !watchedKeys.has(key);
    await tauriApi.markWatched(contentType, item.id, nextWatched);
    await loadAllData(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = groupNameInput.trim();
    if (!name) return;
    if (editingGroup) {
      await tauriApi.renameCustomGroup(editingGroup.id, name);
    } else {
      const created = await tauriApi.createCustomGroup(
        name,
        groupDescInput.trim() || undefined
      );
      setSelectedGroupId(created.id);
    }
    setGroupDialogOpen(false);
    const updated = await tauriApi.getCustomGroups();
    setGroups(updated);
  };

  const handleDeleteGroup = async (groupId: number) => {
    await tauriApi.deleteCustomGroup(groupId);
    const updated = await tauriApi.getCustomGroups();
    setGroups(updated);
    if (selectedGroupId === groupId) {
      setSelectedGroupId(updated[0]?.id ?? null);
    }
  };

  const handleAddHeroToGroup = async (groupId: number) => {
    if (!addToListTarget || addToListTarget.kind === "serieA") return;
    if (addToListTarget.kind === "movie") {
      const m = addToListTarget.movie;
      await tauriApi.addToCustomGroup(
        groupId,
        "MOVIE",
        m.id,
        m.tmdbTitle || m.cleanName || m.name,
        m.category,
        tmdbPoster(m.tmdbPosterPath) || m.logoUrl,
        m.streamUrl
      );
    } else {
      const s = addToListTarget.series;
      await tauriApi.addToCustomGroup(
        groupId,
        "SERIES",
        s.id,
        s.tmdbName || s.name,
        s.category,
        tmdbPoster(s.tmdbPosterPath) || s.logoUrl,
        null
      );
    }
    if (selectedGroupId === groupId) {
      const items = await tauriApi.getGroupItems(groupId);
      setGroupItems(items);
    }
    setAddToListTarget(null);
  };

  const handleRandomClick = useCallback(() => {
    const unwatchedMovies = (homeData?.recentMovies ?? [])
      .concat(homeData?.trendingMovies ?? [])
      .filter((m) => !watchedKeys.has(`MOVIE_${m.id}`));
    const unwatchedSeries = (homeData?.recentSeries ?? [])
      .concat(homeData?.trendingSeries ?? [])
      .filter((s) => !watchedKeys.has(`SERIES_${s.id}`));
    const pool: Array<{ contentType: "MOVIE" | "SERIES"; id: number; tmdbId?: number | null }> = [
      ...unwatchedMovies.map((m) => ({
        contentType: "MOVIE" as const,
        id: m.id,
        tmdbId: m.tmdbId,
      })),
      ...unwatchedSeries.map((s) => ({
        contentType: "SERIES" as const,
        id: s.id,
        tmdbId: s.tmdbId,
      })),
    ];
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    nav.navigate({
      name: "details",
      contentType: pick.contentType,
      contentId: pick.id,
      tmdbId: pick.tmdbId,
    });
  }, [homeData, watchedKeys, nav]);

  // Filtered favorites
  const filteredFavorites = useMemo(() => {
    if (favFilter === "CATEGORY") return [];
    if (favFilter === "ALL") return favorites;
    return favorites.filter((f) => f.contentType === favFilter);
  }, [favorites, favFilter]);

  const filteredFavoriteCategories = useMemo(() => {
    if (favFilter === "ALL" || favFilter === "CATEGORY") return favoriteCategories;
    if (favFilter === "CHANNEL") {
      return favoriteCategories.filter((c) => normalizeFavCatType(c.categoryType) === "LIVE_TV");
    }
    if (favFilter === "MOVIE") {
      return favoriteCategories.filter((c) => normalizeFavCatType(c.categoryType) === "MOVIE");
    }
    if (favFilter === "SERIES") {
      return favoriteCategories.filter((c) => normalizeFavCatType(c.categoryType) === "SERIES");
    }
    return [];
  }, [favoriteCategories, favFilter]);

  useEffect(() => {
    if (selectedTab !== "FAVORITES") return;
    let cancelled = false;
    Promise.all([
      tauriApi.getFavorites().catch(() => [] as Favorite[]),
      tauriApi.getFavoriteCategories().catch(() => [] as FavoriteCategory[]),
    ]).then(([favs, favCats]) => {
      if (cancelled) return;
      setFavorites(favs);
      setFavoriteCategories(favCats);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedTab]);

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        backgroundColor: "var(--surface-0)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <AuroraBackground />

      {!loading &&
        (selectedTab === "HOME" ||
          selectedTab === "MOVIES" ||
          selectedTab === "SERIES") && (
          <HeroAmbientBackdrop
            slide={heroSlides[heroSlideIndex] ?? heroSlides[0] ?? null}
            scrollFade={scrollFade}
          />
        )}

      <div style={{ position: "relative", zIndex: 45 }}>
        <WindowTitleBar />
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          setScrollFade(Math.min(1, e.currentTarget.scrollTop / 320));
        }}
        style={{
          position: "relative",
          zIndex: 10,
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          paddingBottom: 48,
        }}
      >
        <MiniTopBar
          profileName={profile?.name ?? ""}
          selectedTab={selectedTab}
          onTabSelected={(tab) => {
            setHeroSlideIndex(0);
            setSelectedTab(tab);
          }}
          onRandomClick={handleRandomClick}
          nav={nav}
        />

        {loading ? (
          <SkeletonLoader />
        ) : (
          <>
            {/* HERO CAROUSEL for HOME / MOVIES / SERIES */}
            {(selectedTab === "HOME" ||
              selectedTab === "MOVIES" ||
              selectedTab === "SERIES") && (
              <HeroCarousel
                slides={heroSlides}
                tabKey={selectedTab}
                favoriteKeys={favoriteKeys}
                watchedKeys={watchedKeys}
                progressMap={progressMap}
                nav={nav}
                onToggleFavorite={handleToggleFavoriteHero}
                onToggleWatched={handleToggleWatchedHero}
                onRemoveFromContinueWatching={handleRemoveFromContinueWatchingHero}
                onOpenListsDialog={(slide) => setAddToListTarget(slide)}
                onActiveSlideChange={setHeroSlideIndex}
                onOpenSerieAMatchCenter={setSelectedSerieAMatch}
              />
            )}

            {/* TAB: HOME */}
            {selectedTab === "HOME" && (
              <div
                style={{
                  background:
                    "linear-gradient(180deg, rgba(4, 7, 12, 0) 0%, rgba(4, 7, 12, 0.72) 72px, rgba(4, 7, 12, 0.94) 190px, #04070C 320px)",
                  paddingTop: 4,
                }}
              >
                <ContinueWatchingCarousel
                  items={continueWatchingItems}
                  onItemClick={handleContinueClick}
                  onRemoveItem={handleRemoveContinueItem}
                />

                {top10Movies.length > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "home-top10-movies",
                      title: "Top 10 Film",
                      items: top10Movies,
                      isRanked: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                  />
                )}

                {top10Series.length > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "home-top10-series",
                      title: "Top 10 Serie TV",
                      items: top10Series,
                      isRanked: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                  />
                )}

                {(homeData?.genreRows ?? []).map((gRow) => {
                  const mixed: CarouselItemData[] = [];
                  const maxLen = Math.max(gRow.movies.length, gRow.series.length);
                  for (let i = 0; i < maxLen && mixed.length < 20; i++) {
                    if (i < gRow.movies.length) {
                      mixed.push(movieToCard(gRow.movies[i], favoriteKeys, watchedKeys));
                    }
                    if (mixed.length < 20 && i < gRow.series.length) {
                      mixed.push(seriesToCard(gRow.series[i], favoriteKeys, watchedKeys));
                    }
                  }
                  if (mixed.length === 0) return null;
                  return (
                    <TvCarouselRow
                      key={`home-genre-${gRow.genre}`}
                      row={{
                        id: `home-genre-${gRow.genre}`,
                        title: gRow.genre,
                        items: mixed,
                      }}
                      onItemClick={handleCarouselItemClick}
                    />
                  );
                })}
              </div>
            )}

            {/* TAB: MOVIES */}
            {selectedTab === "MOVIES" && (
              <div
                style={{
                  background:
                    "linear-gradient(180deg, rgba(4, 7, 12, 0) 0%, rgba(4, 7, 12, 0.72) 72px, rgba(4, 7, 12, 0.94) 190px, #04070C 320px)",
                  paddingTop: 4,
                }}
              >
                <ContinueWatchingCarousel
                  items={continueWatchingItems.filter((i) => !i.isSeries)}
                  onItemClick={handleContinueClick}
                  onRemoveItem={handleRemoveContinueItem}
                />

                {top10Movies.length > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "top10-movies",
                      title: "Top 10 Film",
                      items: top10Movies,
                      isRanked: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                  />
                )}

                {(homeData?.recentMovies?.length ?? 0) > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "movies-recent",
                      title: "Aggiunti di recente",
                      items: (homeData?.recentMovies ?? []).map((m) =>
                        movieToCard(m, favoriteKeys, watchedKeys)
                      ),
                      showSeeAll: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                    onSeeAllClick={() => nav.navigate({ name: "film" })}
                  />
                )}

                {(homeData?.genreRows ?? [])
                  .filter((g) => g.movies.length > 0)
                  .map((g) => (
                    <TvCarouselRow
                      key={`movies-genre-${g.genre}`}
                      row={{
                        id: `movies-genre-${g.genre}`,
                        title: g.genre,
                        items: g.movies.map((m) =>
                          movieToCard(m, favoriteKeys, watchedKeys)
                        ),
                      }}
                      onItemClick={handleCarouselItemClick}
                    />
                  ))}

                {(homeData?.categoriesMovies?.length ?? 0) > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "movies-categories",
                      title: "Esplora per categoria",
                      items: (homeData?.categoriesMovies ?? []).map(
                        categoryToCard
                      ),
                      showSeeAll: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                    onSeeAllClick={() =>
                      nav.navigate({
                        name: "allCategories",
                        contentType: "movies",
                      })
                    }
                  />
                )}
              </div>
            )}

            {/* TAB: SERIES */}
            {selectedTab === "SERIES" && (
              <div
                style={{
                  background:
                    "linear-gradient(180deg, rgba(4, 7, 12, 0) 0%, rgba(4, 7, 12, 0.72) 72px, rgba(4, 7, 12, 0.94) 190px, #04070C 320px)",
                  paddingTop: 4,
                }}
              >
                <ContinueWatchingCarousel
                  items={continueWatchingItems.filter((i) => i.isSeries)}
                  onItemClick={handleContinueClick}
                  onRemoveItem={handleRemoveContinueItem}
                />

                {top10Series.length > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "top10-series",
                      title: "Top 10 Serie TV",
                      items: top10Series,
                      isRanked: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                  />
                )}

                {(homeData?.recentSeries?.length ?? 0) > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "series-recent",
                      title: "Serie aggiunte di recente",
                      items: (homeData?.recentSeries ?? []).map((s) =>
                        seriesToCard(s, favoriteKeys, watchedKeys)
                      ),
                      showSeeAll: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                    onSeeAllClick={() => nav.navigate({ name: "series" })}
                  />
                )}

                {(homeData?.genreRows ?? [])
                  .filter((g) => g.series.length > 0)
                  .map((g) => (
                    <TvCarouselRow
                      key={`series-genre-${g.genre}`}
                      row={{
                        id: `series-genre-${g.genre}`,
                        title: g.genre,
                        items: g.series.map((s) =>
                          seriesToCard(s, favoriteKeys, watchedKeys)
                        ),
                      }}
                      onItemClick={handleCarouselItemClick}
                    />
                  ))}

                {(homeData?.categoriesSeries?.length ?? 0) > 0 && (
                  <TvCarouselRow
                    row={{
                      id: "series-categories",
                      title: "Esplora per categoria",
                      items: (homeData?.categoriesSeries ?? []).map(
                        categoryToCard
                      ),
                      showSeeAll: true,
                    }}
                    onItemClick={handleCarouselItemClick}
                    onSeeAllClick={() =>
                      nav.navigate({
                        name: "allCategories",
                        contentType: "series",
                      })
                    }
                  />
                )}
              </div>
            )}

            {/* TAB: FAVORITES */}
            {selectedTab === "FAVORITES" && (
              <div style={{ padding: "20px 44px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 16,
                    marginBottom: 24,
                  }}
                >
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
                      Preferiti
                    </h1>
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--text-secondary)",
                      }}
                    >
                      {filteredFavorites.length + filteredFavoriteCategories.length} elementi salvati
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {(
                      [
                        { id: "ALL", label: "Tutti" },
                        { id: "MOVIE", label: "Film" },
                        { id: "SERIES", label: "Serie TV" },
                        { id: "CHANNEL", label: "Canali" },
                        { id: "CATEGORY", label: "Categorie" },
                      ] as const
                    ).map((f) => {
                      const active = favFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFavFilter(f.id)}
                          style={{
                            padding: "8px 16px",
                            borderRadius: 9999,
                            border: active
                              ? "1px solid var(--accent-light)"
                              : "1px solid var(--surface-border)",
                            background: active
                              ? "rgba(var(--accent-rgb), 0.28)"
                              : "var(--glass-fill)",
                            color: active
                              ? "var(--text-primary)"
                              : "var(--text-secondary)",
                            fontFamily: "var(--font-body)",
                            fontSize: 13,
                            fontWeight: active ? 700 : 500,
                            cursor: "pointer",
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredFavorites.length === 0 && filteredFavoriteCategories.length === 0 ? (
                  <GlassSurface
                    style={{
                      padding: 40,
                      borderRadius: 18,
                      textAlign: "center",
                      color: "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                    }}
                  >
                    Nessun preferito in questa sezione.
                  </GlassSurface>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
                    {filteredFavoriteCategories.length > 0 && (
                      <div>
                        <h2
                          style={{
                            margin: "0 0 14px",
                            fontFamily: "var(--font-display)",
                            fontSize: 18,
                            fontWeight: 700,
                            color: "var(--text-primary)",
                          }}
                        >
                          Categorie preferite
                        </h2>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns:
                              "repeat(auto-fill, minmax(230px, 1fr))",
                            gap: 14,
                          }}
                        >
                          {filteredFavoriteCategories.map((fc) => {
                            const normType = normalizeFavCatType(fc.categoryType);
                            const typeLabel =
                              normType === "LIVE_TV"
                                ? "Live TV"
                                : normType === "MOVIE"
                                  ? "Film"
                                  : "Serie TV";
                            return (
                              <div key={fc.id} style={{ position: "relative" }}>
                                <button
                                  type="button"
                                  className="glass-card tv-focus-pill"
                                  onClick={() => {
                                    if (normType === "LIVE_TV") {
                                      nav.navigate({
                                        name: "live",
                                        initialCategory: fc.categoryName,
                                      });
                                    } else {
                                      nav.navigate({
                                        name: "category",
                                        categoryType:
                                          normType === "MOVIE"
                                            ? "movie"
                                            : "series",
                                        categoryName: fc.categoryName,
                                        title: fc.categoryName,
                                      });
                                    }
                                  }}
                                  style={{
                                    width: "100%",
                                    padding: "16px 42px 16px 16px",
                                    borderRadius: 14,
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 12,
                                    textAlign: "left",
                                  }}
                                >
                                  <div
                                    style={{
                                      width: 38,
                                      height: 38,
                                      borderRadius: 10,
                                      background: "rgba(var(--accent-rgb), 0.18)",
                                      border: "1px solid rgba(var(--accent-rgb), 0.35)",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      color: "var(--accent)",
                                      flexShrink: 0,
                                    }}
                                  >
                                    {normType === "LIVE_TV" ? (
                                      <Tv size={18} />
                                    ) : (
                                      <Film size={18} />
                                    )}
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "var(--text-primary)",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      {fc.categoryName}
                                    </div>
                                    <div
                                      style={{
                                        fontSize: 11.5,
                                        color: "var(--text-secondary)",
                                        marginTop: 2,
                                      }}
                                    >
                                      {typeLabel}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  title="Rimuovi categoria dai preferiti"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    await tauriApi.toggleCategoryFavorite(
                                      fc.categoryType,
                                      fc.categoryName
                                    );
                                    const nextCats = await tauriApi
                                      .getFavoriteCategories()
                                      .catch(() => []);
                                    setFavoriteCategories(nextCats);
                                  }}
                                  style={{
                                    position: "absolute",
                                    top: "50%",
                                    right: 10,
                                    transform: "translateY(-50%)",
                                    width: 28,
                                    height: 28,
                                    borderRadius: "50%",
                                    border: "none",
                                    background: "rgba(4, 7, 12, 0.72)",
                                    color: "var(--accent)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    cursor: "pointer",
                                    zIndex: 5,
                                  }}
                                >
                                  <Heart size={14} fill="var(--accent)" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {filteredFavorites.length > 0 && (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill, minmax(145px, 1fr))",
                          gap: 18,
                        }}
                      >
                    {filteredFavorites.map((fav) => (
                      <div key={fav.id} style={{ position: "relative" }}>
                        <TvContentCard
                          fillWidth
                          item={{
                            id: fav.contentId,
                            title: fav.title,
                            contentType: fav.contentType,
                            posterUrl: fav.posterUrl,
                            isFavorite: true,
                          }}
                          onClick={async () => {
                            if (
                              fav.contentType === "MOVIE" ||
                              fav.contentType === "SERIES"
                            ) {
                              nav.navigate({
                                name: "details",
                                contentType: fav.contentType,
                                contentId: fav.contentId,
                              });
                            } else {
                              let match = homeData?.favoriteChannels.find(
                                (c) => c.id === fav.contentId
                              );
                              if (!match && fav.category) {
                                const catList = await tauriApi
                                  .getChannels(undefined, fav.category, undefined, 0)
                                  .catch(() => []);
                                match = catList.find((c) => c.id === fav.contentId);
                              }
                              if (!match) {
                                const res = await tauriApi
                                  .searchGlobal(fav.title)
                                  .catch(() => null);
                                match = res?.channels.find((c) => c.id === fav.contentId);
                              }
                              if (match) {
                                nav.navigate({
                                  name: "player",
                                  contentType: "CHANNEL",
                                  contentId: match.id,
                                  streamUrl: match.streamUrl,
                                  title: match.name,
                                  logoUrl: match.logoUrl,
                                  category: match.category ?? null,
                                });
                              } else {
                                nav.navigate({ name: "live" });
                              }
                            }
                          }}
                        />
                        <button
                          type="button"
                          title="Rimuovi dai preferiti"
                          onClick={async () => {
                            await tauriApi.toggleFavorite(
                              fav.contentType,
                              fav.contentId,
                              fav.title,
                              fav.posterUrl,
                              fav.category
                            );
                            const nextFavs = await tauriApi.getFavorites();
                            setFavorites(nextFavs);
                          }}
                          style={{
                            position: "absolute",
                            top: 8,
                            left: 8,
                            width: 28,
                            height: 28,
                            borderRadius: "50%",
                            border: "none",
                            background: "rgba(4, 7, 12, 0.78)",
                            color: "#E8112D",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                        >
                          <Heart size={14} fill="#E8112D" />
                        </button>
                      </div>
                    ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB: LISTS */}
            {selectedTab === "LISTS" && (
              <div style={{ padding: "20px 44px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                    marginBottom: 24,
                  }}
                >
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
                      Le tue liste
                    </h1>
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--text-secondary)",
                      }}
                    >
                      Crea raccolte personalizzate per organizzare film e serie
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingGroup(null);
                      setGroupNameInput("");
                      setGroupDescInput("");
                      setGroupDialogOpen(true);
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "10px 18px",
                      borderRadius: 9999,
                      border: "none",
                      background: "var(--accent)",
                      color: "#FFFFFF",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Plus size={16} />
                    <span>Nuova lista</span>
                  </button>
                </div>

                {groups.length === 0 ? (
                  <GlassSurface
                    style={{
                      padding: 40,
                      borderRadius: 18,
                      textAlign: "center",
                      color: "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                    }}
                  >
                    Non hai ancora creato nessuna lista. Clicca su "Nuova lista" per iniziare.
                  </GlassSurface>
                ) : (
                  <>
                    {/* Group Pills */}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 10,
                        marginBottom: 24,
                      }}
                    >
                      {groups.map((g) => {
                        const active = selectedGroupId === g.id;
                        return (
                          <div
                            key={g.id}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: "4px 6px 4px 14px",
                              borderRadius: 9999,
                              border: active
                                ? "1px solid var(--accent-light)"
                                : "1px solid var(--surface-border)",
                              background: active
                                ? "rgba(var(--accent-rgb), 0.28)"
                                : "var(--glass-fill)",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedGroupId(g.id)}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: "var(--text-primary)",
                                fontFamily: "var(--font-body)",
                                fontSize: 13,
                                fontWeight: active ? 700 : 500,
                                cursor: "pointer",
                                padding: "4px 4px",
                              }}
                            >
                              {g.name}
                            </button>
                            <button
                              type="button"
                              title="Rinomina"
                              onClick={() => {
                                setEditingGroup(g);
                                setGroupNameInput(g.name);
                                setGroupDescInput(g.description ?? "");
                                setGroupDialogOpen(true);
                              }}
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: "50%",
                                border: "none",
                                background: "transparent",
                                color: "var(--text-secondary)",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              title="Elimina lista"
                              onClick={() => handleDeleteGroup(g.id)}
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: "50%",
                                border: "none",
                                background: "transparent",
                                color: "var(--error)",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Items in selected group */}
                    {groupItems.length === 0 ? (
                      <GlassSurface
                        style={{
                          padding: 36,
                          borderRadius: 16,
                          textAlign: "center",
                          color: "var(--text-secondary)",
                          fontFamily: "var(--font-body)",
                        }}
                      >
                        Lista vuota — aggiungi film o serie dalla loro scheda o dal banner in Home.
                      </GlassSurface>
                    ) : (
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fill, minmax(145px, 1fr))",
                          gap: 18,
                        }}
                      >
                        {groupItems.map((gi) => (
                          <div key={gi.id} style={{ position: "relative" }}>
                            <TvContentCard
                              fillWidth
                              item={{
                                id: gi.contentId,
                                title: gi.title,
                                contentType: gi.contentType,
                                posterUrl: gi.posterUrl,
                                isWatched: gi.isWatched,
                              }}
                              onClick={() => {
                                if (
                                  gi.contentType === "MOVIE" ||
                                  gi.contentType === "SERIES"
                                ) {
                                  nav.navigate({
                                    name: "details",
                                    contentType: gi.contentType,
                                    contentId: gi.contentId,
                                  });
                                }
                              }}
                            />
                            <button
                              type="button"
                              title="Rimuovi dalla lista"
                              onClick={async () => {
                                await tauriApi.removeFromCustomGroup(
                                  gi.groupId,
                                  gi.contentType,
                                  gi.contentId
                                );
                                const items = await tauriApi.getGroupItems(
                                  gi.groupId
                                );
                                setGroupItems(items);
                              }}
                              style={{
                                position: "absolute",
                                top: 8,
                                left: 8,
                                width: 28,
                                height: 28,
                                borderRadius: "50%",
                                border: "none",
                                background: "rgba(4, 7, 12, 0.78)",
                                color: "var(--error)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                cursor: "pointer",
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB: HISTORY */}
            {selectedTab === "HISTORY" && (
              <div style={{ padding: "20px 44px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                    marginBottom: 24,
                  }}
                >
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
                      Cronologia
                    </h1>
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--text-secondary)",
                      }}
                    >
                      {history.length} contenuti guardati di recente
                    </p>
                  </div>

                  {history.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <button
                        type="button"
                        onClick={() => nav.navigate({ name: "history" })}
                        className="tv-focus-pill"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "9px 16px",
                          borderRadius: 9999,
                          border: "1px solid var(--surface-border-strong)",
                          background: "var(--glass-fill)",
                          color: "var(--text-primary)",
                          fontFamily: "var(--font-body)",
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Gestisci cronologia
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await tauriApi.clearHistory();
                          setHistory([]);
                        }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "9px 16px",
                          borderRadius: 9999,
                          border: "1px solid rgba(255, 107, 94, 0.45)",
                          background: "rgba(255, 107, 94, 0.14)",
                          color: "var(--error)",
                          fontFamily: "var(--font-body)",
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={14} />
                        <span>Cancella tutto</span>
                      </button>
                    </div>
                  )}
                </div>

                {history.length === 0 ? (
                  <GlassSurface
                    style={{
                      padding: 40,
                      borderRadius: 18,
                      textAlign: "center",
                      color: "var(--text-secondary)",
                      fontFamily: "var(--font-body)",
                    }}
                  >
                    La tua cronologia di visione e vuota.
                  </GlassSurface>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    {history.map((wp) => {
                      const isMovie = wp.contentType === "MOVIE";
                      const movie = isMovie
                        ? movieMap.get(wp.contentId)
                        : undefined;
                      const series = !isMovie
                        ? seriesMap.get(wp.seriesId ?? wp.contentId)
                        : undefined;
                      const title = movie
                        ? movie.tmdbTitle || movie.cleanName || movie.name
                        : series
                          ? series.tmdbName || series.name
                          : `Contenuto #${wp.contentId}`;
                      const poster = movie
                        ? tmdbPoster(movie.tmdbPosterPath) || movie.logoUrl
                        : series
                          ? tmdbPoster(series.tmdbPosterPath) || series.logoUrl
                          : null;
                      const pct =
                        wp.duration > 0
                          ? Math.min(
                              100,
                              Math.round((wp.position / wp.duration) * 100)
                            )
                          : wp.isCompleted
                            ? 100
                            : 0;

                      return (
                        <GlassSurface
                          key={wp.id}
                          style={{
                            padding: "12px 16px",
                            borderRadius: 14,
                            display: "flex",
                            alignItems: "center",
                            gap: 16,
                            background: "rgba(12, 26, 40, 0.65)",
                          }}
                        >
                          <div
                            onClick={() => {
                              if (isMovie) {
                                nav.navigate({
                                  name: "details",
                                  contentType: "MOVIE",
                                  contentId: wp.contentId,
                                });
                              } else {
                                nav.navigate({
                                  name: "details",
                                  contentType: "SERIES",
                                  contentId: wp.seriesId ?? wp.contentId,
                                });
                              }
                            }}
                            style={{
                              width: 48,
                              height: 68,
                              borderRadius: 8,
                              overflow: "hidden",
                              background: "var(--surface-2)",
                              flexShrink: 0,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {poster ? (
                              <img
                                src={poster}
                                alt={title}
                                draggable={false}
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                }}
                              />
                            ) : (
                              <Film size={20} color="var(--text-tertiary)" />
                            )}
                          </div>

                          <div
                            onClick={() => {
                              nav.navigate({
                                name: "details",
                                contentType: isMovie ? "MOVIE" : "SERIES",
                                contentId: isMovie
                                  ? wp.contentId
                                  : wp.seriesId ?? wp.contentId,
                              });
                            }}
                            style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                          >
                            <div
                              style={{
                                fontFamily: "var(--font-display)",
                                fontSize: 15,
                                fontWeight: 600,
                                color: "var(--text-primary)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {title}
                            </div>
                            <div
                              style={{
                                marginTop: 4,
                                fontFamily: "var(--font-body)",
                                fontSize: 12,
                                color: "var(--text-secondary)",
                              }}
                            >
                              {isMovie ? "Film" : "Serie TV"}
                              {wp.season != null && wp.episode != null
                                ? ` • S${wp.season} E${wp.episode}`
                                : ""}
                              {" • "}
                              {wp.isCompleted ? "Completato" : `${pct}%`}
                            </div>

                            <div
                              style={{
                                marginTop: 8,
                                width: "100%",
                                maxWidth: 320,
                                height: 4,
                                borderRadius: 9999,
                                background: "rgba(255, 255, 255, 0.10)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: "100%",
                                  background: wp.isCompleted
                                    ? "var(--success)"
                                    : "var(--accent)",
                                }}
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            title="Rimuovi dalla cronologia"
                            onClick={async () => {
                              await tauriApi.deleteHistoryItems([wp.id]);
                              setHistory((prev) =>
                                prev.filter((item) => item.id !== wp.id)
                              );
                            }}
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: "50%",
                              border: "none",
                              background: "rgba(255, 255, 255, 0.06)",
                              color: "var(--text-secondary)",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </GlassSurface>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create / Rename CustomGroup Dialog */}
      <GlassDialog
        open={groupDialogOpen}
        onDismissRequest={() => setGroupDialogOpen(false)}
        maxWidth={420}
      >
        <form onSubmit={handleSaveGroup}>
          <h2
            style={{
              margin: "0 0 16px",
              fontFamily: "var(--font-display)",
              fontSize: 20,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            {editingGroup ? "Rinomina lista" : "Nuova lista"}
          </h2>

          <label
            style={{
              display: "block",
              marginBottom: 6,
              fontFamily: "var(--font-body)",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            Nome lista
          </label>
          <input
            type="text"
            value={groupNameInput}
            onChange={(e) => setGroupNameInput(e.target.value)}
            placeholder="Es. Da vedere nel weekend"
            autoFocus
            style={{
              width: "100%",
              padding: "11px 14px",
              borderRadius: 10,
              border: "1px solid var(--surface-border-strong)",
              background: "rgba(4, 7, 12, 0.65)",
              color: "var(--text-primary)",
              fontFamily: "var(--font-body)",
              fontSize: 14,
              outline: "none",
              boxSizing: "border-box",
            }}
          />

          {!editingGroup && (
            <div style={{ marginTop: 14 }}>
              <label
                style={{
                  display: "block",
                  marginBottom: 6,
                  fontFamily: "var(--font-body)",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                }}
              >
                Descrizione (opzionale)
              </label>
              <input
                type="text"
                value={groupDescInput}
                onChange={(e) => setGroupDescInput(e.target.value)}
                placeholder="Note sulla raccolta"
                style={{
                  width: "100%",
                  padding: "11px 14px",
                  borderRadius: 10,
                  border: "1px solid var(--surface-border-strong)",
                  background: "rgba(4, 7, 12, 0.65)",
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-body)",
                  fontSize: 14,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>
          )}

          <div
            style={{
              marginTop: 22,
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={() => setGroupDialogOpen(false)}
              style={{
                padding: "9px 16px",
                borderRadius: 9999,
                border: "1px solid var(--surface-border)",
                background: "transparent",
                color: "var(--text-secondary)",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Annulla
            </button>
            <button
              type="submit"
              style={{
                padding: "9px 20px",
                borderRadius: 9999,
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Salva
            </button>
          </div>
        </form>
      </GlassDialog>

      {/* Add-to-List Dialog from Hero */}
      <GlassDialog
        open={addToListTarget !== null}
        onDismissRequest={() => setAddToListTarget(null)}
        maxWidth={400}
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
          Aggiungi a una lista
        </h2>
        {groups.length === 0 ? (
          <div
            style={{
              fontFamily: "var(--font-body)",
              fontSize: 13,
              color: "var(--text-secondary)",
              marginBottom: 16,
            }}
          >
            Nessuna lista presente. Creane una dalla scheda Liste.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => handleAddHeroToGroup(g.id)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "11px 14px",
                  borderRadius: 12,
                  border: "1px solid var(--surface-border)",
                  background: "rgba(255, 255, 255, 0.05)",
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-body)",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Bookmark size={15} color="var(--accent-light)" />
                  <span>{g.name}</span>
                </span>
                <Check size={15} color="var(--text-tertiary)" />
              </button>
            ))}
          </div>
        )}
        <div
          style={{
            marginTop: 18,
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            onClick={() => setAddToListTarget(null)}
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              border: "1px solid var(--surface-border)",
              background: "transparent",
              color: "var(--text-secondary)",
              fontFamily: "var(--font-body)",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Chiudi
          </button>
        </div>
      </GlassDialog>

      {selectedSerieAMatch && (
        <SerieAMatchCenterDialog
          match={selectedSerieAMatch}
          nav={nav}
          onClose={() => setSelectedSerieAMatch(null)}
        />
      )}
    </div>
  );
};

export default MainScreen;
