// Round 79: the web game keeps the listing's "no ads" promise while the store
// version has no ads. The sample ad card and the Ads section in Settings show
// on the web only when the store version has ads, or when a playtester opens
// the game with ?ads=preview (remembered; ?ads=off turns it off).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { webAdsPreviewOn, previewParam, ADS_PREVIEW_KEY } from '../src/monetization/web-ads-preview.js';
import { adsSettingsModel, adsContextFrom } from '../src/monetization/ads-settings.js';
import { settingsMarkup } from '../src/ui/settings.js';
import { pickAdProvider, createNoAdProvider } from '../src/monetization/ad-provider-admob.js';
import { createMonetization } from '../src/monetization/monetization.js';
import { AD_CONFIG } from '../src/config/ads.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function memoryStorage(initial = {}) {
    const data = { ...initial };
    return {
        data,
        getItem: (k) => (k in data ? data[k] : null),
        setItem: (k, v) => {
            data[k] = String(v);
        },
        removeItem: (k) => {
            delete data[k];
        },
    };
}

describe('round 79: reading the address', () => {
    it('knows preview, on and off, and ignores anything else', () => {
        expect(previewParam('?ads=preview')).toBe('preview');
        expect(previewParam('?level=3&ads=on')).toBe('preview');
        expect(previewParam('?ads=off')).toBe('off');
        expect(previewParam('?ads=maybe')).toBe(null);
        expect(previewParam('')).toBe(null);
        expect(previewParam(undefined)).toBe(null);
    });
});

describe('round 79: when the web shows the sample ad', () => {
    it('is off by default while the store version has no ads', () => {
        expect(webAdsPreviewOn({ adsInStoreVersion: false, search: '', storage: memoryStorage() })).toBe(false);
    });

    it('is always on once the store version has ads', () => {
        expect(webAdsPreviewOn({ adsInStoreVersion: true, search: '?ads=off', storage: memoryStorage() })).toBe(true);
    });

    it('?ads=preview turns it on and remembers it; ?ads=off forgets it', () => {
        const storage = memoryStorage();
        expect(webAdsPreviewOn({ search: '?ads=preview', storage })).toBe(true);
        expect(storage.data[ADS_PREVIEW_KEY]).toBe('1');
        expect(webAdsPreviewOn({ search: '', storage })).toBe(true);
        expect(webAdsPreviewOn({ search: '?ads=off', storage })).toBe(false);
        expect(ADS_PREVIEW_KEY in storage.data).toBe(false);
        expect(webAdsPreviewOn({ search: '', storage })).toBe(false);
    });

    it('never throws when storage is missing or blocked', () => {
        const broken = {
            getItem() {
                throw new Error('blocked');
            },
            setItem() {
                throw new Error('blocked');
            },
        };
        expect(webAdsPreviewOn({ search: '?ads=preview', storage: broken })).toBe(true);
        expect(webAdsPreviewOn({ search: '', storage: broken })).toBe(false);
        expect(webAdsPreviewOn({ search: '?ads=preview', storage: null })).toBe(true);
        expect(webAdsPreviewOn()).toBe(false);
    });
});

describe('round 79: Settings on the web follows the preview', () => {
    it('hides the whole Ads section when the preview is off', () => {
        const model = adsSettingsModel({ native: false, webPreview: false });
        expect(model.show).toBe(false);
        const html = settingsMarkup({ adsRemoved: false, ads: model });
        expect(html).not.toContain('<h3>Ads</h3>');
        expect(html).not.toContain('Remove Ads');
        expect(html).not.toContain('Restore purchases');
        expect(html).not.toContain('Preview: pretend Remove Ads is owned');
    });

    it('keeps the playtest section when the preview is on', () => {
        const model = adsSettingsModel({ native: false, webPreview: true });
        expect(model.show).toBe(true);
        expect(model.previewSwitch).toBe(true);
        expect(settingsMarkup({ adsRemoved: false, ads: model })).toContain('<h3>Ads</h3>');
    });

    it('the iOS app is unchanged by the web preview', () => {
        for (const webPreview of [true, false]) {
            expect(adsSettingsModel({ native: true, webPreview }).show).toBe(false);
            expect(adsSettingsModel({ native: true, adsLive: true, webPreview }).note).not.toBe(null);
        }
    });

    it('adsContextFrom passes the preview on only when given', () => {
        expect('webPreview' in adsContextFrom({ capacitor: undefined, provider: { kind: 'none' } })).toBe(false);
        expect(adsContextFrom({ capacitor: undefined, provider: { kind: 'none' }, webPreview: false }).webPreview).toBe(false);
    });
});

describe('round 79: no ad plays on the web while the preview is off', () => {
    it('the no-ad provider is picked on the web and the facade never shows one', async () => {
        const provider = pickAdProvider({ capacitor: undefined, web: createNoAdProvider() });
        expect(provider.kind).toBe('none');
        const m = createMonetization({ storage: memoryStorage(), provider });
        for (let i = 0; i < 6; i++) m.onLevelFinished();
        expect(await m.maybeShowInterstitial({ inLevel: false })).toBe(false);
    });

    it('game.js wires the preview into the provider and Settings', () => {
        const game = read('src/game.js');
        expect(game).toMatch(/webAdsPreviewOn\(\{\s*adsInStoreVersion: AD_CONFIG\.adsInStoreVersion/);
        expect(game).toContain('web: this.webAdsPreview ? createWebAdProvider(');
        expect(game).toContain(': createNoAdProvider()');
        expect(game).toContain('webPreview: this.webAdsPreview');
    });

    it('the first version is ad-free, so the default web game shows no ads', () => {
        if (AD_CONFIG.adsInStoreVersion) return;
        expect(webAdsPreviewOn({ adsInStoreVersion: AD_CONFIG.adsInStoreVersion, search: '', storage: memoryStorage() })).toBe(false);
    });
});

describe('round 79: the privacy page and checklist say how the web behaves', () => {
    it('privacy says the web has no ads and the sample is for testers', () => {
        const privacy = read('public/privacy.html');
        expect(privacy).toContain('no ads today, in the iPhone app or on the web');
        expect(privacy).toContain('Testers can turn on a card labeled as a sample ad');
        expect(privacy).toContain('whether the sample ad preview is on');
        expect(read('store/RELEASE.md')).toContain('?ads=preview');
    });

    it('no long dashes in the files this round wrote', () => {
        for (const f of ['src/monetization/web-ads-preview.js', 'public/privacy.html', 'store/RELEASE.md', 'tests/round79-web-ads-preview.test.js']) {
            expect(read(f)).not.toContain(String.fromCharCode(0x2014));
        }
    });
});
