// npm run art:emoji: turns the Blender renders (art/blender/emoji3d.py) into
// the small face pictures the game loads. Each face sits on its state's ring
// (the colours in art/source/emoji-faces.mjs STATES), so sick, kept safe,
// protected and cured read at a glance even at play size.
//
//   python3 art/blender/emoji3d.py art/blender/renders 320
//   node scripts/make-emoji-faces.mjs art/blender/renders
//
// Writes src/assets/emoji/<personality>/<state>-<frame>.webp, 256 px.
import { mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { STATES, FRAMES, PERSONALITIES } from '../art/source/emoji-faces.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const EMOJI_PX = 256;
export const FACE_SHARE = 0.97;

function shade(hex, t) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t));
    return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

export function ringSvg(state, size = EMOJI_PX) {
    const ring = STATES[state].ring;
    const h = size / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${h}" cy="${h}" r="${h - 1}" fill="${ring}"/><circle cx="${h}" cy="${h}" r="${h * 0.9}" fill="${shade(ring, 0.3)}"/></svg>`;
}

export async function facePicture(renderFile, state, size = EMOJI_PX) {
    const face = await sharp(renderFile).resize(Math.round(size * FACE_SHARE)).toBuffer();
    return sharp(Buffer.from(ringSvg(state, size))).composite([{ input: face, gravity: 'center' }]).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toBuffer();
}

async function main() {
    const from = process.argv[2] || join(root, 'art/blender/renders');
    let n = 0;
    let bytes = 0;
    for (const p of PERSONALITIES) {
        for (const [state, frames] of Object.entries(FRAMES)) {
            for (const frame of frames) {
                const src = join(from, p, `${state}-${frame}.png`);
                if (!existsSync(src)) throw new Error(`missing render ${src}`);
                const out = join(root, 'src/assets/emoji', p, `${state}-${frame}.webp`);
                mkdirSync(dirname(out), { recursive: true });
                const buf = await facePicture(src, state);
                await sharp(buf).toFile(out);
                n++;
                bytes += buf.length;
            }
        }
    }
    console.log(`Wrote ${n} faces, ${(bytes / 1024 / 1024).toFixed(2)} MB`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
