/*
 * A DirectDraw Surface texture as the disc's UI archives hold it: the PC's DDS header, then DXT5
 * blocks in plain row order, little-endian (the Xbox 360 files carry them untiled; the World
 * Map's pictures decoded so on the player's disc, README Verification). The characters' textures
 * are DXT1 and DXT5 blocks the same way. Written from the
 * formats' published descriptions; no game data until the player's disc is read.
 */

export interface Rgba {
    readonly width: number;
    readonly height: number;
    /** width × height × 4 bytes, row by row */
    readonly pixels: Uint8Array;
}

const MAGIC = 0x20534444; /* "DDS " */
const HEADER_SIZE = 124;
const DATA_AT = 4 + HEADER_SIZE;
const FOURCC_AT = 84;
const DXT1 = 0x31545844; /* "DXT1" */
const DXT3 = 0x33545844; /* "DXT3" */
const DXT5 = 0x35545844; /* "DXT5" */
const BLOCK = 4;
const ALPHA_BYTES = 8;
const COLOUR_BYTES = 8;

/* a 5:6:5 colour to 8 bits a channel, rounded as the formats' descriptions do */
function rgb565(c: number): [number, number, number] {
    return [Math.round(((c >> 11) & 31) * 255 / 31), Math.round(((c >> 5) & 63) * 255 / 63), Math.round((c & 31) * 255 / 31)];
}

function alphaPalette(a0: number, a1: number): number[] {
    const out = [a0, a1];
    if (a0 > a1) for (let i = 1; i < 7; i++) out.push(Math.floor(((7 - i) * a0 + i * a1) / 7));
    else {
        for (let i = 1; i < 5; i++) out.push(Math.floor(((5 - i) * a0 + i * a1) / 5));
        out.push(0, 255);
    }
    return out;
}

/* a block's sixteen alphas: DXT5's from its two ends, DXT3's four bits each */
function blockAlphas(view: DataView, kind: number): number[] {
    if (kind === DXT3) return Array.from({ length: 16 }, (_, p) => ((view.getUint8(p >> 1) >> (p & 1 ? 4 : 0)) & 15) * 17);
    const alphas = alphaPalette(view.getUint8(0), view.getUint8(1));
    /* 16 three-bit alpha indices in 48 bits: two 24-bit halves, so a shift stays within 32 bits */
    const alphaLo = view.getUint8(2) | (view.getUint8(3) << 8) | (view.getUint8(4) << 16);
    const alphaHi = view.getUint8(5) | (view.getUint8(6) << 8) | (view.getUint8(7) << 16);
    return Array.from({ length: 16 }, (_, p) => alphas[p < 8 ? (alphaLo >> (3 * p)) & 7 : (alphaHi >> (3 * (p - 8))) & 7] ?? 0);
}

type Colour = readonly number[];
/* a block's four colours; a DXT1 block whose first end isn't the larger has three, and clear black */
function blockColours(view: DataView, at: number, kind: number): { colours: readonly Colour[]; clear: boolean } {
    const [e0, e1] = [view.getUint16(at, true), view.getUint16(at + 2, true)];
    const [c0, c1] = [rgb565(e0), rgb565(e1)];
    const mix = (a: number, b: number) => c0.map((v, i) => Math.floor((a * v + b * (c1[i] ?? 0)) / (a + b)));
    if (kind === DXT1 && e0 <= e1) return { colours: [c0, c1, mix(1, 1), [0, 0, 0]], clear: true };
    return { colours: [c0, c1, mix(2, 1), mix(1, 2)], clear: false };
}

function decodeBlock(src: Uint8Array, at: number, kind: number, out: Uint8Array, base: { x: number; y: number; width: number }): void {
    const colourAt = kind === DXT1 ? 0 : ALPHA_BYTES;
    const view = new DataView(src.buffer, src.byteOffset + at, colourAt + COLOUR_BYTES);
    const alphas = kind === DXT1 ? undefined : blockAlphas(view, kind);
    const { colours, clear } = blockColours(view, colourAt, kind);
    const indices = view.getUint32(colourAt + 4, true);
    for (let p = 0; p < 16; p++) {
        const index = (indices >>> (2 * p)) & 3;
        const colour = colours[index] ?? [0, 0, 0];
        const q = ((base.y + (p >> 2)) * base.width + base.x + (p & 3)) * 4;
        out[q] = colour[0] ?? 0;
        out[q + 1] = colour[1] ?? 0;
        out[q + 2] = colour[2] ?? 0;
        out[q + 3] = alphas ? (alphas[p] ?? 0) : clear && index === 3 ? 0 : 255;
    }
}

/** A DDS file's top picture (its first mip level) as RGBA; throws on any kind but DXT1, 3 and 5. */
export function readDds(bytes: Uint8Array, name: string): Rgba {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < DATA_AT || view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== HEADER_SIZE)
        throw new Error(`${name}: not a DDS texture`);
    const height = view.getUint32(12, true);
    const width = view.getUint32(16, true);
    const kind = view.getUint32(FOURCC_AT, true);
    if (kind !== DXT1 && kind !== DXT3 && kind !== DXT5) throw new Error(`${name}: not DXT1, DXT3 or DXT5`);
    if (width === 0 || height === 0 || width % BLOCK || height % BLOCK) throw new Error(`${name}: ${width} x ${height} isn't whole 4 x 4 blocks`);
    const blockBytes = kind === DXT1 ? COLOUR_BYTES : ALPHA_BYTES + COLOUR_BYTES;
    const blocksWide = width / BLOCK;
    const need = blocksWide * (height / BLOCK) * blockBytes;
    if (bytes.length < DATA_AT + need) throw new Error(`${name}: ${bytes.length - DATA_AT} bytes of blocks, short of ${need}`);
    const pixels = new Uint8Array(width * height * 4);
    for (let by = 0; by < height / BLOCK; by++)
        for (let bx = 0; bx < blocksWide; bx++)
            decodeBlock(bytes, DATA_AT + (by * blocksWide + bx) * blockBytes, kind, pixels, { x: bx * BLOCK, y: by * BLOCK, width });
    return { width, height, pixels };
}
