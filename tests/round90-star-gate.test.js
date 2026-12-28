// Round 90: a finished planet with too few stars says what is missing and
// where to win it; the volume slider keeps its place.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { starGate, gateShort, gateNotice, resultsGate } from '../src/ui/star-gate.js';
import { resultsActions } from '../src/ui/results-actions.js';
import { LEVELS, REGIONS } from '../src/config/levels.js';
import { freshSave } from '../src/save.js';
import { isLevelUnlocked } from '../src/progress.js';
import { AudioEngine, readVolume, VOLUME_KEY, DEFAULT_VOLUME } from '../src/audio.js';
import { settingsMarkup } from '../src/ui/settings.js';
import { EpidemicSimulator } from '../src/game.js';

vi.hoisted(() => {
    globalThis.Image ??= class {}; // src/sprites.js preloads faces on import
});

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const base = { levels: LEVELS, regions: REGIONS };
// One number per finished level, in order.
const saveWith = (stars) => ({ ...freshSave(), levels: Object.fromEntries(stars.map((s, i) => [LEVELS[i].id, { stars: s, completed: true, bestDeaths: 0 }])) });
const TEN = [3, 1, 1, 1, 1, 1, 1, 1, 1, 1]; // 12 stars, Hanabi needs 15

describe('the star gate', () => {
    it('says how many stars are missing and which level has the most to win', () => {
        const gate = starGate({ save: saveWith(TEN), ...base });
        expect(gate).toMatchObject({ name: REGIONS[1].name, need: 15, have: 12, missing: 3, best: { index: 1, stars: 1, left: 2 } });
        expect(gateNotice(gate)).toBe(`3 more stars open ${REGIONS[1].name}. Level 2 still has 2 to win.`);
        expect(gateShort({ ...gate, missing: 1 })).toBe(`1 more star opens ${REGIONS[1].name}`);
    });

    it('is quiet while there is a level left to play, once the planet opens, and at the end', () => {
        expect(starGate({ save: freshSave(), ...base })).toBeNull();
        expect(starGate({ save: saveWith(TEN.slice(0, 9)), ...base })).toBeNull(); // level 10 not won yet
        expect(starGate({ save: saveWith([3, 3, 3, 1, 1, 1, 1, 1, 1, 0]), ...base })).toBeNull(); // 15
        expect(starGate({ save: saveWith(LEVELS.map(() => 3)), ...base })).toBeNull();
    });

    it('works at every planet, and always names an open level with enough stars in reach', () => {
        for (let p = 1; p < REGIONS.length; p++) {
            const save = saveWith(Array(p * 10).fill(1));
            const before = REGIONS.slice(1, p).length; // earlier gates would stop this save
            const gate = starGate({ save, ...base });
            expect(gate, REGIONS[p].name).not.toBeNull();
            if (before === 0) expect(gate.name).toBe(REGIONS[p].name);
            expect(isLevelUnlocked(save, LEVELS, REGIONS, gate.best.id)).toBe(true);
            expect(gate.missing).toBeGreaterThan(0);
            const room = Object.values(save.levels).reduce((n, l) => n + 3 - l.stars, 0);
            expect(room).toBeGreaterThanOrEqual(gate.missing);
        }
    });
});

describe('the results after a win at the gate', () => {
    const win = (stars, i, beforeStars) => {
        const facts = { outcome: 'contained', levelId: LEVELS[i].id, save: saveWith(stars), ...base };
        const gate = resultsGate({ ...facts, before: beforeStars && saveWith(beforeStars) });
        return { gate, plan: resultsActions({ ...facts, gate }) };
    };

    it('winning the last level leads to the level with the most to win', () => {
        const { gate, plan } = win(TEN, 9, TEN.slice(0, 9));
        expect(gate.open).toBe(false);
        expect(plan).toMatchObject({ primary: 'next', nextLevelId: LEVELS[1].id, nextLabel: 'Play level 2' });
    });

    it('never sends the player straight back into the level just played', () => {
        const { plan } = win(TEN, 1, TEN);
        expect(plan.nextLevelId).toBe(LEVELS[2].id);
    });

    it('the win that opens the planet says so and leads to the map', () => {
        const { gate, plan } = win([3, 3, 2, 1, 1, 1, 1, 1, 1, 1], 1, [3, 1, 2, 1, 1, 1, 1, 1, 1, 1]);
        expect(gate).toMatchObject({ open: true });
        expect(gate.text).toContain(REGIONS[1].name);
        expect(plan).toMatchObject({ primary: 'map', nextLevelId: null, mapLabel: 'Back to map' });
    });

    it('changes nothing on an ordinary win, on a loss or in the Daily', () => {
        const { gate, plan } = win([2], 0, []);
        expect(gate).toBeNull();
        expect(plan).toMatchObject({ primary: 'next', nextLevelId: LEVELS[1].id, nextLabel: 'Next level' });
        expect(resultsGate({ outcome: 'overwhelmed', levelId: LEVELS[9].id, save: saveWith(TEN), ...base })).toBeNull();
        expect(resultsGate({ outcome: 'contained', levelId: 'daily-2026-12-28', save: saveWith(TEN), ...base })).toBeNull();
    });

    it('the real results screen shows the line and the button, and clears both next time', () => {
        const els = {};
        vi.stubGlobal('document', { getElementById: (id) => (els[id] ??= { textContent: '', hidden: true, classList: { toggle() {} } }) });
        const g = Object.create(EpidemicSimulator.prototype);
        Object.assign(g, { currentLevel: LEVELS[9], save: saveWith(TEN), saveBeforeResults: saveWith(TEN.slice(0, 9)) });
        g.applyResultsActions('contained');
        expect(els['results-gate']).toMatchObject({ hidden: false, textContent: gateNotice(starGate({ save: g.save, ...base })) });
        expect(els['next-level']).toMatchObject({ hidden: false, textContent: 'Play level 2' });
        expect(g.nextLevelId).toBe(LEVELS[1].id);
        Object.assign(g, { currentLevel: LEVELS[0], save: saveWith([2]), saveBeforeResults: freshSave() });
        g.applyResultsActions('contained');
        expect(els['results-gate']).toMatchObject({ hidden: true, textContent: '' });
        expect(els['next-level'].textContent).toBe('Next level');
        vi.unstubAllGlobals();
    });

    it('the page and the map are wired to it', () => {
        expect(read('index.html')).toMatch(/id="results-gate" hidden/);
        const map = read('src/ui/globe-view.js');
        expect(map).toMatch(/if \(state\.gate\?\.best\) return state\.gate\.best\.index/);
        expect(map).toMatch(/globe-play-sub/);
    });
});

describe('the volume slider keeps its place', () => {
    const shelf = (start = {}) => {
        const data = { ...start };
        return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
    };
    afterEach(() => vi.unstubAllGlobals());

    it('is read back at the next launch, silence included', () => {
        const store = shelf();
        vi.stubGlobal('localStorage', store);
        expect(new AudioEngine().getVolume()).toBe(DEFAULT_VOLUME);
        new AudioEngine().setVolume('0.65');
        expect(new AudioEngine().getVolume()).toBe(0.65);
        new AudioEngine().setVolume('0');
        expect(new AudioEngine().getVolume()).toBe(0);
    });

    it('ignores a value it cannot use, and blocked storage', () => {
        for (const bad of ['', 'loud', '-1', '7']) expect(readVolume(shelf({ [VOLUME_KEY]: bad })), bad).toBe(DEFAULT_VOLUME);
        expect(readVolume({ getItem() { throw new Error('blocked'); } })).toBe(DEFAULT_VOLUME);
        vi.stubGlobal('localStorage', { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } });
        const engine = new AudioEngine();
        expect(() => engine.setVolume('0.5')).not.toThrow();
        expect(engine.getVolume()).toBe(0.5);
    });

    it('starts the sound at the kept volume', () => {
        vi.stubGlobal('localStorage', shelf({ [VOLUME_KEY]: '0.1' }));
        const node = () => ({ gain: { value: 1 }, connect() {} });
        const gains = [];
        vi.stubGlobal('window', { AudioContext: class { createGain() { const n = node(); gains.push(n); return n; } } });
        vi.spyOn(console, 'error').mockImplementation(() => {});
        new AudioEngine().initAudio();
        expect(gains[0].gain.value).toBe(0.1);
        vi.restoreAllMocks();
    });

    it('wakes an interrupted sound and stays quiet when iOS refuses', async () => {
        const engine = new AudioEngine();
        const resume = vi.fn(() => Promise.reject(new Error('interrupted')));
        engine.audioContext = { state: 'interrupted', resume };
        engine._wake();
        await Promise.resolve();
        expect(resume).toHaveBeenCalledTimes(1);
        engine.audioContext.state = 'running';
        engine._wake();
        expect(resume).toHaveBeenCalledTimes(1);
    });

    it('Settings has the slider too, set to the kept volume', () => {
        const sound = { music: true, effects: true, ambience: true, voices: true };
        expect(settingsMarkup({ sound, volume: 0.65 })).toMatch(/type="range"[^>]*data-act="volume"[^>]*value="0.65"/);
        expect(read('src/ui/settings.js')).toMatch(/=== 'volume'\) audio\?\.setVolume/);
    });
});
