/* A map's picture: the ground and frame its outline has, painted with its stage's own terrain. */
import type { AssetOutput } from '@mabelguide/sdk';
import { SU_COUNTRIES } from '../../places.js';
import type { SuDisc } from '../disc.js';
import { type Affine, VIEW } from '../frame.js';
import type { Triangle } from '../havok.js';
import { engine as kernelEngine, type Engine } from './engine.js';
import { holdArchive, placeArchive, sharedFiles, terrainPack, terrainPath, type Held, type Packed } from './files.js';
import { paintMap, type Batch, type LightPart, type Picture, type Piece, type Scene } from './painter.js';
import { lightParts, nameOfModel, readStanding, readTerrainModel, type Paint } from './terrain.js';
import { StageLook } from './textures.js';

/** What a map's outline draws, for its picture to keep to: its frame, its ground and its water. */
export interface Outlined {
    readonly frame: Affine;
    readonly ground: readonly Triangle[];
    /** floors nobody is known to walk, painted only where there's no other ground */
    readonly rest?: readonly Triangle[];
    readonly water: readonly Triangle[];
}

/** The key of the country a stage is in, by its name: what the archives it shares are named for. */
export function countryOf(stage: string): string {
    const town = SU_COUNTRIES.find(c => stage.replace(/^Town_|_Night$/g, '') === c.town);
    const found = town ?? SU_COUNTRIES.find(c => stage.replace(/^Act[DN]?_(Sub)?/, '').startsWith(c.key));
    if (!found) throw new Error(`${stage} is in no country with a map`);
    return found.key;
}

/* by name alone: how the game picks by distance (its terrain groups' own list) isn't read */
const STAND_IN = /lod/i;

/** The most pixels a map's side has. An iPad zoomed in shows them all; a small map needs fewer. */
export const MOST_SIDE = 4096;
/* the finest a pixel is, in the game's units: the ground's pictures hold little more */
const FINEST = 0.05;
export const sideOf = ({ scale }: Affine): number => Math.min(MOST_SIDE, Math.round(VIEW / scale / FINEST));

/** A map gets a picture when the game draws something on at least half its ground. */
export const worthDrawing = ({ stats }: Pick<Picture, 'stats'>): boolean => stats.painted >= stats.ground / 2;

const HEAD_BYTES = 0x30;

/** The stage's models a pack file at a time, each unpacked over the one before. */
function sceneOf(engine: Engine, pack: readonly Packed[], look: StageLook, lights: ReadonlyMap<string, LightPart>): Scene {
    const packs = pack.filter(p => p.name.startsWith('tg-'));
    const room = packs.reduce((most, p) => Math.max(most, engine.unpackedSize(p.head(HEAD_BYTES))), 0);
    const at = engine.alloc('the terrain', room);
    const paintOf = (material: string): Paint => {
        const paint = look.material(material);
        const [first, second] = paint?.layers ?? [];
        return {
            glow: paint?.glow === true,
            uv: first?.uv ?? 0,
            uv2: second?.uv ?? 0,
            blends: paint?.blends === true && second !== undefined,
            first: first ? look.record(first.picture) : 0,
            second: second ? look.record(second.picture) : 0,
        };
    };
    const done = new Set<string>();
    const batchOf = ({ name }: Packed, files: ReadonlyMap<string, Held>): Batch => {
        const named = new Map<string, Held>();
        for (const [file, held] of files) if (file.endsWith('.terrain-model')) named.set(nameOfModel(held.bytes), held);
        const models: Piece[][] = [];
        const numbers = new Map<string, number>();
        const standings: Array<Batch['standing'][number]> = [];
        for (const [file, { bytes }] of files) {
            if (!file.endsWith('.terrain-instanceinfo')) continue;
            const { name: standing, model: of, matrix } = readStanding(bytes);
            /* a district's stand-in, shown only from afar, over the real one */
            if (STAND_IN.test(of)) continue;
            /* two packs side by side may hold the same one */
            if (done.has(standing)) continue;
            done.add(standing);
            let model = numbers.get(of);
            if (model === undefined) {
                const held = named.get(of);
                if (!held) throw new Error(`${name}: no model ${of}`);
                model = models.push(readTerrainModel(held, paintOf)) - 1;
                numbers.set(of, model);
            }
            standings.push({ model, matrix, light: lights.get(standing) });
        }
        return { models, standing: standings };
    };
    const batches = new Map<Packed, Batch>();
    return draw => {
        for (const pack of packs) {
            const known = batches.get(pack);
            /* gone through again for the roofs: the same files at the same place */
            if (known) placeArchive(engine, pack.read(), at);
            const batch = known ?? batchOf(pack, holdArchive(engine, pack.read(), at));
            batches.set(pack, batch);
            draw(batch);
        }
    };
}

/** A stage's terrain painted on its outline's ground. */
export function drawStage(engine: Engine, disc: SuDisc, stage: string, { frame, ground, rest, water }: Outlined, mark: (phase: string) => void = () => undefined): Picture {
    return engine.within(() => {
        const look = new StageLook(engine, sharedFiles(engine, disc, stage, countryOf(stage)));
        mark('pictures');
        const pack = terrainPack(disc, stage);
        const lights = lightParts(engine, pack);
        mark('light');
        const side = sideOf(frame);
        return paintMap(engine, frame, side / VIEW, side, ground, water, sceneOf(engine, pack, look, lights), rest, mark);
    });
}

/** The picture of a map's layer, for the app to draw under its pins; none where the disc has no terrain for the stage, or too little of it. */
export function drawnLayer(disc: SuDisc, stage: string, layer: string, outlined: Outlined): AssetOutput[] {
    if (!disc.files.has(terrainPath(stage))) return [];
    const picture = drawStage(kernelEngine(), disc, stage, outlined);
    if (!worthDrawing(picture)) return [];
    const { width, height, pixels } = picture;
    return [{ kind: 'image', purpose: 'map', id: layer, encoding: { format: 'webp', quality: 85 }, width, height, pixels }];
}
