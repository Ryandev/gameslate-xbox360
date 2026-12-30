import { isValidAssetOutput } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { arArchive, xdvdfsImage } from '../fixtures/fake-disc.js';
import { animationFile, characterFiles, floats, skeletonFile } from '../fixtures/fake-model.js';
import { openSuDisc } from './disc.js';
import { type SuStill, buildStills, drawCharacter } from './ref-pictures.js';

const STILL: SuStill = { icon: 'su_enemy_board', archives: ['Board'], model: 'board', skeleton: 'bones', animation: 'wait', view: { turn: 0, above: 0 } };
const filesOf = (still: SuStill, more: Record<string, Uint8Array> = {}) => new Map(Object.entries({ ...characterFiles(still), ...more }));

/* This file draws whole pictures: room, not a budget. */
describe("a character's picture (SU-36)", { timeout: 60_000 }, () => {
    it('is an icon the app takes, of the model in its own colours', () => {
        const output = drawCharacter(filesOf(STILL), STILL);
        expect(isValidAssetOutput(output)).toBe(true);
        expect(output).toMatchObject({ kind: 'image', id: 'su_enemy_board', purpose: 'icon', width: 412, height: 206 });
        const middle = output.kind === 'image' ? [...output.pixels.subarray((103 * 412 + 206) * 4, (103 * 412 + 206) * 4 + 4)] : [];
        expect(middle.map(v => v > 0)).toEqual([true, false, false, true]);
    });

    it("takes a borrowed animation's turns and not its lengths", () => {
        /* the animation moves the one bone off its rest: the model goes with it, unless it's borrowed */
        const two = { 'bones.skl.hkx': skeletonFile([{ name: 'Root' }]), 'wait.anm.hkx': animationFile([{ name: 'Root', masks: [1 << 2, 0, 0, 0x01], data: floats(0.5) }]) };
        const own = drawCharacter(filesOf(STILL, two), STILL);
        const borrowed = drawCharacter(filesOf(STILL, two), { ...STILL, borrowed: true });
        expect([own, borrowed].map(o => (o.kind === 'image' ? o.width / o.height : 0))).toEqual([expect.closeTo(1, 1), expect.closeTo(2, 1)]);
    });

    it('says which file its archives lack', () => {
        const files = filesOf(STILL);
        files.delete('wait.anm.hkx');
        expect(() => drawCharacter(files, { ...STILL, archives: ['Board', 'Town'] })).toThrow('su_enemy_board: no wait.anm.hkx in Board or Town');
    });

    it('takes a character from every archive it names, each read once while its neighbours need it', () => {
        const files = Object.entries(characterFiles(STILL));
        const image = xdvdfsImage({ 'Board.ar.00': arArchive(Object.fromEntries(files.slice(0, 3))), 'Town.ar.00': arArchive(Object.fromEntries(files.slice(3))) });
        const disc = openSuDisc(image);
        const read: string[] = [];
        const counted = { ...disc, read: (file: Parameters<typeof disc.read>[0]) => (read.push(file.path), disc.read(file)) };
        const still = { ...STILL, archives: ['Board', 'Town'] };
        expect(buildStills(counted, [still, { ...still, icon: 'su_enemy_other' }]).map(o => o.kind === 'image' && o.id)).toEqual(['su_enemy_board', 'su_enemy_other']);
        expect(read).toEqual(['Board.ar.00', 'Town.ar.00']);
    });
});
