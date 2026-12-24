/*
 * How a character stands: its skeleton (`.skl.hkx`) and the first moment of one of its animations
 * (`.anm.hkx`), from their Havok 5.5 packfiles (tools/havok.ts). The skeleton's layout was read
 * off the disc's files. An animation keeps each bone's move, turn and stretch as a curve whose
 * points are packed in few bits; the curves start on their first point, so the first moment needs
 * no curve worked out. How the points are packed is the format's, checked against the disc's files; no
 * tool's code is used, and no game data is here.
 */
import { Packfile } from './havok.js';
import type { Matrix, Model } from './model.js';

type Vec3 = readonly [number, number, number];
/** x, y, z, w */
type Quaternion = readonly [number, number, number, number];

/** A bone's place in its parent's frame. */
export interface Placing {
    readonly move: Vec3;
    readonly turn: Quaternion;
    readonly stretch: Vec3;
}

export interface Bone {
    readonly name: string;
    readonly parent: number | undefined;
    readonly rest: Placing;
}

const SKELETON = { parents: 0x04, bones: 0x0c, rest: 0x14 } as const;
const PLACING = { bytes: 48, turn: 16, stretch: 32 } as const;
const ANIMATION = { tracks: 0x10, names: 0x1c, blocks: 0x28, data: 0x70 } as const;
/* a track is named after its bone; some tools that made them say what it is too */
const TRACK_SUFFIX = /_AnimationTrack$/;
/* the tracks of Eggman's own animations carry his initials */
const TRACK_PREFIX = /^EG_/;

const REST: Placing = { move: [0, 0, 0], turn: [0, 0, 0, 1], stretch: [1, 1, 1] };

function objectOf(file: Packfile, kind: string, name: string): number {
    for (const [at, found] of file.objects) if (found === kind) return at;
    throw new Error(`${name}: no ${kind}`);
}

function pointer(file: Packfile, at: number, what: string): number {
    const to = file.find(at);
    if (to === undefined) throw new Error(`${what} missing`);
    return to;
}

/** A skeleton's bones, each after its parent. */
export function readSkeleton(bytes: Uint8Array, name: string): Bone[] {
    const file = new Packfile(bytes);
    const skeleton = objectOf(file, 'hkaSkeleton', name);
    const [parents, bones, rest] = [SKELETON.parents, SKELETON.bones, SKELETON.rest].map(at => file.array(skeleton + at));
    if (!parents || !bones || !rest || parents.count !== bones.count || rest.count !== bones.count) throw new Error(`${name}: a skeleton whose lists differ in length`);
    return Array.from({ length: bones.count }, (_, i): Bone => {
        const parent = file.i16(parents.start + i * 2);
        const at = rest.start + i * PLACING.bytes;
        const bone = pointer(file, bones.start + i * 4, `${name}: bone ${i}`);
        const turn = at + PLACING.turn;
        return {
            name: file.string(pointer(file, bone, `${name}: bone ${i}'s name`)),
            parent: parent < 0 ? undefined : parent,
            rest: { move: file.vector(at), turn: [file.f32(turn), file.f32(turn + 4), file.f32(turn + 8), file.f32(turn + 12)], stretch: file.vector(at + PLACING.stretch) },
        };
    });
}

/* a track's four bytes: how its points are packed, then which of x, y, z (and w) its move, turn and
 * stretch hold: a low bit for one that keeps still, a high one for one that moves along a curve */
const MASK_BYTES = 4;
const STILL = 0x0f;
const CURVED = 0xf0;
const TURN_40_BITS = 1;
const TURN_BYTES = 5;
/* a turn's three smaller parts take 12 bits each, spread evenly either side of the middle one;
 * two bits say which part was left out (it follows from the others) and one gives its sign */
const TURN_MIDDLE = 2047;
const TURN_STEP = Math.SQRT1_2 / TURN_MIDDLE;

/** The packed data of an animation's one block, read from its start; it is little-endian. */
class Curves {
    private at: number;
    constructor(
        private readonly file: Packfile,
        private readonly start: number,
        skip: number,
        private readonly name: string,
    ) {
        this.at = start + skip;
    }
    private u8() {
        return this.file.u8(this.at++);
    }
    private u16() {
        return this.u8() | (this.u8() << 8);
    }
    private f32() {
        const bytes = Uint8Array.from({ length: 4 }, () => this.u8());
        return new DataView(bytes.buffer).getFloat32(0, true);
    }
    private align(to: number) {
        this.at += (to - ((this.at - this.start) % to)) % to;
    }
    /* a curve's head: its points but one, its degree, then its knots; it starts on its first
     * point only where the knots begin with one more of the same than its degree */
    private head(): { points: number } {
        const points = this.u16() + 1;
        const degree = this.u8();
        const knots = Array.from({ length: points + degree + 1 }, () => this.u8());
        if (knots.slice(0, degree + 1).some(k => k !== knots[0])) throw new Error(`${this.name}: a curve that doesn't start on its first point`);
        return { points };
    }

    /** A move or a stretch: each of x, y, z still, along a curve, or the resting one. */
    vector(mask: number, wide: boolean, resting: Vec3): Vec3 {
        const curved = [0, 1, 2].map(k => (mask & (0x10 << k)) !== 0);
        const points = mask & CURVED ? this.head().points : 0;
        this.align(4);
        const ranges = [0, 1, 2].map((k): { from: number; to: number } => {
            if (curved[k]) return { from: this.f32(), to: this.f32() };
            const still = mask & (1 << k) ? this.f32() : (resting[k] ?? 0);
            return { from: still, to: still };
        });
        const step = wide ? 65535 : 255;
        const firstAt = this.at;
        const first = ranges.map(({ from, to }, k) => (curved[k] ? from + ((to - from) * (wide ? this.u16() : this.u8())) / step : from));
        this.at = firstAt + points * curved.filter(Boolean).length * (wide ? 2 : 1);
        this.align(4);
        const [x = 0, y = 0, z = 0] = first;
        return [x, y, z];
    }

    turn(mask: number, packing: number): Quaternion {
        if (mask & (STILL | CURVED) && packing !== TURN_40_BITS) throw new Error(`${this.name}: turns packed in a way this doesn't read (${packing})`);
        let out = REST.turn;
        if (mask & CURVED) {
            const { points } = this.head();
            const firstAt = this.at;
            out = this.packedTurn();
            this.at = firstAt + points * TURN_BYTES;
        } else if (mask & STILL) out = this.packedTurn();
        this.align(4);
        return out;
    }

    private packedTurn(): Quaternion {
        const [low, high] = [this.u8() | (this.u8() << 8) | (this.u8() << 16), this.u16()];
        const parts = [low & 0xfff, (low >> 12) & 0xfff, high & 0xfff].map(v => (v - TURN_MIDDLE) * TURN_STEP);
        const left = Math.sqrt(Math.max(0, 1 - parts.reduce((sum, v) => sum + v * v, 0)));
        parts.splice((high >> 12) & 3, 0, high & 0x4000 ? -left : left);
        const [x = 0, y = 0, z = 0, w = 1] = parts;
        return [x, y, z, w];
    }
}

/** Where an animation puts each bone at its first moment, by the bone's name: its tracks go by a
 * list of bones of their own, in another order than a skeleton's file. */
export function readFirstPose(bytes: Uint8Array, name: string): Map<string, Placing> {
    const file = new Packfile(bytes);
    const animation = objectOf(file, 'hkaSplineSkeletalAnimation', name);
    const tracks = file.u32(animation + ANIMATION.tracks);
    const names = file.array(animation + ANIMATION.names);
    if (names.count !== tracks) throw new Error(`${name}: ${names.count} names for ${tracks} tracks`);
    if (file.u32(animation + ANIMATION.blocks) < 1) throw new Error(`${name}: an animation with no block`);
    const { start } = file.array(animation + ANIMATION.data);
    const curves = new Curves(file, start, tracks * MASK_BYTES, name);
    const out = new Map<string, Placing>();
    for (let t = 0; t < tracks; t++) {
        const track = pointer(file, names.start + t * 4, `${name}: track ${t}`);
        const bone = file.string(pointer(file, track, `${name}: track ${t}'s name`)).replace(TRACK_SUFFIX, '').replace(TRACK_PREFIX, '');
        const [packing = 0, move = 0, turn = 0, stretch = 0] = Array.from({ length: MASK_BYTES }, (_, k) => file.u8(start + t * MASK_BYTES + k));
        out.set(bone, {
            move: curves.vector(move, (packing & 3) === 1, REST.move),
            turn: curves.turn(turn, (packing >> 2) & 15),
            stretch: curves.vector(stretch, packing >> 6 === 1, REST.stretch),
        });
    }
    return out;
}

/** A pose taken from another body's animation: its turns, on these bones at their own places. */
export function keepLengths(bones: readonly Bone[], pose: ReadonlyMap<string, Placing>): Map<string, Placing> {
    return new Map(
        bones.flatMap(({ name, rest }) => {
            const own = pose.get(name);
            return own ? [[name, { ...rest, turn: own.turn }] as const] : [];
        }),
    );
}

/** One matrix after another: `b` first, then `a`. */
export function after(a: Matrix, b: Matrix): Matrix {
    const at = (m: Matrix, r: number, c: number) => m[r * 4 + c] ?? 0;
    return Array.from({ length: 12 }, (_, i) => {
        const [r, c] = [i >> 2, i & 3];
        return at(a, r, 0) * at(b, 0, c) + at(a, r, 1) * at(b, 1, c) + at(a, r, 2) * at(b, 2, c) + (c === 3 ? at(a, r, 3) : 0);
    });
}

export function matrixOf({ move, turn: [x, y, z, w], stretch: [sx, sy, sz] }: Placing): Matrix {
    return [
        (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y - z * w) * sy, 2 * (x * z + y * w) * sz, move[0],
        2 * (x * y + z * w) * sx, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z - x * w) * sz, move[1],
        2 * (x * z - y * w) * sx, 2 * (y * z + x * w) * sy, (1 - 2 * (x * x + y * y)) * sz, move[2],
    ];
}

const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

/** Each bone's matrix, from its own frame into the character's, by its name. */
export function boneMatrices(bones: readonly Bone[], pose: ReadonlyMap<string, Placing>): Map<string, Matrix> {
    const matrices: Matrix[] = [];
    const out = new Map<string, Matrix>();
    bones.forEach(bone => {
        const own = matrixOf(pose.get(bone.name) ?? bone.rest);
        const parent = bone.parent === undefined ? IDENTITY : matrices[bone.parent];
        if (!parent) throw new Error(`bone ${bone.name} before its parent`);
        matrices.push(after(parent, own));
        out.set(bone.name, after(parent, own));
    });
    return out;
}

/** What moves each of a model's nodes from its rest to the pose, by the node's number: a node the
 * skeleton doesn't have goes with its nearest parent that it does, or stays at rest. */
export function nodeMoves(model: Model, bones: ReadonlyMap<string, Matrix>): Matrix[] {
    const moveOf = (i: number | undefined): Matrix => {
        const node = i === undefined ? undefined : model.nodes[i];
        if (!node) return IDENTITY;
        const bone = bones.get(node.name);
        return bone ? after(bone, node.toNode) : moveOf(node.parent);
    };
    return model.nodes.map((_, i) => moveOf(i));
}
