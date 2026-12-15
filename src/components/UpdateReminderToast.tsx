import React, { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Download, X } from "lucide-react";
import {
  tauriApi,
  type UpdateInfo,
} from "../api/tauri";

interface UpdateDownloadProgress {
  downloaded_bytes: number;
  total_bytes: number | null;
  percent: number | null;
}

export interface UpdateReminderToastProps {
  visible: boolean;
  onCheckTrigger: boolean;
}

export const UpdateReminderToast: React.FC<UpdateReminderToastProps> = ({
  visible,
  onCheckTrigger,
}) => {
  const checkedRef = useRef(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!onCheckTrigger || checkedRef.current) return;
    checkedRef.current = true;
    Promise.all([
      tauriApi.checkUpdate(),
      tauriApi.getPrefs().catch(() => null),
    ])
      .then(([res, prefs]) => {
        if (res.status === "update_available") {
          const dismissedVer = prefs?.updateBannerDismissedVersion ?? 0;
          if (!res.info.force_update && dismissedVer >= res.info.version_code) {
            return;
          }
          setUpdateInfo(res.info);
        }
      })
      .catch(() => {
        // Silent failure on startup background update check
      });
  }, [onCheckTrigger]);

  useEffect(() => {
    if (!downloading) return;
    let unlisten: (() => void) | undefined;
    listen<UpdateDownloadProgress>("update-download-progress", (e) => {
      setProgress(e.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [downloading]);

  if (!visible || dismissed || !updateInfo) return null;

  const pct = progress?.percent ?? 0;
  const cleanNotes = updateInfo.changelog.replace(/\*\*/g, "").trim();

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    setProgress({ downloaded_bytes: 0, total_bytes: null, percent: 0 });
    try {
      await tauriApi.downloadAndInstallUpdate(updateInfo.download_url);
    } catch (err) {
      setError(`Errore download: ${String(err)}`);
      setDownloading(false);
    }
  };

  const card = (
    <aside
      aria-label="Aggiornamento disponibile"
      className="animate-cascade-in"
      style={
        updateInfo.force_update
          ? {
              width: 400,
              maxWidth: "92vw",
              padding: "20px 22px",
              borderRadius: 18,
              background: "rgba(10, 18, 30, 0.96)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
              border: "1px solid rgba(var(--accent-rgb), 0.55)",
              boxShadow: "0 24px 64px rgba(0, 0, 0, 0.80)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }
          : {
              position: "fixed",
              top: 48,
              right: 20,
              zIndex: 95,
              width: 360,
              padding: "16px 18px",
              borderRadius: 16,
              background: "rgba(10, 18, 30, 0.88)",
              backdropFilter: "blur(18px)",
              WebkitBackdropFilter: "blur(18px)",
              border: "1px solid rgba(var(--accent-rgb), 0.45)",
              boxShadow: "0 18px 48px rgba(0, 0, 0, 0.65)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }
      }
    >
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
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
          }}
        >
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              background: "rgba(var(--accent-rgb), 0.22)",
              border: "1px solid rgba(var(--accent-rgb), 0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--accent-light)",
              flexShrink: 0,
            }}
          >
            <Download size={15} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 13.5,
                fontWeight: 700,
                color: "var(--text-primary)",
                lineHeight: 1.2,
              }}
            >
              Aggiornamento disponibile
            </div>
            <span
              style={{
                display: "inline-block",
                marginTop: 3,
                padding: "1px 7px",
                borderRadius: 9999,
                background: "rgba(var(--accent-rgb), 0.24)",
                color: "var(--accent-light)",
                fontFamily: "var(--font-body)",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              v{updateInfo.version_name}
            </span>
          </div>
        </div>

        {!updateInfo.force_update && !downloading && (
          <button
            type="button"
            aria-label="Chiudi promemoria aggiornamento"
            onClick={() => setDismissed(true)}
            className="tv-focus"
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              background: "rgba(255, 255, 255, 0.05)",
              color: "var(--text-secondary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      <p
        style={{
          margin: 0,
          fontFamily: "var(--font-body)",
          fontSize: 12.5,
          lineHeight: 1.45,
          color: "var(--text-secondary)",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {cleanNotes ||
          "Una nuova versione di WaveStream e pronta per il download."}
      </p>

      {downloading && (
        <div>
          <div
            style={{
              width: "100%",
              height: 6,
              borderRadius: 9999,
              background: "rgba(255, 255, 255, 0.08)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.max(4, Math.min(100, pct))}%`,
                height: "100%",
                borderRadius: 9999,
                background:
                  "linear-gradient(90deg, var(--accent-dark) 0%, var(--accent) 60%, var(--accent-light) 100%)",
                transition: "width 200ms ease",
              }}
            />
          </div>
          <div
            style={{
              marginTop: 5,
              fontFamily: "var(--font-body)",
              fontSize: 11.5,
              color: "var(--text-tertiary)",
            }}
          >
            Download in corso... {pct}%
          </div>
        </div>
      )}

      {error && (
        <div
          style={{
            fontFamily: "var(--font-body)",
            fontSize: 12,
            color: "var(--error)",
          }}
        >
          {error}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
        <button
          type="button"
          disabled={downloading}
          onClick={handleDownload}
          className="tv-focus"
          style={{
            flex: 1,
            padding: "8px 14px",
            borderRadius: 9999,
            border: "none",
            background: "var(--accent)",
            color: "#FFFFFF",
            fontFamily: "var(--font-display)",
            fontSize: 12.5,
            fontWeight: 700,
            cursor: downloading ? "default" : "pointer",
            opacity: downloading ? 0.7 : 1,
          }}
        >
          {downloading ? "Scaricamento..." : "Scarica"}
        </button>

        {!updateInfo.force_update && (
          <>
            <button
              type="button"
              disabled={downloading}
              onClick={() => setDismissed(true)}
              className="tv-focus"
              style={{
                padding: "8px 12px",
                borderRadius: 9999,
                border: "1px solid var(--surface-border-strong)",
                background: "rgba(255, 255, 255, 0.06)",
                color: "var(--text-primary)",
                fontFamily: "var(--font-body)",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: downloading ? "default" : "pointer",
                opacity: downloading ? 0.5 : 1,
              }}
            >
              Rimanda
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => {
                setDismissed(true);
                tauriApi
                  .getPrefs()
                  .then((p) =>
                    tauriApi.updatePrefs({
                      ...p,
                      updateBannerDismissedVersion: updateInfo.version_code,
                    })
                  )
                  .catch(() => {});
              }}
              className="tv-focus"
              style={{
                padding: "8px 12px",
                borderRadius: 9999,
                border: "1px solid var(--surface-border)",
                background: "transparent",
                color: "var(--text-secondary)",
                fontFamily: "var(--font-body)",
                fontSize: 12.5,
                fontWeight: 600,
                cursor: downloading ? "default" : "pointer",
                opacity: downloading ? 0.5 : 1,
              }}
            >
              Non ora
            </button>
          </>
        )}
      </div>
    </aside>
  );

  if (updateInfo.force_update) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1100,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(2, 5, 10, 0.78)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        {card}
      </div>
    );
  }

  return card;
};
