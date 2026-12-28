// What the Ads section of Settings shows, as pure data (round 66).
//
// The web preview and the iOS app need different things:
//
// - Web preview (GitHub Pages, the nightly artifacts): a labeled sample ad
//   plays between levels, Remove Ads and Restore explain that purchases come
//   with the App Store version, and a "Preview: pretend Remove Ads is owned"
//   switch lets a playtester try both sides of the pacing.
// - iOS app: App Review rejects placeholder content and purchase buttons that
//   do nothing (guidelines 2.1 and 3.1.1), and a free "pretend owned" switch
//   would give Remove Ads away. So inside the app a row only shows when it
//   works: Remove Ads and Restore only once a purchase provider is wired
//   (roadmap item 12), the ad line only once real ads can play (item 11),
//   and the whole section is left out while neither is true, as in the first
//   TestFlight builds.

export const ADS_NOTE_ON = 'A short ad may play between levels, never during one.';
export const ADS_NOTE_OFF = 'Ads are off. Thanks for supporting Galactic Outbreak.';
export const WEB_PURCHASE_NOTE = 'Purchases arrive with the App Store version.';

// native: running inside the iOS app (Capacitor).
// adsLive: a real ad network is wired (the AdMob provider, not the web sample).
// purchasesLive: a purchase provider can sell and restore Remove Ads.
// adsRemoved: the player owns Remove Ads (or the web preview pretends so).
// privacyOptions: Google's consent tool says this player must be able to
//   change their ad consent (round 76), so the app offers "Ad privacy choices".
// webPreview: on the web, whether the sample ad and this section show at all
//   (round 79, src/monetization/web-ads-preview.js). Off while the store
//   version has no ads, unless a playtester opened the game with ?ads=preview.
export function adsSettingsModel({ native = false, adsLive = false, purchasesLive = false, adsRemoved = false, privacyOptions = false, webPreview = true } = {}) {
    if (!native && webPreview === false) {
        return { show: false, note: null, removeAds: false, restore: false, previewSwitch: false, purchaseNote: null, privacyOptions: false };
    }
    if (!native) {
        return {
            show: true,
            note: adsRemoved ? ADS_NOTE_OFF : ADS_NOTE_ON,
            removeAds: true,
            restore: true,
            previewSwitch: true,
            purchaseNote: WEB_PURCHASE_NOTE,
            privacyOptions: false,
        };
    }
    const removeAds = purchasesLive && !adsRemoved;
    const restore = purchasesLive;
    // An owned Remove Ads always earns its thank-you line, even if the ad SDK
    // is missing in this build, so a buyer never wonders where it went.
    const note = adsRemoved ? ADS_NOTE_OFF : adsLive ? ADS_NOTE_ON : null;
    // The row reopens Google's form, so it only shows while ads can play.
    const privacy = adsLive && !adsRemoved && privacyOptions === true;
    return {
        show: Boolean(note || removeAds || restore || privacy),
        note,
        removeAds,
        restore,
        previewSwitch: false,
        purchaseNote: null,
        privacyOptions: privacy,
    };
}

// Reads the context for adsSettingsModel from the Capacitor bridge.
// native-shell.js registers AdMob even before its SDK is in the app (its
// calls then fail quietly), so the provider alone cannot say whether ads are
// live: isPluginAvailable asks the native side whether the plugin is really
// compiled in.
// webPreview (round 79) is passed through when given, for the web Ads section.
export function adsContextFrom({ capacitor, provider, purchasesLive = false, webPreview } = {}) {
    let native = false;
    let sdk = false;
    try {
        native = typeof capacitor?.isNativePlatform === 'function' && capacitor.isNativePlatform() === true;
        sdk = native && typeof capacitor.isPluginAvailable === 'function' && capacitor.isPluginAvailable('AdMob') === true;
    } catch {
        native = false;
        sdk = false;
    }
    const adsLive = native && sdk && provider?.kind === 'admob';
    const context = {
        native,
        adsLive,
        purchasesLive: native && purchasesLive === true,
        privacyOptions: adsLive && provider?.privacyOptionsRequired === true,
    };
    if (webPreview !== undefined) context.webPreview = webPreview === true;
    return context;
}
