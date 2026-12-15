use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tokio::io::AsyncWriteExt;
use rusqlite::params;
use tokio::sync::{RwLock, Semaphore};

use crate::db::Database;

const MAX_PARALLEL_DOWNLOADS: usize = 3;

#[derive(Debug, Error)]
pub enum DownloadError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Download annullato")]
    Cancelled,
    #[error("{0}")]
    Failed(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadState {
    Queued,
    Downloading,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadTaskInfo {
    pub id: String,
    pub title: String,
    pub url: String,
    pub output_path: PathBuf,
    pub state: DownloadState,
    pub progress_percent: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub error: Option<String>,
}

struct TaskControl {
    cancel: Arc<AtomicBool>,
    info: DownloadTaskInfo,
}

#[derive(Clone)]
pub struct DownloadManager {
    http: Client,
    downloads_dir: PathBuf,
    semaphore: Arc<Semaphore>,
    tasks: Arc<RwLock<HashMap<String, TaskControl>>>,
    db: Option<Arc<Database>>,
}

impl DownloadManager {
    pub fn new(downloads_dir: PathBuf) -> Self {
        Self::new_with_db(downloads_dir, None)
    }

    pub fn new_with_db(downloads_dir: PathBuf, db: Option<Arc<Database>>) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(300))
            .connect_timeout(Duration::from_secs(20))
            .user_agent("WaveStream/1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            downloads_dir,
            semaphore: Arc::new(Semaphore::new(MAX_PARALLEL_DOWNLOADS)),
            tasks: Arc::new(RwLock::new(HashMap::new())),
            db,
        }
    }

    pub fn hydrate_from_db(&self) {
        let Some(ref db) = self.db else {
            return;
        };
        let Ok(rows) = db.get_all_downloaded_content() else {
            return;
        };
        let mut guard = self.tasks.blocking_write();
        for row in rows {
            if !row.is_complete {
                continue;
            }
            let safe_title = sanitize_name(&row.title);
            let safe_id = sanitize_name(&row.cache_key);
            let found_path = ["mp4", "ts", "mkv", "webm"]
                .iter()
                .map(|ext| self.downloads_dir.join(format!("{safe_title}_{safe_id}.{ext}")))
                .find(|p| p.exists());
            let Some(path) = found_path else {
                continue;
            };
            let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(row.download_size.max(0) as u64);
            guard.insert(
                row.cache_key.clone(),
                TaskControl {
                    cancel: Arc::new(AtomicBool::new(false)),
                    info: DownloadTaskInfo {
                        id: row.cache_key,
                        title: row.title,
                        url: row.stream_url,
                        output_path: path,
                        state: DownloadState::Completed,
                        progress_percent: 100,
                        downloaded_bytes: size,
                        total_bytes: Some(size),
                        error: None,
                    },
                },
            );
        }
    }

    pub async fn find_completed_path_for_url(&self, url: &str) -> Option<PathBuf> {
        let guard = self.tasks.read().await;
        guard
            .values()
            .find(|t| {
                t.info.state == DownloadState::Completed
                    && t.info.url == url
                    && t.info.output_path.exists()
            })
            .map(|t| t.info.output_path.clone())
    }

    fn sync_db_progress(&self, id: &str, progress: i32, size: i64, is_complete: bool) {
        let Some(ref db) = self.db else {
            return;
        };
        let _ = db.with_conn(|conn| {
            conn.execute(
                "UPDATE downloaded_content SET downloadProgress = ?1, downloadSize = ?2, isComplete = ?3 WHERE cacheKey = ?4",
                params![progress, size, is_complete as i64, id],
            )?;
            Ok(())
        });
    }

    pub async fn list_tasks(&self) -> Vec<DownloadTaskInfo> {
        self.tasks
            .read()
            .await
            .values()
            .map(|t| t.info.clone())
            .collect()
    }

    pub async fn get_task(&self, id: &str) -> Option<DownloadTaskInfo> {
        self.tasks.read().await.get(id).map(|t| t.info.clone())
    }

    pub async fn cancel_download(&self, id: &str) {
        let mut guard = self.tasks.write().await;
        if let Some(ctrl) = guard.get_mut(id) {
            ctrl.cancel.store(true, Ordering::SeqCst);
            ctrl.info.state = DownloadState::Cancelled;
        }
    }

    pub async fn remove_download(&self, id: &str) {
        self.cancel_download(id).await;
        let path = {
            let mut guard = self.tasks.write().await;
            guard.remove(id).map(|t| t.info.output_path)
        };
        if let Some(p) = path {
            let _ = tokio::fs::remove_file(p).await;
        }
    }

    pub async fn enqueue_download(
        &self,
        id: String,
        title: String,
        url: String,
    ) -> Result<DownloadTaskInfo, DownloadError> {
        tokio::fs::create_dir_all(&self.downloads_dir).await?;
        let is_hls = is_hls_url(&url);
        let ext = if is_hls {
            "ts"
        } else {
            guess_extension(&url).unwrap_or("mp4")
        };
        let filename = format!("{}_{}.{}", sanitize_name(&title), sanitize_name(&id), ext);
        let output_path = self.downloads_dir.join(filename);
        let cancel = Arc::new(AtomicBool::new(false));

        let info = DownloadTaskInfo {
            id: id.clone(),
            title,
            url: url.clone(),
            output_path: output_path.clone(),
            state: DownloadState::Queued,
            progress_percent: 0,
            downloaded_bytes: 0,
            total_bytes: None,
            error: None,
        };

        self.tasks.write().await.insert(
            id.clone(),
            TaskControl {
                cancel: cancel.clone(),
                info: info.clone(),
            },
        );

        let mgr = self.clone();
        let task_id = id.clone();
        tokio::spawn(async move {
            let Ok(_permit) = mgr.semaphore.clone().acquire_owned().await else {
                return;
            };
            if cancel.load(Ordering::SeqCst) {
                return;
            }
            mgr.update_state(&task_id, DownloadState::Downloading, None).await;

            let res = if is_hls {
                mgr.download_hls(&task_id, &url, &output_path, &cancel).await
            } else {
                mgr.download_progressive(&task_id, &url, &output_path, &cancel)
                    .await
            };

            match res {
                Ok(()) => {
                    let size = tokio::fs::metadata(&output_path)
                        .await
                        .map(|m| m.len())
                        .unwrap_or(0);
                    {
                        let mut guard = mgr.tasks.write().await;
                        if let Some(t) = guard.get_mut(&task_id) {
                            t.info.state = DownloadState::Completed;
                            t.info.progress_percent = 100;
                            if size > 0 {
                                t.info.downloaded_bytes = size;
                                t.info.total_bytes = Some(size);
                            }
                        }
                    }
                    mgr.sync_db_progress(&task_id, 100, size as i64, true);
                }
                Err(DownloadError::Cancelled) => {
                    let _ = tokio::fs::remove_file(&output_path).await;
                    mgr.update_state(&task_id, DownloadState::Cancelled, None).await;
                }
                Err(e) => {
                    let _ = tokio::fs::remove_file(&output_path).await;
                    mgr.update_state(&task_id, DownloadState::Failed, Some(e.to_string()))
                        .await;
                }
            }
        });

        Ok(info)
    }

    async fn update_state(&self, id: &str, state: DownloadState, error: Option<String>) {
        let mut guard = self.tasks.write().await;
        if let Some(t) = guard.get_mut(id) {
            t.info.state = state;
            t.info.error = error;
        }
    }

    async fn update_progress(&self, id: &str, downloaded: u64, total: Option<u64>, percent: u8) {
        let mut guard = self.tasks.write().await;
        if let Some(t) = guard.get_mut(id) {
            t.info.downloaded_bytes = downloaded;
            t.info.total_bytes = total;
            t.info.progress_percent = percent;
        }
    }

    async fn download_progressive(
        &self,
        task_id: &str,
        url: &str,
        output_path: &PathBuf,
        cancel: &AtomicBool,
    ) -> Result<(), DownloadError> {
        let mut resp = self.http.get(url).send().await?;
        if !resp.status().is_success() {
            return Err(DownloadError::Failed(format!(
                "HTTP {}",
                resp.status().as_u16()
            )));
        }
        let total = resp.content_length();
        let mut file = tokio::fs::File::create(output_path).await?;
        let mut downloaded = 0u64;

        while let Some(chunk) = resp.chunk().await? {
            if cancel.load(Ordering::SeqCst) {
                return Err(DownloadError::Cancelled);
            }
            file.write_all(&chunk).await?;
            downloaded += chunk.len() as u64;
            let pct = total
                .filter(|&t| t > 0)
                .map(|t| ((downloaded * 100) / t).min(100) as u8)
                .unwrap_or(0);
            self.update_progress(task_id, downloaded, total, pct).await;
        }
        file.flush().await?;
        Ok(())
    }

    async fn download_hls(
        &self,
        task_id: &str,
        playlist_url: &str,
        output_path: &PathBuf,
        cancel: &AtomicBool,
    ) -> Result<(), DownloadError> {
        let segments = self.resolve_hls_segments(playlist_url, 0).await?;
        if segments.is_empty() {
            return Err(DownloadError::Failed("Playlist HLS vuota".to_string()));
        }

        let mut file = tokio::fs::File::create(output_path).await?;
        let mut downloaded = 0u64;
        let total_segs = segments.len();

        for (idx, seg_url) in segments.iter().enumerate() {
            if cancel.load(Ordering::SeqCst) {
                return Err(DownloadError::Cancelled);
            }
            let resp = self.http.get(seg_url).send().await?;
            if !resp.status().is_success() {
                return Err(DownloadError::Failed(format!(
                    "Segmento HLS HTTP {}",
                    resp.status().as_u16()
                )));
            }
            let bytes = resp.bytes().await?;
            file.write_all(&bytes).await?;
            downloaded += bytes.len() as u64;
            let pct = (((idx + 1) * 100) / total_segs).min(100) as u8;
            self.update_progress(task_id, downloaded, None, pct).await;
        }
        file.flush().await?;
        Ok(())
    }

    fn resolve_hls_segments<'a>(
        &'a self,
        playlist_url: &'a str,
        depth: u8,
    ) -> std::pin::Pin<
        Box<dyn std::future::Future<Output = Result<Vec<String>, DownloadError>> + Send + 'a>,
    > {
        Box::pin(async move {
            if depth > 2 {
                return Err(DownloadError::Failed("Troppi redirect master playlist HLS".into()));
            }
            let resp = self.http.get(playlist_url).send().await?;
            if !resp.status().is_success() {
                return Err(DownloadError::Failed(format!(
                    "Playlist HLS HTTP {}",
                    resp.status().as_u16()
                )));
            }
            let base_url = resp.url().clone();
            let text = resp.text().await?;
            let mut variant_url: Option<String> = None;
            let mut segments = Vec::new();
            let mut expect_variant = false;

            for raw_line in text.lines() {
                let line = raw_line.trim();
                if line.is_empty() {
                    continue;
                }
                if line.starts_with("#EXT-X-STREAM-INF") {
                    expect_variant = true;
                    continue;
                }
                if line.starts_with('#') {
                    continue;
                }
                let resolved = base_url
                    .join(line)
                    .map(|u| u.to_string())
                    .unwrap_or_else(|_| line.to_string());
                if expect_variant {
                    variant_url = Some(resolved);
                    break;
                } else {
                    segments.push(resolved);
                }
            }

            if let Some(v_url) = variant_url {
                return self.resolve_hls_segments(&v_url, depth + 1).await;
            }
            Ok(segments)
        })
    }
}

fn is_hls_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains(".m3u8")
}

fn guess_extension(url: &str) -> Option<&str> {
    let path = url.split('?').next()?;
    let ext = path.rsplit('.').next()?;
    if (2..=5).contains(&ext.len()) && ext.chars().all(|c| c.is_ascii_alphanumeric()) {
        Some(ext)
    } else {
        None
    }
}

fn sanitize_name(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(40)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hls_detection_and_ext() {
        assert!(is_hls_url("https://cdn.example.com/stream/index.m3u8?token=abc"));
        assert!(!is_hls_url("https://cdn.example.com/movie.mkv"));
        assert_eq!(guess_extension("https://cdn.example.com/movie.mkv?a=1"), Some("mkv"));
    }
}
