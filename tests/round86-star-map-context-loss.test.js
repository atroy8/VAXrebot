import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapSnapshot, createRebuildBudget, MAX_REBUILDS, REBUILD_WINDOW_MS } from '../src/ui/globe-resume.js';
import { fallbackNote, fallbackHomeMarkup, listMapRequested, MAP_STOPPED_NOTE, NO_GRAPHICS_NOTE, FALLBACK_NOTE } from '../src/ui/globe-fallback.js';
import { CHESTS } from '../src/config/chests.js';
import { RESTORE_WAIT_MS, contextLossRequested, mapLossRequested, SIMULATED_LOSS_DELAY_MS } from '../src/ui/gl-context-guard.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Round 86: the star map comes back in the same place after the phone takes
// its graphics away. The real map code (src/ui/globe-view.js) and the real
// screen manager run here on a small fake page; only the WebGL renderer is
// replaced, so a lost context can be played through from start to end.

const gl = vi.hoisted(() => ({ renderers: [], refuse: false }));

vi.mock('three', async (importOriginal) => {
    const real = await importOriginal();
    class WebGLRenderer {
        constructor({ canvas }) {
            if (gl.refuse) throw new Error('Error creating WebGL context.');
            this.domElement = canvas;
            this.capabilities = { getMaxAnisotropy: () => 4, maxTextureSize: 2048 };
            this.lost = false;
            this.disposed = false;
            this.frames = 0;
            gl.renderers.push(this);
        }
        setPixelRatio() {}
        setSize() {}
        getContext() {
            return { isContextLost: () => this.lost, getExtension: () => ({ loseContext: () => this.lose() }) };
        }
        render(scene, camera) {
            scene.updateMatrixWorld();
            camera.updateMatrixWorld();
            this.frames++;
        }
        dispose() {
            this.disposed = true;
        }
        lose() {
            this.lost = true;
            this.domElement.fire('webglcontextlost');
        }
    }
    return { ...real, WebGLRenderer };
});

const ctx2d = new Proxy({}, {
    get: (t, k) => t[k] ?? (/^create.*Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => ({ data: [], width: 1 })),
    set: (t, k, v) => ((t[k] = v), true),
});

// An element that remembers what is set on it. querySelector makes a child
// for a selector on first use; setting innerHTML forgets them, as a page does.
function el(tag = 'div') {
    const listeners = new Map();
    const classes = new Set();
    let html = '';
    let found = new Map();
    const node = {
        tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), style: { setProperty() {} }, dataset: {}, hidden: false, textContent: '', children: [],
        clientWidth: 390, clientHeight: 844, offsetWidth: 40, width: 300, height: 150,
        classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c),
            toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on),
        },
        get innerHTML() { return html; },
        set innerHTML(v) { html = v; found = new Map(); },
        querySelector(sel) {
            if (!found.has(sel)) found.set(sel, el(sel.includes('canvas') ? 'canvas' : 'div'));
            return found.get(sel);
        },
        querySelectorAll: () => [],
        appendChild(c) { node.children.push(c); return c; },
        append() {}, remove() {}, setAttribute() {}, removeAttribute() {}, setPointerCapture() {}, releasePointerCapture() {},
        ownerDocument: { addEventListener() {}, removeEventListener() {} },
        getRootNode: () => el(),
        getContext: () => ctx2d,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }),
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
        fire(type, event = {}) { for (const fn of [...(listeners.get(type) || [])]) fn({ preventDefault() {}, ...event }); },
    };
    return node;
}

let frames;
let screen;
let page;
function runFrame() {
    const now = frames;
    frames = new Map();
    for (const fn of now.values()) fn();
}

describe('round 86: the star map rebuilds itself in the same place', () => {
    let screens;
    let onRemount;
    let globe;
    let chestRequests; // the same copy the map reads
    const observers = [];

    beforeAll(async () => {
        vi.stubGlobal('Image', class {});
        vi.stubGlobal('location', { search: '' });
        // Loaded once and kept warm: three.js and the map are slow to import.
        vi.stubGlobal('document', { createElement: el, getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {} });
        globe = await import('../src/ui/globe-view.js');
        chestRequests = await import('../src/ui/pending-chest.js');
    }, 30000);

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
        gl.renderers.length = 0;
        gl.refuse = false;
        frames = new Map();
        let id = 0;
        screen = el();
        screen.classList.add('active');
        page = el();
        Object.assign(page, { hidden: false, createElement: el, getElementById: (x) => (x === 'welcome-screen' ? screen : null) });
        vi.stubGlobal('document', page);
        vi.stubGlobal('window', { devicePixelRatio: 2, innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }) });
        vi.stubGlobal('location', { search: '' });
        vi.stubGlobal('requestAnimationFrame', (fn) => (frames.set(++id, fn), id));
        vi.stubGlobal('cancelAnimationFrame', (x) => frames.delete(x));
        observers.length = 0;
        vi.stubGlobal('ResizeObserver', class {
            constructor() { this.on = false; observers.push(this); }
            observe() { this.on = true; }
            disconnect() { this.on = false; }
        });
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.resetModules();
        screens = await import('../src/ui/screens.js');
        onRemount = vi.fn();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });
    afterAll(() => vi.unstubAllGlobals());

    const mount = (opts = {}) => screens.mountGlobeHome({ onRemount, webgl: () => true, hasWebGL: () => true, loadGlobe: async () => globe, ...opts });
    const map = () => screen.__globe;
    const loseForGood = () => {
        gl.renderers.at(-1).lose();
        vi.advanceTimersByTime(RESTORE_WAIT_MS + 1);
    };
    const settle = () => {
        vi.advanceTimersByTime(5000);
        runFrame(); // the flight lands
        runFrame();
    };

    it('comes back on the same planet, turned the same way, with the same camera', async () => {
        await mount();
        map().leaveTitle();
        map().flyToPlanet(1);
        settle();
        const old = map();
        // The player turned the view.
        old.camera.position.x += 0.3;
        runFrame();
        const cam = old.camera.position.clone();
        const spin = old.planets[1].world.rotation.y;
        const orbit = old.planets[1].orbitGroup.position.clone();

        loseForGood();
        runFrame();

        expect(gl.renderers).toHaveLength(2);
        expect(gl.renderers[0].disposed).toBe(true);
        const now = map();
        expect(now).not.toBe(old);
        expect(now.state.mode).toBe('planet');
        expect(now.state.planet).toBe(1);
        expect(now.planets[1].world.rotation.y).toBeCloseTo(spin, 6);
        expect(now.planets[1].orbitGroup.position.distanceTo(orbit)).toBeLessThan(1e-6);
        expect(now.camera.position.distanceTo(cam)).toBeLessThan(1e-3);
        expect(screen.querySelector('#start-page').hidden).toBe(true);
        expect(screen.querySelector('#globe-back').hidden).toBe(false);
        expect(onRemount).toHaveBeenCalledTimes(1);

        // Only the new map draws from here on, with one frame queued.
        const drawn = gl.renderers[0].frames;
        runFrame();
        expect(gl.renderers[0].frames).toBe(drawn);
        expect(gl.renderers[1].frames).toBeGreaterThan(0);
        expect(frames.size).toBe(1);
        expect(observers.map((o) => o.on)).toEqual([false, true]);
    });

    it('comes back to the title, a star system and the galaxy too', async () => {
        await mount();
        runFrame();
        loseForGood();
        runFrame();
        expect(map().state.mode).toBe('title');
        expect(screen.querySelector('#start-page').hidden).toBe(false);

        map().leaveTitle();
        map().flyToSystem(1);
        settle();
        const spot = map().camera.position.clone();
        loseForGood();
        runFrame();
        expect(map().state).toMatchObject({ mode: 'system', system: 1 });
        expect(map().camera.position.distanceTo(spot)).toBeLessThan(1e-3);

        map().flyToGalaxy();
        settle();
        loseForGood();
        runFrame();
        expect(map().state.mode).toBe('galaxy');
        expect(gl.renderers).toHaveLength(4);
    });

    it('keeps the map when the browser restores the context, early or late', async () => {
        await mount();
        const r = gl.renderers[0];
        r.lose();
        r.lost = false;
        r.domElement.fire('webglcontextrestored');
        vi.advanceTimersByTime(RESTORE_WAIT_MS + 1);
        runFrame();
        expect(gl.renderers).toHaveLength(1);
        // Late: after the guard stopped waiting, before the next frame.
        loseForGood();
        r.lost = false;
        runFrame();
        expect(gl.renderers).toHaveLength(1);
        expect(r.disposed).toBe(false);
    });

    it('never rebuilds during a level; it waits for the player to come back', async () => {
        await mount();
        map().leaveTitle();
        map().flyToPlanet(0);
        settle();
        screen.classList.remove('active');
        loseForGood();
        runFrame();
        runFrame();
        expect(gl.renderers).toHaveLength(1);
        screen.classList.add('active');
        screens.refreshGlobeHome();
        expect(gl.renderers).toHaveLength(2);
        expect(map().state).toMatchObject({ mode: 'planet', planet: 0 });
        runFrame();
        expect(gl.renderers).toHaveLength(2);
    });

    it('a prize box tapped on the results still opens on the rebuilt map', async () => {
        await mount();
        map().leaveTitle();
        settle();
        screen.classList.remove('active');
        loseForGood();
        // What the results screen does when the box is tapped.
        chestRequests.requestChestOpen(CHESTS[0].id);
        screen.classList.add('active');
        screens.refreshGlobeHome();
        expect(gl.renderers).toHaveLength(2);
        expect(chestRequests.peekChestRequest()).toBe(null);
        expect(map().state.mode).toBe('planet');
    });

    it('shows the level list when a new context is refused', async () => {
        const onShowLevelList = vi.fn();
        await mount({ onShowLevelList, hasWebGL: () => false });
        gl.refuse = true;
        loseForGood();
        runFrame();
        expect(screens.globeHomeIsFallback()).toBe(true);
        expect(screen.innerHTML).toContain(MAP_STOPPED_NOTE);
        expect(onRemount).toHaveBeenCalledTimes(1);
        expect(frames.size).toBe(0);
        screen.querySelector('#fallback-play').fire('click');
        expect(onShowLevelList).toHaveBeenCalledTimes(1);
    });

    it('stops rebuilding when the phone keeps taking the graphics', async () => {
        await mount();
        for (let i = 0; i < MAX_REBUILDS; i++) {
            loseForGood();
            runFrame();
        }
        expect(gl.renderers).toHaveLength(MAX_REBUILDS + 1);
        expect(screens.globeHomeIsFallback()).toBe(false);
        loseForGood();
        runFrame();
        expect(gl.renderers).toHaveLength(MAX_REBUILDS + 1);
        expect(screens.globeHomeIsFallback()).toBe(true);
    });

    // Round 90: beating a planet with too few stars for the next one.
    it('a planet that stays shut for want of stars: the map says so and points at a level to improve', async () => {
        const { LEVELS } = await import('../src/config/levels.js');
        const { SAVE_KEY, freshSave } = await import('../src/save.js');
        const data = {};
        window.localStorage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
        const keep = (stars) => {
            data[SAVE_KEY] = JSON.stringify({ ...freshSave(), levels: Object.fromEntries(stars.map((s, i) => [LEVELS[i].id, { stars: s, completed: true, bestDeaths: 0 }])) });
        };
        const said = [];
        const box = el();
        box.appendChild = (c) => (said.push(c.textContent || c.innerHTML), c);
        page.getElementById = (x) => (x === 'welcome-screen' ? screen : x === 'notification-container' ? box : null);
        const button = () => screen.querySelector('#globe-play').innerHTML;

        keep([3, 2, 1, 1, 1, 1, 1, 1, 1]);
        await mount();
        map().leaveTitle();
        settle();
        expect(button()).toContain('Play level 10');
        expect(button()).not.toContain('star');

        keep([3, 2, 1, 1, 1, 1, 1, 1, 1, 1]); // 13 stars, 15 needed
        screens.refreshGlobeHome();
        settle();
        expect(map().state.nextIndex).toBe(2);
        expect(button()).toContain('Play level 3 again');
        expect(button()).toContain('2 more stars open Hanabi');
        expect(said.join()).toContain('2 more stars open Hanabi. Level 3 still has 2 to win.');
        expect(said.join()).not.toContain('New planet');

        keep([3, 2, 3, 1, 1, 1, 1, 1, 1, 1]);
        screens.refreshGlobeHome();
        settle();
        expect(map().state).toMatchObject({ nextIndex: 10, planet: 1, gate: null });
        expect(button()).not.toContain('star');
        expect(said.join()).toContain('New planet unlocked: Hanabi!');
    });

    it('?gl=lose-map loses the map once, 4 seconds in, and it comes back', async () => {
        location.search = '?gl=lose-map';
        await mount();
        vi.advanceTimersByTime(SIMULATED_LOSS_DELAY_MS + RESTORE_WAIT_MS + 1);
        runFrame();
        expect(gl.renderers).toHaveLength(2);
        vi.advanceTimersByTime(60000);
        runFrame();
        expect(gl.renderers).toHaveLength(2);
    });
});

describe('round 86: the pure parts', () => {
    const planet = (x, y, dur = 0) => ({ world: { rotation: { x, y } }, spin: { dur, to: { x: 9, y: 8 } } });
    const base = { state: { mode: 'planet', system: 0, planet: 1, nextIndex: 4 }, orbitT: 12, planets: [planet(1, 2), planet(3, 4, 500)], camera: { position: { x: 1, y: 2, z: 3 } }, look: { x: 0, y: 0, z: 1 }, flying: false };

    it('the snapshot is plain data and saves where a turning planet was heading', () => {
        const s = mapSnapshot(base);
        expect(JSON.parse(JSON.stringify(s))).toEqual(s);
        expect(s.spins).toEqual([{ x: 1, y: 2 }, { x: 9, y: 8 }]);
        expect(s).toMatchObject({ mode: 'planet', system: 0, planet: 1, nextIndex: 4, orbitT: 12 });
        expect(s.camera.position).toEqual({ x: 1, y: 2, z: 3 });
    });

    it('leaves the camera out in mid-flight and away from a planet', () => {
        expect(mapSnapshot({ ...base, flying: true }).camera).toBe(null);
        expect(mapSnapshot({ ...base, state: { ...base.state, mode: 'galaxy' } }).camera).toBe(null);
    });

    it('the rebuild budget refills after a minute', () => {
        const b = createRebuildBudget();
        for (let i = 0; i < MAX_REBUILDS; i++) expect(b.allow(i)).toBe(true);
        expect(b.allow(10)).toBe(false);
        expect(b.allow(REBUILD_WINDOW_MS + 10)).toBe(true);
    });

    it('the note says what happened and what to do, with no Lockdown Mode advice', () => {
        expect(fallbackNote(false, true)).toBe(MAP_STOPPED_NOTE);
        expect(fallbackNote(false)).toBe(NO_GRAPHICS_NOTE);
        expect(fallbackNote(true)).toBe(FALLBACK_NOTE);
        expect(fallbackHomeMarkup({ stopped: true })).toContain('id="fallback-play"');
        expect(MAP_STOPPED_NOTE).toMatch(/open it again/);
        expect(MAP_STOPPED_NOTE).not.toMatch(/Lockdown|[\u2013\u2014]/);
    });

    it('the two playtest switches do not trigger each other', () => {
        expect(mapLossRequested('?gl=lose-map')).toBe(true);
        expect(contextLossRequested('?gl=lose-map')).toBe(false);
        expect(mapLossRequested('?gl=lose')).toBe(false);
        expect(mapLossRequested('')).toBe(false);
    });

    it('the switches also work as a plain #name, the only part a preview link passes on', () => {
        expect(mapLossRequested('', '#gl-lose-map')).toBe(true);
        expect(mapLossRequested('', '#gl-lose')).toBe(false);
        expect(contextLossRequested('', '#gl-lose')).toBe(true);
        expect(contextLossRequested('', '#gl-lose-map')).toBe(false);
        expect(listMapRequested('', '#map-list')).toBe(true);
        expect(listMapRequested('', '')).toBe(false);
    });

    it('main.js puts the Daily button back after a rebuild', () => {
        expect(read('src/main.js')).toMatch(/onRemount: \(\) => mountHomeButtons\(\)/);
        expect(read('src/main.js')).toMatch(/mountHomeButtons = \(\) => \{\s*window\.game\.mountDailyEntry\(\);/);
    });
});
