// Milestone 7: the whole game with REAL INPUT ONLY, on a production build: the keyboard, the mouse and the touch screen as a player uses them,
// the game's own words on screen as the only way to know what happened. (The build keeps the read-only window.__qa so the test can look at
// the game's state: nothing in it is ever called to DO anything, except where a line says "setup": coins or gems put in the purse, a pet
// grown, so a flow that takes hours of play can be reached.)
//
// Desktop (1280x720, keyboard and mouse), then a phone in portrait (390x844, touch: the stick and the buttons): into the Rescue Van, the
// drive (no skip, then skipped), the check-in dialogue, the wait, the kennel hall door, the meet card, making friends (with the mouse, the
// keys, a miss, NOT NOW, ESC), the interview, the certificate, Basil's walk, loading the pet, driving home, the bed, the name, care, a cuddle,
// fetch, the growth cards, a second adoption trip, the pet wagon, riding, the Clover Run, Zoomies, every panel and every button in it, codes,
// the daily reward, gifts, settings, ESC and back on every card and panel.
//
// It FAILS on: a stuck state (a card or panel flag out of step with what is on screen, P.frozen with nothing up, the HUD hidden, a drive's
// bar left up, input that no longer moves you), any console error, and any button that does nothing.
//   node tests/m7-realinput.mjs            both runs         M7=desktop | M7=phone: one of them        OUT_DIR: the screenshots
//   M7_CDN=1: load three.js from the CDN as the hosted game does (default: bundled, so the run needs no network)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startServer, stopAll, launch, open, sleep, ROOT, OUT } from './lib.mjs';
import { SDK_STUB } from './sdk-stub.mjs';
import { SPOTS, ARRIVE, ROUTES } from '../shared/town.js';
import { CFG, CHECKIN, INTERVIEW, species } from '../shared/config.js';

const PORT = +(process.env.M7_PORT || 3257), WEB = PORT + 1;
let fails = 0;
const check = (c, what) => { console.log((c ? '  ok  ' : 'FAIL  ') + what); if (!c) fails++; return c; };

// ----- the production build, served as the game server serves it -----
console.log('building the client (production, QA read-out kept)...');
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'paw-haven-m7-'));
execSync('node node_modules/vite/bin/vite.js build --outDir "' + dist + '" --emptyOutDir', { cwd: path.join(ROOT, 'client'), stdio: 'ignore', env: { ...process.env, VITE_QA: '1', VITE_SERVER_URL: 'http://localhost:' + PORT, ...(process.env.M7_CDN ? {} : { VITE_BUNDLE_THREE: '1' }) } });
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', wasm: 'application/wasm', woff2: 'font/woff2' };
const web = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]), file = path.join(dist, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(WEB, r));
web.unref();
console.log('built into', dist, ', served on', WEB);

// =====================================================================================
// The player: one browser page, as a person at the keyboard and mouse, or a finger on the glass
// =====================================================================================
class Player {
    constructor(page, touch, name) {
        this.page = page; this.touch = touch; this.name = name; this.keys = new Set(); this.stick = null; this.ticks = 0; this.tr = 0; this.expectCards = false; this.problems = []; this.t0 = Date.now();
    }
    log(...a) { console.log('  [' + this.name + ' ' + Math.round((Date.now() - this.t0) / 1000) + 's]', ...a); }
    state() { return this.page.evaluate(() => window.__qa.state()); }
    // ---- seeing ----
    visible(sel) { return this.page.evaluate((s) => { const e = document.querySelector(s); if (!e || e.hidden || e.closest('[hidden]')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden'; }, sel); }
    text(sel) { return this.page.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }, sel); }
    async waitFor(fn, secs, arg) { const t0 = Date.now(); while (Date.now() - t0 < (secs || 8) * 1000) { const v = await this.page.evaluate(fn, arg); if (v) return v; await sleep(100); } return null; }
    async waitVisible(sel, secs) { const t0 = Date.now(); while (Date.now() - t0 < (secs || 6) * 1000) { if (await this.visible(sel)) return true; await sleep(100); } return false; }
    // everything on screen that a click could change, in one comparable piece
    snap() {
        return this.page.evaluate(() => {
            const q = window.__qa, s = q.state(), h = (id) => { const e = document.getElementById(id); return e && !e.hidden ? e.innerHTML : ''; };
            return JSON.stringify({ card: h('card'), modal: h('modal'), confirm: h('confirm'), popup: h('popup'), toasts: document.getElementById('toasts').textContent, big: h('bigText'), coins: s.coins, gems: s.gems, lvl: s.lvl, task: s.task, tp: s.tp, line: s.line,
                pets: s.pets.map((p) => [p.name, p.mode, p.bed, p.stage, p.love, p.food, p.fun, p.clean, p.rest].join('/')).join(), pet: s.pet, riding: s.riding, wagon: s.wagon, act: s.act, trip: !!s.trip, visit: !!s.visit, bed: !!s.bed, race: !!s.race,
                inside: s.inside, q: s.q, fps: !document.getElementById('fps').hidden, hud: !document.getElementById('hud').hidden, rideTxt: document.getElementById('rideTxt').textContent,
                vol: JSON.stringify(q.audio()), sens: q.actions.camSens ? q.actions.camSens() : 0 });
        });
    }
    // ---- the stuck-state checks: what the game thinks against what is on screen ----
    invariants() {
        return this.page.evaluate(() => {
            const q = window.__qa, s = q.state(), vis = (id) => { const e = document.getElementById(id); return !!e && !e.hidden; }, out = [];
            const card = vis('card'), modal = vis('modal'), confirm = vis('confirm');
            if (card !== s.card) out.push('a card flag (' + s.card + ') out of step with #card on screen (' + card + ')');
            if ((modal || confirm) !== s.popup) out.push('a panel flag (' + s.popup + ') out of step with what is on screen (modal ' + modal + ', confirm ' + confirm + ')');
            const busy = s.trip || s.exiting || q.P.exit;
            if (!busy && q.P.frozen && !card && !modal && !confirm && !(q.race.cd > 0)) out.push('P.frozen with nothing on screen');
            if (!s.trip && (document.body.classList.contains('trip') || vis('tripBar'))) out.push('the drive\'s bar or HUD class left up with no drive');
            if (!!s.bed !== vis('bedBar')) out.push('the bed bar (' + vis('bedBar') + ') out of step with bed mode (' + !!s.bed + ')');
            if (vis('waitBar') && !s.visit) out.push('the waiting bar left up with no visit');
            if (!vis('hud') && s.running) out.push('the HUD is hidden');
            if (!s.running) out.push('the game is not running');
            return out;
        });
    }
    async check(label) {
        await sleep(150);
        const bad = await this.invariants();
        for (const b of bad) { this.problems.push(label + ': ' + b); check(false, label + ': STUCK: ' + b); }
        const errs = this.page.errors.splice(0);
        for (const e of errs) { this.problems.push(label + ': console ' + e); check(false, label + ': console error: ' + e); }
        return !bad.length && !errs.length;
    }
    // ---- doing: the mouse or the finger ----
    // a growth card that comes up on its own while something else is being done (the love a pet earns grows it at any moment) is closed with
    // its button, as a player would, so the action goes on; a chapter that is looking for such cards sets expectCards
    async surprise() {
        if (this.expectCards || this.busy) return false;
        this.busy = true;
        try {
            if (!(await this.state()).card) return false;
            const t = await this.text('#card');
            if (!/grew into|all grown up/.test(t)) return false;
            const done = (await this.clickText('#card', 'LOVELY')) || (await this.clickText('#card', 'HOORAY'));
            await sleep(400);
            if (done) { this.log('a growth card came up on its own and was closed: "' + t.slice(0, 50) + '"'); this.cards = (this.cards || 0) + 1; }
            return !!done;
        } finally { this.busy = false; }
    }
    async click(target) {
        try { return await this.click0(target); } catch (e) {
            // (the page drew the button again between finding it and pressing it: a person would just press it again)
            if (typeof target === 'string' && /detached|not clickable|Execution context/.test(e.message)) { await sleep(300); return this.click0(target); }
            throw e;
        }
    }
    async click0(target) {
        if (!(typeof target === 'string' && target.startsWith('#card'))) await this.surprise();
        const el = typeof target === 'string' ? await this.page.$(target) : target;
        if (!el) throw new Error('nothing to click: ' + target);
        // (a button nobody can see is not clicked: puppeteer would wait for it for ever)
        if (!(await el.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); }))) throw new Error('not on screen, so it cannot be clicked: ' + target);
        await el.evaluate((e) => e.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        let timer;
        await Promise.race([this.touch ? el.tap() : el.click(), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('the click never finished: ' + target)), 12000); })]).finally(() => clearTimeout(timer));
    }
    async clickText(rootSel, text) {
        const els = await this.page.$$(rootSel + ' button');
        for (const el of els) { const t = await el.evaluate((e) => e.textContent.replace(/\s+/g, ' ').trim()); if (t.includes(text)) { await this.click(el); return true; } }
        return false;
    }
    async clickLastText(rootSel, text) {
        const els = await this.page.$$(rootSel + ' button');
        for (let i = els.length - 1; i >= 0; i--) { const t = await els[i].evaluate((e) => e.textContent.replace(/\s+/g, ' ').trim()); if (t.includes(text)) { await this.click(els[i]); return true; } }
        return false;
    }
    // ---- doing: the keyboard (or, on a phone, the button on the glass that does the same) ----
    async key(code, ms) {
        if (code !== 'KeyE') await this.surprise();
        if (!this.expectPopup && (await this.state()).popup) { this.log('a panel came up on its own before a key: "' + ((await this.text('#modal')) || (await this.text('#confirm'))).slice(0, 40) + '"'); await this.closeAll('a panel that came up by itself'); }
        if (this.touch) {
            const sel = { KeyE: '#promptBtn', KeyV: '#rideBtn', KeyF: '#throwBtn', Space: '#jumpBtn' }[code];
            if (sel === '#promptBtn') await this.waitVisible(sel, 2.5);
            if (sel) await this.click(sel);
            return;
        }
        await this.page.keyboard.down(code); await sleep(ms || 70); await this.page.keyboard.up(code);
    }
    async esc() { if (!this.touch) { await this.page.keyboard.press('Escape'); await sleep(220); } }
    // ---- walking: W A S D (or the stick) steered by reading where you stand and where the camera looks ----
    camDir() {
        return this.page.evaluate(() => { const e = window.__qa.camera.matrixWorld.elements, x = -e[8], z = -e[10], l = Math.hypot(x, z) || 1; return [x / l, z / l]; });
    }
    async hold(f, r, run) {
        if (this.touch) {
            if (!f && !r) { await this.release(); return; }
            const st = await this.page.evaluate(() => { const b = document.getElementById('stick').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, m: b.width / 2 }; });
            const l = Math.hypot(f, r) || 1, px = st.x + (r / l) * st.m * 0.9, py = st.y - (f / l) * st.m * 0.9;
            if (!this.stick) this.stick = await this.page.touchscreen.touchStart(st.x, st.y);
            await this.stick.move(px, py);
            return;
        }
        const want = new Set();
        if (f > 0.35) want.add('KeyW'); if (f < -0.35) want.add('KeyS'); if (r > 0.35) want.add('KeyD'); if (r < -0.35) want.add('KeyA');
        if (run) want.add('ShiftLeft');
        for (const k of [...this.keys]) if (!want.has(k)) { await this.page.keyboard.up(k); this.keys.delete(k); }
        for (const k of want) if (!this.keys.has(k)) { await this.page.keyboard.down(k); this.keys.add(k); }
    }
    async release() {
        if (this.stick) { try { await this.stick.end(); } catch (e) { /* gone */ } this.stick = null; }
        for (const k of [...this.keys]) await this.page.keyboard.up(k);
        this.keys.clear();
    }
    // one waypoint, with a second try after stepping back and sideways (a person who is stuck against something does the same)
    async goto(x, z, r, secs, run) {
        if (await this.goto0(x, z, r, secs, run)) return true;
        await this.hold(-1, 1, false); await sleep(700); await this.key('Space', 120); await this.hold(0, 1, false); await sleep(500); await this.release();
        return this.goto0(x, z, r, secs, run);
    }
    // one waypoint: steer until within r of it (a hop when stuck against something); false if it takes more than secs
    async goto0(x, z, r, secs, run) {
        r = r || 1.6; secs = secs || 40;
        const t0 = Date.now(); let last = null, lastAt = t0, hops = 0;
        while ((Date.now() - t0) / 1000 < secs) {
            const s = await this.state();
            const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
            if (d < r) { await this.release(); return true; }
            // (a panel the game opened by itself while you walk, the daily reward say: closed, as a player would, or you could not move)
            if (s.popup && !this.expectPopup) {
                await this.release();
                const t = (await this.text('#modal')) || (await this.text('#confirm'));
                this.log('a panel came up on its own: "' + t.slice(0, 50) + '"');
                await this.closeAll('a panel that came up by itself');
                continue;
            }
            const [fx, fz] = await this.camDir(), f = (dx * fx + dz * fz) / d, rt = (dx * -fz + dz * fx) / d;
            if (++this.ticks % 12 === 0 && (await this.surprise())) continue;
            await this.hold(f, rt, run && d > 12);
            if (process.env.M7_TRACE && ++this.tr % 14 === 0) this.log('  walk (' + s.x.toFixed(1) + ', ' + s.z.toFixed(1) + ') to (' + x + ', ' + z + ') f ' + f.toFixed(2) + ' r ' + rt.toFixed(2) + ' keys ' + [...this.keys].join('+') + ' cam ' + fx.toFixed(2) + ',' + fz.toFixed(2) + ' riding ' + s.riding);
            if (Date.now() - lastAt > 800) {
                if (last && Math.hypot(s.x - last.x, s.z - last.z) < 0.6) {
                    hops++;
                    if (hops % 3 === 0) { await this.hold(f, rt > 0 ? -1 : 1, false); await sleep(400); }
                    await this.key('Space', 120);
                }
                last = s; lastAt = Date.now();
            }
            await sleep(70);
        }
        await this.release();
        const w = await this.page.evaluate(() => { const q = window.__qa, s = q.state(); return JSON.stringify({ x: s.x, z: s.z, frozen: q.P.frozen, card: s.card, popup: s.popup, act: s.act, bed: !!s.bed, inside: s.inside, riding: s.riding }); });
        this.log('gave up walking to (' + x + ', ' + z + '): ' + w);
        return false;
    }
    async route(pts, r, run) {
        for (const [x, z] of pts) if (!(await this.goto(x, z, r || 1.8, 40, run))) { const s = await this.state(); this.log('could not reach (' + x + ', ' + z + '): stuck at (' + s.x.toFixed(1) + ', ' + s.z.toFixed(1) + ')'); return false; }
        return true;
    }
    // turn the camera with the mouse (or a finger dragged across the world) until it looks along yaw (0: north)
    async look(yaw) {
        const vp = this.page.viewport();
        for (let i = 0; i < 6; i++) {
            const [fx, fz] = await this.camDir(), cur = Math.atan2(-fx, -fz);
            let d = yaw - cur; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
            if (Math.abs(d) < 0.08) return true;
            const px = -d / (this.touch ? 0.0068 : 0.0045), y = vp.height * 0.4, x0 = vp.width / 2, x1 = Math.max(20, Math.min(vp.width - 20, x0 + px));
            if (this.touch) { const h = await this.page.touchscreen.touchStart(x0, y); await h.move((x0 + x1) / 2, y); await h.move(x1, y); await h.end(); }
            else { await this.page.mouse.move(x0, y); await this.page.mouse.down(); await this.page.mouse.move((x0 + x1) / 2, y, { steps: 3 }); await this.page.mouse.move(x1, y, { steps: 3 }); await this.page.mouse.up(); }
            await sleep(180);
        }
        return false;
    }
    // close whatever is open, the way a person would (ESC, or the button), and say it worked
    async closeAll(label) {
        for (let i = 0; i < 8; i++) {
            const s = await this.state();
            if (!s.card && !s.popup) break;
            if (!this.touch) await this.esc();
            else if (await this.visible('#confirm')) (await this.clickText('#confirm', 'NOT NOW')) || (await this.clickText('#confirm', 'CANCEL')) || (await this.clickText('#confirm', 'OK'));
            else if (await this.visible('#modal')) await this.click('#modal .x');
            else if (await this.visible('#card')) (await this.clickText('#card', 'NOT NOW')) || (await this.clickText('#card', 'DONE')) || (await this.clickText('#card', 'LOVELY')) || (await this.clickText('#card', 'HOORAY'));
            await sleep(250);
        }
        const s = await this.state();
        if (s.card || s.popup) { this.problems.push(label + ': could not close everything'); check(false, label + ': nothing left open after closing (card ' + s.card + ', popup ' + s.popup + ')'); return false; }
        return true;
    }
    // can you still move? (a movement key held for a moment, or the stick pushed: one way or the other)
    async canMove(label) {
        await this.surprise();
        if ((await this.state()).popup && !this.expectPopup) { this.log('a panel was up on its own before moving: "' + ((await this.text('#modal')) || (await this.text('#confirm'))).slice(0, 40) + '"'); await this.closeAll(label); }
        const a = await this.state();
        await this.hold(1, 0, false); await sleep(500); await this.release(); await sleep(100);
        const m = await this.state();
        await this.hold(-1, 0, false); await sleep(500); await this.release();
        const b = await this.state();
        const ok = Math.hypot(a.x - m.x, a.z - m.z) > 0.4 || Math.hypot(m.x - b.x, m.z - b.z) > 0.4 || !!b.act || !!b.trip;
        if (!ok) {
            const why = await this.page.evaluate(() => { const q = window.__qa, s = q.state(); return JSON.stringify({ frozen: q.P.frozen, card: s.card, popup: s.popup, act: s.act, trip: !!s.trip, exiting: s.exiting, race: s.race, bed: !!s.bed, riding: s.riding, wagon: s.wagon, y: s.y, onGround: s.onGround, cardText: document.querySelector('#card').hidden ? '' : document.querySelector('#card').textContent.slice(0, 60) }); });
            this.problems.push(label + ': input is locked ' + why); check(false, label + ': you can still move (input is not locked): ' + why);
        }
        return ok;
    }
}
const adsOf = (page) => page.evaluate(() => window.__sdk.calls.filter((c) => c[0] === 'ads.showRewarded').map((c) => c[1]));

// =====================================================================================
// the chapters
// =====================================================================================
const G = {
    // every enabled button in a panel or card, one at a time: each must DO something (the screen or the game changes), and the thing must
    // not leave anything stuck. open() brings the panel back as it was; opt.after() settles whatever the click opened (a question, a bed to place)
    async buttons(P, rootSel, label, open, opt) {
        opt = opt || {};
        const n = (await P.page.$$(rootSel + ' button, ' + rootSel + ' .tab')).length;
        let clicked = 0;
        for (let i = 0; i < n; i++) {
            if (opt.always || !(await P.visible(rootSel))) await open();
            const els = await P.page.$$(rootSel + ' button, ' + rootSel + ' .tab');
            if (i >= els.length) break;
            const el = els[i], info = await el.evaluate((e) => ({ t: e.textContent.replace(/\s+/g, ' ').trim(), dis: e.disabled, cls: e.className, act: e.dataset.act || e.dataset.tab || (e.hasAttribute('data-x') ? 'x' : '') }));
            const name = label + ' / ' + (info.t || info.act || 'button ' + i);
            if (info.dis || (opt.skip && opt.skip(info))) continue;
            try {
                const before = await P.snap();
                await P.click(el);
                await sleep(opt.wait || 420);
                const after = await P.snap();
                if (before === after && !(opt.same && opt.same(info))) { P.problems.push(name + ': does nothing'); check(false, name + ': the button does something'); }
                if (opt.after) await opt.after(info);
                await G.settle(P, name);
                await P.check(name);
                clicked++;
            } catch (e) { P.problems.push(name + ': ' + e.message); check(false, name + ': ' + e.message); await P.closeAll(name).catch(() => {}); }
        }
        P.log(label + ': ' + clicked + ' buttons clicked, each did something');
    },
    // a question the click opened ("Not enough Coins", "Say goodbye?", a new name): ESC closes it (the keyboard), or its own button (a finger)
    async settle(P, name) {
        if (await P.visible('#confirm')) {
            if (!P.touch) { await P.esc(); check(!(await P.visible('#confirm')), name + ': ESC closes its question'); }
            else await P.closeAll(name);
        }
    },
    // a panel from its button on the HUD (a click), looked at, every button in it, closed with ESC and with its X
    async panel(P, btn, rootSel, label, opt) {
        opt = opt || {};
        const open = async () => { await P.closeAll(label); await P.click(btn); await P.waitVisible('#modal', 3); await sleep(250); };
        await open();
        check(await P.visible('#modal'), label + ': the button opens it');
        await P.check(label + ' open');
        await G.buttons(P, '#modal', label, open, opt);
        if (!(await P.visible('#modal'))) await open();
        // ESC (the keyboard) and the X (the mouse) both close it
        if (!P.touch) { await P.esc(); check(!(await P.visible('#modal')), label + ': ESC closes it'); await open(); }
        await P.click('#modal .x'); await sleep(250);
        check(!(await P.visible('#modal')), label + ': the X closes it');
        await P.check(label + ' closed');
        await P.canMove(label + ' after');
    },
};



// ----- the heart on the making-friends card, read off the screen as eyes would (rem to the right of the middle) -----
const heart = (P) => P.page.evaluate(() => { const h = document.querySelector('#fHeart'), m = h && /translateX\(([-\d.]+)rem\)/.exec(h.style.transform); const f = window.__qa.ui.friendState(); return m && f ? { x: +m[1], lock: f.lock, n: f.n } : null; });
// one hello: wait for the heart to be where the plan says ('green' | 'edge'), then offer your hand: the E key, Space, or the button with the mouse
async function hello(P, how, where) {
    const ok = await P.waitFor(() => { const h = document.querySelector('#fHeart'), m = h && /translateX\(([-\d.]+)rem\)/.exec(h.style.transform), f = window.__qa.ui.friendState(); return !!(m && f && f.lock <= 0); }, 8);
    if (!ok) return false;
    const t0 = Date.now();
    while (Date.now() - t0 < 9000) {
        const h = await heart(P);
        if (h && h.lock <= 0 && (where === 'edge' ? Math.abs(h.x) > 6.2 : Math.abs(h.x) < (how === 'key' ? 1.4 : 0.9))) break;
        await sleep(25);
    }
    if (how === 'key' && !P.touch) await P.key('KeyE', 40);
    else if (how === 'space') { if (P.touch) await P.click('#card [data-b="1"]'); else await P.key('Space', 40); }
    else await P.click('#card [data-b="1"]');
    return true;
}

// ----- into the Rescue Van and out to the Center (the drive on the real clock, or skipped with the ad) -----
async function driveOut(P, S, shot, skip, first = true) {
    check(await P.goto(SPOTS.vanStop.x, SPOTS.vanStop.z + 3, 2, 45, true), 'walked to your van at the curb');
    await sleep(500);
    let s = await S();
    check(s.promptKind === 'van' && s.prompt === 'Get in', 'at the curb the button reads "' + s.prompt + '"');
    await P.check('at the van');
    const t0 = Date.now();
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().trip, 5), 'Get in: the drive starts');
    await sleep(1800);
    s = await S();
    check(s.trip && s.trip.dir === 'out' && s.mount === 'van', 'you are at the wheel, ' + (s.trip && s.trip.left) + ' s to go');
    check(await P.visible('#tripBar') && /On the way to/.test(await P.text('#tripTxt')), 'the drive bar says "' + (await P.text('#tripTxt')) + '"');
    await P.check('during the drive');
    await shot('01-drive');
    // the camera can be dragged during the drive; ESC (the settings) opens and closes on it without breaking it
    await P.look(Math.PI * 0.75);
    await sleep(300);
    if (!P.touch) {
        await P.esc(); await sleep(300);
        check(await P.visible('#modal') && /SETTINGS/.test(await P.text('#modal')), 'ESC during the drive opens the settings');
        await P.esc(); await sleep(300);
        check(!(await P.visible('#modal')), 'ESC closes them again');
        await P.check('after the settings on the drive');
    }
    if (skip) {
        const label = await P.text('#tripSkip');
        check(/WATCH AD/.test(label), 'SKIP offers an ad: "' + label + '"');
        await P.click('#tripSkip');
        check(await P.waitFor(() => !window.__qa.state().trip, 8), 'SKIP: the van is there');
        check((await adsOf(P.page)).includes('skip-drive'), 'the rewarded ad was "skip-drive"');
    } else {
        for (let i = 0; i < 100; i++) { await sleep(1000); s = await S(); if (!s.trip) break; if (i % 20 === 5) await P.check('mid-drive'); }
        check(!(await S()).trip, 'the van pulled up by itself after ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s (the route is ' + ROUTES.out.total.toFixed(0) + ' s)');
    }
    await sleep(2200);
    s = await S();
    check(!s.exiting && Math.abs(s.x - ARRIVE.center.x) < 4 && Math.abs(s.z - ARRIVE.center.z) < 4, 'you stand at the Rescue Center (' + s.x + ', ' + s.z + ')');
    check(!first || s.task === 'checkin', 'the guide: "' + s.line + '"');
    check(!(await P.visible('#tripBar')), 'the drive bar is gone');
    await P.check('arrived');
    await P.canMove('after the drive');
    await shot('02-arrived');
}

// ----- the front desk: Juniper's three questions, answered with clicks -----
async function checkIn(P, S, shot) {
    check(await P.route([[0, -460], [0, -474], [0, SPOTS.desk.z + 3]], 2.2, true), 'walked in through the front door to the desk');
    await sleep(500);
    let s = await S();
    check(s.inside === 'center' && s.prompt === 'Talk to Juniper', 'the button reads "' + s.prompt + '"');
    await shot('03-desk');
    // E, then back out with ESC (or the screen's close), and in again
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().talk, 3), 'E: Juniper\'s talk is up');
    await P.check('talk open');
    if (!P.touch) { await P.esc(); check(!(await S()).card && !(await P.visible('#card')), 'ESC closes the talk'); await P.check('talk closed'); await P.canMove('after the talk'); await P.key('KeyE'); await P.waitFor(() => window.__qa.state().talk, 3); }
    for (let i = 0; i < 3; i++) {
        const q = await P.text('#talkSay');
        check(q === CHECKIN[i].q, 'question ' + (i + 1) + ': "' + q + '"');
        await P.click('#talkAns button[data-k="' + (i % 3) + '"]');
        await sleep(300);
        const reply = await P.text('#talkSay');
        check(reply === CHECKIN[i].a[i % 3][1], 'her reply: "' + reply + '"');
        await P.click('#talkAns .go'); await sleep(250);
    }
    check(/seat/i.test(await P.text('#talkSay')), 'then she says: "' + (await P.text('#talkSay')) + '"');
    await shot('04-talk-done');
    await P.click('#talkAns .go');
    check(await P.waitFor(() => window.__qa.state().visit, 4), 'checked in: you are on the list');
    check(!(await S()).card, 'the talk card is gone');
    await P.check('checked in');
}

// ----- the waiting room: the bar counts to your name; skipped with the ad, or waited out on the real clock -----
async function waitCalled(P, S, shot, skip, first = true) {
    await sleep(900);
    check(await P.visible('#waitBar') && /Waiting to be called/.test(await P.text('#waitTxt')), 'the wait bar is up: "' + (await P.text('#waitTxt')) + '"');
    await P.check('waiting');
    await shot('05-waiting');
    await P.canMove('while waiting');
    if (skip) {
        check(/WATCH AD/.test(await P.text('#waitSkip')), 'the wait offers "' + (await P.text('#waitSkip')) + '"');
        await P.click('#waitSkip');
    }
    check(await P.waitFor(() => window.__qa.state().called, 25), 'your name is called');
    await sleep(900);
    check(!(await P.visible('#waitBar')) && (!first || /Meet the animals/.test((await S()).line)), 'the bar is gone; the guide: "' + (await S()).line + '"');
    await P.check('called');
}

// ----- the kennels: walk to one, its card, NOT NOW, the make-friends game (a miss, the mouse, the keys, NOT NOW, ESC), "I'd like this one" -----
async function meetFriend(P, S, shot, stall, full, first = true) {
    const sp = SPOTS['stall' + stall];
    check(await P.route([[17, -490], [17, -501], [0, -504], [0, -514], [sp.x, -524], [sp.x, sp.z + 1]], 2, true), 'walked through the kennel hall\'s door to kennel ' + (stall + 1));
    await sleep(600);
    let s = await S();
    check(/^Meet the /.test(s.prompt), 'the button reads "' + s.prompt + '"; the kennels hold ' + s.barn.join(', '));
    await shot('06-kennel');
    // the card, then NOT NOW: it closes, you can walk
    await P.key('KeyE');
    check(await P.waitVisible('#card .mpic', 3), 'E: the animal\'s card: ' + (await P.text('#card')).slice(0, 100));
    await shot('07-meet');
    await P.check('meet card');
    if (full) {
        await P.clickText('#card', 'NOT NOW'); await sleep(350);
        check(!(await S()).card && !(await P.visible('#card')), 'NOT NOW closes the card');
        await P.check('after NOT NOW');
        await P.canMove('after NOT NOW'); await P.goto(sp.x, sp.z + 1, 1.5, 8);
        await sleep(500);
        // E, then ESC (the keyboard) closes it too
        if (!P.touch) { await P.key('KeyE'); await P.waitVisible('#card .mpic', 3); await P.esc(); check(!(await S()).card && !(await P.visible('#card')), 'ESC closes the meet card'); await P.check('after ESC'); }
        await P.key('KeyE'); await P.waitVisible('#card .mpic', 3);
        // MAKE FRIENDS, then NOT NOW in the middle of the game
        await P.clickText('#card', 'MAKE FRIENDS');
        check(await P.waitFor(() => window.__qa.state().friend, 3), 'MAKE FRIENDS: the timing game is up');
        await shot('08-friend');
        await P.check('friend game');
        await hello(P, 'key', 'green');
        await sleep(300);
        await P.clickText('#card', 'NOT NOW'); await sleep(350);
        check(!(await S()).card && !(await S()).friend && !(await P.visible('#card')), 'NOT NOW in the middle of the game closes it for good');
        await P.check('after NOT NOW in the game');
        await P.canMove('after the game');
        await P.goto(sp.x, sp.z + 1, 1.5, 8);
        // ... and ESC in the middle of it (the keyboard)
        if (!P.touch) {
            await P.key('KeyE'); await P.waitVisible('#card .mpic', 3); await P.clickText('#card', 'MAKE FRIENDS'); await P.waitFor(() => window.__qa.state().friend, 3);
            await P.esc(); check(!(await S()).card && !(await S()).friend && !(await P.visible('#card')), 'ESC in the middle of the game closes it');
            await P.check('after ESC in the game');
            await P.goto(sp.x, sp.z + 1, 1.5, 8);
        }
        await sleep(400);
        await P.key('KeyE'); await P.waitVisible('#card .mpic', 3);
    }
    // the real game: MAKE FRIENDS, a press outside the green (nothing lost), then three hellos: the E key, the mouse on OFFER YOUR HAND, Space
    await P.clickText('#card', 'MAKE FRIENDS');
    check(await P.waitFor(() => window.__qa.state().friend, 3), 'MAKE FRIENDS: the game is up');
    await hello(P, 'key', 'edge'); await sleep(450);
    check((await P.page.evaluate(() => window.__qa.ui.friendState())).n === 0, 'a press outside the green: nothing lost, it tries again');
    await hello(P, 'key', 'green'); await sleep(250);
    await hello(P, 'click', 'green'); await sleep(250);
    check((await P.page.evaluate(() => window.__qa.ui.friendState())).n === 2, 'two hellos so far');
    await shot('09-friend-2');
    await hello(P, 'space', 'green');
    await sleep(300);
    check(/You made a friend/.test(await P.text('#fMsg')) || !(await S()).card, 'the third hello: "' + (await P.text('#fMsg')) + '"');
    // THE BUG: the card used to stay on screen with buttons that did nothing. It closes by itself now
    check(await P.waitFor(() => !window.__qa.state().card, 3.5), 'the card closes by itself after the third heart');
    check(!(await P.visible('#card')) && !(await S()).friend, '#card is off the screen');
    await P.check('after the third heart');
    check(await P.waitFor((k) => { const v = window.__qa.state().visit; return v && v.stall === k; }, 5, stall), 'the animal in kennel ' + (stall + 1) + ' is the one you\'d like');
    await sleep(500);
    s = await S();
    check(!first || (s.task === 'adopt' && /See Basil in his office/.test(s.line)), 'the guide line changed: "' + s.line + '"');
    await P.canMove('after making friends');
    await shot('10-friend-made');
}


// ----- Basil's office: the interview (ESC out of it first, then through it with clicks), the certificate, Basil walks you out -----
async function interview(P, S, shot, escFirst, certEsc, first = true) {
    check(await P.route([[0, -514], [0, -504], [17, -501], [17, -490], [24, -488], [SPOTS.office.x - 2, SPOTS.office.z]], 2, true), 'walked to Basil\'s office');
    await sleep(600);
    let s = await S();
    check(s.prompt === 'Talk to Basil', 'the button reads "' + s.prompt + '"');
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().talk, 3), 'E: Basil\'s talk is up');
    await P.check('interview open');
    if (escFirst && !P.touch) { await P.esc(); check(!(await S()).card && !(await P.visible('#card')), 'ESC closes the interview'); await P.check('interview closed'); await P.canMove('after the interview ESC'); await P.goto(SPOTS.office.x - 2, SPOTS.office.z, 2, 8); await P.key('KeyE'); await P.waitFor(() => window.__qa.state().talk, 3); }
    for (let i = 0; i < INTERVIEW.length; i++) {
        const good = INTERVIEW[i].a.findIndex((a) => a[1]);
        check((await P.text('#talkSay')) === INTERVIEW[i].q, 'interview question ' + (i + 1) + ': "' + (await P.text('#talkSay')) + '"');
        await P.click('#talkAns button[data-k="' + good + '"]');
        await sleep(300);
        if (i === 0) { check(/\+12 love/.test(await P.text('#talkSay')), 'a caring answer: "' + (await P.text('#talkSay')) + '"'); await shot('11-interview'); }
        await P.click('#talkAns .go'); await sleep(250);
    }
    await shot('12-interview-done');
    await P.click('#talkAns .go');
    check(await P.waitFor(() => window.__qa.state().pets.length >= 1, 6), 'adopted: the server made it yours');
    await sleep(900);
    check(await P.visible('#card') && /ADOPTION|Adoption|adopt|Certificate|CERTIFICATE/.test(await P.text('#card')), 'the certificate: ' + (await P.text('#card')).slice(0, 110));
    await shot('13-cert');
    await P.check('certificate');
    if (certEsc && !P.touch) { await P.esc(); }
    else await P.clickText('#card', 'Take us home');
    await sleep(500);
    check(!(await S()).card && !(await P.visible('#card')), 'the certificate closes');
    await P.check('after the certificate');
    await sleep(1800);
    s = await S();
    const pet = s.pets[s.pets.length - 1];
    check(pet && pet.mode === 'follow', 'the new friend is at your side (' + (pet && pet.mode) + ')');
    check(!first || (s.task === 'drivehome' && /Load/.test(s.line)), 'the guide: "' + s.line + '"');
    await P.canMove('after the certificate');
    await shot('14-at-side');
}

// ----- the van at the bay: load the pet, drive home -----
async function driveHome(P, S, shot, skip, first = true) {
    check(await P.route([[24, -488], [16, -488], [0, -476], [0, -462], [-10, -456], [SPOTS.vanBay.x + 2, SPOTS.vanBay.z + 1]], 2.2, true), 'walked to the van at the drop-off bay');
    await sleep(700);
    let s = await S();
    check(/^Load /.test(s.prompt), 'the button reads "' + s.prompt + '"');
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().load === 'done', 14), 'the doors open, the pet hops in, the doors shut');
    await sleep(500);
    s = await S();
    check(s.prompt === 'Get in', 'the button reads "' + s.prompt + '"');
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().trip, 5), 'Get in: the drive home');
    await sleep(1500);
    s = await S();
    check(s.trip && s.trip.dir === 'back' && /Heading home with/.test(await P.text('#tripTxt')), 'the bar says "' + (await P.text('#tripTxt')) + '"');
    await P.check('on the way home');
    await shot('15-back-trip');
    if (skip) {
        await P.click('#tripSkip');
        check(await P.waitFor(() => !window.__qa.state().trip, 8), 'SKIP: home');
    } else check(await P.waitFor(() => !window.__qa.state().trip, 60), 'the van brings you home');
    await sleep(2400);
    s = await S();
    check(Math.abs(s.x - ARRIVE.home.x) < 4 && Math.abs(s.z - ARRIVE.home.z) < 4 && s.van && s.van.at === 'home', 'you are home (' + s.x + ', ' + s.z + ')');
    const pet = s.pets[s.pets.length - 1];
    check(pet.mode === 'follow', 'the pet is at your side again (' + pet.mode + ')');
    check(!s.visit && (!first || s.task === 'home'), 'the guide: "' + s.line + '"');
    await P.check('home');
    await P.canMove('home from the drive');
}

// the name card on screen (a growth card that comes first is closed with its button)
async function nameCardUp(P, S, shot, secs) {
    const t0 = Date.now();
    while ((Date.now() - t0) / 1000 < secs) {
        if (await P.page.evaluate(() => !!document.querySelector('#petNameIn') && !document.querySelector('#card').hidden)) return true;
        if ((await S()).card) await growCard(P, S, shot, 'button'); else await sleep(300);
    }
    return false;
}

// ----- the bed (cancel it, ask for it again from PETS, rotate, place) and the name card -----
async function bedAndName(P, S, shot, name, escName) {
    check(await P.route([[SPOTS.homeDoor.x, SPOTS.homeDoor.z + 4], [-150, 2]], 2, true), 'walked in at your cottage door');
    check(await P.waitFor(() => window.__qa.state().task === 'bed', 5), 'the guide: "' + (await S()).line + '"');
    check(await P.waitFor(() => !!window.__qa.state().bed, 4), 'the bed\'s ghost comes up by itself');
    await P.check('bed ghost');
    await shot('16-bed-ghost');
    // CANCEL, then PETS > PLACE BED asks for it again
    await P.click('#bedCancel'); await sleep(400);
    check(!(await S()).bed && !(await P.visible('#bedBar')), 'CANCEL puts the bed away and the bar goes');
    await P.check('bed cancelled');
    await P.canMove('after the bed cancel');
    await P.click('#bPets'); await P.waitVisible('#modal', 3);
    check(await P.clickText('#modal', 'PLACE BED'), 'PETS has a PLACE BED button');
    await sleep(500);
    check(!!(await S()).bed && !(await P.visible('#modal')), 'PLACE BED closes PETS and the ghost is back');
    await P.check('bed from PETS');
    check(await P.goto(-135, 10, 2, 25), 'walked into the pet room');
    await sleep(400);
    check((await S()).bed && (await S()).bed.ok, 'in the pet room the ghost is green');
    await P.click('#bedRot'); await sleep(200);
    await P.click('#bedPlace');
    check(await P.waitFor(() => { const p = window.__qa.state().pets; return p.length && !!p[p.length - 1].bed; }, 5), 'PLACE: the bed is down');
    const up = await nameCardUp(P, S, shot, 20);
    if (!up) P.log('state: ' + JSON.stringify(await P.page.evaluate(() => { const s = window.__qa.state(); return { card: s.card, task: s.task, popup: s.popup, act: s.act, bed: s.bed, unnamed: s.unnamed, prompt: s.prompt, mode: s.pets.map((p) => p.mode) }; })));
    check(up, 'then the name card comes up');
    await P.check('name card');
    await shot('17-name-card');
    if (escName && !P.touch) {
        await P.esc(); check(!(await S()).card && !(await P.visible('#card')), 'ESC closes the name card (it asks again in a while)');
        await P.check('after ESC on the name card'); await P.canMove('after ESC on the name card');
        const again = await nameCardUp(P, S, shot, 20);
        if (!again) P.log('state at the failure: ' + JSON.stringify(await P.page.evaluate(() => { const s = window.__qa.state(); return { card: s.card, task: s.task, ti: s.ti, popup: s.popup, act: s.act, bed: s.bed, unnamed: s.unnamed, prompt: s.prompt, pets: s.pets.map((p) => p.name + '/' + p.mode) }; })));
        check(again, 'the name card asks again');
    }
    // the dice, a suggestion, then typing a name
    await P.click('#nameDice'); await sleep(200);
    await P.click('#nameSugg [data-name]'); await sleep(200);
    if (!P.touch) { await P.page.click('#petNameIn', { clickCount: 3 }); await P.page.keyboard.type(name); await P.page.keyboard.press('Enter'); }
    else { await P.page.evaluate(() => { document.querySelector('#petNameIn').value = ''; }); await P.page.focus('#petNameIn'); await P.page.keyboard.type(name); await P.click('#card [data-b="0"]'); }
    check(await P.waitFor((n) => { const p = window.__qa.state().pets; return p.length && p[p.length - 1].name === n; }, 5, name), 'named: ' + name);
    await sleep(500);
    if ((await S()).card && /grew into|all grown up/.test(await P.text('#card'))) await growCard(P, S, shot, 'button');
    check(!(await S()).card && !(await P.visible('#card')), 'the name card closes');
    await P.check('named');
    check(await P.waitFor(() => window.__qa.state().task === 'feed', 4), 'the guide: "' + (await S()).line + '"');
}

// ----- care: the bowl, a cuddle, fetch outside; the cards that come up by themselves are closed (by button, or ESC) -----
async function care(P, S, shot, name) {
    check(await P.goto(SPOTS.homeBowl.x + 2.5, SPOTS.homeBowl.z - 1, 1.8, 40, true), 'walked to the food bowl');
    await sleep(900);
    let s = await S();
    check(/^Feed /.test(s.prompt), 'at the bowl the button reads "' + s.prompt + '"');
    const food0 = s.pets[s.pets.length - 1].food;
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().act === 'feed', 4), 'feeding: the bar is up');
    check(await P.visible('#useBar'), 'the use bar is on screen');
    await P.check('feeding');
    check(await P.waitFor((f) => { const p = window.__qa.state().pets; return p[p.length - 1].food > f + 15; }, 8, food0), 'fed: food ' + food0 + ' -> ' + (await S()).pets.slice(-1)[0].food);
    await sleep(500);
    await P.check('after feeding');
    await growCard(P, S, shot, 'button');
    check(await P.waitFor(() => window.__qa.state().task === 'cuddle', 5), 'the guide: "' + (await S()).line + '"');
    // a cuddle: next to the pet
    await sleep(800);
    check(await P.waitFor(() => { window.__qa.think(); return window.__qa.state().promptKind === 'cuddle'; }, 10), 'next to ' + name + ' the button reads "' + (await S()).prompt + '"');
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().task === 'fetch', 6), 'cuddled; the guide: "' + (await S()).line + '"');
    await P.check('after the cuddle');
    await growCard(P, S, shot, 'esc');
    // fetch, outside: the throw button / F
    check(await P.route([[SPOTS.homeDoor.x, SPOTS.homeDoor.z + 4], [SPOTS.homeDoor.x, SPOTS.homeDoor.z - 12]], 2.4, true), 'walked out to the garden');
    await sleep(500);
    for (let i = 0; i < 3; i++) {
        await growCard(P, S, shot, 'button');
        await P.key('KeyF');
        await sleep(i ? 300 : 800);
        if (!i) check((await S()).pets.slice(-1)[0].mode === 'fetch', 'F throws the ball and the pet runs after it');
        await P.waitFor(() => window.__qa.state().pets.slice(-1)[0].mode === 'follow', 14);
        await sleep(1700);
        await P.check('fetch ' + (i + 1));
    }
    await growCard(P, S, shot, 'button');
    s = await S();
    check(s.task === 'walk', 'three fetches; the guide: "' + s.line + '"');
    await P.canMove('after fetch');
}

// a growth card that has come up by itself (Junior from all that care): closed with its button or ESC
async function growCard(P, S, shot, how) {
    P.expectCards = true;
    try { return await growCard0(P, S, shot, how); } finally { P.expectCards = false; }
}
async function growCard0(P, S, shot, how) {
    if (!(await S()).card) { await P.waitFor(() => window.__qa.state().card, 1.5); }
    if (!(await S()).card) return false;
    const txt = await P.text('#card');
    P.log('a card: ' + txt.slice(0, 80));
    await sleep(500); await shot('card-' + Date.now() % 100000);
    if (how === 'esc' && !P.touch) { await P.esc(); } else await P.clickText('#card', 'LOVELY') || await P.clickText('#card', 'HOORAY') || await P.clickText('#card', 'DONE');
    await sleep(350);
    check(!(await S()).card && !(await P.visible('#card')), 'the card "' + txt.slice(0, 40) + '" closes (' + how + ')');
    await P.check('after a card');
    return true;
}


// setup only: things that take hours of play (coins, gems, a pet grown up) are put in place so the flow that follows can be played for real
const setup = (P, o) => P.page.evaluate((m) => window.__qa.give(m), o);
const typeInto = async (P, sel, text) => {
    if (P.touch) { await P.page.evaluate((s) => { document.querySelector(s).value = ''; }, sel); await P.page.focus(sel); } else await P.page.click(sel, { clickCount: 3 });
    await P.page.keyboard.type(text);
};
const petAtSide = async (P, S) => { const s = await S(); const p = s.pets.find((x) => x.id === s.pet); return p || null; };

// ----- the panels again, now that there is a pet (and some coins): every button of PETS and of every SHOP tab -----
async function panelsWithPet(P, S, shot) {
    const phone = P.touch;
    P.log('panels with a pet');
    // PETS: AT MY SIDE / STAY HOME, RENAME (a question), DRESS (and its BACK), PLACE BED (and CANCEL), TREAT (not enough gems), MORE ROOM
    const openPets = async () => { await P.closeAll('pets'); await P.click('#bPets'); await P.waitVisible('#modal', 3); await sleep(250); };
    await openPets();
    await shot('20-pets');
    await G.buttons(P, '#modal', 'pets', openPets, {
        always: true, skip: (i) => i.act === 'bye',
        after: async (i) => {
            if (i.act === 'bed') { await sleep(300); check(!!(await S()).bed, 'PLACE BED: bed mode is on'); await P.click('#bedCancel'); await sleep(300); check(!(await S()).bed, 'CANCEL ends it'); }
            if (i.act === 'dress') { check(/wear/.test(await P.text('#modal')), 'DRESS: "' + (await P.text('#modal .banner')).slice(0, 40) + '"'); await P.clickText('#modal', 'BACK'); await sleep(250); }
            if (i.act === 'side') { await openPets(); }
        },
    });
    // the pet is at your side again (STAY HOME might have been the last word)
    await openPets();
    if (!(await petAtSide(P, S))) { await P.clickText('#modal', 'AT MY SIDE'); await sleep(400); }
    check(!!(await petAtSide(P, S)), 'the pet is at your side');
    // RENAME all the way: a new name typed in a question and its button
    await P.clickText('#modal', 'RENAME'); await P.waitVisible('#renameIn', 3);
    await typeInto(P, '#renameIn', 'Pip');
    await P.clickText('#confirm', 'RENAME');
    check(await P.waitFor(() => window.__qa.state().pets.some((p) => p.name === 'Pip'), 4), 'RENAME: the pet is Pip now');
    await P.check('after RENAME');
    await P.closeAll('pets');
    // the Treat Jar: every tab, every button (coins first: the codes panel gives some)
    await codes(P, S);
    const openShop = (tab) => async () => { await P.closeAll('shop'); await P.click('#bShop'); await P.waitVisible('#modal', 3); if (tab !== 'dress') { await P.click('#modal [data-tab="' + tab + '"]'); await sleep(250); } else await sleep(200); };
    for (const tab of ['dress', 'saddle', 'trail', 'home', 'boost']) {
        const open = openShop(tab);
        await open();
        check(await P.visible('#modal [data-tab="' + tab + '"].on'), 'shop tab ' + tab + ' is up');
        await shot('21-shop-' + tab);
        await G.buttons(P, '#modal .pbody', 'shop ' + tab, open, { always: true });
    }
    await P.closeAll('shop');
    await P.canMove('after the shop');
}

// ----- codes: typed (a good one, the same again, nonsense, an empty box), with the keyboard's Enter and the REDEEM button -----
async function codes(P, S) {
    await P.closeAll('codes');
    await P.click('#bCodes'); await P.waitVisible('#codeIn', 3);
    check(await P.visible('#modal #codeIn'), 'CODES: the box is up');
    const c0 = (await S()).coins;
    await P.clickText('#modal', 'REDEEM'); await sleep(450);
    check(/code/i.test(await P.text('#toasts')) || /code/i.test(await P.text('#codeRes')), 'REDEEM on an empty box says something: "' + (await P.text('#codeRes') || await P.text('#toasts')) + '"');
    await typeInto(P, '#codeIn', 'pawhaven');
    if (P.touch) await P.clickText('#modal', 'REDEEM'); else await P.page.keyboard.press('Enter');
    check(await P.waitFor((c) => window.__qa.state().coins >= c + 250, 4, c0), 'the code PAWHAVEN: coins ' + c0 + ' -> ' + (await S()).coins);
    await P.clickText('#modal', 'REDEEM'); await sleep(450);
    check(/already/.test(await P.text('#codeRes')), 'the same code again: "' + (await P.text('#codeRes')) + '"');
    await typeInto(P, '#codeIn', 'nonsense'); await P.clickText('#modal', 'REDEEM'); await sleep(450);
    check(/doesn't work/.test(await P.text('#codeRes')), 'a made-up code: "' + (await P.text('#codeRes')) + '"');
    await P.check('codes');
    if (!P.touch) { await P.esc(); check(!(await P.visible('#modal')), 'ESC closes CODES (even from the box)'); } else await P.click('#modal .x');
    await P.check('codes closed');
    await P.canMove('after the codes');
}

// ----- the daily reward and the free gifts -----
async function dailyAndGifts(P, S, shot) {
    await P.closeAll('daily');
    const c0 = (await S()).coins;
    await P.click('#bDaily'); await P.waitVisible('#modal', 3);
    check(/DAILY REWARD/.test(await P.text('#modal')), 'the DAILY tile opens its panel');
    await shot('22-daily');
    if (await P.clickText('#modal', 'CLAIM')) {
        check(await P.waitFor((c) => window.__qa.state().coins > c, 4, c0), 'CLAIM: coins ' + c0 + ' -> ' + (await S()).coins);
        check(await P.waitFor(() => document.querySelector('#modal').hidden, 3), 'the panel closes by itself after the claim');
    } else { P.log('the daily reward was already claimed'); await P.closeAll('daily'); }
    await P.check('after the daily');
    // gifts: the first one is ready after two minutes of play
    await P.click('#bGift'); await P.waitVisible('#modal', 3);
    await shot('23-gifts');
    const g0 = (await S()).coins + (await S()).gems * 1000;
    if (await P.clickText('#modal', 'OPEN')) { check(await P.waitFor((g) => { const s = window.__qa.state(); return s.coins + s.gems * 1000 > g; }, 4, g0), 'a free gift opened: it paid'); }
    else P.log('no gift ready yet');
    await P.closeAll('gifts');
    await P.check('after the gifts');
}

// ----- the growth cards: Teen, then all the way to Grown (setup: the love it takes). The cards come one after another (a Junior one may be
// waiting from the care already): each is closed in turn, with its button or ESC, and the next one comes up in its place -----
async function growing(P, S, shot) {
    P.expectCards = true;
    try { await growing0(P, S, shot); } finally { P.expectCards = false; }
}
async function growing0(P, S, shot) {
    await setup(P, { pet: { stage: 2 } });
    await sleep(900);
    await setup(P, { pet: { stage: 3 } });
    const seen = [];
    for (let i = 0; i < 6; i++) {
        if (!(await S()).card) await P.waitFor(() => window.__qa.state().card, 2.5);
        if (!(await S()).card) break;
        const txt = await P.text('#card');
        seen.push(txt);
        await sleep(500); await shot('24-grow-' + i);
        await P.check('growth card ' + (i + 1));
        const how = i % 2 && !P.touch ? 'esc' : 'button';
        if (how === 'esc') await P.esc(); else (await P.clickText('#card', 'LOVELY')) || (await P.clickText('#card', 'HOORAY'));
        await sleep(450);
        const now = (await S()).card ? await P.text('#card') : '';
        check(now !== txt, 'the card "' + txt.slice(0, 44) + '" closes (' + how + ')' + (now ? ' and the next one comes up' : ''));
        await P.check('after a growth card');
    }
    check(seen.some((t) => /all grown up/.test(t)), 'the Grown card came up (' + seen.length + ' card' + (seen.length === 1 ? '' : 's') + ' in all: ' + seen.map((t) => t.slice(0, 30)).join(' | ') + ')');
    check(!(await S()).card && !(await P.visible('#card')), 'no card is left on screen');
    await sleep(500);
    check(/RIDE/.test(await P.text('#rideTxt')), 'the pet is Grown: the button reads "' + (await P.text('#rideTxt')) + '"');
}


// follow the guide's arrow until the game says it is enough (the jobs' markers, a ring...)
async function followArrow(P, S, done, secs) {
    const t0 = Date.now();
    while ((Date.now() - t0) / 1000 < (secs || 90)) {
        const s = await S();
        if (done(s)) return true;
        // (a growth card that comes up on the way is closed, as a player would; the shift's own card ends the walk)
        if (s.card) { if (/Shift done/.test(await P.text('#card'))) return true; await P.clickText('#card', 'LOVELY') || await P.clickText('#card', 'HOORAY') || await P.clickText('#card', 'DONE'); await sleep(400); continue; }
        if (s.target) await P.goto(s.target.x, s.target.z, 2.2, 14, true); else await sleep(300);
    }
    return false;
}

// ----- a job shift: WORK on the Pet Walker, the markers (the arrow shows the way), the "Shift done" card (DONE, ESC) -----
async function jobShift(P, S, shot) {
    P.log('a job shift');
    await P.closeAll('jobs');
    await P.click('#bJobs'); await P.waitVisible('#modal', 3);
    check(await P.clickText('#modal', 'WORK'), 'JOBS: WORK on the first job');
    await sleep(500);
    check(!(await P.visible('#modal')) && !!(await S()).shift, 'the panel closes and the shift is on: "' + (await S()).line + '"');
    await P.check('shift started');
    await shot('30-shift');
    const done = await followArrow(P, S, (s) => !s.shift, 170);
    check(done, 'the markers walked: the shift is over');
    check(await P.waitFor(() => window.__qa.state().card, 5) && /Shift done/.test(await P.text('#card')), 'the card: "' + (await P.text('#card')).slice(0, 60) + '"');
    await shot('31-shift-done');
    await P.check('shift card');
    if (!P.touch) await P.esc(); else await P.clickText('#card', 'DONE');
    await sleep(350);
    check(!(await S()).card && !(await P.visible('#card')), 'the shift card closes');
    await P.check('after the shift card');
    await P.canMove('after the shift');
}

// ----- the pet wagon (while the pet is little): V, roll, V -----
async function wagon(P, S, shot) {
    P.log('the wagon');
    check(/WAGON/.test(await P.text('#rideTxt')), 'with a little pet the button reads "' + (await P.text('#rideTxt')) + '"');
    await P.key('KeyV');
    check(await P.waitFor(() => window.__qa.state().wagon, 4), 'V: in the pet wagon');
    await sleep(500);
    const s0 = await S();
    check(s0.mount === 'wagon' && s0.pets.some((p) => p.mode === 'carry'), 'you sit in the wagon, the pet is in its basket');
    await P.check('in the wagon');
    await shot('32-wagon');
    await P.goto(s0.x + 14, s0.z - 10, 2, 12);
    check(Math.hypot((await S()).x - s0.x, (await S()).z - s0.z) > 8, 'the wagon rolls');
    await P.key('KeyV');
    check(await P.waitFor(() => !window.__qa.state().wagon && window.__qa.state().mount === '', 4), 'V again: on foot');
    await P.check('out of the wagon');
    await P.canMove('after the wagon');
}

// back at your cottage's door: the R key, or the settings' GO HOME on a phone (a real way to get home from anywhere in town)
async function goHome(P, S) {
    if (!P.touch) await P.key('KeyR');
    else { await P.closeAll('go home'); await P.click('#bSettings'); await P.waitVisible('#modal', 3); await P.clickText('#modal', 'GO HOME'); }
    await sleep(3000);
    const s = await S();
    check(Math.abs(s.x - SPOTS.homeDoor.x) < 12 && Math.abs(s.z - SPOTS.homeDoor.z) < 12, 'GO HOME: you are at your cottage door (' + s.x + ', ' + s.z + ')');
    await P.check('after going home');
}

// ----- a Grown pet: RIDE, the Trail Gate, the Clover Run (countdown, rings, the card), Zoomies -----
async function rideAndRun(P, S, shot) {
    P.log('ride');
    await goHome(P, S);
    // (the pet comes to your side after the trip home, then V)
    await P.waitFor(() => { const s = window.__qa.state(), p = s.pets.find((x) => x.id === s.pet); return p && Math.hypot(p.x - s.x, p.z - s.z) < 5; }, 10);
    let mounted = false;
    for (let i = 0; i < 3 && !mounted; i++) { await P.key('KeyV'); mounted = await P.waitFor(() => window.__qa.state().riding && window.__qa.state().mount === 'pet', 3); }
    if (!mounted) P.log('not riding: ' + JSON.stringify(await P.page.evaluate(() => { const s = window.__qa.state(); return { ride: document.querySelector('#rideTxt').textContent, riding: s.riding, wagon: s.wagon, pets: s.pets.map((p) => [p.name, p.stage, p.mode, p.x, p.z, p.shown].join('/')), me: [s.x, s.z], card: s.card, popup: s.popup, inside: s.inside, act: s.act, frozen: window.__qa.P.frozen }; })));
    check(mounted, 'V: riding the pet');
    await sleep(600);
    await P.check('riding');
    await shot('33-riding');
    await P.canMove('on the ride');
    // to the Trail Gate along the road
    check(await P.route([[-150, -52], [-150, -60], [-146, -68.5], [-100, -68.5], [40, -68.5], [68, -72], [80, -88], [80, -98], [112, -98], [SPOTS.trailGate.x - 3, SPOTS.trailGate.z]], 2.5, true), 'rode to the Trail Gate');
    await sleep(500);
    let s = await S();
    check(s.promptKind === 'race', 'at the Trail Gate, riding: "' + s.prompt + '"');
    await P.key('KeyE');
    check(await P.waitFor(() => window.__qa.state().race, 4) && await P.visible('#raceClock'), '3, 2, 1: the countdown, the clock is up');
    await shot('34-countdown');
    await P.check('countdown');
    check(await P.waitFor(() => { const r = window.__qa.state().race; return r && r.i !== undefined; }, 6), 'GO! the run is on');
    // ESC on the run opens the settings, ESC closes them: the run goes on
    if (!P.touch) { await P.esc(); await sleep(300); const open = await P.visible('#modal'); await P.esc(); check(open && !(await P.visible('#modal')), 'ESC during the run opens the settings, ESC closes them'); await P.check('settings during the run'); }
    const rings = await P.page.evaluate(() => window.__qa.TW.COURSES.cloverRun);
    const t0 = Date.now();
    let k = 0;
    for (; k < rings.length; k++) {
        if ((await S()).card) { k = rings.length; break; }
        if (!(await P.goto(rings[k][0], rings[k][1], 5.5, 30, true))) { if ((await S()).card) { k = rings.length; break; } P.log('ring ' + k + ' not reached'); break; }
        if (k === 3) await shot('35-run');
    }
    check(k === rings.length, 'through all ' + rings.length + ' rings in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    check(await P.waitFor(() => window.__qa.state().card && /MEDAL|FINISHED/.test(document.querySelector('#card').textContent), 8), 'the results card: ' + (await P.text('#card')).slice(0, 90));
    await sleep(700); await shot('36-results');
    await P.check('run results');
    // LEADERBOARD (a button that keeps the card up), then DONE / ESC
    const lb0 = await P.page.evaluate(() => window.__sdk.lbOpen.length);
    await P.clickText('#card', 'LEADERBOARD'); await sleep(400);
    check(await P.page.evaluate(() => window.__sdk.lbOpen.length) > lb0 || await P.visible('#modal'), 'LEADERBOARD opens the board');
    await P.closeAll('after the leaderboard');
    await P.check('after the leaderboard');
    check(!(await S()).race && !(await P.visible('#raceClock')), 'the clock is gone again');
    await P.canMove('after the run');
}

async function zoomies(P, S, shot) {
    P.log('zoomies');
    if ((await S()).riding) { await P.key('KeyV'); await sleep(900); }
    await setup(P, { zoomies: 1 });
    check(await P.waitFor(() => window.__qa.state().zoomies, 5), 'Zoomies start: the ring lights up');
    check(await P.waitFor(() => /Zoomies now/.test(document.querySelector('#zoomTxt').textContent), 4), 'the chip reads "' + (await P.text('#zoomTxt')) + '"');
    // the chip, tapped: the arrow points to the ring
    await P.click('#chipZoom'); await sleep(400);
    check(/arrow/i.test(await P.text('#toasts')) || (await S()).target != null, 'the Zoomies chip points the way');
    check(await P.route([[100, -110], [60, -135], [8, -150]], 3, true), 'walked into the Zoomies ring with the pet');
    await shot('37-zoomies');
    const z0 = await P.page.evaluate(() => window.__qa.S.zoomies | 0), c0 = (await S()).coins;
    check(await P.waitFor((z) => (window.__qa.S.zoomies | 0) > z, 14, z0), 'in the ring with the pet: the Zoomies count, coins ' + c0 + ' -> ' + (await S()).coins);
    await setup(P, { zoomies: -1 });
    check(await P.waitFor(() => !window.__qa.state().zoomies, 5), 'Zoomies over: the ring goes dark');
    await P.check('after the zoomies');
    await P.canMove('after the zoomies');
}

// ----- the HUD's other tiles and chips, each opening what it should -----
async function hudTiles(P, S) {
    P.log('the HUD tiles');
    for (const [sel, re, name] of [['#gemsBox', /TREAT JAR/, 'the gems'], ['#coinsBox', /TREAT JAR/, 'the coins'], ['#lvlBox', /QUESTS/, 'the level'], ['#petCard', /YOUR PETS/, 'the pet card'], ['#mapWrap', /HIDDEN THINGS/, 'the minimap'], ['#bSettings', /SETTINGS/, 'the settings button'], ['#chipX2', /TREAT JAR/, 'the x2 chip']]) {
        await P.closeAll(name);
        if (!(await P.visible(sel))) { P.log(name + ' is not on screen here'); continue; }
        await P.click(sel); await sleep(450);
        check(await P.visible('#modal') && re.test(await P.text('#modal')), name + ' opens its panel');
        await P.check(name);
        if (!P.touch) { await P.esc(); check(!(await P.visible('#modal')), name + ': ESC closes it'); } else await P.click('#modal .x');
    }
    await P.closeAll('tiles');
    await P.click('#chipBarn'); await sleep(450);
    check((await S()).target != null || /arrow/i.test(await P.text('#toasts')), 'the arrival chip points the way');
    await P.check('the chips');
}

// ----- the settings: every button, the sliders (a click on the bar), the boards, and GO HOME last -----
async function settings(P, S, shot) {
    P.log('settings');
    const open = async () => { await P.closeAll('settings'); await P.click('#bSettings'); await P.waitVisible('#modal', 3); await sleep(250); };
    await open();
    await shot('40-settings');
    const q0 = (await S()).q;
    await G.buttons(P, '#modal', 'settings', open, {
        always: true, skip: (i) => i.act === 'home',
        same: (i) => i.act === 'quality' && i.t.toLowerCase() === q0 || i.act === 'board',
        after: async (i) => {
            if (['music', 'sound', 'fps'].includes(i.act)) { await P.click('#modal [data-act="' + i.act + '"]'); await sleep(300); }
            if (i.act === 'quality') { await open(); await P.click('#modal [data-act="quality"][data-k="' + q0 + '"]'); await sleep(400); }
        },
    });
    // the sliders: a click on the bar moves it (and the game hears it)
    await open();
    for (const [k, what] of [['vol', 'the music slider'], ['cam', 'the camera slider']]) {
        const el = (await P.page.$$('#modal input[type=range]'))[k === 'vol' ? 0 : 2];
        const box = await el.boundingBox(), v0 = await el.evaluate((e) => e.value), a = await P.snap();
        if (P.touch) await P.page.touchscreen.tap(box.x + box.width * 0.2, box.y + box.height / 2); else await P.page.mouse.click(box.x + box.width * 0.2, box.y + box.height / 2);
        await sleep(300);
        check((await el.evaluate((e) => e.value)) !== v0 && (await P.snap()) !== a, what + ' moves (' + v0 + ' -> ' + (await el.evaluate((e) => e.value)) + ')');
    }
    await P.check('sliders');
    // TOWN BOARDS: the panel, its OPEN buttons (the portal's boards)
    await P.clickText('#modal', 'TOWN BOARDS'); await sleep(400);
    check(/TOWN BOARDS/.test(await P.text('#modal')), 'TOWN BOARDS opens the boards panel');
    const lb0 = await P.page.evaluate(() => window.__sdk.lbOpen.length);
    check(await P.clickText('#modal', 'OPEN'), 'the boards have an OPEN button'); await sleep(300);
    check(await P.page.evaluate(() => window.__sdk.lbOpen.length) > lb0 || await P.visible('#modal'), 'OPEN asks for the board');
    await P.check('boards');
    if (!P.touch) { await P.esc(); check(!(await P.visible('#modal')), 'ESC closes the boards'); } else await P.click('#modal .x');
    // GO HOME, last: the panel closes and you are at your door
    await open();
    const s0 = await S();
    await P.clickText('#modal', 'GO HOME');
    check(await P.waitFor(() => document.querySelector('#modal').hidden, 3), 'GO HOME closes the panel');
    await sleep(2200);
    const s1 = await S();
    check(Math.hypot(s1.x - s0.x, s1.z - s0.z) > 5 || Math.abs(s1.z + 21) < 8, 'and you are at your cottage door (' + s1.x + ', ' + s1.z + ')');
    await P.check('after GO HOME');
    await P.canMove('after GO HOME');
}


// ----- a second adoption trip (the drives and the wait skipped with the rewarded ad): the cheapest animal in the kennels -----
async function secondTrip(P, S, shot) {
    P.log('a second adoption trip');
    await P.closeAll('second trip');
    if ((await S()).riding) { await P.key('KeyV'); await sleep(900); }
    await goHome(P, S);
    await driveOut(P, S, shot, true, false);
    await checkIn(P, S, shot);
    await waitCalled(P, S, shot, true, false);
    // the cheapest one that is still there (and the coins for it: setup, if the purse is short)
    const pick = await P.page.evaluate(() => { const q = window.__qa, st = q.state(); let best = -1, fee = 1e9; st.barn.forEach((sp, i) => { if (!sp) return; const f = q.CF.adoptFee(sp, q.S); if (f < fee) { fee = f; best = i; } }); return { i: best, fee, coins: st.coins }; });
    P.log('the cheapest: kennel ' + (pick.i + 1) + ' for ' + pick.fee + ' coins (you have ' + pick.coins + ')');
    if (pick.coins < pick.fee) await setup(P, { coins: pick.fee - pick.coins + 50 });
    await meetFriend(P, S, shot, pick.i, false, false);
    await interview(P, S, shot, false, true, false);
    await driveHome(P, S, shot, true, false);
    check((await S()).pets.length === 2, 'two pets at home now');
    await P.canMove('after the second adoption');
}

// ----- two pets in PETS: GOODBYE asks first (ESC, NOT NOW), and a second bed is asked for from PETS -----
async function twoPets(P, S, shot) {
    P.log('two pets');
    await P.closeAll('two pets');
    await P.click('#bPets'); await P.waitVisible('#modal', 3);
    await shot('41-two-pets');
    await P.clickText('#modal', 'GOODBYE'); await sleep(350);
    check(await P.visible('#confirm') && /goodbye/i.test(await P.text('#confirm')), 'GOODBYE asks first: "' + (await P.text('#confirm')).slice(0, 70) + '"');
    await P.check('goodbye question');
    if (!P.touch) { await P.esc(); check(!(await P.visible('#confirm')) && (await P.visible('#modal')), 'ESC closes the question and leaves PETS up'); }
    await P.clickText('#modal', 'GOODBYE'); await sleep(300);
    await P.clickText('#confirm', 'NOT NOW'); await sleep(300);
    check(!(await P.visible('#confirm')) && (await S()).pets.length === 2, 'NOT NOW keeps both pets');
    await P.check('after NOT NOW');
    // (the second pet, at the side or not: the other is sent off with a yes, the question's own button)
    await P.clickLastText('#modal', 'GOODBYE'); await sleep(300);
    await P.clickText('#confirm', 'GOODBYE'); await sleep(600);
    check(await P.waitFor(() => window.__qa.state().pets.length === 1, 5), 'GOODBYE: one pet goes to a loving new family');
    await P.closeAll('after goodbye');
    await P.check('after GOODBYE');
    await P.canMove('after GOODBYE');
}

async function run(b, mode) {
    const phone = mode === 'phone';
    const page = await open(b, `http://localhost:${WEB}/`, phone ? { w: 390, h: 844, touch: true, dpr: 2, q: 'low', uid: 'm7p' + Date.now(), sdkStub: SDK_STUB } : { w: 1280, h: 720, q: 'medium', uid: 'm7d' + Date.now(), sdkStub: SDK_STUB });
    const P = new Player(page, phone, phone ? 'phone' : 'desktop');
    const shot = (name) => page.screenshot({ path: path.join(OUT, 'm7-' + mode + '-' + name + '.png') });
    const S = () => P.state();
    // a chapter that throws (a button that is not there, a wait that never ends) is a problem, the run goes on to the next one
    const ch = async (name, fn) => {
        if ((process.env.M7_SKIP || '').split(',').includes(name)) { P.log('skipping ' + name + ' (M7_SKIP, a development aid)'); return; }
        const t0 = Date.now();
        try { await fn(); } catch (e) { P.problems.push(name + ': ' + (e && e.message)); check(false, name + ': stopped: ' + (e && e.message)); await P.release().catch(() => {}); await P.closeAll(name).catch(() => {}); }
        P.log(name + ' took ' + Math.round((Date.now() - t0) / 1000) + ' s');
    };
    console.log('\n=== ' + mode + ' run (' + (phone ? '390x844 touch' : '1280x720 keyboard and mouse') + ') ===');
    check(await page.evaluate(() => typeof window.__qa === 'object'), 'the page is up (read-only game state available to the test)');
    await sleep(1500);
    await P.check('boot');
    check(await P.visible('#hud') && !(await P.visible('#start')), 'the HUD is up, no start menu');
    // (the camera's height, watched every frame of the whole run: never below the player's head looking up)
    await page.evaluate(() => { const q = window.__qa; window.__cam = { n: 0, min: 99, bad: 0 }; const f = () => { const s = q.state(); if (!s.trip && !s.exiting) { const rel = q.camera.position.y - (s.y + 4.8); window.__cam.n++; if (rel < window.__cam.min) window.__cam.min = rel; if (rel < -2.5) window.__cam.bad++; } requestAnimationFrame(f); }; f(); });

    // ---- the first thing a player sees: the daily reward may pop up by itself; close it as a person does ----
    await sleep(2500);
    if (await P.visible('#modal')) { check(/DAILY/.test(await P.text('#modal')), 'the daily reward popped up by itself'); await P.closeAll('daily popup'); await P.check('after the daily popup'); }
    await P.canMove('at the start');
    await shot('00-start');

    // ---- every panel, from its button on the HUD, every button in it ----
    P.log('panels');
    await G.panel(P, '#bAlbum', '#modal', 'album');
    await G.panel(P, '#bShop', '#modal', 'shop');
    await G.panel(P, '#bJobs', '#modal', 'jobs');
    await G.panel(P, '#bQuests', '#modal', 'quests');
    await G.panel(P, '#bFinds', '#modal', 'finds');
    await G.panel(P, '#bGift', '#modal', 'gifts');
    await G.panel(P, '#bPets', '#modal', 'pets (no pet yet)');
    check(!(await S()).shift, 'no job shift left running by the panels');
    if (process.env.M7_STOP === 'panels') return P;

    // ---- the journey (M7_FF=1, a development aid and not part of the test: a pet at home already, to get to the later chapters sooner) ----
    const NAME = phone ? 'Mochi' : 'Biscuit';
    if (process.env.M7_FF) {
        await setup(P, { give: process.env.M7_PET || 'kitten', name: NAME, ti: 9, coins: 600 });
        await P.page.evaluate(() => window.__qa.at('town'));
        await sleep(3000);
        await P.closeAll('ff');
    } else {
    P.log('into the van');
    await ch('driveOut', () => driveOut(P, S, shot, phone));
    P.log('check-in');
    await ch('checkIn', () => checkIn(P, S, shot));
    P.log('waiting');
    await ch('waitCalled', () => waitCalled(P, S, shot, phone));
    P.log('kennels');
    await ch('meetFriend', () => meetFriend(P, S, shot, 0, true));
    if (process.env.M7_STOP === 'friend') return P;
    P.log('interview');
    await ch('interview', () => interview(P, S, shot, true, false));
    P.log('drive home');
    await ch('driveHome', () => driveHome(P, S, shot, true));
    P.log('bed and name');
    await ch('bedAndName', () => bedAndName(P, S, shot, NAME, true));
    P.log('care');
    await ch('care', () => care(P, S, shot, NAME));
    }
    if (process.env.M7_STOP === 'care') return P;
    await ch('wagon', () => wagon(P, S, shot));
    await ch('panelsWithPet', () => panelsWithPet(P, S, shot));
    await ch('dailyAndGifts', () => dailyAndGifts(P, S, shot));
    await ch('jobShift', () => jobShift(P, S, shot));
    await ch('growing', () => growing(P, S, shot));
    await ch('rideAndRun', () => rideAndRun(P, S, shot));
    if (process.env.M7_STOP === 'run') return P;
    await ch('zoomies', () => zoomies(P, S, shot));
    await ch('secondTrip', () => secondTrip(P, S, shot));
    await ch('twoPets', () => twoPets(P, S, shot));
    await ch('hudTiles', () => hudTiles(P, S));
    await ch('settings', () => settings(P, S, shot));
    // ---- the whole run: the camera never went below the player's head, no stuck state, no console error ----
    const cam = await page.evaluate(() => window.__cam);
    check(cam.n > 500 && cam.bad === 0, 'the camera never dropped below the head looking up (' + cam.n + ' frames watched, lowest ' + cam.min.toFixed(1) + ' under the head line, ' + cam.bad + ' bad)');
    check(!(await page.evaluate(() => window.__qa.errors())).length, 'the game logged no errors of its own');
    return P;
}

// =====================================================================================
console.log('starting the game server on', PORT, '(QA=1: the rewarded-ad stand-in\'s token is accepted)');
await startServer(PORT, { QA: '1' });
const b = await launch();
const only = process.env.M7;
const problems = [];
try {
    for (const mode of ['desktop', 'phone']) {
        if (only && only !== mode) continue;
        const P = await run(b, mode);
        problems.push(...P.problems.map((p) => mode + ' ' + p));
        await P.page.close().catch(() => {});
    }
    check(problems.length === 0, 'no stuck state, console error or dead button in either run (' + problems.length + ' problems)');
    for (const p of problems) console.log('   problem:', p);
    console.log('shots in', OUT);
} catch (e) { console.error(e); fails++; } finally { await b.close(); stopAll(); }
console.log(fails ? fails + ' FAILED' : 'all good');
process.exit(fails ? 1 : 0);
