/* The ground's grid and outlines (ground.ts) worked out by the kernel (tools/kernel/grid.ts): the same cells and loops, some hundred times sooner than in the sandbox's JavaScript. */
import type { Engine } from './drawn/engine.js';
import { VIEW, type Affine } from './frame.js';
import { HeightGrid, TILE, type Grids } from './ground.js';
import type { Triangle } from './havok.js';

const TILE_CELLS = TILE * TILE;
/* heights are kept to an eighth, in the kernel as in ground.ts */
const EIGHTHS = 8;

/** a copy of the kernel's bytes, which start where they like, as words or floats */
const aligned = (bytes: Uint8Array): ArrayBuffer => {
    const copy = new Uint8Array(bytes.length);
    copy.set(bytes);
    return copy.buffer;
};

export function kernelGrids(kernel: () => Engine): Grids {
    const raised = <T>(cell: number, { scale, tx, ty }: Affine, floors: readonly Triangle[], edges: boolean, take: (engine: Engine) => T): T => {
        const engine = kernel();
        return engine.within(() => {
            const triangles = engine.triangles(floors);
            engine.ask('the grid', 'gridBegin', Math.ceil(VIEW / cell));
            engine.ask('the grid', 'gridRaise', triangles, floors.length, edges ? 1 : 0, cell, scale, tx, ty);
            return take(engine);
        });
    };
    const given = <T>(grid: HeightGrid, take: (engine: Engine) => T): T => {
        const engine = kernel();
        return engine.within(() => {
            const keys = new Int32Array(grid.tiles.size);
            const cells = new Float32Array(grid.tiles.size * TILE_CELLS);
            let t = 0;
            for (const [key, tile] of grid.tiles) {
                keys[t] = key;
                cells.set(tile, t++ * TILE_CELLS);
            }
            const [tiles, from] = [engine.put('the grid', new Uint8Array(cells.buffer)), engine.put('the grid', new Uint8Array(keys.buffer))];
            engine.ask('the grid', 'gridFrom', grid.across, tiles, from, t);
            return take(engine);
        });
    };
    return {
        count: (cell, frame, floors) => raised(cell, frame, floors, false, engine => engine.ask('the grid', 'gridCells')),
        grid: (cell, frame, floors, edges) =>
            raised(cell, frame, floors, edges, engine => {
                const n = engine.ask('the grid', 'gridTiles');
                const keys = new Int32Array(aligned(engine.read(engine.ask('the grid', 'gridKeys'), n * 4)));
                const cells = new Float32Array(aligned(engine.read(engine.ask('the grid', 'gridFirst'), n * TILE_CELLS * 4)));
                return new HeightGrid(cell, new Map(Array.from(keys, (key, t) => [key, cells.subarray(t * TILE_CELLS, (t + 1) * TILE_CELLS)])));
            }),
        loops: (grid, least) =>
            given(grid, engine => {
                const at = engine.ask('an outline', 'gridTrace', least);
                const words = new Int32Array(aligned(engine.read(at, engine.ask('an outline', 'gridTraced') - at)));
                const loops: Array<Array<[number, number]>> = [];
                for (let p = 0; p < words.length; ) {
                    const turns = words[p++] ?? 0;
                    const loop: Array<[number, number]> = [];
                    for (const end = p + turns * 2; p < end; p += 2) loop.push([words[p] ?? 0, words[p + 1] ?? 0]);
                    loops.push(loop);
                }
                return loops;
            }),
        heights: grid =>
            given(grid, engine => {
                const at = engine.ask('the heights', 'gridHeights');
                const counts = new Int32Array(aligned(engine.read(at, engine.ask('the heights', 'gridSpan') * 4)));
                const lowest = engine.number('the heights', 'gridLowest');
                return Array.from(counts, (cells, n): [number, number] => [lowest + n / EIGHTHS, cells]).filter(([, cells]) => cells > 0);
            }),
    };
}
