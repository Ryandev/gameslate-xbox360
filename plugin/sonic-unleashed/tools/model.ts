/*
 * A character's model (`.model`) with its materials, as the Hedgehog Engine's archives hold them:
 * big-endian files whose offsets count from a root the header names. Written from the disc's own
 * files (the layout below was read off them); no game data is here.
 *
 * A model is a list of meshes, each a triangle strip over its own vertices, and a list of nodes
 * (bones) with the matrix that takes a point of the model at rest into the bone's own frame.
 */

/** A 3 x 4 matrix, row by row: a point goes to (row . (x, y, z, 1)) for each row. */
export type Matrix = readonly number[];

export interface ModelNode {
    readonly name: string;
    /** the index of the node it hangs from, undefined for the first */
    readonly parent: number | undefined;
    /** the model's rest space into the node's own */
    readonly toNode: Matrix;
}

/** How a mesh is drawn: whole, only where its picture isn't clear, or see-through over the rest. */
export type MeshKind = 'solid' | 'cutout' | 'clear';

export interface Vertex {
    readonly position: readonly [number, number, number];
    readonly normal: readonly [number, number, number];
    readonly uv: readonly [number, number];
    /** (node, weight) pairs, the weights adding up to 1 */
    readonly bones: ReadonlyArray<readonly [number, number]>;
}

export interface Mesh {
    readonly material: string;
    readonly kind: MeshKind;
    readonly vertices: readonly Vertex[];
    /** three vertex numbers a triangle */
    readonly triangles: ReadonlyArray<readonly [number, number, number]>;
}

export interface Model {
    readonly nodes: readonly ModelNode[];
    readonly meshes: readonly Mesh[];
}

const ROOT_AT = 12;
const VERSION_AT = 4;
const STRIP_END = 0xffff;
/* by the kinds' order in the file */
const KINDS: readonly MeshKind[] = ['solid', 'clear', 'cutout'];
const MESH = { faces: 4, faceTable: 8, vertices: 12, stride: 16, vertexTable: 20, format: 24, bones: 28, boneTable: 32 } as const;
const FORMAT_ENTRY_BYTES = 12;
const FORMAT_END = 0xff;
const NO_NODE = 0xffffffff;
const MATRIX_ROWS = 3;
/* four rows of four, the last always 0, 0, 0, 1 */
const MATRIX_BYTES = 64;

/* what a vertex's field is (the format's usage byte) */
const USAGE = { position: 0, weights: 1, bones: 2, normal: 3, uv: 5 } as const;
/* how a field is stored (the console's vertex types the disc's characters use) */
const TYPE = { float3: 0x2a23b9, packed3: 0x2a2190, float2: 0x2c23a5, half2: 0x2c235f, bytes4: 0x1a2286, bytes4b: 0x1a2386, unit4: 0x1a2086 } as const;

class Reader {
    private readonly view: DataView;
    constructor(
        bytes: Uint8Array,
        readonly name: string,
    ) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    fail(what: string): never {
        throw new Error(`${this.name}: ${what}`);
    }
    private check(at: number, bytes: number) {
        if (at < 0 || at + bytes > this.view.byteLength) this.fail(`a read at ${at} past its ${this.view.byteLength} bytes`);
    }
    u8(at: number) {
        this.check(at, 1);
        return this.view.getUint8(at);
    }
    u16(at: number) {
        this.check(at, 2);
        return this.view.getUint16(at);
    }
    u32(at: number) {
        this.check(at, 4);
        return this.view.getUint32(at);
    }
    f32(at: number) {
        this.check(at, 4);
        return this.view.getFloat32(at);
    }
    text(at: number) {
        let out = '';
        for (let p = at; this.u8(p) !== 0; p++) out += String.fromCharCode(this.u8(p));
        return out;
    }
}

/* a 16-bit float: 1 sign, 5 exponent, 10 fraction bits */
function half(bits: number): number {
    const sign = bits & 0x8000 ? -1 : 1;
    const exponent = (bits >> 10) & 31;
    const fraction = bits & 1023;
    return exponent === 0 ? sign * fraction * 2 ** -24 : sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

/* a direction in one word: 11, 11 and 10 bits, signed, from the low end */
function packedDirection(word: number): [number, number, number] {
    const signed = (value: number, bits: number) => (value >= 1 << (bits - 1) ? value - (1 << bits) : value) / ((1 << (bits - 1)) - 1);
    return [signed(word & 0x7ff, 11), signed((word >>> 11) & 0x7ff, 11), signed(word >>> 22, 10)];
}

type Fields = ReadonlyMap<number, { readonly at: number; readonly type: number }>;

function readFormat(r: Reader, at: number): Fields {
    const fields = new Map<number, { at: number; type: number }>();
    for (let p = at; r.u16(p) !== FORMAT_END; p += FORMAT_ENTRY_BYTES) {
        /* a mesh's later sets (a second picture's place) aren't drawn */
        if (r.u8(p + 10) === 0) fields.set(r.u8(p + 9), { at: r.u16(p + 2), type: r.u32(p + 4) });
    }
    return fields;
}

function readDirection(r: Reader, at: number, type: number): [number, number, number] {
    if (type === TYPE.float3) return [r.f32(at), r.f32(at + 4), r.f32(at + 8)];
    if (type === TYPE.packed3) return packedDirection(r.u32(at));
    return r.fail(`a direction of type ${type.toString(16)}`);
}

function readUv(r: Reader, at: number, type: number): [number, number] {
    if (type === TYPE.float2) return [r.f32(at), r.f32(at + 4)];
    if (type === TYPE.half2) return [half(r.u16(at)), half(r.u16(at + 2))];
    return r.fail(`a picture's place of type ${type.toString(16)}`);
}

function readBones(r: Reader, at: number, fields: Fields, table: readonly number[]): Array<[number, number]> {
    const weights = fields.get(USAGE.weights);
    const bones = fields.get(USAGE.bones);
    if (!weights || !bones) return [[table[0] ?? 0, 1]];
    if (weights.type !== TYPE.unit4 || (bones.type !== TYPE.bytes4 && bones.type !== TYPE.bytes4b)) r.fail('bones of a type this does not read');
    const pairs: Array<[number, number]> = [];
    let total = 0;
    for (let k = 0; k < 4; k++) {
        const weight = r.u8(at + weights.at + k);
        if (weight === 0) continue;
        const slot = r.u8(at + bones.at + k);
        const node = table[slot];
        if (node === undefined) r.fail(`a vertex on bone ${slot} of ${table.length}`);
        else pairs.push([node, weight]);
        total += weight;
    }
    if (total === 0) return [[table[0] ?? 0, 1]];
    return pairs.map(([node, weight]) => [node, weight / total]);
}

function readStrip(r: Reader, at: number, count: number, vertices: number): Array<[number, number, number]> {
    const out: Array<[number, number, number]> = [];
    let run: number[] = [];
    for (let i = 0; i < count; i++) {
        const v = r.u16(at + i * 2);
        if (v === STRIP_END) {
            run = [];
            continue;
        }
        if (v >= vertices) r.fail(`a corner ${v} of ${vertices}`);
        run.push(v);
        const [a, b, c] = run.slice(-3);
        /* two corners alike only join one strip to the next */
        if (a === undefined || b === undefined || c === undefined || a === b || b === c || a === c) continue;
        out.push(run.length % 2 ? [a, b, c] : [b, a, c]);
    }
    return out;
}

function readMesh(r: Reader, root: number, at: number, kind: MeshKind): Mesh {
    const table = root + r.u32(at + MESH.boneTable);
    const bones = Array.from({ length: r.u32(at + MESH.bones) }, (_, i) => r.u8(table + i));
    const fields = readFormat(r, root + r.u32(at + MESH.format));
    const [position, normal, uv] = [fields.get(USAGE.position), fields.get(USAGE.normal), fields.get(USAGE.uv)];
    if (!position || !normal || !uv) return r.fail('a mesh with no places, directions or picture');
    const count = r.u32(at + MESH.vertices);
    const stride = r.u32(at + MESH.stride);
    const first = root + r.u32(at + MESH.vertexTable);
    return {
        material: r.text(root + r.u32(at)),
        kind,
        vertices: Array.from({ length: count }, (_, i): Vertex => {
            const v = first + i * stride;
            return {
                position: readDirection(r, v + position.at, position.type),
                normal: readDirection(r, v + normal.at, normal.type),
                uv: readUv(r, v + uv.at, uv.type),
                bones: readBones(r, v, fields, bones),
            };
        }),
        triangles: readStrip(r, root + r.u32(at + MESH.faceTable), r.u32(at + MESH.faces), count),
    };
}

/* version 5 groups its meshes and lists three kinds in each; versions 4 and 2 have one group,
 * at the root itself */
function meshGroups(r: Reader, root: number, version: number): { groups: number[]; nodesAt: number } {
    const pairBytes = 8;
    if (version === 5) {
        const list = root + r.u32(root + 4);
        const groups = Array.from({ length: r.u32(root) }, (_, i) => root + r.u32(list + i * 4));
        return { groups, nodesAt: root + 2 * pairBytes };
    }
    if (version === 4) return { groups: [root], nodesAt: root + 4 * pairBytes };
    if (version === 2) return { groups: [root], nodesAt: root + 3 * pairBytes };
    return r.fail(`a model of version ${version}, which this doesn't read`);
}

/** A `.model` file. */
export function readModel(bytes: Uint8Array, name: string): Model {
    const r = new Reader(bytes, name);
    const root = r.u32(ROOT_AT);
    const { groups, nodesAt } = meshGroups(r, root, r.u32(VERSION_AT));
    const meshes = groups.flatMap(group =>
        KINDS.flatMap((kind, k) => {
            const list = root + r.u32(group + k * 8 + 4);
            return Array.from({ length: r.u32(group + k * 8) }, (_, i) => readMesh(r, root, root + r.u32(list + i * 4), kind));
        }),
    );
    const [names, matrices] = [root + r.u32(nodesAt + 4), root + r.u32(nodesAt + 8)];
    const nodes = Array.from({ length: r.u32(nodesAt) }, (_, i): ModelNode => {
        const node = root + r.u32(names + i * 4);
        const matrix = matrices + i * MATRIX_BYTES;
        const parent = r.u32(node);
        return {
            name: r.text(root + r.u32(node + 4)),
            parent: parent === NO_NODE ? undefined : parent,
            toNode: Array.from({ length: MATRIX_ROWS * 4 }, (_, k) => r.f32(matrix + k * 4)),
        };
    });
    return { nodes, meshes };
}

type Colour = readonly [number, number, number];

export interface Material {
    /** its picture's file, a DDS texture; undefined for a material with none */
    readonly picture: string | undefined;
    /** its light is added to what's behind it, as a glow's is */
    readonly glow: boolean;
    /** its own colour, 0 to 1, which its picture is multiplied by */
    readonly colour: Colour;
    /** the colour its edges shine in, 0 to 1; undefined for one whose edges don't */
    readonly edge: Colour | undefined;
}

const MATERIAL = { set: 0x08, glow: 0x12, values: 0x14, valueTable: 0x18 } as const;
const VALUE = { name: 4, at: 8 } as const;
const SET = { count: 0, table: 4 } as const;
const TEXTURE = { file: 0, use: 8 } as const;
const COLOUR = 'diffuse';
const EDGE = 'g_FalloffColor1';
const WHITE: Colour = [1, 1, 1];
/* its machines' colours are halved, for the reflections the game adds */
const HALVED = 0.5;

/* The game's colours are made for its own light: some go below nothing, and some far past full,
 * where only their hue is left to show. Each is divided by its largest part, or by `least` when
 * that's more, so a dark paint stays dark. Undefined for black. */
function evenOut(colour: Colour | undefined, least = 0): Colour | undefined {
    if (!colour) return undefined;
    const [r, g, b] = colour;
    const most = Math.max(r, g, b);
    if (most <= 0) return undefined;
    const by = Math.max(least, most);
    return [Math.max(0, r) / by, Math.max(0, g) / by, Math.max(0, b) / by];
}

interface Opened {
    readonly r: Reader;
    readonly root: number;
}

function valueOf({ r, root }: Opened, wanted: string): Colour | undefined {
    const values = root + r.u32(root + MATERIAL.valueTable);
    for (let i = 0; i < r.u8(root + MATERIAL.values); i++) {
        const value = root + r.u32(values + i * 4);
        if (r.text(root + r.u32(value + VALUE.name)) !== wanted) continue;
        const at = root + r.u32(value + VALUE.at);
        return [r.f32(at), r.f32(at + 4), r.f32(at + 8)];
    }
    return undefined;
}

/** A material, from its `.material`, `.texset` and `.texture` files in the model's archive. */
export function readMaterial(files: ReadonlyMap<string, Uint8Array>, name: string): Material {
    const open = (file: string): Opened => {
        const bytes = files.get(file);
        if (!bytes) throw new Error(`${name}: no ${file} beside its model`);
        const r = new Reader(bytes, file);
        return { r, root: r.u32(ROOT_AT) };
    };
    const material = open(`${name}.material`);
    const { r, root } = material;
    /* black for one the game shows by its edges alone: its picture is drawn all the same */
    const colour = evenOut(valueOf(material, COLOUR), HALVED) ?? WHITE;
    /* a glow's pictures aren't always on the disc, and a still draws none */
    if (r.u8(root + MATERIAL.glow) !== 0) return { picture: undefined, glow: true, colour, edge: undefined };
    const set = open(`${r.text(root + r.u32(root + MATERIAL.set))}.texset`);
    const list = set.root + set.r.u32(set.root + SET.table);
    const textures = Array.from({ length: set.r.u32(set.root + SET.count) }, (_, i) => open(`${set.r.text(set.root + set.r.u32(list + i * 4))}.texture`));
    /* its first picture of its own colours: the others are its shine, its bumps, its glow */
    const own = textures.find(t => t.r.text(t.root + t.r.u32(t.root + TEXTURE.use)) === COLOUR);
    return { picture: own && `${own.r.text(own.root + own.r.u32(own.root + TEXTURE.file))}.dds`, glow: false, colour, edge: evenOut(valueOf(material, EDGE)) };
}
