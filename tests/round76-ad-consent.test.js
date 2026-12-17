// Round 76 (roadmap item 11): Google consent before any AdMob ad.
// Players in the EEA, UK and Switzerland must see a consent message from a
// Google certified tool before ads are requested, and must be able to change
// their choice later. Without it AdMob limits or stops serving, and App
// Review can reject an app whose ad SDK runs before consent.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
    CONSENT_STATUS,
    PRIVACY_OPTIONS_LABEL,
    consentStatusOf,
    needsConsentForm,
    canRequestAdsFrom,
    privacyOptionsRequiredFrom,
    gatherConsent,
} from '../src/monetization/ad-consent.js';
import { createAdMobProvider } from '../src/monetization/ad-provider-admob.js';
import { AD_CONFIG } from '../src/config/ads.js';
import { adsSettingsModel, adsContextFrom } from '../src/monetization/ads-settings.js';
import { settingsMarkup } from '../src/ui/settings.js';
import { createMonetization } from '../src/monetization/monetization.js';
import { createMemoryBackend } from '../src/save.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const fast = { ...AD_CONFIG, showTimeoutMs: 50, loadTimeoutMs: 50, consentTimeoutMs: 40, consentFormTimeoutMs: 40 };
const flush = () => new Promise((r) => setTimeout(r, 5));

// The @capacitor-community/admob surface, with a scripted consent story.
function fakeAdMob({ consent, form, privacyForm = true, hangConsent = false, hangForm = false, noConsentApi = false } = {}) {
    const plugin = {
        initialize: vi.fn(async () => {}),
        prepareInterstitial: vi.fn(async () => ({})),
        showInterstitial: vi.fn(async () => {
            setTimeout(() => plugin.closeFns.forEach((fn) => fn()), 0);
        }),
        closeFns: new Set(),
        addListener: vi.fn((event, fn) => {
            if (event === 'interstitialAdDismissed') plugin.closeFns.add(fn);
            return Promise.resolve({ remove: async () => plugin.closeFns.delete(fn) });
        }),
        trackingAuthorizationStatus: vi.fn(async () => ({ status: 'notDetermined' })),
    };
    if (!noConsentApi) {
        plugin.consent = consent;
        plugin.requestConsentInfo = vi.fn(() => (hangConsent ? new Promise(() => {}) : Promise.resolve(plugin.consent)));
        plugin.showConsentForm = vi.fn(() => (hangForm ? new Promise(() => {}) : Promise.resolve(form)));
        if (privacyForm) plugin.showPrivacyOptionsForm = vi.fn(async () => {});
    }
    return plugin;
}

const EEA_FIRST_RUN = { status: 'REQUIRED', isConsentFormAvailable: true, canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' };
const EEA_AGREED = { status: 'OBTAINED', canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' };
const EEA_REFUSED = { status: 'OBTAINED', canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' };
const US = { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' };

describe('reading the consent answer', () => {
    it('accepts any letter case and falls back to UNKNOWN', () => {
        expect(consentStatusOf({ status: 'required' })).toBe(CONSENT_STATUS.Required);
        expect(consentStatusOf({ status: 'Not Required' })).toBe(CONSENT_STATUS.NotRequired);
        expect(consentStatusOf({ status: 'banana' })).toBe(CONSENT_STATUS.Unknown);
        expect(consentStatusOf(null)).toBe(CONSENT_STATUS.Unknown);
    });

    it('shows the form only when consent is required and a form exists', () => {
        expect(needsConsentForm(EEA_FIRST_RUN)).toBe(true);
        expect(needsConsentForm({ ...EEA_FIRST_RUN, isConsentFormAvailable: false })).toBe(false);
        expect(needsConsentForm(US)).toBe(false);
    });

    it('trusts canRequestAds, else only OBTAINED and NOT_REQUIRED allow ads', () => {
        expect(canRequestAdsFrom(EEA_REFUSED)).toBe(false);
        expect(canRequestAdsFrom(EEA_AGREED)).toBe(true);
        expect(canRequestAdsFrom({ status: 'OBTAINED' })).toBe(true);
        expect(canRequestAdsFrom({ status: 'NOT_REQUIRED' })).toBe(true);
        expect(canRequestAdsFrom({ status: 'REQUIRED' })).toBe(false);
        expect(canRequestAdsFrom({ status: 'UNKNOWN' })).toBe(false);
        expect(canRequestAdsFrom(undefined)).toBe(false);
    });

    it('privacy options are needed only when Google says REQUIRED', () => {
        expect(privacyOptionsRequiredFrom(EEA_AGREED)).toBe(true);
        expect(privacyOptionsRequiredFrom(US)).toBe(false);
        expect(privacyOptionsRequiredFrom({})).toBe(false);
    });
});

describe('gatherConsent', () => {
    it('a US player sees no form and may get ads', async () => {
        const p = fakeAdMob({ consent: US });
        const r = await gatherConsent(p);
        expect(p.showConsentForm).not.toHaveBeenCalled();
        expect(r).toMatchObject({ canRequestAds: true, privacyOptionsRequired: false, formShown: false });
    });

    it('an EEA player sees the form once; agreeing allows ads and keeps the privacy row', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_AGREED });
        const r = await gatherConsent(p);
        expect(p.showConsentForm).toHaveBeenCalledTimes(1);
        expect(r).toMatchObject({ canRequestAds: true, privacyOptionsRequired: true, formShown: true });
    });

    it('refusing in the form means no ads', async () => {
        const r = await gatherConsent(fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_REFUSED }));
        expect(r.canRequestAds).toBe(false);
        expect(r.privacyOptionsRequired).toBe(true);
    });

    it('an older plugin whose form returns only a status still keeps the privacy flag', async () => {
        const r = await gatherConsent(fakeAdMob({ consent: { status: 'REQUIRED', isConsentFormAvailable: true, privacyOptionsRequirementStatus: 'REQUIRED' }, form: { status: 'OBTAINED' } }));
        expect(r).toMatchObject({ canRequestAds: true, privacyOptionsRequired: true });
    });

    it('never hangs and never throws: stalls, errors and missing calls mean no ads', async () => {
        expect((await gatherConsent(fakeAdMob({ consent: US, hangConsent: true }), { timeoutMs: 20 })).canRequestAds).toBe(false);
        expect((await gatherConsent(fakeAdMob({ consent: EEA_FIRST_RUN, hangForm: true }), { formTimeoutMs: 20 })).canRequestAds).toBe(false);
        const broken = fakeAdMob({ consent: US });
        broken.requestConsentInfo = vi.fn(async () => {
            throw new Error('offline');
        });
        expect((await gatherConsent(broken)).canRequestAds).toBe(false);
        expect((await gatherConsent(fakeAdMob({ noConsentApi: true }))).canRequestAds).toBe(false);
        expect((await gatherConsent(null)).canRequestAds).toBe(false);
    });
});

describe('the AdMob provider asks for consent before any ad', () => {
    it('is on in the shipped config', () => {
        expect(AD_CONFIG.requestConsent).toBe(true);
    });

    it('a US player: one consent check, then an ad loads and shows', async () => {
        const p = fakeAdMob({ consent: US });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(true);
        await flush();
        expect(p.requestConsentInfo).toHaveBeenCalledTimes(1);
        expect(p.prepareInterstitial).toHaveBeenCalled();
        expect(await ads.showInterstitial()).toBe(true);
        expect(ads.privacyOptionsRequired).toBe(false);
    });

    it('consent comes before the first ad request', async () => {
        const order = [];
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_AGREED });
        p.requestConsentInfo.mockImplementation(async () => (order.push('consent'), p.consent));
        p.prepareInterstitial.mockImplementation(async () => (order.push('prepare'), {}));
        const ads = createAdMobProvider({ plugin: p, config: fast });
        await ads.init();
        await flush();
        expect(order[0]).toBe('consent');
        expect(order).toContain('prepare');
    });

    it('a refusal: no ad is ever requested or shown', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_REFUSED });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(false);
        await flush();
        expect(await ads.showInterstitial()).toBe(false);
        expect(await ads.preload()).toBe(false);
        expect(p.prepareInterstitial).not.toHaveBeenCalled();
        expect(p.showInterstitial).not.toHaveBeenCalled();
        expect(ads.privacyOptionsRequired).toBe(true);
    });

    it('the pacing rules never count a refused break as an ad shown', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_REFUSED });
        const m = createMonetization({ storage: createMemoryBackend(), provider: createAdMobProvider({ plugin: p, config: fast }) });
        for (let i = 0; i < 6; i++) {
            m.onLevelFinished();
            expect(await m.maybeShowInterstitial()).toBe(false);
        }
        expect(p.showInterstitial).not.toHaveBeenCalled();
    });

    it('Ad privacy choices: withdrawing consent stops ads, giving it back restarts them', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_AGREED });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        await ads.init();
        await flush();
        expect(ads.consentAllowsAds).toBe(true);
        p.consent = EEA_REFUSED;
        expect(await ads.showPrivacyOptions()).toBe(true);
        expect(p.showPrivacyOptionsForm).toHaveBeenCalledTimes(1);
        expect(ads.consentAllowsAds).toBe(false);
        expect(await ads.showInterstitial()).toBe(false);
        p.consent = EEA_AGREED;
        await ads.showPrivacyOptions();
        expect(ads.consentAllowsAds).toBe(true);
        expect(await ads.showInterstitial()).toBe(true);
    });

    it('a plugin without the privacy form says it could not open it', async () => {
        const ads = createAdMobProvider({ plugin: fakeAdMob({ consent: US, privacyForm: false }), config: fast });
        await ads.init();
        expect(await ads.showPrivacyOptions()).toBe(false);
    });
});

describe('Settings offers Ad privacy choices only when Google asks for it', () => {
    const nativeCap = { isNativePlatform: () => true, isPluginAvailable: (n) => n === 'AdMob' };

    it('the model shows the row only in the app, with live ads, not owned Remove Ads', () => {
        expect(adsSettingsModel({ native: true, adsLive: true, privacyOptions: true }).privacyOptions).toBe(true);
        expect(adsSettingsModel({ native: true, adsLive: true, privacyOptions: true }).show).toBe(true);
        expect(adsSettingsModel({ native: true, adsLive: false, privacyOptions: true }).privacyOptions).toBe(false);
        expect(adsSettingsModel({ native: true, adsLive: true, privacyOptions: true, adsRemoved: true }).privacyOptions).toBe(false);
        expect(adsSettingsModel({ native: true, adsLive: true, privacyOptions: false }).privacyOptions).toBe(false);
        expect(adsSettingsModel({ native: false, privacyOptions: true }).privacyOptions).toBe(false);
    });

    it('the context reads the provider each time, so the row appears once consent is in', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_AGREED });
        const provider = createAdMobProvider({ plugin: p, config: fast });
        expect(adsContextFrom({ capacitor: nativeCap, provider }).privacyOptions).toBe(false);
        await provider.init();
        expect(adsContextFrom({ capacitor: nativeCap, provider }).privacyOptions).toBe(true);
    });

    it('the sheet draws the row with its label', () => {
        const ads = adsSettingsModel({ native: true, adsLive: true, privacyOptions: true });
        const html = settingsMarkup({ adsRemoved: false, ads });
        expect(html).toContain('data-act="ad-privacy"');
        expect(html).toContain(PRIVACY_OPTIONS_LABEL);
        const none = settingsMarkup({ adsRemoved: false, ads: adsSettingsModel({ native: true, adsLive: true }) });
        expect(none).not.toContain('data-act="ad-privacy"');
    });

    it('game.js reads the ads context on every open and wires the privacy form', () => {
        const src = read('src/game.js');
        expect(src).toMatch(/adsContext:\s*\(\)\s*=>/);
        expect(src).toContain('showPrivacyOptions');
    });

    it('the release checklist and privacy page cover the consent message', () => {
        expect(read('store/RELEASE.md')).toMatch(/Privacy (and|&) messaging/);
        expect(read('public/privacy.html')).toMatch(/consent/i);
    });
});
