import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Round 81: the App Store seller is the LLC Adam enrolled as (Dec 16, 2026),
// so the store pages and release guide name the same owner, and the support
// page offers a contact that does not need a GitHub account (App Review
// guideline 1.5 asks for an easy way to reach the developer).
const SELLER = 'Adam Troy Consulting LLC';
const EMAIL = 'adam@adamtroy.net';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('round 81: seller name and contact', () => {
    const privacy = read('public/privacy.html');
    const support = read('public/support.html');
    const release = read('store/RELEASE.md');

    it('privacy and support pages name the LLC as the maker', () => {
        expect(privacy).toContain(`strategy game by ${SELLER}.`);
        expect(support).toContain(`strategy game by ${SELLER}.`);
        expect(privacy).not.toMatch(/game by Adam Troy\./);
        expect(support).not.toMatch(/game by Adam Troy\./);
    });

    it('the release guide copyright matches the seller', () => {
        expect(release).toContain(`| Copyright | \`2026 ${SELLER}\``);
    });

    it('support offers an email contact before the GitHub option', () => {
        const contact = support.slice(support.indexOf('<h2>Contact</h2>'));
        const mail = contact.indexOf(`mailto:${EMAIL}`);
        const gh = contact.indexOf('github.com/atroy8/VAXrebot/issues');
        expect(mail).toBeGreaterThan(-1);
        expect(gh).toBeGreaterThan(mail);
    });

    it('privacy questions go to the same email', () => {
        expect(privacy).toContain(`mailto:${EMAIL}`);
        expect(privacy).toContain('Last updated December 24, 2026.');
    });

    it('no em dashes in the changed pages', () => {
        for (const t of [privacy, support]) expect(t).not.toMatch(/\u2014/);
    });
});
