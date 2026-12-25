import type { PadId, ReferenceRow } from '@gameslate/sdk';

/*
 * The Ref manual's text (manual.ts wires when each entry shows), in our own words from the
 * sources the commit names; `gameslate-plugin overlap` finds no run of 6 or more words shared with
 * them. Names of characters, places, enemies and bosses only; no game text.
 *
 * The controls are the Xbox 360's, each row a button that two Xbox 360 sources (StrategyWiki's
 * controls page and the Sonic Wiki Zone's) name alike and the PlayStation 3 manual puts on the
 * button they pair with it; a move whose button fails that is left out (README, Limitations).
 */

/** A part of the story: the eight countries in the story's order, Eggmanland, then the last battle. */
export type SuStoryStage =
    | 'apotos'
    | 'spagonia'
    | 'mazuri'
    | 'holoska'
    | 'chun-nan'
    | 'shamar'
    | 'empire-city'
    | 'adabat'
    | 'eggmanland'
    | 'last-battle';

export interface SuManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** Someone the story meets: shown once the part they are first met in is reached. */
export interface SuPerson {
    readonly id: string;
    readonly title: string;
    readonly metIn: SuStoryStage;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

/** The parts of the story with a stage to clear. */
export type SuEnemyStage = Exclude<SuStoryStage, 'last-battle'>;

/** A kind of enemy: named once a stage that places it is cleared (manual.ts). */
export interface SuEnemy {
    readonly id: string;
    readonly title: string;
    /** when it's fought: the Werehog's stages, by night, or Sonic's, by day */
    readonly form: 'day' | 'night';
    /** the countries whose first act (and Eggmanland, whose stage) places it, from the disc's
     * own set files (enemies.disc.test.ts), in the story's order */
    readonly placedIn: readonly SuEnemyStage[];
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

/** A boss: named once its clear flag is set (manual.ts). `stage` is the country (or Eggmanland)
 * whose boss it is, `form` who fights it there: Sonic by day, the Werehog by night. */
export interface SuBoss {
    readonly id: string;
    readonly title: string;
    readonly stage: Extract<SuStoryStage, 'spagonia' | 'mazuri' | 'holoska' | 'chun-nan' | 'shamar' | 'adabat' | 'eggmanland'>;
    readonly form: 'day' | 'night';
    readonly summary: string;
}

export interface SuHowTo {
    readonly id: string;
    readonly title: string;
    /** a form with moves of its own: its own drawing of the pad */
    readonly pad?: PadId;
    readonly summary?: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const SU_BACKSTORY: ReadonlyArray<{ readonly id: string } & SuManualText> = [
    {
        id: 'opening',
        title: 'Why Sonic changes at night',
        summary: 'The Werehog, the broken planet and the dead Emeralds all come from one trap.',
        notes: [
            'After dark Sonic turns into the Werehog: slow, but far stronger, with long stretchy arms. It is the energy of Dark Gaia, a monster that slept inside the planet, still clinging to him.',
            'Eggman set it all up: a trap in space stripped Sonic’s Super form and the seven Chaos Emeralds’ power, and the doctor used that power to crack the planet open and free Dark Gaia.',
        ],
    },
    {
        id: 'landing',
        title: 'A fall to earth',
        summary: 'How Sonic picks up a travelling companion with no memory.',
        notes: [
            'Chip is Sonic’s companion and guide for the whole trip. They meet in Apotos, where Sonic crash-lands, and Chip has no idea who he is.',
            'Sonic names him after the chocolate chip sundae he has just tasted, and the two set out to mend the broken world and learn where Chip comes from.',
        ],
    },
];

export const SU_STORY: Readonly<Record<SuStoryStage, SuManualText>> = {
    apotos: {
        title: 'The island town',
        summary: 'Sonic and Chip start on a sunny Mediterranean-style island.',
        notes: [
            'Sonic lands on Apotos, a Greek-style island town. He and Chip ask around, hoping someone knows who Chip is.',
        ],
    },
    spagonia: {
        title: 'The professor’s lab',
        summary: 'A city of old rooftops, home of the man who might know what is going on.',
        notes: [
            'Tails has a name for them: Professor Pickle, who studies the ancient Gaia Manuscripts. He flies the pair to Spagonia to ask him what is happening to the world.',
            'The lab turns out to be empty, because Eggman has taken the professor.',
        ],
    },
    mazuri: {
        title: 'Savanna',
        summary: 'Sonic reaches a dry savanna land in search of its temple.',
        notes: ['Mazuri is all villages and open grassland under a hot sun. Its Gaia temple is the reason for the trip.'],
    },
    holoska: {
        title: 'Snow and ice',
        summary: 'Sonic reaches a snowy land in search of the next temple.',
        notes: [
            'Holoska is a land of snow and ice, and one more place where a Gaia temple waits for its Chaos Emerald.',
        ],
    },
    'chun-nan': {
        title: 'The road east',
        summary: 'The hunt for temples reaches a land in the style of imperial China.',
        notes: ['Chun-nan is a land of mountains, temples and pagodas, and one of its temples is a Gaia temple.'],
    },
    shamar: {
        title: 'Desert city',
        summary: 'Sonic arrives in a sun-baked city in search of another temple.',
        notes: ['Shamar is a hot desert city built in the style of the Middle East, and another Gaia temple hides there.'],
    },
    'empire-city': {
        title: 'Concrete jungle',
        summary: 'A skyscraper city, in the style of New York, is the next stop.',
        notes: ['Empire City is all skyscrapers and busy streets. Even here, a Gaia temple waits for an Emerald.'],
    },
    adabat: {
        title: 'Island village',
        summary: 'The search goes on to a tropical island in Southeast Asian style.',
        notes: ['Adabat is a land of jungle, rivers and cliffs, and the last country Sonic and Chip visit before the final temple.'],
    },
    eggmanland: {
        title: 'Eggman’s empire',
        summary: 'The last temple lies beneath Eggman’s own empire.',
        notes: [
            'One temple is left, and Eggman has built his whole empire, Eggmanland, over it, on the last piece of the world still adrift. Sonic and Chip have to fight their way through.',
            'Chip knows now what he is: Light Gaia, who rebuilds whatever Dark Gaia breaks. It came back to him in Adabat’s temple.',
        ],
    },
    'last-battle': {
        title: 'Light against dark',
        summary: 'The monster rises at the core, and Chip brings out a giant of his own.',
        notes: [
            'Sonic is himself again for the final fight. Down at the planet’s core Dark Gaia rises and pulls its dark power back out of him. Eggman hoped to command it; it flicks him away instead.',
            'Chip answers by summoning every Gaia temple. They lock together into a stone giant, the Gaia Colossus, for him to fight with.',
        ],
    },
};

export const SU_PEOPLE: readonly SuPerson[] = [
    {
        id: 'sonic',
        title: 'Sonic the Hedgehog',
        metIn: 'apotos',
        summary: 'The hero, a speedster who turns into a Werehog at night.',
        where: 'You play him from the start.',
        notes: ['He thinks his fall may be why Chip lost his memory, so he sets out to help.'],
    },
    {
        id: 'chip',
        title: 'Chip',
        metIn: 'apotos',
        summary: 'A small creature with no memory, who loves chocolate.',
        where: 'First met in Apotos, where Sonic lands.',
        notes: ['Sonic named him after a sundae. He travels with Sonic to find out who he really is.'],
    },
    {
        id: 'eggman',
        title: 'Doctor Eggman',
        metIn: 'apotos',
        summary: 'A scheming scientist who set the trap that wrecked the world.',
        where: 'He is behind the opening in space.',
        notes: ['He means to use Dark Gaia’s power to build an empire of his own.'],
    },
    {
        id: 'tails',
        title: 'Tails',
        metIn: 'spagonia',
        summary: 'Sonic’s two-tailed friend, a clever pilot and inventor.',
        where: 'First met as the world map opens, on the way to Spagonia.',
        notes: ['He flies Sonic and Chip around in his biplane and stays in a support role: you never play him.'],
    },
    {
        id: 'professor-pickle',
        title: 'Professor Pickle',
        metIn: 'spagonia',
        summary: 'A scholar of old texts who tells Sonic what to do.',
        where: 'His laboratory is in Spagonia, where Sonic goes to find him.',
        notes: ['He studies the Gaia Manuscripts, the old texts about the temples.'],
    },
    {
        id: 'professor-pickles-assistant',
        title: 'Pickle’s assistant',
        metIn: 'spagonia',
        summary: 'The professor’s helper, who is troubled by Dark Gaia at night.',
        where: 'First met in a back alley of Spagonia.',
    },
    {
        id: 'amy',
        title: 'Amy Rose',
        metIn: 'spagonia',
        summary: 'Sonic’s friend who is always chasing after him.',
        where: 'She turns up on Sonic’s travels.',
    },
];

export const SU_ENEMIES: readonly SuEnemy[] = [
    {
        id: 'nightmare',
        title: 'Nightmare',
        form: 'night',
        placedIn: ['apotos', 'spagonia', 'holoska', 'chun-nan', 'shamar', 'empire-city', 'adabat'],
        summary: 'A common brawler made by Dark Gaia.',
        where: 'By night.',
    },
    {
        id: 'dark-fright',
        title: 'Dark Fright',
        form: 'night',
        placedIn: ['apotos', 'chun-nan', 'shamar'],
        summary: 'A bouncing round creature that comes in packs.',
        where: 'By night.',
    },
    {
        id: 'killer-bee',
        title: 'Killer Bee',
        form: 'night',
        placedIn: ['chun-nan', 'shamar'],
        summary: 'A fast flyer that stings and dodges your swings.',
        where: 'By night.',
    },
    {
        id: 'interceptor',
        title: 'Interceptor',
        form: 'day',
        placedIn: ['chun-nan', 'empire-city', 'adabat'],
        summary: 'A big robot with two heavy arms.',
        where: 'By day.',
    },
    {
        id: 'deep-nightmare',
        title: 'Deep Nightmare',
        form: 'night',
        placedIn: ['apotos', 'holoska', 'chun-nan', 'shamar', 'empire-city', 'adabat'],
        summary: 'A bigger, smarter Nightmare.',
        where: 'By night.',
    },
    {
        id: 'dark-bat',
        title: 'Dark Bat',
        form: 'night',
        placedIn: ['apotos', 'spagonia', 'mazuri', 'chun-nan', 'adabat', 'eggmanland'],
        summary: 'A flyer that does no harm and is used as a swinging perch.',
        where: 'By night.',
    },
    {
        id: 'dark-bat-sniper',
        title: 'Dark Bat Sniper',
        form: 'night',
        placedIn: ['mazuri', 'chun-nan', 'shamar', 'eggmanland'],
        summary: 'A pink bat that fires energy shots from a distance.',
        where: 'By night.',
    },
    {
        id: 'cure-master',
        title: 'Cure Master',
        form: 'night',
        placedIn: ['holoska', 'chun-nan', 'shamar', 'eggmanland'],
        summary: 'A wizard in a purple cloak, named for its cures.',
        where: 'By night.',
    },
    {
        id: 'power-master',
        title: 'Power Master',
        form: 'night',
        placedIn: ['holoska', 'chun-nan', 'shamar', 'eggmanland'],
        summary: 'A wizard in a blue cloak, named for its power.',
        where: 'By night.',
    },
    {
        id: 'fright-master',
        title: 'Fright Master',
        form: 'night',
        placedIn: ['chun-nan'],
        summary: 'A wizard in a green-blue cloak that brings in extra enemies.',
        where: 'By night.',
    },
    {
        id: 'little-rex',
        title: 'Little Rex',
        form: 'night',
        placedIn: ['apotos', 'spagonia', 'mazuri', 'holoska', 'chun-nan', 'empire-city', 'adabat'],
        summary: 'A small, barking creature that chases you in groups.',
        where: 'By night.',
    },
    {
        id: 'titan',
        title: 'Titan',
        form: 'night',
        placedIn: ['apotos', 'shamar', 'empire-city', 'adabat', 'eggmanland'],
        summary: 'A giant that swings a huge club.',
        where: 'By night.',
    },
    {
        id: 'fire-master',
        title: 'Fire Master',
        form: 'night',
        placedIn: ['shamar'],
        summary: 'A burning wizard that charges straight at you.',
        where: 'By night.',
    },
    {
        id: 'lightning-master',
        title: 'Lightning Master',
        form: 'night',
        placedIn: ['eggmanland'],
        summary: 'Its lightning leaves you dazed; the one in the green cloak.',
        where: 'By night.',
    },
    {
        id: 'big-mother',
        title: 'Big Mother',
        form: 'night',
        placedIn: ['spagonia', 'chun-nan', 'adabat'],
        summary: 'A hulking brute that keeps releasing little enemies.',
        where: 'By night.',
    },
    {
        id: 'thunder-bat',
        title: 'Thunder Bat',
        form: 'night',
        placedIn: ['mazuri', 'chun-nan', 'eggmanland'],
        summary: 'A green bat whose lightning leaves you dazed.',
        where: 'By night.',
    },
];

/*
 * Each country's boss, and Eggmanland's: the name, the country and who fights it, where the Sonic
 * Wiki Zone's table (this release, on Xbox 360 and PS3) and the Wii release's GameFAQs
 * guides (angnix's boss tips, kylohk's stage lists) agree. The fights themselves differ between
 * the releases, so no tip is given (README, Limitations).
 */
export const SU_BOSSES: readonly SuBoss[] = [
    {
        id: 'egg-devil-ray',
        title: 'Egg Devil Ray',
        stage: 'spagonia',
        form: 'day',
        summary: 'An Eggman machine named after the great ray of the sea.',
    },
    {
        id: 'egg-beetle',
        title: 'Egg Beetle',
        stage: 'mazuri',
        form: 'day',
        summary: 'An Eggman machine whose claws try to pinch Sonic.',
    },
    {
        id: 'dark-moray',
        title: 'Dark Moray',
        stage: 'holoska',
        form: 'night',
        summary: 'A great eel-like beast.',
    },
    {
        id: 'dark-gaia-phoenix',
        title: 'Dark Gaia Phoenix',
        stage: 'chun-nan',
        form: 'night',
        summary: 'A great bird wrapped in flames.',
    },
    {
        id: 'dark-guardian',
        title: 'Dark Guardian',
        stage: 'shamar',
        form: 'night',
        summary: 'A hulking brute that swings a heavy weapon.',
    },
    {
        id: 'egg-lancer',
        title: 'Egg Lancer',
        stage: 'adabat',
        form: 'day',
        summary: 'A tougher Eggman machine than the ones before it.',
    },
    {
        id: 'egg-dragoon',
        title: 'Egg Dragoon',
        stage: 'eggmanland',
        form: 'night',
        summary: 'Eggman’s own war machine, waiting in his empire.',
    },
];

export const SU_HOW_TO_PLAY: readonly SuHowTo[] = [
    {
        id: 'sonic',
        title: 'By day: Sonic',
        pad: 'xbox',
        summary: 'Fast stages: run, boost and chain attacks, with rings as your health.',
        rows: [
            { label: 'Run', detail: 'Left stick', buttons: ['L3'] },
            { label: 'Turn the camera', detail: 'Right stick', buttons: ['R3'] },
            { label: 'Jump', detail: 'A', buttons: ['A'] },
            { label: 'Wall jump', detail: 'A, running at a wall', buttons: ['A'], when: ['running'] },
            { label: 'Sonic Boost', detail: 'X', buttons: ['X'] },
            { label: 'Homing attack', detail: 'X, in the air', buttons: ['X'], when: ['in the air'] },
            { label: 'Crouch', detail: 'B', buttons: ['B'] },
            { label: 'Slide', detail: 'B, on the run', buttons: ['B'], when: ['running'] },
            { label: 'Foot sweep', detail: 'B, pressed again and again', buttons: ['B'], when: ['tapped fast'] },
            { label: 'Stomp', detail: 'B, in the air', buttons: ['B'], when: ['in the air'] },
            { label: 'Drift', detail: 'Hold B while steering left or right', buttons: ['B'], when: ['held', 'with a direction'] },
        ],
    },
    {
        id: 'werehog',
        title: 'By night: the Werehog',
        pad: 'xbox',
        summary: 'Slow brawling: fight Dark Gaia’s creatures and climb with stretching arms.',
        rows: [
            { label: 'Walk', detail: 'Left stick', buttons: ['L3'] },
            { label: 'Turn the camera', detail: 'Right stick', buttons: ['R3'] },
            { label: 'Jump', detail: 'A', buttons: ['A'] },
            { label: 'Jump again', detail: 'A, in the air', buttons: ['A'], when: ['in the air'] },
            { label: 'Grab a ledge, pole or enemy', detail: 'B', buttons: ['B'], when: ['at the right spot'], short: 'Grab' },
            { label: 'Circular attacks', detail: 'X', buttons: ['X'] },
        ],
    },
    { id: 'menus', title: 'Menus', rows: [
            { label: 'Choose', detail: 'A', buttons: ['A'], when: ['in a menu'] },
        ] },
    {
        id: 'day-and-night',
        title: 'Day, night and medals',
        summary: 'Sonic runs by day, the Werehog fights by night, and the towns are yours to explore.',
        notes: [
            'By day you play Sonic, who is quick and handles speed levels. By night he becomes the Werehog, who is slower and stronger and fights his way through.',
            'Between levels you can walk the towns and talk to the people in them. What you find can depend on whether it is day or night, and on the world map you can move time on to switch between the two.',
            'Sun Medals and Moon Medals are hidden in the levels and in the towns.',
            'Rings are Sonic’s health by day: a hit scatters them. They also feed his boost. The Werehog’s health is refilled by rings, and a hit does not scatter them.',
        ],
    },
];
