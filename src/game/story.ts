/**
 * Chapters and dialogue scripts. Dialogue is short, skippable, and shown on
 * the gate board. An id ending in `_after` follows the cutscene of that name.
 */

export interface Line {
  speaker: string;
  text: string;
}

const LEDGER = "THE LEDGER";
const MARA = "Mara Quill, Association clerk";
const DOV = "Dov, Rank E hunter";

/** The story's six chapters: which main quests each holds. */
export const CHAPTERS: { title: string; quests: string[] }[] = [
  { title: "Entered in the Ledger", quests: ["m1", "m2"] },
  { title: "The Choir Below", quests: ["m3", "m4"] },
  { title: "What the Mirror Shows", quests: ["m5", "m6"] },
  { title: "The Other Candidate", quests: ["m6a", "m6b", "m7"] },
  { title: "The Measure of the City", quests: ["m7a", "m7b", "m8"] },
  { title: "The Last Page", quests: ["m8a", "m8b", "m9", "m10"] },
];

export const DIALOGUES: Record<string, Line[]> = {
  intro_after: [
    { speaker: MARA, text: "You're alive? The report said... never mind. The gate on Tanner Row is still open, if you want the work." },
  ],
  m6a: [
    { speaker: DOV, text: "Five of them. Walking behind you down Tanner Row like it's a parade. People crossed the street." },
    { speaker: LEDGER, text: "A following is not yet an army. Reach level 20." },
  ],
  m6b: [
    { speaker: MARA, text: "Three guilds sent offers this week. I have filed them under 'declined', as you have not come in to say otherwise." },
    { speaker: LEDGER, text: "A Rank B gate has opened in the tannery cellars. It is full of eggs." },
  ],
  m7a: [
    { speaker: "", text: "The thing you killed kneels. It was a master of a gate an hour ago." },
    { speaker: LEDGER, text: "Noted. The other candidate holds four." },
  ],
  m7b: [
    { speaker: MARA, text: "Voss closed a Rank A gate last night, alone. He left a note at my desk. It says: 'Tell them to hurry.'" },
    { speaker: LEDGER, text: "A Rank A gate stands open. Its commander does not dismount for the unworthy." },
  ],
  m8a: [
    { speaker: DOV, text: "They've emptied the streets round the Association. Nobody's said why. You know why, don't you." },
    { speaker: LEDGER, text: "Every crossing but one. Reach level 42." },
  ],
  m8b: [
    { speaker: MARA, text: "It opened an hour ago, in the vault, exactly where the map said. I have stopped being surprised and started being frightened." },
    { speaker: LEDGER, text: "The Rank S gate is open. Enter when you are ready to be measured." },
  ],
  end_keeper_after: [
    { speaker: LEDGER, text: "Title granted: KEEPER OF THE LEDGER." },
    { speaker: "", text: "The story is told. The gates remain: every rank, every quest and the daily order are still yours to take." },
  ],
  end_unwritten_after: [
    { speaker: "", text: "Title earned: THE UNWRITTEN. Nothing issues daily orders any more, and nothing punishes you for ignoring them." },
    { speaker: "", text: "The story is told. The gates remain: every rank and every quest are still yours to take." },
  ],
  penalty: [
    { speaker: LEDGER, text: "Daily quest: incomplete." },
    { speaker: LEDGER, text: "Penalty issued. Survive." },
  ],
  m1: [
    { speaker: LEDGER, text: "Entry verified. Rewards are issued for progress. Penalties are issued for death." },
    { speaker: DOV, text: "You cleared a room on your own? You? Huh. Don't let it go to your head. The Warden at the end of that gate breaks people." },
  ],
  m2: [
    { speaker: MARA, text: "The Tanner Row gate closed an hour ago. One hunter went in. I have checked the log three times." },
    { speaker: LEDGER, text: "You are still weak. Reach level 6." },
  ],
  m3: [
    { speaker: DOV, text: "Nobody's asking you to carry bags any more. They're asking who trained you. I said I'd no idea." },
    { speaker: MARA, text: "There is a Rank D gate under the old concert hall. Teams keep coming back short. Something in there is calling more of them." },
  ],
  m4: [
    { speaker: MARA, text: "A Rank E hunter closing a D gate alone is not a thing I can file. So I have not filed it." },
    { speaker: LEDGER, text: "A Rank C gate has opened. What waits inside fights the way you do." },
  ],
  m5: [
    { speaker: "", text: "The Mirror Blade falls, and for a moment its shape stays standing where it died, like breath on glass." },
    { speaker: LEDGER, text: "Condition met. You may keep what you defeat." },
    { speaker: LEDGER, text: "New authority pending: ECHOES." },
    { speaker: LEDGER, text: "A rite has been prepared. Enter it from the gate board when you are ready to be remade." },
  ],
  rankB: [{ speaker: MARA, text: "Rank B. There are forty hunters of that rank in Veyra. Thirty-nine of them have a guild." }],
  rankA: [{ speaker: DOV, text: "Rank A. I told the lads I knew you when you carried bags. They think I'm lying." }],
  rankS: [{ speaker: MARA, text: "Rank S. The form has no box for it. I drew one." }],
  rankD: [
    { speaker: MARA, text: "The Association has re-evaluated you. Rank D. I had to requisition a new card; nobody has gone up a rank in this office before." },
    { speaker: MARA, text: "The shop keeps better stock for Rank D hunters. Apparently you are worth the good stuff now." },
  ],
  rankC: [
    { speaker: MARA, text: "Rank C. That is two re-evaluations in one file. The director asked me whether you were a clerical error." },
    { speaker: DOV, text: "Rank C. I've been E for nine years. Buy me a drink and tell me how." },
  ],
  break_surge: [
    { speaker: MARA, text: "You have closed so many that the pressure had to go somewhere. A gate has burst on Tanner Row. They are in the street." },
    { speaker: LEDGER, text: "Gate break. Hold the line until it closes." },
  ],
  break: [
    { speaker: MARA, text: "Your gate has been open three days with nobody in it. It broke an hour ago. They are in the street." },
    { speaker: LEDGER, text: "Gate break. Hold the line until it closes." },
  ],
};

/**
 * What Mara and Dov say when the hunter walks up to them in the plaza, by
 * chapter (0 to 5), with a seventh set for after the story is told. E brings
 * the next line; the set wraps round.
 */
export const TOWN_TALK: Record<"mara" | "dov", { speaker: string; lines: string[][] }> = {
  mara: {
    speaker: MARA,
    lines: [
      [
        "Your card says Rank E. My advice to Rank E is to stay out of gates. Nobody takes it.",
        "The gate portal is in the middle of the square. You cannot miss it; people have tried.",
        "If you are going in alone, sign the log first. It saves me guessing later.",
      ],
      [
        "The concert hall team came back short again. I have started keeping their forms in pencil.",
        "You are in the log more often than hunters with guilds. I have stopped asking how.",
      ],
      [
        "Something walked out of the gate behind you last night and then simply was not there. I did not write that down.",
        "The shrine has been lit every evening this week. Nobody here lit it.",
        "If the Ledger tells you to do something strange, I would rather not know in advance.",
      ],
      [
        "Halden Voss came in this morning, signed for a Rank B gate and asked what rank you were. I told him to read the board.",
        "Three guilds have asked for your address. I have given them the Association's.",
      ],
      [
        "The director wants a report on you. I have written it. It is one line long.",
        "Half the city now walks the long way round the Association. The other half comes to stare.",
      ],
      [
        "The vault doors have not been opened in forty years. They were open when I came in this morning.",
        "If you are going down there, sign the log. Please. I would like to know where to send the flowers.",
        "I have filed everything else. There is nothing left on my desk but you.",
      ],
      [
        "The board still fills up every morning. Gates do not read endings.",
        "I keep a copy of your first card in my drawer. Rank E. It makes the new hires laugh.",
      ],
    ],
  },
  dov: {
    speaker: DOV,
    lines: [
      [
        "Still breathing? Good. Keep your blade sharp and your back to a wall.",
        "Don't buy the cheapest sword on the rack. That's how I got this scar.",
      ],
      [
        "You came back from a D gate with all your fingers. I've known A ranks who couldn't say that.",
        "Smith says your edge keeps coming back notched. Means you're hitting something. Good.",
        "Bring me a Choir bell if you find one. Just to hear it. Out here, where it can't do anything.",
      ],
      [
        "There's a shape at your heel sometimes, when the lanterns flicker. I'm not asking.",
        "You've stopped flinching at the portal. I still do, nine years in.",
      ],
      [
        "Voss's lot drink at the far end now. They don't laugh at you any more. They don't laugh at all.",
        "Five of them followed you down Tanner Row. I counted. The street went quiet as church.",
      ],
      [
        "My nephew wants to be a hunter like you. I told him nobody's a hunter like you. He didn't listen either.",
        "Smith's been up all night on something with your name on the ticket. Won't let me see it.",
        "Lanterns are lit early these days. People want to see you coming.",
      ],
      [
        "Whatever's under the Association, come back up. That's all. Just come back up.",
        "I've put a drink behind the bar with your name on it. Don't make me drink it for you.",
      ],
      [
        "Still Rank E, me. Somebody has to carry the bags.",
        "City's louder now. More stalls, more kids playing hunter. You did that.",
        "The gates never stopped. Nice to know they've got you, though.",
      ],
    ],
  },
};
