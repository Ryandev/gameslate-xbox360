/*
 * What the ground's materials say about how it looks from above: its picture, a second one
 * laid over it (by the ground's own vertex shares) and whether it's see-through. Big-endian files
 * whose layout was read off the disc's own (as plugin/sonic-unleashed/tools/model.ts).
 */
export interface Layer {
    readonly picture: string;
    /** which of the vertices' picture places it uses */
    readonly uv: number;
}
export interface MaterialPaint {
    /** one picture, or two blended */
    readonly layers: readonly Layer[];
    /** its light is added to what's behind it: a glow, which a map leaves out */
    readonly glow: boolean;
    /** its corners' colours say how much of the second picture shows, not a tint */
    readonly blends: boolean;
}

const ROOT_AT = 12;
const DIFFUSE = 'diffuse';

export class Words {
    readonly view: DataView;
    readonly root: number;
    constructor(readonly bytes: Uint8Array) {
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.root = this.view.getUint32(ROOT_AT);
    }
    /** a word, `at` bytes from the root */
    word(at: number): number {
        return this.view.getUint32(this.root + at);
    }
    byte(at: number): number {
        return this.view.getUint8(this.root + at);
    }
    text(at: number): string {
        let out = '';
        for (let p = this.root + at; this.view.getUint8(p) !== 0; p++) out += String.fromCharCode(this.view.getUint8(p));
        return out;
    }
}

/** A material's paint; undefined where its files aren't in the stage's archives. */
export function readMaterialPaint(files: ReadonlyMap<string, Uint8Array>, name: string): MaterialPaint | undefined {
    const bytes = files.get(`${name}.material`);
    if (!bytes) return undefined;
    const material = new Words(bytes);
    const setBytes = files.get(`${material.text(material.word(8))}.texset`);
    if (!setBytes) return undefined;
    const set = new Words(setBytes);
    const shader = material.text(material.word(0));
    const layers: Layer[] = [];
    for (let i = 0; i < set.word(0); i++) {
        const texture = files.get(`${set.text(set.word(set.word(4) + i * 4))}.texture`);
        if (!texture) continue;
        const t = new Words(texture);
        if (t.text(t.word(8)) === DIFFUSE) layers.push({ picture: `${t.text(t.word(0))}.dds`, uv: t.byte(4) });
    }
    /* only a blending material shows its second picture over its first: a leaf's second is its back */
    const blends = shader.startsWith('Blend');
    return { blends, layers: layers.slice(0, blends ? 2 : 1), glow: material.byte(0x12) !== 0 };
}
