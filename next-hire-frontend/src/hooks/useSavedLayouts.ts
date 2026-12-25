import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  layoutsKey,
  openingLayout,
  readLayouts,
  writeLayouts,
  type SavedLayout,
  type StoredLayouts,
  type TableView,
} from "@/lib/tableLayouts";

const useLayoutsKey = () => {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  return layoutsKey(user?.id, pathname, search);
};

/** The layout this page's table opens with. Read once, when the page opens. */
export function useOpeningLayout(): SavedLayout | null {
  const key = useLayoutsKey();
  const [layout] = useState(() => openingLayout(readLayouts(key)));
  return layout;
}

/** Table layouts the person saved, kept in this browser for each person and page. */
export function useSavedLayouts() {
  // Tables are recreated when the page or tab changes, so the key stays the same for as long as one lives.
  const [key] = useState(useLayoutsKey());
  const [stored, setStored] = useState<StoredLayouts>(() => readLayouts(key));
  const [activeId, setActiveId] = useState<string | null>(() => openingLayout(stored)?.id ?? null);

  const store = useCallback(
    (next: StoredLayouts): boolean => {
      setStored(next);
      return writeLayouts(key, next);
    },
    [key],
  );

  /** Remembers which layout is in use. `null` is the table as it comes. */
  const select = (id: string | null) => {
    setActiveId(id);
    store({ ...stored, lastId: id });
  };

  /** Saves under a name. A name that exists already is replaced instead of appearing twice. */
  const save = (name: string, view: TableView): boolean => {
    const existing = stored.layouts.find((layout) => layout.name.toLowerCase() === name.toLowerCase());
    const layout = { ...view, name, id: existing?.id ?? Date.now().toString() };
    setActiveId(layout.id);
    return store({
      ...stored,
      lastId: layout.id,
      layouts: existing
        ? stored.layouts.map((other) => (other.id === layout.id ? layout : other))
        : [...stored.layouts, layout],
    });
  };

  /** Gives back a function that restores the layout. */
  const remove = (id: string) => {
    const before = stored;
    const without = (value: string | null) => (value === id ? null : value);
    setActiveId(without);
    store({
      layouts: stored.layouts.filter((layout) => layout.id !== id),
      defaultId: without(stored.defaultId),
      lastId: without(stored.lastId),
    });
    return () => void store(before);
  };

  const toggleDefault = (id: string) => store({ ...stored, defaultId: stored.defaultId === id ? null : id });

  return {
    layouts: stored.layouts,
    defaultId: stored.defaultId,
    active: stored.layouts.find((layout) => layout.id === activeId) ?? null,
    select,
    save,
    remove,
    toggleDefault,
  };
}
