// Round 77 (roadmap item 11): Google's consent message before Apple's
// tracking prompt. Google's UMP guide asks for the consent message first
// (its IDFA explainer can lead into Apple's prompt itself), a player who
// refused ads should not be asked to allow tracking for them, and the
// prompt must never appear twice.
import { describe, it, expect, vi } from 'vitest';
import { createAdMobProvider } from '../src/monetization/ad-provider-admob.js';
import { AD_CONFIG } from '../src/config/ads.js';

const fast = {
    ...AD_CONFIG,
    requestTracking: true,
    showTimeoutMs: 50,
    loadTimeoutMs: 50,
    consentTimeoutMs: 40,
    consentFormTimeoutMs: 40,
};
const flush = () => new Promise((r) => setTimeout(r, 5));

const EEA_FIRST_RUN = { status: 'REQUIRED', isConsentFormAvailable: true, canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' };
const EEA_AGREED = { status: 'OBTAINED', canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' };
const EEA_REFUSED = { status: 'OBTAINED', canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' };
const US = { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' };

function fakeAdMob({ consent, form, tracking = 'notDetermined', answer = 'authorized', hangTracking = false } = {}) {
    const order = [];
    const plugin = {
        order,
        trackingStatus: tracking,
        consent,
        initialize: vi.fn(async () => {
            order.push('initialize');
        }),
        requestConsentInfo: vi.fn(async () => {
            order.push('requestConsentInfo');
            return plugin.consent;
        }),
        showConsentForm: vi.fn(async () => {
            order.push('showConsentForm');
            return form;
        }),
        showPrivacyOptionsForm: vi.fn(async () => {
            order.push('showPrivacyOptionsForm');
        }),
        trackingAuthorizationStatus: vi.fn(async () => ({ status: plugin.trackingStatus })),
        requestTrackingAuthorization: vi.fn(() => {
            order.push('requestTrackingAuthorization');
            if (hangTracking) return new Promise(() => {});
            plugin.trackingStatus = answer;
            return Promise.resolve();
        }),
        prepareInterstitial: vi.fn(async () => ({})),
        showInterstitial: vi.fn(async () => {}),
        addListener: vi.fn(() => Promise.resolve({ remove: async () => {} })),
    };
    return plugin;
}

describe('consent before tracking (round 77)', () => {
    it('in the EEA, shows the consent form first and the tracking prompt after it', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_AGREED });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(true);
        expect(p.order).toEqual(['initialize', 'requestConsentInfo', 'showConsentForm', 'requestTrackingAuthorization']);
        await flush();
        expect(ads.personalized).toBe(true);
        expect(p.prepareInterstitial.mock.calls[0][0].npa).toBe(false);
    });

    it('never asks about tracking when the player refused ads', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_REFUSED });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(false);
        expect(p.requestTrackingAuthorization).not.toHaveBeenCalled();
        expect(ads.personalized).toBe(false);
        expect(p.prepareInterstitial).not.toHaveBeenCalled();
    });

    it('does not ask twice when Apple already has an answer (Google IDFA explainer)', async () => {
        const p = fakeAdMob({ consent: US, tracking: 'denied' });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(true);
        expect(p.requestTrackingAuthorization).not.toHaveBeenCalled();
        await flush();
        expect(ads.personalized).toBe(false);
        expect(p.prepareInterstitial.mock.calls[0][0].npa).toBe(true);
    });

    it('a stalled tracking prompt never blocks the game: ads go on, non-personalized', async () => {
        const p = fakeAdMob({ consent: US, hangTracking: true });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        expect(await ads.init()).toBe(true);
        expect(ads.personalized).toBe(false);
    });

    it('asks about tracking when consent is given back in Settings, and forgets it when withdrawn', async () => {
        const p = fakeAdMob({ consent: EEA_FIRST_RUN, form: EEA_REFUSED });
        const ads = createAdMobProvider({ plugin: p, config: fast });
        await ads.init();
        expect(p.requestTrackingAuthorization).not.toHaveBeenCalled();

        p.consent = EEA_AGREED;
        await ads.showPrivacyOptions();
        expect(p.requestTrackingAuthorization).toHaveBeenCalledTimes(1);
        expect(ads.personalized).toBe(true);

        p.consent = EEA_REFUSED;
        await ads.showPrivacyOptions();
        expect(ads.consentAllowsAds).toBe(false);
        expect(ads.personalized).toBe(false);
    });

    it('with tracking off (the shipped setting), Apple is never asked', async () => {
        expect(AD_CONFIG.requestTracking).toBe(false);
        const p = fakeAdMob({ consent: US });
        const ads = createAdMobProvider({ plugin: p, config: { ...fast, requestTracking: false } });
        expect(await ads.init()).toBe(true);
        expect(p.trackingAuthorizationStatus).not.toHaveBeenCalled();
        expect(p.requestTrackingAuthorization).not.toHaveBeenCalled();
    });
});
