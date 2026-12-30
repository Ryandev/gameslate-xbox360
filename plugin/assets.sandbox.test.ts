import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildPlugin } from '@mabelguide/sdk/build';
import { AssetSandbox, InputSet, loadQuickJs, readPluginManifest } from '@mabelguide/sdk/host';
import { expect, it } from 'vitest';
import { arArchive, dxt5Picture, navMeshXml, setXml, stageXml, xdvdfsImage, xexHeader } from './sonic-unleashed/fixtures/fake-disc.js';
import { characterFiles } from './sonic-unleashed/fixtures/fake-model.js';
import { SU_ICONS } from './sonic-unleashed/icons.js';
import { SU_TOWNS } from './sonic-unleashed/places.js';
import { SU_STILL_ASSETS } from './sonic-unleashed/tools/assets.js';
import { SU_BOSS_STILLS } from './sonic-unleashed/tools/ref-pictures.js';

/* A clock that never moves: this test isn't about the sandbox's time budgets (the core holds each
 * with its own test), and on the real clock a loaded machine cut a slow load off as over budget. */
const stillClock = (): number => 0;

/* Building the bundle and starting the sandbox ran past vitest's 5 s default under load in other
 * plugin repos: this test gets room for its own work. Not a budget. */
const BUILD_AND_SANDBOX_TIMEOUT_MS = 30_000;

function guardianStill() {
    const still = SU_BOSS_STILLS.find(s => s.icon === 'su_boss_dark-guardian');
    if (!still) throw new Error('no still of the Dark Guardian');
    return still;
}
const guardian = guardianStill();

/* the hand-made image as bytes on disk: the sandbox reads its input by range from a real file */
function writeImage(file: string): void {
    const files: Record<string, Uint8Array> = { 'default.xex': xexHeader(0x53450812, 0x77a0cf1b) };
    const mesh = navMeshXml([[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]], [[0, 1, 2], [0, 2, 3]]);
    for (const { stagePart } of SU_TOWNS) {
        files[`#Town_${stagePart}.ar.00`] = arArchive({
            'Stage.stg.xml': stageXml('m', ['DayOnlyOBJ.set.xml']),
            'DayOnlyOBJ.set.xml': setXml([{ type: 'MedalMoon', index: 0, at: [1, 0, 1] }]),
        });
        files[`#Town_${stagePart}_Night.ar.00`] = arArchive({
            'Stage.stg.xml': stageXml('m', ['NightOnlyOBJ.set.xml']),
            'NightOnlyOBJ.set.xml': setXml([{ type: 'MedalSun', index: 0, at: [2, 0, 2] }]),
        });
        files[`CmnTown_${stagePart}.ar.00`] = arArchive({ 'm.NAVI.XML': mesh });
    }
    /* one made-up square in each picture's cell */
    const halves = (x: number, y: number) => y >= 4 && y < 100 && ((x >= 4 && x < 100) || (x >= 132 && x < 228));
    files['SystemCommonCore.ar.00'] = arArchive({
        'mat_comon_001.dds': dxt5Picture(256, 128, halves),
        'mat_comon_002.dds': dxt5Picture(1024, 128, (x, y) => x >= 4 && x < 40 && y >= 4 && y < 40),
        'mat_comon_006.dds': dxt5Picture(256, 128, halves),
    });
    files['BossPetra.ar.00'] = arArchive(characterFiles(guardian));
    const image = xdvdfsImage(files);
    fs.writeFileSync(file, image.read(0, image.size));
}

/* The extractor as the core runs it: bundled, in the asset sandbox (no TextDecoder, bounded
 * spreads), reading a hand-made disc image by range. No game data. */
it(
    'SU-09, SU-25, SU-36: lists and builds the town maps and the pictures in the sandbox from a disc image on disk',
    async () => {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'xbox360-assets-'));
        await buildPlugin({ srcDir: path.resolve(__dirname), outDir: out, testedWith: ['test'] });
        const read = readPluginManifest(out);
        if ('problem' in read) throw new Error(read.problem);
        const assetsFile = read.manifest.assets?.file;
        if (assetsFile === undefined) throw new Error('the build made no assets bundle');
        const gameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xbox360-files-'));
        const discPath = path.join(gameDir, 'su.iso');
        writeImage(discPath);
        const inputs = new InputSet([discPath], gameDir);
        const sandbox = new AssetSandbox(await loadQuickJs(), {
            name: 'xbox360',
            code: fs.readFileSync(path.join(out, assetsFile), 'utf8'),
            inputs,
            log: () => {},
            now: stillClock,
        });
        try {
            expect(sandbox.games()).toEqual(['sonic-unleashed']);
            expect(sandbox.list('sonic-unleashed', 'folder').assets.map(a => a.id)).toEqual(['icons', ...SU_TOWNS.map(t => `map.${t.place.id}`), ...SU_STILL_ASSETS.map(a => a.id)]);
            const { outputs } = sandbox.build('sonic-unleashed', 'map.spagonia');
            expect(outputs.map(o => `${o.kind}:${o.id}`)).toEqual(['floorplan:spagonia', 'location:spagonia']);
            const pictures = sandbox.build('sonic-unleashed', 'icons').outputs;
            expect(pictures.map(o => `${o.kind}:${o.id}`)).toEqual(Object.values(SU_ICONS).map(id => `image:${id}`));
            const guardians = SU_STILL_ASSETS.find(a => a.stills.includes(guardian));
            expect(sandbox.build('sonic-unleashed', guardians?.id ?? '').outputs.map(o => `${o.kind}:${o.id}`)).toEqual([`image:${guardian.icon}`]);
        } finally {
            sandbox.dispose();
            inputs.close();
        }
    },
    BUILD_AND_SANDBOX_TIMEOUT_MS,
);
