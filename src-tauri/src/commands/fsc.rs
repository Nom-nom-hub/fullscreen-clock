//! `.fsc` share files: read a path passed by Windows, queue it for the main window,
//! and write a marketplace submission folder. Files are data only; nothing is executed.

use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::commands::filesystem::sanitize_file_name;
use crate::state::{AppState, PendingFscOpen};

const MAX_FSC_BYTES: u64 = 72_000_000;
const MAX_PREVIEW_BYTES: usize = 10 * 1024 * 1024;

/// Pick the first `.fsc` path from command-line arguments (argv[0] is the executable).
pub fn find_fsc_arg(args: &[String]) -> Option<String> {
    for arg in args.iter().skip(1) {
        let clean = arg.trim().trim_matches('"');
        if clean.is_empty() || clean.starts_with('-') {
            continue;
        }
        if clean.to_ascii_lowercase().ends_with(".fsc") {
            return Some(clean.to_string());
        }
    }
    None
}

/// Store a `.fsc` path for the main window and try a live event. If the window is not
/// ready yet, the startup handshake takes the stored path instead.
pub fn queue_fsc_open(app: &AppHandle, path: String) {
    let state = app.state::<AppState>();
    let seq = state.fsc_request_seq.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let request = PendingFscOpen { path, seq };
    if let Ok(mut guard) = state.pending_fsc_file.lock() {
        *guard = Some(request.clone());
    }
    let _ = app.emit_to("main", "open-fsc", request);
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FscFileContent {
    pub name: String,
    pub path: String,
    pub text: String,
    pub size: u64,
}

/// Read a `.fsc` file chosen by Windows. Only `.fsc` text up to 72 MB is accepted.
#[tauri::command]
pub fn read_fsc_file(path: String) -> Result<FscFileContent, String> {
    let p = PathBuf::from(path.trim());
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "fsc" {
        return Err("This is not a .fsc share file. Use a Fullscreen Clock .fsc file from the Library → Share button.".to_string());
    }
    let meta = std::fs::metadata(&p).map_err(|_| "The .fsc file could not be found or opened.".to_string())?;
    if !meta.is_file() {
        return Err("The .fsc path is not a file.".to_string());
    }
    let size = meta.len();
    if size == 0 {
        return Err("This .fsc file is empty. Ask for a fresh copy.".to_string());
    }
    if size > MAX_FSC_BYTES {
        return Err("This .fsc file is too large (max 72 MB). Ask for a smaller share file.".to_string());
    }
    let bytes = std::fs::read(&p).map_err(|_| "The .fsc file could not be read.".to_string())?;
    let text = String::from_utf8(bytes).map_err(|_| "This .fsc file is damaged: it is not readable text.".to_string())?;
    let name = p
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("share.fsc")
        .to_string();
    Ok(FscFileContent {
        name,
        path: p.to_string_lossy().to_string(),
        text,
        size,
    })
}

/// Reads and clears the stored `.fsc` request (startup handshake).
#[tauri::command]
pub fn take_pending_fsc_file(state: State<'_, AppState>) -> Option<PendingFscOpen> {
    state.pending_fsc_file.lock().ok().and_then(|mut guard| guard.take())
}

/// Clears the stored `.fsc` request after a live event delivered it.
#[tauri::command]
pub fn clear_pending_fsc_file(state: State<'_, AppState>, seq: Option<u64>) {
    if let Ok(mut guard) = state.pending_fsc_file.lock() {
        match seq {
            Some(seq) => {
                if guard.as_ref().map(|request| request.seq <= seq).unwrap_or(false) {
                    *guard = None;
                }
            }
            None => *guard = None,
        }
    }
}

fn is_png(bytes: &[u8]) -> bool {
    bytes.len() >= 8
        && bytes[0] == 0x89
        && bytes[1] == 0x50
        && bytes[2] == 0x4e
        && bytes[3] == 0x47
        && bytes[4] == 0x0d
        && bytes[5] == 0x0a
        && bytes[6] == 0x1a
        && bytes[7] == 0x0a
}

/// Write Documents/FullscreenClock/Marketplace/<id>/designs/<id>.json and preview.png.
#[tauri::command]
pub fn write_marketplace_package(
    app: AppHandle,
    folder_name: String,
    package_file_name: String,
    package_json: String,
    preview_base64: String,
) -> Result<String, String> {
    if package_json.len() > 1_000_000 {
        return Err("The design package is too large (max 1 MB).".to_string());
    }
    let folder = sanitize_file_name(&folder_name, "design");
    let file_name = sanitize_file_name(&package_file_name, "design.json");
    if !file_name.to_ascii_lowercase().ends_with(".json") {
        return Err("The package file name must end in .json.".to_string());
    }
    let payload = preview_base64.rsplit(',').next().unwrap_or("").trim();
    let png = STANDARD
        .decode(payload)
        .map_err(|_| "The preview image is not valid PNG data.".to_string())?;
    if png.is_empty() || png.len() > MAX_PREVIEW_BYTES {
        return Err("The preview image is empty or larger than 10 MB.".to_string());
    }
    if !is_png(&png) {
        return Err("The preview image is not a PNG file.".to_string());
    }
    let base = app
        .path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("Could not find the Documents folder: {e}"))?;
    let dir = base.join("FullscreenClock").join("Marketplace").join(&folder);
    let designs_dir = dir.join("designs");
    std::fs::create_dir_all(&designs_dir).map_err(|e| format!("Could not create the submission folder: {e}"))?;
    std::fs::write(designs_dir.join(&file_name), package_json.as_bytes())
        .map_err(|e| format!("Could not write the design package: {e}"))?;
    std::fs::write(dir.join("preview.png"), &png).map_err(|e| format!("Could not write the preview image: {e}"))?;
    Ok(dir.to_string_lossy().to_string())
}

/// True when the path has the `.fsc` extension (case-insensitive).
pub fn has_fsc_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("fsc"))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_fsc_argument_and_skips_executable_and_flags() {
        let args = vec![
            "C:\\Program Files\\Fullscreen Clock\\Fullscreen Clock.exe".to_string(),
            "--background".to_string(),
            "C:\\Users\\Teck\\Downloads\\Night Clock.fsc".to_string(),
        ];
        assert_eq!(find_fsc_arg(&args), Some("C:\\Users\\Teck\\Downloads\\Night Clock.fsc".to_string()));
        assert_eq!(find_fsc_arg(&["app.exe".to_string(), "other.json".to_string()]), None);
        assert_eq!(find_fsc_arg(&["app.exe".to_string(), "\"C:\\a\\b.FSC\"".to_string()]), Some("C:\\a\\b.FSC".to_string()));
    }

    #[test]
    fn fsc_extension_check_is_case_insensitive() {
        assert!(has_fsc_extension(Path::new("Night.fsc")));
        assert!(has_fsc_extension(Path::new("NIGHT.FSC")));
        assert!(!has_fsc_extension(Path::new("Night.json")));
        assert!(!has_fsc_extension(Path::new("fsc")));
    }

    #[test]
    fn png_signature_is_checked() {
        let png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0];
        assert!(is_png(&png));
        assert!(!is_png(b"not a png"));
    }
}
