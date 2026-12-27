/*
 * `node tools/kernel/build.ts` makes plugin/wasm/painter.wasm from the kernel's files. A test makes it again and compares. */
import fs from 'node:fs';
import path from 'node:path';
import { compileKernel } from './compile.ts';

const HERE = import.meta.dirname;
export const MODULE = path.join(HERE, '../../plugin/wasm/painter.wasm');
/** one module, in the order one file needs the next's constants */
const FILES = ['heap', 'lzx', 'texture', 'canvas', 'draw', 'finish', 'grid'];

export const buildKernel = (): Uint8Array<ArrayBuffer> => compileKernel(FILES.map(f => fs.readFileSync(path.join(HERE, `${f}.ts`), 'utf8')).join('\n'));

if (process.argv[1] === import.meta.filename) fs.writeFileSync(MODULE, buildKernel());
