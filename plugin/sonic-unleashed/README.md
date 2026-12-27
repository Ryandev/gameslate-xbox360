---
gameId: sonic-unleashed
title: Sonic Unleashed
builds:
  - id: 53450812.77A0CF1B
    label: Xbox 360 disc (title 53450812, media 77A0CF1B), no title update
    verification: shared_save
map:
  status: partial
  assetSource: local_rom
  geometry: vector_surfaces
  layers: mode_switched
  controls:
    panZoom: true
    rotate2d: true
    tilt3d: false
  player:
    position: true
    heading: true
    roomOrFloor: true
  actors:
    enemies: none
    npcs: none
    rivalsOrPlayers: none
  pins:
    exits: false
    collectiblesOrItems: true
    objectives: false
    pointsOfInterest: false
    autoHideCollected: false
    customNotes: false
    wayfinding: false
panels:
  vitals: [lives, rings]
  inventory:
    items: none
    equipment: false
    counters: true
    icons: rom
  missions:
    main: true
    side: false
    collectibles: true
  reference: [backstory, story_so_far, people, how_to_play, enemies, bosses]
  timelines: false
  ai:
    stateFacts: true
    chips: true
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

The cog's asset build reads the player's own `.iso` (`tools/assets.ts`) and builds a map of each
of the eight towns; nothing derived from the disc is committed. On the way it reads the Xbox
360's XDVDFS file system (`tools/disc.ts`, the game's executable's title and media ids checked
against the build), the Hedgehog engine's `.ar` archives, which the disc holds XMemCompress-packed
(LZX, `tools/xmem.ts`, written in a clean room from Microsoft's published LZX specification,
[MS-PATCH], with no other LZX implementation read), and the XML
files in them (`tools/stage-xml.ts`): each town stage's `Stage.stg.xml` (which navigation mesh
and set files it loads), the navigation mesh (`<mesh>.NAVI.XML` in `CmnTown_<town>.ar`) and the
object set files (`*OBJ.set.xml`) the medals are placed in. Run on the player's disc on the PC
(2026-12-20), all eight towns built in about 0.1 s each. A day act's map reads its own stage
archive (`#ActD_<stage>.ar`): its `Stage.stg.xml` (Sonic's start, its set files and which are on
as it starts, the path files it loads), its path files (`*.path.xml`: splines placed by scene
nodes, `tools/stage-xml.ts`) and its set files (`Medal.set.xml`, and the goal ring's). Run on the
player's disc on the PC (2026-12-22), the 20 day acts it holds built in 5 to 150 ms each; the
Adventure Packs' acts aren't on the disc and get no map. A night act's map reads its own archive
(`#ActN_<stage>.ar`) the same way: the Werehog's start (`<Evil>`), its path files, its medal file
and its areas' set files (`area<NN>_baseset`, `_gimmickset`, `_enemyset`). Run on the player's
disc on the PC (2026-12-22), the 12 night acts it holds built in 9 to 70 ms each.

An act's ground is read from the collision its `Stage.stg.xml` names (`<RigidBodyContainer>`): a
Havok 5.5.0-r1 packfile (`*.phy.hkx`) in the act's own archive, read by `tools/havok.ts`, whose
layout was worked out from the disc's files themselves, with no other reader's code. Its rigid
bodies' meshes (their triangles and the blocks held beside them), boxes and convex blocks are
placed in the world, a block's faces worked out from its points; each body's property `0x4b202b5a` says what it's made of, the
number its own name ends in. Over the 33 acts on the disc, every body named for a fall ("death",
"dead") reads 12 but one box of Rooftop Run's far below its course, which reads 0 and whose name says 12, and every sea 2
(2026-12-23): the name is read where the property is 0. `tools/ground.ts` draws the rest. Some acts also name finer files, one an area, that
their archives lack; those are read past.

The cog's "Pictures: Sonic, the Werehog, rings and medals" cuts the World Map panel's pictures
from `SystemCommonCore.ar` (`tools/hud-icons.ts`): DDS textures, DXT5 blocks in plain row order
(`tools/dds.ts`, written from the formats' published descriptions; the Xbox 360 files aren't
tiled). Sonic's head and the Werehog's are the two halves of `mat_comon_001.dds` and the ring is
the first turn of `mat_comon_002.dds`, at the cells the playscreen's and World Map's layouts
(`ui_playscreen.yncp`, `ui_worldmap.yncp`) cut; the Sun and Moon Medals are the two halves of
`mat_comon_006.dds`. Each is cut to what it draws, and a cell that draws nothing or draws on its
own edge (a picture running past it) fails the build. Run on the player's disc on the PC
(2026-12-22) in about 60 ms (SU-25, SU-26).

After the maps, the cog builds Ref's pictures of the people, the enemies and the bosses (SU-36):
"Pictures for Ref: characters", "Pictures for Ref: enemies" and "Picture for Ref: boss 1 of 7" and
on (these labels name nobody; the error of one that fails names its files). The disc holds no picture of them (its loose textures are
hints, items and loading screens), so each is a still of the character's own model
(`tools/ref-pictures.ts`): the model and its materials (`tools/model.ts`) stood as its own waiting
animation begins (`tools/pose.ts`), or, where it has none that fits, in another body's turns, seen
from in front and to one side, lit from above, with nothing behind it (`tools/still.ts`), up to
412 x 284 pixels. The layouts of the engine's models and materials, and of Havok's skeletons, were
read off the disc's own files; how Havok packs an animation is the format's, checked against those
files. No tool's code is used. In the plugin's
sandbox on the dev machine the characters took two to four minutes, the enemies up to two and
each boss about one, nearly all of it unpacking archives.

Decomp search (2026-12-14): no decompilation of Sonic Unleashed exists; hedge-dev/UnleashedRecomp
is a static recompilation (GPL-3.0, for the title update's executable: no code is taken from it,
only the stage archives' names its installer lists, which are ids) and hedge-dev/SWA its headers
(MIT), the leads this pack reads.

The disc's own executable is read too, as code (never committed): its image, dumped from the
headless Xenia's memory (run `r11-exe`, 2026-12-20, in the scratchpad only), disassembled for
the PowerPC around the save data's accessors (`CGameParameter`'s, the functions that load
`m_pSaveData` at +0x94). That settled #2 and found the Sun level wrong (Verification).

The place names follow the HedgeDocs id maps (hedgedocs.com, "Level IDs for Sonic Unleashed" and
"Town IDs for Sonic Unleashed"): which stage archive is which town, entrance, lab, act or boss.
The executable's own lists of the towns' and the first acts' names agree with them; the later
acts' numbering (which archive is "day act 1-2", say) follows HedgeDocs alone.

## Map

Each town has a map, built from the player's disc (`tools/town-maps.ts`): the floor the
town's navigation mesh covers (the streets its townsfolk walk), seen from above, filled, with its
edge drawn. It has two layers, "By day" and "By night", one per form, because each form loads
its own object set file: by night the town's Sun Medals, by day its Moon Medals, each a pin
where the set file places it ("Sun Medal 1"). A medal on a roof is off the floor; the map is
framed to take it in. A medal the save has
collected is ticked, in every town and act (SU-14): from the save data's record the game itself
names as the one it writes to there, one bit for each medal's `<Index>` in the set file, the pin's
id. A town keeps two records, its Moon Medals in the day's and its Sun Medals in the night's, and
both are read, so both layers' ticks show whatever the time of day.

In a town the player's place and heading are read live from the player's node and drawn on the
layer of the form (seen on screen in Spagonia and Holoska, and read and moved in Apotos, Chun-nan
and Shamar) (the position's room: 0 by day, 1 by night). The engine's yaw 0 faces +z,
which the map draws downward, and turns towards +x.

Each day act (Sonic's) the disc holds has a map too, built from the disc the same way
(`tools/stage-maps.ts`, SU-23): the course seen from above, drawn from the stage's own paths, the
guide path from the start to the goal in gold over the lanes Sonic runs on (side-view sections,
grind rails, quick-step lanes and dash paths) in grey, with a pin at the start ("Start"), at the
goal ring ("Goal ring"; two in Savannah Citadel's first act, whose two set files on at the start
each place one) and at each Sun and Moon Medal its medal file places ("Sun Medal 1", "Moon Medal
1"). Under the course lies the stage's own ground (SU-33): every floor of its collision seen from
above, the highest where two lie over each other, in four greys from low (dark) to high (light),
outlined, with its water in blue where nothing stands above it. That is what a device that can't
shade by height shows; the others show the same ground shaded by the player's height (below). The sheet a fall ends on, under a whole stage, isn't drawn. A long
act's road is narrow on its map: zoom in to see it either side of the gold line. The map is
picked by the act alone (the place the stage name gives), on one layer, "By day". Sonic's place
and heading are drawn there, read live through the towns' chain (SU-28: seen reading the act's
start and following the course in Rooftop Run's first day act, on two saves; Caveats). A
stage's first act by night is its own place since v0.2.17 ("Rooftop Run by night (Spagonia)",
SU-24), so the day act's map doesn't show at night.

Each night act (the Werehog's) the disc holds has a map of its own too (SU-27), under its own
place ("Rooftop Run by night (Spagonia)", "Dragon Road, night act 2 (Chun-nan)"), on one layer,
"By night": the guide path in gold over the bars and ledges the Werehog hangs from in grey, and
under both the act's ground and water, as by day, with
the objects his act's areas place as grey dots on it (rings, each ring of a line of rings,
enemies' spawn points, props and breakables, and the night's own gimmicks: bars, floors, doors;
cameras, sounds, effects, trigger volumes and unseen blockers are left out), with the pins "Start" (the Werehog's start), "Goal ring" and each
medal of its medal file. Windmill Isle's second night act has no paths, so its map is its dots and
pins. Where a stage writes its start in numbers that aren't plain ones (Dragon Road's and
Skyscraper Scamper's first night acts), "Start" sits at the guide path's first point, which in
every other night act lies by the start. Cool Edge's night act lists its medal file twice; each
medal is pinned once. The Werehog's place and heading are drawn there as Sonic's are by day (seen
in Rooftop Run's first night act, on two saves); the medal pins tick as in a town.
Entrances, labs, missions and bosses have no map.

**Shaded by height** (SU-34). In an act or a town, the ground at the player's height is always the
same mid grey, higher ground is lighter and lower ground darker, and the map shifts as they climb or
drop; where a course crosses itself, the part nearest their height is on top. The build hands the app
the ground's own triangles with their heights (`tools/heights.ts`), less what lies under water
(`tools/tiles.ts`), over one quiet outline taken from the triangles' own edges (`tools/outline.ts`).
The grey stops changing 200 of the game's units (about a metre each) from the player in an act, whose
ground rises and falls by tens round them, and 30 in a town, which is all but flat. No walls
are drawn: the collision doesn't say which the game shows and which stop the player unseen. Maps
built before this must be rebuilt from the cog.

**Drawn from the game's own ground** (SU-38, untested in play). Every town, by day and by night, and
every night act also has a picture for the app's Render, in the Outline's own frame: the stage's own
terrain models from straight above (`tools/drawn/`), with their own pictures, two of them blended
where the game blends them, times the light the game has baked on them, and one light curve for the
whole map. The ground is the Outline's, but in a night act a floor the
player can walk to from its course, medals or enemies goes before a higher one nobody is known to walk, so a hall shows its
floor and not its roof (SU-44); where both storeys are walked, as in Rooftop Run's houses, the upper one shows. A roof, a bridge or a tree over it is cut away at 2.5 of the
game's units, unless there's nothing else to show there (then it's drawn darker), and a thing no bigger than 6 units
any way (a barrel, a lamp post, a bush) is drawn whole. The picture goes on for a few steps past the
Outline's edge, dimmer, and no further (SU-40). Water is mostly one calm blue: from straight above,
the game's own surface is a mirror for its sky, near white by day. In Rooftop Run's first act by
night three models are houses the game shows only from afar, standing over the real ones; nothing
read in the disc's lists marks them, so any model with "lod" in its name is left out. What the
terrain doesn't draw is plain grey: a floor an object places, or one the game never shows.
A day act has no picture (SU-43): it's a long, narrow run whose gold line is the map, and Render
shows no line, so its Map opens on the Outline.

The Outline and the picture come from one asset and one read of the stage, and the player's own
place is built first. In a night act's Hybrid the app draws the guide path strongest, with the lanes and dots
fainter (SU-41); a town has only its edge drawn there.

**The painter's module** (`plugin/wasm/painter.wasm`, SU-42). Painting, unpacking the disc's
archives and filling the Outline's grid are loops over tens of millions of numbers, too slow in the core's
sandbox as JavaScript, so they're a WebAssembly module the core runs beside it. It reaches nothing
but its own memory: no file, no clock, no network. Its source is `tools/kernel/`, plain TypeScript over whole
numbers and decimals, turned into the module by this repo's own small compiler
(`tools/kernel/compile.ts`, which uses the `typescript` package to read it).

- After a change to `tools/kernel/`: `node tools/kernel/build.ts`, and commit the module with it.
- `tools/kernel/kernel.test.ts` compiles the source again and fails unless the checked-in module is
  the same, byte for byte, so what ships is what can be read.
- The same source also runs as plain JavaScript, and the tests hold the two to the same bytes; the
  Outline's grid is held to `tools/ground.ts`'s own loops, and the unpacking to `tools/xmem.ts`.

## Vitals, Inventory, Missions & Reference

Read live: where the game is (loading, the title, the World Map, or a town or stage), the place
(every town and its Entrance, the two labs, each act of each action stage by day and by night,
the missions, Eggmanland, Tornado Defense, and "A boss" for every boss, whose name would give
away who is fought), and whether it's day (Sonic) or night (the Werehog) there. In a town the
Save counters show the save's lives and rings held; in an action stage, the lives only, and beside
them "This stage" shows what the act's HUD counts for itself: its rings, its score and, by day, its
time (SU-29; the night HUD shows no time); in an entrance, a lab, a mission
or a boss, none (no run has looked at their HUDs). Each is shown as the game holds it, past what
play allows too (a hacked save's 100 lives; decided 2026-12-17), and signed, as the game reads
them (#2). The AI is told the place, the form and those values.

Missions lists each country's stages under its name: its day stage ("Rooftop Run by day"), its
night stage, its boss where it has one ("Spagonia's boss": who is fought is a spoiler) and, in
Spagonia, the first Tornado Defense, each cleared or not as the game's own flag for it says. A
country's heading and stages stay back until it opens on the globe (below spoiler level 3).
Eggmanland has its own heading (SU-17): "Eggmanland" (its one stage, cleared once both its day
and night clears are set), "Eggmanland's boss" and "Tornado Defense, part 2", the three its
Select stage list shows.
Inventory's Progress shows how many countries are open and how many towns visited (Eggmanland's
among the nine), each opening its list. These are the pack's own counts from the flags: the
globe panel's counters ("HOLOSKA 2/5") aren't understood yet, so they aren't shown. The AI is
told both counts. The flags are read wherever a save is loaded (the World Map, a town or stage),
once the save has been to the World Map.

Inventory's Medals shows the Sun Medals and Moon Medals collected (SU-15), the numbers in
brackets beside each "lv" on the World Map and a town's HUD: the save data's stage records'
medal bits, counted, read with the flags and shown with them. Beside each is its level (SU-30), the
"lv": the game works it out from the count alone, one step at 15, 30, 45, 60, 80 and 120 medals (the
same for both), and so does the pack. The AI is told all four.

Inventory's Levels shows the pause menu's Status page (SU-31): the Werehog's Combat, Strength,
Life, Unleash and Shield, Sonic's Speed and Ring Energy, and "EXP to spend", in the hundreds that page counts
("x24"). They show wherever the medals do. A level the page calls "MAX" shows as its number.
A level raised on the page shows at once; the experience spent shows when the page is left, as the
game writes it to the save only then.

Inventory's "Medals by country" shows, for Apotos, Mazuri, Spagonia, Chun-nan, Holoska and Shamar, each one's
Sun Medals and Moon Medals collected (SU-16): the numbers its globe panel shows before the
slash, every record of the country's number summed, its action stages' medals among
them. Each country's two counts wait, below spoiler level 3, for it to open on the globe. Empire
City and Adabat aren't shown: their numbers are tied to their panels on one save at most
(Verification). The AI is told each open country's counts.

Chat chips, each offered only where it fits: in a town, "Medals in <town>?" and "Who to talk
to here?"; in an action stage, "A better rank here?" as Sonic and "Fighting as the Werehog" at
night; on the World Map, "Where next?". None names a stage, boss or story turn, so none waits
for a reveal.

Ref reads like the game's manual (SU-18 to SU-22): Backstory (the opening, shown from the
start), The Story So Far (one part per country in the story's order, then Eggmanland and the last
battle), Characters, How to Play, Enemies and Bosses. Each part of the story, and each person first met
there, waits for the game's own flag: Apotos from the start, each other country once it opens on
the globe, Eggmanland once it opens, the last battle once Eggmanland's boss is cleared. The
game keeps no record of the enemies met, so below spoiler level 3 each is named once a stage that
places it is cleared (SU-37): a country's first act by night (by day for the Interceptor), or
Eggmanland's stage, by the stage's clear flag, as the disc's own set files place them
(`manual-text.ts`; `enemies.disc.test.ts` checks the table against the disc). The last battle
names them all. Deep Nightmare and Nightmare share a word, and Dark Bat Sniper and Dark Bat, so each
pair is named together, once a stage that places both is cleared. The enemies are this disc's own:
it has a Cure, a Power, a Fright, a Fire and a Lightning Master, and not the Wii version's plain Dark
Master. Beside each enemy, boss and person is its picture (SU-36), drawn only where its name is.
Bosses names each
country's boss and Eggmanland's, with its country and whether Sonic (by day) or the Werehog (by
night) fights it, once the game's clear flag for that boss is set (SU-22): no flag says a boss
was reached, so below spoiler level 3 it is a "?" until it's beaten, which the Reveal button
opens for a player stuck in the fight. Nothing else names a boss (Missions says "<country>'s
boss"). The names, countries and forms are where the Sonic Wiki Zone's boss table (this
release) and the Wii release's GameFAQs guides (angnix's boss tips, kylohk's stage lists, and
Data_Hunter's walkthrough naming each) agree. How to Play gives the Xbox 360's buttons by
day and by night: only a button that StrategyWiki's controls page and the Sonic Wiki Zone (the two
sources that name the Xbox 360's buttons; the three GameFAQs walkthroughs cover the Wii and
PS2 release) name alike, and that the PlayStation 3 manual puts on the button they pair
with it, or that the pack's own runs pressed (A to choose in a menu). The rest are left out
(Limitations). The text is ours, from those sources, Wikipedia, the LP Archive and the GameFAQs
guides where the versions share it.

### Feature checks

| Feature | Where | State |
|---|---|---|
| Place | the location, all tabs | read live ("Title", "World Map", "Spagonia", "Rooftop Run (Spagonia)", "Cool Edge, night act 3 (Holoska)", "Apotos Entrance", "A boss"; a stage name the table lacks shows as "A town or stage not named yet"); Spagonia's town, Rooftop Run's first acts, Holoska's town by night, Apotos's by day, Chun-nan's by night, Shamar's by day and night and Mazuri's by day seen on screen, the rest (untested) |
| Day or night | the location's variant | read live where the stage name says (not a boss's or Eggmanland's) |
| The manual | Ref: Backstory, The Story So Far, Characters, How to Play, Enemies, Bosses | written text (SU-18 to SU-22); each country's part and people wait for the country's open flag (read live, as Missions' headings do), the last battle for Eggmanland's boss clear flag, each enemy for the clear flag of a stage that places it (SU-37), each boss for its own clear flag (the flags Missions' "<country>'s boss" ticks by) |
| Chat chips | Chat | offered by place and form (SU-11); the prompts ask the AI, nothing is read for them |
| Lives, rings held | the Save counters, in a town | read live |
| Lives | the Save counters, in an action stage | read live |
| A stage's rings, score and time | Inventory, This stage, in a day act or a night act: "Rings in this stage", "Score", "Time" (by day only) | read live (SU-29); each matched the HUD as it changed in Rooftop Run's first acts on two saves (runs sustage-*); the other acts read the same objects (untested); the points a trick gives were added on no screen a run saw (untested) |
| Medal levels | Inventory, Medals: "Sun Medal level", "Moon Medal level" | worked out from the live counts (SU-30) by the game's own table; matched every "lv" the runs showed on five saves (the World Map's, two towns', and the Status page's where it was opened), and seen going up |
| Levels and EXP | Inventory, Levels: "Werehog: Combat" to "Sonic: Ring Energy", "EXP to spend" | read live (SU-31); the Werehog's matched the Status page on four saves, Sonic's on three, and all but Ring Energy as the game raised them |
| Town map | the Map, in a town, after the cog's "Map: Spagonia" (and the other towns) is built from the disc | built on the PC; Spagonia's checked against its own files and the screen, the player's place in Holoska seen on screen, a medal pin each in Apotos, Chun-nan and Shamar where the game picked the medal up (su7), the other three (untested) |
| Player arrow | the Map, in a town: the arrow's place and the way it points, on "By day" or "By night" | read live |
| Player arrow in an act | the Map, in a day act ("By day", Sonic) or a night act ("By night", the Werehog), once its map is built: the arrow at the act's start, then following the course as the player runs | read live (SU-28): the chain read each act's start and moved along its course in Rooftop Run's first acts (runs suarrow-r2 to r5); no run has looked at the arrow on the Map (untested) |
| Night act map | the Map, in a night act, after the cog's "Map: Rooftop Run by night (Spagonia)" (and the other night acts) is built from the disc: the course in gold and grey, grey dots for the act's objects, the pins "Start", "Goal ring", "Sun Medal 1", "Moon Medal 1" on "By night"; Map Options hide each kind of pin (the dots stay) | built on the PC (SU-27): all 12 night acts on the disc built and their course, objects, start, goal and medals drawn (scratchpad only); no run has opened one on the Map (untested) |
| Day act map | the Map, in a day act, after the cog's "Map: Rooftop Run (Spagonia)" (and the other day acts) is built from the disc: the course in gold and grey, the pins "Start", "Goal ring", "Sun Medal 1", "Moon Medal 1"; Map Options hide each kind ("Start", "Goal ring") | built on the PC (SU-23): all 20 day acts on the disc built and their course, start, goal and medals drawn (scratchpad only); no run has opened one on the Map (untested) |
| Drawn map | the Map's Render, in every town by day and by night and every night act, after the cog's "Map: Spagonia" (and the others) is built from the disc | built on the dev machine from the disc's files (SU-38) and looked at there; not opened on the PC or beside the game (untested in play) |
| Eggmanland's clears | Missions, under "Eggmanland": "Eggmanland", "Eggmanland's boss", "Tornado Defense, part 2" | read live (SU-17): the positions are the disc's flag list's clear flags for Eggmanland's day act, night act and boss and for the second Tornado Defense (`flags.disc.test.ts`); the saves only show all four set together (near-end, finished, the list showing all three cleared) or all unset (the three saves without Eggmanland), so which flag is which comes from the names, and the stage counting as cleared only with both its day and night flags is the pack's choice, no save having one without the other (untested in play) |
| Stage clears | Missions, under each country ("Spagonia": "Rooftop Run by day", "Rooftop Run by night", "Spagonia's boss", "Tornado Defense, part 1") | read live (SU-12); matched the Select stage lists on two saves (untested in play) |
| Countries open, towns visited | Inventory, Progress: "Countries open", "Towns visited", each opening its list | read live (SU-13), counted from the flags; matched the globe on two saves (untested in play) |
| Sun and Moon Medals | the Map's pins in a town, yellow "Sun Medal 1" by night, blue "Moon Medal 1" by day; each kind hides in Map Options ("Sun Medals", "Moon Medals") | where the disc places them; ticked once collected in every town and act (SU-14), read live from the record the game names; seen as the game picked a medal up in Spagonia (su5-medal, su5-night), Apotos, Chun-nan and Shamar (su7) and in Rooftop Run's first act by day and by night on two saves each (sustage-med1 to med4); the other towns' and acts' (untested) |
| Medals by country | Inventory, Medals by country: "Spagonia: Sun Medals", "Spagonia: Moon Medals" (and Apotos, Mazuri, Chun-nan, Holoska, Shamar) | read live (SU-16): each country's record sums matched its globe panel's counts on two saves or more (Spagonia 2023-07-15a, 2023-07-18-ec, near-end; Holoska 2023-07-19, finished; Apotos and Chun-nan near-end, 2023-07-18-ec; Shamar near-end, finished; Mazuri near-end, 2023-07-19); the pickups in su5-medal, su5-night, su7-apotos and su7-chun-nan2 changed Spagonia's, Apotos's and Chun-nan's sums, su7-shamar-day and sustage-shamar changed Shamar's, while Holoska's rests on its panels alone and Mazuri's on its panels and the record id the game holds in the village (no medal was seen picked up in either) |
| Medals collected | Inventory, Medals: "Sun Medals", "Moon Medals" | read live (SU-15): the records' sums matched the World Map's counts in the five saves' files and in memory on 2023-07-15a, rising with the HUD's as a Moon Medal and a Sun Medal were picked up (su5-medal, su5-night) |

### Untracked

| Value | Why | What lifts it |
|---|---|---|
| The globe panel's first counter ("3/12", "2/5") | not reproduced from the flags (run su5 and su6) | working out what it counts |
| Extra acts | the flags are there (six by day and three by night a country), but the shared saves clear one at most a country: Shamar's day list shows a second act cleared with its one day extra-act flag set, the third (runs sur1-lists-ne, sur1-lists-fin), so the flag's number isn't the list's | a save with more of a country's extra acts cleared, its list read beside the flags |
| Dark Gaia | its list entry shows on the finished save only, beside one of its two flags (the other is set on near-end too, with no entry) | a second save past the last battle |

What was ruled out, so a next search starts past it:

- **Sun and Moon levels.** The four saves' World Map screens show Sun 3 (34),
  5 (73), 7 (124), 7 (124) and Moon 3 (39), 5 (71), 6 (117), 6 (117), the numbers in brackets
  the medal counts. Across the four SYS-DATA files, no u32, u16 or u8 holds the Moon levels or
  either count. The counts are sums of bits spread over the stage records (found 2026-12-21,
  Verification), which the 2026-12-15 search for a run of bits missed. The one match, the
  save data's 0x85BC for the Sun level (shipped as it until v0.2.3, and matching a fifth save,
  2023-07-18-ec's lv5, in run r12), is the Werehog's Strength level: run r13 set it to 12 and the
  World Map, Pass Time and the town at night still showed "lv7 (124)" (Verification). The game
  works both levels out from the medal counts (found in its code 2026-12-23, SU-30).
- **A stage's time.** The static 0x833572F0 (f32 seconds) matched the HUD's timer to 0.07 s in
  eight reads over two saves and held still while paused, but after a Restart it ran 3.4 s
  ahead of the HUD (29.80 against "00:26:40", 36.00 against "00:32:63"): it counts from the
  stage's load, not the HUD's start, so it isn't what ships (SU-29's is the word the HUD prints).

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail.

- **Medal pins' ticks (untested in Mazuri, Holoska, Empire City, Adabat and every act past Rooftop
  Run's first two):** the pins tick from the save record the game itself names as the one a picked-up
  medal goes into. Runs saw medals go into it in Rooftop Run's first acts, by day and by night, and
  in Shamar, and into the same kind of record in Spagonia, Apotos and Chun-nan, where the word
  naming it wasn't read. In Mazuri it named the village's record, all of whose medals the saves hold.
- **Night acts' maps (untested):** as the day acts' below, and in Dragon Road's and Skyscraper
  Scamper's first night acts the "Start" pin is the guide path's first point (their stage files
  write the start in numbers that aren't plain ones).
- **Day acts' maps (untested):** each day act's ground, course, start, goal ring and medals are drawn
  from the disc. One run has held the start of Windmill Isle's first act against the game's screen, and
  nothing past it; none has reached water, a roof or a bridge the map draws. The player's arrow is read in every
  act by the towns' chain, checked against the screen in Rooftop Run's first day and night acts and at the
  start of Windmill Isle's first only.
- **Drawn maps (untested in play):** the pictures were built from the disc and looked at on the dev
  machine, not beside the game. A boulder or a tree too big to be drawn whole is cut open at head
  height, showing the shaded ground under it.
- **The other three towns' maps (untested):** all eight are built the same way, but Empire City's
  and Adabat's haven't been entered in a run, and Mazuri's was entered without checking its map; the player's place is read in every
  town by the same chain (walked in Spagonia and Holoska, moved onto a medal in Apotos, Chun-nan
  and Shamar).
- **Stage clears, countries and towns (untested in play):** the flags matched the game's own
  Select stage lists and globe on two saves, but no run has seen one change as it's played (a
  stage cleared, a town entered for the first time): no shared save has a country open and its
  town unvisited (runs su5-survey-*), and a run that wrote a visit flag to 0 first (su5-visit)
  is exploration, not evidence.
- **Pictures need the cog's build (untested in the app):** Items' counters, the tab bar and Ref
  draw the World Map panel's pictures once the cog's "Pictures: Sonic, the Werehog, rings and
  medals" is built from the disc, and words until then. They were cut from the player's disc and
  matched the World Map's screen, but no one has looked at them in the app on the PC yet. So do
  the pictures of Ref's characters, enemies and bosses, built after the maps from the disc's
  models; each was looked at, beside its entry in the app too, on the dev machine only.
- **This stage's rings, score and time (untested past Rooftop Run):** they matched the HUD in its
  first day and night acts only; the other acts read the same objects. A trick's points weren't
  seen added by day (no run did a trick).
- **Places beyond six towns and Rooftop Run's first acts (untested):** they're named from the
  game's stage names and the HedgeDocs id maps, and other towns show the save's values as
  Spagonia does, but no run has reached them. The towns runs have entered are Spagonia's,
  Holoska's by night (su6), Apotos's by day, Chun-nan's by night, Shamar's by day and night
  (su7) and Mazuri's by day (sustage-mazuri); the globe is steered with short stick holds (Verification).
- **The title's Continue menu** shows as "World Map" for its few seconds.
- **Back to the title from the World Map (untested):** no run has gone that way, so the title
  could read as the World Map after it.

## Limitations

- **Not tracked:** a night act's time (its HUD shows none); the shops, the Gaia Gates and the townsfolk's missions; the
  extra acts and Dark Gaia (their flags are read but not shown); the globe panel's counters.
- **Not shown:** in How to Play, the buttons the sources don't agree on three ways: Lightspeed
  Dash (Y in both Xbox 360 sources, but the PlayStation 3 manual's scan gives it two different
  buttons), Quick Step (LB and RB), the Werehog's dash (RT, or either trigger), straight attacks
  (Y), guard (LB) and Unleashed Mode (RB), each named alike by the two Xbox 360 sources only (the
  manual's scan can't be read there); Pass Time on the World Map (X in StrategyWiki alone); the
  pause menu (Start in the two Xbox 360 sources alone). In Ref, Chip has no picture (none of the
  archives looked in holds his model), and Sonic's is his head from the World Map's panel. A still
  isn't the game's own light: metal reflects nothing, glows are left out, and the Masters and the
  Titan are drawn without what they carry.
- **Not shown:** in Ref, an enemy's tip (only the Wii version's GameFAQs guides give them, and
  that version's stages differ), the stages it's in, and the kinds with no entry: the Red ones
  (Dark Fright, Killer Bee and Rex), the Evil Flower, and by day every robot but the Interceptor; an
  enemy met only in a later act or in a stage not yet cleared, below spoiler level 3; the order of the story's middle
  countries beyond what the Missions show (the sources disagree on Mazuri against Spagonia and
  Holoska against Chun-nan, so no part says which came before); what the medals open in this
  version (the sources disagree); a person's first meeting where fewer than three sources place
  it (Amy Rose's is drawn with Spagonia's, Tails' and Professor Pickle's too).
- **Not shown:** in Ref's Bosses, a boss's tip (the fights differ between this release and the
  Wii's, whose guides alone give them), the Tornado Defense's machine (only the Sonic Wiki Zone
  names it), the last battle's two forms (the story's last part tells the last battle), and
  a boss before it's beaten, below spoiler level 3 (no flag says it was reached). A map of an entrance, a lab, a mission or a boss, and
  the player's place there, in Tornado Defense and in Eggmanland: the chain to the player was
  checked in towns and in day and night acts only, so it's read only there (in Tornado Defense it
  reads no player at all). An act's ground is
  its stage's collision: what an object is by itself (a moving platform, a bridge that falls, a
  breakable floor placed by the set files) isn't drawn, nor round posts, nor any wall; a gentle beach can lack
  the ground's thin outline where it meets the water. On a device that can't shade the map by height, under a roof or a
  bridge the higher floor hides the lower. Some ground is scenery the player never
  reaches (the far streets round Skyscraper Scamper). In Arid Sands', Dragon Road's and Skyscraper Scamper's
  first night acts the guide path runs on past the goal ring, as the disc draws it. Empire City's and
  Adabat's medal counts. Townsfolk, shops and the Gaia Gates on the map. Pictures: the counters
  draw only the World Map panel's five (Builds & Asset Extraction); Progress's countries
  and towns have none, and the lives show Sonic's head by night too, where the World Map's
  panel draws the Werehog's (a counter takes one picture).
- **Can be wrong:** the title's Continue menu (the few seconds before the World Map) shows as
  "World Map": the flag that tells the title from the World Map turns on with that menu. "Where next?" is offered there, and while any stage loads after the title (a town's load into an act too). The
  flag was seen going from 0 to 1 only on the way in from the title; going back to the title
  from the World Map wasn't run, so the title could read as the World Map after it. The save's
  values don't show on the title or the World Map (the title holds a blank save until a save is
  loaded). A stage name the table lacks (a DLC act it doesn't list, say) shows as "A town or
  stage not named yet", with no day or night and none of the save's values. A stage name with no
  save data behind it is refused, never shown as loading. The places but Spagonia's town and
  Rooftop Run's first acts are named from the table with no run on them (Caveats). A town's
  floor is its navigation mesh, the ground its townsfolk walk: a rooftop or ledge the player
  reaches but no townsperson does is off the drawn floor (the medals there are still pinned).
  While the player's place isn't read (the moments a town or a night act loads, or a chain that
  reads wrong in a town or act no run has walked, which drops the player's place alone and keeps the
  town or act and its counters), a town's Map shows the "By day" layer, at night too. Notes and pins saved on a stage's first act by night
  before v0.2.17 show on its first act by day: the two shared a place until then (SU-24).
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
| 2023-07-18-ec | `https://github.com/xenia-canary/game-compatibility/files/12079206/` | `074cbbe05a7b149f178e3a4b5a15b067bb051c69` |
| 2023-07-19 | `https://github.com/xenia-canary/game-compatibility/files/12098055/` | `f661b78071d7cccb318741b9e8ce6284910d9065` |
| near-end | `https://github.com/xenia-canary/game-compatibility/files/12228812/` | `964e82c0248272143e2c6f62190b6a0df0eb0f22` |
| finished | `https://github.com/xenia-canary/game-compatibility/files/12266892/` | `f3a92d256c5e887f10f1ce4f3daba4a4092f7d78` |

- **Runs `r2-*` (2026-12-14 22:34-22:42), four saves to the World Map,** each dumped whole twice
  (on arrival and after Pass Time). The rings and lives were found in each save file
  (SYS-DATA 0x8F3C and 0x8994, the same in all four), then in memory as three exact copies of
  the save; SWA's chain (`CApplicationDocument` → member +0x138 → `CGameParameter` +0x94 →
  `m_pSaveData`) reaches the save data's copy from the static at 0x83356FB8 in all eight dumps.
  Read against the World Map's own screen:

  | Save | Lives | Rings | 0x85BC, once shipped as the Sun level |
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
  twice more and left it from the pause menu each time for the World Map, where the stage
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
- **#2, how the game reads the words (run `r11-exe`, 2026-12-20 13:06):** the executable's
  image dumped from memory at the title (scratchpad only, never committed) and its code read
  where it loads the save data's fields. The lives (0x8000) are signed: the code that sets them
  takes a minimum with `cmpw` (0x825162C0) and the code that adds them caps them with
  `cmpwi 99` (0x82516E04). The rings (0x85A8) are signed: a shop's price check compares them
  with `cmpw` (0x82B22F48), and two screens print them with `"%d"` (0x82B27A74, 0x82B29654).
  `source.test.ts` (SU-07) reads 0xFFFFFFFF as -1; it fails with the reads unsigned.
- **0x85BC isn't the Sun level (runs `r12-2023-07-18-ec` 13:13 and `r13-finished` 13:18,
  2026-12-20).** The game's debug parameter table names 0x85B4 to 0x85DC as the Werehog's
  levels (EvilLevelCombo, EvilLevelAttack at 0x85BC, Life, Unleashed, Shield) and EvilExp, and
  the Werehog's code indexes a per-level table with 0x85BC. r12 matched it again by chance
  (World Map "lv5", 0x85BC 5). r13 wrote 12 into it on the World Map (the headless profile's
  copy in memory only, not the save file): the World Map, after Pass Time and in the town at
  night still showed the Sun's "lv7 (124)" and the Moon's "lv6 (117)", and the save data still
  read 12. So the pack no longer shows it (SU-08).
- **The stick reaches the game (r13):** held up in Spagonia's town at night, the Werehog
  walked forward; the right stick turned the camera. On the World Map's globe neither moved the
  cursor in r12 (the D-pad, either stick, LB, RB), as in r7, r7b and r10.
- **Place names (2026-12-20):** the stage ids are the archive names UnleashedRecomp's installer
  lists for the disc (ids, not its code), named by the HedgeDocs id maps; the executable's own
  lists of the towns' archive names and the first acts' agree. Only the four seen above were
  read on screen; `places.test.ts` (SU-06) holds the table.
- **The player's place and heading (runs `r15` to `r18`, 2026-12-20, Spagonia).** The numbers
  are in the runs' logs, not here (data-licensing.md). Run `r15-finished` (15:01): the Werehog in
  Spagonia at night, four whole-memory dumps: standing at the town's entry, after the stick held
  up 2 s, up 2 s again, right 1 s. Of the float triples that moved like a walk, the one in all
  four that began at the stage's own start (its `Stage.stg.xml`, read from the disc on the PC)
  and sat in a `CMatrixNodeTransform` (SWA: rotation, then position, then a matrix holding it
  again) was the node; its quaternion's yaw matched the start's at the start and, while walking,
  the walk's own direction from the position's steps (within 3 degrees). A reverse pointer search
  from the node gave about 1,000 chains of depth 3 and 4 to a static; in run `r16-finished`
  (15:12, Sonic by day, a new session, the node elsewhere) only `0x83352654 → +0xC → +0x10` still
  reached a node of that vtable, which read the day start and moved as Sonic walked. Run
  `r17b-finished` (15:22, night) read it through that chain at the start and after a walk, then
  poked it: written to Sun Medal 1's place from the set file, the screen showed the Werehog moved
  at once (the camera against a wall there), and the game kept it (four seconds later, settled
  onto the ground); written back to the start, he stood there again. Run `r18-2023-07-19`
  (15:29), a second save, Sonic by day: the chain read the start, then a new place after the
  stick held up and another after it held right, the screen showing him walk and turn.
  `source.test.ts` (SU-09) holds the chain, each pointer's failure and the heading, on made-up
  values.
- **The player's place in the acts (runs `suarrow-r2` to `r5`, 2026-12-22, Rooftop Run's first
  acts).** The numbers are in the runs' logs, not here. Each run went from the World Map through
  Spagonia's "Select stage" to its first entry (a save's list shows only the acts it has cleared:
  `suarrow-r1`, on 2023-07-15a, listed Tornado Defense alone, where the chain's second word isn't
  a pointer) and read the chain every 5 s from the moment it was picked. By day (`r2` on finished,
  `r4` on 2023-07-19) the node was the matrix node and read Sonic's start from the act's own
  `<Sonic>` start exactly, through the load and the start countdown; it then moved with his opening run and
  with the stick held up twice, each read on the act's guide path as the map draws it, a stretch
  of the course along it by the end, while the screen showed him run down the streets
  and the HUD's timer and rings counted. By night (`r3` on finished, `r5` on 2023-07-19) it read
  the Werehog's `<Evil>` start exactly, then moved as he walked down the street to the plaza and
  turned (close to the guide path, which curves where he walked straight on). During a
  night act's load the chain held 0 (`r5`) or 0xFFFFFFFF (`r3`) for its node or second object:
  no place is drawn then, and the 0xFFFFFFFF is refused as a wrong read before anything past the
  guest's 4 GiB is read (it would have lost the whole sample). The stage name's, the save data's
  and the flags' chains check each pointer the same way, through the same check, though no run
  has shown such a word in them. The node's yaw pointed the way each
  run moved (by night within 3 degrees; by day within about 20, the course curving between reads),
  so the heading is the town's. `source.test.ts` (SU-28) and `tools/stage-maps.test.ts` hold it
  on made-up values.
- **The World Map panel's pictures (2026-12-22, the player's disc on the PC, scratchpad only):**
  `SystemCommonCore.ar`'s textures are the PC's DDS, DXT5, little-endian and untiled: decoded as
  stored, the HUD textures draw clean pictures, and decoded with the Xbox 360's 16-bit byte swap
  they're noise. The layouts' sprite cells, read as fractions of their textures from
  `ui_playscreen.yncp` and `ui_worldmap.yncp`, put Sonic's head and the Werehog's at the halves of
  `mat_comon_001.dds` and the ring's turns 60 pixels apart in `mat_comon_002.dds`. The five cut
  pictures matched the World Map's panel in runs su7-shamar-day (by day: Sonic's head, the ring,
  the Sun and Moon Medals) and su5-night (by night: the Werehog's head); every cell drew clear of
  its edges. `tools/dds.test.ts` and `tools/hud-icons.test.ts` use hand-made textures.
- **Ref's pictures and the enemies' stages (2026-12-24, files of the player's disc, scratchpad
  only):** every picture was drawn from the disc's own archives and looked at beside its entry: the
  models stand whole, in their own colours, in the pose their animation begins with. Which model is
  which enemy is the archive's and the model's own names (Spooky is the Dark Fright, Reckless the
  Little Rex, Float the bats, the big chaser the Interceptor, whose two arms and laser the guides
  describe). A stage's set files place an enemy by its own object or by a hole it climbs out of,
  which holds the enemy's number; the numbers' order was read from the game's executable, and it
  agrees with the enemies placed by name. An act's areas after its first start switched off in its
  stage file and come on along the course, so they count; a mission's and a harder mode's files
  don't. `enemies.disc.test.ts` checks the stages against a disc image, and that every picture
  draws; that each picture is the right character was checked by eye alone. The other tests use
  hand-made files.
- **The day acts' maps (2026-12-22, the player's disc on the PC, scratchpad only):** of the 46
  day act stage names, 20 have their archive on the disc (the rest are the Adventure Packs'). In
  every one, the path files' knots placed with their nodes' rotation read as x y z w lie nearer
  the act's rings than read as w x y z. The guide path starts by Sonic's start where an act has
  both, and ends by the goal ring in the first acts but Windmill Isle's and Savannah Citadel's
  (the second of its two goal rings is the nearer). Every act's medals are in its medal file but
  Windmill Isle's first, which places none. Dragon Road's stage keeps a mission's start in a
  comment inside `<Position>`; comments are skipped (the town maps built the same with them
  skipped). All 20 rendered in the scratchpad: each a course with its start, goal and medals on
  or by it, but in a few short acts whose paths cover part of the course (Arid Sands' second act,
  Dragon Road's third), where medals sit off the drawn line. The numbers are in the run's logs,
  not here (data-licensing.md). `tools/stage-maps.test.ts` and `tools/stage-xml.test.ts` build
  hand-made acts.
- **The night acts' maps (2026-12-22, the player's disc on the PC, scratchpad only):** of the
  28 night act stage names, 12 have their archive on the disc (the rest are the Adventure Packs').
  None has a `<Sonic>` start; each has an `<Evil>` one, and where it reads as plain numbers the
  guide path's first point lies by it. Two write theirs otherwise (an `f` after a number, a number
  with two points), so their "Start" is the guide's first point. The lanes are the hang paths
  (`@HG`, some numbered); the others are cameras'. Every act's medals are in its medal file. All 12
  were built by `tools/assets.ts` under Node and rendered in the scratchpad: each a course with its
  start, goal and medals on or by it, but Windmill Isle's second (no paths: its objects and pins
  only) and the three first acts whose guide path runs past the goal ring (Map). The day acts and
  towns built in the same run, unchanged. A line of rings lists its copies before the ring's
  own position, so the reader cuts them out before reading it, and draws each copy. The numbers stay in the run's logs (data-licensing.md);
  `tools/stage-maps.test.ts`, `tools/stage-xml.test.ts` and `tools/assets.test.ts` build hand-made
  acts.
- **The acts' ground (2026-12-23, the player's disc on the PC, scratchpad only):** all 41 maps (33
  acts, 8 towns) were built by the built bundle in the asset sandbox, on the PC at low priority and
  under load: up to 12 s a map, about 250 MB. Every act's drawing was looked at: ground, water,
  roofs and bridges lie under its course. Ten were looked at in the app at phone and iPad size
  (Rooftop Run, Skyscraper Scamper, Cool Edge by day and night, Windmill Isle by day, Dragon Road
  and Jungle Joyride by night). One has been compared with the game's own screen (below).
  `tools/havok.test.ts`, `tools/ground.test.ts` and `tools/stage-maps.test.ts` build hand-made
  collision.
- **An act's ground against the screen (run `maplive-mlsu1`, 2026-12-23 22:15, the near-end save,
  Windmill Isle's first act by day, nothing written):** the released 0.2.25 in the app itself, on a
  daemon of its own with the maps its own build made, pictured at phone and iPad size beside the
  game's screen. The arrow began at the "Start" pin and followed Sonic down the valley, pointing the way he
  ran; all 153 places read lay on the drawn ground. Held straight on where the valley bends, he ran into the rocks
  on his right and stayed there: the arrow stood at that side's edge, about 3 of the game's units inside it.
- **Shaded by height (2026-12-23, the player's disc, scratchpad only):** all 41 maps built with their
  heights, the largest Cool Edge's first day act at 49,845 triangles (the limit is 100,000, so none is
  simplified). In the app itself on made-up positions, at phone and iPad size: Windmill Isle, Rooftop
  Run by day and night, Skyscraper Scamper and Spagonia looked at, and Cool Edge moved through ten times
  a second on an iPad-sized screen at 60 frames a second, whole and zoomed in. All 153 places run
  `maplive-mlsu1` recorded lie within 0.05 of a unit of the ground's height under them, so the grey is
  measured from Sonic's feet. No run has watched the shading on the PC (untested).
- **The town maps (2026-12-20):** `tools/assets.ts` run under Node on the player's disc on the PC
  built all eight towns (scratchpad only); Spagonia's floor holds the start and the walks above,
  and its Sun Medal 1 pin sits where r17b's poke put the Werehog. `tools/*.test.ts` and
  `plugin/assets.sandbox.test.ts` (the built bundle in the core's asset sandbox) build hand-made
  discs.
- **The game's flags (runs `pcrun-su5` 22:26 and `pcrun-su6` 22:31, 2026-12-20).** The
  executable's code (run r11's image) looks a flag up by its name in FlagList.xml (0x82501478),
  then reads it by id (0x824ffe00): the flag object's static 0x83357008, its vector of bool
  records at +0x28 to +0x2C, 8 bytes an entry, the value a byte 4 into the entry's record, the id
  the flag's place among the list's bool flags (its parse at 0x82506c0c makes one record per bool
  flag, in order). FlagList.xml was read from the player's disc on the PC (scratchpad only): 547
  bool flags, as many records as the vector held in every read. On the World Map and in a town on
  two saves, every value was 0 or 1, and the clears, opens and visits matched the game's screens:
  the 2023-07-19 save (su5) with seven countries open (all but Adabat and
  Eggmanland) and their towns visited, Spagonia's Select stage list showing Rooftop Run, its boss
  and Tornado Defense (day, night, boss and Tornado Defense flags set) and Holoska's showing its
  stage and boss, with no extra acts on either list and no extra act's flag set; the finished save (su6) with all nine open and visited. The positions the pack reads (`flags.ts`) were checked
  against the disc's list by `flags.disc.test.ts` (2026-12-21; it compares a digest, so the
  names stay on the disc; run it with `SONIC_UNLEASHED_FLAGLIST` set whenever `flags.ts` changes). A stage clear or a
  country opening hasn't been seen to change in play (Caveats), nor a town's visit (below). The globe panel's first counter (3/12, 2/5) matched no count of the flags.
- **More saves' flags (runs `su5-survey-*`, 2026-12-21 03:18-03:26):** the near-end,
  2023-07-18-ec and 2023-07-15a saves to the World Map, the flags read on arrival
  and 20 s later: every value 0 or 1, none changed on the World Map alone, and on no save was a
  country open with its town unvisited (so no save offered a first visit to watch).
- **A town's visit flag written back (run `su5-visit`, 03:27; exploration, not evidence: the
  probe wrote the flag under test, which the Xbox 360 row's poke rule forbids):** the
  2023-07-18-ec save on the World Map, Spagonia's visit flag (position 241) read 1. The probe wrote
  it 0 (the headless profile's memory only), and it read 0 again 10 s later, the World Map
  leaving it alone. A, A into Spagonia's town (Sonic in its streets by
  day, the stage name `Town_EuropeanCity`) and it read 1: the game writes it on the way in, a lead for a first visit on a save that has one. Of the
  547 flags no other changed then, nor in six walks about the town with A pressed after each.
- **The medals (the save files, 2026-12-21; run `su5-medal`, 03:32).** Each save's SYS-DATA
  holds, from 0x994 (the save data's start), 512 records of 0x40 bytes: an id, then two words of
  bits. Summing the bits over every record gives the World Map's counts on all five saves, the
  first word the Moon Medals and the second the Sun Medals:

  | Save | Sun Medals (World Map) | Moon Medals (World Map) |
  |---|---|---|
  | 2023-07-15a | 34 ("lv3 (34)", su5-medal, su5-night) | 39 ("lv3 (39)") |
  | 2023-07-18-ec | 71 ("lv5 (71)", su5-visit) | 71 ("lv5 (71)") |
  | 2023-07-19 | 73 ("lv5 (73)", r2) | 71 ("lv5 (71)") |
  | near-end | 124 ("lv7 (124)", r2) | 117 ("lv6 (117)") |
  | finished | 124 ("lv7 (124)", r2) | 117 ("lv6 (117)") |

  An id is a country's number times 10,000 plus the stage's. The globe panel's own counts per
  country tie two numbers to their countries: Spagonia (5) "02/30" Sun and "03/35" Moon on
  2023-07-15a and "06/30", "10/35" on 2023-07-18-ec; Holoska (9) "18/22", "15/22" on 2023-07-19
  and "19/22", "15/22" on the finished save, each the sum of that number's records. The others
  follow from which numbers each save has records for (the countries it has opened) and from
  their action stages' medal counts (a boss stage's two Sun and three Moon, say); the day town's
  record is the number's 10 (its Moon Medals' word), the night town's 1010 (its Sun Medals').
  Run `su5-medal` loaded 2023-07-15a, whose Spagonia day record held Moon bits 0, 1 and 3, and
  went into Spagonia's town by day; the probe moved Sonic to the place the day set file gives
  the medal of `<Index>` 2 (exploration, as r17b did), and within a second the HUD's Moon count
  went from "lv3 (39)" to "lv3 (40)" and the record's word from 0b1011 to 0b1111, in memory,
  without a save: the game picking the medal up set its index's bit. Moving him to a night-only
  medal's place by day changed nothing, as it should (no such medal is loaded by day).
  Run `su5-night` (03:49) loaded the same save, whose Spagonia night record (51010) held Sun bits
  0 and 2; Pass Time on the World Map, A, A into the town at night (the stage name
  `Town_EuropeanCity_Night`, the Werehog in its streets, the HUD "lv3 (34)" and "lv3 (39)"). The
  probe moved the Werehog to the place the night set file gives the medal of `<Index>` 1, and
  within a second the HUD's Sun count read "lv3 (35)", the record's Sun word went from 0b101 to
  0b111 and the records' Sun total from 34 to 35, the Moon's staying 39: the Sun word, the night
  town's 1010 and a second medal's index each seen in a change the game made.
  Runs `su5-globe-ec` and `su5-globe-ne` (03:52-03:58, the 2023-07-18-ec and near-end saves,
  the World Map, the stick held right 4 s nine times) and `su5-globe2` (04:00, 2023-07-18-ec,
  the D-pad's Right eight times, the stick pushed 0.5 s four times): the panel showed Spagonia's
  only, "06/30" and "10/35" on 2023-07-18-ec and "13/30" and "10/35" on near-end, number 5's
  record sums on each; the holds spun the globe past the other countries without stopping, and
  the D-pad and short pushes left it on Spagonia. So these runs tied only Spagonia (three saves)
  and Holoska (two) to their numbers; the su7 runs below steered the globe and added three.
- **Apotos, Chun-nan and Shamar (runs `su7-*`, 2026-12-21 09:02-09:47, the near-end save, then
  2023-07-18-ec).**
  Steering the globe (su7-globe, su7-globe2, su7-globe3): from a country the panel shows, a 1 s
  stick hold steps to the next country that way when one is near (Spagonia, Down: Mazuri), else
  leaves the globe between countries; two 0.5 s holds back to back steer it diagonally (Spagonia,
  Left then Down: Apotos); the shoulder buttons and the right stick do nothing. Each panel's
  counts were its number's record sums: Mazuri (1) "15/27" Sun and "16/26" Moon, Empire City (7)
  "08/20", "12/20", Apotos (6) "17/23", "15/20", Shamar (8) "21/24", "16/26", Chun-nan (3)
  "17/28", "15/26". Each country keeps its own time, its flag's badge a sun or a moon, and Pass
  Time on a country's panel turns that one. Then, in each run, the save's records read in the
  town, and the probe wrote only the player's position (the stage, as su5-medal did: never a
  record) onto the place the town's set file gives a medal its record lacked:
  - `su7-apotos` (09:13): Apotos by day (the stage name `Town_Mykonos`), the HUD's Moon count went
    from "lv6 (117)" to "lv6 (118)" within a second and record 60010's Moon word from 0b1 to
    0b11 by the read 5 s later,
    the medal of `<Index>` 1; no other record changed.
  - `su7-shamar` (09:17) found Shamar at night (`Town_PetraCapital_Night`, its night record
    81010 full: no change, as it should); `su7-shamar-day` (09:20) turned it to day with Pass
    Time first (`Town_PetraCapital`): record 80010's Moon word went from 0b111 to 0b1111, the
    HUD's Moon count 117 to 118, the medal of `<Index>` 3.
  - `su7-chun-nan` (09:24) stopped the globe short of Chun-nan (no town entered, nothing
    changed); `su7-chun-nan2` (09:27) steered on to it, Chun-nan by night (`Town_China_Night`):
    record 31010's Sun word went from 0 to 0b1, the HUD's Sun count from "lv7 (124)" to
    "lv7 (125)", the medal of `<Index>` 0.

  - Second save, 2023-07-18-ec (runs `su7-ec-*`, 09:37-09:47; the player written first to the
    day set file's missing medal, then to the night set file's, a medal of the other form not
    being loaded): `su7-ec-apotos`, Apotos by day, its panel "12/23" and "13/20" (number 6's
    sums on that save), record 60010's Moon word 0b1 to 0b11 and the HUD's Moon count "lv5 (71)"
    to "lv5 (72)" on the day medal of `<Index>` 1, nothing on the night one; `su7-ec-chun-nan`,
    Chun-nan by night, its panel "14/28" and "10/26" (number 3's sums), nothing on the day medal,
    then on the night medal of `<Index>` 0 the game made record 31010 (the save had none) with
    Sun bit 0 and the HUD's Sun count went "lv5 (71)" to "lv5 (72)". `su7-ec-shamar`: the
    near-end route passes Eggmanland, which this save hasn't opened, so the globe stopped between
    countries and no town was entered.

  So Apotos's and Chun-nan's numbers are each seen in a change the game made on two saves,
  through one form each: the day town's record (the number's 10) in Apotos, the night town's (its
  1010) in Chun-nan, as both were in Spagonia. Shamar's day record changed on one save only, so
  its counts waited for a second (sustage-shamar, below). Their other form's record is taken from the same
  pattern, not seen changing (no run entered Apotos by night or Chun-nan by day, and Shamar's
  night record was full). The medal pins of Apotos, Chun-nan and Shamar sit where the game picks
  the medals up. Mazuri, Empire City and Adabat can't be checked this way with the five saves:
  their day and night town records are full in every save that holds them (Empire City's from
  2023-07-18-ec, Adabat's only near-end and finished), and Adabat's panel wasn't reached. The
  runs used the same probe as su5 (it writes the player node's position and nothing else) and
  the pinned disc. The online search (2026-12-21) found no other Xbox 360 save shared for
  the game beyond the five: the same issue's other attachments are logs.
- **The Select stage lists (runs `sur1-lists-ne` 13:58 and `sur1-lists-fin` 14:04, 2026-12-21,
  the near-end and finished saves):** the World Map, then Spagonia's, Eggmanland's (Stick Left
  1 s twice) and Shamar's lists (Left 0.5 s, Down 0.5 s), Shamar's again after Pass Time, each
  entry in turn; only menus, nothing played or written, the flags read on the World Map and at
  the end (unchanged). Eggmanland's list on both: its stage, its boss and the second Tornado
  Defense, each ranked (cleared), with its day, night and boss clear flags and the second
  Tornado Defense's flag set on both; on the 2023-07-19, 2023-07-18-ec and 2023-07-15a saves
  (Eggmanland not open) all four are 0. No save shows one of the four without the others, so
  the flags' roles are their names in the disc's list. On the finished save alone the list
  also shows the last boss, with no score or rank, and only that save sets the second of its
  two flags. Spagonia's list was its first act, its boss and the first Tornado Defense on both,
  as on 2023-07-19 (su5): no extra act, and none of its extra-act flags set. Shamar's night list
  was its first act and its boss, its day list its first act and a second, ranked, the one day
  extra-act flag set being the third of six. Each entry's Sun and Moon counts before the slash
  were its own record's: Rooftop Run's first day act 2 and 4, record 50040; Shamar's second day
  act 1 and 1, record 80070 (a lead for the action stages' medals one by one).
- **Holoska (run `pcrun-su6`, 22:31):** the globe turned to Holoska (stick Left 4 s, Up 2 s;
  panel "HOLOSKA 2/5" on both saves), A, A into the village by night on the finished save: the
  stage name `Town_Snow_Night`, the save data read through its chain, and the player chain reaching a node of the matrix node's vtable that moved as the Werehog walked (the
  stick up 2 s), the step's heading within a degree of the node's.
- **The World Map's globe turns with a long stick hold (run `r14`, 14:57):** "Stick Left" held
  4 s spun the globe from Spagonia to Holoska, its panel reading "HOLOSKA". Short pushes (runs
  r7 to r13) did nothing, which is why no other country was reached before.
- The pointers the runs saw: the application document 0x400745A0, the game parameter and the
  save data at 0x4225xxxx and 0x43Bxxxxx-0x441xxxxx, a named stage's text at 0x40xxxxxx, the
  empty name in the executable at 0x8212D22C.
- Unit tests: `tools/*.test.ts` (the disc, LZX, archives, XML and maps), `source.test.ts` (the chains, each pointer's failure, each bound's edges, the flags' reads),
  `flags.test.ts` and `progress.test.ts` (the flags' positions and what each ticks),
  `medals.test.ts` (the records, the town and act pins they tick and the countries counted),
  `pack.test.ts` (the AI's facts, the Save layout), `places.test.ts` (the registry), and
  `plugin/live.test.ts` (the built plugin in the core's sandbox).
- **A stage's rings, score and time (runs `sustage-day1` 16:31, `-night1` 16:38, `-day2` 16:44,
  `-night2` 16:48, `-day3` 16:54, `-night3` 16:58, `-goal` 17:06, 2026-12-23, Rooftop Run's first
  day and night acts; the finished, 2023-07-19 and near-end saves).** The words come from the code
  that draws the HUD, in the disc executable: the day HUD's "%02d:%02d:%02d" prints what the getter
  at 0x82508B88 returns (the game document's member +0x5C), both HUDs' "%08d" prints the sum at
  0x8245D228 (+0x20C and +0x210, each only while its bit of +0x214 is set: by day both are, by
  night the first alone), and the ring count is the player context's (+0x538 in `CSonicContext`,
  +0x660 in `CEvilSonicContext`, the executable's own class names). Each shot read the words just
  before and just after its picture:
  - by day, the time on screen lay between the two reads in every shot on three saves (in day1:
    "00:09:87" between 9.74 and 9.94, "01:13:83" between 73.67 and 73.87), read "00:00:00" while
    the word ran up to 0 before "GO!", stood still in the pause menu (goal), and started again when Sonic lost a life;
  - the rings went 0, 9, 0 (a hit) in day1, 9, 0 (a life lost), 1, 7 in day3, and stood at 10 in goal;
    by night 0, 10, 11, 13, 15 in night2 and again in night3, as the Werehog was written onto rings the act's
    set files place (his position only, never the count);
  - the score went 0 to 300 by day as Sonic beat an enemy (day2), and 0, 300, 600, 900 by night as the
    Werehog did (night1).

  No run did a trick, so the trick part of the score was 0 throughout: its word and bit are the
  code's and SWA's. The night HUD draws no time.
- **The medal levels (2026-12-23).** The level getter in the disc's executable (0x82517350) counts
  the records' bits and steps through the table at 0x825161C0 (15, 30, 45, 60, 80, 120), the same for the Sun and
  the Moon; the World Map, a town's HUD and the Status page all call it. It gives every "lv" the
  runs have shown: Sun 34 lv3, 71 and 73 lv5, 124 lv7; Moon 39 lv3, 71 lv5, 117 lv6, on the five
  saves; and the Status page's medals still to go to the next level: 7 from 73 and 9 from 71 (to 80), 3 from
  117 (to 120), none from 124. Then the game raised one: in run `sustage-med2` (17:23, near-end, Rooftop Run's
  first night act) the Werehog, written onto medals the act's medal file places (his position only), picked
  up five Moon Medals, 117 to 122, and the Status page's Moon went from "lv6" to "lv7".
- **The levels and the experience (runs `sustage-day2`, `-night2`, `-night3`, `-goal`, `-lvl` 17:02,
  `-lvl2` 17:10, `-lvl3` 17:14, 2026-12-23).** The pause menu's Status page beside the save data's words: on 2023-07-19
  Combat 10, Strength 5, Life 4, Unleash 4, Shield 2, Speed 6, Ring Energy 4 and "x24" (2492); on
  finished 21, 7, 7, 6, 3, 10, "MAX" (6) and "x10" (1070); near-end 21, 7, 7, 6, 3 (med2), Speed 9, "MAX" (6) and "x20" (2020). Then the game
  raised them, A held on the page: Speed 6 to 7 (lvl), Combat 10 to 11, Strength 5 to 6, Unleash 4 to 5
  and Shield 2 to 3 (lvl2), Life 4 to 5 (lvl3, on
  2023-07-18-ec, whose other Werehog levels matched too), each word changing with its "leveled up!" message; the
  experience's word went from 2492 to 747 ("x7") when the page was left. Ring Energy wasn't raised
  in a run: it matched on three saves.
- **A medal's record (2026-12-23, runs `sustage-med1` 17:17 and `-med2` 17:23 by night, `-med3` 17:27
  and `-med4` 17:33 by day, Rooftop Run's first acts; 2023-07-19 for med1 and med3, near-end for
  med2 and med4).** In the disc's executable the medal object, picked up (0x82686280), asks the
  getter at 0x82516CC0 for a record's id and hands it with the medal's kind and `<Index>` to
  0x82518750, which finds that record and sets the index's bit in the kind's word. The getter
  reads the word at +0x18 of SWA's `CGameParameter::m_pStageParameter`, the same for a medal
  anywhere. It held 50040 by day and 51040 by night on both saves, and 0 on the World Map. The
  player was written onto medals the act's medal file places (the position only, never a
  record), and each bit that changed was that medal's index, no other record moving:
  - med1: record 51040's Sun bits 0, 1, 2, 4 and Moon bits 0, 2, from none;
  - med2: its Sun bit 5 and Moon bits 0, 1, 2, 3, 5; the pause menu then read "06/10" and "05/06",
    the words' bit counts;
  - med3: record 50040's Moon bits 5, 1 and Sun bit 1; the pause menu "02/03" and "06/07";
  - med4: its Moon bit 1; the pause menu "02/03" and "05/07".

  Some medals weren't picked up where the player was written (Sun 2 and Moon 2 by day, Moon 5 on
  near-end): nothing changed there, in the records or on the pause menu.
- **Shamar and Mazuri (2026-12-23, runs `sustage-shamar` 17:54 on the finished save, `sustage-mazuri1` and
  `-mazuri2` on near-end and 2023-07-19).** Shamar's panel read "21/24" and "16/26" (number 8's sums); in the
  capital by day the record's id read 80010, and Sonic, written onto the medal of `<Index>` 3 (his position
  only), took its record's Moon word from 0b111 to 0b1111 and the HUD from "lv6 (117)" to "lv6 (118)";
  the pause menu "04/04". Mazuri's panel read "15/27" and "16/26" on both saves (number 1's
  sums); in the village by day the id read 10010, whose Moon word is 0b11, and the pause menu "02/02". Two
  runs for Empire City (one Stick Up of 1 s from Spagonia) stopped the globe between countries, so no
  city was entered.
