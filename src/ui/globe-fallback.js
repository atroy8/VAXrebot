// Round 82: a home screen that works without 3D.
//
// The star map is drawn with WebGL (three.js). When a phone cannot start
// WebGL (iOS Lockdown Mode turns it off in web views, a low-memory phone can
// lose the context, or the lazy 3D chunk fails to load), the title screen
// used to stay on "Loading the galaxy..." for good, the people piled up in the
// top-left corner and Play did nothing: the whole game was unreachable.
// Levels themselves are 2D by default and need no WebGL, so this screen keeps
// the title and a Play button that opens the plain level list instead.

import './start-page.css';
import './globe-fallback.css';

// True when the browser can make a WebGL context. `doc` is injectable so the
// check can be tested without a browser.
export function webglAvailable(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || typeof doc.createElement !== 'function') return false;
    try {
        const canvas = doc.createElement('canvas');
        if (!canvas || typeof canvas.getContext !== 'function') return false;
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) return false;
        // Free the test context at once so it does not count against the
        // browser's limit on live WebGL contexts.
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
        return true;
    } catch {
        return false;
    }
}

// Open the game with ?map=list to see this screen on any device (for
// playtesting the fallback).
export function listMapRequested(search = typeof location !== 'undefined' ? location.search : '') {
    return /[?&]map=list(&|$)/.test(search || '');
}

// The check mountGlobeHome uses: WebGL works and the list was not asked for.
export function canShowStarMap(doc, search) {
    return !listMapRequested(search) && webglAvailable(doc);
}

export const FALLBACK_NOTE = 'The 3D star map could not start on this device, so your levels are in a list instead. Everything else plays the same.';

export function fallbackHomeMarkup() {
    return `
        <div class="globe-home fallback-home" id="fallback-home">
            <div class="start-page">
                <div class="start-top">
                    <h1 class="start-title"><span>Galactic</span> <span>Outbreak</span></h1>
                    <p class="start-tagline">The galaxy's last hope.</p>
                </div>
                <p class="fallback-note">${FALLBACK_NOTE}</p>
                <button type="button" class="start-play" id="fallback-play">Play</button>
            </div>
        </div>`;
}

// Replaces whatever the failed 3D view left in `screen` with the fallback
// home. Play calls onPlay (main.js opens the level list).
export function mountFallbackHome(screen, { onPlay } = {}) {
    if (!screen) return null;
    screen.innerHTML = fallbackHomeMarkup();
    const play = screen.querySelector('#fallback-play');
    play?.addEventListener('click', () => onPlay?.());
    return { fallback: true, refresh() {} };
}
