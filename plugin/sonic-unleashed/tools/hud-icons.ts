/*
 * The World Map panel's pictures (Sonic's head, a ring, a Sun and a Moon Medal) and the
 * Werehog's head, cut on the player's PC from their own disc's `SystemCommonCore.ar` and never
 * committed (data-licensing.md). Each is a cell of one of the archive's textures: the heads' and
 * the ring's are the sprites the playscreen and World Map layouts (`ui_playscreen.yncp`,
 * `ui_worldmap.yncp`) cut from those textures; the medals' texture holds the two medals side by
 * side, each in its half. Checked on the player's disc against the World Map's screen (README
 * Verification).
 */
import type { AssetOutput } from '@gameslate/sdk';
import { SU_ICONS, type SuIcon } from '../icons.js';
import { type Rgba, readDxt5Dds } from './dds.js';
import { type SuDisc, readSplitArchive } from './disc.js';

export const HUD_ARCHIVE = 'SystemCommonCore';

export interface IconCell {
    readonly texture: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

/*
 * The cells, in pixels. The layouts give the sprites as fractions of their texture: Sonic's head
 * (0, 0)-(0.5, 1) of the 256 x 128 `mat_comon_001.dds`, the Werehog's (0.5, 0)-(1, 1), the ring's
 * first turn (0, 0)-(0.05859, 0.46875) of the 1024 x 128 `mat_comon_002.dds`.
 */
export const SU_ICON_CELLS: ReadonlyMap<SuIcon, IconCell> = new Map([
    [SU_ICONS.sonic, { texture: 'mat_comon_001.dds', x: 0, y: 0, width: 128, height: 128 }],
    [SU_ICONS.werehog, { texture: 'mat_comon_001.dds', x: 128, y: 0, width: 128, height: 128 }],
    [SU_ICONS.ring, { texture: 'mat_comon_002.dds', x: 0, y: 0, width: 60, height: 60 }],
    [SU_ICONS.sunMedal, { texture: 'mat_comon_006.dds', x: 0, y: 0, width: 128, height: 128 }],
    [SU_ICONS.moonMedal, { texture: 'mat_comon_006.dds', x: 128, y: 0, width: 128, height: 128 }],
]);

/**
 * A cell's picture, cut to what it draws. Throws when the cell runs off its texture, draws
 * nothing, or draws on its own edge: a sprite there runs on past the cell (a wrong cell, or
 * another texture under the name), which a picture never does in its own cell.
 */
export function cutIcon(texture: Rgba, cell: IconCell, id: string): Rgba {
    const { x, y, width, height } = cell;
    if (x + width > texture.width || y + height > texture.height)
        throw new Error(`${id}: its cell runs off ${cell.texture} (${texture.width} x ${texture.height})`);
    const alpha = (cx: number, cy: number) => texture.pixels[((y + cy) * texture.width + x + cx) * 4 + 3] ?? 0;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let cy = 0; cy < height; cy++)
        for (let cx = 0; cx < width; cx++) {
            if (alpha(cx, cy) === 0) continue;
            minX = Math.min(minX, cx);
            minY = Math.min(minY, cy);
            maxX = Math.max(maxX, cx);
            maxY = Math.max(maxY, cy);
        }
    if (maxX < 0) throw new Error(`${id}: its cell of ${cell.texture} draws nothing`);
    if (minX === 0 || minY === 0 || maxX === width - 1 || maxY === height - 1)
        throw new Error(`${id}: its cell of ${cell.texture} draws on its edge, so the picture runs past it`);
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    const pixels = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row++) {
        const from = ((y + minY + row) * texture.width + x + minX) * 4;
        pixels.set(texture.pixels.subarray(from, from + w * 4), row * w * 4);
    }
    return { width: w, height: h, pixels };
}

/** Every picture, from the disc's `SystemCommonCore.ar`, as icons. */
export function buildHudIcons(disc: SuDisc): AssetOutput[] {
    const names = new Set([...SU_ICON_CELLS.values()].map(c => c.texture));
    const files = readSplitArchive(disc, HUD_ARCHIVE, got => [...names].every(n => got.has(n)));
    const textures = new Map<string, Rgba>();
    const textureOf = (name: string): Rgba => {
        const known = textures.get(name);
        if (known) return known;
        const bytes = files.get(name);
        if (!bytes) throw new Error(`no ${name} in ${HUD_ARCHIVE}.ar`);
        const decoded = readDxt5Dds(bytes, name);
        textures.set(name, decoded);
        return decoded;
    };
    return [...SU_ICON_CELLS].map(([id, cell]) => {
        const icon = cutIcon(textureOf(cell.texture), cell, id);
        return { kind: 'image', id, purpose: 'icon', encoding: { format: 'webp', lossless: true }, width: icon.width, height: icon.height, pixels: icon.pixels };
    });
}
