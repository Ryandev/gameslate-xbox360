/*
 * Where the player is, as a registry location, from the stage name the game document holds.
 * Only names a run has shown on the game's own screen are listed (the README's Verification);
 * another town or stage is `elsewhere` until a run names it. The title and the World Map hold
 * no stage name: `world-map` (the two aren't told apart yet, README Limitations).
 * plugin/registry/games/sonic-unleashed/manifest.json lists the same ids and names
 * (places.test.ts).
 */

export interface SuPlace {
    readonly id: string;
    readonly name: string;
}

/** Sonic by day, the Werehog by night: who the game puts in a town or stage. */
export type SuForm = 'day' | 'night';

export interface SuStage {
    readonly place: SuPlace;
    readonly form: SuForm;
}

export const SU_WORLD_MAP: SuPlace = { id: 'world-map', name: 'Title & World Map' };
export const SU_ELSEWHERE: SuPlace = { id: 'elsewhere', name: 'A town or stage not named yet' };

const SPAGONIA: SuPlace = { id: 'spagonia', name: 'Spagonia' };

/* the game's stage name → the place and the form; each seen on the screen (README) */
const STAGES: ReadonlyMap<string, SuStage> = new Map([
    ['Town_EuropeanCity', { place: SPAGONIA, form: 'day' }],
    ['Town_EuropeanCity_Night', { place: SPAGONIA, form: 'night' }],
]);

export const SU_PLACES: ReadonlyMap<string, SuPlace> = new Map(
    [SU_WORLD_MAP, SU_ELSEWHERE, ...[...STAGES.values()].map(s => s.place)].map(p => [p.id, p]),
);

/** The place and form a stage name is, or undefined for a name no run has shown yet. */
export function findStage(name: string): SuStage | undefined {
    return STAGES.get(name);
}
