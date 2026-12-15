import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Columns3,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { GlassDialog, GlassSurface, WindowTitleBar } from "../../components";
import { Channel, tauriApi } from "../../api/tauri";
import { NavProps } from "../../navigation/routes";

const MAX_SLOTS = 3;
const DEFAULT_PICKER_LIMIT = 300;

interface SlotRect {
  left: string;
  top: string;
  width: string;
  height: string;
}

function getSlotLayoutRects(total: number): SlotRect[] {
  if (total <= 1) {
    return [{ left: "0%", top: "0%", width: "100%", height: "100%" }];
  }
  if (total === 2) {
    return [
      { left: "0%", top: "0%", width: "50%", height: "100%" },
      { left: "50%", top: "0%", width: "50%", height: "100%" },
    ];
  }
  return [
    { left: "0%", top: "0%", width: "60%", height: "100%" },
    { left: "60%", top: "0%", width: "40%", height: "50%" },
    { left: "60%", top: "50%", width: "40%", height: "50%" },
  ];
}

export const MultiscreenScreen: React.FC<NavProps> = ({ goBack }) => {
  const [slots, setSlots] = useState<Channel[]>([]);
  const [audioSlot, setAudioSlot] = useState<number>(0);
  const [pickerChannels, setPickerChannels] = useState<Channel[]>([]);
  const [pickerLoading, setPickerLoading] = useState<boolean>(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("Tutti");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pickerTargetIndex, setPickerTargetIndex] = useState<number | null>(null);
  const [showControls, setShowControls] = useState<boolean>(true);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  // Debounce picker search (250ms)
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 250);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  // Load live categories for picker
  useEffect(() => {
    let cancelled = false;
    tauriApi
      .getCategories("LIVE_TV")
      .then((cats) => {
        if (cancelled) return;
        const names = cats
          .filter((c) => !c.isHidden)
          .sort((a, b) => a.displayOrder - b.displayOrder)
          .map((c) => c.name);
        setCategories(names);
      })
      .catch((err) => console.error("Multiscreen getCategories error:", err));

    return () => {
      cancelled = true;
    };
  }, []);

  // Load picker channels on-demand
  useEffect(() => {
    let cancelled = false;
    const q = debouncedSearch.trim();
    setPickerLoading(true);

    const load = async () => {
      try {
        if (selectedCategory !== "Tutti") {
          const list = await tauriApi.getChannels(
            undefined,
            selectedCategory,
            undefined,
            0
          );
          if (!cancelled) {
            setPickerChannels(list.filter((c) => !c.isHidden));
          }
          return;
        }

        if (q.length >= 2) {
          const res = await tauriApi.searchGlobal(q);
          if (!cancelled) {
            setPickerChannels(res.channels.filter((c) => !c.isHidden));
          }
          return;
        }

        const list = await tauriApi.getChannels(
          undefined,
          undefined,
          DEFAULT_PICKER_LIMIT,
          0
        );
        if (!cancelled) {
          setPickerChannels(list.filter((c) => !c.isHidden));
        }
      } catch (err) {
        console.error("Multiscreen loadPickerChannels error:", err);
      } finally {
        if (!cancelled) setPickerLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [selectedCategory, debouncedSearch]);

  // Cleanup multiscreen HWNDs on unmount
  useEffect(() => {
    return () => {
      tauriApi.multiscreenClose().catch(() => {});
    };
  }, []);

  // Sync ResizeObserver with multiscreenSetBounds
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const syncBounds = () => {
      if (slots.length === 0) return;
      tauriApi.multiscreenSetBounds().catch(() => {});
    };

    syncBounds();
    const observer = new ResizeObserver(() => {
      syncBounds();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [slots.length]);

  // Open/update native multiscreen slots whenever slots array changes
  useEffect(() => {
    if (slots.length === 0) {
      tauriApi.multiscreenClose().catch(() => {});
      return;
    }

    const payload = slots.map((ch) => ({
      url: ch.streamUrl,
      title: ch.name,
      isLive: true,
    }));

    tauriApi
      .multiscreenOpen(payload)
      .then(() => {
        const clampedAudio = Math.min(audioSlot, slots.length - 1);
        setAudioSlot(clampedAudio);
        return tauriApi.multiscreenSetAudioSlot(clampedAudio);
      })
      .then(() => tauriApi.multiscreenSetBounds())
      .catch((err) => console.error("multiscreenOpen error:", err));
  }, [slots]);

  // Auto-hide controls on inactivity when streams are active
  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    if (slots.length > 0 && !pickerOpen) {
      hideTimerRef.current = window.setTimeout(() => {
        setShowControls(false);
      }, 4000);
    }
  }, [slots.length, pickerOpen]);

  useEffect(() => {
    resetHideTimer();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [resetHideTimer]);

  const handleSelectAudio = async (idx: number) => {
    setAudioSlot(idx);
    try {
      await tauriApi.multiscreenSetAudioSlot(idx);
    } catch (err) {
      console.error("multiscreenSetAudioSlot error:", err);
    }
  };

  const openPickerFor = (targetIdx: number | null) => {
    setPickerTargetIndex(targetIdx);
    setPickerOpen(true);
    setShowControls(true);
  };

  const handlePickChannel = (channel: Channel) => {
    setSlots((prev) => {
      if (pickerTargetIndex !== null && pickerTargetIndex >= 0 && pickerTargetIndex < prev.length) {
        const copy = [...prev];
        copy[pickerTargetIndex] = channel;
        return copy;
      }
      if (prev.length >= MAX_SLOTS) return prev;
      return [...prev, channel];
    });
    setPickerOpen(false);
    setPickerTargetIndex(null);
  };

  const handleRemoveSlot = (idx: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const filteredPickerChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || (selectedCategory === "Tutti" && debouncedSearch.trim().length >= 2)) {
      return pickerChannels;
    }
    return pickerChannels.filter((c) => c.name.toLowerCase().includes(q));
  }, [pickerChannels, selectedCategory, searchQuery, debouncedSearch]);

  const layoutRects = useMemo(() => getSlotLayoutRects(slots.length), [slots.length]);

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "transparent",
        overflow: "hidden",
        color: "var(--text-primary)",
      }}
    >
      <WindowTitleBar
        title="Multiscreen"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 120,
          background: "rgba(4, 7, 12, 0.62)",
        }}
      />
      {/* Empty state when no channels are selected */}
      {slots.length === 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "var(--surface-0)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            padding: 32,
          }}
        >
          <GlassSurface
            accentBorder
            style={{
              padding: "32px 40px",
              borderRadius: 24,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 14,
              maxWidth: 460,
              textAlign: "center",
            }}
          >
            <Columns3 size={42} style={{ color: "var(--accent)" }} />
            <h1
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 22,
                fontWeight: 700,
              }}
            >
              Multiscreen Live
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: "var(--text-secondary)",
                lineHeight: 1.5,
              }}
            >
              Guarda fino a 3 canali in diretta contemporaneamente. Scegli il primo canale per iniziare.
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
              <button
                type="button"
                onClick={goBack}
                className="glass-card tv-focus-pill"
                style={{
                  padding: "10px 18px",
                  borderRadius: 12,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Indietro
              </button>
              <button
                type="button"
                onClick={() => openPickerFor(null)}
                className="tv-focus-pill"
                style={{
                  padding: "10px 20px",
                  borderRadius: 12,
                  border: "none",
                  background: "var(--accent)",
                  color: "#FFFFFF",
                  fontSize: 13,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                <Plus size={16} />
                Aggiungi Canale
              </button>
            </div>
          </GlassSurface>
        </div>
      ) : (
        /* Transparent slot overlays matching native D3D11 HWND rects */
        slots.map((ch, idx) => {
          const rect = layoutRects[idx] ?? layoutRects[0];
          const hasAudio = audioSlot === idx;

          return (
            <div
              key={`${ch.id}-${idx}`}
              style={{
                position: "absolute",
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
                pointerEvents: "none",
                border: hasAudio
                  ? "2px solid rgba(var(--accent-rgb), 0.85)"
                  : "1px solid rgba(255, 255, 255, 0.12)",
                boxSizing: "border-box",
                transition: "border-color 200ms ease",
              }}
            >
              {/* Slot floating header */}
              <div
                style={{
                  position: "absolute",
                  top: 46,
                  left: 12,
                  right: 12,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  opacity: showControls ? 1 : 0,
                  transition: "opacity 220ms ease",
                  pointerEvents: showControls ? "auto" : "none",
                }}
              >
                <GlassSurface
                  style={{
                    padding: "6px 12px",
                    borderRadius: 10,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    background: "rgba(6, 12, 20, 0.72)",
                    maxWidth: "60%",
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: hasAudio ? "var(--accent)" : "var(--live-red)",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ch.name}
                  </span>
                </GlassSurface>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => handleSelectAudio(idx)}
                    className="glass-card tv-focus-pill"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: hasAudio
                        ? "rgba(var(--accent-rgb), 0.35)"
                        : "rgba(6, 12, 20, 0.72)",
                      color: hasAudio ? "#FFFFFF" : "var(--text-secondary)",
                    }}
                    title={hasAudio ? "Audio attivo" : "Attiva audio su questo slot"}
                  >
                    {hasAudio ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => openPickerFor(idx)}
                    className="glass-card tv-focus-pill"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(6, 12, 20, 0.72)",
                    }}
                    title="Cambia canale"
                  >
                    <RefreshCw size={14} />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(idx)}
                    className="glass-card tv-focus-pill"
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(6, 12, 20, 0.72)",
                    }}
                    title="Rimuovi schermo"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            </div>
          );
        })
      )}

      {/* Top-center floating control bar when active */}
      {slots.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 46,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 30,
            opacity: showControls ? 1 : 0,
            transition: "opacity 220ms ease",
            pointerEvents: showControls ? "auto" : "none",
          }}
        >
          <GlassSurface
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "rgba(6, 12, 20, 0.78)",
            }}
          >
            <button
              type="button"
              onClick={goBack}
              className="tv-focus-pill"
              style={{
                border: "none",
                background: "rgba(255, 255, 255, 0.08)",
                color: "var(--text-primary)",
                width: 32,
                height: 32,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              aria-label="Esci da Multiscreen"
            >
              <ArrowLeft size={16} />
            </button>

            <span style={{ fontSize: 12, fontWeight: 700, padding: "0 4px" }}>
              Multiscreen ({slots.length}/{MAX_SLOTS})
            </span>

            {slots.length < MAX_SLOTS && (
              <button
                type="button"
                onClick={() => openPickerFor(null)}
                className="tv-focus-pill"
                style={{
                  border: "none",
                  background: "var(--accent)",
                  color: "#FFFFFF",
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: "pointer",
                }}
              >
                <Plus size={14} />
                Aggiungi
              </button>
            )}
          </GlassSurface>
        </div>
      )}

      {/* Channel Picker Dialog */}
      <GlassDialog
        open={pickerOpen}
        onDismissRequest={() => setPickerOpen(false)}
        maxWidth={680}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <h2
              style={{
                margin: 0,
                fontFamily: "var(--font-display)",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {pickerTargetIndex !== null
                ? `Cambia canale (Slot ${pickerTargetIndex + 1})`
                : "Seleziona un canale"}
            </h2>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--text-secondary)",
                cursor: "pointer",
                padding: 4,
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Search + Category filter */}
          <div style={{ display: "flex", gap: 10 }}>
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 12px",
                borderRadius: 12,
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid var(--surface-border)",
              }}
            >
              <Search size={15} style={{ color: "var(--text-secondary)" }} />
              <input
                type="text"
                className="search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cerca canale..."
                autoFocus
                style={{
                  flex: 1,
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontSize: 13,
                }}
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: 12,
                background: "var(--surface-2)",
                color: "var(--text-primary)",
                border: "1px solid var(--surface-border)",
                fontSize: 13,
                outline: "none",
              }}
            >
              <option value="Tutti">Tutte le categorie</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Hint when showing default 300 channels */}
          {selectedCategory === "Tutti" && debouncedSearch.trim().length < 2 && (
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Mostrati i primi {DEFAULT_PICKER_LIMIT} canali. Cerca per nome o seleziona una categoria per vedere tutti i canali.
            </div>
          )}

          {/* Channel list */}
          <div
            style={{
              maxHeight: 380,
              overflowY: "auto",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
              gap: 10,
              paddingRight: 4,
            }}
          >
            {pickerLoading ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "24px 0",
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Caricamento canali...
              </div>
            ) : filteredPickerChannels.length === 0 ? (
              <div
                style={{
                  gridColumn: "1 / -1",
                  padding: "24px 0",
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-secondary)",
                }}
              >
                Nessun canale trovato
              </div>
            ) : (
              filteredPickerChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => handlePickChannel(ch)}
                className="glass-card tv-focus-pill"
                style={{
                  padding: 10,
                  borderRadius: 12,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  textAlign: "left",
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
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
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                  ) : (
                    <Radio size={14} style={{ color: "var(--text-tertiary)" }} />
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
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
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {ch.category}
                    </div>
                  )}
                </div>
              </button>
              ))
            )}
          </div>
        </div>
      </GlassDialog>
    </div>
  );
};
