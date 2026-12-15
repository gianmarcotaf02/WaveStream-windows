import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  ChevronDown,
  Download,
  Heart,
  History,
  Search,
  Settings,
  Shuffle,
} from "lucide-react";
import { GlassDropdownMenu, GlassDropdownMenuItem } from "../../components";
import { MainTab, NavProps } from "../../navigation/routes";

export interface MiniTopBarProps {
  profileName: string;
  selectedTab: MainTab;
  onTabSelected: (tab: MainTab) => void;
  onRandomClick?: () => void;
  nav: NavProps;
}

function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Buongiorno";
  if (hour >= 12 && hour < 18) return "Buon pomeriggio";
  return "Buonasera";
}

function formatClock(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export const MiniTopBar: React.FC<MiniTopBarProps> = ({
  profileName,
  selectedTab,
  onTabSelected,
  onRandomClick,
  nav,
}) => {
  const [clock, setClock] = useState(formatClock);
  const [openDropdown, setOpenDropdown] = useState<"MOVIES" | "SERIES" | null>(
    null
  );
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(formatClock());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!openDropdown) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener("mousedown", onDocClick);
    return () => window.removeEventListener("mousedown", onDocClick);
  }, [openDropdown]);

  const greeting = profileName
    ? `${getTimeBasedGreeting()}, ${profileName}`
    : getTimeBasedGreeting();

  const pillBtnStyle = (active: boolean): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "7px 14px",
    borderRadius: 9999,
    border: "none",
    background: active ? "rgba(var(--accent-rgb), 0.85)" : "transparent",
    color: active ? "#FFFFFF" : "var(--text-secondary)",
    fontFamily: "var(--font-body)",
    fontSize: 13.5,
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
    transition: "background 180ms ease, color 180ms ease",
    whiteSpace: "nowrap",
  });

  const iconBtnStyle = (active: boolean): React.CSSProperties => ({
    width: 34,
    height: 34,
    borderRadius: "50%",
    border: "none",
    background: active ? "rgba(var(--accent-rgb), 0.85)" : "transparent",
    color: active ? "#FFFFFF" : "var(--text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    transition: "background 180ms ease, color 180ms ease",
  });

  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 35,
        width: "100%",
        padding: "12px 28px 16px",
        background:
          "linear-gradient(180deg, rgba(4, 7, 12, 0.72) 0%, rgba(4, 7, 12, 0.34) 60%, transparent 100%)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        boxSizing: "border-box",
      }}
    >
      {/* Left: Dynamic Greeting (clickable to switch profile) */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center" }}>
        <button
          type="button"
          title="Cambia profilo"
          onClick={() => nav.navigate({ name: "profileSelection" })}
          className="tv-focus-pill"
          style={{
            border: "none",
            background: "transparent",
            padding: "4px 10px",
            borderRadius: 9999,
            fontFamily: "var(--font-display)",
            fontSize: 16,
            fontWeight: 600,
            color: "var(--text-primary)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            cursor: "pointer",
            textAlign: "left",
            maxWidth: "100%",
          }}
        >
          {greeting}
        </button>
      </div>

      {/* Center: MainNavPill */}
      <div
        ref={dropdownRef}
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          gap: 2,
          padding: "4px 6px",
          borderRadius: 9999,
          background: "rgba(4, 7, 12, 0.56)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.35)",
        }}
      >
        <button
          type="button"
          aria-label="Cerca"
          title="Cerca"
          onClick={() => nav.navigate({ name: "search" })}
          className="tv-focus-pill"
          style={iconBtnStyle(false)}
        >
          <Search size={16} />
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenDropdown(null);
            onTabSelected("HOME");
          }}
          className="tv-focus-pill"
          style={pillBtnStyle(selectedTab === "HOME")}
        >
          Home
        </button>

        {/* Film + Dropdown */}
        <div style={{ position: "relative", display: "inline-flex" }}>
          <button
            type="button"
            onClick={() => {
              onTabSelected("MOVIES");
              setOpenDropdown((prev) => (prev === "MOVIES" ? null : "MOVIES"));
            }}
            className="tv-focus-pill"
            style={pillBtnStyle(selectedTab === "MOVIES")}
          >
            <span>Film</span>
            <ChevronDown size={14} />
          </button>

          {openDropdown === "MOVIES" && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                left: 0,
                zIndex: 60,
                minWidth: 190,
              }}
            >
              <GlassDropdownMenu
                expanded
                onDismissRequest={() => setOpenDropdown(null)}
              >
                <GlassDropdownMenuItem
                  text="Categorie"
                  onClick={() => {
                    setOpenDropdown(null);
                    nav.navigate({
                      name: "allCategories",
                      contentType: "movies",
                    });
                  }}
                />
                <GlassDropdownMenuItem
                  text="Tutti i film"
                  onClick={() => {
                    setOpenDropdown(null);
                    nav.navigate({ name: "film" });
                  }}
                />
              </GlassDropdownMenu>
            </div>
          )}
        </div>

        {/* Serie + Dropdown */}
        <div style={{ position: "relative", display: "inline-flex" }}>
          <button
            type="button"
            onClick={() => {
              onTabSelected("SERIES");
              setOpenDropdown((prev) => (prev === "SERIES" ? null : "SERIES"));
            }}
            className="tv-focus-pill"
            style={pillBtnStyle(selectedTab === "SERIES")}
          >
            <span>Serie</span>
            <ChevronDown size={14} />
          </button>

          {openDropdown === "SERIES" && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                left: 0,
                zIndex: 60,
                minWidth: 190,
              }}
            >
              <GlassDropdownMenu
                expanded
                onDismissRequest={() => setOpenDropdown(null)}
              >
                <GlassDropdownMenuItem
                  text="Categorie"
                  onClick={() => {
                    setOpenDropdown(null);
                    nav.navigate({
                      name: "allCategories",
                      contentType: "series",
                    });
                  }}
                />
                <GlassDropdownMenuItem
                  text="Tutte le serie"
                  onClick={() => {
                    setOpenDropdown(null);
                    nav.navigate({ name: "series" });
                  }}
                />
              </GlassDropdownMenu>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setOpenDropdown(null);
            nav.navigate({ name: "live" });
          }}
          className="tv-focus-pill"
          style={pillBtnStyle(false)}
        >
          Live
        </button>
      </div>

      {/* Right: MainActionsPill */}
      <div
        style={{
          flex: 1,
          display: "flex",
          justifyContent: "flex-end",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 2,
            padding: "4px 10px 4px 6px",
            borderRadius: 9999,
            background: "rgba(4, 7, 12, 0.56)",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            boxShadow: "0 10px 30px rgba(0, 0, 0, 0.35)",
          }}
        >
          <button
            type="button"
            title="Preferiti"
            aria-label="Preferiti"
            onClick={() => onTabSelected("FAVORITES")}
            className="tv-focus-pill"
            style={iconBtnStyle(selectedTab === "FAVORITES")}
          >
            <Heart size={16} />
          </button>

          <button
            type="button"
            title="Liste"
            aria-label="Liste"
            onClick={() => onTabSelected("LISTS")}
            className="tv-focus-pill"
            style={iconBtnStyle(selectedTab === "LISTS")}
          >
            <Bookmark size={16} />
          </button>

          <button
            type="button"
            title="Cronologia"
            aria-label="Cronologia"
            onClick={() => onTabSelected("HISTORY")}
            className="tv-focus-pill"
            style={iconBtnStyle(selectedTab === "HISTORY")}
          >
            <History size={16} />
          </button>

          <div
            aria-hidden="true"
            style={{
              width: 1,
              height: 18,
              background: "rgba(255, 255, 255, 0.14)",
              margin: "0 4px",
            }}
          />

          {onRandomClick && (
            <button
              type="button"
              title="Sorprendimi"
              aria-label="Sorprendimi"
              onClick={onRandomClick}
              className="tv-focus-pill"
              style={iconBtnStyle(false)}
            >
              <Shuffle size={16} />
            </button>
          )}

          <button
            type="button"
            title="Download"
            aria-label="Download"
            onClick={() => nav.navigate({ name: "downloads" })}
            className="tv-focus-pill"
            style={iconBtnStyle(false)}
          >
            <Download size={16} />
          </button>

          <button
            type="button"
            title="Impostazioni"
            aria-label="Impostazioni"
            onClick={() => nav.navigate({ name: "settings" })}
            className="tv-focus-pill"
            style={iconBtnStyle(false)}
          >
            <Settings size={16} />
          </button>

          <span
            style={{
              marginLeft: 6,
              fontFamily: "var(--font-display)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-primary)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {clock}
          </span>
        </div>
      </div>
    </div>
  );
};
