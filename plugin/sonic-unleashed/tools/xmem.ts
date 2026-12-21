/*
 * XMemCompress (the Xbox 360's native LZX) decompression.
 *
 * Written in a clean room from Microsoft's published specification alone, [MS-PATCH] "LZX DELTA
 * Compression and Decompression", sections 2.1 to 2.7:
 * https://learn.microsoft.com/en-us/openspecs/exchange_server_protocols/ms-patch/cc78752a-b4af-4eee-88cb-01f4d8a4c2bf
 * No other LZX implementation's source was read.
 *
 * XMemCompress is the earlier LZX that LZX DELTA extends, so two of the spec's DELTA additions
 * don't apply: windows start at 2^15 (not 2^17), and a match is at most 257 bytes, with no Extra
 * Length field (2.6.6). Where 2.7's pseudocode and 2.6.3 disagree on a footer of exactly 3 bits,
 * 2.6.3 is followed: in an aligned block it is all aligned offset bits.
 *
 * The framing around the LZX streams (big-endian, unlike LZX's own fields):
 *   a 0x30-byte header: the magic 0x0FF512EE at 0, the window size at 0x10, the total output
 *   size as a 64-bit value at 0x18;
 *   then blocks, each a 32-bit byte count and that many bytes of frames, each block a fresh LZX
 *   stream (trees, repeated offsets and window start again);
 *   each frame: 0xFF and a 16-bit output size (or no 0xFF: 0x8000 bytes, or what's left), a
 *   16-bit byte count, and the bytes, whose bitstream starts afresh on the frame's first word;
 *   once the frames have given the header's total, the rest of the block is zero padding (every
 *   compressed archive on the Sonic Unleashed disc ends its block with one 0x00).
 */

const XMEM_MAGIC = 0x0ff512ee;
const HEADER_BYTES = 0x30;
const WINDOW_SIZE_AT = 0x10;
const TOTAL_SIZE_AT = 0x18;
const SIZED_FRAME_MARK = 0xff;
const DEFAULT_FRAME_OUT = 0x8000;
const MAX_OUTPUT_BYTES = 1 << 30;

const MIN_WINDOW_BITS = 15;
const MAX_WINDOW_BITS = 25;
const MAX_CODE_BITS = 16;
const LITERALS = 256;
const LENGTH_SYMBOLS = 249;
const PRETREE_SYMBOLS = 20;
const PRETREE_LENGTH_BITS = 4;
const ALIGNED_SYMBOLS = 8;
const ALIGNED_LENGTH_BITS = 3;
const ALIGNED_FOOTER_BITS = 3;
const MIN_MATCH = 2;
const LENGTH_HEADER_LONG = 7;
const REPEAT_SLOTS = 3;
const MAX_FOOTER_BITS = 17;
const MAX_POSITION_SLOTS = 290;

const BLOCK_VERBATIM = 1;
const BLOCK_ALIGNED = 2;
const BLOCK_UNCOMPRESSED = 3;

/* 2.6.2: each position slot's footer bits and base position */
const FOOTER_BITS = Array.from({ length: MAX_POSITION_SLOTS }, (_, slot) => (slot < 4 ? 0 : Math.min((slot >> 1) - 1, MAX_FOOTER_BITS)));
const BASE_POSITION = FOOTER_BITS.reduce<number[]>((bases, bits, slot) => [...bases, (bases[slot] ?? 0) + 2 ** bits], [0]);

/** A canonical Huffman code (2.4): how many codes each length has, and the symbols in code order. */
export interface HuffmanTable {
    readonly maxLength: number;
    readonly countOfLength: Uint16Array;
    readonly symbolsInCodeOrder: Uint16Array;
}

/** The canonical code for these path lengths (0: no code), shorter codes first, then by symbol. */
export function buildHuffman(lengths: ArrayLike<number>): HuffmanTable {
    const countOfLength = new Uint16Array(MAX_CODE_BITS + 1);
    for (let s = 0; s < lengths.length; s++) {
        const length = lengths[s] ?? 0;
        if (length < 0 || length > MAX_CODE_BITS) throw new Error(`Huffman: a path length of ${length}`);
        if (length > 0) countOfLength[length] = (countOfLength[length] ?? 0) + 1;
    }
    let unused = 1;
    let maxLength = 0;
    for (let length = 1; length <= MAX_CODE_BITS; length++) {
        unused = unused * 2 - (countOfLength[length] ?? 0);
        if (unused < 0) throw new Error('Huffman: the path lengths give more codes than a tree holds');
        if (countOfLength[length]) maxLength = length;
    }
    const nextIndex = new Uint16Array(MAX_CODE_BITS + 1);
    for (let length = 1; length < MAX_CODE_BITS; length++) nextIndex[length + 1] = (nextIndex[length] ?? 0) + (countOfLength[length] ?? 0);
    const symbolsInCodeOrder = new Uint16Array(lengths.length);
    for (let s = 0; s < lengths.length; s++) {
        const length = lengths[s] ?? 0;
        if (length === 0) continue;
        const index = nextIndex[length] ?? 0;
        symbolsInCodeOrder[index] = s;
        nextIndex[length] = index + 1;
    }
    return { maxLength, countOfLength, symbolsInCodeOrder };
}

/** The symbol whose code is `code`, `length` bits long, if the table has one. */
export function symbolOf(t: HuffmanTable, code: number, length: number): number | undefined {
    let firstCode = 0;
    let index = 0;
    for (let l = 1; l <= t.maxLength; l++) {
        const count = t.countOfLength[l] ?? 0;
        if (l === length) {
            const k = code - firstCode;
            return k >= 0 && k < count ? t.symbolsInCodeOrder[index + k] : undefined;
        }
        index += count;
        firstCode = (firstCode + count) * 2;
    }
    return undefined;
}

/*
 * 2.1.1: a frame's bits, read from the top bit down in 16-bit little-endian words. Words past the
 * end read as zeros so a code can be looked up near the end; using any of those bits throws.
 */
class FrameBits {
    private buffer = 0;
    private buffered = 0;
    private nextWord = 0;

    constructor(private readonly bytes: Uint8Array) {}

    read(n: number): number {
        if (n > MAX_CODE_BITS) return this.read(n - MAX_CODE_BITS) * 2 ** MAX_CODE_BITS + this.read(MAX_CODE_BITS);
        const value = this.peek(n);
        this.skip(n);
        return value;
    }

    /** the next `n` bits (at most 16), not used yet */
    peek(n: number): number {
        while (this.buffered < n) {
            const word = (this.bytes[this.nextWord] ?? 0) | ((this.bytes[this.nextWord + 1] ?? 0) << 8);
            this.nextWord += 2;
            this.buffer = ((this.buffer << 16) | word) >>> 0;
            this.buffered += 16;
        }
        return (this.buffer >>> (this.buffered - n)) & ((1 << n) - 1);
    }

    skip(n: number): void {
        this.buffered -= n;
        this.buffer = this.buffered === 0 ? 0 : (this.buffer & (0xffffffff >>> (32 - this.buffered))) >>> 0;
        if (this.bitsUsed() > this.bytes.length * 8) throw new Error('LZX: a frame read past its bytes');
    }

    /*
     * 2.3.2.1: drop the 1 to 16 bits of padding to the next word; bytes follow. The words are
     * counted from where the bitstream last started, which after a stored block of odd length
     * cut by a frame is an odd byte of the frame: 2.3.2.1's alignment applied to a bitstream that
     * starts again at each frame and after each stored block (2.2.1, 2.3.2.1).
     */
    alignToWord(): void {
        this.read(this.buffered % 16 || 16);
        this.nextWord = this.bitsUsed() / 8;
        this.buffer = 0;
        this.buffered = 0;
    }

    /** the next `n` bytes, after `alignToWord` */
    takeBytes(n: number, what: string): Uint8Array {
        if (this.buffered !== 0) throw new Error('LZX: bytes taken from a bitstream not at a word');
        if (this.nextWord + n > this.bytes.length) throw new Error(`LZX: ${what} past its frame`);
        const taken = this.bytes.subarray(this.nextWord, this.nextWord + n);
        this.nextWord += n;
        return taken;
    }

    /** every byte of the frame used, with no bits left buffered */
    atEnd(): boolean {
        return this.buffered === 0 && this.nextWord >= this.bytes.length;
    }

    private bitsUsed(): number {
        return this.nextWord * 8 - this.buffered;
    }
}

function decodeSymbol(t: HuffmanTable, bits: FrameBits): number {
    const ahead = bits.peek(MAX_CODE_BITS);
    let firstCode = 0;
    let index = 0;
    for (let length = 1; length <= t.maxLength; length++) {
        const count = t.countOfLength[length] ?? 0;
        const k = (ahead >>> (MAX_CODE_BITS - length)) - firstCode;
        if (k < count) {
            bits.skip(length);
            return t.symbolsInCodeOrder[index + k] ?? 0;
        }
        index += count;
        firstCode = (firstCode + count) * 2;
    }
    throw new Error('LZX: a code its Huffman tree has none of');
}

type Block =
    | { kind: 'coded'; aligned: HuffmanTable | null; main: HuffmanTable; length: HuffmanTable; remaining: number }
    | { kind: 'uncompressed'; remaining: number; odd: boolean }
    | { kind: 'none'; remaining: 0 };

interface Stream {
    readonly startsAt: number;
    readonly mainLengths: Uint8Array;
    readonly lengthLengths: Uint8Array;
    readonly repeats: [number, number, number];
    started: boolean;
    block: Block;
}

function newStream(positionSlots: number, startsAt: number): Stream {
    return {
        startsAt,
        mainLengths: new Uint8Array(LITERALS + positionSlots * 8),
        lengthLengths: new Uint8Array(LENGTH_SYMBOLS),
        repeats: [1, 1, 1],
        started: false,
        block: { kind: 'none', remaining: 0 },
    };
}

/* 2.5: path lengths in [from, to) through a pretree, as deltas from the tree's last lengths */
function readPathLengths(bits: FrameBits, lengths: Uint8Array, from: number, to: number): void {
    const pretreeLengths = Array.from({ length: PRETREE_SYMBOLS }, () => bits.read(PRETREE_LENGTH_BITS));
    const pretree = buildHuffman(pretreeLengths);
    const delta = (i: number, code: number) => ((lengths[i] ?? 0) - code + 17) % 17;
    const fill = (i: number, n: number, value: number) => {
        if (i + n > to) throw new Error('LZX: a run of path lengths past its tree');
        lengths.fill(value, i, i + n);
        return i + n;
    };
    for (let i = from; i < to; ) {
        const code = decodeSymbol(pretree, bits);
        if (code <= 16) {
            lengths[i] = delta(i, code);
            i++;
        } else if (code === 17) i = fill(i, 4 + bits.read(4), 0);
        else if (code === 18) i = fill(i, 20 + bits.read(5), 0);
        else {
            /* 19, the only other pretree symbol */
            const n = 4 + bits.read(1);
            const same = decodeSymbol(pretree, bits);
            if (same > 16) throw new Error(`LZX: pretree code ${same} after a run code`);
            i = fill(i, n, delta(i, same));
        }
    }
}

/* 2.3.1, 2.3.2 */
function readBlockHeader(st: Stream, bits: FrameBits): Block {
    const type = bits.read(3);
    const size = bits.read(24);
    if (type === BLOCK_UNCOMPRESSED) {
        bits.alignToWord();
        const header = bits.takeBytes(REPEAT_SLOTS * 4, 'stored block header');
        const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
        for (let r = 0; r < REPEAT_SLOTS; r++) st.repeats[r] = view.getUint32(r * 4, true);
        return { kind: 'uncompressed', remaining: size, odd: size % 2 === 1 };
    }
    if (type !== BLOCK_VERBATIM && type !== BLOCK_ALIGNED) throw new Error(`LZX: block type ${type}, which LZX has none of`);
    const aligned = type === BLOCK_ALIGNED ? buildHuffman(Array.from({ length: ALIGNED_SYMBOLS }, () => bits.read(ALIGNED_LENGTH_BITS))) : null;
    readPathLengths(bits, st.mainLengths, 0, LITERALS);
    readPathLengths(bits, st.mainLengths, LITERALS, st.mainLengths.length);
    readPathLengths(bits, st.lengthLengths, 0, LENGTH_SYMBOLS);
    return { kind: 'coded', aligned, main: buildHuffman(st.mainLengths), length: buildHuffman(st.lengthLengths), remaining: size };
}

/* 2.1.4, 2.6.3, 2.7: the match offset a position slot names, the repeated offsets updated */
function matchOffset(st: Stream, bits: FrameBits, slot: number, aligned: HuffmanTable | null): number {
    const r = st.repeats;
    if (slot === 0) return r[0];
    if (slot === 1 || slot === 2) {
        const offset = r[slot];
        r[slot] = r[0];
        r[0] = offset;
        return offset;
    }
    const footerBits = FOOTER_BITS[slot] ?? 0;
    const footer =
        aligned && footerBits >= ALIGNED_FOOTER_BITS
            ? bits.read(footerBits - ALIGNED_FOOTER_BITS) * 8 + decodeSymbol(aligned, bits)
            : bits.read(footerBits);
    const offset = (BASE_POSITION[slot] ?? 0) + footer - 2;
    r[2] = r[1];
    r[1] = r[0];
    r[0] = offset;
    return offset;
}

/* 2.7: literals and matches into `out` from `at` up to `stop`, exactly */
function decodeTokens(st: Stream, bits: FrameBits, out: Uint8Array, at: number, stop: number): void {
    if (st.block.kind !== 'coded') throw new Error('LZX: tokens read outside a coded block');
    const { main, length: lengthTree, aligned } = st.block;
    let pos = at;
    while (pos < stop) {
        const symbol = decodeSymbol(main, bits);
        if (symbol < LITERALS) {
            out[pos++] = symbol;
            continue;
        }
        const lengthHeader = (symbol - LITERALS) & 7;
        const length = MIN_MATCH + lengthHeader + (lengthHeader === LENGTH_HEADER_LONG ? decodeSymbol(lengthTree, bits) : 0);
        const offset = matchOffset(st, bits, (symbol - LITERALS) >> 3, aligned);
        if (offset < 1 || offset > pos - st.startsAt) throw new Error(`LZX: a match ${offset} bytes back, before its stream`);
        if (pos + length > stop) throw new Error('LZX: a match runs past its block or frame');
        for (let k = 0; k < length; k++) out[pos + k] = out[pos + k - offset] ?? 0;
        pos += length;
    }
}

function copyStored(st: Stream, bits: FrameBits, out: Uint8Array, at: number, n: number): void {
    if (st.block.kind !== 'uncompressed') throw new Error('LZX: stored bytes read outside a stored block');
    out.set(bits.takeBytes(n, 'stored block'), at);
    /*
     * 2.3.2.1's padding byte realigns the bitstream that follows; a block that ends with its
     * frame's bytes has none following there (the next frame starts its own, 2.2.1), so no byte
     */
    if (st.block.remaining === n && st.block.odd && !bits.atEnd()) bits.takeBytes(1, 'stored block padding');
}

/** Decode one frame, `frameOut` bytes, into `out` at `at`. */
function decodeFrame(st: Stream, frame: Uint8Array, out: Uint8Array, at: number, frameOut: number): void {
    const bits = new FrameBits(frame);
    const end = at + frameOut;
    if (end > out.length) throw new Error('XMemCompress: frames give more than the header says');
    if (!st.started) {
        /* 2.2.2: x86 call translation, which nothing for this console's PowerPC should ask for */
        if (bits.read(1)) throw new Error('LZX: the stream asks for E8 call translation, which this decoder does not do');
        st.started = true;
    }
    for (let pos = at; pos < end; ) {
        if (st.block.remaining === 0) st.block = readBlockHeader(st, bits);
        const n = Math.min(st.block.remaining, end - pos);
        if (st.block.kind === 'uncompressed') copyStored(st, bits, out, pos, n);
        else decodeTokens(st, bits, out, pos, pos + n);
        pos += n;
        st.block.remaining -= n;
    }
}

/* 2.1.6: the position slots a window needs, the first whose base reaches the window size */
function positionSlotsFor(windowSize: number): number {
    const bits = Math.log2(windowSize);
    if (!Number.isInteger(bits) || bits < MIN_WINDOW_BITS || bits > MAX_WINDOW_BITS) throw new Error(`XMemCompress: a window of ${windowSize} bytes`);
    return BASE_POSITION.findIndex(base => base >= windowSize);
}

export function isXmemCompressed(data: Uint8Array): boolean {
    return data.length >= 4 && new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0) === XMEM_MAGIC;
}

/** The bytes an XMemCompress (native, LZX) file holds. */
export function xmemDecompress(data: Uint8Array): Uint8Array {
    if (!isXmemCompressed(data) || data.length < HEADER_BYTES) throw new Error('not XMemCompress data');
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const positionSlots = positionSlotsFor(view.getUint32(WINDOW_SIZE_AT));
    const total = view.getUint32(TOTAL_SIZE_AT) * 2 ** 32 + view.getUint32(TOTAL_SIZE_AT + 4);
    if (total > MAX_OUTPUT_BYTES) throw new Error(`XMemCompress: ${total} bytes is more than a file here holds`);
    const out = new Uint8Array(total);
    let produced = 0;
    for (let at = HEADER_BYTES; at < data.length; ) {
        if (at + 4 > data.length) throw new Error('XMemCompress: a block size past the end');
        const blockEnd = at + 4 + view.getUint32(at);
        if (blockEnd > data.length) throw new Error('XMemCompress: a block past the end');
        const st = newStream(positionSlots, produced);
        for (at += 4; at < blockEnd; ) {
            if (produced === total) {
                /* the disc's files end their block with a 0x00 once the frames have given the whole output */
                if (data.subarray(at, blockEnd).some(byte => byte !== 0)) throw new Error('XMemCompress: bytes after the last frame that are not zero padding');
                at = blockEnd;
                break;
            }
            const sized = data[at] === SIZED_FRAME_MARK;
            if (sized && at + 3 > blockEnd) throw new Error('XMemCompress: a frame size past its block');
            const frameOut = sized ? view.getUint16(at + 1) : Math.min(DEFAULT_FRAME_OUT, total - produced);
            if (sized) at += 3;
            if (at + 2 > blockEnd) throw new Error('XMemCompress: a frame size past its block');
            const frameEnd = at + 2 + view.getUint16(at);
            if (frameEnd > blockEnd) throw new Error('XMemCompress: a frame past its block');
            decodeFrame(st, data.subarray(at + 2, frameEnd), out, produced, frameOut);
            produced += frameOut;
            at = frameEnd;
        }
    }
    if (produced !== total) throw new Error(`XMemCompress: frames gave ${produced} bytes, the header says ${total}`);
    return out;
}
