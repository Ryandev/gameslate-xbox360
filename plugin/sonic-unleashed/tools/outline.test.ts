import { describe, expect, it } from 'vitest';
import { outlineOf } from './outline.js';
import type { Tile } from './tiles.js';

type Rect = readonly [u0: number, u1: number, v0: number, v1: number];
const tilesOf = ([u0, u1, v0, v1]: Rect): Tile[] => [
    [[u0, v0, 0], [u1, v0, 0], [u1, v1, 0]],
    [[u0, v0, 0], [u1, v1, 0], [u0, v1, 0]],
];
/* the outline of rectangles, asked half a unit past each edge */
const outline = (rects: readonly Rect[], tiles = rects.flatMap(tilesOf)) =>
    outlineOf(tiles, 0.5, (u, v) => !rects.some(([u0, u1, v0, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1));
const length = (segments: ReturnType<typeof outline>) => segments.reduce((sum, [p, q]) => sum + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);

describe("the ground's outline", () => {
    const floor: Rect = [100, 140, 100, 120];

    it('SU-34: goes round the floor, not along the edges its triangles share, whichever way they turn', () => {
        /* its four sides, and the diagonal's last stretch at each corner, which the ground covers: the
         * whole diagonal would add 45 a triangle */
        for (const tiles of [tilesOf(floor), tilesOf(floor).map(([a, b, c]): Tile => [a, c, b])]) {
            const around = length(outline([floor], tiles));
            expect(around).toBeGreaterThanOrEqual(120);
            expect(around).toBeLessThan(123);
        }
    });

    it('SU-34: draws only the part of an edge no other floor goes on past', () => {
        /* a slab lying half over the floor: the floor's right side is broken where the slab passes */
        const segments = outline([floor, [110, 160, 105, 115]]);
        const right = segments.filter(([p, q]) => p[0] === 140 && q[0] === 140).map(([p, q]) => [p[1], q[1]].sort((a, b) => a - b));
        expect(right.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))).toEqual([[100, 105], [115, 120]]);
    });
});
