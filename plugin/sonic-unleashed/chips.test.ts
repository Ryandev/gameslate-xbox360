import { getActiveChips, type GameState } from '@mabelguide/sdk';
import { describe, expect, it } from 'vitest';
import { suPack } from './pack.js';
import { SU_PLACES } from './places.js';
import { suState, type SuRaw } from './source.js';

const state = (over: Partial<GameState>): GameState => ({
    phase: 'in_stage',
    provenance: { source: 'ram', asOf: 1 },
    locationId: 'spagonia',
    position: null,
    objectives: {},
    flags: {},
    ...over,
});

const offered = (over: Partial<GameState>): string[] => {
    const s = state(over);
    const location = SU_PLACES.get(s.locationId)?.name;
    if (location === undefined) throw new Error(`no place ${s.locationId}`);
    return getActiveChips(suPack.catalogue, s, { location }).map(c => c.id);
};

describe('SU-11: chips', () => {
    it.each([
        ['a town by day', { locationId: 'spagonia', variant: 'day' }, ['town-medals', 'town-people']],
        ['a town by night', { locationId: 'holoska', variant: 'night' }, ['town-medals', 'town-people']],
        ['an act 1 by day', { locationId: 'rooftop-run', variant: 'day' }, ['day-rank']],
        ['the act 1 by night', { locationId: 'rooftop-run-night', variant: 'night' }, ['night-fights']],
        ['a later night act', { locationId: 'cool-edge-night-act-3', variant: 'night' }, ['night-fights']],
        ['an act with no form read', { locationId: 'rooftop-run' }, []],
        ['the World Map', { phase: 'menu' as const, locationId: 'world-map' }, ['where-next']],
        ['the title', { phase: 'menu' as const, locationId: 'title' }, []],
        ['an entrance', { locationId: 'spagonia-entrance', variant: 'day' }, []],
        ['a boss', { locationId: 'boss' }, []],
        ['Eggmanland', { locationId: 'eggmanland' }, []],
        ['a stage not named yet', { locationId: 'elsewhere' }, []],
    ])('offers in %s: %j', (_, over, ids) => {
        expect(offered(over)).toEqual(ids);
    });

    it('names the place in the prompt', () => {
        const [medals] = getActiveChips(suPack.catalogue, state({ variant: 'day' }), { location: 'Spagonia' });
        expect(medals?.label).toBe('Medals in Spagonia?');
        expect(medals?.prompt).toContain('I’m in Spagonia.');
    });

    it('offers a town chip in every town', () => {
        for (const id of ['apotos', 'mazuri', 'spagonia', 'chun-nan', 'holoska', 'shamar', 'empire-city', 'adabat'])
            expect(offered({ locationId: id, variant: 'night' })).toContain('town-medals');
    });
});

/* the same chips from the decoder's own state, with the shipped tracked set: a chip resting on a
 * value the source stops reading (the form) goes quiet here */
describe('SU-11: chips from the decoder', () => {
    const save = { lives: 3, rings: 10, levels: { combat: 1, strength: 1, life: 1, unleash: 1, shield: 1, speed: 1, ringEnergy: 1, experience: 0 } };
    const fromRaw = (raw: SuRaw): string[] => {
        const s = suState(raw, 1);
        const location = SU_PLACES.get(s.locationId)?.name;
        if (location === undefined) throw new Error(`no place ${s.locationId}`);
        return getActiveChips(suPack.catalogue, s, { location }).map(c => c.id);
    };

    it.each([
        ['a town by night', { stage: 'Town_EuropeanCity_Night', stageMade: true, save, pastTitle: true }, ['town-medals', 'town-people']],
        ['an act by day', { stage: 'ActD_EU', stageMade: true, save, pastTitle: true }, ['day-rank']],
        ['an act by night', { stage: 'ActN_EUEvil', stageMade: true, save, pastTitle: true }, ['night-fights']],
        ['the title', { stage: null, stageMade: true, save: null, pastTitle: false }, []],
        ['the World Map', { stage: null, stageMade: true, save, pastTitle: true }, ['where-next']],
        /* known gaps (README, Can be wrong): the flag that tells the title from the World Map is on
         * from the title's Continue menu, and every load after the title reads as the World Map, a
         * town's load into an act too; a chip's `when` can't see the phase */
        ['the title’s Continue menu', { stage: null, stageMade: true, save: null, pastTitle: true }, ['where-next']],
        ['a load from a town into an act', { stage: null, stageMade: false, save, pastTitle: true }, ['where-next']],
    ])('offers in %s: %j', (_, raw, ids) => {
        expect(fromRaw(raw)).toEqual(ids);
    });
});
