import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    FALLBACK_NOTE,
    NO_GRAPHICS_NOTE,
    LEVEL_NEEDS_GRAPHICS,
    LEVEL_NOTICE_MS,
    LOCKDOWN_PATH,
    fallbackNote,
    fallbackHomeMarkup,
    mountFallbackHome,
} from '../src/ui/globe-fallback.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Round 83: the people in a level are drawn with WebGL (network-view-3d.js),
// in 2D as well as 3D. Round 82's fallback home promised "Everything else
// plays the same" even when the device had no WebGL at all, and Begin
// Containment then threw inside view.setup and left the player on the
// briefing with no word. These tests hold the honest copy and the guard.

describe('round 83: honest copy when 3D graphics are off', () => {
    it('the list note is kept for a device that has WebGL', () => {
        expect(fallbackNote(true)).toBe(FALLBACK_NOTE);
        expect(fallbackHomeMarkup()).toContain(FALLBACK_NOTE);
    });

    it('without WebGL the home says the levels need 3D graphics and how to turn them on', () => {
        expect(fallbackNote(false)).toBe(NO_GRAPHICS_NOTE);
        const html = fallbackHomeMarkup({ webgl: false });
        expect(html).toContain(NO_GRAPHICS_NOTE);
        expect(html).not.toContain('Everything else plays the same');
        expect(html).toContain('id="fallback-play"');
        expect(NO_GRAPHICS_NOTE).toContain('Lockdown Mode');
        expect(NO_GRAPHICS_NOTE).toContain(LOCKDOWN_PATH);
    });

    it('the level notice names the cause and the way out, and stays up long enough to read', () => {
        expect(LEVEL_NEEDS_GRAPHICS).toMatch(/3D graphics/);
        expect(LEVEL_NEEDS_GRAPHICS).toContain(LOCKDOWN_PATH);
        expect(LEVEL_NOTICE_MS).toBeGreaterThanOrEqual(8000);
    });

    it('no em or en dashes in the new copy', () => {
        for (const t of [NO_GRAPHICS_NOTE, LEVEL_NEEDS_GRAPHICS, LOCKDOWN_PATH]) expect(t).not.toMatch(/[\u2013\u2014]/);
    });

    it('mountFallbackHome passes the WebGL state to the note', () => {
        const screen = { innerHTML: '', querySelector: () => null };
        mountFallbackHome(screen, { webgl: false });
        expect(screen.innerHTML).toContain(NO_GRAPHICS_NOTE);
        mountFallbackHome(screen, {});
        expect(screen.innerHTML).toContain(FALLBACK_NOTE);
    });
});

describe('round 83: mountGlobeHome picks the note from the real WebGL state', () => {
    let screen;
    beforeEach(() => {
        vi.resetModules();
        screen = { innerHTML: '', querySelector: () => null };
        globalThis.document = { getElementById: (id) => (id === 'welcome-screen' ? screen : null) };
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        delete globalThis.document;
        vi.restoreAllMocks();
    });

    it('no WebGL: graphics note', async () => {
        const { mountGlobeHome } = await import('../src/ui/screens.js');
        await mountGlobeHome({ webgl: () => false, hasWebGL: () => false, loadGlobe: vi.fn() });
        expect(screen.innerHTML).toContain(NO_GRAPHICS_NOTE);
    });

    it('?map=list or a failed 3D chunk with WebGL working: list note', async () => {
        const { mountGlobeHome } = await import('../src/ui/screens.js');
        await mountGlobeHome({ webgl: () => true, hasWebGL: () => true, loadGlobe: () => Promise.reject(new Error('chunk failed')) });
        expect(screen.innerHTML).toContain(FALLBACK_NOTE);
    });
});

describe('round 83: Begin Containment never fails silently', () => {
    const game = read('src/game.js');
    const start = game.slice(game.indexOf('async startGame()'), game.indexOf('this.view.update(this.network.nodes, this.network.links, true);'));

    it('checks WebGL before loading the view and says why it stops', () => {
        expect(start).toMatch(/if \(!this\.view && !webglAvailable\(\)\) \{\s*showNotification\(LEVEL_NEEDS_GRAPHICS, 'error', \{ duration: LEVEL_NOTICE_MS \}\);\s*return;/);
        expect(start.indexOf('webglAvailable()')).toBeLessThan(start.indexOf('this.viewLoader.load()'));
    });

    it('a view that cannot start is torn down, forgotten and explained, so the next tap retries', () => {
        expect(start).toMatch(/try \{\s*this\.view\.setup\(/);
        const c = start.slice(start.indexOf('} catch (err) {', start.indexOf('this.view.setup(')));
        expect(c).toMatch(/this\.view\.teardown\?\.\(\)/);
        expect(c).toMatch(/this\.view = null;/);
        expect(c).toMatch(/showNotification\(LEVEL_NEEDS_GRAPHICS/);
        expect(c.indexOf('return;')).toBeLessThan(c.indexOf("this.showScreen('game')") === -1 ? Infinity : c.indexOf("this.showScreen('game')"));
    });
});

describe('round 83: toasts can stay up longer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.resetModules();
        globalThis.Image = class { };
    });
    afterEach(() => {
        vi.useRealTimers();
        delete globalThis.document;
        delete globalThis.Image;
    });

    function fakeDom() {
        const children = [];
        const container = {
            children,
            appendChild: (n) => { children.push(n); n.remove = () => children.splice(children.indexOf(n), 1); },
            get firstChild() { return children[0]; },
        };
        globalThis.document = {
            getElementById: (id) => (id === 'notification-container' ? container : null),
            createElement: () => ({ dataset: {}, style: {}, className: '', textContent: '' }),
            querySelector: () => null,
            querySelectorAll: () => [],
        };
        return container;
    }

    it('a duration keeps the toast past the usual 3 seconds', async () => {
        const { showNotification } = await import('../src/ui/panels.js');
        const c = fakeDom();
        showNotification('Read me slowly', 'error', { duration: 9000 });
        vi.advanceTimersByTime(4000);
        expect(c.children[0].dataset.leaving).toBeUndefined();
        vi.advanceTimersByTime(5100);
        expect(c.children[0]?.dataset.leaving ?? '1').toBe('1');
    });

    it('without a duration it still fades after 3 seconds', async () => {
        const { showNotification } = await import('../src/ui/panels.js');
        const c = fakeDom();
        showNotification('Quick one', 'info');
        vi.advanceTimersByTime(3100);
        expect(c.children[0].dataset.leaving).toBe('1');
    });
});

describe('round 83: the help page explains the graphics notice', () => {
    it('names WebGL, Lockdown Mode and the same settings path', () => {
        const html = read('public/support.html');
        expect(html).toContain('The game says 3D graphics are off');
        expect(html).toContain('WebGL');
        expect(html).toContain(LOCKDOWN_PATH.replace('&', '&amp;'));
        expect(html).not.toMatch(/[\u2013\u2014]/);
    });
});
