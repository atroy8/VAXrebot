// Round 69: after a loss, Dr. Diallo says what to try next.
//
// Since round 57 the results lead with the par line ("Best possible was 4
// cases. You had 6."), which says how far off the run was but not what to
// change. The lesson's own tip (TRY_NEXT) could no longer reach the screen,
// and the mentor's loss quips were generic, sometimes wrong ("move on day
// one" to a player who spent every move on day one). Now, on a loss, her one
// line is a short reaction plus one concrete tip, picked from what the player
// actually did:
//   1. actions left unused at the end of days (UNUSED_ACTIONS_NUDGE or more)
//   2. a tool in this level's kit, open on a day the player had a turn
//      (stats.lastTurnDay, round 71), that was never used (Sever first, then Quarantine, then Vaccinate)
//   3. otherwise the level's lesson (TRY_NEXT), so the tip teaches the idea
//      the level is built around.
// Every tip is true to the sim: a cut line, a vaccinated neighbour and a
// sick person in a ward all stop that line spreading at once. Pure text.
import { UNUSED_ACTIONS_NUDGE } from '../config/lessons.js';
import { toolsOf, toolOpenDays } from '../config/toolkits.js';
import { toolUseTotals } from '../sim/run-stats.js';
import { TRY_NEXT, HEADLINES } from './results-headline.js';

// A short reaction for each kind of loss (mentorOutcome kinds). No advice
// here: the tip after it carries that.
export const LOSS_REACTIONS = Object.freeze({
    lostEarly: ['It got away fast.', 'That one ran quick.', 'Not this time.', 'Happens to all of us.'],
    lostLate: ['A long fight.', 'You held it a good while.', 'It slipped late.', 'So nearly done.'],
    lostByOne: ['One case over.', 'By a single case.', 'Lost by a hair.', 'One case. One.'],
    timeout: ['Out of days.', 'The clock won that one.', 'Time ran out on us.'],
});

// A kit tool the player never touched, in the order it matters most.
export const UNUSED_TOOL_TIPS = Object.freeze({
    severLink: 'You never cut a line. Each red line you cut is a case that never starts.',
    quarantine: 'You never used Quarantine. A sick person in a ward closes all their red lines at once.',
    vaccinate: 'Your doses went unused. A vaccinated neighbour cannot catch it, so that red line goes quiet.',
});
const TOOL_ORDER = ['severLink', 'quarantine', 'vaccinate'];

const unusedOf = (totals, tool) => (tool === 'severLink' ? totals.severLink : totals[tool]) === 0;

// The tip alone. level: a campaign or Daily level (or null). stats: the run's
// stats, with daysUsed and unusedActions when known.
export function lossTip(level, stats = {}) {
    const unused = stats.unusedActions || 0;
    if (unused >= UNUSED_ACTIONS_NUDGE) return `${unused} actions went unused. Spend every one: each is a case that never starts.`;
    if (level) {
        const totals = toolUseTotals(stats);
        const kit = toolsOf(level);
        const open = toolOpenDays({ tools: kit, toolDays: level.toolkit?.toolDays }, level.variant?.toolDays);
        // Round 71: lastTurnDay is the last day the player could act (the
        // game stamps it). daysUsed is the day counter when the level ended,
        // one past that on a loss at nightfall, so a tool opening that
        // morning was blamed though it was never in the player's hands.
        const lastDay = stats.lastTurnDay || stats.daysUsed || 1;
        for (const tool of TOOL_ORDER) {
            if (kit.includes(tool) && (open[tool] ?? 1) <= lastDay && unusedOf(totals, tool)) return UNUSED_TOOL_TIPS[tool];
        }
    }
    return TRY_NEXT[level?.lessonId] || HEADLINES.loss;
}

function hash(text) {
    let h = 0;
    for (const ch of String(text ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return h;
}

// The mentor's whole line after a loss, or null when this outcome keeps its
// own line (wins, the Envoy, burnout). kind is mentorOutcome's verdict.
export function mentorLossLine(level, kind, stats = {}) {
    const pool = LOSS_REACTIONS[kind];
    if (!pool) return null;
    const n = hash(level?.id) + (stats.totalInfected || 0) + (stats.daysUsed || 0);
    return `${pool[n % pool.length]} ${lossTip(level, stats)}`;
}
