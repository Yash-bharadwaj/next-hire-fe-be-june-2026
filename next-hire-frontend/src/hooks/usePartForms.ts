import { useEffect, useId, useRef, useSyncExternalStore } from "react";

/*
 * Some parts of a page have a form of their own, such as a note that is being
 * changed. The page knows about those that aren't saved yet, so that its Save
 * saves them too and nobody leaves without being asked.
 */

/** Says whether it worked. */
type SavePart = () => Promise<boolean>;

const unsaved = new Map<string, SavePart>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** For the form of a part: counts as unsaved for as long as it is changed. */
export const usePartForm = (isChanged: boolean, save: SavePart) => {
  const id = useId();
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => {
    if (!isChanged) return;
    unsaved.set(id, () => latest.current());
    tell();
    return () => {
      unsaved.delete(id);
      tell();
    };
  }, [id, isChanged]);
};

const saveParts: SavePart = async () => {
  for (const save of [...unsaved.values()]) if (!(await save())) return false;
  return true;
};

/** For the page around them. */
export const useUnsavedParts = () => {
  const hasUnsavedParts = useSyncExternalStore(subscribe, () => unsaved.size > 0);
  return { hasUnsavedParts, saveParts };
};
