// Round 63: the tool tray always fits a phone, with no chip under another.
// Room for chips measured in Playwright: 356 px on a 390 px phone and
// 326 px on a 360 px phone (the list's width less its 8 px padding).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { tools } from '../src/config/tools.js';
import { LEVELS } from '../src/config/levels.js';
import { levelRules } from '../src/config/level-rules.js';
import { toolChips, trayChips } from '../src/ui/game-screen-model.js';
import { TRAY_SIZES, trayWidth, trayLayout, foldChip } from '../src/ui/tray-fit.js';

globalThis.Image ??= class { };
const { renderTools, setPowerUpRowOpen, isPowerUpRowOpen } = await import('../src/ui/panels.js');

const ROOM = { 390: 356, 360: 326 };
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const HOLDINGS = [
    {},
    { eureka: 1 },
    { eureka: 1, blitz: 1 },
    { pay: 2, blitz: 1 },
    { eureka: 1, pay: 1, blitz: 1 },
];

describe('round 63: tray sizes', () => {
    it('adds chips and gaps', () => {
        expect(trayWidth(0)).toBe(0);
        expect(trayWidth(1)).toBe(72);
        expect(trayWidth(5, 'normal')).toBe(5 * 72 + 4 * 8);
        expect(trayWidth(5, 'compact')).toBe(5 * 58 + 4 * 4);
    });

    it('keeps every chip a comfortable touch target', () => {
        expect(TRAY_SIZES.compact.chip).toBeGreaterThanOrEqual(44);
        const css = read('../src/ui/game-screen.css');
        expect(css).toMatch(/\.tools-list\.compact \.tool-item \{[^}]*flex: 1 0 58px;/);
        expect(css).toMatch(/\.tools-list\.compact \{ gap: 4px; \}/);
    });
});

describe('round 63: trayLayout', () => {
    const chip = (id, powerUp = false, state = 'ready') => ({ id, label: id, usage: '', state, powerUp });

    it('keeps the normal tray when it fits or when the width is unknown', () => {
        const chips = [chip('severLink'), chip('vaccinate'), chip('quarantine')];
        expect(trayLayout(chips, 356)).toEqual({ density: 'normal', main: chips, folded: [] });
        const many = [...chips, chip('eureka', true), chip('pay', true), chip('blitz', true)];
        expect(trayLayout(many, 0).density).toBe('normal');
        expect(trayLayout(many, undefined).folded).toEqual([]);
    });

    it('goes compact for the kumoji-4 case from the playtest (five chips at 390 px)', () => {
        const chips = [chip('severLink'), chip('mask'), chip('eureka', true, 'locked'), chip('blitz', true, 'locked')];
        const out = trayLayout(chips, ROOM[390]);
        expect(out.density).toBe('compact');
        expect(out.folded).toEqual([]);
        expect(trayLayout(chips, ROOM[360]).density).toBe('compact');
    });

    it('folds two or more power-ups when compact chips still do not fit', () => {
        const chips = [chip('severLink'), chip('vaccinate'), chip('quarantine'), chip('eureka', true), chip('pay', true), chip('blitz', true, 'locked')];
        const out = trayLayout(chips, ROOM[390]);
        expect(out.folded.map((c) => c.id)).toEqual(['eureka', 'pay', 'blitz']);
        expect(out.main.map((c) => c.id)).toEqual(['severLink', 'vaccinate', 'quarantine', 'powerUps']);
        expect(trayWidth(out.main.length + 1, out.density)).toBeLessThanOrEqual(ROOM[390]);
    });

    it('describes the folded chip by what is ready', () => {
        expect(foldChip([chip('eureka', true), chip('pay', true, 'locked')])).toMatchObject({ id: 'powerUps', label: 'Power-ups', usage: '1 ready', state: 'ready', count: 2, folded: true });
        const locked = foldChip([{ ...chip('eureka', true, 'locked'), usage: 'Day 3' }, { ...chip('blitz', true, 'locked'), usage: 'Day 3' }]);
        expect(locked).toMatchObject({ usage: 'Day 3', state: 'locked' });
    });

    it('fits every level with any power-ups held, at 390 and 360 px, and loses no chip', () => {
        let checked = 0;
        for (const level of LEVELS) {
            const d = levelRules(level).difficulty;
            for (const day of [1, 3]) {
                for (const held of HOLDINGS) {
                    const chips = trayChips(toolChips(tools, d, day, {}, held));
                    for (const [screen, room] of Object.entries(ROOM)) {
                        const out = trayLayout(chips, room);
                        const used = trayWidth(out.main.length + 1, out.density);
                        expect(used, `${level.id} day ${day} ${JSON.stringify(held)} at ${screen}`).toBeLessThanOrEqual(room);
                        const shown = [...out.main.filter((c) => !c.folded), ...out.folded].map((c) => c.id).sort();
                        expect(shown).toEqual(chips.map((c) => c.id).sort());
                        checked++;
                    }
                }
            }
        }
        expect(checked).toBe(LEVELS.length * 2 * HOLDINGS.length * 2);
    });
});

describe('round 63: renderTools draws the fitted tray', () => {
    let list;
    let row;
    const D1 = levelRules(LEVELS[0]).difficulty;
    beforeEach(() => {
        const classSet = () => {
            const set = new Set();
            return { set, toggle(c, on) { on ? set.add(c) : set.delete(c); } };
        };
        const lc = classSet();
        list = { innerHTML: '', clientWidth: ROOM[390] + 16, scrollWidth: ROOM[390] + 16, classes: lc.set, classList: lc };
        row = { innerHTML: '', hidden: true, get childElementCount() { return (this.innerHTML.match(/<button/g) || []).length; } };
        globalThis.document = {
            getElementById: (id) => (id === 'tools-list' ? list : id === 'powerup-row' ? row : null),
            querySelector: () => null,
        };
        setPowerUpRowOpen(false);
    });
    afterEach(() => {
        setPowerUpRowOpen(false);
        delete globalThis.document;
    });

    it('stays normal with no power-ups on level 1', () => {
        const out = renderTools(tools, D1, 1, {}, { charges: {}, funding: 0 });
        expect(out.density).toBe('normal');
        expect(list.classes.has('compact')).toBe(false);
        expect(row.innerHTML).toBe('');
        expect(row.hidden).toBe(true);
    });

    it('folds three held power-ups into one chip and fills the hidden row', () => {
        renderTools(tools, D1, 3, {}, { charges: { eureka: 1, pay: 1, blitz: 1 }, funding: 0 });
        expect(list.innerHTML).toContain('data-tool="powerUps"');
        expect(list.innerHTML).not.toContain('data-tool="eureka"');
        expect(list.innerHTML).toMatch(/aria-controls="powerup-row"/);
        // The folded chip always opens its row, so it is never disabled.
        expect(list.innerHTML).not.toMatch(/class="[^"]*disabled[^"]*" data-tool="powerUps"/);
        expect(row.innerHTML).toContain('data-tool="eureka"');
        expect(row.innerHTML).toContain('data-tool="pay"');
        expect(row.innerHTML).toContain('data-tool="blitz"');
        expect(row.hidden).toBe(true);
    });

    it('opens the row, keeps it open across a re-render, and closes it when nothing is folded', () => {
        renderTools(tools, D1, 3, {}, { charges: { eureka: 1, pay: 1, blitz: 1 }, funding: 0 });
        setPowerUpRowOpen(true);
        expect(isPowerUpRowOpen()).toBe(true);
        expect(row.hidden).toBe(false);
        renderTools(tools, D1, 3, {}, { charges: { eureka: 1, pay: 1, blitz: 1 }, funding: 0 });
        expect(row.hidden).toBe(false);
        expect(list.innerHTML).toMatch(/aria-expanded="true"/);
        renderTools(tools, D1, 3, {}, { charges: { eureka: 1 }, funding: 0 });
        expect(isPowerUpRowOpen()).toBe(false);
        expect(row.hidden).toBe(true);
    });
});

describe('round 63: game wiring', () => {
    const game = read('../src/game.js');
    it('routes the row through the tray handler and closes it at the right times', () => {
        expect(read('../index.html')).toMatch(/id="powerup-row"[^>]*hidden/);
        expect(game).toMatch(/toolId === 'powerUps'/);
        expect(game).toMatch(/getElementById\('powerup-row'\)\?\.addEventListener\('click', onTrayTap\)/);
        expect(game).toMatch(/nextDay\(\) \{[\s\S]{0,200}setPowerUpRowOpen\(false\)/);
        expect(game).toMatch(/async startGame\([^\n]*\) \{[\s\S]{0,200}setPowerUpRowOpen\(false\)/);
        expect(game).toMatch(/isPowerUp\(toolId\)\) \{\s*setPowerUpRowOpen\(false\);/);
    });

    it('writes no em dashes in the new code', () => {
        for (const f of ['../src/ui/tray-fit.js', '../src/ui/panels.js']) expect(read(f)).not.toContain(String.fromCharCode(0x2014));
    });
});
