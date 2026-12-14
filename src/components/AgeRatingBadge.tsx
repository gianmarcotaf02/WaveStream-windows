import React from "react";

export type AgeRatingLevel = "ALL" | "TEEN" | "MATURE";

const IT_CLASSES = [6, 12, 14, 18] as const;
const ALL_AGES = new Set(["T", "TP", "G", "TV-Y", "TV-Y7", "TV-G", "0"]);
const MATURE_ONLY = new Set(["R", "NC-17", "X", "TV-MA"]);
const WITH_GUIDANCE = new Set(["PG", "TV-PG"]);

export function formatItalianAgeRating(raw?: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toUpperCase();
  if (!value) return null;

  if (ALL_AGES.has(value)) return "T";
  if (MATURE_ONLY.has(value)) return "18+";
  if (WITH_GUIDANCE.has(value)) return "6+";

  const match = value.match(/\d+/);
  if (!match) return null;
  const age = Number.parseInt(match[0], 10);
  if (Number.isNaN(age)) return null;
  if (age <= 0) return "T";

  const itClass = IT_CLASSES.find((c) => c >= age) ?? 18;
  return `${itClass}+`;
}

export function getAgeRatingLevel(label: string): AgeRatingLevel {
  const upper = label.toUpperCase();
  if (upper === "T" || upper === "6+") return "ALL";
  if (upper === "12+" || upper === "14+") return "TEEN";
  return "MATURE";
}

const LEVEL_COLORS: Record<
  AgeRatingLevel,
  { fill: string; border: string }
> = {
  ALL: {
    fill: "rgba(76, 224, 168, 0.16)",
    border: "rgba(76, 224, 168, 0.55)",
  },
  TEEN: {
    fill: "rgba(255, 183, 77, 0.16)",
    border: "rgba(255, 183, 77, 0.55)",
  },
  MATURE: {
    fill: "rgba(255, 107, 94, 0.16)",
    border: "rgba(255, 107, 94, 0.55)",
  },
};

export interface AgeRatingBadgeProps {
  rating?: string | null;
  className?: string;
  style?: React.CSSProperties;
}

export const AgeRatingBadge: React.FC<AgeRatingBadgeProps> = ({
  rating,
  className = "",
  style,
}) => {
  const label = formatItalianAgeRating(rating);
  if (!label) return null;

  const level = getAgeRatingLevel(label);
  const colors = LEVEL_COLORS[level];

  return (
    <span
      aria-label={`Eta consigliata: ${label}`}
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "2px 10px",
        borderRadius: 9999,
        backgroundColor: colors.fill,
        border: `1px solid ${colors.border}`,
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        color: "rgba(255, 255, 255, 0.95)",
        fontFamily: "var(--font-body)",
        fontSize: 13,
        fontWeight: 700,
        lineHeight: "18px",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {label}
    </span>
  );
};
