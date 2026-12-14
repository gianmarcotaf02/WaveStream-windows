use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};

const BASE_URL: &str = "https://api.introdb.app";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SegmentType {
    Intro,
    Recap,
    Credits,
    Preview,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntroDbSegmentDto {
    pub start_ms: Option<i64>,
    pub end_ms: Option<i64>,
    pub start_sec: Option<f64>,
    pub end_sec: Option<f64>,
    pub confidence: Option<f32>,
    pub submission_count: Option<i32>,
    pub updated_at: Option<String>,
}

impl IntroDbSegmentDto {
    pub fn resolved_start_ms(&self) -> Option<i64> {
        self.start_ms
            .or_else(|| self.start_sec.map(|s| (s * 1000.0) as i64))
    }

    pub fn resolved_end_ms(&self) -> Option<i64> {
        self.end_ms
            .or_else(|| self.end_sec.map(|s| (s * 1000.0) as i64))
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntroDbSegmentsResponse {
    pub imdb_id: Option<String>,
    pub media_type: Option<String>,
    #[serde(default)]
    pub is_movie: bool,
    pub season: Option<i32>,
    pub episode: Option<i32>,
    pub intro: Option<IntroDbSegmentDto>,
    pub recap: Option<IntroDbSegmentDto>,
    pub outro: Option<IntroDbSegmentDto>,
    pub post_credits: Option<IntroDbSegmentDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedSegment {
    pub segment_type: SegmentType,
    pub start_ms: i64,
    pub end_ms: Option<i64>,
    pub confidence: f32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MarkerFit {
    InRange { start_ms: i64, end_ms: Option<i64> },
    Reanchored { start_ms: i64, end_ms: i64 },
    Unusable,
}

pub struct CreditsSegmentEstimator;

impl CreditsSegmentEstimator {
    pub fn estimate_credits_start(
        ref_duration_ms: i64,
        ref_start_ms: i64,
        current_duration_ms: i64,
    ) -> Option<i64> {
        if ref_duration_ms <= 0 || current_duration_ms <= 0 {
            return None;
        }
        let tail = ref_duration_ms - ref_start_ms;
        if tail <= 0 {
            return None;
        }
        Some((current_duration_ms - tail).max(0))
    }

    pub fn fit_to_duration(start_ms: i64, end_ms: Option<i64>, duration_ms: i64) -> MarkerFit {
        if duration_ms <= 0 || start_ms < duration_ms {
            return MarkerFit::InRange { start_ms, end_ms };
        }
        let Some(length) = end_ms.filter(|&e| e > start_ms).map(|e| e - start_ms) else {
            return MarkerFit::Unusable;
        };
        if length >= duration_ms {
            return MarkerFit::Unusable;
        }
        let shifted = (duration_ms - length).max(0);
        MarkerFit::Reanchored {
            start_ms: shifted,
            end_ms: shifted + length,
        }
    }
}

#[derive(Clone)]
pub struct IntroDbClient {
    http: Client,
}

impl Default for IntroDbClient {
    fn default() -> Self {
        Self::new()
    }
}

impl IntroDbClient {
    pub fn new() -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(10))
            .user_agent("WaveStream/1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { http }
    }

    pub async fn get_segments(
        &self,
        imdb_id: &str,
        season: Option<i32>,
        episode: Option<i32>,
        is_movie: bool,
    ) -> Option<IntroDbSegmentsResponse> {
        let imdb = imdb_id.trim();
        if !imdb.starts_with("tt") {
            return None;
        }

        let url = if is_movie {
            format!(
                "{BASE_URL}/segments?imdb_id={}&is_movie=true",
                urlencoding::encode(imdb)
            )
        } else {
            let s = season?;
            let e = episode?;
            if s < 1 || e < 1 {
                return None;
            }
            format!(
                "{BASE_URL}/segments?imdb_id={}&season={s}&episode={e}",
                urlencoding::encode(imdb)
            )
        };

        let resp = self.http.get(&url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        resp.json::<IntroDbSegmentsResponse>().await.ok()
    }

    pub async fn get_fitted_segment(
        &self,
        imdb_id: &str,
        season: Option<i32>,
        episode: Option<i32>,
        is_movie: bool,
        segment_type: SegmentType,
        duration_ms: i64,
    ) -> Option<ResolvedSegment> {
        let body = self.get_segments(imdb_id, season, episode, is_movie).await?;
        let dto = match segment_type {
            SegmentType::Intro => body.intro,
            SegmentType::Recap => body.recap,
            SegmentType::Credits => body.outro,
            SegmentType::Preview => body.post_credits,
        }?;

        let raw_start = dto.resolved_start_ms()?.max(0);
        let raw_end = dto.resolved_end_ms();

        let (start_ms, end_ms) = match CreditsSegmentEstimator::fit_to_duration(raw_start, raw_end, duration_ms) {
            MarkerFit::InRange { start_ms, end_ms } => (start_ms.max(0), end_ms.filter(|&e| e > start_ms)),
            MarkerFit::Reanchored { start_ms, end_ms } => (start_ms.max(0), Some(end_ms)),
            MarkerFit::Unusable => return None,
        };

        Some(ResolvedSegment {
            segment_type,
            start_ms,
            end_ms,
            confidence: dto.confidence.unwrap_or(1.0).clamp(0.0, 1.0),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fit_to_duration_reanchors_outro() {
        // Observed in Dexter: outro 3088s..3190s on 3050s file
        let fit = CreditsSegmentEstimator::fit_to_duration(3_088_000, Some(3_190_000), 3_050_000);
        assert_eq!(
            fit,
            MarkerFit::Reanchored {
                start_ms: 2_948_000,
                end_ms: 3_050_000,
            }
        );
    }

    #[test]
    fn test_estimate_credits_start() {
        let est = CreditsSegmentEstimator::estimate_credits_start(3_000_000, 2_880_000, 3_100_000);
        assert_eq!(est, Some(2_980_000));
    }
}
