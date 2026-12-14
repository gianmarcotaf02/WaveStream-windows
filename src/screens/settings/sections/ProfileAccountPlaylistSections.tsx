import React, { useEffect, useState } from "react";
import {
  Check,
  Compass,
  Crown,
  Film,
  Orbit,
  Pencil,
  Plus,
  RefreshCw,
  Shapes,
  Sparkles,
  Star,
  Trash2,
  Waves,
  Zap,
} from "lucide-react";
import {
  tauriApi,
  type Playlist,
  type Profile,
  type SyncProgressEvent,
  type UserPreferencesData,
  type XtreamAuthResponse,
} from "../../../api/tauri";
import { GlassDialog } from "../../../components";
import {
  GlassButton,
  GlassInput,
  GlassToggle,
  OptionChipGroup,
  SectionCard,
  SettingRow,
  StatusBanner,
} from "../SettingsShared";
import { AVATAR_COLORS, AVATAR_LABELS, formatTimestamp } from "../SettingsTypes";

const AVATAR_ICONS = [Waves, Film, Star, Zap, Compass, Crown, Orbit, Shapes];

export const ProfileSection: React.FC<{
  profile: Profile | null;
  profiles: Profile[];
  prefs: UserPreferencesData;
  onProfileUpdated: (p: Profile) => void;
  onPrefsUpdated: (p: UserPreferencesData) => void;
}> = ({ profile, profiles, prefs, onProfileUpdated, onPrefsUpdated }) => {
  const [name, setName] = useState(profile?.name ?? "");
  const [avatarIndex, setAvatarIndex] = useState(profile?.avatarIndex ?? 0);
  const [avatarColor, setAvatarColor] = useState(profile?.avatarColor ?? AVATAR_COLORS[0]);
  const [autoStartMode, setAutoStartMode] = useState(prefs.autoStartMode || "ask");
  const [autoStartProfileId, setAutoStartProfileId] = useState<number | null>(
    prefs.autoStartProfileId ?? profile?.id ?? null
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setAvatarIndex(profile.avatarIndex);
      setAvatarColor(profile.avatarColor || AVATAR_COLORS[0]);
    }
  }, [profile]);

  const handleSave = async () => {
    if (!profile) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setStatus({ type: "error", message: "Inserisci un nome valido per il profilo." });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      const updatedProfile = await tauriApi.updateProfile({
        ...profile,
        name: trimmed,
        avatarIndex,
        avatarColor,
      });
      onProfileUpdated(updatedProfile);

      const updatedPrefs = await tauriApi.updatePrefs({
        ...prefs,
        autoStartMode,
        autoStartProfileId: autoStartMode === "specific" ? autoStartProfileId : prefs.autoStartProfileId,
      });
      onPrefsUpdated(updatedPrefs);
      setStatus({ type: "success", message: "Profilo e impostazioni di avvio salvati." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore durante il salvataggio: ${String(err)}` });
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <SectionCard title="Nessun profilo attivo">
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
          Seleziona o crea un profilo dalla schermata iniziale per modificarne i dettagli.
        </p>
      </SectionCard>
    );
  }

  const ActiveAvatar = AVATAR_ICONS[avatarIndex % AVATAR_ICONS.length] ?? Waves;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard title="Dettagli profilo" description="Personalizza nome, icona e colore del profilo corrente.">
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              background: avatarColor,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFFFFF",
              boxShadow: "0 10px 24px rgba(0,0,0,0.35)",
              flexShrink: 0,
            }}
          >
            <ActiveAvatar size={32} />
          </div>
          <div style={{ flex: 1 }}>
            <GlassInput
              label="Nome profilo"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Gianmarco"
              maxLength={32}
            />
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            Icona avatar
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {AVATAR_ICONS.map((IconComp, idx) => {
              const selected = avatarIndex === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  title={AVATAR_LABELS[idx]}
                  onClick={() => setAvatarIndex(idx)}
                  className="tv-focus-pill"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    border: selected
                      ? "2px solid var(--accent)"
                      : "1px solid var(--surface-border)",
                    background: selected
                      ? "rgba(var(--accent-rgb), 0.22)"
                      : "rgba(255, 255, 255, 0.05)",
                    color: selected ? "#FFFFFF" : "var(--text-secondary)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <IconComp size={20} />
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            Colore avatar
          </span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {AVATAR_COLORS.map((hex) => {
              const selected = avatarColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAvatarColor(hex)}
                  aria-label={`Colore ${hex}`}
                  className="tv-focus-pill"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "50%",
                    border: selected ? "2px solid #FFFFFF" : "1px solid rgba(255,255,255,0.2)",
                    background: hex,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#FFFFFF",
                    cursor: "pointer",
                  }}
                >
                  {selected && <Check size={16} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Avvio automatico"
        description="Scegli come WaveStream seleziona il profilo all'apertura."
      >
        <SettingRow
          label="Modalita di avvio profilo"
          description="Puoi chiedere ogni volta, usare l'ultimo profilo o fissarne uno specifico."
          control={
            <OptionChipGroup
              value={autoStartMode}
              onChange={(v) => setAutoStartMode(String(v))}
              options={[
                { value: "ask", label: "Chiedi sempre" },
                { value: "last", label: "Ultimo usato" },
                { value: "specific", label: "Profilo fisso" },
              ]}
            />
          }
        />

        {autoStartMode === "specific" && profiles.length > 0 && (
          <SettingRow
            label="Profilo predefinito all'avvio"
            control={
              <OptionChipGroup
                value={autoStartProfileId ?? profile.id}
                onChange={(v) => setAutoStartProfileId(Number(v))}
                options={profiles.map((p) => ({ value: p.id, label: p.name }))}
              />
            }
          />
        )}
      </SectionCard>

      {status && <StatusBanner type={status.type} message={status.message} />}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <GlassButton variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? "Salvataggio..." : "Salva modifiche profilo"}
        </GlassButton>
      </div>
    </div>
  );
};

export const AccountSection: React.FC<{
  playlists: Playlist[];
}> = ({ playlists }) => {
  const xtreamPlaylists = playlists.filter((p) => p.type.toLowerCase() === "xtream");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(
    xtreamPlaylists[0]?.id ?? null
  );
  const [info, setInfo] = useState<XtreamAuthResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlaylist =
    xtreamPlaylists.find((p) => p.id === selectedPlaylistId) ?? xtreamPlaylists[0] ?? null;

  const fetchAccount = async (playlistId: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await tauriApi.getXtreamAccountInfo(playlistId);
      setInfo(res);
    } catch (err) {
      setError(`Impossibile recuperare i dettagli account: ${String(err)}`);
      setInfo(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedPlaylist) {
      fetchAccount(selectedPlaylist.id);
    }
  }, [selectedPlaylist?.id]);

  if (xtreamPlaylists.length === 0) {
    return (
      <SectionCard
        title="Nessun account Xtream configurato"
        description="Le informazioni account sono disponibili solo per playlist di tipo Xtream Codes."
      >
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)" }}>
          Aggiungi una playlist Xtream dalla sezione Playlist per visualizzare stato, scadenza e connessioni attive.
        </p>
      </SectionCard>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {xtreamPlaylists.length > 1 && (
        <SectionCard title="Seleziona account Xtream">
          <OptionChipGroup
            value={selectedPlaylist?.id ?? xtreamPlaylists[0].id}
            onChange={(v) => setSelectedPlaylistId(Number(v))}
            options={xtreamPlaylists.map((p) => ({ value: p.id, label: p.name }))}
          />
        </SectionCard>
      )}

      {selectedPlaylist && (
        <SectionCard
          title={`Dettagli account: ${selectedPlaylist.name}`}
          description="Informazioni restituite dal server Xtream Codes."
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 14,
            }}
          >
            <InfoTile label="Server" value={selectedPlaylist.url} />
            <InfoTile label="Username" value={selectedPlaylist.username || "-"} />
            <InfoTile
              label="Stato account"
              value={loading ? "Verifica..." : info?.status || "Sconosciuto"}
              highlight={
                info?.status?.toLowerCase() === "active" ? "var(--success)" : undefined
              }
            />
            <InfoTile
              label="Scadenza"
              value={loading ? "Verifica..." : formatTimestamp(info?.exp_date)}
            />
            <InfoTile
              label="Connessioni attive"
              value={loading ? "..." : info?.active_cons ?? "-"}
            />
            <InfoTile
              label="Connessioni massime"
              value={loading ? "..." : info?.max_connections ?? "-"}
            />
          </div>

          {error && <StatusBanner type="error" message={error} />}

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <GlassButton
              onClick={() => fetchAccount(selectedPlaylist.id)}
              disabled={loading}
            >
              <RefreshCw size={15} />
              {loading ? "Aggiornamento..." : "Aggiorna stato account"}
            </GlassButton>
          </div>
        </SectionCard>
      )}
    </div>
  );
};

const InfoTile: React.FC<{ label: string; value: string; highlight?: string }> = ({
  label,
  value,
  highlight,
}) => (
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
    <span
      style={{
        fontSize: 14,
        color: highlight || "var(--text-primary)",
        fontWeight: 600,
        wordBreak: "break-all",
      }}
    >
      {value}
    </span>
  </div>
);

export const PlaylistSection: React.FC<{
  playlists: Playlist[];
  onPlaylistsChanged: (list: Playlist[]) => void;
}> = ({ playlists, onPlaylistsChanged }) => {
  const [addMode, setAddMode] = useState<"none" | "xtream" | "m3u">("none");
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Playlist | null>(null);

  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formUser, setFormUser] = useState("");
  const [formPass, setFormPass] = useState("");
  const [formEpg, setFormEpg] = useState("");
  const [formEnabled, setFormEnabled] = useState(true);

  const [busy, setBusy] = useState(false);
  const [syncEvent, setSyncEvent] = useState<SyncProgressEvent | null>(null);
  const [status, setStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    tauriApi.onSyncProgress((ev) => setSyncEvent(ev)).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const resetForm = () => {
    setFormName("");
    setFormUrl("");
    setFormUser("");
    setFormPass("");
    setFormEpg("");
    setFormEnabled(true);
  };

  const openEdit = (p: Playlist) => {
    setAddMode("none");
    setEditingPlaylist(p);
    setFormName(p.name);
    setFormUrl(p.url);
    setFormUser(p.username ?? "");
    setFormPass(p.password ?? "");
    setFormEpg(p.epgUrl ?? "");
    setFormEnabled(p.isEnabled);
    setStatus(null);
  };

  const handleAdd = async () => {
    if (!formName.trim() || !formUrl.trim()) {
      setStatus({ type: "error", message: "Nome e URL/Server sono obbligatori." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      if (addMode === "m3u") {
        await tauriApi.addM3uPlaylist(formName.trim(), formUrl.trim());
      } else {
        if (!formUser.trim() || !formPass.trim()) {
          setStatus({ type: "error", message: "Username e password sono obbligatori per Xtream." });
          setBusy(false);
          return;
        }
        await tauriApi.addXtreamPlaylist(
          formName.trim(),
          formUrl.trim(),
          formUser.trim(),
          formPass.trim()
        );
      }
      const next = await tauriApi.getPlaylists();
      onPlaylistsChanged(next);
      setAddMode("none");
      resetForm();
      setStatus({ type: "success", message: "Playlist aggiunta e sincronizzata." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore aggiunta playlist: ${String(err)}` });
    } finally {
      setBusy(false);
      setSyncEvent(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingPlaylist) return;
    if (!formName.trim() || !formUrl.trim()) {
      setStatus({ type: "error", message: "Nome e URL sono obbligatori." });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      await tauriApi.updatePlaylist({
        ...editingPlaylist,
        name: formName.trim(),
        url: formUrl.trim(),
        username: formUser.trim() || null,
        password: formPass.trim() || null,
        epgUrl: formEpg.trim() || null,
        isEnabled: formEnabled,
      });
      const next = await tauriApi.getPlaylists();
      onPlaylistsChanged(next);
      setEditingPlaylist(null);
      resetForm();
      setStatus({ type: "success", message: "Playlist aggiornata." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore aggiornamento: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setStatus(null);
    try {
      await tauriApi.deletePlaylist(deleteTarget.id);
      const next = await tauriApi.getPlaylists();
      onPlaylistsChanged(next);
      setDeleteTarget(null);
      setStatus({ type: "success", message: "Playlist rimossa." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore rimozione: ${String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshAll = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const next = await tauriApi.refreshAllPlaylists();
      onPlaylistsChanged(next);
      setStatus({ type: "success", message: "Catalogo aggiornato per tutte le playlist attive." });
    } catch (err) {
      setStatus({ type: "error", message: `Errore sincronizzazione: ${String(err)}` });
    } finally {
      setBusy(false);
      setSyncEvent(null);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <SectionCard
        title="Gestione playlist"
        description="Aggiungi nuove sorgenti Xtream o M3U, modifica quelle esistenti o aggiorna il catalogo."
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <GlassButton
            variant="primary"
            disabled={busy}
            onClick={() => {
              setEditingPlaylist(null);
              resetForm();
              setAddMode("xtream");
            }}
          >
            <Plus size={15} />
            Aggiungi Xtream
          </GlassButton>
          <GlassButton
            disabled={busy}
            onClick={() => {
              setEditingPlaylist(null);
              resetForm();
              setAddMode("m3u");
            }}
          >
            <Plus size={15} />
            Aggiungi M3U
          </GlassButton>
          <GlassButton disabled={busy || playlists.length === 0} onClick={handleRefreshAll}>
            <RefreshCw size={15} />
            Aggiorna catalogo
          </GlassButton>
        </div>

        {syncEvent && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "rgba(var(--accent-rgb), 0.14)",
              border: "1px solid rgba(var(--accent-rgb), 0.3)",
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                {syncEvent.playlistName}: {syncEvent.message}
              </span>
              <span style={{ color: "var(--accent-light)", fontWeight: 600 }}>
                {Math.round(syncEvent.percent)}%
              </span>
            </div>
            <div
              style={{
                height: 5,
                borderRadius: 9999,
                background: "rgba(255,255,255,0.1)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, syncEvent.percent))}%`,
                  height: "100%",
                  background: "var(--accent)",
                  transition: "width 200ms ease",
                }}
              />
            </div>
          </div>
        )}
      </SectionCard>

      {(addMode !== "none" || editingPlaylist) && (
        <SectionCard
          title={
            editingPlaylist
              ? `Modifica playlist: ${editingPlaylist.name}`
              : addMode === "xtream"
              ? "Nuova playlist Xtream Codes"
              : "Nuova playlist M3U"
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <GlassInput
              label="Nome playlist"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Es. IPTV Casa"
            />
            <GlassInput
              label={addMode === "m3u" || editingPlaylist?.type === "m3u" ? "URL M3U" : "URL Server"}
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              placeholder="http://server.example:8080"
            />
            {(addMode === "xtream" || editingPlaylist?.type === "xtream") && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <GlassInput
                  label="Username"
                  value={formUser}
                  onChange={(e) => setFormUser(e.target.value)}
                />
                <GlassInput
                  label="Password"
                  type="password"
                  value={formPass}
                  onChange={(e) => setFormPass(e.target.value)}
                />
              </div>
            )}
            {editingPlaylist && (
              <>
                <GlassInput
                  label="URL EPG personalizzato (opzionale)"
                  value={formEpg}
                  onChange={(e) => setFormEpg(e.target.value)}
                  placeholder="http://.../epg.xml"
                />
                <SettingRow
                  label="Playlist abilitata"
                  control={
                    <GlassToggle checked={formEnabled} onChange={setFormEnabled} />
                  }
                />
              </>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <GlassButton
                disabled={busy}
                onClick={() => {
                  setAddMode("none");
                  setEditingPlaylist(null);
                }}
              >
                Annulla
              </GlassButton>
              <GlassButton
                variant="primary"
                disabled={busy}
                onClick={editingPlaylist ? handleSaveEdit : handleAdd}
              >
                {busy ? "Elaborazione..." : editingPlaylist ? "Salva modifiche" : "Aggiungi"}
              </GlassButton>
            </div>
          </div>
        </SectionCard>
      )}

      {status && <StatusBanner type={status.type} message={status.message} />}

      <SectionCard title={`Playlist configurate (${playlists.length})`}>
        {playlists.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-tertiary)" }}>
            Nessuna playlist presente. Usa i pulsanti sopra per aggiungerne una.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {playlists.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: "14px 16px",
                  borderRadius: 12,
                  background: "rgba(255, 255, 255, 0.04)",
                  border: "1px solid var(--surface-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 700, color: "var(--text-primary)" }}>
                      {p.name}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        padding: "2px 8px",
                        borderRadius: 9999,
                        background: "rgba(var(--accent-rgb), 0.2)",
                        color: "var(--accent-light)",
                      }}
                    >
                      {p.type}
                    </span>
                    {!p.isEnabled && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--warning)",
                        }}
                      >
                        Disabilitata
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: "var(--text-tertiary)",
                      marginTop: 4,
                    }}
                  >
                    {p.channelCount} canali · {p.movieCount} film · {p.seriesCount} serie · Aggiornata{" "}
                    {formatTimestamp(p.lastUpdated)}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <GlassButton onClick={() => openEdit(p)} disabled={busy}>
                    <Pencil size={14} />
                    Modifica
                  </GlassButton>
                  <GlassButton variant="danger" onClick={() => setDeleteTarget(p)} disabled={busy}>
                    <Trash2 size={14} />
                  </GlassButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <GlassDialog
        open={deleteTarget !== null}
        onDismissRequest={() => setDeleteTarget(null)}
        maxWidth={440}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 18 }}>
            Elimina playlist
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
            Vuoi davvero eliminare <strong>{deleteTarget?.name}</strong>? Tutti i canali, film e serie
            associati verranno rimossi dal database locale.
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <GlassButton onClick={() => setDeleteTarget(null)} disabled={busy}>
              Annulla
            </GlassButton>
            <GlassButton variant="danger" onClick={handleDelete} disabled={busy}>
              {busy ? "Rimozione..." : "Elimina"}
            </GlassButton>
          </div>
        </div>
      </GlassDialog>
    </div>
  );
};
