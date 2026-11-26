// A look at the town on its own (client/dev-world.html: no server, no HUD): screenshots of every block by day, the main ones by night,
// the insides of the cottage and of the Rescue Center (every room), the Rescue Center's lot and the country road to it (three points of it, the
// bridge, both gates), the Riding Club; the draw calls and triangles of each view; the checks (every spot can be stood at, both courses
// are free of obstacles, the van's two drives are clear); any error on the console.
//   node tests/look-world.mjs [names of views, comma separated]      OUT_DIR: where the screenshots go      Q=low: as a phone draws it
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

// a port of its own for the dev client (other suites may be running beside this one)
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
process.env.VITE_PORT ||= String(await freePort());
process.env.OUT_DIR ||= path.join(os.tmpdir(), 'paw-haven-world');
const { startVite, stopAll, launch, open, shot, sleep, OUT } = await import('./lib.mjs');

// name: [camera x, y, z, looking at x, y, z, night too]
const VIEWS = {
    overview: [0, 330, 345, 0, 0, 30, 1],
    spawn: [-150, 13, -16, -150, 5, -90, 1],
    cottage: [-150, 24, -78, -150, 6, -14, 1],
    garden: [-176, 12, -62, -146, 3, -20],
    backgarden: [-150, 30, 72, -150, 3, 36],
    inhome: [-150, 8, -4, -150, 5, 16, 1],
    inhome_kitchen: [-146, 14, 6, -168, 1, 24],
    inhome_wash: [-156, 12, 8, -172, 2, -4],
    inhome_petroom: [-165, 14, 22, -134, 1, 10],
    // the game camera indoors (a third-person camera in the room: about 10 studs behind the player, a natural pitch), the player standing in it
    cam_home_kitchen: [-166, 7.5, 13, -166, 5, 23, 1],
    cam_home_wash: [-172, 7.5, 6, -172, 5, -3.5],
    cam_home_petroom: [-124, 7.5, 12, -134, 5, 12],
    cam_home_living: [-160, 7.5, 9.5, -172, 5, 9.5],
    club: [-100, 46, -88, -150, 4, -150, 1],
    club_stables: [-150, 15, -165, -150, 6, -190, 1],
    club_stables_in: [-168, 8, -172, -158, 4, -194],
    club_boxes: [-135, 9, -184, -152, 5, -198],
    club_tack: [-176, 8, -172, -187, 4, -184],
    club_paddock: [-98, 24, -92, -150, 0, -134],
    club_jumps: [-120, 14, -158, -150, 2, -136],
    club_gate: [-92, 10, -126, -108, 3, -134],
    club_back: [-190, 30, -230, -150, 6, -190],
    bulb: [-170, 24, -50, -198, 0, -75],
    park: [0, 62, -72, 0, 0, -150, 1],
    park_pond: [-44, 11, -158, -16, 0, -178],
    park_gazebo: [22, 14, -172, 48, 5, -198],
    park_zoomies: [0, 24, -116, 0, 0, -150],
    park_picnic: [0, 14, -84, 20, 0, -106],
    plaza: [0, 58, 82, 0, 2, 0, 1],
    plaza_fountain: [-22, 10, -28, 0, 5, 0],
    plaza_boards: [26, 10, -26, 56, 7, -30],
    plaza_stage: [0, 14, 10, 0, 6, 46],
    market: [150, 30, 28, 150, 6, -30, 1],
    market_lane: [92, 8, -14, 150, 6, -24],
    school: [150, 32, -20, 150, 0, 30],
    hill: [104, 32, -96, 160, 12, -160, 1],
    hilltop: [160, 27.5, -171, 60, 0, 80],
    gate: [102, 9, -88, 127, 7, -99],
    farm: [-104, 46, 86, -150, 3, 160, 1],
    farm_yard: [-128, 9, 134, -164, 6, 156],
    farm_orchard: [-168, 16, 88, -180, 5, 114],
    farm_veg: [-128, 14, 166, -110, 1, 146],
    beach: [0, 34, 98, 0, 0, 200, 1],
    beach_pier: [24, 9, 172, 0, 2, 216],
    beach_lighthouse: [8, 12, 168, 40, 18, 202, 1],
    beach_fromsea: [-30, 12, 222, 5, 5, 140],
    beach_hut: [-22, 9, 92, -38, 5, 112],
    camp: [112, 36, 102, 150, 2, 156, 1],
    camp_fire: [137, 7, 136, 150, 2, 152, 1],
    trail_se: [222, 12, 132, 170, 0, 208],
    trail_nw: [-196, 14, -176, -214, 0, -214],
    trail_west: [-217, 8, 96, -213, 2, -40],
    edge_sw: [-190, 14, 190, -230, 0, 232],
    // the Rescue Center: outside (day and night), the door, and every room (seen from inside: the roof stays on)
    center: [-34, 30, -428, 0, 9, -462, 1],
    center_door: [-8, 9, -448, 0, 8, -468, 1],
    center_side: [-110, 26, -490, -56, 6, -510],
    center_back: [0, 36, -600, 0, 6, -548],
    center_vans: [-60, 16, -436, -24, 3, -458],
    in_reception: [0, 8, -471, 0, 5, -490, 1],
    in_reception_desk: [-10, 10, -475, 2, 4, -497],
    in_reception_door: [0, 9, -500, 0, 6, -472],
    in_waiting: [-26, 8, -476, -40, 4, -489, 1],
    in_waiting_toys: [-30, 12, -490, -46, 2, -474],
    in_waiting_water: [-36, 10, -488, -27, 3, -473],
    in_office: [26, 8, -476, 38, 4, -489, 1],
    in_office_desk: [32, 12, -486, 38, 4, -501],
    in_office_shelf: [36, 10, -482, 53, 4, -497],
    in_hall: [0, 8, -512, 0, 4, -530, 1],
    in_hall_kennels: [-24, 10, -520, -36, 3, -540],
    in_hall_pen: [-31, 8, -526, -31, 3, -541],
    in_hall_board: [0, 8, -524, 0, 4, -546],
    in_hall_door: [0, 8, -530, 0, 5, -508],
    in_hall_open: [0, 8, -530, 0, 5, -508, 0, { kennel: 1 }],
    // the game camera indoors, the player standing in the Rescue Center
    cam_reception: [0, 7.5, -470, 0, 5, -480],
    cam_reception_desk: [0, 7.5, -481, 0, 5, -491, 1],
    cam_waiting: [-30, 7.5, -488, -40, 5, -488],
    cam_office: [30, 7.5, -488, 40, 5, -488],
    cam_hall: [-15, 7.5, -516, -15, 5, -526],
    cam_hall_east: [10, 7.5, -521, 24, 5, -521],
    cam_hall_door: [0, 7.5, -496, 0, 5, -506],
    // the lot
    lot: [0, 200, -380, 0, 0, -464, 1],
    lot_carpark: [44, 30, -420, 0, 0, -456, 1],
    lot_island: [18, 12, -436, 0, 3, -448],
    lot_dropoff: [-8, 14, -438, -24, 3, -458],
    lot_gate: [-10, 12, -406, 0, 5, -430, 1],
    lot_gate_up: [-10, 12, -406, 0, 5, -430, 0, { gate: ['lot', 1] }],
    lot_sign: [-6, 9, -412, -22, 5, -425],
    lot_meadow: [0, 40, -545, 0, 0, -585],
    lot_meadow_low: [-30, 12, -566, -10, 2, -590],
    lot_side: [-100, 22, -520, 0, 4, -500],
    // the town's north gate, from inside the town and from the country road, shut and open
    gate_town: [75, 18, -196, 75, 8, -226, 1],
    gate_town_out: [75, 14, -262, 75, 8, -227, 1],
    gate_town_up: [92, 14, -206, 75, 6, -225, 0, { gate: ['town', 1] }],
    gate_town_house: [102, 11, -212, 86, 4, -224],
    // the country road: three points along it, the bridge, the farm, the mill
    road_a: [76, 16, -240, 72, 4, -284, 1],
    road_b: [62, 22, -300, 24, 3, -344, 1],
    road_c: [8, 12, -362, 2, 3, -400, 1],
    road_d: [0, 14, -406, 0, 5, -444],
    road_bridge: [-14, 8, -376, 3, 1, -390],
    road_bridge_side: [34, 10, -372, 2, 0, -390],
    road_brook: [-26, 9, -382, 30, -1, -395],
    country_farm: [60, 24, -252, 120, 6, -285],
    country_mill: [66, 22, -300, 35, 8, -318],
    country_wide: [150, 100, -200, 40, 0, -370, 1],
    country_fields: [120, 36, -330, 40, 0, -350],
};
const want = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : Object.keys(VIEWS);
await startVite();
const b = await launch();
try {
    const page = await open(b, 'http://localhost:5761/dev-world.html' + (process.env.Q === 'low' ? '?q=low' : ''), { w: 1280, h: 720, q: process.env.Q || 'medium' });
    await page.waitForFunction(() => window.__dw && window.__dw.ready, { timeout: 180000, polling: 200 });
    const st = await page.evaluate(() => ({ failed: !!window.__dw.failed, built: window.__dw.built, solids: window.__dw.solids && window.__dw.solids(), board: window.__dw.board }));
    console.log('the town was built in', Math.round(st.built), 'ms;', st.solids, 'solid boxes; the arrivals board', JSON.stringify(st.board));
    // PARTS=1: every mesh of the scene and its triangles
    if (process.env.PARTS) for (const p of await page.evaluate(() => window.__dw.parts())) console.log('  ' + String(p.tris).padStart(7) + '  ' + p.kind);
    if (!st.failed) {
        let worst = { calls: 0, tris: 0 };
        const look = async (k, ph, tag) => {
            const v = VIEWS[k];
            // (v[7]: { kennel: 1 } the kennel door open, { gate: ['town' | 'lot', 1] } that barrier's arm up)
            await page.evaluate((v, ph) => { const o = v[7] || {}, g = o.gate || []; window.__dw.phase(ph); window.__dw.roofs(null); window.__dw.kennel(!!o.kennel); window.__dw.gate('town', g[0] === 'town' ? 1 : 0); window.__dw.gate('lot', g[0] === 'lot' ? 1 : 0); window.__dw.view(v[0], v[1], v[2], v[3], v[4], v[5]); }, v, ph);
            await sleep(900);
            const s = await page.evaluate(() => window.__dw.stats());
            worst = { calls: Math.max(worst.calls, s.calls), tris: Math.max(worst.tris, s.tris) };
            console.log((k + tag).padEnd(24), 'draws', String(s.calls).padStart(3), ' triangles', String(s.tris).padStart(7), ' fps', s.fps);
            await shot(page, 'world-' + k + tag);
        };
        for (const k of want) if (VIEWS[k]) await look(k, 0.5, '');
        if (!process.env.NO_NIGHT) for (const k of want) if (VIEWS[k] && VIEWS[k][6]) await look(k, 0, '-night');
        if (want.includes('overview')) await look('overview', 0.745, '-dusk');
        console.log('the most in one view: draws', worst.calls, ' triangles', worst.tris);
        const bad = await page.evaluate(() => window.__dw.checks());
        console.log(bad.length ? 'CHECKS FAILED:\n  ' + bad.join('\n  ') : 'checks: every spot, pad, landing place and hidden thing is clear; the park walk, the Clover Run and its track, the ways round the Rescue Center and the Riding Club, and both of the van drives are free');
    }
    const errs = page.errors.concat(await page.evaluate(() => window.__dw.errors));
    console.log(errs.length ? 'ERRORS:\n  ' + errs.join('\n  ') : 'no errors');
    console.log('screenshots in', OUT);
} finally { await b.close(); stopAll(); }
process.exit(0);
