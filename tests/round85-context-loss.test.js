import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { guardContext, RESTORE_WAIT_MS } from '../src/ui/gl-context-guard.js';
import { GRAPHICS_STOPPED, LEVEL_NOTICE_MS } from '../src/ui/globe-fallback.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Round 85: iOS can take a web view's WebGL context away while the app is in
// the background. These tests hold the guard that waits for the browser to
// restore it and otherwise rebuilds the level view.

function fakeTarget() {
    const listeners = new Map();
    return {
        hidden: false,
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            listeners.get(type)?.delete(fn);
        },
        fire(type, event = {}) {
            for (const fn of [...(listeners.get(type) || [])]) fn(event);
        },
        count(type) {
            return listeners.get(type)?.size || 0;
        },
    };
}

function fakeTimers() {
    let next = 1;
    const pending = new Map();
    return {
        setTimer: (fn, ms) => {
            const id = next++;
            pending.set(id, { fn, ms });
            return id;
        },
        clearTimer: (id) => pending.delete(id),
        pending,
        runAll() {
            for (const [id, t] of [...pending]) {
                pending.delete(id);
                t.fn();
            }
        },
    };
}

function setup(opts = {}) {
    const canvas = fakeTarget();
    const doc = fakeTarget();
    const timers = fakeTimers();
    const calls = { lost: 0, restored: 0, giveUp: 0 };
    const guard = guardContext(canvas, {
        doc,
        setTimer: timers.setTimer,
        clearTimer: timers.clearTimer,
        onLost: () => calls.lost++,
        onRestored: () => calls.restored++,
        onGiveUp: () => calls.giveUp++,
        ...opts,
    });
    return { canvas, doc, timers, calls, guard };
}

describe('round 85: guardContext', () => {
    it('prevents the default on a lost context so the browser may restore it', () => {
        const { canvas, calls, guard } = setup();
        const preventDefault = vi.fn();
        canvas.fire('webglcontextlost', { preventDefault });
        expect(preventDefault).toHaveBeenCalled();
        expect(calls.lost).toBe(1);
        expect(guard.lost()).toBe(true);
    });

    it('a restore in time cancels the rebuild', () => {
        const { canvas, timers, calls, guard } = setup();
        canvas.fire('webglcontextlost', {});
        expect(timers.pending.size).toBe(1);
        canvas.fire('webglcontextrestored', {});
        expect(timers.pending.size).toBe(0);
        expect(calls.restored).toBe(1);
        expect(calls.giveUp).toBe(0);
        expect(guard.lost()).toBe(false);
    });

    it('gives up and asks for a rebuild when no restore comes', () => {
        const { canvas, timers, calls } = setup();
        canvas.fire('webglcontextlost', {});
        expect([...timers.pending.values()][0].ms).toBe(RESTORE_WAIT_MS);
        timers.runAll();
        expect(calls.giveUp).toBe(1);
        // A late restore after giving up does not fire onRestored.
        canvas.fire('webglcontextrestored', {});
        expect(calls.restored).toBe(0);
    });

    it('waits while the page is hidden and starts the wait on return', () => {
        const { canvas, doc, timers, calls } = setup();
        doc.hidden = true;
        canvas.fire('webglcontextlost', {});
        expect(timers.pending.size).toBe(0);
        doc.hidden = false;
        doc.fire('visibilitychange');
        expect(timers.pending.size).toBe(1);
        // Hidden again before the wait ends: the wait stops.
        doc.hidden = true;
        doc.fire('visibilitychange');
        expect(timers.pending.size).toBe(0);
        doc.hidden = false;
        doc.fire('visibilitychange');
        timers.runAll();
        expect(calls.giveUp).toBe(1);
    });

    it('does nothing on visibility changes while the context is fine', () => {
        const { doc, timers } = setup();
        doc.fire('visibilitychange');
        expect(timers.pending.size).toBe(0);
    });

    it('stop removes every listener and any pending wait', () => {
        const { canvas, doc, timers, calls, guard } = setup();
        canvas.fire('webglcontextlost', {});
        guard.stop();
        expect(timers.pending.size).toBe(0);
        expect(canvas.count('webglcontextlost')).toBe(0);
        expect(canvas.count('webglcontextrestored')).toBe(0);
        expect(doc.count('visibilitychange')).toBe(0);
        canvas.fire('webglcontextlost', {});
        expect(calls.lost).toBe(1);
    });

    it('handles a missing canvas without throwing', () => {
        const g = guardContext(null);
        expect(g.lost()).toBe(false);
        expect(() => g.stop()).not.toThrow();
    });
});

// The view module touches the DOM when it loads; plain stubs are enough to
// reach the class and call rebuildAfterContextLoss on a stand-in object.
async function loadView() {
    const el = () => ({ getContext: () => null, style: {}, setAttribute() {}, setAttributeNS() {}, appendChild() {}, addEventListener() {} });
    vi.stubGlobal('document', { createElement: el, createElementNS: el, querySelector: () => null, getElementById: () => null, addEventListener() {}, head: { appendChild() {} }, body: { appendChild() {} }, documentElement: { style: {} } });
    vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) });
    return import('../src/ui/network-view-3d.js');
}

describe('round 85: the level view rebuilds itself after a lost context', () => {
    const src = read('src/ui/network-view-3d.js');
    let NetworkView;
    beforeAll(async () => {
        ({ NetworkView } = await loadView());
    });
    afterAll(() => vi.unstubAllGlobals());

    it('setup guards the canvas and teardown stops the guard', () => {
        expect(src).toMatch(/this\.contextGuard = guardContext\(canvas, \{ onGiveUp: \(\) => this\.rebuildAfterContextLoss\(\) \}\)/);
        const teardown = src.slice(src.indexOf('    teardown() {'), src.indexOf('    teardown() {') + 200);
        expect(teardown).toContain('this.contextGuard?.stop()');
    });

    it('rebuildAfterContextLoss keeps people where they stood and the camera as it was', () => {
        const nodes = [{ id: 1 }, { id: 2 }];
        const makeObjs = () => new Map(nodes.map((n) => [n.id, { pos: new THREE.Vector3(), vel: new THREE.Vector3(1, 1, 1), group: new THREE.Group() }]));
        const fake = {
            _setupArgs: { onNodeClick() {} },
            scene: {},
            _lastNodes: nodes,
            links: [],
            cam: { cx: 3, cy: 4, distance: 18, roll: 0 },
            cam3: { yaw: 1, pitch: 0.2, distance: 20, tx: 0, ty: 0, tz: 0 },
            nodeObjs: new Map([
                [1, { pos: new THREE.Vector3(1, 2, 3) }],
                [2, { pos: new THREE.Vector3(-4, 5, 0) }],
            ]),
            setup: vi.fn(function () {
                this.cam = { cx: 0, cy: 0, distance: 24, roll: 0 };
                this.nodeObjs = makeObjs();
            }),
            update: vi.fn(),
            teardown: vi.fn(),
        };
        const ok = NetworkView.prototype.rebuildAfterContextLoss.call(fake);
        expect(ok).toBe(true);
        expect(fake.setup).toHaveBeenCalledWith(fake._setupArgs);
        expect(fake.update).toHaveBeenCalledWith(nodes, [], true);
        expect(fake.nodeObjs.get(1).pos.toArray()).toEqual([1, 2, 3]);
        expect(fake.nodeObjs.get(2).group.position.toArray()).toEqual([-4, 5, 0]);
        expect(fake.nodeObjs.get(1).vel.toArray()).toEqual([0, 0, 0]);
        expect(fake.cam.distance).toBe(18);
        expect(fake.cam3.yaw).toBe(1);
    });

    it('a rebuild that cannot get a new context tears down and tells the game', () => {
        const onGraphicsFailed = vi.fn();
        const fake = {
            _setupArgs: { onGraphicsFailed },
            scene: {},
            _lastNodes: [],
            links: [],
            cam: {},
            cam3: {},
            nodeObjs: new Map(),
            setup: vi.fn(() => {
                throw new Error('no context');
            }),
            update: vi.fn(),
            teardown: vi.fn(),
        };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(NetworkView.prototype.rebuildAfterContextLoss.call(fake)).toBe(false);
        warn.mockRestore();
        expect(fake.teardown).toHaveBeenCalled();
        expect(fake.update).not.toHaveBeenCalled();
        expect(onGraphicsFailed).toHaveBeenCalledTimes(1);
        expect(fake.contextFailed).toBe(true);
    });

    it('does nothing before the first setup', () => {
        const fake = { _setupArgs: null, scene: null, setup: vi.fn() };
        expect(NetworkView.prototype.rebuildAfterContextLoss.call(fake)).toBe(false);
        expect(fake.setup).not.toHaveBeenCalled();
    });

    it('the game shows a plain notice when the graphics cannot come back', () => {
        const game = read('src/game.js');
        expect(game).toMatch(/onGraphicsFailed: \(\) => showNotification\(GRAPHICS_STOPPED, 'error', \{ duration: LEVEL_NOTICE_MS \}\)/);
        expect(GRAPHICS_STOPPED).toMatch(/open the level again/);
        expect(GRAPHICS_STOPPED).not.toMatch(/[\u2013\u2014]/);
        expect(LEVEL_NOTICE_MS).toBeGreaterThanOrEqual(8000);
    });
});

describe('round 85: the ?gl=lose playtest switch', () => {
    it('is off unless asked for', async () => {
        const { contextLossRequested } = await import('../src/ui/gl-context-guard.js');
        expect(contextLossRequested('')).toBe(false);
        expect(contextLossRequested('?map=list')).toBe(false);
        expect(contextLossRequested('?gl=lose')).toBe(true);
        expect(contextLossRequested('?map=list&gl=lose')).toBe(true);
        expect(contextLossRequested('?gl=loser')).toBe(false);
    });

    it('drops the context through WEBGL_lose_context when it is there', async () => {
        const { simulateContextLoss } = await import('../src/ui/gl-context-guard.js');
        const loseContext = vi.fn();
        expect(simulateContextLoss({ getExtension: () => ({ loseContext }) })).toBe(true);
        expect(loseContext).toHaveBeenCalledTimes(1);
        expect(simulateContextLoss({ getExtension: () => null })).toBe(false);
        expect(simulateContextLoss(null)).toBe(false);
    });

    it('the level view only simulates once per page and only for its own renderer', () => {
        const src = read('src/ui/network-view-3d.js');
        expect(src).toMatch(/contextLossRequested\(\) && !this\._lossSimulated/);
        expect(src).toMatch(/if \(this\.renderer === renderer\) simulateContextLoss\(renderer\.getContext\(\)\)/);
    });
});
