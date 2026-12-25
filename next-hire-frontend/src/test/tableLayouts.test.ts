import { beforeEach, describe, expect, it } from "vitest";
import { layoutsKey, openingLayout, readLayouts, sameView, type SavedLayout } from "@/lib/tableLayouts";

const layout = (id: string, changes: Partial<SavedLayout> = {}): SavedLayout => ({
  id,
  name: id,
  filters: {},
  search: "",
  hiddenColumns: [],
  sort: null,
  pageSize: 25,
  ...changes,
});

describe("saved table layouts", () => {
  beforeEach(() => localStorage.clear());

  it("opens the default, otherwise the last one used", () => {
    const layouts = [layout("a"), layout("b")];
    expect(openingLayout({ layouts, defaultId: "a", lastId: "b" })?.id).toBe("a");
    expect(openingLayout({ layouts, defaultId: null, lastId: "b" })?.id).toBe("b");
    expect(openingLayout({ layouts, defaultId: null, lastId: null })).toBeNull();
  });

  it("keeps layouts saved by the first version, and survives broken storage", () => {
    localStorage.setItem("old", JSON.stringify([layout("a")]));
    expect(readLayouts("old").layouts).toHaveLength(1);
    localStorage.setItem("broken", "{");
    expect(readLayouts("broken").layouts).toEqual([]);
  });

  it("has separate layouts for every settings tab", () => {
    expect(layoutsKey("1", "/settings", "?tab=users")).not.toBe(layoutsKey("1", "/settings", "?tab=roles"));
  });

  it("ignores order and empty filters when comparing", () => {
    const a = layout("a", { filters: { status: ["x", "y"], city: [] }, hiddenColumns: ["p", "q"] });
    expect(sameView(a, layout("b", { filters: { status: ["y", "x"] }, hiddenColumns: ["q", "p"] }))).toBe(true);
    expect(sameView(a, layout("b"))).toBe(false);
  });
});
