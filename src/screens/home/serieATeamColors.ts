const TEAM_COLORS: Record<string, [string, string]> = {
  ATA: ["#0A1E45", "#1E56A8"],
  BOL: ["#0F1E3D", "#A3123A"],
  CAG: ["#2B0A1E", "#A3195B"],
  COM: ["#0A1C4D", "#1330A0"],
  CRE: ["#1F1F23", "#B3122E"],
  FIO: ["#241048", "#6A3FD1"],
  FRO: ["#0A2050", "#2E6FD8"],
  GEN: ["#0D1B3D", "#B01D2E"],
  MON: ["#2A0A14", "#C8102E"],
  VEN: ["#101010", "#E8720C"],
  USL: ["#5C0E20", "#B3122E"],
  VER: ["#0D1B3D", "#D9B40F"],
  INT: ["#060B18", "#0B3D91"],
  JUV: ["#0A0A0A", "#2B2B33"],
  LAZ: ["#0D2B5B", "#6EC6E8"],
  LEC: ["#5C0E20", "#B3122E"],
  MIL: ["#0A0A0A", "#B0122E"],
  NAP: ["#00284D", "#0F8CD9"],
  PAR: ["#0A1C4D", "#F2C500"],
  PIS: ["#0A0A0A", "#1E56A8"],
  ROM: ["#3D2A0A", "#8B0F2B"],
  SAS: ["#0A0A0A", "#0F9C46"],
  TOR: ["#1A0505", "#6A0F1E"],
  UDI: ["#0A0A0A", "#2B2B33"],
};

const DEFAULT_COLORS: [string, string] = ["#14171F", "#2B3242"];

const STADIUMS: Record<string, string> = {
  ATA: "Gewiss Stadium, Bergamo",
  BOL: "Renato Dall'Ara, Bologna",
  CAG: "Unipol Domus, Cagliari",
  COM: "Giuseppe Sinigaglia, Como",
  CRE: "Giovanni Zini, Cremona",
  FIO: "Artemio Franchi, Firenze",
  FRO: "Stadio Benito Stirpe, Frosinone",
  GEN: "Stadio Luigi Ferraris, Genova",
  MON: "U-Power Stadium, Monza",
  VEN: "Stadio Penzo, Venezia",
  USL: "Via del Mare, Lecce",
  VER: "Marcantonio Bentegodi, Verona",
  INT: "Giuseppe Meazza, Milano",
  JUV: "Allianz Stadium, Torino",
  LAZ: "Stadio Olimpico, Roma",
  LEC: "Via del Mare, Lecce",
  MIL: "Giuseppe Meazza, Milano",
  NAP: "Diego Armando Maradona, Napoli",
  PAR: "Ennio Tardini, Parma",
  PIS: "Arena Garibaldi, Pisa",
  ROM: "Stadio Olimpico, Roma",
  SAS: "Mapei Stadium, Reggio Emilia",
  TOR: "Olimpico Grande Torino",
  UDI: "Bluenergy Stadium, Udine",
};

export function getTeamColors(tla?: string | null): [string, string] {
  if (!tla) return DEFAULT_COLORS;
  return TEAM_COLORS[tla.trim().toUpperCase()] ?? DEFAULT_COLORS;
}

export function getStadiumForTla(tla?: string | null): string | null {
  if (!tla) return null;
  return STADIUMS[tla.trim().toUpperCase()] ?? null;
}
