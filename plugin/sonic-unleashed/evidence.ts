/*
 * Which of the values the Sonic Unleashed decoder reads ship as tracked. A group ships only once
 * the README's Verification names its evidence on the Xbox 360's route (memory-offsets.md,
 * Xbox 360): the value matching the game's own screen in three snapshots from at least two
 * shared saves, one of them a change the game made itself. Until then `suState` leaves the
 * group's fields out of the state (unknown, never 0). The place isn't a group: a state has to
 * name one. Turn a group on by adding it to `SU_TRACKED` in the change that records its evidence.
 */

export const SU_EVIDENCE_GROUPS = [
    /* the save data's lives: the World Map's count beside Sonic's face */
    'lives',
    /* the save data's rings: the World Map's and a town's ring count */
    'rings',
    /* the stage name's form: Sonic by day, the Werehog by night */
    'form',
    /* the player's place and heading in a town and in an act by day or by night, on its map */
    'position',
    /* the game's flags: stage clears, countries open, towns visited (Missions, Progress) */
    'progress',
    /* the save data's stage records: the Sun and Moon Medals counted, a town's and an act's medal pins ticked */
    'medals',
    /* an act's own counts, as its HUD shows them: the time (by day only), the score, the rings */
    'act-time',
    'act-score',
    'act-rings',
    /* the Sun and Moon Medal levels the medal counts give */
    'medal-levels',
    /* the save data's levels and the experience held: the pause menu's Status page */
    'levels',
] as const;

export type SuEvidenceGroup = (typeof SU_EVIDENCE_GROUPS)[number];

/* the README's Verification: the shared-save runs of 2026-12-14, for the position r15 to r18
 * (2026-12-20) and, in the acts, suarrow-r2 to r5 (2026-12-22), for the flags su5 and su6 (2026-12-20) and su5-visit (2026-12-21), for the medals
 * the five saves' files and su5-medal (2026-12-21), for the act's own counts and the levels the
 * sustage-* runs (2026-12-23) */
export const SU_TRACKED: ReadonlySet<SuEvidenceGroup> = new Set<SuEvidenceGroup>([
    'lives',
    'rings',
    'form',
    'position',
    'progress',
    'medals',
    'act-time',
    'act-score',
    'act-rings',
    'medal-levels',
    'levels',
]);

/** Every group on: for decoder tests, and for the evidence runs that will lift them. */
export const SU_ALL_GROUPS: ReadonlySet<SuEvidenceGroup> = new Set(SU_EVIDENCE_GROUPS);
