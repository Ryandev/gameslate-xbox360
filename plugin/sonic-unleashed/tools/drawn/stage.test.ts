import { expect, it } from 'vitest';
import { openSuDisc } from '../disc.js';
import { xdvdfsImage } from '../../fixtures/fake-disc.js';
import { sharedArchives, terrainPack } from './files.js';
import { countryOf, MOST_SIDE, sideOf, worthDrawing } from './stage.js';

it.each([['Town_EuropeanCity_Night', 'EU'], ['ActN_SubMykonos_01', 'Mykonos'], ['ActD_NY', 'NY'], ['Town_SouthEastAsia', 'Beach']])('finds the country of %s, whose archives it shares', (stage, key) => {
    expect(countryOf(stage)).toBe(key);
});

it('refuses a stage of no country, never guessing which archives it shares', () => {
    expect(() => countryOf('ActD_Elsewhere')).toThrow('no country');
});

it("looks for a stage's pictures in its own archive first", () => {
    expect(sharedArchives('Town_EuropeanCity_Night', 'EU')).toEqual(['Town_EuropeanCity_Night', 'CmnTown_EuropeanCity', 'CmnEU']);
    expect(sharedArchives('ActN_EUEvil', 'EU')[1]).toBe('CmnActN_Terrain_EU');
});

it('sizes a small map by its ground, and a big one by the most a side may have', () => {
    expect(sideOf({ scale: 10, tx: 0, ty: 0 })).toBe(2000);
    expect(sideOf({ scale: 0.1, tx: 0, ty: 0 })).toBe(MOST_SIDE);
});

it.each([[100, true], [50, true], [49, false]])('draws a map painted on %i of 100 only from half up', (painted, drawn) => {
    expect(worthDrawing({ stats: { ground: 100, painted, roofs: 0, past: 0, sea: 0, mean: 0 } })).toBe(drawn);
});

it('says a pack that reads as zeros is missing from the copy, never an empty stage', () => {
    const image = xdvdfsImage({ 'Packed/ActD_EU/Stage.pfd': new Uint8Array(4096) });
    const disc = openSuDisc(image);
    if (!disc.files.has('Packed/ActD_EU/Stage.pfd')) throw new Error('the made-up disc holds no pack');
    expect(() => terrainPack(disc, 'ActD_EU')).toThrow('in this copy of the disc');
});
