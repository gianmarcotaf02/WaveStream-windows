import React, { useEffect, useState } from "react";
import {
  Compass,
  Edit3,
  Film,
  Flame,
  Music,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Tv,
  User,
} from "lucide-react";
import { Profile, tauriApi } from "../../api/tauri";
import {
  AuroraBackground,
  GlassDialog,
  GlassSurface,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface ProfileSelectionScreenProps {
  nav: NavProps;
}

const AVATAR_COLORS = [
  "#8B5CF6",
  "#2DD4BF",
  "#3B82F6",
  "#F97316",
  "#EC4899",
  "#10B981",
  "#F59E0B",
  "#EF4444",
];

const AVATAR_ICONS = [
  User,
  Film,
  Tv,
  Sparkles,
  Flame,
  Compass,
  Star,
  Music,
];

function getAvatarIcon(index: number) {
  return AVATAR_ICONS[Math.abs(index) % AVATAR_ICONS.length];
}

export const ProfileSelectionScreen: React.FC<ProfileSelectionScreenProps> = ({
  nav,
}) => {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectingId, setSelectingId] = useState<number | null>(null);

  // Add/Edit Dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [formName, setFormName] = useState("");
  const [formColor, setFormColor] = useState(AVATAR_COLORS[0]);
  const [formAvatarIndex, setFormAvatarIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    profile: Profile;
    x: number;
    y: number;
  } | null>(null);

  const loadProfiles = async () => {
    try {
      const list = await tauriApi.getProfiles();
      setProfiles(list);
    } catch (err) {
      console.error("Errore caricamento profili:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  const handleSelectProfile = async (profile: Profile) => {
    if (selectingId !== null) return;
    setSelectingId(profile.id);
    try {
      await tauriApi.selectProfile(profile.id);
      const playlists = await tauriApi.getPlaylists();
      if (playlists.length > 0) {
        nav.replace({ name: "loading" });
      } else {
        nav.replace({ name: "main", initialTab: "HOME" });
      }
    } catch (err) {
      console.error("Errore selezione profilo:", err);
      setSelectingId(null);
    }
  };

  const openAddDialog = () => {
    setEditingProfile(null);
    setFormName("");
    setFormColor(AVATAR_COLORS[profiles.length % AVATAR_COLORS.length]);
    setFormAvatarIndex(profiles.length % AVATAR_ICONS.length);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (profile: Profile) => {
    setContextMenu(null);
    setEditingProfile(profile);
    setFormName(profile.name);
    setFormColor(profile.avatarColor || AVATAR_COLORS[0]);
    setFormAvatarIndex(profile.avatarIndex ?? 0);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = formName.trim();
    if (!trimmed) {
      setFormError("Inserisci un nome per il profilo");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (editingProfile) {
        await tauriApi.updateProfile({
          ...editingProfile,
          name: trimmed,
          avatarColor: formColor,
          avatarIndex: formAvatarIndex,
        });
      } else {
        await tauriApi.createProfile({
          name: trimmed,
          avatarColor: formColor,
          avatarIndex: formAvatarIndex,
          isDefault: profiles.length === 0,
        });
      }
      setDialogOpen(false);
      await loadProfiles();
    } catch (err) {
      setFormError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async (profile: Profile) => {
    setContextMenu(null);
    if (profiles.length <= 1) return;
    try {
      await tauriApi.deleteProfile(profile.id);
      await loadProfiles();
    } catch (err) {
      console.error("Errore eliminazione profilo:", err);
    }
  };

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
          padding: "24px 48px 48px",
        }}
      >
        {/* App Logo */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            marginBottom: 24,
          }}
        >
          <img
            src="/images/logo_hd.png"
            alt="WaveStream"
            draggable={false}
            style={{ width: 40, height: 40, objectFit: "contain" }}
          />
          <span
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            Wave<span style={{ color: "var(--accent-light)" }}>Stream</span>
          </span>
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            fontSize: 34,
            fontWeight: 700,
            color: "var(--text-primary)",
            textAlign: "center",
          }}
        >
          Chi sta guardando?
        </h1>
        <p
          style={{
            margin: "8px 0 40px",
            fontFamily: "var(--font-body)",
            fontSize: 15,
            color: "var(--text-tertiary)",
            textAlign: "center",
          }}
        >
          Seleziona il tuo profilo o fai click destro per modificarlo
        </p>

        {/* Profiles Carousel */}
        {loading ? (
          <div
            style={{
              color: "var(--text-secondary)",
              fontFamily: "var(--font-body)",
              fontSize: 14,
            }}
          >
            Caricamento profili...
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: 28,
              maxWidth: 960,
            }}
          >
            {profiles.map((profile) => {
              const IconComp = getAvatarIcon(profile.avatarIndex);
              const color = profile.avatarColor || "var(--accent)";
              const isBusy = selectingId === profile.id;

              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleSelectProfile(profile)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({
                      profile,
                      x: e.clientX,
                      y: e.clientY,
                    });
                  }}
                  className="tv-focus"
                  style={{
                    width: 156,
                    padding: "20px 14px",
                    borderRadius: 20,
                    border: "1px solid var(--surface-border)",
                    background: "rgba(12, 26, 40, 0.55)",
                    backdropFilter: "blur(16px)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 14,
                    cursor: isBusy ? "wait" : "pointer",
                    opacity: selectingId !== null && !isBusy ? 0.55 : 1,
                    transition: "transform 180ms ease, border-color 180ms ease",
                  }}
                >
                  <div
                    style={{
                      width: 88,
                      height: 88,
                      borderRadius: "50%",
                      background: `radial-gradient(circle at 30% 30%, ${color}, rgba(8, 17, 26, 0.92))`,
                      border: `2px solid ${color}`,
                      boxShadow: `0 10px 28px ${color}40`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#FFFFFF",
                    }}
                  >
                    <IconComp size={36} strokeWidth={2} />
                  </div>

                  <div style={{ textAlign: "center", width: "100%" }}>
                    <div
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 16,
                        fontWeight: 600,
                        color: "var(--text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {profile.name}
                    </div>
                    {profile.isDefault && (
                      <div
                        style={{
                          marginTop: 4,
                          fontFamily: "var(--font-body)",
                          fontSize: 11,
                          fontWeight: 600,
                          color: "var(--accent-light)",
                        }}
                      >
                        Predefinito
                      </div>
                    )}
                  </div>
                </button>
              );
            })}

            {/* Add Profile Card */}
            <button
              type="button"
              onClick={openAddDialog}
              className="tv-focus"
              style={{
                width: 156,
                padding: "20px 14px",
                borderRadius: 20,
                border: "1px dashed var(--surface-border-strong)",
                background: "rgba(255, 255, 255, 0.04)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 88,
                  height: 88,
                  borderRadius: "50%",
                  background: "var(--glass-fill)",
                  border: "1px solid var(--surface-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-secondary)",
                }}
              >
                <Plus size={34} />
              </div>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 15,
                  fontWeight: 600,
                  color: "var(--text-secondary)",
                }}
              >
                Aggiungi profilo
              </div>
            </button>
          </div>
        )}
      </main>

      {/* Right-click Context Menu */}
      {contextMenu && (
        <GlassSurface
          style={{
            position: "fixed",
            top: Math.min(contextMenu.y, window.innerHeight - 120),
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            zIndex: 1200,
            minWidth: 180,
            padding: 6,
            borderRadius: 12,
            background: "var(--glass-fill-opaque)",
            border: "1px solid var(--surface-border-strong)",
            boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
          }}
        >
          <button
            type="button"
            onClick={() => openEditDialog(contextMenu.profile)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 12px",
              borderRadius: 8,
              border: "none",
              background: "transparent",
              color: "var(--text-primary)",
              fontFamily: "var(--font-body)",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <Edit3 size={15} />
            <span>Modifica profilo</span>
          </button>

          {profiles.length > 1 && (
            <button
              type="button"
              onClick={() => handleDeleteProfile(contextMenu.profile)}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 12px",
                borderRadius: 8,
                border: "none",
                background: "transparent",
                color: "var(--error)",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <Trash2 size={15} />
              <span>Elimina profilo</span>
            </button>
          )}
        </GlassSurface>
      )}

      {/* Add / Edit Profile Dialog */}
      <GlassDialog
        open={dialogOpen}
        onDismissRequest={() => setDialogOpen(false)}
        maxWidth={440}
      >
        <form onSubmit={handleSaveProfile}>
          <h2
            style={{
              margin: "0 0 18px",
              fontFamily: "var(--font-display)",
              fontSize: 20,
              fontWeight: 700,
              color: "var(--text-primary)",
            }}
          >
            {editingProfile ? "Modifica profilo" : "Nuovo profilo"}
          </h2>

          <label
            style={{
              display: "block",
              marginBottom: 6,
              fontFamily: "var(--font-body)",
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            Nome profilo
          </label>
          <input
            type="text"
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            placeholder="Es. Gianmarco"
            autoFocus
            style={{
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
            }}
          />

          <div style={{ marginTop: 18 }}>
            <div
              style={{
                marginBottom: 8,
                fontFamily: "var(--font-body)",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-secondary)",
              }}
            >
              Icona
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {AVATAR_ICONS.map((IconComp, idx) => {
                const selected = formAvatarIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setFormAvatarIndex(idx)}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      border: selected
                        ? `2px solid ${formColor}`
                        : "1px solid var(--surface-border)",
                      background: selected
                        ? `${formColor}33`
                        : "var(--glass-fill)",
                      color: "var(--text-primary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <IconComp size={18} />
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <div
              style={{
                marginBottom: 8,
                fontFamily: "var(--font-body)",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-secondary)",
              }}
            >
              Colore avatar
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {AVATAR_COLORS.map((col) => {
                const selected = formColor === col;
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setFormColor(col)}
                    aria-label={`Colore ${col}`}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      backgroundColor: col,
                      border: selected
                        ? "3px solid #FFFFFF"
                        : "2px solid transparent",
                      cursor: "pointer",
                      transform: selected ? "scale(1.12)" : "scale(1)",
                    }}
                  />
                );
              })}
            </div>
          </div>

          {formError && (
            <div
              style={{
                marginTop: 14,
                fontFamily: "var(--font-body)",
                fontSize: 13,
                color: "var(--error)",
              }}
            >
              {formError}
            </div>
          )}

          <div
            style={{
              marginTop: 24,
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={() => setDialogOpen(false)}
              style={{
                padding: "9px 16px",
                borderRadius: 9999,
                border: "1px solid var(--surface-border)",
                background: "transparent",
                color: "var(--text-secondary)",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: "9px 20px",
                borderRadius: 9999,
                border: "none",
                background: "var(--accent)",
                color: "#FFFFFF",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 700,
                cursor: saving ? "wait" : "pointer",
                opacity: saving ? 0.65 : 1,
              }}
            >
              {saving ? "Salvataggio..." : "Salva"}
            </button>
          </div>
        </form>
      </GlassDialog>
    </div>
  );
};

export default ProfileSelectionScreen;
