import { themeFromSeeds, type Catalogue, type GamePack, type GameState } from '@gameslate/sdk';
import { SU_CHIPS } from './chips.js';
import { SU_FLAG_SET } from './flags.js';
import { SU_MEDAL_PIN_RULES, SU_MEDAL_SET, SU_MOON_MEDALS, SU_SUN_MEDALS } from './medals.js';
import { SU_MISSION_SECTIONS, SU_MISSIONS, SU_PROGRESS_SETS } from './progress.js';
import { SU_PLACES, type SuForm } from './places.js';
import { SU_GAME_ID } from './source.js';

const FORM_NAMES: Readonly<Record<SuForm, string>> = {
    day: 'Sonic (day)',
    night: 'the Werehog (night)',
};
const FORMS: readonly SuForm[] = ['day', 'night'];

const catalogue: Catalogue = {
    items: [],
    counters: [
        { id: 'lives', label: 'Lives' },
        { id: 'rings', label: 'Rings held' },
        /* counted from the game's flags: the globe panel's own counts aren't understood yet
         * (README, Limitations), so these are the pack's */
        { id: 'countries-open', label: 'Countries open' },
        { id: 'towns-visited', label: 'Towns visited' },
        /* the save's stage records' medals, as the World Map and a town's HUD count them */
        { id: SU_SUN_MEDALS, label: 'Sun Medals' },
        { id: SU_MOON_MEDALS, label: 'Moon Medals' },
    ],
    variants: FORMS.map(id => ({ id, label: FORM_NAMES[id] })),
    flagSets: [SU_FLAG_SET, SU_MEDAL_SET],
    inventoryLayouts: [
        /* the save's values: shown in a town or stage, where a save is always loaded */
        {
            kind: 'counters',
            id: 'save',
            title: 'Save',
            counters: ['lives', 'rings'],
            hideMissing: true,
        },
        /* the game's flags: shown once a save is loaded, each opening its checklist */
        {
            kind: 'counters',
            id: 'progress',
            title: 'Progress',
            counters: ['countries-open', 'towns-visited'],
            hideMissing: true,
        },
        /* the medals the save holds, shown with the progress */
        {
            kind: 'counters',
            id: 'medals',
            title: 'Medals',
            counters: [SU_SUN_MEDALS, SU_MOON_MEDALS],
            hideMissing: true,
        },
    ],
    missions: SU_MISSIONS,
    missionSections: SU_MISSION_SECTIONS,
    collectibles: SU_PROGRESS_SETS,
    reference: [],
    chips: SU_CHIPS,
    /* a town's medal pins tick from its record (medals.ts) */
    pinRules: SU_MEDAL_PIN_RULES,
    /* the town maps' medal pins (tools/town-maps.ts) */
    pinCategories: [
        { id: 'sun-medals', label: 'Sun Medals', shownByDefault: true, icon: 'bonus' },
        { id: 'moon-medals', label: 'Moon Medals', shownByDefault: true, icon: 'bonus' },
    ],
};

/** Where the player is, for the AI: the place, the form, then the save's values. */
export function describeState(state: GameState): string[] {
    const c = state.counters ?? {};
    const place = SU_PLACES.get(state.locationId);
    /* every id the source reports is a place's: a miss is a bug */
    if (!place) throw new Error(`sonic-unleashed: no place ${state.locationId}`);
    const form = FORMS.find(id => id === state.variant);
    /* the source names only these: another is a bug */
    if (state.variant !== undefined && !form)
        throw new Error(`sonic-unleashed: no form ${state.variant}`);
    return [
        `At ${place.name}`,
        ...(form ? [`Playing as ${FORM_NAMES[form]}`] : []),
        ...(c['lives'] !== undefined ? [`${c['lives']} lives`] : []),
        ...(c['rings'] !== undefined ? [`${c['rings']} rings held`] : []),
        ...(c['countries-open'] !== undefined ? [`${c['countries-open']} countries open`] : []),
        ...(c['towns-visited'] !== undefined ? [`${c['towns-visited']} towns visited`] : []),
        ...(c[SU_SUN_MEDALS] !== undefined ? [`${c[SU_SUN_MEDALS]} Sun Medals collected`] : []),
        ...(c[SU_MOON_MEDALS] !== undefined ? [`${c[SU_MOON_MEDALS]} Moon Medals collected`] : []),
    ];
}

export const suPack: GamePack = {
    id: SU_GAME_ID,
    title: 'Sonic Unleashed',
    /* not measured: no map shows positions yet (README, Limitations) */
    world: { unitsPerMeter: 1 },
    /* sampled from the runs' screens (2026-12-14): the World Map's night sky, its title gold,
     * Spagonia's stone by lamplight */
    theme: themeFromSeeds({ base: '#0a0c14', accent: '#e4c020', page: ['#f4ecdc', '#e8dcc4'] }),
    catalogue,
    describeState,
};
