import type { Condition, PinRule } from '@gameslate/sdk';
import { SU_COUNTRIES, type SuForm, type SuPlace } from './places.js';

/*
 * The medals the save data's stage records hold (addresses.ts, SU_STAGE_RECORDS): a record's id
 * is its country's number times 10,000 plus the stage's, and a town's record holds the medals
 * its own set files place, one bit for each medal's `<Index>` (the pin's id, tools/town-maps.ts).
 * By day a town places Moon Medals, so its day record's Moon word holds them; by night, Sun
 * Medals and the night record's Sun word. Ids only; the medals' places stay on the disc.
 * Which country is which number: Spagonia (5) and Holoska (9) by their globe panels' medal counts
 * on two saves each; Spagonia's day and night records, Apotos's (6) day record and Chun-nan's (3)
 * night record by a medal picked up on two saves each (su5-medal, su5-night, su7-apotos,
 * su7-ec-apotos, su7-chun-nan2, su7-ec-chun-nan); the rest from
 * which records each save holds (the countries it has opened) and their action stages' medal
 * counts (README, Verification).
 */

/** The flag set the source streams: each town's collected medals for one form, a byte of bits. */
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

/** A town record's medals fit a byte: the pin rules test a bit each. The eight towns' set files fit
 * it (read by the map build on the PC, 2026-12-21), and the build refuses an index past the byte
 * (tools/town-maps.ts). */
export const SU_TOWN_MEDAL_BITS = 8;

/* each country's number in the record ids, by the country keys of places.ts. Spagonia's (5) and
 * Holoska's (9) are checked against their globe panels' counts, Apotos's (6) and Chun-nan's (3) by
 * a pickup changing their record on two saves; Shamar's (8) changed on one save; the other four follow from which numbers each of the five
 * saves holds records for and are unchecked (README, Verification) */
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
/* the countries whose number runs on two saves tied to the screen (README, Verification): a
 * globe panel's counts (Spagonia, Holoska) or a medal picked up in the town changing its record
 * (Spagonia by day and night, Apotos by day, Chun-nan by night). The other form's record follows
 * the day 10 / night 1010 pattern Spagonia showed both of. Shamar's day record changed on one save
 * only, so it waits. Only these towns' pins tick; the others' are drawn unticked until runs check
 * them */
/** each checked country's evidence: the shared saves (README, Verification) its runs tied it on;
 * the Xbox 360 route asks for two at least (medals.test.ts holds it) */
export const SU_CHECKED_COUNTRY_SAVES: Readonly<Record<string, readonly string[]>> = {
    EU: ['2023-07-15a', '2023-07-18-ec', 'near-end'],
    Snow: ['2023-07-19', 'finished'],
    Mykonos: ['near-end', '2023-07-18-ec'],
    China: ['near-end', '2023-07-18-ec'],
};
const CHECKED_COUNTRIES: ReadonlySet<string> = new Set(Object.keys(SU_CHECKED_COUNTRY_SAVES));
const RECORD_ID_PER_COUNTRY = 10000;
const DAY_TOWN_STAGE = 10;
const NIGHT_TOWN_STAGE = 1010;

export interface SuMedalTown {
    readonly place: SuPlace;
    readonly form: SuForm;
    /** the record's id */
    readonly recordId: number;
    /** which of the record's words holds this form's medals */
    readonly word: 'moon' | 'sun';
    /** the pins' id stem (tools/town-maps.ts) */
    readonly pin: 'moon-medal' | 'sun-medal';
    /** whether the record's number is tied to the town on screen, so its pins tick */
    readonly checked: boolean;
}

/** The towns by form, in the order of the medal set's bytes. */
export const SU_MEDAL_TOWNS: readonly SuMedalTown[] = SU_COUNTRIES.flatMap(({ key, place }) => {
    const n = COUNTRY_NUMBERS[key];
    /* places.ts names only these eight: another is a typo */
    if (n === undefined) throw new Error(`sonic-unleashed: no record number for ${key}`);
    const checked = CHECKED_COUNTRIES.has(key);
    return [
        { place, form: 'day', recordId: n * RECORD_ID_PER_COUNTRY + DAY_TOWN_STAGE, word: 'moon', pin: 'moon-medal', checked },
        { place, form: 'night', recordId: n * RECORD_ID_PER_COUNTRY + NIGHT_TOWN_STAGE, word: 'sun', pin: 'sun-medal', checked },
    ] as const;
});

/** A checked country's medals (SU-16): every record of its number summed, Sun and Moon, as its
 * globe panel counts them (the numbers before the slash; the totals after it are the disc's,
 * not shown). Tied on the same runs as its pins: each panel's counts were its number's sums on two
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

/** A town medal pin collected: its town's byte holds its index's bit. */
export function medalCollected(town: number, index: number): Condition {
    return { bit: { set: SU_MEDAL_SET, index: town, mask: 1 << index } };
}

/** One rule per pin a checked town's byte can tick: `<pin>-<index>` in the town, by the bit `index`. */
export const SU_MEDAL_PIN_RULES: PinRule[] = SU_MEDAL_TOWNS.flatMap((town, i) =>
    Array.from({ length: town.checked ? SU_TOWN_MEDAL_BITS : 0 }, (_, bit) => ({
        id: `${town.place.id}-${town.pin}-${bit}`,
        match: { at: town.place.id, ids: [`${town.pin}-${bit}`] },
        collectedBy: medalCollected(i, bit),
    })),
);
