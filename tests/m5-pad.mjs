// Milestone 5 (controller and warm-up). A stand-in controller (the Gamepad API, standard layout): the stick walks, A jumps, LB is the
// ride button, Y uses, the D-pad goes into the HUD's buttons (a ring on what you'd press), A presses it, B backs out, START is
// Settings. Then the warm-up: everything the game can put on screen was compiled behind the loading screen, so the number of shaders
// doesn't grow when each thing first appears in play (a pet, the wagon, riding, a bath's bubbles, the bed's ghost, baskets, Zoomies,
// the Clover Run's rings, a card), and no frame stalls on a first time.
//   node tests/m5-pad.mjs        Q=low: as a phone starts
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, TEST_PORT, OUT } from './lib.mjs';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
const st = (page) => qa(page, () => window.__qa.state());
async function waitFor(page, fn, secs, arg) { const t0 = Date.now(); while (Date.now() - t0 < (secs || 8) * 1000) { const v = await page.evaluate(fn, arg); if (v) return v; await sleep(120); } return null; }
const PAD = `(() => { const g = { index: 0, connected: true, mapping: 'standard', id: 'Test pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    window.__pad = g; navigator.getGamepads = () => [g];
    window.__padOn = () => { const e = new Event('gamepadconnected'); e.gamepad = g; dispatchEvent(e); };
    window.__press = (i, ms) => new Promise((res) => { g.buttons[i] = { pressed: true, value: 1 }; setTimeout(() => { g.buttons[i] = { pressed: false, value: 0 }; setTimeout(res, 120); }, ms || 110); }); })()`;
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: process.env.Q || 'medium', uid: 'm5' + Date.now(), init: PAD });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.spikes(); });
    // (your own avatar is in: its model comes over the network, and may arrive after the loading screen on a slow line)
    await waitFor(page, () => !!window.__qa.me().blox, 25);
    await sleep(1200);
    const programs0 = (await st(page)).programs;
    // ----- the controller -----
    await page.evaluate(() => window.__padOn()); await sleep(200);
    await page.evaluate((i) => window.__press(i), B.X); await sleep(200);
    check(await page.evaluate(() => document.body.classList.contains('pad') && document.querySelector('#promptBtn kbd').textContent === 'Y'), 'a controller in hand: the prompts read Y');
    let s0 = await st(page);
    await page.evaluate(() => { window.__pad.axes[1] = -1; }); await sleep(1500); await page.evaluate(() => { window.__pad.axes[1] = 0; });
    let s = await st(page);
    check(s.z < s0.z - 15, 'the left stick walks: ' + (s0.z - s.z).toFixed(1) + ' studs up the lane');
    await page.evaluate((i) => window.__press(i, 200), B.A); await sleep(60);
    check(await waitFor(page, () => window.__qa.state().y > 1, 1), 'A jumps');
    await sleep(700);
    await qa(page, () => window.__qa.give({ give: 'bunny', name: 'Clover', ti: 99, coins: 9000 }));
    await sleep(900);
    await page.evaluate((i) => window.__press(i), B.LB);
    check(await waitFor(page, () => window.__qa.state().wagon, 3), 'LB: into the pet wagon');
    await page.evaluate((i) => window.__press(i), B.LB);
    await waitFor(page, () => !window.__qa.state().wagon, 3);
    await page.evaluate((i) => window.__press(i), B.LEFT); await sleep(250);
    let ring = await page.evaluate(() => { const e = document.querySelector('.padRing'); return e ? e.id || e.textContent : ''; });
    check(!!ring, 'the D-pad goes into the HUD: the ring is on "' + ring + '"');
    await shot(page, 'm5-padring');
    await page.evaluate((i) => window.__press(i), B.A); await sleep(400);
    check((await st(page)).popup, 'A presses it: a panel opens (' + (await page.$eval('#modal .phead b', (e) => e.textContent).catch(() => '?')) + ')');
    await page.evaluate((i) => window.__press(i), B.DOWN); await sleep(250);
    await shot(page, 'm5-padpanel');
    await page.evaluate((i) => window.__press(i), B.B); await sleep(350);
    check(!(await st(page)).popup, 'B backs out');
    await page.evaluate((i) => window.__press(i), B.B); await sleep(200);
    await page.evaluate((i) => window.__press(i), B.START); await sleep(400);
    check(/SETTINGS/.test(await page.$eval('#modal .phead b', (e) => e.textContent).catch(() => '')), 'START opens Settings');
    await page.evaluate((i) => window.__press(i), B.START); await sleep(300);
    // Y: the use button (a cuddle, right by your pet)
    await qa(page, () => window.__qa.give({ pet: { cu: 0 } }));
    await sleep(400);
    await waitFor(page, () => { const q = window.__qa; q.think(); return q.state().promptKind === 'cuddle'; }, 4);
    await page.evaluate((i) => window.__press(i), B.Y); await sleep(500);
    check((await st(page)).act === 'cuddle', 'Y: a cuddle for Clover');
    await sleep(2200);
    // ----- nothing compiles in play: each first time, the shaders are there already -----
    await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.up();
    // (what a first time costs: the game's own work in its worst frame, and any task of the page's that ran over 50 ms. The gaps
    // between frames are printed too, but on a machine that's busy with something else they say more about that than about the game)
    await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); });
    await qa(page, () => { window.__qa.spikes(); window.__qa.perf(true); });
    const first = async (name, f, ms) => {
        await page.evaluate(f); await sleep(ms || 900);
        const d = await qa(page, () => ({ p: window.__qa.state().programs, sp: window.__qa.spikes().map((x) => x.ms), work: window.__qa.perf(true).maxMs, long: window.__long.splice(0) }));
        console.log('      ' + name.padEnd(30) + ' shaders ' + d.p + '   worst frame\'s work ' + String(d.work).padStart(5) + ' ms   long tasks ' + JSON.stringify(d.long) + '   gaps ' + JSON.stringify(d.sp.slice(0, 6)));
        return d;
    };
    const D = [];
    D.push(await first('the wagon', () => window.__qa.ride()));
    D.push(await first('on foot again', () => window.__qa.ride()));
    D.push(await first('a throw (fetch)', () => { window.__qa.look(0, 0.1, 20); window.__qa.throw(); }, 3500));
    D.push(await first('treat baskets', () => window.__qa.give({ drops: 1 }), 1500));
    D.push(await first('Zoomies', () => { window.__qa.teleport(0, 0, -146, 0); window.__qa.give({ zoomies: 1 }); }, 2500));
    D.push(await first('home: the bed\'s ghost', () => { window.__qa.give({ zoomies: -1 }); window.__qa.teleport(-141, 0, 8, Math.PI / 2); window.__qa.bedMode(); }, 1500));
    D.push(await first('the bed down', () => window.__qa.bedPlace(), 1200));
    D.push(await first('a bath (bubbles)', () => { const q = window.__qa; q.give({ pet: { clean: 10 } }); q.teleport(-167.6, 0, -4, 0); setTimeout(() => q.care('wash', 'homeTub'), 500); }, 5200));
    D.push(await first('a Grown pet (its card)', () => window.__qa.give({ pet: { stage: 3 } }), 1500));
    D.push(await first('riding', () => { const q = window.__qa; q.close(); q.teleport(118, 0, -98, -Math.PI / 2); setTimeout(() => q.ride(), 400); }, 1800));
    D.push(await first('the Clover Run\'s rings', () => window.__qa.raceStart(), 4200));
    D.push(await first('a second pet, an accessory', () => { const q = window.__qa; q.give({ give: 'dragon', name: 'Ember', all: 1 }); setTimeout(() => q.send('petAcc', { id: q.S.pet, acc: 'crown' }), 400); }, 1500));
    D.push(await first('the Pets panel', () => window.__qa.panel('pets'), 800));
    D.push(await first('the Album', () => window.__qa.panel('album'), 800));
    const programs1 = D[D.length - 1].p, worst = Math.max(0, ...D.map((d) => d.work)), longest = Math.max(0, ...D.flatMap((d) => d.long));
    check(programs1 === programs0, 'no shader compiled in play: ' + programs0 + ' at the start, ' + programs1 + ' after everything');
    check(worst < 33 && longest < 120, 'no first time stalled the game (a frame\'s own work: ' + worst + ' ms at most; the longest task: ' + longest + ' ms)');
    console.log('errors', JSON.stringify(page.errors));
    check(!page.errors.length, 'no console errors');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
