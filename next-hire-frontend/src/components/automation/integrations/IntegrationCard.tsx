import { Plug, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { templateUrls } from "@/lib/automations";
import { formatCount, formatDuration } from "@/lib/format";
import type { Integration } from "@/services/integrationService";
import { IntegrationIcon } from "./IntegrationIcon";

interface IntegrationCardProps {
  integration: Integration;
  onConnect: () => void;
}

/**
 * One kind of system that can be connected. What is connected has a list of its
 * own, so all of these stay the same size.
 */
export const IntegrationCard = ({ integration, onConnect }: IntegrationCardProps) => {
  const { name, description, by, accounts, steps, saved_minutes } = integration;
  const isConnected = accounts.length > 0;
  const words = isConnected ? "Add Another" : "Connect";
  const icon = isConnected ? <Plus /> : <Plug />;
  return (
    <Card className="border border-border shadow-sm transition-colors duration-200 hover:border-input hover:shadow-md">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <IntegrationIcon icon={integration.icon} tone={integration.tone} />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-medium text-foreground">{name}</h3>
            <p className="mt-0.5 line-clamp-3 text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        <div className="mt-auto flex min-h-8 items-center justify-between gap-2">
          {by === "server" ? (
            // Nobody can connect this from here, so it says who can.
            <p className="text-xs text-muted-foreground">{steps.join(" ")}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {[
                isConnected && formatCount(accounts.length, "connection"),
                saved_minutes && `${formatDuration(saved_minutes)} saved`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {(by === "address" || by === "account" || by === "link") && (
            <Button size="sm" variant="outline" onClick={onConnect}>
              {icon}
              {words}
            </Button>
          )}
          {by === "mapping" && (
            <Button size="sm" variant="outline" asChild>
              <Link to={templateUrls.list("import")}>
                {icon}
                {words}
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
