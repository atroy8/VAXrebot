// Round 82: a home screen that works without 3D.
//
// The star map is drawn with WebGL (three.js). When a phone cannot start
// WebGL (iOS Lockdown Mode turns it off in web views, a low-memory phone can
// lose the context, or the lazy 3D chunk fails to load), the title screen
// used to stay on "Loading the galaxy..." for good, the people piled up in the
// top-left corner and Play did nothing: the whole game was unreachable.
// This screen keeps the title and a Play button that opens the plain level
// list instead. Levels draw their people with WebGL too (round 83), so when
// WebGL itself is missing the note says so and how to turn it back on.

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
// playtesting the fallback), or #map-list in a nightly preview, whose link
// passes on a plain #name but no ?query.
export function listMapRequested(search = typeof location !== 'undefined' ? location.search : '', hash = typeof location !== 'undefined' ? location.hash : '') {
    return /[?&]map=list(&|$)/.test(search || '') || hash === '#map-list';
}

// The check mountGlobeHome uses: WebGL works and the list was not asked for.
export function canShowStarMap(doc, search) {
    return !listMapRequested(search) && webglAvailable(doc);
}

export const FALLBACK_NOTE = 'The 3D star map could not start on this device, so your levels are in a list instead. Everything else plays the same.';

// Round 83: the people in a level are drawn with WebGL too (in 2D and 3D,
// src/ui/network-view-3d.js), so when the device has no WebGL at all the
// levels cannot open either. Saying "everything else plays the same" would
// then be untrue, so the note says what is off and the way to turn it on.
// The usual cause on an iPhone is Lockdown Mode, which turns WebGL off in web
// views; it can be switched off for one app or site.
export const LOCKDOWN_PATH = 'Settings, Privacy & Security, Lockdown Mode, Configure Web Browsing';
export const NO_GRAPHICS_NOTE = `This device has 3D graphics turned off, and the levels need them. If Lockdown Mode is on, you can turn it off for this game in ${LOCKDOWN_PATH}.`;
export const LEVEL_NEEDS_GRAPHICS = `Levels need 3D graphics, which are off on this device. If Lockdown Mode is on, you can turn it off for this game in ${LOCKDOWN_PATH}.`;
export const LEVEL_NOTICE_MS = 9000;
// Round 85: shown when a level's graphics were lost mid-play (the phone took
// the WebGL context away) and could not be started again.
export const GRAPHICS_STOPPED = 'The graphics stopped on this device. Tap Pause, then Back to star map, then Continue to open the level again.';

// Round 86: shown when the star map was running, lost its graphics and could
// not get them back. Nothing is switched off, so no Lockdown Mode advice.
export const MAP_STOPPED_NOTE = 'The 3D star map stopped on this device. Close the game and open it again to bring it back. Your progress is saved.';

// Which note the fallback home shows: the list note when WebGL works (the
// 3D chunk failed, or ?map=list was asked for), the graphics note when not.
// `stopped`: the map was running and lost its graphics (round 86).
export function fallbackNote(webgl = true, stopped = false) {
    if (stopped) return MAP_STOPPED_NOTE;
    return webgl ? FALLBACK_NOTE : NO_GRAPHICS_NOTE;
}

export function fallbackHomeMarkup({ webgl = true, stopped = false } = {}) {
    return `
        <div class="globe-home fallback-home" id="fallback-home">
            <div class="start-page">
                <div class="start-top">
                    <h1 class="start-title"><span>Galactic</span> <span>Outbreak</span></h1>
                    <p class="start-tagline">The galaxy's last hope.</p>
                </div>
                <p class="fallback-note">${fallbackNote(webgl, stopped)}</p>
                <button type="button" class="start-play" id="fallback-play">Play</button>
            </div>
        </div>`;
}

// Replaces whatever the failed 3D view left in `screen` with the fallback
// home. Play calls onPlay (main.js opens the level list).
export function mountFallbackHome(screen, { onPlay, webgl = true, stopped = false } = {}) {
    if (!screen) return null;
    screen.innerHTML = fallbackHomeMarkup({ webgl, stopped });
    const play = screen.querySelector('#fallback-play');
    play?.addEventListener('click', () => onPlay?.());
    return { fallback: true, refresh() {} };
}
