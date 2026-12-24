import { describe, expect, it } from 'vitest';
import { type FakeTrack, animationFile, floats, packedTurn, skeletonFile } from '../fixtures/fake-model.js';
import { boneMatrices, keepLengths, matrixOf, nodeMoves, readFirstPose, readSkeleton } from './pose.js';

const QUARTER = Math.SQRT1_2;
const close = (values: readonly number[] | undefined, wanted: readonly number[], digits = 3) => {
    expect(values).toHaveLength(wanted.length);
    values?.forEach((v, i) => expect(v, `${i}`).toBeCloseTo(wanted[i] ?? NaN, digits));
};
const first = (track: FakeTrack, after: readonly FakeTrack[] = []) => readFirstPose(animationFile([track, ...after]), 'a').get(track.name);

describe('readSkeleton (SU-36)', () => {
    it('reads each bone, its parent and where it rests', () => {
        const bones = readSkeleton(skeletonFile([{ name: 'Root' }, { name: 'Arm', parent: 0, move: [1, 2, 3], turn: [0, 0, 1, 0] }]), 's');
        expect(bones).toEqual([
            { name: 'Root', parent: undefined, rest: { move: [0, 0, 0], turn: [0, 0, 0, 1], stretch: [1, 1, 1] } },
            { name: 'Arm', parent: 0, rest: { move: [1, 2, 3], turn: [0, 0, 1, 0], stretch: [1, 1, 1] } },
        ]);
        expect(() => readSkeleton(animationFile([{ name: 'x' }]), 's')).toThrow('s: no hkaSkeleton');
    });
});

describe('readFirstPose (SU-36)', () => {
    /* a second track after the one under test: it reads right only where the first ended right */
    const NEXT: FakeTrack = { name: 'Next', masks: [1 << 2, 0x07, 0, 0], data: floats(7, 8, 9) };
    const nextReads = (track: FakeTrack) => close(readFirstPose(animationFile([track, NEXT]), 'a').get('Next')?.move, [7, 8, 9]);

    it('leaves a track with nothing in it where a bone rests, and reads a still one', () => {
        expect(first({ name: 'Arm' })).toEqual({ move: [0, 0, 0], turn: [0, 0, 0, 1], stretch: [1, 1, 1] });
        const still: FakeTrack = { name: 'Arm', masks: [1 << 2, 0x05, 0x01, 0x02], data: [...floats(4, 6), ...packedTurn(3, false, [0, QUARTER, 0]), 0, 0, 0, ...floats(2)] };
        const pose = first(still);
        close(pose?.move, [4, 0, 6]);
        close(pose?.turn, [0, QUARTER, 0, QUARTER]);
        close(pose?.stretch, [1, 2, 1]);
        nextReads(still);
    });

    it('takes the first point of a curve, of one byte or two, past the rest of its points', () => {
        /* two points, of degree 1: x along the curve from -1 to 1, z still at 5 */
        const head = [1, 0, 1, 0, 0, 9, 9, 0];
        const bytes: FakeTrack = { name: 'Arm', masks: [1 << 2, 0x14, 0, 0], data: [...head, ...floats(-1, 1), ...floats(5), 51, 255, 0, 0] };
        close(first(bytes)?.move, [-0.6, 0, 5]);
        nextReads(bytes);
        const words: FakeTrack = { name: 'Arm', masks: [1 | (1 << 2), 0x14, 0, 0], data: [...head, ...floats(-1, 1), ...floats(5), 0xcc, 0xcc, 0xff, 0xff] };
        close(first(words)?.move, [0.6, 0, 5]);
        nextReads(words);
    });

    it('takes the first turn of a curve, whichever part of it is left out, and its sign', () => {
        const curve: FakeTrack = {
            name: 'Arm',
            masks: [1 << 2, 0, 0xf0, 0],
            data: [1, 0, 1, 0, 0, 9, 9, ...packedTurn(0, true, [0, QUARTER, 0]), ...packedTurn(3, false, [0, 0, 0]), 0, 0, 0],
        };
        close(first(curve)?.turn, [-QUARTER, 0, QUARTER, 0]);
        nextReads(curve);
    });

    it('knows its bones by their names, whatever the tool that made it added', () => {
        const names = [...readFirstPose(animationFile([{ name: 'Hips_AnimationTrack' }, { name: 'EG_Spine' }, { name: 'Head' }]), 'a').keys()];
        expect(names).toEqual(['Hips', 'Spine', 'Head']);
    });

    it('refuses turns packed another way, and a curve that starts past its first point', () => {
        expect(() => first({ name: 'Arm', masks: [2 << 2, 0, 0x01, 0], data: [0, 0, 0, 0, 0, 0, 0, 0] })).toThrow("a: turns packed in a way this doesn't read (2)");
        expect(() => first({ name: 'Arm', masks: [1 << 2, 0x10, 0, 0], data: [1, 0, 1, 0, 3, 9, 9, 0, ...floats(0, 1), 0, 0, 0, 0] })).toThrow("a: a curve that doesn't start on its first point");
    });
});

describe('a posed body (SU-36)', () => {
    const bones = readSkeleton(skeletonFile([{ name: 'Root' }, { name: 'Arm', parent: 0, move: [1, 0, 0] }, { name: 'Hand', parent: 1, move: [1, 0, 0] }]), 's');
    /* the arm raised a quarter turn about z, and moved */
    const raised = new Map([['Arm', { move: [5, 0, 0], turn: [0, 0, QUARTER, QUARTER], stretch: [1, 1, 1] }]] as const);
    const placeOf = (matrices: ReadonlyMap<string, readonly number[]>, name: string) => [3, 7, 11].map(i => matrices.get(name)?.[i] ?? NaN);

    it("hangs each bone from its parent's, the pose's bones moved and the others at rest", () => {
        const matrices = boneMatrices(bones, raised);
        close(placeOf(matrices, 'Arm'), [5, 0, 0]);
        close(placeOf(matrices, 'Hand'), [5, 1, 0]);
    });

    it("takes only the turns of another body's animation", () => {
        close(placeOf(boneMatrices(bones, keepLengths(bones, raised)), 'Hand'), [1, 1, 0]);
    });

    it('moves a node with its bone, one with no bone with its nearest parent that has one, and any other not at all', () => {
        const at = (x: number) => [1, 0, 0, -x, 0, 1, 0, 0, 0, 0, 1, 0];
        const nodes = [
            { name: 'Root', parent: undefined, toNode: at(0) },
            { name: 'Arm', parent: 0, toNode: at(1) },
            { name: 'Sleeve', parent: 1, toNode: at(1.5) },
            { name: 'Prop', parent: undefined, toNode: at(9) },
        ];
        const moves = nodeMoves({ nodes, meshes: [] }, boneMatrices(bones, raised));
        /* the arm's own place at rest goes to its place in the pose */
        close(moves[1], matrixOf({ move: [5, -1, 0], turn: [0, 0, QUARTER, QUARTER], stretch: [1, 1, 1] }));
        expect(moves[2]).toEqual(moves[1]);
        close(moves[3], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    });
});
