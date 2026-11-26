// The town on its own (no server, no HUD, nobody in it): client/dev-world.html, with the Rescue Center's lot, the country road and the Riding
// Club. node tests/look-world.mjs drives it through window.__dw (views, the time of day, the gates and the kennel door, the numbers, the
// checks); opened by hand it's a free camera:
//   W A S D move, Q / E down / up, drag to look, Shift fast, N day / night, F the fly-through, 1..9 a block's view.
// ?q=low: as a phone draws it (no shadow map).
import { T, V3, scene, camera, renderer, sun, updateSky, setDayPhase, SUN_DIRECTION, groundAt } from './engine.js';
import { cullBatches } from './geo.js';
import { CU } from './clock.js';
import * as W from './world.js';
import * as TW from '../../shared/town.js';
import { nightK } from '../../shared/config.js';
import { HW, PH, STEP } from '../../shared/physics.js';
const { ROUTES, VAN } = TW;

const errors = [];
addEventListener('error', (e) => errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => errors.push('promise: ' + ((e.reason && e.reason.message) || e.reason)));
const LOWQ = new URLSearchParams(location.search).get('q') === 'low';
renderer.shadowMap.enabled = !LOWQ;
renderer.setPixelRatio(1);
renderer.shadowMap.autoUpdate = true;
sun.shadow.mapSize.set(LOWQ ? 512 : 1024, LOWQ ? 512 : 1024);

const info = document.querySelector('#info');
const focus = new V3(TW.SPAWN.x, 0, TW.SPAWN.z), look = new V3(), snapV = new V3(), LX = new V3(), LY = new V3(), UP = new V3(0, 1, 0), tmp = new V3();
let phase = 0.5, yaw = Math.PI, pitch = -0.25, flying = false, flyT = 0, roofs = null;
// the sun's shadow follows what's being looked at, in steps of one texel of its map (as the game does round the player)
function snapShadow(p) {
    const D = SUN_DIRECTION;
    LX.copy(UP).cross(D).normalize(); LY.copy(D).cross(LX);
    const c = sun.shadow.camera, texel = (c.right - c.left) / sun.shadow.mapSize.x;
    const a = Math.round(p.dot(LX) / texel) * texel, b = Math.round(p.dot(LY) / texel) * texel;
    snapV.copy(LX).multiplyScalar(a).addScaledVector(LY, b).addScaledVector(D, p.dot(D));
    sun.target.position.copy(snapV);
    sun.position.copy(snapV).addScaledVector(D, 200);
}
// a camera at (px, py, pz) looking at (tx, ty, tz): what's looked at is "where you are" (the roof over it goes, the shadows follow it)
function view(px, py, pz, tx, ty, tz) {
    flying = false;
    camera.position.set(px, py, pz); look.set(tx, ty, tz); camera.lookAt(look);
    focus.copy(look);
    const d = tmp.copy(look).sub(camera.position).normalize();
    yaw = Math.atan2(d.x, d.z); pitch = Math.asin(d.y);
}
// the fly-through: round every block and back
const TOUR = [[-150, 14, -20, -150, 5, -90], [-150, 16, -112, -150, 7, -165], [-95, 40, -100, -20, 0, -165], [0, 34, -95, 0, 0, -150], [70, 26, -110, 150, 12, -160], [160, 27, -168, 60, 0, 60],
    [150, 34, 24, 150, 6, -30], [150, 30, -16, 150, 0, 32], [60, 45, 60, 0, 2, 0], [0, 30, 100, 0, 0, 195], [22, 8, 176, 0, 2, 216], [112, 34, 104, 150, 2, 155], [-100, 44, 88, -150, 3, 160], [-150, 40, 70, -150, 4, 5],
    [60, 30, -190, 75, 6, -232], [80, 30, -250, 40, 4, -330], [30, 36, -380, 0, 3, -430], [0, 40, -415, 0, 6, -470], [-40, 30, -440, 0, 8, -500], [-150, 14, -20, -150, 5, -90]];
function tour(dt) {
    flyT += dt / 5;
    const i = Math.floor(flyT) % (TOUR.length - 1), k = flyT % 1, e = k * k * (3 - 2 * k), a = TOUR[i], b = TOUR[i + 1], m = (j) => a[j] + (b[j] - a[j]) * e;
    camera.position.set(m(0), m(1), m(2)); look.set(m(3), m(4), m(5)); camera.lookAt(look); focus.copy(look);
}
const keys = new Set();
addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyN') phase = phase > 0.25 && phase < 0.75 ? 0 : 0.5;
    if (e.code === 'KeyF') { flying = !flying; flyT = 0; }
    if (/^Digit[1-9]$/.test(e.code)) { const k = +e.code.slice(5) - 1, x = TW.blockCenter(k % 3), z = TW.blockCenter(Math.floor(k / 3)); view(x, 70, z + 80, x, 0, z); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
let drag = false;
renderer.domElement.addEventListener('pointerdown', () => { drag = true; });
addEventListener('pointerup', () => { drag = false; });
addEventListener('pointermove', (e) => { if (drag) { yaw -= e.movementX * 0.004; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.004)); } });
function freeCam(dt) {
    const sp = (keys.has('ShiftLeft') ? 140 : 45) * dt, fx = Math.sin(yaw), fz = Math.cos(yaw), p = camera.position;
    const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), u = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    p.x += (fx * f - fz * s) * sp; p.z += (fz * f + fx * s) * sp; p.y = Math.max(1, p.y + u * sp);
    look.set(p.x + fx * Math.cos(pitch) * 30, p.y + Math.sin(pitch) * 30, p.z + fz * Math.cos(pitch) * 30);
    camera.lookAt(look);
    // (where you'd be standing: on the ground ahead)
    const k = p.y > 2 && pitch < -0.05 ? Math.min(60, p.y / -Math.tan(pitch)) : 30;
    focus.set(p.x + fx * k, 0, p.z + fz * k);
}

// ----- the checks: every spot, pad, landing place and hidden thing can be stood at; both courses and the drawn track can be walked
// or ridden without bumping into anything -----
function checks() {
    const all = W.townBoxes(), boxes = all.filter((c) => !c.edge && !c.door), out = [];
    // what a body hw wide standing at (x, y, z) would be in (not what it can step up onto)
    const hit = (x, y, z, hw) => boxes.filter((c) => Math.hypot(Math.max(c.min[0] - x, 0, x - c.max[0]), Math.max(c.min[2] - z, 0, z - c.max[2])) < hw && c.max[1] > y + 0.01 && c.min[1] < y + PH && (c.max[1] - y > STEP || c.noStep));
    const what = (c) => '[' + c.min.map((v) => +v.toFixed(1)) + ' .. ' + c.max.map((v) => +v.toFixed(1)) + ']' + (c.tree ? ' tree' : '');
    const pts = [];
    // (the campfire, the tub and the hammock are where their spots are: you stand beside them)
    for (const s of Object.values(TW.SPOTS)) if (!['campfire', 'homeTub', 'campBlanket'].includes(s.id)) pts.push(['spot ' + s.id, s.x, s.y || TW.groundY(s.x, s.z), s.z]);
    for (const b of TW.BUILDINGS) pts.push(['pad ' + b.id, b.pad.x, TW.groundY(b.pad.x, b.pad.z), b.pad.z]);
    TW.DROPS.forEach(([x, z], i) => pts.push(['drop ' + i, x, TW.groundY(x, z), z]));
    for (const [k, L] of Object.entries(TW.HUNT_POS)) L.forEach(([x, y, z], i) => pts.push([k + ' ' + i, x, Math.max(y, TW.groundY(x, z)), z]));
    for (const [k, L] of Object.entries(TW.JOB_POINTS)) L.forEach(([x, z], i) => pts.push(['job ' + k + ' ' + i, x, TW.groundY(x, z), z]));
    for (const [n, x, y, z] of pts) { const h = hit(x, y, z, HW); if (h.length) out.push(n + ' (' + [x, y, z] + ') is inside ' + h.map(what).join(' ')); }
    const walk = (name, P, hw) => {
        for (let i = 1; i < P.length; i++) {
            const [ax, az] = P[i - 1], [bx, bz] = P[i], n = Math.ceil(Math.hypot(bx - ax, bz - az)), seen = new Set();
            for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; for (const c of hit(x, TW.groundY(x, z), z, hw)) seen.add(c); }
            if (seen.size) out.push(name + ' ' + (i - 1) + ' -> ' + i + ' (' + P[i] + ') bumps into ' + [...seen].map(what).join(' '));
        }
    };
    walk('parkWalk', TW.COURSES.parkWalk, 2); walk('the track', TW.TRAIL, 3.5);
    // the straight line from ring to ring too (except behind the Riding Club, where the track goes round)
    const run = [TW.TRAIL[0], ...TW.COURSES.cloverRun];
    for (let i = 1; i < run.length; i++) if (i !== 15) walk('cloverRun ring ' + (i - 1), [run[i - 1], run[i]], 3);
    // the ways in: up your path and through the door to the bowl, the tub's side and the pet room; from the van's bay through the Rescue
    // Center's door, along its queue lane to the desk, into the waiting room and the office, round the desk (the kennel door is open: it's
    // not a wall in this check) and along the kennels
    const S = TW.SPOTS, at = (s) => [s.x, s.z], mid = [TW.SPAWN.x, 4], C = TW.CENTER;
    walk('into the cottage', [[TW.SPAWN.x, -58], at(S.homeDoor), mid, [-150, 21], at(S.homeBowl), [-152, 21], mid, [S.homeTub.x + 4.6, S.homeTub.z - 0.5], mid, at(S.petRoom)], HW);
    walk('into the center', [[TW.ARRIVE.center.x, TW.ARRIVE.center.z], [-8, -462], at(S.centerDoor), [0, -472], at(S.desk), [-12, -491.5], [-26, -489], at(S.waiting)], HW);
    walk('into the office', [[-12, -492], [12, -492], [26, -492], [30, -490], [38, -490], at(S.office)], HW);
    walk('to the kennels', [at(S.desk), [16.8, -491], [16.8, -500], [6, -504], [0, -506], [0, -512], [4, -522], ...TW.STALLS.flatMap((s, i) => [[s.x, -522], at(S['stall' + i])])], HW);
    walk('out to the dog meadow', [at(S.centerDoor), [0, -458], [10, -456], [14, -449], [68, -449], [68, -556], [68, -563], [30, -575]], HW);
    walk('through the paddock', [[-150, -94], [-150, -110], [-140, -110], [-140, -133], [-110, -133], at(S.paddockGate), [-92, -134]], HW);
    walk('to the stables', [[-92, -134], [-92, -176], at(S.stableB), [-150, -175.5], at(S.stableA), at(S.tack)], HW);
    // the van's two drives: the van's footprint (its width, and its nose and tail) on every step of both is clear of everything solid (but the shut
    // gates, which swing up for it, and the town's edge, which the gate's gap goes through)
    const vanHit = (x, z, ry) => {
        const s = Math.sin(ry), c = Math.cos(ry), L = VAN.len / 2 - 1.2, E = [];
        for (const k of [-L, 0, L]) {
            const px = x + s * k, pz = z + c * k;
            for (const bx of all) {
                if (bx.gate || (bx.edge && bx.max[2] <= -TW.TOWN_R + 0.01 && bx.min[0] < -200) || bx.max[1] < 0.3 || bx.min[1] > VAN.h) continue;
                if (Math.hypot(Math.max(bx.min[0] - px, 0, px - bx.max[0]), Math.max(bx.min[2] - pz, 0, pz - bx.max[2])) < VAN.w / 2) E.push(bx);
            }
        }
        return E;
    };
    for (const dir of ['out', 'back']) {
        const R = ROUTES[dir], seen = new Set();
        for (let i = 0; i < R.n; i++) for (const bx of vanHit(R.pts[i][0], R.pts[i][1], R.ry[i])) seen.add(bx);
        if (seen.size) out.push("the van's drive " + dir + ' bumps into ' + [...seen].map(what).join(' '));
    }
    // the physics' world: the floor is the lie of the land, the boxes near a place are found, the camera's ray stops at a wall
    const w = W.makeWorld(), H = TW.HILL.top;
    w.at(TW.SPAWN.x, TW.SPAWN.z);
    if (!w.solids.length) out.push('makeWorld: no boxes near the spawn');
    for (const [x, z, y] of [[0, 0, 0], [H.x, H.z, H.y], [TW.POND.x, TW.POND.z, -TW.POND.d], [0, 224, TW.groundY(0, 224)]]) if (Math.abs(w.floorAt(x, z) - y) > 1e-6 || W.floorY(x, z) !== w.floorAt(x, z)) out.push('the floor at ' + [x, z] + ' is ' + w.floorAt(x, z) + ', not ' + y);
    if (TW.groundY(0, 224) > TW.SEA_Y - 0.5) out.push('the cove is not under water at the edge');
    W.setInside('');
    const ray = W.rayBoxes(new V3(TW.HOME.x0 + 8, 6, TW.HOME.z0 + 7), new V3(0, 0, -1), 40);
    // (the walls stand their full height whether you're in or not: a ray over the 4.8 line hits them too)
    W.setInside('home');
    if (!(W.rayBoxes(new V3(TW.HOME.x0 + 8, 6, TW.HOME.z0 + 7), new V3(0, 0, -1), 40) < 9)) out.push('rayBoxes: a ray over the old cutaway line should still hit the cottage wall (no cutaway)');
    W.setInside('');
    if (!(ray > 5 && ray < 9)) out.push('rayBoxes: the cottage\'s front wall is ' + ray + ' away from inside');
    if (W.insideOf(TW.SPAWN.x, 4, 0) !== 'home' || W.insideOf(S.stall2.x, S.stall2.z, 0) !== 'center' || W.insideOf(S.desk.x, S.desk.z, 0) !== 'center' || W.insideOf(TW.SPAWN.x, TW.SPAWN.z, 0) !== '' || W.insideOf(S.vanBay.x, S.vanBay.z, 0) !== '') out.push('insideOf is wrong');
    // the ground under the country road and the whole lot is flat at 0 (and so is the floor there), the kennel door's box goes when it opens,
    // the barriers swing
    const L = TW.LOT, C0 = TW.COUNTRY;
    const flatAt = (x, z) => { if (Math.abs(groundAt(x, z)) > 1e-6 || Math.abs(W.floorY(x, z)) > 1e-6) out.push('the ground at ' + [x, z] + ' is not flat'); };
    for (let i = 1; i < C0.length; i++) { const a = C0[i - 1], b = C0[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); for (let k = 0; k <= n; k++) for (const o of [-12, 0, 12]) flatAt(a[0] + (b[0] - a[0]) * k / n + o, a[1] + (b[1] - a[1]) * k / n); }
    for (let x = L.x0; x <= L.x1; x += 10) for (let z = L.z0; z <= L.z1; z += 10) flatAt(x, z);
    const kd = W.townBoxes().filter((c) => c.door);
    if (kd.length !== 1) out.push('the kennel door has ' + kd.length + ' boxes');
    else { W.setKennelDoor(true); if (kd[0].max[1] > 0) out.push("the kennel door's box is still there when it is open"); W.setKennelDoor(false); }
    for (const g of ['town', 'lot']) { W.setGate(g, 1); W.setGate(g, 0); }
    // nothing solid stands in the pet room
    const P = TW.PET_ROOM;
    for (let x = P.x0 + 1; x <= P.x1 - 1; x += 2) for (let z = P.z0 + 1; z <= P.z1 - 1; z += 2) { const h = hit(x, 0, z, HW); if (h.length) out.push('the pet room at ' + [x, z] + ': ' + h.map(what).join(' ')); }
    return out;
}

async function start() {
    // the signs are drawn with the page's fonts: wait for them (not for ever)
    await Promise.race([Promise.all([document.fonts.load('400 40px "Russo One"'), document.fonts.load('600 32px Fredoka')]), new Promise((r) => setTimeout(r, 5000))]);
    const t0 = performance.now();
    W.buildTown();
    const built = performance.now() - t0;
    W.setBoards({ raised: [{ n: 'Juniper', v: 12 }, { n: 'Sam', v: 7 }], coins: [{ n: 'Juniper', v: 123456 }, { n: 'Sam', v: 7800 }], album: [{ n: 'Sam', v: 14 }], trail: [{ n: 'Sam', v: 41230 }, { n: 'Juniper', v: 58810 }] });
    W.setHunts({ hunts: { paws: { 0: 1, 3: 1 }, toys: {}, chicks: { 1: 1 } } });
    view(-150, 14, -20, -150, 5, -90);
    let last = performance.now(), fps = 60, n = 0;
    const tStart = last;
    const frame = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000), t = (now - tStart) / 1000;
        last = now; fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
        const nk = nightK(phase);
        CU.uNow.value = t; CU.uNight.value = nk; setDayPhase(phase, nk);
        if (flying) tour(dt); else if (keys.size || drag) freeCam(dt);
        const ins = roofs ?? W.insideOf(focus.x, focus.z, focus.y);
        W.setInside(ins);
        snapShadow(focus);
        updateSky(camera.position, t, dt);
        cullBatches(camera, renderer.shadowMap.enabled ? sun.shadow.camera : null);
        renderer.render(scene, camera);
        if (++n % 20 === 0) info.textContent = 'draws ' + renderer.info.render.calls + '   triangles ' + renderer.info.render.triangles + '   fps ' + Math.round(fps) + (ins ? '   inside: ' + ins : '');
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    window.__dw = {
        ready: true, built, errors, view, checks, scene, T, TW,
        // the time of day: 0 midnight .. 0.5 noon
        phase(p) { phase = p; },
        // the roof over an inside: 'home' | 'center' | '' (null: by where you look)
        roofs(v) { roofs = v; },
        fly(on) { flying = !!on; flyT = 0; },
        // what one frame costs: draw calls and triangles as the renderer counts them (the shadow pass included)
        stats() { const r = renderer.info; return { calls: r.render.calls, tris: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures, programs: r.programs.length, fps: Math.round(fps) }; },
        board: W.ARRIVALS_BOARD, solids: () => W.townBoxes().length,
        // the boom barriers (k 0 down .. 1 up) and the kennel hall's door
        gate: W.setGate, kennel: W.setKennelDoor,
        // every mesh in the scene: what it is, its triangles all told (and, a batch: those of the kits drawn in the last frame)
        parts() {
            const L = [];
            scene.traverse((o) => {
                if (!o.isMesh) return;
                const g = o.geometry, n = g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
                if (o.isBatchedMesh) {
                    const c = o.userData.cull;
                    L.push({ kind: 'batch of ' + c.tris.length + ' kits', tris: Math.round(c.tris.reduce((a, b) => a + b, 0)), shown: Math.round(o.userData.triShown || 0) });
                    // (its kits: where each one's middle is; the small things' kits are the ones drawn only close by)
                    c.tris.forEach((t, i) => L.push({ kind: '    kit round ' + c.spheres[i].center.toArray().map((v) => Math.round(v)) + (c.far[i] < 1e9 ? ' (small things)' : ''), tris: Math.round(t) }));
                }
                else if (o.isInstancedMesh) L.push({ kind: 'instanced x' + o.count + ' (' + n + ' each)', tris: n * o.count });
                else L.push({ kind: o.material.type + (o.material.map ? ' (text)' : ''), tris: n });
            });
            return L;
        },
    };
}
start().catch((e) => { errors.push('start: ' + (e && e.stack || e)); window.__dw = { ready: true, failed: true, errors }; });
