import { expect, it } from 'vitest';
import { readTerrainModel, type Paint } from './terrain.js';

const PAINT: Paint = { uv: 0, uv2: 0, first: 0, second: 0, blends: false, glow: false };
const ROOT = 32;
const STRIDE = 28;

/* a terrain model of the first layout, made by hand: one solid mesh of three corners */
function model({ corners = 3, strip = 3, colourAt = 24 } = {}): Uint8Array {
    const v = new DataView(new ArrayBuffer(ROOT + 200 + 3 * STRIDE + 6));
    const word = (at: number, value: number) => v.setUint32(ROOT + at, value);
    v.setUint32(12, ROOT);
    /* one solid mesh, at 40 through a list at 36; its material's name is empty, at 32 */
    word(0, 1);
    word(4, 36);
    word(36, 40);
    [32, strip, 200 + 3 * STRIDE, corners, STRIDE, 200, 100].forEach((value, i) => word(40 + i * 4, value));
    [[0, 0x2a23b9, 0], [12, 0x2a2190, 3], [16, 0x2c235f, 5], [colourAt, 0x1a2086, 10]].forEach(([at = 0, stored = 0, use = 0], i) => {
        v.setUint16(ROOT + 100 + i * 12 + 2, at);
        word(100 + i * 12 + 4, stored);
        v.setUint8(ROOT + 100 + i * 12 + 9, use);
    });
    v.setUint16(ROOT + 148, 0xff);
    return new Uint8Array(v.buffer);
}
const read = (bytes: Uint8Array) => readTerrainModel({ at: 1000, bytes }, () => PAINT);

it("SU-42: reads a piece by where the kernel has its file, and refuses one past the file's end or its corners' own room", () => {
    expect(read(model())).toEqual([expect.objectContaining({ kind: 'solid', corners: 1000 + ROOT + 200, count: 3, stride: STRIDE, colour: 24, uv: 16, stripLength: 3 })]);
    expect(() => read(model({ corners: 4 }))).toThrow('runs past its file');
    expect(() => read(model({ strip: 4 }))).toThrow('runs past its file');
    expect(() => read(model({ colourAt: 26 }))).toThrow('runs past its stride');
});
