import { themeFromSeeds, type Catalogue, type Condition, type GamePack, type GameState } from '@gameslate/sdk';
import { SU_CHIPS } from './chips.js';
import { SU_COUNTRY_FLAGS, SU_FLAG_SET } from './flags.js';
import { SU_COUNTRY_MEDALS, SU_MEDAL_PIN_RULES, SU_MEDAL_SET, SU_MOON_MEDALS, SU_SUN_MEDALS } from './medals.js';
import { SU_ICONS } from './icons.js';
import { SU_MANUAL } from './manual.js';
import { SU_MISSION_SECTIONS, SU_MISSIONS, SU_PROGRESS_SETS } from './progress.js';
import { SU_PLACES, type SuForm } from './places.js';
import { SU_GAME_ID } from './source.js';

const FORM_NAMES: Readonly<Record<SuForm, string>> = {
    day: 'Sonic (day)',
    night: 'the Werehog (night)',
};
const FORMS: readonly SuForm[] = ['day', 'night'];

/* a country's medal counts wait, below spoiler level 3, for it to open on the globe, as its
 * Missions heading does (progress.ts) */
function countryOpenFlag(key: string): number {
    const flags = SU_COUNTRY_FLAGS[key];
    /* the checked countries are flags.ts's: a miss is a typo */
    if (!flags) throw new Error(`sonic-unleashed: no flags for ${key}`);
    return flags.open;
}
const countryOpen = (key: string): Condition => ({ bit: { set: SU_FLAG_SET, index: countryOpenFlag(key), mask: 1 } });

const COUNTRY_MEDAL_COUNTERS: Catalogue['counters'] = SU_COUNTRY_MEDALS.flatMap(c => [
    { id: c.sun, label: `${c.place.name}: Sun Medals`, icon: SU_ICONS.sunMedal, revealWhen: countryOpen(c.key) },
    { id: c.moon, label: `${c.place.name}: Moon Medals`, icon: SU_ICONS.moonMedal, revealWhen: countryOpen(c.key) },
]);

const catalogue: Catalogue = {
    items: [],
    counters: [
        /* the pictures the World Map's panel draws beside each count, built from the disc (icons.ts) */
        { id: 'lives', label: 'Lives', icon: SU_ICONS.sonic },
        { id: 'rings', label: 'Rings held', icon: SU_ICONS.ring },
        /* counted from the game's flags: the globe panel's own counts aren't understood yet
         * (README, Limitations), so these are the pack's */
        { id: 'countries-open', label: 'Countries open' },
        { id: 'towns-visited', label: 'Towns visited' },
        /* the save's stage records' medals, as the World Map and a town's HUD count them */
        { id: SU_SUN_MEDALS, label: 'Sun Medals', icon: SU_ICONS.sunMedal },
        { id: SU_MOON_MEDALS, label: 'Moon Medals', icon: SU_ICONS.moonMedal },
        ...COUNTRY_MEDAL_COUNTERS,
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
        /* each country's, as its globe panel counts them (SU-16): only the countries runs tied
         * to their records (medals.ts) */
        {
            kind: 'counters',
            id: 'country-medals',
            title: 'Medals by country',
            counters: COUNTRY_MEDAL_COUNTERS.map(c => c.id),
            hideMissing: true,
        },
    ],
    missions: SU_MISSIONS,
    missionSections: SU_MISSION_SECTIONS,
    collectibles: SU_PROGRESS_SETS,
    /* the manual: backstory, story so far, characters, how to play, enemies (manual.ts) */
    reference: SU_MANUAL,
    chips: SU_CHIPS,
    /* a town's medal pins tick from its record (medals.ts) */
    pinRules: SU_MEDAL_PIN_RULES,
    /* the maps' medal pins (tools/town-maps.ts), and a day act's start and goal (tools/stage-maps.ts) */
    pinCategories: [
        { id: 'sun-medals', label: 'Sun Medals', shownByDefault: true, icon: 'bonus' },
        { id: 'moon-medals', label: 'Moon Medals', shownByDefault: true, icon: 'bonus' },
        { id: 'start', label: 'Start', shownByDefault: true, icon: 'start' },
        { id: 'goal', label: 'Goal ring', shownByDefault: true, icon: 'exit' },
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
        /* a country's counts only once it's open, as the page keeps them back till then */
        ...SU_COUNTRY_MEDALS.flatMap(m =>
            c[m.sun] !== undefined && c[m.moon] !== undefined && state.flagSets?.[SU_FLAG_SET]?.[countryOpenFlag(m.key)] === 1
                ? [`In ${m.place.name}: ${c[m.sun]} Sun Medals and ${c[m.moon]} Moon Medals collected`]
                : [],
        ),
    ];
}

export const suPack: GamePack = {
    id: SU_GAME_ID,
    title: 'Sonic Unleashed',
    /* not measured: no map shows positions yet (README, Limitations) */
    world: { unitsPerMeter: 1 },
    /* sampled from the runs' screens (2026-12-14): the World Map's night sky, its title gold,
     * Spagonia's stone by lamplight */
    theme: {
        ...themeFromSeeds({ base: '#0a0c14', accent: '#e4c020', page: ['#f4ecdc', '#e8dcc4'] }),
        /* the disc's own pictures (icons.ts): the Items tab's rings, the Missions' medals, Ref's hero */
        tabIcons: { inventory: SU_ICONS.ring, missions: SU_ICONS.sunMedal, reference: SU_ICONS.sonic },
    },
    catalogue,
    describeState,
};
