//! Clock window management: borderless fullscreen, multi-monitor placement.
//! Clock windows use labels `clock-<n>`. The main window is never closed from here.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

fn sanitize_token(s: &str, max: usize) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .take(max)
        .collect()
}

/// Open a borderless fullscreen clock window on the chosen monitor.
/// Returns the new window label. `displayKey` is passed through to the frontend
/// so a design can be bound to a specific physical display.
pub fn open_clock_window(
    app: &AppHandle,
    design_id: Option<String>,
    monitor_id: Option<u32>,
    display_key: Option<String>,
) -> Result<String, String> {
    let monitors = app.available_monitors().map_err(|e| format!("Could not read displays: {e}"))?;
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
    let idx = monitor_id
        .map(|i| i as usize)
        .filter(|i| *i < monitors.len())
        .or(primary_index)
        .or(if monitors.is_empty() { None } else { Some(0) });
    let geometry: Option<(i32, i32, u32, u32)> = idx.map(|i| {
        let m = &monitors[i];
        (m.position().x, m.position().y, m.size().width, m.size().height)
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
    if let Some(k) = display_key
        .as_deref()
        .map(|s| sanitize_token(s, 64))
        .filter(|s| !s.is_empty())
    {
        url.push_str("&displayKey=");
        url.push_str(&k);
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
    let _ = window.set_fullscreen(true);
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
        if let Err(e) = open_clock_window(&app, None, None, None) {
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
) -> Result<String, String> {
    open_clock_window(&app, design_id, monitor_id, display_key)
}

/// Close one clock window or all of them. The main window is never touched.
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
) -> Result<(), String> {
    let window = app
        .get_webview_window(&label)
        .ok_or_else(|| format!("Window {label} not found."))?;
    if fullscreen {
        if let Some(mid) = monitor_id {
            if let Ok(monitors) = app.available_monitors() {
                if let Some(m) = monitors.get(mid as usize) {
                    let _ = window.set_position(*m.position());
                    let _ = window.set_size(*m.size());
                }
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
