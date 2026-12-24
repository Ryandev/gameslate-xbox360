import { describe, expect, it } from 'vitest';
import type { Rgba } from './dds.js';
import type { Material, Mesh, MeshKind, Vertex } from './model.js';
import { STILL_HEIGHT, STILL_WIDTH, drawStill } from './still.js';

const STAY = [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]];
const AHEAD = { turn: 0, above: 0 };

/* an upright rectangle facing the viewer, its picture across it once */
function board(material: string, [x0, x1, y0, y1, z]: readonly [number, number, number, number, number], o: { kind?: MeshKind; normal?: readonly [number, number, number] } = {}): Mesh {
    const corner = (x: number, y: number, u: number, v: number): Vertex => ({ position: [x, y, z], normal: o.normal ?? [0, 0, 1], uv: [u, v], bones: [[0, 1]] });
    return { material, kind: o.kind ?? 'solid', vertices: [corner(x0, y0, 0, 1), corner(x1, y0, 1, 1), corner(x0, y1, 0, 0), corner(x1, y1, 1, 0)], triangles: [[0, 1, 2], [2, 1, 3]] };
}

const plain = (o: Partial<Material> = {}): Material => ({ picture: undefined, glow: false, colour: [1, 1, 1], edge: undefined, ...o });
const RED = plain({ colour: [1, 0, 0] });
const BLUE = plain({ colour: [0, 0, 1] });

function draw(meshes: readonly Mesh[], materials: Record<string, Material>, pictures: Record<string, Rgba> = {}, view = AHEAD) {
    const need = <T>(from: Record<string, T>, name: string): T => {
        const found = from[name];
        if (!found) throw new Error(`no ${name}`);
        return found;
    };
    const picture = drawStill({ meshes, moves: STAY }, { material: n => need(materials, n), picture: n => need(pictures, n) }, view);
    /* a pixel by its share of the picture's width and height */
    const at = (x: number, y: number) => {
        const p = (Math.floor(y * picture.height) * picture.width + Math.floor(x * picture.width)) * 4;
        return [...picture.pixels.subarray(p, p + 4)];
    };
    return { ...picture, at };
}

describe('drawStill (SU-36)', () => {
    it('fills the most a picture may be, by its width or its height, with nothing behind it', () => {
        const wide = draw([board('red', [0, 4, 0, 1, 0])], { red: RED });
        expect([wide.width, wide.height]).toEqual([STILL_WIDTH, STILL_WIDTH / 4]);
        const tall = draw([board('red', [0, 1, 0, 1, 0]), board('red', [0, 0.5, 1, 2, 0])], { red: RED });
        expect([tall.width, tall.height]).toEqual([STILL_HEIGHT / 2, STILL_HEIGHT]);
        expect(tall.at(0.25, 0.25)[3]).toBe(255);
        expect(tall.at(0.75, 0.25)).toEqual([0, 0, 0, 0]);
    });

    it('shows the nearer mesh, whichever comes first', () => {
        const [near, far] = [board('red', [0, 1, 0, 1, 1]), board('blue', [0, 2, 0, 1, 0])];
        for (const meshes of [[near, far], [far, near]]) {
            const { at } = draw(meshes, { red: RED, blue: BLUE });
            expect(at(0.25, 0.5).map(v => v > 0)).toEqual([true, false, false, true]);
            expect(at(0.75, 0.5).map(v => v > 0)).toEqual([false, false, true, true]);
        }
    });

    /* a picture whose left half is green and whose right half is clear */
    const HALF: Rgba = { width: 8, height: 8, pixels: Uint8Array.from({ length: 256 }, (_, i) => (((i >> 2) & 7) < 4 ? [0, 255, 0, 255] : [0, 255, 0, 0])[i & 3] ?? 0) };

    it("cuts a cutout by its picture's clear parts, and a solid not", () => {
        const materials = { leaf: plain({ picture: 'half' }), blue: BLUE };
        const behind = board('blue', [0, 1, 0, 1, 0]);
        const cut = draw([behind, board('leaf', [0, 1, 0, 1, 1], { kind: 'cutout' })], materials, { half: HALF });
        expect(cut.at(0.25, 0.5).map(v => v > 0)).toEqual([false, true, false, true]);
        expect(cut.at(0.75, 0.5).map(v => v > 0)).toEqual([false, false, true, true]);
        const solid = draw([behind, board('leaf', [0, 1, 0, 1, 1])], materials, { half: HALF });
        expect(solid.at(0.75, 0.5).map(v => v > 0)).toEqual([false, true, false, true]);
    });

    it('lays a see-through mesh over what is behind it, and none in front', () => {
        const GLASS: Rgba = { width: 1, height: 1, pixels: Uint8Array.of(255, 0, 0, 128) };
        const materials = { glass: plain({ picture: 'glass' }), blue: BLUE };
        const over = draw([board('glass', [0, 1, 0, 1, 1], { kind: 'clear' }), board('blue', [0, 0.5, 0, 1, 0])], materials, { glass: GLASS });
        const [r = 0, , b = 0, a] = over.at(0.25, 0.5);
        expect([r > 100, b > 100, a]).toEqual([true, true, 255]);
        expect(over.at(0.75, 0.5)[3]).toBe(128);
        const GREEN: Rgba = { width: 1, height: 1, pixels: Uint8Array.of(0, 255, 0, 128) };
        const panes = [board('glass', [0, 1, 0, 1, 1], { kind: 'clear' }), board('green', [0, 1, 0, 1, 0], { kind: 'clear' })];
        for (const meshes of [panes, [...panes].reverse()]) {
            const [red = 0, green = 0] = draw(meshes, { ...materials, green: plain({ picture: 'green' }) }, { glass: GLASS, green: GREEN }).at(0.25, 0.5);
            expect(red).toBeGreaterThan(green);
        }
        const under = draw([board('glass', [0, 1, 0, 1, 0], { kind: 'clear' }), board('blue', [0, 1, 0, 1, 1])], materials, { glass: GLASS });
        expect(under.at(0.25, 0.5)[0]).toBe(0);
    });

    it('leaves a glow out, of its size too, and refuses a character of nothing else', () => {
        const glow = plain({ glow: true });
        const picture = draw([board('red', [0, 1, 0, 1, 0]), board('glow', [0, 9, 0, 1, 1])], { red: RED, glow });
        expect([picture.width, picture.height]).toEqual([STILL_HEIGHT, STILL_HEIGHT]);
        expect(() => draw([board('glow', [0, 1, 0, 1, 0])], { glow })).toThrow('a character with nothing to draw');
    });

    it('lights what faces up more than what faces down, and shines an edge turned away in its own colour', () => {
        const grey = plain({ colour: [0.4, 0.4, 0.4] });
        const lit = (normal: readonly [number, number, number]) => draw([board('grey', [0, 1, 0, 1, 0], { normal })], { grey }).at(0.5, 0.5)[0] ?? 0;
        expect(lit([0, 1, 0])).toBeGreaterThan(lit([0, -1, 0]) + 50);
        const black: Rgba = { width: 1, height: 1, pixels: Uint8Array.of(0, 0, 0, 255) };
        const edged = plain({ picture: 'black', edge: [0, 1, 0.5] });
        const shine = (normal: readonly [number, number, number]) => draw([board('edged', [0, 1, 0, 1, 0], { normal })], { edged }, { black }).at(0.5, 0.5);
        expect(shine([0, 0, 1])).toEqual([0, 0, 0, 255]);
        expect(shine([1, 0, 0])).toEqual([0, 150, 75, 255]);
    });

    it('moves each corner with its nodes, by their weights, and is seen from where it is told', () => {
        const base = board('red', [0, 1, 0, 1, 0]);
        const right = [1, 0, 0, 2, 0, 1, 0, 0, 0, 0, 1, 0];
        const mesh: Mesh = { ...base, vertices: base.vertices.map((v, i) => (i % 2 ? { ...v, bones: [[0, 0.5], [1, 0.5]] } : v)) };
        const look = { material: () => RED, picture: () => HALF };
        const moved = drawStill({ meshes: [mesh], moves: [...STAY, right] }, look, AHEAD);
        /* its right side goes half of 2 further: twice as wide as high */
        expect(moved.width / moved.height).toBeCloseTo(2, 1);
        const turned = draw([base], { red: RED }, {}, { turn: 60, above: 0 });
        expect(turned.width / turned.height).toBeCloseTo(0.5, 1);
    });
});
