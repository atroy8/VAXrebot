import { canShowStarMap, mountFallbackHome, webglAvailable } from './globe-fallback.js';
import { createRebuildBudget } from './globe-resume.js';

// Screen manager: toggles the .active screen. Theme-music start/stop lives in
// game.js (it owns the current screen), not here.

export function showScreen(screenName) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    document.getElementById(`${screenName}-screen`).classList.add('active');
    resetShellScroll(document.querySelector('.app-container'));
}

// Round 24 playtest fix: the app shell clips its screens (overflow hidden),
// but a hidden overflow can still be scrolled by focus or scrollIntoView.
// Tapping Begin Containment left the shell scrolled 10 px left and 21 px up,
// so the game header was cut off on phones for the whole level.
export function resetShellScroll(el) {
    if (!el) return;
    if (el.scrollLeft) el.scrollLeft = 0;
    if (el.scrollTop) el.scrollTop = 0;
}

// Welcome-flow section: the 3D globe is the home/start screen, replacing the
// looping video intro (intro.mp4 stays in the repo, unwired). The globe
// rebuilds #welcome-screen in place, so game.js's setupIntro finds no video
// element and its first-tap ambient music listener keeps working. Tapping an
// unlocked level node calls onPlayLevel, which main.js wires to
// game.selectLevel, so levels start through the existing briefing flow.
let globeMounted = false;
let globeApi = null;
// Round 82: when WebGL is missing or the 3D view fails to start, the home
// screen falls back to a title with Play that opens the level list
// (src/ui/globe-fallback.js), so the game is never stuck on "Loading".
// Round 86: a map that lost its WebGL context for good is replaced by a new
// one in the same place. onRemount runs after that, because the home screen's
// contents were replaced (main.js puts the Daily button back).
export function mountGlobeHome({ onPlayLevel, onShowLevelList, onRemount, webgl = canShowStarMap, hasWebGL = () => webglAvailable(), loadGlobe = () => import('./globe-view.js') } = {}) {
    const screen = typeof document !== 'undefined' ? document.getElementById('welcome-screen') : null;
    if (!screen || globeMounted) return Promise.resolve();
    globeMounted = true;
    const budget = createRebuildBudget();
    const fallback = (err, { stopped = false } = {}) => {
        if (err) console.warn('3D star map unavailable, showing the level list instead.', err);
        globeApi = mountFallbackHome(screen, { onPlay: onShowLevelList, webgl: hasWebGL(), stopped });
        return globeApi;
    };
    if (!webgl()) return Promise.resolve(fallback());
    // Lazy import: keeps three.js out of the initial bundle path.
    return Promise.resolve()
        .then(loadGlobe)
        .then((m) => {
            const mount = (resume = null) => {
                globeApi = m.initGlobeView(screen, { onPlayLevel, resume, onContextGone: rebuild });
                return globeApi;
            };
            const rebuild = (snapshot) => {
                try {
                    globeApi?.dispose?.();
                    if (!budget.allow()) throw new Error('The star map keeps losing its graphics.');
                    mount(snapshot);
                } catch (err) {
                    fallback(err, { stopped: true });
                }
                onRemount?.();
            };
            return mount();
        })
        .catch((err) => fallback(err));
}

export function globeHomeIsFallback() {
    return Boolean(globeApi?.fallback);
}

// Re-read the save so stars, the road and prize boxes show new progress.
export function refreshGlobeHome() {
    globeApi?.refresh?.();
}
