import { getActiveChips, type GameState } from '@gameslate/sdk';
import { describe, expect, it } from 'vitest';
import { suPack } from './pack.js';
import { SU_PLACES } from './places.js';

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
        ['the same act 1 by night', { locationId: 'rooftop-run', variant: 'night' }, ['night-fights']],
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
