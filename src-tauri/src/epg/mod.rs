use crate::iptv::xtream::{XtreamClient, XtreamEpgListing};
use chrono::{DateTime, NaiveDateTime, TimeZone, Utc};
use quick_xml::events::Event;
use quick_xml::Reader;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::BufRead;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, OnceLock, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const CACHE_VALIDITY_MS: i64 = 6 * 60 * 60 * 1000; // 6 hours
const DEDUPE_START_TOLERANCE_MS: i64 = 15 * 60 * 1000; // 15 minutes

fn system_now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Server-synchronized clock using HTTP `Date` headers.
pub struct ServerClock;

static OFFSET_MILLIS: AtomicI64 = AtomicI64::new(0);

impl ServerClock {
    /// Current epoch milliseconds corrected with server offset.
    pub fn now() -> i64 {
        system_now_ms() + OFFSET_MILLIS.load(Ordering::Relaxed)
    }

    pub fn offset_millis() -> i64 {
        OFFSET_MILLIS.load(Ordering::Relaxed)
    }

    pub fn reset() {
        OFFSET_MILLIS.store(0, Ordering::Relaxed);
    }

    /// Updates clock offset from an HTTP `Date` header (RFC 2822 / RFC 1123).
    pub fn update_from_header(date_header: &str) {
        let trimmed = date_header.trim();
        if trimmed.is_empty() {
            return;
        }
        if let Ok(dt) = DateTime::parse_from_rfc2822(trimmed) {
            let server_ms = dt.timestamp_millis();
            let new_offset = server_ms - system_now_ms();
            let prev = OFFSET_MILLIS.swap(new_offset, Ordering::Relaxed);
            if (new_offset - prev).abs() > 1000 {
                log::debug!("ServerClock offset: {}s", new_offset / 1000);
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EpgProgramDto {
    pub channel_id: String,
    pub title: String,
    pub description: Option<String>,
    pub start_time: i64,
    pub end_time: i64,
    pub category: Option<String>,
    pub icon_url: Option<String>,
    pub episode: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct EpgParseResult {
    /// Programs keyed by XMLTV `channel` attribute.
    pub programs_by_channel: HashMap<String, Vec<EpgProgramDto>>,
    /// Mapping of XMLTV `channel id` -> `display-name`.
    pub channel_mapping: HashMap<String, String>,
}

#[derive(Debug, Default)]
struct TempProgram {
    epg_channel_id: String,
    start_time: Option<i64>,
    end_time: Option<i64>,
    title: Option<String>,
    description: Option<String>,
    category: Option<String>,
    icon_url: Option<String>,
    episode_info: Option<String>,
}

/// XMLTV EPG parser built on `quick_xml`.
#[derive(Debug, Default, Clone)]
pub struct EPGParser;

impl EPGParser {
    pub fn new() -> Self {
        Self
    }

    pub fn parse_str(&self, xml: &str) -> EpgParseResult {
        self.parse_reader(std::io::Cursor::new(xml.as_bytes()))
    }

    pub fn parse_reader<R: BufRead>(&self, reader: R) -> EpgParseResult {
        let mut xml_reader = Reader::from_reader(reader);
        xml_reader.config_mut().trim_text(true);

        let mut programs_by_channel: HashMap<String, Vec<EpgProgramDto>> = HashMap::new();
        let mut channel_mapping: HashMap<String, String> = HashMap::new();

        let mut buf = Vec::with_capacity(4096);
        let mut in_channel = false;
        let mut in_programme = false;
        let mut current_channel_id: Option<String> = None;
        let mut current_program: Option<TempProgram> = None;
        let mut current_tag: Option<String> = None;
        let mut text_buf = String::new();

        loop {
            match xml_reader.read_event_into(&mut buf) {
                Ok(Event::Start(ref e)) => {
                    let tag = String::from_utf8_lossy(e.name().as_ref()).into_owned();
                    text_buf.clear();
                    match tag.as_str() {
                        "channel" => {
                            in_channel = true;
                            current_channel_id = Self::attr_value(e, "id");
                        }
                        "programme" => {
                            in_programme = true;
                            let channel_ref = Self::attr_value(e, "channel").unwrap_or_default();
                            let start = Self::attr_value(e, "start")
                                .as_deref()
                                .and_then(Self::parse_date);
                            let stop = Self::attr_value(e, "stop")
                                .as_deref()
                                .and_then(Self::parse_date);
                            current_program = Some(TempProgram {
                                epg_channel_id: channel_ref,
                                start_time: start,
                                end_time: stop,
                                ..Default::default()
                            });
                        }
                        "icon" => {
                            if let Some(prog) = current_program.as_mut() {
                                prog.icon_url = Self::attr_value(e, "src");
                            }
                        }
                        _ => {}
                    }
                    current_tag = Some(tag);
                }
                Ok(Event::Empty(ref e)) => {
                    let tag = String::from_utf8_lossy(e.name().as_ref()).into_owned();
                    if tag == "icon" {
                        if let Some(prog) = current_program.as_mut() {
                            prog.icon_url = Self::attr_value(e, "src");
                        }
                    }
                }
                Ok(Event::Text(e)) => {
                    if let Ok(t) = e.unescape() {
                        if !text_buf.is_empty() {
                            text_buf.push(' ');
                        }
                        text_buf.push_str(t.trim());
                    }
                }
                Ok(Event::CData(e)) => {
                    let t = String::from_utf8_lossy(e.as_ref());
                    if !text_buf.is_empty() {
                        text_buf.push(' ');
                    }
                    text_buf.push_str(t.trim());
                }
                Ok(Event::End(ref e)) => {
                    let tag = String::from_utf8_lossy(e.name().as_ref()).into_owned();
                    let text = text_buf.trim().to_string();
                    match tag.as_str() {
                        "channel" => {
                            in_channel = false;
                            current_channel_id = None;
                        }
                        "display-name" => {
                            if in_channel {
                                if let Some(ref cid) = current_channel_id {
                                    if !text.is_empty() {
                                        channel_mapping.insert(cid.clone(), text.clone());
                                    }
                                }
                            }
                        }
                        "title" => {
                            if in_programme {
                                if let Some(prog) = current_program.as_mut() {
                                    if !text.is_empty() {
                                        prog.title = Some(text);
                                    }
                                }
                            }
                        }
                        "desc" => {
                            if in_programme {
                                if let Some(prog) = current_program.as_mut() {
                                    if !text.is_empty() {
                                        prog.description = Some(text);
                                    }
                                }
                            }
                        }
                        "category" => {
                            if in_programme {
                                if let Some(prog) = current_program.as_mut() {
                                    if !text.is_empty() {
                                        prog.category = Some(text);
                                    }
                                }
                            }
                        }
                        "episode-num" => {
                            if in_programme {
                                if let Some(prog) = current_program.as_mut() {
                                    if !text.is_empty() {
                                        prog.episode_info =
                                            if let Some((s, ep)) = Self::parse_episode_number(&text)
                                            {
                                                Some(format!("S{:02}E{:02}", s, ep))
                                            } else {
                                                Some(text)
                                            };
                                    }
                                }
                            }
                        }
                        "programme" => {
                            in_programme = false;
                            if let Some(prog) = current_program.take() {
                                if let (Some(start), Some(end)) = (prog.start_time, prog.end_time) {
                                    if !prog.epg_channel_id.is_empty() {
                                        let dto = EpgProgramDto {
                                            channel_id: prog.epg_channel_id.clone(),
                                            title: prog
                                                .title
                                                .unwrap_or_else(|| "Programma sconosciuto".to_string()),
                                            description: prog.description,
                                            start_time: start,
                                            end_time: end,
                                            category: prog.category,
                                            icon_url: prog.icon_url,
                                            episode: prog.episode_info,
                                        };
                                        programs_by_channel
                                            .entry(prog.epg_channel_id)
                                            .or_default()
                                            .push(dto);
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                    if current_tag.as_deref() == Some(tag.as_str()) {
                        current_tag = None;
                    }
                    text_buf.clear();
                }
                Ok(Event::Eof) => break,
                Err(err) => {
                    log::warn!("EPGParser XML warning (partial parse retained): {}", err);
                    break;
                }
                _ => {}
            }
            buf.clear();
        }

        EpgParseResult {
            programs_by_channel,
            channel_mapping,
        }
    }

    fn attr_value(e: &quick_xml::events::BytesStart<'_>, name: &str) -> Option<String> {
        for attr in e.attributes().flatten() {
            if attr.key.as_ref() == name.as_bytes() {
                if let Ok(val) = attr.unescape_value() {
                    let s = val.trim().to_string();
                    if !s.is_empty() {
                        return Some(s);
                    }
                }
            }
        }
        None
    }

    pub fn parse_date(date_str: &str) -> Option<i64> {
        let s = date_str.trim();
        if s.is_empty() {
            return None;
        }
        // "yyyyMMddHHmmss Z" (e.g. "20260401120000 +0200")
        if let Ok(dt) = DateTime::parse_from_str(s, "%Y%m%d%H%M%S %z") {
            return Some(dt.timestamp_millis());
        }
        if let Ok(dt) = DateTime::parse_from_str(s, "%Y%m%d%H%M%S%z") {
            return Some(dt.timestamp_millis());
        }
        // "yyyyMMddHHmmss" (no timezone -> UTC)
        let prefix14: String = s.chars().take(14).collect();
        if prefix14.len() == 14 {
            if let Ok(ndt) = NaiveDateTime::parse_from_str(&prefix14, "%Y%m%d%H%M%S") {
                return Some(Utc.from_utc_datetime(&ndt).timestamp_millis());
            }
        }
        // "yyyy-MM-dd HH:mm:ss"
        if let Ok(ndt) = NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S") {
            return Some(Utc.from_utc_datetime(&ndt).timestamp_millis());
        }
        None
    }

    pub fn parse_episode_number(ep_num: &str) -> Option<(i32, i32)> {
        static PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
        let res = PATTERNS.get_or_init(|| {
            vec![
                Regex::new(r"[sS](\d+)[eE](\d+)").unwrap(),
                Regex::new(r"(\d+)\.(\d+)").unwrap(),
                Regex::new(r"(\d+)/(\d+)").unwrap(),
            ]
        });
        for re in res {
            if let Some(caps) = re.captures(ep_num) {
                let s = caps.get(1)?.as_str().parse::<i32>().ok()?;
                let e = caps.get(2)?.as_str().parse::<i32>().ok()?;
                return Some((s, e));
            }
        }
        None
    }
}

#[derive(Debug, Clone)]
pub struct EpgChannelRef {
    pub db_id: i64,
    pub name: String,
    pub xtream_stream_id: Option<i64>,
    pub xtream_epg_channel_id: Option<String>,
}

/// Optional DB persistence interface for `EpgRepository` (wired in Phase 2A).
pub trait EpgStore: Send + Sync {
    fn get_all_channels(&self) -> anyhow::Result<Vec<EpgChannelRef>>;
    fn load_all_programs(&self) -> anyhow::Result<Vec<EpgProgramDto>>;
    fn replace_channel_programs(
        &self,
        db_channel_id: i64,
        epg_channel_id: &str,
        programs: &[EpgProgramDto],
    ) -> anyhow::Result<()>;
}

/// Repository for EPG data: XMLTV + Xtream `get_short_epg` fallback, 15-min deduplication, 6h cache.
pub struct EpgRepository {
    cache: RwLock<HashMap<String, Vec<EpgProgramDto>>>,
    last_update: AtomicI64,
    http: reqwest::Client,
    xtream_client: XtreamClient,
    parser: EPGParser,
    store: Option<Arc<dyn EpgStore>>,
}

impl Default for EpgRepository {
    fn default() -> Self {
        Self::new(None)
    }
}

impl EpgRepository {
    pub fn new(store: Option<Arc<dyn EpgStore>>) -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(30))
            .timeout(Duration::from_secs(60))
            .gzip(true)
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            cache: RwLock::new(HashMap::new()),
            last_update: AtomicI64::new(0),
            http,
            xtream_client: XtreamClient::new(),
            parser: EPGParser::new(),
            store,
        }
    }

    pub fn is_cache_valid(&self) -> bool {
        let non_empty = self.cache.read().map(|c| !c.is_empty()).unwrap_or(false);
        let last = self.last_update.load(Ordering::Relaxed);
        non_empty && (system_now_ms() - last) < CACHE_VALIDITY_MS
    }

    pub fn has_programs(&self) -> bool {
        self.cache.read().map(|c| !c.is_empty()).unwrap_or(false)
    }

    pub fn clear_cache(&self) {
        if let Ok(mut c) = self.cache.write() {
            c.clear();
        }
        self.last_update.store(0, Ordering::Relaxed);
    }

    /// Deduplicates same-title programs whose start times are within 15 minutes,
    /// merging `end_time` to the maximum end time.
    pub fn dedupe_programs(mut programs: Vec<EpgProgramDto>) -> Vec<EpgProgramDto> {
        programs.sort_by_key(|p| p.start_time);
        if programs.len() < 2 {
            return programs;
        }
        let mut merged: Vec<EpgProgramDto> = Vec::with_capacity(programs.len());
        for program in programs {
            if let Some(prev) = merged.last_mut() {
                let same_title = prev
                    .title
                    .trim()
                    .eq_ignore_ascii_case(program.title.trim());
                let close_start = program.start_time - prev.start_time <= DEDUPE_START_TOLERANCE_MS;
                if same_title && close_start {
                    if program.end_time > prev.end_time {
                        prev.end_time = program.end_time;
                    }
                    continue;
                }
            }
            merged.push(program);
        }
        merged
    }

    pub async fn load_epg_from_xtream(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
        force: bool,
    ) -> anyhow::Result<()> {
        if !force && self.is_cache_valid() {
            return Ok(());
        }

        let base = base_url.trim_end_matches('/');
        let xmltv_url = format!(
            "{}/xmltv.php?username={}&password={}",
            base,
            urlencoding::encode(username),
            urlencoding::encode(password)
        );

        match self.http.get(&xmltv_url).send().await {
            Ok(resp) if resp.status().is_success() => {
                if let Some(date) = resp.headers().get("date").and_then(|v| v.to_str().ok()) {
                    ServerClock::update_from_header(date);
                }
                let text = resp.text().await.unwrap_or_default();
                if text.contains("<tv") {
                    self.ingest_xmltv(&text);
                    self.last_update.store(system_now_ms(), Ordering::Relaxed);
                    self.persist_to_store();
                    return Ok(());
                }
                log::warn!("XMLTV response did not contain <tv tag, falling back to get_short_epg");
            }
            Ok(resp) => {
                log::warn!("XMLTV failed with HTTP {}, falling back to get_short_epg", resp.status());
            }
            Err(err) => {
                log::warn!("XMLTV request error ({}), falling back to get_short_epg", err);
            }
        }

        self.load_epg_via_short_epg_api(base_url, username, password)
            .await
    }

    pub async fn load_epg_from_url(&self, url: &str, force: bool) -> anyhow::Result<()> {
        if !force && self.is_cache_valid() {
            return Ok(());
        }
        let resp = self.http.get(url).send().await?;
        if !resp.status().is_success() {
            anyhow::bail!("HTTP {}", resp.status());
        }
        if let Some(date) = resp.headers().get("date").and_then(|v| v.to_str().ok()) {
            ServerClock::update_from_header(date);
        }
        let text = resp.text().await?;
        self.ingest_xmltv(&text);
        self.last_update.store(system_now_ms(), Ordering::Relaxed);
        self.persist_to_store();
        Ok(())
    }

    pub async fn load_epg_for_channel(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
        stream_id: i64,
        channel_id: &str,
    ) -> Vec<EpgProgramDto> {
        let Ok(listings) = self
            .xtream_client
            .get_short_epg(base_url, username, password, stream_id, 10)
            .await
        else {
            return Vec::new();
        };

        let programs: Vec<EpgProgramDto> = listings
            .into_iter()
            .filter_map(|l| Self::convert_xtream_listing(channel_id, l))
            .collect();
        let deduped = Self::dedupe_programs(programs);
        if !deduped.is_empty() {
            if let Ok(mut guard) = self.cache.write() {
                guard.insert(channel_id.to_string(), deduped.clone());
            }
        }
        deduped
    }

    async fn load_epg_via_short_epg_api(
        &self,
        base_url: &str,
        username: &str,
        password: &str,
    ) -> anyhow::Result<()> {
        let Some(store) = &self.store else {
            return Ok(());
        };
        let channels = store.get_all_channels()?;
        for ch in channels {
            let Some(stream_id) = ch.xtream_stream_id else {
                continue;
            };
            let key = ch
                .xtream_epg_channel_id
                .clone()
                .unwrap_or_else(|| ch.name.clone());
            if let Ok(listings) = self
                .xtream_client
                .get_short_epg(base_url, username, password, stream_id, 10)
                .await
            {
                let programs: Vec<EpgProgramDto> = listings
                    .into_iter()
                    .filter_map(|l| Self::convert_xtream_listing(&key, l))
                    .collect();
                if !programs.is_empty() {
                    let deduped = Self::dedupe_programs(programs);
                    if let Ok(mut guard) = self.cache.write() {
                        guard.insert(key, deduped.clone());
                        guard.insert(ch.name.clone(), deduped);
                    }
                }
            }
        }
        self.last_update.store(system_now_ms(), Ordering::Relaxed);
        self.persist_to_store();
        Ok(())
    }

    fn convert_xtream_listing(channel_id: &str, listing: XtreamEpgListing) -> Option<EpgProgramDto> {
        let start_time = listing.start_timestamp?.checked_mul(1000)?;
        let end_time = listing.stop_timestamp?.checked_mul(1000)?;
        let title = listing.title?;
        Some(EpgProgramDto {
            channel_id: channel_id.to_string(),
            title,
            description: listing.description,
            start_time,
            end_time,
            category: None,
            icon_url: None,
            episode: None,
        })
    }

    fn ingest_xmltv(&self, xml: &str) {
        let parsed = self.parser.parse_str(xml);
        let now = ServerClock::now();
        let cutoff_24h = now + 24 * 60 * 60 * 1000;

        if let Ok(mut guard) = self.cache.write() {
            for (channel_id, progs) in parsed.programs_by_channel {
                let filtered: Vec<EpgProgramDto> = progs
                    .into_iter()
                    .filter(|p| p.end_time > now && p.start_time < cutoff_24h)
                    .collect();
                if filtered.is_empty() {
                    continue;
                }
                let mut combined = guard.remove(&channel_id).unwrap_or_default();
                combined.extend(filtered);
                guard.insert(channel_id, Self::dedupe_programs(combined));
            }
        }
    }

    fn persist_to_store(&self) {
        let Some(store) = &self.store else {
            return;
        };
        let Ok(channels) = store.get_all_channels() else {
            return;
        };
        let channel_id_map: HashMap<String, i64> = channels
            .into_iter()
            .map(|c| {
                let k = c.xtream_epg_channel_id.unwrap_or(c.name);
                (k, c.db_id)
            })
            .collect();

        if let Ok(guard) = self.cache.read() {
            for (key, programs) in guard.iter() {
                if let Some(&db_id) = channel_id_map.get(key) {
                    if !programs.is_empty() {
                        let _ = store.replace_channel_programs(db_id, key, programs);
                    }
                }
            }
        }
    }

    fn load_from_store_if_empty(&self) {
        if self.has_programs() {
            return;
        }
        let Some(store) = &self.store else {
            return;
        };
        if let Ok(all) = store.load_all_programs() {
            if all.is_empty() {
                return;
            }
            let mut grouped: HashMap<String, Vec<EpgProgramDto>> = HashMap::new();
            for prog in all {
                grouped.entry(prog.channel_id.clone()).or_default().push(prog);
            }
            if let Ok(mut guard) = self.cache.write() {
                guard.clear();
                for (k, list) in grouped {
                    guard.insert(k, Self::dedupe_programs(list));
                }
            }
            self.last_update.store(system_now_ms(), Ordering::Relaxed);
        }
    }

    pub fn get_programs_for_channel(&self, channel_id: &str) -> Vec<EpgProgramDto> {
        self.load_from_store_if_empty();
        let Ok(guard) = self.cache.read() else {
            return Vec::new();
        };
        guard
            .get(channel_id)
            .or_else(|| guard.get(&channel_id.to_lowercase()))
            .or_else(|| guard.get(&channel_id.to_uppercase()))
            .cloned()
            .unwrap_or_default()
    }

    pub fn get_programs_for_channels(
        &self,
        channel_ids: &HashSet<String>,
    ) -> HashMap<String, Vec<EpgProgramDto>> {
        self.load_from_store_if_empty();
        let Ok(guard) = self.cache.read() else {
            return HashMap::new();
        };
        channel_ids
            .iter()
            .map(|id| {
                let progs = guard
                    .get(id)
                    .or_else(|| guard.get(&id.to_lowercase()))
                    .or_else(|| guard.get(&id.to_uppercase()))
                    .cloned()
                    .unwrap_or_default();
                (id.clone(), progs)
            })
            .collect()
    }

    pub fn get_programs_for_channel_with_fallback(
        &self,
        channel_ids: &[String],
    ) -> Vec<EpgProgramDto> {
        self.load_from_store_if_empty();
        let Ok(guard) = self.cache.read() else {
            return Vec::new();
        };
        for id in channel_ids {
            if let Some(progs) = guard
                .get(id)
                .or_else(|| guard.get(&id.to_lowercase()))
                .or_else(|| guard.get(&id.to_uppercase()))
            {
                if !progs.is_empty() {
                    return progs.clone();
                }
            }
        }
        Vec::new()
    }

    pub fn get_current_program(&self, channel_id: &str) -> Option<EpgProgramDto> {
        let now = ServerClock::now();
        self.get_programs_for_channel(channel_id)
            .into_iter()
            .find(|p| p.start_time <= now && p.end_time > now)
    }

    pub fn get_next_program(&self, channel_id: &str) -> Option<EpgProgramDto> {
        let now = ServerClock::now();
        self.get_programs_for_channel(channel_id)
            .into_iter()
            .find(|p| p.start_time > now)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_epg_parser_xmltv() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<tv>
  <channel id="rai1.it">
    <display-name>Rai 1</display-name>
  </channel>
  <programme start="20260401120000 +0000" stop="20260401130000 +0000" channel="rai1.it">
    <title>TG1</title>
    <desc>Telegiornale</desc>
    <category>News</category>
    <icon src="http://img/tg1.png" />
    <episode-num system="onscreen">S01E05</episode-num>
  </programme>
</tv>"#;

        let parser = EPGParser::new();
        let result = parser.parse_str(xml);

        assert_eq!(result.channel_mapping.get("rai1.it").map(String::as_str), Some("Rai 1"));
        let progs = result.programs_by_channel.get("rai1.it").unwrap();
        assert_eq!(progs.len(), 1);
        assert_eq!(progs[0].title, "TG1");
        assert_eq!(progs[0].description.as_deref(), Some("Telegiornale"));
        assert_eq!(progs[0].category.as_deref(), Some("News"));
        assert_eq!(progs[0].icon_url.as_deref(), Some("http://img/tg1.png"));
        assert_eq!(progs[0].episode.as_deref(), Some("S01E05"));
        assert!(progs[0].end_time > progs[0].start_time);
    }

    #[test]
    fn test_epg_dedupe_programs_15min() {
        let base = 1_700_000_000_000i64;
        let progs = vec![
            EpgProgramDto {
                channel_id: "sky1".into(),
                title: "Chelsea - Bournemouth".into(),
                description: None,
                start_time: base,
                end_time: base + 7_200_000,
                category: None,
                icon_url: None,
                episode: None,
            },
            EpgProgramDto {
                channel_id: "sky1".into(),
                title: "chelsea - bournemouth ".into(),
                description: None,
                start_time: base + 5 * 60 * 1000, // +5 min (within 15 min)
                end_time: base + 7_500_000,
                category: None,
                icon_url: None,
                episode: None,
            },
            EpgProgramDto {
                channel_id: "sky1".into(),
                title: "Post Partita".into(),
                description: None,
                start_time: base + 7_500_000,
                end_time: base + 9_000_000,
                category: None,
                icon_url: None,
                episode: None,
            },
        ];

        let deduped = EpgRepository::dedupe_programs(progs);
        assert_eq!(deduped.len(), 2);
        assert_eq!(deduped[0].end_time, base + 7_500_000);
        assert_eq!(deduped[1].title, "Post Partita");
    }

    #[test]
    fn test_server_clock_header() {
        ServerClock::reset();
        assert_eq!(ServerClock::offset_millis(), 0);
        ServerClock::update_from_header("Wed, 21 Oct 2015 07:28:00 GMT");
        // Just verify it parsed and shifted offset away from 0
        assert_ne!(ServerClock::offset_millis(), 0);
        ServerClock::reset();
    }
}
