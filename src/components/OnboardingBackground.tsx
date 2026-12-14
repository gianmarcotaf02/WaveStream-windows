import React from "react";

export interface OnboardingBackgroundProps {
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Full-screen onboarding background using /images/welcome_bg.png
 * with subtle Ken Burns motion and 60% dark scrim.
 */
export const OnboardingBackground: React.FC<OnboardingBackgroundProps> = ({
  children,
  className = "",
  style,
}) => {
  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        backgroundColor: "var(--surface-0)",
        ...style,
      }}
    >
      <img
        src="/images/welcome_bg.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          animation: "kenBurns 28s ease-in-out infinite",
          willChange: "transform",
          pointerEvents: "none",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "rgba(0, 0, 0, 0.60)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          height: "100%",
        }}
      >
        {children}
      </div>
    </div>
  );
};
