use std::collections::HashMap;
use std::ffi::c_void;
use std::fs;
use std::path::{Path, PathBuf};
use std::ptr;

use anyhow::{Context, Result};
use windows_sys::Win32::Foundation::LocalFree;
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

pub struct WindowsDpapi;

impl WindowsDpapi {
    pub fn protect(plaintext: &[u8]) -> Result<Vec<u8>> {
        if plaintext.is_empty() {
            return Ok(Vec::new());
        }
        let mut in_data = plaintext.to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: in_data.len() as u32,
            pbData: in_data.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };

        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };

        if ok == 0 {
            return Err(std::io::Error::last_os_error()).context("CryptProtectData failed");
        }

        let protected = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let vec = slice.to_vec();
            LocalFree(out_blob.pbData as *mut c_void);
            vec
        };

        Ok(protected)
    }

    pub fn unprotect(ciphertext: &[u8]) -> Result<Vec<u8>> {
        if ciphertext.is_empty() {
            return Ok(Vec::new());
        }
        let mut in_data = ciphertext.to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: in_data.len() as u32,
            pbData: in_data.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: ptr::null_mut(),
        };

        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };

        if ok == 0 {
            return Err(std::io::Error::last_os_error()).context("CryptUnprotectData failed");
        }

        let plaintext = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let vec = slice.to_vec();
            LocalFree(out_blob.pbData as *mut c_void);
            vec
        };

        Ok(plaintext)
    }
}

pub struct SecretsStore {
    path: PathBuf,
    secrets: HashMap<String, String>,
}

impl SecretsStore {
    pub fn load(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        if !path.exists() {
            return Ok(Self {
                path,
                secrets: HashMap::new(),
            });
        }
        let encrypted = fs::read(&path).context("failed to read secrets.bin")?;
        if encrypted.is_empty() {
            return Ok(Self {
                path,
                secrets: HashMap::new(),
            });
        }
        let decrypted = WindowsDpapi::unprotect(&encrypted)?;
        let secrets: HashMap<String, String> =
            serde_json::from_slice(&decrypted).context("failed to parse decrypted secrets")?;
        Ok(Self { path, secrets })
    }

    pub fn get(&self, key: &str) -> Option<String> {
        self.secrets.get(key).cloned()
    }

    pub fn set(&mut self, key: &str, value: Option<&str>) -> Result<()> {
        match value {
            Some(v) if !v.is_empty() => {
                self.secrets.insert(key.to_string(), v.to_string());
            }
            _ => {
                self.secrets.remove(key);
            }
        }
        self.save()
    }

    fn save(&self) -> Result<()> {
        if let Some(parent) = self.path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
        let json = serde_json::to_vec(&self.secrets)?;
        let encrypted = WindowsDpapi::protect(&json)?;
        let tmp_path = self.path.with_extension("bin.tmp");
        fs::write(&tmp_path, &encrypted)?;
        if self.path.exists() {
            let _ = fs::remove_file(&self.path);
        }
        fs::rename(&tmp_path, &self.path)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_roundtrip() {
        let secret = b"tmdb_secret_key_12345_wave";
        let encrypted = WindowsDpapi::protect(secret).expect("protect");
        assert_ne!(encrypted.as_slice(), secret);
        let decrypted = WindowsDpapi::unprotect(&encrypted).expect("unprotect");
        assert_eq!(decrypted.as_slice(), secret);
    }

    #[test]
    fn secrets_store_roundtrip() {
        let dir = std::env::temp_dir().join(format!("ws_dpapi_{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("secrets.bin");

        let mut store = SecretsStore::load(&path).unwrap();
        store.set("tmdb_api_key", Some("abc123")).unwrap();
        store.set("omdb_api_key", Some("xyz789")).unwrap();

        let reloaded = SecretsStore::load(&path).unwrap();
        assert_eq!(reloaded.get("tmdb_api_key").as_deref(), Some("abc123"));
        assert_eq!(reloaded.get("omdb_api_key").as_deref(), Some("xyz789"));

        let _ = fs::remove_dir_all(&dir);
    }
}
