import type { GameState } from '@gameslate/sdk';
import type { GameMemory, GamePlugin } from '@gameslate/sdk/plugin';
import {
    GUEST_VIEWS,
    STAGE_NAME_CHUNK_BYTES,
    STAGE_NAME_MAX_BYTES,
    SU_CHAIN as C,
    SU_GAME_DOCUMENT as G,
    SU_SAVE as V,
    SU_SYMBOLS as S,
} from './addresses.js';
import { SU_TRACKED, type SuEvidenceGroup } from './evidence.js';
import { findStage, SU_ELSEWHERE, SU_TITLE, SU_WORLD_MAP, type SuStageKind } from './places.js';

export const SU_GAME_ID = 'sonic-unleashed';
/** The disc: its default.xex's title id and media id, as the core reads them. */
export const SU_DISC_BUILD = '53450812.77A0CF1B';

/* what the save data's counters can hold: the World Map draws lives in two digits, rings in six,
 * and the medal levels from 1 (the title's blank save); the levels' top is a bound with room (two
 * digits), not a cap a run has shown (the finished save holds 7) */
const MAX_LIVES = 99;
const MAX_RINGS = 999_999;
const MIN_LEVEL = 1;
const MAX_LEVEL = 99;
/* a stage name is a file name the game loads: letters, digits and underscores */
const STAGE_NAME = /^[A-Za-z0-9_]+$/;

export interface SuRaw {
    /** the stage name the game document holds, or null on the title and the World Map (an
     * empty name) and while the name isn't made */
    readonly stage: string | null;
    /** false while a pointer on the way to the stage name is 0 (never seen: read as loading) */
    readonly stageMade: boolean;
    /** the save data's lives, rings and Sun level, or null while the game hasn't made it yet */
    readonly save: { readonly lives: number; readonly rings: number; readonly sunLevel: number } | null;
    /** false on the title's start screen and notices, true from its Continue menu on */
    readonly pastTitle: boolean;
}

const hex = (n: number) => `0x${n.toString(16)}`;

/** A pointer the game holds: 0 when the game hasn't made the object, a heap address otherwise;
 * anything else is a wrong read and throws, naming the pointer. */
function pointerAt(memory: GameMemory, address: number, name: string): number | null | undefined {
    const bytes = memory.read(BigInt(address), 4);
    if (!bytes) return undefined;
    const value = bytes.readUInt32BE(0);
    if (value === 0) return null;
    if (!GUEST_VIEWS.some(([start, end]) => value >= start && value < end))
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
    return {
        lives: block.readUInt32BE(V.lives - V.from),
        rings: block.readUInt32BE(V.rings - V.from),
        sunLevel: block.readUInt32BE(V.sunLevel - V.from),
    };
}

/* the flag is a C++ bool: anything but 0 or 1 is a wrong read */
function worldMapFlag(value: number): boolean {
    if (value > 1) throw new Error(`sonic-unleashed: the World Map flag ${value} isn't 0 or 1`);
    return value === 1;
}

/** One read of what the pack decodes, or null while memory can't be read. The values change a
 * few times a minute at most and each is one aligned word, so no seqlock: a read across a change
 * shows the new place a poll before its values, or the other way round. */
export function readSuRaw(memory: GameMemory): SuRaw | null {
    const stage = readStage(memory);
    const save = readSave(memory);
    const flag = memory.read(BigInt(S.worldMapFlag), 1);
    if (stage === undefined || save === undefined || !flag) return null;
    return { ...stage, save, pastTitle: worldMapFlag(flag.readUInt8(0)) };
}

/** A field read within the range the game holds it in, or a throw naming the field. */
function bounded(name: string, value: number, min: number, max: number): number {
    if (value < min || value > max)
        throw new Error(`sonic-unleashed: ${name} ${value} is outside ${min}..${max}`);
    return value;
}

function saveCounters(
    save: NonNullable<SuRaw['save']>,
    tracked: ReadonlySet<SuEvidenceGroup>,
): Record<string, number> {
    const out: Record<string, number> = {};
    if (tracked.has('lives')) out['lives'] = bounded('lives', save.lives, 0, MAX_LIVES);
    if (tracked.has('rings')) out['rings'] = bounded('rings', save.rings, 0, MAX_RINGS);
    if (tracked.has('sunLevel'))
        out['sunLevel'] = bounded('the Sun level', save.sunLevel, MIN_LEVEL, MAX_LEVEL);
    return out;
}

/* a town's HUD shows the save's lives, rings and levels; an action stage's shows the save's lives
 * (a Restart takes one from the save, README Verification) but counts its own rings */
function stageCounters(
    save: NonNullable<SuRaw['save']>,
    kind: SuStageKind,
    tracked: ReadonlySet<SuEvidenceGroup>,
): Record<string, number> {
    if (kind === 'town') return saveCounters(save, tracked);
    return tracked.has('lives') ? { lives: bounded('lives', save.lives, 0, MAX_LIVES) } : {};
}

/** The state for one read: the groups `tracked` leaves out aren't in it (unknown, not 0). Off a
 * stage (the title, the World Map) the save data may still be the title's blank one, so its
 * values show only in a town a run has named, where a save is always loaded and the HUD showed
 * them, and of them only the lives in an action stage a run has named (its HUD shows the save's
 * lives); in a stage no run has named (an action stage's HUD counts its own rings) they're left
 * out. */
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
    return {
        ...base,
        phase: 'in_stage',
        locationId: stage.place.id,
        ...(tracked.has('form') ? { variant: stage.form } : {}),
        counters,
    };
}

export const suSource: GamePlugin = {
    gameId: SU_GAME_ID,
    stateSchemaVersion: 2,
    capabilities: ['location', 'stats'],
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
