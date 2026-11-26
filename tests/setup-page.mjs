// Writes bloxity-setup.html: every field of Bloxity's Create New Game form, top to bottom, with copy buttons.
// Run: node tests/setup-page.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEADERBOARDS } from '../shared/config.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLUG = 'paw-haven', NAME = 'Paw Haven 🐾 Raise & Ride', TITLE = 'Paw Haven', PROD = `https://${SLUG}.play.bloxity.io/`;
const SEO = `${TITLE} - Adopt, Raise and Ride Pets in a Sunny Seaside Town: Rescue Center Visit, 22 Animals, Unicorns, Sky Dragons, Clover Run Races, Pet Jobs and Treat Baskets | Free 3D Pet Game`;
const SHORT = "Ride up to the Sunny Hills Rescue Center in your own van, meet the new arrivals in the kennels and bring a friend home! Feed, bathe, cuddle and play with your pet and watch it grow from a Baby to a Grown pet you can ride. Race the Clover Run, catch treat baskets that float down on balloons, find golden pawprints, work pet jobs, dress your pets up and fill your Pet Album with 22 animals, from Beagle Pups to Unicorns and flying Sky Dragons. One sunny seaside town, up to 24 players.";
const LONG = [
    '🐾 RAISE & RIDE in Paw Haven, a sunny seaside town made for animal lovers! 🐴',
    '🔥 FEATURES 🔥',
    "🚐 Your own Rescue Van drives you out to the Sunny Hills Rescue Center: check in with Juniper, wait to be called, meet the new arrivals in the kennels, answer Basil's adoption interview, get your certificate and drive your new friend home",
    '🐶 22 animals in five rarities: Beagle Pups, Tabby Cats, Clover Bunnies, Piglets, Red Foxes, Pandas, Penguins, Lion Cubs, Silver Wolves and, if you are lucky, a Unicorn or a flying Sky Dragon. New arrivals every 10 minutes',
    '🍖 Every pet has four needs: food, fun, clean and rest. Fill the bowls, give baths, play fetch, go for walkies, cuddle, tuck it into its own bed and visit the vet when it is poorly',
    '🌱 Watch your pet grow: Baby, Junior, Teen and Grown, then keep growing your bond',
    '🐴 Ride your Grown pets! Rarer animals are faster and some of them fly. Saddles, trails, and a pedal wagon that carries your younger pets',
    '🏁 Race the Clover Run around the edge of town for gold, silver and bronze',
    '🎈 Treat baskets float down on balloons: be the first to grab them. Join the Zoomies in Clover Park and hunt for golden pawprints, squeaky toys and runaway chicks',
    '💼 9 pet jobs at the Job Board: pet walker, stable hand, treat delivery, spa assistant, farm hand, vet nurse, trail guide, pet trainer and Haven keeper. Get promoted for more pay!',
    '🎀 Dress your pets in bows, bandanas, flower crowns, capes and crowns, and make room at home for more of them',
    '📖 Fill your Pet Album with every animal you have ever raised',
    '🌅 Day and night: the whole town glows at sunset',
    '👥 Play together with up to 24 players: emotes and chat',
    '🏆 Leaderboards: Pets Raised, Coins Earned, Album Animals and Fastest Clover Run',
    '📅 Daily reward, quests, daily quests, free gifts and codes',
    '🎮 CONTROLS: WASD to move, Shift to run, Space to jump, E to use, F to throw the ball, V to ride, drag to look around. On a phone: the stick and the buttons on screen. A controller works too',
].join('\n');
const TAGS = ['Simulator', 'Pets', 'Animals', 'Adoption', 'Horse Riding', 'Raising', 'Cozy', 'Casual', 'Roleplay', 'Adventure', 'Open World', 'Exploration', 'Racing', 'Collecting', 'Multiplayer', 'Social', '3D', 'Family-friendly', 'Kid-friendly', 'In-game Currency', 'Leaderboards', 'Long Session'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const field = (label, value, o) => {
    o = o || {};
    const cls = o.mono ? 'val mono' : 'val';
    if (o.plain) return `<div class="field"><div class="label">${esc(label)}</div><div class="val">${value}</div><span></span></div>`;
    return `<div class="field"><div class="label">${esc(label)}</div><div class="${cls}">${esc(value)}</div><button class="copy" data-v="${esc(value)}">Copy</button></div>`;
};
const opt = (name, on, why) => `<tr><td>${esc(name)}</td><td class="${on ? 'on' : 'off'}">${on ? '&#9745; ON' : '&#9744; OFF'}</td><td class="why">${esc(why || '')}</td></tr>`;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Paw Haven Setup</title>
<style>
:root { --bg: #f4f6fb; --card: #ffffff; --ink: #1b1d2a; --muted: #5d6478; --line: #e1e5ef; --accent: #2a7cff; --ok: #1e9e4a; --chip: #eef3ff; --off: #9aa0b0; --warn: #b86a00; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #12141c; --card: #1b1e29; --ink: #eef0f7; --muted: #a2a9bd; --line: #2c3142; --accent: #5aa0ff; --ok: #4cd37c; --chip: #23293a; --off: #6c7386; --warn: #ffb44a; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 1060px; margin: 0 auto; padding: 28px 16px 60px; }
h1 { font-size: 28px; margin: 0 0 4px; }
h2 { font-size: 19px; margin: 34px 0 10px; }
h2 small { font-size: 13px; color: var(--muted); font-weight: 500; }
p.sub { color: var(--muted); margin: 0 0 8px; }
p.warn { color: var(--warn); font-weight: 600; margin: 8px 0; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 6px 16px; }
.field { display: grid; grid-template-columns: 210px 1fr auto; gap: 12px; align-items: start; padding: 10px 0; border-bottom: 1px solid var(--line); }
.field:last-child { border-bottom: none; }
.label { color: var(--muted); font-weight: 600; padding-top: 2px; }
.val { white-space: pre-wrap; word-break: break-word; }
.mono, code { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 13.5px; }
button.copy { border: 1px solid var(--line); background: var(--chip); color: var(--ink); border-radius: 8px; padding: 4px 10px; font: 600 13px system-ui, sans-serif; cursor: pointer; }
button.copy:hover { border-color: var(--accent); }
button.copy.done { color: var(--ok); border-color: var(--ok); }
.tablewrap { overflow-x: auto; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
table { border-collapse: collapse; width: 100%; min-width: 640px; }
th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-size: 13px; font-weight: 600; background: var(--chip); }
tr:last-child td { border-bottom: none; }
td.on { color: var(--ok); font-weight: 700; white-space: nowrap; }
td.off { color: var(--off); white-space: nowrap; }
td.why { color: var(--muted); }
.tags { display: flex; flex-wrap: wrap; gap: 6px; padding: 12px 0; }
.tag { border: 1px solid var(--line); background: var(--chip); border-radius: 7px; padding: 2px 9px; font-size: 13px; font-weight: 600; }
ol.steps { padding-left: 20px; margin: 0; } ol.steps li { margin: 6px 0; }
@media (max-width: 640px) { .field { grid-template-columns: 1fr auto; } .label { grid-column: 1 / -1; } }
.covers { display: grid; grid-template-columns: 2fr 1fr; gap: 14px; align-items: start; }
.covers figure { margin: 0; }
.covers img { width: 100%; border-radius: 10px; border: 2px solid rgba(255,255,255,0.18); display: block; }
.covers figcaption { margin-top: 6px; font-size: 13px; opacity: 0.85; display: flex; justify-content: space-between; gap: 8px; }
.covers a { color: inherit; font-weight: 700; }
@media (max-width: 700px) { .covers { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<main>
    <h1>${esc(NAME)}: Create New Game</h1>
    <p class="sub">Every field of the dev.bloxity.io Manage Games &rarr; <b>Create New Game</b> form, top to bottom. Click Copy to copy a value. This game has <b>no in-app purchases</b> (no Bux are spent anywhere): adopting, saddles, trails, dress-ups, more room at home and x2 Coins all cost Coins or Gems earned in the game (x2 Coins, a Growth Treat and skipping a drive or the wait at the Rescue Center can also be had for a rewarded ad).</p>
    <p class="warn">Use the <b>prod</b> URL (${PROD}) everywhere, never a .dev.play.bloxity.io one. It works once the game is hosted (see Hosting steps).</p>
    <p class="warn">If the form opens with another game's values already in it (slug, name, webhook URL, release date), replace or clear every one of them.</p>

    <h2>Basic Info</h2>
    <div class="card">
    ${field('Slug *', SLUG, { mono: true })}
    ${field('Name *', NAME)}
    ${field('SEO Name (optional)', SEO)}
    ${field('Developer', 'Your choice (Show developer and the community)', { plain: true })}
    ${field('Game Source *', 'Choose <b>External URL</b> (not Upload ZIP): the game is hosted by Legion.', { plain: true })}
    ${field('Game URL', PROD, { mono: true })}
    ${field('Raw URL (optional)', PROD, { mono: true })}
    ${field('CG URL (optional)', '<span style="color:var(--off)">Leave empty</span>', { plain: true })}
    ${field('Additional Game Domains', `${SLUG}.play.bloxity.io\n${SLUG}.host.bloxity.io`, { mono: true })}
    ${field('Short Description', SHORT)}
    ${field('Description', LONG)}
    </div>

    <h2>Checkboxes</h2>
    <div class="tablewrap"><table><thead><tr><th>Option</th><th>Set to</th><th>Why</th></tr></thead><tbody>
        ${opt('SDK Support', true, 'The game loads the Bloxity SDK (login, avatars, chat, emotes, settings, ads, leaderboards).')}
        ${opt('LoadingEnd Support', true, 'The game calls loadingEnd() as soon as it has joined the town (no start menu: you land in your front garden).')}
        ${opt('Active', true, 'So players can find it.')}
        ${opt('Disable from Discovery', false, 'Only if you want to share the link before it is listed.')}
        ${opt('Disable on New Games category', false)}
        ${opt('Add to Pre Release category', false)}
        ${opt('Under Maintenance', false)}
        ${opt('Show Boxity Chat', true, 'Chat bubbles appear over players in the world.')}
        ${opt('In-game Voice', true, 'The game reports its room, so players on the same server can talk.')}
        ${opt('Show Missions Button', false, 'The game has its own quests and daily quests.')}
        ${opt('Mobile Force Landscape', false, 'The game is built to play held upright (the vertical feed) as well as sideways.')}
        ${opt('Disable for CG', false)}
        ${opt('Disable for MSN', false)}
        ${opt('Enable New ESC Menu', true, 'ESC opens the portal menu; the game reports its room id.')}
    </tbody></table></div>
    <div class="card" style="margin-top:12px">
    ${field('Engine', 'three.js (only an admin can set this)', { plain: true })}
    ${field('Page Layout', 'Classic', { plain: true })}
    </div>

    <h2>Cover Images</h2>
    <div class="card">
        <div class="covers">
            <figure><img src="covers/cover-1920x1080.png" alt="${esc(NAME)} landscape cover"><figcaption><span>Landscape 16:9 * · 1920 x 1080</span><a href="covers/cover-1920x1080.png" download>Download</a></figcaption></figure>
            <figure><img src="covers/cover-800x800.png" alt="${esc(NAME)} square cover"><figcaption><span>Square 1:1 * · 800 x 800</span><a href="covers/cover-800x800.png" download>Download</a></figcaption></figure>
        </div>
        <p class="sub" style="margin-top:8px">Both are rendered from the game itself (the Sunny Hills Rescue Center at golden hour: the Rescue Van at its bay, six players with a Panda, a Fox, a Bunny, a Pup, a ridden Unicorn and a Sky Dragon overhead, the name over it). Files: <code>covers/cover-1920x1080.png</code>, <code>covers/cover-800x800.png</code>. To make them again: <code>node tests/covers.mjs</code>.</p>
    </div>

    <h2>Tags <small>(${TAGS.length})</small></h2>
    <div class="card"><div class="tags">${TAGS.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div></div>
    <p class="sub" style="margin-top:8px">Pick each from the form's tag bank; if one isn't there, use the closest it has.</p>

    <h2>In-App Purchases <small>(none)</small></h2>
    <div class="card">
    ${field('IAPs', 'Leave empty. Everything is bought with Coins or Gems earned inside the game.', { plain: true })}
    ${field('Default Webhook URL', '<span style="color:var(--off)">Clear it (no purchases, no webhook)</span>', { plain: true })}
    </div>

    <h2>Release</h2>
    <div class="card">
    ${field('Release date &amp; time', 'Click <b>Clear</b> so it publishes as soon as it is Active.', { plain: true }).replace('&amp;amp;', '&amp;')}
    </div>
    <p class="sub" style="margin-top:10px">Then click <b>Create Game</b>.</p>

    <h2>Good to know <small>(not form fields: what the game declares itself)</small></h2>
    <div class="card">
    ${field('Room size', '24 players (maxClients on the server; ROOM_SIZE in the deploy workflow)', { plain: true })}
    ${field('Leaderboards', LEADERBOARDS.map((b) => `${esc(b.id)}: ${esc(b.label)} (${b.order === 'desc' ? 'highest' : 'lowest'} ${b.mode === 'sum' ? 'total' : 'best'}, ${b.format}, ${b.reset === 'none' ? 'never resets' : 'resets ' + b.reset})`).join('\n'), { plain: true })}
    ${field('Rewarded ads', 'x2-coins, grow-treat, skip-drive and skip-wait. Gameplay banners: off.', { plain: true })}
    ${field('Death screen', 'None: nothing can hurt or lose a pet. Reset Character sends you back to your front garden.', { plain: true })}
    </div>

    <h2>Hosting steps</h2>
    <div class="card" style="padding:14px 16px"><ol class="steps">
        <li>GitHub: create the empty repo <code>LEGiON-Platforms/${SLUG}</code> (no README) and add the repo secret <code>LEGION_DEPLOY_TOKEN</code>.</li>
        <li>hosting.bloxity.io: the app <code>${SLUG}</code> must exist (its id is <code>GAME_ID</code> in <code>.github/workflows/deploy.yml</code>).</li>
        <li>Push the code to <code>main</code> (as <code>asivixlp44-cmyk</code>): the workflow builds the server image and the client and deploys both.</li>
        <li>Check <code>https://${SLUG}.host.bloxity.io/health</code> (it should say <code>"db": true</code>: Legion provides <code>MONGODB_URI</code>) and play at <code>https://${SLUG}.play.bloxity.io</code>.</li>
        <li>Create the game in Manage Games with the values above (slug exactly <code>${SLUG}</code>).</li>
    </ol></div>
</main>
<script>
document.addEventListener('click', async (e) => {
    const b = e.target.closest('button.copy');
    if (!b || !b.dataset.v) return;
    try { await navigator.clipboard.writeText(b.dataset.v); }
    catch (err) { const t = document.createElement('textarea'); t.value = b.dataset.v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    const old = b.textContent; b.textContent = '✓'; b.classList.add('done');
    setTimeout(() => { b.textContent = old; b.classList.remove('done'); }, 1200);
});
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'bloxity-setup.html'), html);
console.log('wrote bloxity-setup.html');
