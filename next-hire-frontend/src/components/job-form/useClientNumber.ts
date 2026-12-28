import { useCallback, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { JobForm } from "@/components/job-form/jobForm";
import { recruiterService, type SameClientJob } from "@/services/recruiterService";

/**
 * Makes sure that no other job has the client's number for this one. It is asked
 * when somebody leaves the field, and once more before the form goes on, so that
 * nobody fills in the rest of a job that is here already.
 */
export const useClientNumber = ({ getValues, setError }: UseFormReturn<JobForm>, jobId?: string) => {
  const [same, setSame] = useState<SameClientJob>();
  /** The last number that was asked about, with its answer. Leaving the field and a click on Next ask together. */
  const last = useRef<{ number: string; answer: Promise<SameClientJob | null> }>();

  const checkNumber = useCallback(async (): Promise<boolean> => {
    const number = getValues("clientJobId").trim();
    if (!number) return true;
    if (last.current?.number !== number) {
      // Without an answer the job can still be saved: the server looks once more.
      last.current = { number, answer: recruiterService.findJobWithClientNumber(number, jobId).catch(() => null) };
    }
    const found = await last.current.answer;
    if (!found || getValues("clientJobId").trim() !== number) return true;
    setError("clientJobId", { message: "Another job has this Client Job ID already" });
    setSame(found);
    return false;
  }, [getValues, setError, jobId]);

  return {
    /** The job that has the number, for the popup. */
    same,
    checkNumber,
    /** Asks again, after the server refused the number. */
    checkAgain: () => {
      last.current = undefined;
      return checkNumber();
    },
    closeSame: () => setSame(undefined),
  };
};
