// Round 93 (Adam, January 1, 2027: "Planets should look like this", the Toy
// style on his Pale Blue Dot mock-up page). A toy world for the star map:
// land raised above a glossy plastic sea, cone mountains with snow caps,
// cone trees, puffy clouds that drift, under soft studio reflections.
//
// The pictures and the places of the props come from
// scripts/make-toy-planets.mjs (npm run art:toy-planets); this file only
// builds the meshes. Only URLs are bundled for the pictures, so each loads
// the first time its planet is drawn.
import * as THREE from 'three';
import { TOY_WORLDS, SEA_DEPTH, HILL_HEIGHT } from '../config/toy-worlds.js';

const colours = import.meta.glob('../assets/planets/*-toy.webp', { eager: true, query: '?url', import: 'default' });
const lands = import.meta.glob('../assets/planets/*-land.png', { eager: true, query: '?url', import: 'default' });
const propFiles = import.meta.glob('../assets/planets/*-props.json', { eager: true, import: 'default' });

export function toyWorld(id) {
    const world = TOY_WORLDS[id];
    const colour = colours[`../assets/planets/${id}-toy.webp`];
    const land = lands[`../assets/planets/${id}-land.png`];
    const props = propFiles[`../assets/planets/${id}-props.json`];
    return world && colour && land && props ? { id, world, colour, land, props } : null;
}

// Soft studio lights reflected in the plastic, as on the mock-up page.
export function studioEnvironment(renderer) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0x6b4a62);
    const panel = (c, i, x, y, z, w, h) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        s.add(m);
    };
    panel(0xffffff, 6, -5, 5, 4, 5, 4);
    panel(0xffb090, 2, 6, 0, -2, 4, 6);
    panel(0x9fd0ff, 2, 0, -6, 2, 8, 4);
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.05).texture;
    pm.dispose();
    s.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return tex;
}

const plastic = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.35, ...extra });

// Raise the land: each vertex of a SphereGeometry takes its height from the
// land picture at its own uv (the picture wraps the sphere the same way).
function raise(geo, img) {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const { data, width: W, height: H } = g.getImageData(0, 0, c.width, c.height);
    const at = (u, v, ch) => {
        const x = Math.min(W - 1, Math.max(0, u * W - 0.5)), y = Math.min(H - 1, Math.max(0, (1 - v) * H - 0.5));
        const x0 = Math.floor(x), y0 = Math.floor(y), x1 = (x0 + 1) % W, y1 = Math.min(H - 1, y0 + 1), fx = x - x0, fy = y - y0;
        const p = (xx, yy) => data[(yy * W + xx) * 4 + ch] / 255;
        return (p(x0, y0) * (1 - fx) + p(x1, y0) * fx) * (1 - fy) + (p(x0, y1) * (1 - fx) + p(x1, y1) * fx) * fy;
    };
    const pos = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i), w = uv.getY(i);
        const r = 1 - SEA_DEPTH * (1 - at(u, w, 0)) + HILL_HEIGHT * at(u, w, 1);
        v.fromBufferAttribute(pos, i).normalize().multiplyScalar(r);
        pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
}

const UP = new THREE.Vector3(0, 1, 0);
function scatter(group, geo, material, list, shape) {
    if (!list.length) return null;
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    const o = new THREE.Object3D();
    const d = new THREE.Vector3();
    list.forEach((item, i) => {
        shape(o, d.set(item[0], item[1], item[2]).normalize(), item);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
    });
    mesh.raycast = () => {};
    group.add(mesh);
    return mesh;
}

// Everything but the globe: mountains, snow caps, trees, glows, clouds.
// Props sit in the planet's turning `world` group; clouds get a group of
// their own so they can drift.
export function toyProps(tw, { lowDetail = false } = {}) {
    const { world: w, props } = tw;
    const group = new THREE.Group();
    group.name = 'toy-props';
    const n = lowDetail ? 6 : 9;
    const stand = (o, d, it, lift = 0, sx = 1, sy = 1) => {
        const s = it[4];
        o.position.copy(d).multiplyScalar(it[3] + lift * s);
        o.quaternion.setFromUnitVectors(UP, d);
        o.scale.set(s * sx, s * sy, s * sx);
    };
    const cone = new THREE.ConeGeometry(1, 1.7, n);
    cone.translate(0, 0.85, 0);
    scatter(group, cone, plastic(w.peak), props.peaks, (o, d, it) => stand(o, d, it, -0.15));
    const cap = new THREE.ConeGeometry(0.42, 0.72, n);
    cap.translate(0, 1.34, 0);
    scatter(group, cap, plastic(0xffffff), props.peaks, (o, d, it) => stand(o, d, it, -0.15));
    const tree = new THREE.ConeGeometry(0.75, 1.9, n);
    tree.translate(0, 0.95, 0);
    scatter(group, tree, plastic(w.tree), props.trees, (o, d, it) => stand(o, d, it, -0.2));
    if (props.glows.length) {
        scatter(group, new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: w.glow }), props.glows, (o, d, it) => stand(o, d, it, 2.2));
    }
    const clouds = new THREE.Group();
    clouds.name = 'toy-clouds';
    scatter(clouds, new THREE.SphereGeometry(1, lowDetail ? 10 : 16, lowDetail ? 8 : 12), plastic(w.cloud, { roughness: 0.6, clearcoat: 0.2 }), props.clouds, (o, d, it) => {
        const s = it[4];
        o.position.copy(d).multiplyScalar(it[3]);
        o.quaternion.setFromUnitVectors(UP, d);
        o.scale.set(s * 1.25, s * 0.62, s * 1.1);
    });
    return { group, clouds };
}

// The globe itself. The picture and the raised land arrive a moment later;
// until then it shows as a plain ball in the colour of the sea.
export function toyGlobe(tw, { anisotropy = 4, segments = 160 } = {}) {
    const geo = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.7));
    const mat = new THREE.MeshPhysicalMaterial({ color: tw.world.sea, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.4 });
    const mesh = new THREE.Mesh(geo, mat);
    try {
        new THREE.TextureLoader().load(tw.colour, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = anisotropy;
            mat.map = tex;
            mat.color.set(0xffffff);
            mat.needsUpdate = true;
        });
        const img = new Image();
        img.onload = () => raise(geo, img);
        img.src = tw.land;
    } catch {
        // No pictures here (a test page): the plain ball stays.
    }
    return mesh;
}

// Tsukimi's three bright moons, small plastic balls on slow orbits.
export function toyMoons(count) {
    const g = new THREE.Group();
    const cols = [0xf4efe6, 0xe9dcff, 0xdff3ff];
    for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.09 - i * 0.015, 20, 14), plastic(cols[i % cols.length]));
        m.userData.orbit = { r: 1.45 + i * 0.22, speed: 0.25 - i * 0.05, phase: i * 2.1, tilt: 0.3 - i * 0.25 };
        g.add(m);
    }
    return g;
}
export function placeMoons(g, t) {
    for (const m of g.children) {
        const { r, speed, phase, tilt } = m.userData.orbit;
        const a = phase + t * speed;
        m.position.set(Math.cos(a) * r, Math.sin(a) * r * Math.sin(tilt), Math.sin(a) * r * Math.cos(tilt));
    }
}

// A box with soft rounded edges, the bevel that sells the toy look (from the
// mock-up page). r is the edge radius; seg the rows per side.
export function roundedBox(w, h, d, r = Math.min(w, h, d) * 0.22, seg = 4) {
    r = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), q = new THREE.Vector3();
    const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
    const cl = (x, a, b) => Math.min(b, Math.max(a, x));
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        q.set(cl(v.x, -hw, hw), cl(v.y, -hh, hh), cl(v.z, -hd, hd));
        v.sub(q);
        if (v.lengthSq() < 1e-12) v.fromBufferAttribute(n, i);
        v.normalize();
        n.setXYZ(i, v.x, v.y, v.z);
        v.multiplyScalar(r).add(q);
        p.setXYZ(i, v.x, v.y, v.z);
    }
    return g;
}
export { plastic };
