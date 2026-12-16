// Round 78: every screen that explains Gentle mode says what it really does.
// Since round 57 spread is certain, so Gentle mode is exactly one more use of
// each tool a day and one more case of room under the cap. Settings, the
// offer after two losses and the help page still promised "slower spread".
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GENTLE, GENTLE_SUMMARY, gentleWhat, applyGentle } from '../src/config/gentle.js';
import { settingsMarkup } from '../src/ui/settings.js';
import { gentleOfferMarkup } from '../src/ui/meta-panels.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const SLOWER = /slow(er|s)? (the )?spread|spread is slower|spread slower/i;

describe('Gentle mode copy matches the rules', () => {
    it('is built from the GENTLE numbers', () => {
        expect(GENTLE).toEqual({ extraUses: 1, extraCap: 1 });
        expect(GENTLE_SUMMARY).toBe('One extra use of each tool every day, and room for one more case.');
        expect(gentleWhat({ extraUses: 2, extraCap: 3 })).toBe('two extra uses of each tool every day, and room for three more cases');
    });

    it('the rules really do what the copy says', () => {
        const rules = { difficulty: { dailyLimits: { severLink: 2, vaccinate: 0 } }, scenario: { capSlack: 2 } };
        const g = applyGentle(rules);
        expect(g.difficulty.dailyLimits).toEqual({ severLink: 3, vaccinate: 0 });
        expect(g.scenario.capSlack).toBe(3);
    });

    it('Settings and the offer after two losses say it, and never promise slower spread', () => {
        const settings = settingsMarkup({ adsRemoved: false, gentle: { enabled: false } });
        expect(settings).toContain(`${GENTLE_SUMMARY} Stars still count.`);
        expect(settings).not.toMatch(SLOWER);
        const offer = gentleOfferMarkup();
        expect(offer).toContain('one extra use of each tool every day, and room for one more case');
        expect(offer).not.toMatch(SLOWER);
    });

    it('the help page and the store listing match', () => {
        const support = read('public/support.html');
        expect(support).toContain('one extra use of each tool every day, and room for one more case');
        expect(support).not.toMatch(SLOWER);
        const listing = read('store/listing/description.txt');
        expect(listing).toMatch(/one extra use of each tool every day and room for one more case/);
        expect(listing).not.toMatch(SLOWER);
    });
});
