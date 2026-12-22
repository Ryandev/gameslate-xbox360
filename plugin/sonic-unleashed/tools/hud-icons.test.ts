import { describe, expect, it } from 'vitest';
import { arArchive, dxt5Picture, xdvdfsImage } from '../fixtures/fake-disc.js';
import { SU_ICONS } from '../icons.js';
import { readDxt5Dds } from './dds.js';
import { openSuDisc } from './disc.js';
import { SU_ICON_CELLS, buildHudIcons, cutIcon } from './hud-icons.js';

/* Hand-made textures the size of the disc's, each cell holding a made-up square in a colour of
 * its own, so a test tells which cell (and which texture) a picture was cut from. No game data. */
const SQUARES: Record<string, { x: number; y: number; size: number; colour: number }> = {
    [SU_ICONS.sonic]: { x: 8, y: 12, size: 100, colour: 0x001f },
    [SU_ICONS.werehog]: { x: 128 + 4, y: 16, size: 96, colour: 0x0010 },
    [SU_ICONS.ring]: { x: 4, y: 4, size: 52, colour: 0xfe00 },
    [SU_ICONS.sunMedal]: { x: 4, y: 4, size: 120, colour: 0xf800 },
    [SU_ICONS.moonMedal]: { x: 128 + 8, y: 8, size: 112, colour: 0x07ff },
};

function texture(width: number, height: number, ids: readonly string[]): Uint8Array {
    const inside = (x: number, y: number) =>
        ids.find(id => {
            const s = SQUARES[id];
            return s !== undefined && x >= s.x && x < s.x + s.size && y >= s.y && y < s.y + s.size;
        });
    return dxt5Picture(width, height, (x, y) => inside(x, y) !== undefined, (x, y) => SQUARES[inside(x, y) ?? '']?.colour ?? 0);
}

const TEXTURES = {
    'mat_comon_001.dds': () => texture(256, 128, [SU_ICONS.sonic, SU_ICONS.werehog]),
    /* the ring's next turn starts just past its 60-pixel cell, as the game's turns do (one every
     * 60 pixels), so a wider cell would take a slice of it */
    'mat_comon_002.dds': () =>
        dxt5Picture(1024, 128, (x, y) => y >= 4 && y < 56 && ((x >= 4 && x < 56) || (x >= 61 && x < 117)), () => 0xfe00),
    'mat_comon_006.dds': () => texture(256, 128, [SU_ICONS.sunMedal, SU_ICONS.moonMedal]),
};

function disc(files: Record<string, Uint8Array> = Object.fromEntries(Object.entries(TEXTURES).map(([n, make]) => [n, make()]))) {
    return openSuDisc(xdvdfsImage({ 'SystemCommonCore.ar.00': arArchive({ 'se_other.csb': 'x', ...files }) }));
}

const colourAt = (pixels: Uint8Array, i: number) => [...pixels.subarray(i * 4, i * 4 + 4)];

describe('the World Map panel pictures', () => {
    it('cuts each picture from its own cell of its own texture, to what it draws', () => {
        const icons = buildHudIcons(disc());
        expect(icons.map(i => i.id)).toEqual([...SU_ICON_CELLS.keys()]);
        for (const icon of icons) {
            if (icon.kind !== 'image') throw new Error(`${icon.id} isn't an image`);
            const square = SQUARES[icon.id];
            if (!square) throw new Error(`no square for ${icon.id}`);
            expect(icon.purpose).toBe('icon');
            expect([icon.id, icon.width, icon.height]).toEqual([icon.id, square.size, square.size]);
            const [r, g, b] = [(square.colour >> 11) & 31, (square.colour >> 5) & 63, square.colour & 31].map((v, i) => Math.round((v * 255) / (i === 1 ? 63 : 31)));
            /* its corners opaque and the square's own colour: no neighbour's, nothing of the clear margin
             * (the row copy is held whole below) */
            const last = square.size * square.size - 1;
            expect([icon.id, colourAt(icon.pixels, 0), colourAt(icon.pixels, last)]).toEqual([icon.id, [r, g, b, 255], [r, g, b, 255]]);
        }
    });

    it('cuts the ring at the layout\'s 60-pixel cell, not the next turn beside it', () => {
        const ring = buildHudIcons(disc()).find(i => i.id === SU_ICONS.ring);
        expect(ring && ring.kind === 'image' ? [ring.width, ring.height] : undefined).toEqual([52, 52]);
    });

    it('fails the build when a cell draws on its edge, draws nothing, or runs off its texture', () => {
        const tex = readDxt5Dds(dxt5Picture(16, 16, (x, y) => x >= 2 && x < 10 && y >= 2 && y < 10), 't.dds');
        expect(cutIcon(tex, { texture: 't.dds', x: 0, y: 0, width: 12, height: 12 }, 'a')).toMatchObject({ width: 8, height: 8 });
        expect(() => cutIcon(tex, { texture: 't.dds', x: 0, y: 0, width: 10, height: 12 }, 'a')).toThrow('a: its cell of t.dds draws on its edge');
        expect(() => cutIcon(tex, { texture: 't.dds', x: 3, y: 3, width: 9, height: 9 }, 'a')).toThrow('draws on its edge');
        expect(() => cutIcon(tex, { texture: 't.dds', x: 12, y: 0, width: 4, height: 4 }, 'a')).toThrow('a: its cell of t.dds draws nothing');
        expect(() => cutIcon(tex, { texture: 't.dds', x: 8, y: 0, width: 12, height: 12 }, 'a')).toThrow('a: its cell runs off t.dds (16 x 16)');
        expect(() => cutIcon(tex, { texture: 't.dds', x: 0, y: 8, width: 12, height: 12 }, 'a')).toThrow('a: its cell runs off t.dds (16 x 16)');
        /* each edge alone */
        for (const cell of [
            { x: 0, y: 0, width: 12, height: 10 },
            { x: 0, y: 2, width: 12, height: 12 },
            { x: 2, y: 0, width: 12, height: 12 },
            { x: 0, y: 0, width: 10, height: 12 },
        ])
            expect(() => cutIcon(tex, { texture: 't.dds', ...cell }, 'a'), JSON.stringify(cell)).toThrow('draws on its edge');
    });

    it('copies every row and column of the picture from where it sits in its texture', () => {
        /* a colour per 4 x 4 block, so a row or column taken from the wrong place shows */
        const tex = readDxt5Dds(dxt5Picture(32, 32, (x, y) => x >= 4 && x < 24 && y >= 8 && y < 28, (x, y) => ((x >> 2) << 11) | ((y >> 2) << 5)), 't.dds');
        const icon = cutIcon(tex, { texture: 't.dds', x: 0, y: 4, width: 28, height: 28 }, 'a');
        expect([icon.width, icon.height]).toEqual([20, 20]);
        const expected = new Uint8Array(20 * 20 * 4);
        for (let y = 0; y < 20; y++) expected.set(tex.pixels.subarray(((8 + y) * 32 + 4) * 4, ((8 + y) * 32 + 24) * 4), y * 20 * 4);
        expect(icon.pixels).toEqual(expected);
    });

    it('reads on into the archive\'s next part for a texture the first lacks', () => {
        const all = Object.fromEntries(Object.entries(TEXTURES).map(([n, make]) => [n, make()]));
        const { 'mat_comon_006.dds': medals, ...first } = all;
        if (!medals) throw new Error('no medals texture');
        const split = openSuDisc(
            xdvdfsImage({ 'SystemCommonCore.ar.00': arArchive(first), 'SystemCommonCore.ar.01': arArchive({ 'mat_comon_006.dds': medals }) }),
        );
        expect(buildHudIcons(split).map(i => i.id)).toEqual([...SU_ICON_CELLS.keys()]);
    });

    it('names the texture the archive lacks', () => {
        const files = Object.fromEntries(Object.entries(TEXTURES).filter(([n]) => n !== 'mat_comon_006.dds').map(([n, make]) => [n, make()]));
        expect(() => buildHudIcons(disc(files))).toThrow('no mat_comon_006.dds in SystemCommonCore.ar');
    });
});
