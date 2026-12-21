import { isPinCollected, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { SU_MEDAL_PIN_RULES, SU_MEDAL_SET, SU_MEDAL_TOWNS } from './medals.js';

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

    it("ticks only the towns whose record a globe panel tied to the screen; the others' pins stay unticked", () => {
        expect(SU_MEDAL_TOWNS.filter(t => t.checked).map(t => `${t.place.id} ${t.form}`)).toEqual(['spagonia day', 'spagonia night', 'holoska day', 'holoska night']);
        const medals = Array.from({ length: 16 }, () => 0xff);
        expect(isPinCollected(pin('moon-medal-0'), SU_MEDAL_PIN_RULES, at('apotos', medals))).toBe(false);
        expect(isPinCollected(pin('moon-medal-0'), SU_MEDAL_PIN_RULES, at('holoska', medals))).toBe(true);
    });
});
