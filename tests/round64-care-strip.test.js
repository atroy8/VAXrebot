// Round 64: on a level without Quarantine the care box folds into a small
// strip over the web's corner, so the web gets the full width of the phone.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { tools } from '../src/config/tools.js';
import { LEVELS } from '../src/config/levels.js';
import { levelRules } from '../src/config/level-rules.js';
import { toolChips } from '../src/ui/game-screen-model.js';
import { BINS, careLayout, visibleBins } from '../src/ui/care-box-model.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const chip = (id, state = 'ready') => ({ id, label: id, usage: '', state });
const counts = (treatment = 0, isolated = 0, cured = 0) => ({ treatment, isolated, cured });

describe('round 64: careLayout', () => {
    it('keeps the column when Quarantine is in the kit, even before its first day', () => {
        expect(careLayout([chip('severLink'), chip('quarantine')])).toBe('column');
        expect(careLayout([chip('severLink'), chip('quarantine', 'locked')])).toBe('column');
        expect(careLayout([chip('quarantine', 'spent')])).toBe('column');
    });

    it('folds into the strip when Quarantine is missing or switched off', () => {
        expect(careLayout([chip('severLink'), chip('vaccinate')])).toBe('strip');
        expect(careLayout([chip('severLink'), chip('quarantine', 'off')])).toBe('strip');
        expect(careLayout([])).toBe('strip');
        expect(careLayout(undefined)).toBe('strip');
    });
});

describe('round 64: visibleBins', () => {
    it('shows all three bins in the column, empty or not', () => {
        expect(visibleBins('column', counts())).toEqual(BINS.map((b) => b.id));
        expect(visibleBins(undefined, counts())).toEqual(BINS.map((b) => b.id));
    });

    it('shows Cured in the strip, and Treating only once Stay Home Pay sends someone home', () => {
        expect(visibleBins('strip', counts())).toEqual(['cured']);
        expect(visibleBins('strip', counts(0, 0, 3))).toEqual(['cured']);
        expect(visibleBins('strip', counts(2, 0, 0))).toEqual(['treatment', 'cured']);
        expect(visibleBins('strip', counts(1, 1, 0))).toEqual(['treatment', 'isolated', 'cured']);
    });
});

describe('round 64: the campaign', () => {
    const layouts = LEVELS.map((level) => {
        const d = levelRules(level).difficulty;
        return { id: level.id, kit: level.toolkit.tools, day1: careLayout(toolChips(tools, d, 1, {})), day9: careLayout(toolChips(tools, d, 9, {})) };
    });

    it('folds exactly the levels whose kit has no Quarantine, on every day', () => {
        for (const l of layouts) {
            const want = l.kit.includes('quarantine') ? 'column' : 'strip';
            expect(l.day1, l.id).toBe(want);
            expect(l.day9, l.id).toBe(want);
        }
    });

    it('still shows the column on level 1, where a new player learns the bins', () => {
        expect(layouts[0].day1).toBe('column');
    });

    it('gives a real share of levels the wider web', () => {
        const strip = layouts.filter((l) => l.day1 === 'strip').length;
        expect(strip).toBeGreaterThanOrEqual(10);
        expect(strip).toBeLessThan(LEVELS.length);
    });
});

describe('round 64: wiring', () => {
    it('sets the layout before the view is laid out, so the web fits once at its real width', () => {
        const game = read('../src/game.js');
        const set = game.indexOf('setCareLayout(careLayout(this.currentChips()))');
        expect(set).toBeGreaterThan(0);
        expect(set).toBeLessThan(game.indexOf('this.view.setup({'));
    });

    it('hides bins the layout does not show and aims flying faces at a hidden-faces bin', () => {
        const box = read('../src/ui/care-box.js');
        expect(box).toMatch(/bin\.hidden = !visible\.has\(b\.id\)/);
        expect(box).toMatch(/box && box\.width > 0 \? box : bin\.getBoundingClientRect\(\)/);
        expect(box).toMatch(/play-area--care-strip/);
    });

    it('lays the strip over the web corner without catching taps', () => {
        const css = read('../src/ui/game-screen.css');
        const rule = css.match(/\.care-box\[data-layout='strip'\] \{[^}]*\}/)?.[0] || '';
        expect(rule).toMatch(/position: absolute;/);
        expect(rule).toMatch(/pointer-events: none;/);
        expect(rule).toMatch(/z-index: 5;/); // under the tool hint (6) and wrap-up card (8)
        expect(css).toMatch(/\.care-bin\[hidden\] \{ display: none; \}/);
    });

    it('uses no em dashes in the new code', () => {
        for (const f of ['../src/ui/care-box.js', '../src/ui/care-box-model.js', './round64-care-strip.test.js']) {
            expect(read(f).includes(String.fromCharCode(0x2014)), f).toBe(false);
        }
    });
});
