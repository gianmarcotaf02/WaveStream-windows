use std::path::{Path, PathBuf};
use std::time::Duration;

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;
use tokio::io::AsyncWriteExt;

const SETUP_FILENAME: &str = "WaveStream-Setup.exe";

#[derive(Debug, Error)]
pub enum UpdateError {
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    InvalidData(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateInfo {
    pub version_code: i64,
    pub version_name: String,
    pub changelog: String,
    pub force_update: bool,
    pub download_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum UpdateCheckResult {
    NoUpdateAvailable,
    UpdateAvailable { info: UpdateInfo },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
}

#[derive(Clone)]
pub struct WindowsUpdateManager {
    http: Client,
    updates_dir: PathBuf,
}

impl WindowsUpdateManager {
    pub fn new(updates_dir: PathBuf) -> Self {
        let http = Client::builder()
            .timeout(Duration::from_secs(600))
            .connect_timeout(Duration::from_secs(20))
            .user_agent("WaveStream/1.0")
            .build()
            .unwrap_or_else(|_| Client::new());
        Self { http, updates_dir }
    }

    pub fn installed_version_code(&self) -> i64 {
        crate::config::VERSION_CODE
    }

    pub fn installed_version_name(&self) -> &'static str {
        crate::config::VERSION_NAME
    }

    pub async fn check_for_update(&self) -> Result<UpdateCheckResult, UpdateError> {
        match self.check_rtdb().await {
            Ok(Some(res)) => Ok(res),
            Ok(None) | Err(_) => self.check_github_release().await,
        }
    }

    async fn check_rtdb(&self) -> Result<Option<UpdateCheckResult>, UpdateError> {
        let url = format!(
            "{}/{}.json",
            crate::config::RTDB_URL.trim_end_matches('/'),
            crate::config::UPDATE_NODE
        );
        let resp = self
            .http
            .get(&url)
            .header("Accept", "application/json")
            .send()
            .await?;

        if !resp.status().is_success() {
            return Err(UpdateError::InvalidData(format!(
                "HTTP {} durante la verifica aggiornamenti",
                resp.status().as_u16()
            )));
        }

        let json: Value = resp.json().await?;
        if json.is_null() {
            return Ok(None);
        }

        let version_code = json
            .get("version_code")
            .and_then(|v| {
                v.as_i64()
                    .or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok()))
            })
            .unwrap_or(0);
        let version_name = json
            .get("version_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let changelog = json
            .get("changelog")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let force_update = json
            .get("force_update")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let download_url = json
            .get("download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        if version_code <= self.installed_version_code() {
            return Ok(Some(UpdateCheckResult::NoUpdateAvailable));
        }
        if download_url.is_empty() {
            return Err(UpdateError::InvalidData(
                "URL download non configurato".to_string(),
            ));
        }

        Ok(Some(UpdateCheckResult::UpdateAvailable {
            info: UpdateInfo {
                version_code,
                version_name,
                changelog,
                force_update,
                download_url,
            },
        }))
    }

    async fn check_github_release(&self) -> Result<UpdateCheckResult, UpdateError> {
        let url = format!(
            "https://api.github.com/repos/{}/releases/latest",
            crate::config::GITHUB_REPO
        );
        let resp = self
            .http
            .get(&url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await?;

        if !resp.status().is_success() {
            return Ok(UpdateCheckResult::NoUpdateAvailable);
        }

        let json: Value = resp.json().await?;
        let tag = json
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .trim_start_matches('v')
            .to_string();
        if tag.is_empty() || !is_newer_semver(&tag, self.installed_version_name()) {
            return Ok(UpdateCheckResult::NoUpdateAvailable);
        }

        let download_url = json
            .get("assets")
            .and_then(|v| v.as_array())
            .and_then(|arr| {
                arr.iter().find_map(|asset| {
                    let name = asset.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    if name.ends_with(".exe") {
                        asset
                            .get("browser_download_url")
                            .and_then(|u| u.as_str())
                            .map(|s| s.to_string())
                    } else {
                        None
                    }
                })
            })
            .unwrap_or_default();

        if download_url.is_empty() {
            return Ok(UpdateCheckResult::NoUpdateAvailable);
        }

        let changelog = json
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        Ok(UpdateCheckResult::UpdateAvailable {
            info: UpdateInfo {
                version_code: self.installed_version_code() + 1,
                version_name: tag,
                changelog,
                force_update: false,
                download_url,
            },
        })
    }

    pub async fn download_installer<F>(
        &self,
        download_url: &str,
        mut on_progress: F,
    ) -> Result<PathBuf, UpdateError>
    where
        F: FnMut(DownloadProgress),
    {
        tokio::fs::create_dir_all(&self.updates_dir).await?;
        let dest_path = self.updates_dir.join(SETUP_FILENAME);
        let temp_path = self.updates_dir.join(format!("{SETUP_FILENAME}.part"));

        let mut resp = self.http.get(download_url).send().await?;
        if !resp.status().is_success() {
            return Err(UpdateError::InvalidData(format!(
                "Download fallito: HTTP {}",
                resp.status().as_u16()
            )));
        }

        let total_bytes = resp.content_length();
        let mut file = tokio::fs::File::create(&temp_path).await?;
        let mut downloaded: u64 = 0;

        while let Some(chunk) = resp.chunk().await? {
            file.write_all(&chunk).await?;
            downloaded += chunk.len() as u64;
            let percent = total_bytes
                .filter(|&t| t > 0)
                .map(|t| ((downloaded * 100) / t).min(100) as u8);
            on_progress(DownloadProgress {
                downloaded_bytes: downloaded,
                total_bytes,
                percent,
            });
        }
        file.flush().await?;
        drop(file);

        if dest_path.exists() {
            let _ = tokio::fs::remove_file(&dest_path).await;
        }
        tokio::fs::rename(&temp_path, &dest_path).await?;
        Ok(dest_path)
    }

    pub fn launch_installer(installer_path: &Path) -> Result<(), UpdateError> {
        if !installer_path.exists() {
            return Err(UpdateError::InvalidData(
                "File installer non trovato".to_string(),
            ));
        }
        let args = build_installer_args(has_desktop_shortcut());
        let mut cmd = std::process::Command::new(installer_path);
        cmd.args(args);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        cmd.spawn()?;
        Ok(())
    }
}

fn has_desktop_shortcut() -> bool {
    let user_desktop = std::env::var_os("USERPROFILE")
        .map(|p| PathBuf::from(p).join("Desktop").join("WaveStream.lnk"));
    let public_desktop = std::env::var_os("PUBLIC")
        .map(|p| PathBuf::from(p).join("Desktop").join("WaveStream.lnk"));
    user_desktop.is_some_and(|p| p.exists()) || public_desktop.is_some_and(|p| p.exists())
}

fn build_installer_args(keep_desktop_shortcut: bool) -> Vec<&'static str> {
    if keep_desktop_shortcut {
        vec!["/S", "/UPDATE", "/R"]
    } else {
        vec!["/S", "/UPDATE", "/R", "/NS"]
    }
}

fn is_newer_semver(candidate: &str, current: &str) -> bool {
    let parse = |s: &str| -> Vec<u64> {
        s.split('.')
            .map(|p| p.trim().parse::<u64>().unwrap_or(0))
            .collect()
    };
    let a = parse(candidate);
    let b = parse(current);
    let len = a.len().max(b.len());
    for i in 0..len {
        let av = *a.get(i).unwrap_or(&0);
        let bv = *b.get(i).unwrap_or(&0);
        if av != bv {
            return av > bv;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_version_comparison() {
        let mgr = WindowsUpdateManager::new(PathBuf::from("."));
        assert!(mgr.installed_version_code() >= 1);
        assert!(is_newer_semver("1.0.1", "1.0.0"));
        assert!(!is_newer_semver("1.0.0", "1.0.0"));
    }

    #[test]
    fn test_installer_args_preserve_desktop_shortcut_choice() {
        let with_shortcut = build_installer_args(true);
        assert_eq!(with_shortcut, vec!["/S", "/UPDATE", "/R"]);

        let without_shortcut = build_installer_args(false);
        assert_eq!(without_shortcut, vec!["/S", "/UPDATE", "/R", "/NS"]);
    }
}
