import type { Condition, ReferenceEntry, ReferenceSection } from '@mabelguide/sdk';
import { SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_FLAG_SET } from './flags.js';
import { SU_BACKSTORY, SU_BOSSES, SU_ENEMIES, SU_HOW_TO_PLAY, SU_PEOPLE, SU_STORY, type SuBoss, type SuEnemy, type SuEnemyStage, type SuStoryStage } from './manual-text.js';
import { SU_ICONS, suBossPicture, suEnemyPicture, suPersonPicture } from './icons.js';
import { SU_COUNTRIES } from './places.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play, the enemies and the bosses. The text is manual-text.ts; this file says when
 * each entry is safe to show, from the game's own flags (flags.ts): a country's part of the story,
 * and the people first met there, once the country opens on the globe; an enemy once a stage that
 * places it is cleared; a boss once it is beaten.
 */

const flag = (index: number): Condition => ({ bit: { set: SU_FLAG_SET, index, mask: 1 } });

/** The story's parts, in order: the eight countries, Eggmanland, then the last battle. */
export const SU_STORY_ORDER: readonly SuStoryStage[] = [
    'apotos',
    'spagonia',
    'mazuri',
    'holoska',
    'chun-nan',
    'shamar',
    'empire-city',
    'adabat',
    'eggmanland',
    'last-battle',
];

/* the story's countries, in SU_COUNTRY_FLAGS' order (the story's), by their place ids */
const COUNTRY_STAGES: ReadonlyArray<{ readonly stage: SuStoryStage; readonly open: number }> = Object.entries(
    SU_COUNTRY_FLAGS,
).map(([key, flags]) => {
    const country = SU_COUNTRIES.find(c => c.key === key);
    /* flags.ts names only places.ts's countries: another is a typo */
    if (!country) throw new Error(`sonic-unleashed: no country ${key}`);
    return { stage: storyStage(country.place.id), open: flags.open };
});

function storyStage(id: string): SuStoryStage {
    const stage = SU_STORY_ORDER.find(s => s === id);
    /* every country is a story stage: a miss is a typo */
    if (!stage) throw new Error(`sonic-unleashed: no story stage ${id}`);
    return stage;
}

/**
 * When each part of the story is safe to tell: Apotos from the start (the game begins there),
 * each other country once it opens on the globe, Eggmanland once it opens, and the last battle
 * once Eggmanland's boss is cleared (the fight that leads into it).
 */
export const SU_STORY_REACH: ReadonlyMap<SuStoryStage, Condition | undefined> = new Map<SuStoryStage, Condition | undefined>([
    ...COUNTRY_STAGES.map(c => [c.stage, c.stage === 'apotos' ? undefined : flag(c.open)] as const),
    ['eggmanland', flag(SU_EGGMANLAND_FLAGS.open)],
    ['last-battle', flag(SU_EGGMANLAND_FLAGS.boss)],
]);

function reachOf(stage: SuStoryStage): Condition | undefined {
    /* SU_STORY_REACH holds every stage (manual.test.ts): a miss is a bug */
    if (!SU_STORY_REACH.has(stage)) throw new Error(`sonic-unleashed: no reach for ${stage}`);
    return SU_STORY_REACH.get(stage);
}

const withReveal = (c: Condition | undefined) => (c ? { revealWhen: c } : {});

/* a country's stage by day or by night, or Eggmanland's (one stage, cleared once both its flags
 * are set: flags.ts) */
function clearedStage(stage: SuEnemyStage, form: 'day' | 'night'): Condition {
    if (stage === 'eggmanland') return { all: [flag(SU_EGGMANLAND_FLAGS.day), flag(SU_EGGMANLAND_FLAGS.night)] };
    const key = SU_COUNTRIES.find(c => c.place.id === stage)?.key;
    const flags = key === undefined ? undefined : SU_COUNTRY_FLAGS[key];
    /* every other stage is a country of flags.ts (manual.test.ts): a miss is a typo */
    if (!flags) throw new Error(`sonic-unleashed: no clear flags for ${stage}`);
    return flag(flags[form]);
}

/* A kind whose name holds another's (Deep Nightmare and Nightmare) is named with it, once a stage
 * that places both is cleared: a "?" for one would hide the other, whose name is in it, and naming
 * the plain one first would leave the other's row half told (the sdk's spoilerProblems). */
const sharesName = (a: SuEnemy, b: SuEnemy) => a.title.includes(b.title) || b.title.includes(a.title);

/**
 * When an enemy is named: once a stage that places it is cleared, since the game keeps no record of
 * the enemies met, and whoever has cleared the stage has been past it. The last battle names them
 * all, as it did before the stages were read.
 */
export function enemyReach(enemy: SuEnemy): Condition {
    const kin = SU_ENEMIES.filter(e => sharesName(e, enemy));
    const stages = enemy.placedIn.filter(stage => kin.every(e => e.placedIn.includes(stage)));
    return { any: [...stages.map(stage => clearedStage(stage, enemy.form)), flag(SU_EGGMANLAND_FLAGS.boss)] };
}

/*
 * A boss is named once the game sets its clear flag: no flag says a boss was reached, and who is
 * fought is the spoiler Missions keeps back ("<country>'s boss"). Below spoiler level 3 it is a
 * "?" until then, which the Reveal button opens for a player stuck in the fight.
 */
function bossFlag(stage: SuBoss['stage']): number {
    if (stage === 'eggmanland') return SU_EGGMANLAND_FLAGS.boss;
    const country = SU_COUNTRIES.find(c => c.place.id === stage);
    const boss = country ? SU_COUNTRY_FLAGS[country.key]?.boss : undefined;
    /* SU_BOSSES names only countries with a boss flag (manual.test.ts): a miss is a typo */
    if (boss === undefined) throw new Error(`sonic-unleashed: no boss flag for ${stage}`);
    return boss;
}

function bossWhere({ stage, form }: SuBoss): string {
    const place = stage === 'eggmanland' ? 'Eggmanland' : SU_COUNTRIES.find(c => c.place.id === stage)?.place.name;
    /* bossFlag has already found the country */
    if (place === undefined) throw new Error(`sonic-unleashed: no place ${stage}`);
    return form === 'day' ? `${place}, by day: Sonic fights it.` : `${place}, by night: the Werehog fights it.`;
}

/** When each boss is named: its own clear flag. */
export const bossReach = (b: SuBoss): Condition => flag(bossFlag(b.stage));

/* the disc's pictures (icons.ts) beside the entries they show: Sonic's and the Werehog's heads,
 * as the World Map's panel draws them by day and by night, and a medal by the entry that tells
 * of them */
const PERSON_PICTURES: ReadonlyMap<string, string> = new Map([
    ['sonic', SU_ICONS.sonic],
    /* stills of their models; Chip's is only in the story's scenes (README, Limitations) */
    ...['eggman', 'tails', 'professor-pickle', 'professor-pickles-assistant', 'amy'].map((id): [string, string] => [id, suPersonPicture(id)]),
]);
const HOW_TO_PICTURES: ReadonlyMap<string, string> = new Map([
    ['sonic', SU_ICONS.sonic],
    ['werehog', SU_ICONS.werehog],
    ['day-and-night', SU_ICONS.sunMedal],
]);

function pictureOf(pictures: ReadonlyMap<string, string>, id: string): { icon?: string } {
    const icon = pictures.get(id);
    /* an entry with no picture of its own */
    return icon === undefined ? {} : { icon };
}

export const SU_STORY_SECTION_ID = 'story_so_far';
export const storyEntryId = (stage: SuStoryStage) => `story_${stage}`;

/** The manual's sections, in the order a manual reads. */
export function manualSections(): ReferenceSection[] {
    const story: ReferenceEntry[] = SU_STORY_ORDER.map(stage => {
        const t = SU_STORY[stage];
        return { id: storyEntryId(stage), title: t.title, summary: t.summary, notes: [...t.notes], ...withReveal(reachOf(stage)) };
    });
    const people: ReferenceEntry[] = SU_PEOPLE.map(p => ({
        id: `person_${p.id}`,
        title: p.title,
        ...pictureOf(PERSON_PICTURES, p.id),
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(reachOf(p.metIn)),
    }));
    const enemies: ReferenceEntry[] = SU_ENEMIES.map(e => ({
        id: `enemy_${e.id}`,
        title: e.title,
        icon: suEnemyPicture(e.id),
        summary: e.summary,
        where: e.where,
        ...(e.notes ? { notes: [...e.notes] } : {}),
        revealWhen: enemyReach(e),
    }));
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SU_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        { id: SU_STORY_SECTION_ID, title: 'The Story So Far', intro: 'Each part opens as the story reaches it: a country once it opens on the globe, the last battle once you’ve beaten the boss before it.', entries: story },
        { id: 'people', title: 'Characters', entries: people },
        {
            id: 'how_to_play',
            title: 'How to Play',
            pad: 'xbox',
            entries: SU_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.pad ? { pad: h.pad } : {}),
                ...pictureOf(HOW_TO_PICTURES, h.id),
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
        { id: 'enemies', title: 'Enemies', intro: 'Each is named after you clear a stage it appears in, though a few wait for a later one. The game keeps no record of the enemies you meet.', entries: enemies },
        {
            id: 'bosses',
            title: 'Bosses',
            intro: 'Each is named once you have beaten it, as the game keeps no record of reaching one.',
            entries: SU_BOSSES.map(b => ({ id: `boss_${b.id}`, title: b.title, icon: suBossPicture(b.id), summary: b.summary, where: bossWhere(b), revealWhen: bossReach(b) })),
        },
    ];
}

export const SU_MANUAL: ReferenceSection[] = manualSections();
