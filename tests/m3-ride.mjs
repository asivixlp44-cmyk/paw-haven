// Milestone 3: riding. The free pet wagon while your pet is little (it rides in the basket); V on a Grown pet (astride, at its own
// speed, no sprint on top); never indoors; a flier climbs while JUMP is held and glides down; the Clover Run from the Trail Gate
// (countdown, every ring, the clock, the results card with its medal); Zoomies in Clover Park.
//   node tests/m3-ride.mjs        OUT_DIR: where the screenshots go
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, TEST_PORT, OUT } from './lib.mjs';
import { COURSES } from '../shared/town.js';
import { CFG, rideSpeed, RACE } from '../shared/config.js';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
const st = (page) => qa(page, () => window.__qa.state());
async function waitFor(page, fn, secs, arg) { const t0 = Date.now(); while (Date.now() - t0 < (secs || 8) * 1000) { const v = await page.evaluate(fn, arg); if (v) return v; await sleep(120); } return null; }
const closeCards = async (page) => { for (let i = 0; i < 6; i++) { if (!(await st(page)).card) break; await page.keyboard.press('Escape'); await sleep(250); } };
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm3' + Date.now() });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.give({ give: 'pup', name: 'Pip', ti: 99, coins: 5000 }); });
    await sleep(1200);
    await page.click('#view');
    // ----- the pet wagon: your pet is a baby, so V is the wagon and it rides in the basket -----
    check(/WAGON/.test(await page.$eval('#rideTxt', (e) => e.textContent)), 'with a baby pet the button reads WAGON');
    await page.keyboard.press('KeyV');
    check(await waitFor(page, () => window.__qa.state().wagon, 3), 'V: in the pet wagon');
    await sleep(500);
    let s = await st(page);
    check(s.mount === 'wagon' && s.pets[0].mode === 'carry', 'you sit in the wagon, Pip is in its basket (' + s.pets[0].mode + ')');
    await qa(page, () => window.__qa.look(0.9, 0.25, 16));
    await sleep(300); await shot(page, 'm3-wagon');
    await qa(page, () => window.__qa.look(0, 0.25, 20));
    let z0 = s.z;
    await page.keyboard.down('KeyW'); await sleep(2000); await page.keyboard.up('KeyW');
    s = await st(page);
    check(Math.abs((z0 - s.z) / 2 - CFG.walk * CFG.wagonSpeed) < 4, 'the wagon rolls at ' + ((z0 - s.z) / 2).toFixed(1) + ' studs/s (x' + CFG.wagonSpeed + ' walking = ' + (CFG.walk * CFG.wagonSpeed).toFixed(1) + ')');
    await page.keyboard.press('KeyV');
    check(await waitFor(page, () => !window.__qa.state().wagon && window.__qa.state().mount === '', 3), 'V again: on foot');
    // ----- a Grown pet: RIDE -----
    await qa(page, () => window.__qa.give({ pet: { stage: 3 } }));
    await sleep(900); await closeCards(page);
    check(/RIDE/.test(await page.$eval('#rideTxt', (e) => e.textContent)), 'Pip is Grown: the button reads RIDE');
    await qa(page, () => window.__qa.teleport(-150, 0, -40, Math.PI));
    await sleep(600);
    await page.keyboard.press('KeyV');
    check(await waitFor(page, () => window.__qa.state().riding && window.__qa.state().mount === 'pet', 3), 'V: riding Pip');
    await sleep(700);
    s = await st(page);
    check(s.pets[0].mode === 'ride' && s.music === 'ride', 'Pip carries you (' + s.pets[0].mode + '), the ride\'s song plays');
    for (const [name, yaw] of [['side', Math.PI / 2], ['front', Math.PI], ['back', 0.35]]) { await qa(page, (yaw) => window.__qa.look(yaw, 0.2, 13), yaw); await sleep(350); await shot(page, 'm3-ride-' + name); }
    await qa(page, () => window.__qa.look(0, 0.25, 20));
    const want = CFG.walk * rideSpeed({ sp: 'pup', love: 480 }, 'blanket');
    z0 = (await st(page)).z;
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await sleep(2000); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    s = await st(page);
    check(Math.abs((z0 - s.z) / 2 - want) < 5, 'riding at ' + ((z0 - s.z) / 2).toFixed(1) + ' studs/s (its own ' + want.toFixed(1) + ', Shift adds nothing)');
    await shot(page, 'm3-riding');
    // never indoors: ride in at your cottage's door (the Rescue Center is only reachable by van) and you're on foot
    await qa(page, () => window.__qa.walk(-150, 6, 3, 12));
    check(await waitFor(page, () => !window.__qa.state().riding && window.__qa.state().inside === 'home', 4), 'ride into your cottage: you hop off at the door');
    // ----- a flier -----
    await qa(page, () => window.__qa.give({ give: 'owl', name: 'Hoot' }));
    await waitFor(page, () => window.__qa.state().pets.length === 2, 3);
    const owl = (await st(page)).pets.find((p) => p.name === 'Hoot');
    await qa(page, (id) => { const q = window.__qa; q.send('petActive', { id }); }, owl.id);
    await sleep(500);
    await qa(page, () => window.__qa.give({ pet: { stage: 3 } }));
    await sleep(900); await closeCards(page);
    await qa(page, () => window.__qa.teleport(-40, 0, -75, Math.PI));
    await sleep(500);
    await page.keyboard.press('KeyV');
    check(await waitFor(page, () => window.__qa.state().riding, 3), 'riding Hoot the owl');
    await page.keyboard.down('Space'); await page.keyboard.down('KeyD'); await sleep(2200);
    check((await st(page)).y > 20 && !(await st(page)).onGround, 'holding JUMP it climbs: ' + (await st(page)).y.toFixed(1) + ' studs up');
    await qa(page, () => window.__qa.look(1.2, 0.05, 15)); await sleep(300);
    await shot(page, 'm3-fly');
    await page.keyboard.up('Space'); await sleep(900);
    s = await st(page);
    await sleep(1500);
    const s2 = await st(page);
    check(s2.y < s.y - 3 && s2.y > 2, 'letting go it glides down: ' + s.y.toFixed(1) + ' -> ' + s2.y.toFixed(1));
    await page.keyboard.up('KeyD');
    check(s2.snaps === 0, 'the server is happy with it all (no snaps)');
    await page.keyboard.press('KeyV'); await sleep(2500);
    s = await st(page);
    check(!s.riding && s.onGround, 'V in the air: you drop gently to the ground (y ' + s.y + ')');
    // ----- the Clover Run, on the fastest thing in town -----
    await qa(page, () => window.__qa.give({ give: 'unicorn', name: 'Comet', all: 1 }));
    await waitFor(page, () => window.__qa.state().pets.length === 3, 3);
    const uni = (await st(page)).pets.find((p) => p.name === 'Comet');
    await qa(page, (id) => { const q = window.__qa; q.send('petActive', { id }); q.send('equip', { kind: 'saddle', id: 'star' }); }, uni.id);
    await sleep(500);
    await qa(page, () => window.__qa.give({ pet: { stage: 3 } }));
    await sleep(900); await closeCards(page);
    await qa(page, () => window.__qa.teleport(118, 0, -98, -Math.PI / 2));
    await sleep(700);
    await page.keyboard.press('KeyV');
    await waitFor(page, () => window.__qa.state().riding, 3);
    await qa(page, () => { const q = window.__qa; q.look(-Math.PI / 2, 0.3, 22); q.think(); });
    await sleep(300);
    s = await st(page);
    check(s.promptKind === 'race', 'at the Trail Gate, riding: "' + s.prompt + '"');
    await shot(page, 'm3-gate');
    await page.keyboard.press('KeyE'); await sleep(900);
    check((await st(page)).race && await page.$eval('#raceClock', (e) => !e.hidden), '3, 2, 1: the countdown, the clock is up');
    await shot(page, 'm3-countdown');
    check(await waitFor(page, () => { const r = window.__qa.state().race; return r && r.i !== undefined; }, 5), 'GO! the run is on');
    const t0 = Date.now(), run = COURSES[RACE.course];
    let shots = 0;
    for (let k = 0; k < run.length; k++) {
        const ok = await qa(page, (x, z) => window.__qa.walk(x, z, 4.5, 30), run[k][0], run[k][1]);
        if (!ok) { console.log('      ring', k, 'not reached'); break; }
        if (k === 1 || k === 7) { await shot(page, 'm3-run' + (++shots)); }
    }
    check(await waitFor(page, () => window.__qa.state().card && /MEDAL|FINISHED/.test(document.querySelector('#card').textContent), 6), 'through all ' + run.length + ' rings in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + (await page.$eval('#card', (e) => e.textContent)).replace(/[ \n\t]+/g, ' ').slice(0, 110));
    await sleep(700); await shot(page, 'm3-results');
    s = await st(page);
    check(await qa(page, () => window.__qa.S.races === 1 && window.__qa.S.best > 20000), 'the run counts: best ' + (await qa(page, () => window.__qa.S.best)) + ' ms, snaps ' + s.snaps);
    await closeCards(page);
    check(!(await st(page)).race && (await page.$eval('#raceClock', (e) => e.hidden)), 'the clock is gone again');
    // ----- Zoomies -----
    await page.keyboard.press('KeyV'); await sleep(600);
    await qa(page, () => { const q = window.__qa; q.teleport(0, 0, -146, Math.PI); q.look(0.6, 0.45, 24); q.give({ zoomies: 1 }); });
    check(await waitFor(page, () => window.__qa.state().zoomies, 4), 'Zoomies start: the ring lights up');
    const z1 = await qa(page, () => window.__qa.S.zoomies | 0), c1 = (await st(page)).coins;
    await sleep(1500); await shot(page, 'm3-zoomies');
    check(/Zoomies now/.test(await page.$eval('#zoomTxt', (e) => e.textContent)) && (await st(page)).music === 'zoomies', 'the chip reads "' + (await page.$eval('#zoomTxt', (e) => e.textContent)) + '", the Zoomies song plays');
    check(await waitFor(page, (z) => (window.__qa.S.zoomies | 0) > z, 9, z1), 'in the ring with your pet: the Zoomies count, coins ' + c1 + ' -> ' + (await st(page)).coins);
    await qa(page, () => window.__qa.give({ zoomies: -1 }));
    check(await waitFor(page, () => !window.__qa.state().zoomies, 4), 'Zoomies over: the ring goes dark');
    console.log('errors', JSON.stringify(page.errors));
    check(!page.errors.length, 'no console errors');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
