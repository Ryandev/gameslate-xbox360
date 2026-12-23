/*
 * The Hedgehog engine's XML files a town is drawn and pinned from, read from the player's disc:
 * a navigation mesh (`*.NAVI.XML`: the floor the townsfolk walk), a stage's `Stage.stg.xml` (which
 * mesh and set files it loads) and its set files (`*.set.xml`: each object's type and position).
 * Only the few tags read here are parsed, each refusing a malformed number.
 */
import { latin1 } from './disc.js';

/* The file's text without its comments: the game's files keep old values commented out (Dragon
 * Road's stage keeps a mission's start in one, inside <Position>), which the game never reads. */
const decode = (bytes: Uint8Array): string => latin1(bytes).replace(/<!--[\s\S]*?-->/g, '');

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

/** The collision files a stage names (`<RigidBodyContainer>`), as its archive holds them, each once. */
export function collisionFileNames(stageXml: Uint8Array): string[] {
    return [...new Set([...decode(stageXml).matchAll(/<RigidBodyContainer>([^<]+)<\/RigidBodyContainer>/g)].map(m => `${(m[1] ?? '').trim()}.phy.hkx`))];
}

/** The set files a stage loads, in its order. */
export function setFileNames(stageXml: Uint8Array): string[] {
    return [...decode(stageXml).matchAll(/<FileName>([^<]+\.set\.xml)<\/FileName>/g)].map(m => (m[1] ?? '').trim());
}

/* An object placed several times (a line of rings) lists its copies in `<MultiSetParam>`, each an
 * `<Element>` with its own `<Index>` and `<Position>`; the set file's fields are in name order, so
 * the copies come before the object's own position and index, and are cut out before reading them. */
const MULTI_SET = /<MultiSetParam>[\s\S]*?<\/MultiSetParam>/;

function placedAt(type: string, body: string): SetObject {
    const position = section(body, 'Position');
    const coord = (axis: string) => {
        const v = values(position, axis);
        if (v.length !== 1) throw new Error(`${type}: a position with ${v.length} ${axis}`);
        return v[0] ?? 0;
    };
    const index = values(body, 'Index');
    return { type, index: index[0], position: [coord('x'), coord('y'), coord('z')] };
}

/** An object's own placement, its copies aside. */
const setObject = (type: string, body: string): SetObject => placedAt(type, body.replace(MULTI_SET, ''));

/** An object's own placement, then each copy's. */
function setObjectAndCopies(type: string, body: string): SetObject[] {
    const copies = MULTI_SET.exec(body)?.[0] ?? '';
    return [setObject(type, body), ...[...copies.matchAll(/<Element>([\s\S]*?)<\/Element>/g)].map(e => placedAt(type, e[1] ?? ''))];
}

/** The objects of the given types in a set file, with their positions. */
export function readSetObjects(bytes: Uint8Array, types: ReadonlySet<string>): SetObject[] {
    const xml = decode(bytes);
    return [...types].flatMap(type => [...xml.matchAll(new RegExp(`<${type}>([\\s\\S]*?)</${type}>`, 'g'))].map(m => setObject(type, m[1] ?? '')));
}

/** The objects whose types match, in the file's order, each with its copies: each element of the
 * file's `<SetObject>` is one object, its tag its type (an object's own fields are inside it, so
 * they never match). */
export function readSetObjectsMatching(bytes: Uint8Array, types: RegExp): SetObject[] {
    const xml = section(decode(bytes), 'SetObject');
    return [...xml.matchAll(/<([A-Za-z_][\w]*)>([\s\S]*?)<\/\1>/g)].flatMap(m => {
        const type = m[1] ?? '';
        return types.test(type) ? setObjectAndCopies(type, m[2] ?? '') : [];
    });
}

/** A set file a stage lists, and whether the stage turns its objects on as it starts
 * (`<IsGameActive>`; a layer without one, or `false`, is off until something turns it on). */
export interface SetLayer {
    readonly fileName: string;
    readonly active: boolean;
}

/** The set files a stage lists, each once, in its order, with whether each starts on. */
export function readSetLayers(stageXml: Uint8Array): SetLayer[] {
    const layers = new Map<string, SetLayer>();
    for (const m of decode(stageXml).matchAll(/<Layer>([\s\S]*?)<\/Layer>/g)) {
        const body = m[1] ?? '';
        const fileName = /<FileName>([^<]+\.set\.xml)<\/FileName>/.exec(body)?.[1]?.trim();
        /* a layer naming no set file loads nothing */
        if (!fileName) continue;
        const active = /<IsGameActive>\s*true\s*<\/IsGameActive>/.test(body);
        /* a file listed twice (a second <SetData>) is one file: on if either listing turns it on */
        layers.set(fileName, { fileName, active: active || (layers.get(fileName)?.active ?? false) });
    }
    return [...layers.values()];
}

/** Who a stage starts, by its tag in the stage file: Sonic by day, the Werehog (`Evil`) by night. */
export type StartTag = 'Sonic' | 'Evil';

/** Where a stage starts its player: read; not given; or given in numbers that aren't plain ones
 * (Skyscraper Scamper's night stage writes "-7.8.0f"), which the game reads its own way. */
export type StartPosition = { readonly kind: 'read'; readonly at: Vec3 } | { readonly kind: 'none' } | { readonly kind: 'unreadable' };

/* a decimal as the stage files write their starts: no exponent, no hex, no suffix */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** Where a stage starts its player (`<Sonic><Position>`, `<Evil><Position>`), if it says. */
export function findStartPosition(stageXml: Uint8Array, tag: StartTag): StartPosition {
    const player = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(decode(stageXml))?.[1];
    if (player === undefined || !player.includes('<Position>')) return { kind: 'none' };
    const position = section(player, 'Position');
    const at: number[] = [];
    for (const axis of ['x', 'y', 'z']) {
        const found = [...position.matchAll(new RegExp(`<${axis}>([^<]*)</${axis}>`, 'g'))].map(m => m[1] ?? '');
        if (found.length !== 1) throw new Error(`the stage's start: a position with ${found.length} ${axis}`);
        const text = found[0] ?? '';
        if (!PLAIN_NUMBER.test(text.trim())) return { kind: 'unreadable' };
        at.push(Number(text.trim()));
    }
    return { kind: 'read', at: [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0] };
}

/** The path files a stage loads (`<Path><Container>`), as file names, each once. */
export function pathFileNames(stageXml: Uint8Array): string[] {
    const names = [...decode(stageXml).matchAll(/<Path>([\s\S]*?)<\/Path>/g)].flatMap(m =>
        [...(m[1] ?? '').matchAll(/<Container>([^<]+)<\/Container>/g)].map(c => `${(c[1] ?? '').trim()}.path.xml`),
    );
    return [...new Set(names)];
}

export type Vec3 = readonly [number, number, number];

/** A spline's knot in the world: the point and its Bézier handles either side. */
export interface Knot {
    readonly point: Vec3;
    readonly in: Vec3;
    readonly out: Vec3;
}

/** A path of a stage's path file: its name and its splines (two for a lane's two edges), in the
 * world. */
export interface StagePath {
    readonly name: string;
    readonly splines: ReadonlyArray<readonly Knot[]>;
}

function vector(text: string, what: string): Vec3 {
    const parts = text.trim().split(/\s+/);
    if (parts.length !== 3) throw new Error(`${what}: "${text.slice(0, 40)}" is not three numbers`);
    const [x, y, z] = parts.map(p => number(p, what));
    return [x ?? 0, y ?? 0, z ?? 0];
}

/** One tag's text in an element, which it must hold exactly once. */
function only(xml: string, tag: string, what: string): string {
    const found = [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'g'))];
    if (found.length !== 1) throw new Error(`${what}: ${found.length} <${tag}>`);
    return found[0]?.[1] ?? '';
}

/** A node's placement: scale, then the rotation (a quaternion written x y z w), then the move. */
function placement(node: string, what: string): (v: Vec3) => Vec3 {
    const [tx, ty, tz] = vector(only(node, 'translate', what), `${what} translate`);
    const [sx, sy, sz] = vector(only(node, 'scale', what), `${what} scale`);
    const q = only(node, 'rotate', what).trim().split(/\s+/).map(p => number(p, `${what} rotate`));
    if (q.length !== 4) throw new Error(`${what} rotate: ${q.length} numbers, not a quaternion's 4`);
    const [x, y, z, w] = [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1];
    return ([px, py, pz]) => {
        const [vx, vy, vz] = [px * sx, py * sy, pz * sz];
        /* v + 2w(q×v) + 2q×(q×v), for a unit quaternion */
        const [cx, cy, cz] = [2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)];
        return [vx + w * cx + (y * cz - z * cy) + tx, vy + w * cy + (z * cx - x * cz) + ty, vz + w * cz + (x * cy - y * cx) + tz];
    };
}

/** A path file's paths (`<SonicPath>`: geometries of splines, each placed in the world by the scene
 * node that instances it), in the world. */
export function parseStagePaths(bytes: Uint8Array): StagePath[] {
    const xml = decode(bytes);
    const geometries = new Map<string, string>();
    for (const g of xml.matchAll(/<geometry id="([^"]+)"[^>]*>([\s\S]*?)<\/geometry>/g)) geometries.set(g[1] ?? '', g[2] ?? '');
    return [...xml.matchAll(/<node id="([^"]+)"[^>]*>([\s\S]*?)<\/node>/g)].map(n => {
        const name = n[1] ?? '';
        const body = n[2] ?? '';
        const url = /<instance url="#([^"]+)"/.exec(body)?.[1];
        if (!url) throw new Error(`path ${name}: no instance`);
        const geometry = geometries.get(url);
        if (geometry === undefined) throw new Error(`path ${name}: no geometry ${url}`);
        const place = placement(body, `path ${name}`);
        const splines = [...geometry.matchAll(/<spline3d[^>]*>([\s\S]*?)<\/spline3d>/g)].map(s =>
            [...(s[1] ?? '').matchAll(/<knot[^>]*>([\s\S]*?)<\/knot>/g)].map(k => {
                const knot = k[1] ?? '';
                const at = (tag: string) => place(vector(only(knot, tag, `path ${name} knot`), `path ${name} ${tag}`));
                return { point: at('point'), in: at('invec'), out: at('outvec') };
            }),
        );
        return { name, splines };
    });
}
