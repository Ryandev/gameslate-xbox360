import type { GameState, Position3D } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import {
    GUEST_VIEWS,
    STAGE_NAME_CHUNK_BYTES,
    STAGE_NAME_MAX_BYTES,
    SU_CHAIN as C,
    SU_GAME_DOCUMENT as G,
    SU_PLAYER as P,
    SU_SAVE as V,
    SU_SYMBOLS as S,
} from './addresses.js';
import { SU_TRACKED, type SuEvidenceGroup } from './evidence.js';
import { findStage, SU_DAY_ROOM, SU_ELSEWHERE, SU_NIGHT_ROOM, SU_TITLE, SU_WORLD_MAP, type SuForm, type SuStageKind } from './places.js';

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
    /** the save data's lives and rings, or null while the game hasn't made it yet */
    readonly save: { readonly lives: number; readonly rings: number } | null;
    /** false on the title's start screen and notices, true from its Continue menu on */
    readonly pastTitle: boolean;
    /** the player's node: rotation quaternion and position, or null while the game hasn't made
     * it or the chain reads wrong (said in the plugin's log); read only in a town (the maps are
     * the towns') while the position is tracked, undefined elsewhere */
    readonly player?: SuPlayer | null;
}

export interface SuPlayer {
    readonly rotation: readonly [x: number, y: number, z: number, w: number];
    readonly position: readonly [x: number, y: number, z: number];
}

const hex = (n: number) => `0x${n.toString(16)}`;
const onGuestHeap = (value: number) => GUEST_VIEWS.some(([start, end]) => value >= start && value < end);

/** A pointer the game holds: 0 when the game hasn't made the object, a heap address otherwise;
 * anything else is a wrong read and throws, naming the pointer. */
function pointerAt(memory: GameMemory, address: number, name: string): number | null | undefined {
    const bytes = memory.read(BigInt(address), 4);
    if (!bytes) return undefined;
    const value = bytes.readUInt32BE(0);
    if (value === 0) return null;
    if (!onGuestHeap(value))
        throw new Error(`sonic-unleashed: ${name} ${hex(value)} isn't a guest heap address`);
    return value;
}

/** The pointers a chain of objects holds, from a static through each step's field: the last
 * object's address, null while the game hasn't made one of them (0), undefined while memory
 * can't be read. */
function follow(
    memory: GameMemory,
    from: number,
    steps: readonly (readonly [offset: number, name: string])[],
): number | null | undefined {
    let at: number | null | undefined = from;
    for (const [offset, name] of steps) {
        at = pointerAt(memory, at + offset, name);
        if (at === null || at === undefined) return at;
    }
    return at;
}

/* undefined: memory can't be read now */
function readStage(memory: GameMemory): Pick<SuRaw, 'stage' | 'stageMade'> | undefined {
    const text = follow(memory, G.static, [
        [0, 'the game document'],
        [G.member, "the game document's member"],
        [G.stageName, 'the stage name'],
    ]);
    if (text === undefined) return undefined;
    if (text === null) return { stage: null, stageMade: false };
    let name = '';
    let end = -1;
    for (let at = 0; end < 0 && at < STAGE_NAME_MAX_BYTES; at += STAGE_NAME_CHUNK_BYTES) {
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

function readSave(memory: GameMemory): SuRaw['save'] | undefined {
    const save = follow(memory, S.applicationDocument, [
        [0, 'the application document'],
        [C.member, "the application document's member"],
        [C.gameParameter, 'the game parameter'],
        [C.saveData, 'the save data'],
    ]);
    if (save === null || save === undefined) return save;
    const block = memory.read(BigInt(save + V.from), V.bytes);
    if (!block) return undefined;
    /* signed, as the game's code reads them (#2, README Verification): it compares both with
     * cmpw and prints the rings with "%d" */
    return {
        lives: block.readInt32BE(V.lives - V.from),
        rings: block.readInt32BE(V.rings - V.from),
    };
}

type PlayerRead =
    | { readonly kind: 'node'; readonly player: SuPlayer }
    | { readonly kind: 'none' }
    | { readonly kind: 'wrong'; readonly problem: string }
    | { readonly kind: 'unreadable' };

function readPlayer(memory: GameMemory): PlayerRead {
    let at: number = P.static;
    for (const [offset, name] of [
        [0, "the player chain's first object"],
        [P.steps[0], "the player chain's second object"],
        [P.steps[1], "the player's node"],
    ] as const) {
        const bytes = memory.read(BigInt(at + offset), 4);
        if (!bytes) return { kind: 'unreadable' };
        const value = bytes.readUInt32BE(0);
        if (value === 0) return { kind: 'none' };
        if (!onGuestHeap(value)) return { kind: 'wrong', problem: `${name} ${hex(value)} isn't a guest heap address` };
        at = value;
    }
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

/** One read of what the pack decodes, or null while memory can't be read. The values change a
 * few times a minute at most and each is one aligned word, so no seqlock: a read across a change
 * shows the new place a poll before its values, or the other way round. */
export function readSuRaw(memory: GameMemory, tracked: ReadonlySet<SuEvidenceGroup> = SU_TRACKED): SuRaw | null {
    const stage = readStage(memory);
    const save = readSave(memory);
    const flag = memory.read(BigInt(S.worldMapFlag), 1);
    if (stage === undefined || save === undefined || !flag) return null;
    const raw = { ...stage, save, pastTitle: worldMapFlag(flag.readUInt8(0)) };
    if (!tracked.has('position') || !stage.stage || findStage(stage.stage)?.kind !== 'town') return raw;
    const read = readPlayer(memory);
    switch (read.kind) {
        case 'node':
            return { ...raw, player: read.player };
        case 'none':
            return { ...raw, player: null };
        case 'wrong':
            /* the chain is checked in Spagonia only: a wrong read costs the position alone, never
             * the place and counters (fail-loud.md's one-field rule), and the log says why */
            memory.log?.(`sonic-unleashed: no position: ${read.problem}`);
            return { ...raw, player: null };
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
 * only the lives in an action stage (its HUD shows the save's lives but counts its own rings);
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
    if (raw.stage === null) return { ...base, phase: 'menu', locationId: offStage };
    const stage = findStage(raw.stage);
    if (!stage) return { ...base, phase: 'in_stage', locationId: SU_ELSEWHERE.id };
    const counters = stageCounters(raw.save, stage.kind, tracked);
    const position = tracked.has('position') && raw.player ? positionOf(raw.player, stage.form) : null;
    return {
        ...base,
        position,
        phase: 'in_stage',
        locationId: stage.place.id,
        ...(tracked.has('form') && stage.form ? { variant: stage.form } : {}),
        counters,
    };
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
