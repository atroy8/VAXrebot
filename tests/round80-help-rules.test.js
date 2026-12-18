// Round 80: the help page explains the tools and the win rule the way the
// game really plays. It said Sever "cuts the busiest routes" (it cuts the
// line you tap), Mask "halves the spread" (since round 57 spread is certain,
// so a mask makes a line take two nights to cross) and "keep total cases
// under the cap until the outbreak dies out" (you win when nobody is sick).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MASK_NIGHTS } from '../src/sim/mechanics.js';
import { tools } from '../src/config/tools.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const NIGHTS = { 2: 'two' };

describe('help page matches the rules', () => {
    const help = text(read('public/support.html'));

    it('describes masks by the nights a masked line takes', () => {
        expect(MASK_NIGHTS).toBe(2);
        expect(tools.mask.description).toMatch(/two nights to cross/);
        expect(help).toContain(`take ${NIGHTS[MASK_NIGHTS]} nights to cross instead of one`);
        expect(help).not.toMatch(/halves the spread|half the spread/i);
    });

    it('says Sever cuts the line you tap, not the busiest routes', () => {
        expect(help).toContain('Sever cuts the line you tap');
        expect(help).not.toMatch(/busiest routes/i);
    });

    it('states the same win and loss rule as the store listing and review notes', () => {
        expect(help).toContain('You win when nobody is sick, and lose if cases reach the cap');
        expect(help).not.toMatch(/until the outbreak dies out/i);
        expect(read('store/listing/description.txt')).toContain('You win when nobody is sick. You lose if cases reach the cap.');
        expect(read('store/listing/review-notes.txt')).toContain('You win when nobody is sick, and lose if cases reach the cap');
    });

    it('explains a red line the way spread really works', () => {
        expect(help).toContain('a red line means the person at the other end will be sick tomorrow unless you act');
    });

    it('does not suggest the free version sells anything', () => {
        expect(help).toContain('free, with no ads and no purchases');
        expect(help).toMatch(/If that version sells anything, refunds/);
    });
});
