import { useRef } from "react";
import { ImagePlus, X } from "lucide-react";
import { Field } from "@/components/shared/Field";
import { IconButton } from "@/components/shared/IconButton";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/useAction";
import { useApiQuery } from "@/hooks/useApiQuery";
import { toLogo } from "@/lib/pictures";
import { cn } from "@/lib/utils";
import { templateService } from "@/services/templateService";

interface LogoFieldProps {
  /** The id of the picture. */
  value?: string;
  onChange: (id: string | undefined) => void;
}

/** The logo at the top: one that was used before, or a new one. */
export const LogoField = ({ value, onChange }: LogoFieldProps) => {
  const input = useRef<HTMLInputElement>(null);
  const adding = useAction();
  const { data, refresh } = useApiQuery({
    key: ["automations", "logos"],
    load: templateService.listLogos,
    failureMessage: "Couldn't load your logos",
  });
  const logos = data ?? [];

  const handleFile = async (file?: File) => {
    if (!file) return;
    const added = await adding.run(async () => templateService.addLogo(await toLogo(file)), {
      success: "Logo added",
      failure: "Couldn't add the logo",
    });
    if (!added) return;
    await refresh();
    onChange(added.id);
  };

  const hint = value
    ? "Stands at the top. Click it again for no logo."
    : logos.length
      ? "None chosen yet. Click one that you used before, or add another. PNG, JPEG or SVG."
      : "Stands at the top. PNG, JPEG or SVG.";
  return (
    <Field label="Logo" hint={hint}>
      <div className="flex flex-wrap items-center gap-2">
        {logos.map(({ id, url }, index) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === value}
            aria-label={`Use logo ${index + 1}`}
            onClick={() => onChange(id === value ? undefined : id)}
            className={cn(
              "h-12 rounded-md border bg-white p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              id === value
                ? "border-primary ring-2 ring-primary"
                : "border-input opacity-60 hover:border-primary hover:opacity-100",
            )}
          >
            <img src={url} alt="" className="h-full max-w-32 object-contain" />
          </button>
        ))}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          aria-label="Logo file"
          className="hidden"
          onChange={({ target }) => {
            handleFile(target.files?.[0]);
            target.value = "";
          }}
        />
        <Button variant="outline" size="sm" loading={adding.busy} onClick={() => input.current?.click()}>
          {!adding.busy && <ImagePlus />}
          {logos.length ? "Another" : "Add a Logo"}
        </Button>
        {value && <IconButton label="No Logo" icon={X} onClick={() => onChange(undefined)} />}
      </div>
    </Field>
  );
};
