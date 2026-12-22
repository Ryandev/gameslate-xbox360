import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { findStage, SU_DAY_ACTS, SU_NIGHT_ACTS, SU_PLACES, SU_STAGE_NAMES, SU_STAGES_SEEN } from './places.js';

const registry = z
    .object({
        gameId: z.literal('sonic-unleashed'),
        locations: z.record(z.object({ name: z.string() })),
    })
    .parse(
        JSON.parse(
            fs.readFileSync(
                new URL('../registry/games/sonic-unleashed/manifest.json', import.meta.url),
                'utf8',
            ),
        ),
    );

describe('places', () => {
    it('SU-02: the registry lists exactly the places the pack reports, with their names', () =>
        expect(registry.locations).toEqual(
            Object.fromEntries([...SU_PLACES.values()].map(p => [p.id, { name: p.name }])),
        ));

    it('SU-02: names the stage names runs have shown, and not a name it does not list', () => {
        expect(findStage('Town_EuropeanCity_Night')).toEqual({
            place: { id: 'spagonia', name: 'Spagonia' },
            form: 'night',
            kind: 'town',
        });
        expect(findStage('Town_EuropeanCity')).toEqual({
            place: { id: 'spagonia', name: 'Spagonia' },
            form: 'day',
            kind: 'town',
        });
        expect(findStage('ActD_EU')).toEqual({
            place: { id: 'rooftop-run', name: 'Rooftop Run (Spagonia)' },
            form: 'day',
            kind: 'action',
        });
        expect(findStage('ActN_EUEvil')).toEqual({
            place: { id: 'rooftop-run-night', name: 'Rooftop Run by night (Spagonia)' },
            form: 'night',
            kind: 'action',
        });
        expect(findStage('Town_Nowhere')).toBeUndefined();
    });

    it.each([
        ['Town_Mykonos', 'apotos', 'Apotos', 'day', 'town'],
        ['Town_SouthEastAsia_Night', 'adabat', 'Adabat', 'night', 'town'],
        ['Town_PetraCapital', 'shamar', 'Shamar', 'day', 'town'],
        ['Town_NYCityETF_Night', 'empire-city-entrance', 'Empire City Entrance', 'night', 'other'],
        ['Town_EULabo', 'spagonia-lab', 'Spagonia lab', 'day', 'other'],
        ['ActD_MykonosAct1', 'windmill-isle', 'Windmill Isle (Apotos)', 'day', 'action'],
        ['ActN_MykonosEvil', 'windmill-isle-night', 'Windmill Isle by night (Apotos)', 'night', 'action'],
        ['ActD_SubMykonos_01', 'windmill-isle-day-act-3', 'Windmill Isle, day act 3 (Apotos)', 'day', 'action'],
        ['ActN_SubSnow_02', 'cool-edge-night-act-3', 'Cool Edge, night act 3 (Holoska)', 'night', 'action'],
        ['ActD_SubEU_05', 'rooftop-run-day-act-1-2', 'Rooftop Run, day act 1-2 (Spagonia)', 'day', 'action'],
        ['ActD_Beach', 'jungle-joyride', 'Jungle Joyride (Adabat)', 'day', 'action'],
        ['ActD_Mission_China', 'chun-nan-mission', 'A mission in Chun-nan', 'day', 'other'],
        ['ActN_MissionEU_02', 'spagonia-mission', 'A mission in Spagonia', 'night', 'other'],
    ] as const)('SU-06: names %s from the stage-name table', (stage, id, name, form, kind) => {
        expect(findStage(stage)).toEqual({ place: { id, name }, form, kind });
    });

    it('SU-06: names every boss alike, with no form, so the name gives no one away', () => {
        for (const stage of ['BossEggBeetle', 'BossFinalDarkGaia', 'BossDarkGaia1_2Run'])
            expect(findStage(stage)).toEqual({ place: { id: 'boss', name: 'A boss' }, kind: 'other' });
    });

    it.each([
        ['ExStageTails2', 'tornado-defense', 'Tornado Defense'],
        ['Town_EggManBase', 'eggmanland-town', 'Eggmanland town'],
    ])('SU-06: gives %s no form, as its name says neither day nor night', (stage, id, name) => {
        expect(findStage(stage)).toEqual({ place: { id, name }, kind: 'other' });
    });

    it("SU-06: Eggmanland's stage has no one form (both play it)", () => {
        expect(findStage('Act_EggmanLand')).toEqual({
            place: { id: 'eggmanland', name: 'Eggmanland' },
            kind: 'action',
        });
    });

    it('SU-06: every country has its town and entrance by day and night, and its first act both ways', () => {
        const towns = ['Mykonos', 'Africa', 'EuropeanCity', 'China', 'Snow', 'PetraCapital', 'NYCity', 'SouthEastAsia'];
        for (const town of towns)
            for (const suffix of ['', '_Night', 'ETF', 'ETF_Night'])
                expect(findStage(`Town_${town}${suffix}`), town + suffix).toMatchObject({
                    form: suffix.endsWith('_Night') ? 'night' : 'day',
                    kind: suffix.startsWith('ETF') ? 'other' : 'town',
                });
        for (const region of ['Mykonos', 'Africa', 'EU', 'China', 'Snow', 'Petra', 'NY', 'Beach'])
            expect(findStage(`ActN_${region}Evil`)?.kind, region).toBe('action');
    });

    it('SU-06: every listed stage has the form and kind its name says', () => {
        for (const stage of SU_STAGE_NAMES) {
            const found = findStage(stage);
            const form = /^ActN_|_Night$/.test(stage) ? 'night' : /^(ActD_|Town_(?!EggManBase))/.test(stage) ? 'day' : undefined;
            const kind = /^Town_(Mykonos|Africa|EuropeanCity|China|Snow|PetraCapital|NYCity|SouthEastAsia)(_Night)?$/.test(stage)
                ? 'town'
                : /^Act(D|N)?_(?!Mission)/.test(stage)
                  ? 'action'
                  : 'other';
            expect(found?.form, stage).toBe(form);
            expect(found?.kind, stage).toBe(kind);
        }
    });

    it('SU-06: a place id names one place: no two names share an id', () => {
        const names = new Map<string, string>();
        for (const stage of SU_STAGE_NAMES) {
            const place = findStage(stage)?.place;
            if (!place) throw new Error(stage);
            expect(names.get(place.id) ?? place.name, stage).toBe(place.name);
            names.set(place.id, place.name);
        }
    });

    it("SU-24: a day act's place is that act's alone, so its map never shows at night or in another act", () => {
        const placeStages = new Map<string, string[]>();
        for (const stage of SU_STAGE_NAMES) {
            const id = findStage(stage)?.place.id ?? '';
            placeStages.set(id, [...(placeStages.get(id) ?? []), stage]);
        }
        expect(SU_DAY_ACTS).toHaveLength(SU_STAGE_NAMES.filter(n => /^ActD_(?!Mission)/.test(n)).length);
        for (const act of SU_DAY_ACTS) {
            expect(findStage(act.stageName)?.place).toEqual(act.place);
            expect(placeStages.get(act.place.id), act.stageName).toEqual([act.stageName]);
        }
    });

    it("SU-27: a night act's place is that act's alone, apart from every day act's", () => {
        const placeStages = new Map<string, string[]>();
        for (const stage of SU_STAGE_NAMES) {
            const id = findStage(stage)?.place.id ?? '';
            placeStages.set(id, [...(placeStages.get(id) ?? []), stage]);
        }
        expect(SU_NIGHT_ACTS).toHaveLength(SU_STAGE_NAMES.filter(n => /^ActN_(?!Mission)/.test(n)).length);
        for (const act of SU_NIGHT_ACTS) {
            expect(act.form).toBe('night');
            expect(findStage(act.stageName)?.place).toEqual(act.place);
            expect(placeStages.get(act.place.id), act.stageName).toEqual([act.stageName]);
        }
        expect(SU_DAY_ACTS.every(a => a.form === 'day')).toBe(true);
    });

    it('SU-06: the stage names runs have shown are listed', () => {
        for (const stage of SU_STAGES_SEEN) expect(SU_STAGE_NAMES).toContain(stage);
    });
});
