// Milestone 2: the first day with a pet, as a player lives it, the drives and the wait skipped with rewarded ads (the SDK stand-in says
// yes, the QA server takes its token). The whole adoption journey: into the Rescue Van and SKIP the drive, check in at the desk, SKIP the
// wait, meet an animal in its kennel (its card), make friends (the timing game, with the real E key), Basil's interview, the certificate,
// load the new friend into the van, SKIP the drive home, put its bed down in the pet room, name it (typed), fill its bowl, a cuddle,
// fetch outside, growing up (the cards), a second pet waiting at home; and a second browser that sees your pet at your side.
// (m1-boot.mjs does the drive out and the wait on the real clock.)
//   node tests/m2-pets.mjs        OUT_DIR: where the screenshots go
import { startServer, startVite, stopAll, launch, open, shot, sleep, qa, state as st, waitFor, TEST_PORT, OUT } from './lib.mjs';
import { SDK_STUB } from './sdk-stub.mjs';
import { ARRIVE } from '../shared/town.js';
import { CENTER_NAME, CERTIFICATE, CFG, species } from '../shared/config.js';

let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };
const ads = (page) => qa(page, () => window.__sdk.calls.filter((c) => c[0] === 'ads.showRewarded').map((c) => c[1]));
await startServer(TEST_PORT, { QA: '1' });
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm2a' + Date.now(), sdkStub: SDK_STUB });
    await qa(page, () => { const q = window.__qa; q.time(0.45); q.noWatch(); q.noDaily(); });
    await sleep(1200);
    let s = await st(page);

    // ----- into the van, SKIP the drive -----
    check(await qa(page, () => window.__qa.goto('vanStop')), 'walked to your van at the curb');
    await sleep(500);
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().trip, 5), 'Get in: the drive starts');
    await sleep(1500);
    check(/WATCH AD/.test(await page.$eval('#tripSkip', (e) => e.textContent)), 'SKIP offers an ad: "' + (await page.$eval('#tripSkip', (e) => e.textContent)) + '"');
    await page.click('#tripSkip');
    check(await waitFor(page, () => !window.__qa.state().trip, 6), 'SKIP: the van is there');
    check((await ads(page)).join() === 'skip-drive', 'the rewarded ad was "skip-drive"');
    await sleep(1800);
    s = await st(page);
    check(Math.abs(s.x - ARRIVE.center.x) < 3 && Math.abs(s.z - ARRIVE.center.z) < 3, 'you stand at the Rescue Center (' + s.x + ', ' + s.z + ')');
    check(s.task === 'checkin' && s.trips === 1, 'the guide: "' + s.line + '"');

    // ----- check in, skip the wait -----
    check(await qa(page, () => window.__qa.goto('centerDoor')) && await qa(page, () => window.__qa.goto('desk', 2.5)), 'walked in to the check-in desk');
    await qa(page, () => window.__qa.look(0, 0.35, 18));
    await sleep(500);
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().talk, 3), 'E: Juniper\'s talk');
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Digit' + (i + 1)); await sleep(250); await page.keyboard.press('Enter'); await sleep(250); }
    await page.keyboard.press('Enter');
    check(await waitFor(page, () => window.__qa.state().visit, 4), 'checked in (with the keys 1, 2, 3 and Enter)');
    await sleep(700);
    check(await page.$eval('#waitBar', (e) => !e.hidden) && /WATCH AD/.test(await page.$eval('#waitSkip', (e) => e.textContent)), 'the wait bar offers "' + (await page.$eval('#waitSkip', (e) => e.textContent)) + '"');
    await page.click('#waitSkip');
    check(await waitFor(page, () => window.__qa.state().called, 5), 'SKIP THE WAIT: your name is called');
    check((await ads(page)).join() === 'skip-drive,skip-wait', 'the rewarded ad was "skip-wait"');
    await sleep(900);

    // ----- the kennels: meet the first (it is always a Common), make friends, "I'd like this one" -----
    check(await qa(page, () => window.__qa.goto('stall0', 2)), 'walked to the first kennel');
    await qa(page, () => window.__qa.look(0, 0.4, 16));
    await sleep(700);
    s = await st(page);
    const sp0 = s.barn[0];
    check(/^Meet the /.test(s.prompt), 'the button reads "' + s.prompt + '"; the kennels hold ' + s.barn.join(', '));
    await shot(page, 'm2-kennels');
    await page.keyboard.press('KeyE'); await sleep(500);
    check((await st(page)).card && /FREE/.test(await page.$eval('#card', (e) => e.textContent)), 'its card: ' + (await page.$eval('#card', (e) => e.textContent)).replace(/\s+/g, ' ').slice(0, 130));
    await shot(page, 'm2-meet');
    await page.click('#card [data-b="1"]'); await sleep(400);
    check((await st(page)).friend, 'MAKE FRIENDS: the timing game is up');
    await shot(page, 'm2-friend');
    // a miss first (it just tries again), then three hellos in the green, with the real key
    await waitFor(page, () => { const f = window.__qa.ui.friendState(); return f && Math.abs(f.v) > 0.8 && f.lock <= 0; }, 5);
    await page.keyboard.press('KeyE'); await sleep(450);
    check((await qa(page, () => window.__qa.ui.friendState())).n === 0, 'a press outside the green: nothing lost, try again');
    for (let i = 0; i < 3; i++) {
        await waitFor(page, () => { const f = window.__qa.ui.friendState(); return f && Math.abs(f.v) < 0.12 && f.lock <= 0; }, 6);
        await page.keyboard.press('KeyE'); await sleep(250);
    }
    check(await waitFor(page, () => { const v = window.__qa.state().visit; return v && v.stall === 0; }, 5), 'three hellos: the animal in kennel 1 is the one you\'d like');
    await sleep(600);
    s = await st(page);
    check(s.task === 'adopt' && /See Basil in his office/.test(s.line), 'the guide: "' + s.line + '"');

    // ----- Basil's interview, the certificate -----
    check(await qa(page, () => window.__qa.goto('office', 2.5)), 'walked to Basil\'s office');
    await qa(page, () => window.__qa.look(0, 0.5, 16));
    await sleep(600);
    s = await st(page);
    check(s.prompt === 'Talk to Basil', 'the button reads "' + s.prompt + '"');
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().talk, 3), 'E: Basil\'s talk');
    for (let i = 0; i < 3; i++) {
        await page.keyboard.press('Digit1'); await sleep(300);
        if (i === 0) { check(/\+12 love/.test(await page.$eval('#talkSay', (e) => e.textContent)), 'a caring answer: "' + (await page.$eval('#talkSay', (e) => e.textContent)) + '"'); await shot(page, 'm2-interview'); }
        await page.keyboard.press('Enter'); await sleep(300);
    }
    await shot(page, 'm2-interview-done');
    await page.keyboard.press('Enter');
    check(await waitFor(page, () => window.__qa.state().pets.length === 1, 5), 'adopted');
    await sleep(900);
    const card = (await page.$eval('#card', (e) => e.textContent)).replace(/\s+/g, ' ');
    check(card.includes(CENTER_NAME) && card.includes(CERTIFICATE.title) && card.includes(species(sp0).name) && card.includes('Basil') && card.includes('Take us home!') && card.includes('+36 love'), 'the certificate: ' + card.slice(0, 200));
    await shot(page, 'm2-cert');
    await page.click('#card [data-b="0"]');
    await sleep(2200);
    s = await st(page);
    let pet = s.pets[0];
    check(pet && pet.sp === sp0 && pet.love >= 3 * CFG.interviewLove && pet.love < 3 * CFG.interviewLove + 12 && s.pet === pet.id && pet.mode === 'follow', species(sp0).name + ' is at your side (' + pet.mode + '), love ' + pet.love + ', ' + Math.hypot(pet.x - s.x, pet.z - s.z).toFixed(1) + ' studs away');
    check(s.task === 'drivehome' && /Load/.test(s.line), 'the guide: "' + s.line + '"');
    await shot(page, 'm2-atside');

    // ----- load it into the van, drive home (skipped) -----
    check(await qa(page, () => window.__qa.goto('vanBay', 2)), 'walked to the van at the drop-off bay');
    await qa(page, () => window.__qa.look(Math.PI / 2 + 0.4, 0.3, 20));
    await sleep(700);
    s = await st(page);
    check(/^Load /.test(s.prompt), 'the button reads "' + s.prompt + '"');
    await page.keyboard.press('KeyE'); await sleep(1500);
    await shot(page, 'm2-loading');
    check(await waitFor(page, () => window.__qa.state().load === 'done', 9), 'the doors open, ' + species(sp0).name + ' hops in, the doors shut');
    await sleep(500);
    s = await st(page);
    check(s.prompt === 'Get in' && s.pets[0].mode === 'carry', 'the button reads "' + s.prompt + '"; the pet rides in the back (' + s.pets[0].mode + ')');
    await page.keyboard.press('KeyE');
    check(await waitFor(page, () => window.__qa.state().trip, 4), 'Get in: the drive home');
    await sleep(1500);
    s = await st(page);
    check(s.trip.dir === 'back' && /Heading home with/.test(await page.$eval('#tripTxt', (e) => e.textContent)) && s.pets[0].mode === 'carry', 'the bar says "' + (await page.$eval('#tripTxt', (e) => e.textContent)) + '"');
    await shot(page, 'm2-back-trip');
    await page.click('#tripSkip');
    check(await waitFor(page, () => !window.__qa.state().trip, 6), 'SKIP: home');
    check((await ads(page)).join() === 'skip-drive,skip-wait,skip-drive', 'the rewarded ads: ' + (await ads(page)).join(', '));
    await sleep(2200);
    s = await st(page);
    check(Math.abs(s.x - ARRIVE.home.x) < 3 && Math.abs(s.z - ARRIVE.home.z) < 3 && s.van.at === 'home' && s.pets[0].mode === 'follow', 'you are home with the pet at your side (' + s.x + ', ' + s.z + ')');
    check(s.task === 'home' && !s.visit, 'the guide: "' + s.line + '"');
    await shot(page, 'm2-home-arrival');

    // ----- home: the bed, then its name -----
    check(await qa(page, () => window.__qa.goto('homeDoor')), 'walked up to the cottage door');
    check(await waitFor(page, () => window.__qa.state().task === 'bed', 4), 'the guide: "' + (await st(page)).line + '"');
    await qa(page, () => window.__qa.walk(-150, 3, 1.5));
    s = await st(page);
    check(s.inside === 'home', 'inside the cottage (under its roof)');
    check(await waitFor(page, () => !!window.__qa.state().bed, 3), 'the bed\'s ghost comes up by itself');
    await qa(page, () => window.__qa.walk(-141, 8, 1.2));
    await qa(page, () => { const q = window.__qa; q.P.facing = Math.PI / 2; q.look(-Math.PI / 2 + Math.PI, 0.9, 16); });
    await sleep(600);
    s = await st(page);
    check(s.bed && s.bed.ok, 'in the pet room the ghost is green at (' + (s.bed && s.bed.x) + ', ' + (s.bed && s.bed.z) + ')');
    await shot(page, 'm2-bedghost');
    await page.click('#bedRot'); await sleep(200);
    await page.click('#bedPlace');
    check(await waitFor(page, () => { const p = window.__qa.state().pets[0]; return p && !!p.bed; }, 4), 'PLACE: the bed is down');
    check(await waitFor(page, () => !!document.querySelector('#petNameIn'), 5), 'then the name card comes up: "' + (await page.$eval('#card', (e) => e.textContent).catch(() => '')).replace(/\s+/g, ' ').slice(0, 90) + '"');
    check((await st(page)).unnamed === 1 && (await st(page)).task === 'name', 'the guide is on the name step');
    await page.click('#nameDice'); await sleep(150);
    await page.click('#petNameIn', { clickCount: 3 }); await page.type('#petNameIn', 'Biscuit');
    await shot(page, 'm2-name');
    await page.keyboard.press('Enter');
    check(await waitFor(page, () => { const p = window.__qa.state().pets[0]; return p && p.name === 'Biscuit'; }, 4), 'named: Biscuit');
    check(await waitFor(page, () => window.__qa.state().task === 'feed', 3), 'the guide: "' + (await st(page)).line + '"');
    check(/Biscuit/.test(await page.$eval('#pcName', (e) => e.textContent)) && await page.$eval('#pcImg', (e) => !e.hidden && e.className.startsWith('pt pt-') && getComputedStyle(e).backgroundImage.startsWith('url("data:image/png')), 'the pet card shows Biscuit with a portrait');
    // the food bowl in the kitchen
    await qa(page, () => window.__qa.goto('homeBowl', 2.6));
    await sleep(900);
    s = await st(page);
    check(/^Feed Biscuit/.test(s.prompt), 'at the bowl the button reads "' + s.prompt + '"');
    const food0 = s.pets[0].food;
    await page.keyboard.press('KeyE'); await sleep(1500);
    s = await st(page);
    check(s.act === 'feed' && s.pets[0].mode === 'eat', 'feeding: the bar is up, Biscuit is ' + s.pets[0].mode + 'ing (' + s.pets[0].stance + ')');
    await qa(page, () => window.__qa.look(Math.PI * 0.75, 0.7, 14));
    await sleep(300); await shot(page, 'm2-feed');
    check(await waitFor(page, (f) => window.__qa.state().pets[0].food > f + 20, 5, food0), 'fed: food ' + food0 + ' -> ' + (await st(page)).pets[0].food + ', coins ' + (await st(page)).coins);
    // (a head start of 36 love from the interview and a bowl's 26 make it a Junior by now: its card comes up by itself)
    let junior = '';
    const cardUp = async () => { if (!(await st(page)).card) return; junior = (await page.$eval('#card', (e) => e.textContent)).replace(/\s+/g, ' ').slice(0, 90); await sleep(400); await shot(page, 'm2-junior'); await page.keyboard.press('Escape'); await sleep(300); };
    await waitFor(page, () => window.__qa.state().card, 3);
    await cardUp();
    check(await waitFor(page, () => window.__qa.state().task === 'cuddle', 3), 'the guide: "' + (await st(page)).line + '"');
    // a cuddle
    await sleep(600);
    await qa(page, () => window.__qa.walk(-160, 14, 1));
    await waitFor(page, () => { const q = window.__qa; q.think(); return q.state().promptKind === 'cuddle'; }, 6);
    s = await st(page);
    check(s.promptKind === 'cuddle', 'next to Biscuit the button reads "' + s.prompt + '"');
    await page.keyboard.press('KeyE'); await sleep(900);
    await shot(page, 'm2-cuddle');
    check(await waitFor(page, () => window.__qa.state().task === 'fetch', 5), 'cuddled; the guide: "' + (await st(page)).line + '"');
    await page.keyboard.press('KeyE'); await sleep(300);
    // fetch, outside
    await qa(page, () => window.__qa.walk(-150, -30, 1.5));
    await qa(page, () => window.__qa.look(0, 0.1, 20));
    await sleep(500);
    for (let i = 0; i < 3; i++) {
        await cardUp();
        await page.keyboard.press('KeyF'); await sleep(i ? 300 : 700);
        if (!i) { check((await st(page)).pets[0].mode === 'fetch', 'F throws the ball and Biscuit runs after it'); await shot(page, 'm2-fetch'); }
        await waitFor(page, () => window.__qa.state().pets[0].mode === 'follow', 12);
        await sleep(1700);
    }
    await cardUp();
    s = await st(page);
    check(s.task === 'walk', 'three fetches; the guide: "' + s.line + '"');
    // growing up: Junior (a small card; by itself if all that care was enough), then all the way (Teen's card, then the big one)
    if (!junior) { await qa(page, () => window.__qa.give({ pet: { stage: 1 } })); await waitFor(page, () => window.__qa.state().card, 4); await cardUp(); }
    check(/grew into a Junior/.test(junior), 'Biscuit grew: ' + junior);
    await qa(page, () => window.__qa.give({ pet: { stage: 3 } }));
    await waitFor(page, () => window.__qa.state().card, 4);
    await sleep(600); await shot(page, 'm2-teen');
    await page.keyboard.press('Escape');
    check(await waitFor(page, () => /ride Biscuit now/.test(document.querySelector('#card').textContent), 4), 'the Grown card: "You can ride Biscuit now!"');
    await sleep(500); await shot(page, 'm2-grown');
    await page.keyboard.press('Escape'); await sleep(400);
    s = await st(page);
    check(s.pets[0].stage === 3 && !s.card, 'Biscuit is Grown (stage 3)');
    // a second pet stays home: on the rug until it has a bed, then asleep or sat on it
    await qa(page, () => window.__qa.give({ give: 'kitten', name: 'Mochi' }));
    await waitFor(page, () => window.__qa.state().pets.length === 2, 4);
    await qa(page, () => window.__qa.goto('homeDoor'));
    await qa(page, () => window.__qa.walk(-150, 6, 1.5));
    await qa(page, () => window.__qa.look(-Math.PI / 2 + Math.PI, 0.95, 18));
    await sleep(1200);
    s = await st(page);
    const mochi = s.pets.find((p) => p.name === 'Mochi');
    check(mochi && mochi.mode === 'sit' && mochi.x > -147 && mochi.x < -130, 'Mochi waits on the pet room\'s rug (' + mochi.mode + ' at ' + mochi.x + ', ' + mochi.z + ')');
    await qa(page, (id) => window.__qa.bedMode(id), mochi.id);
    await qa(page, () => window.__qa.walk(-141, 17, 1.2));
    await qa(page, () => { window.__qa.P.facing = Math.PI / 2; });
    await sleep(500);
    await page.click('#bedPlace');
    check(await waitFor(page, () => { const p = window.__qa.state().pets.find((x) => x.name === 'Mochi'); return p && p.bed && p.mode === 'bed'; }, 5), 'Mochi has a bed of its own, and goes to it');
    await sleep(2500); await shot(page, 'm2-home');
    // a second player in town sees Biscuit at your side
    await qa(page, () => window.__qa.walk(-150, -30, 1.5));
    const p2 = await open(b, 'http://localhost:5775/', { w: 1280, h: 720, q: 'medium', uid: 'm2b' + Date.now() });
    await qa(p2, () => { const q = window.__qa; q.time(0.45); q.teleport(-150, 0, -48, 0); q.look(Math.PI, 0.15, 18); });
    await sleep(2500);
    const seen = await qa(p2, () => [...window.__qa.remotes().values()].map((r) => ({ name: r.char.labelKey, pet: r.petD, mode: r.pet && r.pet.mode, shown: r.pet && r.pet.root.visible })));
    check(seen.length === 1 && seen[0].pet && seen[0].pet.name === 'Biscuit' && seen[0].pet.stage === 3 && seen[0].mode === 'follow' && seen[0].shown, 'the second browser sees ' + JSON.stringify(seen[0]));
    await shot(p2, 'm2-other');
    console.log('errors', JSON.stringify(page.errors), JSON.stringify(p2.errors));
    check(!page.errors.length && !p2.errors.length, 'no console errors in either browser');
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
