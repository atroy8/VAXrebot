import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    webglAvailable,
    listMapRequested,
    canShowStarMap,
    fallbackHomeMarkup,
    mountFallbackHome,
    FALLBACK_NOTE,
} from '../src/ui/globe-fallback.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// A tiny stand-in for a DOM element: enough for innerHTML, one querySelector
// and click listeners.
function fakeScreen() {
    const listeners = [];
    const play = {
        addEventListener: (type, fn) => listeners.push({ type, fn }),
        click: () => listeners.filter((l) => l.type === 'click').forEach((l) => l.fn()),
    };
    return {
        id: 'welcome-screen',
        innerHTML: 'Loading the galaxy...',
        querySelector: (sel) => (sel === '#fallback-play' ? play : null),
        play,
    };
}

function fakeDoc(getContext) {
    return { createElement: () => ({ getContext }) };
}

describe('round 82: WebGL check', () => {
    it('is true when the browser makes a WebGL context, and frees it', () => {
        const loseContext = vi.fn();
        const doc = fakeDoc((kind) => (kind === 'webgl2' ? { getExtension: () => ({ loseContext }) } : null));
        expect(webglAvailable(doc)).toBe(true);
        expect(loseContext).toHaveBeenCalledOnce();
    });

    it('falls back to WebGL 1', () => {
        expect(webglAvailable(fakeDoc((kind) => (kind === 'webgl' ? {} : null)))).toBe(true);
    });

    it('is false with no context, a throwing canvas or no document', () => {
        expect(webglAvailable(fakeDoc(() => null))).toBe(false);
        expect(webglAvailable(fakeDoc(() => { throw new Error('blocked'); }))).toBe(false);
        expect(webglAvailable({ createElement: () => ({}) })).toBe(false);
        expect(webglAvailable(null)).toBe(false);
    });

    it('?map=list forces the list on any device', () => {
        expect(listMapRequested('?map=list')).toBe(true);
        expect(listMapRequested('?ads=preview&map=list')).toBe(true);
        expect(listMapRequested('?map=listing')).toBe(false);
        expect(listMapRequested('')).toBe(false);
        const gl = fakeDoc(() => ({}));
        expect(canShowStarMap(gl, '')).toBe(true);
        expect(canShowStarMap(gl, '?map=list')).toBe(false);
        expect(canShowStarMap(fakeDoc(() => null), '')).toBe(false);
    });
});

describe('round 82: fallback home', () => {
    it('keeps the title and a Play button, and says plainly why the map is a list', () => {
        const html = fallbackHomeMarkup();
        expect(html).toContain('Galactic');
        expect(html).toContain('Outbreak');
        expect(html).toContain('id="fallback-play"');
        expect(html).toContain(FALLBACK_NOTE);
        expect(html).not.toContain('Loading the galaxy');
        expect(html).not.toContain('on-start'); // so Settings and the Daily button show
        expect(FALLBACK_NOTE).not.toMatch(/\u2014/);
    });

    it('Play opens the level list', () => {
        const screen = fakeScreen();
        const onPlay = vi.fn();
        const api = mountFallbackHome(screen, { onPlay });
        expect(screen.innerHTML).toContain('fallback-home');
        expect(api.fallback).toBe(true);
        expect(() => api.refresh()).not.toThrow();
        screen.play.click();
        expect(onPlay).toHaveBeenCalledOnce();
    });

    it('Play is a big tap target and the Daily button moves clear of the title', () => {
        const css = read('src/ui/globe-fallback.css');
        expect(css).toMatch(/\.fallback-home \.daily-btn\s*\{[^}]*top:\s*auto/);
        expect(css).toMatch(/\.fallback-home \.start-page\s*\{[^}]*pointer-events:\s*auto/);
        const startCss = read('src/ui/start-page.css');
        expect(startCss).toMatch(/\.start-play\s*\{[^}]*min-height:\s*68px/);
    });
});

describe('round 82: mountGlobeHome never leaves the player stuck', () => {
    let screen;
    beforeEach(() => {
        vi.resetModules();
        screen = fakeScreen();
        globalThis.document = { getElementById: (id) => (id === 'welcome-screen' ? screen : null) };
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
        delete globalThis.document;
        vi.restoreAllMocks();
    });

    it('without WebGL it shows the fallback and never loads three.js', async () => {
        const { mountGlobeHome, globeHomeIsFallback } = await import('../src/ui/screens.js');
        const loadGlobe = vi.fn();
        const onShowLevelList = vi.fn();
        await mountGlobeHome({ onShowLevelList, webgl: () => false, loadGlobe });
        expect(loadGlobe).not.toHaveBeenCalled();
        expect(globeHomeIsFallback()).toBe(true);
        screen.play.click();
        expect(onShowLevelList).toHaveBeenCalledOnce();
    });

    it('when the 3D view throws while starting, it falls back', async () => {
        const { mountGlobeHome, globeHomeIsFallback } = await import('../src/ui/screens.js');
        const api = await mountGlobeHome({
            webgl: () => true,
            loadGlobe: async () => ({ initGlobeView: () => { throw new Error('Error creating WebGL context.'); } }),
        });
        expect(api.fallback).toBe(true);
        expect(globeHomeIsFallback()).toBe(true);
        expect(screen.innerHTML).toContain('fallback-play');
    });

    it('when the 3D chunk fails to load, it falls back', async () => {
        const { mountGlobeHome } = await import('../src/ui/screens.js');
        const api = await mountGlobeHome({ webgl: () => true, loadGlobe: () => Promise.reject(new Error('chunk failed')) });
        expect(api.fallback).toBe(true);
    });

    it('with WebGL it still uses the 3D star map', async () => {
        const { mountGlobeHome, globeHomeIsFallback } = await import('../src/ui/screens.js');
        const globe = { refresh() {} };
        const initGlobeView = vi.fn(() => globe);
        const api = await mountGlobeHome({ webgl: () => true, loadGlobe: async () => ({ initGlobeView }) });
        expect(api).toBe(globe);
        expect(initGlobeView).toHaveBeenCalledWith(screen, expect.any(Object));
        expect(globeHomeIsFallback()).toBe(false);
    });

    it('main.js wires Play on the fallback to the level list', () => {
        const main = read('src/main.js');
        expect(main).toMatch(/onShowLevelList:\s*\(\)\s*=>\s*window\.game\.showScreen\('menu'\)/);
    });
});
