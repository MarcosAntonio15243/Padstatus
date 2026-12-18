// Área de trabalho no Linux: XWayland e portal de atalhos no Wayland (ver wayland.rs), ícone das janelas no X11.
use super::wayland;
use crate::desktop::DesktopBackend;
use tauri::{AppHandle, Manager};

pub struct Desktop;

impl DesktopBackend for Desktop {
    fn prepare() {
        wayland::prefer_xwayland();
    }

    fn shortcut_mode() -> &'static str {
        if wayland::is_wayland() {
            "system"
        } else {
            "keyboard"
        }
    }

    /// No Wayland o atalho do X11 só vale com uma janela X11 em foco: tenta o portal, que vale sempre.
    fn system_shortcut(app: AppHandle, shortcut: String, description: String) -> bool {
        wayland::is_wayland() && wayland::portal_shortcut(app, shortcut, description)
    }

    /// O ícone padrão das janelas é o de 512 px, grande demais para o GTK publicar no X11 (_NET_WM_ICON).
    /// Sem ele o Alt+Tab fica sem ícone e o painel usa uma versão pequena e borrada. O de 256 px passa.
    fn setup_windows(app: &AppHandle) {
        let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../../../icons/128x128@2x.png")) else { return };
        for label in ["main", "splash", "overlay"] {
            if let Some(w) = app.get_webview_window(label) {
                let _ = w.set_icon(icon.clone());
            }
        }
    }

    /// LC_ALL, LC_MESSAGES ou LANG, sem a codificação; vazio em "C"/"POSIX".
    fn locale() -> String {
        let raw = ["LC_ALL", "LC_MESSAGES", "LANG"]
            .iter()
            .filter_map(|k| std::env::var(k).ok())
            .find(|v| !v.is_empty())
            .unwrap_or_default();
        let code = raw.split(['.', '@']).next().unwrap_or("").to_string();
        if code == "C" || code == "POSIX" {
            String::new()
        } else {
            code
        }
    }
}
