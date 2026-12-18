// Diagnóstico no Linux: distribuição, kernel, sessão, regra udev e o que o kernel informa de cada dispositivo
// de entrada que parece um controle.
use super::pads::{ABS_X, BTN_GAMEPAD};
use super::sysfs::{driver, has_bit, hex, read};
use crate::diag::DiagBackend;
use crate::pads::model::kind_of;
use std::fmt::Write;
use std::fs;
use std::path::Path;

const BTN_JOYSTICK: usize = 0x120;
const BTN_LAST: usize = 0x13f;
const UDEV_RULES: [&str; 3] =
    ["/etc/udev/rules.d/70-padstatus.rules", "/usr/lib/udev/rules.d/70-padstatus.rules", "/lib/udev/rules.d/70-padstatus.rules"];

pub struct Diag;

impl DiagBackend for Diag {
    fn os() -> String {
        let os = read(Path::new("/etc/os-release"))
            .and_then(|s| s.lines().find_map(|l| l.strip_prefix("PRETTY_NAME=").map(|v| v.trim_matches('"').to_string())))
            .unwrap_or_else(|| std::env::consts::OS.into());
        let kernel = read(Path::new("/proc/sys/kernel/osrelease")).unwrap_or_default();
        format!("{os} · kernel {kernel}")
    }

    fn session() -> String {
        let env = |k: &str| std::env::var(k).unwrap_or_else(|_| "-".into());
        format!("{} · {}", env("XDG_SESSION_TYPE"), env("XDG_CURRENT_DESKTOP"))
    }

    fn access() -> String {
        let udev = UDEV_RULES.iter().find(|p| Path::new(p).exists()).copied().unwrap_or("missing");
        format!("udev rule: {udev}")
    }

    fn devices() -> String {
        let mut out = String::new();
        let mut nodes: Vec<_> = fs::read_dir("/sys/class/input")
            .map(|d| d.flatten().map(|e| e.file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("event")).collect())
            .unwrap_or_default();
        nodes.sort_by_key(|n| n[5..].parse::<u32>().unwrap_or(0));
        let found = nodes.iter().filter(|node| describe(node, &mut out)).count();
        if found == 0 {
            let _ = writeln!(out, "\nno controller-like input devices found");
        }
        out
    }

    /// Instala a regra udev em /etc pelo pkexec (pede a senha do administrador) e recarrega o udev.
    /// É o caminho da AppImage, que não tem instalador; no .deb e no .rpm a regra já vem no pacote.
    fn grant_access() -> Result<(), String> {
        let tmp = std::env::temp_dir().join("70-padstatus.rules");
        fs::write(&tmp, include_str!("../../../../../packaging/70-padstatus.rules")).map_err(|e| e.to_string())?;
        let status = std::process::Command::new("pkexec")
            .args([
                "sh",
                "-c",
                "install -m 644 \"$1\" /etc/udev/rules.d/70-padstatus.rules && udevadm control --reload \
                 && udevadm trigger --subsystem-match=input",
                "sh",
            ])
            .arg(&tmp)
            .status();
        let _ = fs::remove_file(&tmp);
        match status {
            Ok(s) if s.success() => Ok(()),
            // 126: o usuário cancelou a senha; 127: sem permissão.
            Ok(_) => Err(crate::i18n::tr("rule_failed", &[])),
            Err(_) => Err(crate::i18n::tr("rule_no_pkexec", &[])),
        }
    }
}

/// Escreve o bloco do dispositivo de entrada `node` ("event5") se ele parece um controle; devolve se escreveu.
fn describe(node: &str, out: &mut String) -> bool {
    let input = Path::new("/sys/class/input").join(node).join("device");
    let name = read(&input.join("name")).unwrap_or_default();
    let keys = read(&input.join("capabilities/key")).unwrap_or_default();
    let abs = read(&input.join("capabilities/abs")).unwrap_or_default();
    let lower = name.to_lowercase();
    let joyish = (BTN_JOYSTICK..=BTN_LAST).any(|b| has_bit(&keys, b));
    if !joyish && !["controller", "gamepad", "joystick"].iter().any(|w| lower.contains(w)) {
        return false;
    }
    let hid = fs::canonicalize(input.join("device")).ok();
    let driver = hid.as_deref().and_then(driver).unwrap_or_else(|| "-".into());
    let (vendor, product) = (hex(&input.join("id/vendor")), hex(&input.join("id/product")));
    let _ = writeln!(out, "\n== {node} · \"{name}\"");
    let _ = writeln!(
        out,
        "id: bus {:04x} vendor {vendor:04x} product {product:04x} version {:04x}",
        hex(&input.join("id/bustype")),
        hex(&input.join("id/version"))
    );
    let _ = writeln!(out, "driver: {driver} · uniq: {}", read(&input.join("uniq")).filter(|u| !u.is_empty()).unwrap_or("-".into()));
    if name.ends_with("Motion Sensors") {
        let _ = writeln!(out, "padstatus: motion sensors of a controller");
        return true;
    }
    let status = if has_bit(&keys, BTN_GAMEPAD) && has_bit(&abs, ABS_X) {
        format!("recognized as {}", kind_of(vendor, product, &name))
    } else if !has_bit(&keys, BTN_GAMEPAD) {
        "not recognized (no BTN_GAMEPAD)".into()
    } else {
        "not recognized (no ABS_X)".into()
    };
    let readable = fs::File::open(Path::new("/dev/input").join(node)).is_ok();
    let _ = writeln!(out, "padstatus: {status} · input readable: {}", if readable { "yes" } else { "no" });
    let _ = writeln!(out, "caps key: {keys}");
    let _ = writeln!(out, "caps abs: {abs}");
    let _ = writeln!(out, "caps ff: {}", read(&input.join("capabilities/ff")).unwrap_or_default());
    if let Some(hid) = hid {
        describe_hid(&hid, out);
    }
    true
}

/// Baterias e luzes do dispositivo HID.
fn describe_hid(hid: &Path, out: &mut String) {
    let supplies: Vec<_> = fs::read_dir(hid.join("power_supply")).map(|d| d.flatten().map(|e| e.path()).collect()).unwrap_or_default();
    if supplies.is_empty() {
        let _ = writeln!(out, "battery: none in sysfs");
    }
    for dir in supplies {
        let fields: Vec<String> = ["type", "scope", "status", "capacity", "capacity_level"]
            .iter()
            .filter_map(|f| read(&dir.join(f)).map(|v| format!("{f}={v}")))
            .collect();
        let label = dir.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let _ = writeln!(out, "battery ({label}): {}", fields.join(" "));
    }
    let leds: Vec<String> = fs::read_dir(hid.join("leds"))
        .map(|d| d.flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect())
        .unwrap_or_default();
    if !leds.is_empty() {
        let _ = writeln!(out, "leds: {}", leds.join(", "));
    }
}
