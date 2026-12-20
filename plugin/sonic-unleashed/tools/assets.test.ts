import { AssetOutputSchema } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { arArchive, navMeshXml, setXml, sparseFile, stageXml, xdvdfsImage, xexHeader } from '../fixtures/fake-disc.js';
import { SU_TOWNS } from '../places.js';
import { suExtractor } from './assets.js';

const SQUARE = navMeshXml([[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]], [[0, 1, 2], [0, 2, 3]]);

/* every town's archives, each with one medal, on a disc whose executable names `build` */
function disc(title = 0x53450812, media = 0x77a0cf1b) {
    const files: Record<string, Uint8Array> = { 'default.xex': xexHeader(title, media) };
    for (const { stagePart } of SU_TOWNS) {
        const mesh = `${stagePart}_nvm`;
        files[`#Town_${stagePart}.ar.00`] = arArchive({
            'Stage.stg.xml': stageXml(mesh, ['DayOnlyOBJ.set.xml']),
            'DayOnlyOBJ.set.xml': setXml([{ type: 'MedalMoon', index: 0, at: [1, 0, 1] }]),
        });
        files[`#Town_${stagePart}_Night.ar.00`] = arArchive({
            'Stage.stg.xml': stageXml(mesh, ['NightOnlyOBJ.set.xml']),
            'NightOnlyOBJ.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [2, 0, 2] }]),
        });
        files[`CmnTown_${stagePart}.ar.00`] = arArchive({ [`${mesh}.NAVI.XML`]: SQUARE });
    }
    return xdvdfsImage(files);
}

describe('the extractor', () => {
    it("SU-09: lists a map of each town from the pack's disc, past another file in the folder", () => {
        const list = suExtractor().listAssets([sparseFile('notes.txt', 100, []), disc()], 'folder');
        expect(list.notes).toEqual([]);
        expect(list.assets.map(a => a.label)).toEqual(SU_TOWNS.map(t => `Map: ${t.place.name}`));
    });

    it("SU-09: builds a town's floorplan and its location, under the town's place id", () => {
        const outputs = suExtractor().buildAsset('map.spagonia', [disc()]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'spagonia'],
            ['location', 'spagonia'],
        ]);
        for (const o of outputs) expect(AssetOutputSchema.safeParse(o).success).toBe(true);
    });

    it("says which build a disc that isn't the pack's is, and lists nothing", () => {
        const list = suExtractor().listAssets([disc(0x53450812, 0x12345678)], 'folder');
        expect(list.assets).toEqual([]);
        expect(list.notes).toEqual(['Sonic Unleashed 53450812.77A0CF1B is the disc GameSlate reads; these files hold 53450812.12345678']);
        expect(() => suExtractor().buildAsset('map.spagonia', [disc(0x53450812, 0x12345678)])).toThrow(/these files hold 53450812.12345678/);
    });

    it('says when no file is an Xbox 360 image, and refuses an asset it never listed', () => {
        expect(suExtractor().listAssets([sparseFile('a.iso', 0x20000, [])], 'folder').notes).toEqual([
            'no Xbox 360 disc image (.iso) of Sonic Unleashed 53450812.77A0CF1B in these files',
        ]);
        expect(() => suExtractor().buildAsset('map.nowhere', [disc()])).toThrow(/no asset map.nowhere/);
    });

    it('says when an image has no readable executable', () => {
        const noXex = xdvdfsImage({ 'other.bin': Uint8Array.of(1) });
        expect(suExtractor().listAssets([noXex], 'folder').notes).toEqual([
            'Sonic Unleashed 53450812.77A0CF1B is the disc GameSlate reads; these files hold an image with no readable executable',
        ]);
    });

    it('looks for the disc again when it is handed other files', () => {
        const extractor = suExtractor();
        expect(extractor.listAssets([disc(0x53450812, 0x12345678)], 'folder').assets).toEqual([]);
        expect(extractor.listAssets([disc()], 'folder').assets).toHaveLength(SU_TOWNS.length);
        expect(() => extractor.buildAsset('map.spagonia', [disc(0x53450812, 0x12345678)])).toThrow(/these files hold/);
    });
});
