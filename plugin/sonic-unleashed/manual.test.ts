import {
    createEvaluationContext,
    evaluate,
    referenceFound,
    spoilerView,
    type Condition,
    type GameState,
    type ReferenceEntry,
} from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { SU_BOOL_FLAG_COUNT, SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_VISITED_WORLD_MAP_FLAG } from './flags.js';
import { SU_STORY_ORDER, SU_STORY_REACH, SU_STORY_SECTION_ID, storyEntryId } from './manual.js';
import { SU_ENEMIES, SU_HOW_TO_PLAY, SU_PEOPLE, type SuStoryStage } from './manual-text.js';
import { suPack } from './pack.js';
import { SU_COUNTRIES } from './places.js';

const cat = suPack.catalogue;
const section = (id: string) => {
    const s = cat.reference.find(x => x.id === id);
    if (!s) throw new Error(`no Ref section ${id}`);
    return s;
};
const story = section(SU_STORY_SECTION_ID).entries;

/* a save on the World Map with these flags set and every other flag clear */
const save = (set: readonly number[]): GameState => ({
    phase: 'menu',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'world-map',
    position: null,
    objectives: {},
    flags: {},
    flagSets: { flags: Array.from({ length: SU_BOOL_FLAG_COUNT }, (_, i) => (set.includes(i) ? 1 : 0)) },
});

const openOf = (placeId: string): number => {
    const key = SU_COUNTRIES.find(c => c.place.id === placeId)?.key;
    const flags = key === undefined ? undefined : SU_COUNTRY_FLAGS[key];
    if (!flags) throw new Error(`no country ${placeId}`);
    return flags.open;
};
const COUNTRY_IDS = Object.keys(SU_COUNTRY_FLAGS).map(key => {
    const c = SU_COUNTRIES.find(x => x.key === key);
    if (!c) throw new Error(`no country ${key}`);
    return c.place.id;
});

/* a save just out of Apotos: the World Map seen, Apotos open, nothing else */
const FRESH = save([SU_VISITED_WORLD_MAP_FLAG, openOf('apotos')]);

const reveal = (e: ReferenceEntry | undefined, s: GameState) => {
    if (!e) throw new Error('no entry');
    return e.revealWhen ? evaluate(e.revealWhen, s, createEvaluationContext(cat, s)) : 'met';
};
const views = (e: ReferenceEntry, s: GameState) => {
    const ctx = createEvaluationContext(cat, s);
    return (['found', 'left', 'all'] as const).map(level =>
        spoilerView(level, {
            found: referenceFound(e, s, ctx),
            safe: e.revealWhen ? evaluate(e.revealWhen, s, ctx) : undefined,
            kind: 'title',
        }),
    );
};

/* every text the Ref draws: section titles and intros, entries' titles, lines and rows */
const ALL_TEXT = cat.reference.flatMap(s => [
    s.title,
    s.intro ?? '',
    ...s.entries.flatMap(e => [e.title, e.summary ?? '', e.where ?? '', ...(e.notes ?? []), ...(e.rows ?? []).flatMap(r => [r.label, r.detail])]),
]);

const flag = (index: number): Condition => ({ bit: { set: 'flags', index, mask: 1 } });

describe("SU-18: Ref reads like the game's manual", () => {
    it('SU-18: ends in a manual’s order: backstory, story so far, characters, how to play, enemies', () =>
        expect(cat.reference.map(s => s.id)).toEqual(['backstory', 'story_so_far', 'people', 'how_to_play', 'enemies']));

    it('SU-18: leaves no TODO in any entry', () => expect(ALL_TEXT.filter(t => /TODO/.test(t))).toEqual([]));

    it('SU-18: gives every person and enemy a Where line and a one-line summary', () => {
        for (const e of [...section('people').entries, ...section('enemies').entries]) {
            expect(e.where, e.id).toBeTruthy();
            expect(e.summary, e.id).toMatch(/^[^\n]{1,80}$/);
        }
    });
});

describe('SU-19: the story so far opens country by country', () => {
    it("SU-19: tells the countries in the story's order (the Missions'), then Eggmanland and the last battle", () => {
        expect(SU_STORY_ORDER.slice(0, 8)).toEqual(COUNTRY_IDS);
        expect(story.map(e => e.id)).toEqual(SU_STORY_ORDER.map(storyEntryId));
    });

    it('SU-19: tells Apotos from the start, each other country once it opens, Eggmanland once it opens, the last battle once its boss is cleared', () => {
        expect(story.map(e => e.revealWhen)).toEqual([
            undefined,
            ...COUNTRY_IDS.slice(1).map(id => flag(openOf(id))),
            flag(SU_EGGMANLAND_FLAGS.open),
            flag(SU_EGGMANLAND_FLAGS.boss),
        ]);
    });

    it('SU-19: on a save just out of Apotos, draws Apotos at every level and the rest as "?" at level 2, at level 1 not at all', () => {
        const [first, ...rest] = story;
        if (!first) throw new Error('no story');
        expect(views(first, FRESH)).toEqual(['shown', 'shown', 'shown']);
        for (const e of rest) expect(views(e, FRESH), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it.each(COUNTRY_IDS.slice(1).map((id, i) => [id, i + 1] as const))(
        'SU-19: with %s just opened, its part opens and the next stays back',
        (_, k) => {
            const s = save([SU_VISITED_WORLD_MAP_FLAG, ...COUNTRY_IDS.slice(0, k + 1).map(openOf)]);
            expect(reveal(story[k], s)).toBe('met');
            expect(reveal(story[k + 1], s)).toBe('unmet');
        },
    );

    it('SU-19: tells the last battle only once Eggmanland’s boss is cleared, not when Eggmanland opens', () => {
        const all = [SU_VISITED_WORLD_MAP_FLAG, ...COUNTRY_IDS.map(openOf), SU_EGGMANLAND_FLAGS.open];
        expect(reveal(story.at(-1), save(all))).toBe('unmet');
        expect(reveal(story.at(-1), save([...all, SU_EGGMANLAND_FLAGS.boss]))).toBe('met');
    });

    it('SU-19: holds every part back while the flags are unread (the title)', () => {
        const title: GameState = { ...FRESH, phase: 'menu', locationId: 'title' };
        delete title.flagSets;
        for (const e of story.slice(1)) {
            expect(reveal(e, title), e.id).toBe('unknown');
            expect(views(e, title).slice(0, 2), e.id).not.toContain('shown');
        }
        for (const e of [...section('enemies').entries, ...section('people').entries.filter(p => p.revealWhen)])
            expect(views(e, title).slice(0, 2), e.id).not.toContain('shown');
    });
});

describe('SU-20: characters and enemies wait for the part they are first met in', () => {
    const reachOf = (stage: SuStoryStage) => SU_STORY_REACH.get(stage);

    it('SU-20: names each person with the reach of the part they are met in', () => {
        const people = section('people').entries;
        expect(people.map(e => e.id)).toEqual(SU_PEOPLE.map(p => `person_${p.id}`));
        SU_PEOPLE.forEach((p, i) => expect(people[i]?.revealWhen, p.id).toEqual(reachOf(p.metIn)));
    });

    /* the people the sources place after Apotos: kept back on a save just out of it */
    it('SU-20: keeps Tails, the professor, his assistant and Amy back until Spagonia opens', () => {
        expect(Object.fromEntries(SU_PEOPLE.map(p => [p.id, p.metIn]))).toEqual({
            sonic: 'apotos',
            chip: 'apotos',
            eggman: 'apotos',
            tails: 'spagonia',
            'professor-pickle': 'spagonia',
            'professor-pickles-assistant': 'spagonia',
            amy: 'spagonia',
        });
        for (const e of section('people').entries)
            expect(views(e, FRESH), e.id).toEqual(
                e.revealWhen ? ['withheld', 'masked', 'shown'] : ['shown', 'shown', 'shown'],
            );
    });

    it('SU-20: names the enemies only once the last battle is reached (no record of meeting them)', () => {
        const enemies = section('enemies').entries;
        expect(enemies.map(e => e.id)).toEqual(SU_ENEMIES.map(x => `enemy_${x.id}`));
        for (const e of enemies) expect(e.revealWhen, e.id).toEqual(flag(SU_EGGMANLAND_FLAGS.boss));
        const before = save([SU_VISITED_WORLD_MAP_FLAG, ...COUNTRY_IDS.map(openOf), SU_EGGMANLAND_FLAGS.open]);
        for (const e of enemies) expect(views(e, before), e.id).toEqual(['withheld', 'masked', 'shown']);
    });

    it('SU-20: names no boss, as Missions says only "<country>’s boss"', () => {
        const BOSSES = /Egg Beetle|Dark Moray|Egg Devil Ray|Dark Gaia Phoenix|Dark Guardian|Egg Lancer|Egg Dragoon|Perfect Dark Gaia/i;
        expect(ALL_TEXT.filter(t => BOSSES.test(t))).toEqual([]);
    });

    /* a twist may be told only in a part at or after the one it happens in: an entry's part is its
     * story stage, a person's or an enemy's the part they are met in, an always-shown entry none */
    const TWISTS: ReadonlyArray<{ word: RegExp; from: SuStoryStage }> = [
        { word: /Light Gaia/i, from: 'eggmanland' },
        { word: /Gaia Colossus|colossus/i, from: 'last-battle' },
        /* a person is named no earlier than the part they're met in */
        { word: /Tails/, from: 'spagonia' },
        { word: /Pickle|professor/i, from: 'spagonia' },
        { word: /Amy/, from: 'spagonia' },
    ];
    it.each(TWISTS.map(t => [String(t.word), t] as const))('SU-20: tells %s no earlier than its part', (_, t) => {
        const at = (stage: SuStoryStage | undefined) => (stage === undefined ? -1 : SU_STORY_ORDER.indexOf(stage));
        const parts: Array<{ id: string; stage: SuStoryStage | undefined; text: string }> = [
            ...cat.reference
                .filter(s => s.id === 'backstory' || s.id === 'how_to_play')
                .flatMap(s => s.entries.map(e => ({ id: e.id, stage: undefined, text: JSON.stringify(e) }))),
            ...SU_STORY_ORDER.map((stage, i) => ({ id: stage, stage, text: JSON.stringify(story[i]) })),
            ...SU_PEOPLE.map(p => ({ id: p.id, stage: p.metIn, text: JSON.stringify(p) })),
            ...SU_ENEMIES.map(x => ({ id: x.id, stage: 'last-battle' as const, text: JSON.stringify(x) })),
        ];
        expect(parts.filter(p => t.word.test(p.text) && at(p.stage) < at(t.from)).map(p => p.id)).toEqual([]);
    });
});

describe('SU-21: how to play names the Xbox 360’s buttons', () => {
    const howText = section('how_to_play').entries.flatMap(e => [
        e.title,
        e.summary ?? '',
        ...(e.notes ?? []),
        ...(e.rows ?? []).flatMap(r => [r.label, r.detail]),
    ]);

    it('SU-21: names no PlayStation button anywhere in How to Play', () =>
        expect(howText.filter(t => /Cross|Circle|Square|Triangle|\b[LR][123]\b|Select|\bPS\b/.test(t))).toEqual([]));

    /* SU-21 says "only those": the rows the three sources agree on, by day, by night and in menus
     * (README, Vitals ... & Reference); every other move stays out */
    it('SU-21: gives exactly the agreed rows, no more', () =>
        expect(SU_HOW_TO_PLAY.map(h => [h.id, h.rows?.map(r => `${r.label}: ${r.detail}`) ?? []])).toEqual([
            [
                'sonic',
                [
                    'Run: Left stick',
                    'Turn the camera: Right stick',
                    'Jump: A',
                    'Wall jump: A, running at a wall',
                    'Sonic Boost: X',
                    'Homing attack: X, in the air',
                    'Crouch, or slide on the run: B',
                    'Foot sweep: B, pressed again and again',
                    'Stomp: B, in the air',
                    'Drift: Hold B while steering left or right',
                ],
            ],
            [
                'werehog',
                [
                    'Walk: Left stick',
                    'Turn the camera: Right stick',
                    'Jump, and again in the air: A',
                    'Grab a ledge, pole or enemy: B',
                    'Circular attacks: X',
                ],
            ],
            ['menus', ['Choose: A']],
            ['day-and-night', []],
        ]));

    /* the buttons only the moves the sources don't agree on use (README, Limitations) */
    it('SU-21: names no button that only a left-out move uses', () =>
        expect(howText.filter(t => /\b(Y|LB|RB|LT|RT|Start)\b/.test(t))).toEqual([]));
});
