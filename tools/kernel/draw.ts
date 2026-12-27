/*
 * A scene's triangles from straight above, on the canvas: each pixel shows the highest that's
 * within the ground's reach there, its picture (or two, blended by the corners) times the light baked on it.
 *
 * The caller says what stands where in three lists. All of it is any game's: big-endian corners with f32
 * places, an 11-11-10 facing, half-float picture places and an ARGB colour, and triangle strips cut by 0xffff.
 */
import { alloc, big16, big32 } from './heap.js';
import { across, boxHeight, boxLeft, boxTop, boxWidth, crossing, depthAt, down, firstOf, greater, highAt, lastOf, leftOf, lesser, lowAt, onRoofs, pixelsAt, rightOf, wanted } from './canvas.js';
import { abs, copy, f32, floatOf, floor, int, near32, num, real, setF32, setU8, setWord, u8, word, type f64, type i32 } from './mem.js';
import { HEIGHT, levelOf, pixelsOf, plain, WIDTH } from './texture.js';

/* a piece: its corners (where, how many, bytes each), where in one each thing is, its strip, how it's
 * drawn (0 whole, 1 see-through, 2 cut out), its pictures' records, 1 when the colour blends them, and
 * where a kept copy of it is */
const CORNERS = 0;
const COUNT = 4;
const STRIDE = 8;
const PLACE = 12;
const FACING = 16;
const COLOUR = 20;
const LIGHT = 24;
const FIRST = 28;
const SECOND = 32;
const STRIP = 36;
const STRIP_LENGTH = 40;
const KIND = 44;
const PICTURE = 48;
const OVER = 52;
const BLENDS = 56;
const KEPT = 60;
export const PIECE = 64;
/* a model: its first piece, how many, 1 once its box is known, the box as f32s */
const PIECES = 0;
const PIECE_COUNT = 4;
const KNOWN = 8;
const BOX = 12;
export const MODEL = 36;
/* a standing one: its model, its light's record, that light's part (x, y, w, h as f32s), 3 rows of 4 */
const OF = 0;
const LIT_BY = 4;
const PART = 8;
const MATRIX = 24;
export const STANDING = 72;

/* the light on the ground: some of its own, the sun where nothing shades it, the baked colour */
const OWN = 200;
const SUN = 208;
const BAKED = 216;
/* a thing no bigger than this any way is drawn to its top, not cut at head height */
const SMALL = 352;

const CLEAR = 1;
const CUTOUT = 2;
/* what a roof's pixels have for alpha until the end, to be told from the ground's */
export const ROOF_MARK = 254;
const PAINTED = 255;
const ROOMS = 65536 * 12;
/* the longest strip drawn, in corners: room for its triangles is worked out in 32 bits, which a longer one could run past */
const MOST_STRIP = 1048576;

/* each corner's place on the canvas; the triangles kept; the see-through pieces for last */
let placedAt = 0;
let keptAt = 0;
let keptRoom = 0;
let laterFirst = 0;
let laterLast = 0;
let noPicture = 0;
let evenLight = 0;
/* 1 while what's drawn is small */
let uncut = 0;

/** Makes ready for a picture: 0, or -1 for no room. */
export function ready(): i32 {
    placedAt = alloc(ROOMS);
    keptRoom = 65536;
    keptAt = alloc(keptRoom * 12);
    laterFirst = 0;
    laterLast = 0;
    noPicture = plain(160, 160, 160, 255);
    evenLight = plain(128, 128, 128, 128);
    return keptAt < 0 || evenLight < 0 ? -1 : 0;
}

function bigF32(p: i32): f64 {
    return floatOf(big32(p));
}
/* a 16-bit float, its largest exponent a number like the rest */
function half(p: i32): f64 {
    const v = big16(p);
    const e = (v >> 10) & 31;
    const sign = v & 0x8000 ? -1.0 : 1.0;
    if (e === 0) return sign * num(v & 1023) * 5.960464477539063e-8;
    return sign * floatOf(((e + 112) << 23) | ((v & 1023) << 13));
}
/* how far up a corner faces */
function facing(p: i32): f64 {
    return near32(num((big32(p) << 10) >> 21) / 1023);
}

function boundsOf(model: i32, pieces: i32): void {
    for (let q = 0; q < 3; q++) {
        let least: f64 = Infinity;
        let most: f64 = -Infinity;
        for (let n = 0; n < word(model + PIECE_COUNT); n++) {
            const piece = pieces + (word(model + PIECES) + n) * PIECE;
            const stride = word(piece + STRIDE);
            const first = word(piece + CORNERS) + word(piece + PLACE) + q * 4;
            const end = first + word(piece + COUNT) * stride;
            for (let p = first; p < end; p += stride) {
                const v = bigF32(p);
                if (v < least) least = v;
                if (v > most) most = v;
            }
        }
        setF32(model + BOX + q * 4, least);
        setF32(model + BOX + 12 + q * 4, most);
    }
    setWord(model + KNOWN, 1);
}

/* the least or, with `most`, the greatest a turned box reaches on one axis */
function turned(box: i32, m: i32, most: i32): f64 {
    let v: f64 = most === 1 ? -Infinity : Infinity;
    for (let corner = 0; corner < 8; corner++) {
        const x = f32(box + (corner & 1) * 12);
        const y = f32(box + 4 + ((corner >> 1) & 1) * 12);
        const z = f32(box + 8 + (corner >> 2) * 12);
        const p = f32(m) * x + f32(m + 4) * y + f32(m + 8) * z + f32(m + 12);
        v = most === 1 ? greater(v, p) : lesser(v, p);
    }
    return v;
}
function mayShow(model: i32, m: i32): i32 {
    const box = model + BOX;
    const x0 = turned(box, m, 0);
    const x1 = turned(box, m, 1);
    const y0 = turned(box, m + 16, 0);
    const y1 = turned(box, m + 16, 1);
    const z0 = turned(box, m + 32, 0);
    const z1 = turned(box, m + 32, 1);
    uncut = greater(greater(x1 - x0, y1 - y0), z1 - z0) <= real(SMALL) ? 1 : 0;
    return wanted(across(x0), across(x1), down(z0), down(z1), y0, y1);
}

function place(piece: i32, m: i32): void {
    const a = f32(m);
    const b = f32(m + 4);
    const c = f32(m + 8);
    const d = f32(m + 12);
    const e = f32(m + 16);
    const f = f32(m + 20);
    const g = f32(m + 24);
    const h = f32(m + 28);
    const i = f32(m + 32);
    const j = f32(m + 36);
    const k = f32(m + 40);
    const l = f32(m + 44);
    const stride = word(piece + STRIDE);
    let p = word(piece + CORNERS) + word(piece + PLACE);
    const end = placedAt + word(piece + COUNT) * 12;
    for (let o = placedAt; o < end; o += 12) {
        const x = bigF32(p);
        const y = bigF32(p + 4);
        const z = bigF32(p + 8);
        setF32(o, across(a * x + b * y + c * z + d));
        setF32(o + 4, e * x + f * y + g * z + h);
        setF32(o + 8, down(i * x + j * y + k * z + l));
        p += stride;
    }
}

/** how many pixels a piece's kept triangles cover, twice, and how many of its picture's dots, as shares */
let page: f64 = 0.0;
let dots: f64 = 0.0;

/* the triangles that may show, as three corners each */
function keep(piece: i32, m: i32): i32 {
    const strip = word(piece + STRIP);
    const length = word(piece + STRIP_LENGTH);
    const stride = word(piece + STRIDE);
    const face = word(piece + CORNERS) + word(piece + FACING);
    const uv = word(piece + CORNERS) + word(piece + FIRST);
    const up = f32(m + 20);
    let n = 0;
    let a = 0xffff;
    let b = 0xffff;
    page = 0;
    dots = 0;
    for (let s = 0; s < length; s++) {
        const c = big16(strip + s * 2);
        if (c === 0xffff) {
            a = c;
            b = c;
            continue;
        }
        /* a corner the piece hasn't got */
        if (c >= word(piece + COUNT)) return -1;
        /* the way round doesn't matter from above: nothing is drawn by which side faces */
        if (a !== 0xffff && a !== b && b !== c && a !== c) {
            const p = placedAt + a * 12;
            const q = placedAt + b * 12;
            const r = placedAt + c * 12;
            const area = abs((f32(q) - f32(p)) * (f32(r + 8) - f32(p + 8)) - (f32(r) - f32(p)) * (f32(q + 8) - f32(p + 8)));
            /* a wall seen from above is nothing, and an underside is never seen */
            if (!(area < 1e-3) && facing(face + a * stride) * up + facing(face + b * stride) * up + facing(face + c * stride) * up > 0) {
                if (wanted(lesser(lesser(f32(p), f32(q)), f32(r)), greater(greater(f32(p), f32(q)), f32(r)), lesser(lesser(f32(p + 8), f32(q + 8)), f32(r + 8)), greater(greater(f32(p + 8), f32(q + 8)), f32(r + 8)), uncut === 1 ? -Infinity : lesser(lesser(f32(p + 4), f32(q + 4)), f32(r + 4)), greater(greater(f32(p + 4), f32(q + 4)), f32(r + 4))) === 1) {
                    setWord(keptAt + n * 12, a);
                    setWord(keptAt + n * 12 + 4, b);
                    setWord(keptAt + n * 12 + 8, c);
                    n++;
                    page += area;
                    const i = uv + a * stride;
                    const j = uv + b * stride;
                    const k = uv + c * stride;
                    dots += abs((half(j) - half(i)) * (half(k + 2) - half(i + 2)) - (half(k) - half(i)) * (half(j + 2) - half(i + 2)));
                }
            }
        }
        a = b;
        b = c;
    }
    return n;
}

/* the halving at which a picture's dot is about a pixel */
function levelFor(record: i32): i32 {
    const share = greater(1e-6, (dots * num(word(record + WIDTH)) * num(word(record + HEIGHT))) / greater(1e-6, page));
    let level = 0;
    let over: f64 = 2.0;
    while (share >= over) {
        level++;
        over = over * 4;
    }
    return levelOf(record, level);
}

function wrapped(v: f64, n: i32): i32 {
    return int(floor(v * num(n))) & (n - 1);
}
/* which of a light's dots is before a place, and how far past it the place is */
function dotAt(v: f64, n: i32): i32 {
    if (v < 0) return 0;
    if (v > num(n - 2)) return n > 2 ? n - 2 : 0;
    return int(floor(v));
}
function pastDot(v: f64, dot: i32): f64 {
    const past = v - num(dot);
    return past < 0 ? 0.0 : past > 1 ? 1.0 : past;
}

function drawPiece(piece: i32, m: i32, light: i32, part: i32): i32 {
    /* a strip names its corners by 16 bits, which is what there's room to place */
    if (word(piece + COUNT) < 0 || word(piece + COUNT) > 65536) return -1;
    if (word(piece + STRIP_LENGTH) > keptRoom) {
        keptRoom = word(piece + STRIP_LENGTH) * 2;
        keptAt = alloc(keptRoom * 12);
        if (keptAt < 0) return -1;
    }
    place(piece, m);
    const count = keep(piece, m);
    if (count <= 0) return count;
    const first = word(piece + PICTURE) === 0 ? noPicture : word(piece + PICTURE);
    const second = word(piece + OVER);
    const level = levelFor(first);
    const one = pixelsOf(first, level);
    const w1 = word(first + WIDTH) >> level;
    const h1 = word(first + HEIGHT) >> level;
    const level2 = second === 0 ? 0 : levelFor(second);
    const two = second === 0 ? 0 : pixelsOf(second, level2);
    const w2 = second === 0 ? 1 : word(second + WIDTH) >> level2;
    const h2 = second === 0 ? 1 : word(second + HEIGHT) >> level2;
    const lit = word(piece + LIGHT) >= 0 ? light : evenLight;
    const even = lit === evenLight;
    const baked = pixelsOf(lit, 0);
    if (one < 0 || two < 0 || baked < 0) return -1;
    const gw = word(lit + WIDTH);
    const gh = word(lit + HEIGHT);
    const lx = even ? 0.0 : f32(part);
    const ly = even ? 0.0 : f32(part + 4);
    const lw = even ? 1.0 : f32(part + 8);
    const lh = even ? 1.0 : f32(part + 12);
    const own = real(OWN);
    const sunBy = real(SUN) / 255;
    const bakedBy = real(BAKED) / 255;
    const rightDot = gw > 1 ? 4 : 0;
    const downDot = gh > 1 ? gw * 4 : 0;

    const kind = word(piece + KIND);
    const over = kind === CLEAR ? 0.05 : 0.0;
    const blends = word(piece + BLENDS);
    const corners = word(piece + CORNERS);
    const stride = word(piece + STRIDE);
    const uv = corners + word(piece + FIRST);
    const uv2 = corners + word(piece + SECOND);
    /* a piece with no place for its light has the even one, the same everywhere */
    const uvLight = corners + (word(piece + LIGHT) >= 0 ? word(piece + LIGHT) : word(piece + FIRST));
    const colour = corners + word(piece + COLOUR);
    const pixels = pixelsAt();
    const low = lowAt();
    const depth = depthAt();
    const boxX = boxLeft();
    const boxY = boxTop();
    const boxW = boxWidth();
    const boxH = boxHeight();
    const roofs = onRoofs();
    const alpha = roofs === 1 ? ROOF_MARK : PAINTED;

    for (let t = keptAt; t < keptAt + count * 12; t += 12) {
        const p = placedAt + word(t) * 12;
        const q = placedAt + word(t + 4) * 12;
        const r = placedAt + word(t + 8) * 12;
        const x0 = f32(p);
        const z0 = f32(p + 8);
        const x1 = f32(q);
        const z1 = f32(q + 8);
        const x2 = f32(r);
        const z2 = f32(r + 8);
        const area = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
        if (area === 0) continue;
        const y0 = f32(p + 4);
        const y1 = f32(q + 4) - y0;
        const y2 = f32(r + 4) - y0;
        const i0 = word(t) * stride;
        const i1 = word(t + 4) * stride;
        const i2 = word(t + 8) * stride;
        const u0 = half(uv + i0);
        const u1 = half(uv + i1) - u0;
        const u2 = half(uv + i2) - u0;
        const v0 = half(uv + i0 + 2);
        const v1 = half(uv + i1 + 2) - v0;
        const v2 = half(uv + i2 + 2) - v0;
        const g0 = half(uvLight + i0);
        const g1 = half(uvLight + i1) - g0;
        const g2 = half(uvLight + i2) - g0;
        const f0 = half(uvLight + i0 + 2);
        const f1 = half(uvLight + i1 + 2) - f0;
        const f2 = half(uvLight + i2 + 2) - f0;
        const s0 = half(uv2 + i0);
        const s1 = half(uv2 + i1) - s0;
        const s2 = half(uv2 + i2) - s0;
        const t0 = half(uv2 + i0 + 2);
        const t1 = half(uv2 + i1 + 2) - t0;
        const t2 = half(uv2 + i2 + 2) - t0;
        const m0 = shareOf(colour + i0, blends);
        const m1 = shareOf(colour + i1, blends) - m0;
        const m2 = shareOf(colour + i2, blends) - m0;
        const o0 = toneOf(colour + i0, blends);
        const o1 = toneOf(colour + i1, blends) - o0;
        const o2 = toneOf(colour + i2, blends) - o0;
        const last = lastOf(greater(greater(z0, z1), z2), boxY + boxH - 1);
        for (let row = firstOf(lesser(lesser(z0, z1), z2), boxY); row <= last; row++) {
            const at = num(row) + 0.5;
            const e0 = crossing(at, x0, z0, x1, z1);
            const e1 = crossing(at, x1, z1, x2, z2);
            const e2 = crossing(at, x2, z2, x0, z0);
            const from = firstOf(leftOf(e0, e1, e2), boxX);
            const to = lastOf(rightOf(e0, e1, e2), boxX + boxW - 1);
            const dx = num(from) + 0.5 - x0;
            let a = (dx * (z2 - z0) - (x2 - x0) * (at - z0)) / area;
            let b = ((x1 - x0) * (at - z0) - dx * (z1 - z0)) / area;
            const da = (z2 - z0) / area;
            const db = (z0 - z1) / area;
            /* counted, not compared with `to`: a row that is missed has a `from` past any pixel */
            const line = from > to ? 0 : (row - boxY) * boxW - boxX + from;
            const width = from > to ? 0 : to - from + 1;
            for (let n = 0; n < width; n++) {
                const i = line + n;
                const wa = a;
                const wb = b;
                a += da;
                b += db;
                const y = y0 + y1 * wa + y2 * wb;
                const was = f32(depth + i * 4);
                if (y <= was - over || y < f32(low + i * 4)) continue;
                if (roofs === 0 && uncut === 0) {
                    if (y > highAt(i)) continue;
                }
                /* every picture's sides are powers of two */
                const dot = one + (wrapped(v0 + v1 * wa + v2 * wb, h1) * w1 + wrapped(u0 + u1 * wa + u2 * wb, w1)) * 4;
                const solid = u8(dot + 3);
                if (kind === CUTOUT && solid < 100) continue;
                let red = num(u8(dot));
                let green = num(u8(dot + 1));
                let blue = num(u8(dot + 2));
                const mix = m0 + m1 * wa + m2 * wb;
                if (second !== 0) {
                    const dot2 = two + (wrapped(t0 + t1 * wa + t2 * wb, h2) * w2 + wrapped(s0 + s1 * wa + s2 * wb, w2)) * 4;
                    red += (num(u8(dot2)) - red) * mix;
                    green += (num(u8(dot2 + 1)) - green) * mix;
                    blue += (num(u8(dot2 + 2)) - blue) * mix;
                }
                /* the baked light, smooth between its dots, which are far bigger than a pixel */
                const gx = (lx + (g0 + g1 * wa + g2 * wb) * lw) * num(gw) - 0.5;
                const gy = (ly + (f0 + f1 * wa + f2 * wb) * lh) * num(gh) - 0.5;
                const xi = dotAt(gx, gw);
                const yi = dotAt(gy, gh);
                const fx = pastDot(gx, xi);
                const fy = pastDot(gy, yi);
                const l0 = baked + (yi * gw + xi) * 4;
                const l1 = l0 + rightDot;
                const l2 = l0 + downDot;
                const l3 = l2 + rightDot;
                const k0 = (1 - fx) * (1 - fy);
                const k1 = fx * (1 - fy);
                const k2 = (1 - fx) * fy;
                const k3 = fx * fy;
                const sun = own + sunBy * (num(u8(l0 + 3)) * k0 + num(u8(l1 + 3)) * k1 + num(u8(l2 + 3)) * k2 + num(u8(l3 + 3)) * k3);
                const tone = o0 + o1 * wa + o2 * wb;
                red = red * (tone * (sun + bakedBy * (num(u8(l0)) * k0 + num(u8(l1)) * k1 + num(u8(l2)) * k2 + num(u8(l3)) * k3)));
                green = green * (tone * (sun + bakedBy * (num(u8(l0 + 1)) * k0 + num(u8(l1 + 1)) * k1 + num(u8(l2 + 1)) * k2 + num(u8(l3 + 1)) * k3)));
                blue = blue * (tone * (sun + bakedBy * (num(u8(l0 + 2)) * k0 + num(u8(l1 + 2)) * k1 + num(u8(l2 + 2)) * k2 + num(u8(l3 + 2)) * k3)));
                const o = pixels + i * 4;
                if (kind === CLEAR) {
                    const share = (num(solid) / 255) * (second !== 0 ? 1.0 : mix);
                    if (share < 0.03) continue;
                    if (u8(o + 3) !== 0) {
                        red = num(u8(o)) * (1 - share) + red * share;
                        green = num(u8(o + 1)) * (1 - share) + green * share;
                        blue = num(u8(o + 2)) * (1 - share) + blue * share;
                    }
                }
                setU8(o, int(lesser(red, 255)));
                setU8(o + 1, int(lesser(green, 255)));
                setU8(o + 2, int(lesser(blue, 255)));
                setU8(o + 3, alpha);
                if (y > was) setF32(depth + i * 4, y);
            }
        }
    }
    return 0;
}
/* a corner's share: of the second picture, or of what's behind it; and its light as a tint */
function shareOf(p: i32, blends: i32): f64 {
    return near32(num(blends === 1 ? u8(p + 3) : u8(p)) / 255);
}
function toneOf(p: i32, blends: i32): f64 {
    if (blends === 1) return 1.0;
    return near32((num(u8(p + 1)) * 0.3 + num(u8(p + 2)) * 0.59 + num(u8(p + 3)) * 0.11) / 255);
}

/* what the see-through list has: the next one, the piece, its light, then the light's part and the matrix */
const LATER = 12 + STANDING - PART;

function postpone(piece: i32, light: i32, part: i32): i32 {
    if (word(piece + KEPT) === 0) {
        const corners = word(piece + COUNT) * word(piece + STRIDE);
        const strip = word(piece + STRIP_LENGTH) * 2;
        const kept = alloc(PIECE + corners + strip);
        if (kept < 0) return -1;
        copy(kept, piece, PIECE);
        copy(kept + PIECE, word(piece + CORNERS), corners);
        copy(kept + PIECE + corners, word(piece + STRIP), strip);
        setWord(kept + CORNERS, kept + PIECE);
        setWord(kept + STRIP, kept + PIECE + corners);
        setWord(piece + KEPT, kept);
    }
    const at = alloc(LATER);
    if (at < 0) return -1;
    setWord(at, 0);
    setWord(at + 4, word(piece + KEPT));
    setWord(at + 8, light);
    copy(at + 12, part, STANDING - PART);
    if (laterFirst === 0) laterFirst = at;
    else setWord(laterLast, at);
    laterLast = at;
    return 0;
}

/** Draws what's stood, the see-through pieces put off: 0, or -1 for no room or a picture that ends early. */
export function drawAll(standings: i32, n: i32, models: i32, pieces: i32): i32 {
    for (let s = standings; s < standings + n * STANDING; s += STANDING) {
        const model = models + word(s + OF) * MODEL;
        if (word(model + KNOWN) === 0) boundsOf(model, pieces);
        const light = word(s + LIT_BY) === 0 ? evenLight : word(s + LIT_BY);
        if (mayShow(model, s + MATRIX) === 1) {
            for (let k = 0; k < word(model + PIECE_COUNT); k++) {
                const piece = pieces + (word(model + PIECES) + k) * PIECE;
                if (word(piece + STRIP_LENGTH) < 0 || word(piece + STRIP_LENGTH) > MOST_STRIP) return -1;
                const failed = word(piece + KIND) === CLEAR ? postpone(piece, light, s + PART) : drawPiece(piece, s + MATRIX, light, s + PART);
                if (failed !== 0) return -1;
            }
        }
    }
    return 0;
}

/** Draws the pieces put off, over the rest, in the order they came. */
export function drawPutOff(): i32 {
    uncut = 0;
    for (let at = laterFirst; at !== 0; at = word(at)) {
        if (drawPiece(word(at + 4), at + 12 + MATRIX - PART, word(at + 8), at + 12) !== 0) return -1;
    }
    laterFirst = 0;
    laterLast = 0;
    return 0;
}
