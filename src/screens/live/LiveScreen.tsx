import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarRange,
  Clock,
  Columns3,
  Heart,
  LayoutGrid,
  Radio,
  Search,
  Tv,
  X,
} from "lucide-react";
import { AuroraBackground, GlassCard, GlassSurface, WaveForm } from "../../components";
import { Category, Channel, EpgProgram, tauriApi } from "../../api/tauri";
import { NavProps } from "../../navigation/routes";
import { EPGScreen } from "./EPGScreen";

const RECENT_CATEGORY = "Visti di recente";
const ALL_CATEGORY = "Tutti i canali";
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
const FAV_CAT_STORAGE_KEY = "wavestream_fav_live_categories";

function loadStoredFavoriteCategories(): Set<string> {
  try {
    const raw = localStorage.getItem(FAV_CAT_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveStoredFavoriteCategories(set: Set<string>) {
  try {
    localStorage.setItem(FAV_CAT_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // Ignore storage errors
  }
}

function formatHm(ms: number): string {
  return new Date(ms).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const LiveScreen: React.FC<NavProps> = ({ navigate, goBack }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORY);
  const [allChannels, setAllChannels] = useState<Channel[]>([]);
  const [recentChannelIds, setRecentChannelIds] = useState<number[]>([]);
  const [favoriteCategories, setFavoriteCategories] = useState<Set<string>>(() =>
    loadStoredFavoriteCategories()
  );
  const [currentPrograms, setCurrentPrograms] = useState<Record<number, EpgProgram | null>>({});
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "epg">("grid");
  const [loading, setLoading] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Initial load: categories, channels, 24h recent channel history, layout pref
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      tauriApi.getCategories("LIVE_TV"),
      tauriApi.getChannels(undefined, undefined, 2000, 0),
      tauriApi.getHistory().catch(() => []),
      tauriApi.getPrefs().catch(() => null),
    ])
      .then(([cats, chs, history, prefs]) => {
        if (cancelled) return;
        setCategories(cats.filter((c) => !c.isHidden));
        setAllChannels(chs.filter((c) => !c.isHidden));

        const cutoff = Date.now() - RECENT_WINDOW_MS;
        const recentIds = history
          .filter((h) => h.contentType === "CHANNEL" && h.lastWatchedAt >= cutoff)
          .sort((a, b) => b.lastWatchedAt - a.lastWatchedAt)
          .map((h) => h.contentId);
        setRecentChannelIds(Array.from(new Set(recentIds)));

        if (prefs?.liveLayoutMode === "timeline" || prefs?.liveLayoutMode === "epg") {
          setViewMode("epg");
        }
      })
      .catch((err) => {
        console.error("LiveScreen load error:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleFavoriteCategory = useCallback(
    async (e: React.MouseEvent, categoryName: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (categoryName === RECENT_CATEGORY || categoryName === ALL_CATEGORY) return;

      try {
        const isFavNow = await tauriApi.toggleCategoryFavorite("LIVE_TV", categoryName);
        setFavoriteCategories((prev) => {
          const next = new Set(prev);
          if (isFavNow) {
            next.add(categoryName);
          } else {
            next.delete(categoryName);
          }
          saveStoredFavoriteCategories(next);
          return next;
        });
        setToastMsg(
          isFavNow
            ? `"${categoryName}" aggiunta ai preferiti`
            : `"${categoryName}" rimossa dai preferiti`
        );
      } catch (err) {
        console.error("toggleCategoryFavorite error:", err);
      }
    },
    []
  );

  // Ordered sidebar categories: "Visti di recente", "Tutti i canali", favorite categories first, then rest
  const sidebarItems = useMemo(() => {
    const sortedCats = [...categories].sort((a, b) => {
      const aFav = favoriteCategories.has(a.name) ? 0 : 1;
      const bFav = favoriteCategories.has(b.name) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return a.displayOrder - b.displayOrder;
    });
    return sortedCats;
  }, [categories, favoriteCategories]);

  // Filtered channels based on selected category + search query
  const filteredChannels = useMemo(() => {
    let base: Channel[];
    if (selectedCategory === RECENT_CATEGORY) {
      const mapById = new Map(allChannels.map((c) => [c.id, c]));
      base = recentChannelIds
        .map((id) => mapById.get(id))
        .filter((c): c is Channel => Boolean(c));
    } else if (selectedCategory === ALL_CATEGORY) {
      base = allChannels;
    } else {
      base = allChannels.filter(
        (c) => (c.category ?? "") === selectedCategory
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.category ?? "").toLowerCase().includes(q)
    );
  }, [allChannels, recentChannelIds, selectedCategory, searchQuery]);

  // Load current EPG program for visible channels in Grid mode (first 60)
  useEffect(() => {
    if (viewMode !== "grid" || filteredChannels.length === 0) return;
    let cancelled = false;
    const now = Date.now();
    const target = filteredChannels.slice(0, 60);

    const fetchCurrent = async () => {
      const updates: Record<number, EpgProgram | null> = {};
      const batchSize = 10;
      for (let i = 0; i < target.length; i += batchSize) {
        if (cancelled) return;
        const batch = target.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (ch) => {
            try {
              const progs = await tauriApi.getEpgPrograms(
                ch.id,
                now - 2 * 60 * 60 * 1000,
                now + 2 * 60 * 60 * 1000
              );
              const active =
                progs.find((p) => p.startTime <= now && p.endTime > now) ?? null;
              updates[ch.id] = active;
            } catch {
              updates[ch.id] = null;
            }
          })
        );
      }
      if (!cancelled) {
        setCurrentPrograms((prev) => ({ ...prev, ...updates }));
      }
    };

    fetchCurrent();
    return () => {
      cancelled = true;
    };
  }, [filteredChannels, viewMode]);

  const openChannel = (channel: Channel, prog?: EpgProgram | null) => {
    const activeProg = prog ?? currentPrograms[channel.id] ?? null;
    navigate({
      name: "player",
      contentType: "CHANNEL",
      contentId: channel.id,
      streamUrl: channel.streamUrl,
      title: channel.name,
      subtitle: activeProg?.title ?? channel.category ?? null,
      logoUrl: channel.logoUrl,
    });
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        overflow: "hidden",
        color: "var(--text-primary)",
      }}
    >
      <AuroraBackground />

      {/* Left Categories Sidebar */}
      <aside
        style={{
          position: "relative",
          zIndex: 10,
          width: 270,
          minWidth: 270,
          height: "100%",
          background: "rgba(6, 14, 22, 0.78)",
          backdropFilter: "blur(18px)",
          borderRight: "1px solid var(--surface-border)",
          display: "flex",
          flexDirection: "column",
          padding: "16px 12px",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "0 4px 8px 4px",
          }}
        >
          <button
            type="button"
            onClick={goBack}
            className="glass-card tv-focus-pill"
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--text-primary)",
              flexShrink: 0,
            }}
            aria-label="Indietro"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              Live TV
            </h1>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              Click destro per preferiti
            </span>
          </div>
        </div>

        {/* Fixed special categories */}
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <button
            type="button"
            onClick={() => setSelectedCategory(RECENT_CATEGORY)}
            className="tv-focus-pill"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 12,
              border:
                selectedCategory === RECENT_CATEGORY
                  ? "1px solid rgba(var(--accent-rgb), 0.7)"
                  : "1px solid transparent",
              background:
                selectedCategory === RECENT_CATEGORY
                  ? "rgba(var(--accent-rgb), 0.22)"
                  : "rgba(255, 255, 255, 0.04)",
              color: "var(--text-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Clock size={15} style={{ color: "var(--accent)" }} />
              {RECENT_CATEGORY}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {recentChannelIds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedCategory(ALL_CATEGORY)}
            className="tv-focus-pill"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: 12,
              border:
                selectedCategory === ALL_CATEGORY
                  ? "1px solid rgba(var(--accent-rgb), 0.7)"
                  : "1px solid transparent",
              background:
                selectedCategory === ALL_CATEGORY
                  ? "rgba(var(--accent-rgb), 0.22)"
                  : "rgba(255, 255, 255, 0.04)",
              color: "var(--text-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Tv size={15} style={{ color: "var(--text-secondary)" }} />
              {ALL_CATEGORY}
            </span>
            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              {allChannels.length}
            </span>
          </button>
        </div>

        <div
          style={{
            height: 1,
            background: "var(--surface-border)",
            margin: "2px 4px",
          }}
        />

        {/* Scrollable playlist categories */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            paddingRight: 2,
          }}
        >
          {sidebarItems.map((cat) => {
            const isSelected = selectedCategory === cat.name;
            const isFav = favoriteCategories.has(cat.name);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                onContextMenu={(e) => handleToggleFavoriteCategory(e, cat.name)}
                className="tv-focus-pill"
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: 11,
                  border: isSelected
                    ? "1px solid rgba(var(--accent-rgb), 0.7)"
                    : "1px solid transparent",
                  background: isSelected
                    ? "rgba(var(--accent-rgb), 0.20)"
                    : "transparent",
                  color: isSelected
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: isSelected ? 600 : 500,
                  textAlign: "left",
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flex: 1,
                  }}
                >
                  {cat.name}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    flexShrink: 0,
                  }}
                >
                  {isFav && (
                    <Heart
                      size={13}
                      fill="var(--accent)"
                      style={{ color: "var(--accent)" }}
                    />
                  )}
                  <span style={{ fontSize: 11, opacity: 0.75 }}>
                    {cat.itemCount}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Content Area */}
      <main
        style={{
          position: "relative",
          zIndex: 5,
          flex: 1,
          minWidth: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "16px 24px",
          gap: 16,
          overflow: "hidden",
        }}
      >
        {/* Top Action Bar: Search + Grid/EPG Toggle + Multiscreen */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
            flexShrink: 0,
            flexWrap: "wrap",
          }}
        >
          {/* Search Bar */}
          <GlassSurface
            style={{
              flex: "1 1 280px",
              maxWidth: 460,
              height: 42,
              borderRadius: 14,
              display: "flex",
              alignItems: "center",
              padding: "0 14px",
              gap: 10,
            }}
          >
            <Search size={16} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca canale..."
              style={{
                flex: 1,
                border: "none",
                outline: "none",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontFamily: "var(--font-body)",
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--text-secondary)",
                  cursor: "pointer",
                  display: "inline-flex",
                  padding: 2,
                }}
                aria-label="Pulisci ricerca"
              >
                <X size={15} />
              </button>
            )}
          </GlassSurface>

          {/* Right Controls: View Mode Toggle + Multiscreen */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <GlassSurface
              style={{
                padding: 4,
                borderRadius: 14,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: "none",
                  background:
                    viewMode === "grid"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "transparent",
                  color:
                    viewMode === "grid"
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <LayoutGrid size={15} />
                Griglia
              </button>
              <button
                type="button"
                onClick={() => setViewMode("epg")}
                className="tv-focus-pill"
                style={{
                  padding: "7px 14px",
                  borderRadius: 10,
                  border: "none",
                  background:
                    viewMode === "epg"
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "transparent",
                  color:
                    viewMode === "epg"
                      ? "var(--text-primary)"
                      : "var(--text-secondary)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <CalendarRange size={15} />
                Timeline EPG
              </button>
            </GlassSurface>

            <button
              type="button"
              onClick={() => navigate({ name: "multiscreen" })}
              className="glass-card tv-focus-pill"
              accent-border="true"
              style={{
                padding: "10px 16px",
                borderRadius: 14,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 700,
                color: "var(--text-primary)",
                border: "1px solid rgba(var(--accent-rgb), 0.45)",
              }}
            >
              <Columns3 size={16} style={{ color: "var(--accent)" }} />
              Multiscreen
            </button>
          </div>
        </div>

        {/* Category Title */}
        {viewMode === "grid" && (
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
              flexShrink: 0,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 20,
                fontWeight: 700,
              }}
            >
              {selectedCategory}
            </h2>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {filteredChannels.length} canali
            </span>
          </div>
        )}

        {/* Content Body */}
        {loading ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
            }}
          >
            <WaveForm />
            <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              Caricamento canali Live TV...
            </span>
          </div>
        ) : viewMode === "epg" ? (
          <div style={{ flex: 1, minHeight: 0 }}>
            <EPGScreen
              embedded
              channels={filteredChannels}
              navigate={navigate}
              onChannelClick={(ch, prog) => openChannel(ch, prog)}
            />
          </div>
        ) : filteredChannels.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              color: "var(--text-secondary)",
            }}
          >
            <Tv size={40} style={{ opacity: 0.45 }} />
            <span style={{ fontSize: 14 }}>
              {selectedCategory === RECENT_CATEGORY
                ? "Nessun canale guardato nelle ultime 24 ore"
                : "Nessun canale trovato"}
            </span>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: 14,
              alignContent: "start",
              paddingBottom: 24,
            }}
          >
            {filteredChannels.map((ch) => {
              const prog = currentPrograms[ch.id] ?? null;
              let progressPct = 0;
              if (prog && prog.endTime > prog.startTime) {
                progressPct = Math.max(
                  0,
                  Math.min(
                    100,
                    ((nowMs - prog.startTime) / (prog.endTime - prog.startTime)) * 100
                  )
                );
              }

              return (
                <GlassCard
                  key={ch.id}
                  onClick={() => openChannel(ch, prog)}
                  style={{
                    padding: 14,
                    borderRadius: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    minHeight: 122,
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 12,
                        background: "rgba(255, 255, 255, 0.06)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                        flexShrink: 0,
                      }}
                    >
                      {ch.logoUrl ? (
                        <img
                          src={ch.logoUrl}
                          alt=""
                          loading="lazy"
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "contain",
                            padding: 4,
                          }}
                        />
                      ) : (
                        <Radio size={20} style={{ color: "var(--text-tertiary)" }} />
                      )}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {ch.name}
                      </div>
                      {ch.category && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--text-tertiary)",
                            marginTop: 2,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {ch.category}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Current EPG Program */}
                  <div>
                    {prog ? (
                      <>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 12,
                            color: "var(--text-secondary)",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 600,
                              color: "var(--text-primary)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {prog.title}
                          </span>
                          <span style={{ fontSize: 11, flexShrink: 0 }}>
                            {formatHm(prog.startTime)}
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 6,
                            height: 3,
                            borderRadius: 999,
                            background: "rgba(255, 255, 255, 0.12)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${progressPct}%`,
                              height: "100%",
                              background: "var(--accent)",
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 11,
                          color: "var(--text-hint)",
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: "var(--live-red)",
                          }}
                        />
                        Diretta Live
                      </div>
                    )}
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </main>

      {/* Subtle Toast */}
      {toastMsg && (
        <GlassSurface
          accentBorder
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            zIndex: 60,
            padding: "10px 18px",
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 600,
            background: "var(--glass-fill-opaque)",
          }}
        >
          {toastMsg}
        </GlassSurface>
      )}
    </div>
  );
};
