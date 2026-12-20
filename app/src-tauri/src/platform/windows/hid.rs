// Controles Sony e Nintendo pelo HID do Windows (hidapi): listar, ler a entrada e mandar vibração e luz.
// O formato dos relatórios fica em pads::hid.
use super::live;
use super::pads::Handle;
use crate::pads::hid::{Output, Protocol};
use crate::pads::model::{display_name, kind_of};
use crate::pads::state::PadState;
use crate::pads::{Pad, PadEvent, PadInput};
use hidapi::{BusType, DeviceInfo, HidApi, HidDevice};
use std::ffi::CStr;
use std::sync::{LazyLock, Mutex};
use std::thread;
use std::time::Duration;

/// Página e usos HID de controle (Generic Desktop: joystick, gamepad).
const USAGE_PAGE_GENERIC: u16 = 0x01;
const USAGES_PAD: [u16; 2] = [0x04, 0x05];
/// Espera por um relatório antes de devolver uma leva vazia (o laço de entrada segue vivo).
const READ_TIMEOUT_MS: i32 = 1000;
/// Primeira leitura ao abrir, para começar da posição atual dos analógicos.
const FIRST_READ_MS: i32 = 200;
/// Pausa entre os relatórios de início (o controle Nintendo responde a um de cada vez).
const INIT_GAP: Duration = Duration::from_millis(30);
const MAX_REPORT: usize = 128;

/// O hidapi só admite uma instância por processo.
static API: LazyLock<Mutex<Option<HidApi>>> = LazyLock::new(|| Mutex::new(HidApi::new().ok()));

fn open(path: &CStr) -> Result<HidDevice, String> {
    let api = API.lock().unwrap();
    let api = api.as_ref().ok_or("HID unavailable")?;
    api.open_path(path).map_err(|e| e.to_string())
}

/// Dispositivos HID que se apresentam como controle (alguns aparecem uma vez por função).
pub fn devices() -> Vec<DeviceInfo> {
    let mut api = API.lock().unwrap();
    let Some(api) = api.as_mut() else { return Vec::new() };
    let _ = api.refresh_devices();
    api.device_list()
        .filter(|d| d.usage_page() == USAGE_PAGE_GENERIC && USAGES_PAD.contains(&d.usage()))
        .cloned()
        .collect()
}

/// Controles HID que o app sabe ler.
pub fn pads() -> Vec<Pad> {
    devices().iter().filter_map(to_pad).collect()
}

fn to_pad(info: &DeviceInfo) -> Option<Pad> {
    let (vendor, product) = (info.vendor_id(), info.product_id());
    let protocol = Protocol::of(vendor, product)?;
    let raw = info.product_string().unwrap_or_default();
    let kind = kind_of(vendor, product, raw);
    let bus = match info.bus_type() {
        BusType::Bluetooth => "bluetooth",
        BusType::Usb => "usb",
        _ => "other",
    };
    let bluetooth = bus == "bluetooth";
    let mac = info.serial_number().and_then(mac_of);
    let path = info.path().to_owned();
    let id = mac.clone().unwrap_or_else(|| format!("{vendor:04x}:{product:04x}:{:08x}", fnv1a(path.to_bytes())));
    Some(Pad {
        id,
        name: display_name(vendor, product, kind, raw),
        kind,
        bus,
        mac,
        rumble: protocol.rumble(),
        light: protocol.light(),
        nobat: None,
        handle: Handle::Hid { path, protocol, bluetooth },
    })
}

/// O Windows informa o endereço Bluetooth como número de série, sem separadores ("a0ab51123456").
fn mac_of(serial: &str) -> Option<String> {
    let hex: String = serial.chars().filter(|c| *c != ':' && *c != '-').collect();
    if hex.len() != 12 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let pairs: Vec<String> = hex.as_bytes().chunks(2).map(|p| String::from_utf8_lossy(p).to_uppercase()).collect();
    Some(pairs.join(":"))
}

/// Hash curto e estável do caminho, para identificar controles sem endereço.
fn fnv1a(bytes: &[u8]) -> u32 {
    bytes.iter().fold(0x811c_9dc5, |h, b| (h ^ *b as u32).wrapping_mul(0x0100_0193))
}

/// Chave do controle no registro de bateria e sensor (live).
pub fn key(path: &CStr) -> String {
    path.to_string_lossy().into_owned()
}

/// Manda vibração e/ou luz; Err quando o controle não tem o que foi pedido.
pub fn send(path: &CStr, protocol: Protocol, bluetooth: bool, out: Output) -> Result<(), String> {
    let report = protocol.output(bluetooth, out).ok_or_else(|| crate::i18n::tr("unsupported", &[]))?;
    open(path)?.write(&report).map(|_| ()).map_err(|e| e.to_string())
}

/// Entrada de um controle HID.
pub struct HidInput {
    dev: HidDevice,
    protocol: Protocol,
    key: String,
    state: PadState,
    buf: [u8; MAX_REPORT],
}

impl HidInput {
    pub fn open(path: &CStr, protocol: Protocol, bluetooth: bool) -> Result<Self, String> {
        let dev = open(path)?;
        if let Some((id, len)) = protocol.bluetooth_feature().filter(|_| bluetooth) {
            let mut buf = vec![0u8; len];
            buf[0] = id;
            let _ = dev.get_feature_report(&mut buf);
        }
        for report in protocol.init_reports(bluetooth) {
            let _ = dev.write(&report);
            thread::sleep(INIT_GAP);
        }
        let mut input = Self { dev, protocol, key: key(path), state: PadState::default(), buf: [0; MAX_REPORT] };
        input.next(FIRST_READ_MS).map_err(|e| e.to_string())?;
        Ok(input)
    }

    /// Lê um relatório e atualiza o estado; devolve os eventos (vazio se nada chegou ou não era de entrada).
    fn next(&mut self, timeout_ms: i32) -> hidapi::HidResult<Vec<PadEvent>> {
        let n = self.dev.read_timeout(&mut self.buf, timeout_ms)?;
        let Some(report) = self.protocol.parse(&self.buf[..n]) else { return Ok(Vec::new()) };
        live::update(&self.key, report.battery, report.motion_zero);
        let events = report.state.events_since(&self.state);
        self.state = report.state;
        Ok(events)
    }
}

impl PadInput for HidInput {
    fn sticks(&self) -> [f32; 4] {
        self.state.sticks
    }

    fn read(&mut self) -> Option<Vec<PadEvent>> {
        self.next(READ_TIMEOUT_MS).ok()
    }
}

impl Drop for HidInput {
    fn drop(&mut self) {
        live::remove(&self.key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mac_from_serial() {
        assert_eq!(mac_of("a0ab51123456").as_deref(), Some("A0:AB:51:12:34:56"));
        assert_eq!(mac_of("a0-ab-51-12-34-56").as_deref(), Some("A0:AB:51:12:34:56"));
        assert_eq!(mac_of(""), None);
        assert_eq!(mac_of("not a mac at all"), None);
    }
}
