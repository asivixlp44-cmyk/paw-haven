// Paw Haven's pets: the 22 animals (config SPECIES), how they look at each of their four stages, how they move and what they do.
//
// THE API
//   createPet(desc) -> pet      desc: { sp, stage, name, acc, mood, bond, mine } (config unpackPet() gives one for someone else's pet;
//                               mine: it's yours, so its name tag shows from further off). Add pet.root (an Object3D) to the scene.
//     pet.root                  where it is (position) and which way it faces (rotation.y): the pet moves it by itself in every mode
//                               but 'ride' and 'carry', where it copies ctx. To put it somewhere: pet.place(x, y, z, ry).
//     pet.setDesc(desc)         any of the fields again (a new stage grows it smoothly; call pet.emote('joy') with it)
//     pet.setMode(mode, opts)   what it's doing:
//        'follow'               trots behind ctx (its owner), sits when they stop, lies down after a long wait, catches up or pops
//                               back when left far behind; a flier (species.fly) flutters at their shoulder. opts: { snap }
//        'fetch'                runs to opts.target (a live { x, y, z }: the ball's position), picks it up (opts.onGrab(pet)), brings
//                               it back to ctx, then opts.onDeliver(dist, pet) (dist: how far the ball was from ctx) and follows again
//        'bed'                  goes to opts { x, y, z, ry } (y: the top of the bed) and lies down asleep (opts.sleep false: awake)
//        'stall'                stands in a Rescue Barn stall at opts { x, y, z, ry }: idles, sits, looks at ctx (whoever is nearest)
//                               and wags when they come close
//        'ride'                 moves with ctx (the rider): drawn at its ride scale, opts.saddle (a SADDLES id) on its back; its legs
//                               gallop by ctx.speed; a flier flaps when it moves or is in the air. The rider goes at pet.seat
//        'carry'                sits at ctx + opts { x, y, z } (in ctx's own frame: the wagon's basket); opts.fit: the widest it may be
//        'sit' 'stand' 'eat' 'bath'   stays put (or goes to opts { x, y, z, ry } first): sitting / standing / head down munching /
//                               sat in the tub, shaking the water off every second or so
//     pet.update(dt, ctx)       every frame. ctx: { x, y, z, ry, speed, air, vy, ground } = whoever it attends to: its owner (follow,
//                               fetch), its rider (ride, carry), the nearest visitor (stall, bed, sit; may be null). x, y, z: their
//                               feet; ry: the way they face; speed: their ground speed (studs/s); air: they're off the ground; vy:
//                               their climb (a ridden flier tilts with it); ground(x, z) -> y: the ground under the pet (optional:
//                               else it keeps to ctx's height). It finds how far the camera is by itself (engine.js camera).
//     pet.emote(kind)           'joy' (jumps for joy: growing up), 'heart' (a puff of hearts: cared for), 'hop', 'wiggle', 'shake'
//     pet.seat                  { y, z, dy, pose, scale, bob }: riding it, the rider's hips go y studs above the pet's feet and z studs
//                               ahead of its middle (dy = y less a standing character's hip height, 2.55: what to lift their body by);
//                               bob: this frame's bounce to add to y (a gallop, a wing beat, a flier skimming the ground); scale: how
//                               big it's drawn to be ridden. seatOf(sp) gives the same numbers without a pet.
//     pet.place(x, y, z, ry)  pet.setVisible(on)  pet.dispose()
//     pet.mode, pet.stance ('stand' | 'sit' | 'lie' | 'eat'), pet.speed, pet.carry (the ball's in its mouth), pet.desc: to read
//   preloadPets(o) -> Promise   behind the loading screen: every animal's geometry, the mood icons, the shaders compiled (o.icons: an
//                               array of stages whose portraits to draw now as well). petWarmGroup() is the same thing for a warm-up
//                               that adds one of everything to the scene by itself.
//   petIconCanvas(sp, stage, size) -> canvas   a head-and-shoulders portrait (drawn once, kept); petIconUrl(...) the same as a data URL
//   moodIconCanvas(key, size) -> canvas        a MOODS key's little drawn icon ('heart', 'zzz' and 'star' too)
//   seatOf(sp), rideScale(sp), petSize(sp, stage), ballGeometry(), PET_LOD
//
// HOW IT'S DRAWN. A pet is ONE mesh: soft rounded blocks, vertex-coloured, matte (Lambert), no texture. Its geometry is made once for
// its species and shared by every one of them. Each vertex knows which part of the body it belongs to (body, head, eyes, ears, four
// legs, tail, wings, trunk); the vertex shader moves each part by its own little matrix (13 of them, worked out here every frame from a
// handful of angles: no skeleton, nothing allocated). So a walking, blinking, tail-wagging pet is one draw call; what it wears is one
// more, its saddle one more. Every pet's material is the same shader program (compiled once): each has its own small material only to
// hold its pose. Past PET_LOD.near studs a pet's pose is frozen (one static draw, no shadow, nothing worn); past PET_LOD.hide it isn't
// drawn at all.
import { T, scene, camera, renderer, selfLit, billboard } from './engine.js';
import { SPECIES, species, RARITY, STAGES, STAGE_SCALE, GROWN, MOODS, ACCS, SADDLES } from '../../shared/config.js';

export const PET_LOD = { near: 90, hide: 220, tagMine: 70, tag: 30, bubble: 80 };
const HIP = 2.55;                    // a standing character's hips above their feet
const RIDE_SEAT = 3.2;               // a ridden pet is drawn big enough for its saddle to be at least this high
const UNIT = 1.12;                   // studs to a model's unit: a Grown dog (size 1) stands 3.6 studs to the top of its head

// ----- parts -----
const P = { BODY: 0, HEAD: 1, EYES: 2, EARL: 3, EARR: 4, FL: 5, FR: 6, BL: 7, BR: 8, TAIL: 9, WL: 10, WR: 11, X: 12 }, NP = 13;
const LEGS = [[P.FL, 1, 1], [P.FR, -1, 1], [P.BL, 1, -1], [P.BR, -1, -1]], SIDES = [1, -1];
const EYE = 0x1d1a24, WHITE = 0xffffff;

// ----- colours -----
const mixC = (a, b, t) => {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255, br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
};
const dark = (c, k) => mixC(c, 0x000000, k), light = (c, k) => mixC(c, 0xffffff, k);

// ----- the modeller: soft blocks written straight into one indexed, vertex-coloured geometry -----
// a rounded block (96 vertices, 108 triangles): smooth normals round its edges and corners
const RB_FACES = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
const RB_IDX = [];
for (let f = 0; f < 6; f++) for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const k = f * 16 + b * 4 + a; RB_IDX.push(k, k + 1, k + 5, k, k + 5, k + 4); }
const SP = new Float32Array(96 * 3), SN = new Float32Array(96 * 3), HH = [0, 0, 0], tU = [0, 0, 0, 0], tV = [0, 0, 0, 0];
function roundBox(hx, hy, hz, r) {
    HH[0] = hx; HH[1] = hy; HH[2] = hz;
    let n = 0;
    for (const [N, U, V] of RB_FACES) {
        const hu = Math.abs(U[0]) * hx + Math.abs(U[1]) * hy + Math.abs(U[2]) * hz, hv = Math.abs(V[0]) * hx + Math.abs(V[1]) * hy + Math.abs(V[2]) * hz;
        tU[0] = -hu; tU[1] = -(hu - r); tU[2] = hu - r; tU[3] = hu; tV[0] = -hv; tV[1] = -(hv - r); tV[2] = hv - r; tV[3] = hv;
        for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
            let l = 0;
            for (let c = 0; c < 3; c++) {
                const p = N[c] * HH[c] + U[c] * tU[a] + V[c] * tV[b], i = HH[c] - r, q = Math.max(-i, Math.min(i, p));
                SP[n * 3 + c] = q; SN[n * 3 + c] = p - q; l += (p - q) * (p - q);
            }
            l = Math.sqrt(l);
            for (let c = 0; c < 3; c++) { const nn = l > 1e-6 ? SN[n * 3 + c] / l : N[c]; SN[n * 3 + c] = nn; SP[n * 3 + c] += nn * r; }
            n++;
        }
    }
    return n;
}
// a chamfered block (24 vertices, 44 triangles): each face keeps its own normal, the chamfers blend between them; with no chamfer
// and only its faces drawn (CH_FACES) it's a plain box (12 triangles)
const CH_DESC = [], CH_IDX = [], CH_FACES = [];
(() => {
    const id = new Map(), pos = [], rest = [];
    for (let a = 0; a < 3; a++) for (const sa of [-1, 1]) for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        const b = (a + 1) % 3, c = (a + 2) % 3, s = [0, 0, 0], p = [0, 0, 0];
        s[a] = sa; s[b] = s1; s[c] = s2; p[a] = sa * 0.5; p[b] = s1 * 0.38; p[c] = s2 * 0.38;
        id.set(a + ':' + s.join(','), CH_DESC.length); CH_DESC.push([a, sa, s1, s2]); pos.push(p);
    }
    const vert = (a, s) => id.get(a + ':' + s.join(','));
    const tri = (out, A, B, C) => {
        const p = pos[A], q = pos[B], w = pos[C], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [w[0] - p[0], w[1] - p[1], w[2] - p[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (n[0] * (p[0] + q[0] + w[0]) + n[1] * (p[1] + q[1] + w[1]) + n[2] * (p[2] + q[2] + w[2]) < 0) out.push(A, C, B); else out.push(A, B, C);
    };
    const quad = (out, A, B, C, D) => { tri(out, A, B, C); tri(out, A, C, D); };
    const S = (a, va, b, vb, c, vc) => { const s = [0, 0, 0]; s[a] = va; s[b] = vb; s[c] = vc; return s; };
    for (let a = 0; a < 3; a++) {
        const b = (a + 1) % 3, c = (a + 2) % 3;
        for (const sa of [-1, 1]) {
            quad(CH_FACES, vert(a, S(a, sa, b, -1, c, -1)), vert(a, S(a, sa, b, 1, c, -1)), vert(a, S(a, sa, b, 1, c, 1)), vert(a, S(a, sa, b, -1, c, 1)));
            for (const sb of [-1, 1]) quad(rest, vert(a, S(a, sa, b, sb, c, -1)), vert(a, S(a, sa, b, sb, c, 1)), vert(b, S(a, sa, b, sb, c, 1)), vert(b, S(a, sa, b, sb, c, -1)));
        }
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const s = [sx, sy, sz]; tri(rest, vert(0, s), vert(1, s), vert(2, s)); }
    CH_IDX.push(...CH_FACES, ...rest);
})();
function chamBox(hx, hy, hz, r) {
    HH[0] = hx; HH[1] = hy; HH[2] = hz;
    for (let i = 0; i < 24; i++) {
        const [a, sa, s1, s2] = CH_DESC[i], b = (a + 1) % 3, c = (a + 2) % 3;
        SP[i * 3 + a] = sa * HH[a]; SP[i * 3 + b] = s1 * (HH[b] - r); SP[i * 3 + c] = s2 * (HH[c] - r);
        SN[i * 3 + a] = sa; SN[i * 3 + b] = 0; SN[i * 3 + c] = 0;
    }
    return 24;
}
const _c = new T.Color(), _e = new T.Euler(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _v = new T.Vector3(), _n = new T.Vector3(), _d = new T.Vector3(), UP = new T.Vector3(0, 1, 0), _q3 = new T.Quaternion(), _q4 = new T.Quaternion();
class Builder {
    constructor() {
        this.pos = []; this.nor = []; this.col = []; this.prt = []; this.idx = []; this.part = 0;
        this.piv = new Float32Array(NP * 3);
        this.par = Int8Array.from([-1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1]);
    }
    p(i) { this.part = i; return this; }
    pivot(i, x, y, z) { this.piv[i * 3] = x; this.piv[i * 3 + 1] = y; this.piv[i * 3 + 2] = z; return this; }
    // A block centred at (x, y, z), size (w, h, d), colour c. o: { q: 0 a plain box, 1 chamfered (the default), 2 rounded; r: how
    // round; rx, ry, rz: turned; t: [x, z] its top's size against its middle's (a taper), b: [x, z] its bottom's; sh: shade }
    box(x, y, z, w, h, d, c, o) {
        o = o || {};
        const q = o.q ?? 1, r = q === 0 ? 0 : Math.min(o.r ?? Math.min(w, h, d) * 0.25, w / 2, h / 2, d / 2);
        const n = q === 2 ? roundBox(w / 2, h / 2, d / 2, r) : chamBox(w / 2, h / 2, d / 2, r), idx = q === 2 ? RB_IDX : q === 0 ? CH_FACES : CH_IDX;
        const rot = o.quat || o.rx || o.ry || o.rz;
        if (o.quat) _q.copy(o.quat); else if (rot) _q.setFromEuler(_e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'));
        const tx = o.t ? o.t[0] : 1, tz = o.t ? o.t[1] : 1, bx = o.b ? o.b[0] : 1, bz = o.b ? o.b[1] : 1, taper = !!(o.t || o.b), sh = o.sh ?? 1;
        _c.set(c);
        // (the town's light is bright: a pure white would lose its shape, so the brightest colours are eased down a little)
        const mx = Math.max(_c.r, _c.g, _c.b); if (mx > 0.55) _c.multiplyScalar((0.55 + (mx - 0.55) * 0.6) / mx);
        const base = this.pos.length / 3;
        for (let i = 0; i < n; i++) {
            let px = SP[i * 3]; const py = SP[i * 3 + 1]; let pz = SP[i * 3 + 2];
            if (taper) { const k = py / h + 0.5; px *= bx + (tx - bx) * k; pz *= bz + (tz - bz) * k; }
            _v.set(px, py, pz); _n.set(SN[i * 3], SN[i * 3 + 1], SN[i * 3 + 2]);
            if (rot) { _v.applyQuaternion(_q); _n.applyQuaternion(_q); }
            this.pos.push(x + _v.x, y + _v.y, z + _v.z); this.nor.push(_n.x, _n.y, _n.z);
            // a touch of shading baked in: tops a little brighter, undersides darker
            const k = sh * (0.94 + 0.08 * _n.y);
            this.col.push(_c.r * k, _c.g * k, _c.b * k); this.prt.push(this.part);
        }
        for (let i = 0; i < idx.length; i++) this.idx.push(base + idx[i]);
        return this;
    }
    // a block from one point to another, w across (x) and d deep (o.t tapers it towards the second point)
    seg(x0, y0, z0, x1, y1, z1, w, d, c, o) {
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz) || 1e-3;
        _q2.setFromUnitVectors(UP, _d.set(dx / L, dy / L, dz / L));
        return this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, L + ((o && o.ext) || 0), d, c, { ...(o || {}), quat: _q2 });
    }
    geometry() {
        const g = new T.BufferGeometry(), n = this.pos.length / 3;
        g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
        g.setAttribute('aPart', new T.Float32BufferAttribute(this.prt, 1));
        g.setIndex(n > 65535 ? new T.Uint32BufferAttribute(this.idx, 1) : new T.Uint16BufferAttribute(this.idx, 1));
        g.computeBoundingBox(); g.computeBoundingSphere();
        g.boundingSphere.radius *= 1.6;          // room for a wagging tail, a head turned, wings spread
        return g;
    }
}

// ----- what the animals share -----
// big dark eyes with two glints (o.white: on a dark face, a white of the eye behind them)
function eyes(b, x, y, z, w, h, o) {
    o = o || {};
    const part = b.part;
    b.p(P.EYES).pivot(P.EYES, 0, y, z);
    for (const s of SIDES) {
        if (o.white) b.box(s * x, y, z - 0.02, w * 1.34, h * 1.24, 0.1, o.white === true ? WHITE : o.white, { r: Math.min(w, h) * 0.6, sh: 1.04 });
        b.box(s * x, y, z, w, h, 0.14, o.c ?? EYE, { r: Math.min(w, h) * 0.44 });
        const gk = o.glint || 1;
        b.box(s * x - w * 0.16, y + h * 0.2, z + 0.062, w * 0.38 * gk, w * 0.38 * gk, 0.05, WHITE, { q: 0, sh: 1.1 });
        b.box(s * x + w * 0.2, y - h * 0.22, z + 0.062, w * 0.18 * gk, w * 0.18 * gk, 0.05, WHITE, { q: 0, sh: 1.1 });
    }
    return b.p(part);
}
const blush = (b, x, y, z, c) => { for (const s of SIDES) b.box(s * x, y, z, 0.3, 0.16, 0.06, c ?? 0xffa2b6, { r: 0.07 }); };
// a four-legged body: the torso, four legs (feet in their own colour), the head block. Returns where everything is.
function quadBase(b, o) {
    const { bw, bh, bl, leg, lw } = o, ld = o.ld || lw, by = leg + bh / 2, top = leg + bh, fz = bl / 2;
    b.p(P.BODY).box(0, by, 0, bw, bh, bl, o.c1, { r: o.br ?? Math.min(bw, bh) * 0.34, q: 2 }).pivot(P.BODY, 0, by, 0);
    const lx = o.lx ?? bw / 2 - lw / 2 - 0.03, lz = o.lz ?? bl / 2 - ld / 2 - 0.06, up = leg + Math.min(0.4, bh * 0.3), fh = o.foot !== undefined ? (o.footH || 0.3) : 0, toe = o.toe ?? 0.05;
    for (const [part, sx, sz] of LEGS) {
        b.p(part).pivot(part, sx * lx, leg + 0.08, sz * lz);
        b.box(sx * lx, (up + fh) / 2, sz * lz, lw, up - fh, ld, o.legC ?? o.c1, { r: lw * 0.3 });
        if (fh) b.box(sx * lx, fh / 2, sz * lz + toe, lw + 0.06, fh, ld + 0.08 + toe * 2, o.foot, { r: Math.min(fh, lw) * 0.34 });
    }
    const q = { leg, by, top, fz, bw, bh, bl, lx, lz, lw, ld };
    if (!o.noHead) {
        const hy = top + (o.hy ?? 0.3), hz = fz + (o.hz ?? 0.3);
        b.p(P.HEAD).box(0, hy, hz, o.hw, o.hh, o.hl, o.hc ?? o.c1, { r: o.hr ?? Math.min(o.hw, o.hh, o.hl) * 0.3, q: 2 }).pivot(P.HEAD, 0, hy - o.hh * 0.32, hz - o.hl * 0.3);
        Object.assign(q, { hy, hz, hw: o.hw, hh: o.hh, hl: o.hl, hf: hz + o.hl / 2, ht: hy + o.hh / 2 });
    }
    return q;
}
// a two-legged bird: an egg of a body, a big head on top, two feet
function birdBase(b, o) {
    const { bw, bh, bl, leg } = o, by = leg + bh / 2, top = leg + bh, fx = o.fx ?? bw * 0.24, fz = o.fz ?? 0.1;
    b.p(P.BODY).box(0, by, 0, bw, bh, bl, o.c1, { r: o.br ?? Math.min(bw, bh, bl) * 0.42, q: 2 }).pivot(P.BODY, 0, by, 0);
    for (const s of SIDES) {
        const part = s > 0 ? P.FL : P.FR;
        b.p(part).pivot(part, s * fx, leg + 0.06, fz);
        b.box(s * fx, leg / 2 + 0.1, fz, 0.2, leg + 0.2, 0.2, o.feet, { r: 0.06 });
        b.box(s * fx, 0.08, fz + 0.22, o.fw ?? 0.52, 0.16, o.fl ?? 0.74, o.feet, { r: 0.07, t: [1, 1], b: [1.1, 1] });
    }
    const hy = top + (o.hy ?? 0.4), hz = o.hz ?? 0.1;
    b.p(P.HEAD).box(0, hy, hz, o.hw, o.hh, o.hl, o.hc ?? o.c1, { r: o.hr ?? Math.min(o.hw, o.hh, o.hl) * 0.36, q: 2 }).pivot(P.HEAD, 0, hy - o.hh * 0.4, hz - 0.05);
    return { leg, by, top, fz: bl / 2, bw, bh, bl, lx: fx, lz: fz, hy, hz, hw: o.hw, hh: o.hh, hl: o.hl, hf: hz + o.hl / 2, ht: hy + o.hh / 2 };
}
// a tail (or anything bendy) through points [y, z] going back from the body, each stretch w wide in colour cols[i]
function chain(b, pts, ws, cols, o) {
    for (let i = 0; i < pts.length - 1; i++) b.seg(0, pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], ws[i], ws[i], Array.isArray(cols) ? cols[i % cols.length] : cols, { r: ws[i] * 0.3, q: (o && o.q) ?? 1, ext: ws[i] * 0.35, ...(i === pts.length - 2 && o && o.tip ? { t: o.tip } : {}) });
}
// The finished model: the geometry, each part's pivot, and where things go on it. o overrides what quadBase can't know.
function finish(b, sp, q, o) {
    o = o || {};
    const g = b.geometry(), bird = o.kind === 'bird';
    const m = {
        id: sp.id, geo: g, piv: b.piv, par: b.par, kind: o.kind || 'quad', gait: o.gait || (bird ? 'waddle' : 'trot'), fly: !!sp.fly, size: sp.size,
        leg: q.leg, by: q.by, bh2: q.bh / 2, hipZ: q.lz, top: q.top, bw: q.bw, bl: q.bl,
        // ears: 1 they hang (and flap as it runs), -1 they stand (and droop when it's sad), 0 they keep still
        ear: o.ear ?? 0, neck: !!o.neck, shell: !!o.shell, wing: o.wing || null, ride: o.ride || { pitch: 0 }, flapHz: o.flapHz || 3.4, trunk: !!o.trunk,
        // the top of the head [y, z, width]: hats; the head's middle [y, z, half height]: portraits
        ht: o.ht || [q.ht, q.hz, q.hw], hc: o.hc || [q.hy, q.hz, Math.max(q.hw, q.hh) / 2],
        // the collar: a ring from behind the head (yt, zt) down to the chest (yf, zf), hw wide each side, on part p
        nk: o.nk || (bird ? { p: P.BODY, yt: q.top - 0.18, zt: -q.bl / 2 - 0.02, yf: q.top - 0.3, zf: q.bl / 2 + 0.04, hw: q.bw / 2 + 0.02 } : { p: P.BODY, yt: q.top + 0.02, zt: q.fz - 0.66, yf: q.top - 0.66, zf: q.fz + 0.06, hw: q.bw / 2 + 0.02 }),
        // the cape: a sheet through these points [y, z], w wide
        cp: o.cp || (bird ? { pts: [[q.top - 0.12, -q.bl / 2 - 0.06], [q.top - 0.9, -q.bl / 2 - 0.22], [q.leg + 0.1, -q.bl / 2 - 0.6]], w: q.bw * 0.92 } : { pts: [[q.top + 0.05, q.fz - 0.6], [q.top + 0.06, -q.fz + 0.12], [q.top - 0.72, -q.fz - 0.42]], w: q.bw + 0.12 }),
        // the saddle [y, z, width, tilt] on the body; the mouth [y, z] on the head (a ball carried)
        st: o.st || [q.top, -q.bl * 0.04, q.bw, 0], mo: o.mo || [q.hy - q.hh * 0.3, q.hf + 0.5],
        lieHP: o.lieHP ?? (o.neck ? 1.0 : 0.22), eatHP: o.eatHP ?? (o.neck ? 1.2 : 0.7),
    };
    // lying down, the head comes to rest near the ground
    m.lieHead = o.lieHead ?? (o.neck || bird ? 0 : Math.max(0, Math.min(q.hh * 0.6, q.hy - q.hh / 2 - q.leg - 0.1)));
    m.h = g.boundingBox.max.y; m.tris = g.index.count / 3;
    return m;
}

// ----- the 22 animals (facing +z, feet on y = 0, sized for a Grown one of size 1) -----
const PLANS = {
    dog(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.45, bh: 1.3, bl: 2.2, leg: 0.8, lw: 0.5, foot: c.c2, footH: 0.36, hw: 1.64, hh: 1.44, hl: 1.45, hy: 0.38, hz: 0.3 }), br = dark(c.c1, 0.42);
        b.p(P.BODY).box(0, q.by - 0.02, q.fz - 0.06, 1.02, 1.0, 0.3, c.c2, { r: 0.16 });
        b.box(0, q.top - 0.12, -0.2, q.bw + 0.03, 0.42, 1.25, br, { r: 0.16 });
        b.p(P.HEAD).box(0, q.hy - 0.32, q.hf + 0.13, 0.9, 0.62, 0.56, c.c2, { r: 0.24, q: 2 }).box(0, q.hy - 0.1, q.hf + 0.42, 0.34, 0.25, 0.16, c.c3, { r: 0.09 });
        b.box(0, q.hy + 0.36, q.hf - 0.015, 0.26, 0.56, 0.08, c.c2, { r: 0.04, t: [0.5, 1] }).box(0, q.hy - 0.52, q.hf + 0.32, 0.26, 0.2, 0.1, 0xf08aa0, { r: 0.06 });
        eyes(b, 0.43, q.hy + 0.16, q.hf, 0.36, 0.46);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.78, q.hy + 0.52, q.hz - 0.1).box(s * 0.9, q.hy + 0.02, q.hz - 0.08, 0.32, 1.05, 0.76, br, { r: 0.14, rz: s * 0.14 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.2, -q.fz + 0.08);
        chain(b, [[q.top - 0.25, -q.fz + 0.1], [q.top + 0.3, -q.fz - 0.22], [q.top + 0.72, -q.fz - 0.34]], [0.3, 0.27], [c.c1, c.c2]);
        return finish(b, c, q, { ear: 1 });
    },
    cat(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.2, bh: 1.1, bl: 1.95, leg: 0.75, lw: 0.4, foot: c.c2, footH: 0.26, hw: 1.56, hh: 1.3, hl: 1.3, hy: 0.32, hz: 0.3 }), st = dark(c.c1, 0.3);
        b.p(P.BODY).box(0, q.by - 0.02, q.fz - 0.05, 0.82, 0.84, 0.26, c.c2, { r: 0.14 });
        for (const z of [0.5, 0.02, -0.46]) b.box(0, q.top - 0.21, z, q.bw + 0.04, 0.5, 0.2, st, { r: 0.07 });
        b.p(P.HEAD).box(0, q.hy - 0.32, q.hf + 0.04, 0.72, 0.42, 0.22, c.c2, { r: 0.15, q: 2 }).box(0, q.hy - 0.17, q.hf + 0.16, 0.2, 0.14, 0.1, c.c3, { r: 0.05 });
        for (const x of [-0.3, 0, 0.3]) b.box(x, q.ht - 0.03, q.hf - 0.3 + Math.abs(x) * 0.25, 0.13, 0.1, 0.52 - Math.abs(x) * 0.4, st, { q: 0 });
        for (const s of SIDES) for (const a of [0.14, -0.12]) b.box(s * 0.72, q.hy - 0.3 + a * 0.6, q.hf - 0.02, 0.62, 0.045, 0.045, WHITE, { q: 0, rz: s * a });
        eyes(b, 0.41, q.hy + 0.1, q.hf, 0.36, 0.44);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.5, q.ht - 0.08, q.hz).box(s * 0.5, q.ht + 0.22, q.hz + 0.02, 0.6, 0.66, 0.26, c.c1, { t: [0.12, 0.6], r: 0.08 }).box(s * 0.5, q.ht + 0.16, q.hz + 0.13, 0.34, 0.4, 0.1, c.c3, { t: [0.12, 1], r: 0.03 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.1);
        chain(b, [[q.top - 0.32, -q.fz + 0.12], [q.top + 0.1, -q.fz - 0.3], [q.top + 0.6, -q.fz - 0.5], [q.top + 1.1, -q.fz - 0.42], [q.top + 1.42, -q.fz - 0.16]], [0.26, 0.25, 0.24, 0.23], [c.c1, st, c.c1, st]);
        return finish(b, c, q, { ear: -1 });
    },
    bunny(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.36, bh: 1.25, bl: 1.6, br: 0.5, leg: 0.3, lw: 0.42, hw: 1.52, hh: 1.3, hl: 1.25, hy: 0.42, hz: 0.2 }), sh = dark(c.c1, 0.08);
        for (const s of SIDES) b.p(s > 0 ? P.BL : P.BR).box(s * q.lx, 0.15, -q.lz + 0.3, 0.48, 0.3, 1.0, sh, { r: 0.13 });
        b.p(P.BODY).box(0, q.by - 0.05, q.fz - 0.04, 0.8, 0.8, 0.22, WHITE, { r: 0.14, sh: 1.04 });
        b.p(P.HEAD).box(0, q.hy - 0.14, q.hf + 0.04, 0.22, 0.15, 0.1, c.c3, { r: 0.05 }).box(0, q.hy - 0.38, q.hf + 0.02, 0.2, 0.17, 0.06, WHITE, { r: 0.03, sh: 1.06 });
        for (const s of SIDES) b.box(s * 0.2, q.hy - 0.26, q.hf + 0.02, 0.38, 0.26, 0.14, WHITE, { r: 0.1, q: 2, sh: 1.03 });
        blush(b, 0.56, q.hy - 0.2, q.hf, c.c2);
        eyes(b, 0.43, q.hy + 0.12, q.hf, 0.36, 0.46);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.36, q.ht - 0.1, q.hz - 0.1);
            b.seg(s * 0.36, q.ht - 0.15, q.hz - 0.1, s * 0.52, q.ht + 1.5, q.hz - 0.32, 0.46, 0.22, c.c1, { r: 0.1 });
            b.seg(s * 0.37, q.ht + 0.05, q.hz + 0.0, s * 0.51, q.ht + 1.36, q.hz - 0.2, 0.24, 0.08, c.c2, { r: 0.03 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, 0.95, -q.fz).box(0, 0.95, -q.fz - 0.12, 0.52, 0.52, 0.5, WHITE, { r: 0.2, q: 2, sh: 1.05 });
        return finish(b, c, q, { ear: -1, gait: 'hop', mo: [q.hy - 0.34, q.hf + 0.3] });
    },
    pig(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.76, bh: 1.5, bl: 2.2, br: 0.58, leg: 0.45, lw: 0.5, foot: c.c3, footH: 0.2, hw: 1.66, hh: 1.42, hl: 1.2, hy: 0.02, hz: 0.4 });
        b.p(P.HEAD).box(0, q.hy - 0.2, q.hf + 0.14, 0.82, 0.58, 0.36, c.c2, { r: 0.22, q: 2 });
        for (const s of SIDES) b.box(s * 0.18, q.hy - 0.2, q.hf + 0.31, 0.13, 0.22, 0.05, c.c3, { r: 0.05 });
        blush(b, 0.62, q.hy - 0.12, q.hf);
        eyes(b, 0.47, q.hy + 0.22, q.hf, 0.32, 0.4);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.56, q.ht - 0.08, q.hz).box(s * 0.58, q.ht + 0.12, q.hz + 0.12, 0.54, 0.56, 0.2, c.c2, { t: [0.2, 1], rx: 0.6, rz: s * -0.22, r: 0.07 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.05);
        for (const [x, y, z] of [[0, -0.3, -0.06], [0.14, -0.14, -0.2], [0, 0.02, -0.3], [-0.14, -0.12, -0.4], [0, -0.26, -0.46]]) b.box(x, q.top + y, -q.fz + z, 0.18, 0.18, 0.18, c.c2, { r: 0.06 });
        return finish(b, c, q, { ear: 1, mo: [q.hy - 0.5, q.hf + 0.4] });
    },
    duck(b, c) {
        const q = birdBase(b, { c1: c.c1, bw: 1.42, bh: 1.25, bl: 1.72, leg: 0.32, feet: c.c3, hw: 1.3, hh: 1.2, hl: 1.2, hy: 0.36, hz: 0.5 });
        b.p(P.BODY).box(0, q.by - 0.12, 0.3, 1.1, 0.9, 1.0, c.c2, { r: 0.36, q: 2 }).box(0, q.by + 0.42, -q.fz + 0.02, 0.62, 0.56, 0.4, c.c1, { t: [0.3, 0.6], rx: -0.7, r: 0.1 });
        b.p(P.HEAD).box(0, q.hy - 0.16, q.hf + 0.2, 0.76, 0.2, 0.54, c.c3, { r: 0.09, q: 2 }).box(0, q.hy - 0.3, q.hf + 0.12, 0.58, 0.14, 0.4, dark(c.c3, 0.14), { r: 0.06 });
        for (const [x, rz] of [[0, 0], [0.16, -0.4], [-0.16, 0.4]]) b.box(x, q.ht + 0.12, q.hz - 0.1, 0.14, 0.34, 0.14, c.c1, { t: [0.3, 0.3], rz, r: 0.04 });
        blush(b, 0.5, q.hy - 0.12, q.hf);
        eyes(b, 0.4, q.hy + 0.14, q.hf, 0.32, 0.4);
        for (const s of SIDES) {
            const w = s > 0 ? P.WL : P.WR;
            b.p(w).pivot(w, s * (q.bw / 2 - 0.06), q.by + 0.28, -0.05).box(s * (q.bw / 2 + 0.34), q.by + 0.28, -0.1, 0.2, 0.82, 0.8, dark(c.c1, 0.1), { r: 0.08, rz: s * -Math.PI / 2, t: [0.7, 0.5] });
        }
        return finish(b, c, q, { kind: 'bird', wing: { fold: 1.46, sweep: 0.1, run: 0.5 }, st: [q.top - 0.02, -0.28, q.bw * 0.86, 0], mo: [q.hy - 0.22, q.hf + 0.5], flapHz: 6 });
    },
    lamb(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.5, bh: 1.36, bl: 1.95, br: 0.5, leg: 0.8, lw: 0.36, legC: c.c2, foot: c.c3, footH: 0.2, hw: 1.22, hh: 1.2, hl: 1.1, hc: c.c2, hy: 0.25, hz: 0.32 }), w2 = dark(c.c1, 0.07);
        b.p(P.BODY);
        for (const s of SIDES) for (const z of [0.52, -0.5]) b.box(s * 0.5, q.top - 0.12, z, 0.95, 0.66, 0.95, z > 0 ? c.c1 : w2, { r: 0.28, q: 2 });
        for (const s of SIDES) b.box(s * (q.bw / 2 - 0.02), q.by - 0.05, 0, 0.36, 0.95, 1.5, w2, { r: 0.16, q: 2 });
        b.box(0, q.by, -q.fz - 0.02, 1.2, 1.1, 0.5, c.c1, { r: 0.24, q: 2 }).box(0, q.by + 0.16, q.fz - 0.04, 1.25, 1.0, 0.5, c.c1, { r: 0.24, q: 2 });
        b.p(P.HEAD).box(0, q.ht - 0.04, q.hz - 0.14, 1.38, 0.62, 1.02, c.c1, { r: 0.26, q: 2 }).box(0, q.ht - 0.14, q.hf - 0.12, 0.84, 0.44, 0.4, c.c1, { r: 0.18, q: 2 });
        b.box(0, q.hy - 0.26, q.hf + 0.02, 0.28, 0.17, 0.08, 0xe09aa6, { r: 0.05 });
        eyes(b, 0.33, q.hy + 0.06, q.hf, 0.26, 0.34, { white: true });
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.58, q.hy + 0.2, q.hz - 0.05).box(s * 0.88, q.hy + 0.1, q.hz - 0.05, 0.66, 0.28, 0.4, c.c2, { r: 0.1, rz: s * -0.4 }).box(s * 0.9, q.hy + 0.08, q.hz + 0.11, 0.42, 0.14, 0.1, 0xe09aa6, { r: 0.04, rz: s * -0.4 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.4, -q.fz).box(0, q.top - 0.42, -q.fz - 0.24, 0.46, 0.46, 0.4, c.c1, { r: 0.18, q: 2 });
        return finish(b, c, q, { ear: 1, ht: [q.ht + 0.26, q.hz - 0.1, 1.3], cp: { pts: [[q.top + 0.26, q.fz - 0.5], [q.top + 0.27, -q.fz + 0.1], [q.top - 0.5, -q.fz - 0.5]], w: q.bw + 0.16 }, st: [q.top + 0.2, -0.08, q.bw, 0] });
    },
    fox(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.25, bh: 1.15, bl: 2.1, leg: 0.85, lw: 0.4, legC: c.c3, foot: c.c3, footH: 0.3, hw: 1.6, hh: 1.3, hl: 1.3, hy: 0.3, hz: 0.3 });
        b.p(P.BODY).box(0, q.by - 0.02, q.fz - 0.02, 0.92, 0.96, 0.36, c.c2, { r: 0.18, q: 2 });
        b.p(P.HEAD).box(0, q.hy - 0.3, q.hf + 0.2, 0.66, 0.5, 0.62, c.c2, { r: 0.18, q: 2 }).box(0, q.hy - 0.13, q.hf + 0.52, 0.26, 0.2, 0.14, c.c3, { r: 0.07 });
        for (const s of SIDES) b.box(s * 0.74, q.hy - 0.34, q.hz + 0.28, 0.5, 0.56, 0.62, c.c2, { r: 0.14, b: [0.35, 0.7], rz: s * 0.25 });
        eyes(b, 0.42, q.hy + 0.14, q.hf, 0.34, 0.44);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.52, q.ht - 0.1, q.hz).box(s * 0.52, q.ht + 0.32, q.hz - 0.04, 0.66, 0.94, 0.28, c.c1, { t: [0.1, 0.5], r: 0.08 });
            b.box(s * 0.52, q.ht + 0.66, q.hz - 0.04, 0.3, 0.34, 0.24, c.c3, { t: [0.1, 0.5], r: 0.05 }).box(s * 0.52, q.ht + 0.22, q.hz + 0.1, 0.38, 0.56, 0.1, c.c2, { t: [0.1, 1], r: 0.03 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.1);
        chain(b, [[q.top - 0.32, -q.fz + 0.14], [q.top + 0.18, -q.fz - 0.62], [q.top + 0.72, -q.fz - 1.25], [q.top + 1.02, -q.fz - 1.78]], [0.6, 0.78, 0.62], [c.c1, c.c1, c.c2], { q: 2, tip: [0.4, 0.4] });
        return finish(b, c, q, { ear: -1, mo: [q.hy - 0.36, q.hf + 0.56] });
    },
    horse(b, c) { return equine(b, c, false); },
    unicorn(b, c) { return equine(b, c, true); },
    goat(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.3, bh: 1.2, bl: 2.0, leg: 0.95, lw: 0.36, foot: c.c3, footH: 0.22, hw: 1.26, hh: 1.2, hl: 1.2, hy: 0.52, hz: 0.36 });
        b.p(P.BODY).box(0, q.top + 0.04, q.fz - 0.2, 0.9, 0.7, 0.8, c.c1, { r: 0.24, q: 2 }).box(0, q.top - 0.2, -0.52, q.bw + 0.03, 0.62, 0.8, c.c2, { r: 0.18 });
        b.p(P.HEAD).box(0, q.hy - 0.3, q.hf + 0.1, 0.74, 0.52, 0.42, light(c.c1, 0.5), { r: 0.18, q: 2 }).box(0, q.hy - 0.17, q.hf + 0.32, 0.26, 0.16, 0.08, c.c3, { r: 0.05 });
        b.box(0, q.hy - 0.76, q.hf - 0.02, 0.32, 0.5, 0.24, c.c2, { b: [0.3, 0.5], r: 0.06 });
        for (const s of SIDES) {
            b.seg(s * 0.32, q.ht - 0.1, q.hz - 0.08, s * 0.44, q.ht + 0.56, q.hz - 0.46, 0.26, 0.26, c.c3, { r: 0.08, t: [0.8, 0.8] });
            b.seg(s * 0.44, q.ht + 0.5, q.hz - 0.42, s * 0.54, q.ht + 0.62, q.hz - 1.0, 0.2, 0.2, c.c3, { r: 0.06, t: [0.4, 0.4] });
        }
        eyes(b, 0.36, q.hy + 0.14, q.hf, 0.3, 0.38);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.6, q.hy + 0.3, q.hz - 0.2).box(s * 0.9, q.hy + 0.18, q.hz - 0.2, 0.62, 0.24, 0.36, c.c2, { r: 0.09, rz: s * -0.42 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.15, -q.fz + 0.05);
        chain(b, [[q.top - 0.15, -q.fz + 0.05], [q.top + 0.42, -q.fz - 0.26]], [0.28], c.c1);
        return finish(b, c, q, { ear: 1, ht: [q.ht, q.hz + 0.08, 1.05], mo: [q.hy - 0.4, q.hf + 0.42] });
    },
    raccoon(b, c) {
        const lt = light(c.c1, 0.36), q = quadBase(b, { c1: c.c1, bw: 1.46, bh: 1.25, bl: 1.9, br: 0.46, leg: 0.6, lw: 0.44, legC: mixC(c.c1, c.c2, 0.45), foot: c.c2, footH: 0.3, hw: 1.66, hh: 1.3, hl: 1.25, hy: 0.3, hz: 0.3 });
        b.p(P.BODY).box(0, q.by - 0.04, q.fz - 0.04, 0.9, 0.84, 0.26, lt, { r: 0.14 });
        b.p(P.HEAD);
        for (const s of SIDES) {
            b.box(s * 0.44, q.hy + 0.08, q.hf, 0.7, 0.52, 0.08, c.c2, { r: 0.2, rz: s * -0.16 }).box(s * 0.46, q.hy + 0.43, q.hf, 0.62, 0.13, 0.07, c.c3, { r: 0.05, rz: s * -0.16 });
            b.box(s * 0.84, q.hy - 0.22, q.hz + 0.2, 0.34, 0.56, 0.56, lt, { r: 0.12, b: [0.4, 0.7], rz: s * 0.25 });
        }
        b.box(0, q.hy + 0.02, q.hf, 0.34, 0.34, 0.07, c.c2, { r: 0.1 });
        b.box(0, q.hy - 0.32, q.hf + 0.1, 0.74, 0.46, 0.38, c.c3, { r: 0.17, q: 2 }).box(0, q.hy - 0.19, q.hf + 0.31, 0.26, 0.18, 0.1, c.c2, { r: 0.06 });
        eyes(b, 0.43, q.hy + 0.08, q.hf + 0.04, 0.26, 0.32, { white: true });
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.58, q.ht - 0.08, q.hz).box(s * 0.58, q.ht + 0.12, q.hz, 0.52, 0.5, 0.24, c.c3, { r: 0.2, q: 2 }).box(s * 0.58, q.ht + 0.1, q.hz + 0.07, 0.32, 0.32, 0.16, c.c2, { r: 0.12 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.35, -q.fz + 0.1);
        chain(b, [[q.top - 0.38, -q.fz + 0.14], [q.top - 0.14, -q.fz - 0.3], [q.top + 0.14, -q.fz - 0.66], [q.top + 0.46, -q.fz - 0.96], [q.top + 0.82, -q.fz - 1.16], [q.top + 1.14, -q.fz - 1.22]], [0.52, 0.62, 0.64, 0.58, 0.44], [c.c1, c.c2], { q: 2 });
        return finish(b, c, q, { ear: -1 });
    },
    turtle(b, c) {
        const leg = 0.38, rim = dark(c.c2, 0.28), sc = light(c.c2, 0.24), q = { leg, by: 1.0, top: 1.74, fz: 1.15, bw: 2.0, bh: 1.24, bl: 2.3, lx: 0.86, lz: 0.78 };
        b.p(P.BODY).pivot(P.BODY, 0, q.by, 0).box(0, 0.6, 0, 1.72, 0.44, 2.0, c.c3, { r: 0.2, q: 2 }).box(0, 0.8, 0, 2.16, 0.3, 2.42, rim, { r: 0.14, q: 2 }).box(0, 1.22, 0, 1.96, 1.04, 2.2, c.c2, { r: 0.5, q: 2 });
        b.box(0, 1.72, 0, 0.84, 0.14, 0.94, sc, { r: 0.06 });
        for (const s of SIDES) for (const z of [0.62, -0.62]) b.box(s * 0.66, 1.55, z, 0.52, 0.14, 0.62, sc, { r: 0.06, rz: s * -0.5, rx: z > 0 ? 0.38 : -0.38 });
        for (const [part, sx, sz] of LEGS) b.p(part).pivot(part, sx * 0.74, 0.62, sz * 0.72).box(sx * 0.9, 0.32, sz * 0.82, 0.58, 0.64, 0.62, c.c1, { r: 0.22, q: 2 }).box(sx * 0.9, 0.1, sz * 0.82 + 0.3, 0.44, 0.14, 0.1, c.c3, { r: 0.04 });
        b.p(P.HEAD).pivot(P.HEAD, 0, 0.84, 1.0).box(0, 0.84, 1.2, 0.62, 0.56, 0.8, c.c1, { r: 0.2 }).box(0, 1.1, 1.78, 1.1, 0.98, 1.02, c.c1, { r: 0.32, q: 2 });
        b.box(0, 0.84, 2.29, 0.3, 0.05, 0.04, dark(c.c1, 0.5), { q: 0 });
        blush(b, 0.38, 0.96, 2.28);
        eyes(b, 0.3, 1.24, 2.28, 0.28, 0.36);
        b.p(P.TAIL).pivot(P.TAIL, 0, 0.6, -1.0).seg(0, 0.62, -1.0, 0, 0.46, -1.56, 0.32, 0.26, c.c1, { r: 0.08, t: [0.3, 0.4] });
        return finish(b, c, q, { shell: true, gait: 'crawl', ht: [1.59, 1.74, 1.1], hc: [1.1, 1.78, 0.55], nk: { p: P.HEAD, yt: 1.14, zt: 1.02, yf: 0.6, zf: 1.3, hw: 0.36 }, cp: { pts: [[1.5, 0.9], [1.82, 0], [1.3, -1.12], [0.7, -1.5]], w: 1.7 }, st: [1.74, 0, 1.6, 0], mo: [0.84, 2.5], lieHead: 0 });
    },
    deer(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.15, bh: 1.1, bl: 1.95, leg: 1.25, lw: 0.3, foot: c.c3, footH: 0.22, noHead: true }), T0 = q.top, F = q.fz;
        b.p(P.BODY).box(0, q.by - 0.04, q.fz - 0.04, 0.8, 0.8, 0.24, c.c2, { r: 0.14 });
        for (const s of SIDES) {
            for (const [x, z] of [[0.3, 0.5], [0.34, -0.08], [0.26, -0.62]]) b.box(s * x, T0 + 0.0, z, 0.22, 0.08, 0.22, c.c2, { r: 0.03 });
            for (const [y, z] of [[0.3, 0.22], [0.36, -0.46], [0.5, -0.1]]) b.box(s * q.bw / 2, T0 - y, z, 0.08, 0.2, 0.2, c.c2, { r: 0.03 });
        }
        b.p(P.HEAD).pivot(P.HEAD, 0, T0 - 0.25, F - 0.22).seg(0, T0 - 0.45, F - 0.36, 0, T0 + 0.78, F + 0.3, 0.64, 0.7, c.c1, { r: 0.24, q: 2 }).seg(0, T0 - 0.4, F - 0.06, 0, T0 + 0.5, F + 0.5, 0.42, 0.3, c.c2, { r: 0.1 });
        const hy = T0 + 1.08, hz = F + 0.52, hf = hz + 0.58;
        b.box(0, hy, hz, 1.26, 1.16, 1.16, c.c1, { r: 0.34, q: 2 }).box(0, hy - 0.28, hf + 0.04, 0.68, 0.5, 0.4, light(c.c2, 0.2), { r: 0.17, q: 2 }).box(0, hy - 0.14, hf + 0.25, 0.26, 0.18, 0.1, c.c3, { r: 0.06 });
        for (const s of SIDES) b.seg(s * 0.26, hy + 0.5, hz - 0.12, s * 0.32, hy + 0.9, hz - 0.18, 0.16, 0.16, c.c3, { r: 0.05, t: [0.6, 0.6] });
        blush(b, 0.46, hy - 0.2, hf);
        eyes(b, 0.39, hy + 0.12, hf, 0.32, 0.42);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.52, hy + 0.36, hz - 0.2);
            b.seg(s * 0.5, hy + 0.34, hz - 0.2, s * 1.2, hy + 0.84, hz - 0.3, 0.4, 0.18, c.c1, { r: 0.07, t: [0.45, 1] }).seg(s * 0.6, hy + 0.42, hz - 0.1, s * 1.1, hy + 0.78, hz - 0.2, 0.2, 0.08, c.c2, { r: 0.03, t: [0.45, 1] });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, T0 - 0.15, -F + 0.05);
        b.seg(0, T0 - 0.18, -F + 0.06, 0, T0 + 0.3, -F - 0.24, 0.32, 0.22, c.c1, { r: 0.08 }).seg(0, T0 - 0.2, -F - 0.02, 0, T0 + 0.26, -F - 0.32, 0.24, 0.12, c.c2, { r: 0.05 });
        return finish(b, c, q, { ear: -1, neck: true, ht: [hy + 0.58, hz - 0.04, 1.2], hc: [hy, hz, 0.62], nk: { p: P.HEAD, yt: T0 + 0.36, zt: F - 0.36, yf: T0 - 0.12, zf: F + 0.34, hw: 0.34 }, mo: [hy - 0.34, hf + 0.4] });
    },
    bear(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.76, bh: 1.55, bl: 2.15, br: 0.58, leg: 0.6, lw: 0.62, legC: c.c2, hw: 1.86, hh: 1.6, hl: 1.4, hy: 0.3, hz: 0.25 });
        b.p(P.BODY).box(0, q.by + 0.03, q.fz - 0.42, q.bw + 0.05, q.bh + 0.05, 0.74, c.c2, { r: 0.56, q: 2 }).box(0, q.by + 0.1, -q.fz - 0.08, 0.44, 0.44, 0.3, c.c1, { r: 0.16, q: 2 });
        b.p(P.HEAD);
        for (const s of SIDES) b.box(s * 0.46, q.hy + 0.08, q.hf, 0.6, 0.68, 0.08, c.c2, { r: 0.26, rz: s * -0.32 });
        b.box(0, q.hy - 0.34, q.hf + 0.08, 0.76, 0.48, 0.3, WHITE, { r: 0.18, q: 2 }).box(0, q.hy - 0.2, q.hf + 0.25, 0.28, 0.19, 0.1, c.c3, { r: 0.07 });
        blush(b, 0.66, q.hy - 0.34, q.hf);
        eyes(b, 0.45, q.hy + 0.1, q.hf + 0.04, 0.3, 0.36, { c: 0x08080a, glint: 1.3 });
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.72, q.ht - 0.14, q.hz - 0.1).box(s * 0.76, q.ht + 0.04, q.hz - 0.1, 0.6, 0.54, 0.36, c.c2, { r: 0.22, q: 2 });
        }
        return finish(b, c, q, { ear: -1 });
    },
    penguin(b, c) {
        const q = birdBase(b, { c1: c.c1, bw: 1.5, bh: 2.0, bl: 1.3, br: 0.56, leg: 0.22, feet: c.c3, hw: 1.46, hh: 1.16, hl: 1.3, hy: 0.36, hz: 0.04, fx: 0.38 });
        b.p(P.BODY).box(0, q.by - 0.1, q.fz - 0.07, 1.12, 1.62, 0.2, c.c2, { r: 0.44, q: 2 }).box(0, q.leg + 0.24, -q.fz - 0.02, 0.5, 0.3, 0.4, c.c1, { t: [0.4, 0.6], rx: -0.9, r: 0.08 });
        b.p(P.HEAD);
        for (const s of SIDES) b.box(s * 0.36, q.hy + 0.0, q.hf - 0.03, 0.64, 0.7, 0.1, c.c2, { r: 0.3, q: 2 });
        b.box(0, q.hy - 0.2, q.hf + 0.2, 0.38, 0.2, 0.44, c.c3, { r: 0.08, t: [1, 1] }).box(0, q.hy - 0.31, q.hf + 0.14, 0.3, 0.1, 0.3, dark(c.c3, 0.16), { r: 0.04 });
        blush(b, 0.52, q.hy - 0.18, q.hf + 0.03);
        eyes(b, 0.36, q.hy + 0.08, q.hf + 0.03, 0.26, 0.34);
        for (const s of SIDES) {
            const w = s > 0 ? P.WL : P.WR;
            b.p(w).pivot(w, s * (q.bw / 2 - 0.06), q.by + 0.5, 0).box(s * (q.bw / 2 + 0.5), q.by + 0.5, 0, 0.18, 1.15, 0.64, c.c1, { r: 0.07, rz: s * -Math.PI / 2, t: [0.8, 0.5] });
        }
        return finish(b, c, q, { kind: 'bird', wing: { fold: 1.26, sweep: 0, run: 0.35 }, ride: { pitch: 1.36, belly: true }, st: [q.by + 0.15, -q.fz + 0.02, q.bw * 0.86, -Math.PI / 2 + 0.06], mo: [q.hy - 0.24, q.hf + 0.5], flapHz: 5 });
    },
    alpaca(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.4, bh: 1.3, bl: 2.05, br: 0.5, leg: 1.12, lw: 0.44, foot: c.c2, footH: 0.42, noHead: true }), T0 = q.top, F = q.fz, w2 = dark(c.c1, 0.06);
        b.p(P.BODY);
        for (const s of SIDES) { b.box(s * 0.44, T0 - 0.08, -0.35, 0.9, 0.56, 1.1, w2, { r: 0.24, q: 2 }); b.box(s * (q.bw / 2 - 0.02), q.by - 0.06, 0, 0.3, 0.9, 1.5, c.c1, { r: 0.14, q: 2 }); }
        b.box(0, q.by + 0.02, -F - 0.02, 1.1, 1.05, 0.44, c.c1, { r: 0.22, q: 2 }).box(0, T0 - 0.3, -F - 0.26, 0.46, 0.46, 0.34, w2, { r: 0.17, q: 2 });
        for (const [part, sx, sz] of LEGS) b.p(part).box(sx * q.lx, 0.11, sz * q.lz + 0.04, 0.5, 0.22, 0.56, c.c3, { r: 0.07 });
        b.p(P.HEAD).pivot(P.HEAD, 0, T0 - 0.3, F - 0.3).seg(0, T0 - 0.5, F - 0.42, 0, T0 + 1.42, F + 0.04, 0.96, 0.96, c.c1, { r: 0.4, q: 2 }).box(0, T0 + 0.3, F - 0.06, 1.08, 0.7, 1.04, w2, { r: 0.3, q: 2 });
        const hy = T0 + 1.74, hz = F + 0.3, hf = hz + 0.55;
        b.box(0, hy, hz, 1.12, 1.0, 1.1, c.c1, { r: 0.3, q: 2 }).box(0, hy - 0.2, hf + 0.06, 0.64, 0.5, 0.36, c.c2, { r: 0.18, q: 2 }).box(0, hy - 0.08, hf + 0.25, 0.22, 0.13, 0.06, c.c3, { r: 0.04 }).box(0, hy - 0.24, hf + 0.25, 0.05, 0.2, 0.04, c.c3, { q: 0 });
        b.box(0, hy + 0.6, hz - 0.08, 0.94, 0.52, 0.84, c.c1, { r: 0.24, q: 2 }).box(0, hy + 0.5, hz + 0.36, 0.62, 0.36, 0.32, w2, { r: 0.15, q: 2 });
        eyes(b, 0.35, hy + 0.12, hf, 0.28, 0.36);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.44, hy + 0.5, hz - 0.2).seg(s * 0.44, hy + 0.42, hz - 0.22, s * 0.7, hy + 1.06, hz - 0.3, 0.26, 0.16, c.c1, { r: 0.06, t: [0.5, 1] }).seg(s * 0.47, hy + 0.5, hz - 0.14, s * 0.68, hy + 1.0, hz - 0.22, 0.12, 0.06, c.c2, { r: 0.02 });
        }
        return finish(b, c, q, { ear: -1, neck: true, ht: [hy + 0.84, hz - 0.08, 0.92], hc: [hy + 0.1, hz, 0.66], nk: { p: P.HEAD, yt: T0 + 0.92, zt: F - 0.56, yf: T0 + 0.5, zf: F + 0.36, hw: 0.5 }, mo: [hy - 0.3, hf + 0.4], cp: { pts: [[T0 + 0.22, F - 0.7], [T0 + 0.23, -F + 0.1], [T0 - 0.5, -F - 0.5]], w: q.bw + 0.14 }, st: [T0 + 0.16, -0.2, q.bw, 0] });
    },
    owl(b, c) {
        const q = birdBase(b, { c1: c.c1, bw: 1.6, bh: 1.6, bl: 1.4, leg: 0.25, feet: c.c3, hw: 1.82, hh: 1.42, hl: 1.4, hy: 0.46, hz: 0.1, fx: 0.36 }), d1 = dark(c.c1, 0.2);
        b.p(P.BODY).box(0, q.by - 0.06, q.fz - 0.05, 1.16, 1.2, 0.16, c.c2, { r: 0.42, q: 2 }).box(0, q.leg + 0.3, -q.fz - 0.08, 0.84, 0.2, 0.56, d1, { rx: -0.5, r: 0.06 });
        for (const [x, y] of [[-0.26, 0.2], [0.24, 0.26], [0, -0.04], [-0.3, -0.3], [0.3, -0.26], [0.02, -0.5]]) b.box(x, q.by + y, q.fz + 0.03, 0.14, 0.1, 0.04, d1, { q: 0 });
        b.p(P.HEAD);
        for (const s of SIDES) b.box(s * 0.42, q.hy + 0.06, q.hf - 0.05, 1.0, 1.1, 0.08, d1, { r: 0.44, q: 2 }).box(s * 0.4, q.hy + 0.05, q.hf - 0.01, 0.84, 0.96, 0.1, c.c2, { r: 0.4, q: 2 });
        b.box(0, q.hy - 0.4, q.hf - 0.01, 0.56, 0.42, 0.1, c.c2, { b: [0.2, 1], r: 0.05 }).box(0, q.hy - 0.2, q.hf + 0.1, 0.24, 0.36, 0.22, c.c3, { b: [0.25, 0.5], r: 0.06 });
        for (const x of [-0.5, -0.18, 0.18, 0.5]) b.box(x, q.ht - 0.01, q.hz + 0.2, 0.14, 0.06, 0.2, d1, { q: 0 });
        eyes(b, 0.4, q.hy + 0.1, q.hf + 0.04, 0.36, 0.44);
        for (const s of SIDES) {
            const w = s > 0 ? P.WL : P.WR, x0 = q.bw / 2 - 0.02, y0 = q.by + 0.56;
            b.p(w).pivot(w, s * x0, y0, 0).box(s * (x0 + 0.78), y0, -0.05, 0.2, 1.6, 1.1, d1, { r: 0.08, rz: s * -Math.PI / 2, t: [1, 0.62] }).box(s * (x0 + 0.7), y0 - 0.1, -0.05, 0.08, 1.3, 0.9, c.c2, { r: 0.03, rz: s * -Math.PI / 2, t: [1, 0.62] });
            for (const z of [-0.4, -0.05, 0.3]) b.box(s * (x0 + 1.66), y0, z, 0.36, 0.14, 0.3, dark(c.c1, 0.32), { r: 0.05 });
        }
        return finish(b, c, q, { kind: 'bird', wing: { fold: 1.52, sweep: 0.04, run: 0 }, ride: { pitch: 1.2 }, st: [q.by + 0.2, -q.fz + 0.02, q.bw * 0.84, -Math.PI / 2 + 0.16], mo: [q.hy - 0.3, q.hf + 0.36], flapHz: 3.2 });
    },
    lion(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.5, bh: 1.35, bl: 2.3, leg: 0.85, lw: 0.52, foot: light(c.c1, 0.3), footH: 0.3, hw: 1.5, hh: 1.36, hl: 1.25, hy: 0.4, hz: 0.5 }), m2 = dark(c.c2, 0.16), cr = light(c.c1, 0.5);
        b.p(P.BODY).box(0, q.by + 0.06, q.fz - 0.1, 1.24, 1.1, 0.56, c.c2, { r: 0.24, q: 2 });
        b.p(P.HEAD).box(0, q.hy - 0.02, q.hz - 0.3, 2.3, 2.2, 0.86, c.c2, { r: 0.56, q: 2 });
        b.box(0, q.hy + 1.08, q.hz - 0.32, 0.9, 0.42, 0.62, m2, { r: 0.16, q: 2 }).box(0, q.hy - 1.06, q.hz - 0.2, 0.9, 0.5, 0.6, m2, { r: 0.16, q: 2 });
        for (const s of SIDES) { b.box(s * 1.14, q.hy, q.hz - 0.32, 0.42, 1.0, 0.62, m2, { r: 0.16, q: 2 }); for (const sy of SIDES) b.box(s * 0.86, q.hy + sy * 0.82, q.hz - 0.3, 0.6, 0.6, 0.66, c.c2, { r: 0.2, q: 2, rz: 0.78 }); }
        b.box(0, q.hy - 0.32, q.hf + 0.1, 0.82, 0.52, 0.38, cr, { r: 0.2, q: 2 }).box(0, q.hy - 0.14, q.hf + 0.31, 0.32, 0.21, 0.12, c.c3, { r: 0.08 });
        eyes(b, 0.41, q.hy + 0.16, q.hf, 0.32, 0.42);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.6, q.ht - 0.02, q.hz + 0.2).box(s * 0.62, q.ht + 0.16, q.hz + 0.24, 0.5, 0.46, 0.28, c.c1, { r: 0.2, q: 2 }).box(s * 0.62, q.ht + 0.14, q.hz + 0.35, 0.28, 0.26, 0.1, m2, { r: 0.1 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.08);
        chain(b, [[q.top - 0.3, -q.fz + 0.1], [q.top + 0.12, -q.fz - 0.62], [q.top + 0.72, -q.fz - 0.94]], [0.24, 0.22], c.c1);
        b.box(0, q.top + 0.9, -q.fz - 1.0, 0.46, 0.5, 0.46, c.c2, { r: 0.18, q: 2 });
        return finish(b, c, q, { ear: 0, ht: [q.hy + 1.24, q.hz + 0.0, 1.3], hc: [q.hy, q.hz, 1.0], nk: { p: P.BODY, yt: q.top + 0.04, zt: q.fz - 0.82, yf: q.top - 0.5, zf: q.fz + 0.24, hw: q.bw / 2 + 0.03 } });
    },
    tiger(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.5, bh: 1.3, bl: 2.4, leg: 0.85, lw: 0.5, foot: c.c3, footH: 0.3, hw: 1.66, hh: 1.38, hl: 1.3, hy: 0.36, hz: 0.36 });
        b.p(P.BODY).box(0, q.by - 0.02, q.fz - 0.04, 1.0, 1.0, 0.3, c.c3, { r: 0.16 });
        for (const z of [0.86, 0.42, -0.02, -0.46, -0.9]) b.box(0, q.top - 0.27, z, q.bw + 0.04, 0.62, 0.16, c.c2, { r: 0.06 });
        for (const [part, sx, sz] of LEGS) b.p(part).box(sx * q.lx, 0.66, sz * q.lz, q.lw + 0.04, 0.13, q.ld + 0.04, c.c2, { q: 0 });
        b.p(P.HEAD).box(0, q.ht - 0.04, q.hf - 0.3, 0.16, 0.12, 0.62, c.c2, { q: 0 });
        for (const s of SIDES) {
            b.box(s * 0.34, q.ht - 0.04, q.hf - 0.26, 0.14, 0.12, 0.46, c.c2, { q: 0 }).box(s * q.hw / 2, q.hy + 0.12, q.hz + 0.08, 0.08, 0.14, 0.52, c.c2, { q: 0 }).box(s * q.hw / 2, q.hy - 0.16, q.hz + 0.02, 0.08, 0.14, 0.4, c.c2, { q: 0 });
            b.box(s * 0.8, q.hy - 0.34, q.hz + 0.3, 0.44, 0.56, 0.62, c.c3, { r: 0.13, b: [0.35, 0.7], rz: s * 0.25 });
        }
        b.box(0, q.hy - 0.32, q.hf + 0.1, 0.84, 0.52, 0.38, c.c3, { r: 0.2, q: 2 }).box(0, q.hy - 0.14, q.hf + 0.31, 0.3, 0.2, 0.12, 0xe88a96, { r: 0.08 });
        eyes(b, 0.43, q.hy + 0.16, q.hf, 0.32, 0.42);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.62, q.ht - 0.08, q.hz - 0.05).box(s * 0.62, q.ht + 0.12, q.hz - 0.05, 0.54, 0.5, 0.26, c.c1, { r: 0.2, q: 2 }).box(s * 0.62, q.ht + 0.12, q.hz - 0.14, 0.5, 0.46, 0.16, c.c2, { r: 0.18 }).box(s * 0.62, q.ht + 0.1, q.hz + 0.08, 0.28, 0.26, 0.1, c.c3, { r: 0.1 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.08);
        chain(b, [[q.top - 0.32, -q.fz + 0.1], [q.top - 0.06, -q.fz - 0.44], [q.top + 0.34, -q.fz - 0.8], [q.top + 0.8, -q.fz - 0.96], [q.top + 1.22, -q.fz - 0.86], [q.top + 1.5, -q.fz - 0.6]], [0.28, 0.27, 0.26, 0.25, 0.26], [c.c1, c.c2, c.c1, c.c2, c.c2]);
        return finish(b, c, q, { ear: -1 });
    },
    elephant(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.9, bh: 1.7, bl: 2.4, br: 0.62, leg: 0.95, lw: 0.68, foot: dark(c.c1, 0.12), footH: 0.3, toe: 0, hw: 1.76, hh: 1.66, hl: 1.45, hy: 0.3, hz: 0.36 });
        for (const [part, sx, sz] of LEGS) b.p(part).box(sx * q.lx, 0.13, sz * q.lz + q.ld / 2 + 0.03, q.lw * 0.8, 0.2, 0.08, c.c3, { r: 0.04 });
        b.p(P.HEAD);
        for (const x of [-0.14, 0.06, 0.2]) b.box(x, q.ht + 0.1, q.hz + 0.1 - Math.abs(x), 0.07, 0.3, 0.07, dark(c.c1, 0.3), { q: 0, rz: -x * 2 });
        for (const s of SIDES) b.seg(s * 0.46, q.hy - 0.5, q.hf - 0.04, s * 0.54, q.hy - 0.84, q.hf + 0.42, 0.22, 0.22, c.c3, { r: 0.07, t: [0.4, 0.4] });
        blush(b, 0.66, q.hy - 0.16, q.hf);
        eyes(b, 0.54, q.hy + 0.2, q.hf, 0.3, 0.4);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.8, q.hy + 0.2, q.hz - 0.25).box(s * 1.4, q.hy + 0.05, q.hz - 0.2, 1.24, 1.56, 0.24, c.c1, { r: 0.34, q: 2, ry: s * 0.38 }).box(s * 1.45, q.hy + 0.02, q.hz - 0.08, 0.92, 1.18, 0.1, light(mixC(c.c2, 0xf0a0b0, 0.4), 0.1), { r: 0.3, q: 2, ry: s * 0.38 });
        }
        b.p(P.X).pivot(P.X, 0, q.hy - 0.2, q.hf - 0.05);
        b.seg(0, q.hy - 0.1, q.hf - 0.16, 0, q.hy - 0.74, q.hf + 0.4, 0.6, 0.6, c.c1, { r: 0.22, q: 2, ext: 0.1 }).seg(0, q.hy - 0.66, q.hf + 0.38, 0, q.hy - 1.36, q.hf + 0.5, 0.52, 0.52, c.c1, { r: 0.2, q: 2, ext: 0.12 }).seg(0, q.hy - 1.3, q.hf + 0.48, 0, q.hy - 1.72, q.hf + 0.84, 0.44, 0.44, c.c1, { r: 0.17, q: 2, ext: 0.1 }).box(0, q.hy - 1.7, q.hf + 1.0, 0.34, 0.3, 0.1, c.c2, { r: 0.08, rx: -0.7 });
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.3, -q.fz + 0.02).seg(0, q.top - 0.3, -q.fz + 0.02, 0, q.top - 1.1, -q.fz - 0.26, 0.17, 0.17, c.c1, { r: 0.05 }).box(0, q.top - 1.22, -q.fz - 0.3, 0.3, 0.36, 0.3, dark(c.c1, 0.35), { r: 0.1 });
        return finish(b, c, q, { ear: 2, trunk: true, mo: [q.hy - 1.6, q.hf + 1.05] });
    },
    wolf(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.35, bh: 1.25, bl: 2.35, leg: 1.0, lw: 0.42, foot: c.c2, footH: 0.46, hw: 1.52, hh: 1.3, hl: 1.3, hy: 0.42, hz: 0.32 }), dk = mixC(c.c1, c.c3, 0.5);
        b.p(P.BODY).box(0, q.by + 0.02, q.fz + 0.02, 1.0, 1.1, 0.5, c.c2, { r: 0.2, q: 2, b: [0.5, 0.8] });
        b.box(0, q.top - 0.04, -0.2, 0.95, 0.24, 1.9, dk, { r: 0.1 });
        b.p(P.HEAD).box(0, q.ht - 0.05, q.hz - 0.12, 0.92, 0.16, 0.9, dk, { r: 0.07 }).box(0, q.hy - 0.28, q.hf + 0.26, 0.66, 0.52, 0.78, c.c2, { r: 0.17, q: 2 }).box(0, q.hy - 0.08, q.hf + 0.64, 0.28, 0.21, 0.14, c.c3, { r: 0.08 });
        for (const s of SIDES) b.box(s * 0.78, q.hy - 0.36, q.hz + 0.12, 0.34, 0.6, 0.6, c.c2, { r: 0.1, b: [0.2, 0.5], rz: s * 0.4 });
        eyes(b, 0.41, q.hy + 0.14, q.hf, 0.32, 0.4);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.5, q.ht - 0.1, q.hz - 0.1).box(s * 0.5, q.ht + 0.36, q.hz - 0.12, 0.54, 1.0, 0.28, c.c1, { t: [0.1, 0.5], r: 0.08 }).box(s * 0.5, q.ht + 0.7, q.hz - 0.12, 0.26, 0.34, 0.24, c.c3, { t: [0.1, 0.5], r: 0.05 }).box(s * 0.5, q.ht + 0.26, q.hz + 0.02, 0.3, 0.6, 0.1, c.c2, { t: [0.1, 1], r: 0.03 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.top - 0.25, -q.fz + 0.1);
        chain(b, [[q.top - 0.26, -q.fz + 0.14], [q.top - 0.62, -q.fz - 0.6], [q.top - 1.14, -q.fz - 1.08], [q.top - 1.5, -q.fz - 1.3]], [0.5, 0.64, 0.5], [c.c1, c.c1, c.c3], { q: 2, tip: [0.35, 0.35] });
        return finish(b, c, q, { ear: -1, mo: [q.hy - 0.34, q.hf + 0.7] });
    },
    dragon(b, c) {
        const q = quadBase(b, { c1: c.c1, bw: 1.6, bh: 1.45, bl: 2.3, br: 0.52, leg: 0.8, lw: 0.56, foot: dark(c.c1, 0.16), footH: 0.3, toe: 0, hw: 1.62, hh: 1.36, hl: 1.36, hy: 0.4, hz: 0.44 }), dk = dark(c.c1, 0.22);
        b.p(P.BODY).box(0, q.by + 0.04, q.fz - 0.02, 1.12, 1.02, 0.22, c.c2, { r: 0.1 });
        for (const z of [0.56, 0, -0.56]) b.box(0, q.leg + 0.03, z, 1.22, 0.2, 0.5, c.c2, { r: 0.07 });
        for (const z of [0.72, 0.22, -0.28, -0.78]) b.box(0, q.top + 0.17, z, 0.2, 0.44, 0.42, c.c3, { t: [0.3, 0.2], r: 0.05 });
        for (const [part, sx, sz] of LEGS) for (const x of [-0.17, 0.17]) b.p(part).box(sx * q.lx + x, 0.1, sz * q.lz + q.ld / 2 + 0.06, 0.13, 0.17, 0.16, c.c2, { r: 0.04 });
        b.p(P.HEAD).box(0, q.hy - 0.22, q.hf + 0.26, 1.02, 0.7, 0.72, c.c1, { r: 0.25, q: 2 }).box(0, q.hy - 0.52, q.hf + 0.2, 0.88, 0.2, 0.64, c.c2, { r: 0.08 }).box(0, q.ht + 0.14, q.hz - 0.22, 0.18, 0.36, 0.52, c.c3, { t: [0.3, 0.3], r: 0.05 });
        for (const s of SIDES) {
            b.box(s * 0.25, q.hy - 0.0, q.hf + 0.6, 0.13, 0.11, 0.07, dark(c.c1, 0.55), { q: 0 }).box(s * 0.3, q.hy - 0.66, q.hf + 0.5, 0.11, 0.18, 0.09, WHITE, { b: [0.3, 0.3], r: 0.02 });
            b.seg(s * 0.46, q.ht - 0.12, q.hz - 0.2, s * 0.66, q.ht + 0.62, q.hz - 0.78, 0.32, 0.32, c.c3, { r: 0.1, t: [0.25, 0.25] }).box(s * 0.43, q.hy + 0.5, q.hf - 0.06, 0.54, 0.15, 0.22, dk, { r: 0.06, rz: s * -0.12 });
        }
        eyes(b, 0.43, q.hy + 0.18, q.hf, 0.34, 0.44);
        for (const s of SIDES) {
            const e = s > 0 ? P.EARL : P.EARR;
            b.p(e).pivot(e, s * 0.78, q.hy, q.hz - 0.2).box(s * 0.98, q.hy + 0.02, q.hz - 0.3, 0.56, 0.62, 0.13, c.c3, { r: 0.05, ry: s * 0.6, t: [0.4, 1], rz: s * -0.5 });
        }
        b.p(P.TAIL).pivot(P.TAIL, 0, q.by, -q.fz + 0.25);
        chain(b, [[q.by + 0.0, -q.fz + 0.3], [q.by - 0.28, -q.fz - 0.8], [q.by - 0.34, -q.fz - 1.6], [q.by - 0.04, -q.fz - 2.22]], [0.82, 0.58, 0.38], c.c1, { q: 2 });
        b.box(0, q.by + 0.14, -q.fz - 2.5, 0.14, 0.52, 0.52, c.c3, { r: 0.05, rx: Math.PI / 4 }).box(0, q.by + 0.12, -q.fz - 1.0, 0.16, 0.34, 0.34, c.c3, { t: [0.3, 0.2], r: 0.04 }).box(0, q.by - 0.02, -q.fz - 1.66, 0.14, 0.28, 0.3, c.c3, { t: [0.3, 0.2], r: 0.04 });
        for (const s of SIDES) {
            const w = s > 0 ? P.WL : P.WR, y0 = q.top - 0.08, z0 = 0.36;
            b.p(w).pivot(w, s * 0.46, y0, z0);
            b.seg(s * 0.44, y0, z0, s * 1.5, y0 + 0.42, z0 + 0.1, 0.24, 0.24, c.c1, { r: 0.08 }).seg(s * 1.46, y0 + 0.4, z0 + 0.1, s * 2.72, y0 + 0.2, z0 - 0.1, 0.2, 0.2, c.c1, { r: 0.07 });
            for (const [x, z, w2] of [[2.7, -1.46, 0.13], [2.0, -1.3, 0.12], [1.3, -1.0, 0.12]]) b.seg(s * (x > 2.5 ? 2.72 : 1.5), y0 + (x > 2.5 ? 0.2 : 0.4), z0, s * x, y0 + 0.02, z0 + z, w2, w2, dk, { r: 0.04 });
            b.box(s * 1.62, y0 + 0.16, z0 - 0.6, 2.2, 0.06, 1.2, c.c2, { q: 0, rz: s * 0.1, ry: s * 0.08 }).box(s * 2.26, y0 + 0.1, z0 - 1.02, 1.0, 0.06, 0.74, c.c2, { q: 0, ry: s * 0.3 });
        }
        return finish(b, c, q, { ear: 2, wing: { fold: -1.06, sweep: 0.62, run: 0 }, mo: [q.hy - 0.4, q.hf + 0.72], flapHz: 2.5, cp: { pts: [[q.top + 0.5, q.fz - 0.6], [q.top + 0.52, -q.fz + 0.12], [q.top - 0.3, -q.fz - 0.5]], w: 0.9 }, st: [q.top + 0.02, -0.12, q.bw, 0] });
    },
};
// the pony and the unicorn: long legs, a neck, a long face, a mane and a flowing tail (the unicorn: a horn, hair in pastel strands)
function equine(b, c, uni) {
    const q = quadBase(b, { c1: c.c1, bw: 1.35, bh: 1.3, bl: 2.6, leg: 1.32, lw: 0.42, foot: c.c3, footH: 0.3, noHead: true }), T0 = q.top, F = q.fz;
    const hair = uni ? [c.c2, 0x9ad8ff, 0xfff08a, 0xc9a0ff] : [c.c2, dark(c.c2, 0.18), c.c2, dark(c.c2, 0.18)], mz = uni ? light(c.c2, 0.55) : light(c.c1, 0.3);
    if (!uni) { for (const [part, sx, sz] of LEGS) b.p(part).box(sx * q.lx, 0.52, sz * q.lz, q.lw + 0.03, 0.44, q.lw + 0.03, WHITE, { r: 0.1, sh: 0.98 }); }
    if (uni) for (const s of SIDES) { b.p(P.BODY).box(s * (q.bw / 2 + 0.01), q.by + 0.1, -0.7, 0.06, 0.34, 0.34, c.c3, { q: 0, rx: Math.PI / 4 }).box(s * (q.bw / 2 + 0.01), q.by + 0.1, -0.7, 0.06, 0.34, 0.34, c.c3, { q: 0 }); }
    b.p(P.HEAD).pivot(P.HEAD, 0, T0 - 0.3, F - 0.26).seg(0, T0 - 0.56, F - 0.46, 0, T0 + 1.06, F + 0.46, 0.82, 0.96, c.c1, { r: 0.3, q: 2 });
    const hy = T0 + 1.3, hz = F + 0.72, hf = hz + 0.54;
    b.box(0, hy, hz, 1.04, 1.04, 1.08, c.c1, { r: 0.32, q: 2 }).box(0, hy - 0.3, hf + 0.2, 0.82, 0.74, 0.84, mz, { r: 0.27, q: 2 });
    for (const s of SIDES) b.box(s * 0.19, hy - 0.2, hf + 0.62, 0.11, 0.15, 0.05, dark(mz, 0.5), { q: 0 });
    if (!uni) b.box(0, hy + 0.14, hf + 0.0, 0.26, 0.56, 0.06, WHITE, { r: 0.03 });
    if (uni) { blush(b, 0.42, hy - 0.08, hf, c.c2); b.seg(0, hy + 0.42, hz + 0.34, 0, hy + 1.42, hz + 0.72, 0.3, 0.3, c.c3, { r: 0.08, t: [0.2, 0.2] }); for (const k of [0.25, 0.5, 0.72]) b.seg(0, hy + 0.42 + k, hz + 0.34 + k * 0.38, 0, hy + 0.5 + k, hz + 0.37 + k * 0.38, 0.33 - k * 0.24, 0.33 - k * 0.24, light(c.c3, 0.45), { q: 0 }); }
    eyes(b, 0.36, hy + 0.16, hf, 0.3, 0.4);
    // the mane: strands down the back of the neck, a forelock between the ears
    for (let i = 0; i < 4; i++) { const k = i / 4, k2 = (i + 1) / 4, y = (a) => T0 - 0.2 + a * 1.75, z = (a) => F - 0.8 + a * 1.06; b.seg(0, y(k), z(k), 0, y(k2), z(k2), uni ? 0.5 : 0.36, uni ? 0.62 : 0.5, hair[i % hair.length], { r: 0.12, ext: 0.16 }); }
    b.box(0, hy + 0.52, hz + 0.2, 0.52, 0.34, 0.66, hair[0], { r: 0.14, q: 2 }).box(0, hy + 0.44, hf - 0.02, uni ? 0.3 : 0.34, uni ? 0.26 : 0.36, 0.2, hair[uni ? 1 : 0], { r: 0.08, b: [0.5, 1] });
    for (const s of SIDES) {
        const e = s > 0 ? P.EARL : P.EARR;
        b.p(e).pivot(e, s * 0.36, hy + 0.46, hz - 0.2).box(s * 0.38, hy + 0.74, hz - 0.22, 0.32, 0.52, 0.2, c.c1, { t: [0.15, 0.6], r: 0.06 }).box(s * 0.38, hy + 0.7, hz - 0.13, 0.16, 0.3, 0.07, uni ? c.c2 : dark(c.c1, 0.3), { t: [0.15, 1], r: 0.02 });
    }
    b.p(P.TAIL).pivot(P.TAIL, 0, T0 - 0.2, -F + 0.06);
    const tl = [[T0 - 0.18, -F + 0.1], [T0 - 0.6, -F - 0.42], [T0 - 1.3, -F - 0.62], [T0 - 1.95, -F - 0.56]];
    if (uni) for (const [x, k] of [[-0.17, 1], [0, 0], [0.17, 2]]) for (let i = 0; i < 3; i++) b.seg(x, tl[i][0], tl[i][1], x * 1.3, tl[i + 1][0], tl[i + 1][1] + (k === 0 ? 0 : 0.1), 0.26, 0.4, hair[(k + i) % 4], { r: 0.09, ext: 0.14, ...(i === 2 ? { t: [0.5, 0.5] } : {}) });
    else chain(b, tl, [0.42, 0.46, 0.4], [hair[0], hair[1], hair[0]], { tip: [0.5, 0.5] });
    return finish(b, c, q, { ear: -1, neck: true, ht: [hy + 0.66, hz + (uni ? -0.1 : 0.08), 0.98], hc: [hy + 0.05, hz + 0.2, 0.74], nk: { p: P.HEAD, yt: T0 + 0.38, zt: F - 0.5, yf: T0 - 0.2, zf: F + 0.4, hw: 0.43 }, mo: [hy - 0.5, hf + 0.66], st: [T0, -0.1, q.bw, 0] });
}
const models = new Map();
function modelOf(id) {
    let m = models.get(id);
    if (!m) { const sp = species(id) || SPECIES[0]; m = PLANS[sp.plan](new Builder(), sp); models.set(id, m); }
    return m;
}

// ----- what they wear: built for each animal's own head, neck and back, drawn with the pet's own pose -----
// a collar: a band round the ring nk, th tall and dp thick
function ring(b, nk, th, dp, c, o) {
    const dy = nk.yf - nk.yt, dz = nk.zf - nk.zt, rx = Math.atan2(-dy, dz), w = nk.hw * 2 + dp;
    b.box(0, nk.yf, nk.zf, w, th, dp, c, { r: dp * 0.3, rx, ...(o || {}) }).box(0, nk.yt, nk.zt, w, th, dp, c, { r: dp * 0.3, rx, ...(o || {}) });
    for (const s of SIDES) b.seg(s * nk.hw, nk.yt, nk.zt, s * nk.hw, nk.yf, nk.zf, dp, th, c, { r: dp * 0.3, ...(o || {}) });
    return rx;
}
function accGeo(m, id) {
    const b = new Builder(), a = ACCS.find((x) => x.id === id), c = a.c1, [hy, hz, hw] = m.ht, k = Math.max(0.6, Math.min(1.2, hw / 1.5)), nk = m.nk;
    const fwd = (d, up) => { const dy = nk.yf - nk.yt, dz = nk.zf - nk.zt, l = Math.hypot(dy, dz) || 1; return [nk.yf + dy / l * d + dz / l * up, nk.zf + dz / l * d - dy / l * up]; };   // a point off the front of the collar
    if (id === 'bow') {
        b.p(P.HEAD);
        const x = hw * 0.26, y = hy + 0.16 * k, z = hz + 0.08;
        for (const s of SIDES) b.box(x + s * 0.3 * k, y + 0.04, z, 0.46 * k, 0.56 * k, 0.22 * k, c, { r: 0.07, rz: -s * Math.PI / 2, b: [0.4, 0.7] }).box(x + s * 0.16 * k, y - 0.26 * k, z + 0.04, 0.2 * k, 0.4 * k, 0.1 * k, dark(c, 0.12), { r: 0.04, rz: s * 0.5, b: [1.3, 1] });
        b.box(x, y + 0.04, z + 0.02, 0.24 * k, 0.26 * k, 0.26 * k, dark(c, 0.16), { r: 0.07 });
    } else if (id === 'flowers') {
        b.p(P.HEAD);
        const cols = [c, 0xff8ab4, WHITE, c, 0xc9a0ff, WHITE, 0xff8ab4], rx = hw * 0.4, rz = hw * 0.36;
        for (let i = 0; i < 8; i++) { const a0 = i / 8 * Math.PI * 2, a1 = (i + 1) / 8 * Math.PI * 2; b.seg(Math.sin(a0) * rx, hy + 0.05, hz + Math.cos(a0) * rz, Math.sin(a1) * rx, hy + 0.05, hz + Math.cos(a1) * rz, 0.12, 0.12, 0x4aa85a, { q: 0, ext: 0.08 }); }
        for (let i = 0; i < 7; i++) {
            const an = i / 7 * Math.PI * 2 + 0.2, x = Math.sin(an) * rx, z = hz + Math.cos(an) * rz, y = hy + 0.12;
            b.box(x, y, z, 0.34 * k, 0.12, 0.34 * k, cols[i], { r: 0.05, ry: an }).box(x, y, z, 0.34 * k, 0.12, 0.34 * k, cols[i], { r: 0.05, ry: an + Math.PI / 4 }).box(x, y + 0.07, z, 0.15 * k, 0.12, 0.15 * k, i % 2 ? 0xffd24a : 0xf08a2a, { r: 0.04, ry: an });
        }
    } else if (id === 'sunhat') {
        b.p(P.HEAD);
        const st = c, y = hy + 0.02;
        for (const ry of [0, Math.PI / 6, Math.PI / 3]) b.box(0, y + 0.05, hz, 1.84 * k, 0.1, 1.84 * k, st, { r: 0.05, ry });
        b.box(0, y + 0.34 * k, hz, 1.06 * k, 0.52 * k, 1.06 * k, light(st, 0.12), { r: 0.2 * k, q: 2 });
        b.box(0, y + 0.2 * k, hz, 1.1 * k, 0.17 * k, 1.1 * k, 0xd8483a, { r: 0.06 }).box(0.5 * k, y + 0.22 * k, hz + 0.4 * k, 0.3 * k, 0.22 * k, 0.12, 0xd8483a, { r: 0.05, ry: 0.8 });
    } else if (id === 'crown') {
        b.p(P.HEAD);
        const y = hy + 0.02, w = 0.92 * k;
        b.box(0, y + 0.16 * k, hz, w, 0.32 * k, w, c, { r: 0.05 }).box(0, y + 0.26 * k, hz, w * 0.8, 0.2 * k, w * 0.8, 0x9a2048, { r: 0.05 });
        for (let i = 0; i < 8; i++) { const an = i / 8 * Math.PI * 2, r = i % 2 ? w * 0.62 : w * 0.46; b.box(Math.sin(an) * r * (i % 2 ? 0.74 : 1), y + 0.44 * k, hz + Math.cos(an) * r * (i % 2 ? 0.74 : 1), 0.2 * k, 0.3 * k, 0.2 * k, light(c, 0.15), { t: [0.25, 0.25], r: 0.04, ry: an }); }
        for (const [x, z, g] of [[0, w / 2, 0xe8304a], [w / 2, 0, 0x3a8ae8], [-w / 2, 0, 0x3a8ae8], [0, -w / 2, 0x3ac87a]]) b.box(x, y + 0.16 * k, hz + z, 0.17 * k, 0.17 * k, 0.17 * k, g, { r: 0.05, ry: Math.PI / 4 });
    } else if (id === 'partyhat') {
        b.p(P.HEAD);
        const y = hy + 0.02, w = 0.84 * k, h = 1.15 * k, at = (f) => w * (1 - 0.92 * f);
        b.box(0, y + h / 2, hz, w, h, w, c, { t: [0.08, 0.08], r: 0.05 }).box(0, y + 0.05, hz, w + 0.12, 0.12, w + 0.12, WHITE, { r: 0.05, sh: 1.05 });
        for (const f of [0.26, 0.56]) b.box(0, y + h * f, hz, at(f) + 0.03, 0.13 * k, at(f) + 0.03, 0xffd24a, { t: [at(f + 0.06) / at(f), at(f + 0.06) / at(f)], b: [at(f - 0.06) / at(f), at(f - 0.06) / at(f)], q: 0 });
        b.box(0, y + h + 0.06, hz, 0.28 * k, 0.28 * k, 0.28 * k, 0xff5a8a, { r: 0.1, q: 2 });
    } else if (id === 'bandana') {
        b.p(nk.p);
        const rx = ring(b, nk, 0.24, 0.1, c), w = Math.min(1.5, nk.hw * 1.7), [y, z] = fwd(0.04, -0.34);
        b.box(0, y, z, w, 0.62, 0.09, c, { b: [0.06, 1], r: 0.03, rx }).box(0, y + 0.08, z + 0.05, 0.13, 0.13, 0.04, WHITE, { q: 0, rx });
        for (const s of SIDES) b.box(s * w * 0.24, y + 0.18, z + 0.05, 0.11, 0.11, 0.04, WHITE, { q: 0, rx });
    } else if (id === 'bell') {
        b.p(nk.p);
        const rx = ring(b, nk, 0.17, 0.09, 0xd8483a), [y, z] = fwd(0.12, -0.2);
        b.box(0, y, z, 0.36, 0.36, 0.34, c, { r: 0.14, q: 2, rx }).box(0, y - 0.1, z + 0.14, 0.2, 0.06, 0.1, dark(c, 0.55), { q: 0, rx }).box(-0.08, y + 0.08, z + 0.17, 0.09, 0.09, 0.03, light(c, 0.7), { q: 0, rx });
    } else if (id === 'scarf') {
        b.p(nk.p);
        const rx = ring(b, nk, 0.34, 0.14, c), [y, z] = fwd(0.1, -0.1), [y2, z2] = fwd(0.1, -0.62);
        ring(b, { ...nk, hw: nk.hw + 0.012, yt: nk.yt + 0.07, yf: nk.yf + 0.07, zt: nk.zt - 0.012, zf: nk.zf + 0.012 }, 0.07, 0.14, WHITE, { q: 0 });
        b.box(0, y, z, 0.34, 0.3, 0.24, dark(c, 0.14), { r: 0.08, rx });
        for (const s of SIDES) b.seg(s * 0.06, y, z, s * 0.26, y2 + (s > 0 ? 0 : 0.16), z2, 0.26, 0.09, c, { r: 0.03, t: [1.25, 1] }).seg(s * 0.22, y2 + 0.16 + (s > 0 ? 0 : 0.16), z2 + 0.035, s * 0.25, y2 + 0.08 + (s > 0 ? 0 : 0.16), z2 + 0.035, 0.3, 0.06, WHITE, { q: 0 });
    } else if (id === 'cape') {
        b.p(P.BODY);
        const cp = m.cp, pts = cp.pts, w = cp.w, gold = 0xffd24a;
        for (let i = 0; i < pts.length - 1; i++) b.seg(0, pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], w * (i ? 1.04 : 0.96), 0.09, i % 2 ? dark(c, 0.08) : c, { r: 0.03, ext: 0.06, ...(i === pts.length - 2 ? { t: [1.16, 1] } : {}) });
        // a gold star on it, a clasp at the neck
        const i = pts.length > 3 ? 1 : 0, dy = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dy, dz) || 1, ny = -dz / l, nz = dy / l;
        const my = (pts[i][0] + pts[i + 1][0]) / 2 + ny * 0.06, mz = (pts[i][1] + pts[i + 1][1]) / 2 + nz * 0.06;
        for (const an of [0, Math.PI / 4]) { _q3.setFromUnitVectors(UP, _d.set(0, ny, nz)).multiply(_q4.setFromAxisAngle(UP, an)); b.box(0, my, mz, 0.42, 0.04, 0.42, gold, { q: 0, quat: _q3 }); }
        b.box(0, pts[0][0] + 0.04, pts[0][1] + 0.06, w * 0.5, 0.2, 0.2, gold, { r: 0.06 });
        if (m.nk.p === P.BODY) { b.p(P.BODY); ring(b, m.nk, 0.14, 0.08, c); const [y, z] = fwd(0.05, 0); b.box(0, y, z, 0.26, 0.26, 0.1, gold, { r: 0.08, rz: Math.PI / 4 }); }
    }
    return b.geometry();
}
// a saddle on the back (tilted with it on a bird, which leans forward to be ridden)
function saddleGeo(m, id) {
    const b = new Builder(), s0 = SADDLES.find((x) => x.id === id) || SADDLES[0], c = s0.c1, [sy, sz, sw, tilt] = m.st, ct = Math.cos(tilt), sn = Math.sin(tilt);
    const W = sw + 0.1, Lg = Math.min(1.7, Math.max(1.1, m.bl * 0.62)), fl = Math.min(0.62, m.bh2 * 0.9);
    // a block in the saddle's own frame (x across, y up off the back, z forward)
    const sb = (x, y, z, w, h, d, col, o) => b.box(x, sy + y * ct - z * sn, sz + y * sn + z * ct, w, h, d, col, { ...(o || {}), rx: tilt + ((o && o.rx) || 0) });
    b.p(P.BODY);
    const flaps = (col, len, drop, out) => { for (const s of SIDES) sb(s * (W / 2 + 0.01 + (out || 0)), -(drop || fl) / 2 + 0.06, 0, 0.09, drop || fl, len, col, { r: 0.04 }); };
    const girth = (col) => { for (const s of SIDES) sb(s * (W / 2 + 0.005), -fl - 0.16, 0.05, 0.06, 0.44, 0.2, col, { q: 0 }); };
    if (id === 'blanket') {
        // a picnic blanket: red and white checks over the back and down the sides
        const nx = 4, nz = 4, cw = W / nx, cl = Lg / nz;
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) sb(-W / 2 + cw * (i + 0.5), 0.05, -Lg / 2 + cl * (j + 0.5), cw, 0.1, cl, (i + j) % 2 ? WHITE : c, { q: 0 });
        for (const s of SIDES) for (let j = 0; j < nz; j++) for (let r = 0; r < 2; r++) sb(s * (W / 2 + 0.01), -0.12 - r * 0.28, -Lg / 2 + cl * (j + 0.5), 0.08, 0.28, cl, (j + r + (s > 0 ? 0 : 1)) % 2 ? WHITE : c, { q: 0 });
        for (const s of SIDES) for (let j = 0; j < 5; j++) sb(s * (W / 2 + 0.01), -0.72, -Lg / 2 + Lg * (j + 0.5) / 5, 0.06, 0.14, 0.08, 0xffd24a, { q: 0 });
    } else {
        const lth = id === 'leather' ? c : id === 'trail' ? 0x8a5a36 : id === 'racing' ? 0x1e2230 : id === 'gold' ? 0x7a3a22 : 0x3a2a6a, pad = id === 'trail' ? 0xe8dcc0 : id === 'racing' ? WHITE : id === 'gold' ? 0x9a2048 : id === 'star' ? 0x2a2050 : dark(c, 0.3);
        sb(0, 0.04, 0, W + 0.06, 0.09, Lg + 0.16, pad, { r: 0.04 });
        flaps(pad, Lg * 0.9, fl * 0.7);
        if (id === 'racing') {
            sb(0, 0.14, -0.04, W * 0.8, 0.14, Lg * 0.62, c, { r: 0.06, q: 2 }); sb(0, 0.23, -Lg * 0.3, W * 0.7, 0.14, 0.16, c, { r: 0.05 }); sb(0, 0.215, 0, 0.16, 0.02, Lg * 0.62, WHITE, { q: 0 });
            for (const s of SIDES) { sb(s * (W / 2 + 0.06), -0.2, -0.05, 0.03, 0.34, 0.4, c, { q: 0 }); sb(s * (W / 2 + 0.08), -0.2, -0.05, 0.02, 0.2, 0.08, WHITE, { q: 0 }); }
        } else {
            sb(0, 0.17, -0.02, W * 0.86, 0.2, Lg * 0.8, id === 'star' ? c : id === 'gold' ? c : c, { r: 0.09, q: 2 });
            sb(0, 0.34, -Lg * 0.38, W * 0.8, 0.32, 0.2, id === 'gold' ? light(c, 0.2) : dark(c, 0.1), { r: 0.08, q: 2, rx: -0.2 });
            sb(0, 0.34, Lg * 0.38, 0.3, 0.3, 0.2, id === 'gold' ? light(c, 0.2) : dark(c, 0.1), { r: 0.08, q: 2 });
            flaps(lth, Lg * 0.56, fl, 0.035);
            for (const s of SIDES) { sb(s * (W / 2 + 0.07), -fl - 0.02, 0.08, 0.05, 0.3, 0.06, 0x8a8c94, { q: 0 }); sb(s * (W / 2 + 0.09), -fl - 0.2, 0.08, 0.1, 0.07, 0.3, 0xb8bac4, { r: 0.02 }); }
        }
        girth(lth);
        if (id === 'trail') { for (const s of SIDES) { sb(s * (W / 2 + 0.2), -0.2, -Lg * 0.4, 0.3, 0.46, 0.5, 0x8a5a36, { r: 0.08 }); sb(s * (W / 2 + 0.3), -0.1, -Lg * 0.4, 0.12, 0.24, 0.52, 0x6a4226, { r: 0.04 }); sb(s * (W / 2 + 0.37), -0.2, -Lg * 0.4, 0.04, 0.12, 0.12, 0xffd24a, { q: 0 }); } sb(0, 0.3, -Lg * 0.56, W * 0.9, 0.3, 0.3, 0xd8483a, { r: 0.12, q: 2 }); for (const x of [-W * 0.3, W * 0.3]) sb(x, 0.3, -Lg * 0.56, 0.08, 0.33, 0.33, 0x6a4226, { r: 0.05 }); }
        if (id === 'gold') { for (const s of SIDES) { sb(s * (W / 2 + 0.105), -fl * 0.5, 0, 0.03, 0.2, 0.2, 0xe8304a, { q: 0, rx: Math.PI / 4 }); sb(s * (W / 2 + 0.1), -0.02, 0, 0.03, 0.07, Lg * 0.56, 0xfff0a0, { q: 0 }); sb(s * (W / 2 + 0.1), -fl + 0.08, 0, 0.03, 0.07, Lg * 0.56, 0xfff0a0, { q: 0 }); } sb(0, 0.52, Lg * 0.38, 0.14, 0.14, 0.14, 0x3a8ae8, { r: 0.04, rx: Math.PI / 4 }); }
        if (id === 'star') { for (const s of SIDES) for (const [y, z, k] of [[-fl * 0.5, 0, 0.24], [-fl * 0.22, Lg * 0.18, 0.13], [-fl * 0.78, -Lg * 0.16, 0.13]]) for (const rx of [0, Math.PI / 4]) sb(s * (W / 2 + 0.105), y, z, 0.03, k, k, 0xffe07a, { q: 0, rx }); for (const rx of [0, Math.PI / 4]) sb(0, 0.56, -Lg * 0.38, 0.1, 0.24, 0.24, 0xffe07a, { q: 0, rx }); }
    }
    return b.geometry();
}
const wornGeo = new Map();
const wornOf = (kind, m, id) => { const k = kind + '|' + m.id + '|' + id; let g = wornGeo.get(k); if (!g) { g = kind === 'a' ? accGeo(m, id) : saddleGeo(m, id); g.boundingSphere = m.geo.boundingSphere.clone(); wornGeo.set(k, g); } return g; };

// ----- the material: Lambert, vertex colours, each part moved by its own matrix (uP: 13 of them, the pet's own) -----
const VERT_PARS = '#include <common>\nattribute float aPart; uniform mat4 uP[' + NP + '];';
function petMaterial(U) {
    const m = new T.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uP = { value: U };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS)
            .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat4 petM = uP[int(aPart + 0.5)];\nobjectNormal = normalize(mat3(petM) * objectNormal);')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (petM * vec4(transformed, 1.0)).xyz;');
    };
    m.customProgramCacheKey = () => 'paw-pet';
    return selfLit(m);
}
function petDepthMaterial(U) {
    const m = new T.MeshDepthMaterial();
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uP = { value: U };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (uP[int(aPart + 0.5)] * vec4(transformed, 1.0)).xyz;');
    };
    m.customProgramCacheKey = () => 'paw-pet-depth';
    return m;
}
// Part i's matrix into U: its parent's x (moved to its pivot + t, turned (YXZ), scaled, moved back). Nothing allocated.
function setPart(U, i, par, px, py, pz, rx, ry, rz, sx, sy, sz, tx, ty, tz) {
    const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz), ce = c * e, cf = c * f, de = d * e, df = d * f;
    const m0 = (ce + df * b) * sx, m1 = a * f * sx, m2 = (cf * b - de) * sx, m4 = (de * b - cf) * sy, m5 = a * e * sy, m6 = (df + ce * b) * sy, m8 = a * d * sz, m9 = -b * sz, m10 = a * c * sz;
    const m12 = px + tx - (m0 * px + m4 * py + m8 * pz), m13 = py + ty - (m1 * px + m5 * py + m9 * pz), m14 = pz + tz - (m2 * px + m6 * py + m10 * pz), o = i * 16;
    if (par < 0) { U[o] = m0; U[o + 1] = m1; U[o + 2] = m2; U[o + 4] = m4; U[o + 5] = m5; U[o + 6] = m6; U[o + 8] = m8; U[o + 9] = m9; U[o + 10] = m10; U[o + 12] = m12; U[o + 13] = m13; U[o + 14] = m14; return; }
    const q = par * 16, p0 = U[q], p1 = U[q + 1], p2 = U[q + 2], p4 = U[q + 4], p5 = U[q + 5], p6 = U[q + 6], p8 = U[q + 8], p9 = U[q + 9], p10 = U[q + 10];
    U[o] = p0 * m0 + p4 * m1 + p8 * m2; U[o + 1] = p1 * m0 + p5 * m1 + p9 * m2; U[o + 2] = p2 * m0 + p6 * m1 + p10 * m2;
    U[o + 4] = p0 * m4 + p4 * m5 + p8 * m6; U[o + 5] = p1 * m4 + p5 * m5 + p9 * m6; U[o + 6] = p2 * m4 + p6 * m5 + p10 * m6;
    U[o + 8] = p0 * m8 + p4 * m9 + p8 * m10; U[o + 9] = p1 * m8 + p5 * m9 + p9 * m10; U[o + 10] = p2 * m8 + p6 * m9 + p10 * m10;
    U[o + 12] = p0 * m12 + p4 * m13 + p8 * m14 + U[q + 12]; U[o + 13] = p1 * m12 + p5 * m13 + p9 * m14 + U[q + 13]; U[o + 14] = p2 * m12 + p6 * m13 + p10 * m14 + U[q + 14];
}

// ----- sizes -----
// growing up: a baby's head is big for its body and its legs are short
const HEAD_S = [1.36, 1.22, 1.09, 1], LEG_K = [0.66, 0.78, 0.9, 1], EYE_S = [1.16, 1.1, 1.04, 1];
export const petSize = (sp, stage) => STAGE_SCALE[Math.max(0, Math.min(GROWN, stage | 0))] * ((species(sp) || SPECIES[0]).size || 1) * UNIT;
// how a ridden bird holds its body: leant right forward (a penguin on its belly), and how far its middle moves to keep its feet down
function rideBody(m, L, out) {
    const pr = m.ride.pitch || 0;
    out.p = pr; out.y = L - m.leg;
    if (!pr) return out;
    if (m.ride.belly) out.y = m.bl / 2 + 0.03 - m.by;
    else out.y = L - (m.by + (m.leg + 0.06 - m.by) * Math.cos(pr) - m.hipZ * Math.sin(pr));
    return out;
}
const RB = { p: 0, y: 0 }, seats = new Map();
// Riding species sp: the rider's hips go y studs above the pet's feet and z studs ahead of its middle; scale: how big it's drawn
export function seatOf(sp) {
    let s = seats.get(sp);
    if (s) return s;
    const m = modelOf(sp), [sy, sz, , tilt] = m.st, rb = rideBody(m, m.leg, RB), up = 0.3;
    // the top of the saddle, where the body's lean puts it
    const ly = sy + up * Math.cos(tilt) - m.by, lz = sz + up * Math.sin(tilt), cy = m.by + rb.y + ly * Math.cos(rb.p) - lz * Math.sin(rb.p), cz = ly * Math.sin(rb.p) + lz * Math.cos(rb.p);
    const scale = Math.max(m.size * UNIT, RIDE_SEAT / cy);
    s = { y: cy * scale, z: cz * scale, dy: cy * scale - HIP, pose: 'ride', scale, bob: 0 };
    seats.set(sp, s);
    return s;
}
export const rideScale = (sp) => seatOf(sp).scale;

// ----- the little pictures over their heads: one sheet, drawn once -----
const ICONS = ['heart', 'hungry', 'bored', 'scruffy', 'sleepy', 'sick', 'zzz', 'star'], IC = 128;
function heartPath(x, cx, cy, r) { x.beginPath(); x.moveTo(cx, cy + r * 0.9); x.bezierCurveTo(cx - r * 1.5, cy - r * 0.1, cx - r * 0.8, cy - r * 1.2, cx, cy - r * 0.45); x.bezierCurveTo(cx + r * 0.8, cy - r * 1.2, cx + r * 1.5, cy - r * 0.1, cx, cy + r * 0.9); x.closePath(); }
// one icon, s across, centred at (cx, cy): 'hungry' a bone biscuit, 'bored' a tennis ball, 'scruffy' soap bubbles, 'sleepy' and 'zzz'
// Zs, 'sick' a red cross, 'heart' / 'happy' a heart, 'star' a sparkle
export function drawMoodIcon(x, key, cx, cy, s) {
    const ink = '#2a2440';
    x.save(); x.translate(cx, cy); x.lineJoin = 'round'; x.lineCap = 'round'; x.strokeStyle = ink; x.lineWidth = s * 0.07;
    if (key === 'heart' || key === 'happy') {
        heartPath(x, 0, 0, s * 0.36); x.lineWidth = s * 0.12; x.strokeStyle = '#ffffff'; x.stroke(); x.lineWidth = s * 0.05; x.strokeStyle = '#a81e4a'; x.stroke();
        const g = x.createLinearGradient(0, -s * 0.4, 0, s * 0.4); g.addColorStop(0, '#ff8aa8'); g.addColorStop(1, '#f03a6a'); x.fillStyle = g; x.fill();
        x.fillStyle = 'rgba(255,255,255,0.75)'; x.beginPath(); x.ellipse(-s * 0.16, -s * 0.14, s * 0.07, s * 0.1, -0.6, 0, Math.PI * 2); x.fill();
    } else if (key === 'hungry') {
        x.rotate(-0.6);
        const L = s * 0.2, r = s * 0.13;
        x.beginPath(); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { x.moveTo(sx * L + r, sy * r * 0.8); x.arc(sx * L, sy * r * 0.8, r, 0, Math.PI * 2); } x.rect(-L, -r * 0.75, L * 2, r * 1.5);
        x.stroke(); x.fillStyle = '#f2d49a'; x.fill();
        x.fillStyle = '#c89a56'; for (const d of [-0.5, 0, 0.5]) { x.beginPath(); x.arc(d * L, 0, s * 0.022, 0, Math.PI * 2); x.fill(); }
    } else if (key === 'bored') {
        const r = s * 0.33;
        x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke(); x.fillStyle = '#d2e63a'; x.fill();
        x.save(); x.clip(); x.strokeStyle = '#ffffff'; x.lineWidth = s * 0.055;
        x.beginPath(); x.arc(-r * 1.25, 0, r, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(r * 1.25, 0, r, 0, Math.PI * 2); x.stroke(); x.restore();
    } else if (key === 'scruffy') {
        for (const [bx, by, r] of [[-0.12, 0.08, 0.2], [0.17, -0.1, 0.15], [0.14, 0.2, 0.1], [-0.16, -0.2, 0.08]]) {
            x.beginPath(); x.arc(bx * s, by * s, r * s, 0, Math.PI * 2); x.strokeStyle = '#2a78b8'; x.lineWidth = s * 0.05; x.stroke(); x.fillStyle = '#bfe8ff'; x.fill();
            x.fillStyle = '#ffffff'; x.beginPath(); x.arc((bx - r * 0.35) * s, (by - r * 0.35) * s, r * s * 0.28, 0, Math.PI * 2); x.fill();
        }
    } else if (key === 'sleepy' || key === 'zzz') {
        const z = (zx, zy, k) => { x.beginPath(); x.moveTo(zx - k, zy - k); x.lineTo(zx + k, zy - k); x.lineTo(zx - k, zy + k); x.lineTo(zx + k, zy + k); };
        for (const [zx, zy, k] of [[-0.16, 0.14, 0.15], [0.1, -0.06, 0.11], [0.26, -0.24, 0.075]]) {
            z(zx * s, zy * s, k * s); x.strokeStyle = key === 'zzz' ? '#ffffff' : ink; x.lineWidth = k * s * 1.05; x.stroke();
            z(zx * s, zy * s, k * s); x.strokeStyle = '#6a5af0'; x.lineWidth = k * s * 0.5; x.stroke();
        }
    } else if (key === 'sick') {
        const a = s * 0.11, L = s * 0.32;
        x.beginPath(); x.moveTo(-a, -L); x.lineTo(a, -L); x.lineTo(a, -a); x.lineTo(L, -a); x.lineTo(L, a); x.lineTo(a, a); x.lineTo(a, L); x.lineTo(-a, L); x.lineTo(-a, a); x.lineTo(-L, a); x.lineTo(-L, -a); x.lineTo(-a, -a); x.closePath();
        x.stroke(); x.fillStyle = '#f0425a'; x.fill();
    } else {
        const R = s * 0.4, r = s * 0.13;
        x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, q = i % 2 ? r : R; if (i) x.lineTo(Math.cos(a) * q, Math.sin(a) * q); else x.moveTo(Math.cos(a) * q, Math.sin(a) * q); } x.closePath();
        x.lineWidth = s * 0.1; x.strokeStyle = '#ffffff'; x.stroke(); x.lineWidth = s * 0.045; x.strokeStyle = '#a86a00'; x.stroke(); x.fillStyle = '#ffd23a'; x.fill();
    }
    x.restore();
}
// in a speech bubble (the moods a pet is asking about)
function drawBubble(x, key, cx, cy, s) {
    const w = s * 0.84, h = s * 0.7, y0 = cy - s * 0.44, r = s * 0.2;
    x.beginPath(); x.roundRect(cx - w / 2, y0, w, h, r); x.moveTo(cx - s * 0.11, y0 + h - 1); x.lineTo(cx, y0 + h + s * 0.15); x.lineTo(cx + s * 0.11, y0 + h - 1);
    x.lineJoin = 'round'; x.lineWidth = s * 0.07; x.strokeStyle = '#2a2440'; x.stroke(); x.fillStyle = '#ffffff'; x.fill();
    drawMoodIcon(x, key, cx, y0 + h / 2, s * 0.66);
}
let sheet = null;
function moodSheet() {
    if (sheet) return sheet;
    const cv = document.createElement('canvas'); cv.width = IC * 4; cv.height = IC * 2;
    const x = cv.getContext('2d');
    ICONS.forEach((k, i) => { const cx = (i % 4) * IC + IC / 2, cy = Math.floor(i / 4) * IC + IC / 2; if (MOODS[k]) drawBubble(x, k, cx, cy, IC); else drawMoodIcon(x, k, cx, cy, IC * 0.92); });
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const mats = {};
    ICONS.forEach((k, i) => {
        const t = tex.clone(); t.repeat.set(0.25, 0.5); t.offset.set((i % 4) * 0.25, 1 - (Math.floor(i / 4) + 1) * 0.5); t.needsUpdate = true;
        mats[k] = new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
    });
    sheet = { cv, tex, mats };
    return sheet;
}
const moodCv = new Map();
export function moodIconCanvas(key, size) {
    size = size || 64;
    const k = key + '|' + size;
    let cv = moodCv.get(k);
    if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = size; drawMoodIcon(cv.getContext('2d'), key, size / 2, size / 2, size * 0.94); moodCv.set(k, cv); }
    return cv;
}

// ----- the ball it carries back (the same geometry as the thrown one: props.js) -----
let ballG = null, ballM = null;
export function ballGeometry() {
    if (ballG) return ballG;
    const g = new T.SphereGeometry(0.42, 12, 9), p = g.attributes.position, col = new Float32Array(p.count * 3), a = new T.Color(0xd2e63a), w = new T.Color(0xffffff);
    for (let i = 0; i < p.count; i++) {
        // the seam: a white line that wanders round it like a tennis ball's
        const x = p.getX(i) / 0.42, y = p.getY(i) / 0.42, z = p.getZ(i) / 0.42, an = Math.atan2(z, x), seam = Math.abs(y - 0.5 * Math.sin(an * 2)) < 0.17, c = seam ? w : a, k = 0.92 + 0.1 * y;
        col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('aGlow', new T.BufferAttribute(new Float32Array(p.count), 1));
    return (ballG = g);
}
const ballMaterial = () => ballM || (ballM = selfLit(new T.MeshLambertMaterial({ vertexColors: true })));

// ----- a pet -----
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function lerpAng(a, b, k) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * k; }
// the pose's slow channels (each eases to where the stance wants it)
const CH = { BY: 0, BP: 1, HP: 2, HY: 3, HR: 4, HTY: 5, HTZ: 6, LF: 7, LB: 8, TP: 9, EAR: 10, WING: 11, EYE: 12, GAIT: 13, GAL: 14, WAG: 15, FLAP: 16, LEGS: 17, HOVER: 18, N: 19 };
const G = new Float32Array(CH.N), NOBODY = null;
const FETCH_V = 30, SAD = { hungry: 1, bored: 1, scruffy: 1, sleepy: 1, sick: 1 };
let petN = 0;
const EMPTY = new T.BufferGeometry();
class Pet {
    constructor(desc) {
        this.root = new T.Group(); this.rig = new T.Group(); this.root.add(this.rig);
        this.U = new Float32Array(NP * 16);
        for (let i = 0; i < NP; i++) { this.U[i * 16] = this.U[i * 16 + 5] = this.U[i * 16 + 10] = this.U[i * 16 + 15] = 1; }
        this.mat = petMaterial(this.U); this.depth = petDepthMaterial(this.U);
        this.mesh = new T.Mesh(EMPTY, this.mat); this.mesh.customDepthMaterial = this.depth; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
        this.rig.add(this.mesh);
        this.C = new Float32Array(CH.N); this.C[CH.LEGS] = 1;
        this.desc = { sp: '', stage: 0, name: '', acc: '', mood: 'happy', bond: 0, mine: false };
        this.m = null; this.sk = 0; this.S = 1; this.accMesh = null; this.accId = ''; this.sadMesh = null; this.sadId = ''; this.ball = null;
        this.tag = null; this.tagDirty = true; this.saddle = ''; this.bub = null; this.bubKey = ''; this.hearts = null; this.heartT = -1;
        this.mode = 'follow'; this.opts = {}; this.stance = 'stand'; this.sub = '';
        this.t = (petN++ * 1.713) % 10; this.ph = 0; this.v = 0; this.speed = 0; this.ry = 0; this.gy = 0; this.side = petN % 2 ? 1 : -1;
        this.placed = false; this.going = false; this.idle = 0; this.arrived = false; this.tx = 0; this.tz = 0; this.hasT = false;
        this.flying = false; this.air = false; this.vy = 0; this.sleep = false; this.carry = false; this.fd = 0; this.ft = 0;
        this.lookY = 0; this.lookP = 0; this.wagT = 0; this.tilt = 0; this.tiltT = 3 + Math.random() * 5; this.blinkT = 1 + Math.random() * 3; this.blink = 0; this.squint = 0;
        this.em = ''; this.emT = 0; this.hopY = 0; this.spin = 0; this.pop = 0; this.shake = 0; this.stallT = 0; this.near = false;
        this.lod = -1; this.farN = petN % 20; this.shown = true;
        this.seat = { y: 0, z: 0, dy: 0, pose: 'ride', scale: 1, bob: 0 };
        this.setDesc(desc || {});
    }
    setDesc(d) {
        const D = this.desc, sp = d.sp !== undefined && species(d.sp) ? d.sp : D.sp || SPECIES[0].id;
        if (sp !== D.sp) {
            D.sp = sp; this.m = modelOf(sp); this.mesh.geometry = this.m.geo; this.accId = ''; this.sadId = '';
            Object.assign(this.seat, seatOf(sp)); this.seat.bob = 0;
            if (d.stage === undefined) this.sk = D.stage;
        }
        if (d.stage !== undefined) { const s = clamp(d.stage | 0, 0, GROWN); if (!this.placed || this.lod < 0) this.sk = s; D.stage = s; }
        if (d.name !== undefined) D.name = String(d.name || '');
        if (d.acc !== undefined) D.acc = ACCS.some((a) => a.id === d.acc) ? d.acc : '';
        if (d.mood !== undefined) D.mood = MOODS[d.mood] ? d.mood : 'happy';
        if (d.bond !== undefined) D.bond = d.bond | 0;
        if (d.mine !== undefined) D.mine = !!d.mine;
        this.tagDirty = true;
        if (this.lod < 0) { this.S = this._wantS(); this.rig.scale.setScalar(this.S); this._pose(0, true); }
        return this;
    }
    setMode(mode, opts) {
        const was = this.mode;
        this.mode = mode; this.opts = opts || {}; this.sub = mode === 'fetch' ? 'out' : ''; this.arrived = false; this.ft = 0; this.idle = 0; this.going = false; this.hasT = false; this.stallT = 0;
        if (mode !== 'fetch') this.carry = false;
        if (mode !== 'bed') this.sleep = false;
        if (mode !== 'ride' && was === 'ride') { this.flying = false; this.air = false; this.vy = 0; }
        if (this.opts.snap) this.placed = false;
        if (mode === 'ride') this.stance = 'stand';
        this.saddle = mode === 'ride' ? (SADDLES.some((s) => s.id === this.opts.saddle) ? this.opts.saddle : SADDLES[0].id) : '';
        this.tagDirty = true;
        return this;
    }
    // put it down somewhere, at once
    place(x, y, z, ry) { this.root.position.set(x, y, z); if (ry !== undefined) this.ry = ry; this.root.rotation.y = this.ry; this.gy = y; this.placed = true; this.v = 0; return this; }
    emote(kind) {
        if (kind === 'heart') { this.heartT = 0; this.squint = 1.1; if (!SAD[this.desc.mood]) this.wagT = 1; return this; }
        this.em = kind; this.emT = 0;
        return this;
    }
    setVisible(on) { this.shown = on !== false; this.root.visible = this.shown && this.lod < 2; return this; }
    _wantS() {
        const D = this.desc, base = STAGE_SCALE[D.stage] * this.m.size * UNIT;
        if (this.mode === 'ride') return Math.max(base, this.seat.scale);
        if (this.mode === 'carry' && this.opts.fit) return Math.min(base, this.opts.fit / this.m.bw);
        return base;
    }
    // ----- what it does: where it stands, which way it faces, its stance -----
    _snap(x, y, z, ry) { this.place(x, y, z, ry); this.pop = 0.3; }
    _go(dt, tx, tz, vmax, stopR) {
        const p = this.root.position, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), want = d > stopR ? Math.min(vmax, (d - stopR) * 5 + 2) : 0;
        this.v += (want - this.v) * Math.min(1, dt * (want > this.v ? 7 : 14));
        if (this.v < 0.05 || d < 1e-4) { if (want === 0) this.v = 0; return d; }
        const step = Math.min(this.v * dt, d);
        p.x += dx / d * step; p.z += dz / d * step;
        if (d > 0.25) this.ry = lerpAng(this.ry, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
        return d - step;
    }
    _ground(dt, c, y) {
        const p = this.root.position;
        this.gy = y !== undefined ? y : c && c.ground ? c.ground(p.x, p.z) : c && !c.air ? c.y : this.gy;
        p.y += (this.gy - p.y) * Math.min(1, dt * 12);
    }
    _look(c, w) {
        // towards their head (as far as a neck turns); w: how much it cares
        if (!c || !w) { this.lookY = 0; this.lookP = 0; return; }
        const p = this.root.position, dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
        let a = Math.atan2(dx, dz) - this.ry; a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
        const hy = this.m.hc[0] * this.S;
        this.lookY = Math.abs(a) > 2.3 ? 0 : clamp(a, -1.05, 1.05) * w;
        this.lookP = clamp(-Math.atan2(c.y + 4.4 - (p.y + hy), d + 0.5), -0.6, 0.35) * w;
    }
    // at a spot (opts x, y, z, ry): walks there when it's close, pops there when it isn't. True once it has arrived.
    _at(dt, vmax) {
        const o = this.opts, p = this.root.position;
        if (o.x === undefined) { this.arrived = true; return true; }
        if (!this.arrived) {
            const d = Math.hypot(o.x - p.x, o.z - p.z);
            if (!this.placed || d > 45 || o.snap) { this._snap(o.x, o.y || 0, o.z, o.ry ?? this.ry); this.arrived = true; }
            else if (this._go(dt, o.x, o.z, vmax, 0.12) < 0.25) this.arrived = true;
            else { p.y += ((o.y || 0) - p.y) * Math.min(1, dt * 6); this.stance = 'stand'; return false; }
        }
        this.v = 0; p.x += (o.x - p.x) * Math.min(1, dt * 10); p.z += (o.z - p.z) * Math.min(1, dt * 10); p.y += ((o.y || 0) - p.y) * Math.min(1, dt * 10);
        if (o.ry !== undefined) this.ry = lerpAng(this.ry, o.ry, 1 - Math.exp(-dt * 8));
        return true;
    }
    _behave(dt, c) {
        const p = this.root.position, m = this.m, S = this.S, happy = !SAD[this.desc.mood];
        this.flying = false;
        switch (this.mode) {
            case 'ride': {
                if (c) { p.set(c.x, c.y, c.z); this.ry = c.ry || 0; this.v = c.speed || 0; this.air = !!c.air; this.vy = c.vy || 0; }
                this.placed = true; this.stance = 'stand'; this.lookY = 0; this.lookP = 0; this.wagT = this.v > 1 && happy ? 0.5 : 0;
                this.flying = m.fly && (this.air || this.v > 2 || (!!m.ride.pitch && !m.ride.belly));
                break;
            }
            case 'carry': {
                const o = this.opts;
                if (c) { const s = Math.sin(c.ry || 0), k = Math.cos(c.ry || 0), ox = o.x || 0, oz = o.z || 0; p.set(c.x + k * ox + s * oz, c.y + (o.y || 0), c.z - s * ox + k * oz); this.ry = (c.ry || 0) + (o.ry || 0); }
                this.placed = true; this.v = 0; this.stance = 'sit'; this.lookY = Math.sin(this.t * 0.7) * 0.5; this.lookP = -0.1; this.wagT = happy ? 0.6 : 0;
                break;
            }
            case 'fetch': {
                const o = this.opts, tg = o.target || c;
                this.stance = 'stand'; this.wagT = 0.6; this.ft += dt;
                if (!c || !tg) break;
                if (this.sub === 'out') {
                    const d = this._go(dt, tg.x, tg.z, FETCH_V, 0.1);
                    this.lookY = 0; this.lookP = 0.15;
                    if ((d < 1 + m.bl * 0.5 * S && (tg.y || 0) - p.y < 2.5 + S) || this.ft > 9) { this.carry = true; this.fd = Math.hypot(tg.x - c.x, tg.z - c.z); this.sub = 'back'; this.ft = 0; this.em = 'hop'; this.emT = 0; if (o.onGrab) o.onGrab(this); }
                } else {
                    const d = this._go(dt, c.x, c.z, FETCH_V, 2.4 + S);
                    this._look(c, 0.6);
                    if (d < 3 + S || this.ft > 9) { const cb = o.onDeliver, fd = this.fd; this.setMode('follow'); this.em = 'wiggle'; this.emT = 0; this.idle = 0; if (cb) cb(fd, this); }
                }
                this._ground(dt, c);
                break;
            }
            case 'bed': {
                if (this._at(dt, 11)) { this.stance = 'lie'; this.sleep = this.opts.sleep !== false; this.lookY = 0; this.lookP = 0; this.wagT = 0; }
                break;
            }
            case 'stall': {
                if (!this._at(dt, 9)) break;
                const o = this.opts, d = c ? Math.hypot(c.x - p.x, c.z - p.z) : 99, near = d < 16;
                // someone's come to say hello: a hop, a wag; otherwise it sits or stands about as it pleases
                if (d < 8 && !this.near && happy) { this.em = 'hop'; this.emT = 0; }
                this.near = d < 9;
                this.stallT -= dt;
                if (this.stallT <= 0) { this.stallT = 4 + Math.random() * 7; this.stance = Math.random() < 0.55 ? 'sit' : 'stand'; }
                if (near && o.ry !== undefined) { let a = Math.atan2(c.x - p.x, c.z - p.z) - o.ry; a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; this.ry = lerpAng(this.ry, o.ry + clamp(a, -0.7, 0.7), 1 - Math.exp(-dt * 4)); }
                this._look(near ? c : NOBODY, 1); this.wagT = this.near && happy ? 1 : 0;
                break;
            }
            case 'sit': case 'eat': case 'bath': case 'stand': {
                if (!this._at(dt, 12)) break;
                this.stance = this.mode === 'eat' ? 'eat' : this.mode === 'stand' ? 'stand' : 'sit'; this.wagT = happy ? (this.mode === 'eat' ? 0.8 : 0.5) : 0;
                if (this.mode === 'bath') { this.ft += dt; if (this.ft > 1.5) { this.ft = 0; this.em = 'shake'; this.emT = 0; } this.squint = 0.3; }
                this._look(this.mode === 'eat' ? NOBODY : c, c && Math.hypot(c.x - p.x, c.z - p.z) < 20 ? 1 : 0);
                break;
            }
            default: {       // follow
                if (!c) { this.v = 0; this.stance = 'sit'; break; }
                const s = Math.sin(c.ry || 0), k = Math.cos(c.ry || 0), spd = c.speed || 0;
                // its place: behind them and to one side. It's only moved while they walk (turning on the spot doesn't send the pet
                // running round them) or once they're a way off
                const dOwn = Math.hypot(c.x - p.x, c.z - p.z), back = 2.6 + 1.3 * S * m.bl / 2.2;
                if (spd > 1.2 || !this.hasT || dOwn > back + 8) { const side = this.side * (2.3 + 0.5 * S); this.tx = c.x - s * back + k * side; this.tz = c.z - k * back - s * side; this.hasT = true; }
                let d = Math.hypot(this.tx - p.x, this.tz - p.z);
                if (!this.placed || dOwn > 70 || Math.abs(p.y - c.y) > 30) { this._snap(this.tx, c.y, this.tz, c.ry || 0); d = 0; }
                if (this.going) { if (d < 0.45 && spd < 1) this.going = false; } else if (d > 2.6) this.going = true;
                if (this.going) { this._go(dt, this.tx, this.tz, Math.max(spd * 1.2 + 3, 9) * (d > 12 ? 1.6 : 1), 0.2); this.idle = 0; this.stance = 'stand'; }
                else { this.v += (0 - this.v) * Math.min(1, dt * 14); this.idle += dt; if (this.idle > 0.5) this.ry = lerpAng(this.ry, Math.atan2(c.x - p.x, c.z - p.z), 1 - Math.exp(-dt * 4)); this.stance = this.idle > 34 ? 'lie' : this.idle > 1.3 ? 'sit' : 'stand'; }
                this.flying = m.fly && (this.going || this.idle < 1);
                this._ground(dt, c);
                this._look(c, this.going ? 0.4 : 1);
                this.wagT = happy ? (this.going ? 0.45 : this.stance === 'lie' ? 0.2 : 1) : 0;
            }
        }
        this.speed = this.v;
        this.root.rotation.y = this.ry;
    }
    // ----- how it's drawn this frame: 13 little matrices from the stance, the gait and the idle fidgets -----
    _pose(dt, now) {
        const m = this.m, U = this.U, C = this.C, t = this.t, piv = m.piv, bird = m.kind === 'bird', D = this.desc, sad = !!SAD[D.mood];
        const i0 = Math.min(2, Math.floor(this.sk)), f = this.sk - i0, legK = LEG_K[i0] + (LEG_K[i0 + 1] - LEG_K[i0]) * f, eyeS = EYE_S[i0] + (EYE_S[i0 + 1] - EYE_S[i0]) * f;
        const headS = 1 + (HEAD_S[i0] + (HEAD_S[i0 + 1] - HEAD_S[i0]) * f - 1) * (m.neck ? 0.5 : 1), L = m.leg * legK, st = this.stance, ride = this.mode === 'ride';
        // where the stance wants each channel
        G.fill(0); G[CH.BY] = L - m.leg; G[CH.LEGS] = 1;
        let eye = sad ? (D.mood === 'sleepy' ? 0.5 : D.mood === 'sick' ? 0.4 : 0.12) : 0;
        if (ride && m.ride.pitch) {
            rideBody(m, L, RB); G[CH.BP] = RB.p; G[CH.BY] = RB.y; G[CH.HP] = -RB.p * 0.92;
            if (m.ride.belly) { G[CH.LF] = 0.25; G[CH.WING] = 0.8; } else G[CH.LF] = -RB.p;
        } else if (st === 'sit') {
            if (m.shell) { G[CH.BY] = 0.24 - m.leg; G[CH.LEGS] = 0.62; }
            else if (bird) { G[CH.BY] = 0.05 - m.leg; G[CH.LF] = -1.3; }
            else { const sn = clamp((L - 0.1) / (2 * m.hipZ), 0, 0.6), th = Math.asin(sn); G[CH.BP] = -th; G[CH.BY] = 0.1 + m.bh2 * Math.cos(th) + m.hipZ * sn - m.by; G[CH.LF] = th; G[CH.LB] = th - 1.42; G[CH.HP] = th * 0.86; G[CH.TP] = th * 0.6; }
        } else if (st === 'lie') {
            if (m.shell) { G[CH.BY] = 0.2 - m.leg; G[CH.LEGS] = this.sleep ? 0.3 : 0.6; G[CH.HTZ] = this.sleep ? -0.62 : 0; }
            else if (bird) { G[CH.BY] = 0.05 - m.leg; G[CH.LF] = -1.3; G[CH.HP] = 0.3; G[CH.HTY] = -m.bh2 * 0.16; }
            else { G[CH.BY] = 0.1 + m.bh2 - m.by; G[CH.LF] = -1.45; G[CH.LB] = 1.45; G[CH.HP] = m.lieHP; G[CH.HTY] = -m.lieHead; G[CH.TP] = 0.5; }
            if (this.sleep) eye = 1;
        } else if (st === 'eat') {
            const bob = Math.sin(t * 9) * 0.09;
            if (bird) { G[CH.BP] = 0.5; G[CH.HP] = 0.35 + bob; G[CH.LF] = -0.5; }
            else if (m.shell) { G[CH.HP] = 0.5 + bob; G[CH.HTZ] = 0.2; }
            else { G[CH.BP] = 0.13; G[CH.LF] = -0.13; G[CH.LB] = -0.13; G[CH.HP] = m.eatHP + bob; G[CH.HTY] = m.neck ? 0 : -m.lieHead * 0.45; }
            eye = Math.max(eye, 0.2);
        }
        // flying: wings out, legs tucked up behind, a lean with the climb
        if (this.flying) {
            G[CH.WING] = 1; G[CH.FLAP] = 1; G[CH.HOVER] = ride ? (this.air ? 0 : 0.3) : 1;
            if (!(ride && m.ride.belly)) { G[CH.LF] += bird ? 1.0 : 0.55; G[CH.LB] = 0.95; G[CH.LEGS] = 0.86; }
            if (!m.ride.pitch || !ride) G[CH.BP] += clamp(-this.vy * 0.012, -0.28, 0.28) + (bird && !ride ? 0.3 : 0.06);
            if (!ride && bird) G[CH.HP] -= 0.26;
        }
        const v = this.speed, moving = v > 0.5 && st === 'stand' && !this.flying, Lw = Math.max(0.2, L * this.S);
        G[CH.GAIT] = moving ? clamp(v / 7, 0.4, 1) : 0;
        G[CH.GAL] = moving && v > 22 && !bird && !m.shell && m.gait === 'trot' ? 1 : 0;
        G[CH.WAG] = this.wagT; G[CH.EYE] = Math.max(eye, this.squint > 0 ? 0.78 : 0);
        G[CH.EAR] = sad ? 1 : 0;
        G[CH.HP] += this.lookP + (sad ? (D.mood === 'sick' ? 0.3 : 0.16) : 0); G[CH.HY] = this.lookY; G[CH.HR] = this.tilt;
        if (m.wing && m.wing.run && moving) G[CH.WING] = Math.max(G[CH.WING], m.wing.run * C[CH.GAIT]);
        const a = now ? 1 : 1 - Math.exp(-dt * 9), a2 = now ? 1 : 1 - Math.exp(-dt * 5);
        for (let i = 0; i < CH.N; i++) C[i] += (G[i] - C[i]) * (i === CH.HY || i === CH.HP || i === CH.HR || i === CH.HOVER ? a2 : a);
        // the fidgets: a blink, a tilt of the head now and then
        if (dt > 0) {
            this.blinkT -= dt; if (this.blinkT <= 0) { this.blinkT = 2 + Math.random() * 3.6; this.blink = 0.15; }
            if (this.blink > 0) this.blink -= dt;
            if (this.squint > 0) this.squint -= dt;
            this.tiltT -= dt; if (this.tiltT <= 0) { this.tiltT = 4 + Math.random() * 7; this.tilt = this.tilt || st === 'lie' || moving ? 0 : (Math.random() < 0.5 ? -0.3 : 0.3); if (this.tilt) this.tiltT = 1.4; }
            // the gait keeps time with the ground it covers; little legs can only go so fast
            const hz = moving ? Math.min(v / (m.gait === 'hop' ? 2.6 * this.S + 1 : 3.2 * Lw + 0.6), 4.6 - Math.min(1.7, Lw * 1.1)) * (C[CH.GAL] > 0.5 ? 0.62 : 1) : 0;
            this.ph += dt * TAU * hz;
        }
        const ga = C[CH.GAIT], gl = C[CH.GAL], ph = this.ph;
        let bob = 0, roll = 0, pitch = 0, yaw = 0, fl = 0, fr = 0, bl = 0, br = 0;
        if (ga > 0.01) {
            if (m.gait === 'hop') { const c0 = Math.cos(ph), s0 = Math.sin(ph); bob = ga * Math.max(0, s0) * 0.7; pitch = -ga * 0.2 * c0; fl = fr = ga * 0.55 * c0; bl = br = -ga * 0.8 * c0; }
            else if (bird) { const s0 = Math.sin(ph); fl = ga * 0.6 * s0; fr = -fl; roll = ga * 0.13 * s0; bob = ga * 0.05 * Math.abs(Math.cos(ph)); yaw = ga * 0.08 * s0; }
            else {
                const A = ga * (0.5 + 0.28 * gl), s1 = Math.sin(ph), k = 1 - gl;
                fl = A * (s1 * k + Math.sin(ph) * gl); br = A * (s1 * k + Math.sin(ph + 3.4) * gl); fr = A * (-s1 * k + Math.sin(ph + 0.7) * gl); bl = A * (-s1 * k + Math.sin(ph + 2.7) * gl);
                bob = ga * L * (0.07 * Math.abs(Math.cos(ph)) * k + gl * 0.17 * Math.sin(ph + 1.9)); pitch = gl * ga * 0.09 * Math.sin(ph + 0.4);
                if (m.shell) roll = ga * 0.06 * s1;
            }
        }
        // emotes over it all
        let shake = 0;
        this.hopY = 0; this.spin = 0;
        if (this.em) {
            this.emT += dt;
            const e = this.emT;
            if (this.em === 'joy') { const k = e / 1.6; this.hopY = Math.abs(Math.sin(e * Math.PI / 0.4)) * 1.5 * (1 - k * 0.4); this.spin = e > 0.8 ? TAU * Math.min(1, (e - 0.8) / 0.7) * (2 - Math.min(1, (e - 0.8) / 0.7)) : 0; C[CH.WAG] = 1; if (e > 1.6) this.em = ''; }
            else if (this.em === 'hop') { this.hopY = Math.sin(Math.min(1, e / 0.36) * Math.PI) * 0.7; if (e > 0.36) this.em = ''; }
            else if (this.em === 'wiggle') { roll += Math.sin(e * 22) * 0.12 * (1 - e / 0.8); C[CH.WAG] = 1; if (e > 0.8) this.em = ''; }
            else if (this.em === 'shake') { shake = Math.sin(e * 44) * (1 - e / 0.7); if (e > 0.7) this.em = ''; }
            else this.em = '';
        }
        const wag = Math.sin(t * 15) * C[CH.WAG], br0 = Math.sin(t * (this.sleep ? 1.6 : 2.7)) * (this.sleep ? 0.028 : 0.013);
        const flapA = C[CH.FLAP] > 0.01 ? Math.sin(t * TAU * m.flapHz) : 0;
        const hovW = C[CH.HOVER] * (2.3 + 0.3 * m.size), hov = hovW / Math.max(0.3, this.S) + C[CH.FLAP] * (-flapA * 0.09);
        // the body
        setPart(U, 0, -1, 0, m.by, 0, C[CH.BP] + pitch, yaw + wag * 0.045, roll + shake * 0.2, 1 - br0 * 0.5, 1 + br0, 1 - br0 * 0.5, 0, C[CH.BY] + bob + hov, 0);
        // the head, its eyes, its ears
        setPart(U, 1, 0, piv[3], piv[4], piv[5], C[CH.HP] - pitch * 0.6, C[CH.HY], C[CH.HR] - shake * 0.25, headS, headS, headS, 0, C[CH.HTY], C[CH.HTZ]);
        const ec = Math.max(C[CH.EYE], this.blink > 0 ? 1 - Math.abs(this.blink / 0.075 - 1) : 0);
        setPart(U, 2, 1, piv[6], piv[7], piv[8], 0, 0, 0, eyeS, eyeS * (1 - 0.9 * Math.min(1, ec)), 1, 0, 0, 0);
        const droop = C[CH.EAR], eb = m.ear > 0 ? (bob / Math.max(0.05, L)) * 3.2 + ga * 0.12 + Math.abs(shake) * 0.9 : 0;
        const earZ = m.ear === 1 ? eb : m.ear === -1 ? -(droop * 0.42 + Math.abs(shake) * 0.3) : m.ear === 2 ? Math.sin(t * 2.2) * 0.07 : 0, earY = m.ear === 2 ? Math.sin(t * 1.9) * 0.14 + ga * Math.sin(ph) * 0.2 + droop * 0.2 : 0, earX = m.ear === 1 ? droop * 0.12 : 0;
        setPart(U, 3, 1, piv[9], piv[10], piv[11], earX, earY, earZ, 1, 1, 1, 0, 0, 0);
        setPart(U, 4, 1, piv[12], piv[13], piv[14], earX, -earY, -earZ, 1, 1, 1, 0, 0, 0);
        // the legs
        const lk = legK * C[CH.LEGS], lf = C[CH.LF], lb = bird ? lf : C[CH.LB];
        setPart(U, 5, 0, piv[15], piv[16], piv[17], lf + fl, 0, 0, 1, lk, 1, 0, 0, 0);
        setPart(U, 6, 0, piv[18], piv[19], piv[20], lf + fr, 0, 0, 1, lk, 1, 0, 0, 0);
        setPart(U, 7, 0, piv[21], piv[22], piv[23], lb + bl, 0, 0, 1, lk, 1, 0, 0, 0);
        setPart(U, 8, 0, piv[24], piv[25], piv[26], lb + br, 0, 0, 1, lk, 1, 0, 0, 0);
        // the tail
        setPart(U, 9, 0, piv[27], piv[28], piv[29], C[CH.TP] + (sad ? 0.3 : 0) + gl * ga * 0.2 * Math.sin(ph + 1), wag * 0.6 + shake * 0.3, 0, 1, 1, 1, 0, 0, 0);
        // the wings: folded, or spread and beating
        if (m.wing) {
            const w = C[CH.WING], fo = m.wing.fold * (1 - w), fa = flapA * 0.62 * C[CH.FLAP] + (m.wing.run && ga > 0.01 ? Math.sin(ph * 2) * 0.3 * ga : 0) + (1 - w) * Math.abs(shake) * 0.5, sw = m.wing.sweep * (1 - w);
            const wx = -C[CH.BP] * w;       // (spread, they stay level however far the body leans)
            setPart(U, 10, 0, piv[30], piv[31], piv[32], wx, sw, -fo + fa + w * 0.1, 1, 1, 1, 0, 0, 0);
            setPart(U, 11, 0, piv[33], piv[34], piv[35], wx, -sw, fo - fa - w * 0.1, 1, 1, 1, 0, 0, 0);
        }
        // the trunk
        if (m.trunk) setPart(U, 12, 1, piv[36], piv[37], piv[38], Math.sin(t * 1.4) * 0.1 - (st === 'eat' ? 0.5 : 0) - ga * 0.1, 0, Math.sin(t * 0.9) * 0.07, 1, 1, 1, 0, 0, 0);
        this.seat.bob = ride ? (bob + C[CH.FLAP] * (-flapA * 0.09)) * this.S + hovW : 0;
    }
    // ----- the name over its head, the bubble that says what it wants, the hearts -----
    _tags(dt, d2) {
        const D = this.desc, m = this.m, S = this.S, ride = this.mode === 'ride' || this.mode === 'carry';
        // the top of its head, wherever the pose has put it (sat up, asleep on the floor, mid-jump)
        const U = this.U, top = (U[21] * m.h + U[25] * m.hc[1] + U[29]) * S + this.rig.position.y;
        const tagOn = !ride && !!(D.name || this.mode === 'stall') && d2 < (D.mine ? PET_LOD.tagMine * PET_LOD.tagMine : PET_LOD.tag * PET_LOD.tag);
        if (tagOn) {
            if (this.tagDirty) {
                this.tagDirty = false;
                const sp = species(D.sp), rar = RARITY[sp.rar];
                const lines = [{ t: D.name ? (D.stage >= GROWN && D.bond > 0 ? 'Bond ' + D.bond : STAGES[D.stage]) : rar.name, c: rar.color, s: '#10203a', px: 26 }, { t: D.name || sp.name, c: '#ffffff', s: '#10203a', px: 40 }];
                if (this.tag) this.tag.userData.set(lines); else { this.tag = billboard(lines, 3.3, 256, null, this.root); this.tag.renderOrder = 9; }
            }
            this.tag.position.y = top + 0.75;
        }
        if (this.tag) this.tag.visible = tagOn;
        const want = this.sleep ? 'zzz' : SAD[D.mood] && !ride ? D.mood : '';
        const bubOn = !!want && d2 < PET_LOD.bubble * PET_LOD.bubble;
        if (bubOn) {
            if (!this.bub) { this.bub = new T.Sprite(moodSheet().mats[want]); this.bub.renderOrder = 9; this.root.add(this.bub); this.bubKey = want; }
            else if (this.bubKey !== want) { this.bub.material = moodSheet().mats[want]; this.bubKey = want; }
            const k = want === 'zzz' ? 1.1 : 1.5 + Math.sin(this.t * 5) * 0.06;
            this.bub.scale.set(k, k, 1);
            this.bub.position.set(want === 'zzz' ? 0.5 : 0, top + (tagOn ? 2.1 : 0.95) + Math.sin(this.t * 2.2) * 0.12, 0);
        }
        if (this.bub) this.bub.visible = bubOn;
        // hearts: three, rising and popping one after another
        if (this.heartT >= 0) {
            this.heartT += dt;
            if (!this.hearts) { this.hearts = [0, 1, 2].map(() => { const s = new T.Sprite(moodSheet().mats.heart); s.renderOrder = 10; this.root.add(s); return s; }); }
            let any = false;
            for (let i = 0; i < 3; i++) {
                const h = this.hearts[i], e = (this.heartT - i * 0.22) / 1.1, on = e > 0 && e < 1;
                h.visible = on; any = any || on || e <= 0;
                if (on) { const k = (e < 0.2 ? e / 0.2 : e > 0.75 ? (1 - e) / 0.25 : 1) * (0.7 + i * 0.12); h.scale.set(k, k, 1); h.position.set((i - 1) * 0.6 + Math.sin(e * 7 + i) * 0.2, top + 0.3 + e * 2.2, 0); }
            }
            if (!any) this.heartT = -1;
        }
    }
    _setLod(lod) {
        this.lod = lod;
        this.root.visible = this.shown && lod < 2;
        this.mesh.castShadow = lod === 0;
        if (this.accMesh) this.accMesh.visible = lod === 0 && !!this.accId;
        if (this.sadMesh) this.sadMesh.visible = lod === 0 && !!this.sadId;
        if (this.ball && lod > 0) this.ball.visible = false;
        if (lod > 0) { if (this.tag) this.tag.visible = false; if (this.bub) this.bub.visible = false; if (this.hearts) for (const h of this.hearts) h.visible = false; }
    }
    _worn() {
        const D = this.desc, m = this.m;
        if (D.acc !== this.accId) {
            this.accId = D.acc;
            if (!D.acc) { if (this.accMesh) this.accMesh.visible = false; }
            else if (this.accMesh) { this.accMesh.geometry = wornOf('a', m, D.acc); this.accMesh.visible = true; }
            else { this.accMesh = new T.Mesh(wornOf('a', m, D.acc), this.mat); this.rig.add(this.accMesh); }
        }
        const sad = this.saddle;
        if (sad !== this.sadId) {
            this.sadId = sad;
            if (!sad) { if (this.sadMesh) this.sadMesh.visible = false; }
            else if (this.sadMesh) { this.sadMesh.geometry = wornOf('s', m, sad); this.sadMesh.visible = true; }
            else { this.sadMesh = new T.Mesh(wornOf('s', m, sad), this.mat); this.rig.add(this.sadMesh); }
        }
        // the ball in its mouth: where the head has got to
        if (this.carry) {
            if (!this.ball) { this.ball = new T.Mesh(ballGeometry(), ballMaterial()); this.rig.add(this.ball); }
            const U = this.U, y = m.mo[0], z = m.mo[1];
            this.ball.position.set(U[20] * y + U[24] * z + U[28], U[21] * y + U[25] * z + U[29], U[22] * y + U[26] * z + U[30]);
            this.ball.scale.setScalar(1 / Math.max(0.4, this.S));
        }
        if (this.ball) this.ball.visible = this.carry;
    }
    update(dt, ctx) {
        dt = Math.min(dt || 0, 0.1); this.t += dt;
        this._behave(dt, ctx || NOBODY);
        const p = this.root.position, cp = camera.position, dx = cp.x - p.x, dy = cp.y - p.y, dz = cp.z - p.z, d2 = dx * dx + dy * dy + dz * dz;
        const lod = d2 > PET_LOD.hide * PET_LOD.hide ? 2 : d2 > PET_LOD.near * PET_LOD.near ? 1 : 0;
        if (lod !== this.lod) this._setLod(lod);
        // growing (and the bigger it's drawn to be ridden), eased
        const ws = this._wantS(), D = this.desc;
        if (this.sk !== D.stage) this.sk = Math.abs(D.stage - this.sk) < 0.02 ? D.stage : this.sk + (D.stage - this.sk) * Math.min(1, dt * 5);
        if (this.S !== ws) this.S = Math.abs(ws - this.S) < 0.003 ? ws : this.S + (ws - this.S) * Math.min(1, dt * 7);
        if (lod === 2 || !this.shown) return;
        // far off its pose is left as it is (looked at again a couple of times a second)
        if (lod === 0) this._pose(dt, false); else if (++this.farN >= 24) { this.farN = 0; this._pose(dt * 24, true); }
        if (this.pop > 0) this.pop -= dt;
        const k = this.S * (this.pop > 0 ? 1 + Math.sin((0.3 - this.pop) / 0.3 * Math.PI) * 0.18 : 1);
        this.rig.scale.setScalar(k);
        this.rig.position.y = this.hopY * Math.min(1.4, Math.max(0.6, this.S));
        this.rig.rotation.y = this.spin;
        if (lod === 0) { this._worn(); this._tags(dt, d2); }
    }
    dispose() {
        if (this.root.parent) this.root.parent.remove(this.root);
        this.mat.dispose(); this.depth.dispose();
        if (this.tag && this.tag.userData.ownTex) this.tag.material.map.dispose();
        if (this.tag) this.tag.material.dispose();
    }
}
export function createPet(desc) { return new Pet(desc); }

// ----- behind the loading screen -----
// one pet wearing something, saddled, with its bubble and its name: everything a pet can put on screen, for a warm-up to compile
let warm = null;
export function petWarmGroup() {
    if (warm) return warm.root;
    const p = createPet({ sp: SPECIES[0].id, stage: GROWN, name: 'Biscuit', acc: ACCS[0].id, mood: 'hungry', mine: true });
    p.lod = 0; p.heartT = 0; p._tags(0.3, 0);
    p.setMode('ride', { saddle: SADDLES[0].id }); p.carry = true; p._worn();
    p.root.traverse((o) => { o.frustumCulled = false; });
    warm = p;
    return p.root;
}
// o: { icons: [stages] (portraits to draw now), compile: false (leave the shaders to your own warm-up: petWarmGroup()) }
export async function preloadPets(o) {
    o = o || {};
    let t0 = performance.now();
    const breathe = async () => { if (performance.now() - t0 > 7) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); } };
    for (const s of SPECIES) { modelOf(s.id); seatOf(s.id); await breathe(); }
    moodSheet(); ballGeometry();
    if (o.compile !== false) {
        const g = petWarmGroup();
        renderer.initTexture(moodSheet().tex);
        try { await Promise.race([renderer.compileAsync(g, camera, scene), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* compiles when the first pet shows */ }
    }
    if (o.icons) for (const st of o.icons) for (const s of SPECIES) { petIconCanvas(s.id, st, o.iconSize || 128); await breathe(); }
    return true;
}

// ----- portraits for the HUD: the head and shoulders, drawn once into a canvas and kept -----
const icons = new Map(), iconUrls = new Map();
let ic = null;
const SRGB = new Uint8Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; SRGB[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
export function petIconCanvas(sp, stage, size) {
    size = size || 128; stage = clamp(stage === undefined ? GROWN : stage | 0, 0, GROWN);
    if (!species(sp)) sp = SPECIES[0].id;
    const key = sp + '|' + stage + '|' + size;
    let cv = icons.get(key);
    if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = cv.height = size;
    icons.set(key, cv);
    if (!ic) {
        const sc = new T.Scene(), sun = new T.DirectionalLight(0xfff4ea, 1.5);
        sun.position.set(-3, 5, 6);
        sc.add(new T.HemisphereLight(0xeaf4ff, 0xd6d0a8, 1.1), new T.AmbientLight(0xffffff, 0.45), sun);
        const pet = createPet({ sp, stage });
        pet.mesh.castShadow = false; pet.mesh.receiveShadow = false; pet.mesh.frustumCulled = false;
        sc.add(pet.root);
        ic = { sc, pet, cam: new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 60), rt: new Map(), col: new T.Color() };
    }
    const pet = ic.pet, px = Math.min(512, size * 2);
    pet.setDesc({ sp, stage, mood: 'happy', acc: '' });
    pet.sk = stage; pet.S = 1; pet.stance = 'stand'; pet.lookY = 0; pet.lookP = 0; pet.tilt = 0; pet.blink = 0; pet.squint = 0; pet.t = 0;
    pet.C.fill(0); pet.C[CH.LEGS] = 1;
    pet.speed = 0; pet.flying = false; pet.sleep = false; pet.em = '';
    pet._pose(0, true);
    pet.rig.scale.setScalar(1); pet.rig.position.y = 0; pet.root.rotation.y = 0.5; pet.root.position.set(0, 0, 0);
    // where its head is now (a baby's is bigger, its body lower), turned with it
    const m = pet.m, U = pet.U, hy = m.hc[0], hz = m.hc[1], cy = U[21] * hy + U[25] * hz + U[29], cz = U[22] * hy + U[26] * hz + U[30], hs = HEAD_S[stage];
    const R = Math.min(m.hc[2] * (m.neck ? 1 + (hs - 1) * 0.5 : hs) * 1.46 + Math.max(0, Math.min(0.7, m.h - m.ht[0])) * 0.5, 2.6), ty = cy - R * 0.1 + Math.max(0, Math.min(0.7, m.h - m.ht[0])) * 0.3;
    const cam = ic.cam, tx = Math.sin(0.5) * cz, tz = Math.cos(0.5) * cz;
    cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.updateProjectionMatrix();
    cam.position.set(tx - 2.4, ty + 4.4, tz + 19); cam.lookAt(tx, ty, tz);
    let rt = ic.rt.get(px);
    if (!rt) { rt = new T.WebGLRenderTarget(px, px, { samples: 4, depthBuffer: true }); ic.rt.set(px, rt); }
    const oldT = renderer.getRenderTarget(), oldA = renderer.getClearAlpha(), oldAuto = renderer.autoClear; renderer.getClearColor(ic.col);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = true;
    renderer.render(ic.sc, cam);
    const buf = new Uint8Array(px * px * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    renderer.setRenderTarget(oldT); renderer.setClearColor(ic.col, oldA); renderer.autoClear = oldAuto;
    // linear, premultiplied, bottom row first -> sRGB, straight, top row first
    const big = px === size ? cv : document.createElement('canvas');
    big.width = big.height = px;
    const x = big.getContext('2d'), img = x.createImageData(px, px), out = img.data;
    for (let y = 0; y < px; y++) for (let i = 0; i < px; i++) {
        const s = ((px - 1 - y) * px + i) * 4, d = (y * px + i) * 4, al = buf[s + 3];
        if (!al) continue;
        const k = 255 / al;
        out[d] = SRGB[Math.min(255, Math.round(buf[s] * k))]; out[d + 1] = SRGB[Math.min(255, Math.round(buf[s + 1] * k))]; out[d + 2] = SRGB[Math.min(255, Math.round(buf[s + 2] * k))]; out[d + 3] = al;
    }
    x.putImageData(img, 0, 0);
    if (big !== cv) { const c2 = cv.getContext('2d'); c2.imageSmoothingQuality = 'high'; c2.drawImage(big, 0, 0, size, size); }
    return cv;
}
export function petIconUrl(sp, stage, size) {
    const key = sp + '|' + stage + '|' + (size || 128);
    let u = iconUrls.get(key);
    if (!u) { u = petIconCanvas(sp, stage, size).toDataURL('image/png'); iconUrls.set(key, u); }
    return u;
}
// what the dev page and the tests ask about
export const petInfo = (sp) => { const m = modelOf(sp); return { tris: m.tris, h: m.h, kind: m.kind, fly: m.fly }; };
