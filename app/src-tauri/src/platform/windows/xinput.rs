// Controles Xbox (e os compatíveis, como os 8BitDo no modo X-input) pelo XInput: até 4, nas posições 0 a 3.
use super::pads::Handle;
use crate::pads::model::display_name;
use crate::pads::state::{self, PadState};
use crate::pads::{Battery, Pad, PadEvent, PadInput};
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, Instant};
use windows_sys::Win32::Foundation::ERROR_SUCCESS;
use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows_sys::Win32::UI::Input::XboxController::*;

const SLOTS: u32 = 4;
const VENDOR_MICROSOFT: u16 = 0x045e;
/// O XInput não avisa mudanças: a entrada é consultada nesse intervalo.
const POLL: Duration = Duration::from_millis(8);
/// Sem mudança por esse tempo, devolve uma leva vazia (o laço de entrada segue vivo).
const IDLE: Duration = Duration::from_secs(1);
/// Botão Xbox: só aparece na versão não documentada XInputGetStateEx.
const GAMEPAD_GUIDE: u16 = 0x0400;
/// Número da XInputGetStateEx na xinput1_4.dll (ela não é exportada por nome).
const GET_STATE_EX_ORDINAL: usize = 100;

type GetState = unsafe extern "system" fn(u32, *mut XINPUT_STATE) -> u32;

/// XInputGetStateEx quando existe (traz o botão Xbox), senão XInputGetState.
fn get_state_fn() -> GetState {
    static F: OnceLock<GetState> = OnceLock::new();
    *F.get_or_init(|| {
        let dll: Vec<u16> = "xinput1_4.dll\0".encode_utf16().collect();
        // SAFETY: a dll é do sistema; a função no ordinal 100 tem a mesma assinatura de XInputGetState.
        unsafe {
            let module = LoadLibraryW(dll.as_ptr());
            if module.is_null() {
                return XInputGetState as GetState;
            }
            match GetProcAddress(module, GET_STATE_EX_ORDINAL as *const u8) {
                Some(f) => std::mem::transmute::<unsafe extern "system" fn() -> isize, GetState>(f),
                None => XInputGetState as GetState,
            }
        }
    })
}

fn get_state(slot: u32) -> Option<XINPUT_STATE> {
    let mut s = XINPUT_STATE {
        dwPacketNumber: 0,
        Gamepad: XINPUT_GAMEPAD {
            wButtons: 0,
            bLeftTrigger: 0,
            bRightTrigger: 0,
            sThumbLX: 0,
            sThumbLY: 0,
            sThumbRX: 0,
            sThumbRY: 0,
        },
    };
    // SAFETY: `s` é um XINPUT_STATE válido e vive durante a chamada.
    (unsafe { get_state_fn()(slot, &mut s) } == ERROR_SUCCESS).then_some(s)
}

fn battery_info(slot: u32) -> Option<XINPUT_BATTERY_INFORMATION> {
    let mut info = XINPUT_BATTERY_INFORMATION { BatteryType: 0, BatteryLevel: 0 };
    // SAFETY: `info` é válido e vive durante a chamada.
    (unsafe { XInputGetBatteryInformation(slot, BATTERY_DEVTYPE_GAMEPAD, &mut info) } == ERROR_SUCCESS).then_some(info)
}

pub fn pads() -> Vec<Pad> {
    (0..SLOTS).filter(|s| get_state(*s).is_some()).map(to_pad).collect()
}

fn to_pad(slot: u32) -> Pad {
    let wired = battery_info(slot).is_some_and(|b| b.BatteryType == BATTERY_TYPE_WIRED);
    Pad {
        id: format!("xinput:{slot}"),
        name: display_name(VENDOR_MICROSOFT, 0, "xbox", ""),
        kind: "xbox",
        bus: if wired { "usb" } else { "other" },
        mac: None,
        rumble: true,
        light: false,
        nobat: None,
        handle: Handle::XInput(slot),
    }
}

/// O XInput só informa o nível (vazio, baixo, médio, cheio), não a porcentagem nem se está carregando.
pub fn battery(slot: u32) -> Option<Battery> {
    let info = battery_info(slot)?;
    if !matches!(info.BatteryType, BATTERY_TYPE_ALKALINE | BATTERY_TYPE_NIMH) {
        return None; // no cabo ou desconhecida
    }
    let pct = match info.BatteryLevel {
        BATTERY_LEVEL_FULL => 100,
        BATTERY_LEVEL_MEDIUM => 55,
        BATTERY_LEVEL_LOW => 20,
        _ => 5,
    };
    Some(Battery { pct, status: "discharging", approx: true })
}

pub fn rumble(slot: u32, ms: u16) -> Result<(), String> {
    let set = |left: u16, right: u16| {
        let v = XINPUT_VIBRATION { wLeftMotorSpeed: left, wRightMotorSpeed: right };
        // SAFETY: `v` é válido e vive durante a chamada.
        unsafe { XInputSetState(slot, &v) }
    };
    if set(0xc000, 0xa000) != ERROR_SUCCESS {
        return Err(crate::i18n::tr("not_connected", &[]));
    }
    thread::sleep(Duration::from_millis(ms as u64));
    set(0, 0);
    Ok(())
}

fn to_state(g: &XINPUT_GAMEPAD) -> PadState {
    let b = g.wButtons;
    let map: [(u16, u32); 15] = [
        (XINPUT_GAMEPAD_A, state::SOUTH),
        (XINPUT_GAMEPAD_B, state::EAST),
        (XINPUT_GAMEPAD_X, state::WEST),
        (XINPUT_GAMEPAD_Y, state::NORTH),
        (XINPUT_GAMEPAD_LEFT_SHOULDER, state::L1),
        (XINPUT_GAMEPAD_RIGHT_SHOULDER, state::R1),
        (XINPUT_GAMEPAD_BACK, state::SELECT),
        (XINPUT_GAMEPAD_START, state::START),
        (GAMEPAD_GUIDE, state::MODE),
        (XINPUT_GAMEPAD_LEFT_THUMB, state::L3),
        (XINPUT_GAMEPAD_RIGHT_THUMB, state::R3),
        (XINPUT_GAMEPAD_DPAD_UP, state::UP),
        (XINPUT_GAMEPAD_DPAD_DOWN, state::DOWN),
        (XINPUT_GAMEPAD_DPAD_LEFT, state::LEFT),
        (XINPUT_GAMEPAD_DPAD_RIGHT, state::RIGHT),
    ];
    let axis = |v: i16| (v as f32 / 32767.0).clamp(-1.0, 1.0);
    PadState {
        buttons: map.iter().filter(|(mask, _)| b & mask != 0).fold(0, |acc, (_, bit)| acc | bit),
        // No XInput o y positivo é para cima; na interface, para baixo.
        sticks: [axis(g.sThumbLX), -axis(g.sThumbLY), axis(g.sThumbRX), -axis(g.sThumbRY)],
        triggers: [g.bLeftTrigger as f32 / 255.0, g.bRightTrigger as f32 / 255.0],
    }
}

pub struct XInputInput {
    slot: u32,
    packet: u32,
    state: PadState,
}

impl XInputInput {
    pub fn open(slot: u32) -> Result<Self, String> {
        let s = get_state(slot).ok_or_else(|| crate::i18n::tr("not_connected", &[]))?;
        Ok(Self { slot, packet: s.dwPacketNumber, state: to_state(&s.Gamepad) })
    }
}

impl PadInput for XInputInput {
    fn sticks(&self) -> [f32; 4] {
        self.state.sticks
    }

    fn read(&mut self) -> Option<Vec<PadEvent>> {
        let start = Instant::now();
        loop {
            let s = get_state(self.slot)?;
            if s.dwPacketNumber != self.packet {
                self.packet = s.dwPacketNumber;
                let next = to_state(&s.Gamepad);
                let events = next.events_since(&self.state);
                self.state = next;
                return Some(events);
            }
            if start.elapsed() >= IDLE {
                return Some(Vec::new());
            }
            thread::sleep(POLL);
        }
    }
}
