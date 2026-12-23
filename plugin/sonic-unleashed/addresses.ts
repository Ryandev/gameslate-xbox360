/*! Derived from hedge-dev/SWA (MIT, Copyright (c) 2025 hedge-dev and contributors): the field offsets of its System/ApplicationDocument.h, System/GameParameter.h, System/GameDocument.h, System/MatrixNodeTransform.h and Hedgehog/MirageCore/Misc/hhTransform.h, and where SWA/Globals.h puts ms_IsTitleStateMenu */
/*
 * Sonic Unleashed's addresses on the Xbox 360 (53450812.77A0CF1B, the disc's own executable, no
 * title update), guest addresses as Xenia holds them (32-bit, big-endian).
 *
 * The chain to the save data is SWA's (hedge-dev/SWA, the reverse-engineered headers Unleashed
 * Recompiled builds against): CApplicationDocument::m_pMember (+0x04), CMember::m_spGameParameter
 * (+0x138, a boost::shared_ptr whose first word is the pointer), CGameParameter::m_pSaveData
 * (+0x94) and m_pStageParameter (+0x98). SWA's own addresses are the title update's executable, not this one: the application
 * document's static here (0x83356FB8) was found by following that chain back from the save data
 * in the disc build's memory. The save data's fields are where the game keeps them in its save
 * file too (SYS-DATA from 0x994). Each is confirmed on the game's own screen as the README's
 * Verification says (memory-offsets.md, Xbox 360).
 */

/** Statics of the executable's data. */
export const SU_SYMBOLS = {
    /* CApplicationDocument* (SWA: CApplicationDocument::GetInstance's static, 0x833678A0 in the
     * title update) */
    applicationDocument: 0x83356fb8,
    /* u8: 0 on the title's start screen and its autosave notices, 1 from the title's Continue
     * menu on (the World Map, towns and stages too: it stays set). SWA's ms_IsTitleStateMenu sits
     * here in the title update (0x320 past its application document's static, as here), and
     * turns on with the title's menu as its name says; it is named here for what the pack uses
     * it for (README, Verification). */
    worldMapFlag: 0x833572d8,
} as const;

/** The chain from the application document to the save data. */
export const SU_CHAIN = {
    /* CApplicationDocument::m_pMember */
    member: 0x04,
    /* CApplicationDocument::CMember::m_spGameParameter (the shared_ptr's pointer) */
    gameParameter: 0x138,
    /* CGameParameter::m_pSaveData */
    saveData: 0x94,
    /* CGameParameter::m_pStageParameter */
    stageParameter: 0x98,
    /* in the stage parameter, no source's name: the id of the stage record the game writes to now
     * (u32, 0 on the World Map). Found in the disc's executable: a medal picked up (the medal
     * object's code, 0x82686280) takes the id from the getter at 0x82516CC0, which reads this
     * word, and 0x82518750 sets the medal's `<Index>` bit in that record */
    recordId: 0x18,
} as const;

/** Fields of the save data (u32, big-endian), as the World Map shows them. */
export const SU_SAVE = {
    /* the lives beside Sonic's face */
    lives: 0x8000,
    /* the rings held (the World Map's ring count, spent in the shops) */
    rings: 0x85a8,
    /* the levels the pause menu's Status page shows (the executable's getters from 0x825168B8 and
     * its debug table name them), the Werehog's then Sonic's; each word is followed by the
     * experience put towards the next */
    combat: 0x85b4,
    /* EvilLevelAttack in the debug table: shipped as the Sun Medal level until v0.2.3, which it
     * matched on five saves by chance (README, Verification, r13) */
    strength: 0x85bc,
    life: 0x85c4,
    unleash: 0x85cc,
    shield: 0x85d4,
    /* the experience held, in hundredths: the Status page and an act's HUD show the hundreds
     * ("x24") and draw the rest as the bar */
    experience: 0x85dc,
    speed: 0x85f0,
    ringEnergy: 0x85f8,
    /* the fields read in one go: the lives through the levels */
    from: 0x8000,
    bytes: 0x85fc - 0x8000,
} as const;

/** The guest views Xenia maps (the core's xbox360-memory.ts): the virtual heaps below
 * 0x7F000000, and from 0x80000000 the executable and the physical heaps. A pointer elsewhere
 * (or in the first 64 KiB, never allocated) is a wrong read. The runs saw these objects at
 * 0x40xxxxxx-0x45xxxxxx and the empty stage name in the executable at 0x8212D22C. */
export const GUEST_VIEWS: readonly (readonly [start: number, end: number])[] = [
    [0x00010000, 0x7f000000],
    [0x80000000, 0x1_0000_0000],
];

/** The game document: where the game keeps the stage it runs. SWA names its static 0x83367900
 * in the title update; the disc build's is 0x60 past its application document's, as there. */
export const SU_GAME_DOCUMENT = {
    static: 0x83357018,
    /* CGameDocument::m_pMember */
    member: 0x08,
    /* CGameDocument::CMember::m_StageName: a Hedgehog::Base::CSharedString, whose one word points
     * at the text; on the title and the World Map an empty string in the executable */
    stageName: 0xac,
} as const;

/* the longest stage name read: more is a wrong read */
export const STAGE_NAME_MAX_BYTES = 48;
/* a stage name is read this much at a time, so a short one near the end of a mapping reads */
export const STAGE_NAME_CHUNK_BYTES = 16;

/**
 * The player's place in a town or an act: a SWA::CMatrixNodeTransform (SWA System/MatrixNodeTransform.h:
 * its CTransform at +0x60; Hedgehog/MirageCore/Misc/hhTransform.h: the rotation quaternion x, y,
 * z, w first, then the position x, y, z). No source names the chain to it: runs found it by
 * following the pointers back from the node whose position was the stage's start (Spagonia's
 * Stage.stg.xml) and moved with the stick, and kept the one chain that reached it in two
 * sessions, by day and by night; in Rooftop Run's first acts, by day and by night, it read the
 * act's start and moved along the course with the player (README, Verification).
 */
export const SU_PLAYER = {
    static: 0x83352654,
    /* the words the chain reads after the static's, each a pointer */
    steps: [0x0c, 0x10],
    /* the node's first word: CMatrixNodeTransform's vtable in this build; anything else there is a
     * wrong read */
    vtable: 0x82039a54,
    transform: 0x60,
    /* rotation x, y, z, w then position x, y, z: f32, big-endian */
    transformBytes: 0x1c,
} as const;

/**
 * What an act's HUD counts for itself, by day (Sonic) and by night (the Werehog). Found in the
 * disc executable's own HUD code: the day HUD (0x824D4B08) prints "%02d:%02d:%02d" from the time
 * getter (0x82508B88), both HUDs print the score's sum (0x8245D228) with "%08d", and the ring
 * count is the player context's. The score's words are SWA's (System/GameDocument.h: ScoreInfo's
 * EnemyScore and TrickScore at +0x34 and +0x38); the rest no source names. Each matched the HUD
 * on screen as it changed (README, Verification).
 */
export const SU_ACT = {
    /* fields of the game document's member (SU_GAME_DOCUMENT.member): the time, f32 seconds */
    time: 0x5c,
    /* the two parts of the score (signed), and the word whose bits say which of them the HUD adds */
    enemyScore: 0x20c,
    trickScore: 0x210,
    scoreParts: 0x214,
    enemyScoreBit: 1 << 3,
    trickScoreBit: 1 << 4,
    /* the player's context: the second object of the player chain (SU_PLAYER), Sonic's by day and
     * the Werehog's by night, told apart by its first word (the vtable of CSonicContext or
     * CEvilSonicContext, by the executable's own class names) */
    context: {
        day: { vtable: 0x82017794, rings: 0x538 },
        night: { vtable: 0x8201d23c, rings: 0x660 },
    },
} as const;

/**
 * The game's flags (story, stage clears, countries open, towns visited). No source names them:
 * the disc's executable looks a flag up by its name in FlagList.xml (0x82501478), then reads its
 * value by its id (0x824ffe00, the bool getter): the flag object's static, its vector of bool
 * records (begin and end, 8 bytes an entry, an entry's first word the record), and the value a
 * byte 4 into the record. The id is the flag's position among the list's bool flags (flags.ts).
 * Read on the World Map and in towns on two saves, each value 0 or 1 and matching the game's own
 * screens (README, Verification).
 */
export const SU_FLAGS = {
    static: 0x83357008,
    boolBegin: 0x28,
    boolEnd: 0x2c,
    entryBytes: 8,
    valueOffset: 4,
} as const;

/**
 * The save data's stage records: from the save data's start, 0x40 bytes each, 512 of them (the
 * lives follow at 0x8000), one per stage or town the save has a record of, in no fixed order, a
 * record's first word its id (0 for an unused one). Two words follow the id: the Moon Medals
 * collected there, one bit each, then the Sun Medals. No source names them: found in the
 * players' save files (SYS-DATA 0x994 on, the save data's copy), where every save's sums of the
 * two words matched the World Map's medal counts, then seen in memory as the game set a town
 * medal's bit when it was picked up (README, Verification, run su5-medal).
 */
export const SU_STAGE_RECORDS = {
    count: 512,
    bytes: 0x40,
    id: 0x0,
    moonMedals: 0x4,
    sunMedals: 0x8,
} as const;
