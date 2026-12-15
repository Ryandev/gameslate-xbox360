import type { GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { describeState, suPack } from './pack.js';

const state = (over: Partial<GameState>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'spagonia',
    position: null,
    objectives: {},
    flags: {},
    ...over,
});

describe('describeState', () => {
    it.each([
        [
            'a town, with everything',
            { variant: 'night', counters: { lives: 6, rings: 7919, sunLevel: 7 } },
            [
                'At Spagonia',
                'Playing as the Werehog (night)',
                '6 lives',
                '7919 rings held',
                'Sun medal level 7',
            ],
        ],
        [
            'an action stage, with the lives',
            { locationId: 'rooftop-run', variant: 'day', counters: { lives: 5 } },
            ['At Rooftop Run (Spagonia)', 'Playing as Sonic (day)', '5 lives'],
        ],
        ['the World Map', { phase: 'menu' as const, locationId: 'world-map' }, ['At World Map']],
        ['the title', { phase: 'menu' as const, locationId: 'title' }, ['At Title']],
        ['an unnamed stage', { locationId: 'elsewhere', counters: { rings: 0 } }, ['At A town or stage not named yet', '0 rings held']],
    ])('tells the AI %s', (_, over, lines) => {
        expect(describeState(state(over))).toEqual(lines);
    });

    it.each([
        ['a place it has no name for', { locationId: 'nowhere' }, /no place nowhere/],
        ['a form it has no name for', { variant: 'dusk' }, /no form dusk/],
    ])('says %s, rather than leave it out', (_, over, why) => {
        expect(() => describeState(state(over))).toThrow(why);
    });
});

describe('suPack', () => {
    it("SU-02: shows the save's values together, only where they're read", () => {
        expect(suPack.catalogue.inventoryLayouts).toEqual([
            expect.objectContaining({ counters: ['lives', 'rings', 'sunLevel'], hideMissing: true }),
        ]);
    });
});
