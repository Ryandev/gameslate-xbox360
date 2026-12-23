import { isPinCollected, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { medalLevel, recordCountry, SU_CHECKED_COUNTRY_SAVES, SU_COUNTRY_MEDALS, SU_MEDAL_PIN_RULES, SU_MEDAL_SET, SU_MEDAL_TOWNS } from './medals.js';

const at = (locationId: string, medals: number[]): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId,
    position: null,
    objectives: {},
    flags: {},
    flagSets: { [SU_MEDAL_SET]: medals },
});
const pin = (id: string) => ({ id, label: id });
const byte = (place: string, form: string) => SU_MEDAL_TOWNS.findIndex(t => t.place.id === place && t.form === form);

describe('the town medal records (SU-14)', () => {
    it("names each town's day record (its Moon Medals) and night record (its Sun Medals) by the ids the saves hold", () => {
        expect(SU_MEDAL_TOWNS.map(t => `${t.place.id} ${t.form} ${t.recordId} ${t.word}`)).toEqual([
            'apotos day 60010 moon',
            'apotos night 61010 sun',
            'mazuri day 10010 moon',
            'mazuri night 11010 sun',
            'spagonia day 50010 moon',
            'spagonia night 51010 sun',
            'chun-nan day 30010 moon',
            'chun-nan night 31010 sun',
            'holoska day 90010 moon',
            'holoska night 91010 sun',
            'shamar day 80010 moon',
            'shamar night 81010 sun',
            'empire-city day 70010 moon',
            'empire-city night 71010 sun',
            'adabat day 20010 moon',
            'adabat night 21010 sun',
        ]);
    });

    it("ticks a town's pin by its index's bit in its form's byte, and only in that town", () => {
        const medals = Array.from({ length: 16 }, () => 0);
        medals[byte('spagonia', 'day')] = 0b1011;
        medals[byte('spagonia', 'night')] = 0b100;
        const spagonia = at('spagonia', medals);
        const ticked = (id: string, state: GameState) => isPinCollected(pin(id), SU_MEDAL_PIN_RULES, state);
        expect(['moon-medal-0', 'moon-medal-1', 'moon-medal-2', 'moon-medal-3'].map(id => ticked(id, spagonia))).toEqual([true, true, false, true]);
        expect(['sun-medal-0', 'sun-medal-1', 'sun-medal-2', 'sun-medal-3'].map(id => ticked(id, spagonia))).toEqual([false, false, true, false]);
        /* Holoska's byte is 0: its pins of the same ids stay open */
        expect(ticked('moon-medal-0', at('holoska', medals))).toBe(false);
    });

    it('reads every pin from the medal set alone', () => {
        for (const rule of SU_MEDAL_PIN_RULES) expect(rule.collectedBy).toMatchObject({ bit: { set: SU_MEDAL_SET } });
    });

    it("tests each bit of a checked town's byte, each rule a pin id once", () => {
        const checked = SU_MEDAL_TOWNS.filter(t => t.checked).length;
        expect(SU_MEDAL_PIN_RULES).toHaveLength(checked * 8);
        expect(new Set(SU_MEDAL_PIN_RULES.map(r => r.id)).size).toBe(checked * 8);
        expect(SU_MEDAL_PIN_RULES.at(-1)).toEqual({
            id: 'holoska-sun-medal-7',
            match: { at: 'holoska', ids: ['sun-medal-7'] },
            collectedBy: { bit: { set: 'medals', index: byte('holoska', 'night'), mask: 128 } },
        });
    });

    it("ticks only the towns whose record a run tied to the screen; the others' pins stay unticked", () => {
        expect(SU_MEDAL_TOWNS.filter(t => t.checked).map(t => `${t.place.id} ${t.form}`)).toEqual([
            'apotos day',
            'apotos night',
            'spagonia day',
            'spagonia night',
            'chun-nan day',
            'chun-nan night',
            'holoska day',
            'holoska night',
        ]);
        const medals = Array.from({ length: 16 }, () => 0xff);
        for (const unchecked of ['mazuri', 'shamar', 'empire-city', 'adabat'])
            expect(isPinCollected(pin('moon-medal-0'), SU_MEDAL_PIN_RULES, at(unchecked, medals)), unchecked).toBe(false);
        expect(isPinCollected(pin('moon-medal-0'), SU_MEDAL_PIN_RULES, at('holoska', medals))).toBe(true);
    });

    it("SU-23, SU-27: an act's medal pins never tick, by day or by night, though they share the towns' pin ids", () => {
        const medals = Array.from({ length: 16 }, () => 0xff);
        for (const act of ['rooftop-run', 'windmill-isle-day-act-2', 'cool-edge', 'rooftop-run-night', 'dragon-road-night-act-2'])
            for (const id of ['sun-medal-0', 'moon-medal-0', 'moon-medal-6'])
                expect(isPinCollected(pin(id), SU_MEDAL_PIN_RULES, at(act, medals)), `${act} ${id}`).toBe(false);
    });

    it("SU-16: counts the medals of the checked countries alone, each by its number in the record ids", () => {
        expect(SU_COUNTRY_MEDALS.map(c => `${c.place.id} ${c.number} ${c.sun} ${c.moon}`)).toEqual([
            'apotos 6 sun-medals-apotos moon-medals-apotos',
            'spagonia 5 sun-medals-spagonia moon-medals-spagonia',
            'chun-nan 3 sun-medals-chun-nan moon-medals-chun-nan',
            'holoska 9 sun-medals-holoska moon-medals-holoska',
        ]);
        expect(new Set(SU_COUNTRY_MEDALS.map(c => c.key))).toEqual(new Set(Object.keys(SU_CHECKED_COUNTRY_SAVES)));
        expect([50010, 51010, 50040, 59999, 60000, 1000].map(recordCountry)).toEqual([5, 5, 5, 5, 6, 0]);
    });

    it('ticks a country only on evidence from two shared saves or more (the Xbox 360 route)', () => {
        for (const [country, saves] of Object.entries(SU_CHECKED_COUNTRY_SAVES))
            expect(new Set(saves).size, country).toBeGreaterThanOrEqual(2);
    });

    /* the runs' pickups on two saves each (README, Verification): the player's position written onto
     * a medal the record lacked, and the game set the bit; each row is the record before and after,
     * by its id (su7-ec-chun-nan's save had no record yet: the pickup made it) */
    it.each([
        { run: 'su7-apotos', place: 'apotos', form: 'day', recordId: 60010, before: 0b1, after: 0b11, medal: 'moon-medal-1' },
        { run: 'su7-chun-nan2', place: 'chun-nan', form: 'night', recordId: 31010, before: 0, after: 0b1, medal: 'sun-medal-0' },
        { run: 'su7-ec-apotos', place: 'apotos', form: 'day', recordId: 60010, before: 0b1, after: 0b11, medal: 'moon-medal-1' },
        { run: 'su7-ec-chun-nan', place: 'chun-nan', form: 'night', recordId: 31010, before: 0, after: 0b1, medal: 'sun-medal-0' },
    ])("$run: $place's $form record $recordId ticks $medal once the game sets its bit", ({ place, form, recordId, before, after, medal }) => {
        const town = byte(place, form);
        expect(SU_MEDAL_TOWNS[town]?.recordId).toBe(recordId);
        const medals = (b: number) => Array.from({ length: 16 }, (_, i) => (i === town ? b : 0));
        expect(isPinCollected(pin(medal), SU_MEDAL_PIN_RULES, at(place, medals(before)))).toBe(false);
        expect(isPinCollected(pin(medal), SU_MEDAL_PIN_RULES, at(place, medals(after)))).toBe(true);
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
