/*
 * What kernel source is written with (compile.ts): its two number types, and a flat memory.
 * Compiled, each of these is one or two WebAssembly instructions. Here they are plain functions, so the same
 * source also runs as it stands, which is how a test holds the compiled module to it.
 */
export type i32 = number;
export type f64 = number;

const PAGE = 65536;
let view = new DataView(new ArrayBuffer(PAGE));

export const u8 = (p: i32): i32 => view.getUint8(p);
export const u16 = (p: i32): i32 => view.getUint16(p, true);
export const word = (p: i32): i32 => view.getInt32(p, true);
export const f32 = (p: i32): f64 => view.getFloat32(p, true);
export const real = (p: i32): f64 => view.getFloat64(p, true);
export const setU8 = (p: i32, v: i32): void => view.setUint8(p, v);
export const setWord = (p: i32, v: i32): void => view.setInt32(p, v, true);
export const setF32 = (p: i32, v: f64): void => view.setFloat32(p, v, true);
/** the 32 bits as a float */
export const floatOf = (bits: i32): f64 => {
    const b = new DataView(new ArrayBuffer(4));
    b.setInt32(0, bits);
    return b.getFloat32(0);
};
/** rounded to a 32-bit float */
export const near32 = (v: f64): f64 => Math.fround(v);
export const floor = (v: f64): f64 => Math.floor(v);
export const ceil = (v: f64): f64 => Math.ceil(v);
export const abs = (v: f64): f64 => Math.abs(v);
/** a whole number: towards 0, held to 32 bits, 0 for NaN */
export const int = (v: f64): i32 => (v !== v ? 0 : Math.trunc(Math.max(-2147483648, Math.min(2147483647, v))));
export const num = (v: i32): f64 => v;
/** whole division, towards 0 */
export const div = (a: i32, b: i32): i32 => Math.trunc(a / b);
export const copy = (to: i32, from: i32, n: i32): void => {
    new Uint8Array(view.buffer).copyWithin(to, from, from + n);
};
export const fill = (to: i32, byte: i32, n: i32): void => {
    new Uint8Array(view.buffer).fill(byte, to, to + n);
};
export const pages = (): i32 => view.byteLength / PAGE;
/** more pages: how many there were, or -1 */
export const morePages = (n: i32): i32 => {
    const had = pages();
    const next = new Uint8Array(view.byteLength + n * PAGE);
    next.set(new Uint8Array(view.buffer));
    view = new DataView(next.buffer);
    return had;
};

/** The memory this file's functions work in, for whoever runs the source as it stands. */
export const bytesAt = (p: number, n: number): Uint8Array => new Uint8Array(view.buffer, p, n);
