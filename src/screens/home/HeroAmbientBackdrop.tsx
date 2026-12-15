import React, { useCallback, useEffect, useRef, useState } from "react";
import type { HeroSlide } from "./HeroCarousel";
import { SerieAMatchHeroBackdrop } from "./SerieAMatchHeroBackdrop";

function tmdbImage(path: string | null | undefined, size = "w1280"): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${normalized}`;
}

function getSlideBackdropKey(slide: HeroSlide | null): string | null {
  if (!slide) return null;
  if (slide.kind === "serieA") return `serieA-${slide.match.id}`;
  if (slide.kind === "movie") return `movie-${slide.movie.id}`;
  return `series-${slide.series.id}`;
}

function resolveSlideImage(slide: HeroSlide): {
  url: string | null;
  isWide: boolean;
} {
  if (slide.kind === "serieA") {
    return { url: null, isWide: false };
  }
  const item = slide.kind === "movie" ? slide.movie : slide.series;
  const wideUrl =
    tmdbImage(item.tmdbBackdropPath, "w1280") || item.xtreamBackdropUrl || null;
  const fallbackUrl =
    tmdbImage(item.tmdbPosterPath, "w780") || item.logoUrl || null;
  return {
    url: wideUrl || fallbackUrl,
    isWide: Boolean(wideUrl),
  };
}

interface BackdropLayer {
  key: string;
  slide: HeroSlide;
  visible: boolean;
}

export interface HeroAmbientBackdropProps {
  slide: HeroSlide | null;
  scrollFade?: number;
}

export const HeroAmbientBackdrop: React.FC<HeroAmbientBackdropProps> = ({
  slide,
  scrollFade = 0,
}) => {
  const targetKey = getSlideBackdropKey(slide);

  const [layers, setLayers] = useState<BackdropLayer[]>(() =>
    slide && targetKey ? [{ key: targetKey, slide, visible: true }] : []
  );

  const pruneTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  const revealLayer = useCallback((layerKey: string) => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    // Double rAF guarantees the opacity: 0 initial frame has been committed before fading to 1
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        setLayers((prev) =>
          prev.map((l) => (l.key === layerKey ? { ...l, visible: true } : l))
        );
      });
    });
  }, []);

  useEffect(() => {
    if (!slide || !targetKey) {
      setLayers([]);
      return;
    }

    setLayers((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.key === targetKey) {
        return prev;
      }
      if (prev.length === 0 || reducedMotion) {
        return [{ key: targetKey, slide, visible: true }];
      }
      // Keep only the current base layer and append the new entering layer on top
      const base = prev.slice(-1).map((l) => ({ ...l, visible: true }));
      return [...base, { key: targetKey, slide, visible: false }];
    });
  }, [targetKey, slide, reducedMotion]);

  useEffect(() => {
    const top = layers[layers.length - 1];
    if (!top) return;

    if (!top.visible) {
      const { url } = resolveSlideImage(top.slide);
      if (top.slide.kind === "serieA" || !url) {
        revealLayer(top.key);
      } else {
        if (fallbackTimerRef.current !== null) {
          window.clearTimeout(fallbackTimerRef.current);
        }
        fallbackTimerRef.current = window.setTimeout(() => {
          revealLayer(top.key);
        }, 320);
      }
      return () => {
        if (fallbackTimerRef.current !== null) {
          window.clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
      };
    }

    if (layers.length > 1) {
      if (pruneTimerRef.current !== null) {
        window.clearTimeout(pruneTimerRef.current);
      }
      pruneTimerRef.current = window.setTimeout(() => {
        setLayers((prev) => (prev.length > 1 ? prev.slice(-1) : prev));
        pruneTimerRef.current = null;
      }, 700);
      return () => {
        if (pruneTimerRef.current !== null) {
          window.clearTimeout(pruneTimerRef.current);
          pruneTimerRef.current = null;
        }
      };
    }
  }, [layers, revealLayer]);

  useEffect(() => {
    return () => {
      if (pruneTimerRef.current !== null) window.clearTimeout(pruneTimerRef.current);
      if (fallbackTimerRef.current !== null) window.clearTimeout(fallbackTimerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (layers.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 1,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {layers.map((layer, idx) => {
        const isSerieA = layer.slide.kind === "serieA";
        const { url, isWide } = resolveSlideImage(layer.slide);
        const kenBurnsAnim =
          isWide && !isSerieA && !reducedMotion
            ? "kenBurns 28s ease-in-out infinite"
            : undefined;

        return (
          <div
            key={layer.key}
            style={{
              position: "absolute",
              inset: 0,
              zIndex: idx,
              opacity: layer.visible ? 1 : 0,
              transition: reducedMotion
                ? "none"
                : "opacity 650ms cubic-bezier(0.22, 1, 0.36, 1)",
              willChange: "opacity",
              pointerEvents: "none",
            }}
          >
            {isSerieA && layer.slide.kind === "serieA" ? (
              <SerieAMatchHeroBackdrop match={layer.slide.match} />
            ) : (
              url && (
                <img
                  src={url}
                  alt=""
                  draggable={false}
                  onLoad={() => {
                    if (!layer.visible) revealLayer(layer.key);
                  }}
                  onError={() => {
                    if (!layer.visible) revealLayer(layer.key);
                  }}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: "center 22%",
                    animation: kenBurnsAnim,
                    willChange: kenBurnsAnim ? "transform" : undefined,
                    pointerEvents: "none",
                  }}
                />
              )
            )}
          </div>
        );
      })}

      {/* Android TV 7-stop horizontal scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
          background:
            "linear-gradient(90deg, rgba(4, 7, 12, 0.92) 0%, rgba(4, 7, 12, 0.88) 34%, rgba(4, 7, 12, 0.70) 48%, rgba(4, 7, 12, 0.38) 60%, rgba(4, 7, 12, 0.10) 72%, rgba(4, 7, 12, 0) 82%, rgba(4, 7, 12, 0) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Android TV 4-stop vertical scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 11,
          background:
            "linear-gradient(180deg, rgba(4, 7, 12, 0) 0%, rgba(4, 7, 12, 0.12) 38%, rgba(4, 7, 12, 0.84) 72%, rgba(4, 7, 12, 1) 96%)",
          pointerEvents: "none",
        }}
      />

      {/* Scroll-reactive dark veil so scrolled carousels stay readable */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 12,
          background: "#04070C",
          opacity: Math.min(0.92, Math.max(0, scrollFade) * 0.92),
          pointerEvents: "none",
        }}
      />
    </div>
  );
};
