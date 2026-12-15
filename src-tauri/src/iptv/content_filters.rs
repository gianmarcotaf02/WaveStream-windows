//! Content and category exclusion filters matching Android TV `ContentFilters.kt`.

use std::sync::OnceLock;

use regex::Regex;

const ADULT_KEYWORDS: &[&str] = &[
    "xxx", "adult", "adults", "hot", "18+", "sex", "erotic", "erotica",
    "porno", "porn", "nude", "naked", "milf", "busty", "hentai",
    "fetish", "bdsm", "stripper", "playboy", "penthouse", "brazzers",
    "bangbros", "naughty", "slutty", "hardcore", "softcore", "threesome",
    "orgy", "blowjob", "handjob", "cumshot", "creampie", "anal",
    "lesbian", "gay", "trans", "shemale", "transsexual", "escort",
    "massage parlor", "kama sutra", "kamasutra", "sensual", "clip",
];

const HIDDEN_COUNTRIES: &[&str] = &[
    "romania", "germany", "germania", "france", "francia",
    "spain", "spagna", "uk", "england", "inghilterra",
    "poland", "polonia", "turkey", "turchia", "greece", "grecia",
    "portugal", "portogallo", "netherlands", "olanda", "paesi bassi",
    "belgium", "belgio", "russia", "ukraine", "ucraina",
    "brazil", "brasile", "argentina", "mexico", "messico",
    "albania", "serbia", "croatia", "croazia", "bulgaria",
    "hungary", "ungheria", "czech", "republic", "ceca",
    "austria", "switzerland", "svizzera", "sweden", "svezia",
    "norway", "norvegia", "denmark", "danimarca", "finland", "finlandia",
    "arabic", "arabo", "arab", "indian", "indiano", "hindi",
    "chinese", "cinese", "japanese", "giapponese", "korean", "coreano",
];

fn has_word_tag(upper: &str, tag: &str) -> bool {
    if upper == tag {
        return true;
    }
    let prefixes = [
        format!("{tag} "),
        format!("{tag}:"),
        format!("{tag}-"),
        format!("{tag}|"),
        format!("{tag}_"),
    ];
    if prefixes.iter().any(|p| upper.starts_with(p)) {
        return true;
    }
    let suffixes = [
        format!(" {tag}"),
        format!("|{tag}"),
        format!("_{tag}"),
        format!("-{tag}"),
    ];
    if suffixes.iter().any(|s| upper.ends_with(s)) {
        return true;
    }
    let mids = [
        format!(" {tag} "),
        format!(" {tag}:"),
        format!(" {tag}-"),
        format!(" {tag}|"),
        format!(" {tag}_"),
        format!("|{tag} "),
        format!("|{tag}|"),
        format!("|{tag}:"),
        format!("|{tag}-"),
        format!("_{tag} "),
        format!("_{tag}_"),
        format!("_{tag}|"),
    ];
    mids.iter().any(|m| upper.contains(m))
}

fn adult_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        let parts: Vec<String> = ADULT_KEYWORDS
            .iter()
            .map(|&kw| {
                if kw == "18+" {
                    r"(?:^|[^a-z0-9])18\+(?:$|[^a-z0-9])".to_string()
                } else {
                    format!(r"\b{}\b", regex::escape(kw))
                }
            })
            .collect();
        Regex::new(&format!("(?i)(?:{})", parts.join("|")))
            .expect("valid adult keywords regex")
    })
}

pub fn is_adult_text(text: Option<&str>) -> bool {
    let Some(t) = text else { return false };
    adult_regex().is_match(t)
}

pub fn is_adult_content(name: Option<&str>, category: Option<&str>) -> bool {
    is_adult_text(name) || is_adult_text(category)
}

pub fn should_exclude_movie_category(category: Option<&str>) -> bool {
    let Some(cat) = category else { return false };
    let lower = cat.to_ascii_lowercase();
    let upper = cat.to_ascii_uppercase();

    const HIDDEN_EXACT: &[&str] = &[
        "fabio inka training", "general movies", "just dance",
        "musica strumentale", "zumba fitness", "karaoke",
        "argomenti religiosi", "concerti", "baby dance",
        "cartoni animati", "film 3d", "film per non udenti",
        "spettacoli teatrali", "saga me contro te", "documentari fotografia",
        "formula uno ondemand", "formula 1 ondemand",
        "motogp ondemand", "moto gp ondemand",
        "saga - me contro te", "saga - tom & jerry", "saga - tom e jerry",
        "ufc channel", "wwe ppv events", "wwe events",
        "film erotici",
    ];
    if HIDDEN_EXACT.iter().any(|p| lower == *p || lower.contains(p)) {
        return true;
    }

    if lower.contains("documentari") || lower.contains("germany") {
        return true;
    }

    const HIDDEN_CONTAINS: &[&str] = &[
        "xxx", "zumba", "3d", "karaoke", "cartoni",
        "non udenti", "teatrali", "baby dance",
    ];
    if HIDDEN_CONTAINS.iter().any(|p| lower.contains(p)) {
        return true;
    }

    if has_word_tag(&upper, "VOD") || has_word_tag(&upper, "DE") || upper.contains("DE TOP") {
        return true;
    }

    HIDDEN_COUNTRIES.iter().any(|c| lower.contains(c))
}

pub fn should_exclude_series_category(category: Option<&str>) -> bool {
    let Some(cat) = category else { return false };
    let lower = cat.to_ascii_lowercase();
    let upper = cat.to_ascii_uppercase();

    const HIDDEN_EXACT: &[&str] = &[
        "video corsi", "videocorsi", "corsi video", "corsi",
        "programmi dazn", "programmi history channel", "programmi discovery+",
        "programmi discovery", "serie cartoni animati anni",
        "serie bambini e ragazzi", "bambini e ragazzi",
    ];
    if HIDDEN_EXACT.iter().any(|p| lower == *p || lower.contains(p)) {
        return true;
    }

    if lower.contains("english") {
        return true;
    }

    if has_word_tag(&upper, "USA") || has_word_tag(&upper, "DE") {
        return true;
    }

    const HIDDEN_CONTAINS: &[&str] = &["xxx", "argomenti religiosi", "baby dance", "concerti"];
    if HIDDEN_CONTAINS.iter().any(|p| lower.contains(p)) {
        return true;
    }

    HIDDEN_COUNTRIES.iter().any(|c| lower.contains(c))
}

pub fn is_hidden_series_name(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    upper.starts_with("DE ") || upper.starts_with("DE-") || upper.starts_with("DE_")
}

pub fn should_exclude_movie_from_hero(name: Option<&str>, category: Option<&str>) -> bool {
    if is_adult_content(name, category) || should_exclude_movie_category(category) {
        return true;
    }
    let Some(n) = name else { return false };
    let lower = n.to_ascii_lowercase();
    const EXCLUDE_NAMES: &[&str] = &[
        "clip", "trailer", "teaser", "promo",
        "just dance", "zumba", "karaoke", "baby dance",
        "motogp", "moto gp", "formula 1", "formula1", "f1 ",
    ];
    EXCLUDE_NAMES.iter().any(|kw| lower.contains(kw))
}

pub fn should_exclude_series_from_hero(name: Option<&str>, category: Option<&str>) -> bool {
    if is_adult_content(name, category) || should_exclude_series_category(category) {
        return true;
    }
    let Some(n) = name else { return false };
    if is_hidden_series_name(n) {
        return true;
    }
    let lower = n.to_ascii_lowercase();
    const EXCLUDE_NAMES: &[&str] = &[
        "clip", "trailer", "teaser", "promo",
        "video corsi", "videocorsi", "corsi",
    ];
    EXCLUDE_NAMES.iter().any(|kw| lower.contains(kw))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filters_foreign_adult_and_non_vod_categories() {
        assert!(!should_exclude_movie_category(Some("IT | Azione & Avventura")));
        assert!(!should_exclude_movie_category(Some("Saga Matrix")));
        assert!(should_exclude_movie_category(Some("DE | Filme 2026")));
        assert!(should_exclude_movie_category(Some("VOD | English Movies")));
        assert!(should_exclude_movie_category(Some("Documentari Natura")));
        assert!(should_exclude_movie_category(Some("Zumba Fitness")));
        assert!(should_exclude_movie_category(Some("XXX Adult 18+")));

        assert!(!should_exclude_series_category(Some("IT | Serie TV 2026")));
        assert!(should_exclude_series_category(Some("USA | Drama Series")));
        assert!(should_exclude_series_category(Some("Video Corsi Python")));
        assert!(is_hidden_series_name("DE - Dark"));
        assert!(!is_hidden_series_name("Dexter"));
        assert!(should_exclude_movie_from_hero(Some("Movie Trailer"), Some("Film")));
        assert!(!should_exclude_movie_from_hero(Some("The Matrix"), Some("Saga Matrix")));
    }

    #[test]
    fn is_adult_text_avoids_false_positives_and_catches_true_positives() {
        assert!(!is_adult_text(None));
        assert!(!is_adult_text(Some("")));

        let false_positives = [
            "🇮🇹 Canali +2 e +3 ORE",
            "🇮🇹 Canali Regionali",
            "🇫🇷 FR Sport Canal+",
            "Saga Transformers",
            "Bruno Barbieri - 4 Hotel",
            "Big Shot",
            "All or Nothing: Tottenham Hotspur",
            "Adobe Photoshop CC",
        ];
        for text in false_positives {
            assert!(!is_adult_text(Some(text)), "expected false for {text:?}");
        }

        let true_positives = [
            "🔞 XXX • Adulti [VIP]",
            "🔞 XXX • Hot [VIP]",
            "Film 18+",
            "18+ Canali",
            "Anal Only",
            "Hot Shower",
            "Porno HD",
            "XXX Dildo Sex Machine",
        ];
        for text in true_positives {
            assert!(is_adult_text(Some(text)), "expected true for {text:?}");
        }
    }
}
