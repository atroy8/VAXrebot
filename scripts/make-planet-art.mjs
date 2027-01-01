// npm run art:planets: turns the Blender planet renders
// (art/blender/planets3d.py) into the WebP pictures the game loads.
//
//   python3 art/blender/planets3d.py art/blender/planet-renders 2048
//   node scripts/make-planet-art.mjs art/blender/planet-renders
//
// Writes src/assets/planets/<id>-surface.webp (2048 x 1024) and
// <id>-clouds.webp (1024 x 512, with a clear background).
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const IDS = ['mizuho', 'hanabi', 'tsukimi', 'kumoji', 'sango', 'yukimi', 'hotaru', 'kaminari'];
const from = process.argv[2] || join(root, 'art/blender/planet-renders');
const out = join(root, 'src/assets/planets');
mkdirSync(out, { recursive: true });
let bytes = 0;
for (const id of IDS) {
    for (const [kind, w, opts] of [['surface', 2048, { quality: 84, effort: 6 }], ['clouds', 1024, { quality: 80, alphaQuality: 80, effort: 6 }]]) {
        const src = join(from, `${id}-${kind}.png`);
        if (!existsSync(src)) throw new Error(`missing render ${src}`);
        const info = await sharp(src).resize(w, w / 2).webp(opts).toFile(join(out, `${id}-${kind}.webp`));
        bytes += info.size;
    }
}
console.log(`Wrote ${IDS.length * 2} planet pictures, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
