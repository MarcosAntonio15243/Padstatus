// Descoberta dos controles e leitura da bateria pelo sysfs (não precisa de permissão especial).
use std::fs;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

pub(crate) const BTN_GAMEPAD: usize = 0x130;
pub(crate) const ABS_X: usize = 0;

#[derive(Clone, Debug)]
pub struct Pad {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub bus: &'static str,
    pub mac: Option<String>,
    pub event: PathBuf,
    pub motion: Option<PathBuf>,
    pub hid: PathBuf,
    pub rumble: bool,
    pub led: Option<PathBuf>,
    /// Driver xpad: BTN_X/BTN_Y seguem a posição dos botões do Xbox (ver input.rs).
    pub xpad: bool,
    /// Por que a bateria pode não aparecer, quando dá para saber (ver nobat_hint).
    pub nobat: Option<&'static str>,
}

pub struct Battery {
    pub pct: u8,
    pub status: &'static str,
    /// true quando o driver só informa o nível (Full/High/Low...), sem porcentagem.
    pub approx: bool,
}

pub(crate) fn read(p: &Path) -> Option<String> {
    fs::read_to_string(p).ok().map(|s| s.trim().to_string())
}

pub(crate) fn hex(p: &Path) -> u16 {
    read(p).and_then(|s| u16::from_str_radix(&s, 16).ok()).unwrap_or(0)
}

/// Os bitmaps de capacidades vêm em palavras hexadecimais de 64 bits, a mais alta primeiro.
pub(crate) fn has_bit(words: &str, bit: usize) -> bool {
    let words: Vec<&str> = words.split_whitespace().rev().collect();
    words
        .get(bit / 64)
        .and_then(|w| u64::from_str_radix(w, 16).ok())
        .map(|v| (v >> (bit % 64)) & 1 == 1)
        .unwrap_or(false)
}

/// "generic" quando não dá para saber o modelo: o controle não é mostrado como de outra marca.
pub(crate) fn kind_of(vendor: u16, product: u16, name: &str) -> &'static str {
    match (vendor, product) {
        (0x054c, 0x0ce6) | (0x054c, 0x0df2) => "ds5",
        (0x054c, _) => "ds4",
        (0x045e, _) => "xbox",
        // Pro Controller (e os 8BitDo no modo Switch, que se apresentam igual), pelo driver hid-nintendo.
        (0x057e, 0x2009) => "switch",
        // Joy-Con: cada lado é um controle, com a própria bateria (também quando o joycond junta os dois).
        (0x057e, 0x2006) => "joycon-l",
        (0x057e, 0x2007) => "joycon-r",
        _ => {
            let n = name.to_lowercase();
            if n.contains("dualsense") {
                "ds5"
            } else if n.contains("dualshock") || n == "wireless controller" {
                "ds4"
            } else if n.contains("xbox") || n.contains("x-box") {
                "xbox"
            } else {
                "generic"
            }
        }
    }
}

const VENDOR_8BITDO: u16 = 0x2dc8;

/// Dica para quando o driver não informa a bateria: o Xbox por Bluetooth só mostra a carga com o xpadneo,
/// e os 8BitDo no modo D-input (hid-generic) não informam nada; no modo Switch o hid-nintendo informa.
pub(crate) fn nobat_hint(vendor: u16, kind: &str, bus: &str, driver: &str) -> Option<&'static str> {
    if kind == "xbox" && bus == "bluetooth" && !driver.contains("xpadneo") {
        Some("xpadneo")
    } else if vendor == VENDOR_8BITDO {
        Some("8bitdo")
    } else {
        None
    }
}

fn display_name(vendor: u16, product: u16, kind: &str, raw: &str) -> String {
    match (vendor, kind) {
        (0x054c, "ds5") if product == 0x0df2 => "DualSense Edge".into(),
        (0x054c, "ds5") => "DualSense".into(),
        (0x054c, "ds4") => "DualShock 4".into(),
        (0x045e, _) => "Controle Xbox".into(),
        (0x057e, "switch") => "Controle Pro do Switch".into(),
        (0x057e, "joycon-l") => "Joy-Con (L)".into(),
        (0x057e, "joycon-r") => "Joy-Con (R)".into(),
        (_, "ds4") if raw == "Wireless Controller" => "DualShock 4".into(),
        // Desconhecido: o nome que o próprio controle informa (vazio, a interface diz "Controle desconhecido").
        _ => raw.to_string(),
    }
}

pub fn scan() -> Vec<Pad> {
    let mut pads = Vec::new();
    let mut motions: Vec<(PathBuf, PathBuf)> = Vec::new();
    let Ok(dir) = fs::read_dir("/sys/class/input") else { return pads };

    for entry in dir.flatten() {
        let node = entry.file_name().to_string_lossy().to_string();
        if !node.starts_with("event") {
            continue;
        }
        let input = entry.path().join("device");
        let raw = read(&input.join("name")).unwrap_or_default();
        let Ok(hid) = fs::canonicalize(input.join("device")) else { continue };
        let dev = PathBuf::from("/dev/input").join(&node);

        if raw.ends_with("Motion Sensors") {
            motions.push((hid, dev));
            continue;
        }
        // Sensores de movimento dos controles Nintendo: mesmo fabricante e modelo do controle, mas não são ele.
        if raw.ends_with(" IMU") {
            continue;
        }
        let vendor = hex(&input.join("id/vendor"));
        let product = hex(&input.join("id/product"));
        let keys = read(&input.join("capabilities/key")).unwrap_or_default();
        let abs = read(&input.join("capabilities/abs")).unwrap_or_default();
        // Joy-Con entra pelo modelo: o esquerdo não tem A/B/X/Y (BTN_GAMEPAD) e o direito usa só o analógico da direita.
        let joycon = vendor == 0x057e && matches!(product, 0x2006 | 0x2007);
        if !joycon && (!has_bit(&keys, BTN_GAMEPAD) || !has_bit(&abs, ABS_X)) {
            continue;
        }

        let bus = match hex(&input.join("id/bustype")) {
            0x05 => "bluetooth",
            0x03 => "usb",
            _ => "other",
        };
        let mac = read(&input.join("uniq"))
            .filter(|u| u.len() == 17 && u.contains(':'))
            .map(|u| u.to_uppercase());
        let kind = kind_of(vendor, product, &raw);
        let id = mac.clone().unwrap_or_else(|| format!("{vendor:04x}:{product:04x}:{node}"));
        let ff = read(&input.join("capabilities/ff")).unwrap_or_default();
        let led = fs::read_dir(hid.join("leds")).ok().and_then(|d| {
            d.flatten().map(|e| e.path()).find(|p| p.to_string_lossy().ends_with(":rgb:indicator"))
        });

        let driver = fs::read_link(hid.join("driver"))
            .ok()
            .and_then(|d| d.file_name().map(|n| n.to_string_lossy().to_string()))
            .unwrap_or_default();

        pads.push(Pad {
            id,
            name: display_name(vendor, product, kind, &raw),
            kind,
            bus,
            mac,
            event: dev,
            motion: None,
            hid,
            rumble: ff.split_whitespace().any(|w| w != "0"),
            led,
            xpad: driver == "xpad",
            nobat: nobat_hint(vendor, kind, bus, &driver),
        });
    }

    for pad in pads.iter_mut() {
        pad.motion = motions.iter().find(|(hid, _)| *hid == pad.hid).map(|(_, dev)| dev.clone());
    }
    pads.sort_by(|a, b| a.id.cmp(&b.id));

    // Dois controles iguais: "DualShock 4" e "DualShock 4 (2)".
    let names: Vec<String> = pads.iter().map(|p| p.name.clone()).collect();
    for (i, pad) in pads.iter_mut().enumerate() {
        let n = names[..i].iter().filter(|x| **x == names[i]).count();
        if n > 0 {
            pad.name = format!("{} ({})", names[i], n + 1);
        }
    }
    pads
}

pub fn battery(hid: &Path) -> Option<Battery> {
    let dir = fs::read_dir(hid.join("power_supply")).ok()?.flatten().next()?.path();
    let status = match read(&dir.join("status")).as_deref() {
        Some("Charging") => "charging",
        Some("Discharging") => "discharging",
        Some("Full") | Some("Not charging") => "full",
        _ => "unknown",
    };
    if let Some(pct) = read(&dir.join("capacity")).and_then(|s| s.parse::<u8>().ok()) {
        return Some(Battery { pct: pct.min(100), status, approx: false });
    }
    let pct = match read(&dir.join("capacity_level")).as_deref() {
        Some("Full") => 100,
        Some("High") => 80,
        Some("Normal") => 55,
        Some("Low") => 20,
        Some("Critical") => 5,
        _ => return None,
    };
    Some(Battery { pct, status, approx: true })
}

/// Pisca a luz dos controles Sony três vezes. Quem escreve no sysfs é o systemd-logind (SetBrightness),
/// que permite isso ao usuário da sessão ativa: não precisa de regra udev nem de root.
pub fn blink(led: PathBuf) {
    thread::spawn(move || {
        let Some(name) = led.file_name().map(|n| n.to_string_lossy().to_string()) else { return };
        let Some(orig) = read(&led.join("brightness")).and_then(|s| s.parse::<u32>().ok()) else { return };
        let max = read(&led.join("max_brightness")).and_then(|s| s.parse::<u32>().ok()).unwrap_or(255);
        let Ok(conn) = zbus::blocking::Connection::system() else { return };
        let Ok(session) = zbus::blocking::Proxy::new(
            &conn,
            "org.freedesktop.login1",
            "/org/freedesktop/login1/session/auto",
            "org.freedesktop.login1.Session",
        ) else {
            return;
        };
        let set = |v: u32| session.call::<_, _, ()>("SetBrightness", &("leds", name.as_str(), v)).is_ok();
        for _ in 0..3 {
            if !set(0) {
                return;
            }
            thread::sleep(Duration::from_millis(180));
            set(max);
            thread::sleep(Duration::from_millis(180));
        }
        set(orig);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nobat_hint_by_driver_and_vendor() {
        assert_eq!(nobat_hint(0x045e, "xbox", "bluetooth", "microsoft"), Some("xpadneo"));
        assert_eq!(nobat_hint(0x045e, "xbox", "bluetooth", "xpadneo"), None);
        assert_eq!(nobat_hint(0x045e, "xbox", "usb", "xpad"), None);
        assert_eq!(nobat_hint(0x2dc8, "generic", "bluetooth", "hid-generic"), Some("8bitdo"));
        assert_eq!(nobat_hint(0x1234, "generic", "usb", "hid-generic"), None);
    }

    #[test]
    fn switch_pro_is_recognized() {
        assert_eq!(kind_of(0x057e, 0x2009, "Pro Controller"), "switch");
        assert_eq!(display_name(0x057e, 0x2009, "switch", "Pro Controller"), "Controle Pro do Switch");
        assert_eq!(kind_of(0x057e, 0x2006, "Nintendo Switch Left Joy-Con"), "joycon-l");
        assert_eq!(display_name(0x057e, 0x2006, "joycon-l", "Nintendo Switch Left Joy-Con"), "Joy-Con (L)");
        assert_eq!(display_name(0x057e, 0x2007, "joycon-r", "Nintendo Switch Right Joy-Con"), "Joy-Con (R)");
    }
}
