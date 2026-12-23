/*
 * Where the player is, as a registry location, from the stage name the game document holds.
 *
 * The stage names are the game's own (the names of the stage archives it loads, which Unleashed
 * Recompiled's installer lists for the title update and its DLC: hedge-dev/UnleashedRecomp,
 * UnleashedRecomp/install/hashes/), and which town, entrance, act or boss each is follows the
 * HedgeDocs id maps (hedgedocs.com, Sonic Unleashed's level and town ids), cross-checked against
 * the executable's own lists of towns and first acts. Ids and place names only; no game text. The
 * names runs have shown on the game's own screen are `SU_STAGES_SEEN` (README, Verification); the
 * rest are named "(untested)" in the README's Caveats. The title and the World Map hold no stage
 * name; the World Map flag tells them apart (`title`, `world-map`).
 * plugin/registry/games/sonic-unleashed/manifest.json lists the same ids and names
 * (places.test.ts).
 */

export interface SuPlace {
    readonly id: string;
    readonly name: string;
}

/** Sonic by day, the Werehog by night: who the game puts in a town or stage. */
export type SuForm = 'day' | 'night';

/**
 * What the HUD there shows of the save:
 * - `town`: a town (the hub), where the HUD shows the save's rings and levels;
 * - `action`: an action stage, whose HUD shows the save's lives but counts its own rings;
 * - `other`: an entrance, a lab, a mission, a boss or Tails' stage, where no run has looked.
 */
export type SuStageKind = 'town' | 'action' | 'other';

export interface SuStage {
    readonly place: SuPlace;
    /** who plays there, where the stage name says (a boss's doesn't) */
    readonly form?: SuForm;
    readonly kind: SuStageKind;
}

/* the title's start screen and its notices, and the boot before them (from the title's Continue
 * menu on, the flag reads as the World Map: README Limitations) */
export const SU_TITLE: SuPlace = { id: 'title', name: 'Title' };
export const SU_WORLD_MAP: SuPlace = { id: 'world-map', name: 'World Map' };
export const SU_ELSEWHERE: SuPlace = { id: 'elsewhere', name: 'A town or stage not named yet' };

/** A country: its town's stage name part, its town's name, and its action stage's. */
interface Country {
    readonly town: string;
    readonly name: string;
    readonly stage: string;
    /** the id of its stage's place and its town's (the first two ever named keep theirs) */
    readonly id: string;
}

const COUNTRIES: Readonly<Record<string, Country>> = {
    Mykonos: { town: 'Mykonos', name: 'Apotos', stage: 'Windmill Isle', id: 'apotos' },
    Africa: { town: 'Africa', name: 'Mazuri', stage: 'Savannah Citadel', id: 'mazuri' },
    EU: { town: 'EuropeanCity', name: 'Spagonia', stage: 'Rooftop Run', id: 'spagonia' },
    China: { town: 'China', name: 'Chun-nan', stage: 'Dragon Road', id: 'chun-nan' },
    Snow: { town: 'Snow', name: 'Holoska', stage: 'Cool Edge', id: 'holoska' },
    Petra: { town: 'PetraCapital', name: 'Shamar', stage: 'Arid Sands', id: 'shamar' },
    NY: { town: 'NYCity', name: 'Empire City', stage: 'Skyscraper Scamper', id: 'empire-city' },
    Beach: { town: 'SouthEastAsia', name: 'Adabat', stage: 'Jungle Joyride', id: 'adabat' },
};

/** The eight countries, by the keys flags.ts uses: the place (its town's id and name), the name
 * of its action stage and its town's stage name part. */
export const SU_COUNTRIES: ReadonlyArray<{ readonly key: string; readonly place: SuPlace; readonly stage: string; readonly town: string }> =
    Object.entries(COUNTRIES).map(([key, c]) => ({ key, place: { id: c.id, name: c.name }, stage: c.stage, town: c.town }));

/** The room a town's position names, which picks its map's layer: by day, by night (each places
 * its own medals; tools/town-maps.ts). */
export const SU_DAY_ROOM = 0;
export const SU_NIGHT_ROOM = 1;

/** The eight towns: the part of their stage names that names them (`Town_<part>`), and the place. */
export const SU_TOWNS: ReadonlyArray<{ readonly stagePart: string; readonly place: SuPlace }> = Object.values(COUNTRIES).map(c => ({
    stagePart: c.town,
    place: { id: c.id, name: c.name },
}));

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* An action stage's act: the stage name, its country, its form and the act's number as HedgeDocs
 * gives it ("1", "1-2"); act 1 of either form is the stage itself */
type Act = readonly [stageName: string, country: string, form: SuForm, act: string];

const ACTS: readonly Act[] = [
    ['ActD_MykonosAct1', 'Mykonos', 'day', '1'],
    ['ActD_SubMykonos_04', 'Mykonos', 'day', '1-2'],
    ['ActD_MykonosAct2', 'Mykonos', 'day', '2'],
    ['ActD_SubMykonos_05', 'Mykonos', 'day', '2-2'],
    ['ActD_SubMykonos_01', 'Mykonos', 'day', '3'],
    ['ActD_SubMykonos_02', 'Mykonos', 'day', '4'],
    ['ActD_Africa', 'Africa', 'day', '1'],
    ['ActD_SubAfrica_05', 'Africa', 'day', '1-2'],
    ['ActD_SubAfrica_01', 'Africa', 'day', '2'],
    ['ActD_SubAfrica_03', 'Africa', 'day', '3'],
    ['ActD_SubAfrica_06', 'Africa', 'day', '3-2'],
    ['ActD_SubAfrica_02', 'Africa', 'day', '4'],
    ['ActD_SubAfrica_04', 'Africa', 'day', '5'],
    ['ActD_EU', 'EU', 'day', '1'],
    ['ActD_SubEU_05', 'EU', 'day', '1-2'],
    ['ActD_SubEU_01', 'EU', 'day', '2'],
    ['ActD_SubEU_06', 'EU', 'day', '2-2'],
    ['ActD_SubEU_02', 'EU', 'day', '3'],
    ['ActD_SubEU_03', 'EU', 'day', '4'],
    ['ActD_SubEU_04', 'EU', 'day', '5'],
    ['ActD_China', 'China', 'day', '1'],
    ['ActD_SubChina_05', 'China', 'day', '1-2'],
    ['ActD_SubChina_03', 'China', 'day', '2'],
    ['ActD_SubChina_06', 'China', 'day', '2-2'],
    ['ActD_SubChina_04', 'China', 'day', '3'],
    ['ActD_SubChina_01', 'China', 'day', '4'],
    ['ActD_SubChina_02', 'China', 'day', '5'],
    ['ActD_Snow', 'Snow', 'day', '1'],
    ['ActD_SubSnow_04', 'Snow', 'day', '1-2'],
    ['ActD_SubSnow_01', 'Snow', 'day', '2'],
    ['ActD_SubSnow_05', 'Snow', 'day', '2-2'],
    ['ActD_SubSnow_02', 'Snow', 'day', '3'],
    ['ActD_SubSnow_03', 'Snow', 'day', '4'],
    ['ActD_Petra', 'Petra', 'day', '1'],
    ['ActD_SubPetra_04', 'Petra', 'day', '1-2'],
    ['ActD_SubPetra_03', 'Petra', 'day', '2'],
    ['ActD_NY', 'NY', 'day', '1'],
    ['ActD_SubNY_03', 'NY', 'day', '1-2'],
    ['ActD_SubNY_01', 'NY', 'day', '2'],
    ['ActD_SubNY_02', 'NY', 'day', '3'],
    ['ActD_Beach', 'Beach', 'day', '1'],
    ['ActD_SubBeach_05', 'Beach', 'day', '1-2'],
    ['ActD_SubBeach_02', 'Beach', 'day', '2'],
    ['ActD_SubBeach_04', 'Beach', 'day', '3'],
    ['ActD_SubBeach_01', 'Beach', 'day', '4'],
    ['ActD_SubBeach_03', 'Beach', 'day', '5'],
    ['ActN_MykonosEvil', 'Mykonos', 'night', '1'],
    ['ActN_SubMykonos_03', 'Mykonos', 'night', '1-2'],
    ['ActN_SubMykonos_04', 'Mykonos', 'night', '1-3'],
    ['ActN_SubMykonos_01', 'Mykonos', 'night', '2'],
    ['ActN_AfricaEvil', 'Africa', 'night', '1'],
    ['ActN_SubAfrica_01', 'Africa', 'night', '2'],
    ['ActN_SubAfrica_02', 'Africa', 'night', '3'],
    ['ActN_SubAfrica_03', 'Africa', 'night', '4'],
    ['ActN_EUEvil', 'EU', 'night', '1'],
    ['ActN_SubEU_02', 'EU', 'night', '1-2'],
    ['ActN_SubEU_01', 'EU', 'night', '2'],
    ['ActN_ChinaEvil', 'China', 'night', '1'],
    ['ActN_SubChina_03', 'China', 'night', '1-2'],
    ['ActN_SubChina_01', 'China', 'night', '2'],
    ['ActN_SubChina_02', 'China', 'night', '3'],
    ['ActN_PetraEvil', 'Petra', 'night', '1'],
    ['ActN_SubPetra_03', 'Petra', 'night', '2'],
    ['ActN_SubPetra_02', 'Petra', 'night', '3'],
    ['ActN_SnowEvil', 'Snow', 'night', '1'],
    ['ActN_SubSnow_01', 'Snow', 'night', '2'],
    ['ActN_SubSnow_02', 'Snow', 'night', '3'],
    ['ActN_NYEvil', 'NY', 'night', '1'],
    ['ActN_SubNY_02', 'NY', 'night', '2'],
    ['ActN_SubNY_01', 'NY', 'night', '3'],
    ['ActN_BeachEvil', 'Beach', 'night', '1'],
    ['ActN_SubBeach_03', 'Beach', 'night', '1-2'],
    ['ActN_SubBeach_01', 'Beach', 'night', '2'],
    ['ActN_SubBeach_02', 'Beach', 'night', '3'],
];

/* the archives' mission stages: a country's own, by day and by night (Spagonia's night ones are
 * three, numbered) */
const MISSIONS: readonly (readonly [stageName: string, country: string, form: SuForm])[] = [
    ...Object.keys(COUNTRIES).map(c => [`ActD_Mission_${c}`, c, 'day'] as const),
    ...Object.keys(COUNTRIES)
        .filter(c => c !== 'EU')
        .map(c => [`ActN_Mission_${c}`, c, 'night'] as const),
    ['ActN_MissionEU_01', 'EU', 'night'],
    ['ActN_MissionEU_02', 'EU', 'night'],
    ['ActN_MissionEU_03', 'EU', 'night'],
];

/* bosses go by one name: theirs would give away who is fought, where (design rule 11) */
const BOSS: SuPlace = { id: 'boss', name: 'A boss' };
const BOSSES = [
    'BossEggBeetle',
    'BossEggRayBird',
    'BossPhoenix',
    'BossDarkGaiaMoray',
    'BossPetra',
    'BossEggLancer',
    'BossEggDragoon',
    'BossDarkGaia1_1Air',
    'BossDarkGaia1_1Run',
    'BossDarkGaia1_2Run',
    'BossDarkGaia1_3Run',
    'BossFinalDarkGaia',
];

function country(key: string): Country {
    const found = COUNTRIES[key];
    /* the tables above name only these: another is a typo */
    if (!found) throw new Error(`sonic-unleashed: no country ${key}`);
    return found;
}

/* The first two places ever named keep their ids (registry, saved notes). A stage's first act by
 * night is a place of its own, as its later acts are: each act has its own map (built from the
 * disc, tools/stage-maps.ts), and the map is picked by the place alone (no position is
 * read in a stage). Until v0.2.17 it shared the day act's id. */
function actPlace(c: Country, form: SuForm, act: string): SuPlace {
    if (act !== '1') return { id: slug(`${c.stage} ${form} act ${act}`), name: `${c.stage}, ${form} act ${act} (${c.name})` };
    const stage = c.id === 'spagonia' ? 'rooftop-run' : slug(c.stage);
    return form === 'day'
        ? { id: stage, name: `${c.stage} (${c.name})` }
        : { id: `${stage}-night`, name: `${c.stage} by night (${c.name})` };
}

function buildStages(): Map<string, SuStage> {
    const stages = new Map<string, SuStage>();
    const add = (name: string, stage: SuStage) => {
        if (stages.has(name)) throw new Error(`sonic-unleashed: stage ${name} listed twice`);
        stages.set(name, stage);
    };
    for (const c of Object.values(COUNTRIES)) {
        const town: SuPlace = { id: c.id, name: c.name };
        const entrance: SuPlace = { id: `${c.id}-entrance`, name: `${c.name} Entrance` };
        for (const form of ['day', 'night'] as const) {
            const night = form === 'night' ? '_Night' : '';
            add(`Town_${c.town}${night}`, { place: town, form, kind: 'town' });
            add(`Town_${c.town}ETF${night}`, { place: entrance, form, kind: 'other' });
        }
    }
    for (const [lab, key] of [['EULabo', 'EU'], ['PetraLabo', 'Petra']] as const) {
        const c = country(key);
        const place: SuPlace = { id: `${c.id}-lab`, name: `${c.name} lab` };
        add(`Town_${lab}`, { place, form: 'day', kind: 'other' });
        add(`Town_${lab}_Night`, { place, form: 'night', kind: 'other' });
    }
    for (const [name, key, form, act] of ACTS)
        add(name, { place: actPlace(country(key), form, act), form, kind: 'action' });
    for (const [name, key, form] of MISSIONS) {
        const c = country(key);
        add(name, { place: { id: `${c.id}-mission`, name: `A mission in ${c.name}` }, form, kind: 'other' });
    }
    const eggmanland: SuPlace = { id: 'eggmanland', name: 'Eggmanland' };
    /* no day or night in these names: who plays isn't in the stage name, so no form is given */
    add('Town_EggManBase', { place: { id: 'eggmanland-town', name: 'Eggmanland town' }, kind: 'other' });
    add('Act_EggmanLand', { place: eggmanland, kind: 'action' });
    const tornado: SuPlace = { id: 'tornado-defense', name: 'Tornado Defense' };
    add('ExStageTails1', { place: tornado, kind: 'other' });
    add('ExStageTails2', { place: tornado, kind: 'other' });
    for (const name of BOSSES) add(name, { place: BOSS, kind: 'other' });
    return stages;
}

/** An act by stage name: the archive its map is built from, its place, and who plays it. */
export interface SuAct {
    readonly stageName: string;
    readonly place: SuPlace;
    readonly form: SuForm;
}

const actsOf = (wanted: SuForm): readonly SuAct[] =>
    ACTS.filter(([, , form]) => form === wanted).map(([stageName, key, form, act]) => ({ stageName, place: actPlace(country(key), form, act), form }));

/** The day acts (Sonic's). */
export const SU_DAY_ACTS: readonly SuAct[] = actsOf('day');
/** The night acts (the Werehog's). */
export const SU_NIGHT_ACTS: readonly SuAct[] = actsOf('night');

/* the game's stage name → the place, the form and the kind */
const STAGES: ReadonlyMap<string, SuStage> = buildStages();

/** The stage names a run has shown on the game's own screen (README, Verification). */
export const SU_STAGES_SEEN: ReadonlySet<string> = new Set([
    'Town_EuropeanCity',
    'Town_EuropeanCity_Night',
    'ActD_EU',
    'ActN_EUEvil',
    'Town_Snow_Night',
    'Town_Mykonos',
    'Town_China_Night',
    'Town_PetraCapital',
    'Town_PetraCapital_Night',
    'Town_Africa',
]);

/** Every stage name the pack names. */
export const SU_STAGE_NAMES: readonly string[] = [...STAGES.keys()];

export const SU_PLACES: ReadonlyMap<string, SuPlace> = new Map(
    [SU_TITLE, SU_WORLD_MAP, SU_ELSEWHERE, ...[...STAGES.values()].map(s => s.place)].map(p => [p.id, p]),
);

/** The place, form and kind a stage name is, or undefined for a name the pack doesn't list. */
export function findStage(name: string): SuStage | undefined {
    return STAGES.get(name);
}
