import { themeFromSeeds, type Catalogue, type GamePack, type GameState } from '@gameslate/sdk';
import { SU_CHIPS } from './chips.js';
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
    ],
    variants: FORMS.map(id => ({ id, label: FORM_NAMES[id] })),
    flagSets: [],
    inventoryLayouts: [
        /* the save's values: shown in a town or stage, where a save is always loaded */
        {
            kind: 'counters',
            id: 'save',
            title: 'Save',
            counters: ['lives', 'rings'],
            hideMissing: true,
        },
    ],
    missions: [],
    collectibles: [],
    reference: [],
    chips: SU_CHIPS,
    pinRules: [],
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
