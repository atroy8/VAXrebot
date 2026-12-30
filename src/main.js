import './styles.css';
import './ui/theme-ai-gold.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import { EpidemicSimulator } from './game.js';
import { mountGlobeHome } from './ui/screens.js';
import { maybeShowPrologue, bindPrologueReplay } from './ui/prologue.js';
import { createSaveBackup, startWithBackup, RESTORED_TEXT } from './save-backup.js';
import { showNotification } from './ui/panels.js';
// App Store pass: safe areas, native touch feel and the Capacitor bridge. Last, so its CSS wins.
import './ui/native-shell.js';

        // Round 89: inside the iPhone app a second copy of the progress is
        // read before anything looks at the save. Null in a browser.
        const saveBackup = () => {
            try {
                const cap = window.Capacitor;
                const native = cap?.isNativePlatform?.() === true;
                return createSaveBackup({ plugin: native ? cap.Plugins?.Preferences : null, storage: window.localStorage });
            } catch {
                return createSaveBackup(); // storage is blocked
            }
        };

        const startGame = () => {
            window.game = new EpidemicSimulator();
            const mountHomeButtons = () => {
                window.game.mountDailyEntry();
                window.game.mountContinueEntry();
            };
            // The 3D globe replaces the video intro as the home/start screen.
            // Level taps route through the existing briefing flow.
            mountGlobeHome({
                onPlayLevel: (levelId) => window.game.selectLevel(levelId),
                onShowLevelList: () => window.game.showScreen('menu'),
                onRemount: () => mountHomeButtons(),
            })?.then?.(() => mountHomeButtons());
            // Story prologue on first launch, over the start page; Settings can replay it.
            maybeShowPrologue();
            bindPrologueReplay();
        };

        document.addEventListener('DOMContentLoaded', () => {
            startWithBackup(saveBackup(), startGame, { doc: document, onRestored: () => showNotification(RESTORED_TEXT, 'info', { duration: 6000 }) });
        });

// Temporary probe hook (branch claude/go-ios-probe only).
import { emojiSvg as __emojiSvg, PERSONALITIES as __P, FRAMES as __F } from '../art/source/emoji-faces.mjs';
window.__goProbe = { PERSONALITIES: __P, FRAMES: __F, url: (p, s, f) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(__emojiSvg(s, f, { personality: p, size: 192 })) };
