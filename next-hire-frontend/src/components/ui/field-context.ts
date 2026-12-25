import { createContext, useContext } from "react";

interface FieldState {
  id?: string;
  invalid?: boolean;
}

/** What a Field tells the control inside it. */
export const FieldContext = createContext<FieldState>({});

/** The id its label points to, and whether its value is wrong. */
export const useFieldProps = (id?: string) => {
  const field = useContext(FieldContext);
  return { id: id ?? field.id, "aria-invalid": field.invalid || undefined };
};
