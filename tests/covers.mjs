// The two store covers (1920x1080, 800x800), rendered from the game itself at High: the Sunny Hills Rescue Center in the golden hour, its
// green roof and the car park lit by a low sun, the Rescue Van at its drop-off bay, and six other players (joined from here, each with a
// pet raised to the stage shown) in a happy line in front of the door: a Panda, a Red Fox, a Clover Bunny and a Beagle Pup, a Grown
// Unicorn ridden in a golden saddle and a Sky Dragon ridden through the air. The name and the ribbons over it in the game's lettering.
// The page is the dev build (window.__qa) with the QA server: you stand out of sight behind them and the camera orbits you.
// Run: node tests/covers.mjs   (TEST_PORT / VITE_PORT move it; 3258 and 5778, or the next free ones; ONLY=1920 or ONLY=800 for one; SCOUT=1 writes to
// the temp folder instead, and CAMS='[{"cam":[x,y,z]}]' takes a few more views there)
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
// (its own ports, so the other suites can run beside it: lib.mjs reads them when it loads)
const free = (p) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(free(p + 1))); s.listen(p, () => s.close(() => res(p))); });
process.env.TEST_PORT ||= String(await free(3258));
process.env.VITE_PORT ||= String(await free(5778));
const { Client } = await import('@colyseus/sdk');
const { startServer, startVite, stopAll, launch, open, qa, sleep, ROOT, TEST_PORT, VITE_PORT } = await import('./lib.mjs');

await startServer(TEST_PORT, { QA: '1' });
await startVite();
const browser = await launch();
const dir = process.env.SCOUT ? path.join(os.tmpdir(), 'paw-haven-covers') : path.join(ROOT, 'covers');
fs.mkdirSync(dir, { recursive: true });

// ----- the extras: other players joined from here, in front of the Center. sp: their pet's species, stage: how grown it is, ride: on it -----
// The camera stands at the west end of the car park, a little above the fence, looking east along the Center's front: the van at its
// bay close by, the door and the planted island behind them, the parked cars and the hills beyond. Everyone faces it, a little to one side.
const CAM = { x: -42, y: 11, z: -441 };
const toCam = (x, z, off) => Math.atan2(CAM.x - x, CAM.z - z) + (off || 0);
const EXTRAS = [
    { name: 'Ava', x: -16, z: -450, ry: toCam(-16, -450, 0.6), pose: 'cheer', skin: 10, sp: 'panda', stage: 2 },
    { name: 'Noah', x: -10, z: -447, ry: toCam(-10, -447, 0.6), pose: 'wave', skin: 1, sp: 'fox', stage: 2 },
    { name: 'Zoe', x: -5, z: -443, ry: toCam(-5, -443, -0.2), ride: true, skin: 4, sp: 'unicorn', stage: 3, saddle: 'gold', trail: 'petals' },
    { name: 'Max', x: -12, z: -440, ry: toCam(-12, -440, 0.6), pose: 'cheer', skin: 12, sp: 'bunny', stage: 0 },
    { name: 'Lily', x: -9, z: -437, ry: toCam(-9, -437, -0.6), pose: 'wave', skin: 7, sp: 'pup', stage: 1 },
    { name: 'Sam', x: 2, y: 15, z: -427, ry: toCam(2, -427, 0.5), ride: true, fly: true, skin: 2, sp: 'dragon', stage: 3, saddle: 'star', trail: 'stars' },
];
const extras = [];
for (const e of EXTRAS) {
    const c = new Client('ws://localhost:' + TEST_PORT);
    // (each in a different Bloxity skin, packed as the game replicates avatars)
    const room = await c.joinOrCreate('town', { name: e.name, uid: 'cover-' + e.name + Date.now(), av: JSON.stringify({ e: { skinId: String(e.skin) }, p: {} }) });
    room.onMessage('*', () => {}); // (the server's profile and board messages aren't needed here)
    room.send('qa', { at: 'center', all: 1, give: e.sp, x: e.x, y: e.y || 0, z: e.z, pet: { stage: e.stage, needs: 100 } });
    await sleep(350);
    if (e.saddle) room.send('equip', { kind: 'saddle', id: e.saddle });
    if (e.trail) room.send('equip', { kind: 'trail', id: e.trail });
    if (e.ride) { room.send('ride', { on: true }); await sleep(150); }
    extras.push({ room, e });
}
const keep = setInterval(() => { for (const { room, e } of extras) room.send('move', { x: e.x, y: e.y || 0, z: e.z, ry: e.ry, a: e.pose ? 3 : 0, pose: e.pose || '', ts: Date.now() }); }, 100);

// ----- the lettering (SVG: a thick dark outline under a gradient fill, a hard drop under that) -----
const N = '#1d2b3f', F = "'Lilita One', 'Fredoka', 'Arial Black', sans-serif";
let gid = 0;
const words = (spans, size, y, stroke, ls) => {
    const id = 'w' + (gid++);
    const grads = spans.map((s, i) => `<linearGradient id="${id}${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.c[0]}"/><stop offset="1" stop-color="${s.c[1]}"/></linearGradient>`).join('');
    const line = (fill, extra) => `<text x="50%" y="${y}" text-anchor="middle" font-family="${F}" font-size="${size}" letter-spacing="${ls}" ${extra}>${spans.map((s, i) => `<tspan fill="${fill || `url(#${id}${i})`}">${s.t}</tspan>`).join(' ')}</text>`;
    const out = `stroke="${N}" stroke-width="${stroke * 2}" stroke-linejoin="round"`;
    return `<defs>${grads}</defs>${line(N, out + ` transform="translate(0 ${Math.round(size * 0.075)})"`)}${line(N, out)}${line('', '')}`;
};
function lettering(w, h) {
    const sq = w < 1000, L = sq ? { badge: 34, bh: 54, t: 112, top: 14, st: 9 } : { badge: 46, bh: 72, t: 168, top: 20, st: 11 };
    const y1 = L.bh + 8 + L.t * 0.86, H = y1 + 46;
    const CREAM = ['#ffffff', '#ffe9b8'], SUN = ['#fff1a0', '#ff9d2a'], MINT = ['#d6ffe9', '#3fd0a0'];
    const title = sq ? words([{ t: 'PAW', c: SUN }], L.t * 1.06, y1, L.st, 4) + words([{ t: 'HAVEN', c: MINT }], L.t * 1.06, y1 + L.t * 0.98, L.st, 4)
        : words([{ t: 'PAW', c: SUN }, { t: 'HAVEN', c: MINT }], L.t, y1, L.st, 4);
    const tag = sq ? 30 : 54;
    const tagHtml = sq ? '🐾 ADOPT · RAISE · RIDE' : '🐶 ADOPT · <span style="color:#7dffc0">RAISE</span> · <span style="color:#ffb86a">RIDE</span> · <span style="color:#ff9ac0">COLLECT</span> 🐴';
    return `<div id="cover" style="position:fixed;inset:0;z-index:99;pointer-events:none;overflow:hidden">`
        + `<svg style="position:absolute;left:0;top:${L.top + L.bh * 0.55}px;overflow:visible;filter:drop-shadow(0 10px 18px rgba(30,10,0,.5))" width="${w}" height="${H + (sq ? L.t : 0)}" viewBox="0 0 ${w} ${H + (sq ? L.t : 0)}">${title}</svg>`
        + `<div style="position:absolute;left:50%;top:${L.top}px;transform:translateX(-50%) rotate(-2deg);height:${L.bh}px;box-sizing:border-box;padding:${L.badge * 0.12}px ${L.bh * 0.42}px 0;border-radius:${L.bh * 0.3}px;border:${sq ? 5 : 6}px solid ${N};background:linear-gradient(90deg,#ff7a5a,#ffc93a);box-shadow:0 ${sq ? 6 : 8}px 0 ${N},0 12px 22px rgba(40,10,0,.4);display:flex;align-items:center;gap:${L.bh * 0.2}px;font-family:${F};font-size:${L.badge}px;line-height:1;color:#fff;white-space:nowrap;text-shadow:0 3px 0 rgba(90,20,0,.55)">🐾 RAISE <span style="color:#fff6a0">&amp;</span> RIDE!</div>`
        + `<div style="position:absolute;left:50%;bottom:${sq ? 20 : 32}px;transform:translateX(-50%);white-space:nowrap;font-family:${F};font-size:${tag}px;line-height:1;padding:${tag * 0.26}px ${tag * 0.55}px ${tag * 0.12}px;border-radius:${tag * 0.32}px;background:linear-gradient(rgba(30,52,64,.95),rgba(16,30,42,.95));border:${sq ? 5 : 6}px solid #ffd23a;box-shadow:0 8px 0 ${N},0 14px 26px rgba(30,10,0,.5);color:#fff;letter-spacing:.02em">${tagHtml}</div></div>`;
}

// me: where you stand (the camera orbits you); cam: where the camera is, from which the game's own yaw, pitch and distance are worked out
const SHOTS = [
    { w: 1920, h: 1080, name: 'cover-1920x1080.png', me: [3, -444], cam: [CAM.x, CAM.y, CAM.z], fov: 50, time: 0.745 },
    { w: 800, h: 800, name: 'cover-800x800.png', me: [8, -443], cam: [CAM.x + 3, CAM.y, CAM.z], fov: 56, time: 0.745 },
];
// the game's yaw, pitch and distance for a camera at c looking at the pivot over a player standing at (mx, mz)
const aim = (c, mx, mz) => { const dx = mx - c[0], dz = mz - c[2], H = Math.hypot(dx, dz), V = c[1] - 4.8; return [Math.atan2(-dx, -dz), Math.atan2(V, H), Math.hypot(H, V)]; };
try {
    for (const s of SHOTS.filter((x) => !process.env.ONLY || String(x.w) === process.env.ONLY)) {
        s.look = aim(s.cam, s.me[0], s.me[1]); s.face = toCam(s.me[0], s.me[1], 1.2);
        const page = await open(browser, 'http://localhost:' + VITE_PORT + '/', { w: s.w, h: s.h, dpr: 1, q: 'high', uid: 'cover' + s.w + Date.now() });
        await qa(page, () => { const q = window.__qa; q.noWatch(true); q.noDaily(); q.close(); window.__noFloat = true; q.give({ all: 1, lvl: 12, coins: 5000, give: 'fox', pet: { stage: 2, needs: 100 } }); });
        await sleep(1500);
        await qa(page, (s) => {
            const q = window.__qa; q.close(); q.ui.closeCard();
            q.time(s.time); q.noGuide(true);
            q.at('center');
            q.teleport(s.me[0], 0, s.me[1], s.face);
            for (const sel of ['#hud', '#touch', '#toasts', '#bigText', '#popup', '#fps', '#tips', '#promptBtn', '#flyLayer', '#fade', '#card', '#modal']) { const e = document.querySelector(sel); if (e) e.style.display = 'none'; }
        }, s);
        await sleep(3500);
        await qa(page, (s) => {
            const q = window.__qa;
            q.camFree(true); q.look(s.look[0], s.look[1], s.look[2]);
            // (a narrower lens than the game's own, held there: the game eases its field of view back every frame otherwise)
            Object.defineProperty(q.camera, 'fov', { get: () => s.fov, set: () => {}, configurable: true }); q.camera.updateProjectionMatrix();
            // (you stand out of sight behind them: the camera orbits you)
            const gone = (o) => { if (o) Object.defineProperty(o, 'visible', { get: () => false, set: () => {}, configurable: true }); };
            const me = q.me(); if (me) { gone(me.root); if (me.label) me.label.visible = false; }
            for (const e of q.pets().values()) gone(e.pet.root);
            for (const r of q.remotes().values()) if (r.char && r.char.label) r.char.label.visible = false;
            try { q.guide().setRings(null); } catch (e) { /* no guide to hide */ }
            // the pets' name tags (the game shows them again every frame, so they're pinned off)
            const pin = (o) => { if (o) Object.defineProperty(o, 'visible', { get: () => false, set: () => {}, configurable: true }); };
            const quiet = (pet) => { if (!pet) return; let t = pet.tag; pin(t); Object.defineProperty(pet, 'tag', { get: () => t, set: (v) => { t = v; pin(v); }, configurable: true }); };
            for (const r of q.remotes().values()) quiet(r.pet);
            for (const e of q.pets().values()) quiet(e.pet);
        }, s);
        await sleep(1500);
        for (let k = 0; k < 4 && !(await qa(page, () => window.__qa.cam().every(Number.isFinite))); k++) { await qa(page, (s) => { const q = window.__qa; q.teleport(s.me[0], 0, s.me[1], s.face); q.look(s.look[0], s.look[1], s.look[2]); }, s); await sleep(1500); }
        if (process.env.SCOUT) {
            console.log(JSON.stringify(await qa(page, () => [...window.__qa.remotes().values()].map((r) => ({ n: r.char.name || r.id, x: +r.char.root.position.x.toFixed(1), y: +r.char.root.position.y.toFixed(1), z: +r.char.root.position.z.toFixed(1), pet: r.pet && { x: +r.pet.root.position.x.toFixed(1), y: +r.pet.root.position.y.toFixed(1), z: +r.pet.root.position.z.toFixed(1), sc: +r.pet.root.scale.x.toFixed(2) } })))));
            const CAMS = JSON.parse(process.env.CAMS || '[]');
            if (process.env.TIME) await qa(page, (t) => window.__qa.time(+t), process.env.TIME);
            for (let i = 0; i < CAMS.length; i++) { CAMS[i].look = aim(CAMS[i].cam, (CAMS[i].me || s.me)[0], (CAMS[i].me || s.me)[1]); await qa(page, (c) => { const q = window.__qa; if (c.me) q.teleport(c.me[0], 0, c.me[1], 0); q.look(c.look[0], c.look[1], c.look[2]); }, CAMS[i]); await sleep(1800); console.log('cam', i, JSON.stringify(await qa(page, () => [window.__qa.cam(), window.__qa.state().x, window.__qa.state().y, window.__qa.state().z, window.__qa.P.vx, window.__qa.P.vy, window.__qa.P.vz]))); await page.screenshot({ path: path.join(dir, 'scout' + i + '.png') }); }
        }
        // hold this frame (the game's next one is kept back until after the screenshot)
        await page.evaluate(() => { window.__raf = window.requestAnimationFrame; window.__held = []; window.requestAnimationFrame = (cb) => { window.__held.push(cb); return 0; }; });
        await sleep(150);
        await page.evaluate(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Lilita+One&display=swap'; document.head.appendChild(l); });
        await page.evaluate((html) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d.firstChild); }, lettering(s.w, s.h));
        await page.evaluate(() => document.fonts.load("100px 'Lilita One'").then(() => document.fonts.ready));
        await sleep(500);
        await page.screenshot({ path: path.join(dir, s.name), type: 'png' });
        console.log('wrote', path.join(dir, s.name), page.errors);
        await page.evaluate(() => { if (window.__raf) window.requestAnimationFrame = window.__raf; for (const cb of window.__held || []) requestAnimationFrame(cb); });
        await page.close();
    }
} catch (e) { console.error(e); } finally { clearInterval(keep); for (const { room } of extras) room.leave(); await browser.close(); stopAll(); }
process.exit(0);
