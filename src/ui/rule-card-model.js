// Round 72: the first time a player meets a new rule, it is explained in
// play, not only behind the briefing's More.
//
// Playtest (Yukimi's first level at 390x844): the one screen briefing shows
// "New: travellers" as a bare title, and its explanation sits behind the
// Lesson pill, which most players never open. In play, people grow arrow
// marks and purple dotted lines with no word about what they mean. The same
// holds for every puzzle twist (super-spreader, Envoy, no vaccines, no
// wards) and every later planet idea (hidden carriers, masks, hold the line,
// keep it open). Now the first level with a new idea opens with a small
// card over the web: the idea's title, its one paragraph, and Got it. Each
// idea is shown once per device (RULES_SEEN_KEY in localStorage), so replays
// and later levels with the same idea start straight away.
//
// Pure: no DOM. The card on screen is src/ui/rule-card.js.
import { variantCallout } from '../sim/variants.js';

export const RULES_SEEN_KEY = 'galactic-outbreak.rules-seen.v1';

// The new ideas a level carries, puzzle twist first (it is the level's
// headline), then the planet's idea. Each is { key, title, text }.
export function levelIdeas(level) {
    if (!level) return [];
    const ideas = [];
    const own = level.variant ? variantCallout(level.variant) : null;
    if (own) ideas.push({ key: `variant:${level.variant.type}`, title: own.title, text: own.text });
    const extra = level.mechanics && level.mechanics.callout;
    if (extra) ideas.push({ key: `mechanic:${level.mechanics.id}`, title: extra.title, text: extra.text });
    return ideas;
}

// The idea to explain on this play, or null when every idea it carries has
// been seen (or it has none). seen: an array or Set of keys.
export function ruleCardFor(level, seen = []) {
    const known = seen instanceof Set ? seen : new Set(seen || []);
    return levelIdeas(level).find((idea) => !known.has(idea.key)) || null;
}

// Ideas the player already met before this card existed: any idea carried
// by a level they have completed counts as known, so an update never
// re-explains masks to someone who has played Kumoji. save: the game save
// (src/save.js), levels: the campaign's LEVELS.
export function metIdeas(save, levels = []) {
    const done = (save && save.levels) || {};
    const keys = [];
    for (const level of levels) {
        if (!done[level.id] || !done[level.id].completed) continue;
        for (const idea of levelIdeas(level)) if (!keys.includes(idea.key)) keys.push(idea.key);
    }
    return keys;
}

// The keys seen so far. A broken or missing store reads as none seen.
export function readRulesSeen(storage) {
    try {
        const raw = storage && storage.getItem(RULES_SEEN_KEY);
        const list = raw ? JSON.parse(raw) : [];
        return Array.isArray(list) ? list.filter((k) => typeof k === 'string') : [];
    } catch {
        return [];
    }
}

// Records one key as seen. Returns the new list. Never throws.
export function markRuleSeen(storage, key) {
    const list = readRulesSeen(storage);
    if (key && !list.includes(key)) list.push(key);
    try {
        if (storage) storage.setItem(RULES_SEEN_KEY, JSON.stringify(list));
    } catch {
        /* private mode: the card may show again, which is harmless */
    }
    return list;
}

// When the card leaves on its own: the day moved on, the level ended, or the
// player left the game screen. facts: { day, startDay, gameOver, screen }.
export function ruleCardExpired(facts) {
    if (!facts) return true;
    return !!facts.gameOver || facts.screen !== 'game' || facts.day !== facts.startDay;
}
