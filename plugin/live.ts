import type { PluginModule } from '@mabelguide/sdk/plugin';
import { suPack } from './sonic-unleashed/pack.js';
import { suSource } from './sonic-unleashed/source.js';

const plugin: PluginModule = { id: 'xbox360', packs: [suPack], sources: [suSource] };
export default plugin;
