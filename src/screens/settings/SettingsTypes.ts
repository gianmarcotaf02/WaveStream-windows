import pkg from "../../../package.json";

export type SettingsSectionId =
  | "profile"
  | "account"
  | "playlist"
  | "preferences"
  | "player"
  | "subtitles"
  | "movieending"
  | "epg"
  | "appearance"
  | "storage"
  | "updates"
  | "about";

export const VALID_SECTION_IDS: ReadonlySet<string> = new Set<SettingsSectionId>([
  "profile",
  "account",
  "playlist",
  "preferences",
  "player",
  "subtitles",
  "movieending",
  "epg",
  "appearance",
  "storage",
  "updates",
  "about",
]);

export interface AccentPreset {
  id: "violet" | "lagoon" | "tide" | "ember" | "glacier" | "fuchsia";
  label: string;
  description: string;
  hex: string;
  lightHex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: "violet",
    label: "Viola",
    description: "Viola intenso predefinito",
    hex: "#8B5CF6",
    lightHex: "#A78BFA",
  },
  {
    id: "lagoon",
    label: "Laguna",
    description: "Turchese acqua profonda",
    hex: "#23E0C4",
    lightHex: "#6FF2DF",
  },
  {
    id: "tide",
    label: "Marea",
    description: "Blu oceano brillante",
    hex: "#2E9BFF",
    lightHex: "#6FC4FF",
  },
  {
    id: "ember",
    label: "Brace",
    description: "Rosso corallo caldo",
    hex: "#FF4D3A",
    lightHex: "#FF8A7A",
  },
  {
    id: "glacier",
    label: "Ghiaccio",
    description: "Azzurro cristallino",
    hex: "#5AD1FF",
    lightHex: "#9BE4FF",
  },
  {
    id: "fuchsia",
    label: "Fucsia",
    description: "Magenta neon vibrante",
    hex: "#FF2D92",
    lightHex: "#FF6BB3",
  },
];

export const AVATAR_COLORS: string[] = [
  "#8B5CF6",
  "#23E0C4",
  "#2E9BFF",
  "#FF4D3A",
  "#5AD1FF",
  "#FF2D92",
  "#F5C518",
  "#4CE0A8",
];

export const AVATAR_LABELS: string[] = [
  "Onda",
  "Cinema",
  "Stella",
  "Fulmine",
  "Bussola",
  "Corona",
  "Orbite",
  "Prisma",
];

export const APP_VERSION = pkg.version;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatEpgStatus(lastUpdateMs: number): string {
  if (!lastUpdateMs || lastUpdateMs <= 0) return "Non aggiornata";
  const diffMin = Math.floor((Date.now() - lastUpdateMs) / 60_000);
  if (diffMin < 1) return "Aggiornata ora";
  if (diffMin < 60) return `Aggiornata ${diffMin} min fa`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Aggiornata ${diffHours} h fa`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Aggiornata 1 giorno fa";
  return `Aggiornata ${diffDays} giorni fa`;
}

export function formatTimestamp(tsMsOrSec: number | string | null | undefined): string {
  if (tsMsOrSec === null || tsMsOrSec === undefined || tsMsOrSec === "" || tsMsOrSec === "null") {
    return "Illimitata";
  }
  const num = typeof tsMsOrSec === "string" ? Number(tsMsOrSec) : tsMsOrSec;
  if (!Number.isFinite(num) || num <= 0) return "Non disponibile";
  // Heuristic: seconds vs milliseconds
  const ms = num < 10_000_000_000 ? num * 1000 : num;
  try {
    return new Date(ms).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "Non disponibile";
  }
}
