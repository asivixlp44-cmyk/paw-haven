// Procedural soundtrack and sounds (Web Audio, no asset files).
//
// Music, two pieces of our own, played by one little band (a ukulele, a marimba, a whistle, an upright bass, a shaker, soft hand
// drums, a warm pad under them):
// - "Morning in Paw Haven" ('town'): C major, 96 BPM, 24 bars (60 s). The marimba has the tune (a little cell that climbs, "D E G,
//   B A G", and its answer coming down) over an easy island strum; the second time round a whistle takes it with the marimba an
//   octave under; then a middle part of long whistled notes over a picked ukulele, and home. Its night variation ("Lanterns on the
//   Pier") is the same tune, bar for bar, on a kalimba over a picked ukulele and the pad: no drums, no shaker.
// - "Saddle Up!" ('ride': riding, the Clover Run, Zoomies): the same band on the move, D major (a step up), 132 BPM, 24 bars (44 s).
//   The town's cell at a gallop (dotted, a strum that goes "dum, da-da"), woodblocks clip-clopping, a middle part that climbs to a
//   surprise chord (C) before the run home. Three moods: an easy ride (0), a race (1: drums, the whistle joins), Zoomies / the
//   last stretch (2: claps, sixteenths on the shaker, bells on the tune, a busier bass).
// Each piece is rendered once in the background (an OfflineAudioContext) into loops, one per mood, and plays from those (see "the
// songs as loops"): nothing builds audio nodes note by note while you play. The band's instruments are synthesised a note at a
// time, sample by sample, the first time a loop needs one (see "the instruments").
//
// The sounds (asmr.js) are synthesised once into buffers while the game loads; playAsmr and sfx play one with a gain (and a pitch, a
// pan, or a little of the room's reverb).
import { asmrBuffer, fxBuffer, fxWet, soundName, bankGain, warmSounds } from './asmr.js';

let ctx = null, master, comp, musicBus, musicOut, duckFilter, sfxBus, fxSend, asmrBus, roomVerb;
let meter = null, meterBuf = null;
let musicOn = false, schedTimer = null, seqStep = 0, nextTime = 0, ducked = false;
const settings = { music: 0.5, sfx: 0.8, asmr: 0.9, master: 1, muted: false, off: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem('ph1_audio') || '{}')); } catch (e) { /* defaults */ }

const TAU = Math.PI * 2;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// the ride's mood: 0 an easy ride, 1 a race, 2 Zoomies / the last stretch
let intensity = 0;
export function setMusicIntensity(k) { intensity = Math.max(0, Math.min(2, k | 0)); }
// after dark the town's song goes to its calmer night variation (a slow crossfade: the two play in step)
let night = false;
export function setMusicNight(on) { night = !!on; }

export function initAudio() {
    if (ctx) { if (ctx.state === 'suspended' && !away) ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 1.0;
    comp.connect(master).connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);
    musicBus = ctx.createGain();
    duckFilter = ctx.createBiquadFilter(); duckFilter.type = 'lowpass'; duckFilter.frequency.value = 20000; duckFilter.Q.value = 0.5;
    const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 10000; warm.Q.value = 0.3;
    musicOut = ctx.createGain();
    musicBus.connect(warm).connect(duckFilter).connect(musicOut).connect(comp);
    sfxBus = ctx.createGain(); sfxBus.connect(comp);
    asmrBus = ctx.createGain(); asmrBus.connect(comp);
    applyVolumes();
    // the room the effects ring on in (a little square with houses round it): every effect that wants it sends into it through one gain
    roomVerb = ctx.createConvolver(); roomVerb.buffer = makeIR(ctx, 1.1, 3, 6500);
    const roomGain = ctx.createGain(); roomGain.gain.value = 0.25;
    roomVerb.connect(roomGain).connect(sfxBus);
    fxSend = ctx.createGain(); fxSend.gain.value = 0.8; fxSend.connect(roomVerb);
    document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) ctx.suspend(); else if (!away) ctx.resume();
    });
    setTimeout(warmUp, 200, 0);
}
// the sounds' buffers made ahead in spare moments (a few ms at a time, for as long as they're still arriving), so the first time
// one plays nothing is copied
function warmUp(n) { if (ctx && !warmSounds(ctx, 3) && n < 900) setTimeout(warmUp, 100, n + 1); }
function applyVolumes() {
    if (!ctx) return;
    const t = ctx.currentTime;
    // (the Sound button: everything off)
    const m = (settings.master ?? 1) * (settings.off ? 0 : 1);
    musicOut.gain.setTargetAtTime(settings.muted ? 0 : settings.music * 1.5 * m * (ducked ? 0.6 : 1), t, 0.08);
    sfxBus.gain.setTargetAtTime(settings.sfx * m, t, 0.05);
    asmrBus.gain.setTargetAtTime((settings.asmr ?? 1) * 1.1 * m, t, 0.05);
}
function save() { try { localStorage.setItem('ph1_audio', JSON.stringify(settings)); } catch (e) { /* ignore */ } }
export function getVolumes() { return { ...settings }; }
// kind: 'master' | 'music' | 'sfx' | 'asmr' (footsteps, paws, voices), v 0..1
export function setVolume(kind, v) { settings[kind] = Math.max(0, Math.min(1, v)); save(); applyVolumes(); }
export function toggleMusic() { settings.muted = !settings.muted; save(); applyVolumes(); return !settings.muted; }
export const musicMuted = () => !!settings.muted;
// the HUD's Sound button: every sound off (music, footsteps, effects), or back on
export function toggleSound() { settings.off = !settings.off; save(); applyVolumes(); return !settings.off; }
export const soundOff = () => !!settings.off;
// Browsers keep audio off until a click or key press: every gesture retries until it's running
// scrolled out of view, an ad break, or the connection's gone: silence until told otherwise
let away = false;
export function audioAway(on) { away = !!on; if (!ctx) return; if (away) ctx.suspend(); else if (!document.hidden) ctx.resume(); }
export function resumeAudio() { if (away) return; initAudio(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); if (ctx && !musicOn && wantMusic) startMusic(); }
const level = () => { if (!meter) return 0; const a = meterBuf || (meterBuf = new Float32Array(meter.fftSize)); meter.getFloatTimeDomainData(a); let p = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > p) p = v; } return +p.toFixed(3); };
// (QA) a buffer measured: its length, its peak, its loudness (RMS), how bright it is (the share of its energy that is quick
// movement: a harsh, buzzy mix reads high, a warm one low), its loudness above 250 Hz or so (what a phone's speaker gives: mid),
// samples at the ceiling (clip) and samples that aren't numbers (bad)
function measure(buf) {
    let pk = 0, e = 0, d = 0, m = 0, clip = 0, bad = 0, n = 0, jump = 0;
    const kh = Math.exp(-TAU * 250 / buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) {
        const x = buf.getChannelData(c);
        for (let i = 1, h1 = 0, h2 = 0, p1 = 0; i < x.length; i++) {
            const v = x[i], a2 = Math.abs(v);
            if (!(a2 <= 8)) { bad++; continue; }
            if (a2 > pk) pk = a2;
            if (a2 > 0.98) clip++;
            e += v * v;
            const dv = v - x[i - 1]; d += dv * dv;
            const y1 = kh * (h1 + dv); h1 = y1; const y2 = kh * (h2 + y1 - p1); p1 = y1; h2 = y2; m += y2 * y2;
        }
        n += x.length;
        jump = Math.max(jump, Math.abs(x[0] - x[x.length - 1]));
    }
    // (seam: the step from its last sample round to its first, against the usual step inside it: a click would be tens of times bigger)
    return { seam: +(jump / Math.max(1e-9, Math.sqrt(d / Math.max(1, n)))).toFixed(2), secs: +(buf.duration).toFixed(2), peak: +pk.toFixed(3), rms: +Math.sqrt(e / Math.max(1, n)).toFixed(4), bright: +(Math.sqrt(d / Math.max(1e-12, e))).toFixed(3), mid: +Math.sqrt(m / Math.max(1, n)).toFixed(4), clip, bad };
}
// (QA) each rendered loop measured
export function loopLevels() {
    const out = [];
    for (const name of ['town', 'ride']) if (loops[name]) loops[name].forEach((buf, k) => out.push({ song: name, k, ...measure(buf) }));
    return out;
}
// (QA) a song's instruments each rendered alone and measured (how the band is balanced); parts: a list of lists of instruments
export async function stemLevels(name, k, parts) {
    const sg = SONGS[name], out = [];
    for (const p of parts || Object.keys(SYN).map((n) => [n])) { const only = {}; for (const n of p) only[n] = 1; const buf = await renderLoop(sg, k, only); loopStats.pop(); out.push({ part: p.join('+'), ...measure(buf) }); }
    return out;
}
export const audioDebug = () => ({ peak: level(), state: ctx && ctx.state, musicOn, settings: { ...settings }, intensity, night, song: song.name, next: songNext.name, loops: { town: loops.town ? loops.town.length : 0, ride: loops.ride ? loops.ride.length : 0 }, loopStats, player: player ? player.song.name + ':' + player.k : '', live: !!liveBand, voices: { asmr: voices, fx: fxVoices } });
export const audioSuspended = () => !ctx || ctx.state !== 'running';
// Menus open: the music goes muffled and a little quieter
export function setMusicDuck(on) {
    on = !!on;
    if (!ctx || on === ducked) return;
    ducked = on;
    duckFilter.frequency.setTargetAtTime(on ? 900 : 20000, ctx.currentTime, 0.12);
    applyVolumes();
}

// ----- the instruments -----
// Each note of each instrument is synthesised sample by sample the first time it's asked for, at the rate it plays at (the loops'
// while they render), and kept until the loops are done. A note in play is then a buffer source and a gain, not a dozen oscillators,
// filters and envelopes.
const kitCache = new Map();
function kit(B, name, n, len) {
    if (B.only && !B.only[name]) return null;
    const sr = B.c.sampleRate, key = name + n + ':' + (len ? len.toFixed(3) : '') + '@' + sr;
    let b = kitCache.get(key);
    if (!b) {
        const x = SYN[name](n, sr, len);
        b = B.c.createBuffer(1, x.length, sr);
        b.copyToChannel(x, 0);
        kitCache.set(key, b);
    }
    return b;
}
// a decaying sine added into x from `at` s: f Hz, amplitude a, dying away at d per second (a running recurrence, not a sin() a sample)
function partial(x, sr, f, a, d, at) {
    if (f >= sr * 0.45) return;
    const w = TAU * f / sr, c = 2 * Math.cos(w), e = Math.exp(-d / sr);
    let s1 = 0, s2 = -Math.sin(w), env = a;
    for (let i = Math.round((at || 0) * sr); i < x.length && env > 1e-5; i++) { x[i] += s1 * env; const s0 = c * s1 - s2; s2 = s1; s1 = s0; env *= e; }
}
// noise between lo and hi Hz, from `at` s for len s, amplitude a dying away at d per second (an attack of att s)
function hiss(x, sr, at, len, a, d, lo, hi, att) {
    const i0 = Math.round(at * sr), n = Math.round(len * sr), cl = 1 - Math.exp(-TAU * lo / sr), ch = 1 - Math.exp(-TAU * Math.min(hi, sr * 0.45) / sr), e = Math.exp(-d / sr), A = (att || 0) * sr;
    let l1 = 0, l2 = 0, h1 = 0, h2 = 0, env = a;
    for (let i = 0; i < n && i0 + i < x.length; i++, env *= e) {
        const w = Math.random() * 2 - 1;
        l1 += (w - l1) * cl; l2 += (l1 - l2) * cl; h1 += (w - l2 - h1) * ch; h2 += (h1 - h2) * ch;
        x[i0 + i] += h2 * env * (i < A ? i / A : 1);
    }
}
// the finish: an attack of att s, a short fade at the end, the peak at 1
function fin(x, sr, att) {
    let m = 0;
    for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
    const k = m > 0 ? 1 / m : 0, A = Math.max(1, Math.round(att * sr)), F = Math.min(x.length, Math.round(sr * 0.015));
    for (let i = 0; i < x.length; i++) x[i] *= k * (i < A ? (i + 1) / A : 1) * (i >= x.length - F ? (x.length - i) / F : 1);
    return x;
}
const SYN = {
    // a ukulele's nylon string under a thumb (a plucked string that feeds back on itself, its highs worn away each time round: the
    // pluck is soft, so they start low), the little body's knock; ringing T s
    uke(n, sr, T) {
        const f = midi(n), R = T || 1, L = Math.round(sr * R), x = new Float32Array(L);
        const D = sr / f - 0.5, N = Math.floor(D), fr = D - N, rho = Math.pow(0.001, 1 / (f * R)), cut = 1 - Math.exp(-TAU * Math.min(f * 4.5, 3800) / sr);
        let lp = 0, mean = 0;
        for (let i = 0; i <= N && i < L; i++) { lp += (Math.random() * 2 - 1 - lp) * cut; x[i] = lp; mean += lp / (N + 1); }
        for (let i = 0; i <= N && i < L; i++) x[i] -= mean;
        for (let i = N + 2; i < L; i++) { const j = i - N; x[i] = rho * 0.5 * ((1 - fr) * x[j] + x[j - 1] + fr * x[j - 2]); }
        let m = 0;
        for (let i = 0; i < L; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
        partial(x, sr, 372, m * 0.1, 42); partial(x, sr, 790, m * 0.04, 60);
        return fin(x, sr, 0.0015);
    },
    // a marimba: a wooden bar under a soft mallet (its note, the bar's tuned overtone two octaves up and a high mode, gone in turn)
    // and the mallet's knock, ringing T s
    marimba(n, sr, T) {
        const f = midi(n), R = T || 0.9, x = new Float32Array(Math.round(sr * R)), d = 4.6 / R;
        partial(x, sr, f, 1, d); partial(x, sr, f * 2, 0.05, d * 2); partial(x, sr, f * 3.93, 0.28, d * 3.4); partial(x, sr, f * 9.17, 0.07, d * 8);
        hiss(x, sr, 0, 0.005, 0.2, 900, 1200, 5000);
        return fin(x, sr, 0.0008);
    },
    // someone whistling: a pure note with a little of its octave, sliding up into its pitch, a vibrato coming in late, the breath
    // round it and the puff that starts it; held len s
    whistle(n, sr, len) {
        const f = midi(n), x = new Float32Array(Math.round(sr * (len + 0.16)));
        for (let i = 0, ph = 0, w = 0; i < x.length; i++) {
            const t = i / sr;
            if ((i & 15) === 0) w = TAU * f * (1 - 0.028 * Math.exp(-t * 22)) * (1 + 0.007 * Math.sin(TAU * 5.4 * t) * Math.min(1, Math.max(0, (t - 0.18) / 0.25))) / sr;
            ph += w; if (ph > TAU) ph -= TAU;
            x[i] = (Math.sin(ph) + 0.05 * Math.sin(2 * ph) + 0.015 * Math.sin(3 * ph)) * Math.min(1, t / 0.045) * (0.86 + 0.14 * Math.exp(-t * 5)) * (t > len ? Math.exp(-(t - len) * 22) : 1);
        }
        hiss(x, sr, 0, len + 0.1, 0.035, 1.5, f * 0.9, f * 2.2, 0.03);
        hiss(x, sr, 0, 0.04, 0.05, 60, 1800, 5000, 0.004);
        return fin(x, sr, 0);
    },
    // a kalimba (a thumb piano; the night's music box): a round note, a glint from the tine, ringing T s
    kalimba(n, sr, T) {
        const f = midi(n), R = T || 1.4, x = new Float32Array(Math.round(sr * R)), d = 4.2 / R;
        partial(x, sr, f, 1, d); partial(x, sr, f * 2, 0.1, d * 1.6); partial(x, sr, f * 3.01, 0.04, d * 2.4); partial(x, sr, f * 6.27, 0.09, d * 7);
        hiss(x, sr, 0, 0.006, 0.15, 800, 1500, 5000);
        return fin(x, sr, 0.001);
    },
    // an upright bass, plucked: a round low note, a little of its octave and twelfth, the finger on the string; held len s
    ubass(n, sr, len) {
        const f = midi(n), x = new Float32Array(Math.round(sr * (len + 0.35)));
        partial(x, sr, f, 1, 2.4); partial(x, sr, f * 2, 0.4, 4.6); partial(x, sr, f * 3.01, 0.15, 7.5); partial(x, sr, f * 4.03, 0.05, 11);
        hiss(x, sr, 0, 0.02, 0.1, 220, 120, 1100);
        const i0 = Math.round(len * sr);
        for (let i = i0; i < x.length; i++) x[i] *= Math.exp(-(i - i0) / sr * 16);
        return fin(x, sr, 0.005);
    },
    // the pad: a soft held note (a few harmonics, each a pair a hair apart, so it breathes), swelling in slowly, held len s, letting go slowly
    pad(n, sr, len) {
        const f = midi(n), x = new Float32Array(Math.round(sr * (len + 0.75)));
        for (let k = 1; k <= 5; k++) { const a = Math.pow(k, -1.9); partial(x, sr, f * k * 1.0022, a * 0.5, 0); partial(x, sr, f * k * 0.9978, a * 0.5, 0); }
        const A = 0.4 * sr, i1 = Math.round(len * sr);
        for (let i = 0; i < x.length; i++) x[i] *= (i < A ? Math.pow(i / A, 1.5) : 1) * (i > i1 ? Math.exp(-(i - i1) / sr * 5.5) : 1);
        return fin(x, sr, 0);
    },
    // a shaker: a soft "tss" of seeds (odd: the longer, accented one)
    shaker(v, sr) { const L = v % 2 ? 0.11 : 0.07, x = new Float32Array(Math.round(sr * L)); hiss(x, sr, 0, L, 1, v % 2 ? 34 : 60, 4200, 9500, v % 2 ? 0.012 : 0.008); return fin(x, sr, 0.002); },
    // a woodblock: 0 the low block (clop), 1 the high one (clip): a hollow wooden knock
    block(v, sr) {
        const f0 = v % 2 ? 1040 : 720, x = new Float32Array(Math.round(sr * 0.1));
        partial(x, sr, f0, 0.7, 50); partial(x, sr, f0 * 2.31, 0.22, 76);
        hiss(x, sr, 0, 0.004, 0.4, 600, 1200, 6000, 0.0002);
        return fin(x, sr, 0.0003);
    },
    // a soft kick (the flat of a hand on a box drum): a low note falling into place (odd: shorter)
    kick(v, sr) {
        const x = new Float32Array(Math.round(sr * 0.3));
        for (let i = 0, ph = 0; i < x.length; i++) { const t = i / sr; ph += TAU * (52 + 80 * Math.exp(-t * 30)) / sr; if (ph > TAU) ph -= TAU; x[i] = Math.sin(ph) * Math.exp(-t * (v % 2 ? 16 : 11)); }
        hiss(x, sr, 0, 0.012, 0.12, 300, 300, 1500);
        return fin(x, sr, 0.002);
    },
    // a brush on a drum's skin: a soft swish (0 short, 1 longer)
    brush(v, sr) { const L = v % 2 ? 0.16 : 0.07, x = new Float32Array(Math.round(sr * L)); hiss(x, sr, 0, L, 1, v % 2 ? 20 : 46, 1500, 6000, 0.012); return fin(x, sr, 0.004); },
    // a hand drum's deep middle: a falling low tone (0 low, 1 middle, 2 high: a fill runs down them)
    tom(v, sr) {
        const f0 = [98, 131, 165][v % 3], x = new Float32Array(Math.round(sr * 0.4));
        for (let i = 0, ph = 0; i < x.length; i++) { const t = i / sr; ph += TAU * f0 * (1 + 0.8 * Math.exp(-t * 26)) / sr; if (ph > TAU) ph -= TAU; x[i] = Math.sin(ph) * Math.exp(-t * 8); }
        partial(x, sr, f0 * 2, 0.16, 14);
        hiss(x, sr, 0, 0.01, 0.2, 260, 500, 2600);
        return fin(x, sr, 0.001);
    },
    // hands clapping: three soft bursts close together
    clap(v, sr) { const x = new Float32Array(Math.round(sr * 0.2)); for (const at of [0, 0.011, 0.023]) hiss(x, sr, at, 0.16, 0.7, 34, 900, 3600, 0.001); return fin(x, sr, 0.0006); },
    // a glass bell: a few partials not quite in tune with each other, a soft knock on its front (the sparkle), ringing T s
    bell(n, sr, T) {
        const f = midi(n), R = T || 1.4, x = new Float32Array(Math.round(sr * R)), d = 3.2 / R;
        partial(x, sr, f, 1, d); partial(x, sr, f * 2.01, 0.42, d * 1.5); partial(x, sr, f * 3.02, 0.2, d * 2.2); partial(x, sr, f * 4.2, 0.12, d * 3.4); partial(x, sr, f * 5.43, 0.06, d * 5);
        hiss(x, sr, 0, 0.012, 0.2, 220, 2500, 9000);
        return fin(x, sr, 0.002);
    },
};

// ----- the band: where its notes go -----
// (one for each loop being rendered, in its OfflineAudioContext; one live, only if a song has to be played note by note)
function makeIR(c, secs, decay, tone) {
    const sr = c.sampleRate, len = Math.round(sr * secs), b = c.createBuffer(2, len, sr);
    // (noise dying away, its highs sooner than its lows: a warm room)
    for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        for (let i = 0, lp = 0, k = 1; i < len; i++) { const u = i / len; if ((i & 63) === 0) k = 1 - Math.exp(-TAU * (tone || 9000) * (1 - 0.8 * u) / sr); lp += ((Math.random() * 2 - 1) * Math.pow(1 - u, decay) - lp) * k; d[i] = lp; }
    }
    return b;
}
let loopIR = null;
function makeBand(c, out, step, ir) {
    const bus = c.createGain(); bus.connect(out);
    const rv = c.createConvolver(); rv.buffer = ir;
    const rg = c.createGain(); rg.gain.value = 0.3; rv.connect(rg).connect(bus);
    // the echo a dotted eighth behind, in time with the song
    const dl = c.createDelay(1); dl.delayTime.value = step * 3;
    const fb = c.createGain(); fb.gain.value = 0.28;
    const lf = c.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 2600;
    dl.connect(lf).connect(fb).connect(dl); lf.connect(bus);
    return { c, bus, rv, dl, ch: new Map(), song: null, step, k: 0 };
}
// a place on the stage: a pan, how much of it goes to the room (wet) and the echo; made once, every note there plays into it
function chan(B, pan, wet, echo) {
    const key = pan + '|' + wet + '|' + (echo || 0);
    let n = B.ch.get(key);
    if (!n) {
        const c = B.c; n = c.createGain();
        if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n.connect(p).connect(B.bus); } else n.connect(B.bus);
        if (wet) { const s = c.createGain(); s.gain.value = wet; n.connect(s).connect(B.rv); }
        if (echo) { const s = c.createGain(); s.gain.value = echo; n.connect(s).connect(B.dl); }
        B.ch.set(key, n);
    }
    return n;
}
// a note: a buffer from t at a gain, at a place on the stage
function voice(B, buf, t, gain, pan, wet, echo) {
    if (!buf) return;
    const src = B.c.createBufferSource(), g = B.c.createGain();
    src.buffer = buf; g.gain.value = gain;
    src.connect(g).connect(chan(B, pan || 0, wet || 0, echo));
    src.start(Math.max(0, t));
}

// ----- the two songs -----
// the chords: b the bass's note, n the ukulele's four strings (low to high), p the pad's three notes
const CH = {
    // Morning in Paw Haven, in C
    C: { b: 36, n: [60, 64, 67, 72], p: [52, 55, 60] }, C7: { b: 36, n: [60, 64, 67, 70], p: [52, 58, 60] }, Ce: { b: 40, n: [60, 64, 67, 72], p: [52, 55, 60] },
    F: { b: 41, n: [60, 65, 69, 72], p: [53, 57, 60] }, G: { b: 43, n: [62, 67, 71, 74], p: [50, 55, 59] }, G7: { b: 43, n: [62, 65, 67, 71], p: [53, 55, 59] },
    Am: { b: 45, n: [60, 64, 69, 72], p: [52, 57, 60] }, Em: { b: 40, n: [59, 64, 67, 71], p: [52, 55, 59] },
    Dm7: { b: 38, n: [60, 62, 65, 69], p: [53, 57, 60] }, D7: { b: 38, n: [60, 62, 66, 69], p: [54, 57, 60] },
    // Saddle Up!, in D (G as above; Cx the surprise chord)
    D: { b: 38, n: [62, 66, 69, 74], p: [54, 57, 62] }, A: { b: 45, n: [61, 64, 69, 73], p: [52, 57, 61] }, A7: { b: 45, n: [61, 64, 67, 69], p: [55, 57, 61] },
    Bm: { b: 47, n: [62, 66, 71, 74], p: [54, 59, 62] }, E7: { b: 40, n: [62, 64, 68, 71], p: [56, 59, 62] }, Em7: { b: 40, n: [62, 64, 67, 71], p: [55, 59, 62] },
    Fsm: { b: 42, n: [61, 66, 69, 73], p: [54, 57, 61] }, Cx: { b: 36, n: [60, 64, 67, 72], p: [55, 60, 64] },
};
const two = (list) => list.map((c) => (Array.isArray(c) ? c : [c, c]));
// the tunes, in sixteenths: [sixteenth, note, sixteenths long]
// the town's cell (D E G, B A G), its answer coming down, the answer that ends a phrase, the cell from the minor
const T0 = [[0, 74, 2], [2, 76, 2], [4, 79, 4], [8, 83, 2], [10, 81, 2], [12, 79, 4]];
const T1 = [[0, 81, 6], [6, 79, 2], [8, 77, 2], [10, 76, 2], [12, 72, 4]];
const T3 = [[0, 81, 4], [4, 79, 2], [6, 76, 2], [8, 74, 8]];
const T4 = [[0, 71, 2], [2, 72, 2], [4, 76, 4], [8, 79, 2], [10, 77, 2], [12, 76, 4]];
// the same cell at a gallop (E F# A, C# B A), its answers
const R0 = [[0, 76, 3], [3, 78, 1], [4, 81, 4], [8, 85, 3], [11, 83, 1], [12, 81, 4]];
const R1 = [[0, 83, 3], [3, 81, 1], [4, 79, 2], [6, 78, 2], [8, 74, 4], [12, 78, 2], [14, 81, 2]];
const R3 = [[0, 81, 3], [3, 83, 1], [4, 85, 4], [8, 83, 2], [10, 81, 2], [12, 76, 4]];
const R4 = [[0, 73, 3], [3, 74, 1], [4, 78, 4], [8, 81, 3], [11, 79, 1], [12, 78, 4]];
const R5 = [[0, 79, 3], [3, 81, 1], [4, 83, 4], [8, 86, 4], [12, 83, 4]];
const SONGS = {
    // the town: "Morning in Paw Haven" (0 by day, 1 by night)
    town: {
        name: 'town', bpm: 96, bars: 24, swing: 0.2, ks: [0, 1], trim: [1, 0.92],
        harm: two([
            'C', 'F', 'C', 'G', 'Am', 'F', 'D7', 'G7',
            'C', 'F', 'C', 'G', 'Am', 'F', ['Dm7', 'G7'], ['C', 'C7'],
            'F', 'G', 'Em', 'Am', 'F', 'Ce', 'Dm7', 'G7',
        ]),
        lead: [
            T0, T1, T0, T3, T4, [[0, 77, 6], [6, 81, 2], [8, 84, 4], [12, 81, 4]], [[0, 78, 2], [2, 81, 2], [4, 84, 4], [8, 83, 2], [10, 81, 2], [12, 78, 4]], [[0, 79, 6], [6, 77, 2], [8, 74, 4], [12, 71, 4]],
            T0, T1, T0, T3, T4, [[0, 77, 6], [6, 81, 2], [8, 84, 4], [12, 86, 4]], [[0, 84, 4], [4, 81, 2], [6, 77, 2], [8, 83, 2], [10, 81, 2], [12, 79, 2], [14, 74, 2]], [[0, 76, 2], [2, 72, 10]],
            [[0, 81, 8], [8, 84, 4], [12, 81, 4]], [[0, 83, 6], [6, 81, 2], [8, 79, 8]], [[0, 79, 8], [8, 83, 4], [12, 79, 4]], [[0, 81, 6], [6, 79, 2], [8, 76, 8]],
            [[0, 77, 4], [4, 81, 4], [8, 84, 8]], [[0, 86, 6], [6, 84, 2], [8, 79, 8]], [[0, 77, 4], [4, 81, 4], [8, 84, 4], [12, 81, 4]], [[0, 83, 4], [4, 81, 4], [8, 79, 6]],
        ],
    },
    // riding, the Clover Run, Zoomies: "Saddle Up!" (0 an easy ride, 1 a race, 2 Zoomies)
    ride: {
        name: 'ride', bpm: 132, bars: 24, swing: 0, ks: [0, 1, 2], trim: [1, 1, 1],
        harm: two([
            'D', 'G', 'D', 'A', 'Bm', 'G', 'E7', 'A7',
            'D', 'G', 'D', 'A', 'Bm', 'G', ['Em7', 'A7'], 'D',
            'G', 'A', 'Fsm', 'Bm', 'G', 'A', 'Cx', 'A7',
        ]),
        lead: [
            R0, R1, R0, R3, R4, R5, [[0, 80, 3], [3, 83, 1], [4, 86, 4], [8, 83, 2], [10, 80, 2], [12, 83, 4]], [[0, 85, 4], [4, 83, 2], [6, 81, 2], [8, 79, 4], [12, 81, 4]],
            R0, R1, R0, R3, R4, R5, [[0, 83, 2], [2, 81, 2], [4, 79, 2], [6, 78, 2], [8, 81, 2], [10, 79, 2], [12, 76, 2], [14, 73, 2]], [[0, 74, 6], [10, 74, 2], [12, 78, 2], [14, 81, 2]],
            [[0, 83, 6], [6, 81, 2], [8, 79, 4], [12, 83, 4]], [[0, 85, 6], [6, 83, 2], [8, 81, 8]], [[0, 81, 6], [6, 78, 2], [8, 81, 4], [12, 85, 4]], [[0, 86, 6], [6, 85, 2], [8, 83, 8]],
            [[0, 79, 2], [2, 81, 2], [4, 83, 2], [6, 86, 2], [8, 83, 4], [12, 86, 4]], [[0, 85, 2], [2, 83, 2], [4, 81, 2], [6, 85, 2], [8, 88, 8]], [[0, 88, 4], [4, 84, 4], [8, 79, 4], [12, 84, 4]], [[0, 85, 4], [4, 83, 2], [6, 81, 2], [8, 76, 4]],
        ],
    },
};
for (const k in SONGS) SONGS[k].steps = SONGS[k].bars * 16;
// what the game asks for: the town ('plaza' is its old name), or the ride ('run' and 'climb' its old names) and its mood
const MODES = { town: ['town'], plaza: ['town'], ride: ['ride', 0], race: ['ride', 1], zoomies: ['ride', 2], run: ['ride'], climb: ['ride'] };
let song = SONGS.town, songNext = SONGS.town, STEP = 60 / song.bpm / 4;
// 'town' (also 'plaza'), or 'ride' / 'race' / 'zoomies' (the ride's song at mood 0 / 1 / 2; 'run' is the ride as its mood stands):
// the song changes on the next beat
export function setMusicMode(name) { const m = MODES[name]; if (!m) return; songNext = SONGS[m[0]]; if (m[1] !== undefined) intensity = m[1]; }
function playStep(B, s, t) {
    const bar = Math.floor(s / 16) % B.song.bars, i = s % 16;
    if (B.song === SONGS.town) townStep(B, bar, i, t); else rideStep(B, bar, i, t);
}
// a player's touch: each note a few ms late and a little louder or softer, the same every time round the loop
const hum = (bar, i, j) => { let h = (bar * 73 + i * 151 + j * 199 + 17) | 0; h = (h ^ (h >>> 5)) * 1103515245 | 0; return ((h >>> 8) & 1023) / 1023; };
// the bass's other note: the fifth, where it sits best
const fifth = (b) => (b + 7 <= 48 ? b + 7 : b - 5);
// the tune's note on an instrument: a whistle is held for its length, the others ring on a little past it
function lead(B, inst, n, len, t, g, pan, wet, echo) {
    const secs = len * B.step;
    voice(B, inst === 'whistle' ? kit(B, 'whistle', n, Math.max(0.12, secs * 0.9)) : kit(B, inst, n, Math.min(2.4, Math.max(0.7, secs * 2.4))), t, g, pan, wet, echo);
}
// the ukulele strummed: down (its four strings low to high, a few ms apart) or up (the top three, high to low, lighter)
function strum(B, ch, t, g, up, pan) {
    const n = ch.n;
    if (up) for (let j = 0; j < 3; j++) voice(B, kit(B, 'uke', n[3 - j], 0.6), t + j * 0.009, g * (1 - j * 0.2), pan, 0.2);
    else for (let j = 0; j < 4; j++) voice(B, kit(B, 'uke', n[j], 0.9), t + j * 0.013, g * (j ? 0.84 : 1), pan, 0.2);
}
// the island strum: where in the bar (sixteenths) the strokes fall, down (+) or up (-), how hard
const STRUM = { 0: 1, 4: 0.8, 6: -0.7, 10: -0.75, 12: 0.85, 14: -0.7 };
// the picked ukulele: which string on each eighth
const PICK = [0, 2, 1, 3, 0, 2, 3, 1];
// Morning in Paw Haven. By day (0): bars 1-8 the marimba has the tune over the island strum, the bass on one and three, a shaker, a
// soft kick and blocks; 9-16 a whistle takes it, the marimba an octave under; 17-24 the whistle's long notes over a picked
// ukulele, the marimba answering off the beat. By night (1): a kalimba has it all, an octave down, over the picked ukulele, a long
// bass note and the pad; a bell now and then.
function townStep(B, bar, i, t0) {
    const sg = B.song, S = B.step, dark = B.k === 1, sec = bar >> 3, hm = sg.harm[bar], ch = CH[hm[i >> 3]], e = i >> 1;
    // (the off-beat eighths a little late: an easy lilt)
    const t = t0 + ((i & 3) === 2 ? S * sg.swing : (i & 3) === 3 ? S * sg.swing * 0.5 : 0);
    if (i === 0 || (i === 8 && hm[1] !== hm[0])) {
        const len = (i === 0 && hm[1] === hm[0] ? 16 : 8) * S;
        ch.p.forEach((n, j) => voice(B, kit(B, 'pad', n, len), t0, dark ? 0.02 : 0.013, j === 1 ? 0.45 : j === 2 ? -0.45 : 0, 0.5));
    }
    // the tune
    for (const [s0, n, len] of sg.lead[bar]) if (s0 === i) {
        const h = hum(bar, i, 0), tt = t + h * 0.008;
        if (dark) lead(B, 'kalimba', n - 12, len, tt, 0.1 + h * 0.02, 0.15, 0.5, 0.2);
        else if (sec === 0) lead(B, 'marimba', n, len, tt, 0.125 + h * 0.025, 0.2, 0.35, 0.12);
        else { lead(B, 'whistle', n, len, tt, 0.042 + h * 0.006, -0.1, 0.5, 0.15); if (sec === 1) lead(B, 'marimba', n - 12, len, tt, 0.062, 0.25, 0.3); }
    }
    // the ukulele: strummed, or picked (the middle part, the night)
    if (dark || sec === 2) {
        if (i % 2 === 0 && (!dark || (e !== 1 && e !== 5))) { const h = hum(bar, i, 1); voice(B, kit(B, 'uke', ch.n[PICK[e]], 1.3), t + h * 0.006, (e % 2 ? 0.085 : 0.11) * (dark ? 0.9 : 1) + h * 0.015, -0.3, 0.3); }
    } else if (STRUM[i]) { const h = hum(bar, i, 1), a = STRUM[i]; strum(B, ch, t + h * 0.005, (0.095 + h * 0.015) * Math.abs(a), a < 0, -0.3); }
    // the bass
    if (i === 0) voice(B, kit(B, 'ubass', ch.b, S * (dark ? 11 : 6.5)), t0, 0.12);
    else if (i === 8 && (!dark || (bar & 1))) voice(B, kit(B, 'ubass', hm[1] !== hm[0] ? ch.b : fifth(ch.b), S * 5), t0, dark ? 0.065 : 0.095);
    else if (i === 14 && !dark && (bar & 1) && sec < 2) voice(B, kit(B, 'ubass', fifth(ch.b), S * 1.6), t, 0.06);
    if (dark) {
        // a bell as a phrase ends
        if ((bar & 3) === 3 && i === 8) voice(B, kit(B, 'bell', ch.n[3] + 12, 1.6), t, 0.022, 0.4, 0.8);
        if ((bar & 7) === 7 && i === 12) voice(B, kit(B, 'bell', ch.n[1] + 24, 1.4), t, 0.014, -0.4, 0.8);
        return;
    }
    // the marimba answering off the beat (the middle part)
    if (sec === 2 && (i & 3) === 2) voice(B, kit(B, 'marimba', ch.n[[1, 2, 3, 2][i >> 2]] + 12, 0.8), t, 0.036 + hum(bar, i, 2) * 0.008, 0.3, 0.35);
    // the shaker (the off-beats a touch louder, a ghost before two and four), a soft kick, the blocks on two and four
    if (i % 2 === 0) voice(B, kit(B, 'shaker', (i & 3) === 2 ? 1 : 0), t, (i & 3) === 2 ? 0.04 : 0.022, 0.5, 0.15);
    else if (i === 7 || i === 15) voice(B, kit(B, 'shaker', 0), t, 0.014, 0.5, 0.15);
    if (i === 0 || (i === 10 && sec < 2)) voice(B, kit(B, 'kick', 1), t, i ? 0.055 : 0.09);
    if (i === 4 || i === 12) voice(B, kit(B, 'block', i === 12 ? 1 : 0), t, 0.045, -0.35, 0.2);
    // into the next part: a little run up the bells
    if ((bar & 7) === 7 && i >= 8 && i % 2 === 0) voice(B, kit(B, 'bell', ch.n[(i - 8) >> 1] + 12, 1.2), t, 0.016, 0.4, 0.8);
}
// Saddle Up! An easy ride (0): the marimba has the tune over the strum, the bass on one and three, blocks clip-clopping, a shaker;
// the whistle only from the second time round. A race (1): a kick and a brush, the strum at a gallop ("dum, da-da"), the bass on
// every beat, the whistle with the marimba, a fill of hand drums into each part. Zoomies (2): claps, sixteenths on the shaker,
// bells on the tune, a busier kick and bass.
function rideStep(B, bar, i, t) {
    const sg = B.song, S = B.step, k = B.k, sec = bar >> 3, hm = sg.harm[bar], ch = CH[hm[i >> 3]], beat = i >> 2, turn = (bar & 7) === 7;
    if (i === 0 || (i === 8 && hm[1] !== hm[0])) {
        const len = (i === 0 && hm[1] === hm[0] ? 16 : 8) * S;
        ch.p.forEach((n, j) => voice(B, kit(B, 'pad', n, len), t, 0.012, j === 1 ? 0.45 : j === 2 ? -0.45 : 0, 0.5));
    }
    // the tune
    for (const [s0, n, len] of sg.lead[bar]) if (s0 === i) {
        const h = hum(bar, i, 3), tt = t + h * 0.006;
        if (sec === 0) { lead(B, 'marimba', n, len, tt, 0.125 + h * 0.025, 0.2, 0.3, 0.12); if (k) lead(B, 'whistle', n, len, tt, 0.03, -0.1, 0.45, 0.12); }
        else if (sec === 1) { lead(B, 'whistle', n, len, tt, (k ? 0.044 : 0.036) + h * 0.006, -0.1, 0.45, 0.15); lead(B, 'marimba', k ? n - 12 : n, len, tt, k ? 0.07 : 0.09, 0.25, 0.3); }
        else { lead(B, 'whistle', n, len, tt, 0.046 + h * 0.006, -0.1, 0.5, 0.15); if (k) lead(B, 'marimba', n - 12, len, tt, 0.055, 0.25, 0.3); }
        if (k === 2 && len >= 2) voice(B, kit(B, 'bell', n, 1.0), tt, 0.014, 0.4, 0.7);
    }
    // the strum: down on the beat, up on the "and"; at a gallop one more just before the next beat
    if ((i & 3) === 0) strum(B, ch, t + hum(bar, i, 4) * 0.004, (beat % 2 ? 0.08 : 0.095) + hum(bar, i, 5) * 0.01, false, -0.3);
    else if ((i & 3) === 2) strum(B, ch, t, 0.062, true, -0.3);
    else if ((i & 3) === 3 && (k ? true : (i & 7) === 7)) strum(B, ch, t, k ? 0.055 : 0.045, true, -0.3);
    // the marimba picking the chord off the beat (the middle part)
    if (sec === 2 && (i & 3) === 2) voice(B, kit(B, 'marimba', ch.n[[1, 2, 3, 2][beat]] + 12, 0.6), t, 0.034, 0.3, 0.3);
    // the bass: one and three; on every beat once it's a race; a push into the next bar at full tilt
    if (k === 0) { if (i === 0 || i === 8) voice(B, kit(B, 'ubass', i && hm[1] === hm[0] ? fifth(ch.b) : ch.b, S * 5), t, i ? 0.095 : 0.12); }
    else if ((i & 3) === 0) voice(B, kit(B, 'ubass', beat % 2 ? fifth(ch.b) : beat === 2 && k === 2 && ch.b <= 40 ? ch.b + 12 : ch.b, S * 3.2), t, beat ? 0.095 : 0.12);
    else if (k === 2 && i === 14) voice(B, kit(B, 'ubass', ch.b, S * 1.5), t, 0.07);
    // the blocks clip-clopping on the "and"s, the shaker
    if ((i & 3) === 2) voice(B, kit(B, 'block', beat % 2), t, 0.04, beat % 2 ? 0.4 : -0.4, 0.2);
    if (i % 2 === 0) voice(B, kit(B, 'shaker', (i & 3) === 2 ? 1 : 0), t, (i & 3) === 2 ? 0.034 : 0.02, 0.5, 0.12);
    else if (k === 2) voice(B, kit(B, 'shaker', 0), t, 0.014, 0.5, 0.12);
    if (!k) { if (i === 0 || i === 8) voice(B, kit(B, 'kick', 1), t, 0.07); return; }
    // the drums: a kick on one and three (a push before each at full tilt), a brush on two and four, claps with it at full tilt
    if (i === 0 || i === 8) voice(B, kit(B, 'kick', 0), t, 0.095);
    else if (k === 2 && (i === 6 || i === 14)) voice(B, kit(B, 'kick', 1), t, 0.05);
    const fill = turn && i >= (sec === 2 ? 12 : 14);
    if (fill) voice(B, kit(B, 'tom', 2 - Math.min(2, i - (sec === 2 ? 12 : 13))), t, 0.07 + (i - 12) * 0.01, (i & 1) ? 0.3 : -0.3, 0.25);
    else if (i === 4 || i === 12) { voice(B, kit(B, 'brush', 1), t, 0.065, 0.2, 0.25); if (k === 2) voice(B, kit(B, 'clap', 0), t, 0.034, -0.2, 0.3); }
    else if ((i & 3) === 2) voice(B, kit(B, 'brush', 0), t, 0.02, 0.2, 0.25);
}

// ----- the songs as loops -----
// Every part of a song comes round again after its 24 bars, so each song is rendered once per mood (in the background, an
// OfflineAudioContext) into a loop, and the loops play from buffers, in step, crossfading as the mood changes (day and night; the
// ride's three). Played live, a note at a time, a song builds a hundred-odd audio nodes a second: a few percent of every frame on a
// weak laptop's main thread, and the audio thread's work on top.
// The loops don't need the page's AudioContext (or a click), so they can all be made behind the loading screen (prerenderMusic).
// A song with no loop yet waits in silence for its first, unless live music is allowed (then it's played note by note until then).
const LOOP_RATE = 24000, CHUNK = 32, TAIL = 3, CEIL = 0.8;
// (a sixteenth is a whole number of samples at the loops' rate, so a loop is exactly its bars long)
const stepOf = (sg) => Math.round(60 / sg.bpm / 4 * LOOP_RATE) / LOOP_RATE;
const loops = { town: null, ride: null };
let player = null;     // the loops playing: { song, srcs, gains, k (the one heard), t0 (faded in by), at, off (started at, how far in) }
let liveBand = null, liveAt = 0;
// where the town's song picks up when you come back to it (a sixteenth): its next part, not the top again
let townAt = 0;
// the loop wanted now: the town's by day or night, the ride's by its mood
const wantK = () => (song === SONGS.town ? (night ? 1 : 0) : intensity);
function scheduler() {
    while (nextTime < ctx.currentTime + 0.2) {
        // a change of song, on the beat (the next one waits until it has a loop, unless it may be played live: the one playing carries on)
        if (seqStep % 4 === 0 && song !== songNext && (liveMusic || loops[songNext.name])) {
            if (song === SONGS.town) townAt = ((Math.floor((seqStep % song.steps) / 128) + 1) * 128) % song.steps;
            song = songNext; STEP = stepOf(song); seqStep = song === SONGS.town ? townAt : 0;
            if (player) stopPlayer(nextTime, 0.12);
        }
        const L = loops[song.name];
        // more of this song's loops ready since it started: they join in, in step, at the bar line
        if (player && L && L.length > player.srcs.length && seqStep % 16 === 0) growPlayer(nextTime);
        if (!player && L && seqStep % 16 === 0) startPlayer(nextTime, (seqStep % song.steps) * STEP);
        // (live notes only for moments still to come: a scheduler catching up after a stall skips what it missed)
        if (!player && liveMusic && nextTime > ctx.currentTime - 0.05) {
            if (!liveBand) liveBand = makeBand(ctx, musicBus, STEP, makeIR(ctx, 1.6, 2.8, 5000));
            if (liveBand.song !== song) { liveBand.song = song; liveBand.step = STEP; liveBand.dl.delayTime.value = STEP * 3; }
            liveBand.k = Math.min(wantK(), song.ks.length - 1);
            liveBand.bus.gain.value = song.trim[liveBand.k];
            playStep(liveBand, seqStep % song.steps, nextTime);
            liveAt = nextTime;
        }
        nextTime += STEP;
        seqStep++;
    }
    // the live band let go (its room, its echo, its notes) once a loop has had the song for a while
    if (liveBand && player && ctx.currentTime - liveAt > 8) {
        liveBand.bus.disconnect(); liveBand = null;
        for (const key of [...kitCache.keys()]) if (!key.endsWith('@' + LOOP_RATE)) kitCache.delete(key);
    }
    if (player && ctx.currentTime >= player.t0) {
        const k = Math.min(wantK(), player.gains.length - 1);
        // (dusk and dawn come slowly; the ride's mood turns in a moment)
        if (k !== player.k) { player.k = k; const tau = player.song === SONGS.town ? 1.2 : 0.15; player.gains.forEach((g, i) => g.gain.setTargetAtTime(i === k ? 1 : 0, ctx.currentTime, tau)); }
    }
}
function loopSource(buf, t, offset, gain) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.loop = true;
    if (gain) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); } else g.gain.value = 0;
    src.connect(g).connect(musicBus);
    src.start(t, offset % buf.duration);
    return [src, g];
}
// (a scheduler that was held up asks for a moment already gone: the loops start now, that much further in, so they're where the
// song is; loops that join later are placed by the player's own clock, sample for sample with the ones playing)
function startPlayer(t, offset) {
    const now = ctx.currentTime;
    if (t < now) { offset += now - t; t = now; }
    const L = loops[song.name], k = Math.min(wantK(), L.length - 1), srcs = [], gains = [];
    L.forEach((buf, i) => { const [src, g] = loopSource(buf, t, offset, i === k ? 1 : 0); srcs.push(src); gains.push(g); });
    player = { song, srcs, gains, k, t0: t + 0.04, at: t, off: offset };
}
function growPlayer(t) {
    const L = loops[song.name];
    t = Math.max(t, ctx.currentTime);
    for (let i = player.srcs.length; i < L.length; i++) { const [src, g] = loopSource(L[i], t, player.off + (t - player.at), 0); player.srcs.push(src); player.gains.push(g); }
}
function stopPlayer(t, fade) {
    for (const g of player.gains) {
        if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t); else { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); }
        g.gain.linearRampToValueAtTime(0, t + fade);
    }
    for (const src of player.srcs) src.stop(t + fade + 0.02);
    player = null;
}
// the idle time left before the next frame; a game using all of every frame (a weak laptop) has none,
// so then a short slice every tenth of a second
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback((d) => r(d), { timeout: 100 }) : setTimeout(() => r(null), 50)));
// behind the loading screen the loops get big slices (nothing else is drawing yet); in play, idle moments only
let loadingFast = false;
// (on Low, what the loading screen didn't finish waits for the first 20 s of play: a player's first moments stay smooth)
let holdUntil = 0;
const slice = () => (loadingFast ? new Promise((r) => setTimeout(() => r({ fast: true }), 0)) : performance.now() < holdUntil ? new Promise((r) => setTimeout(r, holdUntil - performance.now())).then(idle) : idle());
// One song in one mood, rendered two bars at a time: a renderer's work grows with the notes it holds times the audio it makes, so
// twelve short renders are several times quicker than one long one (and up to three run side by side behind the loading screen).
// Each is given three seconds more for its last notes, the room and the echoes to ring out, and is added in where it belongs:
// what rings past the end of the loop comes round to its start, so the loop goes round without a seam. (The band is all gains,
// pans, a room and an echo: the parts add up to exactly what one long render would give.)
// The notes are laid out a few at a time (each instrument's notes synthesised as they're first needed). The finished loop is
// checked (a sample that isn't a number throws it away) and held under a ceiling.
// QA: how long each loop took (the notes laid out on the main thread, in ms; its slices; the audio rendering; start to finish)
const loopStats = [];
async function renderLoop(sg, k, only) {
    const w0 = performance.now(); let js = 0, slices = 0, render = 0;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const step = stepOf(sg), spp = Math.round(step * LOOP_RATE), len = sg.steps * spp, tail = Math.round(TAIL * LOOP_RATE), fade = Math.round(0.05 * LOOP_RATE);
    let loop;
    try { loop = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: LOOP_RATE }); } catch (e) { loop = new OAC(2, 1, LOOP_RATE).createBuffer(2, len, LOOP_RATE); }
    const dst = [loop.getChannelData(0), loop.getChannelData(1)];
    const add = (out, at) => {
        for (let c = 0; c < 2; c++) { const x = out.getChannelData(c), d = dst[c], n = x.length; for (let i = 0, j = at % len; i < n; i++) { d[j] += i > n - fade ? x[i] * (n - i) / fade : x[i]; if (++j === len) j = 0; } }
    };
    const jobs = [];
    for (let c0 = 0; c0 < sg.steps; c0 += CHUNK) {
        const n = Math.min(CHUNK, sg.steps - c0), oc = new OAC(2, n * spp + tail, LOOP_RATE);
        const B = makeBand(oc, oc.destination, step, loopIR || (loopIR = makeIR(oc, 1.6, 2.8, 5000)));
        B.song = sg; B.k = k; B.only = only; B.bus.gain.value = sg.trim[k];
        for (let s = 0; s < n;) {
            const d = await slice(), until = performance.now() + (d && d.fast ? 12 : d && !d.didTimeout && d.timeRemaining ? Math.min(6, Math.max(1, d.timeRemaining() - 1)) : 2);
            const j0 = performance.now(); slices++;
            do { playStep(B, c0 + s, s * step); s++; } while (s < n && performance.now() < until);
            js += performance.now() - j0;
        }
        const r0 = performance.now();
        jobs.push(oc.startRendering().then((out) => { render += performance.now() - r0; add(out, c0 * spp); }));
        // (in play, and on a weak device, one at a time: the cores are the game's)
        if (jobs.length >= (loadingFast && loopsMax > 1 ? 3 : 1)) { await Promise.all(jobs); jobs.length = 0; }
    }
    await Promise.all(jobs);
    let pk = 0, bad = 0;
    for (let c = 0; c < 2; c++) {
        await slice();
        const x = dst[c];
        for (let i = 0; i < x.length; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (!(v <= 8)) bad++; else if (v > pk) pk = v; }
    }
    if (bad) throw new Error('loop ' + sg.name + ':' + k + ': ' + bad + ' bad samples');
    if (pk > CEIL) for (let c = 0; c < 2; c++) { await slice(); const x = dst[c], g = CEIL / pk; for (let i = 0; i < x.length; i++) x[i] *= g; }
    loopStats.push({ song: sg.name, k, js: Math.round(js), slices, render: Math.round(render), wall: Math.round(performance.now() - w0), peak: +pk.toFixed(3) });
    return loop;
}
let loopsStarted = false, loopsBusy = false, loopsFailed = false, firstLoops = null, firstDone = null;
// on Low only the first loop of each song is made (the town by day, the easy ride): the others are megabytes more, and seconds of
// synthesis in a weak device's idle moments (each song keeps one mood instead). Raised again later, the rest are made then.
let loopsMax = 9;
export function musicLite(on) { loopsMax = on ? 1 : 9; if (!on && loopsStarted && !loopsBusy && !loopsFailed && nextLoop()) renderPass(); }
// may a song with no loop yet be played note by note until it has one? (Not on a slow device: it waits in silence.) Off until asked.
let liveMusic = false;
export function allowLiveMusic(on) { liveMusic = !!on; }
// each instrument's synthesis run once first on a throwaway note, a slice each, so its code is warmed up (compiled) before the
// loops need it
async function warmKit() { for (const name of Object.keys(SYN)) { await slice(); SYN[name](72, LOOP_RATE, 0.05); } }
// the next loop to make: the first of the song playing now, then the other song's, then the rest (a song plays as soon as it has
// one: the music starts several times sooner than waiting for all of them)
function nextLoop() {
    const order = song.name === 'ride' ? ['ride', 'town'] : ['town', 'ride'];
    for (let i = 0; i < 3 && i < loopsMax; i++) for (const name of order) if (i < SONGS[name].ks.length && (!loops[name] || loops[name].length <= i)) return [name, i];
    return null;
}
async function renderPass() {
    if (loopsBusy) return;
    loopsBusy = true;
    try {
        await warmKit();
        for (let nx = nextLoop(); nx; nx = nextLoop()) {
            const buf = await renderLoop(SONGS[nx[0]], nx[1]);
            (loops[nx[0]] || (loops[nx[0]] = [])).push(buf);
            if (loops.town && loops.ride) firstDone(true);
        }
    } catch (e) { loopsFailed = true; console.warn('[music] loops', e); }
    firstDone(!!(loops.town && loops.ride));
    // the notes synthesised for the loops aren't needed again
    for (const key of [...kitCache.keys()]) if (key.endsWith('@' + LOOP_RATE)) kitCache.delete(key);
    loopsBusy = false;
}
function renderLoops() {
    if (loopsStarted) return firstLoops;
    loopsStarted = true;
    if (!(window.OfflineAudioContext || window.webkitOfflineAudioContext)) { loopsFailed = true; return (firstLoops = Promise.resolve(false)); }
    firstLoops = new Promise((r) => { firstDone = r; });
    renderPass();
    return firstLoops;
}
let wantMusic = false;
export function startMusic() {
    wantMusic = true;
    if (!ctx || musicOn) return;
    musicOn = true;
    STEP = stepOf(song);
    seqStep = song === SONGS.town ? townAt : 0; nextTime = ctx.currentTime + 0.1;
    schedTimer = setInterval(scheduler, 30);
    // (what's left of the loops is made in idle moments from here on)
    loadingFast = false;
    holdUntil = performance.now() + (loopsMax === 1 ? 20000 : 0);
    if (!loopsStarted) setTimeout(renderLoops, 5000);
}
// while the game loads: the songs' loops start rendering now, in big slices, so the music never has to be played note by note.
// It needs no AudioContext and no click. Returns a promise: true once both songs have their first loop (false: no loops here).
export function prerenderMusic() { if (!loopsStarted) loadingFast = true; return renderLoops(); }
export function stopMusic() { wantMusic = false; if (!musicOn) return; musicOn = false; clearInterval(schedTimer); if (player) stopPlayer(ctx.currentTime, 0.25); }


// =====================================================================================
// The sounds heard again and again (steps, paws, voices...): key, gain, rate (pitch), pan -1..1, delay (s).
// (Any effect's name works here too: playAsmr('coin', 0.5, 1.2) is a quiet, higher coin.)
// =====================================================================================
let voices = 0;
const MAX_VOICES = 22;
export function playAsmr(key, gain, rate, pan, delay) {
    if (!ctx || ctx.state !== 'running' || settings.off || (settings.asmr ?? 1) <= 0 || voices >= MAX_VOICES) return;
    key = soundName(key);
    const b = asmrBuffer(ctx, key) || fxBuffer(ctx, key);
    if (!b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate || 1;
    const g = ctx.createGain();
    g.gain.value = gain ?? 1;
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
    src.connect(g);
    out.connect(asmrBus);
    voices++;
    src.onended = () => { voices--; src.disconnect(); g.disconnect(); if (out !== g) out.disconnect(); };
    src.start(ctx.currentTime + 0.003 + (delay || 0));
}
// A pet's happy voice, picked by the animal: sp is a species from the game's data ({ size, plan }), its size alone (a number: a
// dog is 1), or 'small' | 'medium' | 'big' | 'bird' (anything else: the squeak that suits any animal). A bigger animal of a kind
// is a little deeper; stage (0 Baby .. 3 Grown) makes a young one squeak higher.
const BIRDS = { duck: 1, owl: 1, penguin: 1, chick: 1, bird: 1, parrot: 1, hen: 1 };
const KINDS = { small: 'yipSmall', medium: 'yipMid', mid: 'yipMid', big: 'yipBig', bird: 'chirp' };
const YOUNG = [1.26, 1.15, 1.06, 1];
export function petKind(sp) {
    if (typeof sp === 'string') return KINDS[sp] || 'yip';
    if (sp && typeof sp === 'object') { if (BIRDS[sp.plan] || BIRDS[sp.id]) return 'chirp'; sp = sp.size; }
    return typeof sp !== 'number' || !(sp > 0) ? 'yip' : sp < 0.92 ? 'yipSmall' : sp < 1.17 ? 'yipMid' : 'yipBig';
}
export function petVoice(sp, gain, pan, stage) {
    const key = petKind(sp), size = sp && typeof sp === 'object' ? sp.size : typeof sp === 'number' ? sp : 0;
    const mid = key === 'yipSmall' ? 0.86 : key === 'yipBig' ? 1.28 : 1;
    playAsmr(key, (gain ?? 1) * 0.6, (size > 0 ? Math.pow(mid / size, 0.6) : 1) * (YOUNG[stage ?? 3] || 1) * (0.96 + Math.random() * 0.08), pan);
}

// =====================================================================================
// Sound effects (sfx(name, arg)): each one made once into a buffer (asmr.js, while loading), played as a buffer source and a gain,
// some of it ringing on in the room. arg: 'grow' takes the stage reached (1 Junior, 2 Teen, 3 Grown), 'medal' the medal (0 gold,
// 1 silver, 2 bronze, 3 just finished); 'ring' and 'coin' climb the scale with it (the ring's number, the coins in a row).
// (Any bank sound's name works here too, at a sensible level: sfx('splash'), sfx('yip').)
// =====================================================================================
let fxVoices = 0;
const MAX_FX = 12;
const SCALE = [0, 2, 4, 7, 9, 12];
const FX_PICK = { grow: (a) => 'grow' + Math.max(1, Math.min(3, (a | 0) || 1)), medal: (a) => ['gold', 'silver', 'bronze', 'finish'][a | 0] || 'finish' };
const FX_RATE = { ring: (n) => Math.pow(2, SCALE[Math.abs(n | 0) % 6] / 12), coin: (n) => Math.pow(2, SCALE[Math.max(0, Math.min(5, (n | 0) - 1))] / 12) };
export function sfx(name, arg) {
    // (a sound asked for while the tab's away would wait, and play with all the others when it's back)
    if (!ctx || ctx.state !== 'running' || settings.off || settings.sfx <= 0 || fxVoices >= MAX_FX) return;
    if (FX_PICK[name]) name = FX_PICK[name](arg);
    name = soundName(name);
    let b = fxBuffer(ctx, name), gain = 1;
    if (!b) { b = asmrBuffer(ctx, name); if (!b) return; gain = bankGain(name); }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; g.gain.value = gain;
    if (FX_RATE[name] && arg !== undefined) src.playbackRate.value = FX_RATE[name](arg);
    src.connect(g).connect(sfxBus);
    if (fxWet(name)) g.connect(fxSend);
    fxVoices++;
    src.onended = () => { fxVoices--; src.disconnect(); g.disconnect(); };
    src.start(ctx.currentTime + 0.005);
}
