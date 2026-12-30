# Sonic Unleashed

From core #34 and mabelguide/mabelguide-xbox360#1 ("phase, stage/hub, day/night, rings, lives,
score/time, as far as the evidence backs"), the maintainer, 2026-12-14.

- **SU-01** The app says where the game is: loading (before the game has made its save data), the
  title or World Map (no town or stage running), or a town or stage; the save's values don't
  show on the title or the World Map (the title holds a blank save until one is loaded).
  (#1, 2026-12-14; the title and World Map told apart by SU-04, 2026-12-15)
- **SU-02** In a town or stage the app names the place and whether it's day (Sonic) or night (the
  Werehog) for a stage name the pack lists (SU-06), and there shows the save's lives and rings
  held, each only once its evidence ships (unknown otherwise, never 0), each as
  the game holds it, past what play allows too (a hacked save's; the maintainer's decision of
  2026-12-17, `.claude/rules/fail-loud.md`); a stage name it doesn't list is "a town or stage not named yet",
  with no form and none of the save's values.
  (#1, 2026-12-14)
- **SU-03** In an action stage the pack lists (SU-06), the app names the stage (with its country) and
  the form, and of the save's rings and lives only the lives (the stage's HUD shows the save's
  lives but counts its own rings, SU-29). (item 16, 2026-12-15)
- **SU-04** With no town or stage running (loading too), the app tells the title's start screen
  (and its notices) from the World Map; the title's short Continue menu reads as the World Map. (#1's "title vs World Map", item 16, 2026-12-15)
- **SU-05** What ships with a known gap says so in a short Caveats section of the game's README,
  a line or two each, before Limitations and pointing to it, and what no screen has shown is
  marked "(untested)" (the maintainer's decision of 2026-12-16, the core's `memory-offsets.md`;
  the design audit of 2026-12-16).
- **SU-06** Every town, entrance, lab, act, mission, boss and Tails' stage the game's stage names
  list is named, with day or night where the name says, from the game's own stage names (the
  archives it loads) and the HedgeDocs id maps; a boss is "A boss" (who is fought is a spoiler);
  the save's values show in every town and the lives in every action stage, as in Spagonia's;
  what no run has shown is "(untested)" in Caveats. (the maintainer, 2026-12-20: "finish up
  sonic")
- **SU-07** The save's lives and rings are read signed, as the game's own code reads them (#2,
  2026-12-20).
- **SU-08** The word shipped as the Sun medal level until v0.2.3 (the save data's 0x85BC) is the
  Werehog's Strength level, which matched the Sun "lv" on the runs' saves by chance: it is never
  shown as a medal level (2026-12-20, run r13; the levels themselves found 2026-12-23, SU-30).
- **SU-09** Each of the eight towns gets a Map, built on the player's PC from their own disc (the
  cog's "Map: Spagonia" and the rest; nothing derived from the game is committed): the floor its
  townsfolk walk, seen from above, one layer by day and one by night, and in a town the player's
  place and heading on it, once that read's evidence ships. (the maintainer, 2026-12-20: "finish
  up sonic", step 3)
- **SU-10** A town's Map pins each Sun and Moon medal the town places, on the layer of the form
  that loads it (by night, the Sun medals; by day, the Moon medals), where the disc puts it.
  (step 4, 2026-12-20; ticked once collected: SU-14)
- **SU-11** Chat offers a chip only where it fits: the town chips in a town, the rank chip in an
  action stage by day, the Werehog's fighting chip there by night, "Where next?" on the World Map,
  and none on the title, an entrance, a boss or a stage not named yet. Known gap: until the
  game's flag can tell them apart, the title's Continue menu and every load after the title read
  as the World Map and offer "Where next?". (step 5, 2026-12-20)
- **SU-12** Missions lists each country's day stage, night stage and boss (where it has one,
  and Spagonia's first Tornado Defense), by country, each cleared or not as the game's own flag
  for it says, read live from the game's flags (by their place in the disc's flag list, the way
  the game's code reads them); a country's stages stay back until it's open on the globe; with
  no flags read, or before the save has been to the World Map, nothing shows as not cleared
  (unknown). The globe panel's own counts aren't shown until they're understood. (the lead's
  step 4, 2026-12-20/21, from runs su5 and su6)
- **SU-13** Inventory's Progress shows how many countries are open and towns visited, counted
  from the same flags, each opening its list (the nine, Eggmanland's included), a name kept
  back until its country opens; the AI is told both counts. (step 4, 2026-12-21)
- **SU-14** A town's and an act's medal pins tick once the save has collected them, read live from
  the save data's record the game names as the one it writes to there, a bit per medal's index (a
  town's Moon Medals from its day record and its Sun Medals from its night one, both whatever the
  time of day); a place with no record has none collected; a record that reads wrong costs the
  medals alone, said in the log; before the save has been to the World Map, none shows as found or
  not (unknown). (the lead's Goal 2, 2026-12-21, from run su5-medal and the su7 runs; every town
  and act since 2026-12-23, from the game's own medal code and runs sustage-med1 to med4)
- **SU-15** Inventory's Medals shows the Sun Medals and Moon Medals collected, the counts the
  World Map and a town's HUD show in brackets beside each "lv", counted from the same records;
  the AI is told both. The "lv" itself is SU-30's. (2026-12-21)
- **SU-16** Inventory's "Medals by country" shows, for each country whose records runs tied to
  the screen (Apotos, Mazuri, Spagonia, Chun-nan, Holoska, Shamar), its Sun Medals and Moon Medals collected,
  the numbers its globe panel shows before the slash: every stage record of its number summed,
  its action stages' medals included. A country's two counts wait, below spoiler level 3, for it
  to open on the globe; Empire City's and Adabat's aren't shown. The AI is
  told each open country's counts. (2026-12-21, from the panels' counts matching the records' sums on
  two saves each, README, Verification; Mazuri and Shamar since 2026-12-23)
- **SU-17** Missions lists Eggmanland under its own heading, kept back until it opens on the
  globe: its stage, cleared once both of its clears (by day and by night) are set, its boss
  ("Eggmanland's boss") and the second Tornado Defense, each as the game's flag says, the three
  its Select stage list shows. Each flag's role is its name in the disc's flag list; the stage
  needing both is the pack's choice (no save holds one without the other). (2026-12-21, runs
  sur1-lists-ne and sur1-lists-fin: the list matched the flags on two saves)
- **SU-18** Ref reads like the game's manual, in its order: Backstory, The Story So Far,
  Characters, How to Play, Enemies and Bosses, in our own words from three sources or more, each
  person, enemy and boss with a Where line and a one-line summary. (2026-12-21, the maintainer's Ref trial)
- **SU-19** The Story So Far tells one part per country in the story's order (the Missions'),
  then Eggmanland and the last battle: Apotos from the start, each other country once it opens on
  the globe, Eggmanland once it opens, the last battle once Eggmanland's boss is cleared, each
  drawn as the spoiler level says (a "?" at level 2, nothing at level 1) until then, and held back
  while the flags aren't read.
- **SU-20** Characters names each person once the part they're first met in is reached, and
  Enemies names each enemy as SU-37 says;
  no boss is named outside its own Bosses entry (as Missions says "<country>'s boss"), and no
  story twist is told before its part.
- **SU-21** How to Play gives the Xbox 360's buttons by day (Sonic) and by night (the Werehog),
  only those that two Xbox 360 sources name alike and the PlayStation 3 manual puts on the
  matching button; the moves that fail that are left out and named in the README.
- **SU-22** Bosses names each country's boss that has one, and Eggmanland's, in the story's
  order, with its country and who fights it (Sonic by day, the Werehog by night), each held back
  until the game's own clear flag for that boss is set (the flag Missions ticks
  "<country>'s boss" by), drawn as the spoiler level says (a "?" at level 2, nothing at level 1)
  until then. The names, countries and forms are where three sources agree; no tip is given
  where only the Wii release's guides give one.
- **SU-23** Each day act (Sonic's) the player's disc holds gets a Map, built on the player's PC
  from their own disc (the cog's "Map: Rooftop Run (Spagonia)" and the rest; nothing derived from
  the game is committed): the course seen from above, drawn from the stage's own paths (the guide
  path from the start to the goal, and the lanes Sonic runs on), with pins for the start, the goal
  ring and each Sun and Moon Medal the stage's medal file places. The player's place is drawn
  there as SU-28 says, and the stage's medal pins tick as SU-14 says. (the lead's brief, 2026-12-22: "maps for the
  action stages, starting with the daytime acts")
- **SU-24** A stage's first act by night is a place of its own ("Rooftop Run by night
  (Spagonia)"), apart from its first act by day, so a day act's map never shows at night.
  (2026-12-22, with SU-23)
- **SU-25** The Items tab draws the pictures the World Map's panel draws beside its counts,
  built on the player's PC from their own disc by the cog's "Pictures: Sonic, the Werehog, rings
  and medals" (nothing derived from the game is committed): Sonic's head by Lives, a ring by
  Rings held, a Sun Medal by every Sun Medals count and a Moon Medal by every Moon Medals count;
  the tab bar shows the ring on Items, the Sun Medal on Missions and Sonic's head on Ref. (the
  lead's brief, 2026-12-22: "its HUD pictures")
- **SU-26** Ref draws the same pictures beside the entries they belong to: Sonic's head by
  Sonic the Hedgehog in Characters and by How to Play's day moves, the Werehog's head by its night
  moves, and the Sun Medal by "Day, night and medals". (2026-12-22, with SU-25)
- **SU-27** Each night act (the Werehog's) the player's disc holds gets a Map of its own, built on
  the player's PC from their own disc ("Map: Rooftop Run by night (Spagonia)" and the rest;
  nothing derived from the game is committed), under a place of its own apart from every day act:
  the course seen from above, drawn from the stage's own paths (the guide path from the start to
  the goal, and the bars and ledges the Werehog hangs from) and the objects its areas place (rings,
  enemies' spawn points, props and the night's gimmicks, as dots), on one layer, "By night", with
  pins for the Werehog's start (the guide path's first point where the stage writes its start in
  numbers that aren't plain ones), the goal ring and each Sun and Moon Medal the stage's medal file
  places, each once. As by day, the player's place is drawn there as SU-28 says and the medal
  pins tick as SU-14 says. (the lead's brief, 2026-12-22: "give Sonic Unleashed's night acts maps")
- **SU-28** In a day act and in a night act, the act's Map draws the player's place and heading
  (Sonic's by day on "By day", the Werehog's by night on "By night"), read live in every day and
  night act through the same chain as in a town, which runs saw read the act's start and move
  along the drawn course as the screen showed the player move (in Rooftop Run's first acts). Nowhere else outside a town (Eggmanland, an entrance, a lab,
  a mission, a boss, Tornado Defense) is it read, and while an act loads or the World Map shows,
  no place is drawn. (the lead's brief, 2026-12-22: "give Sonic Unleashed's day and night act maps
  a player arrow")
- **SU-29** In a day act and in a night act, the Items tab's "This stage" shows the act's own
  counts as its HUD does: "Rings in this stage", "Score" and, by day only (the night HUD shows
  none), "Time", cut to the hundredth. They are apart from the save's rings, each is left out while
  it can't be read, and nowhere else (a town, Eggmanland, an entrance, a mission, a boss) are they
  read. The AI is told them. (the lead's brief, 2026-12-23: "a stage's own rings, time and score,
  live, by day and by night")
- **SU-30** The Items tab's Medals shows "Sun Medal level" and "Moon Medal level" beside the
  counts, the "lv" the World Map, a town's HUD and the Status page show, worked out from the counts
  as the game's own code does; the AI is told both. (the lead's brief, 2026-12-23: "the Sun and
  Moon medal levels")
- **SU-31** The Items tab's "Levels" shows what the pause menu's Status page does: the Werehog's
  Combat, Strength, Life, Unleash and Shield, Sonic's Speed and Ring Energy, and the experience held,
  counted as that page counts it ("x24"), wherever a save past the opening is loaded; the AI is told
  them. (the lead's brief, 2026-12-23: "then the Werehog's levels")
- **SU-32** What Ref shows from the start (each section's title and intro, and the entries that
  wait for nothing) names no country, stage, person, enemy or boss the pack holds back elsewhere,
  but Apotos, where the game begins. (the lead's brief, 2026-12-23: "nothing names what the player
  hasn't reached")
- **SU-33** Each act's Map, by day and by night, draws the stage's own ground under its course:
  every floor its collision holds, the highest where two lie over each other, lower ground darker,
  outlined, and its water in blue, hiding the ground under it. The sheet under a stage that a fall ends on isn't drawn.
  (the lead's brief, 2026-12-23: "ground that's still missing")
- **SU-34** Each act's Map and each town's hands the app its ground with its heights, so the ground
  is shaded relative to the player (the core's MAP-65 to MAP-92): every floor's own triangles, those
  another floor hides included, so where a course crosses itself the part nearest the player's height
  is on top, cut away where they lie under water, with a quiet outline under them. The water stays
  under the ground, and the gold path, the lanes, dots and pins over it. A device that can't shade
  shows SU-33's drawing over that same outline. (the maintainer, 2026-12-23, core #291, seen on Sonic Adventure: "massively
  cleaner")
- **SU-36** Ref draws a picture beside every enemy, every boss, and Eggman, Tails, Professor Pickle,
  his assistant and Amy: a still of the character's own model in its own colours, standing as its
  animation does, on a clear background, built on the player's PC from their own disc by the cog
  (nothing derived from the game is committed). The maps are built before them, and the build's
  labels name no enemy or boss. A picture shows only where its entry's name does. (the maintainer,
  2026-12-24: "no enemy graphics under refs or bossess")
- **SU-37** Below spoiler level 3 Enemies names an enemy once a stage that places it, by the disc's
  own set files, is cleared: a country's first act by night, or by day for one Sonic fights, or
  Eggmanland's stage. The last battle names them all. Where one's name holds another's (Deep
  Nightmare, Nightmare), both are named once a stage that places both is cleared. (the lead's brief,
  2026-12-24: "an enemy placed in a stage the player has cleared has certainly been met")
- **SU-38** Every town, by day and by night, and every night act has a picture beside its Outline, for
  the app's Render: the ground painted with the stage's own terrain from straight above, as the game
  lights it, one light curve a map, in the Outline's own frame, with no line painted in. A roof or a
  tree is cut away over ground that shows under it, a small thing (a barrel, a lamp post) is drawn to
  its top, and water stays blue and calm, however white the game's own surface is. A map the disc's
  terrain fills under half of keeps its Outline alone. Built on the player's PC from their own disc by
  the cog; nothing derived from the game is committed. (the maintainer: the map is what sells
  Mabel; the lead's brief, 2026-12-25)
- **SU-39** A map's Outline and its picture come from one asset and one read of its stage, the place
  the player is at first, and the Outline is the one SU-33 and SU-34 give whichever way its loops are
  run. (the lead's brief, 2026-12-25: "one read of the stage for outline and picture")
- **SU-40** A picture shows no place the Outline doesn't: past its ground and water it goes on for a
  few steps at most, dimmer, so nothing the Outline leaves out is given away. (the lead's brief,
  2026-12-25: "no picture past its outline's ground, so nothing hidden shows")
- **SU-41** The lines the app adds over a night act's picture (its Hybrid) are the Outline's own: the guide path at
  full strength, and the lanes and dots fainter by opacity, not by a dimmer colour, so the
  route still stands out where the app draws every line in one ink. (the lead's brief, 2026-12-25)
- **SU-42** The painter's module is the one its source in the repo compiles to, byte for byte, and
  reads only what the disc's file holds: a picture of a size that can't be, a piece past its file's
  end or an archive that ends early stops that map's build, and never writes outside its own room. (the
  lead's brief, 2026-12-25)
- **SU-43** A day act has no picture: its Map opens on the Outline as it was before there were any, the
  gold guide path over solid grey lanes, because there the line is the map. (the lead's brief,
  2026-12-27)
- **SU-44** A night act's picture shows the floors the player walks, not the roof over them: the floors that
  can be stepped to from the places the stage names (its course, medals, enemies, rings). A floor
  never come to is painted only where it's the only one, and of two walked floors the higher is. (the
  lead's brief, 2026-12-27)
- **SU-45** Reading the flags takes one byte a flag out of what is read of the game's memory, however far apart
  their records lie, and gives each flag the byte its own record holds. A record that can't be read costs the
  flags alone, as SU-12 has it. _(the lead session, 2026-12-29: every byte between the records was taken out
  too, which made each poll in play take about 100 ms of the daemon's time, and near its limit of 250 on a busy PC)_
