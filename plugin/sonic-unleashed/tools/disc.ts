/*
 * The player's Sonic Unleashed disc image: the Xbox 360's XDVDFS file system, and the Hedgehog
 * engine's .ar archives on it (XMemCompress-compressed). Written from the formats' published
 * descriptions; nothing here is read from the game until the player's own image is opened.
 */
import type { InputFile } from '@mabelguide/sdk';
import { isXmemCompressed, xmemDecompress } from './xmem.js';

const SECTOR_BYTES = 2048;
const VOLUME_SECTOR = 32;
const VOLUME_MAGIC = 'MICROSOFT*XBOX*MEDIA';
/* where the game's file system starts: XGD2 (this game's disc), XGD3, XGD1, a bare one */
const PARTITION_OFFSETS = [0xfd90000, 0x2080000, 0x18300000, 0];
const ATTR_DIRECTORY = 0x10;
const EMPTY_NODE = 0xffff;
const ENTRY_HEADER_BYTES = 14;

export interface DiscFile {
    readonly path: string;
    readonly offset: number;
    readonly size: number;
}

export interface SuDisc {
    readonly files: ReadonlyMap<string, DiscFile>;
    read(file: DiscFile): Uint8Array;
}

/** Bytes as text, one character a byte (the names and XML read here are ASCII). By loop: the
 * sandbox has no TextDecoder, and bounds a spread's arguments. */
export function latin1(bytes: Uint8Array): string {
    const parts: string[] = [];
    for (let i = 0; i < bytes.length; i++) parts.push(String.fromCharCode(bytes[i] ?? 0));
    return parts.join('');
}

function findPartition(image: InputFile): number | undefined {
    for (const offset of PARTITION_OFFSETS) {
        const at = offset + VOLUME_SECTOR * SECTOR_BYTES;
        if (at + VOLUME_MAGIC.length > image.size) continue;
        if (latin1(image.read(at, VOLUME_MAGIC.length)) === VOLUME_MAGIC) return offset;
    }
    return undefined;
}

/* a directory is a binary tree of entries, each pointing left and right in 4-byte units */
function readDirectory(
    image: InputFile,
    partition: number,
    dir: { sector: number; size: number },
    prefix: string,
    out: Map<string, DiscFile>,
): void {
    const buf = image.read(partition + dir.sector * SECTOR_BYTES, dir.size);
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const seen = new Set<number>();
    const pending = [0];
    while (pending.length) {
        const off = (pending.pop() ?? 0) * 4;
        if (seen.has(off) || off + ENTRY_HEADER_BYTES > buf.length) continue;
        seen.add(off);
        const left = view.getUint16(off, true);
        if (left === EMPTY_NODE) continue;
        const right = view.getUint16(off + 2, true);
        const sector = view.getUint32(off + 4, true);
        const size = view.getUint32(off + 8, true);
        const attributes = buf[off + 12] ?? 0;
        const nameLength = buf[off + 13] ?? 0;
        const name = latin1(buf.subarray(off + ENTRY_HEADER_BYTES, off + ENTRY_HEADER_BYTES + nameLength));
        if (left) pending.push(left);
        if (right) pending.push(right);
        const path = prefix + name;
        if (attributes & ATTR_DIRECTORY) {
            if (size) readDirectory(image, partition, { sector, size }, `${path}/`, out);
        } else out.set(path, { path, offset: partition + sector * SECTOR_BYTES, size });
    }
}

/** The image's file system, or undefined for a file that is no Xbox 360 disc image (another file
 * in the player's folder). */
export function findSuDisc(image: InputFile): SuDisc | undefined {
    const partition = findPartition(image);
    if (partition === undefined) return undefined;
    const volume = image.read(partition + VOLUME_SECTOR * SECTOR_BYTES, 28);
    const view = new DataView(volume.buffer, volume.byteOffset, volume.byteLength);
    const files = new Map<string, DiscFile>();
    readDirectory(image, partition, { sector: view.getUint32(20, true), size: view.getUint32(24, true) }, '', files);
    return { files, read: file => image.read(file.offset, file.size) };
}

/* .ar: a 16-byte header, then entries of (size, data size, data offset, 8 bytes, name) */
const AR_ENTRY_NAME_AT = 0x14;

let unpack = xmemDecompress;
/** Has the archives unpacked by something faster than xmem.ts: the painter's kernel (drawn/engine.ts), where it runs. */
export function unpackWith(faster: (bytes: Uint8Array) => Uint8Array): void {
    unpack = faster;
}

/** An .ar archive's files by name, decompressed first when it's XMemCompress. */
export function readArchive(bytes: Uint8Array): Map<string, Uint8Array> {
    const data = isXmemCompressed(bytes) ? unpack(bytes) : bytes;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length < 16 || view.getUint32(0, true) !== 0) throw new Error('not an .ar archive');
    const files = new Map<string, Uint8Array>();
    for (let p = view.getUint32(4, true); p < data.length; ) {
        if (p + AR_ENTRY_NAME_AT > data.length) throw new Error('.ar: an entry past the end');
        const entryBytes = view.getUint32(p, true);
        const dataBytes = view.getUint32(p + 4, true);
        const dataAt = p + view.getUint32(p + 8, true);
        let end = p + AR_ENTRY_NAME_AT;
        while (end < data.length && data[end] !== 0) end++;
        if (entryBytes === 0 || dataAt + dataBytes > data.length) throw new Error('.ar: an entry past the end');
        files.set(latin1(data.subarray(p + AR_ENTRY_NAME_AT, end)), data.subarray(dataAt, dataAt + dataBytes));
        p += entryBytes;
    }
    return files;
}

/**
 * The files of a split archive (`name.ar.00`, `.01`, …) on the disc, part by part until `enough`
 * says it has what it needs (each part is decompressed whole, and the later parts are big), or
 * every part when it never does.
 */
export function readSplitArchive(
    disc: SuDisc,
    name: string,
    enough: (files: ReadonlyMap<string, Uint8Array>) => boolean = () => false,
): Map<string, Uint8Array> {
    const all = new Map<string, Uint8Array>();
    for (let part = 0; ; part++) {
        const file = disc.files.get(`${name}.ar.${String(part).padStart(2, '0')}`);
        if (!file) break;
        for (const [n, bytes] of readArchive(disc.read(file))) all.set(n, bytes);
        if (enough(all)) break;
    }
    if (all.size === 0) throw new Error(`no ${name}.ar on the disc`);
    return all;
}

/* XEX2's header: its size (where the image starts) at 0x08, the optional headers' count at 0x14,
 * then (key, value) pairs from 0x18; the execution info (key 0x40006) holds the media id at +0
 * and the title id at +0xC */
const XEX_MAGIC = 0x58455832;
const XEX_EXECUTION_INFO = 0x40006;
const XEX_HEADER_MAX_BYTES = 0x10000;

/** The disc's executable's title and media ids, as a build id (`53450812.77A0CF1B`). */
export function discBuildId(disc: SuDisc): string | undefined {
    const xex = disc.files.get('default.xex');
    if (!xex) return undefined;
    if (xex.size < 0x18) return undefined;
    const start = disc.read({ ...xex, size: 0x18 });
    const startView = new DataView(start.buffer, start.byteOffset, start.byteLength);
    if (startView.getUint32(0) !== XEX_MAGIC) return undefined;
    const head = disc.read({ ...xex, size: Math.min(xex.size, startView.getUint32(8), XEX_HEADER_MAX_BYTES) });
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const count = view.getUint32(0x14);
    for (let i = 0; i < count && 0x18 + i * 8 + 8 <= head.length; i++) {
        if (view.getUint32(0x18 + i * 8) !== XEX_EXECUTION_INFO) continue;
        const at = view.getUint32(0x18 + i * 8 + 4);
        if (at + 0x10 > head.length) return undefined;
        const hex = (n: number) => n.toString(16).toUpperCase().padStart(8, '0');
        return `${hex(view.getUint32(at + 0xc))}.${hex(view.getUint32(at))}`;
    }
    return undefined;
}

export function openSuDisc(image: InputFile): SuDisc {
    const disc = findSuDisc(image);
    if (!disc) throw new Error('not an Xbox 360 disc image (no XDVDFS volume)');
    return disc;
}
