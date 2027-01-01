import { describe, it, expect } from 'vitest';
import { legendEntries, LEGEND_MARKS } from '../src/ui/legend-model.js';
import { NODE_MARKS, NODE_BADGES } from '../src/ui/node-marks.js';

const ids = (xs) => xs.map((x) => x.id);

describe('Round 93: the Key explains what is drawn on people', () => {
    it('a first planet shows just the face colours that can appear', () => {
        const e = legendEntries({ nodes: [{ state: 'healthy' }, { state: 'infected' }], toolIds: ['vaccinate', 'severLink'] });
        expect(ids(e.faces)).toEqual(['healthy', 'infected', 'vaccinated']);
        expect(e.marks).toEqual([]);
    });
    it('lists each mark a level can show, and the faces that go with it', () => {
        const nodes = [
            { state: 'healthy', superSpreader: true },
            { state: 'healthy', envoy: true },
            { state: 'healthy', hub: true },
            { state: 'healthy', frail: true },
            { state: 'healthy', traveller: true },
        ];
        const e = legendEntries({ nodes, toolIds: ['test', 'mask'] });
        expect(ids(e.faces)).toEqual(['healthy', 'infected', 'exposed', 'vaccinated', 'dead']);
        expect(ids(e.marks)).toEqual(['superSpreader', 'envoy', 'hub', 'frail', 'travel', 'mask', 'clear']);
    });
    it('every mark in the Key has a drawing the web also uses', () => {
        for (const m of LEGEND_MARKS) expect(m.badge ? NODE_BADGES[m.id] : NODE_MARKS[m.id]).toBeTruthy();
        for (const k of Object.keys(NODE_MARKS)) expect(ids(LEGEND_MARKS)).toContain(k);
        for (const k of Object.keys(NODE_BADGES)) expect(ids(LEGEND_MARKS)).toContain(k);
    });
    it('people who left the web do not count', () => {
        const e = legendEntries({ nodes: [{ state: 'healthy', envoy: true, removed: true }] });
        expect(e.marks).toEqual([]);
    });
});
