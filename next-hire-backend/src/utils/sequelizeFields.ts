import { DataTypes, type Model, type ModelAttributeColumnOptions } from "sequelize";
import { isCurrency } from "./currency";
import { isPhoneNumber } from "../validators/phoneValidator";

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

/** Each word once, whatever its capital letters, and nothing that isn't one. */
const cleanWords = (given: unknown): string[] => {
  const words = new Map<string, string>();
  for (const one of Array.isArray(given) ? given : []) {
    const word = typeof one === "string" ? one.trim() : "";
    if (word && !words.has(word.toLowerCase())) words.set(word.toLowerCase(), word);
  }
  return [...words.values()];
};

/** A list of words, such as skills or documents, kept clean whichever way it comes in. */
export const wordsColumn = (columnName: string, options: JsonArrayColumnOptions = {}) => {
  const column = jsonArrayColumn(columnName, options);
  return {
    ...column,
    set(this: Model, value: unknown[]) {
      column.set.call(this, cleanWords(value));
    },
  };
};

/** The currency of an amount, as its three letters: "INR". */
export const currencyColumn = (columnName: string, options: Partial<ModelAttributeColumnOptions> = {}) => ({
  type: DataTypes.STRING(3),
  allowNull: false,
  defaultValue: "USD",
  ...options,
  set(this: Model, value: unknown) {
    this.setDataValue(columnName, typeof value === "string" ? value.trim().toUpperCase() : value);
  },
  validate: {
    isKnownCurrency(value: string) {
      if (value && !isCurrency(value)) throw new Error();
    },
  },
});

/** A time of day, such as "09:30". */
export const timeColumn = () => ({
  type: DataTypes.STRING,
  allowNull: false,
  validate: { is: /^([01]\d|2[0-3]):[0-5]\d$/ },
});

export const phoneColumn = () => ({
  type: DataTypes.STRING,
  allowNull: true,
  validate: {
    isPhoneNumber(value: string) {
      if (value && !isPhoneNumber(value)) throw new Error();
    },
  },
});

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
  validate: { min: 0 },
  ...options,
  get(this: Model) {
    const value = this.getDataValue(columnName);
    return value === null || value === undefined ? value : Number(value);
  },
});
