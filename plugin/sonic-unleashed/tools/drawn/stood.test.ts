import { expect, it } from 'vitest';
import type { Triangle } from '../havok.js';
import { walkedFloors } from './stood.js';

const floor = (x0: number, x1: number, y0: number, y1 = y0): Triangle[] => [
    [[x0, y0, 0], [x0, y0, 10], [x1, y1, 0]],
    [[x1, y1, 0], [x0, y0, 10], [x1, y1, 10]],
];
const HALL = floor(0, 20, 0);
const ROOF = floor(0, 20, 9);

it("SU-44: takes a hall's floor for walked and its roof not, from a ring floating in the hall", () => {
    expect(walkedFloors([...ROOF, ...HALL], [[5, 1, 5]])).toEqual({ walked: HALL, rest: ROOF });
});

it('SU-44: follows a slope up to the next floor, and not a fall to one under it', () => {
    const [slope, upper] = [floor(20, 32, 0, 9), floor(32, 50, 9)];
    expect(walkedFloors([...HALL, ...slope, ...upper], [[5, 0, 5]]).rest).toEqual([]);
    expect(walkedFloors([...HALL, ...floor(20, 40, 3)], [[5, 0, 5]]).walked).toEqual(HALL);
});

it('SU-44: takes a roof the player is on for walked too', () => {
    expect(walkedFloors([...ROOF, ...HALL], [[5, 1, 5], [8, 9, 5]]).rest).toEqual([]);
});

it('SU-44: counts a floor thinner than the squares it is looked at on', () => {
    const plank: Triangle = [[4.1, 0, 4.1], [4.1, 0, 4.3], [4.3, 0, 4.1]];
    expect(walkedFloors([plank], [[4.2, 1, 4.2]])).toEqual({ walked: [plank], rest: [] });
});
