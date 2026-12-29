import { describe, expect, it } from 'vitest';
import {
    SU_ACT as A,
    SU_CHAIN as C,
    SU_FLAGS as F,
    SU_GAME_DOCUMENT as G,
    SU_PLAYER as P,
    SU_SAVE as V,
    SU_STAGE_RECORDS as R,
    SU_SYMBOLS as S,
    STAGE_NAME_CHUNK_BYTES,
} from './addresses.js';
import { SU_ALL_GROUPS, SU_TRACKED, type SuEvidenceGroup } from './evidence.js';
import { SU_BOOL_FLAG_COUNT } from './flags.js';
import {
    DEFAULT_LEVELS,
    FLAG_OBJECT_AT,
    FLAG_RECORDS_FAR,
    flagEntryAt,
    flagRecordAt,
    fakeSuMemory,
    fakeSuRam,
    POINTED_AT,
    SAVE_DATA,
    yawQuaternion,
    type FakeSu,
} from './fixtures/fake-ram.js';
import { headingOf, readSuRaw, suSource, suState } from './source.js';

const raw = (values: FakeSu) => {
    const read = readSuRaw(fakeSuMemory(fakeSuRam(values)));
    if (!read) throw new Error('no read');
    return read;
};
const stateOf = (values: FakeSu, tracked: ReadonlySet<SuEvidenceGroup> = SU_ALL_GROUPS) =>
    suState(raw(values), 1, tracked);

/* what an act's HUD counts for itself (SU-29), at the hand-made memory's 0 */
const NIGHT_ACT_AT_0 = { 'act-rings': 0, 'act-score': 0 };
const DAY_ACT_AT_0 = { ...NIGHT_ACT_AT_0, 'act-time': 0 };

describe('readSuRaw', () => {
    it('reads the stage name and the save data through their chains', () => {
        const { flags, medals, ...read } = raw({ stage: 'Town_EuropeanCity_Night', lives: 5, rings: 7778, rotation: [0.125, 0.5, -0.25, 0.75], position: [12, 0.25, -40] });
        expect(flags).toHaveLength(547);
        expect(medals).toEqual({ sun: 0, moon: 0, countries: Array.from({ length: 6 }, () => ({ sun: 0, moon: 0 })) });
        expect(read).toEqual({
            stage: 'Town_EuropeanCity_Night',
            stageMade: true,
            save: { lives: 5, rings: 7778, levels: DEFAULT_LEVELS },
            pastTitle: true,
            player: { rotation: [0.125, 0.5, -0.25, 0.75], position: [12, 0.25, -40] },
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
        const counters = stateOf({ levels: { strength: 12 }, flags: SAVE_FLAGS }).counters;
        expect(counters).toMatchObject({ 'level-strength': 12, 'sun-level': 1 });
    });

    it('SU-07: reads the lives and rings signed, as the game does', () => {
        expect(raw({ lives: 0xffffffff, rings: 0xfffffffe }).save).toMatchObject({ lives: -1, rings: -2 });
    });

    it('reads the save no further than its levels', () => {
        const ram = fakeSuRam();
        const save = readSuRaw(fakeSuMemory(ram))?.save;
        for (const address of [...ram.keys()])
            if (address >= SAVE_DATA + 0x85fc && address < SAVE_DATA + 0x10000) ram.delete(address);
        expect(readSuRaw(fakeSuMemory(ram))?.save).toEqual(save);
        ram.delete(SAVE_DATA + 0x85fb);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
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
            position: { x: 10, y: 2.5, z: -30, headingDeg: expect.closeTo(120, 4), roomId: 1 },
            counters: { lives: 6, rings: 7919 },
            objectives: {},
            flags: {},
        });
    });

    it('SU-03: names an action stage a run has shown, with its form, and of the save only the lives', () => {
        const state = stateOf({ stage: 'ActD_EU', lives: 5, rings: 2922 });
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'rooftop-run', variant: 'day' });
        expect(state.counters).toEqual({ lives: 5, ...DAY_ACT_AT_0 });
    });

    it('SU-03: names the night act of a stage with the Werehog', () => {
        expect(stateOf({ stage: 'ActN_EUEvil', lives: 6 })).toMatchObject({
            phase: 'in_stage',
            locationId: 'rooftop-run-night',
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
        expect(state.counters).toEqual({ lives: 100, ...DAY_ACT_AT_0 });
    });

    it.each([
        ['an action stage', 'ActD_EU', 'rooftop-run'],
        ['a town', 'Town_EuropeanCity', 'spagonia'],
    ])('SU-04: names %s by its stage name whatever the World Map flag reads', (_, stage, place) => {
        expect(stateOf({ stage, worldMapFlag: 0 })).toMatchObject({ phase: 'in_stage', locationId: place });
    });

    it.each([
        ['another town', 'Town_Mykonos', 'apotos', 'day', { lives: 6, rings: 7919 }],
        ['another action stage', 'ActN_SubSnow_02', 'cool-edge-night-act-3', 'night', { lives: 6, ...NIGHT_ACT_AT_0 }],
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
        expect(stateOf({ stage: 'ActD_EU', rings: 1_000_000 }).counters).toEqual({ lives: 6, ...DAY_ACT_AT_0 });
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

describe('the player in a town or an act (SU-09, SU-28)', () => {
    it('SU-09: places the player and their heading in a town, on the layer of the form', () => {
        expect(stateOf({ stage: 'Town_EuropeanCity', rotation: yawQuaternion(-35.5), position: [-40.25, 1.5, 60.75] }).position).toEqual({
            x: -40.25,
            y: 1.5,
            z: 60.75,
            headingDeg: expect.closeTo(324.5, 3),
            roomId: 0,
        });
        expect(stateOf({ stage: 'Town_EuropeanCity_Night' }).position?.roomId).toBe(1);
    });

    it('SU-28: places the player and their heading in a day act, on its "By day" layer, and in a night act, on its "By night" layer', () => {
        expect(stateOf({ stage: 'ActD_EU', rotation: yawQuaternion(71.5), position: [-312.5, 40.25, 88.75] }).position).toEqual({
            x: -312.5,
            y: 40.25,
            z: 88.75,
            headingDeg: expect.closeTo(71.5, 3),
            roomId: 0,
        });
        expect(stateOf({ stage: 'ActN_EUEvil', rotation: yawQuaternion(-12), position: [7.5, -3.25, 19.5] }).position).toEqual({
            x: 7.5,
            y: -3.25,
            z: 19.5,
            headingDeg: expect.closeTo(348, 3),
            roomId: 1,
        });
        /* a later act of another country reads the same chain */
        expect(stateOf({ stage: 'ActN_SubChina_01', position: [55, 1, -6] }).position).toMatchObject({ x: 55, y: 1, z: -6, roomId: 1 });
    });

    it('SU-28: reads no player where no map draws one: Eggmanland, an entrance, a lab, a mission, a boss, Tornado Defense, an unnamed stage, the World Map', () => {
        for (const stage of ['Act_EggmanLand', 'Town_EuropeanCityETF', 'Town_EULabo_Night', 'ActD_Mission_EU', 'BossEggLancer', 'ExStageTails1', 'ActD_Somewhere', null]) {
            const read = raw({ stage });
            expect(read, String(stage)).not.toHaveProperty('player');
            expect(suState(read, 1, SU_ALL_GROUPS).position, String(stage)).toBeNull();
        }
        /* nor needs it: the chain unreadable there costs nothing */
        const ram = fakeSuRam({ stage: 'ExStageTails1' });
        for (let i = 0; i < 4; i++) ram.delete(P.static + i);
        expect(readSuRaw(fakeSuMemory(ram))).not.toBeNull();
    });

    it("SU-28: places no one while a night act loads (a word of the chain 0xFFFFFFFF), and says so; the place and lives stay", () => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage: 'ActN_EUEvil', lives: 4, pointers: { playerSecond: 0xffffffff } }), logged));
        if (!read) throw new Error('no read');
        expect(read.player).toBeNull();
        expect(logged.filter(line => line.startsWith('sonic-unleashed: no position: '))).toEqual([
            "sonic-unleashed: no position: the player chain's second object 0xffffffff's fields run past the guest's memory",
        ]);
        expect(suState(read, 1, SU_ALL_GROUPS)).toMatchObject({
            phase: 'in_stage',
            locationId: 'rooftop-run-night',
            variant: 'night',
            position: null,
            counters: { lives: 4 },
        });
    });

    it('SU-28: draws no arrow while an act is loading (its name not made yet) or on the World Map', () => {
        const loading = raw({ stage: 'ActD_EU', pointers: { docMember: 0 } });
        expect(suState(loading, 1, SU_ALL_GROUPS)).toMatchObject({ phase: 'loading', position: null });
        const menu = raw({ stage: null });
        expect(suState(menu, 1, SU_ALL_GROUPS)).toMatchObject({ phase: 'menu', locationId: 'world-map', position: null });
    });

    it('SU-09: leaves the position out while it is not tracked', () => {
        const state = stateOf({}, new Set<SuEvidenceGroup>(['lives', 'rings', 'form']));
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'spagonia' });
        expect(state.position).toBeNull();
    });

    it.each(
        (
            [
                ['Town_EuropeanCity', 'spagonia'],
                ['ActD_EU', 'rooftop-run'],
                ['ActN_EUEvil', 'rooftop-run-night'],
            ] as const
        ).flatMap(([stage, place]) =>
            (
                [
                    ["the chain's first object", 'player'],
                    ["the chain's second object", 'playerSecond'],
                    ["the player's node", 'node'],
                ] as const
            ).map(([name, key]) => [stage, name, key, place] as const),
        ),
    )('places no one in %s while %s is not made yet (0) (SU-28: an act loading)', (stage, _, key, place) => {
        expect(raw({ stage }).player).not.toBeNull();
        const read = raw({ stage, pointers: { [key]: 0 } });
        expect(read.player).toBeNull();
        expect(suState(read, 1, SU_ALL_GROUPS)).toMatchObject({ phase: 'in_stage', locationId: place, position: null });
    });

    it("SU-28: reads a node whose last field is the guest's last byte, and refuses one a byte higher", () => {
        const top = 0x1_0000_0000 - (P.transform + P.transformBytes);
        const nodeAt = (at: number) => {
            const ram = fakeSuRam({ stage: 'ActD_EU', position: [21.5, -4, 63.25], pointers: { node: at } });
            for (let i = 0; i < P.transform + P.transformBytes; i++) {
                const byte = ram.get(0x42528580 + i);
                if (byte !== undefined && at + i < 0x1_0000_0000) ram.set(at + i, byte);
            }
            const logged: string[] = [];
            return { read: readSuRaw(fakeSuMemory(ram, logged)), logged };
        };
        expect(nodeAt(top).read?.player?.position).toEqual([21.5, -4, 63.25]);
        const over = nodeAt(top + 1);
        expect(over.read?.player).toBeNull();
        expect(over.logged.filter(l => l.includes('no position'))[0]).toMatch(/fields run past the guest's memory/);
    });

    it.each([
        ['a node that is no matrix node', { nodeVtable: 0x82000000 }, /isn't a matrix node \(0x82000000\)/],
        ['a pointer off the heap', { pointers: { node: 0x7f800000 } }, /the player's node 0x7f800000 isn't a guest heap address/],
        ["the chain's first object off the heap", { pointers: { player: 0x1000 } }, /first object 0x1000 isn't a guest heap address/],
        ["the chain's first object so high its field is past 4 GiB", { pointers: { player: 0xfffffff8 } }, /first object 0xfffffff8's fields run past the guest's memory/],
        ['a node so high its transform is past 4 GiB', { pointers: { node: 0xffffffe0 } }, /the player's node 0xffffffe0's fields run past the guest's memory/],
        ['a position that is no number', { position: [Number.NaN, 0, 0] }, /holds a value that is no number/],
        ['a rotation that is no number', { rotation: [0, Number.POSITIVE_INFINITY, 0, 1] }, /holds a value that is no number/],
    ] as const)('says %s, and loses only the position: the place and counters stay', (_, values, problem) => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage: 'Town_EuropeanCity_Night', ...values }), logged));
        if (!read) throw new Error('no read');
        expect(read.player).toBeNull();
        const said = logged.filter(line => !line.includes('no progress shown'));
        expect(said).toHaveLength(1);
        expect(said[0]).toMatch(/^sonic-unleashed: no position: /);
        expect(said[0]).toMatch(problem);
        const state = suState(read, 1, SU_ALL_GROUPS);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'spagonia', position: null, variant: 'night' });
        expect(state.counters).toEqual({ lives: 6, rings: 7919 });
    });

    it('does not read the chain while the position is not tracked', () => {
        const ram = fakeSuRam({ nodeVtable: 0x82000000 });
        for (let i = 0; i < 4; i++) ram.delete(P.static + i);
        const read = readSuRaw(fakeSuMemory(ram), new Set<SuEvidenceGroup>(['lives', 'rings', 'form']));
        expect(read).not.toBeNull();
        expect(read).not.toHaveProperty('player');
    });

    it.each(['Town_EuropeanCity', 'ActD_EU', 'ActN_EUEvil'])('is null in %s while any word of the chain or the node can not be read (SU-28)', stage => {
        const words = [P.static, 0x40080000 + P.steps[0], 0x42300000 + P.steps[1], 0x42528580, 0x42528580 + P.transform + 0x18];
        expect(readSuRaw(fakeSuMemory(fakeSuRam({ stage })))?.player).not.toBeNull();
        for (const at of words) {
            const ram = fakeSuRam({ stage });
            ram.delete(at);
            expect(readSuRaw(fakeSuMemory(ram)), `0x${at.toString(16)}`).toBeNull();
        }
    });

    it.each([
        ['facing +z', 0, 0],
        ['facing +x', 90, 90],
        ['facing -z', 180, 180],
        ['facing -x', -90, 270],
        ['between +z and +x', 120, 120],
    ])('turns the rotation into a heading: %s', (_, yaw, heading) => {
        expect(headingOf(yawQuaternion(yaw))).toBeCloseTo(heading, 4);
    });

    it('takes the heading from the forward direction when the node also tilts', () => {
        /* 30 degrees about y, then a tilt about x: forward still heads 30 on the ground (a yaw
         * off the axes, so the x*z term counts) */
        const tilt = [Math.sin(0.1), 0, 0, Math.cos(0.1)] as const;
        const yaw = yawQuaternion(30);
        const [ax, ay, az, aw] = yaw;
        const [bx, by, bz, bw] = tilt;
        const q = [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz] as const;
        expect(headingOf(q)).toBeCloseTo(30, 4);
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

/* positions in the bool flags (flags.ts): the World Map visited, Apotos and Spagonia open,
 * Spagonia visited, Spagonia's day stage cleared, Eggmanland open, and one near the end */
const SAVE_FLAGS = { 0: 1, 61: 1, 63: 1, 241: 1, 163: 1, 67: 1, 546: 1 };

describe('the flags (SU-12, SU-13)', () => {
    it('SU-12: reads every bool flag by its position, through its record', () => {
        const flags = raw({ flags: SAVE_FLAGS }).flags;
        expect(flags).toHaveLength(547);
        expect(flags?.flatMap((v, i) => (v === 1 ? [i] : []))).toEqual([0, 61, 63, 67, 163, 241, 546]);
    });

    it('SU-12, SU-13: streams them as a flag set and counts the countries open and towns visited, on the World Map', () => {
        const state = stateOf({ stage: null, flags: SAVE_FLAGS });
        expect(state).toMatchObject({ phase: 'menu', locationId: 'world-map' });
        expect(state.flagSets?.['flags']?.[163]).toBe(1);
        expect(state.flagSets?.['flags']?.[164]).toBe(0);
        expect(state.counters).toEqual({ 'countries-open': 3, 'towns-visited': 1, 'sun-medals': 0, 'moon-medals': 0, 'sun-level': 1, 'moon-level': 1, ...NO_COUNTRY_MEDALS, ...LEVELS_SHOWN });
    });

    it('SU-12: adds them to what a town shows of the save', () => {
        const state = stateOf({ stage: 'Town_EuropeanCity', flags: SAVE_FLAGS, lives: 5, rings: 10 });
        expect(state.counters).toEqual({ lives: 5, rings: 10, 'countries-open': 3, 'towns-visited': 1, 'sun-medals': 0, 'moon-medals': 0, 'sun-level': 1, 'moon-level': 1, ...NO_COUNTRY_MEDALS, ...LEVELS_SHOWN });
        expect(state.flagSets?.['flags']).toHaveLength(547);
    });

    it("SU-12: streams them in a stage the pack doesn't name too", () => {
        const state = stateOf({ stage: 'ActD_Somewhere', flags: SAVE_FLAGS });
        expect(state).toMatchObject({ locationId: 'elsewhere', counters: { 'countries-open': 3, 'towns-visited': 1 } });
        expect(state.flagSets?.['flags']).toHaveLength(547);
    });

    it('SU-12: shows none while the save has not been to the World Map (a blank save: unknown, not nothing cleared)', () => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage: null, flags: { ...SAVE_FLAGS, 0: 0 } }), logged));
        if (!read) throw new Error('no read');
        expect(read.flags).toHaveLength(547);
        expect(logged).toEqual(['sonic-unleashed: no progress shown: the save has not been to the World Map']);
        const state = suState(read, 1, SU_ALL_GROUPS);
        expect(state).toMatchObject({ phase: 'menu', locationId: 'world-map' });
        expect(state).not.toHaveProperty('flagSets');
        expect(state).not.toHaveProperty('counters');
    });

    it.each([
        ['on the title', { stage: null, worldMapFlag: 0 }],
        ['while the save data is not made', { stage: null, pointers: { save: 0 } }],
        ['while the stage name is not made', { pointers: { docMember: 0 } }],
    ] as const)('SU-12: reads none %s, nor needs to', (_, values) => {
        const ram = fakeSuRam({ ...values, flags: SAVE_FLAGS });
        for (let i = 0; i < 4; i++) ram.delete(F.static + i);
        const read = readSuRaw(fakeSuMemory(ram));
        expect(read).not.toBeNull();
        expect(read).not.toHaveProperty('flags');
        expect(suState(read ?? raw({}), 1, SU_ALL_GROUPS)).not.toHaveProperty('flagSets');
    });

    it('SU-12: reads none while the progress is not tracked, and shows none', () => {
        const ram = fakeSuRam({ flags: SAVE_FLAGS });
        for (let i = 0; i < 4; i++) ram.delete(F.static + i);
        const tracked = new Set<SuEvidenceGroup>(['lives', 'rings', 'form', 'position']);
        const read = readSuRaw(fakeSuMemory(ram), tracked);
        expect(read).not.toHaveProperty('flags');
        expect(suState(raw({ flags: SAVE_FLAGS }), 1, tracked)).not.toHaveProperty('flagSets');
        expect(suState(raw({ flags: SAVE_FLAGS }), 1, tracked).counters).toEqual({ lives: 6, rings: 7919 });
    });

    it.each([
        ['a flag object off the heap', { pointers: { flags: 0x7f800000 } }, /the flag object 0x7f800000 isn't a guest heap address/],
        ['no flag object (0)', { pointers: { flags: 0 } }, /the flag object 0x0 isn't a guest heap address/],
        ['no vector (0)', { pointers: { flagBegin: 0 } }, /the bool flags at 0x0 to .* aren't the disc's 547/],
        ['a vector off the heap', { pointers: { flagBegin: 0x1000 } }, /the bool flags at 0x1000 to .* aren't the disc's 547/],
        ['a vector of another length', { flagCount: 546 }, /the bool flags at 0x4220a5e0 to 0x4220b6f0 aren't the disc's 547/],
        ['a record off the heap', { flagRecords: { 300: 0x7f900000 } }, /flag 300's record 0x7f900000 isn't a guest heap address/],
        ['a value that is no bool', { flags: { ...SAVE_FLAGS, 200: 2 } }, /flag 200 holds 2, not 0 or 1/],
        ['a record in the first stretch that can not be read', { unmapped: [flagRecordAt(0) + 4] }, /the flag records at 0x[0-9a-f]+ \(\d+ bytes\) can't be read/],
        ['a record in the far stretch that can not be read', { unmapped: [flagRecordAt(546) + 4] }, /the flag records at 0x[0-9a-f]+ \(\d+ bytes\) can't be read/],
    ] as const)('SU-12: says %s, and loses only the flags: the place and counters stay', (_, values, problem) => {
        const logged: string[] = [];
        const { unmapped = [], ...rest } = values as FakeSu & { unmapped?: number[] };
        const ram = fakeSuRam({ flags: SAVE_FLAGS, ...rest });
        for (const at of unmapped) ram.delete(at);
        const read = readSuRaw(fakeSuMemory(ram, logged));
        if (!read) throw new Error('no read');
        expect(read.flags).toBeNull();
        expect(logged).toHaveLength(1);
        expect(logged[0]).toMatch(/^sonic-unleashed: no flags: /);
        expect(logged[0]).toMatch(problem);
        const state = suState(read, 1, SU_ALL_GROUPS);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'spagonia', variant: 'night' });
        expect(state.counters).toEqual({ lives: 6, rings: 7919 });
        expect(state).not.toHaveProperty('flagSets');
    });

    it.each([
        ['the flag object', F.static],
        ["the vector's end", FLAG_OBJECT_AT + F.boolEnd],
        ["a flag's entry in the vector", flagEntryAt(546) + 3],
    ])('SU-12: is null while %s can not be read', (_, at) => {
        const ram = fakeSuRam({ flags: SAVE_FLAGS });
        ram.delete(at);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
    });

    it('SU-12: reads the records a few at a time, never the memory between two stretches', () => {
        const ram = fakeSuRam({ flags: SAVE_FLAGS });
        const memory = fakeSuMemory(ram);
        const reads: (readonly [number, number])[] = [];
        const read = memory.read.bind(memory);
        memory.read = (address, length) => {
            reads.push([Number(address), length]);
            return read(address, length);
        };
        expect(readSuRaw(memory)?.flags).toHaveLength(547);
        /* the static, the vector's ends, the vector, then the records' values in spans */
        expect(reads.length).toBeLessThan(40);
        const nearEnd = flagRecordAt(0) + 8;
        expect(reads.filter(([at, length]) => at < FLAG_RECORDS_FAR && at + length > nearEnd)).toEqual([]);
    });

    /* the flags' records where a save could have them: each flag's own address, in no order */
    const PRIME = 389;
    const shuffled = (i: number) => (i * PRIME) % SU_BOOL_FLAG_COUNT;
    const LAYOUTS: Array<[string, (i: number) => number]> = [
        ['16 bytes apart', i => 0x40500000 + i * 0x10],
        ['112 bytes apart', i => 0x40500000 + i * 0x70],
        ['in no order', i => 0x40500000 + shuffled(i) * 0x40],
        ['at the widest gap one read spans', i => 0x40500000 + i * 0x201],
        ['too far apart to share a read', i => 0x40500000 + i * 0x400],
        ['in clumps', i => 0x40500000 + (i % 7) * 0x10000 + i * 0x30],
        ['some shared', i => 0x40500000 + (i >> 1) * 0x40],
    ];
    /* odd bytes everywhere between the flags', so taking the wrong one shows */
    const laidOut = (recordAt: (i: number) => number, valueOf: (i: number) => number) => {
        const at = Array.from({ length: SU_BOOL_FLAG_COUNT }, (_, i) => recordAt(i));
        const ram = fakeSuRam({ flags: SAVE_FLAGS, flagRecords: Object.fromEntries(at.entries()) });
        for (let a = Math.min(...at) - 0x10; a < Math.max(...at) + 0x10; a++) ram.set(a, 0xa5);
        at.forEach((a, i) => ram.set(a + F.valueOffset, valueOf(i)));
        return { ram, at };
    };
    const someSet = (i: number) => (i === 0 || i % 3 === 0 || i % 11 === 0 ? 1 : 0);

    it.each(LAYOUTS)('SU-45: gives each flag the byte its own record holds, records %s', (_, recordAt) => {
        const { ram, at } = laidOut(recordAt, someSet);
        const flags = readSuRaw(fakeSuMemory(ram))?.flags;
        expect(flags).toEqual(at.map(a => ram.get(a + F.valueOffset)));
        expect(new Set(flags)).toEqual(new Set([0, 1]));
    });

    it.each([
        ["a flag's own byte", 4],
        ['a byte between two flags', 0x20],
    ])('SU-45: loses the flags, and says so, while %s can not be read', (_, past) => {
        const { ram, at } = laidOut(i => 0x40500000 + i * 0x40, someSet);
        ram.delete((at[300] ?? 0) + past);
        const logged: string[] = [];
        expect(readSuRaw(fakeSuMemory(ram, logged))?.flags).toBeNull();
        expect(logged).toEqual([expect.stringMatching(/^sonic-unleashed: no flags: the flag records at 0x[0-9a-f]+ \(\d+ bytes\) can't be read$/)]);
    });

    it('SU-45: a read that comes back short is refused, never read as flags', () => {
        const { ram, at } = laidOut(i => 0x40500000 + i * 0x40, someSet);
        const memory = fakeSuMemory(ram);
        const read = memory.read.bind(memory);
        memory.read = (address, length) => {
            const bytes = read(address, length);
            return Number(address) === (at[0] ?? 0) + F.valueOffset ? (bytes?.subarray(0, length - 1) ?? null) : bytes;
        };
        expect(() => readSuRaw(memory)).toThrow(RangeError);
    });

    /* counted, not timed: in the core's sandbox each byte taken out of a read costs, and the reads
     * hold some sixty bytes for every flag */
    it('SU-45: takes one byte a flag out of what it reads, not every byte', () => {
        const { ram, at } = laidOut(i => 0x40500000 + i * 0x40, someSet);
        const memory = fakeSuMemory(ram);
        const read = memory.read.bind(memory);
        const [first, last] = [at[0] ?? 0, at[at.length - 1] ?? 0];
        let [held, taken] = [0, 0];
        memory.read = (address, length) => {
            const bytes = read(address, length);
            if (!bytes || Number(address) < first || Number(address) > last + F.valueOffset) return bytes;
            held += length;
            /* every way to its content is counted */
            return new Proxy(bytes, {
                get: (target, name) => {
                    const own: unknown = Reflect.get(target, name, target);
                    if (name === 'length') return own;
                    taken += name === 'readUInt8' ? 1 : length;
                    return typeof own === 'function' ? (...args: unknown[]): unknown => Reflect.apply(own, target, args) : own;
                },
            });
        };
        expect(readSuRaw(memory)?.flags).toEqual(at.map((_, i) => someSet(i)));
        expect(held).toBeGreaterThan(SU_BOOL_FLAG_COUNT * 60);
        expect(taken).toBe(SU_BOOL_FLAG_COUNT);
    });
});

/* records in the order a save makes them, as the runs' saves hold them: Spagonia's day town
 * (three of its Moon Medals: bits 0, 1, 3), an action stage with both kinds, Spagonia's night
 * town (Sun Medal bits 0 and 2), and Holoska's night town written past the first slots */
const SPAGONIA_DAY = 50010;
const SPAGONIA_NIGHT = 51010;
const HOLOSKA_NIGHT = 91010;
/* the hand-made save's levels, as shown (SU-31), then every checked country's counters at 0 (SU-16) */
const LEVELS_SHOWN = {
    'level-combat': 11,
    'level-strength': 7,
    'level-life': 5,
    'level-unleash': 4,
    'level-shield': 2,
    'level-speed': 9,
    'level-ring-energy': 6,
    experience: 24,
};
const NO_COUNTRY_MEDALS = { 'sun-medals-mazuri': 0, 'moon-medals-mazuri': 0, 'sun-medals-shamar': 0, 'moon-medals-shamar': 0, 'sun-medals-apotos': 0, 'moon-medals-apotos': 0, 'sun-medals-spagonia': 0, 'moon-medals-spagonia': 0, 'sun-medals-chun-nan': 0, 'moon-medals-chun-nan': 0, 'sun-medals-holoska': 0, 'moon-medals-holoska': 0 };
const RECORDS = [
    [60010, 0b1, 0],
    [SPAGONIA_DAY, 0b1011, 0],
    [60040, 0b1110110, 0b111],
    [SPAGONIA_NIGHT, 0, 0b101],
    [HOLOSKA_NIGHT, 0, 0b10],
] as const;
describe('the medals (SU-14, SU-15)', () => {
    /* what the pins tick from: the record the game says it writes to */
    const hereIn = (values: FakeSu) => raw({ flags: SAVE_FLAGS, stageRecords: RECORDS, ...values }).medals?.here;

    it("SU-14: takes a town's Moon Medals from its day record and its Sun Medals from its night one, whichever it runs", () => {
        for (const [stage, recordId] of [['Town_EuropeanCity', SPAGONIA_DAY], ['Town_EuropeanCity_Night', SPAGONIA_NIGHT]] as const)
            expect(hereIn({ stage, recordId }), stage).toEqual({ moon: 0b1011, sun: 0b101 });
        /* the other word of each record wide, so a read of it shows */
        const stageRecords = [[SPAGONIA_DAY, 0b10, 0xffff0000], [SPAGONIA_NIGHT, 0x1ff, 0b1]] as const;
        expect(hereIn({ recordId: SPAGONIA_NIGHT, stageRecords })).toEqual({ moon: 0b10, sun: 0b1 });
    });

    it("SU-23, SU-27: takes an act's medals of both kinds from its one record", () => {
        const stageRecords = [...RECORDS, [50040, 0b1011001, 0b11], [51040, 0b101, 0b10111]] as const;
        expect(hereIn({ stage: 'ActD_EU', recordId: 50040, stageRecords })).toEqual({ moon: 0b1011001, sun: 0b11 });
        expect(hereIn({ stage: 'ActN_EUEvil', recordId: 51040, stageRecords })).toEqual({ moon: 0b101, sun: 0b10111 });
    });

    it('SU-14, SU-23: shows none collected where the save has no record yet', () => {
        expect(hereIn({ stage: 'ActD_EU', recordId: 50040 })).toEqual({ sun: 0, moon: 0 });
        expect(hereIn({ stage: 'Town_PetraCapital', recordId: 80010 })).toEqual({ sun: 0, moon: 0 });
    });

    it("SU-14: reads the record's id where the game keeps it, and streams its medals as the set the pins read", () => {
        const ram = fakeSuRam({ stage: 'ActD_EU', flags: SAVE_FLAGS, stageRecords: [[50040, 0b1011001, 0b11]] });
        /* CGameParameter's stage parameter, and the id in it, written out */
        const word = (address: number, value: number) => [24, 16, 8, 0].forEach((shift, i) => ram.set(address + i, (value >>> shift) & 0xff));
        word(0x42250000 + 0x98, 0x43f00000);
        word(0x43f00000 + 0x18, 50040);
        expect(suSource.createSession(fakeSuMemory(ram))?.poll()?.flagSets?.['medals']).toEqual([0b11, 0, 0, 0, 0b1011001, 0, 0, 0]);
    });

    it.each([
        ['while the stage loads (no id yet)', { stage: 'ActD_EU' }],
        ["while the game hasn't made the stage parameter", { stage: 'ActD_EU', recordId: 50040, pointers: { stageParameter: 0 } }],
        ['on the World Map', { stage: null, recordId: 50040 }],
        ['in a boss stage', { stage: 'BossPetra', recordId: 50040 }],
    ])('SU-14: knows none %s, and still counts them all', (_, values) => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ flags: SAVE_FLAGS, stageRecords: RECORDS, ...values }), logged));
        if (!read) throw new Error('no read');
        expect(read.medals).toMatchObject({ sun: 6, moon: 9 });
        expect(read.medals).not.toHaveProperty('here');
        expect(suState(read, 1, SU_ALL_GROUPS).flagSets).not.toHaveProperty('medals');
        expect(logged).toEqual([]);
    });

    it.each([
        ["an act's record in a town", { recordId: 50040 }, /the stage record 50040 isn't a town's/],
        ["a town's record in an act", { stage: 'ActD_EU', recordId: SPAGONIA_DAY }, /the stage record 50010 is a town's, in an act/],
        ['a stage parameter off the heap', { pointers: { stageParameter: 0x1000 } }, /the stage parameter 0x1000 isn't a guest heap address/],
    ])('SU-14: says %s, and loses only the ticks', (_, values, problem) => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ flags: SAVE_FLAGS, stageRecords: RECORDS, ...values }), logged));
        expect(read?.medals).toMatchObject({ sun: 6, moon: 9 });
        expect(read?.medals).not.toHaveProperty('here');
        expect(logged).toHaveLength(1);
        expect(logged[0]).toMatch(/^sonic-unleashed: no medals ticked: /);
        expect(logged[0]).toMatch(problem);
    });

    it.each([
        ['its pointer', 0x42250000 + 0x98],
        ['the id', 0x43e20000 + 0x18],
    ])('SU-14: is null while the stage parameter can not be read (%s)', (_, address) => {
        const ram = fakeSuRam({ stage: 'ActD_EU', recordId: 50040, flags: SAVE_FLAGS });
        ram.delete(address);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
    });

    it('SU-15: counts every Sun Medal and Moon Medal the records hold, the stages too, on the World Map and in a town', () => {
        const expected = { 'sun-medals': 3 + 2 + 1, 'moon-medals': 1 + 3 + 5 };
        expect(stateOf({ stage: null, flags: SAVE_FLAGS, stageRecords: RECORDS }).counters).toMatchObject(expected);
        expect(stateOf({ stage: 'Town_EuropeanCity', flags: SAVE_FLAGS, stageRecords: RECORDS }).counters).toMatchObject(expected);
    });

    it('SU-14: finds records anywhere in the 512, the last slot too', () => {
        const medals = raw({ stage: 'Town_Snow_Night', recordId: HOLOSKA_NIGHT, flags: SAVE_FLAGS, stageRecords: [[60040, 0b11, 0b1, 300], [HOLOSKA_NIGHT, 0, 0b110, 511]] }).medals;
        expect(medals).toEqual({ here: { sun: 0b110, moon: 0 }, sun: 3, moon: 2, countries: expect.any(Array) });
    });

    /* SU-16: each country's records summed by the number in their ids, as the globe panel counts
     * them (README, Verification); made-up records, a town's and a stage's for each country, so a
     * sum that took one id only would fail */
    it.each([
        { place: 'spagonia', records: [[50010, 0b1111, 0], [50040, 0b11110, 0b11], [51010, 0, 0b11], [50080, 0b11, 0b11]], sun: 6, moon: 10 },
        { place: 'apotos', records: [[60010, 0b1, 0], [60040, 0b111111, 0b111], [61010, 0, 0b1], [61040, 0b111111, 0x1fff]], sun: 17, moon: 13 },
        { place: 'holoska', records: [[90040, 0b11111, 0b11], [91040, 0b111111, 0x3ff], [91010, 0, 0b1]], sun: 13, moon: 11 },
        { place: 'mazuri', records: [[10010, 0b11, 0], [10040, 0b1110111, 0b111], [11010, 0, 0b11], [11040, 0b11, 0b11111]], sun: 10, moon: 10 },
        { place: 'shamar', records: [[80010, 0b1111, 0], [81010, 0, 0b1111], [80070, 0b10, 0b1]], sun: 5, moon: 5 },
        { place: 'chun-nan', records: [[30010, 0b1, 0], [31040, 0b1111, 0xff], [31080, 0b11, 0b111]], sun: 11, moon: 7 },
    ] as const)('SU-16: counts $place\'s medals from every record of its number', ({ place, records, sun, moon }) => {
        /* another country's records beside, so a sum over every record fails */
        const counters = stateOf({ stage: null, flags: SAVE_FLAGS, stageRecords: [...records, [20040, 0xff, 0xff], [70010, 0b111, 0]] }).counters;
        expect(counters?.[`sun-medals-${place}`]).toBe(sun);
        expect(counters?.[`moon-medals-${place}`]).toBe(moon);
    });

    it("SU-16: keeps no count for a country no run tied to its number", () => {
        const counters = stateOf({ stage: null, flags: SAVE_FLAGS, stageRecords: [[20040, 0xff, 0xff], [70010, 0b111, 0]] }).counters ?? {};
        expect(Object.keys(counters).filter(k => /^(sun|moon)-medals-/.test(k)).sort()).toEqual(Object.keys(NO_COUNTRY_MEDALS).sort());
        expect(counters).toMatchObject(NO_COUNTRY_MEDALS);
    });

    it('SU-15: counts a whole word, its top bit too', () => {
        const medals = raw({ flags: SAVE_FLAGS, stageRecords: [[60040, 0xffffffff, 0x80000001]] }).medals;
        expect(medals).toMatchObject({ moon: 32, sun: 2 });
    });

    it('SU-14: shows none while the save has not been to the World Map (a blank save: unknown, not none found)', () => {
        const state = stateOf({ stage: null, flags: { ...SAVE_FLAGS, 0: 0 }, stageRecords: RECORDS });
        expect(state).not.toHaveProperty('flagSets');
        expect(state).not.toHaveProperty('counters');
        expect(stateOf({ flags: { ...SAVE_FLAGS, 0: 0 }, stageRecords: RECORDS, recordId: SPAGONIA_NIGHT })).not.toHaveProperty('flagSets');
    });

    it('SU-14: reads none while the medals are not tracked, and shows none', () => {
        const ram = fakeSuRam({ flags: SAVE_FLAGS, stageRecords: RECORDS });
        /* a read of the records would fail: none is made */
        ram.delete(SAVE_DATA);
        const tracked = new Set<SuEvidenceGroup>(['lives', 'rings', 'form', 'position', 'progress']);
        const read = readSuRaw(fakeSuMemory(ram), tracked);
        expect(read).not.toHaveProperty('medals');
        /* nor without the progress flags they show with */
        const noProgress = new Set<SuEvidenceGroup>(['lives', 'rings', 'form', 'position', 'medals']);
        expect(readSuRaw(fakeSuMemory(ram), noProgress)).not.toHaveProperty('medals');
        const state = suState(raw({ flags: SAVE_FLAGS, stageRecords: RECORDS, recordId: SPAGONIA_NIGHT }), 1, tracked);
        expect(state.flagSets).not.toHaveProperty('medals');
        expect(state.counters).not.toHaveProperty('sun-medals');
    });

    it('SU-14: reads none on the title, nor needs to', () => {
        const ram = fakeSuRam({ stage: null, worldMapFlag: 0, flags: SAVE_FLAGS, stageRecords: RECORDS });
        ram.delete(SAVE_DATA);
        const read = readSuRaw(fakeSuMemory(ram));
        expect(read).not.toBeNull();
        expect(read).not.toHaveProperty('medals');
    });

    it.each([
        ['two records with one id', [[SPAGONIA_DAY, 1, 0], [60010, 1, 0], [SPAGONIA_DAY, 2, 0]], /two stage records have the id 50010/],
    ] as const)('SU-14: says %s, and loses only the medals: the place, counters and flags stay', (_, stageRecords, problem) => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ flags: SAVE_FLAGS, stageRecords }), logged));
        if (!read) throw new Error('no read');
        expect(read.medals).toBeNull();
        expect(logged).toHaveLength(1);
        expect(logged[0]).toMatch(/^sonic-unleashed: no medals: /);
        expect(logged[0]).toMatch(problem);
        const state = suState(read, 1, SU_ALL_GROUPS);
        expect(state).toMatchObject({ phase: 'in_stage', locationId: 'spagonia', variant: 'night' });
        expect(state.counters).toEqual({ lives: 6, rings: 7919, 'countries-open': 3, 'towns-visited': 1, ...LEVELS_SHOWN });
        expect(state.flagSets?.['flags']).toHaveLength(547);
        expect(state.flagSets).not.toHaveProperty('medals');
    });

    it.each([
        ['the first record', SAVE_DATA],
        ['the last record', SAVE_DATA + 511 * 0x40 + 0x3f],
    ])('SU-14: is null while %s can not be read', (_, at) => {
        const ram = fakeSuRam({ flags: SAVE_FLAGS, stageRecords: RECORDS });
        ram.delete(at);
        expect(readSuRaw(fakeSuMemory(ram))).toBeNull();
    });
});

describe('the levels (SU-30, SU-31)', () => {
    /* the counts and levels the runs' screens showed: the World Map's, a town's HUD's and the
     * Status page's ("lv5", 7 to go to the next: README, Verification) */
    it.each([
        { sun: 34, moon: 39, sunLevel: 3, moonLevel: 3 },
        { sun: 73, moon: 71, sunLevel: 5, moonLevel: 5 },
        { sun: 124, moon: 117, sunLevel: 7, moonLevel: 6 },
    ])('SU-30: shows the levels the game shows for $sun Sun and $moon Moon Medals', ({ sun, moon, sunLevel, moonLevel }) => {
        /* a bit a medal, in words of 32 over as many records as it takes */
        const word = (count: number, i: number) => {
            const n = Math.min(Math.max(count - 32 * i, 0), 32);
            return n === 32 ? 0xffffffff : 2 ** n - 1;
        };
        const stageRecords = [0, 1, 2, 3].map(i => [60040 + i, word(moon, i), word(sun, i)] as const);
        expect(stateOf({ stage: null, flags: SAVE_FLAGS, stageRecords }).counters).toMatchObject({
            'sun-medals': sun,
            'moon-medals': moon,
            'sun-level': sunLevel,
            'moon-level': moonLevel,
        });
    });

    /* the save data's words, written out, so a wrong constant fails */
    it.each([
        ['Combat', 0x85b4, 'level-combat'],
        ['Strength', 0x85bc, 'level-strength'],
        ['Life', 0x85c4, 'level-life'],
        ['Unleash', 0x85cc, 'level-unleash'],
        ['Shield', 0x85d4, 'level-shield'],
        ['Speed', 0x85f0, 'level-speed'],
        ['Ring Energy', 0x85f8, 'level-ring-energy'],
    ])('SU-31: reads %s where the save data keeps it, and changes no other counter', (_, offset, counter) => {
        const ram = fakeSuRam({ stage: null, flags: SAVE_FLAGS });
        const shown = () => suSource.createSession(fakeSuMemory(ram))?.poll()?.counters;
        const before = shown();
        ram.set(0x43e30000 + offset + 3, 33);
        expect(shown()).toEqual({ ...before, [counter]: 33 });
    });

    it('SU-31: shows the experience as the Status page counts it, in whole hundreds', () => {
        const ram = fakeSuRam({ stage: null, flags: SAVE_FLAGS });
        const shown = (value: number) => {
            ram.set(0x43e30000 + 0x85dc + 2, value >> 8);
            ram.set(0x43e30000 + 0x85dc + 3, value & 0xff);
            return suSource.createSession(fakeSuMemory(ram))?.poll()?.counters?.['experience'];
        };
        expect([99, 100, 2492, 9999].map(shown)).toEqual([0, 1, 24, 99]);
    });

    it('SU-30: ships the medal levels', () => {
        expect(stateOf({ stage: null, flags: SAVE_FLAGS }, SU_TRACKED).counters).toMatchObject({ 'sun-level': 1, 'moon-level': 1 });
    });

    it('SU-30, SU-31: shows them in a town and an act too, and none of them on a blank save', () => {
        for (const stage of ['Town_EuropeanCity', 'ActN_EUEvil'])
            expect(stateOf({ stage, flags: SAVE_FLAGS }).counters).toMatchObject({ 'sun-level': 1, 'moon-level': 1, ...LEVELS_SHOWN });
        for (const counter of ['sun-level', 'moon-level', ...Object.keys(LEVELS_SHOWN)])
            expect(stateOf({ stage: 'Town_EuropeanCity' }).counters, counter).not.toHaveProperty(counter);
    });

    it.each([
        ['medal levels', 'medal-levels', ['sun-level', 'moon-level']],
        ['levels', 'levels', Object.keys(LEVELS_SHOWN)],
    ] as const)('SU-30, SU-31: leaves the %s out while they are not tracked', (_, group, counters) => {
        const tracked = new Set([...SU_ALL_GROUPS].filter(g => g !== group));
        const with_ = stateOf({ flags: SAVE_FLAGS }).counters ?? {};
        const without = stateOf({ flags: SAVE_FLAGS }, tracked).counters ?? {};
        expect(Object.keys(with_).filter(c => !(c in without)).sort()).toEqual([...counters].sort());
    });
});

/* an act's counts apart from each other and from the save's, so a read of the wrong word shows */
const ACT = { time: 83.456, enemyScore: 1200, trickScore: 345, rings: 47 };
/* the hand-made objects the counts sit in */
const { docMember: ACT_MEMBER, playerSecond: ACT_CONTEXT } = POINTED_AT;

describe("an act's own rings, score and time (SU-29)", () => {
    it("SU-29: shows them in a day act beside the save's lives, the time cut to the hundredths the HUD shows", () => {
        expect(stateOf({ stage: 'ActD_EU', act: ACT }).counters).toEqual({ lives: 6, 'act-rings': 47, 'act-score': 1545, 'act-time': 83_450 });
    });

    it('SU-29: shows the rings and score in a night act, and no time: the HUD there shows none', () => {
        const read = raw({ stage: 'ActN_EUEvil', act: ACT });
        expect(read.act).toEqual({ score: 1545, rings: 47 });
        expect(suState(read, 1, SU_ALL_GROUPS).counters).toEqual({ lives: 6, 'act-rings': 47, 'act-score': 1545 });
    });

    it("SU-29: works the hundredths out in 32-bit floats, as the HUD's code does", () => {
        /* 0.29 is held as 0.28999999: cut after a 64-bit multiply it would show 28 */
        expect(stateOf({ stage: 'ActD_EU', act: { ...ACT, time: 0.29 } }).counters).toMatchObject({ 'act-time': 290 });
        expect(stateOf({ stage: 'ActD_EU', act: { ...ACT, time: 119.996 } }).counters).toMatchObject({ 'act-time': 119_990 });
    });

    it('SU-29: ignores the time by night, even one that is no number', () => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage: 'ActN_EUEvil', act: { ...ACT, time: Number.NaN } }), logged));
        expect(read?.act).toEqual({ score: 1545, rings: 47 });
        expect(logged.filter(line => line.includes('no act counts'))).toEqual([]);
    });

    it('SU-29: ships them', () => {
        expect(stateOf({ stage: 'ActD_EU', act: ACT }, SU_TRACKED).counters).toMatchObject({ 'act-rings': 47, 'act-score': 1545, 'act-time': 83_450 });
    });

    /* the addresses the HUD's code and the runs gave, written out, so a wrong constant fails */
    it.each([
        ['the time', 'ActD_EU', 0x42280000 + 0x5c, 0x42480000, { 'act-time': 50_000 }],
        ['the enemies\' score', 'ActD_EU', 0x42280000 + 0x20c, 700, { 'act-score': 1045 }],
        ['the tricks\' score', 'ActD_EU', 0x42280000 + 0x210, 9, { 'act-score': 1209 }],
        ['which parts of the score count', 'ActD_EU', 0x42280000 + 0x214, 0b01000, { 'act-score': 1200 }],
        ["Sonic's rings", 'ActD_EU', 0x42300000 + 0x538, 88, { 'act-rings': 88 }],
        ["the Werehog's rings", 'ActN_EUEvil', 0x42300000 + 0x660, 91, { 'act-rings': 91 }],
    ] as const)('SU-29: reads %s where the game keeps it, in %s', (_, stage, at, value, expected) => {
        const ram = fakeSuRam({ stage, act: ACT });
        for (let i = 0; i < 4; i++) ram.set(at + i, (value >>> (24 - 8 * i)) & 0xff);
        const read = readSuRaw(fakeSuMemory(ram));
        if (!read) throw new Error('no read');
        expect(suState(read, 1, SU_ALL_GROUPS).counters).toMatchObject(expected);
    });

    /* the two classes' vtables, written out as the runs read them */
    it.each([
        ['ActD_EU', 0x82017794],
        ['ActN_EUEvil', 0x8201d23c],
    ])("SU-29: takes the player's context in %s by its class", (stage, contextVtable) => {
        expect(raw({ stage, act: ACT, contextVtable }).act?.rings).toBe(47);
    });

    it.each([
        ['neither part', 0b00000, 0],
        ["the enemies' alone", 0b01000, 1200],
        ["the tricks' alone", 0b10000, 345],
        ['both', 0b11000, 1545],
    ])("SU-29: adds the parts of the score the HUD's own bits name: %s", (_, scoreParts, score) => {
        expect(raw({ stage: 'ActD_EU', act: { ...ACT, scoreParts } }).act?.score).toBe(score);
    });

    it('SU-29: reads the score and rings signed, and shows a time below 0 as 0, as the HUD does', () => {
        const act = { time: -0.5, enemyScore: 0xffffffff, trickScore: 0, rings: 0xfffffffe };
        expect(raw({ stage: 'ActD_EU', act }).act).toEqual({ timeSeconds: 0, score: -1, rings: -2 });
    });

    it('SU-29: reads none outside an act with a form, nor needs to', () => {
        for (const stage of ['Town_EuropeanCity', 'Act_EggmanLand', 'ActD_Mission_EU', 'BossEggLancer', 'ActD_Somewhere', null]) {
            const ram = fakeSuRam({ stage, act: ACT });
            ram.delete(ACT_MEMBER + A.scoreParts);
            ram.delete(ACT_CONTEXT);
            const read = readSuRaw(fakeSuMemory(ram));
            expect(read, String(stage)).not.toBeNull();
            expect(read, String(stage)).not.toHaveProperty('act');
        }
    });

    it.each([
        ['the time', ['act-score', 'act-rings'], { 'act-score': 1545, 'act-rings': 47 }],
        ['the score', ['act-time', 'act-rings'], { 'act-time': 83_450, 'act-rings': 47 }],
        ['the rings', ['act-time', 'act-score'], { 'act-time': 83_450, 'act-score': 1545 }],
    ] as const)('SU-29: leaves %s out while it is not tracked', (_, groups, expected) => {
        expect(stateOf({ stage: 'ActD_EU', act: ACT }, new Set<SuEvidenceGroup>(groups)).counters).toEqual(expected);
    });

    it('SU-29: reads neither object while none of the three is tracked', () => {
        const ram = fakeSuRam({ stage: 'ActD_EU' });
        ram.delete(ACT_MEMBER + A.scoreParts);
        ram.delete(ACT_CONTEXT);
        const read = readSuRaw(fakeSuMemory(ram), new Set<SuEvidenceGroup>(['lives']));
        expect(read).not.toBeNull();
        expect(read?.act).toEqual({});
    });

    it.each([
        ["the Werehog's context by day", { stage: 'ActD_EU', contextVtable: 0x8201d23c }, /context at 0x42300000 isn't the day player's \(0x8201d23c\)/, { timeSeconds: expect.closeTo(83.456, 3), score: 1545 }],
        ["Sonic's context by night", { stage: 'ActN_EUEvil', contextVtable: 0x82017794 }, /context at 0x42300000 isn't the night player's \(0x82017794\)/, { score: 1545 }],
        ['a context off the heap, as while a night act loads', { stage: 'ActN_EUEvil', pointers: { playerSecond: 0xffffffff } }, /the player's context 0xffffffff's fields run past the guest's memory/, { score: 1545 }],
        ['a time that is no number', { stage: 'ActD_EU', act: { ...ACT, time: Number.NaN } }, /the act's time at 0x4228005c is no number/, { score: 1545, rings: 47 }],
    ] as const)('SU-29: says %s, and loses only what sits there', (_, values, problem, act) => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ act: ACT, ...values }), logged));
        if (!read) throw new Error('no read');
        const said = logged.filter(line => line.startsWith('sonic-unleashed: no act counts: '));
        expect(said).toHaveLength(1);
        expect(said[0]).toMatch(problem);
        expect(read.act).toEqual(act);
        expect(suState(read, 1, SU_ALL_GROUPS).counters).toMatchObject({ lives: 6 });
    });

    it.each(['player', 'playerSecond'] as const)("SU-29: shows no rings while the player's context isn't made (%s is 0)", key => {
        const logged: string[] = [];
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage: 'ActD_EU', act: ACT, pointers: { [key]: 0 } }), logged));
        expect(read?.act).toEqual({ timeSeconds: expect.closeTo(83.456, 3), score: 1545 });
        expect(logged.filter(line => line.includes('no act counts'))).toEqual([]);
    });

    it.each([
        ['ActD_EU', ACT_MEMBER + A.time],
        ['ActD_EU', ACT_MEMBER + A.scoreParts + 3],
        ['ActD_EU', ACT_CONTEXT],
        ['ActD_EU', ACT_CONTEXT + A.context.day.rings],
        ['ActN_EUEvil', ACT_CONTEXT + A.context.night.rings],
    ])('SU-29: is null in %s while a word of the counts can not be read (0x%s)', (stage, at) => {
        /* without the position, whose chain shares the context's pointers */
        const tracked = new Set<SuEvidenceGroup>(['act-time', 'act-score', 'act-rings']);
        const ram = fakeSuRam({ stage, act: ACT });
        expect(readSuRaw(fakeSuMemory(ram), tracked)?.act?.rings).toBe(47);
        ram.delete(at);
        expect(readSuRaw(fakeSuMemory(ram), tracked)).toBeNull();
    });
});

/* #3: every chain's pointers, as the player chain's since SU-28: a pointer must leave room in the
 * guest's memory for the bytes read through it, or a read past the end loses the whole sample */
describe('every chain pointer leaves room for the bytes read through it', () => {
    const GUEST_END = 0x1_0000_0000;
    /* the guest's low virtual heaps end here (GUEST_VIEWS) */
    const LOW_END = 0x7f000000;
    type Key = keyof typeof POINTED_AT;
    type Chain = 'stage' | 'save' | 'player' | 'flags';

    /* hand-made memory with the object `key` points at moved to `at`: its first `reach` bytes,
     * those that fit below the guest's end */
    const movedTo = (values: FakeSu, key: Key, at: number, reach: number) => {
        const ram = fakeSuRam({ ...values, pointers: { ...values.pointers, [key]: at } });
        for (let i = 0; i < reach && at + i < GUEST_END; i++) {
            const byte = ram.get(POINTED_AT[key] + i);
            if (byte !== undefined) ram.set(at + i, byte);
        }
        const logged: string[] = [];
        return { read: readSuRaw(fakeSuMemory(ram, logged)), logged };
    };

    const values: FakeSu = { stage: 'ActD_EU', position: [21.5, -4, 63.25], flags: SAVE_FLAGS };
    /* the bytes read through each pointer, from the fields the reads take */
    const rows: readonly (readonly [name: string, key: Key, chain: Chain, reach: number])[] = [
        ['the application document', 'app', 'save', C.member + 4],
        ["the application document's member", 'member', 'save', C.gameParameter + 4],
        ['the game parameter', 'parameter', 'save', C.saveData + 4],
        /* the stage records, then the lives through the levels */
        ['the save data', 'save', 'save', Math.max(R.count * R.bytes, V.ringEnergy + 4)],
        ['the game document', 'doc', 'stage', G.member + 4],
        ["the game document's member", 'docMember', 'stage', G.stageName + 4],
        /* a short name: its end is in the first chunk read */
        ['the stage name', 'text', 'stage', STAGE_NAME_CHUNK_BYTES],
        ["the player chain's first object", 'player', 'player', P.steps[0] + 4],
        ["the player chain's second object", 'playerSecond', 'player', P.steps[1] + 4],
        ["the player's node", 'node', 'player', P.transform + P.transformBytes],
        ['the flag object', 'flags', 'flags', F.boolEnd + 4],
    ];

    const expectRead = (chain: Chain, read: ReturnType<typeof readSuRaw>) => {
        switch (chain) {
            case 'stage':
                return expect(read?.stage).toBe('ActD_EU');
            case 'save':
                expect(read?.save).toMatchObject({ lives: 6, rings: 7919 });
                return expect(read?.medals).toMatchObject({ sun: 0, moon: 0 });
            case 'player':
                return expect(read?.player?.position).toEqual([21.5, -4, 63.25]);
            case 'flags':
                return expect(read?.flags?.[546]).toBe(1);
        }
    };

    it.each(rows)("reads through %s when its last field is the guest's last byte", (_, key, chain, reach) => {
        const { read, logged } = movedTo(values, key, GUEST_END - reach, reach);
        expectRead(chain, read);
        /* the act's counts sit further into two of these objects: their own test follows */
        const said = logged.filter(l => !l.includes('no progress shown') && !l.includes('no act counts'));
        /* the stage parameter's pointer is a word further into the game parameter */
        if (key === 'parameter') expect(said).toEqual([expect.stringContaining('no medals ticked: the game parameter')]);
        else expect(said).toEqual([]);
    });

    it("reads the record's id when it is the guest's last word, and says a stage parameter past that is wrong", () => {
        const act: FakeSu = { ...values, recordId: 50040, stageRecords: [[50040, 0b1011001, 0b11]] };
        const last = movedTo(act, 'stageParameter', GUEST_END - 0x1c, 0x1c);
        expect(last.read?.medals?.here).toEqual({ moon: 0b1011001, sun: 0b11 });
        const past = movedTo(act, 'stageParameter', GUEST_END - 0x18, 0x18);
        expect(past.read?.medals).toMatchObject({ sun: 2, moon: 4 });
        expect(past.read?.medals).not.toHaveProperty('here');
        expect(past.logged.join()).toMatch(/no medals ticked: the stage parameter 0xffffffe8's fields run past the guest's memory/);
    });

    it.each(rows)('refuses %s a byte higher, saying so', (name, key, chain, reach) => {
        const at = GUEST_END - reach + 1;
        const problem = `${name} 0x${at.toString(16)}'s fields run past the guest's memory`;
        switch (chain) {
            case 'stage':
            case 'save':
                /* the place and the save can't be done without: a wrong read throws, as one off the heap does */
                return expect(() => movedTo(values, key, at, reach)).toThrow(`sonic-unleashed: ${problem}`);
            case 'player': {
                /* costs the position alone */
                const { read, logged } = movedTo(values, key, at, reach);
                expect(read?.stage).toBe('ActD_EU');
                expect(read?.player).toBeNull();
                return expect(logged).toContain(`sonic-unleashed: no position: ${problem}`);
            }
            case 'flags': {
                /* costs the flags alone */
                const { read, logged } = movedTo(values, key, at, reach);
                expect(read?.save).toMatchObject({ lives: 6, rings: 7919 });
                expect(read?.flags).toBeNull();
                return expect(logged).toContain(`sonic-unleashed: no flags: ${problem}`);
            }
        }
    });

    it.each([
        ["the game document's member", 'docMember', A.scoreParts + 4, { timeSeconds: 12.5, score: 30 }],
        ["the player's context", 'playerSecond', A.context.day.rings + 4, { rings: 4 }],
    ] as const)("SU-29: reads the act's counts through %s when the last of them is the guest's last word, and refuses it a byte higher at no cost to the rest", (name, key, reach, counts) => {
        const acting: FakeSu = { ...values, act: { time: 12.5, enemyScore: 10, trickScore: 20, rings: 4 } };
        const at = GUEST_END - reach;
        const last = movedTo(acting, key, at, reach);
        expect(last.read?.act).toEqual({ timeSeconds: 12.5, score: 30, rings: 4 });
        expect(last.logged.filter(l => l.includes('no act counts'))).toEqual([]);
        const over = movedTo(acting, key, at + 1, reach);
        expect(over.read?.stage).toBe('ActD_EU');
        for (const count of Object.keys(counts)) expect(over.read?.act).not.toHaveProperty(count);
        expect(over.logged).toContain(`sonic-unleashed: no act counts: ${name} 0x${(at + 1).toString(16)}'s fields run past the guest's memory`);
    });

    it("reads a long stage name whose second chunk ends on the guest's last byte, and refuses one a byte higher", () => {
        /* 23 letters and the end: two chunks */
        const long = { ...values, stage: 'Town_EuropeanCity_Night' };
        const reach = 2 * STAGE_NAME_CHUNK_BYTES;
        expect(movedTo(long, 'text', GUEST_END - reach, reach).read?.stage).toBe('Town_EuropeanCity_Night');
        const at = GUEST_END - reach + 1;
        expect(() => movedTo(long, 'text', at, reach)).toThrow(
            `sonic-unleashed: the stage name 0x${at.toString(16)}'s fields run past the guest's memory`,
        );
    });

    it('reads a bool flag vector that ends on the low heaps\' last byte, and refuses one a byte higher', () => {
        /* above 0x80000000 the vector's own end word can't lie past the guest's end; below, it
         * can lie past the low heaps' */
        const reach = SU_BOOL_FLAG_COUNT * F.entryBytes;
        expect(movedTo(values, 'flagBegin', LOW_END - reach, reach).read?.flags?.[546]).toBe(1);
        const at = LOW_END - reach + 1;
        const { read, logged } = movedTo(values, 'flagBegin', at, reach);
        expect(read?.flags).toBeNull();
        expect(logged).toContain(`sonic-unleashed: no flags: the bool flags 0x${at.toString(16)}'s fields run past the guest's memory`);
    });
});
