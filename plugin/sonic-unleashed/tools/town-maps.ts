/*
 * A town's map, built on the player's PC from their own disc: the floor its navigation mesh
 * covers (the streets the townsfolk walk), drawn from above, and its medals as pins, one layer by
 * day and one by night (each loads its own set files). Nothing here is game data until the
 * player's disc is read.
 */
import type { FloorplanDrawingOutput, LocationMeta, MapLandmark, MapLayer } from '@mabelguide/sdk';
import { SU_MEDAL_BITS } from '../medals.js';
import { SU_DAY_ROOM, SU_NIGHT_ROOM, type SuPlace } from '../places.js';
import { type SuDisc, readSplitArchive } from './disc.js';
import { type Affine, VIEW } from './frame.js';
import { heightsOf, shadedEdge } from './heights.js';
import { type NavMesh, type SetObject, findNavMeshName, parseNavMesh, readSetObjects, setFileNames } from './stage-xml.js';
import { toTile } from './tiles.js';

/* room for a pin's tap circle at a frame-edge medal on a phone */
const MARGIN = 70;
export const HYSTERESIS_MS = 500;
/* the engine's yaw 0 faces +z, which the map draws downward, and turns towards +x (right) */
export const HEADING_OFFSET_DEG = 180;
export const HEADING_SIGN = -1;

const FLOOR_FILL = '#3a4a5c';
const EDGE_STROKE = '#9fb4c8';
const EDGE_WIDTH = 2;
/* the height above or below the player where the floor's grey stops changing, in the game's units
 * (about a metre) */
const TOWN_REACH = 30;

/* the medals' set object types: what a pin calls each, its category (pack.ts) and its colour,
 * so a Sun Medal reads apart from a Moon Medal before it's tapped */
export const MEDALS: ReadonlyMap<string, { label: string; slug: string; pin: Pick<MapLandmark, 'category' | 'tint'> }> = new Map([
    ['MedalSun', { label: 'Sun Medal', slug: 'sun-medal', pin: { category: 'sun-medals', tint: 'yellow' } }],
    ['MedalMoon', { label: 'Moon Medal', slug: 'moon-medal', pin: { category: 'moon-medals', tint: 'blue' } }],
]);

const STAGE_FILE = 'Stage.stg.xml';

export interface TownMap {
    readonly floorplan: FloorplanDrawingOutput;
    readonly location: LocationMeta;
    readonly frame: Affine;
    readonly mesh: NavMesh;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** The scale and offsets that fit the points (the floor's, and the pins': a medal on a roof is
 * off the floor), seen from above (x right, z down), in the view. */
export function frameOf(points: ReadonlyArray<readonly [number, number, number]>): Affine {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, , z] of points) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
    }
    const span = Math.max(maxX - minX, maxZ - minZ);
    if (!(span > 0)) throw new Error('a map with nothing to frame');
    const scale = (VIEW - 2 * MARGIN) / span;
    return {
        scale,
        tx: VIEW / 2 - scale * ((minX + maxX) / 2),
        ty: VIEW / 2 - scale * ((minZ + maxZ) / 2),
    };
}

export const toView = (a: Affine, x: number, z: number) => `${round1(a.scale * x + a.tx)} ${round1(a.scale * z + a.ty)}`;

/* the face's turn on the ground (x right, z down, as drawn) */
function clockwise(mesh: NavMesh, [p, q, r]: readonly [number, number, number]): boolean {
    const [a, b, c] = [mesh.vertices[p], mesh.vertices[q], mesh.vertices[r]];
    if (!a || !b || !c) throw new Error(`navigation mesh: a face names no vertex (${p}, ${q}, ${r})`);
    return (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]) >= 0;
}

/** The floor as filled triangles, and its border (an edge only one face has) as one stroke; and the
 * faces with their heights, for the app to shade. */
export function drawFloor(mesh: NavMesh, a: Affine): FloorplanDrawingOutput {
    const vertex = (i: number) => {
        const v = mesh.vertices[i];
        if (!v) throw new Error(`navigation mesh: no vertex ${i}`);
        return v;
    };
    const at = (i: number) => toView(a, vertex(i)[0], vertex(i)[2]);
    const tiles = mesh.faces.map(([p, q, r]) => toTile(a, [vertex(p), vertex(q), vertex(r)]));
    /* every face wound one way, so faces overlapping (a walkway over a street) add up under the
     * nonzero fill rule rather than cancel into a hole */
    const faces = mesh.faces.map(face => {
        const [p, q, r]: readonly [number, number, number] = clockwise(mesh, face) ? face : [face[0], face[2], face[1]];
        return `M${at(p)}L${at(q)}L${at(r)}Z`;
    });
    const faceCount = new Map<string, number>();
    const edgeKey = (p: number, q: number) => (p < q ? `${p},${q}` : `${q},${p}`);
    const edgesOf = (face: readonly [number, number, number]) => [[face[0], face[1]], [face[1], face[2]], [face[2], face[0]]] as const;
    for (const face of mesh.faces) for (const [p, q] of edgesOf(face)) faceCount.set(edgeKey(p, q), (faceCount.get(edgeKey(p, q)) ?? 0) + 1);
    const edges = mesh.faces.flatMap(face => edgesOf(face).filter(([p, q]) => faceCount.get(edgeKey(p, q)) === 1).map(([p, q]) => `M${at(p)}L${at(q)}`));
    return {
        width: VIEW,
        height: VIEW,
        heights: heightsOf(tiles, TOWN_REACH),
        layers: [
            shadedEdge(edges, EDGE_WIDTH),
            { fill: FLOOR_FILL, paths: [faces.join('')], ground: true },
            { stroke: EDGE_STROKE, strokeWidth: EDGE_WIDTH, lineCap: 'round', paths: edges, ground: true },
        ],
    };
}

/** The core's calibration pins: three view points back in the world, never drawn. */
export function calibration(a: Affine): MapLandmark[] {
    const at = (u: number, v: number, i: number): MapLandmark => ({
        id: `ref_${i}`,
        label: `Reference ${i + 1}`,
        world: [round1((u - a.tx) / a.scale), 0, round1((v - a.ty) / a.scale)],
        kind: 'calibration',
        spoilerFree: false,
    });
    return [at(250, 250, 0), at(750, 250, 1), at(500, 700, 2)];
}

/** A pin each medal: its id is the medal's `<Index>`; two set files of one form numbering their
 * medals apart would give two pins one id, so that throws rather than draw one over the other.
 * The pins tick by a record's bits, so an index past them throws too. */
export function medalPins(objects: readonly SetObject[]): MapLandmark[] {
    const count = new Map<string, number>();
    const ids = new Set<string>();
    return objects.map(o => {
        const medal = MEDALS.get(o.type);
        if (!medal) throw new Error(`no medal type ${o.type}`);
        const n = (count.get(o.type) ?? 0) + 1;
        count.set(o.type, n);
        const index = o.index ?? n - 1;
        if (index >= SU_MEDAL_BITS) throw new Error(`a ${medal.label} with the index ${index}, past the ${SU_MEDAL_BITS} the medal pins tick`);
        const id = `${medal.slug}-${index}`;
        if (ids.has(id)) throw new Error(`two ${medal.label}s with the id ${id}`);
        ids.add(id);
        return {
            id,
            label: `${medal.label} ${n}`,
            ...medal.pin,
            world: [round1(o.position[0]), round1(o.position[1]), round1(o.position[2])],
        };
    });
}

export interface TownStage {
    readonly navMesh: string;
    readonly medals: SetObject[];
}

/* The set files a stage lists that place its objects (`CommonOBJ`, `DayOnlyOBJ`, …), where the
 * medals are. The others (camera, sound, effects) hold none, and the game lists some its disc
 * doesn't have (Spagonia's `CommonEfc.set.xml` by day and by night), so those are read where
 * present and never required. */
const isObjectSet = (name: string) => /OBJ\.set\.xml$/.test(name);

/** A town stage's navigation mesh name and the medals its own set files place. */
export function readTownStage(disc: SuDisc, archive: string): TownStage {
    const objectSets = (stage: Uint8Array) => setFileNames(stage).filter(isObjectSet);
    const files = readSplitArchive(disc, archive, got => {
        const stage = got.get(STAGE_FILE);
        return stage !== undefined && objectSets(stage).every(f => got.has(f));
    });
    const stage = files.get(STAGE_FILE);
    if (!stage) throw new Error(`${archive}: no ${STAGE_FILE}`);
    const navMesh = findNavMeshName(stage);
    if (!navMesh) throw new Error(`${archive}: its stage names no navigation mesh`);
    const sets = objectSets(stage);
    if (!sets.length) throw new Error(`${archive}: its stage lists no object set file`);
    const types = new Set(MEDALS.keys());
    const medals = sets.flatMap(name => {
        const bytes = files.get(name);
        if (!bytes) throw new Error(`${archive}: its stage loads ${name}, which it doesn't hold`);
        return readSetObjects(bytes, types);
    });
    return { navMesh, medals };
}

export function findNavMesh(disc: SuDisc, stagePart: string, name: string): NavMesh {
    const file = `${name}.NAVI.XML`;
    const files = readSplitArchive(disc, `CmnTown_${stagePart}`, got => got.has(file));
    const bytes = files.get(file);
    if (!bytes) throw new Error(`CmnTown_${stagePart}: no ${file}`);
    return parseNavMesh(bytes);
}

/** A town's map from the player's disc: its floor, and its medals by day and by night. */
export function buildTownMap(disc: SuDisc, town: { stagePart: string; place: SuPlace }): TownMap {
    const day = readTownStage(disc, `#Town_${town.stagePart}`);
    const night = readTownStage(disc, `#Town_${town.stagePart}_Night`);
    if (day.navMesh !== night.navMesh)
        throw new Error(`${town.place.name}: day and night walk different meshes (${day.navMesh}, ${night.navMesh})`);
    const mesh = findNavMesh(disc, town.stagePart, day.navMesh);
    const frame = frameOf([...mesh.vertices, ...day.medals.map(m => m.position), ...night.medals.map(m => m.position)]);
    const layer = (form: 'day' | 'night', medals: readonly SetObject[]): MapLayer => ({
        id: `${town.place.id}-${form}`,
        name: form === 'day' ? 'By day' : 'By night',
        priority: form === 'day' ? 1 : 2,
        rooms: [form === 'day' ? SU_DAY_ROOM : SU_NIGHT_ROOM],
        svg: `maps/${town.place.id}.svg`,
        affine: [frame.scale, 0, frame.tx, 0, frame.scale, frame.ty],
        headingOffsetDeg: HEADING_OFFSET_DEG,
        headingSign: HEADING_SIGN,
        landmarks: [...calibration(frame), ...medalPins(medals)],
    });
    return {
        frame,
        mesh,
        floorplan: drawFloor(mesh, frame),
        location: {
            name: town.place.name,
            map: { viewBox: [VIEW, VIEW], hysteresisMs: HYSTERESIS_MS, layers: [layer('day', day.medals), layer('night', night.medals)] },
        },
    };
}
