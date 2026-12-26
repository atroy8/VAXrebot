// Round 85: keep a level playable when the phone takes WebGL away.
//
// iOS can drop a web view's WebGL context while the app sits in the
// background, or when the GPU process restarts under memory pressure. The
// canvas then stays blank or frozen until a new context is made. three.js
// restores its own resources when the browser fires webglcontextrestored, but
// WKWebView does not always fire it. Without this guard the player came back
// to an empty web mid-level with no way to continue but to quit.
//
// guardContext watches one canvas. When its context is lost it waits for the
// browser to restore it; if nothing comes within `waitMs` while the page is
// visible, it calls onGiveUp so the view can rebuild itself on a new canvas.
// The timer only runs while the page is visible, because a hidden page is
// not drawn and the browser often restores the context on return.
//
// Everything that touches the browser is injectable so it can be tested
// without one.

export const RESTORE_WAIT_MS = 2500;

export function guardContext(canvas, {
    onLost = null,
    onRestored = null,
    onGiveUp = null,
    waitMs = RESTORE_WAIT_MS,
    doc = typeof document !== 'undefined' ? document : null,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
} = {}) {
    if (!canvas || typeof canvas.addEventListener !== 'function') return { lost: () => false, stop() {} };

    let lost = false;
    let timer = null;
    let stopped = false;

    const hidden = () => Boolean(doc && doc.hidden);

    const cancel = () => {
        if (timer !== null) clearTimer(timer);
        timer = null;
    };

    const arm = () => {
        cancel();
        if (!lost || stopped || hidden()) return;
        timer = setTimer(() => {
            timer = null;
            if (!lost || stopped) return;
            lost = false;
            onGiveUp?.();
        }, waitMs);
    };

    const onLostEvent = (e) => {
        // Without preventDefault the browser never tries to restore it.
        e?.preventDefault?.();
        if (stopped) return;
        lost = true;
        onLost?.();
        arm();
    };

    const onRestoredEvent = () => {
        if (stopped) return;
        const was = lost;
        lost = false;
        cancel();
        if (was) onRestored?.();
    };

    const onVisibility = () => {
        if (!lost || stopped) return;
        if (hidden()) cancel();
        else arm();
    };

    canvas.addEventListener('webglcontextlost', onLostEvent, false);
    canvas.addEventListener('webglcontextrestored', onRestoredEvent, false);
    doc?.addEventListener?.('visibilitychange', onVisibility);

    return {
        lost: () => lost,
        stop() {
            stopped = true;
            cancel();
            canvas.removeEventListener('webglcontextlost', onLostEvent, false);
            canvas.removeEventListener('webglcontextrestored', onRestoredEvent, false);
            doc?.removeEventListener?.('visibilitychange', onVisibility);
        },
    };
}

// Playtest switch: open the game with ?gl=lose at the end of the address and
// every level drops its WebGL context once, a few seconds after it opens, and
// never gets it back from the browser. The guard should then rebuild the web
// with everyone in place. Has no effect without the query.
export const SIMULATED_LOSS_DELAY_MS = 4000;

export function contextLossRequested(search = typeof location !== 'undefined' ? location.search : '', hash = typeof location !== 'undefined' ? location.hash : '') {
    return /[?&]gl=lose(&|$)/.test(search || '') || hash === '#gl-lose';
}

// Round 86: the same switch for the star map: ?gl=lose-map. The nightly
// previews are claude.ai links, which pass on a plain #name but no ?query, so
// both switches also work as #gl-lose and #gl-lose-map.
export function mapLossRequested(search = typeof location !== 'undefined' ? location.search : '', hash = typeof location !== 'undefined' ? location.hash : '') {
    return /[?&]gl=lose-map(&|$)/.test(search || '') || hash === '#gl-lose-map';
}

// Drops the context of `gl` through WEBGL_lose_context. Returns true when the
// extension was there to do it.
export function simulateContextLoss(gl) {
    const ext = gl?.getExtension?.('WEBGL_lose_context');
    if (!ext || typeof ext.loseContext !== 'function') return false;
    ext.loseContext();
    return true;
}
