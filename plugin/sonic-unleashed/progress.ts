import type { CatalogueMission, CollectibleSet, Condition, MissionSection } from '@mabelguide/sdk';
import { SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_FLAG_SET, type SuCountryFlags } from './flags.js';
import { SU_COUNTRIES, type SuPlace } from './places.js';

/*
 * The Missions and Progress the game's flags tick (flags.ts): each country's day stage, night
 * stage and boss cleared or not, the countries open and the towns visited. Names are the pack's
 * own place names (places.ts); a boss is "<country>'s boss" (who is fought is a spoiler, as in places.ts).
 * A country's stages are safe to name once it is open on the globe.
 */

const flag = (index: number): Condition => ({ bit: { set: SU_FLAG_SET, index, mask: 1 } });

interface Country {
    readonly place: SuPlace;
    readonly stage: string;
    readonly flags: SuCountryFlags;
}

/* in SU_COUNTRY_FLAGS' order, the story's */
const COUNTRIES: readonly Country[] = Object.entries(SU_COUNTRY_FLAGS).map(([key, flags]) => {
    const found = SU_COUNTRIES.find(c => c.key === key);
    /* flags.ts names only places.ts's countries: another is a typo */
    if (!found) throw new Error(`sonic-unleashed: no country ${key}`);
    return { place: found.place, stage: found.stage, flags };
});

function countryMissions({ place, stage, flags }: Country): CatalogueMission[] {
    const mission = (part: string, title: string, index: number): CatalogueMission => ({
        id: `clear-${place.id}-${part}`,
        title,
        group: 'main',
        section: place.name,
        done: flag(index),
        revealWhen: flag(flags.open),
    });
    return [
        mission('day', `${stage} by day`, flags.day),
        mission('night', `${stage} by night`, flags.night),
        ...(flags.boss === undefined ? [] : [mission('boss', `${place.name}'s boss`, flags.boss)]),
        ...(flags.tornado === undefined ? [] : [mission('tornado', 'Tornado Defense, part 1', flags.tornado)]),
    ];
}

const EGGMANLAND: SuPlace = { id: 'eggmanland', name: 'Eggmanland' };

/* Eggmanland's Select stage list: its stage (cleared once both its clears are set: the saves
 * that show it cleared hold both), its boss and the second Tornado Defense */
function eggmanlandMissions(): CatalogueMission[] {
    const f = SU_EGGMANLAND_FLAGS;
    const mission = (part: string, title: string, done: Condition): CatalogueMission => ({
        id: `clear-${EGGMANLAND.id}-${part}`,
        title,
        group: 'main',
        section: EGGMANLAND.name,
        done,
        revealWhen: flag(f.open),
    });
    return [
        mission('stage', 'Eggmanland', { all: [flag(f.day), flag(f.night)] }),
        mission('boss', "Eggmanland's boss", flag(f.boss)),
        mission('tornado', 'Tornado Defense, part 2', flag(f.tornado)),
    ];
}

export const SU_MISSIONS: CatalogueMission[] = [...COUNTRIES.flatMap(countryMissions), ...eggmanlandMissions()];

/* a country's heading, kept back with its stages until it opens */
export const SU_MISSION_SECTIONS: MissionSection[] = [...COUNTRIES, { place: EGGMANLAND, flags: SU_EGGMANLAND_FLAGS }].map(c => ({
    section: c.place.name,
    revealWhen: flag(c.flags.open),
}));

export const SU_PROGRESS_SETS: CollectibleSet[] = [
    {
        id: 'countries',
        title: 'Countries open',
        noun: 'Country',
        counter: 'countries-open',
        entries: [...COUNTRIES, { place: EGGMANLAND, flags: SU_EGGMANLAND_FLAGS }].map(c => ({
            id: c.place.id,
            name: c.place.name,
            collectedBy: flag(c.flags.open),
            revealWhen: flag(c.flags.open),
        })),
    },
    {
        id: 'towns',
        title: 'Towns visited',
        noun: 'Town',
        counter: 'towns-visited',
        entries: [...COUNTRIES, { place: { id: 'eggmanland-town', name: 'Eggmanland town' }, flags: SU_EGGMANLAND_FLAGS }].map(c => ({
            id: c.place.id,
            name: c.place.name,
            collectedBy: flag(c.flags.visited),
            revealWhen: flag(c.flags.open),
        })),
    },
];
