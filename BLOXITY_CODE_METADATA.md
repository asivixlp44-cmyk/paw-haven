---
game: Paw Haven 🐾 Raise & Ride
slug: paw-haven
canDie: false
hasScore: true
multiplayer: true
hostedOnBoxity: true
roomSize: 24
gameplayAds: false
inAppPurchases: false
---

# Paw Haven: Boxity integration notes

Answers from the developer (2026-11-25):

- **canDie: false.** A cosy pet game: there are no hazards and nothing knocks you (or a pet) out, so there is no death screen. Boxity's
  "Reset Character" (`respawn_request`) sends you back to your cottage's front garden.
- **hasScore: true.** Four boards, declared in `shared/config.js` (`LEADERBOARDS`).
  - The client calls `leaderboard.define()` right after init (that's what shows the trophy button).
  - The server reports every score from state it owns (`server/src/bloxity.js` `queueScore`, `server/src/HavenRoom.js`), batched every
    15 s.

  | id | label | order | mode | format | reset |
  |---|---|---|---|---|---|
  | `raised` | Pets Raised | desc | best | number | none |
  | `coins` | Coins Earned | desc | sum | compact | weekly |
  | `album` | Album Animals | desc | best | number | none |
  | `trail` | Fastest Clover Run | asc | best | time | weekly |

  When each one is reported:
  - `raised`: your total of pets raised to Grown, each time one grows up, and on joining.
  - `coins`: every coin earned, as it's earned (care, growing, tasks, jobs, baskets, hunts, races, quests, rewards).
  - `album`: how many different animals you've had, each time a new one goes in the Album, and on joining.
  - `trail`: your Clover Run time in milliseconds, each finished run the server believes (never faster than the track allows).

  Only `legion_` identities are reported.
- **Gameplay banners: off.** The screens declared:
  - `panel`: Shop, Pets, Album, Jobs, Quests, Hunts, Daily, Gifts, Codes, Settings, Leaderboards, and the cards you stop for: a
    kennel's "meet" card with its make-friends game and the naming card, and Juniper's and Basil's talks.
  - `results`: the adoption certificate, the grown-up card (a pet that has grown a stage, or all the way up), a finished Clover Run's
    card (medal and time) and a finished job shift's card. Banners go on the sides of these.
  - `gameplay`: declared with no banners.
  - `ads.screen()` is told as each one opens (`main.js` `adNow`: `panel`, `results`, else `gameplay`); `gameplayEnd` / `gameplayStart`
    wrap every open panel or card.

  There is no start menu and no lobby: the player lands straight in their front garden.
- **No in-app purchases.** Everything costs Coins or Gems earned in the game, so there is no Gems purchase and no webhook.
- **Rewarded ads** (four placements; `client/src/main.js` `skipWith`, `client/src/ui.js`):
  - `x2-coins`: x2 Coins for 10 minutes (Shop → Boosts). Sent as `adx2 { token }`.
  - `grow-treat`: a Growth Treat for the pet at your side (Shop → Boosts, and the pet's card), at most one every 4 minutes. Sent as
    `adtreat { token }`.
  - `skip-drive`: the SKIP button on the van's trip bar: the drive to the Rescue Center (or home) is over at once. Sent as
    `tripSkip { token }`.
  - `skip-wait`: the SKIP button in the waiting room: you're called at once. Sent as `waitSkip { token }`.

  Each is offered only while `ads.isAvailable()`; with no ad on offer, the two skips can instead be paid with 3 Gems (`CFG.skipGems`;
  a skip sends no token then, and the server charges the Gems). The server checks every token with
  `POST {BLOXITY_API_URL}/v1/ads/reward/verify` (`{ gameSlug, rewardToken }`, valid once, for this game, within 5 minutes) before
  granting anything: `onAdX2` and `onAdTreat` in `server/src/HavenRoom.js` each call it, and both skips go through `paySkip`
  (a token is verified, else Gems are taken), then the drive is ended (`onTripSkip`, only while you are on a trip) or you're called
  (`onWaitSkip`, only while you are checked in and not yet called). One check at a time per player (`adBusy`). A refused token grants
  nothing; with no token at all the x2 and treat ads are refused and the skips cost the Gems.

Where things live:

- **Client SDK wrapper:** `client/src/bloxity.js`: the only `onUserChanged` subscription, the environment helper `env()`, avatar slots,
  the character kit and custom characters, chat, ads, leaderboards, settings.
- **Avatars:** `client/src/avatar.js` (every slot from `avatar.getAccessorySlots()`, the character kit when `character.canDress`, custom
  characters, skins from `avatar.getSkinTextureUrlFor`), drawn by `client/src/chars.js`.
- **Server:** `server/src/bloxity.js`: identity (`POST /v1/auth/game-token/verify` with `carriedFrom` guest progress), rewarded-ad
  verification, the leaderboards report, profile stats. Guest progress adoption is in `server/src/profiles.js` (`adoptGuestProgress`).
  Open Rooms come from `server/src/legion-room-reporter.js` (`installRoomReporter()` after `listen`).
- **Matchmaking:** `client/src/main.js` `serverEndpoint()` resolves a pod with `Legion.SDK.net.resolveEndpoint('paw-haven')` on every
  connect, a new Client each time, retried with a backoff for up to a minute. No socket ever opens to `paw-haven.host.bloxity.io`.
  `?roomId=` joins that room through its pod first, else normal matchmaking. The room's `maxClients` is 24.
- **Chat:** with Boxity chat, each player's latest line shows over their head, found by their Boxity id (`PlayerState.bx`).
- **Emotes:** `game.registerFeature('emotes')` right after init. `play_emote` plays on your avatar and is relayed to the room.
- **Ad breaks:** `ads.onBreakStart` stops the frame loop and suspends the audio; `onBreakEnd` resumes both.
