import type { Condition, PinRule } from '@mabelguide/sdk';
import { SU_COUNTRIES, type SuPlace } from './places.js';

/*
 * The medals the save data's stage records hold (addresses.ts, SU_STAGE_RECORDS): a record's id
 * is its country's number times 10,000 plus the stage's. A record holds a bit for each Moon Medal
 * and each Sun Medal its stage's set files place, by the medal's `<Index>` (the pin's id,
 * tools/town-maps.ts). The game itself says which record the stage running writes to
 * (SU_CHAIN.recordId), so its pins tick from that one and no table of stages is needed. Ids only;
 * the medals' places stay on the disc.
 */

/** The flag set the source streams: the medals collected in the town or act running, a bit each by
 * index: the Sun Medals' 32 bits in the first four bytes (the lowest first), the Moon Medals'
 * in the next four. */
export const SU_MEDAL_SET = 'medals';

/** The counters the source keeps: every Sun Medal and Moon Medal the records hold, as the World
 * Map and a town's HUD count them. */
export const SU_SUN_MEDALS = 'sun-medals';
export const SU_MOON_MEDALS = 'moon-medals';

/** The levels the game gives the two counts ("lv5 (71)" on the World Map). */
export const SU_SUN_LEVEL = 'sun-level';
export const SU_MOON_LEVEL = 'moon-level';

/* the medals each level past the first takes, from the disc executable's own table (0x825161C0,
 * read by the level getter 0x82517350 the World Map, a town's HUD and the Status page call); the
 * same for the Sun and the Moon */
const MEDAL_LEVEL_COUNTS = [15, 30, 45, 60, 80, 120] as const;

/** The Sun or Moon Medal level the game shows for a count: 1 to 7. */
export const medalLevel = (count: number): number => 1 + MEDAL_LEVEL_COUNTS.filter(needed => count >= needed).length;

/** A record's word of medals: the maps refuse an index past it (tools/town-maps.ts). */
export const SU_MEDAL_BITS = 32;

/* each country's number in the record ids, by the country keys of places.ts. The checked ones are
 * below; Empire City's (7) and Adabat's (2) follow from which numbers each of the five saves holds
 * records for (README, Verification) */
const COUNTRY_NUMBERS: Readonly<Record<string, number>> = {
    Africa: 1,
    Beach: 2,
    China: 3,
    EU: 5,
    Mykonos: 6,
    NY: 7,
    Petra: 8,
    Snow: 9,
};
/* the countries whose number runs on two saves tied to the screen (README, Verification): its
 * globe panel's counts beside the number's sums (all six), and in all but Holoska the town's own
 * record too, by a medal picked up there or by the record's id the game holds in it. Only these
 * countries' counts are shown (SU-16) */
/** each checked country's evidence: the shared saves (README, Verification) its runs tied it on;
 * the Xbox 360 route asks for two at least (medals.test.ts holds it) */
export const SU_CHECKED_COUNTRY_SAVES: Readonly<Record<string, readonly string[]>> = {
    EU: ['2023-07-15a', '2023-07-18-ec', 'near-end'],
    Snow: ['2023-07-19', 'finished'],
    Mykonos: ['near-end', '2023-07-18-ec'],
    China: ['near-end', '2023-07-18-ec'],
    Petra: ['near-end', 'finished'],
    Africa: ['near-end', '2023-07-19'],
};
const CHECKED_COUNTRIES: ReadonlySet<string> = new Set(Object.keys(SU_CHECKED_COUNTRY_SAVES));
const RECORD_ID_PER_COUNTRY = 10000;
const DAY_TOWN_STAGE = 10;
const NIGHT_TOWN_STAGE = 1010;

/** A town's two records from the id of either: by day its Moon Medals are collected into one, by
 * night its Sun Medals into the other. Undefined for an id that is no town's. */
export function townRecords(recordId: number): { readonly day: number; readonly night: number } | undefined {
    const stage = recordId % RECORD_ID_PER_COUNTRY;
    if (stage !== DAY_TOWN_STAGE && stage !== NIGHT_TOWN_STAGE) return undefined;
    const country = recordId - stage;
    return { day: country + DAY_TOWN_STAGE, night: country + NIGHT_TOWN_STAGE };
}

/** A checked country's medals (SU-16): every record of its number summed, Sun and Moon, as its
 * globe panel counts them (the numbers before the slash; the totals after it are the disc's,
 * not shown). Each panel's counts were its number's sums on two
 * saves or more (README, Verification). */
export interface SuCountryMedals {
    readonly key: string;
    readonly place: SuPlace;
    /** the country's number in the record ids */
    readonly number: number;
    /** the counters the source keeps */
    readonly sun: string;
    readonly moon: string;
}

/** The checked countries, in places.ts' order. */
export const SU_COUNTRY_MEDALS: readonly SuCountryMedals[] = SU_COUNTRIES.filter(c => CHECKED_COUNTRIES.has(c.key)).map(({ key, place }) => {
    const number = COUNTRY_NUMBERS[key];
    /* checked countries are places.ts's: a miss is a typo */
    if (number === undefined) throw new Error(`sonic-unleashed: no record number for ${key}`);
    return { key, place, number, sun: `${SU_SUN_MEDALS}-${place.id}`, moon: `${SU_MOON_MEDALS}-${place.id}` };
});

/** The country a record's id belongs to: its number. */
export const recordCountry = (recordId: number): number => Math.floor(recordId / RECORD_ID_PER_COUNTRY);

const MEDAL_PINS = ['sun-medal', 'moon-medal'] as const;
const BYTES_PER_KIND = SU_MEDAL_BITS / 8;

/** The two words as the flag set's bytes. */
export const medalBytes = ({ sun, moon }: { readonly sun: number; readonly moon: number }): number[] =>
    [sun, moon].flatMap(word => Array.from({ length: BYTES_PER_KIND }, (_, i) => (word >>> (8 * i)) & 0xff));

function medalCollected(kind: number, index: number): Condition {
    return { bit: { set: SU_MEDAL_SET, index: kind * BYTES_PER_KIND + (index >> 3), mask: 1 << (index & 7) } };
}

/** One rule per pin a record's bit can tick: `<pin>-<index>`, in whichever town or act is running
 * (the map drawn is always that one's). */
export const SU_MEDAL_PIN_RULES: PinRule[] = MEDAL_PINS.flatMap((pin, kind) =>
    Array.from({ length: SU_MEDAL_BITS }, (_, index) => ({
        id: `${pin}-${index}`,
        match: { ids: [`${pin}-${index}`] },
        collectedBy: medalCollected(kind, index),
    })),
);
