import { schema, t } from '@colyseus/schema';

// Public, synced to every client: the server's clock, the treat baskets, the Rescue Center's slot, the Zoomies and everyone in town.
// Private progress (coins, gems, your pets and their needs, the task you're on, what you own...) goes only to its owner in "profile".
// Positions carry a server-time stamp (t): other clients smooth them on that timeline.
export const PlayerState = schema({
    name: t.string().default(''),
    pid: t.uint8().default(0),
    bx: t.string().default(''),      // their Boxity account id (chat bubbles find them by it); '' for a guest
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    ry: t.float32().default(0),
    t: t.float64().default(0),       // when they were there (server ms)
    anim: t.uint8().default(0),      // 0 idle, 1 walking, 2 in the air, 3 posed (riding, a care action's pose, a job's)
    pose: t.string().default(''),    // the pose (anim 3): 'ride', 'work', 'wave', 'cheer'...
    spd: t.float32().default(0),     // how fast they're going (their legs, or their pet's, keep pace)
    veh: t.string().default(''),     // '' on foot, 'pet' riding the pet at their side, 'wagon' in the pet wagon, 'van' on a drive (set by the server)
    trip: t.string().default(''),    // the drive they're on in their Rescue Van: 'out:<server ms it set off>' | 'back:<ms>' ('' none): town.js vanPose
    pet: t.string().default(''),     // the pet at their side, packed: sp|stage|name|acc|mood|bond ('' for none): config.js packPet
    title: t.string().default(''),
    lvl: t.uint8().default(1),       // their carer level
    trail: t.uint8().default(0),     // TRAILS index
    tool: t.string().default(''),    // what's in their hands (the fetch ball)
    item: t.string().default(''),    // what they're carrying for a job (a parcel)
    job: t.string().default(''),     // the job they're on a shift of
    av: t.string().default(''),      // packed Bloxity avatar (equipped ids + proportions)
}, 'PlayerState');

export const GameState = schema({
    now: t.float64().default(0),     // the server's clock, every patch (the time of day comes from it)
    players: t.map(PlayerState),
    drops: t.string().default(''),   // the treat baskets about town: "seq:i,i,i" (DROPS indices)
    dropEnd: t.float64().default(0), // when they go
    barn: t.uint32().default(0),     // the Rescue Center's slot number (config.js barnStock(slot): the six kennels, the same for everyone)
    partyAt: t.float64().default(0), // when the next Zoomies starts (ms)
    partyEnd: t.float64().default(0), // when the one that's on ends (ms); 0 when none is
}, 'GameState');
