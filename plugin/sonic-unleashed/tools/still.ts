/*
 * A character's still picture: its model (tools/model.ts) stood in a pose (tools/pose.ts), seen
 * from in front and a little to one side, lit from above, with nothing behind it. Drawn at a few
 * times its size and shrunk, so its edges are smooth; no game data is here.
 *
 * The solid meshes are drawn first, by depth alone; each pixel's picture is looked up once, for the
 * mesh in front, since the asset sandbox is an interpreter and looking up is the slow part.
 */
import type { Rgba } from './dds.js';
import type { Material, Matrix as Move, Mesh, Vertex } from './model.js';

type Vec3 = readonly [number, number, number];

/** A model's meshes with what moves each of its nodes to where it stands. */
export interface Standing {
    readonly meshes: readonly Mesh[];
    readonly moves: readonly Move[];
}

/** Where it's seen from, in degrees: turned to its left, and from above. */
export interface View {
    readonly turn: number;
    readonly above: number;
}

export interface Look {
    material(name: string): Material;
    /** a material's picture; its absence is a plain colour */
    picture(file: string): Rgba;
}

/** The most a picture's sides may be, in pixels: twice what Ref's opened row draws it in (206 by
 * 142), so each pixel is one of an iPad's. */
export const STILL_WIDTH = 412;
export const STILL_HEIGHT = 284;
/* how many times its size it's drawn at, each way */
const FINER = 2;
const CUTOUT_ALPHA = 128;
const DEGREE = Math.PI / 180;

/* the light: from above, in front and to the left, over an even glow, brighter than full where it
 * falls straight on */
const LIGHT: Vec3 = [-0.45, 0.68, 0.58];
const EVEN = 0.75;
const DIRECT = 0.8;
/* how strongly an edge shines in its material's colour where it turns away, and how fast it fades:
 * the game's night enemies are black all over, and their edges are what shows them */
const EDGE = 150;
const EDGE_FADE = 2.2;
/* the game lights its metal by what it reflects, and there's nothing here to reflect: its dark
 * colours are lifted towards the middle, black staying black */
const LIFT = 0.72;

interface Corner {
    readonly x: number;
    readonly y: number;
    /** towards the viewer */
    readonly z: number;
    readonly light: number;
    /** how far it faces away from the viewer: 0 straight on, 1 side on */
    readonly away: number;
    readonly u: number;
    readonly v: number;
}

/** A vertex moved with its bones, seen from the view's side: x to the right, y up, z nearer. */
function stand(vertex: Vertex, moves: readonly Move[], turn: readonly number[]): Corner {
    const place: [number, number, number] = [0, 0, 0];
    const facing: [number, number, number] = [0, 0, 0];
    for (const [node, weight] of vertex.bones) {
        const m = moves[node];
        if (!m) throw new Error(`a vertex on node ${node} of ${moves.length}`);
        for (let r = 0; r < 3; r++) {
            const [a = 0, b = 0, c = 0, d = 0] = m.slice(r * 4, r * 4 + 4);
            place[r] = (place[r] ?? 0) + weight * (a * vertex.position[0] + b * vertex.position[1] + c * vertex.position[2] + d);
            facing[r] = (facing[r] ?? 0) + weight * (a * vertex.normal[0] + b * vertex.normal[1] + c * vertex.normal[2]);
        }
    }
    const see = (p: readonly number[], r: number) => (turn[r * 3] ?? 0) * (p[0] ?? 0) + (turn[r * 3 + 1] ?? 0) * (p[1] ?? 0) + (turn[r * 3 + 2] ?? 0) * (p[2] ?? 0);
    const length = Math.hypot(facing[0], facing[1], facing[2]) || 1;
    const onto = (see(facing, 0) * LIGHT[0] + see(facing, 1) * LIGHT[1] + see(facing, 2) * LIGHT[2]) / length;
    return { x: see(place, 0), y: see(place, 1), z: see(place, 2), light: EVEN + DIRECT * Math.max(0, onto), away: 1 - Math.min(1, Math.abs(see(facing, 2)) / length), u: vertex.uv[0], v: vertex.uv[1] };
}

function turnOf({ turn, above }: View): number[] {
    const [c, s] = [Math.cos(turn * DEGREE), Math.sin(turn * DEGREE)];
    const [ca, sa] = [Math.cos(above * DEGREE), Math.sin(above * DEGREE)];
    return [c, 0, s, s * sa, ca, -c * sa, -s * ca, sa, c * ca];
}

interface Canvas {
    readonly width: number;
    readonly height: number;
    readonly depth: Float32Array;
    /** which triangle each pixel shows, 1 up; 0 for none */
    readonly front: Uint32Array;
    readonly rgba: Uint8Array;
}

interface Drawn {
    readonly a: Corner;
    readonly b: Corner;
    readonly c: Corner;
    readonly look: { readonly material: Material; readonly picture: Rgba | undefined };
}

/* the pixels a triangle covers, with how near each is and its share of each corner */
function cover(t: Drawn, { width, height }: Canvas, visit: (pixel: number, z: number, b: number, c: number) => void): void {
    const { a, b, c } = t;
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    const [bx, by, cx, cy] = [(c.y - a.y) / area, -(c.x - a.x) / area, -(b.y - a.y) / area, (b.x - a.x) / area];
    for (let y = y0; y <= y1; y++) {
        const dy = y + 0.5 - a.y;
        for (let x = x0; x <= x1; x++) {
            const dx = x + 0.5 - a.x;
            const wb = dx * bx + dy * by;
            const wc = dx * cx + dy * cy;
            if (wb < 0 || wc < 0 || wb + wc > 1) continue;
            visit(y * width + x, a.z + wb * (b.z - a.z) + wc * (c.z - a.z), wb, wc);
        }
    }
}

/* a triangle's colour where it's `b` of the way to its second corner and `c` to its third, lit:
 * its picture's four nearest pixels, mixed (the pictures repeat past their edges) */
function colourAt(t: Drawn, b: number, c: number, out: Float64Array): void {
    const { material, picture } = t.look;
    const light = t.a.light + b * (t.b.light - t.a.light) + c * (t.c.light - t.a.light);
    out.fill(255);
    if (picture) {
        const { width, height, pixels } = picture;
        const x = (t.a.u + b * (t.b.u - t.a.u) + c * (t.c.u - t.a.u)) * width - 0.5;
        const y = (t.a.v + b * (t.b.v - t.a.v) + c * (t.c.v - t.a.v)) * height - 0.5;
        const [fx, fy] = [Math.floor(x), Math.floor(y)];
        const [sx, sy] = [x - fx, y - fy];
        const [x0, y0] = [((fx % width) + width) % width, ((fy % height) + height) % height];
        const [x1, y1] = [(x0 + 1) % width, (y0 + 1) % height];
        const [p, q, r, s] = [(y0 * width + x0) * 4, (y0 * width + x1) * 4, (y1 * width + x0) * 4, (y1 * width + x1) * 4];
        const [wp, wq, wr, ws] = [(1 - sx) * (1 - sy), sx * (1 - sy), (1 - sx) * sy, sx * sy];
        for (let k = 0; k < 4; k++) out[k] = (pixels[p + k] ?? 0) * wp + (pixels[q + k] ?? 0) * wq + (pixels[r + k] ?? 0) * wr + (pixels[s + k] ?? 0) * ws;
    }
    const shine = material.edge ? EDGE * (t.a.away + b * (t.b.away - t.a.away) + c * (t.c.away - t.a.away)) ** EDGE_FADE : 0;
    for (let k = 0; k < 3; k++) out[k] = Math.min(255, 255 * (((out[k] ?? 0) / 255) * (material.colour[k] ?? 1)) ** LIFT * light + shine * (material.edge?.[k] ?? 0));
}

const colour = new Float64Array(4);

function drawSolid(canvas: Canvas, triangles: readonly Drawn[], cutouts: ReadonlySet<Drawn>): void {
    triangles.forEach((t, i) => {
        const cutout = cutouts.has(t);
        cover(t, canvas, (pixel, z, b, c) => {
            if (z <= (canvas.depth[pixel] ?? 0)) return;
            if (cutout) {
                colourAt(t, b, c, colour);
                if ((colour[3] ?? 0) < CUTOUT_ALPHA) return;
            }
            canvas.depth[pixel] = z;
            canvas.front[pixel] = i + 1;
        });
    });
    for (let pixel = 0; pixel < canvas.front.length; pixel++) {
        const t = triangles[(canvas.front[pixel] ?? 0) - 1];
        if (!t) continue;
        const [x, y] = [(pixel % canvas.width) + 0.5 - t.a.x, Math.floor(pixel / canvas.width) + 0.5 - t.a.y];
        const area = (t.b.x - t.a.x) * (t.c.y - t.a.y) - (t.c.x - t.a.x) * (t.b.y - t.a.y);
        colourAt(t, (x * (t.c.y - t.a.y) - y * (t.c.x - t.a.x)) / area, (y * (t.b.x - t.a.x) - x * (t.b.y - t.a.y)) / area, colour);
        canvas.rgba.set([colour[0] ?? 0, colour[1] ?? 0, colour[2] ?? 0, 255], pixel * 4);
    }
}

/* the see-through ones, farthest first, over what's behind them */
function drawClear(canvas: Canvas, triangles: readonly Drawn[]): void {
    const depth = (t: Drawn) => t.a.z + t.b.z + t.c.z;
    for (const t of [...triangles].sort((p, q) => depth(p) - depth(q)))
        cover(t, canvas, (pixel, z, b, c) => {
            if (z <= (canvas.depth[pixel] ?? 0)) return;
            colourAt(t, b, c, colour);
            const at = pixel * 4;
            const under = (canvas.rgba[at + 3] ?? 0) / 255;
            const own = (colour[3] ?? 0) / 255;
            const all = own + under * (1 - own);
            if (all <= 0) return;
            for (let k = 0; k < 3; k++) canvas.rgba[at + k] = ((colour[k] ?? 0) * own + (canvas.rgba[at + k] ?? 0) * under * (1 - own)) / all;
            canvas.rgba[at + 3] = all * 255;
        });
}

/* each FINER x FINER square of pixels to one, a clear one adding nothing but clearness */
function shrink({ width, height, rgba }: Canvas): Rgba {
    const [w, h] = [width / FINER, height / FINER];
    const pixels = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const sum = [0, 0, 0];
            let alpha = 0;
            for (let n = 0; n < FINER * FINER; n++) {
                const at = ((y * FINER + Math.floor(n / FINER)) * width + x * FINER + (n % FINER)) * 4;
                const a = rgba[at + 3] ?? 0;
                alpha += a;
                for (let k = 0; k < 3; k++) sum[k] = (sum[k] ?? 0) + (rgba[at + k] ?? 0) * a;
            }
            if (alpha === 0) continue;
            pixels.set([...sum.map(v => v / alpha), alpha / (FINER * FINER)], (y * w + x) * 4);
        }
    return { width: w, height: h, pixels };
}

/** The picture of a character, as large as fits STILL_WIDTH x STILL_HEIGHT, cut to what it draws. */
export function drawStill({ meshes, moves }: Standing, look: Look, view: View): Rgba {
    const turn = turnOf(view);
    const looks = new Map<string, Drawn['look']>();
    const lookOf = (name: string) => {
        const known = looks.get(name);
        if (known) return known;
        const material = look.material(name);
        const made = { material, picture: material.picture === undefined ? undefined : look.picture(material.picture) };
        looks.set(name, made);
        return made;
    };
    /* a glow lights the air round it, and there's none here */
    const drawn = meshes
        .filter(mesh => mesh.triangles.length > 0 && !lookOf(mesh.material).material.glow)
        .map(mesh => ({ mesh, corners: mesh.vertices.map(v => stand(v, moves, turn)) }));
    let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { mesh, corners } of drawn)
        for (const corner of mesh.triangles.flat().map(i => corners[i])) {
            if (!corner) continue;
            [left, right] = [Math.min(left, corner.x), Math.max(right, corner.x)];
            [low, high] = [Math.min(low, corner.y), Math.max(high, corner.y)];
        }
    if (!(right > left && high > low)) throw new Error('a character with nothing to draw');
    const scale = Math.min(STILL_WIDTH / (right - left), STILL_HEIGHT / (high - low)) * FINER;
    const side = (size: number, most: number) => Math.min(most, Math.max(1, Math.ceil((size * scale) / FINER))) * FINER;
    const [width, height] = [side(right - left, STILL_WIDTH), side(high - low, STILL_HEIGHT)];
    const canvas: Canvas = { width, height, depth: new Float32Array(width * height).fill(-Infinity), front: new Uint32Array(width * height), rgba: new Uint8Array(width * height * 4) };
    const cutouts = new Set<Drawn>();
    const [solid, clear]: [Drawn[], Drawn[]] = [[], []];
    for (const { mesh, corners } of drawn) {
        const placed = corners.map(p => ({ ...p, x: (p.x - left) * scale, y: (high - p.y) * scale, z: p.z * scale }));
        const own = lookOf(mesh.material);
        for (const [i, j, k] of mesh.triangles) {
            const [a, b, c] = [placed[i], placed[j], placed[k]];
            if (!a || !b || !c) continue;
            const t: Drawn = { a, b, c, look: own };
            (mesh.kind === 'clear' ? clear : solid).push(t);
            if (mesh.kind === 'cutout') cutouts.add(t);
        }
    }
    drawSolid(canvas, solid, cutouts);
    drawClear(canvas, clear);
    return shrink(canvas);
}
