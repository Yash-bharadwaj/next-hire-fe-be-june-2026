import { Link } from "react-router-dom";
import { Banner } from "@/components/shared/Banner";
import { Button } from "@/components/ui/button";
import { AI_MODELS_URL } from "@/lib/ai";

/** Says so where someone sets up an AI agent in a company whose agents have no model. */
export const AiIsOff = () => (
  <Banner
    tone="warning"
    title="AI agents are not set up for your company"
    action={
      <Button size="sm" variant="outline" asChild>
        <Link to={AI_MODELS_URL}>Open AI Models</Link>
      </Button>
    }
  >
    <p>You can save this, but no agent answers until your company has an API key.</p>
  </Banner>
);
