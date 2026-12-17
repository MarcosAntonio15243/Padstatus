// Overlay do jogo: o núcleo posiciona a janela, manda os dados e a esconde depois de alguns segundos.
const stack = document.getElementById('stack');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Ícone de controle (Lucide gamepad-2, licença ISC).
const PAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>';

// Vermelho até o limite de aviso, laranja até 30%, amarelo até 60%, verde acima.
const tone = (pct, low) => (pct == null ? 'var(--sub)' : pct <= low ? 'var(--red)' : pct <= 30 ? 'var(--orange)' : pct <= 60 ? 'var(--yellow)' : 'var(--green)');

const TEXT = {
  pt: { none: 'Nenhum controle conectado', noReading: 'Sem leitura', charging: 'carregando' },
  en: { none: 'No controller connected', noReading: 'No reading', charging: 'charging' },
  es: { none: 'Ningún control conectado', noReading: 'Sin lectura', charging: 'cargando' },
};

// Tema do sistema, para quando a configuração é "system".
let sysDark = matchMedia('(prefers-color-scheme: dark)').matches;
window.__TAURI__.window.getCurrentWindow().theme().then((th) => { if (th) sysDark = th === 'dark'; }).catch(() => {});

function render({ pads, title, highlight, side, opacity, low, lang, theme }) {
  const T = TEXT[lang] || TEXT.pt;
  document.documentElement.dataset.theme = theme === 'dark' || (theme !== 'light' && sysDark) ? 'dark' : 'light';
  stack.style.setProperty('--op', opacity);
  stack.className = side === 'left' ? 'left' : '';
  // Num aviso, o motivo ("bateria fraca", "quase carregado") vem depois do nome na mensagem do núcleo.
  const reason = title ? (title.split(': ')[1] || '').split(',')[0] : '';
  stack.innerHTML = pads.map((p) => {
    const c = tone(p.pct, low);
    const pct = p.pct == null ? T.noReading : (p.approx ? '~' : '') + p.pct + '%';
    const extra = p.id === highlight && reason ? reason : p.status === 'charging' ? T.charging : '';
    return `<div class="toast"><span style="color:${c};display:flex">${PAD}</span><div class="txt"><span class="nm">${esc(p.name)}</span>`
      + `<span class="ds"><b style="color:${c}">${pct}</b>${extra ? ' · ' + esc(extra) : ''}</span></div></div>`;
  }).join('') || `<div class="toast"><span style="color:var(--sub);display:flex">${PAD}</span><div class="txt"><span class="nm">${T.none}</span></div></div>`;
  // Começa fora (pela lateral) e entra deslizando.
  void stack.offsetWidth;
  requestAnimationFrame(() => stack.classList.add('on'));
}

window.__TAURI__.event.listen('overlay', (e) => render(e.payload));
// O núcleo avisa antes de esconder a janela: sai deslizando pelo mesmo lado.
window.__TAURI__.event.listen('overlay-hide', () => { stack.classList.add('out'); stack.classList.remove('on'); });
