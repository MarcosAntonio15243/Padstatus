// Texto de diagnóstico para pedir suporte a um controle: sistema, sessão e o que o kernel informa de cada
// dispositivo de entrada que parece um controle (reconhecido ou não). Endereços MAC saem mascarados.
use crate::devices::{has_bit, hex, kind_of, read, ABS_X, BTN_GAMEPAD};
use std::fmt::Write;
use std::fs;
use std::path::Path;

const BTN_JOYSTICK: usize = 0x120;
const BTN_LAST: usize = 0x13f;
const UDEV_RULES: [&str; 3] =
    ["/etc/udev/rules.d/70-padstatus.rules", "/usr/lib/udev/rules.d/70-padstatus.rules", "/lib/udev/rules.d/70-padstatus.rules"];
/// Repositório onde os problemas são reportados. Enquanto for None, o botão Reportar avisa que falta configurar.
pub const REPO: Option<&str> = Some("https://github.com/MarcosAntonio15243/Padstatus");
/// O GitHub recusa endereços muito longos; o diagnóstico é cortado para caber (o completo vai para a área de transferência).
const MAX_URL: usize = 7500;

pub struct Context<'a> {
    pub version: String,
    pub lang: &'a str,
    pub shortcut_mode: &'a str,
    pub bluetooth: &'a str,
}

pub fn report(cx: &Context) -> String {
    let mut out = String::new();
    let env = |k: &str| std::env::var(k).unwrap_or_else(|_| "-".into());
    let os = read(Path::new("/etc/os-release"))
        .and_then(|s| s.lines().find_map(|l| l.strip_prefix("PRETTY_NAME=").map(|v| v.trim_matches('"').to_string())))
        .unwrap_or_else(|| std::env::consts::OS.into());
    let kernel = read(Path::new("/proc/sys/kernel/osrelease")).unwrap_or_default();
    let udev = UDEV_RULES.iter().find(|p| Path::new(p).exists()).copied().unwrap_or("missing");

    let _ = writeln!(out, "PadStatus diagnostic");
    let _ = writeln!(out, "app: {}{}", cx.version, if cfg!(debug_assertions) { " (debug)" } else { "" });
    let _ = writeln!(out, "os: {os} · kernel {kernel} · {}", std::env::consts::ARCH);
    let _ = writeln!(
        out,
        "session: {} · {} · shortcut: {}",
        env("XDG_SESSION_TYPE"),
        env("XDG_CURRENT_DESKTOP"),
        cx.shortcut_mode
    );
    let _ = writeln!(out, "language: {} (system {})", cx.lang, crate::i18n::system_locale());
    let _ = writeln!(out, "bluetooth: {}", cx.bluetooth);
    let _ = writeln!(out, "udev rule: {udev}");

    let mut nodes: Vec<_> = fs::read_dir("/sys/class/input")
        .map(|d| d.flatten().map(|e| e.file_name().to_string_lossy().to_string()).filter(|n| n.starts_with("event")).collect())
        .unwrap_or_default();
    nodes.sort_by_key(|n| n[5..].parse::<u32>().unwrap_or(0));
    let mut found = 0;
    for node in nodes {
        let input = Path::new("/sys/class/input").join(&node).join("device");
        let name = read(&input.join("name")).unwrap_or_default();
        let keys = read(&input.join("capabilities/key")).unwrap_or_default();
        let abs = read(&input.join("capabilities/abs")).unwrap_or_default();
        let lower = name.to_lowercase();
        let joyish = (BTN_JOYSTICK..=BTN_LAST).any(|b| has_bit(&keys, b));
        if !joyish && !["controller", "gamepad", "joystick"].iter().any(|w| lower.contains(w)) {
            continue;
        }
        found += 1;
        let hid = fs::canonicalize(input.join("device")).ok();
        let driver = hid
            .as_ref()
            .and_then(|h| fs::read_link(h.join("driver")).ok())
            .and_then(|d| d.file_name().map(|n| n.to_string_lossy().to_string()))
            .unwrap_or_else(|| "-".into());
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
            continue;
        }
        let status = if has_bit(&keys, BTN_GAMEPAD) && has_bit(&abs, ABS_X) {
            format!("recognized as {}", kind_of(vendor, product, &name))
        } else if !has_bit(&keys, BTN_GAMEPAD) {
            "not recognized (no BTN_GAMEPAD)".into()
        } else {
            "not recognized (no ABS_X)".into()
        };
        let readable = fs::File::open(Path::new("/dev/input").join(&node)).is_ok();
        let _ = writeln!(out, "padstatus: {status} · input readable: {}", if readable { "yes" } else { "no" });
        let _ = writeln!(out, "caps key: {keys}");
        let _ = writeln!(out, "caps abs: {abs}");
        let _ = writeln!(out, "caps ff: {}", read(&input.join("capabilities/ff")).unwrap_or_default());
        let Some(hid) = hid else { continue };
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
    if found == 0 {
        let _ = writeln!(out, "\nno controller-like input devices found");
    }
    mask_macs(&out)
}

/// "AA:BB:CC:DD:EE:FF" → "AA:BB:CC:xx:xx:xx": o começo identifica o fabricante; o resto identificaria o aparelho.
fn mask_macs(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < b.len() {
        let is_mac = i + 17 <= b.len()
            && (0..17).all(|k| if k % 3 == 2 { b[i + k] == b':' } else { b[i + k].is_ascii_hexdigit() })
            && (i + 17 == b.len() || !b[i + 17].is_ascii_hexdigit() && b[i + 17] != b':');
        if is_mac {
            out.push_str(&s[i..i + 8]);
            out.push_str(":xx:xx:xx");
            i += 17;
        } else {
            let c = s[i..].chars().next().unwrap();
            out.push(c);
            i += c.len_utf8();
        }
    }
    out
}

/// Endereço de uma issue nova no modelo .github/ISSUE_TEMPLATE/controle.yml, com o diagnóstico preenchido.
pub fn issue_url(repo: &str, report: &str) -> String {
    let base = format!("{}/issues/new", repo.trim_end_matches('/'));
    let mut body = report.to_string();
    loop {
        let url = tauri::Url::parse_with_params(&base, &[("template", "controle.yml"), ("diagnostico", body.as_str())])
            .map(String::from)
            .unwrap_or_else(|_| base.clone());
        if url.len() <= MAX_URL || body.is_empty() {
            return url;
        }
        let mut cut = body.len() * 9 / 10;
        while !body.is_char_boundary(cut) {
            cut -= 1;
        }
        body.truncate(cut);
        body.push_str("\n[...]");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn issue_url_fits_and_keeps_template() {
        let short = issue_url("https://github.com/u/padstatus/", "a: b\nc");
        assert_eq!(short, "https://github.com/u/padstatus/issues/new?template=controle.yml&diagnostico=a%3A+b%0Ac");
        let long = issue_url("https://github.com/u/padstatus", &"linha com acento é\n".repeat(2000));
        assert!(long.len() <= MAX_URL && long.contains("template=controle.yml"));
    }

    #[test]
    fn masks_only_full_macs() {
        assert_eq!(mask_macs("uniq: a0:5a:5c:12:34:56"), "uniq: a0:5a:5c:xx:xx:xx");
        assert_eq!(mask_macs("ps-controller-battery-A0:5A:5C:12:34:56 ok"), "ps-controller-battery-A0:5A:5C:xx:xx:xx ok");
        assert_eq!(mask_macs("version 8111 · 12:34"), "version 8111 · 12:34");
    }

    #[test]
    fn report_has_header() {
        let r = report(&Context { version: "0.0.0".into(), lang: "pt", shortcut_mode: "keyboard", bluetooth: "on" });
        println!("{r}");
        assert!(r.starts_with("PadStatus diagnostic\napp: 0.0.0"));
    }
}

/// Instala a regra udev em /etc pelo pkexec (pede a senha do administrador) e recarrega o udev.
/// É o caminho da AppImage, que não tem instalador; no .deb e no .rpm a regra já vem no pacote.
pub fn install_rule() -> Result<(), String> {
    let tmp = std::env::temp_dir().join("70-padstatus.rules");
    fs::write(&tmp, include_str!("../../../packaging/70-padstatus.rules")).map_err(|e| e.to_string())?;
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
