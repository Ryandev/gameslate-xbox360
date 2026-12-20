/*
 * What the cog's extraction job builds from the player's own Sonic Unleashed disc image: a map of
 * each town (tools/town-maps.ts).
 */
import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { SU_TOWNS } from '../places.js';
import { SU_DISC_BUILD } from '../source.js';
import { discBuildId, findSuDisc, type SuDisc } from './disc.js';
import { buildTownMap } from './town-maps.js';

const MAP_PREFIX = 'map.';

/** The player's disc among the inputs: an Xbox 360 image whose executable is the pack's build. */
function findDisc(inputs: readonly InputFile[]): { disc: SuDisc } | { problem: string } {
    const seen: string[] = [];
    for (const file of inputs) {
        const disc = findSuDisc(file);
        /* not an Xbox 360 image: another file in the folder */
        if (!disc) continue;
        const build = discBuildId(disc);
        if (build === SU_DISC_BUILD) return { disc };
        seen.push(build ?? 'an image with no readable executable');
    }
    return {
        problem: seen.length
            ? `Sonic Unleashed ${SU_DISC_BUILD} is the disc GameSlate reads; these files hold ${seen.join(', ')}`
            : `no Xbox 360 disc image (.iso) of Sonic Unleashed ${SU_DISC_BUILD} in these files`,
    };
}

export function suExtractor(): AssetExtractor {
    let opened: { inputs: readonly InputFile[]; found: ReturnType<typeof findDisc> } | null = null;
    const discOf = (inputs: readonly InputFile[]) => {
        if (opened?.inputs !== inputs) opened = { inputs, found: findDisc(inputs) };
        return opened.found;
    };
    return {
        listAssets(inputs: readonly InputFile[]): AssetList {
            const found = discOf(inputs);
            if ('problem' in found) return { assets: [], notes: [found.problem] };
            return { assets: SU_TOWNS.map(t => ({ id: `${MAP_PREFIX}${t.place.id}`, label: `Map: ${t.place.name}` })), notes: [] };
        },
        buildAsset(id: string, inputs: readonly InputFile[]): AssetOutput[] {
            const found = discOf(inputs);
            if ('problem' in found) throw new Error(found.problem);
            const town = SU_TOWNS.find(t => `${MAP_PREFIX}${t.place.id}` === id);
            if (!town) throw new Error(`no asset ${id}`);
            const map = buildTownMap(found.disc, town);
            return [
                { kind: 'floorplan', id: town.place.id, drawing: map.floorplan },
                { kind: 'location', id: town.place.id, location: map.location },
            ];
        },
    };
}
