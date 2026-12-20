import { describe, expect, it } from 'vitest';
import { arArchive, sparseFile, xdvdfsImage, XGD2_PARTITION, xexHeader, xmemStored } from '../fixtures/fake-disc.js';
import { discBuildId, openSuDisc, readArchive, readSplitArchive } from './disc.js';

const text = (bytes: Uint8Array | undefined) => (bytes ? String.fromCharCode(...bytes) : undefined);

describe('the disc image', () => {
    it('lists the root files with their bytes, on an XGD2 disc', () => {
        const image = xdvdfsImage({ 'default.xex': Uint8Array.of(1, 2, 3), 'CmnTown_X.ar.00': Uint8Array.of(9) }, XGD2_PARTITION);
        const disc = openSuDisc(image);
        expect([...disc.files.keys()].sort()).toEqual(['CmnTown_X.ar.00', 'default.xex']);
        const xex = disc.files.get('default.xex');
        expect(xex && [...disc.read(xex)]).toEqual([1, 2, 3]);
    });

    it('walks the directory tree: left and right, into folders, past an empty one', () => {
        /* seven root names make a tree with left and right children at two depths */
        const names = ['a.bin', 'b.bin', 'c.bin', 'd.bin', 'e.bin', 'f.bin', 'g.bin'];
        const files: Record<string, Uint8Array> = Object.fromEntries(names.map((n, i) => [n, Uint8Array.of(i)]));
        files['sound/x.csb'] = Uint8Array.of(42);
        files['sound/deeper/y.csb'] = Uint8Array.of(43);
        files['empty/'] = new Uint8Array();
        const disc = openSuDisc(xdvdfsImage(files));
        expect([...disc.files.keys()].sort()).toEqual([...names, 'sound/deeper/y.csb', 'sound/x.csb']);
        const deep = disc.files.get('sound/deeper/y.csb');
        expect(deep && [...disc.read(deep)]).toEqual([43]);
        const g = disc.files.get('g.bin');
        expect(g && [...disc.read(g)]).toEqual([6]);
    });

    it('refuses an image with no XDVDFS volume', () => {
        expect(() => openSuDisc(sparseFile('x.iso', 0x20000, []))).toThrow(/not an Xbox 360 disc image/);
    });

    it("names the build from the executable's execution info, read past the first 4 KiB", () => {
        const disc = openSuDisc(xdvdfsImage({ 'default.xex': xexHeader(0x53450812, 0x77a0cf1b) }));
        expect(discBuildId(disc)).toBe('53450812.77A0CF1B');
    });

    it('names no build for an image with no executable or one that is no XEX2', () => {
        expect(discBuildId(openSuDisc(xdvdfsImage({ 'other.bin': Uint8Array.of(1) })))).toBeUndefined();
        expect(discBuildId(openSuDisc(xdvdfsImage({ 'default.xex': new Uint8Array(0x40) })))).toBeUndefined();
        /* the execution info's offset past the header */
        const xex = xexHeader(0x53450812, 0x77a0cf1b);
        const view = new DataView(xex.buffer, xex.byteOffset, xex.byteLength);
        for (let i = 0; i < view.getUint32(0x14); i++) {
            if (view.getUint32(0x18 + i * 8) === 0x40006) view.setUint32(0x18 + i * 8 + 4, view.getUint32(8) - 8);
        }
        expect(discBuildId(openSuDisc(xdvdfsImage({ 'default.xex': xex })))).toBeUndefined();
    });
});

describe('.ar archives', () => {
    it('reads each file by name', () => {
        const files = readArchive(arArchive({ 'Stage.stg.xml': '<Stage/>', 'a.set.xml': 'objects' }));
        expect(text(files.get('Stage.stg.xml'))).toBe('<Stage/>');
        expect(text(files.get('a.set.xml'))).toBe('objects');
    });

    it('reads an archive the disc holds XMemCompressed', () => {
        const files = readArchive(xmemStored(arArchive({ 'Stage.stg.xml': '<Stage/>' })));
        expect(text(files.get('Stage.stg.xml'))).toBe('<Stage/>');
    });

    it('refuses what is no archive, and an entry past its end', () => {
        expect(() => readArchive(Uint8Array.of(1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))).toThrow(/not an .ar archive/);
        const cut = arArchive({ 'a.xml': 'abcdef' }).subarray(0, 0x50);
        expect(() => readArchive(cut)).toThrow(/past the end/);
        /* an entry of no size, which would read the same entry for ever */
        const zero = arArchive({ 'a.xml': 'abcdef' });
        new DataView(zero.buffer, zero.byteOffset).setUint32(0x10, 0, true);
        expect(() => readArchive(zero)).toThrow(/past the end/);
    });

    it("reads a split archive's parts in order, stopping once it has enough", () => {
        const disc = openSuDisc(
            xdvdfsImage({
                'T.ar.00': arArchive({ 'one.xml': '1' }),
                'T.ar.01': arArchive({ 'two.xml': '2' }),
                'T.ar.02': arArchive({ 'three.xml': '3' }),
            }),
        );
        expect([...readSplitArchive(disc, 'T').keys()]).toEqual(['one.xml', 'two.xml', 'three.xml']);
        expect([...readSplitArchive(disc, 'T', got => got.has('two.xml')).keys()]).toEqual(['one.xml', 'two.xml']);
        expect(() => readSplitArchive(disc, 'U')).toThrow(/no U.ar on the disc/);
    });
});
