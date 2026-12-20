// Sistemas ainda sem implementação: o app abre e funciona sem controles, e o que depende do sistema avisa que
// não está disponível. É também o ponto de partida de um sistema novo: os mesmos tipos, um contrato cada.
use crate::bluetooth::BluetoothBackend;
use crate::desktop::DesktopBackend;
use crate::diag::DiagBackend;
use crate::i18n::tr;
use crate::pads::{Battery, Pad, PadBackend, PadEvent, PadInput};
use serde::Serialize;
use std::collections::HashSet;
use tauri::{AppHandle, Emitter};

pub const FEATURES: crate::platform::Features =
    crate::platform::Features { bt_pairing: false, bt_power: false, access_rule: false, linux_tips: false };

fn unsupported() -> String {
    tr("unsupported", &[])
}

#[derive(Clone, Debug)]
pub struct Handle;

pub struct Pads;

/// Nunca existe: nenhum controle chega a ser aberto.
pub enum NoInput {}

impl PadInput for NoInput {
    fn sticks(&self) -> [f32; 4] {
        match *self {}
    }

    fn read(&mut self) -> Option<Vec<PadEvent>> {
        match *self {}
    }
}

impl PadBackend for Pads {
    type Input = NoInput;

    fn list() -> Vec<Pad> {
        Vec::new()
    }

    fn battery(_: &Pad) -> Option<Battery> {
        None
    }

    fn open_input(_: &Pad) -> Result<NoInput, String> {
        Err(unsupported())
    }

    fn motion_dead(_: &Pad) -> Option<bool> {
        None
    }

    fn rumble(_: &Pad, _: u16) -> Result<(), String> {
        Err(unsupported())
    }

    fn blink(_: &Pad) {}
}

pub struct Bluetooth;

/// Fim do pareamento, no evento "pair-done".
#[derive(Serialize, Clone)]
struct PairDone {
    ok: bool,
    message: String,
}

impl BluetoothBackend for Bluetooth {
    fn state() -> &'static str {
        "none"
    }

    fn set_power(_: bool) -> Result<(), String> {
        Err(unsupported())
    }

    fn open_settings() -> Result<(), String> {
        Err(unsupported())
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

    /// Nada pareado por aqui: nada a esquecer (e o controle sai do histórico normalmente).
    fn forget(_: &str) -> Result<(), String> {
        Ok(())
    }

    fn pair_new(app: AppHandle) {
        let _ = app.emit("pair-done", PairDone { ok: false, message: unsupported() });
    }

    fn pair_pick(_: &str) {}

    fn pair_cancel() {}
}

pub struct Diag;

impl DiagBackend for Diag {
    fn os() -> String {
        std::env::consts::OS.into()
    }

    fn session() -> String {
        "-".into()
    }

    fn access() -> String {
        "access: -".into()
    }

    fn devices() -> String {
        "\ndevice listing not available on this system\n".into()
    }

    fn grant_access() -> Result<(), String> {
        Err(unsupported())
    }
}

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

    fn locale() -> String {
        String::new()
    }
}
