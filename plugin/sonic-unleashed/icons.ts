/*
 * The pictures the World Map's panel draws beside its counts (Sonic's head by the lives, a ring
 * by the rings, a Sun and a Moon Medal by the medals), and the Werehog's head, built on the
 * player's PC from their own disc (tools/hud-icons.ts) and served as icons. The ids live here so
 * the pack names them without pulling the asset code into live.js.
 */
export const SU_ICONS = {
    sonic: 'su_sonic',
    werehog: 'su_werehog',
    ring: 'su_ring',
    sunMedal: 'su_sun_medal',
    moonMedal: 'su_moon_medal',
} as const;

export type SuIcon = (typeof SU_ICONS)[keyof typeof SU_ICONS];

/*
 * Ref's pictures of the enemies, the bosses and the people, by their entries' ids: each a still of
 * the character's own model, drawn on the player's PC from their own disc (tools/ref-pictures.ts).
 */
export const suEnemyPicture = (id: string): string => `su_enemy_${id}`;
export const suBossPicture = (id: string): string => `su_boss_${id}`;
export const suPersonPicture = (id: string): string => `su_person_${id}`;
