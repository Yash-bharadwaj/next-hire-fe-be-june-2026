import { DataTypes, type Model, type ModelAttributeColumnOptions } from "sequelize";

interface JsonArrayColumnOptions {
  allowNull?: boolean;
  // Some older fields parse without a try/catch (so malformed JSON throws
  // instead of falling back to []) - default false matches the majority
  // (notes_history/attachments/status_history) pattern; pass true only to
  // reproduce a field's pre-existing non-try/catch behavior exactly.
  unsafeParse?: boolean;
}

// A reusable Sequelize field definition for a JSON array stored in a TEXT
// column (tags/skills/notes_history/attachments/status_history, etc.).
// Centralizes the JSON.parse/stringify get/set pair that was previously
// copy-pasted per field per model - every instance was byte-identical
// except for the column name.
export const jsonArrayColumn = (columnName: string, options: JsonArrayColumnOptions = {}) => {
  const { allowNull = true, unsafeParse = false } = options;

  return {
    type: DataTypes.TEXT,
    allowNull,
    defaultValue: "[]",
    get(this: Model) {
      const value: string | null = this.getDataValue(columnName);
      if (unsafeParse) {
        return value ? JSON.parse(value) : [];
      }
      if (!value) return [];
      try {
        return JSON.parse(value);
      } catch {
        return [];
      }
    },
    set(this: Model, value: unknown[]) {
      this.setDataValue(columnName, JSON.stringify(value || []));
    },
  };
};

// A DECIMAL column that always reads as a number. node-postgres returns
// DECIMAL as a string (SQLite returns a number), which silently turns "+"
// into string concatenation and breaks sorting on the frontend.
export const decimalColumn = (
  columnName: string,
  precision: number,
  scale: number,
  options: Partial<ModelAttributeColumnOptions> = {},
) => ({
  type: DataTypes.DECIMAL(precision, scale),
  allowNull: true,
  ...options,
  get(this: Model) {
    const value = this.getDataValue(columnName);
    return value === null || value === undefined ? value : Number(value);
  },
});
