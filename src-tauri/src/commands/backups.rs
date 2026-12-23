//! Automatic JSON backups of the app state (designs, settings, alarms, collections, favorites).
//! Backups are plain JSON files in `<app data>/backups/`, named `backup-<unix millis>-<reason>.json`.

use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupMeta {
    pub id: String,
    pub created_at: String,
    pub reason: String,
    pub designs: usize,
    pub size: u64,
}

fn backups_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not find the app data folder: {e}"))?
        .join("backups");
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create the backup folder: {e}"))?;
    Ok(dir)
}

fn sanitize_reason(reason: &str) -> String {
    let clean: String = reason
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == '-')
        .take(24)
        .collect();
    if clean.is_empty() {
        "auto".to_string()
    } else {
        clean
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 96
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

fn rfc3339(time: SystemTime) -> String {
    let dt: chrono::DateTime<chrono::Utc> = time.into();
    dt.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

fn reason_from_id(id: &str) -> String {
    id.splitn(3, '-').nth(2).unwrap_or("auto").to_string()
}

fn design_count(value: &serde_json::Value) -> usize {
    value
        .get("designs")
        .and_then(|v| v.as_array())
        .map(|a| a.len())
        .unwrap_or(0)
}

/// Keep only the newest backups within both the count limit and the total size limit.
/// The newest file is always kept. Prune errors are ignored.
fn prune(dir: &PathBuf, keep: usize, max_total_bytes: u64) {
    let mut entries: Vec<(String, u64)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            let id = name.strip_suffix(".json").filter(|id| valid_id(id))?.to_string();
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            Some((id, size))
        })
        .collect();
    // Ids start with backup-<unix millis>- so a descending sort is newest first.
    entries.sort_by(|a, b| b.0.cmp(&a.0));
    let keep = keep.max(1);
    let mut kept = 0usize;
    let mut total = 0u64;
    for (id, size) in entries {
        let over_count = kept >= keep;
        let over_size = max_total_bytes > 0 && kept > 0 && total.saturating_add(size) > max_total_bytes;
        if over_count || over_size {
            let _ = fs::remove_file(dir.join(format!("{id}.json")));
        } else {
            kept += 1;
            total = total.saturating_add(size);
        }
    }
}

#[tauri::command]
pub fn create_backup(
    app: AppHandle,
    json: String,
    reason: String,
    keep: usize,
    max_total_bytes: u64,
) -> Result<BackupMeta, String> {
    let parsed: serde_json::Value =
        serde_json::from_str(&json).map_err(|e| format!("Backup data is not valid JSON: {e}"))?;
    let dir = backups_dir(&app)?;
    let now = SystemTime::now();
    let millis = now.duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let reason = sanitize_reason(&reason);
    let id = format!("backup-{millis}-{reason}");
    let target = dir.join(format!("{id}.json"));
    let tmp = dir.join(format!("{id}.json.tmp"));
    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("Could not write the backup: {e}"))?;
    fs::rename(&tmp, &target).map_err(|e| format!("Could not save the backup: {e}"))?;
    prune(&dir, keep.max(1), max_total_bytes);
    Ok(BackupMeta {
        id,
        created_at: rfc3339(now),
        reason,
        designs: design_count(&parsed),
        size: json.len() as u64,
    })
}

#[tauri::command]
pub fn list_backups(app: AppHandle) -> Result<Vec<BackupMeta>, String> {
    let dir = backups_dir(&app)?;
    let mut out: Vec<BackupMeta> = Vec::new();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            let Some(id) = name.strip_suffix(".json") else { continue };
            if !valid_id(id) {
                continue;
            }
            let path = entry.path();
            let Ok(text) = fs::read_to_string(&path) else { continue };
            let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
            let modified = entry
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or_else(|_| SystemTime::now());
            out.push(BackupMeta {
                id: id.to_string(),
                created_at: rfc3339(modified),
                reason: reason_from_id(id),
                designs: design_count(&parsed),
                size: text.len() as u64,
            });
        }
    }
    out.sort_by(|a, b| b.id.cmp(&a.id));
    Ok(out)
}

#[tauri::command]
pub fn read_backup(app: AppHandle, id: String) -> Result<String, String> {
    if !valid_id(&id) {
        return Err("Invalid backup id.".to_string());
    }
    let dir = backups_dir(&app)?;
    let path = dir.join(format!("{id}.json"));
    fs::read_to_string(&path).map_err(|e| format!("Could not read the backup: {e}"))
}

#[tauri::command]
pub fn delete_backup(app: AppHandle, id: String) -> Result<(), String> {
    if !valid_id(&id) {
        return Err("Invalid backup id.".to_string());
    }
    let dir = backups_dir(&app)?;
    let path = dir.join(format!("{id}.json"));
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Could not delete the backup: {e}")),
    }
}
