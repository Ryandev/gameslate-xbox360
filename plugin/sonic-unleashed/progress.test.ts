import { evaluate, type Condition, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { SU_BOOL_FLAG_COUNT, SU_COUNTRY_FLAGS } from './flags.js';
import { describeState } from './pack.js';
import { SU_MISSION_SECTIONS, SU_MISSIONS, SU_PROGRESS_SETS } from './progress.js';

const state = (set: readonly number[] | null): GameState => ({
    phase: 'menu',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'world-map',
    position: null,
    objectives: {},
    flags: {},
    ...(set
        ? { flagSets: { flags: Array.from({ length: SU_BOOL_FLAG_COUNT }, (_, i) => (set.includes(i) ? 1 : 0)) } }
        : {}),
});

const mission = (id: string) => {
    const found = SU_MISSIONS.find(m => m.id === id);
    if (!found) throw new Error(`no mission ${id}`);
    return found;
};
const entry = (setId: string, id: string) => {
    const found = SU_PROGRESS_SETS.find(s => s.id === setId)?.entries?.find(e => e.id === id);
    if (!found) throw new Error(`no entry ${setId}/${id}`);
    return found;
};
const result = (cond: Condition | undefined, set: readonly number[] | null) => {
    if (!cond) throw new Error('no condition');
    return evaluate(cond, state(set));
};

describe('the stage clears (SU-12)', () => {
    it("SU-12: lists each country's day stage, night stage and boss where it has one, by country", () => {
        expect(SU_MISSIONS.filter(m => m.section === 'Spagonia').map(m => m.title)).toEqual([
            'Rooftop Run by day',
            'Rooftop Run by night',
            "Spagonia's boss",
            'Tornado Defense, part 1',
        ]);
        expect(SU_MISSIONS.filter(m => m.section === 'Apotos').map(m => m.title)).toEqual([
            'Windmill Isle by day',
            'Windmill Isle by night',
        ]);
        expect(SU_MISSIONS.filter(m => m.section === 'Holoska').map(m => m.title)).toEqual([
            'Cool Edge by day',
            'Cool Edge by night',
            "Holoska's boss",
        ]);
        expect(new Set(SU_MISSIONS.map(m => m.section))).toEqual(
            new Set(['Apotos', 'Spagonia', 'Mazuri', 'Holoska', 'Chun-nan', 'Shamar', 'Empire City', 'Adabat', 'Eggmanland']),
        );
        expect(SU_MISSIONS).toHaveLength(8 * 2 + 6 + 1 + 3);
    });

    /* Eggmanland's Select stage list on two saves (runs sur1-lists-ne, sur1-lists-fin): its stage,
     * its boss and the second Tornado Defense, each cleared with its flag set */
    it("SU-17: lists Eggmanland's stage, boss and the second Tornado Defense, kept back until it opens", () => {
        const egg = SU_MISSIONS.filter(m => m.section === 'Eggmanland');
        expect(egg.map(m => m.title)).toEqual(['Eggmanland', "Eggmanland's boss", 'Tornado Defense, part 2']);
        for (const m of egg) {
            expect(result(m.revealWhen, []), m.id).toBe('unmet');
            expect(result(m.revealWhen, [67]), m.id).toBe('met');
        }
        expect(SU_MISSION_SECTIONS.find(s => s.section === 'Eggmanland')?.revealWhen).toEqual({ bit: { set: 'flags', index: 67, mask: 1 } });
    });

    /* the one-flag rows hold the pack's choice (both flags for the stage), not something a save
     * showed: no save holds one without the other (flags.ts) */
    it.each([
        ['clear-eggmanland-stage', [199, 200], 'met'],
        ['clear-eggmanland-stage', [199], 'unmet'],
        ['clear-eggmanland-stage', [200], 'unmet'],
        ['clear-eggmanland-boss', [201], 'met'],
        ['clear-eggmanland-boss', [199, 200, 211], 'unmet'],
        ['clear-eggmanland-tornado', [211], 'met'],
        ['clear-eggmanland-tornado', [210], 'unmet'],
    ] as const)('SU-17: %s with flags %j is %s', (id, set, expected) => {
        expect(result(mission(id).done, set)).toBe(expected);
    });

    it.each([
        ['clear-spagonia-day', SU_COUNTRY_FLAGS['EU']?.day],
        ['clear-spagonia-night', SU_COUNTRY_FLAGS['EU']?.night],
        ['clear-spagonia-boss', SU_COUNTRY_FLAGS['EU']?.boss],
        ['clear-spagonia-tornado', SU_COUNTRY_FLAGS['EU']?.tornado],
        ['clear-holoska-boss', SU_COUNTRY_FLAGS['Snow']?.boss],
        ['clear-adabat-night', SU_COUNTRY_FLAGS['Beach']?.night],
    ])('SU-12: ticks %s by its own flag alone', (id, index) => {
        if (index === undefined) throw new Error('no flag');
        expect(result(mission(id).done, [index])).toBe('met');
        expect(result(mission(id).done, [index - 1, index + 1])).toBe('unmet');
        /* no flags streamed: unknown, never "not cleared" */
        expect(result(mission(id).done, null)).toBe('unknown');
    });

    it("SU-12: keeps a country's stages and heading back until it opens on the globe", () => {
        const open = SU_COUNTRY_FLAGS['Snow']?.open ?? -1;
        expect(result(mission('clear-holoska-day').revealWhen, [])).toBe('unmet');
        expect(result(mission('clear-holoska-day').revealWhen, [open])).toBe('met');
        const section = SU_MISSION_SECTIONS.find(s => s.section === 'Holoska');
        expect(result(section?.revealWhen, [open])).toBe('met');
        expect(result(section?.revealWhen, [])).toBe('unmet');
        expect(SU_MISSION_SECTIONS).toHaveLength(9);
    });
});

describe('the countries open and towns visited (SU-13)', () => {
    it('SU-13: ticks a country by its open flag and a town by its visit flag, each named once open', () => {
        const eu = SU_COUNTRY_FLAGS['EU'];
        if (!eu) throw new Error('no EU');
        expect(result(entry('countries', 'spagonia').collectedBy, [eu.open])).toBe('met');
        expect(result(entry('countries', 'spagonia').collectedBy, [eu.visited])).toBe('unmet');
        expect(result(entry('towns', 'spagonia').collectedBy, [eu.visited])).toBe('met');
        expect(result(entry('towns', 'spagonia').collectedBy, [eu.open])).toBe('unmet');
        expect(result(entry('towns', 'spagonia').revealWhen, [eu.open])).toBe('met');
        expect(result(entry('towns', 'spagonia').revealWhen, [eu.visited])).toBe('unmet');
        expect(result(entry('countries', 'eggmanland').collectedBy, [67])).toBe('met');
        expect(result(entry('countries', 'eggmanland').revealWhen, [])).toBe('unmet');
        expect(result(entry('countries', 'eggmanland').revealWhen, [67])).toBe('met');
        expect(result(entry('towns', 'eggmanland-town').revealWhen, [245])).toBe('unmet');
        expect(result(entry('towns', 'eggmanland-town').revealWhen, [67])).toBe('met');
        expect(result(entry('countries', 'apotos').revealWhen, [SU_COUNTRY_FLAGS['Mykonos']?.visited ?? -1])).toBe('unmet');
        expect(result(entry('towns', 'eggmanland-town').collectedBy, [245])).toBe('met');
    });

    it('SU-13: each list opens from its counter and holds the nine', () => {
        expect(SU_PROGRESS_SETS.map(s => [s.id, s.counter, s.entries?.length])).toEqual([
            ['countries', 'countries-open', 9],
            ['towns', 'towns-visited', 9],
        ]);
    });

    it('SU-13: tells the AI the counts it shows', () => {
        expect(describeState({ ...state([]), counters: { 'countries-open': 7, 'towns-visited': 6 } })).toEqual([
            'At World Map',
            '7 countries open',
            '6 towns visited',
        ]);
    });
});
