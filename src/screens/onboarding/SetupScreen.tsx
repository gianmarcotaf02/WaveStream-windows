import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  FolderOpen,
  Globe,
  Link2,
  QrCode,
  Server,
  User,
} from "lucide-react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { Profile, tauriApi } from "../../api/tauri";
import {
  GlassSurface,
  OnboardingBackground,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface SetupScreenProps {
  nav: NavProps;
}

type SetupTab = "XTREAM" | "M3U" | "QR_CODE";

export const SetupScreen: React.FC<SetupScreenProps> = ({ nav }) => {
  const [activeTab, setActiveTab] = useState<SetupTab>("XTREAM");
  const [existingProfiles, setExistingProfiles] = useState<Profile[]>([]);

  // Initial profile
  const [profileName, setProfileName] = useState("Principale");

  // Xtream fields
  const [playlistName, setPlaylistName] = useState("La mia IPTV");
  const [serverUrl, setServerUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // M3U fields
  const [m3uName, setM3uName] = useState("Playlist M3U");
  const [m3uUrl, setM3uUrl] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  useEffect(() => {
    tauriApi
      .getProfiles()
      .then((list) => {
        setExistingProfiles(list);
        if (list.length > 0) {
          setProfileName(list[0].name);
        }
      })
      .catch(() => {});
  }, []);

  const ensureProfileAndPrefs = async (playlistId: number | null) => {
    let targetProfile: Profile | null = existingProfiles[0] ?? null;
    if (!targetProfile) {
      targetProfile = await tauriApi.createProfile({
        name: profileName.trim() || "Principale",
        avatarIndex: 0,
        avatarColor: "#8B5CF6",
        playlistId,
        isDefault: true,
      });
    }
    await tauriApi.selectProfile(targetProfile.id);

    const prefs = await tauriApi.getPrefs();
    await tauriApi.updatePrefs({
      ...prefs,
      currentProfileId: targetProfile.id,
      setupComplete: true,
      welcomeShown: true,
      termsAccepted: true,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (activeTab === "XTREAM") {
      if (!serverUrl.trim() || !username.trim() || !password.trim()) {
        setError("Compila URL server, username e password Xtream.");
        return;
      }
      setSubmitting(true);
      try {
        const pl = await tauriApi.addXtreamPlaylist(
          playlistName.trim() || "Xtream IPTV",
          serverUrl.trim(),
          username.trim(),
          password.trim()
        );
        await ensureProfileAndPrefs(pl.id);
        nav.replace({ name: "tasteSetup" });
      } catch (err) {
        setError(String(err));
        setSubmitting(false);
      }
    } else if (activeTab === "M3U") {
      if (!m3uUrl.trim()) {
        setError("Inserisci l'URL della playlist M3U.");
        return;
      }
      setSubmitting(true);
      try {
        const pl = await tauriApi.addM3uPlaylist(
          m3uName.trim() || "Playlist M3U",
          m3uUrl.trim()
        );
        await ensureProfileAndPrefs(pl.id);
        nav.replace({ name: "tasteSetup" });
      } catch (err) {
        setError(String(err));
        setSubmitting(false);
      }
    }
  };

  const handleImportBackup = async () => {
    setError(null);
    setBackupMessage(null);
    try {
      const selected = await openFileDialog({
        multiple: false,
        filters: [{ name: "WaveStream Backup", extensions: ["json", "zip"] }],
      });
      if (!selected || Array.isArray(selected)) return;
      setSubmitting(true);
      const res = await tauriApi.importBackup(selected);
      setBackupMessage(
        `Backup importato: ${res.profileCount} profili, ${res.playlistCount} playlist.`
      );
      const prefs = await tauriApi.getPrefs();
      await tauriApi.updatePrefs({
        ...prefs,
        setupComplete: true,
        welcomeShown: true,
        termsAccepted: true,
      });
      nav.replace({ name: "loading" });
    } catch (err) {
      setError(String(err));
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "11px 14px",
    borderRadius: 10,
    border: "1px solid var(--surface-border-strong)",
    background: "rgba(4, 7, 12, 0.65)",
    color: "var(--text-primary)",
    fontFamily: "var(--font-body)",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    display: "block",
    marginBottom: 6,
    fontFamily: "var(--font-body)",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-secondary)",
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <OnboardingBackground>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
          }}
        >
          <WindowTitleBar
            style={{
              background: "transparent",
              borderBottom: "none",
              backdropFilter: "none",
            }}
          />

          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px 40px 32px",
              overflowY: "auto",
            }}
          >
            <GlassSurface
              accentBorder
              style={{
                width: "100%",
                maxWidth: 640,
                padding: "30px 34px",
                borderRadius: 24,
                background: "rgba(8, 17, 26, 0.84)",
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              }}
            >
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-display)",
                  fontSize: 26,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                }}
              >
                Configura la tua sorgente
              </h1>
              <p
                style={{
                  margin: "6px 0 22px",
                  fontFamily: "var(--font-body)",
                  fontSize: 14,
                  color: "var(--text-secondary)",
                }}
              >
                Collega una playlist Xtream Codes o M3U e crea il tuo profilo iniziale.
              </p>

              {/* Profile Name (if creating first profile) */}
              {existingProfiles.length === 0 && (
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <User size={13} />
                      <span>Nome profilo iniziale</span>
                    </span>
                  </label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    placeholder="Es. Gianmarco"
                    style={inputStyle}
                  />
                </div>
              )}

              {/* Source Tabs */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: 8,
                  padding: 4,
                  borderRadius: 14,
                  background: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid var(--surface-border)",
                  marginBottom: 20,
                }}
              >
                {(
                  [
                    { id: "XTREAM", label: "Xtream Codes", Icon: Server },
                    { id: "M3U", label: "Playlist M3U", Icon: Link2 },
                    { id: "QR_CODE", label: "Backup / QR", Icon: QrCode },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        setError(null);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "none",
                        background: active ? "var(--accent)" : "transparent",
                        color: active ? "#FFFFFF" : "var(--text-secondary)",
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        fontWeight: active ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {activeTab === "XTREAM" && (
                <form
                  onSubmit={handleSubmit}
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div>
                    <label style={labelStyle}>Nome playlist</label>
                    <input
                      type="text"
                      value={playlistName}
                      onChange={(e) => setPlaylistName(e.target.value)}
                      placeholder="La mia IPTV"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>URL Server</label>
                    <input
                      type="url"
                      value={serverUrl}
                      onChange={(e) => setServerUrl(e.target.value)}
                      placeholder="http://esempio.com:8080"
                      style={inputStyle}
                    />
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                    }}
                  >
                    <div>
                      <label style={labelStyle}>Username</label>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username"
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Password</label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password"
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  {error && (
                    <div
                      style={{
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--error)",
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="submit"
                      disabled={submitting}
                      style={{
                        padding: "11px 28px",
                        borderRadius: 9999,
                        border: "none",
                        background: "var(--accent)",
                        color: "#FFFFFF",
                        fontFamily: "var(--font-body)",
                        fontSize: 14,
                        fontWeight: 700,
                        cursor: submitting ? "wait" : "pointer",
                        opacity: submitting ? 0.65 : 1,
                      }}
                    >
                      {submitting ? "Connessione..." : "Connetti e continua"}
                    </button>
                  </div>
                </form>
              )}

              {activeTab === "M3U" && (
                <form
                  onSubmit={handleSubmit}
                  style={{ display: "flex", flexDirection: "column", gap: 14 }}
                >
                  <div>
                    <label style={labelStyle}>Nome playlist</label>
                    <input
                      type="text"
                      value={m3uName}
                      onChange={(e) => setM3uName(e.target.value)}
                      placeholder="Playlist M3U"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>URL M3U / M3U8</label>
                    <input
                      type="url"
                      value={m3uUrl}
                      onChange={(e) => setM3uUrl(e.target.value)}
                      placeholder="https://.../playlist.m3u"
                      style={inputStyle}
                    />
                  </div>

                  {error && (
                    <div
                      style={{
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--error)",
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      justifyContent: "flex-end",
                    }}
                  >
                    <button
                      type="submit"
                      disabled={submitting}
                      style={{
                        padding: "11px 28px",
                        borderRadius: 9999,
                        border: "none",
                        background: "var(--accent)",
                        color: "#FFFFFF",
                        fontFamily: "var(--font-body)",
                        fontSize: 14,
                        fontWeight: 700,
                        cursor: submitting ? "wait" : "pointer",
                        opacity: submitting ? 0.65 : 1,
                      }}
                    >
                      {submitting ? "Importazione..." : "Aggiungi e continua"}
                    </button>
                  </div>
                </form>
              )}

              {activeTab === "QR_CODE" && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                    gap: 14,
                    padding: "14px 10px",
                  }}
                >
                  <div
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: 18,
                      background: "rgba(var(--accent-rgb), 0.16)",
                      border: "1px solid rgba(var(--accent-rgb), 0.45)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "var(--accent-light)",
                    }}
                  >
                    <Globe size={30} />
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 16,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Trasferisci da WaveStream TV o importa un backup
                  </div>
                  <p
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: "var(--text-secondary)",
                      maxWidth: 460,
                    }}
                  >
                    Puoi importare direttamente un file di backup esportato dalla
                    versione Android TV per ripristinare profili, playlist,
                    preferiti e liste personalizzate.
                  </p>

                  {backupMessage && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        color: "var(--success)",
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                      }}
                    >
                      <CheckCircle2 size={16} />
                      <span>{backupMessage}</span>
                    </div>
                  )}

                  {error && (
                    <div
                      style={{
                        fontFamily: "var(--font-body)",
                        fontSize: 13,
                        color: "var(--error)",
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleImportBackup}
                    disabled={submitting}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "11px 22px",
                      borderRadius: 9999,
                      border: "none",
                      background: "var(--accent)",
                      color: "#FFFFFF",
                      fontFamily: "var(--font-body)",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: submitting ? "wait" : "pointer",
                    }}
                  >
                    <FolderOpen size={16} />
                    <span>Seleziona file di backup</span>
                  </button>
                </div>
              )}
            </GlassSurface>
          </div>
        </div>
      </OnboardingBackground>
    </div>
  );
};

export default SetupScreen;
