// Live bonus goals on the web (round 62). Small pills between the Key and
// 2D/3D buttons, one per goal, such as "≤6 moves: 3" or "R<1 by day 2", so a
// player chasing a goal can see where they stand without counting. They
// only show, they never take a tap (pointer-events: none in the CSS), so
// nothing under them is blocked. The states come from goalProgress in
// src/sim/goals.js.
import './goal-strip.css';

// Two rows of 20 px pills with a 4 px gap: inside the 54 px band the web
// keeps clear at the top (TOP_BUTTONS_PX in network-view-3d.js).
export const STRIP_MAX_PX = 46;

const MARK = { met: '✓', missed: '✕', full: '', open: '' };
const SAY = { met: 'done', missed: 'missed', full: 'at the limit', open: 'on track' };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function goalPillMarkup(p) {
    const mark = MARK[p.state] ? `<span class="goal-pill-mark" aria-hidden="true">${MARK[p.state]}</span>` : '';
    return `<li class="goal-pill goal-pill--${p.state}" data-goal="${esc(p.id)}" data-state="${p.state}" aria-label="${esc(p.label)}: ${SAY[p.state]}">${mark}<span class="goal-pill-text">${esc(p.text)}</span></li>`;
}

export function goalStripMarkup(progress = []) {
    if (!progress.length) return '';
    return progress.map(goalPillMarkup).join('');
}

// Which goals just changed to a state worth a little flip (missed, met, full).
export function freshlyChanged(before = {}, progress = []) {
    return progress.filter((p) => before[p.id] && before[p.id] !== p.state && p.state !== 'open').map((p) => p.id);
}

export function renderGoalStrip(progress = [], root = typeof document !== 'undefined' ? document : null) {
    const host = root && root.querySelector('.network-container');
    if (!host) return null;
    let strip = host.querySelector('.goal-strip');
    if (!progress.length) {
        if (strip) strip.remove();
        return null;
    }
    if (!strip) {
        strip = root.createElement('ul');
        strip.className = 'goal-strip';
        strip.setAttribute('aria-label', 'Bonus goals');
        host.appendChild(strip);
    }
    const before = {};
    for (const li of strip.querySelectorAll('.goal-pill')) before[li.dataset.goal] = li.dataset.state;
    const html = goalStripMarkup(progress);
    if (strip.innerHTML !== html) {
        strip.innerHTML = html;
        // Two rows fit above the web; a third would cover people.
        strip.classList.remove('goal-strip--tight');
        if (strip.offsetHeight > STRIP_MAX_PX) strip.classList.add('goal-strip--tight');
    }
    for (const id of freshlyChanged(before, progress)) {
        const li = strip.querySelector(`[data-goal="${id}"]`);
        if (li) li.classList.add('goal-pill--flip');
    }
    return strip;
}
