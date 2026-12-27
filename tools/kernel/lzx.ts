/*
 * XMemCompress (LZX) unpacked in the kernel. This repo's own decoder
 * (plugin/sonic-unleashed/tools/xmem.ts, a clean room from [MS-PATCH]), over flat memory, with codes
 * of up to QUICK bits looked up rather than walked. The section numbers are its specification's.
 */
import { alloc, big16, big32, mark, release } from './heap.js';
import { copy, div, fill, setU8, setWord, u8, word, type i32 } from './mem.js';

const LITERALS = 256;
const LENGTHS = 249;
const PRETREE = 20;
const ALIGNED = 8;
const LONGEST = 16;
const QUICK = 10;
const MOST_SLOTS = 290;
const FRAME = 32768;
const HEADER = 48;

/* a tree: its longest code, how many of each length, the quick look-up, the symbols in code order */
const COUNTS = 4;
const LOOKUP = 72;
const SYMBOLS = 72 + 4096;
const TREE = 72 + 4096 + 10320;

/* the work area: four trees, two lists of code lengths and a small one, where each position slot starts */
const LENGTH_TREE = TREE;
const ALIGNED_TREE = TREE * 2;
const PRE_TREE = TREE * 3;
const MAIN_LENGTHS = TREE * 4;
const LENGTH_LENGTHS = MAIN_LENGTHS + 2576;
const SMALL_LENGTHS = LENGTH_LENGTHS + 256;
const NEXT = SMALL_LENGTHS + 32;
const SLOT_BASES = NEXT + 72;
const WORK = SLOT_BASES + 1176;

let work = 0;
let bad = 0;
let bits = 0;
let held = 0;
let next = 0;
let frameAt = 0;
let frameEnd = 0;
let r0 = 1;
let r1 = 1;
let r2 = 1;
/* the block under way: 0 none, 1 its codes as they are, 2 with aligned offsets, 3 stored */
let kind = 0;
let left = 0;
let odd = 0;

function footerBits(slot: i32): i32 {
    if (slot < 4) return 0;
    const n = (slot >> 1) - 1;
    return n < 17 ? n : 17;
}

/** The next `n` bits, at most 16, not used yet; 0s past the frame, whose use `ranOver` finds. */
function peek(n: i32): i32 {
    while (held < n) {
        bits = (bits << 16) | (next < frameEnd ? u8(next) : 0) | (next + 1 < frameEnd ? u8(next + 1) << 8 : 0);
        next += 2;
        held += 16;
    }
    return (bits >>> (held - n)) & ((1 << n) - 1);
}

function take(n: i32): i32 {
    if (n > LONGEST) {
        const high = take(n - LONGEST);
        return (high << LONGEST) | take(LONGEST);
    }
    if (n === 0) return 0;
    const value = peek(n);
    held -= n;
    return value;
}

function ranOver(): i32 {
    return (next - frameAt) * 8 - held > (frameEnd - frameAt) * 8 ? 1 : 0;
}

/* 2.4: the canonical code for these code lengths */
function plant(tree: i32, lengths: i32, n: i32): void {
    fill(tree, 0, SYMBOLS);
    for (let s = 0; s < n; s++) {
        const at = tree + COUNTS + u8(lengths + s) * 4;
        if (u8(lengths + s) > 0) setWord(at, word(at) + 1);
    }
    let unused = 1;
    let longest = 0;
    let index = 0;
    for (let l = 1; l <= LONGEST; l++) {
        const count = word(tree + COUNTS + l * 4);
        unused = unused * 2 - count;
        if (unused < 0) {
            bad = 1;
            return;
        }
        setWord(work + NEXT + l * 4, index);
        index += count;
        if (count > 0) longest = l;
    }
    setWord(tree, longest);
    for (let s = 0; s < n; s++) {
        const l = u8(lengths + s);
        if (l > 0) {
            const at = work + NEXT + l * 4;
            setWord(tree + SYMBOLS + word(at) * 4, s);
            setWord(at, word(at) + 1);
        }
    }
    let first = 0;
    index = 0;
    for (let l = 1; l <= QUICK; l++) {
        const count = word(tree + COUNTS + l * 4);
        for (let k = 0; k < count; k++) {
            const entry = (l << 16) | word(tree + SYMBOLS + (index + k) * 4);
            const from = (first + k) << (QUICK - l);
            const to = from + (1 << (QUICK - l));
            for (let e = from; e < to; e++) setWord(tree + LOOKUP + e * 4, entry);
        }
        index += count;
        first = (first + count) * 2;
    }
}

function symbol(tree: i32): i32 {
    const ahead = peek(LONGEST);
    const quick = word(tree + LOOKUP + (ahead >> (LONGEST - QUICK)) * 4);
    if (quick !== 0) {
        held -= quick >> 16;
        return quick & 0xffff;
    }
    const longest = word(tree);
    let first = 0;
    let index = 0;
    for (let l = 1; l <= longest; l++) {
        const count = word(tree + COUNTS + l * 4);
        const k = (ahead >> (LONGEST - l)) - first;
        if (k < count) {
            held -= l;
            return word(tree + SYMBOLS + (index + k) * 4);
        }
        index += count;
        first = (first + count) * 2;
    }
    bad = 2;
    return 0;
}

/* 2.5: code lengths from `from` to `to` through a pretree, as changes from the tree's last ones */
function readLengths(lengths: i32, from: i32, to: i32): void {
    const small = work + SMALL_LENGTHS;
    for (let i = 0; i < PRETREE; i++) setU8(small + i, take(4));
    plant(work + PRE_TREE, small, PRETREE);
    let i = from;
    while (i < to && bad === 0) {
        const code = symbol(work + PRE_TREE);
        if (code <= 16) {
            setU8(lengths + i, (u8(lengths + i) - code + 17) % 17);
            i++;
        } else {
            let n = 0;
            let value = 0;
            if (code === 17) n = 4 + take(4);
            else if (code === 18) n = 20 + take(5);
            else {
                n = 4 + take(1);
                const same = symbol(work + PRE_TREE);
                if (same > 16) bad = 3;
                else value = (u8(lengths + i) - same + 17) % 17;
            }
            if (i + n > to) {
                bad = 4;
                return;
            }
            fill(lengths + i, value, n);
            i += n;
        }
    }
}

function little32(p: i32): i32 {
    return u8(p) | (u8(p + 1) << 8) | (u8(p + 2) << 16) | (u8(p + 3) << 24);
}

/* 2.3.1, 2.3.2 */
function readBlock(slots: i32): void {
    kind = take(3);
    left = take(24);
    if (kind === 3) {
        /* 2.3.2.1: on to the next word, 1 to 16 bits; bytes follow */
        const rest = held % 16;
        take(rest === 0 ? 16 : rest);
        if (ranOver() === 1) bad = 5;
        next -= held >> 3;
        held = 0;
        if (next + 12 > frameEnd) {
            bad = 5;
            return;
        }
        r0 = little32(next);
        r1 = little32(next + 4);
        r2 = little32(next + 8);
        next += 12;
        odd = left % 2;
        return;
    }
    if (kind !== 1 && kind !== 2) {
        bad = 6;
        return;
    }
    if (kind === 2) {
        for (let i = 0; i < ALIGNED; i++) setU8(work + SMALL_LENGTHS + i, take(3));
        plant(work + ALIGNED_TREE, work + SMALL_LENGTHS, ALIGNED);
    }
    const main = work + MAIN_LENGTHS;
    readLengths(main, 0, LITERALS);
    readLengths(main, LITERALS, LITERALS + slots * 8);
    readLengths(work + LENGTH_LENGTHS, 0, LENGTHS);
    if (bad !== 0) return;
    plant(work, main, LITERALS + slots * 8);
    plant(work + LENGTH_TREE, work + LENGTH_LENGTHS, LENGTHS);
}

/* 2.1.4, 2.6.3, 2.7: how far back a position slot's match is */
function matchBack(slot: i32): i32 {
    if (slot === 0) return r0;
    if (slot === 1) {
        const back = r1;
        r1 = r0;
        r0 = back;
        return back;
    }
    if (slot === 2) {
        const back = r2;
        r2 = r0;
        r0 = back;
        return back;
    }
    const n = footerBits(slot);
    let footer = 0;
    if (kind === 2 && n >= 3) {
        footer = take(n - 3) * 8;
        footer += symbol(work + ALIGNED_TREE);
    } else footer = take(n);
    r2 = r1;
    r1 = r0;
    r0 = word(work + SLOT_BASES + slot * 4) + footer - 2;
    return r0;
}

/* 2.7: literals and matches from `at` up to `stop`, exactly */
function readTokens(at: i32, stop: i32, streamAt: i32): void {
    let p = at;
    while (p < stop && bad === 0) {
        const s = symbol(work);
        if (s < LITERALS) {
            setU8(p, s);
            p++;
        } else {
            let n = 2 + ((s - LITERALS) & 7);
            if (n === 9) n += symbol(work + LENGTH_TREE);
            const back = matchBack((s - LITERALS) >> 3);
            if (back < 1 || back > p - streamAt || p + n > stop) {
                bad = 7;
                return;
            }
            const end = p + n;
            while (p < end) {
                setU8(p, u8(p - back));
                p++;
            }
        }
    }
}

function readFrame(at: i32, n: i32, streamAt: i32, slots: i32): void {
    const end = at + n;
    let p = at;
    while (p < end && bad === 0) {
        if (left === 0) {
            readBlock(slots);
            if (bad !== 0) return;
        }
        const size = left < end - p ? left : end - p;
        if (kind === 3) {
            if (next + size > frameEnd) {
                bad = 8;
                return;
            }
            copy(p, next, size);
            next += size;
            /* a padding byte, but where the frame ends with the block */
            if (left === size && odd === 1 && next < frameEnd) next++;
        } else readTokens(p, p + size, streamAt);
        p += size;
        left -= size;
    }
    if (ranOver() === 1) bad = 9;
}

function slotsFor(window: i32): i32 {
    let base = 0;
    let slots = -1;
    for (let slot = 0; slot <= MOST_SLOTS; slot++) {
        setWord(work + SLOT_BASES + slot * 4, base);
        if (slots < 0 && base >= window) slots = slot;
        base += 1 << footerBits(slot);
    }
    return slots;
}

/** How big what's packed at `from` is, or -1 where nothing is or it is over 1 GB. */
export function unpackedSize(from: i32, size: i32): i32 {
    if (size < HEADER || big32(from) !== 0x0ff512ee || big32(from + 24) !== 0) return -1;
    const total = big32(from + 28);
    return total < 0 || total > 1 << 30 ? -1 : total;
}

function readStreams(from: i32, size: i32, to: i32, total: i32, slots: i32): void {
    const end = from + size;
    let made = 0;
    let at = from + HEADER;
    while (at < end) {
        const stop = at + 4 + big32(at);
        if (at + 4 > end || stop > end || stop < at) {
            bad = 10;
            return;
        }
        at += 4;
        const streamAt = to + made;
        fill(work + MAIN_LENGTHS, 0, 2576 + 256);
        r0 = 1;
        r1 = 1;
        r2 = 1;
        kind = 0;
        left = 0;
        let started = 0;
        while (at < stop) {
            if (made === total) {
                /* only 0s may follow the last frame */
                while (at < stop) {
                    if (u8(at) !== 0) bad = 11;
                    at++;
                }
                break;
            }
            let out = total - made < FRAME ? total - made : FRAME;
            if (u8(at) === 0xff) {
                out = big16(at + 1);
                at += 3;
            }
            frameAt = at + 2;
            frameEnd = frameAt + big16(at);
            if (frameEnd > stop || made + out > total) {
                bad = 12;
                return;
            }
            next = frameAt;
            held = 0;
            /* 2.2.2: x86 call translation, which nothing on this console asks for */
            if (started === 0 && take(1) === 1) bad = 13;
            started = 1;
            readFrame(to + made, out, streamAt, slots);
            if (bad !== 0) return;
            made += out;
            at = frameEnd;
        }
    }
    if (made !== total) bad = 14;
}

/** Unpacks what's at `from` into the `total` bytes at `to`: 0, or which check it failed. */
export function unpack(from: i32, size: i32, to: i32, total: i32): i32 {
    const before = mark();
    work = alloc(WORK);
    if (work < 0) return 15;
    bad = 0;
    const slots = slotsFor(big32(from + 16));
    if (slots < 0 || div(big32(from + 16), 32768) < 1) bad = 16;
    else readStreams(from, size, to, total, slots);
    release(before);
    return bad;
}
