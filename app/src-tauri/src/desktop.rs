// Integração com a área de trabalho: o contrato que cada sistema implementa em platform/ para o que muda
// fora dos controles (backend das janelas, atalho global, ícones).
use tauri::AppHandle;

pub trait DesktopBackend {
    /// Antes da interface iniciar: ajustes de ambiente que o sistema exige.
    fn prepare();
    /// De onde vem o atalho de teclado no começo: "keyboard" (atalho global do Tauri) ou "system"
    /// (o usuário liga um atalho do sistema a `padstatus --overlay`).
    fn shortcut_mode() -> &'static str;
    /// Registra o atalho por um serviço do sistema, quando o atalho global não vale para todas as janelas.
    /// Pode esperar o usuário confirmar. true se registrou: aí o modo passa a "portal".
    fn system_shortcut(app: AppHandle, shortcut: String, description: String) -> bool;
    /// Ajustes das janelas já criadas (ícone...).
    fn setup_windows(app: &AppHandle);
    /// Idioma do usuário no formato "pt_BR", "fr_FR"; vazio quando o sistema não informa.
    fn locale() -> String;
}
