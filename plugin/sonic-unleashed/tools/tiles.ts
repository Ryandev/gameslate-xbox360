/*
 * The floors a map shades by height: a stage's floors in the map's own square, each corner [u, v,
 * height], cut to the square and with what lies under water taken away, triangle by triangle, so
 * the shore is where the ground really meets the water.
 */
import { type Affine, VIEW } from './frame.js';
import type { Triangle } from './havok.js';

/** A point of the map with its height in the world: [u, v, height]. */
export type Spot = readonly [number, number, number];
export type Tile = readonly [Spot, Spot, Spot];

/* pieces smaller than this, in the map's square units, can't be seen at any zoom */
const TINY_AREA = 1e-6;

export const toTile = (a: Affine, [p, q, r]: Triangle): Tile => {
    const spot = ([x, y, z]: Triangle[number]): Spot => [a.scale * x + a.tx, a.scale * z + a.ty, y];
    return [spot(p), spot(q), spot(r)];
};

/** Twice a triangle's area seen from above, signed by the way it turns. */
export const turn = (a: Spot, b: Spot, c: Spot) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/* the part of a convex shape where `side` isn't negative; `side` is linear over the shape */
function cut(shape: readonly Spot[], side: (p: Spot) => number): Spot[] {
    const out: Spot[] = [];
    shape.forEach((p, n) => {
        const q = shape[(n + 1) % shape.length] ?? p;
        const [sp, sq] = [side(p), side(q)];
        if (sp >= 0) out.push(p);
        if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
            const t = sp / (sp - sq);
            out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), p[2] + t * (q[2] - p[2])]);
        }
    });
    return out;
}

function fan([first, ...rest]: readonly Spot[]): Tile[] {
    if (!first) return [];
    return rest.slice(1).flatMap((c, n): Tile[] => {
        const b = rest[n];
        return b && Math.abs(turn(first, b, c)) > TINY_AREA ? [[first, b, c]] : [];
    });
}

interface Box { readonly u0: number; readonly u1: number; readonly v0: number; readonly v1: number }
const boxOf = ([a, b, c]: Tile): Box => ({
    u0: Math.min(a[0], b[0], c[0]), u1: Math.max(a[0], b[0], c[0]),
    v0: Math.min(a[1], b[1], c[1]), v1: Math.max(a[1], b[1], c[1]),
});

/** The tiles' parts on the map: some stages stand on a sheet many times its size. */
export const onMap = (tiles: readonly Tile[]): Tile[] =>
    tiles.flatMap(tile => {
        const { u0, u1, v0, v1 } = boxOf(tile);
        if (u0 >= 0 && v0 >= 0 && u1 <= VIEW && v1 <= VIEW) return fan(tile);
        if (u1 <= 0 || v1 <= 0 || u0 >= VIEW || v0 >= VIEW) return [];
        return fan([(p: Spot) => p[0], (p: Spot) => p[1], (p: Spot) => VIEW - p[0], (p: Spot) => VIEW - p[1]].reduce<readonly Spot[]>(cut, tile));
    });

/* one tile less what lies under one sheet of water; the tile itself where none of it does */
function lessUnder(tile: Tile, [a, b, c]: Tile): readonly Tile[] {
    const all = turn(a, b, c);
    /* how far inside each edge of the water a point lies, as shares: they weigh its corners too */
    const shares = ([[b, c], [c, a], [a, b]] as const).map(([p, q]) => (x: Spot) => turn(p, q, x) / all);
    const depth = (x: Spot) => (shares[0]?.(x) ?? 0) * a[2] + (shares[1]?.(x) ?? 0) * b[2] + (shares[2]?.(x) ?? 0) * c[2] - x[2];
    const over = shares.reduce<readonly Spot[]>(cut, tile);
    if (!fan(cut(over, depth)).length) return [tile];
    let rest: readonly Spot[] = tile;
    const beside = shares.flatMap(share => {
        const past = fan(cut(rest, p => -share(p)));
        rest = cut(rest, share);
        return past;
    });
    return [...beside, ...fan(cut(rest, p => -depth(p)))];
}

/** The tiles less what lies under the water. */
export function aboveWater(tiles: readonly Tile[], water: readonly Tile[]): Tile[] {
    const sheets = water.map(tile => ({ tile, ...boxOf(tile), top: Math.max(tile[0][2], tile[1][2], tile[2][2]) }));
    return tiles.flatMap(tile => {
        const { u0, u1, v0, v1 } = boxOf(tile);
        const low = Math.min(tile[0][2], tile[1][2], tile[2][2]);
        let left: readonly Tile[] = [tile];
        for (const s of sheets) if (low < s.top && u0 < s.u1 && u1 > s.u0 && v0 < s.v1 && v1 > s.v0) left = left.flatMap(t => lessUnder(t, s.tile));
        return left;
    });
}
