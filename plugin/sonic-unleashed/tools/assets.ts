/*
 * What the cog's extraction job builds from the player's own Sonic Unleashed disc image: the World
 * Map panel's pictures (tools/hud-icons.ts), a map of each town (tools/town-maps.ts) and of each
 * act, by day and by night, the disc holds (tools/stage-maps.ts), then Ref's pictures of the
 * people, enemies and bosses (tools/ref-pictures.ts), last: the maps are what a player waits for.
 */
import type { AssetList, AssetOutput, InputFile } from '@gameslate/sdk';
import type { AssetExtractor } from '@gameslate/sdk/plugin';
import { SU_DAY_ACTS, SU_NIGHT_ACTS, SU_TOWNS, type SuAct, type SuPlace } from '../places.js';
import { SU_DISC_BUILD } from '../source.js';
import { discBuildId, findSuDisc, unpackWith, type SuDisc } from './disc.js';
import { buildHudIcons } from './hud-icons.js';
import { SU_BOSS_STILLS, SU_ENEMY_STILLS, SU_PERSON_STILLS, buildStills, type SuStill } from './ref-pictures.js';
import { drawnLayer, type Outlined } from './drawn/stage.js';
import { walkedFloors } from './drawn/stood.js';
import { engine } from './drawn/engine.js';
import { kernelGrids } from './grids.js';
import { floorsOf, isGround, WATER } from './ground.js';
import type { Affine } from './frame.js';
import type { Triangle } from './havok.js';
import { FORMS, actMapOf, hasActArchive, knownPlaces, readActStage, type ActStage } from './stage-maps.js';
import type { NavMesh } from './stage-xml.js';
import { buildTownMap } from './town-maps.js';

const MAP_PREFIX = 'map.';
export const ICONS_ASSET = 'icons';
const ICONS_LABEL = 'Pictures: Sonic, the Werehog, rings and medals';

/* the labels name nobody: the build's list is no place to learn who the bosses are */
export const SU_STILL_ASSETS: ReadonlyArray<{ readonly id: string; readonly label: string; readonly stills: readonly SuStill[] }> = [
    { id: 'ref.people', label: 'Pictures for Ref: characters', stills: SU_PERSON_STILLS },
    { id: 'ref.enemies', label: 'Pictures for Ref: enemies', stills: SU_ENEMY_STILLS },
    /* one at a time: a boss's archives are the disc's largest, about a minute's unpacking each */
    ...SU_BOSS_STILLS.map((still, i) => ({ id: `ref.boss-${i + 1}`, label: `Picture for Ref: boss ${i + 1} of ${SU_BOSS_STILLS.length}`, stills: [still] })),
];

const trianglesOf = ({ faces, vertices }: NavMesh): Triangle[] => {
    const at = (i: number) => {
        const v = vertices[i];
        if (!v) throw new Error(`navigation mesh: no vertex ${i}`);
        return v;
    };
    return faces.map(([p, q, r]) => [at(p), at(q), at(r)]);
};

/** What a town's picture keeps to: the streets its townsfolk walk. */
export const townGround = (mesh: NavMesh, frame: Affine): Outlined => ({ frame, ground: trianglesOf(mesh), water: [] });

/** What an act's picture keeps to: the floors its player walks, those of a hall and not its roof's, and its water. */
export function actGround(stage: ActStage, frame: Affine): Outlined {
    const { walked, rest } = walkedFloors(floorsOf(stage.collision, isGround), knownPlaces(stage));
    return { frame, ground: walked, rest, water: floorsOf(stage.collision, m => m === WATER) };
}

/** A town's map, and its pictures by day and by night. */
function townOutputs(disc: SuDisc, town: { stagePart: string; place: SuPlace }): AssetOutput[] {
    const { frame, mesh, floorplan, location } = buildTownMap(disc, town);
    const outlined = townGround(mesh, frame);
    const { id } = town.place;
    return [
        { kind: 'floorplan', id, drawing: floorplan },
        { kind: 'location', id, location },
        ...drawnLayer(disc, `Town_${town.stagePart}`, `${id}-day`, outlined),
        ...drawnLayer(disc, `Town_${town.stagePart}_Night`, `${id}-night`, outlined),
    ];
}

/** An act's map and, by night, its picture, from one read of its stage. */
function actOutputs(disc: SuDisc, act: SuAct): AssetOutput[] {
    const rules = FORMS[act.form];
    const stage = readActStage(disc, act.stageName, rules);
    const { frame, floorplan, location } = actMapOf(act, stage, kernelGrids(engine));
    const { id } = act.place;
    const map: AssetOutput[] = [
        { kind: 'floorplan', id, drawing: floorplan },
        { kind: 'location', id, location },
    ];
    if (!rules.painted) return map;
    return [...map, ...drawnLayer(disc, act.stageName, `${id}-${act.form}`, actGround(stage, frame))];
}

/** A map the disc can build: a town's, or an act's (by day or by night) whose archive it holds. */
export interface MapSource {
    readonly place: SuPlace;
    build(disc: SuDisc): AssetOutput[];
}

export function mapSources(disc: SuDisc): MapSource[] {
    return [
        ...SU_TOWNS.map(town => ({ place: town.place, build: (d: SuDisc) => townOutputs(d, town) })),
        ...[...SU_DAY_ACTS, ...SU_NIGHT_ACTS].filter(act => hasActArchive(disc, act.stageName)).map(act => ({ place: act.place, build: (d: SuDisc) => actOutputs(d, act) })),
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
    /* every archive, for every asset: 60 times faster than in the sandbox's JavaScript */
    unpackWith(bytes => engine().unpacked(bytes));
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
                assets: [
                    { id: ICONS_ASSET, label: ICONS_LABEL },
                    ...mapSources(found.disc).map(m => ({ id: `${MAP_PREFIX}${m.place.id}`, label: `Map: ${m.place.name}`, locations: [m.place.id] })),
                    ...SU_STILL_ASSETS.map(({ id, label }) => ({ id, label })),
                ],
                notes: [],
            };
        },
        buildAsset(id: string, inputs: readonly InputFile[]): AssetOutput[] {
            const found = discOf(inputs);
            if ('problem' in found) throw new Error(found.problem);
            if (id === ICONS_ASSET) return buildHudIcons(found.disc);
            const pictures = SU_STILL_ASSETS.find(a => a.id === id);
            if (pictures) return buildStills(found.disc, pictures.stills);
            const source = mapSources(found.disc).find(m => `${MAP_PREFIX}${m.place.id}` === id);
            if (!source) throw new Error(`no asset ${id}`);
            return source.build(found.disc);
        },
    };
}
