// Reconhecimento do controle pelo fabricante e modelo (IDs USB/HID), igual em todos os sistemas.

/// "generic" quando não dá para saber o modelo: o controle não é mostrado como de outra marca.
pub fn kind_of(vendor: u16, product: u16, name: &str) -> &'static str {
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
            } else if n.starts_with("joy-con (l)") {
                "joycon-l"
            } else if n.starts_with("joy-con (r)") {
                "joycon-r"
            } else if n == "pro controller" {
                "switch"
            } else {
                "generic"
            }
        }
    }
}

/// Controles Nintendo: ZL/ZR são botões, não gatilhos analógicos.
pub fn is_nintendo(kind: &str) -> bool {
    matches!(kind, "switch" | "joycon-l" | "joycon-r")
}

const VENDOR_8BITDO: u16 = 0x2dc8;

/// Dica para quando o driver não informa a bateria: o Xbox por Bluetooth só mostra a carga com o xpadneo,
/// e os 8BitDo no modo D-input (hid-generic) não informam nada; no modo Switch o hid-nintendo informa.
pub fn nobat_hint(vendor: u16, kind: &str, bus: &str, driver: &str) -> Option<&'static str> {
    if kind == "xbox" && bus == "bluetooth" && !driver.contains("xpadneo") {
        Some("xpadneo")
    } else if vendor == VENDOR_8BITDO {
        Some("8bitdo")
    } else {
        None
    }
}

pub fn display_name(vendor: u16, product: u16, kind: &str, raw: &str) -> String {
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
