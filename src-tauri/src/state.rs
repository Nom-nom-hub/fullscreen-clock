use rusqlite::Connection;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::Mutex;
use tauri_plugin_global_shortcut::Shortcut;

/// One "Edit in Studio" request from a clock window, numbered in arrival order.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingOpenDesign {
    pub design_id: String,
    pub seq: u64,
}

/// One `.fsc` file path passed by Windows at launch or from a second app instance.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingFscOpen {
    pub path: String,
    pub seq: u64,
}

/// Shared backend state. The SQLite connection is guarded by a mutex so every
/// command runs inside one consistent, serialized access path.
pub struct AppState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
    /// Registered global shortcuts mapped to frontend shortcut ids.
    pub shortcuts: Mutex<Vec<(Shortcut, String)>>,
    /// Set to true when the user chooses Quit, so the main window may close.
    pub quitting: AtomicBool,
    /// "Edit in Studio" request stored until the main window consumes it.
    pub pending_open_design: Mutex<Option<PendingOpenDesign>>,
    /// Monotonic counter so out-of-order events cannot replace a newer request.
    pub open_request_seq: AtomicU64,
    /// A `.fsc` path from Windows file association, stored until the main window consumes it.
    pub pending_fsc_file: Mutex<Option<PendingFscOpen>>,
    /// Monotonic counter for `.fsc` open requests.
    pub fsc_request_seq: AtomicU64,
}

impl AppState {
    pub fn new(conn: Connection, db_path: PathBuf) -> Self {
        Self {
            conn: Mutex::new(conn),
            db_path,
            shortcuts: Mutex::new(Vec::new()),
            quitting: AtomicBool::new(false),
            pending_open_design: Mutex::new(None),
            open_request_seq: AtomicU64::new(0),
            pending_fsc_file: Mutex::new(None),
            fsc_request_seq: AtomicU64::new(0),
        }
    }
}

pub fn lock_err() -> String {
    "The local database is busy. Try again.".to_string()
}
