// Round 74: what opening or closing the Key changes outside the legend.
// The button keeps its short "Key" label (a pressed look and the aria-label
// say it is open): "Hide key" was about 90 px wide and ran under the bonus
// goal pills, which start 72 px from the left (goal-strip.css). The care
// strip (Cured, bottom right) rises above the open legend, so it no longer
// covers the legend's last badge.
export function applyKeyState({ toggle, legend, playArea, open }) {
    if (toggle) {
        toggle.textContent = 'Key';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Hide key' : 'Show key');
        toggle.classList.toggle('legend-toggle--open', open);
    }
    if (playArea) {
        playArea.classList.toggle('play-area--key-open', open);
        const h = open && legend ? Math.round(legend.offsetHeight || 0) : 0;
        if (h > 0) playArea.style.setProperty('--key-h', `${h}px`);
        else playArea.style.removeProperty('--key-h');
    }
}
