// Linux: controles pelo sysfs e pelo evdev; luz pelo systemd-logind; diagnóstico e regra udev.
mod diag;
mod pads;
mod sysfs;

pub use diag::Diag;
pub use pads::{Handle, Pads};
