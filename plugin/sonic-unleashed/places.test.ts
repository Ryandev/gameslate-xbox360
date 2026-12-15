import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { findStage, SU_PLACES } from './places.js';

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

    it('SU-02: names the stage names a run has shown, and no other', () => {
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
            place: { id: 'rooftop-run', name: 'Rooftop Run (Spagonia)' },
            form: 'night',
            kind: 'action',
        });
        expect(findStage('Town_Nowhere')).toBeUndefined();
    });
});
