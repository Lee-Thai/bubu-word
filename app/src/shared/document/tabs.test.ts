// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { TabStop } from "../../ipc/types";
import { testDocument } from "../../features/editor/testing";
import { useDocumentInfo } from "../state/documentInfo";
import { changedTabs, effectiveTabs, nextStop } from "./tabs";

const right: TabStop = { pos: 9000, align: "right", leader: "dot" };
const center: TabStop = { pos: 4500, align: "center" };

beforeEach(() => {
  const doc = testDocument([]);
  doc.styles.push({
    id: "Header", name: "header", kind: "paragraph", isDefault: false,
    paragraph: { tabs: [center, right] }, run: {},
  });
  useDocumentInfo.getState().load(doc);
});

describe("tab stops", () => {
  it("adds those of the style, unless they are cleared or replaced", () => {
    const left: TabStop = { pos: 9000, align: "left" };
    const tabs: TabStop[] = [{ pos: 4500, align: "clear" }, left];
    expect(effectiveTabs({ style: "Header", tabs: null })).toEqual([center, right]);
    expect(effectiveTabs({ style: "Header", tabs })).toEqual([left]);
  });

  it("clears a stop of the style and forgets its own", () => {
    expect(changedTabs({ style: "Header" }, [4500], [])).toEqual([{ pos: 4500, align: "clear" }]);
    expect(changedTabs({ tabs: [center, right] }, [4500], [])).toEqual([right]);
    expect(changedTabs({ tabs: [right] }, [9000], [])).toBeNull();
    // Moving one of the style.
    const moved = { ...center, pos: 5000 };
    expect(effectiveTabs({ style: "Header", tabs: changedTabs({ style: "Header" }, [4500], [moved]) })).toEqual([
      moved, right,
    ]);
  });

  it("goes on at equal distances after the last own stop", () => {
    expect(nextStop(0, [], null).pos).toBe(720);
    expect(nextStop(720, [], null).pos).toBe(1440);
    expect(nextStop(100, [center], null)).toEqual(center);
    expect(nextStop(4500, [center], null).pos).toBe(5040);
    useDocumentInfo.setState({ defaultTab: 567 });
    expect(nextStop(0, [], null).pos).toBe(567);
  });

  it("stops at a hanging indent, but not at a bar", () => {
    expect(nextStop(200, [], 500).pos).toBe(500);
    expect(nextStop(200, [], 1440).pos).toBe(1440);
    expect(nextStop(200, [{ pos: 900, align: "left" }], 1440).pos).toBe(900);
    expect(nextStop(200, [{ pos: 300, align: "bar" }, center], null)).toEqual(center);
  });
});
