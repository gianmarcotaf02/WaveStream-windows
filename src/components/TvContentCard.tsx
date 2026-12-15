import React, { useState } from "react";
import { Check } from "lucide-react";
import { CarouselItemData } from "./types";

export interface TvContentCardProps {
  item: CarouselItemData;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onFocused?: () => void;
  customWidth?: number;
  customHeight?: number;
  fillWidth?: boolean;
  showFocusRing?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const TvContentCard: React.FC<TvContentCardProps> = ({
  item,
  onClick,
  onContextMenu,
  onFocused,
  customWidth,
  customHeight,
  fillWidth = false,
  showFocusRing = true,
  className = "",
  style,
}) => {
  const [imgError, setImgError] = useState(false);
  const [hovered, setHovered] = useState(false);

  const isChannel = item.contentType === "CHANNEL";
  const cardWidth = customWidth ?? (isChannel ? 90 : 122);
  const cardHeight = customHeight ?? (isChannel ? 70 : 183);

  const rawProgress = item.progressPercent;
  const normalizedProgress =
    rawProgress != null
      ? Math.max(0, Math.min(1, rawProgress > 1 ? rawProgress / 100 : rawProgress))
      : null;

  const ratingLabel =
    item.ratingText ||
    (item.rating != null && item.rating > 0 ? item.rating.toFixed(1) : null);

  const formatRemaining = (mins: number) => {
    if (mins >= 60) {
      return `${Math.floor(mins / 60)}h ${mins % 60}m rimasti`;
    }
    return `${mins} min rimasti`;
  };

  return (
    <div
      className={className}
      style={{
        display: "flex",
        flexDirection: "column",
        width: fillWidth ? "100%" : cardWidth,
        flexShrink: 0,
        ...style,
      }}
    >
      <button
        type="button"
        onClick={onClick}
        onContextMenu={onContextMenu}
        onFocus={onFocused}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={showFocusRing ? "tv-focus" : undefined}
        style={{
          position: "relative",
          width: "100%",
          height: fillWidth ? undefined : cardHeight,
          aspectRatio: fillWidth ? `${cardWidth} / ${cardHeight}` : undefined,
          borderRadius: 12,
          overflow: "hidden",
          padding: 0,
          border: "1px solid var(--surface-border)",
          backgroundColor: "var(--surface-1)",
          cursor: "pointer",
          display: "block",
        }}
      >
        {/* Poster / Channel Logo */}
        {!item.posterUrl || imgError ? (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 12,
              backgroundColor: "var(--surface-2)",
              color: "rgba(255, 255, 255, 0.72)",
              fontFamily: "var(--font-display)",
              fontSize: 13,
              fontWeight: 500,
              textAlign: "center",
            }}
          >
            <span
              style={{
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {item.title}
            </span>
          </div>
        ) : (
          <img
            src={item.posterUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setImgError(true)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: isChannel ? "contain" : "cover",
              padding: isChannel ? 8 : 0,
              transform: hovered ? "translateY(-2px) scale(1.04)" : "scale(1)",
              transition: "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
              display: "block",
            }}
          />
        )}

        {/* TMDB Rating Badge (top-right, hidden during Continue Watching) */}
        {normalizedProgress == null && ratingLabel && (
          <span
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              padding: "2px 6px",
              borderRadius: 6,
              backgroundColor: "rgba(4, 7, 12, 0.78)",
              color: "#FFFFFF",
              fontFamily: "var(--font-body)",
              fontSize: 10,
              fontWeight: 700,
              lineHeight: "14px",
              pointerEvents: "none",
            }}
          >
            {ratingLabel}
          </span>
        )}

        {/* Watched Badge (top-left) */}
        {item.isWatched && !item.episodeLabel && (
          <span
            aria-label="Visto"
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              width: 24,
              height: 24,
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              boxShadow: "0 2px 6px rgba(0, 0, 0, 0.45)",
            }}
          >
            <Check size={14} strokeWidth={3} color="#000000" />
          </span>
        )}

        {/* Episode Label (top-left) */}
        {item.episodeLabel && (
          <span
            style={{
              position: "absolute",
              top: 8,
              left: 8,
              padding: "2px 6px",
              borderRadius: 4,
              backgroundColor: "rgba(0, 0, 0, 0.72)",
              color: "#FFFFFF",
              fontFamily: "var(--font-body)",
              fontSize: 10,
              fontWeight: 600,
              lineHeight: "14px",
              pointerEvents: "none",
            }}
          >
            {item.episodeLabel}
          </span>
        )}

        {/* Progress Bar Overlay */}
        {normalizedProgress != null && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              padding: 8,
              background:
                "linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.82) 100%)",
              display: "flex",
              flexDirection: "column",
              gap: 4,
              pointerEvents: "none",
            }}
          >
            {item.remainingMinutes != null && (
              <span
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: 10,
                  fontWeight: 500,
                  color: "#FFFFFF",
                  textAlign: "left",
                }}
              >
                {formatRemaining(item.remainingMinutes)}
              </span>
            )}
            <div
              style={{
                width: "100%",
                height: 4,
                borderRadius: 2,
                backgroundColor: "var(--surface-border-strong)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${normalizedProgress * 100}%`,
                  height: "100%",
                  borderRadius: 2,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>
          </div>
        )}
      </button>

      {/* Title below card */}
      <span
        style={{
          marginTop: 8,
          fontFamily: "var(--font-body)",
          fontSize: 11,
          lineHeight: "15px",
          fontWeight: 500,
          color: hovered ? "var(--text-primary)" : "var(--text-secondary)",
          opacity: hovered ? 1 : 0.8,
          transform: hovered ? "translateY(-1px)" : "translateY(0)",
          transition: "color 180ms ease, opacity 180ms ease, transform 180ms ease",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
          textAlign: "left",
        }}
      >
        {item.title}
      </span>
    </div>
  );
};
