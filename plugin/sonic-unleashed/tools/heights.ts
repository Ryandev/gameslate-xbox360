/*
 * The ground with its heights, beside a map's drawing, so the app shades it by its height relative
 * to the player (the core's MAP-65 to MAP-92). The drawing's own ground layers stay what an app
 * without heights, or a device without WebGL2, shows.
 */
import { encodeHeights, type FloorplanDrawingOutput, type FloorplanLayer } from '@mabelguide/sdk';
import type { Tile } from './tiles.js';

/** The ground's outline under the shaded ground, which covers its inner half: it keeps the darkest
 * ground apart from the page. */
const SHADED_EDGE = '#6e7586';

export type Heights = NonNullable<FloorplanDrawingOutput['heights']>;

/** Floors with their heights. The grey stops changing `reach` above or below the player, in the
 * world's units. No walls: the collision doesn't say which the game shows and which only stop the
 * player, unseen. */
export const heightsOf = (tiles: readonly Tile[], reach: number): Heights => ({
    data: encodeHeights({ triangles: tiles.map(t => t.flat()), walls: [] }),
    reach,
});

export const shadedEdge = (paths: string[], strokeWidth: number): FloorplanLayer => ({ stroke: SHADED_EDGE, strokeWidth, lineCap: 'round', paths });
