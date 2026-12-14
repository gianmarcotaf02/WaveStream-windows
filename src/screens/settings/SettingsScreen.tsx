import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Captions,
  Download,
  HardDrive,
  Info,
  ListVideo,
  Lock,
  LogOut,
  type LucideIcon,
  Palette,
  Play,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Tv,
  User,
} from "lucide-react";
import {
  tauriApi,
  type ApiKeysStatus,
  type OpenSubtitlesStatus,
  type Playlist,
  type Profile,
  type UserPreferencesData,
} from "../../api/tauri";
import {
  AuroraBackground,
  GlassCard,
  GlassDialog,
  WindowTitleBar,
} from "../../components";
import { useInputNavigation } from "../../hooks/useInputNavigation";
import type { NavProps } from "../../navigation/routes";
import { GlassButton } from "./SettingsShared";
import {
  APP_VERSION,
  formatEpgStatus,
  VALID_SECTION_IDS,
  type SettingsSectionId,
} from "./SettingsTypes";
import {
  AccountSection,
  PlaylistSection,
  ProfileSection,
} from "./sections/ProfileAccountPlaylistSections";
import {
  PlayerSection,
  PreferencesSection,
  SubtitlesSection,
} from "./sections/PreferencesPlayerSubtitlesSections";
import {
  AppearanceSection,
  EpgSection,
  MovieEndingSection,
} from "./sections/AiEpgAppearanceSections";
import {
  AboutSection,
  StorageSection,
  UpdatesSection,
} from "./sections/StorageUpdatesAboutSections";

export interface SettingsScreenProps extends NavProps {
  initialSection?: string | null;
}

interface HubItemConfig {
  id: SettingsSectionId;
  title: string;
  defaultSubtitle: string;
  icon: LucideIcon;
}

const HUB_ITEMS: HubItemConfig[] = [
  {
    id: "profile",
    title: "Profilo",
    defaultSubtitle: "Modifica nome e avatar",
    icon: User,
  },
  {
    id: "account",
    title: "Account",
    defaultSubtitle: "Dettagli account Xtream",
    icon: Lock,
  },
  {
    id: "playlist",
    title: "Playlist",
    defaultSubtitle: "0 playlist",
    icon: ListVideo,
  },
  {
    id: "preferences",
    title: "Preferenze",
    defaultSubtitle: "Impostazioni generali",
    icon: SlidersHorizontal,
  },
  {
    id: "player",
    title: "Player",
    defaultSubtitle: "Impostazioni riproduzione",
    icon: Play,
  },
  {
    id: "subtitles",
    title: "Sottotitoli",
    defaultSubtitle: "Non connesso",
    icon: Captions,
  },
  {
    id: "movieending",
    title: "Finale dei film (AI)",
    defaultSubtitle: "Non configurata",
    icon: Sparkles,
  },
  {
    id: "epg",
    title: "Guida TV (EPG)",
    defaultSubtitle: "Non aggiornata",
    icon: Tv,
  },
  {
    id: "appearance",
    title: "Aspetto",
    defaultSubtitle: "Tema e visualizzazione",
    icon: Palette,
  },
  {
    id: "storage",
    title: "Archiviazione",
    defaultSubtitle: "Cache e dati",
    icon: HardDrive,
  },
  {
    id: "updates",
    title: "Aggiornamenti",
    defaultSubtitle: `Versione ${APP_VERSION}`,
    icon: Download,
  },
  {
    id: "about",
    title: "Informazioni",
    defaultSubtitle: "Info sull'app",
    icon: Info,
  },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  initialSection,
  navigate,
  clearAndNavigate,
  goBack,
}) => {
  const [selectedSection, setSelectedSection] = useState<SettingsSectionId | null>(() => {
    if (initialSection && VALID_SECTION_IDS.has(initialSection)) {
      return initialSection as SettingsSectionId;
    }
    return null;
  });

  const [prefs, setPrefs] = useState<UserPreferencesData | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [osStatus, setOsStatus] = useState<OpenSubtitlesStatus | null>(null);
  const [apiKeys, setApiKeys] = useState<ApiKeysStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [pPrefs, pProfiles, pPlaylists, pOs, pKeys] = await Promise.all([
          tauriApi.getPrefs(),
          tauriApi.getProfiles(),
          tauriApi.getPlaylists(),
          tauriApi.osStatus().catch(() => null),
          tauriApi.getApiKeysStatus().catch(() => null),
        ]);
        if (!active) return;
        setPrefs(pPrefs);
        setProfiles(pProfiles);
        setPlaylists(pPlaylists);
        setOsStatus(pOs);
        setApiKeys(pKeys);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, []);

  const currentProfile = useMemo(() => {
    if (!prefs?.currentProfileId) return profiles[0] ?? null;
    return profiles.find((p) => p.id === prefs.currentProfileId) ?? profiles[0] ?? null;
  }, [profiles, prefs?.currentProfileId]);

  const handleBack = useCallback(() => {
    if (logoutDialogOpen) {
      setLogoutDialogOpen(false);
      return;
    }
    if (selectedSection !== null) {
      setSelectedSection(null);
      return;
    }
    goBack();
  }, [logoutDialogOpen, selectedSection, goBack]);

  useInputNavigation({
    onBack: handleBack,
  });

  const handleConfirmLogout = async () => {
    setLogoutDialogOpen(false);
    if (prefs) {
      try {
        await tauriApi.updatePrefs({ ...prefs, currentProfileId: null });
      } catch {
        // Proceed with navigation even if prefs update fails
      }
    }
    if (profiles.length > 0) {
      clearAndNavigate({ name: "profileSelection" });
    } else {
      clearAndNavigate({ name: "setup" });
    }
  };

  const getLiveStatus = (id: SettingsSectionId): { text: string; color?: string } => {
    switch (id) {
      case "profile":
        return {
          text: currentProfile?.name || "Nessun profilo",
          color: currentProfile ? "var(--text-primary)" : "var(--text-tertiary)",
        };
      case "account":
        return { text: "Dettagli account Xtream" };
      case "playlist":
        return { text: `${playlists.length} playlist` };
      case "preferences":
        return { text: "Impostazioni generali" };
      case "player":
        return { text: "Impostazioni riproduzione" };
      case "subtitles":
        if (osStatus?.loggedIn) {
          return { text: "Connesso", color: "var(--success)" };
        }
        return { text: "Non connesso" };
      case "movieending":
        if (apiKeys?.openrouterConfigured) {
          return { text: "Chiave configurata", color: "var(--success)" };
        }
        return { text: "Non configurata" };
      case "epg":
        return { text: formatEpgStatus(prefs?.epgLastUpdate ?? 0) };
      case "appearance":
        return { text: "Tema e visualizzazione" };
      case "storage":
        return { text: "Cache e dati" };
      case "updates":
        return { text: `Versione ${APP_VERSION}` };
      case "about":
        return { text: "Info sull'app" };
    }
  };

  const activeConfig = selectedSection
    ? HUB_ITEMS.find((i) => i.id === selectedSection) ?? null
    : null;

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        color: "var(--text-primary)",
      }}
    >
      <AuroraBackground />
      <WindowTitleBar title="WaveStream - Impostazioni" />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          flex: 1,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: "20px 36px 24px",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            marginBottom: 22,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={handleBack}
            aria-label="Indietro"
            className="tv-focus-pill"
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              border: "1px solid var(--surface-border)",
              background: "rgba(255, 255, 255, 0.05)",
              color: "var(--text-secondary)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <ArrowLeft size={18} />
          </button>

          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: "linear-gradient(135deg, var(--accent), var(--accent-dark))",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#FFFFFF",
              boxShadow: "0 8px 22px rgba(var(--accent-rgb), 0.32)",
              flexShrink: 0,
            }}
          >
            {activeConfig ? <activeConfig.icon size={22} /> : <Settings size={22} />}
          </div>

          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 22,
                fontWeight: 700,
                lineHeight: 1.2,
                color: "var(--text-primary)",
              }}
            >
              {activeConfig ? activeConfig.title : "Impostazioni"}
            </h1>
            <p
              style={{
                margin: "2px 0 0",
                fontSize: 13,
                color: "var(--text-tertiary)",
              }}
            >
              {activeConfig ? "Impostazioni / Dettagli sezione" : "Configura la tua esperienza"}
            </p>
          </div>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "6px 6px 12px",
          }}
        >
          {loading || !prefs ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 14,
              }}
            >
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="skeleton-shimmer"
                  style={{ height: 122, borderRadius: 16 }}
                />
              ))}
            </div>
          ) : selectedSection === null ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  gap: 14,
                }}
              >
                {HUB_ITEMS.map((item, idx) => {
                  const Icon = item.icon;
                  const status = getLiveStatus(item.id);
                  return (
                    <GlassCard
                      key={item.id}
                      fill="rgba(255, 255, 255, 0.045)"
                      onClick={() => setSelectedSection(item.id)}
                      className="animate-cascade-in"
                      style={{
                        height: 124,
                        padding: 16,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        animationDelay: `${idx * 22}ms`,
                      }}
                    >
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 12,
                          background: "rgba(255, 255, 255, 0.07)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "var(--text-secondary)",
                        }}
                      >
                        <Icon size={20} />
                      </div>
                      <div style={{ width: "100%", minWidth: 0 }}>
                        <div
                          style={{
                            fontFamily: "var(--font-display)",
                            fontSize: 15,
                            fontWeight: 600,
                            color: "var(--text-primary)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {item.title}
                        </div>
                        <div
                          style={{
                            fontSize: 12.5,
                            color: status.color ?? "var(--text-tertiary)",
                            marginTop: 3,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {status.text}
                        </div>
                      </div>
                    </GlassCard>
                  );
                })}
              </div>

              <div
                style={{
                  height: 1,
                  background: "rgba(255, 255, 255, 0.07)",
                  margin: "4px 0",
                }}
              />

              <GlassCard
                fill="rgba(255, 107, 94, 0.08)"
                onClick={() => setLogoutDialogOpen(true)}
                style={{
                  padding: "14px 18px",
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  width: "100%",
                  border: "1px solid rgba(255, 107, 94, 0.22)",
                }}
              >
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: "rgba(255, 107, 94, 0.16)",
                    color: "var(--error)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <LogOut size={18} />
                </div>
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: "var(--error)" }}>
                    Disconnetti
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-tertiary)" }}>
                    Esci dal profilo corrente e torna alla selezione account
                  </div>
                </div>
              </GlassCard>
            </div>
          ) : (
            <div style={{ maxWidth: 920, margin: "0 auto" }}>
              {selectedSection === "profile" && (
                <ProfileSection
                  profile={currentProfile}
                  profiles={profiles}
                  prefs={prefs}
                  onProfileUpdated={(updated) =>
                    setProfiles((prev) =>
                      prev.map((p) => (p.id === updated.id ? updated : p))
                    )
                  }
                  onPrefsUpdated={setPrefs}
                />
              )}
              {selectedSection === "account" && <AccountSection playlists={playlists} />}
              {selectedSection === "playlist" && (
                <PlaylistSection playlists={playlists} onPlaylistsChanged={setPlaylists} />
              )}
              {selectedSection === "preferences" && (
                <PreferencesSection
                  prefs={prefs}
                  onPrefsUpdated={setPrefs}
                  onNavigate={navigate}
                />
              )}
              {selectedSection === "player" && (
                <PlayerSection prefs={prefs} onPrefsUpdated={setPrefs} />
              )}
              {selectedSection === "subtitles" && (
                <SubtitlesSection
                  prefs={prefs}
                  onPrefsUpdated={setPrefs}
                  onOsStatusChanged={setOsStatus}
                />
              )}
              {selectedSection === "movieending" && (
                <MovieEndingSection
                  apiKeysStatus={
                    apiKeys ?? {
                      tmdbConfigured: false,
                      omdbConfigured: false,
                      openrouterConfigured: false,
                      geminiConfigured: false,
                    }
                  }
                  onApiKeysUpdated={setApiKeys}
                />
              )}
              {selectedSection === "epg" && (
                <EpgSection prefs={prefs} onPrefsUpdated={setPrefs} />
              )}
              {selectedSection === "appearance" && (
                <AppearanceSection prefs={prefs} onPrefsUpdated={setPrefs} />
              )}
              {selectedSection === "storage" && <StorageSection />}
              {selectedSection === "updates" && <UpdatesSection />}
              {selectedSection === "about" && <AboutSection />}
            </div>
          )}
        </div>
      </div>

      <GlassDialog
        open={logoutDialogOpen}
        onDismissRequest={() => setLogoutDialogOpen(false)}
        maxWidth={440}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 18 }}>
            Disconnetti profilo
          </h3>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
            Vuoi uscire dal profilo corrente e tornare alla schermata di selezione profilo?
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <GlassButton onClick={() => setLogoutDialogOpen(false)}>Annulla</GlassButton>
            <GlassButton variant="danger" onClick={handleConfirmLogout}>
              <LogOut size={14} />
              Disconnetti
            </GlassButton>
          </div>
        </div>
      </GlassDialog>
    </div>
  );
};

export default SettingsScreen;
