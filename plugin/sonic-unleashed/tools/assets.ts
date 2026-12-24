/*
 * What the cog's extraction job builds from the player's own Sonic Unleashed disc image: the World
 * Map panel's pictures (tools/hud-icons.ts), a map of each town (tools/town-maps.ts) and of each
 * act, by day and by night, the disc holds (tools/stage-maps.ts).
 */
import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { SU_DAY_ACTS, SU_NIGHT_ACTS, SU_TOWNS, type SuPlace } from '../places.js';
import { SU_DISC_BUILD } from '../source.js';
import { discBuildId, findSuDisc, type SuDisc } from './disc.js';
import { buildHudIcons } from './hud-icons.js';
import { buildActMap, hasActArchive } from './stage-maps.js';
import { buildTownMap } from './town-maps.js';

const MAP_PREFIX = 'map.';
export const ICONS_ASSET = 'icons';
const ICONS_LABEL = 'Pictures: Sonic, the Werehog, rings and medals';

/** A map the disc can build: a town's, or an act's (by day or by night) whose archive it holds. */
interface MapSource {
    readonly place: SuPlace;
    build(disc: SuDisc): ReturnType<typeof buildTownMap>;
}

function mapSources(disc: SuDisc): MapSource[] {
    return [
        ...SU_TOWNS.map(town => ({ place: town.place, build: (d: SuDisc) => buildTownMap(d, town) })),
        ...[...SU_DAY_ACTS, ...SU_NIGHT_ACTS].filter(act => hasActArchive(disc, act.stageName)).map(act => ({ place: act.place, build: (d: SuDisc) => buildActMap(d, act) })),
    ];
}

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
            return {
                /* the maps, each naming its place so the core builds the player's own first (its MAP-51) */
                assets: [
                    ...mapSources(found.disc).map(m => ({ id: `${MAP_PREFIX}${m.place.id}`, label: `Map: ${m.place.name}`, locations: [m.place.id] })),
                    { id: ICONS_ASSET, label: ICONS_LABEL },
                ],
                notes: [],
            };
        },
        buildAsset(id: string, inputs: readonly InputFile[]): AssetOutput[] {
            const found = discOf(inputs);
            if ('problem' in found) throw new Error(found.problem);
            if (id === ICONS_ASSET) return buildHudIcons(found.disc);
            const source = mapSources(found.disc).find(m => `${MAP_PREFIX}${m.place.id}` === id);
            if (!source) throw new Error(`no asset ${id}`);
            const map = source.build(found.disc);
            return [
                { kind: 'floorplan', id: source.place.id, drawing: map.floorplan },
                { kind: 'location', id: source.place.id, location: map.location },
            ];
        },
    };
}
