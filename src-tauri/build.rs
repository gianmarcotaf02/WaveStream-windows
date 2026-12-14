use std::collections::HashMap;
use std::fs;
use std::path::Path;

fn load_env_file(path: &Path) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(content) = fs::read_to_string(path) {
        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some((k, v)) = line.split_once('=') {
                let key = k.trim().to_string();
                let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
                map.insert(key, val);
            }
        }
    }
    map
}

fn main() {
    let manifest_dir = std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".to_string());
    let env_path = Path::new(&manifest_dir).join("..").join(".env");
    println!("cargo:rerun-if-changed={}", env_path.display());

    let env_map = load_env_file(&env_path);
    for key in ["OPENROUTER_API_KEY", "OPENSUBTITLES_API_KEY"] {
        let val = env_map
            .get(key)
            .cloned()
            .or_else(|| std::env::var(key).ok())
            .unwrap_or_default();
        println!("cargo:rustc-env={}={}", key, val);
    }

    tauri_build::build();
}
