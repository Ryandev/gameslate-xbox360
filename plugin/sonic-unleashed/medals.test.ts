import { isPinCollected, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { medalBytes, medalLevel, recordCountry, SU_CHECKED_COUNTRY_SAVES, SU_COUNTRY_MEDALS, SU_MEDAL_PIN_RULES, SU_MEDAL_SET, townRecords } from './medals.js';

const at = (locationId: string, medals: { sun: number; moon: number }): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId,
    position: null,
    objectives: {},
    flags: {},
    flagSets: { [SU_MEDAL_SET]: medalBytes(medals) },
});
const pin = (id: string) => ({ id, label: id });
const tickedPins = (state: GameState) =>
    ['sun', 'moon'].flatMap(kind => Array.from({ length: 32 }, (_, i) => `${kind}-medal-${i}`)).filter(id => isPinCollected(pin(id), SU_MEDAL_PIN_RULES, state));

describe('the medal records (SU-14, SU-23, SU-27)', () => {
    it("ticks a pin by its index's bit in its kind's word, in a town and in an act", () => {
        for (const place of ['spagonia', 'mazuri', 'rooftop-run', 'rooftop-run-night'])
            expect(tickedPins(at(place, { sun: 0b10000000101, moon: 0b1010 })), place).toEqual(['sun-medal-0', 'sun-medal-2', 'sun-medal-10', 'moon-medal-1', 'moon-medal-3']);
    });

    it('holds a whole word of each kind, its top bit too', () => {
        expect(tickedPins(at('spagonia', { sun: 0x80000000, moon: 0 }))).toEqual(['sun-medal-31']);
        expect(tickedPins(at('spagonia', { sun: 0, moon: 0x80010000 }))).toEqual(['moon-medal-16', 'moon-medal-31']);
        expect(medalBytes({ sun: 0x80010203, moon: 0x4 })).toEqual([3, 2, 1, 0x80, 4, 0, 0, 0]);
    });

    it('ticks nothing while the medals here are unknown', () => {
        const state = at('spagonia', { sun: 0, moon: 0 });
        expect(tickedPins({ ...state, flagSets: {} })).toEqual([]);
    });

    it("finds a town's day and night records from either's id, and none from an act's", () => {
        for (const id of [50010, 51010]) expect(townRecords(id)).toEqual({ day: 50010, night: 51010 });
        for (const id of [50040, 51040, 50100, 50000, 1000, 0]) expect(townRecords(id), String(id)).toBeUndefined();
    });

    it("SU-16: counts the medals of the checked countries alone, each by its number in the record ids", () => {
        expect(SU_COUNTRY_MEDALS.map(c => `${c.place.id} ${c.number} ${c.sun} ${c.moon}`)).toEqual([
            'apotos 6 sun-medals-apotos moon-medals-apotos',
            'mazuri 1 sun-medals-mazuri moon-medals-mazuri',
            'spagonia 5 sun-medals-spagonia moon-medals-spagonia',
            'chun-nan 3 sun-medals-chun-nan moon-medals-chun-nan',
            'holoska 9 sun-medals-holoska moon-medals-holoska',
            'shamar 8 sun-medals-shamar moon-medals-shamar',
        ]);
        expect(new Set(SU_COUNTRY_MEDALS.map(c => c.key))).toEqual(new Set(Object.keys(SU_CHECKED_COUNTRY_SAVES)));
        expect([50010, 51010, 50040, 59999, 60000, 1000].map(recordCountry)).toEqual([5, 5, 5, 5, 6, 0]);
    });

    it('SU-16: counts a country only on evidence from two shared saves or more (the Xbox 360 route)', () => {
        for (const [country, saves] of Object.entries(SU_CHECKED_COUNTRY_SAVES))
            expect(new Set(saves).size, country).toBeGreaterThanOrEqual(2);
    });

    /* the runs' pickups (README, Verification): the player's position written onto a medal the
     * record lacked, and the game set the medal's bit; each row is the record's word before and
     * after */
    it.each([
        { run: 'su7-apotos', place: 'apotos', kind: 'moon', before: 0b1, after: 0b11, medal: 'moon-medal-1' },
        { run: 'su7-chun-nan2', place: 'chun-nan', kind: 'sun', before: 0, after: 0b1, medal: 'sun-medal-0' },
        { run: 'su7-shamar-day', place: 'shamar', kind: 'moon', before: 0b111, after: 0b1111, medal: 'moon-medal-3' },
        { run: 'sustage-med1', place: 'rooftop-run-night', kind: 'sun', before: 0b111, after: 0b10111, medal: 'sun-medal-4' },
        { run: 'sustage-med2', place: 'rooftop-run-night', kind: 'moon', before: 0b1111, after: 0b101111, medal: 'moon-medal-5' },
        { run: 'sustage-med3', place: 'rooftop-run', kind: 'moon', before: 0b1011001, after: 0b1111001, medal: 'moon-medal-5' },
        { run: 'sustage-med4', place: 'rooftop-run', kind: 'moon', before: 0b1011001, after: 0b1011011, medal: 'moon-medal-1' },
    ] as const)('$run: $medal ticks in $place once the game sets its bit, and no other pin changes', ({ place, kind, before, after, medal }) => {
        const ticked = (word: number) => tickedPins(at(place, { sun: 0, moon: 0, [kind]: word }));
        expect(ticked(before)).not.toContain(medal);
        expect(ticked(after).filter(id => !ticked(before).includes(id))).toEqual([medal]);
    });
});

describe("a medal count's level (SU-30)", () => {
    it('goes up at each count the executable names, and not a medal before', () => {
        const steps = [
            [15, 2],
            [30, 3],
            [45, 4],
            [60, 5],
            [80, 6],
            [120, 7],
        ] as const;
        expect(medalLevel(0)).toBe(1);
        for (const [count, level] of steps) {
            expect(medalLevel(count - 1), String(count - 1)).toBe(level - 1);
            expect(medalLevel(count), String(count)).toBe(level);
        }
        expect(medalLevel(200)).toBe(7);
    });
});
