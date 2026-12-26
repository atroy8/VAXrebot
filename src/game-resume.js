// Continue a level, and leave one (round 87). Mixed into EpidemicSimulator
// at the bottom of src/game.js, like src/game-meta.js and src/game-deal.js.
//
// One level can wait at a time. It is written down after every move and every
// night, so it is there when the phone closes the app without a word, and
// removed once its results are banked. Starting another level leaves it
// waiting until the first move there.
import { packRun, unpackRun, runStarted, RUN_SAVE_KEY } from './sim/run-save.js';
import { localDateString, dailyStatus } from './sim/daily.js';
import { goalsFor } from './sim/goals.js';
import { LEVELS, REGIONS, levelById } from './config/levels.js';
import { isLevelUnlocked } from './progress.js';
import { mountContinueButton, refreshContinueButton } from './ui/continue-button.js';
import { clearTravelPlan } from './ui/travel-marks.js';
import { setPowerUpRowOpen, showNotification } from './ui/panels.js';
import { pauseGoalText, restartConfirmText, restartOffered, renderPauseCard, armRestartButton, RESTART_CONFIRM_MS } from './ui/pause-card.js';
import './ui/pause-card.css';

export const resumeMethods = {
    // Called at the end of every updateUI(). Cheap: one small JSON string.
    rememberRun() {
        const state = this.gameState;
        if (!state || state.gameOver || this.demo || !this.deal || !this.currentLevel) return;
        // Untouched levels are not kept, but a first move taken back still
        // has to replace the version with the move in it.
        if (!runStarted(state) && this.runSavedFor !== state) return;
        try {
            this.storage.setItem(RUN_SAVE_KEY, packRun({
                level: this.currentLevel,
                daily: this.daily,
                deal: this.deal,
                state,
                network: this.network,
                threat: this.threat,
                castSeed: this.castSeed,
                hintsUsed: this.hintsUsed,
            }));
            this.runSavedFor = state;
        } catch {
            // Storage full or blocked: the level plays on, it just cannot wait.
        }
    },

    forgetRun() {
        this.runSavedFor = null;
        try {
            this.storage.removeItem(RUN_SAVE_KEY);
        } catch {
            // Nothing to do: an old run is checked again when it is read.
        }
    },

    // The level that is waiting, or null.
    waitingRun() {
        let raw = null;
        try {
            raw = this.storage.getItem(RUN_SAVE_KEY);
        } catch {
            return null;
        }
        if (!raw) return null;
        const run = unpackRun(raw, { today: localDateString(), findLevel: levelById });
        if (!run) return null;
        if (!run.dailyDate && !isLevelUnlocked(this.save, LEVELS, REGIONS, run.level.id)) return null;
        return run;
    },

    mountContinueEntry() {
        const host = document.querySelector('.globe-home') || document.getElementById('welcome-screen');
        mountContinueButton(host, { onContinue: () => this.continueRun() });
        this.refreshContinueEntry();
    },

    refreshContinueEntry() {
        refreshContinueButton(this.waitingRun());
    },

    async continueRun() {
        if (this.startingGame) return;
        this.syncSave();
        const run = this.waitingRun();
        if (!run) {
            // A Daily whose day has just ended, for example.
            this.refreshContinueEntry();
            showNotification('That level is no longer waiting.', 'info');
            return;
        }
        // The briefing's deal, if one was under way, is not needed.
        clearTimeout(this.dealTimer);
        this.dealer = null;
        this.daily = run.dailyDate ? { date: run.dailyDate, practice: dailyStatus(this.save.daily, run.dailyDate).done } : null;
        this.currentLevel = run.level;
        this.selectedDifficulty = run.level.difficultyId;
        this.metaInForce = this.daily ? { gentle: false, upgrades: [] } : run.deal.meta || null;
        this.levelGoals = goalsFor(run.level);
        this.deal = run.deal;
        if (run.threat) this.threat = run.threat;
        await this.startGame({ resume: run });
    },

    // Pause card, Back to star map. The level waits behind Continue.
    leaveLevel() {
        if (this.demo) {
            this.endDemo();
            return;
        }
        if (!this.gameState || this.gameState.gameOver || this.currentScreen !== 'game') return;
        this.rememberRun();
        this.autoAdvance.cancel();
        this.disarmNextDay();
        this.endWrapUp();
        clearTimeout(this.careSkipTimer);
        clearTravelPlan();
        setPowerUpRowOpen(false);
        this.closeShop();
        document.getElementById('notification-container')?.replaceChildren();
        this.audio.stopGameMusic?.(); // the calm song comes back on the map
        // The coach waits for the game screen by itself, but a level opened
        // later must not inherit this one's bubble.
        import('./ui/coach.js').then((m) => m.stopCoach()).catch(() => {});
        this.showScreen('welcome');
    },

    // ---- Pause card (round 88) ---------------------------------------------
    canRestart() {
        const state = this.gameState;
        return !!this.deal && restartOffered({ started: runStarted(state), gameOver: !!state?.gameOver, demo: !!this.demo, daily: this.daily });
    },

    refreshPauseCard() {
        clearTimeout(this.restartTimer);
        this.restartArmed = false;
        const restart = this.canRestart();
        const text = this.demo
            ? ''
            : pauseGoalText({ par: this.deal?.par, stats: this.gameState?.stats, goal: this.currentScenario?.goal || null, canRestart: restart });
        renderPauseCard({ text, restart });
    },

    // The first tap asks, the second one starts the web over.
    onRestartTap() {
        if (!this.gameState?.paused || !this.canRestart()) return undefined;
        if (this.restartArmed) return this.restartLevel();
        armRestartButton(restartConfirmText(this.gameState));
        this.haptics.play('tool');
        this.restartArmed = true;
        this.restartTimer = setTimeout(() => this.refreshPauseCard(), RESTART_CONFIRM_MS);
        return undefined;
    },

    // The same deal and the same people from day 1. It is not a finished try:
    // nothing is paid and no loss is counted. Hints already taken still count,
    // or starting over would hand out free hints for ever.
    async restartLevel() {
        if (this.startingGame || !this.canRestart()) return;
        clearTimeout(this.restartTimer);
        this.restartArmed = false;
        clearTimeout(this.careSkipTimer);
        const card = this.wrapUp?.card;
        this.endWrapUp();
        card?.remove();
        document.getElementById('game-screen').classList.remove('wrapping-up');
        document.getElementById('notification-container')?.replaceChildren();
        await this.startGame({ restart: { castSeed: this.castSeed, hintsUsed: this.hintsUsed || 0 } });
        // The view could not start again: the briefing has the way back in.
        if (!this.view) {
            this.showScreen('briefing');
            return;
        }
        // The old try must not come back through Continue.
        this.forgetRun();
        showNotification('Same web, day 1. Good luck.', 'info');
    },
};
