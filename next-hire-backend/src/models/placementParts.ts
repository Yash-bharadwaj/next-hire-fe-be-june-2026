/** One line of what someone is paid, such as "HRA". */
export interface CompensationItem {
  name: string;
  /** What the person gets, what is taken off it, or what the employer pays on top. */
  kind: "earning" | "deduction" | "employer";
  /** An amount, or a percentage of the salary. */
  basis: "amount" | "percent";
  /** Null until someone fills it in. */
  value: number | null;
}

export type PayPeriod = "hour" | "month" | "year";

/** A kind of employment that a company works with, such as "Contract (1099) - USA". */
export interface PlacementType {
  name: string;
  placement_type: "permanent" | "contract" | "temporary" | "temp_to_perm";
  country: string | null;
  pay_period: PayPeriod;
  compensation: CompensationItem[];
  documents: { name: string; required: boolean }[];
}

/** A document that is needed before someone starts, and how far it is. */
export interface OnboardingDocument {
  name: string;
  required: boolean;
  status: "missing" | "received" | "approved" | "not_needed";
}
