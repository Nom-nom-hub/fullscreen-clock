//! State and design persistence commands backed by SQLite.

use crate::db;
use crate::state::{lock_err, AppState};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn load_state(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::load_state_impl(&conn)
}

#[derive(serde::Serialize)]
pub struct SaveStateResult {
    saved: bool,
    revision: i64,
}

#[tauri::command]
pub fn save_state(state: State<'_, AppState>, json: String, force: Option<bool>) -> Result<SaveStateResult, String> {
    let mut conn = state.conn.lock().map_err(|_| lock_err())?;
    let (saved, revision) = db::save_state_impl_with_force(&mut conn, &json, force.unwrap_or(false))?;
    Ok(SaveStateResult { saved, revision })
}

#[tauri::command]
pub fn list_designs(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::list_designs_impl(&conn)
}

#[tauri::command]
pub fn get_design(state: State<'_, AppState>, id: String) -> Result<Option<Value>, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::get_design_impl(&conn, &id)
}

#[tauri::command]
pub fn upsert_design(state: State<'_, AppState>, design_json: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::upsert_design_impl(&conn, &design_json)
}

#[tauri::command]
pub fn delete_design(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::delete_design_impl(&conn, &id)
}

#[tauri::command]
pub fn set_favorite(state: State<'_, AppState>, id: String, favorite: bool) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::set_favorite_impl(&conn, &id, favorite)
}

#[tauri::command]
pub fn list_assets(state: State<'_, AppState>) -> Result<Vec<Value>, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::list_assets_impl(&conn)
}

#[tauri::command]
pub fn delete_asset(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    let file_path: Option<String> = conn
        .query_row("SELECT file_path FROM assets WHERE id = ?1", params![&id], |r| r.get(0))
        .optional()
        .map_err(|e| format!("Could not read the asset: {e}"))?;
    db::delete_asset_impl(&conn, &id)?;
    drop(conn);
    // Only remove files inside the app's own assets folder.
    if let (Some(path), Ok(data_dir)) = (file_path, app.path().app_data_dir()) {
        let path = PathBuf::from(path);
        if path.starts_with(data_dir.join("assets")) {
            let _ = std::fs::remove_file(&path);
        }
    }
    Ok(())
}

fn backups_dir(app: &AppHandle) -> PathBuf {
    let base = app
        .path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .unwrap_or_else(|_| PathBuf::from("."));
    base.join("FullscreenClock").join("Backups")
}

/// Create a database backup. Without a path, writes into Documents/FullscreenClock/Backups.
#[tauri::command]
pub fn backup_database(app: AppHandle, state: State<'_, AppState>, path: Option<String>) -> Result<String, String> {
    let target = match path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => {
            let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
            backups_dir(&app).join(format!("fullscreen-clock-{stamp}.db"))
        }
    };
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    db::backup_to(&conn, &target)?;
    Ok(target.to_string_lossy().to_string())
}

/// Restore a database backup. The file is validated first, then swapped in atomically.
#[tauri::command]
pub fn restore_database(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let src = PathBuf::from(&path);
    if !src.is_file() {
        return Err("Backup file not found.".to_string());
    }
    // Validate that the file is a Fullscreen Clock database.
    {
        let probe = Connection::open_with_flags(&src, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| format!("This is not a readable database file: {e}"))?;
        let table: Option<String> = probe
            .query_row("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'designs'", [], |r| r.get(0))
            .optional()
            .map_err(|e| format!("This is not a Fullscreen Clock backup: {e}"))?;
        if table.is_none() {
            return Err("This file is not a Fullscreen Clock backup.".to_string());
        }
    }
    let mut guard = state.conn.lock().map_err(|_| lock_err())?;
    let placeholder = Connection::open_in_memory().map_err(|e| e.to_string())?;
    let old = std::mem::replace(&mut *guard, placeholder);
    drop(old);
    std::fs::copy(&src, &state.db_path).map_err(|e| format!("Could not restore the backup: {e}"))?;
    for suffix in ["-wal", "-shm"] {
        let mut side = state.db_path.clone().into_os_string();
        side.push(suffix);
        let _ = std::fs::remove_file(PathBuf::from(side));
    }
    let fresh = db::open(&state.db_path)?;
    *guard = fresh;
    Ok(())
}

/// Read the stored shortcut overrides (helper for the frontend).
#[tauri::command]
pub fn get_shortcut_overrides(state: State<'_, AppState>) -> Result<Vec<(String, String)>, String> {
    let conn = state.conn.lock().map_err(|_| lock_err())?;
    let mut stmt = conn
        .prepare("SELECT key, accel FROM shortcut_overrides")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}
