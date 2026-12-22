//! Monitor detection and per-display information.

use serde::Serialize;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub id: u32,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub is_primary: bool,
    pub x: i32,
    pub y: i32,
}

/// Enumerate displays. `id` is the stable index used by `open_clock` for this session.
/// IDs are re-read on every call so connect/disconnect and reordering are handled.
#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let monitors = app.available_monitors().map_err(|e| format!("Could not read displays: {e}"))?;
    let primary = app.primary_monitor().ok().flatten();
    let primary_geom = primary.as_ref().map(|m| (*m.position(), *m.size()));
    Ok(monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let geom = (*m.position(), *m.size());
            MonitorInfo {
                id: i as u32,
                name: m.name().cloned().unwrap_or_else(|| format!("Display {}", i + 1)),
                width: m.size().width,
                height: m.size().height,
                scale_factor: m.scale_factor(),
                is_primary: primary_geom.map(|p| p == geom).unwrap_or(i == 0),
                x: m.position().x,
                y: m.position().y,
            }
        })
        .collect())
}
