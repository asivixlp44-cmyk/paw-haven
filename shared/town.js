// Paw Haven: where everything stands. Shared by the client (which draws it and walks into it) and the server (which checks that a thing
// was done where it says it was: a bowl is only filled at a bowl).
//
// Studs, x east, z south (north is -z); a facing ry of 0 looks south (+z), Math.PI looks north. The town is a 3 x 3 grid of blocks
// between roads: two roads run north-south at x -75 and 75, two run east-west at z -75 and 75 (each 18 wide with a 6-stud sidewalk on
// either side). Blocks are 120 studs across: -210..-90, -60..60 and 90..210. The south edge (z 225) is the shore: the sea lies beyond.
// Round the outside (between 210 and 225) runs the grassy track of the Clover Run.
//
// The blocks (column by row, from the north-west):
//   Haven Riding Club  Clover Park         Breezy Hill & the Trail Gate
//   Cottage Row (home) Paw Plaza           Market Lane (shops) & the Puppy School
//   Sunny Acres Farm   Seashell Beach      Pinecone Camp
//
// OUT OF TOWN: the Sunny Hills Rescue Center, where the animals wait for a home, stands on its own lot about 250 studs north of the
// town (LOT, CENTER). You get there in your Rescue Van: it waits at the curb in front of your cottage (SPOTS.vanStop), drives itself
// east along the road, north up the x 75 road, out through the town's north gate and up the winding country road (COUNTRY) to the
// center's car park (ROUTES.out), and brings you home again (ROUTES.back). Walking, the town's north gate and the lot's road gate are
// shut (boom barriers): only the vans go through. Between the two, the countryside is scenery (fields, a stream and its bridge, woods).

export const ROAD_W = 18, WALK_W = 6, ROAD_LINES = [-75, 75], TOWN_R = 225, EDGE = 210;
export const BLOCK = [[-210, -90], [-60, 60], [90, 210]];
export const blockCenter = (c) => (BLOCK[c][0] + BLOCK[c][1]) / 2;
export const BLOCK_NAMES = [['Haven Riding Club', 'Clover Park', 'Breezy Hill'], ['Cottage Row', 'Paw Plaza', 'Market Lane'], ['Sunny Acres Farm', 'Seashell Beach', 'Pinecone Camp']];

// ----- where you appear: your front garden, looking north down the path to your Rescue Van at the curb -----
export const SPAWN = { x: -150, z: -36, ry: Math.PI };
export const spawnFor = () => SPAWN;

// ----- the buildings -----
// kind: what it looks like (client/src/world.js). face: the side its front (and door) is on: 'n' -z, 's' +z, 'e' +x, 'w' -x.
// A building is solid, except the ones you walk into: 'home' and 'center' (walls with doorways), 'stables' (open along its front).
// pad: the spot just outside its door.
const B = [];
function bld(id, kind, x, z, w, d, h, face, o) {
    const b = { id, kind, x, z, w, d, h, face, ...(o || {}) };
    const o2 = 3.5;
    b.door = face === 'n' ? { x: x + (b.dx || 0), z: z - d / 2 } : face === 's' ? { x: x + (b.dx || 0), z: z + d / 2 } : face === 'e' ? { x: x + w / 2, z: z + (b.dx || 0) } : { x: x - w / 2, z: z + (b.dx || 0) };
    b.pad = face === 'n' ? { x: b.door.x, z: b.door.z - o2 } : face === 's' ? { x: b.door.x, z: b.door.z + o2 } : face === 'e' ? { x: b.door.x + o2, z: b.door.z } : { x: b.door.x - o2, z: b.door.z };
    B.push(b);
    return b;
}
// Cottage Row: your cottage (walk in: the kitchen corner and the pet room) and the neighbours'
bld('home', 'home', -150, 10, 64, 44, 20, 'n', { wall: 0xf2e6c8, roof: 0xc4553a, trim: 0xffffff, name: 'Your Cottage' });
bld('n1', 'house', -195, 46, 22, 18, 12, 'n', { wall: 0xbfe0e8, roof: 0x4a6a8a, trim: 0xffffff });
bld('n2', 'house', -108, 46, 22, 18, 12, 'e', { wall: 0xf6c8c0, roof: 0x8a4a4a, trim: 0xffffff });
bld('n3', 'house', -108, -36, 24, 22, 12, 'n', { wall: 0xd4e6b8, roof: 0x5a7a4a, trim: 0xffffff });
// Haven Riding Club: the stables along the north of the block (open along their south front: loose boxes, the tack room), the silo, and
// south of them the fenced PADDOCK with its show jumps (ride a Grown pet over them)
bld('stables', 'stables', -150, -190, 64, 22, 14, 's', { wall: 0xb8473a, roof: 0x5a4a44, trim: 0xfff4e2, name: 'Haven Riding Club' });
bld('silo', 'silo', -198, -192, 12, 12, 30, 's', { wall: 0xd8d2c4 });
// OUT OF TOWN: the Sunny Hills Rescue Center (walk in: reception, the waiting room, the counselor's office, the kennel hall)
bld('center', 'center', 0, -508, 112, 80, 20, 's', { wall: 0xf4ead8, roof: 0x3f7a6a, trim: 0xffffff, name: 'Sunny Hills Rescue Center' });
// Clover Park
bld('gazebo', 'gazebo', 48, -198, 16, 16, 12, 's');
// Paw Plaza: the fountain, the bandstand, the Job Board
bld('fountain', 'fountain', 0, 0, 14, 14, 9, 'n');
bld('stage', 'bandstand', 0, 46, 26, 10, 2, 'n');
bld('jobs', 'kiosk', -38, 34, 14, 8, 9, 'n', { name: 'JOB BOARD' });
// Market Lane: four shops in a row, the Puppy School's yard behind them
bld('store', 'shop', 108, -38, 22, 30, 16, 's', { wall: 0xf4c85a, awning: 0xd8483a, name: 'The Treat Jar', mat: 'stucco' });
bld('spa', 'shop', 134, -38, 22, 30, 16, 's', { wall: 0x8ad0e0, awning: 0xffffff, name: 'Splash Spa', mat: 'stucco' });
bld('vet', 'shop', 160, -38, 22, 30, 16, 's', { wall: 0xf4f0e8, awning: 0x3aa87a, name: 'Dr. Fern, Vet', mat: 'stucco' });
bld('cafe', 'shop', 186, -38, 22, 30, 16, 's', { wall: 0xe8a48a, awning: 0x7a4a36, name: 'Biscuit Bakery' });
bld('school', 'kiosk', 150, 48, 14, 8, 9, 'n', { name: 'PUPPY SCHOOL' });
// Sunny Acres Farm
bld('farm', 'barn', -166, 154, 30, 26, 18, 'e', { wall: 0xa8483a, name: 'Sunny Acres' });
bld('coop', 'cabin', -120, 186, 14, 12, 8, 'n', { wall: 0xc8a06a, roof: 0x7a4a36 });
// Seashell Beach: the ice-cream hut, the lighthouse
bld('hut', 'kiosk', -38, 112, 12, 8, 9, 'n', { name: 'ICE CREAM' });
bld('lighthouse', 'lighthouse', 40, 202, 12, 12, 46, 'n', { wall: 0xfaf6ee, trim: 0xd8483a });
// Pinecone Camp
bld('camp', 'cabin', 185, 122, 22, 16, 11, 'w', { wall: 0x8a6440, roof: 0x4a6a4a, name: 'Camp Lodge' });
export const BUILDINGS = B;
export const building = (id) => B.find((b) => b.id === id);

// ----- your cottage's inside: one big room, 62 x 42 (walls 20 high; the doorway 12 wide, 11 high: dh). West half: the wash corner (the bath
// tub) at the front, the living corner, the kitchen corner (the food bowl) at the back; east half: the pet room, where the beds go. The
// door is in the north wall -----
export const HOME = { x0: -182, x1: -118, z0: -12, z1: 32, h: 20, door: [-156, -144], dh: 11 };
export const PET_ROOM = { x0: -145, x1: -123, z0: -6, z1: 27 };
// a bed's place is fine inside the pet room, a little apart from the others
export const BED_GAP = 5;
export const bedOk = (x, z) => x >= PET_ROOM.x0 && x <= PET_ROOM.x1 && z >= PET_ROOM.z0 && z <= PET_ROOM.z1;
export const inHome = (x, z) => x > HOME.x0 && x < HOME.x1 && z > HOME.z0 && z < HOME.z1;

// ----- the Riding Club's paddock: a fenced ring (gates in the middle of its east and south sides) with low show jumps you can hop over
// on a Grown pet (and on foot, with a run-up). JUMPS: [x, z, length, turned (0 along x, 1 along z)] -----
export const PADDOCK = { x0: -196, x1: -104, z0: -168, z1: -100, gate: 10 };
export const JUMPS = [[-178, -150, 10, 1], [-150, -158, 10, 0], [-122, -140, 10, 1], [-150, -118, 10, 0], [-170, -122, 8, 1], [-130, -112, 8, 0]];
export const JUMP_H = 2.6;

// ----- the Rescue Center: its lot and its inside -----
// LOT: the fenced grounds (a lawn, flower beds, a dog-walking meadow behind, the car park with a turning island in front). The country
// road comes in through the gap in its south fence (a boom barrier for walkers).
export const LOT = { x0: -90, x1: 90, z0: -612, z1: -428, gate: [-9, 9], island: { x: 0, z: -448, r: 6 } };
export const inLot = (x, z) => x > LOT.x0 && x < LOT.x1 && z > LOT.z0 && z < LOT.z1;
// CENTER: one building, 112 x 80 (walls 20 high). The front door (14 wide, 11 high: dh) is in the middle of the south wall. Inside:
//   reception (the middle, x -20..20, z -468..-508): the check-in desk across it, a queue rail, plants;
//   the waiting room (west wing, x -56..-20): benches, a toy corner, a water bowl; the counselor's office (east wing, x 20..56): his desk,
//   two chairs, bookshelves; doorways to both wings in the wing walls (x +-20, z -494..-482: 12 wide);
//   the kennel hall (north, z -508..-548), through a door (14 wide) in the middle of the wall at z -508 that stays shut until you're called:
//   six kennels along the north wall (glass-fronted pens 16 wide and 14 deep, three each side of a little alcove with the arrivals
//   board; a name card on each), visitors stand in front of them on a walkway 26 deep.
export const CENTER = {
    x0: -56, x1: 56, z0: -548, z1: -468, h: 20, dh: 11, door: [-7, 7], hallZ: -508, wingX: 20, wingDoor: [-494, -482], kennelDoor: [-7, 7],
    desk: { x0: -14, x1: 14, z0: -498, z1: -495, h: 3.6 }, office: { x0: 30, x1: 46, z0: -503, z1: -499, h: 3 }, pens: { z0: -548, z1: -534 }, alcove: [-7, 7],
};
export const inCenter = (x, z) => x > CENTER.x0 && x < CENTER.x1 && z > CENTER.z0 && z < CENTER.z1;
// the six kennels (the animal stands at [x, z] looking south; you stand at SPOTS['stall' + i])
export const STALLS = [-47, -31, -15, 15, 31, 47].map((x) => ({ x, z: -541 }));
// the people: Juniper at the check-in desk, Basil in the office (he walks you and your new friend out to the van afterwards)
export const KEEPER = { x: 0, z: -501.5, ry: 0, name: 'Juniper' };
export const COUNSELOR = { x: 38, z: -505.8, ry: 0, name: 'Basil' };

// ----- the Rescue Van -----
// The van parks at the curb in front of your cottage (on the road's south lane, facing east) and, at the center, at the drop-off bay
// by the car park's island (facing west). You get out at ARRIVE.*.
export const VAN_HOME = { x: -150, z: -70.5, ry: Math.PI / 2 };
export const VAN_BAY = { x: -24, z: -458, ry: -Math.PI / 2 };
export const ARRIVE = { center: { x: -22, z: -451, ry: Math.PI }, home: { x: -150, z: -62, ry: 0 } };
// how the van drives: top speed (studs/s), the sideways pull it allows in a bend, how hard it speeds up and brakes, its size
export const VAN = { vmax: 21, alat: 11, acc: 5, dec: 6.5, len: 12.5, w: 6.2, h: 7.4 };
// the country road's centre line, from the town's north gate up to the lot's road gate (14 wide: a lane each way)
export const COUNTRY = [[75, -225], [75, -262], [62, -300], [30, -336], [8, -372], [0, -408], [0, -428]];
export const COUNTRY_W = 14;
// the north gate in the town's hedge (the x 75 road goes through it)
export const TOWN_GATE = { x0: 66, x1: 84, z: -225 };

// ----- the spots things happen at: { x, z, y (feet), r (how close counts), care (the care action done here) } -----
const S = {};
const spot = (id, x, z, r, o) => { S[id] = { id, x, z, y: 0, r: r || 4, ...(o || {}) }; };
// Cottage Row
spot('spawn', SPAWN.x, SPAWN.z, 6);
spot('homeDoor', -150, -17, 4.5, { label: 'your cottage' });
spot('homeBowl', -166, 24, 3.2, { label: 'the food bowl', care: 'feed' });
spot('homeTub', -172, -3.5, 3.4, { label: 'the bath tub', care: 'wash' });
spot('petRoom', -134, 10.5, 8, { label: 'the pet room' });
spot('wagonPad', -128, -30, 4, { label: 'your pet wagon' });
spot('vanStop', -150, -63, 5, { label: 'your Rescue Van' });
// Haven Riding Club
spot('stableA', -170, -176, 4, { label: 'the stables' });
spot('stableB', -130, -176, 4, { label: 'the stables' });
spot('tack', -186, -176, 4, { label: 'the tack room' });
spot('paddockGate', -104, -134, 5, { label: 'the paddock' });
// the Sunny Hills Rescue Center (out of town)
spot('vanBay', -16, -458, 5, { label: 'your Rescue Van' });
spot('centerDoor', 0, -464, 5, { label: 'the Rescue Center' });
spot('desk', 0, -491, 6, { label: 'the check-in desk' });
spot('waiting', -38, -488, 12, { label: 'the waiting room' });
spot('office', 38, -495, 5, { label: 'Basil\'s office' });
STALLS.forEach((s, i) => spot('stall' + i, s.x, -529, 4.5, { label: 'kennel ' + (i + 1), stall: i }));
// Clover Park
spot('partyRing', 0, -150, 14, { label: 'the Zoomies ring' });
spot('parkPicnic', 26, -104, 4, { label: 'the picnic bowls', care: 'feed' });
spot('parkBlanket', -32, -104, 4, { label: 'the nap blanket', care: 'nap' });
spot('pond', -16, -178, 5, { label: 'the duck pond' });
// Paw Plaza
spot('plaza', 0, -20, 6, { label: 'Paw Plaza' });
spot('jobBoard', -38, 26, 5, { label: 'the Job Board' });
spot('snackCart', 32, 24, 4, { label: 'the snack cart', care: 'feed' });
// Market Lane
spot('storeDoor', building('store').pad.x, building('store').pad.z, 4.5, { label: 'The Treat Jar' });
spot('spaDoor', building('spa').pad.x, building('spa').pad.z, 4.5, { label: 'the Splash Spa', care: 'wash' });
spot('vetDoor', building('vet').pad.x, building('vet').pad.z, 4.5, { label: 'the vet', care: 'vet' });
spot('cafeDoor', building('cafe').pad.x, building('cafe').pad.z, 4.5, { label: 'Biscuit Bakery', care: 'feed' });
spot('training', 150, 34, 6, { label: 'the Puppy School' });
// Breezy Hill and the Trail Gate
spot('trailGate', 124, -98, 7, { label: 'the Trail Gate' });
spot('hilltop', 160, -160, 6, { label: 'the top of Breezy Hill', y: 20 });
// Sunny Acres Farm
spot('farmGate', -136, 128, 5, { label: 'Sunny Acres Farm' });
spot('coop', -120, 176, 4.5, { label: 'the chicken coop' });
spot('orchard', -184, 116, 6, { label: 'the orchard' });
// Seashell Beach
spot('pier', 0, 208, 5, { label: 'the end of the pier', y: 1.2 });
spot('beachHut', -38, 104, 4.5, { label: 'the ice-cream hut' });
// Pinecone Camp
spot('campfire', 150, 150, 6, { label: 'the campfire' });
spot('campBlanket', 136, 164, 4, { label: 'the camp hammock', care: 'nap' });
export const SPOTS = S;
// the stations for a care action ('feed' | 'wash' | 'nap' | 'vet'), nearest first from (x, z)
export function careSpots(kind, x, z) {
    const L = Object.values(S).filter((s) => s.care === kind);
    if (x !== undefined) L.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    return L;
}

// ----- courses: rings to go through in order -----
export const COURSES = {
    // walkies round Clover Park
    parkWalk: [[-40, -108], [-46, -150], [-24, -196], [24, -196], [46, -150], [38, -110]],
    // the Clover Run: from the Trail Gate, right round the edge of town and back (ridden; the last ring is the finish line)
    cloverRun: [[160, -98], [214, -98], [214, -20], [214, 60], [214, 140], [150, 214], [75, 214], [0, 134], [-75, 214], [-150, 214], [-214, 140], [-214, 60],
        [-214, -20], [-214, -100], [-214, -214], [-112, -214], [-75, -150], [0, -214], [75, -150], [124, -98]],
};
// the Clover Run as it's drawn on the ground (a dirt track with little flags): through every ring in order, round the north-west corner
// behind the Riding Club
export const TRAIL = [[124, -98], [160, -98], [214, -98], [214, -20], [214, 60], [214, 140], [150, 214], [75, 214], [0, 134], [-75, 214], [-150, 214], [-214, 140],
    [-214, 60], [-214, -20], [-214, -100], [-214, -200], [-200, -214], [-112, -214], [-75, -150], [0, -214], [75, -150], [124, -98]];
export const RING_R = 7;
export function courseLen(id, from) {
    const c = COURSES[id]; let n = 0, px = from ? from[0] : c[0][0], pz = from ? from[1] : c[0][1];
    for (const [x, z] of c) { n += Math.hypot(x - px, z - pz); px = x; pz = z; }
    return n;
}
// the Clover Run's length from the gate (the server won't believe a time faster than this at top speed)
export const RUN_LEN = courseLen('cloverRun', [124, -98]);

// ----- the van's two drives, worked out once and the same on every screen and on the server -----
// A route is a line through its points made smooth (a centripetal Catmull-Rom curve, sampled every ~1.5 studs), driven the way a careful
// driver would: from a standstill, up to VAN.vmax on the straights, slowing for each bend so the sideways pull stays under VAN.alat,
// braking to a stop at the end. vanPose(dir, secs) says where the van is that many seconds after it set off; ROUTES[dir].total is how
// long the drive takes (the server ends a trip then). Everyone sees everyone's van from the trip's start time alone (players[].trip).
// Lanes: traffic keeps right; the in-town roads' lanes are 4.5 off their middle, the country road's 3.5.
const rightOf = (pts, off) => pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - dz / l * off, p[1] + dx / l * off];
});
const COUNTRY_N = rightOf(COUNTRY, COUNTRY_W / 4), COUNTRY_S = rightOf(COUNTRY.slice().reverse(), COUNTRY_W / 4);
const OUT_PTS = [
    [VAN_HOME.x, VAN_HOME.z], [-120, -70.5], [40, -70.5], [64, -70.5], [74, -74], [79.5, -84], [79.5, -120], [79.5, -200],
    ...COUNTRY_N.slice(0, -1), [3.5, -434], [9, -440], [13, -447], [11, -454], [3, -459], [-10, -459.5], [VAN_BAY.x, VAN_BAY.z],
];
const BACK_PTS = [
    [VAN_BAY.x, VAN_BAY.z], [-32, -458], [-39, -454], [-41, -446], [-34, -440.5], [-22, -438], [-11, -437], [-4.5, -433], [-3.5, -426], ...COUNTRY_S.slice(1),
    [70.5, -200], [70.5, -100], [70.5, -88], [66, -81], [56, -79.5], [-100, -79.5], [-180, -79.5], [-190, -82.5], [-198, -84], [-204.4, -81.4], [-207, -75], [-204.4, -68.6],
    [-198, -66], [-190, -67.5], [-176, -70.5], [VAN_HOME.x, VAN_HOME.z],
];
// the turning circle at the west end of the z -75 road, where the van comes about to pull up at your curb (paved, a little wider than the road)
export const TURN_BULB = { x: -198, z: -75, r: 15 };
function centripetal(p0, p1, p2, p3, n, out) {
    const d = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const L = (a, b, ta, tb, t) => [a[0] * (tb - t) / (tb - ta) + b[0] * (t - ta) / (tb - ta), a[1] * (tb - t) / (tb - ta) + b[1] * (t - ta) / (tb - ta)];
    for (let j = 0; j < n; j++) {
        const t = t1 + (t2 - t1) * j / n;
        const A1 = L(p0, p1, 0, t1, t), A2 = L(p1, p2, t1, t2, t), A3 = L(p2, p3, t2, t3, t);
        out.push(L(L(A1, A2, 0, t2, t), L(A2, A3, t1, t3, t), t1, t2, t));
    }
}
// (exported for the client's other drivers, e.g. the townsfolk's cars: any list of [x, z] points; o: { vmax, alat, acc, dec } to drive it
// differently from the van)
export function buildRoute(pts, o) {
    const D = { ...VAN, ...(o || {}) };
    const P = [[2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]], ...pts, [2 * pts[pts.length - 1][0] - pts[pts.length - 2][0], 2 * pts[pts.length - 1][1] - pts[pts.length - 2][1]]];
    const xs = [];
    for (let i = 1; i < P.length - 2; i++) centripetal(P[i - 1], P[i], P[i + 1], P[i + 2], Math.max(2, Math.ceil(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) / 1.5)), xs);
    xs.push(pts[pts.length - 1].slice());
    const n = xs.length, s = new Float64Array(n), v = new Float64Array(n), t = new Float64Array(n), ry = new Float64Array(n), k = new Float64Array(n);
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(xs[i][0] - xs[i - 1][0], xs[i][1] - xs[i - 1][1]);
    for (let i = 0; i < n; i++) {
        const a = xs[Math.max(0, i - 1)], b = xs[Math.min(n - 1, i + 1)];
        ry[i] = Math.atan2(b[0] - a[0], b[1] - a[1]);
    }
    // how sharply it bends at each point (signed: + turning left), from the change of heading over the distance
    for (let i = 1; i < n - 1; i++) { let da = ry[i + 1] - ry[i - 1]; da = Math.atan2(Math.sin(da), Math.cos(da)); k[i] = da / Math.max(0.5, s[i + 1] - s[i - 1]); }
    // the speed a careful driver can carry at each point, then up to it from a standstill and down to a stop at the end
    for (let i = 0; i < n; i++) v[i] = Math.min(D.vmax, Math.sqrt(D.alat / Math.max(1e-4, Math.abs(k[i]))));
    v[0] = 0; v[n - 1] = 0;
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * D.acc * (s[i] - s[i - 1])));
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * D.dec * (s[i + 1] - s[i])));
    for (let i = 1; i < n; i++) t[i] = t[i - 1] + (s[i] - s[i - 1]) / Math.max(0.6, (v[i - 1] + v[i]) / 2);
    return { pts: xs, s, v, t, ry, k, n, len: s[n - 1], total: t[n - 1] };
}
export const ROUTES = { out: buildRoute(OUT_PTS), back: buildRoute(BACK_PTS) };
// where the van is secs after it set off: { x, z, ry (heading), v (speed), a (speeding up +, braking -), turn (sideways pull, + left),
// k (0..1 along the drive), done }. Pass out to reuse an object (no allocation in the frame loop).
export const vanPose = (dir, secs, out) => routePose(ROUTES[dir] || ROUTES.out, secs, out);
// the same for any route from buildRoute
export function routePose(R, secs, out) {
    const o = out || {}, T = R.t, n = R.n;
    const tt = Math.max(0, Math.min(R.total, secs || 0));
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= tt) lo = m; else hi = m; }
    const f = T[hi] > T[lo] ? (tt - T[lo]) / (T[hi] - T[lo]) : 0, A = R.pts[lo], B = R.pts[hi];
    let dr = R.ry[hi] - R.ry[lo]; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    o.x = A[0] + (B[0] - A[0]) * f; o.z = A[1] + (B[1] - A[1]) * f; o.ry = R.ry[lo] + dr * f;
    o.v = R.v[lo] + (R.v[hi] - R.v[lo]) * f;
    o.a = T[hi] > T[lo] ? (R.v[hi] - R.v[lo]) / (T[hi] - T[lo]) : 0;
    o.turn = o.v * o.v * (R.k[lo] + (R.k[hi] - R.k[lo]) * f);
    o.k = R.total ? tt / R.total : 1; o.done = tt >= R.total;
    return o;
}

// ----- the hidden things: [x, y, z] -----
export const PAWS = [
    [160, 20, -160], [0, 1.2, 220], [-150, 0, -202], [54, 0, 188], [0, 2, 46], [-198, 0, 132], [198, 0, 198], [150, 0, -60], [-178, 0, -52], [48, 1, -198],
];
export const TOYS = [
    [-150, 0, 25], [-184, 0, -150], [-44, 0, -188], [30, 0, 128], [121, 0, -16], [-106, 0, 198], [104, 0, -116], [-54, 0, 40],
];
export const CHICKS = [
    [-140, 0, 148], [-202, 0, 100], [-98, 0, 60], [58, 0, -207], [-54, 0, 114], [122, 0, 200],
];
export const HUNT_POS = { paws: PAWS, toys: TOYS, chicks: CHICKS };

// ----- Breezy Hill: a grassy mound you can walk (and ride) up; flat on top -----
export const HILL = { top: { x: 160, y: 20, z: -160 }, h: 20, r0: 8, r1: 46 };
export function hillY(x, z) {
    const d = Math.hypot(x - HILL.top.x, z - HILL.top.z);
    if (d < HILL.r0) return HILL.h;
    if (d > HILL.r1) return 0;
    const k = (d - HILL.r0) / (HILL.r1 - HILL.r0);
    return HILL.h * (1 - k * k * (3 - 2 * k));
}

// ----- the beach, the pier, the pond -----
export const BEACH = { x0: -60, x1: 60, z0: 92, z1: TOWN_R };
export const PIER = { x: 0, z0: 168, z1: 223, w: 8, h: 1.2 };
// (d: how deep its dish is in the middle, y: where its water lies)
export const POND = { x: -16, z: -178, r: 11, d: 0.75, y: -0.15 };

// ----- the lie of the land: what feet stand on (the client draws exactly this). Breezy Hill up; the pond's dish and the shore's shallows a
// little down: you wade. The sea lies at SEA_Y, so the sand goes under it about 10 studs out in the cove in front of Seashell Beach (the
// pier stands in the water from there) and in the last few studs before the town's edge all along the south -----
export const SEA_Y = -0.3;
const smooth = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
// how far the sand lies below 0 at (x, z)
export function shoreDepth(x, z) {
    if (z <= 188) return 0;
    const ax = Math.abs(x), d1 = 1.1 * smooth((z - 218) / 9), d2 = ax < 58 ? 1.7 * smooth((z - 188) / 40) * (1 - smooth((ax - 38) / 20)) : 0;
    return Math.max(d1, d2);
}
export function groundY(x, z) {
    const h = hillY(x, z);
    if (h > 0) return h;
    if (z > 188) return -shoreDepth(x, z);
    const dp = Math.hypot(x - POND.x, z - POND.z);
    return dp < POND.r ? -POND.d * smooth((POND.r - dp) / 4) : 0;
}

// ----- jobs: the points a shift sends you to -----
export const JOB_POINTS = {
    // walkies: markers in Clover Park
    walk: [[-44, -106], [-48, -140], [-44, -198], [0, -200], [28, -204], [50, -140], [44, -106], [0, -122]],
    // the doors parcels go to
    doors: [[-195, 33], [-93, 46], [-108, -51], [-150, -17], [170, 122], [-38, 104], [-120, 176], [40, 192], [-147, 154]],
    // the trail's lookouts
    trail: [[214, -60], [214, 100], [112, 214], [-112, 214], [-214, 100], [-214, -60], [-112, -214], [0, -214], [160, -98]],
};
export const JOB_R = 6;

// ----- treat baskets: every couple of minutes a few float down about town (the first to reach one gets it) -----
export const DROPS = [
    [-150, -75], [-30, -75], [30, -75], [150, -75], [-150, 75], [-30, 75], [30, 75], [150, 75],
    [-75, -150], [-75, -30], [-75, 30], [-75, 150], [75, -150], [75, -30], [75, 30], [75, 150],
    [0, -112], [-50, -168], [50, -128], [-30, -34], [34, -34], [0, 28], [110, 10], [190, 20],
    [150, 100], [190, 180], [112, 176], [-196, 78], [-110, 110], [-150, 204], [-30, 150], [34, 140],
    [-201, -110], [-99, -112], [110, -126], [200, -110], [-200, -10], [-110, 10], [204, -60], [-22, 178],
];

// ----- solids: the boxes you can't walk through { min: [x, y, z], max: [x, y, z] } -----
// (the furniture and the small things are added by the client next to where it draws them: client/src/world.js solid())
function box(list, x0, y0, z0, x1, y1, z1, o) { list.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], ...(o || {}) }); }
export function townSolids() {
    const L = [];
    for (const b of B) {
        const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
        if (b.kind === 'home') {
            const H = HOME, t = 1;
            box(L, H.x0, 0, H.z0 - t, H.door[0], H.h, H.z0 + t); box(L, H.door[1], 0, H.z0 - t, H.x1, H.h, H.z0 + t);
            box(L, H.door[0], H.dh, H.z0 - t, H.door[1], H.h, H.z0 + t);
            box(L, H.x0 - t, 0, H.z0, H.x0 + t, H.h, H.z1); box(L, H.x1 - t, 0, H.z0, H.x1 + t, H.h, H.z1); box(L, H.x0, 0, H.z1 - t, H.x1, H.h, H.z1 + t);
            box(L, H.x0, H.h, H.z0, H.x1, H.h + 1, H.z1);
            continue;
        }
        if (b.kind === 'stables') {
            // three walls and a roof, open along the south front; the loose boxes' half doors keep you out of them
            const t = 1;
            box(L, x0, 0, z0, x1, b.h, z0 + t); box(L, x0, 0, z0, x0 + t, b.h, z1); box(L, x1 - t, 0, z0, x1, b.h, z1);
            box(L, x0, b.h, z0, x1, b.h + 1, z1);
            box(L, x0, 0, z0 + 9, x1, 2.6, z0 + 9.4, { noStep: true });
            continue;
        }
        if (b.kind === 'center') {
            // the walls with their doorways (the kennel hall's door is drawn shut by the client until you're called: world.js), the desk,
            // the office desk, the kennels' glass fronts
            const C = CENTER, t = 1;
            box(L, C.x0, 0, C.z1 - t, C.door[0], C.h, C.z1); box(L, C.door[1], 0, C.z1 - t, C.x1, C.h, C.z1); box(L, C.door[0], C.dh, C.z1 - t, C.door[1], C.h, C.z1);
            box(L, C.x0, 0, C.z0, C.x0 + t, C.h, C.z1); box(L, C.x1 - t, 0, C.z0, C.x1, C.h, C.z1); box(L, C.x0, 0, C.z0, C.x1, C.h, C.z0 + t);
            box(L, C.x0, C.h, C.z0, C.x1, C.h + 1, C.z1);
            box(L, C.x0, 0, C.hallZ - 0.5, C.kennelDoor[0], C.h, C.hallZ + 0.5); box(L, C.kennelDoor[1], 0, C.hallZ - 0.5, C.x1, C.h, C.hallZ + 0.5);
            box(L, C.kennelDoor[0], C.dh, C.hallZ - 0.5, C.kennelDoor[1], C.h, C.hallZ + 0.5);
            for (const sx of [-1, 1]) {
                const wx = sx * C.wingX;
                box(L, wx - 0.5, 0, C.hallZ, wx + 0.5, C.h, C.wingDoor[0]); box(L, wx - 0.5, 0, C.wingDoor[1], wx + 0.5, C.h, C.z1);
                box(L, wx - 0.5, C.dh, C.wingDoor[0], wx + 0.5, C.h, C.wingDoor[1]);
            }
            const D = C.desk, O = C.office;
            box(L, D.x0, 0, D.z0, D.x1, D.h, D.z1); box(L, O.x0, 0, O.z0, O.x1, O.h, O.z1);
            box(L, C.x0, 0, C.pens.z1 - 0.3, C.alcove[0], 4.5, C.pens.z1 + 0.3); box(L, C.alcove[1], 0, C.pens.z1 - 0.3, C.x1, 4.5, C.pens.z1 + 0.3);
            continue;
        }
        if (b.kind === 'gazebo') { for (const px of [x0 + 1, x1 - 1]) for (const pz of [z0 + 1, z1 - 1]) box(L, px - 0.6, 0, pz - 0.6, px + 0.6, b.h, pz + 0.6); box(L, x0, 0.6, z0, x1, 1, z1); box(L, x0, b.h - 1, z0, x1, b.h + 3, z1); continue; }
        if (b.kind === 'fountain') { box(L, x0, 0, z0, x1, 2.2, z1, { noStep: true }); box(L, b.x - 2, 0, b.z - 2, b.x + 2, b.h, b.z + 2); continue; }
        box(L, x0, 0, z0, x1, b.h, z1);
    }
    // the pier: a low deck you step up onto
    box(L, PIER.x - PIER.w / 2, 0, PIER.z0, PIER.x + PIER.w / 2, PIER.h, PIER.z1);
    // the paddock's fence (gates in the middle of its east and south sides) and its jumps
    const PD = PADDOCK, g = PD.gate / 2, mx = (PD.x0 + PD.x1) / 2, mz = (PD.z0 + PD.z1) / 2, F = { noStep: true };
    box(L, PD.x0, 0, PD.z0 - 0.3, PD.x1, 2.4, PD.z0 + 0.3, F); box(L, PD.x0 - 0.3, 0, PD.z0, PD.x0 + 0.3, 2.4, PD.z1, F);
    box(L, PD.x0, 0, PD.z1 - 0.3, mx - g, 2.4, PD.z1 + 0.3, F); box(L, mx + g, 0, PD.z1 - 0.3, PD.x1, 2.4, PD.z1 + 0.3, F);
    box(L, PD.x1 - 0.3, 0, PD.z0, PD.x1 + 0.3, 2.4, mz - g, F); box(L, PD.x1 - 0.3, 0, mz + g, PD.x1 + 0.3, 2.4, PD.z1, F);
    for (const [x, z, len, along] of JUMPS) box(L, x - (along ? 0.3 : len / 2), 0, z - (along ? len / 2 : 0.3), x + (along ? 0.3 : len / 2), JUMP_H, z + (along ? len / 2 : 0.3), F);
    // the north gate (shut to walkers: a boom barrier across the road) and the town's edge (the hedges; along the south, the shore)
    box(L, TOWN_GATE.x0, 0, TOWN_GATE.z - 4, TOWN_GATE.x1, 30, TOWN_GATE.z, { gate: 1 });
    box(L, -TOWN_R - 4, 0, -TOWN_R - 4, TOWN_R + 4, 30, -TOWN_R, { edge: 1 });
    box(L, -TOWN_R - 4, 0, TOWN_R, TOWN_R + 4, 30, TOWN_R + 4, { edge: 1 });
    box(L, -TOWN_R - 4, 0, -TOWN_R, -TOWN_R, 30, TOWN_R, { edge: 1 });
    box(L, TOWN_R, 0, -TOWN_R, TOWN_R + 4, 30, TOWN_R, { edge: 1 });
    // the Rescue Center's lot: its fence all round, a gap for the road in the south side (shut to walkers: the boom barrier)
    const Lt = LOT;
    box(L, Lt.x0 - 1, 0, Lt.z0 - 1, Lt.x1 + 1, 30, Lt.z0, { edge: 1 }); box(L, Lt.x0 - 1, 0, Lt.z0, Lt.x0, 30, Lt.z1, { edge: 1 }); box(L, Lt.x1, 0, Lt.z0, Lt.x1 + 1, 30, Lt.z1, { edge: 1 });
    box(L, Lt.x0 - 1, 0, Lt.z1, Lt.gate[0], 30, Lt.z1 + 1, { edge: 1 }); box(L, Lt.gate[1], 0, Lt.z1, Lt.x1 + 1, 30, Lt.z1 + 1, { edge: 1 });
    box(L, Lt.gate[0], 0, Lt.z1, Lt.gate[1], 30, Lt.z1 + 1, { gate: 1 });
    return L;
}

// ----- the server's checks -----
const SLACK = 14; // a player's position on the server lags their own screen by up to a few hundred ms
export const near = (x, z, tx, tz, r) => (x - tx) * (x - tx) + (z - tz) * (z - tz) <= (r + SLACK) * (r + SLACK);
export const nearSpot = (id, x, z) => { const s = S[id]; return !!s && near(x, z, s.x, s.z, s.r); };
// is (x, z) in the town (inTown), or anywhere a player can be on foot (inWorld: the town or the Rescue Center's lot)
export const inTown = (x, z) => Math.abs(x) < TOWN_R + 2 && Math.abs(z) < TOWN_R + 2;
export const inWorld = (x, z) => inTown(x, z) || inLot(x, z);
