//! Monitor detection and per-display information.
//!
//! Displays are identified by a fingerprint of their name, native size and position
//! in the virtual desktop, never by enumeration slot. A missing or odd display API
//! falls back to the primary display where possible, and never panics.

use serde::Serialize;
use std::collections::HashSet;
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize};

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
    /// Stable assignment identity derived from the monitor name, native size and position.
    pub key: String,
}

/// Sanitized display name used inside the identity fingerprint (matches frontend `sanitizeDisplayName`).
pub fn sanitize_display_name(name: &str) -> String {
    let clean: String = name
        .trim()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .take(48)
        .collect();
    let trimmed = clean.trim_matches('_');
    if trimmed.is_empty() {
        "Display".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Identity stem: name plus native size and virtual-desktop position (matches frontend `displayFingerprint`).
pub fn monitor_key_stem(name: &str, width: u32, height: u32, x: i32, y: i32) -> String {
    format!("{}-{}x{}@{},{}", sanitize_display_name(name), width, height, x, y)
}

/// Compute one key per monitor. Identical mirrored fingerprints get a `-2`, `-3` suffix.
pub fn monitor_keys(
    monitors: &[Monitor],
    primary_geom: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
) -> Vec<String> {
    let mut seen: HashSet<String> = HashSet::new();
    monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let name = m.name().cloned().unwrap_or_else(|| format!("Display {}", i + 1));
            let geom = (*m.position(), *m.size());
            let _ = primary_geom;
            let stem = monitor_key_stem(&name, geom.1.width, geom.1.height, geom.0.x, geom.0.y);
            let mut key = stem.clone();
            let mut n = 2;
            while !seen.insert(key.clone()) {
                key = format!("{stem}-{n}");
                n += 1;
            }
            key
        })
        .collect()
}

fn build_infos(
    monitors: &[Monitor],
    primary_geom: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
) -> Vec<MonitorInfo> {
    let keys = monitor_keys(monitors, primary_geom);
    monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let geom = (*m.position(), *m.size());
            let name = m.name().cloned().unwrap_or_else(|| format!("Display {}", i + 1));
            MonitorInfo {
                id: i as u32,
                name,
                width: geom.1.width,
                height: geom.1.height,
                scale_factor: m.scale_factor(),
                is_primary: primary_geom.map(|p| p == geom).unwrap_or(i == 0),
                x: geom.0.x,
                y: geom.0.y,
                key: keys.get(i).cloned().unwrap_or_else(|| monitor_key_stem("Display", geom.1.width, geom.1.height, geom.0.x, geom.0.y)),
            }
        })
        .collect()
}

/// Enumerate displays. `id` is the session slot used by `open_clock`; `key` is the stable identity.
/// If the full display list is unavailable, the primary display is used instead of failing.
#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let primary = app.primary_monitor().ok().flatten();
    let primary_geom = primary.as_ref().map(|m| (*m.position(), *m.size()));
    let mut monitors = app.available_monitors().unwrap_or_default();
    if monitors.is_empty() {
        if let Some(p) = primary {
            monitors.push(p);
        } else {
            return Ok(Vec::new());
        }
    }
    Ok(build_infos(&monitors, primary_geom))
}

/// Cheap signature of all connected displays, used to notice hot-plug, resolution and position changes.
pub fn display_signature(app: &AppHandle) -> String {
    let primary = app.primary_monitor().ok().flatten();
    let primary_geom = primary.as_ref().map(|m| (*m.position(), *m.size()));
    let Ok(monitors) = app.available_monitors() else {
        return String::new();
    };
    if monitors.is_empty() {
        return String::new();
    }
    let keys = monitor_keys(&monitors, primary_geom);
    monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let g = (*m.position(), *m.size());
            let primary_flag = primary_geom.map(|p| p == g).unwrap_or(i == 0);
            format!(
                "{}|{}x{}@{},{}|{}|{}",
                keys.get(i).cloned().unwrap_or_default(),
                g.1.width,
                g.1.height,
                g.0.x,
                g.0.y,
                if primary_flag { 1 } else { 0 },
                (m.scale_factor() * 1000.0).round() as i64
            )
        })
        .collect::<Vec<_>>()
        .join(";")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_identity_uses_name_size_and_position_not_slot() {
        let left = monitor_key_stem("Dell U2723QE", 3840, 2160, -3840, 0);
        let right = monitor_key_stem("Dell U2723QE", 3840, 2160, 0, 0);
        assert_eq!(left, "Dell_U2723QE-3840x2160@-3840,0");
        assert_eq!(right, "Dell_U2723QE-3840x2160@0,0");
        assert_ne!(left, right);
        // Moving the display to another slot does not change its key.
        assert_eq!(left, monitor_key_stem("Dell U2723QE", 3840, 2160, -3840, 0));
    }

    #[test]
    fn display_identity_fallback_name_and_bad_values() {
        assert_eq!(sanitize_display_name("   "), "Display");
        assert_eq!(sanitize_display_name("Studio Display 27\""), "Studio_Display_27");
        assert_eq!(monitor_key_stem("Display", 1920, 1080, 0, 0), "Display-1920x1080@0,0");
    }
}
