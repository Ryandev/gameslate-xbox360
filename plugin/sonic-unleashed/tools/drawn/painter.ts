/*
 * A map from straight above, in its outline's frame to the pixel, no line painted. The method is
 * mabelguide-dreamcast's for Sonic Adventure (this project's own): the
 * ground's height at each pixel first, then the game's faces, those within HEAD over it. Every loop over
 * pixels or corners is in the kernel (tools/kernel/); what's here says what to draw and hands it over in lists.
 */
import type { Affine } from '../frame.js';
import type { Triangle } from '../havok.js';
import type { Engine } from './engine.js';

/** How far over the ground is still drawn, in the game's units (about a metre): a kerb, not a roof. */
const HEAD = 2.5;
/** What is drawn past the ground's edge: the game's units, and at most this share of the picture's width. */
export const REACH = 8;
const REACH_SHARE = 0.003;
/* a shadow at the foot of a fall is this wide */
const SHADOW = 6;
/* less bare ground than this share isn't worth going through the terrain again for */
const FEW_BARE = 0.01;
/* the settings' places are the kernel's: the constants of these names in canvas.ts, draw.ts and finish.ts */
const SCALE_AT = 32;
const SETTINGS: ReadonlyArray<readonly [at: number, values: readonly number[]]> = [
    [16, [HEAD]],
    /* SINK: how far the drawn ground may lie under the ground that's stood on */
    [24, [2]],
    /* OWN, SUN, BAKED: the light on the ground: some of its own, the sun where nothing shades it, the baked colour */
    [200, [0.25, 0.55, 1.1]],
    /* LOWEST: the lowest ground against the highest, by rank */
    [224, [0.85]],
    /* SHADE, FALL: a drop this deep has a shadow at its foot */
    [232, [0.4, 6]],
    /* SCENERY past the ground's edge, and ROOF over ground nobody sees */
    [248, [0.45, 0.55]],
    /* WANTED, MOST: how light the ground is on the whole, and at most how much it's raised for that */
    [264, [135, 3]],
    /* KNEE, PAST_KNEE: where a bright pixel is held back so pins still read on it */
    [280, [170, 0.45]],
    /* CALM: how much of the water is its flat colour: from straight above, the game's own is a mirror for its sky, near white by day */
    [296, [0.78]],
    /* PLAIN: ground the terrain draws nothing on (what an object places, or a floor the game doesn't show) */
    [304, [84, 86, 94]],
    /* WATER */
    [328, [30, 78, 128]],
    /* SMALL: a boulder or a barrel no bigger than this any way is drawn to its top, not cut open at HEAD */
    [352, [6]],
];
const COUNTED_AT = 400;
/* bytes a piece, a model and a standing one take in the kernel's lists (draw.ts) */
const PIECE = 64;
const MODEL = 36;
const STANDING = 72;

export interface Picture {
    readonly width: number;
    readonly height: number;
    readonly pixels: Uint8Array;
    /** pixels: `roofs` is ground with only a roof to show, `sea` is water with no ground under it, `past` what's painted beside both */
    readonly stats: { ground: number; painted: number; roofs: number; past: number; sea: number; mean: number };
}

/** One strip of triangles: where the kernel has its corners and strip, where in a corner each thing is, and its pictures' records. */
export interface Piece {
    /** drawn whole, see-through over the rest, or not where its picture is clear */
    readonly kind: 'solid' | 'clear' | 'cutout';
    readonly corners: number;
    readonly count: number;
    readonly stride: number;
    readonly place: number;
    readonly facing: number;
    readonly colour: number;
    /** undefined where its corners don't say where its baked light is */
    readonly light: number | undefined;
    readonly uv: number;
    readonly uv2: number;
    readonly strip: number;
    readonly stripLength: number;
    /** 0 for none */
    readonly first: number;
    readonly second: number;
    /** its corners' colours say how much of the second picture shows, not a tint */
    readonly blends: boolean;
}
/** Where a light picture's part for one standing model is: the picture's record, and its corner and size in shares of it. */
export interface LightPart {
    readonly picture: number;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}
/** Models, and where each stands: `matrix` is 3 rows of 4. */
export interface Batch {
    readonly models: ReadonlyArray<readonly Piece[]>;
    readonly standing: ReadonlyArray<{ readonly model: number; readonly matrix: Float32Array; readonly light: LightPart | undefined }>;
}
/** Hands over the scene a batch at a time, whose corners need only stay in the kernel until it's drawn. */
export type Scene = (draw: (batch: Batch) => void) => void;

const KIND = { solid: 0, clear: 1, cutout: 2 } as const;

/** Lists in the kernel's memory, one after another in one room that grows. */
class Lists {
    private readonly known = new Map<Batch, ReturnType<typeof listsOf>>();
    private at = 0;
    private room = 0;
    constructor(private readonly engine: Engine) {}
    put(batch: Batch): { at: number; modelsAt: number; piecesAt: number } {
        const lists = this.known.get(batch) ?? listsOf(batch);
        this.known.set(batch, lists);
        const { bytes, modelsAt, piecesAt } = lists;
        if (bytes.length > this.room) {
            this.room = bytes.length * 2;
            this.at = this.engine.alloc('the lists of what to draw', this.room);
        }
        this.engine.write(this.at, bytes);
        return { at: this.at, modelsAt: this.at + modelsAt, piecesAt: this.at + piecesAt };
    }
}

function listsOf({ models, standing }: Batch): { bytes: Uint8Array; modelsAt: number; piecesAt: number } {
    const modelsAt = standing.length * STANDING;
    const piecesAt = modelsAt + models.length * MODEL;
    const bytes = new Uint8Array(piecesAt + models.reduce((n, m) => n + m.length, 0) * PIECE);
    const view = new DataView(bytes.buffer);
    const words = (at: number, values: readonly number[]): void => values.forEach((v, i) => view.setInt32(at + i * 4, v, true));
    const floats = (at: number, values: Iterable<number>): void => [...values].forEach((v, i) => view.setFloat32(at + i * 4, v, true));
    standing.forEach(({ model, matrix, light }, i) => {
        const at = i * STANDING;
        words(at, [model, light?.picture ?? 0]);
        if (light) floats(at + 8, [light.x, light.y, light.w, light.h]);
        floats(at + 24, matrix);
    });
    let n = 0;
    models.forEach((pieces, i) => {
        words(modelsAt + i * MODEL, [n, pieces.length]);
        for (const p of pieces) {
            words(piecesAt + n * PIECE, [p.corners, p.count, p.stride, p.place, p.facing, p.colour, p.light ?? -1, p.uv, p.uv2, p.strip, p.stripLength, KIND[p.kind], p.first, p.second, p.blends ? 1 : 0]);
            n++;
        }
    });
    return { bytes, modelsAt, piecesAt };
}

function paintScene(engine: Engine, scene: Scene, lists: Lists): void {
    scene(batch => {
        const { at, modelsAt, piecesAt } = lists.put(batch);
        engine.ask('the scene', 'drawAll', at, batch.standing.length, modelsAt, piecesAt);
    });
    /* what's see-through is laid over the rest, last */
    engine.ask('what is see-through', 'drawPutOff');
}

/** A map's picture: `ground` where it is, and `rest`, floors nobody is known to walk (a hall's roof), only where that isn't. */
export function paintMap(engine: Engine, a: Affine, k: number, side: number, ground: readonly Triangle[], water: readonly Triangle[], scene: Scene, rest: readonly Triangle[] = [], mark: (phase: string) => void = () => undefined): Picture {
    const scale = a.scale * k;
    for (const [at, values] of [...SETTINGS, [SCALE_AT, [scale, a.tx * k, a.ty * k]] as const]) engine.write(at, new Uint8Array(new Float64Array(values).buffer));
    const reach = Math.max(1, Math.round(Math.min(REACH * scale, side * REACH_SHARE)));
    const [floor, sea, other] = [engine.triangles(ground), engine.triangles(water), engine.triangles(rest)];
    engine.run('begin', side);
    engine.run('hold', floor, ground.length);
    engine.run('hold', sea, water.length);
    engine.run('hold', other, rest.length);
    engine.ask('the canvas', 'open', reach + 2);
    engine.run('raise', floor, ground.length, 0);
    if (rest.length) {
        engine.run('openRest');
        engine.run('raise', other, rest.length, 2);
        engine.run('layRest');
    }
    if (water.length) {
        engine.ask('the water', 'flood');
        engine.run('raise', sea, water.length, 1);
    }
    engine.run('spread', reach);
    engine.run('mask');
    engine.ask('the painter', 'ready');
    mark('ground');
    const lists = new Lists(engine);
    paintScene(engine, scene, lists);
    mark('faces');
    engine.run('closeSeams');
    if (engine.ask('roofs', 'openRoofs', FEW_BARE)) paintScene(engine, scene, lists);
    mark('roofs');
    engine.ask('the finish', 'finish', Math.max(1, Math.round(SHADOW * scale)));
    const mean = engine.ask('the finish', 'lightness');
    const counted = engine.read(COUNTED_AT, 20);
    const view = new DataView(counted.buffer, counted.byteOffset, counted.byteLength);
    const [all, painted, roofs, past, wet] = [0, 4, 8, 12, 16].map(at => view.getInt32(at, true));
    const pixels = engine.read(engine.ask('the whole picture', 'whole'), side * side * 4);
    mark('finish');
    return { width: side, height: side, pixels, stats: { ground: all ?? 0, painted: painted ?? 0, roofs: roofs ?? 0, past: past ?? 0, sea: wet ?? 0, mean } };
}
