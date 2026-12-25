import { Pause, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** How often the lists of the Event Manager look for news, in milliseconds. */
export const REFRESH_EVERY = 5_000;

interface RefreshToggleProps {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}

/** Lets a list stand still while someone reads it. */
export const RefreshToggle = ({ isOn, onChange }: RefreshToggleProps) => (
  <Button variant="outline" size="sm" aria-pressed={isOn} onClick={() => onChange(!isOn)}>
    {isOn ? <RefreshCw /> : <Pause />}
    Auto-refresh: {isOn ? "on" : "off"}
  </Button>
);
