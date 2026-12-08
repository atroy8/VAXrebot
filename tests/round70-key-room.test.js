// Round 70 playtest fix: opening the Key no longer hides the lowest people.
// The Key is a strip about 110 px tall at the bottom of the web. Before this
// round the web kept only the 48 px tool hint strip clear, so on level 1 the
// Key covered the bottom row of people and the red lines into them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fitCamera, webBottomReserve } from '../src/ui/game-screen-model.js';

const FOV = 48;
const T = Math.tan((FOV * Math.PI) / 360);

// Screen y in px (0 = top) of a world point under a fitCamera result.
function screenY(p, cam, viewPx) {
    const ndc = (p.y - cam.cy) / (cam.distance * T); // -1 bottom, +1 top
    return ((1 - ndc) / 2) * viewPx;
}

describe('webBottomReserve', () => {
    it('keeps the round 33 hint strip when the Key is closed', () => {
        expect(webBottomReserve({ viewPx: 530, hintPx: 48 })).toBeCloseTo(48 / 530, 6);
        expect(webBottomReserve({ viewPx: 200, hintPx: 48 })).toBeCloseTo(0.15, 6);
    });

    it('keeps the open Key plus 8 px clear when it is taller than the hint', () => {
        expect(webBottomReserve({ viewPx: 530, hintPx: 48, legendPx: 110 })).toBeCloseTo(118 / 530, 6);
    });

    it('never gives up more than 40% of the view, and never less than the hint', () => {
        expect(webBottomReserve({ viewPx: 250, hintPx: 48, legendPx: 200 })).toBe(0.4);
        expect(webBottomReserve({ viewPx: 530, hintPx: 48, legendPx: 10 })).toBeCloseTo(48 / 530, 6);
    });

    it('is 0 before the view has a size', () => {
        expect(webBottomReserve({ viewPx: 0, legendPx: 110 })).toBe(0);
        expect(webBottomReserve()).toBe(0);
    });
});

describe('fitCamera with the Key open', () => {
    // A 12 person web, about as tall as level 1's.
    const pts = [];
    for (let i = 0; i < 12; i++) pts.push({ x: Math.cos(i * 1.9) * 6, y: Math.sin(i * 2.7) * 9 });
    const viewPx = 530; // web height on a 390x844 phone
    const aspect = 300 / viewPx;
    const legendPx = 110;

    it('puts every person above the open Key (radius included), and below the top buttons', () => {
        const cam = fitCamera(pts, {
            fovDeg: FOV,
            aspect,
            pad: 1.2,
            topReserve: 54 / viewPx,
            bottomReserve: webBottomReserve({ viewPx, hintPx: 48, legendPx }),
        });
        const pxPerUnit = viewPx / (2 * cam.distance * T);
        const radiusPx = 0.55 * 1.15 * pxPerUnit;
        for (const p of pts) {
            const y = screenY(p, cam, viewPx);
            expect(y + radiusPx).toBeLessThanOrEqual(viewPx - legendPx);
            expect(y - radiusPx).toBeGreaterThanOrEqual(54);
        }
    });

    it('used to leave the lowest person under the Key with only the hint strip kept clear', () => {
        const old = fitCamera(pts, { fovDeg: FOV, aspect, pad: 1.2, topReserve: 54 / viewPx, bottomReserve: 48 / viewPx });
        const lowest = Math.max(...pts.map((p) => screenY(p, old, viewPx)));
        expect(lowest).toBeGreaterThan(viewPx - legendPx);
    });

    it('still fits when both strips are large', () => {
        const cam = fitCamera(pts, { fovDeg: FOV, aspect, pad: 1.2, topReserve: 0.3, bottomReserve: 0.4 });
        expect(Number.isFinite(cam.distance)).toBe(true);
        for (const p of pts) {
            const ndc = (p.y - cam.cy) / (cam.distance * T);
            expect(ndc).toBeLessThanOrEqual(1);
            expect(ndc).toBeGreaterThanOrEqual(-1);
        }
    });
});

describe('wiring', () => {
    const view = readFileSync(new URL('../src/ui/network-view-3d.js', import.meta.url), 'utf8');
    const panels = readFileSync(new URL('../src/ui/panels.js', import.meta.url), 'utf8');

    it('the web reads the open Key when it frames itself', () => {
        expect(view).toMatch(/querySelector\('\.network-legend\.open'\)/);
        expect(view).toMatch(/webBottomReserve\(/);
    });

    it('the Key toggle asks the web to refit, and the web listens and lets go on teardown', () => {
        expect(panels).toMatch(/dispatchEvent\(new CustomEvent\('web:insets'\)\)/);
        expect(view).toMatch(/addEventListener\('web:insets'/);
        expect(view).toMatch(/removeEventListener\('web:insets'/);
    });
});
