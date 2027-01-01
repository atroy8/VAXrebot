// npm run measure:webs: how much room each level's web gets on the smallest
// and largest iPhones the game supports. Drives a preview that is already
// running (like scripts/store-screenshots.mjs) and prints one JSON line per
// level and size:
//   cover   share of the web's room the people span (width x height)
//   gapPx   smallest gap between two faces, in CSS px
//   linkPx  shortest visible stretch of a line (between the two faces)
//   faceP   face width in CSS px
// Options: STORE_URL, MEASURE_SIZES (se,max), MEASURE_LEVELS (comma list).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { craftSave, SEEN_FLAGS } from './store-screenshots.mjs';

const SIZES = {
    se: { width: 375, height: 667, scale: 2, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
    max: { width: 440, height: 956, scale: 3, insets: { top: 62, bottom: 34, left: 0, right: 0 } },
};

async function loadPlaywright() {
    try {
        return await import('playwright');
    } catch {
        return createRequire(resolve(process.env.PLAYWRIGHT_FROM || '/home/claude/x.js'))('playwright');
    }
}

const { chromium } = await loadPlaywright();
const url = process.env.STORE_URL || 'http://localhost:4320/';
const browser = await chromium.launch();
for (const name of (process.env.MEASURE_SIZES || 'se,max').split(',')) {
    const size = SIZES[name];
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    try {
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: size.insets });
    } catch {}
    const save = craftSave();
    for (const p of ['kumoji', 'sango', 'yukimi', 'hotaru', 'kaminari']) for (let i = 1; i <= 10; i++) save.levels[`${p}-${i}`] = { stars: 3, completed: true, bestDeaths: 0, standardClear: true };
    await page.addInitScript(({ save, flags }) => {
        localStorage.setItem('vaxrebot-save-v1', JSON.stringify(save));
        for (const key of flags) localStorage.setItem(key, '1');
        localStorage.setItem('vaxrebot-onboarded', 'true');
    }, { save, flags: SEEN_FLAGS });
    await page.goto(url);
    await page.waitForFunction(() => window.game && document.querySelector('.globe-home'), null, { timeout: 30000 });
    const ids = process.env.MEASURE_LEVELS ? process.env.MEASURE_LEVELS.split(',') : await page.evaluate(() => window.__levelIds || null);
    const levelIds = ids || (await import('../src/config/levels.js')).LEVELS.map((l) => l.id);
    for (const id of levelIds) {
        try {
            await page.evaluate((lid) => window.game.selectLevel(lid), id);
            await page.waitForTimeout(1400);
            await page.getByRole('button', { name: /^Begin Containment/ }).filter({ visible: true }).first().tap({ force: true, timeout: 6000 });
            await page.waitForFunction(() => window.game.view && window.game.view.physicsSettled && window.game.gameState && window.game.gameState.day === 1, null, { timeout: 20000 });
            await page.waitForTimeout(3000);
            const m = await page.evaluate(() => {
                const v = window.game.view;
                const rect = v.container.getBoundingClientRect();
                const objs = [...v.nodeObjs.values()].filter((o) => !o.boxed);
                const pts = objs.map((o) => v.screenPoint(o.pos));
                const a = objs[0];
                const p0 = v.screenPoint(a.pos);
                const faceWorld = 1.15 * v.personScale;
                const p1 = v.screenPoint({ x: a.pos.x + faceWorld / 2, y: a.pos.y, z: a.pos.z });
                const face = 2 * Math.abs(p1.x - p0.x);
                let gap = Infinity;
                let worst = null;
                for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
                    const g = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) - face;
                    if (g < gap) { gap = g; worst = [objs[i], objs[j]]; }
                }
                const wd = worst ? Math.hypot(worst[0].pos.x - worst[1].pos.x, worst[0].pos.y - worst[1].pos.y) / faceWorld : 0;
                const why = worst ? { wd: +wd.toFixed(2), z: [+(worst[0].pos.z || 0).toFixed(2), +(worst[1].pos.z || 0).toFixed(2)], glide: [!!worst[0].glideTo, !!worst[1].glideTo], pin: [!!worst[0].pinned, !!worst[1].pinned], st: [worst[0].node.state, worst[1].node.state], alpha: +(v.alpha || 0).toFixed(3), fill: v._roomFill, is3d: v.is3d, settled: v.physicsSettled } : null;
                const index = new Map(objs.map((o, i) => [o, i]));
                const lens = [];
                for (const [x, y] of v.layoutPairs()) {
                    const p = pts[index.get(x)], q = pts[index.get(y)];
                    lens.push(Math.hypot(p.x - q.x, p.y - q.y) - face);
                }
                lens.sort((s, t) => s - t);
                const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
                const top = rect.top + rect.height * v.topReserve(), bottom = rect.bottom - rect.height * v.bottomReserve();
                const coverW = (Math.max(...xs) - Math.min(...xs) + face) / rect.width;
                const coverH = (Math.max(...ys) - Math.min(...ys) + face) / (bottom - top);
                return { n: objs.length, w: Math.round(rect.width), h: Math.round(rect.height), face: Math.round(face), gapPx: Math.round(gap), linkPx: Math.round(lens[0] ?? 0), linkMedPx: Math.round(lens[Math.floor(lens.length / 2)] ?? 0), coverW: +coverW.toFixed(2), coverH: +coverH.toFixed(2), why };
            });
            console.log(JSON.stringify({ size: name, id, ...m }));
        } catch (e) {
            console.log(JSON.stringify({ size: name, id, error: String(e).slice(0, 120) }));
        }
        await page.evaluate(() => window.game.leaveLevel?.() || window.game.showScreen?.('level-select')).catch(() => {});
        await page.goto(url);
        await page.waitForFunction(() => window.game && document.querySelector('.globe-home'), null, { timeout: 30000 });
    }
    await context.close();
}
await browser.close();
