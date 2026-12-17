// Pure view models for the phone game screen (roadmap item 7). No DOM here,
// so everything is unit tested in tests/game-screen.test.js.
import { toolDailyLimit, toolAvailableDay } from '../sim/engine.js';
import { POWER_UP_FIRST_DAY } from '../config/power-up-rules.js';

// Strip a leading emoji (and any joiners or variation selectors) from a
// tool name: "💉 Vaccinate" -> "Vaccinate". The config keeps the emoji for
// older copy; the game screen draws its own icons instead.
export function plainName(name) {
    return String(name)
        .replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}‍️\s]+/u, '')
        .trim();
}

// Short instruction shown over the network while a tool is selected.
// One line, plain words, teaches the idea behind the tool.
// Round 33: each hint fits one line on a 360 px phone (HINT_MAX_CHARS), so
// the strip the web keeps clear at the bottom (fitCamera's bottomReserve)
// is always tall enough and the hint never sits on a person.
export const HINT_MAX_CHARS = 32;
const HINTS = {
    vaccinate: 'Vaccinate busy, healthy people.',
    quarantine: 'Isolate the sick to stop spread.',
    severLink: 'Red links spread it. Tap to cut.',
    // Later planets (src/sim/mechanics.js).
    test: 'Test contacts of the sick.',
    mask: 'Mask busy people near the sick.',
};

export function toolHint(toolId, tools = {}) {
    if (HINTS[toolId]) return HINTS[toolId];
    const tool = tools[toolId];
    return tool ? plainName(tool.name) : '';
}

// Playtest fix (round 27): on level 1 no tool starts selected, so a new
// player's first taps on a red line or a sick face did nothing at all. A tap
// with no tool chosen now picks the tool that fits what was tapped, if it is
// ready today. chips = toolChips(...). kind: 'link' | 'node'.
// Returns a tool id, or null when nothing ready fits.
export function autoToolForTap(kind, nodeState, chips = []) {
    const ready = (id) => chips.some((c) => c.id === id && !c.powerUp && c.state === 'ready');
    if (kind === 'link') return ready('severLink') ? 'severLink' : null;
    if (kind !== 'node') return null;
    if (nodeState === 'healthy') {
        if (ready('vaccinate')) return 'vaccinate';
        // Later planets: finding out comes before locking a healthy person away.
        if (ready('test')) return 'test';
        if (ready('mask')) return 'mask';
        if (ready('quarantine')) return 'quarantine';
        return null;
    }
    if (nodeState === 'infected' || nodeState === 'exposed') return ready('quarantine') ? 'quarantine' : ready('mask') ? 'mask' : null;
    return null;
}

// How the web should read a tap while no tool is chosen: when Sever is the
// only classic tool ready (day 1 of level 1), every tap goes to the nearest
// line, as if Sever were picked. Otherwise null: people first, then lines.
export function idleTapMode(chips = []) {
    const ready = (id) => chips.some((c) => c.id === id && !c.powerUp && c.state === 'ready');
    // Later planets: Test and Mask are person tools too.
    return ready('severLink') && !ready('vaccinate') && !ready('quarantine') && !ready('test') && !ready('mask') ? 'link' : null;
}

// What to say when a tap with no tool chosen has nothing ready that fits.
// Points at the tool that would work, so the tap still teaches something.
export function noToolTapHint(kind, chips = [], ctx = {}) {
    const ready = (id) => chips.some((c) => c.id === id && !c.powerUp && c.state === 'ready');
    const spent = (id) => chips.some((c) => c.id === id && !c.powerUp && c.state === 'spent');
    if (kind === 'node' && ready('severLink')) return 'Sever cuts lines, not people. Tap a red line.';
    if (kind === 'link' && spent('severLink')) return spentToolLine('severLink', chips, ctx);
    if (kind === 'link' && (ready('vaccinate') || ready('quarantine'))) return 'Tap a person to use your tool.';
    // Round 38: a sick person tapped while only Vaccinate is ready used to
    // get 'Pick a tool from the tray first.', though the tray had nothing
    // that helps them. Say why, and when isolation opens.
    if (kind === 'node' && (ctx.nodeState === 'infected' || ctx.nodeState === 'exposed')) {
        const q = chips.find((c) => c.id === 'quarantine' && !c.powerUp);
        const when = q && q.state === 'locked' && q.firstDay ? ` Isolation opens on day ${q.firstDay}.` : q && q.state === 'spent' ? ' Isolation is used up for today.' : '';
        if (ready('vaccinate')) return `Vaccines protect healthy people, not the sick.${when}`;
        if (when) return when.trim();
    }
    return 'Pick a tool from the tray first.';
}

// Round 31 playtest fix: once the chosen tool hit its daily limit it stayed
// chosen, so every further tap on a red line drew the same red error toast
// (Daily limit for Sever Link reached) while Vaccinate sat ready in the tray.
// The game now lets go of a tool the moment it is used up and says what is
// still ready. Returns that line, or null when nothing else is ready today
// (the Next day countdown says the rest).
const NEXT_STEP = {
    vaccinate: 'Tap a healthy person to vaccinate them.',
    quarantine: 'Tap a sick person to isolate them.',
    severLink: 'Tap a red line to cut it.',
    test: 'Tap a contact of a sick person to test them.',
    mask: 'Tap a person to give them a mask.',
};

// Round 38: when someone sick is still free to spread and Quarantine is
// ready, isolating them comes first: it stops spread at the source, while a
// vaccine protects one contact. ctx.sickFree = sick people not yet isolated.
function nextToolLine(chips, usedUpId, ctx = {}) {
    const ready = (id) => id !== usedUpId && chips.some((c) => c.id === id && !c.powerUp && c.state === 'ready');
    if (ctx.sickFree > 0 && ready('quarantine')) return NEXT_STEP.quarantine;
    // Round 39: once the spread is over there are no red lines to cut and
    // nobody left who needs a vaccine, so only isolation is worth a tap.
    if (ctx.spreadOver) return null;
    for (const c of chips) {
        if (c.powerUp || c.id === usedUpId || c.state !== 'ready') continue;
        if (NEXT_STEP[c.id]) return NEXT_STEP[c.id];
    }
    return null;
}

export function usedUpNudge(toolId, chips = [], ctx = {}) {
    const chip = chips.find((c) => c.id === toolId && !c.powerUp);
    if (!chip || chip.state !== 'spent') return null;
    if (!nextToolLine(chips, toolId, ctx)) return null;
    return spentToolLine(toolId, chips, ctx);
}

// Round 38 playtest fix: tapping a used-up tool in the tray showed the
// engine's 'Daily limit for Sever Link reached.' while a line tap showed
// 'Sever is used up for today. ...', so one moment drew two toasts saying
// the same thing in different words. Every used-up message now comes from
// here, word for word, so a repeat tap refreshes the one toast instead of
// stacking a second. With nothing else ready it says when the tool is back.
export function spentToolLine(toolId, chips = [], ctx = {}) {
    const chip = chips.find((c) => c.id === toolId && !c.powerUp);
    const label = (chip && chip.label) || plainName(toolId);
    const next = nextToolLine(chips, toolId, ctx);
    return `${label} is used up for today. ${next || 'It is back tomorrow.'}`;
}

// Round 71 playtest fix: a used-up toast names the next tool to use
// ("Vaccinate is used up for today. Tap a red line to cut it."). If that
// tool then runs out too, the toast kept giving advice the player could no
// longer follow. A shown nudge ({ toolId, text }) stays only while the line
// it would say now is still word for word the same.
export function nudgeStillTrue(nudge, chips = [], ctx = {}) {
    if (!nudge || !nudge.toolId || !nudge.text) return false;
    const chip = chips.find((c) => c.id === nudge.toolId && !c.powerUp);
    if (!chip || chip.state !== 'spent') return false;
    return spentToolLine(nudge.toolId, chips, ctx) === nudge.text;
}

// One chip per tool for the bottom tray.
// state: 'ready' | 'locked' (not yet available) | 'spent' (daily limit hit)
//        | 'off' (none on this world: a puzzle level with a limit of 0)
//        | 'empty' (power-up with no charges: tapping opens the shop)
//
// Item 16: when the level has a toolkit (difficulty.toolkit), classic tools
// outside it get no chip at all, so the tray only shows what this level
// offers. Power-ups always show.
export function toolChips(tools, difficulty, day, dailyUsage, charges = {}) {
    const kit = difficulty && Array.isArray(difficulty.toolkit) ? difficulty.toolkit : null;
    const entries = Object.entries(tools).filter(([id, tool]) => tool.consumable || !kit || kit.includes(id));
    const chips = entries.map(([id, tool]) => {
        const label = plainName(tool.name);
        if (tool.consumable) {
            const left = charges[tool.chargeId || id] || 0;
            // Round 55: power-ups open on day 3 (POWER_UP_FIRST_DAY in src/economy.js).
            if (left > 0 && day < POWER_UP_FIRST_DAY) return { id, label, usage: `Day ${POWER_UP_FIRST_DAY}`, state: 'locked', powerUp: true, color: tool.color || null, firstDay: POWER_UP_FIRST_DAY };
            return { id, label, usage: `x${left}`, state: left > 0 ? 'ready' : 'empty', powerUp: true, color: tool.color || null };
        }
        const limit = toolDailyLimit(tool, difficulty, id);
        const used = dailyUsage[id] || 0;
        if (limit <= 0) {
            return { id, label, usage: 'None here', state: 'off', powerUp: false, color: null };
        }
        const firstDay = toolAvailableDay(tool, difficulty, id);
        if (day < firstDay) {
            return { id, label, usage: `Day ${firstDay}`, state: 'locked', powerUp: false, color: null, firstDay };
        }
        return {
            id,
            label,
            usage: `${Math.max(0, limit - used)} left`,
            state: used >= limit ? 'spent' : 'ready',
            powerUp: false,
            color: null,
            firstDay,
        };
    });
    return orderChips(chips);
}

// Round 50 playtest fix: every level opened with three empty power-ups
// (Eureka! x0, Stay Home Pay x0, Vax Blitz x0) in the tray. On a 390 px phone
// they pushed the Shop chip off screen, so the tray scrolled sideways on
// every level, and a player with funds to spend could not see where to spend
// them. The tray now shows the level's tools, the power-ups the player
// actually holds, and the Shop chip, which is where empty ones are bought.
// toolChips() keeps every chip, so tool logic is unchanged.
export function trayChips(chips) {
    return chips.filter((c) => !(c.powerUp && c.state === 'empty'));
}

// The Shop chip glows when the player can afford at least one power-up.
export function shopCanBuy(funding, costs) {
    const prices = (costs || []).filter((c) => Number.isFinite(c));
    return funding != null && prices.length > 0 && funding >= Math.min(...prices);
}

// Round 28 playtest fix: level 1 opened with two locked chips (Vaccinate
// day 2, Quarantine day 3) ahead of Sever, the only tool ready on day 1, so
// the first thing a new player saw in the tray was greyed out. Classic tools
// now run in the order they open, the same order as the briefing chips
// (stable for ties), tools with none on this world go last among them, and
// power-ups keep their fixed order after the tools. The order depends only
// on the level, never on the day, so chips do not jump under a finger.
function orderChips(chips) {
    const rank = (c) => (c.state === 'off' ? Infinity : c.firstDay ?? 1);
    const classic = chips
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => !c.powerUp)
        .sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i)
        .map(({ c }) => c);
    return [...classic, ...chips.filter((c) => c.powerUp)];
}

// The day banner replaces the old text log: one line after each day.
// Returns { text, tone } where tone is 'bad' | 'good' | 'calm'.
export function dayBanner({ day, newCases = 0, recovered = 0, died = 0 }) {
    const parts = [];
    if (newCases > 0) parts.push(`${newCases} new ${newCases === 1 ? 'case' : 'cases'}`);
    if (recovered > 0) parts.push(`${recovered} recovered`);
    if (died > 0) parts.push(`${died} lost`);
    if (parts.length === 0) parts.push('no new cases');
    const tone = newCases > 0 || died > 0 ? (newCases > recovered ? 'bad' : 'calm') : 'good';
    // Round 48: the banner shows at the start of the next day, beside a
    // header that already says that day. "Day 1: 1 new case" under "Day 2"
    // read as a mistake, so it now names the night that just passed.
    return { text: `Overnight: ${parts.join(', ')}`, tone };
}

// Camera fit for the flat network: the smallest distance that shows every
// point (plus padding) at the given vertical field of view and aspect.
// points: [{x, y}], returns { cx, cy, distance }.
// topReserve (round 25 playtest fix): the fraction of the view's height kept
// clear at the top for the Key and 2D/3D buttons, so no person sits under
// them (a tap there opened the key instead of hitting the person).
// bottomReserve (round 33 playtest fix): the same at the bottom, where the
// tool hint shows. On level 1 the hint used to cover the lowest person and
// their links for 4.5 s right after a tool was picked.
export function fitCamera(points, { fovDeg = 48, aspect = 1, pad = 1.4, topReserve = 0, bottomReserve = 0 } = {}) {
    if (!points.length) return { cx: 0, cy: 0, distance: 10 };
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
    }
    const halfW = (maxX - minX) / 2 + pad;
    const halfH = (maxY - minY) / 2 + pad;
    const t = Math.tan((fovDeg * Math.PI) / 360);
    const f = Math.min(0.3, Math.max(0, topReserve));
    // Up to 0.4 at the bottom so the open Key (round 70) can push the web up.
    const b = Math.min(0.4, Math.max(0, bottomReserve), 0.8 - f);
    const distance = Math.max(halfH / (t * (1 - f - b)), halfW / (t * Math.max(0.2, aspect)));
    // Screen up is world +y: aim higher to clear the top strip, lower to
    // clear the bottom one.
    return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 + (f - b) * distance * t, distance };
}

// Bottom strip the flat web keeps clear, as a share of the view's height
// (round 70 playtest fix). The tool hint needs hintPx (capped at 15% of the
// view, as since round 33). When the Key is open it covers about 110 px at
// the bottom of a phone web and used to hide the lowest people and their red
// lines, so the open Key's height plus 8 px of air is kept clear too, up to
// 40% of the view.
export function webBottomReserve({ viewPx = 0, hintPx = 48, legendPx = 0 } = {}) {
    if (!(viewPx > 0)) return 0;
    const hint = Math.min(0.15, Math.max(0, hintPx) / viewPx);
    if (!(legendPx > 0)) return hint;
    return Math.min(0.4, Math.max(hint, (legendPx + 8) / viewPx));
}

// Results copy for a loss: say which rule ended the run.
export function lossReason({ totalInfected = 0, caseCap = Infinity } = {}) {
    if (Number.isFinite(caseCap) && totalInfected >= caseCap) {
        return `Cases reached the cap of ${caseCap}. The outbreak got ahead of the response. Act earlier and cut the busiest links first.`;
    }
    return 'Deaths overwhelmed the response before the outbreak could be contained. Try isolating the sick sooner.';
}

// ---- R you can read (round 16) ---------------------------------------------
// The R stat in the HUD opens a short card that says what the number means
// right now. On a phone there is no hover, so the old title tooltip never
// showed. Pure text here, tested in tests/r-explainer.test.js.

// Highest number in a briefing range such as "1.5 - 2.0" (null if none).
export function r0High(r0) {
    const nums = String(r0 ?? '').match(/\d+(?:\.\d+)?/g);
    if (!nums) return null;
    return Math.max(...nums.map(Number));
}

export function formatR(r) {
    if (r == null || !Number.isFinite(r)) return '–';
    return r >= 5 ? '5+' : r.toFixed(1);
}

// 'up' above 1 (growing), 'down' at or below 1 (shrinking), null before day 2.
export function rTone(r) {
    if (r == null || !Number.isFinite(r)) return null;
    return r > 1 ? 'up' : 'down';
}

// { value, headline, lines[] } for the R card.
export function rExplainer({ r = null, r0 = '', realR0Note = '' } = {}) {
    const value = formatR(r);
    const lines = [];
    let headline;
    if (r == null || !Number.isFinite(r)) {
        headline = 'R shows after the first day';
        lines.push('R counts how many people each sick person infects. Here that is their healthy contacts: every red line is a new case tonight.');
    } else if (r > 1) {
        const about = r >= 5 ? '5 or more' : r < 1.5 ? 'more than 1' : `about ${Math.round(r)}`;
        headline = 'Growing: R is above 1';
        lines.push(`Each sick person will reach ${about} others tonight through red links, so cases multiply.`);
        lines.push('Cut red links and isolate the sick to push R under 1. It drops the moment you act.');
    } else if (r === 0) {
        headline = 'Stopped for now: R is 0';
        lines.push('No sick person can reach a healthy one right now. Keep it that way.');
    } else {
        headline = 'Shrinking: R is below 1';
        lines.push('Each sick person now reaches fewer than one other on average, so the outbreak fades out.');
    }
    const high = r0High(r0);
    if (high != null) {
        let line = `On this web R₀ is ${String(r0).trim()}: the contacts a person has, which is how many they infect when nobody is protected.`;
        if (r != null && Number.isFinite(r) && r > high + 0.5) {
            // Round 52: R₀ here is now this web's own number, so R only runs
            // well above it when the sick happen to be the busiest people.
            line += ' The sick here have more contacts than most, so R runs above that.';
        }
        lines.push(line);
    }
    // Round 49: the real disease's R0, so the game number is not mistaken for it.
    if (realR0Note) lines.push(realR0Note);
    return { value, headline, lines };
}

// True on the day R first drops from above 1 to 1 or below: a moment worth
// celebrating, because that is when an outbreak starts to die out.
export function rFellBelowOne(prevR, nextR) {
    return prevR != null && nextR != null && Number.isFinite(prevR) && Number.isFinite(nextR) && prevR > 1 && nextR <= 1;
}

// Round 35: which way R just moved, for the HUD nudge: 'down', 'up', or
// null when it held (changes under 0.05 do not count, nor do moves within 5+).
export function rTick(prevR, nextR) {
    if (prevR == null || nextR == null || !Number.isFinite(prevR) || !Number.isFinite(nextR)) return null;
    if (formatR(prevR) === formatR(nextR)) return null;
    if (nextR < prevR - 0.05) return 'down';
    if (nextR > prevR + 0.05) return 'up';
    return null;
}

export const R_BELOW_ONE_TEXT = 'R fell below 1! Each case now leads to less than one more, so the outbreak is shrinking.';

// Where R sits on a 0 to 3 scale with 1 marked, as a 0..1 position (string
// for a CSS custom property).
export function rScalePos(r) {
    if (r == null || !Number.isFinite(r)) return '0';
    return Math.max(0, Math.min(1, r / 3)).toFixed(3);
}

// Round 18: when the phone leaves the game mid-level (a call, the home
// button, the app switcher), pause it so the player comes back to the
// Paused card instead of a day that ticked on without them. Not during the
// Spread stopped! fast-forward (no decisions left) or once the level is over.
export function shouldAutoPause({ hidden, screen, gameState, wrapUp = null } = {}) {
    return Boolean(hidden && screen === 'game' && gameState && !gameState.gameOver && !gameState.paused && !wrapUp);
}

// Round 36: names longer than this many letters get the smaller title size,
// so they fit on two lines in the header at 360 to 390 px.
export const TITLE_LONG_AT = 18;
export function titleClass(name) {
    return String(name || '').length > TITLE_LONG_AT ? 'is-long' : '';
}

// Round 39: the spread is over but some sick people can still be isolated,
// where a frail person always recovers (round 57). care is careStillHelps() from the engine:
// { day, sick }. One short line, no dashes.
export function careNudgeLine(care, today) {
    if (!care) return '';
    const who = care.sick === 1 ? '1 frail person still needs' : `${care.sick} frail people still need`;
    if (care.day > today) {
        return `Spread stopped! Quarantine opens on day ${care.day}. Isolate the frail then: in a ward they recover.`;
    }
    return `Spread stopped! ${who} care. Quarantine them: in a ward they recover.`;
}

// Round 48: the line for the morning Quarantine opens, after the waiting
// line told the player to hold on until then.
export function careOpenLine(care) {
    if (!care) return '';
    const who = care.sick === 1 ? '1 frail person still needs care: tap them' : `${care.sick} frail people still need care: tap them`;
    return `Quarantine is open! ${who} to isolate them.`;
}

// Round 48: which care nudge to show now, if any. The round 39 nudge showed
// once per level, so a player told "Quarantine opens on day 3" on day 2 got
// no word when day 3 came, and if they tapped Next day quickly the old line
// was still up on day 3, saying Quarantine was not open yet. Now the waiting
// line shows once while Quarantine is closed, and the open line once on the
// day it opens. seen records what was shown: { waiting, open }.
// Returns { kind: 'waiting' | 'open', text } or null.
export function careNudgeStep(care, today, seen = {}) {
    if (!care) return null;
    if (care.day > today) return seen.waiting || seen.open ? null : { kind: 'waiting', text: careNudgeLine(care, today) };
    if (seen.open) return null;
    return { kind: 'open', text: seen.waiting ? careOpenLine(care) : careNudgeLine(care, today) };
}

// Round 74 playtest fix: while Spread stopped fast-forwards the last days,
// the HUD showed a fresh day's moves ("Actions 7") under a card that says
// no tap can change anything. It shows a dash instead.
export function hudActions(actionsLeft, wrapUp = false) {
    return wrapUp ? '\u2013' : actionsLeft;
}
