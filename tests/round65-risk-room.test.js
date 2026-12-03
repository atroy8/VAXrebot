import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { generateSmallWeb } from '../src/sim/network.js';
import { mulberry32 } from '../src/sim/balance.js';
import { settleLayout, layoutForAspect, linesUnderPeople, untangleLines, LAYOUT } from '../src/ui/force-layout.js';
import { layoutForPersonScale, TOKEN_RIM } from '../src/ui/web3d.js';
import { RISK_ROOM, riskLineNeed, ringOrder, RING_ORDER_2D, makeRiskRoom, shortRiskPairs, riskKey, newRiskLine } from '../src/ui/risk-room.js';

// Round 65 playtest: on Shell Shore Market District (sango-3) the carrier's
// three red lines were hidden under its red pulse ring, because people sat
// almost face to face. A sweep of all 80 level starts at 390x844 found 145 of
// 506 red lines with under a quarter face-width left to see.

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const view = src('src/ui/network-view-3d.js');

const at = (x, y, extra = {}) => ({ pos: { x, y, z: 0 }, vel: { x: 0, y: 0, z: 0 }, ...extra });
const dist = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
// A roomy phone-shaped layout space for the hand-made cases.
const P = layoutForPersonScale(layoutForAspect(0.57), 1);

function disc(n) {
    const g = Math.PI * (3 - Math.sqrt(5));
    const R = 3 + Math.sqrt(n) * 1.2;
    return Array.from({ length: n }, (_, i) => {
        const r = R * Math.sqrt((i + 0.5) / n);
        return at(Math.cos(g * i) * r, Math.sin(g * i) * r);
    });
}

// A settled, untangled web with a few sick people, like a level start.
function levelWeb(type, n, seed, scale) {
    const PS = layoutForPersonScale(layoutForAspect(0.57), scale);
    const { links } = generateSmallWeb(type, n, mulberry32(seed * 17 + n));
    const objs = disc(n);
    const pairs = links.filter((l) => l.source !== l.target).map((l) => [objs[l.source], objs[l.target]]);
    settleLayout(objs, pairs, { maxSteps: 400, P: PS });
    untangleLines(objs, pairs, PS);
    const rng = mulberry32(seed + 99);
    const sick = new Set();
    while (sick.size < Math.max(1, Math.round(n / 8))) sick.add(objs[Math.floor(rng() * n)]);
    const red = [];
    for (const [a, b] of pairs) {
        if (sick.has(a) && !sick.has(b)) red.push([a, b]);
        else if (sick.has(b) && !sick.has(a)) red.push([b, a]);
    }
    return { objs, pairs, red, P: PS, need: riskLineNeed(scale) };
}

describe('round 65: every red line can be seen', () => {
    it('a red line needs two face rims plus about 24 px of line between them', () => {
        expect(RISK_ROOM.rim).toBe(TOKEN_RIM);
        expect(riskLineNeed(1)).toBeCloseTo(2 * TOKEN_RIM + RISK_ROOM.show, 9);
        expect(riskLineNeed(2)).toBeCloseTo(2 * riskLineNeed(1), 9);
        // Never smaller than at scale 1.
        expect(riskLineNeed(0.5)).toBeCloseTo(riskLineNeed(1), 9);
        // 0.6 face-widths is about 24 px at the 40 px a face-width gets on a 390 px phone.
        expect(RISK_ROOM.show * 40).toBeGreaterThanOrEqual(20);
    });

    it('in 2D the sick ring and the crown halo draw under the lines; in 3D the pulse stays on top', () => {
        expect(ringOrder(false)).toEqual({ pulse: RING_ORDER_2D, halo: RING_ORDER_2D });
        expect(RING_ORDER_2D).toBeLessThan(-1); // the line mesh draws at -1
        expect(view).toMatch(/this\.linkMesh\.renderOrder = -1;/);
        expect(ringOrder(true, 6)).toEqual({ pulse: 6, halo: 0 });
        expect(view).toMatch(/pulse\.renderOrder = ringOrder\(this\.is3d, PULSE_RENDER_ORDER\)\.pulse;/);
        expect(view).toMatch(/halo\.renderOrder = ringOrder\(this\.is3d, PULSE_RENDER_ORDER\)\.halo;/);
        // Switching views reorders the rings people already have.
        const look = view.slice(view.indexOf('applyModeLook() {'), view.indexOf('setViewMode(mode) {'));
        expect(look).toMatch(/o\.pulse\.renderOrder = order\.pulse/);
        expect(look).toMatch(/o\.halo\.renderOrder = order\.halo/);
    });

    it('moves the person at risk away from the sick person along the line', () => {
        const sick = at(0, 0);
        const risk = at(1.3, 0);
        const objs = [sick, risk];
        const red = [[sick, risk]];
        const need = riskLineNeed(1);
        expect(shortRiskPairs(red, need)).toHaveLength(1);
        expect(makeRiskRoom(objs, [[sick, risk]], red, P, { need })).toBeGreaterThan(0);
        expect(dist(sick, risk)).toBeGreaterThanOrEqual(need - 1e-9);
        expect(sick.pos).toMatchObject({ x: 0, y: 0 });
        expect(risk.pos.y).toBeCloseTo(0, 9); // straight out along the line
        expect(shortRiskPairs(red, need)).toHaveLength(0);
    });

    it('a held person stays under the finger: the other end moves, or nobody', () => {
        const need = riskLineNeed(1);
        const sick = at(0, 0);
        const risk = at(1.3, 0, { pinned: true });
        makeRiskRoom([sick, risk], [[sick, risk]], [[sick, risk]], P, { need });
        expect(risk.pos).toMatchObject({ x: 1.3, y: 0 });
        expect(dist(sick, risk)).toBeGreaterThanOrEqual(need - 1e-9);

        const a = at(0, 0, { pinned: true });
        const b = at(1.3, 0, { pinned: true });
        expect(makeRiskRoom([a, b], [[a, b]], [[a, b]], P, { need })).toBe(0);
        expect(b.pos).toMatchObject({ x: 1.3, y: 0 });
    });

    it('goes round someone in the way instead of pushing into them', () => {
        const need = riskLineNeed(1);
        const sick = at(0, 0);
        const risk = at(1.3, 0);
        const blocker = at(need, 0);
        const objs = [sick, risk, blocker];
        makeRiskRoom(objs, [[sick, risk]], [[sick, risk]], P, { need });
        expect(dist(sick, risk)).toBeGreaterThanOrEqual(need - 1e-9);
        expect(dist(risk, blocker)).toBeGreaterThanOrEqual(P.collideDist - 1e-9);
        expect(blocker.pos).toMatchObject({ x: need, y: 0 });
    });

    it('does nothing when every red line is long enough, or there are none', () => {
        const sick = at(0, 0);
        const risk = at(4, 0);
        expect(makeRiskRoom([sick, risk], [[sick, risk]], [[sick, risk]], P, { need: riskLineNeed(1) })).toBe(0);
        expect(risk.pos.x).toBe(4);
        expect(makeRiskRoom([sick, risk], [[sick, risk]], [], P, { need: riskLineNeed(1) })).toBe(0);
    });

    it('level-like webs: most short red lines get room, and the web never gets more tangled or leaves the screen', () => {
        let shortBefore = 0;
        let shortAfter = 0;
        let webs = 0;
        for (const type of ['scale-free', 'small-world', 'random']) {
            for (const n of [10, 16, 24]) {
                for (let seed = 0; seed < 6; seed++) {
                    // People grow to about twice their base size on a phone.
                    const w = levelWeb(type, n, seed, 2);
                    const tangles = linesUnderPeople(w.objs, w.pairs, w.P.edgeClear);
                    shortBefore += shortRiskPairs(w.red, w.need).length;
                    makeRiskRoom(w.objs, w.pairs, w.red, w.P, { need: w.need });
                    shortAfter += shortRiskPairs(w.red, w.need).length;
                    expect(linesUnderPeople(w.objs, w.pairs, w.P.edgeClear)).toBeLessThanOrEqual(tangles);
                    const rx = w.P.maxRadius / w.P.scaleX;
                    const ry = w.P.maxRadius / w.P.scaleY;
                    for (const o of w.objs) expect(Math.hypot(o.pos.x / rx, o.pos.y / ry)).toBeLessThanOrEqual(1);
                    webs++;
                }
            }
        }
        expect(webs).toBe(54);
        expect(shortBefore).toBeGreaterThan(10);
        expect(shortAfter).toBeLessThanOrEqual(shortBefore * 0.5);
    });

    it('is deterministic and quick on the biggest webs', () => {
        const run = () => {
            const w = levelWeb('scale-free', 32, 4, 2.4);
            const t0 = performance.now();
            makeRiskRoom(w.objs, w.pairs, w.red, w.P, { need: w.need });
            return { ms: performance.now() - t0, pos: w.objs.map((o) => [o.pos.x, o.pos.y]) };
        };
        const a = run();
        const b = run();
        expect(a.pos).toEqual(b.pos);
        expect(a.ms).toBeLessThan(250);
    });

    it('notices a line that turns red, not one that stops being red', () => {
        const a = { node: { id: 3 } };
        const b = { node: { id: 7 } };
        expect(riskKey(a, b)).toBe(riskKey(b, a));
        const seen = new Set([riskKey(a, b)]);
        expect(newRiskLine(seen, new Set())).toBe(false); // a cut or a vaccine
        expect(newRiskLine(seen, new Set([riskKey(a, b)]))).toBe(false);
        expect(newRiskLine(seen, new Set([riskKey(a, b), riskKey(a, { node: { id: 9 } })]))).toBe(true);
    });

    it('the view makes room at level start and when a line turns red, in 2D, never mid-touch or after a cut', () => {
        expect(view).toMatch(/import \{[^}]*makeRiskRoom[^}]*\} from '\.\/risk-room\.js'/);
        const arrange = view.slice(view.indexOf('arrange(isInitial) {'), view.indexOf('rebuildLinks() {'));
        expect(arrange).toMatch(/if \(!this\.is3d\) this\.makeRiskRoom\(this\.layoutObjs\(\), this\.layoutPairs\(\)\);/);
        expect(view).toMatch(/if \(this\.riskRoomPending && this\.physicsSettled && !this\.is3d && !this\.grabbed\) this\.startRiskGlide\(\);/);
        expect(view).toMatch(/newRiskLine\(this\._riskSeen, redNow\)\)\) this\.riskRoomPending = true;/);
        // The switch back to 2D glides lines clear and red lines roomy together.
        const glide = view.slice(view.indexOf('startUntangleGlide() {'), view.indexOf('riskPairsNow('));
        expect(glide).toMatch(/this\.makeRiskRoom\(ghosts, pairs, byObj\)/);
        // A cut never asks for room (round 32: the next line stays put).
        const sever = view.slice(view.indexOf('A link was severed'), view.indexOf('this.lastLinkKey = linkKey;'));
        expect(sever).not.toMatch(/riskRoom|RiskGlide/);
        // In 3D nothing moves.
        const make = view.slice(view.indexOf('makeRiskRoom(objs, pairs, map = null) {'), view.indexOf('startRiskGlide() {'));
        expect(make).toMatch(/if \(this\.is3d\) return 0;/);
    });

    it('uses no em dashes in the new code', () => {
        const dash = String.fromCharCode(0x2014);
        expect(src('src/ui/risk-room.js')).not.toContain(dash);
        expect(src('tests/round65-risk-room.test.js')).not.toContain(dash);
    });
});
