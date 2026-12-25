// Round 87: a level in progress, as plain data. Pure: no DOM, no storage.
//
// iOS often closes a game that has been in the background for a while, and
// the web view then starts again from the title. Stars and gold were always
// saved, but the level being played was gone. packRun() turns the running
// level into JSON, and unpackRun() turns it back into the same deal, day,
// people and lines. Nothing in a level is random after the deal, so a level
// that is carried on ends exactly as it would have.
//
// A saved run is thrown away (unpackRun returns null) when it is damaged,
// was written by another version of this format, is already over, belongs to
// a level that no longer exists, or is a Daily from another date.
import { dailyLevel } from './daily.js';

export const RUN_SAVE_KEY = 'vaxrebot-run-v1';
export const RUN_SAVE_VERSION = 1;

const endId = (ref) => (ref && typeof ref === 'object' ? ref.id : ref);
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Has the player done anything yet? An untouched day 1 is not worth keeping.
export function runStarted(state) {
    if (!state) return false;
    if (state.day > 1) return true;
    if (state.stats && state.stats.powerUpsUsed > 0) return true;
    return Object.values(state.dailyUsage || {}).some((n) => n > 0);
}

export function packRun({ level, daily = null, deal, state, network, threat = null, castSeed = null, hintsUsed = 0 }) {
    return JSON.stringify({
        version: RUN_SAVE_VERSION,
        levelId: level.id,
        name: level.name,
        daily: daily ? daily.date : null,
        deal: { ...deal, links: deal.links.map((l) => ({ ...l, source: endId(l.source), target: endId(l.target) })) },
        state: { ...state, usedOnPeople: [...state.usedOnPeople] },
        nodes: network.nodes,
        // The view swaps link ends for the people themselves: back to ids.
        links: network.links.map((l) => ({ ...l, source: endId(l.source), target: endId(l.target) })),
        threat,
        castSeed,
        hintsUsed,
    });
}

function validRun(d) {
    if (!isObject(d) || d.version !== RUN_SAVE_VERSION || typeof d.levelId !== 'string') return false;
    if (!isObject(d.deal) || !Array.isArray(d.deal.nodes) || !Array.isArray(d.deal.links)) return false;
    if (!isObject(d.deal.scenario) || !isObject(d.deal.difficulty)) return false;
    const s = d.state;
    if (!isObject(s) || s.gameOver || !(s.day >= 1) || !isObject(s.stats) || !isObject(s.dailyUsage) || !Array.isArray(s.usedOnPeople)) return false;
    if (!Array.isArray(d.nodes) || !d.nodes.length || !Array.isArray(d.links)) return false;
    const ids = new Set(d.nodes.map((n) => n && n.id));
    return d.links.every((l) => l && ids.has(l.source) && ids.has(l.target));
}

// raw: the stored text. today: the player's local date. findLevel: id to level.
export function unpackRun(raw, { today, findLevel }) {
    let d;
    try {
        d = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!validRun(d)) return null;
    if (d.daily && d.daily !== today) return null;
    const level = d.daily ? dailyLevel(d.daily) : findLevel(d.levelId);
    if (!level || level.id !== d.levelId) return null;
    return {
        level,
        dailyDate: d.daily || null,
        deal: d.deal,
        // Always wakes up unpaused: the player just asked to go on.
        state: { ...d.state, paused: false, usedOnPeople: new Set(d.state.usedOnPeople) },
        network: { nodes: d.nodes, links: d.links },
        threat: d.threat || null,
        castSeed: Number.isFinite(d.castSeed) ? d.castSeed : null,
        hintsUsed: d.hintsUsed > 0 ? d.hintsUsed : 0,
    };
}
