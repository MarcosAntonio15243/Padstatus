// Copies Figtree from the app so the site never drifts from it. The 3D models are copied only by render-models.mjs.
import { cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ui = join(root, '..', 'app', 'ui');
cpSync(join(ui, 'fonts'), join(root, 'src', 'fonts'), { recursive: true });
