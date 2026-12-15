use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use regex::Regex;
use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;
use tokio::sync::Mutex;

const DEFAULT_BASE_URL: &str = "https://api.opensubtitles.com/api/v1";
const REQUEST_MIN_INTERVAL_MS: u64 = 250;
const LOGIN_MIN_INTERVAL_MS: u64 = 1_000;
const MAX_CACHE_BYTES: u64 = 50 * 1024 * 1024;
const DOWNLOAD_LINK_ATTEMPTS: usize = 3;
const RATE_LIMIT_ATTEMPTS: usize = 3;
const TOKEN_TTL_MS: i64 = 24 * 60 * 60 * 1000;

#[derive(Debug, Error)]
pub enum OpenSubtitlesError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Not authenticated")]
    NotAuthenticated,
    #[error("Download limit reached")]
    LimitReached,
    #[error("{0}")]
    Api(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthSuccess {
    pub username: String,
    pub remaining_downloads: i32,
    pub vip: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubtitleInfo {
    pub id: String,
    pub file_id: i64,
    pub language: String,
    pub language_code: String,
    pub rating: f64,
    pub download_count: i64,
    pub release: Option<String>,
    pub file_name: Option<String>,
    pub is_hearing_impaired: bool,
    pub is_hd: bool,
    pub uploader_name: Option<String>,
    pub fps: Option<f64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AuthState {
    pub base_url: String,
    pub token: Option<String>,
    pub token_expiry_ms: i64,
    pub username: Option<String>,
    pub password: Option<String>,
    pub user_id: i64,
    pub vip: bool,
    pub remaining_downloads: i32,
    pub auth_failed: bool,
}

#[derive(Debug, Default)]
struct RateLimitState {
    last_request_ms: i64,
    rate_limit_until_ms: i64,
}

#[derive(Clone)]
pub struct OpenSubtitlesClient {
    http: Client,
    api_key: String,
    user_agent: String,
    subtitles_dir: PathBuf,
    auth: Arc<Mutex<AuthState>>,
    rate_limit: Arc<Mutex<RateLimitState>>,
}

impl OpenSubtitlesClient {
    pub fn new(subtitles_dir: PathBuf) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| Client::new());
        let user_agent = format!("WaveStream v{}", crate::config::VERSION_NAME);
        Self {
            http,
            api_key: crate::config::OPENSUBTITLES_API_KEY.trim().to_string(),
            user_agent,
            subtitles_dir,
            auth: Arc::new(Mutex::new(AuthState {
                base_url: DEFAULT_BASE_URL.to_string(),
                ..Default::default()
            })),
            rate_limit: Arc::new(Mutex::new(RateLimitState::default())),
        }
    }

    pub fn with_api_key(mut self, api_key: impl Into<String>) -> Self {
        self.api_key = api_key.into().trim().to_string();
        self
    }

    pub fn restore_auth_sync(&self, mut auth: AuthState) {
        if auth.base_url.trim().is_empty() {
            auth.base_url = DEFAULT_BASE_URL.to_string();
        }
        *self.auth.blocking_lock() = auth;
    }

    pub async fn auth_snapshot(&self) -> AuthState {
        self.auth.lock().await.clone()
    }

    fn api_headers(&self, bearer_token: Option<&str>) -> HeaderMap {
        let mut headers = HeaderMap::new();
        if let Ok(v) = HeaderValue::from_str(&self.user_agent) {
            headers.insert("User-Agent", v.clone());
            headers.insert("X-User-Agent", v);
        }
        headers.insert("Accept", HeaderValue::from_static("application/json"));
        headers.insert("Content-Type", HeaderValue::from_static("application/json"));
        if !self.api_key.is_empty() {
            if let Ok(v) = HeaderValue::from_str(&self.api_key) {
                headers.insert("Api-Key", v);
            }
        }
        if let Some(tok) = bearer_token {
            if let Ok(v) = HeaderValue::from_str(&format!("Bearer {tok}")) {
                headers.insert("Authorization", v);
            }
        }
        headers
    }

    async fn enforce_rate_limit(&self, min_interval_ms: u64) {
        let sleep_ms = {
            let mut rl = self.rate_limit.lock().await;
            let now = chrono::Utc::now().timestamp_millis();
            let cooldown = (rl.rate_limit_until_ms - now).max(0);
            let elapsed = (now - rl.last_request_ms).max(0);
            let spacing = (min_interval_ms as i64 - elapsed).max(0);
            let wait = cooldown.max(spacing);
            rl.last_request_ms = now + wait;
            wait
        };
        if sleep_ms > 0 {
            tokio::time::sleep(Duration::from_millis(sleep_ms as u64)).await;
        }
    }

    async fn remember_rate_limit(&self, headers: &HeaderMap) {
        let reset_secs = headers
            .get("ratelimit-reset")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.parse::<i64>().ok())
            .unwrap_or(1)
            .clamp(1, 60);
        let mut rl = self.rate_limit.lock().await;
        rl.rate_limit_until_ms = chrono::Utc::now().timestamp_millis() + reset_secs * 1000;
    }

    async fn send_with_rate_limit<F>(
        &self,
        min_interval_ms: u64,
        make_req: F,
    ) -> Result<reqwest::Response, reqwest::Error>
    where
        F: Fn() -> reqwest::RequestBuilder,
    {
        for attempt in 0..RATE_LIMIT_ATTEMPTS {
            self.enforce_rate_limit(min_interval_ms).await;
            let resp = make_req().send().await?;
            if resp.status().as_u16() != 429 || attempt + 1 >= RATE_LIMIT_ATTEMPTS {
                return Ok(resp);
            }
            self.remember_rate_limit(resp.headers()).await;
        }
        unreachable!()
    }

    pub async fn login(
        &self,
        username: &str,
        password: &str,
    ) -> Result<AuthSuccess, OpenSubtitlesError> {
        {
            let mut st = self.auth.lock().await;
            st.auth_failed = false;
        }
        self.login_internal(username, password, true).await
    }

    async fn login_internal(
        &self,
        username: &str,
        password: &str,
        save_password: bool,
    ) -> Result<AuthSuccess, OpenSubtitlesError> {
        let base_url = self.auth.lock().await.base_url.clone();
        let url = format!("{base_url}/login");
        let payload = json!({
            "username": username,
            "password": password
        });

        let resp = self
            .send_with_rate_limit(LOGIN_MIN_INTERVAL_MS, || {
                self.http
                    .post(&url)
                    .headers(self.api_headers(None))
                    .json(&payload)
            })
            .await?;

        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if !(200..300).contains(&status) {
            if status == 401 {
                self.auth.lock().await.auth_failed = true;
            }
            return Err(OpenSubtitlesError::Api(api_error_message(
                status,
                &text,
                "Credenziali errate",
            )));
        }

        let json: Value = serde_json::from_str(&text)
            .map_err(|e| OpenSubtitlesError::Api(format!("JSON error: {e}")))?;
        let token = json
            .get("token")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| OpenSubtitlesError::Api("Token mancante".to_string()))?
            .to_string();

        let user = json.get("user");
        let vip = user.and_then(|u| u.get("vip")).and_then(|v| v.as_bool()).unwrap_or(false);
        let remaining = user
            .and_then(|u| u.get("allowed_downloads"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0) as i32;
        let user_id = user
            .and_then(|u| u.get("user_id"))
            .and_then(|v| v.as_i64())
            .unwrap_or(0);

        let mut st = self.auth.lock().await;
        if let Some(raw_base) = json.get("base_url").and_then(|v| v.as_str()) {
            if let Some(adopted) = adopt_base_url(raw_base) {
                st.base_url = adopted;
            }
        }
        st.token = Some(token);
        st.token_expiry_ms = chrono::Utc::now().timestamp_millis() + TOKEN_TTL_MS;
        st.username = Some(username.to_string());
        if save_password {
            st.password = Some(password.to_string());
        }
        st.user_id = user_id;
        st.vip = vip;
        st.remaining_downloads = remaining;
        st.auth_failed = false;

        Ok(AuthSuccess {
            username: username.to_string(),
            remaining_downloads: remaining,
            vip,
        })
    }

    pub async fn logout(&self) {
        let (base_url, token) = {
            let st = self.auth.lock().await;
            (st.base_url.clone(), st.token.clone())
        };
        if let Some(tok) = token {
            let url = format!("{base_url}/logout");
            let _ = self
                .http
                .delete(&url)
                .headers(self.api_headers(Some(&tok)))
                .send()
                .await;
        }
        let mut st = self.auth.lock().await;
        *st = AuthState {
            base_url: DEFAULT_BASE_URL.to_string(),
            ..Default::default()
        };
    }

    async fn ensure_valid_token(&self) -> Result<(String, String), OpenSubtitlesError> {
        let (token, expiry, auth_failed, username, password, base_url) = {
            let st = self.auth.lock().await;
            (
                st.token.clone(),
                st.token_expiry_ms,
                st.auth_failed,
                st.username.clone(),
                st.password.clone(),
                st.base_url.clone(),
            )
        };
        let now = chrono::Utc::now().timestamp_millis();
        if let Some(tok) = token {
            if now < expiry {
                return Ok((base_url, tok));
            }
        }
        if auth_failed {
            return Err(OpenSubtitlesError::NotAuthenticated);
        }
        if let (Some(u), Some(p)) = (username, password) {
            self.login_internal(&u, &p, false).await?;
            let st = self.auth.lock().await;
            if let Some(tok) = st.token.clone() {
                return Ok((st.base_url.clone(), tok));
            }
        }
        Err(OpenSubtitlesError::NotAuthenticated)
    }

    pub async fn search_subtitles(
        &self,
        query: Option<&str>,
        imdb_id: Option<&str>,
        tmdb_id: Option<i64>,
        languages: &str,
        media_type: Option<&str>,
        season: Option<i32>,
        episode: Option<i32>,
    ) -> Result<Vec<SubtitleInfo>, OpenSubtitlesError> {
        let (base_url, token) = self.ensure_valid_token().await?;

        // Canonical alphabetical query parameter ordering
        let mut params: Vec<(&str, String)> = Vec::new();
        if let Some(ep) = episode {
            params.push(("episode_number", ep.to_string()));
        }
        if let Some(imdb) = imdb_id.map(str::trim).filter(|s| !s.is_empty()) {
            params.push(("imdb_id", imdb.trim_start_matches("tt").to_string()));
        }
        if !languages.trim().is_empty() {
            params.push(("languages", languages.trim().to_string()));
        }
        if let Some(q) = query.and_then(normalize_search_query) {
            params.push(("query", q));
        }
        if let Some(s) = season {
            params.push(("season_number", s.to_string()));
        }
        if let Some(tid) = tmdb_id {
            params.push(("tmdb_id", tid.to_string()));
        }
        if let Some(t) = media_type.map(str::trim).filter(|s| !s.is_empty()) {
            params.push(("type", t.to_string()));
        }
        params.sort_by(|a, b| a.0.cmp(b.0));

        let qs = params
            .into_iter()
            .map(|(k, v)| {
                if k == "query" {
                    format!("{k}={v}")
                } else {
                    format!("{k}={}", urlencoding::encode(&v))
                }
            })
            .collect::<Vec<_>>()
            .join("&");
        let url = format!("{base_url}/subtitles?{qs}");

        let resp = self
            .send_with_rate_limit(REQUEST_MIN_INTERVAL_MS, || {
                self.http
                    .get(&url)
                    .headers(self.api_headers(Some(&token)))
            })
            .await?;

        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if !(200..300).contains(&status) {
            return Err(OpenSubtitlesError::Api(api_error_message(
                status,
                &text,
                "Ricerca fallita",
            )));
        }

        let json: Value = serde_json::from_str(&text)
            .map_err(|e| OpenSubtitlesError::Api(format!("JSON error: {e}")))?;

        let mut results = Vec::new();
        if let Some(data) = json.get("data").and_then(|v| v.as_array()) {
            for item in data {
                let Some(attr) = item.get("attributes") else {
                    continue;
                };
                let Some(file) = attr
                    .get("files")
                    .and_then(|v| v.as_array())
                    .and_then(|a| a.first())
                else {
                    continue;
                };
                let file_id = file.get("file_id").and_then(|v| v.as_i64()).unwrap_or(0);
                if file_id <= 0 {
                    continue;
                }
                let lang_code = attr
                    .get("language")
                    .and_then(|v| v.as_str())
                    .unwrap_or("en")
                    .to_string();

                results.push(SubtitleInfo {
                    id: item
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    file_id,
                    language: language_name(&lang_code),
                    language_code: lang_code,
                    rating: attr.get("ratings").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    download_count: attr
                        .get("download_count")
                        .and_then(|v| v.as_i64())
                        .unwrap_or(0),
                    release: attr
                        .get("release")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    file_name: file
                        .get("file_name")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    is_hearing_impaired: attr
                        .get("hearing_impaired")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false),
                    is_hd: attr.get("hd").and_then(|v| v.as_bool()).unwrap_or(false),
                    uploader_name: attr
                        .get("uploader")
                        .and_then(|u| u.get("name"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    fps: attr.get("fps").and_then(|v| v.as_f64()),
                });
            }
        }
        Ok(results)
    }

    pub async fn download_subtitle(
        &self,
        file_id: i64,
        content_title: &str,
    ) -> Result<PathBuf, OpenSubtitlesError> {
        let (base_url, token) = self.ensure_valid_token().await?;
        let (body, format) = self.request_download_link(&base_url, &token, file_id).await?;

        if let Some(rem) = body.get("remaining").and_then(|v| v.as_i64()) {
            self.auth.lock().await.remaining_downloads = rem as i32;
            if rem == 0 && body.get("link").and_then(|v| v.as_str()).is_none() {
                return Err(OpenSubtitlesError::LimitReached);
            }
        }

        let download_url = body
            .get("link")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| OpenSubtitlesError::Api("Link di download non disponibile".to_string()))?;

        tokio::fs::create_dir_all(&self.subtitles_dir).await?;
        clean_cache_if_needed(&self.subtitles_dir);

        let ext = if format.eq_ignore_ascii_case("webvtt") {
            "vtt"
        } else {
            format.as_str()
        };
        let file_name = format!("{}_{}.{}", sanitize_filename(content_title), file_id, ext);
        let out_path = self.subtitles_dir.join(file_name);

        // CDN download: do NOT send Api-Key header to third-party CDN
        let resp = self
            .http
            .get(download_url)
            .header("User-Agent", &self.user_agent)
            .send()
            .await?;

        if !resp.status().is_success() {
            return Err(OpenSubtitlesError::Api(format!(
                "Download dal CDN fallito (HTTP {})",
                resp.status().as_u16()
            )));
        }

        let bytes = resp.bytes().await?;
        tokio::fs::write(&out_path, &bytes).await?;
        Ok(out_path)
    }

    async fn request_download_link(
        &self,
        base_url: &str,
        token: &str,
        file_id: i64,
    ) -> Result<(Value, String), OpenSubtitlesError> {
        let mut last_err = OpenSubtitlesError::Api("Download fallito".to_string());

        for format in ["srt", "webvtt"] {
            match self
                .attempt_download_link(base_url, Some(token), file_id, format)
                .await
            {
                Ok(v) => return Ok((v, format.to_string())),
                Err(AttemptErr::Final(e)) => return Err(e),
                Err(AttemptErr::ServerError(_)) => {
                    // Fallback anonimo (senza Authorization) quando il percorso autenticato da 5xx
                    match self
                        .attempt_download_link(base_url, None, file_id, format)
                        .await
                    {
                        Ok(v) => return Ok((v, format.to_string())),
                        Err(AttemptErr::Final(e2)) => return Err(e2),
                        Err(AttemptErr::ServerError(e2)) | Err(AttemptErr::Other(e2)) => {
                            last_err = e2;
                        }
                    }
                }
                Err(AttemptErr::Other(e)) => {
                    last_err = e;
                }
            }
        }
        Err(last_err)
    }

    async fn attempt_download_link(
        &self,
        base_url: &str,
        token: Option<&str>,
        file_id: i64,
        format: &str,
    ) -> Result<Value, AttemptErr> {
        let url = format!("{base_url}/download");
        let payload = json!({
            "file_id": file_id,
            "sub_format": format
        });

        let mut last_err = AttemptErr::Other(OpenSubtitlesError::Api("Download fallito".to_string()));
        for attempt in 0..DOWNLOAD_LINK_ATTEMPTS {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(1_500 * attempt as u64)).await;
            }
            let resp = self
                .send_with_rate_limit(REQUEST_MIN_INTERVAL_MS, || {
                    self.http
                        .post(&url)
                        .headers(self.api_headers(token))
                        .json(&payload)
                })
                .await
                .map_err(|e| AttemptErr::Other(OpenSubtitlesError::Http(e)))?;

            let status = resp.status().as_u16();
            let text = resp.text().await.unwrap_or_default();
            if (200..300).contains(&status) {
                let json: Value = serde_json::from_str(&text)
                    .map_err(|e| AttemptErr::Other(OpenSubtitlesError::Api(e.to_string())))?;
                return Ok(json);
            }

            if status == 406 || status == 429 || text.to_ascii_lowercase().contains("download limit") {
                return Err(AttemptErr::Final(OpenSubtitlesError::LimitReached));
            }
            if status == 401 || status == 403 {
                return Err(AttemptErr::Final(OpenSubtitlesError::Api(api_error_message(
                    status,
                    &text,
                    "Accesso negato",
                ))));
            }
            if (500..600).contains(&status) {
                last_err = AttemptErr::ServerError(OpenSubtitlesError::Api(api_error_message(
                    status,
                    &text,
                    "Server non disponibile",
                )));
                continue;
            }
            return Err(AttemptErr::Other(OpenSubtitlesError::Api(api_error_message(
                status,
                &text,
                "Download fallito",
            ))));
        }
        Err(last_err)
    }
}

enum AttemptErr {
    Final(OpenSubtitlesError),
    ServerError(OpenSubtitlesError),
    Other(OpenSubtitlesError),
}

fn adopt_base_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_start_matches("https://").trim_start_matches("http://");
    let host = trimmed.split('/').next()?.to_ascii_lowercase();
    if host == "api.opensubtitles.com" || host == "vip-api.opensubtitles.com" {
        Some(format!("https://{host}/api/v1"))
    } else {
        None
    }
}

pub fn normalize_search_query(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lowered = trimmed.to_ascii_lowercase();
    let cleaned: String = lowered
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect();
    let joined = cleaned.split_whitespace().collect::<Vec<_>>().join("+");
    if joined.is_empty() {
        None
    } else {
        Some(joined)
    }
}

fn sanitize_filename(name: &str) -> String {
    let re = Regex::new(r"[^a-zA-Z0-9._-]").unwrap();
    let s = re.replace_all(name, "_");
    s.chars().take(50).collect()
}

fn clean_cache_if_needed(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, u64, std::time::SystemTime)> = Vec::new();
    let mut total_size = 0u64;
    for entry in entries.flatten() {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                let len = meta.len();
                total_size += len;
                let mtime = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
                files.push((entry.path(), len, mtime));
            }
        }
    }
    if total_size > MAX_CACHE_BYTES {
        files.sort_by_key(|f| f.2);
        let target = (MAX_CACHE_BYTES * 7) / 10;
        for (path, len, _) in files {
            if total_size <= target {
                break;
            }
            if std::fs::remove_file(path).is_ok() {
                total_size = total_size.saturating_sub(len);
            }
        }
    }
}

fn api_error_message(code: u16, raw: &str, fallback: &str) -> String {
    let api_msg = serde_json::from_str::<Value>(raw)
        .ok()
        .and_then(|v| v.get("message").and_then(|m| m.as_str()).map(|s| s.to_string()))
        .filter(|s| !s.trim().is_empty());

    match code {
        401 => api_msg.unwrap_or_else(|| "Username o password non validi".to_string()),
        403 => api_msg.unwrap_or_else(|| "Accesso negato (HTTP 403)".to_string()),
        404 => "Risorsa non trovata".to_string(),
        406 => api_msg.unwrap_or_else(|| "Quota di download esaurita".to_string()),
        429 => "Troppe richieste a OpenSubtitles: riprova tra qualche secondo".to_string(),
        c if c >= 500 => format!("Server OpenSubtitles non disponibile (HTTP {c})"),
        _ => api_msg.unwrap_or_else(|| fallback.to_string()),
    }
}

fn language_name(code: &str) -> String {
    match code.to_ascii_lowercase().as_str() {
        "it" => "Italiano".to_string(),
        "en" => "English".to_string(),
        "es" => "Español".to_string(),
        "fr" => "Français".to_string(),
        "de" => "Deutsch".to_string(),
        "pt" => "Português".to_string(),
        other => other.to_ascii_uppercase(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_search_query() {
        assert_eq!(
            normalize_search_query("Dexter • Album di famiglia"),
            Some("dexter+album+di+famiglia".to_string())
        );
    }

    #[test]
    fn test_adopt_base_url() {
        assert_eq!(
            adopt_base_url("vip-api.opensubtitles.com"),
            Some("https://vip-api.opensubtitles.com/api/v1".to_string())
        );
        assert_eq!(adopt_base_url("evil.example.com"), None);
    }
}
