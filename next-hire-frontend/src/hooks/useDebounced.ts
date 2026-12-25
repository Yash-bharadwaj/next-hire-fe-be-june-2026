import { useEffect, useState } from "react";

/** The value once it has stayed the same for a moment, for work that shouldn't follow every key press. */
export const useDebounced = <T>(value: T, ms = 500): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
};
