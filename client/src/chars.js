// A character on screen: you, or someone else in town. The Bloxity avatar (the top games' run / jump / land animation, the game's own
// poses: astride a pet, pedalling the wagon, down beside a pet for a cuddle...), squash and stretch, the name tag with your title, the
// pet wagon under you, what's in your hands, your trail. Everyone is a grown-up of the same height. The pets themselves are pets.js:
// main.js keeps the one at each character's side and hands this its seat when it's ridden.
import { T, V3, scene, billboard, buildRig, animRig, airPose, lerpAngle } from './engine.js';
import { createAvatar, unpackAvatar, characterIdOf } from './avatar.js';
import * as FX from './fx.js';
import { TRAILS } from '../../shared/config.js';
import { makeVehicle, makeHeld, SEATS } from './props.js';

const PIVOT = 2.6;
const KIT = { shirt: 0x2a8aff, shorts: 0x26263e, socks: 0xffffff, hair: 0x3a2618, skin: 0xf2c9a0 };
const LABEL_Y = 7.7;
// a name tag: their title (Pet Raiser, Lv 4 Carer...) in gold over their name
export const nameLines = (name, title, color) => [
    { t: title || ' ', c: '#ffe9a8', s: '#3a2a14', px: 34 },
    { t: name || ' ', c: color || '#ffffff', s: '#10203a', px: 52 },
];

// Avatars are built one a frame at most; main.js pumps the queue every frame
const avQueue = [];
let avBusy = false;
export function pumpAvatars() {
    if (avBusy || !avQueue.length) return;
    const job = avQueue.shift();
    if (job.char.dead) return;
    avBusy = true;
    createAvatar(job.data).then((a) => { avBusy = false; job.done(a); }, () => { avBusy = false; job.done(null); });
}
export const avatarsPending = () => avQueue.length + (avBusy ? 1 : 0);

const BLOX_ST = { moving: false, air: false, vy: 0, speed: 0, hspeed: 0, jump: false, airJump: false, t: 0, sprint: false, pose: null, ride: false, steer: 0, splay: 0.45 };
export class Char {
    // o: { name, title, labelW, noLabel }
    constructor(o) {
        o = o || {};
        this.root = new T.Group();
        // turned about its own axis first (facing), then tilted (st.tilt) and rolled (st.roll: + leans to its right)
        this.root.rotation.order = 'YXZ';
        this.sq = new T.Group();                         // squash and stretch round the feet; lifted onto a seat
        this.root.add(this.sq);
        const pivot = new T.Group(); pivot.position.y = PIVOT; this.sq.add(pivot);
        const body = buildRig(o.kit || KIT); body.position.y = -PIVOT; pivot.add(body);
        this.body = body; this.pivot = pivot;
        scene.add(this.root);
        this.blox = null; this.av = null; this.loading = false; this.dead = false;
        this.labelKey = '';
        this.labelW = o.labelW || 5.6; this.labelK = 1;
        this.label = o.noLabel ? null : billboard(nameLines(o.name, o.title), this.labelW, 512, new V3(0, LABEL_Y, 0), this.root);
        if (this.label) this.label.renderOrder = 9;
        this.trail = null; this.trailIdx = -1;
        this.squashV = 0; this.squashX = 0; this.phase = 0;
        this.mount = ''; this.veh = null; this.seat = null;
        this.heldKind = ''; this.held = null;
        this.feet = new V3();
    }
    setLabel(name, title, color) {
        if (!this.label) return;
        const k = name + '|' + (title || '') + '|' + (color || '');
        if (k === this.labelKey) return;
        this.labelKey = k;
        this.label.userData.set(nameLines(name, title, color));
        this.labelK = 1;
        const im = this.label.material.map.image;
        this.label.scale.set(this.labelW, this.labelW * im.height / im.width, 1);
    }
    // d: how far from the camera. Close up, a tag keeps to the size it has at 30 studs
    fitLabel(d) { this.labelScale(d < 30 ? Math.max(0.3, d / 30) : 1); }
    // the tag at k times its size (yours: the camera is nearer indoors, and a tag the same size in the world would loom over you)
    labelScale(k) {
        if (!this.label || Math.abs(k - this.labelK) < 0.03) return;
        this.labelK = k;
        const im = this.label.material.map.image, w = this.labelW * k;
        this.label.scale.set(w, w * im.height / im.width, 1);
    }
    // what they're on: '' on foot, 'wagon' (the pet wagon's model under them, sat on its seat, pedalling), 'pet' (astride a pet:
    // seat is that pet's own seat object (pets.js pet.seat: y, z, dy, bob), read every frame as the pet gallops), 'van' (at the wheel
    // of a Rescue Van: seat is the van's driver's seat { x, z, dy, pose }; the van itself is drawn by whoever keeps it, van.js)
    setMount(kind, seat) {
        kind = kind || '';
        const own = kind === 'pet' || kind === 'van';
        if (kind === this.mount && (!own || seat === this.seat)) return;
        this.mount = kind;
        if (this.veh) { this.root.remove(this.veh); this.veh = null; }
        if (kind === 'wagon') { this.veh = makeVehicle('wagon'); this.root.add(this.veh); this.seat = SEATS.wagon; }
        else if (own && seat) this.seat = seat;
        else { this.seat = null; this.mount = ''; }
        if (!this.seat) this.sq.position.set(0, 0, 0);
    }
    // what's in their hands ('' nothing): the fetch ball, a job's parcel
    setHeld(kind) {
        kind = kind || '';
        if (kind === this.heldKind) return;
        this.heldKind = kind;
        if (this.held) { this.sq.remove(this.held); this.held = null; }
        const m = kind ? makeHeld(kind) : null;
        if (m) { m.position.set(-1.35, 3.1, 1.25); this.sq.add(m); this.held = m; }
    }
    // a packed avatar (someone else's), or an avatar object made already (yours)
    setAvatar(packed) {
        if (packed === this.av && (this.blox || this.loading)) return;
        this.av = packed;
        const data = packed ? unpackAvatar(packed) : null;
        if (this.blox && this.blox.charId !== characterIdOf(data)) { if (!this.loading) { this.blox.dispose(); this.blox = null; } }
        if (this.blox) { this.blox.setProportions(data && data.proportions); this.blox.setEquipped(data || {}); return; }
        if (this.loading) return;
        this.loading = true;
        avQueue.push({ char: this, data, done: (a) => {
            this.loading = false;
            if (!a) return;
            if (this.dead) { a.dispose(); return; }
            this.wear(a);
            if (this.av !== packed) this.setAvatar(this.av);
        } });
    }
    wear(a) {
        if (this.blox && this.blox !== a) this.blox.dispose();
        this.blox = a;
        for (const c of [...this.body.children]) if (c !== a.root) this.body.remove(c);
        this.body.add(a.root);
    }
    setTrail(i) {
        if (i === this.trailIdx) return;
        this.trailIdx = i;
        const T0 = TRAILS[i];
        if (!T0 || T0.id === 'none') { if (this.trail) { this.trail.dispose(); this.trail = null; } return; }
        if (!this.trail) this.trail = FX.makeTrail(T0.c1);
        this.trail.setColor(T0.c1, !!T0.rainbow);
        this.trail.width = 0.5;
    }
    stretch(k) { this.squashV = -0.22 * Math.min(1, k); this.squashX = 0; }
    squash(k) { this.squashV = 0.32 * Math.min(1.5, k); this.squashX = 0; }
    // st: { x, y, z, ry, snapRy, air, moving, speed, vy, jump, sprint, pose, far, steer, tilt, roll, splay }
    update(dt, t, st) {
        const r = this.root, q = BLOX_ST, seat = this.seat;
        r.position.set(st.x, st.y, st.z);
        if (st.ry !== undefined) r.rotation.y = st.snapRy || seat ? st.ry : lerpAngle(r.rotation.y, st.ry, 1 - Math.exp(-dt * 14));
        r.rotation.x = st.tilt || 0; r.rotation.z = st.roll || 0;
        this.squashX += (-this.squashV * 180 - this.squashX * 16) * dt;
        this.squashV += this.squashX * dt;
        const s = Math.max(-0.35, Math.min(0.45, this.squashV));
        this.sq.scale.set(1 + s * 0.55, 1 - s, 1 + s * 0.55);
        // on a seat: lifted onto it (a pet's back bobs with its stride), astride or sat with the legs out in front
        let pose = st.pose || null, ride = false;
        if (seat) {
            this.sq.position.set(seat.x || 0, seat.dy + (seat.bob || 0), seat.z || 0);
            if (!pose) { if (seat.pose === 'ride') ride = true; else pose = seat.pose || null; }
        }
        if (this.label) { const ly = LABEL_Y + (seat ? seat.dy : 0); if (this.label.position.y !== ly) this.label.position.y = ly; }
        if (this.veh) this.veh.userData.roll(dt, st.speed || 0);
        const moving = st.moving && !st.air && !seat;
        this.phase += dt * (moving ? Math.min(18, 4 + (st.speed || 0) * 0.3) : 0);
        this.skip = st.far ? !this.skip : false;
        this.animDt = (this.animDt || 0) + dt;
        if (this.blox) {
            this.blox.setFar(!!st.far);
            if (!this.skip) {
                q.moving = seat ? !!st.moving : moving; q.air = st.air && !seat; q.vy = st.vy; q.speed = seat ? 0 : st.speed; q.hspeed = q.speed; q.jump = st.jump && !seat; q.airJump = false;
                q.t = t; q.sprint = st.sprint; q.pose = pose; q.ride = ride; q.steer = st.steer || 0; q.splay = st.splay ?? 0.45;
                this.blox.update(this.animDt, q); this.animDt = 0;
            }
        } else if (pose || ride) animRig(this.body, 0, 0); else if (st.air) airPose(this.body); else if (moving) animRig(this.body, this.phase, 0.85); else animRig(this.body, 0, 0);
        this.feet.set(st.x, st.y, st.z);
        if (this.held) { this.held.visible = !st.far && !seat && !pose; this.held.position.y = 3.1 + (moving ? Math.abs(Math.sin(this.phase)) * 0.15 : 0); }
        if (this.trail) { FX.tmpV.set(st.x, st.y + 1.6, st.z); this.trail.update(FX.tmpV, (!!st.air || ((st.moving || seat) && (st.speed || 0) > 6)) && !st.far, dt, t); }
    }
    setVisible(on) {
        if (on === this.shown) return;
        this.shown = on;
        this.root.visible = on;
        if (on && !this.root.parent && !this.dead) scene.add(this.root); else if (!on && this.root.parent) scene.remove(this.root);
        if (this.trail && !on) this.trail.reset();
    }
    dispose() {
        this.dead = true;
        if (this.blox) this.blox.dispose();
        scene.remove(this.root);
        if (this.label && this.label.userData.ownTex) this.label.material.map.dispose();
        if (this.trail) this.trail.dispose();
    }
}
