import { describe, expect, it } from 'vitest';
import { SU_SAVE as V, SU_SYMBOLS as S } from './addresses.js';
import { SU_ALL_GROUPS, type SuEvidenceGroup } from './evidence.js';
import { fakeSuMemory, fakeSuRam, SAVE_DATA, type FakeSu } from './fixtures/fake-ram.js';
import { readSuRaw, suSource, suState } from './source.js';

const raw = (values: FakeSu) => {
    const read = readSuRaw(fakeSuMemory(fakeSuRam(values)));
    if (!read) throw new Error('no read');
    return read;
};
const stateOf = (values: FakeSu, tracked: ReadonlySet<SuEvidenceGroup> = SU_ALL_GROUPS) =>
    suState(raw(values), 1, tracked);

describe('readSuRaw', () => {
    it('reads the stage name and the save data through their chains', () => {
        expect(raw({ stage: 'Town_EuropeanCity_Night', lives: 5, rings: 7778 })).toEqual({
            stage: 'Town_EuropeanCity_Night',
            stageMade: true,
            save: { lives: 5, rings: 7778 },
            pastTitle: true,
        });
    });

    it('reads no stage on the title and the World Map (the name is empty)', () => {
        expect(raw({ stage: null })).toMatchObject({ stage: null, stageMade: true });
    });

    it('reads a 0 on the way to the name as not made yet', () => {
        expect(raw({ pointers: { text: 0 } })).toMatchObject({ stage: null, stageMade: false });
    });

    it.each([
        ['the application document', 'app'],
        ['its member', 'member'],
        ['the game parameter', 'parameter'],
        ['the save data', 'save'],
    ] as const)('reads no save while %s is not made yet (0)', (_, key) => {
        expect(raw({ pointers: { [key]: 0 } }).save).toBeNull();
    });

    it.each([
        ['the game document', 'doc'],
        ["the game document's member", 'docMember'],
    ] as const)('reads the stage as not made while %s is 0', (_, key) => {
        expect(raw({ pointers: { [key]: 0 } })).toMatchObject({ stage: null, stageMade: false });
    });

    it.each([
        ['the application document', 'app', 0x7f123456],
        ['the save data', 'save', 0x00001000],
        ['the game document', 'doc', 0x7fff0000],
        ['the stage name', 'text', 0x7f000000],
        ['the game document', 'doc', 0x0000fff0],
    ] as const)('says %s pointing outside the heap, rather than read through it', (name, key, value) => {
        expect(() => raw({ pointers: { [key]: value } })).toThrow(
            new RegExp(`${name} 0x${value.toString(16)} isn't a guest heap address`),
        );
    });

    it.each([
        ['text with no end in reach', new Uint8Array(48).fill(0x41)],
        ['bytes no stage name has', new TextEncoder().encode('Town Europe\0')],
    ])('says a stage name that is %s', (_, stageBytes) => {
        expect(() => raw({ stageBytes })).toThrow(/isn't a stage name/);
    });

    it("SU-08: never shows the Werehog's Strength level (0x85BC) as a Sun medal level", () => {
        const state = stateOf({ strengthLevel: 12 });
        expect(state.counters).toEqual({ lives: 6, rings: 7919 });
        expect(raw({ strengthLevel: 12 }).save).toEqual({ lives: 6, rings: 7919 });
    });

    it('SU-07: reads the lives and rings signed, as the game does', () => {
        expect(raw({ lives: 0xffffffff, rings: 0xfffffffe }).save).toEqual({ lives: -1, rings: -2 });
    });

    it('SU-08: reads the save no further than the rings', () => {
        const ram = fakeSuRam();
        const save = readSuRaw(fakeSuMemory(ram))?.save;
        /* every byte past the rings, the word 0x85BC among them */
        for (const address of [...ram.keys()])
            if (address >= SAVE_DATA + V.rings + 4 && address < SAVE_DATA + 0x10000) ram.delete(address);
        expect(ram.has(SAVE_DATA + 0x85bc)).toBe(false);
        expect(readSuRaw(fakeSuMemory(ram))?.save).toEqual(save);
    });

    it('reads a short name at the end of what is mapped', () => {
        const ram = fakeSuRam({ stage: 'Town_EuropeanCity' });
        for (let i = 32; i < 48; i++) ram.delete(0x42290000 + i);
        expect(readSuRaw(fakeSuMemory(ram))?.stage).toBe('Town_EuropeanCity');
    });

    it.each([
        ['the executable', 0x8212d22c],
        ['a physical heap', 0xa0001000],
        ['a 4 KiB heap', 0x00020000],
    ])('takes a pointer into %s (unmapped here, so no read yet)', (_, save) => {
        expect(readSuRaw(fakeSuMemory(fakeSuRam({ pointers: { save } })))).toBeNull();
    });

    it('reads the World Map flag: 0 on the title, 1 from the World Map on', () => {
        expect(raw({ worldMapFlag: 0 }).pastTitle).toBe(false);
        expect(raw({ worldMapFlag: 1 }).pastTitle).toBe(true);
    });

    it('says a World Map flag that is neither 0 nor 1, rather than read it', () => {
        expect(() => raw({ worldMapFlag: 2 })).toThrow(/the World Map flag 2 isn't 0 or 1/);
    });

    it('is null while the World Map flag can not be read', () => {
        const ram = fakeSuRam();
        ram.delete(S.worldMapFlag);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
    });

    it('is null while memory can not be read', () => {
        const ram = fakeSuRam();
        ram.delete(0x43e30000 + V.rings);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
    });
});

describe('suState', () => {
    it('SU-01: says loading while the game has made no save data yet', () => {
        expect(stateOf({ pointers: { save: 0 }, stage: null, worldMapFlag: 0 })).toMatchObject({
            phase: 'loading',
            locationId: 'title',
        });
    });

    it('SU-04: says the title, with none of the save, while no stage runs and the flag is 0', () => {
        const state = stateOf({ stage: null, worldMapFlag: 0, lives: 5, rings: 0 });
        expect(state).toMatchObject({ phase: 'menu', locationId: 'title' });
        expect(state).not.toHaveProperty('counters');
        expect(state).not.toHaveProperty('variant');
    });

    it('SU-04: says the World Map, with none of the save, while no stage runs and the flag is 1', () => {
        const state = stateOf({ stage: null, worldMapFlag: 1, lives: 6, rings: 2922 });
        expect(state).toMatchObject({ phase: 'menu', locationId: 'world-map' });
        expect(state).not.toHaveProperty('counters');
        expect(state).not.toHaveProperty('variant');
    });

    it('SU-02: names the place and form in a town, with the save', () => {
        expect(stateOf({ stage: 'Town_EuropeanCity_Night', lives: 6, rings: 7919 })).toEqual({
            phase: 'in_stage',
            provenance: { source: 'ram', asOf: 1 },
            locationId: 'spagonia',
            variant: 'night',
            position: null,
            counters: { lives: 6, rings: 7919 },
            objectives: {},
            flags: {},
        });
    });

    it('SU-03: names an action stage a run has shown, with its form, and of the save only the lives', () => {
        const state = stateOf({ stage: 'ActD_EU', lives: 5, rings: 2922 });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'rooftop-run', variant: 'day' });
        expect(state.counters).toEqual({ lives: 5 });
    });

    it('SU-03: names the night act of a stage with the Werehog', () => {
        expect(stateOf({ stage: 'ActN_EUEvil', lives: 6 })).toMatchObject({
            phase: 'in_stage',
            locationId: 'rooftop-run',
            variant: 'night',
            counters: { lives: 6 },
        });
    });

    it('SU-03: leaves the lives out of an action stage while they are not tracked', () => {
        const state = stateOf({ stage: 'ActD_EU', lives: 4 }, new Set<SuEvidenceGroup>(['form', 'rings']));
        expect(state).toMatchObject({ locationId: 'rooftop-run', variant: 'day' });
        expect(state.counters).toEqual({});
    });

    it("SU-02: shows a hacked save's lives in an action stage as the game holds them", () => {
        const state = stateOf({ stage: 'ActD_EU', lives: 100 });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'rooftop-run', variant: 'day' });
        expect(state.counters).toEqual({ lives: 100 });
    });

    it.each([
        ['an action stage', 'ActD_EU', 'rooftop-run'],
        ['a town', 'Town_EuropeanCity', 'spagonia'],
    ])('SU-04: names %s by its stage name whatever the World Map flag reads', (_, stage, place) => {
        expect(stateOf({ stage, worldMapFlag: 0 })).toMatchObject({ phase: 'in_stage', locationId: place });
    });

    it.each([
        ['another town', 'Town_Mykonos', 'apotos', 'day', { lives: 6, rings: 7919 }],
        ['another action stage', 'ActN_SubSnow_02', 'cool-edge-night-act-3', 'night', { lives: 6 }],
        ['an entrance', 'Town_NYCityETF_Night', 'empire-city-entrance', 'night', {}],
        ['a mission', 'ActD_Mission_China', 'chun-nan-mission', 'day', {}],
    ])('SU-06: names %s from the table, with what its HUD shows of the save', (_, stage, place, form, counters) => {
        expect(stateOf({ stage })).toMatchObject({ phase: 'in_stage', locationId: place, variant: form, counters });
        expect(stateOf({ stage }).counters).toEqual(counters);
    });

    it('SU-06: shows the lives in Eggmanland, with no form', () => {
        const state = stateOf({ stage: 'Act_EggmanLand' });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'eggmanland', counters: { lives: 6 } });
        expect(state.counters).toEqual({ lives: 6 });
        expect(state).not.toHaveProperty('variant');
    });

    it('SU-06: names a boss with no form and none of the save', () => {
        const state = stateOf({ stage: 'BossEggLancer' });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'boss', counters: {} });
        expect(state).not.toHaveProperty('variant');
    });

    it('reads no more of the save than the lives in an action stage', () => {
        expect(stateOf({ stage: 'ActD_EU', rings: 1_000_000 }).counters).toEqual({ lives: 6 });
    });

    it("SU-02: a stage name the pack doesn't list is elsewhere, with no form and none of the save", () => {
        const state = stateOf({ stage: 'ActD_Somewhere' });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'elsewhere' });
        expect(state).not.toHaveProperty('variant');
        expect(state).not.toHaveProperty('counters');
    });

    it('SU-01: says loading while a pointer on the way to the stage name is 0', () => {
        const state = stateOf({ pointers: { docMember: 0 } });
        expect(state).toMatchObject({ phase: 'loading', locationId: 'world-map' });
        expect(stateOf({ pointers: { docMember: 0 }, worldMapFlag: 0 })).toMatchObject({
            phase: 'loading',
            locationId: 'title',
        });
        expect(state).not.toHaveProperty('counters');
    });

    it('says a stage running with no save data, rather than call it loading', () => {
        expect(() => stateOf({ stage: 'Town_EuropeanCity', pointers: { save: 0 } })).toThrow(
            /stage Town_EuropeanCity runs with no save data/,
        );
    });

    it('SU-02: leaves out what is not tracked (unknown, not 0)', () => {
        const state = stateOf({}, new Set<SuEvidenceGroup>(['rings']));
        expect(state.counters).toEqual({ rings: 7919 });
        expect(state).not.toHaveProperty('variant');
    });

    /* a hacked save's values, past what play allows: shown as the game holds them */
    it.each([
        ['lives past 99', { lives: 100 }, { lives: 100 }],
        ['a million rings', { rings: 1_000_000 }, { rings: 1_000_000 }],
        /* #2: the game's code compares the lives and rings signed */
        ['the word 0xFFFFFFFF as the game reads it', { lives: 0xffffffff, rings: 0xffffffff }, { lives: -1, rings: -1 }],
        ['the lowest signed lives and rings', { lives: 0x80000000, rings: 0x80000000 }, { lives: -2_147_483_648, rings: -2_147_483_648 }],
        ['the highest signed lives and rings', { lives: 0x7fffffff, rings: 0x7fffffff }, { lives: 2_147_483_647, rings: 2_147_483_647 }],
    ])('SU-02: shows %s in a town as the game holds it, with the rest of the state', (_, values, expected) => {
        const state = stateOf(values);
        expect(state).not.toBeNull();
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'spagonia', variant: 'night' });
        expect(state.counters).toMatchObject(expected);
    });

    it('takes the values the runs showed', () => {
        expect(stateOf({ lives: 99, rings: 999_999 }).counters).toEqual({ lives: 99, rings: 999_999 });
        expect(stateOf({ lives: 0, rings: 0 }).counters).toEqual({ lives: 0, rings: 0 });
    });
});

describe('suSource', () => {
    it('supports the disc build only', () => {
        expect([...suSource.supportedBuildIds.keys()]).toEqual(['53450812.77A0CF1B']);
    });

    it('polls a state, or null while memory can not be read', () => {
        const session = suSource.createSession(fakeSuMemory(fakeSuRam()));
        expect(session?.poll()).toMatchObject({ locationId: 'spagonia' });
        const empty = suSource.createSession(fakeSuMemory(new Map()));
        expect(empty?.poll()).toBeNull();
    });
});
