import { isValidAssetOutput } from '@gameslate/sdk';
import { floorBody, hkxFile } from '../fixtures/fake-havok.js';
import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kernelFrom } from '../../../tools/kernel/native.js';
import { MODULE } from '../../../tools/kernel/build.js';
import { useKernel } from './drawn/engine.js';
import { actStageXml, arArchive, dxt5Picture, navMeshXml, pathXml, setXml, sparseFile, stageXml, xdvdfsImage, xexHeader } from '../fixtures/fake-disc.js';
import { terrainFiles } from '../fixtures/fake-terrain.js';
import { SU_DAY_ACTS, SU_TOWNS } from '../places.js';
import { SU_ICONS } from '../icons.js';
import { SU_BOSSES, SU_ENEMIES } from '../manual-text.js';
import { ICONS_ASSET, SU_STILL_ASSETS, suExtractor } from './assets.js';

/* what the core's sandbox gives the extractor */
beforeAll(() => useKernel(kernelFrom(fs.readFileSync(MODULE))));
afterAll(() => useKernel(undefined));

/* the acts' ground: one floor */
const GROUND = hkxFile([floorBody(0, 10, 0, 10, 0, 1)]);

/* a hall by night: its floor, and a roof with a floor of its own */
const HALL = hkxFile([floorBody(0, 10, 0, 10, 0, 1), floorBody(0, 10, 0, 10, 9, 1)]);

const SQUARE = navMeshXml([[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]], [[0, 1, 2], [0, 2, 3]]);

/* every town's archives, each with one medal, two day acts' and a night act's (the disc lacks the
 * Adventure Packs' acts, as the game's does), on a disc whose executable names `build`,
 * with `terrain`'s files too */
function disc(title = 0x53450812, media = 0x77a0cf1b, terrain: Record<string, Uint8Array> = {}) {
    const files: Record<string, Uint8Array> = { 'default.xex': xexHeader(title, media), ...terrain };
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
    for (const act of ['ActD_EU', 'ActD_SubEU_01'])
        files[`#${act}.ar.00`] = arArchive({
            'Stage.stg.xml': actStageXml({ start: [0, 0, 0], sets: [{ file: 'Medal.set.xml', active: true }] }),
            'Medal.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [5, 0, 1] }]),
            'StageGuidePath.path.xml': pathXml([{ name: 'StageGuidePath', splines: [[{ at: [0, 0, 0] }, { at: [10, 0, 0] }]] }]),
            'ground.phy.hkx': GROUND,
        });
    files['#ActN_EUEvil.ar.00'] = arArchive({
        'Stage.stg.xml': actStageXml({ start: [0, 0, 0], player: 'Evil', sets: [{ file: 'Medal.set.xml', active: true }, { file: 'area01.set.xml', active: true }] }),
        'Medal.set.xml': setXml([{ type: 'MedalMoon', index: 0, at: [3, 0, 2] }]),
        'area01.set.xml': setXml([{ type: 'Ring', at: [6, 0, 6] }]),
        'ground.phy.hkx': HALL,
    });
    /* the pictures' textures: one made-up square in each cell (tools/hud-icons.test.ts tells the cells apart) */
    const square = (x0: number, x1: number) => (x: number, y: number) => y >= 4 && y < 100 && ((x >= x0 && x < x1) || (x >= x0 + 128 && x < x1 + 128));
    files['SystemCommonCore.ar.00'] = arArchive({
        'mat_comon_001.dds': dxt5Picture(256, 128, square(4, 100)),
        'mat_comon_002.dds': dxt5Picture(1024, 128, (x, y) => x >= 4 && x < 40 && y >= 4 && y < 40),
        'mat_comon_006.dds': dxt5Picture(256, 128, square(4, 100)),
    });
    return xdvdfsImage(files);
}

/* Each act draws its ground, seconds on a loaded machine: room, not a budget. */
const DRAWING_TIMEOUT_MS = 60_000;

describe('the extractor', { timeout: DRAWING_TIMEOUT_MS }, () => {
    it("SU-09, SU-23, SU-25: lists the pictures, then a map of each town and each day act the pack's disc holds, past another file in the folder", () => {
        const list = suExtractor().listAssets([sparseFile('notes.txt', 100, []), disc()], 'folder');
        expect(list.notes).toEqual([]);
        expect(list.assets.map(a => a.label)).toEqual([
            'Pictures: Sonic, the Werehog, rings and medals',
            ...SU_TOWNS.map(t => `Map: ${t.place.name}`),
            'Map: Rooftop Run (Spagonia)',
            'Map: Rooftop Run, day act 2 (Spagonia)',
            'Map: Rooftop Run by night (Spagonia)',
            ...SU_STILL_ASSETS.map(a => a.label),
        ]);
        const maps = list.assets.filter(a => a.id.startsWith('map.'));
        expect(maps.slice(-3).map(a => a.id)).toEqual(['map.rooftop-run', 'map.rooftop-run-day-act-2', 'map.rooftop-run-night']);
    });

    it("SU-36: the maps come before Ref's pictures, whose names give no enemy or boss away", () => {
        const ids = suExtractor().listAssets([disc()], 'folder').assets.map(a => a.id);
        const firstPicture = ids.findIndex(id => id.startsWith('ref.'));
        expect(ids.slice(firstPicture)).toEqual(SU_STILL_ASSETS.map(a => a.id));
        expect(ids.slice(0, firstPicture).some(id => id.startsWith('map.'))).toBe(true);
        const labels = SU_STILL_ASSETS.map(a => a.label).join('\n');
        for (const { title } of [...SU_BOSSES, ...SU_ENEMIES]) expect(labels).not.toContain(title);
        for (const { id, stills } of SU_STILL_ASSETS) for (const { icon } of stills) if (icon.startsWith('su_boss')) expect(id).toMatch(/^ref\.boss-\d$/);
    });

    it('SU-39: makes a map, Outline and picture, one asset, which says whose place it is so that one is built first', () => {
        const maps = suExtractor().listAssets([disc()], 'folder').assets.filter(a => a.id.startsWith('map.'));
        expect(maps.length).toBeGreaterThan(SU_TOWNS.length);
        for (const m of maps) expect(m.locations).toEqual([m.id.replace('map.', '')]);
    });

    it("SU-23: builds a day act's floorplan and its location, under the act's place id, and no act the disc lacks", () => {
        const outputs = suExtractor().buildAsset('map.rooftop-run', [disc()]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'rooftop-run'],
            ['location', 'rooftop-run'],
        ]);
        for (const o of outputs) expect([o.id, isValidAssetOutput(o)]).toEqual([o.id, true]);
        expect(SU_DAY_ACTS.some(a => a.place.id === 'rooftop-run-day-act-1-2')).toBe(true);
        expect(() => suExtractor().buildAsset('map.rooftop-run-day-act-1-2', [disc()])).toThrow(/no asset map.rooftop-run-day-act-1-2/);
    });

    it("SU-27: builds a night act's floorplan and its location by night, under the night act's own place id", () => {
        const outputs = suExtractor().buildAsset('map.rooftop-run-night', [disc()]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'rooftop-run-night'],
            ['location', 'rooftop-run-night'],
        ]);
        for (const o of outputs) expect([o.id, isValidAssetOutput(o)]).toEqual([o.id, true]);
        const location = outputs.find(o => o.kind === 'location');
        expect(location?.kind === 'location' && location.location.map?.layers.map(l => [l.id, l.name])).toEqual([['rooftop-run-night-night', 'By night']]);
        expect(() => suExtractor().buildAsset('map.rooftop-run-night-act-2', [disc()])).toThrow(/no asset map.rooftop-run-night-act-2/);
    });

    it('SU-38, SU-43: paints a town by day and by night and a night act, and leaves a day act the map it had, its gold line the strongest', () => {
        const stages = ['Town_EuropeanCity', 'Town_EuropeanCity_Night', 'ActN_EUEvil', 'ActD_EU'];
        const painted = disc(undefined, undefined, Object.fromEntries(stages.flatMap(s => Object.entries(terrainFiles(s, 1)))));
        const built = (id: string) => suExtractor().buildAsset(`map.${id}`, [painted]);
        const pictures = (id: string) => built(id).flatMap(o => (o.kind === 'image' ? [o.id] : []));
        expect(pictures('spagonia')).toEqual(['spagonia-day', 'spagonia-night']);
        /* SU-44: a hall, painted for its floor: its roof has nothing to show */
        expect(pictures('rooftop-run-night')).toEqual(['rooftop-run-night-night']);
        /* its terrain is on the disc too: with no picture the Map opens on the Outline */
        expect(pictures('rooftop-run')).toEqual([]);
        const plan = built('rooftop-run').find(o => o.kind === 'floorplan');
        const lines = plan?.kind === 'floorplan' ? plan.drawing.layers.filter(l => l.strokeWidth === 2.5) : [];
        expect(lines).toEqual([expect.objectContaining({ stroke: '#e4c020' })]);
    });

    it('SU-25, SU-26: builds every picture the pack names, as icons, from the one asset', () => {
        const outputs = suExtractor().buildAsset(ICONS_ASSET, [disc()]);
        expect(outputs.map(o => [o.kind, o.id]).sort()).toEqual(Object.values(SU_ICONS).map(id => ['image', id]).sort());
        for (const o of outputs) expect([o.id, isValidAssetOutput(o)]).toEqual([o.id, true]);
    });

    it("SU-09: builds a town's floorplan and its location, under the town's place id", () => {
        const outputs = suExtractor().buildAsset('map.spagonia', [disc()]);
        expect(outputs.map(o => [o.kind, o.id])).toEqual([
            ['floorplan', 'spagonia'],
            ['location', 'spagonia'],
        ]);
        for (const o of outputs) expect([o.id, isValidAssetOutput(o)]).toEqual([o.id, true]);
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
        expect(extractor.listAssets([disc()], 'folder').assets).toHaveLength(1 + SU_TOWNS.length + 3 + SU_STILL_ASSETS.length);
        expect(() => extractor.buildAsset('map.spagonia', [disc(0x53450812, 0x12345678)])).toThrow(/these files hold/);
    });
});
