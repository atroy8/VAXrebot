// Round 91: people are cartoon emoji faces with personalities, and on phones
// the care box sits in a row under the web.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { emojiSvg, emojiCast, personalityOf, PERSONALITIES, STATES, FRAMES } from '../art/source/emoji-faces.mjs';
import { castLevel, lookFor, lookFaceUrl, CAST_SIZE } from '../src/ui/people.js';
import { citizenFaceUrl } from '../src/ui/citizen-faces.js';
import { emojiFaceUrl, emojiFaceCount } from '../src/ui/emoji-assets.js';

describe('emoji faces', () => {
    it('every personality draws every state and frame as clean SVG', () => {
        for (const personality of PERSONALITIES) {
            for (const [state, frames] of Object.entries(FRAMES)) {
                for (const frame of frames) {
                    const svg = emojiSvg(state, frame, { personality });
                    expect(svg.startsWith('<svg')).toBe(true);
                    expect(svg).not.toMatch(/undefined|NaN|null/);
                    expect(svg).toContain(`data-state="${state}"`);
                    expect(svg).toContain(`data-personality="${personality}"`);
                }
            }
        }
    });

    it('each state has its own ring colour, and the sick and the lost have their own face colour', () => {
        const rings = Object.values(STATES).map((s) => s.ring);
        expect(new Set(rings).size).toBe(rings.length);
        expect(STATES.infected.face).not.toBe(STATES.healthy.face);
        expect(STATES.dead.face).not.toBe(STATES.healthy.face);
    });

    it('a personality looks different from the others', () => {
        const drawn = PERSONALITIES.map((p) => emojiSvg('healthy', 'idle', { personality: p }).replace(/data-personality="[a-z]+"/, ''));
        expect(new Set(drawn).size).toBe(PERSONALITIES.length);
    });

    it('an older look keeps the same personality every time', () => {
        const look = { key: 'mentor' };
        expect(personalityOf(look)).toBe(personalityOf({ key: 'mentor' }));
        expect(PERSONALITIES).toContain(personalityOf(look));
        expect(emojiCast(10).map((l) => l.personality).length).toBe(10);
    });

    it('a level cast has ten different personalities and the web draws them', () => {
        castLevel('sahel', 7);
        const seen = new Set();
        for (let i = 0; i < CAST_SIZE; i++) seen.add(lookFor(i).personality);
        expect(seen.size).toBe(CAST_SIZE);
        expect(lookFaceUrl(lookFor(0), 'infected', 'cough')).toContain(`emoji/${lookFor(0).personality}/infected-cough.webp`);
        expect(citizenFaceUrl('maya', 'healthy', 'idle')).toMatch(/emoji\/[a-z]+\/healthy-idle\.webp/);
    });

    it('every personality has a 3D picture for every state and frame, small enough to ship', () => {
        expect(emojiFaceCount()).toBe(PERSONALITIES.length * Object.values(FRAMES).flat().length);
        let bytes = 0;
        for (const p of PERSONALITIES) {
            for (const [state, frames] of Object.entries(FRAMES)) {
                for (const frame of frames) {
                    expect(emojiFaceUrl(p, state, frame)).toContain(`${p}/${state}-${frame}.webp`);
                    bytes += fs.statSync(new URL(`../src/assets/emoji/${p}/${state}-${frame}.webp`, import.meta.url)).size;
                }
            }
        }
        expect(bytes).toBeLessThan(2.5 * 1024 * 1024);
        expect(emojiFaceUrl('sunny', 'healthy', 'nope')).toBe(emojiFaceUrl('sunny', 'healthy', 'idle'));
    });

    it('on phones the care box is a row under the web', () => {
        const css = fs.readFileSync(new URL('../src/ui/game-screen.css', import.meta.url), 'utf8');
        const phone = css.slice(css.lastIndexOf('Round 91'));
        expect(phone).toMatch(/\.play-area \{ flex-direction: column;/);
        expect(phone).toMatch(/position: static;/);
    });
});
