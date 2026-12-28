import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createSaveBackup, startWithBackup, packBackup, unpackBackup, BACKUP_KEY, BACKUP_DELAY_MS, RESTORE_TIMEOUT_MS } from '../src/save-backup.js';
import { SAVE_KEY, createStorage, freshSave, isReadableSave, loadSave, onStorageWrite, resetSave, writeSave } from '../src/save.js';
import { RUN_SAVE_KEY } from '../src/sim/run-save.js';

// Round 89: the iPhone app keeps a second copy of the progress outside the
// web view, and puts it back when iOS has cleared the first one.

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// A localStorage look-alike with length and key(), as the browser has.
function fakeLocalStorage(start = {}) {
    const map = new Map(Object.entries(start));
    return {
        map,
        get length() { return map.size; },
        key: (i) => [...map.keys()][i] ?? null,
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
    };
}

function fakePlugin(value = null) {
    const p = {
        value,
        sets: 0,
        get: async ({ key }) => ({ value: key === BACKUP_KEY ? p.value : null }),
        set: async ({ key, value: v }) => {
            expect(key).toBe(BACKUP_KEY);
            p.sets++;
            p.value = v;
        },
    };
    return p;
}

const played = () => ({ ...freshSave(), funding: 340, livesSaved: 51, levels: { 'mizuho-1': { stars: 3, completed: true, bestDeaths: 0 } }, upgrades: ['rapidResponse'] });
const fullPhone = () => fakeLocalStorage({ [SAVE_KEY]: JSON.stringify(played()), [RUN_SAVE_KEY]: '{"run":1}', 'vaxrebot-onboarded': 'true', 'galactic-outbreak.prologue-seen.v1': '1', somethingElse: 'x' });

afterEach(() => {
    onStorageWrite(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('the copy', () => {
    it('holds everything the game stored and nothing else', () => {
        const copy = unpackBackup(packBackup(fullPhone()));
        expect(Object.keys(copy).sort()).toEqual(['galactic-outbreak.prologue-seen.v1', 'vaxrebot-onboarded', RUN_SAVE_KEY, SAVE_KEY].sort());
        expect(JSON.parse(copy[SAVE_KEY])).toEqual(played());
    });

    it('recognises every key the game uses', () => {
        // The full list, kept complete by tests/settings-pages.test.js.
        const list = read('tests/settings-pages.test.js').match(/const covered = \{([\s\S]*?)\};/)[1];
        const keys = [...list.matchAll(/^\s+'([^']+)':/gm)].map((m) => m[1]).filter((k) => k !== BACKUP_KEY);
        expect(keys.length).toBeGreaterThan(10);
        const storage = fakeLocalStorage({ ...Object.fromEntries(keys.map((k) => [k, 'x'])), [SAVE_KEY]: JSON.stringify(played()) });
        expect(Object.keys(unpackBackup(packBackup(storage))).sort()).toEqual([...keys].sort());
    });

    it('is not made from a missing or broken save, and a broken copy is not used', () => {
        expect(packBackup(fakeLocalStorage())).toBeNull();
        expect(packBackup(fakeLocalStorage({ [SAVE_KEY]: '{"version":2,"fund' }))).toBeNull();
        for (const raw of [null, undefined, '', 'nope', '{}', '{"version":9,"data":{}}', '{"version":1}', '{"version":1,"data":{"vaxrebot-save-v1":"{}"}}']) {
            expect(unpackBackup(raw)).toBeNull();
        }
    });
});

describe('launch', () => {
    it('puts everything back when iOS cleared the web view storage', async () => {
        const plugin = fakePlugin(packBackup(fullPhone()));
        const storage = fakeLocalStorage();
        expect(await createSaveBackup({ plugin, storage }).restore()).toBe(true);
        expect(loadSave(storage)).toMatchObject({ funding: 340, livesSaved: 51, upgrades: ['rapidResponse'] });
        expect(storage.getItem(RUN_SAVE_KEY)).toBe('{"run":1}');
        expect(storage.getItem('vaxrebot-onboarded')).toBe('true');
    });

    it('puts it back over an unreadable save too', async () => {
        const storage = fakeLocalStorage({ [SAVE_KEY]: '{"version":2,"fund' });
        expect(await createSaveBackup({ plugin: fakePlugin(packBackup(fullPhone())), storage }).restore()).toBe(true);
        expect(loadSave(storage).funding).toBe(340);
    });

    it('never touches a save that is there, even with less in it', async () => {
        const storage = fakeLocalStorage();
        resetSave(storage); // Settings, Reset progress
        const plugin = fakePlugin(packBackup(fullPhone()));
        const backup = createSaveBackup({ plugin, storage });
        expect(await backup.restore()).toBe(false);
        expect(loadSave(storage).funding).toBe(0);
        // And the reset reaches the copy.
        backup.watch(null);
        expect(JSON.parse(unpackBackup(plugin.value)[SAVE_KEY]).funding).toBe(0);
        expect(unpackBackup(plugin.value)[RUN_SAVE_KEY]).toBeUndefined();
    });

    it('a new player starts normally and an empty phone never wipes the copy', async () => {
        const plugin = fakePlugin();
        const backup = createSaveBackup({ plugin, storage: fakeLocalStorage() });
        expect(await backup.restore()).toBe(false);
        expect(backup.flush()).toBe(false);
        expect(plugin.sets).toBe(0);
    });

    it('a copy that could not be read is left alone, and the game still starts', async () => {
        const storage = fullPhone();
        for (const get of [() => Promise.reject(new Error('not implemented')), () => { throw new Error('boom'); }]) {
            const plugin = { ...fakePlugin(), get, set: vi.fn() };
            const start = vi.fn();
            const backup = createSaveBackup({ plugin, storage });
            expect(await startWithBackup(backup, start)).toBe(false);
            expect(start).toHaveBeenCalledTimes(1);
            expect(backup.flush()).toBe(false);
            expect(plugin.set).not.toHaveBeenCalled();
        }
    });

    it('a plugin that never answers holds the title back for a few seconds at most', async () => {
        vi.useFakeTimers();
        const start = vi.fn();
        const done = startWithBackup(createSaveBackup({ plugin: { get: () => new Promise(() => {}), set: vi.fn() }, storage: fakeLocalStorage() }), start);
        await vi.advanceTimersByTimeAsync(RESTORE_TIMEOUT_MS - 1);
        expect(start).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        await done;
        expect(start).toHaveBeenCalledTimes(1);
    });

    it('a write that fails half way leaves no main save, so the next launch tries again', async () => {
        const storage = fakeLocalStorage();
        const setItem = storage.setItem;
        let left = 1;
        storage.setItem = (k, v) => {
            if (left-- <= 0) throw new Error('QuotaExceededError');
            setItem(k, v);
        };
        const plugin = fakePlugin(packBackup(fullPhone()));
        expect(await createSaveBackup({ plugin, storage }).restore()).toBe(false);
        expect(isReadableSave(storage.getItem(SAVE_KEY))).toBe(false);
        storage.setItem = setItem;
        expect(await createSaveBackup({ plugin, storage }).restore()).toBe(true);
    });

    it('restores before the game starts and tells the player once', async () => {
        const storage = fakeLocalStorage();
        const order = [];
        await startWithBackup(createSaveBackup({ plugin: fakePlugin(packBackup(fullPhone())), storage }), () => order.push(`start ${loadSave(storage).funding}`), {
            onRestored: () => order.push('told'),
        });
        expect(order).toEqual(['start 340', 'told']);
    });

    it('in a browser the game starts in the same tick and nothing is copied', () => {
        const start = vi.fn();
        const doc = { addEventListener: vi.fn() };
        startWithBackup(createSaveBackup({ plugin: null, storage: fullPhone() }), start, { doc });
        expect(start).toHaveBeenCalledTimes(1);
        expect(doc.addEventListener).not.toHaveBeenCalled();
    });
});

describe('while playing', () => {
    it('copies shortly after a save through the game storage, once per burst', async () => {
        vi.useFakeTimers();
        const ls = fakeLocalStorage();
        vi.stubGlobal('window', { localStorage: ls });
        const plugin = fakePlugin();
        const backup = createSaveBackup({ plugin, storage: ls });
        await backup.restore();
        backup.watch(null);
        const storage = createStorage(); // what game.js and economy.js use
        writeSave(storage, played());
        writeSave(storage, { ...played(), funding: 400 });
        storage.setItem(RUN_SAVE_KEY, '{"run":2}');
        expect(plugin.sets).toBe(0);
        await vi.advanceTimersByTimeAsync(BACKUP_DELAY_MS);
        expect(plugin.sets).toBe(1);
        const copy = unpackBackup(plugin.value);
        expect(JSON.parse(copy[SAVE_KEY]).funding).toBe(400);
        // A finished level stops waiting in the copy as well.
        storage.removeItem(RUN_SAVE_KEY);
        await vi.advanceTimersByTimeAsync(BACKUP_DELAY_MS);
        expect(unpackBackup(plugin.value)[RUN_SAVE_KEY]).toBeUndefined();
        // Nothing changed: nothing is sent.
        expect(backup.flush()).toBe(false);
    });

    it('copies at once when the app is left', async () => {
        const ls = fullPhone();
        const plugin = fakePlugin();
        const listeners = {};
        const doc = { hidden: false, addEventListener: (type, fn) => { listeners[type] = fn; } };
        const backup = createSaveBackup({ plugin, storage: ls });
        await backup.restore();
        backup.watch(doc);
        ls.setItem('vaxrebot_music_enabled', 'false'); // audio.js writes directly
        doc.hidden = true;
        listeners.visibilitychange();
        expect(unpackBackup(plugin.value).vaxrebot_music_enabled).toBe('false');
    });

    it('a copy the phone refused is sent again', async () => {
        const plugin = { get: async () => ({ value: null }), set: vi.fn(() => Promise.reject(new Error('full'))) };
        const backup = createSaveBackup({ plugin, storage: fullPhone() });
        await backup.restore();
        backup.flush();
        await Promise.resolve();
        await Promise.resolve();
        expect(backup.flush()).toBe(true);
        expect(plugin.set).toHaveBeenCalledTimes(2);
    });
});

describe('the app is wired for it', () => {
    it('main.js reads the copy before the game is made, only inside the app', () => {
        const main = read('src/main.js');
        expect(main).toMatch(/startWithBackup\(saveBackup\(\), startGame/);
        expect(main).toMatch(/native \? cap\.Plugins\?\.Preferences : null/);
        expect(main.match(/new EpidemicSimulator\(\)/g)).toHaveLength(1);
        expect(main.indexOf('const startGame')).toBeLessThan(main.indexOf('new EpidemicSimulator()'));
    });

    it('the plugin is in the iOS project, and declared for as long as it ships no manifest', () => {
        expect(read('ios/App/CapApp-SPM/Package.swift')).toContain('CapacitorPreferences');
        expect(JSON.parse(read('package.json')).dependencies['@capacitor/preferences']).toBeTruthy();
        expect(existsSync(new URL('../node_modules/@capacitor/preferences', import.meta.url))).toBe(true);
        expect(read('ios/App/App/PrivacyInfo.xcprivacy')).toContain('NSPrivacyAccessedAPICategoryUserDefaults');
    });
});
