import { Bytes } from '@gameslate/sdk';
import type { GameMemory } from '@gameslate/sdk/plugin';
import {
    SU_CHAIN as C,
    SU_GAME_DOCUMENT as G,
    SU_PLAYER as P,
    SU_SAVE as V,
    SU_SYMBOLS as S,
} from '../addresses.js';
import { SU_DISC_BUILD } from '../source.js';

/* Hand-made guest memory for tests: the statics, the objects their chains reach and the fields
 * the pack reads, set as a test says, no game data. Big-endian, as the guest keeps them. */

/* where the hand-made objects sit: in the guest's heap, apart */
const APP_DOC = 0x40070000;
const APP_MEMBER = 0x40071000;
const GAME_PARAMETER = 0x42250000;
export const SAVE_DATA = 0x43e30000;
const GAME_DOC = 0x40100000;
const GAME_MEMBER = 0x42280000;
const STAGE_TEXT = 0x42290000;
const PLAYER_FIRST = 0x40080000;
const PLAYER_SECOND = 0x42300000;
const PLAYER_NODE = 0x42528580;
/* the save data's word the game's debug table names EvilLevelAttack */
const SU_STRENGTH_LEVEL = 0x85bc;

export interface FakeSu {
    /** the stage name, or null for none: the empty string the title and World Map point at */
    stage?: string | null;
    /** the raw stage name bytes, for a wrong read */
    stageBytes?: Uint8Array;
    lives?: number;
    rings?: number;
    /** the save data's 0x85BC, the Werehog's Strength level, which the pack doesn't read */
    strengthLevel?: number;
    /** the World Map flag byte: 0 on the title, 1 from the World Map on */
    worldMapFlag?: number;
    /** the player node's rotation quaternion (x, y, z, w) and position */
    rotation?: readonly [number, number, number, number];
    position?: readonly [number, number, number];
    /** the player node's first word (its vtable) */
    nodeVtable?: number;
    /** a pointer word to put in place of one the chain holds */
    pointers?: Partial<
        Record<'app' | 'member' | 'parameter' | 'save' | 'doc' | 'docMember' | 'text' | 'player' | 'playerSecond' | 'node', number>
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
    for (let o = V.from; o < V.from + V.bytes; o++) ram.set(SAVE_DATA + o, 0);
    word(SAVE_DATA + V.lives, values.lives ?? 6);
    word(SAVE_DATA + V.rings, values.rings ?? 7919);
    /* the word past the rings the pack once read as the Sun level: a value it must not show */
    word(SAVE_DATA + SU_STRENGTH_LEVEL, values.strengthLevel ?? 7);
    ram.set(S.worldMapFlag, values.worldMapFlag ?? 1);
    word(G.static, p.doc ?? GAME_DOC);
    word(GAME_DOC + G.member, p.docMember ?? GAME_MEMBER);
    const stage = values.stage === undefined ? 'Town_EuropeanCity_Night' : values.stage;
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
    return ram;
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
