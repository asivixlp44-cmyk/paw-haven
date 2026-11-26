// The townsfolk's traffic: a few cars looping on the town's roads, in the right-hand lanes, driving like people (no THREE, no DOM: the
// game's props.js draws them, tests/traffic-audit.mjs runs this alone for simulated hours).
//
// THE RULES THE CARS DRIVE BY
//  * Every car follows its lane's track (a closed loop, resampled every ~1 stud) at the speed the track allows (12 studs/s on the straights,
//    slower round the junctions and the U-turns) and never goes faster than it can stop for what it sees.
//  * It looks along its own track (what it would do if it simply drove on, speeding up as it can: the next 12 seconds) and sees
//      - anything standing on its track right now (a car, a van, you): it keeps a gap and, if need be, stops short of it (so it follows);
//      - a Rescue Van (yours or another player's: the vans' drives are fixed in time, shared/town.js vanPose, so every van's whole drive is
//        known: looked up every 0.25 s for the next 14 seconds) that will be where the car would be: the car waits short of the place where
//        the van's way begins (the junction, or the start of the stretch it uses) until the van has passed, then follows it;
//      - another car with the right of way (a lower number in TRAFFIC) that could be crossing its path: it waits too, unless that car is
//        itself waiting for it.
//  * A van coming up behind a car that can't get out of its way (it would be caught in its lane, even stopped) makes the car pull over
//    to the kerb and wait for it to pass, then ease back into the lane. Cars never fade or vanish to dodge.
//  * A car caught in the way of something coming puts its foot down to get clear of it (the one case where it would rather go than stop).
//  * Stopping for the player: a car stops short of you if you're in its way (as it always did), unless you're the van's driver.
// Nothing in step() allocates: it is called every frame. (The rare thing it can't help: two or more vans starting within a few seconds of each
// other at one junction, with a car already in it: tests/traffic-audit.mjs counts it, about once in 20 minutes with 5-6 vans at a time.)
import * as TW from '../../shared/town.js';

const { VAN } = TW;

// ----- the lanes -----
// A lane path through road-axis nodes ([x, z] centres of junctions or arm ends, axis-aligned one to the next, the last back to the first):
// each edge is driven 4.5 off the road's middle on the right; a turn is an arc (tight to the right, wide to the left); a node flagged
// u (a third entry) is a U-turn at the end of an arm. Returns the lane's points, starting mid-edge so the lap closes smoothly.
const LANE = 4.5, JUNCTIONS = [[-75, -75], [75, -75], [75, 75], [-75, 75]];
export function lanePath(nodes, o) {
    o = o || {};
    const n = nodes.length, out = [], dir = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const mid = (a, b) => { const d = dir(a, b), r = [-d[1], d[0]]; return [(a[0] + b[0]) / 2 + r[0] * LANE, (a[1] + b[1]) / 2 + r[1] * LANE]; };
    const start = mid(nodes[0], nodes[1]);
    out.push(start);
    for (let i = 1; i <= n; i++) {
        const c = nodes[i % n], p = nodes[(i - 1) % n], q = nodes[(i + 1) % n], d1 = dir(p, c);
        if (c[2] === 'u') {
            const r = [-d1[1], d1[0]];
            for (let j = 0; j <= 6; j++) { const a = j / 6 * Math.PI; out.push([c[0] + r[0] * LANE * Math.cos(a) + d1[0] * LANE * Math.sin(a), c[1] + r[1] * LANE * Math.cos(a) + d1[1] * LANE * Math.sin(a)]); }
            continue;
        }
        const d2 = dir(c, q), cr = d1[0] * d2[1] - d1[1] * d2[0], r1 = [-d1[1], d1[0]], r2 = [-d2[1], d2[0]];
        if (Math.abs(cr) < 0.01) { out.push([c[0] + r1[0] * LANE, c[1] + r1[1] * LANE]); continue; }
        const C = [c[0] + r1[0] * LANE + r2[0] * LANE, c[1] + r1[1] * LANE + r2[1] * LANE], R = cr > 0 ? (o.right || 5) : (o.left || 9);
        const T1 = [C[0] - d1[0] * R, C[1] - d1[1] * R], O = [T1[0] + d2[0] * R, T1[1] + d2[1] * R];
        for (let j = 0; j <= 4; j++) { const a = j / 4 * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a); out.push([O[0] + (T1[0] - O[0]) * ca + d1[0] * R * sa, O[1] + (T1[1] - O[1]) * ca + d1[1] * R * sa]); }
    }
    out.push(start.slice());
    return out;
}
// a route for lanePath's points that loops (it doesn't stop at its ends) and slows through each junction
export function loopRoute(pts, o) {
    const D = { vmax: 12, acc: 3.2, dec: 5, alat: 9, ...(o || {}) }, R = TW.buildRoute(pts, D), n = R.n, v = R.v, s = R.s, t = R.t;
    for (let i = 0; i < n; i++) {
        const x = R.pts[i][0], z = R.pts[i][1];
        for (const J of JUNCTIONS) { const d = Math.hypot(x - J[0], z - J[1]); if (d < 15) v[i] = Math.min(v[i], 4.2 + d / 15 * (D.vmax - 4.2)); }
    }
    v[0] = v[n - 1] = Math.min(v[1], D.vmax);
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * D.acc * (s[i] - s[i - 1])));
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * D.dec * (s[i + 1] - s[i])));
    for (let i = 1; i < n; i++) t[i] = t[i - 1] + (s[i] - s[i - 1]) / Math.max(0.6, (v[i - 1] + v[i]) / 2);
    R.total = t[n - 1];
    return R;
}
// who drives where. The order is the right of way: a car gives way to the ones before it where their paths cross.
export const TRAFFIC = [
    // the hatchbacks go round the central block (clockwise: the block on their right, as people drive here)
    { kind: 'hatch', variant: 'sky', nodes: [[-75, -75], [75, -75], [75, 75], [-75, 75]], at: 0 },
    { kind: 'hatch', variant: 'sun', nodes: [[-75, -75], [75, -75], [75, 75], [-75, 75]], at: 0.5 },
    // the estate up and down the x -75 road, turning round at both ends of it
    { kind: 'estate', variant: 'sage', nodes: [[-75, -185, 'u'], [-75, 185, 'u']], at: 0.15 },
    // the Treat Jar's truck along the south road, end to end
    { kind: 'truck', variant: '', nodes: [[-190, 75, 'u'], [190, 75, 'u']], at: 0.6 },
    // a pickup between the east road's junction on the north road and the beach end of it
    { kind: 'pickup', variant: 'rose', nodes: [[75, -56, 'u'], [75, 185, 'u']], at: 0.35 },
];
// the cars' bodies on the ground: half length, half width, and how far the middle of the body is ahead of the model's origin
export const DIMS = {
    hatch: { hl: 4.9, hw: 2.25, oz: 0 }, estate: { hl: 5.6, hw: 2.3, oz: 0 }, truck: { hl: 6.2, hw: 2.6, oz: -0.15 }, pickup: { hl: 6.3, hw: 2.5, oz: -0.25 },
};
export const VAN_DIM = { hl: VAN.len / 2, hw: VAN.w / 2 };

// ----- how they drive (studs, seconds) -----
const ACC = 3.2, B_PLAN = 7, B_MAX = 12, CRUISE = 12;   // pulling away, the braking a plan counts on, the hardest it brakes, the usual top speed
const M_LEN = 1.2, M_WID = 0.8;                         // a car keeps this much room round its body (added to its half length / half width)
const DSAMP = 2.5, TG = 12, STAT_R = 24, NS = 60;       // the look-ahead: sample spacing, seconds of "if I drove on", how far for standing things, most samples (150 studs)
const H_FC = 0.25, NF = 56, TS_H = 9, SLACK = 0.4;      // a van's future: every 0.25 s for 14 s; how far ahead a car checks it could stop where it is; timing slack
const NGP = 2 * TG + 1;                                 // a car's own "if it set off now" positions, every half second
const L_PULL = 8, LAT_MAX = 3, PULL_HOLD = 1.5;       // pulling over: how far to the right of its lane (onto the pavement), how fast, how long it stays after the van's gone
const R_ME = 1.8;                                       // the player's radius for a car stopping for them
const SIM_VAN_R = 430;                                  // a van further than this from the middle of town can't matter to the cars
const REACH = NS * DSAMP + 24;                          // a van whose drive stays further than this from a car doesn't concern it

const TAU = Math.PI * 2;
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// two rectangles on the ground (centre x z, heading as sin / cos, half length, half width): do they overlap?
export function obb(ax, az, as, ac, ahl, ahw, bx, bz, bs, bc, bhl, bhw) {
    const dx = bx - ax, dz = bz - az, c11 = Math.abs(as * bs + ac * bc), c12 = Math.abs(as * bc - ac * bs);
    if (Math.abs(dx * as + dz * ac) > ahl + bhl * c11 + bhw * c12) return false;
    if (Math.abs(dx * ac - dz * as) > ahw + bhl * c12 + bhw * c11) return false;
    if (Math.abs(dx * bs + dz * bc) > bhl + ahl * c11 + ahw * c12) return false;
    return Math.abs(dx * bc - dz * bs) <= bhw + ahl * c12 + ahw * c11;
}

// ----- a lane's track: the loop's points every ~1 stud, so a position is one lookup -----
function makeTrack(R) {
    const len = R.len, N = Math.max(8, Math.round(len)), ds = len / N;
    const X = new Float64Array(N), Z = new Float64Array(N), H = new Float64Array(N), SN = new Float64Array(N), CS = new Float64Array(N), V = new Float64Array(N), K = new Float64Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
        const s = i * ds;
        while (j < R.n - 2 && R.s[j + 1] < s) j++;
        const s0 = R.s[j], s1 = R.s[j + 1], f = s1 > s0 ? clamp((s - s0) / (s1 - s0), 0, 1) : 0;
        X[i] = R.pts[j][0] + (R.pts[j + 1][0] - R.pts[j][0]) * f; Z[i] = R.pts[j][1] + (R.pts[j + 1][1] - R.pts[j][1]) * f;
        H[i] = R.ry[j] + wrapPi(R.ry[j + 1] - R.ry[j]) * f; SN[i] = Math.sin(H[i]); CS[i] = Math.cos(H[i]);
        V[i] = R.v[j] + (R.v[j + 1] - R.v[j]) * f; K[i] = R.k[j] + (R.k[j + 1] - R.k[j]) * f;
    }
    return { N, ds, len, X, Z, H, SN, CS, V, K, R };
}
function trackAt(T, s, o) {
    let u = s / T.ds; u -= T.N * Math.floor(u / T.N);
    let i = u | 0; const f = u - i; if (i >= T.N) i = 0;
    const j = i + 1 === T.N ? 0 : i + 1;
    o.x = T.X[i] + (T.X[j] - T.X[i]) * f; o.z = T.Z[i] + (T.Z[j] - T.Z[i]) * f;
    o.ry = T.H[i] + wrapPi(T.H[j] - T.H[i]) * f; o.sn = T.SN[i] + (T.SN[j] - T.SN[i]) * f; o.cs = T.CS[i] + (T.CS[j] - T.CS[i]) * f;
    o.v = T.V[i] + (T.V[j] - T.V[i]) * f; o.k = T.K[i] + (T.K[j] - T.K[i]) * f;
    return o;
}
const smp = { x: 0, z: 0, ry: 0, sn: 0, cs: 1, v: 0, k: 0 }, vp = { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false };

// how far a car with the right of way could get in `tau` seconds if it set off now (speeding up to the usual speed)
function goDist(v, tau) {
    const tr = Math.max(0, (CRUISE - v) / ACC);
    return tau <= tr ? v * tau + 0.5 * ACC * tau * tau : v * tr + 0.5 * ACC * tr * tr + CRUISE * (tau - tr);
}

function newFc() { return { x: new Float64Array(NF), z: new Float64Array(NF), sn: new Float64Array(NF), cs: new Float64Array(NF), x0: 0, x1: 0, z0: 0, z1: 0 }; }

function makeCar(spec, idx) {
    const R = loopRoute(lanePath(spec.nodes)), T = makeTrack(R), D = DIMS[spec.kind] || DIMS.hatch;
    // (placed by time along the lap, as before)
    let k = 1; const want = spec.at * R.total;
    while (k < R.n - 1 && R.t[k] < want) k++;
    const c = {
        car: null, R, T, spec, idx, D, hl: D.hl + M_LEN, hw: D.hw + M_WID,
        s: R.s[k] % T.len, v: 0, aS: 0, vPrev: 0, lat: 0, latGoal: 0, latV: 0, latCap: 99, pull: 0, vt: 0, free: 1e9, iDyn: 0, runDyn: -1, blockedBy: null, esc: false, pulling: false, vcap: 0, kHere: 0,
        px: 0, pz: 0, rx: 0, rz: 0, sn: 0, cs: 1, t: 0,
        gp: new Float64Array(NGP * 4),                 // where it could be 0, 0.5, 1 ... seconds from now if it set off: x, z, sin, cos
        pose: { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false },
    };
    trackAt(T, c.s, smp); c.v = smp.v; c.vPrev = c.v;
    return c;
}
// where the car is: the model's origin and the middle of its body, its heading, the pose the model is drawn at
function place(c) {
    const T = c.T, D = c.D;
    trackAt(T, c.s, smp);
    const ry0 = smp.ry, s0 = smp.sn, c0 = smp.cs;
    c.px = smp.x - c0 * c.lat; c.pz = smp.z + s0 * c.lat;
    let ry = ry0, sn = s0, cs = c0;
    if (c.latV > 0.15 || c.latV < -0.15) { ry = ry0 - clamp(Math.atan(c.latV / Math.max(c.v, 2.5)), -0.3, 0.3); sn = Math.sin(ry); cs = Math.cos(ry); }
    c.sn = sn; c.cs = cs;
    c.rx = c.px + sn * D.oz; c.rz = c.pz + cs * D.oz;
    c.vcap = smp.v; c.kHere = smp.k;
    const P = c.pose;
    P.x = c.px; P.z = c.pz; P.ry = ry; P.v = c.v; P.a = c.aS; P.turn = c.v * c.v * smp.k; P.k = c.s / T.len; P.done = false;
    c.t = c.s / T.len * T.R.total;
}

export class TrafficSim {
    // n: how many of TRAFFIC (the first n)
    constructor(n) {
        this.cars = [];
        const list = TRAFFIC.slice(0, n === undefined ? TRAFFIC.length : n);
        for (let i = 0; i < list.length; i++) this.cars.push(makeCar(list[i], i));
        this.fcs = []; this.nv = 0; this.age = 0; this.meIn = false;
        this.rel = new Int32Array(64); this.nrel = 0; this.hitDot = 0;
        this.SX = new Float64Array(NS + 2); this.SZ = new Float64Array(NS + 2); this.SS = new Float64Array(NS + 2); this.SC = new Float64Array(NS + 2);
        for (const c of this.cars) place(c);
    }
    // dt: seconds; me: the player { x, z, y } (cars stop for them) or null; vans: [{ dir: 'out' | 'back', secs }] every van on its drive (secs since it set off)
    step(dt, me, vans) {
        if (!(dt > 0)) return;
        if (dt > 0.25) dt = 0.25;
        // each van's next 14 seconds
        let nv = 0;
        if (vans) {
            for (let i = 0; i < vans.length; i++) {
                const w = vans[i];
                TW.vanPose(w.dir, w.secs, vp);
                if (vp.x * vp.x + vp.z * vp.z > SIM_VAN_R * SIM_VAN_R) continue;
                const F = this.fcs[nv] || (this.fcs[nv] = newFc());
                nv++;
                let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
                for (let k = 0; k < NF; k++) {
                    TW.vanPose(w.dir, w.secs + k * H_FC, vp);
                    F.x[k] = vp.x; F.z[k] = vp.z; F.sn[k] = Math.sin(vp.ry); F.cs[k] = Math.cos(vp.ry);
                    if (vp.x < x0) x0 = vp.x; if (vp.x > x1) x1 = vp.x; if (vp.z < z0) z0 = vp.z; if (vp.z > z1) z1 = vp.z;
                }
                F.x0 = x0; F.x1 = x1; F.z0 = z0; F.z1 = z1;
            }
        }
        this.nv = nv; this.age = 0;
        // (the player at the wheel of a van is the van, not someone standing in the road)
        this.meIn = false;
        if (me && nv) for (let j = 0; j < nv; j++) { const F = this.fcs[j], dx = F.x[0] - me.x, dz = F.z[0] - me.z; if (dx * dx + dz * dz < 36) { this.meIn = true; break; } }
        const n = Math.max(1, Math.ceil(dt / 0.034)), h = dt / n;
        for (let k = 0; k < n; k++) this.sub(h, me && !this.meIn ? me : null);
    }
    sub(dt, me) {
        const cars = this.cars;
        for (let i = 0; i < cars.length; i++) place(cars[i]);
        for (let i = 0; i < cars.length; i++) this.plan(cars[i], me, dt);
        for (let i = 0; i < cars.length; i++) drive(cars[i], dt);
        this.age += dt;
    }
    // is a rectangle in the way of a van's drive at ANY time (or, if what is a car with the right of way, of where it could be if it set off)?
    // That is the swath: a waiting car must keep out of it while something comes along it. what: aligned()'s answer.
    swathOf(what, px, pz, sn, cs, hl, hw, only) {
        const fcs = this.fcs, rel = this.rel;
        for (let r = 0; r < this.nrel; r++) {
            if (only && what !== rel[r] + 1) continue;
            const F = fcs[rel[r]];
            for (let k = 0; k < NF; k += 2) {
                const dx = F.x[k] - px, dz = F.z[k] - pz;
                if (dx * dx + dz * dz > 400) continue;
                if (obb(px, pz, sn, cs, hl, hw, F.x[k], F.z[k], F.sn[k], F.cs[k], VAN_DIM.hl, VAN_DIM.hw)) return true;
            }
        }
        if (what >= 1000) {
            const o = this.cars[what - 1000], g = o.gp;
            for (let m = 0; m < NGP; m++) {
                const gx = g[m * 4], gz = g[m * 4 + 1], dx = gx - px, dz = gz - pz;
                if (dx * dx + dz * dz > 300 || g[m * 4 + 2] * sn + g[m * 4 + 3] * cs > 0.5) continue;
                if (obb(px, pz, sn, cs, hl, hw, gx, gz, g[m * 4 + 2], g[m * 4 + 3], o.D.hl + 0.6, o.D.hw + 0.4)) return true;
            }
        }
        return false;
    }
    // will something be there at this moment (tau seconds from now) if I drive on? 0 for no, else what (as swathOf's id)
    aligned(c, tau, px, pz, sn, cs, hl, hw) {
        const fcs = this.fcs, rel = this.rel, cars = this.cars, ta = tau + this.age;
        const k0 = Math.max(0, Math.floor((ta - SLACK) / H_FC)), k1 = Math.min(NF - 1, Math.ceil((ta + SLACK) / H_FC));
        for (let r = 0; r < this.nrel; r++) {
            const F = fcs[rel[r]];
            for (let k = k0; k <= k1; k++) {
                const dx = F.x[k] - px, dz = F.z[k] - pz;
                if (dx * dx + dz * dz > 300) continue;
                if (obb(px, pz, sn, cs, hl, hw, F.x[k], F.z[k], F.sn[k], F.cs[k], VAN_DIM.hl, VAN_DIM.hw)) return rel[r] + 1;
            }
        }
        const m0 = Math.max(0, Math.floor((tau - SLACK) * 2)), m1 = Math.min(NGP - 1, Math.ceil((tau + SLACK) * 2));
        for (let j = 0; j < c.idx; j++) {
            const o = cars[j], g = o.gp;
            if (o.blockedBy === c || Math.abs(o.rx - px) + Math.abs(o.rz - pz) > REACH + 20) continue;
            for (let m = m0; m <= m1; m++) {
                const gx = g[m * 4], gz = g[m * 4 + 1], dx = gx - px, dz = gz - pz;
                if (dx * dx + dz * dz > 300 || g[m * 4 + 2] * sn + g[m * 4 + 3] * cs > 0.5) continue;
                if (obb(px, pz, sn, cs, hl, hw, gx, gz, g[m * 4 + 2], g[m * 4 + 3], o.D.hl + 0.6, o.D.hw + 0.4)) return 1000 + j;
            }
        }
        return 0;
    }
    // if the car braked to a stop right here (off: how far to the right of its lane), would a van drive into it?
    stopHit(c, off, wide) {
        const T = c.T, v = c.v, hl = c.hl, hw = c.hw + (wide || 0), oz = c.D.oz, fcs = this.fcs, rel = this.rel, ts = v / B_PLAN;
        for (let tq = 0; tq <= TS_H; tq += 0.5) {
            const tt = tq < ts ? tq : ts, sd = v * tt - 0.5 * B_PLAN * tt * tt;
            trackAt(T, c.s + sd, smp);
            const sn = smp.sn, cs = smp.cs, px = smp.x - cs * off + sn * oz, pz = smp.z + sn * off + cs * oz, ta = tq + this.age;
            const k0 = Math.max(0, Math.floor((ta - SLACK) / H_FC)), k1 = Math.min(NF - 1, Math.ceil((ta + SLACK) / H_FC));
            for (let r = 0; r < this.nrel; r++) {
                const F = fcs[rel[r]];
                for (let k = k0; k <= k1; k++) {
                    const dx = F.x[k] - px, dz = F.z[k] - pz;
                    if (dx * dx + dz * dz > 300) continue;
                    if (obb(px, pz, sn, cs, hl, hw, F.x[k], F.z[k], F.sn[k], F.cs[k], VAN_DIM.hl, VAN_DIM.hw)) { this.hitDot = F.sn[k] * sn + F.cs[k] * cs; return true; }
                }
            }
        }
        return false;
    }
    // what the car at the front of its track sees, and the speed it can carry for it
    plan(c, me, dt) {
        const T = c.T, v = c.v, hl = c.hl, hw = c.hw, oz = c.D.oz, cars = this.cars, nv = this.nv, fcs = this.fcs, ci = c.idx, SX = this.SX, SZ = this.SZ, SS = this.SS, SC = this.SC;
        // the vans whose drives come within reach of this car
        let nr = 0;
        for (let j = 0; j < nv; j++) { const F = fcs[j]; if (c.px > F.x0 - REACH && c.px < F.x1 + REACH && c.pz > F.z0 - REACH && c.pz < F.z1 + REACH) this.rel[nr++] = j; }
        this.nrel = nr;
        const watch = nr > 0 || ci > 0;
        const lat0 = c.lat, latG = c.latGoal;
        let dStat = 99, dMe = 99, iDyn = 0, what = 0, blocker = null, n = 0;
        let tau = 0, vprev = v;
        for (let i = 1; i <= NS; i++) {
            const dl = i * DSAMP;
            trackAt(T, c.s + dl, smp);
            const vi = Math.min(smp.v, Math.sqrt(v * v + 2 * ACC * dl));
            tau += DSAMP / Math.max(0.5 * (vprev + vi), 1.2); vprev = vi;
            if (tau > TG) break;
            let li = lat0 + clamp(latG - lat0, -LAT_MAX * tau, LAT_MAX * tau);
            if (smp.k < -0.001) { const cap = 1 / -smp.k - hw; if (li > cap) li = cap > 0 ? cap : 0; }
            const sn = smp.sn, cs = smp.cs, px = smp.x - cs * li + sn * oz, pz = smp.z + sn * li + cs * oz;
            SX[i] = px; SZ[i] = pz; SS[i] = sn; SC[i] = cs; n = i;
            // standing things on the way (a car, a van, the player): the nearest one
            if (dl <= STAT_R && dStat === 99) {
                for (let j = 0; j < cars.length; j++) {
                    const o = cars[j];
                    if (o === c) continue;
                    const dx = o.rx - px, dz = o.rz - pz;
                    if (dx * dx + dz * dz > 400 || dx * sn + dz * cs < -2) continue;
                    if (obb(px, pz, sn, cs, hl, hw, o.rx, o.rz, o.sn, o.cs, o.D.hl, o.D.hw)) { dStat = dl; blocker = o; break; }
                }
                if (dStat === 99) for (let r = 0; r < nr; r++) {
                    const F = fcs[this.rel[r]], dx = F.x[0] - px, dz = F.z[0] - pz;
                    if (dx * dx + dz * dz > 400) continue;
                    if (obb(px, pz, sn, cs, hl, hw, F.x[0], F.z[0], F.sn[0], F.cs[0], VAN_DIM.hl, VAN_DIM.hw)) { dStat = dl; break; }
                }
            }
            if (me && dl <= 40 && dMe === 99 && Math.abs(me.y || 0) < 7) {
                const dx = me.x - px, dz = me.z - pz, lz = dx * sn + dz * cs, lx = dx * cs - dz * sn;
                if (lz > -hl - R_ME && lz < hl + R_ME && lx > -hw - R_ME && lx < hw + R_ME) dMe = dl;
            }
            // what will be there when I am: the vans (their whole drive is known) and the cars with the right of way crossing me
            if (watch && iDyn === 0) what = this.aligned(c, tau, px, pz, sn, cs, hl, hw), iDyn = what ? i : 0;
        }
        c.blockedBy = blocker; c.esc = false;
        c.free = dStat < 99 ? Math.max(0, dStat - DSAMP) : 1e9; c.iDyn = iDyn; c.runDyn = -1;
        let vt = c.vcap;
        if (dStat < 99) vt = Math.min(vt, Math.sqrt(2 * B_PLAN * Math.max(0, dStat - DSAMP - 1.0)));
        if (iDyn > 0) {
            // where does the way of that something begin? (the first of the samples before the clash that lie in its swath); a car already in it
            // can't wait for it, and goes on (pulling over if it's a van coming up behind)
            let e = iDyn;
            while (e > 1 && this.swathOf(what, SX[e - 1], SZ[e - 1], SS[e - 1], SC[e - 1], hl, hw)) e--;
            const trapped = e === 1 && this.swathOf(what, c.rx, c.rz, c.sn, c.cs, hl, hw, true);
            c.runDyn = trapped ? 0 : e;
            c.esc = trapped;
            if (!trapped) vt = Math.min(vt, Math.sqrt(2 * B_PLAN * Math.max(0, e * DSAMP - DSAMP - 2.5)));
        }
        if (dMe < 99) vt = Math.min(vt, Math.sqrt(2 * B_PLAN * Math.max(0, dMe - DSAMP - 1.5)));
        // (caught in the way of something coming: it puts its foot down and gets out of it, unless something's in front of it)
        if (c.esc && dStat === 99 && dMe === 99) vt = Math.max(vt, Math.min(c.vcap * 1.6, 10));
        // would a van run me down if I stopped right here and it came my way, from behind? then I pull over to the kerb and wait for it
        if (nr && this.stopHit(c, 0)) {
            if (this.hitDot > 0.5 && !this.stopHit(c, Math.min(L_PULL, c.latCap), 0.6)) c.pull = PULL_HOLD;
        }
        if (c.pull > 0) c.pull -= dt;
        c.pulling = c.pull > 0;
        // (on its way to the kerb it keeps rolling, unless something's in the way; once there it waits for the van to pass)
        if (c.pulling) { if (c.lat < L_PULL - 1.5) { if (dStat === 99 && dMe === 99) vt = Math.max(vt, Math.min(c.vcap, 6)); } else vt = 0; }
        c.vt = vt;
        // where it could be if it set off now: the cars after it give way to this
        const g = c.gp, fr = Math.max(0, c.free - 0.5);
        for (let m = 0; m < NGP; m++) {
            trackAt(T, c.s + Math.min(goDist(v, m * 0.5), fr), smp);
            g[m * 4] = smp.x - smp.cs * c.lat + smp.sn * oz; g[m * 4 + 1] = smp.z + smp.sn * c.lat + smp.cs * oz; g[m * 4 + 2] = smp.sn; g[m * 4 + 3] = smp.cs;
        }
    }
}
// speed up or brake towards what the plan allows; ease sideways; move along the track
function drive(c, dt) {
    const T = c.T, dv = c.vt - c.v;
    c.v += dv > 0 ? Math.min(dv, (c.esc ? 2 * ACC : ACC) * dt) : Math.max(dv, -B_MAX * dt);
    if (c.v < 0.02 && c.vt < 0.02) c.v = 0;
    c.aS += ((c.v - c.vPrev) / dt - c.aS) * Math.min(1, dt * 10); c.vPrev = c.v;
    // how far to the side it can go: not into the inside of a right-hand bend
    let cap = 99;
    for (let d = 0; d <= 15; d += 5) { trackAt(T, c.s + d, smp); if (smp.k < -0.001) { const k = 1 / -smp.k - c.hw; if (k < cap) cap = k; } }
    c.latCap = Math.max(0, cap);
    c.latGoal = c.pulling ? Math.min(L_PULL, c.latCap) : 0;
    const rate = Math.min(LAT_MAX, 0.3 * Math.max(c.v, 3)), dl = clamp(c.latGoal - c.lat, -rate * dt, rate * dt);
    c.lat += dl; c.latV += (dl / dt - c.latV) * Math.min(1, dt * 8);
    c.s += c.v * dt; if (c.s >= T.len) c.s -= T.len;
}
