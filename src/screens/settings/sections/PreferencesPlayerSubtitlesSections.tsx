import React, { useEffect, useState } from "react";
import { CheckCircle2, LogIn, LogOut, Sparkles } from "lucide-react";
import {
  tauriApi,
  type OpenSubtitlesStatus,
  type UserPreferencesData,
} from "../../../api/tauri";
import type { Route } from "../../../navigation/routes";
import {
  GlassButton,
  GlassInput,
  GlassToggle,
  OptionChipGroup,
  SectionCard,
  SettingRow,
  StatusBanner,
} from "../SettingsShared";

export const PreferencesSection: React.FC<{
  prefs: UserPreferencesData;
  onPrefsUpdated: (p: UserPreferencesData) => void;
  onNavigate: (route: Route) => void;
}> = ({ prefs, onPrefsUpdated, onNavigate }) => {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const patchPrefs = async (partial: Partial<UserPreferencesData>, feedback?: string) => {
    setSaving(true);
    setStatus(null);
    try {
      const updated = await tauriApi.updatePrefs({ ...prefs, ...partial });
      onPrefsUpdated(updated);
      if (feedback) setStatus({ type: "success", message: feedback });
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Navigazione e avvio"
        description="Configura la schermata iniziale e l'aggiornamento automatico delle playlist."
      >
        <SettingRow
          label="Schermata di avvio"
          description="Sezione aperta automaticamente dopo la selezione del profilo."
          control={
            <OptionChipGroup
              value={prefs.startupScreen || "HOME"}
              onChange={(v) => patchPrefs({ startupScreen: String(v) }, "Schermata di avvio aggiornata.")}
              options={[
                { value: "HOME", label: "Home" },
                { value: "MOVIES", label: "Film" },
                { value: "SERIES", label: "Serie TV" },
                { value: "LIVE", label: "Live TV" },
              ]}
            />
          }
        />

        <SettingRow
          label="Accesso automatico (salta selezione profilo)"
          description="All'avvio carica direttamente l'ultimo profilo utilizzato saltando la selezione profilo."
          control={
            <GlassToggle
              checked={prefs.autoStartMode === "LAST_USED" || prefs.autoStartMode === "last"}
              disabled={saving}
              onChange={(v) =>
                patchPrefs(
                  { autoStartMode: v ? "last" : "ask" },
                  v ? "Accesso automatico attivato." : "Accesso automatico disattivato."
                )
              }
            />
          }
        />

        <SettingRow
          label="Aggiornamento automatico playlist"
          description="Sincronizza periodicamente i contenuti in background."
          control={
            <GlassToggle
              checked={prefs.playlistAutoUpdate}
              disabled={saving}
              onChange={(v) => patchPrefs({ playlistAutoUpdate: v })}
            />
          }
        />

        <SettingRow
          label="Visualizzazione Canali Live"
          description="Modalita predefinita di apertura della sezione Live TV."
          control={
            <OptionChipGroup
              value={prefs.liveLayoutMode || "grid"}
              onChange={(v) => patchPrefs({ liveLayoutMode: String(v) })}
              options={[
                { value: "grid", label: "Griglia" },
                { value: "epg", label: "Guida TV (EPG)" },
              ]}
            />
          }
        />
      </SectionCard>

      <SectionCard
        title="Ricerca rapida e ripresa"
        description="Imposta i secondi di salto avanti/indietro e la soglia di completamento."
      >
        <SettingRow
          label="Salto avanti (secondi)"
          description="Durata del salto in avanti durante la riproduzione."
          control={
            <OptionChipGroup
              value={prefs.seekForwardSeconds}
              onChange={(v) => patchPrefs({ seekForwardSeconds: Number(v) })}
              options={[
                { value: 5, label: "5s" },
                { value: 10, label: "10s" },
                { value: 15, label: "15s" },
                { value: 30, label: "30s" },
                { value: 60, label: "60s" },
              ]}
            />
          }
        />

        <SettingRow
          label="Salto indietro (secondi)"
          description="Durata del salto all'indietro durante la riproduzione."
          control={
            <OptionChipGroup
              value={prefs.seekBackwardSeconds}
              onChange={(v) => patchPrefs({ seekBackwardSeconds: Number(v) })}
              options={[
                { value: 5, label: "5s" },
                { value: 10, label: "10s" },
                { value: 15, label: "15s" },
                { value: 30, label: "30s" },
                { value: 60, label: "60s" },
              ]}
            />
          }
        />

        <SettingRow
          label="Soglia completamento (resume)"
          description="Oltre questa percentuale il contenuto viene marcato come visto."
          control={
            <OptionChipGroup
              value={prefs.resumeThresholdPercent}
              onChange={(v) => patchPrefs({ resumeThresholdPercent: Number(v) })}
              options={[
                { value: 80, label: "80%" },
                { value: 85, label: "85%" },
                { value: 90, label: "90%" },
                { value: 95, label: "95%" },
              ]}
            />
          }
        />
      </SectionCard>

      <SectionCard
        title="Lingua e filtro contenuti"
        description="Preferenze audio predefinite e personalizzazione dei gusti."
      >
        <SettingRow
          label="Lingua audio preferita"
          control={
            <OptionChipGroup
              value={prefs.defaultAudioLanguage || "it"}
              onChange={(v) => patchPrefs({ defaultAudioLanguage: String(v) })}
              options={[
                { value: "it", label: "Italiano" },
                { value: "en", label: "Inglese" },
                { value: "es", label: "Spagnolo" },
                { value: "fr", label: "Francese" },
                { value: "de", label: "Tedesco" },
              ]}
            />
          }
        />

        <SettingRow
          label="Filtro contenuti e gusti profilo"
          description="Aggiorna i generi e i titoli preferiti usati per i consigli personalizzati."
          control={
            <GlassButton onClick={() => onNavigate({ name: "tasteSetup" })}>
              <Sparkles size={14} />
              Configura gusti
            </GlassButton>
          }
        />
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};

export const PlayerSection: React.FC<{
  prefs: UserPreferencesData;
  onPrefsUpdated: (p: UserPreferencesData) => void;
}> = ({ prefs, onPrefsUpdated }) => {
  const [volume, setVolume] = useState(Math.round(prefs.playerVolumeLevel ?? 100));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    setVolume(Math.round(prefs.playerVolumeLevel ?? 100));
  }, [prefs.playerVolumeLevel]);

  const patchPrefs = async (partial: Partial<UserPreferencesData>) => {
    setSaving(true);
    setStatus(null);
    try {
      const updated = await tauriApi.updatePrefs({ ...prefs, ...partial });
      onPrefsUpdated(updated);
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Audio e volume"
        description="Imposta il volume iniziale applicato all'apertura del player libmpv."
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              Volume predefinito
            </span>
            <span style={{ fontWeight: 700, color: "var(--accent-light)" }}>{volume}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            onMouseUp={() => patchPrefs({ playerVolumeLevel: volume })}
            onTouchEnd={() => patchPrefs({ playerVolumeLevel: volume })}
            style={{ width: "100%", accentColor: "var(--accent)", cursor: "pointer" }}
          />
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <GlassButton
              disabled={saving}
              onClick={() => patchPrefs({ playerVolumeLevel: volume })}
            >
              Applica volume ({volume}%)
            </GlassButton>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Automazione serie TV e segmenti"
        description="Controlla il passaggio automatico tra episodi e il rilevamento di sigle e titoli."
      >
        <SettingRow
          label="Auto-play prossimo episodio"
          description="Avvia automaticamente l'episodio successivo al termine della riproduzione."
          control={
            <GlassToggle
              checked={prefs.autoPlayNext}
              disabled={saving}
              onChange={(v) => patchPrefs({ autoPlayNext: v })}
            />
          }
        />

        <SettingRow
          label="Skip intro automatico"
          description="Salta automaticamente la sigla iniziale quando rilevata o nota."
          control={
            <GlassToggle
              checked={prefs.skipIntroEnabled}
              disabled={saving}
              onChange={(v) => patchPrefs({ skipIntroEnabled: v })}
            />
          }
        />

        <SettingRow
          label="Rilevamento titoli di coda"
          description="Mostra il conto alla rovescia per il prossimo episodio quando iniziano i titoli di coda."
          control={
            <GlassToggle
              checked={prefs.creditsDetectionEnabled}
              disabled={saving}
              onChange={(v) => patchPrefs({ creditsDetectionEnabled: v })}
            />
          }
        />

        <SettingRow
          label="Database segmenti IntroDB"
          description="Usa i timestamp condivisi per identificare sigle e recap."
          control={
            <GlassToggle
              checked={prefs.introdbEnabled}
              disabled={saving}
              onChange={(v) => patchPrefs({ introdbEnabled: v })}
            />
          }
        />
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};

export const SubtitlesSection: React.FC<{
  prefs: UserPreferencesData;
  onPrefsUpdated: (p: UserPreferencesData) => void;
  onOsStatusChanged: (s: OpenSubtitlesStatus) => void;
}> = ({ prefs, onPrefsUpdated, onOsStatusChanged }) => {
  const [osStatus, setOsStatus] = useState<OpenSubtitlesStatus | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    tauriApi
      .osStatus()
      .then((res) => {
        setOsStatus(res);
        onOsStatusChanged(res);
      })
      .catch(() => {});
  }, []);

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) {
      setStatus({ type: "error", message: "Inserisci username e password di OpenSubtitles." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const res = await tauriApi.osLogin(username.trim(), password);
      setOsStatus(res);
      onOsStatusChanged(res);
      setPassword("");
      setStatus({ type: "success", message: "Accesso a OpenSubtitles completato." });
    } catch (err) {
      setStatus({ type: "error", message: `Login fallito: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await tauriApi.osLogout();
      const next: OpenSubtitlesStatus = {
        loggedIn: false,
        username: null,
        remainingDownloads: 0,
        vip: false,
      };
      setOsStatus(next);
      onOsStatusChanged(next);
      setStatus({ type: "success", message: "Disconnesso da OpenSubtitles." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore logout: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const patchPrefs = async (partial: Partial<UserPreferencesData>) => {
    setBusy(true);
    try {
      const updated = await tauriApi.updatePrefs({ ...prefs, ...partial });
      onPrefsUpdated(updated);
    } catch (err) {
      setStatus({ type: "error", message: `Errore salvataggio: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Account OpenSubtitles"
        description="Connetti il tuo account per cercare e scaricare sottotitoli direttamente dal player."
      >
        {osStatus?.loggedIn ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                padding: "14px 16px",
                borderRadius: 12,
                background: "rgba(76, 224, 168, 0.08)",
                border: "1px solid rgba(76, 224, 168, 0.25)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <CheckCircle2 size={20} color="var(--success)" />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>
                    {osStatus.username || "Utente connesso"} {osStatus.vip ? "(VIP)" : ""}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                    Download giornalieri residui: {osStatus.remainingDownloads}
                  </div>
                </div>
              </div>
              <GlassButton variant="danger" onClick={handleLogout} disabled={busy}>
                <LogOut size={14} />
                Disconnetti
              </GlassButton>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <GlassInput
                label="Username OpenSubtitles"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
              />
              <GlassInput
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <GlassButton variant="primary" onClick={handleLogin} disabled={busy}>
                <LogIn size={14} />
                {busy ? "Accesso..." : "Accedi a OpenSubtitles"}
              </GlassButton>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Preferenze sottotitoli">
        <SettingRow
          label="Abilita sottotitoli di default"
          description="Attiva automaticamente i sottotitoli quando disponibili."
          control={
            <GlassToggle
              checked={prefs.subtitlesEnabled}
              disabled={busy}
              onChange={(v) => patchPrefs({ subtitlesEnabled: v })}
            />
          }
        />

        <SettingRow
          label="Lingua sottotitoli preferita"
          control={
            <OptionChipGroup
              value={prefs.defaultSubtitleLanguage || "it"}
              onChange={(v) => patchPrefs({ defaultSubtitleLanguage: String(v) })}
              options={[
                { value: "it", label: "Italiano" },
                { value: "en", label: "Inglese" },
                { value: "es", label: "Spagnolo" },
                { value: "fr", label: "Francese" },
                { value: "de", label: "Tedesco" },
                { value: "pt", label: "Portoghese" },
              ]}
            />
          }
        />
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}
    </div>
  );
};
