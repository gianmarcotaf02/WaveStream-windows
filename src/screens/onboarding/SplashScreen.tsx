import React, { useEffect, useRef, useState } from "react";
import { tauriApi } from "../../api/tauri";
import { AuroraBackground, WaveForm, WindowTitleBar } from "../../components";
import { NavProps, Route } from "../../navigation/routes";

export interface SplashScreenProps {
  nav: NavProps;
}

const WORDMARK = "WaveStream".split("");

// Timeline constants (ms) matching Android SplashScreen
const T_BG_END = 360;
const T_WAVE_IN_START = 360;
const T_WAVE_IN_END = 700;
const T_WORD_START = 720;
const T_WORD_STAGGER = 28;
const T_WORD_DUR = 280;
const T_CRASH_START = 1420;
const T_COVER = 2370;
const T_DRAIN = 530;
const T_MAX_HOLD_MS = 3800;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ nav }) => {
  const [phaseTime, setPhaseTime] = useState(0);
  const [crashProgress, setCrashProgress] = useState(0); // 0 -> 1 (cover), 1 -> 2 (drain)
  const targetRouteRef = useRef<Route | null>(null);
  const readyRef = useRef(false);
  const navigatedRef = useRef(false);
  const crashCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Resolve initial route from Tauri backend
  useEffect(() => {
    let cancelled = false;

    const resolveStartup = async () => {
      try {
        const [prefs, profiles, playlists] = await Promise.all([
          tauriApi.getPrefs(),
          tauriApi.getProfiles(),
          tauriApi.getPlaylists(),
        ]);

        if (cancelled) return;

        if (prefs.accentColor) {
          document.documentElement.setAttribute(
            "data-accent",
            prefs.accentColor.toLowerCase()
          );
        }

        if (!prefs.welcomeShown) {
          targetRouteRef.current = { name: "welcome" };
        } else if (!prefs.termsAccepted) {
          targetRouteRef.current = { name: "terms" };
        } else if (
          !prefs.setupComplete ||
          playlists.length === 0 ||
          profiles.length === 0
        ) {
          targetRouteRef.current = { name: "setup" };
        } else if (
          (prefs.autoStartMode === "SPECIFIC_PROFILE" ||
            prefs.autoStartMode === "specific") &&
          prefs.autoStartProfileId != null
        ) {
          const target =
            profiles.find((p) => p.id === prefs.autoStartProfileId) ??
            profiles[0];
          await tauriApi.selectProfile(target.id);
          targetRouteRef.current = { name: "loading" };
        } else if (
          prefs.autoStartMode === "LAST_USED" ||
          prefs.autoStartMode === "last"
        ) {
          const last =
            profiles.find((p) => p.isLastUsed) ??
            profiles.find((p) => p.id === prefs.currentProfileId) ??
            profiles[0];
          await tauriApi.selectProfile(last.id);
          targetRouteRef.current = { name: "loading" };
        } else if (profiles.length === 1) {
          await tauriApi.selectProfile(profiles[0].id);
          targetRouteRef.current = { name: "loading" };
        } else {
          targetRouteRef.current = { name: "profileSelection" };
        }
      } catch {
        targetRouteRef.current = { name: "welcome" };
      } finally {
        readyRef.current = true;
      }
    };

    resolveStartup();
    return () => {
      cancelled = true;
    };
  }, []);

  // 4-Act Animation Loop
  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    let crashStartReal: number | null = null;

    const tick = (now: number) => {
      const elapsed = now - start;
      setPhaseTime(elapsed);

      const canCrash =
        elapsed >= T_CRASH_START &&
        (readyRef.current || elapsed >= T_MAX_HOLD_MS);

      if (canCrash) {
        if (crashStartReal === null) {
          crashStartReal = now;
        }
        const crashElapsed = now - crashStartReal;
        const coverDur = T_COVER - T_CRASH_START;
        if (crashElapsed <= coverDur) {
          setCrashProgress(clamp01(crashElapsed / coverDur));
        } else {
          const drainElapsed = crashElapsed - coverDur;
          const drainFrac = clamp01(drainElapsed / T_DRAIN);
          setCrashProgress(1 + drainFrac);
          if (drainFrac >= 1 && !navigatedRef.current) {
            navigatedRef.current = true;
            const dest = targetRouteRef.current ?? { name: "welcome" };
            nav.replace(dest);
            return;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [nav]);

  // Draw Act 4 wave crash & drain overlay on canvas
  useEffect(() => {
    const canvas = crashCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    ctx.clearRect(0, 0, w, h);
    if (crashProgress <= 0) return;

    const accentRgb =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent-rgb")
        .trim() || "139, 92, 246";

    if (crashProgress <= 1) {
      // Rising wave crest that swells and covers the screen
      const p = easeInOutCubic(crashProgress);
      const baseLineY = h * 0.52;
      const crestY = baseLineY - p * (baseLineY + 120);
      const amp = 46 * Math.sin(p * Math.PI);

      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= 64; i++) {
        const t = i / 64;
        const x = t * w;
        const slope = -0.14 * (t - 0.5) * h * (1 - p * 0.5);
        const wave = Math.sin(t * Math.PI * 3 + p * 4) * amp;
        const y = crestY + slope + wave;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, Math.max(0, crestY - 40), 0, h);
      grad.addColorStop(0, `rgba(${accentRgb}, 0.92)`);
      grad.addColorStop(0.18, "rgba(12, 51, 72, 0.96)");
      grad.addColorStop(1, "rgba(4, 7, 12, 0.98)");
      ctx.fillStyle = grad;
      ctx.fill();

      // Crest foam highlight
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const t = i / 64;
        const x = t * w;
        const slope = -0.14 * (t - 0.5) * h * (1 - p * 0.5);
        const wave = Math.sin(t * Math.PI * 3 + p * 4) * amp;
        const y = crestY + slope + wave;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(244, 248, 252, 0.55)";
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      // Drain phase: tilted crest receding downward
      const d = easeOutCubic(crashProgress - 1);
      const topY = d * (h + 140);

      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const x = t * w;
        const y = topY - t * h * 0.17 + Math.sin(t * Math.PI * 2.5) * 18 * (1 - d);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, topY - 40, 0, h);
      grad.addColorStop(0, `rgba(${accentRgb}, 0.78)`);
      grad.addColorStop(0.25, "rgba(6, 16, 28, 0.95)");
      grad.addColorStop(1, "#04070C");
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }, [crashProgress]);

  // Act 1: logo & glow entrance
  const act1Progress = easeOutCubic(phaseTime / T_BG_END);
  // Act 2: wave reveal from center
  const act2Progress = easeOutCubic(
    (phaseTime - T_WAVE_IN_START) / (T_WAVE_IN_END - T_WAVE_IN_START)
  );
  const waveClipInset = (1 - act2Progress) * 50;
  // Fade out mark gently as crash covers screen
  const markOpacity = crashProgress > 0.65 ? clamp01(1 - (crashProgress - 0.65) / 0.35) : 1;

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
          showBranding={false}
          style={{
            background: "transparent",
            borderBottom: "none",
            backdropFilter: "none",
          }}
        />
      </div>

      {/* Centered 480x340 Brand Mark */}
      <div
        style={{
          position: "relative",
          zIndex: 5,
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: markOpacity,
          transition: "opacity 120ms linear",
        }}
      >
        <div
          style={{
            position: "relative",
            width: 480,
            height: 340,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Ambient radial accent glow */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              width: 280,
              height: 280,
              borderRadius: "50%",
              background:
                "radial-gradient(circle, rgba(var(--accent-rgb), 0.28) 0%, rgba(var(--accent-rgb), 0.06) 52%, transparent 74%)",
              opacity: act1Progress,
              transform: `scale(${0.8 + 0.2 * act1Progress})`,
              pointerEvents: "none",
            }}
          />

          {/* Act 2: 3-sinusoid WaveForm emerging behind the logo */}
          <div
            style={{
              position: "absolute",
              top: 76,
              left: "50%",
              transform: "translateX(-50%)",
              clipPath: `inset(0 ${waveClipInset}% 0 ${waveClipInset}%)`,
              opacity: act2Progress,
              pointerEvents: "none",
            }}
          >
            <WaveForm width={320} height={112} />
          </div>

          {/* Act 1: Glass Logo Badge */}
          <div
            className="glass-surface glass-accent-border"
            style={{
              position: "relative",
              zIndex: 2,
              width: 132,
              height: 132,
              borderRadius: 32,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(12, 26, 40, 0.72)",
              boxShadow:
                "0 20px 50px rgba(0, 0, 0, 0.55), 0 0 42px rgba(var(--accent-rgb), 0.22)",
              opacity: act1Progress,
              transform: `scale(${0.86 + 0.14 * act1Progress}) translateY(${(1 - act1Progress) * 14}px)`,
            }}
          >
            <img
              src="/images/logo_hd.png"
              alt="WaveStream"
              draggable={false}
              style={{
                width: 88,
                height: 88,
                objectFit: "contain",
              }}
            />
          </div>

          {/* Act 3: Letter-by-letter Wordmark Cascade */}
          <div
            aria-label="WaveStream"
            style={{
              position: "relative",
              zIndex: 2,
              marginTop: 28,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 1,
            }}
          >
            {WORDMARK.map((char, idx) => {
              const charStart = T_WORD_START + idx * T_WORD_STAGGER;
              const p = easeOutCubic((phaseTime - charStart) / T_WORD_DUR);
              const isWave = idx < 4;
              return (
                <span
                  key={`${char}-${idx}`}
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: 36,
                    fontWeight: isWave ? 700 : 500,
                    letterSpacing: "-0.02em",
                    color: isWave ? "var(--text-primary)" : "var(--accent-light)",
                    opacity: p,
                    transform: `translateY(${(1 - p) * 14}px)`,
                    display: "inline-block",
                  }}
                >
                  {char}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Act 4: Wave Crash & Drain Canvas Overlay */}
      <canvas
        ref={crashCanvasRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          width: "100%",
          height: "100%",
          zIndex: 15,
          pointerEvents: "none",
        }}
      />
    </div>
  );
};

export default SplashScreen;
