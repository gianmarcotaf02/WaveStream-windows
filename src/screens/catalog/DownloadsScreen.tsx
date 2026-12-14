import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Download,
  HardDrive,
  Play,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { DownloadTaskInfo, StorageStats, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  GlassSurface,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx <= 1 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export const DownloadsScreen: React.FC<NavProps> = ({ navigate, goBack }) => {
  const [tasks, setTasks] = useState<DownloadTaskInfo[]>([]);
  const [storage, setStorage] = useState<StorageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDownloads = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [list, stats] = await Promise.all([
        tauriApi.getDownloads(),
        tauriApi.getStorageStats().catch(() => null),
      ]);
      setTasks(list || []);
      if (stats) setStorage(stats);
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : "Errore nel caricamento dei download");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDownloads();
  }, [loadDownloads]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") goBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack]);

  const activeTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.state === "queued" || t.state === "downloading" || t.state === "failed"
      ),
    [tasks]
  );

  const completedTasks = useMemo(
    () => tasks.filter((t) => t.state === "completed"),
    [tasks]
  );

  const hasRunning = useMemo(
    () => tasks.some((t) => t.state === "queued" || t.state === "downloading"),
    [tasks]
  );

  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => {
      loadDownloads(true);
    }, 1500);
    return () => clearInterval(timer);
  }, [hasRunning, loadDownloads]);

  const handleCancel = async (id: string) => {
    try {
      await tauriApi.cancelDownload(id);
      await loadDownloads(true);
    } catch {
      // ignore
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await tauriApi.deleteDownload(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      const stats = await tauriApi.getStorageStats().catch(() => null);
      if (stats) setStorage(stats);
    } catch {
      // ignore
    }
  };

  const handlePlayOffline = (task: DownloadTaskInfo) => {
    navigate({
      name: "player",
      contentType: "MOVIE",
      contentId: 0,
      streamUrl: task.output_path,
      title: task.title,
    });
  };

  const totalDownloadBytes =
    storage?.downloadsSizeBytes ??
    completedTasks.reduce(
      (sum, t) => sum + (t.total_bytes || t.downloaded_bytes || 0),
      0
    );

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
      <WindowTitleBar title="Download" />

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
              <Download size={20} />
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
                Download
              </h1>
              <div style={{ fontSize: 12, color: "var(--text-tertiary)", marginTop: 2 }}>
                Contenuti disponibili anche offline
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <GlassSurface
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 14px",
                borderRadius: 9999,
              }}
            >
              <HardDrive size={15} color="var(--accent)" />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                }}
              >
                Spazio occupato: {formatBytes(totalDownloadBytes)}
              </span>
            </GlassSurface>

            <button
              type="button"
              onClick={() => loadDownloads()}
              aria-label="Aggiorna"
              className="glass-surface tv-focus-pill"
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                border: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflowY: "auto", paddingRight: 8 }}>
          {loading ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer"
                  style={{ height: 84, borderRadius: 14 }}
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
                onClick={() => loadDownloads()}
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
          ) : tasks.length === 0 ? (
            <div
              style={{
                padding: "72px 0",
                textAlign: "center",
                color: "var(--text-tertiary)",
                fontSize: 15,
              }}
            >
              Nessun download presente. Scarica un film o un episodio dalla scheda dettagli.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 28, paddingBottom: 24 }}>
              {/* Active / Queued / Failed */}
              {activeTasks.length > 0 && (
                <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 17,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Download in corso ({activeTasks.length})
                  </h2>

                  {activeTasks.map((t) => {
                    const pct = Math.min(100, Math.max(0, t.progress_percent || 0));
                    const stateLabel =
                      t.state === "queued"
                        ? "In coda"
                        : t.state === "downloading"
                          ? `In download · ${pct.toFixed(0)}%`
                          : "Errore";

                    return (
                      <GlassSurface
                        key={t.id}
                        style={{
                          padding: "14px 18px",
                          borderRadius: 14,
                          background: "var(--glass-fill-dark)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 16,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontFamily: "var(--font-display)",
                              fontSize: 15,
                              fontWeight: 700,
                              color: "var(--text-primary)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {t.title}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              marginTop: 4,
                              fontSize: 12,
                              color:
                                t.state === "failed"
                                  ? "var(--error)"
                                  : "var(--text-secondary)",
                            }}
                          >
                            <span>{stateLabel}</span>
                            {t.downloaded_bytes > 0 && (
                              <span style={{ color: "var(--text-tertiary)" }}>
                                {formatBytes(t.downloaded_bytes)}
                                {t.total_bytes ? ` / ${formatBytes(t.total_bytes)}` : ""}
                              </span>
                            )}
                          </div>

                          {t.error && (
                            <div
                              style={{
                                marginTop: 4,
                                fontSize: 12,
                                color: "var(--error)",
                              }}
                            >
                              {t.error}
                            </div>
                          )}

                          {t.state !== "failed" && (
                            <div
                              style={{
                                marginTop: 10,
                                height: 4,
                                width: "100%",
                                borderRadius: 9999,
                                background: "rgba(255,255,255,0.12)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: "100%",
                                  background: "var(--accent)",
                                  transition: "width 250ms ease",
                                }}
                              />
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            t.state === "failed"
                              ? handleDelete(t.id)
                              : handleCancel(t.id)
                          }
                          aria-label="Annulla download"
                          className="glass-surface tv-focus-pill"
                          style={{
                            padding: "8px 14px",
                            borderRadius: 9999,
                            border: "none",
                            color: "var(--error)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          <X size={15} />
                          <span>{t.state === "failed" ? "Rimuovi" : "Annulla"}</span>
                        </button>
                      </GlassSurface>
                    );
                  })}
                </section>
              )}

              {/* Completed */}
              {completedTasks.length > 0 && (
                <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 17,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Download completati ({completedTasks.length})
                  </h2>

                  {completedTasks.map((t) => (
                    <GlassSurface
                      key={t.id}
                      style={{
                        padding: "14px 18px",
                        borderRadius: 14,
                        background: "var(--glass-fill-dark)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 16,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 15,
                            fontWeight: 700,
                            color: "var(--text-primary)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t.title}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--text-tertiary)",
                            marginTop: 4,
                          }}
                        >
                          {formatBytes(t.total_bytes || t.downloaded_bytes)} · Pronto offline
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => handlePlayOffline(t)}
                          className="tv-focus-pill"
                          style={{
                            padding: "8px 16px",
                            borderRadius: 9999,
                            border: "none",
                            background: "var(--accent)",
                            color: "#FFFFFF",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          <Play size={14} fill="#FFFFFF" />
                          <span>Riproduci offline</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDelete(t.id)}
                          aria-label={`Elimina ${t.title}`}
                          className="glass-surface tv-focus-pill"
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: "50%",
                            border: "none",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--error)",
                            cursor: "pointer",
                          }}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </GlassSurface>
                  ))}
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
