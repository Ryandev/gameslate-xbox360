/*
 * A stage's terrain models, where each stands, and the light baked on it, from its pack
 * (files.ts). Big-endian files whose layout was read off the disc's own; the models are laid out as
 * the characters' are (plugin/sonic-unleashed/tools/model.ts), with no bones to apply. Only where things
 * are is read here: the kernel reads the corners themselves.
 */
import type { Engine } from './engine.js';
import { holdArchive, type Held, type Packed } from './files.js';
import { Words } from './material.js';
import type { LightPart, Piece } from './painter.js';

/** Which of its corners' picture places a material's pictures use, its pictures, and how it's drawn. */
export interface Paint {
    readonly uv: number;
    readonly uv2: number;
    readonly first: number;
    readonly second: number;
    readonly blends: boolean;
    /** a glow is left out */
    readonly glow: boolean;
}

/** A model where it stands: `matrix` is 3 rows of 4. */
export interface Standing {
    readonly name: string;
    readonly model: string;
    readonly matrix: Float32Array;
}

type Kind = Piece['kind'];
const KINDS: readonly Kind[] = ['solid', 'clear', 'cutout'];
const FORMAT_END = 0xff;
/* a corner's place is three f32s; the rest of what's read of it, four bytes each */
const PLACE_BYTES = 12;
const WORD_BYTES = 4;
const USE = { position: 0, normal: 3, uv: 5, colour: 10 } as const;
/* the ways a corner's numbers are stored on every terrain model of the disc (survey, 2026-12-25) */
const STORED: ReadonlyMap<number, number> = new Map([
    [USE.position, 0x2a23b9],
    [USE.normal, 0x2a2190],
    [USE.uv, 0x2c235f],
    [USE.colour, 0x1a2086],
]);

function placesOf(m: Words, at: number): Map<string, number> {
    const places = new Map<string, number>();
    for (let p = m.root + at; m.view.getUint16(p) !== FORMAT_END; p += 12) {
        const use = m.view.getUint8(p + 9);
        const stored = STORED.get(use);
        if (stored === undefined) continue;
        if (stored !== m.view.getUint32(p + 4)) throw new Error(`a terrain corner's ${use} stored as ${m.view.getUint32(p + 4).toString(16)}`);
        places.set(`${use}.${m.view.getUint8(p + 10)}`, m.view.getUint16(p + 2));
    }
    return places;
}

function pieceAt(m: Words, base: number, at: number, kind: Kind, paint: Paint): Piece {
    const places = placesOf(m, m.word(at + 24));
    const need = (key: string): number => {
        const p = places.get(key);
        if (p === undefined) throw new Error(`a terrain corner with no ${key}`);
        return p;
    };
    const [count, stride, stripLength] = [m.word(at + 12), m.word(at + 16), m.word(at + 4)];
    const [corners, strip] = [m.root + m.word(at + 20), m.root + m.word(at + 8)];
    /* the kernel reads these itself, and has other files beside this one */
    if (corners + count * stride > m.view.byteLength || strip + stripLength * 2 > m.view.byteLength) throw new Error('a terrain piece runs past its file');
    const place = need('0.0');
    const facing = need('3.0');
    const colour = need('10.0');
    /* some pieces have no place for a baked light */
    const light = places.get('5.1');
    /* some models lack the further places their material asks for: those use their first */
    const uv = places.get(`5.${paint.uv}`) ?? need('5.0');
    const uv2 = places.get(`5.${paint.uv2}`) ?? need('5.0');
    if (place + PLACE_BYTES > stride || [facing, colour, light ?? 0, uv, uv2].some(at => at + WORD_BYTES > stride)) throw new Error('a terrain corner runs past its stride');
    return {
        kind,
        corners: base + corners,
        count,
        stride,
        place,
        facing,
        colour,
        light,
        uv,
        uv2,
        strip: base + strip,
        stripLength,
        first: paint.first,
        second: paint.second,
        blends: paint.blends,
    };
}

/** Where a model's meshes are, with how each is drawn; a named kind (the disc's: water) apart. */
function meshesOf(m: Words): Array<{ at: number; kind: Kind }> {
    const version = m.view.getUint32(4);
    const list = (at: number): Array<{ at: number; kind: Kind }> =>
        KINDS.flatMap((kind, k) => Array.from({ length: m.word(at + k * 8) }, (_, i) => ({ at: m.word(m.word(at + k * 8 + 4) + i * 4), kind })));
    /* the first layouts hold one group, at the root itself */
    if (version === 0 || version === 2) return list(0);
    if (version !== 5) throw new Error(`a terrain model of version ${version}`);
    return Array.from({ length: m.word(0) }, (_, g) => m.word(m.word(4) + g * 4)).flatMap(group => {
        const named = Array.from({ length: m.word(group + 24) }, (_, i) => {
            const meshes = m.word(m.word(group + 36) + i * 4);
            return Array.from({ length: m.word(m.word(m.word(group + 32) + i * 4)) }, (_q, j) => ({ at: m.word(meshes + j * 4), kind: 'solid' as const }));
        });
        return [...list(group), ...named.flat()];
    });
}

export const nameOfModel = (bytes: Uint8Array): string => {
    const m = new Words(bytes);
    /* an old one's name follows its three lists */
    return m.text(m.word(m.view.getUint32(4) === 5 ? 8 : 24));
};

/** A model's pieces but its glows; `held` is where the kernel has the file. */
export function readTerrainModel({ at: base, bytes }: Held, paintOf: (material: string) => Paint): Piece[] {
    const m = new Words(bytes);
    return meshesOf(m).flatMap(({ at, kind }) => {
        const paint = paintOf(m.text(m.word(at)));
        return paint.glow ? [] : [pieceAt(m, base, at, kind, paint)];
    });
}

export function readStanding(bytes: Uint8Array): Standing {
    const m = new Words(bytes);
    const at = m.word(4);
    return { model: m.text(m.word(0)), name: m.text(m.word(8)), matrix: Float32Array.from({ length: 12 }, (_, i) => m.view.getFloat32(m.root + at + i * 4)) };
}

/** Every light picture of a pack, by the standing model it's for. */
export function lightParts(engine: Engine, pack: readonly Packed[]): Map<string, LightPart> {
    const parts = new Map<string, LightPart>();
    for (const { name, read } of pack) {
        if (!name.startsWith('gia-')) continue;
        const files = holdArchive(engine, read());
        const list = files.get('atlasinfo')?.bytes;
        if (!list) throw new Error(`${name}: no atlasinfo`);
        const view = new DataView(list.buffer, list.byteOffset, list.byteLength);
        let p = 3;
        const text = (): string => {
            let out = '';
            const end = p + 1 + view.getUint8(p);
            for (p++; p < end; p++) out += String.fromCharCode(view.getUint8(p));
            return out;
        };
        for (let n = view.getUint16(1, true); n > 0; n--) {
            const file = `${text()}.dds`;
            const dds = files.get(file);
            if (!dds) throw new Error(`${name}: no ${file}`);
            const picture = engine.ask(file, 'picture', dds.at, dds.bytes.length);
            const count = view.getUint16(p, true);
            p += 2;
            for (let i = 0; i < count; i++) {
                const of = text().replace(/-level\d+$/, '');
                parts.set(of, { picture, w: 2 ** -view.getUint8(p), h: 2 ** -view.getUint8(p + 1), x: view.getUint8(p + 2) / 256, y: view.getUint8(p + 3) / 256 });
                p += 4;
            }
        }
    }
    return parts;
}
