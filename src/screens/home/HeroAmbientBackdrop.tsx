import React, { useEffect, useRef, useState } from "react";
import type { HeroSlide } from "./HeroCarousel";
import { SerieAMatchHeroBackdrop } from "./SerieAMatchHeroBackdrop";

function tmdbImage(path: string | null | undefined, size = "w1280"): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${normalized}`;
}

export interface HeroAmbientBackdropProps {
  slide: HeroSlide | null;
}

export const HeroAmbientBackdrop: React.FC<HeroAmbientBackdropProps> = ({
  slide,
}) => {
  const item =
    slide && slide.kind !== "serieA"
      ? slide.kind === "movie"
        ? slide.movie
        : slide.series
      : null;

  const wideUrl = item
    ? tmdbImage(item.tmdbBackdropPath, "w1280") || item.xtreamBackdropUrl || null
    : null;
  const fallbackUrl = item
    ? tmdbImage(item.tmdbPosterPath, "w780") || item.logoUrl || null
    : null;
  const backdropUrl = wideUrl || fallbackUrl;
  const isWideBackdrop = Boolean(wideUrl);

  const [currentUrl, setCurrentUrl] = useState<string | null>(backdropUrl);
  const [prevUrl, setPrevUrl] = useState<string | null>(null);
  const [fadingIn, setFadingIn] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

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

  useEffect(() => {
    if (backdropUrl === currentUrl) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPrevUrl(currentUrl);
    setCurrentUrl(backdropUrl);
    setFadingIn(false);

    const raf = window.requestAnimationFrame(() => {
      setFadingIn(true);
    });

    timerRef.current = window.setTimeout(() => {
      setPrevUrl(null);
      timerRef.current = null;
    }, 500);

    return () => {
      window.cancelAnimationFrame(raf);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [backdropUrl, currentUrl]);

  const isSerieA = slide?.kind === "serieA";

  if (!isSerieA && !currentUrl && !prevUrl) return null;

  const kenBurnsAnim =
    isWideBackdrop && !isSerieA && !reducedMotion
      ? "kenBurns 28s ease-in-out infinite"
      : undefined;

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
      {isSerieA ? (
        <SerieAMatchHeroBackdrop match={slide.match} />
      ) : (
        <>
          {prevUrl && (
            <img
              key={`prev-${prevUrl}`}
              src={prevUrl}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 22%",
                opacity: fadingIn ? 0 : 1,
                transition: "opacity 500ms ease",
                pointerEvents: "none",
              }}
            />
          )}

          {currentUrl && (
            <img
              key={`curr-${currentUrl}`}
              src={currentUrl}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                objectPosition: "center 22%",
                opacity: prevUrl ? (fadingIn ? 1 : 0) : 1,
                transition: "opacity 500ms ease",
                animation: kenBurnsAnim,
                willChange: kenBurnsAnim ? "transform" : undefined,
                pointerEvents: "none",
              }}
            />
          )}
        </>
      )}

      {/* Android TV 7-stop horizontal scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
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
          background:
            "linear-gradient(180deg, rgba(4, 7, 12, 0) 0%, rgba(4, 7, 12, 0) 46%, rgba(4, 7, 12, 0.80) 78%, rgba(4, 7, 12, 1) 100%)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
};
