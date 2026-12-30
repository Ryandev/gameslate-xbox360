import type { CatalogueChip, Condition } from '@mabelguide/sdk';
import { findStage, SU_STAGE_NAMES, SU_WORLD_MAP, type SuStageKind } from './places.js';

/*
 * Chips for the moment the player is in, in our own words. Each asks the AI about what the
 * state already shows (the place and the form): none names a stage, boss or story turn the
 * player hasn't reached, so none needs a reveal.
 */

/* the places of every stage of a kind, each once */
const placesOf = (kind: SuStageKind): string[] => [
    ...new Set(
        SU_STAGE_NAMES.flatMap(name => {
            const stage = findStage(name);
            return stage?.kind === kind ? [stage.place.id] : [];
        }),
    ),
];

const atAny = (ids: readonly string[]): Condition => ({ any: ids.map(at => ({ at })) });

const IN_TOWN = atAny(placesOf('town'));
/* every act by day and by night (a stage's first act is a place each way, SU-24): the form tells
 * Sonic from the Werehog */
const IN_ACTION = atAny(placesOf('action'));

export const SU_CHIPS: CatalogueChip[] = [
    {
        id: 'town-medals',
        label: 'Medals in {location}?',
        prompt: 'I’m in {location}. Where are the Sun and Moon Medals in this town at this time of day, and how do I reach the ones on rooftops?',
        when: IN_TOWN,
    },
    {
        id: 'town-people',
        label: 'Who to talk to here?',
        prompt: 'I’m in {location}. Which townspeople should I talk to now, and do any of them have a task or a hint for me?',
        when: IN_TOWN,
    },
    {
        id: 'day-rank',
        label: 'A better rank here?',
        prompt: 'I’m playing {location} as Sonic by day. How do I get a better rank here: where are the faster routes and the rings worth taking?',
        when: { all: [IN_ACTION, { variant: 'day' }] },
    },
    {
        id: 'night-fights',
        label: 'Fighting as the Werehog',
        prompt: 'I’m playing {location} as the Werehog. How do I handle the enemies here, and which moves or combos work best against them?',
        when: { all: [IN_ACTION, { variant: 'night' }] },
    },
    {
        id: 'where-next',
        label: 'Where next?',
        prompt: 'I’m on the World Map. From what I’ve done so far, where should I go next, and what do I need first?',
        when: { at: SU_WORLD_MAP.id },
    },
];
