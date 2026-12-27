/*
 * A grid of heights over a map's square, kept in tiles, and the outlines of its cells: the loops of
 * plugin/sonic-unleashed/tools/ground.ts, which stay there as they were for a test to hold these to.
 * Both give the same cells and the same loops in the same order.
 */
import { alloc } from './heap.js';
import { greater, lesser } from './canvas.js';
import { abs, ceil, div, f32, fill, floor, int, num, real, setF32, setU8, setWord, u8, word, type f64, type i32 } from './mem.js';

/* a tile is 64 cells a side */
const SIDE_BITS = 6;
const IN_TILE = 63;
const TILE_CELLS = 4096;
const TILE_BYTES = 16384;
const FEWEST_CORNERS = 4225;
/* heights are kept to an eighth */
const EIGHTHS = 8;

let cellsAcross = 0;
let tilesAcross = 0;
/* a word for each tile there may be: where it is, or 0; then the tiles there are, as made */
let directory = 0;
let keys = 0;
let tilesMade = 0;
let firstTile = 0;
let cellsMade = 0;
let noRoom = 0;

/** Starts a grid of this many cells a side: 0, or -1 for no room. */
export function gridBegin(across: i32): i32 {
    cellsAcross = across;
    tilesAcross = (across + IN_TILE) >> SIDE_BITS;
    tilesMade = 0;
    cellsMade = 0;
    noRoom = 0;
    directory = alloc(tilesAcross * tilesAcross * 4);
    keys = alloc(tilesAcross * tilesAcross * 4);
    if (across < 1 || directory < 0 || keys < 0) return -1;
    fill(directory, 0, tilesAcross * tilesAcross * 4);
    return 0;
}

/* a cell's place, its tile made where there is none; 0 for no room */
function cellAt(i: i32, j: i32): i32 {
    const key = (j >> SIDE_BITS) * tilesAcross + (i >> SIDE_BITS);
    let tile = word(directory + key * 4);
    if (tile === 0) {
        tile = alloc(TILE_BYTES);
        if (tile < 0) {
            noRoom = 1;
            return 0;
        }
        for (let p = tile; p < tile + TILE_BYTES; p += 4) setF32(p, -Infinity);
        setWord(directory + key * 4, tile);
        setWord(keys + tilesMade * 4, key);
        if (tilesMade === 0) firstTile = tile;
        tilesMade++;
    }
    return tile + (((j & IN_TILE) << SIDE_BITS) + (i & IN_TILE)) * 4;
}
/* to the nearest whole number, a half up */
function nearest(v: f64): f64 {
    const down = floor(v);
    return v - down >= 0.5 ? down + 1 : down;
}
function lift(i: i32, j: i32, at: f64): void {
    const height = nearest(at * num(EIGHTHS)) / num(EIGHTHS);
    const cell = cellAt(i, j);
    if (cell === 0) return;
    const was = f32(cell);
    if (height > was) {
        if (was === -Infinity) cellsMade++;
        setF32(cell, height);
    }
}

let startAt: f64 = 0.0;
let stopAt: f64 = 0.0;
/* cuts a line's part over the grid on one axis: 0 when none of it is */
function overGrid(a: f64, b: f64): i32 {
    const run = b - a;
    const last = num(cellsAcross - 1);
    if (run === 0) return a < -0.5 || a > last + 0.5 ? 0 : 1;
    const t0 = (-0.5 - a) / run;
    const t1 = (last + 0.5 - a) / run;
    startAt = greater(startAt, lesser(t0, t1));
    stopAt = lesser(stopAt, greater(t0, t1));
    return 1;
}
/* the cells a line passes through */
function liftEdge(ax: f64, ay: f64, ah: f64, bx: f64, by: f64, bh: f64): void {
    const last = cellsAcross - 1;
    startAt = 0;
    stopAt = 1;
    if (overGrid(ax, bx) === 0 || overGrid(ay, by) === 0) return;
    const steps = int(ceil((stopAt - startAt) * greater(abs(bx - ax), abs(by - ay))));
    let before = -1;
    let started = 0;
    for (let n = 0; n <= steps && noRoom === 0; n++) {
        const t = steps !== 0 ? startAt + ((stopAt - startAt) * num(n)) / num(steps) : startAt;
        const i = int(nearest(ax + t * (bx - ax)));
        const j = int(nearest(ay + t * (by - ay)));
        const height = ah + t * (bh - ah);
        if (j < 0 || j > last) continue;
        /* a step to a diagonal cell takes the one beside it too */
        if (started === 1 && before !== i && before >= 0 && before <= last) lift(before, j, height);
        if (i >= 0 && i <= last) lift(i, j, height);
        before = i;
        started = 1;
    }
}

function within(v: f64, last: i32): i32 {
    return v < 0 ? 0 : v > num(last) ? last : int(v);
}
/** Lifts the cells under `n` triangles, nine f64s each (x, height, z a corner); with `edges`, those their edges pass through too: 0, or -1 for no room. */
export function gridRaise(triangles: i32, n: i32, edges: i32, cell: f64, scale: f64, left: f64, top: f64): i32 {
    const last = cellsAcross - 1;
    for (let t = triangles; t < triangles + n * 72; t += 72) {
        if (noRoom === 1) return -1;
        const ax = (scale * real(t) + left) / cell - 0.5;
        const ay = (scale * real(t + 16) + top) / cell - 0.5;
        const ah = real(t + 8);
        const bx = (scale * real(t + 24) + left) / cell - 0.5;
        const by = (scale * real(t + 40) + top) / cell - 0.5;
        const bh = real(t + 32);
        const cx = (scale * real(t + 48) + left) / cell - 0.5;
        const cy = (scale * real(t + 64) + top) / cell - 0.5;
        const ch = real(t + 56);
        const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (d === 0) continue;
        if (edges === 1) {
            liftEdge(ax, ay, ah, bx, by, bh);
            liftEdge(bx, by, bh, cx, cy, ch);
            liftEdge(cx, cy, ch, ax, ay, ah);
        }
        const x0 = ceil(lesser(lesser(ax, bx), cx));
        const x1 = floor(greater(greater(ax, bx), cx));
        const y0 = ceil(lesser(lesser(ay, by), cy));
        const y1 = floor(greater(greater(ay, by), cy));
        if (x0 > num(last) || y0 > num(last) || x1 < 0 || y1 < 0) continue;
        const i0 = within(x0, last);
        const i1 = within(x1, last);
        const j1 = within(y1, last);
        for (let j = within(y0, last); j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
                const wb = ((num(i) - ax) * (cy - ay) - (cx - ax) * (num(j) - ay)) / d;
                const wc = ((bx - ax) * (num(j) - ay) - (num(i) - ax) * (by - ay)) / d;
                if (wb >= 0 && wc >= 0 && wb + wc <= 1) lift(i, j, (1 - wb - wc) * ah + wb * bh + wc * ch);
            }
    }
    return noRoom === 1 ? -1 : 0;
}
/** How many cells have a height, how many tiles they lie in, those tiles' keys, and the tiles one after another, all in the order they came. */
export function gridCells(): i32 {
    return cellsMade;
}
export function gridTiles(): i32 {
    return tilesMade;
}
export function gridKeys(): i32 {
    return keys;
}
export function gridFirst(): i32 {
    return tilesMade === 0 ? 0 : firstTile;
}

/** Takes up a grid from its tiles, `n` of them one after another, and their keys: 0, or -1 for no room or a key past the grid. */
export function gridFrom(across: i32, tiles: i32, from: i32, n: i32): i32 {
    if (gridBegin(across) < 0 || n > tilesAcross * tilesAcross) return -1;
    for (let t = 0; t < n; t++) {
        const key = word(from + t * 4);
        if (key < 0 || key >= tilesAcross * tilesAcross) return -1;
        setWord(directory + key * 4, tiles + t * TILE_BYTES);
        setWord(keys + t * 4, key);
    }
    tilesMade = n;
    firstTile = tiles;
    return 0;
}

/* the most heights a grid may span: a stage has thousands */
const MOST_HEIGHTS = 4000000;
let lowestCell: f64 = 0.0;
let heightsMade = 0;
/** How many cells have each height, a word an eighth from the lowest (gridLowest) up: where, or -1 for no room or too wide a span. */
export function gridHeights(): i32 {
    lowestCell = Infinity;
    let highestCell: f64 = -Infinity;
    for (let p = firstTile; p < firstTile + tilesMade * TILE_BYTES; p += 4) {
        const h = f32(p);
        if (h !== -Infinity) {
            lowestCell = lesser(lowestCell, h);
            highestCell = greater(highestCell, h);
        }
    }
    if (highestCell < lowestCell) {
        lowestCell = 0;
        highestCell = 0;
    }
    if ((highestCell - lowestCell) * num(EIGHTHS) >= num(MOST_HEIGHTS)) return -1;
    heightsMade = int((highestCell - lowestCell) * num(EIGHTHS)) + 1;
    const counts = alloc(heightsMade * 4);
    if (counts < 0) return -1;
    fill(counts, 0, heightsMade * 4);
    for (let p = firstTile; p < firstTile + tilesMade * TILE_BYTES; p += 4) {
        const h = f32(p);
        if (h !== -Infinity) {
            const at = counts + int((h - lowestCell) * num(EIGHTHS)) * 4;
            setWord(at, word(at) + 1);
        }
    }
    return counts;
}
export function gridSpan(): i32 {
    return heightsMade;
}
export function gridLowest(): f64 {
    return lowestCell;
}

let atLeast: f64 = 0.0;
function inside(i: i32, j: i32): i32 {
    if (i < 0 || j < 0 || i >= cellsAcross || j >= cellsAcross) return 0;
    const tile = word(directory + ((j >> SIDE_BITS) * tilesAcross + (i >> SIDE_BITS)) * 4);
    if (tile === 0) return 0;
    const h = f32(tile + (((j & IN_TILE) << SIDE_BITS) + (i & IN_TILE)) * 4);
    return h !== -Infinity && h >= atLeast ? 1 : 0;
}

/* each corner's ways out, a bit a direction (right, down, left, up), in tiles of its own */
let cornerRow = 0;
let cornerTiles = 0;
let cornerAcross = 0;
/* the corners there are, in the order they came, and how many edges leave them */
let corners = 0;
let cornersMade = 0;
let edgesMade = 0;

/* where a corner's ways are, or 0 */
function waysAt(corner: i32): i32 {
    const i = corner % cornerRow;
    const j = div(corner, cornerRow);
    const tile = word(cornerTiles + ((j >> SIDE_BITS) * cornerAcross + (i >> SIDE_BITS)) * 4);
    return tile === 0 ? 0 : tile + ((j & IN_TILE) << SIDE_BITS) + (i & IN_TILE);
}
function put(i: i32, j: i32, way: i32): void {
    const key = ((j >> SIDE_BITS) * cornerAcross + (i >> SIDE_BITS)) * 4;
    if (word(cornerTiles + key) === 0) {
        const tile = alloc(TILE_CELLS);
        if (tile < 0) {
            noRoom = 1;
            return;
        }
        fill(tile, 0, TILE_CELLS);
        setWord(cornerTiles + key, tile);
    }
    const at = word(cornerTiles + key) + ((j & IN_TILE) << SIDE_BITS) + (i & IN_TILE);
    if (u8(at) === 0) {
        setWord(corners + cornersMade * 4, j * cornerRow + i);
        cornersMade++;
    }
    setU8(at, u8(at) | (1 << way));
    edgesMade++;
}

/* the edges of the cells at least so high, each cell on its edge's right */
function findEdges(): void {
    for (let t = 0; t < tilesMade; t++) {
        const key = word(keys + t * 4);
        const i0 = (key % tilesAcross) << SIDE_BITS;
        const j0 = div(key, tilesAcross) << SIDE_BITS;
        for (let n = 0; n < TILE_CELLS && noRoom === 0; n++) {
            const i = i0 + (n & IN_TILE);
            const j = j0 + (n >> SIDE_BITS);
            if (inside(i, j) === 0) continue;
            if (inside(i, j - 1) === 0) put(i, j, 0);
            if (inside(i + 1, j) === 0) put(i + 1, j, 1);
            if (inside(i, j + 1) === 0) put(i + 1, j + 1, 2);
            if (inside(i - 1, j) === 0) put(i, j + 1, 3);
        }
    }
}

function way(ways: i32, a: i32, b: i32, c: i32, d: i32): i32 {
    return (ways & (1 << a)) !== 0 ? a : (ways & (1 << b)) !== 0 ? b : (ways & (1 << c)) !== 0 ? c : d >= 0 && (ways & (1 << d)) !== 0 ? d : -1;
}
/* walks one loop from a corner, its turns written from `to`: where it ends, or -1 for one that doesn't close */
function walk(start: i32, to: i32): i32 {
    let p = to + 4;
    let at = start;
    let before = -1;
    let on = 1;
    while (on === 1) {
        const ways = waysAt(at);
        if (ways === 0) return -1;
        /* at a corner with two ways out, turn right: round the same cell */
        const next = before < 0 ? way(u8(ways), 0, 1, 2, 3) : way(u8(ways), (before + 1) & 3, before, (before + 3) & 3, -1);
        if (next < 0) return -1;
        setU8(ways, u8(ways) ^ (1 << next));
        if (next !== before) {
            setWord(p, at % cornerRow);
            setWord(p + 4, div(at, cornerRow));
            p += 8;
        }
        before = next;
        at += next === 0 ? 1 : next === 1 ? cornerRow : next === 2 ? -1 : -cornerRow;
        if (at === start) on = 0;
    }
    setWord(to, (p - to - 4) >> 3);
    return p;
}

let traceEnd = 0;
/** The outlines of the grid's cells at least `least` high, as words: each loop's count of turns, then their i and j. Where they start (gridTraced: where they end), or -1. */
export function gridTrace(least: f64): i32 {
    atLeast = least;
    cornerRow = cellsAcross + 1;
    cornerAcross = (cornerRow + IN_TILE) >> SIDE_BITS;
    cornerTiles = alloc(cornerAcross * cornerAcross * 4);
    corners = alloc((tilesMade + 1) * FEWEST_CORNERS * 4);
    cornersMade = 0;
    edgesMade = 0;
    if (cornerTiles < 0 || corners < 0) return -1;
    fill(cornerTiles, 0, cornerAcross * cornerAcross * 4);
    findEdges();
    /* a turn an edge at most, and a count a loop, whose edges are four or more */
    const out = alloc(edgesMade * 9 + 16);
    if (noRoom === 1 || out < 0) return -1;
    traceEnd = out;
    for (let c = 0; c < cornersMade; c++) {
        const start = word(corners + c * 4);
        while (u8(waysAt(start)) !== 0) {
            traceEnd = walk(start, traceEnd);
            if (traceEnd < 0) return -1;
        }
    }
    return out;
}
export function gridTraced(): i32 {
    return traceEnd;
}
