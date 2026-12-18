import React, { useEffect, useMemo, useState } from "react";
import { Play, Search, X } from "lucide-react";
import {
  Channel,
  LineupPlayer,
  MatchIncident,
  SerieAMatch,
  SerieATabellino,
  tauriApi,
} from "../../api/tauri";
import { NavProps } from "../../navigation/routes";
import {
  isSerieALive,
  SerieAMatchHeroBackdrop,
  SerieAMatchLiveBadge,
  SerieAScoreChip,
} from "./SerieAMatchHeroBackdrop";

type MatchTab = "CANALI" | "TABELLINO" | "FORMAZIONI";

export interface SerieAMatchCenterDialogProps {
  match: SerieAMatch;
  nav: NavProps;
  onClose: () => void;
}

export const SerieAMatchCenterDialog: React.FC<
  SerieAMatchCenterDialogProps
> = ({ match, nav, onClose }) => {
  const [selectedTab, setSelectedTab] = useState<MatchTab>("CANALI");
  const [channelSearch, setChannelSearch] = useState("");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [tabellino, setTabellino] = useState<SerieATabellino | null>(null);
  const [tabellinoLoading, setTabellinoLoading] = useState(true);
  const [tabellinoError, setTabellinoError] = useState(false);

  const effectiveStatus = tabellino?.status ?? match.status;
  const effectiveHomeScore = tabellino?.home_score ?? match.home_score;
  const effectiveAwayScore = tabellino?.away_score ?? match.away_score;
  const isLive = isSerieALive(effectiveStatus);
  const hasScore = effectiveHomeScore != null && effectiveAwayScore != null;
  const homeShort =
    match.home_team?.short_name || match.home_team?.name || "Casa";
  const awayShort =
    match.away_team?.short_name || match.away_team?.name || "Ospite";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    setChannelSearch("");
    let active = true;
    setChannelsLoading(true);
    tauriApi
      .getSerieAMatchChannels({
        homeName: match.home_team?.name || homeShort,
        homeShortName: homeShort,
        awayName: match.away_team?.name || awayShort,
        awayShortName: awayShort,
      })
      .then((list) => {
        if (active) setChannels(list);
      })
      .catch(() => {
        if (active) setChannels([]);
      })
      .finally(() => {
        if (active) setChannelsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [match.id, match.home_team?.name, match.away_team?.name, homeShort, awayShort]);

  useEffect(() => {
    setChannelSearch("");
    let active = true;
    setTabellinoLoading(true);
    setTabellinoError(false);
    tauriApi
      .getSerieATabellino({
        homeShortName: homeShort,
        awayShortName: awayShort,
        utcDateMillis: match.utc_date_millis,
      })
      .then((res) => {
        if (active) setTabellino(res);
      })
      .catch(() => {
        if (active) {
          setTabellino(null);
          setTabellinoError(true);
        }
      })
      .finally(() => {
        if (active) setTabellinoLoading(false);
      });
    return () => {
      active = false;
    };
  }, [match.id, match.utc_date_millis, homeShort, awayShort]);

  const groupedChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    const map = new Map<string, Channel[]>();
    for (const ch of channels) {
      const cat = ch.category?.trim() || "DAZN";
      if (
        q &&
        !ch.name.toLowerCase().includes(q) &&
        !cat.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(cat) ?? [];
      list.push(ch);
      map.set(cat, list);
    }
    return Array.from(map.entries()).map(([category, list]) => ({
      category,
      channels: [...list].sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }, [channels, channelSearch]);

  const handleChannelClick = (ch: Channel) => {
    onClose();
    nav.navigate({
      name: "player",
      contentType: "CHANNEL",
      contentId: ch.id,
      streamUrl: ch.streamUrl,
      title: ch.name,
      posterUrl: ch.logoUrl,
      category: ch.category ?? null,
      serieAMatch: match,
    });
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 120,
        background: "rgba(2, 5, 10, 0.78)",
        backdropFilter: "blur(14px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${homeShort} - ${awayShort}`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(940px, 92vw)",
          height: "min(680px, 84vh)",
          borderRadius: 20,
          background: "var(--surface-1)",
          border: "1px solid var(--surface-border-strong)",
          boxShadow: "0 28px 72px rgba(0, 0, 0, 0.72)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header 140px */}
        <div
          style={{
            position: "relative",
            height: 140,
            flexShrink: 0,
            overflow: "hidden",
          }}
        >
          <SerieAMatchHeroBackdrop
            match={match}
            crestSize={76}
            crestSlashGap={28}
          />
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(90deg, rgba(4, 7, 12, 0.85) 0%, rgba(4, 7, 12, 0.55) 45%, rgba(4, 7, 12, 0.12) 100%)",
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 52,
              background:
                "linear-gradient(180deg, transparent 0%, var(--surface-1) 100%)",
            }}
          />

          <div
            style={{
              position: "relative",
              zIndex: 2,
              height: "100%",
              padding: "14px 20px",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              boxSizing: "border-box",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-end", gap: 16 }}>
              <img
                src="/images/ic_serie_a_logo.png"
                alt="Serie A"
                draggable={false}
                style={{ height: 52, width: "auto", objectFit: "contain" }}
              />
              <div>
                {isLive && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <SerieAMatchLiveBadge />
                    {tabellino?.display_clock && (
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: 9999,
                          background: "rgba(255, 255, 255, 0.14)",
                          border: "1px solid rgba(255, 255, 255, 0.22)",
                          color: "#FFFFFF",
                          fontSize: 11.5,
                          fontWeight: 800,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {tabellino.display_clock}
                      </span>
                    )}
                  </div>
                )}
                <div
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.14em",
                    color: "rgba(255, 255, 255, 0.85)",
                    textTransform: "uppercase",
                  }}
                >
                  SERIE A • GIORNATA {match.matchday ?? "-"}
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    marginTop: 2,
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-display)",
                      fontSize: 22,
                      fontWeight: 900,
                      color: "#FFFFFF",
                      letterSpacing: "0.02em",
                    }}
                  >
                    {homeShort.toUpperCase()} - {awayShort.toUpperCase()}
                  </h2>
                  {hasScore && (
                    <SerieAScoreChip
                      homeScore={effectiveHomeScore!}
                      awayScore={effectiveAwayScore!}
                      isLive={isLive}
                    />
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi"
              className="tv-focus"
              style={{
                alignSelf: "flex-start",
                width: 36,
                height: 36,
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,0.22)",
                background: "rgba(10, 16, 26, 0.65)",
                color: "#FFFFFF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 24px",
            borderBottom: "1px solid var(--surface-border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {(
              [
                { id: "CANALI", label: "Canali" },
                { id: "TABELLINO", label: "Tabellino" },
                { id: "FORMAZIONI", label: "Formazioni" },
              ] as const
            ).map((tab) => {
              const active = selectedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedTab(tab.id)}
                  className="tv-focus"
                  style={{
                    padding: "8px 18px",
                    borderRadius: 9999,
                    border: active
                      ? "1px solid var(--accent-light)"
                      : "1px solid var(--surface-border)",
                    background: active
                      ? "rgba(var(--accent-rgb), 0.28)"
                      : "rgba(255, 255, 255, 0.05)",
                    color: active ? "#FFFFFF" : "var(--text-secondary)",
                    fontFamily: "var(--font-body)",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {selectedTab === "CANALI" && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: 260,
                padding: "7px 12px",
                borderRadius: 9999,
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid var(--surface-border)",
              }}
            >
              <Search size={14} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
              <input
                type="text"
                className="search-input"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder="Cerca canale o categoria..."
                aria-label="Cerca canale o categoria"
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: "#FFFFFF",
                  fontFamily: "var(--font-body)",
                  fontSize: 12.5,
                }}
              />
              {channelSearch && (
                <button
                  type="button"
                  onClick={() => setChannelSearch("")}
                  aria-label="Pulisci ricerca"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--text-secondary)",
                    display: "inline-flex",
                    padding: 2,
                    cursor: "pointer",
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tab Content */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "18px 24px 24px",
          }}
        >
          {selectedTab === "CANALI" && (
            <ChannelsTab
              loading={channelsLoading}
              grouped={groupedChannels}
              searchQuery={channelSearch}
              onSelect={handleChannelClick}
            />
          )}

          {selectedTab === "TABELLINO" && (
            <TabellinoTab
              loading={tabellinoLoading}
              error={tabellinoError}
              tabellino={tabellino}
            />
          )}

          {selectedTab === "FORMAZIONI" && (
            <FormazioniTab
              loading={tabellinoLoading}
              error={tabellinoError}
              tabellino={tabellino}
              homeName={homeShort}
              awayName={awayShort}
            />
          )}
        </div>
      </div>
    </div>
  );
};

const ChannelsTab: React.FC<{
  loading: boolean;
  grouped: { category: string; channels: Channel[] }[];
  searchQuery: string;
  onSelect: (ch: Channel) => void;
}> = ({ loading, grouped, searchQuery, onSelect }) => {
  if (loading) {
    return (
      <div style={centerMessageStyle}>Ricerca canali in corso...</div>
    );
  }
  if (grouped.length === 0) {
    const q = searchQuery.trim();
    return (
      <div style={centerMessageStyle}>
        {q
          ? `Nessun canale o categoria corrisponde a "${q}"`
          : "Nessun canale trovato per questa partita nella tua playlist"}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {grouped.map((group) => (
        <div key={group.category}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginBottom: 8,
              paddingBottom: 6,
              borderBottom: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.12em",
                color: "var(--accent-light)",
                textTransform: "uppercase",
              }}
            >
              {group.category}
            </span>
            <span
              style={{
                fontFamily: "var(--font-body)",
                fontSize: 12,
                color: "var(--text-tertiary)",
              }}
            >
              ({group.channels.length})
            </span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 12,
            }}
          >
            {group.channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelect(ch)}
                className="tv-focus"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: "1px solid var(--surface-border)",
                  background: "var(--glass-fill)",
                  color: "var(--text-primary)",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    minWidth: 0,
                  }}
                >
                  {ch.logoUrl && (
                    <img
                      src={ch.logoUrl}
                      alt=""
                      draggable={false}
                      style={{
                        width: 34,
                        height: 34,
                        objectFit: "contain",
                        borderRadius: 6,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <span
                    style={{
                      fontFamily: "var(--font-body)",
                      fontSize: 13.5,
                      fontWeight: 600,
                      color: "var(--text-primary)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ch.name}
                  </span>
                </div>
                <Play
                  size={16}
                  style={{ color: "var(--accent-light)", flexShrink: 0 }}
                />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

function formatPeriodLabel(raw?: string | null): string {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("half") && (lower.includes("1") || lower.includes("first"))) {
    return "1° TEMPO";
  }
  if (lower.includes("half") && (lower.includes("2") || lower.includes("second"))) {
    return "2° TEMPO";
  }
  if (lower === "ht") return "INTERVALLO";
  if (lower === "ft") return "FINE PARTITA";
  return raw || "";
}

const TabellinoTab: React.FC<{
  loading: boolean;
  error: boolean;
  tabellino: SerieATabellino | null;
}> = ({ loading, error, tabellino }) => {
  if (loading) {
    return <div style={centerMessageStyle}>Caricamento tabellino...</div>;
  }
  if (error || !tabellino) {
    return (
      <div style={centerMessageStyle}>
        Tabellino non disponibile (dati ESPN non raggiungibili o evento non trovato)
      </div>
    );
  }
  const nonPeriod = tabellino.incidents.filter(
    (i) => i.incident_type !== "period"
  );
  if (nonPeriod.length === 0) {
    return (
      <div style={centerMessageStyle}>
        Nessun evento registrato per questa partita
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {tabellino.incidents.map((inc, idx) => {
        if (inc.incident_type === "period") {
          const label = formatPeriodLabel(inc.text);
          if (!label) return null;
          return (
            <div
              key={`period-${idx}`}
              style={{
                textAlign: "center",
                padding: "8px 0",
                fontFamily: "var(--font-body)",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: "var(--text-secondary)",
              }}
            >
              {label}
            </div>
          );
        }

        return (
          <div
            key={`inc-${idx}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 64px 1fr",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              {inc.is_home && <EventBubble incident={inc} align="right" />}
            </div>
            <div
              style={{
                textAlign: "center",
                fontFamily: "var(--font-display)",
                fontSize: 13,
                fontWeight: 700,
                color: "var(--accent-light)",
              }}
            >
              {inc.time != null ? `${inc.time}'` : "-'"}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-start" }}>
              {!inc.is_home && <EventBubble incident={inc} align="left" />}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const EventBubble: React.FC<{
  incident: MatchIncident;
  align: "left" | "right";
}> = ({ incident, align }) => {
  const isRight = align === "right";
  const renderIcon = (src: string, alt: string) => (
    <img
      src={src}
      alt={alt}
      draggable={false}
      style={{ width: 18, height: 18, objectFit: "contain", flexShrink: 0 }}
    />
  );

  let content: React.ReactNode = null;
  if (incident.incident_type === "goal") {
    const icon = renderIcon("/images/ic_goal.png", "Gol");
    const text = (
      <div style={{ textAlign: isRight ? "right" : "left" }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: "#FFFFFF" }}>
          {incident.player || "Gol"}
        </div>
        {incident.assist && (
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            {incident.assist}
          </div>
        )}
      </div>
    );
    content = (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {isRight ? (
          <>
            {text}
            {icon}
          </>
        ) : (
          <>
            {icon}
            {text}
          </>
        )}
      </div>
    );
  } else if (incident.incident_type === "card") {
    const isRed = (incident.card_type || "").toLowerCase().includes("red");
    const icon = renderIcon(
      isRed ? "/images/ic_card_red.png" : "/images/ic_card_yellow.png",
      "Cartellino"
    );
    const label = (
      <span style={{ fontSize: 13, color: "#FFFFFF" }}>
        {incident.player || "Cartellino"}
      </span>
    );
    content = (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {isRight ? (
          <>
            {label}
            {icon}
          </>
        ) : (
          <>
            {icon}
            {label}
          </>
        )}
      </div>
    );
  } else if (incident.incident_type === "substitution") {
    const icon = renderIcon("/images/ic_substitution.png", "Cambio");
    const text = (
      <div style={{ textAlign: isRight ? "right" : "left" }}>
        <div style={{ fontSize: 12, color: "#5CE6A0", fontWeight: 600 }}>
          {incident.player_in || "?"}
        </div>
        <div style={{ fontSize: 12, color: "#FF7875" }}>
          {incident.player_out || "?"}
        </div>
      </div>
    );
    content = (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {isRight ? (
          <>
            {text}
            {icon}
          </>
        ) : (
          <>
            {icon}
            {text}
          </>
        )}
      </div>
    );
  } else {
    content = (
      <span style={{ fontSize: 13, color: "#FFFFFF" }}>
        {incident.player || incident.text || ""}
      </span>
    );
  }

  return (
    <div
      style={{
        padding: "7px 12px",
        borderRadius: 10,
        background: "var(--glass-fill)",
        border: "1px solid var(--surface-border)",
      }}
    >
      {content}
    </div>
  );
};

const FormazioniTab: React.FC<{
  loading: boolean;
  error: boolean;
  tabellino: SerieATabellino | null;
  homeName: string;
  awayName: string;
}> = ({ loading, error, tabellino, homeName, awayName }) => {
  if (loading) {
    return <div style={centerMessageStyle}>Caricamento formazioni...</div>;
  }
  if (error || !tabellino) {
    return <div style={centerMessageStyle}>Formazioni non disponibili</div>;
  }
  if (
    tabellino.home_players.length === 0 &&
    tabellino.away_players.length === 0
  ) {
    return (
      <div style={centerMessageStyle}>Formazioni non ancora pubblicate</div>
    );
  }

  return (
    <div>
      <div
        style={{
          fontFamily: "var(--font-body)",
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.14em",
          color: "var(--text-secondary)",
          marginBottom: 12,
        }}
      >
        {tabellino.lineups_confirmed
          ? "FORMAZIONI UFFICIALI"
          : "FORMAZIONI PROBABILI"}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 18,
        }}
      >
        <LineupColumn
          teamName={homeName}
          formation={tabellino.home_formation}
          players={tabellino.home_players}
        />
        <LineupColumn
          teamName={awayName}
          formation={tabellino.away_formation}
          players={tabellino.away_players}
        />
      </div>
    </div>
  );
};

const LineupColumn: React.FC<{
  teamName: string;
  formation: string | null;
  players: LineupPlayer[];
}> = ({ teamName, formation, players }) => {
  const starters = players.filter((p) => !p.substitute);
  const subs = players.filter((p) => p.substitute);
  const mid = Math.ceil(starters.length / 2);
  const col1 = starters.slice(0, mid);
  const col2 = starters.slice(mid);

  return (
    <div
      style={{
        padding: 16,
        borderRadius: 14,
        background: "var(--glass-fill)",
        border: "1px solid var(--surface-border)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 14,
          fontWeight: 800,
          letterSpacing: "0.1em",
          color: "var(--accent-light)",
          textTransform: "uppercase",
        }}
      >
        {teamName}
      </div>
      {formation && (
        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          Modulo {formation}
        </div>
      )}
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          letterSpacing: "0.12em",
          color: "var(--text-tertiary)",
          marginTop: 4,
        }}
      >
        TITOLARI
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 10,
        }}
      >
        {[col1, col2].map((col, idx) => (
          <div
            key={idx}
            style={{ display: "flex", flexDirection: "column", gap: 4 }}
          >
            {col.map((p, i) => (
              <div
                key={`${p.name}-${i}`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12.5,
                }}
              >
                <span
                  style={{
                    width: 20,
                    color: "#F6D97A",
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {p.shirt_number ?? "·"}
                </span>
                <span
                  style={{
                    color: "#FFFFFF",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {p.name}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {subs.length > 0 && (
        <>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: "0.12em",
              color: "var(--text-tertiary)",
              marginTop: 6,
            }}
          >
            PANCHINA
          </div>
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.45,
              color: "var(--text-secondary)",
            }}
          >
            {subs
              .map((p) =>
                p.shirt_number != null ? `${p.shirt_number}. ${p.name}` : p.name
              )
              .join(" • ")}
          </div>
        </>
      )}
    </div>
  );
};

const centerMessageStyle: React.CSSProperties = {
  minHeight: 220,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  fontFamily: "var(--font-body)",
  fontSize: 14,
  color: "var(--text-secondary)",
};
