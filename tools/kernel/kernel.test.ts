import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Engine } from '../../plugin/sonic-unleashed/tools/drawn/engine.js';
import { buildKernel, MODULE } from './build.js';
import { compileKernel } from './compile.js';
import { kernelFrom } from './native.js';
import { kernelAsSource } from './source.js';

const run = (source: string, fn: string, ...args: number[]) => kernelFrom(compileKernel(source)).call(fn, ...args);

describe('compileKernel', () => {
    it('makes the module this repo ships, byte for byte', () => {
        expect(Buffer.compare(fs.readFileSync(MODULE), buildKernel())).toBe(0);
    });

    it.each([
        ['a whole number takes its type from beside it', 'export function f(a: f64): f64 { return a + 2; }', [0.5], 2.5],
        ['a shift right keeps the sign, or not', 'export function f(a: i32): i32 { return (a >> 1) + (a >>> 31); }', [-8], -3],
        ['a loop that is left and gone on with', 'export function f(n: i32): i32 { let s = 0; for (let i = 0; i < n; i++) { if (i === 2) continue; if (i === 5) break; s += i; } return s; }', [9], 8],
        ['a loop in a loop leaves its own', 'export function f(n: i32): i32 { let s = 0; for (let i = 0; i < n; i++) { let k = 0; while (1 === 1) { k++; if (k > i) break; } s += k; } return s; }', [3], 6],
        ['a name inside a block is its own', 'export function f(a: i32): i32 { const b = a; { const b = 7; a += b; } return a + b; }', [1], 9],
        ['and stops where it is settled', 'export function f(a: i32): i32 { return a !== 0 && div(6, a) === 2 ? 1 : 0; }', [0], 0],
        ['a constant is worked out', 'const A = 4; const B = A * 3 - 1; export function f(): i32 { return -B; }', [], -11],
        ['a variable outside keeps its value', 'let n: f64 = 1.5; function g(): void { n = n * 2; } export function f(): f64 { g(); g(); return n; }', [], 6],
        ['NaN is not itself', 'export function f(a: f64): i32 { return a === a ? 1 : 0; }', [NaN], 0],
        ['memory', 'export function f(p: i32): f64 { setF32(p, 0.1); setU8(p + 9, 300); return f32(p) + num(u8(p + 9)); }', [64], Math.fround(0.1) + 44],
        ['a big number', 'export function f(): i32 { return 0x7fffffff - 0x12345678; }', [], 0x7fffffff - 0x12345678],
    ])('%s', (_, source, args, answer) => expect(run(source, 'f', ...args)).toBe(answer));

    it.each([
        ['mixes the two kinds of number', 'export function f(a: i32, b: f64): f64 { return a + b; }', 'i32|f64'],
        ['has an object', 'export function f(): i32 { const o = {}; return 1; }', 'none of'],
        ['uses a name twice', 'let a = 1; export function a(): void {}', 'used before'],
        ['calls with too few arguments', 'export function f(): i32 { return u8(); }', '0 arguments for 1'],
        ['divides whole numbers with /', 'export function f(a: i32): i32 { return a / 2; }', 'i32 has none of'],
    ])('refuses source that %s, naming the line', (_, source, why) => expect(() => compileKernel(source)).toThrow(new RegExp(`kernel line 1: .*(${why})`)));
});

describe.each([['compiled', kernelFrom(buildKernel())], ['as source', kernelAsSource]])('the ground, the kernel %s', (_, kernel) => {
    const engine = new Engine(kernel);
    const W = 6;
    /* a picture of 9 pixels a side, a unit a pixel, its box from (3, 3) to its end */
    const ground = (reach: number, ...squares: ReadonlyArray<readonly [from: number, to: number, y: number]>) => {
        const flat = squares.flatMap(([a, b, y]) => [a, y, a, a, y, b, b, y, a, b, y, a, a, y, b, b, y, b]);
        engine.write(32, new Uint8Array(new Float64Array([1, 0, 0]).buffer));
        const at = engine.put('the ground', new Uint8Array(new Float64Array(flat).buffer));
        engine.run('begin', 9);
        engine.run('hold', at, squares.length * 2);
        engine.ask('the canvas', 'open', 2);
        engine.run('raise', at, squares.length * 2, 0);
        engine.run('spread', reach);
        const list = (fn: string) => new Float32Array(engine.read(engine.ask(fn, fn), W * W * 4).slice().buffer);
        return { at: list('groundAt'), near: list('nearAt') };
    };
    const [ROW, LEFT] = [2 * W, 2];

    it('has the highest at each pixel it covers, and nothing beside them', () => {
        const { at } = ground(1, [5, 7, 1], [5, 7, 4], [5, 7, 2]);
        expect([ROW + LEFT, ROW + LEFT + 1, ROW + W + LEFT, ROW + W + LEFT + 1].map(i => at[i])).toEqual([4, 4, 4, 4]);
        expect(at.filter(y => y === y)).toHaveLength(4);
    });

    it('spreads a height one pixel a step to the sides', () => {
        const { near } = ground(1, [5, 7, 1]);
        expect(near.filter(y => y === y)).toHaveLength(4 + 8);
        expect(near[ROW + LEFT - 1]).toBe(1);
        expect(near[LEFT - 1 + W]).toBeNaN();
    });
});
