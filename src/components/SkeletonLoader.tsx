import React from "react";

export interface SkeletonLoaderProps {
  rows?: number;
  cardsPerRow?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const SkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  rows = 3,
  cardsPerRow = 7,
  className = "",
  style,
}) => {
  return (
    <div
      aria-busy="true"
      aria-label="Caricamento contenuti"
      className={className}
      style={{
        width: "100%",
        height: "100%",
        paddingTop: 24,
        overflow: "hidden",
        ...style,
      }}
    >
      {/* Hero Banner Skeleton */}
      <div
        className="skeleton-shimmer"
        style={{
          margin: "0 40px",
          height: 300,
          borderRadius: 16,
        }}
      />

      <div style={{ height: 24 }} />

      {/* Carousel Row Skeletons */}
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div key={rowIdx} style={{ padding: "12px 0" }}>
          <div
            className="skeleton-shimmer"
            style={{
              marginLeft: 40,
              width: 180,
              height: 20,
              borderRadius: 4,
            }}
          />
          <div style={{ height: 10 }} />
          <div
            style={{
              display: "flex",
              gap: 16,
              padding: "0 40px",
              overflow: "hidden",
            }}
          >
            {Array.from({ length: cardsPerRow }).map((__, cardIdx) => (
              <div
                key={cardIdx}
                className="skeleton-shimmer"
                style={{
                  width: 122,
                  height: 183,
                  borderRadius: 12,
                  flexShrink: 0,
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
