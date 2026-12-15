mod audio;
mod lyrics;
mod media;
mod wallpaper;

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{
    menu::{CheckMenuItem, CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WebviewWindow, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

/// Passed by the Windows startup entry, so a launch at sign-in starts quietly in the tray.
const AUTOSTART_ARG: &str = "--autostart";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VisualConfig {
    pub effect: String,
    pub background: String,
    pub font: String,
    pub color: String,
    pub align: String,
    pub bloom: String,
    pub stars: String,
    pub edge_pulse: bool,
    pub lock_view: bool,
    pub lyric_offset: f64,
    /// "roman" shows Hindi/Punjabi lyrics in Hinglish, "native" in their own script.
    #[serde(default = "default_lyric_script")]
    pub lyric_script: String,
    /// Starry effect shapes: "mix", "real" constellations, "random" ones, or "patterns".
    #[serde(default = "default_starry_shapes")]
    pub starry_shapes: String,
}

fn default_starry_shapes() -> String {
    "mix".to_string()
}

fn default_lyric_script() -> String {
    "roman".to_string()
}

impl Default for VisualConfig {
    fn default() -> Self {
        Self {
            effect: "Starry".to_string(),
            background: "black".to_string(),
            font: "auto".to_string(),
            color: "auto".to_string(),
            align: "auto".to_string(),
            bloom: "subtle".to_string(),
            stars: "subtle".to_string(),
            edge_pulse: true,
            lock_view: false,
            lyric_offset: 0.0,
            lyric_script: default_lyric_script(),
            starry_shapes: default_starry_shapes(),
        }
    }
}

struct AppUiState {
    always_on_top: Mutex<bool>,
    wallpaper_mode: Mutex<bool>,
    config: Mutex<VisualConfig>,
    tray_aot_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_wp_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_edge_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_lock_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    tray_autostart_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowStatePayload {
    always_on_top: bool,
    fullscreen: bool,
    wallpaper_mode: bool,
}

/// The main window, recreated from the config if it was ever destroyed, so "Show" from the
/// tray always has something to show.
fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(win) = app.get_webview_window("main") {
        return Some(win);
    }
    let cfg = app.config().app.windows.iter().find(|w| w.label == "main")?.clone();
    tauri::WebviewWindowBuilder::from_config(app, &cfg).ok()?.build().ok()
}

fn show_main(app: &AppHandle) {
    if let Some(win) = main_window(app) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

fn set_autostart_internal(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    let launcher = app.autolaunch();
    if enabled {
        launcher.enable().map_err(|e| e.to_string())?;
    } else {
        launcher.disable().map_err(|e| e.to_string())?;
    }
    let now = launcher.is_enabled().map_err(|e| e.to_string())?;
    if let Ok(guard) = app.state::<AppUiState>().tray_autostart_item.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_checked(now);
        }
    }
    let _ = app.emit("autostart-changed", now);
    Ok(now)
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    set_autostart_internal(&app, enabled)
}

fn broadcast_config(app: &AppHandle, cfg: &VisualConfig) {
    let _ = app.emit("visual-config-changed", cfg);
}

fn set_wallpaper_internal(app: &AppHandle, enable: bool) -> Result<bool, String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let active = wallpaper::apply_wallpaper_mode(&win, enable)?;

    let state = app.state::<AppUiState>();
    if let Ok(mut wp) = state.wallpaper_mode.lock() {
        *wp = active;
    }
    if active {
        if let Ok(mut aot) = state.always_on_top.lock() {
            *aot = false;
        }
        if let Ok(guard) = state.tray_aot_item.lock() {
            if let Some(ref item) = *guard {
                let _ = item.set_checked(false);
            }
        }
        let _ = app.emit("always-on-top-changed", false);
    } else if let Some(cust) = app.get_webview_window("customizer") {
        let _ = cust.hide();
    }

    if let Ok(guard) = state.tray_wp_item.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_checked(active);
        }
    }
    let _ = app.emit("wallpaper-mode-changed", active);
    Ok(active)
}

fn toggle_customizer_window(app: &AppHandle) {
    if let Some(cust) = app.get_webview_window("customizer") {
        if cust.is_visible().unwrap_or(false) {
            let _ = cust.hide();
        } else {
            let _ = cust.show();
            let _ = cust.unminimize();
            let _ = cust.set_focus();
        }
    }
}

#[tauri::command]
fn get_visual_config(state: State<AppUiState>) -> Result<VisualConfig, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

#[tauri::command]
fn update_visual_config(
    app: AppHandle,
    state: State<AppUiState>,
    config: VisualConfig,
) -> Result<VisualConfig, String> {
    {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        *guard = config.clone();
    }
    if let Ok(guard) = state.tray_edge_item.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_checked(config.edge_pulse);
        }
    }
    if let Ok(guard) = state.tray_lock_item.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_checked(config.lock_view);
        }
    }
    broadcast_config(&app, &config);
    Ok(config)
}

#[tauri::command]
fn open_customizer(app: AppHandle) {
    if let Some(cust) = app.get_webview_window("customizer") {
        let _ = cust.show();
        let _ = cust.unminimize();
        let _ = cust.set_focus();
    }
}

#[tauri::command]
fn hide_customizer(app: AppHandle) {
    if let Some(cust) = app.get_webview_window("customizer") {
        let _ = cust.hide();
    }
}

#[tauri::command]
fn toggle_always_on_top(app: AppHandle, state: State<AppUiState>) -> Result<bool, String> {
    let is_wp = *state.wallpaper_mode.lock().map_err(|e| e.to_string())?;
    if is_wp {
        let _ = set_wallpaper_internal(&app, false);
    }

    let mut aot = state.always_on_top.lock().map_err(|e| e.to_string())?;
    *aot = !*aot;
    let next = *aot;

    if let Some(win) = app.get_webview_window("main") {
        win.set_always_on_top(next).map_err(|e| e.to_string())?;
    }
    if let Ok(guard) = state.tray_aot_item.lock() {
        if let Some(ref item) = *guard {
            let _ = item.set_checked(next);
        }
    }
    let _ = app.emit("always-on-top-changed", next);
    Ok(next)
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle, state: State<AppUiState>) -> Result<bool, String> {
    let is_wp = *state.wallpaper_mode.lock().map_err(|e| e.to_string())?;
    if is_wp {
        let _ = set_wallpaper_internal(&app, false);
    }

    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;
    let current = win.is_fullscreen().map_err(|e| e.to_string())?;
    let next = !current;
    win.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
fn toggle_wallpaper_mode(app: AppHandle, state: State<AppUiState>) -> Result<bool, String> {
    let cur = *state.wallpaper_mode.lock().map_err(|e| e.to_string())?;
    set_wallpaper_internal(&app, !cur)
}

#[tauri::command]
fn get_window_state(app: AppHandle, state: State<AppUiState>) -> Result<WindowStatePayload, String> {
    let aot = *state.always_on_top.lock().map_err(|e| e.to_string())?;
    let wp = *state.wallpaper_mode.lock().map_err(|e| e.to_string())?;
    let fullscreen = app
        .get_webview_window("main")
        .and_then(|w| w.is_fullscreen().ok())
        .unwrap_or(false);
    Ok(WindowStatePayload {
        always_on_top: aot,
        fullscreen,
        wallpaper_mode: wp,
    })
}

fn toggle_main_visibility(app: &AppHandle) {
    let is_wp = app
        .state::<AppUiState>()
        .wallpaper_mode
        .lock()
        .map(|g| *g)
        .unwrap_or(false);
    if is_wp {
        toggle_customizer_window(app);
        return;
    }

    match app.get_webview_window("main") {
        Some(win) if win.is_visible().unwrap_or(false) => {
            let _ = win.hide();
        }
        _ => show_main(app),
    }
}

#[cfg(target_os = "windows")]
fn acquire_single_instance_guard() -> Option<isize> {
    use windows::core::w;
    use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE,
    };
    unsafe {
        if let Ok(handle) = CreateMutexW(None, false, w!("Local\\StarlitSingleInstance")) {
            if GetLastError() == ERROR_ALREADY_EXISTS {
                if let Ok(hwnd) = FindWindowW(None, w!("Starlit — Lyric Visualizer")) {
                    if !hwnd.0.is_null() {
                        let _ = ShowWindow(hwnd, SW_RESTORE);
                        let _ = SetForegroundWindow(hwnd);
                    }
                }
                return None;
            }
            return Some(handle.0 as isize);
        }
    }
    Some(0)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "windows")]
    let _instance_guard = match acquire_single_instance_guard() {
        Some(h) => h,
        None => return,
    };

    #[cfg(target_os = "windows")]
    if std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_none() {
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows",
        );
    }

    tauri::Builder::default()
        .manage(AppUiState {
            always_on_top: Mutex::new(false),
            wallpaper_mode: Mutex::new(false),
            config: Mutex::new(VisualConfig::default()),
            tray_aot_item: Mutex::new(None),
            tray_wp_item: Mutex::new(None),
            tray_edge_item: Mutex::new(None),
            tray_lock_item: Mutex::new(None),
            tray_autostart_item: Mutex::new(None),
        })
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_ARG]),
        ))
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Closing a window only hides it: Starlit keeps running in the tray (Quit is
                // in the tray menu). Destroying the main window used to leave the tray with
                // nothing to show.
                api.prevent_close();
                if window.label() == "main" {
                    let app = window.app_handle();
                    let is_wp = app
                        .state::<AppUiState>()
                        .wallpaper_mode
                        .lock()
                        .map(|g| *g)
                        .unwrap_or(false);
                    if is_wp {
                        let _ = set_wallpaper_internal(app, false);
                    }
                }
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            toggle_always_on_top,
            toggle_fullscreen,
            toggle_wallpaper_mode,
            get_window_state,
            get_visual_config,
            update_visual_config,
            open_customizer,
            hide_customizer,
            get_autostart,
            set_autostart,
            lyrics::fetch_lyrics,
            media::get_album_art,
        ])
        .setup(|app| {
            let show_hide_item =
                MenuItemBuilder::with_id("show_hide", "Show / Hide Visualizer").build(app)?;
            let customizer_item =
                MenuItemBuilder::with_id("open_customizer", "Customize Appearance...").build(app)?;
            let wp_item =
                CheckMenuItemBuilder::with_id("wallpaper_mode", "Desktop Wallpaper Mode")
                    .checked(false)
                    .build(app)?;
            let aot_item = CheckMenuItemBuilder::with_id("always_on_top", "Always on Top")
                .checked(false)
                .build(app)?;
            let lock_item = CheckMenuItemBuilder::with_id("toggle_lock", "Standby Lock Clock")
                .checked(false)
                .build(app)?;
            let edge_item = CheckMenuItemBuilder::with_id("toggle_edge", "Edge Audio Pulse")
                .checked(true)
                .build(app)?;

            let effect_sub = SubmenuBuilder::new(app, "Visual Effect")
                .text("effect:Starry", "Starry Constellation")
                .text("effect:Fisheye", "Fisheye Depth")
                .text("effect:Kinetic", "Kinetic Drift")
                .text("effect:Halo", "Album Halo")
                .text("effect:Terminal", "Terminal Code")
                .text("effect:Karaoke", "Karaoke Fill")
                .text("effect:Scroll", "Scrolling Sheet")
                .text("effect:Poster", "Type Poster")
                .text("effect:Zoom", "Full-Screen Zoom")
                .build()?;

            let bg_sub = SubmenuBuilder::new(app, "Background")
                .text("bg:black", "Black")
                .text("bg:white", "White")
                .text("bg:cosmos", "Cosmos")
                .text("bg:album", "Album Cover")
                .build()?;

            let align_sub = SubmenuBuilder::new(app, "Alignment")
                .text("align:auto", "Auto")
                .text("align:center", "Center")
                .text("align:spread", "Spread")
                .text("align:wave", "Wave")
                .build()?;

            let font_sub = SubmenuBuilder::new(app, "Font")
                .text("font:auto", "Auto (Vibe)")
                .text("font:sans", "Sans")
                .text("font:bold", "Bold")
                .text("font:serif", "Serif")
                .text("font:mono", "Mono")
                .text("font:retro", "Retro Computer")
                .text("font:rounded", "Clean")
                .build()?;

            let color_sub = SubmenuBuilder::new(app, "Accent Color")
                .text("color:auto", "Auto (Album Art)")
                .text("color:starlit", "Starlit Blue")
                .text("color:white", "Ice White")
                .text("color:gold", "Warm Gold")
                .text("color:rose", "Rose")
                .text("color:mint", "Mint")
                .text("color:green", "Terminal Green")
                .text("color:ink", "Ink Black")
                .build()?;

            let bloom_sub = SubmenuBuilder::new(app, "Glow / Bloom")
                .text("bloom:off", "Off")
                .text("bloom:subtle", "Subtle")
                .text("bloom:soft", "Soft")
                .build()?;

            let stars_sub = SubmenuBuilder::new(app, "Background Stars")
                .text("stars:off", "Off")
                .text("stars:subtle", "Subtle")
                .text("stars:dense", "Dense")
                .build()?;

            let shapes_sub = SubmenuBuilder::new(app, "Constellation Shapes")
                .text("shapes:mix", "Mix")
                .text("shapes:real", "Real Constellations")
                .text("shapes:random", "Random Constellations")
                .text("shapes:patterns", "Geometric Shapes")
                .build()?;

            let script_sub = SubmenuBuilder::new(app, "Hindi / Punjabi Lyrics")
                .text("script:roman", "Hinglish (Roman letters)")
                .text("script:native", "Native script")
                .build()?;

            let autostart_on = app.autolaunch().is_enabled().unwrap_or(false);
            let autostart_item = CheckMenuItemBuilder::with_id("toggle_autostart", "Start with Windows")
                .checked(autostart_on)
                .build(app)?;
            if let Ok(mut guard) = app.state::<AppUiState>().tray_autostart_item.lock() {
                *guard = Some(autostart_item.clone());
            }

            let quit_item = MenuItemBuilder::with_id("quit", "Quit").build(app)?;

            if let Ok(mut guard) = app.state::<AppUiState>().tray_aot_item.lock() {
                *guard = Some(aot_item.clone());
            }
            if let Ok(mut guard) = app.state::<AppUiState>().tray_wp_item.lock() {
                *guard = Some(wp_item.clone());
            }
            if let Ok(mut guard) = app.state::<AppUiState>().tray_edge_item.lock() {
                *guard = Some(edge_item.clone());
            }
            if let Ok(mut guard) = app.state::<AppUiState>().tray_lock_item.lock() {
                *guard = Some(lock_item.clone());
            }

            let tray_menu = MenuBuilder::new(app)
                .item(&customizer_item)
                .item(&wp_item)
                .item(&lock_item)
                .item(&show_hide_item)
                .item(&aot_item)
                .separator()
                .item(&effect_sub)
                .item(&bg_sub)
                .item(&align_sub)
                .item(&shapes_sub)
                .item(&font_sub)
                .item(&color_sub)
                .item(&bloom_sub)
                .item(&stars_sub)
                .item(&script_sub)
                .item(&edge_item)
                .separator()
                .item(&autostart_item)
                .item(&quit_item)
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("starlit-tray")
                .menu(&tray_menu)
                .tooltip("Starlit — Click to Customize / Show")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| {
                    let id = event.id().as_ref();
                    match id {
                        "show_hide" => toggle_main_visibility(app),
                        "toggle_autostart" => {
                            let on = app.autolaunch().is_enabled().unwrap_or(false);
                            let _ = set_autostart_internal(app, !on);
                        }
                        "open_customizer" => toggle_customizer_window(app),
                        "wallpaper_mode" => {
                            let cur = app
                                .state::<AppUiState>()
                                .wallpaper_mode
                                .lock()
                                .map(|g| *g)
                                .unwrap_or(false);
                            let _ = set_wallpaper_internal(app, !cur);
                        }
                        "always_on_top" => {
                            let state = app.state::<AppUiState>();
                            let is_wp = state.wallpaper_mode.lock().map(|g| *g).unwrap_or(false);
                            if is_wp {
                                let _ = set_wallpaper_internal(app, false);
                            }
                            let next = {
                                let mut aot = state.always_on_top.lock().unwrap();
                                *aot = !*aot;
                                *aot
                            };
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.set_always_on_top(next);
                            }
                            if let Ok(guard) = state.tray_aot_item.lock() {
                                if let Some(ref item) = *guard {
                                    let _ = item.set_checked(next);
                                }
                            }
                            let _ = app.emit("always-on-top-changed", next);
                        }
                        "toggle_edge" => {
                            let state = app.state::<AppUiState>();
                            let updated = {
                                let mut cfg = state.config.lock().unwrap();
                                cfg.edge_pulse = !cfg.edge_pulse;
                                cfg.clone()
                            };
                            if let Ok(guard) = state.tray_edge_item.lock() {
                                if let Some(ref item) = *guard {
                                    let _ = item.set_checked(updated.edge_pulse);
                                }
                            }
                            broadcast_config(app, &updated);
                        }
                        "toggle_lock" => {
                            let state = app.state::<AppUiState>();
                            let updated = {
                                let mut cfg = state.config.lock().unwrap();
                                cfg.lock_view = !cfg.lock_view;
                                cfg.clone()
                            };
                            if let Ok(guard) = state.tray_lock_item.lock() {
                                if let Some(ref item) = *guard {
                                    let _ = item.set_checked(updated.lock_view);
                                }
                            }
                            broadcast_config(app, &updated);
                        }
                        "quit" => {
                            let is_wp = app
                                .state::<AppUiState>()
                                .wallpaper_mode
                                .lock()
                                .map(|g| *g)
                                .unwrap_or(false);
                            if is_wp {
                                let _ = set_wallpaper_internal(app, false);
                            }
                            app.exit(0);
                        }
                        _ => {
                            if let Some((kind, val)) = id.split_once(':') {
                                let state = app.state::<AppUiState>();
                                let updated = {
                                    let mut cfg = state.config.lock().unwrap();
                                    match kind {
                                        "effect" => cfg.effect = val.to_string(),
                                        "bg" => cfg.background = val.to_string(),
                                        "align" => cfg.align = val.to_string(),
                                        "font" => cfg.font = val.to_string(),
                                        "color" => cfg.color = val.to_string(),
                                        "bloom" => cfg.bloom = val.to_string(),
                                        "stars" => cfg.stars = val.to_string(),
                                        "script" => cfg.lyric_script = val.to_string(),
                                        "shapes" => cfg.starry_shapes = val.to_string(),
                                        _ => {}
                                    }
                                    cfg.clone()
                                };
                                broadcast_config(app, &updated);
                            }
                        }
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_visibility(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            // The main window starts hidden (no flash); show it unless Windows started us.
            if !std::env::args().any(|a| a == AUTOSTART_ARG) {
                show_main(app.handle());
            }

            media::spawn_media_poller(app.handle().clone());
            audio::spawn_audio_loopback(app.handle().clone());

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Starlit");
}
