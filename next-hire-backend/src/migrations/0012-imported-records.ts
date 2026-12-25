import { ImportedRecord } from "../models";
import type { Migration } from ".";

/** Which records came from another system's file. Only adds. */
export const importedRecords: Migration = {
  id: "0012-imported-records",
  up: async () => {
    await ImportedRecord.sync();
  },
};
