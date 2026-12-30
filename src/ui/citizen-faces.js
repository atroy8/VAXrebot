// Item 29 (c), round 46: citizens dressed for their land, drawn as PNG frames
// (npm run art:civ, art/source/citizens.mjs).
//
// Round 91: people are cartoon emoji faces now (art/source/emoji-faces.mjs),
// so the land's stand-in face is an emoji too: the same friendly face for
// every land, drawn from SVG in the browser with no image files to load.
// The old PNG frames stay in src/assets for the art tools but are no longer
// bundled into the game.
import { emojiSvg, FRAMES, PERSONALITIES } from '../../art/source/emoji-faces.mjs';
import { CIV_ORDER } from '../config/civilizations.js';
import { emojiFaceUrl } from './emoji-assets.js';

export const DEFAULT_CIV = 'japan';
// The face that stands in before a person's own face is drawn, and on the
// globe's land notes and the title planet: each land has its own personality,
// so the title crowd, drawn from every land, is a mix.
function standIn(civ) {
    const i = CIV_ORDER.indexOf(civ);
    return PERSONALITIES[(i < 0 ? 0 : i) % PERSONALITIES.length];
}
const PX = 192;

export function hasCivFaces() {
    return true;
}

const urls = new Map();
// URL of one frame (for example 'idle' or 'cough') for a state in a land. An
// unknown land gets the first land's face, and an unknown frame falls back
// to idle, so a person never shows up blank.
export function citizenFaceUrl(civ, state, frame) {
    const known = FRAMES[state] && FRAMES[state].includes(frame) ? frame : 'idle';
    const who = standIn(civ);
    const file = emojiFaceUrl(who, state, known);
    if (file) return file;
    const key = `${who}|${state}|${known}`;
    let url = urls.get(key);
    if (!url) {
        url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(emojiSvg(state, known, { personality: who, size: PX }));
        urls.set(key, url);
    }
    return url;
}
