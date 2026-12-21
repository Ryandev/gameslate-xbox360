import type { Condition, ReferenceEntry, ReferenceSection } from '@gameslate/sdk';
import { SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_FLAG_SET } from './flags.js';
import { SU_BACKSTORY, SU_ENEMIES, SU_HOW_TO_PLAY, SU_PEOPLE, SU_STORY, type SuStoryStage } from './manual-text.js';
import { SU_COUNTRIES } from './places.js';

/*
 * The Ref page read like a game's manual (the maintainer, 2026-12-21: "think of [the Ref page] a
 * little like the manuals that used to come with some games"): the backstory, the story so far,
 * the characters, how to play and the enemies. The text is manual-text.ts; this file says when
 * each entry is safe to show, from the game's own flags (flags.ts): a country's part of the story,
 * and the people and enemies first met there, once the country opens on the globe.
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

/*
 * The game keeps no record of the enemies met, and no source places their first appearance in
 * this version (the walkthroughs that do are the Wii's), so the names wait, below the Everything
 * level, for the last battle: by then every one has been met.
 */
export const SU_ENEMIES_REACH: Condition | undefined = reachOf('last-battle');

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
        summary: p.summary,
        where: p.where,
        ...(p.notes ? { notes: [...p.notes] } : {}),
        ...withReveal(reachOf(p.metIn)),
    }));
    const enemies: ReferenceEntry[] = SU_ENEMIES.map(e => ({
        id: `enemy_${e.id}`,
        title: e.title,
        summary: e.summary,
        where: e.where,
        ...(e.notes ? { notes: [...e.notes] } : {}),
        ...withReveal(SU_ENEMIES_REACH),
    }));
    return [
        {
            id: 'backstory',
            title: 'Backstory',
            entries: SU_BACKSTORY.map(b => ({ id: `backstory_${b.id}`, title: b.title, summary: b.summary, notes: [...b.notes] })),
        },
        { id: SU_STORY_SECTION_ID, title: 'The Story So Far', intro: 'Each part opens as the story reaches it: a country once it opens on the globe, the last battle once Eggmanland’s boss is beaten.', entries: story },
        { id: 'people', title: 'Characters', entries: people },
        {
            id: 'how_to_play',
            title: 'How to Play',
            entries: SU_HOW_TO_PLAY.map(h => ({
                id: `how_${h.id}`,
                title: h.title,
                ...(h.summary ? { summary: h.summary } : {}),
                ...(h.rows ? { rows: h.rows.map(r => ({ ...r })) } : {}),
                ...(h.notes ? { notes: [...h.notes] } : {}),
            })),
        },
        { id: 'enemies', title: 'Enemies', intro: 'Named once you reach the last battle, as the game keeps no record of the enemies you meet.', entries: enemies },
    ];
}

export const SU_MANUAL: ReferenceSection[] = manualSections();
