use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_CACHE_SIZE_BYTES: u64 = 50 * 1024 * 1024; // 50 MB

pub const TTL_SHORT_MS: i64 = 5 * 60 * 1000; // 5 minutes
pub const TTL_MEDIUM_MS: i64 = 60 * 60 * 1000; // 1 hour
pub const TTL_LONG_MS: i64 = 24 * 60 * 60 * 1000; // 1 day
pub const TTL_WEEK_MS: i64 = 7 * 24 * 60 * 60 * 1000; // 1 week

const CHANNEL_CACHE_SIZE: usize = 500;
const MOVIE_CACHE_SIZE: usize = 300;
const SERIES_CACHE_SIZE: usize = 200;
const CATEGORY_CACHE_SIZE: usize = 50;
pub const SESSION_CACHE_TTL_MS: i64 = 30 * 60 * 1000; // 30 minutes
pub const SESSION_CACHE_MAX_TTL_MS: i64 = 7 * 24 * 60 * 60 * 1000; // 7 days

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CacheEntry {
    data: String,
    timestamp: i64,
    ttl_ms: i64,
}

impl CacheEntry {
    fn is_expired(&self, now: i64) -> bool {
        now - self.timestamp > self.ttl_ms
    }
}

#[derive(Debug, thiserror::Error)]
pub enum CacheError {
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),
}

/// Persistent disk cache for API responses and metadata.
///
/// Features:
/// - MD5-hashed filenames inside `cache_dir` (e.g. `api_cache`)
/// - TTL-based expiration
/// - Max size limit (50 MB) with LRU eviction to 80%
/// - Atomic writes via `.tmp` + `rename`
#[derive(Debug, Clone)]
pub struct DiskCache {
    cache_dir: PathBuf,
    max_size_bytes: u64,
    write_lock: Arc<Mutex<()>>,
}

impl DiskCache {
    pub fn new(cache_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&cache_dir);
        Self {
            cache_dir,
            max_size_bytes: MAX_CACHE_SIZE_BYTES,
            write_lock: Arc::new(Mutex::new(())),
        }
    }

    pub fn with_max_size(cache_dir: PathBuf, max_size_bytes: u64) -> Self {
        let _ = fs::create_dir_all(&cache_dir);
        Self {
            cache_dir,
            max_size_bytes,
            write_lock: Arc::new(Mutex::new(())),
        }
    }

    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }

    pub fn key_hash(key: &str) -> String {
        let digest = md5::compute(key.as_bytes());
        format!("{:x}", digest)
    }

    fn file_for_key(&self, key: &str) -> PathBuf {
        self.cache_dir.join(Self::key_hash(key))
    }

    /// Store serializable data with a TTL in milliseconds.
    pub fn put<T: Serialize>(&self, key: &str, data: &T, ttl_ms: i64) -> Result<(), CacheError> {
        let _guard = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        fs::create_dir_all(&self.cache_dir)?;

        let data_json = serde_json::to_string(data)?;
        let entry = CacheEntry {
            data: data_json,
            timestamp: now_ms(),
            ttl_ms,
        };
        let entry_json = serde_json::to_string(&entry)?;

        let file = self.file_for_key(key);
        let temp_file = self.cache_dir.join(format!("{}.tmp", Self::key_hash(key)));

        fs::write(&temp_file, entry_json.as_bytes())?;
        fs::rename(&temp_file, &file)?;

        self.check_cache_size()?;
        Ok(())
    }

    /// Get cached data if present and not expired. Expired entries are deleted.
    pub fn get<T: DeserializeOwned>(&self, key: &str) -> Option<T> {
        let file = self.file_for_key(key);
        if !file.exists() {
            return None;
        }
        let raw = fs::read_to_string(&file).ok()?;
        let entry: CacheEntry = serde_json::from_str(&raw).ok()?;
        if entry.is_expired(now_ms()) {
            let _ = fs::remove_file(&file);
            return None;
        }
        serde_json::from_str(&entry.data).ok()
    }

    /// Get cached data even if expired (for offline mode). Returns `(data, is_stale)`.
    pub fn get_stale<T: DeserializeOwned>(&self, key: &str) -> Option<(T, bool)> {
        let file = self.file_for_key(key);
        if !file.exists() {
            return None;
        }
        let raw = fs::read_to_string(&file).ok()?;
        let entry: CacheEntry = serde_json::from_str(&raw).ok()?;
        let is_stale = entry.is_expired(now_ms());
        let data: T = serde_json::from_str(&entry.data).ok()?;
        Some((data, is_stale))
    }

    /// Check if cached data exists and is not expired.
    pub fn is_valid(&self, key: &str) -> bool {
        let file = self.file_for_key(key);
        if !file.exists() {
            return false;
        }
        let Ok(raw) = fs::read_to_string(&file) else {
            return false;
        };
        let Ok(entry) = serde_json::from_str::<CacheEntry>(&raw) else {
            return false;
        };
        !entry.is_expired(now_ms())
    }

    /// Remove a specific cache entry.
    pub fn remove(&self, key: &str) -> Result<(), CacheError> {
        let file = self.file_for_key(key);
        if file.exists() {
            fs::remove_file(file)?;
        }
        Ok(())
    }

    /// Clear all cache files.
    pub fn clear_all(&self) -> Result<(), CacheError> {
        let _guard = self.write_lock.lock().unwrap_or_else(|e| e.into_inner());
        if !self.cache_dir.exists() {
            return Ok(());
        }
        for entry in fs::read_dir(&self.cache_dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_file() {
                let _ = fs::remove_file(path);
            }
        }
        Ok(())
    }

    /// Get current cache size in bytes.
    pub fn get_cache_size(&self) -> u64 {
        let Ok(entries) = fs::read_dir(&self.cache_dir) else {
            return 0;
        };
        entries
            .filter_map(|e| e.ok())
            .filter_map(|e| e.metadata().ok())
            .filter(|m| m.is_file())
            .map(|m| m.len())
            .sum()
    }

    /// Get cache size formatted as a human-readable string.
    pub fn get_cache_size_formatted(&self) -> String {
        let bytes = self.get_cache_size();
        if bytes < 1024 {
            format!("{} B", bytes)
        } else if bytes < 1024 * 1024 {
            format!("{} KB", bytes / 1024)
        } else {
            format!("{} MB", bytes / (1024 * 1024))
        }
    }

    fn check_cache_size(&self) -> Result<(), CacheError> {
        let size = self.get_cache_size();
        if size > self.max_size_bytes {
            let target = (self.max_size_bytes * 80) / 100;
            let bytes_to_free = size.saturating_sub(target);
            self.evict_oldest(bytes_to_free)?;
        }
        Ok(())
    }

    fn evict_oldest(&self, bytes_to_free: u64) -> Result<(), CacheError> {
        let mut files: Vec<(PathBuf, u64, SystemTime)> = fs::read_dir(&self.cache_dir)?
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let path = e.path();
                let meta = e.metadata().ok()?;
                if !meta.is_file() {
                    return None;
                }
                let modified = meta.modified().unwrap_or(UNIX_EPOCH);
                Some((path, meta.len(), modified))
            })
            .collect();

        files.sort_by_key(|(_, _, modified)| *modified);

        let mut freed = 0u64;
        for (path, len, _) in files {
            if freed >= bytes_to_free {
                break;
            }
            if fs::remove_file(&path).is_ok() {
                freed += len;
            }
        }
        log::debug!("DiskCache evicted {} KB", freed / 1024);
        Ok(())
    }
}

/// Simple bounded LRU cache using a VecDeque + HashMap.
#[derive(Debug)]
struct BoundedLru<K, V> {
    capacity: usize,
    map: HashMap<K, V>,
    order: VecDeque<K>,
}

impl<K: Eq + std::hash::Hash + Clone, V: Clone> BoundedLru<K, V> {
    fn new(capacity: usize) -> Self {
        Self {
            capacity,
            map: HashMap::with_capacity(capacity),
            order: VecDeque::with_capacity(capacity),
        }
    }

    fn get(&mut self, key: &K) -> Option<V> {
        let val = self.map.get(key).cloned()?;
        self.order.retain(|k| k != key);
        self.order.push_back(key.clone());
        Some(val)
    }

    fn put(&mut self, key: K, value: V) {
        if self.map.contains_key(&key) {
            self.order.retain(|k| k != &key);
        } else if self.map.len() >= self.capacity {
            if let Some(oldest) = self.order.pop_front() {
                self.map.remove(&oldest);
            }
        }
        self.order.push_back(key.clone());
        self.map.insert(key, value);
    }

    fn clear(&mut self) {
        self.map.clear();
        self.order.clear();
    }
}

/// Optional L2 persistence trait for `ContentCache` session data (wired in Phase 2A).
pub trait SessionCacheStore: Send + Sync {
    fn get_session_entry(&self, key: &str) -> anyhow::Result<Option<(String, i64)>>;
    fn get_all_session_entries(&self) -> anyhow::Result<Vec<(String, String, i64)>>;
    fn put_session_entry(&self, key: &str, value_json: &str, updated_at: i64) -> anyhow::Result<()>;
    fn remove_session_entry(&self, key: &str) -> anyhow::Result<()>;
    fn clear_session_entries(&self) -> anyhow::Result<()>;
    fn prune_older_than(&self, threshold_ms: i64) -> anyhow::Result<()>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedItemMeta {
    pub id: i64,
    pub name: String,
    pub category: String,
    pub payload_json: String,
}

/// In-memory LRU + L1/L2 session cache for frequently accessed content.
pub struct ContentCache {
    channels: Mutex<BoundedLru<i64, CachedItemMeta>>,
    movies: Mutex<BoundedLru<i64, CachedItemMeta>>,
    series: Mutex<BoundedLru<i64, CachedItemMeta>>,
    channels_by_cat: Mutex<BoundedLru<String, Vec<CachedItemMeta>>>,
    movies_by_cat: Mutex<BoundedLru<String, Vec<CachedItemMeta>>>,
    series_by_cat: Mutex<BoundedLru<String, Vec<CachedItemMeta>>>,
    session_l1: RwLock<HashMap<String, (serde_json::Value, i64)>>,
    last_invalidation: RwLock<i64>,
    l2_store: Option<Arc<dyn SessionCacheStore>>,
}

impl Default for ContentCache {
    fn default() -> Self {
        Self::new(None)
    }
}

impl ContentCache {
    pub fn new(l2_store: Option<Arc<dyn SessionCacheStore>>) -> Self {
        Self {
            channels: Mutex::new(BoundedLru::new(CHANNEL_CACHE_SIZE)),
            movies: Mutex::new(BoundedLru::new(MOVIE_CACHE_SIZE)),
            series: Mutex::new(BoundedLru::new(SERIES_CACHE_SIZE)),
            channels_by_cat: Mutex::new(BoundedLru::new(CATEGORY_CACHE_SIZE)),
            movies_by_cat: Mutex::new(BoundedLru::new(CATEGORY_CACHE_SIZE)),
            series_by_cat: Mutex::new(BoundedLru::new(CATEGORY_CACHE_SIZE)),
            session_l1: RwLock::new(HashMap::new()),
            last_invalidation: RwLock::new(now_ms()),
            l2_store,
        }
    }

    // --- Channels ---
    pub fn get_channel(&self, id: i64) -> Option<CachedItemMeta> {
        self.channels.lock().ok()?.get(&id)
    }

    pub fn put_channel(&self, item: CachedItemMeta) {
        if let Ok(mut guard) = self.channels.lock() {
            guard.put(item.id, item);
        }
    }

    pub fn get_channels_by_category(&self, category: &str) -> Option<Vec<CachedItemMeta>> {
        self.channels_by_cat
            .lock()
            .ok()?
            .get(&category.to_string())
    }

    pub fn put_channels_by_category(&self, category: &str, items: Vec<CachedItemMeta>) {
        if let Ok(mut guard) = self.channels.lock() {
            for item in &items {
                guard.put(item.id, item.clone());
            }
        }
        if let Ok(mut guard) = self.channels_by_cat.lock() {
            guard.put(category.to_string(), items);
        }
    }

    // --- Movies ---
    pub fn get_movie(&self, id: i64) -> Option<CachedItemMeta> {
        self.movies.lock().ok()?.get(&id)
    }

    pub fn put_movie(&self, item: CachedItemMeta) {
        if let Ok(mut guard) = self.movies.lock() {
            guard.put(item.id, item);
        }
    }

    pub fn get_movies_by_category(&self, category: &str) -> Option<Vec<CachedItemMeta>> {
        self.movies_by_cat
            .lock()
            .ok()?
            .get(&category.to_string())
    }

    pub fn put_movies_by_category(&self, category: &str, items: Vec<CachedItemMeta>) {
        if let Ok(mut guard) = self.movies.lock() {
            for item in &items {
                guard.put(item.id, item.clone());
            }
        }
        if let Ok(mut guard) = self.movies_by_cat.lock() {
            guard.put(category.to_string(), items);
        }
    }

    // --- Series ---
    pub fn get_series(&self, id: i64) -> Option<CachedItemMeta> {
        self.series.lock().ok()?.get(&id)
    }

    pub fn put_series(&self, item: CachedItemMeta) {
        if let Ok(mut guard) = self.series.lock() {
            guard.put(item.id, item);
        }
    }

    pub fn get_series_by_category(&self, category: &str) -> Option<Vec<CachedItemMeta>> {
        self.series_by_cat
            .lock()
            .ok()?
            .get(&category.to_string())
    }

    pub fn put_series_by_category(&self, category: &str, items: Vec<CachedItemMeta>) {
        if let Ok(mut guard) = self.series.lock() {
            for item in &items {
                guard.put(item.id, item.clone());
            }
        }
        if let Ok(mut guard) = self.series_by_cat.lock() {
            guard.put(category.to_string(), items);
        }
    }

    // --- Invalidation ---
    pub fn invalidate_all(&self) {
        if let Ok(mut g) = self.channels.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.movies.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.series.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.channels_by_cat.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.movies_by_cat.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.series_by_cat.lock() {
            g.clear();
        }
        if let Ok(mut ts) = self.last_invalidation.write() {
            *ts = now_ms();
        }
    }

    pub fn invalidate_channels(&self) {
        if let Ok(mut g) = self.channels.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.channels_by_cat.lock() {
            g.clear();
        }
    }

    pub fn invalidate_movies(&self) {
        if let Ok(mut g) = self.movies.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.movies_by_cat.lock() {
            g.clear();
        }
    }

    pub fn invalidate_series(&self) {
        if let Ok(mut g) = self.series.lock() {
            g.clear();
        }
        if let Ok(mut g) = self.series_by_cat.lock() {
            g.clear();
        }
    }

    pub fn is_stale(&self, max_age_ms: i64) -> bool {
        let last = self.last_invalidation.read().map(|g| *g).unwrap_or(0);
        now_ms() - last > max_age_ms
    }

    // --- Home session cache (L1 + optional L2) ---
    pub fn get_home_session_data(&self, key: &str) -> Option<serde_json::Value> {
        let guard = self.session_l1.read().ok()?;
        guard.get(key).map(|(v, _)| v.clone())
    }

    pub fn get_home_session_timestamp(&self, key: &str) -> Option<i64> {
        let guard = self.session_l1.read().ok()?;
        guard.get(key).map(|(_, ts)| *ts)
    }

    pub fn is_session_data_stale(&self, key: &str, ttl_ms: i64) -> bool {
        let Some(ts) = self.get_home_session_timestamp(key) else {
            return true;
        };
        now_ms() - ts > ttl_ms
    }

    pub fn put_home_session_data(&self, key: &str, value: serde_json::Value) {
        let ts = now_ms();
        if let Ok(mut guard) = self.session_l1.write() {
            guard.insert(key.to_string(), (value.clone(), ts));
        }
        if let Some(store) = &self.l2_store {
            if let Ok(json) = serde_json::to_string(&value) {
                let _ = store.put_session_entry(key, &json, ts);
            }
        }
    }

    pub fn remove_home_session_data(&self, key: &str) {
        if let Ok(mut guard) = self.session_l1.write() {
            guard.remove(key);
        }
        if let Some(store) = &self.l2_store {
            let _ = store.remove_session_entry(key);
        }
    }

    pub fn clear_home_session_data(&self) {
        if let Ok(mut guard) = self.session_l1.write() {
            guard.clear();
        }
        if let Some(store) = &self.l2_store {
            let _ = store.clear_session_entries();
        }
    }

    pub fn load_session_data_from_db(&self) {
        let Some(store) = &self.l2_store else {
            return;
        };
        let threshold = now_ms() - SESSION_CACHE_MAX_TTL_MS;
        let _ = store.prune_older_than(threshold);
        if let Ok(entries) = store.get_all_session_entries() {
            if let Ok(mut guard) = self.session_l1.write() {
                for (key, value_json, updated_at) in entries {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&value_json) {
                        guard.insert(key, (val, updated_at));
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;
    use std::time::Duration;

    fn temp_cache_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "wavestream_cache_test_{}_{}",
            name,
            uuid::Uuid::new_v4()
        ));
        let _ = fs::create_dir_all(&dir);
        dir
    }

    #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
    struct SamplePayload {
        id: i32,
        title: String,
    }

    #[test]
    fn test_disk_cache_put_get_and_expiry() {
        let dir = temp_cache_dir("put_get");
        let cache = DiskCache::new(dir.clone());

        let payload = SamplePayload {
            id: 42,
            title: "Matrix".to_string(),
        };
        cache.put("movie:42", &payload, 5_000).unwrap();
        assert!(cache.is_valid("movie:42"));

        let loaded: Option<SamplePayload> = cache.get("movie:42");
        assert_eq!(loaded, Some(payload.clone()));

        // Expired entry
        cache.put("movie:expired", &payload, -1).unwrap();
        assert!(!cache.is_valid("movie:expired"));
        let stale: Option<(SamplePayload, bool)> = cache.get_stale("movie:expired");
        assert_eq!(stale, Some((payload, true)));
        let expired_get: Option<SamplePayload> = cache.get("movie:expired");
        assert_eq!(expired_get, None);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_disk_cache_lru_eviction() {
        let dir = temp_cache_dir("evict");
        let cache = DiskCache::with_max_size(dir.clone(), 500);

        let big_str = "x".repeat(200);
        cache.put("k1", &big_str, TTL_LONG_MS).unwrap();
        thread::sleep(Duration::from_millis(20));
        cache.put("k2", &big_str, TTL_LONG_MS).unwrap();
        thread::sleep(Duration::from_millis(20));
        cache.put("k3", &big_str, TTL_LONG_MS).unwrap();

        assert!(cache.get_cache_size() <= 500);
        // Oldest key should be evicted
        assert_eq!(cache.get::<String>("k1"), None);
        assert!(cache.get::<String>("k3").is_some());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_content_cache_session_and_invalidation() {
        let cache = ContentCache::default();
        cache.put_home_session_data("hero_movies", serde_json::json!({"count": 5}));
        assert_eq!(
            cache.get_home_session_data("hero_movies"),
            Some(serde_json::json!({"count": 5}))
        );
        assert!(!cache.is_session_data_stale("hero_movies", SESSION_CACHE_TTL_MS));

        cache.clear_home_session_data();
        assert!(cache.get_home_session_data("hero_movies").is_none());
        assert!(cache.is_session_data_stale("hero_movies", SESSION_CACHE_TTL_MS));
    }
}
