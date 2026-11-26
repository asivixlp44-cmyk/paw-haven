// The music and the sounds, checked headlessly on the audio bench (client/dev-audio.html): both songs rendered into loops (their
// length, peak, loudness, brightness, no clipping, no samples that aren't numbers), every sound made and played without an error,
// the songs switched, the mixer's settings, an ad break's silence. Needs no game server: its own Vite on a free port.
// node tests/look-audio.mjs
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on('error', rej); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
process.env.VITE_PORT = String(await freePort());
const { startVite, stopAll, launch, open, sleep, qa, ROOT, VITE_PORT } = await import('./lib.mjs');

let failed = 0;
const check = (ok, what, more) => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (more !== undefined ? '  (' + more + ')' : '')); if (!ok) failed++; };
const pad = (v, n) => String(v).padEnd(n);
const waitFor = async (page, fn, secs, ...args) => { for (let i = 0; i < secs * 5; i++) { if (await qa(page, fn, ...args)) return true; await sleep(200); } return false; };
const dbg = (page) => qa(page, () => { const d = window.__audio.A.audioDebug(); return { state: d.state, song: d.song, player: d.player, live: d.live, peak: d.peak, loops: d.loops, voices: d.voices, musicOn: d.musicOn }; });

await startVite();
console.log('vite on', VITE_PORT);
const b = await launch();
try {
    // ===== 1. as the game loads it: the sounds from the worker, the music rendered ahead with no AudioContext =====
    const page = await open(b, 'http://localhost:5761/dev-audio.html', { w: 1100, h: 800 });
    const boot = await qa(page, () => window.__audio.ready);
    console.log('boot', JSON.stringify(boot));
    check(boot.how === 'worker', 'the sounds came from the worker', boot.how + ', ' + boot.soundsMs + ' ms');
    check(boot.first === true, 'both songs had a loop before any AudioContext or click', boot.firstLoopsMs + ' ms after the page started');
    check((await dbg(page)).state == null, 'no AudioContext was needed for that');
    check(await waitFor(page, () => window.__audio.A.loopLevels().length >= window.__audio.wantLoops(), 180), 'every loop rendered');
    const mu = await qa(page, () => window.__audio.A.loopLevels());
    console.log('\n  loop      secs    peak   rms     mid     bright  clip  bad');
    for (const m of mu) console.log('  ' + pad(m.song + ' ' + m.k, 9), pad(m.secs, 7), pad(m.peak, 6), pad(m.rms, 7), pad(m.mid, 7), pad(m.bright, 7), pad(m.clip, 5), m.bad);
    const st = await qa(page, () => window.__audio.A.audioDebug().loopStats);
    for (const s of st) console.log('  made ' + pad(s.song + ' ' + s.k, 8), 'notes laid out in', pad(s.js + ' ms', 8), 'slices', pad(s.slices, 4), 'rendered in', pad(s.render + ' ms', 8), 'raw peak', s.peak);
    check(mu.length === 5, 'two loops of the town (day, night), three of the ride (easy, race, Zoomies)', mu.map((m) => m.song + m.k).join(' '));
    check(mu.filter((m) => m.song === 'town').every((m) => Math.abs(m.secs - 60) < 0.05), 'the town: 24 bars at 96 BPM, 60 s');
    check(mu.filter((m) => m.song === 'ride').every((m) => m.secs > 43 && m.secs < 44.5), 'the ride: 24 bars at 132 BPM, about 43.6 s');
    check(mu.every((m) => m.bad === 0), 'no samples that are not numbers');
    check(mu.every((m) => m.clip === 0 && m.peak < 0.9), 'no loop clips (peak under 0.9)', 'highest ' + Math.max(...mu.map((m) => m.peak)));
    check(mu.every((m) => m.rms > 0.03 && m.rms < 0.12), 'a comfortable level (RMS 0.03 to 0.12; the old test allowed 0.01 to 0.2)');
    check(mu.every((m) => m.bright < 0.4), 'warm, not harsh (bright under 0.4)', 'highest ' + Math.max(...mu.map((m) => m.bright)));

    // ----- the sounds, measured -----
    const names = await qa(page, () => window.__audio.S.soundNames());
    const ss = await qa(page, () => window.__audio.S.soundStats());
    console.log('\n  sound      shelf  n  secs   peak   rms');
    for (const s of ss) console.log('  ' + pad(s.name, 10), pad(s.kind, 6), pad(s.n, 2), pad(s.secs, 6), pad(s.peak, 6), pad(s.rms, 7), s.bad ? 'BAD ' + s.bad : '');
    check(ss.length === names.bank.length + names.fx.length, 'every sound was made ahead (nothing left for the first time it plays)', ss.length + ' of ' + (names.bank.length + names.fx.length));
    check(ss.every((s) => s.bad === 0), 'no samples that are not numbers in any sound');
    check(ss.every((s) => s.peak > 0.05 && s.peak <= 0.51), 'every sound is audible and soft (peak 0.05 to 0.5)');
    check(ss.filter((s) => s.kind === 'fx').every((s) => s.peak <= 0.28 && s.secs <= 2.8), 'the effects are short and under the music\'s ceiling (peak 0.28 at most, 2.8 s at most)');

    // ----- the audio running: the music from its loops -----
    await qa(page, () => { const a = window.__audio; a.A.initAudio(); a.A.resumeAudio(); a.A.allowLiveMusic(false); a.A.startMusic(); a.A.setMusicMode('plaza'); });
    check(await waitFor(page, () => window.__audio.A.audioDebug().state === 'running', 10), 'the AudioContext runs');
    check(await waitFor(page, () => window.__audio.A.audioDebug().player === 'town:0', 5), 'the town\'s song plays from its day loop', JSON.stringify(await dbg(page)));
    let pk = 0;
    for (let i = 0; i < 12; i++) { await sleep(150); pk = Math.max(pk, (await dbg(page)).peak); }
    check(pk > 0.01 && pk < 0.9, 'music is coming out, under the ceiling', 'peak at the output ' + pk);

    // ----- every sound function runs -----
    const all = [...names.fx, ...names.bank, ...Object.keys(names.alias)];
    const played = await qa(page, async (all) => {
        const { A } = window.__audio, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = { threw: [], silent: [], n: 0 };
        const drain = async () => { for (let i = 0; i < 100 && (A.audioDebug().voices.fx > 5 || A.audioDebug().voices.asmr > 12); i++) await wait(50); };
        const one = async (what, fn, kind) => { await drain(); const v0 = A.audioDebug().voices[kind]; try { fn(); } catch (e) { out.threw.push(what + ': ' + e.message); } if (A.audioDebug().voices[kind] <= v0) out.silent.push(what); out.n++; await wait(25); };
        for (const n of all) { await one('sfx ' + n, () => A.sfx(n), 'fx'); await one('playAsmr ' + n, () => A.playAsmr(n, 0.3, 1.1, 0.4, 0.01), 'asmr'); }
        for (const a of [undefined, 1, 2, 3]) await one('sfx grow ' + a, () => A.sfx('grow', a), 'fx');
        for (const a of [0, 1, 2, 3, undefined]) await one('sfx medal ' + a, () => A.sfx('medal', a), 'fx');
        for (const a of [0, 1, 5, 6, 23]) await one('sfx ring ' + a, () => A.sfx('ring', a), 'fx');
        for (const a of [1, 2, 6, 40]) await one('sfx coin ' + a, () => A.sfx('coin', a), 'fx');
        for (const sp of [undefined, 'small', 'medium', 'big', 'bird', 0.85, 1, 1.45, { size: 0.8, plan: 'duck' }, { size: 1.25, plan: 'horse' }]) for (const stage of [undefined, 0, 3]) await one('petVoice ' + JSON.stringify(sp) + ' ' + stage, () => A.petVoice(sp, 1, -0.3, stage), 'asmr');
        // names nobody made: quietly nothing
        let quiet = true;
        try { A.sfx('no-such-sound'); A.playAsmr('no-such-sound', 1); A.sfx(); A.setMusicMode('nowhere'); A.petVoice(null); } catch (e) { quiet = false; out.threw.push('unknown: ' + e.message); }
        out.quiet = quiet;
        await wait(3500);
        out.left = A.audioDebug().voices;
        return out;
    }, all);
    check(played.threw.length === 0, 'every sound function runs without throwing', played.n + ' calls' + (played.threw.length ? ': ' + played.threw.join('; ') : ''));
    check(played.silent.length === 0, 'and every one of them started a voice', played.silent.join(', ') || 'none silent');
    check(played.quiet, 'an unknown name is quietly nothing');
    check(played.left.fx === 0 && played.left.asmr === 0, 'no voice is left behind once they end', JSON.stringify(played.left));

    // ----- switching songs, moods, the mixer -----
    const playerIs = (want, secs) => waitFor(page, (w) => window.__audio.A.audioDebug().player === w, secs || 4, want);
    await qa(page, () => window.__audio.A.setMusicMode('ride'));
    check(await playerIs('ride:0'), 'setMusicMode(\'ride\'): the ride\'s song on the next beat, its easy mood');
    await qa(page, () => window.__audio.A.setMusicMode('race'));
    check(await playerIs('ride:1'), 'setMusicMode(\'race\'): the same loop position, the race mood');
    await qa(page, () => window.__audio.A.setMusicMode('zoomies'));
    check(await playerIs('ride:2'), 'setMusicMode(\'zoomies\'): the Zoomies mood');
    await qa(page, () => window.__audio.A.setMusicIntensity(0));
    check(await playerIs('ride:0'), 'setMusicIntensity(0): back to the easy ride');
    await qa(page, () => { window.__audio.A.setMusicIntensity(2); window.__audio.A.setMusicMode('run'); });
    check(await playerIs('ride:2'), 'the old name \'run\' is the ride, its mood as it stands');
    await qa(page, () => window.__audio.A.setMusicMode('plaza'));
    check(await playerIs('town:0'), 'the old name \'plaza\' is the town (by day, whatever the ride\'s mood was)');
    await qa(page, () => window.__audio.A.setMusicNight(true));
    check(await playerIs('town:1'), 'setMusicNight(true): the night variation');
    await qa(page, () => window.__audio.A.setMusicNight(false));
    check(await playerIs('town:0'), 'setMusicNight(false): the day again');
    const mix = await qa(page, async () => {
        const { A } = window.__audio, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
        const peak = async (ms) => { let p = 0; for (let t = 0; t < ms; t += 60) { await wait(60); p = Math.max(p, A.audioDebug().peak); } return p; };
        out.on = await peak(900);
        A.setMusicDuck(true); await wait(700); out.ducked = await peak(900); A.setMusicDuck(false);
        out.musicOff = A.toggleMusic() === false && A.musicMuted(); await wait(600); out.muted = await peak(600);
        out.musicOn = A.toggleMusic() === true && !A.musicMuted();
        out.soundOff = A.toggleSound() === false && A.soundOff(); await wait(600); out.off = await peak(600); A.sfx('coin'); out.offVoices = A.audioDebug().voices.fx;
        out.soundOn = A.toggleSound() === true && !A.soundOff();
        A.setVolume('master', 0); await wait(600); out.master0 = await peak(500); A.setVolume('master', 1);
        A.setVolume('music', 0.5); out.vol = A.getVolumes();
        await wait(500); out.back = await peak(900);
        A.audioAway(true); await wait(400); out.away = A.audioDebug().state; out.awaySus = A.audioSuspended(); A.sfx('coin'); out.awayVoices = A.audioDebug().voices.fx;
        A.resumeAudio(); await wait(200); out.stillAway = A.audioDebug().state;
        A.audioAway(false); await wait(500); out.here = A.audioDebug().state;
        A.stopMusic(); await wait(600); out.stopped = !A.audioDebug().player && !A.audioDebug().musicOn;
        A.startMusic(); await wait(900); out.again = A.audioDebug().player;
        return out;
    });
    console.log('  mixer', JSON.stringify(mix));
    check(mix.on > 0.01 && mix.ducked > 0 && mix.ducked < mix.on, 'setMusicDuck: the music muffled and quieter under a menu', mix.on + ' → ' + mix.ducked);
    check(mix.musicOff && mix.musicOn && mix.muted < 0.003, 'toggleMusic: the music off (and back)', 'peak ' + mix.muted);
    check(mix.soundOff && mix.soundOn && mix.off < 0.003 && mix.offVoices === 0, 'toggleSound: everything off, no sound started (and back)', 'peak ' + mix.off);
    check(mix.master0 < 0.003 && mix.back > 0.01, 'setVolume(\'master\', 0) silences it; back at 1', mix.master0 + ' → ' + mix.back);
    check(mix.away === 'suspended' && mix.awaySus && mix.awayVoices === 0 && mix.stillAway === 'suspended' && mix.here === 'running', 'audioAway(true): suspended for an ad break (a gesture doesn\'t wake it), running again after', mix.away + ' → ' + mix.here);
    check(mix.stopped && /^town:/.test(mix.again), 'stopMusic, then startMusic', mix.again);
    console.log('  errors', JSON.stringify(page.errors));
    check(page.errors.length === 0, 'no errors on the page');
    await page.close();

    // ===== 2. a weak device: the sounds made on the page, nothing rendered ahead; live music allowed until a loop is ready =====
    const p2 = await open(b, 'http://localhost:5761/dev-audio.html?low=1&worker=0&pre=0', { w: 1100, h: 800 });
    const boot2 = await qa(p2, () => window.__audio.ready);
    console.log('\nboot (low, on the page, music not rendered ahead)', JSON.stringify(boot2));
    const ss2 = await qa(p2, () => window.__audio.S.soundStats());
    check(boot2.how === 'page' && ss2.length === names.bank.length + names.fx.length && ss2.every((s) => s.bad === 0), 'buildAsmr makes every sound on the page too (fewer variations)', ss2.reduce((a, s) => a + s.n, 0) + ' buffers against ' + ss.reduce((a, s) => a + s.n, 0));
    await qa(p2, () => { const a = window.__audio; a.A.initAudio(); a.A.resumeAudio(); a.A.allowLiveMusic(true); a.A.startMusic(); });
    await sleep(1500);
    const live = await dbg(p2);
    let pk2 = 0;
    for (let i = 0; i < 10; i++) { await sleep(150); pk2 = Math.max(pk2, (await dbg(p2)).peak); }
    check(live.live && !live.player && pk2 > 0.005, 'allowLiveMusic(true) with no loop yet: the song is played note by note', 'peak ' + pk2);
    await qa(p2, () => window.__audio.A.setMusicMode('race'));
    await sleep(1200);
    check((await dbg(p2)).song === 'ride', 'and the ride\'s song live');
    await qa(p2, () => { window.__audio.A.prerenderMusic(); });
    check(await waitFor(p2, () => /^ride:/.test(window.__audio.A.audioDebug().player), 60), 'once its loop is rendered the loop takes over at a bar line', JSON.stringify(await dbg(p2)));
    check(await waitFor(p2, () => window.__audio.A.loopLevels().length >= 2, 60), 'and the town gets its loop too');
    await sleep(2500);
    const mu2 = await qa(p2, () => window.__audio.A.loopLevels());
    check(mu2.length === 2 && mu2.every((m) => m.k === 0), 'musicLite(true): one loop a song', mu2.map((m) => m.song + m.k).join(' '));
    await qa(p2, () => window.__audio.A.musicLite(false));
    check(await waitFor(p2, () => window.__audio.A.loopLevels().length === 5, 120), 'musicLite(false) later: the rest are rendered in idle moments');
    console.log('  errors', JSON.stringify(p2.errors));
    check(p2.errors.length === 0, 'no errors on the page');
    await p2.close();

    // ----- which voice each animal gets (the game's own list) -----
    try {
        const A = await import(pathToFileURL(path.join(ROOT, 'client', 'src', 'audio.js')).href), C = await import(pathToFileURL(path.join(ROOT, 'shared', 'config.js')).href);
        const by = {};
        for (const sp of C.SPECIES) (by[A.petKind(sp)] || (by[A.petKind(sp)] = [])).push(sp.id);
        console.log('\n  voices by animal:', Object.keys(by).map((k) => k + ': ' + by[k].join(' ')).join(' | '));
    } catch (e) { console.log('  (the animals\' list could not be read here: ' + e.message + ')'); }
} finally { await b.close(); stopAll(); }
console.log(failed ? '\n' + failed + ' FAILED' : '\nall good');
process.exit(failed ? 1 : 0);
