use std::fs;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct AppPaths {
    pub root_dir: PathBuf,
    pub db_file: PathBuf,
    pub prefs_file: PathBuf,
    pub secrets_file: PathBuf,
    pub api_cache_dir: PathBuf,
    pub subtitles_dir: PathBuf,
    pub downloads_dir: PathBuf,
    pub backups_dir: PathBuf,
    pub updates_dir: PathBuf,
    pub logs_dir: PathBuf,
}

impl AppPaths {
    pub fn new() -> Self {
        let base = std::env::var("LOCALAPPDATA")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| std::env::var("USERPROFILE").ok())
            .unwrap_or_else(|| ".".to_string());
        Self::from_root(PathBuf::from(base).join("WaveStream"))
    }

    pub fn from_root(root_dir: PathBuf) -> Self {
        Self {
            db_file: root_dir.join("wavestream.db"),
            prefs_file: root_dir.join("prefs.json"),
            secrets_file: root_dir.join("secrets.bin"),
            api_cache_dir: root_dir.join("api_cache"),
            subtitles_dir: root_dir.join("subtitles"),
            downloads_dir: root_dir.join("downloads"),
            backups_dir: root_dir.join("backups"),
            updates_dir: root_dir.join("updates"),
            logs_dir: root_dir.join("logs"),
            root_dir,
        }
    }

    pub fn ensure_all(&self) -> std::io::Result<()> {
        fs::create_dir_all(&self.root_dir)?;
        fs::create_dir_all(&self.api_cache_dir)?;
        fs::create_dir_all(&self.subtitles_dir)?;
        fs::create_dir_all(&self.downloads_dir)?;
        fs::create_dir_all(&self.backups_dir)?;
        fs::create_dir_all(&self.updates_dir)?;
        fs::create_dir_all(&self.logs_dir)?;
        Ok(())
    }
}
