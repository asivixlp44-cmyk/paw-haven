// The camera indoors, looked at: the third-person camera in every room of the cottage and of the Rescue Center (screenshots), walking through
// every doorway (a picture at each step, the camera's own numbers: how far behind, how high, which way it looks), and the numbers checked:
// the camera is never outside the room while you are well inside, never above the ceiling, never below your head, and it never jumps.
//   node tests/look-indoors.mjs [phone]        OUT_DIR: where the pictures go ("phone": 390x844 with touch, the way the vertical feed shows it)
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, TEST_PORT, OUT } from './lib.mjs';
import { HOME, CENTER } from '../shared/town.js';

const phone = process.argv[2] === 'phone';
let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
// name: [x, z, camera yaw (0 looks north, PI south, PI/2 west, -PI/2 east), which building]
const ROOMS = {
    // your cottage: the door is in its north wall, you come in walking south
    'home-door': [-150, -9, Math.PI, 'home'], 'home-wash': [-170, 2, Math.PI, 'home'], 'home-living': [-166, 10, Math.PI / 2, 'home'], 'home-kitchen': [-160, 24, Math.PI, 'home'],
    'home-petroom': [-135, 12, -Math.PI / 2, 'home'], 'home-petroom-back': [-135, 20, 0, 'home'], 'home-corner': [-124, 29, 0, 'home'], 'home-middle': [-150, 12, 0, 'home'],
    // the Rescue Center: you come in walking north
    'center-door': [0, -472, 0, 'center'], 'center-reception': [0, -482, 0, 'center'], 'center-desk': [0, -492, 0, 'center'], 'center-waiting': [-32, -488, Math.PI / 2, 'center'],
    'center-waiting-toys': [-44, -476, Math.PI, 'center'], 'center-office': [32, -488, -Math.PI / 2, 'center'], 'center-office-desk': [34, -496, 0, 'center'],
    'center-hall': [0, -522, 0, 'center'], 'center-kennels': [-31, -529, 0, 'center'], 'center-hall-south': [0, -540, Math.PI, 'center'], 'center-hall-east': [38, -520, -Math.PI / 2, 'center'],
};
// walks through the doorways: [name, [[x, z], ...] to walk, camera yaw to start with, building]
const WALKS = {
    'walk-home-in': [[[-150, -30], [-150, -14], [-150, 6], [-150, 18]], Math.PI, 'home'],
    'walk-home-out': [[[-150, 14], [-150, -8], [-150, -24], [-150, -40]], 0, 'home'],
    'walk-center-in': [[[0, -450], [0, -466], [0, -480], [0, -490]], 0, 'center'],
    'walk-center-out': [[[0, -486], [0, -468], [0, -454], [0, -440]], Math.PI, 'center'],
    'walk-center-wing': [[[-4, -488], [-16, -488], [-30, -488], [-44, -480], [-30, -488], [-4, -488]], Math.PI / 2, 'center'],
    'walk-center-office': [[[4, -488], [16, -488], [30, -488], [44, -480]], -Math.PI / 2, 'center'],
    'walk-center-hall': [[[17, -490], [17, -501], [0, -504], [0, -516], [0, -530]], 0, 'center'],
};
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', phone ? { w: 390, h: 844, touch: true, dpr: 2, q: 'low', uid: 'li' + Date.now() } : { w: 1280, h: 720, q: 'medium', uid: 'li' + Date.now() });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.noGuide(); });
    const bounds = (which) => (which === 'home' ? { x0: HOME.x0, x1: HOME.x1, z0: HOME.z0, z1: HOME.z1, h: HOME.h } : { x0: CENTER.x0, x1: CENTER.x1, z0: CENTER.z0, z1: CENTER.z1, h: CENTER.h });
    const tag = phone ? 'phone-' : '';
    for (const [name, [x, z, yaw, which]] of Object.entries(ROOMS)) {
        await qa(page, (x, z, yaw) => { const q = window.__qa; q.teleport(x, 0, z, yaw + Math.PI); q.look(yaw, 0.28, 20); }, x, z, yaw);
        await sleep(2300);
        const c = await qa(page, () => ({ cam: window.__qa.cam(), s: window.__qa.state() }));
        const B = bounds(which), [cx, cy, cz, D, pitch] = c.cam;
        await shot(page, 'indoors-' + tag + name);
        check(c.s.inside === which && cx > B.x0 && cx < B.x1 && cz > B.z0 && cz < B.z1 && cy < B.h - 1 && cy > c.s.y + 4.5, name + ': the camera is in the room (' + [cx, cy, cz].map((v) => v.toFixed(1)).join(', ') + '), ' + D.toFixed(1) + ' studs behind, looking down ' + (pitch * 57.3).toFixed(0) + ' degrees');
    }
    for (const [name, [path, yaw, which]] of Object.entries(WALKS)) {
        await qa(page, (p, yaw) => { const q = window.__qa; q.teleport(p[0], 0, p[1], yaw + Math.PI); q.look(yaw, 0.28, 20); }, path[0], yaw);
        await sleep(1800);
        const rec = await page.evaluate(async (path) => {
            const q = window.__qa, out = [];
            let done = false;
            (async () => { for (const g of path) await q.walk(g[0], g[1], 1.6, 25); done = true; })();
            const t0 = performance.now();
            await new Promise((res) => { let end = 0; const f = (n) => { const s = q.state(), c = q.cam(); out.push({ t: n - t0, c, x: s.x, y: s.y, z: s.z, ins: s.inside }); if (done && !end) end = n; if (end && n - end > 700) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
            return out;
        }, path);
        // a picture at every tenth of the walk
        let maxStep = 0, below = 0;
        for (let i = 1; i < rec.length; i++) {
            const a = rec[i - 1], r = rec[i];
            if (r.t - a.t > 90) continue; // (a long frame: the player's own step is in it)
            maxStep = Math.max(maxStep, Math.hypot(r.c[0] - a.c[0], r.c[1] - a.c[1], r.c[2] - a.c[2]));
            if (r.c[1] < r.y + 4) below++;
        }
        const B = bounds(which);
        const outside = rec.filter((r) => r.ins === which && (which === 'home' ? r.z > HOME.z0 + 7 : r.z < CENTER.z1 - 7)).filter((r) => r.c[0] < B.x0 || r.c[0] > B.x1 || r.c[2] < B.z0 || r.c[2] > B.z1 || r.c[1] > B.h);
        check(maxStep < 1.6 && outside.length === 0 && below === 0, name + ': ' + rec.length + ' frames, the camera moved at most ' + maxStep.toFixed(2) + ' studs a frame, ' + outside.length + ' frames outside the room while you were well inside, ' + below + ' below your head');
        // the same walk again, a picture at each of six steps
        await qa(page, (p, yaw) => { const q = window.__qa; q.teleport(p[0], 0, p[1], yaw + Math.PI); q.look(yaw, 0.28, 20); }, path[0], yaw);
        await sleep(1500);
        let k = 0;
        for (const g of path) { await qa(page, (g) => window.__qa.walk(g[0], g[1], 1.6, 25), g); await sleep(250); await shot(page, 'indoors-' + tag + name + '-' + (++k)); }
    }
    console.log('errors', JSON.stringify(page.errors));
    check(!page.errors.length, 'no console errors');
    console.log('pictures in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
