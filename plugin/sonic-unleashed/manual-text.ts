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

/** A kind of enemy: named once the last battle is reached (manual.ts). */
export interface SuEnemy {
    readonly id: string;
    readonly title: string;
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
    readonly summary?: string;
    readonly rows?: ReadonlyArray<{ readonly label: string; readonly detail: string }>;
    readonly notes?: readonly string[];
}

export const SU_BACKSTORY: ReadonlyArray<{ readonly id: string } & SuManualText> = [
    {
        id: 'opening',
        title: 'A trap in space',
        summary: 'Eggman’s trap breaks the world and turns Sonic into a Werehog by night.',
        notes: [
            'Sonic chases Doctor Eggman through a fleet of warships and draws on all seven Chaos Emeralds to turn Super Sonic. It is a trap. A machine robs him of the Super form and drains the Emeralds dry.',
            'Eggman then fires a huge beam at the planet. It splits the world into pieces and wakes Dark Gaia, a monster that had slept deep inside. The same dark energy changes Sonic: when night falls he becomes the Werehog.',
        ],
    },
    {
        id: 'landing',
        title: 'A fall to earth',
        summary: 'Sonic falls to the planet and meets a little creature who has forgotten everything.',
        notes: [
            'Eggman throws Sonic and the lifeless Emeralds into space, and Sonic falls to Apotos. A friendly little creature is there who cannot remember who he is. Sonic suspects his own fall caused it.',
            'He promises to help find the creature’s past. Over a chocolate chip sundae he gives him the name Chip, and Chip comes along. Sonic’s goal is to put the shattered world back together.',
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
        summary: 'Tails flies Sonic and Chip to a city of rooftops to find Professor Pickle.',
        notes: [
            'Tails suggests that Professor Pickle, an expert on the old Gaia Manuscripts, can explain what is happening to the world, and flies the pair to Spagonia to find him.',
            'The lab turns out to be empty, because Eggman has taken the professor.',
        ],
    },
    mazuri: {
        title: 'Savanna',
        summary: 'Sonic reaches a dry savanna land in search of its temple.',
        notes: ['Mazuri is a dry savanna land of villages and open plains. Sonic and Chip come looking for its Gaia temple.'],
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
        notes: ['Sonic and Chip come to Chun-nan, still looking for the Gaia temples that can bring the Chaos Emeralds back to life.'],
    },
    shamar: {
        title: 'Desert city',
        summary: 'Sonic arrives in a sun-baked city in search of another temple.',
        notes: ['Shamar is a hot desert city built in the style of the Middle East. Sonic and Chip come looking for its temple.'],
    },
    'empire-city': {
        title: 'Concrete jungle',
        summary: 'A skyscraper city, in the style of New York, is the next stop.',
        notes: ['Empire City is a big modern city of skyscrapers. Sonic arrives still hunting for the Gaia temples that can bring the Chaos Emeralds back to life.'],
    },
    adabat: {
        title: 'Island village',
        summary: 'The search goes on to a tropical island in Southeast Asian style.',
        notes: ['Adabat is a land of jungle, rivers and cliffs. Sonic and Chip come looking for its Gaia temple.'],
    },
    eggmanland: {
        title: 'Eggman’s empire',
        summary: 'The last temple lies beneath Eggman’s own empire.',
        notes: [
            'In the temple on Adabat, Chip’s memory came back. He is Light Gaia, the opposite of Dark Gaia: it breaks the planet, and his job is to put it back together. Eggman woke them both too early, which is why Chip forgot.',
            'Eggman has built his empire on the last loose piece of the world, over the final Gaia temple. Sonic and Chip have to get through it.',
        ],
    },
    'last-battle': {
        title: 'Light against dark',
        summary: 'Dark Gaia rises whole, and Chip calls the temples together.',
        notes: [
            'After the fight in Eggmanland, Dark Gaia appears in full. It shrugs Eggman aside and takes back the dark power that made Sonic the Werehog, leaving him himself again.',
            'Chip calls the Gaia temples to him, and they join into the stone giant called the Gaia Colossus.',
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
        summary: 'A common brawler made by Dark Gaia.',
        where: 'By night.',
    },
    {
        id: 'dark-fright',
        title: 'Dark Fright',
        summary: 'A bouncing round creature that comes in packs.',
        where: 'By night.',
    },
    {
        id: 'killer-bee',
        title: 'Killer Bee',
        summary: 'A fast flyer that stings and dodges your swings.',
        where: 'By night.',
    },
    {
        id: 'interceptor',
        title: 'Interceptor',
        summary: 'A big robot with two heavy arms.',
        where: 'By day.',
    },
    {
        id: 'deep-nightmare',
        title: 'Deep Nightmare',
        summary: 'A bigger, smarter Nightmare.',
        where: 'By night.',
    },
    {
        id: 'dark-bat',
        title: 'Dark Bat',
        summary: 'A flyer that does no harm and is used as a swinging perch.',
        where: 'By night.',
    },
    {
        id: 'dark-bat-sniper',
        title: 'Dark Bat Sniper',
        summary: 'A pink bat that fires energy shots from a distance.',
        where: 'By night.',
    },
    {
        id: 'dark-master',
        title: 'Dark Master',
        summary: 'A wizard that teleports about and whacks you with a wand.',
        where: 'By night.',
    },
    {
        id: 'little-rex',
        title: 'Little Rex',
        summary: 'A small, barking creature that chases you in groups.',
        where: 'By night.',
    },
    {
        id: 'titan',
        title: 'Titan',
        summary: 'A giant that swings a huge club.',
        where: 'By night.',
    },
    {
        id: 'fire-master',
        title: 'Fire Master',
        summary: 'A burning wizard that charges straight at you.',
        where: 'By night.',
    },
    {
        id: 'big-mother',
        title: 'Big Mother',
        summary: 'A hulking brute that keeps releasing little enemies.',
        where: 'By night.',
    },
    {
        id: 'thunder-bat',
        title: 'Thunder Bat',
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
        summary: 'Fast stages: run, boost and chain attacks, with rings as your health.',
        rows: [
            { label: 'Run', detail: 'Left stick' },
            { label: 'Turn the camera', detail: 'Right stick' },
            { label: 'Jump', detail: 'A' },
            { label: 'Wall jump', detail: 'A, running at a wall' },
            { label: 'Sonic Boost', detail: 'X' },
            { label: 'Homing attack', detail: 'X, in the air' },
            { label: 'Crouch, or slide on the run', detail: 'B' },
            { label: 'Foot sweep', detail: 'B, pressed again and again' },
            { label: 'Stomp', detail: 'B, in the air' },
            { label: 'Drift', detail: 'Hold B while steering left or right' },
        ],
    },
    {
        id: 'werehog',
        title: 'By night: the Werehog',
        summary: 'Slow brawling: fight Dark Gaia’s creatures and climb with stretching arms.',
        rows: [
            { label: 'Walk', detail: 'Left stick' },
            { label: 'Turn the camera', detail: 'Right stick' },
            { label: 'Jump, and again in the air', detail: 'A' },
            { label: 'Grab a ledge, pole or enemy', detail: 'B' },
            { label: 'Circular attacks', detail: 'X' },
        ],
    },
    { id: 'menus', title: 'Menus', rows: [{ label: 'Choose', detail: 'A' }] },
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
