import fs from 'node:fs';
import { decodeHeights, type FloorplanDrawingOutput } from '@gameslate/sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE } from '../../tools/kernel/build.js';
import { kernelFrom } from '../../tools/kernel/native.js';
import { SU_DAY_ACTS, SU_NIGHT_ACTS, SU_TOWNS } from './places.js';
import { openImage } from './fixtures/disc-image.js';
import { mapSources } from './tools/assets.js';
import { openSuDisc, unpackWith } from './tools/disc.js';
import { engine, useKernel } from './tools/drawn/engine.js';
import { VIEW } from './tools/frame.js';

/*
 * Every map's picture, painted from the player's own disc image, named by SONIC_UNLEASHED_DISC, and
 * held to the Outline built beside it. Skipped without it.
 */
const discPath = process.env['SONIC_UNLEASHED_DISC'];

/* the acts whose ground the terrain fills under half of: they keep their Outline alone (README, Map) */
const BARE = ['windmill-isle-day-act-3-day', 'jungle-joyride-day-act-3-day'];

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

/* paints every map of a whole disc: room, not a budget */
describe.runIf(discPath)("the pictures from the player's disc", { timeout: 1_800_000 }, () => {
    beforeAll(() => {
        useKernel(kernelFrom(fs.readFileSync(MODULE)));
        unpackWith(bytes => engine().unpacked(bytes));
    });
    afterAll(() => useKernel(undefined));

    it('SU-38, SU-40: every map but the bare ones has one, with nothing painted past its Outline', () => {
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
        const every = [...SU_TOWNS.flatMap(t => [`${t.place.id}-day`, `${t.place.id}-night`]), ...[...SU_DAY_ACTS, ...SU_NIGHT_ACTS].map(a => `${a.place.id}-${a.form}`)];
        const built = new Set(mapSources(disc).map(m => m.place.id));
        const wanted = every.filter(id => built.has(id.replace(/-(day|night)$/, '')) && !BARE.includes(id));
        expect(drawn.sort()).toEqual(wanted.sort());
    });
});
