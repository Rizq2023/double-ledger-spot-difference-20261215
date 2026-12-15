// THE DOUBLE LEDGER — a spot-the-difference atlas, handed in whole.
//
// The game itself is one static page under game/ (canvas only, drawn
// procedurally, no network). This entrypoint does the handing-in:
// it stages game/ and screenshots/ into the output directory and
// writes dossier.json through the vendored make.fun library, so the
// judge sees the same files a player opens in desktop Chrome.
//
// Local run, the way the grader runs it:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const faults: string[] = [];
if (!existsSync(join(root, 'game', 'index.html'))) faults.push('game/index.html is missing');
if (!existsSync(join(root, 'vendor', 'makefun-game.ts'))) faults.push('vendor/makefun-game.ts is missing');

const shotDir = join(root, 'screenshots');
const shots = existsSync(shotDir) ? readdirSync(shotDir).filter((n) => !n.startsWith('.')).sort() : [];
if (shots.length < 3 || shots.length > 4) faults.push(`screenshots/ holds ${shots.length} files, the bounty wants 3 or 4`);
for (const name of shots) {
  if (!/\.(png|jpe?g)$/i.test(name)) faults.push(`screenshots/${name} is not a PNG or JPEG`);
  if (name !== name.trim() || /\s/.test(name)) {
    faults.push(`screenshots/${JSON.stringify(name)} carries whitespace; rename it so the cover order stays obvious`);
  }
  const size = statSync(join(shotDir, name)).size;
  if (size > 262144) faults.push(`screenshots/${name} is ${size} bytes, over the 256 KiB cap`);
  if (size === 0) faults.push(`screenshots/${name} is empty; a blank render proves nothing`);
}
const cover = shots[0];
if (cover && !cover.startsWith('1-')) {
  faults.push(`first screenshot by name is ${cover}; the cover should sort first as 1-...`);
}
if (faults.length) {
  console.error('THE DOUBLE LEDGER cannot be handed in yet:');
  for (const f of faults) console.error('  - ' + f);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(root, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(shotDir, join(out, 'screenshots'), { recursive: true });

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  // Read back what landed on disk: a dossier that does not parse, lost
  // the cover screenshot, or differs from the built bytes is worse
  // than no dossier, because the gate rebuilds and compares it.
  const written = readFileSync(join(out, 'dossier.json'));
  if (!written.equals(Buffer.from(dossier))) {
    console.error('dossier.json read-back differs from what buildDossier produced');
    process.exit(1);
  }
  JSON.parse(written.toString('utf8'));
  const stagedShots = readdirSync(join(out, 'screenshots')).sort();
  if (stagedShots.join(',') !== shots.join(',')) {
    console.error(`staged screenshots (${stagedShots}) do not match the repo (${shots})`);
    process.exit(1);
  }
  if (!existsSync(join(out, 'game', 'index.html'))) {
    console.error('staged output is missing game/index.html');
    process.exit(1);
  }
  console.log(`THE DOUBLE LEDGER staged: game/ + ${shots.length} screenshots (${shots.join(', ')}), dossier.json ${written.length} bytes, read-back verified.`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error('buildDossier refused this entry: ' + err.message);
    process.exit(1);
  }
  throw err;
}
