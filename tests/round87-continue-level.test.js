import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { packRun, unpackRun, runStarted, RUN_SAVE_KEY, RUN_SAVE_VERSION } from '../src/sim/run-save.js';
import { dealLevelCached, startDeal } from '../src/sim/dealer.js';
import { applyMove } from '../src/sim/solver.js';
import { advanceDay } from '../src/sim/actions.js';
import { dailyLevel, dailySeed, localDateString } from '../src/sim/daily.js';
import { continueButtonText } from '../src/ui/continue-button.js';
import { GRAPHICS_STOPPED } from '../src/ui/globe-fallback.js';
import { LEVELS, levelById } from '../src/config/levels.js';
import { createMemoryBackend, freshSave, writeSave, loadSave } from '../src/save.js';
import { EpidemicSimulator } from '../src/game.js';
import { COACH_FLAG } from '../src/ui/coach-model.js';
import { castLevel, personFor } from '../src/ui/people.js';

vi.hoisted(() => {
    globalThis.Image ??= class {}; // src/sprites.js preloads faces on import
});

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-25';
const opts = { today: TODAY, findLevel: levelById };

// Swap link ends for the people, the way the level view does.
function asViewLeavesIt(network) {
    const byId = new Map(network.nodes.map((n) => [n.id, n]));
    for (const l of network.links) {
        l.source = byId.get(l.source) ?? l.source;
        l.target = byId.get(l.target) ?? l.target;
    }
}

// Best play from the run's current day to the end.
function playOn(run, moves, { stopAfterDay = Infinity } = {}) {
    let result = null;
    for (let guard = 0; guard < 60 && !result; guard++) {
        if (run.state.day > stopAfterDay) return null;
        for (const m of moves.filter((x) => x.day === run.state.day)) expect(applyMove(run, m)).toBeTruthy();
        result = advanceDay(run.state, run.network, { scenario: run.scenario, difficulty: run.difficulty }).result;
    }
    return result;
}

describe('a level in progress as plain data', () => {
    it('on every level, closing the app after day 1 changes nothing about how it ends', () => {
        let checked = 0;
        for (const level of LEVELS) {
            const deal = dealLevelCached(level, 7);
            if (!deal.par) continue;
            const straight = startDeal(deal);
            const end = playOn(straight, deal.par.moves);

            const first = startDeal(deal);
            asViewLeavesIt(first.network);
            playOn(first, deal.par.moves, { stopAfterDay: 1 });
            if (first.state.gameOver || first.state.day < 2) continue;
            const raw = packRun({ level, deal, state: first.state, network: first.network, castSeed: 5 });
            const back = unpackRun(raw, opts);
            expect(back, level.id).not.toBeNull();
            expect(back.deal.scenario, level.id).toEqual(deal.scenario);
            expect(back.deal.difficulty, level.id).toEqual(deal.difficulty);
            expect(back.state.usedOnPeople).toBeInstanceOf(Set);
            const end2 = playOn({ state: back.state, network: back.network, scenario: back.deal.scenario, difficulty: back.deal.difficulty }, deal.par.moves);
            expect(end2, level.id).toBe(end);
            expect(back.state.day, level.id).toBe(straight.state.day);
            expect(back.state.stats, level.id).toEqual(JSON.parse(JSON.stringify(straight.state.stats)));
            checked++;
        }
        expect(checked).toBeGreaterThan(70); // of 80
    }, 120000);

    it('packing does not change the running level', () => {
        const deal = dealLevelCached(LEVELS[0], 3);
        const run = startDeal(deal);
        asViewLeavesIt(run.network);
        const link = run.network.links[0];
        packRun({ level: LEVELS[0], deal, state: run.state, network: run.network });
        expect(run.network.links[0]).toBe(link);
        expect(link.source).toBe(run.network.nodes.find((n) => n.id === link.source.id));
        expect(run.state.usedOnPeople).toBeInstanceOf(Set);
    });

    it('damaged, old, finished and out of date runs are thrown away', () => {
        const level = LEVELS[0];
        const deal = dealLevelCached(level, 3);
        const run = startDeal(deal);
        const good = JSON.parse(packRun({ level, deal, state: run.state, network: run.network }));
        const tryIt = (change) => {
            const d = structuredClone(good);
            change(d);
            return unpackRun(JSON.stringify(d), opts);
        };
        expect(tryIt(() => {})).not.toBeNull();
        expect(unpackRun('{"half', opts)).toBeNull();
        expect(unpackRun('null', opts)).toBeNull();
        expect(tryIt((d) => (d.version = RUN_SAVE_VERSION + 1))).toBeNull();
        expect(tryIt((d) => (d.state.gameOver = true))).toBeNull();
        expect(tryIt((d) => (d.levelId = 'gone-1'))).toBeNull();
        expect(tryIt((d) => (d.links[0].source = 999))).toBeNull();
        expect(tryIt((d) => delete d.deal.scenario)).toBeNull();
        expect(tryIt((d) => (d.nodes = []))).toBeNull();
    });

    it('a Daily waits only on its own date', () => {
        const level = dailyLevel(TODAY);
        const deal = dealLevelCached(level, dailySeed(TODAY));
        const run = startDeal(deal);
        const raw = packRun({ level, daily: { date: TODAY }, deal, state: run.state, network: run.network });
        expect(unpackRun(raw, opts).dailyDate).toBe(TODAY);
        expect(unpackRun(raw, { ...opts, today: '2026-12-26' })).toBeNull();
    });

    it('an untouched level is not worth keeping', () => {
        const run = startDeal(dealLevelCached(LEVELS[0], 3));
        expect(runStarted(run.state)).toBe(false);
        run.state.dailyUsage.severLink = 1;
        expect(runStarted(run.state)).toBe(true);
        expect(runStarted({ day: 2, stats: {}, dailyUsage: {} })).toBe(true);
        expect(runStarted(null)).toBe(false);
    });
});

// ---- The real game methods on a small fake page --------------------------------

function fakeEl() {
    const kids = new Map();
    const classes = new Set();
    const on = {};
    const node = {
        style: { setProperty() {}, removeProperty() {} }, dataset: {}, hidden: false, textContent: '', innerHTML: '', className: '', children: [], childNodes: [], value: '',
        clientWidth: 390, clientHeight: 844, offsetWidth: 40, offsetHeight: 40, scrollWidth: 0, scrollHeight: 0,
        classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c),
            toggle: (c, v = !classes.has(c)) => (v ? classes.add(c) : classes.delete(c), v),
        },
        querySelector(s) { if (!kids.has(s)) kids.set(s, fakeEl()); return kids.get(s); },
        querySelectorAll: () => [],
        appendChild(c) { if (c.id) byId.set(c.id, c); return c; },
        append() {}, prepend() {}, insertBefore() {}, insertAdjacentHTML() {}, insertAdjacentElement() {}, replaceChildren() {}, remove() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, contains: () => false, focus() {}, animate: () => ({ cancel() {} }),
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
        addEventListener: (t, f) => (on[t] = f), removeEventListener() {}, closest: () => null,
        click: () => on.click?.({ target: node }),
    };
    return node;
}
let byId;
const quiet = () => new Proxy({}, { get: (t, k) => (k === 'isMusicEnabled' ? () => false : () => {}) });

function newGame(storage) {
    const g = Object.create(EpidemicSimulator.prototype);
    Object.assign(g, {
        storage, save: loadSave(storage), currentScreen: 'welcome', tools: undefined, difficulties: {}, selectedTool: null, activeDifficulty: null,
        audio: quiet(), haptics: quiet(), viewLoader: quiet(), monetization: quiet(), lastR: null,
        autoAdvance: { cancel() {}, start() {}, hold() {}, isRunning: () => false },
        view: {
            setup() {}, animateSever() {}, animateVirus() {}, animateDeath() {}, setToolMode() {}, linkKind: () => 'normal', screenPoint: () => null, nodeObjs: new Map(),
            setPaused(p) { this.paused = p; },
            update(nodes, links) { asViewLeavesIt({ nodes, links }); },
        },
    });
    return g;
}

describe('the game keeps a level through a restart', () => {
    let storage;
    let tools;
    beforeEach(async () => {
        vi.useFakeTimers({ now: new Date(2026, 11, 25, 12) });
        byId = new Map();
        const doc = {
            hidden: false, body: fakeEl(), documentElement: fakeEl(), head: fakeEl(),
            getElementById(id) {
                if (id === 'continue-btn' || id === 'daily-btn') return byId.get(id) || null;
                if (!byId.has(id)) byId.set(id, fakeEl());
                return byId.get(id);
            },
            querySelector(s) { return this.getElementById(`q:${s}`); },
            querySelectorAll: () => [], createElement: () => fakeEl(), createElementNS: () => fakeEl(), createTextNode: () => fakeEl(), createDocumentFragment: () => fakeEl(),
            addEventListener() {}, removeEventListener() {},
        };
        vi.stubGlobal('document', doc);
        vi.stubGlobal('window', { matchMedia: () => ({ matches: true }), addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, innerWidth: 390, innerHeight: 844, performance, setTimeout: () => 0, setInterval: () => 0, clearInterval() {}, cancelAnimationFrame() {}, localStorage: { getItem: (k) => (k === COACH_FLAG ? 'true' : null), setItem() {} } });
        vi.stubGlobal('requestAnimationFrame', () => 0);
        vi.stubGlobal('cancelAnimationFrame', () => {});
        storage = createMemoryBackend();
        const save = freshSave();
        writeSave(storage, save);
        ({ tools } = await import('../src/config/tools.js'));
    });
    afterEach(async () => {
        vi.useRealTimers();
        await vi.dynamicImportSettled(); // the game's lazy imports, while the page is still there
        vi.unstubAllGlobals();
    });

    // Level 1 opened through the briefing, as a player would.
    async function openLevelOne() {
        const g = newGame(storage);
        g.tools = tools;
        g.selectLevel(LEVELS[0].id);
        await g.startGame();
        return g;
    }
    const act = (g, m) => {
        if (m.toolId === 'severLink') g.applyToolToLink(g.network.links.find((l) => new Set([l.source.id, l.target.id]).has(m.a) && new Set([l.source.id, l.target.id]).has(m.b)));
        else g.applyToolToNode(m.toolId, g.network.nodes.find((n) => n.id === m.node));
    };
    const shape = (g) => ({ day: g.gameState.day, usage: g.gameState.dailyUsage, people: g.network.nodes.map((n) => [n.id, n.state, n.daysInfected]), lines: g.network.links.map((l) => [l.source.id, l.target.id]) });

    it('nothing waits until the first move, then the exact level does, with the same people', async () => {
        const g = await openLevelOne();
        expect(storage.getItem(RUN_SAVE_KEY)).toBeNull();
        act(g, g.deal.par.moves[0]);
        expect(storage.getItem(RUN_SAVE_KEY)).not.toBeNull();
        const names = g.network.nodes.map((n) => personFor(n.id).label);

        castLevel('norse', 99); // the page is gone, so is its cast
        const again = newGame(storage);
        again.tools = tools;
        again.mountContinueEntry();
        expect(byId.get('continue-btn')?.hidden ?? false).toBe(false);
        await again.continueRun();
        expect(again.currentScreen).toBe('game');
        expect(shape(again)).toEqual(shape(g));
        expect(again.network.nodes.map((n) => personFor(n.id).label)).toEqual(names);
        expect(again.currentLevel.id).toBe(LEVELS[0].id);
        expect(again.gameState.paused).toBe(false);
    });

    it('Back to star map keeps it, and Continue wakes a paused level up', async () => {
        const g = await openLevelOne();
        act(g, g.deal.par.moves[0]);
        const before = shape(g);
        g.togglePause();
        g.leaveLevel();
        expect(g.currentScreen).toBe('welcome');
        await g.continueRun();
        expect(shape(g)).toEqual(before);
        expect(g.gameState.paused).toBe(false);
        expect(g.view.paused).toBe(false);
    });

    it('a first move taken back is taken back after a restart too', async () => {
        const g = await openLevelOne();
        const lines = g.network.links.length;
        act(g, g.deal.par.moves.find((m) => m.toolId === 'severLink'));
        g.undoLast();
        const run = g.waitingRun();
        expect(run.network.links.length).toBe(lines);
        expect(run.state.dailyUsage.severLink).toBe(0);
    });

    it('the finished level pays once and stops waiting', async () => {
        const g = await openLevelOne();
        act(g, g.deal.par.moves[0]);
        const b = newGame(storage);
        b.tools = tools;
        await b.continueRun();
        for (const m of g.deal.par.moves.slice(1).filter((x) => x.day === 1)) act(b, m);
        for (let i = 0; i < 40 && !b.gameState.gameOver; i++) {
            if (!b.wrapUp) for (const m of g.deal.par.moves.filter((x) => x.day === b.gameState.day && x.day > 1)) act(b, m);
            b.nextDay();
        }
        expect(b.gameState.outcome).toBe('contained');
        // Closed in the second before the results: the last day is still there.
        expect(b.waitingRun()).not.toBeNull();
        b.showGameOver();
        expect(b.waitingRun()).toBeNull();
        const banked = loadSave(storage);
        expect(banked.levels[LEVELS[0].id].stars).toBe(3);
        await b.continueRun(); // nothing waits: no second payout
        expect(loadSave(storage).funding).toBe(banked.funding);
    });

    it('opening another level leaves the first one waiting until a move is made there', async () => {
        const g = await openLevelOne();
        act(g, g.deal.par.moves[0]);
        const raw = storage.getItem(RUN_SAVE_KEY);
        g.beginDeal({ seed: 12 });
        await g.startGame();
        expect(storage.getItem(RUN_SAVE_KEY)).toBe(raw);
    });

    it('a level the save no longer unlocks does not wait, and storage that fails never stops play', async () => {
        const locked = LEVELS.at(-1);
        const deal = dealLevelCached(locked, 1);
        const run = startDeal(deal);
        run.state.day = 2;
        storage.setItem(RUN_SAVE_KEY, packRun({ level: locked, deal, state: run.state, network: run.network }));
        const g = newGame(storage);
        expect(g.waitingRun()).toBeNull();
        storage.setItem = () => { throw new Error('full'); };
        const h = newGame(storage);
        Object.assign(h, { tools, currentLevel: LEVELS[0], deal: dealLevelCached(LEVELS[0], 3), gameState: run.state, network: run.network });
        expect(() => h.rememberRun()).not.toThrow();
    });
    it('today comes from the player\'s own calendar', () => {
        expect(localDateString()).toBe(TODAY);
    });
});

describe('what the player sees', () => {
    it('the button names the level and the day', () => {
        expect(continueButtonText(null)).toBeNull();
        expect(continueButtonText({ level: { name: 'Harbor Market' }, state: { day: 3 } })).toEqual({ title: 'Continue', sub: 'Harbor Market, day 3' });
    });

    it('the pause card has a way out, and touch targets are at least 44 px', () => {
        expect(read('index.html')).toMatch(/id="leave-level">Back to star map</);
        const css = read('src/ui/continue-button.css');
        for (const [, px] of css.matchAll(/min-height: (\d+)px/g)) expect(Number(px)).toBeGreaterThanOrEqual(44);
        expect(css).toContain('.continue-btn[hidden] { display: none; }');
        // One row clear of the Daily button (48 px tall) on the map and the title.
        expect(css).toMatch(/top: calc\(env\(safe-area-inset-top, 0px\) \+ 186px\)/);
        expect(css).toMatch(/bottom: calc\(env\(safe-area-inset-bottom, 0px\) \+ 182px\)/);
        expect(read('src/ui/meta.css')).toMatch(/top: calc\(env\(safe-area-inset-top, 0px\) \+ 126px\)/);
    });

    it('the lost graphics notice and the help page name buttons that exist', () => {
        expect(GRAPHICS_STOPPED).toMatch(/Pause, then Back to star map, then Continue/);
        expect(read('public/support.html')).toMatch(/Tap Continue on the title or the star map/);
    });

    it('Reset progress clears it, and a rebuilt map gets the button back', () => {
        expect(read('src/game.js')).toMatch(/resetSave\(this\.storage\);\s*this\.forgetRun\(\);/);
        const main = read('src/main.js');
        expect(main).toMatch(/onRemount: \(\) => mountHomeButtons\(\)/);
        expect(main).toContain('window.game.mountContinueEntry()');
    });
});
