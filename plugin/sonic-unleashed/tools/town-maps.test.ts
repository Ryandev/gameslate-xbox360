import { LocationMetaSchema, decodeHeights, isValidAssetOutput, worldToMapPoint } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { arArchive, navMeshXml, setXml, stageXml, xdvdfsImage, xmemStored } from '../fixtures/fake-disc.js';
import { SU_DAY_ROOM, SU_NIGHT_ROOM } from '../places.js';
import { openSuDisc } from './disc.js';
import { buildTownMap, drawFloor, frameOf } from './town-maps.js';

const SQUARE = { vertices: [[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]] as const, faces: [[0, 1, 2], [0, 2, 3]] as const };
const TOWN = { stagePart: 'EuropeanCity', place: { id: 'spagonia', name: 'Spagonia' } };

interface TownOptions {
    nightMesh?: string;
    /** leave a set file the stage lists out of its archive */
    dropFromDay?: string;
    /** the shared object file's medals */
    commonMedals?: Parameters<typeof setXml>[0];
}

/* Spagonia's archives as the disc lays them out, with shapes and medals this test chose: each
 * town archive also holds the other form's object file, which its stage doesn't load */
function townDisc(o: TownOptions = {}) {
    const objects = {
        'CommonOBJ.set.xml': setXml([{ type: 'TownTarget', at: [5, 0, 5] }, ...(o.commonMedals ?? [])]),
        'DayOnlyOBJ.set.xml': setXml([{ type: 'MedalMoon', index: 0, at: [2, 1, 3] }, { type: 'MedalMoon', index: 1, at: [12, 4, 8] }]),
        'NightOnlyOBJ.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [7, 0, 1] }]),
    };
    const day: Record<string, string> = {
        'Stage.stg.xml': stageXml('town_floor', ['Set.set.xml', 'CommonOBJ.set.xml', 'DayOnlyOBJ.set.xml', 'CommonEfc.set.xml']),
        ...objects,
    };
    if (o.dropFromDay) delete day[o.dropFromDay];
    const night = {
        'Stage.stg.xml': stageXml(o.nightMesh ?? 'town_floor', ['CommonOBJ.set.xml', 'NightOnlyOBJ.set.xml']),
        ...objects,
    };
    return openSuDisc(
        xdvdfsImage({
            /* compressed, as the disc holds them */
            '#Town_EuropeanCity.ar.00': xmemStored(arArchive(day)),
            '#Town_EuropeanCity_Night.ar.00': arArchive(night),
            'CmnTown_EuropeanCity.ar.00': arArchive({ 'town_floor.NAVI.XML': navMeshXml(SQUARE.vertices, SQUARE.faces) }),
        }),
    );
}

describe('framing', () => {
    it('fits the points in the view with a margin, centred, x right and z down', () => {
        const a = frameOf([[0, 0, 0], [10, 0, 5]]);
        expect(a.scale).toBe(86);
        expect(a.scale * 0 + a.tx).toBe(70);
        expect(a.scale * 10 + a.tx).toBe(930);
        expect(a.scale * 2.5 + a.ty).toBe(500);
    });

    it('refuses nothing to frame', () => {
        expect(() => frameOf([[1, 0, 1]])).toThrow(/nothing to frame/);
    });
});

describe('the floor', () => {
    it('fills every face and strokes only the edges one face has', () => {
        const drawing = drawFloor(SQUARE, frameOf(SQUARE.vertices));
        expect(isValidAssetOutput({ kind: 'floorplan', id: 'town', drawing })).toBe(true);
        const [, fill, edges] = drawing.layers;
        expect(fill?.paths.join('').match(/M/g)).toHaveLength(2);
        /* the square's four sides; the shared diagonal (0,0)-(10,10), at 70 70 to 930 930, isn't one */
        expect([...(edges?.paths ?? [])].sort()).toEqual(['M70 70L930 70', 'M70 930L70 70', 'M930 70L930 930', 'M930 930L70 930']);
    });

    it('winds every face one way, so faces that overlap fill rather than cancel', () => {
        /* the second face listed the other way round, as some of a town's are */
        const mixed = { vertices: SQUARE.vertices, faces: [[0, 1, 2], [0, 3, 2]] as const };
        const fill = drawFloor(mixed, frameOf(mixed.vertices)).layers.find(l => l.fill)?.paths.join('') ?? '';
        const turns = [...fill.matchAll(/M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)Z/g)].map(m => {
            const [ax, ay, bx, by, cx, cy] = m.slice(1).map(Number) as [number, number, number, number, number, number];
            return Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
        });
        expect(turns).toHaveLength(2);
        expect(new Set(turns).size).toBe(1);
    });
});

describe('the floor with its heights', () => {
    it('SU-34: hands over every face with its height, a walkway and the street under it alike, and keeps only a quiet edge of its own', () => {
        const walkway = [[2, 6, 2], [8, 7, 2], [8, 8, 4]] as const;
        const mesh = { vertices: [...SQUARE.vertices, ...walkway], faces: [...SQUARE.faces, [4, 5, 6]] as const };
        const { heights, layers } = drawFloor(mesh, frameOf(mesh.vertices));
        if (!heights) throw new Error('no heights');
        const { triangles, walls } = decodeHeights(heights.data);
        /* the faces' corners as the drawing puts them: 86 to the unit, from 70 */
        expect([...triangles]).toEqual([SQUARE.vertices[0], SQUARE.vertices[1], SQUARE.vertices[2], SQUARE.vertices[0], SQUARE.vertices[2], SQUARE.vertices[3], ...walkway].flatMap(([x, y, z]) => [70 + 86 * x, 70 + 86 * z, y]));
        expect(walls).toHaveLength(0);
        expect(heights.reach).toBe(30);
        expect(layers.map(l => l.ground)).toEqual([undefined, true, true]);
        expect(layers[0]?.stroke).toBeTruthy();
        expect(layers[0]?.paths).toEqual(layers[2]?.paths);
    });
});

describe("a town's map", () => {
    it('SU-09, SU-10: draws the floor and pins the medals each form loads, on its own layer', () => {
        const map = buildTownMap(townDisc(), TOWN);
        const location = LocationMetaSchema.parse(map.location);
        expect(location.name).toBe('Spagonia');
        const [day, night] = location.map?.layers ?? [];
        expect(day?.rooms).toEqual([SU_DAY_ROOM]);
        expect(night?.rooms).toEqual([SU_NIGHT_ROOM]);
        expect(day?.svg).toBe('maps/spagonia.svg');
        const medals = (l: typeof day) => l?.landmarks.filter(p => p.kind !== 'calibration').map(p => [p.id, p.label, p.world, p.category, p.tint]);
        expect(medals(day)).toEqual([
            ['moon-medal-0', 'Moon Medal 1', [2, 1, 3], 'moon-medals', 'blue'],
            ['moon-medal-1', 'Moon Medal 2', [12, 4, 8], 'moon-medals', 'blue'],
        ]);
        expect(medals(night)).toEqual([['sun-medal-0', 'Sun Medal 1', [7, 0, 1], 'sun-medals', 'yellow']]);
    });

    it('frames a medal off the floor too, and draws it where the world puts it', () => {
        const layer = buildTownMap(townDisc(), TOWN).location.map?.layers[0];
        if (!layer) throw new Error('no layer');
        const pin = worldToMapPoint(layer, { x: 12, y: 4, z: 8, headingDeg: 0 });
        expect(pin.u).toBeGreaterThanOrEqual(0);
        expect(pin.u).toBeLessThanOrEqual(1000);
        expect(pin.v).toBeGreaterThan(worldToMapPoint(layer, { x: 12, y: 4, z: 0, headingDeg: 0 }).v);
    });

    it("turns a heading of 0 (the engine's +z) to face down the map, and 90 (+x) to face right", () => {
        const layer = buildTownMap(townDisc(), TOWN).location.map?.layers[0];
        if (!layer) throw new Error('no layer');
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 0 }).screenHeadingDeg).toBe(180);
        expect(worldToMapPoint(layer, { x: 0, y: 0, z: 0, headingDeg: 90 }).screenHeadingDeg).toBe(90);
    });

    it('reads past a listed set file that holds no objects being absent, but not an object one', () => {
        /* the day stage lists Set.set.xml and CommonEfc.set.xml, which its archive doesn't hold */
        expect(() => buildTownMap(townDisc(), TOWN)).not.toThrow();
        expect(() => buildTownMap(townDisc({ dropFromDay: 'DayOnlyOBJ.set.xml' }), TOWN)).toThrow(/loads DayOnlyOBJ.set.xml, which it doesn't hold/);
    });

    it('refuses a town whose day and night walk different meshes', () => {
        expect(() => buildTownMap(townDisc({ nightMesh: 'other' }), TOWN)).toThrow(/different meshes/);
    });

    it('SU-14: refuses a medal whose index is past the word of bits its pins tick by', () => {
        expect(() => buildTownMap(townDisc({ commonMedals: [{ type: 'MedalMoon', index: 31, at: [1, 0, 1] }] }), TOWN)).not.toThrow();
        expect(() => buildTownMap(townDisc({ commonMedals: [{ type: 'MedalMoon', index: 32, at: [1, 0, 1] }] }), TOWN)).toThrow(
            /a Moon Medal with the index 32, past the 32 the medal pins tick/,
        );
    });

    it('refuses two medals of one form that would share a pin id', () => {
        /* each set file numbering its medals from 0: the common file's Moon Medal 0 and the day file's */
        expect(() => buildTownMap(townDisc({ commonMedals: [{ type: 'MedalMoon', index: 0, at: [1, 0, 1] }] }), TOWN)).toThrow(
            /two Moon Medals with the id moon-medal-0/,
        );
        /* one with no index, counted as the first: the same id as the day file's index 0 */
        expect(() => buildTownMap(townDisc({ commonMedals: [{ type: 'MedalMoon', at: [1, 0, 1] }] }), TOWN)).toThrow(/moon-medal-0/);
    });
});
