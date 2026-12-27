/* The kernel's own source as it stands, run by nothing but TypeScript: what the compiled module is held to. */
import type { Kernel } from '../../plugin/sonic-unleashed/tools/drawn/engine.js';
import * as canvas from './canvas.js';
import * as draw from './draw.js';
import * as finish from './finish.js';
import * as grid from './grid.js';
import * as heap from './heap.js';
import * as lzx from './lzx.js';
import { bytesAt } from './mem.js';
import * as texture from './texture.js';

const FUNCTIONS: Readonly<Record<string, unknown>> = { ...heap, ...lzx, ...texture, ...canvas, ...draw, ...finish, ...grid };

export const kernelAsSource: Kernel = {
    call(fn, ...args) {
        const f = FUNCTIONS[fn];
        if (typeof f !== 'function') throw new Error(`the kernel has no ${fn}`);
        const answer: unknown = Reflect.apply(f, undefined, args);
        return typeof answer === 'number' ? answer : undefined;
    },
    read: (at, length) => bytesAt(at, length).slice(),
    write: (at, bytes) => bytesAt(at, bytes.length).set(bytes),
};
