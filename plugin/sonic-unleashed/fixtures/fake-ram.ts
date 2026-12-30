import { Bytes } from '@mabelguide/sdk';
import type { GameMemory } from '@mabelguide/sdk/plugin';
import {
    SU_ACT as A,
    SU_CHAIN as C,
    SU_FLAGS as F,
    SU_GAME_DOCUMENT as G,
    SU_PLAYER as P,
    SU_SAVE as V,
    SU_STAGE_RECORDS as R,
    SU_SYMBOLS as S,
} from '../addresses.js';
import { SU_BOOL_FLAG_COUNT } from '../flags.js';
import { findStage } from '../places.js';
import { SU_DISC_BUILD } from '../source.js';

/* Hand-made guest memory for tests: the statics, the objects their chains reach and the fields
 * the pack reads, set as a test says, no game data. Big-endian, as the guest keeps them. */

/* where the hand-made objects sit: in the guest's heap, apart */
const APP_DOC = 0x40070000;
const APP_MEMBER = 0x40071000;
const GAME_PARAMETER = 0x42250000;
export const SAVE_DATA = 0x43e30000;
const STAGE_PARAMETER = 0x43e20000;
const GAME_DOC = 0x40100000;
const GAME_MEMBER = 0x42280000;
const STAGE_TEXT = 0x42290000;
const PLAYER_FIRST = 0x40080000;
const PLAYER_SECOND = 0x42300000;
const PLAYER_NODE = 0x42528580;
const FLAG_OBJECT = 0x40095bb0;
const FLAG_VECTOR = 0x4220a5e0;
/* the flags' records: most in one stretch of the heap, last first (so a read has to sort them),
 * the rest in a second stretch far from it, with nothing mapped between the two */
export const FLAG_RECORDS = 0x4012c000;
export const FLAG_RECORDS_FAR = 0x40300000;
const FLAG_RECORDS_NEAR_COUNT = 400;
const FLAG_RECORD_STRIDE = 0x40;
const FLAG_RECORD_FAR_STRIDE = 0x30;
/** Where the hand-made memory keeps flag `index`'s record. */
export const flagRecordAt = (index: number): number =>
    index < FLAG_RECORDS_NEAR_COUNT
        ? FLAG_RECORDS + (FLAG_RECORDS_NEAR_COUNT - 1 - index) * FLAG_RECORD_STRIDE
        : FLAG_RECORDS_FAR + (index - FLAG_RECORDS_NEAR_COUNT) * FLAG_RECORD_FAR_STRIDE;
/** The flag vector's entry for flag `index`. */
export const flagEntryAt = (index: number): number => FLAG_VECTOR + index * F.entryBytes;
export const FLAG_OBJECT_AT = FLAG_OBJECT;

/** The object each of FakeSu's `pointers` points at by default. */
export const POINTED_AT = {
    app: APP_DOC,
    member: APP_MEMBER,
    parameter: GAME_PARAMETER,
    save: SAVE_DATA,
    stageParameter: STAGE_PARAMETER,
    doc: GAME_DOC,
    docMember: GAME_MEMBER,
    text: STAGE_TEXT,
    player: PLAYER_FIRST,
    playerSecond: PLAYER_SECOND,
    node: PLAYER_NODE,
    flags: FLAG_OBJECT,
    flagBegin: FLAG_VECTOR,
} as const;

/** The save data's levels and experience when a test sets none: each a value of its own. */
export const DEFAULT_LEVELS = { combat: 11, strength: 7, life: 5, unleash: 4, shield: 2, speed: 9, ringEnergy: 6, experience: 2492 } as const;

export interface FakeSu {
    /** the stage name, or null for none: the empty string the title and World Map point at */
    stage?: string | null;
    /** the raw stage name bytes, for a wrong read */
    stageBytes?: Uint8Array;
    lives?: number;
    rings?: number;
    /** the save data's levels and experience, over DEFAULT_LEVELS */
    levels?: Partial<Record<keyof typeof DEFAULT_LEVELS, number>>;
    /** the World Map flag byte: 0 on the title, 1 from the World Map on */
    worldMapFlag?: number;
    /** the player node's rotation quaternion (x, y, z, w) and position */
    rotation?: readonly [number, number, number, number];
    position?: readonly [number, number, number];
    /** the player node's first word (its vtable) */
    nodeVtable?: number;
    /** the bool flags' values by position (the rest 0); none set by default, so the save hasn't
     * been to the World Map and the pack shows no progress */
    flags?: Readonly<Record<number, number>>;
    /** how many records the flag vector holds (its end word) */
    flagCount?: number;
    /** a record pointer to put in the flag vector at a position */
    flagRecords?: Readonly<Record<number, number>>;
    /** the save data's stage records, from the first: id, Moon Medal bits, Sun Medal bits (the
     * rest unused, 0) */
    /** records in slots from 0, or at the slot a fourth number names */
    stageRecords?: readonly (readonly [id: number, moon: number, sun: number, slot?: number])[];
    /** the id of the stage record the game writes to now (0 for none) */
    recordId?: number;
    /** an act's own time (f32 seconds), score words and which of them the HUD adds, and rings */
    act?: { time?: number; enemyScore?: number; trickScore?: number; scoreParts?: number; rings?: number };
    /** the player context's first word (its vtable): by default the form's of the stage */
    contextVtable?: number;
    /** a pointer word to put in place of one the chain holds */
    pointers?: Partial<
        Record<
            keyof typeof POINTED_AT,
            number
        >
    >;
}

/** A turn about the vertical axis by `deg` as a quaternion (x, y, z, w). */
export const yawQuaternion = (deg: number): [number, number, number, number] => {
    const half = (deg * Math.PI) / 360;
    return [0, Math.sin(half), 0, Math.cos(half)];
};

/** Guest memory as a map of address → byte, holding `values`. */
export function fakeSuRam(values: FakeSu = {}): Map<number, number> {
    const ram = new Map<number, number>();
    const word = (address: number, value: number) => {
        for (let i = 0; i < 4; i++) ram.set(address + i, (value >>> (24 - 8 * i)) & 0xff);
    };
    const p = values.pointers ?? {};
    word(S.applicationDocument, p.app ?? APP_DOC);
    word(APP_DOC + C.member, p.member ?? APP_MEMBER);
    word(APP_MEMBER + C.gameParameter, p.parameter ?? GAME_PARAMETER);
    word(GAME_PARAMETER + C.saveData, p.save ?? SAVE_DATA);
    word(GAME_PARAMETER + C.stageParameter, p.stageParameter ?? STAGE_PARAMETER);
    word(STAGE_PARAMETER + C.recordId, values.recordId ?? 0);
    for (let o = V.from; o < V.from + V.bytes; o++) ram.set(SAVE_DATA + o, 0);
    /* the stage records before the lives: every byte mapped, unused records 0 */
    for (let o = 0; o < R.count * R.bytes; o++) ram.set(SAVE_DATA + o, 0);
    (values.stageRecords ?? []).forEach(([id, moon, sun, slot], n) => {
        const i = slot ?? n;
        word(SAVE_DATA + i * R.bytes + R.id, id);
        word(SAVE_DATA + i * R.bytes + R.moonMedals, moon);
        word(SAVE_DATA + i * R.bytes + R.sunMedals, sun);
        /* the rest of a used record: what the game keeps there (a time, a rank), not medals */
        word(SAVE_DATA + i * R.bytes + 0xc, 0xffffffff);
        word(SAVE_DATA + i * R.bytes + 0x14, 5);
    });
    word(SAVE_DATA + V.lives, values.lives ?? 6);
    word(SAVE_DATA + V.rings, values.rings ?? 7919);
    for (const field of ['combat', 'strength', 'life', 'unleash', 'shield', 'speed', 'ringEnergy', 'experience'] as const)
        word(SAVE_DATA + V[field], values.levels?.[field] ?? DEFAULT_LEVELS[field]);
    ram.set(S.worldMapFlag, values.worldMapFlag ?? 1);
    word(G.static, p.doc ?? GAME_DOC);
    word(GAME_DOC + G.member, p.docMember ?? GAME_MEMBER);
    const stage = values.stage === undefined ? 'Town_EuropeanCity_Night' : values.stage;
    putAct(values, word);
    word(GAME_MEMBER + G.stageName, p.text ?? STAGE_TEXT);
    const text = values.stageBytes ?? new TextEncoder().encode(`${stage ?? ''}\0`);
    text.forEach((b, i) => ram.set(STAGE_TEXT + i, b));
    /* the rest of the text's 48 bytes: what follows it in the heap */
    for (let i = text.length; i < 48; i++) ram.set(STAGE_TEXT + i, 0xcd);
    word(P.static, p.player ?? PLAYER_FIRST);
    word(PLAYER_FIRST + P.steps[0], p.playerSecond ?? PLAYER_SECOND);
    word(PLAYER_SECOND + P.steps[1], p.node ?? PLAYER_NODE);
    word(PLAYER_NODE, values.nodeVtable ?? P.vtable);
    const floats = [...(values.rotation ?? yawQuaternion(120)), ...(values.position ?? [10, 2.5, -30])];
    const f = new DataView(new ArrayBuffer(4));
    floats.forEach((v, i) => {
        f.setFloat32(0, v);
        word(PLAYER_NODE + P.transform + i * 4, f.getUint32(0));
    });
    putFlags(ram, values, word);
    return ram;
}

/* what an act's HUD counts: the time and score in the game document's member, the rings in the
 * player's context (the player chain's second object), each form's word there with a value of its
 * own, so a read of the other form's shows */
function putAct(values: FakeSu, word: (address: number, value: number) => void) {
    const act = values.act ?? {};
    const night = (values.stage ? findStage(values.stage)?.form : undefined) === 'night';
    const f = new DataView(new ArrayBuffer(4));
    f.setFloat32(0, act.time ?? 0);
    for (let o = A.time; o < A.scoreParts + 4; o += 4) word(GAME_MEMBER + o, 0xcdcdcdcd);
    word(GAME_MEMBER + A.time, f.getUint32(0));
    word(GAME_MEMBER + A.enemyScore, act.enemyScore ?? 0);
    word(GAME_MEMBER + A.trickScore, act.trickScore ?? 0);
    word(GAME_MEMBER + A.scoreParts, act.scoreParts ?? 0xff);
    word(PLAYER_SECOND, values.contextVtable ?? A.context[night ? 'night' : 'day'].vtable);
    word(PLAYER_SECOND + A.context.day.rings, night ? 0xcdcdcdcd : (act.rings ?? 0));
    word(PLAYER_SECOND + A.context.night.rings, night ? (act.rings ?? 0) : 0xcdcdcdcd);
}

/* the flag object, its vector of records and each record: the heap between a stretch's records
 * is mapped (filler), as the game's is */
function putFlags(ram: Map<number, number>, values: FakeSu, word: (address: number, value: number) => void) {
    const p = values.pointers ?? {};
    word(F.static, p.flags ?? FLAG_OBJECT);
    const begin = p.flagBegin ?? FLAG_VECTOR;
    word(FLAG_OBJECT + F.boolBegin, begin);
    word(FLAG_OBJECT + F.boolEnd, begin + (values.flagCount ?? SU_BOOL_FLAG_COUNT) * F.entryBytes);
    for (let a = FLAG_RECORDS; a < FLAG_RECORDS + FLAG_RECORDS_NEAR_COUNT * FLAG_RECORD_STRIDE; a++) ram.set(a, 0xcd);
    for (let a = FLAG_RECORDS_FAR; a < flagRecordAt(SU_BOOL_FLAG_COUNT); a++) ram.set(a, 0xcd);
    for (let i = 0; i < SU_BOOL_FLAG_COUNT; i++) {
        word(flagEntryAt(i), values.flagRecords?.[i] ?? flagRecordAt(i));
        word(flagEntryAt(i) + 4, 0x4012c9b0);
        word(flagRecordAt(i), 2);
        word(flagRecordAt(i) + 4, (values.flags?.[i] ?? 0) << 24);
    }
}

/** A GameMemory over `ram`, as the core hands a plugin the Xbox 360's guest: a read of any byte
 * the map doesn't hold is null. */
export function fakeSuMemory(ram: Map<number, number>, logged: string[] = []): GameMemory {
    const isValidRange = (address: bigint, length: number) => {
        for (let i = 0; i < length; i++) if (!ram.has(Number(address) + i)) return false;
        return true;
    };
    return {
        buildId: SU_DISC_BUILD,
        commandLine: [],
        moduleBase: 0n,
        isValidRange,
        read: (address, length) => {
            if (!isValidRange(address, length)) return null;
            return new Bytes(Uint8Array.from({ length }, (_, i) => ram.get(Number(address) + i) ?? 0));
        },
        resolveSymbol: () => null,
        refreshMappings: () => {},
        log: message => {
            logged.push(message);
        },
    };
}
