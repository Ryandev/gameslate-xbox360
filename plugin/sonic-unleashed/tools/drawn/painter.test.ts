import { describe, expect, it } from 'vitest';
import { Engine } from './engine.js';
import { buildKernel } from '../../../../tools/kernel/build.js';
import { kernelFrom } from '../../../../tools/kernel/native.js';
import { kernelAsSource } from '../../../../tools/kernel/source.js';
import type { Triangle } from '../havok.js';
import { paintMap, REACH, type LightPart, type Piece, type Scene } from './painter.js';

/* a hand-made square: 1 unit is 1 pixel, so the picture can be read off */
const FRAME = { scale: 1, tx: 0, ty: 0 };
const SIDE = 200;
const AS_IT_IS = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
const square = (from: number, to: number, y: number): Triangle[] => {
    const p = (x: number, z: number) => [x, y, z] as const;
    return [[p(from, from), p(from, to), p(to, from)], [p(to, from), p(from, to), p(to, to)]];
};

/* a picture of 4 x 4 blocks, each one colour (565) and alpha, as a DXT5 .dds */
function dds(blocks: ReadonlyArray<readonly [colour: number, alpha: number]>): Uint8Array {
    const v = new DataView(new ArrayBuffer(128 + blocks.length * 16));
    v.setUint32(0, 0x20534444, true);
    v.setUint32(12, 4, true);
    v.setUint32(16, blocks.length * 4, true);
    v.setUint32(84, 0x35545844, true);
    blocks.forEach(([colour, alpha], i) => {
        v.setUint8(128 + i * 16, alpha);
        v.setUint16(136 + i * 16, colour, true);
    });
    return new Uint8Array(v.buffer);
}
const GREEN = 25 << 5;
const RED = 12 << 11;
const HALF_ONE = 0x3c00;
const HALF_THREE = 0x4200;

interface Slab {
    readonly colour: number;
    readonly alpha?: number;
    readonly over?: number;
    readonly from: number;
    readonly to: number;
    readonly y: number;
    /** where its lowest corner is, out of sight on the same spot, when it's a thing and not a sheet */
    readonly foot?: number;
    readonly up?: number;
    readonly kind?: Piece['kind'];
    /** a corner's colour, alpha first */
    readonly tint?: readonly [number, number, number, number];
}

describe.each([['compiled', kernelFrom(buildKernel())], ['as source', kernelAsSource]])('paintMap, the kernel %s', (_, kernel) => {
    const engine = new Engine(kernel);
    const picture = (blocks: Parameters<typeof dds>[0]) => {
        const bytes = dds(blocks);
        return engine.ask('made up', 'picture', engine.put('made up', bytes), bytes.length);
    };
    /* a slab as the game's files hold one: a corner is its place, facing, picture place, light place, colour */
    const slab = ({ colour, alpha = 255, over, from, to, y, foot, up = 1, kind = 'solid', tint = [255, 255, 255, 255] }: Slab): Piece => {
        const v = new DataView(new ArrayBuffer(4 * 28 + 8));
        [[from, from], [from, to], [to, from], [to, to]].forEach(([x = 0, z = 0], i) => {
            [x, y, z].forEach((n, q) => v.setFloat32(i * 28 + q * 4, n));
            v.setUint32(i * 28 + 12, ((up * 1023) & 2047) << 11);
            v.setUint16(i * 28 + 16, x === from ? 0 : HALF_THREE);
            v.setUint16(i * 28 + 18, z === from ? 0 : HALF_ONE);
            v.setUint32(i * 28 + 20, 0);
            tint.forEach((n, q) => v.setUint8(i * 28 + 24 + q, n));
            v.setUint16(112 + i * 2, i);
        });
        const file = new Uint8Array(112 + 28 + 8);
        file.set(new Uint8Array(v.buffer, 0, 112));
        /* a fifth corner no triangle has: it only makes the thing as tall as it is */
        file.copyWithin(112, 0, 28);
        new DataView(file.buffer).setFloat32(116, foot ?? y);
        file.set(new Uint8Array(v.buffer, 112), 140);
        const at = engine.put('made up', file);
        const second = over === undefined ? 0 : picture([[over, 255]]);
        return { kind, corners: at, count: 5, stride: 28, place: 0, facing: 12, colour: 24, light: 20, uv: 16, uv2: 16, strip: at + 140, stripLength: 4, first: picture([[colour, alpha]]), second, blends: second !== 0 };
    };
    const paint = (slabs: readonly Slab[], { ground = square(50, 150, 0), water = [] as Triangle[], rest = [] as Triangle[], light = undefined as LightPart | undefined } = {}) =>
        engine.within(() => {
            const scene: Scene = draw => draw({ models: slabs.map(s => [slab(s)]), standing: slabs.map((_s, model) => ({ model, matrix: AS_IT_IS, light })) });
            const { pixels, stats } = paintMap(engine, FRAME, 1, SIDE, ground, water, scene, rest);
            return { stats, pixels, at: (x: number, y: number) => [...pixels.subarray((y * SIDE + x) * 4, (y * SIDE + x) * 4 + 4)] };
        });
    const slabbed = (s: Slab, change: (piece: Piece) => Piece) => () =>
        engine.within(() => paintMap(engine, FRAME, 1, SIDE, square(50, 150, 0), [], draw => draw({ models: [[change(slab(s))]], standing: [{ model: 0, matrix: AS_IT_IS, light: undefined }] })));
    const GRASS: Slab = { colour: GREEN, from: 0, to: SIDE, y: 0 };

    it("paints exactly the outline's ground, and no more than REACH past it, dark", () => {
        const { at } = paint([GRASS]);
        expect(at(50, 100)[1]).toBeGreaterThan(80);
        expect(at(149, 100)[1]).toBeGreaterThan(80);
        expect(at(49, 100)[1]).toBeLessThan(at(50, 100)[1] ?? 0);
        expect(at(50 - REACH - 1, 100)).toEqual([0, 0, 0, 0]);
    });

    it('cuts away a roof over ground that shows, and an underside nobody sees', () => {
        const { at } = paint([{ colour: RED, from: 0, to: SIDE, y: 40 }, { colour: RED, from: 0, to: SIDE, y: 1, up: -1 }, GRASS]);
        expect(at(100, 100)[0]).toBe(0);
        expect(at(100, 100)[1]).toBeGreaterThan(80);
    });

    it('SU-44: paints the floor of a hall and not its roof, and a floor nobody is known to walk where it is the only one', () => {
        const { at } = paint([{ colour: RED, from: 0, to: SIDE, y: 40 }, { ...GRASS, to: 160 }], { rest: square(100, 180, 40) });
        expect(at(120, 120)[0]).toBe(0);
        expect(at(120, 120)[1]).toBeGreaterThan(80);
        expect(at(170, 170)[0]).toBeGreaterThan(30);
    });

    it('SU-38: draws a small thing to its top, never cut open at head height', () => {
        /* as tall as a barrel is: its top is past head height, its foot on the ground */
        const { at } = paint([GRASS, { colour: RED, from: 98, to: 102, y: 4, foot: 0 }, { colour: RED, from: 60, to: 80, y: 4, foot: 0 }]);
        expect(at(100, 100)[0]).toBeGreaterThan(30);
        expect(at(70, 70)[0]).toBe(0);
    });

    it('SU-42: refuses more corners than a strip can name, and a picture of an impossible size, never writing past its room', () => {
        /* enough memory for all of them to be read */
        engine.within(() => engine.alloc('room', 65537 * 28 * 2));
        const many = slabbed(GRASS, piece => ({ ...piece, count: 65537 }));
        expect(() => many()).toThrow('drawAll');
        expect(slabbed(GRASS, piece => ({ ...piece, count: 3 }))).toThrow('drawAll');
        for (const side of [0, 3, -4, 16384]) {
            const bytes = dds([[RED, 255]]);
            new DataView(bytes.buffer).setInt32(16, side, true);
            expect(() => engine.within(() => engine.ask('made up', 'picture', engine.put('made up', bytes), bytes.length))).toThrow('picture');
        }
    });

    it('SU-42: refuses a strip too long to have room for its triangles, and takes the longest it allows, drawn now or put off', () => {
        const MOST = 2 ** 20;
        for (const kind of ['solid', 'clear'] as const) {
            /* one corner over and over: no triangle, so only its length can be refused */
            const long = (stripLength: number) => slabbed(GRASS, piece => ({ ...piece, kind, strip: engine.put('a long strip', new Uint8Array((MOST + 1) * 2)), stripLength }));
            expect(long(MOST), kind).not.toThrow();
            expect(long(MOST + 1), kind).toThrow('drawAll');
            expect(long(-1), kind).toThrow('drawAll');
        }
    });

    it('shows the roof, darker, where the ground under it is never drawn', () => {
        const { at, stats } = paint([{ colour: RED, from: 90, to: 110, y: 40 }, { colour: GREEN, from: 0, to: 90, y: 0 }]);
        expect(stats.roofs).toBe(20 * 20);
        const [red = 0, green = 0] = at(100, 100);
        expect(red).toBeGreaterThan(30);
        expect(green).toBe(0);
        expect(red).toBeLessThan(at(60, 60)[1] ?? 0);
    });

    it('SU-38: keeps white water blue, darker than the land beside it can be', () => {
        const [red = 0, green = 0, blue = 0] = paint([GRASS, { colour: 0xffff, from: 0, to: 70, y: 5 }], { water: square(10, 70, 5) }).at(20, 20);
        expect(red).toBeLessThan(green);
        expect(green).toBeLessThan(blue);
        expect(blue).toBeLessThan(190);
    });

    it('leaves no hole in the ground where nothing is drawn', () => {
        expect(paint([]).at(100, 100)[3]).toBe(255);
    });

    it('is lighter where the baked light is', () => {
        const by = (x: number) => engine.within(() => paint([GRASS], { light: { picture: picture([[0, 0], [0xffff, 255]]), x, y: 0, w: 0, h: 1 } }).at(100, 100)[1] ?? 0);
        expect(by(0.9)).toBeGreaterThan(by(0.1));
    });

    it('lays what is see-through over the rest however early it comes, and leaves out what a cut-out picture has clear', () => {
        const [red = 0, green = 0] = paint([{ colour: RED, alpha: 128, from: 0, to: SIDE, y: 0.5, kind: 'clear' }, GRASS]).at(100, 100);
        expect(red).toBeGreaterThan(20);
        expect(green).toBeGreaterThan(20);
        expect(paint([GRASS, { colour: RED, alpha: 0, from: 0, to: SIDE, y: 0.5, kind: 'cutout' }]).at(100, 100)[0]).toBe(0);
    });

    it('blends two pictures by the corners, whose colour says the share', () => {
        const [red = 0, green = 0] = paint([{ ...GRASS, over: RED, tint: [0, 0, 0, 255] }]).at(100, 100);
        expect(green).toBe(0);
        expect(red).toBeGreaterThan(30);
    });

    it('SU-38: paints water, calmed, beside the ground and over it', () => {
        const { at, stats } = paint([GRASS, { colour: RED, from: 0, to: 70, y: 5 }], { water: square(10, 70, 5) });
        /* the water's 60 by 60, less where it lies over the ground */
        expect(stats.sea).toBe(60 * 60 - 20 * 20);
        expect(at(20, 20)[2]).toBeGreaterThan(40);
        const unpainted = paint([GRASS, { colour: 0, from: 0, to: 70, y: 5 }], { water: square(10, 70, 5) }).at(60, 60);
        const [red = 0, , blue = 0] = at(60, 60);
        expect(blue).toBeGreaterThan(40);
        /* higher than the ground is painted by itself: only the water lets it show */
        expect(red).toBeGreaterThan(unpainted[0] ?? 0);
        expect(at(100, 100)[2]).toBe(0);
    });
});

it('paints one busy scene to the same byte compiled and as source', () => {
    /* made-up slabs of every kind, heights and tints from one running number */
    let n = 7;
    const next = (to: number): number => (n = (n * 73 + 41) % 65521) % to;
    const scene = Array.from({ length: 60 }, () => {
        const [from, wide] = [next(150), 10 + next(80)];
        return { from, to: from + wide, y: next(8) - 3, colour: next(65521), alpha: next(256), kind: next(3), tint: [next(256), next(256), next(256), next(256)], over: next(65521), blends: next(2) };
    });
    const painted = [kernelFrom(buildKernel()), kernelAsSource].map(kernel => {
        const engine = new Engine(kernel);
        return engine.within(() => {
            const pieces = scene.map((s): Piece => {
                const v = new DataView(new ArrayBuffer(4 * 28 + 8));
                [[s.from, s.from], [s.from, s.to + 3], [s.to, s.from + 5], [s.to, s.to]].forEach(([x = 0, z = 0], i) => {
                    [x, s.y + i / 3, z].forEach((c, q) => v.setFloat32(i * 28 + q * 4, c));
                    v.setUint32(i * 28 + 12, 900 << 11);
                    v.setUint32(i * 28 + 16, 0x3c003800 + i * 0x01230217);
                    v.setUint32(i * 28 + 20, 0x38003400 + i * 0x00310047);
                    s.tint.forEach((c, q) => v.setUint8(i * 28 + 24 + q, (c + i * 40) & 255));
                    v.setUint16(112 + i * 2, i);
                });
                const at = engine.put('made up', new Uint8Array(v.buffer));
                const picture = (colour: number) => {
                    const bytes = dds([[colour, s.alpha], [colour ^ 0x5555, 255 - s.alpha]]);
                    return engine.ask('made up', 'picture', engine.put('made up', bytes), bytes.length);
                };
                return { kind: (['solid', 'clear', 'cutout'] as const)[s.kind] ?? 'solid', corners: at, count: 4, stride: 28, place: 0, facing: 12, colour: 24, light: 20, uv: 16, uv2: 20, strip: at + 112, stripLength: 4, first: picture(s.colour), second: s.blends ? picture(s.over) : 0, blends: s.blends === 1 };
            });
            const bytes = dds([[0x1234, 40], [0xfedc, 220]]);
            const light = { picture: engine.ask('made up', 'picture', engine.put('made up', bytes), bytes.length), x: 0.1, y: 0.2, w: 0.7, h: 0.6 };
            return paintMap(engine, FRAME, 1, SIDE, [...square(20, 120, 0), ...square(100, 180, 2)], square(5, 60, 1), draw => draw({ models: pieces.map(p => [p]), standing: pieces.map((_p, model) => ({ model, matrix: AS_IT_IS, light })) }));
        });
    });
    expect(painted[0]?.stats.painted).toBeGreaterThan(1000);
    expect(painted[0]?.stats.sea).toBeGreaterThan(100);
    expect(painted[0]?.stats).toEqual(painted[1]?.stats);
    expect(Buffer.compare(painted[0]?.pixels ?? new Uint8Array(), painted[1]?.pixels ?? new Uint8Array())).toBe(0);
});
