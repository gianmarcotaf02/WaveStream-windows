import React, { useState } from "react";
import { Check, Eye, EyeOff, KeyRound, RefreshCw } from "lucide-react";
import {
  tauriApi,
  type ApiKeysStatus,
  type UserPreferencesData,
} from "../../../api/tauri";
import {
  GlassButton,
  GlassInput,
  GlassToggle,
  OptionChipGroup,
  SectionCard,
  SettingRow,
  StatusBanner,
} from "../SettingsShared";
import { ACCENT_PRESETS, formatEpgStatus } from "../SettingsTypes";

export const MovieEndingSection: React.FC<{
  apiKeysStatus: ApiKeysStatus;
  onApiKeysUpdated: (s: ApiKeysStatus) => void;
}> = ({ apiKeysStatus, onApiKeysUpdated }) => {
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [tmdbKey, setTmdbKey] = useState("");
  const [omdbKey, setOmdbKey] = useState("");
  const [showKeys, setShowKeys] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const handleSave = async () => {
    const payload: {
      openrouterApiKey?: string;
      tmdbApiKey?: string;
      omdbApiKey?: string;
    } = {};
    if (openrouterKey.trim()) payload.openrouterApiKey = openrouterKey.trim();
    if (tmdbKey.trim()) payload.tmdbApiKey = tmdbKey.trim();
    if (omdbKey.trim()) payload.omdbApiKey = omdbKey.trim();

    if (Object.keys(payload).length === 0) {
      setStatus({ type: "error", message: "Inserisci almeno una chiave API da salvare." });
      return;
    }

    setSaving(true);
    setStatus(null);
    try {
      const next = await tauriApi.setApiKeys(payload);
      onApiKeysUpdated(next);
      setOpenrouterKey("");
      setTmdbKey("");
      setOmdbKey("");
      setStatus({
        type: "success",
        message: "Chiavi API salvate in modo sicuro tramite Windows DPAPI.",
      });
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio chiavi: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Chiavi API cifrate (Windows DPAPI)"
        description="Le chiavi vengono cifrate localmente con Windows DPAPI e usate per spiegazioni AI del finale dei film, metadati TMDB e valutazioni OMDb."
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <KeyStatusPill label="OpenRouter (AI)" configured={apiKeysStatus.openrouterConfigured} />
          <KeyStatusPill label="TMDB" configured={apiKeysStatus.tmdbConfigured} />
          <KeyStatusPill label="OMDb" configured={apiKeysStatus.omdbConfigured} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4 }}>
          <GlassInput
            label="Chiave API OpenRouter"
            type={showKeys ? "text" : "password"}
            value={openrouterKey}
            onChange={(e) => setOpenrouterKey(e.target.value)}
            placeholder={
              apiKeysStatus.openrouterConfigured
                ? "Configurata (inserisci una nuova chiave per sostituirla)"
                : "sk-or-v1-..."
            }
          />
          <GlassInput
            label="Chiave API TMDB"
            type={showKeys ? "text" : "password"}
            value={tmdbKey}
            onChange={(e) => setTmdbKey(e.target.value)}
            placeholder={
              apiKeysStatus.tmdbConfigured
                ? "Configurata (inserisci una nuova chiave per sostituirla)"
                : "Chiave API v3 TMDB"
            }
          />
          <GlassInput
            label="Chiave API OMDb"
            type={showKeys ? "text" : "password"}
            value={omdbKey}
            onChange={(e) => setOmdbKey(e.target.value)}
            placeholder={
              apiKeysStatus.omdbConfigured
                ? "Configurata (inserisci una nuova chiave per sostituirla)"
                : "Chiave API OMDb"
            }
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <GlassButton onClick={() => setShowKeys((v) => !v)}>
            {showKeys ? <EyeOff size={14} /> : <Eye size={14} />}
            {showKeys ? "Nascondi caratteri" : "Mostra caratteri"}
          </GlassButton>
          <div style={{ display: "flex", gap: 8 }}>
            {(apiKeysStatus.openrouterConfigured ||
              apiKeysStatus.tmdbConfigured ||
              apiKeysStatus.omdbConfigured) && (
              <GlassButton
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setStatus(null);
                  try {
                    const next = await tauriApi.setApiKeys({
                      openrouterApiKey: "",
                      tmdbApiKey: "",
                      omdbApiKey: "",
                    });
                    onApiKeysUpdated(next);
                    setStatus({
                      type: "success",
                      message: "Chiavi API personalizzate rimosse.",
                    });
                  } catch (err) {
                    setStatus({
                      type: "error",
                      message: `Errore rimozione chiavi: ${String(err)}`,
                    });
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Rimuovi chiavi
              </GlassButton>
            )}
            <GlassButton variant="primary" onClick={handleSave} disabled={saving}>
              <KeyRound size={14} />
              {saving ? "Salvataggio..." : "Salva chiavi API"}
            </GlassButton>
          </div>
        </div>
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};

const KeyStatusPill: React.FC<{ label: string; configured: boolean }> = ({
  label,
  configured,
}) => (
  <span
    style={{
      padding: "5px 12px",
      borderRadius: 9999,
      fontSize: 12,
      fontWeight: 600,
      background: configured ? "rgba(76, 224, 168, 0.14)" : "rgba(255, 255, 255, 0.06)",
      border: configured
        ? "1px solid rgba(76, 224, 168, 0.35)"
        : "1px solid var(--surface-border)",
      color: configured ? "var(--success)" : "var(--text-tertiary)",
    }}
  >
    {label}: {configured ? "Configurata" : "Non configurata"}
  </span>
);

export const EpgSection: React.FC<{
  prefs: UserPreferencesData;
  onPrefsUpdated: (p: UserPreferencesData) => void;
}> = ({ prefs, onPrefsUpdated }) => {
  const [epgUrl, setEpgUrl] = useState(prefs.epgUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const patchPrefs = async (partial: Partial<UserPreferencesData>, feedback?: string) => {
    setBusy(true);
    setStatus(null);
    try {
      const updated = await tauriApi.updatePrefs({ ...prefs, ...partial });
      onPrefsUpdated(updated);
      if (feedback) setStatus({ type: "success", message: feedback });
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio EPG: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshEpg = async () => {
    setRefreshing(true);
    setStatus(null);
    try {
      // Save custom URL first if changed
      if ((epgUrl.trim() || null) !== prefs.epgUrl) {
        const updated = await tauriApi.updatePrefs({
          ...prefs,
          epgUrl: epgUrl.trim() || null,
        });
        onPrefsUpdated(updated);
      }
      await tauriApi.refreshEpg(undefined, true);
      const latestPrefs = await tauriApi.getPrefs();
      onPrefsUpdated(latestPrefs);
      setStatus({ type: "success", message: "Guida TV (EPG) aggiornata con successo." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore aggiornamento EPG: ${String(err)}` });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Sorgente XMLTV e aggiornamento"
        description={`Stato attuale: ${formatEpgStatus(prefs.epgLastUpdate)}.`}
      >
        <GlassInput
          label="URL XMLTV personalizzato (opzionale)"
          value={epgUrl}
          onChange={(e) => setEpgUrl(e.target.value)}
          placeholder="Lascia vuoto per usare l'EPG della playlist Xtream"
        />

        <SettingRow
          label="Aggiornamento automatico EPG"
          description="Scarica automaticamente i programmi TV secondo l'intervallo impostato."
          control={
            <GlassToggle
              checked={prefs.epgAutoUpdate}
              disabled={busy}
              onChange={(v) =>
                patchPrefs({
                  epgAutoUpdate: v,
                  epgUpdateMode: v ? "auto" : "manual",
                  epgUpdateInterval: `${prefs.epgUpdateIntervalHours || 12}h`,
                })
              }
            />
          }
        />

        <SettingRow
          label="Intervallo aggiornamento"
          control={
            <OptionChipGroup
              value={prefs.epgUpdateIntervalHours}
              onChange={(v) => {
                const hours = Number(v);
                patchPrefs({
                  epgUpdateIntervalHours: hours,
                  epgUpdateInterval: `${hours}h`,
                });
              }}
              options={[
                { value: 6, label: "6 ore" },
                { value: 12, label: "12 ore" },
                { value: 24, label: "24 ore" },
                { value: 48, label: "48 ore" },
              ]}
            />
          }
        />

        <SettingRow
          label="Fuso orario EPG"
          control={
            <OptionChipGroup
              value={prefs.epgTimezone || "auto"}
              onChange={(v) => patchPrefs({ epgTimezone: String(v) })}
              options={[
                { value: "auto", label: "Auto" },
                { value: "+00:00", label: "UTC" },
                { value: "+01:00", label: "+01:00" },
                { value: "+02:00", label: "+02:00" },
              ]}
            />
          }
        />

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <GlassButton
            disabled={busy || refreshing}
            onClick={() =>
              patchPrefs({ epgUrl: epgUrl.trim() || null }, "URL EPG salvato.")
            }
          >
            Salva URL
          </GlassButton>
          <GlassButton
            variant="primary"
            disabled={busy || refreshing}
            onClick={handleRefreshEpg}
          >
            <RefreshCw size={14} />
            {refreshing ? "Aggiornamento..." : "Aggiorna EPG ora"}
          </GlassButton>
        </div>
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};

export const AppearanceSection: React.FC<{
  prefs: UserPreferencesData;
  onPrefsUpdated: (p: UserPreferencesData) => void;
}> = ({ prefs, onPrefsUpdated }) => {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const currentAccent = (prefs.accentColor || "violet").toLowerCase();

  const handleSelectAccent = async (accentId: string) => {
    document.documentElement.dataset.accent = accentId;
    setSaving(true);
    setStatus(null);
    try {
      const updated = await tauriApi.updatePrefs({ ...prefs, accentColor: accentId });
      onPrefsUpdated(updated);
      setStatus({ type: "success", message: "Colore accento applicato e salvato." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio tema: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Colore accento"
        description="Personalizza il bagliore Aurora, i bordi attivi e gli elementi principali dell'interfaccia."
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 12,
          }}
        >
          {ACCENT_PRESETS.map((preset) => {
            const selected = currentAccent === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={saving}
                onClick={() => handleSelectAccent(preset.id)}
                className="tv-focus-pill"
                style={{
                  padding: "14px 16px",
                  borderRadius: 14,
                  border: selected
                    ? `1.5px solid ${preset.hex}`
                    : "1px solid var(--surface-border)",
                  background: selected
                    ? "rgba(255, 255, 255, 0.12)"
                    : "rgba(255, 255, 255, 0.04)",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    background: `linear-gradient(135deg, ${preset.lightHex}, ${preset.hex})`,
                    boxShadow: `0 0 14px ${preset.hex}66`,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#FFFFFF",
                    flexShrink: 0,
                  }}
                >
                  {selected && <Check size={14} strokeWidth={3} />}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--text-primary)" }}>
                    {preset.label}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-tertiary)" }}>
                    {preset.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};
