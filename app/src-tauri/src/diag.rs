// Texto de diagnóstico para pedir suporte a um controle: app, sistema, sessão e o que o sistema informa de cada
// dispositivo que parece um controle (reconhecido ou não). Endereços MAC saem mascarados.
use crate::platform::Diag;
use std::fmt::Write;

/// Repositório onde os problemas são reportados. Enquanto for None, o botão Reportar avisa que falta configurar.
pub const REPO: Option<&str> = Some("https://github.com/MarcosAntonio15243/Padstatus");
/// O GitHub recusa endereços muito longos; o diagnóstico é cortado para caber (o completo vai para a área de transferência).
const MAX_URL: usize = 7500;

/// O que cada sistema informa no diagnóstico e como ele libera o acesso aos controles.
pub trait DiagBackend {
    /// Nome e versão do sistema ("Ubuntu 24.04 · kernel 6.8.0").
    fn os() -> String;
    /// Sessão gráfica ("x11 · X-Cinnamon").
    fn session() -> String;
    /// Linha sobre o acesso à entrada dos controles ("udev rule: /etc/...").
    fn access() -> String;
    /// Um bloco por dispositivo que parece um controle, cada um começando com uma linha em branco.
    fn devices() -> String;
    /// Botão "Permitir acesso": libera a leitura dos controles para o usuário.
    fn grant_access() -> Result<(), String>;
}

pub struct Context<'a> {
    pub version: String,
    pub lang: &'a str,
    pub shortcut_mode: &'a str,
    pub bluetooth: &'a str,
}

pub fn report(cx: &Context) -> String {
    let mut out = String::new();
    let _ = writeln!(out, "PadStatus diagnostic");
    let _ = writeln!(out, "app: {}{}", cx.version, if cfg!(debug_assertions) { " (debug)" } else { "" });
    let _ = writeln!(out, "os: {} · {}", Diag::os(), std::env::consts::ARCH);
    let _ = writeln!(out, "session: {} · shortcut: {}", Diag::session(), cx.shortcut_mode);
    let _ = writeln!(out, "language: {} (system {})", cx.lang, crate::i18n::system_locale());
    let _ = writeln!(out, "bluetooth: {}", cx.bluetooth);
    let _ = writeln!(out, "{}", Diag::access());
    out.push_str(&Diag::devices());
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
