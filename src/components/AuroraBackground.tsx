import React from "react";

export interface AuroraBackgroundProps {
  staticMode?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Ambient "Corrente" background: deep ocean vertical gradient with
 * two slow-drifting radial glows (accent top-right, deep teal bottom-left).
 */
export const AuroraBackground: React.FC<AuroraBackgroundProps> = ({
  staticMode = false,
  className = "",
  style,
}) => {
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        overflow: "hidden",
        background:
          "linear-gradient(180deg, var(--gradient-top) 0%, var(--gradient-middle) 22%, var(--gradient-bottom) 60%, var(--gradient-bottom) 100%)",
        ...style,
      }}
    >
      {/* Top-Right Accent Glow */}
      <div
        style={{
          position: "absolute",
          top: "-18%",
          right: "-12%",
          width: "72vw",
          height: "72vh",
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(var(--accent-rgb), 0.085) 0%, rgba(var(--accent-rgb), 0.03) 45%, transparent 72%)",
          animation: staticMode
            ? undefined
            : "auroraDrift1 42s linear infinite alternate",
          willChange: staticMode ? undefined : "transform",
        }}
      />

      {/* Bottom-Left Deep Teal Glow */}
      <div
        style={{
          position: "absolute",
          bottom: "-24%",
          left: "-14%",
          width: "90vw",
          height: "90vh",
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(12, 51, 72, 0.16) 0%, rgba(12, 51, 72, 0.056) 45%, transparent 72%)",
          animation: staticMode
            ? undefined
            : "auroraDrift2 56s linear infinite alternate",
          willChange: staticMode ? undefined : "transform",
        }}
      />
    </div>
  );
};
