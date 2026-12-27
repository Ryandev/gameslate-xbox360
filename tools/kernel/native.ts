import type { Kernel } from '../../plugin/sonic-unleashed/tools/drawn/engine.js';

/** The module as this process's own engine runs it, for a run outside the sandbox. */
export function kernelFrom(bytes: Uint8Array<ArrayBuffer>): Kernel {
    const memory = new WebAssembly.Memory({ initial: 1, maximum: 16384 });
    const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { memory } });
    return {
        call(fn, ...args) {
            const f = exports[fn];
            if (typeof f !== 'function') throw new Error(`the kernel has no ${fn}`);
            const answer: unknown = Reflect.apply(f, undefined, args);
            return typeof answer === 'number' ? answer : undefined;
        },
        read: (at, length) => new Uint8Array(memory.buffer, at, length).slice(),
        write: (at, bytes) => new Uint8Array(memory.buffer).set(bytes, at),
    };
}
