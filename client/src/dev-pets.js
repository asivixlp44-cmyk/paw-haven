// The dev page for the pets and the props (client/dev-pets.html, tests/look-pets.mjs): never part of the game's build.
//   ?s=faces|side|back|stages|acc|ride|modes|perf|icons|props|far   &p=page  &a=accessory  &sd=saddle  &sp=species,species
//   the Rescue Van and the people and cars of the out-of-town trip:
//   ?s=van&view=front|rear|left|right|top|cab|doors|far   [&doors=0..1] [&night] [&engine] [&pets]
//   ?s=drive&at=seconds into ROUTES.out   (a follow camera: roll, pitch, steering, the lamps)    ?s=staff&k=desk|office|hall|waiting|walk    ?s=traffic&k=loop|cars|night
import { T, scene, camera, renderer, sun, SUN_DIRECTION } from './engine.js';
import * as PETS from './pets.js';
import * as CF from '../../shared/config.js';

const Q = new URLSearchParams(location.search), S = Q.get('s') || 'faces', PAGE = Q.has('p') ? +Q.get('p') : -1;
const note = document.querySelector('#note'), errors = [];
addEventListener('error', (e) => errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason && e.reason.message || e.reason)));

// a lawn to stand on (over whatever ground the engine has)
const lawn = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x8ccf68 }));
lawn.position.y = 0.04; lawn.receiveShadow = true; scene.add(lawn);
scene.fog.near = 400; scene.fog.far = 1600;

const pets = [];        // { pet, ctx, tick }
const ticks = [];
function add(desc, x, z, ry, mode, opts) {
    const pet = PETS.createPet(desc);
    scene.add(pet.root);
    pet.place(x, 0, z, ry || 0);
    pet.setMode(mode || 'stand', opts);
    const e = { pet, ctx: null };
    pets.push(e);
    return e;
}
let camT = new T.Vector3();
function look(cx, cy, cz, dist, pitch, yaw, fov) {
    camera.fov = fov || 30; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    camT.set(cx, cy, cz);
    camera.position.set(cx + Math.sin(yaw || 0) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, cz + Math.cos(yaw || 0) * Math.cos(pitch) * dist);
    camera.lookAt(camT);
    sun.target.position.set(cx, 0, cz); sun.position.copy(sun.target.position).addScaledVector(SUN_DIRECTION, 200); sun.target.updateMatrixWorld();
}
const gx = (i, cols, dx) => (i % cols - (cols - 1) / 2 + (Math.floor(i / cols) % 2 ? 0.5 : 0) - 0.25) * dx;
const paged = (list, per) => (PAGE < 0 ? list : list.slice(PAGE * per, PAGE * per + per));
// a stand-in rider: a box figure sat astride at the pet's seat
function rider(e) {
    const g = new T.Group(), mk = (w, h, d, c) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color: c })); m.castShadow = true; g.add(m); return m; };
    mk(2, 2, 1, 0x2a8aff).position.set(0, 1.0, 0); mk(1.2, 1.2, 1.2, 0xf2c9a0).position.set(0, 2.65, 0);
    for (const s of [-1, 1]) { const l = mk(0.9, 2, 0.9, 0x26263e); l.position.set(s * 1.05, -0.65, 0.25); l.rotation.set(-0.35, 0, s * 0.62); const a = mk(0.8, 1.8, 0.8, 0x2a8aff); a.position.set(s * 1.15, 1.3, 0.55); a.rotation.set(-1.0, 0, s * 0.15); }
    scene.add(g);
    ticks.push(() => {
        const p = e.pet.root.position, st = e.pet.seat, ry = e.pet.root.rotation.y;
        g.position.set(p.x + Math.sin(ry) * st.z, p.y + st.y + st.bob, p.z + Math.cos(ry) * st.z); g.rotation.y = ry;
    });
}


// a strip of road along a polyline (lane centres: width w), over the lawn
function road(pts, w, y) {
    const pos = [], idx = [], h = w / 2;
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; pos.push(p[0] - nx * h, y || 0.09, p[1] - nz * h, p[0] + nx * h, y || 0.09, p[1] + nz * h); if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x5a5e66, side: T.DoubleSide })); m.receiveShadow = true; scene.add(m);
    return m;
}
// stand-in people in the van: a box driver at the wheel, a pet beside, one in the crate
// what a vehicle (or anything) costs: its visible meshes, and the triangles they draw
function vehicleCost(root) {
    let draws = 0, tris = 0;
    root.traverse((o) => { if (!o.isMesh || !o.visible) return; let p = o; while (p && p !== root.parent) { if (!p.visible) return; p = p.parent; } draws++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
    return { draws, tris: Math.round(tris) };
}
async function peopleIn(v, pose) {
    const PR = await import('./props.js'), S = v.seats, ENG = await import('./engine.js');
    if (Q.has('avatar')) {
        // the real avatar at the wheel (needs the Bloxity CDN): chars.js Char, mounted on the van's driver seat as van.js does it
        const CH = await import('./chars.js'), c = new CH.Char({ name: 'You' });
        c.setMount('van', { x: Q.has('dx') ? +Q.get('dx') : S.driver.x, z: S.driver.z, dy: S.driver.dy, pose: S.driver.pose, bob: 0 }); c.setAvatar(null);
        ticks.push((dt, t) => { CH.pumpAvatars(); c.update(dt, t, { x: pose.x, y: 0, z: pose.z, ry: pose.ry, speed: 0, moving: false }); });
        window.__char = c;
    } else {
        const fig = ENG.buildRig({ shirt: 0x2a8aff, shorts: 0x26263e, socks: 0xffffff, hair: 0x3a2618, skin: 0xf2c9a0 }); fig.position.set(S.driver.x, S.driver.dy, S.driver.z); v.root.add(fig);
        fig.userData.legs.forEach((l) => { l.rotation.x = -1.4; }); fig.userData.arms.forEach((a) => { a.rotation.x = -1.0; });
    }
    const e1 = add({ sp: 'pup', stage: 2, name: '' }, 0, 0, 0, 'carry', { x: S.passenger.x, y: S.passenger.y, z: S.passenger.z, fit: S.passenger.fit });
    const e2 = add({ sp: 'kitten', stage: 3, name: '' }, 0, 0, 0, 'carry', { x: S.crate.x, y: S.crate.y, z: S.crate.z, fit: S.crate.fit, ry: S.crate.ry });
    e1.ctx = e2.ctx = pose;
    ticks.push(() => { pose.speed = pose.v; });
}


// stand-ins for the Rescue Center's room: the desks, a bench, the kennel fronts (where world.js will build the real ones)
function mockCenter(TW, oz) {
    const C = TW.CENTER, mk = (x, y, z, sx, sy, sz, c) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshLambertMaterial({ color: c })); m.position.set(x, y, z + (oz || 0)); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    mk((C.x0 + C.x1) / 2, 0.1, (C.z0 + C.z1) / 2, C.x1 - C.x0, 0.2, C.z1 - C.z0, 0xe6dccb);
    const D = C.desk, O = C.office;
    mk((D.x0 + D.x1) / 2, D.h / 2, (D.z0 + D.z1) / 2, D.x1 - D.x0, D.h, D.z1 - D.z0, 0xb88a5a); mk((O.x0 + O.x1) / 2, O.h / 2, (O.z0 + O.z1) / 2, O.x1 - O.x0, O.h, O.z1 - O.z0, 0xb88a5a);
    mk(C.x0 + 2.4, 1.8, -490, 2, 0.3, 6, 0xc89a62); mk(C.x0 + 1.4, 2.9, -490, 0.25, 1.4, 6, 0xc89a62);
    for (const s of TW.STALLS) mk(s.x, 2.2, C.pens.z1, 14, 4.4, 0.4, 0x9ad0e0);
    mk(0, 3, C.z0, C.x1 - C.x0, 6, 1, 0xf4ead8); mk(C.x0, 3, (C.z0 + C.z1) / 2, 1, 6, C.z1 - C.z0, 0xf4ead8);
}
// the town's roads from kerb to kerb, a yellow line down each
function townRoads(TW) {
    const mk = (x, z, sx, sz, c, y) => { const m = new T.Mesh(new T.BoxGeometry(sx, 0.1, sz), new T.MeshLambertMaterial({ color: c })); m.position.set(x, y || 0.1, z); m.receiveShadow = true; scene.add(m); };
    for (const r of TW.ROAD_LINES) { mk(r, 0, TW.ROAD_W, 450, 0x5a5e66); mk(0, r, 450, TW.ROAD_W, 0x5a5e66); mk(r, 0, 0.5, 450, 0xe8c040, 0.16); mk(0, r, 450, 0.5, 0xe8c040, 0.16); }
    for (const bx of [-135, 0, 135]) for (const bz of [-135, 0, 135]) mk(bx, bz, 120, 120, 0x9acd78, 0.08);
}

const SP = CF.SPECIES;
const scenes = {
    // every animal, Grown, three-quarter view
    faces() {
        const list = paged(SP, 6), cols = PAGE < 0 ? 6 : 3, dx = 6.2, dz = 6.4;
        list.forEach((s, i) => add({ sp: s.id, stage: 3 }, gx(i, cols, dx), -Math.floor(i / cols) * dz, 0.55));
        const rows = Math.ceil(list.length / cols);
        look(0, 1.6, -(rows - 1) * dz / 2, PAGE < 0 ? 50 : 24, 0.42, 0);
        note.textContent = list.map((s) => s.name).join(' · ');
    },
    side() {
        const list = paged(SP, 6), cols = PAGE < 0 ? 6 : 3, dx = 6.8, dz = 6.4;
        list.forEach((s, i) => add({ sp: s.id, stage: 3 }, gx(i, cols, dx), -Math.floor(i / cols) * dz, Math.PI / 2));
        look(0, 1.6, -(Math.ceil(list.length / cols) - 1) * dz / 2, PAGE < 0 ? 52 : 25, 0.36, 0);
        note.textContent = list.map((s) => s.name).join(' · ');
    },
    back() {
        const list = paged(SP, 6), cols = PAGE < 0 ? 6 : 3, dx = 6.2, dz = 6.4;
        list.forEach((s, i) => add({ sp: s.id, stage: 3 }, gx(i, cols, dx), -Math.floor(i / cols) * dz, Math.PI + 0.5));
        look(0, 1.6, -(Math.ceil(list.length / cols) - 1) * dz / 2, PAGE < 0 ? 50 : 24, 0.5, 0);
        note.textContent = list.map((s) => s.name).join(' · ');
    },
    // the four stages of each, side by side (a 5-stud character's box next to each row for scale)
    stages() {
        const list = paged(SP, 6), cols = 2, dx = 22, dz = 9.5;
        list.forEach((s, i) => {
            const x0 = (i % cols - (cols - 1) / 2) * dx, z = -Math.floor(i / cols) * dz;
            let x = x0 - 8;
            for (let st = 0; st < 4; st++) { const w = PETS.petSize(s.id, st) * 2.6 + 1.4; x += w / 2; add({ sp: s.id, stage: st, name: st === 3 ? s.name.split(' ').pop() : '', bond: 0, mine: true }, x, z, 0.5); x += w / 2; }
            const m = new T.Mesh(new T.BoxGeometry(2, 5.2, 1), new T.MeshLambertMaterial({ color: 0x9ab0d8 })); m.position.set(x + 1.6, 2.6, z - 0.5); scene.add(m);
        });
        look(0, 1.6, -(Math.ceil(list.length / cols) - 1) * dz / 2, 52, 0.52, 0);
        note.textContent = 'Baby, Junior, Teen, Grown (the box: a 5-stud character)  ' + list.map((s) => s.name).join(' · ');
    },
    // what they wear: ?a=<id> on every animal; without it, each accessory on a row of different animals
    acc() {
        const a = Q.get('a');
        if (a) {
            const list = paged(SP, 6), cols = PAGE < 0 ? 6 : 3, dx = 6.2, dz = 6.4, back = a === 'cape' || Q.has('back');
            list.forEach((s, i) => add({ sp: s.id, stage: 3, acc: a }, gx(i, cols, dx), -Math.floor(i / cols) * dz, back ? Math.PI - 0.7 : 0.55));
            look(0, 1.8, -(Math.ceil(list.length / cols) - 1) * dz / 2, PAGE < 0 ? 50 : 24, 0.46, 0);
            note.textContent = a + ': ' + list.map((s) => s.name).join(' · ');
        } else {
            const who = (Q.get('sp') || 'pup,kitten,bunny,duck,pony,panda,owl,lion,dragon').split(',');
            CF.ACCS.forEach((ac, i) => add({ sp: who[i % who.length], stage: 3, acc: ac.id }, (i - 4) * 5 - 1.2, 0, i === 6 ? Math.PI - 0.7 : 0.5));
            CF.ACCS.forEach((ac, i) => add({ sp: 'pup', stage: i % 2 ? 1 : 3, acc: ac.id }, (i - 4) * 5 + 1.2, 7, i === 6 ? Math.PI - 0.7 : 0.5));
            look(0, 1.6, 3, 62, 0.4, 0, 28);
            note.textContent = CF.ACCS.map((x) => x.name).join(' · ');
        }
    },
    // ridden: the saddle (?sd=), a stand-in rider at the seat; they trot on the spot, the fliers in the air
    ride() {
        const sd = Q.get('sd'), list = Q.get('sp') ? Q.get('sp').split(',').map((id) => CF.species(id)) : paged(SP, 6), cols = list.length <= 3 || Q.has('norider') ? 3 : PAGE < 0 ? 6 : 3, dx = Q.has('norider') ? 8 : PAGE < 0 && list.length > 3 ? 8 : 10, dz = Q.has('norider') ? 7 : 11;
        const still = Q.has('still'), yaw = Q.has('yaw') ? +Q.get('yaw') : 0.9;
        list.forEach((s, i) => {
            const e = add({ sp: s.id, stage: 3 }, (i % cols - (cols - 1) / 2) * dx, -Math.floor(i / cols) * dz, yaw, 'ride', { saddle: sd || CF.SADDLES[i % CF.SADDLES.length].id });
            const p = e.pet.root.position, air = !!s.fly && !still;
            e.ctx = { x: p.x, y: air ? 3 : 0, z: p.z, ry: yaw, speed: still ? 0 : 30, air, vy: 0 };
            if (!Q.has('norider')) rider(e);
        });
        look(0, Q.has('norider') ? 2.4 : 3.6, -(Math.ceil(list.length / cols) - 1) * dz / 2, Q.has('d') ? +Q.get('d') : PAGE < 0 && list.length > 3 ? 92 : list.length <= 3 ? 34 : 44, Q.has('norider') ? 0.4 : 0.26, 0);
        note.textContent = 'ridden: ' + list.map((s) => s.name + ' ' + PETS.seatOf(s.id).y.toFixed(1)).join(' · ');
    },
    // each thing a pet does, a column each; a row per animal (?sp=)
    modes() {
        const who = (Q.get('sp') || 'pup,duck,pony,bunny').split(','), M = ['stand', 'walk', 'run', 'sit', 'sleep', 'eat', 'bath', 'joy', 'fetch', 'sad', 'fly'], dx = 6.2, dz = 9;
        who.forEach((id, r) => M.forEach((k, i) => {
            const x = (i - (M.length - 1) / 2) * dx + (r % 2 ? 2 : -1), z = -r * dz, st = Q.has('st') ? +Q.get('st') : 3;
            const e = add({ sp: k === 'fly' && !CF.species(id).fly ? (r % 2 ? 'dragon' : 'owl') : id, stage: st, name: k === 'stand' ? 'Biscuit' : '', mine: true, mood: k === 'sad' ? ['hungry', 'sick', 'scruffy', 'bored'][r % 4] : 'happy' }, x, z, 0.6);
            if (k === 'walk' || k === 'run') { e.pet.setMode('ride'); e.pet._wantS = function () { return PETS.petSize(this.desc.sp, this.desc.stage); }; e.ctx = { x, y: 0, z, ry: 0.9, speed: k === 'run' ? 34 : 9 }; e.pet.opts.saddle = ''; e.pet._worn = () => {}; }
            else if (k === 'sit') { e.pet.setMode('sit'); e.ctx = { x: x + 4, y: 0, z: z + 8 }; }
            else if (k === 'sleep') e.pet.setMode('bed', { x, y: 0, z, ry: 0.6 });
            else if (k === 'eat') e.pet.setMode('eat');
            else if (k === 'bath') e.pet.setMode('bath');
            else if (k === 'joy') { e.pet.setMode('stand'); setInterval(() => { e.pet.emote('joy'); e.pet.emote('heart'); }, 1900); e.pet.emote('joy'); e.pet.emote('heart'); }
            else if (k === 'fetch') { e.pet.setMode('stand'); e.pet.carry = true; }
            else if (k === 'fly') { e.pet.setMode('follow'); let a = 0; e.ctx = { x, y: 0, z, ry: 0, speed: 8 }; ticks.push((dt) => { a += dt * 1.2; e.ctx.x = x + Math.sin(a) * 1.5; e.ctx.z = z + 2 + Math.cos(a) * 1.5; e.ctx.ry = a + Math.PI / 2; }); }
        }));
        look(0, 1.6, -(who.length - 1) * dz / 2, 88, 0.5, 0);
        note.textContent = M.join(' · ');
    },
    // 24 pets on screen, each following someone walking in circles: the draw calls and triangles
    perf() {
        const n = +(Q.get('n') || 24);
        for (let i = 0; i < n; i++) {
            const s = SP[i % SP.length], cx = (i % 6 - 2.5) * 13, cz = -Math.floor(i / 6) * 13, e = add({ sp: s.id, stage: i % 4, name: CF.PET_NAMES[i], acc: i % 3 === 0 ? CF.ACCS[i % CF.ACCS.length].id : '', mood: i % 5 === 0 ? 'hungry' : 'happy', mine: i === 0 }, cx, cz, 0, 'follow');
            let a = i;
            e.ctx = { x: cx, y: 0, z: cz, ry: 0, speed: 10 };
            const m = new T.Mesh(new T.BoxGeometry(2, 5, 1), new T.MeshLambertMaterial({ color: 0x9ab0d8 })); m.castShadow = true; scene.add(m);
            ticks.push((dt) => { a += dt * 1.1; e.ctx.x = cx + Math.sin(a) * 3.4; e.ctx.z = cz + Math.cos(a) * 3.4; e.ctx.ry = a + Math.PI / 2; m.position.set(e.ctx.x, 2.5, e.ctx.z); m.rotation.y = e.ctx.ry; });
        }
        look(0, 1, -20, 78, 0.5, 0, 40);
    },
    // far away: the same pets seen from past PET_LOD.near (frozen, one draw each)
    far() {
        for (let i = 0; i < 24; i++) add({ sp: SP[i % SP.length].id, stage: 3, name: 'Far', acc: 'crown', mood: 'hungry' }, (i % 6 - 2.5) * 8, -Math.floor(i / 6) * 8, 0.5, 'follow').ctx = { x: (i % 6 - 2.5) * 8 + 3, y: 0, z: -Math.floor(i / 6) * 8 + 4, ry: 0, speed: 0 };
        look(0, 1, -12, +(Q.get('d') || 130), 0.4, 0, 20);
    },
    // the behaviours end to end: an owner walks, stops (the pet sits), throws the ball (it fetches), walks again, then is whisked far away
    async behave() {
        const PR = await import('./props.js'), balls = new PR.Balls(), log = [], st = { fetched: 0, grabbed: 0, d: 0 };
        const e = add({ sp: Q.get('sp') || 'pup', stage: 2, name: 'Pip', mine: true }, 0, 0, 0, 'follow'), o = { x: 0, y: 0, z: 0, ry: 0, speed: 0 };
        e.ctx = o; window.__behave = st; st.log = log;
        const m = new T.Mesh(new T.BoxGeometry(2, 5, 1), new T.MeshLambertMaterial({ color: 0x9ab0d8 })); scene.add(m);
        let t = 0, threw = false, warped = false;
        ticks.push((dt) => {
            t += dt;
            const walk = t < 3 || (t > 9 && t < 10.5);
            o.speed = walk ? 14 : 0; if (walk) { o.ry = t < 3 ? 0.6 : 2.2; o.x += Math.sin(o.ry) * 14 * dt; o.z += Math.cos(o.ry) * 14 * dt; }
            if (t > 4.6 && !threw) { threw = true; const b = balls.throw('ball', o.x, 3, o.z, 14, 16, -6, null); e.pet.setMode('fetch', { target: b.m.position, onGrab: () => { st.grabbed++; balls.remove(b); }, onDeliver: (d) => { st.fetched++; st.d = Math.round(d); e.pet.emote('heart'); } }); }
            if (t > 12 && !warped) { warped = true; o.x += 160; o.z -= 90; }
            m.position.set(o.x, 2.5, o.z); m.rotation.y = o.ry; balls.update(dt);
            const p = e.pet.root.position; st.mode = e.pet.mode; st.stance = e.pet.stance; st.dist = +Math.hypot(p.x - o.x, p.z - o.z).toFixed(1); st.t = +t.toFixed(1);
            const k = st.mode + '/' + st.stance + (e.pet.carry ? '+ball' : '');
            if (!log.length || log[log.length - 1] !== k) log.push(k);
            look(o.x, 2, o.z, 46, 0.4, 0.3);
        });
    },
    // growing up: each one goes through its four stages, jumping for joy at each
    grow() {
        const who = (Q.get('sp') || 'pup,kitten,pony,owl,elephant,bunny').split(',');
        who.forEach((id, i) => { const e = add({ sp: id, stage: 0, name: 'Bean', mine: true }, (i - (who.length - 1) / 2) * 7, 0, 0.5, 'sit'); let st = 0; setInterval(() => { st = (st + 1) % 4; e.pet.setDesc({ stage: st, bond: st === 3 ? 2 : 0 }); if (st) { e.pet.emote('joy'); e.pet.emote('heart'); } }, 1500); });
        look(0, 2.4, 0, 46, 0.3, 0);
    },
    icons() {
        const box = document.querySelector('#icons'); box.style.display = 'flex';
        const t0 = performance.now();
        for (const st of [0, 3]) for (const s of SP) { const c = document.createElement('div'); c.className = 'c'; const cv = PETS.petIconCanvas(s.id, st, 96); c.append(cv, s.name + ' ' + CF.STAGES[st]); box.append(c); }
        for (const k of ['happy', 'hungry', 'bored', 'scruffy', 'sleepy', 'sick', 'zzz', 'star']) { const c = document.createElement('div'); c.className = 'c'; c.append(PETS.moodIconCanvas(k, 64), k); box.append(c); }
        note.textContent = '44 portraits in ' + Math.round(performance.now() - t0) + ' ms';
        add({ sp: 'pup', stage: 3 }, 0, 0, 0.5);
        look(0, 2, 0, 30, 0.3, 0);
    },
    // the Rescue Van standing still, from every side: ?view=, doors open (?doors=1), at night (?night), engine idling (?engine), with people in it (?pets)
    async van() {
        const PR = await import('./props.js'), ENG = await import('./engine.js');
        if (Q.has('night')) ENG.setMood('night', true);
        road([[0, -200], [0, 200]], 30);
        const v = PR.makeVan(); scene.add(v.root);
        const pose = { x: 0, y: 0, z: 0, ry: 0, v: 0, a: 0, speed: 0, turn: Q.has('turn') ? +Q.get('turn') : 0 };
        v.setEngine(Q.has('engine')); if (Q.has('night')) v.setLights(1);
        v.setDoors(+(Q.get('doors') || 0), true);
        ticks.push((dt) => v.update(dt, pose));
        if (Q.has('pets') || Q.has('people')) peopleIn(v, pose);
        const view = Q.get('view') || 'front', cx = 0, W = {
            front: [0.62, 0.2, 50, 3.4], rear: [Math.PI - 0.62, 0.2, 50, 3.4], left: [Math.PI / 2, 0.08, 52, 3.4], right: [-Math.PI / 2, 0.08, 52, 3.4], top: [0.35, 1.1, 54, 2],
            cab: [0.95, 0.38, 28, 4.4], doors: [Math.PI - 0.4, 0.3, 34, 3.8], far: [0.5, 0.2, 400, 3], ramp: [Math.PI + 0.9, 0.12, 32, 2.8], crate: [Math.PI - 0.12, 0.3, 24, 4.2],
        }[view] || [0.6, 0.2, 50, 3.4];
        const zz = view === 'doors' || view === 'rear' || view === 'ramp' ? -4 : 0;
        look(cx, W[3], zz, W[2], W[1], W[0], view === 'far' ? 8 : 30);
        window.__vehicle = v;
        window.__extra = () => vehicleCost(v.root);
        note.textContent = 'van ' + view + (Q.has('night') ? ' night' : '') + ' doors ' + (Q.get('doors') || 0);
    },
    // a drive down ROUTES.out with a follow camera: ?at=seconds, &side=0.6 (the camera's angle off the tail), &d=distance
    async drive() {
        const PR = await import('./props.js'), TW = await import('../../shared/town.js'), ENG = await import('./engine.js');
        if (Q.has('night')) ENG.setMood('night', true);
        const R = TW.ROUTES.out, pts = [];
        // (the whole route slid to where the dev ground is flat)
        const OX = 50, OZ = 265;
        for (let i = 0; i < R.n; i += 3) pts.push([R.pts[i][0] + OX, R.pts[i][1] + OZ]);
        road(pts, 18);
        const v = PR.makeVan(); scene.add(v.root); v.setEngine(true); if (Q.has('night')) v.setLights(1);
        window.__drive = {};
        const pose = {}, side = Q.has('side') ? +Q.get('side') : 0.7, dist = Q.has('d') ? +Q.get('d') : 38;
        let tt = Q.has('at') ? +Q.get('at') : 0, live = !Q.has('hold');
        const step = (dt) => { tt = Math.min(R.total, tt + dt); TW.vanPose('out', tt, pose); pose.x += OX; pose.z += OZ; v.update(dt, pose); const yaw = pose.ry + Math.PI + side; look(pose.x, 3.4, pose.z, dist, 0.22, yaw, 34); window.__drive.pose = pose; };
        // settle the springs from a few seconds before ?at
        { const t1 = tt; tt = Math.max(0, t1 - 3); while (tt < t1) step(0.02); }
        ticks.push((dt) => { if (live) step(dt); });
        window.__extra = () => vehicleCost(v.root);
        Object.assign(window.__drive, { pose, set: (t) => { tt = Math.max(0, t - 3); while (tt < t) step(0.02); live = false; step(0.0001); }, go: () => { live = true; }, v });
        note.textContent = 'drive: ROUTES.out, ' + R.total.toFixed(1) + ' s';
    },
    // the Rescue Center's people: ?k=desk (Juniper; ?d= how far off you are: she looks up and waves when you come), office (Basil), hall (the carer's rounds, ?ff=
    // seconds on), waiting (the visitors), walk (Basil walking you out: ?ff= seconds on)
    async staff() {
        const PR = await import('./props.js'), TW = await import('../../shared/town.js');
        const k = Q.get('k') || 'desk', ff = +(Q.get('ff') || 0);
        const OZ = 500;
        mockCenter(TW, OZ);
        const town = new PR.TownProps({ walkers: 0, traffic: 0 }), K = TW.KEEPER, C = TW.COUNSELOR;
        town.group.position.z = OZ;
        const me = { x: 0, y: 0, z: -470 };
        const stand = new T.Mesh(new T.BoxGeometry(2, 5.2, 1), new T.MeshLambertMaterial({ color: 0x9ab0d8 })); stand.castShadow = true; scene.add(stand);
        if (k === 'desk') { me.x = 0; me.z = K.z + (Q.has('d') ? +Q.get('d') : 17); }
        if (k === 'office') { me.x = C.x - 7; me.z = C.z + (Q.has('d') ? +Q.get('d') : 10); }
        if (k === 'hall' || k === 'waiting') { me.x = 80; me.z = -440; }
        if (k === 'walk') { me.x = 100; me.z = -440; }
        stand.position.set(me.x, 2.6, me.z + OZ); stand.visible = me.x < 60;
        let walkDone = false;
        if (k === 'walk') town.basil.walkTo([[30, -488], [12, -474], [-8, -462]], 7, () => { walkDone = true; town.basil.wave(3); });
        ticks.push((dt, t) => { town.update(dt, t, me); if (k === 'walk') { const q = town.basil.root.position; look(q.x, 3.6, q.z + OZ, 26, 0.22, 0.55 + Math.sin(t * 0.25) * 0.2, 30); } });
        for (let i = 0; i < ff * 50; i++) town.update(0.02, i * 0.02, me);
        const V = { desk: [0.3, 0.42, 24, K.x, 3.4, K.z + 2], office: [0.4, 0.38, 24, C.x, 3.4, C.z + 1], hall: [0.0, 0.62, 80, 0, 2, -528], waiting: [Math.PI / 2 + 0.3, 0.25, 22, -52, 3.2, -490], walk: [0.5, 0.2, 26, 12, 3.4, -474] }[k] || [0.3, 0.2, 26, 0, 3, -490];
        look(V[3], V[4], V[5] + OZ, V[2], V[1], V[0], k === 'hall' ? 38 : 30);
        window.__extra = () => ({ npcs: town.npcs.length, draws: town.npcs.reduce((n, c) => n + 1, 0), tris: town.npcs.map((c) => Math.round(c.mesh.geometry.attributes.position.count / 3)), basil: [+town.basil.root.position.x.toFixed(1), +town.basil.root.position.z.toFixed(1)], walkDone, carer: [+town.carer.root.position.x.toFixed(1), +town.carer.root.position.z.toFixed(1)], greeted: town.greeted });
        window.__town = town;
        note.textContent = 'staff: ' + k;
    },
    // the town's cars: ?k=loop (the roads from above, ?ff= seconds on), cars (a line-up of the four, ?night), night (the loop in the dark), block (a car stops for you ahead of it)
    async traffic() {
        const PR = await import('./props.js'), TW = await import('../../shared/town.js'), ENG = await import('./engine.js');
        const k = Q.get('k') || 'loop', ff = +(Q.get('ff') || 0);
        if (k === 'night' || Q.has('night')) ENG.setMood('night', true);
        if (k === 'cars') {
            const set = [['hatch', 'sky'], ['hatch', 'sun'], ['estate', 'sage'], ['truck', ''], ['pickup', 'rose']], cars = [];
            road([[-60, 0], [60, 0]], 22);
            set.forEach(([kind, v], i) => { const c = PR.makeCar(kind, v); c.root.rotation.y = 0; scene.add(c.root); c.setLights(Q.has('night') ? 1 : 0); cars.push(c); const x = (i - 2) * 15; c.update(0, { x, z: 0, ry: Math.PI / 2 + 0.5, v: 0, a: 0, turn: 0 }); });
            ticks.push((dt) => cars.forEach((c, i) => c.update(dt, { x: (i - 2) * 15, z: 0, ry: Math.PI / 2 + 0.5, v: 0, a: 0, turn: 0 })));
            look(0, 2.4, 0, 78, 0.28, 0.2, 28);
            window.__extra = () => Object.fromEntries(cars.map((c, i) => [set[i][0] + (set[i][1] ? ':' + set[i][1] : ''), vehicleCost(c.root)]));
            note.textContent = 'cars';
            return;
        }
        townRoads(TW);
        const town = new PR.TownProps({ walkers: 0, staff: false }), me = { x: 260, y: 0, z: 260 };
        const night = k === 'night';
        ticks.push((dt, t) => town.update(dt, t, me));
        for (let i = 0; i < ff * 50; i++) town.update(0.02, i * 0.02, me, undefined);
        if (night) town.traffic.cars.forEach((c) => c.car.setLights(1));
        // a stand-in for you, and a check that a car stops for it
        const box = new T.Mesh(new T.BoxGeometry(2, 5.2, 1), new T.MeshLambertMaterial({ color: 0xff5a5a })); box.castShadow = true; scene.add(box);
        const c0 = town.traffic.cars[0], pp = c0.pose, stopTest = {};
        const run = (secs) => { for (let i = 0; i < secs * 50; i++) town.update(0.02, 0, me, undefined); };
        run(0.1);
        const fx = Math.sin(pp.ry), fz = Math.cos(pp.ry);
        me.x = pp.x + fx * 7; me.z = pp.z + fz * 7; me.y = 0; box.position.set(me.x, 2.6, me.z);
        const gap0 = 7; run(3.5);
        stopTest.rateBlocked = +c0.rate.toFixed(3); stopTest.speedBlocked = +pp.v.toFixed(2); stopTest.gap = +(Math.hypot(me.x - pp.x, me.z - pp.z)).toFixed(1); stopTest.startGap = gap0;
        me.x = 0; me.z = 0; box.visible = false; run(4);
        stopTest.rateAfter = +c0.rate.toFixed(3); stopTest.speedAfter = +pp.v.toFixed(2);
        // a van drives by: the car steps aside (shrinks away) and comes back
        const vanAt = { x: pp.x, z: pp.z }; for (let i = 0; i < 40; i++) town.update(0.02, 0, me, { van: vanAt }); stopTest.fadeNear = +c0.vis.toFixed(2);
        vanAt.x += 200; for (let i = 0; i < 80; i++) town.update(0.02, 0, me, { van: vanAt }); stopTest.fadeAfter = +c0.vis.toFixed(2);
        // how slow each route goes through its junctions, and how fast on the straight
        stopTest.junction = town.cars.map((c) => { let lo = 99, hi = 0; for (let i = 0; i < c.R.n; i++) { const x = c.R.pts[i][0], z = c.R.pts[i][1]; hi = Math.max(hi, c.R.v[i]); for (const J of [[-75, -75], [75, -75], [75, 75], [-75, 75]]) if (Math.hypot(x - J[0], z - J[1]) < 8) lo = Math.min(lo, c.R.v[i]); } return [+(lo === 99 ? -1 : lo).toFixed(1), +hi.toFixed(1), +c.R.total.toFixed(0)]; });
        if (night) town.traffic.cars.forEach((c) => c.car.setLights(1));
        look(0, 0, 0, 345, 1.1, 0.0, 38);
        window.__extra = () => ({ cars: town.cars.length, stopTest, perCar: town.cars.map((c) => vehicleCost(c.car.root)), t0: town.cars.map((c) => +c.t.toFixed(1)) });
        window.__town = town;
        note.textContent = 'traffic: ' + k;
    },
    async props() {
        const PR = await import('./props.js'), TW = await import('../../shared/town.js');
        const page = Q.get('k') || 'things';
        const put = (m, x, z, ry) => { m.position.set(x, m.position.y || 0, z); if (ry !== undefined) m.rotation.y = ry; scene.add(m); return m; };
        const label = (t, x, z) => { import('./engine.js').then((E) => { const b = E.billboard([{ t, c: '#ffffff', s: '#10203a', px: 40 }], 5, 256, new T.Vector3(x, 0.5, z + 2.6), scene); b.renderOrder = 9; }); };
        if (page === 'things') {
            const kinds = ['paw', 'toy', 'chick', 'basket', 'ball', 'parcel', 'arrow', 'ring'];
            kinds.forEach((k, i) => { const m = put(PR.makeModel(k), (i - 3.5) * 5.4, 0, 0.5); if (k === 'ring') m.position.y = 3.6; if (k === 'arrow') m.position.y = 2; if (k === 'ball' || k === 'parcel') m.position.y = 0.6; label(k, (i - 3.5) * 5.4, 0); });
            PR.BED_COLORS.forEach((c, i) => { put(PR.makeBed(i), (i - (PR.BED_COLORS.length - 1) / 2) * 5.6 - 4, 8, 0.3); });
            put(PR.makeBowl(false), 15.5, 8, 0.3); put(PR.makeBowl(true), 18.5, 8, 0.3);
            look(0, 2.4, 3, 44, 0.42, 0, 30);
        } else if (page === 'home') {
            const w = put(PR.makeVehicle('wagon'), -9, 0, 0.9); label('pet wagon', -9, 1);
            const e = add({ sp: 'kitten', stage: 1 }, 0, 0, 0, 'carry', { ...PR.SEATS.wagon.pet, fit: PR.SEATS.wagon.fit });
            e.ctx = { x: -9, y: 0, z: 0, ry: 0.9, speed: 0 };
            ticks.push((dt) => { if (w.userData.roll) w.userData.roll(dt, 14); });
            const w2 = put(PR.makeVehicle('wagon'), -9, 9, -2.4), e2 = add({ sp: 'panda', stage: 3 }, 0, 0, 0, 'carry', { ...PR.SEATS.wagon.pet, fit: PR.SEATS.wagon.fit }); e2.ctx = { x: -9, y: 0, z: 9, ry: -2.4, speed: 0 }; void w2;
            put(PR.makeNpc('keeper', TW.KEEPER.name, 1), 0, 0, 0.3);
            ['vet', 'baker', 'clerk', 'spa'].forEach((k, i) => put(PR.makeNpc(k, null, 1), 3.4 + i * 3.2, -5, 0.2));
            for (let i = 0; i < 3; i++) put(PR.makeNpc(PR.walkerLook(i), null, 0.9), 4 + i * 3.2, 0.5, 0.3);
            const bb = new PR.BathBubbles(); bb.show(16, 0.4, 1); ticks.push((dt, t) => bb.update(dt, t)); label('bath bubbles', 16, 1);
            const held = PR.makeHeld('ball'); put(held, -2, 7, 0); held.position.y = 2; const h2 = PR.makeHeld('parcel'); put(h2, 0, 7, 0.4); h2.position.y = 2; label('held', -1, 7);
            // a pet asleep on a bed, one eating at a full bowl
            put(PR.makeBed(1), 6, 8, 0.4); add({ sp: 'fox', stage: 2, name: 'Maple', mine: true }, 6, 8, 0.4, 'bed', { x: 6, y: PR.BED_H, z: 8, ry: 0.4 });
            put(PR.makeBed(3), 12, 8, -0.3); add({ sp: 'elephant', stage: 3 }, 12, 8, -0.3, 'bed', { x: 12, y: PR.BED_H, z: 8, ry: -0.3, sleep: false });
            put(PR.makeBowl(true), 17, 9.6, 0); add({ sp: 'piglet', stage: 3 }, 17, 7.4, 0, 'eat');
            const balls = new PR.Balls(); let tb = 0;
            ticks.push((dt) => { tb -= dt; if (tb <= 0) { tb = 2.6; balls.throw('ball', -18, 3, 6, 6, 14, 1.5, null); } balls.update(dt); });
            look(3, 2.6, 3.5, 44, 0.42, 0, 30);
        } else {
            // the town's own: everything where it stands in Paw Haven (the hunts, the baskets coming down, the guide, the keeper, the walkers, the ducks)
            const town = new PR.TownProps(), hunts = new PR.Hunts(), drops = new PR.Drops(), guide = new PR.Guide();
            hunts.set({}); drops.set([0, 1, 8, 16, 17, 33], 1);
            const spots = { hunts: [-140, 148, 30], pond: [TW.POND.x, TW.POND.z, 34], barn: [TW.KEEPER.x - 6, TW.KEEPER.z + 4, 30], drops: [-60, -90, 150], walk: [0, 0, 190], guide: [-150, -60, 60] }[page] || [0, 0, 200];
            const me = { x: spots[0], y: 0, z: spots[1] + 4 };
            if (page === 'guide') { guide.show({ x: -150, y: 0, z: -110, r: 5 }); guide.setRings(TW.COURSES.parkWalk.slice(0, 2).map(([x, z]) => [x - 110, z + 50])); me.z = -50; }
            if (page === 'hunts') { put(PR.makeModel('paw'), -146, 150).position.y = 0; put(PR.makeModel('toy'), -134, 150); }
            ticks.push((dt, t) => { town.update(dt, t, me); hunts.update(dt, t, me); drops.update(dt, t); guide.update(dt, t, me, camera); });
            look(spots[0], 2, spots[1], spots[2], 0.5, 0, 34);
        }
        note.textContent = 'props: ' + page;
    },
};

let FX = null;
async function boot() {
    try { FX = await import('./fx.js'); if (Q.get('q')) FX.setQuality(Q.get('q'), true, true); } catch (e) { errors.push('fx: ' + e.message); }
    const t0 = performance.now();
    await PETS.preloadPets();
    const pre = Math.round(performance.now() - t0);
    await (scenes[S] || scenes.faces)();
    let last = performance.now(), T0 = last, frames = 0;
    const ENG = await import('./engine.js'), CLK = await import('./clock.js');
    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000), t = (now - T0) / 1000; last = now;
        CLK.CU.uNow.value = t;
        for (const f of ticks) f(dt, t);
        for (const e of pets) e.pet.update(dt, e.ctx);
        if (ENG.updateSky) ENG.updateSky(camera.position, t, dt);
        if (FX) { FX.updateFx(dt); FX.render(); } else renderer.render(scene, camera);
        frames++;
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.__dev = {
        ready: true, pre, pets, extra: () => (window.__extra ? window.__extra() : null),
        info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, frames, pre, errors, petTris: Object.fromEntries(SP.map((s) => [s.id, PETS.petInfo(s.id).tris])), seats: Object.fromEntries(SP.map((s) => { const q = PETS.seatOf(s.id); return [s.id, [+q.y.toFixed(2), +q.z.toFixed(2), +q.scale.toFixed(2)]]; })) }),
        // the draw calls and triangles the pets alone cost: with them, and with them hidden
        // what the pets alone cost: draw calls and triangles with them and with them hidden (frame: one the shadow map isn't redrawn
        // in; shadowFrame: one it is)
        cost: async () => {
            const sample = async () => { let lo = null, hi = null; for (let i = 0; i < 8; i++) { await new Promise((r) => requestAnimationFrame(r)); const c = renderer.info.render.calls, t = renderer.info.render.triangles; if (!lo || c < lo.calls) lo = { calls: c, tris: t }; if (!hi || c > hi.calls) hi = { calls: c, tris: t }; } return { lo, hi }; };
            const a = await sample();
            for (const e of pets) e.pet.root.visible = false;
            const hold = pets.splice(0), b = await sample();
            pets.push(...hold); for (const e of pets) { e.pet.lod = -2; e.pet.setVisible(true); }
            return { pets: pets.length, frame: { calls: a.lo.calls - b.lo.calls, tris: a.lo.tris - b.lo.tris }, shadowFrame: { calls: a.hi.calls - b.hi.calls, tris: a.hi.tris - b.hi.tris }, scene: b };
        },
    };
}
boot().catch((e) => { errors.push('boot: ' + (e && e.stack || e)); note.textContent = 'ERROR ' + e.message; window.__dev = { ready: true, info: () => ({ errors }) }; });
