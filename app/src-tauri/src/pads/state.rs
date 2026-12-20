// Estado completo da entrada de um controle, para os sistemas em que cada leitura traz tudo de uma vez (HID,
// XInput), e os eventos que levam de uma leitura à seguinte.
use super::PadEvent;

pub const SOUTH: u32 = 1 << 0;
pub const EAST: u32 = 1 << 1;
pub const WEST: u32 = 1 << 2;
pub const NORTH: u32 = 1 << 3;
pub const L1: u32 = 1 << 4;
pub const R1: u32 = 1 << 5;
/// L2/R2 como botões: só nos controles em que eles não são analógicos (Nintendo).
pub const L2: u32 = 1 << 6;
pub const R2: u32 = 1 << 7;
pub const SELECT: u32 = 1 << 8;
pub const START: u32 = 1 << 9;
pub const MODE: u32 = 1 << 10;
pub const L3: u32 = 1 << 11;
pub const R3: u32 = 1 << 12;
pub const UP: u32 = 1 << 13;
pub const DOWN: u32 = 1 << 14;
pub const LEFT: u32 = 1 << 15;
pub const RIGHT: u32 = 1 << 16;

/// Nome canônico de cada botão na interface.
const NAMES: [(u32, &str); 17] = [
    (SOUTH, "south"),
    (EAST, "east"),
    (WEST, "west"),
    (NORTH, "north"),
    (L1, "l1"),
    (R1, "r1"),
    (L2, "l2"),
    (R2, "r2"),
    (SELECT, "select"),
    (START, "start"),
    (MODE, "mode"),
    (L3, "l3"),
    (R3, "r3"),
    (UP, "up"),
    (DOWN, "down"),
    (LEFT, "left"),
    (RIGHT, "right"),
];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct PadState {
    /// Botões apertados (as constantes acima).
    pub buttons: u32,
    /// lx, ly, rx, ry de -1 a 1, y negativo para cima.
    pub sticks: [f32; 4],
    /// Gatilhos analógicos (esquerdo, direito) de 0 a 1.
    pub triggers: [f32; 2],
}

impl PadState {
    /// Eventos que levam de `prev` a este estado.
    pub fn events_since(&self, prev: &PadState) -> Vec<PadEvent> {
        let mut out = Vec::new();
        for (bit, name) in NAMES {
            if (self.buttons ^ prev.buttons) & bit != 0 {
                out.push(PadEvent::Button(name, self.buttons & bit != 0));
            }
        }
        for (i, v) in self.sticks.into_iter().enumerate() {
            if v != prev.sticks[i] {
                out.push(PadEvent::Stick(i, v));
            }
        }
        for (i, v) in self.triggers.into_iter().enumerate() {
            if v != prev.triggers[i] {
                out.push(PadEvent::Trigger(i, v));
            }
        }
        out
    }
}

/// Direcional em forma de chapéu (0 = cima, 1 = cima-direita... 7 = cima-esquerda, outro valor = solto).
pub fn hat(value: u8) -> u32 {
    match value {
        0 => UP,
        1 => UP | RIGHT,
        2 => RIGHT,
        3 => DOWN | RIGHT,
        4 => DOWN,
        5 => DOWN | LEFT,
        6 => LEFT,
        7 => UP | LEFT,
        _ => 0,
    }
}

/// Junta os botões de um byte: cada par (máscara no byte, botão).
pub fn bits(byte: u8, map: &[(u8, u32)]) -> u32 {
    map.iter().filter(|(mask, _)| byte & mask != 0).fold(0, |acc, (_, b)| acc | b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_changes_become_events() {
        let a = PadState { buttons: SOUTH | UP, sticks: [0.0, 0.5, 0.0, 0.0], triggers: [0.0, 0.0] };
        let b = PadState { buttons: SOUTH | EAST, sticks: [0.0, 0.5, 0.2, 0.0], triggers: [0.0, 1.0] };
        let ev: Vec<String> = b
            .events_since(&a)
            .into_iter()
            .map(|e| match e {
                PadEvent::Button(n, d) => format!("{n}:{d}"),
                PadEvent::Stick(i, v) => format!("s{i}:{v}"),
                PadEvent::Trigger(i, v) => format!("t{i}:{v}"),
            })
            .collect();
        assert_eq!(ev, ["east:true", "up:false", "s2:0.2", "t1:1"]);
    }

    #[test]
    fn hat_and_bits() {
        assert_eq!(hat(3), DOWN | RIGHT);
        assert_eq!(hat(8), 0);
        assert_eq!(bits(0b101, &[(0x01, L1), (0x02, R1), (0x04, SELECT)]), L1 | SELECT);
    }
}
