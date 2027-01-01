// Round 93 (Adam, January 1, 2027: "test out a branch built in blender with
// the planets just looking like different variations of habitable toony
// worlds"). Each planet's ground and clouds are painted in Blender
// (art/blender/planets3d.py) and saved as WebP pictures by
// npm run art:planets (scripts/make-planet-art.mjs). The globe view wraps
// them round the planet with cartoon light and a dark outline.
//
// Only URLs are bundled here, so each picture loads the first time its
// planet is drawn.
import * as THREE from 'three';

const files = import.meta.glob('../assets/planets/*.webp', { eager: true, query: '?url', import: 'default' });

export function toonPlanetUrls(id) {
    const surface = files[`../assets/planets/${id}-surface.webp`];
    const clouds = files[`../assets/planets/${id}-clouds.webp`];
    return surface ? { surface, clouds: clouds || null } : null;
}

// Three flat steps of light: shadow, mid and lit. No blending between them,
// which is what makes the light read as a cartoon.
let gradient = null;
export function toonGradient() {
    if (gradient) return gradient;
    gradient = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1);
    gradient.minFilter = THREE.NearestFilter;
    gradient.magFilter = THREE.NearestFilter;
    gradient.generateMipmaps = false;
    gradient.needsUpdate = true;
    return gradient;
}

const loader = new THREE.TextureLoader();
// null where pictures cannot load (a page with no image support), so the
// caller keeps the painted enamel ball instead.
export function loadPlanetTexture(url, anisotropy = 4) {
    try {
        const tex = loader.load(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = anisotropy;
        return tex;
    } catch {
        return null;
    }
}

// Clouds turn a little faster than the ground, so the world looks alive.
export const CLOUD_LIFT = 1.028;
export const CLOUD_SPIN = 0.012; // radians a second
export const OUTLINE_GROW = 1.03;
export const OUTLINE_COLOR = 0x10122a;
