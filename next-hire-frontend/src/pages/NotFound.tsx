import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/States";
import { SearchX } from "lucide-react";

const NotFound = () => (
  <main className="flex min-h-[70vh] items-center justify-center">
    <h1 className="sr-only">Page Not Found</h1>
    <EmptyState
      icon={SearchX}
      title="Page not found"
      description="The address may be mistyped, or the page has moved."
      action={
        <Button asChild>
          <Link to="/">Go to Home</Link>
        </Button>
      }
    />
  </main>
);

export default NotFound;
