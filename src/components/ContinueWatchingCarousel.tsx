import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { ContinueWatchingItemData } from "./types";

export interface ContinueWatchingCarouselProps {
  title?: string;
  items: ContinueWatchingItemData[];
  onItemClick: (item: ContinueWatchingItemData) => void;
  onRemoveItem?: (item: ContinueWatchingItemData) => void;
  onItemContextMenu?: (
    item: ContinueWatchingItemData,
    e: React.MouseEvent<HTMLButtonElement>
  ) => void;
  className?: string;
  style?: React.CSSProperties;
}

export const ContinueWatchingCarousel: React.FC<
  ContinueWatchingCarouselProps
> = ({
  title = "Continua a guardare",
  items,
  onItemClick,
  onRemoveItem,
  onItemContextMenu,
  className = "",
  style,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);

  if (items.length === 0) return null;

  const scrollByAmount = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 560, behavior: "smooth" });
  };

  return (
    <section
      className={className}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        position: "relative",
        width: "100%",
        paddingTop: 14,
        ...style,
      }}
    >
      <h2
        style={{
          margin: "0 0 10px 40px",
          fontFamily: "var(--font-display)",
          fontSize: 16,
          fontWeight: 600,
          color: "var(--text-primary)",
        }}
      >
        {title}
      </h2>

      <div style={{ position: "relative" }}>
        {hovered && (
          <button
            type="button"
            aria-label="Scorri a sinistra"
            onClick={() => scrollByAmount(-1)}
            className="glass-surface tv-focus-pill"
            style={{
              position: "absolute",
              left: 8,
              top: 100,
              zIndex: 10,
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

        <div
          ref={scrollRef}
          style={{
            display: "flex",
            gap: 16,
            overflowX: "auto",
            padding: "14px 40px 18px 40px",
            scrollbarWidth: "none",
          }}
        >
          {items.map((item) => {
            const pct = Math.max(0, Math.min(100, item.progressPercent));
            return (
              <div
                key={item.watchProgressId}
                style={{
                  position: "relative",
                  width: 160,
                  flexShrink: 0,
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {onRemoveItem && (
                  <button
                    type="button"
                    aria-label="Rimuovi da Continua a guardare"
                    title="Rimuovi da Continua a guardare"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveItem(item);
                    }}
                    className="tv-focus-pill"
                    style={{
                      position: "absolute",
                      top: 6,
                      left: 6,
                      zIndex: 6,
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                      border: "1px solid rgba(255, 255, 255, 0.22)",
                      background: "rgba(4, 7, 12, 0.72)",
                      color: "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      padding: 0,
                      cursor: "pointer",
                      opacity: hovered ? 1 : 0.65,
                      transition: "opacity 160ms ease",
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onItemClick(item)}
                  onContextMenu={(e) => onItemContextMenu?.(item, e)}
                  className="tv-focus"
                  style={{
                    position: "relative",
                    width: "100%",
                    height: 240,
                    borderRadius: 10,
                    overflow: "hidden",
                    padding: 0,
                    border: "1px solid var(--surface-border)",
                    backgroundColor: "var(--surface-1)",
                    cursor: "pointer",
                    display: "block",
                  }}
                >
                  {item.posterUrl ? (
                    <img
                      src={item.posterUrl}
                      alt={item.title}
                      loading="lazy"
                      draggable={false}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 12,
                        backgroundColor: "var(--surface-2)",
                        color: "var(--text-secondary)",
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      {item.title}
                    </div>
                  )}

                  {/* Bottom gradient */}
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 60,
                      background:
                        "linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.82) 100%)",
                      pointerEvents: "none",
                    }}
                  />

                  {/* Series episode badge (top-right) */}
                  {item.isSeries &&
                    item.seasonNumber != null &&
                    item.episodeNumber != null && (
                      <span
                        style={{
                          position: "absolute",
                          top: 6,
                          right: 6,
                          padding: "2px 6px",
                          borderRadius: 4,
                          backgroundColor: "var(--accent)",
                          color: "#FFFFFF",
                          fontFamily: "var(--font-body)",
                          fontSize: 10,
                          fontWeight: 700,
                          pointerEvents: "none",
                        }}
                      >
                        S{item.seasonNumber}E{item.episodeNumber}
                      </span>
                    )}

                  {/* Remaining minutes / Up Next badge */}
                  <span
                    style={{
                      position: "absolute",
                      right: 6,
                      bottom: item.isUpNext ? 8 : 14,
                      padding: "2px 6px",
                      borderRadius: 4,
                      backgroundColor: item.isUpNext
                        ? "var(--accent)"
                        : "rgba(0, 0, 0, 0.72)",
                      color: "#FFFFFF",
                      fontFamily: "var(--font-body)",
                      fontSize: 10,
                      fontWeight: item.isUpNext ? 700 : 500,
                      pointerEvents: "none",
                    }}
                  >
                    {item.isUpNext ? "Prossimo" : `${item.remainingMinutes} min`}
                  </span>

                  {/* Progress bar */}
                  {!item.isUpNext && (
                    <div
                      style={{
                        position: "absolute",
                        left: 6,
                        right: 6,
                        bottom: 5,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: "rgba(255, 255, 255, 0.28)",
                        overflow: "hidden",
                        pointerEvents: "none",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          backgroundColor: "var(--accent)",
                        }}
                      />
                    </div>
                  )}
                </button>

                <span
                  style={{
                    marginTop: 8,
                    fontFamily: "var(--font-body)",
                    fontSize: 11,
                    lineHeight: "15px",
                    color: "var(--text-secondary)",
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
          })}
        </div>

        {hovered && (
          <button
            type="button"
            aria-label="Scorri a destra"
            onClick={() => scrollByAmount(1)}
            className="glass-surface tv-focus-pill"
            style={{
              position: "absolute",
              right: 8,
              top: 100,
              zIndex: 10,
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
    </section>
  );
};
