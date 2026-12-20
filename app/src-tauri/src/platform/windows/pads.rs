// Controles no Windows: cada um vem do HID (Sony, Nintendo) ou do XInput (Xbox), e cada operação vai para o seu.
use super::hid::{self, HidInput};
use super::live;
use super::xinput::{self, XInputInput};
use crate::pads::hid::{Output, Protocol};
use crate::pads::{Battery, Pad, PadBackend, PadEvent, PadInput};
use std::ffi::CString;
use std::thread;
use std::time::Duration;

/// Força dos motores na vibração (forte, fraco), como no Linux.
const RUMBLE: (u8, u8) = (0xc0, 0xa0);
/// Cor em que a luz fica depois de piscar: o Windows não informa a anterior. Azul, como o controle sem jogo.
const LIGHT_REST: [u8; 3] = [0x00, 0x00, 0x40];
const LIGHT_OFF: [u8; 3] = [0x00, 0x00, 0x00];
const BLINK_STEP: Duration = Duration::from_millis(180);

#[derive(Clone, Debug)]
pub enum Handle {
    Hid { path: CString, protocol: Protocol, bluetooth: bool },
    XInput(u32),
}

pub struct Pads;

pub enum Input {
    Hid(HidInput),
    XInput(XInputInput),
}

impl PadInput for Input {
    fn sticks(&self) -> [f32; 4] {
        match self {
            Input::Hid(i) => i.sticks(),
            Input::XInput(i) => i.sticks(),
        }
    }

    fn read(&mut self) -> Option<Vec<PadEvent>> {
        match self {
            Input::Hid(i) => i.read(),
            Input::XInput(i) => i.read(),
        }
    }
}

impl PadBackend for Pads {
    type Input = Input;

    fn list() -> Vec<Pad> {
        let mut pads = hid::pads();
        pads.extend(xinput::pads());
        pads
    }

    /// HID: a bateria vem nos relatórios de entrada, então só aparece enquanto o controle está sendo lido.
    fn battery(pad: &Pad) -> Option<Battery> {
        match &pad.handle {
            Handle::Hid { path, .. } => live::get(&hid::key(path)).battery,
            Handle::XInput(slot) => xinput::battery(*slot),
        }
    }

    fn open_input(pad: &Pad) -> Result<Input, String> {
        match &pad.handle {
            Handle::Hid { path, protocol, bluetooth } => HidInput::open(path, *protocol, *bluetooth).map(Input::Hid),
            Handle::XInput(slot) => XInputInput::open(*slot).map(Input::XInput),
        }
    }

    fn motion_dead(pad: &Pad) -> Option<bool> {
        match &pad.handle {
            Handle::Hid { path, .. } => live::get(&hid::key(path)).motion_zero,
            Handle::XInput(_) => None,
        }
    }

    fn rumble(pad: &Pad, ms: u16) -> Result<(), String> {
        match &pad.handle {
            Handle::Hid { path, protocol, bluetooth } => {
                hid::send(path, *protocol, *bluetooth, Output { rumble: Some(RUMBLE), light: None })?;
                thread::sleep(Duration::from_millis(ms as u64));
                hid::send(path, *protocol, *bluetooth, Output { rumble: Some((0, 0)), light: None })
            }
            Handle::XInput(slot) => xinput::rumble(*slot, ms),
        }
    }

    fn blink(pad: &Pad) {
        let Handle::Hid { path, protocol, bluetooth } = &pad.handle else { return };
        let light = |rgb| hid::send(path, *protocol, *bluetooth, Output { rumble: None, light: Some(rgb) }).is_ok();
        for _ in 0..3 {
            if !light(LIGHT_OFF) {
                return;
            }
            thread::sleep(BLINK_STEP);
            light(LIGHT_REST);
            thread::sleep(BLINK_STEP);
        }
    }
}
