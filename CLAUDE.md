# PadStatus

## Multiplataforma sempre

- Toda melhoria nasce pronta para o máximo de sistemas suportados (hoje Linux e Windows), não só para o Linux.
- O que muda entre os sistemas fica atrás de um contrato: `PadBackend`, `BluetoothBackend`, `DiagBackend` e `DesktopBackend`. Cada sistema tem a sua implementação em `platform/<sistema>/`, e `platform/unsupported.rs` cobre os sistemas que ainda não têm uma.
- A interface decide o que mostrar pelos recursos que a plataforma informa (`features` no estado), nunca pelo nome do sistema.
- Antes de concluir, os alvos precisam compilar: `cargo build` (Linux) e `cargo check --target x86_64-pc-windows-msvc` (Windows).
- Objetivo futuro: um pipeline de release (GitHub Actions) que, a cada versão publicada, gere sozinho os pacotes de todos os sistemas suportados (`.deb`, `.rpm`, AppImage, instalador `.exe`...). Mudanças de empacotamento devem manter esse caminho possível.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
<tipo>(<escopo opcional>): <resumo>

<corpo opcional: o porquê e o que muda>
```

- **Tipos:** `feat` (funcionalidade nova), `fix` (correção), `refactor` (muda o código sem mudar o comportamento), `perf`, `docs`, `test`, `build` (dependências, empacotamento, `bundle.targets`), `ci`, `style`, `chore`.
- **Escopos usados:** `pads`, `input`, `bluetooth`, `diag`, `desktop`, `platform`, `ui`, `i18n`, `tray`, `overlay`, `store`, `packaging`, `website`, `models`.
- O resumo vai em inglês, no imperativo e em minúsculas, sem ponto final e com até 72 caracteres. Por exemplo: `feat(bluetooth): add power toggle without root`.
- Mudanças incompatíveis levam `!` depois do tipo ou do escopo e um rodapé `BREAKING CHANGE: ...`.
- Faça commits pequenos, um assunto por commit, e cada um precisa compilar.
- Push só com a aprovação do usuário.
