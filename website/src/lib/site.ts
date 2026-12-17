export const VERSION = '0.2.0';
export const BASE = '/padstatus';
// TODO: real GitHub user once the repository exists.
export const REPO = 'https://github.com/<usuario>/padstatus';
export const RELEASES = `${REPO}/releases/latest`;
export const RELEASES_ALL = `${REPO}/releases`;
export const ISSUES = `${REPO}/issues`;
// Placeholder: full credits list (README section or a page) comes later.
export const CREDITS = `${REPO}#credits`;
export const PORTFOLIO = '/';
// Pending: say "free and open source" only once the repository has a license.
export const LICENSE_READY = false;

export const asset = (p: string) => `${BASE}${p}`;

// "In use" section: three moments with the app, one drawn picture each (no real game, no console buttons).
export const IN_USE = [
  { step: 'Before you play', title: 'Pair it from the window', text: 'Turn on a new controller and pair it over Bluetooth inside PadStatus. No root, no terminal.' },
  { step: 'Mid-game', title: 'Check it without alt-tab', text: "Press your shortcut: every controller's charge shows over the game, then the panel closes on its own." },
  { step: 'Between matches', title: 'Warned before the next one', text: 'A notification when one runs low, with time to charge it or grab the other controller.' },
];
export const IN_USE_NOTE = 'Keep your eyes on the game. PadStatus keeps an eye on the battery.';
