// Round 93 (Adam, January 1, 2027: "Planets should look like this", his
// Pale Blue Dot mock-up page, Toy style). Every planet is a little plastic
// toy world: land raised above a glossy sea with soft round coasts, shallow
// water round the shores, two greens or the world's own colours, ice at the
// poles, cone mountains with snow caps, cone trees and puffy clouds.
//
// Each world keeps the feel of its name. These are invented, lived-in
// worlds, not copies of Earth. Pure data and pure maths, shared by the
// picture maker (scripts/make-toy-planets.mjs) and the tests. The level road,
// the stops, the prize boxes and the villages always stand on land.

export const TOY_WORLDS = Object.freeze({
    // A gentle ocean world of island towns.
    mizuho: { seed: 11, level: 0.6, scale: 2.6, sea: '#1f8fd0', shallow: '#48b9dd', beach: '#ffe3a1', land: '#74c05a', forest: '#3fa35a', desert: null, cap: 0.94, tree: '#23804c', peak: '#a9826c', trees: 150, peaks: 14, clouds: 14, cloud: '#ffffff' },
    // Festival planet: warm amber meadows, red and orange groves.
    hanabi: { seed: 23, level: 0.5, scale: 2.0, sea: '#159fb2', shallow: '#62d6cf', beach: '#ffd9a0', land: '#ffb45c', forest: '#f7834a', desert: '#ffd27a', cap: 0.95, tree: '#e0563a', peak: '#b0654a', trees: 160, peaks: 18, clouds: 11, cloud: '#fff6f0' },
    // Moon-watching world: mint hills, lavender plains, a deep blue sea.
    tsukimi: { seed: 37, level: 0.53, scale: 2.2, sea: '#3d5bd9', shallow: '#7f9cf5', beach: '#efe6ff', land: '#9fdcc8', forest: '#5fb8a0', desert: '#c9b8f0', cap: 0.92, tree: '#3f9c86', peak: '#8a7fb8', trees: 130, peaks: 20, clouds: 12, cloud: '#f6f3ff', moons: 3 },
    // Cloud cities above a golden sea.
    kumoji: { seed: 41, level: 0.56, scale: 2.4, sea: '#eea12e', shallow: '#ffd36b', beach: '#fff1c2', land: '#8fd694', forest: '#4fae6a', desert: null, cap: 0.94, tree: '#2f8f55', peak: '#c08a5a', trees: 120, peaks: 12, clouds: 26, cloud: '#ffffff' },
    // Coral reef world: everyone lives by the water.
    sango: { seed: 53, level: 0.62, scale: 2.8, sea: '#0f9fc4', shallow: '#3fe0d0', beach: '#fff0c2', land: '#9ee06b', forest: '#4cbf62', desert: null, reef: '#ff86ad', cap: 0.95, tree: '#2f9a4d', peak: '#b08a6a', trees: 130, peaks: 8, clouds: 13, cloud: '#ffffff' },
    // A snow world of crowded warm domes.
    yukimi: { seed: 67, level: 0.5, scale: 2.2, sea: '#2f7ad8', shallow: '#7cc3f0', beach: '#eef6ff', land: '#d8eaf6', forest: '#8cc7a8', desert: null, cap: 0.74, tree: '#2f7d5c', peak: '#b9c9dc', trees: 110, peaks: 26, clouds: 14, cloud: '#ffffff' },
    // Firefly forests and glowing night markets.
    hotaru: { seed: 71, level: 0.48, scale: 2.3, sea: '#15746e', shallow: '#2bb09a', beach: '#e6d98f', land: '#4fb35a', forest: '#22803f', desert: null, cap: 0.95, tree: '#1b6b38', peak: '#6f7a52', trees: 230, peaks: 10, clouds: 10, cloud: '#effff0', glow: '#fff27a' },
    // Storm world: slate hills, dark seas, heavy grey clouds.
    kaminari: { seed: 83, level: 0.52, scale: 2.1, sea: '#4447a8', shallow: '#6d70d8', beach: '#d9c7a6', land: '#8aa17a', forest: '#5d7a5a', desert: '#9c8aa8', cap: 0.93, tree: '#46624a', peak: '#6b5a7a', trees: 120, peaks: 24, clouds: 24, cloud: '#c6cadb' },
});

export const SEA_DEPTH = 0.028; // how far the sea sits below the land, in planet radii
export const HILL_HEIGHT = 0.014;
export const CLOUD_HEIGHT = 1.075;
// How far round the road, stops and prize boxes the land reaches (radians).
export const KEEP_LAND = Object.freeze({ road: 0.085, stop: 0.14, chest: 0.11 });

const fract = (v) => v - Math.floor(v);
const hash = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
export function valueNoise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const f = (v) => v * v * (3 - 2 * v);
    const u = f(x - i), v = f(y - j), w = f(z - k);
    let s = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) s += hash(i + a, j + b, k + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
    return s;
}
export function fbm(x, y, z, octaves = 4) {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
        s += amp * valueNoise(x * f + o * 17.3, y * f + o * 5.1, z * f + o * 9.7);
        norm += amp;
        amp *= 0.5;
        f *= 2.03;
    }
    return s / norm;
}
export const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// Equirectangular texel to a direction, the same way three.js wraps a
// picture round a SphereGeometry.
export function texelDir(u, v) {
    const phi = u * Math.PI * 2;
    const theta = v * Math.PI;
    return { x: -Math.cos(phi) * Math.sin(theta), y: Math.cos(theta), z: Math.sin(phi) * Math.sin(theta) };
}

// How much a point is land from the noise alone, 0 (deep sea) to 1.
export function wildLand(w, d) {
    const s = w.scale, o = w.seed;
    const n = fbm(d.x * s + o, d.y * s - o * 0.5, d.z * s + o * 0.3, 5);
    return smooth(w.level - 0.07, w.level + 0.07, n);
}
