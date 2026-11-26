// The town's traffic against the Rescue Vans: runs client/src/traffic.js alone (no browser) for a few simulated minutes with vans driving
// both routes on repeat, and counts what must never happen: a car overlapping another car or a van (must be 0) and a car that stops for
// good (stuck: must be 0).   node tests/traffic-audit.mjs [simulated minutes = 20] [vans at once = 3] [seed = 1] [jitter = 0 | 1]
// (jitter 1: frames of 7 to 50 ms and the odd 120 ms hitch instead of a steady 60 fps. DUMP=1 prints the last 10 seconds before the first
// overlap; DBGAT=<s> DBGCAR=<i> says what a car overlaps in the plan at that moment.)
// Vans come one after another on each of the "van drivers" (out, then back, then out...), at random starts: 1-4 at once is what a room of
// players does; with 5-6 at once, rarely, two vans starting within seconds of each other at one junction with a car in it can still clash.
import { TrafficSim, DIMS, VAN_DIM, obb } from '../client/src/traffic.js';
import { ROUTES, vanPose } from '../shared/town.js';
import { rngFrom } from '../shared/config.js';

const MIN = +(process.argv[2] || 20), NVANS = +(process.argv[3] || 3), SEED = +(process.argv[4] || 1), JITTER = +(process.argv[5] || 0);
const rnd = rngFrom(SEED * 7919 + 13);
const sim = new TrafficSim();
const cars = sim.cars;
const vans = [];                   // the vans on the road now: { dir, secs }
const slots = [];                  // each driver: when the next trip starts, which way
for (let i = 0; i < NVANS; i++) slots.push({ next: rnd() * 25, dir: rnd() < 0.5 ? 'out' : 'back', van: null });
const vp = { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false };
const over = new Map();            // pair key -> the time it began overlapping
const events = [];
let nCC = 0, nCV = 0, overFrames = 0, steps = 0, pulls = 0, trips = 0;
const stuckRef = cars.map((c) => ({ x: c.px, z: c.pz, t: 0, flagged: false }));
const stuck = [];
const stoppedT = cars.map(() => 0), pullWas = cars.map(() => false), maxStop = cars.map(() => 0), runT = cars.map(() => 0);
let t = 0;
const T_END = MIN * 60;

const rect = (c) => { const P = c.pose, sn = Math.sin(P.ry), cs = Math.cos(P.ry); return [P.x + sn * c.D.oz, P.z + cs * c.D.oz, sn, cs, c.D.hl, c.D.hw]; };
function note(kind, a, b, A, B) {
    const key = a + '|' + b;
    if (!over.has(key)) {
        over.set(key, t);
        if (kind === 'cc') nCC++; else nCV++;
        if (events.length < 10) events.push(`t=${t.toFixed(1)}s ${kind} ${a} x ${b}  at (${A[0].toFixed(1)}, ${A[1].toFixed(1)}) / (${B[0].toFixed(1)}, ${B[1].toFixed(1)})`);
    }
    seenNow.add(key);
}
const seenNow = new Set();
const hist = [];                   // the last seconds, to show how the first overlap came about (DUMP=1)
let dumped = 0, lastSnap = -1;
const DUMP = !!process.env.DUMP;

while (t < T_END) {
    const dt = JITTER ? 1 / 144 + rnd() * (1 / 20 - 1 / 144) + (rnd() < 0.002 ? 0.12 : 0) : 1 / 60;
    t += dt; steps++;
    // the vans
    for (const s of slots) {
        if (s.van) {
            s.van.secs += dt;
            if (s.van.secs >= ROUTES[s.van.dir].total) { vans.splice(vans.indexOf(s.van), 1); s.van = null; s.dir = s.dir === 'out' ? 'back' : 'out'; s.next = t + 2 + rnd() * 6; }
        } else if (t >= s.next) { s.van = { dir: s.dir, secs: 0 }; vans.push(s.van); trips++; }
    }
    sim.step(dt, null, vans);
    if (process.env.DBGAT && t >= +process.env.DBGAT && t < +process.env.DBGAT + dt * 1.5) {
        const c = cars[+process.env.DBGCAR || 0];
        for (let j = 0; j < c.idx; j++) {
            const o = cars[j], g = o.gp;
            for (let m = 0; m < g.length / 4; m++) if (g[m * 4 + 2] * c.sn + g[m * 4 + 3] * c.cs <= 0.5 && obb(c.rx, c.rz, c.sn, c.cs, c.hl, c.hw, g[m * 4], g[m * 4 + 1], g[m * 4 + 2], g[m * 4 + 3], o.D.hl + 0.6, o.D.hw + 0.4)) console.log(`DBG car#${j} gp m=${m} (${g[m * 4].toFixed(1)}, ${g[m * 4 + 1].toFixed(1)}) h=${Math.atan2(g[m * 4 + 2], g[m * 4 + 3]).toFixed(2)} free=${o.free}`);
        }
        for (let j = 0; j < sim.nv; j++) {
            const F = sim.fcs[j];
            for (let k = 0; k < 56; k++) if (obb(c.rx, c.rz, c.sn, c.cs, c.hl, c.hw, F.x[k], F.z[k], F.sn[k], F.cs[k], VAN_DIM.hl, VAN_DIM.hw)) console.log(`DBG van#${j} k=${k} at (${F.x[k].toFixed(1)}, ${F.z[k].toFixed(1)}) h=${Math.atan2(F.sn[k], F.cs[k]).toFixed(2)}  car (${c.rx.toFixed(1)}, ${c.rz.toFixed(1)}) hl ${c.hl} hw ${c.hw}`);
        }
    }
    // overlaps
    seenNow.clear();
    for (let i = 0; i < cars.length; i++) {
        const A = rect(cars[i]);
        for (let j = i + 1; j < cars.length; j++) {
            const B = rect(cars[j]);
            if (obb(A[0], A[1], A[2], A[3], A[4], A[5], B[0], B[1], B[2], B[3], B[4], B[5])) note('cc', cars[i].spec.kind + i, cars[j].spec.kind + j, A, B);
        }
        for (const w of vans) {
            vanPose(w.dir, w.secs, vp);
            const sn = Math.sin(vp.ry), cs = Math.cos(vp.ry);
            if (obb(A[0], A[1], A[2], A[3], A[4], A[5], vp.x, vp.z, sn, cs, VAN_DIM.hl, VAN_DIM.hw)) note('cv', cars[i].spec.kind + i, 'van-' + w.dir + '@' + w.secs.toFixed(0), A, [vp.x, vp.z]);
        }
    }
    if (DUMP && t - lastSnap >= 0.25) {
        lastSnap = t;
        hist.push(`t=${t.toFixed(2)} ` + cars.map((c, i) => `${c.spec.kind[0]}${i}(${c.px.toFixed(1)},${c.pz.toFixed(1)} v${c.v.toFixed(1)} vt${c.vt.toFixed(1)} l${c.lat.toFixed(1)}${c.pulling ? "P" : ""} i${c.iDyn}r${c.runDyn})`).join(' ') + ' | ' + vans.map((w) => { vanPose(w.dir, w.secs, vp); return `${w.dir}@${w.secs.toFixed(1)}(${vp.x.toFixed(1)},${vp.z.toFixed(1)} v${vp.v.toFixed(0)})`; }).join(' '));
        if (hist.length > 40) hist.shift();
    }
    if (DUMP && seenNow.size && !dumped) { dumped = 1; console.log(hist.join('\n')); }
    if (seenNow.size) overFrames++;
    for (const k of [...over.keys()]) if (!seenNow.has(k)) over.delete(k);
    // stuck: no real movement for 45 s
    cars.forEach((c, i) => {
        const r = stuckRef[i];
        if (Math.hypot(c.px - r.x, c.pz - r.z) > 3) { r.x = c.px; r.z = c.pz; r.t = t; r.flagged = false; }
        else if (t - r.t > 45 && !r.flagged) { r.flagged = true; stuck.push(`t=${t.toFixed(0)}s car ${c.spec.kind}${i} at (${c.px.toFixed(1)}, ${c.pz.toFixed(1)}) v=${c.v.toFixed(2)} vt=${c.vt.toFixed(2)} free=${c.free.toFixed(1)}`); }
        if (c.v < 0.3) { stoppedT[i] += dt; maxStop[i] = Math.max(maxStop[i], stoppedT[i]); } else { stoppedT[i] = 0; runT[i] += dt; }
        if (c.pulling && !pullWas[i]) pulls++;
        pullWas[i] = c.pulling;
    });
}
const avg = cars.map((c, i) => (runT[i] / T_END * 100).toFixed(0) + '%');
console.log(`simulated ${MIN} min, ${NVANS} van drivers, ${trips} drives, ${steps} steps (${JITTER ? 'jittery frames' : '60 fps'}); cars: ${cars.map((c) => c.spec.kind).join(', ')}`);
console.log(`car/car overlaps: ${nCC}   car/van overlaps: ${nCV}   frames with any overlap: ${overFrames}   stuck cars: ${stuck.length}   pull-overs: ${pulls}`);
console.log(`share of time each car is moving: ${avg.join(' ')}   longest stop (s): ${maxStop.map((v) => v.toFixed(0)).join(' ')}`);
for (const e of events) console.log('  overlap  ' + e);
for (const e of stuck) console.log('  stuck    ' + e);
process.exit(nCC + nCV + stuck.length ? 1 : 0);
