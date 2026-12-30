//! Fullscreen Clock — Tauri 2 backend entry point.
//! Layers: db (SQLite) → commands/* (Tauri commands) → frontend (React).
//! The tray, global shortcuts and window lifecycle are wired here.

mod commands;
mod db;
mod state;

use commands::shortcuts::{DEFAULT_OPEN_CLOCK, DEFAULT_SCREENSAVER, DEFAULT_SHOW_APP};
use state::AppState;
use std::sync::atomic::Ordering;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_clock = MenuItem::with_id(app, "tray-open-clock", "Open Clock", true, None::<&str>)?;
    let studio = MenuItem::with_id(app, "tray-studio", "Design Studio", true, None::<&str>)?;
    let library = MenuItem::with_id(app, "tray-library", "Design Library", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "tray-settings", "Settings", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "tray-quit", "Quit Fullscreen Clock", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_clock, &studio, &library, &settings, &separator, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("Fullscreen Clock")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-open-clock" => commands::windows::open_clock_on_default(app),
            "tray-studio" => {
                commands::windows::show_main_window(app);
                let _ = app.emit_to("main", "navigate", "studio");
            }
            "tray-library" => {
                commands::windows::show_main_window(app);
                let _ = app.emit_to("main", "navigate", "library");
            }
            "tray-settings" => {
                commands::windows::show_main_window(app);
                let _ = app.emit_to("main", "navigate", "settings");
            }
            "tray-quit" => {
                app.state::<AppState>().quitting.store(true, Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                commands::windows::show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must run first: a second launch (for example from a .fsc file in Explorer)
        // hands its argv to this running instance, then exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(path) = commands::fsc::find_fsc_arg(&argv) {
                commands::fsc::queue_fsc_open(app, path);
            }
            commands::windows::show_main_window(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(commands::shortcuts::on_shortcut)
                .build(),
        )
        // In-app updates: the updater plugin reads the signed latest.json manifest published
        // with each GitHub release; the process plugin restarts the app after an install.
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            // state + designs (SQLite)
            commands::db::load_state,
            commands::db::save_state,
            commands::db::list_designs,
            commands::db::get_design,
            commands::db::upsert_design,
            commands::db::delete_design,
            commands::db::set_favorite,
            commands::db::list_assets,
            commands::db::delete_asset,
            commands::db::backup_database,
            commands::db::restore_database,
            commands::db::get_shortcut_overrides,
            // automatic JSON backups
            commands::backups::create_backup,
            commands::backups::list_backups,
            commands::backups::read_backup,
            commands::backups::delete_backup,
            // displays + clock windows
            commands::display::list_monitors,
            commands::windows::open_clock,
            commands::windows::close_clock,
            commands::windows::list_clock_windows,
            commands::windows::apply_clock_updates,
            commands::windows::get_clock_window_update,
            commands::windows::focus_clock,
            commands::windows::refresh_clock_windows,
            commands::windows::set_always_on_top,
            commands::windows::set_fullscreen,
            commands::windows::show_main,
            commands::windows::open_in_studio,
            commands::windows::take_pending_open_design,
            commands::windows::clear_pending_open_design,
            commands::windows::relay_user_activity,
            // windows integration
            commands::startup::set_startup,
            commands::startup::get_startup,
            commands::shortcuts::register_global_shortcuts,
            commands::shortcuts::unregister_global_shortcuts,
            commands::notifications::notify,
            // files + info
            commands::filesystem::write_export,
            commands::filesystem::save_asset,
            commands::fsc::read_fsc_file,
            commands::fsc::write_marketplace_package,
            commands::fsc::take_pending_fsc_file,
            commands::fsc::clear_pending_fsc_file,
            commands::info::get_info,
        ])
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            std::fs::create_dir_all(data_dir.join("assets"))?;
            let db_path = data_dir.join("fullscreen-clock.db");
            let conn = db::open(&db_path).map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(AppState::new(conn, db_path));

            // A `.fsc` file passed at launch (Windows file association) opens on an install confirm.
            let launch_args: Vec<String> = std::env::args().collect();
            if let Some(path) = commands::fsc::find_fsc_arg(&launch_args) {
                commands::fsc::queue_fsc_open(app.handle(), path);
            }

            build_tray(app.handle())?;

            match commands::shortcuts::register_internal(app.handle(), DEFAULT_OPEN_CLOCK, DEFAULT_SHOW_APP, DEFAULT_SCREENSAVER) {
                Ok(errors) if errors.is_empty() => {}
                Ok(errors) => eprintln!("Some global shortcuts could not be registered: {}", errors.join("; ")),
                Err(e) => eprintln!("Global shortcuts unavailable: {e}"),
            }

            // Sleep/resume watcher: after a suspend the wall clock jumps forward by more than
            // the 1 s tick, so a gap over 5 s (or a backwards jump) means the machine resumed.
            // Tell the frontend and re-place the clock windows on their displays.
            let watcher = app.handle().clone();
            std::thread::spawn(move || {
                use std::time::{Duration, SystemTime};
                let mut last = SystemTime::now();
                loop {
                    std::thread::sleep(Duration::from_secs(1));
                    let now = SystemTime::now();
                    let jumped = match now.duration_since(last) {
                        Ok(gap) => gap > Duration::from_secs(5),
                        Err(_) => true,
                    };
                    last = now;
                    if jumped {
                        let _ = watcher.emit("system-resume", ());
                        commands::windows::refresh_clock_windows_internal(&watcher);
                    }
                }
            });
            // Display watcher: notice hot-plug, unplug, resolution and layout changes even while
            // the app is idle. Emit to the frontend and re-place open clock windows by identity.
            let display_watcher = app.handle().clone();
            std::thread::spawn(move || {
                use std::time::Duration;
                let mut last = commands::display::display_signature(&display_watcher);
                loop {
                    std::thread::sleep(Duration::from_secs(2));
                    let now = commands::display::display_signature(&display_watcher);
                    // Compare even an empty signature: a transient failure followed by recovery is a change too.
                    let changed = now != last;
                    last = now;
                    if changed {
                        let _ = display_watcher.emit("displays-changed", ());
                        commands::windows::refresh_clock_windows_internal(&display_watcher);
                    }
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Closing the main window hides it to the tray. Quit from the tray exits fully.
                if window.label() == "main" {
                    let state = window.state::<AppState>();
                    if !state.quitting.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                // Clock windows close normally. Clock Mode can always exit with Escape.
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Fullscreen Clock");
}
