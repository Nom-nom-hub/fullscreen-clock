//! File exports and imported assets. Exports go to Documents/FullscreenClock/Exports.
//! Imported assets go to <app data>/assets and are tracked in the `assets` table.
//! Large binaries are never stored inside SQLite.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};

use crate::state::{lock_err, AppState};

/// Keep only safe characters. Prevent path traversal and absolute paths.
pub fn sanitize_file_name(name: &str, fallback: &str) -> String {
    let mut cleaned: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .collect();
    while cleaned.contains("..") {
        cleaned = cleaned.replace("..", "_");
    }
    let trimmed = cleaned.trim().trim_matches('.');
    let cleaned = truncate_keeping_extension(trimmed, 120);
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned
    }
}

/// Truncate to at most `max` characters without dropping a short file extension.
fn truncate_keeping_extension(name: &str, max: usize) -> String {
    if name.chars().count() <= max {
        return name.to_string();
    }
    let path = std::path::Path::new(name);
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
    let stem = path.file_stem().and_then(|e| e.to_str()).unwrap_or(name);
    if ext.is_empty() || ext.chars().count() + 1 >= max {
        return name.chars().take(max).collect();
    }
    let keep = max - ext.chars().count() - 1;
    let short: String = stem.chars().take(keep).collect();
    format!("{}.{}", short.trim_end_matches('.'), ext)
}

fn unique_path(dir: &PathBuf, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }
    let path = std::path::Path::new(name);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
    for i in 2..10_000 {
        let next = if ext.is_empty() {
            format!("{stem}-{i}")
        } else {
            format!("{stem}-{i}.{ext}")
        };
        let candidate = dir.join(next);
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem}-{}.{}", timestamp_ms(), ext))
}

fn timestamp_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

static ASSET_SEQ: AtomicU64 = AtomicU64::new(0);

/// Unique id per saved asset, so two saves in the same millisecond never overwrite each other.
pub fn next_asset_id() -> String {
    let seq = ASSET_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("asset-{}-{}", timestamp_ms(), seq)
}

/// Write a text export (design JSON or backup bundle) to the Exports folder.
#[tauri::command]
pub fn write_export(app: AppHandle, filename: String, contents: String) -> Result<String, String> {
    // Portable design exports can carry a 48 MB video (about 64 MB as base64) plus design data.
    if contents.len() > 74_000_000 {
        return Err("Export is too large (max 72 MB).".to_string());
    }
    let safe = sanitize_file_name(&filename, "export.json");
    let base = app
        .path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("Could not find the Documents folder: {e}"))?;
    let dir = base.join("FullscreenClock").join("Exports");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create the export folder: {e}"))?;
    let path = unique_path(&dir, &safe);
    std::fs::write(&path, contents.as_bytes()).map_err(|e| format!("Could not write the export: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Result of saving a local asset (image, video or font) in the app data folder.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAsset {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub file_name: String,
    pub file_path: String,
}

/// Classify an asset by extension. Shared by save_asset and its unit test.
pub fn asset_kind(ext: &str) -> Option<&'static str> {
    match ext {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "avif" | "svg" => Some("image"),
        "mp4" | "webm" | "mov" => Some("video"),
        "ttf" | "otf" | "woff" | "woff2" => Some("font"),
        _ => None,
    }
}

/// Save an imported image, video or font as a file in the app assets folder.
#[tauri::command]
pub fn save_asset(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    data_base64: String,
) -> Result<SavedAsset, String> {
    const MAX_BYTES: usize = 64 * 1024 * 1024;
    // Accept plain base64 or a data URL and use the payload part.
    let payload = data_base64.rsplit(',').next().unwrap_or("").trim();
    let decoded = STANDARD
        .decode(payload)
        .map_err(|_| "Asset data is not valid base64.".to_string())?;
    if decoded.is_empty() {
        return Err("Asset is empty.".to_string());
    }
    if decoded.len() > MAX_BYTES {
        return Err("Asset is larger than 64 MB.".to_string());
    }
    let safe_name = sanitize_file_name(&name, "asset.bin");
    let ext = std::path::Path::new(&safe_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let kind = asset_kind(&ext).ok_or_else(|| "Unsupported asset type. Use an image, video or font file.".to_string())?;
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let dir = data_dir.join("assets");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create the assets folder: {e}"))?;
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    // Pick an id that is free both on disk and in the database before writing anything.
    let (id, file_name, file_path) = loop {
        let id = next_asset_id();
        let file_name = format!("{id}_{safe_name}");
        let file_path = dir.join(&file_name);
        let used: i64 = conn
            .query_row("SELECT COUNT(*) FROM assets WHERE id = ?1", [&id], |row| row.get(0))
            .unwrap_or(0);
        if used == 0 && !file_path.exists() {
            break (id, file_name, file_path);
        }
    };
    std::fs::write(&file_path, &decoded).map_err(|e| format!("Could not write the asset: {e}"))?;
    let file_path_str = file_path.to_string_lossy().to_string();
    if let Err(e) = conn.execute(
        "INSERT INTO assets (id, name, kind, file_path, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![&id, &safe_name, kind, &file_path_str, chrono::Utc::now().to_rfc3339()],
    ) {
        // Do not leave an unregistered file behind if recording its metadata fails.
        let _ = std::fs::remove_file(&file_path);
        return Err(format!("Could not record the asset: {e}"));
    }
    Ok(SavedAsset {
        id,
        name: safe_name,
        kind: kind.to_string(),
        file_name,
        file_path: file_path_str,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asset_kind_accepts_images_videos_and_fonts_only() {
        assert_eq!(asset_kind("mp4"), Some("video"));
        assert_eq!(asset_kind("webm"), Some("video"));
        assert_eq!(asset_kind("mov"), Some("video"));
        assert_eq!(asset_kind("png"), Some("image"));
        assert_eq!(asset_kind("woff2"), Some("font"));
        assert_eq!(asset_kind("exe"), None);
        assert_eq!(asset_kind(""), None);
    }

    #[test]
    fn asset_ids_are_unique_within_the_same_millisecond() {
        let mut ids = std::collections::HashSet::new();
        for _ in 0..200 {
            assert!(ids.insert(next_asset_id()), "asset id must be unique");
        }
        assert!(ids.iter().all(|id| id.starts_with("asset-")));
    }

    #[test]
    fn sanitize_file_name_blocks_traversal_and_keeps_extension() {
        let a = sanitize_file_name("../../my clip.mp4", "asset.bin");
        assert!(!a.contains(".."));
        assert!(!a.contains('/'));
        assert!(!a.contains('\\'));
        assert!(a.ends_with(".mp4"));
        assert!(a.contains("my clip"));
        let b = sanitize_file_name("..\\evil.webm", "asset.bin");
        assert!(!b.contains(".."));
        assert!(!b.contains('/'));
        assert!(!b.contains('\\'));
        assert!(b.ends_with(".webm"));
        let c = sanitize_file_name("...", "asset.bin");
        assert!(!c.is_empty());
        assert!(!c.contains(".."));
        let long = format!("{}.mp4", "a".repeat(140));
        let d = sanitize_file_name(&long, "asset.bin");
        assert!(d.ends_with(".mp4"), "long video names keep their extension");
        assert!(d.chars().count() <= 120);
    }
}
