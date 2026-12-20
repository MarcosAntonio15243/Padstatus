// Controles: o que o app sabe de cada um, igual em todos os sistemas, e o contrato (PadBackend) que cada
// sistema implementa em platform/ para listar, ler e acionar os controles.
use crate::platform::{Handle, Pads};

// Os sistemas sem implementação (platform/unsupported.rs) não reconhecem controles nem geram eventos.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub(crate) mod model;
// Protocolos HID e estado completo da entrada: para os sistemas sem driver que traduza os controles.
// Compilados também nos testes, para rodarem em qualquer sistema.
#[cfg(any(windows, test))]
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) mod hid;
#[cfg(any(windows, test))]
pub(crate) mod state;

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

#[derive(Clone, Copy, Debug)]
pub struct Battery {
    pub pct: u8,
    pub status: &'static str,
    /// true quando o driver só informa o nível (Full/High/Low...), sem porcentagem.
    pub approx: bool,
}

/// Um acontecimento na entrada de um controle, já com os nomes e as escalas da interface.
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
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
