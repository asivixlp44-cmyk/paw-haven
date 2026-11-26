import { Room } from 'colyseus';
import { GameState, PlayerState } from './schema.js';
import {
    getProfile, hasProfile, markDirty, saveProfiles, adoptGuestProgress, loadProfile, releaseProfile, topProfiles, recordSession, saveSoon, USE_DB,
} from './profiles.js';
import { sealProfile, openSave } from './saves.js';
import { verifyBloxityToken, verifyAdReward, queueScore } from './bloxity.js';
import {
    CFG, species, rarityOf, NEEDS, NEED_SECS, HOME_DECAY, OFFLINE_DECAY, OFFLINE_FLOOR, OFFLINE_MAX, newPet, GROWN, stageOf, loveFor, bondOf, BOND_MAX, moodOf, CARE, carePay,
    CHECKIN, INTERVIEW, STAGE_PAY, packPet, PET_NAMES, cleanPetName, barnSlot, barnStock, adoptFee, SLOTS, slotsOf, rehomePay, ALBUM_REWARDS, albumCount, levelOf, xpFor, XP, lvlMult, GUIDE, taskCoins,
    HUNTS, HUNT_KEYS, huntBonus, huntCount, dropCoins, RACE, raceMedal, JOBS, job as jobById, jobPay, shiftBonus, rankOf, ACCS, acc as accById, SADDLES, saddle as saddleById, TRAILS,
    questAt, dailiesFor, dailyDef, dayKey, DAILY, dailyStatus, GIFTS, CODES, titleOf, clamp, fmt,
} from '../../shared/config.js';
import { spawnFor, SPOTS, nearSpot, near, inWorld, inLot, ARRIVE, ROUTES, inHome, bedOk, BED_GAP, COURSES, RING_R, RUN_LEN, HUNT_POS, DROPS, JOB_POINTS, JOB_R } from '../../shared/town.js';
import { moveBudget } from '../../shared/physics.js';

const GREEN = '#7dff6b', GOLD = '#ffd028', RED = '#ff9a8a';
const QA = process.env.QA === '1' && !process.env.BLOXITY_GAME_ID;
const cleanName = (name) => String(name || '').replace(/[^\w .\-]/g, '').trim().slice(0, 20);
const randomName = () => 'Pal' + Math.floor(1000 + Math.random() * 9000);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v, d) => (finite(v) ? v : d);
const rnd = (a, b) => a + Math.random() * (b - a);
const r3 = (v) => Math.round(v * 1000) / 1000;
// Guest ids come from the browser; they can never claim a Bloxity identity
const guestUid = (uid, fallback) => String(uid || fallback).replace(/^legion_/, 'guest_').slice(0, 64);
const cleanAvatar = (av) => (typeof av === 'string' && av.length <= 2000 ? av : '');
// a pet's name is seen by everyone in town: letters, digits, spaces (config.js cleanPetName), and nothing rude (anywhere in it, or,
// for the short ones that sit inside ordinary names, as a word of its own); else '' and it gets one of ours
const RUDE = /fuck|shit|bitch|cunt|penis|vagin|nigg|fag|slut|whore|porn|sex|nazi|hitler|bastard|wank|twat/i;
const RUDE_WORDS = new Set(['ass', 'arse', 'anus', 'rape', 'cum', 'tit', 'tits', 'dick', 'cock', 'pussy', 'piss', 'crap', 'damn', 'hell', 'kill', 'die']);
const randomPetName = () => PET_NAMES[Math.floor(Math.random() * PET_NAMES.length)];
const petName = (name) => { const n = cleanPetName(name); return n && !RUDE.test(n.replace(/[^A-Za-z]/g, '')) && !n.toLowerCase().split(/[^a-z]+/).some((w) => RUDE_WORDS.has(w)) ? n : ''; };
// the Clover Run is called off after this long; a pet the vet has just seen can't fall poorly again for this long
const RACE_MAX = 240000, SICK_GRACE = 180000;
// a rewarded ad's token, checked with Boxity (QA only: the token 'qa' stands in for a watched ad)
const adOk = (token) => (QA && token === 'qa' ? Promise.resolve(true) : verifyAdReward(token));
// what waits while the van drives you (you're in your seat: nothing is done from the road)
const TRIP_OFF = new Set(['tdone', 'tring', 'checkin', 'waitSkip', 'choose', 'interview', 'careStart', 'careDone', 'fetch', 'ride', 'wagon', 'raceStart', 'raceRing', 'find', 'drop', 'jobStart', 'jobUse', 'jobPt', 'petBed', 'throw']);
// the answers to a list of questions (the check-in's, the interview's): an index each, each one of the answers on offer
const answersOk = (a, Q) => Array.isArray(a) && a.length === Q.length && a.every((i, k) => Number.isInteger(i) && i >= 0 && i < Q[k].a.length);

export const liveRooms = new Set();

// One town: up to 24 players raising their pets in the same sunny streets, and the Rescue Center a van's drive away. Moving is
// client-side (but the van is driven here); every drive, every step of a visit and every adoption, every bowl filled and bath given, every
// stage a pet grows, every ride, run, find, basket, shift and everything that earns or costs anything is checked and counted here.
export class HavenRoom extends Room {
    maxClients = CFG.maxPlayers;
    maxMessagesPerSecond = 120;

    onCreate() {
        liveRooms.add(this);
        this.setState(new GameState());
        this.setPatchRate(50);
        this.sessions = new Map();
        const on = (type, fn) => this.onMessage(type, (client, m) => {
            try { const s = TRIP_OFF.has(type) && this.sessions.get(client.sessionId); if (s && s.trip) return; fn.call(this, client, m || {}); } catch (e) { console.warn('[msg]', type, e.message); }
        });
        // (a message this server doesn't know, such as the old "adopt" from a client that hasn't reloaded, is ignored: Colyseus would drop them)
        this.onMessage('*', () => {});
        on('ping', (client, m) => client.send('pong', { c: num(m.c, 0), s: Date.now() }));
        on('move', this.onMove);
        on('warp', this.onWarp);
        on('want', (client) => { const s = this.sessions.get(client.sessionId), now = Date.now(); if (s && now - (s.wantAt || 0) > 1000) { s.wantAt = now; this.sendProfile(s); } });
        on('tdone', this.onTaskDone);
        on('tring', this.onTaskRing);
        on('tripStart', this.onTripStart);
        on('tripSkip', this.onTripSkip);
        on('checkin', this.onCheckin);
        on('waitSkip', this.onWaitSkip);
        on('choose', this.onChoose);
        on('interview', this.onInterview);
        on('petName', this.onPetName);
        on('petActive', this.onPetActive);
        on('petAcc', this.onPetAcc);
        on('petBed', this.onPetBed);
        on('petRehome', this.onPetRehome);
        on('careStart', this.onCareStart);
        on('careDone', this.onCareDone);
        on('fetch', this.onFetch);
        on('ride', this.onRide);
        on('wagon', this.onWagon);
        on('raceStart', this.onRaceStart);
        on('raceRing', this.onRaceRing);
        on('find', this.onFind);
        on('drop', this.onBasket);
        on('jobStart', this.onJobStart);
        on('jobUse', this.onJobUse);
        on('jobPt', this.onJobPoint);
        on('jobQuit', this.onJobQuit);
        on('buy', this.onBuy);
        on('equip', this.onEquip);
        on('x2', this.onX2);
        on('adx2', this.onAdX2);
        on('adtreat', this.onAdTreat);
        on('daily', this.onDaily);
        on('gift', this.onGift);
        on('code', this.onCode);
        on('tut', this.onTut);
        on('meta', this.onMeta);
        on('auth', this.onBloxityLogin);
        on('avatar', this.onAvatar);
        on('emote', this.onEmote);
        on('chat', this.onChat);
        on('throw', this.onThrow);
        if (QA) on('qa', this.onQa);
        const now = Date.now();
        this.lastTick = now;
        this.secAcc = 0; this.happyAcc = 0;
        this.dropSeq = 0; this.dropList = []; this.nextDrop = now + 20000;
        // (QA only: the Rescue Center's clock moved on by whole slots)
        this.barnShift = 0;
        this.state.barn = this.slot(now);
        this.partySeq = 0; this.partyAcc = 0;
        this.state.partyAt = now + CFG.partyEvery * 1000;
        this.setSimulationInterval(() => this.update(), 100);
        this.clock.setInterval(() => this.broadcastBoards(), 15000);
    }

    async onAuth(client, options) {
        const legion = options && options.token ? await verifyBloxityToken(options.token) : null;
        return legion ? { legion } : { guest: true };
    }

    async onJoin(client, options, auth) {
        options = options || {};
        const guest = guestUid(options.uid, client.sessionId);
        let uid = guest, name = cleanName(options.name);
        if (auth && auth.legion) {
            uid = 'legion_' + auth.legion.id;
            name = cleanName(auth.legion.name) || name;
            await adoptGuestProgress(uid, guest, name, auth.legion.carriedFrom);
        }
        await loadProfile(uid);
        if (uid !== guest && !isOnline(guest)) releaseProfile(guest, isOnline);
        // A fresh server on a temporary disk restores the browser's signed backup (never with a database)
        const restore = !USE_DB && !hasProfile(uid) && openSave(options.save, [uid, guest]);
        const profile = getProfile(uid, name, randomName());
        if (restore) { Object.assign(profile, restore); markDirty(); }
        this.fixProfile(profile);
        kickOthers(uid, null);
        const now = Date.now();
        // back after a while: the pets got a little hungry, a little scruffy (never poorly) while you were away
        if (profile.lastSeen) this.offline(profile, now - profile.lastSeen);
        const player = new PlayerState();
        player.name = profile.name;
        player.pid = this.freePid();
        player.bx = auth && auth.legion ? auth.legion.id : '';
        player.av = cleanAvatar(options.av);
        // you always arrive in town, in your front garden (a visit to the Rescue Center doesn't outlast the session)
        const sp = spawnFor();
        Object.assign(player, { x: sp.x + rnd(-4, 4), y: 0, z: sp.z + rnd(-2, 2), ry: sp.ry, t: now });
        this.state.players.set(client.sessionId, player);
        const s = {
            id: client.sessionId, client, profile, player, guest, joinedAt: now, lastChat: 0, playSecs: 0, dirtyAt: 0, sealAt: 0, gifts: {},
            last: { x: player.x, y: 0, z: player.z }, lastAt: now, snapAt: 0, jsAt: 0, friendSecs: 0,
            // this visit only: on your pet, in the wagon, the care action and the Clover Run under way, the pets the vet has just seen
            riding: false, wagon: false, care: null, race: null, well: {}, sickAcc: 0,
            // the drive under way { dir, at, until }, the visit to the Rescue Center { checked, calledAt, called, stall, sp, slot }, been before
            trip: null, visit: null, visited: false,
            stats: { fresh: now - (profile.firstPlay || 0) < 60000, tasks: 0, trips: 0, skips: 0, adopts: 0, cares: 0, raised: 0, races: 0, finds: 0, drops: 0, shifts: 0, buys: 0, coins: 0, touch: false, fps: 0, fpsSum: 0, fpsN: 0, fpsMin: 0, q: '', gpu: '', load: 0, dev: null, errs: [], firstTaskAt: 0 },
        };
        this.sessions.set(client.sessionId, s);
        client.send('hello', { now, bloxity: uid.startsWith('legion_'), join: true });
        profile.lastSeen = now;
        this.sendProfile(s, true);
        this.broadcastBoards(client);
        this.reportBests(profile);
    }
    freePid() {
        const used = new Set([...this.state.players.values()].map((p) => p.pid));
        for (let i = 1; i < 255; i++) if (!used.has(i)) return i;
        return 255;
    }
    // the boards that keep your best: told again on joining (a board made after you set it still gets it)
    reportBests(p) {
        queueScore(p.uid, 'raised', p.raised);
        queueScore(p.uid, 'album', albumCount(p));
        queueScore(p.uid, 'trail', p.best);
    }
    // Older saves / hand-edited data: keep every field the right shape
    fixProfile(p) {
        for (const k of ['coins', 'coinsAll', 'gems', 'xp', 'ti', 'tp', 'petSeq', 'slots', 'adopts', 'trips', 'raised', 'cares', 'fetches', 'zoomies', 'races', 'best', 'gold', 'finds', 'drops', 'shifts', 'walk', 'emotes', 'friends', 'buys', 'qi', 'x2Until', 'treatAt', 'playtime', 'lastSeen', 'tut']) if (!finite(p[k]) || p[k] < 0) p[k] = 0;
        p.coins = Math.floor(p.coins); p.gems = Math.floor(p.gems); p.xp = Math.floor(p.xp);
        for (const k of ['tk', 'album', 'owned', 'tools', 'hunts', 'huntDone', 'jobs', 'daily', 'codes', 'dq', 'seen', 'barn']) p[k] = obj(p[k]);
        for (const k of ['acc', 'saddle', 'trails']) p.owned[k] = obj(p.owned[k]);
        for (const k of HUNT_KEYS) p.hunts[k] = obj(p.hunts[k]);
        // (the picnic blanket and the fetch ball are everyone's)
        p.owned.saddle[SADDLES[0].id] = 1; p.tools.ball = 1;
        p.slots = clamp(Math.floor(p.slots), 0, SLOTS.length - 1);
        p.ti = clamp(Math.floor(p.ti), 0, GUIDE.length);
        const ids = new Set();
        p.pets = (Array.isArray(p.pets) ? p.pets : []).filter((x) => x && typeof x === 'object' && species(x.sp) && finite(x.id) && x.id > 0 && !ids.has(x.id) && ids.add(x.id));
        for (const x of p.pets) {
            // (one not named yet goes by its kind's name)
            x.named = x.named === 0 ? 0 : 1;
            x.name = x.named ? cleanPetName(x.name) || PET_NAMES[x.id % PET_NAMES.length] : species(x.sp).name;
            x.love = finite(x.love) && x.love > 0 ? x.love : 0;
            for (const k of NEEDS) x[k] = finite(x[k]) ? clamp(x[k], 0, 100) : 50;
            x.sick = x.sick ? 1 : 0; x.raised = x.raised || stageOf(x) >= GROWN ? 1 : 0;
            if (typeof x.acc !== 'string' || (x.acc && !p.owned.acc[x.acc])) x.acc = '';
            x.bed = x.bed && finite(x.bed.x) && finite(x.bed.z) && bedOk(x.bed.x, x.bed.z) ? { x: x.bed.x, z: x.bed.z, r: num(x.bed.r, 0) } : null;
            if (!finite(x.born)) x.born = Date.now();
            if (!finite(x.cu)) x.cu = 0;
            if (!p.album[x.sp]) p.album[x.sp] = 1;
        }
        p.petSeq = Math.max(Math.floor(p.petSeq), 0, ...p.pets.map((x) => x.id));
        if (!finite(p.pet) || (p.pet && !ids.has(p.pet))) p.pet = p.pets.length ? p.pets[0].id : 0;
        p.albumN = albumCount(p);
        if (!saddleById(p.saddle) || !p.owned.saddle[p.saddle]) p.saddle = SADDLES[0].id;
        if (typeof p.tool !== 'string' || (p.tool && !p.tools[p.tool])) p.tool = '';
        p.trail = clamp(Math.floor(num(p.trail, 0)), 0, TRAILS.length - 1);
        if (p.trail && !p.owned.trails[TRAILS[p.trail].id]) p.trail = 0;
        if (p.shift && (!jobById(p.shift.id) || !Array.isArray(p.shift.steps))) p.shift = null;
        if (!finite(p.barn.slot)) p.barn.slot = 0;
        p.barn.got = obj(p.barn.got);
        if (!finite(p.firstPlay)) p.firstPlay = Date.now();
    }
    // away from the game: needs run down slowly, and never to where a pet would be poorly
    offline(p, ms) {
        const secs = Math.min(OFFLINE_MAX, ms / 1000);
        if (!(secs > 1)) return;
        for (const pet of p.pets) for (const k of NEEDS) if (pet[k] > OFFLINE_FLOOR) pet[k] = r3(Math.max(OFFLINE_FLOOR, pet[k] - secs * 100 / NEED_SECS[k] * OFFLINE_DECAY));
    }

    // A dropped connection has 30 seconds to come back
    onDrop(client) {
        const r = this.allowReconnection(client, 30), s = this.sessions.get(client.sessionId);
        r.catch(() => {});
        if (s) { s.recon = r; s.dropAt = Date.now(); }
    }
    onReconnect(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        s.client = client; s.recon = null;
        kickOthers(s.profile.uid, s);
        client.send('hello', { now: Date.now(), bloxity: s.profile.uid.startsWith('legion_') });
        this.sendProfile(s, true);
        this.broadcastBoards(client);
    }
    onLeave(client) {
        const s = this.sessions.get(client.sessionId);
        this.state.players.delete(client.sessionId);
        this.sessions.delete(client.sessionId);
        markDirty();
        if (!s) return;
        const p = s.profile, st = s.stats;
        p.lastSeen = Date.now();
        recordSession({
            at: new Date(), secs: Math.round((Date.now() - s.joinedAt) / 1000), fresh: st.fresh, touch: st.touch,
            fps: st.fpsN ? Math.round(st.fpsSum / st.fpsN) : st.fps, fpsMin: st.fpsMin, q: st.q, gpu: st.gpu, load: st.load, dev: st.dev, errs: st.errs,
            tasks: st.tasks, trips: st.trips, skips: st.skips, adopts: st.adopts, cares: st.cares, raised: st.raised, races: st.races, finds: st.finds, drops: st.drops, shifts: st.shifts, buys: st.buys, coins: st.coins,
            pets: p.pets.length, lvl: levelOf(p.xp), ti: p.ti, qi: p.qi, squad: this.sessions.size + 1,
            firstTask: st.firstTaskAt ? Math.round((st.firstTaskAt - s.joinedAt) / 1000) : -1,
        }).catch((e) => console.warn('[stats]', e.message));
        if (!isOnline(p.uid)) releaseProfile(p.uid, isOnline);
    }
    onDispose() {
        liveRooms.delete(this);
        for (const s of this.sessions.values()) s.profile.lastSeen = Date.now();
        markDirty();
        return saveProfiles();
    }

    // ----- helpers -----
    sendTo(s, type, msg) { try { if (s) s.client.send(type, msg); } catch (e) { /* gone */ } }
    // one of your pets by its id; the one at your side
    pet(p, id) { id = Number(id) | 0; return (id && p.pets.find((x) => x.id === id)) || null; }
    active(p) { return this.pet(p, p.pet); }
    // the Rescue Center's slot right now; the kennels you've adopted from in it (a new slot: all six again)
    slot(now) { return barnSlot((now || Date.now()) + this.barnShift); }
    barnOf(p) { const slot = this.slot(); if (p.barn.slot !== slot) p.barn = { slot, got: {} }; return p.barn; }
    // what everyone sees of you (only what changed goes out)
    syncPublic(s) {
        const p = s.profile, pl = s.player, J = p.shift && jobById(p.shift.id);
        const set = (k, v) => { if (pl[k] !== v) pl[k] = v; };
        set('name', p.name); set('title', titleOf(p)); set('lvl', Math.min(255, levelOf(p.xp)));
        set('pet', packPet(this.active(p))); set('veh', s.trip ? 'van' : s.riding ? 'pet' : s.wagon ? 'wagon' : '');
        set('trip', s.trip ? s.trip.dir + ':' + s.trip.at : '');
        set('trail', p.trail | 0); set('tool', p.tool || ''); set('job', J ? J.id : ''); set('item', this.itemOf(p));
    }
    // what's in your hands for the shift you're on (a parcel on its way)
    itemOf(p) {
        const sh = p.shift, J = sh && jobById(sh.id);
        return J && J.item && sh.steps[sh.i] && (!J.base || sh.has) ? J.item : '';
    }
    x2On(p, now) { return (p.x2Until || 0) > (now || Date.now()); }
    sendProfile(s, seal) {
        const p = s.profile, now = Date.now();
        s.dirtyAt = 0;
        this.dayCheck(s, now);
        this.checkGuide(s);
        this.checkQuests(s);
        this.syncPublic(s);
        const m = {
            name: p.name, coins: p.coins, coinsAll: p.coinsAll, gems: p.gems, xp: p.xp, lvl: levelOf(p.xp), ti: p.ti, tp: p.tp, tk: p.tk,
            pets: p.pets, pet: p.pet, slots: p.slots, album: p.album, adopts: p.adopts, raised: p.raised, cares: p.cares, fetches: p.fetches, zoomies: p.zoomies,
            races: p.races, best: p.best, gold: p.gold, owned: p.owned, saddle: p.saddle, trail: p.trail, tools: p.tools, tool: p.tool, hunts: p.hunts, huntDone: p.huntDone,
            finds: p.finds, drops: p.drops, shifts: p.shifts, jobs: p.jobs, shift: p.shift || null, walk: Math.floor(p.walk), buys: p.buys,
            qi: p.qi, qv: this.questValue(p, questAt(p.qi).kind), dq: p.dq, daily: p.daily, codes: p.codes, x2Until: p.x2Until, treatAt: p.treatAt, gifts: s.gifts,
            sessionSecs: s.playSecs, playtime: p.playtime, tut: p.tut, seen: p.seen, firstPlay: p.firstPlay, now,
            barn: this.barnOf(p), race: s.race ? { at: s.race.at, i: s.race.i } : null, riding: s.riding, wagon: s.wagon,
            trip: s.trip ? { dir: s.trip.dir, at: s.trip.at, until: s.trip.until } : null, trips: p.trips,
            visit: s.visit ? { checked: 1, calledAt: s.visit.calledAt, stall: s.visit.stall, sp: s.visit.sp, slot: s.visit.slot } : null,
        };
        if (!USE_DB && (seal || now - s.sealAt > 10000)) { s.sealAt = now; m.save = sealProfile(p); }
        this.sendTo(s, 'profile', m);
    }
    dirty(s) { if (!s.dirtyAt) s.dirtyAt = Date.now(); markDirty(); }
    changed(s) { this.sendProfile(s); saveSoon(); }
    toast(s, text, color) { this.sendTo(s, 'toast', { text, color: color || '#ffffff' }); }
    broke(s, need, name, cur) { this.sendTo(s, 'broke', { need: Math.ceil(need), name, cur }); }
    // coins earned (your level's bonus and x2 Coins on top; raw: the level is in the amount already, as in a job's pay): every one of
    // them goes on the Coins Earned board
    addCoins(s, n, why, at, raw) {
        const p = s.profile;
        n = Math.round(n * (raw ? 1 : lvlMult(p)) * (this.x2On(p) ? 2 : 1));
        if (!(n > 0)) return 0;
        p.coins += n; p.coinsAll += n; s.stats.coins += n;
        queueScore(p.uid, 'coins', n);
        this.sendTo(s, 'coins', { n, why: why || '', at: at || null });
        return n;
    }
    addGems(s, n) { if (n > 0) { s.profile.gems += n; this.sendTo(s, 'gems', { n }); } }
    // a new level pays: 40 coins a level, and a few gems every fifth; the jobs it opens are announced
    addXp(s, n) {
        const p = s.profile, l0 = levelOf(p.xp);
        if (!(n > 0)) return;
        p.xp += Math.round(n);
        const l1 = levelOf(p.xp);
        this.sendTo(s, 'xp', { n: Math.round(n), lvl: l1, up: l1 > l0 });
        for (let l = l0 + 1; l <= l1; l++) {
            this.addCoins(s, 40 * l, 'Level ' + l + '!');
            if (l % 5 === 0) this.addGems(s, 3);
            for (const J of JOBS) if (J.lvl === l) this.sendTo(s, 'unlock', { kind: 'job', id: J.id, text: J.icon + ' New job: ' + J.name + '! Pick it from JOBS.' });
        }
    }
    giveReward(s, r, why) {
        const p = s.profile, out = {};
        if (r.coins) out.coins = this.addCoins(s, r.coins, why);
        if (r.gems) { this.addGems(s, r.gems); out.gems = r.gems; }
        if (r.x2) { p.x2Until = Math.max(p.x2Until || 0, Date.now()) + r.x2 * 60000; out.x2 = r.x2; }
        if (why) this.toast(s, '🎁 ' + why + ' ' + rewardText(out), GOLD);
        return out;
    }
    // love: every stage a pet grows into pays (x its rarity); the first time it's Grown it's one more pet raised, and the town hears
    addLove(s, pet, n) {
        const p = s.profile, st0 = stageOf(pet);
        pet.love = Math.max(0, Math.round(pet.love + n));
        const st1 = stageOf(pet);
        for (let st = st0 + 1; st <= st1; st++) {
            const pay = STAGE_PAY[st], k = rarityOf(pet.sp).pay, gems = Math.round(pay[1] * k);
            const coins = this.addCoins(s, pay[0] * k, pet.name + ' grew!');
            this.addGems(s, gems);
            this.addXp(s, XP.stage);
            this.sendTo(s, 'grew', { id: pet.id, stage: st, name: pet.name, sp: pet.sp, coins, gems });
            if (st < GROWN || pet.raised) continue;
            pet.raised = 1; p.raised++; s.stats.raised++;
            queueScore(p.uid, 'raised', p.raised);
            this.broadcast('cheer', { s: s.id, name: pet.name, sp: pet.sp, stage: st }, { except: s.client });
        }
    }

    // ----- the guide -----
    curTask(p) { return GUIDE[p.ti] || null; }
    // the task you're on, by its id (a message about an older one is ignored)
    taskFor(s, id) { const t = this.curTask(s.profile); return t && (!id || t.id === id) ? t : null; }
    completeTask(s, t) {
        const p = s.profile, i = p.ti;
        if (!s.stats.firstTaskAt) s.stats.firstTaskAt = Date.now();
        s.stats.tasks++;
        p.ti++; p.tp = 0; p.tk = {};
        const coins = this.addCoins(s, taskCoins(i), 'Task done!');
        this.addXp(s, XP.task);
        this.sendTo(s, 'taskDone', { id: t.id, coins, next: p.ti });
    }
    // a task that's simply true by now (you're at the Rescue Center, a pet adopted, its bed down, a stage reached, something bought...) is
    // done the moment it comes up
    taskMet(s, t) {
        const p = s.profile, L = s.last;
        switch (t.kind) {
            // (the way there is done with what it led to: a bed put down without stepping on the doormat)
            case 'go': { const nx = GUIDE[GUIDE.indexOf(t) + 1]; return !!nx && nx.kind !== 'go' && this.taskMet(s, nx); }
            // a drive is done when you stand where it goes: out at the center (or you've a pet already), back in town
            case 'trip': return !s.trip && (t.dir === 'out' ? inLot(L.x, L.z) || p.pets.length > 0 : !inLot(L.x, L.z));
            case 'checkin': return !!s.visit || p.pets.length > 0;
            case 'adopt': return p.pets.length > 0;
            case 'bed': return p.pets.some((x) => x.bed);
            case 'name': return p.pets.length > 0 && p.pets[p.pets.length - 1].named !== 0;
            case 'stage': return p.raised > 0 || p.pets.some((x) => stageOf(x) >= t.n);
            case 'pets': return p.pets.length >= t.n;
            case 'buy': return p.buys > 0;
            case 'ride': return s.riding;
            case 'race': return p.races > 0;
            case 'finds': return huntCount(p) + p.drops >= t.n;
            default: return false;
        }
    }
    checkGuide(s) {
        for (let n = 0; n <= GUIDE.length; n++) { const t = this.curTask(s.profile); if (!t || !this.taskMet(s, t)) return; this.completeTask(s, t); }
    }
    // a "go" task: you're there
    onTaskDone(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const t = this.taskFor(s, m.id), L = s.last;
        if (!t || t.kind !== 'go' || !nearSpot(t.spot, L.x, L.z)) return;
        this.completeTask(s, t);
        this.changed(s);
    }
    // a course's ring, in order, your pet at your side
    onTaskRing(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, t = this.taskFor(s, m.id), L = s.last, k = m.k | 0;
        if (!t || t.kind !== 'course' || !this.active(p)) return;
        const c = COURSES[t.course];
        if (!c || k !== p.tp || k >= c.length || !near(L.x, L.z, c[k][0], c[k][1], RING_R)) return;
        p.tp++;
        if (p.tp >= c.length) this.completeTask(s, t);
        this.changed(s);
    }

    // ----- the Rescue Van: out to the Sunny Hills Rescue Center and home again -----
    visitNo(s, why, need) { this.sendTo(s, 'visitRefused', need > 0 ? { why, need: Math.ceil(need) } : { why }); }
    // into the van: at your curb in town (out), at the center's drop-off bay (back). From here the server drives: where you are is the
    // van's business until it pulls up (everyone works that out from players[].trip), and your moves are ignored
    onTripStart(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s || s.trip) return;
        const p = s.profile, L = s.last, now = Date.now(), dir = inLot(L.x, L.z) ? 'back' : 'out';
        if (!nearSpot(dir === 'out' ? 'vanStop' : 'vanBay', L.x, L.z)) { this.visitNo(s, 'far'); return; }
        // (a shift or a Clover Run is finished or given up first. A pet you were riding hops in with you; the wagon stays behind)
        if (p.shift || s.race) { this.visitNo(s, 'busy'); return; }
        this.dismount(s);
        s.wagon = false; s.care = null;
        // leaving the center: the visit is over
        if (dir === 'back') s.visit = null;
        s.trip = { dir, at: now, until: now + Math.round(ROUTES[dir].total * 1000) };
        this.sendTo(s, 'tripGo', { dir, at: s.trip.at, until: s.trip.until });
        this.changed(s);
    }
    // the van pulls up (or the drive was skipped): you're standing beside it
    endTrip(s, skipped) {
        const tr = s.trip, A = ARRIVE[tr.dir === 'out' ? 'center' : 'home'];
        s.trip = null;
        s.last = { x: A.x, y: 0, z: A.z };
        Object.assign(s.player, { x: A.x, y: 0, z: A.z, ry: A.ry, t: Date.now(), anim: 0, spd: 0 });
        s.profile.trips++; s.stats.trips++;
        if (skipped) s.stats.skips++;
        this.sendTo(s, 'tripEnd', { dir: tr.dir, x: A.x, z: A.z, ry: A.ry, skipped: !!skipped });
        this.changed(s);
    }
    // a skip (the drive, the waiting room) is paid for with a watched ad (its token checked with Boxity), else a few gems
    async paySkip(s, token, name) {
        if (typeof token === 'string' && token) {
            s.adBusy = true;
            const ok = await adOk(token);
            s.adBusy = false;
            if (!ok || !this.sessions.has(s.id)) { this.toast(s, 'The ad didn\'t finish: try again later', RED); return false; }
            return true;
        }
        const p = s.profile;
        if (p.gems < CFG.skipGems) { this.broke(s, CFG.skipGems - p.gems, name, 'gems'); return false; }
        p.gems -= CFG.skipGems;
        return true;
    }
    async onTripSkip(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || !s.trip || s.adBusy) return;
        const tr = s.trip;
        if (!(await this.paySkip(s, m.token, 'Skip the drive'))) return;
        // (the van may have got there while the ad's token was being checked: nothing left to skip)
        if (s.trip === tr) this.endTrip(s, true); else this.changed(s);
    }

    // ----- the visit: the check-in desk, the waiting room, the kennels, Basil's interview -----
    // Juniper's three questions at the desk: you're on the list, and called in a little while (sooner on a session's first visit)
    onCheckin(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const L = s.last, now = Date.now();
        if (!nearSpot('desk', L.x, L.z)) { this.visitNo(s, 'far'); return; }
        if (!answersOk(m.a, CHECKIN)) return;
        // (checked in already: nothing changes, the wait isn't started again)
        if (!s.visit) {
            s.visit = { checked: 1, calledAt: now + (s.visited ? CFG.waitSecs : CFG.waitFirst) * 1000, called: false, stall: -1, sp: '', slot: this.slot(now) };
            s.visited = true;
        }
        this.changed(s);
    }
    // your turn: the kennel hall's door opens
    call(s) {
        const v = s.visit;
        v.called = true; v.calledAt = Math.min(v.calledAt, Date.now());
        this.sendTo(s, 'called', {});
    }
    async onWaitSkip(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || s.adBusy) return;
        const v = s.visit;
        if (!v) { this.visitNo(s, 'order'); return; }
        if (v.called || !(await this.paySkip(s, m.token, 'Skip the wait'))) return;
        if (s.visit === v && !v.called) this.call(s);
        this.changed(s);
    }
    // this kennel's animal is the one you'd like (you can change your mind until the interview)
    onChoose(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, v = s.visit, L = s.last, i = finite(m.stall) ? Math.floor(m.stall) : -1;
        if (!v || !v.called) { this.visitNo(s, 'order'); return; }
        if (i < 0 || i >= CFG.stalls) { this.visitNo(s, 'gone'); return; }
        if (!nearSpot('stall' + i, L.x, L.z)) { this.visitNo(s, 'far'); return; }
        // (the kennel's animal is the slot's, the same for everyone: never what the client says it saw. If it does say, and the arrivals
        // have changed since it looked: 'gone')
        const B = this.barnOf(p), sp = barnStock(B.slot)[i], fee = adoptFee(sp, p);
        if (typeof m.sp === 'string' && m.sp !== sp) { this.visitNo(s, 'gone'); return; }
        if (B.got[i]) { this.visitNo(s, 'taken'); return; }
        if (p.pets.length >= slotsOf(p)) { this.visitNo(s, 'room'); return; }
        if (p.coins < fee) { this.visitNo(s, 'coins', fee - p.coins); return; }
        v.stall = i; v.sp = sp; v.slot = B.slot;
        this.sendTo(s, 'chosen', { stall: i, sp });
        this.sendProfile(s);
    }
    // Basil's three questions, the animal chosen: now it's yours (the one you chose, even if the kennels have new arrivals since). It
    // goes by its kind's name until you name it at home, comes along at your side, and every caring answer gave it a little love to
    // start with. The visit goes on: with room at home you may choose again
    onInterview(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, v = s.visit, L = s.last, now = Date.now();
        if (!v || !v.called || v.stall < 0) { this.visitNo(s, 'order'); return; }
        if (!nearSpot('office', L.x, L.z)) { this.visitNo(s, 'far'); return; }
        if (!answersOk(m.a, INTERVIEW) || now - (s.adoptAt || 0) < 500) return;
        const S = species(v.sp), B = this.barnOf(p), same = B.slot === v.slot, stall = v.stall;
        if (!S) { v.stall = -1; v.sp = ''; this.visitNo(s, 'gone'); return; }
        if (same && B.got[stall]) { this.visitNo(s, 'taken'); return; }
        if (p.pets.length >= slotsOf(p)) { this.visitNo(s, 'room'); return; }
        const fee = adoptFee(S.id, p), first = p.adopts === 0;
        if (p.coins < fee) { this.visitNo(s, 'coins', fee - p.coins); return; }
        s.adoptAt = now;
        p.coins -= fee;
        const pet = newPet(++p.petSeq, S.id, S.name, now);
        pet.named = 0; pet.cu = 0;
        p.pets.push(pet); p.adopts++; s.stats.adopts++;
        if (same) B.got[stall] = 1;
        v.stall = -1; v.sp = '';
        this.setActive(s, pet.id);
        const good = m.a.reduce((n, i, k) => n + (INTERVIEW[k].a[i][1] ? 1 : 0), 0), love = good * CFG.interviewLove;
        this.sendTo(s, 'adopted', { pet, stall, fee, first, good, love, cert: { player: p.name, sp: S.id, date: now } });
        this.addLove(s, pet, love);
        p.album[S.id] = (p.album[S.id] | 0) + 1;
        if (p.album[S.id] === 1) {
            const n = p.albumN = albumCount(p);
            this.sendTo(s, 'albumNew', { sp: S.id, n });
            queueScore(p.uid, 'album', n);
            for (const r of ALBUM_REWARDS) if (r.n === n) { this.giveReward(s, r, 'Pet Album: ' + n + ' different animals!'); this.sendTo(s, 'albumReward', { n }); }
        }
        this.addXp(s, XP.adopt);
        this.changed(s);
    }

    // ----- your pets -----
    // a name for a pet (the guide's 'name' step: the newest one, home from the Rescue Center)
    onPetName(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const pet = this.pet(s.profile, m.id), name = petName(m.name), now = Date.now();
        if (!pet || now - (s.nameAt || 0) < 400) return;
        if (!name) { this.toast(s, 'Try another name', RED); return; }
        if (name === pet.name && pet.named !== 0) return;
        s.nameAt = now;
        pet.name = name; pet.named = 1;
        this.changed(s);
    }
    // which pet is at your side (0: they all stay home)
    onPetActive(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, id = Number(m.id) | 0, now = Date.now();
        if (id === p.pet || (id && !this.pet(p, id)) || now - (s.activeAt || 0) < 300) return;
        s.activeAt = now;
        this.setActive(s, id);
        this.changed(s);
    }
    // another pet at your side: you're off the one you rode, and a care action under way is over
    setActive(s, id) { s.profile.pet = id; s.care = null; this.dismount(s); }
    // off your pet: a Clover Run under way is over (off a flier up in the air: a few seconds to come down in)
    dismount(s) {
        if (s.riding && s.last.y > 30) s.fallUntil = Date.now() + 6000;
        s.riding = false;
        if (s.race) { s.race = null; this.toast(s, 'Clover Run: you left the saddle. Start again at the Trail Gate!', RED); }
    }
    onPetAcc(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, pet = this.pet(p, m.id), id = String(m.acc || '');
        if (!pet || pet.acc === id || (id && (!accById(id) || !p.owned.acc[id]))) return;
        pet.acc = id;
        this.changed(s);
    }
    // a pet's bed: in the pet room (you're there), a little apart from the others
    onPetBed(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, pet = this.pet(p, m.id), L = s.last;
        if (!pet || !finite(m.x) || !finite(m.z)) return;
        const x = Math.round(m.x * 10) / 10, z = Math.round(m.z * 10) / 10;
        if (!bedOk(x, z)) { this.toast(s, 'Beds go in the pet room', RED); return; }
        if (!near(L.x, L.z, x, z, 6)) return;
        if (p.pets.some((o) => o !== pet && o.bed && Math.hypot(o.bed.x - x, o.bed.z - z) < BED_GAP)) { this.toast(s, 'Too close to another bed', RED); return; }
        pet.bed = { x, z, r: Math.round(clamp(num(m.r, 0), -7, 7) * 100) / 100 };
        this.changed(s);
    }
    // goodbye: it goes to a new family (it stays in your Album); never your only pet
    onPetRehome(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, pet = this.pet(p, m.id), now = Date.now();
        if (!pet || now - (s.rehomeAt || 0) < 500) return;
        if (p.pets.length < 2) { this.toast(s, pet.name + ' is your only pet, and needs you!', RED); return; }
        s.rehomeAt = now;
        const coins = this.addCoins(s, rehomePay(pet), pet.name + ' has a new family');
        p.pets.splice(p.pets.indexOf(pet), 1);
        if (s.care && s.care.id === pet.id) s.care = null;
        if (p.pet === pet.id) this.setActive(s, p.pets[0].id);
        this.sendTo(s, 'rehomed', { id: pet.id, coins });
        this.changed(s);
    }

    // ----- caring -----
    // why a care action can't be done ('' when it can): 'pet' it isn't with you (not at your side, and you're not at home with it),
    // 'far' you're not at a station for it (or its own bed, for a nap), 'full' it doesn't need it, 'well' the vet has nothing to do,
    // 'soon' it has only just had a cuddle
    careWhy(s, k, pet, spot, now) {
        const p = s.profile, L = s.last, C = CARE[k];
        if (!pet || (pet.id !== p.pet && !inHome(L.x, L.z))) return 'pet';
        if (k === 'cuddle') return now - (pet.cu || 0) < C.gap * 1000 ? 'soon' : '';
        const S = SPOTS[spot];
        const there = S && S.care === k ? nearSpot(spot, L.x, L.z) : k === 'nap' && !spot && pet.bed ? near(L.x, L.z, pet.bed.x, pet.bed.z, 3) : false;
        if (!there) return 'far';
        if (k === 'vet') return pet.sick ? '' : 'well';
        return pet[C.need] >= CFG.careUnder ? 'full' : '';
    }
    // a timed care action begun where it should be (the server's clock starts)
    onCareStart(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const k = String(m.k || ''), C = CARE[k], spot = String(m.spot || '').slice(0, 24), now = Date.now();
        if (!C || !C.secs) return;
        const pet = this.pet(s.profile, m.id), why = this.careWhy(s, k, pet, spot, now);
        s.care = null;
        if (why) { this.sendTo(s, 'refused', { k, why }); return; }
        s.care = { k, id: pet.id, spot, at: now };
    }
    onCareDone(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const k = String(m.k || ''), C = CARE[k], c = s.care, now = Date.now();
        if (!C || !C.secs) return;
        // (not begun, or over too quickly: the action is still on, and may be finished when its time is up)
        if (!c || c.k !== k || c.id !== (Number(m.id) | 0) || now - c.at < C.secs * 1000 * CFG.useSlack) { this.sendTo(s, 'refused', { k, why: 'soon' }); return; }
        const pet = this.pet(s.profile, c.id), why = this.careWhy(s, k, pet, c.spot, now);
        s.care = null;
        if (why) { this.sendTo(s, 'refused', { k, why }); return; }
        this.careFor(s, pet, k, now);
        this.changed(s);
    }
    // looked after: the need filled, love, and coins by how old, rare and close the pet is. A cuddle always gives love, but pays only a
    // pet that wanted one
    careFor(s, pet, k, now) {
        const p = s.profile, C = CARE[k], low = !C.need || pet[C.need] < CFG.careUnder, small = k === 'cuddle';
        if (C.need) pet[C.need] = Math.min(100, r3(pet[C.need] + C.fill));
        if (small) pet.cu = now;
        if (k === 'vet') { pet.sick = 0; s.well[pet.id] = now + SICK_GRACE; this.sendTo(s, 'cured', { id: pet.id }); }
        p.cares++; s.stats.cares++;
        const coins = low ? this.addCoins(s, carePay(pet, k), C.name, { x: s.last.x, z: s.last.z }) : 0;
        if (low) this.addXp(s, small ? XP.small : XP.care);
        this.sendTo(s, 'cared', { k, id: pet.id, coins, love: C.love, need: C.need ? pet[C.need] : null });
        this.addLove(s, pet, C.love);
        this.dprog(s, 'cares', 1);
        const t = this.curTask(p);
        if (t && t.kind === 'care' && t.k === k) this.completeTask(s, t);
    }
    // fetch: the pet at your side brought the ball back. It always counts as a game played; it pays (love, a few coins) a pet that was
    // getting bored, like any other care
    onFetch(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, pet = this.active(p), now = Date.now(), C = CARE.fetch;
        if (!pet || pet.id !== (Number(m.id) | 0) || p.tool !== 'ball' || !finite(m.d) || m.d < CFG.fetchMin || now - (s.fetchAt || 0) < CFG.throwGap * 1000 * CFG.useSlack) return;
        s.fetchAt = now;
        const low = pet.fun < CFG.careUnder;
        pet.fun = Math.min(100, r3(pet.fun + C.fill));
        p.fetches++;
        const coins = low ? this.addCoins(s, carePay(pet, 'fetch'), C.name, { x: s.last.x, z: s.last.z }) : 0;
        if (low) this.addXp(s, XP.small);
        this.sendTo(s, 'fetched', { id: pet.id, coins, love: low ? C.love : 0 });
        if (low) this.addLove(s, pet, C.love);
        this.dprog(s, 'fetches', 1);
        const t = this.curTask(p);
        if (t && t.kind === 'fetch' && ++p.tp >= t.n) this.completeTask(s, t);
        this.changed(s);
    }
    fallSick(s, pet) {
        pet.sick = 1;
        this.sendTo(s, 'sick', { id: pet.id });
        if (pet.id === s.profile.pet && s.riding) this.dismount(s);
    }
    // once a minute: a pet left with a need right down may fall poorly (not one the vet has just seen)
    sickRoll(s, chance) {
        const now = Date.now();
        for (const pet of s.profile.pets) {
            if (pet.sick || now < (s.well[pet.id] || 0) || !NEEDS.some((k) => pet[k] < CFG.sickNeed) || Math.random() >= chance) continue;
            this.fallSick(s, pet);
            this.dirty(s);
        }
    }

    // ----- riding, the pet wagon, the Clover Run -----
    // on (or off) the pet at your side: a Grown one, and well. What everyone sees you on is set here, never by the client
    onRide(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const pet = this.active(s.profile);
        if (!m.on) { if (s.riding) { this.dismount(s); this.changed(s); } return; }
        if (s.riding || !pet) return;
        if (stageOf(pet) < GROWN) { this.toast(s, pet.name + ' is too little to ride yet', RED); return; }
        if (pet.sick) { this.toast(s, pet.name + ' is poorly: off to the vet first', RED); return; }
        s.riding = true; s.wagon = false; s.care = null;
        this.changed(s);
    }
    onWagon(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || !!m.on === s.wagon) return;
        if (m.on) { this.dismount(s); s.care = null; }
        s.wagon = !!m.on;
        this.changed(s);
    }
    onRaceStart(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const L = s.last, now = Date.now();
        if (!s.riding || !nearSpot('trailGate', L.x, L.z) || (s.race && now - s.race.at < 1000)) return;
        s.race = { at: now, i: 0 };
        this.sendTo(s, 'raceGo', { at: now });
        this.sendProfile(s);
    }
    // the run's rings, in order; the last one is the finish line
    onRaceRing(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const r = s.race, c = COURSES[RACE.course], L = s.last, k = m.k | 0, now = Date.now();
        if (!r || !s.riding || k !== r.i || !near(L.x, L.z, c[k][0], c[k][1], RING_R)) return;
        r.i++;
        if (r.i < c.length) { this.sendTo(s, 'raceRing', { k }); return; }
        const p = s.profile, ms = now - r.at;
        s.race = null;
        // (nothing gets round that fast)
        if (ms < RUN_LEN / CFG.vMaxCheck * 1000) { this.toast(s, 'That run was too quick to count', RED); this.sendProfile(s); return; }
        const medal = raceMedal(ms / 1000), pay = RACE.pay[medal], pb = !p.best || ms < p.best;
        p.races++; s.stats.races++;
        if (pb) p.best = ms;
        if (medal === 0) p.gold++;
        // (a medal's gems only come with a personal best: the same Gold run again and again pays its coins, not gems for ever)
        const coins = this.addCoins(s, pay[0], 'Clover Run: ' + RACE.names[medal] + '!'), gems = pb ? pay[1] : 0;
        this.addGems(s, gems);
        this.addXp(s, XP.race);
        queueScore(p.uid, 'trail', ms);
        this.sendTo(s, 'raceDone', { ms, medal, best: p.best, coins, gems, pb });
        this.dprog(s, 'races', 1);
        this.changed(s);
    }

    // ----- the hidden things and the treat baskets -----
    onFind(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, h = String(m.h || ''), k = m.k | 0, L = s.last, list = HUNT_POS[h], H = HUNTS[h];
        if (!list || !H || k < 0 || k >= list.length || p.hunts[h][k]) return;
        const at = list[k];
        if (!near(L.x, L.z, at[0], at[2], 4) || Math.abs(L.y - at[1]) > 9) return;
        p.hunts[h][k] = 1; p.finds++; s.stats.finds++;
        const n = Object.keys(p.hunts[h]).length;
        this.addCoins(s, H.coins, H.name);
        this.addXp(s, XP.find);
        this.sendTo(s, 'found', { h, k, n, of: H.n });
        if (n >= H.n && !p.huntDone[h]) {
            p.huntDone[h] = 1;
            // the hunt's prize: the Golden Saddle (on, if it's faster than yours), the Party Hat, the Rainbow Trail (on)
            const sd = saddleById(H.reward), tr = TRAILS.findIndex((x) => x.id === H.reward);
            if (sd) { p.owned.saddle[sd.id] = 1; if (sd.speed > saddleById(p.saddle).speed) p.saddle = sd.id; }
            else if (accById(H.reward)) p.owned.acc[H.reward] = 1;
            else if (tr > 0) { p.owned.trails[H.reward] = 1; p.trail = tr; }
            const b = huntBonus(h);
            this.addCoins(s, b.coins, 'All ' + H.name + ' found!');
            this.addGems(s, b.gems);
            this.sendTo(s, 'huntDone', { h, reward: H.rewardName });
        }
        this.changed(s);
    }
    pickDrops(now) {
        const taken = new Set(), list = [];
        while (list.length < CFG.dropN) { const i = Math.floor(Math.random() * DROPS.length); if (!taken.has(i)) { taken.add(i); list.push(i); } }
        this.dropList = list; this.dropSeq++;
        this.state.drops = this.dropSeq + ':' + list.join(',');
        this.state.dropEnd = now + CFG.dropLife * 1000;
        this.broadcast('dropsNew', { n: list.length });
    }
    // a treat basket: the first to reach it gets it
    onBasket(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const i = m.i | 0, j = this.dropList.indexOf(i), L = s.last;
        if (j < 0 || Date.now() > this.state.dropEnd || !near(L.x, L.z, DROPS[i][0], DROPS[i][1], 4)) return;
        this.dropList.splice(j, 1);
        this.state.drops = this.dropSeq + ':' + this.dropList.join(',');
        const p = s.profile;
        p.drops++; s.stats.drops++;
        this.addCoins(s, dropCoins(levelOf(p.xp), Math.random()), 'Treat basket!', { x: DROPS[i][0], z: DROPS[i][1] });
        if (Math.random() < 0.25) this.addGems(s, 1);
        this.addXp(s, XP.drop);
        this.dprog(s, 'drops', 1);
        this.broadcast('dropTaken', { s: client.sessionId, i, name: p.name });
        this.changed(s);
    }

    // ----- jobs -----
    onJobStart(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, J = jobById(String(m.id || '')), pet = this.active(p);
        if (!J) return;
        if (inLot(s.last.x, s.last.z)) { this.toast(s, 'The jobs are back in town: take the van home first', RED); return; }
        if (levelOf(p.xp) < J.lvl) { this.toast(s, J.name + ' opens at Level ' + J.lvl, RED); return; }
        if ((J.pet || J.grown) && !pet) { this.toast(s, 'Bring a pet along for this job', RED); return; }
        if (J.grown && stageOf(pet) < GROWN) { this.toast(s, J.name + ' needs a Grown pet to ride', RED); return; }
        const steps = [];
        if (J.kind === 'route') {
            const pts = JOB_POINTS[J.pts], pool = pts.map((_, i) => i);
            for (let i = 0; i < J.n && pool.length; i++) {
                const k = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
                if (J.base) steps.push({ b: 1 });
                steps.push({ k });
            }
        } else {
            // (never the same spot twice running, when there's another to go to)
            let last = '';
            for (let i = 0; i < J.n; i++) { let id; do { id = J.spots[Math.floor(Math.random() * J.spots.length)]; } while (J.spots.length > 1 && id === last); steps.push({ s: last = id }); }
        }
        p.shift = { id: J.id, steps, i: 0, has: false, at: Date.now() };
        s.jsAt = 0;
        this.toast(s, J.icon + ' ' + J.name + ': ' + J.text, GOLD);
        this.changed(s);
    }
    // a "work" step started where it should be (the server's clock starts)
    onJobUse(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const sh = s.profile.shift, J = sh && jobById(sh.id), st = sh && sh.steps[sh.i];
        if (!J || !st || !this.atStep(s, J, st)) return;
        s.jsAt = Date.now();
    }
    atStep(s, J, st) {
        const L = s.last;
        if (st.b) return nearSpot(J.base, L.x, L.z);
        if (st.k !== undefined) { const q = JOB_POINTS[J.pts][st.k]; return !!q && near(L.x, L.z, q[0], q[1], JOB_R); }
        if (st.s) return nearSpot(st.s, L.x, L.z);
        return false;
    }
    onJobPoint(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, sh = p.shift, J = sh && jobById(sh.id), now = Date.now();
        if (!J || (m.i | 0) !== sh.i) return;
        const st = sh.steps[sh.i];
        if (!st || !this.atStep(s, J, st)) return;
        // a job with your pet: it's at your side (and you're on it, for a ride-out)
        const why = J.grown && !s.riding ? 'Ride your pet to the lookouts' : J.pet && !this.active(p) ? 'Your pet has to come along' : '';
        if (why) { if (now - (s.whyAt || 0) > 3000) { s.whyAt = now; this.toast(s, why, RED); } return; }
        if (st.b) { sh.has = true; sh.i++; this.changed(s); return; }
        if (J.kind === 'work' && (!s.jsAt || now - s.jsAt < J.secs * 1000 * CFG.useSlack)) return;
        if (J.base && !sh.has) return;
        sh.has = false; sh.i++; s.jsAt = 0;
        const shifts = p.jobs[J.id] | 0;
        this.addCoins(s, jobPay(J, shifts, p), J.name, { x: s.last.x, z: s.last.z }, true);
        this.addXp(s, XP.job);
        if (sh.i >= sh.steps.length) {
            const r0 = rankOf(shifts), r1 = rankOf(shifts + 1);
            this.addCoins(s, shiftBonus(J, shifts, p), 'Shift done!', null, true);
            this.addXp(s, XP.shift);
            p.jobs[J.id] = shifts + 1; p.shifts++; s.stats.shifts++;
            p.shift = null;
            this.sendTo(s, 'shiftDone', { id: J.id, shifts: shifts + 1, rankUp: r1 > r0 ? r1 : -1 });
            this.dprog(s, 'shifts', 1);
        }
        this.changed(s);
    }
    onJobQuit(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s || !s.profile.shift) return;
        s.profile.shift = null;
        this.changed(s);
    }

    // ----- the shop (The Treat Jar) -----
    onBuy(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, kind = String(m.kind || '');
        let id = String(m.id === undefined ? '' : m.id), item = null, owned = null, pet = null;
        if (kind === 'acc') { item = accById(id); owned = p.owned.acc; }
        else if (kind === 'saddle') { item = saddleById(id); owned = p.owned.saddle; }
        else if (kind === 'trail') { item = TRAILS.find((x) => x.id === id); owned = p.owned.trails; }
        // the next room at home (whatever id came with it)
        else if (kind === 'slot') { const n = SLOTS[p.slots + 1]; if (n) { item = { ...n, name: 'Room for ' + n.n + ' pets' }; id = String(n.n); } }
        // a Growth Treat, for the pet named (else the one at your side): not one that can't grow any closer to you
        else if (kind === 'treat') {
            pet = this.pet(p, id) || this.active(p);
            if (!pet) { this.toast(s, 'Bring the pet the treat is for', RED); return; }
            if (bondOf(pet) >= BOND_MAX) { this.toast(s, pet.name + ' couldn\'t love you more!', RED); return; }
            item = { gems: CFG.treatGems, name: 'Growth Treat' }; id = String(pet.id);
        }
        if (!item || (owned && (owned[id] || item.hunt || id === 'none'))) return;
        if (item.gems) { if (p.gems < item.gems) { this.broke(s, item.gems - p.gems, item.name, 'gems'); return; } p.gems -= item.gems; }
        else { if (p.coins < (item.coins || 0)) { this.broke(s, item.coins - p.coins, item.name, 'coins'); return; } p.coins -= item.coins || 0; }
        p.buys++; s.stats.buys++;
        if (owned) owned[id] = 1;
        // new things go straight on: the accessory on the pet at your side, the saddle, the trail
        if (kind === 'acc') { const a = this.active(p); if (a) a.acc = id; }
        if (kind === 'saddle') p.saddle = id;
        if (kind === 'trail') p.trail = TRAILS.indexOf(item);
        if (kind === 'slot') p.slots++;
        this.sendTo(s, 'bought', { kind, id, name: item.name });
        if (pet) this.addLove(s, pet, CFG.treatLove);
        this.changed(s);
    }
    onEquip(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, kind = String(m.kind || ''), id = String(m.id || '');
        if (kind === 'saddle') { if (!saddleById(id) || !p.owned.saddle[id]) return; p.saddle = id; }
        else if (kind === 'tool') { if (id && !p.tools[id]) return; p.tool = id; }
        else if (kind === 'trail') { const i = TRAILS.findIndex((x) => x.id === id); if (i < 0 || (i && !p.owned.trails[id])) return; p.trail = i; }
        else return;
        this.changed(s);
    }
    onX2(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile;
        if (p.gems < CFG.x2Gems) { this.broke(s, CFG.x2Gems - p.gems, 'x2 Coins', 'gems'); return; }
        p.gems -= CFG.x2Gems;
        p.x2Until = Math.max(p.x2Until || 0, Date.now()) + CFG.x2Mins * 60000;
        this.toast(s, '💰 x2 Coins for ' + CFG.x2Mins + ' minutes!', GOLD);
        this.changed(s);
    }
    // ----- rewarded ads (the token checked with Boxity first) -----
    async onAdX2(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || s.adBusy) return;
        s.adBusy = true;
        const ok = await adOk(m.token);
        s.adBusy = false;
        if (!ok || !this.sessions.has(client.sessionId)) { this.toast(s, 'The ad didn\'t finish: try again later', RED); return; }
        const p = s.profile;
        p.x2Until = Math.max(p.x2Until || 0, Date.now()) + CFG.adX2Mins * 60000;
        this.toast(s, '💰 x2 Coins for ' + CFG.adX2Mins + ' minutes!', GOLD);
        this.changed(s);
    }
    // a Growth Treat for the pet at your side (or the one named), every few minutes
    async onAdTreat(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || s.adBusy) return;
        const left = CFG.adTreatMins * 60000 - (Date.now() - (s.profile.treatAt || 0));
        if (left > 0) { this.toast(s, 'The next free treat is ready in ' + Math.ceil(left / 60000) + ' min', RED); return; }
        if (!(this.pet(s.profile, m.id) || this.active(s.profile))) { this.toast(s, 'Bring the pet the treat is for', RED); return; }
        s.adBusy = true;
        const ok = await adOk(m.token);
        s.adBusy = false;
        if (!ok || !this.sessions.has(client.sessionId)) { this.toast(s, 'The ad didn\'t finish: try again later', RED); return; }
        // (who you are may have changed while the token was checked: the pet is looked up again)
        const p = s.profile, pet = this.pet(p, m.id) || this.active(p);
        if (!pet) return;
        p.treatAt = Date.now();
        this.toast(s, '🍪 A Growth Treat for ' + pet.name + '!', GOLD);
        this.addLove(s, pet, CFG.treatLove);
        this.changed(s);
    }

    // ----- the clock -----
    update() {
        const now = Date.now(), dt = Math.min(0.2, (now - this.lastTick) / 1000);
        this.lastTick = now;
        this.state.now = now;
        try {
            const slot = this.slot(now);
            if (this.state.barn !== slot) this.state.barn = slot;
            if (now >= this.nextDrop) { this.nextDrop = now + CFG.dropEvery * 1000; this.pickDrops(now); }
            if (this.dropList.length && now > this.state.dropEnd) { this.dropList = []; this.state.drops = this.dropSeq + ':'; }
            // Zoomies in Clover Park: every so often, for a little while
            if (this.state.partyEnd) { if (now >= this.state.partyEnd) { this.state.partyEnd = 0; this.broadcast('zoomies', { on: false, end: 0 }); } }
            else if (now >= this.state.partyAt) {
                this.state.partyEnd = now + CFG.partyLen * 1000; this.state.partyAt = now + CFG.partyEvery * 1000;
                this.partySeq++; this.partyAcc = 0;
                this.broadcast('zoomies', { on: true, end: this.state.partyEnd });
            }
            this.secAcc += dt;
            if (this.secAcc >= 1) { this.secAcc -= 1; this.tick(now); }
            for (const s of this.sessions.values()) {
                // the van pulls up; your name is called in the waiting room
                if (s.trip && now >= s.trip.until) this.endTrip(s, false);
                if (s.visit && !s.visit.called && now >= s.visit.calledAt) this.call(s);
                if (s.dirtyAt && now - s.dirtyAt > 300) this.sendProfile(s);
            }
        } catch (e) { console.warn('[update]', e.message); }
    }
    // every second
    tick(now) {
        const real = [...this.sessions.values()].filter((x) => !x.recon).length;
        const happy = ++this.happyAcc >= CFG.happyEvery, party = !!this.state.partyEnd && ++this.partyAcc >= 5, R = SPOTS.partyRing;
        if (happy) this.happyAcc = 0;
        if (party) this.partyAcc = 0;
        for (const s of this.sessions.values()) {
            const p = s.profile, L = s.last;
            if (s.recon) continue;
            p.playtime = (p.playtime || 0) + 1;
            p.lastSeen = now;
            s.playSecs++;
            this.dayCheck(s, now);
            // playing with someone else in town: a minute together counts (once a session)
            if (real > 1 && !s.friendDone && ++s.friendSecs >= 60) { s.friendDone = true; p.friends++; this.dprog(s, 'friends', 1); }
            const g = GIFTS.findIndex((x, i) => !s.gifts[i] && s.playSecs >= x.min * 60 && s.playSecs < x.min * 60 + 1);
            if (g >= 0) this.toast(s, '🎁 A FREE gift is ready!', GOLD);
            // every pet's needs run down: the one out with you at full pace, the ones at home at their ease
            for (const pet of p.pets) { const k = pet.id === p.pet ? 1 : HOME_DECAY; for (const n of NEEDS) pet[n] = Math.max(0, r3(pet[n] - 100 / NEED_SECS[n] * k)); }
            const pet = this.active(p);
            // a happy pet at your side grows fonder of you (a little faster on a ride): the profile goes out with it, needs and all
            if (happy && p.pets.length) { if (pet && moodOf(pet) === 'happy') this.addLove(s, pet, CFG.happyLove + (s.riding ? CFG.rideLove : 0)); this.dirty(s); }
            // Zoomies: your pet in the ring with you earns love and a few coins (a party joined counts once)
            if (party && pet && Math.hypot(L.x - R.x, L.z - R.z) <= R.r + 2) {
                if (s.partySeq !== this.partySeq) { s.partySeq = this.partySeq; p.zoomies++; this.dprog(s, 'zoomies', 1); }
                this.addCoins(s, CFG.partyCoins, 'Zoomies!');
                this.addLove(s, pet, CFG.partyLove);
                this.dirty(s);
            }
            if (++s.sickAcc >= 60) { s.sickAcc = 0; this.sickRoll(s, CFG.sickChance); }
            if (s.race && now - s.race.at > RACE_MAX) { s.race = null; this.toast(s, 'Clover Run: out of time. Start again at the Trail Gate!', RED); this.dirty(s); }
        }
        markDirty();
    }
    onMove(client, m) {
        const s = this.sessions.get(client.sessionId);
        // (in the van you're wherever it is: nothing the client says about that counts until it pulls up)
        if (!s || s.trip || !finite(m.x) || !finite(m.y) || !finite(m.z)) return;
        const now = Date.now(), L = s.last, p = s.profile;
        const dt = (now - s.lastAt) / 1000;
        s.lastAt = now;
        // up in the air only on a pet that flies
        const pet = s.riding && this.active(p), flying = !!pet && !!species(pet.sp).fly;
        const maxY = flying || now < (s.fallUntil || 0) ? 160 : 40, dist = Math.hypot(m.x - L.x, m.z - L.z);
        // on foot you're in town or on the Rescue Center's lot, and only the van goes from one to the other
        const bad = !inWorld(m.x, m.z) || inLot(m.x, m.z) !== inLot(L.x, L.z) || m.y > maxY || m.y < -10 || !moveBudget(s, dist, CFG.vMaxCheck, dt);
        if (bad) {
            if (now - s.snapAt > 400) { s.snapAt = now; this.sendTo(s, 'snap', { x: L.x, y: Math.min(L.y, maxY), z: L.z }); }
            return;
        }
        if (dist < 30) { p.walk = (p.walk || 0) + dist; if ((s.walkAcc = (s.walkAcc || 0) + dist) >= 100) { this.dprog(s, 'walk', Math.floor(s.walkAcc)); s.walkAcc %= 1; } }
        L.x = m.x; L.y = m.y; L.z = m.z;
        const pl = s.player;
        pl.x = m.x; pl.y = m.y; pl.z = m.z; pl.ry = finite(m.ry) ? m.ry : 0;
        pl.anim = finite(m.a) ? clamp(m.a | 0, 0, 3) : 0;
        // (the pose is only ever drawn: any short word will do. What you ride, hold and carry is the server's to say: syncPublic)
        const pose = typeof m.pose === 'string' && /^[a-z]{0,12}$/.test(m.pose) ? m.pose : '';
        if (pl.pose !== pose) pl.pose = pose;
        pl.spd = clamp(num(m.v, 0), 0, 90);
        pl.t = finite(m.ts) ? clamp(m.ts, now - 1500, now + 50) : now;
    }
    // Reset Character, a HOME button: the client says where it's off to before it jumps there (as a move, a jump that long is refused).
    // Always back to town: a drive under way and a visit to the Rescue Center are off
    onWarp(client, m) {
        const s = this.sessions.get(client.sessionId), now = Date.now();
        if (!s || now - (s.warpAt || 0) < 2000) return;
        s.warpAt = now;
        const sp = spawnFor(), to = m.to === 'home' ? { x: SPOTS.homeDoor.x, z: SPOTS.homeDoor.z - 4 } : { x: sp.x, z: sp.z };
        s.last = { x: to.x, y: 0, z: to.z };
        s.care = null; s.trip = null; s.visit = null;
        // (no short cuts on the Clover Run)
        if (s.race) { s.race = null; this.toast(s, 'Clover Run: you left the trail. Start again at the Trail Gate!', RED); }
        const pl = s.player;
        pl.x = to.x; pl.y = 0; pl.z = to.z; pl.t = now;
        this.changed(s);
    }

    // ----- quests, dailies -----
    questValue(p, kind) {
        switch (kind) {
            case 'adopts': return p.adopts;
            case 'cares': return p.cares;
            case 'raised': return p.raised;
            case 'album': return albumCount(p);
            case 'finds': return huntCount(p);
            case 'drops': return p.drops;
            case 'shifts': return p.shifts;
            case 'coinsAll': return Math.floor(p.coinsAll);
            case 'level': return levelOf(p.xp);
            case 'races': return p.races;
            case 'fetches': return p.fetches;
            case 'pets': return p.pets.length;
            case 'friends': return p.friends;
            case 'gold': return p.gold;
            default: return 0;
        }
    }
    checkQuests(s) {
        const p = s.profile;
        for (let n = 0; n < 5; n++) {
            const q = questAt(p.qi);
            if (this.questValue(p, q.kind) < q.n) return;
            p.qi++;
            this.giveReward(s, q, 'Quest done: ' + q.text + '!');
            this.sendTo(s, 'quest', { text: q.text });
        }
    }
    dayCheck(s, now) {
        const p = s.profile, day = dayKey(now);
        if (p.dq.day !== day || !Array.isArray(p.dq.list)) p.dq = { day, list: dailiesFor(day).map((id) => ({ id, p: 0, c: 0 })) };
    }
    dprog(s, kind, n) {
        const p = s.profile;
        this.dayCheck(s, Date.now());
        for (const q of p.dq.list) {
            const d = dailyDef(q.id);
            if (!d || d.kind !== kind || q.c) continue;
            q.p = Math.min(d.n, q.p + n);
            if (q.p >= d.n) { q.c = 1; this.giveReward(s, d, 'Daily quest done: ' + d.text + '!'); }
        }
        if (kind === 'emotes') p.emotes++;
    }
    onDaily(client) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, now = Date.now(), st = dailyStatus(p.daily, now);
        if (!st.can) return;
        p.daily = { last: dayKey(now), streak: st.streak + 1 };
        this.giveReward(s, DAILY[st.day], 'Daily reward: day ' + (st.day + 1) + '!');
        this.changed(s);
    }
    onGift(client, m) {
        const s = this.sessions.get(client.sessionId), i = m.i | 0, g = GIFTS[i];
        if (!s || !g || s.gifts[i] || s.playSecs < g.min * 60 - 2) return;
        s.gifts[i] = true;
        this.giveReward(s, g, 'FREE gift!');
        this.changed(s);
    }
    onCode(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const code = String(m.code || '').trim().toUpperCase().slice(0, 20), r = Object.prototype.hasOwnProperty.call(CODES, code) ? CODES[code] : null;
        if (!r) { this.sendTo(s, 'code', { ok: false, text: 'That code doesn\'t work' }); return; }
        if (s.profile.codes[code]) { this.sendTo(s, 'code', { ok: false, text: 'You already used that code' }); return; }
        s.profile.codes[code] = true;
        const shown = this.giveReward(s, r);
        this.sendTo(s, 'code', { ok: true, text: 'Code redeemed: ' + rewardText(shown) });
        this.changed(s);
    }
    onTut(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        if (finite(m.tut)) s.profile.tut = clamp(Math.max(s.profile.tut, m.tut | 0), 0, 99);
        if (typeof m.seen === 'string' && /^[a-z0-9]{1,12}$/.test(m.seen)) s.profile.seen[m.seen] = 1;
        markDirty();
    }
    onMeta(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const st = s.stats;
        if (typeof m.touch === 'boolean') st.touch = m.touch;
        if (finite(m.fps)) { const f = clamp(Math.round(m.fps), 0, 240); st.fps = f; st.fpsSum += f; st.fpsN++; st.fpsMin = st.fpsN === 1 ? f : Math.min(st.fpsMin, f); }
        if (typeof m.q === 'string') st.q = m.q.slice(0, 8);
        if (typeof m.gpu === 'string' && !st.gpu) st.gpu = m.gpu.slice(0, 90);
        if (finite(m.load) && !st.load) st.load = clamp(Math.round(m.load * 10) / 10, 0, 600);
        if (!st.dev && finite(m.w)) st.dev = { w: clamp(m.w | 0, 0, 9999), h: clamp(m.h | 0, 0, 9999), dpr: clamp(num(m.dpr, 1), 0, 8), cores: clamp(m.cores | 0, 0, 256), mem: clamp(num(m.mem, 0), 0, 1024) };
        if (Array.isArray(m.errs)) for (const e of m.errs.slice(0, 5)) if (typeof e === 'string' && st.errs.length < 8) st.errs.push(e.slice(0, 220));
    }
    // the town's own boards (by the Job Board in Paw Plaza): most pets raised, most coins earned, the fullest Album, the fastest Clover
    // Run (in ms: the lowest first). Each a list of { n: name, v: value }
    broadcastBoards(client) {
        const row = (key, v) => topProfiles(key).filter((p) => v(p) > 0).map((p) => ({ n: p.name, v: v(p) }));
        const m = { raised: row('raised', (p) => p.raised | 0), coins: row('coinsAll', (p) => Math.floor(p.coinsAll || 0)), album: row('album', (p) => p.albumN || albumCount(p)), trail: row('best', (p) => Math.round(p.best || 0)) };
        if (client) client.send('boards', m); else this.broadcast('boards', m);
    }
    // QA only (QA=1, never on Legion). m: coins, gems, xp (added); lvl (at least this level); ti (the guide's task); skip (finish the
    // task you're on); x, y, z (you're there); pet: { id (else the one at your side), love, stage, food, fun, clean, rest, needs (all
    // four), sick, cu (0: it can be cuddled again) }; give: a species id (a new pet, room or not), name; sickRoll (the minute's check
    // now, no luck needed); offline: seconds away; barn: slots to move the Rescue Center's arrivals on; zoomies: 1 start, -1 end; drops
    // (baskets now); raceAge: seconds to add to the run you're on; all (own everything in the shop); reset (a new player again);
    // at: 'center' | 'town' (you're there: no drive); trip: 'end' (the van pulls up now); visit (checked in, and called at once);
    // call (your name is called now)
    onQa(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s) return;
        const p = s.profile, now = Date.now();
        if (m.reset) { for (const k of Object.keys(p)) if (!['uid', 'name'].includes(k)) delete p[k]; getProfile(p.uid, p.name); this.fixProfile(p); Object.assign(s, { riding: false, wagon: false, care: null, race: null, well: {}, trip: null, visit: null, visited: false }); }
        if (finite(m.coins)) p.coins = Math.max(0, Math.floor(p.coins + m.coins));
        if (finite(m.gems)) p.gems = Math.max(0, Math.floor(p.gems + m.gems));
        if (finite(m.xp)) this.addXp(s, m.xp);
        if (finite(m.lvl)) p.xp = Math.max(p.xp, xpFor(clamp(m.lvl | 0, 1, 99)));
        if (finite(m.ti)) { p.ti = clamp(m.ti | 0, 0, GUIDE.length); p.tp = 0; p.tk = {}; }
        if (m.skip) { const t = this.curTask(p); if (t) this.completeTask(s, t); }
        if (m.drops) this.nextDrop = 0;
        if (m.zoomies > 0) { this.state.partyEnd = 0; this.state.partyAt = now; }
        if (m.zoomies < 0 && this.state.partyEnd) this.state.partyEnd = now;
        if (finite(m.barn)) this.barnShift += Math.round(m.barn) * CFG.barnEvery * 1000;
        if (m.all) { for (const a of ACCS) p.owned.acc[a.id] = 1; for (const a of SADDLES) p.owned.saddle[a.id] = 1; for (const a of TRAILS) if (a.id !== 'none') p.owned.trails[a.id] = 1; }
        if (typeof m.give === 'string' && species(m.give)) {
            const pet = newPet(++p.petSeq, m.give, petName(m.name) || randomPetName(), now);
            pet.named = 1; pet.cu = 0;
            p.pets.push(pet); p.album[pet.sp] = (p.album[pet.sp] | 0) + 1; p.albumN = albumCount(p);
            if (!this.active(p)) this.setActive(s, pet.id);
        }
        if (m.pet) {
            const q = obj(m.pet), pet = this.pet(p, q.id) || this.active(p);
            if (pet) {
                for (const k of NEEDS) { const v = finite(q[k]) ? q[k] : q.needs; if (finite(v)) pet[k] = clamp(v, 0, 100); }
                if (q.sick !== undefined) { if (q.sick && !pet.sick) this.fallSick(s, pet); else if (!q.sick) { pet.sick = 0; delete s.well[pet.id]; } }
                if (q.cu !== undefined) pet.cu = num(q.cu, 0);
                const love = finite(q.stage) ? loveFor(pet.sp, clamp(q.stage | 0, 0, GROWN)) : q.love;
                if (finite(love)) this.addLove(s, pet, Math.max(0, love) - pet.love);
            }
        }
        if (m.at === 'center' || m.at === 'town') {
            const A = m.at === 'center' ? ARRIVE.center : spawnFor();
            s.trip = null; s.visit = null;
            s.last = { x: A.x, y: 0, z: A.z };
            Object.assign(s.player, { x: A.x, y: 0, z: A.z, ry: A.ry, t: now });
        }
        if (m.trip === 'end' && s.trip) this.endTrip(s, false);
        if (m.visit && !s.visit) { s.visit = { checked: 1, calledAt: now, called: false, stall: -1, sp: '', slot: this.slot(now) }; s.visited = true; }
        if ((m.visit || m.call) && s.visit && !s.visit.called) this.call(s);
        if (m.sickRoll) this.sickRoll(s, 1);
        if (finite(m.offline)) this.offline(p, m.offline * 1000);
        if (finite(m.raceAge) && s.race) s.race.at -= m.raceAge * 1000;
        if (finite(m.x) && finite(m.z)) { s.last = { x: m.x, y: num(m.y, 0), z: m.z }; Object.assign(s.player, { x: m.x, y: num(m.y, 0), z: m.z, t: now }); }
        this.changed(s);
    }

    // ----- Bloxity -----
    async onBloxityLogin(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || !m || s.authing) return;
        s.authing = true;
        const legion = await verifyBloxityToken(m.token);
        s.authing = false;
        if (!legion || !this.sessions.has(client.sessionId)) return;
        const uid = 'legion_' + legion.id;
        if (s.profile.uid === uid) return;
        const name = cleanName(legion.name) || s.profile.name;
        const guestProfile = s.profile, now = Date.now();
        guestProfile.lastSeen = now;
        await adoptGuestProgress(uid, guestProfile.uid, name, legion.carriedFrom);
        await loadProfile(uid);
        if (!this.sessions.has(client.sessionId)) return;
        kickOthers(uid, s);
        s.profile = getProfile(uid, name, randomName());
        this.fixProfile(s.profile);
        // (their own pets now: nothing of the guest's visit carries over but where they stand)
        if (s.profile.lastSeen) this.offline(s.profile, Date.now() - s.profile.lastSeen);
        s.profile.lastSeen = Date.now();
        Object.assign(s, { riding: false, wagon: false, care: null, race: null, well: {}, jsAt: 0 });
        if (s.visit) { s.visit.stall = -1; s.visit.sp = ''; }
        if (!isOnline(guestProfile.uid)) releaseProfile(guestProfile.uid, isOnline);
        s.player.name = s.profile.name;
        s.player.bx = legion.id;
        this.changed(s);
        client.send('authed', { name: s.profile.name });
        this.toast(s, 'Signed in as ' + s.profile.name, GREEN);
        this.reportBests(s.profile);
        this.broadcastBoards();
    }
    onAvatar(client, m) {
        const s = this.sessions.get(client.sessionId), now = Date.now();
        if (!s || !m || now - (s.avAt || 0) < 500) return;
        s.avAt = now;
        s.player.av = cleanAvatar(m.av);
    }
    onEmote(client, m) {
        const s = this.sessions.get(client.sessionId);
        const now = Date.now();
        if (!s || !m || typeof m.id !== 'string' || m.id.length > 40 || now - (s.emoteAt || 0) < 700) return;
        s.emoteAt = now;
        this.dprog(s, 'emotes', 1);
        this.dirty(s);
        this.broadcast('emote', { s: client.sessionId, id: m.id }, { except: client });
    }
    onChat(client, m) {
        const s = this.sessions.get(client.sessionId);
        if (!s || !m || typeof m.text !== 'string') return;
        const now = Date.now();
        if (now - s.lastChat < 800) return;
        s.lastChat = now;
        const text = m.text.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (text) this.broadcast('chat', { s: client.sessionId, name: s.profile.name, text });
    }
    // the fetch ball thrown (from where you stand): shown to everyone else
    onThrow(client, m) {
        const s = this.sessions.get(client.sessionId), now = Date.now();
        if (!s || now - (s.ballAt || 0) < 350 || ![m.x, m.y, m.z, m.dx, m.dy, m.dz].every(finite) || s.profile.tool !== 'ball') return;
        if (!near(s.last.x, s.last.z, m.x, m.z, 4)) return;
        s.ballAt = now;
        this.broadcast('ball', { s: client.sessionId, x: m.x, y: clamp(m.y, -10, 170), z: m.z, dx: clamp(m.dx, -90, 90), dy: clamp(m.dy, -90, 90), dz: clamp(m.dz, -90, 90) }, { except: client });
    }
}

export function rewardText(r) {
    const parts = [];
    if (r.coins) parts.push('+' + fmt(r.coins) + ' Coins');
    if (r.gems) parts.push('+' + r.gems + ' Gems');
    if (r.x2) parts.push('x2 Coins for ' + r.x2 + ' min');
    return parts.join(', ');
}
// the same player somewhere else (another tab, another server): they leave there
function kickOthers(uid, keep) {
    for (const room of liveRooms) for (const o of room.sessions.values()) if (o.profile.uid === uid && o !== keep) { try { if (o.recon) o.recon.reject(false); else o.client.leave(4000); } catch (e) { /* gone */ } }
}
function isOnline(uid) {
    for (const room of liveRooms) for (const s of room.sessions.values()) if (s.profile.uid === uid) return true;
    return false;
}
