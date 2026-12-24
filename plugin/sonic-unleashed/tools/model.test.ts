import { describe, expect, it } from 'vitest';
import { type FakeMesh, materialFiles, modelFile } from '../fixtures/fake-model.js';
import { readMaterial, readModel } from './model.js';

const SQUARE: FakeMesh = {
    material: 'skin',
    vertices: [{ at: [0, 0, 0] }, { at: [1, 0, 0], uv: [1, 0] }, { at: [0, 1, 0], uv: [0, 1] }, { at: [1, 1, 0], uv: [1, 0.5] }],
    strip: [0, 1, 2, 3],
};

describe('readModel (SU-36)', () => {
    it.each([2, 4, 5] as const)("reads version %i's meshes of each kind and its nodes", version => {
        const model = readModel(
            modelFile({
                version,
                nodes: [{ name: 'Root' }, { name: 'Arm', parent: 0, at: [2, 3, 4] }],
                meshes: [SQUARE, { ...SQUARE, material: 'fur', kind: 'cutout' }, { ...SQUARE, material: 'glass', kind: 'clear' }],
            }),
            'm',
        );
        expect(model.meshes.map(m => [m.material, m.kind])).toEqual([['skin', 'solid'], ['glass', 'clear'], ['fur', 'cutout']]);
        expect(model.nodes).toEqual([
            { name: 'Root', parent: undefined, toNode: [1, 0, 0, -0, 0, 1, 0, -0, 0, 0, 1, -0] },
            { name: 'Arm', parent: 0, toNode: [1, 0, 0, -2, 0, 1, 0, -3, 0, 0, 1, -4] },
        ]);
    });

    it('turns a strip into triangles all facing one way, a new one after each break, none from a doubled corner', () => {
        const mesh = (strip: readonly number[]) => readModel(modelFile({ meshes: [{ ...SQUARE, strip }] }), 'm').meshes[0]?.triangles;
        expect(mesh([0, 1, 2, 3])).toEqual([[0, 1, 2], [2, 1, 3]]);
        expect(mesh([0, 1, 2, 0xffff, 1, 3, 2])).toEqual([[0, 1, 2], [1, 3, 2]]);
        expect(mesh([0, 1, 1, 2, 3])).toEqual([[1, 2, 3]]);
        expect(() => mesh([0, 1, 9])).toThrow('m: a corner 9 of 4');
    });

    it('reads a direction and a place in either way of storing them', () => {
        const normal = [0, -1, 0] as const;
        const read = (packed: boolean) => readModel(modelFile({ meshes: [{ ...SQUARE, normal, ...(packed ? { packed: true as const } : {}) }] }), 'm').meshes[0]?.vertices[3];
        for (const packed of [false, true]) {
            const v = read(packed);
            expect(v?.position).toEqual([1, 1, 0]);
            expect(v?.uv).toEqual([1, 0.5]);
            v?.normal.forEach((n, k) => expect(n).toBeCloseTo(normal[k] ?? NaN, 2));
        }
        const far = readModel(modelFile({ meshes: [{ ...SQUARE, packed: true, vertices: [{ at: [0, 0, 0], uv: [-0.5, 0] }], strip: [] }] }), 'm');
        expect(far.meshes[0]?.vertices[0]?.uv).toEqual([-0.5, 0]);
    });

    it("gives each vertex its nodes through the mesh's own list, their weights adding up to 1", () => {
        const nodes = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
        const mesh = (bones: ReadonlyArray<readonly [number, number]>) =>
            readModel(modelFile({ nodes, meshes: [{ ...SQUARE, nodes: [2, 1], vertices: [{ at: [0, 0, 0], bones }], strip: [] }] }), 'm').meshes[0]?.vertices[0]?.bones;
        expect(mesh([[0, 51], [1, 153]])).toEqual([[2, 0.25], [1, 0.75]]);
        expect(mesh([])).toEqual([[2, 1]]);
        expect(() => mesh([[5, 255]])).toThrow('m: a vertex on bone 5 of 2');
    });

    it('refuses a version it has not seen, and a file cut short', () => {
        const file = modelFile({ meshes: [SQUARE] });
        expect(() => readModel(file.slice(0, 200), 'm')).toThrow(/^m: a read at \d+ past its 200 bytes$/);
        file[7] = 3;
        expect(() => readModel(file, 'm')).toThrow("m: a model of version 3, which this doesn't read");
    });
});

describe('readMaterial (SU-36)', () => {
    const read = (o: Parameters<typeof materialFiles>[1]) => readMaterial(new Map(Object.entries(materialFiles('skin', o))), 'skin');

    it('finds the picture of its own colours among its textures', () => {
        expect(read({ picture: 'skin_dif' })).toEqual({ picture: 'skin_dif.dds', glow: false, colour: [1, 1, 1], edge: undefined });
        expect(read({}).picture).toBeUndefined();
    });

    it("evens out the game's colours: past full to their hue, a machine's halved one doubled, a dark paint dark, black shown", () => {
        const colour = (diffuse: readonly [number, number, number]) => read({ colours: { diffuse } }).colour;
        expect(colour([4, 2, 1])).toEqual([1, 0.5, 0.25]);
        expect(colour([0.5, 0.5, 0.5])).toEqual([1, 1, 1]);
        expect(colour([0.125, 0, 0])).toEqual([0.25, 0, 0]);
        expect(colour([0, 0, 0])).toEqual([1, 1, 1]);
        expect(read({ colours: { g_FalloffColor1: [-1, 1, 2] } }).edge).toEqual([0, 0.5, 1]);
        expect(read({ colours: { g_FalloffColor1: [-1, 0, 0] } }).edge).toBeUndefined();
    });

    it('needs no picture for a glow, and says which file any other lacks', () => {
        const only = (glow: boolean) => {
            const material = materialFiles('skin', { glow })['skin.material'];
            return () => readMaterial(new Map(material ? [['skin.material', material]] : []), 'skin');
        };
        expect(only(true)()).toMatchObject({ glow: true, picture: undefined });
        expect(only(false)).toThrow('skin: no skin_set.texset beside its model');
    });
});
