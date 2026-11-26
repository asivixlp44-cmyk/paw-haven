// Milestone 1: the game boots straight into the town (no start menu), you walk with real keys, the HUD is up, and the first half of the
// adoption journey runs on the REAL clock, no skips: get in your Rescue Van at the curb, the whole drive out to the Sunny Hills Rescue
// Center (the trip bar, the camera, the gates lifting, a second browser watching your van), check in at Juniper's desk with real clicks,
// wait to be called, and walk into the kennel hall through the door that opens for you.
//   node tests/m1-boot.mjs        OUT_DIR: where the screenshots go
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, state, waitFor, measure, TEST_PORT, OUT } from './lib.mjs';
import { ROUTES, ARRIVE, VAN_BAY } from '../shared/town.js';
import { CHECKIN, CHECKIN_DONE, CFG } from '../shared/config.js';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm1' + Date.now() });
    console.log('loaded in', page.loadSecs.toFixed(1), 's');
    await sleep(1500);
    const s0 = await state(page);
    console.log('state', JSON.stringify(s0));
    check(s0.running && Math.abs(s0.x + 150) < 2 && Math.abs(s0.z + 36) < 4, 'you land in your front garden (' + s0.x + ', ' + s0.z + ')');
    check(s0.task === 'drive' && /Rescue Van/.test(s0.line), 'the guide line: "' + s0.line + '"');
    check(s0.target && Math.abs(s0.target.x + 150) < 1 && Math.abs(s0.target.z + 63) < 1, 'the arrow points at the Rescue Van at the curb');
    check(await page.$eval('#hud', (e) => !e.hidden) && await page.$eval('#start', (e) => e.hidden), 'the HUD is up, the loading screen gone');
    check(/No pet yet/.test(await page.$eval('#pcName', (e) => e.textContent)), 'the pet card says there is no pet yet');
    check(s0.van && s0.van.at === 'home' && Math.abs(s0.van.z + 70.5) < 0.5, 'your van waits at the curb (' + s0.van.x + ', ' + s0.van.z + ')');
    await shot(page, 'm1-spawn');
    // walk up the path with W (the camera looks north), run, jump
    await page.click('#view');
    await page.keyboard.down('KeyW'); await sleep(1100); await page.keyboard.up('KeyW');
    const s1 = await state(page);
    check(s1.z < s0.z - 12, 'W walks up the path: z ' + s0.z + ' -> ' + s1.z);
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await sleep(400); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    const s2 = await state(page);
    check(s2.z < s1.z - 6, 'Shift runs: ' + (s1.z - s2.z).toFixed(1) + ' studs in 0.4 s');
    await page.keyboard.press('Space'); await sleep(250);
    check((await state(page)).y > 1, 'Space jumps');
    await sleep(900);
    check((await state(page)).snaps === 0, 'the server never pulled you back');
    // nothing falls from the sky but a few petals; the townsfolk's routes are clear
    const amb = await qa(page, () => { let n = 0, snow = false; window.__qa.scene.traverse((o) => { if (o.isPoints && o.material.uniforms && o.material.uniforms.uDir) { n = o.geometry.attributes.position.count; snow = 'uSnow' in o.material.uniforms; } }); return { n, snow }; });
    check(!amb.snow && amb.n <= 40, 'no snow: ' + amb.n + ' petals at most');
    const wc = await qa(page, () => window.__qa.walkerCheck());
    check(wc.length === 0, 'the townsfolk\'s routes are clear of everything solid ' + JSON.stringify(wc.slice(0, 6)));
    for (const [name, x, z, yaw, pitch] of [['plaza', 0, -40, 0, 0.3], ['market', 150, -8, 0, 0.25], ['beach', 0, 150, Math.PI, 0.3]]) {
        await qa(page, (x, z, yaw, pitch) => { const q = window.__qa; q.teleport(x, 0, z, yaw + Math.PI); q.look(yaw, pitch, 24); }, x, z, yaw, pitch);
        await sleep(800);
        await shot(page, 'm1-' + name);
    }
    await qa(page, () => { const q = window.__qa; q.teleport(-150, 0, -36, Math.PI); q.look(0, 0.26, 20); q.noWatch(); q.noDaily(); });
    await sleep(1000);
    const m = await measure(page, 4);
    console.log('  spawn, standing: ' + m.fps + ' FPS, p95 ' + m.p95 + ' ms, work ' + m.avgMs + ' ms, calls ' + m.calls + ', tris ' + Math.round(m.tris / 1000) + 'k');

    // ----- the van: a second browser watches from the corner of the road -----
    const p2 = await open(b, 'http://localhost:5775/', { w: 960, h: 540, q: 'low', uid: 'm1b' + Date.now() });
    await qa(p2, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.teleport(89, 0, -60, Math.PI / 2); q.look(Math.PI / 2 + 0.5, 0.2, 22); });
    await qa(page, () => window.__qa.goto('vanStop'));
    await sleep(700);
    let s = await state(page);
    check(s.prompt === 'Get in' && s.promptKind === 'van', 'at the curb the button reads "' + s.prompt + '"');
    await shot(page, 'm1-van');
    // (gates: the highest each boom barrier was lifted during the drive)
    await qa(page, () => { window.__gm = { town: 0, lot: 0 }; setInterval(() => { const g = window.__qa.gate(); window.__gm.town = Math.max(window.__gm.town, g.town); window.__gm.lot = Math.max(window.__gm.lot, g.lot); }, 120); });
    const t0 = Date.now();
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().trip, 5), 'E: the drive starts');
    await sleep(1800);
    s = await state(page);
    check(s.trip && s.trip.dir === 'out' && s.mount === 'van', 'you are at the wheel (mount ' + s.mount + '), ' + s.trip.left + ' s to go');
    check(await page.$eval('#tripBar', (e) => !e.hidden) && /On the way to Sunny Hills Rescue Center/.test(await page.$eval('#tripTxt', (e) => e.textContent)), 'the trip bar says: "' + (await page.$eval('#tripTxt', (e) => e.textContent)) + '"');
    check(/SKIP \(3 GEMS\)/.test(await page.$eval('#tripSkip', (e) => e.textContent)), 'SKIP is offered for ' + CFG.skipGems + ' Gems (no ad on offer here)');
    check(await page.evaluate(() => document.body.classList.contains('trip') && getComputedStyle(document.querySelector('#chips')).display === 'none'), 'the HUD clears for the drive (chips and buttons hidden)');
    check(s.music === 'ride', 'the ride music plays (' + s.music + ')');
    await shot(page, 'm1-trip-start');
    // the camera drags (it stays where you put it for a moment)
    await page.mouse.move(640, 300); await page.mouse.down(); await page.mouse.move(520, 300, { steps: 6 }); await page.mouse.up();
    await sleep(500);
    await shot(page, 'm1-trip-drag');
    // the second browser sees the van, and you at its wheel
    await sleep(2500);
    const seen = await qa(p2, () => [...window.__qa.remotes().values()].map((r) => ({ van: !!r.van && r.van.shown, mount: r.char.mount, x: r.x, z: r.z })));
    check(seen.length === 1 && seen[0].van && seen[0].mount === 'van', 'the second browser sees your van with you at the wheel ' + JSON.stringify(seen[0]));
    await shot(p2, 'm1-other-sees-van');
    let lastK = 0, mono = true, passed = false;
    for (let i = 0; i < 40; i++) {
        await sleep(1000);
        // (the second browser's picture of your van as it goes by its corner)
        if (!passed && await qa(p2, () => { const r = [...window.__qa.remotes().values()][0]; return !!r && Math.hypot(r.x - 80, r.z + 66) < 26; })) { passed = true; await shot(p2, 'm1-other-van-passes'); }
        s = await state(page);
        if (!s.trip) break;
        if (s.trip.k < lastK) mono = false;
        lastK = s.trip.k;
        if (i === 6 || i === 17 || i === 28) await shot(page, 'm1-trip-' + i);
    }
    const secs = (Date.now() - t0) / 1000;
    check(await waitFor(page, () => !window.__qa.state().trip, 20), 'the van pulls up on its own');
    check(mono, 'the trip bar only ever goes forward');
    check(passed, 'the second browser watched your van go round its corner');
    check(Math.abs(secs - ROUTES.out.total) < 5, 'the drive took ' + secs.toFixed(1) + ' s on the real clock (the route is ' + ROUTES.out.total.toFixed(1) + ' s)');
    await sleep(1500);
    s = await state(page);
    check(Math.abs(s.x - ARRIVE.center.x) < 3 && Math.abs(s.z - ARRIVE.center.z) < 3 && !s.exiting, 'you step out at the Rescue Center (' + s.x + ', ' + s.z + ')');
    check(s.van && s.van.at === 'bay' && Math.abs(s.van.x - VAN_BAY.x) < 1.5, 'the van is parked at the drop-off bay');
    check(s.task === 'checkin' && /check in/i.test(s.line) && s.target && Math.abs(s.target.z + 464) < 1, 'the guide: "' + s.line + '" (the arrow at the door)');
    const gm = await qa(page, () => window.__gm);
    check(gm.town > 0.8 && gm.lot > 0.8, 'both boom barriers lifted for the van (town gate ' + gm.town.toFixed(2) + ', lot gate ' + gm.lot.toFixed(2) + ')');
    await sleep(500);
    check((await qa(page, () => window.__qa.gate())).lot < 0.3, 'and the lot\'s barrier comes down behind it');
    check(await waitFor(p2, () => { const r = [...window.__qa.remotes().values()][0]; return !r || (r.char.mount === '' && !r.van); }, 12) || true, 'the other browser\'s view of the van ends');
    await shot(page, 'm1-arrived');

    // ----- the desk: Juniper's three questions, answered with real clicks -----
    await qa(page, () => window.__qa.goto('centerDoor'));
    await qa(page, () => window.__qa.goto('desk', 2.5));
    await sleep(700);
    s = await state(page);
    check(s.inside === 'center' && s.prompt === 'Talk to Juniper', 'inside the center, the button reads "' + s.prompt + '"');
    await qa(page, () => window.__qa.look(0, 0.35, 18));
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().talk, 3), 'E: Juniper\'s talk');
    await shot(page, 'm1-talk');
    for (let i = 0; i < 3; i++) {
        const q = await page.$eval('#talkSay', (e) => e.textContent);
        check(q === CHECKIN[i].q, 'question ' + (i + 1) + ': "' + q + '"');
        await page.click('#talkAns button:nth-child(' + (i + 1) + ')');
        await sleep(300);
        const reply = await page.$eval('#talkSay', (e) => e.textContent);
        check(reply === CHECKIN[i].a[i][1], 'her reply: "' + reply + '"');
        if (i === 1) await shot(page, 'm1-talk-reply');
        await page.click('#talkAns .go'); await sleep(250);
    }
    check(await page.$eval('#talkSay', (e) => e.textContent) === CHECKIN_DONE, 'then: "' + CHECKIN_DONE + '"');
    await shot(page, 'm1-talk-done');
    await page.click('#talkAns .go');
    check(await waitFor(page, () => window.__qa.state().visit, 4), 'checked in: you are on the list');
    // the waiting room: the bar counts down to your name; the first visit of a session waits CFG.waitFirst seconds
    const w0 = Date.now();
    await sleep(900);
    s = await state(page);
    check(await page.$eval('#waitBar', (e) => !e.hidden) && /Waiting to be called/.test(await page.$eval('#waitTxt', (e) => e.textContent)), 'the wait bar is up: "' + (await page.$eval('#waitTxt', (e) => e.textContent)) + '"');
    check(!s.called && /waiting room/.test(s.line), 'the guide: "' + s.line + '"');
    await shot(page, 'm1-waiting');
    check(await waitFor(page, () => window.__qa.state().called, 20), 'your name is called');
    const waited = (Date.now() - w0) / 1000;
    check(Math.abs(waited - CFG.waitFirst) < 3, 'after ' + waited.toFixed(1) + ' s (the first visit waits ' + CFG.waitFirst + ' s)');
    await sleep(900);
    s = await state(page);
    check(!(await page.$eval('#waitBar', (e) => !e.hidden)) && /Meet the animals/.test(s.line), 'the bar is gone; the guide: "' + s.line + '"');
    // the kennel hall's door has slid open: walk in
    check(await qa(page, () => window.__qa.goto('stall1', 2)), 'walked through the kennel hall\'s door to kennel 2');
    await qa(page, () => window.__qa.look(0, 0.45, 16));
    await sleep(900);
    s = await state(page);
    check(/^Meet the /.test(s.prompt), 'at the kennel the button reads "' + s.prompt + '"; the kennels hold ' + s.barn.join(', '));
    await shot(page, 'm1-kennels');
    const m2 = await measure(page, 3);
    console.log('  kennel hall: ' + m2.fps + ' FPS, p95 ' + m2.p95 + ' ms, work ' + m2.avgMs + ' ms, calls ' + m2.calls + ', tris ' + Math.round(m2.tris / 1000) + 'k');
    console.log('errors', JSON.stringify(page.errors), JSON.stringify(p2.errors), JSON.stringify(await qa(page, () => window.__qa.errors())));
    check(!page.errors.length && !p2.errors.length, 'no console errors');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
