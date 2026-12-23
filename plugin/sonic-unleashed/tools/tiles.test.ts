import { describe, expect, it } from 'vitest';
import { aboveWater, onMap, type Spot, type Tile, toTile, turn } from './tiles.js';

/* a rectangle of the map as two tiles, its height given at each side */
const sheet = (u0: number, u1: number, v0: number, v1: number, at: number | ((u: number, v: number) => number)): Tile[] => {
    const spot = (u: number, v: number): Spot => [u, v, typeof at === 'number' ? at : at(u, v)];
    return [
        [spot(u0, v0), spot(u1, v0), spot(u1, v1)],
        [spot(u0, v0), spot(u1, v1), spot(u0, v1)],
    ];
};
const area = (tiles: readonly Tile[]) => tiles.reduce((sum, [a, b, c]) => sum + Math.abs(turn(a, b, c)) / 2, 0);
const spots = (tiles: readonly Tile[]) => tiles.flat();
const span = (tiles: readonly Tile[], axis: 0 | 1 | 2) => [Math.min(...spots(tiles).map(p => p[axis])), Math.max(...spots(tiles).map(p => p[axis]))];

describe("the floors in the map's square", () => {
    it('SU-34: lays a floor where the drawing does, with its own height', () => {
        expect(toTile({ scale: 2, tx: 10, ty: 20 }, [[1, 5, 3], [4, 6, 3], [1, 7, 9]])).toEqual([[12, 26, 5], [18, 26, 6], [12, 38, 7]]);
    });

    it('cuts a sheet far larger than the map to it, keeping its slope, and drops what is off it or has no area', () => {
        const cut = onMap(sheet(-4000, 6000, -4000, 6000, u => u / 10));
        expect(area(cut)).toBeCloseTo(1_000_000, 0);
        expect([span(cut, 0), span(cut, 1)]).toEqual([[0, 1000], [0, 1000]]);
        for (const [u, , height] of spots(cut)) expect(height).toBeCloseTo(u / 10, 6);
        expect(onMap([...sheet(-50, -10, 0, 40, 0), ...sheet(20, 20, 0, 40, 0)])).toEqual([]);
        const inside = sheet(10, 20, 10, 20, 3);
        expect(onMap(inside)).toEqual(inside);
    });
});

describe('the ground above the water', () => {
    const sea = sheet(0, 100, 0, 100, 10);

    it('SU-34: takes away ground under the water and keeps what stands above it, whole', () => {
        const bridge = sheet(20, 60, 20, 40, 12);
        expect(aboveWater([...sheet(10, 90, 10, 90, 4), ...bridge], sea)).toEqual(bridge);
    });

    it('SU-34: ends a beach where it meets the water', () => {
        /* 0 at u 0, 20 at u 80: under the water as far as u 40 */
        const beach = aboveWater(sheet(0, 80, 10, 50, u => u / 4), sea);
        expect(area(beach)).toBeCloseTo(40 * 40, 6);
        expect(span(beach, 0)[0]).toBeCloseTo(40, 6);
        expect(span(beach, 2)[0]).toBeCloseTo(10, 6);
    });

    it('SU-34: meets a river that runs downhill where it is as low as the ground', () => {
        /* the water 20 at u 0 and 0 at u 80, over ground at 5: above it as far as u 60 */
        const left = aboveWater(sheet(0, 80, 0, 10, 5), sheet(0, 80, 0, 10, u => 20 - u / 4));
        expect(area(left)).toBeCloseTo(20 * 10, 6);
        expect(span(left, 0)).toEqual([expect.closeTo(60, 6), 80]);
    });

    it('SU-34: cuts only what a pool covers out of the ground round it', () => {
        const around = aboveWater(sheet(0, 100, 0, 100, 5), sheet(40, 60, 40, 60, 6));
        expect(area(around)).toBeCloseTo(100 * 100 - 20 * 20, 6);
        const holds = ([a, b, c]: Tile, u: number, v: number) => {
            const p: Spot = [u, v, 0];
            const turns = [turn(a, b, p), turn(b, c, p), turn(c, a, p)];
            return turns.every(t => t > 0) || turns.every(t => t < 0);
        };
        expect(around.some(t => holds(t, 50.5, 49))).toBe(false);
        expect(around.some(t => holds(t, 39, 50.5))).toBe(true);
    });

    it('leaves ground the water only passes by as it is', () => {
        const land = sheet(150, 200, 0, 100, 0);
        expect(aboveWater(land, sea)).toEqual(land);
        /* one whose box meets the water's, the shape itself not */
        const near: Tile[] = [[[101, 95, 0], [101, 160, 0], [95, 160, 0]]];
        expect(aboveWater(near, sea)).toEqual(near);
    });
});
