# Paw Haven 🐾 Raise & Ride

A cosy multiplayer pet game for the browser, built with **Three.js** and **Colyseus** for Bloxity. Slug `paw-haven`.

**Give an animal a home, raise it, and ride it.** You've just moved to Paw Haven, a sunny seaside town. Your Rescue Van waits at the curb:
get in and it drives you through town and out along the country road to the **Sunny Hills Rescue Center**. There you check in at the
desk (Juniper asks three friendly questions), wait in the waiting room until you're called, meet the new arrivals in the kennels (six of
them, new ones every 10 minutes, the same six for everyone), make friends with one, answer Basil's adoption interview (the caring answers
give your pet a head start), take your certificate, load your new friend into the van and drive home. At home you put its bed down and
give it a name. A pet has four needs (food, fun, clean, rest): fill its bowl, give it a bath, play fetch, go for walks, cuddle it, tuck it
into bed, take it to the vet when it's poorly. Look after it and it grows: **Baby, Junior, Teen, Grown**. A Grown pet can be **ridden**:
rarer animals are faster, and some fly. Race the **Clover Run** round the edge of town for a medal, catch **treat baskets** that float
down on balloons, join the **Zoomies** in Clover Park, find the golden pawprints, squeaky toys and runaway chicks hidden all over town,
work pet jobs, dress your pets up, make room at home for more of them, and fill your **Pet Album** with all 22 animals.

**Reference.** The genre and the core loop (adopt an animal, raise it by looking after it, watch it grow, ride it when it's grown, collect
them all) follow the Roblox game *[Ride] Adopt Your Animal!* (the folder this project is named after), studied for the genre, the loop and
the pacing only.

**Our own.** Everything players see and hear: the name, the town and its nine blocks, the Rescue Center and its van and its people, every
animal and how it grows, the care stations, the jobs, the hunts, the Clover Run, the HUD, the icons, the sounds and both songs.

**There are no in-app purchases.** Everything costs Coins or Gems earned in the game; x2 Coins, a Growth Treat and skipping a drive or
the wait at the Rescue Center can also be had for a rewarded ad. No Bux are spent anywhere. There are no hazards: nobody (and no pet) can
be hurt or lost, so there is no death screen.

It's forked from Grow Up Town (the newest Legion game): its engine (renderer, lighting rig, sky, quality system, frame-rate watch), the
Bloxity avatars and character animation, the Bloxity integration, profiles, saves, play stats, the deploy workflow and the test helpers.
The town, the Rescue Center and the van drives, the pets, the server room, the HUD, the props, the traffic, the music and every text are new.

## Project layout

| Folder | What it is |
|---|---|
| `client/` | Vite + Three.js client (the files below) |
| `server/` | Colyseus 0.18 server: `HavenRoom.js` (the town: the van drives, the visit to the Rescue Center, adoption, care, growing, riding, the Clover Run, hunts, baskets, Zoomies, jobs, the shop, quests, rewards), `bloxity.js` (token verify, rewarded-ad verify, leaderboards, profile stats), `profiles.js` (MongoDB on Legion, a JSON file locally, guest progress adoption), `saves.js`, `stats.js`, `schema.js`, `legion-room-reporter.js` |
| `shared/` | `config.js`: the animals, rarities, stages, needs and care, the Rescue Center's questions and certificate, the guide, hunts, the race, jobs, the shop, quests, dailies, codes, `LEADERBOARDS`, the wire (every message), the day's clock. `town.js`: where everything stands (buildings, spots, the cottage and the Center inside, the van's routes, the courses, hunts, baskets, job points) and the collision boxes. `physics.js` |
| `tests/` | The server test, the road and traffic audits, the milestone runs (m1 to m7), the look rounds, phone screenshots and frame rates, the covers, the setup page |
| `tools/` | `local-port.mjs`: the port picker `start-local.bat` uses |
| `covers/` | The two store covers (1920x1080 and 800x800) |

The client's files:

| File | What it holds |
|---|---|
| `main.js` | Boot, you (walking, the pet wagon, riding), the van drives and the visit to the Rescue Center, caring, the bed, the guide, fetch, the Clover Run, Zoomies, hunts and baskets, jobs, other players, the camera, input, the network |
| `world.js` | The town: roads, every building (the inside of your cottage and of the Rescue Center), the Riding Club, Clover Park, Paw Plaza, Breezy Hill, the farm, the beach with its pier, the sea, the Clover Run's track, the country road and the Center's lot; collision |
| `pets.js` | The 22 animals: how each looks at its four stages, how it moves, rides, flies and what it does; accessories and saddles |
| `props.js`, `van.js`, `traffic.js` | What moves: the beacon and arrow, rings, hunts, baskets, the fetch ball, the Rescue Van, Juniper, Basil and the townsfolk, the cars and their rules (they give way to vans) |
| `chars.js`, `avatar.js`, `animator.js` | Bloxity avatars (the character kit, every accessory slot, custom characters), the poses (astride a pet, pedalling the wagon, a cuddle) |
| `ui.js`, `index.html`, `gamepad.js`, `padnav.js` | The HUD, the minimap, the cards and every panel; controller support and menus with a controller |
| `engine.js`, `fx.js`, `geo.js`, `blobs.js`, `shadows.js` | The renderer, the sky and the day and night, quality; effects; the voxel kit and batching; instanced soft blocks (plants, hills); contact shadows for Low |
| `textures.js` | The town's surfaces: one procedural atlas (brick, siding, shingles, asphalt, planks, stone, sand, straw...) drawn at load |
| `audio.js`, `asmr.js`, `asmr-worker.js` | The mixer, both songs, the sounds (all synthesised, no files) |
| `smooth.js`, `state.js`, `clock.js` | Other players drawn a little in the past on the server's clock; the local mirror of your progress; the shaders' shared clock |
| `bloxity.js` | Every Bloxity SDK call |
| `dev-pets.js`, `dev-world.js`, `dev-audio.js` | Dev-only pages (not in the build): the pets and props, the town on its own, the audio bench |

## Run it locally

Needs Node 20 or newer. Double-click `start-local.bat` (port 3247, or the next free one up to 3253). Or:

```sh
npm install          # installs client and server too
npm run build        # builds the client into client/dist
npm start            # server + game on http://localhost:3247
```

For development: `npm run dev:server` and `npm run dev:client`, then open http://localhost:5775 (the dev server injects
`window.BLOXITY_ENV = { env: 'local', ... }`; a production build is told nothing). Dev builds expose `window.__qa`; `QA=1` on the server
lets it give coins, pets, stages and so on, move the Rescue Center's clock on, and accept the token `qa` as a watched ad (refused on
Legion, where `BLOXITY_GAME_ID` is set). The tests start their own servers on their own ports (3254 and up), so a game being played on
3247 can stay up.

## Gameplay

- **Landing.** No start menu: you land in your cottage's front garden, looking north down the path to your Rescue Van at the curb. The
  line at the bottom says what to do, a beam of light stands over the place and an arrow by you points the way, and the minimap marks it.
  The guide takes you through your first day, one thing at a time (20 steps, each pays Coins); after that the line just says what your
  pet needs.
- **The visit to the Rescue Center.** An adoption is a little journey, and every step is checked on the server (where you are, in order,
  on its clock):

| Step | What happens |
|---|---|
| The drive out | Walk up to your van at the curb and press the Get in button (E). The server drives it: through town, out through the north gate (a boom barrier lifts for the van), up the winding country road past fields, a brook and its bridge, to the Center's car park: about 39 seconds. The townsfolk's cars give way, the camera swings round behind you. Walking, both gates are shut: only vans go through. SKIP: a rewarded ad, or 3 Gems when no ad is on offer |
| Check-in | Juniper, at the desk in reception, asks three friendly questions (no wrong answers; each gets its own reply). You're on the list and called 15 seconds later (6 seconds on your first visit of a session) |
| Waiting | Take a seat in the waiting room: benches, a toy corner, a water bowl. A bar counts down; SKIP: a rewarded ad or 3 Gems. When you're called, the kennel hall's door slides open |
| The kennels | Six glass-fronted kennels, each with its animal and a name card; the arrivals board in the alcove says when the next ones come. New arrivals every 10 minutes, the same six for everyone (kennel 1 is always a Common, so a newcomer always has a friend to take home). Walk up to one for its card: who it is, how rare, the gift to the Center that goes with it (your first pet ever is free) |
| Making friends | Offer your hand (E, or tap) when a heart drifting along a bar is in the green, three times; a miss just tries again. You can change your mind until the interview |
| The interview | Basil, in his office, asks three questions. Every answer is accepted; the caring ones (fill the bowl when they're hungry; a bed of their own; the vet straight away) give your pet 12 love each as a head start, the others a gentle tip. Needs room at home (you start with 2) and the gift paid |
| The certificate | A certificate of adoption with your name, the animal and the date; Basil walks you and your new friend out to the van |
| The drive home | Your friend trots up and hops into the back of the van; the doors shut; about 48 seconds home (the same SKIP) |
| At home | Put its bed down in the pet room of your cottage (you can turn it; beds need a little room apart), then give it a name (12 letters; names everyone sees are filtered) |

- **Looking after a pet.** One pet is at your side at a time (it trots after you, everyone sees its name and stage); the others wait at
  home. Four needs run from full to empty in about 7 minutes (food), 5½ (fun), 11 (clean) and 13 (rest) at your side, twice as long at
  home, and a quarter as fast while you're away (never below 30, for up to 2 hours). A need has to be under 80 for a care action to count.
  Under 35 the pet says so (Hungry, Bored, Scruffy, Sleepy) in a bubble over its head; under 12 it may fall **poorly** (a chance every
  minute) and needs the vet. A happy pet at your side earns love just by being with you (a little more while you ride it).

| Care | Where | How long | What it does |
|---|---|---|---|
| 🍖 Feed | The food bowl in your kitchen, the picnic bowls and the snack cart (Clover Park, Paw Plaza), Biscuit Bakery | 3 s | food +70 |
| 🫧 Bath | The bath tub at home, the Splash Spa | 4 s | clean to full |
| 💤 Nap | Its own bed at home, the nap blanket in Clover Park | 5 s | rest to full |
| 🩹 Vet | Dr. Fern's, on Market Lane, when it's poorly | 4 s | cured, and safe from falling poorly again for 3 minutes |
| 💛 Cuddle | Anywhere, next to your pet (a cuddle every 20 s) | 2 s | fun +14 |
| 🎾 Fetch | Outside: THROW (F) the ball at least 12 studs; the pet brings it back (a throw every 1.6 s) | | fun +24 |

  Every care action pays Coins (more for an older, rarer, closer pet: 10 + 4 a stage, times the rarity's pay), love, and carer XP.
- **Growing up.** Love is what a pet grows on. Baby (half size), Junior (two thirds), Teen (five sixths), then Grown (full size); each
  stage takes more love for a rarer animal (table below) and pays Coins and Gems when reached (Junior 60 and 1, Teen 150 and 2, Grown
  400 and 5, times the rarity's pay). A **Growth Treat** gives 120 love at once: 40 Gems, or a rewarded ad every 4 minutes. A Grown pet
  keeps levelling its **bond** (1 to 10): each level pays 4% more and is ridden 1.5% faster. When a pet grows up, everyone in town sees
  the cheer and its owner gets a card. Saying goodbye to a pet (it goes to a new family) pays a few Coins and it stays in your Album.
- **Riding.** Stand by a Grown pet (it must be well) and press RIDE (V). Walking speed is 16 studs a second; a ridden pet goes 1.6 times
  that (Common) up to 3.1 times (Legendary), times the saddle (x1 to x1.36), plus the bond. The Owl and the Sky Dragon **fly**: hold JUMP
  to climb, let go to glide down. You can't ride indoors. Little pets ride in the basket of the free **pet wagon** (V) instead. At the
  Haven Riding Club's paddock there are show jumps to hop over.
- **The Clover Run.** At the Trail Gate on Breezy Hill, ride a Grown pet round the track at the edge of town (about 1,700 studs,
  20 rings in order, marked with little flags, a countdown first). Finish under 46 seconds for Gold, 62 for Silver, 85 for Bronze (600, 350, 200 or 100 Coins, and
  3, 1 or no Gems); your best time goes on the Fastest Clover Run leaderboard. The server times it and checks the rings: a run can't be
  faster than the track allows, and it's called off after 4 minutes.
- **Zoomies.** Every 8 minutes, for 75 seconds, the ring in Clover Park fills with pets running about: every pet inside it earns love
  and Coins every 5 seconds.
- **Treat baskets.** Every 100 seconds four baskets float down on balloons at spots round town (40 of them), for 75 seconds: the first
  to reach one gets its Coins (more as you level up). Everyone in town races for them.
- **The hidden things.** 10 **Golden Pawprints** (120 Coins each; all ten: the Golden Saddle, 30% faster), 8 **Lost Squeaky Toys** (90
  each; all eight: the Party Hat for your pets), 6 **Runaway Chicks** (140 each; all six: the Rainbow Trail). Each kind also pays a big
  bonus and 15 Gems. They're up on top of Breezy Hill, out on the pier, by the gazebo, round the farm, the camp and the beach, and one is
  even inside your own cottage. The boards in Paw Plaza (the three hunts down the west side, the four leaderboards down the east) show
  what's been found.
- **Pet jobs** (the Job Board in Paw Plaza, or JOBS). Route jobs send you from point to point; work jobs have you do something a few
  times at a spot (a timed bar). Every stop pays, the shift pays a bonus, and every 5 shifts you're promoted (Trainee, Junior, Pro,
  Senior, Boss: x1 to x3 pay). A shift's card says how it went.

| Job | From level | What | Coins a stop (Trainee) |
|---|---|---|---|
| 🦮 Pet Walker | 1 | Walk your pet to each of 5 markers in Clover Park | 8 |
| 🥣 Stable Hand | 2 | Look after the stables at the Riding Club (4 jobs) | 10 |
| 📦 Treat Delivery | 3 | A parcel from The Treat Jar to 3 doors | 26 |
| 🛁 Spa Assistant | 5 | Help out at the Splash Spa (4 jobs) | 20 |
| 🥕 Farm Hand | 7 | The chores at Sunny Acres Farm (4 jobs) | 26 |
| 🩺 Vet Nurse | 10 | Look after the patients at the vet's (3 jobs) | 48 |
| 🏇 Trail Guide | 14 | Ride a Grown pet to each of 6 lookouts on the trail | 40 |
| 🎓 Pet Trainer | 18 | Teach tricks at the Puppy School (3 jobs) | 70 |
| ⭐ Haven Keeper | 25 | Look after all of Paw Haven (3 jobs) | 120 |

- **Your level.** Everything you do for your pets earns carer XP (care, growing a pet, adopting, finds, baskets, shifts, races): every
  level pays 2% more Coins, and it opens the better jobs. Your name tag carries a title: *Lv N Carer*, *Pet Raiser* (one Grown),
  *Pet Whisperer* (5), *Trail Champion* (a Gold medal), *Master Raiser* (20), *Haven Legend* (all 22 animals).
- **The shop** (The Treat Jar, or SHOP): Dress-up (what your pets wear), Saddles, Trails, Home (more room for pets), Boosts (x2 Coins, a
  Growth Treat). Prices in the tables below.
- **Pets and the Pet Album.** The Pets panel (B) lists your pets: their needs, who's at your side, bed, name, accessory, goodbye. The
  Album (L) shows every animal you've had; milestones (2, 4, 7, 11, 16 and 22 different animals) pay Coins and Gems.
- **The rest of a session.** A chain of 28 quests (then ever bigger), 3 daily quests a day (from 9), a 7-day daily reward, 11 free gifts
  for playing (2 minutes to 2 hours), codes, Bloxity's leaderboards and the boards in Paw Plaza.
- **The town.** Nine blocks between the roads: Haven Riding Club (stables, tack room, a fenced paddock with show jumps), Clover Park (the
  Zoomies ring, the duck pond, a gazebo, the picnic bowls), Breezy Hill (a hill you can walk and ride up, the Trail Gate), Cottage Row
  (your cottage, with its kitchen corner, bath and pet room, and the neighbours'), Paw Plaza (the fountain, the bandstand, the Job
  Board, the snack cart), Market Lane (The Treat Jar, the Splash Spa, Dr. Fern, Biscuit Bakery, the Puppy School), Sunny Acres Farm
  (barn, chicken coop, orchard), Seashell Beach (the pier, the lighthouse, an ice-cream hut) and Pinecone Camp. The sea lies beyond the
  south edge. Out of town, about 250 studs north: the Sunny Hills Rescue Center and its grounds. Townsfolk walk the sidewalks and cars
  drive the roads.
- **Music.** Two pieces of our own, played by a small band synthesised note by note (a ukulele, a marimba, a whistle, an upright bass, a
  shaker, soft hand drums, a warm pad; no audio files): in town "Morning in Paw Haven" (C major, 96 BPM; at night the same tune as
  "Lanterns on the Pier", a kalimba over a picked ukulele), and riding, the Clover Run and Zoomies "Saddle Up!" (D major, 132 BPM, in
  three moods: an easy ride, a race, the last stretch).
- **Day and night.** A day takes 16 minutes on the server's clock (everyone sees the same sky): a bright morning, a pink and gold sunset,
  a blue night with stars, when every window and lamp glows.
- **Controls.** WASD walk, Shift run, Space jump (hold to climb on a flier), E use, F throw the ball, V ride or the wagon, R home (in
  bed mode: turn the bed), B pets, L album, G shop, J jobs, Q quests, H hidden things, M sound, ESC the menu, drag to turn the camera,
  wheel to zoom. Touch: the stick, JUMP, RUN, RIDE, THROW and a pop-up use button. A controller works too (A jump, Y use, B or LT throw,
  LB ride, RT or X run, START settings, BACK pets, the D-pad into the menus).
- **Multiplayer.** Up to 24 in a town. Everyone's pet is at their side with its name, stage and mood, riders are seen riding, other
  players' vans are seen driving their routes, baskets and Zoomies are a race and a party for everyone, and a minute spent in the same
  town as someone else counts as playing together (a daily quest).

## Gameplay tables

**The 22 animals.** Rarity decides how often an animal turns up in a kennel (56% Common, 27% Uncommon, 12% Rare, 4% Epic, 1% Legendary
for each of kennels 2 to 6), the gift to the Center, how much love it takes to grow, how fast it's ridden and what caring for it pays.

| Rarity | Gift to the Center | Love to grow x | Ridden at x walking | Care pays x | Bond level takes |
|---|---|---|---|---|---|
| Common | free | 1 | 1.6 | 1 | 260 love |
| Uncommon | 400 | 1.3 | 1.9 | 1.3 | 338 |
| Rare | 1,800 | 1.7 | 2.2 | 1.7 | 442 |
| Epic | 7,000 | 2.2 | 2.6 | 2.3 | 572 |
| Legendary | 28,000 | 3 | 3.1 | 3.2 | 780 |

| Animal | Rarity | Grown size | Rides | Love to Junior / Teen / Grown |
|---|---|---|---|---|
| Beagle Pup | Common | 1 | on the ground | 60 / 200 / 480 |
| Tabby Cat | Common | 0.9 | on the ground | 60 / 200 / 480 |
| Clover Bunny | Common | 0.85 | on the ground | 60 / 200 / 480 |
| Piglet | Common | 0.95 | on the ground | 60 / 200 / 480 |
| Duckling | Common | 0.8 | on the ground | 60 / 200 / 480 |
| Woolly Lamb | Common | 1 | on the ground | 60 / 200 / 480 |
| Red Fox | Uncommon | 1 | on the ground | 78 / 260 / 624 |
| Meadow Pony | Uncommon | 1.25 | on the ground | 78 / 260 / 624 |
| Hill Goat | Uncommon | 1.05 | on the ground | 78 / 260 / 624 |
| Raccoon | Uncommon | 0.95 | on the ground | 78 / 260 / 624 |
| Pond Turtle | Uncommon | 0.95 | on the ground | 78 / 260 / 624 |
| Spotted Fawn | Rare | 1.15 | on the ground | 102 / 340 / 816 |
| Panda | Rare | 1.2 | on the ground | 102 / 340 / 816 |
| Penguin | Rare | 0.95 | on the ground | 102 / 340 / 816 |
| Fluffy Alpaca | Rare | 1.25 | on the ground | 102 / 340 / 816 |
| Barn Owl | Rare | 0.95 | **flies** | 102 / 340 / 816 |
| Lion Cub | Epic | 1.25 | on the ground | 132 / 440 / 1,056 |
| Tiger | Epic | 1.25 | on the ground | 132 / 440 / 1,056 |
| Elephant Calf | Epic | 1.45 | on the ground | 132 / 440 / 1,056 |
| Silver Wolf | Epic | 1.2 | on the ground | 132 / 440 / 1,056 |
| Unicorn | Legendary | 1.3 | on the ground | 180 / 600 / 1,440 |
| Sky Dragon | Legendary | 1.4 | **flies** | 180 / 600 / 1,440 |

(Size is a Grown pet's size next to a dog; every pet is drawn smaller as a Baby, Junior or Teen.)

**The shop.** Dress-up (one thing worn per pet): Ribbon Bow 200, Bandana 500, Flower Crown 900, Sun Hat 1,600, Bell Collar 2,600, Sailor
Scarf 4,200, Hero Cape 9,000 Coins; Royal Crown 120 Gems; the Party Hat (the Squeaky Toys hunt). Saddles (speed): Picnic Blanket (free,
x1), Leather 1,200 (x1.08), Trail 5,000 (x1.15), Racing 18,000 (x1.22), Golden (the Pawprints hunt, x1.3), Starlight 200 Gems (x1.36).
Trails behind you: Cherry Petals 600, Soap Bubbles 2,500, Lucky Clover 6,000, Starlight 15,000 Coins; the Rainbow (the Chicks hunt).
Room at home: 2 pets to start, then 3 for 1,500, 4 for 8,000, 5 for 30,000 Coins, 6 for 150 Gems, 8 for 400 Gems. Boosts: x2 Coins
for 15 minutes (25 Gems) or 10 minutes for a rewarded ad; a Growth Treat (40 Gems or a rewarded ad).

**Daily reward** (come back every day): 150 Coins; 300 and 3 Gems; 500; 8 Gems; 1,200; 1,500 and 5 Gems; 3,000 and 15 Gems.

**Codes** (any case): `PAWHAVEN` 250 Coins, `RIDE` 150 Coins and 3 Gems, `FETCH` 5 Gems, `BLOXITY` 300 Coins, `LEGION` 5 Gems, `CLOVER` 200
Coins, `ZOOMIES` 120 Coins.

## Graphics and performance

- **The look.** A sunny seaside town in early summer, in the colours things really are: plastered and brick shops with striped awnings,
  clapboard cottages, a green-roofed Rescue Center, asphalt roads with lane lines and crosswalks, raised sidewalks, grass, sand and
  planks, a pier, a lighthouse, rolling hills past the town's edge. The surfaces come from one procedural atlas (`textures.js`) mapped
  from the world position in the shader, so they cost no UVs, no extra draw calls and no image downloads. Matte Lambert materials only
  (no reflections, no environment maps, no bloom, no post-processing), lit by hemisphere 1.1, ambient 0.45, sun 1.5, PCFShadowMap,
  NoToneMapping; the time of day only tints that rig. Windows, lamps and lanterns glow after sunset in the shader: nothing is redrawn as
  the sun goes down. The sea is one mesh with a slow shimmer (matte: nothing is reflected).
- **Indoors is a third-person camera**, not a cutaway: the cottage and the Rescue Center keep their roofs and walls, and the camera
  comes into the room with you (its pitch eased up to 10 to 20 degrees, kept out of the walls, moved smoothly through the doorways).
- **A solid world.** Everything that looks solid is: buildings, benches, lamp posts, fences, the fountain, the barn, the van, the
  kennels' glass, furniture in the cottage and the Center, the paddock's rails. Breezy Hill is ground you walk and ride up, and the pond
  and the shallows dip a little. The boom barriers are shut to walkers.
- **The HUD.** Light, rounded cards in a friendly type (Fredoka), clear of the top-left corner, which Bloxity's overlay keeps. In
  portrait the UI is sized from the screen's width.
- **Draws.** Everything that never moves is written into vertex-coloured kits, one per 100-stud square of town, batched into one draw
  per material (each square culled on its own; flowers, bowls and the like are in kits of their own, drawn only close by). The trees and
  lamp posts are instanced. The 22 animals are built from the same voxel kits, one geometry per animal and stage; past 90 studs a pet's
  pose is frozen (one static draw, no shadow, nothing worn) and past 220 it isn't drawn; name tags show within 30 studs (70 for yours).
  The townsfolk's cars, the people and the gulls are cheap and few.
- **Weak devices.** Phones and weak PCs (4 cores or fewer, 4 GB or less, older Intel HD/UHD 6xx and small Radeons, software renderers)
  start on Low: no shadow map (a soft contact shadow under each character instead), no multisampling on a PC, no vignette, a lower
  resolution. Medium draws at 1.25 pixels per CSS pixel with the shadow map every other frame; High at 2 and a 2048 shadow map. The
  frame-rate watch lowers the resolution first (when it falls below about 54 FPS), then the quality, and brings the resolution back when
  there is room. Every shader is compiled behind the loading screen, the HUD's panels and emoji painted once there too; both songs are
  rendered into loops in the background (an OfflineAudioContext), so nothing builds audio nodes note by note during play.
- **Loading.** The production build loads three.js from jsDelivr (a fast public CDN) through an import map, and ships one small file per
  source file, all modulepreloaded at once: a freshly deployed file can be slow to arrive the first time from far away, and many small
  files fetched side by side arrive far sooner than one big one.

Measured on 26 November 2026 (`tests/perf.mjs`, headless Chrome on this machine's graphics chip; each place walked through for 4
seconds with a pet; "work" is the game's own time per frame: update, camera and drawing):

| Run | Place | FPS | Frame p50 / p95 / worst | Work | Draw calls | Triangles |
|---|---|---|---|---|---|---|
| Desktop, High, 1600x900 | front garden, a pet at your side | 66 | 13.9 / 20.9 / 27.8 ms | 2.39 ms | 72 | 235k |
|  | walking the lane | 66 | 13.9 / 20.9 / 31.1 ms | 2.18 ms | 55 | 212k |
|  | the Riding Club | 66 | 13.9 / 20.9 / 30.7 ms | 2 ms | 50 | 184k |
|  | riding through Paw Plaza | 74 | 13.9 / 20.9 / 41.6 ms | 2.51 ms | 44 | 140k |
|  | Market Lane at night | 132 | 7 / 13.9 / 27.9 ms | 1.78 ms | 24 | 87k |
|  | three pets at home | 93 | 13.7 / 14.1 / 27.7 ms | 2.54 ms | 77 | 265k |
| Desktop, Medium, 1366x768 | front garden, a pet at your side | 143 | 6.9 / 7.1 / 22.1 ms | 2.18 ms | 72 | 235k |
|  | walking the lane | 144 | 6.9 / 7.2 / 9.2 ms | 2.36 ms | 35 | 126k |
|  | the Riding Club | 144 | 6.9 / 7.4 / 11.7 ms | 1.76 ms | 32 | 112k |
|  | riding through Paw Plaza | 127 | 6.9 / 13.8 / 236 ms | 2.18 ms | 48 | 164k |
|  | Market Lane at night | 128 | 7 / 13.9 / 20.9 ms | 1.52 ms | 17 | 54k |
|  | three pets at home | 102 | 7 / 14.1 / 49.1 ms | 2.18 ms | 59 | 157k |
| Weak laptop: CPU throttled 4x, Low, 1366x768 | front garden, a pet at your side | 55 | 20.8 / 27.7 / 34.7 ms | 13.52 ms | 49 | 119k |
|  | walking the lane | 99 | 7 / 14 / 21 ms | 6.87 ms | 33 | 96k |
|  | the Riding Club | 112 | 7 / 13.9 / 48.7 ms | 5.73 ms | 32 | 88k |
|  | riding through Paw Plaza | 94 | 7 / 20.8 / 48.6 ms | 6.37 ms | 23 | 59k |
|  | Market Lane at night | 115 | 7 / 14 / 55.5 ms | 4.76 ms | 15 | 31k |
|  | three pets at home | 92 | 7 / 20.9 / 55.5 ms | 7.12 ms | 52 | 120k |
| Phone: CPU throttled 4x, Low, 390x844 portrait, 2x pixels | front garden, a pet at your side | 82 | 7 / 20.7 / 48.6 ms | 6.88 ms | 38 | 99k |
|  | walking the lane | 72 | 6.9 / 13.9 / 34.8 ms | 6.77 ms | 28 | 79k |
|  | the Riding Club | 63 | 7 / 13.9 / 83.4 ms | 6.37 ms | 25 | 66k |
|  | riding through Paw Plaza | 57 | 7 / 20.7 / 55.5 ms | 5.69 ms | 19 | 46k |
|  | Market Lane at night | 69 | 7 / 15 / 76.4 ms | 5.22 ms | 14 | 27k |
|  | three pets at home | 66 | 6.9 / 13.8 / 104.1 ms | 7.48 ms | 41 | 83k |

Frames over 50 ms: none on High; one on Medium (a single 236 ms frame riding through Paw Plaza); two on the weak laptop (Market Lane at
night and three pets at home, 55 ms each); six on the phone run (one each at the Riding Club, in Paw Plaza and at home, three in Market
Lane: 76 to 104 ms at worst). Other test runs were using the same machine and graphics chip at the time, so read the slow frames as an
upper bound; High draws 2 pixels per CSS pixel (3200x1800 here), so it is the graphics chip, not the game's own 2 to 2.5 ms of work, that holds
it to about 66 to 74 FPS on this machine, while Medium keeps up with the screen's 144 Hz almost everywhere. The game loads and joins in 4 to 6 s locally on desktop (12 s on the throttled laptop, 8.5 s on the throttled phone).

## Bloxity integration

Everything goes through `client/src/bloxity.js`; its one `onUserChanged` subscription is the source of truth for who the player is.
`BLOXITY_CODE_METADATA.md` has the developer's answers (canDie: false, hasScore: true and the four boards, gameplay ads off) and where
each thing lives.

- **Environment.** `env()` returns what Bloxity told the page (`Legion.SDK.environment()` / `window.BLOXITY_ENV`), prod when nothing was
  told; the server reads `BLOXITY_ENV`, `BLOXITY_API_URL`, `BLOXITY_MATCHMAKER_URL`, `BLOXITY_PORTAL_URL`, `BLOXITY_STATIC_URL`. No Bloxity
  host is worked out from the page's own address.
- **Connecting.** Every connect calls `Legion.SDK.net.resolveEndpoint('paw-haven')` and makes a new Colyseus Client on that endpoint,
  retrying with a backoff for a minute ("Waking up a server..."). Nothing ever opens a socket to `paw-haven.host.bloxity.io` (HTTP only:
  `/health`, `/api/stats`). `?roomId=` joins that room through its pod first. `maxClients` is 24 (`ROOM_SIZE` in the deploy). The SDK is
  loaded by script tag from `https://sdk.bloxity.io/v1/legion-sdk.min.js` before the game's code.
- **Identity.** The join options carry `auth.getToken()`; the server verifies it (`POST /v1/auth/game-token/verify`) and uses only the
  returned user id, with `carriedFrom` guest progress copied into an account that has none here yet, once only; no token or a refused one:
  a guest with a server-made id (a guest can never claim a Bloxity identity). A sign-in mid-game is verified on the same connection, so
  nobody leaves their room.
- **Avatars.** The platform character kit when `character.canDress`; otherwise every accessory slot from `getAccessorySlots()`, skins
  with pants, shirt and face, proportions, custom uploaded characters. Only ids are replicated.
- **Ads.** `ads.onBreakStart` / `onBreakEnd` stop and restart the frame loop and the sound. `declareScreens` lists `panel`, `results`
  (the adoption certificate, a grown-up pet's card, a finished Clover Run, a finished shift) and `gameplay` (no banners while playing);
  `ads.screen()` is reported as each opens. Rewarded: `x2-coins`, `grow-treat`, `skip-drive` and `skip-wait`, each verified on the server
  (`POST /v1/ads/reward/verify`) before anything is granted; with no ad on offer, the two skips cost 3 Gems.
- **Leaderboards.** `leaderboard.define()` right after init; the server reports from its own state, batched every 15 seconds: **Pets
  Raised** (best, never resets), **Coins Earned** (sum, weekly), **Album Animals** (best, never resets) and **Fastest Clover Run** (lowest
  time, weekly).
- **The rest.** `loadingStep` / `loadingEnd` (as soon as it has joined: no start menu), `gameplayStart` / `gameplayEnd` round panels,
  `updateRoom`, `playerInRoom`, emotes (`registerFeature('emotes')`, `play_emote` played and relayed), Bloxity chat over players' heads,
  `respawn_request` (back to your front garden), the settings (master and music volume, graphics, camera speed, show FPS; the game's own
  Settings panel saves through `settings.set`). No death screen (nothing can hurt or lose a pet).

## Testing

Run each from `tests/` (`npm install` there first; Chrome is used headless on the real graphics chip). Each browser script starts its own
servers on its own ports (3254 and up). Results of 26 November 2026:

| Script | What it checks | Result |
|---|---|---|
| `server.test.mjs` | The server alone, on a QA server of its own: a new player's whole loop (the van out to the Rescue Center, the check-in desk, the wait, a kennel chosen, Basil's interview, a first pet, the van home, its bed and its name, feeding, cuddles, fetch, walkies, a bath, growing up, a nap, the shop, a treat basket, a second visit and more pets, Grown, riding, the Clover Run) and what the server refuses along the way (a drive from the wrong place, a skip with no Gems, a desk, kennel or office from the wrong place or out of order, no room, no Coins, a kennel twice, walking out of the lot, a warp mid-drive, a need already full, a baby ridden, a run too fast or out of order, a bed outside the pet room, fetch too fast), then the hunts, jobs, codes, the daily reward, two players seeing each other, the Zoomies, signed saves | **all 216 passed** |
| `audit-roads.mjs` | Builds the town in the dev page and sweeps both van drives (the van's width and length, heights 0.5 to 7.5) and the town's four lanes for the townsfolk's cars with rays through everything that is drawn: anything in the road is printed with where it is | `triangles checked 176636 (skipped huge ones: 960)`, `nothing stands in the way of the van or the traffic` |
| `traffic-audit.mjs` | The townsfolk's traffic alone (no browser) against the Rescue Vans: 20 simulated minutes, 3 vans driving both routes on repeat | `simulated 20 min, 3 van drivers, 75 drives, 72001 steps (60 fps)`; `car/car overlaps: 0   car/van overlaps: 0   frames with any overlap: 0   stuck cars: 0   pull-overs: 20` |
| `m1-boot.mjs` | Milestone 1, on the real clock: straight into town, real keys, the HUD, into the van, the whole drive out (the trip bar, the camera, the gates lifting, a second browser watching your van), check-in with real clicks, the wait, the kennel hall's door | browser run |
| `m2-pets.mjs` | Milestone 2: the first day with a pet (the drives and the wait skipped with rewarded ads): the card, making friends, the interview, the certificate, loading the pet, the bed, naming it, its bowl, a cuddle, fetch, growing up (the cards), a second pet, a second browser that sees your pet | browser run |
| `m3-ride.mjs` | Milestone 3: the pet wagon, riding a Grown pet (never indoors), a flier climbing and gliding, the Clover Run (countdown, every ring, the clock, the results card and medal), Zoomies | browser run |
| `m4-panels.mjs` | Milestone 4: every panel from its own button with real clicks and typing, against a stand-in for Bloxity's SDK that writes down every call: screens reported as each opens and closes, play paused and resumed, rewarded ads granted by the server, the leaderboards, Reset Character, an ad break | browser run |
| `m5-pad.mjs` | Milestone 5: a stand-in controller (stick, A, LB, Y, the D-pad into the HUD, B, START), then the warm-up: the number of shaders doesn't grow when each thing first appears in play and no frame stalls on a first time (`Q=low` as a phone starts) | browser run |
| `m6-traffic.mjs` | Milestone 6: the townsfolk's cars give way to the Rescue Van (a drive out and home with cars put in its way, a screenshot every second, every frame checked for an overlap) and the camera is smooth through the cottage's and the Center's doors | browser run |
| `m7-realinput.mjs` | Milestone 7: the whole game with real input only on a production build (keyboard, mouse and touch; the game's own words on screen as the only way to know what happened): desktop and a phone in portrait, the whole adoption journey, care, growing, a second trip, the wagon, riding, the Clover Run, Zoomies, every panel and button, codes, the daily reward, gifts, settings, ESC and back on every card; it fails on a stuck state | browser run |
| `screens.mjs` | 390x844, 360x800, 375x667, a landscape phone and desktop: the HUD's boxes checked against each other and the screen's edges, every card and panel, the drive's bar, the waiting room's bar, the bed's buttons | browser run |
| `perf.mjs` | Frame rates (above) | as in the table |
| `sdk-check.mjs`, `sdk-stub.mjs` | The real Bloxity SDK from sdk.bloxity.io on a standalone local page (init ran, `environment()`, `onUserChanged`, the game socket goes to its own server and never to `<id>.host.bloxity.io`); the stand-in SDK the other runs use | browser run |
| `look-world.mjs`, `look-pets.mjs`, `look-audio.mjs` | The dev pages: every block by day and night, the insides, the Center's lot and the country road, with the draw calls of each view; every animal at every stage, what they wear, ridden, each thing they do, the props; both songs rendered into loops (peak, loudness, no clipping), every sound made, the mixer | browser runs |
| `live.mjs [url]` | The live game as a player gets it: the page from the play URL, straight into the game through the matchmaker, the guide line on screen, W walks, a reload comes back in, the game socket goes to `play.bloxity.io` and never to `paw-haven.host.bloxity.io`, no test hooks in the build | all pass on the first deploy (loaded in 7.2 s), no console errors |
| `covers.mjs`, `setup-page.mjs` | The two covers (the Rescue Center at golden hour, the van at its bay, six players with pets of every kind, a ridden Unicorn and a Sky Dragon overhead) and `bloxity-setup.html` | written |
| `probe.mjs` | A quick look at a running server: the whole adoption journey, step by step | debugging helper |

## Deploying

**Live at https://paw-haven.play.bloxity.io** (first deployed 26 November 2026). The repo is `asivixlp44-cmyk/paw-haven`, and every push to `main` deploys the production channel to
https://paw-haven.play.bloxity.io. The server image is `ghcr.io/asivixlp44-cmyk/paw-haven-server`: that package has to be made public once
(after the first run builds it) or Legion cannot pull it.

`.github/workflows/deploy.yml`: `main` deploys the production channel, `dev` the playtest (dev) channel; every push goes to prod, and to
stage too once the repo has the `LEGION_DEPLOY_TOKEN_STAGE` secret (a separate matrix job, `fail-fast: false`; stage is opt-in and never
falls back to the prod token). A manual run deploys any branch to one platform (`target`: staging or prod). Secrets:
`LEGION_DEPLOY_TOKEN` (hosting.bloxity.io) and, for stage, `LEGION_DEPLOY_TOKEN_STAGE` (hosting.stage.bloxity.io). One client build
serves both platforms: nothing about the environment goes into it, Bloxity tells the page which platform it's on. `bloxity-setup.html`
has every field of Bloxity's Create New Game form, with the two covers (`covers/`).
