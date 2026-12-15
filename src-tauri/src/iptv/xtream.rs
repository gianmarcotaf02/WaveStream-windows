use crate::epg::ServerClock;
use crate::iptv::name_parser::ContentNameParser;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
pub enum XtreamError {
    #[error("Invalid Xtream credentials or unauthorized")]
    Unauthorized,
    #[error("Missing username or password")]
    MissingCredentials,
    #[error("Empty server response")]
    EmptyResponse,
    #[error("HTTP status error: {0}")]
    HttpStatus(u16),
    #[error("Network error: {0}")]
    Network(#[from] reqwest::Error),
    #[error("JSON parse error: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamCategory {
    pub id: String,
    pub name: String,
    pub parent_id: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamStream {
    pub id: i64,
    pub name: String,
    pub logo: Option<String>,
    pub epg_id: Option<String>,
    pub category_id: Option<String>,
    pub has_archive: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamVod {
    pub id: i64,
    pub name: String,
    pub poster: Option<String>,
    pub backdrop: Option<String>,
    pub category_id: Option<String>,
    pub extension: Option<String>,
    pub rating: Option<String>,
    pub year: Option<String>,
    pub added: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamSeries {
    pub id: i64,
    pub name: String,
    pub poster: Option<String>,
    pub backdrop: Option<String>,
    pub category_id: Option<String>,
    pub rating: Option<String>,
    pub year: Option<String>,
    pub plot: Option<String>,
    pub cast: Option<String>,
    pub director: Option<String>,
    pub genre: Option<String>,
    pub added: Option<i64>,
    pub tmdb_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamSeriesDetails {
    pub name: Option<String>,
    pub poster: Option<String>,
    pub plot: Option<String>,
    pub cast: Option<String>,
    pub director: Option<String>,
    pub genre: Option<String>,
    pub release_date: Option<String>,
    pub rating: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamEpisodeInfo {
    pub image: Option<String>,
    pub plot: Option<String>,
    pub duration_secs: Option<i64>,
    pub release_date: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamEpisode {
    pub id: String,
    pub episode_num: i32,
    pub title: Option<String>,
    pub extension: Option<String>,
    pub info: Option<XtreamEpisodeInfo>,
    pub added: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamSeriesInfo {
    pub info: Option<XtreamSeriesDetails>,
    pub episodes: Option<HashMap<String, Vec<XtreamEpisode>>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamVodInfo {
    pub tmdb_id: Option<i64>,
    pub name: Option<String>,
    pub plot: Option<String>,
    pub cast: Option<String>,
    pub director: Option<String>,
    pub genre: Option<String>,
    pub release_date: Option<String>,
    pub runtime: Option<String>,
    pub rating: Option<String>,
    pub backdrop: Option<String>,
    pub youtube_trailer: Option<String>,
    pub category_id: Option<String>,
    pub video_width: Option<i32>,
    pub video_height: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct XtreamEpgListing {
    pub title: Option<String>,
    pub description: Option<String>,
    pub start_timestamp: Option<i64>,
    pub stop_timestamp: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct XtreamCatalog {
    pub live_categories: Vec<XtreamCategory>,
    pub live_streams: Vec<XtreamStream>,
    pub vod_categories: Vec<XtreamCategory>,
    pub vod_streams: Vec<XtreamVod>,
    pub series_categories: Vec<XtreamCategory>,
    pub series_list: Vec<XtreamSeries>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct XtreamAuthResponse {
    pub status: Option<String>,
    pub exp_date: Option<String>,
    pub max_connections: Option<String>,
    pub active_cons: Option<String>,
}

fn opt_non_empty(obj: &serde_json::Map<String, Value>, key: &str) -> Option<String> {
    match obj.get(key)? {
        Value::String(s) => {
            let t = s.trim();
            (!t.is_empty()).then(|| t.to_string())
        }
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn opt_i64(obj: &serde_json::Map<String, Value>, key: &str) -> Option<i64> {
    match obj.get(key)? {
        Value::Number(n) => n.as_i64(),
        Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    }
}

fn opt_i32(obj: &serde_json::Map<String, Value>, key: &str) -> Option<i32> {
    opt_i64(obj, key).and_then(|v| i32::try_from(v).ok())
}

/// Parser for Xtream Codes JSON responses with truncated-array recovery.
#[derive(Debug, Default, Clone)]
pub struct XtreamParser {
    name_parser: ContentNameParser,
}

impl XtreamParser {
    pub fn new(name_parser: ContentNameParser) -> Self {
        Self { name_parser }
    }

    fn parse_json_array_with_repair(json: &str) -> Option<Vec<Value>> {
        if let Ok(arr) = serde_json::from_str::<Vec<Value>>(json) {
            return Some(arr);
        }
        let repaired = Self::repair_truncated_json_array(json)?;
        serde_json::from_str::<Vec<Value>>(&repaired).ok()
    }

    /// Repairs a truncated JSON array by scanning forward from the start,
    /// tracking string/escape state and object nesting depth, and cutting at the
    /// last complete top-level object. O(n), single pass.
    pub fn repair_truncated_json_array(json: &str) -> Option<String> {
        if !json.trim_start().starts_with('[') {
            return None;
        }
        let bytes = json.as_bytes();
        let n = bytes.len();
        let mut in_string = false;
        let mut depth: i32 = 0;
        let mut last_complete_end: usize = 0;
        let mut i = 0;

        while i < n {
            let b = bytes[i];
            if in_string {
                if b == b'\\' {
                    i += 1; // skip escaped byte
                } else if b == b'"' {
                    in_string = false;
                }
            } else {
                match b {
                    b'"' => in_string = true,
                    b'{' => depth += 1,
                    b'}' => {
                        depth -= 1;
                        if depth == 0 {
                            last_complete_end = i + 1;
                        }
                    }
                    _ => {}
                }
            }
            i += 1;
        }

        if last_complete_end <= 1 {
            return None;
        }
        let candidate = format!("{}]", &json[..last_complete_end]);
        if serde_json::from_str::<Vec<Value>>(&candidate).is_ok() {
            Some(candidate)
        } else {
            None
        }
    }

    pub fn is_category_delimiter(name: &str) -> bool {
        static DELIM_RE: OnceLock<Regex> = OnceLock::new();
        let re = DELIM_RE.get_or_init(|| Regex::new(r"^([_\\=*~|><\-]\s*){3,}.*").unwrap());
        re.is_match(name.trim())
    }

    pub fn resolve_year(&self, name: &str, api_year: Option<&str>) -> Option<String> {
        if let Some(y) = self.name_parser.extract_release_year(name) {
            return Some(y.to_string());
        }
        let api = api_year.and_then(|s| s.trim().parse::<i32>().ok());
        let name_as_num = name
            .trim()
            .trim_matches(|c| matches!(c, '(' | ')' | '[' | ']' | ' '))
            .parse::<i32>()
            .ok();
        if let (Some(a), Some(n)) = (api, name_as_num) {
            if a == n && (1900..=2030).contains(&n) {
                return None;
            }
        }
        api.filter(|y| (1900..=2030).contains(y))
            .map(|y| y.to_string())
    }

    pub fn parse_live_categories(&self, json: &str) -> Vec<XtreamCategory> {
        let Some(arr) = Self::parse_json_array_with_repair(json) else {
            return Vec::new();
        };
        arr.into_iter()
            .filter_map(|v| {
                let obj = v.as_object()?;
                Some(XtreamCategory {
                    id: opt_non_empty(obj, "category_id").unwrap_or_default(),
                    name: opt_non_empty(obj, "category_name").unwrap_or_default(),
                    parent_id: opt_i32(obj, "parent_id").filter(|&p| p != 0),
                })
            })
            .collect()
    }

    pub fn parse_live_streams(&self, json: &str) -> Vec<XtreamStream> {
        let Some(arr) = Self::parse_json_array_with_repair(json) else {
            return Vec::new();
        };
        arr.into_iter()
            .filter_map(|v| {
                let obj = v.as_object()?;
                let logo = opt_non_empty(obj, "stream_icon")
                    .or_else(|| opt_non_empty(obj, "logo"))
                    .or_else(|| opt_non_empty(obj, "icon"))
                    .or_else(|| opt_non_empty(obj, "stream_image"))
                    .or_else(|| opt_non_empty(obj, "image"));
                Some(XtreamStream {
                    id: opt_i64(obj, "stream_id").unwrap_or(0),
                    name: opt_non_empty(obj, "name").unwrap_or_default(),
                    logo,
                    epg_id: opt_non_empty(obj, "epg_channel_id"),
                    category_id: opt_non_empty(obj, "category_id"),
                    has_archive: opt_i32(obj, "tv_archive").unwrap_or(0),
                })
            })
            .collect()
    }

    pub fn parse_vod_categories(&self, json: &str) -> Vec<XtreamCategory> {
        self.parse_live_categories(json)
    }

    pub fn parse_vod_streams(&self, json: &str) -> Vec<XtreamVod> {
        let Some(arr) = Self::parse_json_array_with_repair(json) else {
            return Vec::new();
        };
        arr.into_iter()
            .filter_map(|v| {
                let obj = v.as_object()?;
                let name = opt_non_empty(obj, "name").unwrap_or_default();
                if Self::is_category_delimiter(&name) {
                    return None;
                }
                let poster = opt_non_empty(obj, "cover")
                    .or_else(|| opt_non_empty(obj, "cover_big"))
                    .or_else(|| opt_non_empty(obj, "stream_icon"))
                    .or_else(|| opt_non_empty(obj, "movie_image"))
                    .or_else(|| opt_non_empty(obj, "icon"));
                let backdrop =
                    opt_non_empty(obj, "backdrop").or_else(|| opt_non_empty(obj, "cover_big"));
                let added = opt_i64(obj, "added").filter(|&a| a != 0);
                let year = self.resolve_year(&name, opt_non_empty(obj, "year").as_deref());
                Some(XtreamVod {
                    id: opt_i64(obj, "stream_id").unwrap_or(0),
                    name,
                    poster,
                    backdrop,
                    category_id: opt_non_empty(obj, "category_id"),
                    extension: opt_non_empty(obj, "container_extension"),
                    rating: opt_non_empty(obj, "rating"),
                    year,
                    added,
                })
            })
            .collect()
    }

    pub fn parse_series_categories(&self, json: &str) -> Vec<XtreamCategory> {
        self.parse_live_categories(json)
    }

    pub fn parse_series(&self, json: &str) -> Vec<XtreamSeries> {
        let Some(arr) = Self::parse_json_array_with_repair(json) else {
            return Vec::new();
        };
        arr.into_iter()
            .filter_map(|v| {
                let obj = v.as_object()?;
                let name = opt_non_empty(obj, "name").unwrap_or_default();
                if Self::is_category_delimiter(&name) {
                    return None;
                }
                let poster = opt_non_empty(obj, "cover")
                    .or_else(|| opt_non_empty(obj, "stream_icon"))
                    .or_else(|| opt_non_empty(obj, "cover_big"));
                let backdrop =
                    opt_non_empty(obj, "backdrop").or_else(|| opt_non_empty(obj, "cover_big"));
                let added = opt_i64(obj, "added").filter(|&a| a != 0);
                let year = self.resolve_year(&name, opt_non_empty(obj, "year").as_deref());
                Some(XtreamSeries {
                    id: opt_i64(obj, "series_id").unwrap_or(0),
                    name,
                    poster,
                    backdrop,
                    category_id: opt_non_empty(obj, "category_id"),
                    rating: opt_non_empty(obj, "rating"),
                    year,
                    plot: opt_non_empty(obj, "plot"),
                    cast: opt_non_empty(obj, "cast"),
                    director: opt_non_empty(obj, "director"),
                    genre: opt_non_empty(obj, "genre"),
                    added,
                    tmdb_id: opt_i64(obj, "tmdb_id").filter(|&id| id != 0),
                })
            })
            .collect()
    }

    pub fn parse_series_info(&self, json: &str) -> Option<XtreamSeriesInfo> {
        let root: Value = serde_json::from_str(json).ok()?;
        let obj = root.as_object()?;

        let info = obj.get("info").and_then(|v| v.as_object()).map(|io| {
            XtreamSeriesDetails {
                name: opt_non_empty(io, "name"),
                poster: opt_non_empty(io, "cover"),
                plot: opt_non_empty(io, "plot"),
                cast: opt_non_empty(io, "cast"),
                director: opt_non_empty(io, "director"),
                genre: opt_non_empty(io, "genre"),
                release_date: opt_non_empty(io, "releaseDate"),
                rating: opt_non_empty(io, "rating"),
            }
        });

        let mut episodes_map: HashMap<String, Vec<XtreamEpisode>> = HashMap::new();
        if let Some(eps_obj) = obj.get("episodes").and_then(|v| v.as_object()) {
            for (season, arr_val) in eps_obj {
                let Some(arr) = arr_val.as_array() else {
                    continue;
                };
                let mut list = Vec::with_capacity(arr.len());
                for ep_val in arr {
                    let Some(ep) = ep_val.as_object() else {
                        continue;
                    };
                    let ep_added = opt_i64(ep, "added").filter(|&a| a != 0);
                    let ep_info = ep.get("info").and_then(|v| v.as_object()).map(|eio| {
                        XtreamEpisodeInfo {
                            image: opt_non_empty(eio, "movie_image")
                                .or_else(|| opt_non_empty(eio, "image")),
                            plot: opt_non_empty(eio, "plot"),
                            duration_secs: opt_i64(eio, "duration_secs")
                                .filter(|&d| d > 0)
                                .or_else(|| opt_i64(eio, "duration").filter(|&d| d > 0)),
                            release_date: opt_non_empty(eio, "releasedate")
                                .or_else(|| opt_non_empty(eio, "release_date")),
                        }
                    });
                    list.push(XtreamEpisode {
                        id: opt_non_empty(ep, "id").unwrap_or_default(),
                        episode_num: opt_i32(ep, "episode_num").unwrap_or(0),
                        title: opt_non_empty(ep, "title"),
                        extension: opt_non_empty(ep, "container_extension"),
                        info: ep_info,
                        added: ep_added,
                    });
                }
                episodes_map.insert(season.clone(), list);
            }
        }

        Some(XtreamSeriesInfo {
            info,
            episodes: (!episodes_map.is_empty()).then_some(episodes_map),
        })
    }

    pub fn parse_vod_info(&self, json: &str) -> Option<XtreamVodInfo> {
        let root: Value = serde_json::from_str(json).ok()?;
        let obj = root.as_object()?;
        let info_obj = obj
            .get("info")
            .and_then(|v| v.as_object())
            .or_else(|| obj.get("movie_data").and_then(|v| v.as_object()))
            .unwrap_or(obj);

        let movie_data_obj = obj.get("movie_data").and_then(|v| v.as_object());
        let video_obj = info_obj
            .get("video")
            .and_then(|v| v.as_object())
            .or_else(|| movie_data_obj.and_then(|md| md.get("video")).and_then(|v| v.as_object()));
        let category_id = movie_data_obj
            .and_then(|md| opt_non_empty(md, "category_id"))
            .or_else(|| opt_non_empty(info_obj, "category_id"));
        let video_width = video_obj
            .and_then(|vo| opt_i64(vo, "width"))
            .filter(|&w| w > 0)
            .map(|w| w as i32);
        let video_height = video_obj
            .and_then(|vo| opt_i64(vo, "height"))
            .filter(|&h| h > 0)
            .map(|h| h as i32);

        Some(XtreamVodInfo {
            tmdb_id: opt_i64(info_obj, "tmdb_id").filter(|&id| id != 0),
            name: opt_non_empty(info_obj, "name").or_else(|| opt_non_empty(info_obj, "title")),
            plot: opt_non_empty(info_obj, "plot")
                .or_else(|| opt_non_empty(info_obj, "description")),
            cast: opt_non_empty(info_obj, "cast").or_else(|| opt_non_empty(info_obj, "actors")),
            director: opt_non_empty(info_obj, "director"),
            genre: opt_non_empty(info_obj, "genre"),
            release_date: opt_non_empty(info_obj, "releasedate")
                .or_else(|| opt_non_empty(info_obj, "release_date")),
            runtime: opt_non_empty(info_obj, "duration")
                .or_else(|| opt_non_empty(info_obj, "runtime")),
            rating: opt_non_empty(info_obj, "rating"),
            backdrop: opt_non_empty(info_obj, "backdrop_path")
                .or_else(|| opt_non_empty(info_obj, "cover_big")),
            youtube_trailer: opt_non_empty(info_obj, "youtube_trailer"),
            category_id,
            video_width,
            video_height,
        })
    }

    pub fn parse_short_epg(&self, json: &str) -> Vec<XtreamEpgListing> {
        let Ok(root) = serde_json::from_str::<Value>(json) else {
            return Vec::new();
        };
        let Some(arr) = root.get("epg_listings").and_then(|v| v.as_array()) else {
            return Vec::new();
        };
        arr.iter()
            .filter_map(|v| {
                let obj = v.as_object()?;
                Some(XtreamEpgListing {
                    title: opt_non_empty(obj, "title"),
                    description: opt_non_empty(obj, "description"),
                    start_timestamp: opt_i64(obj, "start_timestamp"),
                    stop_timestamp: opt_i64(obj, "stop_timestamp"),
                })
            })
            .collect()
    }
}

/// Async Xtream Codes HTTP client powered by `reqwest`.
#[derive(Clone)]
pub struct XtreamClient {
    http: reqwest::Client,
    parser: XtreamParser,
}

impl Default for XtreamClient {
    fn default() -> Self {
        Self::new()
    }
}

impl XtreamClient {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(30))
            .timeout(Duration::from_secs(120))
            .gzip(true)
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            http,
            parser: XtreamParser::new(ContentNameParser::new()),
        }
    }

    pub fn parser(&self) -> &XtreamParser {
        &self.parser
    }

    pub fn normalize_base_url(raw: &str) -> String {
        let mut url = raw.trim().to_string();
        if let Some(idx) = url.to_ascii_lowercase().find("/player_api.php") {
            url.truncate(idx);
        }
        if let Some(idx) = url.find('?') {
            url.truncate(idx);
        }
        url.trim_end_matches('/').to_string()
    }

    pub async fn download_text(&self, url: &str) -> Result<String, XtreamError> {
        let resp = self.http.get(url).send().await?;
        let status = resp.status();
        if let Some(date) = resp.headers().get("date").and_then(|v| v.to_str().ok()) {
            ServerClock::update_from_header(date);
        }
        if !status.is_success() {
            return Err(XtreamError::HttpStatus(status.as_u16()));
        }
        Ok(resp.text().await?)
    }

    async fn safe_download(&self, url: &str) -> String {
        match self.download_text(url).await {
            Ok(body) => body,
            Err(err) => {
                log::warn!("Xtream safe_download failed for {}: {}", url, err);
                "[]".to_string()
            }
        }
    }

    pub async fn authenticate(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
    ) -> Result<XtreamAuthResponse, XtreamError> {
        if username.trim().is_empty() || password.trim().is_empty() {
            return Err(XtreamError::MissingCredentials);
        }
        let base = Self::normalize_base_url(base_url);
        let url = format!(
            "{}/player_api.php?username={}&password={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password)
        );
        let body = self.download_text(&url).await?;
        if body.trim().is_empty() {
            return Err(XtreamError::EmptyResponse);
        }
        let lower = body.to_ascii_lowercase();
        if lower.contains("\"auth\":0")
            || lower.contains("\"auth\": 0")
            || lower.contains("unauthorized")
            || lower.contains("\"status\":\"disabled\"")
        {
            return Err(XtreamError::Unauthorized);
        }
        let val: Value = serde_json::from_str(&body)?;
        let user_info = val.get("user_info").and_then(|v| v.as_object());
        Ok(XtreamAuthResponse {
            status: user_info.and_then(|u| opt_non_empty(u, "status")),
            exp_date: user_info.and_then(|u| opt_non_empty(u, "exp_date")),
            max_connections: user_info.and_then(|u| opt_non_empty(u, "max_connections")),
            active_cons: user_info.and_then(|u| opt_non_empty(u, "active_cons")),
        })
    }

    /// Executes the 6 catalog calls in parallel using `tokio::join!`.
    pub async fn fetch_all_catalog(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
    ) -> Result<XtreamCatalog, XtreamError> {
        let base = Self::normalize_base_url(base_url);
        let api_base = format!(
            "{}/player_api.php?username={}&password={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password)
        );

        let u_live_cats = format!("{}&action=get_live_categories", api_base);
        let u_live_streams = format!("{}&action=get_live_streams", api_base);
        let u_vod_cats = format!("{}&action=get_vod_categories", api_base);
        let u_vod_streams = format!("{}&action=get_vod_streams", api_base);
        let u_series_cats = format!("{}&action=get_series_categories", api_base);
        let u_series = format!("{}&action=get_series", api_base);

        let (
            live_cats_json,
            live_streams_json,
            vod_cats_json,
            vod_streams_json,
            series_cats_json,
            series_json,
        ) = tokio::join!(
            self.safe_download(&u_live_cats),
            self.safe_download(&u_live_streams),
            self.safe_download(&u_vod_cats),
            self.safe_download(&u_vod_streams),
            self.safe_download(&u_series_cats),
            self.safe_download(&u_series),
        );

        Ok(XtreamCatalog {
            live_categories: self.parser.parse_live_categories(&live_cats_json),
            live_streams: self.parser.parse_live_streams(&live_streams_json),
            vod_categories: self.parser.parse_vod_categories(&vod_cats_json),
            vod_streams: self.parser.parse_vod_streams(&vod_streams_json),
            series_categories: self.parser.parse_series_categories(&series_cats_json),
            series_list: self.parser.parse_series(&series_json),
        })
    }

    pub async fn get_vod_info(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
        stream_id: i64,
    ) -> Result<Option<XtreamVodInfo>, XtreamError> {
        let base = Self::normalize_base_url(base_url);
        let url = format!(
            "{}/player_api.php?username={}&password={}&action=get_vod_info&vod_id={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password),
            stream_id
        );
        let body = self.download_text(&url).await?;
        Ok(self.parser.parse_vod_info(&body))
    }

    pub async fn get_series_info(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
        series_id: i64,
    ) -> Result<Option<XtreamSeriesInfo>, XtreamError> {
        let base = Self::normalize_base_url(base_url);
        let url = format!(
            "{}/player_api.php?username={}&password={}&action=get_series_info&series_id={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password),
            series_id
        );
        let body = self.download_text(&url).await?;
        Ok(self.parser.parse_series_info(&body))
    }

    pub async fn get_short_epg(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
        stream_id: i64,
        limit: usize,
    ) -> Result<Vec<XtreamEpgListing>, XtreamError> {
        let base = Self::normalize_base_url(base_url);
        let url = format!(
            "{}/player_api.php?username={}&password={}&action=get_short_epg&stream_id={}&limit={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password),
            stream_id,
            limit
        );
        let body = self.download_text(&url).await?;
        Ok(self.parser.parse_short_epg(&body))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_repair_truncated_json_array_mid_string() {
        let truncated = r#"[{"stream_id":1,"name":"Movie A"},{"stream_id":2,"name":"Movie \"B\" truncated"#;
        let repaired = XtreamParser::repair_truncated_json_array(truncated).unwrap();
        assert_eq!(repaired, r#"[{"stream_id":1,"name":"Movie A"}]"#);

        let parser = XtreamParser::new(ContentNameParser::new());
        let vods = parser.parse_vod_streams(truncated);
        assert_eq!(vods.len(), 1);
        assert_eq!(vods[0].id, 1);
        assert_eq!(vods[0].name, "Movie A");
    }

    #[test]
    fn test_xtream_parser_delimiters_and_year_resolution() {
        let json = r#"[
            {"stream_id":10,"name":"=== ACTION ===","category_id":"1"},
            {"stream_id":11,"name":"1917 (2019) 4K","category_id":"1","year":"2019","container_extension":"mkv","added":"1700000000"},
            {"stream_id":12,"name":"1917","category_id":"1","year":"1917"}
        ]"#;
        let parser = XtreamParser::new(ContentNameParser::new());
        let vods = parser.parse_vod_streams(json);
        assert_eq!(vods.len(), 2);
        assert_eq!(vods[0].id, 11);
        assert_eq!(vods[0].year.as_deref(), Some("2019"));
        assert_eq!(vods[0].added, Some(1700000000));
        // "1917" with api year "1917" should discard the title-masquerading-as-year
        assert_eq!(vods[1].id, 12);
        assert_eq!(vods[1].year, None);
    }

    #[test]
    fn test_xtream_parse_series_info_and_vod_info() {
        let parser = XtreamParser::new(ContentNameParser::new());
        let series_json = r#"{
            "info": {"name":"Lost","plot":"Island","rating":"8.4"},
            "episodes": {
                "1": [
                    {"id":"501","episode_num":1,"title":"Pilot","container_extension":"mp4","added":"1700000100","info":{"duration_secs":2500,"plot":"Crash"}}
                ]
            }
        }"#;
        let info = parser.parse_series_info(series_json).unwrap();
        assert_eq!(info.info.as_ref().unwrap().name.as_deref(), Some("Lost"));
        let eps = info.episodes.as_ref().unwrap().get("1").unwrap();
        assert_eq!(eps.len(), 1);
        assert_eq!(eps[0].id, "501");
        assert_eq!(eps[0].info.as_ref().unwrap().duration_secs, Some(2500));

        let vod_json = r#"{"info":{"tmdb_id":603,"name":"The Matrix","youtube_trailer":"abc"}}"#;
        let vod_info = parser.parse_vod_info(vod_json).unwrap();
        assert_eq!(vod_info.tmdb_id, Some(603));
        assert_eq!(vod_info.youtube_trailer.as_deref(), Some("abc"));
    }

    #[test]
    fn test_normalize_xtream_base_url() {
        assert_eq!(
            XtreamClient::normalize_base_url("http://tv.example.com:8080/player_api.php?username=a"),
            "http://tv.example.com:8080"
        );
        assert_eq!(
            XtreamClient::normalize_base_url("https://host.net///"),
            "https://host.net"
        );
    }
}
