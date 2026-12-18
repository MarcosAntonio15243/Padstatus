use serde::Serialize;

// O que muda de um sistema para outro. Cada sistema tem a sua pasta, com os mesmos tipos públicos, e cada tipo
// implementa um contrato do app (pads::PadBackend...). Um sistema novo é uma pasta nova e uma linha aqui.
#[cfg_attr(target_os = "linux", path = "linux/mod.rs")]
#[cfg_attr(windows, path = "windows/mod.rs")]
#[cfg_attr(not(any(target_os = "linux", windows)), path = "unsupported.rs")]
mod native;

pub use native::{Bluetooth, Desktop, Diag, Handle, Pads, FEATURES};

/// O que a plataforma oferece além do básico. Vai para a interface no estado (`features`): ela mostra ou
/// esconde cada parte por aqui, nunca pelo nome do sistema.
#[derive(Clone, Copy, Serialize)]
pub struct Features {
    /// Parear, conectar e desconectar pelo próprio app (sem isso, o app abre as configurações do sistema).
    pub bt_pairing: bool,
    /// Ligar e desligar o Bluetooth do PC pelo app.
    pub bt_power: bool,
    /// Botão "Permitir acesso" quando os botões do controle não podem ser lidos.
    pub access_rule: bool,
    /// Dicas que só valem para os drivers e as sessões do Linux (xpadneo, Wayland).
    pub linux_tips: bool,
}
