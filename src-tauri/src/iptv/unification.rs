use crate::iptv::name_parser::{ContentKey, ContentNameParser, StreamQuality};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MovieSourceInput {
    pub raw_name: String,
    pub stream_url: String,
    pub poster: Option<String>,
    pub backdrop: Option<String>,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub xtream_stream_id: Option<i64>,
    pub container_extension: Option<String>,
    pub rating: Option<String>,
    pub year: Option<i32>,
    pub playlist_order: i32,
    pub provider_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamProviderDto {
    pub movie_id: i64,
    pub playlist_id: i64,
    pub stream_url: String,
    pub original_name: String,
    pub category: Option<String>,
    pub category_id: Option<String>,
    pub quality: StreamQuality,
    pub resolution: Option<String>,
    pub language: Option<String>,
    pub is_hdr: bool,
    pub is_extended: bool,
    pub is_primary: bool,
    pub priority: i32,
    pub xtream_stream_id: Option<i64>,
    pub container_extension: Option<String>,
    pub provider_name: Option<String>,
    pub playlist_order: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct MovieCategoryDto {
    pub movie_id: i64,
    pub playlist_id: i64,
    pub category: String,
    pub category_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CanonicalMovieDto {
    pub id: i64,
    pub playlist_id: i64,
    pub name: String,
    pub clean_name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub backdrop_url: Option<String>,
    pub category: String,
    pub category_id: Option<String>,
    pub year: Option<i32>,
    pub rating: Option<String>,
    pub xtream_stream_id: Option<i64>,
    pub container_extension: Option<String>,
    pub quality: StreamQuality,
    pub stream_count: usize,
    pub playlist_order: i32,
    pub group_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnifiedMovieGroup {
    pub movie: CanonicalMovieDto,
    pub providers: Vec<StreamProviderDto>,
    pub categories: Vec<MovieCategoryDto>,
}

/// Optional DB persistence interface for `MovieUnificationService` (wired in Phase 2A).
pub trait MovieUnificationStore: Send + Sync {
    fn replace_playlist_unified_movies(
        &self,
        playlist_id: i64,
        groups: &[UnifiedMovieGroup],
    ) -> anyhow::Result<usize>;
    fn count_movies_by_playlist(&self, playlist_id: i64) -> anyhow::Result<usize>;
}

/// Groups duplicate/multi-quality movie sources by canonical `ContentKey` (title + year).
#[derive(Clone, Default)]
pub struct MovieUnificationService {
    name_parser: ContentNameParser,
    store: Option<Arc<dyn MovieUnificationStore>>,
}

impl MovieUnificationService {
    pub fn new(
        name_parser: ContentNameParser,
        store: Option<Arc<dyn MovieUnificationStore>>,
    ) -> Self {
        Self { name_parser, store }
    }

    fn title_for(&self, raw_name: &str) -> String {
        let stripped = ContentKey::strip_duplicate_marker(raw_name);
        let cleaned = self.name_parser.clean_title(&stripped);
        if cleaned.trim().is_empty() {
            stripped
        } else {
            cleaned
        }
    }

    fn quality_rank_of(&self, raw_name: &str) -> i32 {
        self.name_parser.detect_quality(raw_name).rank()
    }

    /// Pure grouping of `MovieSourceInput` items into `UnifiedMovieGroup` entries.
    pub fn group_movies(
        &self,
        playlist_id: i64,
        inputs: Vec<MovieSourceInput>,
    ) -> Vec<UnifiedMovieGroup> {
        if inputs.is_empty() {
            return Vec::new();
        }

        let groups = ContentKey::group_by_title_and_year_with_keys(
            inputs,
            |item| self.title_for(&item.raw_name),
            |item| item.year,
        );

        let mut result = Vec::with_capacity(groups.len());
        for (norm_title, mut group) in groups {
            group.sort_by(|a, b| {
                self.quality_rank_of(&b.raw_name)
                    .cmp(&self.quality_rank_of(&a.raw_name))
            });

            let Some(primary) = group.first().cloned() else {
                continue;
            };
            let clean_title = {
                let t = self.title_for(&primary.raw_name);
                if t.trim().is_empty() {
                    primary.raw_name.trim().to_string()
                } else {
                    t
                }
            };
            let year = group.iter().find_map(|s| s.year);
            let group_key = ContentKey::group_key_normalized(&norm_title, year);
            let primary_parsed =
                self.name_parser
                    .parse(&primary.raw_name, primary.category.as_deref(), None, 100, true);
            let primary_category = self
                .name_parser
                .normalize_movie_category(primary.category.as_deref());

            let poster = group.iter().find_map(|s| s.poster.clone());
            let backdrop = group.iter().find_map(|s| s.backdrop.clone());
            let rating = group.iter().find_map(|s| s.rating.clone());

            let providers: Vec<StreamProviderDto> = group
                .iter()
                .enumerate()
                .map(|(idx, src)| {
                    let parsed = self.name_parser.parse(
                        &src.raw_name,
                        src.category.as_deref(),
                        None,
                        100,
                        true,
                    );
                    let resolution = self
                        .name_parser
                        .detect_resolution(&src.raw_name)
                        .map(|s| s.to_string());
                    StreamProviderDto {
                        movie_id: 0,
                        playlist_id,
                        stream_url: src.stream_url.clone(),
                        original_name: src.raw_name.clone(),
                        category: Some(
                            self.name_parser
                                .normalize_movie_category(src.category.as_deref()),
                        ),
                        category_id: src.category_id.clone(),
                        quality: parsed.quality,
                        resolution,
                        language: parsed.language,
                        is_hdr: parsed.is_hdr,
                        is_extended: parsed.is_extended,
                        is_primary: idx == 0,
                        priority: (group.len() - idx) as i32,
                        xtream_stream_id: src.xtream_stream_id,
                        container_extension: src.container_extension.clone(),
                        provider_name: src.provider_name.clone(),
                        playlist_order: src.playlist_order,
                    }
                })
                .collect();

            let mut seen_cats: HashSet<String> = HashSet::new();
            let mut categories = Vec::new();
            for src in &group {
                let cat = self
                    .name_parser
                    .normalize_movie_category(src.category.as_deref());
                if seen_cats.insert(cat.clone()) {
                    categories.push(MovieCategoryDto {
                        movie_id: 0,
                        playlist_id,
                        category: cat,
                        category_id: src.category_id.clone(),
                    });
                }
            }

            let movie = CanonicalMovieDto {
                id: 0,
                playlist_id,
                name: clean_title.clone(),
                clean_name: clean_title,
                stream_url: primary.stream_url,
                logo_url: poster,
                backdrop_url: backdrop,
                category: primary_category,
                category_id: primary.category_id,
                year,
                rating,
                xtream_stream_id: primary.xtream_stream_id,
                container_extension: primary.container_extension,
                quality: primary_parsed.quality,
                stream_count: providers.len(),
                playlist_order: primary.playlist_order,
                group_key,
            };

            result.push(UnifiedMovieGroup {
                movie,
                providers,
                categories,
            });
        }

        result
    }

    /// Groups and persists via the attached `MovieUnificationStore` if present.
    pub fn persist_grouped_movies(
        &self,
        playlist_id: i64,
        inputs: Vec<MovieSourceInput>,
    ) -> anyhow::Result<usize> {
        let groups = self.group_movies(playlist_id, inputs);
        let count = groups.len();
        if let Some(store) = &self.store {
            return store.replace_playlist_unified_movies(playlist_id, &groups);
        }
        Ok(count)
    }

    /// Computes incremental diff between incoming Xtream VOD sources and existing `(xtream_id, original_name)` pairs.
    pub fn compute_incremental_diff<'a>(
        &self,
        inputs: &'a [MovieSourceInput],
        existing_by_xtream: &HashMap<i64, String>,
    ) -> (Vec<&'a MovieSourceInput>, Vec<i64>) {
        let mut incoming_ids = HashSet::with_capacity(inputs.len());
        let mut to_place = Vec::new();
        for src in inputs {
            let Some(xid) = src.xtream_stream_id else {
                continue;
            };
            incoming_ids.insert(xid);
            match existing_by_xtream.get(&xid) {
                Some(prev_name) if prev_name == &src.raw_name => {}
                _ => to_place.push(src),
            }
        }
        let removed_ids: Vec<i64> = existing_by_xtream
            .keys()
            .copied()
            .filter(|id| !incoming_ids.contains(id))
            .collect();
        (to_place, removed_ids)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_movie_unification_groups_multi_quality() {
        let svc = MovieUnificationService::new(ContentNameParser::new(), None);
        let inputs = vec![
            MovieSourceInput {
                raw_name: "Matrix (1999) 720p ITA".into(),
                stream_url: "http://host/1.mp4".into(),
                poster: None,
                backdrop: None,
                category: Some("Film Azione".into()),
                category_id: Some("1".into()),
                xtream_stream_id: Some(1),
                container_extension: Some("mp4".into()),
                rating: None,
                year: Some(1999),
                playlist_order: 1,
                provider_name: None,
            },
            MovieSourceInput {
                raw_name: "Matrix (1999) 4K HDR".into(),
                stream_url: "http://host/2.mkv".into(),
                poster: Some("http://img/matrix.jpg".into()),
                backdrop: None,
                category: Some("Film Sci-Fi".into()),
                category_id: Some("2".into()),
                xtream_stream_id: Some(2),
                container_extension: Some("mkv".into()),
                rating: Some("8.7".into()),
                year: Some(1999),
                playlist_order: 2,
                provider_name: None,
            },
        ];

        let groups = svc.group_movies(1, inputs);
        assert_eq!(groups.len(), 1);
        let g = &groups[0];
        assert_eq!(g.movie.clean_name, "Matrix");
        assert_eq!(g.movie.quality, StreamQuality::UHD);
        assert_eq!(g.movie.stream_count, 2);
        assert_eq!(g.providers.len(), 2);
        assert!(g.providers[0].is_primary);
        assert_eq!(g.providers[0].xtream_stream_id, Some(2));
        assert_eq!(g.categories.len(), 2);
    }
}
