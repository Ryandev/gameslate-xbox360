/* The kernel's memory, handed out from the bottom up and given back from the top down. */
import { morePages, pages, u8, type i32 } from './mem.js';

/* under this: the painter's settings (draw.ts) and what a call hands back */
let top = 1024;

/** Room for `n` bytes: where, or -1 when the sandbox gives no more. */
export function alloc(n: i32): i32 {
    const at = top;
    const next = (at + n + 15) & -16;
    /* a little over: a bit reader may look a few bytes past its end */
    const more = ((next + 131071) >> 16) - pages();
    if (n < 0 || next < at) return -1;
    if (more > 0) {
        if (morePages(more) < 0) return -1;
    }
    top = next;
    return at;
}

export function mark(): i32 {
    return top;
}

/** Gives back everything handed out since `mark` said `at`. */
export function release(at: i32): void {
    top = at;
}

/** Four bytes, the highest first. */
export function big32(p: i32): i32 {
    return (u8(p) << 24) | (u8(p + 1) << 16) | (u8(p + 2) << 8) | u8(p + 3);
}

export function big16(p: i32): i32 {
    return (u8(p) << 8) | u8(p + 1);
}
