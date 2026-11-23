import { describe, expect, it } from "vitest";
import { lineSyntax, stripMarker, withMarker } from "../src/editor/elements.ts";

// What the formatted view hides on a line. Getting an offset wrong here shows
// Fountain syntax to the writer, or hides their words.

describe("lineSyntax", () => {
  it("hides a forcing marker only when the parser read one", () => {
    expect(lineSyntax(".int. hall", "scene_heading", true)).toMatchObject({
      hidden: [[0, 1]],
      contentStart: 1,
    });
    expect(lineSyntax("INT. HALL", "scene_heading", false)).toMatchObject({
      hidden: [],
      contentStart: 0,
    });
  });

  it("hides both ends of a centred line", () => {
    expect(lineSyntax(">THE END<", "centered", false)).toMatchObject({
      hidden: [
        [0, 1],
        [8, 9],
      ],
      contentStart: 1,
    });
  });

  it("hides emphasis markers and reports the styled text", () => {
    expect(lineSyntax("Hi *there*", "dialogue", false)).toEqual({
      hidden: [
        [3, 4],
        [9, 10],
      ],
      styled: [{ from: 4, to: 9, italic: true }],
      notes: [],
      contentStart: 0,
    });
  });

  it("hides a note's brackets and keeps its text as a note", () => {
    expect(lineSyntax("Go [[note]] now", "action", false)).toMatchObject({
      hidden: [
        [3, 5],
        [9, 11],
      ],
      notes: [[5, 9]],
    });
  });
});

describe("withMarker and stripMarker", () => {
  it("add and remove the marker for each forced element", () => {
    const cases = [
      ["scene_heading", "hall", ".hall"],
      ["action", "HELLO", "!HELLO"],
      ["character", "McCLANE", "@McCLANE"],
      ["transition", "Fade out.", ">Fade out."],
      ["centered", "THE END", ">THE END<"],
      ["lyrics", "La la", "~La la"],
    ] as const;
    for (const [element, body, marked] of cases) {
      expect(withMarker(body, element)).toBe(marked);
      expect(stripMarker(marked, element)).toBe(body);
    }
  });
});
