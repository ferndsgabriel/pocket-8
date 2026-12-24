// Copia o jogo (public/) e o Three.js para dentro do APK (assets/www).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'android/app/src/main/assets/www');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
for (const f of ['build/three.module.js', 'examples/jsm/environments/RoomEnvironment.js']) {
  const dest = path.join(out, 'three', f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(root, 'node_modules/three', f), dest);
}
console.log('Assets do APK prontos em', path.relative(root, out));
