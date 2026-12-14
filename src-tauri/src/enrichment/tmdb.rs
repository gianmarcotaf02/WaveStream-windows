use std::collections::HashMap;
use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

const BASE_URL: &str = "https://api.themoviedb.org/3";
const DEFAULT_API_KEY: &str = "5f275659e4e6975d78d510255857dbf8";
const DEFAULT_LANGUAGE: &str = "it-IT";
const IMAGE_LANGUAGE: &str = "it,en,null";
const MAX_LOGO_OPTIONS: usize = 12;
const TARGET_LOGO_ASPECT_RATIO: f64 = 3.0;
const MAX_RETRIES: usize = 2;

#[derive(Debug, Error)]
pub enum TmdbError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("TMDB HTTP status {0}")]
    Status(u16),
    #[error("JSON parse error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbItem {
    pub id: i64,
    pub title: String,
    pub original_title: String,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub overview: Option<String>,
    pub vote_average: f32,
    pub release_date: Option<String>,
    pub genre_ids: Vec<i64>,
    pub media_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbLogoOption {
    pub path: String,
    pub lang: String,
    pub ar: f64,
    pub vote: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbCastMember {
    pub id: i64,
    pub name: String,
    pub character: String,
    pub profile_path: Option<String>,
    pub order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbCrewMember {
    pub id: i64,
    pub name: String,
    pub job: String,
    pub department: String,
    pub profile_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbMovieDetails {
    pub tmdb_id: i64,
    pub imdb_id: Option<String>,
    pub title: String,
    pub original_title: String,
    pub overview: Option<String>,
    pub runtime: Option<i32>,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub logo_path: Option<String>,
    pub logo_options: Vec<TmdbLogoOption>,
    pub vote_average: f32,
    pub release_date: Option<String>,
    pub year: Option<i32>,
    pub genres: Vec<String>,
    pub cast: Vec<TmdbCastMember>,
    pub crew: Vec<TmdbCrewMember>,
    pub director: Option<String>,
    pub trailer_key: Option<String>,
    pub certification: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbSeasonInfo {
    pub season_number: i32,
    pub episode_count: i32,
    pub name: Option<String>,
    pub poster_path: Option<String>,
    pub air_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbEpisodeInfo {
    pub id: i64,
    pub episode_number: i32,
    pub season_number: i32,
    pub name: String,
    pub overview: Option<String>,
    pub still_path: Option<String>,
    pub air_date: Option<String>,
    pub runtime: Option<i32>,
    pub vote_average: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbSeriesDetails {
    pub tmdb_id: i64,
    pub imdb_id: Option<String>,
    pub name: String,
    pub original_name: String,
    pub overview: Option<String>,
    pub first_air_date: Option<String>,
    pub year: Option<i32>,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub logo_path: Option<String>,
    pub logo_options: Vec<TmdbLogoOption>,
    pub vote_average: f32,
    pub number_of_seasons: i32,
    pub number_of_episodes: i32,
    pub status: Option<String>,
    pub genres: Vec<String>,
    pub cast: Vec<TmdbCastMember>,
    pub crew: Vec<TmdbCrewMember>,
    pub trailer_key: Option<String>,
    pub certification: Option<String>,
    pub seasons: Vec<TmdbSeasonInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbPersonCredit {
    pub id: i64,
    pub title: String,
    pub media_type: String,
    pub character: Option<String>,
    pub job: Option<String>,
    pub poster_path: Option<String>,
    pub release_date: Option<String>,
    pub vote_average: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TmdbPersonDetails {
    pub id: i64,
    pub name: String,
    pub biography: Option<String>,
    pub birthday: Option<String>,
    pub deathday: Option<String>,
    pub place_of_birth: Option<String>,
    pub profile_path: Option<String>,
    pub known_for_department: Option<String>,
    pub credits: Vec<TmdbPersonCredit>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoredRecommendation {
    pub tmdb_id: i64,
    pub media_type: String,
    pub score: f32,
    pub title: String,
    pub poster_path: Option<String>,
    pub backdrop_path: Option<String>,
    pub overview: Option<String>,
    pub vote_average: f32,
    pub year: Option<i32>,
}

#[derive(Clone)]
pub struct TmdbClient {
    http: Client,
    api_key: String,
    language: String,
}

impl Default for TmdbClient {
    fn default() -> Self {
        Self::new()
    }
}

impl TmdbClient {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent("WaveStream/1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            api_key: DEFAULT_API_KEY.to_string(),
            language: DEFAULT_LANGUAGE.to_string(),
        }
    }

    pub fn with_api_key(mut self, api_key: impl Into<String>) -> Self {
        self.api_key = api_key.into();
        self
    }

    async fn fetch_json(&self, url: &str) -> Result<Value, TmdbError> {
        let mut last_err = None;
        for attempt in 0..=MAX_RETRIES {
            match self.http.get(url).send().await {
                Ok(resp) => {
                    let status = resp.status();
                    if !status.is_success() {
                        last_err = Some(TmdbError::Status(status.as_u16()));
                    } else {
                        let json: Value = resp.json().await?;
                        return Ok(json);
                    }
                }
                Err(e) => {
                    last_err = Some(TmdbError::Http(e));
                }
            }
            if attempt < MAX_RETRIES {
                tokio::time::sleep(Duration::from_millis(250 * (attempt as u64 + 1))).await;
            }
        }
        Err(last_err.unwrap_or(TmdbError::Status(500)))
    }

    pub async fn search_multi(&self, query: &str) -> Result<Vec<TmdbItem>, TmdbError> {
        let encoded = urlencoding::encode(query);
        let url = format!(
            "{BASE_URL}/search/multi?api_key={}&language={}&query={encoded}",
            self.api_key, self.language
        );
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, None))
    }

    pub async fn search_movie(&self, query: &str, year: Option<i32>) -> Result<Vec<TmdbItem>, TmdbError> {
        let encoded = urlencoding::encode(query);
        let mut url = format!(
            "{BASE_URL}/search/movie?api_key={}&language={}&query={encoded}",
            self.api_key, self.language
        );
        if let Some(y) = year {
            url.push_str(&format!("&year={y}"));
        }
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, Some("movie")))
    }

    pub async fn search_tv(&self, query: &str, year: Option<i32>) -> Result<Vec<TmdbItem>, TmdbError> {
        let encoded = urlencoding::encode(query);
        let mut url = format!(
            "{BASE_URL}/search/tv?api_key={}&language={}&query={encoded}",
            self.api_key, self.language
        );
        if let Some(y) = year {
            url.push_str(&format!("&first_air_date_year={y}"));
        }
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, Some("tv")))
    }

    pub async fn get_movie_details(
        &self,
        tmdb_id: i64,
        include_images: bool,
    ) -> Result<TmdbMovieDetails, TmdbError> {
        let images_param = if include_images { ",images" } else { "" };
        let images_lang = if include_images {
            format!("&include_image_language={IMAGE_LANGUAGE}")
        } else {
            String::new()
        };
        let url = format!(
            "{BASE_URL}/movie/{tmdb_id}?api_key={}&language={}&append_to_response=credits,external_ids,videos,release_dates{images_param}&include_video_language=it,en,null{images_lang}",
            self.api_key, self.language
        );
        let details = self.fetch_json(&url).await?;

        let (logo_path, logo_options) = if include_images {
            let logos = details.get("images").and_then(|v| v.get("logos"));
            select_title_logo_from_logos(logos)
        } else {
            (None, Vec::new())
        };

        let credits = details.get("credits");
        let (cast, crew, director) = parse_credits(credits);
        let trailer_key = extract_trailer_key(&details);
        let imdb_id = details
            .get("external_ids")
            .and_then(|e| e.get("imdb_id"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let release_date = opt_non_empty_str(&details, "release_date");
        let year = release_date.as_deref().and_then(extract_year_int);

        Ok(TmdbMovieDetails {
            tmdb_id,
            imdb_id,
            title: opt_non_empty_str(&details, "title").unwrap_or_default(),
            original_title: opt_non_empty_str(&details, "original_title").unwrap_or_default(),
            overview: opt_non_empty_str(&details, "overview"),
            runtime: details
                .get("runtime")
                .and_then(|v| v.as_i64())
                .filter(|&r| r > 0)
                .map(|r| r as i32),
            poster_path: opt_non_empty_str(&details, "poster_path"),
            backdrop_path: opt_non_empty_str(&details, "backdrop_path"),
            logo_path,
            logo_options,
            vote_average: details
                .get("vote_average")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0) as f32,
            release_date,
            year,
            genres: extract_genres(&details),
            cast,
            crew,
            director,
            trailer_key,
            certification: extract_movie_certification(&details),
        })
    }

    pub async fn get_series_details(
        &self,
        tmdb_id: i64,
        include_images: bool,
    ) -> Result<TmdbSeriesDetails, TmdbError> {
        let images_param = if include_images { ",images" } else { "" };
        let images_lang = if include_images {
            format!("&include_image_language={IMAGE_LANGUAGE}")
        } else {
            String::new()
        };
        let url = format!(
            "{BASE_URL}/tv/{tmdb_id}?api_key={}&language={}&append_to_response=credits,videos,external_ids,content_ratings{images_param}&include_video_language=it,en,null{images_lang}",
            self.api_key, self.language
        );
        let details = self.fetch_json(&url).await?;

        let (logo_path, logo_options) = if include_images {
            let logos = details.get("images").and_then(|v| v.get("logos"));
            select_title_logo_from_logos(logos)
        } else {
            (None, Vec::new())
        };

        let credits = details.get("credits");
        let (cast, crew, _) = parse_credits(credits);
        let trailer_key = extract_trailer_key(&details);
        let imdb_id = details
            .get("external_ids")
            .and_then(|e| e.get("imdb_id"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let first_air_date = opt_non_empty_str(&details, "first_air_date");
        let year = first_air_date.as_deref().and_then(extract_year_int);
        let seasons = parse_seasons_array(details.get("seasons"));

        Ok(TmdbSeriesDetails {
            tmdb_id,
            imdb_id,
            name: opt_non_empty_str(&details, "name").unwrap_or_default(),
            original_name: opt_non_empty_str(&details, "original_name").unwrap_or_default(),
            overview: opt_non_empty_str(&details, "overview"),
            first_air_date,
            year,
            poster_path: opt_non_empty_str(&details, "poster_path"),
            backdrop_path: opt_non_empty_str(&details, "backdrop_path"),
            logo_path,
            logo_options,
            vote_average: details
                .get("vote_average")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0) as f32,
            number_of_seasons: details
                .get("number_of_seasons")
                .and_then(|v| v.as_i64())
                .unwrap_or(0) as i32,
            number_of_episodes: details
                .get("number_of_episodes")
                .and_then(|v| v.as_i64())
                .unwrap_or(0) as i32,
            status: opt_non_empty_str(&details, "status"),
            genres: extract_genres(&details),
            cast,
            crew,
            trailer_key,
            certification: extract_tv_certification(&details),
            seasons,
        })
    }

    pub async fn prefetch_logo(
        &self,
        media_type: &str,
        tmdb_id: i64,
    ) -> Result<(Option<String>, Vec<TmdbLogoOption>), TmdbError> {
        let kind = if media_type == "tv" { "tv" } else { "movie" };
        let url = format!(
            "{BASE_URL}/{kind}/{tmdb_id}/images?api_key={}&include_image_language={IMAGE_LANGUAGE}",
            self.api_key
        );
        let json = self.fetch_json(&url).await?;
        Ok(select_title_logo_from_logos(json.get("logos")))
    }

    pub async fn get_season_episodes(
        &self,
        tmdb_id: i64,
        season_number: i32,
    ) -> Result<Vec<TmdbEpisodeInfo>, TmdbError> {
        let url = format!(
            "{BASE_URL}/tv/{tmdb_id}/season/{season_number}?api_key={}&language={}",
            self.api_key, self.language
        );
        let json = self.fetch_json(&url).await?;
        let mut out = Vec::new();
        if let Some(arr) = json.get("episodes").and_then(|v| v.as_array()) {
            for ep in arr {
                let ep_num = ep.get("episode_number").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                if ep_num <= 0 {
                    continue;
                }
                out.push(TmdbEpisodeInfo {
                    id: ep.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                    episode_number: ep_num,
                    season_number: ep
                        .get("season_number")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(season_number as i64) as i32,
                    name: opt_non_empty_str(ep, "name").unwrap_or_default(),
                    overview: opt_non_empty_str(ep, "overview"),
                    still_path: opt_non_empty_str(ep, "still_path"),
                    air_date: opt_non_empty_str(ep, "air_date"),
                    runtime: ep
                        .get("runtime")
                        .and_then(|v| v.as_i64())
                        .filter(|&r| r > 0)
                        .map(|r| r as i32),
                    vote_average: ep
                        .get("vote_average")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0) as f32,
                });
            }
        }
        Ok(out)
    }

    pub async fn get_person_details(&self, person_id: i64) -> Result<TmdbPersonDetails, TmdbError> {
        let url = format!(
            "{BASE_URL}/person/{person_id}?api_key={}&language={}&append_to_response=combined_credits,images",
            self.api_key, self.language
        );
        let json = self.fetch_json(&url).await?;

        let mut credits = Vec::new();
        if let Some(cc) = json.get("combined_credits") {
            if let Some(cast) = cc.get("cast").and_then(|v| v.as_array()) {
                for item in cast {
                    let media_type = opt_non_empty_str(item, "media_type")
                        .unwrap_or_else(|| "movie".to_string());
                    let title = opt_non_empty_str(item, "title")
                        .or_else(|| opt_non_empty_str(item, "name"))
                        .unwrap_or_default();
                    if title.is_empty() {
                        continue;
                    }
                    credits.push(TmdbPersonCredit {
                        id: item.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                        title,
                        media_type,
                        character: opt_non_empty_str(item, "character"),
                        job: None,
                        poster_path: opt_non_empty_str(item, "poster_path"),
                        release_date: opt_non_empty_str(item, "release_date")
                            .or_else(|| opt_non_empty_str(item, "first_air_date")),
                        vote_average: item
                            .get("vote_average")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0) as f32,
                    });
                }
            }
            if let Some(crew) = cc.get("crew").and_then(|v| v.as_array()) {
                for item in crew {
                    let media_type = opt_non_empty_str(item, "media_type")
                        .unwrap_or_else(|| "movie".to_string());
                    let title = opt_non_empty_str(item, "title")
                        .or_else(|| opt_non_empty_str(item, "name"))
                        .unwrap_or_default();
                    if title.is_empty() {
                        continue;
                    }
                    credits.push(TmdbPersonCredit {
                        id: item.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                        title,
                        media_type,
                        character: None,
                        job: opt_non_empty_str(item, "job"),
                        poster_path: opt_non_empty_str(item, "poster_path"),
                        release_date: opt_non_empty_str(item, "release_date")
                            .or_else(|| opt_non_empty_str(item, "first_air_date")),
                        vote_average: item
                            .get("vote_average")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0) as f32,
                    });
                }
            }
        }

        Ok(TmdbPersonDetails {
            id: person_id,
            name: opt_non_empty_str(&json, "name").unwrap_or_default(),
            biography: opt_non_empty_str(&json, "biography"),
            birthday: opt_non_empty_str(&json, "birthday"),
            deathday: opt_non_empty_str(&json, "deathday"),
            place_of_birth: opt_non_empty_str(&json, "place_of_birth"),
            profile_path: opt_non_empty_str(&json, "profile_path"),
            known_for_department: opt_non_empty_str(&json, "known_for_department"),
            credits,
        })
    }

    pub async fn get_trending_movies_3_pages(&self) -> Result<Vec<TmdbItem>, TmdbError> {
        self.get_trending_3_pages("movie").await
    }

    pub async fn get_trending_series_3_pages(&self) -> Result<Vec<TmdbItem>, TmdbError> {
        self.get_trending_3_pages("tv").await
    }

    async fn get_trending_3_pages(&self, media_type: &str) -> Result<Vec<TmdbItem>, TmdbError> {
        let mut all = Vec::new();
        for page in 1..=3 {
            let url = format!(
                "{BASE_URL}/trending/{media_type}/week?api_key={}&language={}&page={page}",
                self.api_key, self.language
            );
            let json = self.fetch_json(&url).await?;
            all.extend(parse_tmdb_items(&json, Some(media_type)));
        }
        Ok(all)
    }

    pub async fn get_recommendations(
        &self,
        tmdb_id: i64,
        media_type: &str,
        page: i32,
    ) -> Result<Vec<TmdbItem>, TmdbError> {
        let kind = if media_type == "tv" { "tv" } else { "movie" };
        let url = format!(
            "{BASE_URL}/{kind}/{tmdb_id}/recommendations?api_key={}&language={}&page={page}",
            self.api_key, self.language
        );
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, Some(kind)))
    }

    pub async fn get_similar(
        &self,
        tmdb_id: i64,
        media_type: &str,
        page: i32,
    ) -> Result<Vec<TmdbItem>, TmdbError> {
        let kind = if media_type == "tv" { "tv" } else { "movie" };
        let url = format!(
            "{BASE_URL}/{kind}/{tmdb_id}/similar?api_key={}&language={}&page={page}",
            self.api_key, self.language
        );
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, Some(kind)))
    }

    pub async fn discover_by_genre(
        &self,
        genre_ids: &[i64],
        media_type: &str,
        page: i32,
    ) -> Result<Vec<TmdbItem>, TmdbError> {
        let kind = if media_type == "tv" { "tv" } else { "movie" };
        let genres_param = genre_ids
            .iter()
            .map(|id| id.to_string())
            .collect::<Vec<_>>()
            .join("|");
        let url = format!(
            "{BASE_URL}/discover/{kind}?api_key={}&language={}&with_genres={}&sort_by=popularity.desc&page={page}",
            self.api_key, self.language, urlencoding::encode(&genres_param)
        );
        let json = self.fetch_json(&url).await?;
        Ok(parse_tmdb_items(&json, Some(kind)))
    }
}

pub struct RecommendationEngine;

impl RecommendationEngine {
    pub const WEIGHT_RECOMMENDATION: f32 = 2.0;
    pub const WEIGHT_SIMILAR: f32 = 1.0;
    pub const WEIGHT_GENRE_DISCOVER: f32 = 1.5;
    pub const WEIGHT_TRENDING: f32 = 0.8;

    pub fn aggregate(
        sources: &[(&[TmdbItem], f32)],
        exclude_tmdb_ids: &[i64],
        max_results: usize,
    ) -> Vec<ScoredRecommendation> {
        let mut map: HashMap<(i64, String), ScoredRecommendation> = HashMap::new();
        for (items, weight) in sources {
            for item in *items {
                if exclude_tmdb_ids.contains(&item.id) {
                    continue;
                }
                let key = (item.id, item.media_type.clone());
                if let Some(existing) = map.get_mut(&key) {
                    existing.score += *weight;
                } else {
                    map.insert(
                        key,
                        ScoredRecommendation {
                            tmdb_id: item.id,
                            media_type: item.media_type.clone(),
                            score: *weight,
                            title: item.title.clone(),
                            poster_path: item.poster_path.clone(),
                            backdrop_path: item.backdrop_path.clone(),
                            overview: item.overview.clone(),
                            vote_average: item.vote_average,
                            year: item.release_date.as_deref().and_then(extract_year_int),
                        },
                    );
                }
            }
        }
        let mut list: Vec<ScoredRecommendation> = map.into_values().collect();
        list.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        list.truncate(max_results);
        list
    }
}

pub fn select_title_logo_from_logos(
    logos_val: Option<&Value>,
) -> (Option<String>, Vec<TmdbLogoOption>) {
    let Some(arr) = logos_val.and_then(|v| v.as_array()) else {
        return (None, Vec::new());
    };

    let mut candidates = Vec::new();
    for logo in arr {
        let path = logo
            .get("file_path")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if path.is_empty() || path.to_ascii_lowercase().ends_with(".svg") {
            continue;
        }
        let ar = logo
            .get("aspect_ratio")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        if !(1.2..=8.0).contains(&ar) {
            continue;
        }
        let lang = logo
            .get("iso_639_1")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let vote = logo
            .get("vote_average")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        candidates.push(TmdbLogoOption {
            path: path.to_string(),
            lang,
            ar,
            vote,
        });
    }

    if candidates.is_empty() {
        return (None, Vec::new());
    }

    fn lang_score(lang: &str) -> i32 {
        if lang.eq_ignore_ascii_case("it") {
            3
        } else if lang.eq_ignore_ascii_case("en") {
            2
        } else {
            1
        }
    }

    candidates.sort_by(|a, b| {
        lang_score(&b.lang)
            .cmp(&lang_score(&a.lang))
            .then_with(|| {
                b.vote
                    .partial_cmp(&a.vote)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| {
                (a.ar - TARGET_LOGO_ASPECT_RATIO)
                    .abs()
                    .partial_cmp(&(b.ar - TARGET_LOGO_ASPECT_RATIO).abs())
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    candidates.truncate(MAX_LOGO_OPTIONS);
    let best = candidates.first().map(|c| c.path.clone());
    (best, candidates)
}

fn parse_tmdb_items(json: &Value, forced_media_type: Option<&str>) -> Vec<TmdbItem> {
    let mut out = Vec::new();
    let Some(results) = json.get("results").and_then(|v| v.as_array()) else {
        return out;
    };
    for item in results {
        let media_type = forced_media_type
            .map(|s| s.to_string())
            .or_else(|| opt_non_empty_str(item, "media_type"))
            .unwrap_or_else(|| "movie".to_string());
        if media_type == "person" {
            continue;
        }
        let is_tv = media_type == "tv";
        let title = if is_tv {
            opt_non_empty_str(item, "name").or_else(|| opt_non_empty_str(item, "title"))
        } else {
            opt_non_empty_str(item, "title").or_else(|| opt_non_empty_str(item, "name"))
        }
        .unwrap_or_default();
        if title.is_empty() {
            continue;
        }
        let original_title = if is_tv {
            opt_non_empty_str(item, "original_name")
        } else {
            opt_non_empty_str(item, "original_title")
        }
        .unwrap_or_else(|| title.clone());
        let release_date = if is_tv {
            opt_non_empty_str(item, "first_air_date")
        } else {
            opt_non_empty_str(item, "release_date")
        };
        let genre_ids = item
            .get("genre_ids")
            .and_then(|v| v.as_array())
            .map(|arr| arr.iter().filter_map(|g| g.as_i64()).collect())
            .unwrap_or_default();
        out.push(TmdbItem {
            id: item.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
            title,
            original_title,
            poster_path: opt_non_empty_str(item, "poster_path"),
            backdrop_path: opt_non_empty_str(item, "backdrop_path"),
            overview: opt_non_empty_str(item, "overview"),
            vote_average: item
                .get("vote_average")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0) as f32,
            release_date,
            genre_ids,
            media_type,
        });
    }
    out
}

fn parse_credits(
    credits: Option<&Value>,
) -> (Vec<TmdbCastMember>, Vec<TmdbCrewMember>, Option<String>) {
    let mut cast = Vec::new();
    let mut crew = Vec::new();
    let mut director = None;

    if let Some(c) = credits {
        if let Some(arr) = c.get("cast").and_then(|v| v.as_array()) {
            for (idx, m) in arr.iter().take(15).enumerate() {
                let Some(name) = opt_non_empty_str(m, "name") else {
                    continue;
                };
                cast.push(TmdbCastMember {
                    id: m.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                    name,
                    character: opt_non_empty_str(m, "character").unwrap_or_default(),
                    profile_path: opt_non_empty_str(m, "profile_path"),
                    order: m
                        .get("order")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(idx as i64) as i32,
                });
            }
        }
        if let Some(arr) = c.get("crew").and_then(|v| v.as_array()) {
            for m in arr.iter().take(30) {
                let Some(name) = opt_non_empty_str(m, "name") else {
                    continue;
                };
                let job = opt_non_empty_str(m, "job").unwrap_or_default();
                if director.is_none() && job == "Director" {
                    director = Some(name.clone());
                }
                crew.push(TmdbCrewMember {
                    id: m.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                    name,
                    job,
                    department: opt_non_empty_str(m, "department").unwrap_or_default(),
                    profile_path: opt_non_empty_str(m, "profile_path"),
                });
            }
        }
    }
    (cast, crew, director)
}

fn parse_seasons_array(seasons: Option<&Value>) -> Vec<TmdbSeasonInfo> {
    let mut out = Vec::new();
    let Some(arr) = seasons.and_then(|v| v.as_array()) else {
        return out;
    };
    for s in arr {
        let num = s
            .get("season_number")
            .and_then(|v| v.as_i64())
            .unwrap_or(-1) as i32;
        let count = s
            .get("episode_count")
            .and_then(|v| v.as_i64())
            .unwrap_or(0) as i32;
        if num > 0 && count > 0 {
            out.push(TmdbSeasonInfo {
                season_number: num,
                episode_count: count,
                name: opt_non_empty_str(s, "name"),
                poster_path: opt_non_empty_str(s, "poster_path"),
                air_date: opt_non_empty_str(s, "air_date"),
            });
        }
    }
    out.sort_by_key(|s| s.season_number);
    out
}

fn extract_genres(details: &Value) -> Vec<String> {
    details
        .get("genres")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|g| opt_non_empty_str(g, "name"))
                .collect()
        })
        .unwrap_or_default()
}

fn extract_trailer_key(details: &Value) -> Option<String> {
    let results = details
        .get("videos")
        .and_then(|v| v.get("results"))
        .and_then(|v| v.as_array())?;
    for v in results {
        let site = v.get("site").and_then(|s| s.as_str()).unwrap_or("");
        let kind = v.get("type").and_then(|s| s.as_str()).unwrap_or("");
        if site.eq_ignore_ascii_case("YouTube") && kind.eq_ignore_ascii_case("Trailer") {
            if let Some(key) = opt_non_empty_str(v, "key") {
                return Some(key);
            }
        }
    }
    None
}

fn extract_movie_certification(details: &Value) -> Option<String> {
    let countries = details
        .get("release_dates")
        .and_then(|v| v.get("results"))
        .and_then(|v| v.as_array())?;
    for target in ["IT", "US"] {
        if let Some(entry) = countries
            .iter()
            .find(|c| c.get("iso_3166_1").and_then(|s| s.as_str()) == Some(target))
        {
            if let Some(rels) = entry.get("release_dates").and_then(|v| v.as_array()) {
                for r in rels {
                    if let Some(cert) = opt_non_empty_str(r, "certification") {
                        return Some(cert);
                    }
                }
            }
        }
    }
    None
}

fn extract_tv_certification(details: &Value) -> Option<String> {
    let results = details
        .get("content_ratings")
        .and_then(|v| v.get("results"))
        .and_then(|v| v.as_array())?;
    for target in ["IT", "US"] {
        if let Some(entry) = results
            .iter()
            .find(|c| c.get("iso_3166_1").and_then(|s| s.as_str()) == Some(target))
        {
            if let Some(rating) = opt_non_empty_str(entry, "rating") {
                return Some(rating);
            }
        }
    }
    None
}

fn opt_non_empty_str(val: &Value, key: &str) -> Option<String> {
    val.get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "null")
        .map(|s| s.to_string())
}

fn extract_year_int(date: &str) -> Option<i32> {
    date.get(..4)?.parse::<i32>().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn logo_selection_prefers_it_then_en_then_null() {
        let logos = json!([
            { "file_path": "/en.png", "iso_639_1": "en", "aspect_ratio": 3.0, "vote_average": 9.0 },
            { "file_path": "/it.png", "iso_639_1": "it", "aspect_ratio": 3.1, "vote_average": 5.0 },
            { "file_path": "/svg.svg", "iso_639_1": "it", "aspect_ratio": 3.0, "vote_average": 10.0 },
            { "file_path": "/wide.png", "iso_639_1": "it", "aspect_ratio": 10.0, "vote_average": 10.0 }
        ]);
        let (best, options) = select_title_logo_from_logos(Some(&logos));
        assert_eq!(best.as_deref(), Some("/it.png"));
        assert_eq!(options.len(), 2);
    }

    #[test]
    fn recommendation_engine_aggregates_weights() {
        let item1 = TmdbItem {
            id: 100,
            title: "A".into(),
            original_title: "A".into(),
            poster_path: None,
            backdrop_path: None,
            overview: None,
            vote_average: 8.0,
            release_date: Some("2024-01-01".into()),
            genre_ids: vec![],
            media_type: "movie".into(),
        };
        let item2 = TmdbItem {
            id: 200,
            title: "B".into(),
            original_title: "B".into(),
            poster_path: None,
            backdrop_path: None,
            overview: None,
            vote_average: 7.0,
            release_date: None,
            genre_ids: vec![],
            media_type: "movie".into(),
        };
        let res = RecommendationEngine::aggregate(
            &[
                (&[item1.clone()], RecommendationEngine::WEIGHT_RECOMMENDATION),
                (&[item1, item2], RecommendationEngine::WEIGHT_SIMILAR),
            ],
            &[],
            10,
        );
        assert_eq!(res.len(), 2);
        assert_eq!(res[0].tmdb_id, 100);
        assert!((res[0].score - 3.0).abs() < 0.001);
    }
}
