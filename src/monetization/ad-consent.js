// Google consent (UMP) for the App Store build, round 76 (roadmap item 11).
//
// Google requires apps that show AdMob ads to players in the EEA, the UK and
// Switzerland (and, for some ad uses, some US states) to show a consent
// message from a Google certified consent tool before ads are requested. The
// @capacitor-community/admob plugin wraps Google's User Messaging Platform
// (UMP) with three calls:
//   requestConsentInfo()     -> { status, isConsentFormAvailable,
//                                 canRequestAds?, privacyOptionsRequirementStatus? }
//   showConsentForm()        -> { status, canRequestAds?, ... }
//   showPrivacyOptionsForm() -> lets a player change their choice later
//
// This file is pure logic: it reads whatever the plugin returns (values in
// any letter case, fields that older plugin versions leave out) and says
// what the game should do. The calls themselves live in ad-provider-admob.js.
//
// Rules, from Google's UMP guide:
// - Show the form only when the status is REQUIRED and a form is available.
// - Request ads only when consent allows it. Newer plugins say so with
//   canRequestAds. Older ones only give the status: OBTAINED and NOT_REQUIRED
//   allow ads, REQUIRED and UNKNOWN do not.
// - When privacy options are REQUIRED, the app must offer a way to reopen the
//   form. Settings shows an "Ad privacy choices" row for that.

export const CONSENT_STATUS = Object.freeze({
    Required: 'REQUIRED',
    NotRequired: 'NOT_REQUIRED',
    Obtained: 'OBTAINED',
    Unknown: 'UNKNOWN',
});

export const PRIVACY_OPTIONS_LABEL = 'Ad privacy choices';

const norm = (value) => (typeof value === 'string' ? value.trim().toUpperCase().replace(/[\s-]+/g, '_') : '');

export function consentStatusOf(info) {
    const s = norm(info?.status);
    return Object.values(CONSENT_STATUS).includes(s) ? s : CONSENT_STATUS.Unknown;
}

export function needsConsentForm(info) {
    return consentStatusOf(info) === CONSENT_STATUS.Required && info?.isConsentFormAvailable === true;
}

// May the game request ads with this consent answer?
export function canRequestAdsFrom(info) {
    if (!info || typeof info !== 'object') return false;
    if (typeof info.canRequestAds === 'boolean') return info.canRequestAds;
    const s = consentStatusOf(info);
    return s === CONSENT_STATUS.Obtained || s === CONSENT_STATUS.NotRequired;
}

// Must Settings offer a way back into the consent form?
export function privacyOptionsRequiredFrom(info) {
    return norm(info?.privacyOptionsRequirementStatus) === 'REQUIRED';
}

// Runs the whole check with an injected plugin. Never throws, never hangs
// longer than the two timeouts. Resolves
//   { canRequestAds, privacyOptionsRequired, status, formShown }.
// A plugin without the consent calls is too old to ask Google, and the game
// cannot tell where the player is, so no ad is requested at all.
export async function gatherConsent(plugin, { timeoutMs = 10000, formTimeoutMs = 120000, wait = withTimeout } = {}) {
    const result = { canRequestAds: false, privacyOptionsRequired: false, status: CONSENT_STATUS.Unknown, formShown: false };
    if (!plugin || typeof plugin.requestConsentInfo !== 'function') return result;
    let info = await wait(
        Promise.resolve()
            .then(() => plugin.requestConsentInfo())
            .catch(() => null),
        timeoutMs,
        null
    );
    if (!info) return result;
    if (needsConsentForm(info) && typeof plugin.showConsentForm === 'function') {
        result.formShown = true;
        const after = await wait(
            Promise.resolve()
                .then(() => plugin.showConsentForm())
                .catch(() => null),
            formTimeoutMs,
            null
        );
        // The form's answer is the new consent info. Older plugins return
        // only a status, so the privacy options flag is kept from before.
        if (after && typeof after === 'object') info = { ...info, ...after };
        else info = { ...info, status: CONSENT_STATUS.Unknown, canRequestAds: false };
    }
    result.status = consentStatusOf(info);
    result.canRequestAds = canRequestAdsFrom(info);
    result.privacyOptionsRequired = privacyOptionsRequiredFrom(info);
    return result;
}

export function withTimeout(promise, ms, fallback) {
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
