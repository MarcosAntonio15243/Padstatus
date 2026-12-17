// Configurações, histórico e amostras de carga, salvos em ~/.config/padstatus/state.json.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PadSettings {
    pub overlay: bool,
    pub warn_low: bool,
    pub warn_full: bool,
    pub blink: bool,
    pub vibrate: bool,
}

impl Default for PadSettings {
    fn default() -> Self {
        Self { overlay: true, warn_low: true, warn_full: true, blink: false, vibrate: false }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "auto" (idioma do sistema), "pt", "en" ou "es".
    pub lang: String,
    /// "system" (segue o sistema), "light" ou "dark".
    pub theme: String,
    pub low: u8,
    pub high: u8,
    pub overlay_secs: u8,
    /// top-left, top-right, bottom-left, bottom-right
    pub overlay_corner: String,
    pub overlay_opacity: f64,
    /// both, notification, overlay
    pub notify_mode: String,
    pub shortcut: String,
    /// Ao abrir com o sistema (--hidden), fica só na bandeja; desligado, abre a janela.
    pub start_hidden: bool,
    /// Porcentagem do controle com menos carga ao lado do ícone da bandeja.
    pub tray_percent: bool,
    /// Nomes canônicos dos botões (ver input.rs), ex.: ["mode", "start"].
    pub combo: Vec<String>,
    pub pads: HashMap<String, PadSettings>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            lang: "auto".into(),
            theme: "system".into(),
            low: 10,
            high: 90,
            overlay_secs: 5,
            overlay_corner: "top-right".into(),
            overlay_opacity: 0.85,
            notify_mode: "both".into(),
            shortcut: "Ctrl+Shift+B".into(),
            start_hidden: true,
            tray_percent: false,
            combo: vec!["mode".into(), "start".into()],
            pads: HashMap::new(),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub bus: String,
    pub mac: Option<String>,
    pub last_seen: u64,
    pub last_pct: Option<u8>,
    /// Já apareceu por Bluetooth: dá para reconectar mesmo que a última vez tenha sido pelo cabo.
    #[serde(default)]
    pub bluetooth: bool,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Store {
    pub settings: Settings,
    pub history: Vec<HistoryEntry>,
    /// Por controle: (unix, porcentagem), últimas 24 h.
    pub samples: HashMap<String, Vec<(u64, u8)>>,
    pub autostart_done: bool,
    /// O assistente da primeira abertura (idioma, tema, início com o sistema) já foi concluído ou pulado.
    pub setup_done: bool,
}

impl Store {
    fn path() -> PathBuf {
        dirs::config_dir().unwrap_or_else(|| PathBuf::from(".")).join("padstatus/state.json")
    }

    pub fn load() -> Self {
        fs::read_to_string(Self::path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) {
        let path = Self::path();
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_string(self) {
            let tmp = path.with_extension("tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(tmp, path);
            }
        }
    }

    pub fn pad(&self, id: &str) -> PadSettings {
        self.settings.pads.get(id).cloned().unwrap_or_default()
    }
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}
