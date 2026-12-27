import { describe, expect, it } from 'vitest';
import { buildHuffman, isXmemCompressed, symbolOf, xmemDecompress } from './xmem.js';
import { Engine } from './drawn/engine.js';
import { buildKernel } from '../../../tools/kernel/build.js';
import { kernelFrom } from '../../../tools/kernel/native.js';
import { kernelAsSource } from '../../../tools/kernel/source.js';

/* LZX's bit order: values written from the top bit down into 16-bit little-endian words */
class BitWriter {
    private words: number[] = [];
    private current = 0;
    private used = 0;
    write(value: number, n: number): void {
        for (let i = n - 1; i >= 0; i--) {
            this.current = (this.current << 1) | ((value >> i) & 1);
            if (++this.used === 16) this.flush();
        }
    }
    flush(): void {
        if (this.used === 0) return;
        this.words.push(this.current << (16 - this.used));
        this.current = 0;
        this.used = 0;
    }
    bytes(): number[] {
        this.flush();
        return this.words.flatMap(w => [w & 0xff, w >> 8]);
    }
}

const WINDOW_BITS = 15;
const MAIN_SYMBOLS = 256 + 30 * 8;

/* a pretree of 20 five-bit codes, then each length as the delta from 0 */
function writeLengths(w: BitWriter, wanted: number[]): void {
    for (let i = 0; i < 20; i++) w.write(5, 4);
    for (const l of wanted) w.write((17 - l) % 17, 5);
}

/** a verbatim block whose literals and the match "slot 0, length 2" are nine-bit codes */
function verbatimFrame(symbols: number[], outBytes: number): number[] {
    const w = new BitWriter();
    w.write(0, 1);
    w.write(1, 3);
    w.write(outBytes >> 8, 16);
    w.write(outBytes & 0xff, 8);
    const main = Array.from({ length: MAIN_SYMBOLS }, (_, s) => (s <= 256 ? 9 : 0));
    writeLengths(w, main.slice(0, 256));
    writeLengths(w, main.slice(256));
    writeLengths(w, new Array<number>(249).fill(0));
    for (const s of symbols) w.write(s, 9);
    return w.bytes();
}

function storedFrame(payload: number[]): number[] {
    const w = new BitWriter();
    w.write(0, 1);
    w.write(3, 3);
    w.write(payload.length >> 8, 16);
    w.write(payload.length & 0xff, 8);
    const header = w.bytes();
    const repeats = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    return [...header, ...repeats, ...payload, ...(payload.length % 2 ? [0] : [])];
}

interface Frame {
    data: number[];
    out: number;
    /** written with the 0xFF prefix that names its output size (the default); false: the plain
     * prefix, whose output is 0x8000 or what is left */
    sized?: boolean;
    /** the length its prefix gives, when not the data's own (a frame cut short) */
    length?: number;
}

/** an XMemCompress file of one or more blocks (each a fresh LZX stream) of frames */
function xmemBlocks(blocks: Frame[][]): Uint8Array {
    const total = blocks.flat().reduce((n, f) => n + f.out, 0);
    const header = new Array<number>(0x30).fill(0);
    const v = new DataView(new ArrayBuffer(0x30));
    v.setUint32(0, 0x0ff512ee);
    v.setUint32(0x10, 1 << WINDOW_BITS);
    v.setBigUint64(0x18, BigInt(total));
    for (let i = 0; i < 0x30; i++) header[i] = v.getUint8(i);
    const body = blocks.flatMap(frames => {
        const chunks = frames.flatMap(f => {
            const length = f.length ?? f.data.length;
            const prefix = f.sized === false ? [] : [0xff, f.out >> 8, f.out & 0xff];
            return [...prefix, length >> 8, length & 0xff, ...f.data];
        });
        const n = chunks.length;
        return [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff, ...chunks];
    });
    return new Uint8Array([...header, ...body]);
}

const xmemFile = (frames: Frame[]) => xmemBlocks([frames]);

/* canonical codes, as LZX assigns them: by length, then by symbol */
function canonicalCodes(lengths: readonly number[]): Map<number, [code: number, length: number]> {
    const codes = new Map<number, [number, number]>();
    let code = 0;
    for (let l = 1; l <= 16; l++) {
        lengths.forEach((len, symbol) => {
            if (len === l) codes.set(symbol, [code++, l]);
        });
        code <<= 1;
    }
    return codes;
}

function writeCode(w: BitWriter, codes: Map<number, [number, number]>, symbol: number): void {
    const c = codes.get(symbol);
    if (!c) throw new Error(`no code for ${symbol}`);
    w.write(c[0], c[1]);
}

/* a tree's lengths through a pretree of twenty 5-bit codes, as deltas from `prev`, with the
 * run codes: 18 for 20 or more zeros, 17 for 4 to 19, 19 for 4 or 5 of one length */
function writeLengthsRle(w: BitWriter, prev: number[], wanted: readonly number[], from: number): void {
    for (let i = 0; i < 20; i++) w.write(5, 4);
    const at = (i: number) => wanted[i - from] ?? -1;
    const end = from + wanted.length;
    for (let i = from; i < end; ) {
        let zeros = 0;
        while (i + zeros < end && at(i + zeros) === 0) zeros++;
        if (zeros >= 20) {
            const n = Math.min(zeros, 51);
            w.write(18, 5);
            w.write(n - 20, 5);
            for (let k = 0; k < n; k++) prev[i + k] = 0;
            i += n;
            continue;
        }
        if (zeros >= 4) {
            w.write(17, 5);
            w.write(zeros - 4, 4);
            for (let k = 0; k < zeros; k++) prev[i + k] = 0;
            i += zeros;
            continue;
        }
        let same = 1;
        while (same < 5 && i + same < end && at(i + same) === at(i) && prev[i + same] === prev[i]) same++;
        const delta = ((prev[i] ?? 0) - at(i) + 17) % 17;
        if (same >= 4 && at(i) !== 0) {
            w.write(19, 5);
            w.write(same - 4, 1);
            w.write(delta, 5);
            for (let k = 0; k < same; k++) prev[i + k] = at(i);
            i += same;
            continue;
        }
        w.write(delta, 5);
        prev[i] = at(i);
        i++;
    }
}

/* each slot's (base - 2) and extra bits, from the LZX format's table */
const SLOTS: ReadonlyMap<number, readonly [number, number]> = new Map([
    [3, [1, 0]], [4, [2, 1]], [5, [4, 1]], [6, [6, 2]], [7, [10, 2]],
    [8, [14, 3]], [9, [22, 3]], [10, [30, 4]], [11, [46, 4]],
] as const);

/** a literal, or a match: its slot (0-2 the repeats), length, and the distance it must copy
 * from, which the test states rather than the encoder works out */
type Token = number | { slot: number; length: number; distance: number };

interface Stream {
    prevMain: number[];
    prevLength: number[];
}
const newStream = (): Stream => ({ prevMain: new Array<number>(MAIN_SYMBOLS).fill(0), prevLength: new Array<number>(249).fill(0) });

interface BlockSpec {
    aligned?: boolean;
    size: number;
    main: readonly number[];
    lengthTree: readonly number[];
}

function writeBlockHeader(w: BitWriter, st: Stream, b: BlockSpec): void {
    w.write(b.aligned ? 2 : 1, 3);
    w.write(b.size >> 8, 16);
    w.write(b.size & 0xff, 8);
    if (b.aligned) for (let i = 0; i < 8; i++) w.write(3, 3);
    writeLengthsRle(w, st.prevMain, b.main.slice(0, 256), 0);
    writeLengthsRle(w, st.prevMain, b.main.slice(256), 256);
    writeLengthsRle(w, st.prevLength, b.lengthTree, 0);
}

function writeTokens(w: BitWriter, b: BlockSpec, tokens: readonly Token[]): void {
    const main = canonicalCodes(b.main);
    const lengths = canonicalCodes(b.lengthTree);
    for (const t of tokens) {
        if (typeof t === 'number') {
            writeCode(w, main, t);
            continue;
        }
        const header = Math.min(t.length - 2, 7);
        writeCode(w, main, 256 + t.slot * 8 + header);
        if (header === 7) writeCode(w, lengths, t.length - 2 - 7);
        const slot = SLOTS.get(t.slot);
        if (!slot) continue;
        const extra = t.distance - slot[0];
        const bits = slot[1];
        /* the aligned tree's lengths are all 3, so its codes are the symbols themselves */
        if (b.aligned && bits > 3) {
            w.write(extra >> 3, bits - 3);
            w.write(extra & 7, 3);
        } else w.write(extra, bits);
    }
}

/* what the tokens should make, from the distances the test states */
function expand(tokens: readonly Token[], out: number[] = []): number[] {
    for (const t of tokens) {
        if (typeof t === 'number') out.push(t);
        else for (let k = 0; k < t.length; k++) out.push(out[out.length - t.distance] ?? -1);
    }
    return out;
}

const ascii = (text: string) => [...text].map(c => c.charCodeAt(0));
/* main tree: every symbol 9 bits but a gap of ten literals (a run code 17), the length tree
 * twenty 8-bit codes then zeros (run code 18); the nines take run code 19 */
const MAIN = Array.from({ length: MAIN_SYMBOLS }, (_, s) => (s >= 128 && s < 138 ? 0 : 9));
const LENGTH_TREE = Array.from({ length: 249 }, (_, s) => (s < 20 ? 8 : 0));

/* the same files through this repo's reader and through the kernel's, which says which check failed by number */
const compiled = new Engine(kernelFrom(buildKernel()));
const asSource = new Engine(kernelAsSource);
const READERS: ReadonlyArray<readonly [string, (file: Uint8Array) => Uint8Array, boolean]> = [
    ['in TypeScript', xmemDecompress, true],
    ['in the kernel', file => compiled.unpacked(file), false],
    ["in the kernel's source", file => asSource.unpacked(file), false],
];

describe.each(READERS)('XMemCompress %s', (_, decode, says) => {
    it('decodes a verbatim block of literals and a repeat match', () => {
        const text = [...'Stage'].map(c => c.charCodeAt(0));
        /* "Stage", then slot 0 (the last offset, 1) twice: "Stageee" */
        const file = xmemFile([{ data: verbatimFrame([...text, 256], 7), out: 7 }]);
        expect(isXmemCompressed(file)).toBe(true);
        expect(new TextDecoder().decode(decode(file))).toBe('Stageee');
    });

    it('decodes a stored block of odd length', () => {
        const payload = [...'odd'].map(c => c.charCodeAt(0));
        expect(new TextDecoder().decode(decode(xmemFile([{ data: storedFrame(payload), out: 3 }])))).toBe('odd');
    });

    it('refuses what is not XMemCompress, and a block type LZX has none of', () => {
        expect(() => decode(new Uint8Array(0x40))).toThrow(says ? /not XMemCompress/ : /kernel/);
        const w = new BitWriter();
        w.write(0, 1);
        w.write(5, 3);
        w.write(0, 24);
        expect(() => decode(xmemFile([{ data: w.bytes(), out: 1 }]))).toThrow(says ? /block type 5/ : /kernel/);
    });

    it('builds canonical codes in symbol order within a length', () => {
        const t = buildHuffman([2, 1, 3, 3]);
        expect(symbolOf(t, 0b0, 1)).toBe(1);
        expect(symbolOf(t, 0b10, 2)).toBe(0);
        expect(symbolOf(t, 0b110, 3)).toBe(2);
        expect(symbolOf(t, 0b111, 3)).toBe(3);
        expect(() => buildHuffman([1, 1, 1])).toThrow(/more codes/);
    });

    it('decodes explicit offsets with their extra bits, the length tree, and the repeats swapping', () => {
        const text = ascii('abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJ');
        const tokens: Token[] = [
            ...text,
            { slot: 9, length: 3, distance: 26 },
            /* length 12: the main symbol's 7, then the length tree's 3 */
            { slot: 10, length: 12, distance: 40 },
            /* repeats now [40, 26, 1]: slot 1 is 26, and swaps it to the front */
            { slot: 1, length: 4, distance: 26 },
            /* [26, 40, 1]: slot 1 is now 40, swapped back */
            { slot: 1, length: 2, distance: 40 },
            /* [40, 26, 1]: slot 2 is 1 */
            { slot: 2, length: 5, distance: 1 },
            /* [1, 26, 40]: slot 0 is 1 again */
            { slot: 0, length: 2, distance: 1 },
            { slot: 4, length: 2, distance: 3 },
        ];
        const want = expand(tokens);
        const b = { size: want.length, main: MAIN, lengthTree: LENGTH_TREE };
        const w = new BitWriter();
        w.write(0, 1);
        writeBlockHeader(w, newStream(), b);
        writeTokens(w, b, tokens);
        expect([...decode(xmemFile([{ data: w.bytes(), out: want.length }]))]).toEqual(want);
    });

    it('decodes an aligned block after a verbatim one, its trees read as deltas from the last', () => {
        const first: Token[] = ascii('The quick brown fox jumps over the lazy dog, 0123456789.');
        const second: Token[] = [
            /* 4 extra bits: 1 read, 3 from the aligned tree */
            { slot: 10, length: 6, distance: 43 },
            /* 3 extra bits: the aligned tree's alone */
            { slot: 8, length: 3, distance: 19 },
            /* 2 extra bits: read as they are */
            { slot: 6, length: 9, distance: 9 },
        ];
        const want = expand([...first, ...second]);
        const st = newStream();
        const verbatim = { size: first.length, main: MAIN, lengthTree: LENGTH_TREE };
        /* the second block's trees differ from the first's: literals 0-127 go to 10 bits */
        const aligned = { aligned: true, size: want.length - first.length, main: MAIN.map((l, s) => (s < 128 ? 10 : l)), lengthTree: LENGTH_TREE };
        const w = new BitWriter();
        w.write(0, 1);
        writeBlockHeader(w, st, verbatim);
        writeTokens(w, verbatim, first);
        writeBlockHeader(w, st, aligned);
        writeTokens(w, aligned, second);
        expect([...decode(xmemFile([{ data: w.bytes(), out: want.length }]))]).toEqual(want);
    });

    it('carries a block across frames, reads a frame with the plain prefix, and starts each XMem block afresh', () => {
        const part1 = ascii('Stage.s');
        const part2: Token[] = [...ascii('tg'), { slot: 3, length: 2, distance: 1 }];
        const all = expand([...part1, ...part2]);
        const b = { size: all.length, main: MAIN, lengthTree: LENGTH_TREE };
        const w1 = new BitWriter();
        w1.write(0, 1);
        writeBlockHeader(w1, newStream(), b);
        writeTokens(w1, b, part1);
        /* the next frame's bits start on a fresh word, with no header bit */
        const w2 = new BitWriter();
        writeTokens(w2, b, part2);
        const again = ascii('xml');
        const c = { size: again.length, main: MAIN, lengthTree: LENGTH_TREE };
        const w3 = new BitWriter();
        w3.write(0, 1);
        writeBlockHeader(w3, newStream(), c);
        writeTokens(w3, c, again);
        const file = xmemBlocks([
            [
                { data: w1.bytes(), out: part1.length },
                { data: w2.bytes(), out: all.length - part1.length },
            ],
            [{ data: w3.bytes(), out: again.length, sized: false }],
        ]);
        expect(new TextDecoder().decode(decode(file))).toBe('Stage.stgggxml');
    });

    it('pads to the words of the bitstream, which a stored block cut at an odd byte by a frame starts at an odd byte', () => {
        /* a stored block of 4 bytes, 3 in the first frame and 1 in the second; the second frame's
         * bitstream then starts at its byte 1, and a second stored block pads to that grid */
        const w1 = new BitWriter();
        w1.write(0, 1);
        w1.write(3, 3);
        w1.write(0, 16);
        w1.write(4, 8);
        const first = [...w1.bytes(), 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, ...ascii('abc')];
        const w2 = new BitWriter();
        w2.write(3, 3);
        w2.write(0, 16);
        w2.write(2, 8);
        const second = [...ascii('d'), ...w2.bytes(), 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, ...ascii('ef')];
        const file = xmemFile([
            { data: first, out: 3 },
            { data: second, out: 3 },
        ]);
        expect(new TextDecoder().decode(decode(file))).toBe('abcdef');
    });

    it('takes the 0x00 after the last frame as padding, as the disc ends its blocks, and refuses other trailing bytes', () => {
        const file = xmemFile([{ data: verbatimFrame([...ascii('Stage'), 256], 7), out: 7 }]);
        /* the block grows by one byte, a 0x00 after its frames */
        const padded = new Uint8Array([...file, 0]);
        const view = new DataView(padded.buffer);
        view.setUint32(0x30, view.getUint32(0x30) + 1);
        expect(new TextDecoder().decode(decode(padded))).toBe('Stageee');
        padded[padded.length - 1] = 0x01;
        expect(() => decode(padded)).toThrow(says ? /not zero padding/ : /kernel/);
    });

    it('reads an odd stored block that ends with its frame with no padding byte, the next frame starting the bitstream afresh', () => {
        const odd = storedFrame(ascii('abc'));
        /* the second frame's block header comes with no E8 bit before it */
        const w = new BitWriter();
        w.write(3, 3);
        w.write(0, 16);
        w.write(2, 8);
        const second = [...w.bytes(), 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, ...ascii('de')];
        const file = xmemFile([
            { data: odd.slice(0, odd.length - 1), out: 3 },
            { data: second, out: 2 },
        ]);
        expect(new TextDecoder().decode(decode(file))).toBe('abcde');
    });

    it('refuses a frame cut short, and a stored block whose header runs past its frame', () => {
        const tokens = ascii('Stage.stg.xml');
        const b = { size: tokens.length, main: MAIN, lengthTree: LENGTH_TREE };
        const w = new BitWriter();
        w.write(0, 1);
        writeBlockHeader(w, newStream(), b);
        writeTokens(w, b, tokens);
        const data = w.bytes();
        expect(() => decode(xmemFile([{ data, out: tokens.length }]))).not.toThrow();
        const cut = data.slice(0, data.length - 4);
        expect(() => decode(xmemFile([{ data: cut, out: tokens.length }]))).toThrow(says ? /read past its bytes/ : /kernel/);
        const stored = storedFrame(ascii('odd'));
        expect(() => decode(xmemFile([{ data: stored.slice(0, 10), out: 3 }]))).toThrow(says ? /stored block header past its frame/ : /kernel/);
    });
});
