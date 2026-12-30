import type { GameState, Position3D } from '@mabelguide/sdk';
import type { GameMemory, GamePlugin } from '@mabelguide/sdk/plugin';
import {
    GUEST_VIEWS,
    STAGE_NAME_CHUNK_BYTES,
    STAGE_NAME_MAX_BYTES,
    SU_ACT as A,
    SU_CHAIN as C,
    SU_FLAGS as F,
    SU_GAME_DOCUMENT as G,
    SU_PLAYER as P,
    SU_SAVE as V,
    SU_STAGE_RECORDS as R,
    SU_SYMBOLS as S,
} from './addresses.js';
import { SU_TRACKED, type SuEvidenceGroup } from './evidence.js';
import {
    spansOf,
    SU_BOOL_FLAG_COUNT,
    SU_FLAG_SET,
    SU_OPEN_FLAGS,
    SU_VISITED_FLAGS,
    SU_VISITED_WORLD_MAP_FLAG,
} from './flags.js';
import { EXPERIENCE_UNIT, SU_EXPERIENCE, SU_LEVELS, type SuLevels } from './levels.js';
import {
    medalBytes,
    medalLevel,
    recordCountry,
    SU_COUNTRY_MEDALS,
    SU_MEDAL_SET,
    SU_MOON_LEVEL,
    SU_MOON_MEDALS,
    SU_SUN_LEVEL,
    SU_SUN_MEDALS,
    townRecords,
} from './medals.js';
import { findStage, SU_DAY_ROOM, SU_ELSEWHERE, SU_NIGHT_ROOM, SU_TITLE, SU_WORLD_MAP, type SuForm, type SuStage, type SuStageKind } from './places.js';

export const SU_GAME_ID = 'sonic-unleashed';
/** The disc: its default.xex's title id and media id, as the core reads them. */
export const SU_DISC_BUILD = '53450812.77A0CF1B';

/* a stage name is a file name the game loads: letters, digits and underscores */
const STAGE_NAME = /^[A-Za-z0-9_]+$/;

export interface SuRaw {
    /** the stage name the game document holds, or null on the title and the World Map (an
     * empty name) and while the name isn't made */
    readonly stage: string | null;
    /** false while a pointer on the way to the stage name is 0 (never seen: read as loading) */
    readonly stageMade: boolean;
    /** the save data's lives, rings and levels, or null while the game hasn't made it yet */
    readonly save: { readonly lives: number; readonly rings: number; readonly levels: SuLevels } | null;
    /** false on the title's start screen and notices, true from its Continue menu on */
    readonly pastTitle: boolean;
    /** the player's node: rotation quaternion and position, or null while the game hasn't made
     * it or the chain reads wrong (said in the plugin's log); read only in a town and in an act
     * by day or by night (where maps draw the player) while the position is tracked, undefined
     * elsewhere */
    readonly player?: SuPlayer | null;
    /** every bool flag's value (0 or 1) by its position, or null while the game hasn't made them
     * or they read wrong (said in the plugin's log); read past the title with a save loaded
     * while the progress is tracked, undefined otherwise */
    readonly flags?: readonly number[] | null;
    /** the medals the save data's stage records hold, or null while they read wrong (said in the
     * plugin's log); read with the flags while the medals are tracked, undefined otherwise */
    readonly medals?: SuMedals | null;
    /** an act's own time, score and rings, as its HUD counts them: read only in an act by day or
     * by night, undefined elsewhere */
    readonly act?: SuAct;
}

/** Each is missing while the game hasn't made it, while it reads wrong (said in the plugin's log)
 * and while it isn't tracked; the time by night too, where the HUD shows none. */
export interface SuAct {
    readonly timeSeconds?: number;
    readonly score?: number;
    readonly rings?: number;
}

export interface SuMedals {
    /** the medals collected in the town or act running, a bit each by index: undefined off a stage,
     * in one that is neither, and while the record's id is 0 or reads wrong */
    readonly here?: { readonly sun: number; readonly moon: number };
    /** every Sun Medal and Moon Medal the records hold */
    readonly sun: number;
    readonly moon: number;
    /** each checked country's Sun and Moon Medals, every record of its number, in
     * SU_COUNTRY_MEDALS' order */
    readonly countries: ReadonlyArray<{ readonly sun: number; readonly moon: number }>;
}

export interface SuPlayer {
    readonly rotation: readonly [x: number, y: number, z: number, w: number];
    readonly position: readonly [x: number, y: number, z: number];
}

/** An act's own counts, apart from the save's: its rings aren't the save's. */
export const SU_ACT_TIME = 'act-time';
export const SU_ACT_SCORE = 'act-score';
export const SU_ACT_RINGS = 'act-rings';

const hex = (n: number) => `0x${n.toString(16)}`;
const onGuestHeap = (value: number) => GUEST_VIEWS.some(([start, end]) => value >= start && value < end);

/** Why a pointer the game holds can't be read through, or undefined when it can: a heap address
 * with room in its guest view for the `reach` bytes read through it. A heap address alone isn't
 * enough: a night act's load holds 0xFFFFFFFF in the player chain, whose fields lie past the
 * guest's 4 GiB, so the read through it fails and would lose the whole sample. */
function pointerProblem(name: string, value: number, reach: number): string | undefined {
    if (!onGuestHeap(value)) return `${name} ${hex(value)} isn't a guest heap address`;
    if (!GUEST_VIEWS.some(([start, end]) => value >= start && value + reach <= end))
        return `${name} ${hex(value)}'s fields run past the guest's memory`;
    return undefined;
}

type ChainRead =
    | { readonly kind: 'object'; readonly at: number }
    | { readonly kind: 'none' }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

/** The pointers a chain of objects holds, from a static through each step's field (a step's
 * offset is read in the object before it): the last object's address, none while the game hasn't
 * made one of them (0), unreadable while memory can't be read, wrong for a pointer with no room
 * for what is read through it: the next step's word, and the last object's `reach` bytes. */
function follow(
    memory: GameMemory,
    from: number,
    steps: readonly (readonly [offset: number, name: string])[],
    reach: number,
): ChainRead {
    let at = from;
    for (const [i, [offset, name]] of steps.entries()) {
        const bytes = memory.read(BigInt(at + offset), 4);
        if (!bytes) return { kind: 'unreadable' };
        const value = bytes.readUInt32BE(0);
        if (value === 0) return { kind: 'none' };
        const next = steps[i + 1];
        const problem = pointerProblem(name, value, next ? next[0] + 4 : reach);
        if (problem !== undefined) return { kind: 'wrong', problem };
        at = value;
    }
    return { kind: 'object', at };
}

/** A chain the pack can't do without (the stage, the save): its object's address, null while the
 * game hasn't made it, undefined while memory can't be read; a wrong read throws, naming the
 * pointer. */
function requiredObject(read: ChainRead): number | null | undefined {
    switch (read.kind) {
        case 'object':
            return read.at;
        case 'none':
            return null;
        case 'unreadable':
            return undefined;
        case 'wrong':
            throw new Error(`sonic-unleashed: ${read.problem}`);
    }
}

/* undefined: memory can't be read now */
function readStage(memory: GameMemory): Pick<SuRaw, 'stage' | 'stageMade'> | undefined {
    /* the name's first chunk; one past it is read only while the name hasn't ended */
    const text = requiredObject(
        follow(
            memory,
            G.static,
            [
                [0, 'the game document'],
                [G.member, "the game document's member"],
                [G.stageName, 'the stage name'],
            ],
            STAGE_NAME_CHUNK_BYTES,
        ),
    );
    if (text === undefined) return undefined;
    if (text === null) return { stage: null, stageMade: false };
    let name = '';
    let end = -1;
    for (let at = 0; end < 0 && at < STAGE_NAME_MAX_BYTES; at += STAGE_NAME_CHUNK_BYTES) {
        /* a name with no end before the guest's memory does is a wrong read, as one with no end in
         * STAGE_NAME_MAX_BYTES is (the chain checked the first chunk) */
        const problem = at > 0 ? pointerProblem('the stage name', text, at + STAGE_NAME_CHUNK_BYTES) : undefined;
        if (problem !== undefined) throw new Error(`sonic-unleashed: ${problem}`);
        const chunk = memory.read(BigInt(text + at), STAGE_NAME_CHUNK_BYTES);
        if (!chunk) return undefined;
        end = chunk.indexOf(0);
        name += chunk.toString('latin1', 0, end < 0 ? chunk.length : end);
    }
    /* the title and the World Map: the name points at an empty string in the executable */
    if (end >= 0 && name === '') return { stage: null, stageMade: true };
    if (end < 0 || !STAGE_NAME.test(name))
        throw new Error(`sonic-unleashed: the stage name at ${hex(text)} isn't a stage name`);
    return { stage: name, stageMade: true };
}

/* what is read through the save data: the stage records (readMedals), then the lives through the
 * levels (readSave) */
const SAVE_REACH_BYTES = Math.max(R.count * R.bytes, V.from + V.bytes);

function saveDataAt(memory: GameMemory): number | null | undefined {
    return requiredObject(
        follow(
            memory,
            S.applicationDocument,
            [
                [0, 'the application document'],
                [C.member, "the application document's member"],
                [C.gameParameter, 'the game parameter'],
                [C.saveData, 'the save data'],
            ],
            SAVE_REACH_BYTES,
        ),
    );
}

function readSave(memory: GameMemory): SuRaw['save'] | undefined {
    const save = saveDataAt(memory);
    if (save === null || save === undefined) return save;
    const block = memory.read(BigInt(save + V.from), V.bytes);
    if (!block) return undefined;
    /* signed, as the game's code reads them (#2, README Verification): it compares both with
     * cmpw and prints the rings with "%d" */
    const word = (at: number) => block.readInt32BE(at - V.from);
    return {
        lives: word(V.lives),
        rings: word(V.rings),
        levels: {
            combat: word(V.combat),
            strength: word(V.strength),
            life: word(V.life),
            unleash: word(V.unleash),
            shield: word(V.shield),
            speed: word(V.speed),
            ringEnergy: word(V.ringEnergy),
            experience: word(V.experience),
        },
    };
}

type PlayerRead =
    | { readonly kind: 'node'; readonly player: SuPlayer }
    | { readonly kind: 'none' }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

function readPlayer(memory: GameMemory): PlayerRead {
    const chain = follow(
        memory,
        P.static,
        [
            [0, "the player chain's first object"],
            [P.steps[0], "the player chain's second object"],
            [P.steps[1], "the player's node"],
        ],
        P.transform + P.transformBytes,
    );
    if (chain.kind !== 'object') return chain;
    const { at } = chain;
    const head = memory.read(BigInt(at), 4);
    const t = memory.read(BigInt(at + P.transform), P.transformBytes);
    if (!head || !t) return { kind: 'unreadable' };
    if (head.readUInt32BE(0) !== P.vtable)
        return { kind: 'wrong', problem: `the player's node at ${hex(at)} isn't a matrix node (${hex(head.readUInt32BE(0))})` };
    const f = (i: number) => t.readFloatBE(i * 4);
    const player: SuPlayer = { rotation: [f(0), f(1), f(2), f(3)], position: [f(4), f(5), f(6)] };
    if (![...player.rotation, ...player.position].every(Number.isFinite))
        return { kind: 'wrong', problem: `the player's node at ${hex(at)} holds a value that is no number` };
    return { kind: 'node', player };
}

type FlagsRead =
    | { readonly kind: 'flags'; readonly flags: number[] }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

/* records closer than this share a read (the runs saw them 16 to 112 bytes apart) */
const FLAG_RECORD_GAP_BYTES = 0x200;
const FLAG_READ_MAX_BYTES = 0x1000;

/* The bool flags' values: the vector of records the flag object holds, then the byte each
 * record holds (SU_FLAGS). */
function readFlags(memory: GameMemory): FlagsRead {
    const object = memory.read(BigInt(F.static), 4);
    if (!object) return { kind: 'unreadable' };
    const at = object.readUInt32BE(0);
    /* no run saw either pointer 0 past the title with a save loaded: a 0 is a wrong read too */
    const objectProblem = pointerProblem('the flag object', at, F.boolEnd + 4);
    if (objectProblem !== undefined) return { kind: 'wrong', problem: objectProblem };
    const ends = memory.read(BigInt(at + F.boolBegin), F.boolEnd + 4 - F.boolBegin);
    if (!ends) return { kind: 'unreadable' };
    const begin = ends.readUInt32BE(0);
    const end = ends.readUInt32BE(F.boolEnd - F.boolBegin);
    const count = (end - begin) / F.entryBytes;
    if (!onGuestHeap(begin) || count !== SU_BOOL_FLAG_COUNT)
        return { kind: 'wrong', problem: `the bool flags at ${hex(begin)} to ${hex(end)} aren't the disc's ${SU_BOOL_FLAG_COUNT}` };
    const vectorProblem = pointerProblem('the bool flags', begin, count * F.entryBytes);
    if (vectorProblem !== undefined) return { kind: 'wrong', problem: vectorProblem };
    const table = memory.read(BigInt(begin), count * F.entryBytes);
    if (!table) return { kind: 'unreadable' };
    const records = Array.from({ length: count }, (_, i) => table.readUInt32BE(i * F.entryBytes));
    const offHeap = records.findIndex(r => !onGuestHeap(r));
    if (offHeap >= 0) return { kind: 'wrong', problem: `flag ${offHeap}'s record ${hex(records[offHeap] ?? 0)} isn't a guest heap address` };
    const values = new Map<number, number>();
    const wanted = records.map(r => r + F.valueOffset).sort((a, b) => a - b);
    const spans = spansOf(wanted, { bytes: 1, maxGap: FLAG_RECORD_GAP_BYTES, maxSpan: FLAG_READ_MAX_BYTES });
    let next = 0;
    for (const span of spans) {
        const bytes = memory.read(BigInt(span.start), span.length);
        /* the vector read, so the game's memory is there: a span that isn't costs the flags alone */
        if (!bytes) return { kind: 'wrong', problem: `the flag records at ${hex(span.start)} (${span.length} bytes) can't be read` };
        /* the flags' own bytes alone: a span is mostly other data, and taking all of it from every
         * span made each poll about 100 ms */
        const end = span.start + span.length;
        for (let at = wanted[next]; at !== undefined && at < end; at = wanted[++next])
            values.set(at, bytes.readUInt8(at - span.start));
    }
    const flags = records.map((r, i) => {
        const value = values.get(r + F.valueOffset);
        /* the spans cover every record: a miss is a bug in them */
        if (value === undefined) throw new Error(`sonic-unleashed: flag ${i}'s value wasn't read`);
        return value;
    });
    /* a C++ bool: anything but 0 or 1 is a wrong read */
    const odd = flags.findIndex(v => v !== 0 && v !== 1);
    if (odd >= 0) return { kind: 'wrong', problem: `flag ${odd} holds ${flags[odd]}, not 0 or 1` };
    return { kind: 'flags', flags };
}

/* the flags hold a loaded save's only past the title with a save made and a stage or the World
 * Map running (the title holds a blank save: SU-01) */
function flagsPart(memory: GameMemory, raw: SuRaw, tracked: ReadonlySet<SuEvidenceGroup>): Pick<SuRaw, 'flags'> | null {
    if (!tracked.has('progress') || !raw.pastTitle || raw.save === null || !raw.stageMade) return {};
    const read = readFlags(memory);
    switch (read.kind) {
        case 'flags':
            /* a blank save's flags are shown as unknown (progressOf): say why nothing shows */
            if (read.flags[SU_VISITED_WORLD_MAP_FLAG] !== 1)
                memory.log?.('sonic-unleashed: no progress shown: the save has not been to the World Map');
            return { flags: read.flags };
        case 'wrong':
            /* costs the progress alone, never the place and counters (fail-loud.md's one-field
             * rule), and the log says why */
            memory.log?.(`sonic-unleashed: no flags: ${read.problem}`);
            return { flags: null };
        case 'unreadable':
            return null;
    }
}

type MedalsRead =
    | { readonly kind: 'medals'; readonly medals: SuMedals }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

const bitsSet = (word: number): number => {
    let n = 0;
    for (let w = word >>> 0; w !== 0; w >>>= 1) n += w & 1;
    return n;
};

type HereRead =
    | { readonly kind: 'here'; readonly here: SuMedals['here'] }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

type StageRecords = ReadonlyMap<number, { readonly moon: number; readonly sun: number }>;

/* The medals collected in the town or act running, from the record the game says it writes to. A
 * stage with no record yet has none collected: the game makes a record when it first writes one
 * (README, Verification). A town's day and night medals sit in two records, both of whose layers
 * its map can show, so both are taken. */
function medalsHere(memory: GameMemory, stage: SuRaw['stage'], records: StageRecords): HereRead {
    const kind = stage === null ? undefined : findStage(stage)?.kind;
    if (kind !== 'town' && kind !== 'action') return { kind: 'here', here: undefined };
    const chain = follow(
        memory,
        S.applicationDocument,
        [
            [0, 'the application document'],
            [C.member, "the application document's member"],
            [C.gameParameter, 'the game parameter'],
            [C.stageParameter, 'the stage parameter'],
        ],
        C.recordId + 4,
    );
    if (chain.kind === 'none') return { kind: 'here', here: undefined };
    if (chain.kind !== 'object') return chain;
    const word = memory.read(BigInt(chain.at + C.recordId), 4);
    if (!word) return { kind: 'unreadable' };
    const id = word.readUInt32BE(0);
    /* the stage is still loading */
    if (id === 0) return { kind: 'here', here: undefined };
    const town = townRecords(id);
    if (kind === 'action') {
        /* a town's: the stage's name may have changed before the id */
        if (town) return { kind: 'wrong', problem: `the stage record ${id} is a town's, in an act` };
        return { kind: 'here', here: records.get(id) ?? { sun: 0, moon: 0 } };
    }
    if (!town) return { kind: 'wrong', problem: `the stage record ${id} isn't a town's` };
    return { kind: 'here', here: { sun: records.get(town.night)?.sun ?? 0, moon: records.get(town.day)?.moon ?? 0 } };
}

/* The save data's stage records (SU_STAGE_RECORDS): every record's medals counted (the World Map's
 * counts are the records' sums, README Verification), and the ones collected where the player is. */
function readMedals(memory: GameMemory, stage: SuRaw['stage']): MedalsRead {
    const save = saveDataAt(memory);
    /* a 0 now, the save read a moment ago: it was unloaded between the two (back to the title),
     * the race readSuRaw already drops a sample for */
    if (save === undefined || save === null) return { kind: 'unreadable' };
    const block = memory.read(BigInt(save), R.count * R.bytes);
    if (!block) return { kind: 'unreadable' };
    const byId = new Map<number, { moon: number; sun: number }>();
    let sun = 0;
    let moon = 0;
    const byCountry = new Map<number, { sun: number; moon: number }>();
    for (let i = 0; i < R.count; i++) {
        const at = i * R.bytes;
        const id = block.readUInt32BE(at + R.id);
        if (id === 0) continue;
        const record = { moon: block.readUInt32BE(at + R.moonMedals), sun: block.readUInt32BE(at + R.sunMedals) };
        if (byId.has(id)) return { kind: 'wrong', problem: `two stage records have the id ${id}` };
        byId.set(id, record);
        sun += bitsSet(record.sun);
        moon += bitsSet(record.moon);
        const country = byCountry.get(recordCountry(id)) ?? { sun: 0, moon: 0 };
        byCountry.set(recordCountry(id), { sun: country.sun + bitsSet(record.sun), moon: country.moon + bitsSet(record.moon) });
    }
    /* a country with no record yet has none collected, as a town has */
    const countries = SU_COUNTRY_MEDALS.map(c => byCountry.get(c.number) ?? { sun: 0, moon: 0 });
    const medals = { sun, moon, countries };
    const read = medalsHere(memory, stage, byId);
    switch (read.kind) {
        case 'here':
            return { kind: 'medals', medals: read.here ? { ...medals, here: read.here } : medals };
        case 'wrong':
            /* costs the pins alone, never the counts (fail-loud.md's one-field rule), and the log
             * says why */
            memory.log?.(`sonic-unleashed: no medals ticked: ${read.problem}`);
            return { kind: 'medals', medals };
        case 'unreadable':
            return read;
    }
}

/* the medals with the flags: past the title with a save loaded and a stage or the World Map
 * running (the title's blank save holds none) */
function medalsPart(memory: GameMemory, raw: SuRaw, tracked: ReadonlySet<SuEvidenceGroup>): Pick<SuRaw, 'medals'> | null {
    /* shown only with the progress flags (progressOf): read only when they are */
    if (!tracked.has('medals') || !tracked.has('progress') || !raw.pastTitle || raw.save === null || !raw.stageMade) return {};
    const read = readMedals(memory, raw.stage);
    switch (read.kind) {
        case 'medals':
            return { medals: read.medals };
        case 'wrong':
            /* costs the medals alone, never the place and counters (fail-loud.md's one-field
             * rule), and the log says why */
            memory.log?.(`sonic-unleashed: no medals: ${read.problem}`);
            return { medals: null };
        case 'unreadable':
            return null;
    }
}

type ActRead =
    /* `problem`: a value left out of `act` because it read wrong */
    | { readonly kind: 'read'; readonly act: SuAct; readonly problem?: string }
    | { readonly kind: 'none' }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

/* the act's time and score, in the game document's member */
function readActClock(memory: GameMemory, form: SuForm): ActRead {
    const chain = follow(
        memory,
        G.static,
        [
            [0, 'the game document'],
            [G.member, "the game document's member"],
        ],
        A.scoreParts + 4,
    );
    if (chain.kind !== 'object') return chain;
    const block = memory.read(BigInt(chain.at + A.time), A.scoreParts + 4 - A.time);
    if (!block) return { kind: 'unreadable' };
    const parts = block.readUInt32BE(A.scoreParts - A.time);
    const part = (bit: number, at: number) => ((parts & bit) === 0 ? 0 : block.readInt32BE(at - A.time));
    const score = part(A.enemyScoreBit, A.enemyScore) + part(A.trickScoreBit, A.trickScore);
    /* the night HUD shows no time */
    if (form === 'night') return { kind: 'read', act: { score } };
    const seconds = block.readFloatBE(0);
    if (!Number.isFinite(seconds)) return { kind: 'read', act: { score }, problem: `the act's time at ${hex(chain.at + A.time)} is no number` };
    /* the game's getter shows a time below 0 as 0 */
    return { kind: 'read', act: { score, timeSeconds: Math.max(seconds, 0) } };
}

/* the act's rings, in the player's context */
function readActRings(memory: GameMemory, form: SuForm): ActRead {
    const { vtable, rings } = A.context[form];
    const chain = follow(
        memory,
        P.static,
        [
            [0, "the player chain's first object"],
            [P.steps[0], "the player's context"],
        ],
        rings + 4,
    );
    if (chain.kind !== 'object') return chain;
    const head = memory.read(BigInt(chain.at), 4);
    const count = memory.read(BigInt(chain.at + rings), 4);
    if (!head || !count) return { kind: 'unreadable' };
    if (head.readUInt32BE(0) !== vtable)
        return { kind: 'wrong', problem: `the player's context at ${hex(chain.at)} isn't the ${form} player's (${hex(head.readUInt32BE(0))})` };
    return { kind: 'read', act: { rings: count.readInt32BE(0) } };
}

/* read only in an act with a form: Eggmanland's switches between the two, and no run has looked at
 * a mission's or a boss's HUD */
function actPart(memory: GameMemory, raw: SuRaw, tracked: ReadonlySet<SuEvidenceGroup>): Pick<SuRaw, 'act'> | null {
    const stage = raw.stage === null ? undefined : findStage(raw.stage);
    if (stage?.kind !== 'action' || stage.form === undefined) return {};
    const reads = [
        ...(tracked.has('act-time') || tracked.has('act-score') ? [readActClock(memory, stage.form)] : []),
        ...(tracked.has('act-rings') ? [readActRings(memory, stage.form)] : []),
    ];
    let act: SuAct = {};
    for (const read of reads) {
        switch (read.kind) {
            case 'read':
                act = { ...act, ...read.act };
                if (read.problem !== undefined) memory.log?.(`sonic-unleashed: no act counts: ${read.problem}`);
                break;
            case 'none':
                /* the act is still loading */
                break;
            case 'wrong':
                /* costs these counts alone, never the place and the save's values (fail-loud.md's
                 * one-field rule), and the log says why */
                memory.log?.(`sonic-unleashed: no act counts: ${read.problem}`);
                break;
            case 'unreadable':
                return null;
        }
    }
    return { act };
}

/** Where the rotation turns the engine's forward (+z), as a yaw in degrees from +z towards +x,
 * 0 to 360: the map's heading (tools/town-maps.ts). */
export function headingOf([x, y, z, w]: SuPlayer['rotation']): number {
    const forwardX = 2 * (x * z + w * y);
    const forwardZ = 1 - 2 * (x * x + y * y);
    const deg = (Math.atan2(forwardX, forwardZ) * 180) / Math.PI;
    return deg < 0 ? deg + 360 : deg;
}

/* the flag is a C++ bool: anything but 0 or 1 is a wrong read */
function worldMapFlag(value: number): boolean {
    if (value > 1) throw new Error(`sonic-unleashed: the World Map flag ${value} isn't 0 or 1`);
    return value === 1;
}

/** One read of what the pack decodes, or null while memory can't be read. Each value is one
 * aligned word and none is worked out from two that change together (but the score's two parts,
 * put right by the next poll), so no seqlock: a read across a change shows the new place a poll
 * before its values, or the other way round. */
export function readSuRaw(memory: GameMemory, tracked: ReadonlySet<SuEvidenceGroup> = SU_TRACKED): SuRaw | null {
    const stage = readStage(memory);
    const save = readSave(memory);
    const flag = memory.read(BigInt(S.worldMapFlag), 1);
    if (stage === undefined || save === undefined || !flag) return null;
    const raw: SuRaw = { ...stage, save, pastTitle: worldMapFlag(flag.readUInt8(0)) };
    const player = playerPart(memory, raw, tracked);
    const flags = flagsPart(memory, raw, tracked);
    const medals = medalsPart(memory, raw, tracked);
    const act = actPart(memory, raw, tracked);
    if (!player || !flags || !medals || !act) return null;
    return { ...raw, ...player, ...flags, ...medals, ...act };
}

/* Where the player chain is read: where runs checked it against the screen and a map draws the
 * player, the towns and the acts by day and by night (README Verification). Eggmanland's act
 * has no form and no map; an entrance, a lab, a mission or a boss no run has read it in. The acts
 * past Rooftop Run's first are read on the strength of the one chain. A word of it that can't be
 * read loses the sample there as in a town (testing.md: failed reads abort); a word that reads
 * wrong costs the position alone. */
function readsPlayer(stage: SuStage | undefined): boolean {
    if (!stage) return false;
    switch (stage.kind) {
        case 'town':
            return true;
        case 'action':
            return stage.form !== undefined;
        case 'other':
            return false;
    }
}

function playerPart(memory: GameMemory, raw: SuRaw, tracked: ReadonlySet<SuEvidenceGroup>): Pick<SuRaw, 'player'> | null {
    if (!tracked.has('position') || !raw.stage || !readsPlayer(findStage(raw.stage))) return {};
    const read = readPlayer(memory);
    switch (read.kind) {
        case 'node':
            return { player: read.player };
        case 'none':
            return { player: null };
        case 'wrong':
            /* the chain is checked in a few towns and acts only (and a night act's load reads a
             * word of it as 0xFFFFFFFF): a wrong read costs the position alone, never the place
             * and counters (fail-loud.md's one-field rule), and the log says why */
            memory.log?.(`sonic-unleashed: no position: ${read.problem}`);
            return { player: null };
        case 'unreadable':
            return null;
    }
}

/* The save's lives and rings are shown as the game holds them, past what play allows
 * too (a hacked save's 100 lives or a million rings): the pinned build rules out wrong memory, so
 * a range check here would only hide the game's own number (decided 2026-12-17, fail-loud.md). */
function saveCounters(
    save: NonNullable<SuRaw['save']>,
    tracked: ReadonlySet<SuEvidenceGroup>,
): Record<string, number> {
    const out: Record<string, number> = {};
    if (tracked.has('lives')) out['lives'] = save.lives;
    if (tracked.has('rings')) out['rings'] = save.rings;
    return out;
}

/* The time as the day HUD shows it, in ms: its code (0x824D5104) takes the whole seconds, then
 * multiplies what is left by 100 as a 32-bit float and cuts it to a whole number. */
function hudTimeMs(seconds: number): number {
    const whole = Math.floor(seconds);
    return whole * 1000 + Math.floor(Math.fround((seconds - whole) * 100)) * 10;
}

/* an act's own counts, as its HUD shows them */
function actCounters(act: SuAct | undefined, tracked: ReadonlySet<SuEvidenceGroup>): Record<string, number> {
    const out: Record<string, number> = {};
    if (tracked.has('act-time') && act?.timeSeconds !== undefined) out[SU_ACT_TIME] = hudTimeMs(act.timeSeconds);
    if (tracked.has('act-score') && act?.score !== undefined) out[SU_ACT_SCORE] = act.score;
    if (tracked.has('act-rings') && act?.rings !== undefined) out[SU_ACT_RINGS] = act.rings;
    return out;
}

/* a town's HUD shows the save's rings (and the World Map its lives); an action stage's shows the save's lives
 * (a Restart takes one from the save, README Verification) but counts its own rings */
function stageCounters(
    save: NonNullable<SuRaw['save']>,
    kind: SuStageKind,
    tracked: ReadonlySet<SuEvidenceGroup>,
): Record<string, number> {
    switch (kind) {
        case 'town':
            return saveCounters(save, tracked);
        case 'action':
            return tracked.has('lives') ? { lives: save.lives } : {};
        case 'other':
            /* an entrance, a lab, a mission or a boss: no run has looked at its HUD */
            return {};
    }
}

/** The state for one read: the groups `tracked` leaves out aren't in it (unknown, not 0). Off a
 * stage (the title, the World Map) the save data may still be the title's blank one, so its
 * values show only in a town, where a save is always loaded and the HUD shows them, and of them
 * only the lives in an action stage (its HUD counts its own rings, time and score: `act`);
 * elsewhere (an entrance, a lab, a mission, a boss) and in a stage the pack doesn't list they're
 * left out. */
export function suState(
    raw: SuRaw,
    asOf: number,
    tracked: ReadonlySet<SuEvidenceGroup> = SU_TRACKED,
): GameState {
    const provenance = { source: 'ram' as const, asOf };
    const base = { provenance, position: null, objectives: {}, flags: {} };
    const offStage = (raw.pastTitle ? SU_WORLD_MAP : SU_TITLE).id;
    /* a town or stage always runs with a save loaded */
    if (raw.stage !== null && raw.save === null)
        throw new Error(`sonic-unleashed: stage ${raw.stage} runs with no save data`);
    if (raw.save === null || !raw.stageMade)
        return { ...base, phase: 'loading', locationId: offStage };
    const progress = progressOf(raw, tracked);
    const flagSets = progress ? { flagSets: progress.flagSets } : {};
    if (raw.stage === null)
        return { ...base, phase: 'menu', locationId: offStage, ...flagSets, ...(progress ? { counters: progress.counters } : {}) };
    const stage = findStage(raw.stage);
    if (!stage)
        return { ...base, phase: 'in_stage', locationId: SU_ELSEWHERE.id, ...flagSets, ...(progress ? { counters: progress.counters } : {}) };
    const counters = { ...stageCounters(raw.save, stage.kind, tracked), ...actCounters(raw.act, tracked), ...progress?.counters };
    const position = tracked.has('position') && raw.player ? positionOf(raw.player, stage.form) : null;
    return {
        ...base,
        position,
        phase: 'in_stage',
        locationId: stage.place.id,
        ...(tracked.has('form') && stage.form ? { variant: stage.form } : {}),
        counters,
        ...flagSets,
    };
}

/* The flags as a flag set, and the countries open and towns visited they count, then the medals
 * (those collected here as a flag set, every medal counted): only once the save has been to the World Map
 * (SU_VISITED_WORLD_MAP_FLAG), which every save past the opening has, so a blank save's flags,
 * medals and levels never show as nothing cleared or found (unknown, not 0). The medals and the
 * levels need the flags for that, so they show only with them. */
function progressOf(
    raw: SuRaw,
    tracked: ReadonlySet<SuEvidenceGroup>,
): { flagSets: Record<string, number[]>; counters: Record<string, number> } | undefined {
    const flags = raw.flags;
    if (!tracked.has('progress') || !flags || flags[SU_VISITED_WORLD_MAP_FLAG] !== 1) return undefined;
    const countSet = (ids: readonly number[]) => ids.filter(id => flags[id] === 1).length;
    const medals = tracked.has('medals') ? raw.medals : undefined;
    return {
        flagSets: { [SU_FLAG_SET]: [...flags], ...(medals?.here ? { [SU_MEDAL_SET]: medalBytes(medals.here) } : {}) },
        counters: {
            'countries-open': countSet(SU_OPEN_FLAGS),
            'towns-visited': countSet(SU_VISITED_FLAGS),
            ...(medals ? { [SU_SUN_MEDALS]: medals.sun, [SU_MOON_MEDALS]: medals.moon, ...countryMedalCounters(medals) } : {}),
            ...(medals && tracked.has('medal-levels') ? { [SU_SUN_LEVEL]: medalLevel(medals.sun), [SU_MOON_LEVEL]: medalLevel(medals.moon) } : {}),
            ...(raw.save && tracked.has('levels') ? levelCounters(raw.save.levels) : {}),
        },
    };
}

/* the levels as the Status page shows them, and the experience held in its whole hundreds */
function levelCounters(levels: SuLevels): Record<string, number> {
    return {
        ...Object.fromEntries(SU_LEVELS.map(l => [l.counter, levels[l.field]])),
        [SU_EXPERIENCE]: Math.trunc(levels.experience / EXPERIENCE_UNIT),
    };
}

/* each checked country's counts as its two counters (SU-16) */
function countryMedalCounters(medals: SuMedals): Record<string, number> {
    return Object.fromEntries(
        SU_COUNTRY_MEDALS.flatMap((c, i) => {
            const counts = medals.countries[i];
            /* readMedals makes one per checked country: a miss is a bug */
            if (!counts) throw new Error(`sonic-unleashed: no medal counts for ${c.key}`);
            return [
                [c.sun, counts.sun],
                [c.moon, counts.moon],
            ];
        }),
    );
}

/* the town map's layer (by day, by night) is the position's room: tools/town-maps.ts */
function positionOf(player: SuPlayer, form: SuForm | undefined): Position3D {
    const [x, y, z] = player.position;
    const room = form === 'night' ? SU_NIGHT_ROOM : form === 'day' ? SU_DAY_ROOM : undefined;
    return { x, y, z, headingDeg: headingOf(player.rotation), ...(room === undefined ? {} : { roomId: room }) };
}

export const suSource: GamePlugin = {
    gameId: SU_GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats', 'map_2d'],
    supportedBuildIds: new Map([[SU_DISC_BUILD, { region: 'Sonic Unleashed (disc, no title update)' }]]),
    executableHints: [],
    createSession: memory => ({
        poll: () => {
            const raw = readSuRaw(memory);
            return raw ? suState(raw, Date.now()) : null;
        },
        close: () => undefined,
    }),
};
