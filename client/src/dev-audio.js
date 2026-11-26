// The audio bench (dev only: dev-audio.html on the Vite dev server; not part of the game's build). Every sound on a button, both
// songs and their moods, the mixer, the loops' measured levels. tests/look-audio.mjs drives it headlessly through window.__audio.
import * as A from './audio.js';
import * as S from './asmr.js';

const q = new URLSearchParams(location.search);
const low = q.get('low') === '1', useWorker = q.get('worker') !== '0', pre = q.get('pre') !== '0';
const $ = (s) => document.querySelector(s);
const pause = () => new Promise((r) => setTimeout(r, 0));

// the sounds: on another thread, as the game's loading screen makes them (or here on the page)
function viaWorker() {
    let w = null;
    try { w = new Worker(new URL('./asmr-worker.js', import.meta.url), { type: 'module' }); } catch (e) { return Promise.resolve(null); }
    return new Promise((done) => {
        let over = false;
        const end = (res) => { if (over) return; over = true; clearTimeout(tm); try { w.terminate(); } catch (e) { /* gone */ } done(res); };
        const tm = setTimeout(() => end(null), 20000);
        w.onmessage = (e) => end(e.data && e.data.bank ? e.data : null);
        w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); end(null); };
        w.postMessage({ low });
    });
}
async function boot() {
    const t0 = performance.now();
    A.musicLite(low);
    // (no AudioContext yet, no click: as behind the loading screen)
    const music = pre ? A.prerenderMusic() : null;
    let how = 'page';
    if (useWorker) { const res = await viaWorker(); if (res) { S.adoptAsmr(res, low); how = 'worker'; } }
    if (how === 'page') await S.buildAsmr(pause, low);
    const soundsMs = Math.round(performance.now() - t0);
    const first = music ? await music : null;
    return { how, low, soundsMs, firstLoopsMs: music ? Math.round(performance.now() - t0) : null, first };
}
const ready = boot();
// every loop this page will make, rendered?
const wantLoops = () => (low ? 2 : 5);
function start() { A.initAudio(); A.resumeAudio(); A.startMusic(); }

// ----- the page -----
const btn = (to, text, fn) => { const b = document.createElement('button'); b.textContent = text; b.onclick = () => fn(b); to.appendChild(b); return b; };
const PETS = [
    ['any animal', undefined], ['small (bunny 0.85)', { size: 0.85, plan: 'bunny' }], ['medium (pup 1)', { size: 1, plan: 'dog' }], ['big (pony 1.25)', { size: 1.25, plan: 'horse' }],
    ['very big (elephant 1.45)', { size: 1.45, plan: 'elephant' }], ['bird (duck 0.8)', { size: 0.8, plan: 'duck' }], ['bird (owl 0.95)', { size: 0.95, plan: 'owl' }],
];
function build() {
    const names = S.soundNames();
    $('#go').onclick = start;
    $('#stop').onclick = () => A.stopMusic();
    for (const [m, text] of [['town', '🏖 town'], ['ride', '🐎 ride (mood 0)'], ['race', '🏁 race (mood 1)'], ['zoomies', '💨 zoomies (mood 2)']]) btn($('#modes'), text, () => { start(); A.setMusicMode(m); });
    let dark = false, duck = false;
    btn($('#moods'), '🌙 night', (b) => { dark = !dark; A.setMusicNight(dark); b.classList.toggle('on', dark); });
    btn($('#moods'), '📋 a menu open (duck)', (b) => { duck = !duck; A.setMusicDuck(duck); b.classList.toggle('on', duck); });
    btn($('#moods'), '🎵 music on / off', (b) => b.classList.toggle('on', !A.toggleMusic()));
    btn($('#moods'), '🔊 sound on / off', (b) => b.classList.toggle('on', !A.toggleSound()));
    btn($('#moods'), '⏸ away (an ad break)', (b) => { const on = !b.classList.contains('on'); A.audioAway(on); b.classList.toggle('on', on); });
    const v = A.getVolumes();
    for (const k of ['master', 'music', 'sfx', 'asmr']) { const el = $('#v-' + k); el.value = v[k]; el.oninput = () => A.setVolume(k, +el.value); }
    for (const [text, sp] of PETS) for (const stage of [0, 3]) btn($('#pets'), text + (stage ? '' : ', a baby') + ' → ' + A.petKind(sp), () => { start(); A.petVoice(sp, 1, 0, stage); });
    for (const n of names.fx) btn($('#fx'), n, () => { start(); A.sfx(n); });
    for (const [n, list] of [['grow', [1, 2, 3]], ['medal', [0, 1, 2, 3]], ['ring', [0, 1, 2, 3, 4, 5]], ['coin', [1, 2, 3, 4, 5, 6]]]) for (const a of list) btn($('#fx'), n + ', ' + a, () => { start(); A.sfx(n, a); });
    for (const n of names.bank) btn($('#bank'), n, () => { start(); A.playAsmr(n, S.bankGain(n), 0.95 + Math.random() * 0.1, 0); });
    for (const n of Object.keys(names.alias)) btn($('#alias'), n + ' → ' + names.alias[n], () => { start(); A.sfx(n); });
}
function show() {
    const d = A.audioDebug(), L = A.loopLevels();
    $('#status').textContent = 'context: ' + (d.state || 'not started') + '   song: ' + d.song + (d.next !== d.song ? ' → ' + d.next : '') + '   playing: ' + (d.player || (d.live ? 'live' : '-')) + '   mood: ' + d.intensity + (d.night ? '   night' : '') +
        '   loops: town ' + d.loops.town + ', ride ' + d.loops.ride + '   peak: ' + d.peak + '   voices: ' + d.voices.fx + ' fx, ' + d.voices.asmr + ' bank';
    if (L.length !== show.n) {
        show.n = L.length;
        $('#loops').innerHTML = '<tr><th>loop</th><th>secs</th><th>peak</th><th>rms</th><th>bright</th><th>clip</th><th>bad</th></tr>' + L.map((m) => '<tr><td>' + m.song + ' ' + m.k + '</td><td>' + m.secs + '</td><td>' + m.peak + '</td><td>' + m.rms + '</td><td>' + m.bright + '</td><td>' + m.clip + '</td><td>' + m.bad + '</td></tr>').join('');
    }
}
build();
setInterval(show, 500);
window.__audio = { A, S, ready, start, wantLoops, low };
