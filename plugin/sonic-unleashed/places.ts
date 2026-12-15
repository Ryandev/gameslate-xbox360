/*
 * Where the player is, as a registry location, from the stage name the game document holds.
 * Only names a run has shown on the game's own screen are listed (the README's Verification);
 * another town or stage is `elsewhere` until a run names it. The title and the World Map hold
 * no stage name; the World Map flag tells them apart (`title`, `world-map`).
 * plugin/registry/games/sonic-unleashed/manifest.json lists the same ids and names
 * (places.test.ts).
 */

export interface SuPlace {
    readonly id: string;
    readonly name: string;
}

/** Sonic by day, the Werehog by night: who the game puts in a town or stage. */
export type SuForm = 'day' | 'night';

/** A town (the hub where the HUD shows the save's rings and levels) or an action stage (whose HUD
 * counts the stage's own rings, which the save data isn't). */
export type SuStageKind = 'town' | 'action';

export interface SuStage {
    readonly place: SuPlace;
    readonly form: SuForm;
    readonly kind: SuStageKind;
}

/* the title's start screen and its notices, and the boot before them (from the title's Continue
 * menu on, the flag reads as the World Map: README Limitations) */
export const SU_TITLE: SuPlace = { id: 'title', name: 'Title' };
export const SU_WORLD_MAP: SuPlace = { id: 'world-map', name: 'World Map' };
export const SU_ELSEWHERE: SuPlace = { id: 'elsewhere', name: 'A town or stage not named yet' };

const SPAGONIA: SuPlace = { id: 'spagonia', name: 'Spagonia' };
const ROOFTOP_RUN: SuPlace = { id: 'rooftop-run', name: 'Rooftop Run (Spagonia)' };

/* the game's stage name → the place and the form; each seen on the screen (README) */
const STAGES: ReadonlyMap<string, SuStage> = new Map([
    ['Town_EuropeanCity', { place: SPAGONIA, form: 'day', kind: 'town' }],
    ['Town_EuropeanCity_Night', { place: SPAGONIA, form: 'night', kind: 'town' }],
    ['ActD_EU', { place: ROOFTOP_RUN, form: 'day', kind: 'action' }],
    ['ActN_EUEvil', { place: ROOFTOP_RUN, form: 'night', kind: 'action' }],
]);

export const SU_PLACES: ReadonlyMap<string, SuPlace> = new Map(
    [SU_TITLE, SU_WORLD_MAP, SU_ELSEWHERE, ...[...STAGES.values()].map(s => s.place)].map(p => [p.id, p]),
);

/** The place, form and kind (town or action stage) a stage name is, or undefined for a name no run has shown yet. */
export function findStage(name: string): SuStage | undefined {
    return STAGES.get(name);
}
