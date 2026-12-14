import React, { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  Download,
  FileText,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  tauriApi,
  type StorageStats,
  type UpdateCheckResult,
} from "../../../api/tauri";
import { GlassDialog } from "../../../components";
import { GlassButton, SectionCard, StatusBanner } from "../SettingsShared";
import { APP_VERSION, formatBytes } from "../SettingsTypes";

interface UpdateDownloadProgress {
  downloaded_bytes: number;
  total_bytes: number | null;
  percent: number | null;
}

export const StorageSection: React.FC = () => {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error" | "info"; message: string } | null>(
    null
  );

  const loadStats = async () => {
    try {
      const res = await tauriApi.getStorageStats();
      setStats(res);
    } catch (err) {
      setStatus({ type: "error", message: `Errore lettura archiviazione: ${String(err)}` });
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const handleClearCache = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await tauriApi.clearCache();
      await loadStats();
      setStatus({ type: "success", message: "Cache API, immagini ed EPG svuotata." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore pulizia cache: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const destPath = await saveDialog({
        title: "Esporta backup WaveStream",
        defaultPath: "wavestream-backup.json",
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (!destPath) {
        setBusy(false);
        return;
      }
      const savedPath = await tauriApi.exportBackup(destPath);
      await loadStats();
      setStatus({ type: "success", message: `Backup esportato in: ${savedPath}` });
    } catch (err) {
      setStatus({ type: "error", message: `Errore esportazione backup: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const selected = await openDialog({
        title: "Importa backup WaveStream",
        multiple: false,
        filters: [{ name: "JSON Backup", extensions: ["json"] }],
      });
      if (!selected || typeof selected !== "string") {
        setBusy(false);
        return;
      }
      const res = await tauriApi.importBackup(selected);
      await loadStats();
      setStatus({
        type: "success",
        message: `Backup importato: ${res.profileCount} profili, ${res.playlistCount} playlist, ${res.favoriteCount} preferiti, ${res.watchProgressCount} avanzamenti, ${res.customGroupCount} liste.`,
      });
    } catch (err) {
      setStatus({ type: "error", message: `Errore importazione backup: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Utilizzo spazio su disco"
        description="Dettaglio dei dati locali salvati da WaveStream su Windows."
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          <StorageTile label="Database locale" value={stats ? formatBytes(stats.dbSizeBytes) : "..."} />
          <StorageTile
            label="Cache API"
            value={stats ? formatBytes(stats.apiCacheSizeBytes) : "..."}
          />
          <StorageTile
            label="Sottotitoli"
            value={stats ? formatBytes(stats.subtitlesSizeBytes) : "..."}
          />
          <StorageTile
            label="Download offline"
            value={stats ? formatBytes(stats.downloadsSizeBytes) : "..."}
          />
          <StorageTile
            label="Backup locali"
            value={stats ? formatBytes(stats.backupsSizeBytes) : "..."}
          />
          <StorageTile
            label="Spazio totale"
            value={stats ? formatBytes(stats.totalSizeBytes) : "..."}
            accent
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <GlassButton onClick={loadStats} disabled={busy}>
            <RefreshCw size={14} />
            Aggiorna
          </GlassButton>
          <GlassButton variant="danger" onClick={handleClearCache} disabled={busy}>
            <Trash2 size={14} />
            Pulisci cache
          </GlassButton>
        </div>
      </SectionCard>

      <SectionCard
        title="Backup e ripristino"
        description="Esporta o importa profili, playlist, preferiti, cronologia e liste personalizzate in formato JSON."
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <GlassButton variant="primary" onClick={handleExportBackup} disabled={busy}>
            <Download size={14} />
            Esporta Backup JSON
          </GlassButton>
          <GlassButton onClick={handleImportBackup} disabled={busy}>
            <Upload size={14} />
            Importa Backup JSON
          </GlassButton>
        </div>
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};

const StorageTile: React.FC<{ label: string; value: string; accent?: boolean }> = ({
  label,
  value,
  accent = false,
}) => (
  <div
    style={{
      padding: "12px 14px",
      borderRadius: 12,
      background: accent ? "rgba(var(--accent-rgb), 0.14)" : "rgba(255, 255, 255, 0.04)",
      border: accent
        ? "1px solid rgba(var(--accent-rgb), 0.35)"
        : "1px solid var(--surface-border)",
      display: "flex",
      flexDirection: "column",
      gap: 4,
    }}
  >
    <span style={{ fontSize: 11.5, color: "var(--text-tertiary)", fontWeight: 600 }}>
      {label}
    </span>
    <span
      style={{
        fontSize: 15,
        fontWeight: 700,
        color: accent ? "var(--accent-light)" : "var(--text-primary)",
      }}
    >
      {value}
    </span>
  </div>
);

export const UpdatesSection: React.FC = () => {
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<UpdateDownloadProgress>("update-download-progress", (e) => {
      setProgress(e.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const handleCheck = async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await tauriApi.checkUpdate();
      setResult(res);
    } catch (err) {
      setError(`Controllo aggiornamenti fallito: ${String(err)}`);
    } finally {
      setChecking(false);
    }
  };

  const handleInstall = async (downloadUrl: string) => {
    setDownloading(true);
    setError(null);
    setProgress({ downloaded_bytes: 0, total_bytes: null, percent: 0 });
    try {
      await tauriApi.downloadAndInstallUpdate(downloadUrl);
    } catch (err) {
      setError(`Errore download/avvio installer: ${String(err)}`);
    } finally {
      setDownloading(false);
    }
  };

  const pct = progress?.percent ?? 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Aggiornamenti applicazione"
        description={`Versione installata: ${APP_VERSION} (canale app_update_windows).`}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>
            Verifica la presenza di nuove versioni di WaveStream per Windows.
          </div>
          <GlassButton variant="primary" onClick={handleCheck} disabled={checking || downloading}>
            <RefreshCw size={14} />
            {checking ? "Controllo..." : "Controlla aggiornamenti"}
          </GlassButton>
        </div>

        {result?.status === "no_update_available" && (
          <StatusBanner
            type="success"
            message={`WaveStream ${APP_VERSION} e gia aggiornato all'ultima versione disponibile.`}
          />
        )}

        {result?.status === "update_available" && (
          <div
            style={{
              padding: "16px",
              borderRadius: 14,
              background: "rgba(var(--accent-rgb), 0.12)",
              border: "1px solid rgba(var(--accent-rgb), 0.35)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                  Nuova versione disponibile: {result.info.version_name}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-tertiary)" }}>
                  Build {result.info.version_code}
                  {result.info.force_update ? " · Aggiornamento richiesto" : ""}
                </div>
              </div>
              <GlassButton
                variant="primary"
                disabled={downloading}
                onClick={() => handleInstall(result.info.download_url)}
              >
                <Download size={14} />
                {downloading ? "Scaricamento..." : "Scarica e installa"}
              </GlassButton>
            </div>

            {result.info.changelog && (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 10,
                  background: "rgba(4, 7, 12, 0.55)",
                  color: "var(--text-secondary)",
                  fontFamily: "var(--font-body)",
                  fontSize: 12.5,
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.5,
                }}
              >
                {result.info.changelog}
              </pre>
            )}

            {downloading && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "var(--text-secondary)" }}>
                    Scaricamento installer: {formatBytes(progress?.downloaded_bytes ?? 0)}
                    {progress?.total_bytes ? ` / ${formatBytes(progress.total_bytes)}` : ""}
                  </span>
                  <span style={{ color: "var(--accent-light)", fontWeight: 700 }}>{pct}%</span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 9999,
                    background: "rgba(255,255,255,0.12)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(100, Math.max(0, pct))}%`,
                      height: "100%",
                      background: "var(--accent)",
                      transition: "width 180ms ease",
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {error && <StatusBanner type="error" message={error} />}
      </SectionCard>
    </div>
  );
};

export const AboutSection: React.FC = () => {
  const [legalModal, setLegalModal] = useState<"terms" | "privacy" | null>(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="WaveStream Windows"
        description="Player IPTV desktop nativo ad alte prestazioni."
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          <InfoBox label="Versione" value={APP_VERSION} />
          <InfoBox label="Motore Applicativo" value="Rust + Tauri 2" />
          <InfoBox label="Motore Video" value="libmpv (Rendering hardware D3D11)" />
          <InfoBox label="Sicurezza Credenziali" value="Windows DPAPI + SQLite locale" />
        </div>
      </SectionCard>

      <SectionCard
        title="Documenti legali"
        description="Consulta i termini di utilizzo e l'informativa sulla privacy di WaveStream."
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <GlassButton onClick={() => setLegalModal("terms")}>
            <FileText size={14} />
            Termini di Servizio
          </GlassButton>
          <GlassButton onClick={() => setLegalModal("privacy")}>
            <ShieldCheck size={14} />
            Informativa Privacy
          </GlassButton>
        </div>
      </SectionCard>

      <GlassDialog
        open={legalModal !== null}
        onDismissRequest={() => setLegalModal(null)}
        maxWidth={600}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 18 }}>
            {legalModal === "terms" ? "Termini di Servizio" : "Informativa sulla Privacy"}
          </h3>
          <div
            style={{
              fontSize: 13.5,
              color: "var(--text-secondary)",
              lineHeight: 1.6,
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {legalModal === "terms" ? (
              <>
                <p style={{ margin: 0 }}>
                  WaveStream e un lettore multimediale client-side. Non fornisce, non ospita e non
                  distribuisce alcun contenuto audiovisivo, flusso IPTV o playlist.
                </p>
                <p style={{ margin: 0 }}>
                  L'utente e il solo responsabile delle sorgenti M3U o Xtream aggiunte nell'app e
                  della conformita alle leggi vigenti sui diritti d'autore.
                </p>
              </>
            ) : (
              <>
                <p style={{ margin: 0 }}>
                  Tutti i profili, le playlist, la cronologia e i preferiti vengono memorizzati
                  esclusivamente in locale sul tuo dispositivo Windows.
                </p>
                <p style={{ margin: 0 }}>
                  Le chiavi API personali (TMDB, OMDb, OpenRouter) e le credenziali OpenSubtitles
                  sono cifrate localmente tramite Windows DPAPI e non vengono mai inviate a server
                  terzi diversi dai rispettivi servizi interrogati dall'utente.
                </p>
              </>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <GlassButton variant="primary" onClick={() => setLegalModal(null)}>
              Chiudi
            </GlassButton>
          </div>
        </div>
      </GlassDialog>
    </div>
  );
};

const InfoBox: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div
    style={{
      padding: "12px 14px",
      borderRadius: 12,
      background: "rgba(255, 255, 255, 0.04)",
      border: "1px solid var(--surface-border)",
      display: "flex",
      flexDirection: "column",
      gap: 4,
    }}
  >
    <span style={{ fontSize: 11.5, color: "var(--text-tertiary)", fontWeight: 600 }}>
      {label}
    </span>
    <span style={{ fontSize: 13.5, color: "var(--text-primary)", fontWeight: 600 }}>
      {value}
    </span>
  </div>
);
