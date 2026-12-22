//! SQLite layer. Designs, settings, alarms, collections, favorites, assets and
//! shortcut overrides live in a local database file. Large binaries never go in
//! SQLite: imported images/video are stored as files in the app data folder.

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::path::Path;

pub const SCHEMA_VERSION: i64 = 1;

fn db_err(e: rusqlite::Error) -> String {
    format!("Database error: {e}")
}

/// Open (or create) the database and run migrations.
pub fn open(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Could not create data folder: {e}"))?;
    }
    let conn = Connection::open(path).map_err(db_err)?;
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;")
        .map_err(db_err)?;
    migrate(&conn)?;
    Ok(conn)
}

/// Versioned migrations through `PRAGMA user_version`.
fn migrate(conn: &Connection) -> Result<(), String> {
    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(db_err)?;
    if version < 1 {
        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS designs (
                 id TEXT PRIMARY KEY,
                 name TEXT NOT NULL,
                 origin TEXT NOT NULL,
                 family TEXT,
                 data TEXT NOT NULL,
                 updated_at TEXT
             );
             CREATE TABLE IF NOT EXISTS settings (
                 key TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS alarms (
                 id TEXT PRIMARY KEY,
                 data TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS collections (
                 id TEXT PRIMARY KEY,
                 name TEXT NOT NULL,
                 data TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS favorites (
                 design_id TEXT PRIMARY KEY
             );
             CREATE TABLE IF NOT EXISTS assets (
                 id TEXT PRIMARY KEY,
                 name TEXT NOT NULL,
                 kind TEXT NOT NULL,
                 file_path TEXT NOT NULL,
                 created_at TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS shortcut_overrides (
                 key TEXT PRIMARY KEY,
                 accel TEXT NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_designs_updated ON designs(updated_at);
             PRAGMA user_version = 1;
             COMMIT;",
        )
        .map_err(db_err)?;
    }
    // Future migrations: if version < 2 { ... PRAGMA user_version = 2; }
    Ok(())
}

/* ------------------------------ Whole-state API ------------------------------ */

/// Persist the complete frontend state in one transaction. `json` must be an object.
pub fn save_state_impl(conn: &mut Connection, json: &str) -> Result<(), String> {
    let value: Value = serde_json::from_str(json).map_err(|e| format!("Invalid state JSON: {e}"))?;
    let obj = value.as_object().ok_or_else(|| "State must be a JSON object.".to_string())?;
    let tx = conn.transaction().map_err(db_err)?;

    tx.execute("DELETE FROM designs", []).map_err(db_err)?;
    if let Some(designs) = obj.get("designs").and_then(|d| d.as_array()) {
        let mut stmt = tx
            .prepare("INSERT INTO designs (id, name, origin, family, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
            .map_err(db_err)?;
        for d in designs {
            let Some(do_) = d.as_object() else { continue };
            let Some(id) = do_.get("id").and_then(|v| v.as_str()) else { continue };
            if id.is_empty() || id.len() > 96 {
                continue;
            }
            let origin = do_.get("origin").and_then(|v| v.as_str()).unwrap_or("user");
            // Built-in presets live in code. They are never stored or overwritten here.
            if origin == "builtin" {
                continue;
            }
            stmt.execute(params![
                id,
                do_.get("name").and_then(|v| v.as_str()).unwrap_or("Untitled Design"),
                origin,
                do_.get("family").and_then(|v| v.as_str()).unwrap_or("Custom"),
                d.to_string(),
                do_.get("updatedAt").and_then(|v| v.as_str()).unwrap_or(""),
            ])
            .map_err(db_err)?;
        }
    }

    tx.execute("DELETE FROM settings", []).map_err(db_err)?;
    if let Some(settings) = obj.get("settings").and_then(|s| s.as_object()) {
        let mut stmt = tx.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2)").map_err(db_err)?;
        for (k, v) in settings {
            stmt.execute(params![k, v.to_string()]).map_err(db_err)?;
        }
    }

    tx.execute("DELETE FROM alarms", []).map_err(db_err)?;
    if let Some(alarms) = obj.get("alarms").and_then(|a| a.as_array()) {
        let mut stmt = tx.prepare("INSERT INTO alarms (id, data) VALUES (?1, ?2)").map_err(db_err)?;
        for a in alarms {
            let Some(id) = a.get("id").and_then(|v| v.as_str()) else { continue };
            stmt.execute(params![id, a.to_string()]).map_err(db_err)?;
        }
    }

    tx.execute("DELETE FROM collections", []).map_err(db_err)?;
    if let Some(collections) = obj.get("collections").and_then(|c| c.as_array()) {
        let mut stmt = tx.prepare("INSERT INTO collections (id, name, data) VALUES (?1, ?2, ?3)").map_err(db_err)?;
        for c in collections {
            let Some(id) = c.get("id").and_then(|v| v.as_str()) else { continue };
            stmt.execute(params![id, c.get("name").and_then(|v| v.as_str()).unwrap_or("Collection"), c.to_string()])
                .map_err(db_err)?;
        }
    }

    tx.execute("DELETE FROM favorites", []).map_err(db_err)?;
    if let Some(favorites) = obj.get("favorites").and_then(|f| f.as_array()) {
        let mut stmt = tx.prepare("INSERT OR IGNORE INTO favorites (design_id) VALUES (?1)").map_err(db_err)?;
        for f in favorites {
            if let Some(id) = f.as_str() {
                stmt.execute(params![id]).map_err(db_err)?;
            }
        }
    }

    tx.execute("DELETE FROM shortcut_overrides", []).map_err(db_err)?;
    if let Some(shortcuts) = obj.get("shortcuts").and_then(|s| s.as_array()) {
        let mut stmt = tx.prepare("INSERT OR REPLACE INTO shortcut_overrides (key, accel) VALUES (?1, ?2)").map_err(db_err)?;
        for s in shortcuts {
            let id = s.get("id").and_then(|v| v.as_str());
            let accel = s.get("accel").and_then(|v| v.as_str());
            if let (Some(id), Some(accel)) = (id, accel) {
                stmt.execute(params![id, accel]).map_err(db_err)?;
            }
        }
    }

    tx.commit().map_err(db_err)?;
    Ok(())
}

/// Load the whole state as a JSON string. Returns None on first run.
pub fn load_state_impl(conn: &Connection) -> Result<Option<String>, String> {
    let design_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM designs", [], |r| r.get(0))
        .map_err(db_err)?;
    let settings_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
        .map_err(db_err)?;
    if design_count == 0 && settings_count == 0 {
        return Ok(None);
    }

    let mut designs: Vec<Value> = Vec::new();
    {
        let mut stmt = conn
            .prepare("SELECT data FROM designs ORDER BY updated_at DESC")
            .map_err(db_err)?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(db_err)?;
        for row in rows {
            let raw = row.map_err(db_err)?;
            if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                designs.push(v);
            }
        }
    }

    let mut settings = Map::new();
    {
        let mut stmt = conn.prepare("SELECT key, value FROM settings").map_err(db_err)?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(db_err)?;
        for row in rows {
            let (k, v) = row.map_err(db_err)?;
            if let Ok(parsed) = serde_json::from_str::<Value>(&v) {
                settings.insert(k, parsed);
            }
        }
    }

    let mut alarms: Vec<Value> = Vec::new();
    {
        let mut stmt = conn.prepare("SELECT data FROM alarms").map_err(db_err)?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(db_err)?;
        for row in rows {
            if let Ok(v) = serde_json::from_str::<Value>(&row.map_err(db_err)?) {
                alarms.push(v);
            }
        }
    }

    let mut collections: Vec<Value> = Vec::new();
    {
        let mut stmt = conn.prepare("SELECT data FROM collections").map_err(db_err)?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(db_err)?;
        for row in rows {
            if let Ok(v) = serde_json::from_str::<Value>(&row.map_err(db_err)?) {
                collections.push(v);
            }
        }
    }

    let mut favorites: Vec<Value> = Vec::new();
    {
        let mut stmt = conn.prepare("SELECT design_id FROM favorites").map_err(db_err)?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(db_err)?;
        for row in rows {
            favorites.push(Value::String(row.map_err(db_err)?));
        }
    }

    let state = json!({
        "version": 1,
        "designs": designs,
        "settings": Value::Object(settings),
        "alarms": alarms,
        "collections": collections,
        "favorites": favorites,
    });
    serde_json::to_string(&state)
        .map(Some)
        .map_err(|e| format!("Could not serialize state: {e}"))
}

/* ------------------------------ Granular design API ------------------------------ */

pub fn list_designs_impl(conn: &Connection) -> Result<Vec<Value>, String> {
    let mut stmt = conn
        .prepare("SELECT data FROM designs ORDER BY updated_at DESC")
        .map_err(db_err)?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0)).map_err(db_err)?;
    let mut out = Vec::new();
    for row in rows {
        if let Ok(v) = serde_json::from_str::<Value>(&row.map_err(db_err)?) {
            out.push(v);
        }
    }
    Ok(out)
}

pub fn get_design_impl(conn: &Connection, id: &str) -> Result<Option<Value>, String> {
    let raw: Option<String> = conn
        .query_row("SELECT data FROM designs WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(db_err)?;
    Ok(raw.and_then(|s| serde_json::from_str::<Value>(&s).ok()))
}

pub fn upsert_design_impl(conn: &Connection, design_json: &str) -> Result<(), String> {
    let value: Value = serde_json::from_str(design_json).map_err(|e| format!("Invalid design JSON: {e}"))?;
    let obj = value.as_object().ok_or_else(|| "Design must be a JSON object.".to_string())?;
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty() && s.len() <= 96)
        .ok_or_else(|| "Design is missing an id.".to_string())?;
    let origin = obj.get("origin").and_then(|v| v.as_str()).unwrap_or("user");
    if origin == "builtin" {
        return Err("Built-in presets cannot be overwritten.".to_string());
    }
    conn.execute(
        "INSERT INTO designs (id, name, origin, family, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, origin = excluded.origin, family = excluded.family, data = excluded.data, updated_at = excluded.updated_at",
        params![
            id,
            obj.get("name").and_then(|v| v.as_str()).unwrap_or("Untitled Design"),
            origin,
            obj.get("family").and_then(|v| v.as_str()).unwrap_or("Custom"),
            value.to_string(),
            obj.get("updatedAt").and_then(|v| v.as_str()).unwrap_or(""),
        ],
    )
    .map_err(db_err)?;
    Ok(())
}

pub fn delete_design_impl(conn: &Connection, id: &str) -> Result<bool, String> {
    let n = conn.execute("DELETE FROM designs WHERE id = ?1 AND origin != 'builtin'", params![id]).map_err(db_err)?;
    conn.execute("DELETE FROM favorites WHERE design_id = ?1", params![id]).map_err(db_err)?;
    Ok(n > 0)
}

pub fn set_favorite_impl(conn: &Connection, id: &str, favorite: bool) -> Result<(), String> {
    if favorite {
        conn.execute("INSERT OR IGNORE INTO favorites (design_id) VALUES (?1)", params![id]).map_err(db_err)?;
    } else {
        conn.execute("DELETE FROM favorites WHERE design_id = ?1", params![id]).map_err(db_err)?;
    }
    Ok(())
}

pub fn list_assets_impl(conn: &Connection) -> Result<Vec<Value>, String> {
    let mut stmt = conn
        .prepare("SELECT id, name, kind, file_path, created_at FROM assets ORDER BY created_at DESC")
        .map_err(db_err)?;
    let rows = stmt
        .query_map([], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "name": r.get::<_, String>(1)?,
                "kind": r.get::<_, String>(2)?,
                "filePath": r.get::<_, String>(3)?,
                "createdAt": r.get::<_, String>(4)?,
            }))
        })
        .map_err(db_err)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(db_err)?);
    }
    Ok(out)
}

/// Remove an asset row. Files in the assets folder are managed separately.
pub fn delete_asset_impl(conn: &Connection, id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM assets WHERE id = ?1", params![id]).map_err(db_err)?;
    Ok(())
}

/// Create a consistent backup with VACUUM INTO. Target must be a new file path.
pub fn backup_to(conn: &Connection, target: &Path) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Could not create backup folder: {e}"))?;
    }
    if target.exists() {
        let _ = std::fs::remove_file(target);
    }
    let target_str = target.to_string_lossy().to_string();
    conn.execute("VACUUM INTO ?1", params![target_str]).map_err(db_err)?;
    Ok(())
}
