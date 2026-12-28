// Settings sheet: a gear button on the home and level screens that opens a
// bottom sheet with Remove Ads, Restore purchases, privacy and support
// links, and Reset progress. Hidden during a level (CSS, see settings.css).
//
// Remove Ads and Restore need the App Store purchase flow (roadmap item 12),
// so on the web they explain that, and the preview build offers a clearly
// labeled "Preview: pretend Remove Ads is owned" switch so the ad pacing
// can be playtested both ways.

import './settings.css';
import { adsSettingsModel, ADS_NOTE_ON, ADS_NOTE_OFF } from '../monetization/ads-settings.js';
import { PRIVACY_OPTIONS_LABEL } from '../monetization/ad-consent.js';
import { GENTLE_SUMMARY } from '../config/gentle.js';

export const PRIVACY_URL = './privacy.html';
export const SUPPORT_URL = './support.html';
// Public URLs for the App Store listing once main deploys to GitHub Pages.
export const PUBLIC_PRIVACY_URL = 'https://atroy8.github.io/VAXrebot/privacy.html';
export const PUBLIC_SUPPORT_URL = 'https://atroy8.github.io/VAXrebot/support.html';

// Sound switches: Music plus the three layers of the sound pass.
export const SOUND_SWITCHES = [
    ['music', 'Music'],
    ['effects', 'Sound effects'],
    ['ambience', 'Planet ambience'],
    ['voices', 'Crowd voices'],
];

export function settingsMarkup({ adsRemoved, ads = null, haptics = null, gentle = null, sound = null, volume = 0.3 }) {
    // Round 66: the Ads rows come from adsSettingsModel, so the iOS app never
    // shows placeholder purchase buttons or the web-only preview switch.
    const model = ads || adsSettingsModel({ native: false, adsRemoved: adsRemoved === true });
    return `
        <div class="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <div class="settings-head">
                <h2 id="settings-title">Settings</h2>
                <button type="button" class="settings-x" data-act="close" aria-label="Close settings">&times;</button>
            </div>
            ${
                model.show
                    ? `<section class="settings-group">
                <h3>Ads</h3>
                ${model.note ? `<p class="settings-note" data-role="ads-status">${model.note}</p>` : ''}
                ${model.removeAds ? '<button type="button" class="settings-row" data-act="remove-ads">Remove Ads</button>' : ''}
                ${model.restore ? '<button type="button" class="settings-row" data-act="restore">Restore purchases</button>' : ''}
                ${model.privacyOptions ? `<button type="button" class="settings-row" data-act="ad-privacy">${PRIVACY_OPTIONS_LABEL}</button>` : ''}
                ${
                    model.previewSwitch
                        ? `<label class="settings-row settings-switch">
                    <span>Preview: pretend Remove Ads is owned</span>
                    <input type="checkbox" data-act="preview-owned" ${adsRemoved ? 'checked' : ''}>
                </label>`
                        : ''
                }
            </section>`
                    : ''
            }
            ${
                haptics
                    ? `<section class="settings-group">
                <h3>Feel</h3>
                <label class="settings-row settings-switch">
                    <span>Vibration</span>
                    <input type="checkbox" data-act="haptics" ${haptics.enabled ? 'checked' : ''}>
                </label>
            </section>`
                    : ''
            }
            ${
                gentle
                    ? `<section class="settings-group">
                <h3>Play</h3>
                <label class="settings-row settings-switch">
                    <span>Gentle mode</span>
                    <input type="checkbox" data-act="gentle" ${gentle.enabled ? 'checked' : ''}>
                </label>
                <p class="settings-note">${GENTLE_SUMMARY} Stars still count.</p>
            </section>`
                    : ''
            }
            ${
                sound
                    ? `<section class="settings-group">
                <h3>Sound</h3>
                <label class="settings-row settings-switch">
                    <span>Volume</span>
                    <input type="range" class="settings-volume" data-act="volume" min="0" max="1" step="0.05" value="${volume}">
                </label>${SOUND_SWITCHES.map(
                    ([key, label]) => `
                <label class="settings-row settings-switch">
                    <span>${label}</span>
                    <input type="checkbox" data-act="sound" data-sound="${key}" ${sound[key] !== false ? 'checked' : ''}>
                </label>`
                ).join('')}
            </section>`
                    : ''
            }
            <section class="settings-group">
                <h3>About</h3>
                <button type="button" class="settings-row" data-act="replay-story">Replay story</button>
                <a class="settings-row" href="${PRIVACY_URL}" target="_blank" rel="noopener">Privacy policy</a>
                <a class="settings-row" href="${SUPPORT_URL}" target="_blank" rel="noopener">Help and support</a>
            </section>
            <section class="settings-group">
                <h3>Progress</h3>
                <button type="button" class="settings-row settings-danger" data-act="reset">Reset progress</button>
            </section>
        </div>`;
}

export function mountSettings({ monetization, adsContext = null, onAdPrivacy = null, haptics = null, gentle = null, audio = null, onResetProgress, notify = () => {} } = {}) {
    if (typeof document === 'undefined' || document.querySelector('.settings-fab')) return null;

    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'settings-fab';
    fab.setAttribute('aria-label', 'Settings');
    fab.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1c.5.4 1.1.7 1.7 1L11 21h4l.4-2.9c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.5zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>`;
    document.body.appendChild(fab);

    let backdrop = null;
    let resetArmed = false;

    const close = () => {
        backdrop?.remove();
        backdrop = null;
        resetArmed = false;
    };

    const open = () => {
        if (backdrop) return;
        backdrop = document.createElement('div');
        backdrop.className = 'settings-backdrop';
        const sound = audio?.getSoundPrefs ? { ...audio.getSoundPrefs(), music: audio.isMusicEnabled() } : null;
        const adsRemoved = monetization?.adsRemoved === true;
        // Round 76: adsContext may be a function, read on every open, because
        // Google's consent answer arrives after the game has started.
        const context = typeof adsContext === 'function' ? adsContext() : adsContext;
        const ads = adsSettingsModel({ ...(context || {}), adsRemoved });
        backdrop.innerHTML = settingsMarkup({ adsRemoved, ads, haptics, gentle, sound, volume: audio?.getVolume?.() });
        document.body.appendChild(backdrop);
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) return close();
            const act = e.target.closest('[data-act]')?.dataset.act;
            if (act === 'close') close();
            if (act === 'replay-story') {
                close();
                window.dispatchEvent(new CustomEvent('prologue:replay'));
            }
            if (act === 'ad-privacy') {
                // Google's form is a native screen over the app: close the sheet first.
                close();
                Promise.resolve(onAdPrivacy?.()).catch(() => {});
                return;
            }
            if (act === 'remove-ads' || act === 'restore') {
                // Inline, inside the sheet, so it never hides behind the backdrop.
                const status = backdrop.querySelector('[data-role="ads-status"]');
                const msg = ads.purchaseNote;
                if (msg && status) status.textContent = msg;
                else if (msg) notify(msg);
            }
            if (act === 'reset') {
                const btn = e.target.closest('[data-act]');
                if (!resetArmed) {
                    resetArmed = true;
                    btn.textContent = 'Tap again to erase all stars and gold';
                } else {
                    close();
                    onResetProgress?.();
                }
            }
        });
        backdrop.addEventListener('input', (e) => {
            if (e.target.dataset.act === 'volume') audio?.setVolume(e.target.value);
        });
        backdrop.addEventListener('change', (e) => {
            if (e.target.dataset.act === 'gentle') {
                gentle?.setEnabled(e.target.checked);
                return;
            }
            if (e.target.dataset.act === 'haptics') {
                haptics?.setEnabled(e.target.checked);
                return;
            }
            if (e.target.dataset.act === 'sound') {
                const key = e.target.dataset.sound;
                if (key === 'music') audio?.setMusicEnabled(e.target.checked);
                else audio?.setSoundPref(key, e.target.checked);
                return;
            }
            if (e.target.dataset.act !== 'preview-owned') return;
            monetization?.setAdsRemoved(e.target.checked);
            const status = backdrop.querySelector('[data-role="ads-status"]');
            if (status) {
                status.textContent = e.target.checked ? ADS_NOTE_OFF : ADS_NOTE_ON;
            }
        });
    };

    fab.addEventListener('click', open);
    return { open, close, fab };
}
