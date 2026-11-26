// Local mirror of this player's progress. The server owns the real values: everyone's position (and the pet at their side) arrives
// through the room state, your own progress in "profile" messages (shared/config.js, "the wire").
export const S = {
    name: '', coins: 0, coinsAll: 0, gems: 0, xp: 0, lvl: 1, ti: 0, tp: 0, tk: {},
    pets: [], pet: 0, slots: 0, album: {}, adopts: 0, raised: 0, cares: 0, fetches: 0, zoomies: 0, races: 0, best: 0, gold: 0,
    owned: { acc: {}, saddle: {}, trails: {} }, saddle: 'blanket', trail: 0, tools: {}, tool: '', hunts: {}, huntDone: {}, finds: 0, drops: 0,
    shifts: 0, jobs: {}, shift: null, walk: 0, buys: 0, qi: 0, qv: 0, dq: { day: '', list: [] }, daily: {}, codes: {}, x2Until: 0, x2: false, treatAt: 0,
    gifts: {}, sessionSecs: 0, playtime: 0, tut: 0, seen: {}, firstPlay: Date.now(),
    barn: { slot: 0, got: {} }, race: null, riding: false, wagon: false,
    // this device only
    joinedAt: Date.now(), profileAt: Date.now(),
};

// Game actions that world objects and panels trigger; filled in by main.js / ui.js
export const actions = {};

export const net = {
    room: null,
    offset: 0,
    rtt: 0,
    send(type, msg) { if (this.room) this.room.send(type, msg || {}); },
    // Server clock in ms (corrected for the round trip, smooth.js), so timers line up for everyone
    fixedNow: null,
    now() { return this.fixedNow ?? Date.now() + this.offset; },
};

// QA: where a slow frame's time went (sections marked as the frame runs)
export const prof = { t: 0, parts: [], on: true, mark(name) { const n = performance.now(); this.parts.push(name, n - this.t); this.t = n; }, start() { this.parts.length = 0; this.t = performance.now(); } };
