import React, { useEffect, useRef } from "react";

export interface WaveFormProps {
  width?: number;
  height?: number;
  className?: string;
  style?: React.CSSProperties;
}

const SEGMENTS = 72;
const WAVE_COUNT = 1.5;

function envelope(t: number): number {
  return Math.sin(t * Math.PI);
}

/**
 * Animated 3-sinusoid WaveStream loading/brand wave on a 240x84px canvas
 * with radial accent glow behind it (1600ms phase loop, 1100ms breathing).
 */
export const WaveForm: React.FC<WaveFormProps> = ({
  width = 240,
  height = 84,
  className = "",
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    const startTime = performance.now();

    const readAccentRgb = () => {
      const val = getComputedStyle(document.documentElement)
        .getPropertyValue("--accent-rgb")
        .trim();
      return val || "139, 92, 246";
    };

    const draw = (now: number) => {
      const elapsed = now - startTime;

      // Phase: 0 -> 2*PI every 1600ms (linear)
      const phase = ((elapsed % 1600) / 1600) * Math.PI * 2;

      // Amplitude breathing: 0.55 <-> 1.0 every 1100ms (ease-in-out reverse)
      const breathCycle = (elapsed % 2200) / 1100;
      const breathT = breathCycle <= 1 ? breathCycle : 2 - breathCycle;
      const easedBreath = 0.5 - 0.5 * Math.cos(breathT * Math.PI);
      const breathAmp = 0.55 + 0.45 * easedBreath;

      ctx.clearRect(0, 0, width, height);

      const accentRgb = readAccentRgb();
      const strokeScale = height / 84;
      const centerY = height / 2;

      const passes: Array<{
        phaseOffset: number;
        ampFactor: number;
        strokeStyle: string;
        lineWidth: number;
      }> = [
        {
          phaseOffset: 0.0,
          ampFactor: 1.0,
          strokeStyle: `rgba(${accentRgb}, 0.95)`,
          lineWidth: 5.5 * strokeScale,
        },
        {
          phaseOffset: 0.9,
          ampFactor: 0.7,
          strokeStyle: `rgba(${accentRgb}, 0.45)`,
          lineWidth: 3.5 * strokeScale,
        },
        {
          phaseOffset: 1.8,
          ampFactor: 0.5,
          strokeStyle: "rgba(255, 255, 255, 0.20)",
          lineWidth: 2.5 * strokeScale,
        },
      ];

      for (const pass of passes) {
        const amp = height * 0.24 * pass.ampFactor * breathAmp;
        ctx.beginPath();
        for (let i = 0; i <= SEGMENTS; i++) {
          const t = i / SEGMENTS;
          const x = t * width;
          const angle =
            t * 2 * Math.PI * WAVE_COUNT + phase + pass.phaseOffset;
          const y = centerY + Math.sin(angle) * amp * envelope(t);
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = pass.strokeStyle;
        ctx.lineWidth = pass.lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [width, height]);

  return (
    <div
      className={className}
      style={{
        position: "relative",
        width,
        height,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {/* Radial accent glow behind the wave */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          width: Math.max(width, height) * 0.55,
          height: Math.max(width, height) * 0.55,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(var(--accent-rgb), 0.16) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <canvas
        ref={canvasRef}
        style={{
          position: "relative",
          width,
          height,
          display: "block",
        }}
      />
    </div>
  );
};
