import { decodeHeights, FloorplanDrawingSchema, type FloorplanLayer } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { floorBody, hkxFile, type FakeBody } from '../fixtures/fake-havok.js';
import { cellFor, drawGround, facingUp, outlines } from './ground.js';
import { collisionMeshes } from './havok.js';

/* one world unit to ten of the map's */
const FRAME = { scale: 10, tx: 100, ty: 100 };
const draw = (...bodies: FakeBody[]) => drawGround(collisionMeshes(hkxFile(bodies)), FRAME).layers;

/** The even-odd test of a layer's paths at a point of the world. */
function covers(layer: FloorplanLayer | undefined, x: number, z: number): boolean {
    const [u, v] = [FRAME.scale * x + FRAME.tx, FRAME.scale * z + FRAME.ty];
    let inside = false;
    for (const loop of (layer?.paths ?? []).join('').split('Z').filter(Boolean)) {
        const points = loop.slice(1).split('L').map(p => p.split(' ').map(Number) as [number, number]);
        points.forEach(([x0, y0], n) => {
            const [x1, y1] = points[(n + 1) % points.length] ?? [x0, y0];
            if (y0 > v !== y1 > v && u < ((x1 - x0) * (v - y0)) / (y1 - y0) + x0) inside = !inside;
        });
    }
    return inside;
}
const fills = (layers: readonly FloorplanLayer[]) => layers.filter(l => l.fill);
/** The fill seen at a point: the last layer drawn there. */
const seen = (layers: readonly FloorplanLayer[], x: number, z: number) => fills(layers).filter(l => covers(l, x, z)).at(-1)?.fill;

/* Some of these draw a whole map's cells, which took 8 s on a loaded machine: room, not a budget. */
const DRAWING_TIMEOUT_MS = 60_000;

describe("a stage's ground from above", { timeout: DRAWING_TIMEOUT_MS }, () => {
    it('SU-33: draws floors where they are, and neither walls, ceilings nor the fall under the stage', () => {
        const layers = draw(
            floorBody(0, 20, 0, 10, 5, 1),
            floorBody(-10, 80, -10, 80, -100, 12),
            /* a wall along x at z = 30, and a floor's triangles wound the other way: a ceiling */
            { material: 1, vertices: [[0, 0, 30], [20, 0, 30], [20, 9, 31]], triangles: [[0, 1, 2], [0, 2, 1]] },
            { material: 1, vertices: [[40, 0, 40], [60, 0, 40], [60, 0, 60]], triangles: [[0, 1, 2]] },
        );
        expect(FloorplanDrawingSchema.parse({ width: 1000, height: 1000, layers, heights: { data: 0, reach: 100 } })).toBeTruthy();
        expect([seen(layers, 1, 1), seen(layers, 19, 9)].every(Boolean)).toBe(true);
        for (const [x, z] of [[21, 5], [10, 11], [10, 30.5], [55, 45], [70, 70]] as const) expect(seen(layers, x, z)).toBeUndefined();
    });

    it('SU-33: draws a floor whatever it is made of, and a slope a foot can hold, not one as steep as a wall', () => {
        for (const material of [undefined, 0, 1, 3, 14, 99]) expect(seen(draw(floorBody(0, 20, 0, 20, 0, material)), 10, 10)).toBeDefined();
        const slope = (degrees: number) => {
            const rise = 20 * Math.tan((degrees * Math.PI) / 180);
            return draw({ material: 1, vertices: [[0, 0, 0], [20, rise, 0], [20, rise, 20], [0, 0, 20]], triangles: [[0, 2, 1], [0, 3, 2]] });
        };
        expect(seen(slope(50), 10, 10)).toBeDefined();
        expect(slope(75)).toEqual([]);
    });

    it('SU-33: shades a ramp by the height along it, and shows whichever of a ramp and a floor is higher', () => {
        const ramp: FakeBody = { material: 1, vertices: [[0, 0, 0], [80, 40, 0], [80, 40, 20], [0, 0, 20]], triangles: [[0, 2, 1], [0, 3, 2]] };
        const alone = draw(ramp);
        const greys = [5, 25, 45, 75].map(x => Number.parseInt((seen(alone, x, 10) ?? '#0').slice(1, 3), 16));
        expect(greys).toEqual([...new Set(greys)].sort((a, b) => a - b));
        /* a floor level with the ramp's middle: one flat grey as far as there */
        const crossed = draw(ramp, floorBody(0, 80, 0, 20, 20, 1));
        expect(seen(crossed, 2, 10)).toBe(seen(crossed, 35, 10));
        expect(seen(crossed, 75, 10)).not.toBe(seen(crossed, 35, 10));
    });

    it("SU-34: hands over every floor's own triangles with their heights, the hidden ones too, but none under the water nor the fall", () => {
        const { layers, heights } = drawGround(
            collisionMeshes(hkxFile([
                floorBody(0, 40, 0, 40, 0, 1), floorBody(10, 20, 10, 20, 30.25, 1), floorBody(50, 60, 0, 40, 5, 2), floorBody(50, 60, 0, 40, 2, 1), floorBody(-10, 80, -10, 80, -100, 12),
                /* a wall and a ceiling, each at heights of its own */
                { material: 1, vertices: [[0, 50, 30], [20, 50, 30], [20, 59, 31]], triangles: [[0, 1, 2], [0, 2, 1]] },
                { material: 1, vertices: [[40, 70, 40], [60, 70, 40], [60, 70, 60]], triangles: [[0, 1, 2]] },
            ])),
            FRAME,
        );
        if (!heights) throw new Error('no heights');
        const { triangles, walls } = decodeHeights(heights.data);
        const corners = Array.from({ length: triangles.length / 3 }, (_, n) => [...triangles.subarray(n * 3, n * 3 + 3)]);
        const spanAt = (height: number, axis: number) => corners.filter(c => c[2] === height).map(c => c[axis] ?? NaN).sort((a, b) => a - b);
        expect([...new Set(corners.map(c => c[2]))]).toEqual([0, 30.25]);
        /* where the drawing puts them */
        expect([spanAt(0, 0)[0], spanAt(0, 0).at(-1), spanAt(30.25, 1)[0], spanAt(30.25, 1).at(-1)]).toEqual([100, 500, 200, 300]);
        expect(heights.reach).toBe(200);
        expect(walls).toHaveLength(0);
        /* the shaded ground takes the bands' and their outline's place, over the water and a quiet edge */
        expect(layers.slice(0, 2).map(l => [Boolean(l.fill), l.ground])).toEqual([[true, undefined], [false, undefined]]);
        expect(layers.slice(2).every(l => l.ground)).toBe(true);
    });

    /* the area the heights cover, in the map's square units, and how far they reach across it */
    const covered = (...bodies: FakeBody[]) => {
        const { heights } = drawGround(collisionMeshes(hkxFile(bodies)), FRAME);
        if (!heights) throw new Error('no heights');
        const { triangles: t } = decodeHeights(heights.data);
        const at = (n: number) => t[n] ?? NaN;
        let area = 0;
        for (let n = 0; n < t.length; n += 9) area += Math.abs((at(n + 3) - at(n)) * (at(n + 7) - at(n + 1)) - (at(n + 6) - at(n)) * (at(n + 4) - at(n + 1))) / 2;
        const across = [...t].filter((_, n) => n % 3 !== 2);
        return { area, from: Math.min(...across), to: Math.max(...across) };
    };

    it('SU-34: takes a pool in the middle of a wide floor out of it, every pool', () => {
        const floor = floorBody(0, 60, 0, 60, 0, 1);
        expect(covered(floor).area).toBeCloseTo(360_000, -1);
        expect(covered(floor, floorBody(40, 44, 20, 24, 1, 2)).area).toBeCloseTo(360_000 - 1600, -1);
        expect(covered(floor, floorBody(40, 44, 20, 24, 1, 2), floorBody(10, 12, 40, 42, 1, 2)).area).toBeCloseTo(360_000 - 2000, -1);
    });

    it('SU-34: hands over only the ground on the map', () => {
        const { area, from, to } = covered(floorBody(70, 120, 0, 20, 0, 1));
        expect([from, to]).toEqual([100, 1000]);
        expect(area).toBeCloseTo(200 * 200, -1);
    });

    it('SU-34: marks nothing as ground, and hands over no heights, where there is none', () => {
        const wet = drawGround(collisionMeshes(hkxFile([floorBody(0, 60, 0, 60, 0, 2), floorBody(10, 20, 10, 20, -5, 1)])), FRAME);
        expect(wet.heights).toBeUndefined();
        expect(wet.layers.map(l => l.ground)).toEqual([undefined]);
    });

    it('SU-34: draws the quiet edge along the floors and the shore, not where the map ends nor between two floors that meet', () => {
        const edgeOf = (...bodies: FakeBody[]) => {
            const quiet = draw(...bodies).find(l => l.stroke && !l.ground)?.paths.join('') ?? '';
            return [...quiet.matchAll(/M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)/g)].map(m => m.slice(1).map(Number) as [number, number, number, number]);
        };
        const lengthOf = (lines: ReturnType<typeof edgeOf>) => lines.reduce((sum, [a, b, c, d]) => sum + Math.hypot(c - a, d - b), 0);
        /* two floors side by side, 600 by 200 of the map between them; the 200 they share is no edge */
        const both = lengthOf(edgeOf(floorBody(0, 30, 0, 20, 0, 1), floorBody(30, 60, 0, 20, 0, 1)));
        expect(Math.abs(both - 1600)).toBeLessThan(40);
        /* one that runs off the map's right side: three sides */
        expect(Math.abs(lengthOf(edgeOf(floorBody(70, 120, 0, 20, 0, 1))) - (200 + 2 * 200))).toBeLessThan(40);
        /* a beach, under the water as far as x = 20 */
        const beach: FakeBody = { material: 1, vertices: [[0, 0, 0], [40, 20, 0], [40, 20, 20], [0, 0, 20]], triangles: [[0, 2, 1], [0, 3, 2]] };
        const shore = edgeOf(beach, floorBody(-5, 45, -5, 25, 10, 2)).flatMap(([a, , c]) => [a, c]);
        expect(Math.min(...shore)).toBeCloseTo(300, 0);
    });

    it('takes cells no finer than the app can show, bigger where the floor fills the map, whatever lies off it', () => {
        const cell = (...bodies: FakeBody[]) => cellFor(FRAME, collisionMeshes(hkxFile(bodies)).flatMap(m => m.triangles.filter(t => facingUp(t) > 0)));
        const [small, full] = [floorBody(0, 5, 0, 5, 0), floorBody(-10, 90, -10, 90, 0)];
        expect(cell(small)).toBe(2.5);
        expect(cellFor({ ...FRAME, scale: 0.01 }, [])).toBe(0.1);
        const atScaleOne = { scale: 1, tx: 0, ty: 0 };
        const whole = collisionMeshes(hkxFile([floorBody(-500, 5000, -500, 5000, 0)])).flatMap(m => m.triangles.filter(t => facingUp(t) > 0));
        /* a million square units of floor in a quarter of a million cells: 2 on a side */
        expect(cellFor(atScaleOne, whole)).toBeCloseTo(2, 1);
        expect(cellFor(atScaleOne, [...whole, ...whole])).toBeCloseTo(2, 1);
        expect(cell(full)).toBe(2.5);
    });

    it('SU-33: draws water under the ground, in a colour no ground has', () => {
        const layers = draw(floorBody(0, 60, 0, 60, 0, 2), floorBody(10, 20, 10, 20, 1, 1));
        const [sea, land] = [seen(layers, 40, 40), seen(layers, 15, 15)];
        expect(sea).toBeDefined();
        expect(land).toBeDefined();
        expect(land).not.toBe(sea);
        expect(seen(draw(floorBody(0, 60, 0, 60, 50, 1)), 40, 40)).not.toBe(sea);
    });

    it('SU-33: shows the higher of two floors, in a lighter band, and a body of no named material as ground', () => {
        const layers = draw(floorBody(0, 40, 0, 40, 0, 1), floorBody(10, 20, 10, 20, 30));
        const [low, high] = [seen(layers, 30, 30), seen(layers, 15, 15)];
        const order = fills(layers).map(l => l.fill);
        expect(low).toBeDefined();
        expect(order.indexOf(high)).toBeGreaterThan(order.indexOf(low));
    });

    it('SU-33: leaves the ground under the water out, and keeps what stands above it', () => {
        const layers = draw(floorBody(0, 60, 0, 60, 0, 2), floorBody(0, 60, 0, 60, -10, 1), floorBody(10, 20, 10, 20, 5, 1));
        const sea = seen(draw(floorBody(0, 60, 0, 60, 0, 2)), 40, 40) ?? '';
        const [red = 255, , blue = 0] = [1, 3, 5].map(n => Number.parseInt(sea.slice(n, n + 2), 16));
        expect(blue).toBeGreaterThan(red * 2);
        expect(seen(layers, 40, 40)).toBe(sea);
        expect(seen(layers, 15, 15)).not.toBe(sea);
    });

    it('SU-33: draws the lower of two floors darker whichever is the larger, and one flat floor in one grey', () => {
        const order = ['#30353f', '#464c5c', '#606678', '#7f8597'];
        for (const [low, high] of [[50, 15], [15, 50]] as const) {
            const layers = draw(floorBody(0, low, 0, low, 0, 1), floorBody(60, 60 + high, 0, high, 50, 1));
            expect(order.indexOf(seen(layers, 61, 1) ?? '')).toBeGreaterThan(order.indexOf(seen(layers, 1, 1) ?? ''));
        }
        /* a slab whose two triangles come out a hair apart is still one height */
        const slab = draw({ material: 1, vertices: [[0, 7.01, 0], [40, 7.02, 0], [40, 7, 40], [0, 7.03, 40]], triangles: [[0, 2, 1], [0, 3, 2]] });
        expect(new Set([[1, 5], [30, 2], [20, 20], [39, 39]].map(([x = 0, z = 0]) => seen(slab, x, z))).size).toBe(1);
    });

    it('draws a road beside a sheet far larger than the map, and the sheet itself', () => {
        /* one with a corner on the map, and one that covers it with none: neither coarsens the grid */
        for (const legs of [[[80, 0], [6000, 0], [80, 6000]], [[-900, -900], [-900, 4000], [4000, -900]]] as const) {
            const sheet: FakeBody = { material: 1, vertices: legs.map(([x, z]) => [x, -5, z] as const), triangles: [[0, 1, 2], [0, 2, 1]] };
            const layers = draw(floorBody(0, 60, 0, 3, 0, 1), sheet);
            expect(seen(layers, 30, 1.5)).toBeDefined();
            expect(seen(layers, 85, 5)).toBeDefined();
            expect(seen(layers, 30, 1.5) === seen(layers, 85, 5)).toBe(false);
        }
    });

    it('keeps a hole a hole, and draws nothing for no floor', () => {
        const ring = [floorBody(0, 30, 0, 10, 0, 1), floorBody(0, 30, 20, 30, 0, 1), floorBody(0, 10, 10, 20, 0, 1), floorBody(20, 30, 10, 20, 0, 1)];
        expect(seen(draw(...ring), 15, 15)).toBeUndefined();
        expect(seen(draw(...ring), 5, 15)).toBeDefined();
        expect(draw(floorBody(0, 10, 0, 10, 0, 12))).toEqual([]);
    });

    it('leaves out a speck, and keeps a small platform', () => {
        const [whole] = fills(draw(floorBody(0, 40, 0, 40, 0, 1), floorBody(50, 50.4, 50, 50.4, 0, 1), floorBody(60, 62, 60, 62, 0, 1)));
        expect(whole?.paths.join('').match(/M/g)).toHaveLength(2);
        expect(covers(whole, 61, 61)).toBe(true);
    });

    it.each([0, 10, 20, 30, 45, 60, 70, 135])('keeps a walkway one cell wide whole, at %i degrees', degrees => {
        const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
        /* from several places in a cell: whether two cells touch by a corner turns on it */
        for (const from of [0, 0.05, 0.1, 0.125, 0.2]) {
            const at = (along: number, across: number) => [45 + from + along * c - across * s, 0, 10 + along * s + across * c] as const;
            const layers = draw({ material: 1, vertices: [at(0, 0), at(40, 0), at(40, 0.25), at(0, 0.25)], triangles: [[0, 2, 1], [0, 3, 2]] });
            const along = Array.from({ length: 36 }, (_, n) => at(n + 2, 0.125));
            expect(along.filter(([x, , z]) => seen(layers, x, z) === undefined)).toEqual([]);
            /* one outline, not one a cell */
            expect(fills(layers)[0]?.paths.join('').match(/M/g)?.length).toBeLessThan(4);
        }
    });

    it('draws a slanted edge as a line, not a stair', () => {
        const [outline] = draw({ material: 1, vertices: [[0, 0, 0], [40, 0, 0], [0, 0, 25]], triangles: [[0, 2, 1]] }).filter(l => l.stroke && l.ground);
        const corners = outline?.paths.join('').match(/[ML]/g)?.length;
        expect(corners).toBeGreaterThanOrEqual(3);
        expect(corners).toBeLessThan(10);
    });

    it('tells a floor from a wall and a ceiling', () => {
        expect(facingUp([[0, 0, 0], [0, 0, 1], [1, 0, 0]])).toBe(1);
        expect(facingUp([[0, 0, 0], [1, 0, 0], [0, 0, 1]])).toBe(-1);
        expect(facingUp([[0, 0, 0], [1, 0, 0], [0, 1, 0]])).toBe(0);
        expect(facingUp([[0, 0, 0], [0, 0, 0], [0, 1, 0]])).toBe(0);
    });

    it('outlines two cells that touch by a corner apart', () => {
        const cells = [[1, 1], [2, 2]] as const;
        const loops = outlines(cells, (i, j) => cells.some(c => c[0] === i && c[1] === j), 10);
        expect(loops.map(l => l.length)).toEqual([4, 4]);
    });
});
