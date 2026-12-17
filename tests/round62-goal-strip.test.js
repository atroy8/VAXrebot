import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { goalProgress, goalsProgress, goalsFor, describeGoal, TUTORIAL_LEVEL_ID } from '../src/sim/goals.js';
import { goalPillMarkup, goalStripMarkup, freshlyChanged, STRIP_MAX_PX } from '../src/ui/goal-strip.js';
import { LEVELS } from '../src/config/levels.js';
import { nextDayTap } from '../src/ui/next-day-guard.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const TOP_BUTTONS_PX = Number(read('src/ui/network-view-3d.js').match(/export const TOP_BUTTONS_PX = (\d+);/)[1]);
const g = (id, n = null) => describeGoal({ id, n });
const stats = ({ vaccinate = 0, quarantine = 0, cuts = 0, dead = 0, tamed } = {}) => ({
    toolUses: { vaccinate, quarantine },
    linksSevered: cuts,
    totalDead: dead,
    rTamedDay: tamed,
});

describe('round 62: bonus goals live on the web', () => {
    it('limit goals count up and turn full at the limit, missed past it', () => {
        expect(goalProgress(g('fewMoves', 6), stats({ cuts: 2, vaccinate: 1 }))).toMatchObject({ text: '≤6 moves: 3', state: 'open' });
        expect(goalProgress(g('fewMoves', 6), stats({ cuts: 4, quarantine: 2 })).state).toBe('full');
        expect(goalProgress(g('fewMoves', 6), stats({ cuts: 7 })).state).toBe('missed');
        expect(goalProgress(g('fewCuts', 4), stats({ cuts: 2, vaccinate: 5 }))).toMatchObject({ text: '≤4 cuts: 2', state: 'open' });
        expect(goalProgress(g('fewVaccines', 2), stats({ vaccinate: 2 }))).toMatchObject({ text: '≤2 vaccines: 2', state: 'full' });
        expect(goalProgress(g('fewVaccines', 0), stats()).state).toBe('full');
    });

    it('the R goal is open on its day, met once R was tamed in time, missed after', () => {
        const r = g('fastR', 2);
        expect(goalProgress(r, stats(), 1).state).toBe('open');
        expect(goalProgress(r, stats(), 2).state).toBe('open');
        expect(goalProgress(r, stats({ tamed: 2 }), 3).state).toBe('met');
        expect(goalProgress(r, stats({ tamed: 1 }), 2).state).toBe('met');
        expect(goalProgress(r, stats(), 3).state).toBe('missed');
        expect(goalProgress(r, stats({ tamed: 3 }), 4).state).toBe('missed');
        expect(goalProgress(r, stats(), 1).text).toBe('R<1 by day 2');
    });

    it('no deaths and no quarantine break on the first death or quarantine', () => {
        expect(goalProgress(g('noDeaths'), stats()).state).toBe('open');
        expect(goalProgress(g('noDeaths'), stats({ dead: 1 })).state).toBe('missed');
        expect(goalProgress(g('noQuarantine'), stats()).state).toBe('open');
        expect(goalProgress(g('noQuarantine'), stats({ quarantine: 1 })).state).toBe('missed');
    });

    it('at the start of every level every goal is still possible, and the pill text is short', () => {
        let seen = 0;
        for (const level of LEVELS) {
            const goals = goalsFor(level);
            if (level.id === TUTORIAL_LEVEL_ID) expect(goals).toEqual([]);
            for (const p of goalsProgress(goals, {}, 1)) {
                seen++;
                expect(['open', 'full']).toContain(p.state);
                expect(p.text).not.toMatch(/undefined|null|NaN/);
                // Round 69: "≤2 vaccines: 12" is the longest; the widest real set of
                // three still fits two rows at 390 px (checked in Playwright).
                expect(p.text.length).toBeLessThanOrEqual(15);
                expect(p.text).not.toMatch(/—/);
            }
        }
        expect(seen).toBeGreaterThan(100);
    });

    it('pills say their state to screen readers and escape text', () => {
        const html = goalPillMarkup({ id: 'fewMoves', label: 'Win in 6 moves or fewer', text: '≤6 moves: 7', state: 'missed' });
        expect(html).toContain('aria-label="Win in 6 moves or fewer: missed"');
        expect(html).toContain('goal-pill--missed');
        expect(html).toContain('✕');
        expect(goalPillMarkup({ id: 'x', label: '<b>', text: '<i>', state: 'open' })).not.toMatch(/<b>|<i>/);
        expect(goalStripMarkup([])).toBe('');
        expect(goalStripMarkup(goalsProgress([g('noDeaths'), g('fewCuts', 3)], stats()))).toContain('≤3 cuts: 0');
    });

    it('only a change into full, met or missed flips a pill', () => {
        const now = [
            { id: 'a', state: 'missed' },
            { id: 'b', state: 'open' },
            { id: 'c', state: 'full' },
            { id: 'd', state: 'met' },
        ];
        expect(freshlyChanged({ a: 'open', b: 'full', c: 'full', d: 'open' }, now)).toEqual(['a', 'd']);
        expect(freshlyChanged({}, now)).toEqual([]);
    });

    it('two rows of pills stay inside the band kept clear above the web, and never take a tap', () => {
        const css = read('src/ui/goal-strip.css');
        expect(css).toMatch(/\.goal-strip \{[^}]*pointer-events: none/);
        expect(css).toMatch(/\.goal-pill \{[^}]*height: 20px/);
        expect(8 + 20 + 4 + 20).toBeLessThanOrEqual(STRIP_MAX_PX + 8);
        expect(8 + STRIP_MAX_PX).toBeLessThanOrEqual(TOP_BUTTONS_PX);
        expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*goal-pill--flip \{ animation: none/);
    });

    it('the game refreshes the strip with the HUD, with no goals in the Daily', () => {
        const src = read('src/game-meta.js');
        expect(src).toMatch(/refreshMetaHud\(\) \{[\s\S]*?this\.refreshGoalStrip\(\);/);
        expect(src).toMatch(/refreshGoalStrip\(\) \{[\s\S]*?this\.daily \|\| !this\.currentLevel \? \[\] : goalsFor\(this\.currentLevel\)/);
        expect(src).toMatch(/goalsProgress\(goals, this\.gameState\.stats, this\.gameState\.day\)/);
    });

    it('Next day does not ask for a second tap when the moves goal is at its limit', () => {
        const base = { riskLines: 2, actionsLeft: 2, sig: '1|a', now: 5_000 };
        expect(nextDayTap(base).action).toBe('arm');
        expect(nextDayTap({ ...base, goalAtLimit: true }).action).toBe('advance');
        const src = read('src/game-meta.js');
        expect(src).toMatch(/movesGoalAtLimit\(\) \{[\s\S]*?g\.id === 'fewMoves'[\s\S]*?=== 'full'/);
        expect(read('src/game.js')).toMatch(/goalAtLimit: this\.movesGoalAtLimit\(\)/);
    });
});
