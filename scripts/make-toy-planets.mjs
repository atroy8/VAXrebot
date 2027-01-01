// npm run art:toy-planets: paints each planet as a toy world
// (src/config/toy-worlds.js) and writes what the star map loads:
//   src/assets/planets/<id>-toy.webp    colour, 1024 x 512
//   src/assets/planets/<id>-land.png    red = land, green = hills, 512 x 256
//   src/assets/planets/<id>-props.json  mountains, trees, clouds, glows
// The road, the level stops, the prize boxes and the villages are worked
// out the same way as the star map does, so they always stand on land.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { TOY_WORLDS, KEEP_LAND, HILL_HEIGHT, CLOUD_HEIGHT, fbm, smooth, texelDir, wildLand } from '../src/config/toy-worlds.js';
import { PLANETS } from '../src/config/solar-system.js';
import { journeyStops, scenerySites } from '../src/config/planet-journey.js';
import { windingPath, chestStop } from '../src/ui/globe-math.js';
import { CHESTS } from '../src/config/chests.js';
import { LEVELS } from '../src/config/levels.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/assets/planets');
mkdirSync(out, { recursive: true });
const PER_LEG = 22;
const unit = (p) => { const l = Math.hypot(p.x, p.y, p.z); return { x: p.x / l, y: p.y / l, z: p.z / l }; };
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixC = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// What has to stand on land for one planet, as [unit vector, radius] pairs.
export function keepList(pi) {
    return plan(pi).keep;
}
export function plan(pi) {
    const p = PLANETS[pi];
    const levelIdx = LEVELS.map((l, i) => (l.regionId === p.regionId ? i : -1)).filter((i) => i >= 0);
    const stops = journeyStops(levelIdx.length);
    const path = stops.length > 1 ? windingPath(stops.length > 2 ? [...stops, chestStop(stops, stops.length - 1)] : stops, { perLeg: PER_LEG, wiggle: 0.05, radius: 1.008 }).map(unit) : [];
    const keepClear = [...stops];
    const chests = [];
    for (const c of CHESTS) {
        const local = levelIdx.indexOf(c.afterLevelIndex);
        if (local >= 0) { const s = chestStop(stops, local); keepClear.push(s); chests.push(unit(s)); }
    }
    const sites = scenerySites(stops, { keepClear, road: path, seed: 101 + pi * 7919 });
    const keep = [
        ...path.filter((_, i) => i % 2 === 0).map((d) => [d, KEEP_LAND.road]),
        ...stops.map((d) => [unit(d), KEEP_LAND.stop]),
        ...chests.map((d) => [d, KEEP_LAND.chest]),
    ];
    return { keep, sites };
}

function near(keep, d) {
    // 1 inside the kept land, fading to 0 just past its edge; and the
    // smallest angle to anything kept.
    let inside = 0, closest = Math.PI;
    // A wobbly edge, so kept land reads as coast, not as circles.
    const wob = 0.55 + 1.0 * fbm(d.x * 7 + 3, d.y * 7, d.z * 7 - 3, 2);
    for (const [k, r] of keep) {
        const a = Math.acos(Math.max(-1, Math.min(1, dot(k, d))));
        if (a < closest) closest = a;
        const t = 1 - smooth(r * wob, r * wob + 0.07, a);
        if (t > inside) inside = t;
    }
    return { inside, closest };
}

function worldAt(w, keep, d) {
    const { inside, closest } = near(keep, d);
    const land = Math.max(wildLand(w, d), inside);
    const far = smooth(0.12, 0.22, closest);
    const hill = smooth(0.58, 0.72, fbm(d.x * 3.1 - w.seed, d.y * 3.1, d.z * 3.1 + w.seed, 3)) * smooth(0.8, 1, land) * far;
    return { land, hill, far, closest };
}

function colourAt(w, a, d) {
    const { land, hill } = a;
    const lat = Math.abs(d.y) + (fbm(d.x * 6, d.y * 6 + w.seed, d.z * 6, 2) - 0.5) * 0.12;
    if (lat > w.cap) return rgb('#f6fbff');
    if (land < 0.5) {
        const c = land < 0.28 ? rgb(w.sea) : rgb(w.shallow);
        if (w.reef && land > 0.22 && fbm(d.x * 14 + w.seed, d.y * 14, d.z * 14, 2) > 0.6) return rgb(w.reef);
        return c;
    }
    if (land < 0.62) return rgb(w.beach);
    let c = rgb(w.land);
    if (w.desert && fbm(d.x * 2.2 + 40, d.y * 2.2 - w.seed, d.z * 2.2, 3) > 0.58) c = rgb(w.desert);
    else if (fbm(d.x * 5 + w.seed, d.y * 5, d.z * 5 - 7, 3) > 0.52) c = rgb(w.forest);
    if (hill > 0.5) c = mixC(c, rgb(w.peak), 0.35);
    return c;
}

async function paint(id, pi) {
    const w = TOY_WORLDS[id];
    const { keep, sites } = plan(pi);
    const CW = 1024, CH = 512, LW = 512, LH = 256;
    const col = Buffer.alloc(CW * CH * 3);
    const lnd = Buffer.alloc(LW * LH * 3);
    for (let j = 0; j < LH; j++) for (let i = 0; i < LW; i++) {
        const d = texelDir((i + 0.5) / LW, (j + 0.5) / LH);
        const a = worldAt(w, keep, d);
        const o = (j * LW + i) * 3;
        lnd[o] = Math.round(a.land * 255); lnd[o + 1] = Math.round(a.hill * 255);
    }
    for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
        const d = texelDir((i + 0.5) / CW, (j + 0.5) / CH);
        const c = colourAt(w, worldAt(w, keep, d), d);
        const o = (j * CW + i) * 3;
        col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2];
    }
    await sharp(col, { raw: { width: CW, height: CH, channels: 3 } }).blur(0.6).webp({ quality: 88, effort: 6 }).toFile(join(out, `${id}-toy.webp`));
    await sharp(lnd, { raw: { width: LW, height: LH, channels: 3 } }).blur(1.2).png({ compressionLevel: 9 }).toFile(join(out, `${id}-land.png`));

    // Mountains, trees, clouds and glows, placed on land away from the road.
    const rand = rng(w.seed * 977);
    const pick = (want, test, tries = 20000) => {
        const got = [];
        for (let t = 0; t < tries && got.length < want; t++) {
            const z = rand() * 2 - 1, th = rand() * Math.PI * 2, r = Math.sqrt(1 - z * z);
            const d = { x: r * Math.cos(th), y: z, z: r * Math.sin(th) };
            const a = worldAt(w, keep, d);
            if (Math.abs(d.y) > w.cap - 0.04) continue;
            if (test(a, d)) got.push([d, a]);
        }
        return got;
    };
    const q = (v) => Math.round(v * 1000) / 1000;
    const onGround = (d, a) => [q(d.x), q(d.y), q(d.z), q(1 + a.hill * HILL_HEIGHT)];
    const peaks = pick(w.peaks, (a) => a.land > 0.95 && a.closest > 0.2 && a.hill > 0.3).map(([d, a]) => [...onGround(d, a), q(0.035 + rand() * 0.03)]);
    const trees = pick(Math.round(w.trees * 1.6), (a, d) => a.land > 0.9 && a.closest > 0.1 && a.hill < 0.4 && fbm(d.x * 5 + w.seed, d.y * 5, d.z * 5 - 7, 3) > 0.47, 40000).map(([d, a]) => [...onGround(d, a), q(0.015 + rand() * 0.011)]);
    const clouds = [];
    for (let c = 0; c < w.clouds; c++) {
        const z = rand() * 1.5 - 0.75, th = rand() * Math.PI * 2;
        for (let k = 0; k < 5; k++) {
            const lat = Math.asin(z) + (rand() - 0.5) * 0.08, lon = th + (k - 2) * 0.08;
            const r = Math.cos(lat);
            const s = 0.035 + rand() * 0.035;
            clouds.push([q(r * Math.cos(lon)), q(Math.sin(lat)), q(r * Math.sin(lon)), q(CLOUD_HEIGHT + rand() * 0.008), q(s)]);
        }
    }
    const glows = w.glow ? pick(90, (a) => a.land > 0.9 && a.closest > 0.08).map(([d, a]) => [...onGround(d, a), q(0.006 + rand() * 0.004)]) : [];
    // Villages stand only where there is land (the star map skips the rest).
    const siteLand = sites.map((st) => (worldAt(w, keep, unit(st.pos)).land > 0.7 ? 1 : 0));
    writeFileSync(join(out, `${id}-props.json`), JSON.stringify({ peaks, trees, clouds, glows, siteLand }));
    return { peaks: peaks.length, trees: trees.length, clouds: clouds.length, glows: glows.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    const only = process.argv.slice(2);
    for (const [pi, p] of PLANETS.entries()) {
        if (only.length && !only.includes(p.regionId)) continue;
        const t = Date.now();
        const n = await paint(p.regionId, pi);
        console.log(p.regionId, JSON.stringify(n), `${Date.now() - t} ms`);
    }
}
