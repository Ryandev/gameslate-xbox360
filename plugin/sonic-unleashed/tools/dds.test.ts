import { describe, expect, it } from 'vitest';
import { ddsFile } from '../fixtures/fake-disc.js';
import { readDds } from './dds.js';

/* one hand-made DXT5 block: alpha endpoints, 16 three-bit alpha indices, two 5:6:5 colours and
 * 16 two-bit colour indices, all little-endian */
function block(a0: number, a1: number, alphaIndices: readonly number[], c0: number, c1: number, colourIndices: readonly number[]): Uint8Array {
    const out = new Uint8Array(16);
    const v = new DataView(out.buffer);
    out[0] = a0;
    out[1] = a1;
    let lo = 0;
    let hi = 0;
    alphaIndices.forEach((index, p) => {
        if (p < 8) lo |= index << (3 * p);
        else hi |= index << (3 * (p - 8));
    });
    for (let i = 0; i < 3; i++) {
        out[2 + i] = (lo >> (8 * i)) & 0xff;
        out[5 + i] = (hi >> (8 * i)) & 0xff;
    }
    v.setUint16(8, c0, true);
    v.setUint16(10, c1, true);
    v.setUint32(12, colourIndices.reduce((bits, index, p) => bits | (index << (2 * p)), 0) >>> 0, true);
    return out;
}

const RED = 0xf800;
const BLUE = 0x001f;
const pixel = (rgba: { width: number; pixels: Uint8Array }, x: number, y: number) => [...rgba.pixels.subarray((y * rgba.width + x) * 4, (y * rgba.width + x) * 4 + 4)];

describe('readDds', () => {
    it('decodes a block: both colours, the two thirds between them, and the eight-step alpha palette', () => {
        /* alpha indices 0, 1, 2 … 7, then 7 … 0: the second half crosses the 24-bit split */
        const alphas = [0, 1, 2, 3, 4, 5, 6, 7, 7, 6, 5, 4, 3, 2, 1, 0];
        const colours = [0, 1, 2, 3, 3, 2, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1];
        const tex = readDds(ddsFile(4, 4, block(200, 100, alphas, RED, BLUE, colours)), 't.dds');
        expect([tex.width, tex.height]).toEqual([4, 4]);
        expect(pixel(tex, 0, 0)).toEqual([255, 0, 0, 200]);
        expect(pixel(tex, 1, 0)).toEqual([0, 0, 255, 100]);
        /* (2 × 255 + 0) / 3 and (6 × 200 + 100) / 7, rounded down */
        expect(pixel(tex, 2, 0)).toEqual([170, 0, 85, 185]);
        expect(pixel(tex, 3, 0)).toEqual([85, 0, 170, 171]);
        /* row 1: alpha indices 4 … 7 */
        expect(pixel(tex, 3, 1)).toEqual([255, 0, 0, 114]);
        /* the first pixel of the second half: index 7 */
        expect(pixel(tex, 0, 2)).toEqual([255, 0, 0, 114]);
        expect(pixel(tex, 1, 2)).toEqual([255, 0, 0, 128]);
        expect(pixel(tex, 3, 3)).toEqual([0, 0, 255, 200]);
    });

    it('takes the six-step alpha palette, with 0 and 255, when the first endpoint is not above the second', () => {
        const alphas = [0, 1, 2, 5, 6, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        const tex = readDds(ddsFile(4, 4, block(50, 150, alphas, RED, RED, new Array<number>(16).fill(0))), 't.dds');
        expect([0, 1, 2, 3, 4, 5].map(x => pixel(tex, x % 4, Math.floor(x / 4))[3])).toEqual([50, 150, 70, 130, 0, 255]);
    });

    it('keeps the four-colour form when the first colour is not above the second, and rounds 5:6:5 to 8 bits', () => {
        /* BLUE < RED: DXT1 would make index 3 black here; DXT5 never does. 0x8410 is 16, 32, 16 */
        const tex = readDds(ddsFile(4, 4, block(255, 255, new Array<number>(16).fill(0), BLUE, RED, [0, 1, 2, 3, ...new Array<number>(12).fill(0)])), 't.dds');
        expect([0, 1, 2, 3].map(x => pixel(tex, x, 0).slice(0, 3))).toEqual([[0, 0, 255], [255, 0, 0], [85, 0, 170], [170, 0, 85]]);
        const mid = readDds(ddsFile(4, 4, block(255, 255, new Array<number>(16).fill(0), 0x8410, 0x8410, new Array<number>(16).fill(0))), 't.dds');
        expect(pixel(mid, 0, 0)).toEqual([132, 130, 132, 255]);
    });

        it('lays the blocks out row by row, untiled', () => {
        const solid = (c: number) => block(255, 0, new Array<number>(16).fill(0), c, c, new Array<number>(16).fill(0));
        const blocks = new Uint8Array(64);
        [RED, BLUE, BLUE, RED].forEach((c, i) => blocks.set(solid(c), i * 16));
        const tex = readDds(ddsFile(8, 8, blocks), 't.dds');
        expect(pixel(tex, 3, 3).slice(0, 3)).toEqual([255, 0, 0]);
        expect(pixel(tex, 4, 0).slice(0, 3)).toEqual([0, 0, 255]);
        expect(pixel(tex, 0, 4).slice(0, 3)).toEqual([0, 0, 255]);
        expect(pixel(tex, 7, 7).slice(0, 3)).toEqual([255, 0, 0]);
    });

    it('SU-36: reads DXT1: four colours, or three and a clear one where the first end is not the larger', () => {
        const colours = [0, 1, 2, 3, ...new Array<number>(12).fill(0)];
        const own = (c0: number, c1: number) => block(0, 0, [], c0, c1, colours).slice(8);
        const four = readDds(ddsFile(4, 4, own(RED, BLUE), 'DXT1'), 't.dds');
        expect([0, 1, 2, 3].map(x => pixel(four, x, 0))).toEqual([[255, 0, 0, 255], [0, 0, 255, 255], [170, 0, 85, 255], [85, 0, 170, 255]]);
        const three = readDds(ddsFile(4, 4, own(BLUE, RED), 'DXT1'), 't.dds');
        expect([0, 1, 2, 3].map(x => pixel(three, x, 0))).toEqual([[0, 0, 255, 255], [255, 0, 0, 255], [127, 0, 127, 255], [0, 0, 0, 0]]);
    });

    it("SU-36: reads DXT3's alphas, four bits a pixel", () => {
        const bytes = block(0, 0, [], RED, BLUE, new Array<number>(16).fill(0));
        bytes.set([0xf0, 0x08, 0, 0, 0, 0, 0, 0x50]);
        const tex = readDds(ddsFile(4, 4, bytes, 'DXT3'), 't.dds');
        expect([pixel(tex, 0, 0)[3], pixel(tex, 1, 0)[3], pixel(tex, 2, 0)[3], pixel(tex, 3, 3)[3]]).toEqual([0, 255, 136, 85]);
    });

    it('refuses a file that is no DDS, another format, or one short of its blocks', () => {
        const ok = ddsFile(4, 4, new Uint8Array(16));
        expect(() => readDds(ok.slice(0, 100), 'a.dds')).toThrow('a.dds: not a DDS texture');
        expect(() => readDds(Uint8Array.from(ok).fill(0, 0, 4), 'a.dds')).toThrow('not a DDS texture');
        expect(() => readDds(ddsFile(4, 4, new Uint8Array(16), 'DXT2'), 'a.dds')).toThrow('a.dds: not DXT1, DXT3 or DXT5');
        expect(() => readDds(ddsFile(8, 4, new Uint8Array(8), 'DXT1'), 'a.dds')).toThrow('8 bytes of blocks, short of 16');
        expect(() => readDds(ddsFile(8, 4, new Uint8Array(16)), 'a.dds')).toThrow('16 bytes of blocks, short of 32');
        expect(() => readDds(ddsFile(6, 4, new Uint8Array(32)), 'a.dds')).toThrow("6 x 4 isn't whole 4 x 4 blocks");
    });
});
