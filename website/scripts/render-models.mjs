// Renders the app's 3D models into public/shots/*.{avif,webp} (the compatibility cards): npm run shots
// Uses the running `next dev` (port 5180) or starts one on 5182, plus a headless Chrome; opens the page with
// ?render-models, saves the images and stops what it started. Run again when the models in app/ui/models or app/ui/parts3d.js change.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const models = join(root, 'public', 'models');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms, what) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(500)) { try { const v = await f(); if (v) return v; } catch {} } throw new Error(`timeout: ${what}`); };

mkdirSync(models, { recursive: true });
for (const f of ['ds4.glb', 'ds5.bin', 'xbox.bin', '../parts3d.js']) cpSync(join(root, '..', 'app', 'ui', 'models', f), join(models, f.replace('../', '')));
const profile = mkdtempSync(join(tmpdir(), 'padstatus-shots-'));
// Next allows one dev server per folder: reuse the one on 5180 if it is up.
const running = await fetch('http://localhost:5180/padstatus/').then((r) => r.ok, () => false);
const port = running ? 5180 : 5182;
const next = running ? null : spawn(join(root, 'node_modules', '.bin', 'next'), ['dev', '-p', String(port)], { cwd: root, stdio: 'ignore', detached: true });
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9335', `--user-data-dir=${profile}`, '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', detached: true });
const stop = () => {
  for (const p of [next, chrome]) { try { if (p) process.kill(-p.pid, 'SIGTERM'); } catch {} }
  rmSync(models, { recursive: true, force: true });
  rmSync(profile, { recursive: true, force: true });
};

try {
  const url = `http://localhost:${port}/padstatus/?render-models`;
  await until(async () => (await fetch(url)).ok, 120000, 'next dev');
  const tabs = await until(async () => (await fetch('http://127.0.0.1:9335/json')).json(), 30000, 'chrome');
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.navigate', { url });
  const shots = await until(async () => {
    const r = await send('Runtime.evaluate', { expression: 'window.__shots && Object.keys(window.__shots).length === 9 && window.__shots', returnByValue: true });
    return r.result?.result?.value;
  }, 180000, '3D renders');
  mkdirSync(join(root, 'public', 'shots'), { recursive: true });
  for (const [k, data] of Object.entries(shots)) {
    const img = sharp(Buffer.from(data.split(',')[1], 'base64'));
    await img.clone().avif({ quality: 55, effort: 9 }).toFile(join(root, 'public', 'shots', `${k}.avif`));
    await img.clone().webp({ quality: 82, effort: 6, alphaQuality: 90 }).toFile(join(root, 'public', 'shots', `${k}.webp`));
    console.log(`public/shots/${k}.{avif,webp}`);
  }
} finally {
  stop();
}
process.exit(0);
