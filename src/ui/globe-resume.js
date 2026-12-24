// Round 86: where the player was on the star map, so a map that lost its
// graphics can be built again in the same place. Pure (no DOM, no three.js).

// More losses than this inside the window means the phone cannot keep a map
// up, so the level list takes over instead of rebuilding for ever.
export const MAX_REBUILDS = 3;
export const REBUILD_WINDOW_MS = 60000;

const xyz = (v) => ({ x: v.x, y: v.y, z: v.z });

// Plain data only: nothing in it may keep the old map alive. A planet still
// turning toward a level is saved where it was heading. The camera is saved
// only when it is resting in the planet view, where the player can turn it;
// everywhere else the new map works out the spot from the mode.
export function mapSnapshot({ state, orbitT, planets, camera, look, flying }) {
    return {
        mode: state.mode,
        system: state.system,
        planet: state.planet,
        nextIndex: state.nextIndex,
        orbitT,
        spins: planets.map((p) => (p.spin.dur > 0 ? { x: p.spin.to.x, y: p.spin.to.y } : { x: p.world.rotation.x, y: p.world.rotation.y })),
        camera: state.mode === 'planet' && !flying ? { position: xyz(camera.position), look: xyz(look) } : null,
    };
}

// Keeps count of rebuilds. allow(now) is false once there were MAX_REBUILDS
// within the last REBUILD_WINDOW_MS.
export function createRebuildBudget({ max = MAX_REBUILDS, windowMs = REBUILD_WINDOW_MS } = {}) {
    let times = [];
    return {
        allow(now = Date.now()) {
            times = times.filter((t) => now - t < windowMs);
            if (times.length >= max) return false;
            times.push(now);
            return true;
        },
    };
}
