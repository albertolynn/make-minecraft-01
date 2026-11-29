// Hand in Skyroot Isles (Node 22, standard library only): copy the static game/ folder and
// screenshots/ beside this file into MAKEFUN_OUTPUT_DIR (or /output), then write dossier.json
// with the vendored make.fun library.
//
//   node serve.ts                 play it at http://localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const shots = join(here, 'screenshots');

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });

const images = existsSync(shots)
  ? readdirSync(shots).filter((name) => /\.(png|jpe?g|webp|gif)$/i.test(name))
  : [];

if (images.length === 0) {
  console.error('main.ts: screenshots/ has no image. Add 3 or 4 PNG or JPEG screenshots of the game,');
  console.error('the first by name being the cover, then run this again.');
  process.exitCode = 1;
} else {
  cpSync(shots, join(out, 'screenshots'), { recursive: true });
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, {
      text_max_bytes: 163840,
      screenshots: { max: 4, max_bytes: 262144 },
      game_max_files: 993,
      game_max_bytes: 50331648,
      game_path_max_bytes: 1000,
    }),
  );
  console.log(`dossier written to ${join(out, 'dossier.json')}`);
}
