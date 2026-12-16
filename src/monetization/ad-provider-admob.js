// Native AdMob interstitial for the App Store build (roadmap item 11).
//
// Talks to the @capacitor-community/admob plugin through the object the
// Capacitor bridge registers as Plugins.AdMob, so the web build needs no new
// dependency. The plugin is injected, which keeps this file testable with a
// fake and lets the iOS project (item 10) add the real plugin later.
//
// Contract shared with ad-provider-web.js:
//   isAvailable()        -> boolean
//   showInterstitial()   -> Promise<boolean>, true once the ad was shown and
//                           closed, false if it could not load or show.
// Extra: init() warms up the SDK and preloads the first ad. It never throws.
//
// The ad is preloaded ahead of time so the break starts instantly, and the
// next one loads after each close. Every wait has a timeout: if the SDK
// stalls, the game moves on instead of freezing on the results screen.

import { AD_CONFIG } from '../config/ads.js';
import { gatherConsent } from './ad-consent.js';

export const ADMOB_EVENTS = Object.freeze({
    Dismissed: 'interstitialAdDismissed',
    FailedToShow: 'interstitialAdFailedToShow',
});

function withTimeout(promise, ms, fallback) {
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createAdMobProvider({ plugin, config = AD_CONFIG } = {}) {
    let initPromise = null;
    let ready = false; // an interstitial is loaded and waiting
    let loading = null;
    let personalized = false;
    // Round 76: Google consent. With requestConsent on, no ad is requested
    // until Google's consent tool says ads may be requested.
    let consentAllows = !config.requestConsent;
    let privacyOptionsRequired = false;
    let sdkStarted = false;

    async function setup() {
        await plugin.initialize({
            initializeForTesting: config.isTesting,
            maxAdContentRating: config.maxAdContentRating,
            tagForChildDirectedTreatment: config.tagForChildDirectedTreatment,
        });
        sdkStarted = true;
        // Round 77: Google's consent message comes first, Apple's tracking
        // prompt second, as Google's UMP guide orders them. A player who
        // refused ads never sees the tracking prompt, and when Google's own
        // IDFA explainer already led to Apple's prompt, the status is no
        // longer notDetermined, so the prompt is never shown twice.
        if (config.requestConsent) {
            const consent = await gatherConsent(plugin, {
                timeoutMs: config.consentTimeoutMs ?? 10000,
                formTimeoutMs: config.consentFormTimeoutMs ?? 120000,
            });
            consentAllows = consent.canRequestAds;
            privacyOptionsRequired = consent.privacyOptionsRequired;
        }
        if (consentAllows) await readTracking();
        return consentAllows;
    }

    // Apple's App Tracking Transparency. Only with requestTracking on, only
    // once ads may be requested, and never longer than the consent timeout.
    async function readTracking() {
        if (!config.requestTracking || typeof plugin.trackingAuthorizationStatus !== 'function') return;
        const ask = async () => {
            let { status } = (await plugin.trackingAuthorizationStatus()) || {};
            if (status === 'notDetermined' && typeof plugin.requestTrackingAuthorization === 'function') {
                await plugin.requestTrackingAuthorization();
                ({ status } = (await plugin.trackingAuthorizationStatus()) || {});
            }
            return status;
        };
        const status = await withTimeout(ask().catch(() => 'denied'), config.consentFormTimeoutMs ?? 120000, 'denied');
        personalized = status === 'authorized';
    }

    function init() {
        if (!initPromise) {
            initPromise = setup()
                .then((allowed) => allowed === true)
                .catch(() => false);
            initPromise.then((ok) => {
                if (ok) preload();
            });
        }
        return initPromise;
    }

    function preload() {
        if (ready) return Promise.resolve(true);
        if (!consentAllows) return Promise.resolve(false);
        if (loading) return loading;
        const request = plugin
            .prepareInterstitial({
                adId: config.interstitialIdIos,
                isTesting: config.isTesting,
                npa: !personalized,
            })
            .then(() => {
                ready = true;
                return true;
            })
            .catch(() => false);
        loading = withTimeout(request, config.loadTimeoutMs, false).finally(() => {
            loading = null;
        });
        return loading;
    }

    function waitForClose() {
        const handles = [];
        const closed = new Promise((resolve) => {
            const listen = (event, value) => {
                const h = plugin.addListener?.(event, () => resolve(value));
                if (h) handles.push(h);
            };
            listen(ADMOB_EVENTS.Dismissed, true);
            listen(ADMOB_EVENTS.FailedToShow, false);
        });
        const cleanup = () => {
            for (const h of handles) Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {});
        };
        return { closed, cleanup };
    }

    return {
        kind: 'admob',
        get personalized() {
            return personalized;
        },
        // True once Google says this player must be able to change their ad
        // consent later. Settings then shows "Ad privacy choices".
        get privacyOptionsRequired() {
            return privacyOptionsRequired;
        },
        get consentAllowsAds() {
            return consentAllows;
        },
        // Reopens Google's form from Settings. Afterwards the consent is read
        // again, so a player who withdraws consent sees no more ads.
        async showPrivacyOptions() {
            if (!plugin || typeof plugin.showPrivacyOptionsForm !== 'function') return false;
            try {
                await plugin.showPrivacyOptionsForm();
            } catch {
                return false;
            }
            if (config.requestConsent && typeof plugin.requestConsentInfo === 'function') {
                const consent = await gatherConsent(
                    { requestConsentInfo: () => plugin.requestConsentInfo() },
                    { timeoutMs: config.consentTimeoutMs ?? 10000 }
                );
                const wasAllowed = consentAllows;
                consentAllows = consent.canRequestAds;
                privacyOptionsRequired = consent.privacyOptionsRequired;
                if (!consentAllows) {
                    ready = false;
                    personalized = false;
                } else if (!wasAllowed) {
                    // Consent given back in Settings: the tracking question
                    // that was skipped at launch is asked now, before any ad.
                    await readTracking();
                }
            }
            return true;
        },
        isAvailable: () => !!plugin,
        init,
        preload,
        async showInterstitial() {
            if (!plugin) return false;
            await init();
            // Consent can change in Settings after launch, so it is read
            // here, not from the cached init result.
            if (!sdkStarted || !consentAllows) return false;
            if (!ready && !(await preload())) return false;
            ready = false;
            const { closed, cleanup } = waitForClose();
            let shown = false;
            try {
                await plugin.showInterstitial();
                shown = await withTimeout(closed, config.showTimeoutMs, true);
            } catch {
                shown = false;
            } finally {
                cleanup();
                preload(); // get the next break ready in the background
            }
            return shown;
        },
    };
}

// No ads at all. Round 66: the iOS app uses this until the AdMob plugin is
// installed, so a TestFlight or review build never shows the web sample card
// ("In the App Store version a short ad plays here"), which App Review would
// reject as placeholder content.
export function createNoAdProvider() {
    return {
        kind: 'none',
        isAvailable: () => false,
        showInterstitial: async () => false,
    };
}

// Pick the native AdMob provider inside the iOS app, the labeled web sample
// in a browser (GitHub Pages preview, tests), and no ads inside the app when
// the AdMob plugin is missing.
export function pickAdProvider({ capacitor, web, config = AD_CONFIG } = {}) {
    let native = false;
    try {
        native = typeof capacitor?.isNativePlatform === 'function' && capacitor.isNativePlatform() === true;
    } catch {
        native = false;
    }
    if (!native) return web;
    const plugin = capacitor?.Plugins?.AdMob;
    if (plugin) return createAdMobProvider({ plugin, config });
    return createNoAdProvider();
}
