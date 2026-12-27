/*
 * Which of a stage's floors its player walks. Collision has a floor on every roof too, and the highest
 * floor of a hall is its roof. So from every place the stage itself says the player is (its course,
 * medals, enemies, rings), the floors they can step to from there are followed; a floor never come
 * to is painted only where it's the only one.
 */
import type { Triangle } from '../havok.js';

/** Floors, the ones the player is known to walk apart from the rest. */
export interface Floors {
    readonly walked: readonly Triangle[];
    readonly rest: readonly Triangle[];
}

type Point = Triangle[number];

/* floors are looked at on squares of this many of the game's units (about a metre) */
const CELL = 1;
/* the most a floor rises or falls from one square to the next and is still walked on */
const STEP = 1.2;
/* a course, a ring or a medal is over its own floor by no more than this, or under it by a little */
const OVER_FLOOR = 4;
const UNDER_FLOOR = 1;
/* cells either way of 0 a stage may have: far more than any does */
const ROW = 1 << 16;
const keyOf = (i: number, j: number): number => j * ROW + i;
const cellOf = (v: number): number => Math.floor(v / CELL);

/** Every triangle's height in the squares whose middles it covers, or in its own middle's. */
class Squares {
    readonly triangle: number[] = [];
    readonly height: number[] = [];
    readonly key: number[] = [];
    private readonly byKey = new Map<number, number[]>();

    constructor(triangles: readonly Triangle[]) {
        triangles.forEach((t, n) => {
            if (this.cover(t, n)) return;
            const middle = (axis: 0 | 1 | 2) => (t[0][axis] + t[1][axis] + t[2][axis]) / 3;
            this.put(n, cellOf(middle(0)), cellOf(middle(2)), middle(1));
        });
    }
    at(key: number): readonly number[] {
        return this.byKey.get(key) ?? [];
    }
    private put(triangle: number, i: number, j: number, height: number): void {
        const key = keyOf(i, j);
        const here = this.byKey.get(key);
        if (here) here.push(this.key.length);
        else this.byKey.set(key, [this.key.length]);
        this.triangle.push(triangle);
        this.height.push(height);
        this.key.push(key);
    }
    private cover([a, b, c]: Triangle, n: number): boolean {
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        if (d === 0) return false;
        let some = false;
        const [i0, i1] = [cellOf(Math.min(a[0], b[0], c[0])), cellOf(Math.max(a[0], b[0], c[0]))];
        const [j0, j1] = [cellOf(Math.min(a[2], b[2], c[2])), cellOf(Math.max(a[2], b[2], c[2]))];
        for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
                const [x, z] = [(i + 0.5) * CELL - a[0], (j + 0.5) * CELL - a[2]];
                const u = (x * (c[2] - a[2]) - (c[0] - a[0]) * z) / d;
                const v = ((b[0] - a[0]) * z - x * (b[2] - a[2])) / d;
                if (u < 0 || v < 0 || u + v > 1) continue;
                this.put(n, i, j, a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]));
                some = true;
            }
        return some;
    }
}

/** The stage's floors, by whether they can be walked to from any of `points`. */
export function walkedFloors(floors: readonly Triangle[], points: readonly Point[]): Floors {
    const squares = new Squares(floors);
    const seen = new Uint8Array(squares.key.length);
    const queue: number[] = [];
    const come = (s: number): void => {
        if (seen[s]) return;
        seen[s] = 1;
        queue.push(s);
    };
    for (const [x, y, z] of points) {
        const under = squares.at(keyOf(cellOf(x), cellOf(z))).filter(s => { const h = squares.height[s] ?? NaN; return h <= y + UNDER_FLOOR && h >= y - OVER_FLOOR; });
        const top = under.reduce((most, s) => Math.max(most, squares.height[s] ?? -Infinity), -Infinity);
        for (const s of under) if (squares.height[s] === top) come(s);
    }
    for (let n = 0; n < queue.length; n++) {
        const s = queue[n] ?? 0;
        const [key, height] = [squares.key[s] ?? NaN, squares.height[s] ?? NaN];
        for (const beside of [key, key - 1, key + 1, key - ROW, key + ROW]) for (const to of squares.at(beside)) if (Math.abs((squares.height[to] ?? NaN) - height) <= STEP) come(to);
    }
    const walked = new Set<number>();
    seen.forEach((yes, s) => { if (yes) walked.add(squares.triangle[s] ?? -1); });
    return { walked: floors.filter((_, n) => walked.has(n)), rest: floors.filter((_, n) => !walked.has(n)) };
}
