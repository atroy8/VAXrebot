// Round 66: the iOS app never shows placeholder ad or purchase UI.
// App Review rejects placeholder content and purchase buttons that do
// nothing (guidelines 2.1 and 3.1.1), and the web preview's "pretend owned"
// switch would give Remove Ads away for free.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { adsSettingsModel, adsContextFrom, ADS_NOTE_ON, ADS_NOTE_OFF, WEB_PURCHASE_NOTE } from '../src/monetization/ads-settings.js';
import { pickAdProvider, createNoAdProvider } from '../src/monetization/ad-provider-admob.js';
import { createWebAdProvider } from '../src/monetization/ad-provider-web.js';
import { createMonetization } from '../src/monetization/monetization.js';
import { createMemoryBackend } from '../src/save.js';
import { settingsMarkup } from '../src/ui/settings.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const nativeCap = (plugins = {}) => ({ isNativePlatform: () => true, Plugins: plugins });
const fakeAdMob = () => ({
    initialize: vi.fn(async () => {}),
    prepareInterstitial: vi.fn(async () => {}),
    showInterstitial: vi.fn(async () => {}),
    addListener: vi.fn(async () => ({ remove: () => {} })),
    trackingAuthorizationStatus: vi.fn(async () => ({ status: 'notDetermined' })),
});

describe('ad providers say what they are', () => {
    it('web sample, AdMob and none each carry a kind', () => {
        const web = createWebAdProvider();
        expect(web.kind).toBe('web');
        expect(pickAdProvider({ capacitor: undefined, web })).toBe(web);
        expect(pickAdProvider({ capacitor: nativeCap({ AdMob: fakeAdMob() }), web }).kind).toBe('admob');
        expect(pickAdProvider({ capacitor: nativeCap(), web }).kind).toBe('none');
    });

    it('a capacitor whose isNativePlatform throws counts as the browser', () => {
        const web = createWebAdProvider();
        const cap = { isNativePlatform: () => { throw new Error('bridge gone'); } };
        expect(pickAdProvider({ capacitor: cap, web })).toBe(web);
    });

    it('with no ad SDK the app finishes levels without ever showing an ad', async () => {
        const m = createMonetization({ storage: createMemoryBackend(), provider: createNoAdProvider() });
        for (let level = 0; level < 8; level++) {
            m.onLevelFinished();
            expect(await m.maybeShowInterstitial()).toBe(false);
        }
    });
});

describe('adsSettingsModel', () => {
    it('web preview keeps everything a playtester needs', () => {
        const m = adsSettingsModel({ native: false });
        expect(m).toMatchObject({ show: true, note: ADS_NOTE_ON, removeAds: true, restore: true, previewSwitch: true, purchaseNote: WEB_PURCHASE_NOTE });
        expect(adsSettingsModel({ native: false, adsRemoved: true }).note).toBe(ADS_NOTE_OFF);
    });

    it('the app never offers the preview switch or the "arrive with the App Store" line', () => {
        for (const adsLive of [false, true]) {
            for (const purchasesLive of [false, true]) {
                for (const adsRemoved of [false, true]) {
                    const m = adsSettingsModel({ native: true, adsLive, purchasesLive, adsRemoved });
                    expect(m.previewSwitch).toBe(false);
                    expect(m.purchaseNote).toBe(null);
                    // A purchase row only shows when a purchase can really happen.
                    if (!purchasesLive) expect(m.removeAds || m.restore).toBe(false);
                    // The ad line only promises ads that can really play.
                    if (m.note === ADS_NOTE_ON) expect(adsLive).toBe(true);
                }
            }
        }
    });

    it('first TestFlight build (no AdMob, no purchases): no Ads section at all', () => {
        expect(adsSettingsModel({ native: true }).show).toBe(false);
        const html = settingsMarkup({ adsRemoved: false, ads: adsSettingsModel({ native: true }) });
        expect(html).not.toContain('<h3>Ads</h3>');
        expect(html).not.toContain('Remove Ads');
        expect(html).not.toContain('preview-owned');
        // The rest of Settings is still there.
        expect(html).toContain('Privacy policy');
        expect(html).toContain('Reset progress');
    });

    it('AdMob wired, purchases not yet: the honest ad line, no dead buttons', () => {
        const ads = adsSettingsModel({ native: true, adsLive: true });
        const html = settingsMarkup({ adsRemoved: false, ads });
        expect(html).toContain(ADS_NOTE_ON);
        expect(html).not.toContain('data-act="remove-ads"');
        expect(html).not.toContain('data-act="restore"');
    });

    it('everything wired: Remove Ads and Restore; after buying, only Restore and the thank-you', () => {
        const before = settingsMarkup({ adsRemoved: false, ads: adsSettingsModel({ native: true, adsLive: true, purchasesLive: true }) });
        expect(before).toContain('data-act="remove-ads"');
        expect(before).toContain('data-act="restore"');
        expect(before).not.toContain('preview-owned');
        const after = settingsMarkup({ adsRemoved: true, ads: adsSettingsModel({ native: true, adsLive: true, purchasesLive: true, adsRemoved: true }) });
        expect(after).toContain(ADS_NOTE_OFF);
        expect(after).not.toContain('data-act="remove-ads"');
        expect(after).toContain('data-act="restore"');
    });

    it('a buyer on a build without the ad SDK still sees the thank-you line', () => {
        const m = adsSettingsModel({ native: true, adsRemoved: true });
        expect(m.show).toBe(true);
        expect(m.note).toBe(ADS_NOTE_OFF);
    });

    it('the game wires the model from the real platform and provider', () => {
        const game = read('src/game.js');
        // Round 76: a function, read on every open of Settings.\n        expect(game).toMatch(/adsContext: \(\) =>\s*adsContextFrom\(\{\s*capacitor: [^,]*window\.Capacitor[^,]*,\s*provider: this\.adProvider,/);
    });

    it('adsContextFrom only calls ads live when the AdMob SDK is really in the app', () => {
        const admob = { kind: 'admob' };
        const cap = (available) => ({ isNativePlatform: () => true, isPluginAvailable: (n) => n === 'AdMob' && available });
        expect(adsContextFrom({ capacitor: undefined, provider: { kind: 'web' } })).toEqual({ native: false, adsLive: false, purchasesLive: false, privacyOptions: false });
        // Registered but not compiled in: the first TestFlight builds.
        expect(adsContextFrom({ capacitor: cap(false), provider: admob })).toEqual({ native: true, adsLive: false, purchasesLive: false, privacyOptions: false });
        expect(adsContextFrom({ capacitor: cap(true), provider: admob })).toEqual({ native: true, adsLive: true, purchasesLive: false, privacyOptions: false });
        expect(adsContextFrom({ capacitor: cap(true), provider: admob, purchasesLive: true }).purchasesLive).toBe(true);
        // Purchases never count as live in a browser.
        expect(adsContextFrom({ capacitor: undefined, purchasesLive: true }).purchasesLive).toBe(false);
        const broken = { isNativePlatform: () => { throw new Error('x'); } };
        expect(adsContextFrom({ capacitor: broken, provider: admob }).native).toBe(false);
    });

    it('the release checklist says what the app really does without the plugins', () => {
        const release = read('store/RELEASE.md');
        expect(release).not.toContain('only show the line "Purchases arrive with the App Store version."');
        expect(release).toContain('Settings has no Ads section');
    });

    it('no em dashes in tonight\'s files', () => {
        for (const f of ['src/monetization/ads-settings.js', 'tests/round66-app-store-ads-settings.test.js']) {
            expect(read(f)).not.toContain(String.fromCharCode(0x2014));
        }
    });
});

// The shop sheet was the last panel drawn with emoji; it now uses the same
// line icons and gold coin as the rest of the game.
import { SHOP_ICONS, shopIcon, FALLBACK_ICON, COIN } from '../src/ui/shop-icons.js';
import { POWER_UP_IDS } from '../src/economy.js';
import { UPGRADES } from '../src/config/upgrades.js';
import { upgradesMarkup } from '../src/ui/meta-panels.js';

const EMOJI = /\p{Extended_Pictographic}/u;

describe('shop sheet without emoji (round 66)', () => {
    it('every power-up and Field kit upgrade has its own drawn icon', () => {
        const ids = [...POWER_UP_IDS, ...UPGRADES.map((u) => u.id)];
        for (const id of ids) {
            expect(SHOP_ICONS[id], id).toBeTruthy();
            expect(shopIcon(id)).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
            expect(shopIcon(id)).not.toMatch(EMOJI);
        }
        expect(new Set(ids.map(shopIcon)).size).toBe(ids.length);
        expect(shopIcon('nope')).toBe(FALLBACK_ICON);
    });

    it('the power-up shop renders no emoji, uses the coin, and keeps the button beside the card on phones', () => {
        const src = read('src/ui/shop.js');
        const markup = src.slice(src.indexOf('export function renderShop'));
        expect(markup).not.toMatch(EMOJI);
        expect(markup).toContain('${shopIcon(id)}');
        expect(markup).toContain('${COIN}${p.cost} gold');
        expect(src).not.toContain('.powerup-shop .shop-buy { width: 100%');
        expect(src).toMatch(/\.powerup-shop \.shop-buy \{\s*flex: 0 0 auto;[^}]*min-height: 48px;/s);
    });

    it('Field kit cards show drawn icons and the coin, and stay tappable', () => {
        const html = upgradesMarkup({ funding: 160, owned: ['coldChain'] });
        expect(html).not.toMatch(EMOJI);
        expect(html).toContain(COIN);
        expect(html).toContain('aria-label="Buy Mentor on call for 150 gold"');
        expect(read('src/ui/meta.css')).toMatch(/\.upgrade-buy \{[^}]*min-height: 48px;/s);
    });
});
