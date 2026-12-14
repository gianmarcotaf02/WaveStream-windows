import React from "react";

export interface RatingsBadgesProps {
  variant?: "hero" | "compact";
  imdbRating?: string | null;
  rottenTomatoesScore?: number | null;
  audienceScore?: number | null;
  metacriticScore?: number | null;
  tmdbRating?: number | null;
  showImdbNA?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

interface RatingEntry {
  key: string;
  iconSrc: string;
  value: string;
  label: string;
  muted?: boolean;
}

export const RatingsBadges: React.FC<RatingsBadgesProps> = ({
  variant = "hero",
  imdbRating,
  rottenTomatoesScore,
  audienceScore,
  metacriticScore,
  tmdbRating,
  showImdbNA = true,
  className = "",
  style,
}) => {
  const entries: RatingEntry[] = [];

  if (imdbRating) {
    entries.push({
      key: "imdb",
      iconSrc: "/images/imdb_logo.png",
      value: imdbRating,
      label: "IMDb",
    });
  } else if (showImdbNA) {
    entries.push({
      key: "imdb-na",
      iconSrc: "/images/imdb_logo.png",
      value: "N/A",
      label: "IMDb",
      muted: true,
    });
  }

  if (rottenTomatoesScore != null) {
    entries.push({
      key: "rt",
      iconSrc: "/images/rotten_tomatoes_logo.png",
      value: `${rottenTomatoesScore}%`,
      label: "Tomatometer",
      muted: rottenTomatoesScore < 60,
    });
  }

  if (audienceScore != null) {
    entries.push({
      key: "audience",
      iconSrc: "/images/rotten_tomatoes_logo.png",
      value: `${audienceScore}%`,
      label: "Popcornmeter",
      muted: audienceScore < 60,
    });
  }

  if (metacriticScore != null) {
    entries.push({
      key: "metacritic",
      iconSrc: "/images/metacritic_logo.png",
      value: `${metacriticScore}`,
      label: "Metascore",
    });
  }

  if (tmdbRating != null && tmdbRating > 0) {
    entries.push({
      key: "tmdb",
      iconSrc: "/images/tmdb_logo.png",
      value: tmdbRating.toFixed(1),
      label: "TMDb",
    });
  }

  if (entries.length === 0) return null;

  if (variant === "compact") {
    return (
      <div
        className={className}
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          padding: "4px 0",
          ...style,
        }}
      >
        {entries.map((entry) => (
          <div
            key={entry.key}
            className="glass-surface"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 10px",
              borderRadius: 9999,
              background: "var(--glass-fill-strong)",
            }}
          >
            <img
              src={entry.iconSrc}
              alt={entry.label}
              draggable={false}
              style={{
                width: 18,
                height: 18,
                objectFit: "contain",
                opacity: entry.muted ? 0.55 : 1,
                filter: entry.muted ? "grayscale(0.7)" : undefined,
              }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 13,
                fontWeight: 700,
                color: entry.muted
                  ? "var(--text-tertiary)"
                  : "var(--text-primary)",
                whiteSpace: "nowrap",
              }}
            >
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    );
  }

  // Hero variant: icon + value, label below
  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-start",
        gap: 16,
        padding: "4px 0",
        ...style,
      }}
    >
      {entries.map((entry) => (
        <div
          key={entry.key}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <img
              src={entry.iconSrc}
              alt={entry.label}
              draggable={false}
              style={{
                width: 24,
                height: 24,
                objectFit: "contain",
                opacity: entry.muted ? 0.55 : 1,
                filter: entry.muted ? "grayscale(0.7)" : undefined,
              }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 13,
                fontWeight: 700,
                color: entry.muted
                  ? "var(--text-tertiary)"
                  : "var(--text-primary)",
                whiteSpace: "nowrap",
              }}
            >
              {entry.value}
            </span>
          </div>
          <span
            style={{
              marginTop: 3,
              fontFamily: "var(--font-body)",
              fontSize: 9,
              fontWeight: 500,
              color: "var(--text-tertiary)",
              letterSpacing: "0.02em",
            }}
          >
            {entry.label}
          </span>
        </div>
      ))}
    </div>
  );
};
