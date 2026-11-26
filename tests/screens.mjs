// Every screen at the phone sizes the vertical feed uses (390x844, 360x800, 375x667), a landscape phone and desktop: the HUD with a
// pet at your side, the panels, the cards (meeting an animal, making friends, naming it, grown up, a finished Clover Run, Juniper's and
// Basil's talks, the certificate), the drive's bar at the top, the waiting room's bar, the bed's buttons, a care action's bar, the run's clock. The script checks the HUD's boxes against each other and the screen's edges, that
// the top-left corner stays free for Boxity's overlay, and that no panel or card is cut off.
//   node tests/screens.mjs [size,size]        OUT_DIR: where the screenshots go
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, waitFor, TEST_PORT, OUT } from './lib.mjs';

await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
const ALL = [
    { name: '390x844', w: 390, h: 844, touch: true, dpr: 2 },
    { name: '360x800', w: 360, h: 800, touch: true, dpr: 2 },
    { name: '375x667', w: 375, h: 667, touch: true, dpr: 2 },
    { name: '844x390', w: 844, h: 390, touch: true, dpr: 2 },
    { name: '1600x900', w: 1600, h: 900, touch: false, dpr: 1 },
    { name: '1024x768', w: 1024, h: 768, touch: false, dpr: 1 },
    { name: '600x900', w: 600, h: 900, touch: false, dpr: 1 },
];
const want = (process.argv[2] || '').split(',').filter(Boolean), SIZES = want.length ? ALL.filter((s) => want.includes(s.name)) : ALL;
let bad = 0;
// the HUD's boxes: none overlapping another, none off the screen, none in Boxity's corner
const clashes = (page, extra) => qa(page, (extra) => {
    const ids = ['#counters', '#menuGrid', '#petCard', '#chips', '#raceClock', '#topRight', '#mapWrap', '#taskBox', '#useBar', '#bedBar', '#tripBar', '#waitBar', '#rideBtn', '#throwBtn', '#stick', '#jumpBtn', '#sprintBtn', ...(extra || [])];
    const R = ids.map((id) => { const e = document.querySelector(id); if (!e || e.hidden || e.closest('[hidden]') || getComputedStyle(e).display === 'none' || getComputedStyle(e.parentElement).display === 'none') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? { id, l: r.left, t: r.top, r: r.right, b: r.bottom } : null; }).filter(Boolean);
    const out = [];
    for (const a of R) { if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) out.push(a.id + ' off screen'); if ((a.l < 130 && a.t < 34) || (a.l < 72 && a.t < 60)) out.push(a.id + ' in the top-left corner'); }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], c = R[j]; if (a.l < c.r - 2 && c.l < a.r - 2 && a.t < c.b - 2 && c.t < a.b - 2) out.push(a.id + ' x ' + c.id); }
    return out;
}, extra);
// a panel or a card: all of it on the screen
const fits = (page, sel) => qa(page, (sel) => { const e = document.querySelector(sel + ' .panel'); if (!e) return 'missing'; const r = e.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? '' : 'cut off (' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ')'; }, sel);
const note = (name, what, problems) => { const p = [].concat(problems).filter(Boolean); console.log('  ' + (p.length ? 'FAIL' : ' ok ') + '  ' + name.padEnd(9) + ' ' + what + (p.length ? ': ' + p.join(', ') : '')); if (p.length) bad++; };
try {
    for (const Z of SIZES) {
        const page = await open(b, 'http://localhost:5775/', { w: Z.w, h: Z.h, touch: Z.touch, dpr: Z.dpr, q: 'low', uid: 'scr' + Z.name + Date.now() });
        await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.give({ give: 'pony', name: 'Buttercup12', ti: 3, coins: 5000, gems: 140, lvl: 6, all: 1, pet: { food: 20, rest: 30 } }); });
        await sleep(1500);
        await qa(page, () => { const q = window.__qa; q.close(); q.give({ pet: { stage: 1 } }); });
        await sleep(900);
        await qa(page, () => window.__qa.close());
        await sleep(400);
        note(Z.name, 'the HUD with a pet at your side', await clashes(page));
        await shot(page, 'scr-' + Z.name + '-hud');
        for (const p of ['pets', 'album', 'shop', 'jobs', 'quests', 'finds', 'daily', 'gifts', 'codes', 'settings', 'boards']) {
            await qa(page, (p) => window.__qa.panel(p), p); await sleep(450);
            note(Z.name, 'panel ' + p, await fits(page, '#modal'));
            if (['pets', 'album', 'shop', 'jobs', 'settings'].includes(p)) await shot(page, 'scr-' + Z.name + '-' + p);
            await qa(page, () => window.__qa.close());
        }
        await qa(page, () => window.__qa.panel('shop', 'boost')); await sleep(350); note(Z.name, 'panel shop (boosts)', await fits(page, '#modal')); await qa(page, () => window.__qa.close());
        // the cards
        const cards = {
            meet: () => window.__qa.ui.meetCard({ sp: 'unicorn', stall: 0, fee: 28000, first: false, why: 'coins', need: 23000 }, () => {}, () => {}),
            friend: () => window.__qa.ui.friendCard('unicorn', () => {}, () => {}, () => {}),
            name: () => window.__qa.ui.nameCard('unicorn', () => {}, () => {}),
            grown: () => window.__qa.ui.growCard({ id: 1, stage: 3, name: 'Buttercup12', sp: 'dragon', coins: 1280, gems: 16 }),
            race: () => window.__qa.ui.raceCard({ ms: 58440, medal: 1, best: 58440, coins: 350, gems: 1, pb: true }),
            // the visit: a question and its answers; after an answer (her reply, NEXT); a caring and an uncaring interview answer; the end of it; the certificate
            talk: () => { const q = window.__qa; q.ui.talkCard({ who: 'Juniper', role: 'Front desk', face: 'juniper', steps: q.CF.CHECKIN, done: q.CF.CHECKIN_DONE, btn: 'TAKE A SEAT', onDone: () => {} }); },
            talkReply: () => { const q = window.__qa; q.ui.talkCard({ who: 'Juniper', role: 'Front desk', face: 'juniper', steps: q.CF.CHECKIN, done: q.CF.CHECKIN_DONE, btn: 'TAKE A SEAT', onDone: () => {} }); q.pick(1); },
            interviewGood: () => { const q = window.__qa; q.ui.talkCard({ who: 'Basil', role: 'Adoption counselor', face: 'basil', steps: q.CF.INTERVIEW, done: q.CF.INTERVIEW_DONE, btn: 'SIGN THE CERTIFICATE', onDone: () => {} }); q.pick(0); },
            interviewTip: () => { const q = window.__qa; q.ui.talkCard({ who: 'Basil', role: 'Adoption counselor', face: 'basil', steps: q.CF.INTERVIEW, done: q.CF.INTERVIEW_DONE, btn: 'SIGN THE CERTIFICATE', onDone: () => {} }); q.pick(2); },
            interviewDone: () => { const q = window.__qa; q.ui.talkCard({ who: 'Basil', role: 'Adoption counselor', face: 'basil', steps: [q.CF.INTERVIEW[0]], done: q.CF.INTERVIEW_DONE, btn: 'SIGN THE CERTIFICATE', onDone: () => {} }); q.pick(0); document.querySelector('#talkAns .go').click(); },
            cert: () => window.__qa.ui.certCard({ cert: { player: 'Buttercup12', sp: 'unicorn', date: Date.now() }, love: 36, good: 3 }, () => {}),
            welcomeName: () => window.__qa.ui.nameCard('pup', () => {}, () => {}, { title: 'Welcome home!', sub: 'What will you call your Beagle Pup?', btn: "THAT'S MY NAME" }),
        };
        for (const [k, f] of Object.entries(cards)) {
            await qa(page, () => window.__qa.close());
            await page.evaluate(f); await sleep(500);
            note(Z.name, 'card ' + k, await fits(page, '#card'));
            await shot(page, 'scr-' + Z.name + '-card-' + k);
        }
        await qa(page, () => window.__qa.close());
        // the drive: get in at the curb (the bar at the top, SKIP), skip it; at the center check in (the waiting room's bar), skip the wait
        await qa(page, () => { const q = window.__qa; q.give({ gems: 20 }); q.teleport(-150, 0, -62, Math.PI); q.look(0, 0.3, 22); });
        await sleep(900);
        await qa(page, () => window.__qa.getIn());
        await sleep(2300);
        note(Z.name, 'on the drive (the bar)', [...(await clashes(page)), (await qa(page, () => window.__qa.state().trip)) ? '' : 'the drive did not start', await qa(page, () => (document.querySelector('#tripBar').getBoundingClientRect().width > 0 ? '' : 'no trip bar'))]);
        await shot(page, 'scr-' + Z.name + '-trip');
        await qa(page, () => window.__qa.send('tripSkip', { token: 'qa' }));
        await sleep(2200);
        await qa(page, () => { const q = window.__qa; q.teleport(0, 0, -491, 0); q.look(0, 0.35, 18); });
        await sleep(700);
        await qa(page, () => window.__qa.send('checkin', { a: [0, 0, 0] }));
        await sleep(1300);
        note(Z.name, 'in the waiting room (the bar)', [...(await clashes(page)), (await qa(page, () => window.__qa.state().visit)) ? '' : 'not checked in', (await qa(page, () => !document.querySelector('#waitBar').hidden)) ? '' : 'no wait bar']);
        await shot(page, 'scr-' + Z.name + '-wait');
        await qa(page, () => window.__qa.send('waitSkip', { token: 'qa' }));
        await sleep(900);
        await qa(page, () => { const q = window.__qa; q.at('town'); q.close(); });
        await sleep(600);
        // the bed's buttons at home
        await qa(page, () => { const q = window.__qa; q.teleport(-141, 0, 8, Math.PI / 2); q.look(-Math.PI / 2 + Math.PI, 0.9, 16); });
        await sleep(900);
        await qa(page, () => { const q = window.__qa; if (!q.state().bed) q.bedMode(); });
        await sleep(300);
        note(Z.name, 'placing a bed', [...(await clashes(page)), (await qa(page, () => window.__qa.state().bed)) ? '' : 'the ghost did not come up']);
        await shot(page, 'scr-' + Z.name + '-bed');
        await qa(page, () => window.__qa.bedPlace()); await sleep(500);
        await qa(page, () => window.__qa.close()); await sleep(300); // the naming card comes up once the bed is down
        // a care action's bar
        await qa(page, () => window.__qa.goto('homeBowl', 2.6));
        // the Feed button comes up a moment after you arrive: press it once it's there, as a player would
        const atBowl = await waitFor(page, () => { const s = window.__qa.state(); return s.promptKind === 'care' && s.prompt; }, 5);
        await qa(page, () => window.__qa.use());
        await sleep(900);
        const fed = await qa(page, () => window.__qa.state().act);
        note(Z.name, 'feeding (the bar)', [...(await clashes(page)), fed === 'feed' ? '' : 'not feeding (button "' + (atBowl || '') + '")']);
        await shot(page, 'scr-' + Z.name + '-care');
        await sleep(2600);
        // riding, the run's clock
        await qa(page, () => { const q = window.__qa; q.give({ pet: { stage: 3 } }); });
        await sleep(800);
        await qa(page, () => window.__qa.close());
        await qa(page, () => { const q = window.__qa; q.teleport(118, 0, -98, -Math.PI / 2); q.look(-Math.PI / 2, 0.3, 22); });
        await sleep(600);
        await qa(page, () => window.__qa.ride()); await sleep(900);
        await qa(page, () => window.__qa.raceStart()); await sleep(3600);
        note(Z.name, 'on the Clover Run (the clock)', [...(await clashes(page)), (await qa(page, () => window.__qa.state().race)) ? '' : 'the run did not start']);
        await shot(page, 'scr-' + Z.name + '-race');
        console.log('   errors', JSON.stringify(page.errors));
        if (page.errors.length) bad++;
        await page.close();
    }
    console.log('shots in', OUT);
} finally { await b.close(); stopAll(); }
console.log(bad ? bad + ' PROBLEMS' : 'all good');
process.exit(bad ? 1 : 0);
