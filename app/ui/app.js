// Telas do PadStatus ligadas ao núcleo em Rust (eventos "state", "pad-button", "pad-trigger", "pair-status").
const T = window.__TAURI__;
const invoke = T ? T.core.invoke : async () => { throw 'Fora do app'; };
const appWin = T ? T.window.getCurrentWindow() : null;
function winMin() { if (appWin) appWin.minimize(); }
function winMax() { if (appWin) appWin.toggleMaximize(); }
function winClose() { if (appWin) appWin.close(); }
// Tela cheia (F11): isFullscreen já vem no core:default; set-fullscreen está nas permissões da janela.
function winFull() { if (appWin) appWin.isFullscreen().then((f) => appWin.setFullscreen(!f)); }
window.addEventListener('keydown', (e) => { if (e.key === 'F11') { e.preventDefault(); winFull(); } });

const VIEWS = ['controles', 'detalhes', 'atalhos', 'alertas', 'drift'];
// x de cada aba, a partir da borda da lista lateral (as abas ficam à direita dela).
const TABS = [['detalhes', 'tabDetails', 760], ['atalhos', 'tabShortcuts', 946], ['alertas', 'tabAlerts', 1132], ['drift', 'tabDrift', 1318]];
const PAD_DEFAULTS = { overlay: true, warn_low: true, warn_full: true, blink: false, vibrate: false };
const LOWS = [5, 10, 15, 20, 25, 30];
const HIGHS = [80, 85, 90, 95, 100];
const NOTIFY = { both: 'notifyBoth', notification: 'notifyOnly', overlay: 'overlayOnly' };
const THEMES = { system: 'themeSystem', light: 'themeLight', dark: 'themeDark' };
const LANGS = { auto: () => t('langAuto'), pt: () => 'Português (Brasil)', en: () => 'English', es: () => 'Español' };

let S = { features: { bt_pairing: true, bt_power: true, access_rule: true, linux_tips: true }, lang: 'pt', shortcut_mode: 'keyboard', autostart: true, bluetooth: 'on', controllers: [], history: [], settings: { lang: 'auto', theme: 'system', start_hidden: true, tray_percent: false, overlay_corner: 'top-right', overlay_opacity: 0.85, low: 10, high: 90, overlay_secs: 5, notify_mode: 'both', shortcut: 'Ctrl+Shift+B', combo: ['mode', 'start'], pads: {} }, samples: {} };
let currentId = null;
// Configurações abertas na tela Controles: a lista lateral fica e os cartões ocupam o lugar do controle.
let settingsOpen = false;
// Início (boas-vindas): aberto à mão pela lista, ou sozinho quando o app abre sem controle conectado
// (homeAuto). Aberto sozinho, dá lugar ao primeiro controle que conectar.
let homeOpen = false, homeAuto = false, booted = false;
// Ajuda (problemas comuns e diagnóstico), também aberta pela lista lateral.
let helpOpen = false;
// Controles: a grade com todos os controles (listOpen).
let listOpen = false;
let current = null;
let view = 'controles';
const pads = {};

// ---------- formatação ----------
const nowS = () => Math.floor(Date.now() / 1000);
function ago(ts) {
  const d = nowS() - ts;
  if (d < 60) return t('now');
  if (d < 3600) return t('agoMin', Math.floor(d / 60));
  if (d < 86400) return t('agoH', Math.floor(d / 3600));
  const days = Math.floor(d / 86400);
  if (days < 14) return days === 1 ? t('agoDay') : t('agoDays', days);
  if (days < 60) return t('agoWeeks', Math.floor(days / 7));
  const m = Math.floor(days / 30);
  return m === 1 ? t('agoMonth') : t('agoMonths', m);
}
function dur(since) {
  const d = nowS() - since;
  if (d < 60) return t('now');
  const h = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60);
  return h ? t('durHM', h, m) : t('durM', m);
}
function pctText(c) {
  if (c.pct == null) return '—';
  return (c.approx ? '~' : '') + c.pct + '%';
}
function battText(c) {
  if (c.pct == null) return t('noBattery');
  const p = (c.approx ? t('about') : '') + c.pct + '%';
  const st = c.status === 'charging' ? t('charging')
    : c.status === 'full' ? t('charged')
    : c.pct <= S.settings.low ? t('batteryLow') : t('discharging');
  return cap(`${p}, ${st}`);
}
const WARN = '<span class="warn"><svg width="24" height="22" viewBox="0 0 24 22"><path d="M12 2L22.5 20.5h-21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 8.5v6" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="17.3" r="1.2" fill="currentColor"/></svg><span class="tip"></span></span>';
// O que a plataforma oferece (vem do núcleo em "features"); a interface esconde o resto.
const has = (feature) => !!(S.features && S.features[feature]);
const busText = (b) => (b === 'usb' ? t('usb') : b === 'bluetooth' ? 'Bluetooth' : t('connected'));

// Item exibido: conectado (com dados ao vivo) ou do histórico.
function items() {
  const live = S.controllers.map((c) => ({
    ...c, name: padName(c.name), connected: true, lvl: c.pct == null ? 0 : Math.round(c.pct / 10),
    batt: battText(c), conn: busText(c.bus), connLong: `${busText(c.bus)}, ${dur(c.since)}`,
  }));
  const ids = new Set(live.map((c) => c.id));
  const hist = S.history.filter((h) => !ids.has(h.id)).slice(0, 10).map((h) => ({
    ...h, name: padName(h.name), connected: false, lvl: h.last_pct == null ? 0 : Math.round(h.last_pct / 10),
    ago: ago(h.last_seen), batt: h.last_pct == null ? t('noBattery') : cap(t('lastCharge', h.last_pct)),
    conn: t('disconnected'), connLong: t('seen', ago(h.last_seen)),
  }));
  return { live, hist };
}

// ---------- layout fixo 2000 × 1402 ----------
// O quadro escala pelo lado que couber e se estica para ocupar a janela toda (tela cheia, maximizada).
function fit() {
  const w = window.innerWidth, h = window.innerHeight;
  const s = Math.min(w / 2000, h / 1402, 1);
  const stage = document.getElementById('stage');
  stage.style.transform = `scale(${s})`;
  stage.style.width = w / s + 'px';
  stage.style.height = h / s + 'px';
  document.body.style.height = h + 'px';
  if (current) placeNoModel(!!MODELS[current.kind]);
  if (!document.getElementById('setup').hidden) placeDots();
  Object.values(pads).forEach((p) => { p.dirty = true; });
}
window.addEventListener('resize', fit);

// ---------- animações ----------
// Curvas no espírito do Fluent (Windows 10): entrada rápida que desacelera no fim, saída curta que acelera.
const EASE_IN = 'cubic-bezier(0.1, 0.9, 0.2, 1)', EASE_OUT = 'cubic-bezier(0.7, 0, 1, 0.5)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function anim(el, frames, opts) { return calm.matches || !el ? null : el.animate(frames, opts); }
// O que fica parado na troca de aba: barra de título, nome e as próprias abas.
const CHROME = '.chrome-back,.drag,.chrome-ctl,[data-tabs],.h-semi,.crumb';
const contentOf = (win) => [...win.children].filter((el) => !el.matches(CHROME))
  .sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);

// Barra azul das abas: um só traço que desliza de uma aba para a outra.
function tabGeom(box, v) {
  const t = box.querySelector(`.tab[data-id="${v}"]`);
  return t && { left: t.offsetLeft, width: t.offsetWidth, top: t.offsetTop };
}
function moveInd(box, v, start) {
  const ind = box.querySelector('.tab-ind'), g = tabGeom(box, v);
  if (!ind || !g) return;
  if (start) {
    ind.style.transition = 'none';
    Object.assign(ind.style, { left: start.left + 'px', width: start.width + 'px', top: g.top + 'px' });
    void ind.offsetWidth;
    ind.style.transition = '';
  }
  Object.assign(ind.style, { left: g.left + 'px', width: g.width + 'px', top: g.top + 'px' });
}
function renderTabs(v) {
  document.querySelectorAll('[data-tabs]').forEach((el) => {
    el.innerHTML = TABS.map(([id, label, x]) => `<div class="tab ${id === v ? 'on' : ''}" data-id="${id}" data-on="go|${id}">${t(label)}</div>`).join('') + '<div class="tab-ind"></div>';
  });
}

// Troca de tela. Entre abas, o conteúdo sai para um lado e entra pelo outro, em cascata;
// entre a lista e as abas, a tela nova se aproxima (ou se afasta, ao voltar).
let shown = 'controles', going = null;
function go(v) {
  if (!VIEWS.includes(v)) v = 'controles';
  if (v === 'alertas') markStep('alerts');
  if (v === 'atalhos') markStep('shortcut');
  closeMenu();
  view = v;
  clearTimeout(going);
  const A = document.getElementById('v-' + shown), B = document.getElementById('v-' + v);
  const ti = (id) => TABS.findIndex((t) => t[0] === id);
  const lateral = ti(shown) >= 0 && ti(v) >= 0, dir = Math.sign(ti(v) - ti(shown)), back = v === 'controles';
  const swap = () => {
    // Onde a barra das abas estava no meio do caminho, para continuar dali na tela nova.
    const indA = A.querySelector('.tab-ind');
    const cs = indA && getComputedStyle(indA);
    const start = lateral && cs ? { left: parseFloat(cs.left), width: parseFloat(cs.width) } : null;
    A.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    shown = v;
    VIEWS.forEach((id) => document.getElementById('v-' + id).classList.toggle('on', id === v));
    renderTabs(v);
    const box = B.querySelector('[data-tabs]');
    if (box) {
      const g = tabGeom(box, v);
      moveInd(box, v, start || (g && !calm.matches ? { left: g.left + g.width / 2, width: 0 } : null));
    }
    Object.values(pads).forEach((p) => { p.dirty = true; });
    if (A === B) return;
    if (lateral) {
      contentOf(B).forEach((el, i) => anim(el, [{ opacity: 0, translate: `${dir * 70}px 0` }, { opacity: 1, translate: '0 0' }],
        { duration: 240, delay: Math.min(i * 12, 90), easing: EASE_IN, fill: 'backwards' }));
    } else {
      anim(B, [{ opacity: 0, scale: back ? 1.04 : 0.95 }, { opacity: 1, scale: 1 }], { duration: 200, easing: EASE_IN });
    }
    enterExtras(v);
  };
  if (A === B || calm.matches || !A.classList.contains('on')) { swap(); return; }
  const boxA = A.querySelector('[data-tabs]');
  if (boxA && lateral) moveInd(boxA, v);
  if (lateral) {
    contentOf(A).forEach((el) => anim(el, [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `${-dir * 30}px 0` }],
      { duration: 80, easing: EASE_OUT, fill: 'forwards' }));
  } else {
    anim(A, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: back ? 0.97 : 1.03 }], { duration: 80, easing: EASE_OUT, fill: 'forwards' });
  }
  going = setTimeout(swap, 80);
}
// Detalhes de cada tela ao entrar: caixas do mapa surgindo uma a uma, gráfico se desenhando.
function enterExtras(v) {
  if (v === 'drift') { driftClear(); driftFetch(); }
  if (v === 'atalhos') {
    document.querySelectorAll('#map-boxes .mapbox').forEach((el, i) => anim(el, [{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1 }],
      { duration: 200, delay: 60 + i * 12, easing: EASE_IN, fill: 'backwards' }));
  }
  if (v === 'alertas') {
    const line = document.querySelector('#chart path[stroke-width="3"]');
    if (line) {
      const len = line.getTotalLength();
      anim(line, [{ strokeDasharray: len, strokeDashoffset: len }, { strokeDasharray: len, strokeDashoffset: 0 }],
        { duration: 450, delay: 80, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'backwards' });
    }
  }
}

// ---------- lista lateral ----------
function batt(lvl, low) {
  return `<svg width="36" height="20" viewBox="0 0 36 20"><rect x="1" y="2" width="30" height="16" rx="3" fill="none" stroke="#000" stroke-width="1.6"/><path d="M33 7v6" stroke="#000" stroke-width="2.2"/><rect x="4" y="5" width="${Math.max(1, 24 * lvl / 10)}" height="10" fill="${low ? '#c42b1c' : '#000'}"/></svg>`;
}
const CLOCK = '<svg width="36" height="24" viewBox="0 0 36 24"><circle cx="16" cy="12" r="10" fill="none" stroke="#5d5d5d" stroke-width="1.6"/><path d="M16 6.5V12l3.8 2.6" fill="none" stroke="#5d5d5d" stroke-width="1.6" stroke-linecap="round"/></svg>';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function sideList() {
  const { live } = items();
  document.getElementById('nv-count').textContent = live.length || '';
  const padOpen = !settingsOpen && !homeOpen && !helpOpen;
  // A tela antiga do controle (barra de botões) não é mais usada: na área dos controles, sem aba aberta, fica a grade.
  if (padOpen && view === 'controles') listOpen = true;
  document.getElementById('row-list').classList.toggle('sel', padOpen);
  document.getElementById('row-config').classList.toggle('sel', settingsOpen);
  document.getElementById('row-home').classList.toggle('sel', homeOpen);
  document.getElementById('row-help').classList.toggle('sel', helpOpen);
  const v = document.getElementById('v-controles');
  v.classList.toggle('cfg-mode', settingsOpen);
  v.classList.toggle('home-mode', homeOpen);
  v.classList.toggle('help-mode', helpOpen);
  v.classList.toggle('list-mode', listOpen && padOpen);
  if (listOpen && padOpen) renderGrid();
}

// ---------- Controles: grade de cartões ----------
// Cartões: uma imagem parada por modelo, feita uma vez (e cedo, junto com o carregamento) num desenho 3D fora da
// tela. Trocar de tela não perde nada e abrir a grade não desenha 3D nenhum: no WebKitGTK cada desenho custa uma
// cópia da placa de vídeo, e o primeiro de cada modelo ainda compila os shaders e sobe as texturas (≈1,4 s no DS4).
const SNAP = {}, snapJobs = {};
const BOLT = '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>';
function ensureSnap(kind) {
  if (!MODELS[kind] || SNAP[kind] || snapJobs[kind]) return snapJobs[kind];
  const canvas = document.createElement('canvas');
  canvas.dataset.view = 'tilt'; canvas.dataset.dist = '1.45';
  const pad = new Pad3D(canvas);
  snapJobs[kind] = pad.load(kind).then(() => {
    pad.setHideLabels(true);
    SNAP[kind] = pad.snapshot(800, 460);
    document.querySelectorAll(`.pc-pic[data-kind="${kind}"] img, .hpad .pic[data-kind="${kind}"] img`).forEach((img) => { img.src = SNAP[kind]; });
  }).catch(() => {}).finally(() => {
    document.querySelectorAll(`.pc-pic[data-kind="${kind}"]`).forEach((b) => b.classList.remove('loading'));
  });
  return snapJobs[kind];
}
function renderGrid() {
  const { live, hist } = items(), all = [...live, ...hist];
  document.getElementById('list-sub').textContent = t('listSub', live.length, hist.length);
  const grid = document.getElementById('pad-grid');
  grid.innerHTML = all.length ? all.map((it) => {
    const low = it.pct != null && it.pct <= S.settings.low;
    const batt = it.connected && it.pct != null
      ? `<div class="bar"><i class="${low ? 'low' : ''}" style="width:${it.pct}%"></i></div><b>${pctText(it)}</b>`
      : `<small>${esc(it.connected ? t('noBattery') : it.batt)}</small>`;
    const state = it.connected && it.status === 'charging' ? `<span class="pc-state">${BOLT}${esc(cap(t('charging')))}</span>`
      : it.connected && it.status === 'full' ? `<span class="pc-state full">${BOLT}${esc(cap(t('charged')))}</span>` : '';
    const act = !has('bt_pairing') ? ''
      : it.connected ? `<div class="pbtn" data-on="cardConn|${esc(it.id)}">${t('disconnect')}</div>`
      : it.mac ? `<div class="pbtn primary" data-on="cardConn|${esc(it.id)}">${t('connect')}</div>` : '';
    return `<div class="pcard ${it.connected ? '' : 'off'}" data-on="select|${esc(it.id)}">
      <div class="pc-pic" data-pic="${esc(it.id)}"><span class="pc-chip">${t(it.connected ? 'connected' : 'disconnected')}</span></div>
      <div class="pc-name"><b>${esc(it.name)}</b><small>${esc(it.connected ? it.conn : t('seen', it.ago))}</small></div>
      <div class="pc-batt">${batt}</div>
      <div class="pc-foot">${state}<span class="sp"></span>${act}</div></div>`;
  }).join('') : `<div class="list-empty">${t('noneConnected')}</div>`;
  for (const it of all) {
    const box = grid.querySelector(`[data-pic="${CSS.escape(it.id)}"]`);
    if (!MODELS[it.kind]) { box.insertAdjacentHTML('beforeend', '<span class="ico"><svg viewBox="0 0 24 24"><use href="#ic-gamepad"/></svg></span>'); continue; }
    box.dataset.kind = it.kind;
    box.classList.toggle('loading', !SNAP[it.kind]);
    box.insertAdjacentHTML('beforeend', `<img alt="" ${SNAP[it.kind] ? `src="${SNAP[it.kind]}"` : ''}>`);
    ensureSnap(it.kind);
  }
}
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
function openList() {
  listOpen = true; settingsOpen = false; homeOpen = false; homeAuto = false; helpOpen = false;
  closeMenu();
  go('controles');
  sideList();
  anim(document.getElementById('list-pane'), [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: EASE_IN });
}
// Conectar/desconectar direto do cartão, sem abrir o controle.
function cardConn(id) {
  const { live, hist } = items(), it = [...live, ...hist].find((c) => c.id === id);
  if (it) connToggle(it);
}

// ---------- controle selecionado ----------
function resolveCurrent() {
  const { live, hist } = items();
  current = live.find((c) => c.id === currentId) || hist.find((c) => c.id === currentId) || live[0] || hist[0]
    || { id: null, name: t('noPad'), kind: 'ds5', connected: false, batt: t('connectHint'), conn: t('disconnected'), connLong: t('connectHint'), lvl: 0 };
  currentId = current.id;
}

const SHORT = (kind) => {
  // Switch e Joy-Con (hid-nintendo): os botões seguem a posição, então o de baixo é o B e o da direita é o A.
  if (kind === 'switch' || kind.startsWith('joycon')) return {
    mode: 'Home', start: '+', select: '−', south: 'B', east: 'A', west: 'Y', north: 'X',
    l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', l3: 'LS', r3: 'RS', up: '▲', down: '▼', left: '◀', right: '▶',
  };
  // Controle não reconhecido: nomes genéricos, sem a marca de ninguém.
  if (kind === 'generic' || !MODELS[kind]) return {
    mode: 'Home', start: 'Start', select: 'Select', south: 'A', east: 'B', west: 'X', north: 'Y',
    l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3', up: '▲', down: '▼', left: '◀', right: '▶',
  };
  const x = kind === 'xbox';
  return {
    mode: x ? 'Xbox' : 'PS', start: x ? 'Menu' : 'Options', select: x ? 'View' : kind === 'ds5' ? 'Create' : 'Share',
    south: x ? 'A' : '✕', east: x ? 'B' : '○', west: x ? 'X' : '□', north: x ? 'Y' : '△',
    l1: x ? 'LB' : 'L1', r1: x ? 'RB' : 'R1', l2: x ? 'LT' : 'L2', r2: x ? 'RT' : 'R2', l3: x ? 'LS' : 'L3', r3: x ? 'RS' : 'R3',
    up: '▲', down: '▼', left: '◀', right: '▶',
  };
};

// Rótulos dos gatilhos de qualquer controle, com ou sem modelo 3D.
const labelOf = (kind) => (MODELS[kind] || { label: kind.startsWith('joycon') ? { l2: 'ZL', r2: 'ZR' } : { l2: 'L2', r2: 'R2' } }).label;
function bind() {
  const M = { label: labelOf(current.kind) };
  const vals = {
    name: current.name, conn: current.conn, connLong: current.connLong, battShort: current.batt,
    l2name: M.label.l2, r2name: M.label.r2,
  };
  document.querySelectorAll('[data-bind]').forEach((el) => { el.textContent = vals[el.dataset.bind] ?? ''; });
  // Breadcrumb das abas: Controles › nome do controle (a aba em si as próprias abas já mostram).
  document.querySelectorAll('[data-crumb]').forEach((el) => {
    el.innerHTML = `<span class="cl" data-on="openList">${esc(t('controllers'))}</span><span class="sep">›</span>`
      + `<span class="cur nm">${esc(current.name)}</span>`;
  });
  // Clone genérico: ícone de aviso ao lado da carga, com a explicação no hover.
  if (current.connected && current.suspect) {
    document.querySelectorAll('[data-bind="battShort"]').forEach((el) => {
      el.insertAdjacentHTML('beforeend', WARN);
      el.querySelector('.tip').textContent = t('notGenuine');
    });
  }
  // Sem bateria: o motivo, quando o núcleo sabe (driver do Xbox por Bluetooth, 8BitDo em D-input).
  if (current.connected && current.pct == null) {
    const why = { xpadneo: 'nobatXpadneo', '8bitdo': 'nobat8bitdo' }[current.nobat] || 'nobatGeneric';
    document.querySelectorAll('[data-bind="battShort"]').forEach((el) => {
      el.insertAdjacentHTML('beforeend', WARN);
      el.querySelector('.tip').textContent = t(why);
    });
  }

  // Ações conforme o tipo de conexão.
  // Conectado: só desconecta se for Bluetooth. Histórico: reconecta se já foi pareado por Bluetooth.
  const canConn = has('bt_pairing') && !!current.mac && (current.connected ? current.bus === 'bluetooth' : !!current.bluetooth);
  const connLabel = current.connected ? t('disconnect') : t('connect');
  document.getElementById('tb-conn').title = connLabel;
  document.getElementById('tb-conn').classList.toggle('connect', !current.connected);
  document.getElementById('tb-conn').classList.toggle('off', !canConn);
  document.getElementById('det-conn').classList.toggle('off', !canConn);
  document.getElementById('det-conn-tx').textContent = connLabel;
  document.getElementById('tb-vib').classList.toggle('off', !(current.connected && current.rumble));
  document.getElementById('tb-forget').classList.toggle('off', !current.id);
  document.getElementById('det-vib').classList.toggle('off', !(current.connected && current.rumble));
  document.getElementById('det-forget').classList.toggle('off', !current.id);
  document.getElementById('det-batt').classList.toggle('charging', current.connected && current.status === 'charging');
  document.getElementById('tb-cfg').classList.toggle('off', !current.id);

  const ps = Object.assign({}, PAD_DEFAULTS, S.settings.pads[current.id] || {});
  document.querySelectorAll('[data-ck]').forEach((el) => {
    el.classList.toggle('on', !!ps[el.dataset.ck]);
    el.onclick = () => current.id && invoke('set_pad_setting', { id: current.id, key: el.dataset.ck, value: !ps[el.dataset.ck] }).catch(toast);
  });

  const hint = document.querySelector('#v-detalhes .hint');
  hint.textContent = current.connected && current.input_ok === false ? t('hintNoAccess')
    : MODELS[current.kind] && current.kind !== 'generic' ? t('hintPress') : t('hintGeneric');
  document.getElementById('allow-access').hidden = !(has('access_rule') && current.connected && current.input_ok === false);
  if (!current.connected) { document.getElementById('l2v').textContent = '0%'; document.getElementById('r2v').textContent = '0%'; }
  bindAlerts();
  bindConfig();
  bindHome();
  driftBind();
  renderKeys();
  renderCombo();
}

// Com a janela escondida (atrás da tela de carregamento, ou na bandeja) a animação de entrada correria sem
// ninguém ver e o controle surgiria parado: ela espera o núcleo avisar que a janela apareceu (window-shown).
let windowShown = !T, introPending = false;
function playIntro() {
  if (windowShown) { Object.values(pads).forEach((p) => p.intro()); return; }
  introPending = true;
  Object.values(pads).forEach((p) => { if (p.view !== 'zoom') p.canvas.style.opacity = 0; });
}
if (T) T.event.listen('window-shown', () => {
  windowShown = true;
  if (introPending) { introPending = false; requestAnimationFrame(() => Object.values(pads).forEach((p) => p.intro())); }
});
// O primeiro desenho de um modelo compila os shaders e sobe as texturas para a placa (≈1,4 s no DS4).
// Feito com a janela ainda escondida, atrás da tela de carregamento, o controle aparece na hora.
function warmUp() {
  Object.values(pads).forEach((p) => { if (p.root) { p.dirty = true; p.tick(); } });
}
let loadedKind = null;
const seenPads = new Set();
function openSettings() {
  if (settingsOpen) return;
  settingsOpen = true; homeOpen = false; homeAuto = false; helpOpen = false; listOpen = false;
  closeCredits();
  closeMenu();
  go('controles');
  sideList(); bindConfig();
  anim(document.getElementById('cfg-pane'), [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: EASE_IN });
}
// Créditos: subpágina das Configurações.
function openCredits() {
  document.getElementById('cfg-pane').classList.add('credits');
  document.getElementById('cfg-pane').scrollTop = 0;
  anim(document.querySelector('.cred-col'), [{ opacity: 0, translate: '24px 0' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: EASE_IN });
}
// Licenças completas (licenses.txt, gerado por tools/licenses.sh), carregadas só quando abertas.
async function toggleLicenses() {
  const box = document.getElementById('lic-text');
  box.hidden = !box.hidden;
  document.getElementById('lic-toggle').textContent = t(box.hidden ? 'credAllRow' : 'credAllHide');
  if (!box.hidden && !box.textContent) box.textContent = await fetch('licenses.txt').then((r) => r.text()).catch(() => '');
}
function closeCredits() { document.getElementById('cfg-pane').classList.remove('credits'); }
function openHome(auto = false) {
  if (homeOpen) return;
  homeOpen = true; homeAuto = auto; settingsOpen = false; helpOpen = false; listOpen = false;
  closeMenu();
  go('controles');
  sideList(); bindHome();
  anim(document.getElementById('home-pane'), [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: EASE_IN });
}
function openHelp() {
  if (helpOpen) return;
  helpOpen = true; settingsOpen = false; homeOpen = false; homeAuto = false; listOpen = false;
  closeMenu();
  go('controles');
  sideList();
  anim(document.getElementById('help-pane'), [{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }], { duration: 200, easing: EASE_IN });
}
// Diagnóstico (diag.rs): lido na hora, para refletir os controles conectados agora.
const diagnostic = () => (T ? invoke('get_diagnostic') : Promise.resolve('PadStatus diagnostic\napp: (navegador)\n\nno controller-like input devices found'));
function copyDiagnostic() {
  diagnostic().then((txt) => navigator.clipboard.writeText(txt)).then(() => toast(t('diagCopied'))).catch(toast);
}
// Abre a issue no GitHub já com o diagnóstico; o texto completo também vai para a área de transferência,
// caso o endereço tenha sido cortado.
function reportIssue() {
  diagnostic().then((txt) => navigator.clipboard.writeText(txt)).catch(() => {})
    .then(() => (T ? invoke('report_issue') : Promise.reject(t('reportBrowser'))))
    .then(() => toast(t('reportOpened'))).catch(toast);
}
// Sem acesso aos botões (AppImage, ou regra apagada): instala a regra udev pedindo a senha do administrador.
function allowAccess() {
  (T ? invoke('install_access_rule') : Promise.reject(t('reportBrowser'))).then(() => toast(t('accessDone'))).catch(toast);
}
function toggleDiagnostic() {
  const pre = document.getElementById('diag-text'), btn = document.getElementById('diag-show');
  if (!pre.hidden) { pre.hidden = true; btn.textContent = t('diagShow'); return; }
  diagnostic().then((txt) => { pre.textContent = txt; pre.hidden = false; btn.textContent = t('diagHide'); }).catch(toast);
}
// ---------- Início ----------
// Sempre o palco, com o logo do PadStatus em 3D balançando devagar. Com controle, abaixo dele, o painel com os
// conectados e os primeiros passos, que se marcam sozinhos (guardados neste computador) e somem quando acabam.
let homePad = null;
const STEPS_KEY = 'padstatus.steps';
function stepsDone() { try { return JSON.parse(localStorage.getItem(STEPS_KEY)) || {}; } catch (e) { return {}; } }
function markStep(k) {
  const d = stepsDone();
  if (d[k]) return;
  d[k] = true;
  try { localStorage.setItem(STEPS_KEY, JSON.stringify(d)); } catch (e) {}
}
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>';
function ringSvg(pct, low) {
  const r = 34, c = 2 * Math.PI * r, p = pct == null ? 0 : pct;
  return `<svg class="hring" viewBox="0 0 84 84"><circle class="bg" cx="42" cy="42" r="${r}" fill="none" stroke-width="9"/>`
    + `<circle class="fg ${low ? 'low' : ''}" cx="42" cy="42" r="${r}" fill="none" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * p / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/>`
    + `<text x="42" y="48" text-anchor="middle" font-size="18">${pct == null ? '—' : pct + '%'}</text></svg>`;
}
function bindHome() {
  const { live } = items();
  if (!homePad) homePad = new Logo3D(document.getElementById('cv-home'));
  document.getElementById('home-b').hidden = !live.length;
  if (!live.length) return;
  // A dica só aparece enquanto a opção ainda está desligada.
  document.querySelectorAll('.hb-tip, .hb-tip-t').forEach((el) => { el.hidden = !!S.settings.start_hidden; });
  const pads = document.getElementById('home-pads');
  pads.innerHTML = live.map((c) => {
    const low = c.pct != null && c.pct <= S.settings.low;
    const st = c.status === 'charging' ? `<span class="pc-state">${BOLT}${esc(cap(t('charging')))}</span>` : '';
    return `<div class="hpad" data-on="select|${esc(c.id)}"><div class="pic" data-kind="${esc(c.kind)}"><img alt="" ${SNAP[c.kind] ? `src="${SNAP[c.kind]}"` : ''}></div>`
      + `<div class="tx"><b>${esc(c.name)}</b><small>${esc(c.connLong)}</small>${st}</div>${ringSvg(c.pct, low)}</div>`;
  }).join('');
  live.forEach((c) => ensureSnap(c.kind));
  // Primeiros passos: o que o app já sabe (há controle) e o que a pessoa já abriu.
  const d = stepsDone(), s = S.settings, sh = SHORT(live[0].kind);
  const steps = [
    { done: true, t: 'stepConnectT', x: t('stepConnect', live[0].name) },
    { done: !!d.alerts, t: 'stepAlertsT', x: t('warnAtBoth', s.low, s.high), go: 'alertas', b: 'stepAlertsB' },
    { done: !!d.shortcut, t: 'stepShortcutT', x: t('stepShortcut', s.combo.map((k) => sh[k] || k).join(' + '), s.shortcut.split('+').join(' + ')), go: 'atalhos', b: 'stepShortcutB' },
    { done: !!d.drift, t: 'stepDriftT', x: t('stepDrift'), go: 'drift', b: 'stepDriftB' },
  ];
  const n = steps.filter((x) => x.done).length;
  document.getElementById('home-steps').innerHTML = n === steps.length ? ''
    : `<div class="cfg-sec hs-head">${t('firstSteps')}<span>${t('stepsCount', n, steps.length)}</span></div>`
    + `<div class="hs-card"><div class="hs-bar"><i style="width:${n / steps.length * 100}%"></i></div>`
    + steps.map((x) => `<div class="hs-row ${x.done ? 'done' : ''}"><div class="hs-chk">${CHECK}</div><div class="hs-tx"><b>${t(x.t)}</b><small>${esc(x.x)}</small></div>`
      + (x.done || !x.go ? '' : `<div class="pbtn" data-on="homeGo|${x.go}">${t(x.b)}</div>`) + '</div>').join('')
    + `<div class="hs-note">${t('stepsNote')}</div></div>`;
}
// Atalho dos primeiros passos: abre o primeiro controle conectado direto na aba.
async function homeGo(tab) {
  const { live } = items();
  if (!live.length) return;
  await select(live[0].id);
  go(tab);
}
async function select(id) {
  const wasSettings = settingsOpen || homeOpen || helpOpen || listOpen;
  settingsOpen = false; homeOpen = false; homeAuto = false; helpOpen = false; listOpen = false;
  closeMenu();
  const changed = id !== currentId || wasSettings;
  currentId = id;
  if (changed) { driftReset(); driftFetch(); }
  if (view === 'controles') go('detalhes');
  await refresh();
  // Nome e conexão do controle novo entram subindo de leve.
  if (changed) document.querySelectorAll(`#v-${view} [data-bind]`).forEach((el, i) =>
    anim(el, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 200, delay: i * 20, easing: EASE_IN, fill: 'backwards' }));
}

async function refresh() {
  resolveCurrent();
  sideList();
  bind();
  // O DS4 texturizado demora: começa a baixar assim que aparece na lista, antes de ser aberto.
  const { live, hist } = items();
  for (const it of [...live, ...hist]) if (MODELS[it.kind] && MODELS[it.kind].glb) glbParts(it.kind);
  for (const it of [...live, ...hist]) ensureSnap(it.kind);
  // Sem modelo 3D (controle não reconhecido): ícone genérico no lugar dos desenhos.
  const has3d = !!MODELS[current.kind];
  document.querySelectorAll('canvas.pad3d').forEach((c) => { c.style.visibility = has3d ? '' : 'hidden'; });
  placeNoModel(has3d);
  if (has3d && loadedKind !== current.kind) {
    loadedKind = current.kind;
    await Promise.all(Object.values(pads).map((p) => p.load(current.kind)));
  }
  // Na primeira vez que cada controle aparece (desde que o app abriu), ele entra com animação.
  if (current.id && !seenPads.has(current.id) && Object.values(pads).every((p) => p.shown === current.kind)) {
    seenPads.add(current.id);
    playIntro();
  }
  // Crédito exigido pela licença do modelo 3D (CC BY), quando houver.
  document.getElementById('credit').textContent = has3d && MODELS[current.kind].credit ? t('credit_' + current.kind) : '';
  drawMain(); drawMap(); drawChart();
}

// ---------- linhas da tela Controles ----------
// Nome curto de cada botão no mapeamento (o resto usa o próprio nome do grupo).
const LABEL = {
  'Direcional para cima': 'Cima', 'Direcional para baixo': 'Baixo', 'Direcional para a esquerda': 'Esquerda', 'Direcional para a direita': 'Direita',
  'Botão PS': 'PS', 'Botão Xbox': 'Xbox', 'Analógico esquerdo': 'LS', 'Analógico direito': 'RS',
};
let labelsKind = null;
function mainLabels(p) {
  const box = document.getElementById('main-labels');
  if (labelsKind !== current.kind) {
    labelsKind = current.kind;
    const A = MODELS[current.kind].anchors;
    box.innerHTML = Object.keys(MODELS[current.kind].groups)
      .filter((g) => { const part = p.anchorOf(g); return part && part !== A.l2 && part !== A.r2; })
      .map((g) => `<div class="callout" data-grp="${g}">${gname(LABEL[g] || g)}</div>`).join('');
  }
  const A = MODELS[current.kind].anchors;
  return [
    ...[...box.children].map((el) => ({ el, part: p.anchorOf(el.dataset.grp) })),
    { el: document.getElementById('co-l2'), part: A.l2 },
    { el: document.getElementById('co-r2'), part: A.r2 },
  ].map((it) => { if (!it.part) it.el.style.visibility = 'hidden'; return it; });
}

// Máscara do controle já desenhado (pixels não transparentes do canvas), em células de 4 px do quadro.
function silhouette(p) {
  const cv = p.canvas, W = cv.width, H = cv.height;
  const px = p.ctx.getImageData(0, 0, W, H).data;
  const k = W / cv.clientWidth, C = 4;
  const gw = Math.ceil(cv.clientWidth / C), gh = Math.ceil(cv.clientHeight / C), g = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const ix = Math.min(W - 1, Math.floor((x * C + C / 2) * k)), iy = Math.min(H - 1, Math.floor((y * C + C / 2) * k));
    g[y * gw + x] = px[(iy * W + ix) * 4 + 3] > 140 ? 1 : 0; // acima da sombra suave do chão
  }
  const ox = cv.offsetLeft, oy = cv.offsetTop;
  return (sx, sy) => {
    const x = Math.floor((sx - ox) / C), y = Math.floor((sy - oy) / C);
    return x >= 0 && y >= 0 && x < gw && y < gh && g[y * gw + x] === 1;
  };
}

// Cada rótulo sai da peça na direção (de 16) em que a linha fica mais curta, sem cobrir o controle nem outro rótulo.
const DIRS = [...Array(16)].map((_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
// Área livre para os rótulos: o quadro do desenho em Detalhes (medido a cada desenho em drawMain).
let AREA = { l: 0, t: 0, r: 0, b: 0 };
const hit = (a, b, m = 6) => a.l < b.r + m && b.l < a.r + m && a.t < b.b + m && b.t < a.b + m;
function rectAt(q, w, h, d) {
  const g = 8;
  const l = d[0] > 0.38 ? q[0] + g : d[0] < -0.38 ? q[0] - g - w : q[0] - w / 2;
  const t = d[1] > 0.38 ? q[1] + g : d[1] < -0.38 ? q[1] - g - h : q[1] - h / 2;
  return { l, t, r: l + w, b: t + h };
}
function rectOnPad(r, solid) {
  for (let y = r.t; y <= r.b; y += 6) for (let x = r.l; x <= r.r; x += 6) if (solid(x, y)) return true;
  return solid(r.r, r.b);
}
function segHits(a, b, r) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6);
  for (let i = 0; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n;
    if (x > r.l - 4 && x < r.r + 4 && y > r.t - 4 && y < r.b + 4) return true;
  }
  return false;
}
function cross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
function nearPoint(a, b, p, m) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < m;
}
// pins: as outras peças; a linha não passa por cima delas nem cruza outra linha.
function placeLabel(P, w, h, d, solid, rects, segs, pins = []) {
  for (let t = 4; t < 460; t += 4) {
    const q = [P[0] + d[0] * t, P[1] + d[1] * t];
    if (solid(q[0], q[1])) continue;
    const r = rectAt(q, w, h, d);
    if (r.l < AREA.l || r.t < AREA.t || r.r > AREA.r || r.b > AREA.b) return null;
    if (rectOnPad(r, solid) || rects.some((o) => hit(o, r))) continue;
    if (segs.some(([a, b]) => segHits(a, b, r))) continue;
    if (rects.some((o) => segHits(P, q, o))) return null;
    if (segs.some(([a, b]) => cross(P, q, a, b))) return null;
    if (pins.some((x) => x !== P && nearPoint(P, q, x, 24))) return null;
    if (pins.some((x) => x[0] > r.l - 6 && x[0] < r.r + 6 && x[1] > r.t - 6 && x[1] < r.b + 6)) continue;
    return { t, q, r };
  }
  return null;
}

// Posiciona os rótulos numa ordem; quem vem antes escolhe primeiro. Devolve o comprimento total.
function layoutLabels(items, order, solid, fixed, O) {
  const rects = fixed.slice(), segs = [], pins = items.map((it) => it.P), out = new Map();
  let total = 0;
  for (const it of order) {
    let pick = null;
    // Sair para fora do controle (a partir do centro do desenho) conta como mais curto: evita linha atravessando o corpo.
    const ox = it.P[0] - O[0], oy = it.P[1] - O[1], on = Math.hypot(ox, oy) || 1;
    for (const d of DIRS) {
      const o = placeLabel(it.P, it.w, it.h, d, solid, rects, segs, pins);
      if (o) o.cost = o.t + 60 * (1 - (d[0] * ox + d[1] * oy) / on);
      if (o && (!pick || o.cost < pick.cost)) pick = o;
    }
    for (const relax of [[rects, segs], [[], []]]) {
      if (pick) break;
      for (const d of DIRS) {
        const o = placeLabel(it.P, it.w, it.h, d, solid, ...relax);
        if (o && (!pick || o.t < pick.t)) pick = Object.assign(o, { cost: o.t + 1000 });
      }
    }
    total += pick ? pick.cost : 5000;
    out.set(it, pick);
    if (pick) { rects.push(pick.r); segs.push([it.P, pick.q]); }
  }
  return { total, out };
}

function applyLabels(items, out) {
  let paths = '';
  for (const it of items) {
    const pick = out.get(it);
    if (!pick) { it.el.style.visibility = 'hidden'; continue; }
    it.el.style.visibility = '';
    it.el.style.left = pick.r.l + 'px'; it.el.style.top = pick.r.t + 'px';
    paths += `<path d="M${it.P[0].toFixed(1)} ${it.P[1].toFixed(1)} L${pick.q[0].toFixed(1)} ${pick.q[1].toFixed(1)}" fill="none" stroke="#0078d7" stroke-width="2"/>`;
  }
  document.getElementById('main-lines').innerHTML = paths;
}

let mainJob = null, mainTimer = 0;
function drawMain() {
  const p = pads['cv-main']; if (!p || !p.root) return;
  const cv = p.canvas;
  AREA = { l: cv.offsetLeft + 8, t: cv.offsetTop + 8, r: cv.offsetLeft + cv.clientWidth - 8, b: cv.offsetTop + cv.clientHeight - 8 };
  clearTimeout(mainTimer);
  if (!showLines) return;
  if (!MODELS[current.kind]) {
    document.getElementById('main-lines').innerHTML = '';
    document.querySelectorAll('#main-labels .callout, #co-l2, #co-r2').forEach((el) => { el.style.visibility = 'hidden'; });
    return;
  }
  if (p.loading) {
    document.getElementById('main-lines').innerHTML = '';
    document.querySelectorAll('#main-labels .callout, #co-l2, #co-r2').forEach((el) => { el.style.visibility = 'hidden'; });
    return;
  }

  // A máscara só pode ser lida logo após o desenho; a busca pela melhor ordem roda depois, com o controle parado.
  const solid = silhouette(p);
  const fixed = [];
  const O = [cv.offsetLeft + cv.clientWidth / 2, cv.offsetTop + cv.clientHeight / 2];
  const items = mainLabels(p).filter((it) => it.part).map((it) => {
    const P = p.project(it.part), w = it.el.offsetWidth, h = it.el.offsetHeight;
    const best = Math.min(...DIRS.map((d) => (placeLabel(P, w, h, d, solid, [], []) || { t: 1e9 }).t));
    return { el: it.el, P, w, h, best };
  });
  const asc = items.slice().sort((x, y) => x.best - y.best);
  applyLabels(items, layoutLabels(items, asc, solid, fixed, O).out);
  mainJob = { items, solid, fixed, O };
  mainTimer = setTimeout(() => {
    const { items, solid, fixed, O } = mainJob;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const orders = [asc, asc.slice().reverse(), items.slice().sort((x, y) => x.P[1] - y.P[1]), items.slice().sort((x, y) => y.P[1] - x.P[1])];
    for (let k = 0; k < 24; k++) orders.push(items.map((it) => [rnd(), it]).sort((x, y) => x[0] - y[0]).map((x) => x[1]));
    let best = null;
    for (const o of orders) { const r = layoutLabels(items, o, solid, fixed, O); if (!best || r.total < best.total) best = r; }
    applyLabels(items, best.out);
  }, 150);
}

// Linhas e textos azuis ligados às peças: ocultos por padrão, o olho na barra de ações mostra.
let showLines = false;
try { showLines = localStorage.getItem('padstatus.lines') === '1'; } catch (e) {}
function applyLines() {
  ['main-lines', 'main-labels', 'co-l2', 'co-r2'].forEach((id) => {
    document.getElementById(id).style.display = showLines ? '' : 'none';
  });
  document.getElementById('rl-lines').classList.toggle('on', showLines);
  document.getElementById('rl-lines-tx').textContent = showLines ? t('hideLines') : t('showLines');
  if (pads['cv-main']) pads['cv-main'].setHideLabels(showLines);
}
function toggleLines() {
  showLines = !showLines;
  try { localStorage.setItem('padstatus.lines', showLines ? '1' : '0'); } catch (e) {}
  applyLines();
  drawMain();
}

// ---------- Atalhos ----------
function drawMap() {
  const p = pads['cv-map']; if (!p || !p.root) return;
  if (p.loading || !MODELS[current.kind]) { document.getElementById('map-lines').innerHTML = document.getElementById('map-boxes').innerHTML = ''; return; }
  const xbox = current.kind === 'xbox', gen = current.kind === 'generic', sw = current.kind === 'switch' || current.kind.startsWith('joycon');
  const N = sw
    ? { l2: 'ZL', l1: 'L', r1: 'R', r2: 'ZR', sel: '−', touch: null, opt: '+', home: 'Home', n: 'X', w: 'Y', e: 'A', s: 'B', l3: 'Analógico esquerdo', r3: 'Analógico direito' }
    : gen
    ? { l2: 'L2', l1: 'L1', r1: 'R1', r2: 'R2', sel: 'Select', touch: null, opt: 'Start', home: 'Home', n: 'Y', w: 'X', e: 'B', s: 'A', l3: 'Analógico esquerdo', r3: 'Analógico direito' }
    : xbox
    ? { l2: 'LT', l1: 'LB', r1: 'RB', r2: 'RT', sel: 'View', touch: null, opt: 'Menu', home: 'Botão Xbox', n: 'Y', w: 'X', e: 'B', s: 'A', l3: 'Analógico esquerdo', r3: 'Analógico direito' }
    : { l2: 'L2', l1: 'L1', r1: 'R1', r2: 'R2', sel: current.kind === 'ds5' ? 'Create' : 'Share', touch: current.kind === 'ds4' ? 'Touchpad' : null, opt: 'Options', home: 'Botão PS', n: 'Triângulo', w: 'Quadrado', e: 'Bolinha', s: 'Xis', l3: 'L3', r3: 'R3' };
  const G = (txt) => (txt.length <= 2 ? `<span class="glyph">${txt}</span>` : `<span style="font-size:15px">${txt}</span>`);
  const K = (key, txt) => G(sw ? SHORT('switch')[key] : txt);
  const face = sw ? { n: G('X'), w: G('Y'), e: G('A'), s: G('B') } : xbox || gen ? { n: G('Y'), w: G('X'), e: G('B'), s: G('A') } : { n: '<span style="font-size:28px">△</span>', w: '<span style="font-size:28px">□</span>', e: '<span style="font-size:28px">○</span>', s: '<span style="font-size:28px">✕</span>' };
  const B = [
    [N.l2, K('l2', xbox ? 'LT' : 'L2'), 200, 400, 'down'], [N.l1, K('l1', xbox ? 'LB' : 'L1'), 290, 400, 'down'],
    [N.sel, G(N.sel), 540, 400, 'down'], [N.touch, G('Touch'), 630, 400, 'down'],
    [N.opt, G(N.opt), 720, 400, 'down'], [N.home, K('mode', xbox ? 'Xbox' : gen ? 'Home' : 'PS'), 810, 400, 'down'],
    [N.r1, K('r1', xbox ? 'RB' : 'R1'), 1000, 400, 'down'], [N.r2, K('r2', xbox ? 'RT' : 'R2'), 1090, 400, 'down'],
    ['Direcional para cima', '<span style="font-size:24px">▲</span>', 100, 620, 'right'], ['Direcional para a esquerda', '<span style="font-size:24px">◀</span>', 100, 713, 'right'],
    ['Direcional para baixo', '<span style="font-size:24px">▼</span>', 100, 806, 'right'], ['Direcional para a direita', '<span style="font-size:24px">▶</span>', 100, 899, 'right'],
    [N.n, face.n, 1180, 600, 'left'], [N.w, face.w, 1180, 693, 'left'], [N.e, face.e, 1180, 786, 'left'], [N.s, face.s, 1180, 879, 'left'],
    [N.l3, K('l3', xbox ? 'LS' : 'L3'), 520, 1130, 'up'], [N.r3, K('r3', xbox ? 'RS' : 'R3'), 760, 1130, 'up'],
  ].filter((b) => b[0]);
  let paths = '', boxes = '';
  B.forEach(([grp, label, bx, by, dir]) => {
    const part = p.anchorOf(grp); if (!part) return;
    const sel = S.settings.combo.includes(canonOf(current.kind, grp));
    const [hx, hy] = p.project(part);
    let sx, sy, mid;
    if (dir === 'down') { sx = bx + 38; sy = by + 77; mid = `L${sx} ${sy + 36}`; }
    else if (dir === 'up') { sx = bx + 38; sy = by; mid = `L${sx} ${sy - 36}`; }
    else if (dir === 'right') { sx = bx + 77; sy = by + 38; mid = `L${sx + 70} ${sy}`; }
    else { sx = bx; sy = by + 38; mid = `L${sx - 70} ${sy}`; }
    paths += `<path d="M${sx} ${sy} ${mid} L${hx} ${hy}" fill="none" stroke="${sel ? '#0078d7' : '#a1a1a1'}" stroke-width="${sel ? 3 : 2}"/>`;
    boxes += `<div class="mapbox ${sel ? 'sel' : ''}" style="left:${bx}px;top:${by}px" title="${esc(gname(grp))}" data-on="mapClick|${grp}">${label}</div>`;
  });
  document.getElementById('map-lines').innerHTML = paths;
  document.getElementById('map-boxes').innerHTML = boxes;
}

// Combinação do controle: quantos botões quiser (mínimo dois, para não disparar sem querer).
// Clicar num botão da combinação deixa ele esperando o substituto; o "+" espera um a mais.
let slotWait = null;
function saveCombo(c) {
  invoke('set_settings', { patch: { combo: c } }).catch(toast);
  if (!T) { S.settings.combo = c; refresh(); }
}
function renderCombo() {
  const sh = SHORT(current.kind), c = S.settings.combo;
  const keys = c.map((b, i) => `<div class="key ${slotWait === i ? 'wait' : ''}" title="${t('change')}" data-on="waitSlot|#${i}">${slotWait === i ? '…' : esc(sh[b] || b)}${
    c.length > 2 ? `<span class="x" title="${t('remove')}" data-on="dropSlot|#${i}">×</span>` : ''}</div>`);
  const add = c.length >= 4 ? '' : `<div class="key add ${slotWait === c.length ? 'wait' : ''}" title="${t('addButton')}" data-on="waitSlot|#${c.length}">${slotWait === c.length ? '…' : '+'}</div>`;
  document.getElementById('combo-keys').innerHTML = keys.join('<span>+</span>') + add;
}
function waitSlot(i) {
  slotWait = slotWait === i ? null : i;
  renderCombo();
  if (slotWait !== null) toast(t('pressSlot'), 3000);
}
function dropSlot(i) {
  slotWait = null;
  saveCombo(S.settings.combo.filter((_, k) => k !== i));
}
// Põe o botão na posição que está esperando; se ele já estava em outra, sai de lá.
function fillSlot(canon) {
  const c = S.settings.combo.slice(), i = slotWait;
  slotWait = null;
  const was = c.indexOf(canon);
  if (was === i) { renderCombo(); return; }
  c[i] = canon;
  saveCombo(was === -1 ? c : c.filter((_, k) => k !== was));
}
function toggleCombo(canon) {
  const c = S.settings.combo;
  if (!c.includes(canon)) return c.length >= 4 ? toast(t('comboMax')) : saveCombo([...c, canon]);
  if (c.length <= 2) return toast(t('comboMin'));
  saveCombo(c.filter((b) => b !== canon));
}
function mapClick(grp) {
  pads['cv-map'].press(grp);
  const canon = canonOf(current.kind, grp);
  if (!canon) return;
  if (slotWait !== null) fillSlot(canon); else toggleCombo(canon);
}

let keyWait = false;
function renderKeys() {
  const keys = S.settings.shortcut.split('+');
  // Com o portal do Wayland o atalho é do sistema: aqui só aparece, sem trocar.
  const portal = S.shortcut_mode === 'portal';
  document.getElementById('kb-keys').innerHTML =
    keys.map((k) => `<div class="key ${keyWait ? 'wait' : ''}" style="cursor:${portal ? 'default' : 'pointer'}" data-on="waitKeys">${keyWait ? '…' : esc(k)}</div>`).join('<span>+</span>');
  document.getElementById('kb-hint').textContent = t(portal ? 'keyboardPortal' : S.shortcut_mode === 'system' ? 'keyboardSystem' : 'keyboardHint');
}
function waitKeys() {
  if (S.shortcut_mode === 'portal') return;
  keyWait = true; renderKeys(); toast(t('pressKeys'), 3000);
}
window.addEventListener('keydown', (e) => {
  if (slotWait !== null && e.key === 'Escape') { slotWait = null; renderCombo(); return; }
  if (!keyWait) return;
  e.preventDefault();
  if (e.key === 'Escape') { keyWait = false; renderKeys(); return; }
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
  let k = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : /^F\d+$/.test(e.code) ? e.code : e.key.length === 1 ? e.key.toUpperCase() : null;
  const mods = [e.ctrlKey && 'Ctrl', e.shiftKey && 'Shift', e.altKey && 'Alt', e.metaKey && 'Super'].filter(Boolean);
  if (!k || !mods.length) { toast(t('needModifier')); return; }
  keyWait = false;
  invoke('set_settings', { patch: { shortcut: [...mods, k].join('+') } }).catch((err) => { toast(err); renderKeys(); });
});
function restoreShortcuts() {
  slotWait = null;
  invoke('set_settings', { patch: { shortcut: 'Ctrl+Shift+B', combo: ['mode', 'start'] } }).catch(toast);
  if (!T) { S.settings.combo = ['mode', 'start']; refresh(); }
}

// Os botões chegam mesmo com a janela escondida na bandeja ou atrás do jogo: só mexem na interface
// (gravar atalho, navegar nos alertas) quando a janela está à vista e em foco.
const watching = () => !document.hidden && document.hasFocus();

// "Ou aperte e segure no controle": dois ou mais botões segurados por 1 s viram a combinação.
const held = new Set();
let holdTimer = null;
function trackHold(button, pressed) {
  clearTimeout(holdTimer);
  if (view !== 'atalhos' || !watching()) return;
  if (slotWait !== null) { if (pressed) fillSlot(button); return; }
  if (held.size < 2) return;
  const set = [...held];
  holdTimer = setTimeout(() => {
    const same = watching() && held.size === set.length && set.every((b) => held.has(b));
    if (same && !(set.length === S.settings.combo.length && set.every((b) => S.settings.combo.includes(b)))) saveCombo(set);
  }, 1000);
}

// ---------- Drift ----------
// Posição crua dos analógicos (sem zona morta): rastro recente, alcance em cada direção e um teste parado de 3 s.
const DZ = 0.1; // zona morta típica dos jogos
const BINS = 72, TEST_MS = 3000;
const drift = { l: null, r: null, test: null, trig: { l2: 0, r2: 0 }, stats: 0 };
function driftReset() {
  for (const s of ['l', 'r']) drift[s] = { x: 0, y: 0, known: false, trail: [], reach: new Float32Array(BINS), result: null };
  drift.test = null; drift.trigRest = null;
  driftBind();
}
// Um manete parado pode não mandar evento nenhum: pergunta ao núcleo onde ele está.
function driftFetch() {
  if (!T || !currentId) return;
  invoke('get_sticks', { id: currentId }).then((v) => {
    if (v && !drift.l.known) driftInput('l', v[0], v[1]);
    if (v && !drift.r.known) driftInput('r', v[2], v[3]);
  }).catch(() => {});
}
function driftInput(side, x, y) {
  const d = drift[side];
  d.x = x; d.y = y; d.known = true;
  // Rastro e alcance só contam com a aba aberta: ela começa limpa a cada visita.
  if (view !== 'drift') return;
  d.trail.push([x, y, performance.now()]);
  if (d.trail.length > 80) d.trail.shift();
  const r = Math.hypot(x, y);
  if (r > 0.3) {
    const b = Math.floor((Math.atan2(y, x) + Math.PI) / (2 * Math.PI) * BINS) % BINS;
    d.reach[b] = Math.max(d.reach[b], Math.min(1, r));
  }
}
function driftTrigger(side, v) {
  drift.trig[side] = v;
  const pct = document.getElementById('dtrig-' + side);
  if (pct) { pct.textContent = Math.round(v * 100) + '%'; document.getElementById('dbar-' + side).style.width = v * 100 + '%'; }
}
function driftTest() {
  markStep('drift');
  if (!current.connected || drift.test) return;
  drift.test = { t0: performance.now(), l: [], r: [], trig: { l2: 0, r2: 0 } };
  drift.l.result = drift.r.result = null; drift.trigRest = null;
  driftBind();
}
function driftClear() {
  drift.test = null;
  for (const s of ['l', 'r']) { drift[s].reach.fill(0); drift[s].trail = []; drift[s].result = null; }
  drift.trigRest = null;
  driftBind();
}
const pctTxt = (v) => num(v * 100, 1) + '%';
const sgn = (v) => (v < 0 ? '−' : '+') + num(Math.abs(v), 3);
// Cor de uma variável do tema (o canvas não entende var()).
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const verdictOf = (rest) => (rest < 0.05 ? [t('noDrift'), cssVar('--ok')] : rest < DZ ? [t('slightDrift'), cssVar('--warn')] : [t('drift'), cssVar('--bad')]);
// Resultado do teste: média e pior distância do centro com o manete solto, e quanto ele treme.
function driftFinish() {
  const t = drift.test;
  for (const s of ['l', 'r']) {
    const pts = t[s];
    if (!pts.length) continue;
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    drift[s].result = {
      mx, my,
      rest: Math.max(...pts.map((p) => Math.hypot(p[0], p[1]))),
      noise: Math.max(...pts.map((p) => Math.hypot(p[0] - mx, p[1] - my))),
    };
  }
  drift.trigRest = t.trig;
  drift.test = null;
  driftBind();
}
function driftBind() {
  const btn = document.getElementById('drift-test'), out = document.getElementById('drift-verdict');
  if (!btn || !drift.l) return;
  const ok = current && current.connected && current.input_ok !== false;
  btn.classList.toggle('off', !ok || !!drift.test);
  if (!drift.test) btn.textContent = t('testDrift');
  if (!current || !current.connected) { out.textContent = t('connectToTest'); return; }
  if (current.input_ok === false) { out.textContent = t(has('access_rule') ? 'noStickAccess' : 'hintNoAccess'); return; }
  if (drift.test) { out.textContent = t('measuring'); return; }
  const res = [['l', t('left')], ['r', t('right')]].filter(([s]) => drift[s].result);
  if (!res.length) { out.innerHTML = ''; return; }
  let html = res.map(([s, name]) => {
    const [txt, col] = verdictOf(drift[s].result.rest);
    return `${name}: <span class="vd" style="color:${col}">${txt}</span> (${pctTxt(drift[s].result.rest)})`;
  }).join('<br>');
  const worst = Math.max(...res.map(([s]) => drift[s].result.rest));
  html += '<div style="margin-top:14px;color:var(--text2)">' + t(worst < 0.05 ? 'driftOk' : worst < DZ ? 'driftWatch' : 'driftBad') + '</div>';
  const stuck = Object.entries(drift.trigRest || {}).filter(([, v]) => v > 0.05);
  if (stuck.length) {
    const L = labelOf(current.kind);
    html += `<div style="margin-top:14px;color:var(--bad)">${stuck.map(([k, v]) => t('triggerStuck', L[k], Math.round(v * 100))).join(' ')}</div>`;
  }
  out.innerHTML = html;
}
function driftFrame() {
  const now = performance.now();
  const test = drift.test;
  if (test) {
    for (const s of ['l', 'r']) if (drift[s].known) test[s].push([drift[s].x, drift[s].y]);
    for (const k of ['l2', 'r2']) test.trig[k] = Math.max(test.trig[k], drift.trig[k]);
    const left = Math.ceil((TEST_MS - (now - test.t0)) / 1000);
    document.getElementById('drift-test').textContent = t('measuringN', Math.max(1, left));
    if (now - test.t0 >= TEST_MS) driftFinish();
  }
  drawPlot('l', now); drawPlot('r', now);
  if (now - drift.stats > 100) { drift.stats = now; driftStats('l'); driftStats('r'); }
}
function driftStats(side) {
  const d = drift[side], r = d.result;
  const hit = d.reach.filter((v) => v > 0);
  const reach = hit.length < BINS * 0.6 ? t('rotateEdge') : pctTxt(hit.reduce((a, v) => a + v, 0) / hit.length);
  const rows = [
    [t('position'), d.known ? `X ${sgn(d.x)}  Y ${sgn(d.y)}` : '—'],
    [t('fromCenter'), d.known ? pctTxt(Math.hypot(d.x, d.y)) : '—'],
    [t('atRest'), r ? pctTxt(r.rest) : '—'],
    [t('jitter'), r ? pctTxt(r.noise) : '—'],
    [t('reach'), reach],
  ];
  document.getElementById('dstats-' + side).innerHTML = rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('');
}
// Mapa do analógico num quadro de 440 × 440: borda = 100%, círculo tracejado = zona morta típica.
function drawPlot(side, now) {
  const c = document.getElementById('dplot-' + side), d = drift[side];
  const rc = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  const W = Math.round(rc.width * dpr), H = Math.round(rc.height * dpr);
  if (!W || !H) return;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const x = c.getContext('2d');
  x.setTransform(W / 440, 0, 0, H / 440, 0, 0);
  x.clearRect(0, 0, 440, 440);
  const C = 220, R = 190, P = (vx, vy) => [C + vx * R, C + vy * R];
  const circle = (r) => { x.beginPath(); x.arc(C, C, r, 0, Math.PI * 2); };
  const blue = cssVar('--blue');
  x.lineWidth = 1; x.strokeStyle = cssVar('--grid');
  for (const k of [0.25, 0.5, 0.75]) { circle(R * k); x.stroke(); }
  x.strokeStyle = cssVar('--grid2');
  x.beginPath(); x.moveTo(C - R, C); x.lineTo(C + R, C); x.moveTo(C, C - R); x.lineTo(C, C + R); x.stroke();
  x.lineWidth = 2; x.strokeStyle = cssVar('--line'); circle(R); x.stroke();
  x.setLineDash([5, 4]); x.lineWidth = 1.5; x.strokeStyle = blue; x.fillStyle = blue;
  x.globalAlpha = 0.07; circle(R * DZ); x.fill(); x.globalAlpha = 0.7; x.stroke(); x.globalAlpha = 1; x.setLineDash([]);
  // Alcance: até onde o manete já chegou em cada direção.
  if (d.reach.some((v) => v > 0)) {
    x.beginPath(); let pen = false;
    for (let i = 0; i <= BINS; i++) {
      const v = d.reach[i % BINS];
      if (!v) { pen = false; continue; }
      const a = (i + 0.5) / BINS * Math.PI * 2 - Math.PI;
      const [px, py] = P(Math.cos(a) * v, Math.sin(a) * v);
      if (pen) x.lineTo(px, py); else x.moveTo(px, py);
      pen = true;
    }
    x.lineWidth = 2.5; x.strokeStyle = blue; x.globalAlpha = 0.5; x.stroke(); x.globalAlpha = 1;
  }
  // Rastro do último segundo, sumindo.
  for (const [vx, vy, t] of d.trail) {
    const age = (now - t) / 1000;
    if (age > 1) continue;
    const [px, py] = P(vx, vy);
    x.fillStyle = blue; x.globalAlpha = (1 - age) * 0.35;
    x.beginPath(); x.arc(px, py, 4, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
  }
  // Resultado do teste: anel até a pior distância parada e cruz na posição média.
  if (d.result) {
    const col = verdictOf(d.result.rest)[1];
    x.strokeStyle = col; x.lineWidth = 2; x.setLineDash([3, 3]);
    circle(Math.max(3, d.result.rest * R)); x.stroke(); x.setLineDash([]);
    const [mx, my] = P(d.result.mx, d.result.my);
    x.lineWidth = 3;
    x.beginPath(); x.moveTo(mx - 9, my - 9); x.lineTo(mx + 9, my + 9); x.moveTo(mx + 9, my - 9); x.lineTo(mx - 9, my + 9); x.stroke();
  }
  const [px, py] = P(d.x, d.y);
  x.fillStyle = d.known ? blue : cssVar('--line'); x.strokeStyle = cssVar('--white'); x.lineWidth = 3;
  x.beginPath(); x.arc(px, py, 10, 0, Math.PI * 2); x.fill(); x.stroke();
}

// ---------- Alertas ----------
const ADJ = ['low', 'high', 'secs', 'notify'];
let focusIdx = -1;
function cycle(list, v, d) { const i = list.indexOf(v); return list[(Math.max(0, i) + d + list.length) % list.length]; }
function adjust(what, d) {
  const s = S.settings;
  const patch = what === 'low' ? { low: cycle(LOWS, s.low, d) }
    : what === 'high' ? { high: cycle(HIGHS, s.high, d) }
    : what === 'secs' ? { overlay_secs: Math.min(10, Math.max(1, s.overlay_secs + d)) }
    : { notify_mode: cycle(Object.keys(NOTIFY), s.notify_mode, d) };
  invoke('set_settings', { patch }).catch(toast);
}
function bindAlerts() {
  const s = S.settings;
  document.getElementById('v-low').textContent = t('warnAt', s.low);
  document.getElementById('v-high').textContent = t('warnAt', s.high);
  document.getElementById('v-notify').textContent = t(NOTIFY[s.notify_mode] || NOTIFY.both);
  document.getElementById('al-sum').textContent = t('alertsSum', s.low, s.high);
  document.getElementById('v-secs').textContent = t('seconds', s.overlay_secs);
  ADJ.forEach((a, i) => document.querySelector(`[data-adj="${a}"]`).classList.toggle('focus', i === focusIdx));
}
// Lista suspensa: clicar abre as opções logo abaixo do campo; escolher uma (ou clicar fora) fecha.
const DD = {
  low: { key: 'low', opts: () => LOWS.map((v) => [v, t('warnAt', v)]) },
  high: { key: 'high', opts: () => HIGHS.map((v) => [v, t('warnAt', v)]) },
  notify: { key: 'notify_mode', opts: () => Object.entries(NOTIFY).map(([k, v]) => [k, t(v)]) },
  lang: { key: 'lang', opts: () => Object.entries(LANGS).map(([k, f]) => [k, f()]) },
  theme: { key: 'theme', opts: () => Object.entries(THEMES).map(([k, v]) => [k, t(v)]) },
  notifyCfg: { key: 'notify_mode', opts: () => Object.entries(NOTIFY).map(([k, v]) => [k, t(v)]) },
};
function closeMenu() { document.querySelectorAll('.ddmenu').forEach((m) => m.remove()); }
function openMenu(what) {
  const open = document.querySelector('.ddmenu');
  closeMenu();
  if (open && open.dataset.for === what) return;
  const dd = document.getElementById('dd-' + what), { key, opts } = DD[what];
  const m = document.createElement('div');
  m.className = 'abs ddmenu';
  m.dataset.for = what;
  m.style.left = dd.offsetLeft + 'px';
  m.style.width = dd.offsetWidth + 'px';
  m.style.top = (dd.offsetTop + dd.offsetHeight) + 'px';
  m.innerHTML = opts().map(([v, label]) => `<div class="${v === S.settings[key] ? 'on' : ''}" data-v="${v}">${esc(label)}</div>`).join('');
  m.onclick = (e) => {
    const it = e.target.closest('[data-v]'); if (!it) return;
    e.stopPropagation(); closeMenu();
    const v = typeof S.settings[key] === 'number' ? Number(it.dataset.v) : it.dataset.v;
    if (v !== S.settings[key]) invoke('set_settings', { patch: { [key]: v } }).catch(toast);
  };
  dd.after(m);
  anim(m, [{ opacity: 0, translate: '0 -12px' }, { opacity: 1, translate: '0 0' }], { duration: 140, easing: EASE_IN });
}
['low', 'high', 'notify', 'lang', 'theme', 'notifyCfg'].forEach((w) => {
  document.getElementById('dd-' + w).onclick = (e) => { e.stopPropagation(); openMenu(w); };
});
// Cliques declarados no HTML como data-on="função|arg|…" (no lugar de onclick, que a CSP bloqueia); "#3" é o número 3.
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-on]');
  if (!el) return;
  const [fn, ...args] = el.dataset.on.split('|');
  window[fn](...args.map((a) => (a[0] === '#' ? Number(a.slice(1)) : a)));
});
document.addEventListener('click', closeMenu);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
function dpad(btn) {
  if (btn === 'up' || btn === 'down') {
    focusIdx = focusIdx < 0 ? 0 : (focusIdx + (btn === 'down' ? 1 : -1) + ADJ.length) % ADJ.length;
    bindAlerts();
  } else if ((btn === 'left' || btn === 'right') && focusIdx >= 0) {
    adjust(ADJ[focusIdx], btn === 'right' ? 1 : -1);
  }
}

// Gráfico das últimas 6 h de carga do controle selecionado, com as linhas de limite.
function drawChart() {
  let g = '';
  for (let x = 0; x <= 433; x += 26) g += `<path d="M${x} 0V232" stroke="#a1a1a1" stroke-width="1" stroke-opacity=".35"/>`;
  for (let y = 0; y <= 232; y += 26) g += `<path d="M0 ${y}H433" stroke="#a1a1a1" stroke-width="1" stroke-opacity=".35"/>`;
  const y = (p) => 232 - p * 2.32;
  g += `<path d="M0 ${y(S.settings.high)}H433M0 ${y(S.settings.low)}H433" stroke="#0078d7" stroke-width="1.5" stroke-dasharray="6 5"/>`;
  const span = 6 * 3600, start = nowS() - span;
  const pts = (S.samples[current.id] || []).filter(([t]) => t >= start);
  if (pts.length > 1) g += `<path d="${pts.map(([t, p], i) => `${i ? 'L' : 'M'}${((t - start) / span * 433).toFixed(1)} ${y(p).toFixed(1)}`).join(' ')}" fill="none" stroke="#0078d7" stroke-width="3"/>`;
  g += `<path d="M0 0V232H433" fill="none" stroke="#404040" stroke-width="2"/>`;
  document.getElementById('chart').innerHTML = g;
}

// ---------- Tema ----------
// "system" segue o tema do sistema: o que a janela informa (Tauri) e, fora do app, o prefers-color-scheme.
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
let sysDark = darkQuery.matches;
function applyTheme() {
  const pref = (S.settings && S.settings.theme) || 'system';
  const dark = pref === 'dark' || (pref === 'system' && sysDark);
  const theme = dark ? 'dark' : 'light';
  if (document.documentElement.dataset.theme === theme) return;
  document.documentElement.dataset.theme = theme;
  // Os desenhos em canvas e o gráfico pegam as cores na hora de desenhar.
  if (current) drawChart();
  Object.values(pads).forEach((p) => { p.dirty = true; });
}
darkQuery.addEventListener('change', (e) => { sysDark = e.matches; applyTheme(); });
if (appWin) {
  appWin.theme().then((th) => { if (th) { sysDark = th === 'dark'; applyTheme(); } }).catch(() => {});
  appWin.onThemeChanged(({ payload }) => { sysDark = payload === 'dark'; applyTheme(); }).catch(() => {});
}

// ---------- Configurações ----------
function bindConfig() {
  const s = S.settings;
  document.getElementById('v-lang').textContent = (LANGS[s.lang] || LANGS.auto)();
  document.getElementById('v-theme').textContent = t(THEMES[s.theme] || THEMES.system);
  document.getElementById('v-notifyCfg').textContent = t(NOTIFY[s.notify_mode] || NOTIFY.both);
  const bt = S.bluetooth || 'off';
  document.getElementById('v-bt').textContent = has('bt_power')
    ? t({ on: 'btOn', off: 'btOff', blocked: 'btBlocked', none: 'btNone' }[bt] || 'btOff') : t('btSystem');
  // Sem controle do rádio pelo app: no lugar do interruptor, o botão das configurações do sistema.
  document.getElementById('tog-bt').hidden = !has('bt_power');
  document.getElementById('bt-open').hidden = has('bt_power');
  document.getElementById('tog-bt').classList.toggle('on', bt === 'on');
  document.getElementById('tog-bt').classList.toggle('dis', bt === 'blocked' || bt === 'none');
  document.getElementById('tog-autostart').classList.toggle('on', !!S.autostart);
  document.getElementById('tog-start_hidden').classList.toggle('on', !!s.start_hidden);
  // Abrir escondido só vale para quando o app inicia com o sistema.
  document.getElementById('tog-start_hidden').classList.toggle('dis', !S.autostart);
  document.getElementById('tog-tray_percent').classList.toggle('on', !!s.tray_percent);
  document.querySelectorAll('[data-corner]').forEach((el) => el.classList.toggle('on', el.dataset.corner === s.overlay_corner));
  const op = Math.round((s.overlay_opacity ?? 0.85) * 100), range = document.getElementById('opacity');
  if (document.activeElement !== range) range.value = op;
  document.getElementById('v-opacity').textContent = op + '%';
  document.getElementById('wayland-help').hidden = S.shortcut_mode !== 'system';
  document.querySelectorAll('[data-feature]').forEach((el) => { el.hidden = !has(el.dataset.feature); });
  renderSetup();
}
// ---------- Assistente da primeira abertura ----------
// Abertura (0), três etapas (idioma, tema, início com o sistema) e conclusão (4) com o resumo.
// Cada escolha vale na hora; Pular ou chegar à conclusão grava setup_done, e ele não aparece mais.
const SETUP_STEPS = 3, SETUP_DONE = SETUP_STEPS + 1;
let setupStep = 0;
// Miniatura do app num tema: lista lateral, título e dois cartões (cores fixas de propósito: mostram o tema, não seguem o atual).
const PREVIEW = {
  light: '<div class="pv" style="background:#e3e3e3"><i class="s" style="background:#f6f6f6;border-right:1px solid #a1a1a1"></i><span class="c"><b style="background:#0078d7"></b><u style="background:#fff"></u><u style="background:#fff"></u></span></div>',
  dark: '<div class="pv" style="background:#1f1f1f"><i class="s" style="background:#262626;border-right:1px solid #5c5c5c"></i><span class="c"><b style="background:#2f8ce0"></b><u style="background:#2b2b2b"></u><u style="background:#2b2b2b"></u></span></div>',
};
function renderSetup() {
  const box = document.getElementById('setup');
  box.hidden = !(T && S.setup_done === false) && !box.dataset.force;
  if (box.hidden) return;
  const st = S.settings;
  // Na abertura e na conclusão não há contagem nem pontinhos; Pular só até a última etapa.
  const inSteps = setupStep >= 1 && setupStep <= SETUP_STEPS;
  const count = document.getElementById('su-count');
  count.textContent = inSteps ? t('setupStep', setupStep, SETUP_STEPS) : '';
  count.style.visibility = inSteps ? '' : 'hidden';
  box.querySelectorAll('.su-page').forEach((el) => el.classList.toggle('on', Number(el.dataset.step) === setupStep));
  box.querySelectorAll('.su-dots i').forEach((el, i) => el.classList.toggle('on', i + 1 === setupStep));
  box.querySelector('.su-dots').style.visibility = inSteps ? '' : 'hidden';
  box.querySelector('.su-skip').style.visibility = setupStep < SETUP_DONE ? '' : 'hidden';
  // Na abertura e na primeira etapa não há Voltar: some do layout, e o botão principal fica encostado à direita.
  document.getElementById('su-back').style.display = setupStep > 1 ? '' : 'none';
  document.getElementById('su-back').style.visibility = setupStep > 1 ? '' : 'hidden';
  document.getElementById('su-next').textContent = t(['setupStart', 'next', 'next', 'finish', 'goToApp'][setupStep]);
  const onOff = (v) => t(v ? 'btOn' : 'btOff');
  document.getElementById('su-sum').innerHTML = [
    ['language', (st.lang || 'auto') === 'auto' ? `${LANGS.auto()} · ${LANGS[S.lang] ? LANGS[S.lang]() : S.lang}` : LANGS[st.lang]()],
    ['theme', t(THEMES[st.theme || 'system'])],
    ['autostart', onOff(S.autostart)],
    ['startHidden', onOff(S.autostart && st.start_hidden)],
  ].map(([k, v]) => `<div class="cfg-row"><div class="cfg-tx">${esc(t(k))}</div><span class="val">${esc(v)}</span></div>`).join('');
  // Idioma: "do sistema" marca na lista o idioma que ele resolve (inglês quando o do sistema não tem tradução).
  const auto = (st.lang || 'auto') === 'auto', shown = auto ? S.lang : st.lang;
  document.getElementById('su-auto').classList.toggle('on', auto);
  document.getElementById('su-lang').innerHTML = Object.entries(LANGS).filter(([k]) => k !== 'auto').map(([k, f]) =>
    `<div class="su-li ${shown === k ? 'on' : ''}" role="option" data-on="setupPick|lang|${k}">${esc(f())}</div>`).join('');
  const warn = document.getElementById('su-lang-warn');
  warn.hidden = !(setupStep === 1 && auto && S.sys_supported === false);
  if (!warn.hidden) warn.querySelector('span').textContent = t('langUnsupported', langName(S.sys_locale));
  document.getElementById('su-theme').innerHTML = Object.entries(THEMES).map(([k, label]) =>
    `<div class="su-opt ${(st.theme || 'system') === k ? 'on' : ''}" data-on="setupPick|theme|${k}">`
    + `<div class="su-prev">${k === 'system' ? PREVIEW.light + PREVIEW.dark : PREVIEW[k]}</div>`
    + `<div class="lbl"><span class="dot"></span>${esc(t(label))}</div></div>`).join('');
  document.getElementById('su-autostart').classList.toggle('on', !!S.autostart);
  document.getElementById('su-start_hidden').classList.toggle('on', !!st.start_hidden);
  document.getElementById('su-start_hidden').classList.toggle('dis', !S.autostart);
  placeDots();
}
// Nome do idioma do sistema no idioma do app ("fr_FR" → "francês"); o código, se o navegador não souber.
function langName(code) {
  if (!code) return '?';
  try { return new Intl.DisplayNames([LANG], { type: 'language' }).of(code.replace('_', '-')) || code; } catch (e) { return code; }
}
// Pontinhos no meio exato entre o fim de "Pular" e o começo dos botões (Voltar, ou Próximo na primeira etapa).
function placeDots() {
  const nav = document.querySelector('#setup .su-nav'), dots = nav.querySelector('.su-dots');
  const skip = nav.querySelector('.su-skip'), back = document.getElementById('su-back'), next = document.getElementById('su-next');
  const first = back.style.visibility === 'hidden' ? next : back;
  const mid = (skip.offsetLeft + skip.offsetWidth + first.offsetLeft) / 2;
  dots.style.left = (mid - dots.offsetWidth / 2) + 'px';
}
function setupPick(key, value) {
  invoke('set_settings', { patch: { [key]: value } }).catch(toast);
  if (!T) { S.settings[key] = value; if (key === 'lang') setState({ ...S, lang: value === 'auto' ? 'pt' : value }); applyTheme(); renderSetup(); }
}
function setupGo(d) {
  if (setupStep + d > SETUP_DONE) return finishSetup();
  setupStep = Math.max(0, setupStep + d);
  // Chegou à conclusão: já grava setup_done (fechar a janela aqui não traz o assistente de volta),
  // e force o mantém na tela até "Ir para o app".
  if (setupStep === SETUP_DONE) { document.getElementById('setup').dataset.force = '1'; invoke('finish_setup').catch(() => {}); }
  renderSetup();
  const page = document.querySelector('#setup .su-page.on');
  anim(page, [{ opacity: 0, translate: `${d * 40}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: EASE_IN });
}
function finishSetup() {
  const box = document.getElementById('setup');
  const done = () => { delete box.dataset.force; S.setup_done = true; box.hidden = true; };
  const a = anim(box, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: EASE_OUT, fill: 'forwards' });
  if (a) a.onfinish = () => { done(); a.cancel(); }; else done();
  invoke('finish_setup').catch(() => {});
}

function toggleSetting(key) {
  if (key === 'start_hidden' && !S.autostart) return;
  invoke('set_settings', { patch: { [key]: !S.settings[key] } }).catch(toast);
  if (!T) { S.settings[key] = !S.settings[key]; bindConfig(); }
}
function toggleAutostart() {
  invoke('set_autostart', { enabled: !S.autostart }).catch(toast);
  if (!T) { S.autostart = !S.autostart; bindConfig(); }
}
document.querySelectorAll('[data-corner]').forEach((el) => {
  el.onclick = () => {
    invoke('set_settings', { patch: { overlay_corner: el.dataset.corner } }).catch(toast);
    if (!T) { S.settings.overlay_corner = el.dataset.corner; bindConfig(); }
  };
});
// O número acompanha o arraste; a configuração só é gravada ao soltar.
document.getElementById('opacity').oninput = (e) => { document.getElementById('v-opacity').textContent = e.target.value + '%'; };
document.getElementById('opacity').onchange = (e) => {
  invoke('set_settings', { patch: { overlay_opacity: Number(e.target.value) / 100 } }).catch(toast);
  if (!T) S.settings.overlay_opacity = Number(e.target.value) / 100;
};
function copyCommand() {
  navigator.clipboard.writeText('padstatus --overlay').then(() => toast(t('copied'))).catch(toast);
}
// Ícone genérico no lugar de cada desenho 3D, na mesma posição do canvas (o principal muda com a janela).
function placeNoModel(has3d) {
  document.querySelectorAll('.nomodel').forEach((el) => {
    el.hidden = has3d;
    // Reconhecido, mas sem desenho 3D: não diz que o modelo é desconhecido.
    el.querySelector('span').textContent = t(current && current.kind !== 'generic' ? 'no3d' : 'unknownModel');
    const cv = document.getElementById(el.dataset.for);
    Object.assign(el.style, { left: cv.style.left, top: cv.style.top, width: cv.style.width, height: cv.style.height });
  });
}

// ---------- ações ----------
let toastTimer;
function toast(msg, ms = 2000) {
  const t = document.getElementById('toast');
  t.getAnimations().forEach((a) => a.cancel());
  if (t.style.display !== 'block') anim(t, [{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: EASE_IN });
  t.textContent = String(msg); t.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    const a = anim(t, [{ opacity: 1 }, { opacity: 0, translate: '0 8px' }], { duration: 130, easing: EASE_OUT, fill: 'forwards' });
    const hide = () => { t.style.display = 'none'; t.getAnimations().forEach((x) => x.cancel()); };
    if (a) a.onfinish = hide; else hide();
  }, ms);
}
function vibrate() {
  if (!current.connected) return;
  toast(t('vibrating', current.name));
  invoke('vibrate', { id: current.id }).catch(toast);
}
function toggleConn() { connToggle(current); }
function connToggle(it) {
  if (it.connected) {
    toast(t('disconnecting'));
    invoke('disconnect', { id: it.id }).catch(toast);
  } else if (it.mac) {
    const mac = it.mac;
    withBluetooth(() => {
      toast(t('connecting'), 6000);
      invoke('connect', { mac }).then(() => toast(t('connected'))).catch(toast);
    });
  }
}
function forgetCurrent() {
  if (!current.id) return;
  const id = current.id;
  dialog({ title: t('forgetPad'), text: t('forgetConfirm', current.name), warn: true, actions: [
    { label: t('cancel') },
    { label: t('forgetPad'), kind: 'danger', run: () => invoke('forget', { id }).then(() => { currentId = null; openList(); refresh(); }) }] });
}
// ---------- Parear controle ----------
// Modal de busca: radar animado, o passo atual do núcleo ("pair-status") e o resultado ("pair-done").
// O nome vem direto quando é marca (o t() devolve a própria chave se não houver tradução).
const PAIR_HELP = [
  { name: 'DualShock 4 (PS4)', how: 'pairHelpDs4' },
  { name: 'DualSense (PS5)', how: 'pairHelpDs5' },
  { name: 'Xbox One / Series', how: 'pairHelpXbox' },
  { name: 'Switch Pro / Joy-Con', how: 'pairHelpSwitch' },
  { name: 'pairHelpOtherName', how: 'pairHelpOther' },
];
let pairing = false, pairPicked = false, pairOthers = false, pairList = [];
const pairHelpLink = () => ({ label: t('pairHelpLink'), on: 'openPairHelp' });

function pairNew() {
  // Sem pareamento pelo app, o sistema pareia; depois o controle aparece aqui sozinho.
  if (!has('bt_pairing')) { openBtSettings().catch(toast); toast(t('pairInSystem'), 8000); return; }
  withBluetooth(startPairing);
}
function startPairing() {
  pairing = true; pairPicked = false; pairOthers = false; pairList = [];
  dialog({ title: t('pairTitle'), text: t('pairWaiting'), radar: 'search', link: pairHelpLink(), onClose: cancelPairing,
    actions: [{ label: t('pairCancel') }] });
  invoke('pair_new').catch((e) => pairDone({ ok: false, message: String(e) }));
}
function cancelPairing() {
  if (!pairing) return;
  pairing = false;
  invoke('pair_cancel').catch(() => {});
}
function pairStatus(msg) { if (pairing && pairPicked) document.getElementById('dlg-text').textContent = msg; }
// Lista ao vivo da busca ("pair-found"): nada é pareado sem a escolha do usuário.
const PAIR_KIND = { ds5: 'DualSense', ds4: 'DualShock 4', xbox: 'Xbox', switch: 'Switch Pro', 'joycon-l': 'Joy-Con (L)', 'joycon-r': 'Joy-Con (R)' };
const pairSignal = (rssi) => (rssi >= -60 ? [3, 'pairNear'] : rssi >= -75 ? [2, 'pairMid'] : [1, 'pairFar']);
function pairFound(list) {
  if (!pairing || pairPicked) return;
  pairList = list;
  const pads = list.filter((d) => d.pad), others = list.length - pads.length;
  const shown = pairOthers ? list : pads;
  const box = document.getElementById('dlg-list');
  document.getElementById('dlg-text').textContent = shown.length ? t('pairChoose') : others ? t('pairOnlyOthers') : t('pairWaiting');
  box.hidden = !list.length;
  const names = shown.map((d) => d.name);
  const twins = names.some((n, i) => names.indexOf(n) !== i);
  const row = (d) => {
    const [bars, word] = pairSignal(d.rssi);
    const kind = d.pad ? PAIR_KIND[d.kind] || t('pairKindPad') : t('pairKindOther');
    return `<div class="pl-row"><div class="pl-ic"><svg viewBox="0 0 24 24"><use href="#ic-gamepad"/></svg></div>`
      + `<div class="pl-tx"><b>${esc(d.name || d.mac)}</b><span>${esc(kind)} · ${esc(t('pairEnd', d.mac.slice(-5)))} · `
      + `<span class="pl-bars">${[1, 2, 3].map((n) => `<i class="${n <= bars ? 'on' : ''}"></i>`).join('')}</span>${esc(t(word))}</span></div>`
      + `<div class="dlg-btn primary" data-on="pickPad|${esc(d.mac)}">${esc(t('pairPick'))}</div></div>`;
  };
  box.innerHTML = (shown.length ? `<div class="pl-head">${esc(t('pairFound', shown.length))}</div>` + shown.map(row).join('') : '')
    + (twins ? `<div class="pl-note">${esc(t('pairTwins'))}</div>` : '')
    + (others ? `<div class="pl-more" data-on="togglePairOthers">${esc(pairOthers ? t('pairHideOthers') : t('pairShowOthers', others))}</div>` : '');
}
function togglePairOthers() { pairOthers = !pairOthers; pairFound(pairList); }
function pickPad(mac) {
  if (!pairing || pairPicked) return;
  pairPicked = true;
  const d = pairList.find((x) => x.mac === mac);
  document.getElementById('dlg-list').hidden = true;
  document.getElementById('dlg-text').textContent = '…';
  if (d) document.getElementById('dlg-title').textContent = d.name || d.mac;
  invoke('pair_pick', { mac }).catch((e) => pairDone({ ok: false, message: String(e) }));
}
function pairDone({ ok, message }) {
  if (!pairing) return;
  pairing = false;
  dialog({ title: ok ? t('pairOk') : t('pairTitle'), text: message, radar: 'done', link: ok ? null : pairHelpLink(),
    actions: ok ? [{ label: t('close'), kind: 'primary' }]
      : [{ label: t('close') }, { label: t('pairRetry'), kind: 'primary', stay: true, run: startPairing }] });
}
// Segundo modal, por cima do de busca (que continua procurando por baixo).
function openPairHelp() {
  document.getElementById('dlg2-title').textContent = t('pairHelpTitle');
  document.getElementById('dlg2-close').textContent = t('close');
  document.getElementById('dlg2-body').innerHTML = PAIR_HELP
    .map(({ name, how }) => `<div class="ph-row"><b>${esc(t(name))}</b><span>${esc(t(how))}</span></div>`).join('');
  const box = document.getElementById('dlg2');
  box.hidden = false;
  anim(box.querySelector('.dlg-card'), [{ opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1 }], { duration: 200, easing: EASE_IN });
}
function closePairHelp() { document.getElementById('dlg2').hidden = true; }

// ---------- card de aviso ----------
// actions: [{ label, kind: 'primary' | 'danger' | undefined, run, stay }]. run pode devolver uma promessa:
// o botão fica esperando e o card só fecha quando ela termina bem (com stay, o card fica aberto).
// radar: 'search' | 'done' mostra o radar de busca; link: { label, on } põe um link abaixo do texto;
// onClose roda uma vez quando o card fecha. Chamar de novo com o card aberto só troca o conteúdo.
let dialogOnClose = null;
function dialog({ title, text, warn, radar, link, onClose, actions }) {
  const box = document.getElementById('dlg'), wasOpen = !box.hidden;
  dialogOnClose = onClose || null;
  const radarEl = document.getElementById('dlg-radar');
  radarEl.hidden = !radar;
  radarEl.classList.toggle('done', radar === 'done');
  document.getElementById('dlg-list').hidden = true;
  const linkEl = document.getElementById('dlg-link');
  linkEl.hidden = !link;
  if (link) { linkEl.textContent = link.label; linkEl.dataset.on = link.on; }
  box.querySelector('.dlg-card').classList.toggle('alert', !!warn);
  document.getElementById('dlg-title').textContent = title;
  document.getElementById('dlg-text').textContent = text;
  const row = document.getElementById('dlg-actions');
  row.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('div');
    b.className = 'dlg-btn' + (a.kind ? ' ' + a.kind : '');
    b.textContent = a.label;
    b.onclick = async () => {
      if (!a.run) return closeDialog();
      if (a.stay) return a.run();
      b.classList.add('busy');
      try { await a.run(); closeDialog(); } catch (e) { toast(e, 4000); } finally { b.classList.remove('busy'); }
    };
    row.appendChild(b);
  }
  box.hidden = false;
  if (wasOpen) return;
  anim(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
  anim(box.querySelector('.dlg-card'), [{ opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1 }], { duration: 200, easing: EASE_IN });
}
function closeDialog() {
  document.getElementById('dlg').hidden = true;
  const onClose = dialogOnClose;
  dialogOnClose = null;
  if (onClose) onClose();
}
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('dlg2').hidden) closePairHelp(); else closeDialog();
});

// ---------- Atualizações ----------
// O núcleo consulta o latest.json da última Release no GitHub. Ao abrir, a busca é silenciosa e só
// avisa quando há versão nova; o botão em Configurações › Sobre busca de novo ou instala.
let updVersion = null;
function setUpdate(text, btn, primary) {
  document.getElementById('upd-status').textContent = text;
  const b = document.getElementById('upd-btn');
  b.textContent = btn;
  b.classList.toggle('primary', !!primary);
}
async function checkUpdate(quiet) {
  if (!quiet) setUpdate(t('updChecking'), t('updCheck'));
  try {
    const u = await invoke('check_update');
    updVersion = u ? u.version : null;
    if (u) { setUpdate(t('updAvailable', u.version), t('updInstall'), true); if (quiet) toast(t('updToast', u.version), 8000); }
    else if (!quiet) setUpdate(t('updLatest'), t('updCheck'));
  } catch (e) {
    if (!quiet) setUpdate(t('updFailed', e), t('updCheck'));
  }
}
async function updateAction() {
  if (!updVersion) return checkUpdate(false);
  const b = document.getElementById('upd-btn');
  b.classList.add('busy');
  setUpdate(t('updInstalling'), t('updInstall'), true);
  try { await invoke('install_update'); } catch (e) { setUpdate(t('updFailed', e), t('updInstall'), true); } finally { b.classList.remove('busy'); }
}

// ---------- Bluetooth ----------
const openBtSettings = () => invoke('open_bt_settings');
async function turnBluetoothOn() {
  toast(t('btTurningOn'), 6000);
  await invoke('set_bluetooth', { on: true });
  toast(t('btTurnedOn'));
}
// Parear e conectar precisam do Bluetooth: desligado, aparece o card no lugar do erro, e depois de
// ligar a ação continua sozinha.
function withBluetooth(then) {
  if (!T || S.bluetooth === 'on') return then();
  btCard(then);
}
function btCard(then) {
  const st = S.bluetooth;
  if (st === 'blocked') {
    dialog({ title: t('btBlockedTitle'), text: t('btBlockedText'), actions: [
      { label: t('btOpenSettings'), run: openBtSettings }, { label: t('close'), kind: 'primary' }] });
  } else if (st === 'none') {
    dialog({ title: t('btNoneTitle'), text: t('btNoneText'), actions: [{ label: t('close'), kind: 'primary' }] });
  } else {
    dialog({ title: t('btOffTitle'), text: t('btOffText'), actions: [
      { label: t('cancel') },
      { label: t('btOpenSettings'), run: openBtSettings },
      { label: t('btTurnOn'), kind: 'primary', run: async () => { await turnBluetoothOn(); if (then) setTimeout(then, 0); } }] });
  }
}
// Interruptor das Configurações. Desligar derruba todos os aparelhos Bluetooth do PC: confirma antes.
function toggleBluetooth() {
  if (!has('bt_power')) return openBtSettings().catch(toast);
  const st = S.bluetooth;
  if (st === 'on') {
    dialog({ title: t('btOffConfirmTitle'), text: t('btOffConfirmText'), warn: true, actions: [
      { label: t('cancel') },
      { label: t('btTurnOff'), kind: 'danger', run: () => invoke('set_bluetooth', { on: false }) }] });
  } else if (st === 'off') {
    turnBluetoothOn().catch((e) => toast(e, 4000));
  } else {
    btCard(null);
  }
}

// ---------- eventos do núcleo ----------
if (T) {
  T.event.listen('state', (e) => { setState(e.payload); refresh(); });
  T.event.listen('pad-button', ({ payload: { id, button, pressed } }) => {
    if (id !== currentId) return;
    const group = (CANON[current.kind] || {})[button];
    if (group) Object.values(pads).forEach((p) => p.hold(group, pressed));
    // Controle genérico: o nome neutro do botão aparece também no texto embaixo do desenho.
    if ((current.kind === 'generic' || !MODELS[current.kind]) && pressed) document.querySelectorAll('[data-readout]').forEach((el) => { el.textContent = t('recognized', SHORT(current.kind)[button] || button); });
    if (pressed) held.add(button); else held.delete(button);
    trackHold(button, pressed);
    if (pressed && view === 'alertas' && watching()) dpad(button);
  });
  T.event.listen('pad-stick', ({ payload: { id, side, x, y } }) => {
    if (id !== currentId) return;
    driftInput(side, x, y);
    // O desenho 3D ignora o tremido perto do centro (os valores chegam crus, para a aba Drift).
    const still = Math.hypot(x, y) < 0.08;
    Object.values(pads).forEach((p) => p.stick(side, still ? 0 : x, still ? 0 : y));
  });
  T.event.listen('pad-trigger', ({ payload: { id, side, value } }) => {
    if (id !== currentId) return;
    document.getElementById(side === 'l2' ? 'l2v' : 'r2v').textContent = Math.round(value * 100) + '%';
    Object.values(pads).forEach((p) => p.trigger(side, value));
    driftTrigger(side, value);
  });
  T.event.listen('pair-status', (e) => (pairing ? pairStatus(e.payload) : toast(e.payload, 10500)));
  T.event.listen('pair-found', (e) => pairFound(e.payload));
  T.event.listen('pair-done', (e) => pairDone(e.payload)); // a conexão repete o aviso a cada 10 s enquanto espera o PS
  // Atualiza "há X min" mesmo sem mudança no núcleo.
  setInterval(() => { if (view === 'controles' || view === 'detalhes') { sideList(); bind(); } }, 30000);
} else {
  // Aberto fora do app (navegador): dados de exemplo para conferir as telas.
  const t = nowS();
  S.controllers = [
    { id: 'A', name: 'DualSense', kind: 'ds5', bus: 'usb', mac: null, pct: 60, status: 'charging', approx: false, suspect: false, since: t - 4320, input_ok: true, rumble: true, light: true },
    { id: 'B', name: 'DualShock 4', kind: 'ds4', bus: 'bluetooth', mac: 'AA:BB:CC:00:11:22', pct: 100, status: 'discharging', approx: false, suspect: true, since: t - 600, input_ok: true, rumble: true, light: true },
    { id: 'F', name: 'Controle Pro do Switch', kind: 'switch', bus: 'bluetooth', mac: 'AA:BB:CC:99:AA:BB', pct: 80, status: 'discharging', approx: true, suspect: false, since: t - 900, input_ok: true, rumble: true, light: false },
    { id: 'G', name: 'Joy-Con (L)', kind: 'joycon-l', bus: 'bluetooth', mac: 'AA:BB:CC:DD:EE:01', pct: 55, status: 'discharging', approx: true, suspect: false, since: t - 1200, input_ok: true, rumble: true, light: false },
    { id: 'H', name: 'Joy-Con (R)', kind: 'joycon-r', bus: 'bluetooth', mac: 'AA:BB:CC:DD:EE:02', pct: 20, status: 'discharging', approx: true, suspect: false, since: t - 1200, input_ok: true, rumble: true, light: false },
    { id: 'E', name: '8BitDo Pro 2', kind: 'generic', bus: 'bluetooth', mac: 'AA:BB:CC:66:77:88', pct: null, status: 'none', approx: false, suspect: false, since: t - 300, input_ok: true, rumble: true, light: false, nobat: '8bitdo' },
  ];
  S.history = [
    { id: 'C', name: 'Controle Xbox', kind: 'xbox', bus: 'usb', mac: 'AA:BB:CC:33:44:55', last_seen: t - 3 * 86400, last_pct: 40, bluetooth: true },
    { id: 'D', name: 'USB Gamepad', kind: 'generic', bus: 'usb', mac: null, last_seen: t - 7200, last_pct: null, bluetooth: false },
  ];
  S.samples = { A: Array.from({ length: 40 }, (_, i) => [t - (40 - i) * 500, Math.min(100, 20 + i * 2)]) };
}

// Estado novo do núcleo; se o idioma mudou, os textos fixos e as abas são refeitos.
function setState(s) {
  const lang = s.lang || 'pt';
  S = s;
  applyTheme();
  // Primeiro estado sem controle conectado: começa no Início. Aberto assim, o primeiro controle que chegar o substitui.
  if (!booted) { booted = true; if (!S.controllers.length) { homeOpen = true; homeAuto = true; } else listOpen = true; }
  else if (homeAuto && homeOpen && S.controllers.length) { homeOpen = false; homeAuto = false; listOpen = true; }
  if (lang !== LANG) {
    LANG = lang; labelsKind = null;
    applyI18n(); applyLines(); renderTabs(view);
    document.querySelectorAll('[data-tabs]').forEach((box) => moveInd(box, view));
  }
}

applyI18n();
applyTheme();
driftReset();
fit();
go('controles');
document.querySelectorAll('canvas.pad3d').forEach((c) => { pads[c.id] = new Pad3D(c); });
applyLines();
pads['cv-main'].afterRender = drawMain;
pads['cv-map'].afterRender = drawMap;
if (T) {
  // Depois do primeiro desenho (com os modelos 3D carregados), a tela de carregamento dá lugar à janela.
  invoke('get_state').then((s) => { setState(s); return refresh(); }).then(warmUp).finally(() => invoke('ui_ready').catch(() => {}));
  setTimeout(() => checkUpdate(true), 5000);
  T.app.getVersion().then((v) => { document.getElementById('app-version').textContent = t('version', v); document.getElementById('cred-ver').textContent = t('versionN', v); });
} else refresh();
(function loop() { if (homePad && homeOpen && !document.getElementById('home-a').hidden) homePad.tick();
  Object.values(pads).forEach((p) => p.tick()); if (view === 'drift') driftFrame(); requestAnimationFrame(loop); })();
