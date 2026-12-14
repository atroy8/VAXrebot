// Round 67: a replay never shows an ad (roadmap item 11).
// Playtest at 390x844: losing level 4 and tapping Try again put the
// "Ad break" card between the player and their second go. Try again,
// Replay and Retry this web now skip the ad; it waits until the player
// moves on (Next level, Map, a prize box). Pacing is unchanged: replays
// still count as finished levels.
// Also: the R bonus goal said "Get R under 1 by day 1", which read as
// impossible on day 1. It is checked at the end of the day, so it says so.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { AD_POLICY, createAdState, recordLevelFinished, shouldShowInterstitial } from '../src/monetization/ad-policy.js';
import { createMonetization } from '../src/monetization/monetization.js';
import { AD_CONFIG } from '../src/config/ads.js';
import { createMemoryBackend } from '../src/save.js';
import { describeGoal } from '../src/sim/goals.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const finished = (n) => {
    let s = createAdState();
    for (let i = 0; i < n; i++) s = recordLevelFinished(s);
    return s;
};
const fakeProvider = () => ({ isAvailable: () => true, showInterstitial: vi.fn(async () => true) });

describe('ad policy: replays', () => {
    it('never shows an ad on a replay, even when one is due', () => {
        const due = finished(AD_POLICY.minLevelsBeforeFirstAd + AD_POLICY.levelsBetweenAds);
        expect(shouldShowInterstitial(due)).toBe(true);
        expect(shouldShowInterstitial(due, { replay: true })).toBe(false);
    });

    it('keeps the other rules as they were', () => {
        const due = finished(4);
        expect(shouldShowInterstitial(due, { replay: false })).toBe(true);
        expect(shouldShowInterstitial(due, { inLevel: true })).toBe(false);
        expect(shouldShowInterstitial(due, { adsRemoved: true })).toBe(false);
        expect(shouldShowInterstitial(finished(1))).toBe(false);
    });
});

describe('monetization: the ad waits until the player moves on', () => {
    it('losing twice in a row with Try again shows no ad; Next level then shows the one that was due', async () => {
        const provider = fakeProvider();
        const m = createMonetization({ storage: createMemoryBackend(), provider });
        // Level 1 won, Next level: too early for an ad.
        m.onLevelFinished();
        expect(await m.maybeShowInterstitial()).toBe(false);
        // Level 2 lost, Try again, lost again, Try again: an ad is due, but never on a replay.
        m.onLevelFinished();
        expect(await m.maybeShowInterstitial({ replay: true })).toBe(false);
        m.onLevelFinished();
        expect(await m.maybeShowInterstitial({ replay: true })).toBe(false);
        expect(provider.showInterstitial).not.toHaveBeenCalled();
        // Won, Next level: now the ad shows, once.
        m.onLevelFinished();
        expect(await m.maybeShowInterstitial()).toBe(true);
        expect(await m.maybeShowInterstitial()).toBe(false);
        expect(provider.showInterstitial).toHaveBeenCalledTimes(1);
    });

    it('a player who only moves on still sees at most one ad per two levels', async () => {
        const provider = fakeProvider();
        const m = createMonetization({ storage: createMemoryBackend(), provider });
        const shownAfter = [];
        for (let level = 1; level <= 6; level++) {
            m.onLevelFinished();
            if (await m.maybeShowInterstitial()) shownAfter.push(level);
        }
        expect(shownAfter).toEqual([2, 4, 6]);
    });
});

describe('results buttons pass replay where the player plays the same level again', () => {
    const game = read('src/game.js');
    const deal = read('src/game-deal.js');

    it('leaveResults hands replay to the ad check', () => {
        expect(game).toMatch(/async leaveResults\(next, \{ replay = false \} = \{\}\)/);
        expect(game).toContain('await this.monetization.maybeShowInterstitial({ inLevel: false, replay });');
    });

    it('Try again and Replay (play-again) and Retry this web are replays', () => {
        const playAgain = game.slice(game.indexOf("getElementById('play-again')"), game.indexOf("getElementById('try-different-scenario')"));
        expect(playAgain).toContain('{ replay: true }');
        expect(deal).toMatch(/getElementById\('retry-web'\)\?\.addEventListener\('click', \(\) => this\.leaveResults\(\(\) => this\.startGame\(\), \{ replay: true \}\)\)/);
    });

    it('Map, Next level and the prize box are not replays', () => {
        const rest = game.slice(game.indexOf("getElementById('try-different-scenario')"), game.indexOf('// Volume control'));
        expect(rest).not.toContain('replay');
        expect(rest.match(/this\.leaveResults\(/g).length).toBe(3);
    });

    it('the review notes and release checklist say so', () => {
        if (AD_CONFIG.adsInStoreVersion) expect(read('store/listing/review-notes.txt')).toContain('Try again, Replay and Retry this web never show one.');
        expect(read('store/RELEASE.md')).toContain('never on Try again, Replay or Retry this web');
    });

    it('uses no long dashes', () => {
        for (const t of [read('src/monetization/ad-policy.js'), read('store/listing/review-notes.txt')]) expect(t).not.toMatch(/[–—]/);
    });
});

describe('the R bonus goal says when it is checked', () => {
    it('reads "by the end of day N" and keeps its short chip', () => {
        const g = describeGoal({ id: 'fastR', n: 1 });
        expect(g.label).toBe('Get R under 1 by the end of day 1');
        expect(g.short).toBe('R<1 by day 1');
    });
});
