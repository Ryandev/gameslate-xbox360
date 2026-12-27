/*
 * Kernel source to WebAssembly. The source is TypeScript of a small kind: functions over
 * numbers typed `i32` or `f64` and a flat memory (mem.ts), no objects, no closures, no strings. The
 * repo's own `typescript` reads it; what's here turns each statement into the instructions of the
 * WebAssembly specification (https://webassembly.github.io/spec/core/binary/), with nothing made faster on
 * the way: V8 does that when it runs the module. Anything outside the kind is refused by name and line.
 */
import ts from 'typescript';

type Type = 'i32' | 'f64';
/** what an expression may be: a whole number written out takes the type beside it */
type Found = Type | 'any' | 'void';
type Code = number[];
interface Signature {
    readonly params: readonly Type[];
    readonly result: Type | 'void';
    readonly index: number;
}
interface Constant {
    readonly value: number;
    readonly type: Type | 'any';
}

const TYPE: Readonly<Record<Type, number>> = { i32: 0x7f, f64: 0x7c };
const unsigned = (value: number): Code => {
    const out: Code = [];
    let n = value;
    do {
        out.push((n % 128) + (n >= 128 ? 128 : 0));
        n = Math.floor(n / 128);
    } while (n);
    return out;
};
const signed = (value: number): Code => {
    const out: Code = [];
    for (let n = value | 0; ; n >>= 7) {
        const byte = n & 127;
        const last = (n >> 7 === 0 && byte < 64) || (n >> 7 === -1 && byte >= 64);
        out.push(last ? byte : byte + 128);
        if (last) return out;
    }
};
const text = (s: string): Code => [...unsigned(s.length), ...Array.from(s, c => c.charCodeAt(0))];
const list = (items: readonly Code[]): Code => [...unsigned(items.length), ...items.flat()];
const section = (id: number, body: Code): Code => [id, ...unsigned(body.length), ...body];

const GET = 0x20;
const SET = 0x21;
const GET_GLOBAL = 0x23;
const SET_GLOBAL = 0x24;
const VOID_BLOCK = 0x40;
/* the last byte of a load or store is where from its address: none */
const load = (op: number, align: number): Code => [op, align, 0];

/** mem.ts's functions, as instructions after their arguments */
const BUILT_IN: Readonly<Record<string, { params: readonly Type[]; result: Type | 'void'; code: Code }>> = {
    u8: { params: ['i32'], result: 'i32', code: load(0x2d, 0) },
    u16: { params: ['i32'], result: 'i32', code: load(0x2f, 0) },
    word: { params: ['i32'], result: 'i32', code: load(0x28, 0) },
    f32: { params: ['i32'], result: 'f64', code: [...load(0x2a, 0), 0xbb] },
    real: { params: ['i32'], result: 'f64', code: load(0x2b, 0) },
    setU8: { params: ['i32', 'i32'], result: 'void', code: load(0x3a, 0) },
    setWord: { params: ['i32', 'i32'], result: 'void', code: load(0x36, 0) },
    setF32: { params: ['i32', 'f64'], result: 'void', code: [0xb6, ...load(0x38, 0)] },
    floatOf: { params: ['i32'], result: 'f64', code: [0xbe, 0xbb] },
    near32: { params: ['f64'], result: 'f64', code: [0xb6, 0xbb] },
    floor: { params: ['f64'], result: 'f64', code: [0x9c] },
    ceil: { params: ['f64'], result: 'f64', code: [0x9b] },
    abs: { params: ['f64'], result: 'f64', code: [0x99] },
    int: { params: ['f64'], result: 'i32', code: [0xfc, 2] },
    num: { params: ['i32'], result: 'f64', code: [0xb7] },
    div: { params: ['i32', 'i32'], result: 'i32', code: [0x6d] },
    copy: { params: ['i32', 'i32', 'i32'], result: 'void', code: [0xfc, 10, 0, 0] },
    fill: { params: ['i32', 'i32', 'i32'], result: 'void', code: [0xfc, 11, 0] },
    pages: { params: [], result: 'i32', code: [0x3f, 0] },
    morePages: { params: ['i32'], result: 'i32', code: [0x40, 0] },
};

const K = ts.SyntaxKind;
const SAME: ReadonlyMap<ts.SyntaxKind, Partial<Record<Type, number>>> = new Map([
    [K.PlusToken, { i32: 0x6a, f64: 0xa0 }],
    [K.MinusToken, { i32: 0x6b, f64: 0xa1 }],
    [K.AsteriskToken, { i32: 0x6c, f64: 0xa2 }],
    [K.SlashToken, { f64: 0xa3 }],
    [K.PercentToken, { i32: 0x6f }],
    [K.AmpersandToken, { i32: 0x71 }],
    [K.BarToken, { i32: 0x72 }],
    [K.CaretToken, { i32: 0x73 }],
    [K.LessThanLessThanToken, { i32: 0x74 }],
    [K.GreaterThanGreaterThanToken, { i32: 0x75 }],
    [K.GreaterThanGreaterThanGreaterThanToken, { i32: 0x76 }],
]);
const COMPARED: ReadonlyMap<ts.SyntaxKind, Record<Type, number>> = new Map([
    [K.EqualsEqualsEqualsToken, { i32: 0x46, f64: 0x61 }],
    [K.ExclamationEqualsEqualsToken, { i32: 0x47, f64: 0x62 }],
    [K.LessThanToken, { i32: 0x48, f64: 0x63 }],
    [K.GreaterThanToken, { i32: 0x4a, f64: 0x64 }],
    [K.LessThanEqualsToken, { i32: 0x4c, f64: 0x65 }],
    [K.GreaterThanEqualsToken, { i32: 0x4e, f64: 0x66 }],
]);
const ASSIGNED: ReadonlyMap<ts.SyntaxKind, ts.SyntaxKind> = new Map([
    [K.PlusEqualsToken, K.PlusToken],
    [K.MinusEqualsToken, K.MinusToken],
    [K.AsteriskEqualsToken, K.AsteriskToken],
    [K.SlashEqualsToken, K.SlashToken],
    [K.BarEqualsToken, K.BarToken],
    [K.AmpersandEqualsToken, K.AmpersandToken],
    [K.LessThanLessThanEqualsToken, K.LessThanLessThanToken],
    [K.GreaterThanGreaterThanEqualsToken, K.GreaterThanGreaterThanToken],
    [K.GreaterThanGreaterThanGreaterThanEqualsToken, K.GreaterThanGreaterThanGreaterThanToken],
]);

function refuse(node: ts.Node, why: string): never {
    const file = node.getSourceFile();
    throw new Error(`kernel line ${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${why}: ${node.getText().slice(0, 60)}`);
}
function typeOf(node: ts.TypeNode | undefined, at: ts.Node): Type | 'void' {
    const name = node?.getText();
    return name === 'i32' || name === 'f64' || name === 'void' ? name : refuse(at, 'a type that is not i32, f64 or void');
}
const valueType = (node: ts.TypeNode | undefined, at: ts.Node): Type => {
    const type = typeOf(node, at);
    return type === 'void' ? refuse(at, 'a value of no type') : type;
};
const nameOf = (node: ts.Node | undefined, at: ts.Node): string => (node && ts.isIdentifier(node) ? node.text : refuse(at, 'no plain name'));
const literal = (value: number, type: Type): Code => (type === 'i32' ? [0x41, ...signed(value)] : [0x44, ...new Uint8Array(new Float64Array([value]).buffer)]);

interface Module {
    readonly constants: Map<string, Constant>;
    readonly globals: Map<string, { type: Type; index: number }>;
    readonly functions: Map<string, Signature>;
}

/** One function's instructions. */
class Body {
    private readonly scopes: Array<Map<string, { type: Type; index: number }>> = [new Map<string, { type: Type; index: number }>()];
    readonly locals: Type[] = [];
    /* how many blocks are open, and where a loop's `break` and `continue` leave to */
    private depth = 0;
    private readonly loops: Array<{ out: number; next: number }> = [];
    private readonly module: Module;
    private readonly result: Type | 'void';
    private readonly params: number;

    constructor(module: Module, fn: ts.FunctionDeclaration, own: Signature) {
        this.module = module;
        this.result = own.result;
        this.params = own.params.length;
        fn.parameters.forEach((p, index) => this.scopes[0]?.set(nameOf(p.name, p), { type: valueType(p.type, p), index }));
    }

    private place(name: string): { type: Type; get: Code; set: Code } | undefined {
        const local = this.scopes.reduceRight<{ type: Type; index: number } | undefined>((got, s) => got ?? s.get(name), undefined);
        if (local) return { type: local.type, get: [GET, ...unsigned(local.index)], set: [SET, ...unsigned(local.index)] };
        const global = this.module.globals.get(name);
        return global && { type: global.type, get: [GET_GLOBAL, ...unsigned(global.index)], set: [SET_GLOBAL, ...unsigned(global.index)] };
    }

    private found(node: ts.Expression): Found {
        if (ts.isParenthesizedExpression(node)) return this.found(node.expression);
        if (ts.isNumericLiteral(node)) return /^(0x[0-9a-f]+|\d+)$/i.test(node.getText()) ? 'any' : 'f64';
        if (ts.isIdentifier(node)) return node.text === 'NaN' || node.text === 'Infinity' ? 'f64' : (this.place(node.text)?.type ?? this.module.constants.get(node.text)?.type ?? refuse(node, 'an unknown name'));
        if (ts.isPrefixUnaryExpression(node)) return node.operator === K.ExclamationToken ? 'i32' : this.found(node.operand);
        if (ts.isConditionalExpression(node)) return this.either(node.whenTrue, node.whenFalse);
        if (ts.isCallExpression(node)) return this.called(node).result;
        if (ts.isBinaryExpression(node)) return SAME.has(node.operatorToken.kind) ? this.either(node.left, node.right) : 'i32';
        return refuse(node, 'an expression kernels have none of');
    }
    private either(a: ts.Expression, b: ts.Expression): Found {
        const first = this.found(a);
        return first === 'any' ? this.found(b) : first;
    }
    private called(node: ts.CallExpression): { params: readonly Type[]; result: Type | 'void'; code: Code } {
        const name = nameOf(node.expression, node);
        const own = this.module.functions.get(name);
        return own ? { ...own, code: [0x10, ...unsigned(own.index)] } : (BUILT_IN[name] ?? refuse(node, 'an unknown function'));
    }

    /** a value of the type asked for */
    private value(node: ts.Expression, want: Type): Code {
        const found = this.found(node);
        if (found !== 'any' && found !== want) return refuse(node, `${found} where ${want} is wanted`);
        if (ts.isParenthesizedExpression(node)) return this.value(node.expression, want);
        if (ts.isNumericLiteral(node)) return literal(Number(node.text), want);
        if (ts.isIdentifier(node)) {
            if (node.text === 'NaN' || node.text === 'Infinity') return literal(Number(node.text), 'f64');
            return this.place(node.text)?.get ?? literal(this.module.constants.get(node.text)?.value ?? refuse(node, 'an unknown name'), want);
        }
        if (ts.isPrefixUnaryExpression(node)) {
            if (node.operator === K.ExclamationToken) return [...this.value(node.operand, 'i32'), 0x45];
            if (node.operator !== K.MinusToken) return refuse(node, 'an operator kernels have none of');
            return want === 'f64' ? [...this.value(node.operand, want), 0x9a] : [0x41, 0, ...this.value(node.operand, want), 0x6b];
        }
        if (ts.isConditionalExpression(node)) return [...this.value(node.condition, 'i32'), 0x04, TYPE[want], ...this.value(node.whenTrue, want), 0x05, ...this.value(node.whenFalse, want), 0x0b];
        if (ts.isCallExpression(node)) return this.call(node);
        if (ts.isBinaryExpression(node)) return this.binary(node, want);
        return refuse(node, 'an expression kernels have none of');
    }
    private call(node: ts.CallExpression): Code {
        const { params, code } = this.called(node);
        if (params.length !== node.arguments.length) return refuse(node, `${node.arguments.length} arguments for ${params.length}`);
        return [...node.arguments.flatMap((a, i) => this.value(a, params[i] ?? 'i32')), ...code];
    }
    private binary(node: ts.BinaryExpression, want: Type): Code {
        const kind = node.operatorToken.kind;
        const { left, right } = node;
        if (kind === K.AmpersandAmpersandToken) return [...this.value(left, 'i32'), 0x04, TYPE.i32, ...this.value(right, 'i32'), 0x05, 0x41, 0, 0x0b];
        if (kind === K.BarBarToken) return [...this.value(left, 'i32'), 0x04, TYPE.i32, 0x41, 1, 0x05, ...this.value(right, 'i32'), 0x0b];
        const compared = COMPARED.get(kind);
        if (compared) {
            const found = this.either(left, right);
            const type = found === 'f64' ? 'f64' : 'i32';
            return [...this.value(left, type), ...this.value(right, type), compared[type]];
        }
        const op = SAME.get(kind)?.[want];
        return op === undefined ? refuse(node, `an operator ${want} has none of`) : [...this.value(left, want), ...this.value(right, want), op];
    }

    private inside(before: Code, run: () => Code): Code {
        this.depth++;
        const code = [...before, ...run(), 0x0b];
        this.depth--;
        return code;
    }
    private loop(condition: ts.Expression | undefined, step: ts.Expression | undefined, body: ts.Statement): Code {
        return this.inside([0x02, VOID_BLOCK], () => {
            const out = this.depth;
            return this.inside([0x03, VOID_BLOCK], () => {
                const test = condition ? [...this.value(condition, 'i32'), 0x45, 0x0d, 1] : [];
                const run = this.inside([0x02, VOID_BLOCK], () => {
                    this.loops.push({ out, next: this.depth });
                    const code = this.statement(body);
                    this.loops.pop();
                    return code;
                });
                return [...test, ...run, ...(step ? this.act(step) : []), 0x0c, 0];
            });
        });
    }
    private leave(node: ts.Node, to: 'out' | 'next'): Code {
        const loop = this.loops.at(-1);
        return loop ? [0x0c, ...unsigned(this.depth - loop[to])] : refuse(node, 'outside a loop');
    }

    private variables(declarations: ts.VariableDeclarationList): Code {
        return declarations.declarations.flatMap(d => {
            if (!d.initializer) return refuse(d, 'a variable with no value');
            const found = d.type ? valueType(d.type, d) : this.found(d.initializer);
            const type = found === 'any' ? 'i32' : found === 'void' ? refuse(d, 'a value of no type') : found;
            const code = this.value(d.initializer, type);
            const index = this.params + this.locals.length;
            this.locals.push(type);
            this.scopes.at(-1)?.set(nameOf(d.name, d), { type, index });
            return [...code, SET, ...unsigned(index)];
        });
    }
    /** an expression for what it does: a call, or a variable set */
    private act(node: ts.Expression): Code {
        if (ts.isCallExpression(node)) return [...this.call(node), ...(this.called(node).result === 'void' ? [] : [0x1a])];
        if (ts.isPostfixUnaryExpression(node)) {
            const place = this.place(nameOf(node.operand, node)) ?? refuse(node, 'an unknown name');
            if (place.type !== 'i32') return refuse(node, 'counts in whole numbers only');
            return [...place.get, 0x41, 1, node.operator === K.PlusPlusToken ? 0x6a : 0x6b, ...place.set];
        }
        if (!ts.isBinaryExpression(node)) return refuse(node, 'an expression that does nothing');
        const place = this.place(nameOf(node.left, node)) ?? refuse(node, 'an unknown name');
        const kind = node.operatorToken.kind;
        if (kind === K.EqualsToken) return [...this.value(node.right, place.type), ...place.set];
        const by = ASSIGNED.get(kind);
        const op = by === undefined ? undefined : SAME.get(by)?.[place.type];
        return op === undefined ? refuse(node, 'an operator kernels have none of') : [...place.get, ...this.value(node.right, place.type), op, ...place.set];
    }

    private scoped(run: () => Code): Code {
        this.scopes.push(new Map());
        const code = run();
        this.scopes.pop();
        return code;
    }
    statement(node: ts.Statement): Code {
        if (ts.isBlock(node)) return this.scoped(() => node.statements.flatMap(s => this.statement(s)));
        if (ts.isVariableStatement(node)) return this.variables(node.declarationList);
        if (ts.isExpressionStatement(node)) return this.act(node.expression);
        if (ts.isReturnStatement(node)) {
            if (!node.expression) return this.result === 'void' ? [0x0f] : refuse(node, 'returns nothing');
            return this.result === 'void' ? refuse(node, 'returns something') : [...this.value(node.expression, this.result), 0x0f];
        }
        if (ts.isIfStatement(node)) {
            const other = node.elseStatement;
            return [...this.value(node.expression, 'i32'), ...this.inside([0x04, VOID_BLOCK], () => [...this.statement(node.thenStatement), ...(other ? [0x05, ...this.statement(other)] : [])])];
        }
        if (ts.isWhileStatement(node)) return this.loop(node.expression, undefined, node.statement);
        if (ts.isForStatement(node)) {
            const { initializer: first, condition, incrementor, statement } = node;
            return this.scoped(() => [...(!first ? [] : ts.isVariableDeclarationList(first) ? this.variables(first) : this.act(first)), ...this.loop(condition, incrementor, statement)]);
        }
        if (ts.isBreakStatement(node)) return this.leave(node, 'out');
        if (ts.isContinueStatement(node)) return this.leave(node, 'next');
        return refuse(node, 'a statement kernels have none of');
    }
}

function constantOf(node: ts.Expression, constants: ReadonlyMap<string, Constant>): Constant {
    if (ts.isNumericLiteral(node)) return { value: Number(node.text), type: /^(0x[0-9a-f]+|\d+)$/i.test(node.getText()) ? 'any' : 'f64' };
    if (ts.isIdentifier(node)) return constants.get(node.text) ?? refuse(node, 'an unknown name');
    if (ts.isPrefixUnaryExpression(node) && node.operator === K.MinusToken) {
        const of = constantOf(node.operand, constants);
        return { value: -of.value, type: of.type };
    }
    if (ts.isBinaryExpression(node)) {
        const [a, b] = [constantOf(node.left, constants), constantOf(node.right, constants)];
        const type = a.type === 'any' ? b.type : a.type;
        if (node.operatorToken.kind === K.PlusToken) return { value: a.value + b.value, type };
        if (node.operatorToken.kind === K.MinusToken) return { value: a.value - b.value, type };
        if (node.operatorToken.kind === K.AsteriskToken) return { value: a.value * b.value, type };
    }
    return refuse(node, 'a constant that is not a number, or some added, taken away or multiplied');
}

/* the kernel's files are one module, so a name is one thing in all of them */
function newName(m: Module, node: ts.Node | undefined, at: ts.Node): string {
    const name = nameOf(node, at);
    return m.constants.has(name) || m.globals.has(name) || m.functions.has(name) || Object.hasOwn(BUILT_IN, name) ? refuse(at, 'a name used before') : name;
}

function readTop(m: Module, node: ts.VariableStatement, globals: Array<{ type: Type; value: number }>): void {
    for (const d of node.declarationList.declarations) {
        if (!d.initializer) return refuse(d, 'a variable with no value');
        const { value, type } = constantOf(d.initializer, m.constants);
        const asked = d.type ? valueType(d.type, d) : type;
        const name = newName(m, d.name, d);
        if (node.declarationList.flags & ts.NodeFlags.Const) m.constants.set(name, { value, type: asked });
        else {
            const kept = asked === 'any' ? 'i32' : asked;
            m.globals.set(name, { type: kept, index: globals.length });
            globals.push({ type: kept, value });
        }
    }
}

/** The module: `env.memory` imported, every exported function exported. */
export function compileKernel(source: string): Uint8Array<ArrayBuffer> {
    const file = ts.createSourceFile('kernel.ts', source, ts.ScriptTarget.ES2022, true);
    const m: Module = { constants: new Map(), globals: new Map(), functions: new Map() };
    const globals: Array<{ type: Type; value: number }> = [];
    const functions: ts.FunctionDeclaration[] = [];
    for (const node of file.statements) {
        if (ts.isImportDeclaration(node)) continue;
        if (ts.isVariableStatement(node)) readTop(m, node, globals);
        else if (ts.isFunctionDeclaration(node)) {
            m.functions.set(newName(m, node.name, node), { params: node.parameters.map(p => valueType(p.type, p)), result: typeOf(node.type, node), index: functions.length });
            functions.push(node);
        } else refuse(node, 'a statement kernels have none of');
    }
    const own = [...m.functions];
    const bodies = functions.map((fn, i): Code => {
        const signature = own[i]?.[1];
        if (!signature || !fn.body) return refuse(fn, 'a function with no body, or two of a name');
        const body = new Body(m, fn, signature);
        const code = body.statement(fn.body);
        /* a function that gives something ends in a return: past it is never reached */
        const all = [...list(body.locals.map(t => [1, TYPE[t]])), ...code, ...(signature.result === 'void' ? [] : [0x00]), 0x0b];
        return [...unsigned(all.length), ...all];
    });
    const exported = functions.flatMap((fn, i) => (fn.modifiers?.some(x => x.kind === K.ExportKeyword) ? [[...text(nameOf(fn.name, fn)), 0, ...unsigned(i)]] : []));
    return Uint8Array.from([
        ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
        ...section(1, list(own.map(([, s]) => [0x60, ...list(s.params.map(p => [TYPE[p]])), ...list(s.result === 'void' ? [] : [[TYPE[s.result]]])]))),
        ...section(2, list([[...text('env'), ...text('memory'), 2, 0, 1]])),
        ...section(3, list(own.map((_, i) => unsigned(i)))),
        ...section(6, list(globals.map(g => [TYPE[g.type], 1, ...literal(g.value, g.type), 0x0b]))),
        ...section(7, list(exported)),
        ...section(10, list(bodies)),
    ]);
}
