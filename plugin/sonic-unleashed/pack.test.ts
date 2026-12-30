import fs from 'node:fs';
import { iconUse, isPinCollected, packToData, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { SU_ICONS } from './icons.js';
import { describeState, suPack } from './pack.js';
import { SU_STAGES_SEEN } from './places.js';

const state = (over: Partial<GameState>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'spagonia',
    position: null,
    objectives: {},
    flags: {},
    ...over,
});

it("SU-14: the pack's own rules tick the medal pins a state holds", () => {
    const act = state({ locationId: 'rooftop-run', flagSets: { medals: [0b10, 0, 0, 0, 0b1, 0, 0, 0] } });
    const ticked = ['sun-medal-0', 'sun-medal-1', 'moon-medal-0', 'moon-medal-1'].filter(id => isPinCollected({ id, label: id }, suPack.catalogue.pinRules, act));
    expect(ticked).toEqual(['sun-medal-1', 'moon-medal-0']);
});

describe('describeState', () => {
    it.each([
        [
            'a town, with everything',
            { variant: 'night', counters: { lives: 6, rings: 7919 } },
            ['At Spagonia', 'Playing as the Werehog (night)', '6 lives', '7919 rings held'],
        ],
        [
            'an action stage, with the lives',
            { locationId: 'rooftop-run', variant: 'day', counters: { lives: 5 } },
            ['At Rooftop Run (Spagonia)', 'Playing as Sonic (day)', '5 lives'],
        ],
        [
            "an action stage's own counts (SU-29)",
            { locationId: 'rooftop-run', variant: 'day', counters: { lives: 5, 'act-rings': 47, 'act-score': 1545, 'act-time': 83_950 } },
            ['At Rooftop Run (Spagonia)', 'Playing as Sonic (day)', '5 lives', '47 rings in this stage', 'Score 1545', '83 seconds into the stage'],
        ],
        ['the World Map', { phase: 'menu' as const, locationId: 'world-map' }, ['At World Map']],
        ['the title', { phase: 'menu' as const, locationId: 'title' }, ['At Title']],
        ['an unnamed stage', { locationId: 'elsewhere', counters: { rings: 0 } }, ['At A town or stage not named yet', '0 rings held']],
        [
            'the medals collected (SU-15)',
            { phase: 'menu' as const, locationId: 'world-map', counters: { 'sun-medals': 34, 'moon-medals': 40 } },
            ['At World Map', '34 Sun Medals collected', '40 Moon Medals collected'],
        ],
        [
            "the medals' levels and the Status page's (SU-30, SU-31)",
            {
                phase: 'menu' as const,
                locationId: 'world-map',
                counters: { 'sun-medals': 124, 'moon-medals': 117, 'sun-level': 7, 'moon-level': 6, 'level-combat': 10, 'level-strength': 5, 'level-speed': 6, experience: 24 },
            },
            [
                'At World Map',
                '124 Sun Medals collected (level 7)',
                '117 Moon Medals collected (level 6)',
                "Sonic's levels: Speed 6",
                "The Werehog's levels: Combat 10, Strength 5",
                '24 EXP to spend on levels',
            ],
        ],
        [
            "a country's medals (SU-16)",
            {
                phase: 'menu' as const,
                locationId: 'world-map',
                counters: { 'sun-medals-spagonia': 6, 'moon-medals-spagonia': 10 },
                flagSets: { flags: Array.from({ length: 547 }, (_, i) => (i === 63 ? 1 : 0)) },
            },
            ['At World Map', 'In Spagonia: 6 Sun Medals and 10 Moon Medals collected'],
        ],
        [
            "no country's medals before it opens (SU-16)",
            {
                phase: 'menu' as const,
                locationId: 'world-map',
                counters: { 'sun-medals-spagonia': 0, 'moon-medals-spagonia': 0, 'sun-medals-holoska': 2, 'moon-medals-holoska': 1 },
                flagSets: { flags: Array.from({ length: 547 }, (_, i) => (i === 63 ? 1 : 0)) },
            },
            ['At World Map', 'In Spagonia: 0 Sun Medals and 0 Moon Medals collected'],
        ],
    ])('tells the AI %s', (_, over, lines) => {
        expect(describeState(state(over))).toEqual(lines);
    });

    it.each([
        ['a place it has no name for', { locationId: 'nowhere' }, /no place nowhere/],
        ['a form it has no name for', { variant: 'dusk' }, /no form dusk/],
    ])('says %s, rather than leave it out', (_, over, why) => {
        expect(() => describeState(state(over))).toThrow(why);
    });
});

describe('suPack', () => {
    it('names every counter the source keeps', () => {
        expect(suPack.catalogue.counters.map(c => c.id)).toEqual([
            'lives',
            'rings',
            'act-rings',
            'act-score',
            'act-time',
            'countries-open',
            'towns-visited',
            'sun-medals',
            'moon-medals',
            'sun-level',
            'moon-level',
            'sun-medals-apotos',
            'moon-medals-apotos',
            'sun-medals-mazuri',
            'moon-medals-mazuri',
            'sun-medals-spagonia',
            'moon-medals-spagonia',
            'sun-medals-chun-nan',
            'moon-medals-chun-nan',
            'sun-medals-holoska',
            'moon-medals-holoska',
            'sun-medals-shamar',
            'moon-medals-shamar',
            'level-combat',
            'level-strength',
            'level-life',
            'level-unleash',
            'level-shield',
            'level-speed',
            'level-ring-energy',
            'experience',
        ]);
    });

    it('SU-29: names an act\'s own counts apart from the save\'s, its time as a time', () => {
        const counters = suPack.catalogue.counters.filter(c => c.id.startsWith('act-'));
        expect(counters.map(c => [c.label, c.format])).toEqual([
            ['Rings in this stage', undefined],
            ['Score', undefined],
            ['Time', 'duration'],
        ]);
    });

    it("SU-16: keeps each country's medal counts back, below spoiler level 3, until it opens on the globe", () => {
        const opens: Record<string, number> = { apotos: 61, spagonia: 63, 'chun-nan': 60, holoska: 66, mazuri: 59, shamar: 62 };
        const country = suPack.catalogue.counters.filter(c => /^(sun|moon)-medals-/.test(c.id));
        expect(country).toHaveLength(12);
        for (const c of country) {
            const place = c.id.replace(/^(sun|moon)-medals-/, '');
            expect(c.revealWhen, c.id).toEqual({ bit: { set: 'flags', index: opens[place], mask: 1 } });
        }
        expect(country.map(c => c.label).slice(0, 2)).toEqual(['Apotos: Sun Medals', 'Apotos: Moon Medals']);
    });

    it("SU-02: shows the save's values together, only where they're read", () => {
        expect(suPack.catalogue.inventoryLayouts).toEqual([
            expect.objectContaining({ counters: ['lives', 'rings'], hideMissing: true }),
            expect.objectContaining({ title: 'This stage', counters: ['act-rings', 'act-score', 'act-time'], hideMissing: true }),
            expect.objectContaining({ counters: ['countries-open', 'towns-visited'], hideMissing: true }),
            expect.objectContaining({ title: 'Medals', counters: ['sun-medals', 'sun-level', 'moon-medals', 'moon-level'], hideMissing: true }),
            expect.objectContaining({ title: 'Medals by country', counters: expect.arrayContaining(['sun-medals-spagonia']), hideMissing: true }),
            expect.objectContaining({
                title: 'Levels',
                counters: ['level-combat', 'level-strength', 'level-life', 'level-unleash', 'level-shield', 'level-speed', 'level-ring-energy', 'experience'],
                hideMissing: true,
            }),
        ]);
    });

    it('SU-31: names each level by whose it is, as the Status page keeps the two apart', () => {
        const labels = new Map(suPack.catalogue.counters.map(c => [c.id, c.label]));
        expect([...labels].filter(([id]) => id.startsWith('level-') || id === 'experience')).toEqual([
            ['level-combat', 'Werehog: Combat'],
            ['level-strength', 'Werehog: Strength'],
            ['level-life', 'Werehog: Life'],
            ['level-unleash', 'Werehog: Unleash'],
            ['level-shield', 'Werehog: Shield'],
            ['level-speed', 'Sonic: Speed'],
            ['level-ring-energy', 'Sonic: Ring Energy'],
            ['experience', 'EXP to spend'],
        ]);
        expect([labels.get('sun-level'), labels.get('moon-level')]).toEqual(['Sun Medal level', 'Moon Medal level']);
    });

    it('SU-25: the Items tab draws the World Map panel\'s pictures: Sonic\'s head by the lives, a ring by the rings, each medal by its counts', () => {
        const use = iconUse(packToData(suPack));
        expect(use.counters).toEqual({
            lives: 'su_sonic',
            rings: 'su_ring',
            'act-rings': 'su_ring',
            'sun-medals': 'su_sun_medal',
            'moon-medals': 'su_moon_medal',
            'sun-level': 'su_sun_medal',
            'moon-level': 'su_moon_medal',
            ...Object.fromEntries(['combat', 'strength', 'life', 'unleash', 'shield'].map(l => [`level-${l}`, 'su_werehog'])),
            'level-speed': 'su_sonic',
            'level-ring-energy': 'su_sonic',
            ...Object.fromEntries(
                ['apotos', 'mazuri', 'spagonia', 'chun-nan', 'holoska', 'shamar'].flatMap(c => [
                    [`sun-medals-${c}`, 'su_sun_medal'],
                    [`moon-medals-${c}`, 'su_moon_medal'],
                ]),
            ),
        });
        expect(use.tabs).toEqual({ inventory: 'su_ring', missions: 'su_sun_medal', reference: 'su_sonic' });
    });

    it('SU-26: Ref draws Sonic\'s head by Sonic, the Werehog\'s by the night\'s moves, a Sun Medal by the medals\' entry', () => {
        /* the stills of people, enemies and bosses are SU-36's (manual.test.ts) */
        const hud = new Set<string>(Object.values(SU_ICONS));
        expect(Object.fromEntries(Object.entries(iconUse(packToData(suPack)).referenceEntries).filter(([, icon]) => hud.has(icon)))).toEqual({
            'people/person_sonic': 'su_sonic',
            'how_to_play/how_sonic': 'su_sonic',
            'how_to_play/how_werehog': 'su_werehog',
            'how_to_play/how_day-and-night': 'su_sun_medal',
        });
    });
});

describe('the README', () => {
    it('SU-05, SU-06: its Caveats, before Limitations and pointing to it, name each gap a player meets', () => {
        const readme = fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8');
        const start = readme.indexOf('\n## Caveats\n');
        const end = readme.indexOf('\n## Limitations\n');
        expect(start).toBeGreaterThan(0);
        expect(end).toBeGreaterThan(start);
        const caveats = readme.slice(start, end);
        expect(caveats).toContain('](#limitations)');
        const items = caveats.split('\n- ').slice(1);
        const item = (topic: RegExp) => {
            const found = items.filter(i => topic.test(i));
            expect(found, String(topic)).toHaveLength(1);
            return found[0] ?? '';
        };
        /* SU-25, SU-26: the pictures are built by the cog, and no one has seen them in the app */
        expect(item(/^\*\*Pictures need the cog's build \(untested in the app\)/)).toMatch(/"Pictures: Sonic, the Werehog, rings and\s+medals"/);
        /* SU-29: the acts no run has read the counts in */
        expect(item(/^\*\*This stage's rings, score and time \(untested past Rooftop Run\)/)).toMatch(/first day and night acts only/);
        /* SU-06: the places no run has shown are "(untested)", the seen ones (SU_STAGES_SEEN) named */
        expect([...SU_STAGES_SEEN]).toEqual([
            'Town_EuropeanCity',
            'Town_EuropeanCity_Night',
            'ActD_EU',
            'ActN_EUEvil',
            'Town_Snow_Night',
            'Town_Mykonos',
            'Town_China_Night',
            'Town_PetraCapital',
            'Town_PetraCapital_Night',
            'Town_Africa',
        ]);
        expect(item(/^\*\*Places beyond six towns and Rooftop Run's first acts \(untested\)/)).toMatch(/Apotos's by day, Chun-nan's by night, Shamar's by day and night/);
        expect(item(/^\*\*The title's Continue menu/)).toMatch(/World Map/);
        expect(item(/^\*\*Back to the title from the World Map/)).toMatch(/\(untested\)/);
        /* SU-09, SU-10: the map's gaps */
        /* SU-14: the pins tick everywhere from the record the game names, seen in some places only */
        expect(item(/^\*\*Medal pins' ticks \(untested in Mazuri/)).toMatch(/Rooftop Run's first acts, by day and by night/);
        expect(item(/^\*\*The other three towns' maps \(untested\)/)).toMatch(/moved onto a medal in Apotos, Chun-nan\s+and Shamar/);
        /* SU-12, SU-13: the flags matched the screens on two saves, but no run saw one change */
        expect(item(/^\*\*Stage clears, countries and towns \(untested in play\)/)).toMatch(/two saves/);
        /* SU-23, SU-28: the day acts' maps are drawn from the disc, one stretch of one held against the screen (run maplive-mlsu1), the arrow checked in two stages */
        expect(item(/^\*\*Day acts' maps \(untested\)/)).toMatch(/arrow is read in every\s+act by the towns' chain, checked against the screen in Rooftop Run's first day and night acts and at the\s+start of Windmill Isle's first only/);
        /* SU-27: the night acts' too, two of them starting at their guide path */
        expect(item(/^\*\*Night acts' maps \(untested\)/)).toMatch(/guide path's first point/);
        /* SU-38: the pictures, not yet seen beside the game */
        expect(item(/^\*\*Drawn maps \(untested in play\)/)).toMatch(/not beside the game/);
        expect(items.filter(i => /\(untested/.test(i))).toHaveLength(10);
        expect(items).toHaveLength(11);
    });
});
