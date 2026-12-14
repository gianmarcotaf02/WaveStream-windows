import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  CheckSquare,
  History,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Channel, Movie, Series, WatchProgress, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  GlassDialog,
  GlassSurface,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

interface HistoryEntry {
  key: string;
  progressIds: number[];
  contentType: "MOVIE" | "SERIES" | "CHANNEL";
  contentId: number;
  title: string;
  subtitle: string;
  posterUrl: string | null;
  progressPercent: number;
  lastWatchedAt: number;
  streamUrl?: string;
}

function tmdbPoster(path?: string | null, fallback?: string | null): string | null {
  if (path) {
    if (path.startsWith("http://") || path.startsWith("https://")) return path;
    return `https://image.tmdb.org/t/p/w342${path.startsWith("/") ? path : `/${path}`}`;
  }
  return fallback || null;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return "";
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return "Adesso";
  if (mins < 60) return `${mins}m fa`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h fa`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}g fa`;
  return new Date(ts).toLocaleDateString("it-IT");
}

export const HistoryScreen: React.FC<NavProps> = ({ navigate, goBack }) => {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [showClearDialog, setShowClearDialog] = useState(false);
  const [showDeleteSelectedDialog, setShowDeleteSelectedDialog] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [history, movies, series, channels] = await Promise.all([
        tauriApi.getHistory(),
        tauriApi.getMovies(undefined, undefined, 2500, 0).catch(() => []),
        tauriApi.getSeries(undefined, undefined, 2500, 0).catch(() => []),
        tauriApi.getChannels(undefined, undefined, 2500, 0).catch(() => []),
      ]);

      const movieMap = new Map<number, Movie>();
      for (const m of movies) movieMap.set(m.id, m);

      const seriesMap = new Map<number, Series>();
      for (const s of series) seriesMap.set(s.id, s);

      const channelMap = new Map<number, Channel>();
      for (const c of channels) channelMap.set(c.id, c);

      const sorted = [...(history as WatchProgress[])].sort(
        (a, b) => b.lastWatchedAt - a.lastWatchedAt
      );

      const built: HistoryEntry[] = [];
      const seenSeries = new Map<number, HistoryEntry>();

      for (const h of sorted) {
        const pct =
          h.duration > 0
            ? Math.min(100, Math.max(0, (h.position / h.duration) * 100))
            : h.isCompleted
              ? 100
              : 0;

        if (h.contentType === "MOVIE") {
          const m = movieMap.get(h.contentId);
          if (!m) continue;
          built.push({
            key: `movie_${h.id}`,
            progressIds: [h.id],
            contentType: "MOVIE",
            contentId: m.id,
            title: m.tmdbTitle || m.cleanName || m.name,
            subtitle: h.isCompleted ? "Film · Visto" : "Film",
            posterUrl: tmdbPoster(m.tmdbPosterPath, m.logoUrl),
            progressPercent: pct,
            lastWatchedAt: h.lastWatchedAt,
          });
        } else if (h.contentType === "SERIES" || h.contentType === "EPISODE") {
          const sid = h.seriesId ?? h.contentId;
          const existing = seenSeries.get(sid);
          if (existing) {
            existing.progressIds.push(h.id);
            continue;
          }
          const s = seriesMap.get(sid);
          if (!s) continue;
          const epLabel =
            h.season != null && h.episode != null
              ? `Serie TV · S${h.season} E${h.episode}`
              : "Serie TV";
          const entry: HistoryEntry = {
            key: `series_${sid}`,
            progressIds: [h.id],
            contentType: "SERIES",
            contentId: sid,
            title: s.tmdbName || s.name,
            subtitle: epLabel,
            posterUrl: tmdbPoster(s.tmdbPosterPath, s.logoUrl),
            progressPercent: pct,
            lastWatchedAt: h.lastWatchedAt,
          };
          seenSeries.set(sid, entry);
          built.push(entry);
        } else if (h.contentType === "CHANNEL") {
          const c = channelMap.get(h.contentId);
          if (!c) continue;
          built.push({
            key: `channel_${h.id}`,
            progressIds: [h.id],
            contentType: "CHANNEL",
            contentId: c.id,
            title: c.name,
            subtitle: c.category || "Canale Live",
            posterUrl: c.logoUrl,
            progressPercent: 0,
            lastWatchedAt: h.lastWatchedAt,
            streamUrl: c.streamUrl,
          });
        }
      }

      setEntries(built);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore nel caricamento della cronologia");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showClearDialog && !showDeleteSelectedDialog) {
        if (selectionMode) {
          setSelectionMode(false);
          setSelectedKeys(new Set());
        } else {
          goBack();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack, selectionMode, showClearDialog, showDeleteSelectedDialog]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedKeys.size === entries.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(entries.map((e) => e.key)));
    }
  };

  const handleDeleteSelected = async () => {
    const idsToDelete: number[] = [];
    for (const e of entries) {
      if (selectedKeys.has(e.key)) {
        idsToDelete.push(...e.progressIds);
      }
    }
    if (idsToDelete.length === 0) return;
    try {
      await tauriApi.deleteHistoryItems(idsToDelete);
      setEntries((prev) => prev.filter((e) => !selectedKeys.has(e.key)));
      setSelectedKeys(new Set());
      setSelectionMode(false);
      setShowDeleteSelectedDialog(false);
    } catch {
      // ignore
    }
  };

  const handleClearAll = async () => {
    try {
      await tauriApi.clearHistory();
      setEntries([]);
      setSelectedKeys(new Set());
      setSelectionMode(false);
      setShowClearDialog(false);
    } catch {
      // ignore
    }
  };

  const handleEntryClick = (entry: HistoryEntry) => {
    if (selectionMode) {
      toggleSelect(entry.key);
      return;
    }
    if (entry.contentType === "CHANNEL") {
      navigate({
        name: "player",
        contentType: "CHANNEL",
        contentId: entry.contentId,
        streamUrl: entry.streamUrl || "",
        title: entry.title,
        logoUrl: entry.posterUrl,
      });
      return;
    }
    navigate({
      name: "details",
      contentType: entry.contentType,
      contentId: entry.contentId,
    });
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
      <WindowTitleBar title="Cronologia" />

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
              <History size={20} />
            </div>

            <div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-display)",
                  fontSize: 24,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                }}
              >
                Cronologia
              </h1>
              <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginTop: 2 }}>
                {entries.length} elementi riprodotti
              </div>
            </div>
          </div>

          {entries.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  setSelectionMode((v) => !v);
                  setSelectedKeys(new Set());
                }}
                className={`glass-surface tv-focus-pill ${
                  selectionMode ? "glass-accent-border" : ""
                }`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 14px",
                  borderRadius: 9999,
                  border: "none",
                  background: selectionMode
                    ? "rgba(var(--accent-rgb), 0.22)"
                    : "var(--glass-fill)",
                  color: "var(--text-primary)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {selectionMode ? <X size={15} /> : <CheckSquare size={15} />}
                <span>{selectionMode ? "Annulla selezione" : "Seleziona"}</span>
              </button>

              {selectionMode && (
                <>
                  <button
                    type="button"
                    onClick={handleSelectAll}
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
                    {selectedKeys.size === entries.length ? (
                      <CheckSquare size={15} color="var(--accent)" />
                    ) : (
                      <Square size={15} />
                    )}
                    <span>
                      {selectedKeys.size === entries.length
                        ? "Deseleziona tutto"
                        : "Seleziona tutto"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={selectedKeys.size === 0}
                    onClick={() => setShowDeleteSelectedDialog(true)}
                    className="glass-surface tv-focus-pill"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 14px",
                      borderRadius: 9999,
                      border: "none",
                      background:
                        selectedKeys.size > 0
                          ? "rgba(255, 107, 94, 0.22)"
                          : "var(--glass-fill)",
                      color: selectedKeys.size > 0 ? "var(--error)" : "var(--text-disabled)",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: selectedKeys.size > 0 ? "pointer" : "not-allowed",
                    }}
                  >
                    <Trash2 size={15} />
                    <span>Elimina ({selectedKeys.size})</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowClearDialog(true)}
                className="glass-surface tv-focus-pill"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 14px",
                  borderRadius: 9999,
                  border: "none",
                  color: "var(--error)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Trash2 size={15} />
                <span>Svuota cronologia</span>
              </button>
            </div>
          )}
        </div>

        {/* Grid */}
        <div style={{ flex: 1, overflowY: "auto", paddingRight: 8 }}>
          {loading ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 16,
              }}
            >
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer"
                  style={{ height: 112, borderRadius: 12 }}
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
                onClick={loadHistory}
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
          ) : entries.length === 0 ? (
            <div
              style={{
                padding: "72px 0",
                textAlign: "center",
                color: "var(--text-tertiary)",
                fontSize: 15,
              }}
            >
              La tua cronologia di visione e vuota.
            </div>
          ) : (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 14,
                paddingBottom: 24,
              }}
            >
              {entries.map((entry) => {
                const selected = selectedKeys.has(entry.key);
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => handleEntryClick(entry)}
                    className={`glass-surface tv-focus ${
                      selected ? "glass-accent-border" : ""
                    }`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      padding: 12,
                      borderRadius: 14,
                      border: selected
                        ? "1px solid var(--accent)"
                        : "1px solid var(--surface-border)",
                      background: selected
                        ? "rgba(var(--accent-rgb), 0.16)"
                        : "var(--glass-fill-dark)",
                      textAlign: "left",
                      cursor: "pointer",
                      position: "relative",
                    }}
                  >
                    <div
                      style={{
                        width: 64,
                        height: 92,
                        borderRadius: 8,
                        overflow: "hidden",
                        background: "var(--surface-2)",
                        flexShrink: 0,
                      }}
                    >
                      {entry.posterUrl && (
                        <img
                          src={entry.posterUrl}
                          alt={entry.title}
                          loading="lazy"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit:
                              entry.contentType === "CHANNEL" ? "contain" : "cover",
                          }}
                        />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontFamily: "var(--font-display)",
                          fontSize: 14,
                          fontWeight: 700,
                          color: "var(--text-primary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {entry.title}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--text-secondary)",
                          marginTop: 4,
                        }}
                      >
                        {entry.subtitle}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-tertiary)",
                          marginTop: 4,
                        }}
                      >
                        {formatRelativeTime(entry.lastWatchedAt)}
                      </div>

                      {entry.progressPercent > 0 && (
                        <div
                          style={{
                            marginTop: 8,
                            height: 3,
                            width: "100%",
                            borderRadius: 9999,
                            background: "rgba(255,255,255,0.12)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${entry.progressPercent}%`,
                              height: "100%",
                              background: "var(--accent)",
                            }}
                          />
                        </div>
                      )}
                    </div>

                    {selectionMode && (
                      <div
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          border: `1px solid ${
                            selected ? "var(--accent)" : "var(--surface-border-strong)"
                          }`,
                          background: selected ? "var(--accent)" : "transparent",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {selected && <Check size={14} color="#FFFFFF" />}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Confirm Delete Selected */}
      <GlassDialog
        open={showDeleteSelectedDialog}
        onDismissRequest={() => setShowDeleteSelectedDialog(false)}
        maxWidth={420}
      >
        <h2
          style={{
            margin: "0 0 10px",
            fontFamily: "var(--font-display)",
            fontSize: 18,
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Elimina selezionati
        </h2>
        <p style={{ margin: "0 0 20px", fontSize: 14, color: "var(--text-secondary)" }}>
          Vuoi rimuovere {selectedKeys.size} elementi dalla cronologia?
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            type="button"
            onClick={() => setShowDeleteSelectedDialog(false)}
            className="glass-surface tv-focus-pill"
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              border: "none",
              color: "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="tv-focus-pill"
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              border: "none",
              background: "var(--error)",
              color: "#FFFFFF",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Elimina
          </button>
        </div>
      </GlassDialog>

      {/* Confirm Clear All */}
      <GlassDialog
        open={showClearDialog}
        onDismissRequest={() => setShowClearDialog(false)}
        maxWidth={420}
      >
        <h2
          style={{
            margin: "0 0 10px",
            fontFamily: "var(--font-display)",
            fontSize: 18,
            fontWeight: 700,
            color: "var(--text-primary)",
          }}
        >
          Svuota cronologia
        </h2>
        <p style={{ margin: "0 0 20px", fontSize: 14, color: "var(--text-secondary)" }}>
          Questa operazione rimuovera tutti gli elementi dalla cronologia del profilo corrente.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button
            type="button"
            onClick={() => setShowClearDialog(false)}
            className="glass-surface tv-focus-pill"
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              border: "none",
              color: "var(--text-primary)",
              cursor: "pointer",
            }}
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="tv-focus-pill"
            style={{
              padding: "8px 16px",
              borderRadius: 9999,
              border: "none",
              background: "var(--error)",
              color: "#FFFFFF",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Svuota tutto
          </button>
        </div>
      </GlassDialog>
    </div>
  );
};
