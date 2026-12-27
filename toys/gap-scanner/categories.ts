export interface Category {
  id: string;
  label: string;
  terms: readonly string[];
}

/** Eight searches each: enough to compare, and under a minute or so at Apple's request limit. */
export const CATEGORIES: readonly Category[] = [
  {
    id: "focus",
    label: "Focus and habits",
    terms: [
      "focus timer",
      "habit tracker",
      "adhd planner",
      "body doubling",
      "visual timer",
      "time blocking",
      "routine planner",
      "gamified to do list",
    ],
  },
  {
    id: "home",
    label: "Home and chores",
    terms: [
      "chore chart",
      "cleaning schedule",
      "home inventory",
      "home maintenance",
      "shared grocery list",
      "family calendar",
      "moving checklist",
      "warranty tracker",
    ],
  },
  {
    id: "cooking",
    label: "Cooking and food",
    terms: [
      "recipe keeper",
      "meal planner",
      "pantry inventory",
      "sourdough",
      "kitchen timer",
      "leftovers recipes",
      "coffee brewing timer",
      "food expiration tracker",
    ],
  },
  {
    id: "music",
    label: "Music practice",
    terms: [
      "music practice log",
      "metronome",
      "guitar tuner",
      "sight reading",
      "ear training",
      "chord chart",
      "setlist",
      "slow down music",
    ],
  },
  {
    id: "study",
    label: "Study and languages",
    terms: [
      "flashcards",
      "study planner",
      "vocabulary builder",
      "kanji writing",
      "reading tracker",
      "citation generator",
      "handwriting practice",
      "homework planner",
    ],
  },
  {
    id: "tabletop",
    label: "Tabletop games",
    terms: [
      "dice roller",
      "board game score keeper",
      "board game collection",
      "initiative tracker",
      "character sheet",
      "life counter",
      "game night planner",
      "miniature painting",
    ],
  },
  {
    id: "garden",
    label: "Plants and garden",
    terms: [
      "plant watering reminder",
      "garden planner",
      "plant identifier",
      "vegetable garden",
      "seed inventory",
      "lawn care",
      "bird identifier",
      "beekeeping",
    ],
  },
  {
    id: "pets",
    label: "Pets",
    terms: [
      "pet medication reminder",
      "dog training",
      "puppy schedule",
      "pet health record",
      "dog walking log",
      "aquarium log",
      "cat feeding tracker",
      "reptile care",
    ],
  },
  {
    id: "trades",
    label: "Self-employed work",
    terms: [
      "invoice maker",
      "mileage tracker",
      "time sheet",
      "job estimate",
      "receipt scanner",
      "client tracker",
      "shift calendar",
      "tip tracker",
    ],
  },
];
