import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CalendarClock, Radio, RefreshCw, Tv } from "lucide-react";
import { AuroraBackground, GlassSurface, WaveForm, WindowTitleBar } from "../../components";
import { Channel, EpgProgram, tauriApi } from "../../api/tauri";
import { NavProps } from "../../navigation/routes";

const CHANNEL_COL_WIDTH = 200;
const ROW_HEIGHT = 76;
const HEADER_HEIGHT = 48;
const PX_PER_MINUTE = 3; // 180px per hour, 1080px for 6 hours
const TIMELINE_HOURS = 6;
const TIMELINE_MINUTES = TIMELINE_HOURS * 60;
const TIMELINE_WIDTH = TIMELINE_MINUTES * PX_PER_MINUTE;
const EPG_PAGE_SIZE = 120;

export interface EPGScreenProps extends Partial<NavProps> {
  embedded?: boolean;
  channels?: Channel[];
  onChannelClick?: (channel: Channel, currentProgram?: EpgProgram | null) => void;
}

function formatTimeHm(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
}

function floorToHalfHour(ms: number): number {
  const step = 30 * 60 * 1000;
  return Math.floor(ms / step) * step;
}

export const EPGScreen: React.FC<EPGScreenProps> = ({
  navigate,
  goBack,
  embedded = false,
  channels: externalChannels,
  onChannelClick,
}) => {
  const [channels, setChannels] = useState<Channel[]>(externalChannels ?? []);
  const [visibleCount, setVisibleCount] = useState<number>(EPG_PAGE_SIZE);
  const [standaloneOffset, setStandaloneOffset] = useState<number>(0);
  const [hasMoreStandalone, setHasMoreStandalone] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [programsMap, setProgramsMap] = useState<Record<number, EpgProgram[]>>({});
  const [loading, setLoading] = useState<boolean>(!externalChannels);
  const [refreshingEpg, setRefreshingEpg] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [windowStartMs, setWindowStartMs] = useState<number>(() =>
    floorToHalfHour(Date.now() - 30 * 60 * 1000)
  );
  const [hoveredProgram, setHoveredProgram] = useState<EpgProgram | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fetchedIdsRef = useRef<Set<number>>(new Set());
  const fetchedWindowRef = useRef<string>("");

  const windowEndMs = windowStartMs + TIMELINE_MINUTES * 60 * 1000;

  // Keep current time updated every 30s
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Load channels if not provided by parent
  useEffect(() => {
    if (externalChannels) {
      setChannels(externalChannels);
      setVisibleCount(EPG_PAGE_SIZE);
      setStandaloneOffset(0);
      setHasMoreStandalone(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    tauriApi
      .getChannels(undefined, undefined, EPG_PAGE_SIZE, 0)
      .then((list) => {
        if (!cancelled) {
          setChannels(list.filter((c) => !c.isHidden));
          setStandaloneOffset(list.length);
          setHasMoreStandalone(list.length === EPG_PAGE_SIZE);
          setVisibleCount(EPG_PAGE_SIZE);
        }
      })
      .catch((err) => {
        console.error("EPGScreen getChannels error:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [externalChannels]);

  const visibleChannels = useMemo(
    () => (externalChannels ? channels.slice(0, visibleCount) : channels),
    [externalChannels, channels, visibleCount]
  );

  const hasMore = externalChannels
    ? visibleCount < channels.length
    : hasMoreStandalone;

  const handleLoadMore = useCallback(async () => {
    if (externalChannels) {
      setVisibleCount((prev) => prev + EPG_PAGE_SIZE);
      return;
    }
    if (loadingMore || !hasMoreStandalone) return;
    setLoadingMore(true);
    try {
      const list = await tauriApi.getChannels(
        undefined,
        undefined,
        EPG_PAGE_SIZE,
        standaloneOffset
      );
      const visible = list.filter((c) => !c.isHidden);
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
      setStandaloneOffset((prev) => prev + list.length);
      setHasMoreStandalone(list.length === EPG_PAGE_SIZE);
    } catch (err) {
      console.error("EPGScreen loadMore error:", err);
    } finally {
      setLoadingMore(false);
    }
  }, [externalChannels, loadingMore, hasMoreStandalone, standaloneOffset]);

  // Load EPG programs for visible channels within window
  const loadPrograms = useCallback(
    async (
      targetChannels: Channel[],
      fromMs: number,
      toMs: number,
      forceReset = false
    ) => {
      const windowKey = `${fromMs}-${toMs}`;
      const windowChanged = fetchedWindowRef.current !== windowKey;
      if (forceReset || windowChanged) {
        fetchedWindowRef.current = windowKey;
        fetchedIdsRef.current = new Set();
        if (targetChannels.length === 0) {
          setProgramsMap({});
          return;
        }
      }

      const toFetch = targetChannels.filter(
        (ch) => !fetchedIdsRef.current.has(ch.id)
      );
      if (toFetch.length === 0) return;

      const nextMap: Record<number, EpgProgram[]> = {};
      const batchSize = 12;
      for (let i = 0; i < toFetch.length; i += batchSize) {
        const batch = toFetch.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map(async (ch) => {
            try {
              const progs = await tauriApi.getEpgPrograms(ch.id, fromMs, toMs);
              return { id: ch.id, progs };
            } catch {
              return { id: ch.id, progs: [] as EpgProgram[] };
            }
          })
        );
        for (const r of results) {
          fetchedIdsRef.current.add(r.id);
          nextMap[r.id] = r.progs;
        }
      }

      if (forceReset || windowChanged) {
        setProgramsMap(nextMap);
      } else {
        setProgramsMap((prev) => ({ ...prev, ...nextMap }));
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    if (visibleChannels.length === 0) return;
    loadPrograms(visibleChannels, windowStartMs, windowEndMs).then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, [visibleChannels, windowStartMs, windowEndMs, loadPrograms]);

  const timeMarkers = useMemo(() => {
    const markers: { timeMs: number; label: string; x: number }[] = [];
    const totalSteps = TIMELINE_MINUTES / 30;
    for (let i = 0; i <= totalSteps; i++) {
      const timeMs = windowStartMs + i * 30 * 60 * 1000;
      markers.push({
        timeMs,
        label: formatTimeHm(timeMs),
        x: i * 30 * PX_PER_MINUTE,
      });
    }
    return markers;
  }, [windowStartMs]);

  const nowOffsetPx = useMemo(() => {
    const diffMin = (nowMs - windowStartMs) / 60_000;
    return diffMin * PX_PER_MINUTE;
  }, [nowMs, windowStartMs]);

  const isNowInWindow = nowOffsetPx >= 0 && nowOffsetPx <= TIMELINE_WIDTH;

  const scrollToNow = useCallback(() => {
    const targetStart = floorToHalfHour(Date.now() - 30 * 60 * 1000);
    setWindowStartMs(targetStart);
    if (scrollRef.current) {
      const diffMin = (Date.now() - targetStart) / 60_000;
      const x = Math.max(0, diffMin * PX_PER_MINUTE - 160);
      scrollRef.current.scrollTo({ left: x, behavior: "smooth" });
    }
  }, []);

  const handleRefreshEpg = async () => {
    setRefreshingEpg(true);
    try {
      await tauriApi.refreshEpg(undefined, true);
      await loadPrograms(visibleChannels, windowStartMs, windowEndMs, true);
    } catch (err) {
      console.error("refreshEpg error:", err);
    } finally {
      setRefreshingEpg(false);
    }
  };

  const handleOpenChannel = (channel: Channel) => {
    const progs = programsMap[channel.id] ?? [];
    const currentProg =
      progs.find((p) => p.startTime <= nowMs && p.endTime > nowMs) ?? null;

    if (onChannelClick) {
      onChannelClick(channel, currentProg);
      return;
    }

    navigate?.({
      name: "player",
      contentType: "CHANNEL",
      contentId: channel.id,
      streamUrl: channel.streamUrl,
      title: channel.name,
      subtitle: currentProg?.title ?? channel.category ?? null,
      logoUrl: channel.logoUrl,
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
      {!embedded && <AuroraBackground />}
      {!embedded && <WindowTitleBar title="Guida TV (EPG)" />}

      {/* Top Toolbar */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: embedded ? "0 0 12px 0" : "16px 24px 12px 24px",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {!embedded && goBack && (
            <button
              type="button"
              onClick={goBack}
              className="glass-card tv-focus-pill"
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
              }}
              aria-label="Indietro"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: embedded ? 18 : 22,
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              Guida TV (EPG)
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                color: "var(--text-secondary)",
              }}
            >
              Timeline 6 ore ({formatTimeHm(windowStartMs)} - {formatTimeHm(windowEndMs)})
            </p>
          </div>
        </div>

        {/* Window & EPG actions */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={() => setWindowStartMs((prev) => prev - 2 * 60 * 60 * 1000)}
            className="glass-card tv-focus-pill"
            style={{ padding: "8px 12px", fontSize: 12, fontWeight: 600 }}
          >
            -2h
          </button>
          <button
            type="button"
            onClick={scrollToNow}
            className="glass-card tv-focus-pill"
            style={{
              padding: "8px 14px",
              fontSize: 12,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <CalendarClock size={14} style={{ color: "var(--accent)" }} />
            Adesso
          </button>
          <button
            type="button"
            onClick={() => setWindowStartMs((prev) => prev + 2 * 60 * 60 * 1000)}
            className="glass-card tv-focus-pill"
            style={{ padding: "8px 12px", fontSize: 12, fontWeight: 600 }}
          >
            +2h
          </button>
          <button
            type="button"
            onClick={handleRefreshEpg}
            disabled={refreshingEpg}
            className="glass-card tv-focus-pill"
            style={{
              padding: "8px 14px",
              fontSize: 12,
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <RefreshCw
              size={14}
              style={{
                animation: refreshingEpg ? "spin 1s linear infinite" : undefined,
              }}
            />
            {refreshingEpg ? "Aggiorno..." : "Aggiorna EPG"}
          </button>
        </div>
      </div>

      {/* Hovered program info strip */}
      {hoveredProgram && (
        <GlassSurface
          style={{
            position: "relative",
            zIndex: 10,
            margin: embedded ? "0 0 10px 0" : "0 24px 10px 24px",
            padding: "10px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: "var(--accent)",
                }}
              >
                {formatTimeHm(hoveredProgram.startTime)} - {formatTimeHm(hoveredProgram.endTime)}
              </span>
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {hoveredProgram.title}
              </span>
            </div>
            {hoveredProgram.description && (
              <p
                style={{
                  margin: "3px 0 0 0",
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {hoveredProgram.description}
              </p>
            )}
          </div>
        </GlassSurface>
      )}

      {/* Main EPG Grid */}
      <div
        style={{
          position: "relative",
          zIndex: 5,
          flex: 1,
          minHeight: 0,
          margin: embedded ? 0 : "0 24px 20px 24px",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--surface-border)",
          background: "rgba(6, 14, 22, 0.72)",
          backdropFilter: "blur(14px)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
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
              Caricamento guida programmi...
            </span>
          </div>
        ) : visibleChannels.length === 0 ? (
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
            <Tv size={36} style={{ opacity: 0.5 }} />
            <span style={{ fontSize: 14 }}>Nessun canale disponibile per l'EPG</span>
          </div>
        ) : (
          <div
            ref={scrollRef}
            style={{
              flex: 1,
              overflow: "auto",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "relative",
                width: CHANNEL_COL_WIDTH + TIMELINE_WIDTH,
                minHeight: HEADER_HEIGHT + visibleChannels.length * ROW_HEIGHT,
              }}
            >
              {/* Sticky Time Header */}
              <div
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 20,
                  height: HEADER_HEIGHT,
                  display: "flex",
                  background: "rgba(8, 17, 26, 0.96)",
                  borderBottom: "1px solid var(--surface-border)",
                }}
              >
                {/* Sticky Top-Left Corner */}
                <div
                  style={{
                    position: "sticky",
                    left: 0,
                    zIndex: 25,
                    width: CHANNEL_COL_WIDTH,
                    minWidth: CHANNEL_COL_WIDTH,
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    padding: "0 14px",
                    background: "rgba(8, 17, 26, 0.98)",
                    borderRight: "1px solid var(--surface-border)",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "var(--text-secondary)",
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  Canali ({visibleChannels.length}
                  {externalChannels && channels.length > visibleChannels.length
                    ? ` / ${channels.length}`
                    : ""}
                  )
                </div>

                {/* Time ruler */}
                <div
                  style={{
                    position: "relative",
                    width: TIMELINE_WIDTH,
                    height: "100%",
                  }}
                >
                  {timeMarkers.map((m) => (
                    <div
                      key={m.timeMs}
                      style={{
                        position: "absolute",
                        left: m.x,
                        top: 0,
                        bottom: 0,
                        borderLeft: "1px solid rgba(230, 245, 255, 0.08)",
                        paddingLeft: 8,
                        display: "flex",
                        alignItems: "center",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--text-secondary)",
                      }}
                    >
                      {m.label}
                    </div>
                  ))}

                  {/* Current time dot on header */}
                  {isNowInWindow && (
                    <div
                      style={{
                        position: "absolute",
                        left: nowOffsetPx - 5,
                        bottom: -5,
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: "var(--live-red)",
                        boxShadow: "0 0 8px rgba(232, 17, 45, 0.8)",
                        zIndex: 30,
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Vertical Current Time Red Line */}
              {isNowInWindow && (
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: CHANNEL_COL_WIDTH + nowOffsetPx,
                    top: HEADER_HEIGHT,
                    bottom: 0,
                    width: 2,
                    background: "var(--live-red)",
                    boxShadow: "0 0 10px rgba(232, 17, 45, 0.65)",
                    zIndex: 15,
                    pointerEvents: "none",
                  }}
                />
              )}

              {/* Channel Rows */}
              {visibleChannels.map((ch) => {
                const progs = programsMap[ch.id] ?? [];
                return (
                  <div
                    key={ch.id}
                    style={{
                      display: "flex",
                      height: ROW_HEIGHT,
                      borderBottom: "1px solid rgba(230, 245, 255, 0.06)",
                    }}
                  >
                    {/* Sticky Channel Column (200px) */}
                    <button
                      type="button"
                      onClick={() => handleOpenChannel(ch)}
                      className="tv-focus-pill"
                      style={{
                        position: "sticky",
                        left: 0,
                        zIndex: 12,
                        width: CHANNEL_COL_WIDTH,
                        minWidth: CHANNEL_COL_WIDTH,
                        height: "100%",
                        border: "none",
                        borderRight: "1px solid var(--surface-border)",
                        background: "rgba(10, 20, 32, 0.94)",
                        color: "var(--text-primary)",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "0 12px",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <div
                        style={{
                          width: 38,
                          height: 38,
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
                            loading="lazy"
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "contain",
                              padding: 3,
                            }}
                          />
                        ) : (
                          <Radio size={16} style={{ color: "var(--text-tertiary)" }} />
                        )}
                      </div>
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ch.name}
                      </span>
                    </button>

                    {/* Programs Timeline Track */}
                    <div
                      style={{
                        position: "relative",
                        width: TIMELINE_WIDTH,
                        height: "100%",
                      }}
                    >
                      {/* Half-hour vertical guide lines */}
                      {timeMarkers.map((m) => (
                        <div
                          key={m.timeMs}
                          style={{
                            position: "absolute",
                            left: m.x,
                            top: 0,
                            bottom: 0,
                            borderLeft: "1px solid rgba(230, 245, 255, 0.04)",
                            pointerEvents: "none",
                          }}
                        />
                      ))}

                      {progs.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => handleOpenChannel(ch)}
                          style={{
                            position: "absolute",
                            left: 4,
                            right: 4,
                            top: 6,
                            bottom: 6,
                            borderRadius: 8,
                            border: "1px solid rgba(230, 245, 255, 0.05)",
                            background: "rgba(255, 255, 255, 0.03)",
                            color: "var(--text-hint)",
                            fontSize: 12,
                            textAlign: "left",
                            padding: "0 14px",
                            cursor: "pointer",
                          }}
                        >
                          Nessuna programmazione disponibile — clicca per guardare il canale
                        </button>
                      ) : (
                        progs.map((prog) => {
                          const clampedStart = Math.max(prog.startTime, windowStartMs);
                          const clampedEnd = Math.min(prog.endTime, windowEndMs);
                          if (clampedEnd <= clampedStart) return null;

                          const leftPx = ((clampedStart - windowStartMs) / 60_000) * PX_PER_MINUTE;
                          const widthPx = Math.max(
                            24,
                            ((clampedEnd - clampedStart) / 60_000) * PX_PER_MINUTE - 3
                          );
                          const isLiveNow = prog.startTime <= nowMs && prog.endTime > nowMs;

                          return (
                            <button
                              key={`${prog.id}-${prog.startTime}`}
                              type="button"
                              onClick={() => handleOpenChannel(ch)}
                              onMouseEnter={() => setHoveredProgram(prog)}
                              onMouseLeave={() =>
                                setHoveredProgram((curr) => (curr?.id === prog.id ? null : curr))
                              }
                              className="tv-focus-pill"
                              style={{
                                position: "absolute",
                                left: leftPx,
                                top: 6,
                                bottom: 6,
                                width: widthPx,
                                borderRadius: 10,
                                border: isLiveNow
                                  ? "1px solid rgba(var(--accent-rgb), 0.7)"
                                  : "1px solid rgba(230, 245, 255, 0.09)",
                                background: isLiveNow
                                  ? "rgba(var(--accent-rgb), 0.22)"
                                  : "rgba(255, 255, 255, 0.06)",
                                color: "var(--text-primary)",
                                padding: "6px 10px",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "center",
                                alignItems: "flex-start",
                                textAlign: "left",
                                overflow: "hidden",
                                cursor: "pointer",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  width: "100%",
                                }}
                              >
                                {isLiveNow && (
                                  <span
                                    style={{
                                      width: 6,
                                      height: 6,
                                      borderRadius: "50%",
                                      background: "var(--live-red)",
                                      flexShrink: 0,
                                    }}
                                  />
                                )}
                                <span
                                  style={{
                                    fontSize: 12,
                                    fontWeight: 700,
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    width: "100%",
                                  }}
                                >
                                  {prog.title}
                                </span>
                              </div>
                              <span
                                style={{
                                  fontSize: 11,
                                  color: "var(--text-secondary)",
                                  marginTop: 2,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {formatTimeHm(prog.startTime)} - {formatTimeHm(prog.endTime)}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
              {hasMore && (
                <div
                  style={{
                    position: "sticky",
                    left: 0,
                    padding: "14px 20px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="glass-card tv-focus-pill"
                    style={{
                      padding: "10px 20px",
                      borderRadius: 12,
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--text-primary)",
                      cursor: loadingMore ? "default" : "pointer",
                      opacity: loadingMore ? 0.65 : 1,
                    }}
                  >
                    {loadingMore
                      ? "Caricamento..."
                      : externalChannels
                      ? "Carica altri canali"
                      : "Carica altri"}
                  </button>
                  {externalChannels && (
                    <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      Mostrati {visibleChannels.length} di {channels.length}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
