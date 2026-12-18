# PadStatus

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
