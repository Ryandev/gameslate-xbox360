/*
 * A Havok 5.5 packfile as an act's archive holds its collision, with bodies a test chose: only the
 * fields tools/havok.ts reads, at the places the disc's files have them.
 */
type Xyz = readonly [number, number, number];

export interface FakeBody {
    /** what it's made of; left out, the body has no such property */
    material?: number;
    name?: string;
    /** blocks a mesh holds beside its triangles, and how far their record moves them */
    blocks?: readonly FakeBody[];
    blocksMovedBy?: Xyz;
    /** `mesh` (the default) and `simple` hold triangles; `box` its half sizes; `convex` its
     * vertices; any other, a class name, nothing */
    shape?: 'mesh' | 'simple' | 'box' | 'convex' | `hkp${string}`;
    half?: Xyz;
    /** the box or block moved, or turned and moved, within the body */
    movedBy?: Xyz;
    turnedTo?: readonly [Xyz, Xyz, Xyz];
    /** the shape under a list, as some bodies hold theirs */
    listed?: boolean;
    /** the shapes after it in that list */
    listedWith?: readonly FakeBody[];
    /** a mesh's parts after its own triangles */
    moreParts?: ReadonlyArray<{ vertices: readonly Xyz[]; triangles: readonly Xyz[] }>;
    vertices?: readonly Xyz[];
    /** a block's own count of its points, where it's wrong */
    pointsSaid?: number;
    triangles?: readonly Xyz[];
    at?: Xyz;
    /** the body's axes in the world: none, the world's own */
    axes?: readonly [Xyz, Xyz, Xyz];
}

const UPRIGHT: readonly Xyz[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const HEADER = 64;
const SECTION = 48;

/** Words written one after another, each a number, a float or a pointer filled in later. */
export class Data {
    readonly bytes = new DataView(new ArrayBuffer(1 << 18));
    end = 0;
    /** pointers to an array's elements or a text, and those to an object: a table each */
    readonly pointers: Array<[number, number]> = [];
    readonly links: Array<[number, number]> = [];
    readonly objects: Array<[number, string]> = [];
    make(size: number, name?: string): number {
        const at = this.end;
        this.end += Math.ceil(size / 16) * 16;
        if (name) this.objects.push([at, name]);
        return at;
    }
    u32(at: number, value: number) { this.bytes.setUint32(at, value); }
    text(from: number, value: string) {
        const at = this.make(value.length + 1);
        [...value].forEach((c, i) => this.bytes.setUint8(at + i, c.charCodeAt(0)));
        this.pointers.push([from, at]);
    }
    vector(at: number, [x, y, z]: Xyz) { [x, y, z].forEach((v, i) => this.bytes.setFloat32(at + i * 4, v)); }
    /** An array: its pointer, its count and its elements' place. */
    array(at: number, count: number, stride: number): number {
        this.u32(at + 4, count);
        if (!count) return 0;
        const start = this.make(count * stride);
        this.pointers.push([at, start]);
        return start;
    }
}

function writeTriangles(d: Data, held: { vertices: readonly Xyz[]; triangles: readonly Xyz[] }, at: { vertices: number; triangles: number }) {
    const points = d.array(at.vertices, held.vertices.length, 16);
    held.vertices.forEach((v, i) => d.vector(points + i * 16, v));
    const corners = d.array(at.triangles, held.triangles.length, 16);
    held.triangles.forEach((t, i) => {
        t.forEach((c, k) => d.u32(corners + i * 16 + k * 4, c));
        /* the fourth word holds whatever was in memory */
        d.u32(corners + i * 16 + 12, 0x6c617965);
    });
}

function writeMesh(d: Data, body: FakeBody): number {
    const own = { vertices: body.vertices ?? [], triangles: body.triangles ?? [] };
    const simple = body.shape === 'simple';
    const shape = d.make(0xe0, simple ? 'hkpSimpleMeshShape' : 'hkpStorageExtendedMeshShape');
    if (body.blocks) {
        const record = d.make(0x40);
        d.links.push([shape + 0x58, record]);
        d.vector(record + 0x30, body.blocksMovedBy ?? [0, 0, 0]);
        const set = d.make(0x40, 'hkpStorageExtendedMeshShapeShapeSubpartStorage');
        d.links.push([d.array(shape + 0xcc, 1, 4), set]);
        const list = d.array(set + 0x08, body.blocks.length, 4);
        body.blocks.forEach((block, i) => d.links.push([list + i * 4, writeSolid(d, block)]));
    }
    if (simple) writeTriangles(d, own, { vertices: shape + 0x18, triangles: shape + 0x24 });
    else {
        const all = [own, ...(body.moreParts ?? [])];
        const parts = d.array(shape + 0xc0, all.length, 4);
        all.forEach((held, i) => {
            const part = d.make(0x50, 'hkpStorageExtendedMeshShapeMeshSubpartStorage');
            d.links.push([parts + i * 4, part]);
            writeTriangles(d, held, { vertices: part + 0x08, triangles: part + 0x20 });
            /* the storage mesh counts words, four a triangle, the simple one triangles */
            d.u32(part + 0x24, held.triangles.length * 4);
        });
    }
    return shape;
}

function writeSolid(d: Data, body: FakeBody): number {
    let shape: number;
    if (body.shape === 'box') {
        shape = d.make(0x30, 'hkpBoxShape');
        d.vector(shape + 0x20, body.half ?? [1, 1, 1]);
    } else {
        const points = body.vertices ?? [];
        shape = d.make(0x60, 'hkpConvexVerticesShape');
        const fours = d.array(shape + 0x40, Math.ceil(points.length / 4), 48);
        d.u32(shape + 0x4c, body.pointsSaid ?? points.length);
        points.forEach((p, i) => p.forEach((v, axis) => d.bytes.setFloat32(fours + Math.floor(i / 4) * 48 + axis * 16 + (i % 4) * 4, v)));
    }
    if (!body.movedBy) return shape;
    const holder = d.make(0x60, body.turnedTo ? 'hkpConvexTransformShape' : 'hkpConvexTranslateShape');
    d.links.push([holder + 0x18, shape]);
    body.turnedTo?.forEach((axis, i) => d.vector(holder + 0x20 + i * 16, axis));
    d.vector(holder + (body.turnedTo ? 0x50 : 0x20), body.movedBy);
    return holder;
}

function writeShape(d: Data, body: FakeBody): number {
    const kind = body.shape ?? 'mesh';
    const solid = kind === 'box' || kind === 'convex';
    let shape = solid ? writeSolid(d, body) : kind === 'mesh' || kind === 'simple' ? writeMesh(d, body) : d.make(0x40, kind);
    if (body.listed) {
        const list = d.make(0x70, 'hkpListShape');
        const held = [shape, ...(body.listedWith ?? []).map(other => writeSolid(d, other))];
        const rows = d.array(list + 0x18, held.length, 16);
        held.forEach((one, i) => d.links.push([rows + i * 16, one]));
        shape = list;
    }
    if (solid && !body.listed) return shape;
    const tree = d.make(0x40, 'hkpMoppBvTreeShape');
    d.links.push([tree + 0x34, shape]);
    return tree;
}

export function hkxFile(bodies: readonly FakeBody[], version = 'Havok-5.5.0-r1'): Uint8Array {
    const d = new Data();
    for (const body of bodies) {
        const at = d.make(0x200, 'hkpRigidBody');
        d.links.push([at + 0x10, writeShape(d, body)]);
        if (body.name) {
            d.text(at + 0x70, body.name);
        }
        /* another property first, as the disc's have several */
        const properties = d.array(at + 0x74, body.material === undefined ? 1 : 2, 16);
        d.u32(properties, 0x7c77fd82);
        d.u32(properties + 12, 1);
        if (body.material !== undefined) {
            d.u32(properties + 16, 0x4b202b5a);
            d.u32(properties + 28, body.material);
        }
        (body.axes ?? UPRIGHT).forEach((axis, i) => d.vector(at + 0xe0 + i * 16, axis));
        d.vector(at + 0x110, body.at ?? [0, 0, 0]);
    }
    return packed(d, version);
}

/** The file round what was written: its header, its sections and their tables. */
export function packed(d: Data, version = 'Havok-5.5.0-r1'): Uint8Array {
    const names = [...new Set(d.objects.map(o => o[1]))];
    const text = names.map(n => `${n}\0`).join('');
    const nameAt = (n: string) => text.indexOf(`${n}\0`);
    const namesStart = HEADER + 2 * SECTION;
    const dataStart = namesStart + Math.ceil(text.length / 16) * 16;
    /* a row of -1s closes each table */
    const local = d.end;
    const global = local + (d.pointers.length + 1) * 8;
    const virtual = global + (d.links.length + 2) * 12;
    const exportsAt = virtual + (d.objects.length + 1) * 12;
    const out = new Uint8Array(dataStart + exportsAt);
    const v = new DataView(out.buffer);
    const ascii = (at: number, s: string) => out.set([...s].map(c => c.charCodeAt(0)), at);
    v.setUint32(0, 0x57e0e057);
    v.setUint32(4, 0x10c0c010);
    out[16] = 4;
    v.setUint32(20, 2);
    ascii(40, version);
    ascii(HEADER, '__classnames__');
    v.setUint32(HEADER + 20, namesStart);
    ascii(HEADER + SECTION, '__data__');
    [dataStart, local, global, virtual, exportsAt].forEach((n, i) => v.setUint32(HEADER + SECTION + 20 + i * 4, n));
    ascii(namesStart, text);
    out.set(new Uint8Array(d.bytes.buffer, 0, d.end), dataStart);
    out.fill(0xff, dataStart + local);
    d.pointers.forEach(([from, to], i) => { v.setUint32(dataStart + local + i * 8, from); v.setUint32(dataStart + local + i * 8 + 4, to); });
    /* last, one from the first body's shape into the class names' section: not one into the data */
    [...d.links.map(([from, to]) => [from, 1, to]), [0x10, 0, 0x1234]].forEach((row, i) => row.forEach((n, k) => v.setUint32(dataStart + global + i * 12 + k * 4, n)));
    d.objects.forEach(([at, n], i) => { const row = dataStart + virtual + i * 12; v.setUint32(row, at); v.setUint32(row + 4, 0); v.setUint32(row + 8, nameAt(n)); });
    return out;
}

/** A flat floor seen from above, x0..x1 by z0..z1 at a height. */
export const floorBody = (x0: number, x1: number, z0: number, z1: number, y: number, material?: number): FakeBody => ({
    ...(material === undefined ? {} : { material }),
    vertices: [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]],
    triangles: [[0, 2, 1], [0, 3, 2]],
});
