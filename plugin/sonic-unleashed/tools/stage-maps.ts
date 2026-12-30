/*
 * An act's map (an action stage's, by day or by night), built on the player's PC from their own
 * disc: the course seen from above, drawn from the stage's path files (its guide path from the
 * start to the goal, and the lanes its player runs on: by day the side-view sections, grind
 * rails, quick-step lanes and dash paths; by night the bars and ledges the Werehog hangs from) and,
 * by night, the set objects of its areas, with its start, its goal ring and its Sun and Moon
 * Medals as pins, over the stage's ground and water, from its Havok collision (tools/ground.ts).
 * Nothing here is game data until the player's disc is read.
 */
import type { FloorplanDrawingOutput, LocationMeta, MapLandmark, MapLayer } from '@mabelguide/sdk';
import { SU_DAY_ROOM, SU_NIGHT_ROOM, type SuAct, type SuForm } from '../places.js';
import { type SuDisc, readSplitArchive } from './disc.js';
import { type Affine, VIEW } from './frame.js';
import { drawGround, hasGround, plainGrids } from './ground.js';
import { type CollisionMesh, collisionMeshes } from './havok.js';
import {
    type Knot,
    type SetObject,
    type StagePath,
    type StartTag,
    type Vec3,
    collisionFileNames,
    findStartPosition,
    parseStagePaths,
    pathFileNames,
    readSetLayers,
    readSetObjects,
    readSetObjectsMatching,
} from './stage-xml.js';
import {
    HEADING_OFFSET_DEG,
    HEADING_SIGN,
    HYSTERESIS_MS,
    MEDALS,
    calibration,
    frameOf,
    medalPins,
    round1,
} from './town-maps.js';

const STAGE_FILE = 'Stage.stg.xml';
/* the path from the start to the goal the game guides Sonic along; every act on the disc has one
 * or lists lanes (run 2026-12-22, README Verification) */
const GUIDE_FILE = 'StageGuidePath.path.xml';
/* What differs by form: who the stage starts (its tag), the lanes its player runs on, by their
 * paths' names' suffixes, the room and name of its layer, and which set objects are drawn. */
export interface FormRules {
    readonly startTag: StartTag;
    readonly lane: RegExp;
    readonly room: number;
    readonly layerName: string;
    /** the set objects drawn, by type; none by day */
    readonly objects: RegExp | undefined;
    /** whether the act's map has a picture: a day act is a long run along its line, so there the
     * line is the map, and a picture, which the app opens without lines, would hide it */
    readonly painted: boolean;
    readonly lanes: LaneInk;
}
type LaneInk = Pick<FloorplanDrawingOutput['layers'][number], 'stroke' | 'strokeOpacity'>;

/* the objects the Werehog meets on his way, drawn as dots: rings (each of a line of rings), enemies'
 * spawn points, the props and breakables (`ObjectPhysics`) and the night's own gimmicks (`Evil...`:
 * bars, floors, doors). Cameras, sounds, effects and trigger volumes are left out: they sit off the
 * course, and two `Evil` types are such (`EvilNavigation`, a trigger with a collision box, and
 * `Evil_DummyBox`, an unseen blocker). */
const NIGHT_OBJECTS = /^(?!EvilNavigation$|Evil_DummyBox$)(Ring|SuperRing|EnemyObjEnemyHole|ObjectPhysics|Evil[A-Za-z0-9_]*)$/;

export const FORMS: Readonly<Record<SuForm, FormRules>> = {
    /* side-view (SV), grind rails (GR), quick-step lanes (QS), dash paths (DP); the others in the
     * files are cameras' */
    day: { startTag: 'Sonic', lane: /@(SV|GR|QS|DP)$/, room: SU_DAY_ROOM, layerName: 'By day', objects: undefined, painted: false, lanes: { stroke: '#d3e0ec' } },
    /* the bars and ledges the Werehog hangs from (HG, some numbered: @HG2). Its lines are fainter than the
     * guide path by opacity, not by a dimmer colour: over a picture the app draws every line in one
     * ink of its own and keeps only how strong each is */
    night: { startTag: 'Evil', lane: /@HG\d*$/, room: SU_NIGHT_ROOM, layerName: 'By night', objects: NIGHT_OBJECTS, painted: true, lanes: { stroke: '#ffffff', strokeOpacity: 0.8 } },
};
/* the set files the medals are placed in (`Medal.set.xml`; some acts' `Medal.set.set.xml`) */
const isMedalSet = (name: string) => name.startsWith('Medal');
/* a mission played in the stage loads its own set files, with its own goal and medal */
const isMissionSet = (name: string) => /mission/i.test(name);

/* a curve's flattened segments, in view units, and at most this many a knot */
const STEP_VIEW = 4;
const MAX_STEPS = 16;

const GUIDE_STROKE = '#e4c020';
const GUIDE_WIDTH = 2.5;
const LANE_WIDTH = 1.5;
/* a set object, by night alone: a dot (a short round-capped stroke), under the course, fainter still than the lanes */
const OBJECT_STROKE = '#ffffff';
const OBJECT_OPACITY = 0.55;
const OBJECT_WIDTH = 3;
const OBJECT_DOT_VIEW = 0.5;

export interface ActMap {
    readonly floorplan: FloorplanDrawingOutput;
    readonly location: LocationMeta;
    readonly frame: Affine;
}

export interface ActStage {
    readonly guide: readonly StagePath[];
    readonly lanes: readonly StagePath[];
    readonly objects: readonly Vec3[];
    readonly start: Vec3 | undefined;
    readonly goals: readonly Vec3[];
    readonly medals: readonly SetObject[];
    readonly collision: readonly CollisionMesh[];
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

/* how far apart the guide path is looked at for the floor under it, in the game's units */
const WALK_STEP = 2;

/** Every place the stage itself says its player is: along the guide path, at the start and goals, and by the medals and objects. */
export function knownPlaces({ guide, start, goals, medals, objects }: Omit<ActStage, 'lanes' | 'collision'>): Vec3[] {
    const along = guide.flatMap(p => p.splines).flatMap(knots => knots.slice(1).flatMap((to, i) => {
        const from = knots[i];
        if (!from) throw new Error('a spline with a gap');
        const steps = Math.max(1, Math.ceil(Math.hypot(to.point[0] - from.point[0], to.point[1] - from.point[1], to.point[2] - from.point[2]) / WALK_STEP));
        const axis = (k: 0 | 1 | 2, t: number) => bezier(from.point[k], from.out[k], to.in[k], to.point[k], t);
        return Array.from({ length: steps + 1 }, (_, s): Vec3 => [axis(0, s / steps), axis(1, s / steps), axis(2, s / steps)]);
    }));
    return [...along, ...(start ? [start] : []), ...goals, ...medals.map(m => m.position), ...objects];
}

/** A set object seen from above: a dot, drawn as a short stroke the round cap fills out. */
const objectDot = (a: Affine, p: Vec3) => {
    const [u, v] = project(a, p);
    return `M${round1(u - OBJECT_DOT_VIEW)} ${round1(v)}H${round1(u + OBJECT_DOT_VIEW)}`;
};

/** The course over the ground: the set objects as dots, the lanes thin over them, the guide path
 * over both. */
export function drawCourse(stage: Pick<ActStage, 'guide' | 'lanes' | 'objects' | 'collision'>, a: Affine, laneInk: LaneInk, grids = plainGrids): FloorplanDrawingOutput {
    const lines = (paths: readonly StagePath[]) => paths.flatMap(p => p.splines.flatMap(s => flattenSpline(s, a) ?? []));
    const lanes = lines(stage.lanes);
    const guide = lines(stage.guide);
    const objects = stage.objects.map(o => objectDot(a, o));
    if (!lanes.length && !guide.length && !objects.length) throw new Error('a stage with no course to draw');
    const ground = drawGround(stage.collision, a, grids);
    return {
        width: VIEW,
        height: VIEW,
        ...(ground.heights ? { heights: ground.heights } : {}),
        layers: [
            ...ground.layers,
            ...(objects.length ? [{ stroke: OBJECT_STROKE, strokeOpacity: OBJECT_OPACITY, strokeWidth: OBJECT_WIDTH, lineCap: 'round' as const, paths: [objects.join('')] }] : []),
            ...(lanes.length ? [{ ...laneInk, strokeWidth: LANE_WIDTH, lineCap: 'round' as const, paths: lanes }] : []),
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

/** Where the stage starts its player: where it says; where it says in numbers that aren't plain
 * ones, the guide path's first point (the path the game guides the player along from the start:
 * in every act on the disc whose start reads, it begins by it); where it says nothing, nowhere. */
function startOf(stage: Uint8Array, tag: StartTag, guide: readonly StagePath[]): Vec3 | undefined {
    const start = findStartPosition(stage, tag);
    switch (start.kind) {
        case 'read':
            return start.at;
        case 'none':
            return undefined;
        case 'unreadable':
            return guide[0]?.splines[0]?.[0]?.point;
    }
}

/** The objects drawn of the set files the stage lists (a mission's aside, and the medal files,
 * whose medals are pins), where the archive holds them. */
function objectsOf(files: ReadonlyMap<string, Uint8Array>, layers: ReturnType<typeof readSetLayers>, types: RegExp | undefined): Vec3[] {
    if (!types) return [];
    return layers
        .filter(l => !isMissionSet(l.fileName) && !isMedalSet(l.fileName))
        .flatMap(l => {
            const bytes = files.get(l.fileName);
            /* a listed file the archive doesn't hold, as goalRings reads past */
            return bytes ? readSetObjectsMatching(bytes, types).map(o => o.position) : [];
        });
}

/** The stage's collision, from the files it names that its archive holds (some acts also name
 * finer ones, of single areas, that they lack); a stage with none of them is one this can't read. */
function collisionOf(archive: string, files: ReadonlyMap<string, Uint8Array>, names: readonly string[]): CollisionMesh[] {
    const held = names.flatMap(name => files.get(name) ?? []);
    if (!held.length) throw new Error(`${archive}: none of the collision files its stage names (${names.join(', ')}) is in it`);
    const meshes = held.flatMap(collisionMeshes);
    if (!hasGround(meshes)) throw new Error(`${archive}: its collision has no floor to stand on`);
    return meshes;
}

/** An act's course, start, goal rings, medals and collision, from its stage archive. */
export function readActStage(disc: SuDisc, stageName: string, rules: FormRules): ActStage {
    const archive = `#${stageName}`;
    const needed = (stage: Uint8Array) => [...readSetLayers(stage).map(l => l.fileName), ...pathFileNames(stage), ...collisionFileNames(stage)];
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
    const guide = guideBytes ? parseStagePaths(guideBytes) : [];
    return {
        guide,
        lanes: pathFileNames(stage).flatMap(pathsOf).filter(p => rules.lane.test(p.name)),
        objects: objectsOf(files, layers, rules.objects),
        start: startOf(stage, rules.startTag, guide),
        goals: goalRings(files, layers),
        medals,
        collision: collisionOf(archive, files, collisionFileNames(stage)),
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

/** An act's map from what its stage holds: its course, start, goal and medals, on one layer, its
 * form's. */
export function actMapOf(act: SuAct, stage: ActStage, grids = plainGrids): ActMap {
    const rules = FORMS[act.form];
    const knots = [...stage.guide, ...stage.lanes].flatMap(p => p.splines.flat().flatMap(k => [k.point, k.in, k.out]));
    const pins = [...coursePins(stage), ...medalPins(stage.medals)];
    const frame = frameOf([...knots, ...stage.objects, ...pins.map(p => p.world)]);
    const layer: MapLayer = {
        id: `${act.place.id}-${act.form}`,
        name: rules.layerName,
        priority: 1,
        rooms: [rules.room],
        svg: `maps/${act.place.id}.svg`,
        affine: [frame.scale, 0, frame.tx, 0, frame.scale, frame.ty],
        headingOffsetDeg: HEADING_OFFSET_DEG,
        headingSign: HEADING_SIGN,
        landmarks: [...calibration(frame), ...pins],
    };
    return {
        frame,
        floorplan: drawCourse(stage, frame, rules.lanes, grids),
        location: { name: act.place.name, map: { viewBox: [VIEW, VIEW], hysteresisMs: HYSTERESIS_MS, layers: [layer] } },
    };
}

export const buildActMap = (disc: SuDisc, act: SuAct): ActMap => actMapOf(act, readActStage(disc, act.stageName, FORMS[act.form]));

/** Whether the disc holds an act's stage archive (the acts the Adventure Packs add aren't on it). */
export const hasActArchive = (disc: SuDisc, stageName: string): boolean => disc.files.has(`#${stageName}.ar.00`);
