// What moves or comes and goes in Paw Haven (the pets themselves are in pets.js): the beacon over where you're going and the arrow
// pointing there, course rings, the hidden things (golden pawprints, lost squeaky toys, runaway chicks), treat baskets floating down
// on balloons, the fetch ball in the air, what's in your hands, the pet wagon, pet beds, food bowls, bath bubbles, the townsfolk out walking
// (some with a pet at their heels), the ducks on the pond.
//
// The out-of-town trip's own (the bottom of this file): makeVan() the Rescue Van; makeCar(kind, variant) and the town's traffic; Npc /
// makeStaff / makeNpc(.., { anim: true }) the Rescue Center's people (Juniper, Basil, the carer, two visitors: TownProps builds them;
// STAFF_SPOTS says where they stand).
//
// Every model is a vertex-coloured kit made once (one geometry per kind, shared by every copy, all on one matte material).
import { T, V3, scene, billboard, buildRig, camera, selfLit, fitFont, texFrom, nightLevel } from './engine.js';
import { Kit, glowVCMaterial, bakeVC } from './geo.js';
import { CU } from './clock.js';
import * as FX from './fx.js';
import * as TW from '../../shared/town.js';
import { createPet, ballGeometry } from './pets.js';
import { TrafficSim, TRAFFIC } from './traffic.js';

const MAT = glowVCMaterial(CU.uNow);
export const propMat = MAT;
const geoCache = new Map();
const cached = (key, make) => { let g = geoCache.get(key); if (!g) { g = make(); geoCache.set(key, g); } return g; };
const mesh = (g, shadow) => { const m = new T.Mesh(g, MAT); m.castShadow = shadow !== false; m.receiveShadow = true; return m; };
const kit = () => new Kit({ glow: true });
const GOLD = 0xffc82a, CREAM = 0xfff4e2, WICKER = 0xd8a868, WICKER2 = 0xb8884a, RED = 0xd8483a, INK = 0x2a2230;

// ----- models (origin on the ground under the middle, facing +z) -----
// a wheel on its axle (x): two blocks a quarter-turn apart make it eight-sided; spokes, so you can see it turn
function wheel(k, x, r, w, c) {
    for (const rx of [0, Math.PI / 4]) k.box(x, 0, 0, w, r * 1.84, r * 1.84, INK, { soft: true, rx });
    k.box(x + Math.sign(x || 1) * (w / 2 + 0.01), 0, 0, 0.06, r * 1.1, r * 1.1, c, { soft: true });
    for (const rx of [0, Math.PI / 2]) k.box(x + Math.sign(x || 1) * (w / 2 + 0.03), 0, 0, 0.06, r * 1.5, r * 0.2, CREAM, { rx });
}
const MODELS = {
    // a golden pawprint, standing up so it's seen from across the street
    paw() {
        const k = kit(), rim = 0xe89a10;
        const pad = (x, y, w, h) => { k.box(x, y, -0.03, w + 0.2, h + 0.2, 0.3, rim, { soft: true, glow: 1 }); k.box(x, y, 0.06, w, h, 0.3, GOLD, { soft: true, glow: 1 }); k.box(x, y, -0.12, w, h, 0.3, GOLD, { soft: true, glow: 1 }); };
        pad(0, 1.0, 1.3, 1.0);
        for (const [x, y] of [[-0.82, 1.82], [-0.3, 2.22], [0.3, 2.22], [0.82, 1.82]]) pad(x, y, 0.42, 0.56);
        k.box(-0.3, 1.24, 0.22, 0.34, 0.2, 0.05, 0xfff2b0, { glow: 1 });
        return k.geometry();
    },
    // a lost squeaky toy: a rubber bone, chewed at one end
    toy() {
        const k = kit(), c = 0xff6a7a, c2 = 0xff94a0;
        k.box(0, 0.62, 0, 1.7, 0.5, 0.5, c, { soft: true, rz: 0.35 });
        for (const s of [-1, 1]) for (const d of [-1, 1]) k.box(s * 0.84 - s * d * 0.1, 0.62 + s * 0.3 + d * 0.24, 0, 0.56, 0.56, 0.6, d > 0 ? c2 : c, { soft: true, rz: 0.35 });
        k.box(0, 0.62, 0, 0.3, 0.56, 0.56, 0xffe07a, { soft: true, rz: 0.35 });
        k.box(0.02, 0.64, 0.29, 0.16, 0.16, 0.05, 0xffffff, { rz: 0.35 });
        return k.geometry();
    },
    // a runaway chick
    chick() {
        const k = kit(), y = 0xffe04a, o = 0xf08a2a;
        k.box(0, 0.78, -0.05, 1.05, 0.95, 1.15, y, { soft: true }); k.box(0, 1.5, 0.3, 0.86, 0.8, 0.82, y, { soft: true });
        k.box(0, 1.42, 0.8, 0.3, 0.2, 0.26, o, { soft: true });
        for (const s of [-1, 1]) { k.box(s * 0.24, 1.6, 0.72, 0.15, 0.2, 0.06, INK); k.box(s * 0.24 - 0.03, 1.66, 0.75, 0.06, 0.06, 0.02, 0xffffff); k.box(s * 0.58, 0.8, -0.1, 0.16, 0.5, 0.7, 0xf2c82a, { soft: true }); k.box(s * 0.26, 0.16, 0.05, 0.12, 0.34, 0.12, o); k.box(s * 0.26, 0.05, 0.2, 0.34, 0.1, 0.44, o); }
        k.box(0, 1.98, 0.22, 0.12, 0.26, 0.12, y, { rx: -0.3 }); k.box(0, 0.95, -0.66, 0.4, 0.34, 0.3, y, { rx: -0.6 });
        return k.geometry();
    },
    // a treat basket under three balloons (they bob a little on their strings)
    basket() {
        const k = kit(), cols = [0xff5a6a, 0xffd24a, 0x4aa8ff];
        for (let i = 0; i < 4; i++) k.box(0, 0.22 + i * 0.3, 0, 2.1 - (i % 2) * 0.06, 0.3, 1.6 - (i % 2) * 0.06, i % 2 ? WICKER2 : WICKER, { soft: true });
        k.box(0, 1.38, 0, 2.24, 0.18, 1.74, WICKER2, { soft: true });
        k.box(0, 1.44, 0, 1.86, 0.2, 1.36, 0xfff4e2);
        for (let i = 0; i < 6; i++) k.box(-0.78 + i * 0.31, 1.47, 0.69, 0.3, 0.22, 0.06, i % 2 ? 0xffffff : RED);
        // what's in it: bone biscuits, a ball, a jar of treats
        for (const [x, z, rz] of [[-0.5, 0.2, 0.5], [0.1, -0.25, -0.3]]) { k.box(x, 1.66, z, 0.9, 0.24, 0.24, 0xf2d49a, { soft: true, rz }); for (const s of [-1, 1]) k.box(x + s * 0.4 * Math.cos(rz), 1.66 + s * 0.4 * Math.sin(rz), z, 0.3, 0.36, 0.3, 0xf2d49a, { soft: true, rz }); }
        k.box(0.62, 1.74, 0.22, 0.5, 0.5, 0.5, 0xd2e63a, { soft: true }); k.box(-0.1, 1.8, 0.36, 0.44, 0.6, 0.4, 0xa86a3a, { soft: true }); k.box(-0.1, 2.14, 0.36, 0.5, 0.12, 0.46, RED);
        // the handle, a bow on it
        for (const s of [-1, 1]) k.box(s * 0.98, 2.1, 0, 0.14, 1.5, 0.2, WICKER2, { rz: s * 0.12 });
        k.box(0, 2.86, 0, 2.0, 0.16, 0.22, WICKER2); k.box(0, 2.92, 0.14, 0.5, 0.3, 0.12, RED, { rz: 0.5 }); k.box(0, 2.92, 0.14, 0.5, 0.3, 0.12, RED, { rz: -0.5 });
        // the balloons and their strings
        [[-1.05, 6.6, 0.1], [0, 7.3, -0.2], [1.05, 6.7, 0.15]].forEach(([x, y, z], i) => {
            const ph = 3 + (0.13 + i * 0.31);
            k.box(x, y, z, 1.34, 1.6, 1.34, cols[i], { soft: true, glow: ph }); k.box(x - 0.3, y + 0.36, z + 0.66, 0.22, 0.3, 0.05, 0xffffff, { glow: ph }); k.box(x, y - 0.88, z, 0.26, 0.2, 0.26, cols[i], { glow: ph });
            const dy = y - 0.9 - 2.9, L = Math.hypot(x, dy, z);
            k.box(x / 2, 2.9 + dy / 2, z / 2, 0.05, L, 0.05, 0xf4f0e8, { rz: -Math.atan2(x, dy), rx: Math.atan2(z, dy) });
        });
        return k.geometry();
    },
    // a job's parcel: brown paper, string, a paw stamp
    parcel() {
        const k = kit();
        k.box(0, 0, 0, 1.5, 1.1, 1.2, 0xc89a62, { soft: true }); k.box(0, 0, 0, 1.54, 0.12, 1.24, CREAM); k.box(0, 0, 0, 0.12, 1.14, 1.24, CREAM);
        k.box(0.4, 0.2, 0.61, 0.32, 0.26, 0.04, RED); for (const [x, y] of [[0.26, 0.42], [0.4, 0.48], [0.54, 0.42]]) k.box(x, y, 0.61, 0.1, 0.12, 0.04, RED);
        k.box(0, 0.6, 0, 0.34, 0.14, 0.14, CREAM, { rz: 0.5 }); k.box(0, 0.6, 0, 0.34, 0.14, 0.14, CREAM, { rz: -0.5 });
        return k.geometry();
    },
    // a laptop (its keyboard's bottom at 0; the screen's face looks toward -z, where its user sits)
    laptop() {
        const k = kit();
        k.box(0, 0.07, 0, 2.7, 0.14, 1.9, 0xc4cad2, { soft: true }); k.box(0, 0.16, -0.1, 2.3, 0.04, 1.3, 0x3a3e46);
        for (let i = 0; i < 4; i++) k.box(0, 0.19, -0.55 + i * 0.3, 2.2, 0.02, 0.18, 0x5a5e66);
        k.box(0, 1.0, 0.92, 2.7, 1.8, 0.1, 0xc4cad2, { rx: -0.2 });
        k.box(0, 1.02, 0.86, 2.4, 1.5, 0.04, 0x9ad0ff, { glow: 1, rx: -0.2 });
        k.box(0, 0.62, 0.8, 0.9, 0.08, 0.04, 0xffffff, { glow: 1, rx: -0.2 });
        return k.geometry();
    },
    ball() { return ballGeometry(); },
    ring() { const g = new T.TorusGeometry(3.2, 0.32, 8, 32).toNonIndexed(); const c = new Float32Array(g.attributes.position.count * 3), gl = new Float32Array(g.attributes.position.count); for (let i = 0; i < gl.length; i++) { c[i * 3] = 1; c[i * 3 + 1] = 0.86; c[i * 3 + 2] = 0.2; gl[i] = 1; } g.setAttribute('color', new T.BufferAttribute(c, 3)); g.setAttribute('aGlow', new T.BufferAttribute(gl, 1)); return g; },
    arrow() {
        const k = kit(), y = 0xffe02a;
        k.box(0, 0, -0.6, 0.9, 0.35, 2.4, y, { glow: 1 });
        k.quad([-1.4, 0.18, 0.6], [1.4, 0.18, 0.6], [0, 0.18, 2.4], [0, 0.18, 2.4], y, { glow: 1 });
        k.quad([1.4, -0.18, 0.6], [-1.4, -0.18, 0.6], [0, -0.18, 2.4], [0, -0.18, 2.4], 0xd8b010, { glow: 1 });
        k.box(0, -0.25, -0.6, 1, 0.12, 2.5, 0x1a1030);
        return k.geometry();
    },
    // the pond's ducks
    duck() { return duckGeo(0x9a7a5a, 0x2a8a4a, 0xf0c02a); },
    duckW() { return duckGeo(0xfaf6ee, 0xfaf6ee, 0xf08a2a); },
    // a food bowl (its top at 0.62), and what fills it
    bowl() {
        const k = kit(), c = 0xe8504a;
        k.box(0, 0.12, 0, 1.9, 0.24, 1.9, dk(c), { soft: true }); k.box(0, 0.36, 0, 1.7, 0.4, 1.7, c, { soft: true });
        for (const s of [-1, 1]) { k.box(s * 0.8, 0.52, 0, 0.2, 0.26, 1.8, c, { soft: true }); k.box(0, 0.52, s * 0.8, 1.8, 0.26, 0.2, c, { soft: true }); }
        k.box(0, 0.5, 0, 1.4, 0.06, 1.4, 0x6a2a2a);
        k.box(0, 0.36, 0.86, 0.5, 0.14, 0.04, CREAM); for (const s of [-1, 1]) k.box(s * 0.26, 0.36, 0.86, 0.16, 0.24, 0.04, CREAM);
        return k.geometry();
    },
    bowlFood() {
        const k = kit(), a = 0xa86a3a, b = 0xc88a4a;
        k.box(0, 0.56, 0, 1.36, 0.16, 1.36, a, { soft: true });
        [[-0.3, 0.2], [0.3, -0.24], [0.26, 0.3], [-0.26, -0.3], [0, 0], [-0.44, -0.04], [0.46, 0.04]].forEach(([x, z], i) => k.box(x, 0.68 + (i === 4 ? 0.1 : 0), z, 0.34, 0.24, 0.34, i % 2 ? a : b, { soft: true, ry: i }));
        return k.geometry();
    },
    // suds on a bath
    foam() {
        const k = kit();
        [[0, 0, 1.3], [-0.9, 0.3, 0.9], [0.8, -0.4, 1.0], [0.4, 0.7, 0.8], [-0.5, -0.7, 0.8], [1.3, 0.3, 0.6], [-1.4, -0.2, 0.6]].forEach(([x, z, s], i) => k.box(x, s * 0.26, z, s, s * 0.6, s, i % 2 ? 0xffffff : 0xe6f4ff, { soft: true }));
        return k.geometry();
    },
};
function dk(c) { return ((((c >> 16) & 255) * 0.78) << 16) | ((((c >> 8) & 255) * 0.78) << 8) | ((c & 255) * 0.78); }
function duckGeo(body, head, beak) {
    const k = kit();
    k.box(0, 0.36, 0, 1.0, 0.72, 1.5, body, { soft: true }); k.box(0, 0.62, -0.78, 0.5, 0.4, 0.4, body, { rx: -0.6 });
    for (const s of [-1, 1]) k.box(s * 0.52, 0.44, -0.1, 0.14, 0.44, 0.9, dk(body), { soft: true });
    if (head !== body) k.box(0, 0.86, 0.5, 0.5, 0.16, 0.5, 0xffffff);
    k.box(0, 1.18, 0.56, 0.62, 0.6, 0.64, head, { soft: true }); k.box(0, 1.08, 1.0, 0.36, 0.14, 0.4, beak, { soft: true });
    for (const s of [-1, 1]) k.box(s * 0.32, 1.26, 0.72, 0.04, 0.14, 0.12, INK);
    return k.geometry();
}
export function model(kind) { return cached('m:' + kind, () => { const g = MODELS[kind](); if (!g.attributes.color) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new T.BufferAttribute(c, 3)); } if (!g.attributes.aGlow) g.setAttribute('aGlow', new T.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); if (!g.attributes.normal) g.computeVertexNormals(); return g; }); }
export const makeModel = (kind, shadow) => mesh(model(kind), shadow);

// ----- the pet wagon: your free pedal cart. You sit on its seat (SEATS.wagon.y high) and pedal; your pet rides in the basket behind
// (pets.js 'carry' mode at SEATS.wagon.pet, no wider than SEATS.wagon.fit) -----
export const SEATS = { wagon: { y: 1.62, dy: 1.62 - 2.55, pose: 'kart', pet: { x: 0, y: 1.34, z: -2.0 }, fit: 1.9 } };
function wagonGeo() {
    const k = kit(), red = 0xe8504a, steel = 0x8a8c94;
    k.box(0, 0.95, 0, 2.2, 0.26, 5.5, red, { soft: true }); k.box(0, 0.95, 0, 2.3, 0.1, 5.6, CREAM);
    k.box(0, 1.42, 2.3, 1.9, 0.72, 0.9, red, { soft: true }); k.box(0, 1.46, 2.77, 0.6, 0.4, 0.05, CREAM); for (const [x, y] of [[-0.22, 1.74], [0, 1.82], [0.22, 1.74]]) k.box(x, y, 2.77, 0.16, 0.18, 0.05, CREAM);
    // the steering: a column, handlebars with a bell
    k.box(0, 2.1, 1.72, 0.16, 1.5, 0.16, steel, { rx: -0.5 }); k.box(0, 2.72, 1.36, 1.7, 0.18, 0.18, INK); for (const s of [-1, 1]) k.box(s * 0.8, 2.72, 1.36, 0.36, 0.24, 0.24, CREAM, { soft: true });
    k.box(0.44, 2.9, 1.36, 0.24, 0.2, 0.24, GOLD, { soft: true });
    // the seat
    k.box(0, 1.34, -0.1, 1.7, 0.52, 1.3, CREAM, { soft: true }); k.box(0, 2.0, -0.74, 1.7, 1.1, 0.3, CREAM, { soft: true }); k.box(0, 2.0, -0.9, 1.5, 0.9, 0.06, red);
    // the basket: wicker in bands, a checked cloth over its rim, a paw on its back
    k.box(0, 1.2, -2.0, 2.36, 0.2, 2.1, WICKER2);
    for (let i = 0; i < 3; i++) { const c = i % 2 ? WICKER2 : WICKER, y = 1.46 + i * 0.3; for (const s of [-1, 1]) { k.box(s * 1.12, y, -2.0, 0.16, 0.3, 2.1, c, { soft: true }); k.box(0, y, -2.0 + s * 0.98, 2.36, 0.3, 0.16, c, { soft: true }); } }
    for (const s of [-1, 1]) { k.box(s * 1.12, 2.26, -2.0, 0.24, 0.16, 2.2, WICKER2, { soft: true }); k.box(0, 2.26, -2.0 + s * 0.98, 2.46, 0.16, 0.24, WICKER2, { soft: true }); }
    for (let i = 0; i < 7; i++) k.box(-0.96 + i * 0.32, 2.2, -3.09, 0.32, 0.36, 0.06, i % 2 ? 0xffffff : red);
    k.box(0, 1.6, -3.08, 0.44, 0.34, 0.05, CREAM); for (const [x, y] of [[-0.24, 1.86], [0, 1.94], [0.24, 1.86]]) k.box(x, y, -3.08, 0.15, 0.17, 0.05, CREAM);
    k.box(0, 1.33, -2.0, 2.0, 0.08, 1.76, 0xfff4e2);
    // a pennant on a pole
    k.box(-1.12, 3.3, -2.98, 0.1, 2.0, 0.1, 0xf4f0e8); k.quad([-1.12, 4.3, -2.98], [-1.12, 3.7, -2.98], [-2.1, 4.0, -2.98], [-2.1, 4.0, -2.98], GOLD); k.quad([-1.12, 3.7, -2.98], [-1.12, 4.3, -2.98], [-2.1, 4.0, -2.98], [-2.1, 4.0, -2.98], GOLD);
    // axles, the pedals' bracket
    for (const z of [1.95, -2.0]) k.box(0, 0.8, z, 2.5, 0.16, 0.16, steel);
    k.box(0, 1.0, 1.05, 0.2, 0.5, 0.2, steel);
    return k.geometry();
}
function wheelsGeo(r) { const k = kit(); for (const s of [-1, 1]) wheel(k, s * 1.32, r, 0.42, 0xe8504a); return k.geometry(); }
function crankGeo() { const k = kit(); k.box(0, 0, 0, 1.3, 0.12, 0.12, 0x8a8c94); for (const s of [-1, 1]) { k.box(s * 0.56, s * 0.2, 0, 0.1, 0.5, 0.12, 0x8a8c94); k.box(s * 0.82, s * 0.42, 0, 0.5, 0.12, 0.34, INK); } return k.geometry(); }
// makeVehicle('wagon') (or { id: 'wagon' }): a group; group.userData.roll(dt, speed) turns its wheels and pedals as it goes
export function makeVehicle(v) {
    const id = typeof v === 'string' ? v : v && v.id;
    if (id !== 'wagon') return new T.Group();
    const root = new T.Group();
    root.add(mesh(cached('v:wagon', wagonGeo)));
    const fw = mesh(cached('v:wheelF', () => wheelsGeo(0.78))), bw = mesh(cached('v:wheelB', () => wheelsGeo(0.8))), cr = mesh(cached('v:crank', crankGeo), false);
    fw.position.set(0, 0.78, 1.95); bw.position.set(0, 0.8, -2.0); cr.position.set(0, 1.2, 1.05);
    root.add(fw, bw, cr);
    root.userData.roll = (dt, speed) => { const a = (speed || 0) * dt / 0.8; fw.rotation.x += a; bw.rotation.x += a; cr.rotation.x += a * 0.5; };
    root.userData.seat = SEATS.wagon;
    return root;
}

// ----- a pet's bed (BED_COLORS[i]); the pet lies BED_H up -----
export const BED_COLORS = [0xe8705a, 0x5a9ae8, 0x6ac87a, 0xb48aff, 0xffc84a, 0xff8ab4];
export const BED_H = 0.52;
function bedGeo(c) {
    const k = kit(), c2 = dk(c), cush = 0xfff4e2;
    k.box(0, 0.2, 0, 4.2, 0.4, 3.6, c2, { soft: true });
    k.box(0, 0.62, -1.56, 4.2, 0.9, 0.56, c, { soft: true }); for (const s of [-1, 1]) k.box(s * 1.84, 0.62, 0, 0.56, 0.9, 3.6, c, { soft: true });
    for (const s of [-1, 1]) k.box(s * 1.3, 0.48, 1.56, 1.6, 0.6, 0.5, c, { soft: true });
    k.box(0, 0.4, 0.05, 3.3, 0.28, 2.9, cush, { soft: true });
    // a paw stitched on the front, a little pillow
    k.box(0, 0.5, 1.82, 0.4, 0.3, 0.04, cush); for (const [x, y] of [[-0.22, 0.72], [0, 0.8], [0.22, 0.72]]) k.box(x, y, 1.82 - Math.abs(x) * 0.0, 0.14, 0.15, 0.04, cush);
    k.box(-1.05, 0.62, -0.95, 0.9, 0.24, 0.6, c2, { soft: true, ry: 0.3 });
    return k.geometry();
}
export function makeBed(i) { const c = BED_COLORS[((i | 0) % BED_COLORS.length + BED_COLORS.length) % BED_COLORS.length]; return mesh(cached('bed:' + c, () => bedGeo(c))); }

// ----- a food bowl: bowl.userData.setFull(on) -----
export function makeBowl(full) {
    const root = new T.Group(), food = makeModel('bowlFood', false);
    root.add(makeModel('bowl'), food);
    food.visible = !!full;
    root.userData.setFull = (on) => { food.visible = !!on; };
    return root;
}

// ----- bath bubbles: suds on the water and bubbles drifting up from it (one instanced mesh; show(x, y, z) / hide()) -----
export class BathBubbles {
    constructor(n) {
        this.n = n || 14;
        this.group = new T.Group(); this.group.visible = false; scene.add(this.group);
        this.foam = makeModel('foam', false); this.group.add(this.foam);
        this.mesh = new T.InstancedMesh(cached('bubble', () => new T.SphereGeometry(0.5, 8, 6)), cached('bubbleMat', () => new T.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.78, depthWrite: false, toneMapped: false })), this.n);
        this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.group.add(this.mesh);
        this.seed = Array.from({ length: this.n }, (_, i) => ({ a: i * 2.4, r: 0.3 + (i * 0.37) % 1.2, s: 0.22 + (i * 0.53) % 0.34, v: 0.9 + (i * 0.29) % 0.8, o: (i * 0.61) % 1 }));
        this.m4 = new T.Matrix4();
    }
    show(x, y, z, scale) { this.group.position.set(x, y, z); this.group.scale.setScalar(scale || 1); this.group.visible = true; }
    hide() { this.group.visible = false; }
    update(dt, t) {
        if (!this.group.visible) return;
        for (let i = 0; i < this.n; i++) {
            const b = this.seed[i], k = (t * b.v * 0.35 + b.o) % 1, s = b.s * Math.min(1, k * 6) * (k > 0.9 ? (1 - k) * 10 : 1);
            this.m4.makeScale(s, s, s).setPosition(Math.cos(b.a + t * 0.6) * b.r + Math.sin(t * 2 + i) * 0.12, 0.3 + k * 3.4, Math.sin(b.a + t * 0.6) * b.r);
            this.mesh.setMatrixAt(i, this.m4);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
    }
}

// ----- held things: on the character's right side, at hand height -----
const HELD = { ball: 'ball', parcel: 'parcel' };
export function makeHeld(kind) {
    const k = HELD[kind];
    if (!k) return null;
    const m = makeModel(k, false);
    if (k === 'parcel') m.scale.setScalar(0.9);
    return m;
}

// ----- people: blocky townsfolk (baked into one draw each), a name over the ones who matter -----
const NPC_LOOKS = {
    keeper: { shirt: 0x4aa86a, shorts: 0x7a5a3a, socks: 0x5a4030, hair: 0xb85a2a, skin: 0xf2c9a0 },
    vet: { shirt: 0xf4f6f8, shorts: 0x3a6a8a, socks: 0xffffff, hair: 0x2a1a10, skin: 0xd8a070 },
    baker: { shirt: 0xfff4e2, shorts: 0x7a4a36, socks: 0xffffff, hair: 0xe8c060, skin: 0xf0c8a8 },
    clerk: { shirt: 0xf4c85a, shorts: 0x2a2a3a, socks: 0x2a2a3a, hair: 0x3a2a1a, skin: 0xe8b890 },
    spa: { shirt: 0x8ad0e0, shorts: 0xffffff, socks: 0xffffff, hair: 0x8a4a2a, skin: 0xc88a5a },
};
Object.assign(NPC_LOOKS, { counselor: { shirt: 0x3f9a8a, shorts: 0xb8a06a, socks: 0xb8a06a, hair: 0x2a1a10, skin: 0xd8a070 }, carer: { shirt: 0xe8884a, shorts: 0x3a6a9a, socks: 0x3a6a9a, hair: 0x2a1a10, skin: 0x8a5a3a }, visitorA: { shirt: 0x8a5ad8, shorts: 0x3a4a7a, socks: 0x3a4a7a, hair: 0x6a3a1a, skin: 0xf0c8a8 }, visitorB: { shirt: 0xff8ab4, shorts: 0x5a4a3a, socks: 0xffffff, hair: 0x1a1a1a, skin: 0xc88a5a } });
const WALK_SHIRTS = [0xe8505a, 0x3a9cff, 0x2aa84a, 0xffa01a, 0x8a5ad8, 0x2ac8c8, 0xf4f0e8, 0xff8ab4];
// makeNpc(look, name, scale): a baked, standing figure; makeNpc(look, name, scale, { anim: true }): its root, with root.userData.npc the Npc (below)
export function makeNpc(look, name, scale, o) {
    if (o && o.anim) { const n = new Npc(look, name, scale, o); n.root.userData.npc = n; return n.root; }
    const d = typeof look === 'string' ? NPC_LOOKS[look] || NPC_LOOKS.clerk : look;
    const g = buildRig(d);
    const part = (sx, sy, sz, x, y, z, c) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); g.add(m); };
    if (look === 'keeper') {
        // Juniper: a cream apron with a paw on its pocket, a straw hat, her hair in a bun
        part(1.7, 2.1, 0.12, 0, 2.9, 0.55, 0xfff4e2); part(0.7, 0.5, 0.06, 0, 2.5, 0.63, 0xe8dcc0); part(0.22, 0.2, 0.04, 0, 2.52, 0.67, 0x4aa86a);
        part(2.3, 0.12, 2.3, 0, 5.56, 0, 0xf0d8a0); part(1.36, 0.5, 1.36, 0, 5.84, 0, 0xf0d8a0); part(1.4, 0.16, 1.4, 0, 5.68, 0, 0x4aa86a); part(0.6, 0.6, 0.5, 0, 4.9, -0.8, 0xb85a2a);
    } else if (look === 'vet') { part(2.1, 2.5, 0.14, 0, 2.8, -0.52, 0xf4f6f8); part(0.3, 0.3, 0.06, 0.5, 3.5, 0.53, 0xe8304a); }
    else if (look === 'baker') { part(1.3, 0.5, 1.3, 0, 5.75, 0, 0xffffff); part(1.5, 0.5, 1.5, 0, 6.15, 0, 0xffffff); part(1.7, 1.6, 0.1, 0, 2.7, 0.55, 0xe8a48a); }
    const root = new T.Group();
    root.add(g);
    bakeVC(g, MAT);
    g.children.forEach((c) => { if (c.isMesh) { c.castShadow = true; if (!c.geometry.attributes.aGlow) c.geometry.setAttribute('aGlow', new T.BufferAttribute(new Float32Array(c.geometry.attributes.position.count), 1)); } });
    root.scale.setScalar(scale || 1);
    if (name) { const l = billboard([{ t: name, c: '#ffffff', s: '#10203a', px: 52 }], 4, 256, new V3(0, 7.4, 0), root, true); l.renderOrder = 9; }
    return root;
}
export const walkerLook = (i) => ({ shirt: WALK_SHIRTS[i % WALK_SHIRTS.length], shorts: [0x2a2a3a, 0x3a3a6a, 0x5a4a3a][i % 3], socks: 0xffffff, hair: [0x2a1a10, 0x8a4a2a, 0xe8c060, 0x1a1a1a][i % 4], skin: [0xf2c9a0, 0xd8a070, 0x8a5a3a, 0xe8b890][(i * 3) % 4] });

// where the Rescue Center's people are (world.js builds the furniture round them): Juniper (TW.KEEPER) behind the check-in desk, whose top
// is TW.CENTER.desk.h; Basil (TW.COUNSELOR) behind the office desk; the visitors on a bench against the waiting room's west wall, seat 1.95 high, facing
// east; the carer's rounds of the kennel hall, stopping to tend at the kennel fronts
export const STAFF_SPOTS = {
    visitors: [{ x: -53.4, z: -490, ry: Math.PI / 2, y: 1.95 }, { x: -53.4, z: -481, ry: Math.PI / 2, y: 1.95 }],
    carer: [[-31, -512]],
    carerSteps: [
        { go: [[-47, -523]], speed: 4.2 }, { wait: 3.6, act: 'tend', face: Math.PI }, { go: [[-31, -523]] }, { wait: 1.3, act: 'idle', face: Math.PI },
        { go: [[-15, -523]] }, { wait: 3.2, act: 'tend', face: Math.PI }, { go: [[0, -512], [15, -523]] }, { wait: 3.6, act: 'tend', face: Math.PI },
        { go: [[31, -523]] }, { wait: 2.4, act: 'tend', face: Math.PI }, { go: [[47, -523]] }, { wait: 3.2, act: 'tend', face: Math.PI },
        { go: [[31, -512], [0, -512], [-31, -512]] }, { wait: 1.6, act: 'idle', face: Math.PI / 2 },
    ],
};
// ----- the town's living things: the keeper, the ducks on the pond, townsfolk walking the pavements (half of them with a pet) -----
// (the pavements run 12 studs either side of each road's middle: x or z = +-63 and +-87)
const WALKS = [
    [[-63, -63], [63, -63], [63, 63], [-63, 63]], [[63, 63], [63, -63], [-63, -63], [-63, 63]],
    [[-87, -196], [-87, 196]], [[88.2, 196], [88.2, -196]], [[-196, 87], [196, 87]], [[196, -87], [-196, -87]],
];
const WALK_PETS = ['pup', 'kitten', 'lamb', 'fox', 'bunny', 'piglet'];
export class TownProps {
    constructor(o) {
        o = o || {};
        this.group = new T.Group();
        scene.add(this.group);
        // the Rescue Center's people: Juniper at her desk (typing; looks up and waves when you come in), Basil in his office, a carer
        // pottering in the kennel hall, two visitors on the waiting room's bench (o.staff: false leaves them out)
        const K = TW.KEEPER, Cn = TW.COUNSELOR;
        this.staff = null; this.npcs = [];
        if (o.staff !== false) {
            const S = { ...STAFF_SPOTS, ...(o.spots || {}) };
            const J = new Npc('keeper', K.name, 1, { act: 'type', seed: 0.1 }).place(K.x, K.z, K.ry).setAct('type');
            const Bs = new Npc('counselor', Cn.name, 1, { seed: 0.4 }).place(Cn.x, Cn.z, Cn.ry);
            const Cr = new Npc('carer', null, 1, { seed: 0.7 }).place(S.carer[0][0], S.carer[0][1], Math.PI).run(S.carerSteps);
            const V = S.visitors.map((v, i) => new Npc(i ? 'visitorB' : 'visitorA', null, 1, { seed: 0.2 + i * 0.37 }).place(v.x, v.z, v.ry).sit(true, v.y ?? 1.95).setAct(i ? 'idle' : 'read'));
            this.staff = { juniper: J, basil: Bs, carer: Cr, visitors: V };
            this.npcs = [J, Bs, Cr, ...V];
            for (const n of this.npcs) this.group.add(n.root);
            this.keeper = J.root; this.juniper = J; this.basil = Bs; this.carer = Cr; this.visitors = V;
            if (o.laptop !== false) { const D = TW.CENTER.desk; this.laptop = makeModel('laptop', false); this.laptop.position.set((D.x0 + D.x1) / 2, D.h, D.z0 + 0.9); this.group.add(this.laptop); }
            this.greeted = false; this.watchers = [Cr, ...V];
        }
        // the townsfolk's cars (o.traffic: how many of TRAFFIC; 0 for none; they give way to the Rescue Vans: update's extra.vans)
        this.traffic = o.traffic === 0 || o.traffic === false ? null : new Traffic(this.group, typeof o.traffic === 'number' ? o.traffic : undefined);
        this.cars = this.traffic ? this.traffic.cars : [];
        // the ducks paddling round the pond
        this.duckY = o.duckY ?? 0.1;
        this.ducks = [0, 1, 2, 3, 4].map((i) => { const m = makeModel(i % 3 === 2 ? 'duckW' : 'duck'); m.scale.setScalar(i === 4 ? 0.6 : 1.15); this.group.add(m); return { m, ph: i * 1.4, r: 3.4 + (i % 3) * 2.1, v: (i % 2 ? -1 : 1) * (0.28 + i * 0.04) }; });
        // the townsfolk out for a walk
        this.walkers = [];
        const n = o.walkers ?? 6;
        for (let i = 0; i < n; i++) {
            const npc = makeNpc(walkerLook(i), null, 0.86 + (i % 3) * 0.07), P = WALKS[i % WALKS.length];
            let len = 0; const seg = [];
            for (let j = 0; j < P.length; j++) { const a = P[j], b = P[(j + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(L); len += L; }
            this.group.add(npc);
            const w = { n: npc, path: P, seg, len, t: (i * 0.37) % 1, v: 5 + (i % 3), pet: null, ctx: { x: 0, y: 0, z: 0, ry: 0, speed: 0 } };
            if (i % 2 === 0) { w.pet = createPet({ sp: WALK_PETS[(i / 2) % WALK_PETS.length], stage: 1 + (i % 3) }); this.group.add(w.pet.root); }
            this.walkers.push(w);
        }
    }
    // per frame: the ducks paddle, the walkers walk, the staff and the cars (near: { x, z }: the local player: only the ones you could see are
    // moved and drawn; cars stop for you; extra: { vans: [{ dir: 'out' | 'back', secs }] } every Rescue Van on a drive (yours and the other
    // players': shared/town.js vanPose(dir, secs)): the cars give way to them)
    update(dt, t, near, extra) {
        if (this.traffic) this.traffic.update(dt, near, extra && extra.vans, nightLevel());
        if (this.staff) this.updateStaff(dt, t, near);
        const PD = TW.POND;
        for (const d of this.ducks) { const a = t * d.v + d.ph; d.m.position.set(PD.x + Math.cos(a) * d.r, this.duckY + Math.sin(t * 2 + d.ph) * 0.06, PD.z + Math.sin(a) * d.r * 0.8); d.m.rotation.y = -a + (d.v > 0 ? 0 : Math.PI); d.m.rotation.z = Math.sin(t * 3 + d.ph) * 0.05; }
        for (const w of this.walkers) {
            const P = w.path, n = P.length;
            w.t = (w.t + dt * w.v / w.len) % 1;
            let d = w.t * w.len, i = 0;
            for (; i < n - 1; i++) { if (d <= w.seg[i]) break; d -= w.seg[i]; }
            const a = P[i], b = P[(i + 1) % n], k = d / (w.seg[i] || 1), x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k, ry = Math.atan2(b[0] - a[0], b[1] - a[1]);
            const on = !near || Math.abs(x - near.x) + Math.abs(z - near.z) < 260;
            w.n.visible = on;
            if (on) { w.n.position.set(x, Math.abs(Math.sin(t * 8 + w.v)) * 0.15, z); w.n.rotation.y = ry; }
            if (w.pet) { w.pet.setVisible(on); if (on) { const c = w.ctx; c.x = x; c.z = z; c.ry = ry; c.speed = w.v; w.pet.update(dt, c); } }
        }
    }
    // the staff: drawn and animated when you're near; they watch you come, Juniper waves and talks, Basil talks to you at his desk
    updateStaff(dt, t, near) {
        const S = this.staff, K = S.juniper.root.position, Cn = S.basil.root.position;
        for (const n of this.npcs) { const p = n.root.position, on = !near || Math.abs(p.x - near.x) + Math.abs(p.z - near.z) < 240; n.root.visible = on; if (on) n.update(dt, t); }
        if (this.laptop) this.laptop.visible = S.juniper.root.visible;
        if (!near || !S.juniper.root.visible) return;
        const dj = Math.hypot(near.x - K.x, near.z - K.z), db = Math.hypot(near.x - Cn.x, near.z - Cn.z);
        if (S.juniper.auto) {
            S.juniper.lookAt(dj < 26 ? near : null);
            if (dj < 21 && !this.greeted) { this.greeted = true; S.juniper.wave(2.6); }
            if (dj > 45) this.greeted = false;
            S.juniper.talk(dj < 13);
        }
        if (S.basil.auto) { S.basil.lookAt(db < 26 ? near : null); S.basil.talk(db < 12); }
        for (const n of this.watchers) if (n.auto) { const p = n.root.position; n.lookAt(Math.hypot(near.x - p.x, near.z - p.z) < 16 ? near : null); }
    }
}

// ----- the hidden things: golden pawprints (turning in the air), lost squeaky toys (rocking where they were dropped), runaway
// chicks (hopping on the spot); the ones you haven't found yet -----
const HUNT_KIND = { paws: 'paw', toys: 'toy', chicks: 'chick' };
export class Hunts {
    constructor() {
        this.items = [];
        for (const h of Object.keys(HUNT_KIND)) (TW.HUNT_POS[h] || []).forEach((p, k) => {
            const m = makeModel(HUNT_KIND[h]), s = h === 'paws' ? 0.9 : h === 'toys' ? 1.25 : 1.1;
            m.position.set(p[0], p[1], p[2]); m.scale.setScalar(s); m.rotation.y = (k * 1.3) % 6.28; scene.add(m);
            this.items.push({ h, k, m, y: p[1], s, found: false });
        });
    }
    set(hunts) { for (const it of this.items) { it.found = !!(hunts && hunts[it.h] && hunts[it.h][it.k]); it.m.visible = !it.found; } }
    update(dt, t, me) {
        for (const it of this.items) {
            if (it.found) continue;
            const p = it.m.position, dx = me ? me.x - p.x : 0, dz = me ? me.z - p.z : 0, d = Math.abs(dx) + Math.abs(dz);
            it.m.visible = d < 230;
            if (!it.m.visible) continue;
            if (it.h === 'paws') { it.m.rotation.y += dt * 1.6; p.y = it.y + 1.1 + Math.sin(t * 2.4 + it.k) * 0.3; }
            else if (it.h === 'toys') { it.m.rotation.z = Math.sin(t * 2.2 + it.k) * 0.16; const sq = Math.max(0, Math.sin(t * 1.3 + it.k * 2) - 0.86) * 2; it.m.scale.set(it.s * (1 + sq), it.s * (1 - sq), it.s * (1 + sq)); }
            else { const hop = Math.abs(Math.sin(t * 5 + it.k * 1.7)); p.y = it.y + hop * 0.7; it.m.scale.set(it.s * (1.06 - hop * 0.08), it.s * (0.9 + hop * 0.14), it.s * (1.06 - hop * 0.08)); if (me && d < 40) it.m.rotation.y = Math.atan2(dx, dz) + Math.sin(t * 1.4 + it.k) * 0.5; else it.m.rotation.y += dt * 0.8; }
            if (me && d < 44 && Math.random() < dt * 3) FX.popSpark(FX.tmpV.set(p.x + (Math.random() - 0.5) * 2, p.y + 1 + Math.random() * 2, p.z + (Math.random() - 0.5) * 2), 0xfff6a0);
        }
    }
    // the first unfound one you're touching: { h, k } or null
    touching(x, y, z) {
        for (const it of this.items) {
            if (it.found) continue;
            const p = it.m.position, r = it.h === 'paws' ? 3 : 2.6;
            if (Math.abs(x - p.x) < r && Math.abs(z - p.z) < r && y > it.y - 3 && y < it.y + 6) return it;
        }
        return null;
    }
}

// ----- treat baskets: floating down on their balloons, a beam of light over each -----
export class Drops {
    constructor() {
        this.list = new Map();
        this.beamMat = new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.3, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
        this.beamGeo = new T.CylinderGeometry(1.4, 2.4, 60, 12, 1, true);
    }
    set(indices, seq) {
        const want = new Set(indices);
        for (const [i, d] of this.list) if (!want.has(i) || d.seq !== seq) { scene.remove(d.g); this.list.delete(i); }
        for (const i of indices) {
            if (this.list.has(i) || !TW.DROPS[i]) continue;
            const g = new T.Group(), p = makeModel('basket'); g.add(p);
            const beam = new T.Mesh(this.beamGeo, this.beamMat); beam.position.y = 34; beam.renderOrder = 4; g.add(beam);
            const [x, z] = TW.DROPS[i];
            g.position.set(x, 44, z); scene.add(g);
            this.list.set(i, { g, p, seq, x, z });
        }
    }
    update(dt, t) {
        for (const d of this.list.values()) {
            const y = d.g.position.y, air = y > 0;
            if (air) d.g.position.y = Math.max(0, y - dt * (y > 6 ? 9 : 5));
            // swinging under its balloons on the way down; settled, the balloons still tug at it
            d.p.rotation.z = air ? Math.sin(t * 1.7 + d.x) * 0.12 : Math.sin(t * 1.2 + d.x) * 0.03;
            d.p.rotation.y = air ? t * 0.5 + d.x : d.x;
            d.g.position.x = d.x + (air ? Math.sin(t * 0.9 + d.z) * Math.min(1.5, y * 0.1) : 0);
        }
    }
    touching(x, z) { for (const [i, d] of this.list) if (d.g.position.y < 3 && Math.abs(x - d.x) < 3.5 && Math.abs(z - d.z) < 3.5) return i; return -1; }
}

// ----- what a task shows you: the beacon over where you're going, its ring, the guide arrow by you, a course's rings, pickups -----
export class Guide {
    constructor() {
        this.beam = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, 90, 14, 1, true), new T.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.32, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
        this.beam.renderOrder = 4; scene.add(this.beam);
        this.disc = new T.Mesh(new T.RingGeometry(2.6, 3.6, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffe02a, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
        this.disc.renderOrder = 3; scene.add(this.disc);
        this.arrow = makeModel('arrow', false); this.arrow.renderOrder = 8; scene.add(this.arrow);
        this.rings = [0, 1].map(() => { const m = makeModel('ring', false); scene.add(m); return m; });
        this.picks = [];
        this.target = null;
        this.show(null);
        this.setRings(null);
    }
    // target: { x, y, z, r } or null
    show(target) {
        this.target = target;
        const on = !!target;
        this.beam.visible = on; this.disc.visible = on; this.arrow.visible = on;
        if (on) { this.beam.position.set(target.x, (target.y || 0) + 45, target.z); this.disc.position.set(target.x, (target.y || 0) + 0.2, target.z); this.disc.scale.setScalar((target.r || 4) / 3.6); }
    }
    // the next rings of a course: [[x, z] or [x, z, y], ...] (the first is the one to go through)
    setRings(list) {
        this.rings.forEach((m, i) => {
            const p = list && list[i];
            m.visible = !!p;
            if (p) { m.position.set(p[0], (p[2] || 0) + 3.6, p[1]); m.scale.setScalar(i ? 0.7 : 1); }
        });
        if (list && list.length > 1) this.rings[0].lookAt(list[1][0], this.rings[0].position.y, list[1][1]);
    }
    // the things to pick up: [[x, z, kind], ...] (kind: a model's name)
    setPicks(list) {
        for (const p of this.picks) scene.remove(p);
        this.picks = (list || []).map(([x, z, kind]) => { const m = makeModel(kind); m.position.set(x, kind === 'parcel' ? 1 : 0, z); scene.add(m); return m; });
    }
    update(dt, t, me) {
        if (this.target && me) {
            // the arrow floats by your chest, pointing at the target (gone once you're there)
            const dx = this.target.x - me.x, dz = this.target.z - me.z, d = Math.hypot(dx, dz);
            this.arrow.position.set(me.x + dx / (d || 1) * 3.4, me.y + 2.6 * (me.k || 1) + Math.sin(t * 4) * 0.15, me.z + dz / (d || 1) * 3.4);
            this.arrow.rotation.set(0, Math.atan2(dx, dz), 0);
            this.arrow.visible = d > 7;
            this.disc.material.opacity = 0.6 + 0.3 * Math.sin(t * 5);
            this.disc.rotation.y = t;
            this.beam.material.opacity = Math.min(0.32, Math.max(0, (d - 10) / 160));
            this.beam.visible = d > 10;
        }
        for (const m of this.rings) if (m.visible) m.rotation.z += dt * 1.5;
        for (const p of this.picks) p.rotation.y += dt * 1.6;
    }
}

// ----- the fetch ball in the air (yours and everyone else's): it flies, bounces a few times and rolls to a stop, and lies there
// until the pet picks it up (remove(ball)) or it's been a while -----
export const BALL_G = 60;
export class Balls {
    constructor() { this.list = []; }
    // returns the ball: { m (its mesh: m.position is what a fetching pet runs to), landed, rest }; onLand(position, ball) at its first bounce
    throw(kind, x, y, z, vx, vy, vz, onLand) {
        const m = makeModel('ball', false);
        m.position.set(x, y, z); scene.add(m);
        const b = { m, vx, vy, vz, t: 0, kind, onLand, landed: false, rest: false };
        this.list.push(b);
        return b;
    }
    remove(b) { const i = this.list.indexOf(b); if (i >= 0) { scene.remove(b.m); this.list.splice(i, 1); } }
    // ground: (x, z) -> y (the hill), or nothing for flat ground
    update(dt, ground) {
        for (let i = this.list.length - 1; i >= 0; i--) {
            const b = this.list[i], p = b.m.position;
            b.t += dt;
            if (b.t > 14) { scene.remove(b.m); this.list.splice(i, 1); continue; }
            if (b.rest) continue;
            b.vy -= BALL_G * dt;
            p.x += b.vx * dt; p.y += b.vy * dt; p.z += b.vz * dt;
            const sp = Math.hypot(b.vx, b.vz);
            b.m.rotation.x += dt * (3 + sp * 0.8); b.m.rotation.z += dt * sp * 0.2;
            const gy = (typeof ground === 'function' ? ground(p.x, p.z) : 0) + 0.42;
            if (p.y <= gy) {
                p.y = gy;
                if (!b.landed) { b.landed = true; if (b.onLand) b.onLand(p, b); }
                if (b.vy < -7) { b.vy = -b.vy * 0.48; b.vx *= 0.72; b.vz *= 0.72; if (b.vy > 9) FX.dust(FX.tmpV.copy(p), 2, 0.4, 0xe8f0d0); }
                else { b.vy = 0; const k = Math.exp(-dt * 2.6); b.vx *= k; b.vz *= k; if (sp < 0.6) { b.vx = b.vz = 0; b.rest = true; } }
            }
        }
    }
}

// =====================================================================================================================================
// ----- vehicles: the Rescue Van and the townsfolk's cars -----
// One vehicle is a handful of meshes made from cached geometry: the body (a lofted shell with the cab, the seats and the dash inside it, one
// draw), the glass (tinted, see-through, one draw), the lamps (their own vertex colours, so the brake lights and the indicators can change
// without a second material), the livery (the lettering is a decal), the four wheels (one instanced mesh), and, for the van, the two rear
// doors, the ramp and the steering wheel. Far away it is one plain box-built mesh and the lamps.
// Vehicle frame: origin on the road under the middle, nose toward +z, the vehicle's left is +x (the driver sits on the left).
const V_CREAM = 0xf7f0dc, V_TEAL = 0x2a8f82, V_TEALD = 0x1f6e64, V_GOLD = 0xf2b73a, V_DARK = 0x2b2e36, V_CHROME = 0xc4cad2, V_RUBBER = 0x24262c, V_SEAT = 0x2f9a8c;
const LAMP_MAT = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const GLASS_MAT = new T.MeshLambertMaterial({ color: 0x182632, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false });
const BEAM_MAT = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
const mat4 = new T.Matrix4(), quat = new T.Quaternion(), eul = new T.Euler(), vec = new T.Vector3(), vone = new T.Vector3(1, 1, 1);
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

// a cross-section of a body: 14 points round it from the underside, up the +x side, over the roof, down the -x side
//   w: half width at the belt, wt: half width at the roof edge, yb: underside, ys: top of the sill (the lower colour), yBelt: where the glass
//   starts, yWin: top of the glass, yTop: the roof, crown: how much the roof bulges
function ring(z, r) {
    const { w, wt, yb } = r, ys = r.ys ?? yb + 1.2, yBelt = r.yBelt, yWin = r.yWin ?? yBelt, yTop = r.yTop, cr = r.crown ?? 0.1, c = w * 0.8;
    return { z, pts: [[0, yb], [c, yb], [w, yb + 0.45], [w, ys], [w, yBelt], [w * 0.985, yWin], [wt, yTop], [0, yTop + cr], [-wt, yTop], [-w * 0.985, yWin], [-w, yBelt], [-w, ys], [-w, yb + 0.45], [-c, yb]] };
}
// the shell: faces left out for the glass (win.side: the pairs of rings whose side windows are open; win.top: the ones whose roof is glass)
function shell(k, rings, pal, win) {
    k.loft(rings, (r, f) => {
        if (f === 4 || f === 9) { if (win.side.includes(r)) return null; return pal.body; }
        if (f === 6 || f === 7) { if (win.top.includes(r)) return null; return pal.roof ?? pal.body; }
        if (f === 0 || f === 13) return pal.under;
        if (f === 1 || f === 2 || f === 11 || f === 12) return pal.sill;
        if (f === 5 || f === 8) return pal.pillar ?? pal.body;
        return pal.body;
    });
}
function capRing(k, R, dir, c) {
    let y0 = 1e9, y1 = -1e9; for (const p of R.pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const cy = (y0 + y1) / 2, m = R.pts.length;
    for (let f = 0; f < m; f++) { const a = R.pts[f], b = R.pts[(f + 1) % m]; k.faceTo([0, cy, R.z], [a[0], a[1], R.z], [b[0], b[1], R.z], [b[0], b[1], R.z], [0, 0, dir], c); }
}
// the glass over the openings left in the shell
function glassFor(g, rings, win, c) {
    const P = (R, i) => [R.pts[i][0], R.pts[i][1], R.z];
    for (const r of win.side) { const A = rings[r], B = rings[r + 1]; for (const [i, j] of [[4, 5], [9, 10]]) g.quad(P(A, i), P(A, j), P(B, j), P(B, i), c); }
    for (const r of win.top) { const A = rings[r], B = rings[r + 1]; for (const [i, j] of [[6, 7], [7, 8]]) g.quad(P(A, i), P(A, j), P(B, j), P(B, i), c); }
}
// a wheel on its axle (x): tread, sidewalls, a silver rim, a hub cap; eight to sixteen sides
function wheelGeoFor(r, w, n, hub) {
    const k = kit(), a = (i) => i / n * Math.PI * 2, cs = (i) => [Math.cos(a(i)), Math.sin(a(i))], X = w / 2;
    const ringQ = (rIn, rOut, x, c, dx) => { for (let i = 0; i < n; i++) { const [c0, s0] = cs(i), [c1, s1] = cs(i + 1); k.faceTo([x, rIn * c0, rIn * s0], [x, rOut * c0, rOut * s0], [x, rOut * c1, rOut * s1], [x, rIn * c1, rIn * s1], [dx, 0, 0], c); } };
    for (let i = 0; i < n; i++) { const [c0, s0] = cs(i), [c1, s1] = cs(i + 1); k.faceTo([-X, r * c0, r * s0], [X, r * c0, r * s0], [X, r * c1, r * s1], [-X, r * c1, r * s1], [0, (c0 + c1) / 2, (s0 + s1) / 2], V_RUBBER); }
    for (const s of [-1, 1]) {
        ringQ(r * 0.7, r, s * X, 0x30333a, s);
        ringQ(r * 0.34, r * 0.7, s * (X + 0.015), 0xb9c0c8, s);
        for (let i = 0; i < n; i++) { const [c0, s0] = cs(i), [c1, s1] = cs(i + 1); k.faceTo([s * (X + 0.05), 0, 0], [s * (X + 0.05), r * 0.34 * c0, r * 0.34 * s0], [s * (X + 0.05), r * 0.34 * c1, r * 0.34 * s1], [s * (X + 0.05), r * 0.34 * c1, r * 0.34 * s1], [s, 0, 0], hub); }
    }
    return k.geometry();
}
// lamps: boxes whose vertex colours change (head, tail / brake, the left and right indicators)
function lampSet() {
    const k = new Kit(), groups = { head: [], tail: [], indL: [], indR: [] };
    return { k, groups, box(grp, x, y, z, sx, sy, sz, o) { const n0 = k.pos.length / 3; k.box(x, y, z, sx, sy, sz, 0xffffff, o); groups[grp].push([n0, k.pos.length / 3]); } };
}
// lamp colours: [r, g, b] per state
const LAMPC = {
    head: [[0.74, 0.79, 0.83], [1.0, 0.96, 0.7]],
    tail: [[0.34, 0.08, 0.08], [0.72, 0.13, 0.13], [1.0, 0.23, 0.16]],
    ind: [[0.5, 0.3, 0.07], [1.0, 0.66, 0.12]],
};
// the pools of light the headlamps throw on the road at night (additive, fading)
function beamGeo(x0, wn, wf, z0, z1) {
    const pos = [], col = [], v = (x, z, c) => { pos.push(x, 0.24, z); col.push(c * 0.8, c * 0.74, c * 0.5); };
    for (const s of [-1, 1]) {
        const cx = s * x0, nl = [cx - wn, z0, 0], nc = [cx, z0, 0.5], nr = [cx + wn, z0, 0], fl = [cx - wf, z1, 0], fc = [cx, z1, 0], fr = [cx + wf, z1, 0];
        for (const t of [[nl, fc, nc], [nl, fl, fc], [nc, fc, fr], [nc, fr, nr]]) for (const q of t) v(q[0], q[1], q[2]);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeBoundingSphere();
    return g;
}
const mirrorDo = (fn) => { fn(1); fn(-1); };
// a paw: a pad and four toes (c), in the plane facing +z (or -z: dz), centred (x, y, z), s the size of the pad
function pawBoxes(k, x, y, z, s, c, dz) {
    const d = dz || 1;
    k.box(x, y - s * 0.12, z, s * 0.95, s * 0.7, 0.06, c, { soft: true });
    for (const [dx, dy] of [[-0.62, 0.52], [-0.22, 0.86], [0.22, 0.86], [0.62, 0.52]]) k.box(x + dx * s, y + dy * s * 0.9, z, s * 0.3, s * 0.4, 0.06 * d, c, { soft: true });
}

// ----- the livery decals: drawn once on a canvas, shared by every van (and the delivery truck on its own) -----
const decals = new Map();
const FONT = "'Fredoka', 'Arial Rounded MT Bold', 'Trebuchet MS', system-ui, sans-serif";
function pawPath(x, cx, cy, s) {
    x.beginPath(); x.ellipse(cx, cy + s * 0.22, s * 0.52, s * 0.42, 0, 0, Math.PI * 2); x.fill();
    for (const [dx, dy, rot] of [[-0.62, -0.26, -0.5], [-0.22, -0.62, -0.15], [0.22, -0.62, 0.15], [0.62, -0.26, 0.5]]) { x.beginPath(); x.ellipse(cx + dx * s, cy + dy * s, s * 0.2, s * 0.27, rot, 0, Math.PI * 2); x.fill(); }
}
function decalTex(key, W, H, draw) {
    let d = decals.get(key);
    if (d) return d;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'), tex = texFrom(cv);
    draw(x);
    d = { tex, mat: selfLit(new T.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })) };
    // the letters are drawn again once the page's rounded font is there
    if (document.fonts && document.fonts.load) document.fonts.load("700 80px 'Fredoka'").then(() => { x.clearRect(0, 0, W, H); draw(x); tex.needsUpdate = true; }, () => {});
    decals.set(key, d);
    return d;
}
// 1024 x 1024: the van's side (top, 1024 x 688), a round paw badge (bottom left, 256 square), a number plate (bottom middle, 512 x 128)
function drawVanDecals(x) {
    const T0 = '#2a8f82', T1 = '#1f6e64', GOLD = '#f2b73a', INKC = '#2a3a3a';
    x.textBaseline = 'middle'; x.textAlign = 'center'; x.lineJoin = 'round';
    // the side panel: a wave of teal along the bottom with a gold line over it, the badge, the lettering
    x.fillStyle = T0; x.beginPath(); x.moveTo(0, 688); x.lineTo(0, 612); x.bezierCurveTo(260, 650, 520, 560, 1024, 572); x.lineTo(1024, 688); x.closePath(); x.fill();
    x.strokeStyle = GOLD; x.lineWidth = 12; x.beginPath(); x.moveTo(0, 590); x.bezierCurveTo(260, 628, 520, 538, 1024, 550); x.stroke();
    // badge
    x.fillStyle = T0; x.beginPath(); x.arc(150, 150, 118, 0, 6.3); x.fill();
    x.strokeStyle = '#f7f0dc'; x.lineWidth = 8; x.beginPath(); x.arc(150, 150, 100, 0, 6.3); x.stroke();
    x.fillStyle = '#f7f0dc'; pawPath(x, 150, 152, 74);
    // tagline, top right
    x.textAlign = 'left'; x.fillStyle = T1;
    let px = fitFont(x, 'SUNNY HILLS RESCUE CENTER', 640, 50, 600, FONT); x.fillText('SUNNY HILLS RESCUE CENTER', 300, 106);
    x.fillStyle = '#6a7a78'; px = fitFont(x, 'Every animal deserves a home', 640, 44, 500, FONT); x.fillText('Every animal deserves a home', 300, 168);
    // PAW HAVEN, big
    x.textAlign = 'center'; x.fillStyle = T0; x.strokeStyle = '#f7f0dc'; x.lineWidth = 0;
    px = fitFont(x, 'PAW HAVEN', 940, 230, 700, FONT); x.fillText('PAW HAVEN', 512, 336);
    // RESCUE between two rules
    x.fillStyle = T1; px = fitFont(x, 'R E S C U E', 520, 130, 700, FONT); x.fillText('R E S C U E', 512, 478);
    x.fillStyle = GOLD; x.fillRect(60, 470, 150, 14); x.fillRect(814, 470, 150, 14);
    // the badge
    x.save(); x.translate(0, 720);
    x.fillStyle = T0; x.beginPath(); x.arc(128, 128, 116, 0, 6.3); x.fill();
    x.strokeStyle = '#f7f0dc'; x.lineWidth = 8; x.beginPath(); x.arc(128, 128, 98, 0, 6.3); x.stroke();
    x.fillStyle = '#f7f0dc'; pawPath(x, 128, 132, 72);
    x.restore();
    // the number plate
    x.save(); x.translate(300, 720);
    x.fillStyle = '#f4f1e6'; x.beginPath(); x.roundRect(2, 2, 508, 124, 18); x.fill();
    x.strokeStyle = '#1f6e64'; x.lineWidth = 6; x.beginPath(); x.roundRect(8, 8, 496, 112, 14); x.stroke();
    x.fillStyle = T0; x.fillRect(14, 14, 62, 100); x.fillStyle = '#f7f0dc'; pawPath(x, 45, 66, 24);
    x.fillStyle = INKC; px = fitFont(x, 'PAW 101', 380, 92, 700, FONT); x.fillText('PAW 101', 296, 68);
    x.restore();
}
const VAN_UV = { side: [0, 1 - 688 / 1024, 1, 1], badge: [0, 1 - 976 / 1024, 256 / 1024, 1 - 720 / 1024], plate: [300 / 1024, 1 - 848 / 1024, 812 / 1024, 1 - 720 / 1024] };

// ----- the Rescue Van's model (cached) -----
const VW = 2.7;                // half the body's width (the wheels bulge to 3.1: VAN.w / 2)
const VAN_WHEELS = [[VW + 0.05, 3.9, 1], [-VW - 0.05, 3.9, 1], [VW + 0.05, -3.0, 0], [-VW - 0.05, -3.0, 0]];
const VAN_SEATS = {
    driver: { x: 0.4, y: 3.1, z: 1.45, dy: 0.55, pose: 'kart' },
    passenger: { x: -1.85, y: 3.0, z: 1.45, fit: 2.0 },
    crate: { x: 0, y: 2.55, z: -3.4, fit: 2.6, ry: Math.PI },
};
let vanM = null;
function vanModel() {
    if (vanM) return vanM;
    const k = kit(), g = new Kit(), L = lampSet(), W = VW;
    const R = (z, o) => ring(z, { w: W, wt: 2.5, yb: 1.1, ys: 2.55, yBelt: 4.6, yWin: 6.95, yTop: 7.4, ...o });
    const rings = [
        R(6.05, { w: 2.5, wt: 2.3, yb: 1.7, ys: 2.2, yBelt: 3.5, yWin: 3.5, yTop: 3.6, crown: 0 }),
        R(5.55, { w: 2.62, wt: 2.45, yb: 1.25, ys: 2.4, yBelt: 3.95, yWin: 3.95, yTop: 4.1, crown: 0.05 }),
        R(4.45, { wt: 2.55, yBelt: 4.55, yWin: 4.55, yTop: 4.68, crown: 0.05 }),
        R(3.0, { wt: 2.4, yWin: 6.9, yTop: 7.15, crown: 0 }),
        R(0.6, {}),
        R(-5.6, {}),
        R(-6.05, { w: 2.66, wt: 2.42, yTop: 7.3 }),
    ];
    const win = { side: [2, 3], top: [2] };
    shell(k, rings, { body: V_CREAM, sill: V_TEAL, under: V_DARK }, win);
    capRing(k, rings[0], 1, V_CREAM);
    glassFor(g, rings, win, 0x182632);
    const B = (x, y, z, sx, sy, sz, c, o) => k.box(x, y, z, sx, sy, sz, c, o);

    // ----- the front: bumper, grille with the paw badge, headlamps, plate, wipers -----
    B(0, 1.62, 6.0, 5.3, 0.8, 0.5, 0x363a42, { soft: true });
    B(0, 1.28, 6.02, 4.3, 0.22, 0.4, V_TEAL, { soft: true });
    B(0, 2.78, 6.1, 1.9, 1.1, 0.12, V_DARK);
    for (const y of [2.38, 2.7, 3.02]) B(0, y, 6.17, 1.9, 0.1, 0.06, V_CHROME);
    B(0, 2.7, 6.22, 0.9, 0.9, 0.06, V_TEAL, { soft: true }); pawBoxes(k, 0, 2.66, 6.27, 0.5, V_CREAM);
    mirrorDo((s) => {
        B(s * 1.8, 3.0, 6.08, 1.35, 0.86, 0.14, V_DARK, { soft: true });
        L.box('head', s * 1.75, 3.0, 6.16, 1.05, 0.62, 0.16, { soft: true });
        L.box(s > 0 ? 'indL' : 'indR', s * 2.2, 2.55, 6.14, 0.5, 0.3, 0.12);
        L.box(s > 0 ? 'indL' : 'indR', s * 2.69, 3.0, 5.2, 0.12, 0.26, 0.5);          // the side repeater
        L.box('head', s * 1.65, 1.62, 6.3, 0.5, 0.26, 0.1);                             // a fog lamp
        // wipers on the windscreen
        B(s * 0.8, 5.0, 4.27, 1.5, 0.05, 0.07, V_DARK, { rx: 1.04 });
    });
    // ----- the sides: arches behind the wheels, door seams and handles, mirrors, steps, a fuel flap, the gold stripe -----
    for (const [wx, wz, front] of VAN_WHEELS) {
        const s = Math.sign(wx);
        B(s * (W + 0.03), 2.32, wz, 0.1, 2.44, 3.7, 0x22252b, { soft: true });
    }
    mirrorDo((s) => {
        for (const z of [0.7, 4.0]) B(s * (W + 0.02), 3.55, z, 0.05, 2.0, 0.07, 0x9a9484);                  // the cab door's edges
        B(s * (W + 0.05), 4.1, 1.2, 0.1, 0.16, 0.8, V_CHROME);                                          // handle
        B(s * (W + 0.5), 5.3, 3.75, 0.9, 0.12, 0.12, V_DARK);                                           // the mirror's arm
        B(s * (W + 0.95), 5.45, 3.75, 0.36, 1.3, 0.7, V_DARK, { soft: true });
        B(s * (W + 0.78), 5.45, 3.75, 0.04, 1.1, 0.56, 0xa9bccd);
        B(s * (W + 0.2), 1.45, 0.4, 0.5, 0.18, 3.6, V_DARK);                                            // a step under the doors
        B(s * (W + 0.03), 2.52, 0.4, 0.06, 0.16, 3.6, V_GOLD);                                            // the gold line along the sill
    });
    B(W + 0.03, 3.5, -5.2, 0.1, 0.55, 0.55, V_CHROME, { soft: true });                                   // the fuel flap
    // ----- the roof: a vent, a bar, a rack -----
    B(0.8, 7.55, -3.2, 1.6, 0.26, 1.5, 0xe9e6dc, { soft: true });
    B(-1.0, 7.52, -1.0, 1.0, 0.2, 1.0, 0xe9e6dc, { soft: true });
    // ----- the rear: bumper, plate, tail lamps, the frame the doors close against, the high brake lamp, the exhaust -----
    B(0, 1.55, -6.12, 5.4, 0.8, 0.45, 0x363a42, { soft: true });
    B(0, 1.28, -6.12, 4.2, 0.22, 0.4, V_TEAL, { soft: true });
    B(0, 1.12, -6.45, 5.0, 0.12, 0.28, V_DARK);                                                         // the step
    B(0, 1.5, -5.98, 5.3, 0.8, 0.2, V_DARK);                                                            // under the floor: closed
    B(0, 7.12, -5.98, 5.0, 0.5, 0.3, V_CREAM, { soft: true });                                          // the header
    mirrorDo((s) => {
        B(s * 2.48, 4.3, -5.95, 0.4, 5.2, 0.3, V_CREAM);
        L.box('tail', s * 2.5, 3.6, -6.17, 0.36, 1.5, 0.14);
        L.box(s > 0 ? 'indL' : 'indR', s * 2.5, 2.55, -6.17, 0.36, 0.5, 0.14);
        L.box('tail', s * 2.45, 1.7, -6.38, 0.5, 0.22, 0.1);
        B(s * 2.0, 1.05, -6.6, 0.7, 0.5, 0.5, 0x363a42);
    });
    L.box('tail', 0, 7.04, -6.16, 1.5, 0.18, 0.08);
    B(1.6, 1.28, -6.5, 0.5, 0.5, 0.9, V_CHROME);                                                        // exhaust
    // ----- the cab inside (seen through the glass): floor, doors' insides, the bulkhead, the dash, two seats -----
    B(0, 1.95, 2.4, 5.2, 0.15, 4.2, 0x3a3d46);
    B(0, 4.6, 0.3, 5.2, 5.4, 0.16, 0xc9c6bb);                                                           // the bulkhead behind the seats
    mirrorDo((s) => { B(s * 2.52, 3.3, 2.45, 0.1, 2.5, 4.3, 0x6a6f7a); B(s * 2.5, 6.75, 2.0, 0.1, 0.2, 3.4, 0x2a2e36); });
    B(0, 7.05, 1.85, 5.2, 0.12, 3.4, 0xd8d4c4);                                                         // the headliner
    B(0, 4.05, 4.1, 5.2, 0.7, 0.9, 0x4a4d57, { soft: true });                                           // the dash
    B(0.4, 4.62, 3.95, 2.0, 0.5, 0.6, 0x33363e, { soft: true });                                       // the instrument hood
    B(0, 3.4, 4.0, 5.2, 2.0, 0.2, 0x33363e);                                                            // the toe board
    B(0, 3.4, 3.7, 0.8, 1.4, 0.7, 0x2a2d34, { soft: true });                                            // the centre stack
    B(-1.35, 4.5, 4.05, 1.6, 0.14, 0.5, 0x2a2d34);
    B(0, 4.64, 4.25, 4.8, 0.1, 0.3, 0x1a1c22);                                                          // the cowl's shadow
    B(0.2, 4.7, 4.1, 0.4, 0.3, 0.4, V_GOLD, { soft: true });                                            // a gold paw tag
    for (const sx of [1, -1]) {
        const x = sx > 0 ? 0.4 : -1.85, c = V_SEAT;
        B(x, 2.3, 1.35, 1.5, 0.7, 1.6, 0x2a2d34);                                                       // the pedestal
        B(x, 2.8, 1.45, 1.9, 0.42, 2.0, c, { soft: true });                                             // the cushion (its top, 3.0, is the seat)
        B(x, 4.4, 0.6, 1.9, 2.8, 0.5, c, { soft: true, rx: -0.1 });                                    // the back
        B(x, 5.55, 0.48, 1.05, 0.7, 0.4, c, { soft: true, rx: -0.1 });                                  // the headrest
        B(x - sx * 0.45, 4.1, 0.9, 0.06, 1.6, 0.12, V_CREAM);                                           // a seat belt
    }
    // ----- the cargo bay inside: floor, walls with a teal band, a light, the arches -----
    B(0, 1.88, -2.9, 5.2, 0.14, 6.4, 0x5a5f69);
    for (const z of [-5.4, -3.2, -1.0]) B(0, 1.96, z, 5.1, 0.05, 0.12, 0x3e424b);
    mirrorDo((s) => {
        B(s * 2.52, 4.45, -2.9, 0.1, 5.2, 6.4, 0xe9e6dc);
        B(s * 2.5, 2.9, -2.9, 0.12, 1.9, 6.4, V_TEALD);
        for (const z of [-5.2, -3.6, -2.0, -0.4]) B(s * 2.48, 4.9, z, 0.1, 3.4, 0.14, 0xcfcbbd);
        B(s * 2.3, 2.5, -3.0, 0.5, 1.2, 1.9, 0x3a3d46, { soft: true });                                 // the wheel arch bulging in
    });
    B(0, 7.02, -2.9, 5.2, 0.1, 6.4, 0xf0ede4);
    B(0, 6.95, -2.9, 0.7, 0.06, 5.4, 0xffffff, { glow: 1 });                                            // the ceiling light
    // ----- the padded pet crate: tray, cushion, padded walls and lid, trim, a name card, a toy -----
    {
        const zc = -3.45, len = 4.1, c = V_SEAT, c2 = 0x3fb0a0, cream = 0xfff4e2;
        B(0, 2.1, zc, 4.3, 0.3, len + 0.1, V_TEALD, { soft: true });
        B(0, 2.33, zc, 3.5, 0.26, len - 0.4, cream, { soft: true });
        pawBoxes(k, 0, 2.5, zc + 0.2, 0.7, 0xf0d9b8, 1);
        for (const s of [-1, 1]) {
            B(s * 1.98, 3.9, zc, 0.5, 3.4, len, c, { soft: true });
            B(s * 1.74, 3.9, zc, 0.06, 3.0, len - 0.5, c2);
            B(s * 2.0, 5.52, zc, 0.62, 0.2, len + 0.1, cream, { soft: true });
        }
        B(0, 3.9, zc + len / 2 - 0.2, 4.4, 3.4, 0.5, c, { soft: true });
        B(0, 3.9, zc + len / 2 - 0.45, 3.5, 3.0, 0.06, c2);
        B(0, 5.62, zc, 4.45, 0.45, len + 0.1, c, { soft: true });
        B(0, 5.4, zc - len / 2 + 0.1, 4.3, 0.32, 0.4, cream, { soft: true });                          // the lintel over the open end
        B(0.9, 5.05, zc - len / 2 - 0.1, 0.9, 0.7, 0.05, 0xffffff); pawBoxes(k, 0.9, 5.05, zc - len / 2 - 0.14, 0.3, V_TEAL, -1);   // a name card
        B(-0.9, 2.62, zc - 0.6, 0.9, 0.3, 0.3, 0xf2d49a, { soft: true, ry: 0.5 });                      // a bone toy
        B(-1.35, 2.62, zc - 0.55, 0.3, 0.36, 0.34, 0xf2d49a, { soft: true });
    }
    // ----- the lamps' own geometry, the livery decals, the glass is ready -----
    const dg = new Kit(), dec = (a, b, c, d, uv) => dg.quad(a, b, c, d, 0xffffff, { uv });
    {
        const s = VAN_UV.side, L0 = 0.45, L1 = -5.95, y0 = 2.55, y1 = 6.85, xs = W + 0.045;
        dec([xs, y0, L0], [xs, y0, L1], [xs, y1, L1], [xs, y1, L0], s);                                  // the left side (facing +x): reads toward the tail
        dec([-xs, y0, L1], [-xs, y0, L0], [-xs, y1, L0], [-xs, y1, L1], s);                              // the right side (facing -x)
        const b = VAN_UV.badge;
        dec([xs, 3.0, 2.6], [xs, 3.0, 1.2], [xs, 4.4, 1.2], [xs, 4.4, 2.6], b); dec([-xs, 3.0, 1.2], [-xs, 3.0, 2.6], [-xs, 4.4, 2.6], [-xs, 4.4, 1.2], b);   // cab doors: a badge
        const p = VAN_UV.plate;
        dec([-1.0, 1.4, 6.285], [1.0, 1.4, 6.285], [1.0, 1.9, 6.285], [-1.0, 1.9, 6.285], p);
        dec([1.0, 1.4, -6.375], [-1.0, 1.4, -6.375], [-1.0, 1.9, -6.375], [1.0, 1.9, -6.375], p);
    }
    // ----- the rear doors (each in the frame of its hinge, which is the door's outer edge), the ramp, the steering wheel -----
    const doorGeo = (s) => {
        const d = kit(), hw = 2.3, y0 = 0, h = 5.0, cx = -s * hw / 2;
        d.box(cx, h / 2, 0, hw, h, 0.22, V_CREAM);
        d.box(cx, 0.65, -0.115, hw, 1.3, 0.04, V_TEAL);                                                  // (the doors' outside faces -z)
        d.box(cx, 1.36, -0.12, hw, 0.1, 0.04, V_GOLD);
        d.box(cx, 3.5, -0.115, hw * 0.72, 1.7, 0.04, 0x1d2a34);                          // a dark window
        d.box(cx - s * hw * 0.38, 2.3, -0.16, 0.12, 0.9, 0.08, V_CHROME);                                // the handle
        pawBoxes(d, cx, 0.62, -0.15, 0.62, V_CREAM, -1);
        for (const y of [0.6, 2.5, 4.4]) d.box(-s * 0.05, y, -0.1, 0.14, 0.4, 0.16, 0x4a4e58);           // hinges are on the outer edge
        return d.geometry();
    };
    const rampGeo = () => {
        const d = kit(), len = 4.7, hw = 2.15;
        d.box(0, -0.09, -len / 2, hw * 2, 0.18, len, 0x9aa0a8);
        for (const s of [-1, 1]) d.box(s * (hw - 0.12), 0.1, -len / 2, 0.24, 0.26, len, V_TEAL);
        for (let i = 0; i < 9; i++) d.box(0, 0.02, -0.35 - i * 0.5, hw * 2 - 0.5, 0.05, 0.14, 0x6e747c);
        d.box(0, 0.0, -len + 0.1, hw * 2, 0.12, 0.2, V_GOLD);
        return d.geometry();
    };
    const steerGeo = () => {
        const d = kit(), n = 12, r = 0.75;
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; d.box(Math.cos(a) * r, Math.sin(a) * r, 0, 0.44, 0.16, 0.2, 0x30333a, { rz: a + Math.PI / 2 }); }
        for (const a of [0, 2.1, 4.2]) d.box(Math.cos(a + 1.57) * r * 0.5, Math.sin(a + 1.57) * r * 0.5, 0, 0.12, r, 0.12, 0x30333a, { rz: a });
        d.box(0, 0, 0.02, 0.5, 0.5, 0.2, V_TEAL, { soft: true });
        return d.geometry();
    };
    // ----- the plain far version, and the lamps' share of it -----
    const f = kit();
    f.box(0, 1.8, 0, 5.4, 1.5, 12.0, V_TEAL, { soft: true });
    f.box(0, 4.95, -2.8, 5.4, 4.9, 6.9, V_CREAM);
    f.box(0, 3.55, 3.1, 5.4, 2.0, 5.8, V_CREAM);
    f.box(0, 5.8, 1.7, 5.3, 3.0, 2.6, 0x23323d); f.box(0, 7.2, 1.7, 5.4, 0.5, 2.6, V_CREAM);
    f.box(0, 2.75, 5.9, 5.0, 1.2, 0.4, 0x363a42);
    for (const [wx, wz] of VAN_WHEELS) f.box(wx, 1.4, wz, 0.8, 2.8, 2.8, V_RUBBER);
    // the headlamps' pools on the road
    vanM = {
        body: k.geometry(), glass: g.geometry(), lamps: L, decal: dg.geometry(), far: f.geometry(), wheel: wheelGeoFor(1.4, 0.8, 14, V_TEAL), wheels: VAN_WHEELS, wr: 1.4, wb: 6.9, ay: 1.4, lod: 190,
        doorL: doorGeo(1), doorR: doorGeo(-1), ramp: rampGeo(), steer: steerGeo(), beam: beamGeo(1.8, 0.7, 3.2, 6.6, 34),
    };
    return vanM;
}

// ----- a vehicle on the road: the model's meshes, the springs, the wheels, the lamps -----
const spring = (s, target, dt, w, z) => { s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt; s.x += s.v * dt; };
class Vehicle {
    // M: a model from vanModel() or carModel(); o: { van: true }
    constructor(M, o) {
        this.M = M; this.van = !!(o && o.van);
        const root = this.root = new T.Group();
        const tilt = this.tilt = new T.Group(); tilt.position.y = M.ay; root.add(tilt);
        const body = this.body = new T.Group(); body.position.y = -M.ay; tilt.add(body);
        const add = (g, parent, shadow) => { const m = mesh(g, shadow); (parent || body).add(m); return m; };
        this.bodyM = add(M.body);
        this.glassM = new T.Mesh(M.glass, GLASS_MAT); this.glassM.renderOrder = 3; body.add(this.glassM);
        this.lampG = M.lamps.k.geometry(); this.lampG.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(this.lampG.attributes.position.count * 3).fill(0.5), 3));
        this.lampM = new T.Mesh(this.lampG, LAMP_MAT); body.add(this.lampM);
        this.decalM = null;
        if (M.decal) { this.decalM = new T.Mesh(M.decal, M.decalMat); this.decalM.renderOrder = 4; body.add(this.decalM); }
        this.farM = add(M.far); this.farM.visible = false;
        this.beamM = new T.Mesh(M.beam, BEAM_MAT); this.beamM.renderOrder = 5; this.beamM.visible = false; root.add(this.beamM);
        const n = M.wheels.length;
        this.wheelsM = new T.InstancedMesh(M.wheel, MAT, n); this.wheelsM.frustumCulled = false; this.wheelsM.castShadow = true; this.wheelsM.receiveShadow = true; root.add(this.wheelsM);
        this.spin = 0; this.steer = 0; this.t = 0;
        this.pitch = { x: 0, v: 0 }; this.roll = { x: 0, v: 0 }; this.heave = { x: 0, v: 0 };
        this.night = 0; this.engine = false; this.shake = 0; this.ind = 0; this.indHold = 0; this.hazard = false; this.lampKey = -1; this.far = false; this.lastPose = null;
        this.near = [this.bodyM, this.glassM, this.wheelsM];
        if (this.van) {
            this.doorK = 0; this.doorWant = 0; this.doors = [M.doorL, M.doorR].map((g, i) => { const s = i ? -1 : 1, h = new T.Group(); h.position.set(s * 2.3, 1.95, -6.18); h.add(mesh(g)); body.add(h); return h; });
            this.ramp = new T.Group(); this.ramp.position.set(0, 1.95, -6.0); this.ramp.add(mesh(M.ramp)); body.add(this.ramp);
            this.steerP = new T.Group(); this.steerP.position.set(0.4, 4.25, 3.2); this.steerP.rotation.order = 'YXZ'; this.steerP.rotation.set(-0.45, Math.PI, 0);
            this.steerM = mesh(M.steer); this.steerP.add(this.steerM); body.add(this.steerP);
            this.near.push(this.doors[0], this.doors[1], this.ramp, this.steerP);
            this.setDoorsNow(0);
        }
        this.setFar(false);
        this.drawLamps();
    }
    setFar(f) {
        f = !!f; if (f === this.far && this.shown) return;
        this.far = f; this.shown = true;
        for (const o of this.near) o.visible = !f;
        if (this.van) this.ramp.visible = this.doorK > 0.001 && !f;
        if (this.decalM) this.decalM.visible = !f;
        this.farM.visible = f;
    }
    setLights(n) { this.nightSet = true; this.night = n === true ? 1 : n === false || !n ? 0 : clampN(+n, 0, 1); }
    setEngine(on) { this.engine = !!on; }
    // k 0..1: the rear doors swing open over the first half, the ramp folds down over the second; a boolean is the same as 1 or 0 (it eases there)
    setDoors(k, snap) {
        if (!this.van) return;
        this.doorWant = k === true ? 1 : !k ? 0 : clampN(+k, 0, 1);
        if (snap) { this.doorK = this.doorWant; this.setDoorsNow(this.doorK); }
    }
    setDoorsNow(k) {
        const e = (x) => x * x * (3 - 2 * x), a = e(clampN(k / 0.5, 0, 1)), b = e(clampN((k - 0.42) / 0.58, 0, 1));
        this.doors[0].rotation.y = -a * 1.95; this.doors[1].rotation.y = a * 1.95;
        this.ramp.rotation.x = 1.5708 + (-0.42 - 1.5708) * b;
        this.ramp.visible = k > 0.001 && !this.far;
        this.hazard = k > 0.02;
    }
    // pose: { x, z, ry, v, a, turn, y? } as shared/town.js vanPose gives it
    update(dt, pose) {
        dt = clampN(dt || 0, 0, 0.05);
        const M = this.M, r = this.root, v = pose.v || 0;
        r.position.set(pose.x, pose.y || 0, pose.z); r.rotation.y = pose.ry;
        this.t += dt;
        const cx = camera.position.x - pose.x, cz = camera.position.z - pose.z, d2 = cx * cx + cz * cz, lim = M.lod * (this.far ? 0.85 : 1);
        if ((d2 > lim * lim) !== this.far || !this.shown) this.setFar(d2 > lim * lim);
        if (!this.nightSet) this.night = nightLevel();
        this.indicate(dt, pose);
        this.lampsFor(pose);
        if (this.far) return;
        // wheels: they turn with the road and the front pair steers into a bend
        this.spin += v * dt / M.wr;
        const st = v > 0.4 ? clampN(Math.atan(M.wb * (pose.turn || 0) / Math.max(v * v, 9)), -0.55, 0.55) : 0;
        this.steer += (st - this.steer) * Math.min(1, dt * 9);
        for (let i = 0; i < M.wheels.length; i++) {
            const w = M.wheels[i];
            quat.setFromEuler(eul.set(this.spin, w[2] ? this.steer : 0, 0, 'YXZ'));
            mat4.compose(vec.set(w[0], M.wr, w[1]), quat, vone);
            this.wheelsM.setMatrixAt(i, mat4);
        }
        this.wheelsM.instanceMatrix.needsUpdate = true;
        // the body: it leans out of a bend, dips as it brakes, squats as it pulls away; a small shake when it idles
        spring(this.pitch, clampN(-(pose.a || 0) * 0.0085, -0.055, 0.055), dt, 9, 0.42);
        spring(this.roll, clampN((pose.turn || 0) * 0.0075, -0.085, 0.085), dt, 9, 0.4);
        this.shake += ((this.engine ? 1 : 0) - this.shake) * Math.min(1, dt * 3);
        const sh = this.shake / (1 + v * 0.35);
        this.tilt.rotation.x = this.pitch.x + Math.sin(this.t * 41) * 0.0014 * sh;
        this.tilt.rotation.z = this.roll.x + Math.sin(this.t * 37) * 0.0016 * sh;
        this.body.position.y = -M.ay + (Math.sin(this.t * 53) * 0.5 + Math.sin(this.t * 31.7)) * 0.016 * sh;
        if (this.van) {
            if (this.doorK !== this.doorWant) { this.doorK += clampN(this.doorWant - this.doorK, -dt * 0.9, dt * 0.9); this.setDoorsNow(this.doorK); }
            this.steerM.rotation.z = this.steer * 3.4;
        }
    }
    indicate(dt, pose) {
        const tn = pose.turn || 0;
        if (Math.abs(tn) > 1.6 && (pose.v || 0) > 1) { this.ind = tn > 0 ? 1 : -1; this.indHold = 1.2; } else { this.indHold -= dt; if (this.indHold <= 0) this.ind = 0; }
    }
    lampsFor(pose) {
        const night = this.night > 0.35, braking = (pose.a || 0) < -0.6 || (this.engine && (pose.v || 0) < 0.25 && !this.hazard);
        const on = (this.t * 1.7) % 1 < 0.55 ? 1 : 0;
        const iL = (this.hazard || this.ind > 0) && on ? 1 : 0, iR = (this.hazard || this.ind < 0) && on ? 1 : 0;
        const tail = braking ? 2 : night ? 1 : 0, key = (night ? 1 : 0) | tail << 1 | iL << 3 | iR << 4;
        if (key !== this.lampKey) { this.lampKey = key; this.drawLamps(night, tail, iL, iR); }
        this.beamM.visible = night && !this.far;
    }
    drawLamps(night, tail, iL, iR) {
        const c = this.lampG.attributes.color, a = c.array, G = this.M.lamps.groups;
        const fill = (list, col) => { for (const [v0, v1] of list) for (let i = v0; i < v1; i++) { a[i * 3] = col[0]; a[i * 3 + 1] = col[1]; a[i * 3 + 2] = col[2]; } };
        fill(G.head, LAMPC.head[night ? 1 : 0]); fill(G.tail, LAMPC.tail[tail | 0]); fill(G.indL, LAMPC.ind[iL ? 1 : 0]); fill(G.indR, LAMPC.ind[iR ? 1 : 0]);
        c.needsUpdate = true;
    }
    dispose() { if (this.root.parent) this.root.parent.remove(this.root); this.lampG.dispose(); this.wheelsM.dispose(); }
}

// ----- the Rescue Van -----
// makeVan() -> { root, update(dt, pose), setDoors(k 0..1), setLights(night 0..1), setEngine(on), seats, dispose() }; pose as vanPose gives it
// seats (the van's own frame, nose +z, left +x): driver { x, y (hips), z, dy (feet), pose: 'kart' }, passenger { x, y, z, fit }, crate { x, y, z, fit, ry }
export function makeVan() {
    const M = vanModel();
    if (!M.decalMat) M.decalMat = decalTex('van', 1024, 1024, drawVanDecals).mat;
    const v = new Vehicle(M, { van: true });
    const h = {
        root: v.root, vehicle: v, seats: VAN_SEATS,
        update: (dt, pose) => v.update(dt, pose),
        setDoors: (k, snap) => v.setDoors(k, snap), setLights: (n) => v.setLights(n), setEngine: (on) => v.setEngine(on),
        get doors() { return v.doorK; }, dispose: () => v.dispose(),
    };
    return h;
}

// ----- the townsfolk's cars: our own four (a hatchback, an estate, the Treat Jar's delivery truck, a pickup) -----
// what every car has: bumpers, mirrors, arches, door handles, head, tail and indicator lamps. p: { w, zf, zr, hy, ty, zm, ym, yh, zh, wheels, wr, yb }
function carStd(k, L, p, c) {
    const w = p.w, B = (x, y, z, sx, sy, sz, col, o) => k.box(x, y, z, sx, sy, sz, col, o);
    B(0, p.yb + 0.55, p.zf - 0.1, w * 2 + 0.1, 0.62, 0.42, 0x3a3e46, { soft: true });
    B(0, p.yb + 0.55, p.zr + 0.1, w * 2 + 0.1, 0.62, 0.42, 0x3a3e46, { soft: true });
    B(0, p.yb + 1.0, p.zf + 0.02, w * 0.9, 0.4, 0.1, V_DARK); B(0, p.yb + 1.0, p.zf + 0.07, w * 0.7, 0.07, 0.05, V_CHROME);       // the grille
    B(0, p.yb + 0.52, p.zf + 0.12, 1.5, 0.36, 0.06, 0xf4f1e6); B(0, p.yb + 0.52, p.zr - 0.12, 1.5, 0.36, 0.06, 0xf4f1e6);        // plates
    for (const [wx, wz] of p.wheels) { const top = p.wr * 2 + 0.28; B(Math.sign(wx) * (w + 0.04), (p.yb + top) / 2, wz, 0.1, top - p.yb, p.wr * 2 + 0.9, 0x22252b, { soft: true }); }
    mirrorDo((s) => {
        B(s * (w + 0.35), p.ym, p.zm, 0.6, 0.1, 0.1, V_DARK); B(s * (w + 0.7), p.ym + 0.08, p.zm, 0.3, 0.55, 0.45, c, { soft: true });
        B(s * (w + 0.03), p.yh, p.zh, 0.08, 0.12, 0.6, V_CHROME);
        B(s * (w + 0.02), p.yh - 0.9, p.zh + 1.5, 0.04, 1.5, 0.05, 0x1a1c22);
        L.box('head', s * (w - 0.62), p.hy, p.zf + 0.06, 0.95, 0.42, 0.14, { soft: true });
        L.box(s > 0 ? 'indL' : 'indR', s * (w - 0.18), p.hy - 0.5, p.zf + 0.05, 0.4, 0.2, 0.1);
        L.box('tail', s * (w - 0.6), p.ty, p.zr - 0.06, 0.8, 0.5, 0.14, { soft: true });
        L.box(s > 0 ? 'indL' : 'indR', s * (w - 0.22), p.ty - 0.4, p.zr - 0.05, 0.42, 0.22, 0.1);
    });
}
// a driver, seen through the side window: the town's own little people, one shirt each
function driverFig(k, x, y, z, shirt, skin, hair) {
    k.box(x, y + 1.05, z, 1.35, 1.5, 0.75, shirt, { soft: true });
    k.box(x, y + 2.05, z, 0.85, 0.85, 0.85, skin, { soft: true });
    k.box(x, y + 2.35, z - 0.08, 0.92, 0.35, 0.9, hair);
    for (const s of [-1, 1]) k.box(x + s * 0.5, y + 1.1, z + 0.65, 0.3, 0.3, 1.2, shirt, { rx: -0.25 });
}
function carSeats(k, p, col) {
    const { x0, z0, z1, y } = p;
    for (const x of [-x0, x0]) { k.box(x, y + 0.2, z0, 1.3, 0.4, 1.3, col, { soft: true }); k.box(x, y + 1.15, z0 - 0.55, 1.3, 1.6, 0.35, col, { soft: true, rx: -0.12 }); }
    k.box(0, y + 0.2, z1, 3.4, 0.4, 1.2, col, { soft: true }); k.box(0, y + 1.1, z1 - 0.5, 3.4, 1.5, 0.35, col, { soft: true });
}
const carCache = new Map();
const CAR_PAL = {
    sky: { body: 0x5aa8e8, roof: 0xf2f4f6, trim: 0x3a3e46 }, mint: { body: 0x6ac8a0, roof: 0x6ac8a0, trim: 0x3a3e46 }, sun: { body: 0xf2c84a, roof: 0xf2c84a, trim: 0x3a3e46 },
    sage: { body: 0x86a863, roof: 0x86a863, trim: 0x3a3e46 }, rose: { body: 0xe27a86, roof: 0xf4f0e8, trim: 0x3a3e46 },
};
function carModel(kind, variant) {
    const key = kind + ':' + (variant || '');
    let M = carCache.get(key);
    if (M) return M;
    const k = kit(), g = new Kit(), L = lampSet(), dg = new Kit(), pal = CAR_PAL[variant] || CAR_PAL.sky;
    const B = (x, y, z, sx, sy, sz, c, o) => k.box(x, y, z, sx, sy, sz, c, o);
    const body = pal.body, glassC = 0x182632;
    let wheels, wr, wb, far, std, decalMat = null, lod = 170;
    if (kind === 'hatch') {
        const w = 2.1, R = (z, o) => ring(z, { w, wt: 1.85, yb: 0.75, ys: 1.5, yBelt: 2.75, yWin: 4.1, yTop: 4.3, ...o });
        const rings = [
            R(4.8, { w: 1.95, wt: 1.8, yb: 0.95, yBelt: 2.2, yWin: 2.2, yTop: 2.3, crown: 0 }), R(4.3, { w: 2.06, wt: 1.9, yBelt: 2.5, yWin: 2.5, yTop: 2.65, crown: 0.04 }),
            R(2.3, { yBelt: 2.8, yWin: 2.8, yTop: 2.92, crown: 0.04 }), R(0.7, { wt: 1.7, yBelt: 2.82, yWin: 4.05, yTop: 4.25, crown: 0.05 }),
            R(-2.5, { yBelt: 2.85, yWin: 4.0, yTop: 4.2, crown: 0.1 }), R(-4.35, { w: 2.05, wt: 1.75, yBelt: 2.9, yWin: 3.3, yTop: 3.4, crown: 0.05 }),
            R(-4.8, { w: 1.95, wt: 1.75, yb: 0.95, yBelt: 2.85, yWin: 2.9, yTop: 3.0, crown: 0 }),
        ], win = { side: [2, 3, 4], top: [2, 4] };
        shell(k, rings, { body, roof: pal.roof, sill: pal.trim, under: V_DARK, pillar: V_DARK }, win); capRing(k, rings[0], 1, body); capRing(k, rings[6], -1, body); glassFor(g, rings, win, glassC);
        wheels = [[w + 0.05, 2.9, 1], [-w - 0.05, 2.9, 1], [w + 0.05, -2.7, 0], [-w - 0.05, -2.7, 0]]; wr = 1.0; wb = 5.6;
        std = { w, zf: 4.8, zr: -4.8, hy: 1.75, ty: 2.15, zm: 2.2, ym: 3.0, yh: 2.55, zh: -0.1, wheels, wr, yb: 0.75 };
        carStd(k, L, std, body);
        B(0, 1.2, 0, 4.0, 0.12, 8.4, 0x3a3d46); B(0, 2.55, 1.9, 3.9, 0.7, 0.9, 0x3a3d46, { soft: true }); B(0.95, 2.95, 1.55, 0.9, 0.5, 0.12, 0x2a2d34, { rx: 0.6 });
        carSeats(k, { x0: 0.95, z0: 0.2, z1: -1.7, y: 1.3 }, 0x6a7078); driverFig(k, 0.95, 1.6, 0.15, 0xf2c84a, 0xf2c9a0, 0x3a2618);
        mirrorDo((s) => B(s * 1.95, 2.05, 0.5, 0.1, 1.6, 4.0, 0x4a4e58));
        far = (f) => { f.box(0, 1.9, 0, 4.2, 1.6, 9.6, body, { soft: true }); f.box(0, 3.5, -0.4, 3.6, 1.6, 5.2, 0x23323d); f.box(0, 4.2, -0.6, 3.5, 0.3, 4.4, pal.roof); };
    } else if (kind === 'estate') {
        const w = 2.15, R = (z, o) => ring(z, { w, wt: 1.9, yb: 0.8, ys: 1.55, yBelt: 2.85, yWin: 4.2, yTop: 4.4, ...o });
        const rings = [
            R(5.5, { w: 2.0, wt: 1.85, yb: 1.0, yBelt: 2.3, yWin: 2.3, yTop: 2.4, crown: 0 }), R(5.0, { w: 2.1, wt: 1.95, yBelt: 2.6, yWin: 2.6, yTop: 2.75, crown: 0.04 }),
            R(2.9, { yBelt: 2.9, yWin: 2.9, yTop: 3.02, crown: 0.04 }), R(1.2, { wt: 1.75, yBelt: 2.92, yWin: 4.15, yTop: 4.35, crown: 0.05 }),
            R(-4.7, { yBelt: 2.95, yWin: 4.15, yTop: 4.35, crown: 0.1 }), R(-5.5, { w: 2.0, wt: 1.85, yb: 1.0, yBelt: 2.95, yWin: 4.0, yTop: 4.2, crown: 0.05 }),
        ], win = { side: [2, 3], top: [2] };
        shell(k, rings, { body, roof: pal.roof, sill: pal.trim, under: V_DARK, pillar: V_DARK }, win); capRing(k, rings[0], 1, body); capRing(k, rings[5], -1, body); glassFor(g, rings, win, glassC);
        wheels = [[w + 0.05, 3.3, 1], [-w - 0.05, 3.3, 1], [w + 0.05, -3.2, 0], [-w - 0.05, -3.2, 0]]; wr = 1.05; wb = 6.5;
        std = { w, zf: 5.5, zr: -5.5, hy: 1.85, ty: 2.4, zm: 2.7, ym: 3.1, yh: 2.65, zh: 0.1, wheels, wr, yb: 0.8 };
        carStd(k, L, std, body);
        B(0, 3.2, -5.53, 3.2, 1.25, 0.06, 0x182632);
        mirrorDo((s) => { B(s * 1.55, 4.55, -1.8, 0.14, 0.14, 6.6, V_CHROME); B(s * 1.55, 4.45, 1.0, 0.1, 0.3, 0.1, V_CHROME); B(s * 1.55, 4.45, -4.6, 0.1, 0.3, 0.1, V_CHROME); B(s * 2.0, 2.2, -0.8, 0.1, 1.6, 6.0, 0x4a4e58); });
        B(0, 1.3, 0, 4.1, 0.12, 9.8, 0x3a3d46); B(0, 2.65, 2.2, 3.9, 0.7, 1.0, 0x3a3d46, { soft: true });
        carSeats(k, { x0: 0.95, z0: 0.5, z1: -1.8, y: 1.4 }, 0x8a7a68); driverFig(k, 0.95, 1.7, 0.45, 0xe27a86, 0xd8a070, 0x2a1a10);
        for (const z of [-3.2, -4.4]) B(0, 1.8, z, 3.6, 0.9, 1.0, 0xc89a62, { soft: true });                       // luggage in the back
        far = (f) => { f.box(0, 1.95, 0, 4.3, 1.7, 11, body, { soft: true }); f.box(0, 3.65, -1.2, 3.7, 1.7, 7.4, 0x23323d); f.box(0, 4.4, -1.2, 3.6, 0.3, 7.2, pal.roof); };
    } else if (kind === 'truck') {
        const w = 2.45, R = (z, o) => ring(z, { w, wt: 2.2, yb: 1.2, ys: 2.0, yBelt: 3.4, yWin: 5.2, yTop: 5.5, ...o });
        const rings = [
            R(6.0, { w: 2.3, wt: 2.1, yb: 1.4, yBelt: 2.9, yWin: 2.9, yTop: 3.0, crown: 0 }), R(5.6, { w: 2.4, wt: 2.2, yBelt: 3.3, yWin: 3.3, yTop: 3.5, crown: 0.04 }),
            R(4.2, { yBelt: 3.6, yWin: 3.6, yTop: 3.7, crown: 0.04 }), R(2.9, { wt: 2.0, yBelt: 3.62, yWin: 5.2, yTop: 5.45, crown: 0.05 }),
            R(0.6, { yBelt: 3.62, yWin: 5.2, yTop: 5.55, crown: 0.1 }),
        ], win = { side: [2, 3], top: [2] };
        shell(k, rings, { body: 0xf6efdc, roof: 0xf6efdc, sill: V_DARK, under: V_DARK, pillar: 0xf6efdc }, win); capRing(k, rings[0], 1, 0xf6efdc); capRing(k, rings[4], -1, 0xf6efdc); glassFor(g, rings, win, glassC);
        wheels = [[w + 0.05, 4.1, 1], [-w - 0.05, 4.1, 1], [w + 0.05, -3.6, 0], [-w - 0.05, -3.6, 0]]; wr = 1.15; wb = 7.7; lod = 190;
        std = { w, zf: 6.0, zr: -6.3, hy: 2.25, ty: 3.0, zm: 3.6, ym: 4.2, yh: 3.4, zh: 1.9, wheels, wr, yb: 1.2 };
        carStd(k, L, std, 0xf6efdc);
        const yel = 0xf4c85a, red = 0xd8483a;
        B(0, 4.35, -2.9, 4.9, 4.7, 7.0, yel); B(0, 6.78, -2.9, 5.1, 0.34, 7.2, red); B(0, 2.15, -2.9, 5.1, 0.3, 7.1, V_DARK); mirrorDo((s) => B(s * 2.47, 6.3, -2.9, 0.1, 0.4, 7.0, red));
        B(0, 4.3, -6.42, 4.4, 4.2, 0.1, 0xe0b040); for (const y of [2.8, 3.4, 4.0, 4.6, 5.2, 5.8]) B(0, y, -6.48, 4.2, 0.07, 0.05, 0xc89a30);   // the roller door
        mirrorDo((s) => B(s * (w + 0.05), 2.3, -3.0, 0.1, 0.5, 6.0, V_DARK));
        B(0, 1.5, 3.0, 4.4, 0.12, 6.0, 0x3a3d46); B(0, 3.0, 3.8, 4.2, 0.8, 1.1, 0x3a3d46, { soft: true }); B(0.9, 3.0, 1.0, 1.4, 1.3, 0.7, 0x6a7078, { soft: true }); B(-0.9, 3.0, 1.0, 1.4, 1.3, 0.7, 0x6a7078, { soft: true });
        driverFig(k, 0.9, 1.5, 1.2, 0x3a6a9a, 0xe8b890, 0x6a3a1a);
        far = (f) => { f.box(0, 2.3, 3.6, 4.8, 1.8, 5.4, 0xf6efdc, { soft: true }); f.box(0, 4.3, 1.6, 4.5, 2.2, 2.6, 0x23323d); f.box(0, 4.35, -2.9, 4.9, 4.7, 7.0, yel); f.box(0, 6.78, -2.9, 5.0, 0.3, 7.1, red); };
        // the decal on the box's sides
        const T0 = decalTex('treat', 1024, 512, drawTreatDecals);
        decalMat = T0.mat;
        const xs = 2.45 + 0.04, y0 = 2.55, y1 = 6.5, za = 0.35, zb = -6.25, uv = [0, 0, 1, 1];
        dg.quad([xs, y0, za], [xs, y0, zb], [xs, y1, zb], [xs, y1, za], 0xffffff, { uv }); dg.quad([-xs, y0, zb], [-xs, y0, za], [-xs, y1, za], [-xs, y1, zb], 0xffffff, { uv });
    } else {
        const w = 2.3, R = (z, o) => ring(z, { w, wt: 2.0, yb: 1.0, ys: 1.7, yBelt: 3.1, yWin: 4.6, yTop: 4.9, ...o });
        const rings = [
            R(5.9, { w: 2.15, wt: 2.0, yb: 1.2, yBelt: 2.6, yWin: 2.6, yTop: 2.7, crown: 0 }), R(5.4, { w: 2.25, wt: 2.1, yBelt: 3.0, yWin: 3.0, yTop: 3.15, crown: 0.04 }),
            R(3.5, { yBelt: 3.25, yWin: 3.25, yTop: 3.35, crown: 0.04 }), R(2.1, { wt: 1.85, yBelt: 3.27, yWin: 4.55, yTop: 4.85, crown: 0.05 }),
            R(-0.8, { yBelt: 3.3, yWin: 4.5, yTop: 4.8, crown: 0.08 }),
        ], win = { side: [2, 3], top: [2] };
        shell(k, rings, { body, roof: pal.roof, sill: pal.trim, under: V_DARK, pillar: V_DARK }, win); capRing(k, rings[0], 1, body); capRing(k, rings[4], -1, body); glassFor(g, rings, win, glassC);
        wheels = [[w + 0.05, 3.7, 1], [-w - 0.05, 3.7, 1], [w + 0.05, -3.4, 0], [-w - 0.05, -3.4, 0]]; wr = 1.15; wb = 7.1; lod = 180;
        std = { w, zf: 5.9, zr: -6.4, hy: 2.1, ty: 2.7, zm: 3.2, ym: 4.0, yh: 3.1, zh: 1.4, wheels, wr, yb: 1.0 };
        carStd(k, L, std, body);
        B(0, 4.0, -0.84, 3.4, 1.0, 0.06, 0x182632);
        // the bed: floor, walls, tailgate, wheel boxes, a hay bale and a crate in it
        B(0, 2.2, -3.65, 4.4, 0.3, 5.6, V_DARK); B(0, 1.65, -3.65, 4.5, 1.0, 5.7, body);
        mirrorDo((s) => { B(s * 2.2, 3.05, -3.65, 0.3, 1.7, 5.7, body); B(s * 2.2, 3.95, -3.65, 0.36, 0.14, 5.8, pal.roof); B(s * 1.5, 2.55, -3.5, 0.9, 0.8, 1.9, 0x3a3d46, { soft: true }); });
        B(0, 3.05, -6.3, 4.6, 1.7, 0.3, body); B(0, 3.95, -6.3, 4.7, 0.14, 0.36, pal.roof); B(0, 3.05, -1.0, 4.4, 1.7, 0.3, body);
        B(-0.2, 3.1, -3.6, 2.6, 1.6, 1.6, 0xd8b868, { soft: true }); for (const z of [-3.0, -4.2]) B(-0.2, 3.1, z, 2.64, 1.64, 0.08, 0xa08038);
        B(1.2, 3.0, -5.3, 1.6, 1.4, 1.4, 0x9a6a3a, { soft: true }); B(1.2, 3.74, -5.3, 1.7, 0.1, 1.5, 0xc89a62);
        B(0, 1.6, 2.0, 4.2, 0.12, 6.0, 0x3a3d46); B(0, 3.1, 3.6, 4.1, 0.8, 1.0, 0x3a3d46, { soft: true });
        carSeats(k, { x0: 0.95, z0: 0.9, z1: 0.2, y: 1.7 }, 0x8a7a68); driverFig(k, 0.95, 2.0, 0.85, 0x4a8a5a, 0xf2c9a0, 0xb85a2a);
        far = (f) => { f.box(0, 2.3, 3.0, 4.6, 1.8, 6.0, body, { soft: true }); f.box(0, 4.0, 1.4, 4.1, 1.6, 4.0, 0x23323d); f.box(0, 4.8, 1.4, 4.0, 0.3, 3.6, pal.roof); f.box(0, 2.8, -3.6, 4.6, 1.2, 5.8, body); };
    }
    const f = kit(); far(f);
    for (const [wx, wz] of wheels) f.box(wx, wr, wz, 0.7, wr * 2, wr * 2, V_RUBBER);
    M = { body: k.geometry(), glass: g.geometry(), lamps: L, decal: dg.pos.length ? dg.geometry() : null, decalMat, far: f.geometry(), wheel: wheelGeoFor(wr, 0.7, 12, V_CHROME), wheels, wr, wb, ay: wr, lod, beam: beamGeo(std.w - 0.6, 0.55, 2.6, std.zf + 0.3, std.zf + 24) };
    carCache.set(key, M);
    return M;
}
// 1024 x 512: "THE TREAT JAR" on the side of the delivery truck
function drawTreatDecals(x) {
    const RED = '#d8483a', BR = '#7a4a36';
    x.textBaseline = 'middle'; x.textAlign = 'center'; x.lineJoin = 'round';
    x.fillStyle = RED; x.beginPath(); x.moveTo(0, 512); x.lineTo(0, 440); x.bezierCurveTo(260, 470, 600, 400, 1024, 420); x.lineTo(1024, 512); x.closePath(); x.fill();
    x.fillStyle = '#fff4e2'; fitFont(x, 'THE TREAT JAR', 880, 150, 700, FONT); x.fillText('THE TREAT JAR', 512, 150);
    x.fillStyle = RED; x.fillRect(120, 232, 784, 8);
    x.fillStyle = BR; fitFont(x, 'Fresh biscuits and treats, daily', 800, 64, 500, FONT); x.fillText('Fresh biscuits and treats, daily', 512, 300);
    x.fillStyle = '#fff4e2'; for (const [bx, s] of [[150, 1], [874, -1]]) { x.save(); x.translate(bx, 372); x.rotate(-0.3 * s); x.fillRect(-60, -9, 120, 18); for (const dx of [-60, 60]) for (const dy of [-12, 12]) { x.beginPath(); x.arc(dx, dy, 14, 0, 6.3); x.fill(); } x.restore(); }
}
// a car on the road: makeCar('hatch' | 'estate' | 'truck' | 'pickup', 'sky' | 'mint' | 'sun' | 'sage' | 'rose') -> { root, vehicle, update(dt, pose), setLights(night), dispose() }
export function makeCar(kind, variant) {
    const v = new Vehicle(carModel(kind, variant), {});
    v.setEngine(true);
    return { root: v.root, vehicle: v, update: (dt, pose) => v.update(dt, pose), setLights: (n) => v.setLights(n), dispose: () => v.dispose() };
}

// =====================================================================================================================================
// ----- people who move: the Rescue Center's staff (Juniper, Basil, the carer) and its visitors -----
// One skinned mesh each (one draw): the same blocky body as makeNpc's, on eleven bones so the arms bend at the elbow and the legs at the knee.
// An Npc is { root (a Group: position, rotation.y), update(dt, t), walkTo(points, speed, onArrive), sit(on, seatY), wave(secs), talk(on),
// act('idle' | 'type' | 'read' | 'tend'), lookAt(x, z) / lookAt(null), face(ry), run(steps, loop), stop() }. Whatever moves root (this class
// when it walks, or someone else) the legs follow the speed it sees.
const NPC_LOOKS2 = {
    counselor: { shirt: 0x3f9a8a, shorts: 0xb8a06a, socks: 0xb8a06a, hair: 0x2a1a10, skin: 0xd8a070, acc: 'counselor' },
    carer: { shirt: 0xe8884a, shorts: 0x3a6a9a, socks: 0x3a6a9a, hair: 0x2a1a10, skin: 0x8a5a3a, shoe: 0xe8c040, acc: 'carer' },
    visitorA: { shirt: 0x8a5ad8, shorts: 0x3a4a7a, socks: 0x3a4a7a, hair: 0x6a3a1a, skin: 0xf0c8a8, acc: 'reader' },
    visitorB: { shirt: 0xff8ab4, shorts: 0x5a4a3a, socks: 0xffffff, hair: 0x1a1a1a, skin: 0xc88a5a, acc: 'cap' },
};
// bones: 0 hips, 1 chest, 2 head, 3 left shoulder, 4 left elbow, 5 right shoulder, 6 right elbow, 7 left hip, 8 left knee, 9 right hip, 10 right knee
// (left is +x: the character looks along +z)
function npcGeometry(d, acc) {
    return cached('npc:' + [d.shirt, d.shorts, d.socks, d.hair, d.skin, d.shoe ?? 0, acc].join('|'), () => {
        const k = kit(), bone = [], INKC = 0x1a1420, shoe = d.shoe ?? 0x141418;
        const P = (b, x, y, z, sx, sy, sz, c, o) => { const n0 = k.pos.length / 3; k.box(x, y, z, sx, sy, sz, c, o); for (let i = n0, n1 = k.pos.length / 3; i < n1; i++) bone.push(b); };
        P(1, 0, 3, 0, 2, 2, 1, d.shirt); P(1, 0, 2.06, 0, 2.02, 0.12, 1.02, d.shorts);
        P(2, 0, 4.6, 0, 1.2, 1.2, 1.2, d.skin, { soft: true });
        for (const s of [-1, 1]) { P(2, s * 0.26, 4.72, 0.605, 0.26, 0.24, 0.04, 0xffffff); P(2, s * 0.26 - s * 0.04, 4.71, 0.625, 0.13, 0.18, 0.04, INKC); P(2, s * 0.26, 4.98, 0.61, 0.32, 0.06, 0.04, d.hair); P(2, s * 0.42, 4.5, 0.6, 0.2, 0.12, 0.03, 0xf0a8a0); }
        P(2, 0, 4.34, 0.64, 0.36, 0.07, 0.04, 0x6b2a2a);
        P(2, 0, 5.33, -0.02, 1.3, 0.35, 1.3, d.hair); P(2, 0, 4.95, -0.5, 1.3, 0.75, 0.3, d.hair); P(2, 0, 5.16, 0.56, 1.3, 0.16, 0.2, d.hair);
        for (const [s, sh, el] of [[1, 3, 4], [-1, 5, 6]]) { P(sh, s * 1.5, 3.5, 0, 1, 0.8, 1, d.shirt); P(sh, s * 1.5, 3.0, 0, 0.98, 0.2, 0.98, d.skin); P(el, s * 1.5, 2.4, 0, 0.98, 1.0, 0.98, d.skin); }
        for (const [s, hp, kn] of [[1, 7, 8], [-1, 9, 10]]) { P(hp, s * 0.5, 1.55, 0, 1, 0.9, 1, d.shorts); P(hp, s * 0.5, 1.05, 0, 0.98, 0.1, 0.98, d.socks); P(kn, s * 0.5, 0.65, 0, 0.98, 0.7, 0.98, d.socks); P(kn, s * 0.5, 0.19, 0.12, 1.05, 0.38, 1.34, shoe); }
        if (acc === 'keeper') {
            // Juniper: a cream apron with a paw on its pocket, a straw hat, her hair in a bun
            P(1, 0, 2.9, 0.55, 1.7, 2.1, 0.12, 0xfff4e2); P(1, 0, 2.5, 0.63, 0.7, 0.5, 0.06, 0xe8dcc0); P(1, 0, 2.52, 0.67, 0.22, 0.2, 0.04, 0x4aa86a);
            for (const s of [-1, 1]) P(1, s * 0.62, 4.0, 0.52, 0.16, 0.5, 0.1, 0xfff4e2);
            P(2, 0, 5.56, 0, 2.3, 0.12, 2.3, 0xf0d8a0); P(2, 0, 5.84, 0, 1.36, 0.5, 1.36, 0xf0d8a0); P(2, 0, 5.68, 0, 1.4, 0.16, 1.4, 0x4aa86a); P(2, 0, 4.9, -0.8, 0.6, 0.6, 0.5, d.hair);
        } else if (acc === 'counselor') {
            // Basil: round glasses, a short beard, a lanyard with his badge, a clipboard in his left hand
            for (const s of [-1, 1]) { const x = s * 0.28; P(2, x, 4.8, 0.64, 0.46, 0.05, 0.04, INKC); P(2, x, 4.62, 0.64, 0.46, 0.05, 0.04, INKC); P(2, x - s * 0.21, 4.71, 0.64, 0.05, 0.22, 0.04, INKC); P(2, x + s * 0.21, 4.71, 0.64, 0.05, 0.22, 0.04, INKC); }
            P(2, 0, 4.72, 0.64, 0.12, 0.05, 0.04, INKC);
            P(2, 0, 4.15, 0.5, 1.1, 0.34, 0.3, d.hair, { soft: true }); P(2, 0, 5.4, 0.1, 1.3, 0.18, 1.1, d.hair);
            P(1, 0, 3.45, 0.52, 0.12, 1.2, 0.05, 0xe8504a); P(1, 0, 2.7, 0.54, 0.62, 0.8, 0.05, 0xffffff); P(1, 0, 2.95, 0.57, 0.5, 0.2, 0.03, 0x3f9a8a);
            P(1, 0, 3.7, 0.52, 1.0, 0.1, 0.16, 0xffffff);
            P(4, 2.05, 1.8, 0.35, 0.1, 1.5, 1.15, 0x8a5a3a); P(4, 2.12, 1.8, 0.35, 0.05, 1.3, 0.95, 0xffffff); P(4, 2.16, 2.4, 0.35, 0.06, 0.2, 0.4, 0xc4cad2);
        } else if (acc === 'carer') {
            // the carer: dungarees with a bib and straps, yellow rubber gloves, a red bandana, a bucket
            P(1, 0, 3.05, 0.52, 1.3, 1.3, 0.08, 0x3a6a9a); P(1, 0, 3.0, 0.57, 0.5, 0.4, 0.04, 0x2a5278);
            for (const s of [-1, 1]) P(1, s * 0.52, 3.9, 0.52, 0.2, 0.6, 0.1, 0x3a6a9a);
            for (const s of [-1, 1]) P(s > 0 ? 4 : 6, s * 1.5, 2.1, 0, 1.06, 0.55, 1.06, 0xf2d43a);
            P(2, 0, 5.28, 0, 1.32, 0.3, 1.32, 0xd8483a); P(2, 0, 5.0, -0.7, 0.5, 0.5, 0.3, 0xd8483a, { rx: 0.5 }); P(2, 0, 4.7, -0.74, 0.34, 0.5, 0.2, 0xd8483a, { rx: -0.2 });
            P(6, -1.6, 0.98, 0.35, 0.95, 0.9, 0.95, 0xb8c0c8); P(6, -1.6, 1.46, 0.35, 1.05, 0.08, 1.05, 0x8a929a); P(6, -1.6, 1.62, 0.35, 0.08, 0.3, 0.5, 0x8a929a); P(6, -1.6, 1.0, 0.35, 0.99, 0.18, 0.99, 0xe8504a);
        } else if (acc === 'reader') {
            // a long-haired visitor in a cardigan with a book
            P(2, 0, 4.3, -0.6, 1.34, 1.7, 0.3, d.hair); P(1, 0, 3.0, 0.52, 0.12, 2.0, 0.08, 0xd8c8f0);
            P(1, 0, 3.75, 1.5, 1.7, 1.15, 0.14, 0x3f9a8a, { rx: -0.45 }); P(1, 0, 3.76, 1.44, 1.5, 1.0, 0.1, 0xfff4e2, { rx: -0.45 }); P(1, 0, 3.77, 1.43, 0.06, 1.0, 0.1, 0xd8c8a8, { rx: -0.45 });
        } else if (acc === 'cap') {
            // a visitor in a cap and a backpack
            P(2, 0, 5.42, 0, 1.34, 0.3, 1.34, 0x3a9cff); P(2, 0, 5.3, 0.9, 1.1, 0.1, 0.8, 0x2a7ad8); P(1, 0, 3.1, -0.85, 1.5, 1.8, 0.7, 0xffa01a, { soft: true });
        }
        const g = k.geometry(), n = bone.length, ix = new Uint16Array(n * 4), wt = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) { ix[i * 4] = bone[i]; wt[i * 4] = 1; }
        g.setAttribute('skinIndex', new T.Uint16BufferAttribute(ix, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(wt, 4));
        return g;
    });
}
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const armSet = (S, a, b, c, d, e, f, g, h) => { S[0] = a; S[1] = b; S[2] = c; S[3] = d; S[4] = e; S[5] = f; S[6] = g; S[7] = h; };
const armMix = (P, S, k) => { for (let i = 0; i < 8; i++) P[i] += (S[i] - P[i]) * k; };
const ease1 = (cur, target, rate, dt) => cur + (target - cur) * Math.min(1, rate * dt);
export class Npc {
    // look: a name in NPC_LOOKS ('keeper', 'counselor', 'carer', 'visitorA' ...) or a { shirt, shorts, socks, hair, skin, acc } object
    constructor(look, name, scale, o) {
        o = o || {};
        const d0 = typeof look === 'string' ? NPC_LOOKS2[look] || NPC_LOOKS[look] || NPC_LOOKS.clerk : look, d = d0.acc || typeof look !== 'string' ? d0 : { ...d0, acc: look };
        const root = this.root = new T.Group(), B = {};
        const mk = (parent, x, y, z) => { const b = new T.Bone(); b.position.set(x, y, z); if (parent) parent.add(b); return b; };
        B.hips = mk(null, 0, 2, 0); B.chest = mk(B.hips, 0, 0, 0); B.head = mk(B.chest, 0, 2, 0);
        B.shL = mk(B.chest, 1.5, 1.9, 0); B.elL = mk(B.shL, 0, -1, 0); B.shR = mk(B.chest, -1.5, 1.9, 0); B.elR = mk(B.shR, 0, -1, 0);
        B.hipL = mk(B.hips, 0.5, 0, 0); B.knL = mk(B.hipL, 0, -1, 0); B.hipR = mk(B.hips, -0.5, 0, 0); B.knR = mk(B.hipR, 0, -1, 0);
        this.b = B;
        const m = this.mesh = new T.SkinnedMesh(npcGeometry(d, d.acc || ''), MAT);
        m.castShadow = true; m.receiveShadow = true; m.add(B.hips); root.add(m); root.updateMatrixWorld(true);
        m.bind(new T.Skeleton([B.hips, B.chest, B.head, B.shL, B.elL, B.shR, B.elR, B.hipL, B.knL, B.hipR, B.knR]));
        root.scale.setScalar(scale || 1);
        if (name) { const l = billboard([{ t: name, c: '#ffffff', s: '#10203a', px: 52 }], 4, 256, new V3(0, 7.4, 0), root, true); l.renderOrder = 9; }
        this.name = name || '';
        this.seed = (o.seed ?? Math.random()) * 6.28;
        this.px = 0; this.pz = 0; this.vel = 0; this.ph = this.seed;
        this.path = null; this.pi = 0; this.speed = 6; this.onArrive = null;
        this.script = null; this.si = 0; this.waitT = 0; this.loop = true;
        this.seated = false; this.sitH = 2.25; this.act0 = o.act || 'idle'; this.act = this.act0; this.talking = false; this.waveT = 0;
        this.hasT = false; this.tx = 0; this.tz = 0; this.faceY = null; this.turnTo = true;
        this.w = { walk: 0, sit: 0, talk: 0, type: 0, read: 0, tend: 0, wave: 0 };
        this.pa = new Float64Array(8); this.sa = new Float64Array(8); this.hy = 0; this.t = 0; this.first = true;
        this.auto = true;
    }
    // along the points ([[x, z], ...] or one [x, z]) at speed (studs/s), then onArrive(npc)
    walkTo(pts, speed, onArrive) { this.script = null; this._walk(pts, speed, onArrive); return this; }
    _walk(pts, speed, onArrive) {
        if (typeof speed === 'function') { onArrive = speed; speed = 0; }
        this.path = typeof pts[0] === 'number' ? [pts] : pts.map((p) => (Array.isArray(p) ? p : [p.x, p.z]));
        this.pi = 0; this.speed = speed || 6.5; this.onArrive = onArrive || null;
    }
    stop() { this.path = null; this.script = null; this.onArrive = null; return this; }
    get walking() { return !!this.path; }
    // sit down on something seatY high (a bench's seat is 1.95), or get up
    sit(on, seatY) { this.seated = on !== false; if (seatY !== undefined) this.sitH = seatY + 0.3; return this; }
    wave(secs) { this.waveT = secs === undefined ? 2.4 : secs; return this; }
    talk(on) { this.talking = on !== false; return this; }
    // what the hands do: 'idle', 'type' (at a keyboard), 'read' (a book), 'tend' (bent over, working at something low)
    setAct(a) { this.act0 = this.act = a || 'idle'; return this; }
    lookAt(x, z) { if (x === null || x === undefined) this.hasT = false; else { this.hasT = true; this.tx = typeof x === 'object' ? x.x : x; this.tz = typeof x === 'object' ? x.z : z; } return this; }
    face(ry) { this.faceY = ry; return this; }
    place(x, z, ry) { this.root.position.set(x, this.root.position.y, z); if (ry !== undefined) this.root.rotation.y = ry; this.px = x; this.pz = z; return this; }
    // a little routine: steps [{ go: [x, z] | [[x, z], ...], speed }, { wait: secs, act, face, talk }, ...], over and over
    run(steps, loop) { this.script = steps; this.si = -1; this.loop = loop !== false; this.waitT = 0; this.nextStep(); return this; }
    nextStep() {
        const S = this.script;
        if (!S) return;
        if (++this.si >= S.length) { if (!this.loop) { this.script = null; this.act = this.act0; return; } this.si = 0; }
        const s = S[this.si];
        this.talking = !!s.talk;
        if (s.go) { this.act = this.act0; this._walk(s.go, s.speed || 4.5, () => this.nextStep()); }
        else { this.act = s.act || 'idle'; this.waitT = s.wait || 1; if (s.face !== undefined) this.faceY = s.face; }
    }
    setVisible(on) { this.root.visible = on; }
    update(dt, t) {
        dt = Math.max(0.0001, Math.min(dt || 0.016, 0.05));
        const r = this.root, p = r.position, w = this.w, B = this.b, PA = this.pa, S = this.sa;
        this.t += dt; t = this.t;
        if (this.first) { this.first = false; this.px = p.x; this.pz = p.z; }
        // walking along its path, or the script's pause
        if (this.path) {
            const q = this.path[this.pi], dx = q[0] - p.x, dz = q[1] - p.z, d = Math.hypot(dx, dz), step = this.speed * dt;
            if (d <= step + 0.02) {
                p.x = q[0]; p.z = q[1];
                if (++this.pi >= this.path.length) { const f = this.onArrive; this.path = null; this.onArrive = null; if (f) f(this); }
            } else { p.x += dx / d * step; p.z += dz / d * step; r.rotation.y += wrapA(Math.atan2(dx, dz) - r.rotation.y) * Math.min(1, dt * 9); }
        } else if (this.script && this.waitT > 0 && (this.waitT -= dt) <= 0) this.nextStep();
        const sp = Math.hypot(p.x - this.px, p.z - this.pz) / dt; this.px = p.x; this.pz = p.z;
        this.vel += (Math.min(sp, 14) - this.vel) * Math.min(1, dt * 8);
        const moving = this.vel > 0.6 && !this.seated;
        this.ph += this.vel * dt * 1.5;
        // turning to face something when standing still
        if (!this.path && !this.seated) {
            let want = null;
            if (this.hasT && this.turnTo) { const a = wrapA(Math.atan2(this.tx - p.x, this.tz - p.z) - r.rotation.y); if (Math.abs(a) > 0.75) want = r.rotation.y + a; }
            if (want === null && this.faceY !== null && !this.hasT) want = this.faceY;
            if (want !== null) r.rotation.y += wrapA(want - r.rotation.y) * Math.min(1, dt * 3.5);
        }
        // the weights of what it's doing
        const act = this.act;
        w.walk = ease1(w.walk, moving ? Math.min(1, this.vel / 3) : 0, 9, dt);
        w.sit = ease1(w.sit, this.seated ? 1 : 0, 6, dt);
        w.talk = ease1(w.talk, this.talking && !moving ? 1 : 0, 6, dt);
        w.type = ease1(w.type, act === 'type' && !moving ? 1 : 0, 6, dt);
        w.read = ease1(w.read, act === 'read' && !moving ? 1 : 0, 6, dt);
        w.tend = ease1(w.tend, act === 'tend' && !moving ? 1 : 0, 5, dt);
        w.wave = ease1(w.wave, this.waveT > 0 && !moving ? 1 : 0, 9, dt);
        if (this.waveT > 0) this.waveT -= dt;
        const sd = this.seed, br = Math.sin(t * 1.3 + sd) * 0.03, sw = Math.sin(this.ph), cw = Math.cos(this.ph);
        // the arms: the resting pose, then each thing it's doing mixed over it (shoulders and elbows: x forward is negative, z out; right, then left)
        armSet(S, 0.04 + br, -0.07, -0.1, 0, 0.04 - br, 0.07, -0.1, 0); for (let i = 0; i < 8; i++) PA[i] = S[i];
        if (w.sit > 0.01) { armSet(S, -0.3, -0.14, -1.15, 0, -0.3, 0.14, -1.15, 0); armMix(PA, S, w.sit); }
        if (w.walk > 0.01) { armSet(S, -sw * 0.62, -0.06, -0.3 - 0.25 * Math.max(0, sw), 0, sw * 0.62, 0.06, -0.3 - 0.25 * Math.max(0, -sw), 0); armMix(PA, S, w.walk); }
        if (w.type > 0.01) { armSet(S, -1.0, -0.05, -0.95 + Math.sin(t * 15 + sd) * 0.09, 0, -1.0, 0.05, -0.95 + Math.sin(t * 12 + sd + 2) * 0.09, 0); armMix(PA, S, w.type); }
        if (w.read > 0.01) { armSet(S, -1.15, 0.34, -1.2, 0, -1.15, -0.34, -1.2, 0); armMix(PA, S, w.read); }
        if (w.tend > 0.01) { armSet(S, -1.15 + Math.sin(t * 5.5 + sd) * 0.3, -0.1, -0.35, 0, -1.15 + Math.sin(t * 5.5 + sd + 1.5) * 0.3, 0.1, -0.35, 0); armMix(PA, S, w.tend); }
        if (w.talk > 0.01) {
            armSet(S, -0.9 + Math.sin(t * 2.3 + sd) * 0.45 + Math.sin(t * 3.7) * 0.2, -0.3 + Math.sin(t * 1.7 + sd) * 0.15, -0.9 + Math.sin(t * 3.1 + sd + 1) * 0.5, 0,
                -0.3 + Math.sin(t * 1.9 + sd + 2) * 0.3, 0.2, -0.65 + Math.sin(t * 2.6 + sd) * 0.3, 0);
            armMix(PA, S, w.talk);
        }
        if (w.wave > 0.01) { armSet(S, -2.85, -0.35, -0.25, Math.sin(t * 10) * 0.5, PA[4], PA[5], PA[6], PA[7]); armMix(PA, S, w.wave); }
        B.shR.rotation.set(PA[0], 0, PA[1]); B.elR.rotation.set(PA[2], 0, PA[3]); B.shL.rotation.set(PA[4], 0, PA[5]); B.elL.rotation.set(PA[6], 0, PA[7]);
        // the legs: a walk, or sat with the shins hanging (and swinging a little)
        const ws = w.walk, sit = w.sit, swing = Math.sin(t * 1.9 + sd) * 0.28;
        B.hipL.rotation.x = (-sw * 0.62 * ws) * (1 - sit) + -1.52 * sit;
        B.hipR.rotation.x = (sw * 0.62 * ws) * (1 - sit) + -1.52 * sit;
        B.knL.rotation.x = (Math.max(0, cw) * 0.85 * ws) * (1 - sit) + (1.52 + swing) * sit;
        B.knR.rotation.x = (Math.max(0, -cw) * 0.85 * ws) * (1 - sit) + (1.52 - swing) * sit;
        B.hipL.rotation.z = B.hipR.rotation.z = 0;
        // the body: the bob of a stride, or down on the seat; leaning to its work
        B.hips.position.y = (2 + Math.abs(sw) * 0.14 * ws) * (1 - sit) + this.sitH * sit;
        B.chest.rotation.set(0.05 * ws + 0.07 * sit + 0.14 * w.type + 0.1 * w.read + 0.72 * w.tend + Math.sin(t * 1.3 + sd) * 0.012, sw * 0.14 * ws + Math.sin(t * 1.7 + sd) * 0.08 * w.talk, Math.sin(t * 2.1 + sd) * 0.04 * w.talk);
        // the head: it follows what it watches, or drifts about; down at the keyboard or the book, nodding as it talks
        let hy = Math.sin(t * 0.37 + sd) * (this.seated ? 0.5 : 0.22) * (1 + 0.6 * Math.sin(t * 0.11 + sd));
        if (this.hasT) { const a = wrapA(Math.atan2(this.tx - p.x, this.tz - p.z) - r.rotation.y); hy = Math.max(-1.15, Math.min(1.15, a)); }
        this.hy += (hy - this.hy) * Math.min(1, dt * 6);
        B.head.rotation.set(0.22 * w.type + 0.36 * w.read + 0.28 * w.tend + Math.sin(t * 2.6) * 0.06 * w.talk - (this.hasT ? 0.05 : 0) + Math.sin(t * 0.5 + sd) * 0.03 - 0.1 * w.wave, this.hy - B.chest.rotation.y * 0.5, Math.sin(t * 0.43 + sd) * 0.03);
    }
}
export const makeStaff = (look, name, scale, o) => new Npc(look, name, scale, o);

// =====================================================================================================================================
// ----- the townsfolk's traffic: a few cars looping on the town's roads, in the right-hand lanes -----
// How they drive (keeping their gap, giving way to the Rescue Vans, pulling over for one coming up behind) is client/src/traffic.js, which
// has no drawing in it; this is the drawing: each car's model follows its pose, lights on at night, hidden when far (and the far ones
// the Vehicle draws as one box). When nobody is near the whole lot stands still and costs nothing.
export { TRAFFIC };
const SIM_R = 330, DRAW_R = 340;
class Traffic {
    // n: how many of TRAFFIC (the first n)
    constructor(group, n) {
        this.sim = new TrafficSim(n);
        this.cars = this.sim.cars;
        for (const c of this.cars) { c.car = makeCar(c.spec.kind, c.spec.variant); c.car.root.visible = false; c.shown = false; c.lit = -1; group.add(c.car.root); }
    }
    // me: the local player { x, z, y } (a car stops for you, and only the ones near you are moved and drawn); vans: [{ dir, secs }] every Rescue Van
    // on its drive (yours and the other players'): the cars give way to them; night: 0..1
    update(dt, me, vans, night) {
        const cars = this.cars, cp = camera.position;
        let awake = !me;
        if (me) for (let i = 0; i < cars.length; i++) { const dx = cars[i].px - me.x, dz = cars[i].pz - me.z; if (dx * dx + dz * dz < SIM_R * SIM_R) { awake = true; break; } }
        if (awake) this.sim.step(dt, me, vans);
        const nq = Math.round(night * 20) / 20;
        for (let i = 0; i < cars.length; i++) {
            const c = cars[i], P = c.pose, dx = P.x - cp.x, dz = P.z - cp.z, on = awake && dx * dx + dz * dz < DRAW_R * DRAW_R;
            if (on !== c.shown) { c.shown = on; c.car.root.visible = on; }
            if (!on) continue;
            if (nq !== c.lit) { c.lit = nq; c.car.setLights(nq); }
            c.car.update(dt, P);
        }
    }
}
