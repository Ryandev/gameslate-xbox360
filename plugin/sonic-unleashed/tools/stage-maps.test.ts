import { FloorplanDrawingSchema, LocationMetaSchema, worldToMapPoint } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { actStageXml, arArchive, pathXml, setXml, xdvdfsImage, xmemStored } from '../fixtures/fake-disc.js';
import { SU_DAY_ROOM } from '../places.js';
import { openSuDisc } from './disc.js';
import { buildActMap, drawCourse, flattenSpline } from './stage-maps.js';
import { frameOf } from './town-maps.js';

const ACT = { stageName: 'ActD_EU', place: { id: 'rooftop-run', name: 'Rooftop Run (Spagonia)' } };

interface ActOptions {
    /** the stage's own files, past the ones every test act holds */
    files?: Record<string, string>;
    /** the stage's set files and whether each is on at the start */
    sets?: ReadonlyArray<{ file: string; active?: boolean }>;
    paths?: readonly string[];
    noStart?: boolean;
    noGuide?: boolean;
    /** the stage and guide files in the archive's first part, the rest in its second */
    split?: boolean;
}

/* the act's archive as the disc lays it out, with a course and objects this test chose: a guide
 * path along x from the start to the goal, a grind rail and a camera path beside it */
function actDisc(o: ActOptions = {}) {
    const files: Record<string, string> = {
        'Stage.stg.xml': actStageXml({
            ...(o.noStart ? {} : { start: [0, 5, 0] }),
            paths: o.paths ?? ['Path'],
            sets: o.sets ?? [
                { file: 'Base.set.xml', active: true },
                { file: 'Medal.set.xml', active: true },
                { file: 'Mission_EU_S10.set.xml', active: false },
                { file: 'Effect.set.xml', active: true },
            ],
        }),
        'Base.set.xml': setXml([{ type: 'Ring', at: [10, 0, 0] }, { type: 'GoalRing', at: [100, 0, 20] }]),
        'Medal.set.xml': setXml([
            { type: 'MedalSun', index: 0, at: [40, 3, 2] },
            { type: 'MedalMoon', index: 0, at: [60, 0, -4] },
            { type: 'MedalMoon', index: 1, at: [80, 1, 6] },
        ]),
        'Mission_EU_S10.set.xml': setXml([{ type: 'GoalRing', at: [-30, 0, 0] }, { type: 'MedalMoon', index: 0, at: [-20, 0, 0] }]),
        'Path.path.xml': pathXml([
            { name: 'Area1_grind001@GR', splines: [[{ at: [20, 2, 10] }, { at: [50, 2, 10] }]] },
            { name: 'Area2_path001@SV', splines: [[{ at: [50, 0, 0] }, { at: [60, 0, 0] }], [{ at: [50, 0, 2] }, { at: [60, 0, 2] }]] },
            { name: 'Area2_quick001@QS', splines: [[{ at: [60, 0, 0] }, { at: [70, 0, 0] }]] },
            { name: 'Area3_dash001@DP', splines: [[{ at: [70, 0, 0] }, { at: [80, 0, 0] }]] },
            { name: 'Area1_camera001', splines: [[{ at: [0, 50, -200] }, { at: [100, 50, -200] }]] },
        ]),
        ...(o.noGuide ? {} : { 'StageGuidePath.path.xml': pathXml([{ name: 'StageGuidePath', splines: [[{ at: [0, 5, 0] }, { at: [100, 0, 20] }]] }]) }),
        ...o.files,
    };
    /* compressed, as the disc holds them */
    if (!o.split) return openSuDisc(xdvdfsImage({ '#ActD_EU.ar.00': xmemStored(arArchive(files)) }));
    const { 'Stage.stg.xml': stage = '', 'StageGuidePath.path.xml': guide = '', ...rest } = files;
    return openSuDisc(
        xdvdfsImage({ '#ActD_EU.ar.00': xmemStored(arArchive({ 'Stage.stg.xml': stage, 'StageGuidePath.path.xml': guide })), '#ActD_EU.ar.01': arArchive(rest) }),
    );
}

const pins = (map: ReturnType<typeof buildActMap>) =>
    (map.location.map?.layers[0]?.landmarks ?? []).filter(p => p.kind !== 'calibration').map(p => [p.id, p.label, p.world, p.category]);

describe('a course seen from above', () => {
    const frame = frameOf([[0, 0, 0], [100, 0, 100]]);

    it('draws a corner knot to the next as one straight line, x right and z down', () => {
        expect(flattenSpline([{ point: [0, 0, 0], in: [0, 0, 0], out: [0, 0, 0] }, { point: [100, 9, 0], in: [100, 9, 0], out: [100, 9, 0] }], frame)).toBe(
            'M70 70L930 70',
        );
        /* a straight run: the handles on the line, the height aside */
        expect(flattenSpline([{ point: [0, 0, 0], in: [0, 0, 0], out: [30, 4, 0] }, { point: [100, 9, 0], in: [70, 2, 0], out: [100, 9, 0] }], frame)).toBe(
            'M70 70L930 70',
        );
    });

    it("follows the handles' curve, through the knots, in short steps", () => {
        /* a quarter bend: out along +x, in from +z */
        const d =
            flattenSpline(
                [
                    { point: [0, 0, 0], in: [0, 0, 0], out: [55, 0, 0] },
                    { point: [100, 0, 100], in: [100, 0, 45], out: [100, 0, 100] },
                ],
                frame,
            ) ?? '';
        const points = d.slice(1).split('L').map(p => p.split(' ').map(Number));
        expect(points[0]).toEqual([70, 70]);
        expect(points.at(-1)).toEqual([930, 930]);
        expect(points.length).toBe(17);
        /* the middle of the bend lies above the straight diagonal (u > v): the curve, not the chord */
        const [u = 0, v = 0] = points[8] ?? [];
        expect(u).toBeGreaterThan(v + 100);
    });

    it('draws nothing for a spline of one knot, and refuses a course with nothing to draw', () => {
        expect(flattenSpline([{ point: [0, 0, 0], in: [0, 0, 0], out: [0, 0, 0] }], frame)).toBeUndefined();
        expect(() => drawCourse({ guide: [], lanes: [{ name: 'a@GR', splines: [[]] }] }, frame)).toThrow(/no course to draw/);
    });

    it('draws the lanes under the guide path, each its own stroke', () => {
        const line = [{ point: [0, 0, 0] as const, in: [0, 0, 0] as const, out: [0, 0, 0] as const }, { point: [100, 0, 0] as const, in: [100, 0, 0] as const, out: [100, 0, 0] as const }];
        const drawing = drawCourse({ guide: [{ name: 'StageGuidePath', splines: [line] }], lanes: [{ name: 'b@SV', splines: [line, line] }] }, frame);
        expect(FloorplanDrawingSchema.parse(drawing)).toBeTruthy();
        expect(drawing.layers.map(l => [l.strokeWidth, l.paths.length])).toEqual([
            [2, 2],
            [4, 1],
        ]);
    });
});

describe("a day act's map", () => {
    it('SU-23: draws the guide path and the lanes, not the cameras, and pins the start, the goal ring and the medal file\'s medals', () => {
        const map = buildActMap(actDisc(), ACT);
        const location = LocationMetaSchema.parse(map.location);
        expect(location.name).toBe('Rooftop Run (Spagonia)');
        const [layer] = location.map?.layers ?? [];
        expect(location.map?.layers).toHaveLength(1);
        expect(layer?.rooms).toEqual([SU_DAY_ROOM]);
        expect(layer?.svg).toBe('maps/rooftop-run.svg');
        expect(pins(map)).toEqual([
            ['start', 'Start', [0, 5, 0], 'start'],
            ['goal', 'Goal ring', [100, 0, 20], 'goal'],
            ['sun-medal-0', 'Sun Medal 1', [40, 3, 2], 'sun-medals'],
            ['moon-medal-0', 'Moon Medal 1', [60, 0, -4], 'moon-medals'],
            ['moon-medal-1', 'Moon Medal 2', [80, 1, 6], 'moon-medals'],
        ]);
        /* the lanes: the grind rail, the side-view path's two edges, the quick-step and dash paths */
        expect(FloorplanDrawingSchema.parse(map.floorplan).layers.map(l => l.paths.length)).toEqual([5, 1]);
        /* the camera path, 200 behind, is out of the drawing and the frame: the course spans the view */
        const all = map.floorplan.layers.flatMap(l => l.paths).join('');
        const vs = [...all.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map(m => Number(m[1]));
        expect(Math.min(...vs)).toBeGreaterThan(300);
    });

    it('draws each pin where the world puts it, the course framed in the view', () => {
        const layer = buildActMap(actDisc(), ACT).location.map?.layers[0];
        if (!layer) throw new Error('no layer');
        const start = worldToMapPoint(layer, { x: 0, y: 5, z: 0, headingDeg: 0 });
        const goal = worldToMapPoint(layer, { x: 100, y: 0, z: 20, headingDeg: 0 });
        expect(start.u).toBe(70);
        expect(goal.u).toBe(930);
        expect(goal.v).toBeGreaterThan(start.v);
    });

    it("takes the goal rings of the files on at the start; where none is, a later file's, never a mission's", () => {
        /* two on at the start, one at the same place twice: two pins */
        const two = actDisc({ files: { 'Base.set.xml': setXml([{ type: 'GoalRing', at: [100, 0, 20] }, { type: 'GoalRing', at: [100, 0, 20] }, { type: 'GoalRing', at: [90, 0, 0] }]) } });
        expect(pins(buildActMap(two, ACT)).filter(p => p[3] === 'goal')).toEqual([
            ['goal', 'Goal ring 1', [100, 0, 20], 'goal'],
            ['goal-2', 'Goal ring 2', [90, 0, 0], 'goal'],
        ]);
        /* the goal only in a file the stage turns on later (a short act's last section) */
        const later = actDisc({
            sets: [
                { file: 'Base.set.xml', active: true },
                { file: 'Set3.set.xml', active: false },
                { file: 'Mission_EU_S10.set.xml', active: false },
            ],
            files: { 'Base.set.xml': setXml([]), 'Set3.set.xml': setXml([{ type: 'GoalRing', at: [70, 0, 0] }]) },
        });
        expect(pins(buildActMap(later, ACT)).filter(p => p[3] === 'goal')).toEqual([['goal', 'Goal ring', [70, 0, 0], 'goal']]);
        /* an act with no goal ring but a mission's: no goal pin */
        const none = actDisc({ files: { 'Base.set.xml': setXml([]) } });
        expect(pins(buildActMap(none, ACT)).filter(p => p[3] === 'goal')).toEqual([]);
    });

    it('needs no start, no guide path and no lanes file while it has a course', () => {
        expect(() => buildActMap(actDisc({ noGuide: true }), ACT)).not.toThrow();
        expect(pins(buildActMap(actDisc({ noStart: true, paths: [] }), ACT))[0]?.[0]).toBe('goal');
        expect(() => buildActMap(actDisc({ noGuide: true, paths: [] }), ACT)).toThrow(/no course to draw/);
    });

    it('reads past a listed set file the archive lacks, but not a medal file or a path file', () => {
        /* Effect.set.xml is listed and absent in every test act */
        expect(() => buildActMap(actDisc(), ACT)).not.toThrow();
        const noMedals = actDisc({ sets: [{ file: 'Base.set.xml', active: true }, { file: 'Medal.set.set.xml', active: true }] });
        expect(() => buildActMap(noMedals, ACT)).toThrow(/loads Medal.set.set.xml, which it doesn't hold/);
        expect(() => buildActMap(actDisc({ paths: ['Path', 'Other'] }), ACT)).toThrow(/loads Other.path.xml, which it doesn't hold/);
    });

    it("reads an act's files from every part of its archive", () => {
        const map = buildActMap(actDisc({ split: true }), ACT);
        expect(pins(map).map(p => p[0])).toEqual(['start', 'goal', 'sun-medal-0', 'moon-medal-0', 'moon-medal-1']);
        expect(map.floorplan.layers.map(l => l.paths.length)).toEqual([5, 1]);
    });

    it('refuses two medals that would share a pin id', () => {
        const twice = actDisc({ files: { 'Medal.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [1, 0, 1] }, { type: 'MedalSun', index: 0, at: [2, 0, 1] }]) } });
        expect(() => buildActMap(twice, ACT)).toThrow(/two Sun Medals with the id sun-medal-0/);
    });
});
