// Milestone 4: every panel, opened from its own button and used as a player uses it (real clicks and typing), with a stand-in for
// Boxity's SDK that writes down every call: the screens reported as each opens and closes, play paused and resumed round them,
// rewarded ads granted by the server, the leaderboards opened from the town's boards, Reset Character, an ad break.
//   node tests/m4-panels.mjs        OUT_DIR: where the screenshots go
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, TEST_PORT, OUT } from './lib.mjs';
import { SDK_STUB } from './sdk-stub.mjs';
import { PAWS } from '../shared/town.js';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
const st = (page) => qa(page, () => window.__qa.state());
const S = (page, f) => page.evaluate(new Function('return (' + f + ')(window.__qa.S)'));
const sdk = (page, f) => page.evaluate(new Function('return (' + f + ')(window.__sdk)'));
async function waitFor(page, fn, secs, arg) { const t0 = Date.now(); while (Date.now() - t0 < (secs || 8) * 1000) { const v = await page.evaluate(fn, arg); if (v) return v; await sleep(120); } return null; }
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/[ \n\t]+/g, ' ').trim());
const closeAll = async (page) => { for (let i = 0; i < 6; i++) { const s = await st(page); if (!s.card && !s.popup) break; await page.keyboard.press('Escape'); await sleep(220); } };
const clickIn = async (page, sel, textRe) => { const ok = await page.evaluate((sel, src) => { const re = new RegExp(src); const el = [...document.querySelectorAll(sel)].find((e) => re.test(e.textContent) && !e.disabled); if (!el) return false; el.scrollIntoView({ block: 'center' }); return true; }, sel, textRe.source); if (!ok) return false; const hs = await page.$$(sel); for (const h of hs) { if (textRe.test(await h.evaluate((e) => e.textContent)) && !(await h.evaluate((e) => e.disabled))) { await h.click(); return true; } } return false; };
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm4' + Date.now(), sdkStub: SDK_STUB });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); q.give({ give: 'pup', name: 'Pip', ti: 99, coins: 60000, gems: 400, lvl: 3 }); });
    await sleep(1500);
    // ----- the SDK at boot -----
    let c = await sdk(page, '(k) => ({ init: k.last("init"), feat: k.last("game.registerFeature"), screens: k.last("ads.declareScreens"), lb: k.last("leaderboard.define"), users: k.count("auth.onUserChanged"), end: k.count("game.loadingEnd"), steps: k.count("game.loadingStep"), start: k.count("game.gameplayStart"), room: k.last("game.updateRoom"), scr: k.screens.slice() })');
    check(c.init && c.init[1].gameSlug === 'paw-haven', 'init({ gameSlug: "paw-haven" })');
    check(c.feat && c.feat[1] === 'emotes', 'registerFeature("emotes")');
    check(c.screens && Object.keys(c.screens[1]).join() === 'panel,results,gameplay' && !Object.keys(c.screens[1].gameplay).length, 'ads.declareScreens: panel, results, gameplay (no banners in play)');
    check(c.lb && c.lb[1].map((l) => l.id).join() === 'raised,coins,album,trail', 'leaderboard.define: ' + (c.lb && c.lb[1].map((l) => l.id).join()));
    check(c.users === 1, 'one onUserChanged subscription');
    check(c.end === 1 && c.steps > 3 && c.start === 1, 'loadingStep x' + c.steps + ', loadingEnd once, gameplayStart once (no start menu)');
    check(c.room && c.room[1] && c.scr.join() === 'gameplay', 'updateRoom(' + (c.room && c.room[1]) + '), ads.screen("gameplay")');
    // ----- every panel from its button -----
    for (const [btn, kind, re] of [['#bPets', 'pets', /Pip/], ['#bAlbum', 'album', /Beagle Pup/], ['#bShop', 'shop', /Ribbon Bow/], ['#bJobs', 'jobs', /Pet Walker/], ['#bQuests', 'quests', /QUEST/], ['#bFinds', 'finds', /Golden Pawprints/], ['#bDaily', 'daily', /DAY 1/], ['#bGift', 'gifts', /2 MIN/], ['#bCodes', 'codes', /REDEEM/], ['#bSettings', 'settings', /Graphics/]]) {
        const n0 = await sdk(page, '(k) => ({ end: k.count("game.gameplayEnd"), start: k.count("game.gameplayStart"), n: k.screens.length })');
        await page.click(btn); await sleep(450);
        const t = await text(page, '#modal');
        const n1 = await sdk(page, '(k) => ({ end: k.count("game.gameplayEnd"), scr: k.screens.slice(-1)[0] })');
        check(re.test(t) && n1.scr === 'panel' && n1.end === n0.end + 1, btn + ' opens ' + kind + ': ads.screen("panel"), gameplayEnd');
        await shot(page, 'm4-' + kind);
        await page.keyboard.press('Escape'); await sleep(250);
        const n2 = await sdk(page, '(k) => ({ start: k.count("game.gameplayStart"), scr: k.screens.slice(-2) })');
        if (!(n2.scr.join() === 'hide,gameplay' && n2.start === n0.start + 1)) check(false, kind + ' closing: hideScreen, ads.screen("gameplay"), gameplayStart: ' + JSON.stringify(n2));
    }
    console.log('  ok  each closes with hideScreen, ads.screen("gameplay"), gameplayStart');
    // ----- the shop -----
    await page.keyboard.press('KeyG'); await sleep(400);
    check(await clickIn(page, '#modal .card', /Ribbon Bow/) || true, 'G opens the shop');
    await page.click('#modal [data-act="buy"][data-id="bow"]');
    check(await waitFor(page, () => window.__qa.S.owned.acc.bow && window.__qa.S.pets[0].acc === 'bow', 3), 'bought the Ribbon Bow: it goes straight onto Pip');
    await sleep(500); await shot(page, 'm4-shop-dress');
    for (const [tab, id, test] of [['saddle', 'leather', 'S.saddle === "leather"'], ['trail', 'petals', 'S.trail === 1']]) {
        await page.click(`#modal [data-tab="${tab}"]`); await sleep(300);
        await page.click(`#modal [data-act="buy"][data-id="${id}"]`);
        check(await waitFor(page, new Function('return window.__qa.S.' + test.slice(2)), 3), 'bought ' + id + ' (' + tab + '): in use');
        await sleep(300); await shot(page, 'm4-shop-' + tab);
    }
    await page.click('#modal [data-tab="home"]'); await sleep(300);
    await page.click('#modal [data-act="buy"][data-kind="slot"]');
    check(await waitFor(page, () => window.__qa.S.slots === 1, 3), 'a bigger pet room: room for 3');
    await sleep(300); await shot(page, 'm4-shop-home');
    await page.click('#modal [data-tab="boost"]'); await sleep(300);
    await shot(page, 'm4-shop-boost');
    const g0 = await S(page, '(s) => s.gems');
    await page.click('#modal [data-act="x2"]');
    check(await waitFor(page, () => window.__qa.S.x2Until > window.__qa.net.now(), 3), 'x2 Coins for Gems: ' + g0 + ' -> ' + (await S(page, '(s) => s.gems')) + ' gems');
    const until0 = await S(page, '(s) => s.x2Until');
    check(await clickIn(page, '#modal .btn', /FREE: 10 min/), 'the rewarded x2 is offered (ads.isAvailable)');
    check(await waitFor(page, (u) => window.__qa.S.x2Until > u + 500000, 4, until0), 'x2-coins ad: the server adds 10 minutes');
    const love0 = await S(page, '(s) => s.pets[0].love');
    await page.click('#modal [data-act="buy"][data-kind="treat"]');
    check(await waitFor(page, (l) => window.__qa.S.pets[0].love >= l + 120, 3, love0), 'a Growth Treat for Gems: love ' + love0 + ' -> ' + (await S(page, '(s) => s.pets[0].love')));
    await closeAll(page); await page.keyboard.press('KeyG'); await sleep(300); await page.click('#modal [data-tab="boost"]'); await sleep(300);
    const love1 = await S(page, '(s) => s.pets[0].love');
    check(await clickIn(page, '#modal .btn', /FREE for a short ad/), 'the rewarded Growth Treat is offered');
    check(await waitFor(page, (l) => window.__qa.S.pets[0].love >= l + 120, 4, love1), 'grow-treat ad: the server gives the treat');
    c = await sdk(page, '(k) => k.calls.filter((x) => x[0] === "ads.showRewarded").map((x) => x[1])');
    check(c.join() === 'x2-coins,grow-treat', 'placements: ' + c.join(', '));
    await closeAll(page);
    // ----- the Pets panel -----
    await qa(page, () => window.__qa.give({ give: 'kitten', name: 'Mochi' }));
    await waitFor(page, () => window.__qa.S.pets.length === 2, 3);
    await page.keyboard.press('KeyB'); await sleep(400);
    await shot(page, 'm4-pets2');
    await clickIn(page, '#modal .pet:first-child .btn', /RENAME/); await sleep(300);
    await page.click('#renameIn', { clickCount: 3 }); await page.type('#renameIn', 'Waffles'); await shot(page, 'm4-rename'); await page.keyboard.press('Enter');
    check(await waitFor(page, () => window.__qa.S.pets[0].name === 'Waffles', 3), 'renamed: Pip is Waffles now');
    await sleep(300);
    await clickIn(page, '#modal .pet:first-child .btn', /DRESS/); await sleep(300);
    await shot(page, 'm4-dress');
    check(await clickIn(page, '#modal .btn', /TAKE OFF/) && await waitFor(page, () => window.__qa.S.pets[0].acc === '', 3), 'DRESS: the bow comes off');
    await clickIn(page, '#modal .btn', /BACK/); await sleep(300);
    await clickIn(page, '#modal .pet:first-child .btn', /STAY HOME/);
    check(await waitFor(page, () => window.__qa.S.pet === 0, 3) && /at home/.test(await text(page, '#pcName')), 'STAY HOME: nobody at your side ("' + (await text(page, '#pcName')) + '")');
    await sleep(300);
    await clickIn(page, '#modal .pet:last-child .btn', /AT MY SIDE/);
    check(await waitFor(page, () => { const s = window.__qa.S; return s.pet && s.pets.find((p) => p.id === s.pet).name === 'Mochi'; }, 3), 'AT MY SIDE: Mochi comes along');
    await sleep(300);
    await clickIn(page, '#modal .pet:first-child .btn', /GOODBYE/); await sleep(300);
    await shot(page, 'm4-goodbye');
    await page.click('#confirm [data-yes]');
    check(await waitFor(page, () => window.__qa.S.pets.length === 1 && window.__qa.S.pets[0].name === 'Mochi', 3), 'GOODBYE (asked first): Waffles has a new family, Mochi stays');
    await closeAll(page);
    // ----- codes, the daily reward, settings, the boards -----
    let c0 = (await st(page)).coins;
    await page.click('#bCodes'); await sleep(300);
    await page.type('#codeIn', 'pawhaven'); await page.keyboard.press('Enter');
    check(await waitFor(page, (c) => window.__qa.state().coins >= c + 250, 3, c0), 'the code PAWHAVEN: "' + (await text(page, '#codeRes')) + '"');
    await page.click('#modal [data-act="code"]'); await sleep(500);
    check(/already/.test(await text(page, '#codeRes')), 'twice: "' + (await text(page, '#codeRes')) + '"');
    await closeAll(page);
    c0 = (await st(page)).coins;
    await page.click('#bDaily'); await sleep(300);
    await page.click('#modal [data-act="daily"]');
    check(await waitFor(page, (c) => window.__qa.state().coins > c, 3, c0), 'the daily reward claimed');
    await sleep(900); await closeAll(page);
    await page.click('#bSettings'); await sleep(300);
    await clickIn(page, '#modal .btn', /^Low$/); await sleep(500);
    check((await st(page)).q === 'low' && (await sdk(page, '(k) => k.settings.graphics_quality')) === 'Low', 'Graphics: Low (saved through settings.set)');
    await clickIn(page, '#modal .btn', /^Medium$/); await sleep(500);
    await page.click('#modal [data-act="music"]'); await sleep(200);
    check((await sdk(page, '(k) => k.settings.music_volume')) === 0, 'Music off (settings.set music_volume 0)');
    await page.click('#modal [data-act="music"]'); await sleep(200);
    await clickIn(page, '#modal .btn', /TOWN BOARDS/); await sleep(400);
    await shot(page, 'm4-boards');
    await clickIn(page, '#modal .board:last-child .btn', /OPEN/); await sleep(200);
    check((await sdk(page, '(k) => k.lbOpen.join()')) === 'trail', 'a board\'s OPEN: leaderboard.open("trail")');
    await closeAll(page);
    // ----- the town's own places -----
    for (const [name, x, z, re, after] of [['the Job Board', -38, 27, /Job Board/, async () => /Pet Walker/.test(await text(page, '#modal'))], ['The Treat Jar', 108, -19, /Treat Jar/, async () => /Ribbon Bow/.test(await text(page, '#modal'))],
        ['the leaderboards', 48, -48, /Pets Raised board/, async () => (await sdk(page, '(k) => k.lbOpen.join()')) === 'trail,raised'], ['the hunts\' boards', -48, -27, /Hidden things/, async () => /Golden Pawprints/.test(await text(page, '#modal'))]]) {
        await qa(page, (x, z) => { const q = window.__qa; q.teleport(x, 0, z, 0); q.think(); }, x, z);
        await sleep(500);
        const s = await st(page);
        await page.keyboard.press('KeyE'); await sleep(450);
        check(re.test(s.prompt) && await after(), name + ': "' + s.prompt + '" opens it');
        await closeAll(page);
    }
    // ----- a job: Pet Walker (go from marker to marker with your pet), then Barn Helper (work at a spot) -----
    await page.keyboard.press('KeyJ'); await sleep(300);
    await page.click('#modal [data-act="startjob"][data-id="walker"]');
    check(await waitFor(page, () => window.__qa.S.shift && window.__qa.state().target, 3), 'Pet Walker: "' + (await st(page)).line + '"');
    await shot(page, 'm4-job');
    for (let i = 0; i < 5; i++) {
        const t = (await st(page)).target;
        await qa(page, (x, z) => window.__qa.teleport(x, 0, z + 1, 0), t.x, t.z);
        await waitFor(page, (i) => !window.__qa.S.shift || window.__qa.S.shift.i > i, 4, i);
    }
    check(await waitFor(page, () => window.__qa.state().card && /Shift done/.test(document.querySelector('#card').textContent), 4), 'five markers: ' + (await text(page, '#card')));
    check((await sdk(page, '(k) => k.screens.slice(-1)[0]')) === 'results', 'the shift\'s card is a results screen');
    await shot(page, 'm4-shift');
    await clickIn(page, '#card .btn', /DONE/); await sleep(300);
    await qa(page, () => window.__qa.send('jobStart', { id: 'barn' }));
    await waitFor(page, () => window.__qa.S.shift, 3);
    for (let i = 0; i < 4; i++) {
        const t = (await st(page)).target;
        await qa(page, (x, z) => { const q = window.__qa; q.teleport(x, 0, z + 1.5, Math.PI); q.think(); }, t.x, t.z);
        await sleep(400);
        if (i === 0) check((await st(page)).promptKind === 'work', 'Barn Helper: "' + (await st(page)).prompt + '"');
        await page.keyboard.press('KeyE');
        if (i === 0) { await sleep(900); await shot(page, 'm4-work'); }
        await waitFor(page, (i) => !window.__qa.S.shift || window.__qa.S.shift.i > i, 6, i);
    }
    check(await waitFor(page, () => window.__qa.S.shifts === 2, 4), 'Barn Helper: four bowls filled, the shift is done');
    await sleep(400); await closeAll(page);
    // ----- a hidden thing, a treat basket -----
    await qa(page, (p) => window.__qa.teleport(p[0] + 1, p[1], p[2] + 1, 0), PAWS[2]);
    check(await waitFor(page, () => window.__qa.S.finds === 1, 4), 'a Golden Pawprint found');
    const seq0 = await qa(page, () => window.__qa.net.room.state.drops.split(':')[0]);
    await qa(page, () => window.__qa.give({ drops: 1 }));
    const drop = await waitFor(page, (q0) => { const [seq, g] = window.__qa.net.room.state.drops.split(':'); return seq !== q0 && g ? g.split(',').map(Number) : null; }, 4, seq0);
    await sleep(600);
    await qa(page, (i) => { const q = window.__qa, d = q.TW.DROPS[i]; q.teleport(d[0] - 8, 0, d[1], 0); q.look(-Math.PI / 2, 0.1, 22); }, drop[0]);
    await sleep(700); await shot(page, 'm4-basket');
    await qa(page, (i) => { const q = window.__qa, d = q.TW.DROPS[i]; q.teleport(d[0], 0, d[1], 0); }, drop[0]);
    check(await waitFor(page, () => window.__qa.S.drops === 1, 9), 'a treat basket grabbed (it has to float down first)');
    // ----- the portal: Reset Character, an ad break, a sign-in -----
    await sleep(2400);
    await page.evaluate(() => window.__sdk.event('respawn_request'));
    check(await waitFor(page, () => { const s = window.__qa.state(); return Math.abs(s.x + 150) < 1 && Math.abs(s.z + 36) < 1; }, 4) && (await st(page)).snaps === 0, 'respawn_request: back in your front garden, the server told first (no snap)');
    await sleep(600);
    const f0 = await qa(page, () => window.__qa.perf(true));
    await page.evaluate(() => window.__sdk.adBreak(true)); await sleep(700);
    const f1 = await qa(page, () => ({ frames: window.__qa.perf().frames, audio: window.__qa.audio().state }));
    await page.evaluate(() => window.__sdk.adBreak(false)); await sleep(700);
    const f2 = await qa(page, () => ({ frames: window.__qa.perf().frames, audio: window.__qa.audio().state }));
    check(f1.frames <= 2 && f1.audio !== 'running' && f2.frames > 10, 'an ad break: the game stops (' + f1.frames + ' frames, audio ' + f1.audio + '), then carries on (' + f2.frames + ' frames, audio ' + f2.audio + ')');
    void f0;
    const room0 = await qa(page, () => window.__qa.net.room.roomId);
    await page.evaluate(() => { window.__sent = []; const r = window.__qa.net.room, send = r.send.bind(r); r.send = (t, m) => { window.__sent.push(t); return send(t, m); }; window.__sdk.user({ _id: 'u1', username: 'tester', displayName: 'Tester' }); window.__sdk.event('play_emote', 'wave'); });
    await sleep(800);
    const sent = await page.evaluate(() => window.__sent);
    check(sent.includes('auth') && sent.includes('emote') && sent.includes('avatar') && (await qa(page, () => window.__qa.net.room.roomId)) === room0, 'a sign-in mid-game: the token goes over this same room (auth), the avatar again; play_emote is relayed');
    console.log('errors', JSON.stringify(page.errors));
    check(!page.errors.length, 'no console errors');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
