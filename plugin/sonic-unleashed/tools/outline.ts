/*
 * The outline of the ground seen from above, from its triangles' own edges: exact where the grid's
 * is a staircase, and drawn where the grid has no ground just past it.
 */
import { type Tile, turn } from './tiles.js';

/* an edge is looked at in stretches of about this many map units */
const STEP = 1;

type Point = readonly [number, number];
export type Segment = readonly [Point, Point];

/** The tiles' edges with nothing `past` map units beyond them. At a corner the last stretch of an edge
 * two tiles share can look past it: drawn under the ground, it doesn't show. */
export function outlineOf(tiles: readonly Tile[], past: number, isEmpty: (u: number, v: number) => boolean): Segment[] {
    const out: Segment[] = [];
    for (const [a, b, c] of tiles) {
        const outwards = Math.sign(turn(a, b, c)) * past;
        for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
            const [du, dv] = [q[0] - p[0], q[1] - p[1]];
            const length = Math.hypot(du, dv);
            if (length === 0) continue;
            const [nu, nv] = [(dv / length) * outwards, (-du / length) * outwards];
            const at = (k: number): Point => [p[0] + du * k, p[1] + dv * k];
            const n = Math.ceil(length / STEP);
            let from: number | undefined;
            for (let i = 0; i <= n; i++) {
                const k = (i + 0.5) / n;
                if (i < n && isEmpty(p[0] + du * k + nu, p[1] + dv * k + nv)) from ??= i;
                else if (from !== undefined) {
                    out.push([at(from / n), at(i / n)]);
                    from = undefined;
                }
            }
        }
    }
    return out;
}
