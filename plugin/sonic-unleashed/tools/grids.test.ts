import { describe, expect, it } from 'vitest';
import { buildKernel } from '../../../tools/kernel/build.js';
import { kernelFrom } from '../../../tools/kernel/native.js';
import { Engine } from './drawn/engine.js';
import { VIEW } from './frame.js';
import { cellFor, plainGrids } from './ground.js';
import { kernelGrids } from './grids.js';
import type { Triangle } from './havok.js';

const kernel = new Engine(kernelFrom(buildKernel()));
const grids = kernelGrids(() => kernel);

/* floors of every size and slope, some over each other, some past the map's edges; the same ones every run */
function floors(count: number): Triangle[] {
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, n) => {
        const size = n % 9 === 0 ? 400 : 30;
        const [x, y, z] = [next() * 1100 - 50, next() * 200 - 100, next() * 1100 - 50];
        const corner = () => [x + (next() - 0.5) * size, y + (next() - 0.5) * 20, z + (next() - 0.5) * size] as const;
        return [corner(), corner(), corner()];
    });
}
const FRAME = { scale: 0.93, tx: 11, ty: -7 };
const FLOORS = floors(300);

describe('kernelGrids', () => {
    it.each([[1.7, true], [1.7, false], [0.6, true], [VIEW, true]])('SU-39: gives the cells the plain loops give, in the same order: cells of %d, edges %s', (cell, edges) => {
        const mine = grids.grid(cell, FRAME, FLOORS, edges);
        const plain = plainGrids.grid(cell, FRAME, FLOORS, edges);
        expect(plain.tiles.size).toBeGreaterThan(0);
        expect([...mine.tiles.keys()]).toEqual([...plain.tiles.keys()]);
        /* -0 is 0 here: both are the same height */
        const differ = [...plain.tiles].flatMap(([key, tile]) => [...tile].map((h, n) => [h, mine.tiles.get(key)?.[n]]).filter(([a, b]) => a !== b));
        expect(differ).toEqual([]);
        expect(mine.across).toBe(plain.across);
    });

    it('SU-39: counts the cells, and each height, as the plain loops do', () => {
        const grid = plainGrids.grid(1.7, FRAME, FLOORS, true);
        expect(cellFor(FRAME, FLOORS, grids)).toBe(cellFor(FRAME, FLOORS));
        expect(plainGrids.heights(grid).length).toBeGreaterThan(100);
        expect(grids.heights(grid)).toEqual(plainGrids.heights(grid));
    });

    it('SU-39: draws the outlines the plain loops draw, whole and from a height up', () => {
        const grid = plainGrids.grid(1.7, FRAME, FLOORS, true);
        for (const least of [-Infinity, -20, 0.125, 60]) {
            const plain = plainGrids.loops(grid, least);
            expect(plain.length).toBeGreaterThan(5);
            expect(grids.loops(grid, least)).toEqual(plain);
        }
        expect(grids.loops(grid, 1e6)).toEqual([]);
    });

    it('SU-39: has no cells for no floors, and none for one past the map', () => {
        for (const list of [[], [[[5000, 0, 0], [5010, 0, 0], [5000, 0, 10]]] as Triangle[]]) {
            expect(grids.grid(1, FRAME, list, true).tiles.size).toBe(0);
            expect(grids.count(1, FRAME, list)).toBe(0);
            expect(grids.heights(plainGrids.grid(1, FRAME, list, true))).toEqual([]);
        }
    });

    it('SU-39: refuses heights too far apart to count, never running on', () => {
        const far: Triangle[] = [[[0, 0, 0], [50, 0, 0], [0, 0, 50]], [[100, 1e9, 100], [150, 1e9, 100], [100, 1e9, 150]]];
        expect(() => grids.heights(plainGrids.grid(1, FRAME, far, false))).toThrow('gridHeights');
    });
});
