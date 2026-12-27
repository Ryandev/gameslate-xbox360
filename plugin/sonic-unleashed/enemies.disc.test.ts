import fs from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MODULE } from '../../tools/kernel/build.js';
import { kernelFrom } from '../../tools/kernel/native.js';
import { openImage } from './fixtures/disc-image.js';
import { SU_ENEMIES, SU_BOSSES, type SuEnemy, type SuEnemyStage } from './manual-text.js';
import { SU_DAY_ACTS, SU_NIGHT_ACTS, SU_COUNTRIES } from './places.js';
import { SU_STILL_ASSETS, suExtractor } from './tools/assets.js';
import { type SuDisc, latin1, openSuDisc, readSplitArchive } from './tools/disc.js';
import { useKernel } from './tools/drawn/engine.js';
import { STILL_HEIGHT, STILL_WIDTH } from './tools/still.js';
import { readSetLayers } from './tools/stage-xml.js';

/*
 * The stages each enemy is placed in (manual-text.ts), and its picture's files (tools/ref-pictures.ts),
 * checked against the player's own disc image, named by SONIC_UNLEASHED_DISC. Skipped without it.
 *
 * A stage's set files place an enemy by its own object, or by a hole it climbs out of, whose
 * `<EnemyType>` is its number in the game's list of them. A mission's set files aren't the act's. Those of the
 * act's own areas are, though all but the first start off: they come on as the course reaches them.
 * The Titan and the Big Mother have no number here (none was read for them): a stage that only a
 * hole brings one to would be missed, and the enemy named later than it could be, never sooner.
 */
const discPath = process.env['SONIC_UNLEASHED_DISC'];

const PLACED: Readonly<Record<string, { readonly object: string; readonly hole?: number }>> = {
    nightmare: { object: 'EvilEnemyNightmareR', hole: 0 },
    'deep-nightmare': { object: 'EvilEnemyNightmareD', hole: 1 },
    'little-rex': { object: 'EvilEnemyRecklessL', hole: 2 },
    'dark-fright': { object: 'EvilEnemySpooky', hole: 3 },
    'killer-bee': { object: 'EvilEnemyKillerBee', hole: 5 },
    'cure-master': { object: 'EvilEnemyMasterCure', hole: 15 },
    'power-master': { object: 'EvilEnemyMasterPower', hole: 16 },
    'fright-master': { object: 'EvilEnemyMasterSpooky', hole: 17 },
    'fire-master': { object: 'EvilEnemyMasterFire', hole: 18 },
    'lightning-master': { object: 'EvilEnemyMasterLightning', hole: 19 },
    'dark-bat': { object: 'EvilEnemyFloatNormal', hole: 21 },
    'dark-bat-sniper': { object: 'EvilEnemyFloatCannon', hole: 22 },
    'thunder-bat': { object: 'EvilEnemyFloatThunder', hole: 23 },
    titan: { object: 'EvilEnemyTitan' },
    'big-mother': { object: 'EvilEnemyBigMother' },
    interceptor: { object: 'eBigChaser' },
};

/* the text of the set files an act is played through: those on from its start, and its areas' (not
 * a mission's, nor a harder mode's) */
function setTexts(disc: SuDisc, stageName: string): string {
    const files = readSplitArchive(disc, `#${stageName}`);
    const stage = files.get('Stage.stg.xml');
    if (!stage) throw new Error(`${stageName}: no stage`);
    return readSetLayers(stage)
        .filter(l => l.active || /^area\d+_/.test(l.fileName))
        .map(l => latin1(files.get(l.fileName) ?? new Uint8Array()))
        .join('\n');
}

/* the stage whose clear flag names an enemy: a country's first act of that form, or Eggmanland's */
function stagesOf(form: SuEnemy['form']): Array<readonly [SuEnemyStage, string]> {
    const acts = form === 'day' ? SU_DAY_ACTS : SU_NIGHT_ACTS;
    const countries = SU_COUNTRIES.map(c => {
        const own = acts.find(a => a.place.name.endsWith(`(${c.place.name})`));
        if (!own) throw new Error(`no act for ${c.place.name}`);
        return [c.place.id as SuEnemyStage, own.stageName] as const;
    });
    return [...countries, ['eggmanland', 'Act_EggmanLand']];
}

/* reads and draws from a whole disc: room, not a budget */
describe.runIf(discPath)("the enemies on the player's disc", { timeout: 600_000 }, () => {
    const image = discPath ? openImage(discPath) : undefined;
    /* what the core's sandbox gives the extractor */
    beforeAll(() => useKernel(kernelFrom(fs.readFileSync(MODULE))));
    afterAll(() => useKernel(undefined));

    it('SU-37: are placed by the stages the pack says, and no other', () => {
        if (!image) throw new Error('no disc');
        const disc = openSuDisc(image);
        for (const form of ['day', 'night'] as const) {
            const placed = stagesOf(form).map(([stage, name]) => [stage, setTexts(disc, name)] as const);
            for (const enemy of SU_ENEMIES.filter(e => e.form === form)) {
                const { object, hole } = PLACED[enemy.id] ?? { object: '' };
                expect(object, enemy.id).not.toBe('');
                const found = placed.filter(([, text]) => text.includes(`<${object}>`) || (hole !== undefined && new RegExp(`<EnemyType>\\s*${hole}\\s*<`).test(text)));
                expect(found.map(([stage]) => stage).sort(), enemy.id).toEqual([...enemy.placedIn].sort());
            }
        }
    });

    it('SU-36: every picture of Ref is drawn from it, to one size', () => {
        if (!image) throw new Error('no disc');
        const extractor = suExtractor();
        const drawn = SU_STILL_ASSETS.flatMap(({ id }) => extractor.buildAsset(id, [image]));
        expect(drawn.length).toBeGreaterThan(SU_ENEMIES.length + SU_BOSSES.length);
        for (const o of drawn) {
            if (o.kind !== 'image') throw new Error(`${o.kind} among the pictures`);
            expect(o.width === STILL_WIDTH || o.height === STILL_HEIGHT, o.id).toBe(true);
        }
    });
});
