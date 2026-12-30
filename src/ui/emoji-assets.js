// Round 91 (Adam's pick, December 30, 2026): the faces are soft 3D emoji,
// rendered in Blender (art/blender/emoji3d.py) and saved as small WebP
// pictures by npm run art:emoji (scripts/make-emoji-faces.mjs), one per
// personality, state and frame, each on its state's ring.
//
// Only URLs are bundled here (Vite turns each file into a hashed asset), so
// the entry bundle stays small and a face loads the first time it shows.
import { FRAMES } from '../../art/source/emoji-faces.mjs';

const files = import.meta.glob('../assets/emoji/*/*.webp', { eager: true, query: '?url', import: 'default' });

// URL of one frame, or '' when there is no picture for it. An unknown frame
// falls back to the state's idle frame.
export function emojiFaceUrl(personality, state, frame) {
    const known = FRAMES[state] && FRAMES[state].includes(frame) ? frame : 'idle';
    return files[`../assets/emoji/${personality}/${state}-${known}.webp`] || '';
}

export function emojiFaceCount() {
    return Object.keys(files).length;
}
