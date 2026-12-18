// Controles: o que o app sabe de cada um, igual em todos os sistemas, e o contrato (PadBackend) que cada
// sistema implementa em platform/ para listar, ler e acionar os controles.
use crate::platform::{Handle, Pads};

#[derive(Clone, Debug)]
pub struct Pad {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub bus: &'static str,
    pub mac: Option<String>,
    /// Vibra (force feedback).
    pub rumble: bool,
    /// Tem uma luz que o app consegue piscar.
    pub light: bool,
    /// Por que a bateria pode não aparecer, quando dá para saber (ver nobat_hint).
    pub nobat: Option<&'static str>,
    /// O que o sistema precisa para falar com este controle (caminhos, índices...).
    pub handle: Handle,
}

pub struct Battery {
    pub pct: u8,
    pub status: &'static str,
    /// true quando o driver só informa o nível (Full/High/Low...), sem porcentagem.
    pub approx: bool,
}

/// Um acontecimento na entrada de um controle, já com os nomes e as escalas da interface.
pub enum PadEvent {
    /// Nome canônico do botão ("south", "l1", "up"...) e se ficou apertado.
    Button(&'static str, bool),
    /// Analógico (0 = lx, 1 = ly, 2 = rx, 3 = ry) de -1 a 1, y negativo para cima. Cru, sem zona morta:
    /// a aba Drift precisa ver o desvio pequeno.
    Stick(usize, f32),
    /// Gatilho analógico (0 = esquerdo, 1 = direito) de 0 a 1.
    Trigger(usize, f32),
}

/// Leitura contínua da entrada de um controle aberto.
pub trait PadInput {
    /// Posição atual dos analógicos (lx, ly, rx, ry): um manete parado pode passar muito tempo sem gerar evento.
    fn sticks(&self) -> [f32; 4];
    /// Espera a próxima leva de eventos. None quando o controle sai.
    fn read(&mut self) -> Option<Vec<PadEvent>>;
}

/// O que cada sistema oferece para o app usar os controles. As funções podem bloquear: quem chama escolhe a thread.
pub trait PadBackend {
    type Input: PadInput;

    /// Controles conectados, em qualquer ordem, com o nome do modelo (scan ordena e numera os repetidos).
    fn list() -> Vec<Pad>;
    fn battery(pad: &Pad) -> Option<Battery>;
    /// Abre a entrada do controle; Err quando o sistema não deixa ler (falta de permissão).
    fn open_input(pad: &Pad) -> Result<Self::Input, String>;
    /// Sensor de movimento sempre em zero (clone genérico: um controle real sente a gravidade).
    /// None quando não há sensor ou não deu para ler.
    fn motion_dead(pad: &Pad) -> Option<bool>;
    fn rumble(pad: &Pad, ms: u16) -> Result<(), String>;
    /// Pisca a luz três vezes e volta ao brilho de antes.
    fn blink(pad: &Pad);
}

/// Controles conectados, em ordem estável. Dois iguais viram "DualShock 4" e "DualShock 4 (2)".
pub fn scan() -> Vec<Pad> {
    let mut pads = Pads::list();
    pads.sort_by(|a, b| a.id.cmp(&b.id));
    let names: Vec<String> = pads.iter().map(|p| p.name.clone()).collect();
    for (i, pad) in pads.iter_mut().enumerate() {
        let n = names[..i].iter().filter(|x| **x == names[i]).count();
        if n > 0 {
            pad.name = format!("{} ({})", names[i], n + 1);
        }
    }
    pads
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

/// Controles Nintendo: ZL/ZR são botões, não gatilhos analógicos.
pub(crate) fn is_nintendo(kind: &str) -> bool {
    matches!(kind, "switch" | "joycon-l" | "joycon-r")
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

pub(crate) fn display_name(vendor: u16, product: u16, kind: &str, raw: &str) -> String {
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
