import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nextDayTap, nextDayConfirmText, movesSignature, NEXT_DAY_CONFIRM_MS } from '../src/ui/next-day-guard.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('round 61: Next day asks for a second tap while red lines are open', () => {
    const base = { riskLines: 3, actionsLeft: 3, sig: '1|a', now: 10_000 };

    it('the first tap with red lines open and moves in hand only arms the button', () => {
        const v = nextDayTap(base);
        expect(v.action).toBe('arm');
        expect(v.label).toBe('Tap again to end day');
        expect(v.sub).toBe('3 red lines open, 3 moves left');
    });

    it('a second tap within the window ends the day', () => {
        const armed = { at: 9_000, sig: '1|a' };
        expect(nextDayTap({ ...base, armed }).action).toBe('advance');
        expect(nextDayTap({ ...base, armed, now: 9_000 + NEXT_DAY_CONFIRM_MS }).action).toBe('advance');
    });

    it('a late second tap asks again', () => {
        const armed = { at: 1_000, sig: '1|a' };
        expect(nextDayTap({ ...base, armed, now: 1_000 + NEXT_DAY_CONFIRM_MS + 1 }).action).toBe('arm');
    });

    it('a move made after the first tap starts the check again', () => {
        const armed = { at: 9_500, sig: '1|a' };
        expect(nextDayTap({ ...base, armed, sig: '1|b' }).action).toBe('arm');
    });

    it('never asks when it would only be in the way', () => {
        expect(nextDayTap({ ...base, riskLines: 0 }).action).toBe('advance');
        expect(nextDayTap({ ...base, actionsLeft: 0 }).action).toBe('advance');
        expect(nextDayTap({ ...base, countdown: true }).action).toBe('advance');
        expect(nextDayTap({ ...base, wrapUp: true }).action).toBe('advance');
        expect(nextDayTap().action).toBe('advance');
    });

    it('the words count lines and moves in plain English and stay short', () => {
        expect(nextDayConfirmText(1, 1).sub).toBe('1 red line open, 1 move left');
        expect(nextDayConfirmText(2, 5).sub).toBe('2 red lines open, 5 moves left');
        for (const r of [1, 9, 12]) {
            for (const a of [1, 9, 12]) {
                const t = nextDayConfirmText(r, a);
                expect(t.label.length).toBeLessThanOrEqual(22);
                expect(t.sub.length).toBeLessThanOrEqual(32);
                expect(`${t.label} ${t.sub}`).not.toMatch(/—/); // no em dashes
            }
        }
    });

    it('the moves signature changes with the day and with any move', () => {
        const s = { day: 1, dailyUsage: { severLink: 0 } };
        const a = movesSignature(s);
        expect(movesSignature({ ...s, dailyUsage: { severLink: 1 } })).not.toBe(a);
        expect(movesSignature({ ...s, day: 2 })).not.toBe(a);
        expect(movesSignature(null)).toBe('');
    });

    it('the game routes the player tap through the check, and the game itself still moves the day directly', () => {
        const game = read('src/game.js');
        expect(game).toMatch(/getElementById\('next-day'\)\.addEventListener\('click', \(\) => this\.onNextDayTap\(\)\)/);
        expect(game).not.toMatch(/getElementById\('next-day'\)\.addEventListener\('click', \(\) => this\.nextDay\(\)\)/);
        expect(game).toMatch(/onNextDayTap\(\) \{/);
        // Moving to a new day, a new level, or a countdown clears the ask.
        expect(game).toMatch(/nextDay\(\) \{\n\s+this\.disarmNextDay\?\.\(\);/);
        expect(game).toMatch(/async startGame\([^\n]*\) \{\n\s+if \(this\.startingGame\) return;\n\s+this\.disarmNextDay\?\.\(\);/);
        expect(game).toMatch(/btn\.classList\.remove\('confirming'\);\n\s+btn\.classList\.add\('counting'\);/);
        // Show best play and the care skip still call nextDay() themselves.
        const deal = read('src/game-deal.js') + read('src/game-meta.js') + game;
        expect((deal.match(/this\.nextDay\(\)/g) || []).length).toBeGreaterThan(1);
    });

    it('the armed button has its own look and respects reduced motion', () => {
        const css = read('src/ui/buttons.css');
        expect(css).toMatch(/#next-day\.confirming \{/);
        expect(css).toMatch(/\.confirm-sub/);
        expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\n\s+html #game-screen #next-day\.confirming \{ animation: none; \}/);
    });
});
