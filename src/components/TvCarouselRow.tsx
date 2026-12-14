import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import { CarouselItemData, CarouselRowData } from "./types";
import { TvContentCard } from "./TvContentCard";
import { CategoryCard } from "./CategoryCard";

const RANK_MAX = 10;

export interface TvCarouselRowProps {
  row: CarouselRowData;
  onItemClick: (item: CarouselItemData) => void;
  onItemContextMenu?: (
    item: CarouselItemData,
    e: React.MouseEvent<HTMLButtonElement>
  ) => void;
  onSeeAllClick?: () => void;
  seeAllHeaderInteractive?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const TvCarouselRow: React.FC<TvCarouselRowProps> = ({
  row,
  onItemClick,
  onItemContextMenu,
  onSeeAllClick,
  seeAllHeaderInteractive = true,
  className = "",
  style,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const scrollByAmount = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(360, el.clientWidth * 0.65);
    el.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  return (
    <section
      className={className}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "relative",
        width: "100%",
        paddingTop: 18,
        ...style,
      }}
    >
      {/* Row Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 40px",
          marginBottom: 8,
        }}
      >
        <h2
          style={{
            margin: 0,
            fontFamily: "var(--font-display)",
            fontSize: 16,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          {row.title}
        </h2>

        {row.showSeeAll &&
          (seeAllHeaderInteractive && onSeeAllClick ? (
            <button
              type="button"
              onClick={onSeeAllClick}
              className="tv-focus-pill"
              style={{
                background: "transparent",
                border: "none",
                padding: "6px 10px",
                borderRadius: 8,
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 500,
                color: "var(--text-tertiary)",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <span>Vedi tutto</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <span
              style={{
                padding: "6px 10px",
                fontFamily: "var(--font-body)",
                fontSize: 13,
                fontWeight: 500,
                color: "var(--text-tertiary)",
              }}
            >
              Vedi tutto →
            </span>
          ))}
      </div>

      {/* Empty List Placeholder */}
      {row.items.length === 0 ? (
        <div
          style={{
            margin: "0 40px",
            padding: "22px 20px",
            borderRadius: 12,
            border: "1px solid var(--surface-border-strong)",
            backgroundColor: "rgba(12, 26, 40, 0.6)",
            fontFamily: "var(--font-body)",
            fontSize: 13,
            color: "var(--text-secondary)",
          }}
        >
          Lista vuota — aggiungi film o serie dalla loro scheda
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          {/* Left Hover Scroll Arrow */}
          {hovered && (
            <button
              type="button"
              aria-label="Scorri a sinistra"
              onClick={() => scrollByAmount(-1)}
              className="glass-surface tv-focus-pill"
              style={{
                position: "absolute",
                left: 8,
                top: 86,
                zIndex: 12,
                width: 36,
                height: 36,
                borderRadius: "50%",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
                cursor: "pointer",
                background: "var(--glass-fill-opaque)",
              }}
            >
              <ChevronLeft size={18} />
            </button>
          )}

          {/* Horizontal Scroll Track */}
          <div
            ref={scrollRef}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              overflowX: "auto",
              padding: "16px 40px 20px 40px",
              scrollbarWidth: "none",
            }}
          >
            {row.items.map((item, index) => {
              const isRankedItem = Boolean(row.isRanked && index < RANK_MAX);
              const rank = index + 1;
              const isTen = rank >= 10;
              const rankInset = isRankedItem ? (isTen ? 84 : 58) : 0;
              const staggerDelay = Math.min(index, 8) * 35;

              return (
                <div
                  key={`${item.contentType}_${item.id}`}
                  className="animate-cascade-in"
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    flexShrink: 0,
                    paddingLeft: rankInset,
                    animationDelay: `${staggerDelay}ms`,
                  }}
                >
                  {isRankedItem && (
                    <span
                      aria-hidden="true"
                      style={{
                        position: "absolute",
                        left: 0,
                        top: "50%",
                        transform: "translateY(-54%)",
                        width: 120,
                        fontFamily: "var(--font-display)",
                        fontSize: isTen ? 104 : 160,
                        fontWeight: 800,
                        lineHeight: 1,
                        letterSpacing: isTen ? "-0.06em" : "-0.03em",
                        color: "transparent",
                        WebkitTextStroke: "2.5px rgba(244, 248, 252, 0.88)",
                        pointerEvents: "none",
                        userSelect: "none",
                        zIndex: 0,
                      }}
                    >
                      {rank}
                    </span>
                  )}

                  <div style={{ position: "relative", zIndex: 1 }}>
                    {item.contentType.startsWith("CATEGORY_") ? (
                      <CategoryCard
                        item={item}
                        isFavorite={item.isFavorite}
                        onClick={() => onItemClick(item)}
                        onContextMenu={(e) => onItemContextMenu?.(item, e)}
                      />
                    ) : (
                      <TvContentCard
                        item={item}
                        onClick={() => onItemClick(item)}
                        onContextMenu={(e) => onItemContextMenu?.(item, e)}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {/* See All End Card */}
            {row.showSeeAll && onSeeAllClick && (
              <button
                type="button"
                onClick={onSeeAllClick}
                className="tv-focus"
                style={{
                  width: 122,
                  height: 183,
                  flexShrink: 0,
                  borderRadius: 12,
                  border: "1px solid var(--surface-border-strong)",
                  backgroundColor: "var(--surface-3)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                }}
              >
                <ArrowRight size={22} />
                <span
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Vedi tutto
                </span>
              </button>
            )}
          </div>

          {/* Right Hover Scroll Arrow */}
          {hovered && (
            <button
              type="button"
              aria-label="Scorri a destra"
              onClick={() => scrollByAmount(1)}
              className="glass-surface tv-focus-pill"
              style={{
                position: "absolute",
                right: 8,
                top: 86,
                zIndex: 12,
                width: 36,
                height: 36,
                borderRadius: "50%",
                border: "none",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-primary)",
                cursor: "pointer",
                background: "var(--glass-fill-opaque)",
              }}
            >
              <ChevronRight size={18} />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
