// Round 72 playtest fixes (Yukimi's first level at 390x844).
// 1. A new rule is explained in play the first time it is met: a card over
//    the web with the idea's title and paragraph (src/ui/rule-card*.js).
//    Before, "New: travellers" was a bare title on the briefing and its
//    explanation sat behind the Lesson pill.
// 2. The loss tip never asks for a tool the player never had in hand
//    (LESSON_TIP_TOOL in src/ui/loss-tip.js): yukimi-1 lost on night 2 said
//    "isolate sick travellers" though Quarantine opens on day 3.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LEVELS } from '../src/config/levels.js';
import { toolsOf, toolOpenDays } from '../src/config/toolkits.js';
import { TRY_NEXT, HEADLINES } from '../src/ui/results-headline.js';
import { lossTip, LESSON_TIP_TOOL, LESSON_TIP_ALT, UNUSED_TOOL_TIPS } from '../src/ui/loss-tip.js';
import { levelIdeas, metIdeas, ruleCardFor, readRulesSeen, markRuleSeen, ruleCardExpired, RULES_SEEN_KEY } from '../src/ui/rule-card-model.js';

const lvl = (id) => LEVELS.find((l) => l.id === id);

function memStore(init = {}) {
    const data = { ...init };
    return {
        getItem: (k) => (k in data ? data[k] : null),
        setItem: (k, v) => {
            data[k] = String(v);
        },
        data,
    };
}

describe('rule card: which idea to explain', () => {
    it('yukimi-1 explains travellers, with the arrow and dotted line words', () => {
        const idea = ruleCardFor(lvl('yukimi-1'), []);
        expect(idea.key).toBe('mechanic:travellers');
        expect(idea.title).toBe('New: travellers');
        expect(idea.text).toMatch(/arrow mark/);
        expect(idea.text).toMatch(/dotted line/);
    });

    it('the first level and plain levels carry no new idea', () => {
        expect(ruleCardFor(lvl('mizuho-1'), [])).toBeNull();
        expect(levelIdeas(lvl('mizuho-2'))).toEqual([]);
        expect(ruleCardFor(null, [])).toBeNull();
    });

    it('a puzzle twist comes first, then the planet idea once the twist is known', () => {
        const both = LEVELS.find((l) => l.variant && l.mechanics && l.mechanics.callout);
        if (!both) return; // no level carries both today
        const ideas = levelIdeas(both);
        expect(ideas[0].key).toBe(`variant:${both.variant.type}`);
        expect(ruleCardFor(both, [ideas[0].key]).key).toBe(ideas[1].key);
    });

    it('every twist and planet idea in the campaign is explained the first time it is met, and only then', () => {
        const seen = [];
        const shown = [];
        for (const level of LEVELS) {
            const idea = ruleCardFor(level, seen);
            if (!idea) continue;
            expect(idea.title.length, idea.key).toBeGreaterThan(3);
            expect(idea.text.length, idea.key).toBeGreaterThan(20);
            expect(idea.text, idea.key).not.toMatch(/—/); // no em dashes
            shown.push(`${idea.key}@${level.id}`);
            seen.push(idea.key);
            // A level with two new ideas shows the second on its next play.
            const next = ruleCardFor(level, seen);
            if (next) {
                shown.push(`${next.key}@${level.id}`);
                seen.push(next.key);
            }
        }
        const keys = shown.map((s) => s.split('@')[0]);
        expect(new Set(keys).size).toBe(keys.length);
        for (const k of ['variant:superSpreader', 'variant:envoy', 'variant:noVaccines', 'variant:noQuarantine', 'mechanic:incubation', 'mechanic:masks', 'mechanic:holdLine', 'mechanic:keepOpen', 'mechanic:travellers']) {
            expect(keys, k).toContain(k);
        }
        // Each idea is first explained on the first level that has it.
        const first = Object.fromEntries(shown.map((s) => s.split('@')));
        expect(first['mechanic:travellers']).toBe('yukimi-1');
        expect(first['variant:superSpreader']).toBe('mizuho-3');
    });
});

describe('rule card: memory', () => {
    it('reads none from an empty, broken or missing store', () => {
        expect(readRulesSeen(memStore())).toEqual([]);
        expect(readRulesSeen(memStore({ [RULES_SEEN_KEY]: '{not json' }))).toEqual([]);
        expect(readRulesSeen(memStore({ [RULES_SEEN_KEY]: '{"a":1}' }))).toEqual([]);
        expect(readRulesSeen(null)).toEqual([]);
    });

    it('marks once, keeps order, and a seen idea is not shown again', () => {
        const s = memStore();
        markRuleSeen(s, 'mechanic:travellers');
        markRuleSeen(s, 'mechanic:travellers');
        markRuleSeen(s, 'variant:envoy');
        expect(readRulesSeen(s)).toEqual(['mechanic:travellers', 'variant:envoy']);
        expect(ruleCardFor(lvl('yukimi-1'), readRulesSeen(s))).toBeNull();
    });

    it('a store that throws on write never breaks the game', () => {
        const s = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
        expect(markRuleSeen(s, 'x')).toEqual(['x']);
    });
});

describe('rule card: players who already met an idea', () => {
    it('an idea on a completed level counts as known, so an update never re-explains it', () => {
        const save = { levels: { 'kumoji-2': { stars: 3, completed: true }, 'yukimi-1': { stars: 0, completed: false } } };
        const met = metIdeas(save, LEVELS);
        expect(met).toContain('mechanic:masks');
        expect(met).not.toContain('mechanic:travellers');
        expect(ruleCardFor(lvl('kumoji-4'), met)).toBeNull();
        expect(ruleCardFor(lvl('yukimi-1'), met).key).toBe('mechanic:travellers');
        expect(metIdeas(null, LEVELS)).toEqual([]);
    });

    it('the card reads both the device memory and the save', () => {
        const card = readFileSync(new URL('../src/ui/rule-card.js', import.meta.url), 'utf8');
        expect(card).toMatch(/\[\.\.\.readRulesSeen\(storage\), \.\.\.metIdeas\(game\.save, LEVELS\)\]/);
    });
});

describe('rule card: leaves on its own', () => {
    it('stays on the morning it opened, goes when the day moves on, the level ends or the screen changes', () => {
        const base = { day: 1, startDay: 1, gameOver: false, screen: 'game' };
        expect(ruleCardExpired(base)).toBe(false);
        expect(ruleCardExpired({ ...base, day: 2 })).toBe(true);
        expect(ruleCardExpired({ ...base, gameOver: true })).toBe(true);
        expect(ruleCardExpired({ ...base, screen: 'map' })).toBe(true);
        expect(ruleCardExpired(null)).toBe(true);
    });
});

describe('rule card: wiring', () => {
    const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
    const card = readFileSync(new URL('../src/ui/rule-card.js', import.meta.url), 'utf8');
    const css = readFileSync(new URL('../src/ui/rule-card.css', import.meta.url), 'utf8');

    it('starts lazily from startGame, only on levels with a twist or an idea, never in a demo', () => {
        expect(game).toMatch(/import\('\.\/ui\/rule-card\.js'\)\.then\(\(m\) => m\.startRuleCard\(this\)\)/);
        expect(game).toMatch(/\(this\.currentLevel\.variant \|\| this\.currentLevel\.mechanics\) && !this\.demo/);
        expect(game).not.toMatch(/^import .*rule-card/m); // kept out of the entry bundle
        expect(card).toMatch(/game\.demo/);
    });

    it('has a Got it button at least 44 px tall and sits inside the web', () => {
        expect(card).toMatch(/class="rule-card-ok">Got it</);
        expect(css).toMatch(/\.rule-card-ok \{[^}]*min-height: 44px/);
        expect(card).toMatch(/#game-screen \.network-container/);
    });
});

describe('loss tip never asks for a tool the player never had', () => {
    it('the playtest case: yukimi-1 lost on night 2 hears a Sever tip, not "isolate"', () => {
        const level = lvl('yukimi-1');
        const open = toolOpenDays({ tools: toolsOf(level), toolDays: level.toolkit?.toolDays }, level.variant?.toolDays);
        expect(open.quarantine).toBe(3);
        const stats = { daysUsed: 3, lastTurnDay: 2, unusedActions: 0, linksSevered: 10, toolUses: { vaccinate: 1 }, totalInfected: 11 };
        expect(lossTip(level, stats)).toBe(LESSON_TIP_ALT['borders-leak']);
        expect(lossTip(level, stats)).not.toMatch(/isolate/i);
        // With a day 3 turn spent using Quarantine, the lesson's own tip is back.
        expect(lossTip(level, { ...stats, daysUsed: 4, lastTurnDay: 3, toolUses: { vaccinate: 1, quarantine: 1 } })).toBe(TRY_NEXT['borders-leak']);
    });

    it('every lesson tip that needs a tool has a Sever-only stand-in', () => {
        for (const [lesson, tool] of Object.entries(LESSON_TIP_TOOL)) {
            expect(TRY_NEXT[lesson], lesson).toBeTruthy();
            expect(LESSON_TIP_ALT[lesson], lesson).toMatch(/^Next time, cut /);
            expect(['quarantine', 'vaccinate', 'test', 'mask']).toContain(tool);
        }
    });

    it('on every level and every last turn day, the tip never names a tool not yet in hand', () => {
        const words = { quarantine: /isolat|quarantine/i, vaccinate: /vaccinat/i, test: /\btest/i, mask: /\bmask/i };
        for (const l of LEVELS) {
            const kit = toolsOf(l);
            const open = toolOpenDays({ tools: kit, toolDays: l.toolkit?.toolDays }, l.variant?.toolDays);
            for (let last = 1; last <= 4; last++) {
                // Every open tool used once, so only the lesson tip can speak.
                const toolUses = Object.fromEntries(kit.map((t) => [t, 1]));
                const stats = { daysUsed: last + 1, lastTurnDay: last, unusedActions: 0, linksSevered: 3, toolUses, totalInfected: 9 };
                const tip = lossTip(l, stats);
                for (const [tool, re] of Object.entries(words)) {
                    const inHand = kit.includes(tool) && (open[tool] ?? 1) <= last;
                    if (!inHand && re.test(tip)) throw new Error(`${l.id} day ${last}: "${tip}" names ${tool}`);
                }
            }
        }
    });

    it('unused-tool tips still come first', () => {
        const level = lvl('kumoji-1');
        expect(lossTip(level, { daysUsed: 4, lastTurnDay: 3, unusedActions: 0, linksSevered: 4, toolUses: { vaccinate: 2 }, totalInfected: 7 })).toBe(UNUSED_TOOL_TIPS.quarantine);
        expect(lossTip(null, {})).toBe(HEADLINES.loss);
    });
});
