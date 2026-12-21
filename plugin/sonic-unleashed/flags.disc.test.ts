import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SU_BOOL_FLAG_COUNT, SU_COUNTRY_FLAGS, SU_EGGMANLAND_FLAGS, SU_VISITED_WORLD_MAP_FLAG } from './flags.js';

/*
 * The flag positions (flags.ts) checked against the player's own disc: FlagList.xml, taken from
 * the disc's #Application.ar (on the PC, never committed), named by SONIC_UNLEASHED_FLAGLIST.
 * Skipped without it. The flags' names aren't committed either: the test compares a digest of
 * the "position=name" lines of every position the pack reads, worked out once from the disc
 * (2026-12-21), so a moved or wrong position fails without the list being in the repo.
 */
const flagList = process.env['SONIC_UNLEASHED_FLAGLIST'];
const POSITIONS_SHA256 = '8a46b3bbec6effebd9472cad818df3f4d012053260813f563a0857319afcf180';

/* the bool flags' names, in the list's order (comments dropped: they hold no flags) */
function boolFlagNames(xml: string): string[] {
    const text = xml.replace(/<!--[\s\S]*?-->/g, '');
    return [...text.matchAll(/<Flag type="Bool">\s*<name>([^<]*)<\/name>/g)].map(m => m[1] ?? '');
}

/* every position the pack reads, each once, in order */
const SU_READ_POSITIONS: readonly number[] = [
    ...new Set([
        SU_VISITED_WORLD_MAP_FLAG,
        ...Object.values(SU_COUNTRY_FLAGS).flatMap(c =>
            [c.open, c.visited, c.day, c.night, c.boss, c.tornado].filter(f => f !== undefined),
        ),
        SU_EGGMANLAND_FLAGS.open,
        SU_EGGMANLAND_FLAGS.visited,
    ]),
].sort((a, b) => a - b);

describe.runIf(flagList)("the flag positions on the player's disc", () => {
    it('name the flags the pack means', () => {
        const names = boolFlagNames(fs.readFileSync(flagList ?? '', 'utf8'));
        expect(names).toHaveLength(SU_BOOL_FLAG_COUNT);
        const lines = SU_READ_POSITIONS.map(i => `${i}=${names[i] ?? ''}`).join('\n');
        expect(createHash('sha256').update(lines).digest('hex')).toBe(POSITIONS_SHA256);
    });
});
