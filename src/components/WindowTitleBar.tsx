import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Maximize2, Minimize2, Minus, Square, X } from "lucide-react";

export interface WindowTitleBarProps {
  title?: string;
  showBranding?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const WindowTitleBar: React.FC<WindowTitleBarProps> = ({
  title = "WaveStream",
  showBranding = true,
  className = "",
  style,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    const syncState = async () => {
      try {
        const win = getCurrentWindow();
        setIsMaximized(await win.isMaximized());
        setIsFullscreen(await win.isFullscreen());
        unlisten = await win.onResized(async () => {
          setIsMaximized(await win.isMaximized());
          setIsFullscreen(await win.isFullscreen());
        });
      } catch {
        // Ignore when running outside Tauri webview
      }
    };

    syncState();
    return () => {
      unlisten?.();
    };
  }, []);

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch {
      // Ignore outside Tauri
    }
  };

  const handleToggleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // Ignore outside Tauri
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      const win = getCurrentWindow();
      const next = !(await win.isFullscreen());
      await win.setFullscreen(next);
      setIsFullscreen(next);
    } catch {
      // Ignore outside Tauri
    }
  };

  const handleClose = async () => {
    try {
      await getCurrentWindow().close();
    } catch {
      // Ignore outside Tauri
    }
  };

  const btnBase: React.CSSProperties = {
    width: 38,
    height: 32,
    border: "none",
    background: "transparent",
    color: "var(--text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    borderRadius: 6,
    transition: "background-color 150ms ease, color 150ms ease",
  };

  return (
    <header
      data-tauri-drag-region
      data-no-spatial-nav="true"
      className={className}
      style={{
        position: "relative",
        zIndex: 50,
        height: 36,
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 8px 0 14px",
        background: "rgba(4, 7, 12, 0.45)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(230, 245, 255, 0.06)",
        flexShrink: 0,
        ...style,
      }}
    >
      {/* Left branding (draggable) */}
      <div
        data-tauri-drag-region
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          pointerEvents: "none",
        }}
      >
        {showBranding && (
          <>
            <img
              src="/images/logo_hd.png"
              alt=""
              style={{ width: 16, height: 16, objectFit: "contain" }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 12,
                fontWeight: 600,
                color: "var(--text-secondary)",
                letterSpacing: "0.02em",
              }}
            >
              {title}
            </span>
          </>
        )}
      </div>

      {/* Right window controls */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 2,
        }}
      >
        <button
          type="button"
          aria-label="Riduci a icona"
          onClick={handleMinimize}
          style={btnBase}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
            e.currentTarget.style.color = "var(--text-primary)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent";
            e.currentTarget.style.color = "var(--text-secondary)";
          }}
        >
          <Minus size={14} />
        </button>

        <button
          type="button"
          aria-label={isMaximized ? "Ripristina" : "Ingrandisci"}
          onClick={handleToggleMaximize}
          style={btnBase}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
            e.currentTarget.style.color = "var(--text-primary)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent";
            e.currentTarget.style.color = "var(--text-secondary)";
          }}
        >
          <Square size={12} />
        </button>

        <button
          type="button"
          aria-label={isFullscreen ? "Esci da schermo intero" : "Schermo intero"}
          onClick={handleToggleFullscreen}
          style={btnBase}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(255, 255, 255, 0.08)";
            e.currentTarget.style.color = "var(--text-primary)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent";
            e.currentTarget.style.color = "var(--text-secondary)";
          }}
        >
          {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>

        <button
          type="button"
          aria-label="Chiudi"
          onClick={handleClose}
          style={btnBase}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = "rgba(232, 17, 45, 0.85)";
            e.currentTarget.style.color = "#FFFFFF";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = "transparent";
            e.currentTarget.style.color = "var(--text-secondary)";
          }}
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
};
