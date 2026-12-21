/*
 * Which of the game's bool flags the pack reads: each flag's position among the bool flags of the
 * disc's FlagList.xml (in #Application.ar), the id the game's code looks a flag's value up by
 * (README, Verification). Positions only, the way a memory offset or a flag number is committed
 * (data-licensing.md, "ids commit"): the list and its names stay on the player's disc.
 * `flags.disc.test.ts` checks each position against the disc's own list.
 */

/** The flag set the source streams: every bool flag's byte (0 or 1), by position. */
export const SU_FLAG_SET = 'flags';

/** How many bool flags the pinned disc's FlagList.xml lists: the game makes one record each. */
export const SU_BOOL_FLAG_COUNT = 547;

/** Set once the save has been to the World Map: every save past the opening holds it. */
export const SU_VISITED_WORLD_MAP_FLAG = 0;

/** A country's flags: open (its stages selectable on the globe), its town visited, and the
 * clears of its day stage, night stage and boss, where the country has them (Apotos and Empire
 * City have no boss flag), and Spagonia's first Tornado Defense. */
export interface SuCountryFlags {
    readonly open: number;
    readonly visited: number;
    readonly day: number;
    readonly night: number;
    readonly boss?: number;
    readonly tornado?: number;
}

/** By the country keys of places.ts. */
export const SU_COUNTRY_FLAGS: Readonly<Record<string, SuCountryFlags>> = {
    Mykonos: { open: 61, visited: 239, day: 152, night: 153 },
    EU: { open: 63, visited: 241, day: 163, night: 164, boss: 165, tornado: 210 },
    Africa: { open: 59, visited: 237, day: 104, night: 105, boss: 106 },
    Snow: { open: 66, visited: 244, day: 175, night: 176, boss: 177 },
    China: { open: 60, visited: 238, day: 116, night: 117, boss: 118 },
    Petra: { open: 62, visited: 240, day: 187, night: 188, boss: 189 },
    NY: { open: 65, visited: 243, day: 128, night: 129 },
    Beach: { open: 64, visited: 242, day: 139, night: 140, boss: 141 },
};

/** Eggmanland: open, visited, its stage's two clears (one stage on its Select stage list, by
 * day and by night), its boss, and the second Tornado Defense, which its list holds. Each role
 * is the flag's name in the disc's list: the saves show the four set together (the list showing
 * all cleared) or all unset, never one alone (README, Verification, runs sur1-lists-ne and
 * sur1-lists-fin), so the stage counting as cleared only with both is the pack's choice. */
export const SU_EGGMANLAND_FLAGS = { open: 67, visited: 245, day: 199, night: 200, boss: 201, tornado: 211 } as const;

/** The opens and the visits the counters count, Eggmanland's among them. */
export const SU_OPEN_FLAGS: readonly number[] = [
    ...Object.values(SU_COUNTRY_FLAGS).map(c => c.open),
    SU_EGGMANLAND_FLAGS.open,
];
export const SU_VISITED_FLAGS: readonly number[] = [
    ...Object.values(SU_COUNTRY_FLAGS).map(c => c.visited),
    SU_EGGMANLAND_FLAGS.visited,
];

export interface Span {
    readonly start: number;
    readonly length: number;
}

/**
 * The reads that cover `bytes` bytes at each address: neighbours closer than `maxGap` share a
 * read, up to `maxSpan` bytes long. The game allocates the flags' records one by one, so they
 * sit close together in its heap: a few reads, not one per flag. A gap wider than `maxGap` starts
 * a new read, so a read never spans memory between records the game may not have mapped.
 */
export function spansOf(
    addresses: readonly number[],
    { bytes, maxGap, maxSpan }: { readonly bytes: number; readonly maxGap: number; readonly maxSpan: number },
): Span[] {
    const sorted = [...new Set(addresses)].sort((a, b) => a - b);
    const spans: Span[] = [];
    let start: number | undefined;
    let end = 0;
    for (const at of sorted) {
        if (start !== undefined && at - end <= maxGap && at + bytes - start <= maxSpan) {
            end = at + bytes;
            continue;
        }
        if (start !== undefined) spans.push({ start, length: end - start });
        start = at;
        end = at + bytes;
    }
    if (start !== undefined) spans.push({ start, length: end - start });
    return spans;
}
