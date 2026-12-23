/*
 * The levels the save data keeps and the pause menu's Status page shows: the Werehog's five, Sonic's
 * two, and the experience held for raising them (addresses.ts, SU_SAVE). Named as that page
 * names them.
 */

type LevelField = 'combat' | 'strength' | 'life' | 'unleash' | 'shield' | 'speed' | 'ringEnergy';

export interface SuLevel {
    /** the save data's field (SU_SAVE) */
    readonly field: LevelField;
    /** the counter the source keeps */
    readonly counter: string;
    readonly label: string;
    readonly who: 'Werehog' | 'Sonic';
}

/** In the Status page's order, the Werehog's page then Sonic's. */
export const SU_LEVELS: readonly SuLevel[] = [
    { field: 'combat', counter: 'level-combat', label: 'Combat', who: 'Werehog' },
    { field: 'strength', counter: 'level-strength', label: 'Strength', who: 'Werehog' },
    { field: 'life', counter: 'level-life', label: 'Life', who: 'Werehog' },
    { field: 'unleash', counter: 'level-unleash', label: 'Unleash', who: 'Werehog' },
    { field: 'shield', counter: 'level-shield', label: 'Shield', who: 'Werehog' },
    { field: 'speed', counter: 'level-speed', label: 'Speed', who: 'Sonic' },
    { field: 'ringEnergy', counter: 'level-ring-energy', label: 'Ring Energy', who: 'Sonic' },
];

/** The experience held, as the Status page counts it ("x24"). */
export const SU_EXPERIENCE = 'experience';
/** What the save data holds for one of them. */
export const EXPERIENCE_UNIT = 100;

export type SuLevels = Readonly<Record<LevelField | 'experience', number>>;
