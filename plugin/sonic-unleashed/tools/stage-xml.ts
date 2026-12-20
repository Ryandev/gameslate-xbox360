/*
 * The Hedgehog engine's XML files a town is drawn and pinned from, read from the player's disc:
 * a navigation mesh (`*.NAVI.XML`: the floor the townsfolk walk), a stage's `Stage.stg.xml` (which
 * mesh and set files it loads) and its set files (`*.set.xml`: each object's type and position).
 * Only the few tags read here are parsed, each refusing a malformed number.
 */
import { latin1 as decode } from './disc.js';

export interface NavMesh {
    readonly vertices: ReadonlyArray<readonly [number, number, number]>;
    /** three vertex indices a face */
    readonly faces: ReadonlyArray<readonly [number, number, number]>;
}

export interface SetObject {
    readonly type: string;
    readonly index: number | undefined;
    readonly position: readonly [number, number, number];
}


function number(text: string, what: string): number {
    const n = Number(text.trim());
    if (text.trim() === '' || !Number.isFinite(n)) throw new Error(`${what}: "${text.slice(0, 20)}" is no number`);
    return n;
}

function section(xml: string, tag: string): string {
    const start = xml.indexOf(`<${tag}>`);
    const end = xml.indexOf(`</${tag}>`, start);
    if (start < 0 || end < 0) throw new Error(`no <${tag}>`);
    return xml.slice(start, end);
}

const values = (xml: string, tag: string): number[] =>
    [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))].map(m => number(m[1] ?? '', tag));

function triples(list: number[], what: string): Array<[number, number, number]> {
    if (list.length % 3) throw new Error(`${what}: ${list.length} values, not a whole number of triples`);
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < list.length; i += 3) out.push([list[i] ?? 0, list[i + 1] ?? 0, list[i + 2] ?? 0]);
    return out;
}

export function parseNavMesh(bytes: Uint8Array): NavMesh {
    const xml = decode(bytes);
    const vertexCount = number(section(xml, 'VertsNum').replace('<VertsNum>', ''), 'VertsNum');
    const faceCount = number(section(xml, 'FacesNum').replace('<FacesNum>', ''), 'FacesNum');
    const vertexXml = section(xml, 'TagVertex');
    const xs = values(vertexXml, 'x');
    const ys = values(vertexXml, 'y');
    const zs = values(vertexXml, 'z');
    if (xs.length !== vertexCount || ys.length !== vertexCount || zs.length !== vertexCount)
        throw new Error(`navigation mesh: ${xs.length} vertices, its header says ${vertexCount}`);
    const vertices = xs.map((x, i): [number, number, number] => [x, ys[i] ?? 0, zs[i] ?? 0]);
    const faces = triples(values(section(xml, 'TagVertexIndex'), 'VertexIndex'), 'faces');
    if (faces.length !== faceCount)
        throw new Error(`navigation mesh: ${faces.length} faces, its header says ${faceCount}`);
    for (const f of faces)
        if (f.some(v => !Number.isInteger(v) || v < 0 || v >= vertexCount)) throw new Error('navigation mesh: a face names no vertex');
    return { vertices, faces };
}

/** The navigation mesh a stage loads (`<NavigationMesh><Name>`), if it has one. */
export function findNavMeshName(stageXml: Uint8Array): string | undefined {
    const m = /<NavigationMesh>\s*<Name>([^<]+)<\/Name>/.exec(decode(stageXml));
    return m?.[1]?.trim();
}

/** The set files a stage loads, in its order. */
export function setFileNames(stageXml: Uint8Array): string[] {
    return [...decode(stageXml).matchAll(/<FileName>([^<]+\.set\.xml)<\/FileName>/g)].map(m => (m[1] ?? '').trim());
}

/** The objects of the given types in a set file, with their positions. */
export function readSetObjects(bytes: Uint8Array, types: ReadonlySet<string>): SetObject[] {
    const xml = decode(bytes);
    const out: SetObject[] = [];
    for (const type of types) {
        for (const m of xml.matchAll(new RegExp(`<${type}>([\\s\\S]*?)</${type}>`, 'g'))) {
            const body = m[1] ?? '';
            const position = section(body, 'Position');
            const coord = (axis: string) => {
                const v = values(position, axis);
                if (v.length !== 1) throw new Error(`${type}: a position with ${v.length} ${axis}`);
                return v[0] ?? 0;
            };
            const index = values(body, 'Index');
            out.push({ type, index: index[0], position: [coord('x'), coord('y'), coord('z')] });
        }
    }
    return out;
}
