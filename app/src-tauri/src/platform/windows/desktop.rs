// Área de trabalho no Windows: o atalho global e o ícone das janelas (do .ico) já funcionam pelo Tauri.
use crate::desktop::DesktopBackend;
use tauri::AppHandle;
use windows_sys::Win32::Globalization::GetUserDefaultLocaleName;

/// LOCALE_NAME_MAX_LENGTH da API do Windows.
const LOCALE_MAX: usize = 85;

pub struct Desktop;

impl DesktopBackend for Desktop {
    fn prepare() {}

    fn shortcut_mode() -> &'static str {
        "keyboard"
    }

    fn system_shortcut(_: AppHandle, _: String, _: String) -> bool {
        false
    }

    fn setup_windows(_: &AppHandle) {}

    /// "pt-BR" do Windows vira "pt_BR", como no Linux.
    fn locale() -> String {
        let mut buf = [0u16; LOCALE_MAX];
        // SAFETY: `buf` é válido e o tamanho passado é o dele.
        let len = unsafe { GetUserDefaultLocaleName(buf.as_mut_ptr(), LOCALE_MAX as i32) };
        if len <= 1 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize - 1]).replace('-', "_")
    }
}
