// Probe only: opens levels with the Key open and saves a picture of each at
// the smallest and largest iPhone sizes (like scripts/measure-webs.mjs).
// Options: STORE_URL, SHOOT_LEVELS (comma list), SHOOT_OUT (folder).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { craftSave, SEEN_FLAGS } from './store-screenshots.mjs';

const SIZES = {
    se: { width: 375, height: 667, scale: 2, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
    max: { width: 440, height: 956, scale: 3, insets: { top: 62, bottom: 34, left: 0, right: 0 } },
};
async function loadPlaywright() {
    try { return await import('playwright'); } catch { return createRequire(resolve(process.env.PLAYWRIGHT_FROM || '/home/claude/x.js'))('playwright'); }
}
const { chromium } = await loadPlaywright();
const url = process.env.STORE_URL || 'http://localhost:4320/';
const out = process.env.SHOOT_OUT || 'shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const name of (process.env.SHOOT_SIZES || 'se,max').split(',')) {
    const size = SIZES[name];
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    try { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: size.insets }); } catch {}
    const save = craftSave();
    for (const p of ['mizuho', 'hanabi', 'tsukimi', 'kumoji', 'sango', 'yukimi', 'hotaru', 'kaminari']) for (let i = 1; i <= 10; i++) save.levels[`${p}-${i}`] = { stars: 3, completed: true, bestDeaths: 0, standardClear: true };
    await page.addInitScript(({ save, flags }) => {
        localStorage.setItem('vaxrebot-save-v1', JSON.stringify(save));
        for (const key of flags) localStorage.setItem(key, '1');
        localStorage.setItem('vaxrebot-onboarded', 'true');
    }, { save, flags: SEEN_FLAGS });
    await page.goto(url);
    await page.waitForFunction(() => window.game && document.querySelector('.globe-home'), null, { timeout: 30000 });
    if (process.env.SHOOT_HOME === '1') {
        const shot = async (label) => { await page.waitForTimeout(2600); await page.screenshot({ path: `${out}/${name}-home-${label}.png` }); console.log(JSON.stringify({ size: name, home: label })); };
        try {
            await page.waitForTimeout(2500);
            await page.screenshot({ path: `${out}/${name}-home-title.png` });
            const g = (fn) => page.evaluate(fn);
            await g(() => document.querySelector('#welcome-screen').__globe.leaveTitle?.());
            await shot('start');
            for (const si of [0, 1, 2]) { await page.evaluate((i) => document.querySelector('#welcome-screen').__globe.flyToSystem(i), si); await shot(`system-${si}`); }
            for (const pi of (process.env.SHOOT_PLANETS || '0,3,5,6').split(',').map(Number)) {
                await page.evaluate((i) => document.querySelector('#welcome-screen').__globe.flyToPlanet(i), pi);
                await shot(`planet-${pi}`);
                const perf = await page.evaluate(() => new Promise((done) => {
                    let n = 0; const t0 = performance.now();
                    const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else done(n / ((performance.now() - t0) / 1000)); };
                    requestAnimationFrame(f);
                }).then((fps) => {
                    const g = document.querySelector('#welcome-screen').__globe;
                    let verts = 0, inst = 0;
                    for (const p of g.planets) p.orbitGroup.traverse((o) => { if (o.isMesh && o.geometry?.attributes?.position) { const c = o.geometry.attributes.position.count; verts += o.isInstancedMesh ? c * o.count : c; if (o.isInstancedMesh) inst++; } });
                    return { fps: Math.round(fps), verts, inst };
                }));
                console.log(JSON.stringify({ size: name, perf: `planet-${pi}`, ...perf }));
            }
            await page.evaluate(() => document.querySelector('#welcome-screen').__globe.flyToGalaxy()); await shot('galaxy');
        } catch (err) { console.log(JSON.stringify({ size: name, home: 'error', error: String(err).slice(0, 300) })); }
    }
    for (const id of (process.env.SHOOT_LEVELS || 'mizuho-1').split(',').filter(Boolean)) {
        try {
            await page.evaluate((lid) => window.game.selectLevel(lid), id);
            await page.waitForTimeout(1400);
            await page.getByRole('button', { name: /^Begin Containment/ }).filter({ visible: true }).first().tap({ force: true, timeout: 6000 });
            await page.waitForFunction(() => window.game.view && window.game.view.physicsSettled && window.game.gameState && window.game.gameState.day === 1, null, { timeout: 20000 });
            await page.waitForTimeout(2500);
            if (process.env.SHOOT_KEY !== '0') {
                await page.locator('.legend-toggle').first().tap({ force: true });
                await page.waitForTimeout(1500);
            }
            const text = await page.evaluate(() => [...document.querySelectorAll('.network-legend .legend-item')].map((e) => e.textContent).join(' | '));
            console.log(JSON.stringify({ size: name, id, key: text }));
            await page.screenshot({ path: `${out}/${name}-${id}${process.env.SHOOT_KEY === '0' ? '' : '-key'}.png` });
            if (process.env.SHOOT_KEY !== '0') await page.locator('.legend-toggle').first().tap({ force: true });
            await page.evaluate(() => window.game.showScreen && window.game.showScreen('welcome'));
        } catch (err) {
            console.log(JSON.stringify({ size: name, id, error: String(err).slice(0, 200) }));
        }
    }
    await context.close();
}
await browser.close();
