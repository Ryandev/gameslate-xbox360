/*
 * Pictures of 4 x 4 blocks (DXT1, DXT3, DXT5 in a .dds) unpacked in the kernel, each in the size it's
 * shown at. The same reading as plugin/sonic-unleashed/tools/dds.ts, written from the formats'
 * published descriptions; plugin/sonic-unleashed/tools/drawn/textures.test.ts holds the two together.
 *
 * A picture's record: its blocks, their end, its width, height, how many sizes it has, which DXT it is
 * (1, 3 or 5); then where each size it was asked for in lies unpacked, as RGBA.
 */
import { alloc } from './heap.js';
import { div, fill, setU8, setWord, u16, u8, word, type i32 } from './mem.js';

const BLOCKS = 0;
const END = 4;
export const WIDTH = 8;
export const HEIGHT = 12;
const SIZES = 16;
const DXT = 20;
const LEVELS = 24;
const RECORD = 24 + 16 * 4;

/** A record of one plain colour. */
export function plain(r: i32, g: i32, b: i32, a: i32): i32 {
    const record = alloc(RECORD + 4);
    if (record < 0) return -1;
    fill(record, 0, RECORD);
    setWord(record + WIDTH, 1);
    setWord(record + HEIGHT, 1);
    setWord(record + SIZES, 1);
    setWord(record + LEVELS, record + RECORD);
    setU8(record + RECORD, r);
    setU8(record + RECORD + 1, g);
    setU8(record + RECORD + 2, b);
    setU8(record + RECORD + 3, a);
    return record;
}

/* the biggest side read: the disc's own go to 2048 */
const MOST_SIDE = 8192;
/* a side the painter can wrap round: a power of two */
function isSide(n: i32): i32 {
    return n > 0 && n <= MOST_SIDE && (n & (n - 1)) === 0 ? 1 : 0;
}

/** A .dds's record, or -1 for one of another kind or with sides that can't be. */
export function picture(at: i32, size: i32): i32 {
    if (size < 128 || word(at) !== 0x20534444) return -1;
    /* its name, letter by letter: 'DXT' and a digit */
    if ((word(at + 84) & 0xffffff) !== 0x545844) return -1;
    const dxt = u8(at + 87) - 48;
    if (dxt !== 1 && dxt !== 3 && dxt !== 5) return -1;
    if (isSide(word(at + 12)) === 0 || isSide(word(at + 16)) === 0) return -1;
    const record = alloc(RECORD);
    if (record < 0) return -1;
    fill(record, 0, RECORD);
    setWord(record + BLOCKS, at + 128);
    setWord(record + END, at + size);
    setWord(record + HEIGHT, word(at + 12));
    setWord(record + WIDTH, word(at + 16));
    setWord(record + SIZES, word(at + 28) > 1 ? word(at + 28) : 1);
    setWord(record + DXT, dxt);
    return record;
}

function mixed(a: i32, b: i32, n: i32, of: i32): i32 {
    return div((of - n) * a + n * b, of);
}
/* a share of 31 or 63 as one of 255, to the nearest */
function widened(value: i32, of: i32): i32 {
    return div(value * 510 + of, of * 2);
}
function setColour(at: i32, packed: i32): void {
    setU8(at, widened(packed >> 11, 31));
    setU8(at + 1, widened((packed >> 5) & 63, 63));
    setU8(at + 2, widened(packed & 31, 31));
    setU8(at + 3, 255);
}

function unpackBlock(from: i32, dxt: i32, to: i32, stride: i32, table: i32): void {
    const colours = dxt === 1 ? from : from + 8;
    const e0 = u16(colours);
    const e1 = u16(colours + 2);
    const holes = dxt === 1 && e0 <= e1 ? 1 : 0;
    setColour(table, e0);
    setColour(table + 4, e1);
    for (let q = 0; q < 3; q++) {
        const a = u8(table + q);
        const b = u8(table + 4 + q);
        setU8(table + 8 + q, holes === 1 ? mixed(a, b, 1, 2) : mixed(a, b, 1, 3));
        setU8(table + 12 + q, holes === 1 ? 0 : mixed(a, b, 2, 3));
    }
    setU8(table + 11, 255);
    setU8(table + 15, holes === 1 ? 0 : 255);
    const alphas = table + 16;
    if (dxt === 5) {
        const a0 = u8(from);
        const a1 = u8(from + 1);
        setU8(alphas, a0);
        setU8(alphas + 1, a1);
        for (let n = 1; n < 7; n++) setU8(alphas + n + 1, a0 > a1 ? mixed(a0, a1, n, 7) : n < 5 ? mixed(a0, a1, n, 5) : n === 5 ? 0 : 255);
    }
    for (let y = 0; y < 4; y++) {
        const row = u8(colours + 4 + y);
        /* twelve bits a row: two rows to three bytes */
        const at = from + 2 + (y >> 1) * 3;
        const shares = dxt === 5 ? (u8(at) | (u8(at + 1) << 8) | (u8(at + 2) << 16)) >> ((y & 1) * 12) : 0;
        const o = to + y * stride;
        for (let x = 0; x < 4; x++) {
            setWord(o + x * 4, word(table + ((row >> (x * 2)) & 3) * 4));
            if (dxt === 5) setU8(o + x * 4 + 3, u8(alphas + ((shares >> (x * 3)) & 7)));
            /* four bits each, as they are */
            if (dxt === 3) setU8(o + x * 4 + 3, ((u16(from + y * 2) >> (x * 4)) & 15) * 17);
        }
    }
}

/** Which of its sizes a picture is had in when `level` halvings are asked for. */
export function levelOf(record: i32, level: i32): i32 {
    let w = word(record + WIDTH);
    let h = word(record + HEIGHT);
    let have = 0;
    /* nothing under a block is of use, and some of their last sizes are left out */
    while (have < level && have < word(record + SIZES) - 1 && w > 4 && h > 4) {
        w = w >> 1;
        h = h >> 1;
        have++;
    }
    return have;
}

/** A picture's pixels, `level` halvings down (a level levelOf gave), unpacked the first time: -1 when it ends early. */
export function pixelsOf(record: i32, level: i32): i32 {
    const known = word(record + LEVELS + level * 4);
    if (known !== 0) return known;
    const dxt = word(record + DXT);
    const size = dxt === 1 ? 8 : 16;
    let w = word(record + WIDTH);
    let h = word(record + HEIGHT);
    let from = word(record + BLOCKS);
    for (let n = 0; n < level; n++) {
        from += ((w + 3) >> 2) * ((h + 3) >> 2) * size;
        w = w >> 1;
        h = h >> 1;
    }
    if (from + ((w + 3) >> 2) * ((h + 3) >> 2) * size > word(record + END)) return -1;
    const table = alloc(32);
    /* a block is 4 a side even where the picture is less */
    const to = alloc(w * ((h + 3) & -4) * 4 + 64);
    if (table < 0 || to < 0) return -1;
    for (let y = 0; y < h; y += 4)
        for (let x = 0; x < w; x += 4) {
            unpackBlock(from, dxt, to + (y * w + x) * 4, w * 4, table);
            from += size;
        }
    setWord(record + LEVELS + level * 4, to);
    return to;
}
