// Round 90: what to do when a planet is finished but the next one is still
// shut for want of stars.
//
// Each planet needs 1.5 stars per level before it. A player who wins every
// level with one star beats the last one and nothing opens: the results led
// back to the map without a word, and the map's button said "Play level 10
// again", which may not even be a level with stars left. This finds the gate
// and the best level to go back to. Pure: no DOM.
import { isLevelUnlocked, levelRecord, totalStars } from '../progress.js';

const MAX_STARS = 3;
const starsWord = (n) => (n === 1 ? 'star' : 'stars');

// null unless stars are the ONLY thing missing. Otherwise
// { name, need, have, missing, best } with best = { index, id, stars, left }:
// the finished level with the most stars left to win, the earliest first
// (earlier planets are gentler). skipId leaves out the level just played, so
// the results never send the player straight back into it.
export function starGate({ save, levels, regions, skipId = null }) {
    const at = levels.findIndex((l) => !isLevelUnlocked(save, levels, regions, l.id));
    if (at < 1 || !levelRecord(save, levels[at - 1].id).completed) return null;
    const region = regions.find((r) => r.id === levels[at].regionId);
    const need = region ? region.starRequirement : 0;
    const have = totalStars(save);
    let best = null;
    for (let index = 0; index < at; index++) {
        const { id } = levels[index];
        if (id === skipId) continue;
        const stars = levelRecord(save, id).stars || 0;
        const left = MAX_STARS - stars;
        if (left > 0 && (!best || left > best.left)) best = { index, id, stars, left };
    }
    return { name: region ? region.name : '', need, have, missing: need - have, best };
}

// "3 more stars open Mizuho"
export function gateShort(gate) {
    if (!gate) return '';
    return `${gate.missing} more ${starsWord(gate.missing)} ${gate.missing === 1 ? 'opens' : 'open'} ${gate.name}`;
}

// The map's one line when a planet stays shut.
export function gateNotice(gate) {
    if (!gate) return '';
    const go = gate.best ? ` Level ${gate.best.index + 1} still has ${gate.best.left} to win.` : '';
    return `${gateShort(gate)}.${go}`;
}

// The results screen, after a win: what the stars mean for the next planet.
// before: the save as it was when the level was won, to see a gate open.
export function resultsGate({ outcome, levelId, before, save, levels, regions }) {
    if (outcome !== 'contained' || !levels.some((l) => l.id === levelId)) return null;
    const gate = starGate({ save, levels, regions, skipId: levelId });
    if (gate) return { open: false, text: gateNotice(gate), best: gate.best };
    const was = before ? starGate({ save: before, levels, regions }) : null;
    if (was) return { open: true, text: `You have the stars for ${was.name}. It is open!`, best: null };
    return null;
}
