import type { InputFile } from '@mabelguide/sdk';

/* Hand-made Xbox 360 disc images for tests: an XDVDFS volume holding the files a test names, the
 * Hedgehog .ar archives and XML they hold, written by the test. No game data. */

const SECTOR = 2048;
const VOLUME_SECTOR = 32;
/* where the XGD2 discs this game ships on start their game file system */
export const XGD2_PARTITION = 0xfd90000;

const ascii = (text: string) => Uint8Array.from(text, c => c.charCodeAt(0));

/** An InputFile of `size` bytes, zero but where `parts` put their bytes (a 7 GB image costs only its parts). */
export function sparseFile(name: string, size: number, parts: ReadonlyArray<{ at: number; bytes: Uint8Array }>): InputFile {
    return {
        name,
        size,
        read(offset: number, length: number) {
            if (offset < 0 || offset + length > size) throw new Error(`read past the end: ${offset}+${length}`);
            const out = new Uint8Array(length);
            for (const { at, bytes } of parts) {
                const from = Math.max(at, offset);
                const to = Math.min(at + bytes.length, offset + length);
                if (from < to) out.set(bytes.subarray(from - at, to - at), from - offset);
            }
            return out;
        },
    };
}

interface Folder {
    [name: string]: Uint8Array | Folder;
}

/* `a/b.bin` puts b.bin in the folder a; `empty/` makes an empty folder */
function toFolders(files: Record<string, Uint8Array>): Folder {
    const root: Folder = {};
    for (const [path, bytes] of Object.entries(files)) {
        const parts = path.split('/');
        const last = parts.pop() ?? '';
        let at = root;
        for (const part of parts) {
            const next = at[part];
            if (next instanceof Uint8Array) throw new Error(`${part} is a file`);
            at = next ?? (at[part] = {});
        }
        if (last !== '') at[last] = bytes;
    }
    return root;
}

/** An XDVDFS image holding `files` (paths with `/` in folders), each directory laid out as the
 * format does: a binary search tree whose root is the first entry, children by left and right
 * pointers in 4-byte units. An empty folder is a sector of 0xFF (its first entry an empty node). */
export function xdvdfsImage(files: Record<string, Uint8Array>, partition = 0, name = 'su.iso'): InputFile {
    let next = VOLUME_SECTOR + 1;
    const parts: Array<{ at: number; bytes: Uint8Array }> = [];
    const place = (bytes: Uint8Array) => {
        const sector = next;
        next += Math.max(1, Math.ceil(bytes.length / SECTOR));
        parts.push({ at: partition + sector * SECTOR, bytes });
        return sector;
    };
    const writeFolder = (folder: Folder): { sector: number; size: number } => {
        const names = Object.keys(folder).sort();
        if (names.length === 0) return { sector: place(new Uint8Array(SECTOR).fill(0xff)), size: SECTOR };
        const children = names.map(n => {
            const v = folder[n] ?? new Uint8Array();
            if (v instanceof Uint8Array) return { name: n, sector: place(v), size: v.length, attributes: 0x20 };
            const d = writeFolder(v);
            return { name: n, ...d, attributes: 0x10 };
        });
        /* pre-order over the sorted names: the middle first, then its left half, then its right */
        interface TreeNode {
            index: number;
            left: number | null;
            right: number | null;
        }
        const order: TreeNode[] = [];
        const build = (lo: number, hi: number): number | null => {
            if (lo > hi) return null;
            const mid = (lo + hi) >> 1;
            const node: TreeNode = { index: mid, left: null, right: null };
            order.push(node);
            node.left = build(lo, mid - 1);
            node.right = build(mid + 1, hi);
            return mid;
        };
        build(0, names.length - 1);
        const entryBytes = (i: number) => Math.ceil((14 + (names[i] ?? '').length) / 4) * 4;
        const offsetOf = new Map<number, number>();
        let size = 0;
        for (const node of order) {
            offsetOf.set(node.index, size);
            size += entryBytes(node.index);
        }
        const dir = new Uint8Array(size);
        const view = new DataView(dir.buffer);
        for (const node of order) {
            const at = offsetOf.get(node.index) ?? 0;
            const child = children[node.index];
            if (!child) throw new Error('no child');
            view.setUint16(at, node.left === null ? 0 : (offsetOf.get(node.left) ?? 0) / 4, true);
            view.setUint16(at + 2, node.right === null ? 0 : (offsetOf.get(node.right) ?? 0) / 4, true);
            view.setUint32(at + 4, child.sector, true);
            view.setUint32(at + 8, child.size, true);
            dir[at + 12] = child.attributes;
            dir[at + 13] = child.name.length;
            dir.set(ascii(child.name), at + 14);
        }
        return { sector: place(dir), size };
    };
    const root = writeFolder(toFolders(files));
    const volume = new Uint8Array(SECTOR);
    volume.set(ascii('MICROSOFT*XBOX*MEDIA'));
    const vv = new DataView(volume.buffer);
    vv.setUint32(20, root.sector, true);
    vv.setUint32(24, root.size, true);
    parts.push({ at: partition + VOLUME_SECTOR * SECTOR, bytes: volume });
    return sparseFile(name, partition + next * SECTOR, parts);
}

/** `payload` as XMemCompress holds it, in one LZX stored (uncompressed) block, as the disc's
 * archives come (they're compressed there; this is the simplest valid stream), with the 0x00
 * the disc's files end their block with. */
export function xmemStored(payload: Uint8Array): Uint8Array {
    if (payload.length > 0x8000) throw new Error('one frame holds 0x8000 bytes');
    /* the E8 bit (0), block type 3, the 24-bit size, padded to the next 16-bit word */
    const bits = (((3 << 24) | payload.length) << 4) >>> 0;
    const words = [bits >>> 16, bits & 0xffff];
    const lzx = [...words.flatMap(w => [w & 0xff, w >> 8]), 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, ...payload, ...(payload.length % 2 ? [0] : [])];
    const frame = [0xff, payload.length >> 8, payload.length & 0xff, lzx.length >> 8, lzx.length & 0xff, ...lzx];
    const out = new Uint8Array(0x30 + 4 + frame.length + 1);
    const v = new DataView(out.buffer);
    v.setUint32(0, 0x0ff512ee);
    v.setUint32(0x10, 0x8000);
    v.setBigUint64(0x18, BigInt(payload.length));
    v.setUint32(0x30, frame.length + 1);
    out.set(frame, 0x34);
    return out;
}

/** A Hedgehog .ar archive (uncompressed) holding `files`. */
export function arArchive(files: Record<string, Uint8Array | string>): Uint8Array {
    const chunks: Uint8Array[] = [];
    const header = new Uint8Array(16);
    const hv = new DataView(header.buffer);
    hv.setUint32(4, 0x10, true);
    hv.setUint32(8, 0x14, true);
    hv.setUint32(12, 0x40, true);
    chunks.push(header);
    for (const [name, content] of Object.entries(files)) {
        const data = typeof content === 'string' ? ascii(content) : content;
        const nameAt = 0x14;
        const dataAt = Math.ceil((nameAt + name.length + 1) / 0x40) * 0x40;
        const entry = new Uint8Array(dataAt + data.length);
        const v = new DataView(entry.buffer);
        v.setUint32(0, entry.length, true);
        v.setUint32(4, data.length, true);
        v.setUint32(8, dataAt, true);
        entry.set(ascii(name), nameAt);
        entry.set(data, dataAt);
        chunks.push(entry);
    }
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) {
        out.set(c, at);
        at += c.length;
    }
    return out;
}

/** A default.xex's header naming a title id and media id (in its execution info, past 0x1000 as on
 * the game's disc, so a reader must take the header's own size). */
export function xexHeader(titleId: number, mediaId: number): Uint8Array {
    const size = 0x3000;
    const execAt = 0x2278;
    const out = new Uint8Array(size + 0x100);
    const v = new DataView(out.buffer);
    v.setUint32(0, 0x58455832);
    v.setUint32(8, size);
    v.setUint32(0x14, 2);
    v.setUint32(0x18, 0x000002ff);
    v.setUint32(0x1c, 0x215c);
    v.setUint32(0x20, 0x00040006);
    v.setUint32(0x24, execAt);
    v.setUint32(execAt, mediaId);
    v.setUint32(execAt + 0xc, titleId);
    return out;
}

/** A navigation mesh's XML: its vertices and faces (three vertex indices each). */
export function navMeshXml(vertices: ReadonlyArray<readonly [number, number, number]>, faces: ReadonlyArray<readonly [number, number, number]>): string {
    const vs = vertices.map(([x, y, z]) => `<Vertex>\n<x>${x}</x>\n<y>${y}</y>\n<z>${z}</z>\n</Vertex>`).join('\n');
    const fs = faces.flat().map(i => `<VertexIndex>${i}</VertexIndex>`).join('\n');
    return `<?xml version="1.0" ?>\n<Parent>\n<DataSize>\n<VertsNum>${vertices.length}</VertsNum>\n<FacesNum>${faces.length}</FacesNum>\n</DataSize>\n<TagVertex>\n${vs}\n</TagVertex>\n<TagVertexIndex>\n${fs}\n</TagVertexIndex>\n</Parent>\n`;
}

/** A stage's Stage.stg.xml: its navigation mesh and the set files it loads. */
export function stageXml(navMesh: string, sets: readonly string[]): string {
    return `<?xml version="1.0" ?>\n<Stage>\n<NavigationMesh>\n<Name>${navMesh}</Name>\n</NavigationMesh>\n<SetData>\n${sets.map(s => `<Layer><FileName>${s}</FileName></Layer>`).join('\n')}\n</SetData>\n</Stage>\n`;
}

/** A set file placing objects: each its type, index and position. */
export function setXml(objects: ReadonlyArray<{ type: string; index?: number; at: readonly [number, number, number] }>): string {
    const body = objects
        .map(
            o =>
                `  <${o.type}>\n${o.index === undefined ? '' : `    <Index>${o.index}</Index>\n`}    <Position>\n      <x>${o.at[0]}</x>\n      <y>${o.at[1]}</y>\n      <z>${o.at[2]}</z>\n    </Position>\n    <Rotation>\n      <x>0</x>\n      <y>0</y>\n      <z>0</z>\n      <w>1</w>\n    </Rotation>\n  </${o.type}>`,
        )
        .join('\n');
    return `<?xml version="1.0" ?>\n<SetObject>\n${body}\n</SetObject>\n`;
}

type Xyz = readonly [number, number, number];

/** A path's knot: the point, and its handles (the point itself when not given, a corner). */
export interface FakeKnot {
    readonly at: Xyz;
    readonly in?: Xyz;
    readonly out?: Xyz;
}

/** A path file (`<SonicPath>`): each path a scene node placing its geometry of splines. */
export function pathXml(
    paths: ReadonlyArray<{ name: string; translate?: Xyz; scale?: Xyz; rotate?: readonly [number, number, number, number]; splines: ReadonlyArray<readonly FakeKnot[]> }>,
): string {
    const v = (p: Xyz) => p.join(' ');
    const geometries = paths
        .map(p => {
            const splines = p.splines
                .map(s => `<spline3d count="${s.length}">\n${s.map(k => `<knot type="auto">\n<invec>${v(k.in ?? k.at)}</invec>\n<outvec>${v(k.out ?? k.at)}</outvec>\n<point>${v(k.at)}</point>\n</knot>`).join('\n')}\n</spline3d>`)
                .join('\n');
            return `<geometry id="${p.name}-geometry" name="${p.name}-geometry">\n<spline count="${p.splines.length}" width="0.2">\n${splines}\n</spline>\n</geometry>`;
        })
        .join('\n');
    const nodes = paths
        .map(
            p =>
                `<node id="${p.name}" name="${p.name}">\n<translate>${v(p.translate ?? [0, 0, 0])}</translate>\n<scale>${v(p.scale ?? [1, 1, 1])}</scale>\n<rotate>${(p.rotate ?? [0, 0, 0, 1]).join(' ')}</rotate>\n<instance url="#${p.name}-geometry"/>\n</node>`,
        )
        .join('\n');
    return `<?xml version="1.0" ?>\n<SonicPath>\n<library type="GEOMETRY">\n${geometries}\n</library>\n<scene id="DefaultScene">\n${nodes}\n</scene>\n</SonicPath>\n`;
}

/** An action stage's Stage.stg.xml: its player's start (Sonic's, or the Werehog's: `Evil`), the
 * path files it loads and its set files, each on at the start or not (`active` absent: no
 * <IsGameActive>). */
export function actStageXml(o: {
    start?: Xyz;
    player?: 'Sonic' | 'Evil';
    paths?: readonly string[];
    sets: ReadonlyArray<{ file: string; active?: boolean }>;
    /** the collision files it names; one, `ground`, unless given */
    collision?: readonly string[];
}): string {
    const tag = o.player ?? 'Sonic';
    const start = o.start ? `<${tag}>\n<Position>\n<x>${o.start[0]}</x>\n<y>${o.start[1]}</y>\n<z>${o.start[2]}</z>\n</Position>\n<Yaw>90</Yaw>\n</${tag}>\n` : '';
    const paths = (o.paths ?? []).map(p => `<Path>\n<Container>${p}</Container>\n<IsAutoLoad>true</IsAutoLoad>\n</Path>\n`).join('');
    const layers = o.sets
        .map(s => `<Layer>\n<FileName>${s.file}</FileName>\n${s.active === undefined ? '' : `<IsGameActive>${s.active}</IsGameActive>\n`}</Layer>`)
        .join('\n');
    const collision = (o.collision ?? ['ground']).map(c => `<Terrain>\n<RigidBodyContainer>${c}</RigidBodyContainer>\n</Terrain>\n`).join('');
    return `<?xml version="1.0" ?>\n<Stage>\n${start}${collision}${paths}<SetData>\n${layers}\n</SetData>\n</Stage>\n`;
}

/** A DDS file holding `blocks` as its first mip level, the header as the PC's DDS writes it. */
export function ddsFile(width: number, height: number, blocks: Uint8Array, fourcc = 'DXT5'): Uint8Array {
    const out = new Uint8Array(128 + blocks.length);
    const v = new DataView(out.buffer);
    out.set(ascii('DDS '), 0);
    v.setUint32(4, 124, true);
    v.setUint32(8, 0x81007, true);
    v.setUint32(12, height, true);
    v.setUint32(16, width, true);
    v.setUint32(20, blocks.length, true);
    v.setUint32(76, 32, true);
    v.setUint32(80, 4, true);
    out.set(ascii(fourcc), 84);
    out.set(blocks, 128);
    return out;
}

/** A DXT5 texture whose pixels are opaque where `opaque` says, clear elsewhere, each block one
 * colour (5:6:5, `colour` of its top-left pixel): each block's alpha palette is 255 then 0, its
 * two colours alike. */
export function dxt5Picture(
    width: number,
    height: number,
    opaque: (x: number, y: number) => boolean,
    colour: (x: number, y: number) => number = () => 0xffe0,
): Uint8Array {
    const blocks = new Uint8Array((width / 4) * (height / 4) * 16);
    const v = new DataView(blocks.buffer);
    for (let by = 0; by < height / 4; by++)
        for (let bx = 0; bx < width / 4; bx++) {
            const at = (by * (width / 4) + bx) * 16;
            blocks[at] = 255;
            blocks[at + 1] = 0;
            let lo = 0;
            let hi = 0;
            for (let p = 0; p < 16; p++) {
                const index = opaque(bx * 4 + (p & 3), by * 4 + (p >> 2)) ? 0 : 1;
                if (p < 8) lo |= index << (3 * p);
                else hi |= index << (3 * (p - 8));
            }
            for (let i = 0; i < 3; i++) {
                blocks[at + 2 + i] = (lo >> (8 * i)) & 0xff;
                blocks[at + 5 + i] = (hi >> (8 * i)) & 0xff;
            }
            v.setUint16(at + 8, colour(bx * 4, by * 4), true);
            v.setUint16(at + 10, colour(bx * 4, by * 4), true);
        }
    return ddsFile(width, height, blocks);
}
