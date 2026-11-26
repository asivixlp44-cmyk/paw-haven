import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Player progress, keyed by uid ('legion_<id>' for Bloxity users, 'guest_...' / browser ids otherwise).
// On Bloxity hosting Legion provides MONGODB_URI: profiles live in MongoDB, shared by every pod,
// and this process only caches the players it is hosting right now.
// Without MONGODB_URI (local dev) everything is kept in a JSON file.
const MONGODB_URI = process.env.MONGODB_URI || '';
export const USE_DB = !!MONGODB_URI;

const DATA_DIR = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FILE = path.join(DATA_DIR, 'profiles.json');

const profiles = new Map();
let dirty = false;
let db = null;          // { profiles, sessions } collections once connected
let dbReady = null;     // promise of the connection

if (USE_DB) {
    dbReady = connectDb();
} else {
    try {
        const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
        for (const [uid, p] of Object.entries(raw)) profiles.set(uid, p);
        console.log(`Loaded ${profiles.size} profiles`);
    } catch (e) {
        if (e.code !== 'ENOENT') console.warn('Could not read profiles:', e.message);
    }
}

async function connectDb() {
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(MONGODB_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 10000 });
    await client.connect();
    const d = client.db(process.env.MONGODB_DB || undefined);
    db = { profiles: d.collection('profiles'), sessions: d.collection('sessions') };
    await Promise.all([
        db.profiles.createIndex({ raised: -1 }),
        db.profiles.createIndex({ coinsAll: -1 }),
        db.profiles.createIndex({ albumN: -1 }),
        db.profiles.createIndex({ best: 1 }),
        db.profiles.createIndex({ playtime: -1 }),
        db.sessions.createIndex({ at: -1 }),
    ]).catch((e) => console.warn('[DB] index:', e.message));
    console.log('[DB] connected to MongoDB');
    return db;
}
// Resolves once the store can be used (instantly in file mode)
export async function storeReady() {
    if (!USE_DB) return;
    try { await dbReady; } catch (e) {
        console.warn('[DB] connect failed, retrying:', e.message);
        dbReady = connectDb();
        await dbReady;
    }
}

export function defaultProfile(uid, name) {
    return {
        uid, name,
        coins: 0, coinsAll: 0, gems: 0, xp: 0,
        // the guide: the task you're on (ti) and how far into it (tp, tk)
        ti: 0, tp: 0, tk: {},
        // your pets (shared/config.js "a pet"), the one at your side (its id; 0: they're all at home), the last id given, the rooms
        // bought (a SLOTS index), the Album (species: how many of them you've had; albumN: how many different ones)
        pets: [], pet: 0, petSeq: 0, slots: 0, album: {}, albumN: 0,
        adopts: 0, raised: 0, cares: 0, fetches: 0, zoomies: 0, trips: 0,
        // the Clover Run: runs finished, your best time (ms; 0: none yet), gold medals
        races: 0, best: 0, gold: 0,
        // what you own (accessories, saddles, trails), the saddle and trail in use, what's in your hands
        owned: { acc: {}, saddle: { blanket: 1 }, trails: {} }, saddle: 'blanket', trail: 0, tools: { ball: 1 }, tool: 'ball',
        // the hidden things: per hunt, a key per thing found; which hunts are complete
        hunts: {}, huntDone: {}, finds: 0, drops: 0,
        // jobs: shifts worked per job, all told, the shift you're on
        jobs: {}, shifts: 0, shift: null,
        walk: 0, emotes: 0, friends: 0, buys: 0,
        qi: 0, dq: { day: '', list: [] }, daily: {}, codes: {}, seen: {}, tut: 0, x2Until: 0, treatAt: 0,
        // the Rescue Center: the kennels you've adopted from in this slot
        barn: { slot: 0, got: {} },
        playtime: 0, lastSeen: 0,
        firstPlay: Date.now(),
    };
}

const fromDoc = (doc) => { const { _id, ...p } = doc; return { ...p, uid: _id }; };

// Pulls a player's saved profile into the cache. Call before getProfile in DB mode.
export async function loadProfile(uid) {
    if (!USE_DB || !uid || profiles.has(uid)) return;
    await storeReady();
    const doc = await db.profiles.findOne({ _id: uid });
    if (doc && !profiles.has(uid)) profiles.set(uid, fromDoc(doc));
}

// A blank name keeps the saved one; new players without a name get a random one
export function getProfile(uid, name, fallbackName) {
    let p = profiles.get(uid);
    if (!p) {
        p = defaultProfile(uid, name || fallbackName);
        profiles.set(uid, p);
    } else {
        // Reconcile profiles saved by older versions: fill in missing fields on the same object, so every
        // session of this player (and its leave) works on one profile, never on an orphaned copy
        const d = defaultProfile(uid, name);
        for (const k of Object.keys(d)) if (!(k in p)) p[k] = d[k];
    }
    if (name) p.name = name;
    dirty = true;
    return p;
}

// First Bloxity login on a browser that already played as a guest keeps that progress: this browser's own guest save, else the first
// of the Boxity guests the verify call says this browser played as (carriedFrom). Only into an account with no progress here yet,
// and a guest save is handed over once only (adoptedBy), never into a second account
export async function adoptGuestProgress(legionUid, guestUid, name, carriedFrom) {
    const tries = [];
    if (guestUid && !guestUid.startsWith('legion_')) tries.push(guestUid);
    if (Array.isArray(carriedFrom)) for (const id of carriedFrom.slice(0, 5)) { const g = String(id || '').replace(/[^\w-]/g, '').slice(0, 64); if (g) tries.push('legion_' + g, 'guest_' + g); }
    if (!tries.length) return;
    await loadProfile(legionUid);
    if (profiles.has(legionUid)) return;
    for (const uid of tries) {
        if (uid === legionUid) continue;
        await loadProfile(uid);
        if (profiles.has(legionUid)) return;
        const g = profiles.get(uid);
        if (!g || g.adoptedBy) continue;
        g.adoptedBy = legionUid;
        profiles.set(legionUid, { ...JSON.parse(JSON.stringify(g)), uid: legionUid, name: name || g.name, adoptedBy: undefined });
        dirty = true;
        return;
    }
}

// Whether this uid is known here (in DB mode: call loadProfile first)
export function hasProfile(uid) { return profiles.has(uid); }
export function markDirty() { dirty = true; }
// Profiles cached in this process (in DB mode: the players online on this pod)
export function allProfiles() { return profiles.values(); }

async function writeDocs(list) {
    if (!list.length) return;
    await storeReady();
    await db.profiles.bulkWrite(list.map((p) => {
        const { uid, ...rest } = p;
        return { replaceOne: { filter: { _id: uid }, replacement: { ...rest, updatedAt: Date.now() }, upsert: true } };
    }), { ordered: false });
}

let saving = null, soonTimer = null;
// Soon (debounced): a purchase or a Win shouldn't wait for the 10 s save
export function saveSoon() {
    dirty = true;
    if (soonTimer) return;
    soonTimer = setTimeout(() => { soonTimer = null; saveProfiles(); }, 1500);
    if (soonTimer.unref) soonTimer.unref();
}
export function saveProfiles() {
    if (!dirty) return saving || Promise.resolve();
    dirty = false;
    if (USE_DB) {
        const list = [...profiles.values()].map((p) => JSON.parse(JSON.stringify(p)));
        saving = writeDocs(list).catch((e) => { dirty = true; console.warn('[DB] save failed:', e.message); })
            .finally(() => { saving = null; });
        return saving;
    }
    try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(profiles)));
        fs.renameSync(tmp, FILE);
    } catch (e) {
        dirty = true;
        console.warn('Could not save profiles:', e.message);
    }
    return Promise.resolve();
}

// A player left this pod: save them and drop them from the cache, so a later visit
// (maybe after playing on another pod) reads fresh data from the database.
// stillOnline is checked again after the write: the player may have rejoined while it ran,
// and dropping their live profile from the cache then would lose everything they earn next.
export async function releaseProfile(uid, stillOnline) {
    if (!USE_DB) return;
    const p = profiles.get(uid);
    if (!p) return;
    try {
        await writeDocs([JSON.parse(JSON.stringify(p))]);
        if (!(stillOnline && stillOnline(uid)) && profiles.get(uid) === p) profiles.delete(uid);
    } catch (e) {
        console.warn('[DB] release failed:', e.message);
    }
}

// Best players across every pod, refreshed in the background. The town's four boards: pets raised, coins earned, different animals
// in the Album (albumN: kept beside the Album so the database can sort by it) and the fastest Clover Run (best, in ms: the lowest
// wins, and only those who've finished a run are on it)
const BOARDS = {
    raised: { sort: { raised: -1 }, v: (p) => p.raised || 0 },
    coinsAll: { sort: { coinsAll: -1 }, v: (p) => p.coinsAll || 0 },
    album: { sort: { albumN: -1 }, v: (p) => p.albumN || Object.keys(p.album || {}).length },
    best: { sort: { best: 1 }, where: { best: { $gt: 0 } }, v: (p) => (p.best > 0 ? -p.best : -Infinity) },
};
const board = { raised: [], coinsAll: [], album: [], best: [] };
async function refreshBoards() {
    if (!USE_DB || !db) return;
    try {
        for (const [key, B] of Object.entries(BOARDS)) {
            const docs = await db.profiles.find({ adoptedBy: { $exists: false }, ...(B.where || {}) }, { projection: { name: 1, raised: 1, coinsAll: 1, albumN: 1, best: 1 } }).sort(B.sort).limit(10).toArray();
            board[key] = docs.map(fromDoc);
        }
    } catch (e) { console.warn('[DB] boards:', e.message); }
}
// Top 10 by key ('raised' | 'coinsAll' | 'album' | 'best'): database leaders merged with the (fresher) players online here
export function topProfiles(key) {
    const B = BOARDS[key], byUid = new Map();
    if (!B) return [];
    for (const p of board[key] || []) byUid.set(p.uid, p);
    for (const p of profiles.values()) if (!p.adoptedBy) byUid.set(p.uid, p);
    return [...byUid.values()].filter((p) => B.v(p) > -Infinity).sort((a, b) => B.v(b) - B.v(a)).slice(0, 10);
}

// Rooms also save on dispose: Colyseus disposes rooms (and awaits onDispose) on SIGTERM,
// which is how a pod is stopped on every deploy
setInterval(saveProfiles, USE_DB ? 10000 : 30000).unref();
if (USE_DB) {
    storeReady().then(refreshBoards).catch(() => {});
    setInterval(refreshBoards, 30000).unref();
}

// ----- Play stats: one record per finished session (no names or ids), read by /api/stats -----
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.jsonl');
export async function recordSession(doc) {
    if (USE_DB) { await storeReady(); await db.sessions.insertOne(doc); return; }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(SESSIONS_FILE, JSON.stringify(doc) + '\n');
}
export async function loadSessions(sinceMs, limit) {
    if (USE_DB) {
        await storeReady();
        return db.sessions.find({ at: { $gte: new Date(sinceMs) } }, { projection: { _id: 0 } }).sort({ at: -1 }).limit(limit).toArray();
    }
    try {
        return fs.readFileSync(SESSIONS_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
            .filter((d) => new Date(d.at).getTime() >= sinceMs).slice(-limit).reverse();
    } catch (e) { return []; }
}
