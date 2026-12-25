import type { ReactNode } from "react";
import { Banner } from "@/components/shared/Banner";

/** Around pages that aren't connected to the server yet, so nobody takes their content for real. */
export const SamplePage = ({ children }: { children: ReactNode }) => (
  <div className="space-y-6">
    <Banner tone="warning" title="This page shows sample data">
      It isn't connected yet. You can look around, but nothing you change here is saved.
    </Banner>
    {children}
  </div>
);
