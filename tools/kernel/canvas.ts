/*
 * The canvas a map is painted on, and the ground under it. Triangles come as nine f64 each (x,
 * height, z of three corners). Everything is kept for the ground's own box, not the whole picture.
 */
import { alloc } from './heap.js';
import { ceil, div, f32, fill, floor, int, near32, num, real, setF32, setWord, u8, word, type f64, type i32 } from './mem.js';

/* the settings, f64s the caller writes before anything else */
export const HEAD = 16;
export const SINK = 24;
const SCALE = 32;
const LEFT = 40;
const TOP = 48;
const STEP = 72;
const TILE = 16;
const TILE_BITS = 4;

/* the box: where in the picture, and how big */
let boxX = 0;
let boxY = 0;
let boxW = 0;
let boxH = 0;
let size = 0;
let side = 0;
/* f32s: the ground's height, that spread past its edges, the water's, the lowest that's painted */
let ground = 0;
let near = 0;
let sea = 0;
let low = 0;
let depth = 0;
let pixels = 0;
/* the lowest and highest painted in each tile of the picture */
let tiles = 0;
let lowest = 0;
let highest = 0;
/* 1 while roofs are painted where the ground had nothing */
let roofs = 0;

let topmost: f64 = 0.0;
let leftmost: f64 = 0.0;
let bottommost: f64 = 0.0;
let rightmost: f64 = 0.0;

/* a list elsewhere is read only through these: one file's `let` is its own */
export function boxLeft(): i32 {
    return boxX;
}
export function boxTop(): i32 {
    return boxY;
}
export function boxWidth(): i32 {
    return boxW;
}
export function boxHeight(): i32 {
    return boxH;
}
export function pictureSide(): i32 {
    return side;
}
export function groundAt(): i32 {
    return ground;
}
export function nearAt(): i32 {
    return near;
}
export function seaAt(): i32 {
    return sea;
}
export function lowAt(): i32 {
    return low;
}
export function depthAt(): i32 {
    return depth;
}
export function pixelsAt(): i32 {
    return pixels;
}
export function onRoofs(): i32 {
    return roofs;
}

export function across(x: f64): f64 {
    return real(SCALE) * x + real(LEFT);
}
export function down(z: f64): f64 {
    return real(SCALE) * z + real(TOP);
}

/** Starts a picture of `n` pixels a side. */
export function begin(n: i32): void {
    side = n;
    leftmost = num(n);
    topmost = num(n);
    rightmost = 0;
    bottommost = 0;
    roofs = 0;
    sea = 0;
}

/** Makes the box hold `n` triangles. */
export function hold(triangles: i32, n: i32): void {
    for (let p = triangles; p < triangles + n * STEP; p += 24) {
        const x = across(real(p));
        const y = down(real(p + 16));
        if (x < leftmost) leftmost = x;
        if (x > rightmost) rightmost = x;
        if (y < topmost) topmost = y;
        if (y > bottommost) bottommost = y;
    }
}

/** The canvas for what was held and `by` pixels round it: 0, or -1 for no room. */
export function open(by: i32): i32 {
    const x = int(floor(leftmost)) - by;
    const y = int(floor(topmost)) - by;
    boxX = x > 0 ? x : 0;
    boxY = y > 0 ? y : 0;
    const right = int(ceil(rightmost)) + by;
    const bottom = int(ceil(bottommost)) + by;
    boxW = (right < side ? right : side) - boxX;
    boxH = (bottom < side ? bottom : side) - boxY;
    if (boxW < 1) boxW = 1;
    if (boxH < 1) boxH = 1;
    size = boxW * boxH;
    pixels = alloc(size * 4);
    ground = alloc(size * 4);
    near = alloc(size * 4);
    low = alloc(size * 4);
    depth = alloc(size * 4);
    tiles = (side + TILE - 1) >> TILE_BITS;
    lowest = alloc(tiles * tiles * 4);
    highest = alloc(tiles * tiles * 4);
    if (pixels < 0 || ground < 0 || near < 0 || low < 0 || depth < 0 || highest < 0) return -1;
    fill(pixels, 0, size * 4);
    empty(ground);
    return 0;
}
/* no height anywhere: NaN */
function empty(list: i32): void {
    fill(list, 0xff, size * 4);
}
/** Room for the water's heights: 0, or -1. */
export function flood(): i32 {
    sea = alloc(size * 4);
    if (sea < 0) return -1;
    empty(sea);
    return 0;
}

/* where a triangle's edge crosses the middle of a row: NaN where it doesn't */
export function crossing(at: f64, x0: f64, y0: f64, x1: f64, y1: f64): f64 {
    if (y0 === y1) return NaN;
    if (y0 < y1 ? at >= y0 && at <= y1 : at >= y1 && at <= y0) return x0 + ((at - y0) / (y1 - y0)) * (x1 - x0);
    return NaN;
}
export function lesser(a: f64, b: f64): f64 {
    return a < b ? a : b;
}
export function greater(a: f64, b: f64): f64 {
    return a > b ? a : b;
}
/* a middle's first and last row or pixel, held to the box */
export function firstOf(v: f64, from: i32): i32 {
    const n = ceil(v - 0.5);
    return n > num(from) ? int(n) : from;
}
export function lastOf(v: f64, to: i32): i32 {
    const n = floor(v - 0.5);
    return n < num(to) ? int(n) : to;
}

/** Room for the heights of floors nobody is known to walk, until they're laid (`layRest`). */
export function openRest(): void {
    empty(low);
}
/** Those heights, where there's no other ground. */
export function layRest(): void {
    for (let p = 0; p < size * 4; p += 4) {
        const y = f32(ground + p);
        if (y !== y) setF32(ground + p, f32(low + p));
    }
}

/** The highest of `n` triangles at each pixel, into the ground's heights (`into` 0), the water's (1) or the floors' nobody walks (2). */
export function raise(triangles: i32, n: i32, into: i32): void {
    const list = into === 1 ? sea : into === 2 ? low : ground;
    for (let t = 0; t < n; t++) {
        const p = triangles + t * STEP;
        const x0 = across(real(p));
        const y0 = down(real(p + 16));
        const x1 = across(real(p + 24));
        const y1 = down(real(p + 40));
        const x2 = across(real(p + 48));
        const y2 = down(real(p + 64));
        const h = real(p + 8);
        const h1 = real(p + 32) - h;
        const h2 = real(p + 56) - h;
        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (area !== 0) {
            const last = lastOf(greater(greater(y0, y1), y2), boxY + boxH - 1);
            for (let y = firstOf(lesser(lesser(y0, y1), y2), boxY); y <= last; y++) {
                const at = num(y) + 0.5;
                const a = crossing(at, x0, y0, x1, y1);
                const b = crossing(at, x1, y1, x2, y2);
                const c = crossing(at, x2, y2, x0, y0);
                const from = firstOf(leftOf(a, b, c), boxX);
                const to = lastOf(rightOf(a, b, c), boxX + boxW - 1);
                if (from <= to) {
                    const dx = num(from) + 0.5 - x0;
                    let w1 = (dx * (y2 - y0) - (x2 - x0) * (at - y0)) / area;
                    let w2 = ((x1 - x0) * (at - y0) - dx * (y1 - y0)) / area;
                    const d1 = (y2 - y0) / area;
                    const d2 = (y0 - y1) / area;
                    const row = list + ((y - boxY) * boxW - boxX) * 4;
                    for (let i = row + from * 4; i <= row + to * 4; i += 4) {
                        const height = h + h1 * w1 + h2 * w2;
                        if (!(height <= f32(i))) setF32(i, height);
                        w1 += d1;
                        w2 += d2;
                    }
                }
            }
        }
    }
}
/* the least and the greatest of three, any of them NaN */
export function leftOf(a: f64, b: f64, c: f64): f64 {
    let v = a === a ? a : Infinity;
    if (b < v) v = b;
    if (c < v) v = c;
    return v;
}
export function rightOf(a: f64, b: f64, c: f64): f64 {
    let v = a === a ? a : -Infinity;
    if (b > v) v = b;
    if (c > v) v = c;
    return v;
}

function bare(i: i32): i32 {
    if (i < 0 || i >= size) return 0;
    const y = f32(near + i * 4);
    return y === y ? 0 : 1;
}
function reachTo(i: i32, y: f64, queue: i32, n: i32): i32 {
    if (bare(i) === 0) return n;
    setF32(near + i * 4, y);
    setWord(queue + n * 4, i);
    return n + 1;
}
/** The ground's heights spread over the pixels up to `steps` round it. */
export function spread(steps: i32): void {
    for (let p = 0; p < size * 4; p += 4) setF32(near + p, f32(ground + p));
    /* not used yet, and no pixel is in the queue twice */
    const queue = depth;
    let from = 0;
    let to = 0;
    for (let i = 0; i < size; i++)
        if (bare(i) === 0) {
            if (bare(i - 1) + bare(i + 1) + bare(i - boxW) + bare(i + boxW) > 0) {
                setWord(queue + to * 4, i);
                to++;
            }
        }
    for (let s = 0; s < steps; s++) {
        const end = to;
        while (from < end) {
            const i = word(queue + from * 4);
            const x = i % boxW;
            const y = f32(near + i * 4);
            if (x > 0) to = reachTo(i - 1, y, queue, to);
            if (x + 1 < boxW) to = reachTo(i + 1, y, queue, to);
            to = reachTo(i - boxW, y, queue, to);
            to = reachTo(i + boxW, y, queue, to);
            from++;
        }
    }
}

function tileOf(i: i32): i32 {
    const row = div(i, boxW);
    return ((row + boxY) >> TILE_BITS) * tiles + (((i % boxW) + boxX) >> TILE_BITS);
}
/** The highest that's painted at a pixel: the ground and headroom, or the water. */
export function highAt(i: i32): f64 {
    const y = f32(near + i * 4);
    if (sea === 0) return f32(low + i * 4) + real(SINK) + real(HEAD);
    const s = f32(sea + i * 4);
    const high = y === y ? y + real(HEAD) : s + 1;
    return near32(s > y && s + 1 > high ? s + 1 : high);
}
function allow(i: i32, from: f64, to: f64): void {
    const t = tileOf(i) * 4;
    if (from < f32(lowest + t)) setF32(lowest + t, from);
    if (to > f32(highest + t)) setF32(highest + t, to);
}
function clearTiles(): void {
    for (let t = 0; t < tiles * tiles * 4; t += 4) {
        setF32(lowest + t, Infinity);
        setF32(highest + t, -Infinity);
    }
}
/** Which heights are painted at each pixel. */
export function mask(): void {
    clearTiles();
    for (let i = 0; i < size; i++) {
        setF32(depth + i * 4, -Infinity);
        const y = f32(near + i * 4);
        const wet = sea === 0 ? NaN : f32(sea + i * 4);
        const base = y === y ? y : wet;
        if (base === base) {
            const from = base - real(SINK);
            setF32(low + i * 4, from);
            const s = wet + 1;
            const high = y === y ? y + real(HEAD) : s;
            allow(i, from, wet > y && s > high ? s : high);
        } else setF32(low + i * 4, Infinity);
    }
}
/** Opens to any height the ground nothing was painted on: how much there is. */
export function openRoofs(few: f64): i32 {
    let n = 0;
    let all = 0;
    for (let i = 0; i < size; i++) {
        const y = f32(ground + i * 4);
        if (y === y) {
            all++;
            if (u8(pixels + i * 4 + 3) === 0) n++;
        }
    }
    if (num(n) <= num(all) * few) return 0;
    roofs = 1;
    clearTiles();
    for (let i = 0; i < size; i++) {
        const y = f32(ground + i * 4);
        const open = y === y && u8(pixels + i * 4 + 3) === 0;
        setF32(depth + i * 4, -Infinity);
        setF32(low + i * 4, open ? -Infinity : Infinity);
        if (open) allow(i, -Infinity, Infinity);
    }
    return n;
}

/** Whether any tile under a box may be painted at its heights. */
export function wanted(x0: f64, x1: f64, y0: f64, y1: f64, from: f64, to: f64): i32 {
    const fy = int(greater(0, floor(y0 / 16)));
    const ty = int(lesser(num(tiles - 1), floor(y1 / 16)));
    const fx = int(greater(0, floor(x0 / 16)));
    const tx = int(lesser(num(tiles - 1), floor(x1 / 16)));
    for (let y = fy; y <= ty; y++)
        for (let t = y * tiles + fx; t <= y * tiles + tx; t++) {
            if (from <= f32(highest + t * 4) && to >= f32(lowest + t * 4)) return 1;
        }
    return 0;
}
