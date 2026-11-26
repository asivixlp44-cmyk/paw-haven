// Paw Haven 🐾 Raise & Ride: the game's data and formulas, shared by the client (what it shows) and the server (what it pays and allows).
//
// THE GAME. You've just moved to Paw Haven, a sunny seaside town. Your Rescue Van waits at the curb: get in and it drives you through
// town and out along the country road to the Sunny Hills Rescue Center (shared/town.js ROUTES). There you check in at the desk (Juniper
// asks three friendly questions), wait to be called, meet the new arrivals in the kennels (new animals every 10 minutes, the same six
// for everyone), make friends with one, answer Basil's adoption interview (good answers give your pet a head start), get your
// certificate, load your new friend into the van and drive home, where you put its bed down and give it a name. A drive can be skipped
// for a rewarded ad or a few Gems. A pet has four needs (food, fun, clean, rest):
// keep them up at the care stations round town (food bowls, bath tubs, its own bed, the vet when it's poorly), play fetch, go for walks,
// and it grows: Baby, Junior, Teen, Grown. A Grown pet can be RIDDEN: rarer animals are faster, some fly. Ride the Clover Run trail for a
// best time, work pet jobs, grab treat baskets that float down on balloons, find the hidden things, fill your Pet Album (22 animals, five
// rarities), dress your pets, and make room at home for more of them.
//
// There are no hazards: nobody (and no pet) can be hurt or lost. No in-app purchases: Coins and Gems are earned in the game.

export const GAME = { name: 'Paw Haven 🐾 Raise & Ride', short: 'Paw Haven', slug: 'paw-haven' };

export const CFG = {
    maxPlayers: 24,
    // moving: walk speed (studs/s), gravity, fastest fall, the air dash (unused), a released jump's hop, jump power
    walk: 16, grav: 110, fallMax: 210, airDash: 46, hopV: 22, power: 50,
    sprintK: 1.45,
    // how a move is checked on the server: the fastest anything goes (a flying legendary with the best saddle), plus a margin
    vMaxCheck: 84,
    // the day: a full day and night takes this many seconds (everyone's clock is the server's)
    daySecs: 960,
    // treat baskets: every so many seconds, this many float down about town, each for this long
    dropEvery: 100, dropN: 4, dropLife: 75,
    // a timed action (a care station, a job's work) must take at least this share of its time on the server's clock
    useSlack: 0.75,
    // fetch: at least this long between throws (s), and how far the ball must go to count
    throwGap: 1.6, fetchMin: 12,
    // boosts: the rewarded ad's x2 Coins, the shop's x2 Coins
    adX2Mins: 10, x2Gems: 25, x2Mins: 15,
    // the Rescue Center: new arrivals every so many seconds (the slot number seeds the kennels: the same for everyone), kennels
    barnEvery: 600, stalls: 6,
    // a visit: seconds in the waiting room before you're called (the first visit of a session waits less), Gems to skip a drive or the
    // wait when no rewarded ad is offered, love each good interview answer gives your new pet
    waitSecs: 15, waitFirst: 6, skipGems: 3, interviewLove: 12,
    // Zoomies in Clover Park: every so many seconds, for this long, pets inside the ring earn love and coins
    partyEvery: 480, partyLen: 75, partyLove: 8, partyCoins: 6,
    // a happy pet at your side earns this much love every tick of this many seconds (a little more while you ride it)
    happyEvery: 5, happyLove: 3, rideLove: 1,
    // needs: below this a pet says so (its mood), below this it may fall poorly
    lowNeed: 35, sickNeed: 12, sickChance: 0.25,
    // a need must be under this for a care action to count (it isn't hungry otherwise)
    careUnder: 80,
    // the Growth Treat: love it gives, its price, minutes between rewarded ones
    treatLove: 120, treatGems: 40, adTreatMins: 4,
    // the pet wagon (your free pedal cart: your pet rides in its basket)
    wagonSpeed: 1.35,
    // a pet's name
    nameMax: 12,
};
export const jumpH = (p) => Math.max(0, p) * Math.max(0, p) / 392;
export const jumpV = (p) => Math.sqrt(2 * CFG.grav * jumpH(p));

// ----- the animals -----
// rarity: its name, its colour on cards, how often the Barn gets one (stalls 1-5; stall 0 is always Common), the adoption gift to the
// Barn in Coins (your first ever is free), how much more love it takes to grow, how fast you ride it (x walking) and what caring pays
export const RARITY = [
    { name: 'Common', color: '#9fb4c8', odds: 0.56, fee: 0, grow: 1, ride: 1.6, pay: 1 },
    { name: 'Uncommon', color: '#5fd07a', odds: 0.27, fee: 400, grow: 1.3, ride: 1.9, pay: 1.3 },
    { name: 'Rare', color: '#4aa8ff', odds: 0.12, fee: 1800, grow: 1.7, ride: 2.2, pay: 1.7 },
    { name: 'Epic', color: '#c070ff', odds: 0.04, fee: 7000, grow: 2.2, ride: 2.6, pay: 2.3 },
    { name: 'Legendary', color: '#ffb428', odds: 0.01, fee: 28000, grow: 3, ride: 3.1, pay: 3.2 },
];
// plan: the body the modeller builds (client/src/props.js); c1 coat, c2 belly / markings, c3 detail (nose, hooves, beak, horn);
// size: a Grown one's size next to a dog (1); fly: it flies when ridden (hold JUMP to climb)
export const SPECIES = [
    { id: 'pup', name: 'Beagle Pup', rar: 0, plan: 'dog', c1: 0xc8945a, c2: 0xfff4e2, c3: 0x3a2a22, size: 1 },
    { id: 'kitten', name: 'Tabby Cat', rar: 0, plan: 'cat', c1: 0xe8a04a, c2: 0xfff0dc, c3: 0xe07a8a, size: 0.9 },
    { id: 'bunny', name: 'Clover Bunny', rar: 0, plan: 'bunny', c1: 0xf4f0ea, c2: 0xffc4d0, c3: 0xe07a8a, size: 0.85 },
    { id: 'piglet', name: 'Piglet', rar: 0, plan: 'pig', c1: 0xf6b4bc, c2: 0xf09aa6, c3: 0xd87888, size: 0.95 },
    { id: 'duck', name: 'Duckling', rar: 0, plan: 'duck', c1: 0xffd84a, c2: 0xfff0a0, c3: 0xf08a2a, size: 0.8 },
    { id: 'lamb', name: 'Woolly Lamb', rar: 0, plan: 'lamb', c1: 0xf8f6f0, c2: 0x3a3430, c3: 0x2a2624, size: 1 },
    { id: 'fox', name: 'Red Fox', rar: 1, plan: 'fox', c1: 0xe8702a, c2: 0xfff4e6, c3: 0x2a2220, size: 1 },
    { id: 'pony', name: 'Meadow Pony', rar: 1, plan: 'horse', c1: 0xb8824a, c2: 0x4a3222, c3: 0x2a2220, size: 1.25 },
    { id: 'goat', name: 'Hill Goat', rar: 1, plan: 'goat', c1: 0xe6dccc, c2: 0x8a7a66, c3: 0x5a4a3a, size: 1.05 },
    { id: 'raccoon', name: 'Raccoon', rar: 1, plan: 'raccoon', c1: 0x8a8a90, c2: 0x2a2a30, c3: 0xf0f0f0, size: 0.95 },
    { id: 'turtle', name: 'Pond Turtle', rar: 1, plan: 'turtle', c1: 0x5aa85a, c2: 0x7a5a36, c3: 0xd8c890, size: 0.95 },
    { id: 'fawn', name: 'Spotted Fawn', rar: 2, plan: 'deer', c1: 0xc88a52, c2: 0xfff2dc, c3: 0x4a3222, size: 1.15 },
    { id: 'panda', name: 'Panda', rar: 2, plan: 'bear', c1: 0xf8f8f4, c2: 0x26262a, c3: 0x26262a, size: 1.2 },
    { id: 'penguin', name: 'Penguin', rar: 2, plan: 'penguin', c1: 0x2a2e3a, c2: 0xf8f8f4, c3: 0xf0a02a, size: 0.95 },
    { id: 'alpaca', name: 'Fluffy Alpaca', rar: 2, plan: 'alpaca', c1: 0xf0e2c8, c2: 0xd8c4a0, c3: 0x4a3a2e, size: 1.25 },
    { id: 'owl', name: 'Barn Owl', rar: 2, plan: 'owl', c1: 0xd8b888, c2: 0xfff6e8, c3: 0xe8a02a, size: 0.95, fly: true },
    { id: 'lion', name: 'Lion Cub', rar: 3, plan: 'lion', c1: 0xe8b45a, c2: 0xa8642a, c3: 0x3a2a22, size: 1.25 },
    { id: 'tiger', name: 'Tiger', rar: 3, plan: 'tiger', c1: 0xf0902a, c2: 0x2a2220, c3: 0xfff4e6, size: 1.25 },
    { id: 'elephant', name: 'Elephant Calf', rar: 3, plan: 'elephant', c1: 0x9aa4b0, c2: 0xb8c0ca, c3: 0xf4f0e6, size: 1.45 },
    { id: 'wolf', name: 'Silver Wolf', rar: 3, plan: 'wolf', c1: 0x9aa2ae, c2: 0xe8ecf0, c3: 0x2a2a30, size: 1.2 },
    { id: 'unicorn', name: 'Unicorn', rar: 4, plan: 'unicorn', c1: 0xfdf8ff, c2: 0xff9ad8, c3: 0xffd24a, size: 1.3 },
    { id: 'dragon', name: 'Sky Dragon', rar: 4, plan: 'dragon', c1: 0x3ac8a8, c2: 0xffe08a, c3: 0xff7a4a, size: 1.4, fly: true },
];
export const species = (id) => SPECIES.find((s) => s.id === id);
export const rarityOf = (sp) => RARITY[(species(sp) || SPECIES[0]).rar];

// ----- a pet -----
// What the server keeps for each one: { id (a number, unique to its owner), sp (species id), name, love, food, fun, clean, rest (0..100),
// sick (0/1), acc (accessory id), bed: { x, z, r } | null, born (ms), raised (1 once it has grown up) }
export const NEEDS = ['food', 'fun', 'clean', 'rest'];
// how many seconds a full need lasts for the pet at your side (the ones at home take twice as long)
export const NEED_SECS = { food: 420, fun: 330, clean: 660, rest: 780 };
export const HOME_DECAY = 0.5, OFFLINE_DECAY = 0.25, OFFLINE_FLOOR = 30, OFFLINE_MAX = 7200;
export const newPet = (id, sp, name, now) => ({ id, sp, name, love: 0, food: 46, fun: 62, clean: 78, rest: 84, sick: 0, acc: '', bed: null, born: now, raised: 0 });
// growing: the love each stage takes (x the rarity's "grow")
export const STAGES = ['Baby', 'Junior', 'Teen', 'Grown'];
export const STAGE_LOVE = [0, 60, 200, 480];
export const STAGE_SCALE = [0.5, 0.66, 0.84, 1];
export const GROWN = 3;
export const loveFor = (sp, stage) => Math.round(STAGE_LOVE[stage] * rarityOf(sp).grow);
export function stageOf(pet) { let s = 0; while (s < GROWN && pet.love >= loveFor(pet.sp, s + 1)) s++; return s; }
// how far to the next stage: { stage, have, need, k (0..1) }; a Grown pet shows its bond level instead
export function growth(pet) {
    const s = stageOf(pet);
    if (s >= GROWN) { const b = bondOf(pet), base = loveFor(pet.sp, GROWN), step = bondStep(pet.sp); return { stage: s, have: pet.love - base - (b - 1) * step, need: step, k: b >= BOND_MAX ? 1 : (pet.love - base - (b - 1) * step) / step }; }
    const a = loveFor(pet.sp, s), b = loveFor(pet.sp, s + 1);
    return { stage: s, have: pet.love - a, need: b - a, k: (pet.love - a) / (b - a) };
}
// the bond: a Grown pet keeps levelling (1..10): each level pays 4% more and is ridden 1.5% faster
export const BOND_MAX = 10;
export const bondStep = (sp) => Math.round(260 * rarityOf(sp).grow);
export const bondOf = (pet) => (stageOf(pet) < GROWN ? 0 : Math.min(BOND_MAX, 1 + Math.floor((pet.love - loveFor(pet.sp, GROWN)) / bondStep(pet.sp))));
// its mood: what it's asking for (the lowest need under CFG.lowNeed), 'sick', or 'happy'
export const MOODS = {
    happy: { text: 'Happy', icon: '💛', tip: 'Feels loved' },
    hungry: { text: 'Hungry', icon: '🍖', tip: 'Fill a food bowl', need: 'food', care: 'feed' },
    bored: { text: 'Bored', icon: '🎾', tip: 'Play fetch or have a cuddle', need: 'fun', care: 'fetch' },
    scruffy: { text: 'Scruffy', icon: '🫧', tip: 'Time for a bath', need: 'clean', care: 'wash' },
    sleepy: { text: 'Sleepy', icon: '💤', tip: 'Tuck it into bed', need: 'rest', care: 'nap' },
    sick: { text: 'Poorly', icon: '🩹', tip: 'Take it to the vet', care: 'vet' },
};
export const MOOD_KEYS = Object.keys(MOODS);
const NEED_MOOD = { food: 'hungry', fun: 'bored', clean: 'scruffy', rest: 'sleepy' };
export function moodOf(pet) {
    if (!pet) return 'happy';
    if (pet.sick) return 'sick';
    let low = CFG.lowNeed, m = 'happy';
    for (const k of NEEDS) if (pet[k] < low) { low = pet[k]; m = NEED_MOOD[k]; }
    return m;
}
// caring: a timed action at a station (the client sends careStart, then careDone; the server checks the place and the time)
//   feed  at a food bowl ('feed' spots)       wash  at a bath ('wash' spots)       nap  at the pet's own bed, or a 'nap' spot
//   vet   at the vet's door, when it's poorly  cuddle  anywhere, next to your pet (a short gap between cuddles)
// fetch isn't timed: throw the ball (THROW), the pet brings it back (the client sends fetch when it does)
export const CARE = {
    feed: { need: 'food', secs: 3, fill: 70, love: 26, verb: 'Munch, munch', pose: 'work', icon: '🍖', name: 'Feed' },
    wash: { need: 'clean', secs: 4, fill: 100, love: 26, verb: 'Scrub-a-dub', pose: 'work', icon: '🫧', name: 'Bath' },
    nap: { need: 'rest', secs: 5, fill: 100, love: 26, verb: 'Tucking in', pose: 'wave', icon: '💤', name: 'Nap' },
    vet: { secs: 4, love: 30, verb: 'The vet takes a look', pose: 'wave', icon: '🩹', name: 'Vet' },
    cuddle: { need: 'fun', secs: 2, fill: 14, love: 8, gap: 20, verb: 'Cuddles', pose: 'wave', icon: '💛', name: 'Cuddle' },
    fetch: { need: 'fun', fill: 24, love: 9, icon: '🎾', name: 'Fetch' },
};
// what a care action pays (coins): more for an older, rarer, closer pet; a need that was low pays in full, a cuddle or a fetch a little
export const carePay = (pet, kind) => Math.round((kind === 'cuddle' || kind === 'fetch' ? 4 : 10 + stageOf(pet) * 4) * rarityOf(pet.sp).pay * (1 + 0.04 * Math.max(0, bondOf(pet) - 1)));
// growing up pays: [coins, gems] for reaching Junior, Teen, Grown (x the rarity's pay)
export const STAGE_PAY = [null, [60, 1], [150, 2], [400, 5]];
// riding: how fast (x walking) on this pet with this saddle
export const rideSpeed = (pet, saddleId) => rarityOf(pet.sp).ride * (saddle(saddleId) || SADDLES[0]).speed * (1 + 0.015 * Math.max(0, bondOf(pet) - 1));
// the pet everyone sees at your side, packed into one string for the room's state: sp|stage|name|acc|mood|bond  ('' for none)
export const packPet = (pet) => (pet ? [pet.sp, stageOf(pet), pet.name, pet.acc || '', moodOf(pet), bondOf(pet)].join('|') : '');
export function unpackPet(s) {
    if (!s) return null;
    const a = String(s).split('|');
    return species(a[0]) ? { sp: a[0], stage: Math.max(0, Math.min(GROWN, a[1] | 0)), name: a[2] || '', acc: a[3] || '', mood: MOODS[a[4]] ? a[4] : 'happy', bond: a[5] | 0 } : null;
}
// names offered when you adopt
export const PET_NAMES = ['Biscuit', 'Pebble', 'Mochi', 'Sunny', 'Waffles', 'Pip', 'Nugget', 'Clover', 'Bean', 'Toffee', 'Pickle', 'Maple', 'Ziggy', 'Peanut', 'Dumpling', 'Buttons', 'Noodle', 'Hazel', 'Sprout', 'Cocoa', 'Tumble', 'Fig', 'Poppy', 'Rolo'];
export const cleanPetName = (s) => String(s || '').replace(/[^A-Za-z0-9 '\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, CFG.nameMax);

// ----- the Rescue Center (the names "barn" and "stall" in the code mean its arrivals and its kennels) -----
export const CENTER_NAME = 'Sunny Hills Rescue Center';
// the visit: Juniper's three check-in questions at the desk (no wrong answers: each gets its own reply), and Basil's three adoption
// interview questions in his office (every answer is accepted; the caring one, good: 1, gives the new pet CFG.interviewLove love, the
// others get a gentle tip). The client shows them one at a time; the server gets the answers' indexes.
export const CHECKIN = [
    { q: 'Hello, welcome to Sunny Hills! What brings you here today?', a: [
        ['I\'d love to give an animal a home', 'Wonderful! You\'ve come to the right place.'],
        ['I\'m just here to say hello to the animals', 'They love visitors! And who knows, someone might steal your heart.'],
        ['A friend in Paw Haven told me about you', 'Friends of Paw Haven are friends of ours!']] },
    { q: 'Have you looked after an animal before?', a: [
        ['Yes, lots of times', 'Then you know how much love they give back!'],
        ['Only a little', 'That\'s fine: we\'ll give you all the tips you need.'],
        ['This would be my first time', 'How exciting! Everyone starts somewhere.']] },
    { q: 'What sort of friend are you hoping to meet?', a: [
        ['Someone small and cuddly', 'We have some real snugglers in today.'],
        ['Someone I can ride one day', 'Give them lots of love and they\'ll grow big and strong.'],
        ['I\'ll know when I see them', 'That\'s often how it happens!']] },
];
export const CHECKIN_DONE = 'Thank you! Take a seat in the waiting room, we\'ll call you in a moment.';
export const INTERVIEW = [
    { q: 'How will you make sure your new friend never goes hungry?', a: [
        ['Fill the food bowl whenever they\'re hungry', 1, 'Just right: a full tummy keeps them happy and growing.'],
        ['Give them lots of sweets', 0, 'Treats are lovely now and then, but a proper meal keeps them strong.'],
        ['They can find their own food', 0, 'Our animals count on you: the food bowls at home and round town are there to help.']] },
    { q: 'Where will your pet sleep at night?', a: [
        ['In a cosy bed of their own', 1, 'Perfect. A bed of their own is where they feel safest.'],
        ['Wherever they like', 0, 'They\'ll curl up anywhere, but a bed of their own helps them rest properly.'],
        ['Out in the garden', 0, 'A cosy bed indoors is best: we\'ll send one home with you.']] },
    { q: 'And if your pet ever feels poorly?', a: [
        ['Take them to the vet straight away', 1, 'Exactly. Dr. Fern on Market Lane will look after them.'],
        ['Let them rest and hope for the best', 0, 'Rest helps, but a poorly pet needs the vet. Dr. Fern is on Market Lane.'],
        ['Give them a bath', 0, 'A bath is lovely, but a poorly pet needs the vet. Dr. Fern is on Market Lane.']] },
];
export const INTERVIEW_DONE = 'You\'re going to be a wonderful family. Let\'s get your certificate signed!';
// the certificate (the client fills in the player's name, the animal, the date)
export const CERTIFICATE = { title: 'Certificate of Adoption', line: '{player} has given {animal} a loving forever home.', sign: 'Basil, Adoption Counselor', stamp: 'WELCOME HOME' };

export const barnSlot = (ms) => Math.floor(ms / 1000 / CFG.barnEvery);
export const barnLeft = (ms) => CFG.barnEvery - Math.floor(ms / 1000) % CFG.barnEvery;
// the six stalls of a slot: species ids (stall 0 always a Common, so a newcomer always has a friend to take home)
const stockCache = new Map();
export function barnStock(slot) {
    let st = stockCache.get(slot);
    if (st) return st;
    const r = rngFrom((slot * 7919 + 104729) >>> 0), pick = (rar) => { const L = SPECIES.filter((s) => s.rar === rar); return L[Math.floor(r() * L.length)].id; };
    st = [pick(0)];
    while (st.length < CFG.stalls) {
        let x = r(), rar = 0;
        for (let i = 0; i < RARITY.length; i++) { if (x < RARITY[i].odds) { rar = i; break; } x -= RARITY[i].odds; }
        const id = pick(rar);
        if (st.filter((v) => v === id).length < 2) st.push(id);
    }
    if (stockCache.size > 8) stockCache.clear();
    stockCache.set(slot, st);
    return st;
}
// the gift to the Barn for a stall's animal (your first pet ever is free)
export const adoptFee = (sp, p) => ((p && (p.adopts | 0) === 0) ? 0 : rarityOf(sp).fee);
// room at home: how many pets you can keep, and what the next room costs
export const SLOTS = [{ n: 2 }, { n: 3, coins: 1500 }, { n: 4, coins: 8000 }, { n: 5, coins: 30000 }, { n: 6, gems: 150 }, { n: 8, gems: 400 }];
export const slotsOf = (p) => SLOTS[Math.max(0, Math.min(SLOTS.length - 1, (p && p.slots) | 0))].n;
// saying goodbye to a pet (it goes to a new family; it stays in your Album): a few coins by its stage
export const rehomePay = (pet) => Math.round(30 * (1 + stageOf(pet)) * rarityOf(pet.sp).pay);
// the Pet Album: rewards for the number of different animals you've had
export const ALBUM_REWARDS = [{ n: 2, coins: 200 }, { n: 4, coins: 500, gems: 3 }, { n: 7, coins: 1500, gems: 5 }, { n: 11, coins: 4000, gems: 10 }, { n: 16, coins: 12000, gems: 20 }, { n: 22, coins: 50000, gems: 60 }];

// ----- your level (a carer's): xp comes from everything you do for your pets -----
export const xpFor = (lvl) => 30 * lvl * (lvl - 1) + 40 * (lvl - 1);
export function levelOf(xp) { let l = 1; while (l < 99 && xp >= xpFor(l + 1)) l++; return l; }
export const XP = { care: 12, small: 4, task: 30, stage: 60, adopt: 40, find: 15, drop: 10, job: 8, shift: 30, race: 35 };
// every level pays 2% more coins (the same idea as a pet's bond)
export const lvlMult = (p) => 1 + 0.02 * (levelOf((p && p.xp) || 0) - 1);

// ----- the guide: your first day, one thing at a time (then the line just says what your pet needs) -----
// A task: { id, kind, text, ... }; {pet} in a text is your pet's name (the newest pet's, for 'name' and the trip home). Kinds:
//   go      reach a spot                               { spot }
//   trip    arrive at the end of a van drive           { dir: 'out' | 'back' }
//   checkin check in at the Rescue Center's desk       {}
//   adopt   adopt a pet (the interview done)           {}
//   bed     put its bed down in your pet room          {}
//   name    give your newest pet a name                {}
//   care    do a care action                           { k: 'feed' | 'wash' | 'nap' | 'cuddle' }
//   fetch   play fetch n times                         { n }
//   course  go through rings in order with your pet    { course }
//   stage   a pet of yours reaches this stage          { n }
//   buy     buy anything in the shop                   {}
//   pets    have n pets                                { n }
//   ride    get on a Grown pet                         {}
//   race    finish the Clover Run                      {}
//   finds   find n hidden things or treat baskets      { n }
const T = (id, kind, text, o) => ({ id, kind, text, ...(o || {}) });
export const GUIDE = [
    T('drive', 'trip', 'Welcome to Paw Haven! Your Rescue Van is waiting at the curb: get in and drive to the Rescue Center.', { dir: 'out' }),
    T('checkin', 'checkin', 'Head inside and check in at the front desk.', {}),
    T('adopt', 'adopt', 'Meet the animals in the kennels, make a friend, then see Basil in his office.', {}),
    T('drivehome', 'trip', 'Load {pet} into the van and drive home!', { dir: 'back' }),
    T('home', 'go', 'Show {pet} round your cottage!', { spot: 'homeDoor' }),
    T('bed', 'bed', 'Find a cosy corner of the pet room for {pet}\'s bed.', {}),
    T('name', 'name', 'What will you call your new friend? Give {pet} a name.', {}),
    T('feed', 'care', '{pet} is hungry! Fill the food bowl in your kitchen (E).', { k: 'feed' }),
    T('cuddle', 'care', 'Give {pet} a cuddle: walk up and press E.', { k: 'cuddle' }),
    T('fetch', 'fetch', 'Play fetch outside! Press THROW and {pet} brings the ball back.', { n: 3 }),
    T('walk', 'course', 'Walkies! Take {pet} round Clover Park.', { course: 'parkWalk' }),
    T('wash', 'care', 'Muddy paws! Give {pet} a bath at the Splash Spa (or the tub at home).', { k: 'wash' }),
    T('junior', 'stage', 'Keep {pet} happy until it grows into a Junior.', { n: 1 }),
    T('nap', 'care', 'Growing is tiring. Tuck {pet} into its bed at home.', { k: 'nap' }),
    T('shop', 'buy', 'Treat time: buy {pet} something at The Treat Jar (SHOP).', {}),
    T('basket', 'finds', 'Grab a treat basket when one floats down, or find something hidden.', { n: 1 }),
    T('second', 'pets', 'The Rescue Center has new arrivals: drive over and give a second pet a home.', { n: 2 }),
    T('grown', 'stage', 'Raise a pet all the way to Grown.', { n: 3 }),
    T('ride', 'ride', 'Saddle up! Stand by your Grown pet and press RIDE.', {}),
    T('race', 'race', 'Ride to the Trail Gate and take on the Clover Run!', {}),
];
export const taskCoins = (i) => 30 + i * 12;

// ----- the hidden things -----
export const HUNTS = {
    paws: { name: 'Golden Pawprints', n: 10, coins: 120, icon: '🐾', reward: 'gold', rewardName: 'the Golden Saddle (ride 30% faster)' },
    toys: { name: 'Lost Squeaky Toys', n: 8, coins: 90, icon: '🧸', reward: 'partyhat', rewardName: 'the Party Hat (for your pets)' },
    chicks: { name: 'Runaway Chicks', n: 6, coins: 140, icon: '🐥', reward: 'rainbow', rewardName: 'the Rainbow Trail' },
};
export const HUNT_KEYS = Object.keys(HUNTS);
export const huntBonus = (k) => ({ coins: HUNTS[k].n * HUNTS[k].coins, gems: 15 });
export const huntCount = (p) => { let n = 0; for (const k of HUNT_KEYS) n += Object.keys((p && p.hunts && p.hunts[k]) || {}).length; return n; };
// a treat basket's coins (bigger as you level up)
export const dropCoins = (lvl, r) => Math.round((30 + lvl * 6) * (0.8 + r * 0.8));

// ----- the Clover Run: a ride round the edge of town on a Grown pet, against the clock -----
// medals: finish under this many seconds for [gold, silver, bronze]; what each pays (coins, and gems for gold)
export const RACE = { course: 'cloverRun', medals: [46, 62, 85], pay: [[600, 3], [350, 1], [200, 0], [100, 0]], names: ['Gold', 'Silver', 'Bronze', 'Finished'] };
export const raceMedal = (secs) => { let i = 0; while (i < 3 && secs > RACE.medals[i]) i++; return i; };

// ----- pet jobs (the Job Board in Paw Plaza, or the JOBS button) -----
// route: go from point to point; work: do a thing at a spot a few times. lvl: your level; pet: needs a pet at your side; grown: a Grown
// pet (you ride); pay: coins a point at Rank 1
export const JOBS = [
    { id: 'walker', name: 'Pet Walker', icon: '🦮', lvl: 1, kind: 'route', pts: 'walk', n: 5, pay: 8, pet: true, text: 'Walk your pet to each marker in Clover Park.' },
    { id: 'stable', name: 'Stable Hand', icon: '🥣', lvl: 2, kind: 'work', spots: ['stableA', 'stableB', 'tack', 'paddockGate'], n: 4, secs: 2.5, pay: 10, pose: 'work', verb: 'Mucking out', text: 'Look after the stables at the Riding Club.' },
    { id: 'parcel', name: 'Treat Delivery', icon: '📦', lvl: 3, kind: 'route', pts: 'doors', base: 'storeDoor', n: 3, pay: 26, item: 'parcel', text: 'Pick up a parcel at The Treat Jar, take it to the door.' },
    { id: 'spa', name: 'Spa Assistant', icon: '🛁', lvl: 5, kind: 'work', spots: ['spaDoor'], n: 4, secs: 3, pay: 20, pose: 'work', verb: 'Washing a pup', text: 'Help out at the Splash Spa.' },
    { id: 'farm', name: 'Farm Hand', icon: '🥕', lvl: 7, kind: 'work', spots: ['farmGate', 'coop', 'orchard'], n: 4, secs: 3, pay: 26, pose: 'work', verb: 'Farm chores', text: 'Do the chores at Sunny Acres Farm.' },
    { id: 'nurse', name: 'Vet Nurse', icon: '🩺', lvl: 10, kind: 'work', spots: ['vetDoor'], n: 3, secs: 4, pay: 48, pose: 'wave', verb: 'Helping the vet', text: 'Look after the patients at the vet\'s.' },
    { id: 'guide', name: 'Trail Guide', icon: '🏇', lvl: 14, kind: 'route', pts: 'trail', n: 6, pay: 40, grown: true, text: 'Ride your pet to each lookout on the trail.' },
    { id: 'trainer', name: 'Pet Trainer', icon: '🎓', lvl: 18, kind: 'work', spots: ['training', 'partyRing'], n: 3, secs: 4, pay: 70, pose: 'cheer', verb: 'Teaching tricks', text: 'Teach tricks at the Puppy School.' },
    { id: 'keeper', name: 'Haven Keeper', icon: '⭐', lvl: 25, kind: 'work', spots: ['stableA', 'plaza', 'pier'], n: 3, secs: 4, pay: 120, pose: 'cheer', verb: 'Looking after the town', text: 'Look after all of Paw Haven.' },
];
export const job = (id) => JOBS.find((j) => j.id === id);
export const RANKS = ['Trainee', 'Junior', 'Pro', 'Senior', 'Boss'];
export const RANK_PAY = [1, 1.3, 1.7, 2.2, 3];
export const rankOf = (shifts) => Math.min(RANKS.length - 1, Math.floor((shifts | 0) / 5));
export const jobPay = (j, shifts, p) => Math.round(j.pay * RANK_PAY[rankOf(shifts)] * lvlMult(p));
export const shiftBonus = (j, shifts, p) => Math.round(jobPay(j, shifts, p) * j.n * 0.5);

// ----- the shop (The Treat Jar) -----
// what your pets wear (one each; the client draws it on the pet): coins / gems, or a hunt's reward
export const ACCS = [
    { id: 'bow', name: 'Ribbon Bow', coins: 200, c1: 0xff5a8a },
    { id: 'bandana', name: 'Bandana', coins: 500, c1: 0x3a8ae8 },
    { id: 'flowers', name: 'Flower Crown', coins: 900, c1: 0xffd24a },
    { id: 'sunhat', name: 'Sun Hat', coins: 1600, c1: 0xf0d8a0 },
    { id: 'bell', name: 'Bell Collar', coins: 2600, c1: 0xe8c040 },
    { id: 'scarf', name: 'Sailor Scarf', coins: 4200, c1: 0x2a4a9a },
    { id: 'cape', name: 'Hero Cape', coins: 9000, c1: 0xd8302a },
    { id: 'crown', name: 'Royal Crown', gems: 120, c1: 0xffd24a },
    { id: 'partyhat', name: 'Party Hat', hunt: 'toys', c1: 0x9a5ae8 },
];
export const acc = (id) => ACCS.find((a) => a.id === id);
// saddles: for every pet you ride (speed: x the pet's own)
export const SADDLES = [
    { id: 'blanket', name: 'Picnic Blanket', coins: 0, speed: 1, c1: 0xd8483a },
    { id: 'leather', name: 'Leather Saddle', coins: 1200, speed: 1.08, c1: 0x8a5a36 },
    { id: 'trail', name: 'Trail Saddle', coins: 5000, speed: 1.15, c1: 0x3a7a5a },
    { id: 'racing', name: 'Racing Saddle', coins: 18000, speed: 1.22, c1: 0x2a5ad8 },
    { id: 'gold', name: 'Golden Saddle', hunt: 'paws', speed: 1.3, c1: 0xffc82a },
    { id: 'star', name: 'Starlight Saddle', gems: 200, speed: 1.36, c1: 0xb48aff },
];
export const saddle = (id) => SADDLES.find((s) => s.id === id);
// trails behind you as you ride or run
export const TRAILS = [
    { id: 'none', name: 'No Trail', coins: 0, c1: 0xffffff },
    { id: 'petals', name: 'Cherry Petals', coins: 600, c1: 0xffb4d0 },
    { id: 'bubbles', name: 'Soap Bubbles', coins: 2500, c1: 0xa8e4ff },
    { id: 'clover', name: 'Lucky Clover', coins: 6000, c1: 0x4ad86a },
    { id: 'stars', name: 'Starlight', coins: 15000, c1: 0xffe07a },
    { id: 'rainbow', name: 'Rainbow', hunt: 'chicks', c1: 0xff7ad8, rainbow: true },
];
// what's in your hands
export const TOOLS = { ball: { name: 'Fetch Ball', icon: '🎾' } };

// ----- quests: always a next goal; they pay as soon as they're done -----
// kind: adopts (pets adopted all told), cares (care actions), raised (pets raised to Grown), album (different animals), finds (hidden
// things), drops (treat baskets), shifts (job shifts), coinsAll (coins earned), level, races (Clover Runs finished), fetches, pets (pets
// at home now), friends (times you played with others), gold (a gold medal: 1)
export const QUESTS = [
    { kind: 'adopts', n: 1, text: 'Adopt your first pet', coins: 60 },
    { kind: 'cares', n: 3, text: 'Look after a pet 3 times', coins: 80 },
    { kind: 'fetches', n: 5, text: 'Play fetch 5 times', coins: 100 },
    { kind: 'level', n: 3, text: 'Reach Level 3', coins: 150, gems: 3 },
    { kind: 'drops', n: 1, text: 'Grab a treat basket', coins: 100 },
    { kind: 'finds', n: 1, text: 'Find something hidden (a pawprint, a toy, a chick)', coins: 120 },
    { kind: 'pets', n: 2, text: 'Have 2 pets at home', coins: 250, gems: 3 },
    { kind: 'raised', n: 1, text: 'Raise a pet to Grown', coins: 400, gems: 5 },
    { kind: 'races', n: 1, text: 'Finish the Clover Run', coins: 400, gems: 3 },
    { kind: 'cares', n: 25, text: 'Look after your pets 25 times', coins: 500 },
    { kind: 'album', n: 4, text: 'Have 4 different animals in your Album', coins: 600, gems: 5 },
    { kind: 'shifts', n: 2, text: 'Work 2 job shifts', coins: 500 },
    { kind: 'level', n: 8, text: 'Reach Level 8', coins: 800, gems: 6 },
    { kind: 'finds', n: 8, text: 'Find 8 hidden things', coins: 900, gems: 6 },
    { kind: 'raised', n: 3, text: 'Raise 3 pets to Grown', coins: 1500, gems: 8 },
    { kind: 'gold', n: 1, text: 'Win a Gold medal on the Clover Run', coins: 2000, gems: 10 },
    { kind: 'coinsAll', n: 10000, text: 'Earn 10,000 Coins', coins: 1500, gems: 6 },
    { kind: 'album', n: 8, text: 'Have 8 different animals in your Album', coins: 2500, gems: 10 },
    { kind: 'drops', n: 10, text: 'Grab 10 treat baskets', coins: 1500, gems: 6 },
    { kind: 'level', n: 15, text: 'Reach Level 15', coins: 3000, gems: 10 },
    { kind: 'finds', n: 24, text: 'Find every pawprint, toy and chick', coins: 5000, gems: 20 },
    { kind: 'shifts', n: 15, text: 'Work 15 job shifts', coins: 5000, gems: 12 },
    { kind: 'raised', n: 8, text: 'Raise 8 pets to Grown', coins: 8000, gems: 15 },
    { kind: 'album', n: 14, text: 'Have 14 different animals in your Album', coins: 12000, gems: 20 },
    { kind: 'coinsAll', n: 100000, text: 'Earn 100,000 Coins', coins: 15000, gems: 20 },
    { kind: 'level', n: 30, text: 'Reach Level 30', coins: 20000, gems: 25 },
    { kind: 'raised', n: 20, text: 'Raise 20 pets to Grown', coins: 30000, gems: 30 },
    { kind: 'album', n: 22, text: 'Complete the Pet Album', coins: 100000, gems: 100 },
];
export function questAt(i) {
    if (i < QUESTS.length) return QUESTS[i];
    const k = i - QUESTS.length;
    return { kind: k % 2 ? 'cares' : 'raised', n: k % 2 ? 300 + k * 100 : 25 + k * 3, text: k % 2 ? 'Look after your pets ' + (300 + k * 100) + ' times' : 'Raise ' + (25 + k * 3) + ' pets to Grown', coins: 30000 + k * 6000, gems: 25 };
}

// ----- daily quests: three a day, the same for everyone -----
export const DAILY_POOL = [
    { id: 'cares', kind: 'cares', n: 6, text: 'Look after your pets 6 times', coins: 150, gems: 3 },
    { id: 'drops', kind: 'drops', n: 2, text: 'Grab 2 treat baskets', coins: 150, gems: 3 },
    { id: 'fetch', kind: 'fetches', n: 6, text: 'Play fetch 6 times', coins: 120, gems: 2 },
    { id: 'walk', kind: 'walk', n: 3000, text: 'Travel 3,000 studs', coins: 120, gems: 2 },
    { id: 'shift', kind: 'shifts', n: 1, text: 'Work a job shift', coins: 200, gems: 3 },
    { id: 'friends', kind: 'friends', n: 1, text: 'Play with someone else in town', coins: 100, gems: 2 },
    { id: 'emote', kind: 'emotes', n: 1, text: 'Do an emote', coins: 80, gems: 2 },
    { id: 'zoomies', kind: 'zoomies', n: 1, text: 'Join the Zoomies in Clover Park', coins: 150, gems: 3 },
    { id: 'race', kind: 'races', n: 1, text: 'Finish the Clover Run', coins: 200, gems: 3 },
];
export const DAILY_N = 3;
export function dailiesFor(day) {
    let h = 2166136261;
    for (let i = 0; i < day.length; i++) { h ^= day.charCodeAt(i); h = Math.imul(h, 16777619); }
    const r = rngFrom(h >>> 0), pool = DAILY_POOL.slice(), out = [];
    while (out.length < DAILY_N) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0].id);
    return out;
}
export const dailyDef = (id) => DAILY_POOL.find((d) => d.id === id);
export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
export const dayLeft = (ms) => 86400 - Math.floor(ms / 1000) % 86400;
// the 7-day reward (come back every day)
export const DAILY = [
    { coins: 150 }, { coins: 300, gems: 3 }, { coins: 500 }, { gems: 8 }, { coins: 1200 }, { coins: 1500, gems: 5 }, { coins: 3000, gems: 15 },
];
export function dailyStatus(d, now) {
    const today = dayKey(now), yest = dayKey(now - 86400000);
    if (!d || !d.last) return { can: true, day: 0, streak: 0 };
    if (d.last === today) return { can: false, day: d.streak % 7, streak: d.streak };
    const streak = d.last === yest ? d.streak : 0;
    return { can: true, day: streak % 7, streak };
}
// FREE gifts for playing (minutes into this session)
export const GIFTS = [
    { min: 2, coins: 80 }, { min: 5, coins: 150 }, { min: 9, gems: 3 }, { min: 14, coins: 400 }, { min: 20, gems: 5 }, { min: 30, x2: 15 },
    { min: 45, coins: 1200, gems: 5 }, { min: 60, gems: 10 }, { min: 80, coins: 3000 }, { min: 100, x2: 20, gems: 10 }, { min: 120, coins: 6000, gems: 20 },
];
// codes (case doesn't matter)
export const CODES = {
    PAWHAVEN: { coins: 250 }, RIDE: { coins: 150, gems: 3 }, FETCH: { gems: 5 }, BLOXITY: { coins: 300 }, LEGION: { gems: 5 }, CLOVER: { coins: 200 }, ZOOMIES: { coins: 120 },
};

// ----- Boxity leaderboards (declared by the client, scores reported by the server). Permanent once first declared -----
// raised: your total of pets raised to Grown; coins: every coin as it's earned; album: different animals you've had;
// trail: your best Clover Run in milliseconds (lower wins)
export const LEADERBOARDS = [
    { id: 'raised', label: 'Pets Raised', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'coins', label: 'Coins Earned', order: 'desc', mode: 'sum', format: 'compact', reset: 'weekly' },
    { id: 'album', label: 'Album Animals', order: 'desc', mode: 'best', format: 'number', reset: 'none' },
    { id: 'trail', label: 'Fastest Clover Run', order: 'asc', mode: 'best', format: 'time', reset: 'weekly' },
];

// ----- titles on your name tag (the best one you have) -----
export const albumCount = (p) => Object.keys((p && p.album) || {}).length;
export function titleOf(p) {
    const a = albumCount(p), r = (p && p.raised) | 0;
    if (a >= SPECIES.length) return 'Haven Legend';
    if (r >= 20) return 'Master Raiser';
    if (((p && p.gold) | 0) > 0) return 'Trail Champion';
    if (r >= 5) return 'Pet Whisperer';
    if (r >= 1) return 'Pet Raiser';
    return 'Lv ' + levelOf((p && p.xp) || 0) + ' Carer';
}

// ----- the wire: every message between the client and the server (server/src/HavenRoom.js) -----
// Room state (schema): players { name, pid, bx, av, x, y, z, ry, t, anim, pose, spd, veh ('' | 'pet' riding | 'wagon' | 'van'), pet
//   (packPet of the one at your side), title, lvl, trail, tool, job, item, trip ('' | 'out:<server ms it set off>' | 'back:<ms>': draw that
//   player's van at vanPose(dir, (now - ms) / 1000), with them at the wheel and their pet beside them; a pet just adopted rides in the
//   back) }, now, drops, dropEnd, barn (the slot number), partyAt (ms the next Zoomies starts), partyEnd (ms it ends; 0 when none is on).
// Client -> server:
//   move { x, y, z, ry, a, pose, v, vh, ts, item }            ping { c }            want {}  (send my profile again)
//   tdone { id }                      a 'go' task reached
//   tring { id, k }                   a guide course's ring k (in order)
//   THE VISIT TO THE RESCUE CENTER (each step checked: where you are, in order, on the server's clock):
//   tripStart {}                      get in your van: at SPOTS.vanStop in town (out), or SPOTS.vanBay at the center (back). Not riding,
//                                     not on a shift or a run. The server drives: your moves are ignored until tripEnd.
//   tripSkip { token? }               arrive now: a rewarded ad's token ('skip-drive'), else CFG.skipGems Gems
//   checkin { a: [i, i, i] }          at SPOTS.desk: the CHECKIN answers; you're called CFG.waitSecs later (waitFirst on the first visit)
//   waitSkip { token? }               called now: a rewarded ad's token, else CFG.skipGems Gems
//   choose { stall }                  at SPOTS['stall' + i] once called: this kennel's animal is the one you'd like (room at home, the gift
//                                     to the Center affordable, not one you adopted this slot); you can change your mind until the interview
//   interview { a: [i, i, i] }        at SPOTS.office with an animal chosen: the INTERVIEW answers. Now it's adopted (the fee paid, the pet
//                                     made with its kind's name until you name it at home, good answers' love given) -> adopted
//   petName { id, name }              (also the guide's 'name' step)
//   petName { id, name }   petActive { id | 0 }   petAcc { id, acc }   petBed { id, x, z, r }   petRehome { id }
//   careStart { k, id, spot }         begin a timed care action on pet id (spot: the station's spot id; '' for a cuddle or the pet's bed)
//   careDone { k, id }                finish it (the server checks where you are and how long it took)
//   fetch { id, d }                   the pet brought the ball back from d studs away
//   ride { on }                       get on / off your Grown pet        wagon { on }  the pet wagon
//   raceStart {}   raceRing { k }     the Clover Run (at the Trail Gate, riding); the last ring finishes it
//   find { h, k }   drop { i }        a hidden thing; a treat basket
//   jobStart { id }   jobUse {}   jobPt { i }   jobQuit {}
//   buy { kind: 'acc' | 'saddle' | 'trail' | 'slot' | 'treat', id }      equip { kind: 'saddle' | 'trail' | 'tool', id }
//   x2 {}   adx2 { token }   adtreat { token }   daily {}   gift { i }   code { code }   tut { tut, seen }   meta {...}
//   auth { token }   avatar { av }   emote { id }   chat { text }   throw { x, y, z, dx, dy, dz }  (a ball thrown: shown to others)
// Server -> client:
//   hello { now, bloxity, join }   pong { c, s }   snap { x, y, z }   toast { text, color }   broke { need, name, cur }
//   profile { name, coins, coinsAll, gems, xp, lvl, ti, tp, tk, pets: [...], pet (active id), slots, album, adopts, raised, cares, fetches,
//             races, best (ms), gold, owned: { acc, saddle, trails }, saddle, trail, tools, tool, hunts, huntDone, finds, drops, shifts, jobs,
//             shift, walk, buys, qi, qv, dq, daily, codes, x2Until, treatAt, gifts, sessionSecs, playtime, tut, seen, firstPlay, now,
//             barn: { slot, got: { stall: 1 } }, race: { at, i } | null, riding, wagon, save?,
//             trip: { dir, at, until } | null, visit: { checked, calledAt (ms), stall (-1 none), sp, slot } | null, trips (drives made) }
//   tripGo { dir, at, until }   tripEnd { dir, x, z, ry, skipped }   called {}  (the waiting's over: the kennel hall's door opens)
//   chosen { stall, sp }   visitRefused { why: 'far' | 'order' | 'room' | 'coins' | 'taken' | 'gone' | 'busy', need? }
//   coins { n, why, at }   gems { n }   xp { n, lvl, up }   taskDone { id, coins, next }
//   adopted { pet, stall, fee, first, good (interview answers that were good), love, cert: { player, sp, date } }
//   cared { k, id, coins, love, need }   refused { k, why }   fetched { id, coins }
//   grew { id, stage, name, sp, coins, gems }   (everyone else gets cheer { s, name, sp, stage })
//   sick { id }   cured { id }   rehomed { id, coins }   albumNew { sp, n }   albumReward { n }
//   raceGo { at }   raceRing { k }   raceDone { ms, medal, best, coins, gems, pb }
//   found { h, k, n, of }   huntDone { h, reward }   dropsNew { n }   dropTaken { s, i, name }
//   shiftDone { id, shifts, rankUp }   bought { kind, id, name }   quest { text }   code { ok, text }   unlock { kind, id, text }
//   boards { raised, coins, album, trail }   authed { name }   emote { s, id }   chat { s, name, text }   ball { s, x, y, z, dx, dy, dz }
//   zoomies { on, end }

// ----- helpers -----
export function rngFrom(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
export function fmt(v) {
    v = Math.floor(v || 0);
    if (v < 1000) return String(v);
    const u = ['', 'K', 'M', 'B', 'T'];
    let i = 0, x = v;
    while (x >= 1000 && i < u.length - 1) { x /= 1000; i++; }
    return (x >= 100 ? Math.floor(x) : Math.floor(x * 10) / 10) + u[i];
}
export function fmtComma(v) { const s = String(Math.floor(v || 0)); return s.length < 4 ? s : s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
export function clock(s) {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = s % 60;
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0') : m + ':' + String(ss).padStart(2, '0');
}
// a race time: 1:23.45
export function raceClock(ms) { ms = Math.max(0, Math.round(ms)); const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// the time of day (0 midnight .. 0.25 sunrise .. 0.5 noon .. 0.75 sunset) at server time ms; a new server starts in the morning
export const dayPhase = (ms) => ((ms / 1000 / CFG.daySecs) + 0.42) % 1;
// how dark it is (0 day .. 1 night) at a phase: the lights come on as the sun goes down
export function nightK(ph) {
    const d = Math.cos((ph - 0.5) * Math.PI * 2); // 1 noon, -1 midnight
    return clamp((-0.12 - d) / 0.5, 0, 1);
}
