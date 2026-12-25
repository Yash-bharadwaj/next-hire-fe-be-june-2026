import { Banner } from "@/components/shared/Banner";

/** Says so where someone sets up an AI agent on a server without an AI account. */
export const AiIsOff = () => (
  <Banner tone="warning" title="The AI is not set up on this server">
    <p>You can save this, but no agent answers until the app has an AI account.</p>
  </Banner>
);
