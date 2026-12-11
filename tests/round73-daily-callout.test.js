// Round 73 playtest fix: the Daily briefing names the borrowed level's
// planet idea. On Dec 10 the Daily is a Sango hold-the-line level, but the
// briefing said only "3 stars: hold it to 8 cases" and never that the goal
// was to last 7 days (the campaign briefing shows that callout; the Daily
// dropped level.mechanics). dailyCallout in src/sim/daily.js fixes it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DAILY_TEMPLATES, dailyLevel, dailyCallout } from '../src/sim/daily.js';
import { variantCallout } from '../src/sim/variants.js';
import { LEVELS } from '../src/config/levels.js';

describe('Daily briefing callout', () => {
    it('the playtest day: Dec 10 says the goal is to hold the line for 7 days', () => {
        const level = dailyLevel('2026-12-10');
        expect(level.templateId).toBe('sango-2');
        const callout = dailyCallout(level);
        expect(callout.title).toBe('Goal: hold the line for 7 days');
        expect(callout.text).toMatch(/until day 7 ends/);
    });

    it('every template with a planet idea gets a callout, and each one matches the campaign text', () => {
        let withIdea = 0;
        for (const id of DAILY_TEMPLATES) {
            const template = LEVELS.find((l) => l.id === id);
            const campaign = variantCallout(template.variant || null, template.mechanics || null);
            const daily = dailyCallout({ ...template, daily: true });
            if (!campaign) {
                expect(daily, id).toBeNull();
                continue;
            }
            if (template.mechanics) withIdea++;
            expect(daily.text, id).toBe(campaign.text);
            expect(daily.title, id).not.toMatch(/^New\b/);
            expect(daily.title.length, id).toBeGreaterThan(3);
            expect(daily.title[0], id).toBe(daily.title[0].toUpperCase());
        }
        expect(withIdea).toBeGreaterThanOrEqual(5);
    });

    it('titles read naturally without "New"', () => {
        const mk = (title) => dailyCallout({ mechanics: { callout: { title, text: 't' } } }).title;
        expect(mk('New: masks')).toBe('Masks');
        expect(mk('New: 2 hidden carriers')).toBe('2 hidden carriers');
        expect(mk('New goal: keep it open')).toBe('Goal: keep it open');
        expect(mk('Puzzle: protect the Envoy')).toBe('Puzzle: protect the Envoy');
        expect(dailyCallout(null)).toBeNull();
        expect(dailyCallout({})).toBeNull();
    });

    it('the Daily briefing uses it', () => {
        const src = readFileSync(new URL('../src/game-meta.js', import.meta.url), 'utf8');
        const body = src.slice(src.indexOf('    selectDaily() {'), src.indexOf('    async shareDaily()'));
        expect(body).toContain('showVariantCallout(dailyCallout(level));');
    });

    it('no em dashes in the new lines', () => {
        const dash = String.fromCharCode(0x2014);
        for (const f of ['../src/sim/daily.js', './round73-daily-callout.test.js']) {
            expect(readFileSync(new URL(f, import.meta.url), 'utf8').includes(dash), f).toBe(false);
        }
    });
});
