// Round 69: after a loss the mentor says what to try next, picked from what
// the player did (src/ui/loss-tip.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../src/config/levels.js';
import { toolsOf, toolOpenDays } from '../src/config/toolkits.js';
import { mentorOutcome } from '../src/config/mentor.js';
import { TRY_NEXT } from '../src/ui/results-headline.js';
import { LOSS_REACTIONS, UNUSED_TOOL_TIPS, LESSON_TIP_TOOL, LESSON_TIP_ALT, lossTip, mentorLossLine } from '../src/ui/loss-tip.js';

const lvl = (id) => LEVELS.find((l) => l.id === id);
// A run that used every kit tool once: no unused-tool tip applies.
const busy = (level, extra = {}) => ({
    daysUsed: 3,
    unusedActions: 0,
    linksSevered: 1,
    toolUses: { vaccinate: 1, quarantine: 1 },
    totalInfected: 6,
    ...extra,
});

describe('loss tip', () => {
    it('a busy loss gets the level lesson tip, so the tip teaches the level idea', () => {
        for (const level of LEVELS) {
            const tip = lossTip(level, busy(level));
            // Round 72: unless the lesson tip asks for a tool not yet in
            // hand on day 3, then it is the Sever-only stand-in.
            const needs = LESSON_TIP_TOOL[level.lessonId];
            const open = toolOpenDays({ tools: toolsOf(level), toolDays: level.toolkit?.toolDays }, level.variant?.toolDays);
            const inHand = !needs || (toolsOf(level).includes(needs) && (open[needs] ?? 1) <= 3);
            expect(tip, level.id).toBe(inHand ? TRY_NEXT[level.lessonId] : LESSON_TIP_ALT[level.lessonId]);
        }
    });

    it('the super-spreader level that inspired this no longer says "move on day one"', () => {
        const level = lvl('mizuho-3');
        const line = mentorLossLine(level, 'lostEarly', { daysUsed: 2, unusedActions: 0, linksSevered: 8, toolUses: { quarantine: 1, vaccinate: 1 }, totalInfected: 6 });
        expect(line).toContain("cut the carrier's lines");
        expect(line).not.toMatch(/day one/i);
    });

    it('unused actions come first', () => {
        expect(lossTip(lvl('mizuho-3'), busy(null, { unusedActions: 3 }))).toMatch(/^3 actions went unused\./);
        // One unused action is below the nudge: the lesson tip stays.
        expect(lossTip(lvl('mizuho-3'), busy(null, { unusedActions: 1 }))).toBe(TRY_NEXT[lvl('mizuho-3').lessonId]);
    });

    it('names a kit tool the player never used, Sever first', () => {
        const level = lvl('mizuho-8'); // market: all three tools
        expect(lossTip(level, busy(level, { linksSevered: 0, toolUses: {} }))).toBe(UNUSED_TOOL_TIPS.severLink);
        expect(lossTip(level, busy(level, { toolUses: { vaccinate: 2 } }))).toBe(UNUSED_TOOL_TIPS.quarantine);
        expect(lossTip(level, busy(level, { toolUses: { quarantine: 2 } }))).toBe(UNUSED_TOOL_TIPS.vaccinate);
    });

    it('never blames a tool the level does not have', () => {
        const school = lvl('mizuho-2'); // Quarantine and Sever, no vaccine
        expect(toolsOf(school)).not.toContain('vaccinate');
        expect(lossTip(school, busy(school, { toolUses: { quarantine: 1 } }))).not.toBe(UNUSED_TOOL_TIPS.vaccinate);
        const festival = lvl('mizuho-4'); // Sever only
        expect(lossTip(festival, busy(festival, { toolUses: {} }))).toBe(TRY_NEXT[festival.lessonId]);
    });

    it('never blames a tool that was not open yet on the day the level ended', () => {
        const level = lvl('mizuho-8'); // Vaccinate opens day 2, Quarantine day 3
        const day1 = { daysUsed: 1, unusedActions: 0, linksSevered: 3, toolUses: {} };
        // Round 72: its lesson tip asks for vaccines, which open on day 2.
        expect(lossTip(level, day1)).toBe(LESSON_TIP_ALT[level.lessonId]);
        const day2 = { ...day1, daysUsed: 2 };
        expect(lossTip(level, day2)).toBe(UNUSED_TOOL_TIPS.vaccinate);
        // mizuho-3 opens Quarantine on day 2 (variant toolDays).
        expect(lossTip(lvl('mizuho-3'), { ...day2, toolUses: { vaccinate: 1 } })).toBe(UNUSED_TOOL_TIPS.quarantine);
    });

    it('works without a level (free play) and without stats', () => {
        expect(lossTip(null, {})).toMatch(/^Next time/);
        expect(mentorLossLine(null, 'lostEarly')).toMatch(/\. Next time/);
    });
});

describe('mentor loss line', () => {
    it('only replaces the line on losses at the cap or out of time', () => {
        for (const kind of ['flawless', 'wonWithDeaths', 'wonSlow', 'envoyLost', 'burnout']) expect(mentorLossLine(lvl('mizuho-3'), kind, busy())).toBeNull();
        for (const kind of ['lostEarly', 'lostLate', 'lostByOne', 'timeout']) expect(mentorLossLine(lvl('mizuho-3'), kind, busy())).toBeTruthy();
    });

    it('covers every loss kind mentorOutcome can return', () => {
        const kinds = new Set([
            mentorOutcome('overwhelmed', { daysUsed: 1 }),
            mentorOutcome('overwhelmed', { daysUsed: 9, caseCap: 6, totalInfected: 6 }),
            mentorOutcome('overwhelmed', { daysUsed: 9, caseCap: 6, totalInfected: 8 }),
            mentorOutcome('timeout', { daysUsed: 9 }),
        ]);
        for (const k of kinds) expect(LOSS_REACTIONS[k], k).toBeTruthy();
    });

    it('is deterministic and fits the mentor box on a 390 px phone (at most 130 characters)', () => {
        for (const level of LEVELS) {
            for (const kind of Object.keys(LOSS_REACTIONS)) {
                for (const stats of [busy(level), busy(level, { unusedActions: 12 }), busy(level, { linksSevered: 0, toolUses: {} })]) {
                    const line = mentorLossLine(level, kind, stats);
                    expect(line).toBe(mentorLossLine(level, kind, stats));
                    expect(line.length, line).toBeLessThanOrEqual(130);
                }
            }
        }
    });

    it('reactions carry no advice, and no copy uses an em dash', () => {
        for (const r of Object.values(LOSS_REACTIONS).flat()) {
            expect(r).not.toMatch(/next time|cut|isolat|vaccin|day one/i);
            expect(r.length).toBeLessThanOrEqual(28);
        }
        const src = readFileSync(new URL('../src/ui/loss-tip.js', import.meta.url), 'utf8');
        expect(src).not.toContain('\u2014');
        for (const t of Object.values(UNUSED_TOOL_TIPS)) expect(t).not.toContain('\u2014');
    });

    it('the results screen uses it', () => {
        const story = readFileSync(new URL('../src/ui/story.js', import.meta.url), 'utf8');
        expect(story).toMatch(/mentorLossLine\(level, said\.kind, stats\)/);
    });
});

// Round 69, second fix: the live goal pills read as limits, matching the
// briefing chips ("Max 5 cuts" becomes "≤5 cuts: 0"), not as targets ("Cuts 0/5").
import { describeGoal, goalProgress, goalsFor } from '../src/sim/goals.js';

describe('goal pills say they are limits', () => {
    const st = (cuts, vaccinate = 0, quarantine = 0) => ({ linksSevered: cuts, toolUses: { vaccinate, quarantine } });
    it('limit pills start with the same words as the briefing chip', () => {
        for (const level of LEVELS) {
            for (const g of goalsFor(level)) {
                const p = goalProgress(g, st(0));
                if (['fewMoves', 'fewCuts', 'fewVaccines'].includes(g.id)) {
                    expect(p.text.startsWith(`${g.short.replace(/^Max /, '≤')}: `), `${level.id} ${p.text}`).toBe(true);
                    expect(p.text).not.toMatch(/\d\/\d/);
                }
            }
        }
    });
    it('singular and plural read right, and the states are unchanged', () => {
        expect(goalProgress(describeGoal({ id: 'fewVaccines', n: 1 }), st(0, 0))).toMatchObject({ text: '≤1 vaccine: 0', state: 'open' });
        expect(goalProgress(describeGoal({ id: 'fewCuts', n: 5 }), st(5))).toMatchObject({ text: '≤5 cuts: 5', state: 'full' });
        expect(goalProgress(describeGoal({ id: 'fewMoves', n: 7 }), st(6, 2, 1))).toMatchObject({ text: '≤7 moves: 9', state: 'missed' });
    });
});
