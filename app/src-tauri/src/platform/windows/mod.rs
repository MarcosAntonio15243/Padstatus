// Windows: controles Sony e Nintendo pelo HID e Xbox (e compatíveis) pelo XInput; Bluetooth pelas configurações
// do sistema; diagnóstico com a versão do Windows e os dispositivos HID.
mod bluetooth;
mod desktop;
mod diag;
mod hid;
mod live;
mod pads;
mod xinput;

pub use bluetooth::Bluetooth;
pub use desktop::Desktop;
pub use diag::Diag;
pub use pads::{Handle, Pads};

pub const FEATURES: super::Features = super::Features { bt_pairing: false, bt_power: false, access_rule: false, linux_tips: false };
