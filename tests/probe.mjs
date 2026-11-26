// A quick look at a running server: join, read the profile, walk to the Rescue Van at the curb, ride it out to the Sunny Hills Rescue Center,
// check in at the desk, wait to be called, choose the first kennel's animal, answer Basil's interview, ride home, put its bed down, name it,
// fill its bowl, and see the guide move on at every step.
// node tests/probe.mjs [port] [skip]   (3247: the local game. "skip": the drives and the wait are skipped with the QA token, which only works on
// a server started with QA=1; without it the drives take their 40 s or so each. The QA lines at the end also need QA=1.)
import { Client } from '@colyseus/sdk';
import { SPOTS, ROUTES } from '../shared/town.js';
import { GUIDE, CARE, CFG, barnStock, species, stageOf, moodOf, STAGES } from '../shared/config.js';

const port = +process.argv[2] || 3247, skip = process.argv.includes('skip');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const c = new Client('ws://localhost:' + port);
const room = await c.joinOrCreate('town', { name: 'Probe', uid: 'probe' + Date.now() });
let prof = null;
room.onMessage('profile', (m) => { prof = m; });
room.onMessage('*', (t, m) => { if (!['profile', 'boards', 'pong'].includes(t)) console.log('  <', t, JSON.stringify(m).slice(0, 150)); });
await sleep(600);
const task = () => (GUIDE[prof.ti] ? GUIDE[prof.ti].id : 'all done');
const pet = () => prof.pets.find((x) => x.id === prof.pet);
const line = (what) => console.log(what + ':', 'task', task(), '| coins', prof.coins, '| level', prof.lvl, '| pets', prof.pets.map((x) => `${x.name} the ${species(x.sp).name} (${STAGES[stageOf(x)]}, ${moodOf(x)}, love ${x.love}, food ${Math.round(x.food)})`).join(', ') || 'none');
line('joined');
console.log('the Rescue Center has', barnStock(room.state.barn).map((id) => species(id).name).join(', '));
// walking in steps a real player could make
let px = room.state.players.get(room.sessionId).x, pz = room.state.players.get(room.sessionId).z;
async function walkTo(x, z) {
    while (Math.hypot(x - px, z - pz) > 1) {
        const d = Math.hypot(x - px, z - pz), k = Math.min(1, 2.4 / d);
        px += (x - px) * k; pz += (z - pz) * k;
        room.send('move', { x: px, y: 0, z: pz, ry: 0, a: 1, ts: Date.now() });
        await sleep(100);
    }
}
// a drive: in the van, the road taking its time (or skipped with the QA token); you're standing at the other end after it
let arrived = null;
room.onMessage('tripEnd', (m) => { arrived = m; });
async function drive(dir) {
    arrived = null;
    room.send('tripStart', {}); await sleep(300);
    if (!prof.trip) throw new Error('the van did not go: ' + task());
    console.log('  in the van, ' + dir + ': ' + (ROUTES[dir].total).toFixed(1) + ' s' + (skip ? ' (skipped)' : ''));
    if (skip) room.send('tripSkip', { token: 'qa' });
    for (let i = 0; i < 400 && !arrived; i++) await sleep(250);
    if (!arrived) throw new Error('the van never arrived');
    px = arrived.x; pz = arrived.z;
    await sleep(300);
}
await walkTo(SPOTS.vanStop.x, SPOTS.vanStop.z);
await drive('out');
line('at the Rescue Center');
await walkTo(SPOTS.desk.x, SPOTS.desk.z - 3);
room.send('checkin', { a: [0, 1, 2] }); await sleep(400);
line('checked in');
let called = false;
room.onMessage('called', () => { called = true; });
if (skip) room.send('waitSkip', { token: 'qa' });
for (let i = 0; i < 200 && !called; i++) await sleep(250);
console.log('  called:', called);
await walkTo(SPOTS.stall0.x, SPOTS.stall0.z + 2);
room.send('choose', { stall: 0 }); await sleep(400);
await walkTo(SPOTS.office.x, SPOTS.office.z);
room.send('interview', { a: [0, 0, 0] }); await sleep(400);
line('adopted');
await walkTo(SPOTS.vanBay.x, SPOTS.vanBay.z);
await drive('back');
line('home from the Rescue Center');
await walkTo(SPOTS.homeDoor.x, SPOTS.homeDoor.z);
room.send('tdone', { id: 'home' }); await sleep(300);
await walkTo(SPOTS.homeDoor.x, 2); await walkTo(SPOTS.petRoom.x, SPOTS.petRoom.z);
room.send('petBed', { id: prof.pet, x: SPOTS.petRoom.x, z: SPOTS.petRoom.z, r: 0 }); await sleep(300);
line('bed down');
room.send('petName', { id: prof.pet, name: 'Pebble' }); await sleep(300);
line('named');
await walkTo(SPOTS.homeBowl.x + 3, SPOTS.homeBowl.z - 2);
room.send('careStart', { k: 'feed', id: prof.pet, spot: 'homeBowl' });
await sleep(CARE.feed.secs * 1000);
room.send('careDone', { k: 'feed', id: prof.pet }); await sleep(400);
line('fed');
room.send('careStart', { k: 'cuddle', id: prof.pet, spot: '' });
await sleep(CARE.cuddle.secs * 1000);
room.send('careDone', { k: 'cuddle', id: prof.pet }); await sleep(400);
line('cuddled');
await sleep(CFG.happyEvery * 1000);
line('a few seconds on');
// QA=1 only: grown up in one go, and on its back
room.send('qa', { pet: { stage: 3 } }); await sleep(400);
room.send('ride', { on: true }); await sleep(400);
console.log('QA: stage', pet() && STAGES[stageOf(pet())], '| riding', prof.riding, '| seen as', JSON.stringify(room.state.players.get(room.sessionId).pet), 'on', JSON.stringify(room.state.players.get(room.sessionId).veh));
await room.leave();
process.exit(0);
