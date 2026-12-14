import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Film,
  Layers,
  type LucideIcon,
  Radio,
  Sparkles,
} from "lucide-react";
import { tauriApi } from "../../api/tauri";
import {
  GlassSurface,
  OnboardingBackground,
  WindowTitleBar,
} from "../../components";
import { NavProps } from "../../navigation/routes";

export interface WelcomeScreenProps {
  nav: NavProps;
}

interface WelcomeSlide {
  id: string;
  badge: string;
  title: string;
  description: string;
  Icon: LucideIcon;
  highlights: string[];
}

const SLIDES: WelcomeSlide[] = [
  {
    id: "welcome",
    badge: "Benvenuto",
    title: "Il tuo centro multimediale su Windows",
    description:
      "WaveStream riunisce Live TV, Film e Serie TV in un'interfaccia fluida con effetti Liquid Glass e player nativo ad alte prestazioni.",
    Icon: Sparkles,
    highlights: [
      "Interfaccia Aurora con temi e accenti personalizzabili",
      "Supporto multi-profilo con preferenze e cronologia separate",
      "Riproduzione hardware accelerata tramite libmpv",
    ],
  },
  {
    id: "vod",
    badge: "Cinema e Serie",
    title: "Catalogo arricchito con TMDB e valutazioni",
    description:
      "Ogni film e serie viene completato automaticamente con trame, loghi ufficiali, cast, trailer e punteggi da IMDb, Rotten Tomatoes e Metacritic.",
    Icon: Film,
    highlights: [
      "Riprendi da dove avevi lasciato su qualsiasi dispositivo",
      "Salta intro e titoli di coda con un click",
      "Sottotitoli integrati e ricerca globale istantanea",
    ],
  },
  {
    id: "live",
    badge: "Live TV e EPG",
    title: "Canali in diretta, guida TV e Multiscreen",
    description:
      "Sfoglia i canali per categoria, consulta la programmazione EPG completa e guarda fino a 4 flussi contemporaneamente in Multiscreen.",
    Icon: Radio,
    highlights: [
      "Guida EPG con avanzamento live e catchup",
      "Modalita Multiscreen a griglia fino a 4 canali",
      "Calendario e dirette Serie A integrate in Home",
    ],
  },
  {
    id: "lists",
    badge: "Organizzazione",
    title: "Liste personalizzate, preferiti e download",
    description:
      "Crea raccolte su misura, gestisci i tuoi preferiti e scarica film o episodi per guardarli anche offline.",
    Icon: Layers,
    highlights: [
      "Backup e ripristino locale completo",
      "Importazione rapida tramite Xtream Codes o link M3U",
      "Pronto per partire in pochi secondi",
    ],
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ nav }) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const current = SLIDES[slideIndex];
  const isLast = slideIndex === SLIDES.length - 1;
  const IconComp = current.Icon;

  const finishWelcome = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const prefs = await tauriApi.getPrefs();
      await tauriApi.updatePrefs({ ...prefs, welcomeShown: true });
      if (!prefs.termsAccepted) {
        nav.replace({ name: "terms" });
      } else {
        nav.replace({ name: "setup" });
      }
    } catch {
      nav.replace({ name: "terms" });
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
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px 48px 44px",
            }}
          >
            {/* Header Brand */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginBottom: 28,
              }}
            >
              <img
                src="/images/logo_hd.png"
                alt="WaveStream"
                draggable={false}
                style={{ width: 34, height: 34, objectFit: "contain" }}
              />
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 20,
                  fontWeight: 700,
                  color: "var(--text-primary)",
                }}
              >
                Wave<span style={{ color: "var(--accent-light)" }}>Stream</span>
              </span>
            </div>

            {/* Slide Card */}
            <GlassSurface
              accentBorder
              style={{
                width: "100%",
                maxWidth: 740,
                padding: "36px 40px",
                borderRadius: 24,
                background: "rgba(8, 17, 26, 0.78)",
                boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 18,
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: "rgba(var(--accent-rgb), 0.18)",
                    border: "1px solid rgba(var(--accent-rgb), 0.45)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--accent-light)",
                  }}
                >
                  <IconComp size={22} />
                </div>
                <span
                  style={{
                    padding: "4px 12px",
                    borderRadius: 9999,
                    background: "rgba(var(--accent-rgb), 0.16)",
                    color: "var(--accent-light)",
                    fontFamily: "var(--font-body)",
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                  }}
                >
                  {current.badge}
                </span>
              </div>

              <h1
                style={{
                  margin: "0 0 12px",
                  fontFamily: "var(--font-display)",
                  fontSize: 30,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  color: "var(--text-primary)",
                }}
              >
                {current.title}
              </h1>

              <p
                style={{
                  margin: "0 0 24px",
                  fontFamily: "var(--font-body)",
                  fontSize: 15,
                  lineHeight: 1.6,
                  color: "var(--text-secondary)",
                }}
              >
                {current.description}
              </p>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  marginBottom: 30,
                }}
              >
                {current.highlights.map((item) => (
                  <div
                    key={item}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "10px 14px",
                      borderRadius: 12,
                      background: "rgba(255, 255, 255, 0.05)",
                      border: "1px solid rgba(255, 255, 255, 0.07)",
                      fontFamily: "var(--font-body)",
                      fontSize: 14,
                      color: "var(--text-primary)",
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: "var(--accent-light)",
                        flexShrink: 0,
                      }}
                    />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              {/* Footer Controls */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                {/* Dots */}
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => setSlideIndex(idx)}
                      style={{
                        width: idx === slideIndex ? 26 : 8,
                        height: 8,
                        borderRadius: 9999,
                        border: "none",
                        background:
                          idx === slideIndex
                            ? "var(--accent-light)"
                            : "rgba(255, 255, 255, 0.25)",
                        cursor: "pointer",
                        transition: "width 200ms ease, background 200ms ease",
                        padding: 0,
                      }}
                    />
                  ))}
                </div>

                {/* Action Buttons */}
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {slideIndex > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "10px 16px",
                        borderRadius: 9999,
                        border: "1px solid var(--surface-border)",
                        background: "rgba(255, 255, 255, 0.06)",
                        color: "var(--text-primary)",
                        fontFamily: "var(--font-body)",
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <ArrowLeft size={16} />
                      <span>Indietro</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={finishWelcome}
                      style={{
                        padding: "10px 16px",
                        borderRadius: 9999,
                        border: "none",
                        background: "transparent",
                        color: "var(--text-tertiary)",
                        fontFamily: "var(--font-body)",
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Salta
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (isLast) {
                        finishWelcome();
                      } else {
                        setSlideIndex((i) => i + 1);
                      }
                    }}
                    disabled={submitting}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "10px 22px",
                      borderRadius: 9999,
                      border: "none",
                      background: "var(--accent)",
                      color: "#FFFFFF",
                      fontFamily: "var(--font-body)",
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: submitting ? "wait" : "pointer",
                      boxShadow: "0 8px 24px rgba(var(--accent-rgb), 0.35)",
                    }}
                  >
                    <span>{isLast ? "Inizia" : "Avanti"}</span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            </GlassSurface>
          </div>
        </div>
      </OnboardingBackground>
    </div>
  );
};

export default WelcomeScreen;
