use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::RwLock;

const DEFAULT_OMDB_KEY: &str = "85ba6cc1";
const OMDB_BASE_URL: &str = "https://www.omdbapi.com/";
const CINEMETA_BASE_URL: &str = "https://v3-cinemeta.strem.io";
const IMDB_GRAPHQL_ENDPOINT: &str = "https://api.graphql.imdb.com/";
const RT_BASE_URL: &str = "https://www.rottentomatoes.com";
const MC_BASE_URL: &str = "https://www.metacritic.com";
const CACHE_TTL_MS: i64 = 24 * 60 * 60 * 1000;
const BROWSER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct RatingInfo {
    pub imdb_rating: Option<f32>,
    pub imdb_votes: Option<String>,
    pub imdb_id: Option<String>,
    pub rotten_tomatoes_score: Option<i32>,
    pub audience_score: Option<i32>,
    pub metacritic_score: Option<i32>,
    pub rated: Option<String>,
    pub awards: Option<String>,
    pub box_office: Option<String>,
}

impl RatingInfo {
    pub fn has_ratings(&self) -> bool {
        self.imdb_rating.is_some()
            || self.rotten_tomatoes_score.is_some()
            || self.audience_score.is_some()
            || self.metacritic_score.is_some()
    }
}

#[derive(Clone)]
struct CachedRating {
    info: Option<RatingInfo>,
    timestamp_ms: i64,
}

#[derive(Clone)]
pub struct RatingsRepository {
    http: Client,
    omdb_api_key: String,
    cache: Arc<RwLock<HashMap<String, CachedRating>>>,
}

impl Default for RatingsRepository {
    fn default() -> Self {
        Self::new()
    }
}

impl RatingsRepository {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent(BROWSER_UA)
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            omdb_api_key: DEFAULT_OMDB_KEY.to_string(),
            cache: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn with_omdb_key(mut self, key: impl Into<String>) -> Self {
        let k = key.into();
        if !k.trim().is_empty() {
            self.omdb_api_key = k;
        }
        self
    }

    pub async fn clear_cache(&self) {
        self.cache.write().await.clear();
    }

    pub async fn get_ratings(
        &self,
        imdb_id: Option<&str>,
        title: &str,
        year: Option<i32>,
        is_series: bool,
    ) -> Option<RatingInfo> {
        self.get_ratings_with_fallbacks(imdb_id, title, Some(title), year, is_series)
            .await
    }

    /// Cascata completa a 8 step (allineata a ImdbRatingsRepository.kt):
    /// 1. IMDb ID (OMDb `i=` + Cinemeta + IMDb GraphQL)
    /// 2. `english_title` (con anno, poi senza anno)
    /// 3. `clean_title_for_omdb(original_title)` (con anno, poi senza anno)
    /// 4. OMDb Search API (`s=`)
    /// 5. Cinemeta title search (`catalog/{kind}/top/search/{q}.json`)
    /// 6. Prima parte del titolo prima di `-`, `:`, `/` o `|`
    /// 7. Rotten Tomatoes HTML scraper (sempre su `english_title` se presente)
    /// 8. Metacritic JSON-LD scraper + top-up Cinemeta / IMDb GraphQL
    pub async fn get_ratings_with_fallbacks(
        &self,
        imdb_id: Option<&str>,
        original_title: &str,
        english_title: Option<&str>,
        year: Option<i32>,
        is_series: bool,
    ) -> Option<RatingInfo> {
        let clean_imdb = imdb_id
            .map(str::trim)
            .filter(|s| s.starts_with("tt"))
            .map(|s| s.to_string());
        let media_tag = if is_series { "series" } else { "movie" };
        let preferred_en = resolve_preferred_english_title(original_title, english_title);
        let cache_key = clean_imdb
            .clone()
            .unwrap_or_else(|| format!("{preferred_en}:{year:?}:{media_tag}"));

        let now_ms = chrono::Utc::now().timestamp_millis();
        {
            let guard = self.cache.read().await;
            if let Some(cached) = guard.get(&cache_key) {
                if now_ms - cached.timestamp_ms < CACHE_TTL_MS {
                    return cached.info.clone();
                }
            }
        }

        let mut info: Option<RatingInfo> = None;

        // 1. Lookup per IMDb ID
        if let Some(ref id) = clean_imdb {
            info = self.fetch_omdb_by_id(id).await;
        }

        // 2. Lookup per titolo inglese (con anno -> senza anno)
        if info.is_none() && !preferred_en.is_empty() {
            if year.is_some() {
                info = self
                    .fetch_omdb_by_title(&preferred_en, year, Some(media_tag))
                    .await;
            }
            if info.is_none() {
                info = self
                    .fetch_omdb_by_title(&preferred_en, None, Some(media_tag))
                    .await;
            }
        }

        // 3. Lookup per titolo originale pulito (con anno -> senza anno)
        let cleaned_original = clean_title_for_omdb(original_title);
        if info.is_none()
            && !cleaned_original.is_empty()
            && !cleaned_original.eq_ignore_ascii_case(&preferred_en)
        {
            if year.is_some() {
                info = self
                    .fetch_omdb_by_title(&cleaned_original, year, Some(media_tag))
                    .await;
            }
            if info.is_none() {
                info = self
                    .fetch_omdb_by_title(&cleaned_original, None, Some(media_tag))
                    .await;
            }
        }

        // 4. OMDb Search API (`s=`)
        if info.is_none() {
            let search_query = if !preferred_en.is_empty() {
                preferred_en.as_str()
            } else {
                cleaned_original.as_str()
            };
            if !search_query.is_empty() {
                if let Some(found_id) = self
                    .search_omdb_imdb_id(search_query, year, Some(media_tag))
                    .await
                {
                    info = self.fetch_omdb_by_id(&found_id).await;
                }
            }
        }

        // 5. Cinemeta title search fallback
        if info.is_none() {
            let search_query = if !preferred_en.is_empty() {
                preferred_en.as_str()
            } else {
                cleaned_original.as_str()
            };
            if !search_query.is_empty() {
                if let Some(found_id) = self.search_cinemeta_imdb_id(search_query, media_tag).await {
                    info = self.fetch_omdb_by_id(&found_id).await.or_else(|| {
                        Some(RatingInfo {
                            imdb_id: Some(found_id),
                            ..Default::default()
                        })
                    });
                }
            }
        }

        // 6. Prima parte del titolo prima di separatori (-, :, /, |)
        if info.is_none() {
            let base = if !preferred_en.is_empty() {
                preferred_en.as_str()
            } else {
                cleaned_original.as_str()
            };
            if let Some(head) = first_title_segment(base) {
                info = self.fetch_omdb_by_title(&head, year, Some(media_tag)).await;
                if info.is_none() && year.is_some() {
                    info = self.fetch_omdb_by_title(&head, None, Some(media_tag)).await;
                }
            }
        }

        let mut info = info.unwrap_or_else(|| RatingInfo {
            imdb_id: clean_imdb.clone(),
            ..Default::default()
        });
        let resolved_imdb = info.imdb_id.clone().or(clean_imdb);
        info.imdb_id = resolved_imdb.clone();

        // Top-up Cinemeta (voto IMDb aggiornato)
        if let Some(ref id) = resolved_imdb {
            if let Some(cm_rating) = self.fetch_cinemeta_rating(id, media_tag).await {
                info.imdb_rating = Some(cm_rating);
            }
        }

        // Top-up IMDb GraphQL
        if info.imdb_rating.is_none() {
            if let Some(ref id) = resolved_imdb {
                if let Some((rating, votes)) = self.fetch_imdb_graphql(id).await {
                    info.imdb_rating = Some(rating);
                    if info.imdb_votes.is_none() {
                        info.imdb_votes = votes.map(|v| v.to_string());
                    }
                }
            }
        }

        // 7. Rotten Tomatoes scraper (usa sempre titolo inglese/originale)
        let scrape_title = if !preferred_en.is_empty() {
            preferred_en.as_str()
        } else {
            cleaned_original.as_str()
        };
        if (info.rotten_tomatoes_score.is_none() || info.audience_score.is_none())
            && !scrape_title.is_empty()
        {
            if let Some((critics, audience)) = self
                .scrape_rotten_tomatoes(scrape_title, year, is_series)
                .await
            {
                if info.rotten_tomatoes_score.is_none() {
                    info.rotten_tomatoes_score = critics;
                }
                if info.audience_score.is_none() {
                    info.audience_score = audience;
                }
            }
        }

        // 8. Metacritic JSON-LD scraper
        if info.metacritic_score.is_none() && !scrape_title.is_empty() {
            info.metacritic_score = self.scrape_metacritic(scrape_title, year, is_series).await;
        }

        let result = if info.has_ratings() { Some(info) } else { None };
        self.cache.write().await.insert(
            cache_key,
            CachedRating {
                info: result.clone(),
                timestamp_ms: now_ms,
            },
        );
        result
    }

    /// Scraper leggero dedicato per integrare solo Tomatometer e Popcornmeter mancanti.
    pub async fn fetch_rt_scores(
        &self,
        english_title: &str,
        year: Option<i32>,
        is_series: bool,
    ) -> Option<(Option<i32>, Option<i32>)> {
        let cleaned = clean_title_for_omdb(english_title);
        if cleaned.is_empty() {
            return None;
        }
        self.scrape_rotten_tomatoes(&cleaned, year, is_series).await
    }

    async fn search_omdb_imdb_id(
        &self,
        query: &str,
        year: Option<i32>,
        media_type: Option<&str>,
    ) -> Option<String> {
        let mut url = format!(
            "{OMDB_BASE_URL}?apikey={}&s={}",
            self.omdb_api_key,
            urlencoding::encode(query)
        );
        if let Some(y) = year {
            url.push_str(&format!("&y={y}"));
        }
        if let Some(t) = media_type {
            url.push_str(&format!("&type={t}"));
        }
        let resp = self.http.get(&url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let json: Value = resp.json().await.ok()?;
        if json.get("Response").and_then(|v| v.as_str()) != Some("True") {
            return None;
        }
        json.get("Search")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("imdbID"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
    }

    async fn search_cinemeta_imdb_id(&self, query: &str, media_type: &str) -> Option<String> {
        let kind = if media_type == "series" { "series" } else { "movie" };
        let url = format!(
            "{CINEMETA_BASE_URL}/catalog/{kind}/top/search/{}.json",
            urlencoding::encode(query)
        );
        let resp = self.http.get(&url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let json: Value = resp.json().await.ok()?;
        json.get("metas")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|m| m.get("imdb_id").or_else(|| m.get("id")))
            .and_then(|v| v.as_str())
            .filter(|s| s.starts_with("tt"))
            .map(|s| s.to_string())
    }

    async fn fetch_omdb_by_id(&self, imdb_id: &str) -> Option<RatingInfo> {
        let url = format!(
            "{OMDB_BASE_URL}?apikey={}&i={}&plot=short&tomatoes=true",
            self.omdb_api_key,
            urlencoding::encode(imdb_id)
        );
        self.fetch_omdb_url(&url).await
    }

    async fn fetch_omdb_by_title(
        &self,
        title: &str,
        year: Option<i32>,
        media_type: Option<&str>,
    ) -> Option<RatingInfo> {
        let mut url = format!(
            "{OMDB_BASE_URL}?apikey={}&t={}&plot=short&tomatoes=true",
            self.omdb_api_key,
            urlencoding::encode(title)
        );
        if let Some(y) = year {
            url.push_str(&format!("&y={y}"));
        }
        if let Some(t) = media_type {
            url.push_str(&format!("&type={t}"));
        }
        self.fetch_omdb_url(&url).await
    }

    async fn fetch_omdb_url(&self, url: &str) -> Option<RatingInfo> {
        let resp = self.http.get(url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let json: Value = resp.json().await.ok()?;
        if json.get("Response").and_then(|v| v.as_str()) != Some("True") {
            return None;
        }

        let imdb_rating = opt_clean_str(&json, "imdbRating")
            .and_then(|s| s.parse::<f32>().ok())
            .filter(|&r| r > 0.0);
        let imdb_votes = opt_clean_str(&json, "imdbVotes");
        let imdb_id = opt_clean_str(&json, "imdbID");
        let rated = opt_clean_str(&json, "Rated");
        let awards = opt_clean_str(&json, "Awards");
        let box_office = opt_clean_str(&json, "BoxOffice");
        let mut metacritic_score = opt_clean_str(&json, "Metascore")
            .and_then(|s| s.parse::<i32>().ok());
        let mut rt_score = opt_clean_str(&json, "tomatoMeter")
            .and_then(|s| s.trim_end_matches('%').parse::<i32>().ok());
        let audience_score = opt_clean_str(&json, "tomatoUserMeter")
            .and_then(|s| s.trim_end_matches('%').parse::<i32>().ok());

        if let Some(ratings) = json.get("Ratings").and_then(|v| v.as_array()) {
            for r in ratings {
                let src = r.get("Source").and_then(|v| v.as_str()).unwrap_or("");
                let val = r.get("Value").and_then(|v| v.as_str()).unwrap_or("");
                if src == "Rotten Tomatoes" && rt_score.is_none() {
                    rt_score = val.trim_end_matches('%').parse::<i32>().ok();
                } else if src == "Metacritic" && metacritic_score.is_none() {
                    metacritic_score = val.split('/').next().and_then(|n| n.trim().parse::<i32>().ok());
                }
            }
        }

        Some(RatingInfo {
            imdb_rating,
            imdb_votes,
            imdb_id,
            rotten_tomatoes_score: rt_score,
            audience_score,
            metacritic_score,
            rated,
            awards,
            box_office,
        })
    }

    async fn fetch_cinemeta_rating(&self, imdb_id: &str, media_type: &str) -> Option<f32> {
        let kind = if media_type == "series" { "series" } else { "movie" };
        let url = format!("{CINEMETA_BASE_URL}/meta/{kind}/{imdb_id}.json");
        let resp = self.http.get(&url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let json: Value = resp.json().await.ok()?;
        let meta = json.get("meta")?;
        meta.get("imdbRating")
            .and_then(|v| {
                v.as_str()
                    .and_then(|s| s.parse::<f32>().ok())
                    .or_else(|| v.as_f64().map(|f| f as f32))
            })
            .filter(|&r| r > 0.0)
    }

    async fn fetch_imdb_graphql(&self, imdb_id: &str) -> Option<(f32, Option<i64>)> {
        let query = format!(
            r#"{{"query":"query {{ title(id: \"{}\") {{ ratingsSummary {{ aggregateRating voteCount }} }} }}"}}"#,
            imdb_id
        );
        let resp = self
            .http
            .post(IMDB_GRAPHQL_ENDPOINT)
            .header("Content-Type", "application/json")
            .header("x-imdb-client-name", "imdb-web-next")
            .header("x-imdb-user-country", "US")
            .header("x-imdb-user-language", "en-US")
            .body(query)
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let json: Value = resp.json().await.ok()?;
        let summary = json
            .get("data")?
            .get("title")?
            .get("ratingsSummary")?;
        let rating = summary
            .get("aggregateRating")?
            .as_f64()
            .map(|v| v as f32)
            .filter(|&v| v > 0.0)?;
        let votes = summary.get("voteCount").and_then(|v| v.as_i64());
        Some((rating, votes))
    }

    async fn scrape_rotten_tomatoes(
        &self,
        title: &str,
        year: Option<i32>,
        is_series: bool,
    ) -> Option<(Option<i32>, Option<i32>)> {
        let section = if is_series { "tv" } else { "m" };
        let base_slug = rt_slug(title, false);
        let keep_article_slug = rt_slug(title, true);

        let mut candidates = vec![format!("{RT_BASE_URL}/{section}/{base_slug}")];
        if keep_article_slug != base_slug {
            candidates.push(format!("{RT_BASE_URL}/{section}/{keep_article_slug}"));
        }
        if let Some(y) = year {
            candidates.push(format!("{RT_BASE_URL}/{section}/{keep_article_slug}_{y}"));
            candidates.push(format!("{RT_BASE_URL}/{section}/{base_slug}_{y}"));
        }
        candidates.dedup();

        for url in candidates {
            let Ok(resp) = self
                .http
                .get(&url)
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .send()
                .await
            else {
                continue;
            };
            if !resp.status().is_success() {
                continue;
            }
            let Ok(html) = resp.text().await else {
                continue;
            };
            let critics = extract_rt_score(&html, "criticsScore");
            let audience = extract_rt_score(&html, "audienceScore");
            if critics.is_some() || audience.is_some() {
                return Some((critics, audience));
            }
        }
        None
    }

    async fn scrape_metacritic(
        &self,
        title: &str,
        year: Option<i32>,
        is_series: bool,
    ) -> Option<i32> {
        let section = if is_series { "tv" } else { "movie" };
        let base_slug = mc_slug(title);
        let mut candidates = vec![format!("{MC_BASE_URL}/{section}/{base_slug}/")];
        if let Some(y) = year {
            candidates.push(format!("{MC_BASE_URL}/{section}/{base_slug}-{y}/"));
            candidates.push(format!("{MC_BASE_URL}/{section}/{base_slug}_{y}/"));
        }
        candidates.dedup();

        for url in candidates {
            let Ok(resp) = self
                .http
                .get(&url)
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Accept-Language", "en-US,en;q=0.9")
                .header("Referer", MC_BASE_URL)
                .send()
                .await
            else {
                continue;
            };
            let code = resp.status().as_u16();
            if code == 403 || code == 429 || !resp.status().is_success() {
                continue;
            }
            let Ok(html) = resp.text().await else {
                continue;
            };
            if is_cloudflare_challenge(&html) {
                return None;
            }
            if let Some(score) = extract_metacritic_score(&html) {
                return Some(score);
            }
        }
        None
    }
}

fn opt_clean_str(val: &Value, key: &str) -> Option<String> {
    val.get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "N/A")
        .map(|s| s.to_string())
}

pub fn extract_rt_score(html: &str, slot_name: &str) -> Option<i32> {
    let hyphenated = match slot_name {
        "audienceScore" => "audience-score",
        "criticsScore" => "critics-score",
        other => other,
    };

    if slot_name == "audienceScore" {
        if let Ok(re) = Regex::new(r#""@type"\s*:\s*"Movie".*?"aggregateRating"\s*:\s*\{.*?"ratingValue"\s*:\s*(\d+)"#) {
            if let Some(cap) = re.captures(html) {
                if let Ok(v) = cap[1].parse::<i32>() {
                    return Some(v);
                }
            }
        }
    } else if let Ok(re) = Regex::new(r#""@type"\s*:\s*"Movie".*?"reviewRating"\s*:\s*\{.*?"ratingValue"\s*:\s*(\d+)"#) {
        if let Some(cap) = re.captures(html) {
            if let Ok(v) = cap[1].parse::<i32>() {
                return Some(v);
            }
        }
    }

    for pattern in [
        format!(r#"slot="{hyphenated}"[\s\S]*?>(\d+)%?<"#),
        format!(r#"slot="{slot_name}"[\s\S]*?>(\d+)%?<"#),
        format!(r#""{slot_name}":\s*\{{[^}}]*?"score":\s*"?(\d+)"#),
    ] {
        if let Ok(re) = Regex::new(&pattern) {
            if let Some(cap) = re.captures(html) {
                if let Ok(v) = cap[1].parse::<i32>() {
                    if (0..=100).contains(&v) {
                        return Some(v);
                    }
                }
            }
        }
    }

    if slot_name == "audienceScore" {
        for pattern in [
            r#"(?i)data-audiencescore="(\d+)""#,
            r#"(?i)<rt-text[^>]*slot="audience-score"[^>]*>(\d{1,3})%?</rt-text>"#,
            r#"(?i)(?:audience|popcornmeter|avgpopcornmeter)[\s\S]{0,100}?>(\d{1,3})%<"#,
        ] {
            if let Ok(re) = Regex::new(pattern) {
                if let Some(cap) = re.captures(html) {
                    if let Ok(v) = cap[1].parse::<i32>() {
                        if (0..=100).contains(&v) {
                            return Some(v);
                        }
                    }
                }
            }
        }
    }

    None
}

pub fn extract_metacritic_score(html: &str) -> Option<i32> {
    let re = Regex::new(r#"(?s)<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>"#).ok()?;
    for cap in re.captures_iter(html) {
        if let Ok(root) = serde_json::from_str::<Value>(&cap[1]) {
            if let Some(score) = root
                .get("aggregateRating")
                .and_then(|a| a.get("ratingValue"))
                .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f.round() as i64)))
                .filter(|&s| (0..=100).contains(&s))
            {
                return Some(score as i32);
            }
        }
    }
    None
}

fn is_cloudflare_challenge(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    [
        "cf-mitigated",
        "challenge-platform",
        "__cf_chl",
        "cf_chl_opt",
        "just a moment",
        "attention required",
        "cf-error-details",
        "checking your browser before accessing",
    ]
    .iter()
    .any(|m| lower.contains(m))
}

fn strip_year_parens(title: &str) -> String {
    Regex::new(r"\s*\(\d{4}\)")
        .map(|re| re.replace_all(title, "").to_string())
        .unwrap_or_else(|_| title.to_string())
}

fn rt_slug(title: &str, keep_article: bool) -> String {
    let base = strip_year_parens(title).to_lowercase();
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c.is_whitespace() {
                c
            } else {
                ' '
            }
        })
        .collect();
    let mut slug = cleaned
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("_");
    if !keep_article {
        for prefix in ["the_", "a_", "an_"] {
            if let Some(rest) = slug.strip_prefix(prefix) {
                slug = rest.to_string();
                break;
            }
        }
    }
    slug
}

fn resolve_preferred_english_title(original_title: &str, english_title: Option<&str>) -> String {
    let candidate = english_title
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(original_title);
    clean_title_for_omdb(candidate)
}

fn first_title_segment(title: &str) -> Option<String> {
    for sep in [" - ", ": ", " / ", " | "] {
        if let Some((head, _)) = title.split_once(sep) {
            let trimmed = head.trim();
            if trimmed.len() >= 3 && trimmed != title.trim() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

pub fn clean_title_for_omdb(title: &str) -> String {
    let without_year = strip_year_parens(title);
    let cleaned_brackets = Regex::new(r"\[[^\]]*\]|\([^)]*\)")
        .map(|re| re.replace_all(&without_year, " ").into_owned())
        .unwrap_or(without_year);
    let tag_re = Regex::new(
        r"(?i)\b(4K|UHD|FHD|HD|SD|1080P|720P|2160P|HDR10?\+?|DV|DOLBY\s*VISION|BLURAY|BLU-RAY|BDRIP|BRRIP|WEBRIP|WEB-DL|WEBDL|HDTV|DVDRIP|ITA|ENG|SUB|SUB-ITA|SUBITA|MULTI|DUAL|AC3|DTS|EAC3|H264|H265|HEVC|X264|X265|EXTENDED|UNRATED|DIRECTORS\s*CUT)\b"
    ).ok();
    let no_tags = match tag_re {
        Some(re) => re.replace_all(&cleaned_brackets, " ").into_owned(),
        None => cleaned_brackets,
    };
    no_tags
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_matches(|c: char| c == '-' || c == ':' || c == '|' || c.is_whitespace())
        .to_string()
}

fn mc_slug(title: &str) -> String {
    let base = strip_year_parens(title).to_lowercase();
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c.is_whitespace() {
                c
            } else {
                ' '
            }
        })
        .collect();
    cleaned.split_whitespace().collect::<Vec<_>>().join("-")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rt_and_mc_slugs() {
        assert_eq!(rt_slug("The Dark Knight (2008)", false), "dark_knight");
        assert_eq!(rt_slug("The Dark Knight (2008)", true), "the_dark_knight");
        assert_eq!(mc_slug("The Dark Knight (2008)"), "the-dark-knight");
    }

    #[test]
    fn test_extract_metacritic_json_ld() {
        let html = r#"<html><script type="application/ld+json">{"aggregateRating":{"ratingValue":88}}</script></html>"#;
        assert_eq!(extract_metacritic_score(html), Some(88));
    }

    #[test]
    fn test_extract_rt_score_slots() {
        let html = r#"<rt-text slot="critics-score">94%</rt-text><rt-text slot="audience-score">89%</rt-text>"#;
        assert_eq!(extract_rt_score(html, "criticsScore"), Some(94));
        assert_eq!(extract_rt_score(html, "audienceScore"), Some(89));
    }

    #[test]
    fn test_clean_title_for_omdb_and_english_preference() {
        assert_eq!(
            clean_title_for_omdb("The Dark Knight (2008) [1080p] ITA WEB-DL"),
            "The Dark Knight"
        );
        assert_eq!(
            resolve_preferred_english_title("Il cavaliere oscuro", Some("The Dark Knight")),
            "The Dark Knight"
        );
        assert_eq!(
            first_title_segment("Resident Evil: Welcome to Raccoon City"),
            Some("Resident Evil".to_string())
        );
    }
}
