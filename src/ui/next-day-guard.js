// Round 61: a second tap to end a day while red lines are still open.
//
// Since round 57 spread is certain: every red line on the web is a person
// who catches it tonight. Ending the day with red lines open and moves still
// in hand is almost always a slip (a thumb that meant the tray, a player who
// did not notice the Vaccinate chip opened), and on the first levels it loses
// the level on the spot. So the first tap on Next day in that state does not
// end the day: the button turns red, says how many lines are open, and a
// second tap within a few seconds ends it. Anything the player does in
// between (a cut, a vaccination) starts the check again.
//
// It never asks when it would only be in the way: no red lines, no moves
// left, the auto-advance countdown running, the wrap-up after spread is over,
// or the game moving the day itself (Show best play, care skip).
//
// Round 62: nor when the level's "Win in N moves" bonus goal is at its limit
// (goalAtLimit). Then any move breaks the goal, so leaving lines open is a
// choice, not a slip, and the live goal strip already shows "≤N moves: N".

export const NEXT_DAY_CONFIRM_MS = 3000;

// What a tap on Next day should do. Pure.
//   riskLines  red lines on the web right now
//   actionsLeft daily moves still in hand
//   armed      { at, sig } from the first tap, or null
//   sig        a fingerprint of today's moves (day and usage)
//   goalAtLimit the moves bonus goal is at its limit (round 62)
// Returns { action: 'advance' } or { action: 'arm', label, sub }.
export function nextDayTap({ riskLines = 0, actionsLeft = 0, countdown = false, wrapUp = false, goalAtLimit = false, armed = null, sig = '', now = 0 } = {}) {
    if (countdown || wrapUp || goalAtLimit || riskLines <= 0 || actionsLeft <= 0) return { action: 'advance' };
    if (armed && armed.sig === sig && now - armed.at <= NEXT_DAY_CONFIRM_MS) return { action: 'advance' };
    return { action: 'arm', ...nextDayConfirmText(riskLines, actionsLeft) };
}

// The words on the armed button: a short main line and a smaller line that
// says what will happen. Kept short so it fits a 390 px phone on one line each.
export function nextDayConfirmText(riskLines, actionsLeft) {
    const lines = riskLines === 1 ? '1 red line' : `${riskLines} red lines`;
    const moves = actionsLeft === 1 ? '1 move left' : `${actionsLeft} moves left`;
    return { label: 'Tap again to end day', sub: `${lines} open, ${moves}` };
}

// Today's moves, so a move made after the first tap clears it.
export function movesSignature(state) {
    if (!state) return '';
    return `${state.day}|${JSON.stringify(state.dailyUsage || {})}`;
}
