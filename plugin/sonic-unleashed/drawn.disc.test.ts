import fs from 'node:fs';
import { decodeHeights, type FloorplanDrawingOutput } from '@mabelguide/sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE } from '../../tools/kernel/build.js';
import { kernelFrom } from '../../tools/kernel/native.js';
import { SU_NIGHT_ACTS, SU_TOWNS } from './places.js';
import { openImage } from './fixtures/disc-image.js';
import { actGround, mapSources, townGround } from './tools/assets.js';
import { openSuDisc, unpackWith } from './tools/disc.js';
import { engine, useKernel } from './tools/drawn/engine.js';
import { drawStage, sideOf, type Outlined } from './tools/drawn/stage.js';
import { VIEW } from './tools/frame.js';
import type { Triangle } from './tools/havok.js';
import { FORMS, actMapOf, knownPlaces, readActStage } from './tools/stage-maps.js';
import { buildTownMap } from './tools/town-maps.js';

/*
 * Every map's picture, painted from the player's own disc image, named by SONIC_UNLEASHED_DISC, and
 * held to the Outline built beside it. Skipped without it.
 */
const discPath = process.env['SONIC_UNLEASHED_DISC'];

/* the Outline on a grid of map units: a picture goes on for a few steps past it, never this many units */
const CELLS = VIEW;
const REACH_CELLS = 5;
type Loop = ReadonlyArray<readonly [number, number]>;

/** What an Outline fills, each shape as its loops: its layers, and the ground it shades by height, small pieces the layers leave out and all. */
function shapesOf({ layers, heights }: FloorplanDrawingOutput): Loop[][] {
    const loopsIn = (path: string): Loop[] => path.split('M').filter(Boolean).map(l => l.replace('Z', '').split('L').map(p => {
        const [x = NaN, y = NaN] = p.split(' ').map(Number);
        return [x, y] as const;
    }));
    /* each loop by itself where the Outline doesn't cut one out of another */
    const filled = layers.filter(l => l.fill).flatMap(l => l.paths.flatMap(p => (l.fillRule === 'evenodd' ? [loopsIn(p)] : loopsIn(p).map(loop => [loop]))));
    const ground = heights ? decodeHeights(heights.data).triangles : [];
    const tiles = Array.from({ length: ground.length / 9 }, (_, t): Loop[] => [[0, 3, 6].map(c => [ground[t * 9 + c] ?? NaN, ground[t * 9 + c + 1] ?? NaN] as const)]);
    return [...filled, ...tiles];
}

/** The cells the shapes' insides and edges touch, and those within reach of them. */
function allowedBy(shapes: readonly Loop[][]): Uint8Array {
    const inside = new Uint8Array(CELLS * CELLS);
    const mark = (x: number, y: number) => {
        const [i, j] = [Math.floor(x), Math.floor(y)];
        if (i >= 0 && j >= 0 && i < CELLS && j < CELLS) inside[j * CELLS + i] = 1;
    };
    for (const loops of shapes) {
        const crossings = new Map<number, number[]>();
        for (const loop of loops)
            loop.forEach(([x0, y0], n) => {
                const [x1, y1] = loop[(n + 1) % loop.length] ?? [NaN, NaN];
                const steps = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1;
                for (let s = 0; s <= steps; s++) mark(x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps);
                for (let j = Math.floor(Math.min(y0, y1)); j <= Math.max(y0, y1); j++) {
                    const y = j + 0.5;
                    if (y0 <= y !== y1 <= y) crossings.set(j, [...(crossings.get(j) ?? []), x0 + ((y - y0) / (y1 - y0)) * (x1 - x0)]);
                }
            });
        for (const [j, found] of crossings) {
            const row = found.sort((a, b) => a - b);
            for (let c = 0; c + 1 < row.length; c += 2) for (let x = row[c] ?? 0; x < (row[c + 1] ?? 0); x++) mark(x, j);
        }
    }
    const widened = (from: Uint8Array, step: number) => from.map((_, i) => {
        for (let r = -REACH_CELLS; r <= REACH_CELLS; r++) if (from[i + r * step]) return 1;
        return 0;
    });
    return widened(widened(inside, 1), CELLS);
}

type Point = Triangle[number];
/* a point is over its own floor by at most this, or a little under it */
const [OVER_FLOOR, UNDER_FLOOR] = [4, 1];
/* paint this far over the floor stood on hides it: past the painter's own HEAD */
const HIDES = 2.6;

/** The height of the highest of `floors` under a point, by its own height; undefined where it has none. */
function floorUnder(floors: readonly Triangle[], [x, y, z]: Point): number | undefined {
    const heights = floors.flatMap(([a, b, c]) => {
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d;
        const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
        const h = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
        return u >= 0 && v >= 0 && u + v <= 1 && h <= y + UNDER_FLOOR && h >= y - OVER_FLOOR ? [h] : [];
    });
    return heights.length ? Math.max(...heights) : undefined;
}

/** Of the points with a floor of their own, how many have something painted over head height above it. */
function hiddenIn(disc: ReturnType<typeof openSuDisc>, stage: string, ground: Outlined, points: readonly Point[]): { hidden: number; all: number } {
    const kernel = engine();
    const heights: Float32Array[] = [];
    let box = { left: 0, top: 0, wide: 0, high: 0 };
    drawStage(kernel, disc, stage, ground, phase => {
        if (phase !== 'faces' && phase !== 'roofs') return;
        const n = (fn: string) => kernel.number('the canvas', fn);
        box = { left: n('boxLeft'), top: n('boxTop'), wide: n('boxWidth'), high: n('boxHeight') };
        heights.push(new Float32Array(kernel.read(n('depthAt'), box.wide * box.high * 4).slice().buffer));
    });
    const { frame } = ground;
    const k = sideOf(frame) / VIEW;
    const floors = [...ground.ground, ...(ground.rest ?? [])];
    const stood = points.flatMap(p => { const floor = floorUnder(floors, p); return floor === undefined ? [] : [{ p, floor }]; });
    const hidden = stood.filter(({ p, floor }) => {
        const at = (Math.floor((frame.scale * p[2] + frame.ty) * k) - box.top) * box.wide + Math.floor((frame.scale * p[0] + frame.tx) * k) - box.left;
        return heights.some(h => (h[at] ?? -Infinity) > floor + HIDES);
    });
    return { hidden: hidden.length, all: stood.length };
}

/* paints every map of a whole disc: room, not a budget */
describe.runIf(discPath)("the pictures from the player's disc", { timeout: 1_800_000 }, () => {
    beforeAll(() => {
        useKernel(kernelFrom(fs.readFileSync(MODULE)));
        unpackWith(bytes => engine().unpacked(bytes));
    });
    afterAll(() => useKernel(undefined));

    it('SU-38, SU-40, SU-43: every town and night act has one and no day act does, with nothing painted past its Outline', () => {
        const disc = openSuDisc(openImage(discPath ?? ''));
        const drawn: string[] = [];
        const held: string[] = [];
        for (const source of mapSources(disc)) {
            const outputs = source.build(disc);
            const plan = outputs.find(o => o.kind === 'floorplan');
            if (plan?.kind !== 'floorplan') throw new Error(`${source.place.id}: no Outline`);
            const allowed = allowedBy(shapesOf(plan.drawing));
            const location = outputs.find(o => o.kind === 'location');
            const layers = location?.kind === 'location' ? location.location.map?.layers.map(l => l.id) : undefined;
            for (const o of outputs) {
                if (o.kind !== 'image') continue;
                drawn.push(o.id);
                /* the app finds a picture by its layer's id */
                expect(layers).toContain(o.id);
                /* a sea may fill a whole Outline: then nothing is past it */
                if (allowed.includes(0)) held.push(o.id);
                let past = 0;
                for (let i = 0; i < o.width * o.height; i++) {
                    if (o.pixels[i * 4 + 3] === 0) continue;
                    const [x, y] = [i % o.width, Math.floor(i / o.width)];
                    if (!allowed[Math.floor(((y + 0.5) * CELLS) / o.height) * CELLS + Math.floor(((x + 0.5) * CELLS) / o.width)]) past++;
                }
                expect(past, o.id).toBe(0);
            }
        }
        expect(held.length).toBeGreaterThan(drawn.length * 0.8);
        const built = new Set(mapSources(disc).map(m => m.place.id));
        const nights = SU_NIGHT_ACTS.filter(a => built.has(a.place.id));
        expect(nights).toHaveLength(12);
        const wanted = [...SU_TOWNS.flatMap(t => [`${t.place.id}-day`, `${t.place.id}-night`]), ...nights.map(a => `${a.place.id}-night`)];
        expect(drawn.sort()).toEqual(wanted.sort());
    });

    it('SU-44: hardly ever paints a roof over a floor the player stands on', () => {
        const disc = openSuDisc(openImage(discPath ?? ''));
        const found: Array<{ stage: string; hidden: number; all: number }> = [];
        for (const town of SU_TOWNS) {
            const { frame, mesh } = buildTownMap(disc, town);
            const ground = townGround(mesh, frame);
            const middles = ground.ground.map(([a, b, c]): Point => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
            for (const stage of [`Town_${town.stagePart}`, `Town_${town.stagePart}_Night`]) found.push({ stage, ...hiddenIn(disc, stage, ground, middles) });
        }
        const built = new Set(mapSources(disc).map(m => m.place.id));
        for (const act of SU_NIGHT_ACTS.filter(a => built.has(a.place.id))) {
            const stage = readActStage(disc, act.stageName, FORMS.night);
            found.push({ stage: act.stageName, ...hiddenIn(disc, act.stageName, actGround(stage, actMapOf(act, stage).frame), knownPlaces(stage)) });
        }
        expect(found).toHaveLength(28);
        /* what's left: storeys walked one over another, a prop's own top, a lintel. A map of roofs is far past both. */
        for (const { stage, hidden, all } of found) {
            expect(all, stage).toBeGreaterThan(100);
            expect(hidden / all, stage).toBeLessThan(0.1);
        }
        const sum = (of: 'hidden' | 'all') => found.reduce((n, f) => n + f[of], 0);
        expect(sum('hidden') / sum('all')).toBeLessThan(0.02);
    });
});
