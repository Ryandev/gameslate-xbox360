/*
 * A stage's ground seen from above, from its collision (tools/havok.ts): the highest floor of each
 * cell of a grid, its water, and its ground in bands of height, each outlined; with it the ground's own
 * triangles, for the app to shade by the player's height. The fall that kills the player (a sheet
 * under the whole stage) isn't ground.
 */
import type { FloorplanLayer } from '@mabelguide/sdk';
import { type Affine, VIEW } from './frame.js';
import type { CollisionMesh, Triangle } from './havok.js';
import { type Heights, heightsOf, shadedEdge } from './heights.js';
import { outlineOf } from './outline.js';
import { type Tile, aboveWater, onMap, toTile } from './tiles.js';

/* what a body is made of, as far as a map cares: on the disc's acts the bodies named for the fall
 * are 12, and the seas and pools 2 (README, Builds & Asset Extraction) */
const FALL = 12;
export const WATER = 2;

/* a floor leans less than this: its normal's upward part, of 1 */
const FLOOR_UP = 0.5;

/* the grid: cells of this many world units, or as big as keep the floor on the map to about CELLS of
 * them, and none finer than the app can show: half a pixel or so of a tablet at its closest zoom */
const FINEST = 0.25;
const CELLS = 250_000;
const FINEST_VIEW = 0.1;
/* heights are kept to this step, so one flat floor's cells are all of one height */
const HEIGHT_STEP = 1 / 8;

const WATER_FILL = '#1f4468';
/* low ground dark to high ground light, as many bands of equal area */
const BANDS = ['#30353f', '#464c5c', '#606678', '#7f8597'] as const;
const OUTLINE = '#c9d2e4';
const OUTLINE_WIDTH = 0.6;

/** A grid of heights over the map's square, kept in tiles: a stage covers little of its square. */
export const TILE = 64;
export class HeightGrid {
    readonly across: number;
    private readonly tilesAcross: number;
    /** by their place, row after row */
    readonly tiles: Map<number, Float32Array>;
    constructor(readonly cell: number, tiles = new Map<number, Float32Array>()) {
        this.tiles = tiles;
        this.across = Math.ceil(VIEW / cell);
        this.tilesAcross = Math.ceil(this.across / TILE);
    }
    /** Lifts a cell to a height, unless it's higher already. */
    raise(i: number, j: number, at: number): void {
        const height = Math.round(at / HEIGHT_STEP) * HEIGHT_STEP;
        const key = Math.floor(j / TILE) * this.tilesAcross + Math.floor(i / TILE);
        let tile = this.tiles.get(key);
        if (!tile) {
            tile = new Float32Array(TILE * TILE).fill(-Infinity);
            this.tiles.set(key, tile);
        }
        const n = (j % TILE) * TILE + (i % TILE);
        if (height > (tile[n] ?? -Infinity)) tile[n] = height;
    }
    /** Empties the cells `gone` picks. */
    drop(gone: (i: number, j: number, height: number) => boolean): void {
        this.each((i, j, h) => {
            const tile = this.tiles.get(Math.floor(j / TILE) * this.tilesAcross + Math.floor(i / TILE));
            if (tile && gone(i, j, h)) tile[(j % TILE) * TILE + (i % TILE)] = -Infinity;
        });
    }
    /** The height at a cell: -Infinity where there is none. */
    at(i: number, j: number): number {
        if (i < 0 || j < 0 || i >= this.across || j >= this.across) return -Infinity;
        return this.tiles.get(Math.floor(j / TILE) * this.tilesAcross + Math.floor(i / TILE))?.[(j % TILE) * TILE + (i % TILE)] ?? -Infinity;
    }
    /** Every cell with a height. */
    each(visit: (i: number, j: number, height: number) => void): void {
        for (const [key, tile] of this.tiles) {
            const [i0, j0] = [(key % this.tilesAcross) * TILE, Math.floor(key / this.tilesAcross) * TILE];
            tile.forEach((h, n) => {
                if (h !== -Infinity) visit(i0 + (n % TILE), j0 + Math.floor(n / TILE), h);
            });
        }
    }
}

/** How far a triangle faces up (1: flat, seen from above; 0: a wall; under 0: a ceiling). */
export function facingUp([a, b, c]: Triangle): number {
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const up = uz * vx - ux * vz;
    const length = Math.hypot(uy * vz - uz * vy, up, ux * vy - uy * vx);
    return length === 0 ? 0 : up / length;
}

type Corner = readonly [number, number, number];

/* the cells a line passes through, each raised to its height there */
function raiseEdge(grid: HeightGrid, a: Corner, b: Corner): void {
    const last = grid.across - 1;
    /* the part of the line over the grid, from 0 (a) to 1 (b): the rest needn't be walked */
    let [from, to] = [0, 1];
    for (const axis of [0, 1] as const) {
        const run = b[axis] - a[axis];
        const [t0, t1] = [(-0.5 - a[axis]) / run, (last + 0.5 - a[axis]) / run];
        if (run === 0) {
            if (a[axis] < -0.5 || a[axis] > last + 0.5) return;
        } else [from, to] = [Math.max(from, Math.min(t0, t1)), Math.min(to, Math.max(t0, t1))];
    }
    const steps = Math.ceil((to - from) * Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])));
    let before: number | undefined;
    for (let n = 0; n <= steps; n++) {
        const t = steps ? from + ((to - from) * n) / steps : from;
        const [i, j] = [Math.round(a[0] + t * (b[0] - a[0])), Math.round(a[1] + t * (b[1] - a[1]))];
        const height = a[2] + t * (b[2] - a[2]);
        if (j < 0 || j > last) continue;
        /* a step to a diagonal cell takes the one beside it too: cells that only touch by a corner
         * are outlined apart */
        for (const across of before === undefined || before === i ? [i] : [before, i]) if (across >= 0 && across <= last) grid.raise(across, j, height);
        before = i;
    }
}

/* the cells whose centres a triangle covers, each raised to its height there; with `edges`, those
 * its edges pass through too, or a slanted walkway about a cell wide would come apart */
function raiseTriangle(grid: HeightGrid, frame: Affine, triangle: Triangle, edges: boolean): void {
    const g = grid.cell;
    /* in cells, whole numbers at their centres */
    const corner = ([x, y, z]: Triangle[number]): Corner => [(frame.scale * x + frame.tx) / g - 0.5, (frame.scale * z + frame.ty) / g - 0.5, y];
    const [a, b, c] = [corner(triangle[0]), corner(triangle[1]), corner(triangle[2])];
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (d === 0) return;
    if (edges) for (const [p, q] of [[a, b], [b, c], [c, a]] as const) raiseEdge(grid, p, q);
    const last = grid.across - 1;
    const [i0, i1] = [Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), Math.min(last, Math.floor(Math.max(a[0], b[0], c[0])))];
    const [j0, j1] = [Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), Math.min(last, Math.floor(Math.max(a[1], b[1], c[1])))];
    for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
            const wb = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / d;
            const wc = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / d;
            if (wb >= 0 && wc >= 0 && wb + wc <= 1) grid.raise(i, j, (1 - wb - wc) * a[2] + wb * b[2] + wc * c[2]);
        }
}

function gridOf(cell: number, frame: Affine, floors: readonly Triangle[], edges: boolean): HeightGrid {
    const grid = new HeightGrid(cell);
    for (const t of floors) raiseTriangle(grid, frame, t, edges);
    return grid;
}

type Loops = Array<Array<[number, number]>>;
/** The two loops over every cell a ground takes, which are most of its work: here in plain JavaScript, and in the kernel (grids.ts). */
export interface Grids {
    grid(cell: number, frame: Affine, floors: readonly Triangle[], edges: boolean): HeightGrid;
    /** how many cells a grid would have a height in */
    count(cell: number, frame: Affine, floors: readonly Triangle[]): number;
    /** the outlines (`outlines`) of the cells at least so high */
    loops(grid: HeightGrid, least: number): Loops;
    /** each height its cells have, lowest first, with how many have it */
    heights(grid: HeightGrid): Array<[height: number, cells: number]>;
}
export const plainGrids: Grids = {
    grid: gridOf,
    count: (cell, frame, floors) => {
        let covered = 0;
        gridOf(cell, frame, floors, false).each(() => covered++);
        return covered;
    },
    loops: (grid, least) => {
        const cells: Array<[number, number]> = [];
        grid.each((i, j, h) => { if (h >= least) cells.push([i, j]); });
        return outlines(cells, (i, j) => { const h = grid.at(i, j); return h !== -Infinity && h >= least; }, grid.across);
    },
    heights: grid => {
        const cells = new Map<number, number>();
        grid.each((_i, _j, h) => cells.set(h, (cells.get(h) ?? 0) + 1));
        return [...cells].sort((a, b) => a[0] - b[0]);
    },
};

/** The cell that draws these floors with about CELLS cells: from how much of the map they cover,
 * counted on cells of the map's own unit, floors over each other once. */
export const cellFor = (frame: Affine, floors: readonly Triangle[], grids = plainGrids): number =>
    Math.max(FINEST_VIEW, FINEST * frame.scale, Math.sqrt(grids.count(1, frame, floors) / CELLS));

/** The outlines of the cells `inside`, edges and holes alike (an even-odd fill draws the cells),
 * each walked with the cells on its right; where two cells touch by a corner they stay apart. */
export function outlines(cells: Iterable<readonly [number, number]>, inside: (i: number, j: number) => boolean, across: number): Loops {
    const row = across + 1;
    /* a corner's outgoing edges, one bit a direction: right, down, left, up */
    const edges = new Map<number, number>();
    const put = (i: number, j: number, way: number) => edges.set(j * row + i, (edges.get(j * row + i) ?? 0) | (1 << way));
    for (const [i, j] of cells) {
        if (!inside(i, j - 1)) put(i, j, 0);
        if (!inside(i + 1, j)) put(i + 1, j, 1);
        if (!inside(i, j + 1)) put(i + 1, j + 1, 2);
        if (!inside(i - 1, j)) put(i, j + 1, 3);
    }
    const step = [1, row, -1, -row];
    const loops: Loops = [];
    for (const start of edges.keys()) {
        for (let left = edges.get(start) ?? 0; left; left = edges.get(start) ?? 0) {
            const loop: Array<[number, number]> = [];
            let at = start;
            let way = [0, 1, 2, 3].find(w => left & (1 << w)) ?? 0;
            let before = -1;
            do {
                const ways = edges.get(at) ?? 0;
                /* at a corner with two ways out, turn right: round the same cell */
                if (before >= 0) way = [(before + 1) % 4, before, (before + 3) % 4].find(w => ways & (1 << w)) ?? -1;
                if (way < 0 || !(ways & (1 << way))) throw new Error('an outline that does not close');
                edges.set(at, ways & ~(1 << way));
                if (way !== before) loop.push([at % row, Math.floor(at / row)]);
                before = way;
                at += step[way] ?? 0;
            } while (at !== start);
            loops.push(loop);
        }
    }
    return loops;
}

/* the points of a line that stand off the straight run between those kept (Douglas-Peucker) */
function simplify(points: ReadonlyArray<[number, number]>, off: number): Array<[number, number]> {
    const keep = new Uint8Array(points.length);
    keep[0] = keep[points.length - 1] = 1;
    const spans: Array<[number, number]> = [[0, points.length - 1]];
    for (let span = spans.pop(); span; span = spans.pop()) {
        const [from, to] = span;
        const [a, b] = [points[from], points[to]];
        if (!a || !b) continue;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const length = Math.hypot(dx, dy);
        let [worst, at] = [off, -1];
        for (let n = from + 1; n < to; n++) {
            const p = points[n];
            if (!p) continue;
            const far = length === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / length;
            if (far > worst) [worst, at] = [far, n];
        }
        if (at < 0) continue;
        keep[at] = 1;
        spans.push([from, at], [at, to]);
    }
    return points.filter((_, n) => keep[n]);
}

/* a stair of cells along a slanted edge is drawn as the edge: its corners lie within a cell's
 * diagonal of each other across it */
const STAIR_CELLS = 1.5;
/* an outline round fewer cells than this is a speck, not drawn */
const SPECK_CELLS = 6;

const loopArea = (loop: ReadonlyArray<[number, number]>) =>
    Math.abs(loop.reduce((sum, [x, y], n) => { const [p, q] = loop[(n + 1) % loop.length] ?? [x, y]; return sum + x * q - p * y; }, 0)) / 2;

/* an outline as drawn: its stairs straightened, unless that loses the shape (a walkway of its own, a
 * cell or two wide, would close up to a line) */
const KEPT_AREA = 0.7;
function straightened(loop: Array<[number, number]>): Array<[number, number]> {
    const straight = simplify([...loop, loop[0] ?? [0, 0]], STAIR_CELLS).slice(0, -1);
    return loopArea(straight) >= KEPT_AREA * loopArea(loop) ? straight : loop;
}

const places = (x: number) => String(Math.round(x * 100) / 100);

function pathOf(grids: Grids, grid: HeightGrid, least = -Infinity): string | undefined {
    const loops = grids.loops(grid, least)
        .filter(l => loopArea(l) >= SPECK_CELLS)
        .map(straightened);
    return loops.length ? loops.map(l => `M${l.map(([x, y]) => `${places(x * grid.cell)} ${places(y * grid.cell)}`).join('L')}Z`).join('') : undefined;
}

/** The least height of each band but the lowest. A height's band is by where the middle of its cells
 * falls among all of them, so one height is one band and a lower one is never lighter. */
function bandFloors(heights: ReturnType<Grids['heights']>): number[] {
    const all = heights.reduce((n, [, cells]) => n + cells, 0);
    const floors = BANDS.slice(1).map(() => Infinity);
    let below = 0;
    for (const [height, count] of heights) {
        const band = Math.floor(((below + count / 2) / all) * BANDS.length);
        for (let n = 0; n < band; n++) floors[n] = Math.min(floors[n] ?? Infinity, height);
        below += count;
    }
    return floors;
}

export const isGround = (material: number | undefined) => material !== FALL && material !== WATER;
export const floorsOf = (meshes: readonly CollisionMesh[], wanted: (material: number | undefined) => boolean) =>
    meshes.filter(m => wanted(m.material)).flatMap(m => m.triangles.filter(t => facingUp(t) > FLOOR_UP));

/** Whether a stage's collision has any floor to stand on: neither water nor the fall. */
export const hasGround = (meshes: readonly CollisionMesh[]): boolean => floorsOf(meshes, isGround).length > 0;

const SHADED_EDGE_WIDTH = 1.2;
/** The height above or below the player where an act's grey stops changing, in the game's units (about
 * a metre): round the player an act rises and falls by tens, and a day act falls by hundreds. */
const ACT_REACH = 200;
/* how far past an edge the grid is looked at, in its cells: a floor fills every cell its own edges
 * pass through, so nearer than a cell's diagonal would find the floor itself */
const PAST_EDGE_CELLS = 1.5;

/* where the map itself ends is no edge of the ground */
const isOnMap = (u: number, v: number) => u > 0 && v > 0 && u < VIEW && v < VIEW;

/* whether water may lie over part of a tile: the grid of its cells, and one more each way for a shore
 * the cells' centres miss */
function mayBeWet(sea: HeightGrid, [a, b, c]: Tile): boolean {
    const low = Math.min(a[2], b[2], c[2]);
    const cells = (axis: 0 | 1) => [Math.floor(Math.min(a[axis], b[axis], c[axis]) / sea.cell) - 1, Math.floor(Math.max(a[axis], b[axis], c[axis]) / sea.cell) + 1] as const;
    const [[i0, i1], [j0, j1]] = [cells(0), cells(1)];
    /* the grid keeps heights to a step */
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (sea.at(i, j) > low - HEIGHT_STEP) return true;
    return false;
}

/* the ground's own triangles on the map, less what lies under the water */
function dryTiles(frame: Affine, ground: readonly Triangle[], water: readonly Triangle[], sea: HeightGrid): Tile[] {
    const [dry, wet]: [Tile[], Tile[]] = [[], []];
    for (const tile of onMap(ground.map(t => toTile(frame, t)))) (water.length && mayBeWet(sea, tile) ? wet : dry).push(tile);
    return [...dry, ...aboveWater(wet, onMap(water.map(t => toTile(frame, t))))];
}

export interface GroundDrawing {
    readonly layers: FloorplanLayer[];
    readonly heights: Heights | undefined;
}

/** The ground's layers, to lie under the course: water, then the ground, each band over the lower
 * ones, then its outline, and the ground's own triangles with their heights, which an app that shades
 * by height draws in the bands' place. Ground lying under the water isn't drawn. Nothing for a stage
 * whose collision has no floor on the map. */
export function drawGround(meshes: readonly CollisionMesh[], frame: Affine, grids = plainGrids): GroundDrawing {
    const ground = floorsOf(meshes, isGround);
    const water = floorsOf(meshes, m => m === WATER);
    const grid = grids.grid(cellFor(frame, ground, grids), frame, ground, true);
    /* the sea's edge needs no more than the map's own unit */
    const sea = grids.grid(Math.max(1, grid.cell), frame, water, false);
    const toSea = (n: number) => Math.floor(((n + 0.5) * grid.cell) / sea.cell);
    grid.drop((i, j, h) => h < sea.at(toSea(i), toSea(j)));
    const seaPath = pathOf(grids, sea);
    const waterLayers: FloorplanLayer[] = seaPath ? [{ fill: WATER_FILL, fillRule: 'evenodd', paths: [seaPath] }] : [];
    const whole = pathOf(grids, grid);
    const tiles = whole ? dryTiles(frame, ground, water, sea) : [];
    if (!whole || !tiles.length) return { layers: waterLayers, heights: undefined };
    const above = bandFloors(grids.heights(grid)).map(floor => pathOf(grids, grid, floor));
    const edge = outlineOf(tiles, grid.cell * PAST_EDGE_CELLS, (u, v) => isOnMap(u, v) && grid.at(Math.floor(u / grid.cell), Math.floor(v / grid.cell)) === -Infinity).map(s => `M${s.map(([u, v]) => `${places(u)} ${places(v)}`).join('L')}`);
    return {
        layers: [
            ...waterLayers,
            shadedEdge([edge.join('')], SHADED_EDGE_WIDTH),
            ...[whole, ...above].flatMap((path, n) => (path ? [{ fill: BANDS[n] ?? BANDS[0], fillRule: 'evenodd' as const, paths: [path], ground: true as const }] : [])),
            { stroke: OUTLINE, strokeWidth: OUTLINE_WIDTH, paths: [whole], ground: true },
        ],
        heights: heightsOf(tiles, ACT_REACH),
    };
}
