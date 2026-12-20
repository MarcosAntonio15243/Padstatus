// Relatórios HID dos controles Sony (DualShock 4, DualSense) e Nintendo (Pro Controller, Joy-Con), para os
// sistemas sem um driver que os traduza (no Linux o kernel faz isso). Aqui só se montam e interpretam bytes:
// abrir o dispositivo, ler e escrever fica com cada plataforma. Formatos conforme os drivers hid-sony,
// hid-playstation e hid-nintendo do Linux.
use super::state::{self, bits, hat, PadState};
use super::Battery;

const SONY: u16 = 0x054c;
const NINTENDO: u16 = 0x057e;
/// Prefixo que entra no CRC32 dos relatórios de saída dos controles Sony por Bluetooth.
const BT_CRC_SEED: u8 = 0xa2;
/// Tamanho dos relatórios de saída por Bluetooth (os dois Sony), com o CRC nos 4 últimos bytes.
const BT_OUTPUT_LEN: usize = 78;
/// Joy-Con e Pro Controller: centro e meio curso dos analógicos de 12 bits (sem a calibração de fábrica).
const STICK12_CENTER: f32 = 2048.0;
const STICK12_HALF: f32 = 1600.0;
/// Vibração "neutra" dos controles Nintendo, que acompanha todo relatório de saída.
const SWITCH_RUMBLE_OFF: [u8; 8] = [0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40];

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Protocol {
    Ds4,
    Ds5,
    Switch,
}

/// Uma leitura da entrada.
pub struct Report {
    pub state: PadState,
    /// Só nos relatórios que trazem a bateria (os Sony por Bluetooth, até o modo completo, não trazem).
    pub battery: Option<Battery>,
    /// Acelerômetro em zero nos três eixos (clone genérico); None quando o relatório não traz o sensor.
    pub motion_zero: Option<bool>,
}

/// O que mandar ao controle. None deixa como está.
#[derive(Clone, Copy, Default)]
pub struct Output {
    /// Motores (forte/esquerdo, fraco/direito) de 0 a 255.
    pub rumble: Option<(u8, u8)>,
    /// Cor da luz (vermelho, verde, azul).
    pub light: Option<[u8; 3]>,
}

impl Protocol {
    pub fn of(vendor: u16, product: u16) -> Option<Protocol> {
        match (vendor, product) {
            // DualShock 4 (1ª e 2ª versão) e o adaptador sem fio da Sony.
            (SONY, 0x05c4 | 0x09cc | 0x0ba0) => Some(Protocol::Ds4),
            // DualSense e DualSense Edge.
            (SONY, 0x0ce6 | 0x0df2) => Some(Protocol::Ds5),
            // Pro Controller, Joy-Con (L) e Joy-Con (R).
            (NINTENDO, 0x2009 | 0x2006 | 0x2007) => Some(Protocol::Switch),
            _ => None,
        }
    }

    /// Os controles Nintendo vibram por um formato próprio (HD Rumble), ainda não implementado.
    pub fn rumble(self) -> bool {
        self != Protocol::Switch
    }

    pub fn light(self) -> bool {
        self != Protocol::Switch
    }

    /// Relatório de recurso (número, tamanho) que, lido ao abrir, põe o controle no modo completo por
    /// Bluetooth (com bateria e sensores). Ler a calibração tem esse efeito nos dois Sony.
    pub fn bluetooth_feature(self) -> Option<(u8, usize)> {
        match self {
            Protocol::Ds4 => Some((0x02, 37)),
            Protocol::Ds5 => Some((0x05, 41)),
            Protocol::Switch => None,
        }
    }

    /// Relatórios a escrever ao abrir. Nintendo: pelo cabo, o aperto de mão do USB; nos dois casos, o pedido
    /// de relatórios completos (0x30, com bateria e analógicos de 12 bits).
    pub fn init_reports(self, bluetooth: bool) -> Vec<Vec<u8>> {
        if self != Protocol::Switch {
            return Vec::new();
        }
        let mut out = Vec::new();
        if !bluetooth {
            // Aperto de mão, alta velocidade, aperto de mão de novo e "só USB" (sem o tempo limite do Bluetooth).
            out.extend([0x02, 0x03, 0x02, 0x04].map(|cmd| vec![0x80, cmd]));
        }
        out.push(switch_subcommand(0, 0x03, &[0x30]));
        out
    }

    pub fn parse(self, data: &[u8]) -> Option<Report> {
        match self {
            Protocol::Ds4 => parse_ds4(data),
            Protocol::Ds5 => parse_ds5(data),
            Protocol::Switch => parse_switch(data),
        }
    }

    /// Relatório de saída com a vibração e/ou a luz; None quando o controle não tem o que foi pedido.
    pub fn output(self, bluetooth: bool, out: Output) -> Option<Vec<u8>> {
        match self {
            Protocol::Ds4 => Some(ds4_output(bluetooth, out)),
            Protocol::Ds5 => Some(ds5_output(bluetooth, out)),
            Protocol::Switch => None,
        }
    }
}

/// Analógico de 8 bits (0 a 255) para -1 a 1.
fn stick8(v: u8) -> f32 {
    v as f32 / 255.0 * 2.0 - 1.0
}

fn trigger8(v: u8) -> f32 {
    v as f32 / 255.0
}

/// Botões dos Sony: chapéu + formas (byte a), ombros e centrais (byte b), PS (byte c).
fn sony_buttons(a: u8, b: u8, c: u8) -> u32 {
    hat(a & 0x0f)
        | bits(a, &[(0x10, state::WEST), (0x20, state::SOUTH), (0x40, state::EAST), (0x80, state::NORTH)])
        | bits(
            b,
            &[
                (0x01, state::L1),
                (0x02, state::R1),
                (0x10, state::SELECT),
                (0x20, state::START),
                (0x40, state::L3),
                (0x80, state::R3),
            ],
        )
        | bits(c, &[(0x01, state::MODE)])
}

/// Os três eixos do acelerômetro (inteiros de 16 bits) a partir de `at` estão em zero.
fn accel_zero(data: &[u8], at: usize) -> Option<bool> {
    data.get(at..at + 6).map(|a| a.iter().all(|b| *b == 0))
}

/// Entrada comum aos dois Sony a partir do primeiro analógico (`b`): analógicos, botões e gatilhos.
fn sony_state(d: &[u8], b: usize, buttons_at: usize, triggers_at: usize) -> PadState {
    PadState {
        buttons: sony_buttons(d[buttons_at], d[buttons_at + 1], d[buttons_at + 2]),
        sticks: [stick8(d[b]), stick8(d[b + 1]), stick8(d[b + 2]), stick8(d[b + 3])],
        triggers: [trigger8(d[triggers_at]), trigger8(d[triggers_at + 1])],
    }
}

/// DualShock 4: 0x01 (USB, ou Bluetooth antes do modo completo) e 0x11 (Bluetooth), igual depois do cabeçalho.
fn parse_ds4(d: &[u8]) -> Option<Report> {
    let b = match d.first()? {
        0x01 => 1,
        0x11 => 3,
        _ => return None,
    };
    if d.len() < b + 9 {
        return None;
    }
    let state = sony_state(d, b, b + 4, b + 7);
    let battery = d.get(b + 29).map(|&v| {
        // Nível de 0 a 10 (11 = cheio no cabo); bit 4 = no cabo. Sem cabo, o nível vem um abaixo.
        let cable = v & 0x10 != 0;
        let level = (v & 0x0f) + u8::from(!cable);
        let status = match (cable, level) {
            (false, _) => "discharging",
            (true, 0..=10) => "charging",
            (true, _) => "full",
        };
        Battery { pct: level.min(10) * 10, status, approx: false }
    });
    Some(Report { state, battery, motion_zero: accel_zero(d, b + 18) })
}

/// DualSense: 0x01 (USB, 64 bytes) e 0x31 (Bluetooth). O 0x01 curto do Bluetooth (antes do modo completo) é ignorado.
fn parse_ds5(d: &[u8]) -> Option<Report> {
    let b = match d.first()? {
        0x01 if d.len() >= 64 => 1,
        0x31 => 2,
        _ => return None,
    };
    let status = *d.get(b + 52)?;
    let state = sony_state(d, b, b + 7, b + 4);
    let level = (status & 0x0f).min(10) * 10 + 5;
    let battery = match status >> 4 {
        0x0 => Some(Battery { pct: level.min(100), status: "discharging", approx: false }),
        0x1 => Some(Battery { pct: level.min(100), status: "charging", approx: false }),
        0x2 => Some(Battery { pct: 100, status: "full", approx: false }),
        _ => None,
    };
    Some(Report { state, battery, motion_zero: accel_zero(d, b + 21) })
}

/// Analógico de 12 bits empacotado em 3 bytes. Zerado = o lado que este Joy-Con não tem.
fn stick12(d: &[u8]) -> (f32, f32) {
    let x = d[0] as u16 | ((d[1] as u16 & 0x0f) << 8);
    let y = (d[1] as u16 >> 4) | ((d[2] as u16) << 4);
    if x == 0 && y == 0 {
        return (0.0, 0.0);
    }
    let norm = |v: u16| ((v as f32 - STICK12_CENTER) / STICK12_HALF).clamp(-1.0, 1.0);
    (norm(x), -norm(y))
}

/// Pro Controller e Joy-Con no modo completo (0x30). A bateria vem em 5 níveis, como no Linux (aproximada).
fn parse_switch(d: &[u8]) -> Option<Report> {
    if d.first() != Some(&0x30) || d.len() < 12 {
        return None;
    }
    let buttons = bits(
        d[3],
        &[
            (0x01, state::WEST),
            (0x02, state::NORTH),
            (0x04, state::SOUTH),
            (0x08, state::EAST),
            (0x40, state::R1),
            (0x80, state::R2),
        ],
    ) | bits(d[4], &[(0x01, state::SELECT), (0x02, state::START), (0x04, state::R3), (0x08, state::L3), (0x10, state::MODE)])
        | bits(
            d[5],
            &[
                (0x01, state::DOWN),
                (0x02, state::UP),
                (0x04, state::RIGHT),
                (0x08, state::LEFT),
                (0x40, state::L1),
                (0x80, state::L2),
            ],
        );
    let (lx, ly) = stick12(&d[6..9]);
    let (rx, ry) = stick12(&d[9..12]);
    let pct = match (d[2] >> 4) & 0x0e {
        8 => 100,
        6 => 80,
        4 => 55,
        2 => 20,
        _ => 5,
    };
    let status = if d[2] & 0x10 != 0 { "charging" } else { "discharging" };
    Some(Report {
        state: PadState { buttons, sticks: [lx, ly, rx, ry], triggers: [0.0; 2] },
        battery: Some(Battery { pct, status, approx: true }),
        motion_zero: None,
    })
}

/// Pedido ao Pro Controller/Joy-Con: relatório 0x01 com contador, vibração neutra, subcomando e argumentos.
fn switch_subcommand(counter: u8, cmd: u8, args: &[u8]) -> Vec<u8> {
    let mut out = vec![0x01, counter & 0x0f];
    out.extend(SWITCH_RUMBLE_OFF);
    out.push(cmd);
    out.extend(args);
    out
}

/// DualShock 4: 0x05 pelo USB; 0x11 pelo Bluetooth, com CRC.
fn ds4_output(bluetooth: bool, o: Output) -> Vec<u8> {
    let flags = u8::from(o.rumble.is_some()) | (u8::from(o.light.is_some()) << 1);
    let (mut buf, at) = if bluetooth {
        let mut buf = vec![0u8; BT_OUTPUT_LEN];
        buf[0] = 0x11;
        buf[1] = 0xc0; // relatório HID com CRC
        buf[3] = flags;
        (buf, 6)
    } else {
        let mut buf = vec![0u8; 32];
        buf[0] = 0x05;
        buf[1] = flags;
        buf[2] = 0x04;
        (buf, 4)
    };
    let (strong, weak) = o.rumble.unwrap_or_default();
    buf[at] = weak;
    buf[at + 1] = strong;
    buf[at + 2..at + 5].copy_from_slice(&o.light.unwrap_or_default());
    if bluetooth {
        seal_bt(&mut buf);
    }
    buf
}

/// DualSense: a parte comum (47 bytes) vai depois de 0x02 pelo USB, ou de 0x31 + 2 bytes pelo Bluetooth, com CRC.
fn ds5_output(bluetooth: bool, o: Output) -> Vec<u8> {
    let mut common = [0u8; 47];
    if let Some((strong, weak)) = o.rumble {
        common[0] = 0x01 | 0x02; // vibração compatível + escolha dos motores no lugar do áudio háptico
        common[2] = weak;
        common[3] = strong;
    }
    if let Some(rgb) = o.light {
        common[1] = 0x04; // controle da barra de luz
        common[44..47].copy_from_slice(&rgb);
    }
    if !bluetooth {
        let mut buf = vec![0x02];
        buf.extend(common);
        return buf;
    }
    let mut buf = vec![0u8; BT_OUTPUT_LEN];
    buf[0] = 0x31;
    buf[2] = 0x10;
    buf[3..3 + common.len()].copy_from_slice(&common);
    seal_bt(&mut buf);
    buf
}

/// Grava nos 4 últimos bytes o CRC32 do prefixo do Bluetooth seguido do relatório.
fn seal_bt(buf: &mut [u8]) {
    let end = buf.len() - 4;
    let crc = crc32(std::iter::once(BT_CRC_SEED).chain(buf[..end].iter().copied()));
    buf[end..].copy_from_slice(&crc.to_le_bytes());
}

/// CRC-32 (IEEE 802.3), o mesmo do zlib.
fn crc32(bytes: impl Iterator<Item = u8>) -> u32 {
    !bytes.fold(!0u32, |crc, b| {
        (0..8).fold(crc ^ b as u32, |c, _| if c & 1 != 0 { (c >> 1) ^ 0xedb8_8320 } else { c >> 1 })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc32_matches_zlib() {
        assert_eq!(crc32(b"123456789".iter().copied()), 0xcbf4_3926);
    }

    #[test]
    fn recognizes_supported_models_only() {
        assert_eq!(Protocol::of(0x054c, 0x09cc), Some(Protocol::Ds4));
        assert_eq!(Protocol::of(0x054c, 0x0df2), Some(Protocol::Ds5));
        assert_eq!(Protocol::of(0x057e, 0x2006), Some(Protocol::Switch));
        assert_eq!(Protocol::of(0x045e, 0x0b13), None);
    }

    #[test]
    fn ds4_usb_report() {
        let mut d = [0u8; 64];
        d[0] = 0x01;
        d[1..5].copy_from_slice(&[0, 128, 255, 128]);
        d[5] = 0x20 | 0x02; // cruz + direcional para a direita
        d[6] = 0x01 | 0x20; // L1 + Options
        d[7] = 0x01; // PS
        d[9] = 255; // R2 até o fim
        d[30] = 0x10 | 5; // no cabo, nível 5
        let r = parse_ds4(&d).unwrap();
        assert_eq!(r.state.buttons, state::SOUTH | state::RIGHT | state::L1 | state::START | state::MODE);
        assert_eq!(r.state.sticks[0], -1.0);
        assert_eq!(r.state.sticks[2], 1.0);
        assert_eq!(r.state.triggers, [0.0, 1.0]);
        let b = r.battery.unwrap();
        assert_eq!((b.pct, b.status), (50, "charging"));
        assert_eq!(r.motion_zero, Some(true));
    }

    #[test]
    fn ds4_bluetooth_reduced_report_has_no_battery() {
        let d = [0x01, 128, 128, 128, 128, 0x08, 0, 0, 0, 0];
        let r = parse_ds4(&d).unwrap();
        assert_eq!(r.state.buttons, 0);
        assert!(r.battery.is_none());
    }

    #[test]
    fn ds5_bluetooth_report() {
        let mut d = [0u8; 78];
        d[0] = 0x31;
        let b = 2;
        d[b + 4] = 255; // L2
        d[b + 7] = 0x08 | 0x80; // direcional solto + triângulo
        d[b + 23] = 1; // acelerômetro mexendo
        d[b + 52] = 0x10 | 7; // carregando, nível 7
        let r = parse_ds5(&d).unwrap();
        assert_eq!(r.state.buttons, state::NORTH);
        assert_eq!(r.state.triggers, [1.0, 0.0]);
        let bat = r.battery.unwrap();
        assert_eq!((bat.pct, bat.status), (75, "charging"));
        assert_eq!(r.motion_zero, Some(false));
    }

    #[test]
    fn switch_full_report() {
        let mut d = [0u8; 49];
        d[0] = 0x30;
        d[2] = 0x60; // nível 6 (alto), sem carregar
        d[3] = 0x08 | 0x80; // A + ZR
        d[4] = 0x10; // Home
        d[6..9].copy_from_slice(&[0x00, 0x08, 0x80]); // esquerdo no centro (2048, 2048)
        let r = parse_switch(&d).unwrap();
        assert_eq!(r.state.buttons, state::EAST | state::R2 | state::MODE);
        assert_eq!(r.state.sticks, [0.0, 0.0, 0.0, 0.0]);
        let b = r.battery.unwrap();
        assert_eq!((b.pct, b.status, b.approx), (80, "discharging", true));
    }

    #[test]
    fn outputs_have_the_right_size_and_crc() {
        let o = Output { rumble: Some((200, 100)), light: Some([1, 2, 3]) };
        let usb = Protocol::Ds4.output(false, o).unwrap();
        assert_eq!((usb.len(), usb[1], usb[4], usb[5], &usb[6..9]), (32, 0x03, 100, 200, &[1u8, 2, 3][..]));
        let bt = Protocol::Ds5.output(true, o).unwrap();
        assert_eq!(bt.len(), BT_OUTPUT_LEN);
        let crc = crc32(std::iter::once(BT_CRC_SEED).chain(bt[..74].iter().copied()));
        assert_eq!(bt[74..], crc.to_le_bytes());
        assert_eq!(Protocol::Ds5.output(false, o).unwrap().len(), 48);
        assert!(Protocol::Switch.output(false, o).is_none());
    }

    #[test]
    fn switch_init_over_usb_starts_with_handshake() {
        let r = Protocol::Switch.init_reports(false);
        assert_eq!(r[0], [0x80, 0x02]);
        assert_eq!(r.last().unwrap()[10..], [0x03, 0x30]);
        assert_eq!(Protocol::Switch.init_reports(true).len(), 1);
    }
}
