import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft,
  Bookmark,
  Captions,
  ChevronLeft,
  ChevronRight,
  Clock,
  FastForward,
  Gauge,
  Languages,
  LayoutGrid,
  ListVideo,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Rewind,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { GlassDialog, GlassSurface, WaveForm, WindowTitleBar } from "../../components";
import { updateLastLiveReturnChannel } from "../live/LiveScreen";
import {
  Category,
  Channel,
  ContentType,
  Episode,
  MediaSegment,
  MediaTrack,
  PlayerSnapshot,
  SegmentType,
  SerieAMatch,
  SerieATabellino,
  SubtitleResult,
  tauriApi,
} from "../../api/tauri";
import {
  isSerieALive,
  SerieAMatchHeroBackdrop,
  SerieAMatchLiveBadge,
} from "../home/SerieAMatchHeroBackdrop";
import { NavProps, Route } from "../../navigation/routes";

export type PlayerRouteParams = Extract<Route, { name: "player" }>;

export interface PlayerScreenProps extends NavProps, Partial<Omit<PlayerRouteParams, "name">> {
  route?: PlayerRouteParams;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
const SLEEP_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "10 min", minutes: 10 },
  { label: "30 min", minutes: 30 },
  { label: "45 min", minutes: 45 },
  { label: "1 ora", minutes: 60 },
  { label: "1h 30m", minutes: 90 },
  { label: "2 ore", minutes: 120 },
];

const DEFAULT_SNAPSHOT: PlayerSnapshot = {
  paused: false,
  position_sec: 0,
  duration_sec: 0,
  speed: 1.0,
  volume: 100,
  video_width: 0,
  video_height: 0,
  quality_label: null,
  demuxer_cache_duration: 0,
  buffering: true,
};

function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${m}:${pad(s)}`;
}

function formatDurationMinutes(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatRemainingMinutes(mins: number): string {
  if (mins <= 0) return "Meno di 1 min";
  if (mins < 60) return `${mins} min rimasti`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m rimasti` : `${h}h rimaste`;
}

function deriveQualityBadge(snapshot: PlayerSnapshot): string | null {
  if (snapshot.quality_label) return snapshot.quality_label;
  const h = snapshot.video_height;
  if (h >= 2100) return "4K";
  if (h >= 1400) return "1440p";
  if (h >= 1000) return "1080p";
  if (h >= 700) return "720p";
  if (h > 0) return `${h}p`;
  return null;
}

export const PlayerScreen: React.FC<PlayerScreenProps> = (props) => {
  const { navigate, replace, goBack, route } = props;

  const initialContentType: ContentType =
    route?.contentType ?? props.contentType ?? "MOVIE";
  const initialContentId = route?.contentId ?? props.contentId ?? 0;
  const initialStreamUrl = route?.streamUrl ?? props.streamUrl ?? "";
  const initialTitle = route?.title ?? props.title ?? "WaveStream";
  const initialSubtitle = route?.subtitle ?? props.subtitle ?? null;
  const initialSeriesId = route?.seriesId ?? props.seriesId ?? null;
  const initialSeason = route?.season ?? props.season ?? null;
  const initialEpisode = route?.episode ?? props.episode ?? null;
  const initialLogoUrl = route?.logoUrl ?? props.logoUrl ?? null;
  const initialYear = route?.year ?? props.year ?? null;
  const initialDurationMinutes = route?.durationMinutes ?? props.durationMinutes ?? null;
  const initialGenres = route?.genres ?? props.genres ?? null;
  const initialPlot = route?.plot ?? props.plot ?? null;
  const initialImdbId = route?.imdbId ?? props.imdbId ?? null;
  const initialTmdbId = route?.tmdbId ?? props.tmdbId ?? null;
  const initialCategory = route?.category ?? props.category ?? null;
  const initialSerieAMatch = route?.serieAMatch ?? props.serieAMatch ?? null;

  // Active stream state (allows in-place live zapping)
  const [activeMedia, setActiveMedia] = useState({
    contentType: initialContentType,
    contentId: initialContentId,
    streamUrl: initialStreamUrl,
    title: initialTitle,
    subtitle: initialSubtitle,
    seriesId: initialSeriesId,
    season: initialSeason,
    episode: initialEpisode,
    logoUrl: initialLogoUrl,
    year: initialYear,
    durationMinutes: initialDurationMinutes,
    genres: initialGenres,
    plot: initialPlot,
    imdbId: initialImdbId,
    tmdbId: initialTmdbId,
    category: initialCategory,
  });

  useEffect(() => {
    setActiveMedia({
      contentType: initialContentType,
      contentId: initialContentId,
      streamUrl: initialStreamUrl,
      title: initialTitle,
      subtitle: initialSubtitle,
      seriesId: initialSeriesId,
      season: initialSeason,
      episode: initialEpisode,
      logoUrl: initialLogoUrl,
      year: initialYear,
      durationMinutes: initialDurationMinutes,
      genres: initialGenres,
      plot: initialPlot,
      imdbId: initialImdbId,
      tmdbId: initialTmdbId,
      category: initialCategory,
    });
  }, [initialStreamUrl, initialContentId, initialContentType]);

  const isLive = activeMedia.contentType === "CHANNEL";

  const [snapshot, setSnapshot] = useState<PlayerSnapshot>(DEFAULT_SNAPSHOT);
  const [tracks, setTracks] = useState<MediaTrack[]>([]);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Panels & Menus
  const [openMenu, setOpenMenu] = useState<
    null | "speed" | "audio" | "subtitles" | "sleep" | "markers"
  >(null);
  const [showLiveMiniPanel, setShowLiveMiniPanel] = useState<boolean>(false);
  const [liveChannels, setLiveChannels] = useState<Channel[]>([]);
  const [zapChannels, setZapChannels] = useState<Channel[]>([]);
  const [liveChannelsLoading, setLiveChannelsLoading] = useState<boolean>(false);
  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [miniCategory, setMiniCategory] = useState<string | null>(initialCategory);
  const [miniCategoryView, setMiniCategoryView] = useState<"CHANNELS" | "CATEGORIES">("CHANNELS");
  const [liveSearch, setLiveSearch] = useState<string>("");
  const [liveMatch, setLiveMatch] = useState<SerieAMatch | null>(initialSerieAMatch);
  const [matchChannels, setMatchChannels] = useState<Channel[]>([]);
  const [matchChannelsLoading, setMatchChannelsLoading] = useState<boolean>(false);
  const [matchTabellino, setMatchTabellino] = useState<SerieATabellino | null>(null);
  const [miniPanelTab, setMiniPanelTab] = useState<"MATCH" | "ALL">(
    initialSerieAMatch ? "MATCH" : "ALL"
  );

  // Sleep timer
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);

  // Subtitles OpenSubtitles dialog
  const [osDialogOpen, setOsDialogOpen] = useState<boolean>(false);
  const [osQuery, setOsQuery] = useState<string>(activeMedia.title);
  const [osLangs, setOsLangs] = useState<string>("it,en");
  const [osResults, setOsResults] = useState<SubtitleResult[]>([]);
  const [osSearching, setOsSearching] = useState<boolean>(false);
  const [osDownloadingId, setOsDownloadingId] = useState<number | null>(null);

  // Series episodes & segments
  const [seriesEpisodes, setSeriesEpisodes] = useState<Episode[]>([]);
  const [segments, setSegments] = useState<MediaSegment[]>([]);
  const [introDismissed, setIntroDismissed] = useState<boolean>(false);
  const [introCountdown, setIntroCountdown] = useState<number | null>(null);
  const [nextEpCountdown, setNextEpCountdown] = useState<number | null>(null);
  const [nextEpDismissed, setNextEpDismissed] = useState<boolean>(false);
  const [autoplayChainCount, setAutoplayChainCount] = useState<number>(0);
  const [stillWatchingOpen, setStillWatchingOpen] = useState<boolean>(false);

  // Seekbar interaction
  const [isDraggingSeek, setIsDraggingSeek] = useState<boolean>(false);
  const [dragSeekSec, setDragSeekSec] = useState<number | null>(null);
  const [hoverSeekSec, setHoverSeekSec] = useState<number | null>(null);
  const [hoverSeekPct, setHoverSeekPct] = useState<number>(0);

  // User preferences
  const [prefs, setPrefs] = useState<Awaited<ReturnType<typeof tauriApi.getPrefs>> | null>(
    null
  );

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const prevVolumeRef = useRef<number>(100);
  const lastSavedProgressRef = useRef<number>(0);
  const latestSnapshotRef = useRef<PlayerSnapshot>(DEFAULT_SNAPSHOT);
  const latestMediaRef = useRef(activeMedia);
  const prevPausedRef = useRef<boolean>(false);

  useEffect(() => {
    latestSnapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    latestMediaRef.current = activeMedia;
  }, [activeMedia]);

  const flushWatchProgress = useCallback(() => {
    const media = latestMediaRef.current;
    const snap = latestSnapshotRef.current;
    if (media.contentType === "CHANNEL" || media.contentId <= 0) return;
    if (snap.duration_sec <= 0 || snap.position_sec <= 0) return;
    tauriApi
      .saveWatchProgress(
        media.contentType,
        media.contentId,
        Math.floor(snap.position_sec * 1000),
        Math.floor(snap.duration_sec * 1000),
        media.seriesId,
        media.season,
        media.episode
      )
      .catch(() => {});
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2500);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Clock HH:mm
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
      );
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Load player & subtitle preferences on mount
  useEffect(() => {
    tauriApi
      .getPrefs()
      .then((p) => {
        setPrefs(p);
        if (p.defaultSubtitleLanguage) {
          const lang = p.defaultSubtitleLanguage.toLowerCase();
          setOsLangs(lang === "en" ? "en" : `${lang},en`);
        }
      })
      .catch(() => {});
  }, []);

  // Sync fullscreen state
  useEffect(() => {
    getCurrentWindow()
      .isFullscreen()
      .then(setIsFullscreen)
      .catch(() => {});
  }, []);

  // Open player & load metadata on activeMedia change
  useEffect(() => {
    if (!activeMedia.streamUrl) return;
    let cancelled = false;
    setIntroDismissed(false);
    setNextEpDismissed(false);
    setNextEpCountdown(null);

    const openAsync = async () => {
      let startPos = 0;
      if (isLive && activeMedia.contentId > 0) {
        tauriApi
          .saveWatchProgress("CHANNEL", activeMedia.contentId, 0, 0)
          .catch(() => {});
      } else if (!isLive && activeMedia.contentId > 0) {
        try {
          const wp = await tauriApi.getWatchProgress(
            activeMedia.contentType,
            activeMedia.contentId
          );
          if (wp && !wp.isCompleted && wp.position > 5000) {
            startPos = wp.position / 1000;
          }
        } catch {
          // Ignore
        }
      }

      if (cancelled) return;
      try {
        const snap = await tauriApi.playerOpen({
          url: activeMedia.streamUrl,
          title: activeMedia.title,
          isLive,
          startPositionSec: startPos > 0 ? startPos : undefined,
          layout: showLiveMiniPanel
            ? { mode: "live_mini_panel" }
            : { mode: "fullscreen" },
          contentType: activeMedia.contentType,
          contentId: activeMedia.contentId || undefined,
          seriesId: activeMedia.seriesId ?? undefined,
          seasonNumber: activeMedia.season ?? undefined,
          episodeNumber: activeMedia.episode ?? undefined,
        });
        if (!cancelled) setSnapshot(snap);
      } catch (err) {
        console.error("playerOpen error:", err);
        showToast("Errore apertura stream");
      }

      if (rootRef.current) {
        const rect = rootRef.current.getBoundingClientRect();
        tauriApi
          .playerSetBounds({
            width: Math.max(1, Math.round(rect.width)),
            height: Math.max(1, Math.round(rect.height)),
            layout: showLiveMiniPanel
              ? { mode: "live_mini_panel" }
              : { mode: "fullscreen" },
            visible: true,
          })
          .catch(() => {});
      }

      if (!isLive && activeMedia.contentId > 0) {
        tauriApi
          .getMediaSegments({
            contentType: activeMedia.contentType,
            contentId: activeMedia.contentId,
            imdbId: activeMedia.imdbId ?? undefined,
            seasonNumber: activeMedia.season ?? undefined,
            episodeNumber: activeMedia.episode ?? undefined,
          })
          .then((segs) => {
            if (!cancelled) setSegments(segs);
          })
          .catch(() => {});
      } else {
        setSegments([]);
      }
    };

    openAsync();
    return () => {
      cancelled = true;
    };
  }, [activeMedia.streamUrl, activeMedia.contentId, activeMedia.contentType]);

  // Save progress & close player on unmount
  useEffect(() => {
    return () => {
      flushWatchProgress();
      tauriApi.playerClose().catch(() => {});
    };
  }, [flushWatchProgress]);

  // Load series episodes when playing an episode
  useEffect(() => {
    if (!activeMedia.seriesId) {
      setSeriesEpisodes([]);
      return;
    }
    let cancelled = false;
    tauriApi
      .getSeriesEpisodes(activeMedia.seriesId)
      .then((eps) => {
        if (!cancelled) {
          const sorted = [...eps].sort(
            (a, b) =>
              a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber
          );
          setSeriesEpisodes(sorted);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeMedia.seriesId]);

  // Load Live TV categories when LiveMiniPanel is opened
  useEffect(() => {
    if (!showLiveMiniPanel) return;
    if (!miniCategory && activeMedia.category) {
      setMiniCategory(activeMedia.category);
    }
    if (liveCategories.length > 0) return;
    let active = true;
    tauriApi
      .getCategories("LIVE_TV")
      .then((cats) => {
        if (!active) return;
        const visible = cats.filter((c) => !c.isHidden);
        setLiveCategories(visible);
        setMiniCategory((cur) => {
          if (cur) return cur;
          if (activeMedia.category && visible.some((c) => c.name === activeMedia.category)) {
            return activeMedia.category;
          }
          return visible[0]?.name ?? null;
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showLiveMiniPanel, liveCategories.length, activeMedia.category, miniCategory]);

  // Load channels of the active miniCategory
  useEffect(() => {
    if (
      !showLiveMiniPanel ||
      miniCategoryView !== "CHANNELS" ||
      (liveMatch && miniPanelTab === "MATCH")
    ) {
      return;
    }
    let active = true;
    setLiveChannelsLoading(true);
    tauriApi
      .getChannels(undefined, miniCategory ?? undefined, 500, 0)
      .then((chs) => {
        if (active) setLiveChannels(chs.filter((c) => !c.isHidden));
      })
      .catch(() => {
        if (active) setLiveChannels([]);
      })
      .finally(() => {
        if (active) setLiveChannelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showLiveMiniPanel, miniCategory, miniCategoryView, liveMatch, miniPanelTab]);

  // Sync liveMatch & miniCategory when route changes
  useEffect(() => {
    setLiveMatch(initialSerieAMatch);
    setMiniCategory(initialCategory);
    setMiniCategoryView("CHANNELS");
    setMatchChannels([]);
    setMatchTabellino(null);
    setMiniPanelTab(initialSerieAMatch ? "MATCH" : "ALL");
  }, [initialSerieAMatch?.id, initialCategory]);

  // Preload zapping channel list on mount when playing Live TV
  useEffect(() => {
    if (!isLive) {
      setZapChannels([]);
      return;
    }
    let active = true;
    if (liveMatch) {
      if (matchChannels.length === 0) {
        const homeShort =
          liveMatch.home_team?.short_name || liveMatch.home_team?.name || "Casa";
        const awayShort =
          liveMatch.away_team?.short_name || liveMatch.away_team?.name || "Ospite";
        tauriApi
          .getSerieAMatchChannels({
            homeName: liveMatch.home_team?.name || homeShort,
            homeShortName: homeShort,
            awayName: liveMatch.away_team?.name || awayShort,
            awayShortName: awayShort,
          })
          .then((list) => {
            if (active && list.length > 0) setMatchChannels(list);
          })
          .catch(() => {});
      }
      return () => {
        active = false;
      };
    }

    tauriApi
      .getChannels(undefined, activeMedia.category ?? undefined, 500, 0)
      .then((chs) => {
        if (active) setZapChannels(chs.filter((c) => !c.isHidden));
      })
      .catch(() => {
        if (active) setZapChannels([]);
      });
    return () => {
      active = false;
    };
  }, [isLive, activeMedia.category, liveMatch?.id]);

  // In-place Live Zapping
  const handleZapChannel = useCallback((ch: Channel) => {
    updateLastLiveReturnChannel(ch.id, ch.category);
    setActiveMedia((prev) => ({
      ...prev,
      contentType: "CHANNEL",
      contentId: ch.id,
      streamUrl: ch.streamUrl,
      title: ch.name,
      subtitle: ch.category,
      logoUrl: ch.logoUrl,
      category: ch.category ?? prev.category,
    }));
  }, []);

  const activeZapList = useMemo(
    () => (liveMatch && matchChannels.length > 0 ? matchChannels : zapChannels),
    [liveMatch, matchChannels, zapChannels]
  );

  const activeZapIndex = useMemo(
    () => activeZapList.findIndex((c) => c.id === activeMedia.contentId),
    [activeZapList, activeMedia.contentId]
  );

  const prevChannel =
    activeZapList.length > 1 && activeZapIndex >= 0
      ? activeZapList[(activeZapIndex - 1 + activeZapList.length) % activeZapList.length]
      : null;

  const nextChannel =
    activeZapList.length > 1 && activeZapIndex >= 0
      ? activeZapList[(activeZapIndex + 1) % activeZapList.length]
      : null;

  // Load Match Center channels when LiveMiniPanel opens with an active Serie A match
  useEffect(() => {
    if (!showLiveMiniPanel || !liveMatch || matchChannels.length > 0) return;
    let active = true;
    const homeShort =
      liveMatch.home_team?.short_name || liveMatch.home_team?.name || "Casa";
    const awayShort =
      liveMatch.away_team?.short_name || liveMatch.away_team?.name || "Ospite";
    setMatchChannelsLoading(true);
    tauriApi
      .getSerieAMatchChannels({
        homeName: liveMatch.home_team?.name || homeShort,
        homeShortName: homeShort,
        awayName: liveMatch.away_team?.name || awayShort,
        awayShortName: awayShort,
      })
      .then((list) => {
        if (active) setMatchChannels(list);
      })
      .catch(() => {
        if (active) setMatchChannels([]);
      })
      .finally(() => {
        if (active) setMatchChannelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showLiveMiniPanel, liveMatch?.id, matchChannels.length]);

  // Poll real-time score & scorers every 30s while LiveMiniPanel is open with a match
  useEffect(() => {
    if (!showLiveMiniPanel || !liveMatch) return;
    let active = true;
    const homeShort =
      liveMatch.home_team?.short_name || liveMatch.home_team?.name || "Casa";
    const awayShort =
      liveMatch.away_team?.short_name || liveMatch.away_team?.name || "Ospite";

    const refreshMatchData = () => {
      tauriApi
        .getSerieAMatches()
        .then((matches) => {
          if (!active) return;
          const updated = matches.find((m) => m.id === liveMatch.id);
          if (updated) setLiveMatch(updated);
        })
        .catch(() => {});
      tauriApi
        .getSerieATabellino({
          homeShortName: homeShort,
          awayShortName: awayShort,
          utcDateMillis: liveMatch.utc_date_millis,
        })
        .then((res) => {
          if (active && res) setMatchTabellino(res);
        })
        .catch(() => {});
    };

    refreshMatchData();
    const timer = window.setInterval(refreshMatchData, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [showLiveMiniPanel, liveMatch?.id]);

  // Sync playerSetBounds with ResizeObserver & LiveMiniPanel state
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const syncBounds = () => {
      const rect = el.getBoundingClientRect();
      tauriApi
        .playerSetBounds({
          width: Math.max(1, Math.round(rect.width)),
          height: Math.max(1, Math.round(rect.height)),
          layout: showLiveMiniPanel
            ? { mode: "live_mini_panel" }
            : { mode: "fullscreen" },
          visible: true,
        })
        .catch(() => {});
    };

    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    observer.observe(el);
    return () => observer.disconnect();
  }, [showLiveMiniPanel]);

  // Listen to player-state and sleep-timer-expired events
  useEffect(() => {
    let unlistenPlayer: (() => void) | undefined;
    let unlistenSleep: (() => void) | undefined;

    tauriApi
      .onPlayerState((state) => {
        setSnapshot(state.snapshot);
        setTracks(state.tracks);
        if (state.snapshot.volume > 0) {
          prevVolumeRef.current = state.snapshot.volume;
        }
      })
      .then((fn) => {
        unlistenPlayer = fn;
      })
      .catch(() => {});

    tauriApi
      .onSleepTimerExpired(() => {
        setSleepMinutes(0);
        tauriApi.playerCommand("pause").catch(() => {});
        showToast("Sleep timer scaduto: riproduzione in pausa");
      })
      .then((fn) => {
        unlistenSleep = fn;
      })
      .catch(() => {});

    return () => {
      unlistenPlayer?.();
      unlistenSleep?.();
    };
  }, [showToast]);

  // Save watch progress on pause transition
  useEffect(() => {
    if (snapshot.paused && !prevPausedRef.current) {
      flushWatchProgress();
    }
    prevPausedRef.current = snapshot.paused;
  }, [snapshot.paused, flushWatchProgress]);

  // Periodic watch progress save for VOD (every 10s, stored in milliseconds)
  useEffect(() => {
    if (isLive || activeMedia.contentId <= 0) return;
    if (snapshot.duration_sec <= 0 || snapshot.position_sec <= 0) return;
    const now = Date.now();
    if (now - lastSavedProgressRef.current < 10_000) return;
    lastSavedProgressRef.current = now;

    tauriApi
      .saveWatchProgress(
        activeMedia.contentType,
        activeMedia.contentId,
        Math.floor(snapshot.position_sec * 1000),
        Math.floor(snapshot.duration_sec * 1000),
        activeMedia.seriesId,
        activeMedia.season,
        activeMedia.episode
      )
      .catch(() => {});
  }, [
    isLive,
    activeMedia.contentId,
    activeMedia.contentType,
    activeMedia.seriesId,
    activeMedia.season,
    activeMedia.episode,
    snapshot.position_sec,
    snapshot.duration_sec,
  ]);

  // Auto-hide controls: 3s in play, 10s in pause
  const scheduleAutoHide = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    if (openMenu || osDialogOpen || showLiveMiniPanel || stillWatchingOpen) {
      return;
    }
    const delayMs = snapshot.paused ? 10_000 : 3_000;
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, delayMs);
  }, [snapshot.paused, openMenu, osDialogOpen, showLiveMiniPanel, stillWatchingOpen]);

  const handleStepChannel = useCallback(
    (delta: -1 | 1) => {
      if (activeZapList.length <= 1 || activeZapIndex < 0) return;
      const nextIdx =
        (activeZapIndex + delta + activeZapList.length) % activeZapList.length;
      const target = activeZapList[nextIdx];
      handleZapChannel(target);
      scheduleAutoHide();
      showToast(`${nextIdx + 1}/${activeZapList.length} · ${target.name}`);
    },
    [activeZapList, activeZapIndex, handleZapChannel, scheduleAutoHide, showToast]
  );

  useEffect(() => {
    scheduleAutoHide();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [scheduleAutoHide]);

  // Player command helper
  const sendCmd = useCallback(async (action: string, arg?: unknown) => {
    try {
      const snap = await tauriApi.playerCommand(action, arg);
      setSnapshot(snap);
    } catch (err) {
      console.error(`playerCommand(${action}) error:`, err);
    }
  }, []);

  // Series Prev / Next Episode
  const { prevEpisode, nextEpisode } = useMemo(() => {
    if (seriesEpisodes.length === 0) return { prevEpisode: null, nextEpisode: null };
    const idx = seriesEpisodes.findIndex(
      (ep) =>
        ep.id === activeMedia.contentId ||
        (ep.seasonNumber === activeMedia.season &&
          ep.episodeNumber === activeMedia.episode)
    );
    if (idx < 0) return { prevEpisode: null, nextEpisode: null };
    return {
      prevEpisode: idx > 0 ? seriesEpisodes[idx - 1] : null,
      nextEpisode: idx < seriesEpisodes.length - 1 ? seriesEpisodes[idx + 1] : null,
    };
  }, [seriesEpisodes, activeMedia.contentId, activeMedia.season, activeMedia.episode]);

  const playEpisode = useCallback(
    (ep: Episode, isAutoplay: boolean) => {
      if (isAutoplay && autoplayChainCount >= 3) {
        sendCmd("pause");
        setStillWatchingOpen(true);
        return;
      }
      if (isAutoplay) {
        setAutoplayChainCount((c) => c + 1);
      } else {
        setAutoplayChainCount(0);
      }
      replace({
        name: "player",
        contentType: "EPISODE",
        contentId: ep.id,
        streamUrl: ep.streamUrl,
        title: activeMedia.title,
        subtitle: ep.tmdbName ?? ep.name,
        seriesId: activeMedia.seriesId,
        season: ep.seasonNumber,
        episode: ep.episodeNumber,
        logoUrl: activeMedia.logoUrl,
        year: activeMedia.year,
        durationMinutes: ep.tmdbRuntime ?? activeMedia.durationMinutes,
        genres: activeMedia.genres,
        plot: ep.tmdbOverview ?? ep.plot ?? activeMedia.plot,
        imdbId: activeMedia.imdbId,
        tmdbId: activeMedia.tmdbId,
      });
    },
    [autoplayChainCount, activeMedia, replace, sendCmd]
  );

  const seekFwdSec = Math.max(5, prefs?.seekForwardSeconds || 10);
  const seekBackSec = Math.max(5, prefs?.seekBackwardSeconds || 10);

  // Skip Intro segment detection & 5s countdown
  const activeIntroSegment = useMemo(() => {
    if (isLive || introDismissed || prefs?.skipIntroEnabled === false) return null;
    const posMs = snapshot.position_sec * 1000;
    return (
      segments.find(
        (s) =>
          s.type === "INTRO" &&
          posMs >= s.startMs &&
          s.endMs !== null &&
          posMs < s.endMs - 1000
      ) ?? null
    );
  }, [isLive, introDismissed, prefs?.skipIntroEnabled, segments, snapshot.position_sec]);

  useEffect(() => {
    if (!activeIntroSegment) {
      setIntroCountdown(null);
      return;
    }
    setIntroCountdown(5);
    const interval = window.setInterval(() => {
      setIntroCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(interval);
          if (activeIntroSegment.endMs) {
            sendCmd("seek_absolute", activeIntroSegment.endMs / 1000);
          }
          setIntroDismissed(true);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeIntroSegment?.id]);

  // Next Episode overlay detection (credits segment or last 25s) & 15s countdown
  const shouldShowNextEp = useMemo(() => {
    if (
      isLive ||
      !nextEpisode ||
      nextEpDismissed ||
      stillWatchingOpen ||
      prefs?.autoPlayNext === false
    ) {
      return false;
    }
    if (snapshot.duration_sec <= 60) return false;
    const posMs = snapshot.position_sec * 1000;
    if (prefs?.creditsDetectionEnabled !== false) {
      const creditsSeg = segments.find((s) => s.type === "CREDITS" && posMs >= s.startMs);
      if (creditsSeg) return true;
    }
    const remainingSec = snapshot.duration_sec - snapshot.position_sec;
    return remainingSec > 0 && remainingSec <= 25;
  }, [
    isLive,
    nextEpisode,
    nextEpDismissed,
    stillWatchingOpen,
    prefs?.autoPlayNext,
    prefs?.creditsDetectionEnabled,
    snapshot.duration_sec,
    snapshot.position_sec,
    segments,
  ]);

  useEffect(() => {
    if (!shouldShowNextEp || !nextEpisode) {
      setNextEpCountdown(null);
      return;
    }
    setNextEpCountdown(15);
    const interval = window.setInterval(() => {
      setNextEpCountdown((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(interval);
          playEpisode(nextEpisode, true);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [shouldShowNextEp, nextEpisode?.id]);

  // Toggle fullscreen window
  const toggleFullscreen = useCallback(async () => {
    try {
      const win = getCurrentWindow();
      const next = !(await win.isFullscreen());
      await win.setFullscreen(next);
      setIsFullscreen(next);
    } catch {
      // Ignore outside Tauri
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }

      scheduleAutoHide();

      switch (e.key) {
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          sendCmd("toggle_pause");
          break;
        case "ArrowLeft":
        case "j":
        case "J":
          e.preventDefault();
          if (isLive) sendCmd("timeshift_live", false);
          else sendCmd("seek_relative", -seekBackSec);
          break;
        case "ArrowRight":
        case "l":
        case "L":
          e.preventDefault();
          if (isLive) sendCmd("timeshift_live", true);
          else sendCmd("seek_relative", seekFwdSec);
          break;
        case "ArrowUp":
          e.preventDefault();
          sendCmd("set_volume", Math.min(150, snapshot.volume + 5));
          break;
        case "ArrowDown":
          e.preventDefault();
          sendCmd("set_volume", Math.max(0, snapshot.volume - 5));
          break;
        case "m":
        case "M":
          e.preventDefault();
          if (snapshot.volume > 0) {
            prevVolumeRef.current = snapshot.volume;
            sendCmd("set_volume", 0);
          } else {
            sendCmd("set_volume", prevVolumeRef.current || 100);
          }
          break;
        case "s":
        case "S":
          if (activeIntroSegment?.endMs) {
            e.preventDefault();
            sendCmd("seek_absolute", activeIntroSegment.endMs / 1000);
            setIntroDismissed(true);
          }
          break;
        case "f":
        case "F":
        case "F11":
          e.preventDefault();
          toggleFullscreen();
          break;
        case "PageUp":
        case "ChannelUp":
          if (isLive && !showLiveMiniPanel && !osDialogOpen) {
            e.preventDefault();
            handleStepChannel(1);
          }
          break;
        case "PageDown":
        case "ChannelDown":
          if (isLive && !showLiveMiniPanel && !osDialogOpen) {
            e.preventDefault();
            handleStepChannel(-1);
          }
          break;
        case "Escape":
          e.preventDefault();
          if (osDialogOpen) {
            setOsDialogOpen(false);
          } else if (openMenu) {
            setOpenMenu(null);
          } else if (showLiveMiniPanel) {
            setShowLiveMiniPanel(false);
          } else if (controlsVisible) {
            setControlsVisible(false);
          } else {
            goBack();
          }
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    scheduleAutoHide,
    sendCmd,
    isLive,
    seekFwdSec,
    seekBackSec,
    snapshot.volume,
    activeIntroSegment,
    toggleFullscreen,
    osDialogOpen,
    openMenu,
    showLiveMiniPanel,
    controlsVisible,
    goBack,
    handleStepChannel,
  ]);

  // Seekbar mouse drag
  const computeSeekTimeFromClientX = (clientX: number): number => {
    const bar = seekBarRef.current;
    if (!bar || snapshot.duration_sec <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * snapshot.duration_sec;
  };

  useEffect(() => {
    if (!isDraggingSeek) return;
    const onMove = (e: MouseEvent) => {
      setDragSeekSec(computeSeekTimeFromClientX(e.clientX));
    };
    const onUp = (e: MouseEvent) => {
      const targetSec = computeSeekTimeFromClientX(e.clientX);
      setIsDraggingSeek(false);
      setDragSeekSec(null);
      sendCmd("seek_absolute", targetSec);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDraggingSeek, snapshot.duration_sec, sendCmd]);

  // Manual Segment Marker
  const handleSaveSegment = async (segmentType: SegmentType) => {
    const posMs = Math.floor(snapshot.position_sec * 1000);
    const durMs = Math.floor(snapshot.duration_sec * 1000);
    try {
      const seg = await tauriApi.saveManualSegment({
        contentType: activeMedia.contentType,
        segmentType,
        contentId: activeMedia.contentId || undefined,
        seriesId: activeMedia.seriesId ?? undefined,
        seasonNumber: activeMedia.season ?? undefined,
        episodeNumber: activeMedia.episode ?? undefined,
        tmdbId: activeMedia.tmdbId ?? undefined,
        imdbId: activeMedia.imdbId ?? undefined,
        startMs: posMs,
        endMs: segmentType === "INTRO" ? posMs + 60_000 : undefined,
        durationMs: durMs,
      });
      setSegments((prev) => [...prev, seg]);
      setOpenMenu(null);
      showToast(
        segmentType === "INTRO"
          ? `Marker Intro salvato a ${formatTimeSec(snapshot.position_sec)}`
          : `Marker Credits salvato a ${formatTimeSec(snapshot.position_sec)}`
      );
    } catch (err) {
      console.error("saveManualSegment error:", err);
      showToast("Errore salvataggio marker");
    }
  };

  // OpenSubtitles search & download
  const handleSearchOs = async () => {
    setOsSearching(true);
    try {
      const res = await tauriApi.osSearchSubtitles({
        query: osQuery.trim() || activeMedia.title,
        imdbId: activeMedia.imdbId ?? undefined,
        tmdbId: activeMedia.tmdbId ?? undefined,
        languages: osLangs.trim() || "it,en",
        mediaType: activeMedia.seriesId ? "episode" : "movie",
        season: activeMedia.season ?? undefined,
        episode: activeMedia.episode ?? undefined,
      });
      setOsResults(res);
    } catch (err) {
      console.error("osSearchSubtitles error:", err);
      showToast("Errore ricerca sottotitoli");
    } finally {
      setOsSearching(false);
    }
  };

  const handleDownloadOs = async (sub: SubtitleResult) => {
    setOsDownloadingId(sub.file_id);
    try {
      const localPath = await tauriApi.osDownloadSubtitle(
        sub.file_id,
        activeMedia.title
      );
      await sendCmd("sub_add", localPath);
      setOsDialogOpen(false);
      showToast(`Sottotitoli caricati (${sub.language})`);
    } catch (err) {
      console.error("osDownloadSubtitle error:", err);
      showToast("Errore download sottotitoli");
    } finally {
      setOsDownloadingId(null);
    }
  };

  // Sleep Timer
  const handleSetSleepTimer = async (minutes: number) => {
    try {
      await tauriApi.sleepTimerSet(minutes);
      setSleepMinutes(minutes);
      setOpenMenu(null);
      showToast(
        minutes === 0
          ? "Sleep timer disattivato"
          : `Sleep timer impostato a ${minutes} min`
      );
    } catch (err) {
      console.error("sleepTimerSet error:", err);
    }
  };

  const stepMiniCategory = (delta: -1 | 1) => {
    if (liveCategories.length === 0) return;
    const idx = liveCategories.findIndex((c) => c.name === miniCategory);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + delta + liveCategories.length) % liveCategories.length;
    setMiniCategory(liveCategories[nextIdx].name);
    setMiniCategoryView("CHANNELS");
    setLiveSearch("");
  };

  const audioTracks = useMemo(
    () => tracks.filter((t) => t.track_type === "audio"),
    [tracks]
  );
  const subTracks = useMemo(
    () => tracks.filter((t) => t.track_type === "sub"),
    [tracks]
  );

  const qualityBadge = deriveQualityBadge(snapshot);
  const showPauseInfo = !isLive && snapshot.paused && !showLiveMiniPanel;
  const displayPosSec = dragSeekSec ?? snapshot.position_sec;
  const seekPercent =
    snapshot.duration_sec > 0
      ? Math.max(0, Math.min(100, (displayPosSec / snapshot.duration_sec) * 100))
      : 0;

  const remainingMin =
    !isLive && snapshot.duration_sec > 0
      ? Math.max(0, Math.floor((snapshot.duration_sec - snapshot.position_sec) / 60))
      : null;

  const filteredMiniChannels = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    if (!q) return liveChannels;
    return liveChannels.filter((c) => c.name.toLowerCase().includes(q));
  }, [liveChannels, liveSearch]);

  const filteredMiniCategories = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    if (!q) return liveCategories;
    return liveCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [liveCategories, liveSearch]);

  const filteredMatchChannels = useMemo(() => {
    const q = liveSearch.trim().toLowerCase();
    if (!q) return matchChannels;
    return matchChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.category ?? "").toLowerCase().includes(q)
    );
  }, [matchChannels, liveSearch]);

  const matchGoalSummary = useMemo(() => {
    if (!matchTabellino?.incidents?.length) return [];
    return matchTabellino.incidents
      .filter((inc) => inc.incident_type.toLowerCase().includes("goal"))
      .slice(-4);
  }, [matchTabellino]);

  return (
    <div
      ref={rootRef}
      onMouseMove={scheduleAutoHide}
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) {
          toggleFullscreen();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setOpenMenu(null);
          scheduleAutoHide();
        }
      }}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "transparent",
        overflow: "hidden",
        color: "#FFFFFF",
      }}
    >
      <WindowTitleBar
        title={activeMedia.title || "WaveStream"}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 120,
          background: "rgba(4, 7, 12, 0.58)",
        }}
      />
      {/* PauseInfoOverlay (Netflix-style, VOD only) */}
      {showPauseInfo && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 5,
            pointerEvents: "none",
            background: "rgba(35, 35, 38, 0.55)",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(90deg, rgba(0, 0, 0, 0.55) 0%, transparent 68%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 48,
              maxWidth: "58%",
              top: controlsVisible ? "50%" : "auto",
              bottom: controlsVisible ? "auto" : 48,
              transform: controlsVisible ? "translateY(-50%)" : "translateY(0)",
              transition: "all 320ms cubic-bezier(0.22, 1, 0.36, 1)",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 10,
            }}
          >
            {activeMedia.logoUrl ? (
              <img
                src={activeMedia.logoUrl}
                alt={activeMedia.title}
                style={{
                  maxHeight: 88,
                  maxWidth: "80%",
                  objectFit: "contain",
                  objectPosition: "left center",
                }}
              />
            ) : (
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-display)",
                  fontSize: 34,
                  fontWeight: 800,
                  lineHeight: 1.15,
                }}
              >
                {activeMedia.title}
              </h1>
            )}

            {/* Metadata row */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
                fontSize: 14,
                fontWeight: 500,
                color: "rgba(255, 255, 255, 0.88)",
              }}
            >
              {activeMedia.year && <span>{activeMedia.year}</span>}
              {activeMedia.durationMinutes && activeMedia.durationMinutes > 0 && (
                <span>
                  {activeMedia.year ? "•  " : ""}
                  {formatDurationMinutes(activeMedia.durationMinutes)}
                </span>
              )}
              {activeMedia.genres && (
                <span>•  {activeMedia.genres}</span>
              )}
              {!activeMedia.seriesId && remainingMin !== null && (
                <span>•  {formatRemainingMinutes(remainingMin)}</span>
              )}
            </div>

            {/* Series episode info */}
            {activeMedia.seriesId &&
              activeMedia.season !== null &&
              activeMedia.episode !== null && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: 15,
                    fontWeight: 600,
                  }}
                >
                  <span style={{ color: "var(--accent)" }}>
                    Stagione {activeMedia.season} • Episodio {activeMedia.episode}
                  </span>
                  {remainingMin !== null && (
                    <span style={{ color: "rgba(255, 255, 255, 0.85)" }}>
                      • {formatRemainingMinutes(remainingMin)}
                    </span>
                  )}
                </div>
              )}

            {activeMedia.subtitle && activeMedia.seriesId && (
              <div style={{ fontSize: 16, fontWeight: 600 }}>
                {activeMedia.subtitle}
              </div>
            )}

            {activeMedia.plot && (
              <p
                style={{
                  margin: "4px 0 0 0",
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: "rgba(255, 255, 255, 0.80)",
                  display: "-webkit-box",
                  WebkitLineClamp: 5,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {activeMedia.plot}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Centered Buffering WaveForm */}
      {snapshot.buffering && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 12,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <WaveForm width={240} height={84} />
        </div>
      )}

      {/* Top Bar */}
      <div
        style={{
          position: "absolute",
          top: 36,
          left: 0,
          right: showLiveMiniPanel ? "58%" : 0,
          zIndex: 20,
          padding: "16px 28px 20px 28px",
          background:
            "linear-gradient(180deg, rgba(0, 0, 0, 0.72) 0%, transparent 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          opacity: controlsVisible ? 1 : 0,
          transition: "opacity 220ms ease",
          pointerEvents: controlsVisible ? "auto" : "none",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <button
            type="button"
            onClick={goBack}
            className="tv-focus-pill"
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(12, 22, 34, 0.76)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#FFFFFF",
              backdropFilter: "blur(14px)",
              cursor: "pointer",
              flexShrink: 0,
            }}
            aria-label="Indietro"
          >
            <ArrowLeft size={19} />
          </button>

          {!showPauseInfo && (
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 18,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeMedia.title}
              </div>
              {activeMedia.subtitle && (
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {activeMedia.subtitle}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Quality Badge + Fullscreen + Fixed Clock */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          {qualityBadge && (
            <GlassSurface
              style={{
                padding: "4px 10px",
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: "0.04em",
                background: "rgba(255, 255, 255, 0.14)",
              }}
            >
              {qualityBadge}
            </GlassSurface>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="tv-focus-pill"
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(12, 22, 34, 0.76)",
              border: "1px solid rgba(255, 255, 255, 0.16)",
              color: "#FFFFFF",
              backdropFilter: "blur(14px)",
              cursor: "pointer",
            }}
            title={isFullscreen ? "Esci da schermo intero" : "Schermo intero"}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 15,
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: 10,
              background: "rgba(0, 0, 0, 0.45)",
            }}
          >
            {clockText}
          </div>
        </div>
      </div>

      {/* SkipIntroOverlay (5s countdown + X) */}
      {activeIntroSegment && introCountdown !== null && (
        <div
          style={{
            position: "absolute",
            right: showLiveMiniPanel ? "calc(58% + 28px)" : 28,
            bottom: controlsVisible ? 120 : 36,
            zIndex: 25,
            transition: "bottom 220ms ease",
          }}
        >
          <GlassSurface
            accentBorder
            style={{
              padding: "10px 14px",
              borderRadius: 16,
              background: "rgba(10, 18, 28, 0.86)",
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (activeIntroSegment.endMs) {
                  sendCmd("seek_absolute", activeIntroSegment.endMs / 1000);
                }
                setIntroDismissed(true);
              }}
              className="tv-focus-pill"
              style={{
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                padding: "8px 16px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Salta Sigla ({introCountdown}s)
            </button>
            <button
              type="button"
              onClick={() => setIntroDismissed(true)}
              style={{
                border: "none",
                background: "rgba(255, 255, 255, 0.1)",
                color: "#FFFFFF",
                width: 30,
                height: 30,
                borderRadius: 8,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              aria-label="Chiudi"
            >
              <X size={15} />
            </button>
          </GlassSurface>
        </div>
      )}

      {/* ModernNextEpisodeOverlay (15s countdown) */}
      {shouldShowNextEp && nextEpisode && nextEpCountdown !== null && (
        <div
          style={{
            position: "absolute",
            right: 28,
            bottom: controlsVisible ? 120 : 36,
            zIndex: 25,
            transition: "bottom 220ms ease",
          }}
        >
          <GlassSurface
            accentBorder
            style={{
              padding: "16px 20px",
              borderRadius: 18,
              background: "rgba(10, 18, 28, 0.90)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              minWidth: 280,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>
              PROSSIMO EPISODIO TRA {nextEpCountdown}S
            </div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              S{nextEpisode.seasonNumber} E{nextEpisode.episodeNumber} -{" "}
              {nextEpisode.tmdbName ?? nextEpisode.name}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                onClick={() => playEpisode(nextEpisode, false)}
                className="tv-focus-pill"
                style={{
                  flex: 1,
                  border: "none",
                  background: "#FFFFFF",
                  color: "#04070C",
                  padding: "8px 14px",
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Riproduci ora
              </button>
              <button
                type="button"
                onClick={() => setNextEpDismissed(true)}
                className="tv-focus-pill"
                style={{
                  border: "1px solid var(--surface-border)",
                  background: "rgba(255, 255, 255, 0.08)",
                  color: "#FFFFFF",
                  padding: "8px 12px",
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Annulla
              </button>
            </div>
          </GlassSurface>
        </div>
      )}

      {/* Bottom Controls Bar + Right Glass Capsule */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: showLiveMiniPanel ? "58%" : 0,
          bottom: 0,
          zIndex: 20,
          padding: "28px 28px 22px 28px",
          background:
            "linear-gradient(0deg, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0.35) 65%, transparent 100%)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          opacity: controlsVisible ? 1 : 0,
          transition: "opacity 220ms ease",
          pointerEvents: controlsVisible ? "auto" : "none",
        }}
      >
        {/* Interactive Seekbar (VOD) */}
        {!isLive && (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: "tabular-nums",
                minWidth: 50,
              }}
            >
              {formatTimeSec(displayPosSec)}
            </span>

            <div
              ref={seekBarRef}
              onMouseDown={(e) => {
                setIsDraggingSeek(true);
                setDragSeekSec(computeSeekTimeFromClientX(e.clientX));
              }}
              onMouseMove={(e) => {
                const bar = seekBarRef.current;
                if (!bar || snapshot.duration_sec <= 0) return;
                const rect = bar.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                setHoverSeekPct(ratio * 100);
                setHoverSeekSec(ratio * snapshot.duration_sec);
              }}
              onMouseLeave={() => setHoverSeekSec(null)}
              style={{
                position: "relative",
                flex: 1,
                height: 20,
                display: "flex",
                alignItems: "center",
                cursor: "pointer",
              }}
            >
              {hoverSeekSec !== null && (
                <div
                  style={{
                    position: "absolute",
                    left: `${hoverSeekPct}%`,
                    bottom: 22,
                    transform: "translateX(-50%)",
                    padding: "3px 8px",
                    borderRadius: 6,
                    background: "rgba(10, 18, 28, 0.92)",
                    border: "1px solid var(--surface-border)",
                    fontSize: 11,
                    fontWeight: 700,
                    pointerEvents: "none",
                  }}
                >
                  {formatTimeSec(hoverSeekSec)}
                </div>
              )}

              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: 5,
                  borderRadius: 999,
                  background: "rgba(255, 255, 255, 0.22)",
                }}
              >
                <div
                  style={{
                    width: `${seekPercent}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: "var(--accent)",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: `${seekPercent}%`,
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    background: "#FFFFFF",
                    border: "2px solid var(--accent)",
                    boxShadow: "0 0 8px rgba(0, 0, 0, 0.5)",
                  }}
                />
              </div>
            </div>

            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                fontVariantNumeric: "tabular-nums",
                color: "var(--text-secondary)",
                minWidth: 56,
                textAlign: "right",
              }}
            >
              -{formatTimeSec(Math.max(0, snapshot.duration_sec - displayPosSec))}
            </span>
          </div>
        )}

        {/* Live Channel Zapping Indicator Strip */}
        {isLive && prevChannel && nextChannel && !showLiveMiniPanel && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 12,
            }}
          >
            <button
              type="button"
              onClick={() => handleStepChannel(-1)}
              className="tv-focus-pill"
              title={`Canale precedente: ${prevChannel.name}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 11px",
                borderRadius: 999,
                background: "rgba(12, 22, 34, 0.76)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                color: "var(--text-secondary)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                backdropFilter: "blur(12px)",
                minWidth: 0,
                maxWidth: 220,
              }}
            >
              <ChevronLeft size={14} style={{ flexShrink: 0 }} />
              <span
                style={{
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {prevChannel.name}
              </span>
            </button>

            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 12px",
                borderRadius: 999,
                background: "rgba(12, 22, 34, 0.82)",
                border: "1px solid rgba(var(--accent-rgb), 0.45)",
                color: "#FFFFFF",
                fontSize: 12,
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                backdropFilter: "blur(12px)",
                flexShrink: 0,
              }}
            >
              <span>
                {activeZapIndex + 1} / {activeZapList.length}
              </span>
              <span style={{ opacity: 0.45 }}>·</span>
              <span
                style={{
                  maxWidth: 160,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  color: "var(--text-secondary)",
                  fontWeight: 600,
                }}
              >
                {liveMatch ? "Match Center" : activeMedia.category || "Live"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleStepChannel(1)}
              className="tv-focus-pill"
              title={`Canale successivo: ${nextChannel.name}`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 11px",
                borderRadius: 999,
                background: "rgba(12, 22, 34, 0.76)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                color: "var(--text-secondary)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                backdropFilter: "blur(12px)",
                minWidth: 0,
                maxWidth: 220,
              }}
            >
              <span
                style={{
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {nextChannel.name}
              </span>
              <ChevronRight size={14} style={{ flexShrink: 0 }} />
            </button>
          </div>
        )}

        {/* Controls Row: Left Transport + Right Glass Capsule */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          {/* Left Transport Controls */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {isLive ? (
              <>
                <button
                  type="button"
                  onClick={() => sendCmd("jump_to_live_edge")}
                  className="tv-focus-pill"
                  style={{
                    height: 36,
                    padding: "0 14px",
                    borderRadius: 999,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.05em",
                    color: "#FFFFFF",
                    background: "rgba(232, 17, 45, 0.24)",
                    border: "1px solid rgba(255, 77, 106, 0.65)",
                    boxShadow: "0 0 14px rgba(232, 17, 45, 0.22)",
                    backdropFilter: "blur(14px)",
                    cursor: "pointer",
                  }}
                >
                  <Radio size={14} style={{ color: "#FF4D6A" }} />
                  LIVE
                </button>
                <button
                  type="button"
                  onClick={() => sendCmd("timeshift_live", false)}
                  className="tv-focus-pill"
                  style={transportBtnStyle()}
                  title="Indietro 10s"
                >
                  <Rewind size={15} />
                  -10s
                </button>
                <button
                  type="button"
                  onClick={() => handleStepChannel(-1)}
                  disabled={!prevChannel}
                  className="tv-focus-pill"
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    background: "rgba(12, 22, 34, 0.78)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    color: prevChannel ? "#FFFFFF" : "var(--text-disabled)",
                    backdropFilter: "blur(14px)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: prevChannel ? "pointer" : "default",
                  }}
                  title={
                    prevChannel
                      ? `Canale precedente: ${prevChannel.name}`
                      : "Canale precedente"
                  }
                  aria-label="Canale precedente"
                >
                  <SkipBack size={16} />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => sendCmd("seek_absolute", 0)}
                className="tv-focus-pill"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: "50%",
                  background: "rgba(12, 22, 34, 0.78)",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  color: "#FFFFFF",
                  backdropFilter: "blur(14px)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
                title="Ricomincia dall'inizio"
              >
                <RotateCcw size={17} />
              </button>
            )}

            {/* Circular White Play/Pause Button with Accent Border */}
            <button
              type="button"
              onClick={() => sendCmd("toggle_pause")}
              className="tv-focus-pill"
              style={{
                width: 50,
                height: 50,
                borderRadius: "50%",
                background: "#FFFFFF",
                color: "#04070C",
                border: "2.5px solid var(--accent)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 4px 18px rgba(0, 0, 0, 0.45)",
              }}
              aria-label={snapshot.paused ? "Riproduci" : "Pausa"}
            >
              {snapshot.paused ? (
                <Play size={22} fill="#04070C" style={{ marginLeft: 2 }} />
              ) : (
                <Pause size={22} fill="#04070C" />
              )}
            </button>

            {isLive ? (
              <>
                <button
                  type="button"
                  onClick={() => handleStepChannel(1)}
                  disabled={!nextChannel}
                  className="tv-focus-pill"
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: "50%",
                    background: "rgba(12, 22, 34, 0.78)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    color: nextChannel ? "#FFFFFF" : "var(--text-disabled)",
                    backdropFilter: "blur(14px)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: nextChannel ? "pointer" : "default",
                  }}
                  title={
                    nextChannel
                      ? `Canale successivo: ${nextChannel.name}`
                      : "Canale successivo"
                  }
                  aria-label="Canale successivo"
                >
                  <SkipForward size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => sendCmd("timeshift_live", true)}
                  className="tv-focus-pill"
                  style={transportBtnStyle()}
                  title="Avanti 10s"
                >
                  +10s
                  <FastForward size={15} />
                </button>
                <span
                  style={{
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "rgba(12, 22, 34, 0.72)",
                    border: "1px solid rgba(255, 255, 255, 0.14)",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.05em",
                    color: "rgba(244, 248, 252, 0.90)",
                  }}
                >
                  IN DIRETTA
                </span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => sendCmd("seek_relative", -seekBackSec)}
                  className="tv-focus-pill"
                  style={transportBtnStyle()}
                >
                  -{seekBackSec}s
                </button>
                <button
                  type="button"
                  onClick={() => sendCmd("seek_relative", seekFwdSec)}
                  className="tv-focus-pill"
                  style={transportBtnStyle()}
                >
                  +{seekFwdSec}s
                </button>
              </>
            )}

            {/* Volume inline control */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                marginLeft: 6,
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (snapshot.volume > 0) {
                    prevVolumeRef.current = snapshot.volume;
                    sendCmd("set_volume", 0);
                  } else {
                    sendCmd("set_volume", prevVolumeRef.current || 100);
                  }
                }}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#FFFFFF",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 4,
                }}
                aria-label="Muto"
              >
                {snapshot.volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                min={0}
                max={150}
                value={snapshot.volume}
                onChange={(e) => sendCmd("set_volume", Number(e.target.value))}
                style={{ width: 72, accentColor: "var(--accent)", cursor: "pointer" }}
              />
            </div>
          </div>

          {/* Right Glass Capsule */}
          <div style={{ position: "relative" }}>
            <GlassSurface
              style={{
                padding: "6px 10px",
                borderRadius: 999,
                background: "rgba(12, 22, 34, 0.72)",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              {/* Prev / Next Episode */}
              {prevEpisode && (
                <button
                  type="button"
                  onClick={() => playEpisode(prevEpisode, false)}
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(false)}
                  title="Episodio precedente"
                >
                  <SkipBack size={16} />
                </button>
              )}
              {nextEpisode && (
                <button
                  type="button"
                  onClick={() => playEpisode(nextEpisode, false)}
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(false)}
                  title="Prossimo episodio"
                >
                  <SkipForward size={16} />
                </button>
              )}

              {/* Speed */}
              {!isLive && (
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu((m) => (m === "speed" ? null : "speed"))
                  }
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(openMenu === "speed")}
                  title="Velocita"
                >
                  <Gauge size={15} />
                  <span style={{ fontSize: 12, fontWeight: 700 }}>
                    {snapshot.speed}x
                  </span>
                </button>
              )}

              {/* Audio Tracks (if > 1) */}
              {audioTracks.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu((m) => (m === "audio" ? null : "audio"))
                  }
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(openMenu === "audio")}
                  title="Tracce Audio"
                >
                  <Languages size={15} />
                </button>
              )}

              {/* Subtitles */}
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((m) => (m === "subtitles" ? null : "subtitles"))
                }
                className="tv-focus-pill"
                style={capsuleBtnStyle(openMenu === "subtitles")}
                title="Sottotitoli"
              >
                <Captions size={16} />
              </button>

              {/* Sleep Timer */}
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((m) => (m === "sleep" ? null : "sleep"))
                }
                className="tv-focus-pill"
                style={capsuleBtnStyle(openMenu === "sleep" || sleepMinutes > 0)}
                title="Sleep Timer"
              >
                <Clock size={15} />
                {sleepMinutes > 0 && (
                  <span style={{ fontSize: 11, fontWeight: 700 }}>
                    {sleepMinutes}m
                  </span>
                )}
              </button>

              {/* Manual Intro / Credits Markers (VOD) */}
              {!isLive && (
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenu((m) => (m === "markers" ? null : "markers"))
                  }
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(openMenu === "markers")}
                  title="Marker Intro / Credits"
                >
                  <Bookmark size={15} />
                </button>
              )}

              {/* Live Mini Panel Toggle */}
              {isLive && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setShowLiveMiniPanel((v) => !v);
                  }}
                  className="tv-focus-pill"
                  style={capsuleBtnStyle(showLiveMiniPanel)}
                  title="Lista Canali"
                >
                  <ListVideo size={16} />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Canali</span>
                </button>
              )}
            </GlassSurface>

            {/* Popover Menus anchored above capsule */}
            {openMenu === "speed" && (
              <div style={popoverStyle}>
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => {
                      sendCmd("set_speed", spd);
                      setOpenMenu(null);
                    }}
                    style={menuItemStyle(Math.abs(snapshot.speed - spd) < 0.01)}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            )}

            {openMenu === "audio" && (
              <div style={popoverStyle}>
                {audioTracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      sendCmd("set_audio_track", t.id);
                      setOpenMenu(null);
                    }}
                    style={menuItemStyle(t.selected)}
                  >
                    {t.title || t.lang || `Audio ${t.id}`}
                  </button>
                ))}
              </div>
            )}

            {openMenu === "subtitles" && (
              <div style={popoverStyle}>
                <button
                  type="button"
                  onClick={() => {
                    sendCmd("set_subtitle_track", null);
                    setOpenMenu(null);
                  }}
                  style={menuItemStyle(!subTracks.some((s) => s.selected))}
                >
                  Disattivati
                </button>
                {subTracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      sendCmd("set_subtitle_track", t.id);
                      setOpenMenu(null);
                    }}
                    style={menuItemStyle(t.selected)}
                  >
                    {t.title || t.lang || `Sub ${t.id}`}
                  </button>
                ))}
                <div
                  style={{
                    height: 1,
                    background: "var(--surface-border)",
                    margin: "4px 0",
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setOsQuery(activeMedia.title);
                    setOsDialogOpen(true);
                  }}
                  style={menuItemStyle(false)}
                >
                  Cerca su OpenSubtitles...
                </button>
              </div>
            )}

            {openMenu === "sleep" && (
              <div style={popoverStyle}>
                {SLEEP_OPTIONS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => handleSetSleepTimer(opt.minutes)}
                    style={menuItemStyle(sleepMinutes === opt.minutes)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {openMenu === "markers" && (
              <div style={popoverStyle}>
                <button
                  type="button"
                  onClick={() => handleSaveSegment("INTRO")}
                  style={menuItemStyle(false)}
                >
                  Segna Intro qui ({formatTimeSec(snapshot.position_sec)})
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSegment("CREDITS")}
                  style={menuItemStyle(false)}
                >
                  Segna Credits qui ({formatTimeSec(snapshot.position_sec)})
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* LiveMiniPanel (42% video left / 58% channel list right) */}
      {showLiveMiniPanel && (
        <aside
          style={{
            position: "absolute",
            top: 38,
            right: 0,
            bottom: 0,
            width: "58%",
            zIndex: 25,
            background: "rgba(6, 14, 22, 0.94)",
            backdropFilter: "blur(20px)",
            borderLeft: "1px solid var(--surface-border)",
            display: "flex",
            flexDirection: "column",
            padding: 20,
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {(!liveMatch || miniPanelTab === "ALL") &&
              miniCategoryView === "CHANNELS" ? (
                <button
                  type="button"
                  onClick={() => {
                    setLiveSearch("");
                    setMiniCategoryView("CATEGORIES");
                  }}
                  className="glass-card tv-focus-pill"
                  title="Torna alle categorie Live"
                  style={{
                    height: 34,
                    padding: "0 11px",
                    borderRadius: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    flexShrink: 0,
                  }}
                >
                  <ArrowLeft size={14} />
                  <LayoutGrid size={14} />
                  <span>Categorie</span>
                </button>
              ) : (
                <h2
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-display)",
                    fontSize: 18,
                    fontWeight: 700,
                  }}
                >
                  {liveMatch && miniPanelTab === "MATCH"
                    ? "Match Center"
                    : "Categorie Live"}
                </h2>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              {(!liveMatch || miniPanelTab === "ALL") &&
                miniCategoryView === "CHANNELS" &&
                liveCategories.length > 0 && (
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "3px 4px",
                      borderRadius: 10,
                      background: "rgba(255, 255, 255, 0.06)",
                      border: "1px solid var(--surface-border)",
                      minWidth: 0,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => stepMiniCategory(-1)}
                      className="tv-focus-pill"
                      title="Categoria precedente"
                      aria-label="Categoria precedente"
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 7,
                        border: "none",
                        background: "transparent",
                        color: "var(--text-primary)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span
                      title={miniCategory || "Tutti i canali"}
                      style={{
                        maxWidth: 190,
                        padding: "0 6px",
                        fontFamily: "var(--font-display)",
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "#FFFFFF",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {miniCategory || "Tutti i canali"}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepMiniCategory(1)}
                      className="tv-focus-pill"
                      title="Categoria successiva"
                      aria-label="Categoria successiva"
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 7,
                        border: "none",
                        background: "transparent",
                        color: "var(--text-primary)",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}

              <button
                type="button"
                onClick={() => setShowLiveMiniPanel(false)}
                className="glass-card tv-focus-pill"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {liveMatch && (() => {
            const effectiveStatus = matchTabellino?.status ?? liveMatch.status;
            const effectiveHomeScore =
              matchTabellino?.home_score ?? liveMatch.home_score;
            const effectiveAwayScore =
              matchTabellino?.away_score ?? liveMatch.away_score;
            const matchIsLive = isSerieALive(effectiveStatus);
            const hasScore =
              effectiveHomeScore != null && effectiveAwayScore != null;
            const clockLabel = matchTabellino?.display_clock ?? null;
            const homeShort =
              liveMatch.home_team?.short_name ||
              liveMatch.home_team?.name ||
              "Casa";
            const awayShort =
              liveMatch.away_team?.short_name ||
              liveMatch.away_team?.name ||
              "Ospite";
            const kickoffTime = (() => {
              try {
                return new Date(
                  liveMatch.utc_date_millis || liveMatch.utc_date
                ).toLocaleTimeString("it-IT", {
                  hour: "2-digit",
                  minute: "2-digit",
                });
              } catch {
                return "";
              }
            })();

            return (
              <div
                style={{
                  position: "relative",
                  borderRadius: 14,
                  overflow: "hidden",
                  border: "1px solid var(--surface-border-strong)",
                  flexShrink: 0,
                }}
              >
                <div style={{ position: "absolute", inset: 0, opacity: 0.45 }}>
                  <SerieAMatchHeroBackdrop match={liveMatch} />
                </div>
                <div
                  style={{
                    position: "relative",
                    zIndex: 1,
                    background: "rgba(6, 14, 22, 0.72)",
                    backdropFilter: "blur(8px)",
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {matchIsLive ? (
                        <>
                          <SerieAMatchLiveBadge />
                          {clockLabel && (
                            <span
                              style={{
                                padding: "3px 9px",
                                borderRadius: 9999,
                                background: "rgba(255, 255, 255, 0.14)",
                                border: "1px solid rgba(255, 255, 255, 0.22)",
                                color: "#FFFFFF",
                                fontSize: 11.5,
                                fontWeight: 800,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {clockLabel}
                            </span>
                          )}
                        </>
                      ) : (
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 9999,
                            background: "rgba(255, 255, 255, 0.12)",
                            color: "var(--text-primary)",
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          {effectiveStatus === "FINISHED"
                            ? clockLabel || "Terminata"
                            : kickoffTime || "In programma"}
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: "var(--text-secondary)",
                      }}
                    >
                      Serie A
                      {liveMatch.matchday != null
                        ? ` · Giornata ${liveMatch.matchday}`
                        : ""}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      {liveMatch.home_team?.crest && (
                        <img
                          src={liveMatch.home_team.crest}
                          alt=""
                          style={{
                            width: 28,
                            height: 28,
                            objectFit: "contain",
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <span
                        style={{
                          fontFamily: "var(--font-display)",
                          fontSize: 14,
                          fontWeight: 700,
                          color: "#FFFFFF",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {homeShort}
                      </span>
                    </div>

                    <div
                      style={{
                        padding: "4px 12px",
                        borderRadius: 10,
                        background: "rgba(255, 255, 255, 0.10)",
                        border: "1px solid rgba(255, 255, 255, 0.16)",
                        fontFamily: "var(--font-display)",
                        fontSize: 20,
                        fontWeight: 800,
                        fontVariantNumeric: "tabular-nums",
                        color: "#FFFFFF",
                        flexShrink: 0,
                      }}
                    >
                      {hasScore
                        ? `${effectiveHomeScore} - ${effectiveAwayScore}`
                        : "vs"}
                    </div>

                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "var(--font-display)",
                          fontSize: 14,
                          fontWeight: 700,
                          color: "#FFFFFF",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          textAlign: "right",
                        }}
                      >
                        {awayShort}
                      </span>
                      {liveMatch.away_team?.crest && (
                        <img
                          src={liveMatch.away_team.crest}
                          alt=""
                          style={{
                            width: 28,
                            height: 28,
                            objectFit: "contain",
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {matchGoalSummary.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "4px 10px",
                        fontSize: 11,
                        color: "var(--text-secondary)",
                        borderTop: "1px solid rgba(255, 255, 255, 0.10)",
                        paddingTop: 6,
                      }}
                    >
                      {matchGoalSummary.map((inc, idx) => (
                        <span key={`${inc.time ?? idx}-${inc.player ?? idx}`}>
                          {inc.time != null ? `${inc.time}' ` : ""}
                          {inc.player || inc.text || "Gol"}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {liveMatch && (
            <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setMiniPanelTab("MATCH")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 9999,
                  border:
                    miniPanelTab === "MATCH"
                      ? "1px solid var(--accent-light)"
                      : "1px solid var(--surface-border)",
                  background:
                    miniPanelTab === "MATCH"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "rgba(255, 255, 255, 0.06)",
                  color: "#FFFFFF",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Match Center ({matchChannels.length})
              </button>
              <button
                type="button"
                onClick={() => setMiniPanelTab("ALL")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 9999,
                  border:
                    miniPanelTab === "ALL"
                      ? "1px solid var(--accent-light)"
                      : "1px solid var(--surface-border)",
                  background:
                    miniPanelTab === "ALL"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "rgba(255, 255, 255, 0.06)",
                  color: "#FFFFFF",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Canali Live
              </button>
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 12px",
              borderRadius: 12,
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid var(--surface-border)",
            }}
          >
            <Search size={15} style={{ color: "var(--text-secondary)" }} />
            <input
              type="text"
              className="search-input"
              value={liveSearch}
              onChange={(e) => setLiveSearch(e.target.value)}
              placeholder={
                (!liveMatch || miniPanelTab === "ALL") &&
                miniCategoryView === "CATEGORIES"
                  ? "Cerca categoria..."
                  : "Cerca canale..."
              }
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                background: "transparent",
                color: "#FFFFFF",
                fontSize: 13,
              }}
            />
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
              gap: 10,
              alignContent: "start",
            }}
          >
            {liveMatch && miniPanelTab === "MATCH" ? (
              matchChannelsLoading ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: "24px 8px",
                    textAlign: "center",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                  }}
                >
                  Ricerca canali della partita...
                </div>
              ) : filteredMatchChannels.length === 0 ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: "24px 8px",
                    textAlign: "center",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                  }}
                >
                  Nessun canale trovato per questa partita
                </div>
              ) : (
                filteredMatchChannels.map((ch) => {
                  const isCurrent = ch.id === activeMedia.contentId;
                  return (
                    <button
                      key={`mc-${ch.id}`}
                      type="button"
                      onClick={() => handleZapChannel(ch)}
                      className="glass-card tv-focus-pill"
                      style={{
                        padding: 10,
                        borderRadius: 12,
                        border: isCurrent
                          ? "1.5px solid var(--accent)"
                          : "1px solid transparent",
                        background: isCurrent
                          ? "rgba(var(--accent-rgb), 0.22)"
                          : "rgba(255, 255, 255, 0.06)",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        textAlign: "left",
                      }}
                    >
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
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
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "contain",
                            }}
                          />
                        ) : (
                          <Radio
                            size={14}
                            style={{ color: "var(--text-tertiary)" }}
                          />
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ch.name}
                        </div>
                        {ch.category && (
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--text-tertiary)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {ch.category}
                          </div>
                        )}
                      </div>
                      {isCurrent && (
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: 9999,
                            background: "var(--accent)",
                            color: "#FFFFFF",
                            fontSize: 10,
                            fontWeight: 700,
                            flexShrink: 0,
                          }}
                        >
                          In onda
                        </span>
                      )}
                    </button>
                  );
                })
              )
            ) : miniCategoryView === "CATEGORIES" ? (
              filteredMiniCategories.length === 0 ? (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: "24px 8px",
                    textAlign: "center",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                  }}
                >
                  Nessuna categoria trovata
                </div>
              ) : (
                filteredMiniCategories.map((cat) => {
                  const isActiveCat = cat.name === miniCategory;
                  return (
                    <button
                      key={`mcat-${cat.id}`}
                      type="button"
                      onClick={() => {
                        setMiniCategory(cat.name);
                        setLiveSearch("");
                        setMiniCategoryView("CHANNELS");
                      }}
                      className="glass-card tv-focus-pill"
                      style={{
                        padding: "12px 14px",
                        borderRadius: 12,
                        border: isActiveCat
                          ? "1.5px solid var(--accent)"
                          : "1px solid transparent",
                        background: isActiveCat
                          ? "rgba(var(--accent-rgb), 0.22)"
                          : "rgba(255, 255, 255, 0.06)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        textAlign: "left",
                      }}
                    >
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: "#FFFFFF",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {cat.name}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--text-tertiary)",
                          flexShrink: 0,
                        }}
                      >
                        {cat.itemCount}
                      </span>
                    </button>
                  );
                })
              )
            ) : liveChannelsLoading ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "24px 8px",
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Caricamento canali...
              </div>
            ) : filteredMiniChannels.length === 0 ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "24px 8px",
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Nessun canale in questa categoria
              </div>
            ) : (
              filteredMiniChannels.map((ch) => {
                const isCurrent = ch.id === activeMedia.contentId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleZapChannel(ch)}
                    className="glass-card tv-focus-pill"
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      border: isCurrent
                        ? "1.5px solid var(--accent)"
                        : "1px solid transparent",
                      background: isCurrent
                        ? "rgba(var(--accent-rgb), 0.22)"
                        : "rgba(255, 255, 255, 0.06)",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      textAlign: "left",
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 8,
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
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                          }}
                        />
                      ) : (
                        <Radio
                          size={14}
                          style={{ color: "var(--text-tertiary)" }}
                        />
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {ch.name}
                      </div>
                      {ch.category && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--text-tertiary)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ch.category}
                        </div>
                      )}
                    </div>
                    {isCurrent && (
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 9999,
                          background: "var(--accent)",
                          color: "#FFFFFF",
                          fontSize: 10,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        In onda
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* OpenSubtitles Search & Download Dialog */}
      <GlassDialog
        open={osDialogOpen}
        onDismissRequest={() => setOsDialogOpen(false)}
        maxWidth={620}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              Cerca Sottotitoli (OpenSubtitles)
            </h2>
            <button
              type="button"
              onClick={() => setOsDialogOpen(false)}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--text-secondary)",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="text"
              className="search-input"
              value={osQuery}
              onChange={(e) => setOsQuery(e.target.value)}
              placeholder="Titolo film o serie..."
              style={{
                flex: 1,
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid var(--surface-border)",
                background: "rgba(255, 255, 255, 0.06)",
                color: "#FFFFFF",
                fontSize: 13,
              }}
            />
            <input
              type="text"
              value={osLangs}
              onChange={(e) => setOsLangs(e.target.value)}
              placeholder="it,en"
              style={{
                width: 90,
                padding: "9px 12px",
                borderRadius: 10,
                border: "1px solid var(--surface-border)",
                background: "rgba(255, 255, 255, 0.06)",
                color: "#FFFFFF",
                fontSize: 13,
              }}
            />
            <button
              type="button"
              onClick={handleSearchOs}
              disabled={osSearching}
              className="tv-focus-pill"
              style={{
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                padding: "9px 16px",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {osSearching ? "Cerco..." : "Cerca"}
            </button>
          </div>

          <div
            style={{
              maxHeight: 320,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            {osResults.length === 0 ? (
              <div
                style={{
                  padding: 24,
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Premi Cerca per trovare sottotitoli disponibili
              </div>
            ) : (
              osResults.map((sub) => (
                <div
                  key={sub.id}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "rgba(255, 255, 255, 0.06)",
                    border: "1px solid var(--surface-border)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {sub.release || sub.file_name || "Sottotitolo"}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      {sub.language} • Download: {sub.download_count}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadOs(sub)}
                    disabled={osDownloadingId === sub.file_id}
                    className="tv-focus-pill"
                    style={{
                      border: "none",
                      background: "var(--accent)",
                      color: "#FFFFFF",
                      padding: "7px 14px",
                      borderRadius: 9,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {osDownloadingId === sub.file_id ? "Carico..." : "Applica"}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </GlassDialog>

      {/* StillWatchingOverlay (after 3 autoplays) */}
      <GlassDialog
        open={stillWatchingOpen}
        onDismissRequest={() => {
          setStillWatchingOpen(false);
          setAutoplayChainCount(0);
        }}
        maxWidth={420}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 14,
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
            Stai ancora guardando?
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
            La riproduzione e stata messa in pausa dopo 3 episodi consecutivi.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
            <button
              type="button"
              onClick={() => {
                setStillWatchingOpen(false);
                setAutoplayChainCount(0);
                if (nextEpisode) playEpisode(nextEpisode, false);
                else sendCmd("play");
              }}
              className="tv-focus-pill"
              style={{
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                padding: "10px 18px",
                borderRadius: 12,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Continua a guardare
            </button>
            <button
              type="button"
              onClick={goBack}
              className="glass-card tv-focus-pill"
              style={{
                padding: "10px 18px",
                borderRadius: 12,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Esci
            </button>
          </div>
        </div>
      </GlassDialog>

      {/* Toast */}
      {toastMsg && (
        <GlassSurface
          accentBorder
          style={{
            position: "absolute",
            top: 76,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 40,
            padding: "8px 16px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 600,
            background: "var(--glass-fill-opaque)",
            pointerEvents: "none",
          }}
        >
          {toastMsg}
        </GlassSurface>
      )}
    </div>
  );
};

function transportBtnStyle(): React.CSSProperties {
  return {
    height: 36,
    padding: "0 14px",
    borderRadius: 999,
    background: "rgba(12, 22, 34, 0.78)",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    color: "#FFFFFF",
    backdropFilter: "blur(14px)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
  };
}

function capsuleBtnStyle(active: boolean): React.CSSProperties {
  return {
    border: "none",
    background: active ? "rgba(var(--accent-rgb), 0.34)" : "transparent",
    color: "#FFFFFF",
    height: 32,
    padding: "0 10px",
    borderRadius: 999,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    cursor: "pointer",
  };
}

const popoverStyle: React.CSSProperties = {
  position: "absolute",
  bottom: 52,
  right: 0,
  minWidth: 190,
  maxHeight: 280,
  overflowY: "auto",
  padding: 6,
  borderRadius: 14,
  background: "var(--glass-fill-opaque)",
  border: "1px solid var(--surface-border)",
  boxShadow: "0 16px 40px rgba(0, 0, 0, 0.65)",
  display: "flex",
  flexDirection: "column",
  gap: 3,
  zIndex: 35,
};

function menuItemStyle(selected: boolean): React.CSSProperties {
  return {
    border: "none",
    background: selected ? "rgba(var(--accent-rgb), 0.25)" : "transparent",
    color: selected ? "#FFFFFF" : "var(--text-secondary)",
    padding: "8px 12px",
    borderRadius: 9,
    fontSize: 13,
    fontWeight: selected ? 700 : 500,
    textAlign: "left",
    cursor: "pointer",
    width: "100%",
  };
}
