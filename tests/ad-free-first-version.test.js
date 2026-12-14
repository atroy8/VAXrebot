// The first App Store version ships with no ads and no purchases (Adam's
// choice, Dec 14 2026). These checks keep the code, the listing and the
// privacy answers in step with AD_CONFIG.adsInStoreVersion, so turning ads on
// later means changing all of them together.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { AD_CONFIG } from '../src/config/ads.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const deps = { ...pkg.dependencies, ...pkg.devDependencies };

describe('ad-free first version', () => {
    it('the flag and the installed plugins agree', () => {
        const hasAdmob = Object.keys(deps).some((d) => /admob/i.test(d));
        const hasPurchases = Object.keys(deps).some((d) => /revenuecat|purchases|in-app|iap/i.test(d));
        if (!AD_CONFIG.adsInStoreVersion) {
            expect(hasAdmob).toBe(false);
            expect(hasPurchases).toBe(false);
        }
    });

    it('the privacy label answer, the age rating and the checklist say no ads', () => {
        if (AD_CONFIG.adsInStoreVersion) return;
        expect(read('store/app-privacy.md')).toContain('adsInStoreVersion: false');
        expect(read('store/app-privacy.md')).toContain('Data Not Collected');
        expect(read('store/age-rating.md')).toMatch(/Advertising \(if asked\) \| No/);
        expect(read('store/RELEASE.md')).toContain('The first version ships with no ads and no purchases');
        expect(read('store/listing/description.txt')).not.toMatch(/Remove Ads/);
    });

    it('no long dashes in the files this change wrote', () => {
        for (const f of ['store/app-privacy.md', 'store/RELEASE.md', 'store/age-rating.md', 'store/categories.md',
            'store/listing/review-notes.txt', 'store/listing/description.txt', 'public/privacy.html', 'public/support.html',
            'tests/ad-free-first-version.test.js']) {
            expect(read(f)).not.toContain(String.fromCharCode(0x2014));
        }
    });
});
