use crate::iptv::name_parser::{ContentNameParser, ContentType, StreamQuality};
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, Cursor};
use std::sync::OnceLock;

const EXTINF_PREFIX: &str = "#EXTINF:";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedChannel {
    pub name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: String,
    pub epg_id: Option<String>,
    pub quality: StreamQuality,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedMovie {
    pub original_name: String,
    pub clean_name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: String,
    pub year: Option<i32>,
    pub quality: StreamQuality,
    pub language: Option<String>,
    pub is_extended: bool,
    pub is_hdr: bool,
    pub playlist_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParsedSeries {
    pub original_name: String,
    pub clean_name: String,
    pub stream_url: String,
    pub logo_url: Option<String>,
    pub category: String,
    pub season: Option<i32>,
    pub episode: Option<i32>,
    pub quality: StreamQuality,
    pub language: Option<String>,
    pub playlist_order: i32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct M3UParseResult {
    pub channels: Vec<ParsedChannel>,
    pub movies: Vec<ParsedMovie>,
    pub series: Vec<ParsedSeries>,
    pub categories: HashMap<String, Vec<String>>,
}

#[derive(Debug, Clone)]
struct ExtInfInfo {
    name: String,
    duration: i32,
    tvg_id: Option<String>,
    tvg_name: Option<String>,
    logo: Option<String>,
    group_title: Option<String>,
    year: Option<i32>,
    tvg_type: Option<String>,
}

/// Streaming line-by-line M3U/M3U8 playlist parser.
#[derive(Debug, Default, Clone)]
pub struct M3UParser {
    name_parser: ContentNameParser,
}

impl M3UParser {
    pub fn new(name_parser: ContentNameParser) -> Self {
        Self { name_parser }
    }

    pub fn parse_content(&self, content: &str, playlist_id: i64) -> M3UParseResult {
        let cursor = Cursor::new(content.as_bytes());
        self.parse_reader(cursor, playlist_id).unwrap_or_default()
    }

    pub fn parse_reader<R: BufRead>(
        &self,
        mut reader: R,
        _playlist_id: i64,
    ) -> std::io::Result<M3UParseResult> {
        let mut channels = Vec::new();
        let mut movies = Vec::new();
        let mut series = Vec::new();
        let mut category_sets: HashMap<String, HashSet<String>> = HashMap::new();

        let mut line = String::new();
        let mut current_info: Option<ExtInfInfo> = None;
        let mut entry_counter: i32 = 0;

        loop {
            line.clear();
            let bytes = reader.read_line(&mut line)?;
            if bytes == 0 {
                break;
            }
            let trimmed = line.trim();
            if trimmed.starts_with(EXTINF_PREFIX) {
                current_info = Some(Self::parse_extinf(trimmed));
            } else if !trimmed.is_empty() && !trimmed.starts_with('#') {
                if let Some(info) = current_info.take() {
                    self.process_entry(
                        info,
                        trimmed.to_string(),
                        &mut channels,
                        &mut movies,
                        &mut series,
                        &mut category_sets,
                        entry_counter,
                    );
                    entry_counter += 1;
                }
            }
        }

        let categories = category_sets
            .into_iter()
            .map(|(k, v)| (k, v.into_iter().collect()))
            .collect();

        Ok(M3UParseResult {
            channels,
            movies,
            series,
            categories,
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn process_entry(
        &self,
        info: ExtInfInfo,
        stream_url: String,
        channels: &mut Vec<ParsedChannel>,
        movies: &mut Vec<ParsedMovie>,
        series: &mut Vec<ParsedSeries>,
        category_sets: &mut HashMap<String, HashSet<String>>,
        playlist_order: i32,
    ) {
        let parsed = self.name_parser.parse(
            &info.name,
            info.group_title.as_deref(),
            info.tvg_type.as_deref(),
            info.duration,
            false,
        );

        match parsed.content_type {
            ContentType::LIVE_TV => {
                let category = self
                    .name_parser
                    .normalize_category(info.group_title.as_deref());
                channels.push(ParsedChannel {
                    name: info.name,
                    stream_url,
                    logo_url: info.logo,
                    category: category.clone(),
                    epg_id: info.tvg_id,
                    quality: parsed.quality,
                });
                category_sets
                    .entry("channels".to_string())
                    .or_default()
                    .insert(category);
            }
            ContentType::SERIES => {
                let category = self
                    .name_parser
                    .normalize_series_category(info.group_title.as_deref());
                series.push(ParsedSeries {
                    original_name: info.name,
                    clean_name: parsed.clean_title,
                    stream_url,
                    logo_url: info.logo,
                    category: category.clone(),
                    season: parsed.season,
                    episode: parsed.episode,
                    quality: parsed.quality,
                    language: parsed.language,
                    playlist_order,
                });
                category_sets
                    .entry("series".to_string())
                    .or_default()
                    .insert(category);
            }
            ContentType::MOVIE => {
                let category = self
                    .name_parser
                    .normalize_movie_category(info.group_title.as_deref());
                movies.push(ParsedMovie {
                    original_name: info.name,
                    clean_name: parsed.clean_title,
                    stream_url,
                    logo_url: info.logo,
                    category: category.clone(),
                    year: info.year.or(parsed.year),
                    quality: parsed.quality,
                    language: parsed.language,
                    is_extended: parsed.is_extended,
                    is_hdr: parsed.is_hdr,
                    playlist_order,
                });
                category_sets
                    .entry("movies".to_string())
                    .or_default()
                    .insert(category);
            }
            ContentType::UNKNOWN => {
                if info.duration <= 0 {
                    let category = self
                        .name_parser
                        .normalize_category(info.group_title.as_deref());
                    channels.push(ParsedChannel {
                        name: info.name,
                        stream_url,
                        logo_url: info.logo,
                        category: category.clone(),
                        epg_id: info.tvg_id,
                        quality: parsed.quality,
                    });
                    category_sets
                        .entry("channels".to_string())
                        .or_default()
                        .insert(category);
                } else {
                    let category = self
                        .name_parser
                        .normalize_movie_category(info.group_title.as_deref());
                    movies.push(ParsedMovie {
                        original_name: info.name,
                        clean_name: parsed.clean_title,
                        stream_url,
                        logo_url: info.logo,
                        category: category.clone(),
                        year: info.year.or(parsed.year),
                        quality: parsed.quality,
                        language: parsed.language,
                        is_extended: parsed.is_extended,
                        is_hdr: parsed.is_hdr,
                        playlist_order,
                    });
                    category_sets
                        .entry("movies".to_string())
                        .or_default()
                        .insert(category);
                }
            }
        }
    }

    fn parse_extinf(line: &str) -> ExtInfInfo {
        static DURATION_RE: OnceLock<Regex> = OnceLock::new();
        static YEAR_FOUR_RE: OnceLock<Regex> = OnceLock::new();

        let (attributes_part, mut name) = match line.rfind(',') {
            Some(idx) => (
                &line[EXTINF_PREFIX.len()..idx],
                line[idx + 1..].trim().to_string(),
            ),
            None => (&line[EXTINF_PREFIX.len()..], String::new()),
        };

        let duration = DURATION_RE
            .get_or_init(|| Regex::new(r"^(-?\d+)").unwrap())
            .find(attributes_part.trim())
            .and_then(|m| m.as_str().parse::<i32>().ok())
            .unwrap_or(-1);

        let tvg_id = Self::extract_attribute(attributes_part, "tvg-id");
        let tvg_name = Self::extract_attribute(attributes_part, "tvg-name");
        let logo = Self::extract_attribute(attributes_part, "tvg-logo");
        let group_title = Self::extract_attribute(attributes_part, "group-title");
        let tvg_type = Self::extract_attribute(attributes_part, "tvg-type");

        let year_str = Self::extract_attribute(attributes_part, "year")
            .or_else(|| Self::extract_attribute(attributes_part, "production_year"))
            .or_else(|| Self::extract_attribute(attributes_part, "release_date"))
            .or_else(|| Self::extract_attribute(attributes_part, "tvg-shift"));

        let year = year_str.as_deref().and_then(|s| {
            s.parse::<i32>().ok().or_else(|| {
                YEAR_FOUR_RE
                    .get_or_init(|| Regex::new(r"(\d{4})").unwrap())
                    .find(s)
                    .and_then(|m| m.as_str().parse::<i32>().ok())
            })
        });

        if name.is_empty() {
            if let Some(ref tn) = tvg_name {
                name = tn.clone();
            }
        }

        ExtInfInfo {
            name,
            duration,
            tvg_id,
            tvg_name,
            logo,
            group_title,
            year,
            tvg_type,
        }
    }

    fn extract_attribute(text: &str, attr_name: &str) -> Option<String> {
        for quote in ['"', '\''] {
            let needle = format!("{}={}", attr_name, quote);
            if let Some(start_idx) = text.find(&needle) {
                let val_start = start_idx + needle.len();
                if let Some(rel_end) = text[val_start..].find(quote) {
                    let val = &text[val_start..val_start + rel_end];
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                    return None;
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_m3u_parser_streaming_entries() {
        let playlist = "\
#EXTM3U
#EXTINF:-1 tvg-id=\"rai1.it\" tvg-logo=\"http://img/rai1.png\" group-title=\"Live TV\",Rai 1 HD
http://stream.example.com/live/rai1.ts
#EXTINF:7200 tvg-logo=\"http://img/inception.png\" group-title=\"Film Azione\" year=\"2010\",Inception (2010) 1080p ITA
http://stream.example.com/movie/inception.mp4
#EXTINF:2700 tvg-logo=\"http://img/bb.png\" group-title=\"Serie TV\",Breaking Bad S01E02 720p
http://stream.example.com/series/bb_s01e02.mkv
";
        let parser = M3UParser::new(ContentNameParser::new());
        let res = parser.parse_content(playlist, 1);

        assert_eq!(res.channels.len(), 1);
        assert_eq!(res.channels[0].name, "Rai 1 HD");
        assert_eq!(res.channels[0].epg_id.as_deref(), Some("rai1.it"));
        assert_eq!(res.channels[0].quality, StreamQuality::HD);

        assert_eq!(res.movies.len(), 1);
        assert_eq!(res.movies[0].clean_name, "Inception");
        assert_eq!(res.movies[0].year, Some(2010));
        assert_eq!(res.movies[0].category, "Azione");
        assert_eq!(res.movies[0].quality, StreamQuality::FHD);

        assert_eq!(res.series.len(), 1);
        assert_eq!(res.series[0].clean_name, "Breaking Bad");
        assert_eq!(res.series[0].season, Some(1));
        assert_eq!(res.series[0].episode, Some(2));
    }
}
