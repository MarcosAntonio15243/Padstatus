// Bluetooth do PC: o contrato que cada sistema implementa em platform/ para ligar o rádio e parear,
// conectar e esquecer controles. Endereços (MAC) sempre em maiúsculas, "AA:BB:CC:DD:EE:FF".
use std::collections::HashSet;
use tauri::AppHandle;

pub trait BluetoothBackend {
    /// "on", "off", "blocked" (chave ou tecla de modo avião do notebook), "none" (sem adaptador) ou
    /// "unknown" (o sistema não informa; a interface manda para as configurações do sistema).
    fn state() -> &'static str;
    /// Liga (libera o rádio e liga o adaptador) ou desliga (o que desconecta todos os aparelhos).
    fn set_power(on: bool) -> Result<(), String>;
    /// Abre a parte de Bluetooth das configurações do sistema.
    fn open_settings() -> Result<(), String>;
    /// Endereços dos aparelhos pareados.
    fn paired() -> HashSet<String>;
    /// Conecta um aparelho conhecido; cada passo demorado é contado em `say`.
    fn connect(mac: &str, say: impl Fn(String)) -> Result<(), String>;
    fn disconnect(mac: &str) -> Result<(), String>;
    /// Desfaz o pareamento (sem erro se o sistema já não conhece o aparelho).
    fn forget(mac: &str) -> Result<(), String>;
    /// Procura aparelhos em modo de pareamento, à parte, e manda a lista no evento "pair-found"
    /// ([{ mac, name, kind, pad, rssi }]) até o usuário escolher um em `pair_pick`; então pareia e conecta.
    /// Cada passo sai em "pair-status" (texto); o fim sai em "pair-done" ({ ok, message }), a menos que
    /// tenha sido cancelado.
    fn pair_new(app: AppHandle);
    fn pair_pick(mac: &str);
    fn pair_cancel();
}
