import { useEffect, useState } from "react";

/** The one entry of a list that is being added ("new") or changed. Nothing stays open once the list can't be changed any more. */
export const useOpenEntry = (canEdit: boolean) => {
  const [openEntry, setOpenEntry] = useState<string>();
  useEffect(() => {
    if (!canEdit) setOpenEntry(undefined);
  }, [canEdit]);
  return [openEntry, setOpenEntry] as const;
};
