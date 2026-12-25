import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/** Goes back to wherever the person came from, or to `fallback` when the page was opened directly. */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return useCallback(() => {
    const cameFromApp = (window.history.state as { idx?: number } | null)?.idx;
    if (cameFromApp) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
