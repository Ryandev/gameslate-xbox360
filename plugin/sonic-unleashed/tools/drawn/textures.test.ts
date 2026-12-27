import { describe, expect, it } from 'vitest';
import { readDds } from '../dds.js';
import { Engine } from './engine.js';
import { buildKernel } from '../../../../tools/kernel/build.js';
import { kernelFrom } from '../../../../tools/kernel/native.js';
import { kernelAsSource } from '../../../../tools/kernel/source.js';

/* a hand-made picture: 8 x 8 blocks of made-up bytes, then its 4 x 4 copy */
function picture(five: boolean): Uint8Array {
    const size = five ? 16 : 8;
    const bytes = new Uint8Array(128 + size * 5);
    const v = new DataView(bytes.buffer);
    v.setUint32(0, 0x20534444, true);
    v.setUint32(4, 124, true);
    v.setUint32(12, 8, true);
    v.setUint32(16, 8, true);
    v.setUint32(28, 2, true);
    v.setUint32(84, five ? 0x35545844 : 0x31545844, true);
    for (let i = 128, n = 7; i < bytes.length; i++) bytes[i] = n = (n * 73 + 41) & 255;
    return bytes;
}

describe.each([['compiled', kernelFrom(buildKernel())], ['as source', kernelAsSource]])('a picture, the kernel %s', (_, kernel) => {
    const engine = new Engine(kernel);
    const decode = (bytes: Uint8Array, asked: number) => {
        const record = engine.ask('made up', 'picture', engine.put('made up', bytes), bytes.length);
        const level = engine.ask('made up', 'levelOf', record, asked);
        const side = 8 >> level;
        return { level, pixels: engine.read(engine.ask('made up', 'pixelsOf', record, level), side * side * 4) };
    };

    it.each([['DXT1', false], ['DXT5', true]])('reads a %s picture whole as the shipped reader does', (_name, five) => {
        const { pixels } = decode(picture(five), 0);
        const theirs = readDds(picture(five), 'made-up.dds');
        expect(pixels).toHaveLength(theirs.pixels.length);
        pixels.forEach((n, i) => {
            if (i % 4 === 3 || theirs.pixels[(i & ~3) + 3] !== 0) expect(Math.abs(n - (theirs.pixels[i] ?? 0))).toBeLessThanOrEqual(1);
        });
    });

    it('reads the smaller copy where it is asked for, and stops at the last', () => {
        const bytes = picture(false);
        const small = decode(bytes, 1);
        expect(small.level).toBe(1);
        const alone = new Uint8Array([...bytes.subarray(0, 128), ...bytes.subarray(128 + 4 * 8), ...bytes.subarray(128, 128 + 3 * 8)]);
        expect(small.pixels.subarray(0, 16)).toEqual(decode(alone, 0).pixels.subarray(0, 16));
        expect(decode(bytes, 9)).toEqual(small);
    });

    it("reads a DXT3 picture's colours as a DXT5's, with four bits of its own a dot for how solid it is", () => {
        const bytes = picture(true);
        bytes[87] = 0x33;
        const [three, five] = [decode(bytes, 0).pixels, decode(picture(true), 0).pixels];
        const colours = (p: Uint8Array) => p.filter((_n, i) => i % 4 !== 3);
        expect(colours(three)).toEqual(colours(five));
        const [first = 0, second = 0] = bytes.subarray(128);
        expect([3, 7, 11].map(i => three[i])).toEqual([(first & 15) * 17, (first >> 4) * 17, (second & 15) * 17]);
    });

    it('refuses a picture that ends early, and one of another kind', () => {
        expect(() => decode(picture(true).subarray(0, 150), 0)).toThrow('pixelsOf answered -1');
        expect(() => decode(new Uint8Array(200), 0)).toThrow('picture answered -1');
    });
});
