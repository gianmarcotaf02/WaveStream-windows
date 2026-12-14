import React, { useEffect, useId, useState } from "react";
import { SerieAMatch } from "../../api/tauri";
import { getTeamColors } from "./serieATeamColors";

const SLASH_MID_PERCENT = 71; // (62% + 80%) / 2

export function isSerieALive(status?: string | null): boolean {
  const s = (status ?? "").trim().toUpperCase();
  return s === "IN_PLAY" || s === "LIVE" || s === "PAUSED";
}

export function getSerieAKickoffLabel(
  match: SerieAMatch,
  nowMs: number = Date.now()
): string | null {
  const diffMin = Math.floor((match.utc_date_millis - nowMs) / 60_000);
  if (diffMin >= 0 && diffMin <= 59) {
    return `INIZIA TRA ${diffMin} MIN`;
  }
  return null;
}

export interface SerieAMatchHeroBackdropProps {
  match: SerieAMatch;
  crestSize?: number;
  crestSlashGap?: number;
}

export const SerieAMatchHeroBackdrop: React.FC<SerieAMatchHeroBackdropProps> = ({
  match,
  crestSize = 140,
  crestSlashGap = 52,
}) => {
  const uid = useId().replace(/:/g, "");
  const [homeTop, homeBottom] = getTeamColors(match.home_team?.tla);
  const [awayTop, awayBottom] = getTeamColors(match.away_team?.tla);

  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      <svg
        viewBox="0 0 1000 500"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
        }}
      >
        <defs>
          <linearGradient id={`home-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={homeTop} />
            <stop offset="100%" stopColor={homeBottom} />
          </linearGradient>
          <linearGradient id={`away-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={awayTop} />
            <stop offset="100%" stopColor={awayBottom} />
          </linearGradient>
          <linearGradient id={`sa-blue-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#04184A" stopOpacity="1" />
            <stop offset="62%" stopColor="#0B54B4" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0B54B4" stopOpacity="0" />
          </linearGradient>
        </defs>

        <polygon
          points="0,0 800,0 620,500 0,500"
          fill={`url(#home-grad-${uid})`}
        />
        <polygon
          points="800,0 1000,0 1000,500 620,500"
          fill={`url(#away-grad-${uid})`}
        />
        <rect
          x="0"
          y="0"
          width="450"
          height="500"
          fill={`url(#sa-blue-${uid})`}
        />

        <line
          x1="620"
          y1="500"
          x2="800"
          y2="0"
          stroke="#FFFFFF"
          strokeOpacity="0.10"
          strokeWidth="42"
        />
        <line
          x1="620"
          y1="500"
          x2="800"
          y2="0"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="22"
        />
        <line
          x1="620"
          y1="500"
          x2="800"
          y2="0"
          stroke="#FFFFFF"
          strokeOpacity="0.95"
          strokeWidth="8"
        />
      </svg>

      {match.home_team?.crest && (
        <img
          src={match.home_team.crest}
          alt={match.home_team?.name || "Casa"}
          draggable={false}
          style={{
            position: "absolute",
            top: "50%",
            left: `calc(${SLASH_MID_PERCENT}% - ${crestSlashGap + crestSize}px)`,
            transform: "translateY(-50%)",
            width: crestSize,
            height: crestSize,
            objectFit: "contain",
            filter: "drop-shadow(0 8px 20px rgba(0,0,0,0.45))",
          }}
        />
      )}

      {match.away_team?.crest && (
        <img
          src={match.away_team.crest}
          alt={match.away_team?.name || "Ospite"}
          draggable={false}
          style={{
            position: "absolute",
            top: "50%",
            left: `calc(${SLASH_MID_PERCENT}% + ${crestSlashGap}px)`,
            transform: "translateY(-50%)",
            width: crestSize,
            height: crestSize,
            objectFit: "contain",
            filter: "drop-shadow(0 8px 20px rgba(0,0,0,0.45))",
          }}
        />
      )}
    </div>
  );
};

export const SerieAMatchLiveBadge: React.FC = () => {
  const [pulseHigh, setPulseHigh] = useState(true);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const id = window.setInterval(() => setPulseHigh((p) => !p), 800);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "5px 12px",
        borderRadius: 9999,
        background: pulseHigh
          ? "rgba(255, 59, 48, 0.65)"
          : "rgba(255, 59, 48, 0.42)",
        border: "1px solid rgba(255, 59, 48, 0.90)",
        backdropFilter: "blur(12px)",
        transition: "background 800ms ease",
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: "50%",
          background: "#FFFFFF",
        }}
      />
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 13,
          fontWeight: 900,
          letterSpacing: "0.12em",
          color: "#FFFFFF",
        }}
      >
        LIVE
      </span>
    </div>
  );
};

export const SerieAKickoffChip: React.FC<{ label: string }> = ({ label }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      padding: "6px 12px",
      borderRadius: 10,
      background: "rgba(212, 175, 55, 0.22)",
      border: "1px solid rgba(240, 200, 90, 0.55)",
      backdropFilter: "blur(12px)",
    }}
  >
    <span
      style={{
        fontFamily: "var(--font-body)",
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: "0.12em",
        color: "#F6D97A",
      }}
    >
      {label}
    </span>
  </div>
);

export const SerieACompetitionChip: React.FC<{ matchday?: number | null }> = ({
  matchday,
}) => (
  <div
    className="glass-surface"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "5px 12px",
      borderRadius: 10,
      background: "var(--glass-fill)",
      border: "1px solid var(--surface-border-strong)",
      backdropFilter: "blur(14px)",
    }}
  >
    <img
      src="/images/ic_serie_a_logo.png"
      alt="Serie A"
      draggable={false}
      style={{ height: 18, width: "auto", objectFit: "contain" }}
    />
    <span
      style={{
        fontFamily: "var(--font-body)",
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: "0.1em",
        color: "var(--text-primary)",
      }}
    >
      SERIE A • GIORNATA {matchday ?? "-"}
    </span>
  </div>
);

export const SerieAScoreChip: React.FC<{
  homeScore: number;
  awayScore: number;
  isLive?: boolean;
}> = ({ homeScore, awayScore, isLive = false }) => (
  <div
    className="glass-surface"
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "4px 14px",
      borderRadius: 10,
      background: isLive
        ? "rgba(var(--accent-rgb), 0.26)"
        : "var(--glass-fill-strong)",
      border: isLive
        ? "1.5px solid var(--accent-light)"
        : "1px solid var(--surface-border-strong)",
      backdropFilter: "blur(14px)",
    }}
  >
    <span
      style={{
        fontFamily: "var(--font-display)",
        fontSize: 22,
        fontWeight: 900,
        color: "var(--text-primary)",
      }}
    >
      {homeScore}
    </span>
    <span
      style={{
        fontFamily: "var(--font-display)",
        fontSize: 16,
        fontWeight: 700,
        color: "var(--text-secondary)",
      }}
    >
      -
    </span>
    <span
      style={{
        fontFamily: "var(--font-display)",
        fontSize: 22,
        fontWeight: 900,
        color: "var(--text-primary)",
      }}
    >
      {awayScore}
    </span>
  </div>
);
