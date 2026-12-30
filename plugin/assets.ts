import type { PluginAssetsModule } from '@mabelguide/sdk/plugin';
import { suExtractor } from './sonic-unleashed/tools/assets.js';

/* What the cog's extraction jobs build from the player's own disc images: Sonic Unleashed's pictures and its towns' and day acts' maps. */
const plugin: PluginAssetsModule = {
    id: 'xbox360',
    extractors: new Map([['sonic-unleashed', suExtractor]]),
};
export default plugin;
