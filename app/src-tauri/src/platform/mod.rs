// O que muda de um sistema para outro. Cada sistema tem a sua pasta, com os mesmos tipos públicos, e cada tipo
// implementa um contrato do app (pads::PadBackend...). Um sistema novo é uma pasta nova e uma linha aqui.
#[cfg_attr(target_os = "linux", path = "linux/mod.rs")]
#[cfg_attr(not(target_os = "linux"), path = "unsupported.rs")]
mod native;

pub use native::{Bluetooth, Desktop, Diag, Handle, Pads};
