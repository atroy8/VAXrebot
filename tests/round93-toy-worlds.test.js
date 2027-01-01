import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { existsSync, readFileSync } from 'node:fs';
import { PLANETS } from '../src/config/solar-system.js';
import { TOY_WORLDS } from '../src/config/toy-worlds.js';
import { plan } from '../scripts/make-toy-planets.mjs';

// Round 93 (Adam's mock-up page): the toy worlds keep every level stop, the
// road and the prize boxes on land, so nothing the player taps sits in the sea.
async function landAt(id) {
    const { data, info } = await sharp(`src/assets/planets/${id}-land.png`).raw().toBuffer({ resolveWithObject: true });
    return (d) => {
        const u = ((Math.atan2(d.z, -d.x) / (2 * Math.PI)) + 1) % 1;
        const v = Math.acos(Math.max(-1, Math.min(1, d.y))) / Math.PI;
        const x = Math.min(info.width - 1, Math.floor(u * info.width)), y = Math.min(info.height - 1, Math.floor(v * info.height));
        return data[(y * info.width + x) * info.channels] / 255;
    };
}

describe('Round 93: toy worlds', () => {
    it('every planet has a toy world with its pictures', () => {
        for (const p of PLANETS) {
            expect(TOY_WORLDS[p.regionId]).toBeTruthy();
            for (const f of ['toy.webp', 'land.png', 'props.json']) expect(existsSync(`src/assets/planets/${p.regionId}-${f}`)).toBe(true);
        }
    });
    it('stops, the road and prize boxes stand on land', async () => {
        for (const [pi, p] of PLANETS.entries()) {
            const land = await landAt(p.regionId);
            for (const [d] of plan(pi).keep) expect(land(d)).toBeGreaterThan(0.8);
        }
    });
    it('marks one land flag per village site', () => {
        for (const [pi, p] of PLANETS.entries()) {
            const props = JSON.parse(readFileSync(`src/assets/planets/${p.regionId}-props.json`, 'utf8'));
            expect(props.siteLand.length).toBe(plan(pi).sites.length);
        }
    });
});
