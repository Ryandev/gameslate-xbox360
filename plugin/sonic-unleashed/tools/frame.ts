/* The square every map is drawn in, and how the world is laid on it: seen from above, x right, z
 * down the page. */
export const VIEW = 1000;

export interface Affine {
    readonly scale: number;
    readonly tx: number;
    readonly ty: number;
}
