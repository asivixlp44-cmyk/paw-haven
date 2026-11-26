// The live game, as a player gets it: the page from the play URL, straight into the game (joined through the matchmaker), the first
// guide line on screen (the Rescue Van is waiting), walking, no console errors, and where the game socket went (never <id>.host.bloxity.io).
// node tests/live.mjs [url]       (default: https://paw-haven.play.bloxity.io/, which works once the game is hosted)
import { launch, open, sleep, shot, OUT } from './lib.mjs';

const URL = process.argv[2] || 'https://paw-haven.play.bloxity.io/';
let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; };
const text = (page, sel) => page.$eval(sel, (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => '');
const visible = (page, sel) => page.$eval(sel, (e) => !e.hidden && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0).catch(() => false);
const b = await launch();
try {
    const socks = [];
    const page = await open(b, URL, { w: 1366, h: 768, q: 'medium', uid: 'live' + Date.now() });
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    cdp.on('Network.webSocketCreated', (e) => socks.push(e.url));
    console.log('loaded in', page.loadSecs, 's from', URL);
    await sleep(6000);
    check(await visible(page, '#hud') && !(await visible(page, '#start')), 'the HUD is up: joined a room, straight into the game (no start menu)');
    const task = await text(page, '#taskTxt'), pet = await text(page, '#pcName');
    check(/Rescue Van|Rescue Center/i.test(task), 'the first guide line points at the Rescue Van: "' + task + '"');
    check(/No pet yet/i.test(pet), 'a new player has no pet yet: "' + pet + '"');
    check(!(await page.evaluate(() => !!window.__qa)), 'no QA hooks on the live build');
    const env = await page.evaluate(() => { try { return window.Legion && window.Legion.SDK && window.Legion.SDK.environment ? window.Legion.SDK.environment() : null; } catch (e) { return String(e); } });
    console.log('   environment:', JSON.stringify(env));
    const map0 = await page.$eval('#map', (c) => c.toDataURL());
    await page.click('#view'); await page.keyboard.down('KeyW'); await sleep(1500); await page.keyboard.up('KeyW'); await sleep(300);
    check(map0 !== await page.$eval('#map', (c) => c.toDataURL()), 'W moves you (the minimap changes)');
    await shot(page, 'live');
    // a reload opens new sockets: where they go
    await page.reload({ waitUntil: 'domcontentloaded' }); await sleep(9000);
    console.log('   sockets:', socks.map((u) => u.replace(/\?.*$/, '').replace(/\/[A-Za-z0-9_-]{6,}\/[A-Za-z0-9_-]{6,}$/, '/<room>/<id>')).join(', ') || '(none seen)');
    check(socks.length > 0 && !socks.some((u) => /paw-haven\.host\./.test(u)), 'the game socket never goes to paw-haven.host.bloxity.io');
    check(await visible(page, '#hud'), 'after a reload: back in the game');
    console.log('errors', JSON.stringify(page.errors));
    check(page.errors.length === 0, 'no console errors');
    console.log('shot in', OUT);
} finally { await b.close(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
