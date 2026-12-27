/*
 * The pieces a stage's look is made of, straight from the player's disc: its terrain packs, and
 * the archives its pictures are shared out over. A stage's pack is an archive of archives: tg-<n>.ar
 * (some models and where they stand) and gia-<n>.ar (the light baked on them, in shared pictures).
 * The archives stay unpacked in the kernel, where the painter reads them; only names and small files come out.
 */
import { type SuDisc, latin1, readArchive } from '../disc.js';
import { isXmemCompressed } from '../xmem.js';
import type { Engine } from './engine.js';

/** A file inside an archive: where the kernel has it, and its bytes. */
export interface Held {
    readonly at: number;
    readonly bytes: Uint8Array;
}

/** The archives a stage's pictures and materials may be in, the stage's own first. */
export function sharedArchives(stage: string, country: string): string[] {
    const town = stage.startsWith('Town_');
    const form = stage.startsWith('ActN_') ? 'N' : 'D';
    return town
        ? [stage, `CmnTown_${stage.replace(/^Town_|_Night$/g, '')}`, `Cmn${country}`]
        : [stage, `CmnAct${form}_Terrain_${country}`, `CmnAct_${country}`, `Cmn${country}`];
}

/** An archive's bytes, unpacked, in the kernel: at `to`, or in room of its own. */
export function placeArchive(engine: Engine, packed: Uint8Array, to?: number): { at: number; size: number } {
    const small = isXmemCompressed(packed);
    const size = small ? engine.unpackedSize(packed) : packed.length;
    const at = to ?? engine.alloc('an archive', size);
    if (small) engine.unpack(packed, at, size);
    else engine.write(at, packed);
    return { at, size };
}

/** An archive's files, its bytes left in the kernel at `to` or, with no place given, in room of its own. */
export function holdArchive(engine: Engine, packed: Uint8Array, to?: number): Map<string, Held> {
    const { at, size } = placeArchive(engine, packed, to);
    const all = engine.read(at, size);
    return new Map([...readArchive(all)].map(([name, bytes]) => [name, { at: at + bytes.byteOffset - all.byteOffset, bytes }]));
}

/** What a stage's look is read from: its small files' bytes, and where in the kernel each picture is. */
export interface SharedFiles {
    readonly small: ReadonlyMap<string, Uint8Array>;
    readonly pictures: ReadonlyMap<string, { readonly at: number; readonly size: number }>;
}
export function sharedFiles(engine: Engine, disc: SuDisc, stage: string, country: string): SharedFiles {
    const small = new Map<string, Uint8Array>();
    const pictures = new Map<string, { at: number; size: number }>();
    for (const name of sharedArchives(stage, country))
        for (let part = 0; ; part++) {
            const file = disc.files.get(`${name}.ar.${String(part).padStart(2, '0')}`);
            /* the last part; and not every country has each archive */
            if (!file) break;
            for (const [inner, { at, bytes }] of holdArchive(engine, disc.read(file))) {
                if (inner.endsWith('.dds')) {
                    if (!pictures.has(inner)) pictures.set(inner, { at, size: bytes.length });
                    /* a copy, or it would keep the whole archive's */
                } else if (/\.(material|texset|texture)$/.test(inner) && !small.has(inner)) small.set(inner, bytes.slice());
            }
        }
    return { small, pictures };
}

/** One of a pack's inner archives, read off the disc when it's asked for: the biggest packs are past what a sandbox may read at once. */
export interface Packed {
    readonly name: string;
    readonly read: () => Uint8Array;
    /** its first bytes */
    readonly head: (bytes: number) => Uint8Array;
}

const NAME_AT = 20;
const NAME_MOST = 64;
/** Where the disc has a stage's terrain. */
export const terrainPath = (stage: string): string => `Packed/${stage}/Stage.pfd`;

/** A stage's terrain pack: an archive that isn't packed itself, each of whose entries is an archive that is. */
export function terrainPack(disc: SuDisc, stage: string): Packed[] {
    const path = terrainPath(stage);
    const file = disc.files.get(path);
    if (!file) throw new Error(`no ${path} on the disc`);
    const part = (at: number, size: number): Uint8Array => disc.read({ path, offset: file.offset + at, size: Math.min(size, file.size - at) });
    const words = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const packs: Packed[] = [];
    for (let at = words(part(0, 16)).getUint32(4, true); at < file.size; ) {
        const head = part(at, NAME_AT + NAME_MOST);
        const view = words(head);
        const entry = view.getUint32(0, true);
        /* a disc image may be a copy with holes, whose missing parts read as zeros */
        if (entry === 0) throw new Error(`${path}: no entry at ${at}: is it in this copy of the disc?`);
        const end = head.indexOf(0, NAME_AT);
        if (end < 0) throw new Error(`${path}: a name past ${NAME_MOST} letters`);
        const [from, size] = [at + view.getUint32(8, true), view.getUint32(4, true)];
        packs.push({ name: latin1(head.subarray(NAME_AT, end)), read: () => part(from, size), head: n => part(from, Math.min(n, size)) });
        at += entry;
    }
    if (!packs.length) throw new Error(`${path} holds nothing: is it in this copy of the disc?`);
    return packs;
}
