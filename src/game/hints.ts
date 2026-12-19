/**
 * One-time hints: a short tip card the first time something happens (the
 * first gate, the first stat points, the first echo...). Each is shown once
 * per save and never again; the System tab can switch them off.
 *
 * Every hint is a test on the world and the words to show. Adding one is a
 * line in HINTS: the first unseen hint whose test passes is shown when no
 * other is on screen.
 */
import { SKILLS } from "./config";
import { promptKey } from "./pad";
import { isCaller, sfx, type World } from "./state";

/** Seconds a hint stays on screen. */
export const HINT_TIME = 8;

export interface HintDef {
  id: string;
  /** True when the moment for this hint has come. */
  when: (w: World) => boolean;
  /** The words, with the player's own keys in them. */
  text: (w: World) => string;
  /**
   * The hint is about something older saves already knew before hints
   * existed: a save from then counts it as seen (see parseSave).
   */
  old?: boolean;
  /** About one place (the plaza, the board): it goes as soon as the hunter leaves it, never following them into a gate. */
  fleeting?: boolean;
}

const key = (w: World, action: string) => promptKey(w, action);

/** The newest skill the hunter's level has opened, past the first. */
function newestSkill(w: World): string | null {
  const level = w.player.prog.level;
  let best: { name: string; level: number } | null = null;
  for (const s of Object.values(SKILLS)) {
    if (s.level > 1 && s.level <= level && (!best || s.level > best.level)) best = s;
  }
  return best ? best.name : null;
}

/** In priority order: when two are due at once, the earlier one shows first. */
export const HINTS: HintDef[] = [
  {
    id: "town",
    fleeting: true,
    when: (w) => w.mode === "select" && !!w.town && !w.town.boardOpen,
    text: (w) => `Welcome to Veyra. Walk up to a building and press ${key(w, "KeyE")} to go in. ${w.padStyle ? key(w, "Tab") : "Tab"} opens the whole board from anywhere.`,
  },
  {
    id: "gate",
    old: true,
    when: (w) => w.mode === "gate" && w.gateKind === "normal" && !w.practice,
    text: () => "Clear a room and its doors open. The map in the top right marks the boss with !, and your quests are tracked under it.",
  },
  {
    id: "points",
    old: true,
    when: (w) => w.player.prog.points > 0,
    text: (w) => `You have stat points to spend. Press ${key(w, "KeyC")}: STR hits harder, AGI moves and strikes faster, VIT lasts longer, SEN crits, INT casts more.`,
  },
  {
    id: "skill",
    old: true,
    when: (w) => newestSkill(w) !== null,
    text: (w) => `New skill open: ${newestSkill(w)}. The Skills tab puts it on a slot; skills cost mana and cool down.`,
  },
  {
    id: "echo",
    old: true,
    when: (w) => isCaller(w.profile) && w.profile.echoes.length > 0,
    text: (w) => `Your first echo. It fights beside you in every gate. ${key(w, "KeyJ")} changes its orders; the Echoes tab picks who fights.`,
  },
  {
    id: "mythic",
    old: true,
    when: (w) => w.profile.mythics.length > 0,
    text: (w) => `A mythic. Wear it and ${key(w, "KeyY")} unleashes its ultimate. On the Gear tab, SEE ULTIMATE shows it first.`,
  },
  {
    id: "bounty",
    fleeting: true,
    // Not before the first gate: a new hunter's board should point at the E gate, nothing else.
    when: (w) => w.mode === "select" && !w.profile.tips && w.profile.bounties.some((b) => !b.claimed),
    text: () => "Bounties: three a day and one a week, the same for every hunter. Finish one, then claim it at the Notice Board for Ledger Marks.",
  },
  {
    id: "heat",
    fleeting: true,
    when: (w) => w.mode === "select" && w.tab === "gates" && !!w.town?.boardOpen && w.profile.gatesCleared >= 2,
    text: () => "Heat: the toggles under the gate cards make your next gate harder in one way each, and pay more for it. Your best heat per rank is kept.",
  },
];

/** Hint ids a save from before hints existed has no need of. */
export function oldHints(): string[] {
  return HINTS.filter((h) => h.old).map((h) => h.id);
}

/** Whether nothing is in the way of a hint: no title, scene, dialogue or menu. */
function quiet(w: World): boolean {
  return w.mode !== "title" && !w.cutscene && !w.dialogue && w.menu === "none" && !w.sting;
}

/**
 * Age the hint on screen, and raise the next one that is due. A hint only
 * ages while it can be read; a new one waits until the screen is quiet.
 */
export function stepHints(w: World, dt: number): void {
  if (!quiet(w)) return;
  if (w.hint) {
    const shown = w.hint.id;
    if (HINTS.some((h) => h.id === shown && h.fleeting && w.mode !== "select")) {
      w.hint = null;
      return;
    }
    w.hint.t -= dt;
    if (w.hint.t <= 0) w.hint = null;
    return;
  }
  const pr = w.profile;
  if (!pr.hints) return;
  const due = HINTS.find((h) => !pr.hintsSeen.includes(h.id) && h.when(w));
  if (!due) return;
  pr.hintsSeen.push(due.id);
  w.hint = { id: due.id, text: due.text(w), t: HINT_TIME };
  w.dirty = true;
  sfx(w, "hint");
}
