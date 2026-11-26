// The Rescue Van as the game drives it. This is the one place that knows how it's made: props.js makeVan() (seats { driver, passenger, crate },
// update(dt, pose), setDoors, setLights, setEngine), a plain stand-in box van otherwise. main.js only ever sees what createVan() hands back:
//   van.root                     add it to the scene (createVan does); van.show(on)
//   van.driver                   the seat a character takes at the wheel (chars.js setMount('van', seat)): { x, z, dy, pose }
//   van.passenger, van.crate     where a pet rides (pets.js 'carry' opts: { x, y, z, fit }): beside the driver / in the back
//   van.drive(dt, pose)          every frame of a drive: pose from shared/town.js vanPose (x, z, ry, v, a, turn, k)
//   van.park(x, z, ry)           standing at the curb; van.setDoors(open) (the back doors), setLights(on), setEngine(on)
//   van.ctx                      { x, y, z, ry, speed, ... }: what a pet riding in it follows
import { T, scene } from './engine.js';
import * as PROPS from './props.js';
import { VAN } from '../../shared/town.js';

const HIP = 2.55;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// in the van's own frame: the origin on the road under its middle, facing +z (so its left, where the driver sits, is +x)
const SEATS = { driver: { x: 1.4, y: 3.2, z: 2.9 }, passenger: { x: -1.4, y: 3.0, z: 2.9, fit: 2.2 }, crate: { x: 0, y: 2.25, z: -3.5, fit: 2.6 } };
const still = { x: 0, z: 0, ry: 0, v: 0, a: 0, turn: 0, k: 0, done: false };

// ----- the stand-in: a tidy box van in the Rescue Center's colours (one small group; replaced by props.js makeVan when it's there) -----
let boxParts = null;
function boxVan() {
    if (!boxParts) {
        const M = (c) => new T.MeshLambertMaterial({ color: c });
        boxParts = { body: M(0xfaf6ee), stripe: M(0x3f9a8a), glass: M(0x33485a), tyre: M(0x2a2c30), lamp: new T.MeshBasicMaterial({ color: 0xfff0b0 }), tail: new T.MeshBasicMaterial({ color: 0xff5a4a }), box: new T.BoxGeometry(1, 1, 1), wheel: new T.CylinderGeometry(1.05, 1.05, 0.9, 12).rotateZ(Math.PI / 2) };
    }
    const P = boxParts, L = VAN.len, W = VAN.w, H = VAN.h, root = new T.Group(), body = new T.Group();
    const part = (m, sx, sy, sz, x, y, z, parent) => { const b = new T.Mesh(P.box, m); b.scale.set(sx, sy, sz); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; (parent || body).add(b); return b; };
    part(P.body, W, H - 2.2, L * 0.66, 0, 1.2 + (H - 2.2) / 2, -L * 0.17);                 // the box at the back
    part(P.body, W, 3.1, L * 0.34, 0, 1.2 + 1.55, L * 0.33);                               // the cab's lower half
    part(P.body, W * 0.94, 2.1, L * 0.24, 0, 4.3 + 1.05, L * 0.3);                         // the cab's roof
    part(P.glass, W * 0.96, 1.5, 0.2, 0, 5.2, L * 0.42);                                   // the windscreen
    for (const s of [-1, 1]) part(P.glass, 0.2, 1.4, L * 0.16, s * W * 0.475, 5.2, L * 0.3);
    part(P.stripe, W + 0.06, 0.9, L * 0.66 + 0.06, 0, 3.4, -L * 0.17);                     // the stripe along the box
    for (const s of [-1, 1]) { part(P.lamp, 1, 0.5, 0.2, s * 2.1, 2.5, L / 2 + 0.02); part(P.tail, 0.8, 0.6, 0.2, s * 2.3, 2.6, -L / 2 - 0.02); }
    const doors = [-1, 1].map((s) => { const d = new T.Group(); d.position.set(s * W / 2, 1.2, -L / 2 - 0.05); part(P.body, W / 2 - 0.1, H - 2.6, 0.25, -s * (W / 4 - 0.05), (H - 2.6) / 2, 0, d); body.add(d); return d; });
    const wheels = [];
    for (const z of [L * 0.3, -L * 0.3]) for (const s of [-1, 1]) { const w = new T.Mesh(P.wheel, P.tyre); w.position.set(s * (W / 2 - 0.3), 1.05, z); w.castShadow = true; root.add(w); wheels.push(w); }
    root.add(body);
    let doorK = 0, doorWant = 0;
    return {
        root, seats: SEATS,
        update(dt, pose) {
            root.position.set(pose.x, 0, pose.z); root.rotation.y = pose.ry;
            // it leans out of a bend and dips as it brakes; the wheels turn with the road
            body.rotation.z += (clamp(-pose.turn * 0.006, -0.07, 0.07) - body.rotation.z) * Math.min(1, dt * 6);
            body.rotation.x += (clamp(-pose.a * 0.006, -0.04, 0.04) - body.rotation.x) * Math.min(1, dt * 6);
            for (const w of wheels) w.rotation.x += pose.v * dt / 1.05;
            if (doorK !== doorWant) { doorK += Math.sign(doorWant - doorK) * Math.min(Math.abs(doorWant - doorK), dt * 2.2); doors[0].rotation.y = -doorK * 1.9; doors[1].rotation.y = doorK * 1.9; }
        },
        setDoors(open) { doorWant = open ? 1 : 0; }, setLights() {}, setEngine() {},
    };
}

// ----- a van, whoever made it -----
export function createVan() {
    const made = typeof PROPS.makeVan === 'function' ? PROPS.makeVan() : boxVan();
    const root = made.root || made.group || made, seats = made.seats || SEATS;
    const seat = (s, d) => ({ x: s.x ?? d.x, y: s.y ?? d.y, z: s.z ?? d.z, fit: s.fit ?? d.fit, ry: s.ry ?? d.ry ?? 0 });
    const dr = seat(seats.driver || SEATS.driver, SEATS.driver);
    const van = {
        root, made,
        driver: { x: dr.x, z: dr.z, dy: (seats.driver && seats.driver.dy !== undefined ? seats.driver.dy : dr.y - HIP), pose: (seats.driver && seats.driver.pose) || 'kart', bob: 0 },
        passenger: seat(seats.passenger || SEATS.passenger, SEATS.passenger), crate: seat(seats.crate || SEATS.crate, SEATS.crate),
        ctx: { x: 0, y: 0, z: 0, ry: 0, speed: 0, air: false, vy: 0 },
        pose: { ...still }, shown: false, doors: false, lights: false, engine: false,
        show(on) { on = !!on; if (on === van.shown) return; van.shown = on; if (on) scene.add(root); else scene.remove(root); },
        drive(dt, pose) {
            const c = van.ctx;
            c.x = pose.x; c.z = pose.z; c.ry = pose.ry; c.speed = pose.v;
            if (made.update) made.update(dt, pose, c); else { root.position.set(pose.x, 0, pose.z); root.rotation.y = pose.ry; }
        },
        park(x, z, ry, dt) { const p = van.pose; p.x = x; p.z = z; p.ry = ry; p.v = 0; p.a = 0; p.turn = 0; van.drive(dt || 0, p); },
        setDoors(open) { open = !!open; if (open !== van.doors) { van.doors = open; if (made.setDoors) made.setDoors(open); } },
        // (how dark it is, 0..1, or just on / off)
        setLights(n) { n = n === true ? 1 : !n ? 0 : Math.round(+n * 20) / 20; if (n !== van.lights) { van.lights = n; if (made.setLights) made.setLights(n); } },
        setEngine(on) { on = !!on; if (on !== van.engine) { van.engine = on; if (made.setEngine) made.setEngine(on); } },
        dispose() { van.show(false); if (made.dispose) made.dispose(); },
    };
    return van;
}
