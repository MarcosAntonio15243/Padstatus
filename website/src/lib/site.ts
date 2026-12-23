export const VERSION = '0.2.0';
export const BASE = '/padstatus';
export const REPO = 'https://github.com/MarcosAntonio15243/Padstatus';
export const RELEASES = `${REPO}/releases/latest`;
export const RELEASES_ALL = `${REPO}/releases`;
// Direct downloads of this version's packages (the names the release pipeline gives them).
const DL = `${REPO}/releases/download/v${VERSION}`;
export const FILES = {
  deb: `${DL}/padstatus_${VERSION}_amd64.deb`,
  rpm: `${DL}/padstatus-${VERSION}-1.x86_64.rpm`,
  appimage: `${DL}/padstatus_${VERSION}_amd64.AppImage`,
  windows: `${DL}/PadStatus_${VERSION}_x64-setup.exe`,
};
export const ISSUES = `${REPO}/issues`;
// Full credits (author, link and license of each 3D model) live in the README.
export const CREDITS = `${REPO}#credits`;
export const LICENSE = `${REPO}/blob/main/LICENSE`;
// Absolute: the landing is also opened straight at padstatus.vercel.app, outside the portfolio.
export const PORTFOLIO = 'https://marcos-antonio-portfolio.vercel.app';
// Canonical address for search engines: the portfolio path, not the padstatus.vercel.app copy.
export const SITE_URL = `${PORTFOLIO}${BASE}/`;
// The repository is GPL-3.0: the site can say "free and open source".
export const LICENSE_READY = true;

export const asset = (p: string) => `${BASE}${p}`;

// "In use" section: three moments with the app, one drawn picture each (no real game, no console buttons).
export const IN_USE = [
  { step: 'Before you play', title: 'Pair it from the window', text: 'Turn on a new controller and pair it over Bluetooth inside PadStatus. No root, no terminal.' },
  { step: 'Mid-game', title: 'Check it without alt-tab', text: "Press your shortcut: every controller's charge shows over the game, then the panel closes on its own." },
  { step: 'Between matches', title: 'Warned before the next one', text: 'A notification when one runs low, with time to charge it or grab the other controller.' },
];
export const IN_USE_NOTE = 'Keep your eyes on the game. PadStatus keeps an eye on the battery.';
