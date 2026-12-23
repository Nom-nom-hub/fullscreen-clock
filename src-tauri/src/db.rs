//! SQLite layer. Designs, settings, alarms, collections, favorites, assets and
//! shortcut overrides live in a local database file. Large binaries never go in
//! SQLite: imported images/video are stored as files in the app data folder.

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::path::Path;

pub const SCHEMA_VERSION: i64 = 1;

/// Reserved state_extra key for the whole-state revision (optimistic lock).
const REVISION_KEY: &str = "__state_revision";

fn db_err(e: rusqlite::Error) -> String {
    format!("Database error: {e}")
}

fn stored_revision(conn: &Connection) -> Result<i64, String> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM state_extra WHERE key = ?1",
            params![REVISION_KEY],
            |r| r.get(0),
        )
        .optional()
        .map_err(db_err)?;
    Ok(raw.and_then(|s| s.parse::<i64>().ok()).unwrap_or(0))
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
    if version < 2 {
        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS state_extra (
                 key TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );
             PRAGMA user_version = 2;
             COMMIT;",
        )
        .map_err(db_err)?;
    }
    Ok(())
}

/* ------------------------------ Whole-state API ------------------------------ */

/// Persist the complete frontend state in one transaction. `json` must be an object.
/// Returns `(saved, revision)`: a snapshot older than the stored revision is ignored.
pub fn save_state_impl(conn: &mut Connection, json: &str) -> Result<(bool, i64), String> {
    save_state_impl_with_force(conn, json, false)
}

/// Like `save_state_impl`, with `force` bypassing the revision check (used only
/// when replacing unreadable data with a recovered backup).
pub fn save_state_impl_with_force(conn: &mut Connection, json: &str, force: bool) -> Result<(bool, i64), String> {
    let value: Value = serde_json::from_str(json).map_err(|e| format!("Invalid state JSON: {e}"))?;
    let obj = value.as_object().ok_or_else(|| "State must be a JSON object.".to_string())?;
    let tx = conn.transaction().map_err(db_err)?;
    let current_revision = stored_revision(&tx)?;
    let incoming_revision = obj.get("revision").and_then(|v| v.as_i64());
    if !force {
        // A snapshot with no revision comes from an older app build and counts as
        // revision 0; once the database has advanced it must not overwrite newer data.
        let base = incoming_revision.unwrap_or(0);
        if base < current_revision {
            // Another window saved a newer snapshot. Never let an older one overwrite it.
            return Ok((false, current_revision));
        }
    }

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

    // Everything not stored in a table of its own (marketplace installs and sources,
    // reusable components, version history, backup timestamp, ...) goes in state_extra
    // as one JSON value per top-level key, so it survives restarts and updates.
    const HANDLED: [&str; 8] = ["version", "designs", "settings", "alarms", "collections", "favorites", "shortcuts", "revision"];
    tx.execute("DELETE FROM state_extra", []).map_err(db_err)?;
    {
        let mut stmt = tx.prepare("INSERT INTO state_extra (key, value) VALUES (?1, ?2)").map_err(db_err)?;
        for (k, v) in obj {
            if HANDLED.contains(&k.as_str()) {
                continue;
            }
            if v.is_null() {
                continue;
            }
            stmt.execute(params![k, v.to_string()]).map_err(db_err)?;
        }
    }
    let next_revision = current_revision.max(incoming_revision.unwrap_or(current_revision)) + 1;
    tx.execute(
        "INSERT INTO state_extra (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![REVISION_KEY, next_revision.to_string()],
    )
    .map_err(db_err)?;

    tx.commit().map_err(db_err)?;
    Ok((true, next_revision))
}

/// Load the whole state as a JSON string. Returns None on first run.
pub fn load_state_impl(conn: &Connection) -> Result<Option<String>, String> {
    let design_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM designs", [], |r| r.get(0))
        .map_err(db_err)?;
    let settings_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM settings", [], |r| r.get(0))
        .map_err(db_err)?;
    let extra_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM state_extra", [], |r| r.get(0))
        .map_err(db_err)?;
    let revision = stored_revision(conn)?;
    if design_count == 0 && settings_count == 0 && extra_count == 0 {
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

    let mut state = json!({
        "version": 1,
        "designs": designs,
        "settings": Value::Object(settings),
        "alarms": alarms,
        "collections": collections,
        "favorites": favorites,
        "revision": revision,
    });
    {
        let mut stmt = conn.prepare("SELECT key, value FROM state_extra").map_err(db_err)?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(db_err)?;
        if let Some(map) = state.as_object_mut() {
            for row in rows {
                let (k, v) = row.map_err(db_err)?;
                if k == REVISION_KEY {
                    continue;
                }
                if let Ok(parsed) = serde_json::from_str::<Value>(&v) {
                    map.insert(k, parsed);
                }
            }
        }
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db(name: &str) -> (Connection, std::path::PathBuf) {
        let path = std::env::temp_dir().join(format!("fsc-test-{}-{}.db", name, std::process::id()));
        let _ = std::fs::remove_file(&path);
        let conn = open(&path).expect("open db");
        (conn, path)
    }

    #[test]
    fn whole_state_keeps_marketplace_and_other_extras() {
        let (mut conn, path) = temp_db("extras");
        let input = json!({
            "version": 1,
            "designs": [{"id": "design-1", "name": "Aurora", "origin": "imported", "config": {}}],
            "settings": {"time": {"hourCycle": "12h"}},
            "alarms": [],
            "collections": [],
            "favorites": ["design-1"],
            "history": [{"id": "v1", "designId": "design-1"}],
            "lastBackupAt": 1234,
            "components": [{"id": "cmp-1", "name": "My component"}],
            "marketplace": {
                "sources": [{"id": "official", "name": "Official", "url": "https://example.test/catalog.json", "official": true}],
                "installed": [{"installId": "mkt-1", "catalogId": "aurora-grid", "sourceId": "official", "kind": "design", "designIds": ["design-1"]}],
                "shaders": [],
                "catalogs": {}
            }
        });
        save_state_impl(&mut conn, &input.to_string()).expect("save");
        let raw = load_state_impl(&conn).expect("load").expect("state");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"][0]["catalogId"], "aurora-grid");
        assert_eq!(out["marketplace"]["installed"][0]["designIds"][0], "design-1");
        assert_eq!(out["marketplace"]["sources"][0]["id"], "official");
        assert_eq!(out["components"][0]["id"], "cmp-1");
        assert_eq!(out["history"][0]["id"], "v1");
        assert_eq!(out["lastBackupAt"], 1234);
        assert_eq!(out["settings"]["time"]["hourCycle"], "12h");
        assert_eq!(out["designs"].as_array().unwrap().len(), 1);
        // Builtins are never stored.
        let with_builtin = json!({"version": 1, "revision": out["revision"].clone(), "designs": [{"id": "builtin-1", "name": "B", "origin": "builtin"}], "settings": {"a": 1}, "marketplace": {"installed": []}});
        save_state_impl(&mut conn, &with_builtin.to_string()).expect("save 2");
        let raw2 = load_state_impl(&conn).expect("load 2").expect("state 2");
        let out2: Value = serde_json::from_str(&raw2).unwrap();
        assert_eq!(out2["designs"].as_array().unwrap().len(), 0);
        // Uninstalling clears the record.
        let cleared = json!({"version": 1, "revision": out2["revision"].clone(), "designs": [], "settings": {"a": 1}, "marketplace": {"installed": []}});
        save_state_impl(&mut conn, &cleared.to_string()).expect("save 3");
        let raw3 = load_state_impl(&conn).expect("load 3").expect("state 3");
        let out3: Value = serde_json::from_str(&raw3).unwrap();
        assert_eq!(out3["marketplace"]["installed"].as_array().unwrap().len(), 0);
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn playlists_and_schema_version_survive_restart_and_database_reopen() {
        let (mut conn, path) = temp_db("playlists");
        let input = json!({
            "version": 1,
            "schemaVersion": 2,
            "designs": [],
            "settings": {
                "monitors": {
                    "assignments": {},
                    "playlists": { "display-a": "pl-1" }
                }
            },
            "alarms": [],
            "collections": [],
            "favorites": [],
            "playlists": [{
                "schemaVersion": 1,
                "id": "pl-1",
                "name": "Morning",
                "shape": "rotate",
                "designIds": ["preset-a", "preset-b"],
                "rotateMinutes": 5,
                "dayWindows": [],
                "resumeDesignId": "preset-b",
                "resumeAt": 1700000000000i64
            }]
        });
        save_state_impl(&mut conn, &input.to_string()).expect("save playlists");
        drop(conn);
        // Reopen the same database file: this is what a restart or an app update does.
        let conn = open(&path).expect("reopen db");
        let raw = load_state_impl(&conn).expect("load").expect("state");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["schemaVersion"], 2);
        assert_eq!(out["playlists"][0]["id"], "pl-1");
        assert_eq!(out["playlists"][0]["name"], "Morning");
        assert_eq!(out["playlists"][0]["rotateMinutes"], 5);
        assert_eq!(out["playlists"][0]["designIds"][1], "preset-b");
        assert_eq!(out["playlists"][0]["resumeDesignId"], "preset-b");
        assert_eq!(out["playlists"][0]["resumeAt"], 1700000000000i64);
        assert_eq!(out["settings"]["monitors"]["playlists"]["display-a"], "pl-1");
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn migration_adds_state_extra_to_an_existing_v1_database() {
        let path = std::env::temp_dir().join(format!("fsc-test-mig-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch("CREATE TABLE designs (id TEXT PRIMARY KEY, name TEXT NOT NULL, origin TEXT NOT NULL, family TEXT, data TEXT NOT NULL, updated_at TEXT); PRAGMA user_version = 1;").unwrap();
        }
        let conn = open(&path).expect("open migrates");
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 2);
        let exists: i64 = conn.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='state_extra'", [], |r| r.get(0)).unwrap();
        assert_eq!(exists, 1);
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn migration_from_1_3_3_database_keeps_marketplace_record_across_restart() {
        let path = std::env::temp_dir().join(format!("fsc-test-mig133-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        // Exact schema written by Fullscreen Clock 1.3.3: all v1 tables, user_version 1.
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "BEGIN;
                 CREATE TABLE designs (
                     id TEXT PRIMARY KEY,
                     name TEXT NOT NULL,
                     origin TEXT NOT NULL,
                     family TEXT,
                     data TEXT NOT NULL,
                     updated_at TEXT
                 );
                 CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 CREATE TABLE alarms (id TEXT PRIMARY KEY, data TEXT NOT NULL);
                 CREATE TABLE collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL);
                 CREATE TABLE favorites (design_id TEXT PRIMARY KEY);
                 CREATE TABLE assets (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, file_path TEXT NOT NULL, created_at TEXT NOT NULL);
                 CREATE TABLE shortcut_overrides (key TEXT PRIMARY KEY, accel TEXT NOT NULL);
                 CREATE INDEX idx_designs_updated ON designs(updated_at);
                 INSERT INTO designs (id, name, origin, family, data, updated_at)
                     VALUES ('design-1', 'Aurora', 'imported', 'Custom', '{\"id\":\"design-1\",\"name\":\"Aurora\",\"origin\":\"imported\",\"elements\":[]}', '2026-12-22T20:00:00Z');
                 INSERT INTO settings (key, value) VALUES ('time', '{\"hourCycle\":\"12h\"}');
                 PRAGMA user_version = 1;
                 COMMIT;",
            )
            .unwrap();
        }
        // 1.3.4 opens the 1.3.3 file: it migrates to user_version 2 without losing rows.
        let mut conn = open(&path).expect("open migrates 1.3.3 db");
        let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 2);
        let before = load_state_impl(&conn).expect("load before save").expect("state before save");
        let before_json: Value = serde_json::from_str(&before).unwrap();
        assert_eq!(before_json["designs"].as_array().unwrap().len(), 1);
        assert_eq!(before_json["settings"]["time"]["hourCycle"], "12h");

        // Save a state that has a marketplace install record, then close and reopen (restart / update).
        let mut state: Value = before_json.clone();
        state["marketplace"] = json!({
            "sources": [{"id": "official", "name": "Official", "url": "https://example.test/catalog.json", "official": true}],
            "installed": [{"installId": "mkt-1", "catalogId": "fc-oled-fern", "sourceId": "official", "kind": "design", "designIds": ["design-1"]}],
            "shaders": [],
            "catalogs": {}
        });
        save_state_impl(&mut conn, &state.to_string()).expect("save with marketplace record");
        drop(conn);

        let conn = open(&path).expect("reopen migrated db");
        let raw = load_state_impl(&conn).expect("load after reopen").expect("state after reopen");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"][0]["catalogId"], "fc-oled-fern");
        assert_eq!(out["marketplace"]["installed"][0]["sourceId"], "official");
        assert_eq!(out["designs"].as_array().unwrap().len(), 1);
        assert_eq!(out["designs"][0]["id"], "design-1");
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn extras_alone_count_as_saved_state() {
        let (mut conn, path) = temp_db("extras-only");
        // No designs or settings, but marketplace records live in state_extra.
        let input = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "alarms": [],
            "collections": [],
            "favorites": [],
            "marketplace": {"installed": [{"installId": "mkt-1", "catalogId": "aurora-grid"}]}
        });
        let (saved, revision) = save_state_impl(&mut conn, &input.to_string()).expect("save extras");
        assert!(saved);
        assert_eq!(revision, 1);
        let raw = load_state_impl(&conn).expect("load").expect("state with only extras");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"][0]["catalogId"], "aurora-grid");
        assert_eq!(out["revision"], 1);
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn stale_snapshot_does_not_overwrite_newer_install_records() {
        let (mut conn, path) = temp_db("stale");
        let newer = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "marketplace": {"installed": [{"installId": "mkt-new", "catalogId": "aurora-grid"}]}
        });
        let (saved, rev1) = save_state_impl(&mut conn, &newer.to_string()).expect("save newer");
        assert!(saved);
        assert_eq!(rev1, 1);

        // A second window still holds the snapshot it loaded before the install (revision 0).
        let older = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "revision": 0,
            "marketplace": {"installed": []}
        });
        let (saved, rev2) = save_state_impl(&mut conn, &older.to_string()).expect("stale save");
        assert!(!saved, "an older snapshot must not be written");
        assert_eq!(rev2, 1);
        let raw = load_state_impl(&conn).expect("load").expect("state");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"][0]["installId"], "mkt-new");
        assert_eq!(out["revision"], 1);

        // A save based on the current revision is accepted and advances it.
        let current = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "revision": 1,
            "marketplace": {"installed": []}
        });
        let (saved, rev3) = save_state_impl(&mut conn, &current.to_string()).expect("current save");
        assert!(saved);
        assert_eq!(rev3, 2);
        let raw2 = load_state_impl(&conn).expect("load 2").expect("state 2");
        let out2: Value = serde_json::from_str(&raw2).unwrap();
        assert_eq!(out2["marketplace"]["installed"].as_array().unwrap().len(), 0);
        assert_eq!(out2["revision"], 2);
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn snapshot_without_revision_is_rejected_after_first_save() {
        let (mut conn, path) = temp_db("legacy-stale");
        let newer = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "marketplace": {"installed": [{"installId": "mkt-new", "catalogId": "aurora-grid"}]}
        });
        let (saved, rev1) = save_state_impl(&mut conn, &newer.to_string()).expect("save newer");
        assert!(saved);
        assert_eq!(rev1, 1);

        // An older app build writes no revision field at all.
        let legacy = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "marketplace": {"installed": []}
        });
        let (saved, rev2) = save_state_impl(&mut conn, &legacy.to_string()).expect("legacy save");
        assert!(!saved, "a snapshot with no revision must not overwrite revision 1");
        assert_eq!(rev2, 1);
        let raw = load_state_impl(&conn).expect("load").expect("state");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"][0]["installId"], "mkt-new");
        drop(conn);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn force_save_replaces_a_newer_snapshot_for_backup_recovery() {
        let (mut conn, path) = temp_db("force");
        let newer = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "marketplace": {"installed": [{"installId": "mkt-new", "catalogId": "aurora-grid"}]}
        });
        let (saved, rev1) = save_state_impl(&mut conn, &newer.to_string()).expect("save newer");
        assert!(saved);
        assert_eq!(rev1, 1);

        // A recovered backup predates the current revision and is written on purpose.
        let recovered = json!({
            "version": 1,
            "designs": [],
            "settings": {},
            "revision": 0,
            "marketplace": {"installed": []}
        });
        let (saved, rev2) = save_state_impl_with_force(&mut conn, &recovered.to_string(), true).expect("force save");
        assert!(saved);
        assert_eq!(rev2, 2);
        let raw = load_state_impl(&conn).expect("load").expect("state");
        let out: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(out["marketplace"]["installed"].as_array().unwrap().len(), 0);
        assert_eq!(out["revision"], 2);
        drop(conn);
        let _ = std::fs::remove_file(path);
    }
}
