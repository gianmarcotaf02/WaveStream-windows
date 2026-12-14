import React, { useState } from "react";
import { Film, Tv, Radio, Heart } from "lucide-react";
import { CarouselItemData } from "./types";

export interface CategoryCardProps {
  item: CarouselItemData;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onFocused?: () => void;
  isFavorite?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const CategoryCard: React.FC<CategoryCardProps> = ({
  item,
  onClick,
  onContextMenu,
  onFocused,
  isFavorite = false,
  className = "",
  style,
}) => {
  const [hovered, setHovered] = useState(false);

  const { Icon, accentColor, label } = (() => {
    switch (item.contentType) {
      case "CATEGORY_MOVIE":
        return { Icon: Film, accentColor: "#6EA8FE", label: "film" };
      case "CATEGORY_SERIES":
        return { Icon: Tv, accentColor: "#B48CFA", label: "serie" };
      case "CATEGORY_LIVE":
        return { Icon: Radio, accentColor: "#5EEAD4", label: "canali" };
      default:
        return {
          Icon: Film,
          accentColor: "var(--accent)",
          label: "contenuti",
        };
    }
  })();

  return (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
      onFocus={onFocused}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`tv-focus ${className}`.trim()}
      style={{
        position: "relative",
        width: 180,
        height: 100,
        flexShrink: 0,
        borderRadius: 12,
        padding: 12,
        border: "1px solid var(--surface-border)",
        background: `linear-gradient(135deg, color-mix(in srgb, ${accentColor} 20%, transparent) 0%, var(--surface-1) 100%)`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        alignItems: "flex-start",
        textAlign: "left",
        cursor: "pointer",
        overflow: "hidden",
        ...style,
      }}
    >
      <Icon
        size={22}
        style={{
          color: hovered ? accentColor : "var(--text-secondary)",
          transition: "color 180ms ease",
        }}
      />

      <div style={{ width: "100%", paddingRight: isFavorite ? 20 : 0 }}>
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 13,
            fontWeight: 700,
            lineHeight: "17px",
            color: hovered ? "var(--text-primary)" : "var(--text-secondary)",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {item.title}
        </div>
        {item.contentCount != null && (
          <div
            style={{
              marginTop: 2,
              fontFamily: "var(--font-body)",
              fontSize: 10,
              fontWeight: 600,
              color: accentColor,
            }}
          >
            {item.contentCount} {label}
          </div>
        )}
      </div>

      {isFavorite && (
        <Heart
          size={14}
          fill="#E8112D"
          color="#E8112D"
          style={{
            position: "absolute",
            right: 10,
            bottom: 10,
          }}
        />
      )}
    </button>
  );
};
