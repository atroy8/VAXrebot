// Round 65: every red line shows.
//
// Playtest at 390x844 on Shell Shore Market District (sango-3): the sick
// carrier's three red lines could not be seen at all. People can sit about
// 1.3 face-widths apart (centre to centre) once they grow to 44 px, so a line
// between two neighbours was only a few px long, and the sick person's red
// pulse ring, drawn on top of everything, covered those few px. R read 3.0
// with no red line in sight. A sweep of all 80 level starts found 145 of 506
// red lines (29%, on 64 levels) with less than a quarter of a face-width of
// line left to see.
//
// Two fixes, both for the flat 2D web:
// 1. Rings under lines: the sick pulse ring and the crown or star halo draw
//    before the lines, so a red line runs over the ring to the face instead of
//    vanishing under it (ringOrder).
// 2. Room for red lines: when a line turns red and is too short to read, the
//    person at risk glides a little away from the sick person along the line,
//    into free room (makeRiskRoom). Only when a line newly turns red or the
//    level opens, never after a cut, so a line you aim at stays under your
//    thumb (round 32).
//
// Pure math on { pos, pinned } objects, like force-layout.js, so it is unit
// tested without WebGL (tests/round65-risk-room.test.js).

import { pointSegment, untangleLines } from './force-layout.js';

// Distances in face-widths at person scale 1 (a face token reaches 0.575
// from its centre, see TOKEN_RIM in web3d.js). `show` is the red line left
// between the two faces: about 24 px on a 390 px phone.
export const RISK_ROOM = Object.freeze({
    rim: 0.575,
    show: 0.6,
    // Directions tried, in radians off the line, nearest first: all the way
    // round the sick person in 20 degree steps, since a crowded web often
    // has room only on the far side.
    turns: [0, ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((k) => [k, -k].map((t) => (t * Math.PI) / 9)), Math.PI],
    // Extra lengths tried beyond the minimum, as factors of it.
    stretch: [1, 1.15, 1.3],
    // The mover's other lines may grow by at most this many `need`s in all,
    // so nobody is flung across the web.
    maxPull: 1.5,
    rounds: 4,
    relaxSteps: 60,
});

// Centre-to-centre distance a red line needs between its two people.
export function riskLineNeed(scale = 1, R = RISK_ROOM) {
    return (2 * R.rim + R.show) * Math.max(1, scale);
}

// Draw order for the rings around a person. In 3D the pulse ring stays on
// top of everything (round 16: a sick person shows through the crowd). In 2D
// nothing is in front of anyone, so both rings go under the lines (-1) and
// the faces (0), and a red line reaches the sick face over its ring.
export const RING_ORDER_2D = -2;
export function ringOrder(is3d, pulse3d = 6) {
    return is3d ? { pulse: pulse3d, halo: 0 } : { pulse: RING_ORDER_2D, halo: RING_ORDER_2D };
}

// Red lines shorter than `need`, as [sick, at risk] pairs.
export function shortRiskPairs(riskPairs, need) {
    return riskPairs.filter(([a, b]) => Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y) < need - 1e-6);
}

// How many lines run under o (o not an end), or o's own lines run under
// someone else. Same rule as round 54's untangle, so a move here never
// tangles the web it cleaned.
function clashesOf(o, objs, pairs, clear) {
    if (!clear) return 0;
    let n = 0;
    const under = (p, a, b) => {
        if (p === a || p === b) return false;
        const { d, u } = pointSegment(p.pos, a.pos, b.pos);
        return d < clear && u > 0 && u < 1;
    };
    for (const [a, b] of pairs) {
        if (under(o, a, b)) n++;
        if (a === o || b === o) for (const q of objs) if (under(q, a, b)) n++;
    }
    return n;
}

// Move people at risk away from the sick person until every red line is at
// least `need` long, where there is room. Nobody is pushed into anyone else
// (P.collideDist), out of the screen-shaped ellipse (P.maxRadius stretched by
// P.scaleX and P.scaleY), into more line clashes, or so that another red line
// gets shorter than `need`. A pinned person (held by a finger) stays; then the
// other end may move instead, unless it is pinned too.
//   objs       every person on the web (not those in the care box)
//   pairs      every live line as [a, b]
//   riskPairs  the red lines as [sick, at risk]
// Returns the number of moves made. Deterministic.
export function makeRiskRoom(objs, pairs, riskPairs, P, { need, R = RISK_ROOM } = {}) {
    if (!(need > 0) || !riskPairs.length) return 0;
    const sx = P.scaleX ?? 1;
    const sy = P.scaleY ?? 1;
    const rx = (P.maxRadius ?? 15) / sx;
    const ry = (P.maxRadius ?? 15) / sy;
    const collide = P.collideDist ?? 0;
    const clear = P.edgeClear ?? 0;
    // A person's red lines, so a move never shortens another one.
    const redOf = new Map();
    for (const pr of riskPairs) {
        for (const o of pr) {
            if (!redOf.has(o)) redOf.set(o, []);
            redOf.get(o).push(pr);
        }
    }
    const pull = (o) => {
        let s = 0;
        for (const [a, b] of pairs) if (a === o || b === o) s += Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);
        return s;
    };
    const roomy = (o, x, y) => {
        if (Math.hypot(x / rx, y / ry) > 0.98) return false;
        for (const q of objs) if (q !== o && Math.hypot(q.pos.x - x, q.pos.y - y) < collide) return false;
        for (const [a, b] of redOf.get(o) || []) {
            const other = a === o ? b : a;
            if (Math.hypot(other.pos.x - x, other.pos.y - y) < need - 1e-6) return false;
        }
        return true;
    };
    let moves = 0;
    for (let round = 0; round < R.rounds; round++) {
        let movedThisRound = 0;
        for (const pr of shortRiskPairs(riskPairs, need)) {
            const [sick, risk] = pr;
            const tries = risk.pinned ? (sick.pinned ? [] : [[sick, risk]]) : [[risk, sick], ...(sick.pinned ? [] : [[sick, risk]])];
            for (const [mover, anchor] of tries) {
                const dx = mover.pos.x - anchor.pos.x;
                const dy = mover.pos.y - anchor.pos.y;
                const base = Math.atan2(dy, dx);
                const home = { x: mover.pos.x, y: mover.pos.y };
                const before = clashesOf(mover, objs, pairs, clear);
                const reach = pull(mover);
                let spot = null;
                for (const k of R.stretch) {
                    for (const turn of R.turns) {
                        const x = anchor.pos.x + Math.cos(base + turn) * need * k;
                        const y = anchor.pos.y + Math.sin(base + turn) * need * k;
                        // The pair's own check would see the old distance:
                        // measure it here, the rest in roomy.
                        if (!roomy(mover, x, y)) continue;
                        mover.pos.x = x;
                        mover.pos.y = y;
                        const after = clashesOf(mover, objs, pairs, clear);
                        const pulled = pull(mover) - reach;
                        mover.pos.x = home.x;
                        mover.pos.y = home.y;
                        if (after > before || pulled > R.maxPull * need) continue;
                        spot = { x, y };
                        break;
                    }
                    if (spot) break;
                }
                if (!spot) continue;
                mover.pos.x = spot.x;
                mover.pos.y = spot.y;
                moves++;
                movedThisRound++;
                break;
            }
        }
        if (!movedThisRound) break;
    }
    // Still short where the web is crowded: a few gentle relaxation steps
    // push each short red line's two people apart and let everyone else
    // make way (collisions resolved as in the force layout), inside the
    // ellipse. Kept only if it tangles no more lines than it found.
    if (shortRiskPairs(riskPairs, need).length) moves += relaxRiskPairs(objs, pairs, riskPairs, P, need, R);
    return moves;
}

function linesUnder(objs, pairs, clear) {
    if (!clear) return 0;
    let n = 0;
    for (const [a, b] of pairs) {
        for (const o of objs) {
            if (o === a || o === b) continue;
            const { d, u } = pointSegment(o.pos, a.pos, b.pos);
            if (d < clear && u > 0 && u < 1) n++;
        }
    }
    return n;
}

function relaxRiskPairs(objs, pairs, riskPairs, P, need, R) {
    const sx = P.scaleX ?? 1;
    const sy = P.scaleY ?? 1;
    const rx = (P.maxRadius ?? 15) / sx;
    const ry = (P.maxRadius ?? 15) / sy;
    const collide = P.collideDist ?? 0;
    const home = objs.map((o) => ({ x: o.pos.x, y: o.pos.y }));
    const shortBefore = shortRiskPairs(riskPairs, need).length;
    const tangleBefore = linesUnder(objs, pairs, P.edgeClear ?? 0);
    const push = (a, b, want, k) => {
        let dx = b.pos.x - a.pos.x;
        let dy = b.pos.y - a.pos.y;
        let d = Math.hypot(dx, dy);
        if (d >= want) return;
        if (d < 1e-6) {
            dx = 0.5;
            dy = 0.3;
            d = Math.hypot(dx, dy);
        }
        if (a.pinned && b.pinned) return;
        const f = ((want - d) / d) * 0.5 * k;
        const ka = a.pinned ? 0 : b.pinned ? 2 : 1;
        const kb = b.pinned ? 0 : a.pinned ? 2 : 1;
        a.pos.x -= dx * f * ka;
        a.pos.y -= dy * f * ka;
        b.pos.x += dx * f * kb;
        b.pos.y += dy * f * kb;
    };
    for (let step = 0; step < R.relaxSteps; step++) {
        for (const [a, b] of riskPairs) push(a, b, need, 0.6);
        for (let i = 0; i < objs.length; i++) for (let j = i + 1; j < objs.length; j++) push(objs[i], objs[j], collide, 0.7);
        for (const o of objs) {
            const e = Math.hypot(o.pos.x / rx, o.pos.y / ry);
            if (e > 0.98 && !o.pinned) {
                o.pos.x *= 0.98 / e;
                o.pos.y *= 0.98 / e;
            }
        }
    }
    // Round 54's untangle then tidies any line the push laid across a face.
    untangleLines(objs, pairs, P);
    const shortAfter = shortRiskPairs(riskPairs, need).length;
    const tangleAfter = linesUnder(objs, pairs, P.edgeClear ?? 0);
    if (shortAfter < shortBefore && tangleAfter <= tangleBefore) return 1;
    objs.forEach((o, i) => {
        o.pos.x = home[i].x;
        o.pos.y = home[i].y;
    });
    return 0;
}

// Keys of the red lines on screen, to notice when a new one appears.
export function riskKey(a, b) {
    const x = a.node?.id ?? a.id;
    const y = b.node?.id ?? b.id;
    return x < y ? `${x}|${y}` : `${y}|${x}`;
}

// True when `now` holds a red line that `seen` did not.
export function newRiskLine(seen, now) {
    for (const k of now) if (!seen.has(k)) return true;
    return false;
}
