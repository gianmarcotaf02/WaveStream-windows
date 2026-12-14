import React, { useEffect, useState } from "react";
import { Bookmark, Check, Sparkles } from "lucide-react";
import { Profile, TasteStatus, tauriApi } from "../../api/tauri";
import {
  GlassSurface,
  OnboardingBackground,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface TasteSetupScreenProps {
  nav: NavProps;
}

const GENRES = [
  "Azione",
  "Avventura",
  "Animazione",
  "Commedia",
  "Crime",
  "Documentario",
  "Dramma",
  "Famiglia",
  "Fantasy",
  "Horror",
  "Mistero",
  "Romantico",
  "Fantascienza",
  "Thriller",
  "Guerra",
  "Western",
];

interface SeedTitle {
  tmdbId: number;
  title: string;
  year: number;
  contentType: "MOVIE" | "SERIES";
  posterPath: string;
}

const SEED_TITLES: SeedTitle[] = [
  {
    tmdbId: 693134,
    title: "Dune: Parte Due",
    year: 2024,
    contentType: "MOVIE",
    posterPath: "/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg",
  },
  {
    tmdbId: 872585,
    title: "Oppenheimer",
    year: 2023,
    contentType: "MOVIE",
    posterPath: "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
  },
  {
    tmdbId: 157336,
    title: "Interstellar",
    year: 2014,
    contentType: "MOVIE",
    posterPath: "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
  },
  {
    tmdbId: 1396,
    title: "Breaking Bad",
    year: 2008,
    contentType: "SERIES",
    posterPath: "/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
  },
  {
    tmdbId: 100088,
    title: "The Last of Us",
    year: 2023,
    contentType: "SERIES",
    posterPath: "/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg",
  },
  {
    tmdbId: 94997,
    title: "House of the Dragon",
    year: 2022,
    contentType: "SERIES",
    posterPath: "/7QMsOTMUswlwxJP0rTTZfmz2tX2.jpg",
  },
  {
    tmdbId: 27205,
    title: "Inception",
    year: 2010,
    contentType: "MOVIE",
    posterPath: "/edv5CZvWj09upOsy2Y6IwDhK8bt.jpg",
  },
  {
    tmdbId: 66732,
    title: "Stranger Things",
    year: 2016,
    contentType: "SERIES",
    posterPath: "/49WJfeN0moxb9IPfGn8AIqMGskD.jpg",
  },
];

export const TasteSetupScreen: React.FC<TasteSetupScreenProps> = ({ nav }) => {
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [titleStatuses, setTitleStatuses] = useState<
    Record<number, TasteStatus>
  >({});
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([tauriApi.getProfiles(), tauriApi.getPrefs()])
      .then(([profiles, prefs]) => {
        const current =
          profiles.find((p) => p.id === prefs.currentProfileId) ??
          profiles.find((p) => p.isLastUsed) ??
          profiles[0] ??
          null;
        setActiveProfile(current);
        if (current?.selectedGenres) {
          try {
            const parsed = JSON.parse(current.selectedGenres);
            if (Array.isArray(parsed)) setSelectedGenres(parsed);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {});
  }, []);

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const toggleTitleStatus = (tmdbId: number, status: TasteStatus) => {
    setTitleStatuses((prev) => {
      const next = { ...prev };
      if (next[tmdbId] === status) {
        delete next[tmdbId];
      } else {
        next[tmdbId] = status;
      }
      return next;
    });
  };

  const canContinue = selectedGenres.length >= 2;

  const handleFinish = async (skip = false) => {
    if (saving) return;
    if (!skip && !canContinue) return;
    setSaving(true);
    try {
      if (!skip) {
        if (activeProfile) {
          await tauriApi.updateProfile({
            ...activeProfile,
            selectedGenres: JSON.stringify(selectedGenres),
          });
        }
        const entries = Object.entries(titleStatuses);
        for (const [idStr, status] of entries) {
          const item = SEED_TITLES.find((t) => t.tmdbId === Number(idStr));
          if (item) {
            await tauriApi.setTasteStatus(
              item.contentType,
              item.tmdbId,
              item.title,
              status,
              item.posterPath,
              item.year
            );
          }
        }
      }
    } catch (err) {
      console.error("Errore salvataggio gusti:", err);
    } finally {
      nav.replace({ name: "loading" });
    }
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
              padding: "12px 40px 28px",
              overflow: "hidden",
            }}
          >
            <GlassSurface
              accentBorder
              style={{
                width: "100%",
                maxWidth: 920,
                maxHeight: "100%",
                padding: "28px 34px",
                borderRadius: 24,
                background: "rgba(8, 17, 26, 0.84)",
                display: "flex",
                flexDirection: "column",
                gap: 20,
                overflowY: "auto",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                }}
              >
                <div>
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      color: "var(--accent-light)",
                      fontFamily: "var(--font-body)",
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em",
                      marginBottom: 4,
                    }}
                  >
                    <Sparkles size={14} />
                    <span>Personalizzazione</span>
                  </div>
                  <h1
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 26,
                      fontWeight: 700,
                      color: "var(--text-primary)",
                    }}
                  >
                    Cosa ti piace guardare?
                  </h1>
                  <p
                    style={{
                      margin: "4px 0 0",
                      fontFamily: "var(--font-body)",
                      fontSize: 13,
                      color: "var(--text-secondary)",
                    }}
                  >
                    Seleziona almeno 2 generi che preferisci e segna qualche titolo gia visto o da vedere.
                  </p>
                </div>
              </div>

              {/* Genre Chips */}
              <div>
                <div
                  style={{
                    marginBottom: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <span
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 14,
                      fontWeight: 600,
                      color: "var(--text-primary)",
                    }}
                  >
                    Generi preferiti ({selectedGenres.length})
                  </span>
                  {!canContinue && (
                    <span
                      style={{
                        fontFamily: "var(--font-body)",
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--error)",
                      }}
                    >
                      Seleziona ancora {2 - selectedGenres.length} genere/i per continuare
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {GENRES.map((genre) => {
                    const active = selectedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => toggleGenre(genre)}
                        style={{
                          padding: "7px 14px",
                          borderRadius: 9999,
                          border: active
                            ? "1px solid var(--accent-light)"
                            : "1px solid var(--surface-border)",
                          background: active
                            ? "rgba(var(--accent-rgb), 0.28)"
                            : "rgba(255, 255, 255, 0.05)",
                          color: active
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                          fontFamily: "var(--font-body)",
                          fontSize: 13,
                          fontWeight: active ? 700 : 500,
                          cursor: "pointer",
                        }}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Popular Titles */}
              <div>
                <div
                  style={{
                    marginBottom: 10,
                    fontFamily: "var(--font-display)",
                    fontSize: 14,
                    fontWeight: 600,
                    color: "var(--text-primary)",
                  }}
                >
                  Titoli popolari
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                    gap: 12,
                  }}
                >
                  {SEED_TITLES.map((item) => {
                    const status = titleStatuses[item.tmdbId];
                    return (
                      <div
                        key={item.tmdbId}
                        style={{
                          borderRadius: 14,
                          overflow: "hidden",
                          border: status
                            ? "1px solid var(--accent-light)"
                            : "1px solid var(--surface-border)",
                          background: "rgba(12, 26, 40, 0.72)",
                          display: "flex",
                          flexDirection: "column",
                        }}
                      >
                        <div
                          style={{
                            position: "relative",
                            height: 110,
                            background: "var(--surface-2)",
                          }}
                        >
                          <img
                            src={`https://image.tmdb.org/t/p/w342${item.posterPath}`}
                            alt={item.title}
                            draggable={false}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                            }}
                          />
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              background:
                                "linear-gradient(180deg, transparent 35%, rgba(4,7,12,0.92) 100%)",
                            }}
                          />
                          <div
                            style={{
                              position: "absolute",
                              left: 10,
                              right: 10,
                              bottom: 8,
                            }}
                          >
                            <div
                              style={{
                                fontFamily: "var(--font-display)",
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#FFFFFF",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {item.title}
                            </div>
                            <div
                              style={{
                                fontFamily: "var(--font-body)",
                                fontSize: 11,
                                color: "var(--text-secondary)",
                              }}
                            >
                              {item.year} •{" "}
                              {item.contentType === "MOVIE" ? "Film" : "Serie"}
                            </div>
                          </div>
                        </div>

                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: 6,
                            padding: 8,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              toggleTitleStatus(item.tmdbId, "WATCHED")
                            }
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 4,
                              padding: "6px 8px",
                              borderRadius: 8,
                              border: "none",
                              background:
                                status === "WATCHED"
                                  ? "var(--accent)"
                                  : "rgba(255, 255, 255, 0.07)",
                              color:
                                status === "WATCHED"
                                  ? "#FFFFFF"
                                  : "var(--text-secondary)",
                              fontFamily: "var(--font-body)",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <Check size={12} />
                            <span>Visto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleTitleStatus(item.tmdbId, "WANT_TO_WATCH")
                            }
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 4,
                              padding: "6px 8px",
                              borderRadius: 8,
                              border: "none",
                              background:
                                status === "WANT_TO_WATCH"
                                  ? "var(--accent)"
                                  : "rgba(255, 255, 255, 0.07)",
                              color:
                                status === "WANT_TO_WATCH"
                                  ? "#FFFFFF"
                                  : "var(--text-secondary)",
                              fontFamily: "var(--font-body)",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            <Bookmark size={12} />
                            <span>Da vedere</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Footer */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 12,
                  paddingTop: 6,
                }}
              >
                <button
                  type="button"
                  onClick={() => handleFinish(true)}
                  disabled={saving}
                  style={{
                    padding: "10px 18px",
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
                  Salta
                </button>
                <button
                  type="button"
                  onClick={() => handleFinish(false)}
                  disabled={saving || !canContinue}
                  style={{
                    padding: "10px 26px",
                    borderRadius: 9999,
                    border: "none",
                    background: "var(--accent)",
                    color: "#FFFFFF",
                    fontFamily: "var(--font-body)",
                    fontSize: 14,
                    fontWeight: 700,
                    opacity: !canContinue ? 0.45 : 1,
                    cursor: saving ? "wait" : !canContinue ? "not-allowed" : "pointer",
                  }}
                >
                  {saving ? "Salvataggio..." : "Completa configurazione"}
                </button>
              </div>
            </GlassSurface>
          </div>
        </div>
      </OnboardingBackground>
    </div>
  );
};

export default TasteSetupScreen;
