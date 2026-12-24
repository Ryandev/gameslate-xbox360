/*
 * A character a test made up, in the files tools/model.ts and tools/pose.ts read: a model of the
 * three layouts the disc has, its material, texture set and texture, a skeleton, and the first
 * block of an animation. Only the fields those read, at the places the disc's files have them.
 */
import { dxt5Picture } from './fake-disc.js';
import { Data, packed } from './fake-havok.js';

type Xyz = readonly [number, number, number];
const ROOT = 0x18;

/** Bytes written by address, all offsets counted from the root as the format does. */
class Block {
    private readonly view = new DataView(new ArrayBuffer(1 << 14));
    private end = ROOT;
    make(bytes: number): number {
        const at = this.end;
        this.end += Math.ceil(bytes / 4) * 4;
        return at;
    }
    u8(at: number, v: number) { this.view.setUint8(at, v); }
    u16(at: number, v: number) { this.view.setUint16(at, v); }
    u32(at: number, v: number) { this.view.setUint32(at, v); }
    f32(at: number, v: number) { this.view.setFloat32(at, v); }
    /** A place, as the file writes it. */
    to(at: number, target: number) { this.u32(at, target - ROOT); }
    text(value: string): number {
        const at = this.make(value.length + 1);
        [...value].forEach((c, i) => this.u8(at + i, c.charCodeAt(0)));
        return at;
    }
    file(version: number): Uint8Array {
        this.u32(4, version);
        this.u32(12, ROOT);
        return new Uint8Array(this.view.buffer, 0, this.end).slice();
    }
}

export interface FakeVertex {
    readonly at: Xyz;
    readonly uv?: readonly [number, number];
    /** (slot in the mesh's bones, weight of 255) */
    readonly bones?: ReadonlyArray<readonly [number, number]>;
}
export interface FakeMesh {
    readonly material: string;
    readonly kind?: 'solid' | 'clear' | 'cutout';
    readonly vertices: readonly FakeVertex[];
    /** a strip's corners, 0xffff between strips */
    readonly strip: readonly number[];
    readonly normal?: Xyz;
    /** the nodes its bones are */
    readonly nodes?: readonly number[];
    /** directions in one word and the picture's places in half floats, as most of the disc's */
    readonly packed?: true;
}
export interface FakeNode {
    readonly name: string;
    readonly parent?: number;
    /** where it stands in the model at rest */
    readonly at?: Xyz;
}

const HALVES = new Map([[0, 0], [0.5, 0x3800], [1, 0x3c00], [-0.5, 0xb800]]);
function half(v: number): number {
    const bits = HALVES.get(v);
    if (bits === undefined) throw new Error(`no half float for ${v} here`);
    return bits;
}
const signed = (v: number, bits: number) => Math.round(v * ((1 << (bits - 1)) - 1)) & ((1 << bits) - 1);

function writeMesh(b: Block, mesh: FakeMesh): number {
    const at = b.make(44);
    b.to(at, b.text(mesh.material));
    b.u32(at + 4, mesh.strip.length);
    const faces = b.make(mesh.strip.length * 2);
    mesh.strip.forEach((v, i) => b.u16(faces + i * 2, v));
    b.to(at + 8, faces);
    const stride = 40;
    b.u32(at + 12, mesh.vertices.length);
    b.u32(at + 16, stride);
    const vertices = b.make(mesh.vertices.length * stride);
    b.to(at + 20, vertices);
    const [nx, ny, nz] = mesh.normal ?? [0, 0, 1];
    mesh.vertices.forEach((v, i) => {
        const p = vertices + i * stride;
        v.at.forEach((c, k) => b.f32(p + k * 4, c));
        const [u, w] = v.uv ?? [0, 0];
        if (mesh.packed) {
            b.u32(p + 12, (signed(nx, 11) | (signed(ny, 11) << 11) | (signed(nz, 10) << 22)) >>> 0);
            b.u16(p + 24, half(u));
            b.u16(p + 26, half(w));
        } else {
            [nx, ny, nz].forEach((c, k) => b.f32(p + 12 + k * 4, c));
            b.f32(p + 24, u);
            b.f32(p + 28, w);
        }
        (v.bones ?? [[0, 255]]).forEach(([slot, weight], k) => {
            b.u8(p + 32 + k, weight);
            b.u8(p + 36 + k, slot);
        });
    });
    const fields = [
        [0, 0x2a23b9, 0, 0],
        [12, mesh.packed ? 0x2a2190 : 0x2a23b9, 3, 0],
        [24, mesh.packed ? 0x2c235f : 0x2c23a5, 5, 0],
        [32, 0x1a2086, 1, 0],
        [36, 0x1a2286, 2, 0],
        /* a second picture's place, over other bytes: read for the first's, it's wrong */
        [4, 0x2c23a5, 5, 1],
    ] as const;
    const format = b.make(fields.length * 12 + 12);
    fields.forEach(([offset, type, usage, set], i) => {
        b.u16(format + i * 12 + 2, offset);
        b.u32(format + i * 12 + 4, type);
        b.u8(format + i * 12 + 9, usage);
        b.u8(format + i * 12 + 10, set);
    });
    b.u16(format + fields.length * 12, 0xff);
    b.to(at + 24, format);
    const nodes = mesh.nodes ?? [0];
    b.u32(at + 28, nodes.length);
    const table = b.make(nodes.length);
    nodes.forEach((n, i) => b.u8(table + i, n));
    b.to(at + 32, table);
    return at;
}

/** A `.model` of the disc's three layouts. */
export function modelFile(o: { version?: 2 | 4 | 5; nodes?: readonly FakeNode[]; meshes: readonly FakeMesh[] }): Uint8Array {
    const { version = 5, nodes = [{ name: 'Root' }], meshes } = o;
    const b = new Block();
    const root = b.make(64);
    /* version 5 lists its meshes in groups; the others are one, at the root */
    const group = version === 5 ? b.make(24) : root;
    if (version === 5) {
        b.u32(root, 1);
        const groups = b.make(4);
        b.to(root + 4, groups);
        b.to(groups, group);
    }
    (['solid', 'clear', 'cutout'] as const).forEach((kind, k) => {
        const own = meshes.filter(m => (m.kind ?? 'solid') === kind);
        const list = b.make(own.length * 4);
        b.u32(group + k * 8, own.length);
        b.to(group + k * 8 + 4, list);
        own.forEach((m, i) => b.to(list + i * 4, writeMesh(b, m)));
    });
    const nodesAt = root + { 2: 24, 4: 32, 5: 16 }[version];
    const names = b.make(nodes.length * 4);
    const matrices = b.make(nodes.length * 64);
    b.u32(nodesAt, nodes.length);
    b.to(nodesAt + 4, names);
    b.to(nodesAt + 8, matrices);
    nodes.forEach((n, i) => {
        const node = b.make(8);
        b.to(names + i * 4, node);
        b.u32(node, n.parent ?? 0xffffffff);
        b.to(node + 4, b.text(n.name));
        for (let k = 0; k < 4; k++) b.f32(matrices + i * 64 + k * 20, 1);
        (n.at ?? [0, 0, 0]).forEach((v, k) => b.f32(matrices + i * 64 + k * 16 + 12, -v));
    });
    return b.file(version);
}

/** A material's three files: `name.material`, its set, and a texture that isn't its colours before
 * the one that is. */
export function materialFiles(name: string, o: { picture?: string; glow?: boolean; colours?: Record<string, Xyz> } = {}): Record<string, Uint8Array> {
    const material = new Block();
    const root = material.make(0x24);
    material.to(root + 8, material.text(`${name}_set`));
    material.u8(root + 0x12, o.glow ? 1 : 0);
    const dull: Xyz = [0.25, 0.25, 0.25];
    const colours = Object.entries({ ambient: dull, ...o.colours });
    material.u8(root + 0x14, colours.length);
    const list = material.make(colours.length * 4);
    material.to(root + 0x18, list);
    colours.forEach(([key, value], i) => {
        const at = material.make(12);
        material.to(list + i * 4, at);
        material.to(at + 4, material.text(key));
        const numbers = material.make(16);
        value.forEach((v, k) => material.f32(numbers + k * 4, v));
        material.to(at + 8, numbers);
    });
    const set = new Block();
    const setRoot = set.make(8);
    const textures = [`${name}-0`, ...(o.picture === undefined ? [] : [`${name}-1`])];
    set.u32(setRoot, textures.length);
    const names = set.make(textures.length * 4);
    set.to(setRoot + 4, names);
    textures.forEach((t, i) => set.to(names + i * 4, set.text(t)));
    const texture = (file: string, use: string) => {
        const b = new Block();
        const at = b.make(12);
        b.to(at, b.text(file));
        b.to(at + 8, b.text(use));
        return b.file(1);
    };
    return {
        [`${name}.material`]: material.file(1),
        [`${name}_set.texset`]: set.file(0),
        [`${name}-0.texture`]: texture('bumps', 'normal'),
        ...(o.picture === undefined ? {} : { [`${name}-1.texture`]: texture(o.picture, 'diffuse') }),
    };
}

export interface FakeBone {
    readonly name: string;
    readonly parent?: number;
    readonly move?: Xyz;
    readonly turn?: readonly [number, number, number, number];
}

export function skeletonFile(bones: readonly FakeBone[]): Uint8Array {
    const d = new Data();
    const at = d.make(0x40, 'hkaSkeleton');
    const parents = d.make(bones.length * 2);
    d.pointers.push([at + 4, parents]);
    d.u32(at + 8, bones.length);
    const list = d.array(at + 0x0c, bones.length, 4);
    const rest = d.array(at + 0x14, bones.length, 48);
    bones.forEach((bone, i) => {
        d.bytes.setInt16(parents + i * 2, bone.parent ?? -1);
        const one = d.make(8);
        d.links.push([list + i * 4, one]);
        d.text(one, bone.name);
        d.vector(rest + i * 48, bone.move ?? [0, 0, 0]);
        (bone.turn ?? [0, 0, 0, 1]).forEach((v, k) => d.bytes.setFloat32(rest + i * 48 + 16 + k * 4, v));
        d.vector(rest + i * 48 + 32, [1, 1, 1]);
    });
    return packed(d);
}

/** A track of an animation: its four mask bytes, and what they say follows, already packed. */
export interface FakeTrack {
    readonly name: string;
    readonly masks?: readonly [number, number, number, number];
    readonly data?: readonly number[];
}

export function animationFile(tracks: readonly FakeTrack[]): Uint8Array {
    const d = new Data();
    const at = d.make(0x90, 'hkaSplineSkeletalAnimation');
    d.u32(at + 0x10, tracks.length);
    const names = d.array(at + 0x1c, tracks.length, 4);
    tracks.forEach((t, i) => {
        const track = d.make(16);
        d.links.push([names + i * 4, track]);
        d.text(track, t.name);
    });
    d.u32(at + 0x28, 1);
    const bytes = [...tracks.flatMap(t => t.masks ?? [0, 0, 0, 0]), ...tracks.flatMap(t => t.data ?? [])];
    const data = d.array(at + 0x70, bytes.length, 1);
    bytes.forEach((v, i) => d.bytes.setUint8(data + i, v));
    return packed(d);
}

/** Little-endian floats, as an animation's data holds them. */
export const floats = (...values: readonly number[]): number[] => [...new Uint8Array(new Float32Array(values).buffer)];

/** A turn in five bytes: which part is left out, its sign, and the other three. */
export function packedTurn(left: number, negative: boolean, parts: readonly [number, number, number]): number[] {
    const [a, b, c] = parts.map(v => BigInt(Math.round(v * Math.SQRT2 * 2047) + 2047));
    const word = (a ?? 0n) | ((b ?? 0n) << 12n) | ((c ?? 0n) << 24n) | (BigInt(left) << 36n) | (negative ? 1n << 38n : 0n);
    return Array.from({ length: 5 }, (_, i) => Number((word >> BigInt(8 * i)) & 255n));
}

/** Every file a still names, of a red board on one bone, its textures DXT5. */
export function characterFiles(still: { readonly model: string; readonly skeleton: string; readonly animation: string }): Record<string, Uint8Array> {
    const vertices: FakeVertex[] = [{ at: [0, 0, 0] }, { at: [2, 0, 0], uv: [1, 0] }, { at: [0, 1, 0], uv: [0, 1] }, { at: [2, 1, 0], uv: [1, 1] }];
    return {
        [`${still.model}.model`]: modelFile({ meshes: [{ material: 'skin', vertices, strip: [0, 1, 2, 3] }] }),
        [`${still.skeleton}.skl.hkx`]: skeletonFile([{ name: 'Root' }]),
        [`${still.animation}.anm.hkx`]: animationFile([{ name: 'Root' }]),
        ...materialFiles('skin', { picture: 'skin_dif' }),
        'skin_dif.dds': dxt5Picture(4, 4, () => true, () => 0xf800),
    };
}
