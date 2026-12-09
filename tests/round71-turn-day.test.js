// Round 71 playtest fixes.
// 1. A loss at nightfall no longer blames a tool that opened the next
//    morning: the game stamps stats.lastTurnDay, the last day the player
//    could act, and the loss tip reads it (src/ui/loss-tip.js).
// 2. A used-up toast that points to another tool fades once that tool has
//    run out too (nudgeStillTrue in src/ui/game-screen-model.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../src/config/levels.js';
import { toolsOf, toolOpenDays } from '../src/config/toolkits.js';
import { TRY_NEXT } from '../src/ui/results-headline.js';
import { UNUSED_TOOL_TIPS, lossTip } from '../src/ui/loss-tip.js';
import { nudgeStillTrue, spentToolLine } from '../src/ui/game-screen-model.js';
import { buildRun } from '../src/sim/balance.js';
import { advanceDay } from '../src/sim/actions.js';
import { LOSS_RESULTS } from '../src/sim/engine.js';

const lvl = (id) => LEVELS.find((l) => l.id === id);

describe('loss tip uses the last day the player had a turn', () => {
    // Skyhaven Healing Halls: Sever day 1, Vaccinate day 2, Quarantine day 3.
    const level = lvl('kumoji-1');
    const lostNight2 = { daysUsed: 3, lastTurnDay: 2, unusedActions: 0, linksSevered: 4, toolUses: { vaccinate: 2 }, totalInfected: 7 };

    it('the playtest case: lost at the end of day 2, Quarantine (day 3) is never blamed', () => {
        expect(toolOpenDays({ tools: toolsOf(level), toolDays: level.toolkit?.toolDays }, level.variant?.toolDays).quarantine).toBe(3);
        expect(lossTip(level, lostNight2)).not.toBe(UNUSED_TOOL_TIPS.quarantine);
        expect(lossTip(level, lostNight2)).toBe(TRY_NEXT[level.lessonId]);
    });

    it('a player who had a day 3 turn and skipped Quarantine still hears about it', () => {
        expect(lossTip(level, { ...lostNight2, daysUsed: 4, lastTurnDay: 3 })).toBe(UNUSED_TOOL_TIPS.quarantine);
    });

    it('unused doses: blamed only when day 2 was a real turn', () => {
        const day1Only = { daysUsed: 2, lastTurnDay: 1, unusedActions: 0, linksSevered: 2, toolUses: {}, totalInfected: 7 };
        expect(lossTip(level, day1Only)).toBe(TRY_NEXT[level.lessonId]);
        expect(lossTip(level, { ...day1Only, daysUsed: 3, lastTurnDay: 2 })).toBe(UNUSED_TOOL_TIPS.vaccinate);
    });

    it('without lastTurnDay (old callers, free play) it falls back to daysUsed', () => {
        expect(lossTip(level, { ...lostNight2, lastTurnDay: undefined })).toBe(UNUSED_TOOL_TIPS.quarantine);
        expect(lossTip(null, {})).toMatch(/^Next time/);
    });

    it('on every level, a tool opening the morning after the loss is never named', () => {
        for (const l of LEVELS) {
            const kit = toolsOf(l);
            const open = toolOpenDays({ tools: kit, toolDays: l.toolkit?.toolDays }, l.variant?.toolDays);
            for (const tool of ['severLink', 'quarantine', 'vaccinate']) {
                const day = open[tool];
                if (!kit.includes(tool) || !(day > 1)) continue;
                const stats = { daysUsed: day, lastTurnDay: day - 1, unusedActions: 0, linksSevered: 0, toolUses: {}, totalInfected: 9 };
                // Every tool is "unused" here, so the tip may name an earlier
                // one, but never the tool that was not open yet.
                expect(lossTip(l, stats), `${l.id} ${tool}`).not.toBe(UNUSED_TOOL_TIPS[tool]);
            }
        }
    });

    it('the engine moves the day on before it calls a loss, which is why daysUsed overshoots', () => {
        const level1 = lvl('kumoji-1');
        let checked = 0;
        for (let seed = 1; seed <= 6; seed++) {
            const run = buildRun(level1, seed);
            let res = null;
            let lastTurn = 0;
            for (let guard = 0; guard < 40 && !res; guard++) {
                lastTurn = run.state.day; // doing nothing: each day is a turn skipped
                res = advanceDay(run.state, run.network, { scenario: run.scenario, difficulty: run.difficulty }).result;
            }
            if (!LOSS_RESULTS.includes(res)) continue;
            expect(run.state.day).toBe(lastTurn + 1);
            checked++;
        }
        expect(checked).toBeGreaterThan(0);
    });

    it('the game stamps lastTurnDay when a day ends by choice and on a mid-day power-up loss', () => {
        const src = readFileSync('src/game.js', 'utf8');
        expect(src).toMatch(/if \(!this\.wrapUp\) \{[\s\S]{0,600}this\.gameState\.stats\.lastTurnDay = this\.gameState\.day;[\s\S]{0,40}\}/);
        expect(src).toMatch(/if \(result && !this\.wrapUp && !this\.demo\) this\.gameState\.stats\.lastTurnDay = this\.gameState\.day;/);
    });
});

describe('a used-up toast fades when its advice goes stale', () => {
    const chips = (sever, vax = 'spent') => [
        { id: 'severLink', label: 'Sever', state: sever },
        { id: 'vaccinate', label: 'Vaccinate', state: vax },
        { id: 'quarantine', label: 'Quarantine', state: 'locked', firstDay: 3 },
    ];
    const text = spentToolLine('vaccinate', chips('ready'));

    it('the playtest line points at Sever while Sever is ready', () => {
        expect(text).toBe('Vaccinate is used up for today. Tap a red line to cut it.');
        expect(nudgeStillTrue({ toolId: 'vaccinate', text }, chips('ready'))).toBe(true);
    });

    it('once Sever runs out too, the toast is stale', () => {
        expect(nudgeStillTrue({ toolId: 'vaccinate', text }, chips('spent'))).toBe(false);
    });

    it('stale when the spread is over or the tool is back (Undo)', () => {
        expect(nudgeStillTrue({ toolId: 'vaccinate', text }, chips('ready'), { spreadOver: true })).toBe(false);
        expect(nudgeStillTrue({ toolId: 'vaccinate', text }, chips('ready', 'ready'))).toBe(false);
    });

    it('safe with nothing shown', () => {
        expect(nudgeStillTrue(null, chips('ready'))).toBe(false);
        expect(nudgeStillTrue({ toolId: 'vaccinate' }, chips('ready'))).toBe(false);
    });

    it('the game records each nudge it shows and checks it after every action', () => {
        const src = readFileSync('src/game.js', 'utf8');
        expect(src.match(/this\.shownNudge = \{ toolId, text: /g)?.length).toBe(2);
        expect(src).toMatch(/this\.retireStaleNudge\(\);\s*this\.releaseUsedUpTool\(\);/);
        expect(src).toMatch(/nudgeStillTrue\(shown, this\.currentChips\(\), this\.tapContext\(\)\)/);
    });

    it('no em dashes in the new lines', () => {
        const dash = String.fromCharCode(0x2014);
        for (const f of ['src/ui/loss-tip.js', 'src/ui/game-screen-model.js', 'tests/round71-turn-day.test.js']) {
            expect(readFileSync(f, 'utf8').includes(dash), f).toBe(false);
        }
    });
});
