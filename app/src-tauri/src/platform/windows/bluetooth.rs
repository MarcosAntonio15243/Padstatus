// Bluetooth no Windows: por enquanto parear, conectar e ligar o rádio ficam com as configurações do sistema
// (FEATURES avisa a interface). O app só abre a página certa.
use crate::bluetooth::BluetoothBackend;
use crate::i18n::tr;
use serde::Serialize;
use std::collections::HashSet;
use std::process::Command;
use tauri::{AppHandle, Emitter};

const SETTINGS_URI: &str = "ms-settings:bluetooth";

fn unsupported() -> String {
    tr("unsupported", &[])
}

/// Fim do pareamento, no evento "pair-done".
#[derive(Serialize, Clone)]
struct PairDone {
    ok: bool,
    message: String,
}

pub struct Bluetooth;

impl BluetoothBackend for Bluetooth {
    fn state() -> &'static str {
        "unknown"
    }

    fn set_power(_: bool) -> Result<(), String> {
        Err(unsupported())
    }

    fn open_settings() -> Result<(), String> {
        Command::new("explorer.exe").arg(SETTINGS_URI).spawn().map(|_| ()).map_err(|e| e.to_string())
    }

    fn paired() -> HashSet<String> {
        HashSet::new()
    }

    fn connect(_: &str, _: impl Fn(String)) -> Result<(), String> {
        Err(unsupported())
    }

    fn disconnect(_: &str) -> Result<(), String> {
        Err(unsupported())
    }

    /// O pareamento é do Windows: o controle sai só do histórico do app.
    fn forget(_: &str) -> Result<(), String> {
        Ok(())
    }

    fn pair_new(app: AppHandle) {
        let result = Self::open_settings();
        let _ = app.emit("pair-done", PairDone { ok: false, message: result.err().unwrap_or_else(unsupported) });
    }

    fn pair_pick(_: &str) {}

    fn pair_cancel() {}
}
