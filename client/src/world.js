// Paw Haven, drawn: the roads and sidewalks, every building (from shared/town.js), the insides of your cottage and of the Sunny Hills Rescue
// Center (reception, waiting room, office, kennel hall), the Haven Riding Club (stables, paddock, jumps), Clover Park, Paw Plaza, Breezy Hill,
// the farm, the camp, the beach with its pier and its lighthouse, the sea, the Clover Run round the edge; out of town the north gate, the
// country road with its fields, brook and bridge, and the Rescue Center's lot; the trees, the lamps. And what you bump into.
//
// Everything that never moves is written into vertex-coloured kits, one per 100-stud square of town, batched into ONE draw per material
// (geo.js batchKits: each square still culled on its own; the small things, flowers and bowls and the like, go in kits of their own
// that are only drawn close by). Surfaces are real ones (brick, siding, shingles, asphalt, planks, stone, sand, straw...) from one
// procedural atlas (textures.js), picked per vertex and mapped from the world position, so it costs no UVs, no extra draws and no image
// files. Windows, lamps and lanterns light up after sunset in the shader (townMaterial). The trees and lamp posts are instanced. All the
// signs' lettering is one sheet and one mesh; the boards in Paw Plaza are two more (redrawn only when their numbers change). The sea,
// the pond and the fountain's water are one mesh with a slow shimmer (matte: nothing is reflected); the gulls over the cove one more,
// flown in its shader. Nothing here runs every frame.
//
// Every solid-looking thing is solid: the buildings' boxes come from shared/town.js, the smaller things (benches, fences, lamp posts,
// hay bales, tents...) are added here next to where they're drawn (solid()). What feet stand on is shared/town.js groundY: Breezy Hill
// up, the pond's dish and the shore's shallows a little down.
import { T, V3, scene, camera, texFrom, drawLines, fitFont, groundAt, START_QUALITY, GRASS_GLSL, GRASS_U, setGroundCuts, setGroundFlat, setGroundStream } from './engine.js';
import { Kit, batchKits, rng, nearFade } from './geo.js';
import { CU } from './clock.js';
import { townAtlas, ATLAS_GLSL, CELL } from './textures.js';
import * as TW from '../../shared/town.js';
import { HUNTS, LEADERBOARDS, fmt, raceClock } from '../../shared/config.js';

const LOW = START_QUALITY === 'low';
const tq = new T.Quaternion(), tm = new T.Matrix4(), ts = new V3(), tp = new V3(), te = new T.Euler(), tcol = new T.Color();

// ----- the palette: a seaside town in early summer, in the colours things really are -----
const TRIM = 0xf4efe4, FOUND = 0x9c968c, GLASS = 0x4a6478, FRAME = 0xf2ede2, IRON = 0x2c2f33, WOOD = 0x8a6644, DWOOD = 0x5a4230,
    CONC = 0xc6c2b8, ASPH = 0x565960, WALK = 0xd2cdc0, CURB = 0xdfdbcf, LEAF = 0x4f9440, LEAF2 = 0x3c7c36, HEDGE = 0x427f3a, BRICKC = 0x9a5a48,
    SANDC = 0xead9a8, DIRTC = 0xb4905e, SOIL = 0x6e4e36, STRAWC = 0xe4c66c, ROCKC = 0x9a9488, RED = 0xd8483a, CREAM = 0xfff4e2, PAVE = 0xd8ccb6,
    GRAVELC = 0xd6cbb2, WATERC = 0x9fdcec;
const PETALS = [0xff7aa8, 0xffd24a, 0xffffff, 0xb48cff, 0xff8a4a, 0x6ac8ff];
const shade = (c, k) => tcol.set(c).multiplyScalar(k).getHex();

// (the height of the pale string course round the Rescue Center's walls, outside)
const STRING_Y = 4.8;

// ----- the material: vertex colours, the atlas, the lawn, and aGlow (0 lit, 1 glowing, 2 a fire or a string of little lights: flickering,
// brighter at night, 3 a window: glass by day, warm light at night, 4 a lamp or a lantern: dim by day and bright at night, 5 a window seen from
// inside: bright sky by day, dark at night) -----
const townMats = {};
// fade: dissolve close to the camera (the lamps and the trees: a post right by the lens doesn't hide you)
export function townMaterial(fade) {
    const key = fade ? 'fade' : 'solid';
    if (townMats[key]) return townMats[key];
    const m = new T.MeshLambertMaterial({ vertexColors: true });
    // a geometry without the atlas' cell (the instanced trees and lamps) reads 0: no texture
    m.defaultAttributeValues = { aGlow: [0], aCell: [0] };
    const atlas = townAtlas();
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uNow = CU.uNow; sh.uniforms.uNight = CU.uNight; sh.uniforms.uAtlas = { value: atlas }; sh.uniforms.uSand = GRASS_U.uSand; sh.uniforms.uSand2 = GRASS_U.uSand2;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aGlow; attribute float aCell; uniform float uNow; uniform float uNight; varying float vGlow; varying float vWin; varying float vCell; varying vec3 vWP; varying vec3 vON;`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
float tw = 0.7 + 0.3 * sin(uNow * 1.6 + position.x * 1.7 + position.z * 1.3 + position.y * 0.9);
vGlow = aGlow > 4.5 ? 0.85 * (1.0 - uNight) : aGlow > 3.5 ? 0.15 + 0.85 * uNight : aGlow > 2.5 ? uNight * 0.85 : aGlow > 1.5 ? (0.45 + 0.55 * uNight) * tw : aGlow;
vWin = aGlow > 2.5 && aGlow < 3.5 ? uNight : 0.0;
vCell = aCell; vWP = position; vON = normal;`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GRASS_GLSL + '\nuniform sampler2D uAtlas; uniform float uNight; varying float vGlow; varying float vWin; varying float vCell; varying vec3 vWP; varying vec3 vON;')
            // (CELL.GRASS: the lawn's own colour, worked out as the ground works its own out; every other cell: the atlas)
            .replace('#include <color_fragment>', '#include <color_fragment>\nif (vCell > 29.5) diffuseColor.rgb *= grassCol(vWP.xz, length(vViewPosition)); else ' + ATLAS_GLSL)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.78, 0.45), vWin);
totalEmissiveRadiance += diffuseColor.rgb * (vGlow * 1.1 + 0.1);
diffuseColor.rgb *= (1.0 - vGlow) * (1.0 - 0.2 * uNight);`);
    };
    m.customProgramCacheKey = () => (fade ? 'paw-town' : 'paw-town-solid');
    if (fade) nearFade(m, 'paw-town-fade', 3.5, 9);
    townMats[key] = m;
    return m;
}

// ----- the kits: one per 100-stud square (each culled on its own), one more per square for the small things (drawn only close by), plus
// the ones that come and go (the roofs over the insides) -----
const SQ = 100, DET_FAR = 190;
let kits = new Map(), dets = new Map();
const newKit = () => new Kit({ glow: true, cells: true, noShade: true });
// (useDet: whatever is drawn goes into the small things' kits instead, shown only close by: the Rescue Center's insides, which nobody sees from far)
let useDet = false;
function kitAt(x, z) {
    if (useDet) return detAt(x, z);
    const k = Math.floor(x / SQ) + ',' + Math.floor(z / SQ);
    let kit = kits.get(k);
    if (!kit) { kit = newKit(); kits.set(k, kit); }
    return kit;
}
function detAt(x, z) {
    const k = Math.floor(x / SQ) + ',' + Math.floor(z / SQ);
    let kit = dets.get(k);
    if (!kit) { kit = newKit(); kit.far = DET_FAR; dets.set(k, kit); }
    return kit;
}
const box = (x, y, z, sx, sy, sz, c, o) => kitAt(x, z).box(x, y, z, sx, sy, sz, c, o);
// (a small thing: a flower, a bowl, a cone)
const dbox = (x, y, z, sx, sy, sz, c, o) => detAt(x, z).box(x, y, z, sx, sy, sz, c, o);
// a geometry given one colour (to drop into a kit with addGeo)
function tint(g, c) {
    const col = new T.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new T.BufferAttribute(a, 3));
    return g;
}
// o: { ry, rx, rz (turned: about y last), glow, cell }
function put(kit, g, x, y, z, sx, sy, sz, o) {
    o = o || {};
    tm.compose(tp.set(x, y, z), tq.setFromEuler(te.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), ts.set(sx, sy ?? sx, sz ?? sx));
    kit.addGeo(g, tm, o.glow, o.cell);
}
// the round shapes, one of each per colour: 'cyl' (capped), 'tube' (open), 'cone', 'pyr' (four-sided, its base a square 1 x 1), 'dome', 'ball', 'disc'
// (lying flat)
const shapes = new Map();
function shape(kind, col) {
    const k = kind + col;
    let g = shapes.get(k);
    if (!g) {
        g = kind === 'cyl' ? new T.CylinderGeometry(1, 1, 1, 14) : kind === 'tube' ? new T.CylinderGeometry(1, 1, 1, 14, 1, true) : kind === 'cone' ? new T.ConeGeometry(1, 1, 12)
            : kind === 'pyr' ? new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4) : kind === 'dome' ? new T.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2) : kind === 'ball' ? new T.SphereGeometry(1, 9, 6)
                : new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
        g = tint(g.toNonIndexed(), col);
        if (kind === 'pyr') g.computeVertexNormals();
        shapes.set(k, g);
    }
    return g;
}
// one of them standing at (x, z), from y0 up h, r its radius (a 'pyr': its width; o.rz2: across z, when it isn't the same)
const round = (kind, col, x, y0, z, r, h, o) => put((o && o.kit) || kitAt(x, z), shape(kind, col), x, kind === 'dome' || kind === 'disc' ? y0 : y0 + h / 2, z, r, kind === 'disc' ? 1 : kind === 'ball' ? h / 2 : h, (o && o.rz2) || r, o);

// ----- the small solids: what's drawn here and mustn't be walked through -----
let deco = [];
const solid = (x0, y0, z0, x1, y1, z1, o) => deco.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], ...(o || {}) });
const solidAt = (x, z, w, d, h, y0, o) => solid(x - w / 2, y0 || 0, z - d / 2, x + w / 2, (y0 || 0) + h, z + d / 2, o);

// ----- what must stay clear: the spots things happen at, the doors' pads, where baskets land and things are hidden, the courses. Nothing
// is scattered (a tree, a bush, a rock) where roomAt says no -----
const keepC = [], keepL = [], taken = [];
function keepOut() {
    keepC.length = 0; keepL.length = 0; taken.length = 0;
    for (const s of Object.values(TW.SPOTS)) keepC.push([s.x, s.z, Math.min(s.r, 5) + 1.5]);
    for (const b of TW.BUILDINGS) keepC.push([b.pad.x, b.pad.z, 3.5]);
    for (const [x, z] of TW.DROPS) keepC.push([x, z, 3.5]);
    for (const L of Object.values(TW.HUNT_POS)) for (const [x, , z] of L) keepC.push([x, z, 3]);
    for (const L of Object.values(TW.JOB_POINTS)) for (const [x, z] of L) keepC.push([x, z, 3.5]);
    const lane = (pts, hw) => { for (let i = 1; i < pts.length; i++) keepL.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], hw]); };
    lane(TW.COURSES.parkWalk, 5); lane([TW.TRAIL[0], ...TW.COURSES.cloverRun], 7.5); lane(TW.TRAIL, 6.5);
    // the van's two drives: nothing stands within its width of them
    for (const R of [TW.ROUTES.out, TW.ROUTES.back]) for (let i = 0; i < R.n - 1; i += 4) { const a = R.pts[i], b = R.pts[Math.min(R.n - 1, i + 4)]; keepL.push([a[0], a[1], b[0], b[1], TW.VAN.w / 2 + 1.5]); }
}
function segD(x, z, l) {
    const dx = l[2] - l[0], dz = l[3] - l[1], t = Math.max(0, Math.min(1, ((x - l[0]) * dx + (z - l[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - l[0] - dx * t, z - l[1] - dz * t);
}
// ground something lies on (a path, a bed of flowers, the sand, a yard): no tree grows there
const take = (x0, z0, x1, z1) => taken.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
// is there room at (x, z) for something r wide: not on a road, by a building, on anything drawn so far or on anything that must stay clear
function roomAt(x, z, r) {
    const R = TW.ROAD_W / 2 + TW.WALK_W + r;
    if (Math.abs(x) > TW.EDGE - r || Math.abs(z) > TW.EDGE - r) return false;
    for (const v of TW.ROAD_LINES) if (Math.abs(x - v) < R || Math.abs(z - v) < R) return false;
    for (const b of TW.BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + r + 2 && Math.abs(z - b.z) < b.d / 2 + r + 2) return false;
    for (const c of keepC) if (Math.hypot(x - c[0], z - c[1]) < c[2] + r) return false;
    for (const l of keepL) if (segD(x, z, l) < l[4] + r) return false;
    for (const c of deco) if (x > c.min[0] - r && x < c.max[0] + r && z > c.min[2] - r && z < c.max[2] + r) return false;
    for (const c of taken) if (x > c[0] - r && x < c[2] + r && z > c[1] - r && z < c[3] + r) return false;
    return true;
}

// A building's own frame: local x across its front, local z from its front (-z) to its back, y up. box() and pt() put things in the
// world, turned to face its way.
function frame(b, kit) {
    const side = b.face === 'e' || b.face === 'w';
    const lw = side ? b.d : b.w, ld = side ? b.w : b.d;
    const th = b.th !== undefined ? b.th : { n: 0, s: Math.PI, e: -Math.PI / 2, w: Math.PI / 2 }[b.face] || 0, c = Math.cos(th), s = Math.sin(th);
    const K = kit || kitAt(b.x, b.z);
    const wx = (lx, lz) => b.x + lx * c + lz * s, wz = (lx, lz) => b.z - lx * s + lz * c;
    return {
        lw, ld, th, h: b.h, K,
        // (turned about its own x and z first, then to face the building's way: a roof's slope is right whichever way the building looks)
        box(lx, y, lz, sx, sy, sz, col, o) { K.box(wx(lx, lz), y, wz(lx, lz), sx, sy, sz, col, o ? { ...o, ry: th + (o.ry || 0), order: 'YXZ' } : { ry: th }); },
        pt(lx, y, lz) { return [wx(lx, lz), y, wz(lx, lz)]; },
        quad(a, b2, c2, d, want, col, o) { const W = [want[0] * c + want[2] * s, want[1], -want[0] * s + want[2] * c]; K.faceTo(this.pt(...a), this.pt(...b2), this.pt(...c2), this.pt(...d), W, col, o); },
        // a round shape (shape()) at local (lx, lz), from y0 up h
        round(kind, col, lx, y0, lz, r, h, o) { round(kind, col, wx(lx, lz), y0, wz(lx, lz), r, h, { ...(o || {}), kit: K, ry: th + ((o && o.ry) || 0) }); },
        world(lx, lz) { return { x: wx(lx, lz), z: wz(lx, lz) }; },
        // a solid box in the building's frame (w across, d deep)
        solid(lx, lz, w, d, h, y0, o) { const p = this.pt(lx, 0, lz); solidAt(p[0], p[2], side ? d : w, side ? w : d, h, y0, o); },
        out: { x: -s, z: -c },
    };
}

// ----- pieces -----
// a window on one of the building's walls (side: 0 front, 1 back, 2 left -x, 3 right +x; u: along the wall from its middle): a frame
// standing out from the wall, the glass set back in it (lit at night), glazing bars and a sill; o.plain: just frame and glass (the back
// of a building), o.shut: shutters of that colour
function win(F, side, u, y, w, h, o) {
    const nx = side === 2 ? -1 : side === 3 ? 1 : 0, nz = side === 0 ? -1 : side === 1 ? 1 : 0;
    const fx = nx ? F.lw / 2 * nx : u, fz = nz ? F.ld / 2 * nz : u;
    const at = (a, d, yy, sa, sy, sd, c, oo) => { if (nz) F.box(fx + a, yy, fz + nz * d, sa, sy, sd, c, oo); else F.box(fx + nx * d, yy, fz + a, sd, sy, sa, c, oo); };
    const t = 0.32, dep = 0.36, fc = (o && o.frame) || FRAME;
    at(0, dep / 2, y + h / 2 + t / 2, w + 2 * t, t, dep, fc); at(0, dep / 2, y - h / 2 - t / 2, w + 2 * t, t, dep, fc);
    at(-w / 2 - t / 2, dep / 2, y, t, h, dep, fc); at(w / 2 + t / 2, dep / 2, y, t, h, dep, fc);
    at(0, 0.1, y, w, h, 0.1, GLASS, { glow: 3, cell: CELL.GLASS });
    if (!o || !o.plain) { at(0, 0.2, y, w, 0.14, 0.08, fc); at(0, 0.2, y, 0.14, h, 0.08, fc); at(0, 0.32, y - h / 2 - t - 0.1, w + 1.1, 0.22, 0.62, fc); }
    if (o && o.shut) for (const sd of [-1, 1]) at(sd * (w / 2 + t + 0.75), 0.1, y, 1.2, h + 0.3, 0.16, o.shut, { cell: CELL.SIDING });
}
// a door in the front wall: its casing, the door (a pane of glass in it: o.glass), a knob, a concrete step
function doorAt(F, u, w, h, col, o) {
    const fz = -F.ld / 2;
    F.box(u, h / 2 + 0.25, fz - 0.15, w + 0.9, h + 0.5, 0.3, (o && o.casing) || FRAME);
    F.box(u, h / 2, fz - 0.34, w, h, 0.1, col);
    if (o && o.glass) F.box(u, h * 0.72, fz - 0.41, w * 0.55, h * 0.26, 0.05, GLASS, { glow: 3, cell: CELL.GLASS });
    F.box(u + w * 0.35, h * 0.47, fz - 0.46, 0.22, 0.22, 0.18, 0xb8964a);
    if (!o || !o.noStep) { F.box(u, 0.2, fz - 1.3, w + 2.4, 0.4, 2.2, CONC, { cell: CELL.CONCRETE }); F.solid(u, fz - 1.3, w + 2.4, 2.2, 0.4); }
}
// a gable roof along local x over a box lw x ld at height h: shingled slopes, a ridge cap, fascia boards, the gable ends in the walls'
// colour and surface
function gableRoof(F, lw, ld, h, roofCol, wallCol, over, wallCell, rise) {
    over = over ?? 1.6;
    const rh = rise || ld * 0.34, half = ld / 2 + over, ang = Math.atan2(rh, ld / 2), slen = Math.hypot(half, rh * half / (ld / 2));
    const eaveY = h - rh * over / (ld / 2), W = lw + over * 2, cap = shade(roofCol, 0.82);
    for (const sd of [-1, 1]) {
        const a = sd < 0 ? -ang : ang, cz = sd * (half / 2), cy = h + rh / 2 - (over * rh / (ld / 2)) / 2;
        F.box(0, cy, cz, W, 0.7, slen, roofCol, { rx: a, cell: CELL.SHINGLE });
        F.box(0, eaveY - 0.15, sd * half, W + 0.1, 0.55, 0.22, TRIM);
    }
    F.box(0, h + rh + 0.3, 0, W + 0.2, 0.5, 1.2, cap);
    for (const sx of [-1, 1]) F.quad([sx * lw / 2, h, -ld / 2], [sx * lw / 2, h, ld / 2], [sx * lw / 2, h + rh, 0], [sx * lw / 2, h + rh, 0], [sx, 0, 0], wallCol, wallCell ? { cell: wallCell } : undefined);
    return rh;
}
// a gambrel (barn) roof along local x: a steep lower slope and a shallow upper one each side, a ridge cap, white fascias. o.ends: the
// walls' colour for the gable ends (both faces, o.thick apart: you may see them from inside; thick 0: the outside only; o.only: just the ends, no roof); returns the ridge's height
function gambrelRoof(F, lw, ld, h, roofCol, o) {
    const over = 1.6, W = lw + over * 2, e = ld / 2 + over, kz = ld * 0.3, ky = h + ld * 0.26, ry = h + ld * 0.36, ey = h - 0.5;
    const pc = (z0, y0, z1, y1, th, col, cell) => { const s = Math.hypot(z1 - z0, y1 - y0); F.box(0, (y0 + y1) / 2, (z0 + z1) / 2, W, th, s + 0.3, col, { rx: Math.atan2(-(y1 - y0), z1 - z0), cell }); };
    if (!o || !o.only) {
        for (const sd of [-1, 1]) {
            pc(sd * e, ey, sd * kz, ky, 0.7, roofCol, CELL.SHINGLE); pc(sd * kz, ky, 0, ry, 0.7, roofCol, CELL.SHINGLE);
            F.box(0, ey - 0.1, sd * (e + 0.1), W + 0.1, 0.6, 0.25, CREAM);
        }
        F.box(0, ry + 0.3, 0, W + 0.2, 0.5, 1.4, shade(roofCol, 0.8));
    }
    if (o && o.ends !== undefined) {
        const yw = ey + (e - ld / 2) * (ky - ey) / (e - kz) - 0.2, cell = o.cell || CELL.PLANKS;
        for (const sx of [-1, 1]) for (const [x, w] of o.thick === 0 ? [[sx * lw / 2, sx]] : [[sx * lw / 2, sx], [sx * (lw / 2 - (o.thick || 1)), -sx]]) {
            F.quad([x, h, -ld / 2], [x, h, ld / 2], [x, yw, ld / 2], [x, yw, -ld / 2], [w, 0, 0], o.ends, { cell });
            F.quad([x, yw, -ld / 2], [x, yw, ld / 2], [x, ky - 0.3, kz], [x, ky - 0.3, -kz], [w, 0, 0], o.ends, { cell });
            F.quad([x, ky - 0.3, -kz], [x, ky - 0.3, kz], [x, ry - 0.3, 0], [x, ry - 0.3, 0], [w, 0, 0], o.ends, { cell });
        }
    }
    return ry;
}
// a flat roof: a slab, a parapet with a stone cap
function flatRoof(F, lw, ld, h, col) {
    col = col || 0x9a968e;
    F.box(0, h + 0.3, 0, lw + 0.4, 0.6, ld + 0.4, col, { cell: CELL.CONCRETE });
    for (const sx of [-1, 1]) F.box(sx * (lw / 2 - 0.1), h + 1, 0, 0.8, 1.4, ld + 0.4, col, { cell: CELL.STONE });
    for (const sz of [-1, 1]) F.box(0, h + 1, sz * (ld / 2 - 0.1), lw - 0.4, 1.4, 0.8, col, { cell: CELL.STONE });
}
// ----- the signs: every board's lettering is drawn into one sheet and all of it is one mesh (buildSigns) -----
let labels = [], signMesh = null;
// lettering w studs wide in the air at (x, y, z), facing (ox, oz)
function label(text, w, x, y, z, ox, oz, ink) { labels.push({ text, w, x, y, z, ox, oz, ink: ink || '#f6f0e0' }); }
// a sign on a building: a board and its lettering, facing out
function sign(F, text, lx, y, lz, w, col, ink) {
    F.box(lx, y, lz - 0.25, w + 0.8, w * 0.2 + 0.6, 0.3, col || 0x2b2e33);
    const p = F.pt(lx, y, lz - 0.47);
    label(text, w, p[0], p[1], p[2], F.out.x, F.out.z, ink);
}
// a board on two posts standing at (x, z), facing (ox, oz) (along x or along z), its lettering on the front (o.both: and on the back)
function signPost(text, x, z, ox, oz, w, y, o) {
    const hgt = w * 0.2 + 0.8, ax = Math.abs(oz) > 0.5, col = (o && o.col) || 0x3a6a4a;
    box(x, y, z, ax ? w + 1 : 0.4, hgt, ax ? 0.4 : w + 1, col, { cell: CELL.PLANKS });
    for (const sd of [-1, 1]) box(x + (ax ? sd * (w / 2 + 0.2) : 0), (y + hgt / 2 + 0.4) / 2, z + (ax ? 0 : sd * (w / 2 + 0.2)), 0.5, y + hgt / 2 + 0.4, 0.5, DWOOD);
    label(text, w, x + ox * 0.23, y, z + oz * 0.23, ox, oz, o && o.ink);
    if (o && o.both) label(text, w, x - ox * 0.23, y, z - oz * 0.23, -ox, -oz, o.ink);
    solidAt(x, z, ax ? w + 1.4 : 0.7, ax ? 0.7 : w + 1.4, y + hgt / 2 + 0.4);
}
function buildSigns() {
    if (!labels.length) return null;
    const CW = 512, CH = 112, COLS = 4, cells = new Map();
    for (const l of labels) { const k = l.ink + '|' + l.text; if (!cells.has(k)) cells.set(k, cells.size); }
    const rows = Math.ceil(cells.size / COLS), cv = document.createElement('canvas');
    cv.width = CW * COLS; cv.height = Math.min(4096, 1 << Math.ceil(Math.log2(rows * CH)));
    const x = cv.getContext('2d');
    for (const [k, i] of cells) {
        const cut = k.indexOf('|');
        x.save(); x.translate((i % COLS) * CW, Math.floor(i / COLS) * CH);
        drawLines(x, [{ t: k.slice(cut + 1), c: k.slice(0, cut), px: 76, f: 'chunky' }], CW);
        x.restore();
    }
    const n = labels.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = [];
    labels.forEach((l, j) => {
        const i = cells.get(l.ink + '|' + l.text), u0 = (i % COLS) * CW / cv.width, u1 = u0 + CW / cv.width, v1 = 1 - Math.floor(i / COLS) * CH / cv.height, v0 = v1 - CH / cv.height;
        const hw = l.w / 2, hh = l.w * CH / CW / 2, rx = l.oz, rz = -l.ox;
        const P = [[-hw, -hh, u0, v0], [hw, -hh, u1, v0], [hw, hh, u1, v1], [-hw, hh, u0, v1]];
        P.forEach(([a, b, u, v], q) => { pos.set([l.x + rx * a, l.y + b, l.z + rz * a], j * 12 + q * 3); uv.set([u, v], j * 8 + q * 2); });
        idx.push(j * 4, j * 4 + 1, j * 4 + 2, j * 4, j * 4 + 2, j * 4 + 3);
    });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeBoundingSphere();
    // (unlit, so it reads in the shade; a little dimmer after dark)
    const m = new T.MeshBasicMaterial({ map: texFrom(cv), transparent: true, alphaTest: 0.4, toneMapped: false });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uNight = CU.uNight;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPs;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPs = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec3 vWPs;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - 0.35 * uNight;');
    };
    m.customProgramCacheKey = () => 'paw-signs';
    const mesh = new T.Mesh(g, m);
    mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    return mesh;
}
// how far a path can run out from a building's front before it reaches a sidewalk (it stops at the sidewalk's edge, never over it)
function pathLen(F) {
    const R = TW.ROAD_W / 2 + TW.WALK_W;
    for (let d = 0; d < 14; d += 0.5) {
        const p = F.pt(0, 0, -F.ld / 2 - d);
        if (TW.ROAD_LINES.some((v) => Math.abs(p[0] - v) < R || Math.abs(p[2] - v) < R)) return Math.max(0, d - 0.2);
    }
    return 14;
}

// ----- things that stand about town -----
// a path along a line of points: flat strips end to end (each short enough to be culled with its square), a round patch at every
// corner to close it. o.free: things may be scattered on it
function path(pts, w, top, col, cell, o) {
    for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 50)), ry = -Math.atan2(bz - az, bx - ax);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; box(ax + (bx - ax) * t, top / 2, az + (bz - az) * t, L / n, top, w, col, { ry, cell }); }
        if (i < pts.length - 1) round('disc', col, bx, top, bz, w / 2, 1, { cell });
        if (!o || !o.free) keepL.push([ax, az, bx, bz, w / 2 + 0.6]);
    }
}
// a rail fence from (x0, z0) to (x1, z1), along x or along z: posts and two rails. You can't walk through it (o.low: you can hop over)
function fence(x0, z0, x1, z1, o) {
    const col = (o && o.col) || 0xf6f1e6, h = (o && o.h) || 2.6, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 4.2)), ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i <= n; i++) box(x0 + (x1 - x0) * i / n, (h + 0.25) / 2, z0 + (z1 - z0) * i / n, 0.45, h + 0.25, 0.45, col);
    const m = Math.max(1, Math.ceil(L / 50));
    for (let k = 0; k < m; k++) for (const y of [h * 0.42, h * 0.86]) box(x0 + (x1 - x0) * (k + 0.5) / m, y, z0 + (z1 - z0) * (k + 0.5) / m, ax ? L / m : 0.2, 0.32, ax ? 0.2 : L / m, col);
    solid(Math.min(x0, x1) - 0.25, 0, Math.min(z0, z1) - 0.25, Math.max(x0, x1) + 0.25, h, Math.max(z0, z1) + 0.25, { noStep: true });
}
// a clipped hedge from (x0, z0) to (x1, z1), along x or along z, h high and w thick, its top rounded
function hedge(x0, z0, x1, z1, h, w) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 25)), ax = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let k = 0; k < n; k++) {
        const x = x0 + (x1 - x0) * (k + 0.5) / n, z = z0 + (z1 - z0) * (k + 0.5) / n, l = L / n, hh = h - 0.5 + ((k * 7 + Math.round(x + z)) % 3) * 0.2;
        box(x, hh / 2, z, ax ? l : w, hh, ax ? w : l, HEDGE, { cell: CELL.LEAF });
        box(x, hh, z, ax ? l : w + 0.3, 1.5, ax ? w + 0.3 : l, LEAF, { soft: true, cell: CELL.LEAF });
    }
    solid(Math.min(x0, x1) - (ax ? 0 : w / 2), 0, Math.min(z0, z1) - (ax ? w / 2 : 0), Math.max(x0, x1) + (ax ? 0 : w / 2), h + 0.6, Math.max(z0, z1) + (ax ? w / 2 : 0));
}
// a round bush (two soft clumps)
function bush(x, z, s, c) {
    const y0 = TW.groundY(x, z);
    box(x, y0 + 1.1 * s, z, 3.2 * s, 2.4 * s, 3 * s, c || LEAF, { soft: true, cell: CELL.LEAF, ry: x * 0.7 });
    box(x + 0.8 * s, y0 + 1.9 * s, z - 0.5 * s, 2 * s, 1.7 * s, 2 * s, shade(c || LEAF, 1.12), { soft: true, cell: CELL.LEAF, ry: z * 0.5 });
    solidAt(x, z, 2.6 * s, 2.6 * s, 2.2 * s, y0);
}
// a rock (o.low: you can step up onto it)
function rock(x, z, sx, sy, sz, ry, y) {
    const y0 = y ?? TW.groundY(x, z);
    box(x, y0 + sy * 0.3, z, sx, sy, sz, ROCKC, { soft: true, cell: CELL.ROCK, ry: ry || 0 });
    solidAt(x, z, sx * 0.8, sz * 0.8, sy * 0.8, y0);
}
// a bed of flowers: turned earth, a low mound of leaves, flower heads of a few colours (the heads are drawn close by only).
// o: { bare (no earth: wild ones in the grass), k (how many per square stud), cols, y (what it stands on) }
function flowers(x, z, w, d, seed, o) {
    const r = rng(seed * 7919 + 13), y0 = (o && o.y) || 0, bare = o && o.bare, cols = (o && o.cols) || PETALS;
    if (!bare) { box(x, y0 + 0.14, z, w, 0.28, d, SOIL, { cell: CELL.DIRT }); box(x, y0 + 0.42, z, w - 0.5, 0.6, d - 0.5, LEAF2, { soft: true, cell: CELL.LEAF }); }
    const n = Math.max(3, Math.round(w * d * ((o && o.k) || 0.6)));
    for (let i = 0; i < n; i++) {
        const fx = x + (r() - 0.5) * (w - 0.8), fz = z + (r() - 0.5) * (d - 0.8), hh = (bare ? 0.5 : 0.62) + r() * (bare ? 0.6 : 0.3), c = cols[(r() * cols.length) | 0], fy = bare ? TW.groundY(fx, fz) : y0;
        // (in a bed the heads sit on the leaves: no stalk to draw)
        if (bare) dbox(fx, fy + hh / 2, fz, 0.14, hh, 0.14, LEAF);
        dbox(fx, fy + hh + 0.12, fz, 0.52, 0.36, 0.52, c, { ry: r() * 3 });
    }
    if (!bare) take(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
}
// a stone planter full of flowers (solid)
function planter(x, z, w, d, seed) {
    box(x, 0.7, z, w, 1.4, d, 0xb8b2a6, { cell: CELL.STONE });
    box(x, 1.45, z, w + 0.3, 0.2, d + 0.3, 0xcac4b8);
    flowers(x, z, w - 0.6, d - 0.6, seed, { y: 1.4, k: 0.9 });
    solidAt(x, z, w + 0.3, d + 0.3, 1.6);
}
// benches: [x, z, ry (0: it faces north, PI: south, -PI/2: east, PI/2: west), y0 (what it stands on)]
function benches(list) {
    for (const [x, z, ry, y0 = 0] of list) {
        const c = Math.cos(ry), s = Math.sin(ry), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
        let p = at(0, 0); box(p[0], y0 + 1.8, p[1], 6, 0.3, 2, WOOD, { ry, cell: CELL.PLANKS });
        p = at(0, 0.9); box(p[0], y0 + 2.9, p[1], 6, 1.4, 0.25, WOOD, { ry, cell: CELL.PLANKS });
        for (const lx of [-2.6, 2.6]) { p = at(lx, 0); box(p[0], y0 + 0.9, p[1], 0.3, 1.8, 1.8, IRON, { ry }); }
        const side = Math.abs(s) > 0.5;
        solidAt(x, z, side ? 2.2 : 6.2, side ? 6.2 : 2.2, 2.4, y0);
    }
}
// a pet's bowl on the floor at y: its rim's colour, what's in it
function bowl(x, y, z, r, col, fill, kit) { round('cyl', col, x, y, z, r, 0.5, { kit: kit || detAt(x, z) }); round('cyl', fill, x, y + 0.42, z, r * 0.78, 0.13, { kit: kit || detAt(x, z) }); }
// a hay bale (across x or across z)
function bale(x, y0, z, alongX, kit) {
    (kit || kitAt(x, z)).box(x, y0 + 1.1, z, alongX ? 4.2 : 2.6, 2.2, alongX ? 2.6 : 4.2, STRAWC, { cell: CELL.STRAW });
    for (const o of [-1.2, 1.2]) (kit || kitAt(x, z)).box(x + (alongX ? o : 0), y0 + 1.1, z + (alongX ? 0 : o), alongX ? 0.14 : 2.66, 2.26, alongX ? 2.66 : 0.14, 0xb09040);
}
// a palm: a leaning trunk in rings, a crown of drooping fronds, coconuts
function palm(x, z, hgt, lean, seed) {
    const K = kitAt(x, z), r = rng(seed), a = r() * 6.28, n = 6, y0 = TW.groundY(x, z);
    let px = x, pz = z;
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1), w = 1.3 - t * 0.5;
        px = x + Math.cos(a) * lean * t * t; pz = z + Math.sin(a) * lean * t * t;
        K.box(px, y0 + (i + 0.5) * hgt / n, pz, w, hgt / n + 0.15, w, i % 2 ? 0xa8845a : 0x977650, { ry: i * 0.7 });
    }
    const top = y0 + hgt;
    for (let i = 0; i < 7; i++) {
        const fa = i / 7 * 6.28 + r() * 0.5, c = Math.cos(fa), s = Math.sin(fa), g = i % 2 ? 0x4c9a48 : 0x5aa850;
        K.box(px + c * 2.3, top + 0.55, pz + s * 2.3, 4.8, 0.22, 1.5, g, { ry: -fa, rz: 0.24, order: 'YXZ' });
        K.box(px + c * 5.7, top + 0.1, pz + s * 5.7, 3.6, 0.2, 1.2, g, { ry: -fa, rz: -0.62, order: 'YXZ' });
    }
    for (let i = 0; i < 3; i++) K.box(px + Math.cos(i * 2.1) * 0.7, top - 0.5, pz + Math.sin(i * 2.1) * 0.7, 0.9, 0.9, 0.9, 0x6a4a30, { soft: true });
    solid(x - 0.7, y0, z - 0.7, x + 0.7, y0 + 7, z + 0.7, { tree: 1 });
}
// a fir (the camp's): a trunk and three tiers
function fir(x, z, s) {
    const K = kitAt(x, z), y0 = TW.groundY(x, z);
    K.box(x, y0 + 1.8 * s, z, 0.9 * s, 3.6 * s, 0.9 * s, 0x6a4c34);
    for (const [r, hh, y] of [[4.2, 5, 5], [3.3, 4.6, 8.2], [2.2, 4.2, 11.2]]) put(K, shape('cone', y > 8 ? 0x3f7a44 : 0x356e3c), x, y0 + y * s, z, r * s, hh * s, r * s, { ry: x + y });
    solid(x - 0.6 * s, y0, z - 0.6 * s, x + 0.6 * s, y0 + 6, z + 0.6 * s, { tree: 1 });
}
// a tuft of beach grass (drawn close by only)
function tuft(x, z, seed) {
    const r = rng(seed), y0 = TW.groundY(x, z);
    for (let i = 0; i < 5; i++) dbox(x + (r() - 0.5) * 1.2, y0 + 0.8, z + (r() - 0.5) * 1.2, 0.16, 1.7 + r() * 0.6, 0.16, i % 2 ? 0xa8b860 : 0x8faa58, { rx: (r() - 0.5) * 0.7, rz: (r() - 0.5) * 0.7 });
}
// a lantern (lit at night) hanging at (x, y, z)
function lantern(K, x, y, z) {
    K.box(x, y + 0.75, z, 0.1, 0.9, 0.1, IRON); K.box(x, y + 0.2, z, 0.8, 0.14, 0.8, IRON);
    K.box(x, y - 0.3, z, 0.6, 0.9, 0.6, 0xffe6a0, { glow: 4 }); K.box(x, y - 0.8, z, 0.8, 0.14, 0.8, IRON);
}
// a lantern on a timber post
function lanternPost(x, z) {
    const K = kitAt(x, z);
    K.box(x, 3.2, z, 0.5, 6.4, 0.5, DWOOD); K.box(x + 0.7, 6.2, z, 1.6, 0.3, 0.3, DWOOD);
    lantern(K, x + 1.3, 5.2, z);
    solidAt(x, z, 0.6, 0.6, 6.4);
}
// smooth ground from a height function into the kits: a grid of quads with a normal at every corner. col: a colour or (x, z, y) => one;
// skip(x, z): leave out a square whose middle it says so of
function terrain(xs, zs, fy, col, cell, skip) {
    const N = (x, z) => { const e = 0.6, dx = fy(x - e, z) - fy(x + e, z), dz = fy(x, z - e) - fy(x, z + e), l = Math.hypot(dx, 2 * e, dz); return [dx / l, 2 * e / l, dz / l]; };
    const C = typeof col === 'function' ? col : () => col, o = { cell };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
        const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
        if (skip && skip((x0 + x1) / 2, (z0 + z1) / 2)) continue;
        const P = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([x, z]) => { const y = fy(x, z); return { p: [x, y, z], n: N(x, z), c: C(x, z, y) }; });
        const K = kitAt((x0 + x1) / 2, (z0 + z1) / 2);
        K.tri(P[0].p, P[1].p, P[2].p, P[0].n, P[1].n, P[2].n, P[0].c, P[1].c, P[2].c, o);
        K.tri(P[0].p, P[2].p, P[3].p, P[0].n, P[2].n, P[3].n, P[0].c, P[2].c, P[3].c, o);
    }
}
const range = (a, b, step) => { const L = []; for (let v = a; v < b - 1e-6; v += step) L.push(v); L.push(b); return L; };
// a path that follows the lie of the land (up Breezy Hill): a ribbon w wide through the points, a little above the ground
function ribbon(pts, w, col, cell) {
    const P = [];
    for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3)); for (let k = i === 1 ? 0 : 1; k <= n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
    const side = P.map(([x, z], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [[x - dz / l * w / 2, z + dx / l * w / 2], [x + dz / l * w / 2, z - dx / l * w / 2]]; });
    const V = ([x, z]) => [x, TW.groundY(x, z) + 0.07, z], up = [0, 1, 0], o = { cell };
    for (let i = 0; i < P.length - 1; i++) {
        const a = V(side[i][0]), b = V(side[i][1]), c = V(side[i + 1][1]), d = V(side[i + 1][0]), K = kitAt(P[i][0], P[i][1]);
        K.faceTo(a, b, c, d, up, col, o);
    }
}


// ----- little things for insides and outsides (the Rescue Center, the Riding Club) -----
// a slab from corner to corner (min and max), in the kit of its middle
function slab(xa, za, xb, zb, ya, yb, c, o) { const x = (xa + xb) / 2, z = (za + zb) / 2; kitAt(x, z).box(x, (ya + yb) / 2, z, Math.abs(xb - xa), yb - ya, Math.abs(zb - za), c, o); }
const wallN = (face) => [face === 'e' ? 1 : face === 'w' ? -1 : 0, face === 's' ? 1 : face === 'n' ? -1 : 0];
// a flat thing on a wall: face 's' | 'n' | 'e' | 'w' is the way it looks, (x, y, z) the middle of its back on the wall, w across, h tall, t deep
function onWall(face, x, y, z, w, h, t, col, o) {
    const [nx, nz] = wallN(face);
    box(x + nx * t / 2, y, z + nz * t / 2, nx ? t : w, h, nz ? t : w, col, o);
}
// lettering on a wall (w wide), a hair off it
function words(face, text, w, x, y, z, ink, off) { const [nx, nz] = wallN(face), d = off ?? 0.05; label(text, w, x + nx * d, y, z + nz * d, nx, nz, ink); }
// a paw print on a wall: the big pad and four toes, s big (about 4 s across)
function paw(face, x, y, z, s, col, off) {
    const [nx, nz] = wallN(face), o = off ?? 0.04, t = 0.1, K = kitAt(x, z), side = nx !== 0;
    const at = (u, v, r, hh) => round('ball', col, x + nx * o + (side ? 0 : u), y + v - hh / 2, z + nz * o + (side ? u : 0), r, hh, { kit: K, rz2: t, ry: side ? Math.PI / 2 : 0 });
    at(0, -0.55 * s, 0.95 * s, 1.5 * s);
    for (const [u, v, k] of [[-1.35, 0.35, 0.9], [-0.5, 1, 1], [0.5, 1, 1], [1.35, 0.35, 0.9]]) at(u * s, v * s, 0.36 * s * k, 0.95 * s * k);
}
// a poster: a pale frame, a coloured board, a paw, a few words under it
function poster(face, x, y, z, w, h, col, text, ink) {
    onWall(face, x, y, z, w + 0.5, h + 0.5, 0.18, 0xfff6e4); onWall(face, x, y, z, w, h, 0.3, col);
    const [nx, nz] = wallN(face);
    paw(face, x, y + h * 0.17, z, w * 0.15, 0xffffff, 0.34);
    words(face, text, w * 0.86, x, y - h * 0.3, z, ink || '#ffffff', 0.34);
}
// a framed certificate
function framed(face, x, y, z, w, h, text) {
    onWall(face, x, y, z, w + 0.7, h + 0.7, 0.2, 0xd8a840); onWall(face, x, y, z, w, h, 0.3, 0xfff8e8);
    words(face, text, w * 0.84, x, y - h * 0.12, z, '#8a5a1a', 0.34); paw(face, x, y + h * 0.2, z, w * 0.08, 0xd8a840, 0.34);
}
// a chair (it faces ry: 0 north, PI south, -PI/2 east, PI/2 west)
function chair(x, z, ry, col) {
    const c = Math.cos(ry), s = Math.sin(ry), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    let p = at(0, 0); box(p[0], 1.9, p[1], 2.6, 0.5, 2.6, col, { ry, soft: true });
    p = at(0, 1.15); box(p[0], 3.5, p[1], 2.6, 2.7, 0.4, col, { ry, soft: true });
    for (const lx of [-1, 1]) for (const lz of [-1, 1]) { p = at(lx, lz); box(p[0], 0.85, p[1], 0.3, 1.7, 0.3, IRON); }
    solidAt(x, z, 2.8, 2.8, 4.8);
}
// a potted plant
function pot(x, z, s, col) {
    s = s || 1;
    round('cyl', col || 0xc8744a, x, 0, z, 0.95 * s, 1.5 * s); round('cyl', 0x6e4e36, x, 1.5 * s, z, 0.85 * s, 0.1);
    round('ball', LEAF, x, 1.4 * s, z, 1.35 * s, 3 * s); round('ball', 0x5aa84a, x + 0.5 * s, 2.7 * s, z - 0.3 * s, 0.95 * s, 2 * s);
    solidAt(x, z, 2 * s, 2 * s, 3.4 * s);
}
// a floor lamp with a warm shade (lit at night)
function floorLamp(x, z) {
    box(x, 0.2, z, 1.4, 0.4, 1.4, IRON); box(x, 2.8, z, 0.18, 5.2, 0.18, IRON); box(x, 5.9, z, 1.2, 1.5, 1.2, 0xffe6a0, { glow: 4 });
    solidAt(x, z, 1.2, 1.2, 6.6);
}
// a round wall clock
function wallClock(face, x, y, z, r) {
    const [nx, nz] = wallN(face), side = nx !== 0;
    // (a round rim, its face and hands: boxes on the wall)
    onWall(face, x, y, z, r * 2 + 0.7, r * 2 + 0.7, 0.2, 0xc8923a);
    onWall(face, x, y, z, r * 2, r * 2, 0.3, 0xfffaf0);
    onWall(face, x, y + r * 0.32, z, 0.22, r * 0.62, 0.4, IRON);
    box(x + nx * 0.4 + (side ? 0 : r * 0.28), y, z + nz * 0.4 + (side ? r * 0.28 : 0), side ? 0.2 : r * 0.56, 0.22, side ? r * 0.56 : 0.2, IRON);
}

// a window seen from inside, on a wall that looks the way face says: the sky in it (bright by day, dark at night), a frame, bars, a sill
function pane(face, x, y, z, w, hh) {
    const [nx, nz] = wallN(face), side = nx !== 0, bar = (u, v, bw, bh, t, c) => onWall(face, x + (side ? 0 : u), y + v, z + (side ? u : 0), bw, bh, t, c);
    onWall(face, x, y, z, w, hh, 0.3, 0xa8d8f4, { glow: 5 });
    bar(0, hh / 2 + 0.3, w + 1.2, 0.6, 0.55, TRIM); bar(0, -hh / 2 - 0.3, w + 1.2, 0.6, 0.55, TRIM); bar(-w / 2 - 0.3, 0, 0.6, hh, 0.55, TRIM); bar(w / 2 + 0.3, 0, 0.6, hh, 0.55, TRIM);
    bar(0, 0, w, 0.25, 0.45, TRIM); bar(0, 0, 0.25, hh, 0.45, TRIM);
    bar(0, -hh / 2 - 0.9, w + 2, 0.4, 0.9, TRIM);
}
// a lamp hung from the ceiling (at height top) on a cord, its shade a cone, a warm bulb under it (lit at night)
function hang(x, z, top, y, col) {
    box(x, (top + y) / 2, z, 0.16, top - y, 0.16, IRON);
    round('cone', col, x, y - 0.2, z, 2.2, 1.6);
    box(x, y - 0.3, z, 1.3, 0.5, 1.3, 0xffe6a0, { glow: 4 });
}

// ----- the buildings -----
// a neighbour's cottage: siding, a shingled gable roof, shutters, a porch, boxes of flowers under the front windows
function house(b) {
    const F = frame(b), { lw, ld, h } = F, wall = b.wall, roof = b.roof, seed = Math.abs(Math.round(b.x * 7 + b.z * 3)), fz = -ld / 2;
    F.box(0, h / 2, 0, lw, h, ld, wall, { cell: CELL.SIDING });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * (lw / 2 - 0.25), h / 2, sz * (ld / 2 - 0.25), 0.8, h, 0.8, TRIM);
    F.box(0, 0.6, 0, lw + 0.4, 1.2, ld + 0.4, FOUND, { cell: CELL.STONE });
    const rh = gableRoof(F, lw, ld, h, roof, wall, 1.6, CELL.SIDING);
    F.box(lw * 0.28, h + rh * 0.75, ld * 0.15, 2.4, rh + 2, 2.4, BRICKC, { cell: CELL.BRICK });
    F.box(lw * 0.28, h + rh * 1.25 + 0.3, ld * 0.15, 2.8, 0.4, 2.8, 0x8a8478);
    const shut = [0x3a6a8a, 0x4a7a4a, 0x9a4a40, 0x3a6a6a][seed % 4];
    doorAt(F, 0, 4, 7.5, [0xc8483a, 0x3a7a5a, 0x3a5a9a, 0xe0a030][seed % 4], { glass: 1 });
    // a little porch roof over the door, on two posts
    F.box(0, 9, fz - 1.8, 7.4, 0.4, 3.8, TRIM); F.box(0, 9.35, fz - 1.8, 7.8, 0.3, 4.2, roof, { cell: CELL.SHINGLE });
    for (const sx of [-1, 1]) { F.box(sx * 3.3, 4.5, fz - 3.4, 0.45, 9, 0.45, TRIM); F.solid(sx * 3.3, fz - 3.4, 0.6, 0.6, 9); }
    for (const sx of [-1, 1]) {
        win(F, 0, sx * lw * 0.3, h * 0.52, 4.2, 4.6, { shut }); win(F, 1, sx * lw * 0.28, h * 0.52, 4.2, 4.6, { plain: 1 }); win(F, sx < 0 ? 2 : 3, 0, h * 0.52, 4.2, 4.6);
        F.box(sx * lw * 0.3, h * 0.52 - 3.4, fz - 0.75, 5, 0.8, 0.9, DWOOD, { cell: CELL.PLANKS });
        for (let k = -2; k <= 2; k++) { const p = F.pt(sx * lw * 0.3 + k * 0.95, 0, fz - 0.75); dbox(p[0], h * 0.52 - 2.7, p[2], 0.6, 0.5, 0.6, PETALS[(k + seed + 8) % PETALS.length]); }
    }
    // the path to the sidewalk, flowering shrubs by the porch, the mailbox at the end of the path
    const pl = Math.min(pathLen(F), 11) - 2.4;
    if (pl > 0.5) F.box(0, 0.06, fz - 2.4 - pl / 2, 3.2, 0.12, pl, PAVE, { cell: CELL.PAVERS });
    for (const sx of [-1, 1]) {
        F.box(sx * (lw / 2 - 3.5), 1.1, fz - 1.6, 3.4, 2.2, 2.2, LEAF, { soft: true, cell: CELL.LEAF }); F.solid(sx * (lw / 2 - 3.5), fz - 1.6, 3.4, 2.2, 2.2);
        for (let k = 0; k < 4; k++) { const p = F.pt(sx * (lw / 2 - 3.5) + (k - 1.5) * 0.75, 0, fz - 1.9 - (k % 2) * 0.5); dbox(p[0], 2.3, p[2], 0.5, 0.4, 0.5, PETALS[(k + seed) % PETALS.length]); }
    }
    const mz = fz - 2.4 - Math.max(0, pl) + 0.8;
    F.box(-2.8, 1.7, mz, 0.35, 3.4, 0.35, DWOOD); F.box(-2.8, 3.5, mz, 1, 0.9, 1.7, RED);
    F.solid(-2.8, mz, 1, 1.7, 4);
}
// a shop on Market Lane: a storefront under a striped awning, its name on a board, something of its trade up on the parapet
function shop(b) {
    const F = frame(b), { lw, ld, h } = F, wall = b.wall, cell = b.mat === 'stucco' ? CELL.STUCCO : CELL.BRICK, fz = -ld / 2;
    F.box(0, h / 2, 0, lw, h, ld, wall, { cell });
    flatRoof(F, lw, ld, h, 0x9a968e);
    F.box(0, h - 0.6, fz - 0.2, lw + 0.3, 0.9, 0.4, TRIM);
    // the storefront: a dark frame, the display window, a glass door, the stall riser under the window
    F.box(0, 4.5, fz - 0.15, lw - 2, 8.4, 0.3, 0x3a3d42);
    F.box(-lw * 0.16, 5, fz - 0.33, lw * 0.5, 5.6, 0.08, GLASS, { glow: 3, cell: CELL.GLASS });
    F.box(-lw * 0.16, 1.15, fz - 0.33, lw * 0.5, 1.5, 0.1, shade(wall, 0.72));
    F.box(lw * 0.29, 3.7, fz - 0.33, 3.6, 7, 0.08, GLASS, { glow: 3, cell: CELL.GLASS });
    F.box(lw * 0.29 + 1.4, 3.6, fz - 0.4, 0.2, 1.2, 0.12, 0xb8b4ac);
    F.box(0, 0.2, fz - 1.1, lw - 2, 0.4, 1.8, CONC, { cell: CELL.CONCRETE }); F.solid(0, fz - 1.1, lw - 2, 1.8, 0.4);
    const n = 9, aw = lw - 1.6, sw = aw / n, alt = b.awning === 0xffffff ? shade(wall, 0.8) : 0xffffff;
    for (let i = 0; i < n; i++) { const x = -aw / 2 + (i + 0.5) * sw, c = i % 2 ? alt : b.awning; F.box(x, 9.5, fz - 1.75, sw, 0.25, 3.7, c, { rx: -0.32 }); F.box(x, 8.85, fz - 3.45, sw, 0.8, 0.1, c); }
    sign(F, b.name || 'Shop', 0, h - 3.6, fz, lw - 5);
    for (const sx of [-1, 1]) win(F, 1, sx * lw * 0.25, h * 0.6, 3.6, 4, { plain: 1 });
    // a potted bush at each end of the step
    for (const sx of [-1, 1]) { const lx = sx * (lw / 2 - 2); F.round('cyl', 0xc8744a, lx, 0.4, fz - 1.1, 0.75, 1.1); F.round('ball', LEAF, lx, 1.3, fz - 1.1, 1.05, 2.1); F.solid(lx, fz - 1.1, 1.6, 1.6, 3); }
    const y = h + 1.7, ez = fz + 0.5;
    if (b.id === 'store') {
        // a dog's bone
        F.box(0, y + 1, ez, 3.4, 0.8, 0.8, CREAM);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) F.round('ball', CREAM, sx * 1.9, y + 1 + sy * 0.45 - 0.6, ez, 0.62, 1.2);
    } else if (b.id === 'spa') {
        // soap bubbles
        for (const [bx, by, br] of [[-0.6, 1.1, 1.1], [1.1, 2.3, 0.75], [0.2, 3.3, 0.5]]) F.round('ball', 0xcfeefa, bx, y + by - br, ez, br, br * 2);
    } else if (b.id === 'vet') {
        F.box(0, y + 1.6, ez, 3.4, 1.1, 0.6, 0x3aa87a); F.box(0, y + 1.6, ez, 1.1, 3.4, 0.6, 0x3aa87a);
    } else if (b.id === 'cafe') {
        // a cupcake
        F.round('cyl', 0xe8c48e, 0, y, ez, 1.15, 1.3); F.round('dome', 0xff9ab8, 0, y + 1.3, ez, 1.4, 1.3); F.round('ball', RED, 0, y + 2.5, ez, 0.36, 0.72);
    }
}
function cabin(b) {
    const F = frame(b), { lw, ld, h } = F;
    F.box(0, h / 2, 0, lw, h, ld, b.wall, { cell: CELL.LOGS });
    F.box(0, 0.5, 0, lw + 0.6, 1, ld + 0.6, FOUND, { cell: CELL.STONE });
    gableRoof(F, lw, ld, h, b.roof || 0x5a4a40, b.wall, 1.6, CELL.LOGS);
    doorAt(F, 0, 3.6, 7, DWOOD);
    for (const sx of [-1, 1]) win(F, 0, sx * lw * 0.3, h * 0.55, 3.2, 3.2, { frame: 0xe8dfcc });
    if (b.name) {
        F.box(-lw * 0.3, h + 3.4, ld * 0.2, 2.6, 7, 2.6, 0x9a9488, { cell: CELL.STONE });
        sign(F, b.name, 0, h - 1.4, -ld / 2 - 1.4, 13, WOOD, '#fff0d0');
    }
}
// a booth with a counter under a striped canopy: the Job Board, the Puppy School's desk, the ice-cream hut
function kiosk(b) {
    const F = frame(b), { lw, ld, h } = F, fz = -ld / 2, col = { jobs: 0x3a6a8a, school: 0xe08a3a, hut: 0xff8ab0 }[b.id] || 0x3a6a8a;
    F.box(0, 2, 0, lw, 4, ld, col, { cell: CELL.PLANKS }); F.box(0, 4.25, fz + 0.8, lw - 0.4, 0.5, 2.2, 0xece6d8);
    F.box(0, h / 2, ld / 2 - 0.3, lw - 0.6, h, 0.6, shade(col, 0.85), { cell: CELL.PLANKS });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * (lw / 2 - 0.3), h / 2, sz * (ld / 2 - 0.3), 0.6, h, 0.6, TRIM);
    F.box(0, h + 0.3, 0, lw + 1.6, 0.6, ld + 1.6, TRIM);
    const n = 7, sw = (lw + 1.6) / n;
    for (let i = 0; i < n; i++) { const x = -(lw + 1.6) / 2 + (i + 0.5) * sw, c = i % 2 ? 0xffffff : col; F.box(x, h + 0.68, 0, sw, 0.16, ld + 1.6, c); F.box(x, h - 0.35, fz - 0.8, sw, 0.7, 0.1, c); }
    sign(F, b.name, 0, h - 2, fz - 0.1, lw - 2.5);
    if (b.id === 'jobs') {
        // notes pinned to the front
        F.box(0, 2.1, fz - 0.06, lw - 2.4, 2.9, 0.12, 0xc8a070);
        for (let i = 0; i < 6; i++) F.box(-lw / 2 + 2.6 + i * 1.75, 2.1 + (i % 2 ? 0.45 : -0.4), fz - 0.14, 1.3, 1.5, 0.06, [0xfff6c8, 0xffd0d8, 0xcfeaff, 0xd8f4c8][i % 4], { rz: (i % 3 - 1) * 0.07 });
    } else if (b.id === 'school') {
        for (let i = 0; i < 3; i++) { F.round('cyl', [RED, 0x3a7ad8, 0xffc83a][i], (i - 1) * 2.6, 1.6, fz - 0.1, 0.8, 0.16, { rx: Math.PI / 2 }); F.box((i - 1) * 2.6, 0.9, fz - 0.1, 0.5, 1.1, 0.08, [RED, 0x3a7ad8, 0xffc83a][i]); }
    } else if (b.id === 'hut') {
        // an ice-cream cone up on the roof
        F.round('cone', 0xe0b070, 0, h + 0.8, 0, 1.5, 3.4, { rx: Math.PI }); F.round('ball', 0xff9ab8, 0, h + 3.6, 0, 1.75, 3.2); F.round('ball', 0xfff2d8, 0, h + 5.8, 0, 1.35, 2.5); F.round('ball', RED, 0, h + 8, 0, 0.42, 0.84);
    }
}
// the farm's barn: its gable to the front, big doors with white braces, a loft window, its name between them
function barn(b) {
    const F = frame(b), { lw, ld } = F, hw = b.h * 0.55, fz = -ld / 2, RF = frame({ ...b, face: b.face === 'e' || b.face === 'w' ? 'n' : 'e' });
    F.box(0, hw / 2, 0, lw, hw, ld, b.wall, { cell: CELL.PLANKS });
    F.box(0, 0.5, 0, lw + 0.4, 1, ld + 0.4, FOUND, { cell: CELL.STONE });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * (lw / 2 - 0.2), hw / 2, sz * (ld / 2 - 0.2), 0.9, hw, 0.9, CREAM);
    gambrelRoof(RF, RF.lw, RF.ld, hw, b.roof || 0x6a5a52, { ends: b.wall, thick: 0 });
    F.box(0, 5, fz - 0.2, 10.4, 10, 0.4, CREAM); F.box(0, 4.8, fz - 0.36, 9.2, 9.2, 0.2, shade(b.wall, 0.8), { cell: CELL.PLANKS });
    F.box(0, 4.8, fz - 0.5, 0.3, 9.2, 0.12, CREAM);
    for (const sx of [-1, 1]) for (const a of [-1, 1]) F.box(sx * 2.3, 4.8, fz - 0.5, 9.6, 0.45, 0.12, CREAM, { rz: a * 1.1 });
    sign(F, b.name || 'Barn', 0, hw + 1.9, fz - 0.3, 11, CREAM, '#a03a30');
    F.box(0, hw + 5.6, fz - 0.2, 4.2, 3.6, 0.4, CREAM); F.box(0, hw + 5.6, fz - 0.36, 3.4, 2.8, 0.2, 0x4a3a34);
    for (const sx of [-1, 1]) for (const lz of [-ld * 0.22, ld * 0.22]) win(F, sx < 0 ? 2 : 3, lz, hw * 0.55, 3, 3, { plain: 1 });
    F.box(0, 0.12, fz - 2.2, 12, 0.24, 4, DIRTC, { cell: CELL.DIRT });
}
// Paw Plaza's bandstand: a low stage (steps up its front), a striped canopy on four posts
function bandstand(b) {
    const F = frame(b), { lw, ld, h } = F, fz = -ld / 2;
    F.box(0, h / 2, 0, lw, h, ld, 0xb0a898, { cell: CELL.STONE }); F.box(0, h + 0.1, 0, lw - 0.4, 0.2, ld - 0.4, WOOD, { cell: CELL.PLANKS });
    F.box(0, 0.5, fz - 1, 8, 1, 2, 0xb0a898, { cell: CELL.STONE }); F.solid(0, fz - 1, 8, 2, 1);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { F.box(sx * (lw / 2 - 1), h + 5.6, sz * (ld / 2 - 1), 0.7, 11.2, 0.7, TRIM); F.solid(sx * (lw / 2 - 1), sz * (ld / 2 - 1), 0.8, 0.8, 11.2, h); }
    F.box(0, h + 11.5, 0, lw + 1, 0.6, ld + 1, TRIM);
    const n = 13, sw = (lw + 1) / n;
    for (let i = 0; i < n; i++) F.box(-(lw + 1) / 2 + (i + 0.5) * sw, h + 10.85, fz - 0.5, sw, 0.8, 0.12, i % 2 ? 0xffffff : RED);
    F.round('pyr', RED, 0, h + 11.8, 0, lw + 2, 3.6, { rz2: ld + 2, cell: CELL.SHINGLE });
    F.round('ball', 0xe0b050, 0, h + 15.3, 0, 0.6, 1.2);
    sign(F, 'PAW PLAZA', 0, h + 12.2, fz - 0.55, 12, CREAM, '#b03a30');
}
// Clover Park's gazebo: a deck you step up onto, rails on three sides, a pointed roof
function gazebo(b) {
    const F = frame(b), { lw, ld, h } = F, fz = -ld / 2;
    F.box(0, 0.5, 0, lw, 1, ld, 0xe6dfd0, { cell: CELL.PLANKS });
    F.box(0, 0.25, fz - 0.9, 6, 0.5, 1.8, 0xe6dfd0, { cell: CELL.PLANKS }); F.solid(0, fz - 0.9, 6, 1.8, 0.5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * (lw / 2 - 1), h / 2, sz * (ld / 2 - 1), 0.8, h, 0.8, TRIM);
    for (const y of [2.3, 3.4]) { F.box(0, y, ld / 2 - 1, lw - 2, 0.3, 0.3, TRIM); for (const sx of [-1, 1]) F.box(sx * (lw / 2 - 1), y, 0, 0.3, 0.3, ld - 2, TRIM); }
    for (let i = -2; i <= 2; i++) { F.box(i * 2.2, 2.2, ld / 2 - 1, 0.22, 2.4, 0.22, TRIM); for (const sx of [-1, 1]) F.box(sx * (lw / 2 - 1), 2.2, i * 2.2, 0.22, 2.4, 0.22, TRIM); }
    F.solid(0, ld / 2 - 1, lw - 2, 0.5, 2.6, 1); for (const sx of [-1, 1]) F.solid(sx * (lw / 2 - 1), 0, 0.5, ld - 2, 2.6, 1);
    F.box(0, h - 0.2, 0, lw + 1.2, 0.4, ld + 1.2, TRIM);
    F.round('pyr', 0x5f9a80, 0, h, 0, lw + 2.4, 5, { rz2: ld + 2.4, cell: CELL.SHINGLE });
    F.round('ball', 0xe0b050, 0, h + 4.8, 0, 0.55, 1.1);
}
// the farm's silo: a round tower of staves in iron hoops, a domed cap, a ladder
function silo(b) {
    const r = b.w / 2 - 0.5, hh = b.h - 5.4, K = kitAt(b.x, b.z);
    round('tube', b.wall, b.x, 0, b.z, r, hh, { cell: CELL.STUCCO });
    for (let y = 3; y < hh; y += 4.2) round('tube', 0x8a8478, b.x, y, b.z, r + 0.08, 0.36);
    round('dome', 0xb8473a, b.x, hh, b.z, r + 0.2, 5);
    round('tube', CREAM, b.x, hh - 0.3, b.z, r + 0.24, 0.6);
    K.box(b.x, b.h + 0.3, b.z, 0.3, 1.6, 0.3, IRON);
    for (const sx of [-0.7, 0.7]) K.box(b.x + sx, hh / 2, b.z + r + 0.3, 0.16, hh, 0.16, IRON);
    for (let y = 1.4; y < hh; y += 1.5) K.box(b.x, y, b.z + r + 0.3, 1.4, 0.14, 0.14, IRON);
}
// Paw Plaza's fountain: a round stone basin, a bowl on a pedestal, a golden paw on top (the water: water())
const pools = [];
function fountain(b) {
    const K = kitAt(b.x, b.z), st = 0xd0c9bb, gold = 0xe0b050, V = (x, y) => new T.Vector2(x, y);
    const lathe = (pts) => put(K, tint(new T.LatheGeometry(pts, 28).toNonIndexed(), st), b.x, 0, b.z, 1, 1, 1, { cell: CELL.STONE });
    lathe([V(7, 0), V(7, 2), V(6.75, 2.25), V(6.2, 2.25), V(6.05, 1.3)]);
    round('cyl', st, b.x, 0, b.z, 1.5, 4.6, { cell: CELL.STONE });
    lathe([V(1.3, 4.3), V(3.1, 5.1), V(3.15, 5.6), V(2.75, 5.6), V(2.5, 5.1)]);
    round('cyl', st, b.x, 5.1, b.z, 0.9, 1.3, { cell: CELL.STONE });
    K.box(b.x, 7.3, b.z, 2.5, 2.1, 1.1, gold, { soft: true });
    for (const [tx, ty] of [[-1.45, 8.45], [-0.5, 9], [0.5, 9], [1.45, 8.45]]) K.box(b.x + tx, ty, b.z, 0.95, 1.05, 0.9, gold, { soft: true });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; K.box(b.x + Math.cos(a) * 3, 3.6, b.z + Math.sin(a) * 3, 0.3, 3.6, 0.3, 0xd8f2fb); }
    pools.push([b.x, 1.9, b.z, 6.12, 0xa8e0ee], [b.x, 5.45, b.z, 2.7, 0xb8e8f4]);
}
// the lighthouse: a round white tower in red bands on a foot of rock, a gallery, the lamp (lit at night) under a red cap
function lighthouse(b) {
    const K = kitAt(b.x, b.z), F = frame(b), red = b.trim || RED, x = b.x, z = b.z, top = b.h - 12, r0 = 5.4, r1 = 3.7, rAt = (y) => r0 + (r1 - r0) * y / top;
    const bands = [[0, 8, b.wall], [8, 15, red], [15, 23, b.wall], [23, 30, red], [30, top, b.wall]];
    for (const [y0, y1, c] of bands) put(K, tint(new T.CylinderGeometry(rAt(y1), rAt(y0), y1 - y0, 16, 1, true).toNonIndexed(), c), x, (y0 + y1) / 2, z, 1, 1, 1, { cell: CELL.STUCCO });
    round('cyl', 0xa8a296, x, -2, z, 6.3, 2.8, { cell: CELL.STONE });
    // the door in a little porch on the landward side, windows up the tower
    F.box(0, 3.7, -5.3, 5.2, 7.4, 1.6, b.wall, { cell: CELL.STUCCO }); F.box(0, 7.6, -5.3, 5.8, 0.5, 2.2, red);
    doorAt(F, 0, 3.2, 6.4, red, { noStep: 1 });
    for (const y of [13, 21, 28]) { F.box(0, y, -rAt(y) - 0.05, 1.9, 2.7, 0.3, FRAME); F.box(0, y, -rAt(y) - 0.12, 1.3, 2.1, 0.24, GLASS, { glow: 3, cell: CELL.GLASS }); F.box(0, y, rAt(y) + 0.05, 1.9, 2.7, 0.3, FRAME); F.box(0, y, rAt(y) + 0.12, 1.3, 2.1, 0.24, GLASS, { glow: 3, cell: CELL.GLASS }); }
    // the gallery and its rail
    round('cyl', 0x8a8478, x, top, z, 5.3, 0.8);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, am = (i + 0.5) / 12 * Math.PI * 2; K.box(x + Math.cos(a) * 5, top + 1.9, z + Math.sin(a) * 5, 0.22, 2.2, 0.22, IRON); K.box(x + Math.cos(am) * 4.85, top + 2.9, z + Math.sin(am) * 4.85, 2.7, 0.2, 0.2, IRON, { ry: -am - Math.PI / 2 }); }
    // the lamp room: a ring of bars round the lamp, the cap
    round('cyl', red, x, top + 0.8, z, 3.1, 1);
    round('cyl', 0xfff2c0, x, top + 1.8, z, 1.7, 4.2, { glow: 4 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; K.box(x + Math.cos(a) * 2.9, top + 3.9, z + Math.sin(a) * 2.9, 0.26, 4.2, 0.26, IRON); }
    round('cyl', red, x, top + 6, z, 3.5, 0.5);
    round('cone', red, x, top + 6.5, z, 3.7, 4.2);
    round('ball', 0xe0b050, x, top + 10.5, z, 0.5, 1); K.box(x, top + 11.6, z, 0.16, 1.4, 0.16, IRON);
    // rocks round its foot, out into the water
    for (const [rx, rz, s, ry] of [[-7.4, 3, 5, 0.4], [7, 4.5, 4.4, 1.1], [-5.5, 8, 4.6, 2], [0.5, 9, 5.4, 0.2], [6, 9.5, 4, 0.9], [-9, -2.5, 3.2, 1.7]]) rock(x + rx, z + rz, s, s * 0.62, s * 0.85, ry);
}


// ----- the Sunny Hills Rescue Center (out of town, on its own lot): 112 x 80, cream walls 20 high, a teal roof, a porch; inside, reception with
// its check-in desk, the waiting room, the counselor's office and the kennel hall (walk in: shared/town.js CENTER). You walk in under its roof: full walls
// 20 high, a ceiling, windows and lamps up high, and a third-person camera in the rooms with you (main.js updateCamera) -----
// Where the "NEW ARRIVALS" clock goes: the middle, the size and the facing (0: south) of the dark panel on the kennel hall's north wall, in the
// alcove between the kennels. The HUD puts its own text plane there.
export const ARRIVALS_BOARD = { x: 0, y: 3.3, z: TW.CENTER.z0 + 1.35, w: 11.6, h: 2.6, ry: 0 };
let centerRoof = null, homeRoof = null, glassKit = null, kennelLeaves = null, kennelBox = null, kennelK = 0, kennelGoal = 0, kennelRaf = 0, kennelSlide = 6.5, extraSolids = [];
// (the panes of glass: one transparent matte mesh)
function glass(xa, za, xb, zb, ya, yb) { glassKit.box((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2, Math.abs(xb - xa), yb - ya, Math.abs(zb - za), 0xcfe8f0); }
function center(b) {
    const C = TW.CENTER, h = C.h, dh = C.dh, x0 = C.x0, x1 = C.x1, z0 = C.z0, z1 = C.z1, hz = C.hallZ, wx = C.wingX, d0 = C.door[0], d1 = C.door[1], k0 = C.kennelDoor[0], k1 = C.kennelDoor[1], wd = C.wingDoor, al = C.alcove;
    const ST = { cell: CELL.STUCCO }, PL = { cell: CELL.PLANKS }, TL = { cell: CELL.TILE }, RUG = { cell: CELL.CARPET }, SS = { cell: CELL.STONE }, CO = { cell: CELL.CONCRETE };
    const wall = b.wall, teal = b.roof, tealM = 0x4a9a88, tealD = 0x2f6f5f, cream = 0xfff1d6, K0 = kitAt(b.x, b.z), fy = h - 2.7;
    const F = frame({ ...b, face: 's' }), F0 = frame({ ...b, face: 'n' });
    const REC = [0xfff1d6, 0x7cc4b0], WAI = [0xffe9a8, 0xa8d8c8], OFF = [0xdbe8cc, 0x86ae92], HAL = [0xd9eef0, 0xf4f8f6];
    // a bit of wall lined in a room's colours (below 4.2 a wainscot with a rail on it); dx / dz: which way the room is
    const line = (xa, za, xb, zb, ya, yb, R, dx, dz) => {
        const yr = 4.2;
        if (yb <= yr + 0.01) { slab(xa, za, xb, zb, ya, yb, R[1], ST); return; }
        if (ya < yr) {
            slab(xa, za, xb, zb, ya, yr, R[1], R === HAL ? TL : PL); slab(xa, za, xb, zb, yr, yb, R[0], ST);
            slab(xa - (dx < 0 ? 0.1 : 0), za - (dz < 0 ? 0.1 : 0), xb + (dx > 0 ? 0.1 : 0), zb + (dz > 0 ? 0.1 : 0), yr - 0.15, yr + 0.15, TRIM);
        } else slab(xa, za, xb, zb, ya, yb, R[0], ST);
    };
    // ----- the outside: cream stucco walls (the doorway at the front), a stone footing, white corner posts, a teal frieze under the eaves
    slab(x0, z1 - 0.5, d0, z1, 0, h, wall, ST); slab(d1, z1 - 0.5, x1, z1, 0, h, wall, ST); slab(d0, z1 - 0.5, d1, z1, dh, h, wall, ST);
    slab(x0, z0, x1, z0 + 0.5, 0, h, wall, ST); slab(x0, z0 + 0.5, x0 + 0.5, z1 - 0.5, 0, h, wall, ST); slab(x1 - 0.5, z0 + 0.5, x1, z1 - 0.5, 0, h, wall, ST);
    slab(x0 - 0.3, z1, d0 - 0.5, z1 + 0.3, 0, 1.2, FOUND, SS); slab(d1 + 0.5, z1, x1 + 0.3, z1 + 0.3, 0, 1.2, FOUND, SS);
    slab(x0 - 0.3, z0 - 0.3, x1 + 0.3, z0, 0, 1.2, FOUND, SS); slab(x0 - 0.3, z0, x0, z1, 0, 1.2, FOUND, SS); slab(x1, z0, x1 + 0.3, z1, 0, 1.2, FOUND, SS);
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(cx, h / 2, cz, 1.6, h, 1.6, TRIM);
    slab(x0, z1, x1, z1 + 0.2, fy, h, tealM); slab(x0, z0 - 0.2, x1, z0, fy, h, tealM); slab(x0 - 0.2, z0, x0, z1, fy, h, tealM); slab(x1, z0, x1 + 0.2, z1, fy, h, tealM);
    slab(x0, z1, x1, z1 + 0.3, fy - 0.2, fy, TRIM); slab(x0, z0 - 0.3, x1, z0, fy - 0.2, fy, TRIM);
    // (a pale string course along the outside)
    slab(x0 - 0.15, z1, x1 + 0.15, z1 + 0.15, STRING_Y - 0.4, STRING_Y, TRIM); slab(x0 - 0.15, z0 - 0.15, x1 + 0.15, z0, STRING_Y - 0.4, STRING_Y, TRIM);
    slab(x0 - 0.15, z0, x0, z1, STRING_Y - 0.4, STRING_Y, TRIM); slab(x1, z0, x1 + 0.15, z1, STRING_Y - 0.4, STRING_Y, TRIM);
    // ----- windows: big ones along the front (frames and glass, lit after dark), tall ones on the sides, high ones at the back
    for (const [u, w] of [[-17.5, 3.2], [17.5, 3.2], [-30, 8], [-46, 8], [30, 8], [46, 8]]) win(F, 0, u, 10, w, 9);
    for (const sd of [2, 3]) for (const [z, w, y, hh] of [[-495, 8, 10, 9], [-479, 8, 10, 9], [-518, 6, 13.5, 6], [-530, 6, 13.5, 6], [-542, 6, 13.5, 6]]) win(F0, sd, z - b.z, y, w, hh);
    for (const x of TW.STALLS.map((s) => s.x)) win(F0, 0, x, 14.5, 7, 4.5);
    // ----- the front door: its casing, two glass doors slid open against the inside wall, a welcome mat, the stoop, a canopy on two posts
    slab(d0 - 0.7, z1 - 1.2, d0, z1 + 0.5, 0, dh + 0.2, TRIM); slab(d1, z1 - 1.2, d1 + 0.7, z1 + 0.5, 0, dh + 0.2, TRIM); slab(d0 - 0.7, z1 - 1.2, d1 + 0.7, z1 + 0.5, dh, dh + 0.9, TRIM);
    useDet = true;
    for (const sx of [-1, 1]) {
        const xa = sx < 0 ? d0 - 5.3 : d1, xb = xa + 5.3;
        slab(xa, z1 - 1.6, xb, z1 - 1.1, 0.12, dh - 0.3, 0x3f8fa8); slab(xa + 0.5, z1 - 1.7, xb - 0.5, z1 - 1.6, 0.8, dh - 0.8, 0xcfeaf8);
    }
    slab(-5.8, z1 - 5.4, 5.8, z1 - 1.2, 0.12, 0.2, 0xb8845a, RUG); slab(-5, z1 - 4.6, 5, z1 - 1.8, 0.2, 0.22, 0xf1e6cc, RUG);
    useDet = false;
    slab(d0, z1 - 1, d1, z1, 0, 0.16, 0xc8a070, PL);
    const sz = z1 + 3.4, cy = dh + 1.6, up = h - 18;
    slab(-15.5, z1, 15.5, sz, 0, 0.35, CONC, CO); solid(-15.5, 0, z1, 15.5, 0.35, sz);
    slab(-9, sz, 9, sz + 1.1, 0, 0.17, CONC, CO);
    slab(-14.4, z1, 14.4, sz + 0.7, cy - 0.5, cy, TRIM); box(0, cy + 0.8, z1 + 1.9, 29.4, 0.45, 4.9, teal, { rx: 0.15, cell: CELL.SHINGLE });
    for (const sx of [-1, 1]) { box(sx * 13, (cy - 0.5) / 2, sz - 0.5, 1.2, cy - 0.5, 1.2, TRIM); box(sx * 13, 0.7, sz - 0.5, 1.9, 1.4, 1.9, FOUND, SS); solidAt(sx * 13, sz - 0.5, 1.5, 1.5, cy - 0.5); }
    for (const x of [-7.5, 7.5]) lantern(K0, x, cy - 1.2, z1 + 2.4);
    box(0, cy - 1.7, sz + 0.55, 13, 1.9, 0.3, cream); words('s', 'WELCOME HOME', 11.4, 0, cy - 1.5, sz + 0.74, '#2f7f98', 0);
    // the paw sign: a teal roundel in a pale rim, a white paw in it, the name either side
    round('cyl', 0xfff3dc, 0, 14.9 + up - 0.15, z1 + 0.15, 3.1, 0.3, { rx: Math.PI / 2 }); round('cyl', teal, 0, 14.9 + up - 0.2, z1 + 0.35, 2.7, 0.4, { rx: Math.PI / 2 });
    paw('s', 0, 15.2 + up, z1 + 0.55, 1.15, 0xffffff, 0);
    for (const [sx, t] of [[-1, 'SUNNY HILLS'], [1, 'RESCUE CENTER']]) { slab(sx * 13 - 7.4, z1, sx * 13 + 7.4, z1 + 0.3, 13.1 + up, 16.7 + up, tealD); words('s', t, 13.4, sx * 13, 14.9 + up, z1 + 0.3, '#fff3dc', 0.02); }
    // flower beds under the windows, benches by the door
    for (const [x, w] of [[-34, 28], [34, 28]]) { slab(x - w / 2, z1 + 0.3, x + w / 2, z1 + 1.9, 0, 0.9, FOUND, SS); flowers(x, z1 + 1.1, w - 0.6, 1.2, 61 + (x > 0 ? 1 : 0), { y: 0.9, k: 1.2 }); solid(x - w / 2, 0, z1 + 0.3, x + w / 2, 0.9, z1 + 1.9); }
    useDet = true;
    // ----- the inside: walls lined in each room's colours (reception cream and teal, the waiting room sunny, the office sage, the hall pale blue)
    // the front wall
    line(x0 + 1, z1 - 1, -wx, z1 - 0.5, 0.12, h, WAI, 0, -1); line(wx, z1 - 1, x1 - 1, z1 - 0.5, 0.12, h, OFF, 0, -1);
    line(-wx, z1 - 1, d0, z1 - 0.5, 0.12, h, REC, 0, -1); line(d1, z1 - 1, wx, z1 - 0.5, 0.12, h, REC, 0, -1); line(d0, z1 - 1, d1, z1 - 0.5, dh, h, REC, 0, -1);
    // the side walls and the back
    line(x0 + 0.5, hz + 0.5, x0 + 1, z1 - 1, 0.12, h, WAI, 1, 0); line(x1 - 1, hz + 0.5, x1 - 0.5, z1 - 1, 0.12, h, OFF, -1, 0);
    line(x0 + 0.5, z0 + 1, x0 + 1, hz - 0.5, 0.12, h, HAL, 1, 0); line(x1 - 1, z0 + 1, x1 - 0.5, hz - 0.5, 0.12, h, HAL, -1, 0);
    line(x0 + 1, z0 + 0.5, x1 - 1, z0 + 1, 0.12, h, HAL, 0, 1);
    // the wall between the rooms and the kennel hall (a doorway in it, the kennel door)
    for (const [xa, xb, R] of [[x0 + 1, -wx, WAI], [-wx, k0, REC], [k1, wx, REC], [wx, x1 - 1, OFF]]) line(xa, hz, xb, hz + 0.5, 0.12, h, R, 0, 1);
    line(k0, hz, k1, hz + 0.5, dh, h, REC, 0, 1);
    line(x0 + 1, hz - 0.5, k0, hz, 0.12, h, HAL, 0, -1); line(k1, hz - 0.5, x1 - 1, hz, 0.12, h, HAL, 0, -1); line(k0, hz - 0.5, k1, hz, dh, h, HAL, 0, -1);
    // the walls into the wings (a doorway in each)
    for (const sx of [-1, 1]) {
        const a = sx * wx, ra = sx * (wx - 0.5), wa = sx * (wx + 0.5), W = sx < 0 ? WAI : OFF;
        for (const [za, zb, ya] of [[hz + 0.5, wd[0], 0.12], [wd[1], z1 - 1, 0.12], [wd[0], wd[1], dh]]) {
            line(Math.min(ra, a), za, Math.max(ra, a), zb, ya, h, REC, -sx, 0); line(Math.min(a, wa), za, Math.max(a, wa), zb, ya, h, W, sx, 0);
        }
        slab(Math.min(ra, wa), wd[0], Math.max(ra, wa), wd[1], 0.12, 0.17, 0xc8a070, PL);
        // (the doorway's casing)
        for (const z of [wd[0] - 0.3, wd[1] + 0.3]) slab(Math.min(ra, wa) - 0.12, z - 0.3, Math.max(ra, wa) + 0.12, z + 0.3, 0.12, dh + 0.4, TRIM);
        slab(Math.min(ra, wa) - 0.12, wd[0] - 0.6, Math.max(ra, wa) + 0.12, wd[1] + 0.6, dh - 0.1, dh + 0.5, TRIM);
    }
    slab(k0 - 0.4, hz - 0.5, k1 + 0.4, hz + 0.5, 0, 0.15, 0xc8a070, PL);
    // the floors: the waiting room's boards, reception's tiles, the office's carpet, the hall's tiles
    slab(x0 + 1, hz + 0.5, -wx, z1 - 1, 0, 0.12, 0xd9b27c, PL); slab(-wx, hz + 0.5, wx, z1 - 1, 0, 0.12, 0xece4d0, TL);
    slab(wx, hz + 0.5, x1 - 1, z1 - 1, 0, 0.12, 0x8aa3b0, RUG); slab(x0 + 1, z0 + 1, x1 - 1, hz - 0.5, 0, 0.12, 0xe3ece9, TL);
    // ----- reception: the check-in desk across it (two service windows in a glass screen over it), benches by the door, the queue rail
    const D = C.desk, dcx = (D.x0 + D.x1) / 2;
    slab(D.x0, D.z0, D.x1, D.z1, 0.12, 3.4, tealM, PL); slab(D.x0 - 0.4, D.z0 - 0.5, D.x1 + 0.4, D.z1 + 0.5, 3.4, 3.75, 0xf3e2c0, PL);
    for (const x of [-9.5, 0, 9.5]) onWall('s', x, 1.8, D.z1, 7.2, 2.6, 0.12, shade(tealM, 1.15), PL);
    paw('s', 0, 1.9, D.z1 + 0.1, 0.95, 0xfff1d6, 0.04);
    for (const x of [-14, -11, -3, 3, 11, 14]) slab(x - 0.25, D.z0 + 0.5, x + 0.25, D.z0 + 1.5, 3.75, 8.2, 0xf3e2c0);
    slab(D.x0 - 0.3, D.z0 + 0.3, D.x1 + 0.3, D.z0 + 1.7, 8.2, 9.9, tealD, PL);
    words('s', 'HELLO!', 6.4, -7, 9, D.z0 + 1.7, '#fff3dc'); words('s', 'CHECK-IN', 6.4, 7, 9, D.z0 + 1.7, '#fff3dc');
    for (const x of [-7, 7]) slab(x - 4.2, D.z0 + 0.3, x + 4.2, D.z0 + 1.8, 3.75, 3.95, 0xf3e2c0);
    glass(-14, D.z0 + 1.1, -11, D.z0 + 1.3, 3.75, 8.2); glass(-3, D.z0 + 1.1, 3, D.z0 + 1.3, 3.75, 8.2); glass(11, D.z0 + 1.1, 14, D.z0 + 1.3, 3.75, 8.2);
    round('dome', 0xe0b050, -4.8, 3.75, D.z0 + 1.8, 0.5, 0.5); round('cyl', 0xcfe8f0, 4.6, 3.75, D.z0 + 1.8, 0.55, 1.1); round('cyl', RED, 4.6, 4.85, D.z0 + 1.8, 0.6, 0.22);
    box(-11.8, 4.9, D.z0 + 0.5, 2.4, 1.9, 0.18, 0x20252b); box(-11.8, 4.2, D.z0 + 0.7, 0.3, 0.8, 0.3, IRON); box(11.8, 3.8, D.z0 + 0.6, 2, 0.1, 1.4, 0xfff8e8);
    solidAt(TW.KEEPER.x, TW.KEEPER.z, 1.2, 1.2, 6);
    benches([[-12.5, z1 - 2.4, 0], [12.5, z1 - 2.4, 0]]);
    for (const sx of [-1, 1]) {
        // cupboards in the back corners (drawers, boxes and binders on them)
        const cx = sx * 17;
        slab(cx - 2, hz + 0.5, cx + 2, hz + 2.4, 0.12, 4.4, 0x9a6b44, PL); solid(cx - 2, 0, hz + 0.5, cx + 2, 4.4, hz + 2.4);
        for (const [ya, yb] of [[0.2, 1.5], [1.65, 2.95], [3.1, 4.3]]) slab(cx - 1.8, hz + 2.4, cx + 1.8, hz + 2.5, ya, yb, 0xb8845a, PL);
        for (let i = 0; i < 4; i++) dbox(cx - 1.4 + i * 0.95, 5.3, hz + 1.5, 0.8, 1.6, 1.3, [0xe8785a, 0xfff1d6, 0x6ab0d8, 0xfff1d6][i]);
        // the queue rail: brass posts with a red belt between them, along each side of the lane to the desk
        for (const z of [-474, -479, -484, -489]) { box(sx * 4.5, 1.7, z, 0.4, 3.4, 0.4, 0xd8b050); round('ball', 0xd8b050, sx * 4.5, 3.4, z, 0.4, 0.8); round('cyl', 0xd8b050, sx * 4.5, 0.12, z, 0.7, 0.2); }
        for (const z of [-476.5, -481.5, -486.5]) box(sx * 4.5, 2.9, z, 0.12, 0.45, 4.6, RED);
        solid(sx * 4.5 - 0.3, 0, -489.3, sx * 4.5 + 0.3, 3.4, -473.7);
        pot(sx * 17.4, -472.8, 1.3, sx < 0 ? 0xc8744a : 0x6aa8c8);
        floorLamp(sx * 18.2, -480);
    }
    slab(-4.2, -495, 4.2, -469.6, 0.12, 0.16, tealM, RUG); slab(-3.4, -495, 3.4, -469.6, 0.16, 0.18, cream, RUG);
    // ----- the waiting room: benches round it, a play corner (a mat, a toy box, a tunnel, a stack of blocks), a water station, a leash board
    round('disc', 0xf6dca6, -38, 0.125, -489, 8.6, 1, { cell: CELL.CARPET }); round('disc', 0x8fd0c0, -38, 0.13, -489, 6, 1, { cell: CELL.CARPET }); round('disc', 0xfff1d6, -38, 0.135, -489, 2.8, 1, { cell: CELL.CARPET });
    benches([[x0 + 2.4, -499, -Math.PI / 2], [x0 + 2.4, -490, -Math.PI / 2], [x0 + 2.4, -481, -Math.PI / 2], [-46, hz + 2.1, Math.PI], [-32, hz + 2.1, Math.PI]]);
    slab(-54, -478, -33, -470, 0.12, 0.17, 0xffd86a, RUG);
    for (const [x, c] of [[-47.5, 0xff9ab8], [-43.8, 0x8ad0f0], [-40.1, 0xb8e08a], [-36.4, 0xffffff]]) slab(x - 1.6, -477, x + 1.6, -475, 0.17, 0.19, c, RUG);
    box(-52.6, 1.4, -472.6, 3.4, 2.8, 4.4, 0xc8a070, PL); solid(-54.3, 0, -474.8, -50.9, 2.8, -470.4);
    for (const [dz, c] of [[-1.3, RED], [0, 0x3a7ad8], [1.3, 0xffc83a]]) round('ball', c, -52.6, 2.8, -472.6 + dz, 0.6, 1.2);
    tunnel(-44, -472.6, true, 8, 0xff9ab8);
    for (const [bx, by, c] of [[-37.4, 0, 0xff7aa8], [-37.4, 1.7, 0xffd24a], [-35.7, 0, 0x6ac8ff]]) dbox(bx, 0.17 + by + 0.85, -473.4, 1.7, 1.7, 1.7, c, { ry: 0.2 });
    solid(-38.2, 0, -474.3, -34.8, 3.5, -472.5);
    slab(-31, -475.4, -22, -471.8, 0.12, 0.16, 0x7ab8d8, RUG);
    for (const [x, c] of [[-28.6, 0x3a7ad8], [-26.5, RED], [-24.4, 0xffc83a]]) bowl(x, 0.16, -473.6, 0.85, c, WATERC, K0);
    onWall('e', x0 + 1, 3.7, -505.4, 4.4, 2.2, 0.3, 0x9a6b44, PL); words('e', 'LEASH HOOKS', 4, x0 + 1, 4.2, -505.4, '#fff1d6', 0.34);
    for (let i = 0; i < 4; i++) { const c = [RED, 0x3a7ad8, 0xffc83a, 0x7ad88a][i]; dbox(x0 + 1.5, 3.2, -506.8 + i * 1.2, 0.5, 1.5, 0.4, c); }
    pot(x0 + 2.4, hz + 1.8, 1.3); pot(-22.2, hz + 1.8, 1.2, 0xc87ab0); floorLamp(-22.4, -470.8); pot(x0 + 2.4, -470.6, 1.1);
    // ----- the counselor's office: his desk with a lamp and a monitor, two chairs, bookshelves, a sofa, a rug
    const O = C.office, ocx = (O.x0 + O.x1) / 2;
    slab(O.x0, O.z0, O.x1, O.z1, 0.12, 2.8, 0x9a6b44, PL); slab(O.x0 - 0.4, O.z0 - 0.4, O.x1 + 0.4, O.z1 + 0.4, 2.8, 3.1, 0xc8a070, PL);
    paw('s', ocx, 1.5, O.z1, 0.8, 0xfff1d6, 0.04);
    box(ocx - 3, 4.4, O.z0 + 0.8, 3.2, 2.3, 0.25, 0x20252b); box(ocx - 3, 3.4, O.z0 + 1.1, 0.5, 0.8, 0.5, IRON); box(ocx + 2.6, 3.15, O.z0 + 1.9, 3.2, 0.1, 1.1, 0xe8e8e8);
    box(O.x1 - 1.6, 3.5, O.z0 + 0.6, 0.2, 0.9, 0.2, IRON); box(O.x1 - 1.6, 4.2, O.z0 + 0.6, 1.3, 0.8, 1.3, 0xffe6a0, { glow: 4 });
    round('cyl', 0xfff1d6, O.x0 + 1, 3.1, O.z0 + 1.7, 0.45, 0.9); dbox(O.x1 - 0.9, 3.2, O.z0 + 2.4, 1.6, 0.18, 2, 0xfff8e8, { ry: 0.3 }); dbox(O.x1 - 0.9, 3.4, O.z0 + 2.4, 1.5, 0.18, 1.9, 0xe0f0ff, { ry: -0.2 });
    box(ocx, 3.5, O.z1 + 0.2, 3.4, 0.9, 0.4, tealD); label('BASIL', 3.0, ocx, 3.5, O.z1 + 0.42, 0, 1, '#fff3dc');
    chair(ocx - 4.5, O.z1 + 4, 0, 0xe8a060); chair(ocx + 4.5, O.z1 + 4, 0, 0x7ab8d8);
    slab(ocx - 10, O.z1 + 1.5, ocx + 10, O.z1 + 12, 0.12, 0.17, 0xf1e6cc, RUG); slab(ocx - 9.4, O.z1 + 2.1, ocx + 9.4, O.z1 + 11.4, 0.17, 0.19, 0x6aa8a0, RUG); slab(ocx - 8.8, O.z1 + 2.7, ocx + 8.8, O.z1 + 10.8, 0.19, 0.2, 0xf1e6cc, RUG);
    // (a long bookshelf along the east wall, books on every shelf, a sofa under the front windows' wall, plants and lamps)
    slab(x1 - 3, -506.5, x1 - 1, -486, 0.12, 4.6, 0x9a6b44, PL); solid(x1 - 3, 0, -506.5, x1 - 1, 4.6, -486);
    for (const y of [1.55, 3]) slab(x1 - 3.1, -506.3, x1 - 3, -486.2, y, y + 0.28, WOOD, PL);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) dbox(x1 - 2.2, 0.4 + r * 1.5 + 0.7, -505.6 + i * 1.4 + (r % 2) * 0.2, 0.9, 1.1 + (i % 3) * 0.2, 0.9, [0xc8483a, 0x3a7ad8, 0xffc83a, 0x4a9a58, 0xf0e6d0, 0x8a5aa8][(i + r * 2) % 6]);
    box(x1 - 3.4, 1.1, -478, 3.6, 2.2, 11, 0xb8845a, { soft: true }); box(x1 - 2, 2.9, -478, 1, 3.4, 11, 0xb8845a, { soft: true }); solid(x1 - 5.2, 0, -483.6, x1 - 1.4, 2.6, -472.4);
    for (const z of [-482, -478, -474]) box(x1 - 3.6, 2.5, z, 2.6, 0.5, 3.4, shade(0xb8845a, 1.15), { soft: true });
    box(25, 1, -506.2, 3.4, 2, 2.6, 0xb8845a, { soft: true }); solid(23.3, 0, -507.5, 26.7, 2, -504.9);
    slab(21.4, -472.4, 25.4, -469.6, 0.12, 2.6, 0xdbe8cc, PL); round('cyl', 0x6ab0d8, 23.4, 2.6, -471, 1, 1.9, { kit: detAt(23.4, -471) }); solid(21.4, 0, -472.4, 25.4, 4.5, -469.6);
    pot(x1 - 2.4, -470.6, 1.25); pot(x1 - 2.4, -490.4, 1, 0xc87ab0); pot(21.8, hz + 1.8, 1.2); floorLamp(22.4, -489);
    // ----- the kennel hall: six glass-fronted kennels along the north wall, three each side of an alcove with the arrivals board (a raised floor,
    // pastel back walls, beds, bowls and toys, a name plaque on each), a runner and benches for the visitors, the door (it slides open when you're called)
    const PEN = [0xffd9d0, 0xd3ecff, 0xe2f5c8, 0xfff0b8, 0xe6d6ff, 0xc9f0e4], BED = [0xe8785a, 0x3f8fa8, 0x7ab85a, 0xe8a830, 0x9a6ac8, 0x3aa88a];
    const pz0 = z0 + 1, pz1 = C.pens.z1;
    for (const x of [-55, -39, -23, -7, 7, 23, 39, 55]) { slab(x - 0.25, pz0, x + 0.25, pz1, 0.12, 7.2, 0xf6f1e6, PL); slab(x - 0.3, pz1 - 0.3, x + 0.3, pz1 + 0.3, 0, 7.4, 0xf6f1e6); }
    TW.STALLS.forEach((s, i) => {
        const xa = s.x - 8, xb = s.x + 8, odd = i % 2, K = detAt(s.x, pz0);
        slab(xa + 0.25, pz0, xb - 0.25, pz1, 0.12, 0.24, 0xe6cf9c, PL);
        slab(xa + 0.25, pz0 + 0.1, xb - 0.25, pz0 + 0.18, 0.24, 6.9, PEN[i], ST);
        slab(xa + 0.3, pz1 - 0.3, xb - 0.3, pz1 + 0.3, 6.6, 7.4, tealM, PL);
        slab(xa + 0.3, pz1 - 0.28, xb - 0.3, pz1 + 0.28, 0, 1.3, PEN[i], PL);
        // (the plaque on the front panel: low enough to read from above, the cut walls round it)
        slab(s.x - 2.9, pz1 + 0.28, s.x + 2.9, pz1 + 0.4, 0.12, 1.2, 0xfff6e4); slab(s.x - 2.65, pz1 + 0.4, s.x + 2.65, pz1 + 0.48, 0.2, 1.1, tealM);
        label('KENNEL ' + (i + 1), 4.9, s.x, 0.65, pz1 + 0.52, 0, 1, '#fff3dc');
        paw('s', s.x + (odd ? -5.4 : 5.4), 0.62, pz1 + 0.28, 0.26, 0xffffff, 0.02);
        glass(xa + 0.5, pz1 - 0.06, xb - 0.5, pz1 + 0.06, 1.3, 6.6);
        // (the little glass door: a frame stood proud of the glass, a gold handle)
        const dxc = s.x + (odd ? -3.4 : 3.4);
        slab(dxc - 2.6, pz1 + 0.06, dxc + 2.6, pz1 + 0.4, 1.3, 1.65, 0xf6f1e6); slab(dxc - 2.6, pz1 + 0.06, dxc + 2.6, pz1 + 0.4, 6.1, 6.45, 0xf6f1e6);
        slab(dxc - 2.6, pz1 + 0.06, dxc - 2.25, pz1 + 0.4, 1.3, 6.45, 0xf6f1e6); slab(dxc + 2.25, pz1 + 0.06, dxc + 2.6, pz1 + 0.4, 1.3, 6.45, 0xf6f1e6);
        box(dxc + (odd ? 1.6 : -1.6), 3.9, pz1 + 0.6, 0.3, 1.6, 0.3, 0xd8b050);
        // (the name card over it)
        slab(s.x - 3.5, pz1 - 0.2, s.x + 3.5, pz1 + 0.2, 7.4, 9.6, 0xfff6e4); slab(s.x - 3.2, pz1 + 0.2, s.x + 3.2, pz1 + 0.3, 7.7, 9.3, tealM);
        label('KENNEL ' + (i + 1), 5.8, s.x, 8.5, pz1 + 0.35, 0, 1, '#fff3dc');
        // inside: a bed, a blanket, two bowls, a few toys, a paw on the wall
        const bx = s.x + (odd ? 4.2 : -4.2), bz = pz0 + 3.6;
        box(bx, 0.8, bz, 5.6, 1.1, 4, BED[i], { soft: true }); box(bx, 1.3, bz, 4.6, 0.6, 3.2, shade(BED[i], 1.25), { soft: true }); box(bx + (odd ? 1.7 : -1.7), 1.9, bz - 0.9, 1.5, 0.8, 1.2, 0xfff6e6, { soft: true, ry: 0.3 });
        slab(s.x + (odd ? -6.6 : 2.6), pz0 + 1.2, s.x + (odd ? -2.6 : 6.6), pz0 + 5.2, 0.24, 0.3, 0xfff1d6, RUG);
        bowl(s.x + (odd ? -4.8 : 4.8), 0.24, pz1 - 3, 0.72, RED, 0x8a5a34, K); bowl(s.x + (odd ? -6.4 : 6.4), 0.24, pz1 - 3.5, 0.62, 0x3a7ad8, WATERC, K);
        round('ball', [0xff7aa8, 0xffd24a, 0x6ac8ff, 0x7ad88a, 0xff8a4a, 0xb48cff][i], s.x + (odd ? 3 : -3), 0.24, pz1 - 4.4, 0.62, 1.24, { kit: K });
        dbox(s.x + (odd ? 5.2 : -5.2), 0.55, pz1 - 5.4, 1.8, 0.3, 0.45, 0xfff1d6); dbox(s.x + (odd ? 5.7 : -5.7), 0.55, pz1 - 5.1, 0.5, 0.3, 0.7, 0xfff1d6);
        paw('s', bx, 3.6, pz0 + 0.19, 0.75, 0xffffff, 0);
        // (the visitor's mat in front of it: where you stand to meet the animal)
        slab(s.x - 6.4, pz1 + 0.9, s.x + 6.4, pz1 + 7, 0.12, 0.16, shade(PEN[i], 0.9), RUG); slab(s.x - 5.6, pz1 + 1.5, s.x + 5.6, pz1 + 6.4, 0.16, 0.18, shade(PEN[i], 1.04), RUG);
    });
    solid(x0 + 1, 4.4, pz1 - 0.3, al[0], 14, pz1 + 0.3, { noStep: true }); solid(al[1], 4.4, pz1 - 0.3, x1 - 1, 14, pz1 + 0.3, { noStep: true });
    // the alcove between the kennels: the dark board for the new arrivals' clock in a wooden frame, a bench to wait on, plants
    const A = ARRIVALS_BOARD;
    slab(A.x - A.w / 2 - 0.45, A.z - 0.4, A.x + A.w / 2 + 0.45, A.z + 0.1, A.y - A.h / 2 - 0.45, A.y + A.h / 2 + 0.45, DWOOD, PL);
    slab(A.x - A.w / 2, A.z + 0.1, A.x + A.w / 2, A.z + 0.2, A.y - A.h / 2, A.y + A.h / 2, 0x20252b);
    benches([[0, A.z + 5.2, 0]]);
    pot(-6.1, A.z + 0.1, 0.9); pot(6.1, A.z + 0.1, 0.9);
    slab(-3.4, A.z + 2.6, 3.4, hz - 0.6, 0.12, 0.16, tealM, RUG); slab(-2.6, A.z + 2.6, 2.6, hz - 0.6, 0.16, 0.18, cream, RUG);
    benches([[-38, hz - 2.2, 0], [38, hz - 2.2, 0]]);
    for (const sx of [-1, 1]) { pot(sx * 52.8, hz - 1.8, 1.2); floorLamp(sx * 52.6, -521); pot(sx * 52.8, -535.4, 1.1); }
    // ----- up under the roof (you walk in now, the camera in the room with you): a flat ceiling with teal beams, lamps hung from it, windows
    // with the sky in them to match the outside, banners and a clock over the kennel door
    slab(x0 + 1, z0 + 1, x1 - 1, z1 - 1, h - 0.4, h, 0xf8f1e2, ST);
    for (const z of [-474, -490, -506, -522, -538]) slab(x0 + 1, z - 0.7, x1 - 1, z + 0.7, h - 1.9, h - 0.4, tealD, PL);
    for (const x of [-38, 0, 38]) slab(x - 0.5, z0 + 1, x + 0.5, z1 - 1, h - 1.2, h - 0.4, shade(tealD, 1.2), PL);
    for (const [x, z, c] of [[-8, -482, tealM], [8, -482, tealM], [0, -490, tealM], [-38, -489, 0xe8b850], [38, -489, 0x86ae92], [-31, -522, 0x8fd0c0], [31, -522, 0x8fd0c0], [0, -522, tealM], [-47, -522, 0xffd9d0], [47, -522, 0xffd9d0]]) hang(x, z, h - 1.2, 15, c);
    for (const [u, w] of [[-17.5, 3.2], [17.5, 3.2], [-30, 8], [-46, 8], [30, 8], [46, 8]]) pane('n', u, 10, z1 - 1, w, 9);
    for (const [z, w, y, hh] of [[-495, 8, 10, 9], [-479, 8, 10, 9], [-518, 6, 13.5, 6], [-530, 6, 13.5, 6], [-542, 6, 13.5, 6]]) { pane('e', x0 + 1, y, z, w, hh); pane('w', x1 - 1, y, z, w, hh); }
    for (const x of TW.STALLS.map((st) => st.x)) pane('s', x, 14.5, z0 + 1, 7, 4.5);
    for (const sx of [-1, 1]) { onWall('s', sx * 14, 13.5, hz + 0.5, 6.4, 8.4, 0.2, tealM); paw('s', sx * 14, 14.2, hz + 0.5 + 0.2, 1.1, 0xffffff, 0.02); words('s', sx < 0 ? 'ADOPT' : 'LOVE', 5, sx * 14, 10.9, hz + 0.5, '#fff3dc', 0.24); }
    wallClock('s', 0, 16, hz + 0.5, 2);
    words('s', 'EVERY ANIMAL DESERVES A HOME', 22, 0, 18.1, hz + 0.5, '#2f7f98', 0.06);
    useDet = false;
    // the kennel door: two leaves of teal with a round window each, sliding apart along the wall (setKennelDoor)
    const kw = (k1 - k0) / 2 + 0.4, lh = dh - 0.8;
    kennelSlide = kw + 0.1;
    const lk = (sx) => {
        const k = new Kit({ glow: true, cells: true, noShade: true }), z = hz + 0.7, xa = sx < 0 ? k0 - 0.3 : 0 - 0.1;
        k.box(xa + kw / 2, lh / 2, z, kw, lh, 0.4, tealM, { cell: CELL.PLANKS }); k.box(xa + kw / 2, 6.4, z + 0.24, 3.4, 3.4, 0.1, 0xf6f1e6);
        k.box(xa + kw / 2, 6.4, z + 0.3, 2.8, 2.8, 0.1, GLASS, { glow: 3, cell: CELL.GLASS }); k.box(xa + (sx < 0 ? kw - 0.7 : 0.7), 4.6, z + 0.34, 0.3, 2.4, 0.3, 0xd8b050);
        k.box(xa + kw / 2, 0.5, z + 0.22, kw - 0.6, 1, 0.1, tealD);
        return k;
    };
    kennelLeaves = [lk(-1), lk(1)];
    kennelBox = { min: [k0, 0, hz - 0.5], max: [k1, dh, hz + 0.5], door: 1 };
    extraSolids.push(kennelBox);
    // ----- the roof: its own kit (hidden while you're inside, so the camera can look down on you): a low teal gable, a cupola, a chimney
    const rk = newKit(), RF = frame({ ...b, face: 'n' }, rk), rise = 11;
    gableRoof(RF, b.w, b.d, h, teal, wall, 2.4, CELL.STUCCO, rise);
    const ridge = h + rise;
    rk.box(b.x, ridge + 1.9, b.z, 4.8, 3.4, 4.8, cream); for (const y of [1.1, 1.9, 2.7]) rk.box(b.x, ridge + y, b.z, 5, 0.3, 3.8, shade(tealM, 0.9));
    round('pyr', teal, b.x, ridge + 3.6, b.z, 6.4, 2.8, { kit: rk, cell: CELL.SHINGLE });
    rk.box(b.x, ridge + 7.3, b.z, 0.14, 2.2, 0.14, IRON); rk.box(b.x + 0.8, ridge + 7.9, b.z, 1.6, 0.5, 0.1, IRON);
    rk.box(-34, ridge + 2.6, b.z, 3, 6.4, 3, BRICKC, { cell: CELL.BRICK }); rk.box(-34, ridge + 5.6, b.z, 3.6, 0.5, 3.6, 0x8a8478);
    for (const sx of [-1, 1]) { round('cyl', cream, sx * (x1 + 0.2), h + 5, b.z, 1.9, 0.3, { kit: rk, rz: Math.PI / 2 }); round('cyl', tealM, sx * (x1 + 0.35), h + 5, b.z, 1.4, 0.3, { kit: rk, rz: Math.PI / 2 }); }
    centerRoof = rk;
}

// ----- the Haven Riding Club: the stables (open along their south front: seven loose boxes along the back, the tack room at the west end),
// the paddock with its white rails, its gates, its show jumps and its sand -----
const HORSES = ['Biscuit', 'Clover', 'Maple', 'Pepper', 'Hazel', 'Nutmeg', 'Willow'];
function stables(b) {
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, h = b.h, wall = b.wall, roof = b.roof, K = kitAt(b.x, b.z), F = frame(b);
    const PL = { cell: CELL.PLANKS }, ST = { cell: CELL.STONE }, DI = { cell: CELL.DIRT }, lin = 0xdcbc8c, zr = z0 + 9;
    // three walls of red boards (pale boards inside), a stone footing, white corner boards
    slab(x0, z0, x1, z0 + 1, 0, h, wall, PL); slab(x0, z0 + 1, x0 + 1, z1, 0, h, wall, PL); slab(x1 - 1, z0 + 1, x1, z1, 0, h, wall, PL);
    slab(x0 + 1, z0 + 1, x1 - 1, z0 + 1.15, 0.1, h - 0.4, lin, PL); slab(x0 + 1, z0 + 1.15, x0 + 1.15, z1, 0.1, h - 0.4, lin, PL); slab(x1 - 1.15, z0 + 1.15, x1 - 1, z1, 0.1, h - 0.4, lin, PL);
    slab(x0 - 0.25, z0 - 0.25, x1 + 0.25, z0, 0, 1.2, FOUND, ST); slab(x0 - 0.25, z0, x0, z1, 0, 1.2, FOUND, ST); slab(x1, z0, x1 + 0.25, z1, 0, 1.2, FOUND, ST);
    for (const cx of [x0, x1]) for (const cz of [z0, z1]) box(cx + (cx < b.x ? 0.3 : -0.3), h / 2, cz + (cz < b.z ? 0.3 : -0.3), 1, h, 1, CREAM);
    // the floor: packed earth in the aisle, straw in the boxes
    slab(x0 + 1, zr, x1 - 1, z1, 0, 0.1, 0xc8a676, DI);
    // the boxes: a partition between each (planks below, a rail and slats above), the half door in front, a name over it, straw, a bucket, a rack
    const n = HORSES.length, bw = (b.w - 2) / n;
    const dbell = [0xe8785a, 0x3f8fa8, 0x7ab85a, 0xe8a830, 0x9a6ac8, 0x3aa88a, 0xe85a8a];
    for (let i = 0; i <= n; i++) {
        const x = x0 + 1 + i * bw;
        if (i > 0 && i < n) {
            slab(x - 0.25, z0 + 1.15, x + 0.25, zr, 0.1, 4.4, WOOD, PL); slab(x - 0.3, z0 + 1.15, x + 0.3, zr, 4.4, 4.8, DWOOD, PL);
            for (let z = z0 + 2; z < zr - 0.5; z += 1.5) box(x, 6.1, z, 0.22, 2.4, 0.22, DWOOD);
            slab(x - 0.3, z0 + 1.15, x + 0.3, zr, 7.2, 7.5, DWOOD, PL);
        }
        slab(x - 0.35, zr - 0.35, x + 0.35, zr + 0.35, 0, 14, CREAM); solid(x - 0.4, 0, zr - 0.4, x + 0.4, h, zr + 0.4);
    }
    HORSES.forEach((nm, i) => {
        const xc = x0 + 1 + (i + 0.5) * bw, xa = xc - bw / 2, xb = xc + bw / 2;
        slab(xa + 0.3, z0 + 1.15, xb - 0.3, zr - 0.3, 0.1, 0.26, STRAWC, { cell: CELL.STRAW });
        // (the door: boards up to the rail, a dark grille over it, a latch)
        slab(xa + 0.4, zr - 0.15, xb - 0.4, zr + 0.15, 0.1, 4.4, 0xa86a3a, PL); slab(xa + 0.3, zr - 0.2, xb - 0.3, zr + 0.2, 4.4, 4.8, DWOOD, PL);
        for (let k = 0; k < 5; k++) box(xa + 0.9 + k * (bw - 1.8) / 4, 6.5, zr, 0.18, 3.4, 0.18, IRON);
        slab(xa + 0.3, zr - 0.2, xb - 0.3, zr + 0.2, 8.2, 8.5, DWOOD, PL); box(xb - 1.2, 3.4, zr + 0.28, 0.9, 0.35, 0.2, IRON);
        slab(xc - 2.2, zr + 0.3, xc + 2.2, zr + 0.5, 9.6, 11.4, 0xfff6e4); slab(xc - 1.95, zr + 0.5, xc + 1.95, zr + 0.58, 9.85, 11.15, dbell[i]);
        label(nm.toUpperCase(), 3.5, xc, 10.5, zr + 0.62, 0, 1, '#fff6e4');
        // (inside: a bucket of water, a feed bowl, a hay net on the back wall)
        round('cyl', 0x3a7ad8, xa + 1.6, 0.26, zr - 1.6, 0.8, 1.3, { kit: detAt(xc, zr) }); round('cyl', WATERC, xa + 1.6, 1.5, zr - 1.6, 0.66, 0.1, { kit: detAt(xc, zr) });
        bowl(xb - 1.8, 0.26, zr - 1.4, 0.8, RED, 0x8a5a34); box(xb - 1.7, 6.2, z0 + 1.6, 2.6, 1.9, 1.2, 0xe4c66c, { soft: true, cell: CELL.STRAW }); box(xb - 1.7, 7.4, z0 + 1.4, 3, 0.2, 0.3, DWOOD);
        // (a window in the back wall: it shows from outside too)
        slab(xc - 1.6, z0 - 0.2, xc + 1.6, z0, 6.4, 9.6, CREAM); slab(xc - 1.2, z0 - 0.25, xc + 1.2, z0 - 0.15, 6.8, 9.2, GLASS, { glow: 3, cell: CELL.GLASS });
        slab(xc - 1.2, z0 + 1.15, xc + 1.2, z0 + 1.25, 6.8, 9.2, 0xa8d8f4, { glow: 5 });
    });
    // the aisle: bales stacked at the east end, a wheelbarrow, a bucket, hay forks leaning on a post, lanterns hung from the front beam
    bale(x1 - 3.2, 0.1, z1 - 4, false, K); bale(x1 - 3.2, 0.1, z1 - 8.6, false, K); bale(x1 - 3.4, 2.3, z1 - 6.2, false, K);
    solid(x1 - 4.6, 0, z1 - 10.4, x1 - 1.3, 4.5, z1 - 1.6);
    box(x0 + 14, 0.9, z1 - 3, 3, 0.3, 4.4, WOOD, { ry: 0.2 }); box(x0 + 14, 1.4, z1 - 3.3, 2.5, 1, 2.8, 0x6a8a4a, { ry: 0.2 }); round('cyl', IRON, x0 + 14.2, 0.6, z1 - 1, 0.7, 0.3, { rz: Math.PI / 2 });
    solidAt(x0 + 14, z1 - 3, 3.4, 4.6, 2.2, 0, { noStep: true });
    for (const lx of [-1, 1]) box(x0 + 22 + lx * 0.4, 5, zr + 1.6, 0.14, 9, 0.14, 0xa07048, { rx: lx * 0.12 });
    // the front: a cream beam on posts along it, the club's name, lanterns hanging from it
    slab(x0 - 0.2, z1 - 1, x1 + 0.2, z1 + 0.15, 11.4, h + 0.04, CREAM);
    slab(b.x - 14, z1 + 0.15, b.x + 14, z1 + 0.3, 11.8, 13.8, 0x2f6a4a); words('s', (b.name || 'Haven Riding Club').toUpperCase(), 25, b.x, 12.8, z1 + 0.3, '#fff3dc', 0.02);
    for (let i = 0; i <= 4; i++) { const px = x0 + 0.8 + i * (b.w - 1.6) / 4; slab(px - 0.5, z1 - 1, px + 0.5, z1, 0, 11.4, CREAM); solid(px - 0.5, 0, z1 - 1, px + 0.5, 11.4, z1); }
    for (const px of [x0 + 16, x0 + 32, x0 + 48]) lantern(K, px, 10.4, z1 - 0.6);
    // the roof: a barn roof of dark slate, a cupola and a weather vane
    const ry = gambrelRoof(F, b.w, b.d, h, roof, { ends: wall, thick: 1 });
    K.box(b.x, ry + 1.6, b.z, 4.2, 3.2, 4.2, CREAM); for (const y of [0.9, 1.6, 2.3]) K.box(b.x, ry + y, b.z, 4.4, 0.25, 3.2, shade(wall, 0.85));
    round('pyr', roof, b.x, ry + 3.2, b.z, 5.6, 2.6, { cell: CELL.SHINGLE });
    K.box(b.x, ry + 6.6, b.z, 0.14, 1.9, 0.14, IRON); K.box(b.x, ry + 7.1, b.z, 2, 0.14, 0.14, IRON); K.box(b.x + 0.7, ry + 7.3, b.z, 0.6, 0.5, 0.1, IRON);
    // ----- the tack room: a little shed on the west end, its door open on saddles and bridles
    const tx0 = x0 - 9.2, tx1 = x0, tz0 = z0 + 2, tz1 = z1 - 2.5, th = 9, dxc = x0 - 4.6;
    slab(tx0, tz0, tx1, tz0 + 0.8, 0, th, 0x9a5a3a, PL); slab(tx0, tz0 + 0.8, tx0 + 0.8, tz1, 0, th, 0x9a5a3a, PL);
    slab(tx0, tz1 - 0.8, dxc - 2.3, tz1, 0, th, 0x9a5a3a, PL); slab(dxc + 2.3, tz1 - 0.8, tx1, tz1, 0, th, 0x9a5a3a, PL); slab(dxc - 2.3, tz1 - 0.8, dxc + 2.3, tz1, 7.2, th, 0x9a5a3a, PL);
    slab(tx0 + 0.8, tz0 + 0.8, tx1, tz0 + 0.95, 0.1, th - 0.4, lin, PL); slab(tx0 + 0.8, tz0 + 0.95, tx0 + 0.95, tz1 - 0.8, 0.1, th - 0.4, lin, PL);
    slab(tx0, tz0, tx1, tz1, 0, 0.1, 0xc8a676, DI);
    slab(tx0 - 0.25, tz0 - 0.25, tx1, tz1 + 0.25, 0, 0.2, FOUND, ST);
    slab(dxc - 2.9, tz1 - 0.9, dxc - 2.3, tz1 + 0.4, 0, 7.6, CREAM); slab(dxc + 2.3, tz1 - 0.9, dxc + 2.9, tz1 + 0.4, 0, 7.6, CREAM); slab(dxc - 2.9, tz1 - 0.9, dxc + 2.9, tz1 + 0.4, 7.2, 7.8, CREAM);
    slab(dxc + 2.3, tz1 + 0.2, dxc + 2.65, tz1 + 4.4, 0.2, 7, 0x3f8fa8, PL); slab(dxc + 2.3, tz1 + 0.2, dxc + 2.65, tz1 + 4.4, 3.6, 3.9, 0x2f6f5f, PL); solid(dxc + 2.2, 0, tz1 + 0.2, dxc + 2.75, 7, tz1 + 4.4, { noStep: true });
    // (a name over the door)
    words('s', 'TACK ROOM', 7, dxc, 8.4, tz1, '#fff6e4', 0.16); slab(dxc - 4, tz1, dxc + 4, tz1 + 0.12, 7.9, 8.9, 0x2f6a4a);
    // (inside: two saddles on a rack, bridles on hooks, a grooming box, a rug on the floor)
    for (const dz of [-2.4, 0.4]) { box(tx0 + 2, 1.6, tz0 + 3.5 + dz * 2, 0.6, 3.2, 0.6, WOOD); }
    box(tx0 + 2, 3.2, tz0 + 4, 0.5, 0.4, 5.6, WOOD);
    for (const [dz, c] of [[-1.8, 0xb8743a], [1.5, 0x8a4a2a]]) { box(tx0 + 2, 3.9, tz0 + 4.2 + dz, 1.8, 0.7, 2.6, c, { soft: true }); box(tx0 + 2, 3.45, tz0 + 4.2 + dz, 2.2, 0.35, 1.2, shade(c, 0.7)); }
    for (let i = 0; i < 4; i++) { box(tx0 + 1.05, 6.2, tz0 + 2 + i * 1.7, 0.2, 0.2, 0.2, IRON); box(tx0 + 1.15, 5.4, tz0 + 2 + i * 1.7, 0.12, 1.7, 0.5, [0x3a2a22, 0x7a4a2a, 0x2a3a5a, 0x5a2a2a][i]); }
    box(tx1 - 2.5, 1, tz0 + 3.4, 3, 2, 2.4, 0xc8a070, PL); box(tx1 - 2.5, 2.1, tz0 + 3.4, 3.2, 0.2, 2.6, WOOD);
    slab(tx0 + 3.5, tz0 + 5.5, tx1 - 2.5, tz1 - 2, 0.1, 0.18, 0xb8483a, { cell: CELL.CARPET });
    // its roof: a lean-to sloping down to the front
    box((tx0 + tx1) / 2, th + 1.4, (tz0 + tz1) / 2 + 0.2, tx1 - tx0 + 1.4, 0.5, tz1 - tz0 + 1.8, roof, { rx: 0.2, cell: CELL.SHINGLE }); slab(tx0 - 0.4, tz1 + 0.5, tx1, tz1 + 0.9, th - 0.1, th + 0.7, CREAM);
    solid(tx0 - 0.3, 0, tz0, tx1, th, tz1 + 0.4);
    take(tx0 - 1, tz0 - 1, tx1 + 1, tz1 + 6);
}
// a show jump: two wing standards, poles, and the filling under them (kind 0..5)
const JUMPC = [0xd8483a, 0x3a7ad8, 0xffc83a, 0x4aa85a, 0xff8ab0, 0xb48cff];
function showJump(x, z, len, turned, kind) {
    const F = frame({ x, z, w: len, d: 2, h: 3, th: turned ? -Math.PI / 2 : 0 }), c1 = JUMPC[kind % 6], c2 = JUMPC[(kind + 2) % 6], hl = len / 2 - 0.5;
    for (const sd of [-1, 1]) {
        const lx = sd * (hl + 0.1);
        for (let j = 0; j < 5; j++) F.box(lx, 0.45 + j * 0.95, 0, 0.9, 0.95, 0.9, j % 2 ? 0xffffff : c1);
        F.box(lx, 5.1, 0, 1.1, 0.35, 1.1, 0xe0b050);
        for (const dz of [-0.9, 0.9]) F.box(lx, 0.2, dz, 1.4, 0.4, 0.5, shade(c1, 0.8));
    }
    const poles = (lz) => { for (let j = 0; j < 4; j++) F.box(0, 1.0 + j * 0.6, lz, len - 1.4, 0.34, 0.34, 0xffffff); for (let j = 0; j < 4; j++) for (let k = 0; k < 6; k++) F.box(-hl + 0.9 + k * (len - 2.4) / 5 * 0.98, 1.0 + j * 0.6, lz, (len - 2.4) / 11, 0.36, 0.36, k % 2 ? c1 : c2); };
    if (kind === 0) { poles(-0.9); poles(0.9); for (let k = 0; k < 4; k++) F.box(-hl + 1.4 + k * (len - 2.8) / 3, 0.5, 0, (len - 3) / 4, 0.9, 0.3, k % 2 ? c1 : 0xffffff); }
    else if (kind === 1) { for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) F.box(-hl + 1 + (k + (r % 2) * 0.5) * (len - 2) / 5.5, 0.5 + r * 0.55, 0, (len - 2) / 6, 0.55, 0.9, [0xb8663c, 0xa05a38, 0xc87a4a][(k + r) % 3], { cell: CELL.BRICK }); poles(0); }
    else if (kind === 2) { poles(0); for (let k = 0; k < 5; k++) F.box(-hl + 1 + k * (len - 2) / 4, 0.55, 0, (len - 2) / 5, 0.9, 0.3, k % 2 ? c1 : c2, PLK); }
    else if (kind === 3) { poles(0); F.box(0, 0.5, 0, len - 2.2, 1, 1.4, 0xb8845a, PLK); for (let k = 0; k < 7; k++) F.box(-hl + 1.4 + k * (len - 3) / 6, 1.3, 0, 0.8, 0.8, 0.8, PETALS[k % 6], { soft: true }); }
    else { poles(0); }
}
const PLK = { cell: CELL.PLANKS };
// a gate in the paddock fence: two tall posts with gold caps, the leaf swung open into the paddock (in the south fence it points north, in the
// east fence it points west)
function paddockGate(x, z, alongX) {
    const g = TW.PADDOCK.gate / 2, K = kitAt(x, z);
    for (const sd of [-1, 1]) {
        const px = alongX ? x + sd * g : x, pz = alongX ? z : z + sd * g;
        K.box(px, 2.4, pz, 0.9, 4.8, 0.9, CREAM); K.box(px, 4.9, pz, 1.2, 0.3, 1.2, 0xe0b050);
        solidAt(px, pz, 1, 1, 4.8, 0, { noStep: true });
    }
    const hx = alongX ? x + g : x, hz = alongX ? z : z + g;
    for (let j = 0; j < 4; j++) {
        const y = 0.9 + j * 0.85;
        if (alongX) K.box(hx - 0.05, y, hz - 2.6, 0.28, 0.3, 5, CREAM); else K.box(hx - 2.6, y, hz - 0.05, 5, 0.3, 0.28, CREAM);
    }
    if (alongX) { K.box(hx - 0.05, 1.9, hz - 2.6, 0.2, 0.2, 5.8, CREAM, { rx: 0.5 }); solid(hx - 0.3, 0, hz - 5, hx + 0.2, 3.4, hz, { noStep: true }); }
    else { K.box(hx - 2.6, 1.9, hz - 0.05, 5.8, 0.2, 0.2, CREAM, { rz: 0.5 }); solid(hx - 5, 0, hz - 0.3, hx, 3.4, hz + 0.2, { noStep: true }); }
}
function club() {
    const P = TW.PADDOCK, mx = (P.x0 + P.x1) / 2, mz = (P.z0 + P.z1) / 2, g = P.gate / 2, sand = 0xdcc690, FE = { h: 3.2 };
    // the sand: raked in stripes, trodden darker round the jumps
    slab(P.x0 + 0.3, P.z0 + 0.3, P.x1 - 0.3, P.z1 - 0.3, 0, 0.07, sand, { cell: CELL.SAND });
    for (let z = P.z0 + 2; z < P.z1 - 3; z += 4.4) slab(P.x0 + 0.3, z, P.x1 - 0.3, z + 2.2, 0.07, 0.085, shade(sand, 0.96), { cell: CELL.SAND });
    take(P.x0 - 1, P.z0 - 1, P.x1 + 1, P.z1 + 1);
    // the white rail fence all round, a gap in the middle of the east and the south sides for the gates
    fence(P.x0, P.z0, P.x1, P.z0, FE); fence(P.x0, P.z0, P.x0, P.z1, FE);
    fence(P.x0, P.z1, mx - g, P.z1, FE); fence(mx + g, P.z1, P.x1, P.z1, FE); fence(P.x1, P.z0, P.x1, mz - g, FE); fence(P.x1, mz + g, P.x1, P.z1, FE);
    paddockGate(mx, P.z1, true); paddockGate(P.x1, mz, false);
    // the jumps
    TW.JUMPS.forEach(([x, z, len, turned], i) => showJump(x, z, len, turned, i));
    // paths out: from the south gate to the road, from the east gate to the road, gravel yards in front of the stables and round the gates
    flat(mx - 3.2, P.z1, mx + 3.2, -90.2, 0.05, 0.05, GRAVELC, { cell: CELL.GRAVEL }); keepL.push([mx, P.z1, mx, -90, 4.4]);
    flat(P.x1, mz - 3.2, -90.2, mz + 3.2, 0.05, 0.05, GRAVELC, { cell: CELL.GRAVEL }); keepL.push([P.x1, mz, -90, mz, 4.4]);
    flat(-188, -179, -112, -170, 0.05, 0.05, GRAVELC, { cell: CELL.GRAVEL }); take(-190, -180, -110, -169);
    flat(-190.5, -181, -181, -170, 0.05, 0.05, GRAVELC, { cell: CELL.GRAVEL });
    // the club's name on a board by the road, flowers round it, a mounting block and a trough by the yard, bales
    signPost('HAVEN RIDING CLUB', -122, -93.4, 0, 1, 12, 4.2, { col: 0xb8473a, ink: '#fff4e2' });
    flowers(-122, -91.8, 12, 1.8, 71); flowers(-170, -92.4, 10, 2, 72);
    // (the way along the front, z -176, stays clear from end to end)
    box(-160, 0.8, -171.4, 6.4, 1.6, 2, WOOD, { cell: CELL.PLANKS }); box(-160, 1.45, -171.4, 5.8, 0.34, 1.4, WATERC); solidAt(-160, -171.4, 6.4, 2, 1.6, 0, { noStep: true });
    box(-141, 1.1, -171.8, 2.6, 2.2, 2.2, 0x9a9488, { cell: CELL.STONE }); box(-141, 2.3, -171.8, 3, 0.3, 2.6, 0xb0aa9c); solidAt(-141, -171.8, 3, 2.6, 2.4, 0, { noStep: true });
    for (const sx of [-1, 1]) { box(-125 + sx * 3.4, 1.4, -170.4, 0.5, 2.8, 0.5, WOOD); solid(-125 + sx * 3.4 - 0.3, 0, -170.7, -125 + sx * 3.4 + 0.3, 2.8, -170.1); }
    box(-125, 2.6, -170.4, 7.2, 0.4, 0.4, WOOD); solid(-128.6, 0, -170.7, -121.4, 2.8, -170.1, { noStep: true });
    bale(-112, 0, -186, true); bale(-112, 0, -182.6, true); bale(-112, 2.2, -184.3, true); solid(-114.4, 0, -187.5, -109.6, 4.4, -181.4);
    // a few shrubs along the stables' west and the silo's feet
    for (const [x, z] of [[-208, -182], [-208, -196], [-192, -176.6], [-114, -183]]) bush(x, z, 1.1);
}

// ----- the Rescue Center's lot: a fence all round (a gap in the south side for the road, shut by a boom barrier), the car park with its bay lines
// and its island, the drop-off bay for your van, lawns and flower beds, the dog meadow behind -----
// a little car (nose where th points: local +z)
function car(x, z, th, col) {
    const F = frame({ x, z, w: 5, d: 10, h: 5, th });
    F.box(0, 2, 0, 4.6, 1.9, 8.4, col, { soft: true }); F.box(0, 3.75, -0.5, 3.9, 1.5, 4.4, col, { soft: true });
    F.box(0, 3.8, -0.5, 4.04, 1, 4.0, GLASS, { glow: 3, cell: CELL.GLASS }); F.box(0, 4.55, -0.5, 3.8, 0.3, 4.2, shade(col, 0.85));
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) F.round('cyl', 0x2a2c30, sx * 2.3, 1.05, sz * 2.6, 1.05, 0.8, { rz: Math.PI / 2 }); F.box(sx * 1.5, 2.5, 4.25, 1, 0.5, 0.2, 0xfff0b0, { glow: 4 }); F.box(sx * 1.6, 2.5, -4.25, 1, 0.5, 0.2, 0xd8483a); }
    F.box(0, 1.1, 4.2, 4.4, 0.5, 0.3, 0x6a6e74); F.box(0, 1.1, -4.2, 4.4, 0.5, 0.3, 0x6a6e74);
    const c = Math.abs(Math.cos(th)) > 0.7;
    solidAt(x, z, c ? 5 : 8.6, c ? 8.6 : 5, 4.6);
}
// a boom barrier's arm: red and white bars from its pivot (which is the mesh's origin) out along -x; setGate swings it up about z
function makeArm(len, x, y, z) {
    const k = newKit(), n = Math.round(len / 2.4), sg = len / n;
    for (let i = 0; i < n; i++) k.box(-(i + 0.5) * sg - 0.3, 0, 0, sg, 0.62, 0.5, i % 2 ? 0xffffff : RED);
    k.box(0.9, 0, 0, 1.8, 0.9, 0.9, IRON); k.box(1.6, -0.15, 0, 0.4, 1.4, 1.1, 0xe0b050); k.box(-len - 0.2, 0.55, 0, 0.3, 0.5, 0.3, 0xff5a4a, { glow: 4 });
    const m = new T.Mesh(k.geometry(), townMaterial());
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    return m;
}
const armSpecs = [];
// the housing a barrier's arm turns on, and the post its tip rests on (x of the pivot, z, which way the arm points: -1 west)
function armPost(x, z, len, dir) {
    const K = kitAt(x, z);
    K.box(x, 2.1, z, 1.5, 4.2, 1.5, 0xe0a030); K.box(x, 1, z, 1.7, 0.8, 1.7, IRON); K.box(x, 4.35, z, 1.2, 0.3, 1.2, 0xfff4e2);
    K.box(x + dir * len, 1.9, z, 0.7, 3.8, 0.7, IRON); K.box(x + dir * len, 3.9, z, 1, 0.2, 1, 0xe0a030);
    solidAt(x, z, 1.6, 1.6, 4.4);
}
function lot() {
    const L = TW.LOT, C = TW.CENTER, V = TW.VAN_BAY, I = L.island, AS = { cell: CELL.ASPHALT }, CO = { cell: CELL.CONCRETE }, GV = { cell: CELL.GRAVEL }, SS = { cell: CELL.STONE };
    const WH = 0xf2efe6, YL = 0xe8cc62, AP = { x0: -58, x1: 58, z0: -463.4, z1: -434 }, PEL = 0xc8c3b6;
    // ----- the car park: asphalt edged in curbs, the drive in from the road, a sidewalk along the front of the center
    flat(AP.x0, AP.z0, AP.x1, AP.z1, 0.06, 0.06, ASPH, AS); flat(-9, AP.z1, 9, L.z1, 0.06, 0.06, ASPH, AS);
    flat(-62, -468, 62, AP.z0, 0.14, 0.14, WALK, CO); flat(-62, AP.z0 - 0.2, 62, AP.z0 + 0.2, 0.22, 0.22, CURB);
    flat(AP.x0 - 0.4, AP.z0, AP.x0, AP.z1 + 0.4, 0.2, 0.2, CURB); flat(AP.x1, AP.z0, AP.x1 + 0.4, AP.z1 + 0.4, 0.2, 0.2, CURB);
    flat(AP.x0, AP.z1, -9.4, AP.z1 + 0.4, 0.2, 0.2, CURB); flat(9.4, AP.z1, AP.x1, AP.z1 + 0.4, 0.2, 0.2, CURB);
    flat(-9.4, AP.z1, -9, L.z1, 0.2, 0.2, CURB); flat(9, AP.z1, 9.4, L.z1, 0.2, 0.2, CURB);
    // the drive's flared corners
    for (const sx of [-1, 1]) K0tri([sx * 9, 0.062, AP.z1], [sx * 9, 0.062, AP.z1 + 3.4], [sx * 12.6, 0.062, AP.z1], ASPH);
    // bays along the front and the back of the east side: white lines, a white line along the aisle edge
    for (const [za, zb] of [[-463.2, -454.4], [-444, -435.2]]) {
        for (let i = 0; i <= 7; i++) flat(20 + i * 5.2 - 0.15, za, 20 + i * 5.2 + 0.15, zb, 0.075, 0.015, WH);
        flat(20, za < -450 ? zb - 0.15 : za - 0.15, 56.4, za < -450 ? zb + 0.15 : za + 0.15, 0.075, 0.015, WH);
    }
    car(22.6, -458.8, 0, 0xe8785a); car(33, -458.8, 0, 0x3f8fa8); car(48.8, -458.8, 0, 0xf2c14e); car(27.8, -439.6, Math.PI, 0x7ab85a); car(43.4, -439.6, Math.PI, 0xe8e8e8);
    // the zebra crossing in front of the door, the arrow along the drive, a stop line at the gate
    for (let i = 0; i < 6; i++) flat(-4, -461.8 + i * 1.7, 4, -460.6 + i * 1.7, 0.075, 0.015, WH);
    flat(-8.6, L.z1 + 1.2, -0.3, L.z1 + 1.8, 0.075, 0.015, WH);
    // ----- the drop-off bay (your van stops at shared/town.js VAN_BAY): a paler patch with a yellow edge, hatching at the ends, a sign
    const bx0 = V.x - 9, bx1 = V.x + 9, bz0 = V.z - 5.2, bz1 = V.z + 5.2;
    flat(bx0, bz0, bx1, bz1, 0.065, 0.005, 0x6c7076, AS);
    for (const [a, b2, c, d] of [[bx0, bz0, bx1, bz0 + 0.3], [bx0, bz1 - 0.3, bx1, bz1], [bx0, bz0, bx0 + 0.3, bz1], [bx1 - 0.3, bz0, bx1, bz1]]) flat(a, b2, c, d, 0.08, 0.015, YL);
    for (let i = 0; i < 5; i++) { box(bx0 + 3.8 + i, 0.085, V.z, 0.34, 0.012, 9.4, YL, { ry: 0.6 }); box(bx1 - 3.8 - i, 0.085, V.z, 0.34, 0.012, 9.4, YL, { ry: 0.6 }); }
    signPost('VAN DROP-OFF', V.x, -464.8, 0, 1, 10, 4.6, { col: 0x2f6f5f, ink: '#fff3dc' });
    flowers(-44, -466, 6, 1.6, 81); flowers(44, -466, 6, 1.6, 82);
    // ----- the island: a ring of curb, a lawn on it, flowers round a tree, a flagpole with a teal flag
    round('tube', CURB, I.x, 0, I.z, I.r, 0.8, { cell: CELL.CONCRETE }); round('disc', 0x4f9a48, I.x, 0.8, I.z, I.r - 0.2, 1); ring(I.x, I.z, I.r - 0.9, I.r + 0.05, 0.82, [CURB], 24, CELL.CONCRETE);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; flowers(I.x + Math.cos(a) * 3.5, I.z + Math.sin(a) * 3.5, 2.2, 2.2, 90 + i, { y: 0.8, k: 1.1, cols: [PETALS[i % 6], 0xffffff, PETALS[(i + 2) % 6]] }); }
    tree(I.x - 1.2, I.z + 0.8, 0.8, 0.8);
    box(I.x + 2.6, 10, I.z - 2.2, 0.3, 20, 0.3, 0xe8e4da); round('ball', 0xe0b050, I.x + 2.6, 20, I.z - 2.2, 0.3, 0.6);
    box(I.x + 4.9, 17.4, I.z - 2.2, 4.6, 2.6, 0.14, 0x3f8fa8); paw('s', I.x + 4.9, 17.4, I.z - 2.13, 0.55, 0xffffff, 0); paw('n', I.x + 4.9, 17.4, I.z - 2.27, 0.55, 0xffffff, 0);
    solidAt(I.x, I.z, 12, 6.4, 1.6, 0, { noStep: true }); solidAt(I.x, I.z, 6.4, 12, 1.6, 0, { noStep: true });
    // ----- the front: planters on the sidewalk, lamps, lawn trees, the flowers of the south lawn
    lampSpots.push([-30, -464.4, 0], [30, -464.4, 0], [-54, -464.4, 0], [54, -464.4, 0], [-40, -435.6, 0], [40, -435.6, 0], [-11.4, -430, 0], [11.4, -430, 0]);
    for (const [x, z, s] of [[-78, -446, 1.15], [-82, -480, 1.2], [-80, -516, 1.1], [-82, -544, 1.3], [78, -450, 1.1], [82, -484, 1.2], [80, -520, 1.15], [82, -546, 1.25], [-66, -432, 0.9], [66, -432, 0.95], [-76, -500, 0.95], [76, -499, 1]]) tree(x, z, s);
    for (const [x, w] of [[-36, 12], [-22, 8], [22, 8], [36, 12], [50, 8], [-50, 8], [-64, 8], [64, 8]]) { box(x, 0.2, -430.6, w + 0.6, 0.4, 3.2, FOUND, SS); flowers(x, -430.6, w, 2.6, 100 + Math.round(x), { y: 0.4, k: 0.9 }); solid(x - w / 2 - 0.3, 0, -432.2, x + w / 2 + 0.3, 0.4, -429); }
    // flower beds and benches along the sides of the center and out under the trees
    for (const sx of [-1, 1]) {
        for (const z of [-480, -506, -532]) { flowers(sx * 59.5, z, 5, 9, 120 + Math.round(z) + (sx > 0 ? 1 : 0), { k: 0.7 }); }
        benches([[sx * 64, -493, sx > 0 ? Math.PI / 2 : -Math.PI / 2], [sx * 64, -519, sx > 0 ? Math.PI / 2 : -Math.PI / 2], [sx * 74, -470, sx > 0 ? Math.PI / 2 : -Math.PI / 2]]);
        path([[sx * 44, -465.5], [sx * 68, -465.5], [sx * 68, -556]], 4.4, 0.06, GRAVELC, CELL.GRAVEL);
        for (const z of [-500, -526, -545]) lampSpots.push([sx * 65.4, z, 0]);
    }
    // ----- the dog meadow behind the center: a fence across (a gate at the end of each path), long grass and wild flowers, things to run through, a trough
    const mz = -558, M = mz + 541;
    fence(L.x0, mz, -70.6, mz, { h: 3 }); fence(-65.4, mz, 65.4, mz, { h: 3 }); fence(70.6, mz, L.x1, mz, { h: 3 });
    for (const sx of [-1, 1]) for (const e of [-1, 1]) { box(sx * 68 + e * 2.6, 2.1, mz, 0.9, 4.2, 0.9, CREAM); box(sx * 68 + e * 2.6, 4.3, mz, 1.2, 0.3, 1.2, 0xe0b050); }
    signPost('DOG MEADOW', -20, mz + 3, 0, 1, 9, 3.6, { col: 0x2f6f5f, ink: '#fff3dc' });
    for (let i = 0; i < 16; i++) { const x = -78 + (i % 8) * 22 + (i > 7 ? 11 : 0), z = -552 + M - Math.floor(i / 8) * 22 - ((i * 7) % 5) * 3; flowers(x, z, 7, 6, 140 + i, { bare: true, k: 0.35, cols: i % 3 ? PETALS : [0xffffff, 0xffd24a] }); }
    hoop(-44, -556 + M, true, 0x3a7ad8); hoop(-14, -574 + M, false, 0xe0703a); jump(12, -556 + M, true, RED); tunnel(42, -565 + M, false, 10, 0xffc83a); jump(-62, -576 + M, false, 0x3aa85a); hoop(60, -582 + M, true, 0xb48cff);
    for (let i = 0; i < 8; i++) { box(-30 + i * 2.3, 1.7, -584 + M, 0.32, 3.4, 0.32, i % 2 ? 0xffffff : 0xe0703a); solidAt(-30 + i * 2.3, -584 + M, 0.4, 0.4, 3.4); }
    box(26, 0.7, -580 + M, 1.6, 1.4, 2.2, 0x8a8478, { cell: CELL.STONE }); box(26, 1.7, -580 + M, 11, 0.4, 2.4, WOOD, { rz: 0.12, cell: CELL.PLANKS }); solidAt(26, -580 + M, 11, 2.4, 2.4, 0, { noStep: true });
    box(-62, 0.8, -548 + M, 4.4, 1.6, 2, WOOD, { cell: CELL.PLANKS }); box(-62, 1.45, -548 + M, 3.8, 0.34, 1.4, WATERC); solidAt(-62, -548 + M, 4.4, 2, 1.6, 0, { noStep: true });
    benches([[-68, -566 + M, Math.PI / 2], [70, -566 + M, -Math.PI / 2]]);
    for (const [x, z, s] of [[-80, -570 + M, 1.35], [80, -574 + M, 1.3], [0, -588 + M, 1.2], [-40, -586 + M, 1.0], [40, -584 + M, 1.05]]) tree(x, z, s);
    round('ball', 0xe8785a, -48, 0, -565 + M, 0.9, 1.8, { kit: detAt(-48, -565 + M) }); round('ball', 0x3a7ad8, 8, 0, -570 + M, 0.9, 1.8, { kit: detAt(8, -570 + M) });
    // ----- the fence all round (the south side stops either side of the gap), tall stone posts at the gap with lanterns, the boom barrier
    const fe = { h: 3.6 };
    fence(L.x0, L.z0, L.x1, L.z0, fe); fence(L.x0, L.z0, L.x0, L.z1, fe); fence(L.x1, L.z0, L.x1, L.z1, fe);
    fence(L.x0, L.z1, L.gate[0] - 1.4, L.z1, fe); fence(L.gate[1] + 1.4, L.z1, L.x1, L.z1, fe);
    for (const sx of [-1, 1]) {
        const px = sx * (L.gate[1] + 1.2), K = kitAt(px, L.z1);
        K.box(px, 3.2, L.z1, 2.2, 6.4, 2.2, 0xb8b2a6, SS); K.box(px, 6.6, L.z1, 2.8, 0.5, 2.8, TEALC, SS); K.box(px, 7.6, L.z1, 1, 1.5, 1, 0xffe6a0, { glow: 4 }); K.box(px, 0.5, L.z1, 2.8, 1, 2.8, FOUND, SS);
    }
    solidAt(L.gate[0] - 1.2, L.z1, 2.2, 2.2, 6.4); solidAt(L.gate[1] + 1.2, L.z1, 2.2, 2.2, 6.4);
    const pvx = L.gate[1] - 0.9, pz = L.z1 - 0.6, gl = pvx - (L.gate[0] + 0.4);
    armPost(pvx, pz, gl, -1);
    armSpecs.push(['lot', pvx, 4.45, pz, gl - 0.6]);
    // the center's name on a stone sign outside the gap, facing the road
    signPost('SUNNY HILLS RESCUE CENTER', -22, L.z1 + 3.6, 0, 1, 15, 5.6, { col: 0x2f6f5f, ink: '#fff3dc', both: true });
    signPost('SLOW: PUPPIES AT PLAY', 21, L.z1 + 3.6, 0, 1, 11, 4.4, { col: 0xf2c14e, ink: '#4a3a10', both: true });
}
// a flat triangle on the ground (the drive's flared corners)
function K0tri(a, b, c, col) { const K = kitAt((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3); K.faceTo(a, b, c, c, [0, 1, 0], col, { cell: CELL.ASPHALT }); }
const TEALC = 0x3f7a6a;
// ----- the town's north gate: a gateway across the road in the hedge (a name on its beam, a lantern on each pillar), a little gatehouse beside it,
// the boom barrier (only the vans go through), the hedge's ends round off -----
function townGate() {
    const G = TW.TOWN_GATE, zc = G.z - 2, x0 = G.x0, x1 = G.x1, xm = (x0 + x1) / 2, K = kitAt(xm, zc), SS = { cell: CELL.STONE };
    for (const sd of [-1, 1]) {
        const px = sd < 0 ? x0 - 1.4 : x1 + 1.4;
        K.box(px, 8, zc, 2.4, 16, 2.4, 0xb8b2a6, SS); K.box(px, 0.6, zc, 3, 1.2, 3, FOUND, SS); K.box(px, 16.2, zc, 3, 0.5, 3, TEALC); K.box(px, 17.4, zc, 1.1, 1.6, 1.1, 0xffe6a0, { glow: 4 }); lantern(K, px + (sd < 0 ? 2.2 : -2.2), 12.6, zc);
        solidAt(px, zc, 2.6, 2.6, 16.4);
    }
    K.box(xm, 14.4, zc, x1 - x0 + 6.4, 2.6, 1.6, CREAM); K.box(xm, 15.9, zc, x1 - x0 + 6.8, 0.5, 2, TEALC);
    K.box(xm, 13, zc, x1 - x0 + 4, 0.4, 1.3, 0x2f6f5f);
    label('WELCOME TO PAW HAVEN', 17, xm, 14.4, zc - 0.82, 0, -1, '#2f7f98'); label('COME BACK SOON!', 14, xm, 14.4, zc + 0.82, 0, 1, '#2f7f98');
    for (let i = 0; i < 5; i++) { paw('n', xm - 11 + i * 5.5, 12.1, zc - 0.82, 0.32, 0xe8785a, 0); paw('s', xm - 11 + i * 5.5, 12.1, zc + 0.82, 0.32, 0xe8785a, 0); }
    // the gatehouse
    const gb = { x: x1 + 5.4, z: G.z + 4.6, w: 7, d: 7, h: 8.6, face: 'w' }, F = frame(gb), { lw, ld, h } = F;
    F.box(0, h / 2, 0, lw, h, ld, 0xf4ead8, { cell: CELL.STUCCO }); F.box(0, 0.5, 0, lw + 0.5, 1, ld + 0.5, FOUND, { cell: CELL.STONE });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * (lw / 2 - 0.25), h / 2, sz * (ld / 2 - 0.25), 0.7, h, 0.7, TRIM);
    gableRoof(F, lw, ld, h, TEALC, 0xf4ead8, 1.2, CELL.STUCCO, 3);
    doorAt(F, 0, 3, 6.4, 0x3f8fa8, { glass: 1, noStep: 1 });
    win(F, 2, 0, 4.9, 3.4, 3.2); win(F, 3, 0, 4.9, 3.4, 3.2); win(F, 1, 0, 4.9, 3.4, 3.2, { plain: 1 });
    solid(gb.x - 3.5, 0, gb.z - 3.5, gb.x + 3.5, h, gb.z + 3.5);
    F.box(0, h - 1.4, -ld / 2 - 0.2, 5.4, 1.2, 0.2, 0x2f6f5f); label('GATE', 4.6, ...F.pt(0, h - 1.4, -ld / 2 - 0.35), F.out.x, F.out.z, '#fff3dc');
    flowers(gb.x, gb.z + 5.6, 6, 1.6, 201);
    // the barrier: its arm (swung by setGate) pivots on a housing by the gatehouse and rests on a post at the far side of the road
    const px = x1 - 0.9, pz = G.z + 0.6, gl = px - (x0 + 0.4);
    armPost(px, pz, gl, -1);
    armSpecs.push(['town', px, 4.45, pz, gl - 0.6]);
}

// ----- the country road, from the town's north gate to the lot's gap (shared/town.js COUNTRY): two lanes with a dashed line down the middle,
// gravel verges, a few signposts; and the countryside either side of it (fields in bands, hay bales, rail fences, a farm, a windmill,
// sheep, a brook running under a stone bridge, woods). The ground under all of it is pressed flat (engine.js setGroundFlat) -----
const CR = TW.buildRoute(TW.COUNTRY);
// the point s along the road, off to its right (negative: its left); out: { x, z, tx, tz (the way it runs), ry }
function crAt(s, off, o) {
    const S = CR.s, P = CR.pts;
    let lo = 0, hi = CR.n - 1;
    s = Math.max(0, Math.min(CR.len, s));
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const f = S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0, a = P[Math.max(0, lo - 1)], b = P[Math.min(CR.n - 1, hi + 1)], q = P[lo], r = P[hi];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l;
    o = o || {};
    o.x = q[0] + (r[0] - q[0]) * f - tz * off; o.z = q[1] + (r[1] - q[1]) * f + tx * off; o.tx = tx; o.tz = tz; o.ry = Math.atan2(tx, tz);
    return o;
}
// how far (x, z) is from the country road's line
function roadD(x, z) {
    let d = 1e9;
    for (let i = 1; i < TW.COUNTRY.length; i++) { const a = TW.COUNTRY[i - 1], b = TW.COUNTRY[i]; d = Math.min(d, segD(x, z, [a[0], a[1], b[0], b[1]])); }
    return d;
}
// is it in the corridor (the road's, or the lot's and a margin round it): no far tree grows there
const inCorridor = (x, z, m) => roadD(x, z) < m || (x > TW.LOT.x0 - m && x < TW.LOT.x1 + m && z > TW.LOT.z0 - m && z < TW.LOT.z1 + m);
const hw = (s) => 7 + 2 * (1 - smooth01(s / 14)) + 2 * smooth01((s - (CR.len - 18)) / 16);
const smooth01 = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const streamQ = [];
const cLists = { fences: [], bales: [], rbales: [], sheep: [] };
// a ribbon along the road from s0 to s1 between offsets f0(s) and f1(s) (to the right: positive), flat at y
function lane(s0, s1, f0, f1, y, col, cell, step) {
    const g0 = typeof f0 === 'function' ? f0 : () => f0, g1 = typeof f1 === 'function' ? f1 : () => f1, n = Math.max(1, Math.ceil((s1 - s0) / (step || 4.5))), up = [0, 1, 0];
    let a = crAt(s0, g0(s0), { }), b = crAt(s0, g1(s0), { }), u = { }, v = { };
    for (let i = 1; i <= n; i++) {
        const s = s0 + (s1 - s0) * i / n;
        crAt(s, g0(s), u); crAt(s, g1(s), v);
        kitAt((a.x + v.x) / 2, (a.z + v.z) / 2).faceTo([a.x, y, a.z], [b.x, y, b.z], [v.x, y, v.z], [u.x, y, u.z], up, col, cell ? { cell } : undefined);
        a = { x: u.x, z: u.z }; b = { x: v.x, z: v.z };
    }
}
// a sign board on two posts at (s, off) facing the traffic (toward: +1 for the vehicles going north (out), -1 for those coming home)
function roadSign(s, off, text, w, col, ink, toward) {
    off = Math.sign(off) * Math.max(Math.abs(off), 8.9 + w / 2);
    const p = crAt(s, off), F = frame({ x: p.x, z: p.z, w: 1, d: 1, h: 6, th: p.ry + (toward < 0 ? Math.PI : 0) });
    for (const sd of [-1, 1]) F.box(sd * (w / 2 + 0.2), 2.6, 0, 0.5, 5.2, 0.5, DWOOD);
    sign(F, text, 0, 5.4, 0.28, w, col || 0x3a6a4a, ink);
    // (and on the back, for those going the other way)
    const q = F.pt(0, 5.4, 0.22);
    label(text, w, q[0], q[1], q[2], -F.out.x, -F.out.z, ink);
}
function country() {
    const L = CR.len, W = (s) => hw(s), sb = Math.round(L * 0.8);
    // ----- the road: gravel verges, the asphalt, the white edges, the dashed line down the middle (it widens to the gate's and the lot's width at the ends)
    lane(0, L, (s) => W(s), (s) => W(s) + 1.6, 0.045, 0xb9ab82, CELL.GRAVEL); lane(0, L, (s) => -W(s) - 1.6, (s) => -W(s), 0.045, 0xb9ab82, CELL.GRAVEL);
    lane(0, L, (s) => -W(s), (s) => W(s), 0.07, ASPH, CELL.ASPHALT);
    lane(3, L - 3, (s) => W(s) - 0.9, (s) => W(s) - 0.62, 0.095, 0xeeeeea, 0, 6); lane(3, L - 3, (s) => -W(s) + 0.62, (s) => -W(s) + 0.9, 0.095, 0xeeeeea, 0, 6);
    for (let s = 8; s < L - 8; s += 10) lane(s, s + 4, -0.15, 0.15, 0.095, 0xf2e6a8, 0, 2);
    // little white posts along the verges
    for (let s = 14; s < L - 6; s += 24) for (const sd of [-1, 1]) { const p = crAt(s, sd * (W(s) + 2.6)); dbox(p.x, 1.6, p.z, 0.4, 3.2, 0.4, 0xf6f1e6); dbox(p.x, 2.7, p.z, 0.44, 0.7, 0.44, RED); }
    // ----- signposts
    roadSign(28, W(28) + 5, 'SUNNY HILLS RESCUE CENTER', 15, 0x2f6f5f, '#fff3dc', 1);
    roadSign(62, -W(62) - 5, 'WINDY ACRES FARM FRESH EGGS', 14, 0x8a5a2a, '#fff0d0', 1);
    roadSign(96, W(96) + 5, 'PAW HAVEN', 9, 0x3a6a8a, '#ffffff', -1);
    roadSign(126, -W(126) - 5, 'WAG BROOK 2 STEPS', 12, 0x2f6f5f, '#fff3dc', 1);
    roadSign(L - 34, -W(L - 34) - 5, 'SLOW: PUPPIES AT PLAY', 12, 0xf2c14e, '#4a3a10', 1);
    roadSign(L - 48, W(L - 48) + 5, 'PAW HAVEN', 9, 0x3a6a8a, '#ffffff', -1);
    // ----- the brook: it crosses the road at sb, square across it, in a trench cut through the ground; the road runs over it on a stone bridge
    const P = crAt(sb, 0), TX = P.tx, TZ = P.tz, NX = -TZ, NZ = TX, SW = 3.6, T0 = -50, T1 = 50, BD = 1.5;
    setGroundStream(P.x, P.z, NX, NZ, T0, T1, SW);
    const sp = (t, a) => [P.x + NX * t + TX * a, P.z + NZ * t + TZ * a];
    for (let t = T0; t < T1; t += 4) {
        const t1 = Math.min(T1, t + 4);
        for (const sd of [-1, 1]) {
            const a = sp(t, sd * SW), b = sp(t1, sd * SW);
            kitAt(a[0], a[1]).faceTo([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -BD, b[1]], [a[0], -BD, a[1]], [-TX * sd, 0, -TZ * sd], 0x7a5a3a, { cell: CELL.DIRT });
            // (a rock or a reed on the bank here and there)
            const k = Math.round(t / 4);
            if (Math.abs(t + 1.75) < 12) { /* (the bridge's deck and its approaches: nothing on the road) */ }
            else if (k % 3 === 0) { const q = sp(t + 1.5, sd * (SW + 0.8)); box(q[0], 0.35, q[1], 1.8 + (k & 3) * 0.3, 0.9, 1.4, ROCKC, { soft: true, cell: CELL.ROCK, ry: k }); }
            else if (k % 3 === 1) { const q = sp(t + 2, sd * (SW + 0.5)); for (let i = 0; i < 4; i++) dbox(q[0] + i * 0.35, 1, q[1] + (i % 2) * 0.3, 0.14, 2 + i * 0.25, 0.14, 0x7aa850, { rx: (i - 1.5) * 0.12 }); }
        }
        const a = sp(t, -SW), b = sp(t1, -SW), c = sp(t1, SW), d = sp(t, SW);
        streamQ.push([a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], -BD + 0.28, 0x6fb2c4]);
    }
    // (the ends: a wall of the bank, a dark pipe in it where the water comes and goes)
    for (const e of [-1, 1]) {
        const t = e < 0 ? T0 : T1, a = sp(t, -SW), b = sp(t, SW);
        kitAt(a[0], a[1]).faceTo([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], -BD, b[1]], [a[0], -BD, a[1]], [-NX * e, 0, -NZ * e], 0x7a5a3a, { cell: CELL.DIRT });
        const q = sp(t - e * 0.2, 0);
        round('cyl', 0x2c2a28, q[0], -BD + 0.2, q[1], 1.5, 0.3, { rx: Math.PI / 2, ry: Math.atan2(NX, NZ), kit: kitAt(q[0], q[1]) });
    }
    // the bridge: two stone walls (arched openings for the brook) either side of the road, a parapet cap, the road itself over the top, a dark underside
    const BF = frame({ x: P.x, z: P.z, w: 1, d: 1, h: 4, th: P.ry }), WL = 8.2, ZH = 5.6;
    for (const sd of [-1, 1]) {
        const lx = sd * WL;
        for (const e of [-1, 1]) BF.box(lx, 0.35, e * (SW + ZH) / 2, 1.5, BD + 1.9 + 0.3, ZH - SW, 0xb8b2a6, { cell: CELL.STONE });
        BF.box(lx, 0.72, 0, 1.5, 2.1, SW * 2 + 0.2, 0xb8b2a6, { cell: CELL.STONE });
        BF.box(lx, 1.96, 0, 1.9, 0.3, ZH * 2 + 0.4, 0xd4cec0, { cell: CELL.STONE });
        for (const e of [-1, 1]) BF.box(lx, 1.2, e * (SW - 0.25), 1.5, 0.5, 0.5, 0x8a867c, { soft: true });
        const w = BF.pt(sd * (WL + 0.8), 0.9, 0);
        label('WAG BROOK BRIDGE', 7.5, w[0], w[1], w[2], sd * Math.cos(P.ry), -sd * Math.sin(P.ry), '#fff3dc');
    }
    { const c = BF.pt(0, -0.06, 0), a = BF.pt(WL + 0.8, -0.06, SW + 0.2), b = BF.pt(WL + 0.8, -0.06, -SW - 0.2), d = BF.pt(-WL - 0.8, -0.06, -SW - 0.2), e = BF.pt(-WL - 0.8, -0.06, SW + 0.2); kitAt(c[0], c[2]).faceTo(a, b, d, e, [0, -1, 0], 0x6a665e, { cell: CELL.STONE }); }
    // (the road runs over it as it is; the fields and fences stop short)
    // ----- fields in bands along the road: [side, from s, to s, from offset, to offset, colour, other colour, atlas cell]
    const skipB = (s0, s1) => (s1 < sb - 20 || s0 > sb + 20 ? [[s0, s1]] : [[s0, Math.min(s1, sb - 20)], [Math.max(s0, sb + 20), s1]].filter(([a, b]) => b - a > 6));
    const field = (sd, s0, s1, o0, o1, c1, c2, cell) => {
        for (const [a, b] of skipB(s0, s1)) {
            const bands = Math.max(2, Math.round((o1 - o0) / 3.4));
            for (let k = 0; k < bands; k++) lane(a, b, sd * (o0 + (o1 - o0) * k / bands), sd * (o0 + (o1 - o0) * (k + 1) / bands), 0.035, k % 2 ? c2 : c1, cell, 6);
        }
    };
    field(1, 46, 112, 17, 46, 0xd8c060, 0xcdb250, CELL.STRAW); field(1, 112, 156, 17, 42, 0x6aa84a, 0x5c9a40, CELL.LEAF); field(1, 156, L - 60, 17, 42, 0x7a5a3a, 0x6c4e32, CELL.DIRT);
    field(-1, 60, 104, 17, 46, 0x7a5a3a, 0x6c4e32, CELL.DIRT); field(-1, 104, 150, 17, 44, 0xd8c060, 0xcdb250, CELL.STRAW); field(-1, 150, L - 62, 17, 40, 0x6aa84a, 0x5c9a40, CELL.LEAF);
    // ----- rail fences along the verges and round the fields (one section of post and two rails, instanced)
    for (const k in cLists) cLists[k].length = 0;
    const fences = cLists.fences, bales = cLists.bales, rbales = cLists.rbales, sheep = cLists.sheep;
    const fenceLine = (sd, s0, s1, off) => { for (const [a, b] of skipB(s0, s1)) for (let s = a; s < b - 2; s += 4) { const p = crAt(s + 2, sd * off); fences.push([p.x, p.z, p.ry + Math.PI / 2]); } };
    fenceLine(1, 4, L - 14, W(60) + 4.4); fenceLine(-1, 4, L - 14, W(60) + 4.4);
    fenceLine(1, 112, L - 60, 44.6); fenceLine(-1, 150, L - 62, 41.6); fenceLine(1, 46, 112, 47.6); fenceLine(-1, 60, 150, 47.6);
    // bales on the stubble, a flock on the west meadow
    for (let i = 0; i < 9; i++) { const p = crAt(52 + i * 6.5, 24 + (i % 3) * 7); bales.push([p.x, p.z, p.ry + i]); }
    for (let i = 0; i < 7; i++) { const p = crAt(110 + i * 5.8, -(21 + (i % 2) * 9)); rbales.push([p.x, p.z, i]); }
    for (let i = 0; i < 14; i++) { const p = crAt(156 + (i % 5) * 7 + (i * 3) % 4, -(20 + Math.floor(i / 5) * 6 + (i * 5) % 4)); sheep.push([p.x, p.z, i * 1.7]); }
    // ----- the farm to the east near the gate: house, barn, silo, a yard with a tractor, haystacks; the windmill to the west
    const fh = crAt(86, 40), fb = crAt(52, 46);
    const farmFace = 'w';
    house({ x: fh.x + 12, z: fh.z - 4, w: 28, d: 20, h: 12, face: farmFace, wall: 0xf1e3c8, roof: 0x9a4a3a, id: 'farmhouse' });
    barn({ x: fb.x + 12, z: fb.z + 4, w: 34, d: 30, h: 20, face: farmFace, wall: 0xa8483a, roof: 0x6a5a52, name: 'Windy Acres' });
    silo({ x: fb.x + 38, z: fb.z - 6, w: 11, h: 30, wall: 0xd8d2c4 });
    flat(fb.x - 8, fb.z - 16, fb.x + 4, fb.z + 22, 0.04, 0.04, 0xb4905e, { cell: CELL.DIRT });
    for (const [dx, dz] of [[-2, 6], [0, 9], [-3, 12]]) bale(fb.x + dx - 6, 0, fb.z + dz, true);
    tractor(fb.x - 3, fb.z - 8, 0.4);
    for (let i = 0; i < 3; i++) { const p = crAt(78 + i * 3, 31 + i * 2); round('cone', STRAWC, p.x, 0, p.z, 3.2, 5.6, { cell: CELL.STRAW }); }
    windmill(crAt(86, -40));
    // ----- the woods: round the brook, behind the fields, along the lot's approach, a hedgerow of trees between the fields
    const r = rng(404), wood = (sd, s0, s1, o0, o1, n) => { for (let i = 0; i < n; i++) { const s = s0 + r() * (s1 - s0), p = crAt(s, sd * (o0 + r() * (o1 - o0))); if (Math.abs(s - sb) < 14 && Math.abs(p.x - P.x) < 60) continue; treeList.push([p.x, p.z, 0.95 + r() * 0.7, undefined, 2]); } };
    wood(1, 2, 44, 20, 60, 12); wood(-1, 2, 56, 14, 56, 14); wood(1, 118, 230, 52, 90, 16); wood(-1, 106, 150, 50, 90, 14); wood(1, 160, L - 10, 46, 84, 22); wood(-1, 160, L - 8, 44, 84, 22);
    wood(1, sb + 20, L - 16, 16, 28, 8); wood(-1, sb + 22, L - 30, 16, 30, 10);
    // a row of trees along the east verge before the fields start, and clumps by the farm
    for (let s = 6; s < 44; s += 9) { const p = crAt(s + r() * 3, W(s) + 12 + r() * 3); treeList.push([p.x, p.z, 0.9 + r() * 0.3, undefined, 2]); }
    // wild flowers along the verges
    for (let s = 10; s < L - 10; s += 7) for (const sd of [-1, 1]) { if (Math.abs(s - sb) < 10) continue; const p = crAt(s + r() * 4, sd * (W(s) + 3.2 + r() * 2)); flowers(p.x, p.z, 3 + r() * 2, 2.4, 600 + Math.round(s) + sd, { bare: true, k: 0.4, cols: [0xffffff, 0xffd24a, 0xff7aa8, 0xb48cff] }); }
}
// a tractor: red body, a cab, big back wheels (it stands in the farm's yard)
function tractor(x, z, ry) {
    const F = frame({ x, z, w: 5, d: 9, h: 5, th: ry });
    F.box(0, 3, 1.2, 3.2, 2.6, 4.6, 0xc8382a, { soft: true }); F.box(0, 3.4, 3.8, 2.6, 1.6, 2.2, 0xc8382a); F.box(0, 5.6, -1.4, 3, 3.2, 3, 0x2f6f5f, { soft: true }); F.box(0, 5.8, -1.4, 3.1, 1.8, 3.1, GLASS, { glow: 3, cell: CELL.GLASS });
    F.box(0, 7.3, -1.4, 3.6, 0.3, 3.6, 0xe8e4da); F.box(0, 6.2, 3.8, 0.3, 2.4, 0.3, IRON);
    for (const sx of [-1, 1]) { F.round('cyl', 0x2a2c30, sx * 2.1, 2.2, -1.8, 2.2, 1.2, { rz: Math.PI / 2 }); F.round('cyl', 0x2a2c30, sx * 2, 1.2, 3.8, 1.2, 0.9, { rz: Math.PI / 2 }); F.round('cyl', 0xe8c040, sx * 2.1, 2.2, -1.8, 1, 1.3, { rz: Math.PI / 2 }); }
    solidAt(x, z, 6, 9, 7);
}
// a windmill: a tapering white tower on a stone foot, a gallery, a brown cap, four sails on the front (it faces the way of p)
function windmill(p) {
    // (its front looks across the road: the way of the road's right-hand normal)
    const x = p.x, z = p.z, F = frame({ x, z, w: 1, d: 1, h: 20, th: Math.atan2(p.tz, -p.tx) }), K = kitAt(x, z);
    put(K, tint(new T.CylinderGeometry(3, 4.6, 16, 14, 1, true).toNonIndexed(), 0xf4ead8), x, 9.6, z, 1, 1, 1, { cell: CELL.STUCCO });
    round('cyl', 0x9a9488, x, 0, z, 5.4, 2, { cell: CELL.STONE }); round('tube', 0x8a6644, x, 9, z, 4.2, 0.4);
    round('dome', 0x8a5a38, x, 17.4, z, 3.6, 3.6, { cell: CELL.SHINGLE }); round('cyl', 0x6a4a30, x, 16.6, z, 3.4, 0.9);
    F.box(0, 2.8, -4.6, 2.6, 5.4, 0.4, 0x6a4a30); F.box(0, 11, -3.7, 1.4, 2, 0.3, 0xcfeaf8); F.box(0, 11, -3.55, 1.8, 2.4, 0.2, FRAME);
    const hub = [0, 17.4, -4.4];
    F.box(hub[0], hub[1], hub[2] + 0.6, 1.4, 1.4, 1.6, 0x4a3a2a);
    for (let i = 0; i < 4; i++) {
        const a = 0.5 + i * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
        F.box(hub[0] + c * 8.8, hub[1] + s * 8.8, hub[2], 0.6, 17.6, 0.5, 0x6a4a30, { rz: a - Math.PI / 2 });
        F.box(hub[0] + c * 12.5 - s * 1.7, hub[1] + s * 12.5 + c * 1.7, hub[2] - 0.2, 3, 10, 0.2, 0xf4ead8, { rz: a - Math.PI / 2 });
    }
    solidAt(x, z, 10, 10, 18);
}
// the instanced countryside: rail-fence sections, bales, sheep (each one mesh)
// an instanced mesh that draws nothing (no draw, no shadow draw) while its bounding sphere is more than far studs from the camera
function farGate(m, far) {
    const full = m.count, c = m.boundingSphere.center, r = m.boundingSphere.radius;
    const gate = () => { const p = camera.position; m.count = Math.hypot(p.x - c.x, p.z - c.z) - r > far ? 0 : full; };
    m.onBeforeRender = gate; m.onBeforeShadow = gate;
}
function countryMeshes(group) {
    const lists = cLists;
    // (one mesh per kind: each is culled by the frustum and gated by distance, so nothing of the countryside is drawn from the far side of town)
    const mk = (k, list, y) => {
        if (!list.length) return;
        const im = new T.InstancedMesh(k.geometry(), townMaterial(), list.length);
        list.forEach((q, i) => { tm.compose(tp.set(q[0], y ?? TW.groundY(q[0], q[1]), q[1]), tq.setFromAxisAngle(V3_UP, q[2]), ts.set(1, 1, 1)); im.setMatrixAt(i, tm); });
        im.castShadow = !LOW; im.receiveShadow = true; im.computeBoundingSphere(); farGate(im, 300); group.add(im);
    };
    const f = new Kit({ glow: true });
    f.box(-2, 1.4, 0, 0.45, 2.8, 0.45, 0xf6f1e6); f.box(0, 1.1, 0, 4.1, 0.24, 0.2, 0xf6f1e6); f.box(0, 2.1, 0, 4.1, 0.24, 0.2, 0xf6f1e6);
    mk(f, lists.fences);
    const b = new Kit({ glow: true });
    b.box(0, 1.1, 0, 4.2, 2.2, 2.6, STRAWC); for (const o of [-1.2, 1.2]) b.box(o, 1.1, 0, 0.14, 2.26, 2.66, 0xb09040);
    mk(b, lists.bales);
    const rb = new Kit({ glow: true });
    rb.addGeo(tint(new T.CylinderGeometry(1.7, 1.7, 2.6, 12).rotateZ(Math.PI / 2).toNonIndexed(), 0xe4c66c), tm.makeTranslation(0, 1.7, 0));
    mk(rb, lists.rbales);
    const sh = new Kit({ glow: true });
    sh.box(0, 2.2, 0, 2.5, 1.9, 3.3, 0xf4f0e6, { soft: true }); sh.box(0, 2.5, 2.1, 1.1, 1.2, 1.3, 0x3a3430, { soft: true }); sh.box(0.5, 3.2, 1.8, 0.3, 0.4, 0.5, 0x3a3430); sh.box(-0.5, 3.2, 1.8, 0.3, 0.4, 0.5, 0x3a3430);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) sh.box(sx * 0.75, 0.6, sz * 1.2, 0.4, 1.2, 0.4, 0x3a3430);
    mk(sh, lists.sheep);
}


// ----- your cottage (walk in: 62 x 42 inside, the walls 20 high; the wash corner at the front of the west half, the living corner and the
// kitchen corner behind it, the pet room in the east half). Inside, under its roof: full walls, a ceiling, windows and lamps up high,
// and a third-person camera in the room with you (main.js updateCamera) -----
function home(b) {
    const H = TW.HOME, P = TW.PET_ROOM, S = TW.SPOTS, wall = b.wall, h = H.h, dh = H.dh, K = kitAt(b.x, b.z), FO = frame({ ...b, w: b.w + 2, d: b.d + 2 }), { lw, ld } = FO;
    const wb = (x0, z0, x1, z1, y0, y1, c, o) => K.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c, o);
    const SID = { cell: CELL.SIDING }, PL = { cell: CELL.PLANKS }, PA = { cell: CELL.STUCCO }, RUG = { cell: CELL.CARPET }, d0 = H.door[0], d1 = H.door[1], dm = (d0 + d1) / 2;
    const xi0 = H.x0 + 0.7, xi1 = H.x1 - 0.7, zi0 = H.z0 + 0.7, zi1 = H.z1 - 0.7, door = 0x3f8fa8, cream = 0xfbf1dc, mint = 0xdcefe4, peach = 0xffe6cc, ph = dh + 0.6;
    // the walls (a doorway at the front), a stone footing, white corner boards
    wb(H.x0 + 0.6, H.z0 - 1, d0, H.z0 + 0.6, 0, h, wall, SID); wb(d1, H.z0 - 1, H.x1 - 0.6, H.z0 + 0.6, 0, h, wall, SID); wb(d0, H.z0 - 1, d1, H.z0 + 0.6, dh, h, wall, SID);
    wb(H.x0 - 1, H.z0 - 1, H.x0 + 0.6, H.z1 + 1, 0, h, wall, SID); wb(H.x1 - 0.6, H.z0 - 1, H.x1 + 1, H.z1 + 1, 0, h, wall, SID); wb(H.x0 + 0.6, H.z1 - 0.6, H.x1 - 0.6, H.z1 + 1, 0, h, wall, SID);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) FO.box(sx * (lw / 2 - 0.25), h / 2, sz * (ld / 2 - 0.25), 0.9, h, 0.9, TRIM);
    wb(H.x0 - 1.2, H.z0 - 1.2, d0 - 0.4, H.z0 - 1, 0, 1, FOUND, { cell: CELL.STONE }); wb(d1 + 0.4, H.z0 - 1.2, H.x1 + 1.2, H.z0 - 1, 0, 1, FOUND, { cell: CELL.STONE });
    wb(H.x0 - 1.2, H.z1 + 1, H.x1 + 1.2, H.z1 + 1.2, 0, 1, FOUND, { cell: CELL.STONE });
    for (const sx of [-1, 1]) FO.box(sx * (lw / 2 + 0.1), 0.5, 0, 0.2, 1, ld, FOUND, { cell: CELL.STONE });
    // the windows: outside (shutters at the front)
    for (const u of [-26, -15, 15, 26]) { win(FO, 0, u, 11, 5.4, 7, { shut: door }); FO.box(u, 6.6, -ld / 2 - 0.75, 6.4, 0.8, 0.9, 0xfdf6ea, PL); }
    for (const u of [-24, -12, 12, 24]) win(FO, 1, u, 11, 5.4, 7, { plain: 1 });
    for (const u of [-9, 11]) { win(FO, 2, u, 11, 5.4, 7); win(FO, 3, u, 11, 5.4, 7); }
    for (const u of [-26, -15, 15, 26]) for (let k = -2; k <= 2; k++) dbox(b.x + u + k * 1.1, 7.7, H.z0 - 1.75, 0.6, 0.5, 0.6, PETALS[(k + u + 30) % PETALS.length]);
    // the doorway: its casing, a step and a little porch outside
    wb(d0 - 0.4, H.z0 - 1.2, d0 + 0.1, H.z0 + 0.8, 0, dh + 0.1, TRIM); wb(d1 - 0.1, H.z0 - 1.2, d1 + 0.4, H.z0 + 0.8, 0, dh + 0.1, TRIM); wb(d0 - 0.4, H.z0 - 1.2, d1 + 0.4, H.z0 + 0.8, dh - 0.1, dh + 0.5, TRIM);
    wb(d0 - 1, H.z0 - 4, d1 + 1, H.z0 - 1, 0, 0.45, CONC, { cell: CELL.CONCRETE }); solid(d0 - 1, 0, H.z0 - 4, d1 + 1, 0.45, H.z0 - 1);
    for (const px of [d0 - 0.7, d1 + 0.7]) { wb(px - 0.25, H.z0 - 3.85, px + 0.25, H.z0 - 3.35, 0.45, ph, TRIM); solid(px - 0.3, 0, H.z0 - 3.9, px + 0.3, ph, H.z0 - 3.3); }
    wb(d0 - 1.4, H.z0 - 4.3, d1 + 1.4, H.z0 - 1, ph, ph + 0.35, TRIM);
    K.box(dm, ph + 1.15, H.z0 - 2.9, d1 - d0 + 3.6, 0.35, 4.6, b.roof, { rx: -0.3, cell: CELL.SHINGLE });
    lantern(K, dm, dh - 1.2, H.z0 - 2.6);
    // ----- the inside (the small things' kits: only drawn when you're near): painted walls, a wooden floor
    useDet = true;
    const KD = detAt(b.x, b.z), wi = (x0, z0, x1, z1, y0, y1, c, o) => KD.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c, o);
    wi(xi0 - 0.1, zi0 - 0.1, d0, zi0, 0.12, h - 0.2, cream, PA); wi(d1, zi0 - 0.1, xi1 + 0.1, zi0, 0.12, h - 0.2, cream, PA); wi(d0, zi0 - 0.1, d1, zi0, dh, h - 0.2, cream, PA);
    wi(xi0 - 0.1, zi1, xi1 + 0.1, zi1 + 0.1, 0.12, h - 0.2, cream, PA);
    wi(xi0 - 0.1, zi0, xi0, zi1, 0.12, h - 0.2, mint, PA); wi(xi1, zi0, xi1 + 0.1, zi1, 0.12, h - 0.2, peach, PA);
    wi(H.x0 + 0.6, H.z0 + 0.6, H.x1 - 0.6, H.z1 - 0.6, 0, 0.12, 0xbc905e, PL); wi(d0, H.z0 - 1, d1, H.z0 + 0.6, 0, 0.12, 0x9a7448, PL);
    // (a white skirting board and a chair rail with a stripe of colour between them, round the room)
    for (const [y0, y1, c] of [[0.12, 0.8, TRIM], [3.5, 3.8, TRIM]]) {
        wi(xi0, zi0, d0 - 0.4, zi0 + 0.1, y0, y1, c); wi(d1 + 0.4, zi0, xi1, zi0 + 0.1, y0, y1, c); wi(xi0, zi1 - 0.1, xi1, zi1, y0, y1, c);
        wi(xi0, zi0 + 0.1, xi0 + 0.1, zi1 - 0.1, y0, y1, c); wi(xi1 - 0.1, zi0 + 0.1, xi1, zi1 - 0.1, y0, y1, c);
    }
    // the doorway's leaves standing open against the inside wall, a mat and a shoe bench by the door
    for (const [a, c] of [[d0 - 4.1, d0 - 0.4], [d1 + 0.4, d1 + 4.1]]) { wi(a, zi0, c, zi0 + 0.22, 0.14, dh - 0.3, door); wi(a + 0.5, zi0 + 0.22, c - 0.5, zi0 + 0.28, 6.2, 9.4, 0xcfeaf8); }
    wi(dm - 4, zi0 + 0.3, dm + 4, zi0 + 4.6, 0.12, 0.2, 0xb8845a, RUG); wi(dm - 3.4, zi0 + 0.9, dm + 3.4, zi0 + 4, 0.2, 0.22, 0xf1e6cc, RUG);
    wi(d1 + 4.6, zi0 + 0.4, d1 + 9.4, zi0 + 2.6, 0.12, 1.9, WOOD, PL); wi(d1 + 4.6, zi0 + 0.4, d1 + 9.4, zi0 + 2.6, 1.9, 2.2, 0xd8b88a, PL);
    for (const [ox, c] of [[-8.6, 0xe8785a], [-7.4, 0x3a7ad8], [-6, 0xffc83a]]) { dbox(d1 + 11.4 + ox, 2.6, zi0 + 1.5, 0.9, 0.8, 1.5, c); }
    solid(d1 + 4.6, 0, zi0 + 0.4, d1 + 9.4, 2.2, zi0 + 2.6);
    pot(d0 - 3.6, zi0 + 1.6, 1.1);
    // the wash corner (the front of the west half): tiles, the bath tub on its gold feet (water in it, a tap, a rubber duck), a mat, towels on a shelf
    const tx = S.homeTub.x, tz = S.homeTub.z, W = 0xfafaf6, gold = 0xd8b050;
    wi(xi0, zi0, tx + 7.5, tz + 6.5, 0.12, 0.17, 0xe2eef2, { cell: CELL.TILE });
    wi(tx - 2.6, tz - 1.7, tx + 2.6, tz + 1.7, 0.5, 0.9, W); wi(tx - 2.6, tz - 1.7, tx - 2.25, tz + 1.7, 0.9, 2.4, W); wi(tx + 2.25, tz - 1.7, tx + 2.6, tz + 1.7, 0.9, 2.4, W);
    wi(tx - 2.25, tz - 1.7, tx + 2.25, tz - 1.35, 0.9, 2.4, W); wi(tx - 2.25, tz + 1.35, tx + 2.25, tz + 1.7, 0.9, 2.4, W);
    wi(tx - 2.25, tz - 1.35, tx + 2.25, tz + 1.35, 0.9, 2, WATERC);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) KD.box(tx + sx * 2.1, 0.31, tz + sz * 1.25, 0.45, 0.4, 0.45, gold);
    KD.box(tx - 2.95, 1.6, tz, 0.22, 3, 0.22, gold); KD.box(tx - 2.55, 3.05, tz, 1, 0.22, 0.22, gold); KD.box(tx - 2.1, 2.85, tz, 0.22, 0.4, 0.22, gold);
    for (const [ox, oz, s] of [[0.9, 0.5, 0.7], [1.5, -0.4, 0.5], [0.2, -0.7, 0.55], [-0.8, 0.6, 0.45], [1.7, 0.7, 0.4]]) dbox(tx + ox, 2.1, tz + oz, s, s * 0.7, s, 0xffffff, { soft: true });
    KD.box(tx + 2.42, 2.65, tz + 1.3, 0.6, 0.5, 0.5, 0xffd23a, { soft: true }); KD.box(tx + 2.42, 3, tz + 1.42, 0.38, 0.36, 0.36, 0xffd23a, { soft: true }); KD.box(tx + 2.42, 2.98, tz + 1.66, 0.2, 0.1, 0.2, 0xf08a2a);
    solid(tx - 2.6, 0, tz - 1.7, tx + 2.6, 2.4, tz + 1.7, { noStep: true }); solid(tx - 3.1, 0, tz - 0.2, tx - 2.6, 3.2, tz + 0.2);
    wi(tx - 2, tz + 2.3, tx + 2, tz + 4.5, 0.17, 0.23, 0x7ab8d8, RUG);
    // (a towel shelf and a cupboard against the north wall, a basket of washing)
    wi(tx + 4.2, zi0 + 0.1, tx + 8.6, zi0 + 1.7, 0.12, 3.4, 0xf2ead8, PL); wi(tx + 4, zi0 + 0.1, tx + 8.8, zi0 + 1.9, 3.4, 3.65, WOOD, PL);
    for (const [ox, c] of [[5.2, 0xff9ab8], [6.4, 0xffffff], [7.6, 0x7ab8d8]]) dbox(tx + ox, 4.1, zi0 + 1, 1.0, 0.9, 1.2, c, { soft: true });
    solid(tx + 4, 0, zi0 + 0.1, tx + 8.8, 3.65, zi0 + 1.9);
    round('cyl', 0xc8a070, tx + 3.6, 0.12, tz + 4.4, 1.5, 2.4, { cell: CELL.STRAW }); round('ball', 0xffffff, tx + 3.6, 2.3, tz + 4.4, 1.3, 1.4); solidAt(tx + 3.6, tz + 4.4, 3, 3, 2.6);
    // the living corner: an armchair by the west wall and a sofa, a low table between them on a round rug, a lamp on a little table, a bookcase
    const lz = 9.5, lx = -172, arm = 0xe8a060, sofa = 0x6aa8a0;
    round('disc', 0xf6dca6, lx, 0.135, lz, 6.4, 1, { kit: KD, cell: CELL.CARPET }); round('disc', 0xe88a6a, lx, 0.14, lz, 4.8, 1, { kit: KD, cell: CELL.CARPET }); round('disc', 0xfff1d6, lx, 0.145, lz, 2, 1, { kit: KD, cell: CELL.CARPET });
    wi(xi0 + 1, lz - 2.4, xi0 + 4.4, lz + 2.4, 0.12, 1.7, arm, RUG); wi(xi0, lz - 2.4, xi0 + 1, lz + 2.4, 0.12, 4.4, arm, RUG);
    wi(xi0, lz - 2.9, xi0 + 4.4, lz - 2.4, 0.12, 2.6, arm, RUG); wi(xi0, lz + 2.4, xi0 + 4.4, lz + 2.9, 0.12, 2.6, arm, RUG);
    KD.box(xi0 + 1.4, 2.6, lz, 0.7, 1.6, 2.4, 0xfff0c8, { soft: true });
    solid(xi0, 0, lz - 2.9, xi0 + 4.4, 2.6, lz + 2.9);
    wi(lx - 6.4, lz + 5.6, lx + 6.4, lz + 8.2, 0.12, 1.7, sofa, RUG); wi(lx - 6.4, lz + 7.8, lx + 6.4, lz + 8.4, 0.12, 4.4, sofa, RUG);
    wi(lx - 7, lz + 5.6, lx - 6.4, lz + 8.4, 0.12, 2.6, sofa, RUG); wi(lx + 6.4, lz + 5.6, lx + 7, lz + 8.4, 0.12, 2.6, sofa, RUG);
    for (const sx of [-1, 0, 1]) KD.box(lx + sx * 4.1, 2.4, lz + 6.3, 3.8, 0.7, 2, shade(sofa, 1.15), { soft: true });
    for (const [ox, c] of [[-5, 0xffd24a], [5, 0xff9ab8]]) KD.box(lx + ox, 3.1, lz + 6.9, 1.7, 1.7, 0.6, c, { soft: true, ry: ox * 0.03 });
    solid(lx - 7, 0, lz + 5.6, lx + 7, 2.6, lz + 8.4);
    wi(lx - 2.6, lz - 1.5, lx + 2.6, lz + 1.5, 0.12, 1.5, WOOD, PL); wi(lx - 2.9, lz - 1.8, lx + 2.9, lz + 1.8, 1.5, 1.8, 0xd8b88a, PL);
    bowl(lx - 0.8, 1.8, lz + 0.2, 0.7, 0xe8785a, 0xffd86a, KD); KD.box(lx + 1.4, 2.1, lz - 0.6, 1.5, 0.5, 1.1, 0x3a7ad8);
    solid(lx - 2.9, 0, lz - 1.8, lx + 2.9, 1.8, lz + 1.8);
    wi(xi0 + 0.2, lz + 3.5, xi0 + 2.4, lz + 5.7, 0.12, 2.3, WOOD, PL); KD.box(xi0 + 1.3, 3, lz + 4.6, 0.2, 1.4, 0.2, gold); KD.box(xi0 + 1.3, 4.2, lz + 4.6, 1.3, 1.1, 1.3, 0xffe6a0, { glow: 4 });
    solid(xi0 + 0.2, 0, lz + 3.5, xi0 + 2.4, 4.7, lz + 5.7);
    // (a low bookcase along the west wall, books on every shelf)
    const bz0 = lz + 6.4, bz1 = lz + 12.8;
    wi(xi0, bz0, xi0 + 1.8, bz1, 0.12, 4.6, 0xf0e2c8, PL);
    for (const y of [0.12, 1.7, 3.2]) wi(xi0 + 0.1, bz0 + 0.1, xi0 + 1.8, bz1 - 0.1, y + 0.1, y + 0.3, WOOD, PL);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) dbox(xi0 + 1.0, 0.4 + r * 1.55 + 0.6, bz0 + 0.7 + i * 0.95, 0.9, 1.1 + (i % 3) * 0.2, 0.6, [0xc8483a, 0x3a7ad8, 0xffc83a, 0x4a9a58, 0xf0e6d0, 0x8a5aa8][(i + r * 2) % 6]);
    solid(xi0, 0, bz0, xi0 + 1.8, 4.6, bz1);
    // the kitchen corner (the back of the west half): the food bowl and the water bowl on their mat, a counter along the back wall with a sink
    // under the window, a jar of treats and a bag of kibble on it, a cupboard, the fridge; a little table with two chairs
    const bx = S.homeBowl.x, bz = S.homeBowl.z, cab = 0x6fb0b8, cz0 = zi1 - 2.3, cx0 = xi0 + 3.2, cx1 = d0 + 1.5, sk = b.x - 12;
    wi(bx - 2.7, bz - 1.5, bx + 1.5, bz + 1.5, 0.12, 0.18, 0xf2b8a0, RUG);
    bowl(bx, 0.18, bz, 0.95, RED, 0x8a5a34, KD); bowl(bx - 1.75, 0.18, bz + 0.25, 0.7, 0x3a7ad8, WATERC, KD);
    wi(cx0, cz0, cx1, zi1, 0.12, 3.5, cab, PL); wi(cx0 - 0.15, cz0 - 0.2, cx1 + 0.15, zi1, 3.5, 3.8, 0xf2ead8, { cell: CELL.STONE });
    for (let i = 0; i < 7; i++) { const x = cx0 + (i + 0.5) * (cx1 - cx0) / 7; KD.box(x, 1.85, cz0 - 0.05, (cx1 - cx0) / 7 - 0.5, 2.7, 0.1, shade(cab, 1.15)); KD.box(x, 2.9, cz0 - 0.14, 0.7, 0.16, 0.1, gold); }
    wi(sk - 1.6, cz0 + 0.4, sk + 1.6, zi1 - 0.4, 3.7, 3.86, 0xaab4bc); wi(sk - 1.3, cz0 + 0.65, sk + 1.3, zi1 - 0.65, 3.8, 3.87, 0x6a747c);
    KD.box(sk, 4.5, zi1 - 0.3, 0.2, 1.4, 0.2, 0xc8ccd2); KD.box(sk, 5.1, zi1 - 0.7, 0.2, 0.2, 0.9, 0xc8ccd2);
    round('cyl', 0xcfe8f0, cx1 - 1.2, 3.8, cz0 + 1.1, 0.6, 1.3, { kit: KD }); round('cyl', RED, cx1 - 1.2, 5.1, cz0 + 1.1, 0.66, 0.25, { kit: KD });
    KD.box(cx1 - 3.2, 4.7, cz0 + 1.2, 1.3, 1.8, 0.8, 0xe0a030, { ry: 0.3 }); KD.box(cx1 - 3.2, 4.8, cz0 + 1.2, 1.34, 0.7, 0.84, CREAM, { ry: 0.3 });
    wi(cx1 + 0.3, zi1 - 3, cx1 + 3.6, zi1, 0.12, 7.6, 0xe8f2ee); wi(cx1 + 0.3, zi1 - 3.06, cx1 + 3.6, zi1 - 3, 4.9, 5, 0xb8c4c0); KD.box(cx1 + 0.75, 3.4, zi1 - 3.1, 0.16, 1.6, 0.14, 0xb8c4c0); KD.box(cx1 + 0.75, 6, zi1 - 3.1, 0.16, 1.2, 0.14, 0xb8c4c0);
    solid(cx0 - 0.15, 0, cz0 - 0.2, cx1 + 0.15, 3.8, zi1); solid(cx1 + 0.3, 0, zi1 - 3, cx1 + 3.6, 7.6, zi1);
    const tbx = -174.5, tbz = 24.5;
    round('cyl', 0xd8b88a, tbx, 2.2, tbz, 3.1, 0.35, { kit: KD }); round('cyl', WOOD, tbx, 0.12, tbz, 0.5, 2.1, { kit: KD }); round('cyl', WOOD, tbx, 0.12, tbz, 1.4, 0.3, { kit: KD }); solidAt(tbx, tbz, 5.4, 5.4, 2.6);
    dbox(tbx, 2.75, tbz, 1.6, 0.6, 1.6, 0xfff1d6); dbox(tbx - 1.6, 2.6, tbz + 1, 0.8, 0.25, 0.8, 0xe8785a); dbox(tbx + 1.5, 2.6, tbz - 0.8, 0.8, 0.25, 0.8, 0x3a7ad8);
    chair(tbx - 4.2, tbz, -Math.PI / 2, 0xe8a060); chair(tbx + 4.2, tbz, Math.PI / 2, 0x7ab8d8);
    // the pet room: a soft rug over the whole of it (its floor is left clear: the beds go here), a shelf of toys along the east wall, a
    // basket of balls in the corner, a scratching post, a little sign at the entrance
    wi(P.x0 - 0.6, P.z0 - 0.6, P.x1 + 0.6, P.z1 + 0.6, 0.12, 0.16, 0xfaf4e6, RUG); wi(P.x0, P.z0, P.x1, P.z1, 0.12, 0.2, 0xa8dcc8, RUG);
    const s0 = xi1 - 1.7, sz0 = b.z - 9, sz1 = b.z + 3, toys = [0xff7aa8, 0xffd24a, 0x6ac8ff, 0xb48cff, 0xff8a4a, 0x7ad88a];
    wi(s0, sz0, xi1, sz1, 0.12, 0.45, W); wi(s0, sz0, xi1, sz1, 2.25, 2.5, W); wi(s0, sz0, xi1, sz1, 4.35, 4.6, W); wi(xi1 - 0.12, sz0, xi1, sz1, 0.45, 4.35, 0xf0e2c8);
    for (let i = 0; i <= 4; i++) wi(s0, sz0 + i * 2.94, xi1, sz0 + i * 2.94 + 0.24, 0.45, 4.35, W);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
        const z = sz0 + i * 2.94 + 1.6, y = 0.45 + j * 2.05, c = toys[(i * 2 + j) % toys.length], k = (i + j * 3) % 4;
        if (k === 0) round('ball', c, s0 + 0.85, y, z, 0.75, 1.5, { kit: KD });
        else if (k === 1) { KD.box(s0 + 0.9, y + 0.45, z - 0.4, 0.9, 0.9, 0.9, c); KD.box(s0 + 0.9, y + 0.4, z + 0.6, 0.8, 0.8, 0.8, toys[(i + 3) % toys.length], { ry: 0.5 }); KD.box(s0 + 0.9, y + 1.25, z - 0.2, 0.7, 0.7, 0.7, toys[(i + 1) % toys.length], { ry: 0.3 }); }
        else if (k === 2) { KD.box(s0 + 0.9, y + 0.55, z, 1, 1.1, 1.1, 0xb8845a, { soft: true }); KD.box(s0 + 0.9, y + 1.35, z, 0.8, 0.75, 0.8, 0xb8845a, { soft: true }); for (const e of [-0.35, 0.35]) KD.box(s0 + 0.9, y + 1.78, z + e, 0.3, 0.3, 0.3, 0xa07048); }
        else { KD.box(s0 + 0.9, y + 0.3, z, 0.5, 0.45, 1.7, CREAM); for (const e of [-0.9, 0.9]) KD.box(s0 + 0.9, y + 0.3, z + e, 0.8, 0.6, 0.5, CREAM, { soft: true }); }
    }
    solid(s0, 0, sz0, xi1, 4.6, sz1);
    round('cyl', 0xc8a070, xi1 - 1.6, 0.12, zi1 - 6.6, 1.25, 1.6, { kit: KD, cell: CELL.STRAW });
    for (const [ox, oz, c] of [[-0.4, -0.2, 0xff7aa8], [0.4, 0.3, 0x6ac8ff], [0, 0.5, 0xffd24a]]) round('ball', c, xi1 - 1.6 + ox, 1.45, zi1 - 6.6 + oz, 0.5, 1, { kit: KD });
    solidAt(xi1 - 1.6, zi1 - 6.6, 2.5, 2.5, 2);
    pot(xi1 - 1.6, zi0 + 1.6, 1.3);
    // (a scratching post: a pole in rope on a square foot, a perch on top)
    const spx = xi1 - 6.8, spz = zi0 + 2.9;
    KD.box(spx, 0.3, spz, 3.4, 0.36, 3.4, 0xd8b88a, { cell: CELL.CARPET }); KD.box(spx, 2.4, spz, 0.9, 4, 0.9, 0xe4c66c, { cell: CELL.STRAW }); KD.box(spx, 4.5, spz, 2.6, 0.5, 2.6, 0xd8b88a, { cell: CELL.CARPET });
    solidAt(spx, spz, 3.4, 3.4, 4.8);
    signPost('PET ROOM', P.x0 - 1.4, P.z0 + 3, -1, 0, 5, 3.6, { col: 0xd8643a, ink: '#fff6e4' });
    // ----- up high (you walk in under the roof now, the camera in the room with you): a beam across the ceiling every so often, lamps hung from
    // it, windows with the sky in them to match the outside, pictures and a clock
    for (const z of [zi0 + 10, zi0 + 22, zi0 + 34]) wi(xi0, z - 0.6, xi1, z + 0.6, h - 1.7, h, DWOOD, PL);
    for (const [x, z, c] of [[-172, 9.5, 0xe8785a], [-174.5, 24.5, 0x3a7ad8], [-165, -3, 0x7ab8d8], [-134, 12, 0xe8a830], [-150, 12, 0x6aa8a0]]) hang(x, z, h - 1.7, 14.2, c);
    for (const u of [-26, -15, 15, 26]) pane('s', b.x + u, 11, zi0, 5.4, 7);
    for (const u of [-24, -12, 12, 24]) pane('n', b.x + u, 11, zi1, 5.4, 7);
    for (const u of [-9, 11]) { pane('e', xi0, 11, b.z + u, 5.4, 7); pane('w', xi1, 11, b.z + u, 5.4, 7); }
    poster('s', b.x - 20.5, 11, zi0, 5, 6, 0xe8785a, 'GOOD DOG', '#fff6e4'); poster('s', b.x + 20.5, 11, zi0, 5, 6, 0x3a7ad8, 'GOOD CAT', '#fff6e4');
    poster('n', b.x - 4, 12, zi1, 5, 6, 0x6aa8a0, 'HOME', '#fff6e4'); wallClock('n', b.x + 4, 12, zi1, 2);
    wallClock('s', b.x, 15.5, zi0, 2);
    useDet = false;
    // the roof: its own kit (hidden while you're inside, so the camera can look down on you)
    const rk = newKit(), RF = frame({ ...b, w: b.w + 2, d: b.d + 2 }, rk);
    RF.box(0, h + 0.3, 0, lw + 1, 0.6, ld + 1, TRIM);
    const rh = gableRoof(RF, lw, ld, h, b.roof, wall, 1.6, CELL.SIDING, ld * 0.3);
    RF.box(lw * 0.3, h + rh * 0.75, ld * 0.2, 2.6, rh + 2.4, 2.6, BRICKC, { cell: CELL.BRICK }); RF.box(lw * 0.3, h + rh * 1.25 + 0.5, ld * 0.2, 3, 0.4, 3, 0x8a8478);
    homeRoof = rk;
}

const BUILDERS = { home, house, center, stables, silo, gazebo, fountain, bandstand, kiosk, shop, barn, cabin, lighthouse };


// ----- the ground's flat things -----
// a flat strip from (x0, z0) to (x1, z1), its top at `top`, th thick, cut into the 100-stud squares (culled with them)
function flat(x0, z0, x1, z1, top, th, c, o) {
    for (let a = x0; a < x1 - 1e-6; a = Math.min(x1, (Math.floor(a / SQ) + 1) * SQ)) {
        const a1 = Math.min(x1, (Math.floor(a / SQ) + 1) * SQ);
        for (let b2 = z0; b2 < z1 - 1e-6; b2 = Math.min(z1, (Math.floor(b2 / SQ) + 1) * SQ)) {
            const b1 = Math.min(z1, (Math.floor(b2 / SQ) + 1) * SQ);
            box((a + a1) / 2, top - th / 2, (b2 + b1) / 2, a1 - a, th, b1 - b2, c, o);
        }
    }
}
// a ring painted on the ground round (x, z), from r0 to r1, in n pieces of the colours given in turn
function ring(x, z, r0, r1, y, cols, n, cell) {
    const K = kitAt(x, z), P = (a, r) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; K.faceTo(P(a0, r0), P(a1, r0), P(a1, r1), P(a0, r1), [0, 1, 0], cols[i % cols.length], { cell }); }
}

// ----- the roads: asphalt with a double yellow line, raised concrete sidewalks with curbs, crosswalks and stop lines at the junctions
// and where a path crosses between them. Every piece meets the next edge to edge (nothing laid over anything else, so nothing flickers).
// The x 75 road runs on north to the town's gate (and out on the country road); the z -75 road ends in a turning circle at its west end -----
function roads() {
    const L = TW.ROAD_LINES, R = TW.ROAD_W / 2, W = TW.WALK_W, E = TW.EDGE, LINE = 0xe8cc62, WHITE = 0xeeeeea, BULB = TW.TURN_BULB;
    const AS = { cell: CELL.ASPHALT }, CO = { cell: CELL.CONCRETE };
    // the pieces between the junctions along one road (gaps: the junctions' squares)
    const spans = (lo, hi, pad) => { const s = []; let a = lo; for (const u of L) { s.push([a, u - pad]); a = u + pad; } s.push([a, hi]); return s.filter(([p, q]) => q - p > 0.01); };
    for (const v of L) {
        // (where this road begins: the north end of the x 75 road is the gate, the west end of the z -75 road the middle of the turning circle)
        const vLo = v === L[1] ? -TW.TOWN_R : -E, hLo = v === L[0] ? BULB.x : -E;
        for (const [z0, z1] of spans(vLo, E, R)) {
            flat(v - R, z0, v + R, z1, 0.06, 0.06, ASPH, AS);
            // the double yellow line down the middle
            for (const o of [-0.35, 0.35]) flat(v + o - 0.12, z0 + 3, v + o + 0.12, z1 - 3, 0.085, 0.025, LINE);
        }
        for (const [z0, z1] of spans(hLo, E, R)) {
            flat(z0, v - R, z1, v + R, 0.06, 0.06, ASPH, AS);
            for (const o of [-0.35, 0.35]) flat(z0 + (z0 === BULB.x && v === L[0] ? BULB.r : 3), v + o - 0.12, z1 - 3, v + o + 0.12, 0.085, 0.025, LINE);
        }
        // the sidewalks: along this road (corners included), across the roads between them; curbs along the road's edge
        for (const sd of [-1, 1]) {
            const a = v + sd * R, b2 = v + sd * (R + W), lo = Math.min(a, b2), hi = Math.max(a, b2);
            for (const [z0, z1] of spans(vLo, E, R)) { flat(lo, z0, hi, z1, 0.14, 0.14, WALK, CO); flat(a - 0.2, z0, a + 0.2, z1, 0.22, 0.22, CURB); }
            for (const [x0, x1] of spans(hLo, E, R + W)) flat(x0, lo, x1, hi, 0.14, 0.14, WALK, CO);
            for (const [x0, x1] of spans(hLo, E, R)) flat(x0, a - 0.2, x1, a + 0.2, 0.22, 0.22, CURB);
        }
    }
    // the junctions: asphalt, crosswalk stripes where the sidewalks cross, a stop line before each
    for (const x of L) for (const z of L) {
        box(x, 0.03, z, TW.ROAD_W, 0.06, TW.ROAD_W, ASPH, AS);
        for (const sd of [-1, 1]) {
            for (let i = 0; i < 7; i++) {
                const o = -R + 1.3 + i * (TW.ROAD_W - 2.6) / 6;
                box(x + o, 0.072, z + sd * (R + W / 2), 1.2, 0.025, W - 1, WHITE); box(x + sd * (R + W / 2), 0.072, z + o, W - 1, 0.025, 1.2, WHITE);
            }
            box(x + sd * R / 2, 0.072, z + sd * (R + W + 1.2), R - 0.6, 0.025, 0.6, WHITE); box(x + sd * (R + W + 1.2), 0.072, z - sd * R / 2, 0.6, 0.025, R - 0.6, WHITE);
        }
    }
    // the crossings between the junctions: from your gate across the z -75 road, from the plaza to the park, the beach, Cottage Row
    // and Market Lane (their stripes stop short of the yellow line)
    const zebra = (x, z, alongX) => { for (let i = 0; i < 7; i++) { if (i === 3) continue; const o = -R + 1.3 + i * (TW.ROAD_W - 2.6) / 6; if (alongX) box(x, 0.072, z + o, W - 1, 0.025, 1.2, WHITE); else box(x + o, 0.072, z, 1.2, 0.025, W - 1, WHITE); } };
    zebra(TW.SPAWN.x, L[0], true); zebra(0, L[0], true); zebra(0, L[1], true); zebra(L[0], 0, false); zebra(L[1], 0, false);
    // the turning circle: paved a little wider than the road, a curb round its west half, a stop line where the road reaches it
    round('disc', ASPH, BULB.x, 0.06, BULB.z, BULB.r, 1, { cell: CELL.ASPHALT });
    for (let i = 0; i < 26; i++) { const a = Math.PI / 2 + (i + 0.5) / 26 * Math.PI; box(BULB.x + Math.cos(a) * (BULB.r - 0.25), 0.11, BULB.z + Math.sin(a) * (BULB.r - 0.25), 0.5, 0.22, 2.1, CURB, { ry: -a }); }
}

// ----- the Clover Run: a dirt track round the edge of town through every ring (shared/town.js TRAIL), a pair of little flags at each
// ring, the Trail Gate where it starts and ends -----
function trail() {
    const P = TW.TRAIL, B = TW.BEACH, cols = [RED, 0xffc83a, 0x3a7ad8, 0xffffff];
    const i7 = P.findIndex((p) => p[0] === 0 && p[1] > 0);
    path([...P.slice(0, i7), [B.x1, 198]], 7, 0.035, DIRTC, CELL.DIRT, { free: 1 }); path([[B.x0, 198], ...P.slice(i7 + 1)], 7, 0.035, DIRTC, CELL.DIRT, { free: 1 });
    // (over the beach: the sand, trodden firm)
    path([[B.x1, 198], [0, 134], [B.x0, 198]], 7, 0.08, 0xdcc692, CELL.SAND, { free: 1 });
    TW.COURSES.cloverRun.forEach(([x, z], k) => {
        const i = P.findIndex((p, j) => j > 0 && p[0] === x && p[1] === z);
        if (i < 0 || i === P.length - 1) return;
        const a = P[i - 1], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = -(b[1] - a[1]) / l, pz = (b[0] - a[0]) / l;
        // (a ring on a road: its flags stand out on the sidewalks, clear of the cars and the van)
        const off = TW.ROAD_LINES.some((v) => Math.abs(x - v) < 9 || Math.abs(z - v) < 9) ? 16.4 : TW.RING_R + 1.6;
        for (const sd of [-1, 1]) {
            const fx = x + px * off * sd, fz = z + pz * off * sd, y0 = TW.groundY(fx, fz);
            box(fx, y0 + 2.6, fz, 0.26, 5.2, 0.26, TRIM); box(fx + 0.85, y0 + 4.6, fz, 1.6, 1, 0.08, cols[(k + (sd > 0 ? 1 : 0)) % cols.length]);
            solid(fx - 0.25, y0, fz - 0.25, fx + 0.25, y0 + 5.2, fz + 0.25);
        }
    });
    // the Trail Gate: a timber arch over the track, its name on both sides, lanterns, a line of chequers across the track under it
    const g = TW.SPOTS.trailGate, K = kitAt(g.x, g.z), LG = { cell: CELL.LOGS };
    for (const sz of [-1, 1]) {
        K.box(g.x, 5.6, g.z + sz * 7, 1.3, 11.2, 1.3, WOOD, LG); solidAt(g.x, g.z + sz * 7, 1.4, 1.4, 11.2);
        K.box(g.x, 9.6, g.z + sz * 5.4, 0.7, 0.7, 4.4, WOOD, { rx: sz * 0.8, cell: CELL.LOGS });
        lantern(K, g.x, 9.6, g.z + sz * 3.6);
    }
    K.box(g.x, 11.7, g.z, 1.5, 1.2, 17.6, WOOD, LG);
    K.box(g.x, 13.9, g.z, 0.5, 3, 12.4, 0x3a6a4a, { cell: CELL.PLANKS });
    label('CLOVER RUN', 11.4, g.x - 0.28, 13.9, g.z, -1, 0); label('CLOVER RUN', 11.4, g.x + 0.28, 13.9, g.z, 1, 0);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) box(g.x - 0.5 + j, 0.048, g.z - 5.5 + i, 1, 0.025, 1, (i + j) % 2 ? 0xf2f2ee : 0x2c2f33);
    // a rail to tie up at and a trough by the gate
    for (const sx of [-1, 1]) box(g.x + 15 + sx * 2.6, 1.4, g.z - 12, 0.5, 2.8, 0.5, WOOD);
    box(g.x + 15, 2.5, g.z - 12, 6.4, 0.4, 0.4, WOOD); solid(g.x + 12, 0, g.z - 12.4, g.x + 18, 2.8, g.z - 11.6, { noStep: true });
    box(g.x + 7, 0.8, g.z - 12.2, 4.4, 1.6, 2, WOOD, { cell: CELL.PLANKS }); box(g.x + 7, 1.45, g.z - 12.2, 3.8, 0.34, 1.4, WATERC); solidAt(g.x + 7, g.z - 12.2, 4.4, 2, 1.6, 0, { noStep: true });
}

// a kennel (your garden's)
function kennel(x, z) {
    const K = kitAt(x, z);
    K.box(x, 1.5, z, 3.4, 3, 4, 0xf2e6c8, { cell: CELL.SIDING }); K.box(x, 1.2, z - 2.02, 1.5, 2.2, 0.1, 0x3a2a22);
    for (const sd of [-1, 1]) K.box(x + sd * 1.05, 3.7, z, 2.6, 0.3, 4.6, RED, { rz: -sd * 0.62, cell: CELL.SHINGLE });
    K.faceTo([x - 1.7, 3, z - 2], [x + 1.7, 3, z - 2], [x, 4.3, z - 2], [x, 4.3, z - 2], [0, 0, -1], 0xf2e6c8); K.faceTo([x - 1.7, 3, z + 2], [x + 1.7, 3, z + 2], [x, 4.3, z + 2], [x, 4.3, z + 2], [0, 0, 1], 0xf2e6c8);
    solidAt(x, z, 3.6, 4.2, 4.2);
}
// ----- Cottage Row: your front garden (the path, the fence, the flower beds, the wagon's pad), the back garden, the neighbours' lane -----
function cottages() {
    const H = TW.HOME, x = TW.SPAWN.x, wp = TW.SPOTS.wagonPad, PV = { cell: CELL.PAVERS }, GV = { cell: CELL.GRAVEL };
    flat(x - 2.2, -60, x + 2.2, H.z0 - 4, 0.07, 0.07, PAVE, PV); keepL.push([x, -60, x, H.z0 - 4, 3.2]);
    fence(H.x0 - 3, -57, x - 6, -57); fence(x + 6, -57, wp.x - 5, -57);
    for (const sx of [-1, 1]) { box(x + sx * 6, 2.2, -57, 0.8, 4.4, 0.8, TRIM); round('ball', TRIM, x + sx * 6, 4.4, -57, 0.6, 1.2); }
    flat(wp.x - 3.5, wp.z - 3.5, wp.x + 3.5, wp.z + 3.5, 0.07, 0.07, GRAVELC, GV); flat(wp.x - 3, -60, wp.x + 3, wp.z - 3.5, 0.07, 0.07, GRAVELC, GV);
    take(wp.x - 3.5, -60, wp.x + 3.5, wp.z + 3.5);
    // your name on a hanging sign by the gate, the mailbox
    box(x + 7.4, 3.3, -58.8, 0.4, 6.6, 0.4, DWOOD); box(x + 9.6, 6.2, -58.8, 4.8, 0.3, 0.3, DWOOD); box(x + 9.8, 4.8, -58.8, 4.6, 2, 0.2, CREAM);
    label('YOUR COTTAGE', 4.3, x + 9.8, 4.8, -58.93, 0, -1, '#2f7f98'); label('YOUR COTTAGE', 4.3, x + 9.8, 4.8, -58.67, 0, 1, '#2f7f98');
    solidAt(x + 7.4, -58.8, 0.6, 0.6, 6.6);
    box(x - 7.2, 1.7, -58.6, 0.35, 3.4, 0.35, DWOOD); box(x - 7.2, 3.5, -58.6, 1.7, 0.9, 1, RED); solidAt(x - 7.2, -58.6, 1.7, 1, 4);
    flowers(x - 13.5, H.z0 - 2.7, 13, 2.2, 11); flowers(x + 13.5, H.z0 - 2.7, 13, 2.2, 12); flowers(x - 27.5, H.z0 - 2.7, 6, 2.2, 16); flowers(x + 27.5, H.z0 - 2.7, 6, 2.2, 17);
    flowers(x - 19, -53.8, 10, 2.8, 13, { k: 0.8 }); flowers(x - 10, -54, 6, 2.6, 14, { k: 0.8 }); flowers(x + 10.5, -54, 7, 2.6, 15, { k: 0.8 });
    kennel(x - 17, -26);
    // a bird bath
    round('cyl', 0xc8c2b6, x + 12, 0, -30, 0.5, 2.4, { cell: CELL.STONE }); round('cyl', 0xc8c2b6, x + 12, 2.4, -30, 1.5, 0.5, { cell: CELL.STONE }); round('cyl', WATERC, x + 12, 2.84, -30, 1.2, 0.1); solidAt(x + 12, -30, 2.4, 2.4, 2.9);
    tree(x - 20, -40, 1.2); tree(x + 13, -45, 0.95);
    // the back garden: a paddling pool, a washing line, a hedge along the road
    round('tube', 0x4aa0d8, x - 2, 0, 43, 4, 0.75); round('tube', 0xffffff, x - 2, 0.6, 43, 4.06, 0.2); pools.push([x - 2, 0.55, 43, 3.95, 0xa8e0f0]);
    solidAt(x - 2, 43, 7.4, 7.4, 0.5);
    for (const sx of [-1, 1]) { box(x + 15 + sx * 5.5, 3.2, 40, 0.4, 6.4, 0.4, TRIM); solidAt(x + 15 + sx * 5.5, 40, 0.5, 0.5, 6.4); }
    box(x + 15, 6.1, 40, 11, 0.08, 0.08, 0xe8e4da);
    for (let i = 0; i < 4; i++) dbox(x + 11.4 + i * 2.4, 5.1, 40, 1.7, 1.9, 0.08, [0xff9ab8, 0xffffff, 0x8ad0f0, 0xffd86a][i]);
    hedge(-208, 57.5, H.x1 + 2, 57.5, 4.4, 2.6);
    tree(x - 20, 45, 1.1);
    // the lane up the west side from the neighbour's door to the road
    const n1 = TW.building('n1');
    flat(n1.x - 1.6, -60, n1.x + 1.6, n1.z - n1.d / 2 - 10.8, 0.12, 0.12, PAVE, PV); keepL.push([n1.x, -60, n1.x, n1.z - n1.d / 2, 2.6]);
}
// ----- Clover Park -----
// a hoop to jump through on its stand (across x, or across z)
function hoop(x, z, alongX, c) {
    const K = kitAt(x, z);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, o = Math.cos(a) * 2.1, y = 3.4 + Math.sin(a) * 2.1; K.box(x + (alongX ? o : 0), y, z + (alongX ? 0 : o), alongX ? 1.2 : 0.4, 0.4, alongX ? 0.4 : 1.2, i % 2 ? 0xffffff : c, alongX ? { rz: a + Math.PI / 2 } : { rx: -(a + Math.PI / 2) }); }
    K.box(x, 0.65, z, 0.4, 1.3, 0.4, TRIM); K.box(x, 0.15, z, alongX ? 3.6 : 0.6, 0.3, alongX ? 0.6 : 3.6, TRIM);
    solidAt(x, z, alongX ? 4.8 : 0.6, alongX ? 0.6 : 4.8, 5.6);
}
// a bar to jump over, between two striped posts
function jump(x, z, alongX, c) {
    const K = kitAt(x, z);
    for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) K.box(x + (alongX ? sd * 2.6 : 0), 0.45 + j * 0.9, z + (alongX ? 0 : sd * 2.6), 0.5, 0.9, 0.5, j % 2 ? 0xffffff : c);
    for (let j = 0; j < 4; j++) K.box(x + (alongX ? (j - 1.5) * 1.2 : 0), 1.5, z + (alongX ? 0 : (j - 1.5) * 1.2), alongX ? 1.2 : 0.3, 0.3, alongX ? 0.3 : 1.2, j % 2 ? c : 0xffffff);
    solidAt(x, z, alongX ? 5.7 : 0.5, alongX ? 0.5 : 5.7, 1.65);
}
// a play tunnel lying on the grass (along x or along z)
function tunnel(x, z, alongX, len, c) {
    const K = kitAt(x, z), turn = alongX ? { rz: Math.PI / 2 } : { rx: Math.PI / 2 };
    put(K, shape('tube', c), x, 2.2, z, 2.2, len, 2.2, turn); put(K, shape('tube', shade(c, 0.6)), x, 2.2, z, -2.08, len, 2.08, turn);
    for (const o of [-len / 2 + 0.3, 0, len / 2 - 0.3]) put(K, shape('tube', 0xffffff), x + (alongX ? o : 0), 2.2, z + (alongX ? 0 : o), 2.28, 0.6, 2.28, turn);
    solidAt(x, z, alongX ? len : 4.4, alongX ? 4.4 : len, 4.4);
}
function park() {
    const W = TW.COURSES.parkWalk, G = CELL.GRAVEL, z = TW.SPOTS.partyRing, pastel = [0xff9ab8, 0xffd86a, 0x8ad0f0, 0xb8e08a];
    // the walk: a gravel path through every ring of the park walk and round to where it began, and out to the gate
    path([...W, [20, -116], [0, -117], [-22, -115], W[0]], 5, 0.06, GRAVELC, G);
    path([[0, -117], [0, -90.2]], 6, 0.06, GRAVELC, G);
    signPost('CLOVER PARK', -12.5, -93, 0, 1, 10, 3.8);
    flowers(-12.5, -91.4, 10, 1.6, 41); flowers(12.5, -93, 10, 3, 42);
    lampSpots.push([-6, -98, 0], [6, -98, 0], [-53.5, -152, 0], [53.5, -152, 0], [-33, -201, 0], [33, -201, 0]);
    // the Zoomies ring: painted paving stones in a ring, flowers round it, a clover in the middle
    ring(z.x, z.z, z.r - 1.8, z.r, 0.07, pastel, 32, CELL.PAVERS);
    for (const [ox, oz] of [[0, -2.2], [2.2, 0], [0, 2.2], [-2.2, 0]]) round('disc', 0x4f9a48, z.x + ox, 0.06, z.z + oz, 2.1, 1);
    box(z.x + 2.4, 0.03, z.z + 3.6, 0.7, 0.06, 3.4, 0x4f9a48, { ry: -0.7 });
    for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * Math.PI * 2; flowers(z.x + Math.cos(a) * (z.r + 2.2), z.z + Math.sin(a) * (z.r + 2.2), 2.8, 2.8, 300 + i, { bare: true, k: 1, cols: [pastel[i % 4], 0xffffff] }); }
    signPost('ZOOMIES RING', -12, z.z + z.r + 4.5, 0, 1, 8, 3.2, { col: 0xe0703a });
    // the picnic: a gingham blanket, two bowls, a hamper at its corner
    const p = TW.SPOTS.parkPicnic;
    box(p.x, 0.05, p.z, 6, 0.1, 6, RED, { cell: CELL.CARPET });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) dbox(p.x + (i - 1) * 2, 0.105, p.z + (j - 1) * 2, 1, 0.02, 1, 0xffffff);
    bowl(p.x - 1, 0.1, p.z + 0.2, 0.8, 0x3a7ad8, 0x8a5a34); bowl(p.x + 1, 0.1, p.z - 0.5, 0.7, 0xffc83a, WATERC);
    box(p.x + 2.3, 0.75, p.z - 2.3, 1.9, 1.3, 1.3, 0xc8a070, { cell: CELL.STRAW, ry: 0.4 }); box(p.x + 2.3, 1.45, p.z - 2.3, 2, 0.14, 1.4, 0xb89060, { ry: 0.4 });
    solidAt(p.x + 2.3, p.z - 2.3, 1.8, 1.6, 1.5, 0, { noStep: true });
    // the nap blanket under a tree: a soft blanket, a pillow
    const n = TW.SPOTS.parkBlanket;
    box(n.x, 0.06, n.z, 7, 0.12, 5, 0x8ab8e8, { cell: CELL.CARPET }); for (const o of [-2.4, 0, 2.4]) dbox(n.x + o, 0.125, n.z, 0.7, 0.02, 5, 0xffffff);
    box(n.x - 2.6, 0.38, n.z - 1.4, 1.9, 0.55, 1.3, 0xfff6e6, { soft: true });
    tree(n.x - 7, n.z + 7, 1.35);
    benches([[-49.5, -128, -Math.PI / 2], [49.5, -118, Math.PI / 2], [-18, -163.4, 0], [10.5, -101, Math.PI / 2]]);
    // things to train on, inside the walk (clear of both courses)
    jump(28, -146, true, RED); hoop(30, -163, true, 0x3a7ad8); tunnel(27, -131, true, 8, 0xffc83a);
    for (let i = 0; i < 5; i++) { box(18 + i * 2.3, 1.6, -176, 0.32, 3.2, 0.32, i % 2 ? 0xffffff : RED); solidAt(18 + i * 2.3, -176, 0.4, 0.4, 3.2); }
}
// ----- the pond: a shallow dish you can wade through (shared/town.js groundY), lily pads, reeds, stones on its bank, a duck house -----
function pond() {
    const P = TW.POND, K = kitAt(P.x, P.z), r = rng(5), n = 28, rs = [P.r + 1, P.r + 0.1, P.r - 0.6, P.r - 1.3, P.r - 2.2, P.r - 3.4], cs = [0xa8a078, 0x9a9068, 0x8a8a62, 0x7a8460, 0x6a7a5a];
    const V = (a, rr) => { const x = P.x + Math.cos(a) * rr, z = P.z + Math.sin(a) * rr; return [x, rr > P.r ? 0.04 : TW.groundY(x, z) + 0.01, z]; };
    for (let i = 0; i < n; i++) for (let k = 0; k < rs.length - 1; k++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; K.faceTo(V(a0, rs[k]), V(a1, rs[k]), V(a1, rs[k + 1]), V(a0, rs[k + 1]), [0, 1, 0], cs[k], { cell: CELL.DIRT }); }
    pools.push([P.x, P.y, P.z, P.r - 0.5, 0x6fb8c0]);
    for (let i = 0; i < 9; i++) {
        const a = r() * 6.28, d = 1.5 + r() * (P.r - 4.6), x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d, s = 0.65 + r() * 0.5;
        round('disc', i % 2 ? 0x4f9a48 : 0x62aa52, x, P.y + 0.03, z, s, 1);
        if (i % 3 === 0) { dbox(x, P.y + 0.2, z, 0.6, 0.3, 0.6, 0xff9ac8, { soft: true, ry: a }); dbox(x, P.y + 0.36, z, 0.24, 0.16, 0.24, 0xffe06a); }
    }
    for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + r() * 0.3, x = P.x + Math.cos(a) * (P.r - 0.4), z = P.z + Math.sin(a) * (P.r - 0.4);
        for (let j = 0; j < 5; j++) { const hx = x + (r() - 0.5) * 1.6, hz = z + (r() - 0.5) * 1.6, hh = 2.2 + r() * 1.4; dbox(hx, hh / 2 - 0.2, hz, 0.14, hh, 0.14, 0x5a8a3a, { rx: (r() - 0.5) * 0.2, rz: (r() - 0.5) * 0.2 }); if (j % 2) dbox(hx, hh - 0.1, hz, 0.28, 0.8, 0.28, 0x6a4a30); }
    }
    for (const a of [0.4, 2.3, 3.6, 5.2]) rock(P.x + Math.cos(a) * (P.r + 0.9), P.z + Math.sin(a) * (P.r + 0.9), 1.9, 1.2, 1.5, a, 0);
    // the duck house on its post
    const hx = P.x + 2.6, hz = P.z - 1.8;
    K.box(hx, 0.6, hz, 0.4, 2.8, 0.4, DWOOD); K.box(hx, 2.1, hz, 2.6, 0.2, 2.2, WOOD); K.box(hx, 2.9, hz, 1.9, 1.4, 1.6, 0xfdf6ea); K.box(hx, 2.75, hz + 0.82, 0.7, 0.9, 0.06, 0x3a2a22);
    round('pyr', RED, hx, 3.6, hz, 2.5, 1.1, { rz2: 2.2, cell: CELL.SHINGLE });
    solidAt(hx, hz, 0.6, 0.6, 4.6, -P.d);
}
// ----- Paw Plaza: paving from kerb to kerb, a ring of stones round the fountain, a paw print in the paving, benches, flowers and trees in
// stone planters, the snack cart, the town's boards -----
function plaza() {
    const E = TW.BLOCK[1][1], s = TW.SPOTS.plaza, c = TW.SPOTS.snackCart;
    flat(-E, -E, E, E, 0.1, 0.1, PAVE, { cell: CELL.PAVERS }); take(-E, -E, E, E);
    ring(0, 0, 8.6, 10.4, 0.13, [0xb89e86, 0xc4aa90], 36, CELL.PAVERS);
    for (const [ox, oz, r] of [[0, 2, 3.3], [-4.5, -1.5, 1.5], [-1.6, -3.9, 1.6], [1.6, -3.9, 1.6], [4.5, -1.5, 1.5]]) round('disc', 0xc98a6a, s.x + ox, 0.13, s.z + oz, r, 1, { cell: CELL.PAVERS });
    benches([[14.5, 0, Math.PI / 2], [-14.5, 0, -Math.PI / 2], [-10, 31, Math.PI], [10, 31, Math.PI]]);
    for (const [x, z, k] of [[-24, -54, 1], [24, -54, 2], [-54, 20, 3], [54, 20, 4], [-30, 54, 5], [30, 54, 6]]) { planter(x, z, 6, 6, 50 + k); tree(x, z, 0.8, 1.4); }
    lampSpots.push([-20, -20, 0.1], [20, -20, 0.1], [-20, 20, 0.1], [20, 20, 0.1]);
    // the snack cart: a striped cart under a canopy
    const cx = c.x + 3.3, K = kitAt(cx, c.z);
    K.box(cx, 2.2, c.z, 3, 2.8, 6.6, 0xfdf6ea, { cell: CELL.PLANKS }); K.box(cx, 3.75, c.z, 3.4, 0.3, 7, 0xd8c4a0, { cell: CELL.PLANKS });
    for (let i = 0; i < 5; i++) K.box(cx - 1.53, 2.2, c.z - 2.64 + i * 1.32, 0.06, 2.8, 0.66, RED);
    for (const sz of [-1, 1]) { put(K, shape('cyl', 0x3a3d42), cx, 0.9, c.z + sz * 2.2, 0.9, 3.3, 0.9, { rz: Math.PI / 2 }); for (const sx of [-1.4, 1.4]) K.box(cx + sx, 5.5, c.z + sz * 3.2, 0.2, 3.6, 0.2, TRIM); }
    for (let i = 0; i < 6; i++) K.box(cx, 7.4, c.z - 3.25 + i * 1.3, 4.2, 0.24, 1.3, i % 2 ? 0xffffff : RED);
    for (const [oz, col] of [[-2, 0xffc83a], [-0.6, 0xff9ab8], [0.8, 0x8a5a34], [2.1, 0xfff0d0]]) round('cyl', col, cx, 3.9, c.z + oz, 0.5, 0.7, { kit: K });
    label('SNACKS', 4.6, cx - 1.6, 2.2, c.z, -1, 0, '#b03a30');
    solid(cx - 1.7, 0, c.z - 3.5, cx + 1.7, 7.6, c.z + 3.5);
    // the boards: the town's four leaderboards down the east side, the three hunts down the west
    sheet(LEADERBOARDS.map((l) => 'lb_' + l.id), 512, 512, 2); sheet(Object.keys(HUNTS).map((h) => 'h_' + h), 512, 384, 2);
    LEADERBOARDS.forEach((l, i) => boardAt('lb_' + l.id, E - 5.5, -48 + i * 13, -Math.PI / 2, 10, 10, 7.3));
    Object.keys(HUNTS).forEach((h, i) => boardAt('h_' + h, -E + 5.5, -40 + i * 13, Math.PI / 2, 10, 7.5, 6.6));
}
// ----- Market Lane: the paved lane in front of the shops, the Puppy School's yard behind it (hoops, a tunnel, cones, a podium) -----
function cone(x, z) { const K = detAt(x, z); K.box(x, 0.11, z, 1.2, 0.12, 1.2, 0xff7a2a); put(K, shape('cone', 0xff7a2a), x, 0.9, z, 0.5, 1.5, 0.5); put(K, shape('tube', 0xffffff), x, 0.85, z, 0.31, 0.26, 0.31); }
function market() {
    flat(92, -23, 208, -8.5, 0.1, 0.1, PAVE, { cell: CELL.PAVERS }); take(92, -23, 208, -8.5);
    benches([[121, -10.6, 0], [173, -10.6, 0]]);
    planter(97, -10.6, 5, 2.6, 61); planter(147, -10.6, 5, 2.6, 62); planter(199, -10.6, 5, 2.6, 63);
    lampSpots.push([134, -9.6, 0.1], [160, -9.6, 0.1]);
    // crates and a barrel outside The Treat Jar
    box(104, 1.1, -21.8, 2.4, 1.4, 1.6, WOOD, { cell: CELL.PLANKS }); box(104, 2.25, -21.8, 2, 0.9, 1.3, 0xc8a070, { cell: CELL.PLANKS, ry: 0.2 }); solidAt(104, -21.8, 2.4, 1.6, 2.3, 0.4);
    const k = TW.building('school'), s = TW.SPOTS.training, x0 = k.x - 32, x1 = k.x + 32, z0 = 2, z1 = k.z - k.d / 2, F = { h: 2, col: 0xf6f1e6 };
    flat(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.3, 0.045, 0.045, 0xe6d6ae, { cell: CELL.SAND }); take(x0, z0, x1, z1);
    fence(x0, z0, k.x - 7, z0, F); fence(k.x + 7, z0, x1, z0, F); fence(x0, z1, k.x - 7.8, z1, F); fence(k.x + 7.8, z1, x1, z1, F);
    for (const x of [x0, x1]) { fence(x, z0, x, z0 + 15, F); fence(x, z0 + 25, x, z1, F); }
    // the gate: the school's name over it
    for (const sx of [-1, 1]) { box(k.x + sx * 7, 4.8, z0, 0.8, 9.6, 0.8, TRIM); solidAt(k.x + sx * 7, z0, 0.9, 0.9, 9.6); }
    box(k.x, 8.2, z0, 14.6, 2.8, 0.4, 0xe08a3a, { cell: CELL.PLANKS });
    label('PUPPY SCHOOL', 12, k.x, 8.2, z0 - 0.25, 0, -1); label('PUPPY SCHOOL', 12, k.x, 8.2, z0 + 0.25, 0, 1);
    for (let i = 0; i < 3; i++) hoop(k.x - 22, z0 + 8 + i * 10, true, [RED, 0xffc83a, 0x3a7ad8][i]);
    tunnel(k.x + 20, z0 + 12, false, 9, 0x3a7ad8);
    for (let i = 0; i < 6; i++) cone(k.x - 14 + i * 5.6, z0 + 20 + (i % 2) * 2);
    round('cyl', 0x3a7ad8, k.x, 0.045, z0 + 10, 2.4, 1.1); round('disc', 0xffd24a, k.x, 1.16, z0 + 10, 1.5, 1); solidAt(k.x, z0 + 10, 4.2, 4.2, 1.15);
    jump(k.x + 16, s.z - 1, false, 0x3aa87a); jump(k.x - 13, s.z + 2, false, RED);
    // a seesaw
    box(k.x + 24, 0.7, s.z - 2, 1, 1, 2.2, 0x3a7ad8); box(k.x + 24, 1.35, s.z - 2, 7, 0.3, 1.8, 0xffc83a, { rz: 0.16, cell: CELL.PLANKS }); solidAt(k.x + 24, s.z - 2, 6.6, 1.8, 1.2);
    benches([[x0 + 3.2, s.z - 2, -Math.PI / 2]]);
}


// ----- Breezy Hill: real ground you walk up (shared/town.js hillY), lawn like the rest of town, a path to the top, a bench up there, a
// windsock, wild flowers on its slopes -----
function hill() {
    const H = TW.HILL, T0 = H.top, a = Math.floor((T0.x - H.r1 - 3) / 4) * 4, b = Math.floor((T0.z - H.r1 - 3) / 4) * 4, n = Math.ceil((H.r1 * 2 + 10) / 4);
    terrain(range(a, a + n * 4, 4), range(b, b + n * 4, 4), (x, z) => TW.hillY(x, z) + 0.02, 0xffffff, CELL.GRASS, (x, z) => Math.hypot(x - T0.x, z - T0.z) > H.r1 + 3);
    const way = [[146, -101.6], [147, -112], [150, -124], [154, -137], [157, -148], [159.4, -154]];
    ribbon(way, 3.6, DIRTC, CELL.DIRT);
    for (let i = 1; i < way.length; i++) keepL.push([...way[i - 1], ...way[i], 2.6]);
    keepC.push([T0.x, T0.z, 11]);
    benches([[T0.x, T0.z - 6.4, Math.PI, T0.y]]);
    const px = T0.x + 5.6, pz = T0.z + 3.4;
    box(px, T0.y + 4.5, pz, 0.3, 9, 0.3, TRIM); solid(px - 0.3, T0.y, pz - 0.3, px + 0.3, T0.y + 9, pz + 0.3);
    for (let i = 0; i < 5; i++) box(px + 0.85 + i * 1.05, T0.y + 8.3 - i * 0.12, pz, 1.06, 1.15 - i * 0.17, 1.15 - i * 0.17, i % 2 ? 0xffffff : 0xff7a2a);
    signPost('BREEZY HILL', 154, -107, 0, 1, 8, 3.4);
    for (const [x, z, k] of [[140, -140, 1], [176, -138, 2], [182, -168, 3], [150, -184, 4], [132, -168, 5], [168, -122, 6], [188, -150, 7]]) flowers(x, z, 8, 8, 400 + k, { bare: true, k: 0.22 });
}
// ----- Sunny Acres Farm: the track and the gate, the yard's fence, an orchard, the vegetable patch, the hen run, bales and a cart -----
function farm() {
    const g = TW.SPOTS.farmGate, fb = TW.building('farm'), co = TW.building('coop'), TIM = { col: 0xa8865a }, LG = { cell: CELL.LOGS }, PL = { cell: CELL.PLANKS }, r = rng(31);
    path([[g.x, 90.2], [g.x, g.z + 22], [fb.pad.x + 2, fb.pad.z]], 5, 0.05, DIRTC, CELL.DIRT);
    // the gate: two tall posts, the farm's name hanging between them; the yard's fence either side and down the road
    for (const sx of [-1, 1]) { box(g.x + sx * 4.8, 5, g.z, 0.9, 10, 0.9, WOOD, LG); solidAt(g.x + sx * 4.8, g.z, 1, 1, 10); }
    box(g.x, 9.6, g.z, 10.6, 0.8, 0.8, WOOD, LG); box(g.x, 7.6, g.z, 8.6, 2.4, 0.3, CREAM, PL);
    label('SUNNY ACRES', 8, g.x, 7.6, g.z - 0.2, 0, -1, '#a03a30'); label('SUNNY ACRES', 8, g.x, 7.6, g.z + 0.2, 0, 1, '#a03a30');
    fence(-206, g.z, g.x - 5.3, g.z, TIM); fence(g.x + 5.3, g.z, -94, g.z, TIM); fence(-94, g.z, -94, 205, TIM);
    // the orchard: apple trees in two rows, crates of apples
    for (const [x, z] of [[-192, 100], [-178, 100], [-164, 100], [-150, 100], [-198, 114], [-170, 114], [-156, 114]]) {
        tree(x, z, 0.82);
        for (let i = 0; i < 8; i++) { const a = r() * 6.28, e = r() * 1.1 - 0.7, rr = 3.85; dbox(x + Math.cos(a) * Math.cos(e) * rr, 7.05 + Math.sin(e) * rr * 0.85, z + Math.sin(a) * Math.cos(e) * rr, 0.6, 0.6, 0.6, RED); }
    }
    box(-179.5, 0.7, 119.5, 2.6, 1.4, 2, WOOD, PL); solidAt(-179.5, 119.5, 2.6, 2, 1.4, 0, { noStep: true });
    for (const [ox, oz] of [[-0.7, -0.4], [0, 0.3], [0.7, -0.3], [-0.2, -0.5], [0.5, 0.5]]) dbox(-179.5 + ox, 1.6, 119.5 + oz, 0.55, 0.55, 0.55, RED);
    // the vegetable patch: a low fence round it (a gap on the west), rows of earth with something different growing in each, a scarecrow
    const vx0 = -124, vx1 = -98, vz0 = 136, vz1 = 158, LOWF = { h: 1.6, col: 0xa8865a };
    fence(vx0, vz0, vx1, vz0, LOWF); fence(vx1, vz0, vx1, vz1, LOWF); fence(vx0, vz1, vx1, vz1, LOWF); fence(vx0, vz0, vx0, vz0 + 8, LOWF); fence(vx0, vz0 + 14, vx0, vz1, LOWF);
    flat(vx0 + 0.5, vz0 + 0.5, vx1 - 0.5, vz1 - 0.5, 0.1, 0.1, SOIL, { cell: CELL.DIRT }); take(vx0, vz0, vx1, vz1);
    for (let i = 0; i < 5; i++) {
        const z = vz0 + 3 + i * 4;
        box((vx0 + vx1) / 2, 0.3, z, vx1 - vx0 - 4, 0.4, 1.8, shade(SOIL, 0.85), { cell: CELL.DIRT });
        for (let x = vx0 + 3.4; x < vx1 - 3; x += 2.4) {
            if (i === 2 && Math.abs(x + 111) < 1.6) continue;
            if (i === 0) { dbox(x, 0.9, z, 0.5, 0.8, 0.5, 0x5aa84a); dbox(x, 0.56, z, 0.34, 0.2, 0.34, 0xf08a2a); }
            else if (i === 1) dbox(x, 0.95, z, 1.3, 1, 1.3, 0x8ac86a, { soft: true });
            else if (i === 2) { dbox(x, 1.05, z, 1.6, 1.2, 1.6, 0xf08a2a, { soft: true }); dbox(x, 1.75, z, 0.2, 0.3, 0.2, 0x5a8a3a); }
            else if (i === 3) { dbox(x, 1.6, z, 0.12, 2.4, 0.12, WOOD); dbox(x, 1.5, z, 1, 1.1, 1, 0x4f9440, { soft: true }); for (const [ox, oy] of [[0.5, 0.2], [-0.4, -0.1], [0.1, 0.5]]) dbox(x + ox, 1.5 + oy, z + 0.45, 0.32, 0.32, 0.32, RED); }
            else { dbox(x, 1.9, z, 0.14, 3, 0.14, 0x5a8a3a); dbox(x, 3.4, z - 0.12, 1.1, 1.1, 0.16, 0xffd23a); dbox(x, 3.4, z - 0.22, 0.5, 0.5, 0.1, 0x6a4a30); }
        }
    }
    box(-111, 2.5, vz0 + 11, 0.3, 4.6, 0.3, DWOOD); box(-111, 3.7, vz0 + 11, 3.8, 0.3, 0.3, DWOOD); box(-111, 3.4, vz0 + 11, 1.5, 1.7, 0.8, 0xd8483a, { cell: CELL.CARPET });
    box(-111, 4.9, vz0 + 11, 1.1, 1.1, 1.1, 0xf0d8a0, { soft: true }); round('cone', STRAWC, -111, 5.3, vz0 + 11, 1.2, 1.2); solidAt(-111, vz0 + 11, 0.9, 0.9, 5.6);
    // the hen run by the coop: wire on posts, straw underfoot, a hatch and a ramp, a feeder
    const rx0 = co.x - co.w / 2 - 15, rx1 = co.x - co.w / 2 - 0.3, rz0 = co.z - 5, rz1 = co.z + 7, WIRE = { h: 3, col: 0xb8b4a8 };
    flat(rx0, rz0, rx1, rz1, 0.08, 0.08, STRAWC, { cell: CELL.STRAW }); take(rx0, rz0, rx1, rz1);
    fence(rx0, rz0, rx1, rz0, WIRE); fence(rx0, rz0, rx0, rz1, WIRE); fence(rx0, rz1, rx1, rz1, WIRE);
    box(co.x - co.w / 2 - 0.1, 1.9, co.z + 1, 0.2, 1.8, 1.6, 0x3a2a22); box(co.x - co.w / 2 - 1.7, 0.75, co.z + 1, 3.4, 0.2, 1.4, WOOD, { rz: 0.42, cell: CELL.PLANKS });
    round('cyl', RED, rx0 + 4, 0.08, rz0 + 5, 0.9, 0.5); round('cyl', 0xe0c070, rx0 + 4, 0.5, rz0 + 5, 0.7, 0.14); round('cone', RED, rx0 + 4, 0.6, rz0 + 5, 0.5, 0.9);
    // by the barn: bales, a trough, a hay cart; a bale out in the corner of the yard
    const bz = fb.z + fb.d / 2 + 1.5;
    bale(fb.x - 3, 0, bz, true); bale(fb.x + 1.6, 0, bz, true); bale(fb.x - 0.7, 2.2, bz, true); solid(fb.x - 5.1, 0, bz - 1.3, fb.x + 3.7, 2.2, bz + 1.3); solid(fb.x - 2.8, 2.2, bz - 1.3, fb.x + 1.4, 4.4, bz + 1.3);
    bale(-201.5, 0, 136, true); solid(-203.6, 0, 134.7, -199.4, 2.2, 137.3);
    box(-136, 0.8, 168, 5, 1.6, 2, WOOD, PL); box(-136, 1.45, 168, 4.4, 0.34, 1.4, WATERC); solidAt(-136, 168, 5, 2, 1.6, 0, { noStep: true });
    const cx = -147, cz = 172, K = kitAt(cx, cz);
    K.box(cx, 2.1, cz, 6.4, 0.4, 3.4, WOOD, PL); for (const sz of [-1, 1]) K.box(cx, 2.9, cz + sz * 1.6, 6.4, 1.3, 0.25, WOOD, PL); K.box(cx - 3.1, 2.9, cz, 0.25, 1.3, 3.4, WOOD, PL);
    K.box(cx, 3.2, cz, 5.6, 1.6, 2.8, STRAWC, { soft: true, cell: CELL.STRAW });
    for (const sz of [-1, 1]) { put(K, shape('cyl', DWOOD), cx - 0.6, 1.5, cz + sz * 1.95, 1.5, 0.4, 1.5, { rx: Math.PI / 2 }); put(K, shape('cyl', 0xc8a070), cx - 0.6, 1.5, cz + sz * 2.02, 0.5, 0.42, 0.5, { rx: Math.PI / 2 }); K.box(cx + 4.6, 1.5, cz + sz * 1.2, 3.4, 0.25, 0.25, WOOD, { rz: -0.22 }); }
    solidAt(cx, cz, 6.6, 4.4, 4);
}
// ----- Pinecone Camp: the way in, the campfire (lit: brighter after dark) and its log seats, the hammock, tents, firs, lanterns -----
function tent(x, z, alongX, col, flip) {
    const K = kitAt(x, z), e0 = flip ? -1 : 1, L = 4.2, Wd = 3.6, Hh = 5.2, P = (a, b, y) => (alongX ? [x + a, y, z + b] : [x + b, y, z + a]), C = { cell: CELL.CARPET }, dir = (a, b, y) => (alongX ? [a, y, b] : [b, y, a]);
    for (const sd of [-1, 1]) K.faceTo(P(-L, sd * Wd, 0), P(L, sd * Wd, 0), P(L, 0, Hh), P(-L, 0, Hh), dir(0, sd, 0.7), col, C);
    for (const e of [-1, 1]) K.faceTo(P(e * L, -Wd, 0), P(e * L, Wd, 0), P(e * L, 0, Hh), P(e * L, 0, Hh), dir(e, 0, 0), shade(col, 0.86), C);
    K.faceTo(P(e0 * (L + 0.04), -1.3, 0), P(e0 * (L + 0.04), 1.3, 0), P(e0 * (L + 0.04), 0, 3.7), P(e0 * (L + 0.04), 0, 3.7), dir(e0, 0, 0), 0x3a3028);
    const pa = P(L + 0.5, 0, 0), pb = P(-L - 0.5, 0, 0);
    K.box((pa[0] + pb[0]) / 2, Hh + 0.05, (pa[2] + pb[2]) / 2, alongX ? 2 * L + 1 : 0.2, 0.2, alongX ? 0.2 : 2 * L + 1, DWOOD);
    solidAt(x, z, alongX ? 2 * L : 2 * Wd - 1.6, alongX ? 2 * Wd - 1.6 : 2 * L, Hh * 0.85);
}
function camp() {
    const f = TW.SPOTS.campfire, hm = TW.SPOTS.campBlanket, lodge = TW.building('camp'), pz = lodge.pad.z, LG = { cell: CELL.LOGS }, PL = { cell: CELL.PLANKS }, r = rng(53);
    path([[90.2, pz], [lodge.pad.x + 1.5, pz]], 4.4, 0.05, DIRTC, CELL.DIRT); path([[f.x, pz], [f.x, f.z - 5]], 4, 0.05, DIRTC, CELL.DIRT);
    for (const sz of [-1, 1]) { box(97, 4.7, pz + sz * 4.8, 0.9, 9.4, 0.9, WOOD, LG); solidAt(97, pz + sz * 4.8, 1, 1, 9.4); }
    box(97, 9, pz, 0.8, 0.8, 10.6, WOOD, LG); box(97, 7.1, pz, 0.3, 2.3, 8.6, 0x3a6a4a, PL);
    label('PINECONE CAMP', 8, 96.8, 7.1, pz, -1, 0); label('PINECONE CAMP', 8, 97.2, 7.1, pz, 1, 0);
    // the campfire: a ring of stones, crossed logs, the fire; logs to sit on round it
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; box(f.x + Math.cos(a) * 3, 0.45, f.z + Math.sin(a) * 3, 1.3, 0.9, 1.3, 0x8f897d, { soft: true, cell: CELL.ROCK }); }
    box(f.x, 0.5, f.z, 3, 0.5, 0.7, 0x4e3220, { ry: 0.6 }); box(f.x, 0.5, f.z, 3, 0.5, 0.7, 0x4e3220, { ry: -0.6 });
    box(f.x, 1.3, f.z, 1.2, 1.4, 1.2, 0xff8a2a, { glow: 2 }); box(f.x, 2.2, f.z, 0.7, 0.9, 0.7, 0xffc84a, { glow: 2 }); box(f.x + 0.5, 1.1, f.z - 0.4, 0.6, 1, 0.6, 0xffb03a, { glow: 2 });
    solidAt(f.x, f.z, 3.2, 3.2, 3);
    for (const [ox, oz, ax] of [[-7.4, 0, false], [7.4, 0, false], [0, 7.4, true]]) { put(kitAt(f.x + ox, f.z + oz), shape('cyl', 0x8a6644), f.x + ox, 0.75, f.z + oz, 0.75, 5, 0.75, ax ? { rz: Math.PI / 2, cell: CELL.LOGS } : { rx: Math.PI / 2, cell: CELL.LOGS }); solidAt(f.x + ox, f.z + oz, ax ? 5 : 1.5, ax ? 1.5 : 5, 1.2); }
    // the hammock between two posts
    for (const sx of [-1, 1]) { box(hm.x + sx * 4.8, 3.2, hm.z, 0.6, 6.4, 0.6, WOOD, LG); solidAt(hm.x + sx * 4.8, hm.z, 0.7, 0.7, 6.4); box(hm.x + sx * 3.95, 3.3, hm.z, 2.3, 0.12, 0.12, 0xe8e0d0, { rz: sx * 0.95 }); }
    box(hm.x, 2.1, hm.z, 6.6, 0.4, 2.6, 0xfdf6ea, { soft: true, cell: CELL.CARPET }); for (const o of [-2, 0, 2]) box(hm.x + o, 2.12, hm.z, 0.7, 0.42, 2.5, RED, { soft: true });
    solid(hm.x - 3.3, 1.5, hm.z - 1.3, hm.x + 3.3, 2.5, hm.z + 1.3);
    tent(110, 146, true, 0xf08a2a); tent(116, 190, true, 0x3aa8a0); tent(178, 158, true, 0xf2c84a, true);
    // a picnic table, a canoe on trestles by the lodge, a pile of firewood
    box(128, 2.6, 133, 6, 0.3, 2.8, WOOD, PL); for (const sz of [-1, 1]) { box(128, 1.5, 133 + sz * 2.2, 6, 0.25, 1, WOOD, PL); for (const sx of [-1, 1]) box(128 + sx * 2.4, 1.3, 133 + sz * 1.1, 0.3, 2.6, 0.3, DWOOD, { rx: -sz * 0.5 }); }
    solidAt(128, 133, 6, 5.4, 2.7);
    const cz = lodge.z + lodge.d / 2 + 3;
    for (const sx of [-1, 1]) box(lodge.x + sx * 3, 0.9, cz, 0.4, 1.8, 2.4, DWOOD);
    box(lodge.x, 2.5, cz, 10, 1.4, 2, RED, { soft: true }); box(lodge.x, 3.1, cz, 7.6, 0.3, 1.2, 0x5a2a22); solidAt(lodge.x, cz, 9.6, 2.4, 3.2);
    const wz = lodge.z - lodge.d / 2 - 2;
    box(lodge.x + 3, 1.2, wz, 6, 2.4, 1.8, 0x9a7650, { cell: CELL.LOGS }); solidAt(lodge.x + 3, wz, 6, 1.8, 2.4);
    lanternPost(f.x - 5, pz + 4); lanternPost(hm.x + 7, hm.z - 5); lanternPost(lodge.pad.x - 2, pz - 4.5);
    // firs round the camp
    for (let n = 14, i = 0; i < 200 && n > 0; i++) { const x = 94 + r() * 112, z = 94 + r() * 112; if (!roomAt(x, z, 3.6) || firs.some((t) => Math.hypot(t[0] - x, t[1] - z) < 11)) continue; firs.push([x, z]); fir(x, z, 0.9 + r() * 0.5); n--; }
}
const firs = [];
// ----- Seashell Beach: the sand (flat, then sloping down into the cove and all along the shore: shared/town.js shoreDepth), the pier, palms
// and beach grass, parasols and towels, a sandcastle, a rowing boat; out at sea a sailing boat and buoys -----
function parasol(x, z, col) {
    box(x, 3.5, z, 0.24, 7, 0.24, TRIM); round('cone', col, x, 6, z, 4.2, 1.5); round('cone', 0xffffff, x, 6.75, z, 2.1, 0.78); round('ball', col, x, 7.4, z, 0.3, 0.6);
    solidAt(x, z, 0.5, 0.5, 7);
}
function towel(x, z, alongX, col) { box(x, 0.09, z, alongX ? 5 : 2.6, 0.08, alongX ? 2.6 : 5, col, { cell: CELL.CARPET }); for (const o of [-1.5, 1.5]) dbox(x + (alongX ? o : 0), 0.135, z + (alongX ? 0 : o), alongX ? 0.6 : 2.6, 0.01, alongX ? 2.6 : 0.6, 0xffffff); }
function beach() {
    const B = TW.BEACH, P = TW.PIER, pw = P.w / 2, c0 = new T.Color(SANDC), c1 = new T.Color(0xc4ae80), PL = { cell: CELL.PLANKS }, r = rng(91);
    const sandY = (x, z) => 0.05 - TW.shoreDepth(x, z), sandC = (x, z, y) => tcol.copy(c0).lerp(c1, Math.max(0, Math.min(1, (0.03 - y) / 0.4))).getHex();
    const zs = [...range(188, 216, 4), 217.5, 218.5, 220, 222.5, 225, 228, 232];
    flat(B.x0, B.z0 - 0.5, B.x1, 188.3, 0.05, 0.05, SANDC, { cell: CELL.SAND });
    terrain(range(B.x0, B.x1, 4), zs, sandY, sandC, CELL.SAND);
    for (const [a, b] of [[-262, B.x0], [B.x1, 262]]) terrain(range(a, b, 25.25), zs.slice(zs.indexOf(217.5)), sandY, sandC, CELL.SAND);
    take(B.x0, B.z0, B.x1, B.z1);
    signPost('SEASHELL BEACH', 15, B.z0 + 2.5, 0, -1, 10, 3.6, { col: 0x2f8fa8 });
    // the pier: a plank deck on posts, rails down both sides and across its end, a step up, a lamp at the end
    for (let z = P.z0; z < P.z1 - 0.01; z += 11) {
        const l = Math.min(11, P.z1 - z);
        box(P.x, P.h - 0.2, z + l / 2, P.w, 0.4, l, 0xb89468, PL); box(P.x, P.h - 0.6, z + l / 2, P.w - 0.6, 0.4, 0.6, DWOOD);
        for (const sx of [-1, 1]) { const px = P.x + sx * (pw - 0.5), yb = TW.groundY(px, z + l / 2) - 1.4; box(px, (P.h - 0.4 + yb) / 2, z + l / 2, 0.8, P.h - 0.4 - yb, 0.8, DWOOD); }
    }
    for (const sx of [-1, 1]) {
        const px = P.x + sx * (pw - 0.2);
        for (let z = P.z0 + 2; z <= P.z1; z += 5.3) box(px, P.h + 1.3, Math.min(z, P.z1 - 0.2), 0.36, 2.6, 0.36, 0xd8c8a8);
        for (const y of [1.3, 2.5]) for (const [z0, z1] of [[P.z0 + 2, 200], [200, P.z1]]) box(px, P.h + y, (z0 + z1) / 2, 0.24, 0.26, z1 - z0, 0xd8c8a8);
        solid(px - 0.2, P.h, P.z0 + 2, px + 0.2, P.h + 2.6, P.z1);
    }
    for (const y of [1.3, 2.5]) box(P.x, P.h + y, P.z1 - 0.2, P.w, 0.26, 0.24, 0xd8c8a8);
    solid(P.x - pw, P.h, P.z1 - 0.4, P.x + pw, P.h + 2.6, P.z1);
    box(P.x, 0.3, P.z0 - 1, P.w - 1, 0.6, 2, 0xb89468, PL); solid(P.x - pw + 0.5, 0, P.z0 - 2, P.x + pw - 0.5, 0.6, P.z0);
    lampSpots.push([P.x - pw + 0.9, P.z1 - 1.4, P.h]);
    // palms along the top of the beach and down its sides, tufts of beach grass
    for (const [x, z, hh, k] of [[-54, 98, 13, 1], [-22, 97.5, 15, 2], [24, 98, 14, 3], [50, 99, 13, 4], [56, 124, 15, 5], [-56, 136, 14, 6], [56, 160, 13, 7], [-56, 162, 15, 8], [-13, 99, 12, 9]]) palm(x, z, hh, 1.2 + (k % 3) * 0.7, 700 + k);
    for (let i = 0; i < 46; i++) {
        const k = i % 3, x = k === 0 ? B.x0 + 2 + r() * (B.x1 - B.x0 - 4) : (k === 1 ? B.x0 : B.x1 - 5) + r() * 5, z = k === 0 ? B.z0 + r() * 5 : B.z0 + r() * 86;
        if (Math.abs(x) < 7 && z < 110 || keepC.some((c) => Math.hypot(x - c[0], z - c[1]) < c[2]) || keepL.some((l) => segD(x, z, l) < l[4] - 2)) continue;
        tuft(x, z, 800 + i);
    }
    // parasols and towels, a sandcastle, a rowing boat pulled up
    parasol(-40, 150, RED); towel(-36, 153, false, 0xffd86a); towel(-44.5, 153.5, false, 0x8ad0f0);
    parasol(-18, 139, 0x3a7ad8); towel(-22, 142, true, 0xff9ab8);
    parasol(42, 147, 0xffc83a); towel(46, 150, false, 0x8ad0f0);
    parasol(-27, 185, 0x3aa8a0); towel(-31, 187.5, true, 0xffd86a);
    parasol(21, 183, 0xff8ab0); towel(17, 186, true, 0xb8e08a);
    const sx = 11, sz = 160, sc = 0xdcc692;
    box(sx, 0.6, sz, 3.4, 1.1, 3.4, sc, { soft: true, cell: CELL.SAND }); box(sx, 1.5, sz, 1.8, 1.2, 1.8, sc, { cell: CELL.SAND });
    for (const [ox, oz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) { round('cyl', sc, sx + ox, 0.05, sz + oz, 0.6, 1.9, { cell: CELL.SAND }); round('cone', sc, sx + ox, 1.95, sz + oz, 0.7, 0.8, { cell: CELL.SAND }); }
    box(sx, 2.8, sz, 0.1, 1.6, 0.1, DWOOD); box(sx + 0.45, 3.3, sz, 0.8, 0.5, 0.06, RED); solidAt(sx, sz, 3.6, 3.6, 1.2);
    const bx = -47, bz = 169, K = kitAt(bx, bz);
    K.box(bx, 1, bz, 8, 1.7, 3.2, 0x3a7ad8, { soft: true, ry: 0.3 }); K.box(bx, 1.75, bz, 6.6, 0.3, 2.3, 0x8a6644, { ry: 0.3, cell: CELL.PLANKS }); K.box(bx, 1.95, bz, 7.6, 0.2, 3, 0xffffff, { ry: 0.3 });
    K.box(bx + 1, 2.2, bz - 2.2, 6.4, 0.18, 0.4, 0xc8a070, { ry: 0.5 });
    solidAt(bx, bz, 7.6, 4.4, 2);
    // out at sea: a sailing boat, buoys, rocks (nobody gets out there: nothing solid)
    const sb = kitAt(-130, 345);
    sb.box(-130, 0.6, 345, 16, 2.2, 5, 0xfdf6ea, { soft: true, ry: 0.5 }); sb.box(-130, 9, 345, 0.4, 16, 0.4, DWOOD);
    for (const sd of [-1, 1]) sb.faceTo([-130, 2.4, 345], [-130 + sd * 6.6, 2.4, 345 - sd * 3.6], [-130, 16.6, 345], [-130, 16.6, 345], [0.5, 0, 1], sd > 0 ? 0xffffff : RED);
    for (const sd of [-1, 1]) sb.faceTo([-130, 2.4, 345], [-130 + sd * 6.6, 2.4, 345 - sd * 3.6], [-130, 16.6, 345], [-130, 16.6, 345], [-0.5, 0, -1], sd > 0 ? 0xffffff : RED);
    for (const [x, z] of [[-34, 252], [28, 266], [84, 248], [-96, 258]]) { round('cyl', RED, x, TW.SEA_Y - 0.4, z, 0.9, 1.8); round('cone', 0xffffff, x, TW.SEA_Y + 1.4, z, 0.9, 1.4); }
    for (const [x, z, s] of [[120, 262, 7], [128, 270, 5], [112, 272, 4], [-180, 280, 8], [-170, 290, 5]]) box(x, TW.SEA_Y + s * 0.1, z, s, s * 0.7, s * 0.85, ROCKC, { soft: true, cell: CELL.ROCK, ry: x });
}
// ----- the town's edge: a tall clipped hedge on three sides (the solids in shared/town.js keep you in); the south is the shore. The north
// hedge has its gap for the road (the gate) -----
function edge() {
    const R = TW.TOWN_R + 2, G = TW.TOWN_GATE;
    const run = (x0, z0, x1, z1) => {
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 25), ax = Math.abs(x1 - x0) > 1;
        for (let k = 0; k < n; k++) {
            const x = x0 + (x1 - x0) * (k + 0.5) / n, z = z0 + (z1 - z0) * (k + 0.5) / n, l = L / n, hh = 6 + (k * 5 % 3) * 0.35;
            box(x, hh / 2, z, ax ? l : 3.6, hh, ax ? 3.6 : l, HEDGE, { cell: CELL.LEAF }); box(x, hh, z, ax ? l : 4, 1.8, ax ? 4 : l, LEAF, { soft: true, cell: CELL.LEAF });
        }
    };
    run(-R - 1.8, -R, G.x0, -R); run(G.x1, -R, R + 1.8, -R); run(-R, -R, -R, 217); run(R, -R, R, 217);
}

// ----- the instanced things: the leafy trees (round town, behind the hedge, on the hills), the lamp posts -----
// a leafy round tree: a trunk, a crown of soft clumps (lighter where the sun falls, deeper underneath). lod 2: three clumps (about 130
// triangles), 1: one clump (90), 0: one clump of few faces (30: the hills')
function treeGeo(lod) {
    const k = new Kit({ glow: true }), A = new T.Color(0x72b34c), B = new T.Color(0x3f7e36), c = new T.Color();
    tm.makeTranslation(0, 2.8, 0); k.addGeo(tint(new T.CylinderGeometry(0.45, 0.8, 5.6, lod > 1 ? 7 : 5, 1, true).toNonIndexed(), 0x7a5a3c), tm);
    const clump = (x, y, z, r, sy, det) => {
        const g = new T.IcosahedronGeometry(1, det), p = g.attributes.position, nrm = g.attributes.normal, col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const px = p.getX(i), py = p.getY(i), pz = p.getZ(i), d = 1 + 0.13 * Math.sin(px * 5.1 + py * 3.3 + x) * Math.cos(pz * 4.7 + py * 2.1);
            nrm.setXYZ(i, px, py, pz); p.setXYZ(i, px * d, py * d, pz * d);
            c.copy(B).lerp(A, Math.max(0, Math.min(1, py * 0.55 + 0.5 + 0.2 * Math.sin(px * 7 + pz * 5))));
            col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        g.setAttribute('color', new T.BufferAttribute(col, 3));
        tm.compose(tp.set(x, y, z), tq.identity(), ts.set(r, r * sy, r)); k.addGeo(g, tm);
    };
    if (lod < 2) clump(0, 8.8, 0, 4.4, 0.9, lod);
    else { clump(0, 8.6, 0, 4.3, 0.85, 1); clump(2.3, 10.5, 0.9, 2.9, 0.9, 0); clump(-2.4, 7.3, -1.3, 2.7, 0.85, 0); }
    return k.geometry();
}
let treeSpots = [];
const treeList = [], lampSpots = [], TINTS = [0xffffff, 0xf2ffd6, 0xdcf2cc, 0xfff6cc, 0xe4ffe2, 0xd4e8c0];
// a tree at (x, z), s big, standing on y0 (the ground there, when it isn't given)
const tree = (x, z, s, y0) => treeList.push([x, z, s, y0, 0]);
const footY = (x, z) => (Math.abs(x) < TW.TOWN_R + 6 && Math.abs(z) < TW.TOWN_R + 6 ? TW.groundY(x, z) : groundAt(x, z));
function trees(group) {
    const r = rng(77), B = TW.BEACH;
    for (const [x, z] of lampSpots) keepC.push([x, z, 2]);
    const ok = (x, z, rad) => roomAt(x, z, rad) && !(x > B.x0 - 3 && x < B.x1 + 3 && z > B.z0 - 3) && !treeList.some((t) => Math.hypot(t[0] - x, t[1] - z) < 10) && !firs.some((t) => Math.hypot(t[0] - x, t[1] - z) < 9);
    // along the streets, at the blocks' edges
    for (const v of TW.ROAD_LINES) for (let t = -194; t <= 194; t += 27) for (const sd of [-1, 1]) {
        const o = v + sd * 19.5;
        if (TW.ROAD_LINES.some((u) => Math.abs(t - u) < 24)) continue;
        if (ok(o, t, 2.8)) tree(o, t, 0.8 + r() * 0.14);
        if (ok(t, o, 2.8)) tree(t, o, 0.8 + r() * 0.14);
    }
    // scattered over the grass of each block
    const scatter = (x0, z0, x1, z1, n, s0, s1) => { for (let i = 0; i < n * 10 && n > 0; i++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (!ok(x, z, 3.4)) continue; tree(x, z, s0 + r() * (s1 - s0)); n--; } };
    scatter(-208, -208, -92, -92, 12, 0.95, 1.4); scatter(-58, -208, 58, -92, 14, 1, 1.5); scatter(92, -208, 208, -92, 14, 0.9, 1.3);
    scatter(-208, -58, -92, 58, 9, 0.9, 1.3); scatter(92, -58, 208, 58, 9, 0.9, 1.2); scatter(-208, 92, -92, 208, 7, 0.9, 1.3); scatter(92, 92, 208, 208, 4, 0.9, 1.2);
    // outside town: a belt of trees behind the hedge, the hills covered in them
    for (let i = 0; i < 120; i++) { const t = -255 + r() * 510, d = 236 + r() * 44, k = i % 3, x = k === 0 ? t : k === 1 ? -d : d, z = k === 0 ? -d : t; if (z < 204 && !inCorridor(x, z, 80)) treeList.push([x, z, 0.95 + r() * 0.7, undefined, 1]); }
    for (let i = 0; i < (LOW ? 130 : 240); i++) { const a = r() * Math.PI * 2, d = 285 + r() * 340, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.max(Math.abs(x), Math.abs(z)) > 282 && z < 185 && !inCorridor(x, z, 80)) treeList.push([x, z, 1 + r() * 1.1, undefined, 1]); }
    // instanced in four quarters (each culled on its own), the ones outside town in four more (fewer faces, no shadows)
    const geoN = treeGeo(LOW ? 1 : 2), geoF = treeGeo(0), groups = new Map();
    for (const t of treeList) { const k = (t[4] === 1 ? 'f' : t[4] === 2 ? 'n' : 'q') + (t[0] > 0 ? 1 : 0) + (t[1] > 0 ? 1 : 0); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    for (const [key, g] of groups) {
        const farG = key[0] === 'f', im = new T.InstancedMesh(farG ? geoF : geoN, townMaterial(!farG), g.length);
        g.forEach(([x, z, s, y0], i) => {
            const y = y0 ?? footY(x, z), k = Math.abs(Math.round(x * 13 + z * 7));
            tm.compose(tp.set(x, y, z), tq.setFromAxisAngle(V3_UP, (k * 0.37) % 6.28), ts.set(s, s * (0.92 + (k % 7) * 0.035), s)); im.setMatrixAt(i, tm);
            im.setColorAt(i, tcol.set(TINTS[k % TINTS.length]));
            if (key[0] === 'q') treeSpots.push([x, z, s, y]);
        });
        // (they throw shadows and take none: a shadow falling across so few faces shows every one of them)
        im.castShadow = !LOW && !farG; im.receiveShadow = false; im.computeBoundingSphere();
        group.add(im);
    }
}
const V3_UP = new V3(0, 1, 0);
// wild flowers in the grass and a bush here and there, wherever there's room for them
function meadows() {
    const r = rng(123);
    for (let n = 36, i = 0; i < 700 && n > 0; i++) {
        const x = -206 + r() * 412, z = -206 + r() * 412;
        if (!roomAt(x, z, 4.5) || treeList.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5) || firs.some((t) => Math.hypot(t[0] - x, t[1] - z) < 5)) continue;
        if (n % 4 === 0) bush(x, z, 0.8 + r() * 0.5);
        else flowers(x, z, 5 + r() * 3, 5 + r() * 3, 500 + n, { bare: true, k: 0.3, cols: n % 3 ? PETALS : [0xffffff, 0xffd24a] });
        n--;
    }
}
// a few gulls wheeling over the cove: one small mesh, flown in its shader (nothing to do each frame)
function gulls() {
    const n = 7, pos = [], seed = [], wing = [];
    for (let i = 0; i < n; i++) for (const sd of [-1, 1]) { pos.push(0, 0, 0.6, sd * 2.8, 0, 0.1, 0, 0, -0.8); for (let k = 0; k < 3; k++) { seed.push((i + 0.5) / n); wing.push(k === 1 ? 1 : 0); } }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new T.Float32BufferAttribute(seed, 1)); g.setAttribute('aWing', new T.Float32BufferAttribute(wing, 1));
    g.boundingSphere = new T.Sphere(new V3(10, 36, 262), 110);
    const m = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uNow = CU.uNow; sh.uniforms.uNight = CU.uNight;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; attribute float aWing; uniform float uNow;').replace('#include <begin_vertex>', `
float gp = aSeed * 6.2832, ga = uNow * (0.1 + aSeed * 0.06) + gp * 3.0, gr = 44.0 + 30.0 * sin(gp * 2.3), gc = cos(ga), gs = sin(ga);
float gy = position.y + aWing * (sin(uNow * 5.0 + gp * 7.0) * 1.2 + 0.4);
vec3 transformed = vec3(10.0 + gc * gr, 34.0 + 9.0 * sin(gp * 5.0 + uNow * 0.21), 262.0 + gs * gr * 0.55) + vec3(gc, 0.0, gs) * position.x + vec3(-gs, 0.0, gc) * position.z + vec3(0.0, gy, 0.0);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.45 * uNight;');
    };
    m.customProgramCacheKey = () => 'paw-gulls';
    const mesh = new T.Mesh(g, m);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    return mesh;
}
// a cast-iron street lamp: a base, the post, a lantern with its glass lit at night. Along the roads, and wherever lampSpots says
function lampPosts(group) {
    const k = new Kit({ glow: true });
    k.box(0, 0.4, 0, 0.9, 0.8, 0.9, IRON);
    k.box(0, 4.6, 0, 0.32, 8.4, 0.32, IRON);
    k.box(0, 8.9, 0, 0.55, 0.3, 0.55, IRON);
    k.box(0, 9.7, 0, 0.9, 1.3, 0.9, 0xfff0c8, { glow: 4 });
    k.box(0, 10.5, 0, 1.2, 0.25, 1.2, IRON); k.box(0, 10.85, 0, 0.6, 0.45, 0.6, IRON);
    const R = TW.ROAD_W / 2 + 0.9;
    // (not where the Clover Run comes across)
    for (const v of TW.ROAD_LINES) for (const t of [-180, -140, -100, -20, 20, 100, 140, 180]) for (const sd of [-1, 1]) for (const [x, z] of [[v + sd * R, t], [t, v + sd * R]]) if (!keepL.some((l) => l[4] > 6 && segD(x, z, l) < 5)) lampSpots.push([x, z, 0]);
    const lamps = new T.InstancedMesh(k.geometry(), townMaterial(true), lampSpots.length);
    lampSpots.forEach(([x, z, y], i) => { tm.makeTranslation(x, y, z); lamps.setMatrixAt(i, tm); solidAt(x, z, 0.6, 0.6, 11, y); });
    lamps.castShadow = false; lamps.receiveShadow = true; lamps.computeBoundingSphere();
    group.add(lamps);
}

// ----- the boards in Paw Plaza: the town's leaderboards on one sheet, the three hunts on another; each sheet is one mesh, redrawn only
// when its numbers change -----
const boards = {}, sheets = [];
function sheet(keys, cw, ch, cols) {
    const cv = document.createElement('canvas');
    cv.width = cw * cols; cv.height = ch * Math.ceil(keys.length / cols);
    const S = { cv, tex: texFrom(cv), pos: [], uv: [], idx: [], n: 0 };
    keys.forEach((k, i) => { boards[k] = { S, x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch }; });
    sheets.push(S);
}
// a board of a sheet standing at (x, z), w by h, its middle y up, facing ry (0: south): its face, its posts and frame, a little roof
function boardAt(key, x, z, ry, w, h, y) {
    const B = boards[key], S = B.S, nx = Math.sin(ry), nz = Math.cos(ry), rx = nz, rz = -nx, cw = S.cv.width, ch = S.cv.height;
    const u0 = B.x / cw, u1 = (B.x + B.w) / cw, v1 = 1 - B.y / ch, v0 = 1 - (B.y + B.h) / ch;
    for (const [a, b, u, v] of [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]]) { S.pos.push(x + rx * a + nx * 0.02, y + b, z + rz * a + nz * 0.02); S.uv.push(u, v); }
    S.idx.push(S.n, S.n + 1, S.n + 2, S.n, S.n + 2, S.n + 3); S.n += 4;
    const top = y + h / 2 + 0.6;
    for (const sd of [-1, 1]) box(x + sd * (w / 2 + 0.3) * rx, top / 2, z + sd * (w / 2 + 0.3) * rz, 0.5, top, 0.5, DWOOD);
    box(x - nx * 0.18, y, z - nz * 0.18, w + 0.8, h + 0.8, 0.3, DWOOD, { ry, cell: CELL.PLANKS });
    box(x - nx * 0.18, top + 0.1, z - nz * 0.18, w + 1.6, 0.4, 1.5, RED, { ry, cell: CELL.SHINGLE });
    const side = Math.abs(nx) > 0.5;
    solidAt(x - nx * 0.18, z - nz * 0.18, side ? 0.6 : w + 1.4, side ? w + 1.4 : 0.6, top + 0.3);
}
function sheetMesh(S) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(S.pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(S.uv, 2)); g.setIndex(S.idx);
    g.computeBoundingSphere();
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ map: S.tex, toneMapped: false }));
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
}
// (draws into a board's own part of its sheet)
function onBoard(key, draw) {
    const B = boards[key];
    if (!B) return;
    const x = B.S.cv.getContext('2d');
    x.save(); x.translate(B.x, B.y); x.beginPath(); x.rect(0, 0, B.w, B.h); x.clip();
    draw(x, B.w, B.h);
    x.restore();
    B.S.tex.needsUpdate = true;
}
function drawBoard(key, title, rows, accent) {
    onBoard(key, (x, W, H) => {
        x.fillStyle = '#243038'; x.fillRect(0, 0, W, H);
        x.fillStyle = accent; x.fillRect(0, 0, W, 92);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        fitFont(x, title, W - 36, 50, 400, '"Russo One", Fredoka, sans-serif'); x.fillStyle = '#fbf6ea'; x.fillText(title, W / 2, 48);
        x.font = '600 32px Fredoka, sans-serif';
        rows.slice(0, 8).forEach((r, i) => {
            const y = 128 + i * 47;
            if (i % 2) { x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(14, y - 22, W - 28, 44); }
            x.textAlign = 'left'; x.fillStyle = i < 3 ? ['#f0d060', '#dfe4ea', '#e0a268'][i] : '#ece8de'; x.fillText((i + 1) + '. ' + String(r.n).slice(0, 14), 28, y);
            x.textAlign = 'right'; x.fillStyle = '#fbf6ea'; x.fillText(r.v, W - 28, y);
        });
        if (!rows.length) { x.textAlign = 'center'; x.fillStyle = 'rgba(251,246,234,0.75)'; x.fillText('Be the first!', W / 2, H / 2 + 20); }
    });
}
const HUNT_HINTS = { paws: ['They shine on the ground:', 'up high, far out, tucked away'], toys: ['Squeak! Indoors and out:', 'in corners and behind things'], chicks: ['Cheep cheep! They hide by', 'sheds, hedges and tents'] };
function drawHunt(key, h, found) {
    const H0 = HUNTS[h];
    onBoard(key, (x, W, H) => {
        x.fillStyle = '#fbf2dc'; x.fillRect(0, 0, W, H);
        x.strokeStyle = '#3a7a5a'; x.lineWidth = 10; x.strokeRect(10, 10, W - 20, H - 20);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        fitFont(x, 'Find ' + H0.n + ' ' + H0.name, W - 60, 46, 400, '"Russo One", Fredoka, sans-serif'); x.fillStyle = '#2f6a4c'; x.fillText('Find ' + H0.n + ' ' + H0.name, W / 2, 62);
        fitFont(x, 'Reward: ' + H0.rewardName, W - 60, 28, 600, 'Fredoka, sans-serif'); x.fillStyle = '#4a3a2c'; x.fillText('Reward: ' + H0.rewardName, W / 2, 114);
        const n = found | 0;
        x.font = '400 88px "Russo One", Fredoka, sans-serif'; x.fillStyle = n >= H0.n ? '#2a8a4a' : '#d8643a'; x.fillText(n + ' / ' + H0.n, W / 2, 206);
        x.font = '600 27px Fredoka, sans-serif'; x.fillStyle = '#6a5a4a';
        const hint = HUNT_HINTS[h] || ['', ''];
        x.fillText(hint[0], W / 2, 286); x.fillText(hint[1], W / 2, 324);
    });
}

// ----- the water: the sea (from the cove out to the horizon), the pond, the fountain, the paddling pool: one mesh, lit like everything
// else and matte (nothing is reflected); a slow shimmer, paler in the shallows, foam where it laps the sand -----
function water() {
    const pos = [], col = [], kind = [], c = new T.Color(), Y = TW.SEA_Y, X = 4600;
    const tri = (a, b, d, hex, k) => { c.set(hex); for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); kind.push(k); } };
    tri([-X, Y, 190], [-X, Y, X], [X, Y, X], 0xffffff, 0); tri([-X, Y, 190], [X, Y, X], [X, Y, 190], 0xffffff, 0);
    for (const [x, y, z, r, hex] of pools) for (let i = 0; i < 28; i++) { const a0 = i / 28 * Math.PI * 2, a1 = (i + 1) / 28 * Math.PI * 2; tri([x, y, z], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], hex, 1); }
    // (the brook: quads, both ways round so they show whichever way they are wound)
    for (const q of streamQ) { const y = q[8], a = [q[0], y, q[1]], b = [q[2], y, q[3]], d = [q[4], y, q[5]], e = [q[6], y, q[7]]; tri(a, b, d, q[9], 1); tri(a, d, e, q[9], 1); tri(a, d, b, q[9], 1); tri(a, e, d, q[9], 1); }
    const g = new T.BufferGeometry(), nor = new Float32Array(pos.length);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setAttribute('aKind', new T.Float32BufferAttribute(kind, 1));
    const m = new T.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uNow = CU.uNow; sh.uniforms.uNight = CU.uNight;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; varying vec3 vWat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vWat = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNow; uniform float uNight; varying float vKind; varying vec3 vWat;')
            .replace('#include <color_fragment>', `#include <color_fragment>
{
    vec2 w = vWat.xz; float nearK = 1.0 - smoothstep(140.0, 520.0, length(vViewPosition));
    float r1 = sin(w.x * 0.13 + uNow * 0.33 + sin(w.y * 0.071 + uNow * 0.19) * 1.7), r2 = sin(w.y * 0.19 - uNow * 0.29 + sin(w.x * 0.053 - uNow * 0.13) * 2.1), rip = r1 * r2;
    vec3 wc = diffuseColor.rgb; float foam = 0.0;
    if (vKind < 0.5) {
        // (the sea: how deep it is over the sand is shared/town.js shoreDepth, worked out again here)
        float ax = abs(w.x), z = w.y;
        float d1 = 1.1 * smoothstep(0.0, 1.0, (z - 218.0) / 9.0), d2 = ax < 58.0 ? 1.7 * smoothstep(0.0, 1.0, (z - 188.0) / 40.0) * (1.0 - smoothstep(0.0, 1.0, (ax - 38.0) / 20.0)) : 0.0;
        float dep = max(d1, d2) + (${TW.SEA_Y.toFixed(3)}) + max(0.0, z - 229.0) * 0.06;
        wc = mix(vec3(0.30, 0.74, 0.72), vec3(0.05, 0.36, 0.62), smoothstep(0.0, 1.7, dep));
        wc = mix(wc, vec3(0.03, 0.22, 0.50), smoothstep(250.0, 720.0, z));
        float lap = 0.5 + 0.5 * sin(uNow * 0.9 + w.x * 0.21 + sin(w.x * 0.047 + uNow * 0.3) * 2.0);
        foam = (1.0 - smoothstep(0.0, 0.06 + 0.12 * lap, dep)) * 0.85;
    }
    wc *= 1.0 + 0.08 * rip * (0.35 + 0.65 * nearK);
    wc += vec3(0.10, 0.11, 0.11) * smoothstep(0.78, 0.98, rip) * nearK;
    diffuseColor.rgb = mix(wc, vec3(1.0), foam) * (1.0 - 0.45 * uNight);
}`)
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.1;');
    };
    m.customProgramCacheKey = () => 'paw-water';
    const mesh = new T.Mesh(g, m);
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    return mesh;
}

// ----- collision: the shared boxes, the small things drawn here, the trees' trunks, in a grid for quick lookups -----
const CELLSZ = 24;
const grid = new Map();
let allSolids = [];
function addSolid(c) {
    allSolids.push(c);
    const x0 = Math.floor(c.min[0] / CELLSZ), x1 = Math.floor(c.max[0] / CELLSZ), z0 = Math.floor(c.min[2] / CELLSZ), z1 = Math.floor(c.max[2] / CELLSZ);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + ',' + j; let l = grid.get(k); if (!l) { l = []; grid.set(k, l); } l.push(c); }
}
// the boxes near (x, z): every cell round it (a box spanning several cells appears once)
const nearSet = new Set();
export function solidsNear(x, z, out) {
    out.length = 0; nearSet.clear();
    const ci = Math.floor(x / CELLSZ), cj = Math.floor(z / CELLSZ);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = grid.get(i + ',' + j); if (l) for (const c of l) if (!nearSet.has(c)) { nearSet.add(c); out.push(c); } }
    return out;
}
// the physics' world for one body: its nearby boxes are refreshed as it moves from cell to cell; the floor is the lie of the land
// (shared/town.js groundY: flat, Breezy Hill's slope, the pond's dish, the shallows)
export function makeWorld() {
    const w = {
        solids: [], floor: 0, cell: '',
        floorAt(x, z) { return TW.groundY(x, z); },
        at(x, z) { const k = Math.floor(x / CELLSZ) + ',' + Math.floor(z / CELLSZ); if (k !== w.cell) { w.cell = k; solidsNear(x, z, w.solids); } },
    };
    return w;
}
// the ground's height under (x, z): for anything whose feet stand on it (pets, other players, things dropped)
export const floorY = (x, z) => TW.groundY(x, z);
// every box you can't walk through (the buildings, the small things, the trees' trunks): for whoever needs the lot (the tests)
export const townBoxes = () => allSolids;
// a ray against the boxes near its start (a camera's), returns the distance or maxT
export function rayBoxes(o, d, maxT) {
    let best = maxT;
    const list = solidsNear(o.x, o.z, []);
    for (const c of list) {
        const top = c.max[1];
        if (c.edge || c.tree || top - c.min[1] < 3 || Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]) < 2.2) continue;
        let t0 = 0, t1 = best;
        let ok = true;
        for (let a = 0; a < 3; a++) {
            const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z, hi = a === 1 ? top : c.max[a];
            if (Math.abs(da) < 1e-6) { if (oa < c.min[a] || oa > hi) { ok = false; break; } continue; }
            let ta = (c.min[a] - oa) / da, tb = (hi - oa) / da;
            if (ta > tb) { const t = ta; ta = tb; tb = t; }
            t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
            if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 < best) best = t0;
    }
    return best;
}
// which inside you're in ('home': your cottage, 'center': the Rescue Center, or '')
export function insideOf(x, z, y) {
    if ((y || 0) > 13) return '';
    const H = TW.HOME, C = TW.CENTER;
    if (x > H.x0 && x < H.x1 && z > H.z0 + 0.5 && z < H.z1) return 'home';
    if (x > C.x0 && x < C.x1 && z > C.z0 && z < C.z1 - 0.5) return 'center';
    return '';
}

// ----- the things that move: the boom barriers' arms and the kennel hall's door -----
let gateArms = {}, kennelMeshes = null, kennelLast = 0;
// swing a boom barrier's arm: which is 'town' (the north gate) or 'lot' (the Rescue Center's), k 0 (down, across the road) .. 1 (up)
export function setGate(which, k) {
    const m = gateArms[which];
    if (m) m.rotation.z = -Math.max(0, Math.min(1, k)) * 1.38;
}
// open (true) or shut (false) the kennel hall's door: its two leaves slide apart along the wall (about half a second), and the box that
// stops you walking through it is only there while it's shut
export function setKennelDoor(open) {
    kennelGoal = open ? 1 : 0;
    if (open && kennelBox) { kennelBox.min[1] = -3; kennelBox.max[1] = -2; }
    if (!kennelMeshes) return;
    if (typeof requestAnimationFrame !== 'function') { kennelK = kennelGoal; kennelStep(0); return; }
    if (!kennelRaf) kennelRaf = requestAnimationFrame(kennelStep);
}
function kennelStep(t) {
    const dt = kennelLast ? Math.min(0.1, (t - kennelLast) / 1000) : 0.016;
    kennelLast = t;
    const d = kennelGoal - kennelK;
    kennelK = Math.abs(d) <= dt / 0.5 ? kennelGoal : kennelK + Math.sign(d) * dt / 0.5;
    kennelMeshes[0].position.x = -kennelK * kennelSlide; kennelMeshes[1].position.x = kennelK * kennelSlide;
    if (kennelK === kennelGoal) {
        kennelRaf = 0; kennelLast = 0;
        if (!kennelGoal && kennelBox) { kennelBox.min[1] = 0; kennelBox.max[1] = TW.CENTER.dh; }
        return;
    }
    kennelRaf = requestAnimationFrame(kennelStep);
}
const glassMat = () => {
    const m = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.24, depthWrite: false });
    return m;
};

// ----- build it all -----
let roofMeshes = {};
export function buildTown() {
    kits = new Map(); dets = new Map(); deco = []; labels = []; treeSpots = []; extraSolids = []; armSpecs.length = 0; streamQ.length = 0;
    pools.length = 0; treeList.length = 0; lampSpots.length = 0; firs.length = 0; sheets.length = 0;
    useDet = false; glassKit = new Kit(); centerRoof = null; homeRoof = null; kennelLeaves = null; kennelBox = null; kennelMeshes = null; gateArms = {};
    if (kennelRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(kennelRaf);
    kennelK = 0; kennelGoal = 0; kennelRaf = 0; kennelLast = 0;
    keepOut();
    setGroundCuts(217.7, 59, 188.5, TW.POND.x, TW.POND.z, TW.POND.r - 0.2);
    // the hills are pressed flat along the country road and under the Rescue Center's lot
    const Lt = TW.LOT;
    setGroundFlat(TW.COUNTRY.slice(1).map((p, i) => [TW.COUNTRY[i][0], TW.COUNTRY[i][1], p[0], p[1]]), [(Lt.x0 + Lt.x1) / 2, (Lt.z0 + Lt.z1) / 2, (Lt.x1 - Lt.x0) / 2, (Lt.z1 - Lt.z0) / 2], 66, 90, 34, 110);
    const group = new T.Group();
    for (const b of TW.BUILDINGS) { const f = BUILDERS[b.kind]; if (f) f(b); }
    roads(); trail(); cottages(); park(); pond(); plaza(); market(); hill(); farm(); camp(); beach(); edge();
    club(); lot(); townGate(); country();
    trees(group); meadows(); lampPosts(group);
    group.add(gulls());
    // into one draw per material
    const mat = townMaterial();
    const batch = batchKits([...kits.values(), ...dets.values()].filter((k) => k.count), mat, true);
    if (batch) group.add(batch);
    roofMeshes = {};
    for (const [name, rk] of [['home', homeRoof], ['center', centerRoof]]) {
        if (!rk) continue;
        const m = new T.Mesh(rk.geometry(), mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
        group.add(m); roofMeshes[name] = m;
    }
    group.add(water());
    // the panes of glass (the kennels' fronts, the check-in screen): one transparent mesh, matte like the rest
    if (glassKit.count) { const gm = new T.Mesh(glassKit.geometry(), glassMat()); gm.renderOrder = 3; gm.matrixAutoUpdate = false; gm.updateMatrix(); group.add(gm); }
    // the two boom barriers' arms, the kennel door's two leaves, the instanced countryside
    for (const [name, x, y, z, len] of armSpecs) { const m = makeArm(len, x, y, z); group.add(m); gateArms[name] = m; }
    if (kennelLeaves) {
        kennelMeshes = kennelLeaves.map((k) => { const m = new T.Mesh(k.geometry(), mat); m.castShadow = true; m.receiveShadow = true; group.add(m); return m; });
    }
    countryMeshes(group);
    signMesh = buildSigns();
    if (signMesh) group.add(signMesh);
    for (const S of sheets) group.add(sheetMesh(S));
    setBoards(null); setHunts(null);
    scene.add(group);
    // collision
    grid.clear(); allSolids = [];
    for (const c of TW.townSolids()) addSolid(c);
    for (const c of deco) addSolid(c);
    for (const c of extraSolids) addSolid(c);
    for (const [x, z, s, y0] of treeSpots) { const r = 0.75 * s; addSolid({ min: [x - r, y0, z - r], max: [x + r, y0 + 6 * s, z + r], tree: 1 }); }
    return { group };
}
// which inside you're in ('home', 'center' or '' for neither). The buildings keep their roofs and full walls whether you're in them or not
// (the camera is a third-person camera in the room with you: main.js updateCamera); this is only told, in case a roof ever has to change
let insideNow = '';
export function setInside(name) {
    if (name === insideNow) return;
    insideNow = name;
    for (const k in roofMeshes) roofMeshes[k].visible = true;
}

// the leaderboards: m = { raised, coins, album, trail: [{ n: name, v: score }] } (shared/config.js LEADERBOARDS; trail in milliseconds)
const ACCENTS = ['#2f7f98', '#b8862a', '#3a8a5a', '#b8473a'];
export function setBoards(m) {
    m = m || {};
    LEADERBOARDS.forEach((l, i) => drawBoard('lb_' + l.id, l.label, (m[l.id] || []).map((r) => ({ n: r.n, v: l.format === 'time' ? raceClock(r.v) : fmt(r.v) })), ACCENTS[i % ACCENTS.length]));
}
// the hunts' boards: p = your profile (p.hunts[h]: what you've found)
export function setHunts(p) {
    for (const h of Object.keys(HUNTS)) drawHunt('h_' + h, h, Object.keys((p && p.hunts && p.hunts[h]) || {}).length);
}
// the signs' lettering (one mesh)
export const signMeshes = () => (signMesh ? [signMesh] : []);
