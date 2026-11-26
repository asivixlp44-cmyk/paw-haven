// A look at the pets and the props on their own (client/dev-pets.html): screenshots of every animal at every stage, what they wear,
// ridden, each thing they do, every prop; the draw calls and triangles 24 pets cost; any console errors.
//   node tests/look-pets.mjs [shot,shot,... | name=query]      (OUT_DIR: where the pictures go; W, H: the window)
// the out-of-town trip's own: van-front van-rear van-left van-right van-top van-cab van-doors van-ramp van-crate van-night van-nightrear van-far van-solo (the van alone: its own draws and triangles),
//   drive-start drive-brake drive-bend drive-hard drive-night (and the four ...F ones, from in front: the steering), staff-desk staff-office staff-hall staff-waiting staff-walk, traffic-loop traffic-cars traffic-night
//   (the group names vans, drives, staff, traffic run each family; 'trip' runs them all)
import os from 'node:os';
import path from 'node:path';

process.env.VITE_PORT = process.env.VITE_PORT || '5797';      // not the game's tests' 5761: both can run at once
process.env.OUT_DIR = process.env.OUT_DIR || path.join(os.tmpdir(), 'paw-pets-shots');
const { startVite, stopAll, launch, open, shot, sleep, OUT, VITE_PORT } = await import('./lib.mjs');

const SHOTS = {
    faces: 's=faces', faces0: 's=faces&p=0', faces1: 's=faces&p=1', faces2: 's=faces&p=2', faces3: 's=faces&p=3',
    side: 's=side', side0: 's=side&p=0', side1: 's=side&p=1', side2: 's=side&p=2', side3: 's=side&p=3',
    back: 's=back', back0: 's=back&p=0', back1: 's=back&p=1', back2: 's=back&p=2', back3: 's=back&p=3',
    stages0: 's=stages&p=0', stages1: 's=stages&p=1', stages2: 's=stages&p=2', stages3: 's=stages&p=3',
    acc: 's=acc', bow: 's=acc&a=bow', bandana: 's=acc&a=bandana', flowers: 's=acc&a=flowers', sunhat: 's=acc&a=sunhat', bell: 's=acc&a=bell', scarf: 's=acc&a=scarf', cape: 's=acc&a=cape', crown: 's=acc&a=crown', partyhat: 's=acc&a=partyhat',
    ride: 's=ride&sp=pony,owl,dragon', ridestill: 's=ride&sp=pony,owl,dragon&still', ride0: 's=ride&p=0', ride1: 's=ride&p=1', ride2: 's=ride&p=2', ride3: 's=ride&p=3', saddles: 's=ride&sp=pony,pup,tiger,fawn,owl,unicorn&still&yaw=1.25&norider&d=30',
    modes: 's=modes', modes2: 's=modes&sp=kitten,penguin,elephant,turtle', modes3: 's=modes&sp=fox,alpaca,lion,fawn&st=0',
    perf: 's=perf', far: 's=far', icons: 's=icons', behave: 's=behave', grow: 's=grow',
    'van-front': 's=van&view=front&pets', 'van-rear': 's=van&view=rear&pets', 'van-left': 's=van&view=left&pets', 'van-right': 's=van&view=right&pets', 'van-top': 's=van&view=top&pets', 'van-cab': 's=van&view=cab&pets',
    'van-doors': 's=van&view=doors&doors=1&pets', 'van-ramp': 's=van&view=ramp&doors=1&pets', 'van-crate': 's=van&view=crate&doors=1&pets', 'van-night': 's=van&view=front&night&engine&pets', 'van-nightrear': 's=van&view=rear&night&engine&doors=0.5', 'van-far': 's=van&view=far&night', 'van-solo': 's=van&view=left', 'va-front': 's=van&view=front&pets&avatar&dx=0.4', 'va-front2': 's=van&view=front&pets&avatar&dx=0.3',
    'drive-start': 's=drive&at=1.6&hold', 'drive-brake': 's=drive&at=12&hold&side=0.9', 'drive-bend': 's=drive&at=14.2&hold&side=-0.9', 'drive-hard': 's=drive&at=34&hold&side=0.8', 'drive-night': 's=drive&at=13.4&hold&night&side=0.8', 'drive-bendF': 's=drive&at=14.2&hold&side=2.55&d=34', 'drive-hardF': 's=drive&at=34&hold&side=-2.5&d=34', 'drive-startF': 's=drive&at=1.4&hold&side=2.6&d=34', 'drive-brakeF': 's=drive&at=12.4&hold&side=-2.6&d=34', 'drive-run': 's=drive&at=0',
    'staff-desk': 's=staff&k=desk', 'staff-office': 's=staff&k=office', 'staff-hall': 's=staff&k=hall&ff=7', 'staff-waiting': 's=staff&k=waiting', 'staff-walk': 's=staff&k=walk&ff=1.4',
    'traffic-loop': 's=traffic&k=loop&ff=20', 'traffic-cars': 's=traffic&k=cars', 'traffic-night': 's=traffic&k=night&ff=20',
    props: 's=props', home: 's=props&k=home', hunts: 's=props&k=hunts', pond: 's=props&k=pond', barn: 's=props&k=barn', drops: 's=props&k=drops', guide: 's=props&k=guide', walk: 's=props&k=walk',
};
const GROUPS = {
    vans: 'van-front,van-rear,van-left,van-right,van-top,van-cab,van-doors,van-ramp,van-crate,van-night,van-nightrear,van-far,van-solo',
    drives: 'drive-start,drive-brake,drive-bend,drive-hard,drive-night,drive-bendF,drive-hardF,drive-startF,drive-brakeF', staff: 'staff-desk,staff-office,staff-hall,staff-waiting,staff-walk', traffic: 'traffic-loop,traffic-cars,traffic-night',
};
GROUPS.trip = [GROUPS.vans, GROUPS.drives, GROUPS.staff, GROUPS.traffic].join(',');
const want = (process.argv[2] || 'faces,side,back,stages0,stages1,stages2,stages3,acc,ride,modes,perf,far,icons,props').split(',').flatMap((w) => (GROUPS[w] || w).split(','));
await startVite();
const b = await launch();
let bad = 0;
try {
    for (const w of want) {
        const [name, query] = w.includes('=') && !SHOTS[w] ? [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)] : [w, SHOTS[w]];
        if (!query) { console.log('no such shot:', w); continue; }
        const page = await open(b, 'http://localhost:' + VITE_PORT + '/dev-pets.html?' + query, { w: +(process.env.W || 1600), h: +(process.env.H || 900), q: process.env.Q || 'medium' });
        await page.waitForFunction(() => window.__dev && window.__dev.ready, { timeout: 60000, polling: 100 });
        await sleep(+(process.env.WAIT || (name.startsWith('modes') ? 2600 : 1700)));
        const info = await page.evaluate(() => window.__dev.info());
        const errs = page.errors.concat(info.errors || []);
        bad += errs.length;
        console.log(name.padEnd(10), 'calls', info.calls, 'tris', info.tris, 'programs', info.programs, 'preload', info.pre + ' ms', errs.length ? 'ERRORS ' + JSON.stringify(errs) : 'no errors');
        if (name === 'perf' || name === 'far') {
            console.log('  the pets alone:', JSON.stringify(await page.evaluate(() => window.__dev.cost())));
            if (name === 'perf') { console.log('  triangles each:', JSON.stringify(info.petTris)); console.log('  seats [y, z, scale]:', JSON.stringify(info.seats)); }
        }
        if (name.startsWith('van') || name.startsWith('drive') || name.startsWith('traffic') || name.startsWith('staff')) { const x = await page.evaluate(() => window.__dev.extra && window.__dev.extra()); if (x) console.log('  ', JSON.stringify(x)); }
        if (name === 'behave') { for (const at of [2200, 3000, 4200, 3600]) { await sleep(at); const st = await page.evaluate(() => window.__behave); console.log('  ', JSON.stringify(st)); await shot(page, 'pets-behave-' + Math.round(st.t)); } }
        await shot(page, 'pets-' + name);
        await page.close();
    }
    console.log('shots in', OUT);
} finally { await b.close(); stopAll(); }
process.exit(bad ? 1 : 0);
