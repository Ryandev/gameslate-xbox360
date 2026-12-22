/*
 * A day act's map (Sonic's action stages), built on the player's PC from their own disc: the
 * course seen from above, drawn from the stage's path files (its guide path from the start to
 * the goal, and the lanes Sonic runs on: side-view sections, grind rails, quick-step lanes, dash
 * paths), with its start, its goal ring and its Sun and Moon Medals as pins. The stage's ground
 * itself (its terrain models and Havok collision) isn't read. Nothing here is game data until
 * the player's disc is read.
 */
import type { FloorplanDrawing, LocationMeta, MapLandmark, MapLayer } from '@gameslate/sdk';
import { SU_DAY_ROOM, type SuPlace } from '../places.js';
import { type SuDisc, readSplitArchive } from './disc.js';
import {
    type Knot,
    type SetObject,
    type StagePath,
    type Vec3,
    findStartPosition,
    parseStagePaths,
    pathFileNames,
    readSetLayers,
    readSetObjects,
} from './stage-xml.js';
import {
    type Affine,
    HEADING_OFFSET_DEG,
    HEADING_SIGN,
    HYSTERESIS_MS,
    MEDALS,
    VIEW,
    calibration,
    frameOf,
    medalPins,
    round1,
} from './town-maps.js';

const STAGE_FILE = 'Stage.stg.xml';
/* the path from the start to the goal the game guides Sonic along; every act on the disc has one
 * or lists lanes (run 2026-12-22, README Verification) */
const GUIDE_FILE = 'StageGuidePath.path.xml';
/* the paths Sonic runs on, by their names' suffixes: side-view (SV), grind rails (GR), quick-step
 * lanes (QS), dash paths (DP); the others in the files are cameras' */
const LANE = /@(SV|GR|QS|DP)$/;
/* the set files the medals are placed in (`Medal.set.xml`; some acts' `Medal.set.set.xml`) */
const isMedalSet = (name: string) => name.startsWith('Medal');
/* a mission played in the stage loads its own set files, with its own goal and medal */
const isMissionSet = (name: string) => /mission/i.test(name);

/* a curve's flattened segments, in view units, and at most this many a knot */
const STEP_VIEW = 4;
const MAX_STEPS = 16;

const GUIDE_STROKE = '#e4c020';
const GUIDE_WIDTH = 4;
const LANE_STROKE = '#9fb4c8';
const LANE_WIDTH = 2;

export interface ActMap {
    readonly floorplan: FloorplanDrawing;
    readonly location: LocationMeta;
}

interface ActStage {
    readonly guide: readonly StagePath[];
    readonly lanes: readonly StagePath[];
    readonly start: Vec3 | undefined;
    readonly goals: readonly Vec3[];
    readonly medals: readonly SetObject[];
}

const project = (a: Affine, [x, , z]: Vec3): readonly [number, number] => [a.scale * x + a.tx, a.scale * z + a.ty];

/** A cubic Bézier's point at t (one axis). */
const bezier = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;

/* a curve whose handles lie this close to the line between its ends is drawn as that line */
const FLAT_VIEW = 0.5;

/** Whether a projected Bézier's handles lie on the line between its ends (a corner knot's, or a
 * straight run's): one step draws it. */
function isFlat(c: ReadonlyArray<readonly [number, number]>): boolean {
    const [a, , , d] = c;
    if (!a || !d) throw new Error('a curve with no ends');
    const [dx, dy] = [d[0] - a[0], d[1] - a[1]];
    const length = Math.hypot(dx, dy);
    const off = (p: readonly [number, number] | undefined) =>
        p === undefined ? 0 : length === 0 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / length;
    return Math.max(off(c[1]), off(c[2])) < FLAT_VIEW;
}

/** A spline seen from above as one polyline: each knot to the next a cubic Bézier through the
 * first's out handle and the second's in handle, cut into short straight steps (a floorplan
 * draws lines only). Undefined for a spline of fewer than two knots, which draws nothing. */
export function flattenSpline(knots: readonly Knot[], a: Affine): string | undefined {
    if (knots.length < 2) return undefined;
    const points: string[] = [];
    const add = ([u, v]: readonly [number, number]) => {
        const p = `${round1(u)} ${round1(v)}`;
        if (points.at(-1) !== p) points.push(p);
    };
    add(project(a, knots[0]?.point ?? [0, 0, 0]));
    for (let i = 1; i < knots.length; i++) {
        const from = knots[i - 1];
        const to = knots[i];
        if (!from || !to) throw new Error('a spline with a gap');
        const c = [from.point, from.out, to.in, to.point].map(p => project(a, p));
        const hull = c.slice(1).reduce((n, p, j) => n + Math.hypot(p[0] - (c[j]?.[0] ?? 0), p[1] - (c[j]?.[1] ?? 0)), 0);
        const steps = isFlat(c) ? 1 : Math.min(MAX_STEPS, Math.max(1, Math.ceil(hull / STEP_VIEW)));
        for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const axis = (k: 0 | 1) => bezier(c[0]?.[k] ?? 0, c[1]?.[k] ?? 0, c[2]?.[k] ?? 0, c[3]?.[k] ?? 0, t);
            add([axis(0), axis(1)]);
        }
    }
    return `M${points.join('L')}`;
}

/** The course: the lanes thin, the guide path over them. */
export function drawCourse(stage: Pick<ActStage, 'guide' | 'lanes'>, a: Affine): FloorplanDrawing {
    const lines = (paths: readonly StagePath[]) => paths.flatMap(p => p.splines.flatMap(s => flattenSpline(s, a) ?? []));
    const lanes = lines(stage.lanes);
    const guide = lines(stage.guide);
    if (!lanes.length && !guide.length) throw new Error('a stage with no course to draw');
    return {
        width: VIEW,
        height: VIEW,
        layers: [
            ...(lanes.length ? [{ stroke: LANE_STROKE, strokeWidth: LANE_WIDTH, lineCap: 'round' as const, paths: lanes }] : []),
            ...(guide.length ? [{ stroke: GUIDE_STROKE, strokeWidth: GUIDE_WIDTH, lineCap: 'round' as const, paths: guide }] : []),
        ],
    };
}

/* The goal rings: those of the set files the stage turns on as it starts; where none is, the one
 * a set file turned on later holds (a short act's last section), a mission's set files aside. */
function goalRings(files: ReadonlyMap<string, Uint8Array>, layers: ReturnType<typeof readSetLayers>): Vec3[] {
    const goal = new Set(['GoalRing']);
    const ringsOf = (wanted: typeof layers) =>
        wanted.flatMap(l => {
            const bytes = files.get(l.fileName);
            /* a listed file the archive doesn't hold (some acts list effect and sound files they lack) */
            return bytes ? readSetObjects(bytes, goal).map(o => o.position) : [];
        });
    const onAtStart = ringsOf(layers.filter(l => l.active));
    const rings = onAtStart.length ? onAtStart : ringsOf(layers.filter(l => !isMissionSet(l.fileName)));
    const seen = new Set<string>();
    return rings.filter(r => {
        const key = r.map(round1).join(',');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

/** A day act's course, start, goal rings and medals, from its stage archive. */
function readActStage(disc: SuDisc, stageName: string): ActStage {
    const archive = `#${stageName}`;
    const needed = (stage: Uint8Array) => [...readSetLayers(stage).map(l => l.fileName), ...pathFileNames(stage)];
    const files = readSplitArchive(disc, archive, got => {
        const stage = got.get(STAGE_FILE);
        return stage !== undefined && got.has(GUIDE_FILE) && needed(stage).every(f => got.has(f));
    });
    const stage = files.get(STAGE_FILE);
    if (!stage) throw new Error(`${archive}: no ${STAGE_FILE}`);
    const layers = readSetLayers(stage);
    const medalSets = layers.filter(l => isMedalSet(l.fileName));
    const medals = medalSets.flatMap(l => {
        const bytes = files.get(l.fileName);
        if (!bytes) throw new Error(`${archive}: its stage loads ${l.fileName}, which it doesn't hold`);
        return readSetObjects(bytes, new Set(MEDALS.keys()));
    });
    const pathsOf = (name: string) => {
        const bytes = files.get(name);
        if (!bytes) throw new Error(`${archive}: its stage loads ${name}, which it doesn't hold`);
        return parseStagePaths(bytes);
    };
    const guideBytes = files.get(GUIDE_FILE);
    return {
        guide: guideBytes ? parseStagePaths(guideBytes) : [],
        lanes: pathFileNames(stage).flatMap(pathsOf).filter(p => LANE.test(p.name)),
        start: findStartPosition(stage),
        goals: goalRings(files, layers),
        medals,
    };
}

const world = (p: Vec3): [number, number, number] => [round1(p[0]), round1(p[1]), round1(p[2])];

function coursePins(stage: ActStage): MapLandmark[] {
    const start: MapLandmark[] = stage.start ? [{ id: 'start', label: 'Start', category: 'start', world: world(stage.start) }] : [];
    const goals = stage.goals.map(
        (g, i): MapLandmark => ({
            id: i ? `goal-${i + 1}` : 'goal',
            label: stage.goals.length > 1 ? `Goal ring ${i + 1}` : 'Goal ring',
            category: 'goal',
            world: world(g),
        }),
    );
    return [...start, ...goals];
}

/** A day act's map from the player's disc: its course, start, goal and medals, on one layer. */
export function buildActMap(disc: SuDisc, act: { stageName: string; place: SuPlace }): ActMap {
    const stage = readActStage(disc, act.stageName);
    const knots = [...stage.guide, ...stage.lanes].flatMap(p => p.splines.flat().flatMap(k => [k.point, k.in, k.out]));
    const pins = [...coursePins(stage), ...medalPins(stage.medals)];
    const frame = frameOf([...knots, ...pins.map(p => p.world)]);
    const layer: MapLayer = {
        id: `${act.place.id}-day`,
        name: 'By day',
        priority: 1,
        rooms: [SU_DAY_ROOM],
        svg: `maps/${act.place.id}.svg`,
        affine: [frame.scale, 0, frame.tx, 0, frame.scale, frame.ty],
        headingOffsetDeg: HEADING_OFFSET_DEG,
        headingSign: HEADING_SIGN,
        landmarks: [...calibration(frame), ...pins],
    };
    return {
        floorplan: drawCourse(stage, frame),
        location: { name: act.place.name, map: { viewBox: [VIEW, VIEW], hysteresisMs: HYSTERESIS_MS, layers: [layer] } },
    };
}

/** Whether the disc holds a day act's stage archive (the acts the Adventure Packs add aren't on it). */
export const hasActArchive = (disc: SuDisc, stageName: string): boolean => disc.files.has(`#${stageName}.ar.00`);
