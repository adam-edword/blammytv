/**
 * A player's name, split the way a scoreboard sets it: "Alex" over
 * "Michelsen".
 *
 * Its own module for the reason day.ts and nameList.ts are: it has a right
 * answer, and a component file that also exports a helper cannot be
 * hot-swapped.
 *
 * The SURNAME is the big line, which is not a style choice — it is what a
 * broadcast captions with and what anyone following a match actually reads.
 * The given name goes in the slot a club card uses for its abbreviation, so
 * a tennis card and a football card are the same object with the same two
 * lines rather than two layouts that happen to look alike.
 */
export interface PlayerName {
  /** "Alex". Absent where splitting would be a guess. */
  first?: string;
  /** "Michelsen", or the whole thing where there is nothing to split. */
  last: string;
}

export function splitName(full: string): PlayerName {
  const name = full.trim();
  if (!name) return { last: "" };
  /**
   * A DOUBLES PAIR is not a person and must not be cut up. They arrive as
   * "Bopanna/Ebden" off the roster rather than an athlete, and taking the
   * last word of that would caption the card with half a team. 37 of 175
   * matches on a real board are doubles, so this is the common case, not an
   * edge one.
   */
  if (name.includes("/")) return { last: name };
  const words = name.split(/\s+/);
  if (words.length < 2) return { last: name };
  // A surname's particle goes with it: "Dirk" over "van Duijvenbode", "Mike"
  // over "De Decker", "Alex" over "de Minaur". Never the first word, which
  // is always a given name.
  let cut = words.length - 1;
  while (cut > 1 && PARTICLES.has(words[cut - 1].toLowerCase())) cut--;
  return { first: words.slice(0, cut).join(" "), last: words.slice(cut).join(" ") };
}

/** Words that belong to the surname after them (Dutch, German, French,
 * Italian, Spanish, Portuguese). */
const PARTICLES = new Set(["van", "von", "de", "der", "den", "del", "della", "da", "di", "du", "le", "la", "ten", "ter", "dos", "das"]);
