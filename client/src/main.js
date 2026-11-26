import { Client } from '@colyseus/sdk';
import { T, V3, $, canvas, scene, camera, sun, renderer, updateSky, SUN_DIRECTION, GPU_NAME, setDayPhase, updateEffects, floatText, setFloatCap, billboard, VIEW } from './engine.js';
import { S, actions, net, prof } from './state.js';
import { CU, setEpoch, rel } from './clock.js';
import { initAudio, resumeAudio, audioAway, audioDebug, loopLevels, startMusic, sfx, setVolume, audioSuspended, setMusicMode, setMusicNight, playAsmr, prerenderMusic, allowLiveMusic, musicLite, petVoice } from './audio.js';
import { buildAsmr, adoptAsmr } from './asmr.js';
import * as BX from './bloxity.js';
import { createAvatar, loadBase, packAvatar } from './avatar.js';
import { pad, pollGamepad, onGamepadConnection } from './gamepad.js';
import { padNav } from './padnav.js';
import * as FX from './fx.js';
import { render, updateFx, setQuality, getQuality, autoQualityAllowed, shadowDue, setResScale, getResScale, fxWarmGroup, fxShowAll, updateAmbient, setSpeedLines, confetti, screenConfetti } from './fx.js';
import { buildTown, makeWorld, solidsNear, insideOf, setInside, setBoards, setHunts, setGate, setKennelDoor, floorY, townBoxes, ARRIVALS_BOARD } from './world.js';
import { TownProps, Hunts, Drops, Guide, Balls, makeBed, makeBowl, makeVehicle, makeHeld, BathBubbles, BED_H, SEATS } from './props.js';
import { createPet, preloadPets, petWarmGroup, petSize } from './pets.js';
import { createVan } from './van.js';
import * as SH from './shadows.js';
import { Char, pumpAvatars, avatarsPending } from './chars.js';
import { Track, pingSend, onPong, pingEvery } from './smooth.js';
import * as UI from './ui.js';
import * as CF from '../../shared/config.js';
import * as TW from '../../shared/town.js';
import { newBody, stepBody } from '../../shared/physics.js';
const { CFG, GUIDE, titleOf, fmt, clamp, clock, dayPhase, nightK, JOBS, HUNTS, CARE, MOODS, moodOf, stageOf, bondOf, GROWN, species, SPECIES, rideSpeed, unpackPet, barnStock, barnLeft, adoptFee, slotsOf, dailyStatus, RACE, levelOf, CENTER_NAME, CHECKIN, CHECKIN_DONE, INTERVIEW, INTERVIEW_DONE } = CF;
const { SPAWN, SPOTS, COURSES, STALLS, JOB_POINTS, HOME, PET_ROOM, CENTER, KEEPER, COUNSELOR, VAN_HOME, VAN_BAY, ARRIVE, BED_GAP, bedOk, inHome, inLot, vanPose, RING_R } = TW;
const { toast, bigText, popup, openPanel, closeTop, anyPopup, updateHud } = UI;

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
function storageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function storageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pause = () => new Promise((r) => setTimeout(r, 0));
const RND = Math.random;
const lerpA = (a, b2, k) => { let d = (b2 - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
const GREEN = '#58b46a', GOLD = '#f6c544', CORAL = '#ee7d68', SKY = '#5aa6e0';
// the cottage's floor (its boards and the pet room's rug are drawn a little above the ground feet stand on)
const HOME_FLOOR = 0.2;

// =====================================================================================
// The town and what moves in it
// =====================================================================================
let props = null, hunts = null, drops = null, guide = null, balls = null, bubbles = null, careBowl = null;
let boards = null;

// =====================================================================================
// You: the shared physics on your screen, every frame
// =====================================================================================
const P = {
    b: newBody(SPAWN.x, 0, SPAWN.z), facing: SPAWN.ry, moving: false, world: makeWorld(), jumpPress: -9, minVy: 0, sndT: -9,
    vx: SPAWN.x, vy: 0, vz: SPAWN.z, snaps: 0, sprint: false, auto: null, frozen: false, flyVy: 0,
    // what you're doing on the spot (a care action, a job's work): { kind, t, dur, ... } or null
    act: null, inside: '', distAcc: 0, exit: null,
};
let me = null, localAvatarReq = 0;
function buildMe() {
    if (me) me.dispose();
    me = new Char({ name: S.name, title: titleOf(S) });
    setupLocalAvatar();
}
async function setupLocalAvatar() {
    const req = ++localAvatarReq;
    const a = await createAvatar(BX.currentAvatar(), BX.getSkinTextureUrl());
    if (!a) return;
    if (req !== localAvatarReq || !me) { a.dispose(); return; }
    me.wear(a);
}
function syncMyAvatar() {
    const av = BX.currentAvatar();
    if (me && me.blox && av) { me.blox.setProportions(av.proportions); me.blox.setEquipped(av, BX.getSkinTextureUrl()); }
    net.send('avatar', { av: packAvatar(av) });
}
function teleport(x, y, z, yaw) {
    const b = P.b;
    b.x = x; b.y = y || 0; b.z = z; b.vx = b.vy = b.vz = 0; b.onGround = true; P.flyVy = 0;
    camSnap = true;
    P.world.at(x, z);
    if (me && me.trail) me.trail.reset();
    if (yaw !== undefined) { P.facing = yaw; cam.yaw = yaw + Math.PI; }
    sendMove(true);
}
function myLabel() { if (me) me.setLabel(S.name, titleOf(S)); }

// =====================================================================================
// Your pets: the one at your side, the ones at home on their beds
// =====================================================================================
const myPets = new Map();          // id -> { id, pet (pets.js), d (the profile's record), key, bed (its mesh), bedKey, mode, idx, fetch }
const petCtx = { x: 0, y: 0, z: 0, ry: 0, speed: 0, air: false, vy: 0, ground: null };
// the ground under one of your pets: the lie of the land, or what you're standing on when that's higher (the pier, a porch)
petCtx.ground = (x, z) => {
    const g = floorY(x, z), b = P.b;
    if (P.inside === 'home') return HOME_FLOOR;
    return b.onGround && b.y > g + 0.4 && Math.abs(x - b.x) + Math.abs(z - b.z) < 14 ? b.y : g;
};
let adoptFrom = null;
const activeEntry = () => (S.pet ? myPets.get(S.pet) : null) || null;
function syncMyPets() {
    const list = S.pets || [];
    for (let i = 0; i < list.length; i++) {
        const d = list[i], st = stageOf(d), mood = moodOf(d), bond = bondOf(d), key = d.sp + '|' + st + '|' + d.name + '|' + (d.acc || '') + '|' + mood + '|' + bond;
        let e = myPets.get(d.id);
        if (!e) {
            e = { id: d.id, pet: createPet({ sp: d.sp, stage: st, name: d.name, acc: d.acc || '', mood, bond, mine: true }), d, key, bed: null, bedKey: '', mode: '', idx: i, fetch: null };
            scene.add(e.pet.root);
            myPets.set(d.id, e);
            // just adopted: it starts by your side at the counselor's office
            if (adoptFrom && adoptFrom.id === d.id) { e.pet.place(adoptFrom.x, adoptFrom.y, adoptFrom.z, 0); e.pet.emote('joy'); adoptFrom = null; }
        } else if (key !== e.key) { e.key = key; e.pet.setDesc({ stage: st, name: d.name, acc: d.acc || '', mood, bond }); }
        e.d = d; e.idx = i;
        const bk = d.bed ? d.bed.x + ',' + d.bed.z + ',' + d.bed.r : '';
        if (bk !== e.bedKey) {
            e.bedKey = bk;
            if (!d.bed) { if (e.bed) { scene.remove(e.bed); e.bed = null; } }
            else { if (!e.bed) { e.bed = makeBed(d.id - 1); scene.add(e.bed); } e.bed.position.set(d.bed.x, HOME_FLOOR - 0.04, d.bed.z); e.bed.rotation.y = d.bed.r || 0; }
            if (e.mode.startsWith('bed') || e.mode === 'rug') e.mode = 'redo';
        }
    }
    for (const [id, e] of myPets) if (!list.some((d) => d.id === id)) { e.pet.dispose(); if (e.bed) scene.remove(e.bed); myPets.delete(id); }
}
// a pet in the van: 'carry' puts it at the seat's place in the van's own frame, following the van (van.ctx)
const PET_SEAT = -0.5;
const petInVan = (pet, sd) => pet.setMode('carry', { x: sd.x, y: sd.y + PET_SEAT, z: sd.z, ry: sd.ry || 0, fit: sd.fit });
// what each of your pets is doing: with you (following, ridden, in the wagon's basket, in the van), or at home on its bed (asleep when it's tired
// or it's night; a pet without a bed waits on the pet room's rug)
let nightNow = 0;
function applyMode(e) {
    if (e.fetch || (P.act && P.act.kind === 'care' && P.act.e === e) || (LOAD.e === e && LOAD.state && LOAD.state !== 'done')) return;
    const d = e.d, pet = e.pet;
    let want;
    // (on a drive it rides in the van: beside you going out, in the back coming home; loaded at the bay it waits in the back)
    if (d.id === S.pet) want = TRIP.on ? 'van' + TRIP.dir : LOAD.e === e && LOAD.state === 'done' ? 'vanback' : S.riding ? 'ride:' + S.saddle : S.wagon ? 'carry' : 'follow';
    else want = d.bed ? 'bed:' + e.bedKey + (d.rest < 55 || nightNow > 0.5 ? ':z' : '') : 'rug';
    if (want === e.mode) return;
    const was = e.mode;
    e.mode = want;
    if (want.startsWith('ride')) pet.setMode('ride', { saddle: S.saddle });
    else if (want === 'carry') { const q = SEATS.wagon.pet; pet.setMode('carry', { x: q.x, y: q.y, z: q.z, fit: SEATS.wagon.fit }); }
    else if (want === 'follow') pet.setMode('follow', { snap: was === '' && !pet.placed });
    else if (want.startsWith('van')) petInVan(pet, want === 'vanback' ? myVan.crate : myVan.passenger);
    else if (want.startsWith('bed')) pet.setMode('bed', { x: d.bed.x, y: HOME_FLOOR + BED_H, z: d.bed.z, ry: d.bed.r || 0, sleep: want.endsWith(':z'), snap: was === '' });
    else pet.setMode('sit', { x: PET_ROOM.x0 + 3 + (e.idx % 4) * 3.6, y: HOME_FLOOR, z: PET_ROOM.z0 + 3 + Math.floor(e.idx / 4) * 4, ry: Math.PI, snap: was === '' });
}
function updateMyPets(dt) {
    const b = P.b, c = petCtx, home = P.inside === 'home';
    c.x = b.x; c.y = b.y; c.z = b.z; c.ry = P.facing; c.speed = Math.hypot(b.vx, b.vz); c.air = !b.onGround; c.vy = b.vy;
    for (const e of myPets.values()) {
        const withMe = e.d.id === S.pet || e.fetch || (P.act && P.act.e === e), inVan = e.mode === 'vanout' || e.mode === 'vanback';
        e.pet.update(dt, inVan ? myVan.ctx : withMe || home ? c : null);
    }
}
// the fetch ball in your hands (the server only counts a fetch with it): yours as soon as you have a pet
function ensureBall() { if ((S.pets || []).length && S.tool !== 'ball' && once('ball', 3000)) net.send('equip', { kind: 'tool', id: 'ball' }); }
function syncMount() {
    if (!me) return;
    const e = activeEntry();
    if (TRIP.on && myVan) me.setMount('van', myVan.driver); else if (S.riding && e) me.setMount('pet', e.pet.seat); else if (S.wagon) me.setMount('wagon'); else me.setMount('');
    const sh = S.shift, J = sh && CF.job(sh.id);
    me.setHeld(J && J.item && sh.steps[sh.i] && (!J.base || sh.has) ? J.item : S.tool === 'ball' && e && !S.riding && !S.wagon ? 'ball' : '');
}

// =====================================================================================
// The Rescue Center: six kennels (the same animals for everyone until the next arrivals), Basil in his office, the kennel hall's door
// =====================================================================================
const stalls = [];
let barnKey = '', arrivals = null, arrivalsKey = '', basilBack = 0;
const STALL_Y = 0.24;
// out of Basil's office, through reception to the front door and the van (he walks you and your new friend out: props.js has him)
const BASIL_WALK = [[38, -505.8], [28, -493], [20, -488], [12, -486], [8, -478], [6, -471], [0, -465]];
// (the visitors on the waiting room's west wall sit on the benches world.js puts there)
const STAFF_SPOTS = { visitors: [{ x: -53.4, z: -490, ry: Math.PI / 2, y: 1.95 }, { x: -53.4, z: -481, ry: Math.PI / 2, y: 1.95 }] };
function buildKennels() {
    const stock = barnStock(0);
    STALLS.forEach((s, i) => {
        const pet = createPet({ sp: stock[i], stage: 0, name: '' });
        pet.setMode('stall', { x: s.x, y: STALL_Y, z: s.z, ry: 0, snap: true });
        scene.add(pet.root);
        const plate = billboard([{ t: 'ADOPTED', c: '#ffe9a8', s: '#3a2a14', px: 44 }, { t: 'a new family!', c: '#ffffff', s: '#3a2a14', px: 30 }], 5.2, 256, new V3(s.x, 4.6, s.z + 1.5), scene, true);
        plate.renderOrder = 9; plate.visible = false;
        stalls.push({ pet, sp: stock[i], plate, got: false });
    });
    // the clock on the board over the kennels
    const A = ARRIVALS_BOARD, cv = document.createElement('canvas');
    cv.width = 512; cv.height = Math.round(512 * A.h / A.w);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(A.w, A.h), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(A.x, A.y, A.z + 0.22); m.rotation.y = A.ry;
    scene.add(m);
    arrivals = { cv, tex, mesh: m };
    drawArrivals();
}
function drawArrivals() {
    const left = barnLeft(net.now()), key = clock(left);
    if (key === arrivalsKey || !arrivals) return;
    arrivalsKey = key;
    const { cv, tex } = arrivals, x = cv.getContext('2d'), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = '400 ' + Math.round(H * 0.44) + 'px "Russo One", Fredoka, sans-serif'; x.fillStyle = '#fff1d0';
    x.fillText('NEW ARRIVALS', W * 0.05, H * 0.54);
    x.textAlign = 'right'; x.fillStyle = left <= 30 ? '#ff9a7a' : '#ffd24a';
    x.fillText(key, W * 0.95, H * 0.54);
    tex.needsUpdate = true;
}
function syncBarn() {
    const st = net.room && net.room.state, slot = st ? st.barn : 0, got = (S.barn && S.barn.slot === slot && S.barn.got) || {};
    let key = slot + ':';
    for (let i = 0; i < stalls.length; i++) key += got[i] ? '1' : '0';
    if (key === barnKey || !stalls.length) return;
    const fresh = barnKey && !barnKey.startsWith(slot + ':');
    barnKey = key;
    const stock = barnStock(slot);
    stalls.forEach((s, i) => {
        if (s.sp !== stock[i]) { s.sp = stock[i]; s.pet.setDesc({ sp: stock[i], stage: 0, name: '', acc: '', mood: 'happy' }); s.pet.setMode('stall', { x: STALLS[i].x, y: STALL_Y, z: STALLS[i].z, ry: 0, snap: true }); }
        s.got = !!got[i];
        s.pet.setVisible(!s.got); s.plate.visible = s.got;
    });
    if (fresh && running) { toast('New arrivals at the Rescue Center! Six little ones are looking for a home.', GOLD); sfx('barn'); }
}
// the animals in their kennels look at whoever is in the hall; Basil walks you out when you have a new friend
function updateKennels(dt) {
    const b = P.b;
    if (!inLot(b.x, b.z)) return;
    const c = P.inside === 'center' && b.z < CENTER.hallZ + 28 ? petCtx : null;
    for (const s of stalls) if (!s.got) s.pet.update(dt, c);
    const basil = props && props.basil;
    if (basil && basilBack && (clockT > basilBack || TRIP.on)) {
        basilBack = 0;
        const home = () => basil.place(COUNSELOR.x, COUNSELOR.z, COUNSELOR.ry);
        if (TRIP.on) basil.stop().place(COUNSELOR.x, COUNSELOR.z, COUNSELOR.ry);
        else basil.walkTo(BASIL_WALK.slice().reverse().concat([[COUNSELOR.x, COUNSELOR.z]]), 6, home);
    }
}
// E at a kennel: its card, the make-friends game, then "I'd like this one" (the server checks, Basil does the rest)
let meeting = -1;
function meetKennel(i) {
    const s = stalls[i];
    if (!s || s.got) return;
    const fee = adoptFee(s.sp, S), room = (S.pets || []).length < slotsOf(S);
    meeting = i;
    sfx('open'); petVoice(species(s.sp), 0.7, 0, 0);
    const no = () => { meeting = -1; };
    UI.meetCard({ sp: s.sp, stall: i, fee, first: !(S.adopts | 0), why: !room ? 'room' : (S.coins || 0) < fee ? 'coins' : '', need: fee - (S.coins || 0) }, () => {
        UI.friendCard(s.sp, () => {
            s.pet.emote('joy'); petVoice(species(s.sp), 0.9, 0, 0);
            meeting = -1;
            net.send('choose', { stall: i, sp: s.sp });
        }, no, (n) => { s.pet.emote(n === 1 ? 'hop' : n === 2 ? 'wiggle' : 'heart'); if (n < 3) petVoice(species(s.sp), 0.6, 0, 0); });
    }, no);
}
// Juniper's check-in questions at the desk, Basil's interview in his office (shared/config.js has the words)
function talkJuniper() {
    if (S.visit) { toast(KEEPER.name + ': ' + (WAIT.called ? 'Go through to the kennels, the door is open!' : CHECKIN_DONE), GOLD); sfx('click'); return; }
    sfx('open');
    UI.talkCard({ who: KEEPER.name, role: 'Front desk', face: 'juniper', steps: CHECKIN, done: CHECKIN_DONE, btn: 'TAKE A SEAT', onDone: (a) => net.send('checkin', { a }) });
}
function talkBasil() {
    const v = S.visit;
    if (!v || v.stall < 0) { toast(COUNSELOR.name + ': Come and see me once you\'ve made a friend in the kennels!', GOLD); sfx('click'); return; }
    sfx('open');
    UI.talkCard({ who: COUNSELOR.name, role: 'Adoption counselor', face: 'basil', steps: INTERVIEW, done: INTERVIEW_DONE, btn: 'SIGN THE CERTIFICATE', onDone: (a) => net.send('interview', { a }) });
}
// your visit: checked in, the wait (the bar counts to your name), called (the kennel hall's door opens)
const WAIT = { on: false, t0: 0, total: 1000, called: false, flag: false, announce: false };
function updateVisit() {
    const v = S.visit;
    if (!v) {
        if (WAIT.on) { WAIT.on = false; WAIT.called = false; WAIT.flag = false; setKennelDoor(false); }
        return;
    }
    if (!WAIT.on) { WAIT.on = true; WAIT.t0 = net.now(); WAIT.called = false; WAIT.announce = v.calledAt > net.now() + 400; setKennelDoor(false); }
    WAIT.total = Math.max(1000, v.calledAt - WAIT.t0);
    const called = WAIT.flag || v.calledAt <= net.now() + 120;
    if (called && !WAIT.called) {
        WAIT.called = true;
        setKennelDoor(true);
        if (running && WAIT.announce) { sfx('barn'); bigText('YOUR NAME IS CALLED!', '#fff3b0'); toast(KEEPER.name + ': The kennel hall is open: come and meet the animals!', GOLD); thinkT = 0; }
    }
}
// the Rescue Center's answers when something can't be done (kindly: nobody is ever told off)
function refusedVisit(m) {
    const why = m.why, line = why === 'far' ? 'A little closer!' : why === 'order' ? 'Let\'s take it in order: the desk first, then the kennels, then Basil.'
        : why === 'room' ? 'No room at home just now: make more room from PETS.' : why === 'coins' ? 'You need ' + fmt(m.need || 0) + ' more Coins for that one.'
        : why === 'taken' ? 'That one has found a family already.' : why === 'gone' ? 'The new arrivals have changed: have another look.'
        : why === 'busy' ? 'Finish what you\'re doing first, then hop in the van.' : 'Not just now.';
    toast(line, SKY); sfx('denied');
}

// =====================================================================================
// The Rescue Van: the drive out to the Rescue Center and home again. The server drives it; everyone's van is worked out from the time its
// trip set off (players[].trip), the same on every screen
// =====================================================================================
const TRIP = { on: false, dir: 'out', at: 0, until: 0, t0: 0, asked: -9, skipBusy: 0, k: 0, left: 0, info: { dir: 'out', pet: '', ads: false } };
const vp = { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false };     // yours, this frame (nothing is made in the frame loop)
const vq = { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false };     // each of the others', in turn
let myVan = null, vanAt = '';           // where yours stands when it isn't driving: 'home' (the curb) | 'bay' (the center's drop-off) | 'road'
let adsNow = false;
// every Rescue Van on a drive (yours and the other players'), for the townsfolk's cars to give way to: [{ dir, secs }], refilled each frame
// from a pool (nothing is made in the frame loop)
const vanList = [], vanPool = [], vansExtra = { vans: vanList };
function addVan(dir, secs) { const e = vanPool[vanList.length] || (vanPool[vanList.length] = { dir: 'out', secs: 0 }); e.dir = dir; e.secs = secs; vanList.push(e); }
const addRemoteVan = (r) => { if (r.tripAt > 0) addVan(r.tripDir, (net.now() - r.tripAt) / 1000); };
const gate = { town: 0, lot: 0, wantTown: 0, wantLot: 0, shownTown: -1, shownLot: -1 };
const GATE_TOWN = [(TW.TOWN_GATE.x0 + TW.TOWN_GATE.x1) / 2, TW.TOWN_GATE.z], GATE_LOT = [(TW.LOT.gate[0] + TW.LOT.gate[1]) / 2, TW.LOT.z1];
// a van at (x, z) is coming up to a gate: its boom barrier lifts as it comes near and comes down behind it
function gateNote(x, z) {
    const a = clamp((48 - Math.hypot(x - GATE_TOWN[0], z - GATE_TOWN[1])) / 28, 0, 1), c = clamp((48 - Math.hypot(x - GATE_LOT[0], z - GATE_LOT[1])) / 28, 0, 1);
    if (a > gate.wantTown) gate.wantTown = a;
    if (c > gate.wantLot) gate.wantLot = c;
}
function updateGates(dt) {
    const k = Math.min(1, dt * 3);
    gate.town += (gate.wantTown - gate.town) * k; gate.lot += (gate.wantLot - gate.lot) * k;
    gate.wantTown = 0; gate.wantLot = 0;
    if (Math.abs(gate.town - gate.shownTown) > 0.004) { gate.shownTown = gate.town; setGate('town', gate.town); }
    if (Math.abs(gate.lot - gate.shownLot) > 0.004) { gate.shownLot = gate.lot; setGate('lot', gate.lot); }
}
const blink = () => { $('#fade').style.opacity = 1; setTimeout(fadeIn, 200); };
// into the van (at the curb in town, at the bay at the center): the server starts the drive and tells everyone
function startTrip() {
    if (TRIP.on || clockT - TRIP.asked < 1.5 || switching) return;
    TRIP.asked = clockT;
    net.send('tripStart', {});
    sfx('click');
}
function beginTrip(dir, at, until, quiet) {
    TRIP.dir = dir; TRIP.at = at; TRIP.until = until;
    if (TRIP.on) return;
    TRIP.on = true; TRIP.t0 = clockT; TRIP.skipBusy = 0; P.exit = null;
    if (P.act) endAct(false);
    if (bedM.on) bedCancel();
    let n = 0;
    while ((closeTop() || UI.closeCard()) && n < 8) n++;
    clearInput(); P.moving = false; P.auto = null;
    TRIP.info.dir = dir; TRIP.info.pet = ''; TRIP.info.ads = adsNow = BX.adsAvailable();
    myVan.setEngine(true); myVan.setDoors(false); myVan.show(true); vanAt = 'road';
    if (me) me.setMount('van', myVan.driver);
    thinkT = 0;
    for (const e of myPets.values()) applyMode(e);
    const a = activeEntry();
    if (a) { a.pet.emote('hop'); TRIP.info.pet = a.d.name; }
    if (!quiet) { sfx('mount'); blink(); }
    // (the camera starts a little round the side, and swings in behind as it pulls away)
    camSnap = true; cam.pitch = 0.3; cam.yaw = (dir === 'out' ? VAN_HOME.ry : VAN_BAY.ry) + Math.PI - 0.7; camTouch = -9;
}
// every frame of your drive: where the van is on the server's clock, you at the wheel, the HUD's bar
function updateTrip(dt, t) {
    const b = P.b, T0 = TRIP;
    vanPose(T0.dir, (net.now() - T0.at) / 1000, vp);
    myVan.setLights(nightNow);
    myVan.drive(dt, vp);
    b.x = vp.x; b.y = 0; b.z = vp.z; b.vx = b.vy = b.vz = 0; b.onGround = true;
    P.facing = vp.ry; P.moving = false; P.vx = b.x; P.vy = 0; P.vz = b.z;
    gateNote(vp.x, vp.z);
    if (me) {
        const q = meSt; q.x = b.x; q.y = 0; q.z = b.z; q.ry = vp.ry; q.air = false; q.moving = false; q.speed = vp.v; q.vy = 0; q.jump = false; q.pose = null; q.sprint = false;
        q.steer = clamp(-vp.turn / 11, -1, 1); q.tilt = 0; q.roll = 0; q.splay = 0.45;
        me.update(dt, t, q);
    }
    T0.k = vp.k; T0.left = Math.max(0, (T0.until - net.now()) / 1000);
    UI.tripHud(true, T0.k, T0.left, T0.info);
}
// the van is in (or you skipped): you step out where the server put you, your pet hops out beside you
async function endTripNow(m) {
    const was = TRIP.on, dir = m.dir === 'back' ? 'back' : 'out', V = dir === 'out' ? VAN_BAY : VAN_HOME;
    if (m.skipped && was) { switching = true; await fadeOut(); switching = false; }
    TRIP.on = false; UI.tripHud(false);
    if (me) me.setMount('');
    myVan.setEngine(false); myVan.setDoors(false); myVan.park(V.x, V.z, V.ry); vanAt = dir === 'out' ? 'bay' : 'home';
    LOAD.state = ''; LOAD.e = null;
    const fromX = P.b.x, fromZ = P.b.z;
    if (m.skipped || !was) P.exit = null; else P.exit = { t: 0, fx: fromX, fz: fromZ, tx: m.x, tz: m.z, ry: m.ry };
    if (!P.exit) { teleport(m.x, 0, m.z, m.ry); cam.yaw += 0.6; }
    const e = activeEntry();
    if (e) { e.mode = 'redo'; e.pet.place(m.x + 2.6, 0, m.z + 1.4, m.ry); e.pet.emote('joy'); }
    thinkT = 0;
    if (m.skipped) fadeIn(); else sfx('dismount');
    if (running) {
        if (dir === 'out') { bigText(CENTER_NAME.toUpperCase(), '#fff3b0'); sfx('barn'); } else { bigText('HOME SWEET HOME!', '#fff3b0'); sfx('reward'); }
        FX.sparkleColumn(FX.tmpV.set(m.x, 0, m.z), 0xffe9a8);
    }
}
// a drive called off (R sent you home, the server moved you): back to normal where you are
function tripOver() {
    if (!TRIP.on) return;
    TRIP.on = false; UI.tripHud(false); P.exit = null;
    if (me) me.setMount('');
    myVan.setEngine(false); vanAt = '';
    LOAD.state = ''; LOAD.e = null;
    thinkT = 0;
    for (const e of myPets.values()) { e.mode = 'redo'; applyMode(e); }
}
// stepping out of the van: a short walk from the seat to where you stand (the camera swings round to follow)
function updateExit(dt, t) {
    const x = P.exit, b = P.b;
    x.t += dt;
    const k = Math.min(1, x.t / 0.5), e = k * k * (3 - 2 * k);
    b.x = x.fx + (x.tx - x.fx) * e; b.z = x.fz + (x.tz - x.fz) * e; b.y = 0; b.vx = b.vy = b.vz = 0; b.onGround = true;
    P.facing = lerpA(P.facing, Math.atan2(x.tx - x.fx, x.tz - x.fz), 1 - Math.exp(-dt * 12));
    P.moving = true; P.vx = b.x; P.vy = 0; P.vz = b.z;
    cam.yaw = lerpA(cam.yaw, x.ry + Math.PI + 0.6, 1 - Math.exp(-dt * 3));
    if (me) { const q = meSt; q.x = b.x; q.y = 0; q.z = b.z; q.ry = P.facing; q.air = false; q.moving = true; q.speed = 12; q.vy = 0; q.jump = false; q.pose = null; q.sprint = false; q.steer = 0; q.tilt = 0; q.roll = 0; q.splay = 0.45; me.update(dt, t, q); }
    if (k >= 1) { P.exit = null; const yaw = cam.yaw; teleport(x.tx, 0, x.tz, x.ry); cam.yaw = yaw; }
    else sendMove(false);
}
// SKIP: a rewarded ad (Boxity checks it) when one is on offer, else a few Gems
async function skipWith(msg, placement) {
    if (clockT - TRIP.skipBusy < 2.5) return;
    TRIP.skipBusy = clockT;
    if (adsNow || BX.adsAvailable()) {
        const r = await BX.showRewarded(placement);
        if (r.status === 'completed') net.send(msg, { token: r.rewardToken || '' }); else toast('No ad right now: try again later', CORAL);
    } else net.send(msg, {});
}
const skipTrip = () => { if (TRIP.on) skipWith('tripSkip', 'skip-drive'); };
const skipWait = () => { if (S.visit && !WAIT.called) skipWith('waitSkip', 'skip-wait'); };

// loading your new friend into the back of the van at the bay: the doors open, it trots up, hops in, the doors shut
const LOAD = { state: '', t: 0, e: null };
const rearAt = { x: 0, z: 0 };
function loadPet() {
    const e = activeEntry();
    if (!e || LOAD.state || TRIP.on || !inLot(P.b.x, P.b.z)) return;
    LOAD.state = 'open'; LOAD.t = 0; LOAD.e = e; e.mode = 'load';
    myVan.setDoors(true); sfx('open');
}
function unloadPet() {
    const e = LOAD.e;
    LOAD.state = ''; LOAD.e = null; myVan.setDoors(false);
    if (e && myPets.has(e.id)) { e.mode = 'redo'; e.pet.place(rearAt.x, 0, rearAt.z, VAN_BAY.ry); }
}
function updateLoad(dt) {
    const st = LOAD.state;
    if (!st || TRIP.on) return;
    const e = LOAD.e;
    // (the pet changed, or you've wandered off from the van: it hops out and follows again)
    if (!e || e !== activeEntry() || !myPets.has(e.id) || Math.hypot(P.b.x - VAN_BAY.x, P.b.z - VAN_BAY.z) > 26) { unloadPet(); return; }
    rearAt.x = VAN_BAY.x - Math.sin(VAN_BAY.ry) * 9.5; rearAt.z = VAN_BAY.z - Math.cos(VAN_BAY.ry) * 9.5;
    LOAD.t += dt;
    if (st === 'open' && LOAD.t > 0.8) { LOAD.state = 'walk'; LOAD.t = 0; e.pet.setMode('stand', { x: rearAt.x, y: 0, z: rearAt.z, ry: VAN_BAY.ry + Math.PI }); }
    else if (st === 'walk') {
        const p = e.pet.root.position;
        if (Math.hypot(p.x - rearAt.x, p.z - rearAt.z) < 1.8 || LOAD.t > 3.5) { LOAD.state = 'hop'; LOAD.t = 0; e.pet.emote('hop'); }
    } else if (st === 'hop' && LOAD.t > 0.45) {
        LOAD.state = 'shut'; LOAD.t = 0; e.mode = 'vanback'; petInVan(e.pet, myVan.crate); sfx('pop');
    } else if (st === 'shut' && LOAD.t > 0.9) {
        LOAD.state = 'done'; myVan.setDoors(false); sfx('close');
        toast(e.d.name + ' is all set in the back. Hop in and drive home!', GOLD);
        thinkT = 0;
    }
}
// where yours stands when it isn't driving: at the curb in town, at the drop-off bay at the center
function updateVan(dt) {
    if (!myVan || TRIP.on) return;
    const want = inLot(P.b.x, P.b.z) ? 'bay' : 'home';
    myVan.setLights(nightNow);
    const V = want === 'bay' ? VAN_BAY : VAN_HOME;
    if (want !== vanAt || LOAD.state) { vanAt = want; myVan.park(V.x, V.z, V.ry, dt); }
    else if (Math.abs(V.x - P.b.x) + Math.abs(V.z - P.b.z) < 260) myVan.park(V.x, V.z, V.ry, dt);
}

// =====================================================================================
// Moving
// =====================================================================================
const meSt = { x: 0, y: 0, z: 0, ry: 0, snapRy: true, air: false, moving: false, speed: 0, vy: 0, jump: false, pose: null, sprint: false, steer: 0, tilt: 0, roll: 0, far: false, splay: 0.45 };
const remSt = { x: 0, y: 0, z: 0, ry: 0, snapRy: false, air: false, moving: false, speed: 0, vy: 0, jump: false, far: false, pose: null, sprint: false, steer: 0, tilt: 0, roll: 0, splay: 0.45 };
const inp = { mx: 0, mz: 0, jump: false, hold: false, power: CFG.power, double: false, speed: 1, grip: 1 };
const pilotOut = { mx: 0, mz: 0, hold: false, jump: false };
let frameDt = 0;
// how far a rider's legs go out round this animal's back
const splayOf = (sp) => clamp(0.34 + ((species(sp) || SPECIES[0]).size - 0.8) * 0.42, 0.34, 0.62);
// what's underfoot (the sound a step makes)
function surface(x, z) {
    if (P.inside) return 'wood';
    if (Math.abs(x - TW.PIER.x) < TW.PIER.w / 2 && z > TW.PIER.z0) return 'wood';
    if (z > TW.BEACH.z0 + 4 && x > TW.BEACH.x0 && x < TW.BEACH.x1) return 'sand';
    for (const v of TW.ROAD_LINES) if (Math.abs(x - v) < 15 || Math.abs(z - v) < 15) return 'step';
    return 'grass';
}
// a panel or a card is up, or the Clover Run's countdown is on: you stand still
const frozenNow = () => anyPopup() || UI.cardOpen() || race.cd > 0;
function updateMe(dt) {
    const t = clockT, b = P.b;
    // on a drive in the van, or stepping out of it: the van's pose is yours
    if (TRIP.on) { updateTrip(dt, t); return; }
    if (P.exit) { updateExit(dt, t); return; }
    let f = 0, r = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1;
    if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD || keys.ArrowRight) r += 1;
    if (keys.KeyA || keys.ArrowLeft) r -= 1;
    f -= touchMove.y + pad.ly; r += touchMove.x + pad.lx;
    if (pad.rx || pad.ry) { camTouch = clockT; if (!anyPopup()) { cam.yaw -= pad.rx * Math.abs(pad.rx) * 3.2 * dt * camSens; cam.pitch = clamp(cam.pitch + pad.ry * Math.abs(pad.ry) * 2 * dt * camSens, PITCH_MIN, 1.3); } }
    const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    let mx = fx * f + rx * r, mz = fz * f + rz * r;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    let hold = !!(keys.Space || touchJump || (pad.held.has('A') && !padNav.hud));
    let pressed = t - P.jumpPress < 0.15;
    if (P.auto) { const a = pilot(); mx = a.mx; mz = a.mz; hold = a.hold; pressed = a.jump; }
    P.frozen = frozenNow();
    if (P.frozen) { mx = 0; mz = 0; pressed = false; hold = false; }
    // doing something on the spot (a care action, a job's work): moving or jumping stops it
    if (P.act) {
        if ((mx * mx + mz * mz > 0.2 || pressed) && P.act.cancel) endAct(false);
        else { updateAct(dt, t); sendMove(false); return; }
    }
    P.moving = mx * mx + mz * mz > 0.01;
    const ride = S.riding ? activeEntry() : null, mounted = !!ride || S.wagon, fly = !!ride && !!species(ride.d.sp).fly;
    P.sprint = !mounted && !!(keys.ShiftLeft || keys.ShiftRight || P.holdSprint || pad.held.has('RT') || pad.held.has('X') || P.auto);
    inp.mx = mx; inp.mz = mz; inp.hold = hold; inp.double = false;
    inp.speed = ride ? rideSpeed(ride.d, S.saddle) : S.wagon ? CFG.wagonSpeed : P.sprint ? CFG.sprintK : 1;
    inp.jump = pressed && !fly && !S.wagon; inp.power = CFG.power * (mounted ? 0.8 : 1); inp.grip = mounted ? 0.4 : 1;
    if (!b.onGround) P.minVy = Math.min(P.minVy, b.vy);
    const px = b.x, pz = b.z;
    P.world.at(b.x, b.z);
    const dtB = Math.max(dt, Math.min(0.1, frameDt)), n = dtB > 0.05 ? 2 : 1, h = dtB / n;
    let ev = 0;
    if (fly && (hold || !b.onGround)) {
        // a flier: JUMP climbs, letting go glides gently down; it steers and bumps into things as on the ground (gravity is taken out
        // of the shared step: the climb is the pet's own)
        P.flyVy += ((hold ? (b.y < 148 ? 26 : 0) : -9) - P.flyVy) * Math.min(1, dtB * 4);
        inp.jump = false;
        for (let i = 0; i < n; i++) { b.vy = P.flyVy + CFG.grav * h; b.rising = false; const e2 = stepBody(b, inp, h, P.world); if (!ev) ev = e2; }
        if (b.onGround) P.flyVy = 0;
    } else {
        P.flyVy = 0;
        ev = stepBody(b, inp, h, P.world);
        if (n > 1) { inp.jump = false; const ev2 = stepBody(b, inp, h, P.world); if (!ev) ev = ev2; }
    }
    if (ev === 1) { P.jumpPress = -9; if (me && !mounted) me.stretch(0.6); playAsmr('jump', 0.2, 1 + RND() * 0.1); P.minVy = 0; }
    else if (ev === 3 || ev === 4) { const k = clamp(-P.minVy / 60, 0.3, 1.4); if (me && !mounted) me.squash(k); playAsmr('land', 0.35, 0.9); if (!lowQ && k > 0.6) FX.dust(FX.tmpV.set(b.x, b.y + 0.2, b.z), 6, 0.6, 0xe8f0d0); P.minVy = 0; }
    if (P.moving) P.facing = lerpA(P.facing, Math.atan2(mx, mz), 1 - Math.exp(-dt * (mounted ? 6 : 14)));
    // footsteps: yours on grass, sand, wood or the pavement; your pet's paws or hooves under you; a flier's wings
    const moved = Math.hypot(b.x - px, b.z - pz);
    if (P.moving && moved < 6 && (b.onGround || fly)) {
        P.distAcc += moved;
        const stride = ride ? 3 + petSize(ride.d.sp, GROWN) * 1.6 : S.wagon ? 1e9 : 3.4 + (P.sprint ? 1 : 0);
        while (P.distAcc >= stride) {
            P.distAcc -= stride;
            if (t - P.sndT < 0.12) continue;
            P.sndT = t;
            if (ride) playAsmr(!b.onGround ? 'flap' : species(ride.d.sp).size >= 1.15 ? 'hoof' : 'paw', 0.32, 0.95 + RND() * 0.15);
            else playAsmr(surface(b.x, b.z), 0.28, 0.95 + RND() * 0.2);
        }
    }
    if (b.y < -20) teleport(SPAWN.x, 0, SPAWN.z, SPAWN.ry);
    P.vx = b.x; P.vy = b.y; P.vz = b.z;
    if (me) {
        const q = meSt; q.x = b.x; q.y = b.y; q.z = b.z; q.ry = P.facing; q.air = !b.onGround; q.moving = P.moving && (b.onGround || mounted); q.speed = Math.hypot(b.vx, b.vz); q.vy = b.vy; q.jump = ev === 1; q.pose = null; q.sprint = P.sprint; q.steer = r; q.tilt = 0; q.roll = 0;
        q.splay = ride ? splayOf(ride.d.sp) : 0.45;
        me.update(dt, t, q);
    }
    touchThings(t);
    sendMove(false);
}

// =====================================================================================
// On the spot: a care action (a bowl filled, a bath, a nap tucked in, the vet, a cuddle), a job's work
// =====================================================================================
const CARE_SPOTS = Object.values(SPOTS).filter((s) => s.care);
const CARE_LABEL = { feed: 'Feed ', wash: 'Bath for ', nap: 'Tuck in ', vet: 'See the vet with ', cuddle: 'Cuddle ' };
const CARE_POSE = { feed: 'crouch', wash: 'work', nap: 'crouch', vet: 'wave', cuddle: 'crouch' };
let lastCareD = null;
function startCare(k, e, spot) {
    if (P.act || !e) return;
    lastCareD = e.d;
    const C = CARE[k], d = e.d, pet = e.pet, b = P.b, st = spot ? SPOTS[spot] : null, size = petSize(d.sp, stageOf(d));
    // what the server would say, said at once and softly (it isn't hungry, it has just had a cuddle...)
    const why = k === 'cuddle' ? (net.now() - (d.cu || 0) < C.gap * 1000 ? 'soon' : '') : k === 'vet' ? (d.sick ? '' : 'well') : d[C.need] >= CFG.careUnder ? 'full' : '';
    if (why) { refusedLine(k, why, d); return; }
    net.send('careStart', { k, id: d.id, spot: spot || '' });
    const a = { kind: 'care', k, id: d.id, e, t: 0, dur: C.secs, verb: C.verb, pose: CARE_POSE[k] || 'work', cancel: true, sndT: 0, face: 0 };
    b.vx = b.vy = b.vz = 0;
    const floor = P.inside === 'home' ? HOME_FLOOR : null;
    if (k === 'feed') {
        // it eats beside the bowl, on the side it came from
        const pp = pet.root.position; let dx = pp.x - st.x, dz = pp.z - st.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const r0 = 1.3 + size * 0.75, x = st.x + dx * r0, z = st.z + dz * r0;
        pet.setMode('eat', { x, y: floor ?? floorY(x, z), z, ry: Math.atan2(-dx, -dz) });
        if (careBowl && spot !== 'homeBowl' && spot !== 'parkPicnic') { careBowl.position.set(st.x, floorY(st.x, st.z) + 0.05, st.z); careBowl.visible = true; careBowl.userData.setFull(true); }
        a.fx = st.x; a.fz = st.z;
    } else if (k === 'wash') {
        // into the tub at home (the water's up to its tummy); at the Splash Spa, a good lather on the doorstep
        const tub = spot === 'homeTub', x = tub ? st.x : st.x + 0.01, z = tub ? st.z : st.z + 1.2, y = tub ? 0.95 : floorY(x, z);
        pet.setMode('bath', { x, y, z, ry: tub ? Math.PI / 2 : 0 });
        if (bubbles) bubbles.show(x, tub ? 2.02 : y + 0.1, z, tub ? 1 : Math.max(0.7, size * 0.5));
        sfx('bubbles');
        a.fx = x; a.fz = z;
    } else if (k === 'nap') {
        const x = st ? st.x : d.bed.x, z = st ? st.z : d.bed.z;
        pet.setMode('bed', { x, y: st ? floorY(x, z) + 0.15 : HOME_FLOOR + BED_H, z, ry: st ? 0 : d.bed.r || 0, sleep: true });
        sfx('lullaby');
        a.fx = x; a.fz = z;
    } else {
        // the vet's doorstep, or a cuddle right where it is
        pet.setMode('sit', {});
        a.fx = pet.root.position.x; a.fz = pet.root.position.z;
        if (k === 'cuddle') petVoice(species(d.sp), 0.6, 0, stageOf(d));
    }
    e.mode = 'care';
    P.act = a;
    UI.useBar(true, 0, C.verb);
    sfx('tap');
}
function startWork(sst) {
    if (P.act) return;
    P.act = { kind: 'work', t: 0, dur: sst.secs, verb: sst.label, pose: sst.pose || 'work', cancel: true, i: S.shift.i, fx: sst.x, fz: sst.z };
    P.b.vx = P.b.vy = P.b.vz = 0;
    net.send('jobUse', {});
    UI.useBar(true, 0, sst.label);
    sfx('tap');
}
function endAct(done) {
    const a = P.act;
    if (!a) return;
    P.act = null;
    UI.useBar(false);
    if (bubbles) bubbles.hide();
    if (careBowl) careBowl.visible = false;
    if (a.kind === 'care') {
        if (a.e) a.e.mode = 'redo';
        if (done) net.send('careDone', { k: a.k, id: a.id });
    } else if (a.kind === 'work' && done && S.shift) net.send('jobPt', { i: a.i });
}
function updateAct(dt, t) {
    const a = P.act, b = P.b;
    a.t += dt;
    // turned to what you're doing
    if (Math.abs(a.fx - b.x) + Math.abs(a.fz - b.z) > 0.6) P.facing = lerpA(P.facing, Math.atan2(a.fx - b.x, a.fz - b.z), 1 - Math.exp(-dt * 10));
    P.moving = false; P.vx = b.x; P.vy = b.y; P.vz = b.z;
    if (a.kind === 'care') {
        a.sndT -= dt;
        if (a.sndT <= 0) {
            if (a.k === 'feed') { a.sndT = 0.42; playAsmr('munch', 0.3, 0.9 + RND() * 0.3); }
            else if (a.k === 'wash') { a.sndT = 0.7; playAsmr('splash', 0.16, 1.1 + RND() * 0.3); }
            else a.sndT = 9;
        }
    }
    if (me) { const q = meSt; q.x = b.x; q.y = b.y; q.z = b.z; q.ry = P.facing; q.air = false; q.moving = false; q.speed = 0; q.vy = 0; q.jump = false; q.pose = a.pose; q.sprint = false; q.steer = 0; me.update(dt, t, q); }
    UI.useBar(true, a.t / a.dur, a.verb);
    if (a.t >= a.dur) endAct(true);
}
function refusedLine(k, why, d) {
    const n = d ? d.name : 'Your pet';
    const line = why === 'pet' ? n + ' isn\'t here with you' : why === 'far' ? 'A little closer!' : why === 'well' ? n + ' is fit and well: no need for the vet'
        : why === 'soon' ? (k === 'cuddle' ? n + ' has just had a cuddle. Soon!' : 'Not so fast: let ' + n + ' finish')
        : k === 'feed' ? n + ' isn\'t hungry just now' : k === 'wash' ? n + ' is clean already' : k === 'nap' ? n + ' isn\'t sleepy yet' : n + ' is happy as can be';
    toast(line, SKY);
    sfx('tap');
}

// =====================================================================================
// Fetch: THROW sends the ball where you're looking; the pet at your side brings it back
// =====================================================================================
let throwAt = -9;
function doThrow() {
    const e = activeEntry(), b = P.b;
    if (!running || !e || P.act || frozenNow() || bedM.on || S.riding || S.wagon) { if (running && !e && once('nopet', 4000)) toast((S.pets || []).length ? 'Bring a pet along to play fetch' : 'Adopt a pet first: take your van to the Rescue Center', SKY); return; }
    if (clockT - throwAt < CFG.throwGap || e.fetch) return;
    throwAt = clockT;
    ensureBall();
    const d = lookDir(dirV), hl = Math.hypot(d.x, d.z) || 1, sp = 30;
    const sx = b.x + d.x / hl * 1.5, sy = b.y + 4, sz = b.z + d.z / hl * 1.5, vx = d.x / hl * sp, vy = clamp(-d.y * 30 + 13, 7, 26), vz = d.z / hl * sp;
    P.facing = Math.atan2(d.x, d.z);
    const ball = balls.throw('ball', sx, sy, sz, vx, vy, vz, onBallLand);
    net.send('throw', { x: +sx.toFixed(2), y: +sy.toFixed(2), z: +sz.toFixed(2), dx: +vx.toFixed(2), dy: +vy.toFixed(2), dz: +vz.toFixed(2) });
    playAsmr('throw', 0.4, 1 + RND() * 0.1);
    if (me) me.stretch(0.3);
    e.fetch = ball; e.mode = 'fetch';
    e.pet.setMode('fetch', { target: ball.m.position, onGrab: () => { balls.remove(ball); playAsmr('paw', 0.3, 1.2); }, onDeliver: (dist) => {
        e.fetch = null; e.mode = 'redo';
        if (dist >= CFG.fetchMin) net.send('fetch', { id: e.id, d: Math.round(dist) });
        else if (once('short', 5000)) toast('Throw it further for ' + e.d.name + '!', SKY);
        petVoice(species(e.d.sp), 0.5, 0, stageOf(e.d));
    } });
}
function onBallLand(p) { playAsmr('bounce', 0.3, 1 + RND() * 0.2); void p; }
actions.throw = doThrow;

// =====================================================================================
// Riding: your Grown pet (V / RIDE), or the free pet wagon until you have one; never indoors
// =====================================================================================
function toggleRide() {
    if (!running || P.act || frozenNow()) return;
    if (S.riding) { net.send('ride', { on: false }); sfx('dismount'); return; }
    if (S.wagon) { net.send('wagon', { on: false }); sfx('dismount'); return; }
    if (P.inside) { toast('No riding indoors: hop on outside', SKY); sfx('denied'); return; }
    if (bedM.on) bedCancel();
    const e = activeEntry();
    if (e && e.fetch) return;
    if (e && stageOf(e.d) >= GROWN) {
        if (e.d.sick) { toast(e.d.name + ' is poorly: off to the vet first', CORAL); sfx('denied'); return; }
        net.send('ride', { on: true }); sfx('mount'); e.pet.emote('hop');
        if (species(e.d.sp).fly && once('flytip', 60000)) toast('Hold JUMP to fly up, let go to glide down', SKY);
    } else {
        net.send('wagon', { on: true }); sfx('mount');
        if (e && once('wagontip', 120000)) toast(e.d.name + ' rides in the basket for now. Once it\'s Grown, you ride ' + e.d.name + '!', SKY);
    }
}
actions.ride = toggleRide;

// ----- the Clover Run: from the Trail Gate, through every ring round the edge of town, against the clock -----
const RUN = COURSES[RACE.course];
const race = { cd: 0, cdN: 0, on: false, i: 0, ack: 0, sentAt: 0, at: 0, goAt: -9, waitGo: 0 };
function startCountdown() {
    if (race.cd > 0 || race.on || !S.riding) return;
    race.cd = 2.4; race.cdN = 4;
    setMusicIntensity2('race');
}
function updateRace(dt) {
    if (race.cd > 0) {
        race.cd -= dt;
        const n = Math.ceil(race.cd / 0.8);
        if (n !== race.cdN && n > 0) { race.cdN = n; bigText(String(n), '#ffffff'); sfx('tick3'); }
        if (race.cd <= 0) {
            race.cd = 0;
            if (S.riding) { net.send('raceStart', {}); race.waitGo = 1.5; bigText('GO!', '#c8f7a8'); sfx('go'); } else toast('Hop on your pet to start the Clover Run', SKY);
        }
    }
    if (race.waitGo > 0) { race.waitGo -= dt; if (race.waitGo <= 0 && !race.on) toast('Line up at the Trail Gate on your pet and try again', SKY); }
    if (!race.on) return;
    // (a ring the server never heard of: it comes back)
    if (race.i > race.ack && clockT - race.sentAt > 2.5) { race.i = race.ack; ringsKey = ''; }
    const c = RUN[race.i], b = P.b;
    if (c && Math.abs(b.x - c[0]) < RING_R && Math.abs(b.z - c[1]) < RING_R && Math.hypot(b.x - c[0], b.z - c[1]) < RING_R - 0.4 && once('rr' + race.i, 500)) {
        net.send('raceRing', { k: race.i });
        sfx('ring', race.i); FX.ring(FX.tmpV.set(c[0], b.y + 3.6, c[1]), 0xffe02a, 7, 0.45);
        race.i++; race.sentAt = clockT;
    }
}
function raceOver() { race.on = false; race.cd = 0; race.waitGo = 0; ringsKey = ''; }
let musicWant = '';
function setMusicIntensity2(m) { if (m !== musicWant) { musicWant = m; setMusicMode(m); } }

// =====================================================================================
// A pet's bed: a ghost of it goes where you stand in the pet room; ROTATE, PLACE
// =====================================================================================
const bedM = { on: false, id: 0, r: 0, x: 0, z: 0, ok: false, ghost: null, dismissed: -1 };
let bedOkMat = null, bedBadMat = null;
function bedGhost() {
    if (bedM.ghost) return bedM.ghost;
    bedOkMat = new T.MeshBasicMaterial({ color: 0x6adc7a, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
    bedBadMat = new T.MeshBasicMaterial({ color: 0xf07a6a, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
    const g = new T.Mesh(makeBed(0).geometry, bedOkMat);
    g.visible = false; g.renderOrder = 6;
    scene.add(g);
    return (bedM.ghost = g);
}
actions.bedMode = (id) => {
    const e = myPets.get(id) || activeEntry();
    if (!e || !running) return;
    if (S.riding) net.send('ride', { on: false }); else if (S.wagon) net.send('wagon', { on: false });
    bedM.on = true; bedM.id = e.id; bedM.r = e.d.bed ? e.d.bed.r || 0 : 0;
    if (P.inside !== 'home') toast('Beds go in the pet room at home: follow the arrow', SKY);
};
function bedCancel() { bedM.on = false; bedM.dismissed = S.ti; if (bedM.ghost) bedM.ghost.visible = false; UI.bedBar(false); }
actions.bedCancel = () => { sfx('close'); bedCancel(); };
actions.bedRotate = () => { bedM.r = (bedM.r + Math.PI / 2) % (Math.PI * 2); sfx('click'); };
actions.bedPlace = () => {
    if (!bedM.on || !bedM.ok) { sfx('denied'); return; }
    net.send('petBed', { id: bedM.id, x: bedM.x, z: bedM.z, r: +bedM.r.toFixed(2) });
    sfx('equip'); FX.sparkleColumn(FX.tmpV.set(bedM.x, HOME_FLOOR, bedM.z), 0xffe24a);
    // (placed: the ghost doesn't come back by itself while the server's answer is on its way)
    bedM.on = false; bedM.dismissed = S.ti; bedM.ghost.visible = false; UI.bedBar(false);
};
function updateBed() {
    if (!bedM.on) return;
    const e = myPets.get(bedM.id);
    if (!e) { bedCancel(); return; }
    const g = bedGhost(), b = P.b, home = P.inside === 'home';
    const x = Math.round((b.x + Math.sin(P.facing) * 4.4) * 10) / 10, z = Math.round((b.z + Math.cos(P.facing) * 4.4) * 10) / 10;
    let ok = home && bedOk(x, z);
    if (ok) for (const o of myPets.values()) if (o !== e && o.d.bed && Math.hypot(o.d.bed.x - x, o.d.bed.z - z) < BED_GAP) { ok = false; break; }
    bedM.x = x; bedM.z = z; bedM.ok = ok;
    g.visible = home; g.position.set(x, HOME_FLOOR, z); g.rotation.y = bedM.r;
    const mat = ok ? bedOkMat : bedBadMat;
    if (g.material !== mat) g.material = mat;
    bedM.home = home;
    UI.bedBar(true, ok, bedM.id * 4 + (ok ? 1 : home ? 2 : 3), bedTip);
}
function bedTip() {
    const e = myPets.get(bedM.id);
    return bedM.ok ? 'A cosy spot for ' + (e ? e.d.name : 'your pet') + '\'s bed' : !bedM.home ? 'Beds go in the pet room at home' : 'Not here: in the pet room, a little apart from other beds';
}

// =====================================================================================
// The guide: where the arrow points and what the line at the bottom says
// =====================================================================================
const G = { on: false, x: 0, y: 0, z: 0, r: 4 };
const TL = { text: '', n: 0, of: 0, job: false, icon: 'paw' };
const SS = { on: false, x: 0, y: 0, z: 0, r: 5, kind: '', J: null, label: '', secs: 0, pose: '' };
const setG = (x, z, r, y) => { G.on = true; G.x = x; G.z = z; G.r = r || 4; G.y = y ?? floorY(x, z); };
const spotG = (id) => { const s = SPOTS[id]; if (s) setG(s.x, s.z, s.r, s.y || undefined); };
// the shift's step you're on
function shiftStep() {
    const sh = S.shift, J = sh && CF.job(sh.id), st = sh && sh.steps[sh.i];
    SS.on = false;
    if (!J || !st) return null;
    SS.on = true; SS.J = J; SS.secs = J.secs || 0; SS.pose = J.pose || 'work';
    if (st.b) { const s = SPOTS[J.base]; SS.x = s.x; SS.z = s.z; SS.r = s.r; SS.y = 0; SS.kind = 'base'; SS.label = 'Pick up the ' + (J.item || 'order'); }
    else if (st.k !== undefined) { const q = JOB_POINTS[J.pts][st.k]; SS.x = q[0]; SS.z = q[1]; SS.r = TW.JOB_R; SS.y = floorY(q[0], q[1]); SS.kind = 'pt'; SS.label = J.text; }
    else { const s = SPOTS[st.s]; SS.x = s.x; SS.z = s.z; SS.r = s.r; SS.y = s.y || 0; SS.kind = 'work'; SS.label = J.verb; }
    return SS;
}
function nearestCare(kind) {
    let best = null, bd = 1e9;
    for (const s of CARE_SPOTS) { if (s.care !== kind) continue; const d = Math.hypot(s.x - P.b.x, s.z - P.b.z); if (d < bd) { bd = d; best = s; } }
    return best;
}
// what your pet is asking for: where to take it
function needTarget(e) {
    const m = moodOf(e.d), k = MOODS[m].care;
    if (!k || k === 'fetch') return;
    if (k === 'nap' && e.d.bed) { setG(e.d.bed.x, e.d.bed.z, 3, HOME_FLOOR); return; }
    const s = nearestCare(k);
    if (s) setG(s.x, s.z, s.r, s.y || undefined);
}
let textKey = '', textVal = '', idleN = 0;
// your visit to the Rescue Center, step by step: the arrow and the line (t: the guide's task, or null when the guide is done)
function visitGuide(t, name) {
    const b = P.b, v = S.visit;
    TL.icon = 'barn';
    if (!inLot(b.x, b.z)) { TL.icon = 'van'; TL.text = t ? taskText(t, name) : 'New arrivals at the Rescue Center: hop in your van!'; if (P.inside === 'home') spotG('homeDoor'); else spotG('vanStop'); return; }
    if (P.inside !== 'center') { TL.text = t && t.kind === 'checkin' ? taskText(t, name) : 'Head inside the Rescue Center.'; spotG('centerDoor'); return; }
    if (!v) { TL.text = 'Check in at the front desk: ' + KEEPER.name + ' is waiting for you.'; spotG('desk'); return; }
    if (!WAIT.called) { TL.text = 'Take a seat in the waiting room: your name will be called soon.'; TL.icon = 'clock'; spotG('waiting'); return; }
    if (v.stall < 0) {
        TL.text = t && t.kind === 'adopt' ? taskText(t, name) : 'Meet the animals in the kennels and make a friend.';
        let bd = 1e9;
        for (let i = 0; i < stalls.length; i++) { if (stalls[i].got) continue; const s = SPOTS['stall' + i], q = Math.abs(s.x - b.x); if (q < bd) { bd = q; setG(s.x, s.z, 3); } }
        return;
    }
    TL.text = 'See ' + COUNSELOR.name + ' in his office to adopt the ' + (species(v.sp) || SPECIES[0]).name + '.';
    spotG('office');
}
const taskText = (t, name) => { const k = t.id + '|' + name; if (k !== textKey) { textKey = k; textVal = t.text.split('{pet}').join(name); } return textVal; };
function computeGuide() {
    G.on = false; TL.text = ''; TL.n = 0; TL.of = 0; TL.job = false; TL.icon = 'paw';
    const e = activeEntry(), d = e && e.d, name = d ? d.name : 'your pet', b = P.b;
    // (on a drive the bar at the top says it all)
    if (TRIP.on) { TL.icon = 'van'; return; }
    if (bedM.on) { TL.text = P.inside === 'home' ? 'Stand where ' + name + '\'s bed should go, then PLACE it.' : 'Head home: beds go in the pet room.'; TL.icon = 'bed'; if (P.inside !== 'home') spotG('homeDoor'); else spotG('petRoom'); return; }
    if (race.on) { const c = RUN[race.i]; if (c) setG(c[0], c[1], RING_R); TL.text = 'Clover Run: ride through every ring!'; TL.n = race.i; TL.of = RUN.length; TL.icon = 'ride'; return; }
    if (race.cd > 0) { TL.text = 'Clover Run: get ready...'; TL.icon = 'ride'; return; }
    const sst = shiftStep();
    if (sst) {
        const sh = S.shift, J = sst.J;
        setG(sst.x, sst.z, sst.r, sst.y);
        TL.text = J.name + ': ' + (sst.kind === 'base' ? sst.label : J.text) + (J.grown && !S.riding ? ' (ride your pet)' : J.pet && !e ? ' (bring a pet)' : '');
        TL.n = Math.floor(sh.i / (J.base ? 2 : 1)); TL.of = J.base ? sh.steps.length / 2 : sh.steps.length; TL.job = true; TL.icon = 'jobs';
        return;
    }
    const t = GUIDE[S.ti];
    if (t) {
        TL.text = taskText(t, name);
        switch (t.kind) {
            case 'go': spotG(t.spot); break;
            case 'trip':
                TL.icon = 'van';
                if (t.dir === 'out') { if (P.inside === 'home') spotG('homeDoor'); else spotG('vanStop'); }
                else { if (P.inside === 'center') spotG('centerDoor'); else spotG('vanBay'); if (LOAD.state === 'done') TL.text = 'Hop in the van and drive ' + name + ' home!'; }
                break;
            case 'checkin': case 'adopt': case 'pets': visitGuide(t, name); break;
            case 'name': TL.icon = 'pets'; break;
            case 'bed': TL.icon = 'bed'; if (P.inside !== 'home') spotG('homeDoor'); else spotG('petRoom'); break;
            case 'care': {
                if (!e) { TL.text = 'Bring a pet along (PETS)'; break; }
                if (t.k === 'cuddle') { const p = e.pet.root.position; setG(p.x, p.z, 2.5, p.y); }
                else if (t.k === 'nap' && d.bed) { if (P.inside !== 'home') spotG('homeDoor'); else setG(d.bed.x, d.bed.z, 3, HOME_FLOOR); }
                else if (t.id === 'feed') { if (P.inside !== 'home') spotG('homeDoor'); else spotG('homeBowl'); }
                else { const s = nearestCare(t.k); if (s) { if (insideOf(s.x, s.z, 0) === 'home' && P.inside !== 'home') spotG('homeDoor'); else setG(s.x, s.z, s.r); } }
                break;
            }
            case 'fetch': TL.n = S.tp | 0; TL.of = t.n; TL.icon = 'ball'; if (P.inside) spotG('spawn'); break;
            case 'course': { const c = COURSES[t.course][S.tp | 0]; if (c) setG(c[0], c[1], 5); TL.n = S.tp | 0; TL.of = COURSES[t.course].length; break; }
            case 'stage': if (e && moodOf(d) !== 'happy') { TL.text = name + ' is ' + MOODS[moodOf(d)].text.toLowerCase() + ': ' + MOODS[moodOf(d)].tip.toLowerCase() + '.'; needTarget(e); } break;
            case 'buy': TL.icon = 'shop'; spotG('storeDoor'); break;
            case 'finds': {
                TL.icon = 'finds';
                let bd = 1e9;
                for (const it of hunts.items) { if (it.found) continue; const p = it.m.position, q = Math.hypot(p.x - b.x, p.z - b.z); if (q < bd) { bd = q; setG(p.x, p.z, 3, it.y); } }
                for (const dr of drops.list.values()) { const q = Math.hypot(dr.x - b.x, dr.z - b.z); if (q < bd) { bd = q; setG(dr.x, dr.z, 3); } }
                break;
            }
            case 'ride': TL.icon = 'ride'; if (P.inside) spotG('spawn'); break;
            case 'race': TL.icon = 'ride'; spotG('trailGate'); break;
        }
        return;
    }
    // the guide's done: what your pet needs most, or a friendly word
    if (S.visit || inLot(b.x, b.z)) { visitGuide(null, name); return; }
    if (!e) { TL.text = (S.pets || []).length ? 'Your pets are at home. Open PETS to bring one along.' : 'A little one is waiting for you at the Rescue Center.'; if (!(S.pets || []).length) spotG('vanStop'); return; }
    const m = moodOf(d);
    if (m !== 'happy') { TL.text = name + ' is ' + MOODS[m].text.toLowerCase() + ': ' + MOODS[m].tip.toLowerCase() + '.'; needTarget(e); return; }
    const idle = stageOf(d) >= GROWN ? [name + ' is happy. Saddle up and see the town!', 'Try the Clover Run at the Trail Gate for a medal.', 'New arrivals at the Rescue Center every 10 minutes: hop in your van and meet them!']
        : [name + ' is happy. A game of fetch would be lovely!', 'Walks, cuddles and full bowls help ' + name + ' grow.', 'Treat baskets float down every couple of minutes: look for the beams of light.'];
    TL.text = idle[idleN % idle.length];
}
// touching things: rings, the hunts, treat baskets, a shift's points, arriving where the guide sent you
const sentAt = {};
function once(key, ms) { const n = performance.now(); if (n - (sentAt[key] || 0) < (ms || 900)) return false; sentAt[key] = n; return true; }
function touchThings() {
    const b = P.b, task = GUIDE[S.ti];
    const it = hunts.touching(b.x, b.y, b.z);
    if (it && once('find' + it.h + it.k, 3000)) { net.send('find', { h: it.h, k: it.k }); it.found = true; it.m.visible = false; sfx('found'); FX.sparkleColumn(it.m.position, 0xffe24a); confetti(it.m.position); }
    const di = drops.touching(b.x, b.z);
    if (di >= 0 && once('drop' + di, 2500)) { net.send('drop', { i: di }); sfx('grab'); FX.coinBurst(FX.tmpV.set(b.x, b.y + 3, b.z)); }
    // the shift: a route's point (arrive: delivered), the base (arrive: picked up)
    if (SS.on && (SS.kind === 'base' || SS.kind === 'pt') && S.shift && Math.hypot(b.x - SS.x, b.z - SS.z) < (SS.r || 5) && once('job' + S.shift.i, 1500)) {
        net.send('jobPt', { i: S.shift.i });
        sfx(SS.kind === 'base' ? 'equip' : 'task');
    }
    if (!task || S.shift) return;
    if (task.kind === 'go' && atSpot(task.spot) && once('go', 1500)) net.send('tdone', { id: task.id });
    if (task.kind === 'course') {
        const c = COURSES[task.course][S.tp | 0];
        if (c && Math.hypot(b.x - c[0], b.z - c[1]) < 5.5 && once('ring' + (S.tp | 0), 600)) {
            if (!activeEntry()) { if (once('needpet', 4000)) toast('Walkies are for two: bring your pet along (PETS)', SKY); return; }
            net.send('tring', { id: task.id, k: S.tp | 0 });
            sfx('ring', S.tp | 0); FX.ring(FX.tmpV.set(c[0], 3.6, c[1]), 0xffe02a, 6, 0.4);
            S.tp = (S.tp | 0) + 1; ringsKey = '';
        }
    }
}
const atSpot = (id) => { const s = SPOTS[id]; return !!s && Math.hypot(P.b.x - s.x, P.b.z - s.z) < s.r && Math.abs(P.b.y - (s.y || 0)) < 5; };
// the rings shown: the Clover Run's next two, or the guide's walk
let ringsKey = '';
const ringList = [null, null];
function refreshRings() {
    const t = GUIDE[S.ti], walk = t && t.kind === 'course' && !S.shift && !race.on ? COURSES[t.course] : null, c = race.on ? RUN : walk, i = race.on ? race.i : S.tp | 0;
    const key = c ? (race.on ? 'r' : 'w') + i : '';
    if (key === ringsKey) return;
    ringsKey = key;
    if (!c || !c[i]) { guide.setRings(null); return; }
    ringList[0] = c[i]; ringList[1] = c[i + 1] || null;
    if (ringList[1]) guide.setRings(ringList); else guide.setRings([c[i]]);
    // (a ring stands on the ground it's on: the hill's slope, the beach)
    guide.rings.forEach((m, k) => { const p = c[i + k]; if (p && m.visible) m.position.y = floorY(p[0], p[1]) + 3.6; });
}

// ----- E / the pop-up button: what you can do where you stand -----
const PR = { on: false, kind: '', x: 0, y: 0, z: 0, label: '', soft: false, a: null, b: '', key: '' };
function setPR(kind, x, y, z, key, label, soft, a, b2) {
    PR.on = true; PR.kind = kind; PR.x = x; PR.y = y; PR.z = z; PR.soft = !!soft; PR.a = a; PR.b = b2 ?? '';
    if (key !== PR.key) { PR.key = key; PR.label = label(); }
}
const near = (x, z, r) => { const dx = P.b.x - x, dz = P.b.z - z; return dx * dx + dz * dz < r * r; };
const careNeeded = (k, d) => (k === 'vet' ? !!d.sick : d[CARE[k].need] < CFG.careUnder);
// which of your pets a station is for: the one that needs it most of those with you (at home: any of yours)
function carePet(k) {
    const act = activeEntry(), home = P.inside === 'home';
    let best = null, bv = 1e9;
    for (const e of myPets.values()) {
        if (e !== act && !home) continue;
        if (!careNeeded(k, e.d)) continue;
        const v = k === 'vet' ? 0 : e.d[CARE[k].need] - (e === act ? 5 : 0);
        if (v < bv) { bv = v; best = e; }
    }
    return best || act || (home ? myPets.values().next().value : null) || null;
}
function findPrompt() {
    PR.on = false;
    if (!running || P.act || anyPopup() || UI.cardOpen() || race.cd > 0 || TRIP.on || P.exit) return;
    const b = P.b, mounted = S.riding || S.wagon;
    if (bedM.on) { if (bedM.ok) setPR('bedplace', bedM.x, 3, bedM.z, 'bedplace', () => 'Put the bed here'); return; }
    if (SS.on && SS.kind === 'work' && near(SS.x, SS.z, (SS.r || 4) + 1.5)) { setPR('work', SS.x, SS.y + 5, SS.z, 'work' + SS.label, () => SS.label); return; }
    // the Rescue Van: at the curb in town (out), at the drop-off bay at the center (home: load your new friend first)
    if (!P.inside && !TRIP.on) {
        if (!inLot(b.x, b.z)) { if (near(SPOTS.vanStop.x, SPOTS.vanStop.z, 6.5)) { setPR('van', VAN_HOME.x, 9.5, VAN_HOME.z, 'van-out', () => 'Get in'); return; } }
        else if (near(SPOTS.vanBay.x, SPOTS.vanBay.z, 7)) {
            const pe = activeEntry();
            if (pe && LOAD.state !== 'done') { if (!LOAD.state) setPR('load', VAN_BAY.x, 9.5, VAN_BAY.z, 'load' + pe.id + pe.d.name, () => 'Load ' + pe.d.name); return; }
            setPR('van', VAN_BAY.x, 9.5, VAN_BAY.z, 'van-back', () => 'Get in'); return;
        }
    }
    // inside the Rescue Center: the desk, the kennels (once you're called), Basil's office
    if (P.inside === 'center' && !mounted) {
        if (S.visit && WAIT.called) {
            for (let i = 0; i < stalls.length; i++) {
                const s = SPOTS['stall' + i];
                if (!near(s.x, s.z, s.r) || stalls[i].got) continue;
                const sp = stalls[i].sp, mine = S.visit.stall === i;
                setPR('meet', STALLS[i].x, 5.4, STALLS[i].z + 4, 'meet' + i + sp + mine, () => (mine ? 'Your friend: ' : 'Meet the ') + species(sp).name, false, null, i);
                return;
            }
        }
        if (near(SPOTS.desk.x, SPOTS.desk.z, 6)) { setPR('desk', KEEPER.x, 8, KEEPER.z, 'desk' + (S.visit ? 1 : 0), () => (S.visit ? 'Chat with ' : 'Talk to ') + KEEPER.name); return; }
        if (near(SPOTS.office.x, SPOTS.office.z, 5.5)) { setPR('office', COUNSELOR.x, 8, COUNSELOR.z, 'office', () => 'Talk to ' + COUNSELOR.name); return; }
    }
    if (S.riding && !race.on && near(SPOTS.trailGate.x, SPOTS.trailGate.z, SPOTS.trailGate.r)) { setPR('race', SPOTS.trailGate.x, 7, SPOTS.trailGate.z, 'race', () => 'Start the Clover Run'); return; }
    if (!mounted && myPets.size) {
        // a care station: for the pet that needs it
        for (const s of CARE_SPOTS) {
            if (!near(s.x, s.z, s.r + 1.6)) continue;
            const e = carePet(s.care);
            if (!e) break;
            const need = careNeeded(s.care, e.d);
            setPR('care', s.x, (s.y || floorY(s.x, s.z)) + 4.6, s.z, 'care' + s.id + e.id + e.d.name + need, () => CARE_LABEL[s.care] + e.d.name, !need, e, s.id);
            if (need) return;
            break;
        }
        // its own bed: a nap
        if (P.inside === 'home') for (const e of myPets.values()) {
            if (!e.d.bed || !near(e.d.bed.x, e.d.bed.z, 4.2) || !careNeeded('nap', e.d)) continue;
            setPR('nap', e.d.bed.x, 4.4, e.d.bed.z, 'nap' + e.id + e.d.name, () => 'Tuck ' + e.d.name + ' in', false, e);
            return;
        }
        if (townPrompt()) return;
        // right by a pet: a cuddle
        if (!PR.on || PR.soft) {
            const act = activeEntry(), home = P.inside === 'home';
            let best = null, bd = 5.2 * 5.2;
            for (const e of myPets.values()) {
                if (e !== act && !home) continue;
                const p = e.pet.root.position, q = (p.x - b.x) * (p.x - b.x) + (p.z - b.z) * (p.z - b.z);
                if (q < bd && Math.abs(p.y - b.y) < 5) { bd = q; best = e; }
            }
            if (best && !best.fetch) { const p = best.pet.root.position; setPR('cuddle', p.x, p.y + 3.4 + petSize(best.d.sp, stageOf(best.d)) * 1.6, p.z, 'cuddle' + best.id + best.d.name, () => 'Cuddle ' + best.d.name, false, best); return; }
        }
        if (PR.on) return;
    }
    townPrompt();
}
function townPrompt() {
    const b = P.b, mounted = S.riding || S.wagon;
    // the town's own places
    if (near(SPOTS.jobBoard.x, SPOTS.jobBoard.z, 6.5)) { setPR('jobs', SPOTS.jobBoard.x, 8, SPOTS.jobBoard.z + 4, 'jobs', () => 'Job Board'); return true; }
    if (near(SPOTS.storeDoor.x, SPOTS.storeDoor.z, 5.5)) { setPR('shop', SPOTS.storeDoor.x, 7, SPOTS.storeDoor.z - 3, 'shop', () => 'The Treat Jar'); return true; }
    if (b.x > 42 && b.x < 55 && b.z > -56 && b.z < -2) { const i = clamp(Math.round((b.z + 48) / 13), 0, CF.LEADERBOARDS.length - 1), L = CF.LEADERBOARDS[i]; setPR('board', 54, 8, -48 + i * 13, 'board' + i, () => L.label + ' board', false, null, L.id); return true; }
    if (b.x < -42 && b.x > -55 && b.z > -48 && b.z < -6) { setPR('finds', -54, 8, clamp(b.z, -40, -14), 'finds', () => 'Hidden things'); return true; }
    if (!mounted && near(SPOTS.wagonPad.x, SPOTS.wagonPad.z, 5) && !(activeEntry() && stageOf(activeEntry().d) >= GROWN)) { setPR('wagon', SPOTS.wagonPad.x, 6, SPOTS.wagonPad.z, 'wagon', () => 'Hop in the pet wagon'); return true; }
    return false;
}
let promptX = -1, promptY = -1, promptShown = false, promptLbl = '', promptSoft = false;
const pv = new V3();
function updatePrompt() {
    const el = $('#promptBtn');
    const show = PR.on;
    // (what E would do stays on screen even when the thing is behind the camera, the way it often is indoors, at a doorway or a kennel: a
    // phone has no E key, this button is the only way to do it; it sits at the bottom middle then)
    let behind = false;
    if (show) { pv.set(PR.x, PR.y, PR.z).project(camera); behind = pv.z > 1; }
    if (show !== promptShown) { promptShown = show; el.hidden = !show; }
    if (!show) return;
    if (PR.label !== promptLbl) { promptLbl = PR.label; $('#promptTxt').textContent = PR.label; }
    if (PR.soft !== promptSoft) { promptSoft = PR.soft; el.classList.toggle('soft', PR.soft); }
    const px = behind ? Math.round(VIEW.w * 0.5) : Math.round(clamp((pv.x + 1) / 2, 0.2, 0.8) * VIEW.w), py = behind ? Math.round(VIEW.h * 0.62) : Math.round(clamp((1 - pv.y) / 2, 0.24, 0.7) * VIEW.h);
    if (px !== promptX || py !== promptY) { promptX = px; promptY = py; el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -110%)`; }
}
function usePrompt() {
    if (!PR.on) return;
    PR.on = false;
    switch (PR.kind) {
        case 'bedplace': actions.bedPlace(); break;
        case 'work': startWork(SS); break;
        case 'van': startTrip(); break;
        case 'load': loadPet(); break;
        case 'desk': talkJuniper(); break;
        case 'office': talkBasil(); break;
        case 'meet': meetKennel(PR.b); break;
        case 'race': startCountdown(); break;
        case 'care': startCare(SPOTS[PR.b].care, PR.a, PR.b); break;
        case 'nap': startCare('nap', PR.a, ''); break;
        case 'cuddle': startCare('cuddle', PR.a, ''); break;
        case 'jobs': openPanel('jobs'); break;
        case 'shop': openPanel('shop'); break;
        case 'board': if (!BX.openLeaderboard(PR.b)) openPanel('boards'); break;
        case 'finds': openPanel('finds'); break;
        case 'wagon': toggleRide(); break;
    }
}
actions.use = usePrompt;
// a tap on a chip: the arrow points there for a while
let pointAt = '', pointUntil = 0;
actions.pointAt = (id) => { if (id === 'barn') id = P.inside === 'center' ? 'stall2' : inLot(P.b.x, P.b.z) ? 'centerDoor' : 'vanStop'; pointAt = id; pointUntil = clockT + 40; toast('Follow the arrow to ' + (SPOTS[id].label || id), SKY); };

// =====================================================================================
// The QA autopilot: walks to a point (tests only)
// =====================================================================================
function pilot() {
    const out = pilotOut, a = P.auto, b0 = P.b;
    out.mx = 0; out.mz = 0; out.hold = false; out.jump = false;
    let gx = a.x, gz = a.z;
    // in (or out) of the cottage by its door
    const tin = inHome(gx, gz), here = P.inside === 'home', dx0 = (HOME.door[0] + HOME.door[1]) / 2;
    if (tin !== here) {
        if (here) { if (Math.abs(b0.x - dx0) > 1.5 && b0.z > HOME.z0 + 2) { gx = dx0; gz = HOME.z0 + 4; } else { gx = dx0; gz = HOME.z0 - 8; } }
        else if (Math.abs(b0.x - dx0) > 1.5 || b0.z < HOME.z0 - 9 || b0.z > HOME.z0 + 1.5) { gx = dx0; gz = HOME.z0 - 6; if (Math.hypot(gx - b0.x, gz - b0.z) < 1) gz = HOME.z0 + 4; } else { gx = dx0; gz = HOME.z0 + 4; }
    }
    const cv = centerVia(b0.x, b0.z, gx, gz);
    if (cv.on) { gx = cv.x; gz = cv.z; }
    else if (!here && !tin) { const g = aroundBuildings(b0.x, b0.z, gx, gz); gx = g.x; gz = g.z; }
    const dx = gx - b0.x, dz = gz - b0.z, d = Math.hypot(dx, dz);
    if (Math.hypot(a.x - b0.x, a.z - b0.z) < (a.r || 1.2)) { P.auto = null; if (a.res) a.res(true); return out; }
    if (clockT > a.until) { P.auto = null; if (a.res) a.res(false); return out; }
    if (d < 0.3) return out;
    out.mx = dx / d; out.mz = dz / d;
    // stuck against something: hop and sidestep
    if (b0.onGround && Math.hypot(b0.vx, b0.vz) < 2 && clockT - (a.hop || 0) > 0.6) { a.hop = clockT; out.jump = true; a.side = (a.side || 1) * -1; }
    out.hold = clockT - (a.hop || 0) < 0.45;
    if (clockT - (a.hop || 0) < 0.5) { out.mx += -dz / d * a.side * 0.8; out.mz += dx / d * a.side * 0.8; }
    return out;
}
// a building in the straight line to the target: its nearest corner that gets round it instead (the autopilot only)
function segHits(ax, az, bx, bz, x0, z0, x1, z1) {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dz = bz - az;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) {
        if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
        const r = q / p;
        if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        if (t0 > t1) return false;
    }
    return true;
}
// the Rescue Center's rooms: reception is the hub; the desk stands across it, so the way to the kennel hall goes round its east end
// (HOP: the two points to walk through, from a room to the one it leads to; the autopilot only)
const PARENT = { out: 'recep', wait: 'recep', office: 'recep', recepN: 'recep', hall: 'recepN' };
const HOP = { out: [[0, -460], [0, -474]], wait: [[-24, -488], [-16, -488]], office: [[24, -488], [16, -488]], recepN: [[17, -501], [17, -490]], hall: [[0, -512], [0, -504]] };
const roomAt = (x, z) => (!TW.inCenter(x, z) ? 'out' : z < CENTER.hallZ ? 'hall' : x < -CENTER.wingX ? 'wait' : x > CENTER.wingX ? 'office' : z < -497 ? 'recepN' : 'recep');
const viaOut = { x: 0, z: 0, on: false };
// the next point on the way when the target is in another room of the center than you are
function centerVia(px, pz, gx, gz) {
    viaOut.on = false;
    const r0 = roomAt(px, pz), r1 = roomAt(gx, gz);
    if (r0 === r1 || (r0 === 'out' && !inLot(px, pz))) return viaOut;
    const chain = [r1];
    while (PARENT[chain[chain.length - 1]]) chain.push(PARENT[chain[chain.length - 1]]);
    const k = chain.indexOf(r0);
    let a, b;
    if (k > 0) { const h = HOP[chain[k - 1]]; a = h[1]; b = h[0]; } else { const h = HOP[r0]; if (!h) return viaOut; a = h[0]; b = h[1]; }
    const to = Math.hypot(px - a[0], pz - a[1]) < 1.5 || Math.hypot(px - b[0], pz - b[1]) < Math.hypot(a[0] - b[0], a[1] - b[1]) - 1 ? b : a;
    viaOut.x = to[0]; viaOut.z = to[1]; viaOut.on = true;
    return viaOut;
}
const aroundOut = { x: 0, z: 0 };
function aroundBuildings(px, pz, gx, gz) {
    let bd = 1e9;
    aroundOut.x = gx; aroundOut.z = gz;
    for (const b of TW.BUILDINGS) {
        if (b.kind === 'center' || b.kind === 'bandstand') continue;
        const hw = b.w / 2, hd = b.d / 2;
        if (Math.abs(px - b.x) < hw + 0.3 && Math.abs(pz - b.z) < hd + 0.3) continue;
        if (Math.abs(gx - b.x) < hw && Math.abs(gz - b.z) < hd) continue;
        const m0 = Math.abs(px - b.x) < hw + 1.6 && Math.abs(pz - b.z) < hd + 1.6 ? 0.3 : 1.6;
        const x0 = b.x - hw - m0, x1 = b.x + hw + m0, z0 = b.z - hd - m0, z1 = b.z + hd + m0;
        if (!segHits(px, pz, gx, gz, x0, z0, x1, z1)) continue;
        const d = Math.hypot(b.x - px, b.z - pz);
        if (d >= bd) continue;
        let pd = 1e9, cxB = 0, czB = 0, found = false;
        for (const [cx, cz] of [[x0 - 3, z0 - 3], [x1 + 3, z0 - 3], [x0 - 3, z1 + 3], [x1 + 3, z1 + 3]]) {
            if (Math.hypot(cx - px, cz - pz) < 3 || segHits(px, pz, cx, cz, x0, z0, x1, z1)) continue;
            const q = Math.hypot(cx - px, cz - pz) + Math.hypot(gx - cx, gz - cz);
            if (q < pd) { pd = q; cxB = cx; czB = cz; found = true; }
        }
        if (found) { bd = d; aroundOut.x = cxB; aroundOut.z = czB; }
    }
    return aroundOut;
}

// =====================================================================================
// The camera: behind you (drag to turn, wheel / pinch to zoom). Indoors it is a third-person camera in the room with you: closer (8 to 11
// studs) and at a natural pitch, on a damped spring arm that pulls in when a wall, a doorway's edge or the ceiling is between you and it
// =====================================================================================
const cam = { yaw: Math.PI * 2, pitch: 0.28, dist: isTouch ? 22 : 20 };
let camD = 18, camSens = 1, camSnap = true, camFree = false, camTouch = -9;
// inside a building: how far (0..1) the camera has eased into its indoor look, the pitch it's looking down at, a moment of grace after going
// in or out, and how far the arm has lifted the camera (extra pitch) because a wall squeezes it close to you
let camIn = 0, camPitch = 0.28, camGrace = 0, camWas = '', camInV = 0, camDV = 0, camLift = 0, camLiftV = 0;
// (the lowest it ever looks up from: the camera is never below your head looking up at you, in a doorway, under a canopy or anywhere)
const PITCH_MIN = 0.06;
// a value eased towards its target without a jolt (a critically damped spring, the same at any frame rate): returns the new value; v is
// the rate it's moving at, kept in the box { v } so it carries from frame to frame
const damp = { v: 0 };
function smoothTo(cur, target, v, smoothT, dt) {
    const w = 2 / smoothT, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = cur - target, tmp = (v + w * ch) * dt;
    damp.v = (v - w * tmp) * e;
    return target + (ch + tmp) * e;
}
const IN_PITCH = [0.17, 0.36];   // indoors the pitch is held to a natural 10 to 20 degrees
const IN_DIST = [8, 11];         // and the camera sits this far behind you (the zoom picks within it)
const ARM_R = 1.6;               // the arm's radius indoors: the camera keeps this far from every wall, doorway edge and the ceiling (its near plane is 0.8)
const PLUG_DEPTH = 5;            // once you're this far in from the front door, the doorway is shut to the camera too (it never looks out of the room)
const dirV = new V3(), aheadV = new V3(), pivotV = new V3(), backV = new V3(), camPos = new V3(), lookV = new V3();
let pivotY = 5;
function lookDir(o) { const p = camPitch, cp = Math.cos(p); return o.set(-Math.sin(cam.yaw) * cp, -Math.sin(p), -Math.cos(cam.yaw) * cp); }
const snapV = new V3(), LXv = new V3(), LYv = new V3(), UPv = new V3(0, 1, 0), shadowAt = new V3();
function snapShadow(p) {
    const LZD = SUN_DIRECTION;
    LXv.copy(UPv).cross(LZD).normalize(); LYv.copy(LZD).cross(LXv);
    const c = sun.shadow.camera, texel = (c.right - c.left) / sun.shadow.mapSize.x;
    const a = Math.round(p.dot(LXv) / texel) * texel, b = Math.round(p.dot(LYv) / texel) * texel;
    snapV.copy(LXv).multiplyScalar(a).addScaledVector(LYv, b).addScaledVector(LZD, p.dot(LZD));
    sun.target.position.copy(snapV);
    sun.position.copy(snapV).addScaledVector(LZD, 200);
}
// the front doors' openings, shut to the camera (a box each, in the doorway) while you're well inside: it stays in the room
const CAM_PLUGS = [
    { min: [HOME.door[0], 0, HOME.z0 - 1], max: [HOME.door[1], HOME.dh, HOME.z0 + 0.5], inside: 'home', side: 1, at: HOME.z0 + 0.5, big: 1 },
    { min: [CENTER.door[0], 0, CENTER.z1 - 0.5], max: [CENTER.door[1], CENTER.dh, CENTER.z1 + 0.5], inside: 'center', side: -1, at: CENTER.z1 - 0.5, big: 1 },
];
// how far along a ray (from o, towards d) the solid things near it begin (the camera's backing out of the way of a building, a lamp post...);
// maxT when none does. (The same boxes as world.js rayBoxes, in a list of its own.)
const camNear = [];
function rayCam(o, d, maxT) {
    let best = maxT;
    const list = solidsNear(o.x, o.z, camNear);
    for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.edge || c.tree || c.max[1] - c.min[1] < 3 || Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]) < 2.2) continue;
        let t0 = 0, t1 = best, ok = true;
        for (let a = 0; a < 3; a++) {
            const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z;
            if (Math.abs(da) < 1e-6) { if (oa < c.min[a] || oa > c.max[a]) { ok = false; break; } continue; }
            let ta = (c.min[a] - oa) / da, tb = (c.max[a] - oa) / da;
            if (ta > tb) { const t = ta; ta = tb; tb = t; }
            if (ta > t0) t0 = ta;
            if (tb < t1) t1 = tb;
            if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 < best) best = t0;
    }
    return best;
}
// the spring arm indoors: how far along the ray (from the pivot at your head, towards d) the camera may go before a wall, a doorway's edge, a
// tall piece of furniture or the ceiling is within r of it: each solid is grown by r all round (so the camera's lens never reaches into it,
// whatever angle it meets it at). Nothing below head height ever blocks it (it looks over the desks and sofas). A box the pivot is already
// close to is grown only as far as the gap (standing by a wall, the camera still backs away from it).
function rayArm(o, d, maxT, r) {
    let best = maxT;
    const list = solidsNear(o.x, o.z, camNear), n = list.length;
    for (let i = 0; i < n; i++) {
        const c = list[i];
        if (c.edge || c.tree || c.max[1] <= o.y + 0.5) continue;
        if (c.min[1] < 10 && (c.max[1] - c.min[1] < 3 || Math.max(c.max[0] - c.min[0], c.max[2] - c.min[2]) < 2.2)) continue;
        best = armBox(o, d, c, r, best);
    }
    return best;
}
// one box for the arm (grown by r, or by the gap to it when the pivot is nearer than that): the distance along the ray where it begins, or best
function armBox(o, d, c, r, best) {
    const gx = Math.max(c.min[0] - o.x, 0, o.x - c.max[0]), gy = Math.max(c.min[1] - o.y, 0, o.y - c.max[1]), gz = Math.max(c.min[2] - o.z, 0, o.z - c.max[2]);
    const rr = Math.min(c.big || c.min[1] >= 10 || c.max[1] - c.min[1] >= 12 ? r : r * 0.6, Math.max(gx, gy, gz) - 0.05);
    if (rr < 0.05) return best;
    let t0 = 0, t1 = best;
    for (let a = 0; a < 3; a++) {
        const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z, lo = c.min[a] - rr, hi = c.max[a] + rr;
        if (Math.abs(da) < 1e-6) { if (oa < lo || oa > hi) return best; continue; }
        let ta = (lo - oa) / da, tb = (hi - oa) / da;
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) return best;
    }
    return t0 < best ? t0 : best;
}
function updateCamera(dt0) {
    // (a long frame, the first look at a new room, doesn't throw the camera: its springs never take more than a short step)
    const dt = Math.min(dt0, 0.04);
    const b = P.b, portrait = VIEW.portrait, ride = S.riding ? activeEntry() : null, mounted = !!ride || S.wagon, inside = P.inside;
    // on a drive: the camera swings round behind the van (a drag turns it, and it stays where you put it for a moment)
    if (TRIP.on && clockT - camTouch > 2.2) cam.yaw = lerpA(cam.yaw, P.facing + Math.PI, 1 - Math.exp(-dt * 1.5));
    // inside a building the camera eases (a spring) into its indoor look: a natural pitch and a shorter arm; out again it eases back to yours
    if (camWas !== inside) { camWas = inside; camGrace = 0.7; }
    if (camGrace > 0) camGrace -= dt;
    if (camSnap) camIn = inside ? 1 : 0;
    camIn = smoothTo(camIn, inside ? 1 : 0, camInV, 0.6, dt); camInV = damp.v;
    const pBase = Math.max(cam.pitch, PITCH_MIN);
    camPitch = pBase + (clamp(pBase, IN_PITCH[0], IN_PITCH[1]) - pBase) * camIn + camLift;
    lookDir(dirV);
    const fx = P.vx, fz = P.vz, gy = P.vy + 4.8 + (ride ? ride.pet.seat.dy : 0);
    if (camSnap || (pivotV.x - fx) ** 2 + (pivotV.z - fz) ** 2 > 900) { pivotV.set(fx, gy, fz); pivotY = gy; camSnap = false; }
    else {
        const kx = 1 - Math.exp(-dt * 16);
        pivotV.x += (fx - pivotV.x) * kx; pivotV.z += (fz - pivotV.z) * kx;
        pivotY += (gy - pivotY) * (1 - Math.exp(-dt * (b.onGround ? 10 : 6)));
        pivotV.y = pivotY;
    }
    backV.copy(dirV).negate();
    const outD = TRIP.on ? (portrait ? 42 : 33) : cam.dist + (portrait ? 7 : 0) + (ride ? (species(ride.d.sp).fly ? 9 : 5) : S.wagon ? 4 : 0);
    const inD = clamp(cam.dist * 0.5, IN_DIST[0], IN_DIST[1]) + (portrait ? 2.5 : 0) + (mounted ? 2 : 0);
    const want = outD + (inD - outD) * camIn;
    let lim = want;
    // the camera backs away from whatever's solid between you and it. Indoors: the spring arm (a lens-sized margin all round, the ceiling too,
    // and once you're well in, the front doorway as well: it never looks out of the room); outdoors: the buildings and walls behind you
    if (!camFree) {
        if (inside) {
            lim = Math.min(lim, rayArm(pivotV, backV, want + 1, ARM_R));
            // (and from where you'll be in a moment: the arm starts to shorten before a doorway's edge or a wall comes between you and the
            // camera, so it eases in ahead of it rather than being caught by it)
            if (b.vx * b.vx + b.vz * b.vz > 4) { aheadV.set(pivotV.x + b.vx * 0.22, pivotV.y, pivotV.z + b.vz * 0.22); lim = Math.min(lim, rayArm(aheadV, backV, want + 1, ARM_R) + 0.4); }
            // (the front doorway: free to the camera while you're at the door, shut once you're well in, eased between: it glides in behind you)
            const door = CAM_PLUGS.find((c) => c.inside === inside), depth = door ? (b.z - door.at) * door.side : 0, k = clamp((depth - 1) / (PLUG_DEPTH + 1), 0, 1);
            if (door && k > 0) { const t = armBox(pivotV, backV, door, ARM_R, want + 1); if (t < lim) lim += (t - lim) * k; }
        } else lim = Math.min(lim, rayCam(pivotV, backV, lim + 1) - 0.8);
    }
    lim = Math.max(inside ? 0.5 : 2, lim);
    // (a wall squeezing the arm lifts the camera over your head, looking down at you, rather than leaving it at your shoulder; it settles back
    // when the room opens up. It's never lower than your head)
    const squeeze = clamp(1 - lim / want, 0, 1), liftTo = squeeze > 0.3 ? (squeeze - 0.3) / 0.7 * 0.6 : 0;
    camLift = smoothTo(camLift, liftTo, camLiftV, 0.4, dt); camLiftV = damp.v;
    // (it comes in fast and goes out slowly, both eased: a wall that appears is cleared in a few frames, not in one jump; a moment after going
    // in or out it's let lag further behind, so stepping through a door doesn't snap it)
    camD = smoothTo(camD, lim, camDV, lim < camD ? (camGrace > 0 ? 0.45 : 0.12) : 0.55, dt); camDV = damp.v;
    { const slack = camGrace > 0 ? 10 : 6; if (camD > lim + slack) { camD = lim + slack; if (camDV > 0) camDV = 0; } }
    camPos.copy(pivotV).addScaledVector(backV, camD);
    { const cf = floorY(camPos.x, camPos.z) + 0.8; if (camPos.y < cf) camPos.y = cf; }
    camera.position.copy(camPos);
    camera.lookAt(lookV.copy(camPos).addScaledVector(dirV, 30));
    const wantFov = (portrait ? 86 : 70) + (mounted ? 4 : 0) + (TRIP.on ? 4 : 0);
    if (Math.abs(camera.fov - wantFov) > 0.01) { camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-dt * 6)); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    if (me) { me.root.visible = camD > 2.4; me.labelScale(clamp(camD / 20, 0.45, 1)); }
}

// =====================================================================================
// Input
// =====================================================================================
const keys = {};
const touchMove = { x: 0, y: 0 };
let running = false, touchJump = false;
// Boxity's screens: a panel or a card opening is reported (ads.screen), its closing too (hideScreen, in ui.js), and play itself
// pauses and resumes round them (gameplayEnd / gameplayStart)
let adShown = '', playing = false;
function adNow(kind) { const k = kind || 'gameplay'; if (k === adShown) return; adShown = k; BX.adScreen(k); }
function setPlaying(on) { if (on === playing) return; playing = on; if (on) BX.gameplayStart(); else BX.gameplayEnd(); }
function clearInput() { for (const k in keys) keys[k] = false; touchJump = false; P.holdSprint = false; }
actions.onPanel = (open, kind) => {
    clearInput();
    if (!running) return;
    if (open) { adNow('panel'); setPlaying(false); } else if (UI.cardOpen()) adNow('results'); else { adNow(); setPlaying(true); }
    void kind;
};
// ESC and the pad's back button close the layer that is on top: a question first, then a card (it is drawn over the panels), then a panel
function closeLayer() { if (!$('#confirm').hidden) return closeTop(); return UI.closeCard() || closeTop(); }
actions.onCard = (open, kind) => {
    clearInput();
    if (!running) return;
    if (open) { adNow(kind === 'panel' ? 'panel' : 'results'); setPlaying(false); } else if (anyPopup()) adNow('panel'); else { adNow(); setPlaying(true); }
};
addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) { if (e.key === 'Escape') { e.target.blur(); closeLayer(); } return; }
    if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
    if (!running) return;
    if (e.code === 'Escape' && !e.repeat) { if (closeLayer()) return; if (bedM.on) { actions.bedCancel(); return; } if (BX.isEmbedded()) BX.showPortalMenu(); else openPanel('settings'); return; }
    if (UI.friendOn() && !e.repeat && (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter')) { UI.friendPress(); return; }
    if (UI.talkOn() && !e.repeat && /^(Digit|Numpad)[123]$/.test(e.code)) { UI.talkPick(+e.code.slice(-1) - 1); return; }
    // (a card's main button from the keyboard: HOORAY!, MAKE FRIENDS, DONE)
    if (UI.cardOpen() && !anyPopup() && !e.repeat && (e.code === 'Enter' || e.code === 'KeyE')) { UI.cardDefault(); return; }
    keys[e.code] = true;
    if (e.repeat || anyPopup() || UI.cardOpen()) return;
    if (e.code === 'Space') P.jumpPress = clockT;
    if (e.code === 'KeyE') { if (bedM.on) actions.bedPlace(); else usePrompt(); }
    if (e.code === 'KeyF' || e.code === 'KeyT') doThrow();
    if (e.code === 'KeyV') toggleRide();
    if (e.code === 'KeyM') actions.toggleSound();
    if (e.code === 'KeyQ') openPanel('quests');
    if (e.code === 'KeyG') openPanel('shop');
    if (e.code === 'KeyJ') openPanel('jobs');
    if (e.code === 'KeyH') openPanel('finds');
    if (e.code === 'KeyB') openPanel('pets');
    if (e.code === 'KeyL') openPanel('album');
    if (e.code === 'KeyR') { if (bedM.on) actions.bedRotate(); else goHome(); }
    // (never P: on CrazyGames it opens Boxity's pause menu)
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; touchJump = false; drags.clear(); pinchD = 0; P.holdSprint = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const drags = new Map();
let pinchD = 0;
canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    if (!running || anyPopup()) return;
    canvas.setPointerCapture(e.pointerId);
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, at: performance.now() });
    if (drags.size === 2) { const [a, b] = [...drags.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', (e) => {
    const d = drags.get(e.pointerId);
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) d.moved = true;
    if (drags.size === 2) {
        const [a, b] = [...drags.values()], nd = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchD) cam.dist = clamp(cam.dist * pinchD / Math.max(20, nd), 8, 44);
        pinchD = nd;
    } else if (d.moved) {
        const k = (e.pointerType === 'touch' ? 0.0068 : 0.0045) * camSens;
        cam.yaw -= (e.clientX - d.x) * k;
        cam.pitch = clamp(cam.pitch + (e.clientY - d.y) * k, PITCH_MIN, 1.3);
        camTouch = clockT;
    }
    d.x = e.clientX; d.y = e.clientY;
});
const endDrag = (e) => { drags.delete(e.pointerId); if (drags.size < 2) pinchD = 0; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', (e) => { drags.delete(e.pointerId); pinchD = 0; });
canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist + Math.sign(e.deltaY) * 2, 8, 44); e.preventDefault(); }, { passive: false });
(function touchControls() {
    const stick = $('#stick'), knob = $('#knob');
    let id = null, rect = null;
    const set = (e) => {
        const r = rect;
        let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        const max = r.width / 2, l = Math.hypot(dx, dy);
        if (l > max) { dx *= max / l; dy *= max / l; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        touchMove.x = dx / max; touchMove.y = dy / max;
    };
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; rect = stick.getBoundingClientRect(); stick.setPointerCapture(id); set(e); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; touchMove.x = touchMove.y = 0; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    const jb = $('#jumpBtn');
    jb.addEventListener('pointerdown', (e) => { e.preventDefault(); jb.setPointerCapture(e.pointerId); if (UI.friendOn()) { UI.friendPress(); return; } P.jumpPress = clockT; touchJump = true; jb.classList.add('on'); });
    const jEnd = () => { touchJump = false; jb.classList.remove('on'); };
    jb.addEventListener('pointerup', jEnd); jb.addEventListener('pointercancel', jEnd);
    const sb = $('#sprintBtn');
    sb.addEventListener('pointerdown', (e) => { e.preventDefault(); sb.setPointerCapture(e.pointerId); sb.classList.add('on'); P.holdSprint = true; });
    const sEnd = () => { sb.classList.remove('on'); P.holdSprint = false; };
    sb.addEventListener('pointerup', sEnd); sb.addEventListener('pointercancel', sEnd);
})();
let touchesDown = 0;
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') touchesDown++; }, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { if (e.pointerType === 'touch') touchesDown = Math.max(0, touchesDown - 1); }, true);
addEventListener('blur', () => { touchesDown = 0; });
// A button: a click (a second finger makes no click: its lift is the tap)
function tapOn(el, fn) {
    if (!el) return;
    let id = null, at = 0;
    el.addEventListener('pointerdown', (e) => { id = e.pointerType === 'touch' && touchesDown > 1 ? e.pointerId : null; });
    el.addEventListener('pointerup', (e) => {
        if (e.pointerId !== id) return;
        id = null;
        if (el.disabled) return;
        const r = el.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { at = performance.now(); fn(); }
    });
    el.addEventListener('pointercancel', () => { id = null; });
    el.addEventListener('click', () => { if (performance.now() - at > 700) fn(); });
}
actions.tapOn = tapOn;
tapOn($('#promptBtn'), usePrompt);
tapOn($('#tripSkip'), skipTrip);
tapOn($('#waitSkip'), skipWait);
// back home (R), Boxity's Reset Character: the server is told first (a jump that long is refused as a move), then a quick fade
let warpAt = -9;
function warp(to) {
    if (P.act) endAct(false);
    if (switching || clockT - warpAt < 2.3) return;
    warpAt = clockT;
    if (TRIP.on) tripOver();
    P.exit = null;
    if (LOAD.state) unloadPet();
    if (bedM.on) bedCancel();
    net.send('warp', { to });
    if (to === 'home') warpTo(SPOTS.homeDoor.x, 0, SPOTS.homeDoor.z - 4, Math.PI); else warpTo(SPAWN.x, 0, SPAWN.z, SPAWN.ry);
}
function goHome() { warp('home'); }
actions.goHome = goHome;
actions.goSpawn = () => warp('spawn');

// ----- controller -----
let padMode = false, padSeen = 0;
function setPadMode(on) { if (padMode === on) return; padMode = on; document.body.classList.toggle('pad', on); $('#promptBtn').querySelector('kbd').textContent = on ? 'Y' : 'E'; if (!on) padNav.clear(); }
const padOff = () => { if (padMode) setPadMode(false); };
addEventListener('keydown', padOff, true);
addEventListener('pointerdown', padOff, true);
onGamepadConnection((g, on) => { if (on) { toast('Controller ready!', GREEN); setPadMode(true); } else { toast('Controller disconnected', GOLD); setPadMode(false); } });
function padButtons(dt) {
    if (!pad.connected) return;
    if (pad.lastUsed !== padSeen) { padSeen = pad.lastUsed; setPadMode(true); if (pad.pressed.size && audioSuspended()) resumeAudio(); }
    if (!running) return;
    const menu = padNav.frame(performance.now(), dt, padMode);
    document.body.classList.toggle('padmenu', !!menu && padMode);
    if (!padMode) return;
    if (UI.friendOn() && pad.pressed.has('Y')) { UI.friendPress(); return; }
    if (pad.pressed.has('START')) { if (!closeTop()) openPanel('settings'); return; }
    if (menu === 'back') { closeLayer(); return; }
    if (menu) return;
    if (pad.pressed.has('A')) P.jumpPress = clockT;
    if (pad.pressed.has('Y')) { if (bedM.on) actions.bedPlace(); else usePrompt(); }
    if (pad.pressed.has('B') || pad.pressed.has('LT')) doThrow();
    if (pad.pressed.has('LB')) toggleRide();
    if (pad.pressed.has('RB') && bedM.on) actions.bedRotate();
    if (pad.pressed.has('BACK')) openPanel('pets');
    for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT']) if (pad.pressed.has(d)) { padNav.enterHud(d); return; }
}

// =====================================================================================
// Everyone else in town (smoothed on the server's clock), each with the pet at their side
// =====================================================================================
const remotes = new Map();
const smp = { x: 0, y: 0, z: 0, ry: 0, a: 0, speed: 0 };
class Remote {
    constructor(p, id) {
        this.id = id;
        this.char = new Char({ name: p.name, title: p.title });
        this.char.setAvatar(p.av);
        this.av = p.av; this.track = new Track(); this.air = false; this.prevY = p.y; this.vy = 0;
        this.pet = null; this.petKey = ''; this.petD = null; this.mode = ''; this.fetch = null;
        this.van = null; this.vanLeft = -1; this.vx = 0; this.vz = 0; this.vry = 0; this.tripDir = 'out'; this.tripAt = 0;
        this.ctx = { x: p.x, y: p.y, z: p.z, ry: p.ry, speed: 0, air: false, vy: 0, ground: floorY };
    }
    // the pet at their side (the room's state packs it into one string)
    syncPet(packed) {
        if (packed === this.petKey) return;
        this.petKey = packed;
        const d = unpackPet(packed);
        this.petD = d;
        if (!d) { if (this.pet) { this.pet.dispose(); this.pet = null; this.fetch = null; } this.mode = ''; return; }
        if (!this.pet) { this.pet = createPet(d); scene.add(this.pet.root); this.mode = ''; } else this.pet.setDesc(d);
    }
    update(p, dt, t) {
        this.track.push(p.t, p.x, p.y, p.z, p.ry, p.anim);
        const rt = net.now() - this.track.delayFor(dt);
        if (!this.track.sample(rt, smp, dt)) { smp.x = p.x; smp.y = p.y; smp.z = p.z; smp.ry = p.ry; smp.a = p.anim; smp.speed = 0; }
        const air = smp.a === 2, vy = dt > 0 ? (smp.y - this.prevY) / dt : 0;
        this.vy += (vy - this.vy) * Math.min(1, dt * 12);
        const veh = this.pet && p.veh === 'pet' ? 'pet' : p.veh === 'wagon' ? 'wagon' : '';
        if (this.air && !air && !veh) this.char.squash(0.6);
        if (!this.air && air && this.vy > 3 && !veh) this.char.stretch(0.5);
        this.air = air; this.prevY = smp.y;
        if (p.av !== this.av) { this.av = p.av; this.char.setAvatar(p.av); }
        if (p.name !== this.tagName || p.title !== this.tagTr) { this.tagName = p.name; this.tagTr = p.title; this.char.setLabel(p.name, p.title); }
        this.char.setTrail(p.trail);
        this.syncPet(p.pet || '');
        if (p.trip) { this.drive(p, dt, t); return; }
        this.tripAt = 0;
        if (this.van) this.parkVan(dt);
        const pet = this.pet;
        if (pet && !this.fetch) {
            const mode = veh === 'pet' ? 'ride' : veh === 'wagon' ? 'carry' : 'follow';
            if (mode !== this.mode) {
                this.mode = mode;
                if (mode === 'ride') pet.setMode('ride', {}); else if (mode === 'carry') { const q = SEATS.wagon.pet; pet.setMode('carry', { x: q.x, y: q.y, z: q.z, fit: SEATS.wagon.fit }); } else pet.setMode('follow', {});
            }
        }
        this.char.setMount(veh, pet && pet.seat);
        this.char.setHeld(veh ? '' : p.item || (p.tool === 'ball' && pet ? 'ball' : ''));
        const d2 = camera.position.distanceToSquared(FX.tmpV.set(smp.x, smp.y + 3, smp.z)), near = d2 < (lowQ ? 150 * 150 : 240 * 240) && d2 > 25;
        this.char.setVisible(near);
        const c = this.ctx;
        c.x = smp.x; c.y = smp.y; c.z = smp.z; c.ry = smp.ry; c.speed = smp.speed; c.air = air; c.vy = this.vy;
        if (pet) { pet.setVisible(near); pet.update(dt, c); }
        this.x = smp.x; this.y = smp.y; this.z = smp.z;
        if (near) {
            this.char.fitLabel(Math.sqrt(d2));
            const far = d2 > 90 * 90, posed = p.anim === 3 && p.pose;
            const q = remSt; q.x = smp.x; q.y = smp.y; q.z = smp.z; q.ry = smp.ry; q.air = air; q.moving = (smp.a === 1 || smp.speed > 2) && !posed; q.speed = smp.speed; q.vy = this.vy; q.far = far; q.pose = posed ? p.pose : null; q.sprint = smp.speed > 20; q.tilt = 0; q.roll = 0;
            q.splay = veh === 'pet' && this.petD ? splayOf(this.petD.sp) : 0.45;
            this.char.update(dt, t, q);
            if (!far && q.moving && !q.air && d2 < 40 * 40 && t - (this.sndT || -9) > 0.34) { this.sndT = t; playAsmr(veh === 'pet' ? 'paw' : 'grass', 0.1 * (1 - Math.sqrt(d2) / 45), 0.95 + RND() * 0.2); }
        }
    }
    // on a drive in their Rescue Van: the van where the trip's start time puts it, them at the wheel, their pet beside them (going out) or in the back
    drive(p, dt, t) {
        const i = p.trip.indexOf(':'), dir = p.trip.slice(0, i) === 'back' ? 'back' : 'out', at = +p.trip.slice(i + 1) || 0;
        vanPose(dir, (net.now() - at) / 1000, vq);
        this.tripDir = dir; this.tripAt = at;
        this.x = vq.x; this.y = 0; this.z = vq.z; this.vx = vq.x; this.vz = vq.z; this.vry = vq.ry; this.vanLeft = -1;
        const d2 = (camera.position.x - vq.x) ** 2 + (camera.position.z - vq.z) ** 2, near = d2 < (lowQ ? 260 : 400) ** 2;
        if (!this.van) this.van = createVan();
        const van = this.van, pet = this.pet;
        van.show(near);
        gateNote(vq.x, vq.z);
        if (near) { van.setLights(nightNow); van.setEngine(true); van.drive(dt, vq); }
        this.char.setMount('van', van.driver); this.char.setHeld('');
        this.char.setVisible(near);
        if (pet) {
            const m = 'van' + dir;
            if (this.mode !== m) { this.mode = m; this.fetch = null; petInVan(pet, dir === 'back' ? van.crate : van.passenger); }
            pet.setVisible(near);
            if (near) pet.update(dt, van.ctx);
        } else this.mode = '';
        if (near) {
            this.char.fitLabel(Math.sqrt(d2));
            const q = remSt; q.x = vq.x; q.y = 0; q.z = vq.z; q.ry = vq.ry; q.air = false; q.moving = false; q.speed = vq.v; q.vy = 0; q.far = d2 > 120 * 120; q.pose = null; q.sprint = false;
            q.steer = clamp(-vq.turn / 11, -1, 1); q.tilt = 0; q.roll = 0; q.splay = 0.45;
            this.char.update(dt, t, q); q.steer = 0;
        }
    }
    // their van stands where it pulled up for a few seconds, then it's gone (they're out and about now)
    parkVan(dt) {
        if (this.vanLeft < 0) { this.vanLeft = 6; this.van.setEngine(false); this.van.show(true); }
        this.vanLeft -= dt;
        if (this.vanLeft <= 0) { this.van.dispose(); this.van = null; return; }
        this.van.park(this.vx, this.vz, this.vry, dt);
    }
    dispose() { this.char.dispose(); if (this.pet) this.pet.dispose(); if (this.van) this.van.dispose(); }
}
const seenIds = new Set();
let syncRoom = null;
const eachPlayer = (p, id) => {
    const room = syncRoom;
    if (id === room.sessionId) { if (S.name !== p.name) { S.name = p.name; myLabel(); } return; }
    seenIds.add(id);
    let r = remotes.get(id);
    if (!r) { r = new Remote(p, id); remotes.set(id, r); BX.playerInRoom(p.name); }
    r.update(p, syncDt, syncT);
};
let syncDt = 0, syncT = 0;
function syncRemotes(dt, t) {
    const room = net.room;
    if (!room || !room.state || !room.state.players) return;
    seenIds.clear();
    syncRoom = room; syncDt = dt; syncT = t;
    room.state.players.forEach(eachPlayer);
    if (remotes.size !== seenIds.size) for (const [id, r] of remotes) if (!seenIds.has(id)) { r.dispose(); remotes.delete(id); }
}

// =====================================================================================
// Networking
// =====================================================================================
const BLOXITY_GAME_ID = import.meta.env.VITE_BLOXITY_GAME_ID || '';
// Hosted on Boxity: every connect resolves a pod through the Boxity matchmaker (never the fixed <id>.host route), a new Client from each
// answer, retried with a backoff while a server wakes up (up to a minute). Locally: the server that serves the page (or the dev server's
// game port). The page never works out where it is from its own address: Boxity tells it (BX.env()).
let relayId = '';
async function serverEndpoint() {
    if (BLOXITY_GAME_ID && BX.bloxity.available()) {
        const t0 = Date.now();
        let wait = 1200;
        while (Date.now() - t0 < 60000) {
            const r = await BX.resolveEndpoint(BLOXITY_GAME_ID);
            if (r && r.endpoint) { relayId = r.roomId || ''; if (r.cold) loadingText('Waking up a server…'); return r.endpoint; }
            loadingText('Waking up a server…');
            await sleep(wait); wait = Math.min(8000, wait * 1.6);
        }
        throw new Error('the Boxity matchmaker did not answer');
    }
    return import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:3247` : location.origin);
}
// a room by its id (?roomId= from Boxity's Open Rooms, a friend's invite, a CrazyGames invite)
async function joinById(roomParam, opts) {
    const [relay, rid] = roomParam.includes('~') ? roomParam.split('~') : ['', roomParam];
    if (relay) { const c = new Client(BX.env().playUrl.replace(/^http/, 'ws') + '/v1/ws/' + relay); relayId = relay; return c.joinById(rid, opts); }
    if (BLOXITY_GAME_ID) {
        const r = await fetch(BX.env().playUrl + '/v1/dir/' + BLOXITY_GAME_ID + '/list').then((x) => x.json()).catch(() => null);
        const e = r && Array.isArray(r.rooms) ? r.rooms.find((x) => x.id === rid || x.roomId === rid || x.colyseusRoomId === rid) : null;
        if (e && e.joinUrl) return new Client(e.joinUrl).joinById(rid, opts);
    }
    return null;
}
let lastMoveSent = 0, lastMoveKey = '';
const moveMsg = { x: 0, y: 0, z: 0, ry: 0, a: 0, v: 0, pose: '', ts: 0 };
function sendMove(force) {
    if (switching || !net.room) return;
    const now = performance.now();
    if (!force && now - lastMoveSent < 66) return;
    const b = P.b, a = P.act ? 3 : !b.onGround ? 2 : P.moving ? 1 : 0, pose = P.act ? P.act.pose || 'work' : '';
    const x = Math.round(b.x * 100) / 100, y = Math.round(b.y * 100) / 100, z = Math.round(b.z * 100) / 100, ry = Math.round(P.facing * 1000) / 1000;
    const key = x + ',' + y + ',' + z + ',' + ry + ',' + a + pose;
    if (!force && key === lastMoveKey && now - lastMoveSent < 500) return;
    lastMoveKey = key; lastMoveSent = now;
    const m = moveMsg;
    m.x = x; m.y = y; m.z = z; m.ry = ry; m.a = a; m.v = Math.round(Math.hypot(b.vx, b.vz)); m.pose = pose; m.ts = Math.round(net.now());
    net.send('move', m);
}
function playerUid() {
    let uid = storageGet('ph1_uid');
    if (!uid) { uid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); storageSet('ph1_uid', uid); }
    return uid;
}
let gotProfile = false, lastGems = 0, lastCoins = 0, epochSet = false, connLost = false;
const petOf = (id) => (S.pets || []).find((x) => x.id === id) || null;
async function connect(name, endpoint) {
    const id = BX.identity();
    const opts = { uid: playerUid(), name: name || id.name, token: id.token, av: packAvatar(BX.currentAvatar()), save: storageGet('ph1_save') || '' };
    let room = null;
    const wantRoom = new URLSearchParams(location.search).get('roomId');
    if (wantRoom && !connect.tried) { connect.tried = true; try { room = await joinById(wantRoom, opts); } catch (e) { room = null; } }
    if (!room) { const url = endpoint || await serverEndpoint(); room = await new Client(url).joinOrCreate('town', opts); }
    net.room = room;
    net.bloxity = false;
    BX.updateRoom(relayId ? relayId + '~' + room.roomId : room.roomId);
    room.onMessage('hello', (m) => { net.offset = m.now - Date.now(); if (!epochSet) { epochSet = true; setEpoch(m.now - 300000); } net.bloxity = !!m.bloxity; pingSend(); });
    room.onDrop(() => { toast('Connection lost: reconnecting…', GOLD); });
    room.onReconnect(() => { toast('Back online!', GREEN); });
    room.onMessage('pong', onPong);
    room.onMessage('profile', (m) => {
        const first = !gotProfile;
        if (m.save) storageSet('ph1_save', m.save);
        delete m.now; delete m.save;
        const wasRiding = S.riding, wasWagon = S.wagon;
        Object.assign(S, m);
        S.profileAt = Date.now();
        S.x2 = (S.x2Until || 0) > net.now();
        gotProfile = true;
        if (!first && m.gems > lastGems) UI.bump('#gemsBox');
        if (!first && m.coins > lastCoins) UI.bump('#coinsBox');
        lastGems = m.gems; lastCoins = m.coins;
        onProfile(wasRiding, wasWagon);
    });
    room.onMessage('toast', (m) => toast(m.text, m.color));
    room.onMessage('coins', (m) => { if (!running) return; if (!m.at) floatText('+' + fmt(m.n), '#ffe24a', FX.tmpV.set(P.b.x, P.b.y + 7.5, P.b.z), 4.2, true, 'coin'); else floatText('+' + fmt(m.n), '#ffe24a', FX.tmpV.set(m.at.x, P.b.y + 8, m.at.z), 4.2, true, 'coin'); UI.flyCoins(Math.min(8, 2 + Math.floor(m.n / 50))); sfx('coin', 1 + Math.min(4, Math.floor(m.n / 40))); });
    room.onMessage('gems', (m) => { if (!running) return; floatText('+' + m.n, '#ffffff', FX.tmpV.set(P.b.x + 1.5, P.b.y + 9, P.b.z), 3.6, true, 'gem'); sfx('gem'); });
    room.onMessage('xp', (m) => { if (!running || !m.up) return; bigText('LEVEL ' + m.lvl + '!', '#fff3b0'); sfx('levelup'); FX.sparkleColumn(P.b, 0x7de8ff); if (!lowQ) screenConfetti(40); });
    room.onMessage('taskDone', () => { sfx('task'); FX.sparkleColumn(P.b, 0xffe24a); if (!lowQ) screenConfetti(18); });
    room.onMessage('tripGo', (m) => { beginTrip(m.dir === 'back' ? 'back' : 'out', m.at, m.until, false); });
    room.onMessage('tripEnd', (m) => { endTripNow(m); });
    room.onMessage('called', () => { if (S.visit) WAIT.flag = true; updateVisit(); });
    room.onMessage('chosen', (m) => {
        const sp = species(m.sp), k = stalls[m.stall];
        if (k) k.pet.emote('joy');
        bigText('YOU MADE A FRIEND!', '#fff3b0'); sfx('reward');
        toast('Now see ' + COUNSELOR.name + ' in his office to adopt the ' + (sp ? sp.name : 'little one') + '.', GOLD);
        thinkT = 0;
    });
    room.onMessage('visitRefused', (m) => refusedVisit(m));
    // adopted: the certificate (the interview was good for the love it shows); the new one is at your side already, and Basil walks you out
    room.onMessage('adopted', (m) => {
        const sp = species(m.pet.sp);
        adoptFrom = { id: m.pet.id, x: P.b.x + 2.5, y: P.b.y, z: P.b.z + 2 };
        meeting = -1;
        sfx('adopt'); petVoice(sp, 0.9, 0, 0);
        confetti(FX.tmpV.set(P.b.x, P.b.y + 3, P.b.z)); screenConfetti(lowQ ? 40 : 90);
        UI.certCard(m, () => {
            const bs = props && props.basil;
            if (bs && inLot(P.b.x, P.b.z)) bs.walkTo(BASIL_WALK.slice(), 6.5, () => { bs.wave(3); basilBack = clockT + 10; });
            if (m.first) setTimeout(() => toast(sp.name + ' will follow you everywhere. Its needs are on the card at the top: keep them full and it grows!', GOLD), 900);
            thinkT = 0;
        });
    });
    room.onMessage('cared', (m) => {
        const e = myPets.get(m.id), C = CARE[m.k];
        if (e) { if (C.need && m.need !== null && m.need !== undefined) e.d[C.need] = m.need; if (m.k === 'cuddle') e.d.cu = net.now(); if (m.k === 'vet') e.d.sick = 0; e.pet.emote('heart'); petVoice(species(e.d.sp), 0.7, 0, stageOf(e.d)); if (m.k === 'wash') e.pet.emote('shake'); }
        sfx(m.k === 'vet' ? 'better' : 'heart');
        updateHud();
    });
    room.onMessage('refused', (m) => { if (P.act && P.act.kind === 'care') endAct(false); refusedLine(m.k, m.why, lastCareD || UI.activePet()); });
    room.onMessage('fetched', (m) => { const e = myPets.get(m.id); if (e) { e.d.fun = Math.min(100, e.d.fun + CARE.fetch.fill); if (m.love) e.pet.emote('heart'); else e.pet.emote('wiggle'); } sfx(m.love ? 'heart' : 'pop'); updateHud(); });
    room.onMessage('grew', (m) => {
        const e = myPets.get(m.id);
        if (e) { e.pet.setDesc({ stage: m.stage }); e.pet.emote('joy'); FX.sparkleColumn(e.pet.root.position, 0xff9ad8); confetti(e.pet.root.position); }
        sfx('grow', m.stage); petVoice(species(m.sp), 0.9, 0, m.stage);
        if (m.stage >= GROWN) screenConfetti(lowQ ? 50 : 120);
        UI.growCard(m);
    });
    room.onMessage('cheer', (m) => { const r = remotes.get(m.s); if (r && r.x !== undefined && running) { confetti(FX.tmpV.set(r.x, r.y + 4, r.z)); floatText(m.name + ' is all grown up!', '#ffd24a', FX.tmpV.set(r.x, r.y + 10, r.z), 6, true); sfx('pop'); } });
    room.onMessage('sick', (m) => { const d = petOf(m.id); toast((d ? d.name : 'Your pet') + ' isn\'t feeling well. Dr. Fern on Market Lane will help!', CORAL); sfx('denied'); });
    room.onMessage('cured', (m) => { const d = petOf(m.id); toast((d ? d.name : 'Your pet') + ' is all better!', GREEN); });
    room.onMessage('rehomed', (m) => { toast('Goodbye, little one: a loving new family is waiting.', GOLD); void m; });
    room.onMessage('albumNew', (m) => { const sp = species(m.sp); if (sp) toast('New in your Album: ' + sp.name + ' (' + m.n + ' of ' + SPECIES.length + ')', GOLD); });
    room.onMessage('albumReward', () => { sfx('reward'); });
    room.onMessage('raceGo', (m) => { race.on = true; race.i = 0; race.ack = 0; race.at = m.at; race.goAt = clockT; race.waitGo = 0; race.sentAt = clockT; ringsKey = ''; });
    room.onMessage('raceRing', (m) => { race.ack = Math.max(race.ack, (m.k | 0) + 1); });
    room.onMessage('raceDone', (m) => { raceOver(); sfx('finish'); setTimeout(() => sfx('medal', m.medal), 600); screenConfetti(m.medal === 0 ? 120 : 60); confetti(P.b); UI.raceCard(m); });
    // (a new job comes with a new level: its card waits for the level's own words to clear)
    room.onMessage('unlock', (m) => { const J = CF.job(m.id); setTimeout(() => { if (!running) return; popup(J ? J.icon : '', 'NEW JOB!', J ? J.name + ': pick it from JOBS' : m.text); sfx('reward'); }, 2800); });
    room.onMessage('quest', () => { sfx('quest'); });
    room.onMessage('found', (m) => { const H = HUNTS[m.h]; bigText(H.name.toUpperCase() + ': ' + m.n + ' OF ' + m.of, '#fff3b0'); });
    room.onMessage('huntDone', (m) => { popup(HUNTS[m.h].icon, 'ALL ' + HUNTS[m.h].name.toUpperCase() + ' FOUND!', 'Your prize: ' + m.reward); sfx('reward'); screenConfetti(90); });
    room.onMessage('bought', (m) => { sfx('buy'); if (m.kind !== 'treat') { screenConfetti(40); toast(m.name + ' is yours!', GREEN); } });
    room.onMessage('shiftDone', (m) => { const J = CF.job(m.id); UI.shiftCard({ J, shifts: m.shifts, rankUp: m.rankUp }); sfx('reward'); screenConfetti(50); });
    room.onMessage('code', (m) => UI.codeResult(m));
    room.onMessage('broke', (m) => UI.notEnough(m));
    room.onMessage('boards', (m) => { boards = m; setBoards(m); UI.setBoardsData(m); });
    room.onMessage('authed', (m) => { S.name = m.name; });
    room.onMessage('snap', (m) => { P.snaps++; if (P.act) endAct(false); teleport(m.x, m.y, m.z); });
    room.onMessage('emote', (m) => { const r = remotes.get(m.s); if (r && r.char.blox) playEmoteOn(r.char.blox, m.id); });
    room.onMessage('chat', (m) => { if (BX.hasChat()) return; const r = remotes.get(m.s); if (r) chatBubble(r.char.root, m.text); else if (m.s === room.sessionId && me) chatBubble(me.root, m.text); });
    room.onMessage('ball', (m) => {
        if (!running) return;
        const ball = balls.throw('ball', m.x, m.y, m.z, m.dx, m.dy, m.dz, null), r = remotes.get(m.s);
        // their pet runs after it and brings it back to them
        if (r && r.pet && r.mode === 'follow' && !r.fetch) { r.fetch = ball; r.pet.setMode('fetch', { target: ball.m.position, onGrab: () => balls.remove(ball), onDeliver: () => { r.fetch = null; r.mode = 'redo'; } }); }
    });
    room.onMessage('zoomies', (m) => { if (!running) return; if (m.on) { bigText('ZOOMIES IN CLOVER PARK!', '#fff3b0'); toast('Bring your pet into the ring: love and coins while it lasts!', GOLD); sfx('zoomies'); } });
    room.onMessage('dropsNew', () => { if (running) { toast('Treat baskets are floating down! Look for the beams of light.', GOLD); sfx('basket'); } });
    room.onMessage('dropTaken', (m) => { if (m.s !== room.sessionId && running) toast(m.name + ' grabbed a treat basket', '#b9aa98'); });
    room.onLeave((code) => {
        if (code === 4000) { $('#connectErr').textContent = 'You joined from somewhere else.'; }
        else $('#connectErr').textContent = 'Lost the connection to the server.';
        $('#start').hidden = false; $('#connectErr').hidden = false; $('#retryBtn').hidden = false; $('#loading').textContent = '';
        running = false; connLost = true;
        audioAway(true);
    });
    return room;
}
// what a new profile changes on screen (once the town's built)
function onProfile(wasRiding, wasWagon) {
    if (me) { myLabel(); me.setTrail(S.trail); }
    if (!hunts) { updateHud(); return; }
    syncMyPets();
    for (const e of myPets.values()) applyMode(e);
    syncMount();
    if (running && (S.riding || S.wagon) && !(wasRiding || wasWagon)) { FX.dust(FX.tmpV.set(P.b.x, P.b.y + 0.3, P.b.z), 8, 0.7, 0xe8f0d0); }
    syncBarn();
    // the drive: one under way (a reconnect) starts here; one the server has called off ends
    if (S.trip && !TRIP.on && myVan) beginTrip(S.trip.dir === 'back' ? 'back' : 'out', S.trip.at, S.trip.until, true);
    else if (S.trip && TRIP.on) { TRIP.at = S.trip.at; TRIP.until = S.trip.until; }
    else if (!S.trip && TRIP.on && clockT - TRIP.t0 > 2.5) tripOver();
    updateVisit();
    hunts.set(S.hunts); setHunts(S);
    ensureBall();
    if (P.act && P.act.kind === 'care' && !myPets.has(P.act.id)) endAct(false);
    if (P.act && P.act.kind === 'work' && !S.shift) endAct(false);
    // the Clover Run: a run already under way (a reconnect), or one the server called off
    if (S.race && !race.on && race.cd <= 0) { race.on = true; race.i = S.race.i | 0; race.ack = race.i; race.at = S.race.at; race.goAt = clockT; race.sentAt = clockT; ringsKey = ''; }
    else if (!S.race && race.on && clockT - race.goAt > 1.5) raceOver();
    if (race.on && !S.riding && clockT - race.goAt > 1.5) raceOver();
    if (bedM.on && !myPets.has(bedM.id)) bedCancel();
    UI.refreshPanels();
    updateHud();
    think();
}
let switching = false;
async function warpTo(x, y, z, yaw) {
    switching = true;
    await fadeOut();
    switching = false;
    teleport(x, y || 0, z, yaw);
    fadeIn();
    FX.sparkleColumn(P.b, 0xffe9a8);
}
function fadeOut() { $('#fade').style.opacity = 1; return sleep(260); }
function fadeIn() { $('#fade').style.opacity = 0; }
async function playEmoteOn(avatar, id) {
    if (!avatar) return;
    const cat = await BX.loadEmotes();
    const e = cat.get(id);
    if (e && e.clip) avatar.playEmote(e.clip);
}
function chatBubble(group, text) {
    if (!group) return;
    if (group.userData.bubbleLbl) { group.remove(group.userData.bubbleLbl); group.userData.bubbleLbl.material.map.dispose(); }
    const lb = billboard([{ t: text, c: '#ffffff', s: '#10203a', px: 44 }], 9, 1024, new V3(0, 11, 0), group);
    group.userData.bubbleLbl = lb;
    setTimeout(() => { if (group.userData.bubbleLbl === lb) { group.remove(lb); lb.material.map.dispose(); group.userData.bubbleLbl = null; } }, BX.bubbleSeconds() * 1000);
}
function onBoxityChat(m) {
    let root = null;
    if (m.isLocalPlayer) root = me && me.root;
    else { const uid = String(m.userId || '').replace(/^legion_/, ''); const room = net.room; if (uid && room && room.state) room.state.players.forEach((p, id) => { if (p.bx && p.bx === uid) { const r = remotes.get(id); if (r) root = r.char.root; } }); }
    if (!root) return;
    const text = BX.bubbleText(m);
    if (!BX.attachBubble(T, root, text)) chatBubble(root, text);
}
// the daily reward pops up between things
function offerDaily() {
    if (!running || anyPopup() || UI.cardOpen() || offerDaily.done || P.act || race.on || race.cd > 0 || bedM.on || P.inside || S.riding || meeting >= 0 || TRIP.on || S.visit) return;
    if (!dailyStatus(S.daily, net.now()).can) return;
    offerDaily.done = true;
    openPanel('daily');
}

// =====================================================================================
// Every frame
// =====================================================================================
let clockT = 0, slowT = 0, thinkT = 0, pingT = 0, metaT = 20, lowQ = false, dropKey = '', zoomOn = false, zoomRing = null, zoomT = 0;
// a few times a second: what each pet is doing, what E would do here, where the guide points, the buttons, the music
// the guide's last step at home: what will you call your new friend?
let nameAgain = 0;
function openNameCard() {
    const list = S.pets || [];
    let d = null;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].named === 0) { d = list[i]; break; }
    if (!d) return;
    nameAgain = clockT + 1e9;
    UI.nameCard(d.sp, (name) => { nameAgain = clockT + 4; net.send('petName', { id: d.id, name }); }, () => { nameAgain = clockT + 10; },
        { title: 'Welcome home!', sub: 'What will you call your ' + species(d.sp).name + '?', btn: 'THAT\'S MY NAME' });
}
function think() {
    if (!hunts) return;
    for (const e of myPets.values()) applyMode(e);
    findPrompt();
    computeGuide();
    if (!G.on && pointAt && clockT < pointUntil && SPOTS[pointAt] && !near(SPOTS[pointAt].x, SPOTS[pointAt].z, SPOTS[pointAt].r)) spotG(pointAt); else if (pointAt && clockT >= pointUntil) pointAt = '';
    const e = activeEntry(), mounted = S.riding || S.wagon;
    UI.setActions({ riding: S.riding, wagon: S.wagon, canRide: !!e && stageOf(e.d) >= GROWN, canThrow: !!e && !mounted && !bedM.on, throwWait: clockT - throwAt < CFG.throwGap || !!(e && e.fetch) });
    refreshRings();
    // the bed's task at home: the ghost comes up by itself
    const t = GUIDE[S.ti];
    if (running && t && t.kind === 'name' && !TRIP.on && !P.exit && !bedM.on && !P.act && !anyPopup() && !UI.cardOpen() && clockT > nameAgain && clockT > 2) openNameCard();
    if (t && t.kind === 'bed' && P.inside === 'home' && !bedM.on && e && !e.d.bed && bedM.dismissed !== S.ti && !P.act && !anyPopup() && !UI.cardOpen()) { bedM.on = true; bedM.id = e.id; bedM.r = 0; }
    // the town's song by day and its night variation; the ride's, the race's, the Zoomies'
    const b = P.b, inZoom = zoomOn && Math.abs(b.x - SPOTS.partyRing.x) < 60 && Math.abs(b.z - SPOTS.partyRing.z) < 60;
    setMusicIntensity2(race.on || race.cd > 0 ? 'race' : inZoom ? 'zoomies' : mounted || TRIP.on ? 'ride' : 'town');
}
const thinkInfo = { x: 0, z: 0, ry: 0, target: null, others: remotes, task: TL, zoomies: false };
function update(dt) {
    clockT += dt;
    const t = clockT;
    CU.uNow.value = rel(net.now());
    if (lowQ !== (getQuality() === 'low')) { lowQ = !lowQ; setFloatCap(lowQ ? 4 : 12); }
    // the time of day (everyone's sky is the server's clock)
    const ph = P.qaPhase ?? dayPhase(net.now()), nk = nightK(ph);
    setDayPhase(ph, nk); CU.uNight.value = nk; nightNow = nk;
    pumpAvatars();
    updateRace(dt);
    updateMe(dt);
    prof.mark('me');
    // inside your cottage or the Rescue Barn: its roof goes; a ride waits outside
    const ins = insideOf(P.b.x, P.b.z, P.b.y);
    if (ins !== P.inside) { P.inside = ins; setInside(ins); thinkT = 0; if (ins !== 'home') bedM.dismissed = -1; }
    if (ins && (S.riding || S.wagon) && once('offride', 1200)) { net.send(S.riding ? 'ride' : 'wagon', { on: false }); sfx('dismount'); }
    thinkT -= dt;
    if (thinkT <= 0) { thinkT = 0.12; think(); }
    updateBed();
    updatePrompt();
    updateVisit();
    updateLoad(dt);
    updateVan(dt);
    updateMyPets(dt);
    updateKennels(dt);
    prof.mark('pets');
    syncRemotes(dt, t);
    updateGates(dt);
    prof.mark('remotes');
    // the treat baskets from the room's state; Zoomies
    const st = net.room && net.room.state;
    if (st && st.drops !== dropKey) { dropKey = st.drops; const [seq, list] = String(dropKey).split(':'); drops.set(list ? list.split(',').filter((x) => x !== '').map(Number) : [], seq); }
    const zOn = !!st && st.partyEnd > net.now();
    if (zOn !== zoomOn) { zoomOn = zOn; zoomRing.visible = zOn; thinkT = 0; }
    if (zoomOn) updateZoomies(dt, t);
    if (st && st.barn !== barnSlot) { barnSlot = st.barn; syncBarn(); }
    drops.update(dt, t);
    vanList.length = 0;
    if (TRIP.on) addVan(TRIP.dir, (net.now() - TRIP.at) / 1000);
    remotes.forEach(addRemoteVan);
    props.update(dt, t, P.b, vansExtra);
    hunts.update(dt, t, P.b);
    balls.update(dt, floorY);
    if (bubbles) bubbles.update(dt, t);
    // the guide: the beacon over where you're going, the arrow by you
    const g = P.noGuide || !G.on ? null : G;
    if (g !== guideShown || (g && (g.x !== guideX || g.z !== guideZ || g.y !== guideY))) { guideShown = g; if (g) { guideX = g.x; guideZ = g.z; guideY = g.y; } guide.show(g); }
    guideMe.x = P.b.x; guideMe.y = P.b.y + (S.riding && activeEntry() ? activeEntry().pet.seat.dy : 0); guideMe.z = P.b.z;
    guide.update(dt, t, guideMe, camera);
    contactShadows();
    updateEffects(dt);
    updateFx(dt);
    const info = thinkInfo; info.x = P.b.x; info.z = P.b.z; info.ry = P.facing; info.target = g; info.zoomies = zoomOn;
    UI.tick(dt, info);
    UI.raceHud(race.on || race.cd > 0, race.on ? net.now() - race.at : -race.cd * 1000 / 0.8, race.i, RUN.length);
    if (!TRIP.on) UI.tripHud(false);
    { const w = WAIT.on && !WAIT.called && !TRIP.on && !!S.visit, left = w ? Math.max(0, (S.visit.calledAt - net.now()) / 1000) : 0; UI.waitHud(w, w ? 1 - left * 1000 / WAIT.total : 0, left, adsNow); }
    slowT -= dt;
    if (slowT <= 0) {
        slowT = 1;
        S.x2 = (S.x2Until || 0) > net.now();
        updateHud();
        setMusicNight(nk > 0.5);
        adsNow = BX.adsAvailable(); TRIP.info.ads = adsNow;
        if (Math.abs(P.b.x - ARRIVALS_BOARD.x) < 130 && Math.abs(P.b.z - ARRIVALS_BOARD.z) < 130) drawArrivals();
        if (++idleT >= 14) { idleT = 0; idleN++; }
        // (a new player gets the daily reward once their pet is settled in at home, not over the welcome)
        if (clockT > 8 && (S.pets || []).length && S.ti > 5 && !P.act) offerDaily();
    }
    pingT -= dt;
    if (pingT <= 0) { pingT = pingEvery(); pingSend(); }
    metaT -= dt;
    if (metaT <= 0) { metaT = 30; sendMeta(); }
}
let guideShown = null, guideX = 0, guideZ = 0, guideY = 0, barnSlot = -1, idleT = 0;
const guideMe = { x: 0, y: 0, z: 0, k: 1 };
// Zoomies: the ring in Clover Park glows and throws confetti; a pet in it can't keep still
function updateZoomies(dt, t) {
    const R = SPOTS.partyRing;
    zoomRing.material.opacity = 0.55 + 0.3 * Math.sin(t * 6);
    zoomRing.rotation.y = t * 0.4;
    zoomT -= dt;
    if (zoomT > 0) return;
    zoomT = 0.9 + RND() * 0.8;
    const b = P.b;
    if (Math.abs(b.x - R.x) + Math.abs(b.z - R.z) > 160) return;
    const a = RND() * Math.PI * 2, r = RND() * R.r;
    if (!lowQ) confetti(FX.tmpV.set(R.x + Math.cos(a) * r, 1, R.z + Math.sin(a) * r));
    const e = activeEntry();
    if (e && !S.riding && !S.wagon && Math.hypot(b.x - R.x, b.z - R.z) < R.r + 2) e.pet.emote(RND() < 0.5 ? 'hop' : 'wiggle');
    for (const rm of remotes.values()) if (rm.pet && rm.mode === 'follow' && rm.x !== undefined && Math.hypot(rm.x - R.x, rm.z - R.z) < R.r + 2 && RND() < 0.6) rm.pet.emote('hop');
}
function contactShadows() {
    SH.shadowsOn(lowQ);
    if (!lowQ) return;
    SH.begin();
    SH.add(P.vx, floorY(P.vx, P.vz), P.vz, Math.max(0, P.vy - floorY(P.vx, P.vz)), S.riding ? 5 : 3);
    for (const r of remotes.values()) if (r.x !== undefined) SH.add(r.x, floorY(r.x, r.z), r.z, Math.max(0, r.y - floorY(r.x, r.z)), 3);
    for (const e of myPets.values()) { const p = e.pet.root.position; if (e.pet.root.visible && e.d.id === S.pet && !S.riding && e.mode !== 'vanout' && e.mode !== 'vanback') SH.add(p.x, p.y, p.z, 0, 1.2 + petSize(e.d.sp, stageOf(e.d))); }
    // (the vans: yours, wherever it stands, and the ones on the road)
    if (myVan) SH.add(TRIP.on ? vp.x : myVan.ctx.x, 0, TRIP.on ? vp.z : myVan.ctx.z, 0, 9);
    for (const r of remotes.values()) if (r.van && r.van.shown) SH.add(r.vx, 0, r.vz, 0, 9);
    SH.end();
}
const AMB = { color: 0xffc4dc, dir: -0.5, k: 1 };
function updateCameraAll(dt) {
    updateCamera(dt);
    if (shadowDue()) snapShadow(shadowAt.set(P.b.x, P.b.y, P.b.z));
    updateSky(camera.position, clockT, dt);
    AMB.k = P.inside ? 0 : 1 - nightNow * 0.8;
    updateAmbient(camera.position, clockT, AMB);
    setSpeedLines(lowQ || !S.riding ? 0 : clamp((Math.hypot(P.b.vx, P.b.vz) - 34) / 30, 0, 0.5), dt);
}

// ----- play stats: how the game runs on this device and any error it hit -----
const fpsWin = { sum: 0, n: 0 }, errSeen = new Set(), errQueue = [];
let metaFirst = true, loadSecs = 0, lastFps = 60;
function noteError(msg, src, line, col) {
    const file = src ? String(src).split('/').pop().split('?')[0] : '';
    const k = String(msg || '?').slice(0, 150) + (file ? ' @' + file + ':' + (line || 0) + ':' + (col || 0) : '');
    if (errSeen.has(k) || errSeen.size >= 20) return;
    errSeen.add(k); errQueue.push(k);
}
window.addEventListener('error', (e) => noteError(e.message, e.filename, e.lineno, e.colno));
window.addEventListener('unhandledrejection', (e) => noteError('promise: ' + ((e.reason && e.reason.message) || e.reason)));
addEventListener('pagehide', () => { if (running) sendMeta(); });
let gpuNameCache = null;
function gpuName() { if (gpuNameCache !== null) return gpuNameCache; gpuNameCache = GPU_NAME.slice(0, 90) + (renderer.getContext().getContextAttributes().antialias ? '' : ' (no AA)'); return gpuNameCache; }
function sendMeta() {
    const m = { touch: isTouch, fps: fpsWin.n ? Math.round(fpsWin.sum / fpsWin.n) : lastFps, q: getQuality(), errs: errQueue.splice(0, 5) };
    fpsWin.sum = 0; fpsWin.n = 0;
    if (metaFirst) { metaFirst = false; Object.assign(m, { gpu: gpuName(), load: loadSecs, dpr: Math.round(devicePixelRatio * 100) / 100, w: innerWidth, h: innerHeight, cores: navigator.hardwareConcurrency || 0, mem: navigator.deviceMemory || 0 }); }
    net.send('meta', m);
}
// ----- the smoothness watch (every half second): the resolution adapts first, then the quality -----
const fpsWatch = { t: 0, avg: 60, low: 0, good: 0, trial: null, cpuUntil: 0, fails: 0, upAt: -99, upFrom: 1, ceil: 1, ceilUntil: 0, holdUntil: 0, lows: 0 };
let watchOff = false;
function watchFps(fps) {
    if (!running || document.hidden || watchOff) return;
    const w = fpsWatch;
    w.t += 0.5;
    w.lows = fps < 45 ? w.lows + 1 : 0;
    if (w.lows === 1 && fps < 45) return;
    w.avg += (fps - w.avg) * 0.35;
    if (w.t < 3 || w.t < w.holdUntil) return;
    if (w.t > w.ceilUntil) w.ceil = 1;
    if (w.trial) {
        if (w.t - w.trial.at < 2) return;
        if (w.avg < w.trial.fps * 1.06) { setResScale(w.trial.prev); w.fails++; w.cpuUntil = w.t + Math.min(240, 30 * w.fails); } else w.fails = 0;
        w.trial = null;
        return;
    }
    const scale = getResScale();
    if (w.avg < 54 && w.t > w.cpuUntil && scale > 0.56) {
        if (w.t - w.upAt < 6) { w.ceil = w.upFrom; w.ceilUntil = w.t + 60; }
        w.trial = { at: w.t, fps: w.avg, prev: scale };
        setResScale(scale * 0.85);
        w.good = 0;
        return;
    }
    if (w.avg >= 57) { w.good += 0.5; if (w.good >= 6 && scale < w.ceil - 0.01) { w.good = 0; w.upAt = w.t; w.upFrom = scale; setResScale(Math.min(w.ceil, scale / 0.88)); } } else w.good = 0;
    if (!autoQualityAllowed()) return;
    w.low = w.avg < 45 && (scale <= 0.56 || w.t < w.cpuUntil) ? w.low + 0.5 : 0;
    if (w.low < 3) return;
    w.low = 0;
    const next = { high: 'medium', medium: 'low' }[getQuality()];
    if (!next) return;
    setQuality(next, true, w.t < 45);
    if (next === 'low') musicLite(true);
    toast('Graphics set to ' + (next === 'medium' ? 'Medium' : 'Low') + ' for smoother play', SKY);
}
actions.onQuality = (q) => { musicLite(q === 'low'); };
const perf = { n: 0, sum: 0, max: 0, last: 0 };
const spikes = [];
let secAvg = {};
let frameErrors = 0, lastFrame = 0, loadingSignaled = false, fpsAcc = 0, fpsFrames = 0, skipOdd = false, oddFrame = false, showFps = false, rafN = 0;
let offscreen = false, paused = false;
if ('IntersectionObserver' in window) new IntersectionObserver((es) => { offscreen = !es[es.length - 1].isIntersecting; audioAway(offscreen || connLost); }).observe($('#app'));
function frame(now) {
    requestAnimationFrame(frame);
    if (offscreen || paused) { lastFrame = 0; return; }
    rafN++;
    if (skipOdd) { oddFrame = !oddFrame; if (oddFrame) return; }
    frameDt = (now - (lastFrame || now)) / 1000;
    const dt = Math.min(0.05, frameDt);
    fpsAcc += (now - (lastFrame || now)) / 1000; fpsFrames++;
    if (fpsAcc >= 0.5) {
        const fps = fpsFrames / fpsAcc;
        lastFps = Math.round(fps);
        if (running && !document.hidden) { fpsWin.sum += fps; fpsWin.n++; }
        if (showFps) $('#fps').textContent = lastFps + ' FPS';
        if (isTouch && !skipOdd && fps > 100) skipOdd = true;
        if (skipOdd && rafN / fpsAcc < 95) skipOdd = false;
        rafN = 0;
        watchFps(fps); fpsAcc = 0; fpsFrames = 0;
    }
    if (lastFrame && now - lastFrame > 45 && spikes.length < 60) spikes.push({ at: Math.round(now), ms: Math.round(now - lastFrame), work: +perf.last.toFixed(1), res: getResScale() });
    lastFrame = now;
    if (!loadingSignaled) { loadingSignaled = true; BX.triggerAllSettings(); }
    if (epochSet) CU.uNow.value = rel(net.now());
    pollGamepad();
    padButtons(dt);
    if (running) {
        const w0 = performance.now();
        try {
            prof.start();
            update(dt);
            prof.mark('update');
            updateCameraAll(dt);
            prof.mark('camera+sky');
            render();
            prof.mark('render');
        } catch (e) {
            if (frameErrors++ < 5) console.error('[frame]', e);
            noteError('[frame] ' + ((e && e.message) || e), '', 0, 0);
            const at = String((e && e.stack) || '').split('\n').find((l) => /:\d+:\d+/.test(l)) || '';
            if (at) noteError('[frame at] ' + at.trim().slice(-120));
        }
        const w = performance.now() - w0;
        perf.n++; perf.sum += w; perf.max = Math.max(perf.max, w); perf.last = w;
        for (let i = 0; i < prof.parts.length; i += 2) secAvg[prof.parts[i]] = (secAvg[prof.parts[i]] || 0) + prof.parts[i + 1];
        secAvg.n = (secAvg.n || 0) + 1;
    }
}

// =====================================================================================
// Boot: build everything behind the loading screen, join, play (no start menu: you land in your front garden)
// =====================================================================================
function loadingText(t) { window.__gameRunning = true; const el = $('#loading'); el.textContent = t; delete el.dataset.pre; }
let joining = false, joinTask = null, worldReady = null;
async function joinServer() {
    const endpointTask = serverEndpoint();
    endpointTask.catch(() => {});
    await waitForLogin(400);
    const saved = (storageGet('ph1_name') || '').slice(0, 20);
    for (let attempt = 0; ; attempt++) {
        try { return await connect(BX.identity().loggedIn ? '' : saved, attempt === 0 ? await endpointTask : null); } catch (e) {
            if (attempt >= 4) throw e;
            console.warn('[join] attempt', attempt + 1, 'failed:', e && e.message);
            loadingText('Waking up a server…');
            await sleep(2000 * (attempt + 1));
        }
    }
}
function waitForLogin(ms) {
    if (!BX.bloxity.ready || BX.identity().loggedIn) return Promise.resolve();
    return new Promise((res) => { const t0 = performance.now(); (function check() { if (BX.identity().loggedIn || performance.now() - t0 > ms) res(); else setTimeout(check, 100); })(); });
}
async function play() {
    if (joining || running) return;
    joining = true;
    $('#connectErr').hidden = true; $('#retryBtn').hidden = true;
    if (!joinTask) joinTask = joinServer();
    initAudio();
    try {
        await worldReady;
        loadingText('Opening the garden gate…');
        $('#loadBar').style.width = '92%';
        BX.loadingStep('Opening the garden gate…');
        await joinTask;
        const t0 = performance.now();
        while (!gotProfile && performance.now() - t0 < 6000) await sleep(50);
    } catch (e) {
        joinTask = null;
        console.error(e);
        joining = false;
        loadingText('');
        $('#connectErr').hidden = false;
        $('#connectErr').textContent = 'Could not reach the game server. Check your connection and try again.';
        $('#retryBtn').hidden = false;
        BX.loadingEnd();
        return;
    }
    joining = false;
    if (connLost) { BX.loadingEnd(); return; }
    running = true;
    S.joinedAt = Date.now();
    if (!me) buildMe();
    // you arrive in your front garden, on the path (a step either side of its middle, where the server put you), looking up the path
    // to your Rescue Van at the curb
    const p = net.room.state.players.get(net.room.sessionId);
    teleport(p ? SPAWN.x + clamp(p.x - SPAWN.x, -1.6, 1.6) : SPAWN.x, 0, p ? p.z : SPAWN.z, SPAWN.ry);
    cam.yaw = SPAWN.ry + Math.PI; cam.pitch = 0.26;
    onProfile(false, false);
    setBoards(boards);
    loadingText('Almost there…');
    $('#loadBar').style.width = '100%';
    await primeFrames();
    if (connLost) { BX.loadingEnd(); return; }
    { const t0 = performance.now(); while (avatarsPending() && performance.now() - t0 < 2000) await sleep(30); }
    fpsAcc = 0; fpsFrames = 0;
    allowLiveMusic(getQuality() !== 'low');
    startMusic();
    musicWant = ''; setMusicIntensity2('town');
    $('#start').hidden = true;
    $('#start').style.opacity = '';
    $('#hud').hidden = false;
    UI.measureHud();
    updateHud();
    showTips();
    const fresh = !(S.pets || []).length && !(S.adopts | 0);
    if (fresh) {
        setTimeout(() => bigText('WELCOME TO PAW HAVEN!', '#fff3b0'), 500);
        setTimeout(() => toast('A little animal at the Sunny Hills Rescue Center needs a home. Hop in your van at the curb!', GOLD), 2600);
    } else toast('Welcome back, ' + (S.name || 'friend') + '! Your pets missed you.', GOLD);
    setTimeout(() => { if (audioSuspended()) toast('Tap anywhere for sound', SKY); }, 3500);
    canvas.focus();
    loadSecs = Math.round(performance.now() / 100) / 10;
    metaT = 8;
    BX.loadingEnd();
    adNow();
    setPlaying(true);
    console.info('[Bloxity] environment:', BX.env().env, '· SDK', BX.bloxity.ready ? 'ready' : 'missing');
}
async function primeFrames() {
    $('#start').style.opacity = '0.985';
    $('#hud').hidden = false;
    try { await Promise.race([renderer.compileAsync(scene, camera), sleep(1500)]); } catch (e) { /* compiles on first use */ }
    for (let i = 0; i < 4; i++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 120); });
    const gl = renderer.getContext();
    if (!gl.fenceSync) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const t0 = performance.now();
    while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 1500) await sleep(15);
    gl.deleteSync(sync);
}
let tipsT0 = 0, tipsT1 = 0;
function showTips() {
    if (isTouch && !padMode) return;
    const el = $('#tips');
    const k = (key, what) => `<span><kbd>${key}</kbd>${what}</span>`;
    el.innerHTML = padMode
        ? k('L stick', 'Walk') + k('A', 'Jump') + k('RT', 'Run') + k('R stick', 'Camera') + k('Y', 'Use') + k('B', 'Throw') + k('LB', 'Ride') + k('D-pad', 'Menus')
        : k('WASD', 'Walk') + k('Space', 'Jump') + k('Shift', 'Run') + k('Drag', 'Camera') + k('E', 'Use') + k('F', 'Throw') + k('V', 'Ride') + k('R', 'Home');
    el.hidden = false; el.style.opacity = 1;
    clearTimeout(tipsT0); clearTimeout(tipsT1);
    tipsT0 = setTimeout(() => { el.style.opacity = 0; }, 12000);
    tipsT1 = setTimeout(() => { el.hidden = true; }, 12900);
}
function unlockAudioOnGesture() {
    const unlock = () => { if (audioSuspended()) resumeAudio(); };
    for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchstart', 'touchend', 'click']) addEventListener(ev, unlock, true);
}
function wirePortalSettings() {
    const embedded = (fn) => (v) => { if (BX.isEmbedded()) fn(v); };
    const pct = (v) => { const n = parseFloat(String(v)); if (!isFinite(n)) return undefined; return clamp(n > 1 ? n / 100 : n, 0, 1); };
    BX.listenSetting('master_volume', embedded((v) => { const p = pct(v); if (p !== undefined) setVolume('master', p); }));
    BX.listenSetting('music_volume', embedded((v) => { const p = pct(v); if (p !== undefined) setVolume('music', p); }));
    BX.listenSetting('graphics_quality', embedded((v) => { setQuality(v === 'Low' ? 'low' : v === 'Medium' ? 'medium' : 'high', true); musicLite(v === 'Low'); }));
    BX.listenSetting('camera_sensitivity', embedded((v) => { camSens = clamp(parseFloat(v) || 1, 0.1, 5); }));
    BX.listenSetting('show_fps', (v) => { showFps = v === 'true'; $('#fps').hidden = !showFps; });
}
actions.setCamSens = (v) => { camSens = v; };
actions.camSens = () => camSens;
actions.setShowFps = (on) => { showFps = on; $('#fps').hidden = !on; };
function wirePortalEvents() {
    BX.onPortalEvent((event, data) => {
        // Boxity's "Reset Character": back to your front garden
        if (event === 'respawn_request') { if (running) actions.goSpawn(); }
        else if (event === 'chat_message_sent' && data && !BX.hasChat()) net.send('chat', { text: String(data) });
        else if (event === 'play_emote' && data) { if (me) playEmoteOn(me.blox, String(data)); net.send('emote', { id: String(data) }); }
    });
    BX.onAvatarChanged(() => syncMyAvatar());
    BX.onProportionsChanged(() => syncMyAvatar());
    if (BX.hasChat()) BX.onChat(onBoxityChat);
    // an ad break (Boxity may start one at any time): everything stops and goes quiet, then carries on
    BX.onAdBreak(() => { paused = true; audioAway(true); clearInput(); }, () => { paused = false; lastFrame = 0; audioAway(offscreen || connLost); });
}
// The HUD's words and the few emoji the game shows (a job's icon, a hunt's) painted once behind the loading screen: a glyph's first
// draw is a long pause
async function warmHudText() {
    const emoji = [...new Set([...JOBS.map((j) => j.icon), ...Object.values(HUNTS).map((h) => h.icon), '🎁', '💰', '🍪', '✕'])].join('');
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:0;top:0;width:3000px;opacity:0.01;pointer-events:none;z-index:1';
    d.innerHTML = [2.6, 1.8, 1.02].map((s) => `<div style="font-size:${s}rem;white-space:nowrap">${emoji}</div>`).join('')
        + [[700, 3.4], [700, 2.3], [700, 1.7], [700, 1.2], [600, 1.02], [600, 0.8]].map(([w, s]) => `<div style="font-family:var(--font);font-size:${s}rem;font-weight:${w};white-space:nowrap">PAW HAVEN Welcome JOINED YOUR FAMILY! Sunny Hills Rescue Center Certificate of Adoption WELCOME HOME Juniper Basil Front desk Adoption counselor Get in Load Skip Gems Heading home with On the way to Waiting to be called NEXT QUESTION TAKE A SEAT SIGN THE CERTIFICATE Take us home! caring answers love to start with Coins Gems Lv PETS ALBUM SHOP JOBS QUESTS FINDS DAILY CODES MENU New arrivals Zoomies now! 0123456789 :.,/%+x' Baby Junior Teen Grown Bond GROWING BEST FRIENDS Hungry Bored Scruffy Sleepy Poorly Happy LEVEL GO! RIDE WAGON THROW HOP OFF WALK abcdefghijklmnopqrstuvwxyz</div>`).join('');
    document.body.appendChild(d);
    for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 150); });
    d.remove();
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 140;
    const cx = cv.getContext('2d');
    for (const px of [26, 34, 40, 44, 52]) { cx.font = '700 ' + px + 'px Fredoka, "Arial Rounded MT Bold", sans-serif'; cx.fillText('Baby Junior Teen Grown Bond 0123456789 Carer Pet Raiser ADOPTED', 4, 100); }
}
function startSounds(low) {
    const here = () => buildAsmr(pause, low);
    let w = null;
    try { w = new Worker(new URL('./asmr-worker.js', import.meta.url), { type: 'module' }); } catch (e) { return null; }
    return new Promise((done) => {
        let over = false;
        const end = (res) => { if (over) return; over = true; clearTimeout(tm); try { w.terminate(); } catch (e) { /* gone */ } if (res) { adoptAsmr(res, low); done(); } else here().then(done, done); };
        const tm = setTimeout(() => end(null), 20000);
        w.onmessage = (e) => end(e.data && e.data.bank ? e.data : null);
        w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); end(null); };
        w.postMessage({ low });
    });
}
function idlePortraits() {
    const todo = [];
    for (const st of [GROWN, 1, 2]) for (const s of SPECIES) todo.push(s.id, st);
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 400));
    const next = () => { if (!todo.length) return; if (running && !paused && !document.hidden) { const sp = todo.shift(), st = todo.shift(); UI.pt(sp, st); } idle(next, { timeout: 4000 }); };
    idle(next, { timeout: 4000 });
}
async function prepareWorld() {
    const low = getQuality() === 'low';
    const sounds = startSounds(low);
    const step = (t, k) => { loadingText(t); BX.loadingStep(t); if (k) $('#loadBar').style.width = Math.round(k * 100) + '%'; };
    step('Loading fonts…', 0.08);
    try { await Promise.race([Promise.all([document.fonts.load('700 40px Fredoka'), document.fonts.load('600 32px Fredoka'), document.fonts.load('400 40px "Russo One"')]), sleep(2500)]); } catch (e) { /* fallback font */ }
    await warmHudText();
    step('Mowing the lawns…', 0.16);
    buildTown();
    await pause();
    step('Fluffing the pets…', 0.3);
    // every animal's geometry, the mood icons, the portraits the HUD shows (the stalls' babies, the Album's grown-ups)
    await preloadPets({ compile: false });
    // (a phone draws the babies now, the ones the Rescue Barn shows, and the rest one at a time in idle moments once you're in)
    for (const s of SPECIES) { UI.pt(s.id, 0); if (!low) for (let st = 1; st <= GROWN; st++) UI.pt(s.id, st); await pause(); }
    if (low) idlePortraits();
    step('Filling the bowls…', 0.44);
    props = new TownProps({ walkers: low ? 3 : 6, traffic: low ? 3 : 5, duckY: TW.POND.y, spots: STAFF_SPOTS }); hunts = new Hunts(); drops = new Drops(); guide = new Guide(); balls = new Balls();
    bubbles = new BathBubbles(low ? 8 : 14);
    careBowl = makeBowl(true); careBowl.visible = false; scene.add(careBowl);
    buildKennels();
    myVan = createVan(); myVan.show(true); myVan.park(VAN_HOME.x, VAN_HOME.z, VAN_HOME.ry); vanAt = 'home';
    zoomRing = new T.Mesh(new T.RingGeometry(SPOTS.partyRing.r - 0.9, SPOTS.partyRing.r, 56).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
    zoomRing.position.set(SPOTS.partyRing.x, 0.35, SPOTS.partyRing.z); zoomRing.renderOrder = 3; zoomRing.visible = false; scene.add(zoomRing);
    bedGhost();
    SH.initShadows();
    await pause();
    step('Tuning the ukulele…', 0.54);
    if (!sounds) await buildAsmr(pause, low);
    musicLite(low);
    prerenderMusic();
    step('Hanging the bunting…', 0.64);
    {
        const hud = $('#hud');
        hud.hidden = false; hud.classList.add('warmui');
        UI.measureHud();
        const endPanels = UI.warmPanels(low);
        for (let i = 0; i < (low ? 2 : 4); i++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 120); });
        endPanels();
        hud.classList.remove('warmui'); hud.hidden = true;
    }
    // every shader the game uses compiled and drawn once now, not in play
    step('Waking up the town…', 0.78);
    const extras = [fxWarmGroup(), petWarmGroup()];
    for (const g of extras) { g.position.set(0, -60, 0); scene.add(g); }
    try {
        const base = await Promise.race([loadBase(), sleep(4000)]);
        const a = base ? await createAvatar(null) : null;
        if (a) { a.root.position.set(0, -60, 10); a.update(1 / 60, { t: 0 }); scene.add(a.root); extras.push(a.root); }
    } catch (e) { /* compiles when it first shows */ }
    // the wagon, what's held, a bed, a treat basket, a ball in the air, the bed's ghost in both colours, the bubbles: once each
    const warm = new T.Group();
    warm.add(makeVehicle('wagon'), makeHeld('ball'), makeHeld('parcel'), makeBed(1), new T.Mesh(bedM.ghost.geometry, bedBadMat));
    warm.position.set(0, -60, 20); scene.add(warm); extras.push(warm);
    drops.set([0], 'warm'); bubbles.show(0, -60, 0, 1); bedM.ghost.visible = true; zoomRing.visible = true; careBowl.visible = true;
    for (const s of stalls) s.plate.visible = true;
    const wb = balls.throw('ball', 0, -60, 0, 0, 0, 0, null);
    guide.show({ x: 0, y: -60, z: 0, r: 4 }); guide.setRings([[0, 0], [4, 4]]);
    fxShowAll(true);
    camera.position.set(-150, 60, -40); camera.lookAt(-150, 0, -120); camera.updateMatrixWorld();
    gpuName();
    try { await Promise.race([renderer.compileAsync(scene, camera), sleep(1500)]); } catch (e) { /* later */ }
    const culled = [];
    scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    for (const s of stalls) s.pet.update(0.016, null);
    if (myVan.made.setDoors) myVan.made.setDoors(1, true);
    myVan.park(VAN_HOME.x, VAN_HOME.z, VAN_HOME.ry, 0.016);
    render();
    if (myVan.made.setDoors) myVan.made.setDoors(0, true);
    for (const o of culled) o.frustumCulled = true;
    await pause();
    fxShowAll(false);
    for (const g of extras) scene.remove(g);
    drops.set([], 'warm'); bubbles.hide(); bedM.ghost.visible = false; zoomRing.visible = false; careBowl.visible = false; balls.remove(wb);
    for (const s of stalls) s.plate.visible = false;
    guide.show(null); guide.setRings(null);
    if (sounds) await sounds;
    console.info('[prewarm] ready,', renderer.info.programs.length, 'shaders');
}
async function boot() {
    UI.installUi();
    BX.initBloxity();
    joinTask = joinServer();
    joinTask.catch(() => {});
    loadBase().catch(() => {});
    worldReady = prepareWorld();
    wirePortalSettings();
    wirePortalEvents();
    // ONE identity listener (bloxity.js holds the only onUserChanged subscription): a sign-in mid-game is verified on this same
    // connection (the server swaps in the account's progress), so nobody is pulled out of their room
    BX.onIdentity((id) => {
        if (net.room && id.loggedIn && id.token && !net.bloxity) net.send('auth', { token: id.token });
        if (net.room) { setupLocalAvatar(); syncMyAvatar(); }
    });
    BX.onEnvironmentChanged(() => console.info('[Bloxity] environment:', BX.env().env));
    addEventListener('pagehide', () => { try { if (net.room) net.room.leave(true); } catch (e) { /* closing anyway */ } });
    $('#retryBtn').addEventListener('click', () => location.reload());
    unlockAudioOnGesture();
    requestAnimationFrame(frame);
    play();
}
boot();

// =====================================================================================
// QA: hooks for the test scripts (dev builds only)
// =====================================================================================
if (import.meta.env.DEV || import.meta.env.VITE_QA) {
    const petView = (e) => ({ id: e.id, sp: e.d.sp, name: e.d.name, stage: stageOf(e.d), mood: moodOf(e.d), love: e.d.love, food: Math.round(e.d.food), fun: Math.round(e.d.fun), clean: Math.round(e.d.clean), rest: Math.round(e.d.rest), sick: e.d.sick, bed: e.d.bed, mode: e.pet.mode, stance: e.pet.stance, x: +e.pet.root.position.x.toFixed(1), y: +e.pet.root.position.y.toFixed(2), z: +e.pet.root.position.z.toFixed(1), shown: e.pet.root.visible });
    window.__qa = {
        P, S, T, cam, net, scene, camera, race, bedM, PR, G, TL, ui: UI, CF, TW, actions,
        me: () => me, renderer: () => renderer, audio: () => audioDebug(), music: () => loopLevels(), props: () => props, guide: () => guide, pets: () => myPets, stalls: () => stalls, remotes: () => remotes, balls: () => balls, van: () => myVan, basil: () => basil, TRIP, WAIT, LOAD,
        // everything a test wants to know, in one object
        state: () => ({
            x: +P.b.x.toFixed(2), y: +P.b.y.toFixed(2), z: +P.b.z.toFixed(2), onGround: P.b.onGround, inside: P.inside, running, ti: S.ti, task: GUIDE[S.ti] ? GUIDE[S.ti].id : '', tp: S.tp, coins: S.coins, gems: S.gems, lvl: levelOf(S.xp || 0),
            pet: S.pet, pets: [...myPets.values()].map(petView), riding: S.riding, wagon: S.wagon, mount: me ? me.mount : '', act: P.act && (P.act.k || P.act.kind), prompt: PR.on ? PR.label : '', promptKind: PR.on ? PR.kind : '', line: TL.text, target: G.on ? { x: +G.x.toFixed(1), z: +G.z.toFixed(1) } : null,
            bed: bedM.on ? { ok: bedM.ok, x: bedM.x, z: bedM.z } : null, race: race.on ? { i: race.i, ack: race.ack } : race.cd > 0 ? { cd: race.cd } : null, zoomies: zoomOn, barn: stalls.map((s) => (s.got ? '' : s.sp)), others: remotes.size,
            trip: TRIP.on ? { dir: TRIP.dir, k: +TRIP.k.toFixed(3), left: +TRIP.left.toFixed(1), pet: TRIP.info.pet } : null, exiting: !!P.exit, visit: S.visit ? { calledAt: S.visit.calledAt, stall: S.visit.stall, sp: S.visit.sp } : null, called: WAIT.called, load: LOAD.state,
            van: myVan ? { at: vanAt, x: +myVan.ctx.x.toFixed(1), z: +myVan.ctx.z.toFixed(1), doors: myVan.doors } : null, talk: UI.talkState(), unnamed: (S.pets || []).filter((x) => x.named === 0).length, trips: S.trips | 0,
            card: UI.cardOpen(), popup: anyPopup(), friend: UI.friendOn(), shift: S.shift, qi: S.qi, finds: S.finds, drops: S.drops, programs: renderer.info.programs.length, q: getQuality(), snaps: P.snaps, music: musicWant, snow: false,
        }),
        key: (code, down) => { keys[code] = !!down; if (down && code === 'Space') P.jumpPress = clockT; },
        // there at once (the server is told first), or on foot (resolves true once there)
        teleport: (x, y, z, yaw) => { net.send('qa', { x, y: y || 0, z }); teleport(x, y || 0, z, yaw); },
        walk: (x, z, r, secs) => new Promise((res) => { P.auto = { x, z, r: r || 1.2, until: clockT + (secs || 25), res, hop: clockT - 0.5, side: 1 }; }),
        goto: (id, r) => { const s = SPOTS[id]; return window.__qa.walk(s.x, s.z, r || Math.max(1.2, s.r - 1.5)); },
        stop: () => { P.auto = null; },
        look: (yaw, pitch, dist) => { cam.yaw = yaw; cam.pitch = pitch; if (dist !== undefined) cam.dist = dist; },
        // the camera now: x, y, z, how far behind the pivot, the pitch it looks down at (what the test watches for smoothness)
        cam: () => [camera.position.x, camera.position.y, camera.position.z, camD, camPitch, camIn],
        // the townsfolk's cars (kind, where, heading, speed, pulled over) and your van while you drive; carAt puts car i on its lane nearest (x, z), standing
        cars: () => ({ cars: props.traffic ? props.traffic.cars.map((c) => ({ kind: c.spec.kind, x: c.px, z: c.pz, ry: c.pose.ry, v: c.v, pull: c.pulling })) : [], van: TRIP.on ? { x: vp.x, z: vp.z, ry: vp.ry, v: vp.v } : null }),
        carAt: (i, x, z) => { const c = props.traffic.cars[i], T = c.T; let k = 0, bd = 1e9; for (let j = 0; j < T.N; j++) { const d = (T.X[j] - x) ** 2 + (T.Z[j] - z) ** 2; if (d < bd) { bd = d; k = j; } } c.s = k * T.ds; c.v = 0; c.lat = 0; c.pull = 0; },
        camFree: (on) => { camFree = on !== false; },
        quality: (q) => setQuality(q),
        give: (o) => net.send('qa', o),
        send: (type, m) => net.send(type, m || {}),
        panel: (k, tab) => openPanel(k, tab),
        close: () => { let n = 0; while (closeLayer() && n < 12) n++; return n; },
        // the flows, as the buttons do them
        use: () => { think(); usePrompt(); }, think, throw: doThrow, ride: toggleRide, home: goHome, spawn: () => actions.goSpawn(),
        meet: (i) => meetKennel(i), friendWin: () => UI.friendWin(), friendPress: () => UI.friendPress(),
        // the visit, as the buttons do it: into the van, skip, the desk's talk, the interview, loading the pet; answer k of the talk
        getIn: () => startTrip(), skip: () => skipTrip(), skipWait: () => skipWait(), load: () => loadPet(), desk: () => talkJuniper(), talkBasil: () => talkBasil(), basil: () => props && props.basil, pick: (k) => UI.talkPick(k),
        gate: () => ({ town: +gate.shownTown.toFixed(2), lot: +gate.shownLot.toFixed(2) }),
        // go there at once (the server too): 'center' (where the van pulls up) or 'town' (your front garden)
        at: (where) => { net.send('qa', { at: where }); const A = where === 'center' ? ARRIVE.center : SPAWN; if (TRIP.on) tripOver(); teleport(A.x, 0, A.z, A.ry); },
        care: (k, spot) => { const e = k === 'cuddle' || !spot ? activeEntry() : carePet(k); startCare(k, e, spot || ''); },
        bedMode: (id) => actions.bedMode(id || S.pet), bedPlace: () => actions.bedPlace(), bedRotate: () => actions.bedRotate(),
        raceStart: () => startCountdown(),
        perf: (reset) => { const r = { frames: perf.n, avgMs: +(perf.sum / Math.max(1, perf.n)).toFixed(2), maxMs: +perf.max.toFixed(1), fps: lastFps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; if (reset) { perf.n = 0; perf.sum = 0; perf.max = 0; } return r; },
        diag: () => { renderer.info.reset(); renderer.info.autoReset = false; render(); const r = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, ratio: renderer.getPixelRatio(), programs: renderer.info.programs.length }; renderer.info.autoReset = true; return r; },
        errors: () => [...errSeen],
        noWatch: (on) => { watchOff = on === undefined ? true : !!on; },
        hud: (on) => { $('#hud').style.display = on ? '' : 'none'; $('#touch').style.display = on ? '' : 'none'; },
        res: (k) => setResScale(k),
        spikes: () => spikes.splice(0),
        sections: () => { const n = secAvg.n || 1, o = {}; for (const k in secAvg) if (k !== 'n') o[k] = +(secAvg[k] / n).toFixed(2); secAvg = {}; return o; },
        avatars: () => avatarsPending(),
        time: (ph) => { P.qaPhase = ph; },
        noGuide: (on) => { P.noGuide = on !== false; },
        // the daily reward's panel doesn't pop up by itself (a test opens it when it wants it)
        noDaily: () => { offerDaily.done = true; },
        // the townsfolk's routes against everything solid: [] when they're clear
        walkerCheck: () => { const out = []; for (const w of props.walkers) for (let i = 0; i < w.path.length; i++) { const a = w.path[i], b2 = w.path[(i + 1) % w.path.length], n = Math.ceil(Math.hypot(b2[0] - a[0], b2[1] - a[1])); for (let k = 0; k <= n; k++) { const x = a[0] + (b2[0] - a[0]) * k / n, z = a[1] + (b2[1] - a[1]) * k / n; for (const c of townBoxes()) if (!c.edge && c.max[1] > 0.6 && c.min[1] < 4 && x > c.min[0] - 0.6 && x < c.max[0] + 0.6 && z > c.min[2] - 0.6 && z < c.max[2] + 0.6) { const s = a + ' -> ' + b2 + ' at ' + [Math.round(x), Math.round(z)]; if (!out.includes(s)) out.push(s); } } } return out; },
    };
}
