/*
 * A painted canvas made into the picture: gaps closed, one light curve for the whole map, the
 * ground dimmer the lower it lies, a shadow at the foot of every fall, water calmed.
 */
import { alloc, release } from './heap.js';
import { boxHeight, boxLeft, boxTop, boxWidth, depthAt, greater, groundAt, lesser, lowAt, nearAt, pictureSide, pixelsAt, seaAt } from './canvas.js';
import { ROOF_MARK } from './draw.js';
import { ceil, copy, f32, fill, floor, int, near32, num, real, setF32, setU8, setWord, u8, word, type f64, type i32 } from './mem.js';

/* settings (f64s), then what comes back: words, how many pixels are ground, painted, roofs, past it, water */
const LOWEST = 224;
const SHADE = 232;
const FALL = 240;
const SCENERY = 248;
const ROOF = 256;
const WANTED = 264;
const MOST = 272;
const KNEE = 280;
const PAST_KNEE = 288;
const CALM = 296;
const PLAIN = 304;
const WATER = 328;
export const COUNTED = 400;

const STEPS = 256;
const SOLID = 255;

function painted(i: i32, n: i32): i32 {
    if (i < 0 || i >= n) return 0;
    return u8(pixelsAt() + i * 4 + 3) === SOLID ? 1 : 0;
}
/** Ground the faces miss by a pixel at their edges takes the colour beside it. */
export function closeSeams(): void {
    const pixels = pixelsAt();
    const ground = groundAt();
    const w = boxWidth();
    const n = w * boxHeight();
    /* first which side each takes it from, so none takes it from another that was closed */
    for (let i = 0; i < n; i++) {
        const y = f32(ground + i * 4);
        if (y === y && u8(pixels + i * 4 + 3) === 0) {
            const from = painted(i - 1, n) === 1 ? 1 : painted(i + 1, n) === 1 ? 2 : painted(i - w, n) === 1 ? 3 : painted(i + w, n) === 1 ? 4 : 0;
            setU8(pixels + i * 4 + 3, from);
        }
    }
    for (let i = 0; i < n; i++) {
        const from = u8(pixels + i * 4 + 3);
        if (from > 0 && from < 5) copy(pixels + i * 4, pixels + (from === 1 ? i - 1 : from === 2 ? i + 1 : from === 3 ? i - w : i + w) * 4, 4);
    }
}

let base: f64 = 0.0;
let rise: f64 = 0.0;
/* each height's share of the ground below it, in steps from the lowest to the highest, from one pixel in seven */
function rank(table: i32): void {
    const ground = groundAt();
    const n = boxWidth() * boxHeight();
    let from: f64 = Infinity;
    let to: f64 = -Infinity;
    let k = 0;
    let some = 0;
    for (let i = 0; i < n; i++) {
        const y = f32(ground + i * 4);
        if (y === y) {
            if (k % 7 === 0) {
                from = lesser(from, y);
                to = greater(to, y);
                some++;
            }
            k++;
        }
    }
    if (some === 0) {
        from = 0;
        to = 0;
    }
    base = from;
    rise = to - from;
    fill(table, 0, (STEPS + 2) * 4);
    k = 0;
    for (let i = 0; i < n; i++) {
        const y = f32(ground + i * 4);
        if (y === y) {
            if (k % 7 === 0) {
                let step = rise > 0 ? int(ceil(((y - base) / rise) * num(STEPS))) : 0;
                while (step > 0 && y <= base + (rise * num(step - 1)) / num(STEPS)) step -= 1;
                while (step <= STEPS && y > base + (rise * num(step)) / num(STEPS)) step++;
                setWord(table + step * 4, word(table + step * 4) + 1);
            }
            k++;
        }
    }
    let below = 0;
    for (let step = 0; step <= STEPS; step++) {
        below += word(table + step * 4);
        setF32(table + step * 4, num(below) / greater(1, num(some)));
    }
}

function higher(i: i32, n: i32, y: f64): i32 {
    if (i < 0 || i >= n) return 0;
    return f32(groundAt() + i * 4) >= y ? 1 : 0;
}
function darken(j: i32, n: i32, y: f64, dark: f64, queue: i32, to: i32): i32 {
    if (j < 0 || j >= n) return to;
    const d = f32(groundAt() + j * 4) - y;
    if (f32(lowAt() + j * 4) !== 1 || !(d < real(FALL) && d > -real(FALL))) return to;
    setF32(lowAt() + j * 4, dark);
    setWord(queue + to * 4, j);
    return to + 1;
}
/* a shadow at the foot of every fall, over what `low` held, which is done with */
function shade(steps: i32): void {
    const ground = groundAt();
    const shadow = lowAt();
    const queue = depthAt();
    const w = boxWidth();
    const n = w * boxHeight();
    let from = 0;
    let to = 0;
    for (let i = 0; i < n; i++) {
        setF32(shadow + i * 4, 1);
        const y = f32(ground + i * 4) + real(FALL);
        if (y === y) {
            if (higher(i - 1, n, y) + higher(i + 1, n, y) + higher(i - w, n, y) + higher(i + w, n, y) > 0) {
                setWord(queue + to * 4, i);
                to++;
            }
        }
    }
    for (let k = 0; k < to; k++) setF32(shadow + word(queue + k * 4) * 4, 1 - real(SHADE));
    for (let s = 1; s < steps; s++) {
        const end = to;
        const dark = near32(1 - real(SHADE) * (1 - num(s) / num(steps)));
        while (from < end) {
            const i = word(queue + from * 4);
            const y = f32(ground + i * 4);
            to = darken(i - 1, n, y, dark, queue, to);
            to = darken(i + 1, n, y, dark, queue, to);
            to = darken(i - w, n, y, dark, queue, to);
            to = darken(i + w, n, y, dark, queue, to);
            from++;
        }
    }
}

/* counts what's painted, and how light the ground is */
function count(): void {
    const pixels = pixelsAt();
    const ground = groundAt();
    const near = nearAt();
    const sea = seaAt();
    const n = boxWidth() * boxHeight();
    let all = 0;
    let done = 0;
    let past = 0;
    let wet = 0;
    let sum: f64 = 0.0;
    for (let i = 0; i < n; i++) {
        const o = pixels + i * 4;
        const y = f32(ground + i * 4);
        if (y === y) all++;
        if (u8(o + 3) === SOLID) {
            const s = sea === 0 ? NaN : f32(sea + i * 4);
            const by = f32(near + i * 4);
            if (y === y) {
                done++;
                sum += num(u8(o)) * 0.3 + num(u8(o + 1)) * 0.59 + num(u8(o + 2)) * 0.11;
            } else if (s === s) wet++;
            else if (by === by) past++;
        }
    }
    setWord(COUNTED, all);
    setWord(COUNTED + 4, done);
    setWord(COUNTED + 8, 0);
    setWord(COUNTED + 12, past);
    setWord(COUNTED + 16, wet);
    meanLight = sum / greater(1, num(done));
}
let meanLight: f64 = 0.0;
/** How light the ground came out before its curve. */
export function lightness(): f64 {
    return meanLight;
}

function tone(o: i32, gain: f64, share: f64, plain: f64): f64 {
    return num(u8(o)) * gain * (1 - share) + plain * share;
}
/** The whole of it, its shadows `steps` wide: 0, or -1 for no room. */
export function finish(steps: i32): i32 {
    const table = alloc((STEPS + 2) * 4);
    if (table < 0) return -1;
    const pixels = pixelsAt();
    const ground = groundAt();
    const near = nearAt();
    const sea = seaAt();
    const shadow = lowAt();
    const n = boxWidth() * boxHeight();
    count();
    const gain = greater(1, lesser(real(MOST), real(WANTED) / greater(1, meanLight)));
    shade(steps);
    rank(table);
    let roofs = 0;
    for (let i = 0; i < n; i++) {
        const o = pixels + i * 4;
        const y = f32(near + i * 4);
        const g = f32(ground + i * 4);
        const s = sea === 0 ? NaN : f32(sea + i * 4);
        if (y !== y && s !== s) continue;
        const on = g === g;
        const wet = s === s && !(y >= s);
        let by: f64 = 1.0;
        if (u8(o + 3) === ROOF_MARK) {
            roofs++;
            by = real(ROOF);
        }
        const share = u8(o + 3) !== 0 ? (wet ? real(CALM) : 0.0) : 1.0;
        if (share === 1 && !on && !wet) continue;
        if (!wet) {
            const step = rise > 0 ? int(floor(((y - base) / rise) * num(STEPS) + 0.5)) : STEPS;
            by = by * ((real(LOWEST) + (1 - real(LOWEST)) * f32(table + (step < 0 ? 0 : step > STEPS ? STEPS : step) * 4)) * f32(shadow + i * 4));
            if (!on) by = by * real(SCENERY);
        }
        const flat = wet ? WATER : PLAIN;
        const r = tone(o, gain, share, real(flat));
        const gr = tone(o + 1, gain, share, real(flat + 8));
        const b = tone(o + 2, gain, share, real(flat + 16));
        const light = greater(greater(r, gr), b);
        if (light > real(KNEE)) by = by * ((real(KNEE) + (light - real(KNEE)) * real(PAST_KNEE)) / light);
        setU8(o, int(lesser(255, r * by)));
        setU8(o + 1, int(lesser(255, gr * by)));
        setU8(o + 2, int(lesser(255, b * by)));
        setU8(o + 3, SOLID);
    }
    setWord(COUNTED + 8, roofs);
    return 0;
}

/** The canvas in its place in the whole picture: where that is, or -1 for no room. */
export function whole(): i32 {
    const side = pictureSide();
    /* the heights are done with, and lie right after the canvas */
    release(groundAt());
    const to = alloc(side * side * 4);
    if (to < 0) return -1;
    fill(to, 0, side * side * 4);
    const w = boxWidth() * 4;
    for (let y = 0; y < boxHeight(); y++) copy(to + ((y + boxTop()) * side + boxLeft()) * 4, pixelsAt() + y * w, w);
    return to;
}
