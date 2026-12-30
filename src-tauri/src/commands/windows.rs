//! Clock window management: borderless fullscreen, multi-monitor placement.
//! Clock windows use labels `clock-<n>`. The main window is never closed from here.

use crate::state::{lock_err, AppState, PendingOpenDesign};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// One open clock window. Built from the window URL (`?design=…&monitor=…&theme=…`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClockWindowInfo {
    pub label: String,
    pub design_id: Option<String>,
    pub monitor_id: Option<u32>,
    pub display_key: Option<String>,
    pub theme: Option<String>,
    pub screensaver: bool,
    pub always_on_top: bool,
}

/// Design/theme last applied to a clock window in place (day/night switch).
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClockUpdateState {
    pub design_id: Option<String>,
    pub theme: Option<String>,
    pub design: Option<serde_json::Value>,
}

#[derive(Clone)]
struct ClockOverride {
    design_id: Option<String>,
    theme: Option<String>,
    design: Option<serde_json::Value>,
}

fn clock_overrides() -> &'static Mutex<HashMap<String, ClockOverride>> {
    static OVERRIDES: OnceLock<Mutex<HashMap<String, ClockOverride>>> = OnceLock::new();
    OVERRIDES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn window_params(window: &WebviewWindow) -> (Option<String>, Option<u32>, Option<String>, Option<String>, bool, bool) {
    let mut design = None;
    let mut monitor = None;
    let mut display_key = None;
    let mut theme = None;
    let mut screensaver = false;
    let mut always_on_top = false;
    if let Ok(url) = window.url() {
        for (key, value) in url.query_pairs() {
            match key.as_ref() {
                "design" => design = Some(value.to_string()),
                "monitor" => monitor = value.parse::<u32>().ok(),
                "displayKey" if !value.is_empty() => display_key = Some(value.to_string()),
                "theme" if value == "light" || value == "dark" => theme = Some(value.to_string()),
                "screensaver" if value == "1" => screensaver = true,
                "top" if value == "1" => always_on_top = true,
                _ => {}
            }
        }
    }
    if let Ok(map) = clock_overrides().lock() {
        if let Some(o) = map.get(window.label()) {
            if o.design_id.is_some() {
                design = o.design_id.clone();
            }
            if o.theme.is_some() {
                theme = o.theme.clone();
            }
        }
    }
    (design, monitor, display_key, theme, screensaver, always_on_top)
}

/// One open clock window to update in place at a day/night switch.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClockUpdate {
    pub label: String,
    pub design_id: Option<String>,
    pub theme: Option<String>,
    pub design: Option<serde_json::Value>,
}

fn sanitize_token(s: &str, max: usize) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.' || *c == '@' || *c == ',')
        .take(max)
        .collect()
}


/// Pick the monitor index for a clock window. A display identity key is the only match that may
/// follow a display; when that display is gone the window falls back to primary, never to the old
/// numeric slot (which may now be a different physical screen). Legacy `monitor-<n>` windows still
/// use their numeric slot while it exists.
pub(crate) fn resolve_display_index(
    keys: &[String],
    primary_index: Option<usize>,
    display_key: Option<&str>,
    monitor_id: Option<u32>,
) -> Option<usize> {
    let first_index = if keys.is_empty() { None } else { Some(0) };
    let identity_key = display_key.filter(|k| !k.is_empty() && !k.starts_with("monitor-"));
    match identity_key {
        Some(key) => keys
            .iter()
            .position(|x| x == key)
            .or(primary_index)
            .or(first_index),
        None => monitor_id
            .map(|i| i as usize)
            .filter(|i| *i < keys.len())
            .or(primary_index)
            .or(first_index),
    }
}

/// Open a borderless fullscreen clock window on the chosen monitor.
/// Returns the new window label. `displayKey` is passed through to the frontend
/// so a design can be bound to a specific physical display.
pub fn open_clock_window(
    app: &AppHandle,
    design_id: Option<String>,
    monitor_id: Option<u32>,
    display_key: Option<String>,
    theme: Option<String>,
    always_on_top: Option<bool>,
    screensaver: Option<bool>,
) -> Result<String, String> {
    // A missing or odd display API falls back to the primary display instead of failing to open a clock.
    let mut monitors = app.available_monitors().unwrap_or_default();
    if monitors.is_empty() {
        if let Some(primary) = app.primary_monitor().ok().flatten() {
            monitors.push(primary);
        }
    }
    let primary_geom = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (*m.position(), *m.size()));
    let primary_index = primary_geom.and_then(|pg| {
        monitors
            .iter()
            .position(|m| (*m.position(), *m.size()) == pg)
    });
    let keys = crate::commands::display::monitor_keys(&monitors, primary_geom);
    // A saved display key is matched by identity only; see resolve_display_index for the fallback order.
    let idx = resolve_display_index(&keys, primary_index, display_key.as_deref(), monitor_id);
    let geometry: Option<(i32, i32, u32, u32)> = idx.map(|i| {
        let m = &monitors[i];
        (m.position().x, m.position().y, m.size().width, m.size().height)
    });
    let chosen_key = idx.and_then(|i| keys.get(i).cloned()).or_else(|| {
        display_key
            .as_deref()
            .map(|s| sanitize_token(s, 160))
            .filter(|s| !s.is_empty() && !s.starts_with("monitor-"))
    });

    // Pick the next free clock label.
    let existing: Vec<String> = app.webview_windows().keys().cloned().collect();
    let mut n: u32 = 1;
    let label = loop {
        let candidate = format!("clock-{n}");
        if !existing.iter().any(|l| l == &candidate) {
            break candidate;
        }
        n += 1;
    };

    let mut url = String::from("index.html?env=clock");
    if let Some(d) = design_id
        .as_deref()
        .map(|s| sanitize_token(s, 96))
        .filter(|s| !s.is_empty())
    {
        url.push_str("&design=");
        url.push_str(&d);
    }
    if let Some(m) = monitor_id {
        url.push_str(&format!("&monitor={m}"));
    }
    if let Some(k) = chosen_key.as_deref().map(|s| sanitize_token(s, 160)).filter(|s| !s.is_empty()) {
        url.push_str("&displayKey=");
        url.push_str(&k);
    }
    if let Some(t) = theme.as_deref().filter(|t| *t == "light" || *t == "dark") {
        url.push_str("&theme=");
        url.push_str(t);
    }
    if screensaver == Some(true) {
        url.push_str("&screensaver=1");
    }
    if always_on_top == Some(true) {
        url.push_str("&top=1");
    }

    let window = WebviewWindowBuilder::new(app, label.as_str(), WebviewUrl::App(url.into()))
        .title("Fullscreen Clock")
        .decorations(false)
        .resizable(false)
        .visible(false)
        .fullscreen(true)
        .build()
        .map_err(|e| format!("Could not open the clock window: {e}"))?;

    // Position on the target monitor in physical pixels first, then go fullscreen.
    if let Some((x, y, w, h)) = geometry {
        let _ = window.set_position(PhysicalPosition::new(x, y));
        let _ = window.set_size(PhysicalSize::new(w, h));
    }
    if let Ok(mut map) = clock_overrides().lock() {
        map.remove(label.as_str());
    }
    let _ = window.set_fullscreen(true);
    if always_on_top == Some(true) {
        let _ = window.set_always_on_top(true);
    }
    window.show().map_err(|e| format!("Could not show the clock window: {e}"))?;
    let _ = window.set_focus();
    Ok(label)
}

/// Open a clock on the primary monitor (used by the tray menu).
/// Spawns a thread: building a WebView2 window directly inside a tray/event handler
/// can deadlock on Windows.
pub fn open_clock_on_default(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(e) = open_clock_window(&app, None, None, None, None, None, None) {
            eprintln!("open_clock from tray failed: {e}");
        }
    });
}

/// Async command: WebviewWindowBuilder must not block the main thread on Windows.
#[tauri::command]
pub async fn open_clock(
    app: AppHandle,
    design_id: Option<String>,
    monitor_id: Option<u32>,
    display_key: Option<String>,
    theme: Option<String>,
    always_on_top: Option<bool>,
    screensaver: Option<bool>,
) -> Result<String, String> {
    open_clock_window(&app, design_id, monitor_id, display_key, theme, always_on_top, screensaver)
}

/// List every open clock window with the design, monitor and tone taken from its URL.
#[tauri::command]
pub fn list_clock_windows(app: AppHandle) -> Result<Vec<ClockWindowInfo>, String> {
    let mut out: Vec<ClockWindowInfo> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with("clock-"))
        .map(|(label, window)| {
            let (design_id, monitor_id, display_key, theme, screensaver, always_on_top) = window_params(&window);
            ClockWindowInfo {
                label,
                design_id,
                monitor_id,
                display_key,
                theme,
                screensaver,
                always_on_top,
            }
        })
        .collect();
    out.sort_by(|a, b| a.label.cmp(&b.label));
    Ok(out)
}

/// Bring one clock window to the front.
/// Apply day/night design and tone changes to open clock windows in place.
/// Emits to every window in one pass without showing, moving or focusing any of them.
#[tauri::command]
pub fn apply_clock_updates(app: AppHandle, updates: Vec<ClockUpdate>) -> Result<u32, String> {
    let mut applied = 0u32;
    let mut errors: Vec<String> = Vec::new();
    for update in updates {
        if !update.label.starts_with("clock-") {
            errors.push(format!("Not a clock window: {}", update.label));
            continue;
        }
        let Some(window) = app.get_webview_window(&update.label) else {
            errors.push(format!("Window {} not found.", update.label));
            continue;
        };
        let theme = update.theme.as_deref().filter(|t| *t == "light" || *t == "dark").map(str::to_string);
        let payload = serde_json::json!({
            "designId": update.design_id,
            "theme": theme,
            "design": update.design.clone(),
        });
        // emit_to targets this one window; emit would broadcast the payload to every clock window.
        match app.emit_to(update.label.as_str(), "clock-update", payload) {
            Ok(()) => {
                if let Ok(mut map) = clock_overrides().lock() {
                    map.insert(
                        update.label.clone(),
                        ClockOverride {
                            design_id: update.design_id,
                            theme,
                            design: update.design,
                        },
                    );
                }
                applied += 1;
            }
            Err(e) => errors.push(format!("Could not update {}: {e}", update.label)),
        }
    }
    if errors.is_empty() {
        Ok(applied)
    } else {
        Err(errors.join("; "))
    }
}

/// Current in-place design/theme update for one clock window, read after its listener mounts.
#[tauri::command]
pub fn get_clock_window_update(app: AppHandle, label: String) -> Result<Option<ClockUpdateState>, String> {
    if !label.starts_with("clock-") {
        return Err("Not a clock window.".to_string());
    }
    let _ = app;
    let map = clock_overrides().lock().map_err(|_| "Could not read clock window state.".to_string())?;
    Ok(map.get(&label).map(|o| ClockUpdateState {
        design_id: o.design_id.clone(),
        theme: o.theme.clone(),
        design: o.design.clone(),
    }))
}

#[tauri::command]
pub fn focus_clock(app: AppHandle, label: String) -> Result<(), String> {
    if !label.starts_with("clock-") {
        return Err("Not a clock window.".to_string());
    }
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("Window {label} not found."))?;
    window.show().map_err(|e| e.to_string())?;
    let _ = window.unminimize();
    window.set_focus().map_err(|e| e.to_string())
}

/// Re-place every clock window on its display and re-apply fullscreen.
/// Used after sleep/resume and after a display change.
fn place_clock_window(window: &WebviewWindow, monitor: &tauri::Monitor) {
    let _ = window.set_position(*monitor.position());
    let _ = window.set_size(*monitor.size());
    let _ = window.set_fullscreen(true);
    let _ = window.show();
}

pub fn refresh_clock_windows_internal(app: &AppHandle) {
    let mut monitors = app.available_monitors().unwrap_or_default();
    if monitors.is_empty() {
        if let Some(primary) = app.primary_monitor().ok().flatten() {
            monitors.push(primary);
        }
    }
    let primary_geom = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| (*m.position(), *m.size()));
    let primary_index = primary_geom.and_then(|pg| {
        monitors
            .iter()
            .position(|m| (*m.position(), *m.size()) == pg)
    });
    let keys = crate::commands::display::monitor_keys(&monitors, primary_geom);
    let first_index = if monitors.is_empty() { None } else { Some(0) };
    // Pass 1: windows whose display is still present keep or claim that display. Identity wins;
    // legacy `monitor-<n>` windows still use their numeric slot while it exists.
    // Pass 2: orphaned windows fall back to the primary display only if no clock is already there.
    // Otherwise they close, so two clocks never stack on top of each other.
    let mut windows: Vec<(String, WebviewWindow)> = app
        .webview_windows()
        .into_iter()
        .filter(|(label, _)| label.starts_with("clock-"))
        .collect();
    windows.sort_by(|a, b| a.0.cmp(&b.0));
    let mut occupied: Vec<usize> = Vec::new();
    let mut orphans: Vec<WebviewWindow> = Vec::new();
    for (_label, window) in windows {
        let (_, monitor_id, display_key, _, _, _) = window_params(&window);
        let identity = display_key
            .as_deref()
            .filter(|k| !k.is_empty() && !k.starts_with("monitor-"));
        if let Some(key) = identity {
            match keys.iter().position(|x| x == key) {
                Some(idx) if !occupied.contains(&idx) => {
                    occupied.push(idx);
                    place_clock_window(&window, &monitors[idx]);
                }
                _ => orphans.push(window),
            }
            continue;
        }
        let slot = monitor_id
            .map(|i| i as usize)
            .filter(|i| *i < monitors.len());
        match slot {
            Some(idx) if !occupied.contains(&idx) => {
                occupied.push(idx);
                place_clock_window(&window, &monitors[idx]);
            }
            _ => orphans.push(window),
        }
    }
    for window in orphans {
        let target = primary_index.or(first_index);
        match target {
            Some(idx) if !occupied.contains(&idx) => {
                occupied.push(idx);
                place_clock_window(&window, &monitors[idx]);
            }
            None => {
                // No monitors reported: leave the window visible and fullscreen rather than closing it.
                let _ = window.set_fullscreen(true);
                let _ = window.show();
            }
            _ => {
                let _ = window.close();
            }
        }
    }
}

#[tauri::command]
pub fn refresh_clock_windows(app: AppHandle) -> Result<(), String> {
    refresh_clock_windows_internal(&app);
    Ok(())
}

/// Close one clock window or all of them. The main window is never touched.
/// Relay user input from a clock window so the main window's idle timer resets.
#[tauri::command]
pub fn relay_user_activity(app: AppHandle) -> Result<(), String> {
    app.emit_to("main", "user-activity", ())
        .map_err(|e| format!("Could not relay user activity: {e}"))
}

#[tauri::command]
pub fn close_clock(app: AppHandle, label: Option<String>) -> Result<(), String> {
    let windows = app.webview_windows();
    for (win_label, window) in windows {
        if win_label == "main" {
            continue;
        }
        let is_clock = win_label.starts_with("clock-");
        if !is_clock {
            continue;
        }
        let matches = match &label {
            Some(l) => &win_label == l,
            None => true,
        };
        if matches {
            if let Ok(mut map) = clock_overrides().lock() {
                map.remove(&win_label);
            }
            window.close().map_err(|e| format!("Could not close {win_label}: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_always_on_top(app: AppHandle, label: String, on_top: bool) -> Result<(), String> {
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("Window {label} not found."))?;
    window.set_always_on_top(on_top).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_fullscreen(
    app: AppHandle,
    label: String,
    fullscreen: bool,
    monitor_id: Option<u32>,
    display_key: Option<String>,
) -> Result<(), String> {
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("Window {label} not found."))?;
    if fullscreen {
        if let Ok(mut monitors) = app.available_monitors() {
            if monitors.is_empty() {
                if let Ok(Some(primary)) = app.primary_monitor() {
                    monitors.push(primary);
                }
            }
            let primary_geom = app
                .primary_monitor()
                .ok()
                .flatten()
                .map(|m| (*m.position(), *m.size()));
            let primary_index = primary_geom.and_then(|pg| {
                monitors
                    .iter()
                    .position(|m| (*m.position(), *m.size()) == pg)
            });
            let keys = crate::commands::display::monitor_keys(&monitors, primary_geom);
            let (_, own_monitor, own_key, _, _, _) = window_params(&window);
            let key = display_key.or(own_key);
            let target = resolve_display_index(&keys, primary_index, key.as_deref(), monitor_id.or(own_monitor))
                .and_then(|i| monitors.get(i));
            if let Some(m) = target {
                let _ = window.set_position(*m.position());
                let _ = window.set_size(*m.size());
            }
        }
    }
    window.set_fullscreen(fullscreen).map_err(|e| e.to_string())?;
    if !fullscreen {
        let _ = window.set_size(PhysicalSize::new(1280, 720));
    }
    Ok(())
}

/// Show, unminimize and focus the main app window (tray click, global shortcut).
pub fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

/// Frontend helper: bring the main window forward.
#[tauri::command]
pub fn show_main(app: AppHandle) -> Result<(), String> {
    show_main_window(&app);
    Ok(())
}

/// Called from a clock window's "Edit in Studio": bring the main window forward,
/// store a numbered request until the main window consumes it, and try a live emit.
/// If the emit fails the stored request is still consumed by the main window's
/// handshake, focus/visibility retry or periodic pending check.
#[tauri::command]
pub fn open_in_studio(app: AppHandle, design_id: String) -> Result<(), String> {
    if design_id.trim().is_empty() {
        return Err("Design id is missing.".to_string());
    }
    show_main_window(&app);
    let state = app.state::<AppState>();
    let seq = state.open_request_seq.fetch_add(1, Ordering::SeqCst) + 1;
    let request = PendingOpenDesign { design_id, seq };
    *state.pending_open_design.lock().map_err(|_| lock_err())? = Some(request.clone());
    let _ = app.emit_to("main", "open-design", request);
    Ok(())
}

/// Reads and clears the stored "open in Studio" request (main window handshake).
#[tauri::command]
pub fn take_pending_open_design(state: State<'_, AppState>) -> Option<PendingOpenDesign> {
    state.pending_open_design.lock().ok().and_then(|mut guard| guard.take())
}

/// Clears the stored request after the main window received its live event.
/// With a sequence number, only a request at least that old is cleared, so a
/// late event for an older request cannot discard a newer queued one.
#[tauri::command]
pub fn clear_pending_open_design(state: State<'_, AppState>, seq: Option<u64>) {
    if let Ok(mut guard) = state.pending_open_design.lock() {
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


#[cfg(test)]
mod tests {
    use super::resolve_display_index;

    fn keys() -> Vec<String> {
        vec!["D1:1920x1080@0,0".to_string(), "D2:1920x1080@1920,0".to_string()]
    }

    #[test]
    fn identity_follows_display_to_its_new_slot() {
        let k = keys();
        // The display moved from slot 1 to slot 0 after a replug; its clock must follow the name.
        let moved = vec!["D2:1920x1080@0,0".to_string(), "D1:1920x1080@1920,0".to_string()];
        assert_eq!(resolve_display_index(&moved, Some(0), Some("D2:1920x1080@1920,0"), Some(1)), Some(0));
        assert_eq!(resolve_display_index(&k, Some(0), Some("D2:1920x1080@1920,0"), Some(0)), Some(1));
    }

    #[test]
    fn missing_identity_falls_back_to_primary_not_old_slot() {
        // A removed display must not send its clock to whatever now occupies slot 1.
        assert_eq!(resolve_display_index(&keys(), Some(0), Some("D3:2560x1440@0,0"), Some(1)), Some(0));
    }

    #[test]
    fn legacy_slot_windows_stay_on_their_slot_while_it_exists() {
        let k = keys();
        assert_eq!(resolve_display_index(&k, Some(0), Some("monitor-1"), Some(1)), Some(1));
        assert_eq!(resolve_display_index(&k, Some(0), None, Some(1)), Some(1));
        assert_eq!(resolve_display_index(&k, Some(0), Some("monitor-9"), Some(9)), Some(0));
    }

    #[test]
    fn no_identity_follows_and_no_slot_falls_back_to_primary() {
        let k = keys();
        assert_eq!(resolve_display_index(&k, Some(0), None, None), Some(0));
        assert_eq!(resolve_display_index(&[], None, Some("D1:1920x1080@0,0"), Some(0)), None);
    }
}
