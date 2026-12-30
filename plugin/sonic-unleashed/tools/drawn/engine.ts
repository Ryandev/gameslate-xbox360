/*
 * The kernel (tools/kernel/, plugin/wasm/painter.wasm) as the plugin's code calls it. In the core's
 * sandbox the core runs the module; outside it (a test) whoever runs this hands one in.
 */
import type { Triangle } from '../havok.js';
import { wasmModule } from '@mabelguide/sdk/plugin';

export interface Kernel {
    call(fn: string, ...args: number[]): number | undefined;
    read(at: number, length: number): Uint8Array;
    write(at: number, bytes: Uint8Array): void;
}

export const MODULE_FILE = 'painter.wasm';
/* the most one read out of a module may be: the sandbox's own limit */
const MOST_READ = 64 * 1024 * 1024;

export class Engine {
    constructor(private readonly kernel: Kernel) {}

    /** a call that answers: a number under 0 is a failure */
    ask(what: string, fn: string, ...args: number[]): number {
        /* spread-ok: a kernel function's parameters, a handful of numbers */
        const answer = this.kernel.call(fn, ...args);
        if (answer === undefined || answer < 0) throw new Error(`${what}: the kernel's ${fn} answered ${answer}`);
        return answer;
    }
    /** a call whose answer is any number, a height say */
    number(what: string, fn: string): number {
        const answer = this.kernel.call(fn);
        if (answer === undefined) throw new Error(`${what}: the kernel's ${fn} gave no answer`);
        return answer;
    }
    run(fn: string, ...args: number[]): void {
        /* spread-ok: a kernel function's parameters, a handful of numbers */
        this.kernel.call(fn, ...args);
    }
    alloc(what: string, bytes: number): number {
        return this.ask(`${what} (${bytes} bytes)`, 'alloc', bytes);
    }
    put(what: string, bytes: Uint8Array): number {
        const at = this.alloc(what, bytes.length);
        this.kernel.write(at, bytes);
        return at;
    }
    /** triangles as nine f64s each: where */
    triangles(list: readonly Triangle[]): number {
        const flat = new Float64Array(list.length * 9);
        let n = 0;
        for (const t of list) for (const p of t) for (const v of p) flat[n++] = v;
        return this.put('triangles', new Uint8Array(flat.buffer));
    }
    write(at: number, bytes: Uint8Array): void {
        this.kernel.write(at, bytes);
    }
    read(at: number, length: number): Uint8Array {
        if (length <= MOST_READ) return this.kernel.read(at, length);
        const all = new Uint8Array(length);
        for (let from = 0; from < length; from += MOST_READ) all.set(this.kernel.read(at + from, Math.min(MOST_READ, length - from)), from);
        return all;
    }
    /** everything `use` is handed is given back after it */
    within<T>(use: () => T): T {
        const before = this.ask('the heap', 'mark');
        try {
            return use();
        } finally {
            this.run('release', before);
        }
    }

    /** How big an XMemCompress file is unpacked. */
    unpackedSize(packed: Uint8Array): number {
        return this.within(() => {
            const head = packed.subarray(0, 0x30);
            return this.ask('an archive', 'unpackedSize', this.put('an archive', head), head.length);
        });
    }
    /** An XMemCompress file unpacked into `to`, which has room for it. */
    unpack(packed: Uint8Array, to: number, size: number): void {
        const failed = this.within(() => this.ask('an archive', 'unpack', this.put('an archive', packed), packed.length, to, size));
        if (failed !== 0) throw new Error(`XMemCompress: the kernel's check ${failed} failed`);
    }
    /** An XMemCompress file unpacked, with nothing left in the kernel. */
    unpacked(packed: Uint8Array): Uint8Array {
        const size = this.unpackedSize(packed);
        return this.within(() => {
            const to = this.alloc('an archive', size);
            this.unpack(packed, to, size);
            return this.read(to, size);
        });
    }
}

let given: Kernel | undefined;
/** For a run outside the sandbox. */
export function useKernel(kernel: Kernel | undefined): void {
    given = kernel;
}
export const engine = (): Engine => new Engine(given ?? wasmModule(MODULE_FILE));
