# Sonic Unleashed

From core #34 and Ryandev/gameslate-xbox360#1 ("phase, stage/hub, day/night, rings, lives,
score/time, as far as the evidence backs"), the maintainer, 2026-12-14.

- **SU-01** The app says where the game is: loading (before the game has made its save data), the
  title or World Map (no town or stage running), or a town or stage; the title and the World Map
  aren't told apart yet, and the save's values don't show there (the title holds a blank save
  until one is loaded). (#1, 2026-12-14)
- **SU-02** In a town or stage the app names the place and whether it's day (Sonic) or night (the
  Werehog) where a run has shown that stage name, and there shows the save's lives, rings held
  and Sun medal level, each only once its evidence ships (unknown otherwise, never 0), refusing a
  value outside the range the game holds it in; any other stage is "a town or stage not named
  yet", with no form and none of the save's values.
  (#1, 2026-12-14)
