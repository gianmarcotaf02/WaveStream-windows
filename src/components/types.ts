export type AccentColorId =
  | "violet"
  | "lagoon"
  | "tide"
  | "ember"
  | "glacier"
  | "fuchsia";

export type ContentType =
  | "MOVIE"
  | "SERIES"
  | "CHANNEL"
  | "SERIEA_MATCH"
  | "CATEGORY_MOVIE"
  | "CATEGORY_SERIES"
  | "CATEGORY_LIVE"
  | string;

export interface CarouselItemData {
  id: string | number;
  title: string;
  contentType: ContentType;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  rating?: number | null;
  ratingText?: string | null;
  isWatched?: boolean;
  episodeLabel?: string | null;
  progressPercent?: number | null; // 0..1 or 0..100 (normalized in card)
  remainingMinutes?: number | null;
  contentCount?: number | null;
  isFavorite?: boolean;
  year?: number | null;
}

export interface CarouselRowData {
  id?: string;
  title: string;
  items: CarouselItemData[];
  showSeeAll?: boolean;
  isRanked?: boolean;
}

export interface ContinueWatchingItemData {
  watchProgressId: string | number;
  contentType?: "MOVIE" | "SERIES" | "EPISODE" | string;
  contentId?: number;
  seriesId?: number | null;
  streamUrl?: string | null;
  tmdbId?: number | null;
  imdbId?: string | null;
  title: string;
  posterUrl?: string | null;
  backdropUrl?: string | null;
  progressPercent: number; // 0..100
  remainingMinutes: number;
  isSeries?: boolean;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  isUpNext?: boolean;
}
