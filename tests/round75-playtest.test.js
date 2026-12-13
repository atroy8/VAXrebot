// Round 75 playtest fixes at 390x844.
//
// 1) Toasts covered faces. On phones the toasts sit just above the tool tray,
// on the bottom edge of the web, but the web kept only 48 px clear there
// (sized for the one-line tool hint). The usual tap advice ("Sever Link is
// used up for today. Tap a healthy person to vaccinate them.") is two lines,
// about 67 px. Measured in Playwright over 16 levels, two per planet: before,
// 31 of 106 toasts hid more than a fifth of a face; after, 3 of 107 (all
// three were two toasts stacked at once).
//
// 2) The night's news was hidden. The day banner ("Overnight: 3 new cases")
// and the bonus goal pills share the slot between the Key and 2D/3D buttons,
// and the pills were drawn on top. Now the pills fade out while it shows.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
// panels.js preloads sprites with new Image(); Node has none.
vi.hoisted(() => {
    if (typeof globalThis.Image === 'undefined') globalThis.Image = class { set src(_) {} };
});
import { webBottomReserve, fitCamera } from '../src/ui/game-screen-model.js';
import { showDayBanner } from '../src/ui/panels.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const hintPx = Number(read('../src/ui/network-view-3d.js').match(/export const BOTTOM_HINT_PX = (\d+)/)[1]);

// Measured at 390x844: the web is 536 px tall, a two-line toast 67 px, and
// the toast stack's bottom sits 5 px above the web's bottom edge.
const WEB_PX = 536;
const TWO_LINE_TOAST_PX = 67;
const TOAST_LIFT_PX = 5;

describe('the web keeps room for a two-line toast', () => {
    it('reserves enough at the bottom on a 390x844 phone', () => {
        const reserve = webBottomReserve({ viewPx: WEB_PX, hintPx }) * WEB_PX;
        expect(reserve).toBeGreaterThanOrEqual(TWO_LINE_TOAST_PX + TOAST_LIFT_PX);
    });

    it('stays under the cap, so a small screen never loses its web', () => {
        expect(webBottomReserve({ viewPx: WEB_PX, hintPx })).toBeLessThan(0.15);
        expect(webBottomReserve({ viewPx: 300, hintPx })).toBeCloseTo(0.15, 5);
    });

    it('keeps the open Key rule: the taller of the two wins', () => {
        const withKey = webBottomReserve({ viewPx: WEB_PX, hintPx, legendPx: 150 });
        expect(withKey).toBeCloseTo((150 + 8) / WEB_PX, 5);
    });

    it('frames the web higher, clear of the toast strip', () => {
        const pts = [
            { x: -2, y: -12 },
            { x: 2, y: 12 },
        ];
        const aspect = 304 / WEB_PX;
        const before = fitCamera(pts, { aspect, pad: 1.2, bottomReserve: 48 / WEB_PX });
        const after = fitCamera(pts, { aspect, pad: 1.2, bottomReserve: hintPx / WEB_PX });
        expect(after.distance).toBeGreaterThan(before.distance);
        expect(after.distance / before.distance).toBeLessThan(1.1);
    });
});

describe('the day banner is not hidden under the goal pills', () => {
    afterEach(() => {
        vi.useRealTimers();
        delete globalThis.document;
    });

    function fakeBanner() {
        const parentClasses = new Set();
        const parent = { classList: { add: (c) => parentClasses.add(c), remove: (c) => parentClasses.delete(c) } };
        const el = { hidden: true, className: '', textContent: '', offsetWidth: 100, parentElement: parent };
        globalThis.document = { getElementById: (id) => (id === 'day-banner' ? el : null) };
        return { el, parentClasses };
    }

    it('marks the web while the banner is up and clears it when it goes', () => {
        vi.useFakeTimers();
        const { el, parentClasses } = fakeBanner();
        showDayBanner({ text: 'Overnight: 3 new cases', tone: 'bad' });
        expect(el.hidden).toBe(false);
        expect(parentClasses.has('day-banner-up')).toBe(true);
        vi.advanceTimersByTime(1900);
        expect(el.hidden).toBe(true);
        expect(parentClasses.has('day-banner-up')).toBe(false);
    });

    it('fades the goal strip while the banner shows', () => {
        const css = read('../src/ui/goal-strip.css');
        expect(css).toMatch(/\.day-banner-up \.goal-strip \{ opacity: 0; \}/);
        expect(css).toMatch(/transition: opacity/);
    });
});
