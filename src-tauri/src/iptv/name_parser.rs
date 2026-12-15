use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

/// Stream video quality tier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
pub enum StreamQuality {
    #[default]
    UNKNOWN,
    AUTO,
    SD,
    HD,
    FHD,
    UHD,
    UHD_4K,
}

impl StreamQuality {
    pub fn as_str(&self) -> &'static str {
        match self {
            StreamQuality::UNKNOWN => "UNKNOWN",
            StreamQuality::AUTO => "AUTO",
            StreamQuality::SD => "SD",
            StreamQuality::HD => "HD",
            StreamQuality::FHD => "FHD",
            StreamQuality::UHD => "UHD",
            StreamQuality::UHD_4K => "UHD_4K",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_uppercase().as_str() {
            "AUTO" => StreamQuality::AUTO,
            "SD" => StreamQuality::SD,
            "HD" => StreamQuality::HD,
            "FHD" => StreamQuality::FHD,
            "UHD" => StreamQuality::UHD,
            "UHD_4K" | "4K" => StreamQuality::UHD_4K,
            _ => StreamQuality::UNKNOWN,
        }
    }

    pub fn rank(&self) -> i32 {
        match self {
            StreamQuality::UNKNOWN => 0,
            StreamQuality::AUTO => 1,
            StreamQuality::SD => 2,
            StreamQuality::HD => 3,
            StreamQuality::FHD => 4,
            StreamQuality::UHD => 5,
            StreamQuality::UHD_4K => 6,
        }
    }
}

/// Fast, dependency-free Latin accent folding + lowercasing.
pub fn fold_accents_lowercase(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        let mapped = match ch {
            'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' | 'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'Ā' | 'ā' | 'Ă' | 'ă' | 'Ą' | 'ą' => 'a',
            'Ç' | 'ç' | 'Ć' | 'ć' | 'Č' | 'č' => 'c',
            'Ð' | 'Ď' | 'ď' | 'Đ' | 'đ' => 'd',
            'È' | 'É' | 'Ê' | 'Ë' | 'è' | 'é' | 'ê' | 'ë' | 'Ē' | 'ē' | 'Ĕ' | 'ĕ' | 'Ė' | 'ė' | 'Ę' | 'ę' | 'Ě' | 'ě' => 'e',
            'Ğ' | 'ğ' | 'Ģ' | 'ģ' => 'g',
            'Ì' | 'Í' | 'Î' | 'Ï' | 'ì' | 'í' | 'î' | 'ï' | 'Ĩ' | 'ĩ' | 'Ī' | 'ī' | 'Į' | 'į' | 'İ' | 'ı' => 'i',
            'Ł' | 'ł' => 'l',
            'Ñ' | 'ñ' | 'Ń' | 'ń' | 'Ň' | 'ň' => 'n',
            'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' | 'Ø' | 'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'Ō' | 'ō' | 'Ő' | 'ő' => 'o',
            'Ŕ' | 'ŕ' | 'Ř' | 'ř' => 'r',
            'Ś' | 'ś' | 'Ş' | 'ş' | 'Š' | 'š' => 's',
            'Ţ' | 'ţ' | 'Ť' | 'ť' => 't',
            'Ù' | 'Ú' | 'Û' | 'Ü' | 'ù' | 'ú' | 'û' | 'ü' | 'Ũ' | 'ũ' | 'Ū' | 'ū' | 'Ů' | 'ů' | 'Ű' | 'ű' => 'u',
            'Ý' | 'ý' | 'ÿ' | 'Ÿ' => 'y',
            'Ź' | 'ź' | 'Ż' | 'ż' | 'Ž' | 'ž' => 'z',
            // Combining diacritics (if input is already NFD)
            '\u{0300}'..='\u{036F}' => continue,
            _ => {
                for lc in ch.to_lowercase() {
                    out.push(lc);
                }
                continue;
            }
        };
        out.push(mapped);
    }
    out
}

/// Canonical key utilities for movie unification.
pub struct ContentKey;

impl ContentKey {
    /// Removes trailing provider duplicate markers like `"Iron Man 2 (4)"` -> `"Iron Man 2"`.
    pub fn strip_duplicate_marker(raw: &str) -> String {
        static RE: OnceLock<Regex> = OnceLock::new();
        let re = RE.get_or_init(|| Regex::new(r"(?:\s*\(\d{1,2}\))+\s*$").unwrap());
        re.replace(raw, "").trim().to_string()
    }

    /// Normalizes a title for comparison (lowercase, no accents/punctuation, collapsed spaces).
    pub fn normalize_title(raw: &str) -> String {
        let folded = fold_accents_lowercase(raw);
        let mut out = String::with_capacity(folded.len());
        let mut prev_space = true;
        for ch in folded.chars() {
            if ch.is_alphanumeric() {
                out.push(ch);
                prev_space = false;
            } else if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        }
        out.trim().to_string()
    }

    pub fn group_key(title: &str, year: Option<i32>) -> String {
        Self::group_key_normalized(&Self::normalize_title(title), year)
    }

    pub fn group_key_normalized(normalized_title: &str, year: Option<i32>) -> String {
        match year {
            Some(y) => format!("{}|{}", normalized_title, y),
            None => format!("{}|", normalized_title),
        }
    }

    /// Groups items conservatively by normalized title and year:
    /// - same title, at most 1 distinct known year -> single group (yearless items join it)
    /// - same title, multiple distinct years -> separate groups per year (yearless kept separate)
    pub fn group_by_title_and_year<T, FTitle, FYear>(
        items: Vec<T>,
        title_of: FTitle,
        year_of: FYear,
    ) -> Vec<Vec<T>>
    where
        FTitle: Fn(&T) -> String,
        FYear: Fn(&T) -> Option<i32>,
    {
        Self::group_by_title_and_year_with_keys(items, title_of, year_of)
            .into_iter()
            .map(|(_, group)| group)
            .collect()
    }

    pub fn group_by_title_and_year_with_keys<T, FTitle, FYear>(
        items: Vec<T>,
        title_of: FTitle,
        year_of: FYear,
    ) -> Vec<(String, Vec<T>)>
    where
        FTitle: Fn(&T) -> String,
        FYear: Fn(&T) -> Option<i32>,
    {
        let mut by_title: HashMap<String, Vec<T>> = HashMap::new();
        let mut title_order: Vec<String> = Vec::new();

        for item in items {
            let norm = Self::normalize_title(&title_of(&item));
            if !by_title.contains_key(&norm) {
                title_order.push(norm.clone());
            }
            by_title.entry(norm).or_default().push(item);
        }

        let mut result = Vec::with_capacity(title_order.len());
        for title in title_order {
            let Some(same_title) = by_title.remove(&title) else {
                continue;
            };
            let mut distinct_years: HashSet<i32> = HashSet::new();
            for item in &same_title {
                if let Some(y) = year_of(item) {
                    distinct_years.insert(y);
                }
            }
            if distinct_years.len() <= 1 {
                result.push((title, same_title));
            } else {
                let mut by_year: HashMap<i32, Vec<T>> = HashMap::new();
                let mut year_order: Vec<i32> = Vec::new();
                for item in same_title {
                    let y = year_of(&item).unwrap_or(-1);
                    if !by_year.contains_key(&y) {
                        year_order.push(y);
                    }
                    by_year.entry(y).or_default().push(item);
                }
                for y in year_order {
                    if let Some(group) = by_year.remove(&y) {
                        result.push((title.clone(), group));
                    }
                }
            }
        }
        result
    }
}

/// Alias table for Serie A teams, used to match playlist channel names against match teams.
pub struct SerieATeamAliases;

impl SerieATeamAliases {
    fn tla_aliases(tla: &str) -> &'static [&'static str] {
        match tla {
            "ATA" => &["atalanta"],
            "BOL" => &["bologna"],
            "CAG" => &["cagliari"],
            "COM" => &["como"],
            "CRE" => &["cremonese"],
            "FIO" => &["fiorentina"],
            "FRO" => &["frosinone"],
            "GEN" => &["genoa"],
            "MON" => &["monza"],
            "VEN" => &["venezia"],
            "USL" => &["lecce"],
            "VER" => &["hellas verona", "hellas", "verona"],
            "INT" => &["inter", "internazionale", "internazionale milano"],
            "JUV" => &["juventus", "juve"],
            "LAZ" => &["lazio"],
            "LEC" => &["lecce"],
            "MIL" => &["milan", "ac milan"],
            "NAP" => &["napoli"],
            "PAR" => &["parma"],
            "PIS" => &["pisa"],
            "ROM" => &["as roma", "roma"],
            "SAS" => &["sassuolo"],
            "TOR" => &["torino", "toro"],
            "UDI" => &["udinese"],
            _ => &[],
        }
    }

    pub fn aliases_for_match(
        home_tla: Option<&str>,
        home_short_name: &str,
        away_tla: Option<&str>,
        away_short_name: &str,
    ) -> Vec<String> {
        let mut out = Self::team_aliases(home_tla, home_short_name);
        out.extend(Self::team_aliases(away_tla, away_short_name));
        out
    }

    pub fn team_aliases(tla: Option<&str>, short_name: &str) -> Vec<String> {
        let key = tla.map(|s| s.trim().to_ascii_uppercase());
        let mut aliases: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();

        if let Some(ref k) = key {
            for &a in Self::tla_aliases(k.as_str()) {
                if seen.insert(a.to_string()) {
                    aliases.push(a.to_string());
                }
            }
        }
        let norm_short = Self::normalize(short_name);
        if !norm_short.trim().is_empty() && seen.insert(norm_short.clone()) {
            aliases.push(norm_short);
        }
        if let Some(k) = key {
            if k.len() == 3 && k.chars().all(|c| c.is_ascii_uppercase()) && seen.insert(k.clone()) {
                aliases.push(k);
            }
        }
        aliases
    }

    pub fn normalize(text: &str) -> String {
        fold_accents_lowercase(text)
    }

    pub fn channel_matches_team(channel_name: &str, aliases: &[String]) -> bool {
        if channel_name.trim().is_empty() {
            return false;
        }
        let norm = Self::normalize(channel_name);
        Self::matches_aliases(&norm, channel_name, aliases)
    }

    pub fn channel_matches_teams(
        channel_name: &str,
        aliases_a: &[String],
        aliases_b: &[String],
    ) -> (bool, bool) {
        if channel_name.trim().is_empty() {
            return (false, false);
        }
        let norm = Self::normalize(channel_name);
        (
            Self::matches_aliases(&norm, channel_name, aliases_a),
            Self::matches_aliases(&norm, channel_name, aliases_b),
        )
    }

    fn matches_aliases(norm_name: &str, raw_name: &str, aliases: &[String]) -> bool {
        aliases.iter().any(|alias| {
            if alias.trim().is_empty() {
                false
            } else if alias.chars().all(|c| c.is_ascii_uppercase()) {
                Self::contains_whole_word(raw_name, alias, true)
            } else {
                Self::contains_whole_word(norm_name, alias, false)
            }
        })
    }

    fn contains_whole_word(haystack: &str, needle: &str, case_sensitive_alnum: bool) -> bool {
        if needle.is_empty() {
            return false;
        }
        let mut start = 0;
        while let Some(rel) = haystack[start..].find(needle) {
            let idx = start + rel;
            let end = idx + needle.len();
            let before_ok = haystack[..idx]
                .chars()
                .next_back()
                .map(|c| {
                    if case_sensitive_alnum {
                        !c.is_ascii_alphanumeric()
                    } else {
                        !(c.is_ascii_lowercase() || c.is_ascii_digit())
                    }
                })
                .unwrap_or(true);
            let after_ok = haystack[end..]
                .chars()
                .next()
                .map(|c| {
                    if case_sensitive_alnum {
                        !c.is_ascii_alphanumeric()
                    } else {
                        !(c.is_ascii_lowercase() || c.is_ascii_digit())
                    }
                })
                .unwrap_or(true);
            if before_ok && after_ok {
                return true;
            }
            start = idx + needle.len().max(1);
        }
        false
    }
}

/// Filters adult/XXX and non-Italian foreign content from search results.
pub struct FilterBlockedContent;

impl FilterBlockedContent {
    pub fn is_blocked(name: &str, category: Option<&str>) -> bool {
        let name_original = name.trim();
        let cat_original = category.unwrap_or("").trim();
        let name_lower = name_original.to_lowercase();
        let cat_lower = cat_original.to_lowercase();

        // 1. Adult / XXX keywords
        const ADULT_KEYWORDS: &[&str] = &["xxx", "18+", "adult", "porno", "erotic", "porn"];
        if ADULT_KEYWORDS
            .iter()
            .any(|kw| name_lower.contains(kw) || cat_lower.contains(kw))
        {
            return true;
        }

        // 2. Country code prefixes
        const BLOCKED_COUNTRY_CODES: &[&str] = &[
            "de", "uk", "fr", "al", "es", "pt", "tr", "ro", "nl", "pl", "gr", "ar", "ru", "bg",
            "hr", "rs", "cz", "sk", "hu", "se", "no", "dk", "fi", "be", "ch", "at", "us", "ca",
            "br", "mx", "in", "pk", "bd", "ph", "th", "vn", "id", "my", "kr", "jp", "cn", "tw",
            "hk", "il", "eg", "ma", "dz", "tn", "sa", "ae", "qa", "kw", "ir", "iq", "af", "ex-yu",
            "ex yu",
        ];
        const AMBIGUOUS_CODES: &[&str] = &[
            "il", "in", "al", "se", "no", "ma", "es", "at", "be", "ca", "id", "my", "ir", "ar",
            "gr", "pl", "ro", "hr", "rs", "sk", "hu", "fi", "af", "eg", "ae", "qa", "kw", "tn",
            "dz", "sa",
        ];

        for &code in BLOCKED_COUNTRY_CODES {
            if AMBIGUOUS_CODES.contains(&code) {
                let up = code.to_ascii_uppercase();
                let prefixes = [
                    format!("{}-", up),
                    format!("{}:", up),
                    format!("{}|", up),
                    format!("{}_", up),
                    format!("({})", up),
                    format!("[{}]", up),
                ];
                if prefixes
                    .iter()
                    .any(|p| name_original.starts_with(p) || cat_original.starts_with(p))
                {
                    return true;
                }
                continue;
            }

            let prefixes = [
                format!("{} ", code),
                format!("{}-", code),
                format!("{}:", code),
                format!("{}|", code),
                format!("({})", code),
                format!("[{}]", code),
            ];
            if prefixes
                .iter()
                .any(|p| name_lower.starts_with(p) || cat_lower.starts_with(p))
            {
                return true;
            }
        }

        // 3. Language/country keywords
        const BLOCKED_LANG_KEYWORDS: &[&str] = &[
            "deutsch",
            "german",
            "germany",
            "germania",
            "french",
            "france",
            "francia",
            "spanish",
            "spain",
            "españa",
            "portuguese",
            "portugal",
            "turkish",
            "turkey",
            "turchia",
            "albanian",
            "albania",
            "arabic",
            "arab",
            "polish",
            "poland",
            "polonia",
            "romanian",
            "romania",
            "russian",
            "russia",
            "greek",
            "greece",
            "grecia",
            "bulgarian",
            "bulgaria",
            "croatian",
            "croatia",
            "croazia",
            "serbian",
            "serbia",
            "hungarian",
            "hungary",
            "dutch",
            "netherlands",
            "olanda",
            "swedish",
            "sweden",
            "svezia",
            "norwegian",
            "norway",
            "norvegia",
            "danish",
            "denmark",
            "danimarca",
            "finnish",
            "finland",
            "finlandia",
            "english",
            "england",
            "inghilterra",
            "british",
            "uk channel",
            "gb",
            "gb-",
        ];
        if BLOCKED_LANG_KEYWORDS
            .iter()
            .any(|kw| name_lower.contains(kw) || cat_lower.contains(kw))
        {
            return true;
        }

        // 4. UPPERCASE country code patterns
        const UPPER_CODES: &[&str] = &[
            "UK|", "UK ", "UK-", "UK:", "DE|", "DE ", "DE-", "DE:", "FR|", "FR ", "FR-", "FR:",
        ];
        let name_upper = name_original.to_uppercase();
        let cat_upper = cat_original.to_uppercase();
        if UPPER_CODES.iter().any(|code| {
            let mid = format!("| {}", code);
            name_upper.starts_with(code)
                || cat_upper.starts_with(code)
                || name_upper.contains(&mid)
                || cat_upper.contains(&mid)
        }) {
            return true;
        }

        // 5. "| XX" or "| XX |" for non-ambiguous codes
        static PIPE_RE: OnceLock<Regex> = OnceLock::new();
        let pipe_re = PIPE_RE.get_or_init(|| {
            let non_ambig: Vec<&str> = BLOCKED_COUNTRY_CODES
                .iter()
                .copied()
                .filter(|c| !AMBIGUOUS_CODES.contains(c))
                .collect();
            let joined = non_ambig
                .iter()
                .map(|c| regex::escape(c))
                .collect::<Vec<_>>()
                .join("|");
            Regex::new(&format!(r"\|\s*(?:{})\s*(?:\||$)", joined)).unwrap()
        });
        if pipe_re.is_match(&name_lower) || pipe_re.is_match(&cat_lower) {
            return true;
        }

        false
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ContentType {
    MOVIE,
    SERIES,
    LIVE_TV,
    UNKNOWN,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ParsedContent {
    pub clean_title: String,
    pub original_name: String,
    pub year: Option<i32>,
    pub season: Option<i32>,
    pub episode: Option<i32>,
    pub quality: StreamQuality,
    pub language: Option<String>,
    pub is_extended: bool,
    pub is_hdr: bool,
    pub is_4k: bool,
    pub is_live: bool,
    pub content_type: ContentType,
}

const QUALITY_PATTERNS: &[(StreamQuality, &[&str])] = &[
    (StreamQuality::UHD, &["4k", "uhd", "2160p", "2160", "8k"]),
    (
        StreamQuality::FHD,
        &["1080p", "1080", "fhd", "fullhd", "full hd"],
    ),
    (StreamQuality::HD, &["720p", "720", "hd", "hdtv"]),
    (StreamQuality::SD, &["sd", "480p", "480", "360p", "dvdrip"]),
];

const LANGUAGE_PATTERNS: &[(&str, &[&str])] = &[
    ("ITA", &["ita", "italian", "italiano"]),
    ("ENG", &["eng", "english"]),
    ("GER", &["ger", "german", "deutsch", "germania"]),
    ("FRA", &["fra", "french", "francese"]),
    ("SPA", &["spa", "spanish", "spagnolo"]),
    ("SUB", &["sub", "subbed", "sottotitoli"]),
];

const EXTENDED_PATTERNS: &[&str] = &[
    "extended",
    "director",
    "uncut",
    "unrated",
    "versione integrale",
    "vers. integrale",
    "integrale",
    "edizione speciale",
    "special edition",
];

const HDR_PATTERNS: &[&str] = &["hdr", "hdr10", "dolby vision", "dv"];

const FORMAT_TAGS: &[&str] = &["3d", "sbs", "hsbs", "half-sbs", "half sbs", "hou"];

const CODEC_TAGS: &[&str] = &[
    "HEVC",
    "H264",
    "H265",
    "H.264",
    "H.265",
    "x264",
    "x265",
    "AAC",
    "AC3",
    "DTS",
    "ATMOS",
    "WEB-DL",
    "WEBDL",
    "WEBRIP",
    "BLURAY",
    "BLU-RAY",
    "BDRIP",
    "BRRIP",
    "DVDRIP",
    "CAM",
    "TS",
    "TC",
    "BDMUX",
    "REMUX",
    "MUX",
    "WEB",
    "HDTS",
    "HQ",
    "VIP",
    "MULTI",
    "DUAL",
    "DUAL AUDIO",
    "10BIT",
    "8BIT",
    "SDR",
    "HDR10+",
    "HDR10",
    "DOLBY VISION",
    "EAC3",
    "DD5.1",
];

const LIVE_TV_CATEGORIES: &[&str] = &[
    "live",
    "diretta",
    "canali",
    "channels",
    "tv",
    "sport live",
    "rai",
    "mediaset",
    "sky",
    "dazn",
    "news",
    "eventi",
];

const MOVIE_CATEGORIES: &[&str] = &["film", "movie", "cinema", "vod", "pellicol"];

const SERIES_CATEGORIES: &[&str] = &["serie", "programmi", "show", "series", "tv show", "episod"];

const KNOWN_CHANNEL_ACRONYMS: &[&str] = &[
    "RAI", "SKY", "MTV", "BBC", "CNN", "HBO", "TNT", "TBS", "AMC", "FOX", "NBC", "CBS", "ABC",
    "ESPN", "NFL", "NBA", "NHL", "MLB", "UFC", "TV8", "LA7", "TV2", "TV3", "RTL", "TF1", "M6",
    "ARD", "ZDF",
];

/// Intelligent content name parser: extracts clean title, year, quality, language, season/episode.
#[derive(Debug, Default, Clone)]
pub struct ContentNameParser;

impl ContentNameParser {
    pub fn new() -> Self {
        Self
    }

    fn parenthesized_year_re() -> &'static Regex {
        static RE: OnceLock<Regex> = OnceLock::new();
        RE.get_or_init(|| Regex::new(r"[\(\[](19|20)\d{2}[\)\]]").unwrap())
    }

    fn parenthesized_year_only_re() -> &'static Regex {
        static RE: OnceLock<Regex> = OnceLock::new();
        RE.get_or_init(|| Regex::new(r"\(\d{4}\)").unwrap())
    }

    fn season_episode_res() -> &'static [Regex] {
        static RES: OnceLock<Vec<Regex>> = OnceLock::new();
        RES.get_or_init(|| {
            vec![
                Regex::new(r"[Ss](\d{1,2})[Ee](\d{1,2})").unwrap(),
                Regex::new(r"[Ss](\d{1,2})\s*-?\s*[Ee][Pp]?\.?\s*(\d{1,2})").unwrap(),
                Regex::new(r"[Ss]tagione\s*(\d{1,2})\s*[Ee]pisodio\s*(\d{1,2})").unwrap(),
                Regex::new(r"(\d{1,2})x(\d{1,2})").unwrap(),
            ]
        })
    }

    fn quality_regexes() -> &'static Vec<(StreamQuality, Vec<Regex>)> {
        static RES: OnceLock<Vec<(StreamQuality, Vec<Regex>)>> = OnceLock::new();
        RES.get_or_init(|| {
            QUALITY_PATTERNS
                .iter()
                .map(|(q, pats)| {
                    let list = pats
                        .iter()
                        .map(|p| Regex::new(&format!(r"(?i)\b{}\b", regex::escape(p))).unwrap())
                        .collect();
                    (*q, list)
                })
                .collect()
        })
    }

    fn language_regexes() -> &'static Vec<(&'static str, Vec<Regex>)> {
        static RES: OnceLock<Vec<(&'static str, Vec<Regex>)>> = OnceLock::new();
        RES.get_or_init(|| {
            LANGUAGE_PATTERNS
                .iter()
                .map(|(lang, pats)| {
                    let list = pats
                        .iter()
                        .map(|p| Regex::new(&format!(r"(?i)\b{}\b", regex::escape(p))).unwrap())
                        .collect();
                    (*lang, list)
                })
                .collect()
        })
    }

    fn tag_strip_re() -> &'static Regex {
        static RE: OnceLock<Regex> = OnceLock::new();
        RE.get_or_init(|| {
            let mut all: Vec<String> = Vec::new();
            for (_, pats) in QUALITY_PATTERNS {
                all.extend(pats.iter().map(|s| regex::escape(s)));
            }
            for (_, pats) in LANGUAGE_PATTERNS {
                all.extend(pats.iter().map(|s| regex::escape(s)));
            }
            all.extend(EXTENDED_PATTERNS.iter().map(|s| regex::escape(s)));
            all.extend(HDR_PATTERNS.iter().map(|s| regex::escape(s)));
            all.extend(CODEC_TAGS.iter().map(|s| regex::escape(s)));
            all.extend(FORMAT_TAGS.iter().map(|s| regex::escape(s)));
            Regex::new(&format!(r"(?i)\b(?:{})\b", all.join("|"))).unwrap()
        })
    }

    fn trailing_bare_year_re() -> &'static Regex {
        static RE: OnceLock<Regex> = OnceLock::new();
        RE.get_or_init(|| Regex::new(r"\s+(19\d{2}|20[0-2]\d)\s*$").unwrap())
    }

    pub fn parse(
        &self,
        name: &str,
        category: Option<&str>,
        tvg_type: Option<&str>,
        duration: i32,
        skip_title: bool,
    ) -> ParsedContent {
        let original_name = name.trim().to_string();
        let mut working_name = original_name.clone();

        let content_type = self.detect_content_type(category, &original_name, tvg_type, duration);

        let year = self.extract_release_year(&working_name);
        working_name = Self::parenthesized_year_re()
            .replace_all(&working_name, " ")
            .into_owned();

        let mut season = None;
        let mut episode = None;
        if content_type == ContentType::SERIES || content_type == ContentType::UNKNOWN {
            let (s, e) = self.extract_season_episode(&working_name);
            season = s;
            episode = e;
            for pattern in Self::season_episode_res() {
                working_name = pattern.replace_all(&working_name, "").into_owned();
            }
        }

        let quality = self.detect_quality(&working_name);
        let is_4k = quality == StreamQuality::UHD;
        let language = self.extract_language(&working_name);

        let working_lower = working_name.to_lowercase();
        let is_hdr = HDR_PATTERNS.iter().any(|p| working_lower.contains(p));
        let is_extended = EXTENDED_PATTERNS.iter().any(|p| working_lower.contains(p));

        let mut clean_title = if skip_title {
            String::new()
        } else {
            self.clean_title(&working_name)
        };

        if clean_title.trim().is_empty() {
            if let Some(y) = year {
                clean_title = y.to_string();
            }
        }

        let final_type = if season.is_some() || episode.is_some() {
            ContentType::SERIES
        } else {
            content_type
        };
        let is_live = final_type == ContentType::LIVE_TV;

        ParsedContent {
            clean_title,
            original_name,
            year,
            season,
            episode,
            quality,
            language,
            is_extended,
            is_hdr,
            is_4k,
            is_live,
            content_type: final_type,
        }
    }

    pub fn detect_content_type(
        &self,
        category: Option<&str>,
        name: &str,
        tvg_type: Option<&str>,
        duration: i32,
    ) -> ContentType {
        if let Some(t) = tvg_type {
            match t.to_lowercase().as_str() {
                "live" => return ContentType::LIVE_TV,
                "movie" | "vod" | "film" => return ContentType::MOVIE,
                "series" | "tvshow" | "episode" => return ContentType::SERIES,
                _ => {}
            }
        }

        let category_lower = category.unwrap_or("").to_lowercase();
        if SERIES_CATEGORIES.iter().any(|c| category_lower.contains(c)) {
            return ContentType::SERIES;
        }
        if MOVIE_CATEGORIES.iter().any(|c| category_lower.contains(c)) {
            return ContentType::MOVIE;
        }
        if LIVE_TV_CATEGORIES.iter().any(|c| category_lower.contains(c)) {
            return ContentType::LIVE_TV;
        }

        let name_lower = name.to_lowercase();
        if Self::season_episode_res()
            .iter()
            .any(|re| re.is_match(&name_lower))
        {
            return ContentType::SERIES;
        }

        if Self::parenthesized_year_only_re().is_match(name) {
            return ContentType::MOVIE;
        }

        if duration <= 0 {
            return ContentType::LIVE_TV;
        }

        ContentType::UNKNOWN
    }

    pub fn detect_quality(&self, name: &str) -> StreamQuality {
        for (quality, regexes) in Self::quality_regexes() {
            if regexes.iter().any(|re| re.is_match(name)) {
                return *quality;
            }
        }
        StreamQuality::UNKNOWN
    }

    pub fn detect_resolution(&self, name: &str) -> Option<&'static str> {
        static UHD_RE: OnceLock<Regex> = OnceLock::new();
        static FHD_RE: OnceLock<Regex> = OnceLock::new();
        static HD_RE: OnceLock<Regex> = OnceLock::new();
        static SD_RE: OnceLock<Regex> = OnceLock::new();

        let lower = name.to_lowercase();
        if UHD_RE
            .get_or_init(|| Regex::new(r"\b(2160p|2160|4k|uhd|8k)\b").unwrap())
            .is_match(&lower)
        {
            Some("2160p")
        } else if FHD_RE
            .get_or_init(|| Regex::new(r"\b(1080p|1080|fhd|full ?hd)\b").unwrap())
            .is_match(&lower)
        {
            Some("1080p")
        } else if HD_RE
            .get_or_init(|| Regex::new(r"\b(720p|720|hdtv)\b").unwrap())
            .is_match(&lower)
        {
            Some("720p")
        } else if SD_RE
            .get_or_init(|| Regex::new(r"\b(480p|480|360p|dvdrip)\b").unwrap())
            .is_match(&lower)
        {
            Some("480p")
        } else {
            None
        }
    }

    pub fn quality_rank(&self, quality: StreamQuality) -> i32 {
        quality.rank()
    }

    pub fn extract_release_year(&self, name: &str) -> Option<i32> {
        let m = Self::parenthesized_year_re().find(name)?;
        let digits: String = m.as_str().chars().filter(|c| c.is_ascii_digit()).collect();
        let y = digits.parse::<i32>().ok()?;
        (1900..=2030).contains(&y).then_some(y)
    }

    pub fn extract_bare_year(&self, raw_name: &str) -> Option<i32> {
        let stripped = Self::tag_strip_re().replace_all(raw_name, " ");
        let trimmed = stripped.trim();
        let caps = Self::trailing_bare_year_re().captures(trimmed)?;
        caps.get(1)?.as_str().parse::<i32>().ok()
    }

    fn extract_season_episode(&self, name: &str) -> (Option<i32>, Option<i32>) {
        for re in Self::season_episode_res() {
            if let Some(caps) = re.captures(name) {
                let s = caps.get(1).and_then(|m| m.as_str().parse::<i32>().ok());
                let e = caps.get(2).and_then(|m| m.as_str().parse::<i32>().ok());
                return (s, e);
            }
        }
        (None, None)
    }

    fn extract_language(&self, name: &str) -> Option<String> {
        for (lang, regexes) in Self::language_regexes() {
            if regexes.iter().any(|re| re.is_match(name)) {
                return Some((*lang).to_string());
            }
        }
        None
    }

    pub fn clean_title(&self, name: &str) -> String {
        static LEAD_JUNK: OnceLock<Regex> = OnceLock::new();
        static TRAIL_JUNK: OnceLock<Regex> = OnceLock::new();
        static BRACKETS: OnceLock<Regex> = OnceLock::new();
        static YEAR_PARENS: OnceLock<Regex> = OnceLock::new();
        static PARENS_TAGS: OnceLock<Regex> = OnceLock::new();
        static LEAD_SEP: OnceLock<Regex> = OnceLock::new();
        static TRAIL_SEP: OnceLock<Regex> = OnceLock::new();
        static HASHTAG: OnceLock<Regex> = OnceLock::new();
        static WHITESPACE: OnceLock<Regex> = OnceLock::new();

        let mut result = name.to_string();
        result = LEAD_JUNK
            .get_or_init(|| Regex::new(r"^[\-\#\*\|\[\]:\s]+").unwrap())
            .replace_all(&result, "")
            .into_owned();
        result = TRAIL_JUNK
            .get_or_init(|| Regex::new(r"[\-\#\*\|\[\]:\s]+$").unwrap())
            .replace_all(&result, "")
            .into_owned();
        result = BRACKETS
            .get_or_init(|| Regex::new(r"\[[^\]]*\]").unwrap())
            .replace_all(&result, " ")
            .into_owned();
        result = YEAR_PARENS
            .get_or_init(|| Regex::new(r"\s*\(\d{4}\)\s*").unwrap())
            .replace_all(&result, " ")
            .into_owned();
        result = Self::tag_strip_re()
            .replace_all(&result, "")
            .into_owned();
        result = BRACKETS.get().unwrap().replace_all(&result, " ").into_owned();
        result = PARENS_TAGS
            .get_or_init(|| Regex::new(r"(?i)\(.*?(?:hd|sd|4k|720|1080|ita|eng).*?\)").unwrap())
            .replace_all(&result, " ")
            .into_owned();
        result = LEAD_SEP
            .get_or_init(|| Regex::new(r"^\s*[-|:•]+\s*").unwrap())
            .replace_all(&result, "")
            .into_owned();
        result = TRAIL_SEP
            .get_or_init(|| Regex::new(r"\s*[-|:•]+\s*$").unwrap())
            .replace_all(&result, "")
            .into_owned();
        result = Self::trailing_bare_year_re()
            .replace(&result, "")
            .into_owned();
        result = ContentKey::strip_duplicate_marker(&result);
        result = HASHTAG
            .get_or_init(|| Regex::new(r"#\w+").unwrap())
            .replace_all(&result, "")
            .into_owned();
        result = WHITESPACE
            .get_or_init(|| Regex::new(r"\s+").unwrap())
            .replace_all(result.trim(), " ")
            .into_owned();
        result
    }

fn is_preserved_category_char(c: char) -> bool {
    c.is_alphanumeric()
        || c.is_whitespace()
        || matches!(c, '+' | '&' | '\'')
        || matches!(
            c,
            '\u{1F1E6}'..='\u{1F1FF}'
                | '\u{1F300}'..='\u{1FAFF}'
                | '\u{2600}'..='\u{2604}'
                | '\u{2607}'..='\u{27BF}'
                | '\u{2300}'..='\u{23FF}'
                | '\u{E0020}'..='\u{E007F}'
                | '\u{200D}'
                | '\u{FE0E}'
                | '\u{FE0F}'
                | '\u{20E3}'
        )
}

    pub fn normalize_category(&self, category: Option<&str>) -> String {
        let Some(cat) = category else {
            return "Altro".to_string();
        };
        if cat.trim().is_empty() {
            return "Altro".to_string();
        }
        let filtered: String = cat
            .chars()
            .filter(|&c| Self::is_preserved_category_char(c))
            .collect();
        static WS: OnceLock<Regex> = OnceLock::new();
        let cleaned = WS
            .get_or_init(|| Regex::new(r"\s+").unwrap())
            .replace_all(&filtered, " ")
            .trim()
            .to_string();
        if cleaned.is_empty() {
            "Altro".to_string()
        } else {
            cleaned
        }
    }

    pub fn normalize_movie_category(&self, category: Option<&str>) -> String {
        static FILM_RE: OnceLock<Regex> = OnceLock::new();
        static LEAD_SEP: OnceLock<Regex> = OnceLock::new();
        static TRAIL_SEP: OnceLock<Regex> = OnceLock::new();
        static WS: OnceLock<Regex> = OnceLock::new();

        let base = self.normalize_category(category);
        let s = FILM_RE
            .get_or_init(|| Regex::new(r"(?i)\bfilm\b").unwrap())
            .replace_all(&base, "");
        let s = LEAD_SEP
            .get_or_init(|| Regex::new(r"^\s*[-:]\s*").unwrap())
            .replace_all(s.trim(), "");
        let s = TRAIL_SEP
            .get_or_init(|| Regex::new(r"\s*[-:]\s*$").unwrap())
            .replace_all(&s, "");
        let cleaned = WS
            .get_or_init(|| Regex::new(r"\s+").unwrap())
            .replace_all(&s, " ")
            .trim()
            .to_string();
        if cleaned.is_empty() {
            "Altro".to_string()
        } else {
            cleaned
        }
    }

    pub fn normalize_series_category(&self, category: Option<&str>) -> String {
        static PROG_RE: OnceLock<Regex> = OnceLock::new();
        static LEAD_SEP: OnceLock<Regex> = OnceLock::new();
        static TRAIL_SEP: OnceLock<Regex> = OnceLock::new();
        static WS: OnceLock<Regex> = OnceLock::new();

        let base = self.normalize_category(category);
        let s = PROG_RE
            .get_or_init(|| Regex::new(r"(?i)\bprogrammi\b").unwrap())
            .replace_all(&base, "");
        let s = LEAD_SEP
            .get_or_init(|| Regex::new(r"^\s*[-:]\s*").unwrap())
            .replace_all(s.trim(), "");
        let s = TRAIL_SEP
            .get_or_init(|| Regex::new(r"\s*[-:]\s*$").unwrap())
            .replace_all(&s, "");
        let cleaned = WS
            .get_or_init(|| Regex::new(r"\s+").unwrap())
            .replace_all(&s, " ")
            .trim()
            .to_string();
        if cleaned.is_empty() {
            "Altro".to_string()
        } else {
            cleaned
        }
    }

    pub fn clean_channel_name(&self, name: &str) -> String {
        static PREFIX_RES: OnceLock<Vec<Regex>> = OnceLock::new();
        static SUFFIX_RES: OnceLock<Vec<Regex>> = OnceLock::new();
        static COUNTRY_PREFIX: OnceLock<Regex> = OnceLock::new();
        static END_BRACKETS: OnceLock<Regex> = OnceLock::new();
        static END_PARENS: OnceLock<Regex> = OnceLock::new();
        static WS: OnceLock<Regex> = OnceLock::new();

        let prefixes = PREFIX_RES.get_or_init(|| {
            [
                r"(?i)^\|?\s*[A-Z]{2}\s*\|?\s*:\s*",
                r"(?i)^\|+\s*[A-Z]{2}\s*\|+\s*",
                r"(?i)^[A-Z]{2}:\s*",
                r"(?i)^[A-Z]{2}\s*-\s*",
                r"(?i)^\d+/\d+:\s*",
                r"(?i)^VIP:\s*",
                r"(?i)^HEVC:\s*",
                r"(?i)^H265:\s*",
                r"(?i)^\[.*?\]\s*",
            ]
            .iter()
            .map(|p| Regex::new(p).unwrap())
            .collect()
        });

        let suffixes = SUFFIX_RES.get_or_init(|| {
            [
                r"(?i)[\s\-_]*(FHD|UHD|4K|HD|SD|720p?|1080p?|2160p?)[\s\-_]*$",
                r"(?i)[\s\-_]*(H\.?264|H\.?265|HEVC)[\s\-_]*$",
                r"[\s\-_]*\+$",
            ]
            .iter()
            .map(|p| Regex::new(p).unwrap())
            .collect()
        });

        let mut result = name.trim().to_string();
        for re in prefixes {
            result = re.replace(&result, "").into_owned();
        }
        for re in suffixes {
            result = re.replace(&result, "").into_owned();
        }
        result = COUNTRY_PREFIX
            .get_or_init(|| Regex::new(r"(?i)^(IT|UK|US|DE|FR|ES)\s*[-:|]\s*").unwrap())
            .replace(&result, "")
            .into_owned();
        result = END_BRACKETS
            .get_or_init(|| Regex::new(r"\s*\[.*?\]\s*$").unwrap())
            .replace(&result, "")
            .into_owned();
        result = END_PARENS
            .get_or_init(|| Regex::new(r"(?i)\s*\(.*?(hd|sd|fhd).*?\)\s*$").unwrap())
            .replace(&result, "")
            .into_owned();

        if result == result.to_uppercase() && result.len() > 4 {
            result = result
                .to_lowercase()
                .split(' ')
                .map(|word| {
                    let up = word.to_uppercase();
                    if word.len() <= 3 && KNOWN_CHANNEL_ACRONYMS.contains(&up.as_str()) {
                        up
                    } else {
                        let mut chars = word.chars();
                        match chars.next() {
                            Some(first) => {
                                format!("{}{}", first.to_uppercase(), chars.as_str())
                            }
                            None => String::new(),
                        }
                    }
                })
                .collect::<Vec<_>>()
                .join(" ");
        }

        result = WS
            .get_or_init(|| Regex::new(r"\s+").unwrap())
            .replace_all(result.trim(), " ")
            .into_owned();

        if result.is_empty() {
            name.trim().to_string()
        } else {
            result
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_content_name_parser_movie_and_series() {
        let parser = ContentNameParser::new();

        let movie = parser.parse(
            "C'era una volta in America (1984) - Vers. Integrale HD ITA",
            Some("Film Classici"),
            None,
            120,
            false,
        );
        assert_eq!(movie.clean_title, "C'era una volta in America");
        assert_eq!(movie.year, Some(1984));
        assert_eq!(movie.quality, StreamQuality::HD);
        assert_eq!(movie.language.as_deref(), Some("ITA"));
        assert!(movie.is_extended);
        assert_eq!(movie.content_type, ContentType::MOVIE);

        let series = parser.parse(
            "Breaking Bad S01E01 720p",
            Some("Serie TV"),
            None,
            45,
            false,
        );
        assert_eq!(series.clean_title, "Breaking Bad");
        assert_eq!(series.season, Some(1));
        assert_eq!(series.episode, Some(1));
        assert_eq!(series.quality, StreamQuality::HD);
        assert_eq!(series.content_type, ContentType::SERIES);
    }

    #[test]
    fn test_content_name_parser_numeric_title_and_duplicate_marker() {
        let parser = ContentNameParser::new();

        let m1917 = parser.parse("1917 (2019) 4K HDR", Some("Film"), None, 100, false);
        assert_eq!(m1917.clean_title, "1917");
        assert_eq!(m1917.year, Some(2019));
        assert_eq!(m1917.quality, StreamQuality::UHD);
        assert!(m1917.is_hdr);
        assert!(m1917.is_4k);

        let dup = parser.clean_title("Iron Man 2 (4)");
        assert_eq!(dup, "Iron Man 2");

        assert_eq!(parser.extract_bare_year("Inception 2010 4K"), Some(2010));
        assert_eq!(parser.clean_title("Inception 2010 4K"), "Inception");
        assert_eq!(parser.clean_title("Blade Runner 2049"), "Blade Runner 2049");
    }

    #[test]
    fn test_content_name_parser_channel_and_categories() {
        let parser = ContentNameParser::new();
        assert_eq!(parser.clean_channel_name("|IT| SKY SPORT UNO FHD"), "SKY Sport Uno");
        assert_eq!(parser.clean_channel_name("IT: Rai 1 HD"), "Rai 1");
        assert_eq!(parser.normalize_movie_category(Some("★ Film Azione ★")), "Azione");
        assert_eq!(parser.normalize_series_category(Some("Programmi TV")), "TV");
    }

    #[test]
    fn test_content_key_grouping() {
        assert_eq!(
            ContentKey::normalize_title("C'è ancora domani!"),
            "c e ancora domani"
        );
        let items = vec![
            ("Dune", Some(2021)),
            ("Dune (2)", None),
            ("Dune", Some(1984)),
        ];
        // Multiple distinct years -> 3 groups (2021, None, 1984)
        let groups = ContentKey::group_by_title_and_year(
            items,
            |x| ContentKey::strip_duplicate_marker(x.0),
            |x| x.1,
        );
        assert_eq!(groups.len(), 3);

        // Single distinct year -> yearless joins it
        let items2 = vec![("Matrix", Some(1999)), ("Matrix 3D", None)];
        let parser = ContentNameParser::new();
        let groups2 = ContentKey::group_by_title_and_year(
            items2,
            |x| parser.clean_title(x.0),
            |x| x.1,
        );
        assert_eq!(groups2.len(), 1);
        assert_eq!(groups2[0].len(), 2);
    }

    #[test]
    fn test_filter_blocked_content() {
        // Italian articles must NOT be blocked
        assert!(!FilterBlockedContent::is_blocked("Il padrino", Some("Film Azione")));
        assert!(!FilterBlockedContent::is_blocked("In nome del padre", Some("Film Drammatici")));
        assert!(!FilterBlockedContent::is_blocked("Al posto tuo", Some("Commedia")));

        // Uppercase country tags and adult content MUST be blocked
        assert!(FilterBlockedContent::is_blocked("IL: Channel 1", Some("Live")));
        assert!(FilterBlockedContent::is_blocked("DE - Sky Sport", Some("Sport")));
        assert!(FilterBlockedContent::is_blocked("XXX Hot", Some("Adult")));
        assert!(FilterBlockedContent::is_blocked("Canale | FR | HD", Some("Live")));
    }

    #[test]
    fn test_serie_a_team_aliases() {
        let inter = SerieATeamAliases::team_aliases(Some("INT"), "Inter");
        let monza = SerieATeamAliases::team_aliases(Some("MON"), "Monza");
        assert!(SerieATeamAliases::channel_matches_team("Sky Sport Calcio INTER-MILAN HD", &inter));
        assert!(!SerieATeamAliases::channel_matches_team("Interhd Channel", &inter));
        // "Mon" (Monday) should NOT match "MON" (uppercase code)
        assert!(!SerieATeamAliases::channel_matches_team("Monday Night Football", &monza));
        assert!(SerieATeamAliases::channel_matches_team("MON-JUV HD", &monza));
    }

    #[test]
    fn test_normalize_category_preserves_flags_and_emojis() {
        let parser = ContentNameParser::new();
        assert_eq!(
            parser.normalize_category(Some("🇮🇹 Canali Regionali")),
            "🇮🇹 Canali Regionali"
        );
        assert_eq!(
            parser.normalize_movie_category(Some("🇮🇹 Film Azione")),
            "🇮🇹 Azione"
        );
        assert_eq!(
            parser.normalize_movie_category(Some("🎬 Cinema 4K")),
            "🎬 Cinema 4K"
        );
        assert_eq!(
            parser.normalize_category(Some("⚽ Sport + Calcio")),
            "⚽ Sport + Calcio"
        );
    }
}
