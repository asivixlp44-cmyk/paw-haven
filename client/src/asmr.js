// The sounds of Paw Haven, synthesised sample by sample (no files) into short buffers once while the game loads.
// Two shelves:
// - the bank (MAKE): what's heard again and again, several variations of each, played with a gain, a pitch and a pan (playAsmr in
//   audio.js): footsteps on the path, grass, sand and the boardwalk, a pet's paws, hooves, wings, a hop, a landing, the air, a thrown
//   ball and its bounce, a bath's splash, a munch, and a pet's happy voice (a squeak for any animal, a small one, a middling one, a
//   big one, a bird);
// - the effects (FX): one-shots at their own level (sfx in audio.js): the menus, coins and gems, tasks, quests and levels, an
//   adoption's jingle, caring (a heart, bubbles, a lullaby chime, the vet's "all better"), growing up (three sizes of fanfare),
//   getting on and off a pet, the Clover Run (the count, GO, a ring, the finish and its medals), treat baskets, hidden things,
//   Zoomies, the Rescue Barn's bell.
// The chimes keep to G, A, B, D and E (the notes the town's song in C and the ride's in D share), so a sound never sours the music.
// Playing one is a buffer source and a gain (and a pan); nothing is built note by note.
const SR = 44100;
const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
let seed = 12345;
const noiseV = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };

// ----- little DSP kit (in place on Float32Arrays) -----
const buf = (secs) => new Float32Array(Math.max(1, Math.round(secs * SR)));
function biquad(x, type, f, q) {
    const w = 2 * Math.PI * Math.min(f, SR * 0.45) / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * (q || 0.707));
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; } else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
    a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
    return x;
}
// a band-pass whose centre moves (f(t) in Hz; its tuning moved every 4 samples): a whoosh
function sweepBP(x, fOf, q) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, cs = 0, al = 0, a0 = 1;
    for (let i = 0; i < x.length; i++) {
        if ((i & 3) === 0) { const w = 2 * Math.PI * Math.min(fOf(i / SR), SR * 0.45) / SR; cs = Math.cos(w); al = Math.sin(w) / (2 * q); a0 = 1 + al; }
        const v = x[i], y = (al * v - al * x2 + 2 * cs * y1 - (1 - al) * y2) / a0;
        x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
    }
    return x;
}
// filtered noise brought to a known level (rms 0.33, peaks about 1), whatever the filter left of it
function rmsTo(x, r) {
    let e = 0;
    for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    const k = e > 0 ? r / Math.sqrt(e / x.length) : 0;
    for (let i = 0; i < x.length; i++) x[i] *= k;
    return x;
}
function mix(x, at, g, amp) { const i0 = Math.round(at * SR); for (let i = 0; i < g.length && i0 + i < x.length; i++) x[i0 + i] += g[i] * amp; }
// (the envelopes and pitch curves below are smooth: worked out every 8 samples, in a straight line between)
const CR = 8;
// noise (through the filters [type, Hz, q], then about 1 at its peaks) from `at` s for len s, amplitude amp, shaped by env(t, len)
function addNoise(x, at, len, amp, env, filt) {
    const n = buf(len);
    for (let i = 0; i < n.length; i++) n[i] = noiseV();
    if (filt) { for (const f of filt) biquad(n, f[0], f[1], f[2]); rmsTo(n, 0.33); }
    const i0 = Math.round(at * SR), m = Math.min(n.length, x.length - i0);
    for (let i = 0, ea = env(0, len); i < m; i += CR) {
        const eb = env((i + CR) / SR, len);
        for (let j = 0; j < CR && i + j < m; j++) x[i0 + i + j] += n[i + j] * amp * (ea + (eb - ea) * j / CR);
        ea = eb;
    }
}
// a sine whose frequency follows f(t), amplitude env(t, len)
function addTone(x, at, len, f, amp, env) {
    const i0 = Math.round(at * SR), m = Math.min(Math.ceil(len * SR), x.length - i0), k = 2 * Math.PI / SR;
    let ph = 0;
    for (let i = 0, fa = f(0), ea = env(0, len); i < m; i += CR) {
        const t = (i + CR) / SR, fb = f(t), eb = env(t, len);
        for (let j = 0; j < CR && i + j < m; j++) { const u = j / CR; ph += k * (fa + (fb - fa) * u); if (ph > 6.283185307179586) ph -= 6.283185307179586; x[i0 + i + j] += Math.sin(ph) * amp * (ea + (eb - ea) * u); }
        fa = fb; ea = eb;
    }
}
// an attack of a s, then dying away at k a second
const dec = (k, a) => (t) => (a && t < a ? t / a : 1) * Math.exp(-(t - (a && t > a ? a : 0)) * k);
// swelling in and out over its length (a half sine)
const arch = (t, l) => Math.sin(Math.PI * Math.max(0, Math.min(1, t / l)));
// held: a quick attack, a short release at the end
const held = (a, r) => (t, l) => Math.max(0, Math.min(1, t / a, (l - t) / r));
// a fade at the end (no click): a short one, or `fade` s for a sound still going
function scale(x, k, fade) {
    const f = Math.min(x.length, Math.max(220, Math.round((fade || 0) * SR)));
    for (let i = 0; i < x.length; i++) x[i] *= k * (i > x.length - f ? (x.length - i) / f : 1);
    return x;
}
const peakOf = (x) => { let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; };
// to a peak
function norm(x, peak, fade) { const m = peakOf(x); return scale(x, m > 0 ? peak / m : 0, fade); }
// to a loudness (its loudest 30 ms: rms), its peaks no higher than `peak`: every step as loud as the next
function level(x, rms, peak, fade) {
    const W = Math.round(0.03 * SR), H = Math.round(0.005 * SR);
    let best = 0;
    for (let s = 0; s < x.length; s += H) { let e = 0; for (let i = s, m = Math.min(x.length, s + W); i < m; i++) e += x[i] * x[i]; if (e > best) best = e; }
    const l = Math.sqrt(best / W), m = peakOf(x);
    return scale(x, m > 0 && l > 0 ? Math.min(rms / l, peak / m) : 0, fade);
}
// a steady sine from `at` dying away: f Hz, amplitude amp, d per second, an attack of att s (a running recurrence, no sin() or
// exp() a sample: the bells, bars and coins below are dozens of these)
function addPartial(x, at, f, amp, d, att) {
    if (f >= SR * 0.45) return;
    const w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w), e = Math.exp(-d / SR), A = Math.max(1, (att || 0) * SR), i0 = Math.round(at * SR);
    let s1 = 0, s2 = -Math.sin(w), env = amp;
    for (let i = 0; i0 + i < x.length && env > 1e-5; i++) { x[i0 + i] += s1 * env * (i < A ? i / A : 1); const s0 = c * s1 - s2; s2 = s1; s1 = s0; env *= e; }
}
// a chime (a glockenspiel's bar): note n, dur s to die away, brighter with more of its overtones
function chime(x, at, n, dur, amp, bright) {
    const f = midi(n), d = 9.2 / dur;
    addPartial(x, at, f, amp, d, 0.002);
    addPartial(x, at, f * 2.756, amp * (bright ? 0.42 : 0.24), d / 0.3, 0.001);
    addPartial(x, at, f * 5.404, amp * (bright ? 0.2 : 0.08), d / 0.12, 0.001);
}
// a marimba's bar under a soft mallet: its note, the bar's tuned overtone, the mallet's knock
function mar(x, at, n, dur, amp) {
    const f = midi(n), d = 4.6 / dur;
    addPartial(x, at, f, amp, d, 0.001); addPartial(x, at, f * 3.93, amp * 0.3, d * 3.4, 0.0006); addPartial(x, at, f * 9.17, amp * 0.07, d * 8, 0.0004);
    addNoise(x, at, 0.004, amp * 0.18, dec(900), [['bp', 2200, 0.8]]);
}
// a kalimba's tine (a music box's comb): a round little note, a glint on its front
function kal(x, at, n, dur, amp) {
    const f = midi(n), d = 4.2 / dur;
    addPartial(x, at, f, amp, d, 0.0012); addPartial(x, at, f * 2, amp * 0.1, d * 1.6, 0.001); addPartial(x, at, f * 6.27, amp * 0.1, d * 7, 0.0005);
}
// a soft wooden tok (a block, a button)
function tok(x, at, f, amp) {
    addPartial(x, at, f, amp * 0.7, 70, 0.0004); addPartial(x, at, f * 2.31, amp * 0.25, 110, 0.0003);
    addNoise(x, at, 0.003, amp * 0.35, dec(1100), [['bp', f * 1.8, 1]]);
}
// a soft pop (a bubble, a balloon a little way off): a tiny sine chirping up, a puff
function pop(x, at, f, amp) {
    addTone(x, at, 0.035, (t) => f * (1 + 1.4 * Math.min(1, t / 0.035)), amp, (t, l) => Math.pow(arch(t, l), 0.7));
    addNoise(x, at, 0.006, amp * 0.3, dec(700), [['bp', f * 2.5, 0.8]]);
}
// a bubble: a little sine chirping up by `rise` (a fraction) over its length
function bubble(x, at, f, len, amp, rise) { addTone(x, at, len, (t) => f * (1 + (rise || 1.6) * t / len), amp, arch); }
// a thump: a sine falling from f*(1+drop) into f (k how fast), len s, dying away at d a second
const addThump = (x, at, f, drop, k, len, amp, d) => addTone(x, at, len, (t) => f * (1 + drop * Math.exp(-t * k)), amp, dec(d, 0.0012));
// a whoosh: noise through a band-pass sweeping f0 to f1 Hz over len s (q its sharpness), swelling in and out; flut: a flutter in it
function swish(x, at, len, f0, f1, q, amp, flut) {
    const n = buf(len);
    for (let i = 0; i < n.length; i++) n[i] = noiseV();
    sweepBP(n, (t) => f0 * Math.pow(f1 / f0, Math.min(1, t / len)), q);
    rmsTo(n, 0.33);
    const i0 = Math.round(at * SR);
    for (let i = 0; i < n.length && i0 + i < x.length; i++) { const p = i / n.length; x[i0 + i] += n[i] * amp * Math.pow(Math.sin(Math.PI * p), 1.3) * (flut ? 1 - flut * (0.5 + 0.5 * Math.sin(TAU * 17 * i / SR)) : 1); }
}
// grit: n tiny crackles scattered over span s (thinning out), between lo and hi Hz
function addGrit(x, at, span, n, amp, lo, hi) {
    const g = buf(span + 0.004);
    for (let k = 0; k < n; k++) {
        const t0 = Math.pow(Math.random(), 1.6) * span, i0 = Math.round(t0 * SR), m = Math.max(2, Math.round(rnd(0.0003, 0.0015) * SR)), a = rnd(0.2, 1) * (1 - 0.7 * t0 / span);
        for (let i = 0; i < m && i0 + i < g.length; i++) g[i0 + i] += noiseV() * a * (1 - i / m);
    }
    biquad(g, 'hp', lo, 0.7); biquad(g, 'lp', hi, 0.7);
    const m = peakOf(g);
    if (m > 0) mix(x, at, g, amp / m);
}
// a triangle-ish tone (its odd harmonics) gliding f0 to f1 over len s: a dull "nuh-uh"
function addTri(x, at, len, f0, f1, amp) {
    for (const [k, a] of [[1, 1], [3, 1 / 9], [5, 1 / 25]]) addTone(x, at, len, (t) => k * f0 * Math.pow(f1 / f0, Math.min(1, t / len)), amp * a, (t, l) => Math.min(1, t / 0.012) * Math.pow(Math.max(0, 1 - t / l), 1.2));
}
// a horn: two band-limited saws a few cents apart (polyBLEP) through a resonant low-pass (a state-variable filter, kept inline: this
// is the costliest loop here) that opens as it's blown (br: how bright; 2 to 3 a mellow flugelhorn), scooping up into its pitch, a
// vibrato coming in late; held len s (an attack of att s; bend: its pitch drooping by that fraction)
function addBrass(x, at, f, len, amp, br, bend, att) {
    const i0 = Math.round(at * SR), L = Math.min(Math.round((len + 0.15) * SR), x.length - i0), A = Math.max(1, (att || 0.018) * SR), iLen = Math.round(len * SR), kr = Math.exp(-40 / SR);
    let p1 = 0, p2 = 0.37, d1 = 0, d2 = 0, fa = 0, fb = 0, a1 = 0, a2 = 0, a3 = 0, rel = 1;
    for (let i = 0; i < L; i++) {
        if ((i & 15) === 0) {
            const t = i / SR, sc = (1 - 0.03 * Math.exp(-t * 38)) * (1 + (bend || 0) * Math.min(1, t / len)) * (1 + 0.006 * Math.sin(TAU * 5.5 * t) * Math.min(1, Math.max(0, (t - 0.15) / 0.2)));
            d1 = f * 1.003 * sc / SR; d2 = f * 0.997 * sc / SR;
            const g = Math.tan(Math.PI * Math.min(250 + f * (1.1 + (br || 5) * (1 - Math.exp(-t * 30)) * (0.72 + 0.28 * Math.exp(-t * 5))), SR * 0.45) / SR);
            a1 = 1 / (1 + g * (g + 1)); a2 = g * a1; a3 = g * a2;
        }
        let s = 2 * p1 + 2 * p2 - 2;
        if (p1 < d1) { const q = p1 / d1; s -= q + q - q * q - 1; } else if (p1 > 1 - d1) { const q = (p1 - 1) / d1; s -= q * q + q + q + 1; }
        if (p2 < d2) { const q = p2 / d2; s -= q + q - q * q - 1; } else if (p2 > 1 - d2) { const q = (p2 - 1) / d2; s -= q * q + q + q + 1; }
        p1 += d1; if (p1 >= 1) p1 -= 1; p2 += d2; if (p2 >= 1) p2 -= 1;
        const v3 = s - fb, v1 = a1 * fa + a2 * v3, v2 = fb + a2 * fa + a3 * v3; fa = 2 * v1 - fa; fb = 2 * v2 - fb;
        if (i >= iLen) rel *= kr;
        x[i0 + i] += v2 * amp * 0.5 * (i < A ? i / A : 1) * rel;
    }
}
// a nylon string plucked (Karplus-Strong): f Hz ringing T s, its peak amp (a harp's run, a ukulele's strum)
function addHarp(x, at, f, T, amp) {
    const i0 = Math.round(at * SR), L = Math.min(Math.round(T * SR), x.length - i0);
    if (L <= 0) return;
    const D = SR / f - 0.5, N = Math.floor(D), fr = D - N, rho = Math.pow(0.001, 1 / (f * T)), cut = 1 - Math.exp(-TAU * Math.min(f * 7, 6000) / SR);
    const ex = new Float32Array(N + 1), y = new Float32Array(L);
    let lp = 0, mean = 0;
    for (let i = 0; i <= N; i++) { lp += (noiseV() - lp) * cut; ex[i] = lp; mean += lp / (N + 1); }
    for (let i = 0; i < L; i++) { const j = i - N; y[i] = (i <= N ? ex[i] - mean : 0) + (j >= 2 ? rho * 0.5 * ((1 - fr) * y[j] + y[j - 1] + fr * y[j - 2]) : 0); }
    const m = peakOf(y), k = m > 0 ? amp / m : 0, F = Math.min(L, 400);
    for (let i = 0; i < L; i++) x[i0 + i] += y[i] * k * (i > L - F ? (L - i) / F : 1);
}
// a ukulele's strum: its strings (notes, low to high) one after another, gap s apart
function strum(x, at, notes, gap, T, amp) { notes.forEach((n, j) => addHarp(x, at + j * gap, midi(n), T, amp * (1 - j * 0.06))); }
// a coin: a soft tink and its ring (p its pitch)
function addCoin(x, at, a, p) {
    const f = rnd(2500, 3300) * (p || 1);
    addNoise(x, at, 0.002, a * 0.4, dec(1800), [['hp', 3500, 0.7]]);
    for (const [k, aa, d] of [[1, 0.5, 26], [1.58, 0.3, 34], [2.31, 0.16, 44]]) addPartial(x, at, f * k, a * aa, d * rnd(0.8, 1.3), 0.0003);
}
// glitter: a high hiss sparkling away, a few tiny pings in it
function addSparkle(x, at, len, a) {
    addNoise(x, at, len, a * 0.5, (t, l) => arch(t, l) * Math.exp(-t * 2.5), [['hp', 7500, 0.7]]);
    for (let k = 0; k < 9; k++) addPartial(x, at + Math.random() * len * 0.7, rnd(4800, 9500), a * rnd(0.12, 0.35), rnd(22, 45), 0.001);
}
// a soft hand drum under a fanfare: a round boom falling into its note, the skin
function addDrum(x, at, a) {
    addTone(x, at, 0.5, (t) => 72 * (1 + 0.9 * Math.exp(-t * 30)), a, dec(9, 0.001));
    addNoise(x, at, 0.06, 0.25 * a, dec(40, 0.001), [['lp', 900, 0.7]]);
}
// a whistle sliding f0 to f1 over len s ("whoop!", "wheee"): a sine with a little wobble, the breath round it
function addWhistle(x, at, len, f0, f1, amp) {
    addTone(x, at, len, (t) => f0 * Math.pow(f1 / f0, Math.pow(Math.min(1, t / len), 0.8)) * (1 + 0.008 * Math.sin(TAU * 6 * t)), amp, held(0.03, 0.05));
    swish(x, at, len, f0 * 1.5, f1 * 1.5, 3, amp * 0.12);
}
// a medal struck: a bright disc ringing (each mode a pair a hair apart, so it shimmers)
function addTing(x, at, f, amp) {
    addNoise(x, at, 0.002, amp * 0.4, dec(1800), [['hp', 3000, 0.7]]);
    for (const [k, a, d] of [[1, 1, 5], [2.32, 0.5, 8], [3.9, 0.25, 12], [5.7, 0.1, 18]]) { addPartial(x, at, f * k, amp * a * 0.5, d, 0.0004); addPartial(x, at, f * k * 1.004 + 1, amp * a * 0.3, d * 1.2, 0.0004); }
}
// a hand bell on a post (the Rescue Barn's): its hum, its note, the tierce and the rest of a cast bell's voice, the clapper's knock
function addBell(x, at, f, amp, dur) {
    const d = 6.9 / dur;
    for (const [k, a, m] of [[0.5, 0.25, 0.6], [1, 1, 1], [1.19, 0.45, 1.3], [1.5, 0.3, 1.7], [2, 0.5, 2], [2.51, 0.22, 3], [3.01, 0.15, 4], [4.1, 0.08, 6]]) {
        addPartial(x, at, f * k, amp * a * 0.6, d * m, 0.0008); addPartial(x, at, f * k * 1.003 + 0.7, amp * a * 0.3, d * m * 1.1, 0.0008);
    }
    addNoise(x, at, 0.01, amp * 0.4, dec(500), [['bp', f * 3, 0.9]]);
}
// a little animal's voice: a buzzy tone (its first H harmonics) whose pitch follows f(t, len), through a mouth's two resonances
// (F1, F2 Hz), a breath of air in it; quick in, falling away
function addVoice(x, at, len, fOf, amp, F1, F2, breath, H) {
    const n = buf(len);
    for (let i = 0, ph = 0, d = 0; i < n.length; i++) {
        if ((i & 7) === 0) d = TAU * fOf(i / SR, len) / SR;
        ph += d; if (ph > TAU) ph -= TAU;
        let s = 0;
        for (let k = 1; k <= H; k++) s += Math.sin(k * ph) / k;
        n[i] = s + (breath ? noiseV() * breath : 0);
    }
    const a = Float32Array.from(n), b = Float32Array.from(n);
    biquad(a, 'bp', F1, 2.2); biquad(b, 'bp', F2, 3);
    for (let i = 0; i < n.length; i++) n[i] = n[i] * 0.35 + a[i] + b[i] * 0.6;
    rmsTo(n, 0.33);
    const i0 = Math.round(at * SR);
    for (let i = 0; i < n.length && i0 + i < x.length; i++) { const t = i / SR; x[i0 + i] += n[i] * amp * Math.min(1, t / 0.008) * Math.pow(Math.max(0, 1 - t / len), 0.6); }
}
// the happy voices: f its pitch (Hz, between), up how far it leaps, len s, the mouth (F1, F2), br its breath, H how buzzy
const VOX = {
    any: { f: [620, 760], up: 0.5, len: 0.15, F1: 1100, F2: 2500, br: 0.05, H: 5 },
    small: { f: [1150, 1450], up: 0.35, len: 0.1, F1: 1900, F2: 3300, br: 0.02, H: 3 },
    mid: { f: [470, 570], up: 0.55, len: 0.17, F1: 950, F2: 2100, br: 0.08, H: 7 },
    big: { f: [205, 255], up: 0.4, len: 0.23, F1: 560, F2: 1300, br: 0.16, H: 9 },
};
// a yip: the voice leaping up and dropping back, quick ("yIp!"); p its pitch
function addYip(x, at, v, amp, p) {
    const f0 = rnd(v.f[0], v.f[1]) * (p || 1);
    addVoice(x, at, v.len, (t, l) => { const u = Math.min(1, t / l); return f0 * (1 + v.up * Math.sin(Math.PI * Math.pow(u, 0.6))) * (1 - 0.12 * u); }, amp, v.F1, v.F2, v.br, v.H);
}
// one yip, or two (every other variation)
const yips = (v, i, lv) => { const two = i % 2 === 1, x = buf(v.len + 0.03 + (two ? v.len + 0.05 : 0)); addYip(x, 0, v, 1); if (two) addYip(x, v.len + 0.05, v, 0.8, 1.09); return level(x, lv, 0.42, 0.02); };

// ----- the bank: what's heard again and again -----
const MAKE = {
    // a step on a path: a sandal's heel patting down, the sole, the toe after it
    step() {
        const x = buf(0.14), p = rnd(0.9, 1.12);
        addThump(x, 0, 130 * p, 0.5, 90, 0.06, 0.6, 60);
        addNoise(x, 0, 0.028, 0.4, dec(150, 0.0015), [['bp', 1300 * p, 0.7]]);
        const tt = rnd(0.03, 0.048);
        addNoise(x, tt, 0.02, 0.16, dec(170, 0.002), [['bp', 2100 * p, 0.9]]);
        addThump(x, tt, 180 * p, 0.3, 90, 0.04, 0.14, 80);
        biquad(x, 'hp', 55, 0.7);
        return level(x, 0.085, 0.5, 0.02);
    },
    // a step on grass: the blades swishing under a foot, a soft thud
    grass() {
        const x = buf(0.17), p = rnd(0.88, 1.14);
        addNoise(x, 0, 0.11, 0.5, (t) => Math.min(1, t / 0.012) * Math.exp(-t * 34), [['hp', 1800 * p, 0.7], ['lp', 6500, 0.7]]);
        addGrit(x, 0.004, 0.07, 9, 0.22, 2200, 7500);
        addThump(x, 0, 105 * p, 0.4, 70, 0.06, 0.4, 55);
        biquad(x, 'hp', 60, 0.7);
        return level(x, 0.075, 0.45, 0.03);
    },
    // a step on the beach: sand scrunching, giving way
    sand() {
        const x = buf(0.2), p = rnd(0.9, 1.1);
        addNoise(x, 0, 0.16, 0.6, (t, l) => Math.pow(arch(t, l), 0.7) * Math.exp(-t * 14), [['bp', 2400 * p, 0.6]]);
        addNoise(x, 0, 0.05, 0.25, dec(70, 0.004), [['lp', 500, 0.7]]);
        return level(x, 0.07, 0.45, 0.04);
    },
    // a step on the boardwalk (the pier): a plank knocking hollow
    wood() {
        const x = buf(0.2), p = rnd(0.88, 1.12);
        for (const [f, a, d] of [[168, 0.5, 38], [305, 0.34, 50], [540, 0.18, 70], [890, 0.08, 95]]) addPartial(x, 0, f * p * rnd(0.97, 1.03), a, d, 0.0006);
        addNoise(x, 0, 0.008, 0.5, dec(450, 0.0005), [['bp', 1500 * p, 0.9]]);
        addThump(x, 0, 95 * p, 0.5, 60, 0.08, 0.5, 40);
        biquad(x, 'hp', 50, 0.7);
        return level(x, 0.09, 0.5, 0.03);
    },
    // a paw: a soft pad on the ground, the tick of a claw (a pet trotting is a patter of these)
    paw() {
        const x = buf(0.09), p = rnd(0.88, 1.15);
        addThump(x, 0, 240 * p, 0.45, 110, 0.035, 0.6, 95);
        addNoise(x, 0, 0.012, 0.28, dec(330, 0.001), [['bp', 1100 * p, 0.8]]);
        addNoise(x, rnd(0.002, 0.006), 0.002, 0.14, dec(1500), [['bp', 3200 * p, 1.4]]);
        return level(x, 0.07, 0.45, 0.02);
    },
    // a hoof: a hollow clop (a pony, a goat, a fawn, an alpaca under you)
    hoof() {
        const x = buf(0.13), p = rnd(0.9, 1.12);
        addPartial(x, 0, 760 * p, 0.55, 85, 0.0004); addPartial(x, 0, 1130 * p, 0.3, 110, 0.0004); addPartial(x, 0, 420 * p, 0.3, 70, 0.0005);
        addNoise(x, 0, 0.004, 0.5, dec(900), [['bp', 1700 * p, 1]]);
        addThump(x, 0, 120 * p, 0.5, 80, 0.05, 0.35, 60);
        return level(x, 0.085, 0.5, 0.02);
    },
    // a wing beat (an owl, a dragon in the air): the air pushed down, the feathers' flutter
    flap() {
        const x = buf(0.26), p = rnd(0.9, 1.1);
        swish(x, 0, 0.22, 240 * p, 950 * p, 1.1, 1, 0.5);
        addNoise(x, 0, 0.2, 0.3, arch, [['lp', 260, 0.8]]);
        return norm(x, 0.42, 0.04);
    },
    // landing from a hop: a soft thud, the grass
    land() {
        const x = buf(0.3), p = rnd(0.88, 1.05);
        addThump(x, 0, 78 * p, 0.7, 40, 0.24, 1, 18);
        addNoise(x, 0, 0.05, 0.4, dec(80, 0.002), [['lp', 900, 0.7]]);
        addNoise(x, 0.01, 0.12, 0.2, (t) => Math.min(1, t / 0.01) * Math.exp(-t * 30), [['hp', 2000, 0.7], ['lp', 6000, 0.7]]);
        biquad(x, 'hp', 35, 0.7);
        return norm(x, 0.5, 0.04);
    },
    // a hop: a light "whup" going up
    jump() {
        const x = buf(0.2), p = rnd(0.94, 1.08);
        addTone(x, 0, 0.13, (t) => 250 * p * (1 + 1.1 * Math.min(1, t / 0.11)), 0.5, (t, l) => Math.min(1, t / 0.008) * Math.pow(Math.max(0, 1 - t / l), 1.4));
        swish(x, 0, 0.16, 500, 2400, 1.4, 0.35);
        return norm(x, 0.42, 0.03);
    },
    // the air going past (a quick move, a gust)
    whoosh() {
        const x = buf(0.38), p = rnd(0.9, 1.1);
        swish(x, 0, 0.36, 420 * p, 3000 * p, 1.5, 1, 0.2);
        addNoise(x, 0, 0.3, 0.25, arch, [['lp', 320, 0.8]]);
        return norm(x, 0.45, 0.04);
    },
    // a ball thrown: a short clean whoosh, rising
    throw() {
        const x = buf(0.3), p = rnd(0.92, 1.1);
        swish(x, 0, 0.24, 500 * p, 3200 * p, 1.8, 1, 0);
        addTone(x, 0, 0.2, (t) => 420 * p * (1 + 1.2 * t / 0.2), 0.12, arch);
        return norm(x, 0.42, 0.04);
    },
    // a rubber ball's bounce: the thup on the ground, the ball ringing "boing" for a moment
    bounce() {
        const x = buf(0.24), p = rnd(0.92, 1.1);
        addThump(x, 0, 150 * p, 1.1, 55, 0.12, 0.9, 30);
        addTone(x, 0.004, 0.16, (t) => 330 * p * (1 - 0.25 * Math.min(1, t / 0.12)) * (1 + 0.04 * Math.sin(TAU * 55 * t) * Math.exp(-t * 30)), 0.35, dec(26, 0.003));
        addNoise(x, 0, 0.006, 0.35, dec(700), [['bp', 1500 * p, 0.9]]);
        return norm(x, 0.5, 0.03);
    },
    // into the bath (or the pond): a plop, the water thrown up and falling back, bubbles coming up, the last drops
    splash() {
        const x = buf(0.95), p = rnd(0.9, 1.1);
        addThump(x, 0, 95 * p, 0.9, 30, 0.25, 0.7, 16);
        addNoise(x, 0.004, 0.5, 0.6, (t) => Math.min(1, t / 0.012) * Math.exp(-t * 9), [['hp', 700, 0.7], ['lp', 5200, 0.7]]);
        addNoise(x, 0.004, 0.3, 0.35, (t) => Math.min(1, t / 0.01) * Math.exp(-t * 12), [['lp', 600, 0.8]]);
        for (let k = 0; k < 7; k++) bubble(x, 0.06 + k * rnd(0.05, 0.08), rnd(380, 900) * p, rnd(0.03, 0.06), rnd(0.12, 0.24), 1.2);
        for (let k = 0; k < 8; k++) addPartial(x, rnd(0.15, 0.7), rnd(1800, 3600), rnd(0.03, 0.08), rnd(45, 90), 0.001);
        biquad(x, 'hp', 45, 0.7);
        return norm(x, 0.5, 0.12);
    },
    // feeding: three little bites ("om, nom, nom"): the crunch, the jaw, a contented hum in each
    munch() {
        const x = buf(0.66), p = rnd(0.9, 1.12);
        for (let k = 0, at = 0; k < 3; k++, at += rnd(0.16, 0.2)) {
            addGrit(x, at, 0.055, 16, 0.5, 800, 4500);
            addThump(x, at, 150 * p, 0.6, 60, 0.07, 0.35, 50);
            addVoice(x, at + 0.02, 0.1, (t, l) => 290 * p * (1 - 0.3 * Math.min(1, t / l)), 0.22, 480, 1000, 0.05, 4);
        }
        biquad(x, 'hp', 70, 0.7);
        return level(x, 0.095, 0.5, 0.03);
    },
    // a pet's happy voice: for any animal (a squeak with a yip in it), a small one ("eep!"), a middling one ("yap!"), a big one (a
    // soft "wuff"), a bird (two or three quick tweets)
    yip(i) { return yips(VOX.any, i, 0.1); },
    yipSmall(i) { return yips(VOX.small, i, 0.085); },
    yipMid(i) { return yips(VOX.mid, i, 0.1); },
    yipBig(i) { const x = yips(VOX.big, i, 0.11); biquad(x, 'hp', 90, 0.7); return x; },
    chirp(i) {
        const x = buf(0.38), p = rnd(0.9, 1.12), n = 2 + (i % 2);
        for (let k = 0, at = 0; k < n; k++, at += rnd(0.085, 0.11)) {
            const f0 = rnd(2300, 2700) * p, L = rnd(0.045, 0.065), f = (t) => f0 * (1 + 0.55 * Math.sin(Math.PI * Math.pow(Math.min(1, t / L), 0.7))), env = (t, l) => Math.pow(arch(t, l), 0.8);
            addTone(x, at, L, f, 0.8 - k * 0.1, env);
            addTone(x, at, L, (t) => 2 * f(t), 0.1, env);
        }
        return norm(x, 0.3, 0.02);
    },
};
// how many of each (a step's and a paw's variations most of all: they're heard a few times a second)
const COUNT = { step: 8, grass: 6, sand: 5, wood: 5, paw: 8, hoof: 6, flap: 4, land: 4, jump: 3, whoosh: 4, throw: 3, bounce: 4, splash: 3, munch: 4, yip: 4, yipSmall: 4, yipMid: 4, yipBig: 4, chirp: 4 };
// how loud one plays when it's asked for as an effect (sfx(name)): playAsmr is given its gain
const GAIN = { step: 0.3, grass: 0.3, sand: 0.3, wood: 0.3, paw: 0.28, hoof: 0.3, flap: 0.3, land: 0.4, jump: 0.3, whoosh: 0.3, throw: 0.4, bounce: 0.45, splash: 0.55, munch: 0.6, yip: 0.6, yipSmall: 0.6, yipMid: 0.6, yipBig: 0.6, chirp: 0.5 };

// ----- the effects (sfx in audio.js): n variations, wet (some of it into the room's reverb) -----
const beep = held(0.006, 0.05);
const FX = {
    // the menus: a button's wooden tok, a lighter tap (a tab, a toggle), a panel opening (a swish up, a pop, a note) and closing, a
    // soft "nuh-uh" for what can't be done
    click: { n: 3, make() { const x = buf(0.09); tok(x, 0, rnd(1250, 1450), 1); addPartial(x, 0, 340, 0.2, 95, 0.0005); return norm(x, 0.11, 0.02); } },
    tap: { n: 2, make() { const x = buf(0.08); pop(x, 0, rnd(680, 800), 1); return norm(x, 0.08, 0.02); } },
    open: { wet: 1, make() { const x = buf(0.5); swish(x, 0, 0.13, 600, 2600, 1.6, 0.3); pop(x, 0.02, 520, 0.45); kal(x, 0.06, 86, 0.4, 0.55); return norm(x, 0.14, 0.05); } },
    close: { make() { const x = buf(0.22); swish(x, 0, 0.11, 2200, 600, 1.6, 0.35); tok(x, 0.05, 620, 0.6); return norm(x, 0.085, 0.03); } },
    denied: { make() { const x = buf(0.46); for (const [at, n, len] of [[0, 67, 0.13], [0.15, 64, 0.24]]) { addTri(x, at, len, midi(n), midi(n) * 0.97, 0.6); tok(x, at, 430, 0.22); } return norm(x, 0.085, 0.04); } },
    // a Coin (two quick notes and its tink; pitched up a step of the scale for each one in a row when played), a Gem (glassy, three
    // notes up, glitter), something bought (a handful of coins, bells), a reward (a run up the marimba, coins)
    coin: { n: 2, wet: 1, make() { const x = buf(0.5); addCoin(x, 0, 0.2, rnd(0.95, 1.1)); kal(x, 0, 83, 0.22, 0.7); kal(x, 0.065, 88, 0.4, 0.85); return norm(x, 0.125, 0.06); } },
    gem: { n: 2, wet: 1, make() { const x = buf(0.75); [88, 91, 95].forEach((n, i) => chime(x, 0.02 + i * 0.055, n, 0.5, 0.7, true)); chime(x, 0.02, 76, 0.5, 0.3); addSparkle(x, 0.03, 0.45, 0.1); return norm(x, 0.15, 0.06); } },
    buy: { wet: 1, make() { const x = buf(1.0); for (let k = 0; k < 5; k++) addCoin(x, rnd(0, 0.14), rnd(0.2, 0.4), rnd(0.9, 1.15)); [79, 86, 91].forEach((n, i) => chime(x, 0.05 + i * 0.075, n, 0.7, 0.8, i === 2)); addSparkle(x, 0.1, 0.5, 0.08); return norm(x, 0.19, 0.1); } },
    reward: { wet: 1, make() { const x = buf(1.05); [79, 83, 86, 91].forEach((n, i) => { mar(x, i * 0.07, n, 0.5, 0.6); chime(x, i * 0.07, n, 0.8, 0.5); }); for (let k = 0; k < 5; k++) addCoin(x, 0.22 + rnd(0, 0.25), rnd(0.1, 0.22), rnd(0.95, 1.2)); addSparkle(x, 0.18, 0.55, 0.09); return norm(x, 0.18, 0.1); } },
    // a task done (three notes up and a bell), a quest done (a harp's run, three notes, a warm chord), a level (the harp up two
    // octaves with the bells, the chord ringing on over soft horns)
    task: { wet: 1, make() { const x = buf(0.95); [79, 83, 86].forEach((n, i) => { mar(x, i * 0.075, n, 0.45, 0.7); chime(x, i * 0.075, n + 12, 0.5, 0.35); }); chime(x, 0.25, 91, 0.6, 0.6, true); addSparkle(x, 0.24, 0.4, 0.07); return norm(x, 0.145, 0.08); } },
    quest: { wet: 1, make() {
        const x = buf(1.5);
        [67, 71, 74, 79, 83].forEach((n, i) => addHarp(x, i * 0.045, midi(n), 0.9, 0.45));
        [[86, 0.24], [88, 0.36], [91, 0.5]].forEach(([n, at]) => { mar(x, at, n, 0.6, 0.6); chime(x, at, n, 0.8, 0.45, true); });
        [55, 62, 67, 71].forEach((n) => addBrass(x, 0.5, midi(n), 0.5, 0.1, 2.2, 0, 0.1));
        addSparkle(x, 0.5, 0.7, 0.1);
        return norm(x, 0.19, 0.2);
    } },
    levelup: { wet: 1, make() {
        const x = buf(1.9);
        [67, 71, 74, 79, 83, 86, 91].forEach((n, i) => { addHarp(x, i * 0.055, midi(n), 1.1, 0.5); chime(x, i * 0.055, n + 12, 0.6, 0.25, true); });
        [79, 83, 86, 91].forEach((n) => chime(x, 0.42, n, 1.5, 0.3));
        [55, 62, 67, 71].forEach((n) => addBrass(x, 0.4, midi(n), 0.9, 0.12, 2.5, 0, 0.12));
        addDrum(x, 0.4, 0.35); addSparkle(x, 0.36, 1.0, 0.11);
        return norm(x, 0.22, 0.25);
    } },
    // something put on a pet (a hat, a saddle): a rustle of cloth, a snap, two notes
    equip: { wet: 1, make() { const x = buf(0.6); addNoise(x, 0, 0.09, 0.35, arch, [['bp', 2600, 0.7]]); tok(x, 0.07, 900, 0.7); kal(x, 0.09, 81, 0.3, 0.6); kal(x, 0.16, 86, 0.45, 0.7); return norm(x, 0.13, 0.06); } },
    // a pet comes home: three strums on the ukulele climbing home, the marimba up over them, a happy squeak, glitter
    adopt: { wet: 1, make() {
        const x = buf(2.1);
        strum(x, 0, [60, 64, 67, 72], 0.014, 0.9, 0.34);
        strum(x, 0.26, [62, 66, 69, 74], 0.014, 0.9, 0.34);
        strum(x, 0.52, [62, 67, 71, 79], 0.016, 1.5, 0.4);
        [[72, 0], [74, 0.26], [79, 0.52], [83, 0.64], [86, 0.76]].forEach(([n, at], i) => { mar(x, at, n, 0.6, 0.55); chime(x, at, n + 12, 0.7, 0.28, i > 1); });
        addYip(x, 0.98, VOX.any, 0.3); addYip(x, 1.17, VOX.any, 0.26, 1.12);
        addSparkle(x, 0.55, 0.8, 0.09);
        return norm(x, 0.21, 0.25);
    } },
    // caring done (a heart floats up): a soft bloop and two notes rising
    heart: { n: 2, wet: 1, make(i) { const x = buf(0.7), a = i % 2 ? [74, 79] : [76, 81]; pop(x, 0, 420, 0.4); kal(x, 0.01, a[0], 0.35, 0.7); kal(x, 0.12, a[1], 0.55, 0.8); chime(x, 0.12, a[1] + 12, 0.5, 0.18); return norm(x, 0.14, 0.08); } },
    // a bath's bubbles: a froth of little chirps, a few popping, the suds fizzing
    bubbles: { n: 2, make() {
        const x = buf(1.3);
        for (let k = 0; k < 22; k++) { const at = Math.pow(Math.random(), 0.8) * 1.05; bubble(x, at, rnd(450, 1700), rnd(0.02, 0.055), rnd(0.15, 0.5) * (1 - at * 0.5), rnd(0.8, 1.6)); }
        for (let k = 0; k < 4; k++) pop(x, rnd(0.1, 1.0), rnd(900, 1500), rnd(0.2, 0.4));
        addNoise(x, 0, 1.2, 0.08, arch, [['hp', 5000, 0.7]]);
        return norm(x, 0.14, 0.15);
    } },
    // a nap: a music box winding down over a soft hum (five slow notes of our own, falling)
    lullaby: { wet: 1, make() {
        const x = buf(2.7);
        [[86, 0], [83, 0.24], [79, 0.48], [76, 0.78], [79, 1.1]].forEach(([n, at], i) => { kal(x, at, n, 1.3, 0.6 - i * 0.04); chime(x, at, n + 12, 0.9, 0.07); });
        for (const n of [55, 62, 67]) addTone(x, 0, 2.4, () => midi(n), 0.05, (t, l) => Math.min(1, t / 0.5) * Math.max(0, Math.min(1, (l - t) / 1.0)));
        return norm(x, 0.115, 0.4);
    } },
    // the vet: "all better!": four notes skipping up, a bell on top over a warm chord, a bloop, glitter
    better: { wet: 1, make() {
        const x = buf(1.5);
        [[74, 0], [79, 0.09], [83, 0.18], [86, 0.27]].forEach(([n, at]) => kal(x, at, n, 0.6, 0.6));
        chime(x, 0.4, 91, 1.0, 0.6, true); chime(x, 0.4, 86, 1.0, 0.35);
        [55, 62, 67].forEach((n) => addBrass(x, 0.38, midi(n), 0.45, 0.08, 2, 0, 0.1));
        pop(x, 0.4, 500, 0.3); addSparkle(x, 0.4, 0.6, 0.09);
        return norm(x, 0.16, 0.2);
    } },
    // growing up, three sizes. A Junior: a "whoop!", a harp's run, two notes. A Teen: more of the harp, three notes on a horn, a
    // chord. Grown (it can be ridden now): the whole harp, "ta-ta-ta-TAAA" on the horns, the chord under bells, a drum, glitter
    grow1: { wet: 1, make() {
        const x = buf(1.2);
        addWhistle(x, 0, 0.22, 500, 1000, 0.25);
        [67, 71, 74, 79].forEach((n, i) => addHarp(x, 0.04 + i * 0.045, midi(n), 0.8, 0.4));
        [[83, 0.26], [86, 0.4]].forEach(([n, at]) => { mar(x, at, n, 0.6, 0.6); chime(x, at, n, 0.7, 0.4, true); });
        addSparkle(x, 0.3, 0.5, 0.08);
        return norm(x, 0.17, 0.15);
    } },
    grow2: { wet: 1, make() {
        const x = buf(1.7);
        addWhistle(x, 0, 0.26, 480, 1150, 0.25);
        [62, 67, 71, 74, 79, 83].forEach((n, i) => addHarp(x, 0.03 + i * 0.045, midi(n), 0.9, 0.4));
        [[71, 0.32, 0.1], [74, 0.44, 0.1], [79, 0.58, 0.5]].forEach(([n, at, len]) => { addBrass(x, at, midi(n), len, 0.3, 3); chime(x, at, n + 12, 0.8, 0.35, true); });
        [59, 62, 67].forEach((n) => addBrass(x, 0.58, midi(n), 0.5, 0.1, 2.2, 0, 0.08));
        addDrum(x, 0.58, 0.3); addSparkle(x, 0.5, 0.8, 0.1);
        return norm(x, 0.2, 0.2);
    } },
    grow3: { wet: 1, make() {
        const x = buf(2.5);
        addWhistle(x, 0, 0.3, 440, 1320, 0.25);
        [55, 62, 67, 71, 74, 79, 83, 86].forEach((n, i) => addHarp(x, 0.02 + i * 0.045, midi(n), 1.2, 0.4));
        [[74, 0.4, 0.07], [74, 0.52, 0.07], [79, 0.64, 0.09], [83, 0.8, 0.9]].forEach(([n, at, len]) => addBrass(x, at, midi(n), len, 0.4, 3.5));
        [[71, 0.28], [67, 0.24], [62, 0.2], [55, 0.2]].forEach(([n, a]) => addBrass(x, 0.8, midi(n), 0.9, a * 0.5, 2.6, 0, 0.05));
        [86, 91, 95, 98].forEach((n, i) => chime(x, 0.8 + i * 0.07, n, 1.1, 0.3, true));
        addDrum(x, 0.8, 0.5); addSparkle(x, 0.8, 1.3, 0.12);
        return norm(x, 0.23, 0.35);
    } },
    // up onto a pet's back (a swish up, a pat on the saddle, two notes rising) and down again (two notes falling, your feet landing)
    mount: { wet: 1, make() { const x = buf(0.7); swish(x, 0, 0.16, 400, 2200, 1.5, 0.4); addThump(x, 0.13, 120, 0.6, 50, 0.1, 0.5, 30); addNoise(x, 0.13, 0.03, 0.2, dec(120, 0.002), [['bp', 900, 0.8]]); mar(x, 0.15, 74, 0.35, 0.6); mar(x, 0.25, 79, 0.5, 0.7); chime(x, 0.25, 91, 0.5, 0.2); return norm(x, 0.15, 0.08); } },
    dismount: { make() { const x = buf(0.6); swish(x, 0, 0.15, 2000, 450, 1.5, 0.35); mar(x, 0.02, 79, 0.3, 0.55); mar(x, 0.12, 74, 0.45, 0.6); addThump(x, 0.2, 95, 0.6, 45, 0.14, 0.55, 26); addNoise(x, 0.2, 0.05, 0.2, dec(90, 0.002), [['lp', 1200, 0.7]]); return norm(x, 0.13, 0.06); } },
    // the Clover Run: the count (a round beep: play it for 3, 2 and 1), GO (the beep an octave up, a horn chord, a drum, a whoosh),
    // a ring ridden through (a swish and two bright notes: a step of the scale higher for each ring when played)
    tick3: { wet: 1, make() { const x = buf(0.42); tok(x, 0, 880, 0.5); addTone(x, 0, 0.14, () => 659.3, 0.6, beep); addTone(x, 0, 0.14, () => 1318.5, 0.12, beep); kal(x, 0, 76, 0.3, 0.4); return norm(x, 0.16, 0.05); } },
    go: { wet: 1, make() {
        const x = buf(1.2);
        addTone(x, 0, 0.42, () => 1318.5, 0.5, beep); addTone(x, 0, 0.42, () => 2637, 0.08, beep);
        [62, 67, 71, 74].forEach((n) => addBrass(x, 0, midi(n), 0.3, 0.22, 3.5));
        chime(x, 0, 91, 0.9, 0.35, true);
        swish(x, 0, 0.4, 500, 4200, 1.2, 0.3);
        addDrum(x, 0, 0.7);
        return norm(x, 0.27, 0.15);
    } },
    ring: { wet: 1, make() { const x = buf(0.6); swish(x, 0, 0.12, 900, 3600, 2, 0.2); kal(x, 0, 79, 0.25, 0.6); chime(x, 0.05, 86, 0.5, 0.7, true); chime(x, 0.05, 91, 0.4, 0.2, true); return norm(x, 0.14, 0.06); } },
    // the finish line: a harp's run and "ta-daa" (no medal); with a medal, its ting first and a longer fanfare for a better one:
    // bronze two notes, silver three and a chord, gold "ta-ta-ta-TAAA" with the chord, bells, coins and glitter
    finish: { wet: 1, make() {
        const x = buf(1.3);
        [62, 67, 71, 74, 79].forEach((n, i) => addHarp(x, i * 0.04, midi(n), 0.9, 0.45));
        [[67, 0.2, 0.09], [71, 0.33, 0.5]].forEach(([n, at, len]) => { addBrass(x, at, midi(n), len, 0.35, 3); mar(x, at, n + 12, 0.6, 0.5); });
        chime(x, 0.33, 91, 0.9, 0.3, true); addSparkle(x, 0.3, 0.5, 0.07);
        return norm(x, 0.2, 0.15);
    } },
    bronze: { wet: 1, make() { const x = buf(1.3); addTing(x, 0, 1175, 0.7); [[67, 0.1, 0.08], [71, 0.22, 0.5]].forEach(([n, at, len]) => addBrass(x, at, midi(n), len, 0.4, 2.6)); mar(x, 0.22, 83, 0.6, 0.4); return norm(x, 0.19, 0.15); } },
    silver: { wet: 1, make() {
        const x = buf(1.6);
        addTing(x, 0, 1568, 0.7);
        [[67, 0.1, 0.07], [71, 0.21, 0.07], [74, 0.32, 0.6]].forEach(([n, at, len]) => addBrass(x, at, midi(n), len, 0.4, 3.2));
        [[67, 0.2], [62, 0.18]].forEach(([n, a]) => addBrass(x, 0.32, midi(n), 0.6, a, 2.4, 0, 0.04));
        chime(x, 0.32, 86, 0.9, 0.4, true); addSparkle(x, 0.32, 0.6, 0.08);
        return norm(x, 0.21, 0.2);
    } },
    gold: { wet: 1, make() {
        const x = buf(2.3);
        addTing(x, 0, 2093, 0.7);
        [[67, 0.1, 0.065], [71, 0.2, 0.065], [74, 0.3, 0.065], [79, 0.42, 0.9]].forEach(([n, at, len]) => addBrass(x, at, midi(n), len, 0.42, 4));
        [[74, 0.26], [71, 0.24], [67, 0.2], [55, 0.2]].forEach(([n, a]) => addBrass(x, 0.42, midi(n), 0.9, a * 0.6, 2.6, 0, 0.04));
        [86, 91, 95, 98].forEach((n, i) => chime(x, 0.42 + i * 0.07, n, 1.0, 0.3, true));
        for (let k = 0; k < 6; k++) addCoin(x, 0.5 + rnd(0, 0.4), rnd(0.08, 0.16), rnd(0.95, 1.2));
        addDrum(x, 0.42, 0.5); addSparkle(x, 0.42, 1.2, 0.12);
        return norm(x, 0.25, 0.3);
    } },
    // a big moment that isn't a race (a hunt finished, a surprise): three quick notes up to a held one on the horns, bells, a drum
    win: { wet: 1, make() {
        const x = buf(1.5);
        [62, 67, 71].forEach((n, i) => addBrass(x, i * 0.085, midi(n), 0.065, 0.42, 3.6));
        [[74, 0.5], [71, 0.28], [67, 0.24]].forEach(([n, a]) => addBrass(x, 0.26, midi(n), 0.6, a, 3.4));
        chime(x, 0.26, 86, 1.0, 0.4, true); chime(x, 0.38, 91, 0.9, 0.28, true);
        addDrum(x, 0.26, 0.4); addSparkle(x, 0.28, 0.8, 0.1);
        return norm(x, 0.25, 0.18);
    } },
    // a treat basket floating down on its balloons (a whistle sliding down, four notes falling) and grabbed (a balloon's pop, the
    // treats tumbling out, four notes up)
    basket: { wet: 1, make() { const x = buf(1.2); addWhistle(x, 0, 0.5, 1500, 900, 0.14); [[88, 0], [86, 0.14], [83, 0.28], [79, 0.42]].forEach(([n, at]) => { kal(x, at, n, 0.6, 0.55); chime(x, at, n + 12, 0.5, 0.12, true); }); addSparkle(x, 0, 0.7, 0.07); return norm(x, 0.14, 0.15); } },
    grab: { wet: 1, make() {
        const x = buf(1.0);
        pop(x, 0, 380, 1); addNoise(x, 0, 0.02, 0.5, dec(180, 0.0005), [['bp', 1400, 0.6]]);
        for (let k = 0; k < 4; k++) addCoin(x, 0.06 + rnd(0, 0.18), rnd(0.12, 0.25), rnd(0.95, 1.2));
        [79, 83, 86, 91].forEach((n, i) => { mar(x, 0.05 + i * 0.06, n, 0.5, 0.6); chime(x, 0.05 + i * 0.06, n, 0.6, 0.25, true); });
        addSparkle(x, 0.1, 0.4, 0.07);
        return norm(x, 0.18, 0.1);
    } },
    pop: { n: 2, make() { const x = buf(0.16); pop(x, 0, rnd(340, 440), 1); addNoise(x, 0, 0.02, 0.4, dec(200, 0.0005), [['bp', 1500, 0.6]]); return norm(x, 0.13, 0.03); } },
    // a hidden thing found (a golden pawprint, a toy, a chick): a quick run up the music box, a bell, a soft "ooh" of a chord, glitter
    found: { wet: 1, make() {
        const x = buf(1.2);
        [74, 76, 79, 81, 83, 86].forEach((n, i) => { kal(x, i * 0.05, n, 0.5, 0.55); chime(x, i * 0.05, n + 12, 0.45, 0.3, true); });
        chime(x, 0.34, 91, 0.9, 0.5, true);
        [55, 62, 67, 71].forEach((n) => addTone(x, 0.3, 0.7, () => midi(n), 0.05, (t, l) => Math.min(1, t / 0.08) * Math.pow(Math.max(0, 1 - t / l), 1.2)));
        addSparkle(x, 0, 0.8, 0.14);
        return norm(x, 0.17, 0.12);
    } },
    // Zoomies starts in Clover Park: "wheee" on a whistle, paws drumming faster and faster, four notes up on the horns, yips, glitter
    zoomies: { wet: 1, make() {
        const x = buf(2.0);
        addWhistle(x, 0, 0.45, 520, 1560, 0.22);
        for (let k = 0, at = 0; k < 9; k++, at += 0.075 * Math.pow(0.9, k)) tok(x, at, 700 + k * 60, 0.25 + k * 0.03);
        [[62, 0.5, 0.06], [67, 0.6, 0.06], [71, 0.7, 0.06], [74, 0.82, 0.7]].forEach(([n, at, len]) => { addBrass(x, at, midi(n), len, 0.36, 3.6); mar(x, at, n + 12, 0.5, 0.4); });
        [[71, 0.2], [67, 0.2], [62, 0.18]].forEach(([n, a]) => addBrass(x, 0.82, midi(n - 12), 0.7, a, 2.6, 0, 0.04));
        addYip(x, 0.96, VOX.small, 0.3); addYip(x, 1.13, VOX.any, 0.3); addYip(x, 1.31, VOX.mid, 0.3);
        [86, 91, 95].forEach((n, i) => chime(x, 0.82 + i * 0.07, n, 0.9, 0.3, true));
        addDrum(x, 0.82, 0.45); addSparkle(x, 0.82, 1.0, 0.12);
        return norm(x, 0.24, 0.3);
    } },
    // new arrivals at the Rescue Barn: the bell on its post, "ding-ding... ding"
    barn: { wet: 1, make() { const x = buf(2.7); addBell(x, 0, 587.3, 0.8, 1.6); addBell(x, 0.34, 587.3, 0.7, 1.9); addBell(x, 0.92, 784, 0.6, 1.6); addThump(x, 0, 130, 0.4, 60, 0.06, 0.2, 50); return norm(x, 0.18, 0.4); } },
    // a photo: the shutter
    snap: { make() { const x = buf(0.14); tok(x, 0, 2100, 0.8); tok(x, 0.045, 1500, 0.6); addNoise(x, 0, 0.05, 0.25, dec(90, 0.001), [['bp', 3200, 0.8]]); return norm(x, 0.12, 0.03); } },
};
// other names for the same sound: what a care action is called in the game's data, what the old game called the same idea
const ALIAS = {
    error: 'denied', refused: 'denied', care: 'heart', cuddle: 'heart', feed: 'munch', wash: 'splash', bath: 'splash', nap: 'lullaby', vet: 'better',
    countdown: 'tick3', arrivals: 'barn', lucky: 'found', pass: 'ring', queue: 'basket', trophy: 'quest', rankup: 'grow3', crack: 'pop', crunch: 'grass',
};
export const soundName = (name) => ALIAS[name] || name;
// how loud a bank sound plays as an effect
export const bankGain = (name) => GAIN[name] || 0.35;

// ----- the shelves: made while loading (a few at a time, so the page stays responsive) -----
const bank = {}, fx = {};
// (on a weak device: one of each effect, so loading is quicker and the bank smaller)
let fewer = false;
const makeFx = (name) => { fx[name] = []; const n = FX[name].n || 1; for (let i = 0; i < (fewer ? Math.min(n, 1) : n); i++) fx[name].push(FX[name].make(i)); };
const makeBank = (kind, low) => { const c = COUNT[kind] || 4, n = low ? Math.max(2, Math.ceil(c / 2)) : c; bank[kind] = []; for (let i = 0; i < n; i++) bank[kind].push(MAKE[kind](i)); };
// low: a weak device (half the variations, one of each effect: still several of each step, built behind the loading screen)
export async function buildAsmr(pause, low) {
    fewer = !!low;
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    let t0 = now();
    const breath = async () => { if (pause && now() - t0 > 8) { await pause(); t0 = now(); } };
    for (const kind of Object.keys(MAKE)) if (!bank[kind] && !ready[kind]) { makeBank(kind, low); await breath(); }
    for (const name of Object.keys(FX)) if (!fx[name] && !fxReady[name]) { makeFx(name); await breath(); }
}
// The same all at once, with no pauses: what the worker (asmr-worker.js) runs, off the page's thread
export function synthAll(low) {
    fewer = !!low;
    for (const kind of Object.keys(MAKE)) makeBank(kind, low);
    for (const name of Object.keys(FX)) if (!fx[name]) makeFx(name);
    return { bank, fx };
}
// what the worker sent back, taken in (anything already made here stays)
export function adoptAsmr(res, low) {
    fewer = !!low;
    for (const k in res.bank) if (!bank[k] && !ready[k]) bank[k] = res.bank[k];
    for (const k in res.fx) if (!fx[k] && !fxReady[k]) fx[k] = res.fx[k];
}
// the AudioBuffers (made the first time one plays: a copy of its samples, which then live only there)
const toBuffer = (ctx, a) => { const b = ctx.createBuffer(1, a.length, SR); b.copyToChannel(a, 0); return b; };
const ready = {}, fxReady = {};
export function asmrBuffer(ctx, key) {
    let list = ready[key];
    if (!list) {
        const raw = bank[key];
        if (!raw) return null;
        list = ready[key] = raw.map((a) => toBuffer(ctx, a));
        bank[key] = null;
    }
    return list[Math.floor(Math.random() * list.length)];
}
export const asmrKinds = () => Object.keys(MAKE);
// an effect's buffer (one not made yet, because nothing was built before it was asked for, is made now)
export function fxBuffer(ctx, name) {
    let list = fxReady[name];
    if (!list) {
        if (!FX[name]) return null;
        if (!fx[name]) makeFx(name);
        list = fxReady[name] = fx[name].map((a) => toBuffer(ctx, a));
        fx[name] = null;
    }
    return list[Math.floor(Math.random() * list.length)];
}
// The buffers made ahead, a few ms at a time (ms: this call's budget), so that nothing is copied the first time a sound plays.
// True once every sound is in its buffer (false: call again; the sounds may still be on their way from the worker).
export function warmSounds(ctx, ms) {
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), until = now() + (ms || 3);
    let all = true;
    for (const k of Object.keys(MAKE)) { if (ready[k]) continue; if (!bank[k]) { all = false; continue; } ready[k] = bank[k].map((a) => toBuffer(ctx, a)); bank[k] = null; if (now() > until) return false; }
    for (const k of Object.keys(FX)) { if (fxReady[k]) continue; if (!fx[k]) { all = false; continue; } fxReady[k] = fx[k].map((a) => toBuffer(ctx, a)); fx[k] = null; if (now() > until) return false; }
    return all;
}
// does it ring on into the room (the reverb)?
export const fxWet = (name) => !!(FX[name] && FX[name].wet);
export const fxKinds = () => Object.keys(FX);
// every name sfx() and playAsmr() know: the bank's, the effects', the other names
export const soundNames = () => ({ bank: Object.keys(MAKE), fx: Object.keys(FX), alias: { ...ALIAS } });
// (QA) every sound made so far, measured: its variations, its longest, its peak and loudness (rms), samples that aren't numbers (bad)
export function soundStats() {
    const out = [];
    const one = (name, kind, list, get) => {
        let pk = 0, e = 0, n = 0, bad = 0, secs = 0;
        for (const it of list) {
            const a = get(it);
            secs = Math.max(secs, a.length / SR); n += a.length;
            for (let i = 0; i < a.length; i++) { const v = a[i]; if (!Number.isFinite(v)) { bad++; continue; } const m = v < 0 ? -v : v; if (m > pk) pk = m; e += v * v; }
        }
        out.push({ name, kind, n: list.length, secs: +secs.toFixed(2), peak: +pk.toFixed(3), rms: +Math.sqrt(e / Math.max(1, n)).toFixed(4), bad });
    };
    for (const k of Object.keys(MAKE)) { if (ready[k]) one(k, 'bank', ready[k], (b) => b.getChannelData(0)); else if (bank[k]) one(k, 'bank', bank[k], (a) => a); }
    for (const k of Object.keys(FX)) { if (fxReady[k]) one(k, 'fx', fxReady[k], (b) => b.getChannelData(0)); else if (fx[k]) one(k, 'fx', fx[k], (a) => a); }
    return out;
}
