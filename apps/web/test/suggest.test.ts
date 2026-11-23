import { EditorSelection, EditorState } from "@codemirror/state";
import { parse } from "@pagework/fountain";
import { describe, expect, it } from "vitest";
import { elementEditing, intents } from "../src/editor/intents.ts";
import { scriptField } from "../src/editor/script.ts";
import { characterNames, suggestionFor } from "../src/editor/suggest.ts";

// DESIGN.md, Autocomplete. The browser test checks one name from its
// initial; these check the rules behind each kind of suggestion.

/** The script with the cursor at its very end, as if the writer just typed. */
function typedAtEnd(doc: string): EditorState {
  return EditorState.create({
    doc,
    selection: EditorSelection.cursor(doc.length),
    extensions: [scriptField, intents(), elementEditing.of(true)],
  });
}

const SCENE = "INT. HARBOUR OFFICE - NIGHT\n\nRain on the glass.\n\n";

describe("characterNames", () => {
  it("lists names used before the line most recent first, then later ones", () => {
    const elements = parse("AL\nHi.\n\nBO\nYes.\n\nCY\nNo.\n");
    expect(characterNames(elements, 5)).toEqual(["BO", "AL", "CY"]);
  });
});

describe("suggestionFor", () => {
  it("completes a cue from a name already in the script", () => {
    const state = typedAtEnd(`${SCENE}TOM\nHello.\n\n@T`);
    expect(suggestionFor(state)).toEqual({ pos: state.doc.length, rest: "OM" });
  });

  it("offers a heading prefix, then a location, then a time of day", () => {
    expect(suggestionFor(typedAtEnd(`${SCENE}.i`))?.rest).toBe("NT. ");
    expect(suggestionFor(typedAtEnd(`${SCENE}.int. ha`))?.rest).toBe(
      "RBOUR OFFICE",
    );
    expect(
      suggestionFor(typedAtEnd(`${SCENE}.INT. HARBOUR OFFICE - N`))?.rest,
    ).toBe("IGHT");
  });

  it("offers the standard transitions", () => {
    expect(suggestionFor(typedAtEnd(`${SCENE}>C`))?.rest).toBe("UT TO:");
  });

  it("suggests nothing when the cursor isn't at the end of the line", () => {
    const doc = `${SCENE}TOM\nHello.\n\n@T`;
    const state = EditorState.create({
      doc,
      selection: EditorSelection.cursor(doc.length - 1),
      extensions: [scriptField, intents(), elementEditing.of(true)],
    });
    expect(suggestionFor(state)).toBeNull();
  });
});
