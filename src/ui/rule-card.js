// Round 72: the card that explains a new rule the first time it is met in
// play. The choice of idea and the "seen" memory are in rule-card-model.js.
//
// The card sits at the bottom of the web, over the people there, and leaves
// on Got it, on a tap on the card, or on its own when the day moves on, the
// level ends or the player leaves the game. Whichever way it goes, the idea
// counts as seen. It never takes a tap outside its own box.
import './rule-card.css';
import { ruleCardFor, readRulesSeen, markRuleSeen, ruleCardExpired, metIdeas } from './rule-card-model.js';
import { LEVELS } from '../config/levels.js';

function safeStorage() {
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
}

let current = null;

export function stopRuleCard() {
    if (current) current.stop();
    current = null;
}

// Shows the card for the level on screen when it carries an idea the player
// has not met. Returns the idea shown, or null.
export function startRuleCard(game, { storage = safeStorage(), doc = document, win = window } = {}) {
    stopRuleCard();
    if (!game || game.demo || !game.gameState) return null;
    const idea = ruleCardFor(game.currentLevel, [...readRulesSeen(storage), ...metIdeas(game.save, LEVELS)]);
    if (!idea) return null;
    const host = doc.querySelector('#game-screen .network-container');
    if (!host) return null;

    const levelId = game.currentLevel && game.currentLevel.id;
    const startDay = game.gameState.day;
    const card = doc.createElement('div');
    card.className = 'rule-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');
    card.setAttribute('aria-labelledby', 'rule-card-title');
    card.dataset.rule = idea.key;
    card.innerHTML = `
        <p class="rule-card-tag">New rule</p>
        <h3 class="rule-card-title" id="rule-card-title"></h3>
        <p class="rule-card-text"></p>
        <button type="button" class="rule-card-ok">Got it</button>`;
    card.querySelector('.rule-card-title').textContent = idea.title;
    card.querySelector('.rule-card-text').textContent = idea.text;
    host.appendChild(card);
    markRuleSeen(storage, idea.key);

    let stopped = false;
    let timer = 0;
    function stop() {
        if (stopped) return;
        stopped = true;
        win.clearInterval(timer);
        card.classList.add('rule-card-out');
        win.setTimeout(() => card.remove(), 200);
        if (current && current.stop === stop) current = null;
    }
    card.addEventListener('click', stop);
    timer = win.setInterval(() => {
        const st = game.gameState;
        const sameLevel = game.currentLevel && game.currentLevel.id === levelId;
        if (!sameLevel || ruleCardExpired(st && { day: st.day, startDay, gameOver: st.gameOver, screen: game.currentScreen })) stop();
    }, 250);
    current = { stop, idea };
    return idea;
}
