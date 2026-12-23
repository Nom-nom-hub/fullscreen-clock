//! Global shortcuts. Registered accelerators are mapped to frontend ids and the
//! handler emits a `shortcut` event to the main window with payload `{ id }`.

use crate::state::{lock_err, AppState};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutEvent, ShortcutState};

pub const DEFAULT_OPEN_CLOCK: &str = "CommandOrControl+Alt+F";
pub const DEFAULT_SHOW_APP: &str = "CommandOrControl+Alt+Space";
pub const DEFAULT_SCREENSAVER: &str = "CommandOrControl+Alt+L";

/// Replace all global shortcuts. Returns a list of human-readable errors for
/// shortcuts that could not be registered (for example when another app owns them).
pub fn register_internal(app: &AppHandle, open_clock: &str, show_app: &str, screensaver: &str) -> Result<Vec<String>, String> {
    // Parse everything first: an invalid accelerator must not unregister the working shortcuts.
    let mut parsed: Vec<(Shortcut, String)> = Vec::new();
    let mut parse_errors: Vec<String> = Vec::new();
    for (accel, id) in [(open_clock, "open-clock"), (show_app, "show-app"), (screensaver, "screensaver")] {
        let trimmed = accel.trim();
        if trimmed.is_empty() {
            continue;
        }
        match trimmed.parse::<Shortcut>() {
            Ok(sc) => parsed.push((sc, id.to_string())),
            Err(e) => parse_errors.push(format!("{trimmed}: invalid accelerator ({e})")),
        }
    }
    if !parse_errors.is_empty() {
        return Err(format!("Some global shortcuts could not be registered: {}", parse_errors.join("; ")));
    }

    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut registered: Vec<(Shortcut, String)> = Vec::new();
    let mut errors: Vec<String> = Vec::new();
    for (sc, id) in parsed {
        match gs.register(sc.clone()) {
            Ok(()) => registered.push((sc, id)),
            Err(e) => errors.push(format!("{id}: {e}")),
        }
    }

    let state = app.state::<AppState>();
    let mut map = state.shortcuts.lock().map_err(|_| lock_err())?;
    *map = registered;
    Ok(errors)
}

#[tauri::command]
pub fn register_global_shortcuts(app: AppHandle, open_clock: String, show_app: String, screensaver: String) -> Result<(), String> {
    let errors = register_internal(&app, &open_clock, &show_app, &screensaver)?;
    if errors.is_empty() {
        Ok(())
    } else {
        Err(format!("Some global shortcuts could not be registered: {}", errors.join("; ")))
    }
}

#[tauri::command]
pub fn unregister_global_shortcuts(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let _ = app.global_shortcut().unregister_all();
    let mut map = state.shortcuts.lock().map_err(|_| lock_err())?;
    map.clear();
    Ok(())
}

/// Plugin handler. Emits `shortcut` to the main window when a registered shortcut is pressed.
pub fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, event: ShortcutEvent) {
    if event.state() != ShortcutState::Pressed {
        return;
    }
    let id = {
        let state = app.state::<AppState>();
        // Bind the lookup before the guard drops so the borrow of `state` ends inside this block.
        let found = match state.shortcuts.lock() {
            Ok(map) => map.iter().find(|(sc, _)| sc == shortcut).map(|(_, id)| id.clone()),
            Err(_) => None,
        };
        found
    };
    if let Some(id) = id {
        let _ = app.emit_to("main", "shortcut", json!({ "id": id }));
    }
}
