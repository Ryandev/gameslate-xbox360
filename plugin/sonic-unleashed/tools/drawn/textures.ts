/* A stage's materials and pictures, by name: the kernel's record for each picture that is asked for. */
import type { Engine } from './engine.js';
import type { SharedFiles } from './files.js';
import { readMaterialPaint, type MaterialPaint } from './material.js';

export class StageLook {
    private readonly materials = new Map<string, MaterialPaint | undefined>();
    private readonly records = new Map<string, number>();
    /** pictures named by a material and in none of the stage's archives */
    readonly missing = new Set<string>();
    constructor(
        private readonly engine: Engine,
        private readonly files: SharedFiles,
    ) {}
    material(name: string): MaterialPaint | undefined {
        if (!this.materials.has(name)) {
            const paint = readMaterialPaint(this.files.small, name);
            const held = paint?.layers.filter(l => {
                const has = this.files.pictures.has(l.picture);
                if (!has) this.missing.add(l.picture);
                return has;
            });
            this.materials.set(name, paint && held?.length ? { ...paint, layers: held } : undefined);
        }
        return this.materials.get(name);
    }
    /** a picture's record in the kernel */
    record(picture: string): number {
        const known = this.records.get(picture);
        if (known !== undefined) return known;
        const file = this.files.pictures.get(picture);
        if (!file) throw new Error(`no picture ${picture}`);
        const record = this.engine.ask(picture, 'picture', file.at, file.size);
        this.records.set(picture, record);
        return record;
    }
}
