//! Launch at Windows startup through the autostart plugin
//! (writes HKCU\Software\Microsoft\Windows\CurrentVersion\Run on Windows).

use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;

use crate::state::AppState;

#[tauri::command]
pub fn set_startup(app: AppHandle, enabled: bool, state: State<'_, AppState>) -> Result<(), String> {
    let launcher = app.autolaunch();
    let result = if enabled { launcher.enable() } else { launcher.disable() };
    result.map_err(|e| format!("Could not update the startup setting: {e}"))?;

    // Keep the persisted setting in sync so the UI shows the real state after restart.
    if let Ok(mut conn) = state.conn.lock() {
        let payload = serde_json::json!({
            "enabled": enabled,
            "platform": std::env::consts::OS,
            "updatedAt": chrono::Utc::now().to_rfc3339(),
        });
        let _ = conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            rusqlite::params!["startup", payload.to_string()],
        );
    }
    Ok(())
}

#[tauri::command]
pub fn get_startup(app: AppHandle) -> Result<bool, String> {
    app.autolaunch()
        .is_enabled()
        .map_err(|e| format!("Could not read the startup setting: {e}"))
}
