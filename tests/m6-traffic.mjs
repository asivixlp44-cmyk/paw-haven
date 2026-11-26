// Milestone 6: the road and the camera. The townsfolk's cars give way to the Rescue Van (a drive out and the drive home with cars put in its
// way, a screenshot every second, and a check on every frame that no car overlaps a van or another car), and the camera is smooth when you
// walk in and out of your cottage and the Rescue Center (it eases up to look down into the room: no snapping, no walls in the way).
//   node tests/m6-traffic.mjs        OUT_DIR: where the screenshots go (m6-out-NN.jpg, m6-back-NN.jpg, m6-cam-*.png)
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, state, waitFor, TEST_PORT, OUT } from './lib.mjs';
import { ROUTES, VAN_BAY } from '../shared/town.js';
import * as TW from '../shared/town.js';
import { DIMS, VAN_DIM } from '../client/src/traffic.js';
import path from 'node:path';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
// in the page, every frame: do any two cars, or a car and your van, overlap? (the same rectangles tests/traffic-audit.mjs uses)
const monitor = (page) => page.evaluate(async () => {
    const T = await import('/src/traffic.js');
    const ov = window.__ov = { frames: 0, cc: 0, cv: 0, first: '', minV: 99, maxPull: 0 };
    const rc = (c) => { const D = T.DIMS[c.kind], sn = Math.sin(c.ry), cs = Math.cos(c.ry); return [c.x + sn * D.oz, c.z + cs * D.oz, sn, cs, D.hl, D.hw]; };
    const f = () => {
        const q = window.__qa.cars(), R = q.cars.map(rc);
        ov.frames++;
        for (let i = 0; i < R.length; i++) {
            for (let j = i + 1; j < R.length; j++) if (T.obb(...R[i], ...R[j])) { ov.cc++; if (!ov.first) ov.first = 'cars ' + i + ' ' + j; }
            if (q.van) { const sn = Math.sin(q.van.ry), cs = Math.cos(q.van.ry); if (T.obb(...R[i], q.van.x, q.van.z, sn, cs, T.VAN_DIM.hl, T.VAN_DIM.hw)) { ov.cv++; if (!ov.first) ov.first = 'car ' + i + ' van'; } }
        }
        requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
});
const shotJpg = async (page, name) => { const f = path.join(OUT, name + '.jpg'); await page.screenshot({ path: f, type: 'jpeg', quality: 70 }); return f; };
// the drive, a picture every second until the van has pulled up
async function film(page, dir, prefix) {
    const total = ROUTES[dir].total;
    let n = 0, t0 = Date.now();
    while (Date.now() - t0 < (total + 6) * 1000) {
        const s = await state(page);
        if (!s.trip && n > 2) break;
        await shotJpg(page, prefix + String(n).padStart(2, '0'));
        n++;
        const wait = 1000 - ((Date.now() - t0) % 1000);
        await sleep(Math.max(50, wait - 200));
    }
    return n;
}
// walk the camera through a route and watch it: how far it moves each frame, how fast, how fast the pitch changes
async function record(page, goals, tail) {
    return page.evaluate(async (goals, tail) => {
        const q = window.__qa, out = [];
        let done = false, tEnd = 0;
        (async () => { for (const g of goals) await q.walk(g[0], g[1], g[2] || 2, g[3] || 20); done = true; })();
        const t0 = performance.now();
        await new Promise((res) => { const f = (n) => { out.push([n - t0, ...q.cam(), q.P.b.x, q.P.b.z, q.P.inside]); if (done && !tEnd) tEnd = n; if (tEnd && n - tEnd > tail) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
        return out;
    }, goals, tail);
}
function stats(S0) {
    // (looked at every 50 ms or so: a frame that took 7 ms next to one that took 50 would make any speed look wild)
    const S = [S0[0]];
    for (const f of S0) if (f[0] - S[S.length - 1][0] >= 50) S.push(f);
    let maxSpeed = 0, maxStep = 0, maxPitchRate = 0, maxDistRate = 0, maxJerk = 0, pv = null;
    for (let i = 1; i < S.length; i++) {
        const dt = Math.max(1, S[i][0] - S[i - 1][0]) / 1000, d = Math.hypot(S[i][1] - S[i - 1][1], S[i][2] - S[i - 1][2], S[i][3] - S[i - 1][3]);
        maxSpeed = Math.max(maxSpeed, d / dt); maxStep = Math.max(maxStep, d);
        maxPitchRate = Math.max(maxPitchRate, Math.abs(S[i][5] - S[i - 1][5]) / dt); maxDistRate = Math.max(maxDistRate, Math.abs(S[i][4] - S[i - 1][4]) / dt);
        const v = [(S[i][1] - S[i - 1][1]) / dt, (S[i][2] - S[i - 1][2]) / dt, (S[i][3] - S[i - 1][3]) / dt];
        if (pv) maxJerk = Math.max(maxJerk, Math.hypot(v[0] - pv[0], v[1] - pv[1], v[2] - pv[2]) / dt);
        pv = v;
    }
    return { frames: S.length, maxSpeed: +maxSpeed.toFixed(1), maxStep: +maxStep.toFixed(2), maxPitchRate: +maxPitchRate.toFixed(2), maxDistRate: +maxDistRate.toFixed(1), maxAccel: +maxJerk.toFixed(0) };
}
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm6' + Date.now() });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); });
    await sleep(1200);
    await monitor(page);
    // ----- the drive out: a hatchback ahead of the van in its lane, the estate about to cross it at the first junction -----
    await qa(page, () => { const q = window.__qa; q.teleport(-150, 0, -60, 0); q.look(0, 0.3, 20); });
    await sleep(800);
    await qa(page, () => { const q = window.__qa; q.carAt(0, -45, -70.5); q.carAt(1, 55, -70.5); q.carAt(2, -70.5, -35); });
    await qa(page, () => window.__qa.getIn());
    check(await waitFor(page, () => window.__qa.state().trip, 4), 'into the van: the drive out begins');
    let n = await film(page, 'out', 'm6-out-');
    let ov = await qa(page, () => window.__ov);
    check(n >= 25, 'filmed the drive out: ' + n + ' pictures');
    check(ov.cv === 0 && ov.cc === 0, 'no car overlapped your van or another car over ' + ov.frames + ' frames' + (ov.first ? ' (' + ov.first + ')' : ''));
    check(await waitFor(page, () => !window.__qa.state().trip, 8), 'the van pulls up at the Rescue Center');
    // ----- the drive home -----
    await sleep(800);
    await qa(page, () => { const q = window.__qa; q.teleport(-16, 0, -458, -Math.PI / 2); q.look(0, 0.3, 20); });
    await sleep(800);
    await qa(page, () => { const q = window.__qa; q.carAt(0, -90, -79.5); q.carAt(1, 60, -70.5); q.carAt(2, -75, -140); q.carAt(4, 71, -100); });
    await qa(page, () => window.__qa.getIn());
    check(await waitFor(page, () => window.__qa.state().trip, 4), 'into the van at the center: the drive home begins');
    n = await film(page, 'back', 'm6-back-');
    ov = await qa(page, () => window.__ov);
    check(n >= 30, 'filmed the drive home: ' + n + ' pictures');
    check(ov.cv === 0 && ov.cc === 0, 'no overlaps on the way home either, ' + ov.frames + ' frames in all' + (ov.first ? ' (' + ov.first + ')' : ''));
    // ----- the camera, walking into your cottage and out again -----
    await waitFor(page, () => !window.__qa.state().trip, 10);
    await sleep(1500);
    await qa(page, () => { const q = window.__qa; q.teleport(-150, 0, -30, Math.PI); q.look(0, 0.28, 20); });
    await sleep(1200);
    await shot(page, 'm6-cam-home-0');
    let S = await record(page, [[-150, 4, 2, 15], [-130, 14, 2, 15], [-150, -30, 2, 15]], 1500);
    let st = stats(S);
    console.log('  cottage:', JSON.stringify(st));
    check(st.maxSpeed < 75, 'the camera glides through the door and back (fastest ' + st.maxSpeed + ' studs/s)');
    check(st.maxPitchRate < 1.3 && st.maxDistRate < 50, 'its pitch and its distance ease, no snapping (pitch ' + st.maxPitchRate + ' rad/s, distance ' + st.maxDistRate + ' studs/s)');
    check(st.maxAccel < 900, 'no sudden jerks (biggest change of speed ' + st.maxAccel + ' studs/s2)');
    // (the roof and the full walls stay on: the camera is in the room with you, and never outside it while you are well inside)
    const out1 = S.filter((f) => f[9] === 'home' && f[8] > TW.HOME.z0 + 12).filter((f) => f[3] < TW.HOME.z0 + 0.5 || f[2] > TW.HOME.h || f[1] < TW.HOME.x0 || f[1] > TW.HOME.x1 || f[3] > TW.HOME.z1);
    check(out1.length === 0, 'in the cottage the camera is never outside its walls while you are well inside (' + out1.length + ' frames outside)');
    // inside, held still: a natural pitch (10 to 20 degrees) and a short arm (8 to 11 studs), under the ceiling and above your head
    await qa(page, () => window.__qa.walk(-140, 12, 1.5, 12));
    await sleep(2500); await shot(page, 'm6-cam-home-in');
    const inside = await qa(page, () => ({ s: window.__qa.state(), c: window.__qa.cam() }));
    check(inside.s.inside === 'home' && inside.c[4] > 0.12 && inside.c[4] < 0.42 && inside.c[3] > 7.5 && inside.c[3] < 11.5, 'inside the cottage: looking down at ' + (inside.c[4] * 57.3).toFixed(0) + ' degrees from ' + inside.c[3].toFixed(1) + ' studs');
    check(inside.c[1] < TW.HOME.h - 1 && inside.c[1] > inside.s.y + 4, 'the camera is under the ceiling and above your head (y ' + inside.c[1].toFixed(1) + ')');
    // against a wall: the arm pulls in (a wall between you and the camera) and the camera stays in the room
    await qa(page, () => window.__qa.walk(-124, 28, 1.5, 12));
    await sleep(2400); await shot(page, 'm6-cam-home-corner');
    const corner = await qa(page, () => ({ s: window.__qa.state(), c: window.__qa.cam() }));
    check(corner.c[3] < 9 && corner.c[0] > TW.HOME.x0 && corner.c[0] < TW.HOME.x1 && corner.c[2] < TW.HOME.z1 && corner.c[2] > TW.HOME.z0, 'in the corner of the room the arm pulls in to ' + corner.c[3].toFixed(1) + ' studs and the camera stays in the room (' + corner.c[0].toFixed(1) + ', ' + corner.c[2].toFixed(1) + ')');
    await qa(page, () => window.__qa.walk(-150, -30, 2, 15));
    await sleep(2500);
    const outside = await qa(page, () => ({ s: window.__qa.state(), c: window.__qa.cam() }));
    check(outside.s.inside === '' && outside.c[4] < 0.4 && outside.c[1] > outside.s.y + 4, 'back outside: the camera is back to ' + (outside.c[4] * 57.3).toFixed(0) + ' degrees');
    // ----- the Rescue Center: reception, through the doorway to the waiting room, back, out -----
    await qa(page, () => { const q = window.__qa; q.at('center'); q.look(0, 0.28, 20); });
    await sleep(1800);
    await shot(page, 'm6-cam-center-0');
    S = await record(page, [[0, -480, 2, 20], [-38, -488, 2, 15], [38, -488, 2, 15], [0, -474, 2, 15], [-22, -451, 2, 15]], 1500);
    st = stats(S);
    console.log('  center:', JSON.stringify(st));
    check(st.maxSpeed < 75, 'the camera glides through the Center (fastest ' + st.maxSpeed + ' studs/s)');
    check(st.maxPitchRate < 1.3 && st.maxDistRate < 50, 'pitch and distance ease (pitch ' + st.maxPitchRate + ' rad/s, distance ' + st.maxDistRate + ' studs/s)');
    check(st.maxAccel < 900, 'no sudden jerks (' + st.maxAccel + ' studs/s2)');
    const C = TW.CENTER, out2 = S.filter((f) => f[9] === 'center' && f[8] < C.z1 - 12).filter((f) => f[3] > C.z1 + 0.5 || f[2] > C.h || f[1] < C.x0 || f[1] > C.x1 || f[3] < C.z0);
    check(out2.length === 0, 'in the Center the camera is never outside its walls while you are well inside (' + out2.length + ' frames outside)');
    await qa(page, () => window.__qa.walk(-40, -488, 1.5, 15));
    await sleep(2200); await shot(page, 'm6-cam-center-wing');
    const wing = await qa(page, () => ({ s: window.__qa.state(), c: window.__qa.cam() }));
    check(wing.s.inside === 'center' && wing.c[3] > 4 && wing.c[3] < 11.5 && wing.c[4] > 0.12 && wing.c[4] < 0.6, 'in the waiting room: ' + wing.c[3].toFixed(1) + ' studs away, looking down at ' + (wing.c[4] * 57.3).toFixed(0) + ' degrees');
    console.log('errors', JSON.stringify(page.errors));
    check(!page.errors.length, 'no console errors');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
