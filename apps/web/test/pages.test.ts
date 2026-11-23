import { Text } from "@codemirror/state";
import { parse } from "@pagework/fountain";
import { describe, expect, it } from "vitest";
import {
  EMPTY_PAGE_MAP,
  pageAt,
  positionOf,
  type PageBreak,
} from "../src/editor/pages.ts";

// The status bar's "Page n of m" and the page edges drawn in the editor both
// come from these two translations between pages and editor positions.

function breakAt(pos: number): PageBreak {
  return {
    pos,
    midLine: false,
    fillRows: 0,
    more: null,
    footer: null,
    header: null,
    cue: null,
  };
}

describe("pageAt", () => {
  it("counts script pages from 1", () => {
    const map = {
      ...EMPTY_PAGE_MAP,
      pages: 3,
      breaks: [100, 200].map(breakAt),
    };
    expect([0, 99, 100, 150, 250].map((pos) => pageAt(map, pos))).toEqual([
      1, 1, 2, 2, 3,
    ]);
  });

  it("gives 0 on the title page, whose break starts page 1", () => {
    const map = {
      ...EMPTY_PAGE_MAP,
      pages: 2,
      hasTitlePage: true,
      breaks: [50, 150].map(breakAt),
    };
    expect([10, 60, 200].map((pos) => pageAt(map, pos))).toEqual([0, 1, 2]);
  });
});

describe("positionOf", () => {
  it("skips a hidden forcing marker when counting printed columns", () => {
    const source = "\n.int. hall";
    const doc = Text.of(source.split("\n"));
    // Printed text is "int. hall": column 3 is the "." at offset 4 of line 2.
    expect(positionOf(doc, parse(source), { line: 2, column: 3 })).toBe(
      doc.line(2).from + 4,
    );
  });

  it("counts a tab in action as the four spaces it prints as", () => {
    const source = "\tGo now.";
    const doc = Text.of([source]);
    expect(positionOf(doc, parse(source), { line: 1, column: 4 })).toBe(1);
  });
});
