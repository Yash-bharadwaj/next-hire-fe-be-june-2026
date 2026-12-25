import { useEffect, useRef } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { templateService } from "@/services/templateService";
import { AddressField } from "./AddressField";

const LOOK_EVERY = 3000;

/** An address that waits for a first message, which then is the example. */
export const FirstMessage = ({ busy, onText }: { busy: boolean; onText: (text: string) => void }) => {
  const { data, refresh } = useApiQuery({
    key: ["automations", "first-message"],
    load: templateService.getFirst,
    refreshEvery: (first) => !!first?.url && !first.text && LOOK_EVERY,
    failureMessage: "Couldn't load the address",
  });
  const opening = useAction();
  const { url, text } = data ?? {};

  // One that arrives while the person looks is read at once. An older one waits for a press.
  const isWaiting = useRef(false);
  useEffect(() => {
    if (url && !text) isWaiting.current = true;
    if (!text || !isWaiting.current) return;
    isWaiting.current = false;
    onText(text);
  }, [url, text, onText]);

  const handleOpen = async () => {
    if (await opening.run(templateService.openFirst, { failure: "Couldn't make an address" })) await refresh();
  };

  if (!url) {
    return (
      <Button variant="outline" size="sm" disabled={!data} loading={opening.busy} onClick={handleOpen}>
        Get an address
      </Button>
    );
  }
  return (
    <div className="space-y-4">
      <AddressField
        url={url}
        busy={opening.busy}
        onReplace={handleOpen}
        hint="Paste it into Zapier, Make or the other system, as a POST request with JSON. Then let it send one record."
      />
      {text ? (
        <Button variant="outline" size="sm" loading={busy} onClick={() => onText(text)}>
          Use the message that arrived
        </Button>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Spinner /> Waiting for the first message…
        </p>
      )}
    </div>
  );
};
