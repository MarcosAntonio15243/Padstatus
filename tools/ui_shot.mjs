// Captures the real PadStatus UI (browser preview with sample data), in English, at 2x (light theme unless asked).
// Needs the preview server (`ui` in .claude/launch.json, port 5178) and a headless Chrome:
//   google-chrome --headless=new --remote-debugging-port=9333 --user-data-dir=/tmp/chr about:blank &
// Usage: node tools/ui_shot.mjs <view> <out.png> [width] [height] [controller id] [light|dark]
//   view: controles | detalhes | atalhos | alertas | drift; controller A = DualSense, B = DualShock 4, X = Xbox
import { writeFileSync } from 'node:fs';

const [view = 'atalhos', out = 'shot.png', W = '1200', H = '780', sel = 'A', theme = 'light'] = process.argv.slice(2);
const port = 9333;
// Chrome is started outside: google-chrome --headless=new --remote-debugging-port=9333

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 150; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch (e) { if (i === 149) console.error(e); await sleep(200); }
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 2, mobile: false });
await send('Page.navigate', { url: 'http://localhost:5178/' });
await sleep(2500);
const js = `(async () => {
  const extra = '${sel}' === 'X' ? [{ id: 'X', name: 'Xbox Wireless Controller', kind: 'xbox', bus: 'bluetooth', mac: 'AA:BB:CC:33:44:55', pct: 70, status: 'discharging', approx: false, suspect: false, since: Math.floor(Date.now()/1000) - 600, input_ok: true, rumble: true, light: false }] : [];
  setState(Object.assign({}, S, { lang: 'en', controllers: S.controllers.concat(extra), settings: Object.assign({}, S.settings, { theme: '${theme}' }) }));
  await new Promise(r => setTimeout(r, 800));
  if (typeof renderGrid === 'function') renderGrid();
  await new Promise(r => setTimeout(r, 300));
  document.querySelector('[data-on="select|${sel}"]')?.click();
  await new Promise(r => setTimeout(r, 500));
  if ('${view}' !== 'controles') go('${view}');
  await new Promise(r => setTimeout(r, 2500));
  return view;
})()`;
const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true });
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log('view', r.result?.result?.value, '->', out);
ws.close();
