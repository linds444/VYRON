use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Default, Serialize, Deserialize)]
struct Preferences {
    shortcut: Option<String>,
    bounds: Option<(i32, i32, u32, u32)>,
}

#[derive(Default, Serialize, Clone)]
pub struct Bindings {
    active: Option<String>,
    pub emergency: bool,
}

static BINDINGS: Mutex<Bindings> = Mutex::new(Bindings {
    active: None,
    emergency: false,
});

fn read(app: &AppHandle) -> Preferences {
    app.path()
        .app_config_dir()
        .ok()
        .and_then(|dir| std::fs::read(dir.join("desktop.json")).ok())
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, prefs: &Preferences) -> Result<(), String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let data = serde_json::to_vec(prefs).map_err(|e| e.to_string())?;
    std::fs::write(dir.join("desktop.json"), data).map_err(|e| e.to_string())
}

fn register(app: &AppHandle, key: &str) -> Result<(), String> {
    app.global_shortcut()
        .on_shortcut(key, |app, _, event| {
            if event.state == ShortcutState::Pressed {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        })
        .map_err(|_| "Shortcut unavailable. Choose a different key.".to_owned())
}

pub fn restore(app: &AppHandle, emergency: bool) {
    let prefs = read(app);
    let key = prefs
        .shortcut
        .or_else(|| std::env::var("VYRON_SHOW_SHORTCUT").ok())
        .unwrap_or_else(|| "CommandOrControl+Shift+F9".into());
    let active = register(app, &key).ok().map(|_| key);
    *BINDINGS.lock().unwrap() = Bindings { active, emergency };
    if let (Some(window), Some((x, y, w, h))) = (app.get_webview_window("main"), prefs.bounds) {
        if let Ok(monitors) = window.available_monitors() {
            for monitor in monitors {
                let p = monitor.position();
                let size = monitor.size();
                if x >= p.x
                    && y >= p.y
                    && i64::from(x) + 160 < i64::from(p.x) + i64::from(size.width)
                    && i64::from(y) + 80 < i64::from(p.y) + i64::from(size.height)
                {
                    let _ =
                        window.set_size(PhysicalSize::new(w.min(size.width), h.min(size.height)));
                    let _ = window.set_position(PhysicalPosition::new(x, y));
                    break;
                }
            }
        }
    }
}

pub fn remember(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_minimized().unwrap_or(true) || window.is_maximized().unwrap_or(true) {
            return;
        }
        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
            let mut prefs = read(app);
            prefs.bounds = Some((pos.x, pos.y, size.width, size.height));
            let _ = save(app, &prefs);
        }
    }
}

#[tauri::command]
pub fn desktop_bindings(app: AppHandle, key: Option<String>) -> Result<Bindings, String> {
    let mut state = BINDINGS.lock().map_err(|_| "Settings unavailable")?;
    if let Some(key) = key {
        if !matches!(
            key.as_str(),
            "CommandOrControl+Shift+F8"
                | "CommandOrControl+Shift+F9"
                | "CommandOrControl+Shift+F10"
                | "CommandOrControl+Shift+F11"
        ) {
            return Err("Unsupported shortcut".into());
        }
        if state.active.as_ref() != Some(&key) {
            register(&app, &key)?;
            let mut prefs = read(&app);
            prefs.shortcut = Some(key.clone());
            if save(&app, &prefs).is_err() {
                let _ = app.global_shortcut().unregister(key.as_str());
                return Err("Unable to save shortcut".into());
            }
            if let Some(old) = state.active.replace(key) {
                let _ = app.global_shortcut().unregister(old.as_str());
            }
        }
    }
    Ok(state.clone())
}
