import { describe, expect, it } from 'vitest';
import { floorBody, hkxFile } from '../fixtures/fake-havok.js';
import { facingUp } from './ground.js';
import { collisionMeshes, type Triangle } from './havok.js';

const ONE = { vertices: [[0, 0, 0], [1, 0, 0], [0, 0, 2]], triangles: [[0, 2, 1]] } as const;

describe("a stage's collision", () => {
    it.each(['mesh', 'simple'] as const)("reads a %s body's triangles by their own corners, the padding word aside, and its material", shape => {
        expect(collisionMeshes(hkxFile([{ ...ONE, shape, material: 12 }]))).toEqual([{ material: 12, triangles: [[[0, 0, 0], [0, 0, 2], [1, 0, 0]]] }]);
    });

    it('places each body by its own axes and position', () => {
        /* a quarter turn about y: the body's x runs along the world's -z, its z along the world's x */
        const [mesh] = collisionMeshes(hkxFile([{ ...ONE, at: [10, 5, 20], axes: [[0, 0, -1], [0, 1, 0], [1, 0, 0]] }]));
        expect(mesh?.triangles).toEqual([[[10, 5, 20], [12, 5, 20], [10, 5, 19]]]);
    });

    it('reads a mesh under a list, and a body that names no material as having none', () => {
        expect(collisionMeshes(hkxFile([{ ...ONE, listed: true }]))).toEqual([{ material: undefined, triangles: [[[0, 0, 0], [0, 0, 2], [1, 0, 0]]] }]);
    });

    it("reads every part of a mesh, each by its own corners, and every shape of a list", () => {
        const second = { vertices: [[5, 1, 5], [6, 1, 5], [5, 1, 7]], triangles: [[0, 2, 1]] } as const;
        const [mesh, list] = collisionMeshes(hkxFile([
            { ...ONE, moreParts: [second, ONE] },
            { ...ONE, listed: true, listedWith: [{ shape: 'box', half: [1, 2, 1] }, { shape: 'box', half: [1, 3, 1], movedBy: [9, 0, 0] }] },
        ]));
        const first = [[0, 0, 0], [0, 0, 2], [1, 0, 0]];
        expect(mesh?.triangles).toEqual([first, [[5, 1, 5], [5, 1, 7], [6, 1, 5]], first]);
        expect(list?.triangles[0]).toEqual(first);
        expect(topOf(list?.triangles.slice(1))).toEqual({ x: [-1, 10], y: [2, 3], z: [-1, 1], area: 8 });
    });

    /* a block's top: its triangles that face up, their corners' extent and height, and their area */
    const topOf = (triangles: readonly Triangle[] = []) => {
        const up = triangles.filter(t => facingUp(t) > 0.5);
        const [xs, ys, zs] = ([0, 1, 2] as const).map(axis => up.flatMap(t => t.map(p => Math.round(p[axis] * 1000) / 1000)));
        const area = up.reduce((sum, [a, b, c]) => sum + Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2, 0);
        return { x: [Math.min(...(xs ?? [])), Math.max(...(xs ?? []))], y: [Math.min(...(ys ?? [])), Math.max(...(ys ?? []))], z: [Math.min(...(zs ?? [])), Math.max(...(zs ?? []))], area: Math.round(area * 1000) / 1000 };
    };

    it("reads a box's faces outwards, moved and turned within its body, as one of a list too", () => {
        const box = { shape: 'box', half: [3, 2, 5] } as const;
        const quarter = [[0, 0, -1], [0, 1, 0], [1, 0, 0]] as const;
        const tops = collisionMeshes(hkxFile([box, { ...box, movedBy: [10, 1, 20], at: [100, 0, 0] }, { ...box, movedBy: [10, 1, 20], turnedTo: quarter, listed: true }])).map(m => topOf(m.triangles));
        expect(tops).toEqual([
            { x: [-3, 3], y: [2, 2], z: [-5, 5], area: 60 },
            { x: [107, 113], y: [3, 3], z: [15, 25], area: 60 },
            { x: [5, 15], y: [3, 3], z: [17, 23], area: 60 },
        ]);
    });

    it("reads a convex block's faces from its points alone, whatever their order and however many lie on a face", () => {
        /* a slab with a corner cut off its top, a point in the middle of its top and one inside it */
        const vertices = [[4, 2, 2], [2, 2, 2], [0, 2, 0], [0, 0, 0], [2, 1, 1], [4, 2, 0], [4, 0, 0], [0, 2, 4], [2, 2, 4], [4, 0, 4], [0, 0, 4]] as const;
        for (const points of [vertices, [...vertices].reverse()]) {
            const [mesh] = collisionMeshes(hkxFile([{ shape: 'convex', vertices: points }]));
            const flat = (mesh?.triangles ?? []).filter(t => facingUp(t) > 0.99);
            expect(topOf(flat)).toEqual({ x: [0, 4], y: [2, 2], z: [0, 4], area: 14 });
        }
    });

    it('reads a block with no thickness as a sheet seen from both sides, and refuses one that is a line', () => {
        const flat = [[0, 1, 0], [4, 1, 0], [2, 1, 1], [4, 1, 4], [0, 1, 4]] as const;
        for (const body of [{ shape: 'convex', vertices: flat }, { shape: 'box', half: [2, 0, 2], movedBy: [2, 1, 2] }] as const) {
            const [mesh] = collisionMeshes(hkxFile([body]));
            expect(topOf(mesh?.triangles)).toEqual({ x: [0, 4], y: [1, 1], z: [0, 4], area: 16 });
            expect(mesh?.triangles.filter(t => facingUp(t) < -0.99)).toHaveLength((mesh?.triangles.length ?? 0) / 2);
        }
        expect(() => collisionMeshes(hkxFile([{ shape: 'convex', vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0]] }]))).toThrow(/a block that is a line/);
    });

    it('reads the blocks a mesh holds beside its triangles, and refuses a set of them moved', () => {
        const blocks = [{ shape: 'box', half: [3, 2, 5], movedBy: [10, 1, 20] }, { shape: 'box', half: [1, 1, 1], movedBy: [30, 0, 0] }] as const;
        const [mesh] = collisionMeshes(hkxFile([{ ...ONE, blocks, at: [100, 0, 0] }]));
        expect(mesh?.triangles[0]).toEqual([[100, 0, 0], [100, 0, 2], [101, 0, 0]]);
        expect(topOf(mesh?.triangles.slice(1))).toEqual({ x: [107, 131], y: [1, 3], z: [-1, 25], area: 64 });
        expect(() => collisionMeshes(hkxFile([{ ...ONE, blocks, blocksMovedBy: [0, 1, 0] }]))).toThrow(/blocks turned or moved/);
    });

    it('takes the material a name ends in where the property is 0 or missing, and the property over the name', () => {
        const materials = [{ material: 0, name: 'fall_mat14_mat12' }, { name: 'sea_mat2_@x' }, { material: 3, name: 'rock_mat5' }, { name: 'rock' }].map(b => ({ ...ONE, ...b }));
        expect(collisionMeshes(hkxFile(materials)).map(m => m.material)).toEqual([12, 2, 3, undefined]);
    });

    it('leaves out a round post, and reads the bodies beside it', () => {
        expect(collisionMeshes(hkxFile([{ shape: 'hkpCylinderShape', material: 1 }, floorBody(0, 1, 0, 1, 0, 3)])).map(m => m.material)).toEqual([3]);
    });

    it.each(['hkpCylinderShape', 'hkpCapsuleShape', 'hkpSphereShape'] as const)('leaves out a %s beside a floor', shape => {
        expect(collisionMeshes(hkxFile([{ shape }, floorBody(0, 1, 0, 1, 0, 3)])).map(m => m.material)).toEqual([3]);
    });

    it('refuses a file for another machine, and a block of more points than it holds', () => {
        for (const [at, value] of [[16, 8], [17, 1]] as const) {
            const other = hkxFile([ONE]);
            other[at] = value;
            expect(() => collisionMeshes(other)).toThrow(/Xbox 360/);
        }
        expect(() => collisionMeshes(hkxFile([{ shape: 'convex', vertices: [[0, 0, 0]], pointsSaid: 5 }]))).toThrow(/a block of 5 points in 1 fours/);
    });

    it('refuses what it does not know: another file, another Havok, another shape, a corner past the points', () => {
        expect(() => collisionMeshes(new Uint8Array(256))).toThrow(/not a Havok packfile/);
        expect(() => collisionMeshes(hkxFile([ONE], 'Havok-6.0.0-r1'))).toThrow(/Havok-6\.0\.0-r1/);
        expect(() => collisionMeshes(hkxFile([{ shape: 'hkpSampledHeightFieldShape' }]))).toThrow(/doesn't know: hkpSampledHeightFieldShape/);
        expect(() => collisionMeshes(hkxFile([{ ...ONE, triangles: [[0, 2, 3]] }]))).toThrow(/corner 3 of 3/);
        expect(() => collisionMeshes(hkxFile([{ ...ONE, triangles: [] }]))).toThrow(/mesh part 0 with no triangles/);
        expect(() => collisionMeshes(hkxFile([{ ...ONE, at: [0, NaN, 0] }]))).toThrow(/number that isn't one/);
        expect(() => collisionMeshes(hkxFile([]))).toThrow(/no body that has a face/);
    });
});
