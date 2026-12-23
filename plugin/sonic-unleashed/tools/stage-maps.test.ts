import { FloorplanDrawingSchema, LocationMetaSchema, worldToMapPoint } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { actStageXml, arArchive, pathXml, setXml, xdvdfsImage, xmemStored } from '../fixtures/fake-disc.js';
import { SU_DAY_ROOM, SU_NIGHT_ROOM } from '../places.js';
import { openSuDisc } from './disc.js';
import { fakeSuMemory, fakeSuRam, yawQuaternion } from '../fixtures/fake-ram.js';
import { readSuRaw, suState } from '../source.js';
import { buildActMap, drawCourse, flattenSpline } from './stage-maps.js';
import { frameOf, HEADING_OFFSET_DEG, HEADING_SIGN } from './town-maps.js';

const ACT = { stageName: 'ActD_EU', place: { id: 'rooftop-run', name: 'Rooftop Run (Spagonia)' }, form: 'day' } as const;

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
        expect(() => drawCourse({ guide: [], lanes: [{ name: 'a@GR', splines: [[]] }], objects: [] }, frame)).toThrow(/no course to draw/);
    });

    it('draws the lanes under the guide path, each its own stroke', () => {
        const line = [{ point: [0, 0, 0] as const, in: [0, 0, 0] as const, out: [0, 0, 0] as const }, { point: [100, 0, 0] as const, in: [100, 0, 0] as const, out: [100, 0, 0] as const }];
        const drawing = drawCourse({ guide: [{ name: 'StageGuidePath', splines: [line] }], lanes: [{ name: 'b@SV', splines: [line, line] }], objects: [] }, frame);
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

const NIGHT_ACT = { stageName: 'ActN_EUEvil', place: { id: 'rooftop-run-night', name: 'Rooftop Run by night (Spagonia)' }, form: 'night' } as const;

/* a night act as the disc lays it out: the Werehog's start under <Evil>, its areas' set files
 * (the first on at the start, the goal's later), its medal file listed twice, a hang path and a
 * side-view path in its lane file, and a guide path; every value made up */
function nightDisc(o: { start?: string; noGuide?: boolean; paths?: readonly string[]; files?: Record<string, string> } = {}) {
    const stage = actStageXml({
        start: [2, 0, -3],
        player: 'Evil',
        paths: o.paths ?? ['HangPath'],
        sets: [
            { file: 'system.set.xml', active: true },
            { file: 'Medal.set.xml', active: true },
            { file: 'Camera.set.xml', active: true },
            { file: 'area01_gimmickset.set.xml', active: true },
            { file: 'area02_gimmickset.set.xml', active: false },
            { file: 'Medal.set.xml', active: true },
            { file: 'Mission_Night.set.xml', active: false },
            { file: 'area03_gimmickset.set.xml', active: false },
        ],
    });
    const files: Record<string, string> = {
        'Stage.stg.xml': o.start === undefined ? stage : stage.replace('<y>0</y>', `<y>${o.start}</y>`),
        'system.set.xml': setXml([{ type: 'ObjCameraPan', at: [500, 90, 500] }]),
        'Camera.set.xml': setXml([{ type: 'ObjCameraFix', at: [-400, 0, -400] }]),
        'Medal.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [30, 1, 8] }, { type: 'MedalMoon', index: 2, at: [70, 2, -9] }, { type: 'Ring', at: [-90, 0, 0] }]),
        'area01_gimmickset.set.xml': setXml([
            { type: 'Ring', at: [10, 0, 5] },
            { type: 'SuperRing', at: [15, 0, 5] },
            { type: 'EvilHandleA', at: [20, 4, 6] },
            { type: 'EnemyObjEnemyHole', at: [40, 0, -12] },
            { type: 'EvilNavigation', at: [45, 0, 45] },
            { type: 'Evil_DummyBox', at: [50, 0, 50] },
            { type: 'ChangeVolumeCamera', at: [300, 0, 300] },
        ]),
        'area02_gimmickset.set.xml': setXml([{ type: 'ObjectPhysics', at: [80, 0, 15] }, { type: 'GoalRing', at: [110, 3, 0] }, { type: 'EvilFloorB', at: [160, 0, 30] }]),
        'Mission_Night.set.xml': setXml([{ type: 'Ring', at: [-200, 0, 0] }, { type: 'GoalRing', at: [-150, 0, 0] }]),
        'HangPath.path.xml': pathXml([
            { name: 'bar01@HG', splines: [[{ at: [45, 6, 0] }, { at: [55, 6, 0] }]] },
            { name: 'ledge02@HG2', splines: [[{ at: [60, 3, 4] }, { at: [64, 3, 4] }]] },
            { name: 'side01@SV', splines: [[{ at: [0, 0, 200] }, { at: [100, 0, 200] }]] },
            { name: 'camHG01@CM', splines: [[{ at: [0, 0, 220] }, { at: [100, 0, 220] }]] },
            { name: 'view02@HGcam', splines: [[{ at: [0, 0, 240] }, { at: [100, 0, 240] }]] },
        ]),
        ...(o.noGuide ? {} : { 'StageGuidePath.path.xml': pathXml([{ name: 'StageGuidePath', splines: [[{ at: [1, 0, -2] }, { at: [108, 3, 0] }]] }]) }),
        ...o.files,
    };
    return openSuDisc(xdvdfsImage({ '#ActN_EUEvil.ar.00': xmemStored(arArchive(files)) }));
}

const dots = (map: ReturnType<typeof buildActMap>, a: { scale: number; tx: number; ty: number }) => {
    const objects = map.floorplan.layers.find(l => l.strokeWidth === 5)?.paths.join('') ?? '';
    return [...objects.matchAll(/M([\d.-]+) ([\d.-]+)H([\d.-]+)/g)].map(m => [
        Math.round(((Number(m[1]) + Number(m[3])) / 2 - a.tx) / a.scale),
        Math.round((Number(m[2]) - a.ty) / a.scale),
    ]);
};

describe("a night act's map", () => {
    it("SU-27: is the act's own place on one layer by night, pins the Werehog's start, the goal ring and each medal once", () => {
        const map = buildActMap(nightDisc(), NIGHT_ACT);
        const location = LocationMetaSchema.parse(map.location);
        expect(location.name).toBe('Rooftop Run by night (Spagonia)');
        expect(location.map?.layers.map(l => [l.id, l.name, l.rooms, l.svg])).toEqual([['rooftop-run-night-night', 'By night', [SU_NIGHT_ROOM], 'maps/rooftop-run-night.svg']]);
        expect(pins(map)).toEqual([
            ['start', 'Start', [2, 0, -3], 'start'],
            ['goal', 'Goal ring', [110, 3, 0], 'goal'],
            ['sun-medal-0', 'Sun Medal 1', [30, 1, 8], 'sun-medals'],
            ['moon-medal-2', 'Moon Medal 1', [70, 2, -9], 'moon-medals'],
        ]);
        /* the medal pins tick by the pack's rules (medals.ts), not by a condition of their own */
        expect(map.location.map?.layers[0]?.landmarks.some(l => l.collectedBy !== undefined)).toBe(false);
    });

    it('SU-27: draws the hang paths and the guide path, not a day lane, and the objects of its areas as dots', () => {
        const map = buildActMap(nightDisc(), NIGHT_ACT);
        const drawing = FloorplanDrawingSchema.parse(map.floorplan);
        /* the objects, the two hang paths, the guide */
        expect(drawing.layers.map(l => [l.strokeWidth, l.paths.length])).toEqual([
            [5, 1],
            [2, 2],
            [4, 1],
        ]);
        const layer = map.location.map?.layers[0];
        if (!layer) throw new Error('no layer');
        const [scale = 0, , tx = 0, , , ty = 0] = layer.affine ?? [];
        /* a ring, a super ring, a night gimmick, an enemies' spawn point and a prop, in every area the
         * stage lists, on at the start or not, past an area file the archive lacks (area03); not a
         * camera or a trigger volume or blocker, a mission's ring, or anything in the medal file */
        expect(dots(map, { scale, tx, ty })).toEqual([
            [10, 5],
            [15, 5],
            [20, 6],
            [40, -12],
            [80, 15],
            [160, 30],
        ]);
        /* the side-view path 200 away, the cameras' and the mission's objects are out of the frame too */
        const vs = [...drawing.layers.flatMap(l => l.paths).join('').matchAll(/[MLH]([\d.-]+)(?: ([\d.-]+))?/g)].flatMap(m => (m[2] === undefined ? [] : [Number(m[2])]));
        expect(Math.max(...vs)).toBeLessThan(800);
        /* the frame takes in the objects: the farthest, past every pin and path, is in the view */
        const us = [...drawing.layers.flatMap(l => l.paths).join('').matchAll(/[MH]([\d.-]+)/g)].map(m => Number(m[1]));
        expect(Math.max(...us)).toBeLessThanOrEqual(1000);
    });

    it("SU-27: starts at the guide path's first point where the stage's start isn't plain numbers, and nowhere without a guide", () => {
        for (const odd of ['0.5f', '-1.2.0f']) {
            expect(pins(buildActMap(nightDisc({ start: odd }), NIGHT_ACT))[0], odd).toEqual(['start', 'Start', [1, 0, -2], 'start']);
            expect(pins(buildActMap(nightDisc({ start: odd, noGuide: true }), NIGHT_ACT))[0]?.[0], odd).toBe('goal');
        }
    });

    it('SU-27: needs no path at all while its areas place objects', () => {
        const map = buildActMap(nightDisc({ noGuide: true, paths: [] }), NIGHT_ACT);
        expect(map.floorplan.layers.map(l => l.strokeWidth)).toEqual([5]);
        const empty = { 'area01_gimmickset.set.xml': setXml([]), 'area02_gimmickset.set.xml': setXml([{ type: 'GoalRing', at: [110, 3, 0] }]), 'HangPath.path.xml': pathXml([]) };
        expect(() => buildActMap(nightDisc({ noGuide: true, paths: [], files: empty }), NIGHT_ACT)).toThrow(/no course to draw/);
    });

    it("SU-23: a day act draws no objects, and the night's hang paths and start aren't read by day", () => {
        const day = buildActMap(nightDisc(), { ...NIGHT_ACT, form: 'day' });
        expect(day.floorplan.layers.map(l => [l.strokeWidth, l.paths.length])).toEqual([
            [2, 1],
            [4, 1],
        ]);
        expect(pins(day)[0]?.[0]).toBe('goal');
        expect(day.location.map?.layers[0]?.rooms).toEqual([SU_DAY_ROOM]);
    });
});

describe("the player on an act's map (SU-28)", () => {
    it.each([
        ['a day act', () => buildActMap(actDisc(), ACT), 'ActD_EU'],
        ['a night act', () => buildActMap(nightDisc(), NIGHT_ACT), 'ActN_EUEvil'],
    ] as const)("SU-28: puts the place the source reads in %s on the act's one layer, turned as in a town", (_, build, stage) => {
        const read = readSuRaw(fakeSuMemory(fakeSuRam({ stage, rotation: yawQuaternion(40), position: [12, 3, -7] })));
        if (!read) throw new Error('no read');
        const position = suState(read, 1).position;
        if (!position) throw new Error('no position');
        const [layer, ...others] = build().location.map?.layers ?? [];
        expect(others).toEqual([]);
        expect(layer?.rooms).toEqual([position.roomId]);
        expect(layer?.landmarks.find(l => l.id === 'start')).toBeDefined();
        expect([layer?.headingOffsetDeg, layer?.headingSign]).toEqual([HEADING_OFFSET_DEG, HEADING_SIGN]);
    });
});
