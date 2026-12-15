use std::path::PathBuf;
use std::time::Duration;

use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use thiserror::Error;

const WIKI_API_IT: &str = "https://it.wikipedia.org/w/api.php";
const WIKI_API_EN: &str = "https://en.wikipedia.org/w/api.php";
const OPENROUTER_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL: &str = "qwen/qwen3.8-27b:free";
const FALLBACK_MODELS: [&str; 3] = [
    "deepseek/deepseek-v4-flash-0731:free",
    "nvidia/nemotron-3-super-120b-a12b:free",
    "google/gemma-4-26b-a4b-it:free",
];

const CACHE_TTL_MS: i64 = 60 * 24 * 60 * 60 * 1000;
const MAX_PLOT_CHARS: usize = 9_000;
const PLOT_HEAD_CHARS: usize = 2_500;
const MAX_SECTION_CHARS: usize = 40_000;
const MAX_DISPLAY_CHARS: usize = 6_000;
const MAX_TOKENS: i32 = 1_200;

const SYSTEM_GROUNDED: &str = r#"Sei un assistente di WaveStream che spiega agli utenti COME FINISCE un film.
Ricevi il testo di Wikipedia sulla trama: è l'UNICA fonte che puoi usare.

REGOLE ASSOLUTE:
1. Usa esclusivamente le informazioni presenti nel testo fornito. Non aggiungere nulla che non ci sia.
2. Non inventare scene, dialoghi o dettagli. Non usare la tua memoria su questo film.
3. Se il testo non descrive chiaramente il finale, imposta "trovato" a false e "testo" a stringa vuota.
4. Rispondi in ITALIANO, in prosa continua, massimo 170 parole, spiegando il finale vero.
5. Il campo "testo" deve essere TESTO SEMPLICE: niente markdown, niente asterischi, cancelletti, trattini di elenco, slash, backslash o emoji.
6. Restituisci SOLO un oggetto JSON valido, senza markdown e senza testo fuori dal JSON, con questa forma:
{"trovato": true, "testo": "spiegazione del finale", "confidenza": "alta|media|bassa"}"#;

const SYSTEM_MEMORY: &str = r#"Sei un assistente di WaveStream che spiega agli utenti COME FINISCE un film.
Non hai accesso a internet e non hai il testo di Wikipedia: usi SOLO la tua conoscenza.

REGOLE ASSOLUTE (anti-allucinazione):
1. NON INVENTARE MAI. Se non conosci il film con certezza, o se è uscito dopo la tua data di addestramento, imposta "trovato" a false e "testo" a stringa vuota.
2. Non dedurre il finale dalla trama: se non lo ricordi con sicurezza, dì che non lo sai.
3. Non confondere il film con remake, omonimi o adattamenti: se hai dubbi su quale film sia, imposta "trovato" a false.
4. Rispondi in ITALIANO, in prosa continua, massimo 170 parole.
5. Il campo "testo" deve essere TESTO SEMPLICE: niente markdown, niente asterischi, cancelletti, trattini di elenco, slash, backslash o emoji.
6. Restituisci SOLO un oggetto JSON valido, senza markdown e senza testo fuori dal JSON, con questa forma:
{"trovato": true|false, "testo": "spiegazione del finale oppure stringa vuota", "confidenza": "alta|media|bassa", "motivo": "breve motivo se non lo conosci"}"#;

#[derive(Debug, Error)]
pub enum AiError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Unavailable(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EndingSource {
    #[serde(rename = "WIKIPEDIA_AND_AI")]
    WikipediaAndAi,
    #[serde(rename = "WIKIPEDIA")]
    Wikipedia,
    #[serde(rename = "AI")]
    Ai,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MovieEndingRequest {
    pub title: String,
    pub original_title: Option<String>,
    pub year: String,
    pub director: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MovieEnding {
    pub explanation: String,
    pub source: EndingSource,
    pub wikipedia_url: Option<String>,
    pub wikipedia_title: Option<String>,
    pub confidence: String,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedEnding {
    timestamp_ms: i64,
    ending: MovieEnding,
}

#[derive(Debug, Clone)]
struct WikiSource {
    title: String,
    plot: String,
    url: String,
}

#[derive(Clone)]
pub struct MovieEndingRepository {
    http: Client,
    cache_dir: PathBuf,
}

impl MovieEndingRepository {
    pub fn new(cache_dir: PathBuf) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(30))
            .user_agent("WaveStream/1.0 (https://wavestream.app)")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { http, cache_dir }
    }

    pub async fn get_ending(
        &self,
        request: &MovieEndingRequest,
        user_api_key: Option<&str>,
    ) -> Result<MovieEnding, AiError> {
        let key_hash = cache_key_of(request);
        let cache_file = self.cache_dir.join(format!("movie_ending_v2_{key_hash}.json"));
        let now_ms = chrono::Utc::now().timestamp_millis();

        if let Ok(raw) = tokio::fs::read_to_string(&cache_file).await {
            if let Ok(cached) = serde_json::from_str::<CachedEnding>(&raw) {
                if now_ms - cached.timestamp_ms < CACHE_TTL_MS {
                    return Ok(cached.ending);
                }
            }
        }

        let api_key = resolve_api_key(user_api_key);
        let wiki = self.fetch_wikipedia_plot(request).await;

        let ending = if let Some(w) = wiki {
            let summary = if let Some(ref key) = api_key {
                self.summarize_from_wikipedia(request, &w.plot, key).await.ok()
            } else {
                None
            };

            let cleaned = summary
                .map(|s| sanitize_for_display(&s))
                .filter(|s| !s.is_empty());

            if let Some(explanation) = cleaned {
                MovieEnding {
                    explanation,
                    source: EndingSource::WikipediaAndAi,
                    wikipedia_url: Some(w.url),
                    wikipedia_title: Some(w.title),
                    confidence: "alta".to_string(),
                    warning: None,
                }
            } else {
                let truncated = truncate_for_display(&w.plot);
                MovieEnding {
                    explanation: sanitize_for_display(&truncated),
                    source: EndingSource::Wikipedia,
                    wikipedia_url: Some(w.url),
                    wikipedia_title: Some(w.title),
                    confidence: "alta".to_string(),
                    warning: Some(if api_key.is_none() {
                        "Chiave OpenRouter non configurata: mostro il testo di Wikipedia.".to_string()
                    } else {
                        "Sintesi AI non disponibile: mostro il testo di Wikipedia.".to_string()
                    }),
                }
            }
        } else {
            let key = api_key.ok_or_else(|| {
                AiError::Unavailable(
                    "Nessuna voce Wikipedia trovata e chiave OpenRouter non configurata.".to_string(),
                )
            })?;
            let (explanation, confidence) = self.ask_model_from_memory(request, &key).await?;
            MovieEnding {
                explanation: sanitize_for_display(&explanation),
                source: EndingSource::Ai,
                wikipedia_url: None,
                wikipedia_title: None,
                confidence,
                warning: Some(
                    "Nessuna fonte Wikipedia trovata: spiegazione basata sulla conoscenza del modello, può contenere imprecisioni.".to_string(),
                ),
            }
        };

        let _ = tokio::fs::create_dir_all(&self.cache_dir).await;
        let cached = CachedEnding {
            timestamp_ms: now_ms,
            ending: ending.clone(),
        };
        if let Ok(json_str) = serde_json::to_string(&cached) {
            let _ = tokio::fs::write(&cache_file, json_str).await;
        }

        Ok(ending)
    }

    async fn fetch_wikipedia_plot(&self, request: &MovieEndingRequest) -> Option<WikiSource> {
        if let Some(it) = self.search_on_wiki(WIKI_API_IT, request, "it").await {
            return Some(it);
        }
        self.search_on_wiki(WIKI_API_EN, request, "en").await
    }

    async fn search_on_wiki(
        &self,
        api_url: &str,
        request: &MovieEndingRequest,
        lang: &str,
    ) -> Option<WikiSource> {
        let mut query = format!("\"{}\"", request.title);
        if !request.year.trim().is_empty() {
            query.push(' ');
            query.push_str(request.year.trim());
        }
        query.push_str(" film");

        let search_url = format!(
            "{api_url}?action=query&format=json&list=search&srnamespace=0&srlimit=5&srsearch={}",
            urlencoding::encode(&query)
        );
        let search_json: Value = self.http.get(&search_url).send().await.ok()?.json().await.ok()?;
        let results = search_json
            .get("query")?
            .get("search")?
            .as_array()?;
        let best_title = pick_best_wiki_title(results, request)?;

        let extract_url = format!(
            "{api_url}?action=query&format=json&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&titles={}",
            urlencoding::encode(&best_title)
        );
        let extract_json: Value = self.http.get(&extract_url).send().await.ok()?.json().await.ok()?;
        let pages = extract_json.get("query")?.get("pages")?.as_object()?;
        let page = pages
            .values()
            .find(|p| p.get("extract").and_then(|v| v.as_str()).is_some_and(|s| !s.trim().is_empty()))?;

        let full_text = page.get("extract")?.as_str()?;
        let plot: String = extract_plot_section(full_text)
            .unwrap_or_else(|| full_text.to_string())
            .chars()
            .take(MAX_SECTION_CHARS)
            .collect();
        if plot.trim().is_empty() {
            return None;
        }
        let page_title = page
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or(&best_title)
            .to_string();
        let page_url = format!(
            "https://{lang}.wikipedia.org/wiki/{}",
            urlencoding::encode(&page_title).replace('+', "%20")
        );

        Some(WikiSource {
            title: page_title,
            plot,
            url: page_url,
        })
    }

    async fn summarize_from_wikipedia(
        &self,
        request: &MovieEndingRequest,
        plot: &str,
        api_key: &str,
    ) -> Result<String, AiError> {
        let trimmed_plot = trim_plot_for_prompt(plot);
        let user_msg = format!(
            "Film: {} ({})\nTrama Wikipedia:\n{}",
            request.title, request.year, trimmed_plot
        );
        let raw = self.call_openrouter(api_key, SYSTEM_GROUNDED, &user_msg).await?;
        let (found, text, _) = parse_ai_json(&raw);
        if found && !text.trim().is_empty() {
            Ok(text)
        } else {
            Err(AiError::Unavailable("Finale non trovato nella trama".to_string()))
        }
    }

    async fn ask_model_from_memory(
        &self,
        request: &MovieEndingRequest,
        api_key: &str,
    ) -> Result<(String, String), AiError> {
        let mut user_msg = format!("Film: {} ({})", request.title, request.year);
        if let Some(ref orig) = request.original_title {
            user_msg.push_str(&format!("\nTitolo originale: {orig}"));
        }
        if let Some(ref dir) = request.director {
            user_msg.push_str(&format!("\nRegia: {dir}"));
        }
        let raw = self.call_openrouter(api_key, SYSTEM_MEMORY, &user_msg).await?;
        let (found, text, conf) = parse_ai_json(&raw);
        if found && !text.trim().is_empty() {
            Ok((text, conf))
        } else {
            Ok((
                "Non ho informazioni sufficienti e affidabili su questo film per spiegarne il finale senza rischiare di inventare.".to_string(),
                "bassa".to_string(),
            ))
        }
    }

    async fn call_openrouter(
        &self,
        api_key: &str,
        system_prompt: &str,
        user_prompt: &str,
    ) -> Result<String, AiError> {
        let mut models = vec![DEFAULT_MODEL];
        models.extend_from_slice(&FALLBACK_MODELS);

        let mut last_err = AiError::Unavailable("OpenRouter non disponibile".to_string());
        for model in models {
            let body = json!({
                "model": model,
                "messages": [
                    { "role": "system", "content": system_prompt },
                    { "role": "user", "content": user_prompt }
                ],
                "temperature": 0.2,
                "max_tokens": MAX_TOKENS,
                "response_format": { "type": "json_object" },
                "reasoning": { "enabled": false },
                "stream": false
            });

            let resp = match self
                .http
                .post(OPENROUTER_URL)
                .header("Authorization", format!("Bearer {api_key}"))
                .header("HTTP-Referer", "https://wavestream.app")
                .header("X-Title", "WaveStream")
                .json(&body)
                .send()
                .await
            {
                Ok(r) => r,
                Err(e) => {
                    last_err = AiError::Http(e);
                    continue;
                }
            };

            if !resp.status().is_success() {
                last_err = AiError::Unavailable(format!("OpenRouter HTTP {}", resp.status().as_u16()));
                continue;
            }
            let Ok(json) = resp.json::<Value>().await else {
                continue;
            };
            if let Some(content) = json
                .get("choices")
                .and_then(|c| c.as_array())
                .and_then(|a| a.first())
                .and_then(|c| c.get("message"))
                .and_then(|m| m.get("content"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
            {
                return Ok(content.to_string());
            }
        }
        Err(last_err)
    }
}

fn resolve_api_key(user_key: Option<&str>) -> Option<String> {
    if let Some(k) = user_key.map(str::trim).filter(|s| !s.is_empty()) {
        return Some(k.to_string());
    }
    let built_in = crate::config::OPENROUTER_API_KEY.trim();
    if !built_in.is_empty() {
        Some(built_in.to_string())
    } else {
        None
    }
}

fn cache_key_of(req: &MovieEndingRequest) -> String {
    let raw = format!("{}_{}", req.title.trim().to_ascii_lowercase(), req.year.trim());
    let digest = md5::compute(raw.as_bytes());
    format!("{:x}", digest)
}

fn pick_best_wiki_title(results: &[Value], request: &MovieEndingRequest) -> Option<String> {
    let wanted = request.title.trim().to_ascii_lowercase();
    let year = request.year.trim();
    let mut best_score = i32::MIN;
    let mut best_title = None;

    for r in results {
        let title = r.get("title").and_then(|v| v.as_str()).unwrap_or("");
        if title.is_empty() {
            continue;
        }
        let lower_t = title.to_ascii_lowercase();
        let snippet = r.get("snippet").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
        let mut score = 0;
        if lower_t == wanted {
            score += 50;
        } else if lower_t.contains(&wanted) {
            score += 25;
        }
        if lower_t.contains("film") || snippet.contains("film") {
            score += 20;
        }
        if !year.is_empty() && (lower_t.contains(year) || snippet.contains(year)) {
            score += 15;
        }
        if score > best_score {
            best_score = score;
            best_title = Some(title.to_string());
        }
    }
    best_title
}

fn extract_plot_section(full_text: &str) -> Option<String> {
    let heading_re = Regex::new(r"^={2,}\s*(.+?)\s*={2,}$").ok()?;
    let plot_headings = ["trama", "sinossi", "plot", "synopsis", "story"];

    let mut capturing = false;
    let mut buf = String::new();
    for line in full_text.lines() {
        if let Some(cap) = heading_re.captures(line.trim()) {
            let h = cap[1].trim().to_ascii_lowercase();
            if capturing {
                break;
            }
            if plot_headings.iter().any(|p| h.contains(p)) {
                capturing = true;
                continue;
            }
        } else if capturing {
            buf.push_str(line);
            buf.push('\n');
        }
    }
    if buf.trim().is_empty() {
        None
    } else {
        Some(buf.trim().to_string())
    }
}

fn trim_plot_for_prompt(plot: &str) -> String {
    let chars: Vec<char> = plot.chars().collect();
    if chars.len() <= MAX_PLOT_CHARS {
        return plot.to_string();
    }
    let head: String = chars[..PLOT_HEAD_CHARS].iter().collect();
    let tail_len = MAX_PLOT_CHARS - PLOT_HEAD_CHARS;
    let tail: String = chars[chars.len() - tail_len..].iter().collect();
    format!("{head}\n...\n{tail}")
}

fn truncate_for_display(plot: &str) -> String {
    let chars: Vec<char> = plot.chars().collect();
    if chars.len() <= MAX_DISPLAY_CHARS {
        plot.to_string()
    } else {
        let start = chars.len() - MAX_DISPLAY_CHARS;
        let tail: String = chars[start..].iter().collect();
        format!("...{tail}")
    }
}

fn parse_ai_json(raw: &str) -> (bool, String, String) {
    let think_re = Regex::new(r"(?s)(?:<think.*?</think>|<｜.*?｜>)").unwrap();
    let cleaned = think_re.replace_all(raw, "").trim().to_string();
    let json_slice = if let (Some(start), Some(end)) = (cleaned.find('{'), cleaned.rfind('}')) {
        &cleaned[start..=end]
    } else {
        cleaned.as_str()
    };

    if let Ok(v) = serde_json::from_str::<Value>(json_slice) {
        let found = v.get("trovato").and_then(|x| x.as_bool()).unwrap_or(false);
        let text = v
            .get("testo")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let conf = v
            .get("confidenza")
            .and_then(|x| x.as_str())
            .unwrap_or("media")
            .to_string();
        return (found, text, conf);
    }
    (false, String::new(), "bassa".to_string())
}

fn sanitize_for_display(input: &str) -> String {
    input
        .replace(['*', '#'], "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_plot_section() {
        let wiki = "== Introduzione ==\nTesto intro.\n== Trama ==\nIl protagonista vince.\n== Cast ==\nAttori.";
        assert_eq!(
            extract_plot_section(wiki).as_deref(),
            Some("Il protagonista vince.")
        );
    }

    #[test]
    fn test_parse_ai_json_strips_think() {
        let raw = r#"<think>ragionamento</think>{"trovato": true, "testo": "Finale chiaro.", "confidenza": "alta"}"#;
        let (found, text, conf) = parse_ai_json(raw);
        assert!(found);
        assert_eq!(text, "Finale chiaro.");
        assert_eq!(conf, "alta");
    }
}
