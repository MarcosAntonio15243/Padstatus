// Textos do núcleo (avisos, bandeja, erros) em português, inglês e espanhol. A interface tem os dela em ui/i18n.js.
use std::sync::atomic::{AtomicU8, Ordering};

/// Índice do idioma atual em LANGS.
static CUR: AtomicU8 = AtomicU8::new(0);
const LANGS: [&str; 3] = ["pt", "en", "es"];

/// Idioma do sistema (LC_ALL, LC_MESSAGES, LANG) sem a codificação: "pt_BR", "fr_FR"; vazio em "C"/"POSIX".
pub fn system_locale() -> String {
    let raw = ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|k| std::env::var(k).ok())
        .find(|v| !v.is_empty())
        .unwrap_or_default();
    let code = raw.split(['.', '@']).next().unwrap_or("").to_string();
    if code == "C" || code == "POSIX" {
        String::new()
    } else {
        code
    }
}

/// O idioma do sistema tem tradução no app.
pub fn system_supported() -> bool {
    let sys = system_locale();
    LANGS.iter().any(|l| sys.starts_with(l))
}

/// `pref`: "auto", "pt", "en" ou "es". No automático vale o idioma do sistema,
/// e inglês quando o sistema está em outro idioma.
pub fn resolve(pref: &str) -> &'static str {
    if let Some(l) = LANGS.iter().find(|l| **l == pref) {
        return l;
    }
    let sys = system_locale();
    LANGS.iter().find(|l| sys.starts_with(*l)).copied().unwrap_or("en")
}

pub fn set(pref: &str) {
    let lang = resolve(pref);
    CUR.store(LANGS.iter().position(|l| *l == lang).unwrap_or(1) as u8, Ordering::Relaxed);
}

/// Texto da chave no idioma atual; `{0}`, `{1}`… são trocados pelos argumentos.
pub fn tr(key: &str, args: &[&dyn std::fmt::Display]) -> String {
    let (pt, en, es) = text(key);
    let mut s = match CUR.load(Ordering::Relaxed) {
        1 => en,
        2 => es,
        _ => pt,
    }
    .to_string();
    for (i, a) in args.iter().enumerate() {
        s = s.replace(&format!("{{{i}}}"), &a.to_string());
    }
    s
}

/// Nome do controle no idioma atual: o núcleo guarda "Controle Xbox" (também no histórico).
pub fn pad_name(name: &str) -> String {
    if let Some(rest) = name.strip_prefix("Controle Xbox") {
        return format!("{}{rest}", tr("xbox_pad", &[]));
    }
    if let Some(rest) = name.strip_prefix("Controle Pro do Switch") {
        return format!("{}{rest}", tr("switch_pad", &[]));
    }
    if name.is_empty() {
        return tr("unknown_pad", &[]);
    }
    name.to_string()
}

/// (português, inglês, espanhol). O espanhol é o neutro da América Latina ("control", não "mando").
fn text(key: &str) -> (&'static str, &'static str, &'static str) {
    match key {
        "xbox_pad" => ("Controle Xbox", "Xbox Controller", "Control Xbox"),
        "switch_pad" => ("Controle Pro do Switch", "Switch Pro Controller", "Control Pro de Switch"),
        "unknown_pad" => ("Controle desconhecido", "Unknown controller", "Control desconocido"),
        // Avisos: "nome: motivo, carga". O overlay separa o motivo pelo ": " e pela vírgula.
        "alert_low" => ("{0}: bateria fraca, {1}%", "{0}: battery low, {1}%", "{0}: batería baja, {1}%"),
        "alert_full" => ("{0}: quase carregado, {1}%", "{0}: almost charged, {1}%", "{0}: casi cargado, {1}%"),
        "not_connected" => ("Controle não está conectado", "Controller is not connected", "El control no está conectado"),
        "no_rumble" => ("Este controle não aceita vibração", "This controller can't vibrate", "Este control no admite vibración"),
        "bt_only" => (
            "Só dá para desconectar controles Bluetooth",
            "Only Bluetooth controllers can be disconnected",
            "Solo se pueden desconectar controles Bluetooth",
        ),
        "unknown_option" => ("opção desconhecida: {0}", "unknown option: {0}", "opción desconocida: {0}"),
        "combo_min" => (
            "A combinação precisa de pelo menos dois botões diferentes",
            "The combination needs at least two different buttons",
            "La combinación necesita al menos dos botones distintos",
        ),
        "bad_shortcut" => (
            "Atalho inválido ou em uso: {0}",
            "Shortcut invalid or already in use: {0}",
            "Atajo no válido o ya en uso: {0}",
        ),
        "tray_none" => ("Nenhum controle conectado", "No controller connected", "Ningún control conectado"),
        "tray_no_battery" => ("sem bateria", "no battery", "sin batería"),
        "tray_open" => ("Abrir PadStatus", "Open PadStatus", "Abrir PadStatus"),
        "tray_overlay" => ("Mostrar overlay", "Show overlay", "Mostrar overlay"),
        "tray_quit" => ("Sair", "Quit", "Salir"),
        "bt_off" => ("Bluetooth indisponível: {0}", "Bluetooth unavailable: {0}", "Bluetooth no disponible: {0}"),
        "bt_powered_off" => (
            "O Bluetooth está desligado. Ligue nas configurações do sistema.",
            "Bluetooth is off. Turn it on in the system settings.",
            "El Bluetooth está apagado. Actívalo en la configuración del sistema.",
        ),
        "bt_hard_blocked" => (
            "O Bluetooth foi desligado por uma chave ou tecla do notebook (modo avião). Ligue por ela.",
            "Bluetooth was turned off by a laptop switch or key (airplane mode). Turn it on there.",
            "El Bluetooth se apagó con un interruptor o tecla del portátil (modo avión). Enciéndelo ahí.",
        ),
        "bt_power_failed" => ("Não deu para mudar o Bluetooth: {0}", "Couldn't change Bluetooth: {0}", "No se pudo cambiar el Bluetooth: {0}"),
        "bt_no_settings" => (
            "Não achei as configurações de Bluetooth do sistema",
            "Couldn't find the system's Bluetooth settings",
            "No encontré la configuración de Bluetooth del sistema",
        ),
        "bt_no_adapter" => (
            "Nenhum adaptador Bluetooth encontrado",
            "No Bluetooth adapter found",
            "No se encontró ningún adaptador Bluetooth",
        ),
        "bt_unknown_device" => (
            "O Bluetooth não conhece esse controle",
            "Bluetooth doesn't know this controller",
            "El Bluetooth no conoce este control",
        ),
        "bt_pairing" => ("Pareando {0}…", "Pairing {0}…", "Emparejando {0}…"),
        "bt_pair_failed" => ("Não deu para parear: {0}", "Couldn't pair: {0}", "No se pudo emparejar: {0}"),
        "bt_paired_not_connected" => (
            "Pareado, mas não conectou. Ligue o controle de novo (no PlayStation, aperte PS).",
            "Paired, but not connected. Turn the controller on again (on PlayStation, press PS).",
            "Emparejado, pero no se conectó. Vuelve a encender el control (en PlayStation, presiona PS).",
        ),
        "bt_press_ps" => (
            "Ligue o controle (no PlayStation, aperte PS). Se não conectar, coloque-o em modo de pareamento ({0} s).",
            "Turn the controller on (on PlayStation, press PS). If it doesn't connect, put it in pairing mode ({0} s).",
            "Enciende el control (en PlayStation, presiona PS). Si no se conecta, ponlo en modo de emparejamiento ({0} s).",
        ),
        "bt_gave_up" => (
            "O controle não se conectou. Coloque-o em modo de pareamento (luz piscando rápido) e use Parear controle.",
            "The controller didn't connect. Put it in pairing mode (light flashing fast), then use Pair controller.",
            "El control no se conectó. Ponlo en modo de emparejamiento (luz parpadeando rápido) y usa Emparejar control.",
        ),
        "bt_searching" => (
            "Procurando. Coloque o controle em modo de pareamento: segure o botão de parear até a luz piscar (PlayStation: Share/Create + PS; Xbox: botão de sincronizar).",
            "Searching. Put the controller in pairing mode: hold its pair button until the light flashes (PlayStation: Share/Create + PS; Xbox: sync button).",
            "Buscando. Pon el control en modo de emparejamiento: mantén su botón de emparejar hasta que la luz parpadee (PlayStation: Share/Create + PS; Xbox: botón de sincronizar).",
        ),
        "bt_none_found" => (
            "Nenhum controle encontrado. Coloque o controle em modo de pareamento e tente de novo.",
            "No controller found. Put the controller in pairing mode and try again.",
            "No se encontró ningún control. Pon el control en modo de emparejamiento e inténtalo de nuevo.",
        ),
        "bt_connected" => ("{0} conectado.", "{0} connected.", "{0} conectado."),
        "bt_device" => ("controle", "controller", "control"),
        "portal_shortcut" => (
            "Mostrar a carga dos controles (PadStatus)",
            "Show controller battery (PadStatus)",
            "Mostrar la batería de los controles (PadStatus)",
        ),
        "repo_missing" => (
            "O endereço para reportar ainda não foi configurado",
            "The address for reports hasn't been set up yet",
            "La dirección para reportar aún no fue configurada",
        ),
        "rule_failed" => (
            "Não deu para instalar a regra de acesso",
            "Couldn't install the access rule",
            "No se pudo instalar la regla de acceso",
        ),
        "rule_no_pkexec" => (
            "Falta o pkexec para pedir a senha: instale packaging/70-padstatus.rules à mão",
            "pkexec is missing to ask for the password: install packaging/70-padstatus.rules by hand",
            "Falta pkexec para pedir la contraseña: instala packaging/70-padstatus.rules a mano",
        ),
        "autostart_dev" => (
            "Iniciar com o sistema só funciona no app instalado",
            "Start with the system only works in the installed app",
            "Iniciar con el sistema solo funciona en la app instalada",
        ),
        "unsupported" => (
            "Ainda não disponível neste sistema",
            "Not available on this system yet",
            "Aún no disponible en este sistema",
        ),
        "overlay_none" => ("Nenhum controle conectado", "No controller connected", "Ningún control conectado"),
        _ => ("?", "?", "?"),
    }
}
