// A second copy of the player's progress, inside the iPhone app (round 89).
//
// The game keeps everything in the web view's localStorage. iOS may clear
// that storage when the phone runs low on space (Capacitor's own docs warn
// about it), and every star and all gold would be gone. So the app also keeps
// one copy in UserDefaults, through @capacitor/preferences, and puts it back
// at launch when the web view's storage has come up empty.
//
// localStorage stays the one the game reads and writes. The copy is only
// read at launch, before the game starts, and only used when the main save is
// missing or unreadable. On the web there is no plugin and nothing happens.
import { SAVE_KEY, isReadableSave, onStorageWrite } from './save.js';

export const BACKUP_KEY = 'vaxrebot-backup-v1';
export const BACKUP_VERSION = 1;
export const BACKUP_DELAY_MS = 800;
// The answer comes from the phone itself in a few milliseconds. This only
// keeps a broken plugin from holding the title screen back.
export const RESTORE_TIMEOUT_MS = 3000;
export const RESTORED_TEXT = 'Your progress was put back from the copy on this phone.';

// Every key the game uses starts one of these three ways (a test checks).
const REPO = SAVE_KEY.split('-')[0];
const OUR_KEYS = new RegExp(`^(${REPO}[-_]|galactic-outbreak\\.)`);
const ours = (key) => typeof key === 'string' && OUR_KEYS.test(key);

// Everything the game has stored, as one string, or null when there is no
// readable main save. Null must never be written: an emptied localStorage
// would then wipe the good copy.
export function packBackup(storage) {
    try {
        if (!isReadableSave(storage.getItem(SAVE_KEY))) return null;
        const data = {};
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (ours(key)) data[key] = storage.getItem(key);
        }
        return JSON.stringify({ version: BACKUP_VERSION, data });
    } catch {
        return null;
    }
}

// The stored entries of a copy, or null when it is not one we can use.
export function unpackBackup(raw) {
    try {
        const copy = JSON.parse(raw);
        if (copy?.version !== BACKUP_VERSION || !isReadableSave(copy.data?.[SAVE_KEY])) return null;
        const entries = Object.entries(copy.data).filter(([key, value]) => ours(key) && typeof value === 'string');
        return Object.fromEntries(entries);
    } catch {
        return null;
    }
}

export function createSaveBackup({
    plugin = null,
    storage = null,
    delayMs = BACKUP_DELAY_MS,
    timeoutMs = RESTORE_TIMEOUT_MS,
} = {}) {
    const available = !!plugin && !!storage;
    // Writing is off until the old copy has been read, so a copy that could
    // not be read is never replaced by a new player's save.
    let safeToWrite = false;
    let timer = null;
    let lastSent = null;

    async function readCopy() {
        let timeout;
        const late = new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('no answer')), timeoutMs);
        });
        try {
            const answer = await Promise.race([plugin.get({ key: BACKUP_KEY }), late]);
            return answer?.value ?? null;
        } finally {
            clearTimeout(timeout);
        }
    }

    // Returns true when progress was put back. Never throws.
    async function restore() {
        if (!available) return false;
        let restored = false;
        try {
            const raw = await readCopy();
            safeToWrite = true;
            if (!isReadableSave(storage.getItem(SAVE_KEY))) {
                const copy = unpackBackup(raw);
                if (copy) {
                    // The main save goes last: if the phone is so full that
                    // writing stops half way, the next launch tries again.
                    const { [SAVE_KEY]: main, ...rest } = copy;
                    for (const [key, value] of Object.entries(rest)) {
                        if (storage.getItem(key) === null) storage.setItem(key, value);
                    }
                    storage.setItem(SAVE_KEY, main);
                    restored = true;
                }
            }
        } catch {
            // No answer, or storage is blocked: the game starts as it is.
        }
        return restored;
    }

    // Send the copy now, if anything changed since the last one.
    function flush() {
        clearTimeout(timer);
        timer = null;
        if (!available || !safeToWrite) return false;
        const value = packBackup(storage);
        if (value === null || value === lastSent) return false;
        lastSent = value;
        try {
            plugin.set({ key: BACKUP_KEY, value })?.catch?.(() => {
                lastSent = null; // not stored: the next change sends it again
            });
        } catch {
            lastSent = null;
            return false;
        }
        return true;
    }

    function schedule() {
        if (!available || timer !== null) return;
        timer = setTimeout(flush, delayMs);
    }

    // Copy after every save, and at once when the app is left.
    function watch(doc) {
        if (!available) return;
        onStorageWrite(schedule);
        doc?.addEventListener?.('visibilitychange', () => {
            if (doc.hidden) flush();
        });
        flush();
    }

    return { available, restore, flush, schedule, watch };
}

// Runs start() with the player's progress in place. In a browser it starts at
// once, in the same tick, as before.
export function startWithBackup(backup, start, { doc = null, onRestored = () => {} } = {}) {
    if (!backup.available) {
        start();
        return Promise.resolve(false);
    }
    return backup.restore().then((restored) => {
        start();
        backup.watch(doc);
        if (restored) onRestored();
        return restored;
    });
}
