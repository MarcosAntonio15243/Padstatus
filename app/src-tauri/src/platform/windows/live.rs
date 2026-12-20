// O que a leitura da entrada de um controle HID descobre e o resto do app consulta: bateria e sensor de
// movimento vêm nos mesmos relatórios dos botões, e só quem está lendo o controle os recebe.
use crate::pads::Battery;
use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

#[derive(Clone, Copy, Default)]
pub struct Live {
    pub battery: Option<Battery>,
    pub motion_zero: Option<bool>,
}

/// Por caminho do dispositivo HID.
static LIVE: LazyLock<Mutex<HashMap<String, Live>>> = LazyLock::new(Mutex::default);

pub fn get(key: &str) -> Live {
    LIVE.lock().unwrap().get(key).copied().unwrap_or_default()
}

/// Guarda o que veio na leitura; o que não veio fica como estava.
pub fn update(key: &str, battery: Option<Battery>, motion_zero: Option<bool>) {
    let mut map = LIVE.lock().unwrap();
    let live = map.entry(key.to_string()).or_default();
    live.battery = battery.or(live.battery);
    live.motion_zero = motion_zero.or(live.motion_zero);
}

pub fn remove(key: &str) {
    LIVE.lock().unwrap().remove(key);
}
