//! Workflows go on while the window is closed, and those that the user starts for this computer somewhere else begin: it hides, and an icon in the notification area brings it back or quits.
//! The frontend has the texts and decides what is lost, so it asks here when the window closes (`guardClose` in
//! `src/api.ts`).
//!
//! On Linux not every desktop shows such icons, and nobody could reach a hidden window there. So the user is asked,
//! and the window is only minimized.

use crate::{computer, settings};
use persuader_runs::Runs;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

/// What becomes of a window that is to close.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Closing {
    /// Nothing runs or waits, so it can close.
    Close,
    /// It is hidden, and the workflows go on.
    Hidden,
    /// It cannot be hidden: the user has to decide.
    Ask,
}

/// The entries of the menu.
#[cfg_attr(target_os = "linux", expect(dead_code, reason = "there is no icon"))]
#[derive(Deserialize)]
pub struct Words {
    open: String,
    quit: String,
}

/// Not async: icons and menus belong to the main thread.
#[tauri::command]
pub fn close_window(
    app: AppHandle,
    runs: State<'_, Runs>,
    background: State<'_, computer::Background>,
    words: Words,
) -> Closing {
    let works = runs.are_working() || background.is_working();
    // Without an icon it would only be in the way, so on Linux it waits for runs as long as the user leaves it open.
    let waits = || {
        cfg!(not(target_os = "linux"))
            && background.is_waiting()
            && settings::load_settings().is_ok_and(|loaded| !loaded.settings().quit_on_close)
    };
    if !works && !waits() {
        return Closing::Close;
    }
    match hide(&app, &words) {
        Ok(true) => Closing::Hidden,
        Ok(false) => Closing::Ask,
        Err(error) => {
            eprintln!("the window could not be hidden: {error}");
            Closing::Ask
        }
    }
}

/// Tells the user something while they do not see the window.
#[tauri::command]
pub fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    let notification = app.notification().builder().title(title).body(body);
    notification.show().map_err(|error| error.to_string())
}

#[cfg(target_os = "linux")]
fn hide(_: &AppHandle, _: &Words) -> tauri::Result<bool> {
    Ok(false)
}

#[cfg(not(target_os = "linux"))]
use tray::hide;
#[cfg(target_os = "macos")]
pub use tray::show;

#[cfg(not(target_os = "linux"))]
mod tray {
    use super::Words;
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::{AppHandle, Emitter, Manager};

    const WINDOW: &str = "main";
    const TRAY: &str = "background";

    /// False without a window. The icon comes first: nothing else leads back to a hidden window.
    pub fn hide(app: &AppHandle, words: &Words) -> tauri::Result<bool> {
        let Some(window) = app.get_webview_window(WINDOW) else {
            return Ok(false);
        };
        // A new one, because the language may have changed.
        app.remove_tray_by_id(TRAY);
        let open = MenuItem::with_id(app, "open", &words.open, true, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", &words.quit, true, None::<&str>)?;
        let mut tray = TrayIconBuilder::with_id(TRAY)
            .tooltip("persuader")
            .menu(&Menu::with_items(app, &[&open, &quit])?)
            .show_menu_on_left_click(false)
            .on_menu_event(|app, event| {
                show(app);
                // The window asks for what would be lost, and closes.
                if event.id() == "quit" {
                    let _ = app.emit("quit", ());
                }
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    show(tray.app_handle());
                }
            });
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
        tray.build(app)?;
        window.hide()?;
        Ok(true)
    }

    /// Brings the window back; without a hidden one nothing changes.
    pub fn show(app: &AppHandle) {
        if let Some(tray) = app.tray_by_id(TRAY) {
            let _ = tray.set_visible(false);
        }
        if let Some(window) = app.get_webview_window(WINDOW) {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
        let _ = app.emit("shown", ());
    }
}
