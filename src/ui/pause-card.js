// Round 88: what the pause card says and offers. Pure words and rules at the
// top, the small DOM part below.
//
// Every level is a puzzle with one best answer, but until now the 3 star
// target was only on the briefing, and the only way to try the same web again
// was to finish it first. The pause card now shows the target next to the
// player's own count, and offers to start the same web over.
import { parGoalLine } from './par-text.js';

// How long the first tap on Start this web over waits for the second.
export const RESTART_CONFIRM_MS = 4000;
export const RESTART_LABEL = 'Start this web over';

const cases = (n) => `${n} ${n === 1 ? 'case' : 'cases'}`;

// stats: the running level's own numbers. canRestart: is the button offered?
export function pauseGoalText({ par = null, stats = null, goal = null, canRestart = false } = {}) {
    if (!par || !stats) return '';
    const now = stats.totalInfected || 0;
    const lost = stats.totalDead || 0;
    // The same rule as starsAgainstPar (src/progress.js). Cases and deaths
    // only ever go up, so once this is true it stays true.
    if (now > par.cases || (now === par.cases && lost > (par.deaths || 0))) {
        const again = canRestart ? ' Start this web over to try for them again.' : '';
        return `3 stars are out of reach on this try.${again}`;
    }
    const lostText = lost > 0 ? `, ${lost} lost` : '';
    return `${parGoalLine(par, { goal })} You have ${cases(now)}${lostText}.`;
}

// The second line of the armed button: what the second tap costs.
export function restartConfirmText(state) {
    const spent = !!(state && state.stats && state.stats.powerUpsUsed > 0);
    return {
        label: 'Tap again to start over',
        sub: spent ? 'Back to day 1. Used power-ups stay spent.' : 'Same web, back to day 1.',
    };
}

// Offered once there is something to take back. Never in Show best play, and
// never in the Daily attempt that counts: that one is played once.
export function restartOffered({ started = false, gameOver = false, demo = false, daily = null } = {}) {
    return !!started && !gameOver && !demo && !(daily && !daily.practice);
}

// ---- DOM -------------------------------------------------------------------

export function renderPauseCard({ text = '', restart = false } = {}) {
    const goal = document.getElementById('pause-goal');
    if (goal) {
        goal.textContent = text;
        goal.hidden = !text;
    }
    const btn = document.getElementById('restart-level');
    if (!btn) return;
    btn.hidden = !restart;
    btn.classList.remove('confirming');
    btn.textContent = RESTART_LABEL;
}

export function armRestartButton({ label, sub }) {
    const btn = document.getElementById('restart-level');
    if (!btn) return;
    btn.classList.add('confirming');
    btn.textContent = '';
    const main = document.createElement('span');
    main.className = 'confirm-main';
    main.textContent = label;
    const small = document.createElement('span');
    small.className = 'confirm-sub';
    small.textContent = sub;
    btn.append(main, small);
}
