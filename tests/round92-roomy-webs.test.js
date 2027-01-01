// Round 92: each web uses the whole room, and faces keep a gap (Adam,
// January 1, 2027: "spread out the network as much as possible").
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fillRoom, spreadAspect, ROOM_GAP, ROOM_STRETCH_MAX } from '../src/ui/web-clusters.js';

const at = (pts) => pts.map(([x, y]) => ({ pos: { x, y, z: 0 } }));

describe('fillRoom', () => {
    it('stretches a narrow web to the shape of the room', () => {
        const objs = at([[0, 0], [1, 3], [-1, 6], [0.5, 9], [-0.5, 12]]);
        const before = spreadAspect(objs, 1.2);
        fillRoom(objs, { want: 0.8, pad: 1.2, face: 0.5 });
        const after = spreadAspect(objs, 1.2);
        expect(after).toBeGreaterThan(before);
        expect(after).toBeLessThanOrEqual(0.8 + 1e-9);
    });

    it('never stretches more than the cap', () => {
        const objs = at([[0, 0], [0.1, 10], [-0.1, 20]]);
        const { stretch } = fillRoom(objs, { want: 1, pad: 0.1, face: 0.1 });
        expect(stretch).toBeLessThanOrEqual(ROOM_STRETCH_MAX);
    });

    it('leaves a gap between every two faces', () => {
        const objs = at([[0, 0], [0.2, 0.1], [3, 0], [3.1, 0.2], [0, 3]]);
        fillRoom(objs, { want: 1, pad: 1.2, face: 1 });
        for (let i = 0; i < objs.length; i++) {
            for (let j = i + 1; j < objs.length; j++) {
                expect(Math.hypot(objs[i].pos.x - objs[j].pos.x, objs[i].pos.y - objs[j].pos.y)).toBeGreaterThan(ROOM_GAP * 0.95);
            }
        }
    });

    it('the flat web runs it after every layout', () => {
        const src = readFileSync(new URL('../src/ui/network-view-3d.js', import.meta.url), 'utf8');
        expect(src).toContain('if (!this.is3d) this._roomFill = fillRoom(this.layoutObjs()');
    });
});
