---
gameId: sonic-unleashed
title: Sonic Unleashed
builds:
  - id: 53450812.77A0CF1B
    label: Xbox 360 disc (title 53450812, media 77A0CF1B), no title update
    verification: shared_save
map:
  status: open
  assetSource: none
  geometry: none
  layers: none
  controls:
    panZoom: false
    rotate2d: false
    tilt3d: false
  player:
    position: false
    heading: false
    roomOrFloor: false
  actors:
    enemies: none
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: false
    objectives: false
    pointsOfInterest: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [lives, rings, sunLevel]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: none
  missions:
    main: false
    side: false
    collectibles: false
  reference: []
  timelines: false
  ai:
    stateFacts: true
    chips: false
    curatedHints: false
    wayfindNudges: false
---

# Sonic Unleashed

## Builds & Asset Extraction

The Xbox 360 disc, `53450812.77A0CF1B` (its `default.xex`'s title id and media id), run in Xenia
Canary under Proton from a whole `.iso`. Its pin, over the whole image:
sha1 `b03e4afbc3a379d58f9c14bdf5b23f9fb284d09f`, from `gameslate drive sha1` on the PC, 2026-12-14.
A title update runs other code and is refused (the core's Xbox 360 platform), as are other
discs.

The chains to the values follow hedge-dev/SWA at `f299dd8c` (the reverse-engineered headers
Unleashed Recompiled builds against, MIT; the field offsets only, `THIRD_PARTY_NOTICES.md`). SWA's
own addresses are the title update's executable: on this disc they read nonsense, so the
statics were found again here by following SWA's chain back from the save data in the disc
build's memory (Verification), and each value was confirmed on the game's screen.

There is no asset code yet: no icons or map are built from the disc (Limitations says what it would take).

Decomp search (2026-12-14): no decompilation of Sonic Unleashed exists; hedge-dev/UnleashedRecomp
is a static recompilation (GPL-3.0, for the title update's executable, not read here) and
hedge-dev/SWA its headers (MIT), the leads this pack reads.

## Map

No map yet (`status: open`): the pack names the place (Spagonia's town by day and by night, and
its first action stage, Rooftop Run, by day and by night, so far), but nothing draws it.

## Vitals, Inventory, Missions & Reference

Read live: where the game is (loading, the title, the World Map, or a town or stage), the place
for the stage names a run has shown, and whether it's day (Sonic) or night (the Werehog) there.
In a town a run has named the Save counters show the save's lives, rings held and Sun medal
level; in an action stage a run has named, the lives only (the stage's HUD shows the save's
lives but counts its own rings). Each is shown as the game holds it, past what play allows too (a hacked
save's 100 lives; decided 2026-12-17). The AI is told the place, the form and those values.

### Feature checks

| Feature | Where | State |
|---|---|---|
| Place | the location, all tabs | read live ("Title", "World Map", Spagonia's town, "Rooftop Run (Spagonia)"; other towns and stages show as "A town or stage not named yet") |
| Day or night | the location's variant | read live where the place is named |
| Lives, rings held, Sun medal level | the Save counters, in a named town | read live |
| Lives | the Save counters, in a named action stage | read live |

### Untracked

| Value | Why | What lifts it |
|---|---|---|
| Moon medal level, medal counts | not stored as plain values in the save (below) | the code that works them out, or where it leaves them in memory |
| A stage's own rings, time and score | not found yet (below) | a run that collects rings and scores |

What was ruled out (2026-12-15), so a next search starts past it:

- **Moon level and medal counts.** The four saves' World Map screens show Sun 3 (34), 5 (73),
  7 (124), 7 (124) and Moon 3 (39), 5 (71), 6 (117), 6 (117), the numbers in brackets the medal
  counts. Across the four SYS-DATA files, no u32, u16 or u8 holds the Moon levels or either
  count (the Sun level is the one match, the save data's 0x85BC), and no run of bits or bytes
  of the file sums to the counts. The nearest word, 0x85CC (3, 4, 6, 6), misses 2023-07-19's
  "lv5". So the game works them out from other fields.
- **A stage's time.** The static 0x833572F0 (f32 seconds) matched the HUD's timer to 0.07 s in
  eight reads over two saves and held still while paused, but after a Restart it ran 3.4 s
  ahead of the HUD (29.80 against "00:26:40", 36.00 against "00:32:63"): it counts from the
  stage's load, not the HUD's start, so it isn't shipped.
- **A stage's rings and score.** The runs' Sonic didn't move (the stick press didn't take), so
  the HUD's rings (9 or 10) and score (0) never changed: nothing to search on.

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail.

- **Lives, rings and the Sun medal level are words:** the HUD's and World Map's pictures aren't
  drawn yet; no picture is built from the disc.
- **Most towns and stages aren't named yet:** they show as "A town or stage not named yet", with no
  day or night and none of the save's values.
- **The title's Continue menu** shows as "World Map" for its few seconds.
- **Back to the title from the World Map (untested):** no run has gone that way, so the title
  could read as the World Map after it.

## Limitations

- **Not tracked:** the Moon medal level and the medal counts; a stage's own rings, time and
  score; the shops, the Gaia Gates and the missions.
- **Not shown:** a map and the player's position.
- **Not shown:** pictures: the Save counters' lives, rings and Sun medal level are words, where
  the HUD and the World Map draw Sonic's face, a ring and the Sun medal. There is no asset code
  yet. Building them means reading the player's `.iso` (the Xbox 360's XDVDFS file system),
  unpacking the game's `.ar` archives to find the HUD's textures (DDS, which ones no run has
  checked), untiling them from the Xbox 360's GPU layout and decoding them to PNG, then naming
  the pictures on the counters, each picture checked against the screen. Left for now: three
  pictures don't yet justify a disc reader written from nothing.
- **Can be wrong:** the title's Continue menu (the few seconds before the World Map) shows as
  "World Map": the flag that tells the title from the World Map turns on with that menu. The
  flag was seen going from 0 to 1 only on the way in from the title; going back to the title
  from the World Map wasn't run, so the title could read as the World Map after it. The save's
  values don't show on the title or the World Map (the title holds a blank save until a save is
  loaded). A town or stage no run has named (every action
  stage but Rooftop Run's two acts) shows as "A town or stage not named yet", with no day or night and none
  of the save's values. A stage name with no save data behind it is refused, never shown as
  loading.
- **Not supported:** a title update (the platform refuses it), other regions' discs, a folder
  of extracted files (Xenia's `.iso` only), the PlayStation 3 and Wii versions.

## Verification

Shared saves (`verification: shared_save`), each loaded into GameSlate's headless Xenia profile
(never the player's) with `gameslate drive headless save-import`, then booted blind by a recipe
(the title at about 45 s; A, Start, Start, A, A to Continue to the World Map), screenshots and
reads taken through an ancestor probe on the PC, run folders in
`~/.local/share/gameslate-dev/runs/x360/` on the PC. The saves are one 2023 playthrough
attached to xenia-canary/game-compatibility#130 (kept in the scratchpad, never committed):

| Save | Where | SYS-DATA sha1 |
|---|---|---|
| 2023-07-15a | `https://github.com/xenia-canary/game-compatibility/files/12062099/` | `6fd81bfe7364ec9cf94da30aa02f1e81d9129067` |
| 2023-07-19 | `https://github.com/xenia-canary/game-compatibility/files/12098055/` | `f661b78071d7cccb318741b9e8ce6284910d9065` |
| near-end | `https://github.com/xenia-canary/game-compatibility/files/12228812/` | `964e82c0248272143e2c6f62190b6a0df0eb0f22` |
| finished | `https://github.com/xenia-canary/game-compatibility/files/12266892/` | `f3a92d256c5e887f10f1ce4f3daba4a4092f7d78` |

- **Runs `r2-*` (2026-12-14 22:34-22:42), four saves to the World Map,** each dumped whole twice
  (on arrival and after Pass Time). The rings and lives were found in each save file
  (SYS-DATA 0x8F3C and 0x8994, the same in all four), then in memory as three exact copies of
  the save; SWA's chain (`CApplicationDocument` → member +0x138 → `CGameParameter` +0x94 →
  `m_pSaveData`) reaches the save data's copy from the static at 0x83356FB8 in all eight dumps.
  Read against the World Map's own screen:

  | Save | Lives | Rings | Sun level |
  |---|---|---|---|
  | 2023-07-15a | 3 ("03") | 1284 ("001284") | 3 ("lv3") |
  | 2023-07-19 | 6 ("06") | 2922 ("002922") | 5 ("lv5") |
  | near-end | 5 ("05") | 7778 ("007778") | 7 ("lv7") |
  | finished | 6 ("06") | 7919 ("007919") | 7 ("lv7") |

- **Run `r3-finished` (22:46-22:51):** the title, then the World Map, Pass Time held (night
  falls on the globe), A, A ("Go to the capital"): the Werehog in Spagonia at night, the HUD's
  7919 rings and "lv7". The change the game made itself: at the title the save data holds a blank
  save (lives 5, rings 0, Sun level 1), and the game writes the loaded save's (6, 7919, 7) into
  it when Continue loads it, the same object, read through the same chain. The game document's
  stage name (SWA's `CGameDocument`, its static 0x60 past the application document's, as in the
  title update) read `Town_EuropeanCity_Night` in the town's two dumps and nothing on the title.
- **Runs `r4-*` (22:52-23:00), the World Map without Pass Time, then A, A,** on 2023-07-19 and
  near-end: Sonic in Spagonia by day, the stage name `Town_EuropeanCity` in three reads 20 s
  apart in each, the HUD's rings and "lv" matching the save data's (2922 and 5; 7778 and 7),
  the lives the World Map showed (6; 5). On the title and the World Map the stage name is an
  empty string in the executable (read as no stage), and the blank save (5, 0, 1) at the title
  became the loaded one in both.
- **Run `r5-2023-07-19` (23:04-23:09), Pass Time held, then A, A:** the Werehog in Spagonia at
  night on a second save, the stage name `Town_EuropeanCity_Night` in five reads over two
  minutes, the HUD's 2922 rings and "lv5" matching the save data's.
- **Runs `r6-*` (2026-12-15 02:22-02:29), the finished and 2023-07-19 saves:** the World Map,
  Spagonia, its stage list, the first entry (Rooftop Run, by day): the stage name
  `ActD_EU` in five reads in each run, on the stage's own screen (Sonic in Spagonia's streets,
  the HUD's "06" lives matching the save data's 6). Run `r7b-finished` (03:04-03:11) entered it
  twice more and left it from the pause menu each time, back to the World Map, where the stage
  name is empty again (run `r7-finished`, 02:43-02:50, entered it once and its exits didn't
  take: the question was left on No).
- **Run `r10-finished` (03:17-03:23), Pass Time on the World Map, then Spagonia's stage list at
  night, its first entry (Rooftop Run's night act):** the Werehog in Spagonia's streets at night,
  the stage name `ActN_EUEvil` in all nine reads in the stage (over two and a half minutes), the HUD's
  "06" lives matching the save data's 6. Its other steps didn't land: the Werehog's pause menu
  has other entries, so the exit opened the skill list, and the globe's cursor didn't move for
  the D-pad (r7), a short (r7b) or long stick push, or RB, so no other country was reached.
- **The title and the World Map:** the byte at 0x833572D8 (0x320 past the application
  document's static, where SWA's title update keeps `ms_IsTitleStateMenu`) read 0 on the title
  screen and 1 on the World Map in runs r6 and r9 (both saves), r7 and r7b (finished) and r9b
  (2023-07-19); run `r8-2023-07-19` (02:50-02:54) read it from the title (about 30 s after boot)
  every 5-15 s: 0 on the start screen and its autosave notices, then 1 from the title's Continue
  menu (the change the game made) and on the World Map after it, in Spagonia's town and in its
  stage, and after leaving a stage for the World Map (r7b).
- **Lives in an action stage:** runs `r9-*` (02:54-03:03) and `r9b-2023-07-19` (03:12-03:16) in
  Rooftop Run: the HUD's lives "06" and the save data's 6 in every read in the stage, over two
  saves (and in r6's; both saves hold 6). In r9b alone a restart from the pause menu went
  through (r9's were left on No) and took a life: the HUD showing "05" and the save data 5 in
  the restarted stage, the change the game made, which is what ties the HUD to the save's
  count.
  Run `r9b-near-end` (03:23-03:28) did the same on a save holding 5 lives: the HUD's "05" and
  the save data's 5 in the stage, then "04" and 4 after its restart.
- The pointers the runs saw: the application document 0x400745A0, the game parameter and the
  save data at 0x4225xxxx and 0x43Bxxxxx-0x441xxxxx, a named stage's text at 0x40xxxxxx, the
  empty name in the executable at 0x8212D22C.
- Unit tests: `source.test.ts` (the chains, each pointer's failure, each bound's edges),
  `pack.test.ts` (the AI's facts, the Save layout), `places.test.ts` (the registry), and
  `plugin/live.test.ts` (the built plugin in the core's sandbox).
