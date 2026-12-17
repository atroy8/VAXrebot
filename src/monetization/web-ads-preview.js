// Round 79: the web game keeps the store's promise.
//
// The first App Store version ships with no ads and no purchases
// (AD_CONFIG.adsInStoreVersion false, Dec 14 2026), and the store listing
// says "Free, with no ads and no in-app purchases". The same listing links
// the web game on GitHub Pages as its marketing site. Until now that web
// game still played the labeled sample ad card between levels and showed an
// Ads section in Settings with Remove Ads and Restore purchases buttons that
// only said purchases were coming. A reviewer or a new player following the
// marketing link would see ads the listing says are not there.
//
// So on the web the sample ad and the Ads section now follow the store
// version: off while the store version has no ads, on once it does. A
// playtester can still judge the pacing on any web build by opening it once
// with ?ads=preview in the address (remembered on that device), and turn the
// preview off again with ?ads=off. Inside the iOS app this changes nothing:
// the app never uses the web sample (see pickAdProvider).

export const ADS_PREVIEW_KEY = 'vaxrebot-ads-preview';
export const ADS_PREVIEW_PARAM = 'ads';

// What the address asks for: 'preview', 'off' or null.
export function previewParam(search = '') {
    let value = null;
    try {
        value = new URLSearchParams(String(search || '')).get(ADS_PREVIEW_PARAM);
    } catch {
        value = null;
    }
    if (value === 'preview' || value === 'on') return 'preview';
    if (value === 'off') return 'off';
    return null;
}

// Whether the web game shows the sample ad and the Ads section.
// adsInStoreVersion: AD_CONFIG.adsInStoreVersion.
// search: location.search. storage: { getItem, setItem, removeItem? }.
// A missing or broken storage never throws; it only forgets the choice.
export function webAdsPreviewOn({ adsInStoreVersion = false, search = '', storage = null } = {}) {
    if (adsInStoreVersion === true) return true;
    const asked = previewParam(search);
    try {
        if (asked === 'preview') storage?.setItem(ADS_PREVIEW_KEY, '1');
        if (asked === 'off') {
            if (typeof storage?.removeItem === 'function') storage.removeItem(ADS_PREVIEW_KEY);
            else storage?.setItem(ADS_PREVIEW_KEY, '0');
        }
    } catch {
        // Storage blocked: the address still decides for this visit.
    }
    if (asked) return asked === 'preview';
    try {
        return storage?.getItem(ADS_PREVIEW_KEY) === '1';
    } catch {
        return false;
    }
}
