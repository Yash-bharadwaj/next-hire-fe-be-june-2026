import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";
import parked from "./parked-files.json" with { type: "json" };

export default tseslint.config(
  { ignores: ["dist", ...parked.exclude] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // tsc reports these (noUnusedLocals in tsconfig.app.json).
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
);
