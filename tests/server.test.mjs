// The server, headless: a new player's whole loop (the Rescue Van out to the Sunny Hills Rescue Center, the check-in desk, the wait, a
// kennel chosen, Basil's interview, a first pet, the van home, its bed and its name, feeding, cuddles, fetch, walkies, a bath, growing up,
// a nap, the shop, a treat basket, a second visit and more pets, Grown, riding, the Clover Run) and what the server refuses along the way
// (a drive from the wrong place, a skip with no gems, a desk or a kennel or an office from the wrong place or out of order, no room, no
// coins, a kennel twice, walking out of the lot, a warp mid-drive, a need already full, a baby ridden, a run too fast or out of order, a
// bed outside the pet room, fetch too fast), then the hunts, jobs, codes, the daily reward, two players, the Zoomies, saves.
// It starts its own server (QA=1) on the test port. node tests/server.test.mjs
import { Client } from '@colyseus/sdk';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPAWN, SPOTS, COURSES, RUN_LEN, HUNT_POS, DROPS, JOB_POINTS, ROUTES, ARRIVE, inLot } from '../shared/town.js';
import {
    CFG, GUIDE, CHECKIN, species, rarityOf, adoptFee, barnStock, loveFor, stageOf, bondOf, unpackPet, carePay, CARE, HUNTS, RACE, TRAILS, SLOTS, job, jobPay, lvlMult, CODES, GIFTS, taskCoins, STAGE_PAY,
} from '../shared/config.js';

const PORT = +(process.env.TEST_PORT || 3254); // not the game's 3247..3253: a game someone's playing can stay up while the test runs
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
// the server's clock is put 5 s into a Rescue Center slot (QA_SHIFT), so the kennels never change under the test's feet
async function startServer(dataDir) {
    const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, QA: '1', QA_SHIFT: String(5000 - (Date.now() % (CFG.barnEvery * 1000))) };
    for (const k of ['BLOXITY_GAME_ID', 'BLOXITY_REPORT_TOKEN', 'MONGODB_URI', 'MATCHMAKER_REPORT_URL']) delete env[k];
    const p = spawn(process.execPath, ['src/index.js'], { cwd: path.join(ROOT, 'server'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => { if (process.env.VERBOSE || /\[(msg|update)\]/.test(String(d))) process.stdout.write(d); });
    p.stderr.on('data', (d) => process.stderr.write(d));
    procs.push(p);
    for (let i = 0; i < 160; i++) {
        try { const r = await fetch('http://localhost:' + PORT + '/health'); if (r.ok) return (await r.json()); } catch (e) { /* not yet */ }
        await sleep(150);
    }
    throw new Error('server did not start');
}
const stopServer = async () => { for (const p of procs.splice(0)) { try { p.kill(); } catch (e) { /* gone */ } } await sleep(600); };

let bad = 0, n = 0;
const check = (c, what) => { n++; console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) bad++; };

async function player(name, o) {
    o = o || {};
    const c = new Client('ws://localhost:' + PORT), uid = o.uid || name + Date.now();
    const room = await c.joinOrCreate('town', { name, uid, save: o.save });
    const P = { room, uid, prof: null, msgs: [], x: 0, z: 0, y: 0, left: 0 };
    room.onMessage('profile', (m) => { P.prof = m; if (m.save) P.save = m.save; });
    room.onMessage('*', (type, m) => { if (type !== 'profile' && type !== 'pong') P.msgs.push([type, m]); });
    room.onLeave((code) => { P.left = code; });
    await sleep(500);
    P.me = () => room.state.players.get(room.sessionId);
    P.x = P.me().x; P.z = P.me().z;
    // walking there as a player could (2.4 studs every 100 ms: 24 a second)
    P.walk = async (x, z, y) => {
        while (Math.hypot(x - P.x, z - P.z) > 0.5) {
            const d = Math.hypot(x - P.x, z - P.z), k = Math.min(1, 2.4 / d);
            P.x += (x - P.x) * k; P.z += (z - P.z) * k;
            room.send('move', { x: P.x, y: y || 0, z: P.z, ry: 0, a: 1, ts: Date.now() });
            await sleep(100);
        }
    };
    // straight there (QA: the server moves you too)
    P.tp = async (x, z, y) => { P.x = x; P.z = z; P.y = y || 0; room.send('qa', { x, y: y || 0, z }); await sleep(120); room.send('move', { x, y: y || 0, z, ry: 0, a: 0, ts: Date.now() }); await sleep(120); };
    P.at = (id) => P.tp(SPOTS[id].x, SPOTS[id].z, SPOTS[id].y);
    // there and something done there, in one breath (the server takes messages in order)
    P.hop = async (x, z, y, type, m) => { P.x = x; P.z = z; P.y = y || 0; room.send('qa', { x, y: y || 0, z }); room.send(type, m); await sleep(70); };
    P.send = async (t, m, ms) => { room.send(t, m || {}); await sleep(ms || 200); };
    P.qa = (m) => P.send('qa', m, 200);
    P.all = (type) => P.msgs.filter(([t]) => t === type).map(([, m]) => m);
    P.last = (type) => P.all(type).pop();
    P.had = (type) => P.msgs.some(([t]) => t === type);
    // the messages of a kind since a mark (P.mark())
    P.after = (type, from) => P.msgs.slice(from).filter(([t]) => t === type).map(([, m]) => m);
    // a message the visit refuses: why it said so ('' when it didn't), and what was still needed
    P.no = async (type, m, ms) => { const k = P.mark(); await P.send(type, m, ms); const r = P.after('visitRefused', k); return r.map((x) => x.why).join() + (r[0] && r[0].need ? ':' + r[0].need : ''); };
    // what a kind of message (coins, gems) has added up to since a mark
    P.mark = () => P.msgs.length;
    P.sum = (type, from) => P.msgs.slice(from).filter(([t]) => t === type).reduce((a, [, m]) => a + m.n, 0);
    P.pet = (id) => P.prof.pets.find((x) => x.id === (id || P.prof.pet));
    P.task = () => GUIDE[P.prof.ti] || { id: 'done' };
    P.seen = () => unpackPet(P.me().pet);
    // a timed care action, properly: begun, its time waited out, finished
    P.care = async (k, id, spot) => { await P.send('careStart', { k, id, spot: spot || '' }, 100); await sleep(CARE[k].secs * 1000 * CFG.useSlack + 250); await P.send('careDone', { k, id }, 300); };
    return P;
}

try {
    const health = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'paw-run-')));
    check(health.game === 'paw-haven', 'the server is up and says which game it is (/health)');

    // ----- landing -----
    const A = await player('Ann');
    const st = A.room.state;
    check(A.prof && A.prof.pets.length === 0 && A.prof.pet === 0 && A.prof.coins === 0 && A.prof.ti === 0 && A.prof.lvl === 1, 'a new player: no pets, no coins, Level 1, on the guide\'s first task');
    check(Math.hypot(A.x - SPAWN.x, A.z - SPAWN.z) < 6 && A.all('hello')[0] && A.all('hello')[0].join === true, 'you land in your front garden');
    check(A.prof.tool === 'ball' && A.prof.saddle === 'blanket' && A.prof.owned.saddle.blanket === 1 && A.prof.slots === 0, 'with a fetch ball, the picnic blanket for a saddle, and room for two pets');
    const slot0 = st.barn, stock0 = barnStock(slot0);
    check(slot0 > 0 && A.prof.barn.slot === slot0 && species(stock0[0]).rar === 0 && st.partyEnd === 0 && st.partyAt > st.now, 'the room knows the Rescue Center\'s slot (kennel 1: ' + species(stock0[0]).name + ') and when the next Zoomies is');
    check(A.me().pet === '' && A.me().lvl === 1 && A.me().title === 'Lv 1 Carer' && A.me().veh === '', 'everyone sees: no pet yet, "Lv 1 Carer", on foot');

    // ----- the Rescue Van: out to the Rescue Center -----
    // (the server's clock runs QA_SHIFT ahead of this one: what it stamps (a drive, a call, a certificate) is read against st.now)
    check(A.task().id === 'drive' && A.task().kind === 'trip' && A.prof.trip === null && A.prof.visit === null && A.prof.trips === 0, 'the guide starts with the drive to the Rescue Center; no drive, no visit yet');
    await A.send('adopt', { stall: 0, name: 'Biscuit' });
    check(A.prof.pets.length === 0 && A.left === 0, 'the old "adopt" message is gone: nothing happens (and you are not dropped for sending it)');
    await A.send('tdone', { id: 'drive' });
    check(A.prof.ti === 0, 'a trip task can\'t be ticked off by saying so');
    check(await A.no('tripStart', {}) === 'far' && A.prof.trip === null && A.me().veh === '' && A.me().trip === '', 'into the van from your front garden (27 studs from the curb): "far"');
    check(await A.no('checkin', { a: [0, 0, 0] }) === 'far' && A.prof.visit === null, 'checking in from town: "far"');
    check(await A.no('choose', { stall: 0 }) === 'order' && await A.no('interview', { a: [0, 0, 0] }) === 'order' && await A.no('waitSkip', {}) === 'order', 'a kennel, an interview or a waiting-room skip with no visit: "order"');
    const gems00 = A.prof.gems, mk0 = A.mark();
    await A.send('tripSkip', {});
    check(A.prof.trip === null && A.prof.gems === gems00 && !A.had('tripEnd') && A.after('broke', mk0).length === 0, 'skipping a drive you\'re not on: nothing');
    await A.walk(SPOTS.vanStop.x, SPOTS.vanStop.z);
    const tVan = Date.now();
    await A.send('tripStart', {}, 300);
    const go = A.last('tripGo'), vanMs = Math.round(ROUTES.out.total * 1000);
    check(go && go.dir === 'out' && Math.abs(go.until - go.at - vanMs) <= 1 && Math.abs(go.at - st.now) < 2000 && A.prof.trip && A.prof.trip.dir === 'out' && A.prof.trip.until === go.until, 'in the van at the curb: off, ' + (vanMs / 1000).toFixed(1) + ' s to the Rescue Center');
    check(A.me().veh === 'van' && A.me().trip === 'out:' + go.at && A.prof.ti === 0, 'everyone sees the van: veh "van", trip "' + A.me().trip + '"');
    // (in your seat the road is the van's: moves, the desk and the rest wait)
    const px0 = A.me().x, pz0 = A.me().z, sn00 = A.all('snap').length;
    A.room.send('move', { x: A.x + 30, y: 0, z: A.z, ry: 0, a: 1, ts: Date.now() }); A.room.send('checkin', { a: [0, 0, 0] }); A.room.send('ride', { on: true });
    await sleep(300);
    check(A.me().x === px0 && A.me().z === pz0 && A.all('snap').length === sn00 && A.prof.visit === null && !A.prof.riding, 'a move, a check-in and the rest from the van: ignored (no snap either)');
    await A.send('tripStart', {}, 300);
    check(A.all('tripGo').length === 1 && A.prof.trip.at === go.at, 'a second tripStart on the way: ignored');
    const mk1 = A.mark();
    await A.send('tripSkip', {}, 300);
    const b1 = A.after('broke', mk1)[0];
    check(b1 && b1.cur === 'gems' && b1.need === CFG.skipGems && A.prof.trip && !A.had('tripEnd'), 'skipping the drive with no gems: "not enough" (' + CFG.skipGems + ' Gems), the drive goes on');
    await A.qa({ gems: CFG.skipGems - 1 }); const mk1b = A.mark();
    await A.send('tripSkip', {}, 300);
    check(A.after('broke', mk1b).length === 1 && A.prof.trip && A.prof.gems === CFG.skipGems - 1, 'one Gem short: still no');
    await A.qa({ gems: 1 });
    await A.send('tripSkip', {}, 400);
    const te = A.last('tripEnd');
    A.x = ARRIVE.center.x; A.z = ARRIVE.center.z;
    check(te && te.dir === 'out' && te.skipped === true && te.x === ARRIVE.center.x && te.z === ARRIVE.center.z && A.prof.gems === 0 && A.prof.trip === null && A.prof.trips === 1, 'skipped for ' + CFG.skipGems + ' Gems: the van pulls up at the Rescue Center (' + ((Date.now() - tVan) / 1000).toFixed(1) + ' s in)');
    check(Math.abs(A.me().x - ARRIVE.center.x) < 0.5 && Math.abs(A.me().z - ARRIVE.center.z) < 0.5 && inLot(A.me().x, A.me().z) && A.me().veh === '' && A.me().trip === '', 'you stand by the van; everyone sees you out of it');
    check(A.task().id === 'checkin' && A.last('taskDone').id === 'drive' && A.prof.coins === taskCoins(0), 'the guide: arrived, ' + taskCoins(0) + ' coins; now check in');
    await A.send('tripSkip', {}, 300);
    check(A.prof.gems === 0 && A.prof.trips === 1, 'a skip with the van parked: nothing');

    // ----- the lot: walls you can't walk through the gate of -----
    const snL = A.all('snap').length;
    A.room.send('move', { x: ARRIVE.center.x, y: 0, z: -300, ry: 0, a: 1, ts: Date.now() }); await sleep(300);
    A.room.send('move', { x: ARRIVE.center.x, y: 0, z: -200, ry: 0, a: 1, ts: Date.now() }); await sleep(500);
    check(A.all('snap').length > snL && Math.abs(A.me().z - ARRIVE.center.z) < 0.5 && inLot(A.me().x, A.me().z), 'walking out of the lot (into the country, or on to town): snapped back to the car park');
    const mkJ = A.mark();
    await A.send('jobStart', { id: 'walker' });
    check(!A.prof.shift && A.after('toast', mkJ).some((m) => m.text.includes('town')), 'a job from the Rescue Center: the jobs are back in town');
    await A.walk(SPOTS.desk.x, SPOTS.desk.z - 4);
    check(Math.abs(A.me().z - (SPOTS.desk.z - 4)) < 0.5, 'on foot across the car park and in through the door: moves in the lot are fine');

    // ----- the desk, the wait -----
    check(await A.no('choose', { stall: 0 }) === 'order' && await A.no('waitSkip', {}) === 'order', 'a kennel before you\'ve checked in: "order"');
    await A.at('vanBay');
    check(await A.no('checkin', { a: [0, 0, 0] }) === 'far' && A.prof.visit === null, 'checking in from the car park: "far"');
    await A.at('desk');
    await A.send('checkin', { a: [0, 0] }); await A.send('checkin', { a: [0, 0, 3] }); await A.send('checkin', { a: [0, -1, 0] }); await A.send('checkin', { a: [0, 0, 1.5] }); await A.send('checkin', { a: 'abc' }); await A.send('checkin', {});
    check(A.prof.visit === null && A.task().id === 'checkin', 'check-in answers that aren\'t on offer (too few, an answer that isn\'t one, nothing): not checked in');
    const tCheck = st.now;
    await A.send('checkin', { a: [2, 0, CHECKIN[2].a.length - 1] }, 300);
    const v1 = A.prof.visit;
    check(v1 && v1.checked && v1.stall === -1 && v1.sp === '' && v1.slot === slot0 && Math.abs(v1.calledAt - tCheck - CFG.waitFirst * 1000) < 900, 'checked in: Juniper will call you in ' + CFG.waitFirst + ' s (the first visit of a session waits less)');
    check(A.task().id === 'adopt' && A.last('taskDone').id === 'checkin' && !A.had('called'), 'the guide: now meet the animals');
    await A.send('checkin', { a: [0, 0, 0] }, 300);
    check(A.prof.visit.calledAt === v1.calledAt, 'checking in again: the wait isn\'t started over');
    await A.at('stall0');
    check(await A.no('choose', { stall: 0 }) === 'order' && !A.had('chosen'), 'a kennel before you\'re called: "order" (the hall\'s door is shut)');
    await A.at('office');
    check(await A.no('interview', { a: [0, 0, 0] }) === 'order' && A.prof.pets.length === 0, 'an interview before you\'re called: "order"');
    await sleep(Math.max(0, v1.calledAt - st.now) + 500);
    check(A.all('called').length === 1, 'called, on the server\'s clock, without being asked (' + ((st.now - tCheck) / 1000).toFixed(1) + ' s after checking in)');
    check(await A.no('interview', { a: [0, 0, 0] }) === 'order' && A.prof.pets.length === 0, 'called, but no animal chosen yet: an interview is "order"');
    await A.send('waitSkip', {}, 300);
    check(A.prof.gems === 0 && A.all('called').length === 1, 'skipping a wait that\'s over: nothing');

    // ----- the kennels, Basil -----
    check(await A.no('choose', { stall: 0 }) === 'far', 'a kennel from Basil\'s office: "far"');
    await A.at('stall0');
    check(await A.no('choose', { stall: 9 }) === 'gone' && await A.no('choose', { stall: -1 }) === 'gone' && await A.no('choose', { stall: 'x' }) === 'gone', 'a kennel that isn\'t there: "gone"');
    check(await A.no('choose', { stall: 3 }) === 'far', 'another kennel, 42 studs along: "far"');
    check(await A.no('choose', { stall: 0, sp: 'dragon' }) === 'gone' && A.prof.visit.stall === -1, 'an animal the kennel doesn\'t hold (the client\'s dragon): "gone"');
    await A.send('choose', { stall: 0, fee: -500 }, 300);
    const k1 = A.last('chosen');
    check(k1 && k1.stall === 0 && k1.sp === stock0[0] && A.prof.visit.stall === 0 && A.prof.visit.sp === stock0[0] && A.prof.pets.length === 0, 'kennel 1 chosen: ' + species(stock0[0]).name + ' (the kennel\'s own animal; nothing paid, nobody adopted yet)');
    check(await A.no('interview', { a: [0, 0, 0] }) === 'far' && A.prof.pets.length === 0, 'the interview from the kennels: "far"');
    await A.at('office');
    await A.send('interview', { a: [0, 0] }); await A.send('interview', { a: [0, 0, 7] }); await A.send('interview', { a: [0, -1, 0] }); await A.send('interview', { a: [0, 0, 'a'] }); await A.send('interview', {});
    check(A.prof.pets.length === 0 && !A.had('adopted'), 'interview answers that aren\'t on offer: not adopted');
    await A.send('interview', { a: [0, 1, 0], sp: 'dragon', fee: -500 }, 400);
    const p1 = A.prof.pets[0], ad = A.last('adopted');
    check(p1 && p1.sp === stock0[0] && p1.name === species(p1.sp).name && p1.named === 0 && A.prof.pet === p1.id && A.prof.adopts === 1, 'the first pet: the kennel\'s own animal (not the dragon asked for), named for its kind until you name it, at your side');
    check(ad && ad.fee === 0 && ad.first === true && ad.stall === 0 && ad.pet.id === p1.id && ad.good === 2 && ad.love === 2 * CFG.interviewLove && A.prof.barn.got[0] === 1, 'your first pet is free; two good answers (of three) gave it ' + (ad && ad.love) + ' love ("adopted" says so)');
    check(ad && ad.cert && ad.cert.player === 'Ann' && ad.cert.sp === p1.sp && Math.abs(ad.cert.date - st.now) < 5000, 'the certificate: Ann, ' + species(p1.sp).name + ', today');
    check(p1.love >= ad.love && p1.love < ad.love + 10 && stageOf(p1) === 0 && !p1.sick && p1.bed === null && p1.food > 40 && p1.food <= 46 && A.prof.visit && A.prof.visit.stall === -1, 'a baby with its head start of love, a bit hungry, no bed yet; the visit goes on');
    check(A.prof.album[p1.sp] === 1 && A.last('albumNew').n === 1 && A.task().id === 'drivehome' && A.prof.xp >= 70 && A.had('quest'), 'it\'s in the Album; the guide says: drive home; xp; the first quest pays');
    check(A.me().pet === [p1.sp, 0, species(p1.sp).name, '', 'happy', 0].join('|') && A.seen().name === species(p1.sp).name, 'everyone sees it at your side: ' + A.me().pet);
    const nAd = A.all('adopted').length;
    await sleep(600); check(await A.no('interview', { a: [0, 0, 0] }) === 'order' && A.all('adopted').length === nAd, 'the same interview twice: "order" (the choice was used)');
    await A.at('stall0');
    check(await A.no('choose', { stall: 0 }, 300) === 'taken', 'the same kennel twice, in the same slot: "taken"');
    // (room for another: choose again. Common or not, the price is the Center's own list)
    await A.at('stall1');
    const alt = 1, altFee = adoptFee(stock0[alt], A.prof), coinsAlt = A.prof.coins, altRes = await A.no('choose', { stall: alt }, 300);
    check(altFee <= coinsAlt ? !!A.last('chosen') && A.last('chosen').stall === alt && altRes === '' : altRes === 'coins:' + (altFee - coinsAlt), 'room for a second at home: kennel 2 (' + species(stock0[alt]).name + ', ' + altFee + ' coins of your ' + coinsAlt + '): ' + (altRes || 'chosen'));

    // ----- the van home -----
    check(await A.no('tripStart', {}) === 'far' && A.prof.trip === null, 'into the van from the kennels: "far"');
    await A.at('vanBay');
    await A.send('tripStart', {}, 300);
    const goB = A.last('tripGo');
    check(goB && goB.dir === 'back' && A.prof.trip && A.prof.trip.dir === 'back' && A.prof.visit === null && A.me().veh === 'van' && A.me().trip === 'back:' + goB.at && goB.until - goB.at === Math.round(ROUTES.back.total * 1000), 'in the van at the car park: the drive home (' + ROUTES.back.total.toFixed(1) + ' s); the visit is over');
    check(A.prof.ti === 3, 'still on the road: the guide waits');
    const mkQ = A.mark();
    await A.send('tripSkip', { token: 'qa' }, 400);
    const teB = A.last('tripEnd');
    A.x = ARRIVE.home.x; A.z = ARRIVE.home.z;
    check(teB && teB.dir === 'back' && teB.skipped === true && teB.x === ARRIVE.home.x && teB.z === ARRIVE.home.z && A.after('broke', mkQ).length === 0 && A.prof.gems === 0 && A.prof.trips === 2, 'skipped with a (QA) rewarded ad, no Gems paid: home again');
    check(!inLot(A.me().x, A.me().z) && Math.abs(A.me().z - ARRIVE.home.z) < 0.5 && A.me().veh === '' && A.me().trip === '', 'back at the curb outside your cottage, out of the van');
    check(A.task().id === 'home' && A.last('taskDone').id === 'drivehome', 'the guide: home! show your pet round');
    const snB = A.all('snap').length;
    await A.walk(ARRIVE.home.x + 10, ARRIVE.home.z + 4);
    check(A.all('snap').length === snB, 'on foot in town again');

    // ----- home, the bed, a name -----
    await A.send('tdone', { id: 'home' });
    check(A.prof.ti === 4, 'from the curb: not at the door yet');
    await A.at('homeDoor'); await A.send('tdone', { id: 'home' }, 300);
    check(A.task().id === 'bed', 'home: now for a bed');
    await A.tp(-138, 8);
    await A.send('petBed', { id: p1.id, x: SPOTS.homeBowl.x, z: SPOTS.homeBowl.z, r: 0 });
    check(A.pet().bed === null && A.last('toast').text.includes('pet room'), 'a bed in the kitchen: beds go in the pet room');
    await A.send('petBed', { id: p1.id, x: -138.04, z: 10, r: 1 }, 300);
    check(A.pet().bed && A.pet().bed.x === -138 && A.pet().bed.z === 10 && A.pet().bed.r === 1 && A.task().id === 'name', 'the bed is down in the pet room; now it needs a name');
    await A.send('petName', { id: p1.id, name: 'sh1t shit' }); await A.send('petName', { id: 999, name: 'Ghost' });
    check(A.pet().named === 0 && A.pet().name === species(p1.sp).name && A.task().id === 'name', 'a rude name, or a pet that isn\'t yours: ignored');
    await A.send('petName', { id: p1.id, name: '  Mo<chi>!! ' }, 300);
    check(A.pet().name === 'Mochi' && A.pet().named === 1 && A.seen().name === 'Mochi' && A.last('taskDone').id === 'name' && A.task().id === 'feed', 'named Mochi (cleaned): the guide moves on');

    // ----- feeding -----
    await A.send('careStart', { k: 'feed', id: p1.id, spot: 'homeBowl' });
    check(A.last('refused').k === 'feed' && A.last('refused').why === 'far', 'filling the bowl from the pet room: "far"');
    await A.at('homeBowl');
    await A.send('careStart', { k: 'wash', id: p1.id, spot: 'homeBowl' });
    check(A.last('refused').k === 'wash' && A.last('refused').why === 'far', 'a bath at the food bowl: no');
    const food0 = A.pet().food, coinsF = A.prof.coins;
    await A.send('careStart', { k: 'feed', id: p1.id, spot: 'homeBowl' }); await A.send('careDone', { k: 'feed', id: p1.id });
    check(A.last('refused').why === 'soon' && A.pet().food <= food0 && A.prof.cares === 0, 'the bowl filled and emptied in no time: "soon", nothing paid');
    await sleep(CARE.feed.secs * 1000 * CFG.useSlack); await A.send('careDone', { k: 'feed', id: p1.id }, 300);
    const cf = A.last('cared');
    check(A.pet().food > 99 && A.prof.cares === 1 && cf.k === 'feed' && cf.love === CARE.feed.love && cf.need === 100 && cf.coins === Math.round(carePay(p1, 'feed') * lvlMult(A.prof)), 'fed properly: food full, paid ' + cf.coins + ' coins');
    check(A.pet().love >= CARE.feed.love + CFG.happyLove && A.task().id === 'cuddle', 'love for the meal, and a little more just for being happy at your side (' + A.pet().love + ')');
    await A.send('careStart', { k: 'feed', id: p1.id, spot: 'homeBowl' });
    check(A.last('refused').why === 'full', 'feeding a pet that isn\'t hungry: "full"');

    // ----- a cuddle, fetch -----
    const loveC = A.pet().love;
    await A.care('cuddle', p1.id);
    check(A.last('cared').k === 'cuddle' && A.pet().love >= loveC + CARE.cuddle.love && A.task().id === 'fetch', 'a cuddle');
    await A.send('careStart', { k: 'cuddle', id: p1.id, spot: '' });
    check(A.last('refused').k === 'cuddle' && A.last('refused').why === 'soon', 'another cuddle straight away: "soon"');
    await A.send('fetch', { id: p1.id, d: 5 });
    check(A.prof.fetches === 0, 'a ball that went 5 studs: not a game of fetch');
    for (let i = 0; i < 3; i++) A.room.send('fetch', { id: p1.id, d: 20 });
    await sleep(400);
    check(A.prof.fetches === 1 && A.prof.tp === 1, 'three fetches at once: one counts');
    await sleep(1100); await A.send('fetch', { id: p1.id, d: 20 }, 1400); await A.send('fetch', { id: p1.id, d: 20 }, 300);
    const ft = A.all('fetched');
    check(A.prof.fetches === 3 && A.task().id === 'walk' && ft[0].coins > 0 && ft[0].love === CARE.fetch.love && ft[2].coins === 0, 'three games of fetch: the first paid (it was bored), the rest were just for fun');

    // ----- walkies -----
    const park = COURSES.parkWalk;
    await A.hop(park[1][0], park[1][1], 0, 'tring', { id: 'walk', k: 1 }); await sleep(200);
    check(A.prof.tp === 0, 'the second ring first: no (in order)');
    await A.send('petActive', { id: 0 }, 300);
    await A.hop(park[0][0], park[0][1], 0, 'tring', { id: 'walk', k: 0 }); await sleep(200);
    check(A.prof.tp === 0 && A.me().pet === '', 'walkies with your pet left at home: no');
    await A.send('petActive', { id: p1.id }, 300);
    for (let k = 0; k < park.length; k++) await A.hop(park[k][0], park[k][1], 0, 'tring', { id: 'walk', k });
    await sleep(300);
    check(A.task().id === 'wash', 'round Clover Park, ring by ring');

    // ----- a bath, growing up -----
    await A.at('spaDoor');
    await A.care('wash', p1.id, 'spaDoor');
    check(A.pet().clean > 99 && A.prof.cares === 3 && ['junior', 'nap'].includes(A.task().id), 'a bath at the Splash Spa');
    const gems0 = A.prof.gems;
    if (A.pet().love < loveFor(p1.sp, 1)) await A.qa({ pet: { love: loveFor(p1.sp, 1) } });
    await sleep(300);
    const g1 = A.all('grew');
    check(stageOf(A.pet()) === 1 && g1.length === 1 && g1[0].stage === 1 && g1[0].id === p1.id && g1[0].coins >= STAGE_PAY[1][0] && g1[0].coins <= Math.round(STAGE_PAY[1][0] * lvlMult(A.prof)) && A.prof.gems >= gems0, 'Mochi grew into a Junior (the interview head start helped): "grew", coins and a gem');
    check(A.task().id === 'nap' && A.seen().stage === 1, 'the guide saw it; so does everyone (' + A.me().pet + ')');

    // ----- a nap in its own bed -----
    await A.tp(-138, 8);
    await A.qa({ pet: { rest: 95 } });
    await A.send('careStart', { k: 'nap', id: p1.id, spot: '' });
    check(A.last('refused').k === 'nap' && A.last('refused').why === 'full', 'a nap for a pet that isn\'t sleepy: "full"');
    await A.qa({ pet: { rest: 40 } });
    await A.at('homeBowl'); await A.send('careStart', { k: 'nap', id: p1.id, spot: '' });
    check(A.last('refused').why === 'far', 'tucking it in from the kitchen: "far"');
    await A.tp(-138, 8);
    await A.care('nap', p1.id, '');
    check(A.pet().rest > 99 && A.task().id === 'shop', 'tucked into its own bed: rested');

    // ----- the shop -----
    await A.send('buy', { kind: 'acc', id: 'cape' });
    check(!A.prof.owned.acc.cape && A.last('broke').cur === 'coins' && A.last('broke').need === 9000 - A.prof.coins, 'a Hero Cape without the coins: "not enough"');
    const cb = A.prof.coins, mb = A.mark();
    await A.send('buy', { kind: 'acc', id: 'bow' }, 300);
    check(A.prof.owned.acc.bow === 1 && A.pet().acc === 'bow' && A.prof.coins === cb - 200 + A.sum('coins', mb) && A.prof.buys === 1 && A.seen().acc === 'bow', 'a Ribbon Bow bought (200 coins), and on Mochi for all to see');
    check(A.task().id === 'basket' && A.last('taskDone').id === 'shop' && A.last('bought').id === 'bow', 'the guide counts it');
    const cb2 = A.prof.coins;
    await A.send('buy', { kind: 'acc', id: 'bow' }); await A.send('buy', { kind: 'acc', id: 'partyhat' });
    check(A.prof.coins === cb2 && A.prof.buys === 1 && !A.prof.owned.acc.partyhat, 'not twice; and the Party Hat can\'t be bought (find the toys)');
    await A.send('petAcc', { id: p1.id, acc: 'crown' });
    check(A.pet().acc === 'bow', 'an accessory you don\'t own can\'t be worn');
    await A.send('petAcc', { id: p1.id, acc: '' });
    check(A.pet().acc === '', 'the bow taken off');
    await A.send('petAcc', { id: p1.id, acc: 'bow' });

    // ----- a treat basket -----
    await A.qa({ drops: 1 }); await sleep(300);
    const idx = String(st.drops).split(':')[1].split(',').map(Number), dleft = () => String(st.drops).split(':')[1].split(',').filter(Boolean).length;
    check(idx.length === CFG.dropN && st.dropEnd > st.now && A.had('dropsNew'), 'treat baskets: four float down about town (' + st.drops + ')');
    await A.send('drop', { i: idx[0] });
    check(dleft() === 4 && A.prof.drops === 0, 'a basket grabbed from far away: still there');
    await A.tp(DROPS[idx[0]][0], DROPS[idx[0]][1]); await A.send('drop', { i: idx[0] }, 300); await A.send('drop', { i: idx[0] });
    check(A.prof.drops === 1 && dleft() === 3 && A.task().id === 'second' && A.last('dropTaken').i === idx[0], 'a basket grabbed, once: three left');

    // ----- a second visit: new arrivals, a longer wait, a pet you can't afford, no room, a kennel taken -----
    let ahead = 1, stall2 = -1;
    for (; ahead < 200 && stall2 < 0; ahead++) stall2 = barnStock(slot0 + ahead).findIndex((id, i) => i > 0 && species(id).rar > 0 && id !== p1.sp);
    ahead--;
    await A.qa({ barn: ahead }); await sleep(200);
    const stock1 = barnStock(slot0 + ahead), sp2 = stock1[stall2], fee2 = rarityOf(sp2).fee;
    check(st.barn === slot0 + ahead && A.prof.barn.slot === st.barn && !A.prof.barn.got[0], 'new arrivals at the Rescue Center (QA: ' + ahead + ' slots on): every kennel is open again');
    await A.qa({ at: 'center' });
    check(inLot(A.me().x, A.me().z) && A.prof.visit === null && A.prof.trip === null, 'QA: at the Rescue Center (no drive)');
    await A.at('desk');
    const tCheck2 = st.now;
    await A.send('checkin', { a: [1, 1, 1] }, 300);
    const v2 = A.prof.visit;
    check(v2 && v2.slot === st.barn && Math.abs(v2.calledAt - tCheck2 - CFG.waitSecs * 1000) < 900, 'the next visit waits ' + CFG.waitSecs + ' s (not ' + CFG.waitFirst + ')');
    await A.qa({ gems: -1e9 });
    const mkW = A.mark();
    await A.send('waitSkip', {}, 300);
    const bw = A.after('broke', mkW)[0];
    check(bw && bw.cur === 'gems' && bw.need === CFG.skipGems && A.prof.visit.calledAt > st.now && A.all('called').length === 1, 'skipping the wait with no Gems: "not enough"');
    await A.qa({ gems: CFG.skipGems });
    await A.send('waitSkip', {}, 300);
    check(A.all('called').length === 2 && A.prof.gems === 0 && A.prof.visit.calledAt <= st.now, 'skipped the wait for ' + CFG.skipGems + ' Gems: called at once');
    await A.at('stall' + stall2);
    await A.qa({ coins: -1e9 });
    check(await A.no('choose', { stall: stall2 }) === 'coins:' + fee2 && A.prof.visit.stall === -1, 'a ' + species(sp2).name + ' (' + rarityOf(sp2).name + ', ' + fee2 + ' coins) with empty pockets: "coins", and how many you need');
    await A.qa({ coins: fee2 });
    await A.send('choose', { stall: stall2 }, 300);
    check(A.last('chosen').stall === stall2 && A.last('chosen').sp === sp2 && A.prof.visit.stall === stall2 && A.prof.coins === fee2, 'with the coins: chosen (nothing is paid until the interview)');
    await A.at('office');
    await A.send('interview', { a: [1, 0, 2] }, 400);
    const p2 = A.prof.pets[1], ad2 = A.last('adopted');
    check(p2 && p2.sp === sp2 && ad2.fee === fee2 && ad2.first === false && ad2.stall === stall2 && ad2.good === 1 && ad2.love === CFG.interviewLove && p2.name === species(sp2).name && p2.named === 0 && p2.id !== p1.id, 'adopted for ' + fee2 + ' coins, one good answer: ' + CFG.interviewLove + ' love; goes by "' + (p2 && p2.name) + '" until named');
    check(A.prof.pet === p2.id && A.me().veh === '' && A.prof.visit && A.prof.visit.stall === -1 && A.prof.barn.got[stall2] === 1, 'the new pet is the one at your side; the visit goes on');
    check(A.last('albumReward').n === 2 && Object.keys(A.prof.album).length === 2 && A.task().id === 'grown', 'two animals in the Album: its first reward');
    await A.send('petActive', { id: p1.id }, 300);
    await A.at('stall' + stall2);
    check(await A.no('choose', { stall: stall2 }, 300) === 'taken', 'that kennel again: "taken"');
    await A.at('stall0');
    check(await A.no('choose', { stall: 0 }) === 'room' && A.prof.visit.stall === -1, 'a third pet: no room at home ("room")');
    await A.send('buy', { kind: 'slot' });
    check(A.prof.slots === 0 && A.had('broke'), 'another room costs ' + SLOTS[1].coins + ' coins');
    await A.qa({ coins: SLOTS[1].coins }); await A.send('buy', { kind: 'slot' }, 300);
    await A.send('choose', { stall: 0 }, 300);
    check(A.prof.slots === 1 && A.last('bought').kind === 'slot' && A.last('chosen').stall === 0 && A.prof.visit.stall === 0, 'a room bought: kennel 1 can be chosen');
    await A.at('office');
    await A.send('interview', { a: [0, 0, 0] }, 400);
    const p3 = A.prof.pets[2];
    check(p3 && p3.sp === stock1[0] && p3.name === species(p3.sp).name && A.last('adopted').good === 3 && A.last('adopted').love === 3 * CFG.interviewLove && A.prof.pet === p3.id && A.prof.adopts === 3, 'the third pet comes home with you: three good answers');
    await A.send('petActive', { id: p1.id }, 300);
    await A.qa({ at: 'town' });
    check(!inLot(A.me().x, A.me().z) && A.prof.visit === null && A.prof.pet === p1.id, 'QA: back in town, the visit over');

    // ----- Grown, poorly, the vet -----
    await A.send('petActive', { id: p2.id }, 300);
    await A.send('ride', { on: true });
    check(A.prof.pet === p2.id && !A.prof.riding && A.me().veh === '' && A.last('toast').text.includes('too little'), 'riding a baby: no');
    await A.send('petActive', { id: p1.id }, 300);
    const raised0 = A.prof.raised;
    await A.qa({ pet: { stage: 3 } }); await sleep(300);
    const g3 = A.all('grew').filter((m) => m.id === p1.id).map((m) => m.stage);
    check(raised0 === 0 && stageOf(A.pet()) === 3 && g3.join() === '1,2,3' && A.pet().raised === 1 && A.prof.raised === 1 && bondOf(A.pet()) === 1, 'Mochi is Grown (Teen, then Grown): one pet raised');
    check(A.me().title === 'Pet Raiser' && A.task().id === 'ride' && A.seen().stage === 3 && A.seen().bond === 1, 'a new title, and the guide says: ride!');
    await A.qa({ pet: { needs: 50 }, sickRoll: 1 });
    check(!A.pet().sick, 'a pet whose needs are fine doesn\'t fall poorly');
    await A.qa({ pet: { food: 5 }, sickRoll: 1 });
    check(A.pet().sick === 1 && A.last('sick').id === p1.id && A.seen().mood === 'sick', 'left hungry for too long: poorly');
    await A.send('ride', { on: true });
    check(!A.prof.riding && A.last('toast').text.includes('poorly'), 'a poorly pet can\'t be ridden');
    await A.send('careStart', { k: 'vet', id: p1.id, spot: 'vetDoor' });
    check(A.last('refused').k === 'vet' && A.last('refused').why === 'far', 'the vet, from the Rescue Center\'s lot: "far"');
    await A.at('vetDoor');
    const loveV = A.pet().love;
    await A.care('vet', p1.id, 'vetDoor');
    check(A.pet().sick === 0 && A.last('cured').id === p1.id && A.pet().love >= loveV + CARE.vet.love, 'the vet made it better');
    await A.send('careStart', { k: 'vet', id: p1.id, spot: 'vetDoor' });
    check(A.last('refused').why === 'well', 'the vet has nothing to do for a pet that\'s well');
    await A.qa({ sickRoll: 1 });
    check(!A.pet().sick, 'just back from the vet, it can\'t fall poorly again at once');
    await A.qa({ pet: { needs: 95 } });
    await A.send('careStart', { k: 'feed', id: p2.id, spot: 'cafeDoor' });
    check(A.last('refused').why === 'pet', 'feeding a pet that stayed at home, from town: "pet"');

    // ----- riding, the wagon -----
    await A.send('ride', { on: true }, 300);
    check(A.prof.riding === true && A.me().veh === 'pet' && A.task().id === 'race', 'in the saddle: everyone sees you ride');
    const snaps = () => A.all('snap').length, sn0 = snaps();
    A.room.send('move', { x: A.x, y: 100, z: A.z, ry: 0, a: 2, ts: Date.now() }); await sleep(300);
    check(snaps() === sn0 + 1 && A.me().y < 41, 'a ' + species(p1.sp).name + ' doesn\'t fly: 100 studs up is refused');
    await A.send('petActive', { id: p2.id }, 300);
    check(!A.prof.riding && A.me().veh === '', 'another pet at your side: you\'re off the first');
    await A.send('petActive', { id: p1.id }, 300);
    await A.send('wagon', { on: true });
    check(A.prof.wagon === true && A.me().veh === 'wagon', 'the pet wagon');
    await A.send('ride', { on: true });
    check(A.prof.riding && !A.prof.wagon && A.me().veh === 'pet', 'out of the wagon, onto Mochi');

    // ----- the Clover Run -----
    const run = COURSES[RACE.course], minMs = RUN_LEN / CFG.vMaxCheck * 1000;
    await A.send('raceStart', {});
    check(!A.had('raceGo') && A.prof.race === null, 'starting the run from the vet\'s door: no');
    await A.at('trailGate');
    await A.send('ride', { on: false }); await A.send('raceStart', {});
    check(!A.had('raceGo'), 'at the Trail Gate on foot: no');
    await A.send('ride', { on: true }); await A.send('raceStart', {}, 300);
    check(A.all('raceGo').length === 1 && A.prof.race && A.prof.race.i === 0, 'riding, at the gate: go!');
    await A.hop(run[1][0], run[1][1], 0, 'raceRing', { k: 1 }); await sleep(150);
    check(!A.had('raceRing'), 'the second ring first: no');
    for (let k = 0; k < run.length; k++) await A.hop(run[k][0], run[k][1], 0, 'raceRing', { k });
    await sleep(300);
    check(A.all('raceRing').length === run.length - 1 && !A.had('raceDone') && A.prof.races === 0 && A.prof.race === null && A.last('toast').text.includes('too quick'), 'right round in 2 seconds: too quick to count');
    await A.at('trailGate'); await A.send('raceStart', {}, 300);
    const t0 = Date.now();
    for (let k = 0; k < run.length - 1; k++) await A.hop(run[k][0], run[k][1], 0, 'raceRing', { k });
    await sleep(Math.max(0, minMs + 400 - (Date.now() - t0)));
    const cr = A.prof.coins;
    await A.hop(run[run.length - 1][0], run[run.length - 1][1], 0, 'raceRing', { k: run.length - 1 }); await sleep(400);
    const rd = A.last('raceDone');
    check(rd && rd.ms >= minMs && rd.medal === 0 && rd.pb === true && rd.best === rd.ms && rd.gems === RACE.pay[0][1] && rd.coins > 0 && A.prof.coins >= cr + rd.coins, 'the Clover Run in ' + (rd && (rd.ms / 1000).toFixed(1)) + ' s: Gold, ' + (rd && rd.coins) + ' coins');
    check(A.prof.races === 1 && A.prof.best === rd.ms && A.prof.gold === 1 && A.prof.ti === GUIDE.length && A.me().title === 'Trail Champion', 'your best time is kept; the guide is finished; "Trail Champion"');
    await A.at('trailGate'); await A.send('raceStart', {}, 300); await A.qa({ raceAge: 70 });
    for (let k = 0; k < run.length; k++) await A.hop(run[k][0], run[k][1], 0, 'raceRing', { k });
    await sleep(300);
    const rd2 = A.last('raceDone');
    check(rd2.medal === 2 && rd2.pb === false && rd2.best === rd.ms && A.prof.races === 2 && A.prof.gold === 1, 'a slower run (70 s): Bronze, and the best time stands');
    await A.at('trailGate'); await A.send('raceStart', {}, 300);
    const onRun = !!A.prof.race;
    await A.send('ride', { on: false }, 300);
    check(onRun && A.prof.race === null, 'getting off mid-run calls it off');

    // ----- the van with a wagon, a pet under you, a warp mid-drive; a warp from the center -----
    await A.at('vanStop');
    await A.send('wagon', { on: true });
    check(A.prof.wagon === true && A.me().veh === 'wagon', 'in the pet wagon at the curb');
    await A.send('tripStart', {}, 300);
    check(A.prof.trip && A.prof.wagon === false && A.me().veh === 'van', 'into the van: the wagon is put away');
    const mkW1 = A.mark(), trips1 = A.prof.trips;
    await sleep(2100); await A.send('warp', { to: 'spawn' }, 300); A.x = SPAWN.x; A.z = SPAWN.z;
    check(A.prof.trip === null && A.me().trip === '' && A.me().veh === '' && Math.abs(A.me().x - SPAWN.x) < 0.5 && !inLot(A.me().x, A.me().z) && A.after('tripEnd', mkW1).length === 0 && A.prof.trips === trips1, 'Reset Character mid-drive: the drive is off, you\'re in your garden, nobody arrived anywhere');
    await A.at('vanStop');
    await A.send('ride', { on: true }, 300);
    check(A.prof.riding && A.me().veh === 'pet', 'on Mochi at the curb');
    await A.send('tripStart', {}, 300);
    check(A.prof.trip && !A.prof.riding && A.prof.pet === p1.id && A.me().veh === 'van', 'into the van with your pet: you hop off, it comes along');
    await A.send('tripSkip', { token: 'qa' }, 400);
    A.x = ARRIVE.center.x; A.z = ARRIVE.center.z;
    check(A.prof.trip === null && inLot(A.me().x, A.me().z) && A.prof.trips === trips1 + 1, 'a (QA) rewarded ad skips the drive');
    await A.at('desk'); await A.send('checkin', { a: [0, 1, 2] }, 300);
    check(A.prof.visit && A.prof.visit.calledAt > st.now, 'checked in again');
    await sleep(600); await A.send('warp', { to: 'home' }, 300); A.x = SPOTS.homeDoor.x; A.z = SPOTS.homeDoor.z - 4;
    check(A.prof.visit === null && !inLot(A.me().x, A.me().z) && await A.no('choose', { stall: 0 }) === 'order', 'Reset Character at the Rescue Center: back in town, the visit is over');

    // ----- flying -----
    await A.qa({ give: 'owl', name: 'Hoot' });
    const owl = A.prof.pets.find((x) => x.sp === 'owl');
    await A.send('petActive', { id: owl.id }, 300); await A.qa({ pet: { stage: 3 } }); await A.send('ride', { on: true }, 300);
    const sn1 = snaps();
    A.room.send('move', { x: A.x, y: 100, z: A.z, ry: 0, a: 2, ts: Date.now() }); await sleep(300);
    check(A.prof.riding && snaps() === sn1 && Math.abs(A.me().y - 100) < 1 && A.prof.raised === 2, 'on a Barn Owl you fly');
    await A.send('ride', { on: false });
    A.room.send('move', { x: A.x, y: 70, z: A.z, ry: 0, a: 2, ts: Date.now() }); await sleep(300);
    check(!A.prof.riding && snaps() === sn1 && Math.abs(A.me().y - 70) < 1, 'getting off up in the air: you come down without being snapped about');
    A.room.send('move', { x: A.x, y: 0, z: A.z, ry: 0, a: 0, ts: Date.now() });
    await A.send('petActive', { id: p1.id }, 300);

    // ----- the hidden things -----
    const hc = A.prof.coins;
    await A.send('find', { h: 'toys', k: 0 });
    check(!A.prof.hunts.toys[0], 'a squeaky toy "found" from across town: nothing');
    const top = HUNT_POS.paws[0];
    await A.tp(top[0], top[2], 0); await A.send('find', { h: 'paws', k: 0 });
    check(!A.prof.hunts.paws[0], 'the hilltop pawprint from the foot of the hill: nothing');
    await A.tp(top[0], top[2], top[1]); await A.send('find', { h: 'paws', k: 0 }); await A.send('find', { h: 'paws', k: 0 });
    check(A.prof.hunts.paws[0] === 1 && A.prof.finds === 1 && A.prof.coins > hc && A.last('found').n === 1 && A.last('found').of === HUNTS.paws.n, 'up on Breezy Hill: a golden pawprint, once');
    for (const h of ['toys', 'chicks', 'paws']) for (let k = 0; k < HUNT_POS[h].length; k++) await A.hop(HUNT_POS[h][k][0], HUNT_POS[h][k][2], HUNT_POS[h][k][1], 'find', { h, k });
    await sleep(400);
    check(A.prof.huntDone.toys && A.prof.owned.acc.partyhat === 1, 'all ' + HUNTS.toys.n + ' squeaky toys: the Party Hat');
    check(A.prof.huntDone.chicks && A.prof.owned.trails.rainbow === 1 && TRAILS[A.prof.trail].id === 'rainbow' && A.me().trail === A.prof.trail, 'all ' + HUNTS.chicks.n + ' chicks: the Rainbow Trail, on');
    check(A.prof.huntDone.paws && A.prof.owned.saddle.gold === 1 && A.prof.saddle === 'gold' && A.all('huntDone').length === 3 && A.prof.finds === 24, 'all ' + HUNTS.paws.n + ' pawprints: the Golden Saddle, on');

    // ----- jobs -----
    await A.send('petActive', { id: 0 }, 300); await A.send('jobStart', { id: 'walker' });
    check(!A.prof.shift, 'Pet Walker with no pet at your side: no');
    await A.send('petActive', { id: p1.id }, 300); await A.send('jobStart', { id: 'walker' }, 300);
    const sh = () => A.prof.shift;
    check(sh() && sh().id === 'walker' && sh().steps.length === 5 && A.me().job === 'walker', 'Pet Walker: five markers in Clover Park');
    await A.at('vanStop');
    check(await A.no('tripStart', {}) === 'busy' && A.prof.trip === null, 'into the van in the middle of a shift: "busy"');
    await A.at('vetDoor'); await A.send('jobPt', { i: 0 });
    check(sh().i === 0, 'a marker ticked off from the vet\'s door: nothing');
    const jc = A.prof.coins, payW = jobPay(job('walker'), 0, A.prof);
    for (let i = 0; i < 5; i++) { const q = JOB_POINTS.walk[sh().steps[i].k]; await A.tp(q[0], q[1]); await A.send('jobPt', { i }); }
    await sleep(300);
    check(!sh() && A.prof.jobs.walker === 1 && A.prof.shifts === 1 && A.prof.coins - jc >= 5 * payW && A.last('shiftDone').id === 'walker' && A.me().job === '', 'five markers walked: the shift done and paid (' + (A.prof.coins - jc) + ' coins)');
    await A.send('jobStart', { id: 'guide' });
    check(!sh() && A.prof.lvl < 14 && A.last('toast').text.includes('Level 14'), 'Trail Guide at Level ' + A.prof.lvl + ': it opens at 14');
    await A.qa({ lvl: 14 });
    check(A.prof.lvl === 14 && A.me().lvl === 14, 'QA: Level 14');
    await A.send('petActive', { id: p2.id }, 300); await A.send('jobStart', { id: 'guide' });
    check(!sh(), 'Trail Guide with a baby: it needs a Grown pet');
    await A.send('petActive', { id: p1.id }, 300); await A.send('jobStart', { id: 'guide' }, 300);
    const lk = JOB_POINTS.trail[sh().steps[0].k];
    await A.tp(lk[0], lk[1]); await A.send('jobPt', { i: 0 });
    check(sh().i === 0, 'at the lookout on foot: ride there');
    await A.send('ride', { on: true }); await A.send('jobPt', { i: 0 }, 300);
    check(sh().i === 1, 'ridden to the lookout: counted');
    await A.send('ride', { on: false });
    // a delivery: the parcel first, then the door
    await A.send('jobStart', { id: 'parcel' }, 300);
    check(sh().id === 'parcel' && sh().steps.length === 6 && sh().steps[0].b === 1 && A.me().item === '', 'Treat Delivery: three parcels, a trip to The Treat Jar for each');
    const door = JOB_POINTS.doors[sh().steps[1].k];
    await A.tp(door[0], door[1]); await A.send('jobPt', { i: 0 }); await A.send('jobPt', { i: 1 });
    check(sh().i === 0, 'at the door with no parcel: nothing');
    await A.at('storeDoor'); await A.send('jobPt', { i: 0 }, 300);
    check(sh().i === 1 && sh().has === true && A.me().item === 'parcel', 'the parcel picked up: everyone sees you carry it');
    await A.tp(door[0], door[1]); await A.send('jobPt', { i: 1 }, 300);
    check(sh().i === 2 && A.me().item === '', 'delivered');
    // a "work" job: done too fast is refused
    await A.send('jobStart', { id: 'stable' }, 300);
    await A.at(sh().steps[0].s);
    await A.send('jobUse', {}); await A.send('jobPt', { i: 0 });
    check(sh().i === 0, 'a bowl filled in no time: refused');
    await A.send('jobUse', {}); await sleep(job('stable').secs * 1000 * CFG.useSlack + 200); await A.send('jobPt', { i: 0 }, 300);
    check(sh().i === 1, 'a bowl filled properly: counted');
    await A.send('jobQuit', {});
    check(!sh(), 'quitting the shift');

    // ----- more of the shop: saddles, trails, the Growth Treat, x2 -----
    await A.send('equip', { kind: 'saddle', id: 'star' }); await A.send('equip', { kind: 'trail', id: 'stars' });
    check(A.prof.saddle === 'gold' && TRAILS[A.prof.trail].id === 'rainbow', 'a saddle and a trail you don\'t own can\'t be put on');
    await A.qa({ coins: 1200 }); const cs = A.prof.coins;
    await A.send('buy', { kind: 'saddle', id: 'leather' }, 300);
    check(A.prof.owned.saddle.leather === 1 && A.prof.saddle === 'leather' && A.prof.coins === cs - 1200, 'the Leather Saddle bought and on');
    await A.send('equip', { kind: 'saddle', id: 'gold' }); await A.send('equip', { kind: 'trail', id: 'none' }); await A.send('equip', { kind: 'tool', id: '' });
    check(A.prof.saddle === 'gold' && A.prof.trail === 0 && A.prof.tool === '' && A.me().tool === '', 'the Golden Saddle back on, the trail off, the ball put away');
    const f0 = A.prof.fetches;
    await A.send('fetch', { id: p1.id, d: 20 });
    check(A.prof.fetches === f0, 'no fetch without the ball in your hands');
    await A.send('equip', { kind: 'tool', id: 'ball' });
    await A.qa({ gems: -1e9 }); await A.send('buy', { kind: 'treat', id: p2.id });
    check(A.last('broke').cur === 'gems' && A.last('broke').need === CFG.treatGems, 'a Growth Treat without the gems: "not enough"');
    await A.qa({ gems: CFG.treatGems + CFG.x2Gems }); const l2 = A.pet(p2.id).love, mt = A.mark();
    await A.send('buy', { kind: 'treat', id: p2.id }, 300);
    check(A.pet(p2.id).love === l2 + CFG.treatLove && A.prof.gems === CFG.x2Gems + A.sum('gems', mt) && A.last('bought').kind === 'treat', 'a Growth Treat (' + CFG.treatGems + ' gems) for the pet at home: +' + CFG.treatLove + ' love');
    const l3 = A.pet(p3.id).love;
    await A.send('adtreat', { token: 'qa', id: p3.id }, 400); await A.send('adtreat', { token: 'qa', id: p3.id }, 300);
    check(A.pet(p3.id).love === l3 + CFG.treatLove && A.prof.treatAt > 0 && A.last('toast').text.includes('next free treat'), 'the rewarded treat (QA token): once, then a wait');
    const gx = A.prof.gems;
    await A.send('x2', {}, 300);
    check(A.prof.gems === gx - CFG.x2Gems && A.prof.x2Until > st.now + (CFG.x2Mins - 1) * 60000, 'x2 Coins bought with gems');
    await A.send('adx2', { token: 'qa' }, 400);
    check(A.prof.x2Until > st.now + (CFG.x2Mins + CFG.adX2Mins - 1) * 60000, 'and more of it for a rewarded ad (QA token)');

    // ----- codes, the daily reward, a free gift -----
    const code = Object.keys(CODES)[0];
    await A.send('code', { code: code.toLowerCase() }); await A.send('code', { code }); await A.send('code', { code: 'constructor' });
    const codeMsgs = A.all('code').map((m) => m.ok), paid = A.all('coins').filter((m) => !m.why).pop();
    check(codeMsgs.join() === 'true,false,false' && paid.n === Math.round(CODES[code].coins * lvlMult(A.prof) * 2), 'a code works once (any case), and pays double under x2 (' + paid.n + ')');
    const d0 = A.prof.coins;
    await A.send('daily', {}); await A.send('daily', {});
    check(A.prof.daily.streak === 1 && A.prof.coins > d0, 'the daily reward, once a day');
    await A.send('gift', { i: GIFTS.length - 1 });
    check(!A.prof.gifts[GIFTS.length - 1], 'the ' + GIFTS[GIFTS.length - 1].min + '-minute gift a few minutes in: no');

    // ----- moves -----
    const sn2 = snaps();
    A.room.send('move', { x: A.x + 200, y: 0, z: A.z, ry: 0, a: 1, ts: Date.now() }); await sleep(400);
    check(snaps() > sn2, 'a jump of 200 studs: snapped back');
    await A.tp(200, 200); const sn3 = snaps();
    await A.send('warp', { to: 'spawn' }, 100); A.x = SPAWN.x; A.z = SPAWN.z;
    A.room.send('move', { x: SPAWN.x, y: 0, z: SPAWN.z, ry: 0, a: 0, ts: Date.now() }); await sleep(300);
    check(snaps() === sn3 && Math.abs(A.me().x - SPAWN.x) < 0.5, 'Reset Character (warp): home to your garden from the far corner');

    // ----- two players -----
    const B = await player('Ben');
    await sleep(300);
    check(st.players.size === 2 && B.room.state.players.size === 2, 'two players in town see each other');
    const bd = B.last('boards');
    check(bd && bd.raised[0].n === 'Ann' && bd.raised[0].v === 2 && bd.trail[0].v === rd.ms && bd.album[0].v === Object.keys(A.prof.album).length && bd.coins[0].v === A.prof.coinsAll, 'the town\'s boards: Ann leads pets raised, the Album, coins and the Clover Run');
    await B.walk(B.x + 10, B.z); await sleep(300);
    const seenB = () => st.players.get(B.room.sessionId), seenA = () => B.room.state.players.get(A.room.sessionId);
    check(seenB() && Math.abs(seenB().x - B.x) < 0.5 && seenB().pet === '', 'Ann sees Ben walk, with no pet yet');
    const ua = unpackPet(seenA().pet);
    check(ua && ua.sp === p1.sp && ua.stage === 3 && ua.name === 'Mochi' && ua.acc === 'bow' && ua.bond >= 1 && seenA().lvl === A.prof.lvl && seenA().title === 'Trail Champion', 'Ben sees Ann\'s pet (' + seenA().pet + '), her level and title');
    await B.send('jobStart', { id: 'stable' });
    check(!B.prof.shift && B.last('toast').text.includes('Level 2'), 'Stable Hand at Level 1: it opens at 2');
    // Ben's drive out, on the van's own clock: everyone sees it, nothing skips it
    await B.walk(SPOTS.vanStop.x, SPOTS.vanStop.z);
    await B.send('tripStart', {}, 300);
    const goBen = B.last('tripGo');
    check(goBen && goBen.dir === 'out' && seenB().veh === 'van' && seenB().trip === 'out:' + goBen.at && A.room.state.players.get(B.room.sessionId).trip === seenB().trip, 'Ben sets off in his van: Ann sees it ("' + seenB().trip + '")');
    await A.send('emote', { id: 'wave' }); await A.send('chat', { text: '  hello   Ben ' });
    A.room.send('throw', { x: A.x, y: 3, z: A.z, dx: 10, dy: 5, dz: 500 }); await sleep(300);
    check(B.last('emote').s === A.room.sessionId && B.last('chat').text === 'hello Ben' && A.last('chat').name === 'Ann' && B.last('ball').dz === 90 && !A.had('ball'), 'an emote, a chat line and a thrown ball reach the other player (even on the road)');
    check(!B.had('tripEnd') && B.prof.trip && B.prof.trips === 0, 'a few seconds into the drive: still on the road');
    await sleep(Math.max(0, goBen.until - st.now) + 700);
    const teBen = B.last('tripEnd');
    B.x = ARRIVE.center.x; B.z = ARRIVE.center.z;
    check(teBen && teBen.dir === 'out' && teBen.skipped === false && B.prof.trip === null && B.prof.trips === 1 && B.prof.ti === 1 && B.prof.gems === 0, 'the van pulls up by itself on time (' + ROUTES.out.total.toFixed(1) + ' s): Ben is at the Rescue Center, no Gems paid');
    check(inLot(seenB().x, seenB().z) && seenB().veh === '' && seenB().trip === '' && Math.abs(seenB().x - ARRIVE.center.x) < 0.5, 'Ann sees him step out of the van');
    await B.at('desk'); await B.send('checkin', { a: [0, 1, 2] }, 300);
    check(B.prof.visit && B.prof.visit.stall === -1 && B.prof.ti === 2 && !B.had('called'), 'Ben checks in');
    await B.qa({ call: 1 });
    check(B.all('called').length === 1 && B.prof.visit.calledAt <= st.now, 'QA: called now');
    await B.at('stall0'); await B.send('choose', { stall: 0 }, 300);
    await B.at('office'); await B.send('interview', { a: [0, 0, 0] }, 400);
    const pb = B.prof.pets[0];
    check(pb && B.prof.ti === 3 && B.all('adopted').length === 1 && seenB().pet === [pb.sp, 0, species(pb.sp).name, '', 'happy', 0].join('|'), 'Ben adopts: the guide says drive home; Ann sees ' + seenB().pet);
    await B.send('petRehome', { id: pb.id });
    check(B.prof.pets.length === 1 && B.last('toast').text.includes('only pet'), 'your only pet can\'t be rehomed');
    await B.qa({ pet: { stage: 3 } }); await sleep(300);
    const ch = A.last('cheer');
    check(ch && ch.s === B.room.sessionId && ch.name === species(pb.sp).name && ch.sp === pb.sp && ch.stage === 3 && !B.had('cheer') && A.all('cheer').length === 1, 'Ben\'s pet grows up: the town cheers (once, for Grown)');

    // ----- a player who has been before: the first steps are done the moment they come up; a warp ends the visit -----
    const D = await player('Dee');
    await D.qa({ give: 'owl', name: 'Hoot' });
    check(D.prof.ti === 4 && D.task().id === 'home' && D.all('taskDone').map((m) => m.id).join() === 'drive,checkin,adopt,drivehome', 'with a pet already: the drive, the check-in, the adoption and the drive home are all done at once; on to showing it round');
    await D.qa({ at: 'center' });
    check(inLot(D.me().x, D.me().z) && D.prof.ti === 4, 'QA: at the Rescue Center');
    await D.at('desk'); await D.send('checkin', { a: [1, 1, 1] }, 300);
    check(D.prof.visit && D.prof.visit.calledAt > st.now, 'checked in again');
    const mkD = D.mark();
    await D.send('warp', { to: 'home' }, 300);
    check(D.prof.visit === null && !inLot(D.me().x, D.me().z) && Math.abs(D.me().z - (SPOTS.homeDoor.z - 4)) < 0.5 && D.after('called', mkD).length === 0, 'Reset Character at the Rescue Center: home to town, the visit is over');
    D.x = SPOTS.homeDoor.x; D.z = SPOTS.homeDoor.z - 4;
    check(await D.no('choose', { stall: 0 }) === 'order' && await D.no('checkin', { a: [0, 0, 0] }) === 'far', 'and the kennels are shut, the desk far');
    await D.room.leave();

    // ----- needs, happy love, the Zoomies -----
    await A.at('partyRing');
    await A.qa({ pet: { needs: 100 } }); await A.qa({ pet: { id: p2.id, needs: 100 } });
    const lz = A.pet().love, zc = A.all('coins').filter((m) => m.why === 'Zoomies!').length;
    await A.qa({ zoomies: 1 }); await sleep(300);
    check(A.last('zoomies').on === true && B.last('zoomies').on === true && st.partyEnd > st.now && st.partyEnd === A.last('zoomies').end && st.partyAt > st.partyEnd, 'Zoomies! (QA) Everyone hears, and the room says when it ends and when the next is');
    await sleep(6200);
    const za = A.all('coins').filter((m) => m.why === 'Zoomies!');
    check(za.length > zc && za[0].n === Math.round(CFG.partyCoins * lvlMult(A.prof) * 2) && A.pet().love >= lz + CFG.partyLove + CFG.happyLove && A.prof.zoomies === 1, 'in the ring with your pet: love and coins every 5 s, and a party joined');
    check(!B.all('coins').some((m) => m.why === 'Zoomies!') && B.prof.zoomies === 0, 'Ben, over at the Rescue Center: nothing');
    check(A.pet().food < 99.5 && A.pet(p2.id).food > A.pet().food && A.pet(p2.id).food < 100, 'needs run down by the second: the pet at your side (' + A.pet().food + ') faster than one at home (' + A.pet(p2.id).food + ')');
    await A.qa({ zoomies: -1 }); await sleep(300);
    check(A.last('zoomies').on === false && st.partyEnd === 0, 'the Zoomies ends');
    await A.qa({ pet: { food: 20 } });
    check(A.seen().mood === 'hungry', 'a hungry pet shows it to everyone');
    await A.qa({ pet: { needs: 100 } }); await A.qa({ pet: { id: p2.id, food: 12, fun: 100, clean: 100, rest: 100 } });
    await A.qa({ offline: 99999 });
    // (a second or two of the ordinary running down may have gone by since)
    const about = (v, x) => v <= x && v > x - 1;
    check(about(A.pet().food, 30) && about(A.pet().rest, 30) && about(A.pet(p2.id).food, 12) && about(A.pet(p2.id).clean, 30), 'two hours away: needs down to 30, never lower (and what was lower stays)');

    // ----- goodbye to a pet; the same player twice; saves -----
    const rc = A.prof.coins, n3 = A.prof.pets.length;
    await A.send('petRehome', { id: p3.id }, 300);
    check(A.prof.pets.length === n3 - 1 && !A.pet(p3.id) && A.last('rehomed').id === p3.id && A.prof.coins === rc + A.last('rehomed').coins && A.prof.album[p3.sp] >= 1, 'a pet rehomed: a few coins, and it stays in the Album');
    check(A.all('xp').some((m) => m.up) && A.all('coins').some((m) => /^Level \d+!$/.test(m.why)) && A.all('unlock').some((m) => m.kind === 'job' && m.id === 'stable'), 'levelling up paid along the way, and opened jobs ("unlock")');
    const before = JSON.parse(JSON.stringify(A.prof));
    const A2 = await player('Ann', { uid: A.uid });
    // (the profile sent on joining carries a fresh signed save)
    const save = A2.save, snapshot = JSON.parse(JSON.stringify(A2.prof));
    await sleep(300);
    check(A.left === 4000 && snapshot.pets.length === before.pets.length && snapshot.coins === before.coins && snapshot.best === rd.ms && !snapshot.riding && typeof save === 'string', 'the same player in another tab: the first one leaves, the pets are all there');
    const C = await player('Cat', { save });
    check(C.prof.pets.length === 0 && C.prof.coins === 0, 'someone else\'s signed save is no use to you');
    await A2.room.leave(); await B.room.leave(); await C.room.leave();
    await stopServer();
    await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'paw-run-')));
    const A3 = await player('Ann', { uid: A.uid, save });
    check(A3.prof.pets.length === snapshot.pets.length && A3.prof.pets[0].name === 'Mochi' && A3.prof.coins === snapshot.coins && A3.prof.raised === 2 && A3.prof.best === rd.ms && A3.prof.huntDone.paws === 1 && A3.prof.saddle === 'gold', 'a server that lost everything restores your signed save: pets, coins, records');
    const A4 = await player('Ann', { uid: 'x' + A.uid, save: save.slice(0, -3) + 'abc' });
    check(A4.prof.pets.length === 0, 'an edited save is thrown away');
    await A3.room.leave(); await A4.room.leave();
} catch (e) { console.error(e); bad++; } finally { await stopServer(); }
console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} passed`);
process.exit(bad ? 1 : 0);
