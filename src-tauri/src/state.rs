use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;
use tauri_plugin_global_shortcut::Shortcut;

/// Shared backend state. The SQLite connection is guarded by a mutex so every
/// command runs inside one consistent, serialized access path.
pub struct AppState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
    /// Registered global shortcuts mapped to frontend shortcut ids.
    pub shortcuts: Mutex<Vec<(Shortcut, String)>>,
    /// Set to true when the user chooses Quit, so the main window may close.
    pub quitting: AtomicBool,
    /// "Edit in Studio" request stored until the main window is ready to receive it.
    pub pending_open_design: Mutex<Option<String>>,
}

impl AppState {
    pub fn new(conn: Connection, db_path: PathBuf) -> Self {
        Self {
            conn: Mutex::new(conn),
            db_path,
            shortcuts: Mutex::new(Vec::new()),
            quitting: AtomicBool::new(false),
            pending_open_design: Mutex::new(None),
        }
    }
}

pub fn lock_err() -> String {
    "The local database is busy. Try again.".to_string()
}
