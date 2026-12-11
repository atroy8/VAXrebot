// Round 73 playtest fix: when the last red line is cut and the game shows
// "Spread stopped!" and fast-forwards, a used-up toast from a moment earlier
// ("Vaccinate is used up for today. Tap a red line to cut it.") stayed on
// screen beside the card, asking for a tap that could no longer matter.
// Found on Rocket Row Market District (hanabi-3) at 390x844. Now the
// wrap-up clears tap advice (info and error toasts) and forgets the shown
// nudge; good news toasts and the care branch (Quarantine can still help
// the sick, so the player keeps the controls) are left alone.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
const wrapUp = src.slice(src.indexOf('    maybeWrapUp() {'), src.indexOf("card.className = 'wrapup-card';"));

describe('Spread stopped clears stale tap advice', () => {
    it('the fast-forward branch dismisses tap toasts and the shown nudge before the card', () => {
        expect(wrapUp.length).toBeGreaterThan(0);
        const fastForward = wrapUp.slice(wrapUp.indexOf('this.autoAdvance.cancel();'));
        expect(fastForward).toContain('dismissTapToasts();');
        expect(fastForward).toContain('this.shownNudge = null;');
    });

    it('the care branch returns first, so a care line about Quarantine stays', () => {
        const careReturn = wrapUp.indexOf('this.skipToCareDay(care);');
        expect(careReturn).toBeGreaterThan(0);
        expect(careReturn).toBeLessThan(wrapUp.indexOf('dismissTapToasts();'));
    });

    it('a used-up line fades, good news stays', async () => {
        globalThis.Image ||= class {};
        const { dismissTapToasts } = await import('../src/ui/panels.js');
        const mk = (className, textContent) => ({ className, textContent, dataset: {}, style: {}, remove() {} });
        const children = [
            mk('notification info', 'Vaccinate is used up for today. Tap a red line to cut it.'),
            mk('notification success', 'Carrier isolated! The super-spreader cannot pass it on now.'),
        ];
        globalThis.document = { getElementById: (id) => (id === 'notification-container' ? { children } : null) };
        dismissTapToasts();
        expect(children[0].dataset.leaving).toBe('1');
        expect(children[1].dataset.leaving).toBeUndefined();
    });

    it('no em dashes in the new lines', () => {
        const dash = String.fromCharCode(0x2014);
        expect(readFileSync(new URL(import.meta.url), 'utf8').includes(dash)).toBe(false);
        expect(wrapUp.includes(dash)).toBe(false);
    });
});
