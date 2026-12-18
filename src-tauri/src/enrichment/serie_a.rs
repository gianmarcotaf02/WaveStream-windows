use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

const FOOTBALL_DATA_BASE: &str = "https://api.football-data.org";
const FOOTBALL_DATA_TOKEN: &str = "c12fda3e73124273ad64d4de71988012";
const ESPN_SOCCER_BASE: &str = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const SERIE_A_LEAGUE: &str = "ita.1";

#[derive(Debug, Error)]
pub enum SerieAError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("API status {0}")]
    Status(u16),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerieATeam {
    pub id: Option<i64>,
    pub name: Option<String>,
    pub short_name: Option<String>,
    pub tla: Option<String>,
    pub crest: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerieAMatch {
    pub id: i64,
    pub utc_date: String,
    pub utc_date_millis: i64,
    pub status: String,
    pub matchday: Option<i32>,
    pub home_team: SerieATeam,
    pub away_team: SerieATeam,
    pub home_score: Option<i32>,
    pub away_score: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MatchIncident {
    pub incident_type: String,
    pub time: Option<i32>,
    pub is_home: bool,
    pub player: Option<String>,
    pub player_in: Option<String>,
    pub player_out: Option<String>,
    pub assist: Option<String>,
    pub card_type: Option<String>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LineupPlayer {
    pub name: String,
    pub shirt_number: Option<i32>,
    pub substitute: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerieATabellino {
    pub incidents: Vec<MatchIncident>,
    pub home_formation: Option<String>,
    pub away_formation: Option<String>,
    pub home_players: Vec<LineupPlayer>,
    pub away_players: Vec<LineupPlayer>,
    pub lineups_confirmed: bool,
    pub home_score: Option<i32>,
    pub away_score: Option<i32>,
    pub status: Option<String>,
    pub display_clock: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EspnLiveScore {
    pub event_id: i64,
    pub home_team: String,
    pub away_team: String,
    pub status: String,
    pub home_score: Option<i32>,
    pub away_score: Option<i32>,
    pub utc_millis: Option<i64>,
}

#[derive(Clone)]
pub struct SerieAClient {
    http: Client,
    football_data_token: String,
}

impl Default for SerieAClient {
    fn default() -> Self {
        Self::new()
    }
}

impl SerieAClient {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent("WaveStream/1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            football_data_token: FOOTBALL_DATA_TOKEN.to_string(),
        }
    }

    pub async fn get_matches(
        &self,
        date_from: &str,
        date_to: &str,
    ) -> Result<Vec<SerieAMatch>, SerieAError> {
        let url = format!(
            "{FOOTBALL_DATA_BASE}/v4/competitions/SA/matches?dateFrom={}&dateTo={}",
            urlencoding::encode(date_from),
            urlencoding::encode(date_to)
        );
        let resp = self
            .http
            .get(&url)
            .header("X-Auth-Token", &self.football_data_token)
            .send()
            .await?;
        if !resp.status().is_success() {
            return Err(SerieAError::Status(resp.status().as_u16()));
        }
        let json: Value = resp.json().await?;
        let mut matches = Vec::new();
        if let Some(arr) = json.get("matches").and_then(|v| v.as_array()) {
            for m in arr {
                let utc_date = m
                    .get("utcDate")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let utc_date_millis = chrono::DateTime::parse_from_rfc3339(&utc_date)
                    .map(|dt| dt.timestamp_millis())
                    .unwrap_or(0);
                let home = m.get("homeTeam");
                let away = m.get("awayTeam");
                let ft = m.get("score").and_then(|s| s.get("fullTime"));

                matches.push(SerieAMatch {
                    id: m.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
                    utc_date,
                    utc_date_millis,
                    status: m
                        .get("status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("SCHEDULED")
                        .to_string(),
                    matchday: m.get("matchday").and_then(|v| v.as_i64()).map(|v| v as i32),
                    home_team: parse_team(home),
                    away_team: parse_team(away),
                    home_score: ft.and_then(|f| f.get("home")).and_then(|v| v.as_i64()).map(|v| v as i32),
                    away_score: ft.and_then(|f| f.get("away")).and_then(|v| v.as_i64()).map(|v| v as i32),
                });
            }
        }
        Ok(matches)
    }

    pub async fn get_espn_scoreboard(&self, yyyymmdd: &str) -> Result<Vec<EspnLiveScore>, SerieAError> {
        let url = format!("{ESPN_SOCCER_BASE}/{SERIE_A_LEAGUE}/scoreboard?dates={yyyymmdd}");
        let resp = self.http.get(&url).send().await?;
        if !resp.status().is_success() {
            return Err(SerieAError::Status(resp.status().as_u16()));
        }
        let json: Value = resp.json().await?;
        let mut out = Vec::new();
        if let Some(events) = json.get("events").and_then(|v| v.as_array()) {
            for ev in events {
                let event_id = ev
                    .get("id")
                    .and_then(|v| v.as_str().and_then(|s| s.parse::<i64>().ok()).or_else(|| v.as_i64()))
                    .unwrap_or(0);
                if event_id == 0 {
                    continue;
                }
                let utc_millis = ev
                    .get("date")
                    .and_then(|v| v.as_str())
                    .and_then(|d| chrono::DateTime::parse_from_rfc3339(d).ok())
                    .map(|dt| dt.timestamp_millis());
                let comp = ev.get("competitions").and_then(|v| v.as_array()).and_then(|a| a.first());
                let status_type = comp
                    .and_then(|c| c.get("status"))
                    .and_then(|s| s.get("type"))
                    .or_else(|| ev.get("status").and_then(|s| s.get("type")));
                let status = map_espn_status(status_type).unwrap_or_else(|| "TIMED".to_string());
                let competitors = comp
                    .and_then(|c| c.get("competitors"))
                    .and_then(|v| v.as_array());
                let (home_team, home_score) = find_competitor(competitors, "home");
                let (away_team, away_score) = find_competitor(competitors, "away");

                out.push(EspnLiveScore {
                    event_id,
                    home_team,
                    away_team,
                    status,
                    home_score,
                    away_score,
                    utc_millis,
                });
            }
        }
        Ok(out)
    }

    pub async fn get_espn_tabellino(&self, event_id: i64) -> Result<SerieATabellino, SerieAError> {
        let url = format!("{ESPN_SOCCER_BASE}/{SERIE_A_LEAGUE}/summary?event={event_id}");
        let resp = self.http.get(&url).send().await?;
        if !resp.status().is_success() {
            return Err(SerieAError::Status(resp.status().as_u16()));
        }
        let json: Value = resp.json().await?;

        let comp = json
            .get("header")
            .and_then(|h| h.get("competitions"))
            .and_then(|c| c.as_array())
            .and_then(|a| a.first());
        let status_obj = comp.and_then(|c| c.get("status"));
        let status_type = status_obj.and_then(|s| s.get("type"));
        let state = status_type
            .and_then(|t| t.get("state"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let started = state == "in" || state == "post";
        let live_status = map_espn_status(status_type);

        let status_name = status_type
            .and_then(|t| t.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_uppercase();
        let display_clock = if status_name.contains("HALFTIME") {
            Some("HT".to_string())
        } else if status_name.contains("FULL_TIME") || status_name.contains("FINAL") {
            Some("FT".to_string())
        } else {
            status_obj
                .and_then(|s| s.get("displayClock"))
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .or_else(|| {
                    status_type
                        .and_then(|t| t.get("shortDetail"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                })
        };

        let competitors = comp
            .and_then(|c| c.get("competitors"))
            .and_then(|v| v.as_array());
        let (_, home_score_raw) = find_competitor(competitors, "home");
        let (_, away_score_raw) = find_competitor(competitors, "away");
        let home_score = if started { home_score_raw } else { None };
        let away_score = if started { away_score_raw } else { None };

        let home_team_id = competitors
            .and_then(|arr| {
                arr.iter()
                    .find(|x| x.get("homeAway").and_then(|v| v.as_str()) == Some("home"))
            })
            .and_then(|c| c.get("team"))
            .and_then(|t| t.get("id"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let mut incidents = Vec::new();
        if let Some(events) = json.get("keyEvents").and_then(|v| v.as_array()) {
            for ev in events {
                if let Some(inc) = parse_espn_incident(ev, home_team_id.as_deref()) {
                    incidents.push(inc);
                }
            }
        }

        let rosters = json.get("rosters").and_then(|v| v.as_array());
        let home_roster = rosters.and_then(|arr| {
            arr.iter()
                .find(|r| r.get("homeAway").and_then(|v| v.as_str()) == Some("home"))
        });
        let away_roster = rosters.and_then(|arr| {
            arr.iter()
                .find(|r| r.get("homeAway").and_then(|v| v.as_str()) == Some("away"))
        });

        let home_players = parse_roster_players(home_roster);
        let away_players = parse_roster_players(away_roster);
        let home_starters = home_players.iter().filter(|p| !p.substitute).count();
        let away_starters = away_players.iter().filter(|p| !p.substitute).count();

        Ok(SerieATabellino {
            incidents,
            home_formation: home_roster
                .and_then(|r| r.get("formation"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            away_formation: away_roster
                .and_then(|r| r.get("formation"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            home_players,
            away_players,
            lineups_confirmed: started && home_starters >= 11 && away_starters >= 11,
            home_score,
            away_score,
            status: live_status,
            display_clock,
        })
    }
}

fn parse_team(val: Option<&Value>) -> SerieATeam {
    let Some(v) = val else {
        return SerieATeam {
            id: None,
            name: None,
            short_name: None,
            tla: None,
            crest: None,
        };
    };
    SerieATeam {
        id: v.get("id").and_then(|x| x.as_i64()),
        name: v.get("name").and_then(|x| x.as_str()).map(|s| s.to_string()),
        short_name: v.get("shortName").and_then(|x| x.as_str()).map(|s| s.to_string()),
        tla: v.get("tla").and_then(|x| x.as_str()).map(|s| s.to_string()),
        crest: v.get("crest").and_then(|x| x.as_str()).map(|s| s.to_string()),
    }
}

fn find_competitor(competitors: Option<&Vec<Value>>, side: &str) -> (String, Option<i32>) {
    let Some(arr) = competitors else {
        return (String::new(), None);
    };
    let Some(c) = arr
        .iter()
        .find(|x| x.get("homeAway").and_then(|v| v.as_str()) == Some(side))
    else {
        return (String::new(), None);
    };
    let name = c
        .get("team")
        .and_then(|t| t.get("displayName"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let score = c
        .get("score")
        .and_then(|v| v.as_str().and_then(|s| s.parse::<i32>().ok()).or_else(|| v.as_i64().map(|n| n as i32)));
    (name, score)
}

fn map_espn_status(status_type: Option<&Value>) -> Option<String> {
    let st = status_type?;
    let name = st.get("name").and_then(|v| v.as_str()).unwrap_or("").to_ascii_uppercase();
    let desc = st.get("description").and_then(|v| v.as_str()).unwrap_or("").to_ascii_lowercase();
    let state = st.get("state").and_then(|v| v.as_str()).unwrap_or("");

    if name.contains("POSTPONED") {
        Some("POSTPONED".to_string())
    } else if name.contains("CANCELED") || name.contains("CANCELLED") {
        Some("CANCELLED".to_string())
    } else if name.contains("SUSPENDED") || name.contains("DELAYED") {
        Some("SUSPENDED".to_string())
    } else if state == "pre" {
        Some("TIMED".to_string())
    } else if state == "in" {
        if desc.contains("halftime") {
            Some("PAUSED".to_string())
        } else {
            Some("IN_PLAY".to_string())
        }
    } else if state == "post" {
        Some("FINISHED".to_string())
    } else {
        None
    }
}

fn parse_espn_incident(ev: &Value, home_team_id: Option<&str>) -> Option<MatchIncident> {
    let raw = ev
        .get("type")
        .and_then(|t| t.get("type").or_else(|| t.get("text")))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let text = ev.get("text").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let incident_type = if raw.contains("goal") {
        "goal"
    } else if raw.contains("card") {
        "card"
    } else if raw.contains("substitution") {
        "substitution"
    } else if raw.contains("kickoff") || raw.contains("half") || raw.contains("full-time") || raw.contains("end-regular") {
        "period"
    } else {
        return None;
    };

    let names: Vec<String> = ev
        .get("participants")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|p| {
                    p.get("athlete")
                        .and_then(|a| a.get("displayName"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                })
                .collect()
        })
        .unwrap_or_default();

    let team_id = ev.get("team").and_then(|t| t.get("id")).and_then(|v| v.as_str());
    let is_home = home_team_id.is_some() && team_id == home_team_id;
    let time = ev
        .get("clock")
        .and_then(|c| c.get("displayValue"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.trim_end_matches('\'').split('+').next()?.parse::<i32>().ok());

    Some(MatchIncident {
        incident_type: incident_type.to_string(),
        time,
        is_home,
        player: names.first().cloned(),
        player_in: if incident_type == "substitution" {
            names.first().cloned()
        } else {
            None
        },
        player_out: if incident_type == "substitution" {
            names.get(1).cloned()
        } else {
            None
        },
        assist: if incident_type == "goal" {
            names.get(1).cloned()
        } else {
            None
        },
        card_type: if incident_type == "card" {
            if raw.contains("red") || text.to_ascii_lowercase().contains("red card") {
                Some("red".to_string())
            } else {
                Some("yellow".to_string())
            }
        } else {
            None
        },
        text: if text.is_empty() { None } else { Some(text) },
    })
}

fn parse_roster_players(roster: Option<&Value>) -> Vec<LineupPlayer> {
    let Some(arr) = roster.and_then(|r| r.get("roster")).and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|p| {
            let name = p
                .get("athlete")
                .and_then(|a| a.get("displayName"))
                .and_then(|v| v.as_str())?
                .to_string();
            let shirt_number = p
                .get("jersey")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<i32>().ok());
            let starter = p.get("starter").and_then(|v| v.as_bool()).unwrap_or(false);
            Some(LineupPlayer {
                name,
                shirt_number,
                substitute: !starter,
            })
        })
        .collect()
}
