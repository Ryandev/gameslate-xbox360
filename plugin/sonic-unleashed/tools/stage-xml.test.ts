import { describe, expect, it } from 'vitest';
import { actStageXml, navMeshXml, pathXml, setXml, stageXml } from '../fixtures/fake-disc.js';
import {
    collisionFileNames,
    findNavMeshName,
    findStartPosition,
    parseNavMesh,
    parseStagePaths,
    pathFileNames,
    readSetLayers,
    readSetObjects,
    readSetObjectsMatching,
    setFileNames,
} from './stage-xml.js';

const bytes = (text: string) => Uint8Array.from(text, c => c.charCodeAt(0));

describe('navigation meshes', () => {
    it('reads the vertices and faces', () => {
        const mesh = parseNavMesh(bytes(navMeshXml([[0, 0, 0], [1.5, 0.25, -2], [3, 0, 4]], [[0, 1, 2]])));
        expect(mesh.vertices).toEqual([[0, 0, 0], [1.5, 0.25, -2], [3, 0, 4]]);
        expect(mesh.faces).toEqual([[0, 1, 2]]);
    });

    it('refuses counts that differ from its header, a face naming no vertex and a malformed number', () => {
        const xml = navMeshXml([[0, 0, 0], [1, 0, 0], [0, 0, 1]], [[0, 1, 2]]);
        expect(() => parseNavMesh(bytes(xml.replace('<VertsNum>3', '<VertsNum>4')))).toThrow(/3 vertices, its header says 4/);
        expect(() => parseNavMesh(bytes(xml.replace('<FacesNum>1', '<FacesNum>2')))).toThrow(/1 faces, its header says 2/);
        expect(() => parseNavMesh(bytes(xml.replace('<VertexIndex>2<', '<VertexIndex>3<')))).toThrow(/names no vertex/);
        expect(() => parseNavMesh(bytes(xml.replace('<x>1</x>', '<x>1,5</x>')))).toThrow(/is no number/);
        expect(() => parseNavMesh(bytes(xml.replace('<TagVertexIndex>', '<Other>')))).toThrow(/no <TagVertexIndex>/);
        /* a face's last index lost: four indices, not whole triples */
        expect(() => parseNavMesh(bytes(xml.replace('<VertexIndex>2</VertexIndex>', '')))).toThrow(/not a whole number of triples/);
    });
});

describe('stages and their set files', () => {
    it("names the stage's mesh and set files, in order", () => {
        const stage = bytes(stageXml('abc_nvm_village', ['Set.set.xml', 'DayOnlyOBJ.set.xml']));
        expect(findNavMeshName(stage)).toBe('abc_nvm_village');
        expect(setFileNames(stage)).toEqual(['Set.set.xml', 'DayOnlyOBJ.set.xml']);
        expect(findNavMeshName(bytes('<Stage/>'))).toBeUndefined();
    });

    it('reads the positions of the asked types only, by their Position and not their Rotation', () => {
        const set = bytes(
            setXml([
                { type: 'MedalSun', index: 2, at: [1.25, 2, -3] },
                { type: 'TownTarget', at: [9, 9, 9] },
                { type: 'MedalSun', at: [4, 5, 6] },
            ]),
        );
        expect(readSetObjects(set, new Set(['MedalSun']))).toEqual([
            { type: 'MedalSun', index: 2, position: [1.25, 2, -3] },
            { type: 'MedalSun', index: undefined, position: [4, 5, 6] },
        ]);
    });

    it('refuses an object with no position', () => {
        expect(() => readSetObjects(bytes('<MedalSun><Index>0</Index></MedalSun>'), new Set(['MedalSun']))).toThrow(/no <Position>/);
        const twoX = '<MedalSun><Position><x>1</x><x>2</x><y>0</y><z>0</z></Position></MedalSun>';
        expect(() => readSetObjects(bytes(twoX), new Set(['MedalSun']))).toThrow(/a position with 2 x/);
        const noZ = '<MedalSun><Position><x>1</x><y>0</y></Position></MedalSun>';
        expect(() => readSetObjects(bytes(noZ), new Set(['MedalSun']))).toThrow(/a position with 0 z/);
    });
});

describe("an action stage's own files", () => {
    it('names the collision files, each once', () => {
        const xml = actStageXml({ sets: [], collision: ['ground', ' area01 ', 'ground'] });
        expect(collisionFileNames(bytes(xml))).toEqual(['ground.phy.hkx', 'area01.phy.hkx']);
    });

    it('reads the set files once each, on at the start only where <IsGameActive> says true', () => {
        const stage = actStageXml({
            sets: [
                { file: 'Base.set.xml', active: true },
                { file: 'Hard.set.xml', active: false },
                { file: 'Set.set.xml' },
                /* a layer naming no set file loads nothing */
                { file: 'Notes.txt', active: true },
                /* a second <SetData> listing a file again, turning it on */
                { file: 'Hard.set.xml', active: true },
            ],
        });
        expect(readSetLayers(bytes(stage))).toEqual([
            { fileName: 'Base.set.xml', active: true },
            { fileName: 'Hard.set.xml', active: true },
            { fileName: 'Set.set.xml', active: false },
        ]);
    });

    it("reads Sonic's start, and none where the stage gives none", () => {
        expect(findStartPosition(bytes(actStageXml({ start: [-12.5, 3.25, 7.75], sets: [] })), 'Sonic')).toEqual({ kind: 'read', at: [-12.5, 3.25, 7.75] });
        expect(findStartPosition(bytes(actStageXml({ sets: [] })), 'Sonic')).toEqual({ kind: 'none' });
        expect(findStartPosition(bytes('<Stage><Sonic><Yaw>90</Yaw></Sonic></Stage>'), 'Sonic')).toEqual({ kind: 'none' });
    });

    it("SU-27: reads the Werehog's start from <Evil>, never Sonic's for him or his for Sonic", () => {
        const night = bytes(actStageXml({ start: [4, 0.5, -6], player: 'Evil', sets: [] }));
        expect(findStartPosition(night, 'Evil')).toEqual({ kind: 'read', at: [4, 0.5, -6] });
        expect(findStartPosition(night, 'Sonic')).toEqual({ kind: 'none' });
        expect(findStartPosition(bytes(actStageXml({ start: [4, 0.5, -6], sets: [] })), 'Evil')).toEqual({ kind: 'none' });
    });

    it('SU-27: says a start written in numbers that are not plain ones is unreadable, not a number', () => {
        for (const odd of ['2.5f', '1.2.0f', '', 'abc', '0x10', '1e3', 'Infinity']) {
            const stage = actStageXml({ start: [1, 2, 3], player: 'Evil', sets: [] }).replace('<y>2</y>', `<y>${odd}</y>`);
            expect(findStartPosition(bytes(stage), 'Evil'), odd).toEqual({ kind: 'unreadable' });
        }
    });

    it("skips what a comment holds: an old start kept in the stage's <Position>, a medal in a set file", () => {
        const start = actStageXml({ start: [1, 2, 3], sets: [] }).replace('<x>1</x>', '<x>1</x><!-- old start <x>9</x> <y>9</y> <z>9</z> -->');
        expect(findStartPosition(bytes(start), 'Sonic')).toEqual({ kind: 'read', at: [1, 2, 3] });
        const set = setXml([{ type: 'MedalSun', index: 0, at: [1, 0, 1] }]).replace('<SetObject>', '<SetObject><!-- <MedalSun><Position><x>5</x><y>5</y><z>5</z></Position></MedalSun> -->');
        expect(readSetObjects(bytes(set), new Set(['MedalSun']))).toHaveLength(1);
        expect(readSetObjectsMatching(bytes(set), /^Medal/)).toHaveLength(1);
    });

    it('refuses a start with two of an axis', () => {
        const two = actStageXml({ start: [1, 2, 3], sets: [] }).replace('<x>1</x>', '<x>1</x><x>4</x>');
        expect(() => findStartPosition(bytes(two), 'Sonic')).toThrow(/a position with 2 x/);
    });

    it("SU-27: reads a set file's objects whose types match, in order, each element one object", () => {
        const set = setXml([
            { type: 'Ring', at: [1, 0, 2] },
            { type: 'EvilFloorA', at: [3, 1, 4] },
            { type: 'ObjCameraPan', at: [50, 50, 50] },
            { type: 'Ring', at: [5, 0, 6] },
        ]);
        expect(readSetObjectsMatching(bytes(set), /^(Ring|Evil\w*)$/).map(o => [o.type, o.position])).toEqual([
            ['Ring', [1, 0, 2]],
            ['EvilFloorA', [3, 1, 4]],
            ['Ring', [5, 0, 6]],
        ]);
        /* a line of rings: the object's own place (its fields after its copies, as the files order
         * them), then each copy's; the copies never stand in for the object's own place */
        const copies =
            '<MultiSetParam><Element><Index>1</Index><Position><w>0</w><x>8</x><y>0</y><z>9</z></Position></Element>' +
            '<Element><Index>2</Index><Position><w>0</w><x>11</x><y>0</y><z>12</z></Position></Element></MultiSetParam>';
        const line = setXml([{ type: 'Ring', index: 0, at: [5, 0, 6] }, { type: 'MedalSun', index: 3, at: [1, 1, 1] }]).replace('<Ring>\n', `<Ring>\n${copies}`).replace('<MedalSun>\n', `<MedalSun>\n${copies}`);
        expect(readSetObjectsMatching(bytes(line), /^Ring$/).map(o => [o.index, o.position])).toEqual([
            [0, [5, 0, 6]],
            [1, [8, 0, 9]],
            [2, [11, 0, 12]],
        ]);
        expect(readSetObjects(bytes(line), new Set(['MedalSun'])).map(o => [o.index, o.position])).toEqual([[3, [1, 1, 1]]]);
        /* an object holding a field of a drawn type's name is still one object, not two */
        const nested = setXml([{ type: 'Spawner', at: [7, 0, 7] }]).replace('<Position>', '<Ring>0</Ring><Position>');
        expect(readSetObjectsMatching(bytes(nested), /^(Ring|Spawner)$/).map(o => o.type)).toEqual(['Spawner']);
        expect(() => readSetObjectsMatching(bytes(setXml([{ type: 'Ring', at: [1, 0, 1] }]).replace('<Position>', '<Where>').replace('</Position>', '</Where>')), /^Ring$/)).toThrow(/no <Position>/);
    });

    it('names the path files the stage loads, each once', () => {
        expect(pathFileNames(bytes(actStageXml({ paths: ['Path', 'cameraPath', 'Path'], sets: [] })))).toEqual(['Path.path.xml', 'cameraPath.path.xml']);
    });
});

describe('path files', () => {
    const knot = (at: readonly [number, number, number]) => ({ at });

    it('places each knot and its handles by the node: scaled, then turned (x y z w), then moved', () => {
        /* a quarter turn about y (x y z w = 0 sin45 0 cos45) takes +x to -z */
        const s = Math.SQRT1_2;
        const xml = pathXml([
            {
                name: 'Area1_path001@SV',
                translate: [100, 10, -50],
                scale: [2, 3, 5],
                rotate: [0, s, 0, s],
                splines: [[{ at: [1, 0, 0], in: [0, 1, 0], out: [0, 0, 1] }, knot([3, 0, 0])]],
            },
        ]);
        const [path] = parseStagePaths(bytes(xml));
        const round = (v: readonly number[]) => v.map(n => Math.round(n * 1000) / 1000);
        expect(path?.name).toBe('Area1_path001@SV');
        const [first, second] = path?.splines[0] ?? [];
        /* scaled first: +x by 2 then turned to -z; turned first, it would be scaled by z's 5 */
        expect(round(first?.point ?? [])).toEqual([100, 10, -52]);
        expect(round(first?.in ?? [])).toEqual([100, 13, -50]);
        expect(round(first?.out ?? [])).toEqual([105, 10, -50]);
        expect(round(second?.point ?? [])).toEqual([100, 10, -56]);
    });

    it("reads a lane's two edges as two splines, and each node's own geometry", () => {
        const xml = pathXml([
            { name: 'a@GR', splines: [[knot([0, 0, 0]), knot([1, 0, 0])]] },
            { name: 'b@SV', translate: [5, 0, 0], splines: [[knot([0, 0, 0]), knot([0, 0, 1])], [knot([1, 0, 0]), knot([1, 0, 1])]] },
        ]);
        const paths = parseStagePaths(bytes(xml));
        expect(paths.map(p => [p.name, p.splines.length])).toEqual([['a@GR', 1], ['b@SV', 2]]);
        expect(paths[1]?.splines[1]?.[1]?.point).toEqual([6, 0, 1]);
    });

    it('refuses a node with no geometry, a knot with two points, a vector short of three numbers and a rotation short of four', () => {
        const ok = pathXml([{ name: 'a@GR', splines: [[knot([0, 0, 0]), knot([1, 0, 0])]] }]);
        expect(() => parseStagePaths(bytes(ok.replace('url="#a@GR-geometry"', 'url="#b-geometry"')))).toThrow(/path a@GR: no geometry b-geometry/);
        expect(() => parseStagePaths(bytes(ok.replace('<point>1 0 0</point>', '<point>1 0 0</point><point>2 0 0</point>')))).toThrow(/2 <point>/);
        expect(() => parseStagePaths(bytes(ok.replace('<point>1 0 0</point>', '<point>1 0</point>')))).toThrow(/is not three numbers/);
        expect(() => parseStagePaths(bytes(ok.replace('<rotate>0 0 0 1</rotate>', '<rotate>0 0 1</rotate>')))).toThrow(/not a quaternion's 4/);
    });
});
