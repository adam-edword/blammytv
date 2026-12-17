import { describe, expect, it } from "vitest";
import { splitName } from "./playerName";

describe("splitName", () => {
  it("puts the surname on the big line", () => {
    expect(splitName("Alex Michelsen")).toEqual({
      first: "Alex",
      last: "Michelsen",
    });
  });

  it("keeps every given name together, however many there are", () => {
    // "Victoria Jimenez Kasintseva" is a real entrant on the board this was
    // built against. Splitting on the FIRST space would caption her card
    // "Jimenez Kasintseva" as the given name.
    expect(splitName("Jan-Lennard Struff")).toEqual({
      first: "Jan-Lennard",
      last: "Struff",
    });
    expect(splitName("Victoria Jimenez Kasintseva")).toEqual({
      first: "Victoria Jimenez",
      last: "Kasintseva",
    });
  });

  it("keeps a surname's particle with it, never taking the first word", () => {
    expect(splitName("Dirk van Duijvenbode")).toEqual({ first: "Dirk", last: "van Duijvenbode" });
    expect(splitName("Mike De Decker")).toEqual({ first: "Mike", last: "De Decker" });
    expect(splitName("Botic van de Zandschulp")).toEqual({ first: "Botic", last: "van de Zandschulp" });
    expect(splitName("Juan Martin del Potro")).toEqual({ first: "Juan Martin", last: "del Potro" });
    expect(splitName("De Minaur")).toEqual({ first: "De", last: "Minaur" });
  });

  it("leaves a DOUBLES PAIR whole", () => {
    // Not a person. Taking the last word would caption the card with half
    // a team, and doubles is 37 of 175 matches on a real board.
    expect(splitName("Bopanna/Ebden")).toEqual({ last: "Bopanna/Ebden" });
  });

  it("leaves a single word alone rather than inventing a given name", () => {
    expect(splitName("Monfils")).toEqual({ last: "Monfils" });
    expect(splitName("")).toEqual({ last: "" });
  });
});
