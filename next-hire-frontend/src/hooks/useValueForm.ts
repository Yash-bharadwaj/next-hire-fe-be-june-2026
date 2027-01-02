import { useState } from "react";
import { toast } from "sonner";
import { findProblem, toFormValues, toServerValues, type FormField, type FormValues } from "@/lib/valueForm";

interface UseValueFormOptions<Result> {
  fields: FormField[];
  /** The values to start with. */
  record?: object;
  /** Gets the values as the server wants them: numbers as numbers, empty fields as null. */
  onSave: (values: Record<string, unknown>) => Result;
}

/** What is typed in a form from a list of fields, and what happens when it is sent. */
export const useValueForm = <Result>({ fields, record, onSave }: UseValueFormOptions<Result>) => {
  const [before] = useState(() => toFormValues(fields, record));
  const [values, setValues] = useState(before);
  return {
    values,
    isChanged: JSON.stringify(values) !== JSON.stringify(before),
    change: (changes: FormValues) => setValues((known) => ({ ...known, ...changes })),
    /** Undefined when something is missing. The person is told what. */
    submit: (): Result | undefined => {
      const problem = findProblem(fields, values, record);
      if (!problem) return onSave(toServerValues(fields, values));
      toast.error(problem);
    },
  };
};
