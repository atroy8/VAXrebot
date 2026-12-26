// Round 88: the pause card shows the 3 star target and starts the same web
// over; today's Daily attempt cannot be taken twice.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { RUN_SAVE_KEY } from '../src/sim/run-save.js';
import { localDateString } from '../src/sim/daily.js';
import { starsAgainstPar } from '../src/progress.js';
import { pauseGoalText, restartConfirmText, restartOffered, RESTART_CONFIRM_MS } from '../src/ui/pause-card.js';
import { LEVELS } from '../src/config/levels.js';
import { createMemoryBackend, freshSave, writeSave, loadSave } from '../src/save.js';
import { EpidemicSimulator } from '../src/game.js';
import { COACH_FLAG } from '../src/ui/coach-model.js';
import { personFor } from '../src/ui/people.js';

vi.hoisted(() => {
    globalThis.Image ??= class {}; // src/sprites.js preloads faces on import
});

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Swap link ends for the people, the way the level view does.
function asViewLeavesIt(network) {
    const byId = new Map(network.nodes.map((n) => [n.id, n]));
    for (const l of network.links) {
        l.source = byId.get(l.source) ?? l.source;
        l.target = byId.get(l.target) ?? l.target;
    }
}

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

describe('Start this web over', () => {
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

    const names = (g) => g.network.nodes.map((n) => personFor(n.id).label);
    async function playedToDayTwo() {
        const g = await openLevelOne();
        const start = { shape: shape(g), names: names(g), deal: g.deal };
        act(g, g.deal.par.moves[0]);
        g.nextDay();
        expect(g.gameState.day).toBe(2);
        return { g, start };
    }

    it('two taps on the pause card bring the same web and people back to day 1', async () => {
        const { g, start } = await playedToDayTwo();
        const funding = loadSave(storage).funding;
        g.togglePause();
        expect(byId.get('restart-level').hidden).toBe(false);
        await g.onRestartTap();
        expect(g.gameState.day).toBe(2); // the first tap only asks
        expect(byId.get('restart-level').classList.contains('confirming')).toBe(true);
        await g.onRestartTap();
        expect(g.deal).toBe(start.deal);
        expect(shape(g)).toEqual(start.shape);
        expect(names(g)).toEqual(start.names);
        expect(g.gameState.paused).toBe(false);
        expect(g.view.paused).toBe(false);
        expect(g.gameState.stats.totalInfected).toBeLessThanOrEqual(start.deal.par.cases);
        const save = loadSave(storage);
        expect(save.funding).toBe(funding);
        expect(save.lossStreak).toEqual(freshSave().lossStreak); // not a loss
    });

    it('the old try does not come back through Continue, and the new one can wait', async () => {
        const { g } = await playedToDayTwo();
        expect(storage.getItem(RUN_SAVE_KEY)).not.toBeNull();
        g.togglePause();
        await g.restartLevel();
        expect(storage.getItem(RUN_SAVE_KEY)).toBeNull();
        act(g, g.deal.par.moves[0]);
        expect(g.waitingRun().state.day).toBe(1);
    });

    it('the ask fades, and Resume clears it', async () => {
        const { g } = await playedToDayTwo();
        g.togglePause();
        g.onRestartTap();
        vi.advanceTimersByTime(RESTART_CONFIRM_MS + 10);
        expect(g.restartArmed).toBe(false);
        g.onRestartTap();
        g.togglePause();
        expect(g.restartArmed).toBe(false);
        await g.onRestartTap(); // not paused: nothing happens
        expect(g.gameState.day).toBe(2);
    });

    it('starting over never hands out another free hint', async () => {
        const { g } = await playedToDayTwo();
        g.hintsUsed = 2;
        g.togglePause();
        await g.restartLevel();
        expect(g.hintsUsed).toBe(2);
        expect(g.gameState.stats.hintsUsed).toBe(2);
        await g.startGame(); // a real new try still starts at zero
        expect(g.hintsUsed).toBe(0);
    });

    it('an untouched level offers nothing to start over', async () => {
        const g = await openLevelOne();
        g.togglePause();
        expect(byId.get('restart-level').hidden).toBe(true);
        expect(byId.get('pause-goal').textContent).toMatch(/^3 stars: stop it at \d+ cases?\. You have \d+ cases?\.$/);
    });

    it('a restarted web can still be won with 3 stars', async () => {
        const { g } = await playedToDayTwo();
        g.togglePause();
        await g.restartLevel();
        const moves = g.deal.par.moves;
        for (let i = 0; i < 40 && !g.gameState.gameOver; i++) {
            if (!g.wrapUp) for (const m of moves.filter((x) => x.day === g.gameState.day)) act(g, m);
            g.nextDay();
        }
        expect(g.gameState.outcome).toBe('contained');
        g.showGameOver();
        expect(loadSave(storage).levels[LEVELS[0].id].stars).toBe(3);
    });

    it("today's Daily goes on where it was left, and cannot be started over", async () => {
        const g = newGame(storage);
        g.tools = tools;
        g.selectDaily();
        await g.startGame();
        act(g, g.deal.par.moves[0]);
        const before = shape(g);
        g.togglePause();
        expect(byId.get('restart-level').hidden).toBe(true);
        g.leaveLevel();
        await g.selectDaily();
        expect(g.currentScreen).toBe('game');
        expect(shape(g)).toEqual(before);
        expect(g.daily).toEqual({ date: localDateString(), practice: false });
    });

    it('a level left while paused comes back with its button reading Pause', () => {
        expect(read('src/game.js')).toMatch(/getElementById\('pause-game'\)\.setAttribute\('aria-label', 'Pause'\)/);
    });
});

describe('what the pause card says', () => {
    const par = { cases: 4, deaths: 0 };

    it('shows the target beside the count so far', () => {
        expect(pauseGoalText({ par, stats: { totalInfected: 3, totalDead: 0 } })).toBe('3 stars: stop it at 4 cases. You have 3 cases.');
        expect(pauseGoalText({ par, stats: { totalInfected: 1, totalDead: 1 } })).toBe('3 stars: stop it at 4 cases. You have 1 case, 1 lost.');
        expect(pauseGoalText({ par, stats: { totalInfected: 1 }, goal: { type: 'holdLine' } })).toMatch(/^3 stars: hold it to 4 cases/);
        expect(pauseGoalText({ par: null, stats: {} })).toBe('');
    });

    it('says 3 stars are gone exactly when the star rule does', () => {
        for (let cases = 0; cases <= 7; cases++) {
            for (let deaths = 0; deaths <= 3; deaths++) {
                for (const parDeaths of [0, 1]) {
                    const p = { cases: 4, deaths: parDeaths };
                    // Could any finish from here still earn 3? Counts only go up.
                    let open = false;
                    for (let c = cases; c <= 7; c++) for (let d = deaths; d <= 3; d++) open ||= starsAgainstPar({ outcome: 'contained', cases: c, deaths: d, population: 12 }, p) === 3;
                    const text = pauseGoalText({ par: p, stats: { totalInfected: cases, totalDead: deaths } });
                    expect(/out of reach/.test(text), `${cases} cases, ${deaths} lost`).toBe(!open);
                }
            }
        }
    });

    it('only points at Start this web over when the button is there', () => {
        const stats = { totalInfected: 9, totalDead: 0 };
        expect(pauseGoalText({ par, stats, canRestart: true })).toMatch(/Start this web over/);
        expect(pauseGoalText({ par, stats, canRestart: false })).not.toMatch(/Start this web over/);
    });

    it('is offered only for a try that can be taken again', () => {
        expect(restartOffered({ started: true })).toBe(true);
        expect(restartOffered({ started: false })).toBe(false);
        expect(restartOffered({ started: true, gameOver: true })).toBe(false);
        expect(restartOffered({ started: true, demo: true })).toBe(false);
        expect(restartOffered({ started: true, daily: { practice: false } })).toBe(false);
        expect(restartOffered({ started: true, daily: { practice: true } })).toBe(true);
    });

    it('the ask says what is lost, and warns about spent power-ups only when there are any', () => {
        expect(restartConfirmText({ stats: { powerUpsUsed: 0 } }).sub).toBe('Same web, back to day 1.');
        expect(restartConfirmText({ stats: { powerUpsUsed: 1 } }).sub).toMatch(/power-ups stay spent/);
    });

    it('is wired, at least 44 px tall, hidden outside the pause card, and explained in Help', () => {
        const html = read('index.html');
        expect(html).toContain('id="pause-goal"');
        expect(html).toMatch(/id="resume-game"[\s\S]*id="restart-level"[\s\S]*id="leave-level"/);
        const css = read('src/ui/pause-card.css');
        expect(css).toContain('.pause-goal, .restart-level-btn { display: none; }');
        for (const [, px] of css.matchAll(/min-height: (\d+)px/g)) expect(Number(px)).toBeGreaterThanOrEqual(44);
        expect(read('public/support.html')).toMatch(/start the same web over from day 1/);
    });
});
