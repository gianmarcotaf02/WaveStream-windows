import React, { useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { SyncProgressEvent, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  GlassSurface,
  WaveForm,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface LoadingScreenProps {
  nav: NavProps;
}

interface CuriosityItem {
  id: number;
  categoria: string;
  titolo: string;
  curiosita: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ nav }) => {
  const [percent, setPercent] = useState(5);
  const [stageMessage, setStageMessage] = useState(
    "Preparazione del catalogo..."
  );
  const [playlistLabel, setPlaylistLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [curiosities, setCuriosities] = useState<CuriosityItem[]>([]);
  const [curiosityIndex, setCuriosityIndex] = useState(0);
  const [prevCuriosity, setPrevCuriosity] = useState<CuriosityItem | null>(
    null
  );
  const triviaTimerRef = useRef<number | null>(null);
  const prevIndexRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  // Load curiosities.json
  useEffect(() => {
    fetch("/assets/curiosities.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: CuriosityItem[]) => {
        if (Array.isArray(data) && data.length > 0) {
          setCuriosities(data);
          setCuriosityIndex(Math.floor(Math.random() * data.length));
        }
      })
      .catch(() => {});
  }, []);

  // Rotate curiosity every 7 seconds
  useEffect(() => {
    if (curiosities.length <= 1) return;
    const timer = window.setInterval(() => {
      setCuriosityIndex((prev) => (prev + 1) % curiosities.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [curiosities.length]);

  useEffect(() => {
    if (curiosities.length === 0) return;
    if (prevIndexRef.current !== null && prevIndexRef.current !== curiosityIndex) {
      const outgoing = curiosities[prevIndexRef.current] ?? null;
      if (outgoing) {
        if (triviaTimerRef.current !== null) {
          window.clearTimeout(triviaTimerRef.current);
        }
        setPrevCuriosity(outgoing);
        triviaTimerRef.current = window.setTimeout(() => {
          setPrevCuriosity(null);
          triviaTimerRef.current = null;
        }, 600);
      }
    }
    prevIndexRef.current = curiosityIndex;
  }, [curiosityIndex, curiosities]);

  useEffect(() => {
    return () => {
      if (triviaTimerRef.current !== null) {
        window.clearTimeout(triviaTimerRef.current);
      }
    };
  }, []);

  const runSync = async () => {
    if (completedRef.current) return;
    setError(null);
    setPercent(5);
    setStageMessage("Preparazione catalogo...");

    let unlisten: (() => void) | undefined;
    try {
      unlisten = await tauriApi.onSyncProgress((ev: SyncProgressEvent) => {
        if (ev.playlistName) {
          setPlaylistLabel(ev.playlistName);
        } else if (ev.stage !== "playlists") {
          setPlaylistLabel(null);
        }
        if (ev.message) {
          setStageMessage(ev.message);
        }
        if (typeof ev.percent === "number") {
          setPercent((prev) => Math.max(prev, Math.min(100, ev.percent)));
        }
      });

      const res = await tauriApi.runLoadingPipeline(false);
      if (!res.hasPlaylists) {
        if (!completedRef.current) {
          completedRef.current = true;
          nav.replace({ name: "setup" });
        }
        return;
      }

      setPercent(100);
      setStageMessage("Catalogo pronto!");

      if (!completedRef.current) {
        completedRef.current = true;
        window.setTimeout(() => {
          nav.replace({ name: "main", initialTab: "HOME" });
        }, 320);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      unlisten?.();
    }
  };

  useEffect(() => {
    runSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentCuriosity =
    curiosities.length > 0 ? curiosities[curiosityIndex] : null;

  const renderCuriosityCard = (item: CuriosityItem) => (
    <GlassSurface
      style={{
        width: "100%",
        padding: "18px 24px",
        borderRadius: 18,
        background: "rgba(12, 26, 40, 0.60)",
        border: "1px solid var(--surface-border)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 8,
          color: "var(--accent-light)",
          fontFamily: "var(--font-body)",
          fontSize: 12,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
        }}
      >
        <Sparkles size={14} />
        <span>
          Lo sapevi? • {item.categoria} • {item.titolo}
        </span>
      </div>
      <p
        style={{
          margin: 0,
          fontFamily: "var(--font-body)",
          fontSize: 13.5,
          lineHeight: 1.55,
          color: "var(--text-secondary)",
        }}
      >
        {item.curiosita}
      </p>
    </GlassSurface>
  );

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

      <div style={{ position: "relative", zIndex: 20 }}>
        <WindowTitleBar
          style={{
            background: "transparent",
            borderBottom: "none",
            backdropFilter: "none",
          }}
        />
      </div>

      <main
        style={{
          position: "relative",
          zIndex: 5,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 48px 56px",
          gap: 28,
        }}
      >
        <WaveForm width={260} height={92} />

        <div style={{ textAlign: "center", maxWidth: 560 }}>
          <h1
            style={{
              margin: 0,
              fontFamily: "var(--font-display)",
              fontSize: 28,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            {playlistLabel ? `Caricamento ${playlistLabel}` : "Caricamento in corso"}
          </h1>
          <p
            style={{
              margin: "8px 0 0",
              fontFamily: "var(--font-body)",
              fontSize: 14,
              color: "var(--text-secondary)",
            }}
          >
            {stageMessage}
          </p>
        </div>

        {/* Aurora Progress Bar */}
        <div style={{ width: "100%", maxWidth: 480 }}>
          <div
            style={{
              width: "100%",
              height: 8,
              borderRadius: 9999,
              background: "rgba(255, 255, 255, 0.08)",
              overflow: "hidden",
              border: "1px solid var(--surface-border)",
            }}
          >
            <div
              style={{
                width: `${Math.max(4, Math.min(100, percent))}%`,
                height: "100%",
                borderRadius: 9999,
                background:
                  "linear-gradient(90deg, var(--accent-dark) 0%, var(--accent) 55%, var(--accent-light) 100%)",
                boxShadow: "0 0 18px rgba(var(--accent-rgb), 0.65)",
                transition: "width 280ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
          </div>
          <div
            style={{
              marginTop: 8,
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "var(--font-body)",
              fontSize: 12,
              color: "var(--text-tertiary)",
            }}
          >
            <span>Sincronizzazione</span>
            <span>{Math.round(percent)}%</span>
          </div>
        </div>

        {/* Error Recovery */}
        {error && (
          <GlassSurface
            style={{
              maxWidth: 520,
              padding: "16px 20px",
              borderRadius: 16,
              border: "1px solid rgba(255, 107, 94, 0.45)",
              background: "rgba(255, 107, 94, 0.10)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-body)",
                fontSize: 13,
                color: "var(--error)",
              }}
            >
              Errore durante la sincronizzazione: {error}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                onClick={runSync}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 16px",
                  borderRadius: 9999,
                  border: "none",
                  background: "var(--accent)",
                  color: "#FFFFFF",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <RefreshCw size={14} />
                <span>Riprova</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  completedRef.current = true;
                  nav.replace({ name: "main", initialTab: "HOME" });
                }}
                style={{
                  padding: "8px 16px",
                  borderRadius: 9999,
                  border: "1px solid var(--surface-border)",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-body)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Entra comunque
              </button>
            </div>
          </GlassSurface>
        )}

        {/* Curiosity Card */}
        {currentCuriosity && (
          <div
            style={{
              position: "relative",
              width: "100%",
              maxWidth: 620,
            }}
          >
            {prevCuriosity && (
              <div
                key={`exit-${prevCuriosity.id}`}
                className="trivia-card-exit"
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                }}
              >
                {renderCuriosityCard(prevCuriosity)}
              </div>
            )}
            <div
              key={`enter-${currentCuriosity.id}-${curiosityIndex}`}
              className="trivia-card-enter"
            >
              {renderCuriosityCard(currentCuriosity)}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default LoadingScreen;
