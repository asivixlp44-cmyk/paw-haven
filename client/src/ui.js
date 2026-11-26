// The HUD and every panel: Coins, Gems and your level, the card of the pet at your side (its portrait, how far it has grown, its four
// needs, its mood), the town's clocks (the Rescue Center's next arrivals, Zoomies), the guide line at the bottom, the bar while you do
// something, the bed's buttons, the Clover Run's clock, the map, toasts and the big words; the cards over the game (meeting an animal,
// making friends with it, naming it, a pet that has grown, a finished run, a finished shift) and the panels (Pets, Album, Shop, Jobs,
// Quests, Finds, Daily, Gifts, Codes, Settings, the town's boards).
// Text is written only when it changes; bars move with transforms; nothing reads the page's layout in the frame loop (positions are
// measured once, measureHud). The icons that are always on screen are drawn (SVG, or pets.js' mood icons), never emoji.
import { $ } from './engine.js';
import { S, actions, net } from './state.js';
import { sfx, toggleMusic, toggleSound, musicMuted, soundOff, setVolume, getVolumes } from './audio.js';
import { setQuality, getQuality } from './fx.js';
import { petIconUrl, moodIconCanvas } from './pets.js';
import * as BX from './bloxity.js';
import * as CF from '../../shared/config.js';
import * as TW from '../../shared/town.js';
const { CFG, fmt, fmtComma, clock, raceClock, questAt, dailyDef, dailyStatus, DAILY, GIFTS, JOBS, RANKS, rankOf, jobPay, HUNTS, HUNT_KEYS, dayLeft, SPECIES, species, RARITY, rarityOf,
    STAGES, GROWN, NEEDS, MOODS, moodOf, stageOf, bondOf, BOND_MAX, growth, levelOf, xpFor, ACCS, SADDLES, TRAILS, SLOTS, slotsOf, ALBUM_REWARDS, albumCount, barnLeft, PET_NAMES, cleanPetName,
    rehomePay, RACE, LEADERBOARDS, CENTER_NAME, CERTIFICATE } = CF;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const clamp01 = (k) => Math.max(0, Math.min(1, k || 0));

// ----- icons (drawn) -----
const SVG = (body, vb) => 'url("data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${vb || '0 0 64 64'}'>${body}</svg>`) + '")';
const INK = '#6a4326', O = `stroke='${INK}' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'`;
// a paw print in colour c, its middle at (cx, cy), k times the size of the 64-unit one
function PAW(c, cx, cy, k) {
    cx = cx ?? 32; cy = cy ?? 32; k = k ?? 1;
    const f = (v) => +v.toFixed(1), toe = (x, y) => `<circle cx='${f(cx + (x - 32) * k)}' cy='${f(cy + (y - 32) * k)}' r='${f(6 * k)}' fill='${c}'/>`;
    return `<ellipse cx='${f(cx)}' cy='${f(cy + 9 * k)}' rx='${f(13 * k)}' ry='${f(11 * k)}' fill='${c}'/>` + toe(15.5, 29) + toe(26.5, 18.5) + toe(39.5, 18.5) + toe(48.5, 29);
}
const MEDAL = (c, c2) => `<path d='M20 4h10l4 20h-8zM44 4H34l-4 20h8z' fill='#e2603a' ${O}/><circle cx='32' cy='40' r='19' fill='${c}' ${O}/><circle cx='32' cy='40' r='13' fill='none' stroke='${c2}' stroke-width='2.5'/>${PAW(c2, 32, 39, 0.4)}`;
const ICONS = {
    coin: SVG(`<circle cx='32' cy='32' r='26' fill='#ffc93a' ${O}/><circle cx='32' cy='32' r='19' fill='none' stroke='#fff0a8' stroke-width='3'/>${PAW('#e89a1a', 32, 31, 0.56)}`),
    gem: SVG(`<path d='M10 24l10-12h24l10 12-22 30z' fill='#7fd8fa' ${O}/><path d='M10 24h44M20 12l12 42 12-42' fill='none' stroke='#ffffff' stroke-width='3'/>`),
    paw: SVG(PAW('#c8762a', 32, 30, 1)),
    pets: SVG(`<circle cx='32' cy='34' r='22' fill='#f4c88a' ${O}/><path d='M12 22l4-14 12 8M52 22l-4-14-12 8' fill='#c8884a' ${O}/><circle cx='24' cy='32' r='3' fill='${INK}'/><circle cx='40' cy='32' r='3' fill='${INK}'/><path d='M27 42c3 4 7 4 10 0' fill='none' ${O}/><circle cx='32' cy='38' r='3' fill='#e2603a'/>`),
    album: SVG(`<rect x='10' y='8' width='44' height='48' rx='6' fill='#7ac0e8' ${O}/><rect x='18' y='16' width='28' height='22' rx='3' fill='#fff8e8' ${O}/><path d='M22 34l7-9 5 6 4-4 5 7z' fill='#58b46a'/><path d='M20 46h24' ${O}/>`),
    shop: SVG(`<path d='M16 22h32l4 30a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z' fill='#ffd98a' ${O}/><rect x='18' y='10' width='28' height='12' rx='4' fill='#e2603a' ${O}/><circle cx='32' cy='40' r='7' fill='#fff8e8' ${O}/>`),
    jobs: SVG(`<rect x='8' y='22' width='48' height='30' rx='6' fill='#c8884a' ${O}/><path d='M24 22v-7h16v7' fill='none' ${O}/><rect x='27' y='32' width='10' height='9' rx='2' fill='#ffd98a' ${O}/>`),
    quests: SVG(`<rect x='12' y='8' width='40' height='48' rx='6' fill='#fff8e8' ${O}/><path d='M20 23l4 4 8-8M20 39l4 4 8-8' fill='none' stroke='#58b46a' stroke-width='5' stroke-linecap='round' stroke-linejoin='round'/><path d='M38 25h8M38 41h8' ${O}/>`),
    finds: SVG(`<circle cx='27' cy='27' r='16' fill='#d8f0fa' ${O}/><path d='M39 39l15 15' stroke='${INK}' stroke-width='8' stroke-linecap='round'/><circle cx='22' cy='22' r='4' fill='#fff'/>`),
    daily: SVG(`<rect x='8' y='14' width='48' height='42' rx='7' fill='#fff8e8' ${O}/><path d='M8 26h48v-5a7 7 0 0 0-7-7H15a7 7 0 0 0-7 7z' fill='#ee7d68' ${O}/><path d='M22 39l7 7 13-13' fill='none' stroke='#58b46a' stroke-width='6' stroke-linecap='round' stroke-linejoin='round'/>`),
    codes: SVG(`<path d='M6 22a6 6 0 0 1 6-6h40a6 6 0 0 1 6 6v5a6 6 0 0 0 0 10v5a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6v-5a6 6 0 0 0 0-10z' fill='#b9a2ee' ${O}/><path d='M24 18v28' stroke='#fff8e8' stroke-width='3' stroke-dasharray='4 5'/><path d='M34 28h14M34 37h9' stroke='#fff8e8' stroke-width='4' stroke-linecap='round'/>`),
    gift: SVG(`<rect x='10' y='28' width='44' height='28' rx='5' fill='#ee7d68' ${O}/><rect x='6' y='18' width='52' height='12' rx='4' fill='#f59a88' ${O}/><path d='M32 18v38' stroke='#ffd98a' stroke-width='7'/><path d='M32 18c-8-13-20-6-10 0M32 18c8-13 20-6 10 0' fill='none' stroke='#ffd98a' stroke-width='5' stroke-linecap='round'/>`),
    settings: SVG(`<path d='M32 6v10M32 48v10M6 32h10M48 32h10M13 13l7 7M44 44l7 7M13 51l7-7M44 20l7-7' stroke='${INK}' stroke-width='7' stroke-linecap='round'/><circle cx='32' cy='32' r='15' fill='#d8cbb8' ${O}/><circle cx='32' cy='32' r='5' fill='${INK}'/>`),
    ride: SVG(`<path d='M10 30c2-12 12-14 22-12s18 0 22 8c2 6-4 12-12 12H22c-8 0-13-2-12-8z' fill='#c8884a' ${O}/><path d='M24 40v12a5 5 0 0 0 10 0V40' fill='none' ${O}/><path d='M18 22c6 4 22 4 30 0' fill='none' stroke='#ffd98a' stroke-width='4' stroke-linecap='round'/>`),
    wagon: SVG(`<path d='M8 22h40l-4 20H14z' fill='#e2604a' ${O}/><circle cx='20' cy='48' r='7' fill='#fff8e8' ${O}/><circle cx='42' cy='48' r='7' fill='#fff8e8' ${O}/><path d='M48 26l10-10' ${O}/>`),
    walk: SVG(`<circle cx='32' cy='12' r='7' fill='#f4c88a' ${O}/><path d='M32 20v18M32 38l-9 18M32 38l9 18M32 26l-11 8M32 26l11 8' fill='none' stroke='${INK}' stroke-width='6' stroke-linecap='round'/>`),
    ball: SVG(`<circle cx='32' cy='32' r='24' fill='#d2e63a' ${O}/><path d='M12 20c12 6 12 20 2 28M52 16c-12 8-12 22-2 30' fill='none' stroke='#fff' stroke-width='4' stroke-linecap='round'/>`),
    barn: SVG(`<path d='M8 56V28l10-14h28l10 14v28z' fill='#d8553e' ${O}/><rect x='24' y='36' width='16' height='20' fill='#fff4e2' ${O}/><path d='M24 36l16 20M40 36L24 56' stroke='${INK}' stroke-width='3'/><rect x='27' y='20' width='10' height='8' rx='2' fill='#fff4e2' ${O}/>`),
    zoom: SVG(`<path d='M32 4l6 16 17-3-11 13 11 13-17-3-6 16-6-16-17 3 11-13L9 17l17 3z' fill='#ffc93a' ${O}/><circle cx='32' cy='30' r='6' fill='#fff8e8'/>`),
    trophy: SVG(`<path d='M18 10h28v14c0 10-6 16-14 16s-14-6-14-16z' fill='#ffc93a' ${O}/><path d='M18 16H8c0 10 6 14 12 14M46 16h10c0 10-6 14-12 14' fill='none' ${O}/><rect x='20' y='46' width='24' height='10' rx='3' fill='#c8884a' ${O}/><path d='M32 40v6' ${O}/>`),
    dice: SVG(`<rect x='8' y='8' width='48' height='48' rx='10' fill='#fff8e8' ${O}/><circle cx='22' cy='22' r='4' fill='${INK}'/><circle cx='42' cy='42' r='4' fill='${INK}'/><circle cx='32' cy='32' r='4' fill='${INK}'/><circle cx='42' cy='22' r='4' fill='${INK}'/><circle cx='22' cy='42' r='4' fill='${INK}'/>`),
    bed: SVG(`<rect x='6' y='28' width='52' height='22' rx='8' fill='#e8705a' ${O}/><rect x='14' y='24' width='36' height='16' rx='7' fill='#fff4e2' ${O}/>`),
    home: SVG(`<path d='M8 30L32 8l24 22v24a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z' fill='#fff0d4' ${O}/><path d='M4 32L32 6l28 26' fill='none' stroke='#d8553e' stroke-width='7' stroke-linecap='round' stroke-linejoin='round'/><rect x='26' y='38' width='12' height='20' rx='3' fill='#c8884a' ${O}/>`),
    van: SVG(`<path d='M4 18a4 4 0 0 1 4-4h28v10h12l10 12v14H4z' fill='#fffaf0' ${O}/><path d='M40 27h7l7 8H40z' fill='#a8d8f0' ${O}/><path d='M4 36h56v6H4z' fill='#3f9a8a'/>${PAW('#3f9a8a', 20, 26, 0.45)}<circle cx='18' cy='49' r='7' fill='#4a3526' ${O}/><circle cx='46' cy='49' r='7' fill='#4a3526' ${O}/><circle cx='18' cy='49' r='2.5' fill='#d8cbb8'/><circle cx='46' cy='49' r='2.5' fill='#d8cbb8'/>`),
    juniper: SVG(`<path d='M8 64q0-15 24-15t24 15z' fill='#4aa86a' ${O}/><circle cx='32' cy='36' r='16' fill='#f2c9a0' ${O}/><circle cx='32' cy='12' r='6' fill='#b85a2a' ${O}/><ellipse cx='32' cy='23' rx='24' ry='5' fill='#f0d8a0' ${O}/><path d='M20 23c0-12 24-12 24 0z' fill='#f0d8a0' ${O}/><path d='M20 21h24' stroke='#4aa86a' stroke-width='3'/><circle cx='26' cy='37' r='2.4' fill='${INK}'/><circle cx='38' cy='37' r='2.4' fill='${INK}'/><path d='M27 43c3 4 7 4 10 0' fill='none' ${O}/>`),
    basil: SVG(`<path d='M8 64q0-15 24-15t24 15z' fill='#7a5a3a' ${O}/><path d='M26 50l6 8 6-8z' fill='#fffaf0' ${O}/><circle cx='32' cy='32' r='17' fill='#d8a070' ${O}/><path d='M15 30c0-18 34-18 34 0c-5-6-9-8-17-8s-12 2-17 8z' fill='#4a3526' ${O}/><circle cx='25' cy='33' r='5.5' fill='#fff' stroke='${INK}' stroke-width='2.5'/><circle cx='39' cy='33' r='5.5' fill='#fff' stroke='${INK}' stroke-width='2.5'/><path d='M30.5 33h3' stroke='${INK}' stroke-width='2.5'/><circle cx='25' cy='33' r='1.8' fill='${INK}'/><circle cx='39' cy='33' r='1.8' fill='${INK}'/><path d='M26 42c4 3 8 3 12 0' fill='none' ${O}/>`),
    treat: SVG(`<circle cx='16' cy='18' r='9' fill='#f2d49a' ${O}/><circle cx='16' cy='46' r='9' fill='#f2d49a' ${O}/><circle cx='48' cy='18' r='9' fill='#f2d49a' ${O}/><circle cx='48' cy='46' r='9' fill='#f2d49a' ${O}/><rect x='12' y='22' width='40' height='20' rx='4' fill='#f2d49a' ${O}/><rect x='16' y='24' width='32' height='16' fill='#f2d49a'/>`),
    x2: SVG(`<circle cx='24' cy='36' r='18' fill='#ffc93a' ${O}/><circle cx='42' cy='26' r='18' fill='#ffd98a' ${O}/><path d='M34 20l16 12M50 20L34 32' stroke='${INK}' stroke-width='5' stroke-linecap='round'/>`),
    music: SVG(`<path d='M24 44V14l26-6v30' fill='none' ${O}/><circle cx='17' cy='45' r='8' fill='#b9a2ee' ${O}/><circle cx='43' cy='39' r='8' fill='#b9a2ee' ${O}/>`),
    sound: SVG(`<path d='M8 24h10l14-12v40L18 40H8z' fill='#7ac0e8' ${O}/><path d='M40 22c5 5 5 15 0 20M47 15c9 9 9 25 0 34' fill='none' ${O}/>`),
    screen: SVG(`<rect x='6' y='10' width='52' height='34' rx='5' fill='#d8f0fa' ${O}/><path d='M22 56h20M32 44v12' ${O}/>`),
    camera: SVG(`<rect x='6' y='18' width='38' height='30' rx='6' fill='#d8cbb8' ${O}/><path d='M44 28l14-8v26l-14-8z' fill='#d8cbb8' ${O}/>`),
    clock: SVG(`<circle cx='32' cy='32' r='24' fill='#fff8e8' ${O}/><path d='M32 18v15l10 6' fill='none' ${O}/>`),
    lock: SVG(`<path d='M20 28v-8a12 12 0 0 1 24 0v8' fill='none' ${O}/><rect x='12' y='28' width='40' height='28' rx='6' fill='#d8cbb8' ${O}/><circle cx='32' cy='42' r='4' fill='${INK}'/>`),
    check: SVG(`<circle cx='32' cy='32' r='26' fill='#58b46a' ${O}/><path d='M20 33l8 8 16-17' fill='none' stroke='#fff' stroke-width='6' stroke-linecap='round' stroke-linejoin='round'/>`),
    star: SVG(`<path d='M32 6l8 17 18 2-13 13 3 19-16-9-16 9 3-19L6 25l18-2z' fill='#ffc93a' ${O}/>`),
    medal0: SVG(MEDAL('#ffc93a', '#c8881a')), medal1: SVG(MEDAL('#d8dde6', '#8a94a4')), medal2: SVG(MEDAL('#e0a070', '#a8643a')), medal3: SVG(MEDAL('#bfe0a8', '#5a9a4a')),
    // what a pet wears, a saddle, a trail: tinted by the item's own colour (--c)
    acc_bow: (c) => SVG(`<path d='M32 32L10 18v28zM32 32l22-14v28z' fill='${c}' ${O}/><circle cx='32' cy='32' r='7' fill='${c}' ${O}/>`),
    acc_bandana: (c) => SVG(`<path d='M8 20h48L32 54z' fill='${c}' ${O}/><circle cx='26' cy='30' r='2.5' fill='#fff'/><circle cx='38' cy='30' r='2.5' fill='#fff'/><circle cx='32' cy='40' r='2.5' fill='#fff'/>`),
    acc_flowers: (c) => SVG(`<path d='M8 38c8-16 40-16 48 0' fill='none' stroke='#58b46a' stroke-width='6' stroke-linecap='round'/>${[[14, 30, '#ff7aa8'], [26, 22, c], [38, 22, '#fff'], [50, 30, '#b48cff']].map(([x, y, k]) => `<circle cx='${x}' cy='${y}' r='7' fill='${k}' ${O}/>`).join('')}`),
    acc_sunhat: (c) => SVG(`<ellipse cx='32' cy='42' rx='27' ry='9' fill='${c}' ${O}/><path d='M16 42c0-30 32-30 32 0z' fill='${c}' ${O}/><path d='M17 38c8 4 22 4 30 0' fill='none' stroke='#e2603a' stroke-width='5'/>`),
    acc_bell: (c) => SVG(`<path d='M6 20c14 8 38 8 52 0' fill='none' stroke='#d8483a' stroke-width='8' stroke-linecap='round'/><circle cx='32' cy='40' r='13' fill='${c}' ${O}/><path d='M22 42h20M32 42v9' ${O}/>`),
    acc_scarf: (c) => SVG(`<path d='M10 14h44v14H10z' fill='${c}' ${O}/><path d='M24 28l-8 28 14-6 4-22z' fill='${c}' ${O}/><path d='M10 21h44' stroke='#fff' stroke-width='3'/>`),
    acc_cape: (c) => SVG(`<path d='M18 10h28l10 46c-16-6-32-6-48 0z' fill='${c}' ${O}/><path d='M18 10c6 6 22 6 28 0' fill='none' stroke='#ffc93a' stroke-width='5' stroke-linecap='round'/>`),
    acc_crown: (c) => SVG(`<path d='M8 50l-2-32 14 12 12-20 12 20 14-12-2 32z' fill='${c}' ${O}/><circle cx='20' cy='42' r='3.5' fill='#ee4a6a'/><circle cx='32' cy='42' r='3.5' fill='#5ac8f0'/><circle cx='44' cy='42' r='3.5' fill='#ee4a6a'/>`),
    acc_partyhat: (c) => SVG(`<path d='M32 8l18 44H14z' fill='${c}' ${O}/><circle cx='32' cy='8' r='6' fill='#ffc93a' ${O}/><path d='M22 34l20 6M19 44l26 4' stroke='#fff' stroke-width='4' stroke-linecap='round'/>`),
    saddle: (c) => SVG(`<path d='M10 28c2-12 12-14 22-12s18 0 22 8c2 6-4 12-12 12H22c-8 0-13-2-12-8z' fill='${c}' ${O}/><path d='M24 40v12a5 5 0 0 0 10 0V40' fill='none' ${O}/>`),
    trail: (c) => SVG(`${[[10, 46, 4], [20, 38, 5.5], [32, 30, 7], [46, 20, 9]].map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='${c}' ${O}/>`).join('')}`),
};
const SPECIES_LINE = {
    pup: 'Nose to the ground, tail in the air. Follows every smell it meets.', kitten: 'Naps in sunbeams and pounces on shoelaces.', bunny: 'All ears and a twitchy nose. Loves a patch of clover.',
    piglet: 'Snuffles, oinks, and the happiest little trot in town.', duck: 'Waddles after you everywhere, peeping the whole way.', lamb: 'A cloud on four legs. It bounces when it is happy.',
    fox: 'Quick, clever and curious about everything.', pony: 'Gentle eyes and a swishy tail. Dreams of open trails.', goat: 'Climbs anything, nibbles everything.',
    raccoon: 'A little masked rascal with very busy paws.', turtle: 'Never in a hurry, always gets there.', fawn: 'Shy at first, then all wobbly legs and wonder.',
    panda: 'Round, sleepy and fond of a good roll.', penguin: 'Slides on its tummy and waddles with pride.', alpaca: 'Fluffy from top to toe, with a hum for a hello.',
    owl: 'Wide eyes and soft wings. One day it will fly with you.', lion: 'A small roar for now. A big heart always.', tiger: 'Stripes, whiskers and a pounce it is still practising.',
    elephant: 'Big ears and bigger hugs. Its trunk says hello first.', wolf: 'A silver coat and a loyal heart. Sings to the moon.', unicorn: 'As rare as a rainbow. Its horn glows when it is glad.',
    dragon: 'A sky dragon! Tiny puffs now, great wings one day.',
};
const NEED_ICON = { food: 'hungry', fun: 'bored', clean: 'scruffy', rest: 'sleepy' }, NEED_NAME = { food: 'Food', fun: 'Fun', clean: 'Clean', rest: 'Rest' };
const itemIcon = (kind, it) => { const f = kind === 'acc' ? ICONS['acc_' + it.id] : kind === 'saddle' ? ICONS.saddle : ICONS.trail; return (f ? f(hex(it.c1)) : 'none').split('"').join('&quot;'); };
export function installUi() {
    const st = document.createElement('style');
    let css = Object.entries(ICONS).filter(([, v]) => typeof v === 'string').map(([k, v]) => `.ic-${k}{background:center/contain no-repeat ${v}}`).join('\n');
    // the pets' own little pictures (pets.js): the four needs, each mood, the heart
    const url = (key) => `url("${moodIconCanvas(key, 64).toDataURL('image/png')}")`;
    for (const n of NEEDS) css += `\n.ic-n-${n}{background:center/contain no-repeat ${url(NEED_ICON[n])}}`;
    for (const m of Object.keys(MOODS)) css += `\n.ic-m-${m}{background-image:${url(m === 'happy' ? 'heart' : m)}}`;
    css += `\n.ic-heart{background:center/contain no-repeat ${url('heart')}}\n.ic-zzz{background:center/contain no-repeat ${url('zzz')}}`;
    // on a touch screen the pop-up button shows a paw where a keyboard shows its key
    css += `\nbody.touch:not(.pad) #promptBtn kbd{color:transparent;background:#58b46a center/64% no-repeat ${SVG(PAW('#ffffff', 32, 30, 1))}}\nbody.touch:not(.pad) #promptBtn.soft kbd{background-color:#b9aa98}`;
    st.textContent = css;
    document.head.appendChild(st);
    wire();
}

// ----- toasts, big words, popups -----
export function toast(text, color) {
    const box = $('#toasts');
    while (box.children.length >= 3) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--tc', color || '#f6c544');
    el.textContent = text;
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 3800);
    setTimeout(() => el.remove(), 4400);
}
let bigT = 0;
export function bigText(text, color) {
    const el = $('#bigText');
    el.hidden = false; el.textContent = text; el.style.color = color || '#ffffff';
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(bigT); bigT = setTimeout(() => { el.hidden = true; }, 2400);
}
let popT = 0;
export function popup(icon, title, sub) {
    const el = $('#popup');
    $('#popIc').textContent = icon; setText($('#popT'), title); setText($('#popS'), sub || '');
    el.hidden = false; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(popT); popT = setTimeout(() => { el.hidden = true; }, 3800);
}
export function bump(sel) { const el = $(sel); if (!el) return; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
// coins flying from the middle of the screen into the counter
const hudPos = { coin: { x: 60, y: 90 } };
export function measureHud() { const r = $('#coinsBox').getBoundingClientRect(); hudPos.coin = { x: r.left + 12, y: r.top + r.height / 2 - 10 }; if (tripShown) tripW = $('#tripTrack').getBoundingClientRect().width; }
export function flyCoins(n) {
    const lay = $('#flyLayer');
    for (let i = 0; i < n; i++) {
        const c = document.createElement('i'); c.className = 'ic-coin';
        const x0 = innerWidth / 2 + (Math.random() - 0.5) * 120, y0 = innerHeight * 0.45 + (Math.random() - 0.5) * 80;
        c.style.transform = `translate(${x0}px, ${y0}px) scale(0.6)`;
        lay.appendChild(c);
        setTimeout(() => { c.style.transition = 'transform 0.7s cubic-bezier(0.5, -0.3, 0.7, 1), opacity 0.7s'; c.style.transform = `translate(${hudPos.coin.x}px, ${hudPos.coin.y}px) scale(0.5)`; c.style.opacity = '0.4'; }, 30 + i * 60);
        setTimeout(() => c.remove(), 900 + i * 60);
    }
}

// ----- the HUD -----
const hudCache = {};
const put = (key, sel, v) => { if (hudCache[key] !== v) { hudCache[key] = v; setText($(sel), v); } };
const cls = (key, sel, name, on) => { on = !!on; if (hudCache[key] !== on) { hudCache[key] = on; $(sel).classList.toggle(name, on); } };
const hide = (key, sel, on) => { on = !!on; if (hudCache[key] !== on) { hudCache[key] = on; $(sel).hidden = on; } };
const scaleX = (key, el, k) => { k = Math.round(clamp01(k) * 200) / 200; if (hudCache[key] !== k) { hudCache[key] = k; el.style.transform = `scaleX(${k})`; } };
export const activePet = () => (S.pet && S.pets ? S.pets.find((x) => x.id === S.pet) : null) || null;
const stageText = (pet) => { const st = stageOf(pet); return st >= GROWN ? 'Bond ' + bondOf(pet) : STAGES[st]; };
// A pet's portrait on the page: a class whose picture is in the page's own stylesheet (each portrait is drawn once, behind the loading
// screen or in an idle moment, and its rule written once: a panel drawn again just names the class, nothing is decoded again)
export const PORTRAIT = 128;
let ptSheet = null;
const ptDone = new Set();
export function pt(sp, stage) {
    const k = sp + '-' + stage;
    if (!ptDone.has(k)) {
        if (!ptSheet) { const st = document.createElement('style'); document.head.appendChild(st); ptSheet = st.sheet; }
        ptDone.add(k);
        ptSheet.insertRule('.pt-' + k + '{background-image:url("' + petIconUrl(sp, stage, PORTRAIT) + '")}', ptSheet.cssRules.length);
    }
    return 'pt pt-' + k;
}
const portrait = (pet) => pt(pet.sp, stageOf(pet));
export function updateHud() {
    put('coins', '#coinVal', fmtComma(S.coins || 0));
    put('gems', '#gemVal', fmtComma(S.gems || 0));
    const lvl = levelOf(S.xp || 0), x0 = xpFor(lvl), x1 = xpFor(lvl + 1);
    put('lvl', '#lvlNum', 'Lv ' + lvl);
    scaleX('xp', $('#xpFill'), ((S.xp || 0) - x0) / Math.max(1, x1 - x0));
    // the pet at your side
    const pet = activePet(), n = (S.pets || []).length;
    cls('pcNone', '#petCard', 'none', !pet);
    if (!pet) {
        put('pcName', '#pcName', n ? 'Your pets are at home' : 'No pet yet');
        put('pcStage', '#pcStage', n ? 'Tap to bring one along' : 'A little one is waiting at the Rescue Center');
        hide('pcImg', '#pcImg', true);
    } else {
        const st = stageOf(pet), g = growth(pet), mood = moodOf(pet), key = pet.sp + '|' + st;
        if (hudCache.pcKey !== key) { hudCache.pcKey = key; $('#pcImg').className = portrait(pet); $('#pcPic').style.background = rarityOf(pet.sp).color + '55'; }
        hide('pcImg', '#pcImg', false);
        put('pcName', '#pcName', pet.name);
        put('pcStage', '#pcStage', stageText(pet) + (mood !== 'happy' ? ' · ' + MOODS[mood].text : ''));
        scaleX('pcGrow', $('#pcGrowFill'), g.k);
        put('pcGrowTxt', '#pcGrowTxt', st < GROWN ? 'GROWING: ' + Math.floor(clamp01(g.k) * 100) + '%' : bondOf(pet) >= BOND_MAX ? 'BEST FRIENDS' : 'BOND ' + Math.floor(clamp01(g.k) * 100) + '%');
        if (hudCache.pcMood !== mood) { hudCache.pcMood = mood; $('#pcMood').className = 'ic-m-' + mood; }
        for (const k of NEEDS) { const el = $('#nd' + k[0].toUpperCase() + k.slice(1)); scaleX('nd' + k, el.lastElementChild.firstElementChild, pet[k] / 100); cls('ndl' + k, '#' + el.id, 'low', pet[k] < CFG.lowNeed); }
    }
    // the town's clocks
    const now = net.now(), st = net.room && net.room.state;
    put('barn', '#barnTxt', 'New arrivals ' + clock(barnLeft(now)));
    const pe = st ? st.partyEnd : 0, pa = st ? st.partyAt : 0, zOn = pe > now;
    put('zoom', '#zoomTxt', zOn ? 'Zoomies now! ' + clock((pe - now) / 1000) : 'Zoomies ' + clock(Math.max(0, (pa - now) / 1000)));
    cls('zoomOn', '#chipZoom', 'on', zOn);
    const x2 = Math.max(0, ((S.x2Until || 0) - now) / 1000);
    hide('x2', '#chipX2', x2 <= 0);
    if (x2 > 0) put('x2t', '#x2Txt', 'x2 COINS ' + clock(x2));
    // the free gift's clock, the daily's dot
    const g = nextGift();
    cls('giftReady', '#bGift', 'ready', g && g.ready);
    put('giftT', '#giftT', g ? (g.ready ? 'OPEN!' : clock(g.left)) : 'DONE');
    hide('dailyDot', '#dailyDot', !dailyStatus(S.daily, now).can);
}
// the RIDE button (what V does right now) and the THROW button
export function setActions(o) {
    const ic = o.riding || o.wagon ? 'walk' : o.canRide ? 'ride' : 'wagon';
    put('rideTxt', '#rideTxt', o.riding ? 'HOP OFF' : o.wagon ? 'WALK' : o.canRide ? 'RIDE' : 'WAGON');
    if (hudCache.rideIc !== ic) { hudCache.rideIc = ic; $('#rideBtn').firstElementChild.className = 'ic-' + ic; }
    cls('rideOn', '#rideBtn', 'on', o.riding || o.wagon);
    hide('rideHide', '#rideBtn', !!o.hideRide);
    hide('throwHide', '#throwBtn', !o.canThrow);
    cls('throwWait', '#throwBtn', 'wait', !!o.throwWait);
}
// the free gifts for playing: the next one and how long till it's ready
function nextGift() {
    const secs = (S.sessionSecs || 0) + (Date.now() - (S.profileAt || Date.now())) / 1000;
    for (let i = 0; i < GIFTS.length; i++) if (!(S.gifts && S.gifts[i])) return { i, ready: secs >= GIFTS[i].min * 60, left: GIFTS[i].min * 60 - secs };
    return null;
}
// per frame: the guide line, the map, the make-friends game
let mapN = 0;
const NO_TASK = { text: '', n: 0, of: 0, icon: 'paw', job: false }, shownTask = { text: null, n: 0, of: 0, icon: '', job: false };
export function tick(dt, info) {
    const tl = info.task || NO_TASK, was = shownTask;
    // (the line is only written when one of its parts changes: nothing is put together here to find that out)
    if (tl.text !== was.text || tl.n !== was.n || tl.of !== was.of || tl.icon !== was.icon || tl.job !== was.job) {
        was.text = tl.text; was.n = tl.n; was.of = tl.of; was.icon = tl.icon; was.job = tl.job;
        setText($('#taskTxt'), tl.text || '');
        setText($('#taskProg'), tl.of ? tl.n + ' / ' + tl.of : '');
        $('#taskProg').hidden = !tl.of;
        $('#taskIc').className = 'ic-' + (tl.icon || 'paw');
        $('#taskBox').classList.toggle('job', !!tl.job);
        $('#taskBox').hidden = !tl.text;
    }
    if (++mapN % 3 === 0) drawMap(info);
    if (friend) friendTick(dt);
}

// ----- the bar while you do something, the bed's buttons, the run's clock -----
let useOn = false, useVerb = null, useK = -1;
export function useBar(on, k, verb) {
    if (on !== useOn) { useOn = on; $('#useBar').hidden = !on; useVerb = null; useK = -1; }
    if (!on) return;
    if (verb !== useVerb) { useVerb = verb; setText($('#useTxt'), verb || ''); }
    k = Math.round(clamp01(k) * 100) / 100;
    if (k !== useK) { useK = k; $('#useFill').style.transform = `scaleX(${k})`; }
}
let bedOn = false, bedKey = null;
// key: what the tip depends on (the words are only put together, by tip(), when it changes)
export function bedBar(on, ok, key, tip) {
    if (on !== bedOn) { bedOn = on; $('#bedBar').hidden = !on; bedKey = null; }
    if (!on || key === bedKey) return;
    bedKey = key;
    $('#bedBar').classList.toggle('bad', !ok); $('#bedPlace').disabled = !ok;
    setText($('#bedTip'), tip());
}
// a drive in the Rescue Van: the bar at the top (the van along the road, how long to go, SKIP) and, in the waiting room, the clock to your name
// being called (SKIP THE WAIT). Words are written when they change; the bars move by transform. o: { dir, pet, ads }
let tripShown = false, tripW = 0;
export function tripHud(on, k, left, o) {
    if (on !== tripShown) {
        tripShown = on; $('#tripBar').hidden = !on; document.body.classList.toggle('trip', on);
        hudCache.tripKey = hudCache.tripSec = hudCache.tripSkip = null; hudCache.tripK = -1; hudCache.tripSkipHide = null;
        // (the road's length on screen: measured when the bar shows, and when the window changes: never in a frame)
        if (on) tripW = $('#tripTrack').getBoundingClientRect().width;
    }
    if (!on) return;
    // (the words are put together only when what they say changes: the dir and pet, the second)
    const key = o.dir + '|' + o.pet, sec = left > 0.6 ? Math.floor(left) : -1;
    if (hudCache.tripKey !== key) { hudCache.tripKey = key; setText($('#tripTxt'), o.dir === 'back' ? 'Heading home' + (o.pet ? ' with ' + o.pet : '') : 'On the way to ' + CENTER_NAME); }
    if (hudCache.tripSec !== sec) { hudCache.tripSec = sec; setText($('#tripEta'), sec >= 0 ? clock(left) + ' to go' : 'Nearly there...'); }
    const kk = Math.round(clamp01(k) * 400) / 400;
    if (hudCache.tripK !== kk) { hudCache.tripK = kk; $('#tripFill').style.transform = `scaleX(${kk})`; $('#tripVan').style.transform = `translateX(${(kk * tripW).toFixed(1)}px)`; }
    hide('tripSkipHide', '#tripSkip', left < 2.5);
    if (hudCache.tripSkip !== o.ads) { hudCache.tripSkip = o.ads; setText($('#tripSkip'), o.ads ? 'SKIP: WATCH AD' : 'SKIP (' + CFG.skipGems + ' GEMS)'); }
}
let waitShown = false;
export function waitHud(on, k, left, ads) {
    if (on !== waitShown) { waitShown = on; $('#waitBar').hidden = !on; document.body.classList.toggle('waiting', on); hudCache.waitSec = hudCache.waitSkip = null; hudCache.waitK = -1; }
    if (!on) return;
    const sec = Math.floor(left);
    if (hudCache.waitSec !== sec) { hudCache.waitSec = sec; setText($('#waitTxt'), 'Waiting to be called: ' + clock(left)); }
    scaleX('waitK', $('#waitFill'), k);
    if (hudCache.waitSkip !== ads) { hudCache.waitSkip = ads; setText($('#waitSkip'), ads ? 'SKIP: WATCH AD' : 'SKIP (' + CFG.skipGems + ' GEMS)'); }
}
let raceOn = false;
export function raceHud(on, ms, ring, of) {
    if (on !== raceOn) { raceOn = on; $('#raceClock').hidden = !on; }
    if (!on) return;
    put('raceTxt', '#raceTxt', ms < 0 ? String(Math.ceil(-ms / 1000)) : raceClock(ms));
    put('raceRing', '#raceRing', 'Ring ' + Math.min(of, ring + 1) + ' of ' + of);
}

// ----- the map: the town drawn once, you, the others and where you're going on top (north up) -----
// (two pictures: the town, and the country north of it with the Rescue Center; the map shows the one you're in)
let mapBg = null, mapNorth = null;
const MAP_W = 160;
const MV = { cx: 0, cz: 0, R: 240, s: MAP_W / 480 };
const VIEW_TOWN = { cx: 0, cz: 0, R: 240, s: MAP_W / 480 }, VIEW_NORTH = { cx: 0, cz: -410, R: 200, s: MAP_W / 400 };
const setView = (v) => { MV.cx = v.cx; MV.cz = v.cz; MV.R = v.R; MV.s = v.s; };
const mx = (x) => (x - MV.cx + MV.R) * MV.s, mz = (z) => (z - MV.cz + MV.R) * MV.s;
// the country road from the town's north gate up to the Rescue Center's lot, the lot, the car park and the center itself
function mapNorthBackground() {
    setView(VIEW_NORTH);
    const c = document.createElement('canvas'); c.width = c.height = MAP_W;
    const x = c.getContext('2d'), S0 = MV.s, Lt = TW.LOT, C = TW.CENTER;
    const fill = (x0, z0, x1, z1, col) => { x.fillStyle = col; x.fillRect(mx(x0), mz(z0), (x1 - x0) * S0, (z1 - z0) * S0); };
    x.fillStyle = '#86bd62'; x.fillRect(0, 0, MAP_W, MAP_W);
    // the town's hedge along the bottom, a stream across the fields
    fill(-TW.TOWN_R - 40, -TW.TOWN_R, TW.TOWN_R + 40, 0, '#9ccf7a');
    x.strokeStyle = '#8fd0ea'; x.lineWidth = 3.2; x.lineJoin = 'round'; x.beginPath(); x.moveTo(mx(-210), mz(-330)); x.bezierCurveTo(mx(-100), mz(-300), mx(40), mz(-380), mx(210), mz(-350)); x.stroke();
    // the x 75 road and the country road
    fill(TW.ROAD_LINES[1] - 9, -TW.TOWN_R, TW.ROAD_LINES[1] + 9, -TW.TOWN_R + 40, '#8a8c92');
    const road = (w, col) => { x.strokeStyle = col; x.lineWidth = w * S0; x.lineCap = 'round'; x.beginPath(); TW.COUNTRY.forEach(([px, pz], i) => (i ? x.lineTo(mx(px), mz(pz)) : x.moveTo(mx(px), mz(pz)))); x.stroke(); };
    road(TW.COUNTRY_W + 3, '#e4dccc'); road(TW.COUNTRY_W, '#8a8c92');
    // the lot: a lawn behind its fence, the car park, the center
    fill(Lt.x0, Lt.z0, Lt.x1, Lt.z1, '#a8dc86'); x.strokeStyle = '#d8b884'; x.lineWidth = 1.4; x.strokeRect(mx(Lt.x0), mz(Lt.z0), (Lt.x1 - Lt.x0) * S0, (Lt.z1 - Lt.z0) * S0);
    fill(Lt.x0 + 8, C.z1 + 4, Lt.x1 - 8, Lt.z1 - 2, '#7c7e84');
    fill(C.x0, C.z0, C.x1, C.z1, '#f4ead8'); fill(C.x0, C.z0, C.x1, C.z0 + 8, '#3f7a6a'); x.strokeStyle = 'rgba(74,50,30,0.5)'; x.lineWidth = 1; x.strokeRect(mx(C.x0) + 0.5, mz(C.z0) + 0.5, (C.x1 - C.x0) * S0 - 1, (C.z1 - C.z0) * S0 - 1);
    fill(-6, C.z1 - 1, 6, C.z1 + 3, '#c8a070');
    x.fillStyle = '#7fb05a'; x.beginPath(); x.arc(mx(Lt.island.x), mz(Lt.island.z), Lt.island.r * S0, 0, Math.PI * 2); x.fill();
    setView(VIEW_TOWN);
    return c;
}
function mapBackground() {
    setView(VIEW_TOWN);
    const MAP_R = MV.R, MAP_S = MV.s;
    const c = document.createElement('canvas'); c.width = c.height = MAP_W;
    const x = c.getContext('2d'), R = TW.TOWN_R;
    const fill = (x0, z0, x1, z1, col) => { x.fillStyle = col; x.fillRect(mx(x0), mz(z0), (x1 - x0) * MAP_S, (z1 - z0) * MAP_S); };
    x.fillStyle = '#8fd0ea'; x.fillRect(0, 0, MAP_W, MAP_W);
    fill(-R - 14, -R - 14, R + 14, R, '#7fb05a'); fill(-R, -R, R, R, '#9ccf7a');
    // the beach and the sea beyond it, the pond, Breezy Hill
    fill(TW.BEACH.x0, TW.BEACH.z0, TW.BEACH.x1, R, '#f2e2b0'); fill(-R - 14, 219, R + 14, MAP_R, '#8fd0ea');
    x.fillStyle = '#8fd0ea'; x.beginPath(); x.ellipse(mx(0), mz(R), 52 * MAP_S, 26 * MAP_S, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(mx(TW.POND.x), mz(TW.POND.z), TW.POND.r * MAP_S, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#86c466'; x.beginPath(); x.arc(mx(TW.HILL.top.x), mz(TW.HILL.top.z), TW.HILL.r1 * MAP_S, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#a8dc86'; x.beginPath(); x.arc(mx(TW.HILL.top.x), mz(TW.HILL.top.z), TW.HILL.r1 * 0.45 * MAP_S, 0, Math.PI * 2); x.fill();
    // the Clover Run's track, the roads, the plaza, the pier
    x.strokeStyle = '#d8b884'; x.lineWidth = 2.2; x.lineJoin = 'round'; x.beginPath(); TW.TRAIL.forEach(([tx, tz], i) => (i ? x.lineTo(mx(tx), mz(tz)) : x.moveTo(mx(tx), mz(tz)))); x.stroke();
    for (const v of TW.ROAD_LINES) { fill(v - 15, -TW.EDGE, v + 15, TW.EDGE, '#e4dccc'); fill(-TW.EDGE, v - 15, TW.EDGE, v + 15, '#e4dccc'); }
    for (const v of TW.ROAD_LINES) { fill(v - 9, -TW.EDGE, v + 9, TW.EDGE, '#8a8c92'); fill(-TW.EDGE, v - 9, TW.EDGE, v + 9, '#8a8c92'); }
    fill(-30, -30, 30, 30, '#eadcc0'); fill(TW.PIER.x - TW.PIER.w / 2, TW.PIER.z0, TW.PIER.x + TW.PIER.w / 2, TW.PIER.z1, '#b8884a');
    // the buildings: yours gold, the Rescue Barn red, the shops their own colours
    for (const b of TW.BUILDINGS) {
        if (b.kind === 'fountain' || b.kind === 'bandstand' || b.kind === 'gazebo') { x.fillStyle = b.kind === 'fountain' ? '#8fd0ea' : '#f4ead8'; x.beginPath(); x.arc(mx(b.x), mz(b.z), Math.max(2, b.w / 2 * MAP_S), 0, Math.PI * 2); x.fill(); continue; }
        x.fillStyle = b.kind === 'home' ? '#ffb82a' : b.wall ? hex(b.wall) : '#c8b8a0';
        x.fillRect(mx(b.x - b.w / 2), mz(b.z - b.d / 2), b.w * MAP_S, b.d * MAP_S);
        x.strokeStyle = 'rgba(74,50,30,0.45)'; x.lineWidth = 1; x.strokeRect(mx(b.x - b.w / 2) + 0.5, mz(b.z - b.d / 2) + 0.5, b.w * MAP_S - 1, b.d * MAP_S - 1);
    }
    return c;
}
function drawMap(info) {
    const cv = $('#map');
    if (!cv || !mapBg) return;
    const x = cv.getContext('2d');
    // (north of the town's hedge: the country road and the Rescue Center)
    const north = info.z < -TW.TOWN_R + 6;
    if (north && !mapNorth) mapNorth = mapNorthBackground();
    setView(north ? VIEW_NORTH : VIEW_TOWN);
    x.drawImage(north ? mapNorth : mapBg, 0, 0);
    const t = performance.now() / 1000;
    if (info.zoomies && !north) { x.strokeStyle = '#ffc93a'; x.lineWidth = 2; x.beginPath(); x.arc(mx(TW.SPOTS.partyRing.x), mz(TW.SPOTS.partyRing.z), 5 + Math.sin(t * 5) * 1.2, 0, Math.PI * 2); x.stroke(); }
    if (info.others) for (const r of info.others.values()) if (r.x !== undefined && (r.z < -TW.TOWN_R + 6) === north) { x.fillStyle = '#ffffff'; x.beginPath(); x.arc(mx(r.x), mz(r.z), 2.2, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#4a3526'; x.lineWidth = 1; x.stroke(); }
    if (info.target) {
        const tx = Math.max(5, Math.min(MAP_W - 5, mx(info.target.x))), tz = Math.max(5, Math.min(MAP_W - 5, mz(info.target.z))), r = 4 + Math.sin(t * 5) * 1.5;
        x.fillStyle = '#ffd02a'; x.strokeStyle = '#6a4326'; x.lineWidth = 1.5;
        x.beginPath(); x.arc(tx, tz, r, 0, Math.PI * 2); x.fill(); x.stroke();
    }
    const px = mx(info.x), pz = mz(info.z);
    x.save(); x.translate(px, pz); x.rotate(-info.ry + Math.PI);
    x.fillStyle = '#ee5a48'; x.strokeStyle = '#ffffff'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, -6); x.lineTo(4.5, 5); x.lineTo(0, 2.5); x.lineTo(-4.5, 5); x.closePath(); x.fill(); x.stroke();
    x.restore();
}

// ----- panels -----
let panel = null, panelTab = '';
export const anyPopup = () => !$('#modal').hidden || !$('#confirm').hidden;
export const panelIs = (k) => panel === k && !$('#modal').hidden;
export function closeTop() {
    if (!$('#confirm').hidden) { $('#confirm').hidden = true; return true; }
    if (!$('#modal').hidden) { $('#modal').hidden = true; panel = null; BX.hideAdScreen(); if (actions.onPanel) actions.onPanel(false); return true; }
    return false;
}
const TITLES = { pets: ['YOUR PETS', 'pets'], album: ['PET ALBUM', 'album'], shop: ['THE TREAT JAR', 'shop'], jobs: ['PET JOBS', 'jobs'], quests: ['QUESTS', 'quests'], finds: ['HIDDEN THINGS', 'finds'], daily: ['DAILY REWARD', 'daily'], gifts: ['FREE GIFTS', 'gift'], codes: ['CODES', 'codes'], settings: ['SETTINGS', 'settings'], boards: ['TOWN BOARDS', 'trophy'] };
const SHOP_TABS = [['dress', 'Dress-up'], ['saddle', 'Saddles'], ['trail', 'Trails'], ['home', 'Home'], ['boost', 'Boosts']];
export function openPanel(kind, tab) {
    if (!TITLES[kind]) return;
    const was = !$('#modal').hidden;
    panel = kind; panelTab = tab || (kind === 'shop' ? 'dress' : '');
    renderPanel(false, !was);
    $('#modal').hidden = false;
    if (!was) sfx('open');
    if (actions.onPanel) actions.onPanel(true, kind);
    if (kind === 'quests' || kind === 'pets') net.send('want', {});
}
export function refreshPanels() { if (panel && !$('#modal').hidden) renderPanel(true); }
// keepScroll: the same panel drawn again where it is, for a new profile (the page isn't touched when its words haven't changed);
// anim: it pops in (only when it opens: a tab picked or a number that changed doesn't make the whole panel bounce)
let panelHtml = '';
function renderPanel(keepScroll, anim) {
    const m = $('#modal'), [title, ic] = TITLES[panel];
    const body = m.querySelector('.pbody'), scroll = keepScroll && body ? body.scrollTop : 0;
    // (typing in a box: the panel isn't redrawn under your fingers)
    if (keepScroll && document.activeElement && document.activeElement.tagName === 'INPUT' && m.contains(document.activeElement)) return;
    const html = `<div class="phead"><i class="ic-${ic} pic"></i><b>${title}</b><button class="x" data-x>✕</button></div>${tabsOf()}<div class="pbody">${bodyOf()}</div>`;
    if (keepScroll && html === panelHtml && body) return;
    panelHtml = html;
    m.innerHTML = `<div class="panel p-${panel}${anim ? '' : ' still'}">${html}</div>`;
    m.querySelector('.pbody').scrollTop = scroll;
    wireActs(m);
    const inp = m.querySelector('#codeIn');
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAct('code', {}); });
    for (const r of m.querySelectorAll('input[type=range]')) r.addEventListener('input', () => doAct(r.dataset.act, { v: r.value, k: r.dataset.k }));
}
function wireActs(root) {
    for (const el of root.querySelectorAll('[data-x]')) actions.tapOn(el, () => { sfx('close'); closeTop(); });
    for (const el of root.querySelectorAll('[data-tab]')) actions.tapOn(el, () => { sfx('click'); panelTab = el.dataset.tab; renderPanel(); });
    for (const el of root.querySelectorAll('[data-act]')) if (el.tagName !== 'INPUT') actions.tapOn(el, () => doAct(el.dataset.act, el.dataset));
}
function tabsOf() {
    if (panel !== 'shop') return '';
    return `<div class="tabs">${SHOP_TABS.map(([k, n]) => `<button class="tab${panelTab === k ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>`;
}
const price = (it) => (it.gems ? `<i class="ic-gem pi"></i>${fmt(it.gems)}` : `<i class="ic-coin pi"></i>${fmt(it.coins || 0)}`);
const bar = (k, label) => `<div class="pbar"><i style="transform:scaleX(${clamp01(k)})"></i><span>${label}</span></div>`;
const needBars = (pet) => `<div class="needs">${NEEDS.map((k) => `<div class="nd${pet[k] < CFG.lowNeed ? ' low' : ''}" title="${NEED_NAME[k]}"><i class="ic-n-${k}"></i><div class="bar"><i style="transform:scaleX(${clamp01(pet[k] / 100)})"></i></div></div>`).join('')}</div>`;
function rewardTxt(r) { const p = []; if (r.coins) p.push(`<i class="ic-coin pi"></i>${fmt(r.coins)}`); if (r.gems) p.push(`<i class="ic-gem pi"></i>${r.gems}`); if (r.x2) p.push('x2 Coins ' + r.x2 + ' min'); return p.join(' &nbsp;'); }
const huntNeed = (it) => `<button class="btn" disabled>${HUNTS[it.hunt].icon} Find all ${HUNTS[it.hunt].n}</button>`;
function bodyOf() {
    const lvl = levelOf(S.xp || 0), pets = S.pets || [], act = activePet();
    switch (panel) {
        case 'pets': {
            if (panelTab.startsWith('dress:')) {
                const pet = pets.find((x) => x.id === +panelTab.slice(6));
                if (!pet) { panelTab = ''; return bodyOf(); }
                const own = ACCS.filter((a) => S.owned && S.owned.acc && S.owned.acc[a.id]);
                return `<div class="banner"><b>What will ${esc(pet.name)} wear?</b><button class="btn g-soft" data-act="back">BACK</button><button class="btn g-yellow" data-act="shop" data-tab2="dress">MORE AT THE SHOP</button></div>
                    <div class="cards">${own.map((a) => `<div class="card${pet.acc === a.id ? ' using own' : ''}"><i class="sw" style="background:center/contain no-repeat ${itemIcon('acc', a)}"></i><b>${esc(a.name)}</b>${pet.acc === a.id ? `<button class="btn g-grey" data-act="acc" data-id="${pet.id}" data-acc="">TAKE OFF</button>` : `<button class="btn g-green" data-act="acc" data-id="${pet.id}" data-acc="${a.id}">PUT ON</button>`}</div>`).join('') || '<div class="banner">Nothing to wear yet: bows, hats and capes are in the shop.</div>'}</div>`;
            }
            const room = slotsOf(S), next = SLOTS[(S.slots | 0) + 1];
            const head = `<div class="banner"><i class="ic-home pi"></i><b>${pets.length} of ${room} pets at home</b>${next ? `<button class="btn ${next.gems ? 'g-gem' : 'g-yellow'}" data-act="buy" data-kind="slot" data-id="">MORE ROOM (${next.n}) ${price(next)}</button>` : ''}</div>`;
            if (!pets.length) return head + '<div class="banner">No pets yet. Drive to the Sunny Hills Rescue Center in your van: a little one is waiting for a home.</div>';
            return head + `<div class="rows">${pets.map((p) => {
                const st = stageOf(p), g = growth(p), R = rarityOf(p.sp), side = p.id === S.pet, mood = moodOf(p), full = st >= GROWN && bondOf(p) >= BOND_MAX;
                return `<div class="pet${side ? ' side' : ''}" style="--rar:${R.color}"><div class="ppic"><i class="${portrait(p)}"></i></div>
                    <div class="pinfo"><b>${esc(p.name)} <span class="rar">${R.name}</span></b><small>${esc(species(p.sp).name)} · ${stageText(p)} · ${MOODS[mood].text}${side ? ' · at your side' : p.bed ? ' · on its bed' : ' · needs a bed'}</small>
                    ${bar(g.k, full ? 'Best friends' : st < GROWN ? 'Growing into a ' + STAGES[st + 1] + ': ' + Math.floor(clamp01(g.k) * 100) + '%' : 'To Bond ' + (bondOf(p) + 1) + ': ' + Math.floor(clamp01(g.k) * 100) + '%')}${needBars(p)}</div>
                    <div class="pacts">${side ? `<button class="btn g-grey" data-act="side" data-id="0">STAY HOME</button>` : `<button class="btn g-green" data-act="side" data-id="${p.id}">AT MY SIDE</button>`}
                    <button class="btn g-soft" data-act="rename" data-id="${p.id}">RENAME</button><button class="btn g-soft" data-act="dress" data-id="${p.id}">DRESS</button>
                    <button class="btn g-soft" data-act="bed" data-id="${p.id}">${p.bed ? 'MOVE BED' : 'PLACE BED'}</button>
                    ${full ? '' : `<button class="btn g-gem" data-act="buy" data-kind="treat" data-id="${p.id}">TREAT ${price({ gems: CFG.treatGems })}</button>`}
                    ${pets.length > 1 ? `<button class="btn g-soft" data-act="bye" data-id="${p.id}">GOODBYE</button>` : ''}</div></div>`;
            }).join('')}</div>`;
        }
        case 'album': {
            const have = S.album || {}, n = albumCount(S);
            const nextR = ALBUM_REWARDS.find((r) => r.n > n);
            return `<div class="qcard"><small>${n} of ${SPECIES.length} animals</small>${bar(n / SPECIES.length, nextR ? (nextR.n - n) + ' more for the next reward' : 'Album complete!')}</div>
                <div class="album">${SPECIES.map((s) => { const c = have[s.id] | 0, R = RARITY[s.rar]; return `<div class="al${c ? '' : ' no'}" style="--rar:${c ? R.color : '#ecdcc4'}"><i class="${pt(s.id, GROWN)}"></i><span>${c ? esc(s.name) : '???'}</span><small>${R.name}${c > 1 ? ' · x' + c : ''}${s.fly && c ? ' · flies' : ''}</small></div>`; }).join('')}</div>
                <h3>ALBUM REWARDS</h3><div class="rows">${ALBUM_REWARDS.map((r) => `<div class="row${n >= r.n ? ' done' : ''}"><i class="ric ic-${n >= r.n ? 'check' : 'album'}"></i><div class="rmid"><b>${r.n} different animals</b></div><small class="gold">${rewardTxt(r)}</small></div>`).join('')}</div>
                <button class="btn g-yellow wide" data-act="board" data-id="album"><i class="ic-trophy pi"></i> Album Animals board</button>`;
        }
        case 'shop': {
            const own = S.owned || { acc: {}, saddle: {}, trails: {} };
            if (panelTab === 'boost') {
                const x2 = Math.max(0, ((S.x2Until || 0) - net.now()) / 1000), ads = BX.adsAvailable(), wait = Math.max(0, CFG.adTreatMins * 60 - (net.now() - (S.treatAt || 0)) / 1000);
                return `<div class="cards">
                    <div class="card big"><i class="sw ic-x2"></i><b>x2 COINS</b><small>Every coin you earn counts twice for ${CFG.x2Mins} minutes${x2 > 0 ? ' (on now: ' + clock(x2) + ' left)' : ''}.</small><div class="seg"><button class="btn g-gem" data-act="x2">${price({ gems: CFG.x2Gems })}</button>${ads ? `<button class="btn g-purple" data-act="adx2">FREE: ${CFG.adX2Mins} min for a short ad</button>` : ''}</div></div>
                    <div class="card big"><i class="sw ic-treat"></i><b>GROWTH TREAT</b><small>${act ? 'A big helping of love for ' + esc(act.name) + ': it grows up sooner.' : 'A big helping of love for the pet at your side (bring one along).'}</small><div class="seg"><button class="btn g-gem" data-act="buy" data-kind="treat" data-id="${act ? act.id : ''}"${act ? '' : ' disabled'}>${price({ gems: CFG.treatGems })}</button>${ads ? `<button class="btn g-purple" data-act="adtreat"${act && wait <= 0 ? '' : ' disabled'}>${wait > 0 ? 'FREE again in ' + clock(wait) : 'FREE for a short ad'}</button>` : ''}</div></div>
                </div>`;
            }
            if (panelTab === 'home') {
                const cur = S.slots | 0, next = SLOTS[cur + 1];
                return `<div class="cards"><div class="card big"><i class="sw ic-home"></i><b>${next ? 'A BIGGER PET ROOM' : 'THE BIGGEST PET ROOM IN TOWN'}</b><small>You have room for ${SLOTS[cur].n} pets${next ? '. The next room makes it ' + next.n + '.' : '.'}</small>${next ? `<button class="btn ${next.gems ? 'g-gem' : 'g-yellow'}" data-act="buy" data-kind="slot" data-id="">${price(next)}</button>` : ''}</div></div>
                    <div class="rows">${SLOTS.map((s, i) => `<div class="row${i <= cur ? ' done' : ''}"><i class="ric ic-${i <= cur ? 'check' : 'bed'}"></i><div class="rmid"><b>Room for ${s.n} pets</b></div><small class="gold">${i <= cur ? 'Yours' : price(s)}</small></div>`).join('')}</div>`;
            }
            const kind = panelTab === 'saddle' ? 'saddle' : panelTab === 'trail' ? 'trail' : 'acc';
            const list = kind === 'saddle' ? SADDLES : kind === 'trail' ? TRAILS.filter((t) => t.id !== 'none') : ACCS, owned = kind === 'saddle' ? own.saddle : kind === 'trail' ? own.trails : own.acc;
            const note = kind === 'acc' ? (act ? `New things go straight onto ${esc(act.name)}. Dress your other pets from PETS.` : 'Bring a pet along to try things on.') : kind === 'saddle' ? 'A saddle is for every pet you ride. Better ones are faster.' : 'A trail follows you as you run and ride.';
            return `<div class="banner">${note}</div><div class="cards">${list.map((it) => {
                const has = !!(owned && owned[it.id]) || (kind === 'saddle' && it.id === SADDLES[0].id);
                const using = kind === 'saddle' ? S.saddle === it.id : kind === 'trail' ? TRAILS[S.trail] && TRAILS[S.trail].id === it.id : !!act && act.acc === it.id;
                const desc = kind === 'saddle' ? (it.speed > 1 ? '+' + Math.round((it.speed - 1) * 100) + '% riding speed' : 'Soft and comfy') : kind === 'trail' ? 'Behind you as you go' : 'For your pet';
                let btn;
                if (has) {
                    if (kind === 'acc') btn = !act ? '<button class="btn" disabled>OWNED</button>' : using ? `<button class="btn g-grey" data-act="acc" data-id="${act.id}" data-acc="">TAKE OFF</button>` : `<button class="btn g-green" data-act="acc" data-id="${act.id}" data-acc="${it.id}">PUT ON</button>`;
                    else if (kind === 'saddle') btn = using ? '<button class="btn" disabled>IN USE</button>' : `<button class="btn g-green" data-act="equip" data-kind="saddle" data-id="${it.id}">USE</button>`;
                    else btn = using ? `<button class="btn g-grey" data-act="equip" data-kind="trail" data-id="none">TAKE OFF</button>` : `<button class="btn g-green" data-act="equip" data-kind="trail" data-id="${it.id}">USE</button>`;
                } else if (it.hunt) btn = huntNeed(it);
                else btn = `<button class="btn ${it.gems ? 'g-gem' : 'g-yellow'}" data-act="buy" data-kind="${kind}" data-id="${it.id}">${price(it)}</button>`;
                return `<div class="card${has ? ' own' : ''}${using ? ' using' : ''}"><i class="sw" style="background:center/contain no-repeat ${itemIcon(kind, it)}"></i><b>${esc(it.name)}</b><small>${desc}</small>${btn}</div>`;
            }).join('')}</div>`;
        }
        case 'jobs': {
            const sh = S.shift && CF.job(S.shift.id);
            const head = sh ? `<div class="banner">${sh.icon} On shift: <b>${esc(sh.name)}</b> · step ${Math.min(S.shift.steps.length, S.shift.i + 1)} of ${S.shift.steps.length} <button class="btn g-red" data-act="quitjob">STOP</button></div>` : `<div class="banner">Pick a job and follow the arrow. Every 5 shifts you're promoted (more pay). New jobs open as you level up.</div>`;
            return head + `<div class="rows">${JOBS.map((j) => {
                const shifts = (S.jobs || {})[j.id] | 0, rk = rankOf(shifts), lock = lvl < j.lvl;
                const need = j.grown ? ' · ride a Grown pet' : j.pet ? ' · bring a pet' : '';
                return `<div class="row${lock ? ' lock' : ''}"><div class="ric">${j.icon}</div><div class="rmid"><b>${esc(j.name)}</b><small>${esc(j.text)}</small><small class="gold">${lock ? 'Opens at Level ' + j.lvl : RANKS[rk] + ' · ' + shifts + ' shifts · ' + fmt(jobPay(j, shifts, S)) + ' coins a stop' + need}</small></div>${lock ? '<i class="ric ic-lock"></i>' : `<button class="btn g-green" data-act="startjob" data-id="${j.id}"${sh ? ' disabled' : ''}>WORK</button>`}</div>`;
            }).join('')}</div>`;
        }
        case 'quests': {
            const q = questAt(S.qi || 0), v = Math.min(S.qv || 0, q.n);
            const dq = (S.dq && S.dq.list) || [];
            return `<div class="qcard"><small>QUEST ${(S.qi || 0) + 1}</small><b>${esc(q.text)}</b>${bar(v / q.n, fmt(v) + ' / ' + fmt(q.n))}<small class="gold">Reward: ${rewardTxt(q)}</small></div>
                <h3>DAILY QUESTS <small>· new ones in ${clock(dayLeft(net.now()))}</small></h3>
                <div class="rows">${dq.map((d) => { const D = dailyDef(d.id); if (!D) return ''; return `<div class="row${d.c ? ' done' : ''}"><i class="ric ic-${d.c ? 'check' : 'star'}"></i><div class="rmid"><b>${esc(D.text)}</b>${bar(d.p / D.n, fmt(d.p) + ' / ' + fmt(D.n))}</div><small class="gold">${rewardTxt(D)}</small></div>`; }).join('')}</div>
                <h3>SO FAR</h3><div class="stats"><span>Pets adopted: <b>${S.adopts || 0}</b></span><span>Raised to Grown: <b>${S.raised || 0}</b></span><span>Times cared: <b>${fmtComma(S.cares || 0)}</b></span><span>Fetches: <b>${fmtComma(S.fetches || 0)}</b></span><span>Clover Runs: <b>${S.races || 0}</b></span><span>Best run: <b>${S.best ? raceClock(S.best) : 'none yet'}</b></span><span>Coins earned: <b>${fmt(S.coinsAll || 0)}</b></span><span>Job shifts: <b>${S.shifts || 0}</b></span></div>`;
        }
        case 'finds': {
            const hint = { paws: 'They shine gold and turn in the air: up Breezy Hill, at the end of the pier, round the edges of town.', toys: 'Squeaky toys get dropped by benches, behind barns and in gardens. One is at home!', chicks: 'Listen for peeping round the farm, the camp and the park.' };
            return `<div class="banner">Hidden all over Paw Haven. Each one pays Coins; find a whole set for its prize.</div><div class="rows">${HUNT_KEYS.map((k) => {
                const H = HUNTS[k], n = Object.keys((S.hunts && S.hunts[k]) || {}).length, done = n >= H.n;
                return `<div class="row${done ? ' done' : ''}"><div class="ric">${H.icon}</div><div class="rmid"><b>${esc(H.name)}</b>${bar(n / H.n, done ? 'All found!' : n + ' / ' + H.n)}<small>${esc(hint[k])}</small><small class="gold">Prize: ${esc(H.rewardName)}</small></div></div>`;
            }).join('')}<div class="row"><i class="ric ic-gift"></i><div class="rmid"><b>Treat baskets grabbed: ${S.drops || 0}</b><small>Every couple of minutes a few float down on balloons, under a beam of light. Be the first there!</small></div></div></div>`;
        }
        case 'daily': {
            const st = dailyStatus(S.daily, net.now());
            return `<div class="banner">Come back every day! Day ${st.day + 1} of 7${st.can ? ' is ready' : ': see you tomorrow'}.</div><div class="days">${DAILY.map((d, i) => `<div class="day${i < st.day ? ' got' : ''}${i === st.day ? (st.can ? ' now' : ' got') : ''}"><small>DAY ${i + 1}</small><i class="ic-${d.gems && !d.coins ? 'gem' : 'coin'}"></i><span>${rewardTxt(d)}</span></div>`).join('')}</div>
                <button class="btn g-green wide" data-act="daily"${st.can ? '' : ' disabled'}>${st.can ? 'CLAIM' : 'COME BACK TOMORROW'}</button>`;
        }
        case 'gifts': {
            const secs = (S.sessionSecs || 0) + (Date.now() - (S.profileAt || Date.now())) / 1000;
            return `<div class="banner">Free gifts, the longer you play this time.</div><div class="days">${GIFTS.map((g, i) => { const got = S.gifts && S.gifts[i], ready = secs >= g.min * 60; return `<div class="day${got ? ' got' : ready ? ' now' : ''}"><small>${g.min} MIN</small><i class="ic-${got ? 'check' : 'gift'}"></i><span>${rewardTxt(g)}</span>${got ? '' : ready ? `<button class="btn g-green" data-act="gift" data-i="${i}">OPEN</button>` : `<small>${clock(g.min * 60 - secs)}</small>`}</div>`; }).join('')}</div>`;
        }
        case 'codes':
            return `<div class="banner">Got a code? Type it in!</div><div class="codeRow"><input id="codeIn" type="text" maxlength="20" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn g-green" data-act="code">REDEEM</button></div><div id="codeRes"></div>`;
        case 'settings': {
            const v = getVolumes(), q = getQuality();
            return `<div class="rows">
                <div class="row"><i class="ric ic-music"></i><div class="rmid"><b>Music</b><input type="range" min="0" max="100" value="${Math.round(v.music * 100)}" data-act="vol" data-k="music"></div><button class="btn ${musicMuted() ? 'g-grey' : 'g-green'}" data-act="music">${musicMuted() ? 'OFF' : 'ON'}</button></div>
                <div class="row"><i class="ric ic-sound"></i><div class="rmid"><b>Sounds</b><input type="range" min="0" max="100" value="${Math.round(v.sfx * 100)}" data-act="vol" data-k="sfx"></div><button class="btn ${soundOff() ? 'g-grey' : 'g-green'}" data-act="sound">${soundOff() ? 'OFF' : 'ON'}</button></div>
                <div class="row"><i class="ric ic-screen"></i><div class="rmid"><b>Graphics</b><div class="seg">${['low', 'medium', 'high'].map((k) => `<button class="btn ${q === k ? 'g-blue' : 'g-soft'}" data-act="quality" data-k="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div></div></div>
                <div class="row"><i class="ric ic-camera"></i><div class="rmid"><b>Camera speed</b><input type="range" min="10" max="300" value="${Math.round((actions.camSens ? actions.camSens() : 1) * 100)}" data-act="cam"></div></div>
                <div class="row"><i class="ric ic-clock"></i><div class="rmid"><b>Show FPS</b></div><button class="btn ${$('#fps').hidden ? 'g-grey' : 'g-green'}" data-act="fps">${$('#fps').hidden ? 'OFF' : 'ON'}</button></div>
            </div><div class="seg"><button class="btn g-orange" data-act="home"><i class="ic-home pi"></i> GO HOME</button><button class="btn g-purple" data-act="boards"><i class="ic-trophy pi"></i> TOWN BOARDS</button></div>`;
        }
        case 'boards': {
            const B = boardsData || {};
            return `<div class="boards">${LEADERBOARDS.map((l) => `<div class="board"><b>${esc(l.label)}</b>${((B[l.id] || []).slice(0, 8).map((r, i) => `<div class="brow"><span>${i + 1}. ${esc(r.n)}</span><b>${l.format === 'time' ? raceClock(r.v) : fmt(r.v)}</b></div>`).join('')) || '<small>Be the first!</small>'}<button class="btn g-yellow" data-act="board" data-id="${l.id}">OPEN</button></div>`).join('')}</div>`;
        }
    }
    return '';
}
let boardsData = null;
export function setBoardsData(m) { boardsData = m; if (panelIs('boards')) refreshPanels(); }
async function doAct(a, d) {
    switch (a) {
        case 'buy': sfx('click'); net.send('buy', { kind: d.kind, id: d.kind === 'treat' ? +d.id || 0 : d.id }); break;
        case 'equip': sfx('equip'); net.send('equip', { kind: d.kind, id: d.id }); break;
        case 'acc': sfx('equip'); net.send('petAcc', { id: +d.id, acc: d.acc || '' }); break;
        case 'side': sfx('click'); net.send('petActive', { id: +d.id || 0 }); break;
        case 'rename': { const pet = (S.pets || []).find((x) => x.id === +d.id); if (pet) askText('A new name for ' + pet.name, pet.name, 'RENAME', (v) => net.send('petName', { id: pet.id, name: v })); break; }
        case 'bed': closeTop(); if (actions.bedMode) actions.bedMode(+d.id); break;
        case 'bye': { const pet = (S.pets || []).find((x) => x.id === +d.id); if (pet) askConfirm('heart', 'Say goodbye to ' + pet.name + '?', pet.name + ' goes to a loving new family (and stays in your Album). You get ' + fmt(rehomePay(pet)) + ' Coins as a thank-you.', 'GOODBYE', () => net.send('petRehome', { id: pet.id })); break; }
        case 'shop': openPanel('shop', d.tab2 || 'dress'); break;
        case 'dress': sfx('click'); panelTab = 'dress:' + d.id; renderPanel(); break;
        case 'back': sfx('click'); panelTab = ''; renderPanel(); break;
        case 'x2': sfx('click'); net.send('x2', {}); break;
        case 'adx2': case 'adtreat': {
            const r = await BX.showRewarded(a === 'adx2' ? 'x2-coins' : 'grow-treat');
            if (r.status === 'completed') net.send(a, { token: r.rewardToken || '' }); else toast('No ad right now: try again later', '#ee7d68');
            break;
        }
        case 'startjob': sfx('click'); net.send('jobStart', { id: d.id }); closeTop(); break;
        case 'quitjob': sfx('close'); net.send('jobQuit', {}); break;
        case 'daily': sfx('reward'); net.send('daily', {}); setTimeout(() => { if (panelIs('daily')) closeTop(); }, 600); break;
        case 'gift': sfx('reward'); net.send('gift', { i: +d.i }); break;
        case 'code': { const v = ($('#codeIn') || {}).value || ''; if (v.trim()) net.send('code', { code: v.trim() }); else codeResult({ ok: false, text: 'Type a code in the box first' }); break; }
        case 'board': if (!BX.openLeaderboard(d.id)) openPanel('boards'); break;
        case 'boards': openPanel('boards'); break;
        case 'music': toggleMusic(); renderPanel(true); BX.saveSettings({ music_volume: musicMuted() ? 0 : Math.round(getVolumes().music * 100) }); break;
        case 'sound': toggleSound(); renderPanel(true); break;
        case 'vol': setVolume(d.k || 'music', (+d.v || 0) / 100); break;
        case 'quality': setQuality(d.k); if (actions.onQuality) actions.onQuality(d.k); BX.saveSettings({ graphics_quality: d.k[0].toUpperCase() + d.k.slice(1) }); renderPanel(true); break;
        case 'cam': if (actions.setCamSens) actions.setCamSens((+d.v || 100) / 100); break;
        case 'fps': if (actions.setShowFps) actions.setShowFps($('#fps').hidden); renderPanel(true); break;
        case 'home': closeTop(); if (actions.goHome) actions.goHome(); break;
    }
}
export function askConfirm(icon, title, text, btn, fn) {
    const c = $('#confirm');
    c.innerHTML = `<div class="panel small"><i class="sw ic-${icon}"></i><b class="big">${esc(title)}</b><small>${esc(text)}</small><div class="seg"><button class="btn g-grey" data-no>NOT NOW</button><button class="btn g-green" data-yes>${esc(btn)}</button></div></div>`;
    c.hidden = false;
    actions.tapOn(c.querySelector('[data-no]'), () => { sfx('close'); c.hidden = true; });
    actions.tapOn(c.querySelector('[data-yes]'), () => { sfx('click'); c.hidden = true; fn(); });
}
// a name typed in (a pet renamed)
export function askText(title, value, btn, fn) {
    const c = $('#confirm');
    c.innerHTML = `<div class="panel small"><i class="sw ic-pets"></i><b class="big">${esc(title)}</b><div class="nameRow"><input id="renameIn" type="text" maxlength="${CFG.nameMax}" value="${esc(value)}" autocomplete="off" spellcheck="false"></div><div class="seg"><button class="btn g-grey" data-no>CANCEL</button><button class="btn g-green" data-yes>${esc(btn)}</button></div></div>`;
    c.hidden = false;
    const inp = c.querySelector('#renameIn'), ok = () => { const v = cleanPetName(inp.value); c.hidden = true; if (v) { sfx('click'); fn(v); } };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    actions.tapOn(c.querySelector('[data-no]'), () => { sfx('close'); c.hidden = true; });
    actions.tapOn(c.querySelector('[data-yes]'), ok);
}
export function notEnough(m) {
    sfx('denied');
    const c = $('#confirm'), gems = m.cur === 'gems';
    c.innerHTML = `<div class="panel small"><i class="sw ic-${gems ? 'gem' : 'coin'}"></i><b class="big">Not enough ${gems ? 'Gems' : 'Coins'}</b><small>You need ${fmtComma(m.need)} more for ${esc(m.name)}. ${gems ? 'Gems come from pets growing up, quests, daily rewards and gifts.' : 'Look after your pets, work a job shift, grab treat baskets and find hidden things!'}</small><div class="seg"><button class="btn g-green" data-ok>OK</button></div></div>`;
    c.hidden = false;
    actions.tapOn(c.querySelector('[data-ok]'), () => { c.hidden = true; });
}
export function codeResult(m) {
    const el = $('#codeRes');
    if (el) { el.textContent = m.text; el.style.color = m.ok ? '#3f9a55' : '#c2493a'; }
    toast(m.text, m.ok ? '#58b46a' : '#ee7d68');
    if (m.ok) sfx('reward'); else sfx('denied');
}

// ----- the cards over the game (one at a time: the next waits its turn) -----
let cardOn = false, cardKind = '', talk = null;
const cardQueue = [];
export const cardOpen = () => cardOn;
export function closeCard(silent) {
    const el = $('#card');
    // (a card that is on screen is always closed by this, whatever the flags say: a flag cleared without hiding the card can never leave
    // it stuck on screen with buttons that do nothing)
    if (!cardOn && el.hidden) return false;
    const onClose = cardOnClose; cardOnClose = null;
    cardOn = false; friend = null; talk = null; el.hidden = true;
    if (onClose && !silent) onClose();
    // (the close handler may have opened a card of its own)
    if (cardOn) return true;
    const next = cardQueue.shift();
    if (next) { showCard(next.html, next.buttons, next.o); return true; }
    BX.hideAdScreen();
    if (actions.onCard) actions.onCard(false);
    return true;
}
let cardOnClose = null;
// o: { kind: 'results' | 'panel', rar (the colour along its top), cls, onClose (closed without a button: ESC), queue (false: replaces) }
function showCard(html, buttons, o) {
    o = o || {};
    if (cardOn && o.queue !== false) { cardQueue.push({ html, buttons, o }); return; }
    const c = $('#card');
    c.innerHTML = `<div class="panel cardp ${o.cls || ''}"${o.rar ? ` style="--rar:${o.rar}"` : ''}>${html}${buttons.length ? `<div class="seg">${buttons.map((b, i) => `<button class="btn ${b.cls || 'g-green'}" data-b="${i}"${b.def ? ' data-def' : ''}${b.off ? ' disabled' : ''}>${b.text}</button>`).join('')}</div>` : ''}</div>`;
    c.hidden = false; cardOn = true; cardKind = o.kind || 'results'; cardOnClose = o.onClose || null; friend = null; talk = null;
    buttons.forEach((b, i) => actions.tapOn(c.querySelector(`[data-b="${i}"]`), () => { sfx('click'); if (b.keep) { if (b.fn) b.fn(); return; } cardOnClose = null; if (b.next) { cardOn = false; b.next(); } else closeCard(); if (b.fn) b.fn(); }));
    if (actions.onCard) actions.onCard(true, cardKind);
}
// the card's main button, from the keyboard (Enter / E): the one marked, else the last
export function cardDefault() {
    if (!cardOn) return;
    const c = $('#card'), el = c.querySelector('[data-def]:not(:disabled)') || [...c.querySelectorAll('[data-b]:not(:disabled)')].pop();
    if (el) el.click();
}
// a kennel's animal: who it is, the gift to the Center, MAKE FRIENDS
// m: { sp, stall, fee, why ('' | 'room' | 'coins'), need }; onYes(), onNo()
export function meetCard(m, onYes, onNo) {
    const sp = species(m.sp), R = RARITY[sp.rar];
    const feeLine = m.fee > 0 ? `<div class="fee">A gift to the Center: <i class="ic-coin pi"></i>${fmtComma(m.fee)}</div>` : `<div class="fee free">${m.first ? 'Your first friend: FREE' : 'FREE to a good home'}</div>`;
    const why = m.why === 'room' ? '<small class="gold">No room at home just now. Make more room from PETS.</small>' : m.why === 'coins' ? `<small class="gold">You need ${fmtComma(m.need)} more Coins.</small>` : '';
    showCard(`<div class="mpic"><i class="${pt(m.sp, 0)}"></i></div><span class="rar">${R.name}</span><b class="big">${esc(sp.name)}</b><small>${esc(SPECIES_LINE[m.sp] || '')}${sp.fly ? ' It will fly when it is Grown.' : ''}</small>${feeLine}${why}`,
        [{ text: 'NOT NOW', cls: 'g-grey', fn: onNo }, m.why === 'room' ? { text: 'MORE ROOM', cls: 'g-yellow', fn: () => { if (onNo) onNo(); openPanel('pets'); } } : { text: 'MAKE FRIENDS', off: !!m.why, next: onYes }],
        { kind: 'panel', rar: R.color, onClose: onNo, queue: false });
}
// making friends: a heart drifts along a bar; offer your hand while it's in the green, three times (a miss just tries again)
let friend = null;
export const friendOn = () => !!friend;
export function friendCard(sp, onDone, onNo, onHit) {
    const S0 = species(sp), R = RARITY[S0.rar];
    showCard(`<div class="mpic sm"><i class="${pt(sp, 0)}"></i></div><b class="big">Say hello to the ${esc(S0.name)}</b><small>Offer your hand when the heart is in the green.</small>
        <div id="fMeter"><i id="fHeart" class="ic-heart"></i></div><div id="fDots"><i class="ic-heart"></i><i class="ic-heart"></i><i class="ic-heart"></i></div><div id="fMsg"></div>`,
        [{ text: 'NOT NOW', cls: 'g-grey', fn: onNo }, { text: 'OFFER YOUR HAND', keep: true, fn: () => friendPress() }], { kind: 'panel', rar: R.color, onClose: onNo, queue: false });
    friend = { t: Math.random() * 3, n: 0, v: 0, onDone, onHit, lock: 0, heart: $('#fHeart'), px: null };
}
function friendTick(dt) {
    const f = friend;
    // (the third hello: the card has had its moment ("You made a friend!") and closes by itself, then the game goes on to the guide line)
    if (f.lock > 0) { f.lock -= dt; if (f.lock <= 0 && f.n >= 3) { const done = f.onDone; cardOnClose = null; closeCard(true); done(); } return; }
    f.t += dt * (1.9 + f.n * 0.35);
    f.v = Math.sin(f.t);
    const px = Math.round(f.v * 820) / 100;
    if (px !== f.px) { f.px = px; f.heart.style.transform = `translateX(${px}rem)`; }
}
export function friendPress() {
    const f = friend;
    if (!f || f.lock > 0) return;
    const good = Math.abs(f.v) < 0.34, msg = $('#fMsg'), dots = $('#fDots');
    if (good) {
        f.n++; f.lock = f.n >= 3 ? 0.9 : 0.45;
        if (dots && dots.children[f.n - 1]) dots.children[f.n - 1].classList.add('on');
        if (msg) { msg.style.color = '#3f9a55'; msg.textContent = f.n >= 3 ? 'You made a friend!' : f.n === 1 ? 'It sniffs your hand...' : 'A happy wiggle!'; }
        sfx(f.n >= 3 ? 'reward' : 'heart');
        if (f.onHit) f.onHit(f.n);
    } else {
        f.lock = 0.3;
        if (msg) { msg.style.color = '#b07a10'; msg.textContent = 'Almost! Wait for the green.'; }
        sfx('tap');
    }
}
// QA: where the heart is (-1..1: the green is the middle third), how many hellos so far
export const friendState = () => (friend ? { v: friend.v, n: friend.n, lock: friend.lock } : null);
// QA: the make-friends game won at once
export function friendWin() { const f = friend; if (!f) return false; f.n = 3; f.lock = 0.01; return true; }
// its name: a box to type in, three ideas, a dice for another
// o: { title, sub, btn } (its words: the defaults are for a friend made at a kennel)
export function nameCard(sp, onName, onNo, o) {
    o = o || {};
    const S0 = species(sp), R = RARITY[S0.rar];
    const pick3 = () => { const pool = PET_NAMES.slice(), out = []; while (out.length < 3) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); return out; };
    const first = pick3();
    showCard(`<div class="mpic sm"><i class="${pt(sp, 0)}"></i></div><b class="big">${esc(o.title || 'You made a friend!')}</b><small>${esc(o.sub || 'What will you call your ' + S0.name + '?')}</small>
        <div class="nameRow"><input id="petNameIn" type="text" maxlength="${CFG.nameMax}" value="${first[0]}" autocomplete="off" spellcheck="false"><button class="btn g-soft" id="nameDice" title="Another name"><i class="ic-dice pi"></i></button></div>
        <div class="seg sugg" id="nameSugg">${first.map((n) => `<button class="btn g-soft" data-name="${n}">${n}</button>`).join('')}</div>`,
        [{ text: o.btn || 'TAKE IT HOME', keep: true, fn: () => ok() }], { kind: 'panel', rar: R.color, onClose: onNo, queue: false });
    const c = $('#card'), inp = c.querySelector('#petNameIn');
    const ok = () => { const v = cleanPetName(inp.value) || PET_NAMES[Math.floor(Math.random() * PET_NAMES.length)]; cardOnClose = null; closeCard(); onName(v); };
    const wireSugg = () => { for (const b of c.querySelectorAll('[data-name]')) actions.tapOn(b, () => { sfx('click'); inp.value = b.dataset.name; }); };
    wireSugg();
    actions.tapOn(c.querySelector('#nameDice'), () => { sfx('click'); const n = pick3(); inp.value = n[0]; c.querySelector('#nameSugg').innerHTML = n.map((x) => `<button class="btn g-soft" data-name="${x}">${x}</button>`).join(''); wireSugg(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
}
// a talk with one of the Rescue Center's people: their question, your three answers, their reply, on to the next one; then their closing
// line and a button. o: { who, role, face ('juniper' | 'basil'), steps: [{ q, a: [[text, reply] | [text, good (0 | 1), reply], ...] }], done (the closing
// line), btn (the closing button's words), onDone(answers: [index, ...]), onNo (closed without finishing) }. An answer with three parts is an
// interview answer: a good one gives your new friend love to start with (CFG.interviewLove)
export const talkOn = () => !!talk && cardOn;
export function talkCard(o) {
    showCard(`<div class="who"><i class="ic-${o.face}"></i><div><b>${esc(o.who)}</b><small>${esc(o.role)}</small></div><div class="steps">${o.steps.map(() => '<i></i>').join('')}</div></div><div class="say" id="talkSay"></div><div class="answers" id="talkAns"></div>`,
        [], { kind: 'panel', cls: 'talk', onClose: o.onNo, queue: false });
    talk = { o, i: 0, answers: [], lock: false, say: $('#talkSay'), ans: $('#talkAns'), dots: [...$('#card').querySelectorAll('.steps i')], picked: -1 };
    talkStep();
}
function talkStep() {
    const t = talk, s = t.o.steps[t.i];
    t.lock = false; t.picked = -1;
    t.dots.forEach((d, k) => d.classList.toggle('on', k <= t.i));
    t.say.className = 'say'; t.say.textContent = s.q;
    t.ans.innerHTML = s.a.map((a, k) => `<button class="btn" data-k="${k}">${esc(a[0])}</button>`).join('');
    t.ans.querySelectorAll('button').forEach((b, k) => actions.tapOn(b, () => talkPick(k)));
}
// answer number k (0..2) to the question on the card (also the keys 1, 2, 3)
export function talkPick(k) {
    const t = talk;
    if (!t || !cardOn || t.lock) return false;
    const s = t.o.steps[t.i], a = s.a[k];
    if (!a) return false;
    t.lock = true; t.picked = k; t.answers.push(k);
    const interview = a.length === 3, good = interview ? !!a[1] : true, reply = interview ? a[2] : a[1];
    [...t.ans.children].forEach((b, j) => { b.disabled = j !== k; b.classList.toggle('picked', j === k); });
    t.say.className = 'say ' + (good ? 'reply' : 'tip');
    t.say.innerHTML = esc(reply) + (interview && good ? `<span class="plus">+${CFG.interviewLove} love for your new friend</span>` : '');
    sfx(interview && good ? 'heart' : 'tap');
    const last = t.i >= t.o.steps.length - 1, next = document.createElement('button');
    next.className = 'btn go'; next.textContent = last ? 'NEXT' : 'NEXT QUESTION'; next.setAttribute('data-def', ''); next.setAttribute('data-b', 'n');
    t.ans.appendChild(next);
    actions.tapOn(next, () => { sfx('click'); if (last) talkEnd(); else { t.i++; talkStep(); } });
    return true;
}
function talkEnd() {
    const t = talk, o = t.o;
    t.lock = true;
    t.dots.forEach((d) => d.classList.add('on'));
    t.say.className = 'say reply'; t.say.textContent = o.done;
    t.ans.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'btn go'; b.textContent = o.btn; b.setAttribute('data-def', ''); b.setAttribute('data-b', 'n');
    t.ans.appendChild(b);
    actions.tapOn(b, () => { sfx('reward'); const answers = t.answers; cardOnClose = null; closeCard(); if (o.onDone) o.onDone(answers); });
}
// QA: where the talk is: { i (the question), n (how many), picked (-1 while waiting), answers }
export const talkState = () => (talk ? { i: talk.i, n: talk.o.steps.length, picked: talk.picked, answers: talk.answers.slice(), lock: talk.lock } : null);
// the certificate of adoption (m: the server's 'adopted': { pet, love, good, cert: { player, sp, date } }); onGo: the button, "Take us home!"
export function certCard(m, onGo) {
    const c = m.cert, sp = species(c.sp) || SPECIES[0], when = new Date(c.date || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const [sign, role] = CERTIFICATE.sign.split(', '), line = esc(CERTIFICATE.line).replace('{player}', `<b>${esc(c.player)}</b>`).replace('{animal}', `<b>${esc(sp.name)}</b>`);
    showCard(`<div class="sheet"><span class="ctr">${esc(CENTER_NAME)}</span><h2>${esc(CERTIFICATE.title)}</h2><div class="mpic"><i class="${pt(c.sp, 0)}"></i></div><div class="line">${line}</div>
        <div class="foot"><div class="date"><b>${esc(when)}</b>Date</div><div class="sign"><b>${esc(sign)}</b>${esc(role || '')}</div></div><div class="stamp">${esc(CERTIFICATE.stamp).replace(' ', '<br>')}</div></div>
        ${m.love ? `<div class="love">${m.good} caring answer${m.good === 1 ? '' : 's'}: +${m.love} love to start with</div>` : ''}`,
        [{ text: 'Take us home!', def: true, fn: onGo }], { kind: 'results', cls: 'cert', rar: '#d8b050' });
}
// a pet has grown: a small card for Junior and Teen, a bigger one for Grown
export function growCard(m) {
    const sp = species(m.sp), R = RARITY[sp.rar], grown = m.stage >= GROWN;
    showCard(`<div class="mpic${grown ? '' : ' sm'}"><i class="${pt(m.sp, m.stage)}"></i></div><small>${esc(sp.name)}</small><b class="${grown ? 'huge' : 'big'}">${esc(m.name)} ${grown ? 'is all grown up!' : 'grew into a ' + STAGES[m.stage] + '!'}</b>
        ${grown ? `<b class="big">You can ride ${esc(m.name)} now!</b><small>Stand by ${esc(m.name)} and press RIDE${sp.fly ? ', then hold JUMP to fly' : ''}.</small>` : `<small>${m.stage === 1 ? 'Bigger paws, bigger appetite. Keep the love coming!' : 'Nearly there: one more stage and you can ride!'}</small>`}
        <div class="rewards"><span><i class="ic-coin pi"></i>+${fmt(m.coins)}</span>${m.gems ? `<span><i class="ic-gem pi"></i>+${m.gems}</span>` : ''}</div>`,
        [{ text: grown ? 'HOORAY!' : 'LOVELY!' }], { kind: 'results', rar: R.color });
}
export function raceCard(m) {
    showCard(`<i class="medal ic-medal${m.medal}"></i><b class="huge">${m.medal < 3 ? RACE.names[m.medal].toUpperCase() + ' MEDAL!' : 'YOU FINISHED!'}</b>${m.pb ? '<b class="gold">A new best time!</b>' : ''}
        <div class="times"><span>Your time</span><b>${raceClock(m.ms)}</b><span>Your best</span><b>${raceClock(m.best || m.ms)}</b>${m.medal > 0 ? `<span>${RACE.names[m.medal - 1]} at</span><b>${raceClock(RACE.medals[m.medal - 1] * 1000)}</b>` : ''}</div>
        <div class="rewards"><span><i class="ic-coin pi"></i>+${fmt(m.coins)}</span>${m.gems ? `<span><i class="ic-gem pi"></i>+${m.gems}</span>` : ''}</div>`,
        [{ text: 'LEADERBOARD', cls: 'g-yellow', keep: true, fn: () => { if (!BX.openLeaderboard('trail')) { closeCard(); openPanel('boards'); } } }, { text: 'DONE' }], { kind: 'results', rar: '#ffc93a' });
}
export function shiftCard(m) {
    const J = m.J;
    showCard(`<div class="cic">${J.icon}</div><b class="big">Shift done!</b><small>${esc(J.name)} · ${m.shifts} shifts</small>${m.rankUp >= 0 ? `<b class="gold">Promoted: ${RANKS[m.rankUp]}! More pay.</b>` : ''}`,
        [{ text: 'DONE', cls: 'g-grey', def: true }, { text: 'WORK AGAIN', fn: () => net.send('jobStart', { id: J.id }) }], { kind: 'results', rar: '#58b46a' });
}

// ----- warm-up: every panel and card painted once behind the loading screen -----
export function warmPanels(lite) {
    const saved = panel, savedTab = panelTab;
    const kinds = lite ? [['pets', ''], ['shop', 'dress'], ['album', '']] : [...Object.keys(TITLES).map((k) => [k, k === 'shop' ? 'dress' : '']), ...SHOP_TABS.slice(1).map(([t]) => ['shop', t])];
    const holder = document.createElement('div');
    holder.className = 'warmui'; holder.style.position = 'fixed'; holder.style.inset = '0';
    for (const [k, tab] of kinds) { panel = k; panelTab = tab; const d = document.createElement('div'); d.className = 'overlay'; d.innerHTML = `<div class="panel p-${k}"><div class="phead"><i class="ic-${TITLES[k][1]} pic"></i><b>${TITLES[k][0]}</b><button class="x">✕</button></div>${tabsOf()}<div class="pbody">${bodyOf()}</div></div>`; holder.appendChild(d); }
    panel = saved; panelTab = savedTab;
    // the cards' own pieces: the medals, the hearts, the meter
    const d = document.createElement('div'); d.className = 'overlay';
    d.innerHTML = `<div class="panel cardp"><div class="mpic"></div><span class="rar">Rare</span><b class="big">Hello</b><b class="huge">HOORAY</b><div class="fee">FREE</div><div id="fMeterW" style="position:relative;height:2rem"><i class="ic-heart" style="position:absolute;width:2.6rem;height:2.6rem"></i></div>${[0, 1, 2, 3].map((i) => `<i class="medal ic-medal${i}"></i>`).join('')}<div class="times"><span>Your time</span><b>0:00.00</b></div><div class="rewards"><span><i class="ic-coin pi"></i>+1</span><span><i class="ic-gem pi"></i>+1</span></div>${JOBS.map((j) => j.icon).join('')}${HUNT_KEYS.map((k) => HUNTS[k].icon).join('')}</div>`;
    holder.appendChild(d);
    // the visit's cards: a talk (who, steps, bubbles, answers), the certificate (paper, border, stamp, signature)
    const t = document.createElement('div'); t.className = 'overlay';
    t.innerHTML = `<div class="panel cardp talk"><div class="who"><i class="ic-juniper"></i><div><b>Juniper</b><small>Front desk</small></div><div class="steps"><i class="on"></i><i></i><i></i></div></div><div class="say reply">Welcome to Sunny Hills! <span class="plus">+12 love</span></div><div class="answers"><button class="btn picked">Yes</button><button class="btn" disabled>No</button></div></div>`;
    holder.appendChild(t);
    const cx = document.createElement('div'); cx.className = 'overlay';
    cx.innerHTML = `<div class="panel cardp cert"><div class="sheet"><span class="ctr">${esc(CENTER_NAME)}</span><h2>${esc(CERTIFICATE.title)}</h2><div class="mpic"></div><div class="line"><b>Name</b> ${esc(CERTIFICATE.line)}</div><div class="foot"><div class="date"><b>1 January 2026</b>Date</div><div class="sign"><b>Basil</b>Adoption Counselor</div></div><div class="stamp">WELCOME<br>HOME</div></div><div class="love">3 caring answers: +36 love</div></div>`;
    holder.appendChild(cx);
    document.body.appendChild(holder);
    // (the trip and waiting bars drawn once, then put back)
    const bars = ['#tripBar', '#waitBar'].map((q) => $(q)), was = bars.map((e) => e.hidden);
    bars.forEach((e) => { e.hidden = false; });
    return () => { holder.remove(); bars.forEach((e, i) => { e.hidden = was[i]; }); };
}

// ----- the HUD's buttons -----
function wire() {
    mapBg = mapBackground();
    // (where the coins fly to: measured again when the screen turns or the window changes, never in a frame)
    let rsT = 0;
    addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (!$('#hud').hidden) measureHud(); }, 250); });
    const b = (sel, fn) => { const el = $(sel); if (el) actions.tapOn(el, () => { sfx('click'); el.blur(); fn(); }); };
    b('#bPets', () => openPanel('pets')); b('#bAlbum', () => openPanel('album')); b('#bShop', () => openPanel('shop')); b('#bJobs', () => openPanel('jobs')); b('#bQuests', () => openPanel('quests'));
    b('#bFinds', () => openPanel('finds')); b('#bDaily', () => openPanel('daily')); b('#bCodes', () => openPanel('codes')); b('#bGift', () => openPanel('gifts')); b('#bSettings', () => openPanel('settings'));
    b('#gemsBox', () => openPanel('shop', 'boost')); b('#coinsBox', () => openPanel('shop')); b('#lvlBox', () => openPanel('quests')); b('#petCard', () => openPanel('pets'));
    b('#chipBarn', () => { if (actions.pointAt) actions.pointAt('barn'); }); b('#chipZoom', () => { if (actions.pointAt) actions.pointAt('partyRing'); }); b('#chipX2', () => openPanel('shop', 'boost'));
    b('#mapWrap', () => openPanel('finds'));
    b('#bedRot', () => { if (actions.bedRotate) actions.bedRotate(); }); b('#bedPlace', () => { if (actions.bedPlace) actions.bedPlace(); }); b('#bedCancel', () => { if (actions.bedCancel) actions.bedCancel(); });
    actions.tapOn($('#rideBtn'), () => { if (actions.ride) actions.ride(); });
    actions.tapOn($('#throwBtn'), () => { if (actions.throw) actions.throw(); });
    actions.toggleSound = () => { const on = toggleSound(); toast(on ? 'Sound on' : 'Sound off', '#5aa6e0'); };
}
