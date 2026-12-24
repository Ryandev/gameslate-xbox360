/*
 * A stage's collision, from its Havok 5.5 packfile (`*.phy.hkx`): the triangles of its rigid
 * bodies, in the world. The format's layout was read off the player's disc's own files (a
 * header, three sections, their fixup tables naming every pointer and every object's class). Boxes
 * and convex blocks give the triangles of their faces; round posts are left out. No game data is
 * here.
 */
import type { Vec3 } from './stage-xml.js';

export type Triangle = readonly [Vec3, Vec3, Vec3];

/* the sdk's guards, which this repo's sdk (0.13) doesn't have yet */
function guard(ok: boolean, message: string): asserts ok {
    if (!ok) throw new Error(message);
}
function guardNotNull<T>(value: T | undefined, message: string): T {
    if (value === undefined) throw new Error(message);
    return value;
}

const MAGIC = [0x57e0e057, 0x10c0c010] as const;
const VERSION = 'Havok-5.5.0-r1';
const HEADER = { magic: 0, pointerBytes: 16, littleEndian: 17, sections: 20, version: 40, size: 64 } as const;
const SECTION = { size: 48, name: 0, start: 20, local: 24, global: 28, virtual: 32, exports: 36 } as const;
const NAME_BYTES = 19;
const DATA = '__data__';
const CLASS_NAMES = '__classnames__';

/* the fields read of each class, by offset; an array is a pointer, then its count */
const BODY = { shape: 0x10, name: 0x70, properties: 0x74, rotation: 0xe0, translation: 0x110 } as const;
const MOPP_CHILD = 0x34;
const LIST_CHILDREN = 0x18;
const LIST_STRIDE = 16;
/* a storage mesh's parts are triangles, or blocks beside them, whose record gives a turn (a
 * quaternion) and a move: none on every one the disc has */
const EXTENDED_MESH = { parts: 0xc0, blockRecords: 0x58, blockParts: 0xcc } as const;
const BLOCK_PART = { shapes: 0x08, turn: 0x20, move: 0x30 } as const;
const PART = { vertices: 0x08, indices: 0x20 } as const;
const SIMPLE = { vertices: 0x18, triangles: 0x24 } as const;
const VECTOR_BYTES = 16;
/* both kinds of mesh: three 32-bit corners and a word of padding (left over bytes, not zero) */
const TRIANGLE_BYTES = 16;
const TRIANGLE_WORDS = 4;
const BOX_HALF_SIZES = 0x20;
/* a block's points are in fours (four xs, four ys, four zs). Its planes, stored after them, aren't
 * read: on the disc one in twenty misses the points it should pass through. */
const CONVEX = { fours: 0x40, points: 0x4c } as const;
const FOUR_BYTES = 48;
/* a point this near a block's face lies on it, in world units */
const ON_FACE = 1e-4;
const PLACED = { child: 0x18, translateBy: 0x20, axes: 0x20, position: 0x50 } as const;
/* round posts, too narrow to stand on */
const ROUND = /^hkp(Cylinder|Capsule|Sphere)Shape$/;
const MAX_DEPTH = 8;

/** A packfile's data: its objects by class, each pointer followed by the file's own fixups. */
export class Packfile {
    private readonly view: DataView;
    private readonly pointers = new Map<number, number>();
    readonly objects = new Map<number, string>();
    private readonly data: number;

    constructor(bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        guard(this.view.getUint32(0) === MAGIC[0] && this.view.getUint32(4) === MAGIC[1], 'not a Havok packfile');
        const version = this.text(HEADER.version, NAME_BYTES);
        guard(version === VERSION, `a Havok packfile of ${version}, not ${VERSION}`);
        guard(this.view.getUint8(HEADER.pointerBytes) === 4 && this.view.getUint8(HEADER.littleEndian) === 0, 'a Havok packfile not made for the Xbox 360');
        const names = this.section(CLASS_NAMES);
        const data = this.section(DATA);
        this.data = data.start;
        for (const [at, to] of this.fixups(data.local, data.global)) this.pointers.set(at, to);
        for (const [at, to] of this.fixups(data.global, data.virtual, data.index)) this.pointers.set(at, to);
        for (const [at, to] of this.fixups(data.virtual, data.exports, names.index)) this.objects.set(at, this.text(names.start + to));
    }

    private text(at: number, most = 256): string {
        let text = '';
        for (let end = at; end < at + most; end++) {
            const code = this.view.getUint8(end);
            if (code === 0) break;
            text += String.fromCharCode(code);
        }
        return text;
    }

    private section(name: string) {
        const count = this.view.getUint32(HEADER.sections);
        for (let i = 0; i < count; i++) {
            const at = HEADER.size + i * SECTION.size;
            if (this.text(at + SECTION.name, NAME_BYTES) !== name) continue;
            const start = this.view.getUint32(at + SECTION.start);
            const table = (field: number) => start + this.view.getUint32(at + field);
            return { index: i, start, local: table(SECTION.local), global: table(SECTION.global), virtual: table(SECTION.virtual), exports: table(SECTION.exports) };
        }
        throw new Error(`a Havok packfile with no ${name} section`);
    }

    /* a table's rows: where a pointer is, the section it points into (but in the local table, whose
     * pointers all stay in the data) and where; the rows into another section are left out (a few
     * name types). Rows of -1 pad a table to its end. */
    private *fixups(from: number, to: number, section?: number): Generator<[number, number]> {
        const words = section === undefined ? 2 : 3;
        for (let at = from; at + words * 4 <= to; at += words * 4) {
            const source = this.view.getInt32(at);
            if (source === -1) return;
            guard(source >= 0, `a Havok pointer at ${source}`);
            if (section !== undefined && this.view.getUint32(at + 4) !== section) continue;
            yield [source, this.view.getUint32(at + (words - 1) * 4)];
        }
    }

    /** A text in the data, such as a body's name. */
    string(at: number): string {
        return this.text(this.data + at);
    }
    u32(at: number): number {
        return this.view.getUint32(this.data + at);
    }
    f32(at: number): number {
        const value = this.view.getFloat32(this.data + at);
        if (!Number.isFinite(value)) throw new Error(`a collision number that isn't one, at ${at}`);
        return value;
    }
    u8(at: number): number {
        return this.view.getUint8(this.data + at);
    }
    i16(at: number): number {
        return this.view.getInt16(this.data + at);
    }
    vector(at: number): Vec3 {
        return [this.f32(at), this.f32(at + 4), this.f32(at + 8)];
    }
    find(at: number): number | undefined {
        return this.pointers.get(at);
    }
    /** An array's first element and its count; one of none has no pointer. */
    array(at: number): { start: number; count: number } {
        const count = this.u32(at + 4);
        return { start: count ? guardNotNull(this.find(at), `an array of ${count} with no elements at ${at}`) : 0, count };
    }
}

function vertices(file: Packfile, at: number): Vec3[] {
    const { start, count } = file.array(at);
    return Array.from({ length: count }, (_, i) => file.vector(start + i * VECTOR_BYTES));
}

function trianglesOf(file: Packfile, points: readonly Vec3[], start: number, count: number): Triangle[] {
    guard(Number.isInteger(count), `a mesh of ${count} triangles`);
    const point = (t: number, k: number): Vec3 => {
        const i = file.u32(start + t * TRIANGLE_BYTES + k * 4);
        return guardNotNull(points[i], `a triangle's corner ${i} of ${points.length}`);
    };
    return Array.from({ length: count }, (_, t) => [point(t, 0), point(t, 1), point(t, 2)] as const);
}

/** Triangles moved into the world (or a parent's frame) by the axes and position of what holds them. */
function placed(triangles: readonly Triangle[], [x, y, z]: Triangle, at: Vec3): Triangle[] {
    const place = (p: Vec3): Vec3 => [
        at[0] + x[0] * p[0] + y[0] * p[1] + z[0] * p[2],
        at[1] + x[1] * p[0] + y[1] * p[1] + z[1] * p[2],
        at[2] + x[2] * p[0] + y[2] * p[1] + z[2] * p[2],
    ];
    return triangles.map(([a, b, c]) => [place(a), place(b), place(c)] as const);
}
const axesAt = (file: Packfile, at: number): Triangle => [file.vector(at), file.vector(at + VECTOR_BYTES), file.vector(at + 2 * VECTOR_BYTES)];
const UPRIGHT: Triangle = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const lengthOf = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
const normalOf = ([a, b, c]: Triangle): Vec3 => cross(minus(b, a), minus(c, a));
/** How far a point stands out from a face, along its outward normal. */
function standsOut(face: Triangle, p: Vec3): number {
    const n = normalOf(face);
    return dot(n, minus(p, face[0])) / lengthOf(n);
}

/** Four of the points that aren't on one plane, as a block's first four faces, facing out; or, of
 * points that all are, three of them. */
function firstFaces(points: readonly Vec3[]): { solid: Triangle[] } | { flat: Triangle } {
    const farthest = (far: (p: Vec3) => number) => points.reduce((best, p) => (far(p) > far(best) ? p : best));
    const a = guardNotNull(points[0], 'a block with no points');
    const b = farthest(p => lengthOf(minus(p, a)));
    const c = farthest(p => lengthOf(cross(minus(b, a), minus(p, a))));
    guard(lengthOf(cross(minus(b, a), minus(c, a))) > 0, 'a block that is a line');
    const d = farthest(p => Math.abs(standsOut([a, b, c], p)));
    const out = standsOut([a, b, c], d);
    if (Math.abs(out) <= ON_FACE) return { flat: [a, b, c] };
    return { solid: out < 0 ? [[a, b, c], [a, c, d], [c, b, d], [b, a, d]] : [[a, c, b], [a, b, d], [b, c, d], [c, a, d]] };
}

/** A block with no thickness, both its sides: those of the points raised to a tip off their plane,
 * less the faces at the tip. */
function sheet(points: readonly Vec3[], flat: Triangle): Triangle[] {
    const n = normalOf(flat);
    const [size, from] = [lengthOf(n), flat[0]];
    const tip: Vec3 = [from[0] + n[0] / size, from[1] + n[1] / size, from[2] + n[2] / size];
    return hull([...points, tip])
        .filter(f => !f.includes(tip))
        .flatMap(([a, b, c]) => [[a, b, c], [a, c, b]] as const);
}

/** The faces round a block's points, as triangles facing out: each point outside the faces so far
 * takes the place of those it stands out from, joined to the edges round them. */
export function hull(points: readonly Vec3[]): Triangle[] {
    const first = firstFaces(points);
    if ('flat' in first) return sheet(points, first.flat);
    let faces = first.solid;
    for (const p of points) {
        const [hidden, kept]: [Triangle[], Triangle[]] = [[], []];
        for (const f of faces) (standsOut(f, p) > ON_FACE ? hidden : kept).push(f);
        if (!hidden.length) continue;
        const edges = hidden.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]] as const);
        const rim = edges.filter(([a, b]) => !edges.some(([c, d]) => a === d && b === c));
        faces = [...kept, ...rim.map(([a, b]) => [a, b, p] as const)];
    }
    return faces;
}

function boxTriangles([x, y, z]: Vec3): Triangle[] {
    return hull([-x, x].flatMap(px => [-y, y].flatMap(py => [-z, z].map((pz): Vec3 => [px, py, pz]))));
}

function convexTriangles(file: Packfile, shape: number): Triangle[] {
    const { start, count: fours } = file.array(shape + CONVEX.fours);
    const count = file.u32(shape + CONVEX.points);
    guard(count <= fours * 4, `a block of ${count} points in ${fours} fours`);
    return hull(
        Array.from({ length: count }, (_, i): Vec3 => {
            const four = start + Math.floor(i / 4) * FOUR_BYTES + (i % 4) * 4;
            return [file.f32(four), file.f32(four + 16), file.f32(four + 32)];
        }),
    );
}

/** A shape's triangles, in its body's frame. */
function shapeTriangles(file: Packfile, shape: number, depth = 0): Triangle[] {
    guard(depth < MAX_DEPTH, 'a collision shape nested past any on the disc');
    const kind = file.objects.get(shape) ?? 'nothing';
    const child = (at: number) => shapeTriangles(file, guardNotNull(file.find(at), `${kind} at ${shape} with no child`), depth + 1);
    switch (kind) {
        case 'hkpMoppBvTreeShape':
            return child(shape + MOPP_CHILD);
        case 'hkpListShape': {
            const { start, count } = file.array(shape + LIST_CHILDREN);
            return Array.from({ length: count }, (_, i) => child(start + i * LIST_STRIDE)).flat();
        }
        case 'hkpStorageExtendedMeshShape': {
            const parts = file.array(shape + EXTENDED_MESH.parts);
            const triangles = Array.from({ length: parts.count }, (_, i) => {
                const part = guardNotNull(file.find(parts.start + i * 4), `mesh part ${i} missing`);
                const { start, count } = file.array(part + PART.indices);
                guard(count > 0, `mesh part ${i} with no triangles`);
                return trianglesOf(file, vertices(file, part + PART.vertices), start, count / TRIANGLE_WORDS);
            }).flat();
            const blockParts = file.array(shape + EXTENDED_MESH.blockParts);
            guard(blockParts.count <= 1, `a mesh with ${blockParts.count} sets of blocks`);
            if (!blockParts.count) return triangles;
            const record = guardNotNull(file.find(shape + EXTENDED_MESH.blockRecords), "a mesh's blocks with no record");
            const [turn, move] = [file.vector(record + BLOCK_PART.turn), file.vector(record + BLOCK_PART.move)];
            guard([...turn, ...move].every(n => n === 0), "a mesh's blocks turned or moved, which this doesn't read");
            const shapes = file.array(guardNotNull(file.find(blockParts.start), "a mesh's blocks missing") + BLOCK_PART.shapes);
            return [...triangles, ...Array.from({ length: shapes.count }, (_, i) => child(shapes.start + i * 4)).flat()];
        }
        case 'hkpSimpleMeshShape': {
            const { start, count } = file.array(shape + SIMPLE.triangles);
            return trianglesOf(file, vertices(file, shape + SIMPLE.vertices), start, count);
        }
        case 'hkpBoxShape':
            return boxTriangles(file.vector(shape + BOX_HALF_SIZES));
        case 'hkpConvexVerticesShape':
            return convexTriangles(file, shape);
        case 'hkpConvexTranslateShape':
            return placed(child(shape + PLACED.child), UPRIGHT, file.vector(shape + PLACED.translateBy));
        case 'hkpConvexTransformShape':
            return placed(child(shape + PLACED.child), axesAt(file, shape + PLACED.axes), file.vector(shape + PLACED.position));
        default:
            guard(ROUND.test(kind), `a collision shape this doesn't know: ${kind}`);
            return [];
    }
}

/* the property of a rigid body that holds what it's made of, a number its own name ends in too
 * (`…_mat12`): the name says where the property is 0 or missing, as one of the falls' is */
const MATERIAL_PROPERTY = 0x4b202b5a;
const PROPERTY = { bytes: 16, value: 12 } as const;

function materialOf(file: Packfile, body: number): number | undefined {
    const { start, count } = file.array(body + BODY.properties);
    for (let i = 0; i < count; i++) {
        const at = start + i * PROPERTY.bytes;
        const material = file.u32(at) === MATERIAL_PROPERTY ? file.u32(at + PROPERTY.value) : 0;
        if (material !== 0) return material;
    }
    const name = file.find(body + BODY.name);
    const inName = name === undefined ? null : /_mat(\d+)(?!.*_mat\d)/.exec(file.string(name));
    return inName ? Number(inName[1]) : undefined;
}

/** One rigid body's faces, in the world, and what it's made of (undefined where it doesn't say). */
export interface CollisionMesh {
    readonly material: number | undefined;
    readonly triangles: readonly Triangle[];
}

/** A stage's collision, one entry for each rigid body with a face. */
export function collisionMeshes(bytes: Uint8Array): CollisionMesh[] {
    const file = new Packfile(bytes);
    const out: CollisionMesh[] = [];
    for (const [body, kind] of file.objects) {
        if (kind !== 'hkpRigidBody') continue;
        const shape = guardNotNull(file.find(body + BODY.shape), `a rigid body at ${body} with no shape`);
        const triangles = placed(shapeTriangles(file, shape), axesAt(file, body + BODY.rotation), file.vector(body + BODY.translation));
        if (triangles.length) out.push({ material: materialOf(file, body), triangles });
    }
    guard(out.length > 0, 'a collision file with no body that has a face');
    return out;
}
