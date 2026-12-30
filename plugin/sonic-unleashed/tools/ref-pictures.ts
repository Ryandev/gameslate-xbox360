/*
 * Ref's pictures of the enemies, the bosses and the people the story meets. The disc holds no
 * picture of them (its loose textures are hints, items and loading screens), so each is a still of
 * its own model (tools/still.ts), standing as its own animation begins, drawn on the player's PC
 * and never committed (data-licensing.md). The names here are the disc's files', read off its
 * archives; each picture was looked at beside the entry it goes with (README, Verification).
 */
import type { AssetOutput } from '@mabelguide/sdk';
import { suBossPicture, suEnemyPicture, suPersonPicture } from '../icons.js';
import { readDds } from './dds.js';
import { type SuDisc, readSplitArchive } from './disc.js';
import { readMaterial, readModel } from './model.js';
import { boneMatrices, keepLengths, nodeMoves, readFirstPose, readSkeleton } from './pose.js';
import { type View, drawStill } from './still.js';

/** A character's picture: what it's drawn from, and from where. */
export interface SuStill {
    readonly icon: string;
    /** the archives its files are in (the townspeople's eyes and teeth are in one of their own) */
    readonly archives: readonly string[];
    readonly model: string;
    readonly skeleton: string;
    readonly animation: string;
    /** the animation is another body's: only its turns are taken, not its bones' lengths */
    readonly borrowed?: true;
    readonly view: View;
}

/* three-quarters on, a little from above */
const FRONT: View = { turn: -30, above: 8 };
/* the flat, wide machines, seen from higher */
const OVER: View = { turn: -35, above: 20 };

const enemy = (id: string, archive: string, [model, skeleton, animation]: readonly [string, string, string]): SuStill => ({
    icon: suEnemyPicture(id),
    archives: [archive],
    model: `em_dark_${model}_hi`,
    skeleton: `em_dark_${skeleton}`,
    animation,
    view: FRONT,
});
const boss = (id: string, archive: string, [model, skeleton, animation]: readonly [string, string, string], view: View = FRONT): SuStill => ({
    icon: suBossPicture(id),
    archives: [archive],
    model: `em_boss_${model}`,
    skeleton: `em_boss_${skeleton}`,
    animation,
    view,
});

export const SU_ENEMY_STILLS: readonly SuStill[] = [
    enemy('nightmare', 'EvilEnemyNightmareR', ['nmar', 'nmag_hi', 'nmag_wait_l']),
    enemy('deep-nightmare', 'EvilEnemyNightmareR', ['nmag', 'nmag_hi', 'nmag_wait_l']),
    enemy('dark-fright', 'EvilEnemySpooky', ['spky', 'spky_hi_sega', 'spky_wait_l']),
    enemy('killer-bee', 'EvilEnemyKillerBee', ['kbee', 'kbee_hi', 'kbee_wait_l']),
    enemy('dark-bat', 'EvilEnemyFloat', ['dflt', 'dfcn_hi', 'dfcn_wait_l']),
    enemy('dark-bat-sniper', 'EvilEnemyFloat', ['dfcn', 'dfcn_hi', 'dfcn_wait_l']),
    enemy('thunder-bat', 'EvilEnemyFloat', ['dfth', 'dfcn_hi', 'dfcn_wait_l']),
    enemy('cure-master', 'EvilEnemyMaster', ['mstc', 'mstc_hi', 'mstc_wait_l']),
    enemy('power-master', 'EvilEnemyMaster', ['mstp', 'mstc_hi', 'mstc_wait_l']),
    enemy('fright-master', 'EvilEnemyMaster', ['msts', 'mstc_hi', 'mstc_wait_l']),
    enemy('fire-master', 'EvilEnemyMaster', ['mstf', 'mstc_hi', 'mstc_wait_l']),
    enemy('lightning-master', 'EvilEnemyMaster', ['mstl', 'mstc_hi', 'mstc_wait_l']),
    enemy('little-rex', 'EvilEnemyReckless', ['recl', 'recl_hi', 'recl_wait_l']),
    enemy('titan', 'EvilEnemyTitan', ['titn', 'titn_hi', 'titn_wait_l']),
    enemy('big-mother', 'EvilEnemyBigMother', ['recb', 'recb_hi', 'recb_wait_l']),
    {
        icon: suEnemyPicture('interceptor'),
        archives: ['SonicEnemyEBigChaser'],
        model: 'em_eday_chsb_hi',
        skeleton: 'em_eday_chsb_hi',
        animation: 'chsb_chase',
        view: { turn: -20, above: 8 },
    },
];

export const SU_BOSS_STILLS: readonly SuStill[] = [
    boss('egg-devil-ray', 'BossEggRayBird', ['euc1', 'euc1_01', 'eu_boss_wait_l'], { turn: -45, above: 5 }),
    boss('egg-beetle', 'BossEggBeetle', ['afr', 'afr', 'afr_boss_wait_l'], OVER),
    boss('dark-moray', 'BossDarkGaiaMoray', ['snwb', 'snwb', 'snw_boss_wait_l']),
    boss('dark-gaia-phoenix', 'BossPhoenix', ['chn_noglare', 'chn', 'chn_boss_wait_l_A'], { turn: -80, above: 15 }),
    boss('dark-guardian', 'BossPetra', ['ptr', 'ptr', 'ptra_wait_l'], { turn: -15, above: 8 }),
    boss('egg-lancer', 'BossEggLancer', ['sea1', 'afr', 'afr_boss_wait_l'], OVER),
    boss('egg-dragoon', 'BossEggDragoon', ['egb', 'egb_body', 'egb_wait_l'], { turn: -25, above: 8 }),
];

const SPAGONIA = 'Town_EuropeanCity_Common';
const TOWNSPEOPLE = 'Town_Common';
export const SU_PERSON_STILLS: readonly SuStill[] = [
    { icon: suPersonPicture('tails'), archives: [SPAGONIA], model: 'TailsRoot', skeleton: 'TailsRoot', animation: 'tails_idle', view: FRONT },
    { icon: suPersonPicture('amy'), archives: [SPAGONIA], model: 'AmyRoot', skeleton: 'AmyRoot', animation: 'amy_idleA', view: FRONT },
    {
        icon: suPersonPicture('professor-pickles-assistant'),
        archives: [SPAGONIA, TOWNSPEOPLE],
        model: 'npc_assist_hi',
        skeleton: 'npc_assist_hi@LT',
        animation: 'mob_manA_idle01L',
        borrowed: true,
        view: FRONT,
    },
    {
        icon: suPersonPicture('professor-pickle'),
        archives: ['Town_EULabo_Common', TOWNSPEOPLE],
        model: 'npc_professor_hi',
        skeleton: 'npc_professor_hi@LT',
        animation: 'npc_professor_idle01L',
        view: FRONT,
    },
    {
        icon: suPersonPicture('eggman'),
        archives: ['BossEggBeetle'],
        model: 'chr_eggman_boss',
        skeleton: 'chr_eggman_boss',
        animation: 'eggman_afr_boss_wait',
        borrowed: true,
        view: FRONT,
    },
];

type Files = ReadonlyMap<string, Uint8Array>;

/** One character's picture, from the files of its archives. */
export function drawCharacter(files: Files, still: SuStill): AssetOutput {
    const { icon, model, skeleton, animation } = still;
    const open = (name: string): Uint8Array => {
        const bytes = files.get(name);
        if (!bytes) throw new Error(`${icon}: no ${name} in ${still.archives.join(' or ')}`);
        return bytes;
    };
    const body = readModel(open(`${model}.model`), model);
    const bones = readSkeleton(open(`${skeleton}.skl.hkx`), skeleton);
    const pose = readFirstPose(open(`${animation}.anm.hkx`), animation);
    const moves = nodeMoves(body, boneMatrices(bones, still.borrowed ? keepLengths(bones, pose) : pose));
    const picture = drawStill({ meshes: body.meshes, moves }, { material: name => readMaterial(files, name), picture: name => readDds(open(name), name) }, still.view);
    return { kind: 'image', id: icon, purpose: 'icon', encoding: { format: 'webp', lossless: true }, width: picture.width, height: picture.height, pixels: picture.pixels };
}

/** The pictures of a list, each archive read once while the pictures next to each other need it. */
export function buildStills(disc: SuDisc, stills: readonly SuStill[]): AssetOutput[] {
    let held = new Map<string, Files>();
    return stills.map(still => {
        held = new Map(still.archives.map(name => [name, held.get(name) ?? readSplitArchive(disc, name)]));
        return drawCharacter(new Map([...held.values()].flatMap(files => [...files])), still);
    });
}
