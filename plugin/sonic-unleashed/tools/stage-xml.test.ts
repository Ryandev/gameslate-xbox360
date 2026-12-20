import { describe, expect, it } from 'vitest';
import { navMeshXml, setXml, stageXml } from '../fixtures/fake-disc.js';
import { findNavMeshName, parseNavMesh, readSetObjects, setFileNames } from './stage-xml.js';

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
