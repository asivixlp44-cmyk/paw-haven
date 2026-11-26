// Frame rates, measured: a desktop on High and Medium, and a weak laptop simulated (the CPU throttled 4x, 1366x768, Low), each in
// the busiest places with a pet: the front garden with a pet at your side, the Riding Club's paddock, riding through Paw Plaza,
// Market Lane at night (every window and lamp glowing), three pets at home. Frame times (p50 / p95 / the worst), draw calls,
// triangles, slow frames, and where a frame's time goes. node tests/perf.mjs [name of a run]
import { startServer, startVite, stopAll, launch, open, sleep, qa, measure, TEST_PORT } from './lib.mjs';

await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
const RUNS = [
    { name: 'desktop High', w: 1600, h: 900, q: 'high' },
    { name: 'desktop Medium', w: 1366, h: 768, q: 'medium' },
    { name: 'weak laptop (CPU x4, Low)', w: 1366, h: 768, q: 'low', cpu: 4 },
    { name: 'phone portrait (CPU x4, Low)', w: 390, h: 844, q: 'low', cpu: 4, touch: true, dpr: 2 },
].filter((r) => !process.argv[2] || r.name.toLowerCase().includes(process.argv[2].toLowerCase()));
// where: [x, z, yaw], what's held (a key), the time of day, riding
const PATHS = [
    { name: 'front garden, pet', at: [-150, -36], yaw: 0, ph: 0.5 },
    { name: 'walking the lane', at: [-150, -50], yaw: 0, key: 'KeyW', ph: 0.5 },
    { name: 'the Riding Club', at: [-150, -150], yaw: 0, ph: 0.5 },
    { name: 'riding Paw Plaza', at: [-40, -75], yaw: -Math.PI / 2, key: 'KeyW', ph: 0.5, ride: true },
    { name: 'Market Lane, night', at: [100, -15], yaw: -Math.PI / 2, key: 'KeyW', ph: 0.02, ride: true },
    { name: 'three pets at home', at: [-150, 6], yaw: -Math.PI / 2, ph: 0.5 },
];
try {
    for (const R of RUNS) {
        const page = await open(b, 'http://localhost:5775/', { w: R.w, h: R.h, q: R.q, cpu: R.cpu, touch: R.touch, dpr: R.dpr, uid: 'perf' + Date.now() });
        await qa(page, () => { const q = window.__qa; q.noWatch(); q.noDaily(); q.give({ give: 'pony', name: 'Pip', ti: 99, pet: { stage: 3 } }); });
        await sleep(900);
        await qa(page, () => { const q = window.__qa; q.close(); q.give({ give: 'kitten', name: 'Mochi' }); });
        await sleep(400);
        await qa(page, () => { const q = window.__qa; q.give({ give: 'panda', name: 'Dumpling' }); });
        await sleep(900);
        await qa(page, () => { const q = window.__qa, P = q.S.pets; q.close(); q.send('petBed', { id: P[1].id, x: -141, z: 4, r: 0 }); });
        await sleep(2500);
        console.log(R.name + ' (loaded in ' + page.loadSecs.toFixed(1) + ' s, ' + (await qa(page, () => window.__qa.state().programs)) + ' shaders)');
        for (const p of PATHS) {
            await qa(page, (p) => { const q = window.__qa; q.close(); q.time(p.ph); q.teleport(p.at[0], 0, p.at[1], p.yaw + Math.PI); q.look(p.yaw, 0.28); if (!!p.ride !== q.S.riding) q.ride(); }, p);
            await sleep(1100);
            await qa(page, (p) => { const q = window.__qa; q.close(); if (p.key) q.key(p.key, true); q.spikes(); q.sections(); }, p);
            await sleep(400);
            const m = await measure(page, 4);
            const d = await qa(page, (p) => { const q = window.__qa; if (p.key) q.key(p.key, false); return { sp: q.spikes().length, sec: q.sections(), diag: q.diag() }; }, p);
            console.log(`  ${p.name.padEnd(20)} ${String(m.fps).padStart(3)} FPS  p50 ${m.p50} ms  p95 ${m.p95} ms  worst ${m.max} ms  >50ms: ${m.over50}  work ${m.avgMs} ms  calls ${d.diag.calls}  tris ${(d.diag.tris / 1000).toFixed(0)}k  spikes ${d.sp}  ` + Object.entries(d.sec).map(([k, v]) => k + ' ' + v).join(' '));
        }
        console.log('  errors', JSON.stringify(page.errors));
        await page.close();
    }
} finally { await b.close(); stopAll(); }
process.exit(0);
