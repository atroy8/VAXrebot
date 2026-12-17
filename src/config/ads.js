// Ad settings for the App Store build (roadmap item 11).
//
// The interstitial unit below is Google's public TEST unit for iOS. It always
// serves a labeled test ad and is safe to ship in TestFlight builds. Before
// the App Store release, replace it with the real unit from the AdMob console
// (Apps > VAXrebot > Ad units) and set isTesting to false.
//
// Choices made for a family-friendly educational game:
// - maxAdContentRating 'G': only ads suitable for general audiences.
// - requestTracking false: the game never shows Apple's tracking prompt, so
//   every ad is non-personalized (npa). This keeps the App Store privacy label
//   simple. Flip it to true later if personalized ads are worth the prompt.
//   With it on, the prompt comes after Google's consent message (round 77)
//   and only for a player who allowed ads.
// - requestConsent true (round 76): before any ad is requested, Google's
//   User Messaging Platform (UMP) is asked whether this player needs a
//   consent message (EEA, UK, Switzerland and some US states). If one is
//   needed, Google's own form is shown once; if consent is refused or the
//   form cannot load, no ad is ever requested. The message itself is set up
//   in the AdMob console (Privacy and messaging), see store/RELEASE.md.

export const ADMOB_TEST_INTERSTITIAL_IOS = 'ca-app-pub-3940256099942544/4411468910';

export const AD_CONFIG = Object.freeze({
    // The first App Store version ships with no ads and no purchases (Adam's
    // choice, Dec 14 2026). The ad and Remove Ads code stays in the repo and
    // stays dormant: without the AdMob plugin no ad is ever requested and
    // Settings shows no Ads section. Set this to true in the update that
    // installs the plugin and wires Remove Ads; the store listing, review
    // notes and privacy pages are tested against it.
    adsInStoreVersion: false,
    interstitialIdIos: ADMOB_TEST_INTERSTITIAL_IOS,
    isTesting: true,
    maxAdContentRating: 'General',
    tagForChildDirectedTreatment: false,
    requestTracking: false,
    requestConsent: true,
    // If the native ad has not closed or failed after this long, the game
    // moves on anyway so leaving the results screen can never get stuck.
    showTimeoutMs: 45000,
    loadTimeoutMs: 8000,
    // The consent check and form are Google's network calls and native
    // screens. If either stalls, the game goes on without ads.
    consentTimeoutMs: 10000,
    consentFormTimeoutMs: 120000,
});
