// Copia o jogo (public/, já com o game.bundle.js) para dentro do APK (assets/www).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'android/app/src/main/assets/www');

if (!fs.existsSync(path.join(root, 'public/game.bundle.js'))) throw new Error('Rode "npm run bundle" antes');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
console.log('Assets do APK prontos em', path.relative(root, out));
