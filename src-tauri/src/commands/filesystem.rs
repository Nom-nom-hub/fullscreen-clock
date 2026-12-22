//! File exports and imported assets. Exports go to Documents/FullscreenClock/Exports.
//! Imported assets go to <app data>/assets and are tracked in the `assets` table.
//! Large binaries are never stored inside SQLite.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::path::PathBuf;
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
    let cleaned: String = cleaned
        .trim()
        .trim_matches('.')
        .chars()
        .take(120)
        .collect::<String>()
        .trim()
        .to_string();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned
    }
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

/// Write a text export (design JSON or backup bundle) to the Exports folder.
#[tauri::command]
pub fn write_export(app: AppHandle, filename: String, contents: String) -> Result<String, String> {
    if contents.len() > 64 * 1024 * 1024 {
        return Err("Export is too large (max 64 MB).".to_string());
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

/// Save an imported image, video or font as a file in the app assets folder.
#[tauri::command]
pub fn save_asset(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    data_base64: String,
) -> Result<String, String> {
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
    let kind = match ext.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "avif" | "svg" => "image",
        "mp4" | "webm" | "mov" => "video",
        "ttf" | "otf" | "woff" | "woff2" => "font",
        _ => return Err("Unsupported asset type. Use an image, video or font file.".to_string()),
    };
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let dir = data_dir.join("assets");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not create the assets folder: {e}"))?;
    let id = format!("asset-{}", timestamp_ms());
    let file_path = dir.join(format!("{id}_{safe_name}"));
    std::fs::write(&file_path, &decoded).map_err(|e| format!("Could not write the asset: {e}"))?;
    let file_path_str = file_path.to_string_lossy().to_string();
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    conn.execute(
        "INSERT INTO assets (id, name, kind, file_path, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        rusqlite::params![id, safe_name, kind, file_path_str, chrono::Utc::now().to_rfc3339()],
    )
    .map_err(|e| format!("Could not record the asset: {e}"))?;
    Ok(file_path_str)
}
