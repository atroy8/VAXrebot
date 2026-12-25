// Round 87: the Continue button on the home screen (title and star map),
// next to the Daily button. Shown only while a level is waiting.
import './continue-button.css';

// { title, sub } for a run from unpackRun(), or null.
export function continueButtonText(run) {
    if (!run) return null;
    return { title: 'Continue', sub: `${run.level.name}, day ${run.state.day}` };
}

export function mountContinueButton(host, { onContinue } = {}) {
    if (!host || typeof document === 'undefined') return null;
    let btn = document.getElementById('continue-btn');
    if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'continue-btn';
        btn.className = 'continue-btn';
        btn.hidden = true;
        btn.innerHTML = '<span class="continue-btn-title"></span><span class="continue-btn-sub"></span>';
        btn.addEventListener('click', () => btn._onContinue && btn._onContinue());
        host.appendChild(btn);
    }
    btn._onContinue = onContinue;
    return btn;
}

export function refreshContinueButton(run) {
    const btn = typeof document !== 'undefined' && document.getElementById('continue-btn');
    if (!btn) return;
    const t = continueButtonText(run);
    btn.hidden = !t;
    if (!t) return;
    btn.querySelector('.continue-btn-title').textContent = t.title;
    btn.querySelector('.continue-btn-sub').textContent = t.sub;
    btn.setAttribute('aria-label', `${t.title}: ${t.sub}`);
}
