/* A stage's terrain pack, made by hand: one flat square of ground, 0 to 10 each way, as the disc holds one. */
import { arArchive, dxt5Picture, xmemStored } from './fake-disc.js';
import { materialFiles } from './fake-model.js';

const ROOT = 32;
const STRIDE = 28;
const SIDE = 10;
const MODEL = 'square';
const PAINT = 'grass';
const PICTURE = 'grass_dif';
const FLOAT_ONE = 1;

/* where in the model's file, from its root, each part is */
const AT = { list: 40, mesh: 44, name: 80, paint: 90, format: 100, corners: 200, strip: 200 + 4 * STRIDE } as const;

function squareModel(y: number): Uint8Array {
    const v = new DataView(new ArrayBuffer(ROOT + AT.strip + 8));
    const word = (at: number, value: number) => v.setUint32(ROOT + at, value);
    const text = (at: number, value: string) => [...value].forEach((c, i) => v.setUint8(ROOT + at + i, c.charCodeAt(0)));
    v.setUint32(12, ROOT);
    word(0, 1);
    word(4, AT.list);
    word(24, AT.name);
    word(AT.list, AT.mesh);
    [AT.paint, 4, AT.strip, 4, STRIDE, AT.corners, AT.format].forEach((value, i) => word(AT.mesh + i * 4, value));
    text(AT.name, MODEL);
    text(AT.paint, PAINT);
    /* a corner: its place, facing, picture place and colour, by where, how stored and what for */
    [[0, 0x2a23b9, 0], [12, 0x2a2190, 3], [16, 0x2c235f, 5], [24, 0x1a2086, 10]].forEach(([at = 0, stored = 0, use = 0], i) => {
        v.setUint16(ROOT + AT.format + i * 12 + 2, at);
        word(AT.format + i * 12 + 4, stored);
        v.setUint8(ROOT + AT.format + i * 12 + 9, use);
    });
    v.setUint16(ROOT + AT.format + 48, 0xff);
    [[0, 0], [0, SIDE], [SIDE, 0], [SIDE, SIDE]].forEach(([x = 0, z = 0], i) => {
        const corner = ROOT + AT.corners + i * STRIDE;
        [x, y, z].forEach((n, q) => v.setFloat32(corner + q * 4, n));
        /* facing up */
        v.setUint32(corner + 12, 1023 << 11);
        v.setUint32(corner + 24, 0xffffffff);
        v.setUint16(ROOT + AT.strip + i * 2, i);
    });
    return new Uint8Array(v.buffer);
}

/* the square where it was made: no turn, no move */
function standing(): Uint8Array {
    const v = new DataView(new ArrayBuffer(ROOT + 100));
    v.setUint32(12, ROOT);
    [60, 12, 80].forEach((at, i) => v.setUint32(ROOT + i * 4, at));
    [0, 5, 10].forEach(i => v.setFloat32(ROOT + 12 + i * 4, FLOAT_ONE));
    [...MODEL].forEach((c, i) => v.setUint8(ROOT + 60 + i, c.charCodeAt(0)));
    [...`${MODEL}_1`].forEach((c, i) => v.setUint8(ROOT + 80 + i, c.charCodeAt(0)));
    return new Uint8Array(v.buffer);
}

/** The files that give `stage` its terrain on the disc: the pack, and the archive its picture is in. */
export function terrainFiles(stage: string, y: number): Record<string, Uint8Array> {
    const square = arArchive({ [`${MODEL}.terrain-model`]: squareModel(y), [`${MODEL}_1.terrain-instanceinfo`]: standing() });
    return {
        [`Packed/${stage}/Stage.pfd`]: arArchive({ 'tg-0.ar': xmemStored(square) }),
        [`${stage}.ar.00`]: arArchive({ ...materialFiles(PAINT, { picture: PICTURE }), [`${PICTURE}.dds`]: dxt5Picture(16, 16, () => true) }),
    };
}
