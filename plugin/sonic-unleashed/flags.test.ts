import { describe, expect, it } from 'vitest';
import { spansOf, SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_OPEN_FLAGS, SU_VISITED_FLAGS } from './flags.js';
import { SU_COUNTRIES } from './places.js';

const opts = { bytes: 1, maxGap: 0x10, maxSpan: 0x40 };

describe('spansOf', () => {
    it.each([
        ['nothing', [], []],
        ['one address', [0x100], [{ start: 0x100, length: 1 }]],
        ['neighbours, in any order', [0x108, 0x100, 0x104], [{ start: 0x100, length: 9 }]],
        ['the same address twice', [0x100, 0x100], [{ start: 0x100, length: 1 }]],
        ['a gap of exactly the most', [0x100, 0x111], [{ start: 0x100, length: 0x12 }]],
        ['a run of exactly one read', [0x100, 0x110, 0x120, 0x130, 0x13f], [{ start: 0x100, length: 0x40 }]],
        ['a gap past the most', [0x100, 0x112], [{ start: 0x100, length: 1 }, { start: 0x112, length: 1 }]],
        [
            'a run longer than one read',
            [0x100, 0x110, 0x120, 0x130, 0x140],
            [{ start: 0x100, length: 0x31 }, { start: 0x140, length: 1 }],
        ],
    ] as const)('covers %s', (_, addresses, spans) => {
        expect(spansOf(addresses, opts)).toEqual(spans);
    });

    it('covers each address with its bytes', () => {
        expect(spansOf([0x100, 0x104], { ...opts, bytes: 4 })).toEqual([{ start: 0x100, length: 8 }]);
    });
});

describe('the flag positions', () => {
    it("name places.ts's countries, each once", () => {
        expect(Object.keys(SU_COUNTRY_FLAGS).sort()).toEqual(SU_COUNTRIES.map(c => c.key).sort());
    });

    it('give every flag one position', () => {
        const all = [
            ...Object.values(SU_COUNTRY_FLAGS).flatMap(c => [c.open, c.visited, c.day, c.night, c.boss, c.tornado].filter(f => f !== undefined)),
            ...Object.values(SU_EGGMANLAND_FLAGS),
        ];
        expect(new Set(all).size).toBe(all.length);
        expect(SU_OPEN_FLAGS).toHaveLength(9);
        expect(SU_VISITED_FLAGS).toHaveLength(9);
    });
});
