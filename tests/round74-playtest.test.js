// Round 74 playtest fix: opening the Key no longer runs into the bonus goal
// pills or hides its own last badge.
// Found at 390x844 on Moonbridge Spaceport (tsukimi-6): the open button read
// "Hide key", about 90 px wide, and sat on top of the "No deaths" pill, since
// the goal strip starts 72 px from the left. The Cured chip in the bottom
// right corner (care strip, round 64) covered "Deceased", the legend's last
// badge. Measured in Playwright: before, 1 pill and 1 badge overlapped at
// 390 px (1 badge at 360 px); after, 0 and 0 at both widths.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyKeyState } from '../src/ui/key-toggle.js';

function fakeEl(extra = {}) {
    const attrs = {};
    const classes = new Set();
    const props = {};
    return {
        textContent: 'Key',
        attrs,
        classes,
        props,
        setAttribute: (k, v) => { attrs[k] = v; },
        classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); return on; } },
        style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } },
        ...extra,
    };
}

describe('applyKeyState', () => {
    it('keeps the short Key label when open and says so to screen readers', () => {
        const toggle = fakeEl();
        const legend = fakeEl({ offsetHeight: 68.4 });
        const playArea = fakeEl();
        applyKeyState({ toggle, legend, playArea, open: true });
        expect(toggle.textContent).toBe('Key');
        expect(toggle.attrs['aria-expanded']).toBe('true');
        expect(toggle.attrs['aria-label']).toBe('Hide key');
        expect(toggle.classes.has('legend-toggle--open')).toBe(true);
        expect(playArea.classes.has('play-area--key-open')).toBe(true);
        expect(playArea.props['--key-h']).toBe('68px');
    });

    it('undoes everything when the Key closes', () => {
        const toggle = fakeEl();
        const legend = fakeEl({ offsetHeight: 68 });
        const playArea = fakeEl();
        applyKeyState({ toggle, legend, playArea, open: true });
        applyKeyState({ toggle, legend, playArea, open: false });
        expect(toggle.textContent).toBe('Key');
        expect(toggle.attrs['aria-expanded']).toBe('false');
        expect(toggle.attrs['aria-label']).toBe('Show key');
        expect(toggle.classes.has('legend-toggle--open')).toBe(false);
        expect(playArea.classes.has('play-area--key-open')).toBe(false);
        expect(playArea.props['--key-h']).toBeUndefined();
    });

    it('copes with a missing play area or legend', () => {
        const toggle = fakeEl();
        expect(() => applyKeyState({ toggle, legend: null, playArea: null, open: true })).not.toThrow();
        const playArea = fakeEl();
        applyKeyState({ toggle, legend: null, playArea, open: true });
        expect(playArea.props['--key-h']).toBeUndefined();
    });
});

describe('Key layout CSS', () => {
    const css = readFileSync(new URL('../src/ui/game-screen.css', import.meta.url), 'utf8');
    const goals = readFileSync(new URL('../src/ui/goal-strip.css', import.meta.url), 'utf8');
    const panels = readFileSync(new URL('../src/ui/panels.js', import.meta.url), 'utf8');

    it('never writes the wide "Hide key" label into the button', () => {
        expect(panels).not.toMatch(/textContent\s*=\s*open\s*\?\s*'Hide key'/);
    });

    it('fits the Key button inside the space the goal pills leave', () => {
        const left = Number(goals.match(/\.goal-strip\s*\{[^}]*left:\s*(\d+)px/)[1]);
        const btn = css.match(/\.legend-toggle\s*\{[^}]*\}/)[0];
        const btnLeft = Number(btn.match(/left:\s*(\d+)px/)[1]);
        const pad = Number(btn.match(/padding:\s*0\s+(\d+)px/)[1]);
        // "Key" in Fredoka 700 at 0.9rem is about 26 px wide.
        expect(btnLeft + pad * 2 + 26).toBeLessThanOrEqual(left);
    });

    it('lifts the care strip above an open Key', () => {
        expect(css).toMatch(/\.play-area--key-open \.care-box\[data-layout='strip'\]\s*\{[^}]*bottom:\s*calc\(var\(--key-h/);
    });

    it('gives the open Key a pressed look in 2D and 3D', () => {
        expect(css).toMatch(/html \.legend-toggle\.legend-toggle--open/);
        expect(css).toMatch(/\.is-3d \.legend-toggle\.legend-toggle--open/);
    });
});

// Round 74, second find: during the Spread stopped fast-forward on level 1
// the HUD read "Actions 7" on day 4 under a card that says no tap matters.
import { hudActions } from '../src/ui/game-screen-model.js';

describe('hudActions', () => {
    it('shows the moves left in normal play, zero included', () => {
        expect(hudActions(3, false)).toBe(3);
        expect(hudActions(0)).toBe(0);
    });
    it('shows a dash, not a fresh day of moves, while the days fast-forward', () => {
        expect(hudActions(7, true)).toBe('–');
    });
    it('is wired into the HUD render and the start of the wrap-up', () => {
        const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
        expect(game).toMatch(/actionsLeft: hudActions\(actionsRemaining\([^)]*\), !!this\.wrapUp\)/);
        expect(game).toMatch(/classList\.add\('wrapping-up'\);\s*const actionsEl = document\.getElementById\('actions-left'\);\s*if \(actionsEl\) actionsEl\.textContent = hudActions\(0, true\);/);
    });
});
