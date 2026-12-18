import type { SerieAMatch } from "../api/tauri";

export type MainTab =
  | "HOME"
  | "MOVIES"
  | "SERIES"
  | "FAVORITES"
  | "LISTS"
  | "HISTORY";

export type Route =
  | { name: "splash" }
  | { name: "profileSelection" }
  | { name: "welcome" }
  | { name: "terms" }
  | { name: "setup" }
  | { name: "tasteSetup" }
  | { name: "loading" }
  | { name: "main"; initialTab?: MainTab }
  | { name: "film" }
  | { name: "series" }
  | { name: "allCategories"; contentType: "movies" | "series" }
  | { name: "category"; categoryType: "movie" | "series" | "live"; categoryName: string; title: string }
  | { name: "details"; contentType: "MOVIE" | "SERIES"; contentId: number; tmdbId?: number | null }
  | { name: "person"; personId: number; personName: string }
  | { name: "live"; initialCategory?: string | null }
  | { name: "epg" }
  | { name: "multiscreen" }
  | { name: "search" }
  | { name: "history" }
  | { name: "downloads" }
  | { name: "settings"; initialSection?: string | null }
  | {
      name: "player";
      contentType: "MOVIE" | "SERIES" | "EPISODE" | "CHANNEL";
      contentId: number;
      streamUrl: string;
      title: string;
      subtitle?: string | null;
      seriesId?: number | null;
      season?: number | null;
      episode?: number | null;
      posterUrl?: string | null;
      backdropUrl?: string | null;
      logoUrl?: string | null;
      year?: number | null;
      durationMinutes?: number | null;
      genres?: string | null;
      plot?: string | null;
      imdbId?: string | null;
      tmdbId?: number | null;
      category?: string | null;
      serieAMatch?: SerieAMatch | null;
    };

export interface NavProps {
  navigate: (route: Route) => void;
  replace: (route: Route) => void;
  clearAndNavigate: (route: Route) => void;
  goBack: () => void;
}
